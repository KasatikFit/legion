<?php
require_once __DIR__ . '/_bootstrap.php';

$auth = legion_parent_auth_payload();
if (!$auth) {
    echo json_encode(array('authenticated' => false), JSON_UNESCAPED_UNICODE);
    exit;
}

try {
    $pdo = legion_parent_pdo();
    $account = legion_parent_account_by_id($pdo, $auth['accountId']);
    $athlete = legion_pilot_db_find_athlete_by_id($pdo, $auth['coachSlug'], $auth['athleteId']);
} catch (Exception $e) {
    legion_parent_api_error($e->getMessage(), 503);
}

if (!$account || !$athlete) {
    legion_parent_clear_auth();
    echo json_encode(array('authenticated' => false), JSON_UNESCAPED_UNICODE);
    exit;
}

echo json_encode(array(
    'authenticated' => true,
    'coachSlug' => $auth['coachSlug'],
    'athleteId' => $auth['athleteId'],
    'athleteName' => $athlete['name'],
    'mustChangePassword' => !empty($account['mustChangePassword']),
), JSON_UNESCAPED_UNICODE);
