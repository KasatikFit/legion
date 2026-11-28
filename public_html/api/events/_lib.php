<?php

require_once dirname(__DIR__) . '/pilot_db_lib.php';

function legion_mb_cors_headers() {
    header('Access-Control-Allow-Origin: *');
    header('Access-Control-Allow-Methods: GET, POST, OPTIONS');
    header('Access-Control-Allow-Headers: Content-Type, Authorization');
    header('Access-Control-Max-Age: 86400');
}

function legion_mb_json_headers() {
    legion_mb_cors_headers();
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store');
}

function legion_mb_read_json() {
    $raw = file_get_contents('php://input');
    $data = json_decode($raw !== false ? $raw : '', true);
    return is_array($data) ? $data : array();
}

function legion_mb_fail($code, $message) {
    http_response_code($code);
    legion_mb_json_headers();
    echo json_encode(array('error' => $message), JSON_UNESCAPED_UNICODE);
    exit;
}

function legion_mb_ok($payload) {
    legion_mb_json_headers();
    echo json_encode($payload, JSON_UNESCAPED_UNICODE);
    exit;
}

/** @return PDO */
function legion_mb_pdo() {
    $pdo = legion_pilot_db_pdo();
    if (!$pdo instanceof PDO) {
        legion_mb_fail(503, 'База данных недоступна');
    }
    legion_mb_ensure_schema($pdo);
    return $pdo;
}

/** @return array<string,bool> */
function legion_mb_player_columns(PDO $pdo, $refresh = false) {
    static $cols = null;
    if ($refresh) {
        $cols = null;
    }
    if (is_array($cols)) {
        return $cols;
    }
    $cols = array();
    try {
        $stmt = $pdo->query('SHOW COLUMNS FROM legion_mb_players');
        if ($stmt) {
            while ($row = $stmt->fetch(PDO::FETCH_ASSOC)) {
                if (!empty($row['Field'])) {
                    $cols[$row['Field']] = true;
                }
            }
        }
    } catch (Exception $e) {
        $cols = array();
    }
    return $cols;
}

function legion_mb_has_col(PDO $pdo, $name) {
    $cols = legion_mb_player_columns($pdo);
    return !empty($cols[$name]);
}

/** Добавляет недостающие колонки (если у MySQL-юзера есть ALTER). */
function legion_mb_ensure_schema(PDO $pdo) {
    static $done = false;
    if ($done) {
        return;
    }
    $done = true;

    $alters = array(
        'lifetime_pushup_reps' =>
            'ALTER TABLE legion_mb_players ADD COLUMN lifetime_pushup_reps INT UNSIGNED NOT NULL DEFAULT 0',
        'lifetime_squat_reps' =>
            'ALTER TABLE legion_mb_players ADD COLUMN lifetime_squat_reps INT UNSIGNED NOT NULL DEFAULT 0',
        'coins' =>
            'ALTER TABLE legion_mb_players ADD COLUMN coins INT UNSIGNED NOT NULL DEFAULT 0',
        'gems' =>
            'ALTER TABLE legion_mb_players ADD COLUMN gems INT UNSIGNED NOT NULL DEFAULT 0',
        'coins_spent' =>
            'ALTER TABLE legion_mb_players ADD COLUMN coins_spent INT UNSIGNED NOT NULL DEFAULT 0',
        'gems_spent' =>
            'ALTER TABLE legion_mb_players ADD COLUMN gems_spent INT UNSIGNED NOT NULL DEFAULT 0',
        'cosmetics_json' =>
            'ALTER TABLE legion_mb_players ADD COLUMN cosmetics_json TEXT NULL',
        'quest_json' =>
            'ALTER TABLE legion_mb_players ADD COLUMN quest_json TEXT NULL',
        'pushup_calib_json' =>
            'ALTER TABLE legion_mb_players ADD COLUMN pushup_calib_json TEXT NULL',
    );

    $changed = false;
    foreach ($alters as $col => $sql) {
        if (legion_mb_has_col($pdo, $col)) {
            continue;
        }
        try {
            $pdo->exec($sql);
            $changed = true;
        } catch (Exception $e) {
            /* нет права ALTER — дальше работаем без колонки */
        }
    }
    if ($changed) {
        legion_mb_player_columns($pdo, true);
    }

    // One-time seed: coins never set → match lifetime (do not raise after spends).
    if (legion_mb_has_col($pdo, 'coins')) {
        try {
            if (legion_mb_has_col($pdo, 'coins_spent')) {
                $pdo->exec(
                    'UPDATE legion_mb_players
                     SET coins = lifetime_reps
                     WHERE coins = 0 AND lifetime_reps > 0 AND coins_spent = 0'
                );
            } else {
                $pdo->exec(
                    'UPDATE legion_mb_players
                     SET coins = lifetime_reps
                     WHERE coins = 0 AND lifetime_reps > 0'
                );
            }
        } catch (Exception $e) {
            /* ignore */
        }
    }
    if (legion_mb_has_col($pdo, 'lifetime_pushup_reps') && legion_mb_has_col($pdo, 'lifetime_squat_reps')) {
        try {
            $pdo->exec(
                'UPDATE legion_mb_players
                 SET lifetime_pushup_reps = GREATEST(
                     lifetime_pushup_reps,
                     GREATEST(0, CAST(lifetime_reps AS SIGNED) - CAST(lifetime_squat_reps AS SIGNED))
                 )
                 WHERE lifetime_pushup_reps + lifetime_squat_reps < lifetime_reps'
            );
        } catch (Exception $e) {
            /* ignore */
        }
    }
}

