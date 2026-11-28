<?php
require_once dirname(__DIR__) . '/legion-version.php';
$legionVer = legion_asset_version();
$pageTitle = 'Кабинет родителя — Легион Силы';
?>
<!DOCTYPE html>
<html lang="ru">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
    <meta name="theme-color" content="#c8102e">
    <title><?php echo htmlspecialchars($pageTitle, ENT_QUOTES, 'UTF-8'); ?></title>
    <link rel="icon" href="/images/legion-logo.png">
    <?php require dirname(__DIR__) . '/legion-head-fonts.php'; ?>
    <link rel="stylesheet" href="/css/legion.css?v=<?php echo (int) $legionVer; ?>">
    <link rel="stylesheet" href="/css/parent.css?v=<?php echo (int) $legionVer; ?>">
</head>
<body class="parent-page">
    <div class="parent-shell" id="parent-app">
        <header class="parent-top">
            <img src="/images/legion-logo.png" alt="" class="parent-logo" width="40" height="40">
            <div>
                <p class="parent-eyebrow" id="parent-eyebrow">Кабинет родителя</p>
                <h1 class="parent-title">Кабинет родителя</h1>
            </div>
        </header>
        <main id="parent-main" class="parent-main">
            <p class="parent-loading">Загрузка…</p>
        </main>
    </div>
    <script src="/js/legion-parent.js?v=<?php echo (int) $legionVer; ?>" defer></script>
</body>
</html>
