-- Pinch's own publishing engine: providers per channel, Meta credentials,
-- and jobs that Pinch carries through several steps itself.

-- Which engine posts for a channel: 'postiz' (the default, as before),
-- 'meta' (Pinch posts through the Graph API itself), later 'zernio'.
ALTER TABLE channels ADD COLUMN provider TEXT NOT NULL DEFAULT 'postiz';

-- publish_jobs.postiz_post_id held Postiz's id; it now holds whichever id the
-- network or provider gave the post (Postiz post, Facebook post, Instagram media).
ALTER TABLE publish_jobs RENAME COLUMN postiz_post_id TO remote_post_id;
ALTER TABLE publish_jobs ADD COLUMN provider TEXT NOT NULL DEFAULT 'postiz';
-- For jobs Pinch carries itself: how far it got, so a crash never posts twice.
--   preparing  : uploading / building (nothing public yet; safe to redo)
--   prepared   : ready to go public at the slot (an Instagram container, an unpublished Facebook photo or video)
--   publishing : the call that makes it public was made; if it never answered, Pinch asks the network before anything else
ALTER TABLE publish_jobs ADD COLUMN stage TEXT;
-- The network's handle on the prepared thing (Instagram container id, Facebook video id, unpublished photo ids).
ALTER TABLE publish_jobs ADD COLUMN remote_ref TEXT;

-- Logins for channels Pinch posts to itself. Tokens are encrypted with a key
-- derived from PINCH_SECRET (or PINCH_TOKEN_KEY); they never leave the Mac mini.
CREATE TABLE channel_credentials (
  channel_id     INTEGER PRIMARY KEY REFERENCES channels(id),
  provider       TEXT NOT NULL,
  account_id     TEXT NOT NULL,                -- Facebook Page id or Instagram user id
  account_name   TEXT NOT NULL,                -- what the network calls it (checked against the channel's name)
  page_id        TEXT,                         -- the Facebook Page whose token this is (for Instagram, the linked Page)
  token_enc      TEXT NOT NULL,
  token_expires_at TEXT,                       -- null: Page tokens from a long-lived login don't expire
  scopes         TEXT,
  connected_by   TEXT,
  connected_at   TEXT NOT NULL,
  checked_at     TEXT,
  problem        TEXT,                         -- last check's problem, in plain words; null when fine
  -- One account, one channel: a page can never be wired to two brands.
  UNIQUE (provider, account_id)
);
