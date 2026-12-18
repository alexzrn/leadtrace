package main

import (
	"context"
	"crypto/subtle"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"

	"regexp"
	"strconv"
	"strings"
	"time"
)

type connector struct {
	Name                          string
	Enabled, Ready                bool
	Minutes                       int
	IDField, ChannelField, Result string
	Last, Next                    *time.Time
}

func (keys credentials) ready(name string) bool {
	switch name {
	case "alerts":
		return botPattern.MatchString(keys.get("ALERT_BOT_TOKEN")) && chatPattern.MatchString(keys.get("ALERT_CHAT_ID"))
	case "direct":
		return keys.directReady()
	case "metrika":
		return keys.metrikaReady()
	case "vk":
		return keys.vkReady()
	case "amo":
		return keys.config() != nil
	case "bitrix":
		return keys.bitrixConfig() != nil
	case "telegram", "tilda", "rest":
		return len(keys.get(strings.ToUpper(name)+"_KEY")) >= 32
	}
	return false
}
func (s server) catalog(w http.ResponseWriter, r *http.Request) {
	fail := func() { http.Error(w, "Ошибка настроек", 503) }
	if r.Method == "POST" {
		var c connector
		if json.NewDecoder(http.MaxBytesReader(w, r.Body, 4096)).Decode(&c) != nil || c.Minutes < 15 || c.Minutes > 1440 || c.Enabled && !s.ready(c.Name) {
			http.Error(w, "Проверьте ключи и интервал", 400)
			return
		}
		if c.Name == "rest" || c.Name == "tilda" {
			valid := regexp.MustCompile("^[a-zA-Z0-9_.-]{1,64}$")
			if !valid.MatchString(c.IDField) || !valid.MatchString(c.ChannelField) || c.IDField == c.ChannelField {
				http.Error(w, "Нужны два разных имени поля", 400)
				return
			}
		}
		result, e := s.db.ExecContext(r.Context(), `update connectors set enabled=$2,minutes=$3,id_field=$4,channel_field=$5,next_run=now() where name=$1`, c.Name, c.Enabled, c.Minutes, c.IDField, c.ChannelField)
		if e != nil {
			fail()
			return
		}
		if n, _ := result.RowsAffected(); n == 0 {
			http.NotFound(w, r)
			return
		}
	}
	rows, e := s.db.QueryContext(r.Context(), "select name,enabled,minutes,id_field,channel_field,result,last_run,next_run from connectors order by name")
	if e != nil {
		fail()
		return
	}
	defer rows.Close()
	out := []connector{}
	for rows.Next() {
		var c connector
		if rows.Scan(&c.Name, &c.Enabled, &c.Minutes, &c.IDField, &c.ChannelField, &c.Result, &c.Last, &c.Next) != nil {
			fail()
			return
		}
		c.Ready = s.ready(c.Name)
		out = append(out, c)
	}
	if rows.Err() != nil {
		fail()
		return
	}
	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(out)
}
func (s server) receive(w http.ResponseWriter, r *http.Request) {
	name := r.PathValue("source")
	header := map[string]string{"telegram": "X-Telegram-Bot-Api-Secret-Token", "tilda": "X-Tilda-Key", "rest": "Authorization"}[name]
	if header == "" {
		http.NotFound(w, r)
		return
	}
	secret := s.get(strings.ToUpper(name) + "_KEY")
	if len(secret) < 32 {
		http.Error(w, "Disabled", 403)
		return
	}
	if name == "rest" {
		secret = "Bearer " + secret
	}
	if subtle.ConstantTimeCompare([]byte(secret), []byte(r.Header.Get(header))) != 1 {
		http.Error(w, "Unauthorized", 401)
		return
	}
	var idField, chField string
	if s.db.QueryRowContext(r.Context(), "select id_field,channel_field from connectors where name=$1 and enabled", name).Scan(&idField, &chField) != nil {
		http.Error(w, "Disabled", 403)
		return
	}
	r.Body = http.MaxBytesReader(w, r.Body, 65536)
	var id, channel, visitor string
	created := time.Now().UTC()
	bad := func() { http.Error(w, "Invalid submission", 400) }
	switch name {
	case "telegram":
		var update struct {
			ID      int64 `json:"update_id"`
			Message struct {
				Text string
				Date int64
				Chat struct{ Type string }
			}
		}
		if json.NewDecoder(r.Body).Decode(&update) != nil {
			bad()
			return
		}
		parts := strings.Fields(update.Message.Text)
		if update.Message.Chat.Type != "private" || len(parts) == 0 || strings.Split(parts[0], "@")[0] != "/start" {
			w.WriteHeader(200)
			return
		}
		if update.ID <= 0 || update.Message.Date <= 0 {
			bad()
			return
		}
		id = "tg-" + strconv.FormatInt(update.ID, 10)
		channel = "Telegram"
		created = time.Unix(update.Message.Date, 0)
		if len(parts) == 2 && regexp.MustCompile("^[A-Za-z0-9_-]{16,64}$").MatchString(parts[1]) {
			visitor = parts[1]
		}
	case "tilda":
		if r.ParseForm() != nil {
			bad()
			return
		}
		if r.PostForm.Get("test") == "test" {
			w.WriteHeader(200)
			return
		}
		id = r.PostForm.Get(idField)
		channel = r.PostForm.Get(chField)
		visitor = r.PostForm.Get("visitor")
		if channel == "" {
			channel = "Tilda"
		}
	case "rest":
		var m map[string]any
		dec := json.NewDecoder(r.Body)
		dec.UseNumber()
		if dec.Decode(&m) != nil || dec.Decode(&struct{}{}) != io.EOF {
			bad()
			return
		}
		switch x := m[idField].(type) {
		case string:
			id = x
		case json.Number:
			id = x.String()
		}
		channel, _ = m[chField].(string)
		visitor, _ = m["visitor"].(string)
		if x, ok := m["created_at"]; ok {
			var e error
			created, e = time.Parse(time.RFC3339, fmt.Sprint(x))
			if e != nil {
				bad()
				return
			}
		}
	}
	id = strings.TrimSpace(id)
	channel = strings.TrimSpace(channel)
	if id == "" || channel == "" || len(id) > 100 || len(channel) > 100 || len(visitor) > 100 || strings.ContainsRune(id+channel+visitor, 0) || created.IsZero() || created.After(time.Now().Add(5*time.Minute)) {
		bad()
		return
	}
	_, e := s.db.ExecContext(r.Context(), `insert into submissions(id,channel,created,visitor) values($1,$2,$3,$4) on conflict do nothing`, id, channel, created, visitor)
	if e != nil {
		http.Error(w, "Storage error", 503)
		return
	}
	s.db.ExecContext(r.Context(), "update connectors set last_run=now(),result='Заявка принята' where name=$1", name)
	w.WriteHeader(200)
}

