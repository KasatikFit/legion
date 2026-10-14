<?php
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');

require_once dirname(__DIR__) . '/board_lib.php';

$coach = isset($_GET['coach']) ? (string) $_GET['coach'] : legion_board_trial_coach();

try {
    $coach = legion_board_assert_trial_coach($coach);
    echo json_encode(legion_board_build_public_state($coach), JSON_UNESCAPED_UNICODE);
} catch (InvalidArgumentException $e) {
    http_response_code(400);
    echo json_encode(array('error' => $e->getMessage()), JSON_UNESCAPED_UNICODE);
} catch (Exception $e) {
    http_response_code(500);
    echo json_encode(array('error' => $e->getMessage()), JSON_UNESCAPED_UNICODE);
}
