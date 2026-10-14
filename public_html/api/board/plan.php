<?php
header('Content-Type: application/json; charset=utf-8');

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    http_response_code(405);
    echo json_encode(array('error' => 'Метод не поддерживается'), JSON_UNESCAPED_UNICODE);
    exit;
}

require_once dirname(__DIR__) . '/board_lib.php';
require_once dirname(__DIR__) . '/coach_auth_lib.php';

$payload = json_decode(file_get_contents('php://input'), true);
if (!is_array($payload)) {
    http_response_code(400);
    echo json_encode(array('error' => 'Неверный JSON'), JSON_UNESCAPED_UNICODE);
    exit;
}

$coach = isset($payload['coach']) ? (string) $payload['coach'] : legion_board_trial_coach();
$planText = isset($payload['planText']) ? (string) $payload['planText'] : '';
$resetPresent = !empty($payload['resetPresent']);

try {
    $coach = legion_board_assert_trial_coach($coach);
    legion_coach_require_auth_json($coach);

    if ($resetPresent) {
        $slot = isset($payload['slot']) ? $payload['slot'] : null;
        legion_board_reset_present($coach, $slot);
    }
    if (array_key_exists('planText', $payload)) {
        legion_board_set_plan(
            $coach,
            $planText,
            isset($payload['title']) ? (string) $payload['title'] : '',
            isset($payload['date']) ? (string) $payload['date'] : ''
        );
    }

    $state = legion_board_build_public_state($coach);
    echo json_encode(array(
        'success' => true,
        'state' => $state,
        'plans' => isset($state['plans']) ? $state['plans'] : array(),
        'activePlanId' => isset($state['activePlanId']) ? $state['activePlanId'] : '',
        'activePlan' => isset($state['activePlan']) ? $state['activePlan'] : null,
    ), JSON_UNESCAPED_UNICODE);
} catch (InvalidArgumentException $e) {
    http_response_code(400);
    echo json_encode(array('error' => $e->getMessage()), JSON_UNESCAPED_UNICODE);
} catch (Exception $e) {
    http_response_code(500);
    echo json_encode(array('error' => $e->getMessage()), JSON_UNESCAPED_UNICODE);
}
