<?php
require_once __DIR__ . '/_bootstrap.php';

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    legion_parent_api_error('Метод не поддерживается', 405);
}

$ctx = legion_parent_require_auth_json(true);
$body = legion_parent_json_body();
$current = isset($body['currentPassword']) ? (string) $body['currentPassword'] : '';
$next = isset($body['newPassword']) ? (string) $body['newPassword'] : '';

$account = $ctx['account'];
$pdo = $ctx['pdo'];

if (!password_verify($current, $account['passwordHash'])) {
    legion_parent_api_error('Неверный текущий пароль', 403);
}

try {
    legion_parent_validate_new_password($next);
} catch (InvalidArgumentException $e) {
    legion_parent_api_error($e->getMessage(), 400);
}

legion_parent_set_password($pdo, $account['id'], $next, false);
echo json_encode(array('success' => true, 'mustChangePassword' => false), JSON_UNESCAPED_UNICODE);
