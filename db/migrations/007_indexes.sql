-- Speed only: no data changes. Numbered 007 so it never clashes with the
-- publishing engine's 006 (PR #9); migrations are tracked by name.

-- Media by version: the calendar, the review stack and the publisher all look
-- media up by version_id, which was a full scan of the media table each time.
CREATE INDEX IF NOT EXISTS media_version ON media (version_id, part, position);

-- The calendar lists a brand's posts by day and time.
CREATE INDEX IF NOT EXISTS posts_brand_date ON posts (brand_id, local_date, local_time);

-- Channel health looks up posts by channel.
CREATE INDEX IF NOT EXISTS post_channels_channel ON post_channels (channel_id);

-- "Last import" per brand.
CREATE INDEX IF NOT EXISTS import_runs_brand ON import_runs (brand_id, id);
