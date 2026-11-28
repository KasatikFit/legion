<?php
require_once __DIR__ . '/_bootstrap.php';

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    legion_parent_api_error('Метод не поддерживается', 405);
}

$body = legion_parent_json_body();
$name = isset($body['name']) ? (string) $body['name'] : '';

try {
    $result = legion_parent_request_reset($name);
    echo json_encode($result, JSON_UNESCAPED_UNICODE);
} catch (InvalidArgumentException $e) {
    legion_parent_api_error($e->getMessage(), 400);
} catch (Exception $e) {
    legion_parent_api_error($e->getMessage(), 503);
}
