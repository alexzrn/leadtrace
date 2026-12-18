package main

import (
	"crypto/rand"
	"encoding/csv"
	"fmt"
	"io"
	"net/url"
	"slices"
	"strconv"
	"strings"
	"time"
	_ "time/tzdata"
	"unicode/utf8"
)

type Row struct {
	Batch, ID, Channel, Kind, SiteTime, CRMTime string
	Missing, Revenue, SiteCount, CRMCount       int
}
type sheet struct {
	Headers   []string
	Rows      [][]string
	Separator string
}

func parse(r io.Reader, sep string) (sheet, error) {
	raw, e := io.ReadAll(r)
	if e != nil || !utf8.Valid(raw) || strings.ContainsRune(string(raw), 0) {
		return sheet{}, fmt.Errorf("Требуется CSV в UTF-8")
	}
	text := strings.TrimPrefix(string(raw), "\ufeff")
	for _, d := range []rune{',', ';', '\t'} {
		if sep != "" && sep != string(d) {
			continue
		}
		rd := csv.NewReader(strings.NewReader(text))
		rd.Comma = d
		h, e := rd.Read()
		if e != nil || len(h) < 2 {
			continue
		}
		if len(h) > 128 {
			return sheet{}, fmt.Errorf("Больше 128 столбцов")
		}
		for i, v := range h {
			h[i] = strings.TrimSpace(v)
			if h[i] == "" || len(h[i]) > 150 || slices.Contains(h[:i], h[i]) {
				return sheet{}, fmt.Errorf("Проверьте названия столбцов")
			}
		}
		s := sheet{h, [][]string{}, string(d)}
		for {
			v, e := rd.Read()
			if e == io.EOF {
				return s, nil
			}
			if e != nil || len(s.Rows) >= 10000 {
				return sheet{}, fmt.Errorf("Ошибка CSV в записи %d или превышен лимит 10 000", len(s.Rows)+1)
			}
			s.Rows = append(s.Rows, v)
		}
	}
	return sheet{}, fmt.Errorf("Проверьте разделитель и заголовки CSV")
}

type Options struct {
	Project, Zone, From, To string
	Minutes                 int
	Source                  string
}
type entry struct {
	value string
	stamp time.Time
	count int
}

func timestamp(s string, loc *time.Location) (time.Time, error) {
	for _, layout := range []string{time.RFC3339, "2006-01-02 15:04:05", "2006-01-02 15:04", "02.01.2006 15:04:05", "02.01.2006 15:04", "2006-01-02T15:04"} {
		if t, e := time.ParseInLocation(layout, s, loc); e == nil {
			return t, nil
		}
	}
	return time.Time{}, fmt.Errorf("Неверное время")
}

type Adapter interface {
	Read(sheet, url.Values, *time.Location) (map[string]entry, error)
}
type CSV string

