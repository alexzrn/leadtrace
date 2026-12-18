package main

import (
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestDemoBoundary(t *testing.T) {
	t.Setenv("DEMO_ONLY", "1")
	demo := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Query().Get("demo") != "1" {
			t.Fatal("expected forced sample")
		}
		w.WriteHeader(200)
	})
	p := platform{projects: map[string]workspace{"demo": {handler: demo}}}
	for _, test := range []struct {
		method, path string
		status       int
	}{
		{"GET", "account", 200}, {"POST", "account", 403}, {"GET", "analytics?demo=0", 200}, {"GET", "report", 200}, {"POST", "report", 403}, {"GET", "connectors", 403}, {"POST", "events", 403}, {"POST", "webhook", 403}, {"POST", "inbound/rest", 403},
	} {
		r := httptest.NewRequest(test.method, "/api/"+test.path, nil)
		r.Header.Set("X-Leadtrace", "1")
		w := httptest.NewRecorder()
		p.ServeHTTP(w, r)
		if w.Code != test.status {
			t.Fatal(test, w.Code)
		}
	}
}
func TestMasterKey(t *testing.T) {
	t.Setenv("KEY_DIR", t.TempDir())
	a, e := master()
	if e != nil {
		t.Fatal(e)
	}
	blob := a.Seal(nil, nil, []byte("sample"), []byte("one"))
	b, e := master()
	if e != nil {
		t.Fatal(e)
	}
	if _, e = b.Open(nil, nil, blob, []byte("two")); e == nil {
		t.Fatal("accepted different project")
	}
	if v, e := b.Open(nil, nil, blob, []byte("one")); e != nil || string(v) != "sample" {
		t.Fatal(e)
	}
}
