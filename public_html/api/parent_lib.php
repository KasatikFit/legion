<?php
/**
 * Кабинет родителя (v1 — только Kasatkin).
 */

require_once __DIR__ . '/pilot_db_lib.php';
require_once __DIR__ . '/pilot_lib.php';
require_once __DIR__ . '/coach_auth_lib.php';

define('LEGION_PARENT_COACH', 'kasatkin');
define('LEGION_PARENT_DEFAULT_PASSWORD', '1234');
define('LEGION_PARENT_MIN_PASSWORD_LEN', 6);

function legion_parent_coach_slug() {
    return LEGION_PARENT_COACH;
}

function legion_parent_assert_coach($coachSlug = '') {
    $coachSlug = trim((string) $coachSlug);
    if ($coachSlug === '') {
        $coachSlug = legion_parent_coach_slug();
    }
    try {
        $coachSlug = legion_coach_normalize_slug($coachSlug);
    } catch (Exception $e) {
        throw new InvalidArgumentException('Некорректный тренер');
    }
    if ($coachSlug !== legion_parent_coach_slug()) {
        throw new InvalidArgumentException('Кабинет родителя пока только для группы Касаткина');
    }
    return $coachSlug;
}

function legion_parent_pdo() {
    if (!legion_pilot_db_enabled()) {
        throw new RuntimeException('База данных недоступна');
    }
    $pdo = legion_pilot_db_pdo();
    legion_parent_ensure_schema($pdo);
    return $pdo;
}

