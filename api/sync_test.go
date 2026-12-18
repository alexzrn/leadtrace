package main

import (
	"context"
	"crypto/rand"
	"database/sql"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
)

type transport func(*http.Request) (*http.Response, error)

func (f transport) RoundTrip(r *http.Request) (*http.Response, error) { return f(r) }
func fixture(t *testing.T, code int, body string) *amo {
	return &amo{"fake", "test", 42, &http.Client{Transport: transport(func(r *http.Request) (*http.Response, error) {
		if r.Header.Get("Authorization") != "Bearer test" || r.URL.Host != "fake.amocrm.ru" || r.URL.Query().Get("page") == "" {
			t.Fatal("request")
		}
		return &http.Response{StatusCode: code, Header: http.Header{"Retry-After": {"90"}}, Body: io.NopCloser(strings.NewReader(body))}, nil
	})}}
}

const first = `{"_links":{"next":{"href":"unused"}},"_embedded":{"leads":[{"id":5,"created_at":1704067300,"custom_fields_values":[{"field_id":42,"values":[{"value":"abc"}]}]}]}}`

func TestPull(t *testing.T) {
	p, e := fixture(t, 200, first).Pull(t.Context(), 1)
	if e != nil || !p.More || len(p.Entries) != 1 || p.Entries[0].Submission != "abc" {
		t.Fatal(p, e)
	}
	for _, code := range []int{401, 429, 503} {
		_, e = fixture(t, code, "").Pull(t.Context(), 2)
		se, ok := e.(syncError)
		if !ok || se.permanent != (code == 401) || se.wait != 90 {
			t.Fatal(e)
		}
	}
}
func TestSync(t *testing.T) {
	if os.Getenv("TEST_STACK") != "1" {
		t.Skip("requires local Compose")
	}
	const dsn = "postgres://postgres:localdemo@127.0.0.1:15432/postgres?sslmode=disable"
	name := "test_" + strings.ToLower(rand.Text())
	db, e := sql.Open("postgres", dsn+"&search_path="+name)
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
	exec(schema + "create table audits (like public.audits including defaults)")
	w := worker{server{db: db}, fixture(t, 200, first), "fixture", strings.Repeat("x", 32)}
	for _, code := range []int{401, 201, 200} {
		req := httptest.NewRequest("POST", "/api/webhook", strings.NewReader(`{"id":"abc","channel":"A","created_at":"2024-01-01T00:00:00Z"}`))
		if code != 401 {
			req.Header.Set("Authorization", "Bearer "+w.key)
		}
		rw := httptest.NewRecorder()
		w.hook(rw, req)
		if rw.Code != code {
			t.Fatal(rw.Code)
		}
	}
	run := func(state string) {
		t.Helper()
		if _, e := w.step(); e != nil {
			t.Fatal(e)
		}
		var got string
		if e := db.QueryRow("select state from sync_jobs order by id desc limit 1").Scan(&got); e != nil || got != state {
			t.Fatal(got, e)
		}
	}
	if e := w.enqueue(true); e != nil {
		t.Fatal(e)
	}
	run("running")
	w.adapter = fixture(t, 429, "")
	run("retry")
	var count int
	if e = db.QueryRow("select count(*) from audits").Scan(&count); e != nil || count != 0 {
		t.Fatal(count, e)
	}
	exec("update sync_jobs set due=now()")
	w.adapter = fixture(t, 200, `{"_embedded":{"leads":[]}}`)
	run("done")
	var batch string
	if e = db.QueryRow("select batch from audits").Scan(&batch); e != nil {
		t.Fatal(e)
	}
	defer click(context.Background(), fmt.Sprintf("ALTER TABLE leads DELETE WHERE Batch='%s' SETTINGS mutations_sync=1", batch))
	b, e := click(t.Context(), fmt.Sprintf("SELECT Kind FROM leads WHERE Batch='%s'", batch))
	if e != nil || string(b) != "matched\n" {
		t.Fatal(string(b), e)
	}
	if e = w.enqueue(true); e != nil {
		t.Fatal(e)
	}
	w.adapter = fixture(t, 401, "")
	run("failed")
	if e = db.QueryRow("select count(*) from sync_errors").Scan(&count); e != nil || count != 2 {
		t.Fatal(count, e)
	}
}
