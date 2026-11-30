-- Small key/value store for how the background jobs are doing:
-- when the publisher last ran, whether Postiz answered, which alerts were sent.
CREATE TABLE app_status (
  key        TEXT PRIMARY KEY,
  value      TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