function legion_mb_normalize_nickname($nick) {
    $nick = trim((string) $nick);
    if ($nick === '') {
        throw new InvalidArgumentException('Укажи никнейм');
    }
    if (mb_strlen($nick) < 3 || mb_strlen($nick) > 40) {
        throw new InvalidArgumentException('Никнейм: от 3 до 40 символов');
    }
    if (!preg_match('/^[\p{L}\p{N}_.\-]+$/u', $nick)) {
        throw new InvalidArgumentException('Никнейм: буквы, цифры, _ . -');
    }
    return $nick;
}

function legion_mb_normalize_password($password) {
    $password = (string) $password;
    if (strlen($password) < 4) {
        throw new InvalidArgumentException('Пароль: минимум 4 символа');
    }
    if (strlen($password) > 72) {
        throw new InvalidArgumentException('Пароль слишком длинный');
    }
    return $password;
}

function legion_mb_new_token() {
    if (function_exists('random_bytes')) {
        return bin2hex(random_bytes(32));
    }
    if (function_exists('openssl_random_pseudo_bytes')) {
        return bin2hex(openssl_random_pseudo_bytes(32));
    }
    $out = '';
    for ($i = 0; $i < 32; $i++) {
        $out .= chr(mt_rand(0, 255));
    }
    return bin2hex($out);
}

function legion_mb_session_expires_at() {
    return date('Y-m-d H:i:s', time() + 60 * 60 * 24 * 90);
}

function legion_mb_purge_expired_sessions(PDO $pdo) {
    $pdo->exec("DELETE FROM legion_mb_sessions WHERE expires_at < NOW()");
}

function legion_mb_create_session(PDO $pdo, $kind, $playerId = null) {
    legion_mb_purge_expired_sessions($pdo);
    $token = legion_mb_new_token();
    $stmt = $pdo->prepare(
        'INSERT INTO legion_mb_sessions (token, kind, player_id, expires_at) VALUES (?, ?, ?, ?)'
    );
    $stmt->execute(array($token, $kind, $playerId, legion_mb_session_expires_at()));
    return $token;
}

function legion_mb_require_player_session(PDO $pdo, $token) {
    $token = trim((string) $token);
    if ($token === '' || strlen($token) !== 64) {
        legion_mb_fail(401, 'Нужен вход');
    }
    $select = 's.token, s.player_id, p.id, p.nickname, p.display_name, p.streak_days, p.lifetime_reps,
                p.last_active_day, p.banners_cleared, p.challenges_cleared';
    if (legion_mb_has_col($pdo, 'lifetime_pushup_reps')) {
        $select .= ', p.lifetime_pushup_reps';
    }
    if (legion_mb_has_col($pdo, 'lifetime_squat_reps')) {
        $select .= ', p.lifetime_squat_reps';
    }
    if (legion_mb_has_col($pdo, 'coins')) {
        $select .= ', p.coins';
    }
    if (legion_mb_has_col($pdo, 'gems')) {
        $select .= ', p.gems';
    }
    if (legion_mb_has_col($pdo, 'coins_spent')) {
        $select .= ', p.coins_spent';
    }
    if (legion_mb_has_col($pdo, 'gems_spent')) {
        $select .= ', p.gems_spent';
    }
    if (legion_mb_has_col($pdo, 'cosmetics_json')) {
        $select .= ', p.cosmetics_json';
    }
    if (legion_mb_has_col($pdo, 'quest_json')) {
        $select .= ', p.quest_json';
    }
    if (legion_mb_has_col($pdo, 'pushup_calib_json')) {
        $select .= ', p.pushup_calib_json';
    }
    $stmt = $pdo->prepare(
        "SELECT $select
         FROM legion_mb_sessions s
         INNER JOIN legion_mb_players p ON p.id = s.player_id
         WHERE s.token = ? AND s.kind = 'player' AND s.expires_at > NOW()
         LIMIT 1"
    );
    $stmt->execute(array($token));
    $row = $stmt->fetch(PDO::FETCH_ASSOC);
    if (!$row) {
        legion_mb_fail(401, 'Сессия истекла — войди снова');
    }
    return $row;
}

