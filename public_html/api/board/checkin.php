<?php
header('Content-Type: application/json; charset=utf-8');

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    http_response_code(405);
    echo json_encode(array('error' => 'Метод не поддерживается'), JSON_UNESCAPED_UNICODE);
    exit;
}

require_once dirname(__DIR__) . '/board_lib.php';

$payload = json_decode(file_get_contents('php://input'), true);
if (!is_array($payload)) {
    http_response_code(400);
    echo json_encode(array('error' => 'Неверный JSON'), JSON_UNESCAPED_UNICODE);
    exit;
}

$coach = isset($payload['coach']) ? (string) $payload['coach'] : legion_board_trial_coach();
$athleteKey = isset($payload['athleteKey']) ? (string) $payload['athleteKey'] : '';
$name = isset($payload['name']) ? (string) $payload['name'] : '';
$athleteId = isset($payload['athleteId']) ? (int) $payload['athleteId'] : 0;
$action = isset($payload['action']) ? (string) $payload['action'] : 'in';
$slot = isset($payload['slot']) ? $payload['slot'] : null;

try {
    // Планшет /checkin и /tv coach: без сессии, только trial-coach (kasatkin)
    $coach = legion_board_assert_trial_coach($coach);

    $dataset = legion_pilot_dataset_for_api($coach, array(
        'includeArchivedList' => false,
        'includeHistory' => false,
        'includeAchievements' => false,
        'recomputeAchievements' => false,
    ));
    $athletes = isset($dataset['athletes']) ? $dataset['athletes'] : array();
    $athlete = legion_board_find_athlete(
        $athletes,
        $athleteKey !== '' ? $athleteKey : ($athleteId ? ('id:' . $athleteId) : ''),
        $name
    );
    if (!$athlete) {
        throw new InvalidArgumentException('Спортсмен не найден в группе');
    }

    $key = legion_board_athlete_key($athlete);
    $before = legion_board_load($coach);
    $wasPresent = isset($before['present'][$key]);
    legion_board_checkin($coach, $key, $athlete['name'], $action, $slot);

    $subBump = null;
    // +1 к абонементу при первой отметке «in» за день (2/8 → 3/8)
    if ($action !== 'out' && !$wasPresent) {
        try {
            $subBump = legion_board_subscriptions_bump_on_checkin(
                $coach,
                isset($athlete['id']) ? (int) $athlete['id'] : 0,
                $athlete['name']
            );
        } catch (Exception $e) {
            $subBump = array('ok' => false, 'reason' => $e->getMessage());
        }
    }

    echo json_encode(array(
        'success' => true,
        'subscription' => $subBump,
        'state' => legion_board_build_public_state($coach),
    ), JSON_UNESCAPED_UNICODE);
} catch (InvalidArgumentException $e) {
    http_response_code(400);
    echo json_encode(array('error' => $e->getMessage()), JSON_UNESCAPED_UNICODE);
} catch (Exception $e) {
    http_response_code(500);
    echo json_encode(array('error' => $e->getMessage()), JSON_UNESCAPED_UNICODE);
}
