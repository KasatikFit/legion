-- Move Boss: повторы по упражнениям для рейтинга (общий / отжимания / приседания).
-- Выполнить в phpMyAdmin после events_mysql.sql.

SET NAMES utf8mb4;

ALTER TABLE legion_mb_players
  ADD COLUMN lifetime_pushup_reps INT UNSIGNED NOT NULL DEFAULT 0 AFTER lifetime_reps,
  ADD COLUMN lifetime_squat_reps INT UNSIGNED NOT NULL DEFAULT 0 AFTER lifetime_pushup_reps;

ALTER TABLE legion_mb_players
  DROP INDEX idx_legion_mb_players_leaderboard,
  ADD KEY idx_legion_mb_players_leaderboard (lifetime_reps),
  ADD KEY idx_legion_mb_players_lb_pushup (lifetime_pushup_reps),
  ADD KEY idx_legion_mb_players_lb_squat (lifetime_squat_reps);

-- Backfill из лога попыток (если есть).
UPDATE legion_mb_players p
LEFT JOIN (
  SELECT
    player_id,
    SUM(CASE WHEN exercise = 'squat' THEN reps ELSE 0 END) AS squat_reps,
    SUM(CASE WHEN exercise <> 'squat' THEN reps ELSE 0 END) AS pushup_reps
  FROM legion_mb_runs
  GROUP BY player_id
) r ON r.player_id = p.id
SET
  p.lifetime_pushup_reps = GREATEST(p.lifetime_pushup_reps, COALESCE(r.pushup_reps, 0)),
  p.lifetime_squat_reps = GREATEST(p.lifetime_squat_reps, COALESCE(r.squat_reps, 0));

UPDATE legion_mb_players
SET lifetime_reps = GREATEST(lifetime_reps, lifetime_pushup_reps + lifetime_squat_reps);