function legion_mb_require_admin_session(PDO $pdo, $token) {
    $token = trim((string) $token);
    if ($token === '' || strlen($token) !== 64) {
        legion_mb_fail(401, 'Нужен вход админа');
    }
    $stmt = $pdo->prepare(
        "SELECT token FROM legion_mb_sessions
         WHERE token = ? AND kind = 'admin' AND expires_at > NOW()
         LIMIT 1"
    );
    $stmt->execute(array($token));
    $row = $stmt->fetch(PDO::FETCH_ASSOC);
    if (!$row) {
        legion_mb_fail(401, 'Сессия админа истекла');
    }
    return $row;
}

function legion_mb_admin_password() {
    $cfg = dirname(__DIR__) . '/events_admin_config.php';
    if (!is_file($cfg)) {
        return null;
    }
    require_once $cfg;
    if (!defined('EVENTS_ADMIN_PASSWORD')) {
        return null;
    }
    $pass = (string) EVENTS_ADMIN_PASSWORD;
    return $pass !== '' ? $pass : null;
}

function legion_mb_decode_json_field($raw) {
    if ($raw === null || $raw === '') {
        return null;
    }
    $decoded = json_decode((string) $raw, true);
    return is_array($decoded) ? $decoded : null;
}

function legion_mb_merge_economy($localBal, $localSpent, $serverBal, $serverSpent) {
    $spent = max(0, (int) $localSpent, (int) $serverSpent);
    $earned = max((int) $localBal + (int) $localSpent, (int) $serverBal + (int) $serverSpent);
    return array(max(0, $earned - $spent), $spent);
}

function legion_mb_player_public_row(array $row) {
    $lifetime = (int) $row['lifetime_reps'];
    $pushup = isset($row['lifetime_pushup_reps']) ? (int) $row['lifetime_pushup_reps'] : 0;
    $squat = isset($row['lifetime_squat_reps']) ? (int) $row['lifetime_squat_reps'] : 0;
    // Если разбивки ещё нет — все lifetime считаем отжиманиями (обратная совместимость).
    if ($pushup + $squat < $lifetime) {
        $pushup = max($pushup, $lifetime - $squat);
    }
    $coins = isset($row['coins']) ? (int) $row['coins'] : $lifetime;
    $gems = isset($row['gems']) ? (int) $row['gems'] : 0;
    $coinsSpent = isset($row['coins_spent']) ? (int) $row['coins_spent'] : 0;
    $gemsSpent = isset($row['gems_spent']) ? (int) $row['gems_spent'] : 0;
    $cosmetics = legion_mb_decode_json_field(isset($row['cosmetics_json']) ? $row['cosmetics_json'] : null);
    $owned = array();
    $equipped = array();
    if (is_array($cosmetics)) {
        if (!empty($cosmetics['owned']) && is_array($cosmetics['owned'])) {
            foreach ($cosmetics['owned'] as $id) {
                if (is_string($id) && $id !== '') {
                    $owned[] = $id;
                }
            }
        }
        if (!empty($cosmetics['equipped']) && is_array($cosmetics['equipped'])) {
            $equipped = $cosmetics['equipped'];
        }
    }
    $quest = legion_mb_decode_json_field(isset($row['quest_json']) ? $row['quest_json'] : null);
    $pushupCalib = legion_mb_decode_json_field(
        isset($row['pushup_calib_json']) ? $row['pushup_calib_json'] : null
    );
    return array(
        'id' => isset($row['id']) ? (int) $row['id'] : (isset($row['player_id']) ? (int) $row['player_id'] : 0),
        'nickname' => $row['nickname'],
        'displayName' => $row['display_name'],
        'streakDays' => (int) $row['streak_days'],
        'lifetimeReps' => $lifetime,
        'pushupReps' => $pushup,
        'squatReps' => $squat,
        'coins' => max(0, $coins),
        'gems' => max(0, $gems),
        'coinsSpent' => max(0, $coinsSpent),
        'gemsSpent' => max(0, $gemsSpent),
        'ownedCosmetics' => array_values(array_unique($owned)),
        'equipped' => $equipped,
        'dailyQuest' => $quest,
        'pushupCalibration' => $pushupCalib,
        'lastActiveDay' => $row['last_active_day'],
        'bannersCleared' => (int) $row['banners_cleared'],
        'challengesCleared' => (int) $row['challenges_cleared'],
    );
}

