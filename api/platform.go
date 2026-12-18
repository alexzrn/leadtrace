package main

import (
	"context"
	"crypto/aes"
	"crypto/cipher"
	"crypto/rand"
	"crypto/sha256"
	"database/sql"
	_ "embed"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"sync"
	"time"
)

//go:embed platform.sql
var platformSQL string

type credentials map[string]string

func (k credentials) get(name string) string {
	if k == nil {
		return os.Getenv(name)
	}
	return k[name]
}

var vaultFields = map[string][]string{
	"alerts": {"ALERT_BOT_TOKEN", "ALERT_CHAT_ID"},
	"amo":    {"AMO_SUBDOMAIN", "AMO_TOKEN", "AMO_FIELD_ID"}, "bitrix": {"BITRIX_WEBHOOK", "BITRIX_FIELD"},
	"direct": {"DIRECT_TOKEN", "DIRECT_LOGIN"}, "metrika": {"METRIKA_COUNTER", "METRIKA_TOKEN"},
	"vk": {"VK_CAMPAIGN_IDS", "VK_ADS_TOKEN"}, "tilda": {"TILDA_KEY"}, "telegram": {"TELEGRAM_KEY"}, "rest": {"REST_KEY"}, "sdk": {"WEBHOOK_KEY"},
}

type workspace struct {
	db      *sql.DB
	cancel  context.CancelFunc
	handler http.Handler
	keys    credentials
}
type platform struct {
	db         *sql.DB
	box        cipher.AEAD
	mu         sync.RWMutex
	projects   map[string]workspace
	attemptsMu sync.Mutex
	attempts   map[string][]time.Time
}

func master() (cipher.AEAD, error) {
	home, _ := os.UserConfigDir()
	dir := env("KEY_DIR", filepath.Join(home, "leadtrace"))
	if e := os.MkdirAll(dir, 0700); e != nil {
		return nil, e
	}
	path := filepath.Join(dir, "master")
	key, e := os.ReadFile(path)
	if os.IsNotExist(e) {
		key = make([]byte, 32)
		rand.Read(key)
		f, err := os.OpenFile(path, os.O_WRONLY|os.O_CREATE|os.O_EXCL, 0600)
		if err != nil {
			return nil, err
		}
		if _, e = f.Write(key); e != nil {
			f.Close()
			return nil, e
		}
		e = f.Close()
	}
	if e != nil {
		return nil, e
	}
	block, e := aes.NewCipher(key)
	if e != nil {
		return nil, e
	}
	return cipher.NewGCMWithRandomNonce(block)
}
func openPlatform(db *sql.DB) (*platform, error) {
	if _, e := db.Exec(schema + "\n" + platformSQL); e != nil {
		return nil, e
	}
	box, e := master()
	if e != nil {
		return nil, e
	}
	p := &platform{db: db, box: box, projects: map[string]workspace{}, attempts: map[string][]time.Time{}}
	if e = p.mount("demo", nil); e != nil {
		return nil, e
	}
	if os.Getenv("DEMO_ONLY") == "1" {
		return p, nil
	}
	rows, e := db.Query("select id,vault from lt_projects")
	if e != nil {
		return nil, e
	}
	defer rows.Close()
	for rows.Next() {
		var id string
		var b []byte
		if e = rows.Scan(&id, &b); e != nil {
			return nil, e
		}
		if e = p.mount(id, b); e != nil {
			return nil, e
		}
	}
	return p, rows.Err()
}
func (p *platform) mount(id string, blob []byte) error {
	if !regexp.MustCompile("^[a-z0-9]{1,40}$").MatchString(id) {
		return errors.New("invalid project")
	}
	keys := credentials{}
	if id == "legacy" {
		for _, fields := range vaultFields {
			for _, k := range fields {
				keys[k] = os.Getenv(k)
			}
		}
	}
	if len(blob) > 0 {
		raw, e := p.box.Open(nil, nil, blob, []byte(id))
		if e != nil {
			return fmt.Errorf("cannot unlock project %s: restore master key", id)
		}
		if e = json.Unmarshal(raw, &keys); e != nil {
			return e
		}
	}
	db := p.db
	if id != "legacy" {
		name := "ltp_" + id
		if _, e := p.db.Exec("create schema if not exists " + name); e != nil {
			return e
		}
		var e error
		db, e = sql.Open("postgres", "postgres://postgres:localdemo@"+env("PGHOST", "127.0.0.1:15432")+"/postgres?sslmode=disable&search_path="+name)
		if e != nil {
			return e
		}
		db.SetMaxOpenConns(6)
		db.SetMaxIdleConns(1)
		db.SetConnMaxIdleTime(60 * time.Second)
		if _, e = db.Exec("create table if not exists audits(seq bigserial primary key,batch text unique,demo boolean,created_at timestamptz default now(),options jsonb not null default '{}');" + schema); e != nil {
			db.Close()
			return e
		}
	}
	p.mu.Lock()
	defer p.mu.Unlock()
	p.activate(id, db, keys)
	return nil
}
func (p *platform) activate(id string, db *sql.DB, keys credentials) {
	if old, ok := p.projects[id]; ok {
		old.cancel()
	}
	ctx, cancel := context.WithCancel(context.Background())
	p.projects[id] = workspace{db, cancel, server{db, keys}.routes(ctx), keys}
}
func (p *platform) store(id string, v request) error {
	p.mu.Lock()
	defer p.mu.Unlock()
	ws, ok := p.projects[id]
	fields := vaultFields[v.Name]
	if !ok || len(fields) == 0 {
		return errors.New("invalid connector")
	}
	keys := credentials{}
	for k, x := range ws.keys {
		keys[k] = x
	}
	for _, k := range fields {
		x := strings.TrimSpace(v.Keys[k])
		if len(x) > 8192 || strings.ContainsAny(x, "\r\n\x00") {
			return errors.New("invalid credential")
		}
		if v.Action == "clear" {
			keys[k] = ""
		} else {
			keys[k] = x
		}
	}
	if v.Action != "clear" && !(keys.ready(v.Name) || v.Name == "sdk" && len(keys["WEBHOOK_KEY"]) >= 32) {
		return errors.New("missing credentials")
	}
	raw, e := json.Marshal(keys)
	if e != nil {
		return e
	}
	blob := p.box.Seal(nil, nil, raw, []byte(id))
	if _, e = p.db.Exec("update lt_projects set vault=$1 where id=$2", blob, id); e != nil {
		return e
	}
	p.activate(id, ws.db, keys)
	return nil
}
func hash(s string) []byte { h := sha256.Sum256([]byte(s)); return h[:] }