type bitrix struct {
	endpoint, field string
	client          *http.Client
}

func (keys credentials) bitrixConfig() *bitrix {
	b := strings.TrimRight(keys.get("BITRIX_WEBHOOK"), "/")
	f := keys.get("BITRIX_FIELD")
	if !regexp.MustCompile(`^https://[a-z0-9-]+\.bitrix24\.(ru|com|kz|by)/rest/[0-9]+/[A-Za-z0-9_-]+$`).MatchString(b) || !regexp.MustCompile("^UF_CRM_[A-Z0-9_]+$").MatchString(f) {
		return nil
	}
	return &bitrix{b + "/crm.item.list.json", f, yandexClient}
}
func (b *bitrix) Pull(ctx context.Context, page int) (Page, error) {
	var out Page
	payload, _ := json.Marshal(map[string]any{"entityTypeId": 2, "useOriginalUfNames": "Y", "select": []string{"id", "createdTime", b.field}, "order": map[string]string{"id": "ASC"}, "start": (page - 1) * 50})
	req, e := http.NewRequestWithContext(ctx, "POST", b.endpoint, strings.NewReader(string(payload)))
	if e != nil {
		return out, syncError{"Неверный адрес Битрикс24", 0, true}
	}
	req.Header.Set("Content-Type", "application/json")
	res, e := b.client.Do(req)
	if e != nil {
		return out, syncError{"Нет связи с Битрикс24", 0, false}
	}
	defer res.Body.Close()
	if res.StatusCode != 200 {
		return out, syncError{fmt.Sprintf("Битрикс24 · HTTP %d", res.StatusCode), 0, res.StatusCode < 500 && res.StatusCode != 429}
	}
	var d struct {
		Result struct{ Items []map[string]any }
		Next   int
		Error  string
	}
	dec := json.NewDecoder(io.LimitReader(res.Body, 8<<20))
	dec.UseNumber()
	if dec.Decode(&d) != nil || d.Error != "" || d.Result.Items == nil || d.Next != 0 && d.Next != page*50 {
		return out, syncError{"Проверьте доступ к сделкам Битрикс24", 0, false}
	}
	out.More = d.Next > 0
	for _, r := range d.Result.Items {
		v, ok := r[b.field].(string)
		v = strings.TrimSpace(v)
		if !ok || v == "" {
			continue
		}
		id, e := strconv.ParseInt(fmt.Sprint(r["id"]), 10, 64)
		t, f := time.Parse(time.RFC3339, fmt.Sprint(r["createdTime"]))
		if e != nil || id <= 0 || f != nil || len(v) > 100 {
			return out, syncError{"Некорректная сделка Битрикс24", 0, true}
		}
		out.Entries = append(out.Entries, Remote{id, v, t})
	}
	return out, nil
}

