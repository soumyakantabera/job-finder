-- The site also creates these by itself when they are missing.
CREATE INDEX IF NOT EXISTS ai_wait ON ai_sort(model) WHERE answer IS NULL;
CREATE TABLE IF NOT EXISTS kept (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS usage (day TEXT PRIMARY KEY, reads INTEGER NOT NULL, writes INTEGER NOT NULL);
