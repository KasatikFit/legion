<?php
/**
 * Просмотр групп/занятий МойКласс (только авторизованный тренер, trial kasatkin).
 */
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');

require_once dirname(__DIR__) . '/board_lib.php';
require_once dirname(__DIR__) . '/coach_auth_lib.php';
require_once dirname(__DIR__) . '/moyklass_lib.php';

$coach = isset($_GET['coach']) ? (string) $_GET['coach'] : legion_board_trial_coach();

try {
    $coach = legion_board_assert_trial_coach($coach);
    legion_coach_require_auth_json($coach);

    $days = isset($_GET['days']) ? (int) $_GET['days'] : 3;
    if ($days < 0) {
        $days = 0;
    }
    if ($days > 14) {
        $days = 14;
    }

    $probe = legion_moyklass_probe($days);
    echo json_encode(array_merge(array('success' => true), $probe), JSON_UNESCAPED_UNICODE);
} catch (InvalidArgumentException $e) {
    http_response_code(400);
    echo json_encode(array('error' => $e->getMessage()), JSON_UNESCAPED_UNICODE);
} catch (Exception $e) {
    http_response_code(500);
    echo json_encode(array('error' => $e->getMessage()), JSON_UNESCAPED_UNICODE);
}
