package main

import (
	"context"
	"crypto/subtle"
	"database/sql"
	_ "embed"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"strings"
	"time"
)

//go:embed metrics.sql
var metricsSQL string
var moscow, _ = time.LoadLocation("Europe/Moscow")

func (w worker) authorized(r *http.Request) bool {
	return len(w.key) >= 32 && subtle.ConstantTimeCompare([]byte(r.Header.Get("Authorization")), []byte("Bearer "+w.key)) == 1
}

type event struct {
	Type, ID, Visitor, Submission string
	Created                       time.Time `json:"created_at"`
	Kopecks                       int64
	Tags                          map[string]string
}

func (w worker) events(rw http.ResponseWriter, r *http.Request) {
	if !w.authorized(r) {
		http.Error(rw, "Unauthorized", 401)
		return
	}
	var v event
	dec := json.NewDecoder(http.MaxBytesReader(rw, r.Body, 8192))
	dec.DisallowUnknownFields()
	bad := func() { http.Error(rw, "Invalid event", 400) }
	if dec.Decode(&v) != nil || dec.Decode(&struct{}{}) != io.EOF || v.Created.IsZero() || v.Created.After(time.Now().Add(5*time.Minute)) {
		bad()
		return
	}
	valid := func(s string) bool {
		return len(s) > 0 && len(s) <= 100 && strings.TrimSpace(s) == s && !strings.ContainsRune(s, 0)
	}
	if !valid(v.ID) {
		bad()
		return
	}
	var result sql.Result
	var err error
	switch v.Type {
	case "visit":
		if !valid(v.Visitor) {
			bad()
			return
		}
		tags := map[string]string{}
		for _, k := range []string{"utm_source", "utm_campaign", "utm_medium", "utm_term", "utm_content", "yclid", "gclid", "fbclid"} {
			if x := strings.TrimSpace(v.Tags[k]); x != "" {
				if len(x) > 500 || strings.ContainsRune(x, 0) {
					bad()
					return
				}
				tags[k] = x
			}
		}
		source := strings.ToLower(tags["utm_source"])
		switch {
		case tags["yclid"] != "":
			source = "yandex"
		case tags["gclid"] != "":
			source = "google"
		case source == "" && tags["fbclid"] != "":
			source = "meta"
		case source == "":
			source = "direct"
		}
		data, _ := json.Marshal(tags)
		result, err = w.db.ExecContext(r.Context(), "insert into visits values($1,$2,$3,$4,$5,$6) on conflict do nothing", v.ID, v.Visitor, v.Created, source, tags["utm_campaign"], string(data))
	case "payment", "refund":
		if !valid(v.Submission) || v.Kopecks <= 0 || v.Kopecks > 1_000_000_000_000 {
			bad()
			return
		}
		if v.Type == "refund" {
			v.Kopecks = -v.Kopecks
		}
		result, err = w.db.ExecContext(r.Context(), "insert into payments values($1,$2,$3,$4) on conflict do nothing", v.ID, v.Submission, v.Created, v.Kopecks)
	default:
		bad()
		return
	}
	if err != nil {
		http.Error(rw, "Storage error", 503)
		return
	}
	if n, _ := result.RowsAffected(); n > 0 {
		rw.WriteHeader(201)
	}
}

type metric struct {
	Day, Source, Campaign                string
	Sessions, Leads, Sales, Income, Cost int64
}
type window struct{ Start, End time.Time }

