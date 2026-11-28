<?php
/**
 * Суперадмин → МойКласс: скан Google за день, связки, занос.
 */
header('Content-Type: application/json; charset=utf-8');

require_once dirname(__DIR__) . '/admin_auth_lib.php';
legion_admin_require_auth_json();

require_once dirname(__DIR__) . '/board_lib.php';
require_once dirname(__DIR__) . '/moyklass_lib.php';
require_once dirname(__DIR__) . '/coaches_lib.php';

$payload = array();
if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    $raw = file_get_contents('php://input');
    $decoded = json_decode((string) $raw, true);
    if (is_array($decoded)) {
        $payload = $decoded;
    }
} else {
    $payload = $_GET;
}

$action = isset($payload['action']) ? (string) $payload['action'] : 'coaches';

/**
 * Тренеры с общей Google-ведомостью ЮП (разные колонки дат).
 * Остальные в списке, но недоступны для скана таблицы.
 */
function legion_admin_moyklass_sheets_coach_slugs() {
    return array('kasatkin', 'zubchenko-aleksandr');
}

function legion_admin_moyklass_coach_options() {
    $sheetsOk = legion_board_sheets_webhook_url() !== '';
    $sheetsSlugs = array_fill_keys(legion_admin_moyklass_sheets_coach_slugs(), true);
    $coachSettings = legion_moyklass_coach_settings_load();
    $out = array();
    try {
        $list = function_exists('legion_coaches_admin_list')
            ? legion_coaches_admin_list()
            : array();
    } catch (Exception $e) {
        $list = array();
    }
    $seen = array();
    foreach ($list as $c) {
        if (!is_array($c) || empty($c['slug'])) {
            continue;
        }
        $slug = (string) $c['slug'];
        if ($slug === 'pilot-demo') {
            continue;
        }
        $seen[$slug] = true;
        $hasSheets = !empty($sheetsSlugs[$slug]);
        $classId = legion_moyklass_coach_class_id($slug);
        $hasMk = $classId > 0 && legion_moyklass_configured();
        $ready = $hasSheets && $sheetsOk;
        if ($hasSheets && !$sheetsOk) {
            $hint = 'Нет webhook Google';
        } elseif ($hasSheets && $hasMk) {
            $hint = 'Google + MK classId ' . $classId;
        } elseif ($hasSheets) {
            $hint = 'Есть таблица · укажите classId';
        } else {
            $hint = 'Нет таблицы';
        }
        $out[] = array(
            'slug' => $slug,
            'name' => isset($c['name']) ? (string) $c['name'] : $slug,
            'ready' => $ready,
            'mk' => $hasMk,
            'sheets' => $hasSheets && $sheetsOk,
            'classId' => $classId,
            'hint' => $hint,
        );
    }
    foreach (legion_admin_moyklass_sheets_coach_slugs() as $slug) {
        if (!empty($seen[$slug])) {
            continue;
        }
        $classId = legion_moyklass_coach_class_id($slug);
        $hasMk = $classId > 0 && legion_moyklass_configured();
        $ready = $sheetsOk;
        $name = $slug === 'zubchenko-aleksandr'
            ? 'Зубченко Александр'
            : ($slug === 'kasatkin' ? 'Касаткин' : $slug);
        $out[] = array(
            'slug' => $slug,
            'name' => $name,
            'ready' => $ready,
            'mk' => $hasMk,
            'sheets' => $sheetsOk,
            'classId' => $classId,
            'hint' => $hasMk
                ? ('Google + MK classId ' . $classId)
                : ($sheetsOk ? 'Есть таблица · укажите classId' : 'Нет webhook Google'),
        );
    }
    usort($out, function ($a, $b) {
        if (!empty($a['ready']) !== !empty($b['ready'])) {
            return !empty($a['ready']) ? -1 : 1;
        }
        return strcasecmp($a['name'], $b['name']);
    });
    return $out;
}

function legion_admin_moyklass_require_coach($slug) {
    $slug = trim((string) $slug);
    if ($slug === '') {
        $slug = legion_board_trial_coach();
    }
    $allowed = legion_admin_moyklass_sheets_coach_slugs();
    if (!in_array($slug, $allowed, true)) {
        throw new InvalidArgumentException('Таблица этого тренера ещё не подключена');
    }
    return $slug;
}

