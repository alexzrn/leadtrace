package main

import (
	"context"
	"encoding/json"
	"io"
	"net/http"
	"strings"
	"testing"
)

type alertTransport func(*http.Request) (*http.Response, error)

func (f alertTransport) RoundTrip(r *http.Request) (*http.Response, error) { return f(r) }
func TestAlert(t *testing.T) {
	token := "123456:" + strings.Repeat("a", 35)
	keys := credentials{"ALERT_BOT_TOKEN": token, "ALERT_CHAT_ID": "-123"}
	calls := 0
	client := &http.Client{Transport: alertTransport(func(r *http.Request) (*http.Response, error) {
		calls++
		var payload map[string]string
		if r.URL.Host != "api.telegram.org" || r.Method != "POST" || r.URL.Path != "/bot"+token+"/sendMessage" || json.NewDecoder(r.Body).Decode(&payload) != nil || payload["chat_id"] != "-123" || payload["text"] != "test" || len(payload) != 2 {
			t.Fatal("unexpected alert")
		}
		body := "{\"ok\":true}"
		if calls > 1 {
			body = "{\"ok\":false}"
		}
		return &http.Response{StatusCode: 200, Body: io.NopCloser(strings.NewReader(body))}, nil
	})}
	if !keys.sendAlert(context.Background(), client, "test") || keys.sendAlert(context.Background(), client, "test") {
		t.Fatal("telegram response")
	}
	keys["ALERT_BOT_TOKEN"] += "/bad"
	if keys.sendAlert(context.Background(), client, "test") || calls != 2 {
		t.Fatal("invalid credential accepted")
	}
}
