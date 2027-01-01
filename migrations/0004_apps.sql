-- What happened after you applied: stage, your notes and the CV you sent.
CREATE TABLE IF NOT EXISTS apps (id TEXT PRIMARY KEY, stage TEXT NOT NULL DEFAULT 'sent', note TEXT NOT NULL DEFAULT '', cv TEXT, changed TEXT NOT NULL);