function legion_parent_table_exists(PDO $pdo, $table) {
    $driver = $pdo->getAttribute(PDO::ATTR_DRIVER_NAME);
    if ($driver === 'mysql') {
        $stmt = $pdo->prepare('
            SELECT COUNT(*) AS c FROM information_schema.TABLES
            WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ?
        ');
        $stmt->execute(array($table));
        $row = $stmt->fetch();
        return $row && (int) $row['c'] > 0;
    }
    $stmt = $pdo->prepare("SELECT name FROM sqlite_master WHERE type='table' AND name = ?");
    $stmt->execute(array($table));
    return (bool) $stmt->fetch();
}

function legion_parent_ensure_schema(PDO $pdo) {
    static $done = false;
    if ($done) {
        return;
    }
    $driver = $pdo->getAttribute(PDO::ATTR_DRIVER_NAME);
    if ($driver === 'mysql') {
        $pdo->exec("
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
                KEY idx_parent_accounts_coach (coach_slug)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
        ");
        $pdo->exec("
            CREATE TABLE IF NOT EXISTS parent_password_resets (
                id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
                coach_slug VARCHAR(64) NOT NULL,
                account_id INT UNSIGNED NOT NULL,
                athlete_id INT UNSIGNED NOT NULL,
                athlete_name VARCHAR(255) NOT NULL DEFAULT '',
                status VARCHAR(16) NOT NULL DEFAULT 'pending',
                created_at DATETIME NOT NULL,
                decided_at DATETIME NULL DEFAULT NULL,
                KEY idx_parent_resets_status (coach_slug, status)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
        ");
        $pdo->exec("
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
                KEY idx_parent_ledger_athlete (coach_slug, athlete_id)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
        ");
        $pdo->exec("
            CREATE TABLE IF NOT EXISTS parent_athlete_finance (
                coach_slug VARCHAR(64) NOT NULL,
                athlete_id INT UNSIGNED NOT NULL,
                last_mark VARCHAR(64) NOT NULL DEFAULT '',
                has_open_debt TINYINT(1) NOT NULL DEFAULT 0,
                last_payment_mark VARCHAR(64) NOT NULL DEFAULT '',
                synced_at DATETIME NOT NULL,
                PRIMARY KEY (coach_slug, athlete_id)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
        ");
        $pdo->exec("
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
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
        ");
        $pdo->exec("
            CREATE TABLE IF NOT EXISTS parent_sync_meta (
                coach_slug VARCHAR(64) NOT NULL PRIMARY KEY,
                last_sync_at DATETIME NULL DEFAULT NULL,
                last_ok TINYINT(1) NOT NULL DEFAULT 0,
                last_message VARCHAR(512) NOT NULL DEFAULT ''
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
        ");
    } else {
        $pdo->exec("
            CREATE TABLE IF NOT EXISTS parent_accounts (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                coach_slug TEXT NOT NULL,
                athlete_id INTEGER NOT NULL,
                login TEXT NOT NULL,
                password_hash TEXT NOT NULL,
                must_change_password INTEGER NOT NULL DEFAULT 1,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL,
                UNIQUE (coach_slug, login),
                UNIQUE (coach_slug, athlete_id)
            )
        ");
        $pdo->exec("
            CREATE TABLE IF NOT EXISTS parent_password_resets (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                coach_slug TEXT NOT NULL,
                account_id INTEGER NOT NULL,
                athlete_id INTEGER NOT NULL,
                athlete_name TEXT NOT NULL DEFAULT '',
                status TEXT NOT NULL DEFAULT 'pending',
                created_at TEXT NOT NULL,
                decided_at TEXT NULL DEFAULT NULL
            )
        ");
        $pdo->exec("
            CREATE TABLE IF NOT EXISTS parent_ledger_days (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                coach_slug TEXT NOT NULL,
                athlete_id INTEGER NOT NULL,
                day_date TEXT NOT NULL,
                mark TEXT NOT NULL DEFAULT '',
                is_debt INTEGER NOT NULL DEFAULT 0,
                is_sub INTEGER NOT NULL DEFAULT 0,
                amount TEXT NOT NULL DEFAULT '',
                raw_mark TEXT NOT NULL DEFAULT '',
                synced_at TEXT NOT NULL,
                UNIQUE (coach_slug, athlete_id, day_date)
            )
        ");
        $pdo->exec("
            CREATE TABLE IF NOT EXISTS parent_athlete_finance (
                coach_slug TEXT NOT NULL,
                athlete_id INTEGER NOT NULL,
                last_mark TEXT NOT NULL DEFAULT '',
                has_open_debt INTEGER NOT NULL DEFAULT 0,
                last_payment_mark TEXT NOT NULL DEFAULT '',
                synced_at TEXT NOT NULL,
                PRIMARY KEY (coach_slug, athlete_id)
            )
        ");
        $pdo->exec("
            CREATE TABLE IF NOT EXISTS parent_ledger_events (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                coach_slug TEXT NOT NULL,
                athlete_id INTEGER NOT NULL,
                event_type TEXT NOT NULL,
                day_date TEXT NULL DEFAULT NULL,
                old_mark TEXT NOT NULL DEFAULT '',
                new_mark TEXT NOT NULL DEFAULT '',
                created_at TEXT NOT NULL
            )
        ");
        $pdo->exec("
            CREATE TABLE IF NOT EXISTS parent_sync_meta (
                coach_slug TEXT NOT NULL PRIMARY KEY,
                last_sync_at TEXT NULL DEFAULT NULL,
                last_ok INTEGER NOT NULL DEFAULT 0,
                last_message TEXT NOT NULL DEFAULT ''
            )
        ");
    }
    $done = true;
}

function legion_parent_now() {
    return date('Y-m-d H:i:s');
}

function legion_parent_session_start() {
    legion_coach_session_start();
}

function legion_parent_auth_payload() {
    legion_parent_session_start();
    if (empty($_SESSION['legion_parent_auth']) || !is_array($_SESSION['legion_parent_auth'])) {
        return null;
    }
    $auth = $_SESSION['legion_parent_auth'];
    if (empty($auth['accountId']) || empty($auth['athleteId']) || empty($auth['coachSlug'])) {
        return null;
    }
    try {
        $auth['coachSlug'] = legion_parent_assert_coach($auth['coachSlug']);
    } catch (Exception $e) {
        return null;
    }
    return array(
        'accountId' => (int) $auth['accountId'],
        'athleteId' => (int) $auth['athleteId'],
        'coachSlug' => (string) $auth['coachSlug'],
    );
}

function legion_parent_set_auth($accountId, $athleteId, $coachSlug) {
    legion_parent_session_start();
    $_SESSION['legion_parent_auth'] = array(
        'accountId' => (int) $accountId,
        'athleteId' => (int) $athleteId,
        'coachSlug' => legion_parent_assert_coach($coachSlug),
    );
}

function legion_parent_clear_auth() {
    legion_parent_session_start();
    unset($_SESSION['legion_parent_auth']);
}

function legion_parent_account_by_id(PDO $pdo, $accountId) {
    $stmt = $pdo->prepare('
        SELECT id, coach_slug, athlete_id, login, password_hash, must_change_password
        FROM parent_accounts WHERE id = ? LIMIT 1
    ');
    $stmt->execute(array((int) $accountId));
    $row = $stmt->fetch();
    return $row ? legion_parent_account_from_row($row) : null;
}

function legion_parent_account_by_login(PDO $pdo, $coachSlug, $login) {
    $login = legion_normalize_person_name($login);
    if ($login === '') {
        return null;
    }
    $stmt = $pdo->prepare('
        SELECT id, coach_slug, athlete_id, login, password_hash, must_change_password
        FROM parent_accounts WHERE coach_slug = ? AND login = ? LIMIT 1
    ');
    $stmt->execute(array($coachSlug, $login));
    $row = $stmt->fetch();
    return $row ? legion_parent_account_from_row($row) : null;
}

function legion_parent_account_from_row(array $row) {
    return array(
        'id' => (int) $row['id'],
        'coachSlug' => (string) $row['coach_slug'],
        'athleteId' => (int) $row['athlete_id'],
        'login' => (string) $row['login'],
        'passwordHash' => (string) $row['password_hash'],
        'mustChangePassword' => !empty($row['must_change_password']),
    );
}

function legion_parent_create_account(PDO $pdo, $coachSlug, $athleteId, $login, $password, $mustChange = true) {
    $now = legion_parent_now();
    $hash = password_hash((string) $password, PASSWORD_DEFAULT);
    $stmt = $pdo->prepare('
        INSERT INTO parent_accounts
            (coach_slug, athlete_id, login, password_hash, must_change_password, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)
    ');
    $stmt->execute(array(
        $coachSlug,
        (int) $athleteId,
        legion_normalize_person_name($login),
        $hash,
        $mustChange ? 1 : 0,
        $now,
        $now,
    ));
    return legion_parent_account_by_id($pdo, (int) $pdo->lastInsertId());
}

function legion_parent_set_password(PDO $pdo, $accountId, $password, $mustChange) {
    $hash = password_hash((string) $password, PASSWORD_DEFAULT);
    $stmt = $pdo->prepare('
        UPDATE parent_accounts
        SET password_hash = ?, must_change_password = ?, updated_at = ?
        WHERE id = ?
    ');
    $stmt->execute(array($hash, $mustChange ? 1 : 0, legion_parent_now(), (int) $accountId));
}

function legion_parent_validate_new_password($password) {
    $password = (string) $password;
    if (strlen($password) < LEGION_PARENT_MIN_PASSWORD_LEN) {
        throw new InvalidArgumentException('Пароль не короче ' . LEGION_PARENT_MIN_PASSWORD_LEN . ' символов');
    }
    if ($password === LEGION_PARENT_DEFAULT_PASSWORD) {
        throw new InvalidArgumentException('Нельзя оставить пароль 1234 — придумайте свой');
    }
}

/**
 * Логин: ФИО ребёнка + пароль. При первом входе с 1234 создаёт аккаунт.
 */
function legion_parent_login($name, $password) {
    $coachSlug = legion_parent_coach_slug();
    $pdo = legion_parent_pdo();
    $name = legion_normalize_person_name($name);
    if ($name === '') {
        throw new InvalidArgumentException('Укажите фамилию и имя ребёнка');
    }
    $athlete = legion_parent_find_active_athlete($pdo, $coachSlug, $name);
    if (!$athlete) {
        throw new InvalidArgumentException('Ребёнок не найден в группе Касаткина');
    }

    $account = legion_parent_account_by_login($pdo, $coachSlug, $athlete['name']);
    if (!$account) {
        if (!hash_equals(LEGION_PARENT_DEFAULT_PASSWORD, (string) $password)) {
            throw new InvalidArgumentException('Неверный пароль');
        }
        $account = legion_parent_create_account(
            $pdo,
            $coachSlug,
            (int) $athlete['id'],
            $athlete['name'],
            LEGION_PARENT_DEFAULT_PASSWORD,
            true
        );
    } else {
        if (!password_verify((string) $password, $account['passwordHash'])) {
            throw new InvalidArgumentException('Неверный пароль');
        }
    }

    legion_parent_set_auth($account['id'], $account['athleteId'], $coachSlug);
    return array(
        'accountId' => $account['id'],
        'athleteId' => $account['athleteId'],
        'coachSlug' => $coachSlug,
        'athleteName' => $athlete['name'],
        'mustChangePassword' => !empty($account['mustChangePassword']),
    );
}

function legion_parent_require_auth_json($allowMustChange = false) {
    $auth = legion_parent_auth_payload();
    if (!$auth) {
        http_response_code(401);
        header('Content-Type: application/json; charset=utf-8');
        echo json_encode(array('error' => 'Требуется вход'), JSON_UNESCAPED_UNICODE);
        exit;
    }
    try {
        $pdo = legion_parent_pdo();
        $account = legion_parent_account_by_id($pdo, $auth['accountId']);
    } catch (Exception $e) {
        http_response_code(503);
        header('Content-Type: application/json; charset=utf-8');
        echo json_encode(array('error' => $e->getMessage()), JSON_UNESCAPED_UNICODE);
        exit;
    }
    if (!$account || (int) $account['athleteId'] !== (int) $auth['athleteId']) {
        legion_parent_clear_auth();
        http_response_code(401);
        header('Content-Type: application/json; charset=utf-8');
        echo json_encode(array('error' => 'Сессия устарела'), JSON_UNESCAPED_UNICODE);
        exit;
    }
    if (!$allowMustChange && !empty($account['mustChangePassword'])) {
        http_response_code(403);
        header('Content-Type: application/json; charset=utf-8');
        echo json_encode(array(
            'error' => 'Сначала смените пароль',
            'mustChangePassword' => true,
        ), JSON_UNESCAPED_UNICODE);
        exit;
    }
    return array(
        'auth' => $auth,
        'account' => $account,
        'pdo' => $pdo,
    );
}

function legion_parent_json_body() {
    $raw = file_get_contents('php://input');
    $data = json_decode($raw !== false ? $raw : '', true);
    return is_array($data) ? $data : array();
}

function legion_parent_find_active_athlete(PDO $pdo, $coachSlug, $name) {
    $athlete = legion_pilot_db_find_athlete_by_name($pdo, $coachSlug, $name);
    if ($athlete && empty($athlete['archived_at'])) {
        return $athlete;
    }
    // Без учёта регистра — удобнее родителям
    $needle = function_exists('mb_strtolower')
        ? mb_strtolower(legion_normalize_person_name($name), 'UTF-8')
        : strtolower(legion_normalize_person_name($name));
    if ($needle === '') {
        return null;
    }
    $stmt = $pdo->prepare('
        SELECT id, name, photo, birthdate, archived_at
        FROM pilot_athletes
        WHERE coach_slug = ? AND archived_at IS NULL
    ');
    $stmt->execute(array($coachSlug));
    while ($row = $stmt->fetch()) {
        $cand = function_exists('mb_strtolower')
            ? mb_strtolower(legion_normalize_person_name($row['name']), 'UTF-8')
            : strtolower(legion_normalize_person_name($row['name']));
        if ($cand === $needle) {
            return array(
                'id' => (int) $row['id'],
                'name' => (string) $row['name'],
                'photo' => (string) $row['photo'],
                'birthdate' => !empty($row['birthdate']) ? (string) $row['birthdate'] : null,
                'archived_at' => null,
            );
        }
    }
    return null;
}

function legion_parent_request_reset($name) {
    $coachSlug = legion_parent_coach_slug();
    $pdo = legion_parent_pdo();
    $name = legion_normalize_person_name($name);
    if ($name === '') {
        throw new InvalidArgumentException('Укажите фамилию и имя ребёнка');
    }
    $athlete = legion_parent_find_active_athlete($pdo, $coachSlug, $name);
    if (!$athlete) {
        throw new InvalidArgumentException('Ребёнок не найден в группе Касаткина');
    }
    $account = legion_parent_account_by_login($pdo, $coachSlug, $athlete['name']);
    if (!$account) {
        // Ещё не входили — создаём с 1234, чтобы сброс имел смысл после первого захода
        $account = legion_parent_create_account(
            $pdo,
            $coachSlug,
            (int) $athlete['id'],
            $athlete['name'],
            LEGION_PARENT_DEFAULT_PASSWORD,
            true
        );
    }

    $stmt = $pdo->prepare("
        SELECT id FROM parent_password_resets
        WHERE coach_slug = ? AND account_id = ? AND status = 'pending'
        LIMIT 1
    ");
    $stmt->execute(array($coachSlug, $account['id']));
    if ($stmt->fetch()) {
        return array('ok' => true, 'message' => 'Запрос уже отправлен тренеру');
    }

    $ins = $pdo->prepare('
        INSERT INTO parent_password_resets
            (coach_slug, account_id, athlete_id, athlete_name, status, created_at)
        VALUES (?, ?, ?, ?, \'pending\', ?)
    ');
    $ins->execute(array(
        $coachSlug,
        $account['id'],
        (int) $athlete['id'],
        $athlete['name'],
        legion_parent_now(),
    ));
    return array('ok' => true, 'message' => 'Запрос отправлен тренеру. После подтверждения пароль снова 1234.');
}

function legion_parent_list_pending_resets($coachSlug) {
    $coachSlug = legion_parent_assert_coach($coachSlug);
    $pdo = legion_parent_pdo();
    $stmt = $pdo->prepare("
        SELECT id, account_id, athlete_id, athlete_name, status, created_at
        FROM parent_password_resets
        WHERE coach_slug = ? AND status = 'pending'
        ORDER BY created_at ASC
    ");
    $stmt->execute(array($coachSlug));
    $rows = array();
    while ($row = $stmt->fetch()) {
        $rows[] = array(
            'id' => (int) $row['id'],
            'accountId' => (int) $row['account_id'],
            'athleteId' => (int) $row['athlete_id'],
            'athleteName' => (string) $row['athlete_name'],
            'createdAt' => (string) $row['created_at'],
        );
    }
    return $rows;
}

function legion_parent_decide_reset($coachSlug, $resetId, $approve) {
    $coachSlug = legion_parent_assert_coach($coachSlug);
    $pdo = legion_parent_pdo();
    $resetId = (int) $resetId;
    $stmt = $pdo->prepare("
        SELECT id, account_id, status FROM parent_password_resets
        WHERE id = ? AND coach_slug = ? LIMIT 1
    ");
    $stmt->execute(array($resetId, $coachSlug));
    $row = $stmt->fetch();
    if (!$row) {
        throw new InvalidArgumentException('Запрос не найден');
    }
    if ($row['status'] !== 'pending') {
        throw new InvalidArgumentException('Запрос уже обработан');
    }
    $status = $approve ? 'approved' : 'rejected';
    $upd = $pdo->prepare('
        UPDATE parent_password_resets SET status = ?, decided_at = ? WHERE id = ?
    ');
    $upd->execute(array($status, legion_parent_now(), $resetId));
    if ($approve) {
        legion_parent_set_password($pdo, (int) $row['account_id'], LEGION_PARENT_DEFAULT_PASSWORD, true);
    }
    return array('ok' => true, 'status' => $status);
}
