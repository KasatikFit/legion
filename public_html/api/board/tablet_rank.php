<?php
/**
 * Отметка ранга с планшета /checkin — без логина, только trial-coach (kasatkin).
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
$markIndex = isset($payload['markIndex']) ? $payload['markIndex'] : null;
$value = isset($payload['value']) ? $payload['value'] : 0;

try {
    $coach = legion_board_assert_trial_coach($coach);
    $data = legion_pilot_update_rank_mark($name, $markIndex, $value, $coach, $athleteId);
    legion_board_notify_rank($coach, $name, $markIndex, $value, $athleteId);
    echo json_encode(array(
        'success' => true,
        'updatedAt' => isset($data['updatedAt']) ? $data['updatedAt'] : '',
        'rankMarks' => isset($data['lastRankMarks']) ? $data['lastRankMarks'] : array(),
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
