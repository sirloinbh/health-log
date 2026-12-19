-- Per-user data (#422, epic sirloinbh/project-standards#1321). Every table of user data gets a user_id and a row-level
-- security policy: a request sees and writes only the rows of app.user_id, the user the API sets per connection.
--
-- The rows that exist today belong to the owner. Their id is the database setting app.owner_id, set once on the server
-- (ALTER DATABASE health SET app.owner_id = '<shared-auth user id>'); this file fails, and changes nothing, when rows
-- exist and it is not set (the seeded foods alone do not count: on a database with nothing else they go to 'local', the
-- same user a local run and the tests use). The default of user_id is the connection's app.user_id, so an INSERT needs no change; outside
-- a request (tests, local runs) the default is 'local'.
--
-- Shared on purpose, no user_id: the Level module tables (central module, owner only in the API). The foods table
-- (the seeded catalog and the user's own foods) is per user for now: a new user starts with no foods.
DO $$
DECLARE
  owner text := nullif(current_setting('app.owner_id', true), '');
  tbl text;
  missing bigint;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'app_settings', 'audit_log', 'body_records', 'clinic_visits', 'day_checks', 'foods', 'goals', 'intake_entries',
    'lab_results', 'meal_combo_items', 'meal_combos', 'meal_entries', 'meal_request_keys', 'medications',
    'reminders_done', 'symptom_notes'
  ] LOOP
    EXECUTE format('ALTER TABLE %I ADD COLUMN IF NOT EXISTS user_id text', tbl);
    EXECUTE format('SELECT count(*) FROM %I WHERE user_id IS NULL', tbl) INTO missing;
    IF missing > 0 AND owner IS NULL AND tbl <> 'foods' THEN
      RAISE EXCEPTION 'app.owner_id is not set, but % has % rows to give to the owner', tbl, missing;
    END IF;
    EXECUTE format('UPDATE %I SET user_id = $1 WHERE user_id IS NULL', tbl) USING coalesce(owner, 'local');
    EXECUTE format(
      'ALTER TABLE %I ALTER COLUMN user_id SET DEFAULT coalesce(nullif(current_setting(''app.user_id'', true), ''''), ''local'')',
      tbl);
    EXECUTE format('ALTER TABLE %I ALTER COLUMN user_id SET NOT NULL', tbl);
    EXECUTE format('CREATE INDEX IF NOT EXISTS %I ON %I (user_id)', tbl || '_user_id_idx', tbl);
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', tbl);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', tbl);
    EXECUTE format('DROP POLICY IF EXISTS %I ON %I', tbl || '_user_isolation', tbl);
    EXECUTE format(
      'CREATE POLICY %I ON %I USING (user_id = current_setting(''app.user_id'', true)) WITH CHECK (user_id = current_setting(''app.user_id'', true))',
      tbl || '_user_isolation', tbl);
  END LOOP;
END
$$;

-- "One per person" keys now include the person.
ALTER TABLE app_settings DROP CONSTRAINT app_settings_pkey;
ALTER TABLE app_settings ADD PRIMARY KEY (user_id, key);
ALTER TABLE body_records DROP CONSTRAINT body_records_pkey;
ALTER TABLE body_records ADD PRIMARY KEY (user_id, record_date);
ALTER TABLE day_checks DROP CONSTRAINT day_checks_pkey;
ALTER TABLE day_checks ADD PRIMARY KEY (user_id, record_date);
ALTER TABLE goals DROP CONSTRAINT goals_pkey;
ALTER TABLE goals ADD PRIMARY KEY (user_id, item, effective_from);
ALTER TABLE meal_request_keys DROP CONSTRAINT meal_request_keys_pkey;
ALTER TABLE meal_request_keys ADD PRIMARY KEY (user_id, key);
DROP INDEX IF EXISTS foods_name_brand_key;
CREATE UNIQUE INDEX foods_name_brand_key ON foods (user_id, name, COALESCE(brand, ''));
DROP INDEX IF EXISTS meal_combos_name_key;
CREATE UNIQUE INDEX meal_combos_name_key ON meal_combos (user_id, lower(name));
