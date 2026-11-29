-- The day's food is one free-text list with no breakfast/lunch/dinner/snack split (#375).
-- Existing rows stay as items on their days with their nutrients; only the slot goes.
-- The slot times (meal_times, #327) have no slot to belong to, so that table is dropped.
-- The column's CHECK on its values goes with the column. Safe to run again.
ALTER TABLE meal_entries DROP COLUMN IF EXISTS meal;
DROP TABLE IF EXISTS meal_times;
