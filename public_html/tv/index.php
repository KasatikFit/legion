<?php
/**
 * ТВ / планшет борд тренировки (kasatkin, zubchenko-aleksandr).
 * /tv → выбор тренера + пароль → Тренер | TV
 * /tv?mode=tv → выбор тренера → публичное табло (без пароля)
 * /tv?mode=tablet → выбор тренера + пароль → киоск планшета
 *
 * engine=modern|compat|auto (по умолчанию auto для TV):
 * клиент сам выбирает legion-tv.js или .compat.js по поддержке ?? / ?.
 */
require_once dirname(__DIR__) . '/api/board_lib.php';
require_once dirname(__DIR__) . '/api/coach_auth_lib.php';
require_once dirname(__DIR__) . '/legion-version.php';

$coachSlug = legion_board_trial_coach();
$coachMeta = legion_coach_meta($coachSlug);
$legionVer = legion_asset_version();
$authConfigured = legion_coach_auth_is_configured($coachSlug);
$boardCoaches = legion_board_coach_picker_list();
$preferMode = isset($_GET['mode']) ? strtolower(trim((string) $_GET['mode'])) : '';
$isTvKiosk = ($preferMode === 'tv');
$isTabletKiosk = ($preferMode === 'tablet');
$pageTitle = $isTabletKiosk
    ? 'Планшет · Легион силы'
    : ('ТВ · ' . $coachMeta['name']);

$engineParam = isset($_GET['engine']) ? strtolower(trim((string) $_GET['engine'])) : '';
if ($engineParam !== 'modern' && $engineParam !== 'compat' && $engineParam !== 'auto') {
    $engineParam = $isTvKiosk ? 'auto' : 'modern';
}
?>
<!DOCTYPE html>
<html lang="ru">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover">
    <meta name="theme-color" content="<?php echo $isTvKiosk ? '#101010' : '#f4f5f7'; ?>">
    <title><?php echo htmlspecialchars($pageTitle, ENT_QUOTES, 'UTF-8'); ?></title>
    <link rel="icon" href="/images/legion-logo.png">
    <?php if (!$isTvKiosk): ?>
        <?php require dirname(__DIR__) . '/legion-head-fonts.php'; ?>
    <?php endif; ?>
    <link rel="stylesheet" href="/css/legion-tv.css?v=<?php echo (int) $legionVer; ?>">
    <?php if ($isTvKiosk): ?>
    <style>
        html, body {
            margin: 0;
            background: #101010 !important;
            color: #f3ebe0;
            min-height: 100%;
            height: 100%;
            overflow: hidden;
            font-family: "Segoe UI", Roboto, Arial, sans-serif;
        }
        #ltv-boot-error {
            display: none;
            position: fixed;
            left: 50%;
            top: 18%;
            transform: translateX(-50%);
            z-index: 9999;
            box-sizing: border-box;
            padding: 32px;
            width: min(720px, 92vw);
            border: 1px solid rgba(232, 196, 120, 0.35);
            border-radius: 12px;
            background: #1a1816;
            color: #f3ebe0;
            font-size: 20px;
            line-height: 1.4;
        }
        #ltv-boot-error.is-visible { display: block; }
        #ltv-boot-error code { color: #e8c478; word-break: break-all; }
    </style>
    <?php endif; ?>
</head>
<body class="ltv-body<?php echo $isTvKiosk ? ' ltv-mode-tv' : ''; ?>" data-coach="<?php echo htmlspecialchars($coachSlug, ENT_QUOTES, 'UTF-8'); ?>">
    <div id="ltv-root" class="ltv-root" aria-live="polite"><?php if ($isTvKiosk): ?><div id="ltv-boot-loading" style="padding:28px;font-size:22px;opacity:.75">Загрузка табло…</div><?php endif; ?></div>
    <?php if ($isTvKiosk): ?>
    <div id="ltv-boot-error" role="alert"></div>
    <?php endif; ?>

    <script>
    window.__ltv = {
        coachSlug: <?php echo json_encode($coachSlug, JSON_UNESCAPED_UNICODE); ?>,
        coachName: <?php echo json_encode($coachMeta['name'], JSON_UNESCAPED_UNICODE); ?>,
        authConfigured: <?php echo $authConfigured ? 'true' : 'false'; ?>,
        boardCoaches: <?php echo json_encode($boardCoaches, JSON_UNESCAPED_UNICODE); ?>,
        preferMode: <?php echo json_encode($preferMode, JSON_UNESCAPED_UNICODE); ?>,
        enginePrefer: <?php echo json_encode($engineParam, JSON_UNESCAPED_UNICODE); ?>,
        assetVer: <?php echo (int) $legionVer; ?>
    };
    (function () {
        var ver = <?php echo (int) $legionVer; ?>;
        var prefer = <?php echo json_encode($engineParam, JSON_UNESCAPED_UNICODE); ?>;
        var isTv = <?php echo $isTvKiosk ? 'true' : 'false'; ?>;

        function showBootError(msg) {
            var el = document.getElementById('ltv-boot-error');
            if (!el) {
                if (isTv) alert(String(msg || 'Ошибка табло'));
                return;
            }
            el.className = 'is-visible';
            el.innerHTML = '<strong>Не удалось запустить табло</strong><br><code></code>';
            el.querySelector('code').textContent = String(msg || 'unknown');
        }

        function canModernSyntax() {
            try {
                return Function('return (null??1)===1 && (globalThis?.document)!=null')();
            } catch (e) {
                return false;
            }
        }

        function pickEngine() {
            if (prefer === 'compat') return 'compat';
            if (prefer === 'modern') {
                return canModernSyntax() ? 'modern' : 'compat';
            }
            // auto
            return canModernSyntax() ? 'modern' : 'compat';
        }

        var engine = pickEngine();
        window.__ltv.engine = engine;
        try {
            document.body.classList.add(engine === 'modern' ? 'ltv-engine-modern' : 'ltv-engine-compat');
        } catch (e1) {}

        if (isTv) {
            window.addEventListener('error', function (e) {
                showBootError((e && e.message) ? e.message : 'JS error');
            });
            window.addEventListener('unhandledrejection', function (e) {
                var r = e && e.reason;
                showBootError(r && r.message ? r.message : String(r || 'promise'));
            });
            setTimeout(function () {
                var root = document.getElementById('ltv-root');
                var stillLoading = document.getElementById('ltv-boot-loading');
                var hasBoard = root && root.querySelector(
                    '.ltv-display, .ltv-modes, .ltv-screen, .ltv-card, .ltv-tv, .ltv-login, .ltv-gate'
                );
                if (stillLoading || (root && !hasBoard)) {
                    showBootError(
                        'Табло не загрузилось (' + engine + '). Проверьте интернет / обновите WebView.'
                    );
                }
            }, 8000);
        }

        var file = engine === 'compat' ? 'legion-tv.compat.js' : 'legion-tv.js';
        var s = document.createElement('script');
        s.src = '/js/' + file + '?v=' + ver;
        s.async = false;
        s.onerror = function () {
            showBootError('Не загрузился файл ' + file);
        };
        document.body.appendChild(s);
    })();
    </script>
</body>
</html>
