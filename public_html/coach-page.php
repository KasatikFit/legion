<?php
require_once __DIR__ . '/api/coaches.php';
require_once __DIR__ . '/legion-version.php';
$coaches = legion_coaches_config();
$currentSlug = isset($LEGION_COACH_SLUG) ? $LEGION_COACH_SLUG : (isset($GLOBALS['LEGION_COACH_SLUG']) ? $GLOBALS['LEGION_COACH_SLUG'] : legion_coach_slug_from_script());
$currentCoach = isset($coaches[$currentSlug]) ? $coaches[$currentSlug] : null;
if (!$currentCoach) {
    http_response_code(404);
    echo 'Тренер не найден';
    exit;
}
$pageTitle = 'Рейтинг — ' . $currentCoach['name'];
$LEGION_PAGE = 'coach';
$legionVer = legion_asset_version();
$coachesJson = json_encode(legion_coaches_for_js(), JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
?>
<!DOCTYPE html>
<html lang="ru">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title><?php echo htmlspecialchars($pageTitle); ?></title>
    <link rel="icon" href="/images/legion-logo.png">
    <?php require __DIR__ . '/legion-head-fonts.php'; ?>
    <link rel="stylesheet" href="/css/legion.css?v=<?php echo (int)$legionVer; ?>">
</head>
<body data-legion-page="coach" data-coach-slug="<?php echo htmlspecialchars($currentSlug); ?>">
    <header class="site-header no-print">
        <img src="/images/legion-logo.png" alt="Легион Самара" class="site-logo">
        <div class="site-header-text">
            <h1><?php echo htmlspecialchars($pageTitle); ?></h1>
            <p class="site-tagline"><?php echo htmlspecialchars($currentCoach['tagline']); ?></p>
        </div>
    </header>

    <?php
    $legionNavActive = 'coach';
    $legionNavCoachSlug = $currentSlug;
    require __DIR__ . '/legion-site-nav.php';
    ?>

    <?php require __DIR__ . '/search-bar.php'; ?>

    <?php
    $legionExerciseTabsIncludeHall = false;
    $legionExerciseTabActive = 'overall';
    require __DIR__ . '/legion-exercise-tabs.php';
    ?>

    <div id="content">
        <p class="note">Загрузка рейтинга…</p>
        <noscript><p class="error">Для работы рейтинга нужен JavaScript.</p></noscript>
    </div>

    <?php require __DIR__ . '/modals-coach.php'; ?>

    <script>
    window.__legionStatus = function (msg) {
        var c = document.getElementById('content');
        if (c) c.innerHTML = '<p class="note">' + msg + '</p>';
    };
    window.__legionError = function (msg) {
        var c = document.getElementById('content');
        if (c) c.innerHTML = '<p class="error">' + msg + '</p>';
    };
    __legionStatus('Запуск страницы…');
    </script>
    <script>window.LegionCoachesFromServer = <?php echo $coachesJson; ?>;</script>
    <script src="/js/legion-config.js?v=<?php echo (int)$legionVer; ?>" defer onerror="__legionError('Не найден js/legion-config.js — залейте на сервер')"></script>
    <script src="/js/legion-core.js?v=<?php echo (int)$legionVer; ?>" defer onerror="__legionError('Не найден js/legion-core.js — залейте на сервер')"></script>
    <script src="/js/legion-ui.js?v=<?php echo (int)$legionVer; ?>" defer onerror="__legionError('Не найден js/legion-ui.js — залейте на сервер')"></script>
    <script src="/js/legion-pilot-photos.js?v=<?php echo (int)$legionVer; ?>" defer></script>
    <script src="/js/legion-athlete-print.js?v=<?php echo (int)$legionVer; ?>" defer></script>
    <script src="/js/legion-coach.js?v=<?php echo (int)$legionVer; ?>" defer onerror="__legionError('Не найден js/legion-coach.js — залейте на сервер')"></script>
    <script>
    document.addEventListener('DOMContentLoaded', function () {
        if (typeof LegionConfig === 'undefined') {
            __legionError('legion-config.js не загрузился');
            return;
        }
        if (typeof LegionCore === 'undefined') {
            __legionError('legion-core.js не загрузился');
            return;
        }
        if (typeof LegionCoachPage === 'undefined') {
            __legionError('legion-coach.js не загрузился');
            return;
        }
        try {
            if (typeof LegionCoachPage.boot === 'function') {
                LegionCoachPage.boot();
            } else {
                LegionCoachPage.init();
            }
        } catch (e) {
            __legionError('Ошибка: ' + (e.message || e));
        }
    });
    </script>

</body>
</html>
