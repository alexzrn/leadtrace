package main

import (
	"context"

	"crypto/sha256"
	"database/sql"
	_ "embed"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log"
	"net/http"
	"net/url"

	"strings"
	"time"
)

//go:embed schema.sql
var schema string

type worker struct {
	server
	adapter    PullAdapter
	scope, key string
}

func (s server) routes(ctx context.Context) *http.ServeMux {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /api/report", s.report)
	mux.HandleFunc("POST /api/report", s.report)
	w := worker{server: s, key: s.get("WEBHOOK_KEY")}
	if cfg := s.config(); cfg != nil {
		w.adapter = cfg
		w.scope = fmt.Sprintf("%s:%d", cfg.domain, cfg.field)
	}
	mux.HandleFunc("GET /api/analytics", s.metrics)
	mux.HandleFunc("POST /api/analytics", s.importYandex)
	mux.HandleFunc("POST /api/events", w.events)
	mux.HandleFunc("POST /api/webhook", w.hook)
	mux.HandleFunc("GET /api/sync", w.status)
	mux.HandleFunc("POST /api/sync", w.status)
	mux.HandleFunc("GET /api/connectors", s.catalog)
	mux.HandleFunc("POST /api/connectors", s.catalog)
	mux.HandleFunc("POST /api/inbound/{source}", s.receive)
	go s.scheduleAds(ctx)
	w.startWorker(ctx)
	bw := worker{server: s, key: w.key}
	if cfg := s.bitrixConfig(); cfg != nil {
		bw.adapter = cfg
		bw.scope = fmt.Sprintf("bitrix:%x", sha256.Sum256([]byte(cfg.endpoint+cfg.field)))
	}
	mux.HandleFunc("POST /api/bitrix", bw.status)
	bw.startWorker(ctx)
	return mux
}
func (w worker) provider() string {
	if strings.HasPrefix(w.scope, "bitrix:") {
		return "bitrix"
	}
	return "amo"
}
func (w worker) startWorker(ctx context.Context) {
	if w.adapter != nil {
		go func() {
			for ctx.Err() == nil {
				if e := w.enqueue(false); e != nil {
					log.Println("schedule:", e)
				}
				busy, e := w.step()
				if e != nil {
					log.Println("sync:", e)
				}
				if busy && e == nil {
					time.Sleep(350 * time.Millisecond)
				} else {
					time.Sleep(3 * time.Second)
				}
			}
		}()
	}
}
func (w worker) hook(rw http.ResponseWriter, r *http.Request) {
	if !w.authorized(r) {
		http.Error(rw, "Unauthorized", 401)
		return
	}
	var event struct {
		ID, Channel, Visitor string
		Created              time.Time `json:"created_at"`
	}
	dec := json.NewDecoder(http.MaxBytesReader(rw, r.Body, 8192))
	dec.DisallowUnknownFields()
	if dec.Decode(&event) != nil || dec.Decode(&struct{}{}) != io.EOF {
		http.Error(rw, "Invalid JSON", 400)
		return
	}
	event.ID = strings.TrimSpace(event.ID)
	event.Channel = strings.TrimSpace(event.Channel)
	if len(event.Visitor) > 100 || strings.ContainsRune(event.Visitor, 0) || event.Created.IsZero() || event.Created.After(time.Now().Add(5*time.Minute)) || event.ID == "" || event.Channel == "" || len(event.ID) > 100 || len(event.Channel) > 100 || strings.ContainsRune(event.ID+event.Channel, 0) {
		http.Error(rw, "Expected id, channel, created_at", 400)
		return
	}
	result, e := w.db.ExecContext(r.Context(), `insert into submissions(id,channel,created,visitor) values($1,$2,$3,$4) on conflict do nothing`, event.ID, event.Channel, event.Created, event.Visitor)
	if e != nil {
		http.Error(rw, "Storage error", 503)
		return
	}
	if n, _ := result.RowsAffected(); n == 0 {
		rw.WriteHeader(200)
		return
	}
	rw.WriteHeader(201)
}
func (w worker) enqueue(manual bool) error {
	var minutes int
	if err := w.db.QueryRow("select minutes from connectors where name=$1 and enabled", w.provider()).Scan(&minutes); err != nil {
		if err == sql.ErrNoRows && !manual {
			return nil
		}
		return err
	}

	_, err := w.db.Exec(`insert into sync_jobs(scope,manual) select $1,$2 where exists(select 1 from submissions where received<=now()-interval '1 minute' or $2)
 and ($2 or not exists(select 1 from sync_jobs where scope=$1 and (created>now()-$3 * interval '1 minute' or (state='failed' and due>now())))) on conflict do nothing`, w.scope, manual, minutes)
	return err
}
func (w worker) status(rw http.ResponseWriter, r *http.Request) {
	if r.Method == "POST" {
		if w.adapter == nil {
			http.Error(rw, "Проверьте настройки CRM", 409)
			return
		}
		if e := w.enqueue(true); e != nil {
			http.Error(rw, "Ошибка очереди", 503)
			return
		}
	}
	var data json.RawMessage
	err := w.db.QueryRowContext(r.Context(), `select json_build_object('alerts',$3::boolean,'enabled',$1::boolean,'hook',$2::boolean,'count',(select count(*) from submissions),
 'last',(select max(received) from submissions),
 'jobs',coalesce((select json_agg(j) from (select id,case when scope like 'bitrix:%' then 'bitrix' else 'amo' end provider,state,page,attempts,due,created,message,(select batch from audits where batch=sync_jobs.batch) batch from sync_jobs order by id desc limit 20) j),'[]'),
 'errors',coalesce((select json_agg(e) from (select job,message,created from sync_errors order by id desc limit 20)e),'[]'))`, w.adapter != nil, len(w.key) >= 32, w.ready("alerts")).Scan(&data)
	if err != nil {
		http.Error(rw, "Ошибка журнала", 503)
		return
	}
	rw.Header().Set("Content-Type", "application/json")
	rw.Write(data)
}

