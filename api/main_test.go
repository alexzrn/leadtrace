package main

import (
	"net/url"
	"os"
	"reflect"
	"strings"
	"testing"
)

func read(t *testing.T, s string) sheet {
	t.Helper()
	v, e := parse(strings.NewReader(s), "")
	if e != nil {
		t.Fatal(e)
	}
	return v
}
func TestDemo(t *testing.T) {
	r, _, e := reconcile(read(t, site), read(t, crm), nil)
	if e != nil {
		t.Fatal(e)
	}
	var lost, income, sales int
	for _, v := range r {
		lost += v.Missing
		income += v.Revenue
		if v.Revenue > 0 {
			sales++
		}
	}
	if len(r) != 320 || lost != 29 || income != 2525800 || sales != 49 {
		t.Fatal(len(r), lost, income, sales)
	}
}
func TestMapped(t *testing.T) {
	load := func(name string) sheet {
		b, e := os.ReadFile("../examples/" + name + "-mapped.csv")
		if e != nil {
			t.Fatal(e)
		}
		return read(t, string(b))
	}
	f := url.Values{"siteID": {"Код"}, "crmID": {"Код"}, "siteValue": {"Источник"}, "crmValue": {"Сумма"}, "siteTime": {"Дата"}, "crmTime": {"Дата"}, "zone": {"Asia/Bangkok"}}
	for range 2 {
		rows, _, e := reconcile(load("site"), load("crm"), f)
		if e != nil {
			t.Fatal(e)
		}
		kinds := map[string]string{}
		income := 0
		for _, r := range rows {
			kinds[r.ID] = r.Kind
			income += r.Revenue
		}
		if income != 1000 || !reflect.DeepEqual(kinds, map[string]string{"A": "matched", "B": "missing", "C": "duplicate", "D": "late", "E": "extra"}) {
			t.Fatal(kinds, income)
		}
	}
}
func TestPeriod(t *testing.T) {
	a := read(t, "\ufeffid\tchannel\tt\n1\tA\t2026-10-01T17:00:00Z\n2\tB\t2026-10-01T16:59:59Z\n3\tC\t2026-10-02 16:00")
	b := read(t, "id,revenue,t\n1,50,2026-10-03 01:00\n2,90,2026-10-02 03:00\n3,99,2026-10-02 16:01\n3,99,2026-10-02 16:02")
	rows, _, e := reconcile(a, b, url.Values{"zone": {"Asia/Bangkok"}, "siteTime": {"t"}, "crmTime": {"t"}, "from": {"2026-10-02"}, "to": {"2026-10-02"}})
	if e != nil || len(rows) != 2 {
		t.Fatal(rows, e)
	}
	for _, r := range rows {
		if !(r.ID == "1" && r.Kind == "late" && r.Revenue == 50 || r.ID == "3" && r.Kind == "duplicate" && r.Revenue == 0) {
			t.Fatal(r)
		}
	}
}
func TestReject(t *testing.T) {
	for _, s := range []string{"id,id\na,A", "id,channel\nA", "\xff"} {
		if _, e := parse(strings.NewReader(s), ""); e == nil {
			t.Fatal(s)
		}
	}
	for _, s := range []string{"a,-1", "a,1.2", ",1"} {
		if _, _, e := reconcile(read(t, "id,channel\na,A"), read(t, "id,revenue\n"+s), nil); e == nil {
			t.Fatal(s)
		}
	}
}
