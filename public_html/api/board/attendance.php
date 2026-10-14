<?php
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');

require_once dirname(__DIR__) . '/board_lib.php';
require_once dirname(__DIR__) . '/coach_auth_lib.php';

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
        echo json_encode(array(
            'success' => true,
            'attendance' => legion_board_attendance_for_date($coach, $date),
            'families' => $families['families'],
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
            'attendance' => $result['attendance'],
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
        'state' => legion_board_build_public_state($coach),
    ), JSON_UNESCAPED_UNICODE);
} catch (InvalidArgumentException $e) {
    http_response_code(400);
    echo json_encode(array('error' => $e->getMessage()), JSON_UNESCAPED_UNICODE);
} catch (Exception $e) {
    http_response_code(500);
    echo json_encode(array('error' => $e->getMessage()), JSON_UNESCAPED_UNICODE);
}
