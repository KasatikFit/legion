<?php
require_once __DIR__ . '/_bootstrap.php';
require_once dirname(__DIR__) . '/coach_auth_lib.php';

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    legion_parent_api_error('Метод не поддерживается', 405);
}

$body = legion_parent_json_body();
$force = !isset($body['force']) || !empty($body['force']);

$parent = legion_parent_auth_payload();
if ($parent) {
    legion_parent_require_auth_json(false);
} elseif (!legion_coach_is_authenticated(legion_parent_coach_slug())) {
    legion_parent_api_error('Требуется вход', 401);
}

try {
    $result = legion_parent_sync_kasatkin_ledger($force);
    echo json_encode($result, JSON_UNESCAPED_UNICODE);
} catch (Exception $e) {
    legion_parent_api_error($e->getMessage(), 503);
}
