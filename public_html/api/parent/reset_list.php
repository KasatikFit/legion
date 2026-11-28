<?php
require_once __DIR__ . '/_bootstrap.php';
require_once dirname(__DIR__) . '/coach_auth_lib.php';

$coach = isset($_GET['coach']) ? (string) $_GET['coach'] : legion_parent_coach_slug();
try {
    $coach = legion_parent_assert_coach($coach);
} catch (InvalidArgumentException $e) {
    legion_parent_api_error($e->getMessage(), 400);
}

legion_coach_require_auth_json($coach);

try {
    $list = legion_parent_list_pending_resets($coach);
    echo json_encode(array('ok' => true, 'items' => $list), JSON_UNESCAPED_UNICODE);
} catch (Exception $e) {
    legion_parent_api_error($e->getMessage(), 503);
}
