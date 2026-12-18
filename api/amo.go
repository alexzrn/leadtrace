package main

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"regexp"
	"strconv"
	"strings"
	"time"
)

type Deal struct {
	ID      int64 `json:"id"`
	Created int64 `json:"created_at"`
	Deleted bool  `json:"is_deleted"`
	Fields  []struct {
		ID     int64 `json:"field_id"`
		Values []struct {
			Value any `json:"value"`
		} `json:"values"`
	} `json:"custom_fields_values"`
}
type Remote struct {
	DealID     int64
	Submission string
	Created    time.Time
}
type Page struct {
	Entries []Remote
	More    bool
}
type PullAdapter interface {
	Pull(context.Context, int) (Page, error)
}
type amo struct {
	domain, token string
	field         int64
	client        *http.Client
}

func (keys credentials) config() *amo {
	d, t := keys.get("AMO_SUBDOMAIN"), keys.get("AMO_TOKEN")
	f, e := strconv.ParseInt(keys.get("AMO_FIELD_ID"), 10, 64)
	if e != nil || f <= 0 || t == "" || !regexp.MustCompile("^[a-z0-9][a-z0-9-]{0,62}$").MatchString(d) {
		return nil
	}
	return &amo{d, t, f, &http.Client{Timeout: 20 * time.Second, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}}
}

type syncError struct {
	message   string
	wait      int
	permanent bool
}

func (e syncError) Error() string { return e.message }
func (a *amo) Pull(ctx context.Context, page int) (Page, error) {
	var out Page
	req, e := http.NewRequestWithContext(ctx, "GET", fmt.Sprintf("https://%s.amocrm.ru/api/v4/leads?limit=250&page=%d&order[id]=asc", a.domain, page), nil)
	if e != nil {
		return out, e
	}
	req.Header.Set("Authorization", "Bearer "+a.token)
	res, e := a.client.Do(req)
	if e != nil {
		return out, syncError{"Нет связи с amoCRM", 0, false}
	}
	defer res.Body.Close()
	if res.StatusCode == 204 {
		return out, nil
	}
	if res.StatusCode != 200 {
		delay, _ := strconv.Atoi(res.Header.Get("Retry-After"))
		if t, err := http.ParseTime(res.Header.Get("Retry-After")); err == nil {
			delay = int(time.Until(t).Seconds()) + 1
		}
		return out, syncError{fmt.Sprintf("amoCRM · HTTP %d", res.StatusCode), delay, res.StatusCode < 500 && res.StatusCode != 429 && res.StatusCode != 408}
	}
	var data struct {
		Links struct {
			Next *struct{} `json:"next"`
		} `json:"_links"`
		Embedded struct {
			Leads []Deal `json:"leads"`
		} `json:"_embedded"`
	}
	decoder := json.NewDecoder(io.LimitReader(res.Body, 32<<20))
	decoder.UseNumber()
	if decoder.Decode(&data) != nil || data.Embedded.Leads == nil {
		return out, syncError{"Неверный ответ amoCRM", 0, false}
	}
	out.More = data.Links.Next != nil
	for _, d := range data.Embedded.Leads {
		if d.Deleted {
			continue
		}
		for _, f := range d.Fields {
			if f.ID != a.field || len(f.Values) == 0 || f.Values[0].Value == nil {
				continue
			}
			v := strings.TrimSpace(fmt.Sprint(f.Values[0].Value))
			if v == "" {
				continue
			}
			if d.ID <= 0 || d.Created <= 0 || len(v) > 100 || strings.ContainsRune(v, 0) {
				return out, syncError{"Некорректные поля сделки", 0, true}
			}
			out.Entries = append(out.Entries, Remote{d.ID, v, time.Unix(d.Created, 0).UTC()})
			break
		}
	}
	return out, nil
}
