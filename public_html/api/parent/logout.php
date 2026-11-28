<?php
require_once __DIR__ . '/_bootstrap.php';

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    legion_parent_api_error('Метод не поддерживается', 405);
}

legion_parent_clear_auth();
echo json_encode(array('success' => true), JSON_UNESCAPED_UNICODE);
