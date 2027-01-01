-- Ads are never deleted: closed ones stay with their full text.
CREATE TABLE jobs (
  id TEXT PRIMARY KEY,
  source TEXT NOT NULL,
  url TEXT NOT NULL,
  state TEXT NOT NULL,
  tries INTEGER NOT NULL DEFAULT 0,
  run INTEGER NOT NULL,
  first_seen TEXT NOT NULL,
  last_seen TEXT NOT NULL,
  posted TEXT,
  closes TEXT,
  closed_on TEXT,
  data TEXT,
  full_text TEXT
);
CREATE INDEX jobs_state ON jobs(state, source);
CREATE INDEX jobs_run ON jobs(run);
CREATE TABLE runs (id INTEGER PRIMARY KEY, kind TEXT NOT NULL, started TEXT NOT NULL, finished TEXT, added INTEGER, closed INTEGER);
CREATE TABLE feeds (source TEXT PRIMARY KEY, run INTEGER NOT NULL DEFAULT 0, cursor INTEGER NOT NULL DEFAULT 0, found INTEGER NOT NULL DEFAULT 0, fails INTEGER NOT NULL DEFAULT 0, error TEXT, wait_until TEXT, day TEXT);
CREATE TABLE marks (id TEXT PRIMARY KEY, mark TEXT NOT NULL, updated TEXT NOT NULL);
CREATE TABLE busy (id INTEGER PRIMARY KEY, until TEXT NOT NULL);
INSERT INTO busy VALUES (1, '');
