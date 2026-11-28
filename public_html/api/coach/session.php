<?php
header('Content-Type: application/json; charset=utf-8');

require_once __DIR__ . '/_lib.php';

$coach = isset($_GET['coach']) ? (string) $_GET['coach'] : '';
try {
    $coach = legion_coach_normalize_slug($coach);
} catch (InvalidArgumentException $e) {
    http_response_code(400);
    echo json_encode(array('error' => $e->getMessage()), JSON_UNESCAPED_UNICODE);
    exit;
}

$authenticated = legion_coach_is_authenticated($coach);
echo json_encode(array(
    'authenticated' => $authenticated,
    'authConfigured' => legion_coach_auth_is_configured($coach),
    'coach' => $coach,
    'authDay' => function_exists('legion_coach_auth_today') ? legion_coach_auth_today() : date('Y-m-d'),
    'authMode' => $authenticated
        ? (legion_coach_auth_token_from_request() !== '' ? 'token' : 'session')
        : 'none',
), JSON_UNESCAPED_UNICODE);
