-- Move Boss: монеты и алмазы (валюта профиля).
-- Выполнить после events_lifetime_exercise_reps.sql

SET NAMES utf8mb4;

ALTER TABLE legion_mb_players
  ADD COLUMN coins INT UNSIGNED NOT NULL DEFAULT 0 AFTER lifetime_squat_reps,
  ADD COLUMN gems INT UNSIGNED NOT NULL DEFAULT 0 AFTER coins;

-- Монеты: стартово = lifetime_reps (1 монета за повтор уже было «в уме»).
UPDATE legion_mb_players SET coins = GREATEST(coins, lifetime_reps);
