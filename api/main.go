package main

import (
	"bytes"
	"context"

	"database/sql"
	_ "embed"

	"encoding/json"
	"fmt"
	_ "github.com/lib/pq"
	"io"
	"log"
	"net/http"
	"os"

	"strings"
	"time"
)

//go:embed demo/site.csv
var site string

//go:embed demo/crm.csv
var crm string

func env(k, d string) string {
	if s := os.Getenv(k); s != "" {
		return s
	}
	return d
}
func click(ctx context.Context, q string) ([]byte, error) {
	req, e := http.NewRequestWithContext(ctx, "POST", env("CH_URL", "http://127.0.0.1:18123"), strings.NewReader(q))
	if e != nil {
		return nil, e
	}
	req.SetBasicAuth("default", "localdemo")
	res, e := http.DefaultClient.Do(req)
	if e != nil {
		return nil, e
	}
	defer res.Body.Close()
	if res.StatusCode != 200 {
		return nil, fmt.Errorf("clickhouse %d", res.StatusCode)
	}
	return io.ReadAll(res.Body)
}

type server struct {
	db *sql.DB
	credentials
}

type audit struct {
	Batch   string
	Demo    bool
	Created time.Time
	Options json.RawMessage
}

func (s server) report(w http.ResponseWriter, r *http.Request) {
	ctx, cancel := context.WithTimeout(r.Context(), 45*time.Second)
	defer cancel()
	fail := func(e error) { log.Print(e); http.Error(w, "Хранилище недоступно", 503) }
	bad := func(e error) { http.Error(w, e.Error(), 400) }
	q := r.URL.Query()
	r.Body = http.MaxBytesReader(w, r.Body, 4<<20)
	if r.Method == "POST" && q.Has("preview") {
		f, _, e := r.FormFile("file")
		if e != nil {
			bad(fmt.Errorf("Нужен CSV до 4 МБ"))
			return
		}
		defer f.Close()
		a, e := parse(f, r.PostForm.Get("sep"))
		if e != nil {
			bad(e)
			return
		}
		a.Rows = a.Rows[:min(3, len(a.Rows))]
		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(a)
		return
	}
	batch := q.Get("batch")
	if batch != "" && (len(batch) != 52 || strings.Trim(batch, "0123456789abcdef") != "") {
		bad(fmt.Errorf("Неверный ID"))
		return
	}
	if r.Method == "POST" && q.Has("delete") {
		if batch == "" {
			bad(fmt.Errorf("Укажите импорт"))
			return
		}
		var own bool
		if err := s.db.QueryRowContext(ctx, "select exists(select 1 from audits where batch=$1)", batch).Scan(&own); err != nil || !own {
			http.Error(w, "Not found", 404)
			return
		}
		if _, e := click(ctx, "ALTER TABLE leads DELETE WHERE Batch='"+batch+"' SETTINGS mutations_sync=1"); e != nil {
			fail(e)
			return
		}
		if _, e := s.db.ExecContext(ctx, "delete from audits where batch=$1", batch); e != nil {
			fail(e)
			return
		}
		batch = ""
	}
	history := []audit{}
	results, e := s.db.QueryContext(ctx, "select batch,demo,created_at,options from audits order by seq desc")
	if e != nil {
		fail(e)
		return
	}
	defer results.Close()
	for results.Next() {
		var item audit
		if e = results.Scan(&item.Batch, &item.Demo, &item.Created, &item.Options); e != nil {
			fail(e)
			return
		}
		history = append(history, item)
	}
	if e = results.Err(); e != nil {
		fail(e)
		return
	}
	if batch == "" && len(history) > 0 {
		batch = history[0].Batch
	}
	if (batch == "" && r.Method == "GET") || (r.Method == "POST" && !q.Has("delete")) || len(history) == 0 && q.Has("delete") {
		demo := r.Method == "GET" || q.Has("delete") || q.Get("demo") == "1"
		var a, b io.Reader = strings.NewReader(site), strings.NewReader(crm)
		if !demo {
			f, _, e := r.FormFile("site")
			if e != nil {
				bad(fmt.Errorf("Нужны два CSV до 4 МБ суммарно"))
				return
			}
			defer f.Close()
			g, _, e := r.FormFile("crm")
			if e != nil {
				bad(fmt.Errorf("Нет файла CRM"))
				return
			}
			defer g.Close()
			a, b = f, g
		}
		x, e := parse(a, r.PostForm.Get("siteSep"))
		if e != nil {
			bad(e)
			return
		}
		y, e := parse(b, r.PostForm.Get("crmSep"))
		if e != nil {
			bad(e)
			return
		}
		rows, opts, e := reconcile(x, y, r.PostForm)
		if e != nil {
			bad(e)
			return
		}
		batch = rows[0].Batch
		item, e := save(ctx, s.db, rows, opts, demo)
		if e != nil {
			fail(e)
			return
		}
		history = append([]audit{item}, history...)
	}
	var current audit
	for _, v := range history {
		if v.Batch == batch {
			current = v
			break
		}
	}
	if current.Batch == "" {
		http.Error(w, "Импорт не найден", 404)
		return
	}
	data, e := click(ctx, `SELECT Channel, countIf(SiteCount>0) AS Total, sum(Missing) AS Lost,
 countIf(Kind IN ('matched','late')) AS Found, sum(Revenue) AS Income, countIf(Revenue>0) AS Sales,
 arraySort(groupArrayIf(ID,Missing=1)) AS IDs,
 arraySort(groupArrayIf(tuple(ID,Kind,SiteTime,CRMTime,SiteCount,CRMCount),Kind!='matched')) AS Issues
 FROM leads WHERE Batch='`+batch+`' GROUP BY Channel ORDER BY Total DESC, Channel
 SETTINGS output_format_json_quote_64bit_integers=0 FORMAT JSON`)
	if e != nil || !json.Valid(data) {
		fail(fmt.Errorf("report failed: %v", e))
		return
	}
	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(map[string]any{"demo": current.Demo, "current": current, "history": history, "report": json.RawMessage(data)})
}

