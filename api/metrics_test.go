package main

import (
	"crypto/rand"
	"database/sql"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
)

func TestAnalytics(t *testing.T) {
	if os.Getenv("TEST_STACK") != "1" {
		t.Skip("requires local Compose")
	}
	name := "test_" + strings.ToLower(rand.Text())
	db, e := sql.Open("postgres", "postgres://postgres:localdemo@127.0.0.1:15432/postgres?sslmode=disable&search_path="+name)
	if e != nil {
		t.Fatal(e)
	}
	defer db.Close()
	exec := func(q string) {
		t.Helper()
		if _, e := db.Exec(q); e != nil {
			t.Fatal(e)
		}
	}
	exec("create schema " + name)
	defer exec("drop schema " + name + " cascade")
	exec(schema)
	w := worker{server: server{db: db}, key: strings.Repeat("x", 32)}
	send := func(handler http.HandlerFunc, body string, want int) {
		t.Helper()
		r := httptest.NewRequest("POST", "/", strings.NewReader(body))
		r.Header.Set("Authorization", "Bearer "+w.key)
		res := httptest.NewRecorder()
		handler(res, r)
		if res.Code != want {
			t.Fatal(res.Code, res.Body.String())
		}
	}
	send(w.events, `{"type":"visit","visitor":"v","id":"one","created_at":"2024-01-01T09:00:00Z","tags":{"utm_source":"telegram"}}`, 201)
	send(w.events, `{"type":"visit","visitor":"v","id":"two","created_at":"2024-01-02T10:00:00Z","tags":{"yclid":"click","utm_campaign":"9"}}`, 201)
	send(w.events, `{"type":"visit","visitor":"v","id":"three","created_at":"2024-01-02T11:00:00Z"}`, 201)
	send(w.hook, `{"visitor":"v","channel":"site","id":"lead","created_at":"2024-01-02T12:00:00Z"}`, 201)
	for _, code := range []int{201, 200} {
		send(w.events, `{"type":"payment","id":"p","submission":"lead","created_at":"2024-01-03T10:00:00Z","kopecks":15000}`, code)
	}
	send(w.events, `{"type":"refund","id":"r","submission":"lead","created_at":"2024-01-03T11:00:00Z","kopecks":3000}`, 201)
	send(w.events, `{"type":"payment","id":"orphan","submission":"lost","created_at":"2024-01-03T11:00:00Z","kopecks":500}`, 201)
	get := func(query string) map[string]int64 {
		t.Helper()
		r := httptest.NewRequest("GET", "/api/analytics?from=2024-01-02&to=2024-01-03&"+query, nil)
		res := httptest.NewRecorder()
		w.metrics(res, r)
		if res.Code != 200 {
			t.Fatal(query, res.Body.String())
		}
		var data struct{ Rows []metric }
		if e := json.Unmarshal(res.Body.Bytes(), &data); e != nil {
			t.Fatal(e)
		}
		m := map[string]int64{}
		for _, v := range data.Rows {
			m[v.Source] += v.Income
			m["total"] += v.Income
		}
		return m
	}
	a, b := get("model=first"), get("model=last")
	if a["telegram"] != 12000 || b["yandex"] != 12000 || a["unknown"] != 500 || a["total"] != 12500 || b["total"] != 12500 {
		t.Fatal(a, b)
	}
	if get("model=first&demo=1")["total"] == 0 || get("model=last")["total"] != 12500 {
		t.Fatal("demo isolation")
	}
}
func TestYandex(t *testing.T) {
	for _, c := range []struct {
		source, body string
		want         int64
	}{
		{"direct", "Date\tCampaignId\tCost\n2026-01-02\t42\t123.45\n", 12345},
		{"metrika", `{"total_rows":1,"data":[{"dimensions":[{"name":"2026-01-02"}],"metrics":[21.0]}]}`, 21},
	} {
		client := &http.Client{Transport: transport(func(r *http.Request) (*http.Response, error) {
			return &http.Response{StatusCode: 200, Body: io.NopCloser(strings.NewReader(c.body))}, nil
		})}
		rows, e := credentials(nil).fetchYandex(t.Context(), c.source, "2026-01-01", "2026-01-02", client)
		if e != nil || len(rows) != 1 || rows[0].value != c.want {
			t.Fatal(rows, e)
		}
	}
}
