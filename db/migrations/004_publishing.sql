-- Phase 3: Pinch sends confirmed posts to Postiz itself.
--
-- publish_jobs is rebuilt (SQLite can't change a CHECK in place) so that:
--  - a job can be claimed before Postiz answers ('sending'), so a crash can
--    never send the same post twice;
--  - a job remembers which version it sent, and can be 'cancelled' when Pinch
--    pulls a post back out of Postiz;
--  - postiz_post_id may be empty until Postiz answers.

CREATE TABLE publish_jobs_new (
  id            INTEGER PRIMARY KEY,
  post_id       INTEGER NOT NULL REFERENCES posts(id),
  version_id    INTEGER REFERENCES versions(id),   -- the exact version sent (null for legacy jobs)
  channel_id    INTEGER REFERENCES channels(id),   -- null when the old scripts didn't record it
  part          TEXT NOT NULL CHECK (part IN ('feed','story','reel')),
  postiz_post_id TEXT,
  status        TEXT NOT NULL CHECK (status IN
                  ('sending','draft','scheduled','published','failed','cancelled')),
  publish_at    TEXT,
  release_url   TEXT,                              -- link to the live post, once Postiz has one
  error         TEXT,
  source        TEXT NOT NULL DEFAULT 'pinch',     -- legacy-import | pinch
  created_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE (postiz_post_id)
);

INSERT INTO publish_jobs_new (id, post_id, channel_id, part, postiz_post_id, status, publish_at, error, source, created_at, updated_at)
SELECT id, post_id, channel_id, part, postiz_post_id, status, publish_at, error, source, created_at, updated_at FROM publish_jobs;

DROP TABLE publish_jobs;
ALTER TABLE publish_jobs_new RENAME TO publish_jobs;

-- One live Pinch job per post version, channel and part: the claim that stops a double post.
CREATE UNIQUE INDEX publish_jobs_one_claim ON publish_jobs (post_id, version_id, channel_id, part)
  WHERE source = 'pinch' AND status <> 'cancelled';
CREATE INDEX publish_jobs_post ON publish_jobs (post_id);
CREATE INDEX publish_jobs_status ON publish_jobs (status);
