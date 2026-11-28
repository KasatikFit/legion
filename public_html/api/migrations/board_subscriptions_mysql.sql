-- Локальные абонементы планшетного борта (Kasatkin).
-- Обычно создаётся runtime через legion_board_subs_ensure_schema().

CREATE TABLE IF NOT EXISTS board_subscriptions (
    coach_slug VARCHAR(64) NOT NULL,
    athlete_id INT UNSIGNED NOT NULL,
    used INT UNSIGNED NOT NULL DEFAULT 0,
    total INT UNSIGNED NOT NULL DEFAULT 0,
    amount VARCHAR(32) NOT NULL DEFAULT '',
    has_debt TINYINT(1) NOT NULL DEFAULT 0,
    last_mark VARCHAR(64) NOT NULL DEFAULT '',
    last_bump_date DATE NULL DEFAULT NULL,
    updated_at DATETIME NOT NULL,
    PRIMARY KEY (coach_slug, athlete_id),
    KEY idx_board_subs_coach (coach_slug)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Если таблица уже была без колонки:
-- ALTER TABLE board_subscriptions ADD COLUMN last_bump_date DATE NULL DEFAULT NULL;
