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
$action = isset($payload['action']) ? (string) $payload['action'] : '';

try {
    $coach = legion_board_assert_trial_coach($coach);
    legion_coach_require_auth_json($coach);

    if ($action === 'setSession') {
        $mode = isset($payload['slotMode']) ? (string) $payload['slotMode'] : 'auto';
        $slot = isset($payload['activeSlot']) ? $payload['activeSlot'] : null;
        legion_board_set_session($coach, $mode, $slot);
    } elseif ($action === 'setAthleteSlot') {
        $key = isset($payload['athleteKey']) ? (string) $payload['athleteKey'] : '';
        $slot = array_key_exists('slot', $payload) ? $payload['slot'] : null;
        legion_board_set_athlete_slot($coach, $key, $slot);
    } else {
        throw new InvalidArgumentException('Неизвестное действие');
    }

    echo json_encode(array(
        'success' => true,
        'state' => legion_board_build_public_state($coach),
    ), JSON_UNESCAPED_UNICODE);
} catch (InvalidArgumentException $e) {
    http_response_code(400);
    echo json_encode(array('error' => $e->getMessage()), JSON_UNESCAPED_UNICODE);
} catch (Exception $e) {
    http_response_code(500);
    echo json_encode(array('error' => $e->getMessage()), JSON_UNESCAPED_UNICODE);
}
