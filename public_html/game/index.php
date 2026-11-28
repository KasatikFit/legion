<?php
/**
 * Короткий адрес игры: /game/ → содержимое /events/move-boss/
 * Ассеты остаются по абсолютным путям /events/move-boss/...
 * Иконки для «На экран Домой» — под /game/ (красивая иконка шлема).
 */
$gameIndex = dirname(__DIR__) . '/events/move-boss/index.html';
if (!is_file($gameIndex)) {
    http_response_code(404);
    header('Content-Type: text/plain; charset=utf-8');
    echo 'Игра не найдена';
    exit;
}

$html = file_get_contents($gameIndex);
if ($html === false) {
    http_response_code(500);
    header('Content-Type: text/plain; charset=utf-8');
    echo 'Не удалось прочитать игру';
    exit;
}

$headIcons = <<<'HTML'
    <link rel="icon" type="image/png" sizes="32x32" href="/game/favicon.png" />
    <link rel="icon" type="image/png" sizes="192x192" href="/game/app-icon-192.png" />
    <link rel="icon" type="image/png" sizes="512x512" href="/game/app-icon-512.png" />
    <link rel="apple-touch-icon" href="/game/apple-touch-icon.png" />
    <link rel="apple-touch-icon" sizes="180x180" href="/game/app-icon-180.png" />
    <link rel="manifest" href="/game/manifest.webmanifest" />
    <meta name="apple-mobile-web-app-capable" content="yes" />
    <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />
    <meta name="apple-mobile-web-app-title" content="Легион Силы" />
    <meta name="application-name" content="Легион Силы · Арена" />
    <meta name="mobile-web-app-capable" content="yes" />
    <meta name="theme-color" content="#1a1410" />
HTML;

/* Убираем старые icon/manifest из сборки move-boss — ставим /game/-пути */
$html = preg_replace('/\s*<link[^>]+rel=["\'](?:icon|apple-touch-icon|manifest)["\'][^>]*>/i', '', $html);
if (stripos($html, '</head>') !== false) {
    $html = preg_replace('/<\/head>/i', $headIcons . "\n  </head>", $html, 1);
} else {
    $html = $headIcons . $html;
}

header('Content-Type: text/html; charset=utf-8');
echo $html;
