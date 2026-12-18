CREATE TABLE IF NOT EXISTS lt_users(id text PRIMARY KEY, email text UNIQUE NOT NULL, salt text NOT NULL, digest bytea NOT NULL);
CREATE TABLE IF NOT EXISTS lt_orgs(id text PRIMARY KEY, name text NOT NULL, owner text REFERENCES lt_users);
CREATE TABLE IF NOT EXISTS lt_projects(id text PRIMARY KEY, name text NOT NULL, org text REFERENCES lt_orgs, vault bytea);
CREATE TABLE IF NOT EXISTS lt_access(project text REFERENCES lt_projects, member text REFERENCES lt_users, PRIMARY KEY(project,member));
CREATE TABLE IF NOT EXISTS lt_invites(digest bytea PRIMARY KEY, project text REFERENCES lt_projects, expires timestamptz NOT NULL);
CREATE TABLE IF NOT EXISTS lt_sessions(digest bytea PRIMARY KEY, member text REFERENCES lt_users, project text REFERENCES lt_projects, expires timestamptz NOT NULL);