try {
    if ($action === 'coaches') {
        echo json_encode(array(
            'success' => true,
            'coaches' => legion_admin_moyklass_coach_options(),
            'defaultCoach' => legion_board_trial_coach(),
            'today' => legion_board_today(),
            'moyklassConfigured' => legion_moyklass_configured(),
            'sheetsConfigured' => legion_board_sheets_webhook_url() !== '',
            'saleManager' => array(
                'id' => legion_moyklass_sale_manager_id(),
                'name' => legion_moyklass_default_manager_name(),
            ),
        ), JSON_UNESCAPED_UNICODE);
        exit;
    }

    $coach = legion_admin_moyklass_require_coach(isset($payload['coach']) ? $payload['coach'] : '');
    $date = isset($payload['date']) ? (string) $payload['date'] : legion_board_today();

    if ($action === 'save_class') {
        $classId = isset($payload['classId']) ? (int) $payload['classId'] : 0;
        $saved = legion_moyklass_save_coach_class_id($coach, $classId);
        echo json_encode(array(
            'success' => true,
            'message' => $classId > 0
                ? ('Группа MK для «' . $coach . '»: classId ' . $classId)
                : ('classId для «' . $coach . '» сброшен'),
            'coach' => $saved,
            'coaches' => legion_admin_moyklass_coach_options(),
        ), JSON_UNESCAPED_UNICODE);
        exit;
    }

    if ($action === 'scan') {
        $result = legion_moyklass_admin_scan($coach, $date);
        echo json_encode(array(
            'success' => true,
            'coach' => $coach,
            'moyklass' => $result,
            'classId' => legion_moyklass_coach_class_id($coach),
        ), JSON_UNESCAPED_UNICODE);
        exit;
    }

    if ($action === 'link') {
        $name = isset($payload['name']) ? trim((string) $payload['name']) : '';
        $userId = isset($payload['userId']) ? (int) $payload['userId'] : 0;
        if ($name === '' || $userId <= 0) {
            throw new InvalidArgumentException('Нужны name и userId');
        }
        // Проверяем, что ID существует в MK (если API отдаёт)
        $mkUser = null;
        try {
            $mkUser = legion_moyklass_get_user($userId);
        } catch (Exception $e) {
            // всё равно сохраняем связку — ID мог быть верным при сбое API
        }
        $link = legion_moyklass_user_map_link($coach, $name, $userId);
        $moyklass = null;
        if (!empty($payload['withScan'])) {
            $moyklass = legion_moyklass_admin_scan($coach, $date);
        }
        $mkLabel = $mkUser && !empty($mkUser['fullName']) ? $mkUser['fullName'] : ('#' . $userId);
        echo json_encode(array(
            'success' => true,
            'message' => 'Связка сохранена: ' . $name . ' → ' . $mkLabel . ' (#' . $userId . ')',
            'link' => $link,
            'mkUser' => $mkUser,
            'moyklass' => $moyklass,
        ), JSON_UNESCAPED_UNICODE);
        exit;
    }

    if ($action === 'unlink') {
        $name = isset($payload['name']) ? trim((string) $payload['name']) : '';
        if ($name === '') {
            throw new InvalidArgumentException('Укажите name');
        }
        $unlink = legion_moyklass_user_map_unlink($coach, $name);
        echo json_encode(array(
            'success' => true,
            'message' => 'Связка снята: ' . $name,
            'unlink' => $unlink,
        ), JSON_UNESCAPED_UNICODE);
        exit;
    }

    if ($action === 'get_user') {
        $userId = isset($payload['userId']) ? (int) $payload['userId'] : 0;
        $user = legion_moyklass_get_user($userId);
        echo json_encode(array(
            'success' => true,
            'user' => $user,
        ), JSON_UNESCAPED_UNICODE);
        exit;
    }

    if ($action === 'search_users') {
        $q = isset($payload['q']) ? trim((string) $payload['q']) : '';
        $byId = array();
        if ($q !== '') {
            foreach (legion_moyklass_search_users_by_name($q, 40) as $u) {
                if (!is_array($u) || empty($u['id'])) {
                    continue;
                }
                $byId[(int) $u['id']] = $u;
            }
        }
        $classId = legion_moyklass_coach_class_id($coach);
        $enrolledUsers = array();
        $enrolledCount = 0;
        if ($classId > 0) {
            try {
                // Для Касаткина — кэш enrolled; для других — joins по classId тренера
                if ($coach === legion_board_trial_coach()) {
                    $enrolled = legion_moyklass_list_users_enrolled_kasatkin(false);
                    $enrolledUsers = isset($enrolled['users']) && is_array($enrolled['users'])
                        ? $enrolled['users']
                        : array();
                    $enrolledCount = isset($enrolled['enrolledCount'])
                        ? (int) $enrolled['enrolledCount']
                        : count($enrolledUsers);
                } else {
                    $joins = legion_moyklass_list_joins(array('classId' => $classId));
                    if (!count($joins)) {
                        $joins = legion_moyklass_list_joins(array('classId' => array($classId)));
                    }
                    $want = array();
                    foreach ($joins as $join) {
                        if (!is_array($join)) {
                            continue;
                        }
                        $uid = isset($join['userId']) ? (int) $join['userId'] : 0;
                        if ($uid > 0) {
                            $want[$uid] = true;
                        }
                    }
                    if (count($want)) {
                        foreach (legion_moyklass_list_users() as $u) {
                            if (!is_array($u)) {
                                continue;
                            }
                            $id = isset($u['id']) ? (int) $u['id'] : 0;
                            $name = isset($u['name']) ? trim((string) $u['name']) : '';
                            if ($id <= 0 || $name === '' || empty($want[$id])) {
                                continue;
                            }
                            $enrolledUsers[] = array(
                                'id' => $id,
                                'name' => $name,
                                'fullName' => $name,
                            );
                        }
                    }
                    $enrolledCount = count($enrolledUsers);
                }
            } catch (Exception $e) {
                $enrolledUsers = array();
            }
        }
        $enrolledFirst = array();
        foreach ($enrolledUsers as $u) {
            if (!is_array($u)) {
                continue;
            }
            $id = isset($u['id']) ? (int) $u['id'] : 0;
            $full = !empty($u['fullName']) ? (string) $u['fullName'] : (isset($u['name']) ? (string) $u['name'] : '');
            if ($id <= 0 || $full === '') {
                continue;
            }
            if ($q !== '' && !legion_moyklass_name_matches_query($full, $q)) {
                continue;
            }
            $row = array('id' => $id, 'fullName' => $full, 'name' => $full, 'enrolled' => true);
            $enrolledFirst[] = $row;
            $byId[$id] = $row;
        }
        $rest = array();
        foreach ($byId as $id => $u) {
            $isEnr = false;
            foreach ($enrolledFirst as $e) {
                if ((int) $e['id'] === (int) $id) {
                    $isEnr = true;
                    break;
                }
            }
            if (!$isEnr) {
                $u['enrolled'] = false;
                $rest[] = $u;
            }
        }
        $out = array_merge($enrolledFirst, $rest);
        if (count($out) > 40) {
            $out = array_slice($out, 0, 40);
        }
        echo json_encode(array(
            'success' => true,
            'users' => $out,
            'total' => count($byId),
            'enrolledTotal' => $enrolledCount,
            'classId' => $classId,
            'scope' => 'company',
        ), JSON_UNESCAPED_UNICODE);
        exit;
    }

    if ($action === 'export') {
        $classId = legion_moyklass_coach_class_id($coach);
        if ($classId <= 0) {
            throw new InvalidArgumentException(
                'Сначала укажите classId группы МойКласс для тренера «' . $coach . '»'
            );
        }
        $payments = isset($payload['payments']) && is_array($payload['payments'])
            ? $payload['payments']
            : array();
        $names = isset($payload['names']) && is_array($payload['names'])
            ? $payload['names']
            : array();
        $peopleOverride = null;
        if (count($names)) {
            $peopleOverride = array();
            foreach ($names as $n) {
                $n = trim((string) $n);
                if ($n !== '') {
                    $peopleOverride[] = array('name' => $n, 'slot' => 0);
                }
            }
        } else {
            $scan = legion_moyklass_admin_scan($coach, $date);
            $peopleOverride = array();
            foreach (isset($scan['results']) ? $scan['results'] : array() as $r) {
                if (!empty($r['name'])) {
                    $peopleOverride[] = array('name' => (string) $r['name'], 'slot' => 0);
                }
            }
        }
        $result = legion_moyklass_export_attendance($coach, $date, $payments, $peopleOverride);
        echo json_encode(array(
            'success' => true,
            'coach' => $coach,
            'moyklass' => $result,
        ), JSON_UNESCAPED_UNICODE);
        exit;
    }

    http_response_code(400);
    echo json_encode(array('error' => 'Неизвестное действие: ' . $action), JSON_UNESCAPED_UNICODE);
} catch (InvalidArgumentException $e) {
    http_response_code(400);
    echo json_encode(array('error' => $e->getMessage()), JSON_UNESCAPED_UNICODE);
} catch (Exception $e) {
    http_response_code(500);
    echo json_encode(array('error' => $e->getMessage()), JSON_UNESCAPED_UNICODE);
}
