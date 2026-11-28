<?php
require_once __DIR__ . '/_bootstrap.php';
require_once dirname(__DIR__) . '/coach_auth_lib.php';

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    legion_parent_api_error('Метод не поддерживается', 405);
}

$body = legion_parent_json_body();
$coach = isset($body['coach']) ? (string) $body['coach'] : legion_parent_coach_slug();
try {
    $coach = legion_parent_assert_coach($coach);
} catch (InvalidArgumentException $e) {
    legion_parent_api_error($e->getMessage(), 400);
}

legion_coach_require_auth_json($coach);

$resetId = isset($body['id']) ? (int) $body['id'] : 0;
$approve = !empty($body['approve']);

try {
    $result = legion_parent_decide_reset($coach, $resetId, $approve);
    echo json_encode($result, JSON_UNESCAPED_UNICODE);
} catch (InvalidArgumentException $e) {
    legion_parent_api_error($e->getMessage(), 400);
} catch (Exception $e) {
    legion_parent_api_error($e->getMessage(), 503);
}
