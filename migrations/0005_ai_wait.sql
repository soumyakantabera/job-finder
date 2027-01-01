-- Finds ads that wait for the AI without reading the whole table.
CREATE INDEX IF NOT EXISTS ai_wait ON ai_sort(model) WHERE answer IS NULL;
