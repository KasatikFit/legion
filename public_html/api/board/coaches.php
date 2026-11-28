<?php
/**
 * Список тренеров для экрана выбора (ТВ / планшет).
 */
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');

require_once dirname(__DIR__) . '/board_lib.php';
require_once dirname(dirname(__DIR__)) . '/legion-version.php';

try {
    echo json_encode(array(
        'coaches' => legion_board_coach_picker_list(),
        'defaultCoach' => legion_board_trial_coach(),
    ), JSON_UNESCAPED_UNICODE);
} catch (Exception $e) {
    http_response_code(500);
    echo json_encode(array('error' => $e->getMessage()), JSON_UNESCAPED_UNICODE);
}
