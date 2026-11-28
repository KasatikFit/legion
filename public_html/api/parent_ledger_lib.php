<?php
/**
 * Синк ведомости Google Sheets → ledger кабинета родителя.
 */

require_once __DIR__ . '/parent_lib.php';
require_once __DIR__ . '/board_lib.php';

function legion_parent_is_debt_mark($mark) {
    $s = mb_strtoupper(trim((string) $mark), 'UTF-8');
    return $s === 'Д' || $s === 'D' || $s === 'ДОЛГ';
}

function legion_parent_parse_sub_mark($mark) {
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

function legion_parent_sync_meta_get(PDO $pdo, $coachSlug) {
    $stmt = $pdo->prepare('SELECT last_sync_at, last_ok, last_message FROM parent_sync_meta WHERE coach_slug = ? LIMIT 1');
    $stmt->execute(array($coachSlug));
    $row = $stmt->fetch();
    if (!$row) {
        return array('lastSyncAt' => null, 'lastOk' => false, 'lastMessage' => '', 'ageSec' => null);
    }
    $at = !empty($row['last_sync_at']) ? (string) $row['last_sync_at'] : null;
    $age = null;
    if ($at) {
        $ts = strtotime($at);
        if ($ts) {
            $age = max(0, time() - $ts);
        }
    }
    return array(
        'lastSyncAt' => $at,
        'lastOk' => !empty($row['last_ok']),
        'lastMessage' => (string) $row['last_message'],
        'ageSec' => $age,
    );
}

function legion_parent_sync_meta_set(PDO $pdo, $coachSlug, $ok, $message) {
    $now = legion_parent_now();
    $driver = $pdo->getAttribute(PDO::ATTR_DRIVER_NAME);
    if ($driver === 'mysql') {
        $stmt = $pdo->prepare('
            INSERT INTO parent_sync_meta (coach_slug, last_sync_at, last_ok, last_message)
            VALUES (?, ?, ?, ?)
            ON DUPLICATE KEY UPDATE last_sync_at = VALUES(last_sync_at), last_ok = VALUES(last_ok), last_message = VALUES(last_message)
        ');
        $stmt->execute(array($coachSlug, $now, $ok ? 1 : 0, mb_substr((string) $message, 0, 500, 'UTF-8')));
    } else {
        $stmt = $pdo->prepare('
            INSERT OR REPLACE INTO parent_sync_meta (coach_slug, last_sync_at, last_ok, last_message)
            VALUES (?, ?, ?, ?)
        ');
        $stmt->execute(array($coachSlug, $now, $ok ? 1 : 0, mb_substr((string) $message, 0, 500, 'UTF-8')));
    }
}

function legion_parent_ledger_day_get(PDO $pdo, $coachSlug, $athleteId, $dayDate) {
    $stmt = $pdo->prepare('
        SELECT mark, is_debt, is_sub, amount, raw_mark
        FROM parent_ledger_days
        WHERE coach_slug = ? AND athlete_id = ? AND day_date = ?
        LIMIT 1
    ');
    $stmt->execute(array($coachSlug, (int) $athleteId, $dayDate));
    $row = $stmt->fetch();
    return $row ?: null;
}

function legion_parent_add_event(PDO $pdo, $coachSlug, $athleteId, $type, $dayDate, $oldMark, $newMark) {
    $stmt = $pdo->prepare('
        INSERT INTO parent_ledger_events
            (coach_slug, athlete_id, event_type, day_date, old_mark, new_mark, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)
    ');
    $stmt->execute(array(
        $coachSlug,
        (int) $athleteId,
        $type,
        $dayDate,
        (string) $oldMark,
        (string) $newMark,
        legion_parent_now(),
    ));
}

function legion_parent_upsert_ledger_day(PDO $pdo, $coachSlug, $athleteId, $dayDate, $mark, $isDebt, $isSub, $amount, $raw) {
    $now = legion_parent_now();
    $driver = $pdo->getAttribute(PDO::ATTR_DRIVER_NAME);
    if ($driver === 'mysql') {
        $stmt = $pdo->prepare('
            INSERT INTO parent_ledger_days
                (coach_slug, athlete_id, day_date, mark, is_debt, is_sub, amount, raw_mark, synced_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON DUPLICATE KEY UPDATE
                mark = VALUES(mark),
                is_debt = VALUES(is_debt),
                is_sub = VALUES(is_sub),
                amount = VALUES(amount),
                raw_mark = VALUES(raw_mark),
                synced_at = VALUES(synced_at)
        ');
        $stmt->execute(array(
            $coachSlug, (int) $athleteId, $dayDate, $mark,
            $isDebt ? 1 : 0, $isSub ? 1 : 0, $amount, $raw, $now,
        ));
    } else {
        $stmt = $pdo->prepare('
            INSERT OR REPLACE INTO parent_ledger_days
                (coach_slug, athlete_id, day_date, mark, is_debt, is_sub, amount, raw_mark, synced_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        ');
        $stmt->execute(array(
            $coachSlug, (int) $athleteId, $dayDate, $mark,
            $isDebt ? 1 : 0, $isSub ? 1 : 0, $amount, $raw, $now,
        ));
    }
}

function legion_parent_upsert_finance(PDO $pdo, $coachSlug, $athleteId, $lastMark, $hasDebt, $lastPayment) {
    $now = legion_parent_now();
    $driver = $pdo->getAttribute(PDO::ATTR_DRIVER_NAME);
    if ($driver === 'mysql') {
        $stmt = $pdo->prepare('
            INSERT INTO parent_athlete_finance
                (coach_slug, athlete_id, last_mark, has_open_debt, last_payment_mark, synced_at)
            VALUES (?, ?, ?, ?, ?, ?)
            ON DUPLICATE KEY UPDATE
                last_mark = VALUES(last_mark),
                has_open_debt = VALUES(has_open_debt),
                last_payment_mark = VALUES(last_payment_mark),
                synced_at = VALUES(synced_at)
        ');
        $stmt->execute(array(
            $coachSlug, (int) $athleteId, $lastMark, $hasDebt ? 1 : 0, $lastPayment, $now,
        ));
    } else {
        $stmt = $pdo->prepare('
            INSERT OR REPLACE INTO parent_athlete_finance
                (coach_slug, athlete_id, last_mark, has_open_debt, last_payment_mark, synced_at)
            VALUES (?, ?, ?, ?, ?, ?)
        ');
        $stmt->execute(array(
            $coachSlug, (int) $athleteId, $lastMark, $hasDebt ? 1 : 0, $lastPayment, $now,
        ));
    }
}

/**
 * Тянет snapshot из Apps Script и обновляет ledger + events.
 * @return array{ok:bool,message:string,athletes:int,changed:int}
 */
function legion_parent_sync_kasatkin_ledger($force = false) {
    $coachSlug = legion_parent_coach_slug();
    $pdo = legion_parent_pdo();
    $meta = legion_parent_sync_meta_get($pdo, $coachSlug);
    if (!$force && $meta['ageSec'] !== null && $meta['ageSec'] < 300 && $meta['lastOk']) {
        return array(
            'ok' => true,
            'message' => 'Снимок свежий',
            'athletes' => 0,
            'changed' => 0,
            'skipped' => true,
            'sync' => $meta,
        );
    }

    if (legion_board_sheets_webhook_url() === '') {
        legion_parent_sync_meta_set($pdo, $coachSlug, false, 'Webhook Google Sheets не настроен');
        return array(
            'ok' => false,
            'message' => 'Webhook Google Sheets не настроен (api/board_sheets.php)',
            'athletes' => 0,
            'changed' => 0,
            'sync' => legion_parent_sync_meta_get($pdo, $coachSlug),
        );
    }

    $resp = legion_board_sheets_request(array(
        'action' => 'snapshot',
        'limitDays' => 60,
    ));
    if (empty($resp['ok']) || !is_array($resp['data'])) {
        $msg = !empty($resp['message']) ? $resp['message'] : 'Ошибка snapshot';
        legion_parent_sync_meta_set($pdo, $coachSlug, false, $msg);
        return array(
            'ok' => false,
            'message' => $msg,
            'athletes' => 0,
            'changed' => 0,
            'sync' => legion_parent_sync_meta_get($pdo, $coachSlug),
        );
    }

    $data = $resp['data'];
    $rows = isset($data['athletes']) && is_array($data['athletes']) ? $data['athletes'] : array();
    $changed = 0;
    $matched = 0;

    foreach ($rows as $row) {
        if (!is_array($row)) {
            continue;
        }
        $name = legion_normalize_person_name(isset($row['name']) ? $row['name'] : '');
        if ($name === '') {
            continue;
        }
        $athlete = legion_pilot_db_find_athlete_by_name($pdo, $coachSlug, $name);
        if (!$athlete) {
            continue;
        }
        $matched++;
        $athleteId = (int) $athlete['id'];
        $days = isset($row['days']) && is_array($row['days']) ? $row['days'] : array();
        $openDebt = !empty($row['hasOpenDebt']);
        $lastMark = isset($row['lastMark']) ? trim((string) $row['lastMark']) : '';
        $lastPayment = isset($row['lastPaymentMark']) ? trim((string) $row['lastPaymentMark']) : '';

        $prevFinance = null;
        $finStmt = $pdo->prepare('SELECT last_mark, has_open_debt FROM parent_athlete_finance WHERE coach_slug = ? AND athlete_id = ? LIMIT 1');
        $finStmt->execute(array($coachSlug, $athleteId));
        $prevFinance = $finStmt->fetch() ?: null;
        $prevDebt = $prevFinance ? !empty($prevFinance['has_open_debt']) : false;

        foreach ($days as $day) {
            if (!is_array($day)) {
                continue;
            }
            $dayDate = isset($day['date']) ? trim((string) $day['date']) : '';
            if (!preg_match('/^\d{4}-\d{2}-\d{2}$/', $dayDate)) {
                continue;
            }
            $raw = isset($day['mark']) ? trim((string) $day['mark']) : '';
            if ($raw === '') {
                continue;
            }
            $isDebt = !empty($day['isDebt']) || legion_parent_is_debt_mark($raw);
            $sub = legion_parent_parse_sub_mark($raw);
            $isSub = $sub !== null;
            $amount = $sub && $sub['amount'] !== '' ? $sub['amount'] : (isset($day['amount']) ? (string) $day['amount'] : '');
            $mark = $raw;

            $prev = legion_parent_ledger_day_get($pdo, $coachSlug, $athleteId, $dayDate);
            $prevMark = $prev ? (string) $prev['mark'] : '';
            $prevIsDebt = $prev ? !empty($prev['is_debt']) : false;

            if ($prevMark !== $mark || $prevIsDebt !== $isDebt) {
                $changed++;
                if ($prevMark === '' && $mark !== '') {
                    legion_parent_add_event($pdo, $coachSlug, $athleteId, 'attendance_mark', $dayDate, $prevMark, $mark);
                } elseif (!$prevIsDebt && $isDebt) {
                    legion_parent_add_event($pdo, $coachSlug, $athleteId, 'debt_opened', $dayDate, $prevMark, $mark);
                } elseif ($prevIsDebt && !$isDebt) {
                    legion_parent_add_event($pdo, $coachSlug, $athleteId, 'debt_cleared', $dayDate, $prevMark, $mark);
                } elseif ($mark !== $prevMark) {
                    $type = ($sub && (int) $sub['n'] === 1) || preg_match('/^\d+$/', $mark) ? 'payment' : 'attendance_mark';
                    legion_parent_add_event($pdo, $coachSlug, $athleteId, $type, $dayDate, $prevMark, $mark);
                }
            }
            legion_parent_upsert_ledger_day($pdo, $coachSlug, $athleteId, $dayDate, $mark, $isDebt, $isSub, $amount, $raw);
        }

        if ($prevFinance) {
            if ($prevDebt && !$openDebt) {
                legion_parent_add_event($pdo, $coachSlug, $athleteId, 'debt_cleared', null, (string) $prevFinance['last_mark'], $lastMark);
                $changed++;
            } elseif (!$prevDebt && $openDebt) {
                legion_parent_add_event($pdo, $coachSlug, $athleteId, 'debt_opened', null, (string) $prevFinance['last_mark'], $lastMark);
                $changed++;
            }
        }
        legion_parent_upsert_finance($pdo, $coachSlug, $athleteId, $lastMark, $openDebt, $lastPayment);
    }

    $msg = 'Синк: ' . $matched . ' детей, изменений: ' . $changed;
    legion_parent_sync_meta_set($pdo, $coachSlug, true, $msg);
    return array(
        'ok' => true,
        'message' => $msg,
        'athletes' => $matched,
        'changed' => $changed,
        'skipped' => false,
        'sync' => legion_parent_sync_meta_get($pdo, $coachSlug),
    );
}

function legion_parent_finance_for_athlete(PDO $pdo, $coachSlug, $athleteId) {
    $stmt = $pdo->prepare('
        SELECT last_mark, has_open_debt, last_payment_mark, synced_at
        FROM parent_athlete_finance
        WHERE coach_slug = ? AND athlete_id = ?
        LIMIT 1
    ');
    $stmt->execute(array($coachSlug, (int) $athleteId));
    $row = $stmt->fetch();
    if (!$row) {
        return array(
            'lastMark' => '',
            'hasOpenDebt' => false,
            'lastPaymentMark' => '',
            'syncedAt' => null,
        );
    }
    return array(
        'lastMark' => (string) $row['last_mark'],
        'hasOpenDebt' => !empty($row['has_open_debt']),
        'lastPaymentMark' => (string) $row['last_payment_mark'],
        'syncedAt' => (string) $row['synced_at'],
    );
}

function legion_parent_ledger_days_for_athlete(PDO $pdo, $coachSlug, $athleteId, $limit = 60) {
    $limit = max(1, min(120, (int) $limit));
    $stmt = $pdo->prepare('
        SELECT day_date, mark, is_debt, is_sub, amount, raw_mark
        FROM parent_ledger_days
        WHERE coach_slug = ? AND athlete_id = ?
        ORDER BY day_date DESC
        LIMIT ' . $limit . '
    ');
    $stmt->execute(array($coachSlug, (int) $athleteId));
    $out = array();
    while ($row = $stmt->fetch()) {
        $out[] = array(
            'date' => (string) $row['day_date'],
            'mark' => (string) $row['mark'],
            'isDebt' => !empty($row['is_debt']),
            'isSub' => !empty($row['is_sub']),
            'amount' => (string) $row['amount'],
        );
    }
    return $out;
}

function legion_parent_events_for_athlete(PDO $pdo, $coachSlug, $athleteId, $limit = 30) {
    $limit = max(1, min(100, (int) $limit));
    $stmt = $pdo->prepare('
        SELECT event_type, day_date, old_mark, new_mark, created_at
        FROM parent_ledger_events
        WHERE coach_slug = ? AND athlete_id = ?
        ORDER BY created_at DESC, id DESC
        LIMIT ' . $limit . '
    ');
    $stmt->execute(array($coachSlug, (int) $athleteId));
    $out = array();
    while ($row = $stmt->fetch()) {
        $out[] = array(
            'type' => (string) $row['event_type'],
            'date' => $row['day_date'] ? (string) $row['day_date'] : null,
            'oldMark' => (string) $row['old_mark'],
            'newMark' => (string) $row['new_mark'],
            'at' => (string) $row['created_at'],
        );
    }
    return $out;
}

/**
 * Посещаемость ребёнка: board JSON + ledger days.
 */
function legion_parent_attendance_for_athlete($coachSlug, $athleteId, $athleteName) {
    $coachSlug = legion_parent_assert_coach($coachSlug);
    $athleteId = (int) $athleteId;
    $nameNorm = legion_normalize_person_name($athleteName);
    $byDate = array();

    // Board live + archive
    try {
        require_once __DIR__ . '/board_lib.php';
        $daysData = legion_board_attendance_days_load($coachSlug);
        $days = isset($daysData['days']) && is_array($daysData['days']) ? $daysData['days'] : array();
        $today = legion_board_today();
        $live = legion_board_load($coachSlug);
        if (!isset($days[$today])) {
            $days[$today] = array(
                'attendance' => isset($live['attendance']) ? $live['attendance'] : array(),
            );
        }
        foreach ($days as $date => $day) {
            if (!is_array($day) || !isset($day['attendance']) || !is_array($day['attendance'])) {
                continue;
            }
            foreach ($day['attendance'] as $slot => $people) {
                if (!is_array($people)) {
                    continue;
                }
                foreach ($people as $key => $person) {
                    if (!is_array($person)) {
                        continue;
                    }
                    $pName = legion_normalize_person_name(isset($person['name']) ? $person['name'] : '');
                    $pId = 0;
                    if (isset($person['key']) && preg_match('/^id:(\d+)$/', (string) $person['key'], $m)) {
                        $pId = (int) $m[1];
                    } elseif (is_string($key) && preg_match('/^id:(\d+)$/', $key, $m)) {
                        $pId = (int) $m[1];
                    }
                    $match = ($pId > 0 && $pId === $athleteId) || ($pName !== '' && $pName === $nameNorm);
                    if (!$match) {
                        continue;
                    }
                    if (!isset($byDate[$date])) {
                        $byDate[$date] = array(
                            'date' => $date,
                            'present' => true,
                            'slots' => array(),
                            'source' => 'board',
                            'mark' => '',
                        );
                    }
                    $byDate[$date]['slots'][] = (int) $slot;
                    $byDate[$date]['present'] = true;
                }
            }
        }
    } catch (Exception $e) {
        // board may throw if not trial coach — ignore
    }

    $pdo = legion_parent_pdo();
    foreach (legion_parent_ledger_days_for_athlete($pdo, $coachSlug, $athleteId, 90) as $row) {
        $date = $row['date'];
        if (!isset($byDate[$date])) {
            $byDate[$date] = array(
                'date' => $date,
                'present' => true,
                'slots' => array(),
                'source' => 'sheets',
                'mark' => $row['mark'],
                'isDebt' => !empty($row['isDebt']),
            );
        } else {
            $byDate[$date]['mark'] = $row['mark'];
            $byDate[$date]['isDebt'] = !empty($row['isDebt']);
            if ($byDate[$date]['source'] === 'board') {
                $byDate[$date]['source'] = 'both';
            }
        }
    }

    krsort($byDate);
    return array_values($byDate);
}
