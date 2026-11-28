<?php
require_once __DIR__ . '/_bootstrap.php';

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    legion_parent_api_error('Метод не поддерживается', 405);
}

$body = legion_parent_json_body();
$name = isset($body['name']) ? (string) $body['name'] : '';
$password = isset($body['password']) ? (string) $body['password'] : '';

try {
    $result = legion_parent_login($name, $password);
    echo json_encode(array('success' => true) + $result, JSON_UNESCAPED_UNICODE);
} catch (InvalidArgumentException $e) {
    legion_parent_api_error($e->getMessage(), 403);
} catch (Exception $e) {
    legion_parent_api_error($e->getMessage(), 503);
}
