-- Meta's data-deletion and deauthorize callbacks name the Facebook user who
-- removed Pinch's app (an app-scoped user id). Remember which user's login
-- connected each channel, so those callbacks can remove exactly their logins.
ALTER TABLE channel_credentials ADD COLUMN meta_user_id TEXT;

-- Each deletion request Meta sends, so its confirmation code can be looked up
-- on the public status page (/data-deletion?code=...).
CREATE TABLE deletion_requests (
  code            TEXT PRIMARY KEY,
  provider        TEXT NOT NULL,             -- 'meta'
  kind            TEXT NOT NULL,             -- 'data-deletion' | 'deauthorize' | 'disconnect'
  external_user   TEXT,                      -- the app-scoped user id Meta sent
  removed         INTEGER NOT NULL DEFAULT 0, -- channel logins deleted
  received_at     TEXT NOT NULL
);