func (c CSV) Read(s sheet, f url.Values, loc *time.Location) (map[string]entry, error) {
	key := string(c)
	idx := func(k, def string) int {
		v := f.Get(key + k)
		if v == "" {
			v = def
		}
		return slices.Index(s.Headers, v)
	}
	id, val, tm := idx("ID", "id"), idx("Value", map[bool]string{true: "channel", false: "revenue"}[key == "site"]), idx("Time", "")
	if id < 0 || val < 0 || id == val || tm == id || tm == val || tm < 0 && f.Get(key+"Time") != "" {
		return nil, fmt.Errorf("%s — выберите разные существующие столбцы", key)
	}
	out := map[string]entry{}
	for i, v := range s.Rows {
		k, x := strings.TrimSpace(v[id]), strings.TrimSpace(v[val])
		if k == "" || x == "" || len(k) > 100 || len(x) > 100 {
			return nil, fmt.Errorf("%s · строка %d — пустое или длинное поле", key, i+2)
		}
		if key == "crm" {
			n, e := strconv.Atoi(x)
			if e != nil || n < 0 || n > 1e10 {
				return nil, fmt.Errorf("CRM · строка %d — нужны целые рубли от 0 до 10 млрд", i+2)
			}
		}
		var t time.Time
		if tm >= 0 {
			var e error
			t, e = timestamp(strings.TrimSpace(v[tm]), loc)
			if e != nil {
				return nil, fmt.Errorf("%s · строка %d — неверная дата", key, i+2)
			}
		}
		old := out[k]
		if old.count == 0 || t.Before(old.stamp) {
			old.value = x
			old.stamp = t
		}
		old.count++
		out[k] = old
	}
	return out, nil
}
func stamp(t time.Time) string {
	if t.IsZero() {
		return ""
	}
	return t.UTC().Format(time.RFC3339Nano)
}
func reconcile(siteSheet, crmSheet sheet, f url.Values) ([]Row, Options, error) {
	o := Options{strings.TrimSpace(f.Get("project")), f.Get("zone"), f.Get("from"), f.Get("to"), 60, "csv"}
	if o.Project == "" {
		o.Project = "Основной"
	}
	if o.Zone == "" {
		o.Zone = "UTC"
	}
	loc, e := time.LoadLocation(o.Zone)
	if e != nil || len(o.Project) > 100 || !utf8.ValidString(o.Project) || strings.ContainsRune(o.Project, 0) {
		return nil, o, fmt.Errorf("Проверьте проект и часовой пояс")
	}
	if v := f.Get("minutes"); v != "" {
		o.Minutes, e = strconv.Atoi(v)
		if e != nil || o.Minutes < 1 || o.Minutes > 43200 {
			return nil, o, fmt.Errorf("Порог от 1 до 43 200 минут")
		}
	}
	for _, v := range []string{o.From, o.To} {
		if v != "" {
			if _, e := time.Parse("2006-01-02", v); e != nil || f.Get("siteTime") == "" {
				return nil, o, fmt.Errorf("Для периода укажите дату заявки сайта")
			}
		}
	}
	if o.To != "" && o.From > o.To {
		return nil, o, fmt.Errorf("Проверьте границы периода")
	}
	var sa, ca Adapter = CSV("site"), CSV("crm")
	a, e := sa.Read(siteSheet, f, loc)
	if e != nil {
		return nil, o, e
	}
	b, e := ca.Read(crmSheet, f, loc)
	if e != nil {
		return nil, o, e
	}
	batch := fmt.Sprintf("%x", rand.Text())
	rows := []Row{}
	for id, x := range a {
		y := b[id]
		delete(b, id)
		day := x.stamp.In(loc).Format("2006-01-02")
		if day < o.From || o.To != "" && day > o.To {
			continue
		}
		r := Row{Batch: batch, ID: id, Channel: x.value, SiteCount: x.count, CRMCount: y.count, SiteTime: stamp(x.stamp), CRMTime: stamp(y.stamp), Kind: "matched"}
		switch {
		case x.count > 1 || y.count > 1:
			r.Kind = "duplicate"
		case y.count == 0:
			r.Kind = "missing"
			r.Missing = 1
		default:
			r.Revenue, _ = strconv.Atoi(y.value)
			if !x.stamp.IsZero() && !y.stamp.IsZero() && y.stamp.Sub(x.stamp) > time.Duration(o.Minutes)*time.Minute {
				r.Kind = "late"
			}
		}
		rows = append(rows, r)
	}
	if len(rows) == 0 {
		return nil, o, fmt.Errorf("Нет заявок сайта за период")
	}
	for id, y := range b {
		day := y.stamp.In(loc).Format("2006-01-02")
		if !y.stamp.IsZero() && (day < o.From || o.To != "" && day > o.To) {
			continue
		}
		kind := "extra"
		if y.count > 1 {
			kind = "duplicate"
		}
		rows = append(rows, Row{Batch: batch, ID: id, Kind: kind, CRMCount: y.count, CRMTime: stamp(y.stamp)})
	}
	return rows, o, nil
}
