-- Your CVs. They live only in this database, behind the passcode.
CREATE TABLE IF NOT EXISTS cvs (slot TEXT PRIMARY KEY, name TEXT NOT NULL, added TEXT NOT NULL, size INTEGER NOT NULL, md TEXT NOT NULL, file TEXT);