func (keys credentials) vkReady() bool {
	return keys.get("VK_ADS_TOKEN") != "" && regexp.MustCompile(`^[0-9]+(,[0-9]+){0,49}$`).MatchString(keys.get("VK_CAMPAIGN_IDS"))
}
func (keys credentials) fetchVK(ctx context.Context, a, b string, client *http.Client) ([]daily, error) {
	ids := keys.get("VK_CAMPAIGN_IDS")
	q := url.Values{"date_from": {a}, "date_to": {b}, "ids": {ids}, "metrics": {"base"}}
	req, _ := http.NewRequestWithContext(ctx, "GET", "https://ads.vk.ru/api/v2/statistics/ad_plans/day.json?"+q.Encode(), nil)
	req.Header.Set("Authorization", "Bearer "+keys.get("VK_ADS_TOKEN"))
	res, e := client.Do(req)
	if e != nil {
		return nil, fmt.Errorf("Нет связи с VK Рекламой")
	}
	defer res.Body.Close()
	if res.StatusCode != 200 {
		return nil, fmt.Errorf("VK Реклама · HTTP %d", res.StatusCode)
	}
	var data struct {
		Items []struct {
			ID   json.Number
			Rows []struct {
				Date string
				Base struct{ Spent json.Number }
			}
		}
	}
	invalid := fmt.Errorf("Неполная статистика VK")
	if json.NewDecoder(io.LimitReader(res.Body, 16<<20)).Decode(&data) != nil || data.Items == nil {
		return nil, invalid
	}
	out := []daily{}
	pending := map[string]bool{}
	for _, id := range strings.Split(ids, ",") {
		pending[id] = true
	}
	for _, item := range data.Items {
		id := item.ID.String()
		if !pending[id] || item.Rows == nil {
			return nil, invalid
		}
		delete(pending, id)
		for _, r := range item.Rows {
			x, y, _ := strings.Cut(r.Base.Spent.String(), ".")
			n, e := strconv.ParseInt(x+(y + "00")[:2], 10, 64)
			if _, f := time.Parse(time.DateOnly, r.Date); f != nil || r.Date < a || r.Date > b || x == "" || len(y) > 2 || e != nil || n < 0 {
				return nil, invalid
			}
			out = append(out, daily{r.Date, id, n})
		}
	}
	if len(pending) > 0 {
		return nil, invalid
	}
	return out, nil
}
