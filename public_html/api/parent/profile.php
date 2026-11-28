<?php
/**
 * Профиль ребёнка для кабинета родителя (Kasatkin).
 * Имя profile.php — dashboard.php на части хостингов отдаёт 500 (WAF/правила).
 */
require_once __DIR__ . '/_bootstrap.php';

$ctx = legion_parent_require_auth_json(false);
$auth = $ctx['auth'];
$pdo = $ctx['pdo'];

try {
    $athlete = legion_pilot_db_find_athlete_by_id($pdo, $auth['coachSlug'], $auth['athleteId']);
    if (!$athlete) {
        legion_parent_api_error('Спортсмен не найден', 404);
    }

    // Синк ведомости не блокирует профиль
    try {
        legion_parent_sync_kasatkin_ledger(false);
    } catch (Exception $e) {
        // optional
    }

    $data = legion_pilot_db_load_dataset($auth['coachSlug'], array(
        'includeHistory' => false,
        'includeAchievements' => false,
        'archiveFilter' => 'active',
    ));
    $athletes = isset($data['athletes']) && is_array($data['athletes']) ? $data['athletes'] : array();
    $exercises = legion_pilot_exercise_keys();

    $me = null;
    $list = array();
    foreach ($athletes as $a) {
        if (!is_array($a)) {
            continue;
        }
        $row = array(
            'id' => isset($a['id']) ? (int) $a['id'] : 0,
            'name' => isset($a['name']) ? (string) $a['name'] : '',
            'photo' => isset($a['photo']) ? (string) $a['photo'] : '',
            'hasPhoto' => !empty($a['photo']),
            'birthdate' => isset($a['birthdate']) ? $a['birthdate'] : null,
        );
        foreach ($exercises as $ex) {
            $row[$ex] = isset($a[$ex]) ? (float) $a[$ex] : 0;
        }
        $list[] = $row;
        if ((int) $row['id'] === (int) $auth['athleteId']) {
            $me = $row;
        }
    }

    if (!$me) {
        $me = array(
            'id' => (int) $athlete['id'],
            'name' => $athlete['name'],
            'photo' => (string) $athlete['photo'],
            'hasPhoto' => !empty($athlete['photo']),
            'birthdate' => $athlete['birthdate'],
        );
        foreach ($exercises as $ex) {
            $me[$ex] = 0;
        }
    }

    // Place scoring (same as club/coach): 100/95/90 then −2
    $placePts = function ($place) {
        $place = (int) $place;
        if ($place <= 0) {
            return 0;
        }
        if ($place === 1) {
            return 100;
        }
        if ($place === 2) {
            return 95;
        }
        if ($place === 3) {
            return 90;
        }
        return max(0, 88 - ($place - 4) * 2);
    };

    $cmpDesc = function ($av, $bv) {
        if ($av == $bv) {
            return 0;
        }
        return ($av < $bv) ? 1 : -1;
    };

    $places = array();
    foreach ($exercises as $ex) {
        $ranked = array();
        foreach ($list as $a) {
            $v = isset($a[$ex]) ? (float) $a[$ex] : 0;
            if ($v > 0) {
                $ranked[] = array('id' => $a['id'], 'v' => $v);
            }
        }
        usort($ranked, function ($x, $y) use ($cmpDesc) {
            return $cmpDesc($x['v'], $y['v']);
        });
        $placeMap = array();
        $i = 0;
        $n = count($ranked);
        while ($i < $n) {
            $j = $i;
            while ($j < $n && $ranked[$j]['v'] === $ranked[$i]['v']) {
                $j++;
            }
            for ($k = $i; $k < $j; $k++) {
                $placeMap[$ranked[$k]['id']] = $i + 1;
            }
            $i = $j;
        }
        $p = isset($placeMap[$me['id']]) ? $placeMap[$me['id']] : null;
        $places[$ex] = array(
            'place' => $p,
            'of' => $n,
            'value' => isset($me[$ex]) ? $me[$ex] : 0,
        );
    }

    $scored = array();
    foreach ($list as $a) {
        $s = 0;
        foreach ($exercises as $ex) {
            $ranked = array();
            foreach ($list as $x) {
                $v = isset($x[$ex]) ? (float) $x[$ex] : 0;
                if ($v > 0) {
                    $ranked[] = array('id' => (int) $x['id'], 'v' => $v);
                }
            }
            usort($ranked, function ($x, $y) use ($cmpDesc) {
                return $cmpDesc($x['v'], $y['v']);
            });
            $place = null;
            $i = 0;
            $n = count($ranked);
            while ($i < $n) {
                $j = $i;
                while ($j < $n && $ranked[$j]['v'] === $ranked[$i]['v']) {
                    $j++;
                }
                for ($k = $i; $k < $j; $k++) {
                    if ((int) $ranked[$k]['id'] === (int) $a['id']) {
                        $place = $i + 1;
                    }
                }
                $i = $j;
            }
            if ($place) {
                $s += $placePts($place);
            }
        }
        $scored[] = array('id' => $a['id'], 'score' => $s);
    }
    usort($scored, function ($x, $y) use ($cmpDesc) {
        return $cmpDesc($x['score'], $y['score']);
    });

    $groupPlace = null;
    $score = 0;
    $groupN = count($scored);
    foreach ($scored as $idx => $row) {
        if ((int) $row['id'] === (int) $me['id']) {
            $groupPlace = $idx + 1;
            $score = (int) $row['score'];
            break;
        }
    }
    $percentile = null;
    if ($groupPlace && $groupN > 0) {
        $percentile = max(1, (int) round(100 * ($groupN - $groupPlace + 1) / $groupN));
    }

    $labels = array(
        'push' => 'Отжимания',
        'pull' => 'Подтягивания',
        'hang' => 'Вис (сек)',
        'burpee' => 'Бёрпи',
        'crunch' => 'Скручивания',
        'jump' => 'Прыжок (см)',
    );

    $results = array();
    foreach ($exercises as $ex) {
        $results[] = array(
            'key' => $ex,
            'label' => isset($labels[$ex]) ? $labels[$ex] : $ex,
            'value' => isset($places[$ex]['value']) ? $places[$ex]['value'] : 0,
            'place' => isset($places[$ex]['place']) ? $places[$ex]['place'] : null,
            'of' => isset($places[$ex]['of']) ? $places[$ex]['of'] : 0,
        );
    }

    $finance = legion_parent_finance_for_athlete($pdo, $auth['coachSlug'], $auth['athleteId']);
    $sync = legion_parent_sync_meta_get($pdo, $auth['coachSlug']);

    $age = null;
    if (!empty($me['birthdate'])) {
        try {
            $born = new DateTime($me['birthdate'] . ' 12:00:00');
            $now = new DateTime('now');
            $age = (int) $born->diff($now)->y;
        } catch (Exception $e) {
            $age = null;
        }
    }

    echo json_encode(array(
        'ok' => true,
        'athlete' => array(
            'id' => $me['id'],
            'name' => $me['name'],
            'photo' => $me['photo'],
            'hasPhoto' => !empty($me['hasPhoto']),
            'birthdate' => $me['birthdate'],
            'age' => $age,
        ),
        'results' => $results,
        'ranking' => array(
            'groupPlace' => $groupPlace,
            'groupSize' => $groupN,
            'score' => $score,
            'percentile' => $percentile,
        ),
        'finance' => $finance,
        'sync' => $sync,
    ), JSON_UNESCAPED_UNICODE);
} catch (Exception $e) {
    legion_parent_api_error('Ошибка профиля: ' . $e->getMessage(), 500);
}
