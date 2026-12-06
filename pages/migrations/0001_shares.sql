CREATE TABLE shares (
  code TEXT NOT NULL PRIMARY KEY,
  r2_key TEXT NOT NULL,
  created_at INTEGER NOT NULL DEFAULT (unixepoch())
);
