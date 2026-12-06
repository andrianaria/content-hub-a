BEGIN;

ALTER TABLE users ADD COLUMN IF NOT EXISTS editorial_role TEXT NOT NULL DEFAULT 'author'
  CHECK (editorial_role IN ('author', 'editor'));

CREATE TABLE IF NOT EXISTS editorial_items (
  id UUID PRIMARY KEY,
  owner_id TEXT NOT NULL REFERENCES users(id),
  kind TEXT NOT NULL CHECK (kind IN ('article', 'video')),
  title TEXT NOT NULL CHECK (length(title) BETWEEN 3 AND 180),
  summary TEXT NOT NULL DEFAULT '',
  body TEXT NOT NULL DEFAULT '',
  video_url TEXT NOT NULL DEFAULT '',
  thumbnail TEXT NOT NULL DEFAULT '',
  tags TEXT[] NOT NULL DEFAULT '{}',
  premium BOOLEAN NOT NULL DEFAULT FALSE,
  state TEXT NOT NULL DEFAULT 'draft' CHECK (state IN (
    'draft', 'in_review', 'changes_requested', 'approved', 'scheduled', 'published', 'archived'
  )),
  revision INTEGER NOT NULL DEFAULT 1 CHECK (revision > 0),
  scheduled_at TIMESTAMPTZ,
  published_at TIMESTAMPTZ,
  last_note TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK ((state = 'scheduled') = (scheduled_at IS NOT NULL))
);

CREATE INDEX IF NOT EXISTS editorial_owner_updated ON editorial_items(owner_id, updated_at DESC);
ALTER TABLE editorial_items ADD COLUMN IF NOT EXISTS reviewer_id TEXT REFERENCES users(id);
ALTER TABLE editorial_items ADD COLUMN IF NOT EXISTS review_checks JSONB NOT NULL DEFAULT '{}';
CREATE INDEX IF NOT EXISTS editorial_review_queue ON editorial_items(state, scheduled_at);

CREATE TABLE IF NOT EXISTS editorial_events (
  id BIGSERIAL PRIMARY KEY,
  item_id UUID NOT NULL REFERENCES editorial_items(id),
  actor_id TEXT NOT NULL REFERENCES users(id),
  action TEXT NOT NULL,
  revision INTEGER NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  snapshot JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(item_id, revision)
);

ALTER TABLE articles ADD COLUMN IF NOT EXISTS source_editorial_id UUID REFERENCES editorial_items(id);
ALTER TABLE videos ADD COLUMN IF NOT EXISTS source_editorial_id UUID REFERENCES editorial_items(id);
ALTER TABLE articles ADD COLUMN IF NOT EXISTS publication_status TEXT NOT NULL DEFAULT 'published'
  CHECK (publication_status IN ('published', 'archived'));
ALTER TABLE videos ADD COLUMN IF NOT EXISTS publication_status TEXT NOT NULL DEFAULT 'published'
  CHECK (publication_status IN ('published', 'archived'));
CREATE UNIQUE INDEX IF NOT EXISTS articles_editorial_source ON articles(source_editorial_id);
CREATE UNIQUE INDEX IF NOT EXISTS videos_editorial_source ON videos(source_editorial_id);
CREATE INDEX IF NOT EXISTS editorial_event_item ON editorial_events(item_id, revision DESC);

COMMIT;
