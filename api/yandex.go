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

	"strconv"
	"strings"
	"time"
)

func (keys credentials) directReady() bool { return keys.get("DIRECT_TOKEN") != "" }
func (keys credentials) metrikaReady() bool {
	return keys.get("METRIKA_TOKEN") != "" && keys.get("METRIKA_COUNTER") != ""
}

type daily struct {
	day, campaign string
	value         int64
}

var yandexClient = &http.Client{Timeout: 20 * time.Second, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}

func (keys credentials) fetchYandex(ctx context.Context, provider, start, end string, client *http.Client) ([]daily, error) {
	var req *http.Request
	if provider == "direct" {
		params := map[string]any{"SelectionCriteria": map[string]string{"DateFrom": start, "DateTo": end}, "FieldNames": []string{"Date", "CampaignId", "Cost"}, "ReportName": "LeadTrace " + start + " " + end, "ReportType": "CAMPAIGN_PERFORMANCE_REPORT", "DateRangeType": "CUSTOM_DATE", "Format": "TSV", "IncludeVAT": "NO", "IncludeDiscount": "NO"}
		body, _ := json.Marshal(map[string]any{"params": params})
		req, _ = http.NewRequestWithContext(ctx, "POST", "https://api.direct.yandex.com/json/v5/reports", bytes.NewReader(body))
		req.Header.Set("Authorization", "Bearer "+keys.get("DIRECT_TOKEN"))
		req.Header.Set("Content-Type", "application/json; charset=utf-8")
		if login := keys.get("DIRECT_LOGIN"); login != "" {
			req.Header.Set("Client-Login", login)
		}
		req.Header.Set("processingMode", "auto")
		req.Header.Set("returnMoneyInMicros", "false")
		req.Header.Set("skipReportHeader", "true")
		req.Header.Set("skipReportSummary", "true")
	} else {
		q := url.Values{"ids": {keys.get("METRIKA_COUNTER")}, "metrics": {"ym:s:visits"}, "dimensions": {"ym:s:date"}, "date1": {start}, "date2": {end}, "limit": {"100"}, "accuracy": {"full"}}
		req, _ = http.NewRequestWithContext(ctx, "GET", "https://api-metrika.yandex.net/stat/v1/data?"+q.Encode(), nil)
		req.Header.Set("Authorization", "OAuth "+keys.get("METRIKA_TOKEN"))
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
	if _, e := dates(r); e != nil || !(provider == "direct" && s.directReady() || provider == "metrika" && s.metrikaReady() || provider == "vk" && s.vkReady()) {
		http.Error(w, "Проверьте период и настройки подключения", 400)
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 60*time.Second)
	defer cancel()
	a, b := q.Get("from"), q.Get("to")
	n, e := s.importRange(ctx, provider, a, b)
	if e != nil {
		http.Error(w, e.Error(), 502)
		return
	}
	json.NewEncoder(w).Encode(map[string]int{"count": n})
}
func (s server) importRange(ctx context.Context, provider, a, b string) (int, error) {
	var data []daily
	var e error
	if provider == "vk" {
		data, e = s.fetchVK(ctx, a, b, yandexClient)
	} else {
		data, e = s.fetchYandex(ctx, provider, a, b, yandexClient)
	}
	if e != nil {
		return 0, e
	}
	failure := fmt.Errorf("Не удалось сохранить данные")
	tx, e := s.db.BeginTx(ctx, nil)
	if e != nil {
		return 0, failure
	}
	defer tx.Rollback()
	table := map[string]string{"metrika": "metrika", "vk": "vk_spend", "direct": "spend"}[provider]
	if table == "" {
		return 0, failure
	}
	if _, e = tx.ExecContext(ctx, "delete from "+table+" where day between $1 and $2", a, b); e != nil {
		return 0, failure
	}
	for _, d := range data {
		if provider == "metrika" {
			_, e = tx.ExecContext(ctx, "insert into metrika values($1,$2)", d.day, d.value)
		} else {
			_, e = tx.ExecContext(ctx, "insert into "+table+" values($1,$2,$3)", d.day, d.campaign, d.value)
		}
		if e != nil {
			return 0, failure
		}
	}
	if tx.Commit() != nil {
		return 0, failure
	}
	return len(data), nil
}
func (s server) scheduleAds(ctx context.Context) {
	for ctx.Err() == nil {
		s.runDue()
		time.Sleep(30 * time.Second)
	}
}
func (s server) runDue() {
	for _, name := range []string{"direct", "metrika", "vk"} {
		if !s.ready(name) {
			continue
		}
		var run string
		if s.db.QueryRow("update connectors set next_run=now()+minutes * interval '1 minute' where name=$1 and enabled and next_run<=now() returning name", name).Scan(&run) != nil {
			continue
		}
		ctx, cancel := context.WithTimeout(context.Background(), 60*time.Second)
		today := time.Now().In(moscow)
		n, e := s.importRange(ctx, name, today.AddDate(0, 0, -2).Format(time.DateOnly), today.Format(time.DateOnly))
		cancel()
		message := fmt.Sprintf("Загружено строк: %d", n)
		if e != nil {
			message = e.Error()
		}
		s.db.Exec("update connectors set last_run=now(),result=$2 where name=$1", name, message)
		s.notify(name, 0, e != nil)
	}
}
