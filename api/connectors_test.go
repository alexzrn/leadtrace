package main

import (
	"crypto/rand"
	"database/sql"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
)

func clientWith(body string) *http.Client {
	return &http.Client{Transport: transport(func(r *http.Request) (*http.Response, error) {
		return &http.Response{StatusCode: 200, Body: io.NopCloser(strings.NewReader(body))}, nil
	})}
}
func TestProviders(t *testing.T) {
	b := bitrix{"https://example.invalid", "UF_CRM_ID", clientWith(`{"result":{"items":[{"id":812,"createdTime":"2026-01-10T09:00:00+03:00","UF_CRM_ID":"lead-5"}]},"next":50}`)}
	page, e := b.Pull(t.Context(), 1)
	if e != nil || !page.More || len(page.Entries) != 1 || page.Entries[0].Submission != "lead-5" || page.Entries[0].DealID != 812 {
		t.Fatal(page, e)
	}
	t.Setenv("VK_CAMPAIGN_IDS", "123")
	c := clientWith(`{"items":[{"id":123,"rows":[{"date":"2026-01-10","base":{"spent":"33.50"}}]}]}`)
	rows, e := credentials(nil).fetchVK(t.Context(), "2026-01-09", "2026-01-11", c)
	if e != nil || len(rows) != 1 || rows[0].value != 3350 {
		t.Fatal(rows, e)
	}
	t.Setenv("VK_CAMPAIGN_IDS", "123,124")
	if _, e = credentials(nil).fetchVK(t.Context(), "2026-01-09", "2026-01-11", c); e == nil {
		t.Fatal("missing campaign")
	}
}
func TestConnectors(t *testing.T) {
	if os.Getenv("TEST_STACK") != "1" {
		t.Skip("requires Compose")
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
	exec(schema)
	s := server{db: db}
	exec("update connectors set enabled=true where name in ('rest','tilda','telegram')")
	key := strings.Repeat("A", 32)
	for _, v := range []struct{ source, header, prefix, body string }{
		{"telegram", "X-Telegram-Bot-Api-Secret-Token", "", `{"update_id":928,"message":{"text":"/start","chat":{"type":"private"},"date":1700000000}}`},
		{"tilda", "X-Tilda-Key", "", "tranid=123&utm_source=Search"},
		{"rest", "Authorization", "Bearer ", `{"id":"R","channel":"Email"}`},
	} {
		t.Setenv(strings.ToUpper(v.source)+"_KEY", key)
		for _, status := range []int{401, 200, 200} {
			r := httptest.NewRequest("POST", "/", strings.NewReader(v.body))
			r.SetPathValue("source", v.source)
			if status == 200 {
				r.Header.Set(v.header, v.prefix+key)
			}
			if v.source == "tilda" {
				r.Header.Set("Content-Type", "application/x-www-form-urlencoded")
			}
			rw := httptest.NewRecorder()
			s.receive(rw, r)
			if rw.Code != status {
				t.Fatal(v.source, rw.Code)
			}
		}
	}
	var n int
	if e = db.QueryRow("select count(*) from submissions").Scan(&n); e != nil || n != 3 {
		t.Fatal(n, e)
	}
	exec("insert into spend values('2026-01-10','123',8100)")
	t.Setenv("VK_CAMPAIGN_IDS", "123")
	t.Setenv("VK_ADS_TOKEN", "test")
	old := yandexClient
	defer func() { yandexClient = old }()
	yandexClient = clientWith(`{"items":[{"id":123,"rows":[{"date":"2026-01-10","base":{"spent":"33.50"}}]}]}`)
	exec("update connectors set enabled=true where name='vk'")
	s.runDue()
	var result string
	if e = db.QueryRow("select result from connectors where name='vk' and last_run is not null and next_run>now()").Scan(&result); e != nil || result == "" {
		t.Fatal(result, e)
	}
	for range 2 {
		if _, e = s.importRange(t.Context(), "vk", "2026-01-10", "2026-01-10"); e != nil {
			t.Fatal(e)
		}
	}
	if e = db.QueryRow("select sum(v.kopecks+s.kopecks) from vk_spend v join spend s using (campaign,day)").Scan(&n); e != nil || n != 11450 {
		t.Fatal(n, e)
	}
}
