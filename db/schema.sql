-- Blog schema. Safe to run more than once.

CREATE TABLE IF NOT EXISTS posts (
    id          SERIAL PRIMARY KEY,
    title       VARCHAR(120) NOT NULL,
    body        TEXT NOT NULL,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS tags (
    id    SERIAL PRIMARY KEY,
    name  VARCHAR(40) NOT NULL,
    slug  VARCHAR(40) NOT NULL UNIQUE
);

-- Many-to-many link between posts and tags.
-- Deleting a post or tag removes its links automatically.
CREATE TABLE IF NOT EXISTS post_tags (
    post_id  INTEGER NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
    tag_id   INTEGER NOT NULL REFERENCES tags(id) ON DELETE CASCADE,
    PRIMARY KEY (post_id, tag_id)
);

CREATE INDEX IF NOT EXISTS posts_created_at_idx ON posts (created_at DESC);
CREATE INDEX IF NOT EXISTS post_tags_tag_id_idx ON post_tags (tag_id);

-- Optional link to an external site
ALTER TABLE posts ADD COLUMN IF NOT EXISTS link_url TEXT;

-- Up to 5 uploaded images per post (files live in public/uploads)
CREATE TABLE IF NOT EXISTS post_images (
    id        SERIAL PRIMARY KEY,
    post_id   INTEGER NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
    filename  TEXT NOT NULL UNIQUE,
    position  INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS post_images_post_id_idx ON post_images (post_id, position);

-- One AI-generated writing prompt per day, shown on the dashboard
CREATE TABLE IF NOT EXISTS daily_prompts (
    prompt_date  DATE PRIMARY KEY,
    prompt       TEXT NOT NULL,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
