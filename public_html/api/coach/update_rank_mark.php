<?php
header('Content-Type: application/json; charset=utf-8');

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    http_response_code(405);
    echo json_encode(array('error' => 'Метод не поддерживается'), JSON_UNESCAPED_UNICODE);
    exit;
}

require_once __DIR__ . '/_lib.php';

$payload = json_decode(file_get_contents('php://input'), true);
if (!is_array($payload)) {
    http_response_code(400);
    echo json_encode(array('error' => 'Неверный JSON'), JSON_UNESCAPED_UNICODE);
    exit;
}

$coach = isset($payload['coach']) ? (string) $payload['coach'] : '';
try {
    $coach = legion_coach_normalize_slug($coach);
} catch (InvalidArgumentException $e) {
    http_response_code(400);
    echo json_encode(array('error' => $e->getMessage()), JSON_UNESCAPED_UNICODE);
    exit;
}

legion_coach_require_auth_json($coach);

$name = isset($payload['name']) ? (string) $payload['name'] : '';
$athleteId = legion_pilot_payload_athlete_id($payload);
$markIndex = isset($payload['markIndex']) ? $payload['markIndex'] : null;
$value = isset($payload['value']) ? $payload['value'] : 0;

try {
    $data = legion_pilot_update_rank_mark($name, $markIndex, $value, $coach, $athleteId);
    require_once dirname(__DIR__) . '/board_lib.php';
    legion_board_notify_rank($coach, $name, $markIndex, $value, $athleteId);
    echo json_encode(array(
        'success' => true,
        'updatedAt' => $data['updatedAt'],
        'rankMarks' => isset($data['lastRankMarks']) ? $data['lastRankMarks'] : array(),
        'persist' => isset($data['persist']) ? $data['persist'] : 'dataset',
        'athleteId' => isset($data['athleteId']) ? (int) $data['athleteId'] : 0,
    ), JSON_UNESCAPED_UNICODE);
} catch (InvalidArgumentException $e) {
    http_response_code(400);
    echo json_encode(array('error' => $e->getMessage()), JSON_UNESCAPED_UNICODE);
} catch (Exception $e) {
    http_response_code(500);
    echo json_encode(array('error' => $e->getMessage()), JSON_UNESCAPED_UNICODE);
}
