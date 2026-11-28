<?php
/**
 * Ввод результата с планшета /checkin — без логина, только trial-coach (kasatkin).
 */
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    http_response_code(405);
    echo json_encode(array('error' => 'Метод не поддерживается'), JSON_UNESCAPED_UNICODE);
    exit;
}

require_once dirname(__DIR__) . '/board_lib.php';
require_once dirname(__DIR__) . '/pilot_lib.php';

$payload = json_decode(file_get_contents('php://input'), true);
if (!is_array($payload)) {
    http_response_code(400);
    echo json_encode(array('error' => 'Неверный JSON'), JSON_UNESCAPED_UNICODE);
    exit;
}

$coach = isset($payload['coach']) ? (string) $payload['coach'] : legion_board_trial_coach();
$name = isset($payload['name']) ? (string) $payload['name'] : '';
$athleteId = legion_pilot_payload_athlete_id($payload);
$exercise = isset($payload['exercise']) ? (string) $payload['exercise'] : '';
$value = isset($payload['value']) ? $payload['value'] : null;

try {
    $coach = legion_board_assert_trial_coach($coach);
    $data = legion_pilot_update_result($name, $exercise, $value, $coach, $athleteId);
    $prev = isset($data['previousValue']) ? $data['previousValue'] : null;
    legion_board_notify_result($coach, $name, $exercise, $value, $athleteId, $prev);
    echo json_encode(array(
        'success' => true,
        'updatedAt' => isset($data['updatedAt']) ? $data['updatedAt'] : '',
        'verifiedValue' => isset($data['verifiedValue']) ? $data['verifiedValue'] : null,
        'persist' => isset($data['persist']) ? $data['persist'] : 'point-upsert',
        'athleteId' => isset($data['athleteId']) ? (int) $data['athleteId'] : 0,
        'state' => legion_board_build_public_state($coach),
    ), JSON_UNESCAPED_UNICODE);
} catch (InvalidArgumentException $e) {
    http_response_code(400);
    echo json_encode(array('error' => $e->getMessage()), JSON_UNESCAPED_UNICODE);
} catch (Exception $e) {
    http_response_code(500);
    echo json_encode(array('error' => $e->getMessage()), JSON_UNESCAPED_UNICODE);
}
