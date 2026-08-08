<?php
/**
 * Короткий адрес игры: /game/ → содержимое /events/move-boss/
 * Ассеты остаются по абсолютным путям /events/move-boss/...
 */
$gameIndex = dirname(__DIR__) . '/events/move-boss/index.html';
if (!is_file($gameIndex)) {
    http_response_code(404);
    header('Content-Type: text/plain; charset=utf-8');
    echo 'Игра не найдена';
    exit;
}

header('Content-Type: text/html; charset=utf-8');
readfile($gameIndex);
