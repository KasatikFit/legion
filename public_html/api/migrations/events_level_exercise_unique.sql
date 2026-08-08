-- Move Boss: отдельный прогресс уровней для отжиманий и приседаний.
-- Выполните один раз в phpMyAdmin, если таблица legion_mb_level_clears уже создана.

ALTER TABLE legion_mb_level_clears
  DROP INDEX uq_legion_mb_level,
  ADD UNIQUE KEY uq_legion_mb_level_ex (player_id, level_id, exercise);

-- Старые строки без явного упражнения остаются exercise='pushup' (DEFAULT).