function legion_mb_normalize_exercise($exercise) {
    $exercise = strtolower(substr((string) $exercise, 0, 32));
    return $exercise === 'squat' ? 'squat' : 'pushup';
}

function legion_mb_parse_level_key($key, $exerciseHint = 'pushup') {
    $key = (string) $key;
    $pos = strrpos($key, '@');
    if ($pos !== false && $pos > 0) {
        $levelId = substr($key, 0, $pos);
        $ex = legion_mb_normalize_exercise(substr($key, $pos + 1));
        return array($levelId, $ex);
    }
    return array($key, legion_mb_normalize_exercise($exerciseHint));
}

function legion_mb_load_progress(PDO $pdo, $playerId) {
    $levels = array();
    $stmt = $pdo->prepare(
        'SELECT level_id, total_reps, exercise, cleared_at FROM legion_mb_level_clears WHERE player_id = ?'
    );
    $stmt->execute(array($playerId));
    while ($row = $stmt->fetch(PDO::FETCH_ASSOC)) {
        $ex = legion_mb_normalize_exercise($row['exercise']);
        $key = $row['level_id'] . '@' . $ex;
        $levels[$key] = array(
            'clearedAt' => date('c', strtotime($row['cleared_at'])),
            'totalReps' => (int) $row['total_reps'],
            'exercise' => $ex,
        );
    }

    $challenges = array();
    $stmt = $pdo->prepare(
        'SELECT challenge_id, time_ms, target_reps, best_reps, exercise, cleared_at
         FROM legion_mb_challenge_bests WHERE player_id = ?'
    );
    $stmt->execute(array($playerId));
    while ($row = $stmt->fetch(PDO::FETCH_ASSOC)) {
        $item = array(
            'clearedAt' => date('c', strtotime($row['cleared_at'])),
            'timeMs' => (int) $row['time_ms'],
            'targetReps' => (int) $row['target_reps'],
            'exercise' => $row['exercise'],
        );
        if ($row['best_reps'] !== null) {
            $item['bestReps'] = (int) $row['best_reps'];
        }
        $challenges[$row['challenge_id']] = $item;
    }

    return array('levels' => $levels, 'challenges' => $challenges);
}

function legion_mb_refresh_aggregates(PDO $pdo, $playerId) {
    $stmt = $pdo->prepare('SELECT COUNT(*) FROM legion_mb_level_clears WHERE player_id = ?');
    $stmt->execute(array($playerId));
    $banners = (int) $stmt->fetchColumn();

    $stmt = $pdo->prepare('SELECT COUNT(*) FROM legion_mb_challenge_bests WHERE player_id = ?');
    $stmt->execute(array($playerId));
    $challenges = (int) $stmt->fetchColumn();

    $stmt = $pdo->prepare(
        'UPDATE legion_mb_players SET banners_cleared = ?, challenges_cleared = ? WHERE id = ?'
    );
    $stmt->execute(array($banners, $challenges, $playerId));
}

