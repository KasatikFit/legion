<?php
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');

require_once dirname(__DIR__) . '/board_lib.php';
require_once dirname(__DIR__) . '/coach_auth_lib.php';
require_once dirname(__DIR__) . '/moyklass_lib.php';

$coach = isset($_GET['coach']) ? (string) $_GET['coach'] : '';

try {
    $payload = null;
    if ($_SERVER['REQUEST_METHOD'] === 'POST') {
        $payload = json_decode(file_get_contents('php://input'), true);
        if (!is_array($payload)) {
            throw new InvalidArgumentException('Неверный JSON');
        }
        if ($coach === '' && !empty($payload['coach'])) {
            $coach = (string) $payload['coach'];
        }
    }
    if ($coach === '') {
        $coach = legion_board_trial_coach();
    }
    $coach = legion_board_assert_trial_coach($coach);

    if ($_SERVER['REQUEST_METHOD'] === 'GET') {
        legion_coach_require_auth_json($coach);
        $date = isset($_GET['date']) ? (string) $_GET['date'] : legion_board_today();
        $families = legion_board_families_load($coach);
        $subTypes = legion_moyklass_subscription_types_load();
        echo json_encode(array(
            'success' => true,
            'attendance' => legion_board_attendance_for_date($coach, $date),
            'families' => $families['families'],
            'moyklassConfigured' => legion_moyklass_configured(),
            'moyklassClassId' => legion_moyklass_primary_class_id(),
            'moyklassSlots' => legion_moyklass_config()['classIdsBySlot'],
            'moyklassSubscriptionTypes' => isset($subTypes['types']) ? $subTypes['types'] : array(),
            'moyklassSubscriptionTypesMeta' => array(
                'source' => isset($subTypes['source']) ? $subTypes['source'] : '',
                'savedAt' => isset($subTypes['savedAt']) ? $subTypes['savedAt'] : '',
            ),
        ), JSON_UNESCAPED_UNICODE);
        exit;
    }

    if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
        http_response_code(405);
        echo json_encode(array('error' => 'Метод не поддерживается'), JSON_UNESCAPED_UNICODE);
        exit;
    }

    legion_coach_require_auth_json($coach);

    $action = isset($payload['action']) ? (string) $payload['action'] : 'export';
    $date = isset($payload['date']) ? (string) $payload['date'] : legion_board_today();
    $slot = array_key_exists('slot', $payload) ? $payload['slot'] : null;

    if ($action === 'add_family') {
        $names = isset($payload['names']) && is_array($payload['names'])
            ? $payload['names']
            : array();
        $saved = legion_board_families_add($coach, $names);
        echo json_encode(array(
            'success' => true,
            'families' => $saved['families'],
        ), JSON_UNESCAPED_UNICODE);
        exit;
    }

    if ($action === 'remove_family') {
        $index = isset($payload['index']) ? $payload['index'] : -1;
        $saved = legion_board_families_remove($coach, $index);
        echo json_encode(array(
            'success' => true,
            'families' => $saved['families'],
        ), JSON_UNESCAPED_UNICODE);
        exit;
    }

    if ($action === 'save_families') {
        // Legacy full rewrite — оставлен для совместимости; UI больше не использует.
        $families = isset($payload['families']) && is_array($payload['families'])
            ? $payload['families']
            : array();
        $saved = legion_board_families_save($coach, $families);
        echo json_encode(array(
            'success' => true,
            'families' => $saved['families'],
        ), JSON_UNESCAPED_UNICODE);
        exit;
    }

    if ($action === 'preview') {
        $result = legion_board_preview_attendance($coach, $date, $slot);
        echo json_encode(array(
            'success' => true,
            'date' => $result['date'],
            'message' => $result['message'],
            'sheetsConfigured' => $result['sheetsConfigured'],
            'athletes' => $result['athletes'],
            'families' => $result['families'],
            'results' => $result['results'],
            'preview' => $result['preview'],
            'previewSource' => isset($result['previewSource']) ? $result['previewSource'] : '',
            'attendance' => $result['attendance'],
        ), JSON_UNESCAPED_UNICODE);
        exit;
    }

    if ($action === 'import_subscriptions') {
        $rows = isset($payload['rows']) && is_array($payload['rows']) ? $payload['rows'] : null;
        $text = isset($payload['text']) ? (string) $payload['text'] : '';
        $result = legion_board_subscriptions_import($coach, $rows !== null ? $rows : $text);
        echo json_encode(array_merge(array('success' => true), $result, array(
            'state' => legion_board_build_public_state($coach),
        )), JSON_UNESCAPED_UNICODE);
        exit;
    }

    if ($action === 'import_from_sheets') {
        $result = legion_board_subscriptions_import_from_sheets($coach);
        echo json_encode(array_merge(array('success' => true), $result, array(
            'state' => legion_board_build_public_state($coach),
        )), JSON_UNESCAPED_UNICODE);
        exit;
    }

    if ($action === 'moyklass_preview') {
        $result = legion_moyklass_preview_attendance($coach, $date);
        // После длинных запросов к МойКласс MySQL мог отвалиться
        if (function_exists('legion_pilot_db_ensure_alive')) {
            legion_pilot_db_ensure_alive();
        }
        echo json_encode(array(
            'success' => true,
            'moyklass' => $result,
        ), JSON_UNESCAPED_UNICODE);
        exit;
    }

    if ($action === 'moyklass_export') {
        http_response_code(403);
        echo json_encode(array(
            'error' => 'Занос и продажи в МойКласс — только через суперадминку (/admin/ → МойКласс)',
        ), JSON_UNESCAPED_UNICODE);
        exit;
    }

    if ($action === 'moyklass_sync_subs') {
        $result = legion_moyklass_sync_subscriptions($coach);
        if (function_exists('legion_pilot_db_ensure_alive')) {
            legion_pilot_db_ensure_alive();
        }
        echo json_encode(array(
            'success' => true,
            'subscriptions' => $result,
            'state' => legion_board_build_public_state($coach),
        ), JSON_UNESCAPED_UNICODE);
        exit;
    }

    if ($action === 'moyklass_sync_sub_types') {
        $saved = legion_moyklass_sync_subscription_types();
        echo json_encode(array(
            'success' => true,
            'moyklassSubscriptionTypes' => isset($saved['types']) ? $saved['types'] : array(),
            'message' => 'Виды абонементов: ' . count(isset($saved['types']) ? $saved['types'] : array()),
            'savedAt' => isset($saved['savedAt']) ? $saved['savedAt'] : '',
        ), JSON_UNESCAPED_UNICODE);
        exit;
    }

    if ($action === 'moyklass_sell_subs') {
        http_response_code(403);
        echo json_encode(array(
            'error' => 'Продажа абонементов в МойКласс — только через суперадминку (/admin/ → МойКласс)',
        ), JSON_UNESCAPED_UNICODE);
        exit;
    }

    if ($action === 'moyklass_save_slots') {
        $slots = isset($payload['slots']) && is_array($payload['slots']) ? $payload['slots'] : array();
        $saved = legion_moyklass_save_slot_map($slots);
        $cid = isset($saved['classId']) ? (int) $saved['classId'] : 0;
        echo json_encode(array(
            'success' => true,
            'moyklassClassId' => $cid,
            'moyklassSlots' => $saved,
            'message' => 'Группа Касаткина (19:00) classId=' . $cid
                . ' — в неё идут отметки со слотов 17/18/19',
        ), JSON_UNESCAPED_UNICODE);
        exit;
    }

    if ($action === 'moyklass_save_managers') {
        $rawIds = isset($payload['managerIds']) && is_array($payload['managerIds'])
            ? $payload['managerIds']
            : array();
        if (!count($rawIds) && isset($payload['managerId'])) {
            $rawIds = array($payload['managerId']);
        }
        $saved = legion_moyklass_save_manager_ids($rawIds);
        echo json_encode(array(
            'success' => true,
            'managerIds' => $saved,
            'message' => count($saved)
                ? ('Привязан менеджер Касаткина: ' . implode(',', $saved) . ' — теперь «Показать группы» покажет только его')
                : 'Фильтр менеджеров сброшен',
        ), JSON_UNESCAPED_UNICODE);
        exit;
    }

    if ($action === 'moyklass_links') {
        $overview = legion_moyklass_links_overview($coach);
        if (function_exists('legion_pilot_db_ensure_alive')) {
            legion_pilot_db_ensure_alive();
        }
        echo json_encode(array(
            'success' => true,
            'linksOverview' => $overview,
            'message' => isset($overview['message']) ? $overview['message'] : 'Связки загружены',
        ), JSON_UNESCAPED_UNICODE);
        exit;
    }

    if ($action === 'moyklass_link_user') {
        $name = isset($payload['name']) ? trim((string) $payload['name']) : '';
        $userId = isset($payload['userId']) ? (int) $payload['userId'] : 0;
        $linked = legion_moyklass_user_map_link($coach, $name, $userId);
        $overview = null;
        try {
            $overview = legion_moyklass_links_overview($coach);
        } catch (Exception $e) {
            $overview = null;
        }
        $preview = null;
        if (!empty($payload['withPreview'])) {
            try {
                $preview = legion_moyklass_preview_attendance($coach, $date);
            } catch (Exception $e) {
                $preview = null;
            }
        }
        if (function_exists('legion_pilot_db_ensure_alive')) {
            legion_pilot_db_ensure_alive();
        }
        $mkName = '';
        if ($overview && !empty($overview['mkUsers'])) {
            foreach ($overview['mkUsers'] as $u) {
                if ((int) $u['id'] === $userId) {
                    $mkName = $u['name'];
                    break;
                }
            }
        }
        echo json_encode(array(
            'success' => true,
            'link' => $linked,
            'linksOverview' => $overview,
            'moyklass' => $preview,
            'message' => 'Связка: ' . $name . ' → ' . ($mkName !== '' ? $mkName : ('#' . $userId)),
        ), JSON_UNESCAPED_UNICODE);
        exit;
    }

    if ($action === 'moyklass_unlink_user') {
        $name = isset($payload['name']) ? trim((string) $payload['name']) : '';
        $unlinked = legion_moyklass_user_map_unlink($coach, $name);
        $overview = null;
        try {
            $overview = legion_moyklass_links_overview($coach);
        } catch (Exception $e) {
            $overview = null;
        }
        if (function_exists('legion_pilot_db_ensure_alive')) {
            legion_pilot_db_ensure_alive();
        }
        echo json_encode(array(
            'success' => true,
            'unlink' => $unlinked,
            'linksOverview' => $overview,
            'message' => 'Связка снята: ' . $name,
        ), JSON_UNESCAPED_UNICODE);
        exit;
    }

    if ($action !== 'export') {
        throw new InvalidArgumentException('Неизвестное действие');
    }

    $marks = isset($payload['marks']) && is_array($payload['marks']) ? $payload['marks'] : null;
    $result = legion_board_export_attendance($coach, $slot, $date, $marks);

    echo json_encode(array(
        'success' => true,
        'export' => $result['export'],
        'attendance' => $result['attendance'],
        'athletes' => $result['athletes'],
        'marks' => $result['marks'],
        'results' => $result['results'],
        'families' => $result['families'],
        'subscriptions' => isset($result['subscriptions']) ? $result['subscriptions'] : null,
        'state' => legion_board_build_public_state($coach),
    ), JSON_UNESCAPED_UNICODE);
} catch (InvalidArgumentException $e) {
    http_response_code(400);
    echo json_encode(array('error' => $e->getMessage()), JSON_UNESCAPED_UNICODE);
} catch (Exception $e) {
    http_response_code(500);
    echo json_encode(array('error' => $e->getMessage()), JSON_UNESCAPED_UNICODE);
}
