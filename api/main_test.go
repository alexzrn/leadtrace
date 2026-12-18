package main

import (
	"strings"
	"testing"
)

func TestDemo(t *testing.T) {
	a, e := CSV("channel").Read(strings.NewReader(site))
	if e != nil {
		t.Fatal(e)
	}
	b, e := CSV("revenue").Read(strings.NewReader(crm))
	if e != nil {
		t.Fatal(e)
	}
	r, e := reconcile(a, b)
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
func TestReject(t *testing.T) {
	for _, s := range []string{"id,channel\na,A\na,B", "id,channel\n,A", "id,revenue\na,1"} {
		if _, e := CSV("channel").Read(strings.NewReader(s)); e == nil {
			t.Fatal(s)
		}
	}
	for _, m := range []map[string]string{{"a": "-1"}, {"a": "1.2"}, {"b": "0"}} {
		if _, e := reconcile(map[string]string{"a": "A"}, m); e == nil {
			t.Fatal(m)
		}
	}
}
