-- Parent cabinet (Kasatkin v1)
-- Same DB as pilot_* / legion_*.

SET NAMES utf8mb4;

CREATE TABLE IF NOT EXISTS parent_accounts (
    id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    coach_slug VARCHAR(64) NOT NULL,
    athlete_id INT UNSIGNED NOT NULL,
    login VARCHAR(255) NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    must_change_password TINYINT(1) NOT NULL DEFAULT 1,
    created_at DATETIME NOT NULL,
    updated_at DATETIME NOT NULL,
    UNIQUE KEY uq_parent_accounts_coach_login (coach_slug, login),
    UNIQUE KEY uq_parent_accounts_athlete (coach_slug, athlete_id),
    KEY idx_parent_accounts_coach (coach_slug),
    CONSTRAINT fk_parent_accounts_athlete FOREIGN KEY (athlete_id)
        REFERENCES pilot_athletes (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS parent_password_resets (
    id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    coach_slug VARCHAR(64) NOT NULL,
    account_id INT UNSIGNED NOT NULL,
    athlete_id INT UNSIGNED NOT NULL,
    athlete_name VARCHAR(255) NOT NULL DEFAULT '',
    status VARCHAR(16) NOT NULL DEFAULT 'pending',
    created_at DATETIME NOT NULL,
    decided_at DATETIME NULL DEFAULT NULL,
    KEY idx_parent_resets_status (coach_slug, status),
    CONSTRAINT fk_parent_resets_account FOREIGN KEY (account_id)
        REFERENCES parent_accounts (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS parent_ledger_days (
    id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    coach_slug VARCHAR(64) NOT NULL,
    athlete_id INT UNSIGNED NOT NULL,
    day_date DATE NOT NULL,
    mark VARCHAR(64) NOT NULL DEFAULT '',
    is_debt TINYINT(1) NOT NULL DEFAULT 0,
    is_sub TINYINT(1) NOT NULL DEFAULT 0,
    amount VARCHAR(32) NOT NULL DEFAULT '',
    raw_mark VARCHAR(128) NOT NULL DEFAULT '',
    synced_at DATETIME NOT NULL,
    UNIQUE KEY uq_parent_ledger_day (coach_slug, athlete_id, day_date),
    KEY idx_parent_ledger_athlete (coach_slug, athlete_id),
    CONSTRAINT fk_parent_ledger_athlete FOREIGN KEY (athlete_id)
        REFERENCES pilot_athletes (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS parent_athlete_finance (
    coach_slug VARCHAR(64) NOT NULL,
    athlete_id INT UNSIGNED NOT NULL,
    last_mark VARCHAR(64) NOT NULL DEFAULT '',
    has_open_debt TINYINT(1) NOT NULL DEFAULT 0,
    last_payment_mark VARCHAR(64) NOT NULL DEFAULT '',
    synced_at DATETIME NOT NULL,
    PRIMARY KEY (coach_slug, athlete_id),
    CONSTRAINT fk_parent_finance_athlete FOREIGN KEY (athlete_id)
        REFERENCES pilot_athletes (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS parent_ledger_events (
    id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    coach_slug VARCHAR(64) NOT NULL,
    athlete_id INT UNSIGNED NOT NULL,
    event_type VARCHAR(32) NOT NULL,
    day_date DATE NULL DEFAULT NULL,
    old_mark VARCHAR(64) NOT NULL DEFAULT '',
    new_mark VARCHAR(64) NOT NULL DEFAULT '',
    created_at DATETIME NOT NULL,
    KEY idx_parent_events_athlete (coach_slug, athlete_id, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS parent_sync_meta (
    coach_slug VARCHAR(64) NOT NULL PRIMARY KEY,
    last_sync_at DATETIME NULL DEFAULT NULL,
    last_ok TINYINT(1) NOT NULL DEFAULT 0,
    last_message VARCHAR(512) NOT NULL DEFAULT ''
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
