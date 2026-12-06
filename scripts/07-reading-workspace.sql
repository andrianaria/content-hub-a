BEGIN;

CREATE TABLE IF NOT EXISTS reading_collections (
  id UUID PRIMARY KEY,
  owner_id TEXT NOT NULL REFERENCES users(id),
  name TEXT NOT NULL CHECK (length(name) BETWEEN 2 AND 60),
  description TEXT NOT NULL DEFAULT '',
  archived BOOLEAN NOT NULL DEFAULT FALSE,
  revision INTEGER NOT NULL DEFAULT 1 CHECK (revision > 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(id, owner_id)
);

CREATE UNIQUE INDEX IF NOT EXISTS reading_collection_names ON reading_collections(owner_id, lower(name));

CREATE TABLE IF NOT EXISTS reading_entries (
  id UUID PRIMARY KEY,
  owner_id TEXT NOT NULL REFERENCES users(id),
  kind TEXT NOT NULL CHECK (kind IN ('article', 'video')),
  content_id INTEGER NOT NULL CHECK (content_id > 0),
  collection_id UUID,
  note TEXT NOT NULL DEFAULT '' CHECK (length(note) <= 4000),
  progress INTEGER NOT NULL DEFAULT 0 CHECK (progress BETWEEN 0 AND 100),
  position TEXT NOT NULL DEFAULT '',
  revision INTEGER NOT NULL DEFAULT 1 CHECK (revision > 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(owner_id, kind, content_id),
  FOREIGN KEY(collection_id, owner_id) REFERENCES reading_collections(id, owner_id)
);

CREATE INDEX IF NOT EXISTS reading_owner_updated ON reading_entries(owner_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS reading_collection_owner ON reading_entries(collection_id, owner_id);

COMMIT;