type registry interface {
	QueryRowContext(context.Context, string, ...any) *sql.Row
}

func save(ctx context.Context, db registry, rows []Row, opts Options, demo bool) (audit, error) {
	batch := rows[0].Batch
	var buf bytes.Buffer
	buf.WriteString("INSERT INTO leads FORMAT JSONEachRow\n")
	enc := json.NewEncoder(&buf)
	for _, row := range rows {
		if e := enc.Encode(row); e != nil {
			return audit{}, e
		}
	}
	if _, e := click(ctx, buf.String()); e != nil {
		return audit{}, e
	}
	meta, _ := json.Marshal(opts)
	item := audit{Batch: batch, Demo: demo, Options: meta}
	err := db.QueryRowContext(ctx, "insert into audits(batch,demo,options) values($1,$2,$3) returning created_at", batch, demo, string(meta)).Scan(&item.Created)
	return item, err
}
func main() {
	db, e := sql.Open("postgres", "postgres://postgres:localdemo@"+env("PGHOST", "127.0.0.1:15432")+"/postgres?sslmode=disable")
	if e != nil {
		log.Fatal(e)
	}
	if len(os.Args) > 1 {
		if err := maintenance(db, os.Args[1:]); err != nil {
			log.Fatal(err)
		}
		return
	}
	if _, e = db.Exec("create table if not exists audits(seq bigserial primary key,batch text unique,demo boolean,created_at timestamptz default now())"); e != nil {
		log.Fatal(e)
	}
	if _, e = click(context.Background(), "CREATE TABLE IF NOT EXISTS leads (Batch String,ID String,Channel String,Missing UInt8,Revenue UInt64) ENGINE=MergeTree ORDER BY (Batch,Channel,ID)"); e != nil {
		log.Fatal(e)
	}
	if _, e = db.Exec("ALTER TABLE audits ADD COLUMN IF NOT EXISTS options jsonb NOT NULL DEFAULT '{}'"); e != nil {
		log.Fatal(e)
	}
	if _, e = click(context.Background(), `ALTER TABLE leads
 ADD COLUMN IF NOT EXISTS Kind String DEFAULT if(Missing=1,'missing','matched'),
 ADD COLUMN IF NOT EXISTS SiteTime String,
 ADD COLUMN IF NOT EXISTS CRMTime String,
 ADD COLUMN IF NOT EXISTS SiteCount UInt32 DEFAULT 1,
 ADD COLUMN IF NOT EXISTS CRMCount UInt32 DEFAULT if(Missing=1,0,1)`); e != nil {
		log.Fatal(e)
	}
	app, err := openPlatform(db)
	if err != nil {
		log.Fatal(err)
	}
	log.Fatal(http.ListenAndServe(env("LISTEN", "127.0.0.1:8180"), app))
}
