CREATE TABLE app.profiles (
  owner_id text PRIMARY KEY,
  display_name text NOT NULL,
  timezone text NOT NULL,
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL
);

CREATE TABLE app.review_sessions (
  id uuid PRIMARY KEY,
  owner_id text NOT NULL,
  title text NOT NULL,
  review_started boolean NOT NULL,
  saved boolean NOT NULL,
  summary text NOT NULL,
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL
);

CREATE INDEX review_sessions_owner_updated_idx
  ON app.review_sessions (owner_id, updated_at);

CREATE TABLE app.session_messages (
  id uuid PRIMARY KEY,
  owner_id text NOT NULL,
  session_id uuid NOT NULL REFERENCES app.review_sessions (id),
  role text NOT NULL,
  content text NOT NULL,
  created_at timestamptz NOT NULL
);

CREATE INDEX session_messages_owner_session_created_idx
  ON app.session_messages (owner_id, session_id, created_at);

CREATE TABLE app.daily_cards (
  id uuid PRIMARY KEY,
  owner_id text NOT NULL,
  local_date text NOT NULL,
  title text NOT NULL,
  summary text NOT NULL,
  score text NOT NULL,
  ai_comment text NOT NULL,
  entry_method text NOT NULL,
  source_session_id uuid REFERENCES app.review_sessions (id),
  edited boolean NOT NULL,
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL,
  UNIQUE (owner_id, local_date)
);

CREATE INDEX daily_cards_owner_date_idx
  ON app.daily_cards (owner_id, local_date);

CREATE TABLE app.learning_activities (
  id uuid PRIMARY KEY,
  owner_id text NOT NULL,
  card_id uuid REFERENCES app.daily_cards (id),
  local_date text NOT NULL,
  study_type text NOT NULL,
  main_topic text NOT NULL,
  title text NOT NULL,
  summary text NOT NULL,
  outcome text NOT NULL,
  difficulty text NOT NULL,
  next_step text NOT NULL,
  projects jsonb NOT NULL,
  external_key text,
  sort_order integer NOT NULL,
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL,
  UNIQUE (owner_id, external_key)
);

CREATE INDEX learning_activities_owner_date_idx
  ON app.learning_activities (owner_id, local_date);

CREATE INDEX learning_activities_card_idx
  ON app.learning_activities (card_id);

CREATE TABLE app.knowledge_nodes (
  id uuid PRIMARY KEY,
  owner_id text NOT NULL,
  kind text NOT NULL,
  name text NOT NULL,
  short_name text,
  normalized_name text NOT NULL,
  url text,
  external_key text,
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL,
  UNIQUE (owner_id, kind, normalized_name)
);

CREATE INDEX knowledge_nodes_owner_kind_idx
  ON app.knowledge_nodes (owner_id, kind);

CREATE TABLE app.activity_knowledge (
  owner_id text NOT NULL,
  activity_id uuid NOT NULL REFERENCES app.learning_activities (id),
  node_id uuid NOT NULL REFERENCES app.knowledge_nodes (id),
  PRIMARY KEY (activity_id, node_id)
);

CREATE INDEX activity_knowledge_owner_node_idx
  ON app.activity_knowledge (owner_id, node_id);

CREATE TABLE app.knowledge_relations (
  id uuid PRIMARY KEY,
  owner_id text NOT NULL,
  activity_id uuid NOT NULL REFERENCES app.learning_activities (id),
  source_id uuid NOT NULL REFERENCES app.knowledge_nodes (id),
  target_id uuid NOT NULL REFERENCES app.knowledge_nodes (id),
  relation_type text NOT NULL,
  created_at timestamptz NOT NULL,
  UNIQUE (activity_id, source_id, target_id, relation_type)
);

CREATE INDEX knowledge_relations_owner_activity_idx
  ON app.knowledge_relations (owner_id, activity_id);

CREATE INDEX knowledge_relations_source_idx
  ON app.knowledge_relations (source_id);

CREATE TABLE app.demo_seeds (
  owner_id text PRIMARY KEY,
  seeded_at timestamptz NOT NULL
);

CREATE TABLE app.usage_events (
  id uuid PRIMARY KEY,
  owner_id text NOT NULL,
  kind text NOT NULL,
  day_key text NOT NULL,
  created_at timestamptz NOT NULL
);

CREATE INDEX usage_events_owner_kind_day_idx
  ON app.usage_events (owner_id, kind, day_key);