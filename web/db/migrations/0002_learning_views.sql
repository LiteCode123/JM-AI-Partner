CREATE TABLE IF NOT EXISTS app.learning_activities (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id text NOT NULL,
  card_id uuid NOT NULL REFERENCES app.daily_cards (id) ON DELETE CASCADE,
  local_date date NOT NULL,
  study_type text NOT NULL DEFAULT '' CHECK (length(study_type) <= 60),
  main_topic text NOT NULL DEFAULT '' CHECK (length(main_topic) <= 120),
  title text NOT NULL CHECK (length(title) BETWEEN 1 AND 200),
  summary text NOT NULL DEFAULT '' CHECK (length(summary) <= 5000),
  outcome text NOT NULL DEFAULT '' CHECK (length(outcome) <= 3000),
  difficulty text NOT NULL DEFAULT '' CHECK (length(difficulty) <= 3000),
  next_step text NOT NULL DEFAULT '' CHECK (length(next_step) <= 3000),
  projects jsonb NOT NULL DEFAULT '[]'::jsonb,
  external_key text,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS learning_activities_owner_date_idx
  ON app.learning_activities (owner_id, local_date DESC);

CREATE INDEX IF NOT EXISTS learning_activities_card_idx
  ON app.learning_activities (card_id);

CREATE UNIQUE INDEX IF NOT EXISTS learning_activities_external_idx
  ON app.learning_activities (owner_id, external_key)
  WHERE external_key IS NOT NULL;

CREATE TABLE IF NOT EXISTS app.knowledge_nodes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('concept', 'paper')),
  name text NOT NULL CHECK (length(name) BETWEEN 1 AND 300),
  short_name text,
  normalized_name text NOT NULL CHECK (length(normalized_name) BETWEEN 1 AND 300),
  url text,
  external_key text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (owner_id, kind, normalized_name)
);

CREATE INDEX IF NOT EXISTS knowledge_nodes_owner_kind_idx
  ON app.knowledge_nodes (owner_id, kind);

CREATE TABLE IF NOT EXISTS app.activity_knowledge (
  activity_id uuid NOT NULL REFERENCES app.learning_activities (id) ON DELETE CASCADE,
  node_id uuid NOT NULL REFERENCES app.knowledge_nodes (id) ON DELETE CASCADE,
  PRIMARY KEY (activity_id, node_id)
);

CREATE INDEX IF NOT EXISTS activity_knowledge_node_idx
  ON app.activity_knowledge (node_id);

CREATE TABLE IF NOT EXISTS app.knowledge_relations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id text NOT NULL,
  activity_id uuid NOT NULL REFERENCES app.learning_activities (id) ON DELETE CASCADE,
  source_id uuid NOT NULL REFERENCES app.knowledge_nodes (id) ON DELETE CASCADE,
  target_id uuid NOT NULL REFERENCES app.knowledge_nodes (id) ON DELETE CASCADE,
  relation_type text NOT NULL CHECK (length(relation_type) BETWEEN 1 AND 60),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (source_id <> target_id),
  UNIQUE (activity_id, source_id, target_id, relation_type)
);

CREATE INDEX IF NOT EXISTS knowledge_relations_owner_activity_idx
  ON app.knowledge_relations (owner_id, activity_id);

CREATE INDEX IF NOT EXISTS knowledge_relations_source_idx
  ON app.knowledge_relations (source_id);