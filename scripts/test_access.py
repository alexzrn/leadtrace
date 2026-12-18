"""Run only against an isolated, disposable Compose stack."""
import json
import os
import secrets
from http.cookiejar import CookieJar
from urllib.request import build_opener, HTTPCookieProcessor, Request
from urllib.error import HTTPError

BASE = "http://127.0.0.1:" + os.getenv("LEADTRACE_PORT", "3100") + "/api/"


class Client:
    def __init__(self):
        self.http = build_opener(HTTPCookieProcessor(CookieJar()))
        self.project = ""

    def call(self, path="account", body=None, status=200, headers=None):
        h = {"X-Leadtrace": "1", "X-Project": self.project, "Content-Type": "application/json"}
        h.update(headers or {})
        req = Request(BASE + path, data=None if body is None else json.dumps(body).encode(), headers=h)
        try:
            with self.http.open(req, timeout=15) as res:
                assert res.status == status, (path, res.status)
                data = res.read()
                return json.loads(data) if data else None
        except HTTPError as e:
            assert e.code == status, (path, e.code, e.read())

    def act(self, action, status=200, **props):
        return self.call(body=dict(action=action, **props), status=status)


owner, guest, reader = Client(), Client(), Client()
creds = dict(email="owner@example.invalid", password=secrets.token_urlsafe())
assert owner.call()["setup"], "Expected a fresh test stack"
guest.call("report", status=401)
guest.call("report", headers={"X-Demo": "1"})
owner.act("setup", org="One", name="First", **creds)
guest.act("setup", status=403, org="Two", name="Third", **creds)
owner.project = owner.call()["user"]["Project"]
first = owner.project
batch = owner.call("report")["current"]["Batch"]
owner.act("organization", org="Two", name="Second")
owner.call("report", status=409)
owner.project = owner.call()["user"]["Project"]
assert owner.project != first
owner.call("report?batch=" + batch, status=404)
owner.call("report?delete=1&batch=" + batch, {}, status=404)
code = owner.act("invite")["invite"]
other = dict(email="analyst@example.invalid", password=secrets.token_urlsafe())
reader.act("join", invite=code, **other)
guest.act("join", status=403, invite=code, **other)
identity = reader.call()
assert len(identity["projects"]) == 1
reader.project = identity["user"]["Project"]
assert reader.project == owner.project
reader.call("report")
reader.call("report?demo=1", {}, status=403)
reader.act("switch", status=403, project=first)
reader.act("invite", status=403)
alert = {"ALERT_BOT_TOKEN": "123456:" + secrets.token_hex(18), "ALERT_CHAT_ID": "-123"}
reader.act("keys", status=403, name="alerts", keys=alert)
owner.act("keys", name="alerts", keys=alert)
assert owner.call("sync")["alerts"]
owner.act("clear", name="alerts")
assert not owner.call("sync")["alerts"]
key = secrets.token_hex(32)
owner.act("keys", name="sdk", keys={"WEBHOOK_KEY": key})
lead = dict(id="site-1", channel="Demo", created_at="2025-02-14T10:00:00Z")
auth = {"Authorization": "Bearer " + key}
guest.call("webhook?project=" + owner.project, lead, 201, auth)
guest.call("webhook?project=" + first, lead, 401, auth)
assert owner.call("sync")["count"] == 1
owner.act("clear", name="sdk")
guest.call("webhook?project=" + owner.project, lead, 401, auth)
owner.act("remove", member=identity["user"]["ID"])
reader.call("report", status=401)
owner.act("switch", project=first)
owner.project = first
assert owner.call("report")["current"]["Batch"] == batch
assert owner.call("sync")["count"] == 0
owner.act("logout")
owner.call("report", status=401)
owner.act("login", **creds)
print("Account, project separation, read-only invitation, revocation and key rotation passed")
owner.project = owner.call()["user"]["Project"]
second = Client()
second.act("login", **creds)
second.project = second.call()["user"]["Project"]
replacement = secrets.token_urlsafe()
owner.act("password", status=403, current="wrong", password=replacement)
owner.act("password", current=creds["password"], password=replacement)
owner.call("report", status=401)
second.call("report", status=401)
owner.act("login", status=403, **creds)
owner.act("login", email=creds["email"], password=replacement)
print("Password change and session revocation passed")