function legion_mb_sync_progress(PDO $pdo, $playerId, array $profile, array $progress) {
    $display = isset($profile['name']) ? trim((string) $profile['name']) : '';
    if (mb_strlen($display) > 40) {
        $display = mb_substr($display, 0, 40);
    }
    $streak = isset($profile['streakDays']) ? max(0, (int) $profile['streakDays']) : 0;
    $lifetime = isset($profile['lifetimeReps']) ? max(0, (int) $profile['lifetimeReps']) : 0;
    $pushupReps = isset($profile['pushupReps']) ? max(0, (int) $profile['pushupReps']) : 0;
    $squatReps = isset($profile['squatReps']) ? max(0, (int) $profile['squatReps']) : 0;
    $coins = isset($profile['coins']) ? max(0, (int) $profile['coins']) : 0;
    $gems = isset($profile['gems']) ? max(0, (int) $profile['gems']) : 0;
    $coinsSpent = isset($profile['coinsSpent']) ? max(0, (int) $profile['coinsSpent']) : 0;
    $gemsSpent = isset($profile['gemsSpent']) ? max(0, (int) $profile['gemsSpent']) : 0;
    // Клиент мог копить lifetime без разбивки — добьём pushup.
    if ($pushupReps + $squatReps < $lifetime) {
        $pushupReps = max($pushupReps, $lifetime - $squatReps);
    }
    $lastDay = isset($profile['lastActiveDay']) ? (string) $profile['lastActiveDay'] : '';
    if (!preg_match('/^\d{4}-\d{2}-\d{2}$/', $lastDay)) {
        $lastDay = '';
    }

    $selectCols = 'streak_days, lifetime_reps, last_active_day, display_name';
    if (legion_mb_has_col($pdo, 'lifetime_pushup_reps')) {
        $selectCols .= ', lifetime_pushup_reps';
    }
    if (legion_mb_has_col($pdo, 'lifetime_squat_reps')) {
        $selectCols .= ', lifetime_squat_reps';
    }
    if (legion_mb_has_col($pdo, 'coins')) {
        $selectCols .= ', coins';
    }
    if (legion_mb_has_col($pdo, 'gems')) {
        $selectCols .= ', gems';
    }
    if (legion_mb_has_col($pdo, 'coins_spent')) {
        $selectCols .= ', coins_spent';
    }
    if (legion_mb_has_col($pdo, 'gems_spent')) {
        $selectCols .= ', gems_spent';
    }
    if (legion_mb_has_col($pdo, 'cosmetics_json')) {
        $selectCols .= ', cosmetics_json';
    }
    if (legion_mb_has_col($pdo, 'quest_json')) {
        $selectCols .= ', quest_json';
    }
    if (legion_mb_has_col($pdo, 'pushup_calib_json')) {
        $selectCols .= ', pushup_calib_json';
    }

    $stmt = $pdo->prepare("SELECT $selectCols FROM legion_mb_players WHERE id = ?");
    $stmt->execute(array($playerId));
    $cur = $stmt->fetch(PDO::FETCH_ASSOC);
    if (!$cur) {
        throw new RuntimeException('Игрок не найден');
    }

    $curPushup = isset($cur['lifetime_pushup_reps']) ? (int) $cur['lifetime_pushup_reps'] : 0;
    $curSquat = isset($cur['lifetime_squat_reps']) ? (int) $cur['lifetime_squat_reps'] : 0;
    $curLifetime = (int) $cur['lifetime_reps'];
    if ($curPushup + $curSquat < $curLifetime) {
        $curPushup = max($curPushup, $curLifetime - $curSquat);
    }

    $mergedPushup = max($curPushup, $pushupReps);
    $mergedSquat = max($curSquat, $squatReps);
    $mergedLifetime = max($curLifetime, $lifetime, $mergedPushup + $mergedSquat);

    list($mergedCoins, $mergedCoinsSpent) = legion_mb_merge_economy(
        $coins,
        $coinsSpent,
        isset($cur['coins']) ? (int) $cur['coins'] : 0,
        isset($cur['coins_spent']) ? (int) $cur['coins_spent'] : 0
    );
    list($mergedGems, $mergedGemsSpent) = legion_mb_merge_economy(
        $gems,
        $gemsSpent,
        isset($cur['gems']) ? (int) $cur['gems'] : 0,
        isset($cur['gems_spent']) ? (int) $cur['gems_spent'] : 0
    );

    $mergedStreak = max((int) $cur['streak_days'], $streak);
    $mergedDay = $cur['last_active_day'];
    if ($lastDay !== '' && ($mergedDay === '' || $lastDay >= $mergedDay)) {
        $mergedDay = $lastDay;
        $mergedStreak = max($mergedStreak, $streak);
    }
    $mergedDisplay = $display !== '' ? $display : (string) $cur['display_name'];

    $sets = array(
        'display_name = ?',
        'streak_days = ?',
        'lifetime_reps = ?',
        'last_active_day = ?',
    );
    $params = array($mergedDisplay, $mergedStreak, $mergedLifetime, $mergedDay);
    if (legion_mb_has_col($pdo, 'lifetime_pushup_reps')) {
        $sets[] = 'lifetime_pushup_reps = ?';
        $params[] = $mergedPushup;
    }
    if (legion_mb_has_col($pdo, 'lifetime_squat_reps')) {
        $sets[] = 'lifetime_squat_reps = ?';
        $params[] = $mergedSquat;
    }
    if (legion_mb_has_col($pdo, 'coins')) {
        $sets[] = 'coins = ?';
        $params[] = $mergedCoins;
    }
    if (legion_mb_has_col($pdo, 'gems')) {
        $sets[] = 'gems = ?';
        $params[] = $mergedGems;
    }
    if (legion_mb_has_col($pdo, 'coins_spent')) {
        $sets[] = 'coins_spent = ?';
        $params[] = $mergedCoinsSpent;
    }
    if (legion_mb_has_col($pdo, 'gems_spent')) {
        $sets[] = 'gems_spent = ?';
        $params[] = $mergedGemsSpent;
    }

    // Cosmetics: union owned, prefer client equipped when present.
    if (legion_mb_has_col($pdo, 'cosmetics_json')) {
        $prevCos = legion_mb_decode_json_field(isset($cur['cosmetics_json']) ? $cur['cosmetics_json'] : null);
        $owned = array();
        if (is_array($prevCos) && !empty($prevCos['owned']) && is_array($prevCos['owned'])) {
            foreach ($prevCos['owned'] as $id) {
                if (is_string($id) && $id !== '') {
                    $owned[$id] = true;
                }
            }
        }
        if (!empty($profile['ownedCosmetics']) && is_array($profile['ownedCosmetics'])) {
            foreach ($profile['ownedCosmetics'] as $id) {
                if (is_string($id) && $id !== '') {
                    $owned[$id] = true;
                }
            }
        }
        $equipped = array();
        if (is_array($prevCos) && !empty($prevCos['equipped']) && is_array($prevCos['equipped'])) {
            $equipped = $prevCos['equipped'];
        }
        if (!empty($profile['equipped']) && is_array($profile['equipped'])) {
            $equipped = array_merge($equipped, $profile['equipped']);
        }
        $cosPayload = json_encode(array(
            'owned' => array_keys($owned),
            'equipped' => $equipped,
        ));
        $sets[] = 'cosmetics_json = ?';
        $params[] = $cosPayload;
    }

    if (legion_mb_has_col($pdo, 'quest_json') && !empty($profile['dailyQuest']) && is_array($profile['dailyQuest'])) {
        $prevQ = legion_mb_decode_json_field(isset($cur['quest_json']) ? $cur['quest_json'] : null);
        $q = $profile['dailyQuest'];
        if (is_array($prevQ) && isset($prevQ['day']) && isset($q['day']) && $prevQ['day'] === $q['day']) {
            $q['progress'] = max(
                isset($prevQ['progress']) ? (int) $prevQ['progress'] : 0,
                isset($q['progress']) ? (int) $q['progress'] : 0
            );
            if (!empty($prevQ['claimed']) || !empty($q['claimed'])) {
                $q['claimed'] = true;
            }
            if (!empty($prevQ['streakChestClaimed']) || !empty($q['streakChestClaimed'])) {
                $q['streakChestClaimed'] = true;
            }
        }
        $sets[] = 'quest_json = ?';
        $params[] = json_encode($q);
    }

    // Калибровка отжиманий: клиент присылает объект или null (стереть).
    if (legion_mb_has_col($pdo, 'pushup_calib_json') && array_key_exists('pushupCalibration', $profile)) {
        $incoming = $profile['pushupCalibration'];
        if ($incoming === null) {
            $sets[] = 'pushup_calib_json = NULL';
        } elseif (is_array($incoming)) {
            $prevCal = legion_mb_decode_json_field(
                isset($cur['pushup_calib_json']) ? $cur['pushup_calib_json'] : null
            );
            $useIncoming = true;
            if (is_array($prevCal) && !empty($prevCal['updatedAt']) && !empty($incoming['updatedAt'])) {
                $tPrev = strtotime((string) $prevCal['updatedAt']);
                $tIn = strtotime((string) $incoming['updatedAt']);
                if ($tPrev !== false && $tIn !== false && $tPrev > $tIn) {
                    $useIncoming = false;
                }
            }
            if ($useIncoming) {
                $top = isset($incoming['topAngle']) ? (float) $incoming['topAngle'] : 0;
                $bottom = isset($incoming['bottomAngle']) ? (float) $incoming['bottomAngle'] : 0;
                $range = isset($incoming['range']) ? (float) $incoming['range'] : ($top - $bottom);
                if ($range >= 20 && $top > $bottom) {
                    $sets[] = 'pushup_calib_json = ?';
                    $params[] = json_encode(array(
                        'version' => 1,
                        'updatedAt' => isset($incoming['updatedAt'])
                            ? (string) $incoming['updatedAt']
                            : date('c'),
                        'topAngle' => $top,
                        'bottomAngle' => $bottom,
                        'range' => $range,
                        'downRatio' => isset($incoming['downRatio']) ? (float) $incoming['downRatio'] : 0.28,
                        'upRatio' => isset($incoming['upRatio']) ? (float) $incoming['upRatio'] : 0.74,
                        'sampleReps' => isset($incoming['sampleReps']) ? (int) $incoming['sampleReps'] : 0,
                    ));
                }
            }
        }
    }

    $params[] = $playerId;

    $stmt = $pdo->prepare(
        'UPDATE legion_mb_players SET ' . implode(', ', $sets) . ' WHERE id = ?'
    );
    $stmt->execute($params);

    // Подтянуть суммы из лога попыток (если sync профиля раньше не доходил).
    try {
        $stmt = $pdo->prepare(
            "SELECT
                COALESCE(SUM(CASE WHEN exercise = 'squat' THEN reps ELSE 0 END), 0) AS squat_sum,
                COALESCE(SUM(CASE WHEN exercise <> 'squat' THEN reps ELSE 0 END), 0) AS push_sum
             FROM legion_mb_runs WHERE player_id = ?"
        );
        $stmt->execute(array($playerId));
        $fromRuns = $stmt->fetch(PDO::FETCH_ASSOC);
        if ($fromRuns) {
            $runPush = (int) $fromRuns['push_sum'];
            $runSquat = (int) $fromRuns['squat_sum'];
            $runLife = $runPush + $runSquat;
            if ($runLife > 0) {
                $mergedPushup = max($mergedPushup, $runPush);
                $mergedSquat = max($mergedSquat, $runSquat);
                $mergedLifetime = max($mergedLifetime, $runLife);
                // Only bump lifetime cols from runs; coins stay with economy merge above.
                $sets2 = array('lifetime_reps = ?');
                $params2 = array($mergedLifetime);
                if (legion_mb_has_col($pdo, 'lifetime_pushup_reps')) {
                    $sets2[] = 'lifetime_pushup_reps = ?';
                    $params2[] = $mergedPushup;
                }
                if (legion_mb_has_col($pdo, 'lifetime_squat_reps')) {
                    $sets2[] = 'lifetime_squat_reps = ?';
                    $params2[] = $mergedSquat;
                }
                $params2[] = $playerId;
                $stmt = $pdo->prepare(
                    'UPDATE legion_mb_players SET ' . implode(', ', $sets2) . ' WHERE id = ?'
                );
                $stmt->execute($params2);
            }
        }
    } catch (Exception $e) {
        /* runs table may be empty */
    }

    $levels = isset($progress['levels']) && is_array($progress['levels']) ? $progress['levels'] : array();
    foreach ($levels as $levelId => $clear) {
        if (!is_array($clear)) {
            continue;
        }
        $reps = isset($clear['totalReps']) ? max(0, (int) $clear['totalReps']) : 0;
        $exerciseHint = isset($clear['exercise']) ? (string) $clear['exercise'] : 'pushup';
        list($levelId, $exercise) = legion_mb_parse_level_key($levelId, $exerciseHint);
        $levelId = preg_replace('/[^a-z0-9_\-]/i', '', (string) $levelId);
        if ($levelId === '') {
            continue;
        }
        $clearedAt = isset($clear['clearedAt']) ? strtotime((string) $clear['clearedAt']) : false;
        $clearedSql = $clearedAt ? date('Y-m-d H:i:s', $clearedAt) : date('Y-m-d H:i:s');

        $stmt = $pdo->prepare(
            'SELECT total_reps FROM legion_mb_level_clears WHERE player_id = ? AND level_id = ? AND exercise = ?'
        );
        $stmt->execute(array($playerId, $levelId, $exercise));
        $prev = $stmt->fetch(PDO::FETCH_ASSOC);
        if ($prev) {
            if ($reps > (int) $prev['total_reps']) {
                $stmt = $pdo->prepare(
                    'UPDATE legion_mb_level_clears
                     SET total_reps = ?, cleared_at = ?
                     WHERE player_id = ? AND level_id = ? AND exercise = ?'
                );
                $stmt->execute(array($reps, $clearedSql, $playerId, $levelId, $exercise));
            }
        } else {
            $stmt = $pdo->prepare(
                'INSERT INTO legion_mb_level_clears (player_id, level_id, total_reps, exercise, cleared_at)
                 VALUES (?, ?, ?, ?, ?)'
            );
            $stmt->execute(array($playerId, $levelId, $reps, $exercise, $clearedSql));
        }
    }

    $challenges = isset($progress['challenges']) && is_array($progress['challenges'])
        ? $progress['challenges']
        : array();
    foreach ($challenges as $challengeId => $best) {
        if (!is_array($best)) {
            continue;
        }
        $challengeId = preg_replace('/[^a-z0-9_\-]/i', '', (string) $challengeId);
        if ($challengeId === '') {
            continue;
        }
        $timeMs = isset($best['timeMs']) ? max(0, (int) $best['timeMs']) : 0;
        $targetReps = isset($best['targetReps']) ? max(0, (int) $best['targetReps']) : 0;
        $bestReps = array_key_exists('bestReps', $best) && $best['bestReps'] !== null
            ? max(0, (int) $best['bestReps'])
            : null;
        $exercise = isset($best['exercise']) ? substr((string) $best['exercise'], 0, 32) : 'pushup';
        $clearedAt = isset($best['clearedAt']) ? strtotime((string) $best['clearedAt']) : false;
        $clearedSql = $clearedAt ? date('Y-m-d H:i:s', $clearedAt) : date('Y-m-d H:i:s');

        $stmt = $pdo->prepare(
            'SELECT time_ms, best_reps FROM legion_mb_challenge_bests WHERE player_id = ? AND challenge_id = ?'
        );
        $stmt->execute(array($playerId, $challengeId));
        $prev = $stmt->fetch(PDO::FETCH_ASSOC);
        if ($prev) {
            $better = false;
            if ($bestReps !== null) {
                $prevBest = isset($prev['best_reps']) ? (int) $prev['best_reps'] : 0;
                $better = $bestReps > $prevBest;
            } else {
                $better = $timeMs > 0 && ($prev['time_ms'] == 0 || $timeMs < (int) $prev['time_ms']);
            }
            if ($better) {
                $stmt = $pdo->prepare(
                    'UPDATE legion_mb_challenge_bests
                     SET time_ms = ?, target_reps = ?, best_reps = ?, exercise = ?, cleared_at = ?
                     WHERE player_id = ? AND challenge_id = ?'
                );
                $stmt->execute(array(
                    $timeMs, $targetReps, $bestReps, $exercise, $clearedSql, $playerId, $challengeId
                ));
            }
        } else {
            $stmt = $pdo->prepare(
                'INSERT INTO legion_mb_challenge_bests
                 (player_id, challenge_id, time_ms, target_reps, best_reps, exercise, cleared_at)
                 VALUES (?, ?, ?, ?, ?, ?, ?)'
            );
            $stmt->execute(array(
                $playerId, $challengeId, $timeMs, $targetReps, $bestReps, $exercise, $clearedSql
            ));
        }
    }

    legion_mb_refresh_aggregates($pdo, $playerId);
}

