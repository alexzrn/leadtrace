CREATE TABLE IF NOT EXISTS submissions(
 id text primary key, channel text not null, created timestamptz not null,
 received timestamptz not null default now()
);
CREATE TABLE IF NOT EXISTS sync_jobs(
 id bigserial primary key, state text not null default 'queued', page int not null default 1,
 attempts int not null default 0, due timestamptz not null default now(),
 created timestamptz not null default now(), batch text, message text not null default '',
 scope text not null
);
CREATE UNIQUE INDEX IF NOT EXISTS sync_active ON sync_jobs ((1)) WHERE state IN ('queued','running','retry');
CREATE TABLE IF NOT EXISTS sync_pages(
 job bigint references sync_jobs(id) on delete cascade,
 deal bigint, submission text not null, created timestamptz not null,
 primary key(job,deal)
);
CREATE TABLE IF NOT EXISTS sync_errors(
 id bigserial primary key, job bigint references sync_jobs(id), message text not null,
 created timestamptz default now()
);
ALTER TABLE sync_jobs ADD COLUMN IF NOT EXISTS manual boolean not null default false;
CREATE INDEX IF NOT EXISTS sync_pages_lookup ON sync_pages(job,submission);
ALTER TABLE submissions ADD COLUMN IF NOT EXISTS visitor text NOT NULL DEFAULT '';
CREATE TABLE IF NOT EXISTS visits (
 id text PRIMARY KEY, visitor text NOT NULL, created timestamptz NOT NULL,
 source text NOT NULL, campaign text NOT NULL, tags jsonb NOT NULL
);
CREATE INDEX IF NOT EXISTS visits_by_visitor ON visits(visitor,created);
CREATE TABLE IF NOT EXISTS payments (
 id text PRIMARY KEY, submission text NOT NULL, created timestamptz NOT NULL,
 kopecks bigint NOT NULL
);
CREATE INDEX IF NOT EXISTS payments_created ON payments(created);
CREATE TABLE IF NOT EXISTS spend (
 day date, campaign text, kopecks bigint NOT NULL, PRIMARY KEY(day,campaign)
);
CREATE TABLE IF NOT EXISTS metrika (day date PRIMARY KEY, visits bigint NOT NULL);
CREATE TABLE IF NOT EXISTS connectors (
 name text primary key, enabled boolean not null default false, minutes integer not null default 60,
 id_field text not null default 'id', channel_field text not null default 'channel',
 next_run timestamptz default now(), last_run timestamptz, result text not null default ''
);
INSERT INTO connectors(name,enabled,minutes,id_field,channel_field) VALUES
 ('tilda',false,60,'tranid','utm_source'),('telegram',false,60,'',''),('rest',false,60,'id','channel'),
 ('direct',false,60,'',''),('metrika',false,60,'',''),('vk',false,60,'',''),
 ('amo',true,15,'',''),('bitrix',false,15,'','') ON CONFLICT DO NOTHING;
CREATE TABLE IF NOT EXISTS vk_spend (LIKE spend INCLUDING ALL);
CREATE UNIQUE INDEX IF NOT EXISTS sync_active_scope ON sync_jobs(scope) WHERE state IN ('queued','running','retry');
DROP INDEX IF EXISTS sync_active;

CREATE TABLE IF NOT EXISTS alert_state (
 provider text PRIMARY KEY, fingerprint text NOT NULL, sent timestamptz NOT NULL
);
