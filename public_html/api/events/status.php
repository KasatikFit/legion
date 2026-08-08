<?php
/**
 * Диагностика рейтинга Move Boss — открой в браузере:
 * /api/events/status.php
 */
require_once __DIR__ . '/_lib.php';

$pdo = legion_mb_pdo();
$cols = legion_mb_player_columns($pdo, true);

$needed = array('lifetime_reps', 'lifetime_pushup_reps', 'lifetime_squat_reps', 'coins', 'gems');
$colStatus = array();
foreach ($needed as $c) {
    $colStatus[$c] = !empty($cols[$c]);
}

$playerCount = 0;
$withReps = 0;
$top = array();
try {
    $playerCount = (int) $pdo->query('SELECT COUNT(*) FROM legion_mb_players')->fetchColumn();
    $withReps = (int) $pdo->query('SELECT COUNT(*) FROM legion_mb_players WHERE lifetime_reps > 0')->fetchColumn();
    $select = 'nickname, lifetime_reps';
    if (!empty($cols['lifetime_pushup_reps'])) {
        $select .= ', lifetime_pushup_reps';
    }
    if (!empty($cols['lifetime_squat_reps'])) {
        $select .= ', lifetime_squat_reps';
    }
    $stmt = $pdo->query(
        "SELECT $select FROM legion_mb_players ORDER BY lifetime_reps DESC, nickname ASC LIMIT 10"
    );
    $top = $stmt ? $stmt->fetchAll(PDO::FETCH_ASSOC) : array();
} catch (Exception $e) {
    legion_mb_fail(500, 'Ошибка чтения игроков: ' . $e->getMessage());
}

$runsCount = 0;
try {
    $runsCount = (int) $pdo->query('SELECT COUNT(*) FROM legion_mb_runs')->fetchColumn();
} catch (Exception $e) {
    $runsCount = -1;
}

legion_mb_ok(array(
    'success' => true,
    'columns' => $colStatus,
    'players' => $playerCount,
    'playersWithReps' => $withReps,
    'runs' => $runsCount,
    'top' => $top,
    'hint' => $withReps === 0
        ? 'В БД у всех lifetime_reps = 0. Нужно войти в аккаунт в игре и нажать «Синхронизировать» на вкладке Рейтинг — локальные повторы уйдут на сервер.'
        : 'Данные на сервере есть. Если в игре пусто — обнови кэш (жёсткое обновление страницы) или проверь, что задеплоен свежий game.js.',
));