function legion_mb_fetch_player(PDO $pdo, $playerId) {
    $select = 'id, nickname, display_name, streak_days, lifetime_reps, last_active_day,
                banners_cleared, challenges_cleared';
    if (legion_mb_has_col($pdo, 'lifetime_pushup_reps')) {
        $select .= ', lifetime_pushup_reps';
    }
    if (legion_mb_has_col($pdo, 'lifetime_squat_reps')) {
        $select .= ', lifetime_squat_reps';
    }
    if (legion_mb_has_col($pdo, 'coins')) {
        $select .= ', coins';
    }
    if (legion_mb_has_col($pdo, 'gems')) {
        $select .= ', gems';
    }
    if (legion_mb_has_col($pdo, 'coins_spent')) {
        $select .= ', coins_spent';
    }
    if (legion_mb_has_col($pdo, 'gems_spent')) {
        $select .= ', gems_spent';
    }
    if (legion_mb_has_col($pdo, 'cosmetics_json')) {
        $select .= ', cosmetics_json';
    }
    if (legion_mb_has_col($pdo, 'quest_json')) {
        $select .= ', quest_json';
    }
    if (legion_mb_has_col($pdo, 'pushup_calib_json')) {
        $select .= ', pushup_calib_json';
    }
    $stmt = $pdo->prepare("SELECT $select FROM legion_mb_players WHERE id = ? LIMIT 1");
    $stmt->execute(array($playerId));
    $row = $stmt->fetch(PDO::FETCH_ASSOC);
    return $row ? legion_mb_player_public_row($row) : null;
}

/** Preflight для Capacitor APK (WebView → абсолютный URL API). */
if (isset($_SERVER['REQUEST_METHOD']) && $_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(204);
    legion_mb_cors_headers();
    exit;
}
