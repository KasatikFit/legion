<?php
/**
 * Рейтинг зала + общий рейтинг клуба для планшета /checkin (без логина, trial-coach).
 */
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');

require_once dirname(__DIR__) . '/board_lib.php';

$coach = isset($_GET['coach']) ? (string) $_GET['coach'] : legion_board_trial_coach();

try {
    $coach = legion_board_assert_trial_coach($coach);
    $ratings = legion_board_build_ratings($coach);
    echo json_encode(array_merge(array('ok' => true), $ratings), JSON_UNESCAPED_UNICODE);
} catch (InvalidArgumentException $e) {
    http_response_code(400);
    echo json_encode(array('error' => $e->getMessage()), JSON_UNESCAPED_UNICODE);
} catch (Exception $e) {
    http_response_code(500);
    echo json_encode(array('error' => $e->getMessage()), JSON_UNESCAPED_UNICODE);
}
