ALTER TABLE app.review_sessions
  ADD COLUMN IF NOT EXISTS summary text NOT NULL DEFAULT '';