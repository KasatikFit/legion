<?php
/**
 * Диагностика записи результатов: auth → upsert → re-read.
 * GET/POST ?coach=slug  (POST может передать athleteId/exercise/value)
 */
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');

require_once __DIR__ . '/_lib.php';

$coach = isset($_REQUEST['coach']) ? (string) $_REQUEST['coach'] : '';
try {
    $coach = legion_coach_normalize_slug($coach);
} catch (InvalidArgumentException $e) {
    http_response_code(400);
    echo json_encode(array('error' => $e->getMessage()), JSON_UNESCAPED_UNICODE);
    exit;
}

legion_coach_require_auth_json($coach);
legion_coach_api_require_mysql($coach);

$payload = array();
if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    $raw = json_decode(file_get_contents('php://input'), true);
    if (is_array($raw)) {
        $payload = $raw;
    }
}

$athleteId = isset($payload['athleteId']) ? (int) $payload['athleteId'] : (isset($_GET['athleteId']) ? (int) $_GET['athleteId'] : 0);
$exercise = isset($payload['exercise']) ? (string) $payload['exercise'] : (isset($_GET['exercise']) ? (string) $_GET['exercise'] : 'pull');
$doWrite = !empty($payload['write']) || (isset($_GET['write']) && $_GET['write'] === '1');

$out = array(
    'coach' => $coach,
    'dbEnabled' => function_exists('legion_pilot_db_enabled') && legion_pilot_db_enabled(),
    'hasUpsertResult' => function_exists('legion_pilot_db_upsert_result'),
    'hasUpsertMarks' => function_exists('legion_pilot_db_upsert_marks'),
    'pilotLibMtime' => @filemtime(dirname(__DIR__) . '/pilot_lib.php'),
    'pilotDbLibMtime' => @filemtime(dirname(__DIR__) . '/pilot_db_lib.php'),
    'assetVersion' => function_exists('legion_asset_version') ? legion_asset_version() : null,
);

try {
    $pdo = legion_pilot_db_pdo();
    if (!$pdo) {
        throw new RuntimeException('PDO недоступен');
    }
    $out['storage'] = legion_pilot_db_storage_label();
    $out['metaUpdatedAt'] = legion_pilot_db_meta_get($pdo, 'updated_at', '', $coach);

    if ($athleteId <= 0) {
        $stmt = $pdo->prepare(
            'SELECT id, name FROM pilot_athletes WHERE coach_slug = ? AND archived_at IS NULL ORDER BY id ASC LIMIT 1'
        );
        $stmt->execute(array($coach));
        $row = $stmt->fetch();
        if ($row) {
            $athleteId = (int) $row['id'];
            $out['probeAthleteName'] = $row['name'];
        }
    } else {
        $found = legion_pilot_db_find_athlete_by_id($pdo, $coach, $athleteId);
        if ($found) {
            $out['probeAthleteName'] = $found['name'];
        }
    }
    $out['probeAthleteId'] = $athleteId;
    $out['probeExercise'] = $exercise;

    if ($athleteId <= 0) {
        throw new RuntimeException('Нет спортсмена для пробы');
    }

    $before = legion_pilot_db_get_result($pdo, $athleteId, $exercise);
    $out['before'] = $before;

    if ($doWrite) {
        $target = isset($payload['value']) && is_numeric($payload['value'])
            ? (float) $payload['value']
            : ($before + 1);
        if ($target < 0) {
            $target = 0;
        }
        $saved = legion_pilot_update_result(
            isset($out['probeAthleteName']) ? $out['probeAthleteName'] : '',
            $exercise,
            $target,
            $coach,
            $athleteId
        );
        $after = legion_pilot_db_get_result($pdo, $athleteId, $exercise);
        $out['wrote'] = true;
        $out['target'] = $target;
        $out['after'] = $after;
        $out['ok'] = abs($after - $target) <= 0.0001;
        $out['updatedAt'] = isset($saved['updatedAt']) ? $saved['updatedAt'] : null;
        $out['persist'] = isset($saved['persist']) ? $saved['persist'] : null;
        $out['metaUpdatedAtAfter'] = legion_pilot_db_meta_get($pdo, 'updated_at', '', $coach);
    } else {
        $out['wrote'] = false;
        $out['hint'] = 'Передайте write=1 (GET) или {"write":true,"athleteId":…,"exercise":"pull","value":11} (POST) для тестовой записи';
    }
} catch (Exception $e) {
    http_response_code(500);
    $out['error'] = $e->getMessage();
}

echo json_encode($out, JSON_UNESCAPED_UNICODE);
