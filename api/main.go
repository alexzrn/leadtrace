package main

import (
	"bytes"
	"context"
	"crypto/rand"
	"database/sql"
	_ "embed"
	"encoding/csv"
	"encoding/json"
	"fmt"
	_ "github.com/lib/pq"
	"io"
	"log"
	"net/http"
	"os"
	"strconv"
	"strings"
	"time"
)

//go:embed demo/site.csv
var site string

//go:embed demo/crm.csv
var crm string

type Row struct {
	Batch, ID, Channel string
	Missing, Revenue   int
}
type Adapter interface {
	Read(io.Reader) (map[string]string, error)
}
type CSV string

func (field CSV) Read(r io.Reader) (map[string]string, error) {
	rd := csv.NewReader(r)
	h, e := rd.Read()
	if e != nil || len(h) != 2 || strings.TrimPrefix(h[0], "\ufeff") != "id" || h[1] != string(field) {
		return nil, fmt.Errorf("Ожидается id,%s", field)
	}
	m := map[string]string{}
	for {
		v, e := rd.Read()
		if e == io.EOF {
			break
		}
		if e != nil || len(m) >= 10000 {
			return nil, fmt.Errorf("Ошибка CSV или больше 10 000 строк")
		}
		id, val := strings.TrimSpace(v[0]), strings.TrimSpace(v[1])
		if id == "" || val == "" || m[id] != "" || len(id) > 100 || len(val) > 100 {
			return nil, fmt.Errorf("Пустое поле, длинное значение или повтор ID в %s", field)
		}
		m[id] = val
	}
	return m, nil
}
func reconcile(a, b map[string]string) ([]Row, error) {
	if len(a) == 0 {
		return nil, fmt.Errorf("Нет заявок сайта")
	}
	batch := fmt.Sprintf("%x", rand.Text())
	rows := []Row{}
	for id, val := range b {
		n, e := strconv.Atoi(val)
		if e != nil || n < 0 || n > 1e10 {
			return nil, fmt.Errorf("Выручка должна быть целым числом от 0 до 10 млрд ₽")
		}
		if a[id] == "" {
			return nil, fmt.Errorf("В CRM есть ID вне выгрузки сайта")
		}
	}
	for id, ch := range a {
		v, ok := b[id]
		n, _ := strconv.Atoi(v)
		r := Row{batch, id, ch, 0, n}
		if !ok {
			r.Missing = 1
		}
		rows = append(rows, r)
	}
	return rows, nil
}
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

type server struct{ db *sql.DB }

func (s server) report(w http.ResponseWriter, r *http.Request) {
	ctx, cancel := context.WithTimeout(r.Context(), 15*time.Second)
	defer cancel()
	fail := func(e error) { log.Print(e); http.Error(w, "Хранилище недоступно", 503) }
	var batch string
	var demo bool
	e := s.db.QueryRowContext(ctx, "select batch,demo from audits order by seq desc limit 1").Scan(&batch, &demo)
	if e != nil && e != sql.ErrNoRows {
		fail(e)
		return
	}
	if batch == "" || r.Method == "POST" {
		demo = r.Method == "GET" || r.URL.Query().Get("demo") == "1"
		var a, b io.Reader = strings.NewReader(site), strings.NewReader(crm)
		if !demo {
			r.Body = http.MaxBytesReader(w, r.Body, 4<<20)
			f, _, e := r.FormFile("site")
			if e != nil {
				http.Error(w, "Нужны два CSV до 4 МБ суммарно", 400)
				return
			}
			defer f.Close()
			g, _, e := r.FormFile("crm")
			if e != nil {
				http.Error(w, "Нет файла CRM", 400)
				return
			}
			defer g.Close()
			a, b = f, g
		}
		var sa, ca Adapter = CSV("channel"), CSV("revenue")
		x, e := sa.Read(a)
		if e != nil {
			http.Error(w, e.Error(), 400)
			return
		}
		y, e := ca.Read(b)
		if e != nil {
			http.Error(w, e.Error(), 400)
			return
		}
		rows, e := reconcile(x, y)
		if e != nil {
			http.Error(w, e.Error(), 400)
			return
		}
		batch = rows[0].Batch
		var buf bytes.Buffer
		buf.WriteString("INSERT INTO leads FORMAT JSONEachRow\n")
		enc := json.NewEncoder(&buf)
		for _, row := range rows {
			enc.Encode(row)
		}
		if _, e = click(ctx, buf.String()); e != nil {
			fail(e)
			return
		}
		if _, e = s.db.ExecContext(ctx, "insert into audits(batch,demo) values($1,$2)", batch, demo); e != nil {
			fail(e)
			return
		}
	}
	if len(batch) != 52 || strings.Trim(batch, "0123456789abcdef") != "" {
		fail(fmt.Errorf("invalid batch"))
		return
	}
	data, e := click(ctx, "SELECT Channel, count() AS Total, sum(Missing) AS Lost, sum(Revenue) AS Income, countIf(Revenue>0) AS Sales, arraySort(groupArrayIf(ID,Missing=1)) AS IDs FROM leads WHERE Batch='"+batch+"' GROUP BY Channel ORDER BY Total DESC, Channel SETTINGS output_format_json_quote_64bit_integers=0 FORMAT JSON")
	if e != nil || !json.Valid(data) {
		fail(fmt.Errorf("report failed"))
		return
	}
	w.Header().Set("Content-Type", "application/json")
	fmt.Fprintf(w, `{"demo":%t,"report":%s}`, demo, data)
}
func main() {
	db, e := sql.Open("postgres", "postgres://postgres:localdemo@"+env("PGHOST", "127.0.0.1:15432")+"/postgres?sslmode=disable")
	if e != nil {
		log.Fatal(e)
	}
	if _, e = db.Exec("create table if not exists audits(seq bigserial primary key,batch text unique,demo boolean,created_at timestamptz default now())"); e != nil {
		log.Fatal(e)
	}
	if _, e = click(context.Background(), "CREATE TABLE IF NOT EXISTS leads (Batch String,ID String,Channel String,Missing UInt8,Revenue UInt64) ENGINE=MergeTree ORDER BY (Batch,Channel,ID)"); e != nil {
		log.Fatal(e)
	}
	for _, method := range []string{"GET", "POST"} {
		http.HandleFunc(method+" /api/report", server{db}.report)
	}
	log.Fatal(http.ListenAndServe(env("LISTEN", "127.0.0.1:8180"), nil))
}
