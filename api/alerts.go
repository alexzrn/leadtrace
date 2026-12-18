package main

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"log"
	"net/http"
	"regexp"
	"time"
)

var botPattern = regexp.MustCompile(`^[0-9]{5,16}:[a-zA-Z0-9_-]{30,80}$`)
var chatPattern = regexp.MustCompile(`^-?[1-9][0-9]{0,18}$`)

func (keys credentials) sendAlert(ctx context.Context, client *http.Client, text string) bool {
	if !keys.ready("alerts") {
		return false
	}
	payload, _ := json.Marshal(map[string]string{"chat_id": keys.get("ALERT_CHAT_ID"), "text": text})
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, "https://api.telegram.org/bot"+keys.get("ALERT_BOT_TOKEN")+"/sendMessage", bytes.NewReader(payload))
	if err != nil {
		return false
	}
	req.Header.Set("Content-Type", "application/json")
	res, err := client.Do(req)
	if err != nil {
		return false
	}
	defer res.Body.Close()
	var result struct{ OK bool }
	return res.StatusCode == 200 && json.NewDecoder(io.LimitReader(res.Body, 65536)).Decode(&result) == nil && result.OK
}

// Only send aggregate status after a completed run. Never include upstream error text.
func (s server) notify(provider string, missing int, failed bool) {
	if !s.ready("alerts") {
		return
	}
	name := map[string]string{"amo": "amoCRM", "bitrix": "Битрикс24", "direct": "Директ", "metrika": "Метрика", "vk": "VK Ads"}[provider]
	if name == "" {
		return
	}
	ctx, cancel := context.WithTimeout(context.Background(), 6*time.Second)
	defer cancel()
	if !failed && missing == 0 {
		_, _ = s.db.ExecContext(ctx, "delete from alert_state where provider=$1", provider)
		return
	}
	text := fmt.Sprintf("LeadTrace · %s · Нет в CRM: %d. Проверьте расхождения.", name, missing)
	if failed {
		text = "LeadTrace · " + name + " · Сбой синхронизации. Проверьте журнал интеграции."
	}
	fingerprint := hash(s.get("ALERT_CHAT_ID") + "|" + text)
	var skip bool
	err := s.db.QueryRowContext(ctx, "select exists(select 1 from alert_state where provider=$1 and fingerprint=$2 and sent>now()-interval '24 hours')", provider, fingerprint).Scan(&skip)
	if err != nil || skip {
		return
	}
	client := &http.Client{Timeout: 5 * time.Second, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}
	if !s.sendAlert(ctx, client, text) {
		log.Println("Telegram delivery failed:", provider)
		return
	}
	_, err = s.db.ExecContext(ctx, "insert into alert_state(provider,fingerprint,sent) values($1,$2,now()) on conflict(provider) do update set fingerprint=excluded.fingerprint,sent=excluded.sent", provider, fingerprint)
	if err != nil {
		log.Println("Cannot save alert status:", provider)
	}
}
