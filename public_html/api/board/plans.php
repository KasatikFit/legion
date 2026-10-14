<?php
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');

require_once dirname(__DIR__) . '/board_lib.php';
require_once dirname(__DIR__) . '/coach_auth_lib.php';

$coach = isset($_GET['coach']) ? (string) $_GET['coach'] : '';
if ($coach === '' && $_SERVER['REQUEST_METHOD'] === 'POST') {
    $peek = json_decode(file_get_contents('php://input'), true);
    if (is_array($peek) && isset($peek['coach'])) {
        $coach = (string) $peek['coach'];
    }
}
if ($coach === '') {
    $coach = legion_board_trial_coach();
}

try {
    $coach = legion_board_assert_trial_coach($coach);
} catch (InvalidArgumentException $e) {
    http_response_code(400);
    echo json_encode(array('error' => $e->getMessage()), JSON_UNESCAPED_UNICODE);
    exit;
}

if ($_SERVER['REQUEST_METHOD'] === 'GET') {
    try {
        $data = legion_board_plans_load($coach);
        echo json_encode(array(
            'success' => true,
            'coach' => $coach,
            'plans' => array_values($data['plans']),
            'activePlanId' => (string) $data['activePlanId'],
            'activePlan' => legion_board_active_plan($coach),
        ), JSON_UNESCAPED_UNICODE);
    } catch (Exception $e) {
        http_response_code(500);
        echo json_encode(array('error' => $e->getMessage()), JSON_UNESCAPED_UNICODE);
    }
    exit;
}

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    http_response_code(405);
    echo json_encode(array('error' => 'Метод не поддерживается'), JSON_UNESCAPED_UNICODE);
    exit;
}

$payload = json_decode(file_get_contents('php://input'), true);
if (!is_array($payload)) {
    http_response_code(400);
    echo json_encode(array('error' => 'Неверный JSON'), JSON_UNESCAPED_UNICODE);
    exit;
}

legion_coach_require_auth_json($coach);

$action = isset($payload['action']) ? (string) $payload['action'] : 'save';

try {
    if ($action === 'delete') {
        $planId = isset($payload['id']) ? (string) $payload['id'] : '';
        $data = legion_board_delete_plan($coach, $planId);
        echo json_encode(array(
            'success' => true,
            'plans' => array_values($data['plans']),
            'activePlanId' => (string) $data['activePlanId'],
            'activePlan' => legion_board_active_plan($coach),
            'state' => legion_board_build_public_state($coach),
        ), JSON_UNESCAPED_UNICODE);
        exit;
    }

    if ($action === 'activate') {
        $planId = isset($payload['id']) ? (string) $payload['id'] : '';
        $data = legion_board_activate_plan($coach, $planId);
        echo json_encode(array(
            'success' => true,
            'plans' => array_values($data['plans']),
            'activePlanId' => (string) $data['activePlanId'],
            'activePlan' => legion_board_active_plan($coach),
            'state' => legion_board_build_public_state($coach),
        ), JSON_UNESCAPED_UNICODE);
        exit;
    }

    // save / upsert
    $result = legion_board_upsert_plan($coach, array(
        'id' => isset($payload['id']) ? (string) $payload['id'] : '',
        'date' => isset($payload['date']) ? (string) $payload['date'] : '',
        'title' => isset($payload['title']) ? (string) $payload['title'] : '',
        'text' => isset($payload['text']) ? (string) $payload['text'] : (isset($payload['planText']) ? (string) $payload['planText'] : ''),
        'activate' => !array_key_exists('activate', $payload) || !empty($payload['activate']),
    ));

    echo json_encode(array(
        'success' => true,
        'plan' => $result['plan'],
        'plans' => array_values($result['plans']),
        'activePlanId' => (string) $result['activePlanId'],
        'activePlan' => legion_board_active_plan($coach),
        'state' => legion_board_build_public_state($coach),
    ), JSON_UNESCAPED_UNICODE);
} catch (InvalidArgumentException $e) {
    http_response_code(400);
    echo json_encode(array('error' => $e->getMessage()), JSON_UNESCAPED_UNICODE);
} catch (Exception $e) {
    http_response_code(500);
    echo json_encode(array('error' => $e->getMessage()), JSON_UNESCAPED_UNICODE);
}
