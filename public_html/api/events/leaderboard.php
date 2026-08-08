<?php
require_once __DIR__ . '/_lib.php';

if ($_SERVER['REQUEST_METHOD'] !== 'GET') {
    legion_mb_fail(405, 'Метод не поддерживается');
}

$limit = isset($_GET['limit']) ? (int) $_GET['limit'] : 50;
if ($limit < 1) {
    $limit = 1;
}
if ($limit > 100) {
    $limit = 100;
}

$board = isset($_GET['board']) ? strtolower(trim((string) $_GET['board'])) : 'overall';
if ($board !== 'pushup' && $board !== 'squat') {
    $board = 'overall';
}

$pdo = legion_mb_pdo();
$hasPushup = legion_mb_has_col($pdo, 'lifetime_pushup_reps');
$hasSquat = legion_mb_has_col($pdo, 'lifetime_squat_reps');

$orderCol = 'lifetime_reps';
if ($board === 'pushup' && $hasPushup) {
    $orderCol = 'lifetime_pushup_reps';
} elseif ($board === 'squat' && $hasSquat) {
    $orderCol = 'lifetime_squat_reps';
}

$select = 'nickname, display_name, lifetime_reps, streak_days';
if ($hasPushup) {
    $select .= ', lifetime_pushup_reps';
}
if ($hasSquat) {
    $select .= ', lifetime_squat_reps';
}

try {
    $stmt = $pdo->query(
        "SELECT $select
         FROM legion_mb_players
         ORDER BY $orderCol DESC, nickname ASC
         LIMIT " . $limit
    );
    $rows = $stmt->fetchAll(PDO::FETCH_ASSOC);
} catch (Exception $e) {
    legion_mb_fail(
        500,
        'Нет таблиц Move Boss. Выполните api/migrations/events_mysql.sql'
    );
}

$list = array();
$rank = 1;
foreach ($rows as $row) {
    $lifetime = (int) $row['lifetime_reps'];
    $pushup = $hasPushup ? (int) $row['lifetime_pushup_reps'] : 0;
    $squat = $hasSquat ? (int) $row['lifetime_squat_reps'] : 0;
    if ($pushup + $squat < $lifetime) {
        $pushup = max($pushup, $lifetime - $squat);
    }
    if ($board === 'pushup') {
        $reps = $hasPushup ? $pushup : $lifetime;
    } elseif ($board === 'squat') {
        $reps = $hasSquat ? $squat : 0;
    } else {
        $reps = $lifetime;
    }
    $list[] = array(
        'rank' => $rank++,
        'nickname' => $row['nickname'],
        'displayName' => $row['display_name'] !== '' ? $row['display_name'] : $row['nickname'],
        'lifetimeReps' => $lifetime,
        'pushupReps' => $pushup,
        'squatReps' => $squat,
        'reps' => $reps,
        'streakDays' => (int) $row['streak_days'],
        'board' => $board,
    );
}

legion_mb_ok(array('success' => true, 'board' => $board, 'leaders' => $list));
