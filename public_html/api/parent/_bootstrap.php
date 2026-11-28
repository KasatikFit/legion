<?php
header('Content-Type: application/json; charset=utf-8');

require_once dirname(__DIR__) . '/parent_lib.php';
require_once dirname(__DIR__) . '/parent_ledger_lib.php';

function legion_parent_api_error($message, $code = 400, $extra = array()) {
    http_response_code((int) $code);
    echo json_encode(array_merge(array('error' => (string) $message), $extra), JSON_UNESCAPED_UNICODE);
    exit;
}
