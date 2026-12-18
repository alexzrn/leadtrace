package main

import (
	"crypto/pbkdf2"
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"database/sql"
	"encoding/json"
	"fmt"
	"net/http"
	"os"
	"strings"
	"time"
)

type request struct {
	Action, Email, Password, Current, Org, Name, Project, Invite, Member string
	Keys                                                                 credentials
}
type project struct {
	ID, Name, Org string
	Owner         bool
}
type member struct{ ID, Email string }

func password(pass, salt string) []byte {
	key, _ := pbkdf2.Key(sha256.New, pass, []byte(salt), 600000, 32)
	return key
}
func token() string { return rand.Text() + rand.Text() }
func uid() string   { return strings.ToLower(rand.Text()) }
func (p *platform) allow(email string) bool {
	p.attemptsMu.Lock()
	defer p.attemptsMu.Unlock()
	now := time.Now()
	for k, times := range p.attempts {
		for len(times) > 0 && now.Sub(times[0]) > time.Minute {
			times = times[1:]
		}
		if len(times) == 0 {
			delete(p.attempts, k)
		} else {
			p.attempts[k] = times
		}
	}
	if len(p.attempts[email]) >= 8 || len(p.attempts["*"]) >= 40 {
		return false
	}
	p.attempts[email] = append(p.attempts[email], now)
	p.attempts["*"] = append(p.attempts["*"], now)
	return true
}
func (p *platform) account(w http.ResponseWriter, r *http.Request, u identity) {
	fail := func() { http.Error(w, "Operation failed", 500) }
	bad := func() { http.Error(w, "Invalid input", 400) }
	denied := func() { http.Error(w, "Access denied", 403) }
	reply := func(x any) { w.Header().Set("Content-Type", "application/json"); json.NewEncoder(w).Encode(x) }
	if r.Method == "GET" {
		var setup bool
		if p.db.QueryRow("select not exists(select 1 from lt_users)").Scan(&setup) != nil {
			fail()
			return
		}
		projects := []project{}
		members := []member{}
		if u.ID != "" {
			rows, e := p.db.Query(`select p.id,p.name,o.name,o.owner=$1 from lt_projects p join lt_orgs o on p.org=o.id where o.owner=$1 or exists(select 1 from lt_access a where a.project=p.id and a.member=$1) order by o.name,p.name`, u.ID)
			if e != nil {
				fail()
				return
			}
			defer rows.Close()
			for rows.Next() {
				var x project
				if rows.Scan(&x.ID, &x.Name, &x.Org, &x.Owner) != nil {
					fail()
					return
				}
				projects = append(projects, x)
			}
			if u.Owner {
				rows, e := p.db.Query("select u.id,u.email from lt_users u join lt_access a on a.member=u.id where a.project=$1", u.Project)
				if e != nil {
					fail()
					return
				}
				defer rows.Close()
				for rows.Next() {
					var m member
					if rows.Scan(&m.ID, &m.Email) != nil {
						fail()
						return
					}
					members = append(members, m)
				}
			}
		}
		reply(map[string]any{"setup": setup, "user": u, "projects": projects, "members": members})
		return
	}
	if r.Method != "POST" {
		bad()
		return
	}
	var v request
	if json.NewDecoder(http.MaxBytesReader(w, r.Body, 32768)).Decode(&v) != nil {
		bad()
		return
	}
	v.Email = strings.TrimSpace(strings.ToLower(v.Email))
	v.Name = strings.TrimSpace(v.Name)
	v.Org = strings.TrimSpace(v.Org)
	v.Invite = strings.TrimSpace(v.Invite)
	if len(v.Name) > 120 || len(v.Org) > 120 || len(v.Email) > 254 {
		bad()
		return
	}
	cookie := func(value string, seconds int) {
		http.SetCookie(w, &http.Cookie{Name: "lt_session", Value: value, Path: "/", MaxAge: seconds, HttpOnly: true, Secure: os.Getenv("SECURE_COOKIE") == "1", SameSite: http.SameSiteStrictMode})
	}
	if v.Action == "logout" {
		if c, e := r.Cookie("lt_session"); e == nil {
			if _, e = p.db.Exec("delete from lt_sessions where digest=$1", hash(c.Value)); e != nil {
				fail()
				return
			}
		}
		cookie("", -1)
		reply(true)
		return
	}
	if v.Action == "login" || v.Action == "setup" || v.Action == "join" {
		if !p.allow(v.Email) {
			http.Error(w, "Try again later", 429)
			return
		}
		if !strings.Contains(v.Email, "@") || !validPassword(v.Password) {
			bad()
			return
		}
		tx, e := p.db.Begin()
		if e != nil {
			fail()
			return
		}
		defer tx.Rollback()
		if v.Action == "setup" {
			if v.Org == "" || v.Name == "" {
				bad()
				return
			}
			if _, e = tx.Exec("lock table lt_users in exclusive mode"); e != nil {
				fail()
				return
			}
			var exists bool
			if tx.QueryRow("select exists(select 1 from lt_users)").Scan(&exists) != nil || exists {
				denied()
				return
			}
		}
		var id, salt, projectID string
		var digest []byte
		e = tx.QueryRow("select id,salt,digest from lt_users where email=$1 for share", v.Email).Scan(&id, &salt, &digest)
		if e == sql.ErrNoRows && v.Action != "login" {
			id = uid()
			salt = rand.Text()
			if _, e = tx.Exec("insert into lt_users values($1,$2,$3,$4)", id, v.Email, salt, password(v.Password, salt)); e != nil {
				fail()
				return
			}
		} else {
			key := password(v.Password, salt)
			if e != nil || subtle.ConstantTimeCompare(key, digest) != 1 {
				denied()
				return
			}
		}
		switch v.Action {
		case "setup":
			org := uid()
			projectID = "legacy"
			if _, e = tx.Exec("insert into lt_orgs values($1,$2,$3)", org, v.Org, id); e == nil {
				_, e = tx.Exec("insert into lt_projects(id,name,org) values('legacy',$1,$2)", v.Name, org)
			}
		case "join":
			if tx.QueryRow("delete from lt_invites where digest=$1 and expires>now() returning project", hash(v.Invite)).Scan(&projectID) != nil {
				denied()
				return
			}
			_, e = tx.Exec("insert into lt_access values($1,$2) on conflict do nothing", projectID, id)
		case "login":
			if tx.QueryRow("select p.id from lt_projects p join lt_orgs o on o.id=p.org where o.owner=$1 or exists(select 1 from lt_access a where a.project=p.id and a.member=$1) order by (o.owner=$1) desc,p.name limit 1", id).Scan(&projectID) != nil {
				denied()
				return
			}
		}
		if e != nil {
			fail()
			return
		}
		session := token()
		if _, e = tx.Exec("insert into lt_sessions values($1,$2,$3,now()+interval '12 hours')", hash(session), id, projectID); e != nil {
			fail()
			return
		}
		if v.Action == "setup" {
			if e = p.mount("legacy", nil); e != nil {
				fail()
				return
			}
		}
		if tx.Commit() != nil {
			fail()
			return
		}
		if old, err := r.Cookie("lt_session"); err == nil {
			p.db.Exec("delete from lt_sessions where digest=$1", hash(old.Value))
		}
		cookie(session, 43200)
		reply(true)
		return
	}
	if u.ID == "" || r.Header.Get("X-Project") != u.Project {
		denied()
		return
	}
	c, _ := r.Cookie("lt_session")
	if v.Action == "password" {
		if !p.allow(u.Email) {
			http.Error(w, "Try again later", 429)
			return
		}
		if changePassword(p.db, u.Email, v.Current, v.Password, false) != nil {
			denied()
			return
		}
		cookie("", -1)
		reply(true)
		return
	}
	if v.Action == "switch" {
		res, e := p.db.Exec(`update lt_sessions set project=$1 where digest=$2 and exists(select 1 from lt_projects p join lt_orgs o on o.id=p.org where p.id=$1 and (o.owner=$3 or exists(select 1 from lt_access a where a.project=p.id and a.member=$3)))`, v.Project, hash(c.Value), u.ID)
		if e != nil {
			fail()
			return
		}
		if n, _ := res.RowsAffected(); n != 1 {
			denied()
			return
		}
		reply(true)
		return
	}
	if !u.Owner {
		denied()
		return
	}
	switch v.Action {
	case "project", "organization":
		if v.Name == "" || v.Action == "organization" && v.Org == "" {
			bad()
			return
		}
		tx, e := p.db.Begin()
		if e != nil {
			fail()
			return
		}
		defer tx.Rollback()
		org := u.Org
		if v.Action == "organization" {
			org = uid()
			if _, e = tx.Exec("insert into lt_orgs values($1,$2,$3)", org, v.Org, u.ID); e != nil {
				fail()
				return
			}
		}
		id := uid()
		if _, e = tx.Exec("insert into lt_projects(id,name,org) values($1,$2,$3)", id, v.Name, org); e != nil {
			fail()
			return
		}
		if _, e = tx.Exec("update lt_sessions set project=$1 where digest=$2", id, hash(c.Value)); e != nil {
			fail()
			return
		}
		if e = p.mount(id, nil); e != nil || tx.Commit() != nil {
			fail()
			return
		}
	case "invite":
		code := token()
		if _, e := p.db.Exec("insert into lt_invites values($1,$2,now()+interval '24 hours')", hash(code), u.Project); e != nil {
			fail()
			return
		}
		reply(map[string]string{"invite": code})
		return
	case "remove":
		if _, e := p.db.Exec("with removed as (delete from lt_access where project=$1 and member=$2 returning project,member) delete from lt_sessions using removed where lt_sessions.project=removed.project and lt_sessions.member=removed.member", u.Project, v.Member); e != nil {
			fail()
			return
		}
	case "keys", "clear":
		if e := p.store(u.Project, v); e != nil {
			http.Error(w, fmt.Sprint(e), 400)
			return
		}
	default:
		bad()
		return
	}
	reply(true)
}
