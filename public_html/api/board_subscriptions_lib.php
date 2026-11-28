<?php
/**
 * Локальные абонементы борта (Kasatkin): хранение, импорт, списание при export тренера.
 */

require_once __DIR__ . '/pilot_db_lib.php';
require_once __DIR__ . '/ranks_lib.php';

function legion_board_subs_pdo() {
    if (!legion_pilot_db_enabled()) {
        throw new RuntimeException('База данных недоступна');
    }
    $pdo = legion_pilot_db_pdo();
    if (!$pdo) {
        throw new RuntimeException('База данных недоступна');
    }
    legion_board_subs_ensure_schema($pdo);
    return $pdo;
}

function legion_board_subs_ensure_schema(PDO $pdo) {
    static $done = false;
    if ($done) {
        return;
    }
    $driver = $pdo->getAttribute(PDO::ATTR_DRIVER_NAME);
    if ($driver === 'mysql') {
        $pdo->exec("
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
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
        ");
        try {
            $pdo->exec('ALTER TABLE board_subscriptions ADD COLUMN last_bump_date DATE NULL DEFAULT NULL');
        } catch (Exception $e) {
            // already exists
        }
    } else {
        $pdo->exec("
            CREATE TABLE IF NOT EXISTS board_subscriptions (
                coach_slug TEXT NOT NULL,
                athlete_id INTEGER NOT NULL,
                used INTEGER NOT NULL DEFAULT 0,
                total INTEGER NOT NULL DEFAULT 0,
                amount TEXT NOT NULL DEFAULT '',
                has_debt INTEGER NOT NULL DEFAULT 0,
                last_mark TEXT NOT NULL DEFAULT '',
                last_bump_date TEXT NULL DEFAULT NULL,
                updated_at TEXT NOT NULL,
                PRIMARY KEY (coach_slug, athlete_id)
            )
        ");
        try {
            $pdo->exec('ALTER TABLE board_subscriptions ADD COLUMN last_bump_date TEXT NULL DEFAULT NULL');
        } catch (Exception $e) {
            // already exists
        }
    }
    $done = true;
}

function legion_board_subs_now() {
    return date('Y-m-d H:i:s');
}

function legion_board_is_debt_mark($mark) {
    $s = function_exists('mb_strtoupper')
        ? mb_strtoupper(trim((string) $mark), 'UTF-8')
        : strtoupper(trim((string) $mark));
    return $s === 'Д' || $s === 'D' || $s === 'ДОЛГ';
}

function legion_board_parse_sub_mark($mark) {
    $s = trim((string) $mark);
    if (!preg_match('/^(\d+)\s*\/\s*(\d+)(?:\s+(\d+))?/u', $s, $m)) {
        return null;
    }
    return array(
        'n' => (int) $m[1],
        'm' => (int) $m[2],
        'amount' => isset($m[3]) ? (string) $m[3] : '',
    );
}

/**
 * Формат отметки: сумма только на 1/M (день оплаты). Дальше только N/M.
 */
function legion_board_format_sub_mark($n, $m, $amount = '') {
    $n = (int) $n;
    $m = (int) $m;
    $out = $n . '/' . $m;
    $amount = trim((string) $amount);
    if ($amount !== '' && $n === 1) {
        $out .= ' ' . $amount;
    }
    return $out;
}

/** Нормализовать mark перед записью (убрать 4600 с 2/8…). */
function legion_board_normalize_stored_sub_mark($mark) {
    $mark = trim((string) $mark);
    if ($mark === '' || legion_board_is_debt_mark($mark)) {
        return $mark;
    }
    $sub = legion_board_parse_sub_mark($mark);
    if (!$sub) {
        return $mark;
    }
    return legion_board_format_sub_mark($sub['n'], $sub['m'], $sub['amount']);
}

function legion_board_subs_label_from_row($row) {
    if (!$row || !is_array($row)) {
        return null;
    }
    if (!empty($row['has_debt']) || !empty($row['hasDebt'])) {
        return 'D';
    }
    $used = isset($row['used']) ? (int) $row['used'] : 0;
    $total = isset($row['total']) ? (int) $row['total'] : 0;
    if ($total > 0) {
        return $used . '/' . $total;
    }
    return null;
}

function legion_board_subs_public_payload($row) {
    if (!$row || !is_array($row)) {
        return array(
            'used' => 0,
            'total' => 0,
            'amount' => '',
            'hasDebt' => false,
            'lastMark' => '',
            'label' => null,
        );
    }
    $payload = array(
        'used' => (int) $row['used'],
        'total' => (int) $row['total'],
        'amount' => (string) $row['amount'],
        'hasDebt' => !empty($row['has_debt']),
        'lastMark' => (string) $row['last_mark'],
        'label' => null,
    );
    $payload['label'] = legion_board_subs_label_from_row(array(
        'used' => $payload['used'],
        'total' => $payload['total'],
        'has_debt' => $payload['hasDebt'] ? 1 : 0,
    ));
    return $payload;
}

function legion_board_subs_today() {
    if (function_exists('legion_board_today')) {
        return legion_board_today();
    }
    return date('Y-m-d');
}

function legion_board_subs_get(PDO $pdo, $coachSlug, $athleteId) {
    $stmt = $pdo->prepare('
        SELECT used, total, amount, has_debt, last_mark, last_bump_date, updated_at
        FROM board_subscriptions
        WHERE coach_slug = ? AND athlete_id = ?
        LIMIT 1
    ');
    $stmt->execute(array($coachSlug, (int) $athleteId));
    $row = $stmt->fetch();
    return $row ?: null;
}

function legion_board_subs_map_by_athlete(PDO $pdo, $coachSlug) {
    $stmt = $pdo->prepare('
        SELECT athlete_id, used, total, amount, has_debt, last_mark, last_bump_date, updated_at
        FROM board_subscriptions
        WHERE coach_slug = ?
    ');
    $stmt->execute(array($coachSlug));
    $out = array();
    while ($row = $stmt->fetch()) {
        $out[(int) $row['athlete_id']] = $row;
    }
    return $out;
}

function legion_board_subs_upsert(PDO $pdo, $coachSlug, $athleteId, $used, $total, $amount, $hasDebt, $lastMark, $lastBumpDate = null) {
    $now = legion_board_subs_now();
    $prev = legion_board_subs_get($pdo, $coachSlug, $athleteId);
    if ($lastBumpDate === null && $prev && !empty($prev['last_bump_date'])) {
        $lastBumpDate = (string) $prev['last_bump_date'];
    }
    $driver = $pdo->getAttribute(PDO::ATTR_DRIVER_NAME);
    if ($driver === 'mysql') {
        $stmt = $pdo->prepare('
            INSERT INTO board_subscriptions
                (coach_slug, athlete_id, used, total, amount, has_debt, last_mark, last_bump_date, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON DUPLICATE KEY UPDATE
                used = VALUES(used),
                total = VALUES(total),
                amount = VALUES(amount),
                has_debt = VALUES(has_debt),
                last_mark = VALUES(last_mark),
                last_bump_date = VALUES(last_bump_date),
                updated_at = VALUES(updated_at)
        ');
        $stmt->execute(array(
            $coachSlug,
            (int) $athleteId,
            (int) $used,
            (int) $total,
            (string) $amount,
            $hasDebt ? 1 : 0,
            (string) $lastMark,
            $lastBumpDate,
            $now,
        ));
    } else {
        $stmt = $pdo->prepare('
            INSERT OR REPLACE INTO board_subscriptions
                (coach_slug, athlete_id, used, total, amount, has_debt, last_mark, last_bump_date, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        ');
        $stmt->execute(array(
            $coachSlug,
            (int) $athleteId,
            (int) $used,
            (int) $total,
            (string) $amount,
            $hasDebt ? 1 : 0,
            (string) $lastMark,
            $lastBumpDate,
            $now,
        ));
    }
}

/**
 * Применить mark к локальному абонементу (итоговое значение из export тренера).
 */
function legion_board_subs_apply_mark(PDO $pdo, $coachSlug, $athleteId, $mark, $bumpDate = null) {
    $mark = legion_board_normalize_stored_sub_mark($mark);
    if ($mark === '') {
        return false;
    }
    if (legion_board_is_debt_mark($mark)) {
        $prev = legion_board_subs_get($pdo, $coachSlug, $athleteId);
        $used = $prev ? (int) $prev['used'] : 0;
        $total = $prev ? (int) $prev['total'] : 0;
        $amount = $prev ? (string) $prev['amount'] : '';
        legion_board_subs_upsert($pdo, $coachSlug, $athleteId, $used, $total, $amount, true, 'Д', $bumpDate);
        return true;
    }
    $sub = legion_board_parse_sub_mark($mark);
    if ($sub) {
        $amount = $sub['amount'];
        // Сохраняем сумму оплаты с цикла (с 1/M), даже если в mark её уже нет
        if ($amount === '') {
            $prev = legion_board_subs_get($pdo, $coachSlug, $athleteId);
            if ($prev && (string) $prev['amount'] !== '') {
                $amount = (string) $prev['amount'];
            }
        }
        $stored = legion_board_format_sub_mark($sub['n'], $sub['m'], $amount);
        legion_board_subs_upsert(
            $pdo,
            $coachSlug,
            $athleteId,
            $sub['n'],
            $sub['m'],
            $amount,
            false,
            $stored,
            $bumpDate
        );
        return true;
    }
    // Разовые суммы и пр. — не меняем цикл абонемента, только last_mark
    $prev = legion_board_subs_get($pdo, $coachSlug, $athleteId);
    $used = $prev ? (int) $prev['used'] : 0;
    $total = $prev ? (int) $prev['total'] : 0;
    $amount = $prev ? (string) $prev['amount'] : '';
    legion_board_subs_upsert($pdo, $coachSlug, $athleteId, $used, $total, $amount, false, $mark, $bumpDate);
    return true;
}

/**
 * +1 занятие при первой отметке ребёнка за день (2/8 → 3/8).
 * Семейный АБ — общий пул, каждому следующее число по очереди.
 */
function legion_board_subscriptions_bump_on_checkin($coachSlug, $athleteId, $name = '') {
    $coachSlug = legion_board_assert_trial_coach($coachSlug);
    $athleteId = (int) $athleteId;
    $pdo = legion_board_subs_pdo();
    $today = legion_board_subs_today();

    if ($athleteId <= 0 && $name !== '') {
        $match = legion_board_subs_match_athlete($pdo, $coachSlug, $name);
        if (!empty($match['athlete'])) {
            $athleteId = (int) $match['athlete']['id'];
            $name = $match['athlete']['name'];
        }
    }
    if ($athleteId <= 0) {
        return array('ok' => false, 'reason' => 'no_athlete');
    }

    $prev = legion_board_subs_get($pdo, $coachSlug, $athleteId);
    if ($prev && !empty($prev['last_bump_date']) && (string) $prev['last_bump_date'] === $today) {
        return array(
            'ok' => true,
            'skipped' => true,
            'reason' => 'already_bumped_today',
            'mark' => legion_board_format_sub_mark((int) $prev['used'], (int) $prev['total'], (string) $prev['amount']),
            'used' => (int) $prev['used'],
            'total' => (int) $prev['total'],
        );
    }

    if ($name === '') {
        $ath = legion_pilot_db_find_athlete_by_id($pdo, $coachSlug, $athleteId);
        if ($ath && !empty($ath['name'])) {
            $name = (string) $ath['name'];
        }
    }

    $map = legion_board_subs_map_by_athlete($pdo, $coachSlug);
    $familyMap = legion_board_subs_family_index_map($coachSlug);
    $nameNorm = legion_normalize_person_name($name);
    $fi = ($nameNorm !== '' && isset($familyMap[$nameNorm])) ? $familyMap[$nameNorm] : null;

    $used = 0;
    $total = 0;
    $amount = '';
    $hasDebt = false;

    if ($fi !== null) {
        $memberIds = array($athleteId);
        foreach ($familyMap as $n => $idx) {
            if ((int) $idx !== (int) $fi) {
                continue;
            }
            $m = legion_board_subs_match_athlete($pdo, $coachSlug, $n);
            if (!empty($m['athlete'])) {
                $memberIds[] = (int) $m['athlete']['id'];
            }
        }
        $pool = legion_board_subs_family_pool($memberIds, $map);
        if ($pool) {
            $used = (int) $pool['used'];
            $total = (int) $pool['total'];
            $amount = (string) $pool['amount'];
            $hasDebt = !empty($pool['has_debt']);
        }
    } elseif ($prev) {
        $used = (int) $prev['used'];
        $total = (int) $prev['total'];
        $amount = (string) $prev['amount'];
        $hasDebt = !empty($prev['has_debt']);
    }

    if ($hasDebt && $total <= 0) {
        return array('ok' => false, 'reason' => 'debt');
    }
    if ($total <= 0) {
        return array('ok' => false, 'reason' => 'no_subscription');
    }
    if ($used >= $total) {
        return array('ok' => false, 'reason' => 'exhausted', 'used' => $used, 'total' => $total);
    }

    $next = $used + 1;
    $mark = legion_board_format_sub_mark($next, $total, $amount);
    legion_board_subs_upsert($pdo, $coachSlug, $athleteId, $next, $total, $amount, false, $mark, $today);

    return array(
        'ok' => true,
        'skipped' => false,
        'mark' => $mark,
        'used' => $next,
        'total' => $total,
        'family' => $fi !== null,
    );
}

function legion_board_subs_surname($name) {
    $norm = legion_normalize_person_name($name);
    if ($norm === '') {
        return '';
    }
    $parts = preg_split('/\s+/u', $norm);
    return isset($parts[0]) ? (string) $parts[0] : '';
}

/**
 * Найти активного спортсмена: полное ФИО, иначе уникальная фамилия в группе.
 * @return array{athlete:?array,status:string}
 */
function legion_board_subs_match_athlete(PDO $pdo, $coachSlug, $name) {
    $name = legion_normalize_person_name($name);
    if ($name === '') {
        return array('athlete' => null, 'status' => 'empty');
    }
    $hit = legion_pilot_db_find_athlete_by_name($pdo, $coachSlug, $name);
    if ($hit && empty($hit['archived_at'])) {
        return array('athlete' => $hit, 'status' => 'matched');
    }

    // case-insensitive full name
    $needle = function_exists('mb_strtolower')
        ? mb_strtolower($name, 'UTF-8')
        : strtolower($name);
    $stmt = $pdo->prepare('
        SELECT id, name, photo, birthdate, archived_at
        FROM pilot_athletes
        WHERE coach_slug = ? AND archived_at IS NULL
    ');
    $stmt->execute(array($coachSlug));
    $bySurname = array();
    while ($row = $stmt->fetch()) {
        $candName = legion_normalize_person_name($row['name']);
        $candLower = function_exists('mb_strtolower')
            ? mb_strtolower($candName, 'UTF-8')
            : strtolower($candName);
        if ($candLower === $needle) {
            return array(
                'athlete' => array(
                    'id' => (int) $row['id'],
                    'name' => (string) $row['name'],
                    'photo' => (string) $row['photo'],
                    'birthdate' => !empty($row['birthdate']) ? (string) $row['birthdate'] : null,
                    'archived_at' => null,
                ),
                'status' => 'matched',
            );
        }
        $sur = legion_board_subs_surname($candName);
        $surLower = function_exists('mb_strtolower')
            ? mb_strtolower($sur, 'UTF-8')
            : strtolower($sur);
        if ($surLower === '') {
            continue;
        }
        if (!isset($bySurname[$surLower])) {
            $bySurname[$surLower] = array();
        }
        $bySurname[$surLower][] = $row;
    }

    $wantSur = legion_board_subs_surname($name);
    $wantSurLower = function_exists('mb_strtolower')
        ? mb_strtolower($wantSur, 'UTF-8')
        : strtolower($wantSur);
    if ($wantSurLower !== '' && isset($bySurname[$wantSurLower])) {
        $list = $bySurname[$wantSurLower];
        if (count($list) === 1) {
            $row = $list[0];
            return array(
                'athlete' => array(
                    'id' => (int) $row['id'],
                    'name' => (string) $row['name'],
                    'photo' => (string) $row['photo'],
                    'birthdate' => !empty($row['birthdate']) ? (string) $row['birthdate'] : null,
                    'archived_at' => null,
                ),
                'status' => 'matched_surname',
            );
        }
        if (count($list) > 1) {
            return array('athlete' => null, 'status' => 'ambiguous');
        }
    }

    return array('athlete' => null, 'status' => 'unmatched');
}

/**
 * @param array $rows [{name, mark}, ...]
 */
function legion_board_subscriptions_apply_marks($coachSlug, array $rows, $bumpDate = null) {
    $coachSlug = legion_board_assert_trial_coach($coachSlug);
    $pdo = legion_board_subs_pdo();
    if ($bumpDate === null) {
        $bumpDate = legion_board_subs_today();
    }
    $applied = 0;
    $skipped = 0;
    foreach ($rows as $row) {
        if (!is_array($row)) {
            $skipped++;
            continue;
        }
        $name = isset($row['name']) ? $row['name'] : '';
        $mark = isset($row['mark']) ? trim((string) $row['mark']) : '';
        if ($mark === '') {
            $skipped++;
            continue;
        }
        $match = legion_board_subs_match_athlete($pdo, $coachSlug, $name);
        if (empty($match['athlete'])) {
            $skipped++;
            continue;
        }
        if (legion_board_subs_apply_mark($pdo, $coachSlug, (int) $match['athlete']['id'], $mark, $bumpDate)) {
            $applied++;
        } else {
            $skipped++;
        }
    }
    return array('applied' => $applied, 'skipped' => $skipped);
}

/**
 * Разобрать текст таблицы: строки «ФИО \t mark» или «ФИО;mark» или «ФИО mark».
 */
function legion_board_subs_parse_import_text($text) {
    $text = str_replace("\r\n", "\n", (string) $text);
    $text = str_replace("\r", "\n", $text);
    $lines = explode("\n", $text);
    $rows = array();
    foreach ($lines as $line) {
        $line = trim($line);
        if ($line === '' || strpos($line, '#') === 0) {
            continue;
        }
        $name = '';
        $mark = '';
        if (strpos($line, "\t") !== false) {
            $parts = explode("\t", $line, 2);
            $name = trim($parts[0]);
            $mark = isset($parts[1]) ? trim($parts[1]) : '';
        } elseif (strpos($line, ';') !== false) {
            $parts = explode(';', $line, 2);
            $name = trim($parts[0]);
            $mark = isset($parts[1]) ? trim($parts[1]) : '';
        } elseif (strpos($line, ',') !== false) {
            $parts = explode(',', $line, 2);
            $name = trim($parts[0]);
            $mark = isset($parts[1]) ? trim($parts[1]) : '';
        } else {
            // «Иванов Иван 2/8 4600» или «Иванов Иван Д»
            if (preg_match('/^(.+?)\s+(\d+\s*\/\s*\d+(?:\s+\d+)?|Д|D|ДОЛГ|\d{3,5})\s*$/ui', $line, $m)) {
                $name = trim($m[1]);
                $mark = trim($m[2]);
            } else {
                $name = $line;
                $mark = '';
            }
        }
        if ($name === '') {
            continue;
        }
        $rows[] = array('name' => $name, 'mark' => $mark);
    }
    return $rows;
}

function legion_board_subscriptions_import($coachSlug, $rowsOrText) {
    $coachSlug = legion_board_assert_trial_coach($coachSlug);
    $pdo = legion_board_subs_pdo();
    if (is_string($rowsOrText)) {
        $rows = legion_board_subs_parse_import_text($rowsOrText);
    } elseif (is_array($rowsOrText)) {
        $rows = $rowsOrText;
    } else {
        $rows = array();
    }

    $matched = array();
    $unmatched = array();
    $ambiguous = array();
    $imported = 0;

    foreach ($rows as $row) {
        if (!is_array($row)) {
            continue;
        }
        $name = isset($row['name']) ? (string) $row['name'] : '';
        $mark = isset($row['mark']) ? trim((string) $row['mark']) : '';
        $match = legion_board_subs_match_athlete($pdo, $coachSlug, $name);
        if ($match['status'] === 'ambiguous') {
            $ambiguous[] = array('name' => $name, 'mark' => $mark);
            continue;
        }
        if (empty($match['athlete'])) {
            $unmatched[] = array('name' => $name, 'mark' => $mark);
            continue;
        }
        $athlete = $match['athlete'];
        if ($mark !== '') {
            legion_board_subs_apply_mark($pdo, $coachSlug, (int) $athlete['id'], $mark);
            $imported++;
        }
        $matched[] = array(
            'name' => $name,
            'athleteName' => $athlete['name'],
            'athleteId' => (int) $athlete['id'],
            'mark' => $mark,
            'match' => $match['status'],
        );
    }

    return array(
        'ok' => true,
        'imported' => $imported,
        'matched' => $matched,
        'unmatched' => $unmatched,
        'ambiguous' => $ambiguous,
        'totalRows' => count($rows),
    );
}

/**
 * Разовый импорт lastMark/hasOpenDebt из Sheets.
 * Сначала action=snapshot; если на Apps Script его ещё нет — fallback через preview по всей группе.
 */
function legion_board_subscriptions_import_from_sheets($coachSlug) {
    $coachSlug = legion_board_assert_trial_coach($coachSlug);
    if (legion_board_sheets_webhook_url() === '') {
        throw new RuntimeException('Webhook Google Sheets не настроен (api/board_sheets.php)');
    }

    // Сначала быстрый subs_status (пакетное чтение), затем snapshot, затем preview
    $resp = legion_board_sheets_request(array(
        'action' => 'subs_status',
        'limitDays' => 45,
    ), 90);

    $msg = !empty($resp['message']) ? (string) $resp['message'] : '';
    $unsupported = empty($resp['ok']) && (
        stripos($msg, 'Неизвестное действие') !== false
        || stripos($msg, 'subs_status') !== false
    );
    $timedOut = empty($resp['ok']) && (
        stripos($msg, 'timed out') !== false
        || stripos($msg, 'timeout') !== false
    );

    $athletes = array();
    $source = 'sheets_subs_status';
    if (!$unsupported && !$timedOut && !empty($resp['ok']) && is_array($resp['data'])) {
        $athletes = legion_board_subs_extract_athletes_from_sheets_data($resp['data']);
    }

    if (!$athletes && ($unsupported || $timedOut || empty($resp['ok']))) {
        $resp2 = legion_board_sheets_request(array(
            'action' => 'snapshot',
            'limitDays' => 40,
        ), 120);
        $msg2 = !empty($resp2['message']) ? (string) $resp2['message'] : '';
        $snapUnsupported = empty($resp2['ok']) && (
            stripos($msg2, 'Неизвестное действие') !== false
            || stripos($msg2, 'snapshot') !== false
        );
        if (!$snapUnsupported && !empty($resp2['ok']) && is_array($resp2['data'])) {
            $athletes = legion_board_subs_extract_athletes_from_sheets_data($resp2['data']);
            $source = 'sheets_snapshot';
        } elseif (!$snapUnsupported && empty($resp2['ok'])) {
            // обе быстрые попытки не вышли — ещё preview; иначе отдаём понятную ошибку
            if (stripos($msg2, 'timed out') !== false || stripos($msg, 'timed out') !== false) {
                // ниже fallback preview
            } elseif ($msg2 !== '') {
                throw new RuntimeException($msg2);
            }
        }
    }

    if ($athletes) {
        $rows = legion_board_subs_rows_from_snapshot_athletes($athletes);
        $result = legion_board_subscriptions_import($coachSlug, $rows);
        $result['source'] = $source;
        $result['snapshotAthletes'] = count($athletes);
        return $result;
    }

    // Старый/медленный Apps Script — preview по группе
    try {
        $fallback = legion_board_subscriptions_import_from_sheets_preview($coachSlug);
    } catch (Exception $e) {
        $hint = 'Обновите Apps Script из api/board_sheets_appscript.gs.example '
            . '(нужны actions subs_status/snapshot с пакетным чтением) и сделайте новое развёртывание веб-приложения. '
            . 'Либо вставьте таблицу вручную в поле ниже.';
        $prev = $msg !== '' ? $msg : $e->getMessage();
        throw new RuntimeException($prev . ' — ' . $hint);
    }
    $fallback['warning'] = 'Импорт через preview (медленный/урезанный путь). '
        . 'Обновите Code.gs из api/board_sheets_appscript.gs.example и сделайте новое развёртывание — будет быстрый subs_status.';
    return $fallback;
}

function legion_board_subs_extract_athletes_from_sheets_data($data) {
    if (!is_array($data)) {
        return array();
    }
    if (isset($data['athletes']) && is_array($data['athletes'])) {
        return $data['athletes'];
    }
    if (isset($data['data']['athletes']) && is_array($data['data']['athletes'])) {
        return $data['data']['athletes'];
    }
    return array();
}

function legion_board_subs_rows_from_snapshot_athletes(array $athletes) {
    $rows = array();
    foreach ($athletes as $row) {
        if (!is_array($row)) {
            continue;
        }
        $name = isset($row['name']) ? (string) $row['name'] : '';
        if ($name === '') {
            continue;
        }
        $mark = '';
        if (!empty($row['hasOpenDebt'])) {
            $mark = 'Д';
        } elseif (!empty($row['lastMark'])) {
            $mark = trim((string) $row['lastMark']);
        } elseif (!empty($row['lastPaymentMark'])) {
            $mark = trim((string) $row['lastPaymentMark']);
        }
        if ($mark === '') {
            continue;
        }
        $rows[] = array('name' => $name, 'mark' => $mark);
    }
    return $rows;
}

/**
 * Fallback: preview по всем активным детям группы → currentMark / Д.
 */
function legion_board_subscriptions_import_from_sheets_preview($coachSlug) {
    $coachSlug = legion_board_assert_trial_coach($coachSlug);
    $dataset = legion_pilot_dataset_for_api($coachSlug, array(
        'includeArchivedList' => false,
        'includeHistory' => false,
        'includeAchievements' => false,
        'recomputeAchievements' => false,
    ));
    $athletes = isset($dataset['athletes']) && is_array($dataset['athletes']) ? $dataset['athletes'] : array();
    $people = array();
    foreach ($athletes as $row) {
        if (!is_array($row) || empty($row['name'])) {
            continue;
        }
        $people[] = array('name' => (string) $row['name']);
    }
    if (!$people) {
        throw new RuntimeException('В группе нет детей для импорта абонементов');
    }

    $families = legion_board_families_load($coachSlug);
    $resp = legion_board_sheets_request(array(
        'action' => 'preview',
        'coach' => $coachSlug,
        'date' => legion_board_today(),
        'timezone' => LEGION_BOARD_TZ,
        'athletes' => $people,
        'families' => $families['families'],
        'count' => count($people),
    ), 90);
    if (empty($resp['ok'])) {
        $msg = !empty($resp['message']) ? (string) $resp['message'] : 'Ошибка preview';
        throw new RuntimeException($msg);
    }

    $data = is_array($resp['data']) ? $resp['data'] : array();
    $results = array();
    if (isset($data['results']) && is_array($data['results'])) {
        $results = $data['results'];
    } elseif (isset($data['data']['results']) && is_array($data['data']['results'])) {
        $results = $data['data']['results'];
    }

    $rows = array();
    foreach ($results as $row) {
        if (!is_array($row)) {
            continue;
        }
        $name = isset($row['name']) ? (string) $row['name'] : '';
        if ($name === '') {
            continue;
        }
        $status = isset($row['status']) ? (string) $row['status'] : '';
        if ($status === 'not_found') {
            continue;
        }
        $current = isset($row['currentMark']) ? trim((string) $row['currentMark']) : '';
        $message = isset($row['message']) ? (string) $row['message'] : '';
        $mark = $current;
        if ($mark === '' && (
            legion_board_is_debt_mark($message)
            || stripos($message, 'долг') !== false
        )) {
            $mark = 'Д';
        }
        // Если абонемент активен, currentMark = N/M (до списания) — это то, что нужно на сервере
        if ($mark === '' && !empty($row['proposedMark'])) {
            $proposed = legion_board_parse_sub_mark($row['proposedMark']);
            if ($proposed && $proposed['n'] > 1) {
                $mark = legion_board_format_sub_mark(
                    $proposed['n'] - 1,
                    $proposed['m'],
                    $proposed['amount']
                );
            }
        }
        if ($mark === '') {
            continue;
        }
        $rows[] = array('name' => $name, 'mark' => $mark);
    }

    $result = legion_board_subscriptions_import($coachSlug, $rows);
    $result['source'] = 'sheets_preview_fallback';
    $result['snapshotAthletes'] = count($people);
    $result['previewResults'] = count($results);
    return $result;
}

/**
 * Карта нормализованное ФИО → индекс семейной связки.
 */
function legion_board_subs_family_index_map($coachSlug) {
    $families = legion_board_families_load($coachSlug);
    $map = array();
    foreach ($families['families'] as $fi => $group) {
        if (!is_array($group)) {
            continue;
        }
        foreach ($group as $name) {
            $key = legion_normalize_person_name($name);
            if ($key !== '') {
                $map[$key] = (int) $fi;
            }
        }
    }
    return $map;
}

/**
 * Общий пул семейного абонемента: max(used) среди членов с total>0.
 */
function legion_board_subs_family_pool(array $memberIds, array $subsById) {
    $best = null;
    foreach ($memberIds as $id) {
        $id = (int) $id;
        if ($id <= 0 || !isset($subsById[$id])) {
            continue;
        }
        $row = $subsById[$id];
        if (!empty($row['has_debt'])) {
            if ($best === null) {
                $best = array(
                    'used' => (int) $row['used'],
                    'total' => (int) $row['total'],
                    'amount' => (string) $row['amount'],
                    'has_debt' => true,
                );
            } else {
                $best['has_debt'] = true;
            }
            continue;
        }
        $used = (int) $row['used'];
        $total = (int) $row['total'];
        if ($total <= 0) {
            continue;
        }
        if ($best === null
            || $total > (int) $best['total']
            || ($total === (int) $best['total'] && $used > (int) $best['used'])
        ) {
            $best = array(
                'used' => $used,
                'total' => $total,
                'amount' => (string) $row['amount'],
                'has_debt' => !empty($best['has_debt']),
            );
        }
    }
    return $best;
}

/**
 * Preview заноса из локальных подписок.
 * +1 к последнему N/M без суммы; семейные АБ — по очереди каждому присутствующему.
 */
function legion_board_subscriptions_preview($coachSlug, array $people) {
    $coachSlug = legion_board_assert_trial_coach($coachSlug);
    $pdo = legion_board_subs_pdo();
    $map = legion_board_subs_map_by_athlete($pdo, $coachSlug);
    $hasAnyLocal = count($map) > 0;
    $familyMap = legion_board_subs_family_index_map($coachSlug);

    // nameNorm → athleteId / family
    $resolved = array();
    $familyMembers = array(); // fi => [athleteId, ...]
    foreach ($people as $person) {
        if (!is_array($person) || empty($person['name'])) {
            continue;
        }
        $name = (string) $person['name'];
        $nameNorm = legion_normalize_person_name($name);
        $athleteId = isset($person['id']) ? (int) $person['id'] : 0;
        if ($athleteId <= 0) {
            $match = legion_board_subs_match_athlete($pdo, $coachSlug, $name);
            if (!empty($match['athlete'])) {
                $athleteId = (int) $match['athlete']['id'];
            }
        }
        $fi = isset($familyMap[$nameNorm]) ? $familyMap[$nameNorm] : null;
        $resolved[] = array(
            'name' => $name,
            'nameNorm' => $nameNorm,
            'athleteId' => $athleteId,
            'familyIndex' => $fi,
        );
        if ($fi !== null && $athleteId > 0) {
            if (!isset($familyMembers[$fi])) {
                $familyMembers[$fi] = array();
            }
            $familyMembers[$fi][] = $athleteId;
        }
    }

    // Для семей: все id связки (не только присутствующие сегодня) — чтобы знать пул
    foreach ($familyMap as $n => $fi) {
        $match = legion_board_subs_match_athlete($pdo, $coachSlug, $n);
        if (!empty($match['athlete'])) {
            $aid = (int) $match['athlete']['id'];
            if (!isset($familyMembers[$fi])) {
                $familyMembers[$fi] = array();
            }
            if (!in_array($aid, $familyMembers[$fi], true)) {
                $familyMembers[$fi][] = $aid;
            }
        }
    }

    $today = legion_board_subs_today();
    $familyCursor = array(); // fi => used after sequential assigns today
    $familyMeta = array();
    foreach ($familyMembers as $fi => $ids) {
        $pool = legion_board_subs_family_pool($ids, $map);
        if ($pool) {
            $familyMeta[$fi] = $pool;
            // База пула: если кто-то уже списан сегодня — не откатываем курсор ниже его used
            $cursor = (int) $pool['used'];
            foreach ($ids as $id) {
                if (!isset($map[$id])) {
                    continue;
                }
                $row = $map[$id];
                if (!empty($row['last_bump_date']) && (string) $row['last_bump_date'] === $today) {
                    $cursor = max($cursor, (int) $row['used']);
                }
            }
            $familyCursor[$fi] = $cursor;
        }
    }

    $results = array();
    foreach ($resolved as $person) {
        $name = $person['name'];
        $athleteId = (int) $person['athleteId'];
        $fi = $person['familyIndex'];
        $sub = ($athleteId > 0 && isset($map[$athleteId])) ? $map[$athleteId] : null;
        $alreadyBumped = $sub && !empty($sub['last_bump_date']) && (string) $sub['last_bump_date'] === $today;

        // Семейный пул
        if ($fi !== null && isset($familyMeta[$fi])) {
            $pool = $familyMeta[$fi];
            if (!empty($pool['has_debt']) && (int) $pool['total'] <= 0) {
                $results[] = array(
                    'name' => $name,
                    'status' => 'needs_payment',
                    'proposedMark' => '',
                    'currentMark' => 'Д',
                    'message' => 'Семейный абонемент: долг',
                );
                continue;
            }
            $total = (int) $pool['total'];
            $amount = (string) $pool['amount'];
            $cursor = isset($familyCursor[$fi]) ? (int) $familyCursor[$fi] : (int) $pool['used'];
            $current = $total > 0
                ? legion_board_format_sub_mark((int) $pool['used'], $total, $amount)
                : 'Д';

            // Уже списали на планшете сегодня — в таблицу пишем текущий N/M без ещё одного +1
            if ($alreadyBumped && $sub && (int) $sub['total'] > 0) {
                $markNow = legion_board_format_sub_mark((int) $sub['used'], (int) $sub['total'], (string) $sub['amount']);
                $results[] = array(
                    'name' => $name,
                    'status' => 'active_sub',
                    'proposedMark' => $markNow,
                    'currentMark' => $markNow,
                    'message' => 'Уже учтено при отметке: ' . $markNow,
                );
                continue;
            }

            if (!empty($pool['has_debt']) && $cursor >= $total && $total > 0) {
                $results[] = array(
                    'name' => $name,
                    'status' => 'needs_payment',
                    'proposedMark' => '',
                    'currentMark' => $current,
                    'message' => 'Семейный абонемент: долг / закончился',
                );
                continue;
            }

            if ($total > 0 && $cursor < $total) {
                $nextN = $cursor + 1;
                $familyCursor[$fi] = $nextN;
                $next = legion_board_format_sub_mark($nextN, $total, $amount);
                $results[] = array(
                    'name' => $name,
                    'status' => 'active_sub',
                    'proposedMark' => $next,
                    'currentMark' => $current,
                    'message' => 'Семейный АБ → ' . $next . ' (по очереди)',
                );
                continue;
            }

            $results[] = array(
                'name' => $name,
                'status' => 'needs_payment',
                'proposedMark' => '',
                'currentMark' => $current,
                'message' => 'Семейный абонемент закончился (' . $current . ')',
            );
            continue;
        }

        if ($sub && !empty($sub['has_debt'])) {
            $results[] = array(
                'name' => $name,
                'status' => 'needs_payment',
                'proposedMark' => '',
                'currentMark' => 'Д',
                'message' => 'Долг по абонементу',
            );
            continue;
        }

        if ($sub) {
            $used = (int) $sub['used'];
            $total = (int) $sub['total'];
            $amount = (string) $sub['amount'];
            $current = $total > 0
                ? legion_board_format_sub_mark($used, $total, $amount)
                : (string) $sub['last_mark'];
            if ($alreadyBumped && $total > 0) {
                $results[] = array(
                    'name' => $name,
                    'status' => 'active_sub',
                    'proposedMark' => $current,
                    'currentMark' => $current,
                    'message' => 'Уже учтено при отметке: ' . $current,
                );
                continue;
            }
            if ($total > 0 && $used < $total) {
                $next = legion_board_format_sub_mark($used + 1, $total, $amount);
                $results[] = array(
                    'name' => $name,
                    'status' => 'active_sub',
                    'proposedMark' => $next,
                    'currentMark' => $current,
                    'message' => 'Абонемент → ' . $next,
                );
                continue;
            }
            if ($total > 0 && $used >= $total) {
                $results[] = array(
                    'name' => $name,
                    'status' => 'needs_payment',
                    'proposedMark' => '',
                    'currentMark' => $current,
                    'message' => 'Абонемент закончился (' . $current . ')',
                );
                continue;
            }
        }

        $results[] = array(
            'name' => $name,
            'status' => 'needs_payment',
            'proposedMark' => '',
            'currentMark' => $sub ? (string) $sub['last_mark'] : '',
            'message' => 'Нужна оплата',
        );
    }

    return array(
        'results' => $results,
        'source' => 'local',
        'hasAnyLocal' => $hasAnyLocal,
    );
}
