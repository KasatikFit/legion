<?php
require_once __DIR__ . '/_bootstrap.php';

$ctx = legion_parent_require_auth_json(false);
$auth = $ctx['auth'];
$pdo = $ctx['pdo'];

$athlete = legion_pilot_db_find_athlete_by_id($pdo, $auth['coachSlug'], $auth['athleteId']);
if (!$athlete) {
    legion_parent_api_error('Спортсмен не найден', 404);
}

// Soft sync if stale
try {
    legion_parent_sync_kasatkin_ledger(false);
} catch (Exception $e) {
    // ignore sync errors for attendance view
}

$days = legion_parent_attendance_for_athlete($auth['coachSlug'], $auth['athleteId'], $athlete['name']);
echo json_encode(array(
    'ok' => true,
    'athleteName' => $athlete['name'],
    'days' => $days,
), JSON_UNESCAPED_UNICODE);
