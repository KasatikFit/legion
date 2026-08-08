-- Shop / daily quest economy columns for Move Boss
-- (Auto-ALTER also runs from api/events/_lib.php on request)
-- Run each line separately if a column already exists.

ALTER TABLE legion_mb_players ADD COLUMN coins_spent INT UNSIGNED NOT NULL DEFAULT 0;
ALTER TABLE legion_mb_players ADD COLUMN gems_spent INT UNSIGNED NOT NULL DEFAULT 0;
ALTER TABLE legion_mb_players ADD COLUMN cosmetics_json TEXT NULL;
ALTER TABLE legion_mb_players ADD COLUMN quest_json TEXT NULL;