// One transaction per page. A crash releases the row lock and leaves the previous cursor intact.
func (w worker) step() (bool, error) {
	ctx, cancel := context.WithTimeout(context.Background(), 60*time.Second)
	defer cancel()
	tx, e := w.db.BeginTx(ctx, nil)
	if e != nil {
		return false, e
	}
	defer tx.Rollback()
	var id int64
	var page, attempts int
	var scope string
	e = tx.QueryRowContext(ctx, `select id,page,attempts,scope from sync_jobs where state in ('queued','running','retry') and due<=now() and scope=$1 and exists(select 1 from connectors where name=$2 and enabled) order by id limit 1 for update skip locked`, w.scope, w.provider()).Scan(&id, &page, &attempts, &scope)
	if e == sql.ErrNoRows {
		return false, nil
	}
	if e != nil {
		return false, e
	}
	missing := 0
	var result Page
	if scope != w.scope {
		e = syncError{"Конфигурация изменена", 0, true}
	} else {
		result, e = w.adapter.Pull(ctx, page)
	}
	limit := 40
	if w.provider() == "bitrix" {
		limit = 200
	}
	if e == nil && page >= limit && result.More {
		e = syncError{"Больше 10 000 сделок. Сверка остановлена", 0, true}
	}
	if e == nil {
		for _, v := range result.Entries {
			if _, e = tx.ExecContext(ctx, `insert into sync_pages values($1,$2,$3,$4) on conflict(job,deal) do update set submission=excluded.submission,created=excluded.created`, id, v.DealID, v.Submission, v.Created); e != nil {
				return false, e
			}
		}
		if result.More {
			if _, e = tx.ExecContext(ctx, "update sync_jobs set page=page+1,state='running',attempts=0,message='' where id=$1", id); e != nil {
				return false, e
			}
			return true, tx.Commit()
		}
		var item audit
		item, e = w.snapshot(ctx, tx, id, &missing)
		if e == nil {
			if _, e = tx.ExecContext(ctx, "update sync_jobs set state='done',batch=$2,message='' where id=$1", id, item.Batch); e != nil {
				return false, e
			}
		}
	}
	failed := e != nil
	if failed {
		var cause syncError
		if !errors.As(e, &cause) {
			cause = syncError{"Не удалось сохранить отчёт", 0, false}
		}
		delay := max(15<<attempts, cause.wait)
		state := "retry"
		if cause.permanent || attempts >= 4 {
			state = "failed"
		}
		if _, e = tx.ExecContext(ctx, `insert into sync_errors(job,message) values($1,$2)`, id, cause.message); e != nil {
			return false, e
		}
		if _, e = tx.ExecContext(ctx, `update sync_jobs set state=$2,message=$3,attempts=attempts+1,due=now()+$4 * interval '1 second' where id=$1`, id, state, cause.message, delay); e != nil {
			return false, e
		}
		if state == "retry" {
			return false, tx.Commit()
		}
	}
	if _, e = tx.ExecContext(ctx, "delete from sync_pages where job=$1", id); e != nil {
		return false, e
	}
	if err := tx.Commit(); err != nil {
		return false, err
	}
	w.notify(w.provider(), missing, failed)
	return false, nil
}
func (w worker) snapshot(ctx context.Context, tx *sql.Tx, id int64, missing *int) (audit, error) {
	var mapped bool
	if err := tx.QueryRowContext(ctx, "select exists(select 1 from sync_pages where job=$1)", id).Scan(&mapped); err != nil {
		return audit{}, err
	}
	if !mapped {
		return audit{}, syncError{"Нет сделок с ID заявки. Проверьте поле ID и права чтения", 0, true}
	}
	a := sheet{Headers: []string{"id", "channel", "time"}}
	b := sheet{Headers: []string{"id", "revenue", "time"}}
	rows, e := tx.QueryContext(ctx, `select s.id,s.channel,s.created,p.created from submissions s left join sync_pages p on p.submission=s.id and p.job=$1
 where s.received<=(select created - case when manual then interval '0' else interval '1 minute' end from sync_jobs where id=$1) order by s.id,p.deal limit 20001`, id)
	if e != nil {
		return audit{}, e
	}
	defer rows.Close()
	prev := ""
	for rows.Next() {
		var k, ch string
		var t time.Time
		var c sql.NullTime
		if e = rows.Scan(&k, &ch, &t, &c); e != nil {
			return audit{}, e
		}
		if k != prev {
			a.Rows = append(a.Rows, []string{k, ch, stamp(t)})
			prev = k
		}
		if c.Valid {
			b.Rows = append(b.Rows, []string{k, "0", stamp(c.Time)})
		}
	}
	if e = rows.Err(); e != nil {
		return audit{}, e
	}
	if len(a.Rows) > 10000 {
		return audit{}, syncError{"Больше 10 000 заявок", 0, true}
	}
	records, opts, e := reconcile(a, b, url.Values{"siteTime": {"time"}, "crmTime": {"time"}, "project": {"amoCRM"}})
	if e != nil {
		return audit{}, syncError{"Ошибка сверки заявок", 0, true}
	}
	for _, r := range records {
		*missing += r.Missing
	}
	opts.Source = w.provider()
	if opts.Source == "bitrix" {
		opts.Project = "Битрикс24"
	}
	return save(ctx, tx, records, opts, false)
}
