<?php
require_once __DIR__ . '/_bootstrap.php';

$ctx = legion_parent_require_auth_json(false);
$auth = $ctx['auth'];
$pdo = $ctx['pdo'];

try {
    legion_parent_sync_kasatkin_ledger(false);
} catch (Exception $e) {
    // keep last cached finance
}

$finance = legion_parent_finance_for_athlete($pdo, $auth['coachSlug'], $auth['athleteId']);
$days = legion_parent_ledger_days_for_athlete($pdo, $auth['coachSlug'], $auth['athleteId'], 45);
$events = legion_parent_events_for_athlete($pdo, $auth['coachSlug'], $auth['athleteId'], 25);
$sync = legion_parent_sync_meta_get($pdo, $auth['coachSlug']);

echo json_encode(array(
    'ok' => true,
    'finance' => $finance,
    'days' => $days,
    'events' => $events,
    'sync' => $sync,
), JSON_UNESCAPED_UNICODE);
