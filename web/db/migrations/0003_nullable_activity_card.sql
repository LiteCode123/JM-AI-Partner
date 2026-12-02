ALTER TABLE app.learning_activities
  ALTER COLUMN card_id DROP NOT NULL;

ALTER TABLE app.learning_activities
  DROP CONSTRAINT IF EXISTS learning_activities_card_id_fkey;

ALTER TABLE app.learning_activities
  ADD CONSTRAINT learning_activities_card_id_fkey
  FOREIGN KEY (card_id) REFERENCES app.daily_cards (id) ON DELETE SET NULL;