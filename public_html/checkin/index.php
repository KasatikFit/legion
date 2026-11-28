<?php
/**
 * Планшет самоотметки — группа Касаткина.
 * /checkin/ — без логина: отметка, результаты, ранги, рейтинг зала, общий рейтинг.
 */
require_once dirname(__DIR__) . '/api/board_lib.php';
require_once dirname(__DIR__) . '/legion-version.php';

$coachSlug = legion_board_trial_coach();
$coachMeta = legion_coach_meta($coachSlug);
$legionVer = legion_asset_version();
$pageTitle = 'Отметка · ' . $coachMeta['name'];
?>
<!DOCTYPE html>
<html lang="ru">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover, maximum-scale=1">
    <meta name="theme-color" content="#f4f5f7">
    <meta name="apple-mobile-web-app-capable" content="yes">
    <meta name="mobile-web-app-capable" content="yes">
    <title><?php echo htmlspecialchars($pageTitle, ENT_QUOTES, 'UTF-8'); ?></title>
    <link rel="icon" href="/images/legion-logo.png">
    <?php require dirname(__DIR__) . '/legion-head-fonts.php'; ?>
    <link rel="stylesheet" href="/css/legion-checkin.css?v=<?php echo (int) $legionVer; ?>">
</head>
<body class="lci-body" data-coach="<?php echo htmlspecialchars($coachSlug, ENT_QUOTES, 'UTF-8'); ?>">
    <div id="lci-root" class="lci-root" aria-live="polite"></div>

    <script>
    window.__lci = {
        coachSlug: <?php echo json_encode($coachSlug, JSON_UNESCAPED_UNICODE); ?>,
        coachName: <?php echo json_encode($coachMeta['name'], JSON_UNESCAPED_UNICODE); ?>,
        assetVer: <?php echo (int) $legionVer; ?>
    };
    </script>
    <script src="/js/legion-checkin.js?v=<?php echo (int) $legionVer; ?>" defer></script>
</body>
</html>
