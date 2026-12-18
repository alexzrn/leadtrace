package main

import (
	"bytes"
	"context"
	"encoding/csv"
	"encoding/json"
	"fmt"
	"io"
	"math"
	"net/http"
	"net/url"
	"os"
	"strconv"
	"strings"
	"time"
)

func directReady() bool { return os.Getenv("DIRECT_TOKEN") != "" }
func metrikaReady() bool {
	return os.Getenv("METRIKA_TOKEN") != "" && os.Getenv("METRIKA_COUNTER") != ""
}

type daily struct {
	day, campaign string
	value         int64
}

var yandexClient = &http.Client{Timeout: 20 * time.Second, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}

func fetchYandex(ctx context.Context, provider, start, end string, client *http.Client) ([]daily, error) {
	var req *http.Request
	if provider == "direct" {
		params := map[string]any{"SelectionCriteria": map[string]string{"DateFrom": start, "DateTo": end}, "FieldNames": []string{"Date", "CampaignId", "Cost"}, "ReportName": "LeadTrace " + start + " " + end, "ReportType": "CAMPAIGN_PERFORMANCE_REPORT", "DateRangeType": "CUSTOM_DATE", "Format": "TSV", "IncludeVAT": "NO", "IncludeDiscount": "NO"}
		body, _ := json.Marshal(map[string]any{"params": params})
		req, _ = http.NewRequestWithContext(ctx, "POST", "https://api.direct.yandex.com/json/v5/reports", bytes.NewReader(body))
		req.Header.Set("Authorization", "Bearer "+os.Getenv("DIRECT_TOKEN"))
		req.Header.Set("Content-Type", "application/json; charset=utf-8")
		if login := os.Getenv("DIRECT_LOGIN"); login != "" {
			req.Header.Set("Client-Login", login)
		}
		req.Header.Set("processingMode", "auto")
		req.Header.Set("returnMoneyInMicros", "false")
		req.Header.Set("skipReportHeader", "true")
		req.Header.Set("skipReportSummary", "true")
	} else {
		q := url.Values{"ids": {os.Getenv("METRIKA_COUNTER")}, "metrics": {"ym:s:visits"}, "dimensions": {"ym:s:date"}, "date1": {start}, "date2": {end}, "limit": {"100"}, "accuracy": {"full"}}
		req, _ = http.NewRequestWithContext(ctx, "GET", "https://api-metrika.yandex.net/stat/v1/data?"+q.Encode(), nil)
		req.Header.Set("Authorization", "OAuth "+os.Getenv("METRIKA_TOKEN"))
	}
	res, e := client.Do(req)
	if e != nil {
		return nil, fmt.Errorf("Нет связи с Яндексом")
	}
	defer res.Body.Close()
	if res.StatusCode == 201 || res.StatusCode == 202 {
		n, _ := strconv.Atoi(res.Header.Get("retryIn"))
		return nil, fmt.Errorf("Отчёт готовится. Повторите через %d с", max(n, 5))
	}
	if res.StatusCode != 200 {
		return nil, fmt.Errorf("Яндекс · HTTP %d", res.StatusCode)
	}
	data, e := io.ReadAll(io.LimitReader(res.Body, 16<<20))
	bad := fmt.Errorf("Неполный или неверный ответ Яндекса")
	if e != nil || len(data) >= 16<<20 {
		return nil, bad
	}
	var out []daily
	if provider == "direct" {
		rd := csv.NewReader(bytes.NewReader(data))
		rd.Comma = '\t'
		h, e := rd.Read()
		if e != nil || strings.Join(h, ",") != "Date,CampaignId,Cost" {
			return nil, bad
		}
		for {
			v, e := rd.Read()
			if e == io.EOF {
				break
			}
			if e != nil {
				return nil, bad
			}
			whole, frac, _ := strings.Cut(v[2], ".")
			if len(frac) > 2 || whole == "" || v[1] == "" {
				return nil, bad
			}
			value, e := strconv.ParseInt(whole+(frac + "00")[:2], 10, 64)
			if e != nil || value < 0 {
				return nil, bad
			}
			out = append(out, daily{v[0], v[1], value})
		}
	} else {
		var m struct {
			Data []struct {
				Dimensions []struct{ Name string }
				Metrics    []float64
			}
			Total   int `json:"total_rows"`
			Sampled bool
		}
		if json.Unmarshal(data, &m) != nil || m.Data == nil || m.Total != len(m.Data) || m.Sampled {
			return nil, bad
		}
		for _, v := range m.Data {
			if len(v.Dimensions) != 1 || len(v.Metrics) != 1 || v.Metrics[0] < 0 || math.Trunc(v.Metrics[0]) != v.Metrics[0] || v.Metrics[0] > 9e15 {
				return nil, bad
			}
			out = append(out, daily{v.Dimensions[0].Name, "", int64(v.Metrics[0])})
		}
	}
	for _, v := range out {
		if _, e := time.Parse(time.DateOnly, v.day); e != nil || v.day < start || v.day > end {
			return nil, bad
		}
	}
	return out, nil
}
func (s server) importYandex(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	provider := q.Get("source")
	if _, e := dates(r); e != nil || !(provider == "direct" && directReady() || provider == "metrika" && metrikaReady()) {
		http.Error(w, "Проверьте период и настройки подключения", 400)
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 60*time.Second)
	defer cancel()
	a, b := q.Get("from"), q.Get("to")
	data, e := fetchYandex(ctx, provider, a, b, yandexClient)
	if e != nil {
		http.Error(w, e.Error(), 502)
		return
	}
	fail := func() { http.Error(w, "Не удалось сохранить данные", 503) }
	tx, e := s.db.BeginTx(ctx, nil)
	if e != nil {
		fail()
		return
	}
	defer tx.Rollback()
	table := "spend"
	if provider == "metrika" {
		table = "metrika"
	}
	if _, e = tx.ExecContext(ctx, "delete from "+table+" where day between $1 and $2", a, b); e != nil {
		fail()
		return
	}
	for _, d := range data {
		if provider == "direct" {
			_, e = tx.ExecContext(ctx, "insert into spend values($1,$2,$3)", d.day, d.campaign, d.value)
		} else {
			_, e = tx.ExecContext(ctx, "insert into metrika values($1,$2)", d.day, d.value)
		}
		if e != nil {
			fail()
			return
		}
	}
	if tx.Commit() != nil {
		fail()
		return
	}
	json.NewEncoder(w).Encode(map[string]int{"count": len(data)})
}