type identity struct {
	ID, Email, Project, Org string
	Owner                   bool
}

func (p *platform) who(r *http.Request) identity {
	var u identity
	c, e := r.Cookie("lt_session")
	if e != nil {
		return u
	}
	e = p.db.QueryRowContext(r.Context(), `select u.id,u.email,s.project,o.id,o.owner=u.id from lt_sessions s join lt_users u on u.id=s.member join lt_projects p on p.id=s.project join lt_orgs o on o.id=p.org where s.digest=$1 and s.expires>now() and (o.owner=u.id or exists(select 1 from lt_access a where a.project=p.id and a.member=u.id))`, hash(c.Value)).Scan(&u.ID, &u.Email, &u.Project, &u.Org, &u.Owner)
	if e != nil {
		return identity{}
	}
	return u
}
func (p *platform) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	path := r.URL.Path
	only := os.Getenv("DEMO_ONLY") == "1"
	if r.Method == "GET" && (only || r.Header.Get("X-Demo") == "1") && (path == "/api/report" || path == "/api/analytics") {
		q := r.URL.Query()
		q.Set("demo", "1")
		r.URL.RawQuery = q.Encode()
		p.route("demo", w, r)
		return
	}
	if only {
		if r.Method == "GET" && path == "/api/account" {
			w.Header().Set("Content-Type", "application/json")
			io.WriteString(w, `{"demoOnly":true,"user":{"Owner":false},"projects":[],"members":[]}`)
			return
		}
		http.Error(w, "Read only", 403)
		return
	}
	inbound := path == "/api/events" || path == "/api/webhook" || regexp.MustCompile("^/api/inbound/(rest|tilda|telegram)$").MatchString(path)
	if inbound {
		id := r.URL.Query().Get("project")
		if id == "" {
			id = "legacy"
		}
		p.route(id, w, r)
		return
	}
	if r.Method != "GET" && r.Header.Get("X-Leadtrace") != "1" {
		http.Error(w, "Forbidden", 403)
		return
	}
	u := p.who(r)
	if path == "/api/account" {
		p.account(w, r, u)
		return
	}
	if u.ID == "" {
		http.Error(w, "Sign in", 401)
		return
	}
	if !u.Owner && (r.Method != "GET" || (path != "/api/report" && path != "/api/analytics")) {
		http.Error(w, "Read only", 403)
		return
	}
	if r.Header.Get("X-Project") != u.Project {
		http.Error(w, "Project changed", 409)
		return
	}
	p.route(u.Project, w, r)
}
func (p *platform) route(id string, w http.ResponseWriter, r *http.Request) {
	p.mu.RLock()
	ws, ok := p.projects[id]
	p.mu.RUnlock()
	if !ok {
		http.NotFound(w, r)
		return
	}
	ws.handler.ServeHTTP(w, r)
}