func dates(r *http.Request) (window, error) {
	q := r.URL.Query()
	a, e := time.ParseInLocation(time.DateOnly, q.Get("from"), moscow)
	b, f := time.ParseInLocation(time.DateOnly, q.Get("to"), moscow)
	if e != nil || f != nil || b.Before(a) || b.Sub(a) >= 92*24*time.Hour || a.Year() < 2000 || b.Year() > 2100 {
		return window{}, fmt.Errorf("Выберите от 1 до 92 дней")
	}
	return window{a, b.AddDate(0, 0, 1)}, nil
}
func (s server) metrics(w http.ResponseWriter, r *http.Request) {
	period, e := dates(r)
	if e != nil {
		http.Error(w, e.Error(), 400)
		return
	}
	q := r.URL.Query()
	if q.Get("model") != "first" && q.Get("model") != "last" {
		http.Error(w, "Invalid model", 400)
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 20*time.Second)
	defer cancel()
	tx, e := s.db.BeginTx(ctx, &sql.TxOptions{Isolation: sql.LevelRepeatableRead})
	fail := func() { http.Error(w, "Ошибка расчёта отчёта", 503) }
	if e != nil {
		fail()
		return
	}
	defer tx.Rollback()
	demo := q.Get("demo") == "1"
	if demo {
		if e = sample(ctx, tx, period); e != nil {
			fail()
			return
		}
	}
	rows, e := tx.QueryContext(ctx, metricsSQL, period.Start, period.End, q.Get("model") == "first")
	if e != nil {
		fail()
		return
	}
	defer rows.Close()
	out := []metric{}
	for rows.Next() {
		var m metric
		if e = rows.Scan(&m.Day, &m.Source, &m.Campaign, &m.Sessions, &m.Leads, &m.Sales, &m.Income, &m.Cost); e != nil {
			fail()
			return
		}
		out = append(out, m)
	}
	if rows.Err() != nil {
		fail()
		return
	}
	var visits sql.NullInt64
	if e = tx.QueryRowContext(ctx, "select sum(visits) from metrika where day between $1 and $2", q.Get("from"), q.Get("to")).Scan(&visits); e != nil {
		fail()
		return
	}
	var counter *int64
	if visits.Valid {
		counter = &visits.Int64
	}
	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(map[string]any{"rows": out, "metrika": counter, "demo": demo, "vkReady": s.vkReady(), "directReady": s.directReady(), "metrikaReady": s.metrikaReady()})
}

// Temporary tables shadow live data for this transaction only. Both modes use the same query.
func sample(ctx context.Context, tx *sql.Tx, p window) error {
	for _, table := range []string{"visits", "submissions", "spend", "vk_spend", "payments", "metrika"} {
		if _, e := tx.ExecContext(ctx, "create temp table "+table+" (like public."+table+" including all) on commit drop"); e != nil {
			return e
		}
	}
	_, e := tx.ExecContext(ctx, `create temp table seeds on commit drop as
 select d::date AS day,(d::date+time '09:00') at time zone 'Europe/Moscow' t,
 (d::date::text||'-'||n) k,n,extract(doy from d)::int j from generate_series($1::date,$2::date,interval '1 day') d cross join generate_series(1,64) n`, p.Start.Format(time.DateOnly), p.End.AddDate(0, 0, -1).Format(time.DateOnly))
	if e != nil {
		return e
	}
	_, e = tx.ExecContext(ctx, `
 insert into visits select k,k,t,case when n%4<2 then 'yandex' when n%4=2 then 'telegram' else 'organic' end,
 case when n%4<2 then '7301' else '' end,'{}'::jsonb from seeds where n<=40+j%19;
 insert into visits select k||'b',k,t+interval '2 hours','yandex','7302','{}'::jsonb from seeds where n%5=2 and n<=40;
 insert into submissions(id,channel,created,visitor) select k,'web',t+interval '3 hours',k from seeds where n<=12+j%13;
 insert into payments select k,k,t+interval '4 hours',((n+j*7)%24+9)*10000 from seeds where n<=12+j%13 and (n+j)%4=0;
 insert into spend select day,'7301',115000+(j*37%73)*1000 from seeds where n=1;
 insert into spend select day,'7302',42000+(j*13%50)*1000 from seeds where n=1;
 insert into metrika select day,49+j%19 from seeds where n=1`)
	return e
}
