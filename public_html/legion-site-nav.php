<?php
/**
 * Навигация сайта (две строки на публичных страницах).
 *
 * $legionNavActive — club | coach | training | rating-info | about | game | diagnostics | admin
 * $legionNavCoachSlug — slug текущей группы
 * $legionNavExtraLinks — доп. ссылки (диагностика)
 * $legionNavMode — site | admin | diagnostics
 */
if (!isset($coaches)) {
    require_once __DIR__ . '/api/coaches.php';
    $coaches = legion_coaches_config();
}

$legionNavActive = isset($legionNavActive) ? (string) $legionNavActive : '';
$legionNavCoachSlug = isset($legionNavCoachSlug) ? (string) $legionNavCoachSlug : '';
$legionNavMode = isset($legionNavMode) ? (string) $legionNavMode : 'site';
$legionNavExtraLinks = isset($legionNavExtraLinks) && is_array($legionNavExtraLinks) ? $legionNavExtraLinks : array();

if (!function_exists('legion_site_nav_link')) {
    function legion_site_nav_link($href, $label, $isActive, $extraClass = '') {
        $class = trim('legion-site-nav__link' . ($isActive ? ' is-active' : '') . ($extraClass !== '' ? ' ' . $extraClass : ''));
        $safeLabel = htmlspecialchars((string) $label, ENT_QUOTES, 'UTF-8');
        if ($isActive) {
            echo '<span class="' . $class . '" aria-current="page">' . $safeLabel . '</span>';
            return;
        }
        echo '<a href="' . htmlspecialchars((string) $href, ENT_QUOTES, 'UTF-8') . '" class="' . $class . '">' . $safeLabel . '</a>';
    }
}

if (!function_exists('legion_site_nav_disabled')) {
    function legion_site_nav_disabled($label, $hint = 'В разработке') {
        $safeLabel = htmlspecialchars((string) $label, ENT_QUOTES, 'UTF-8');
        $safeHint = htmlspecialchars((string) $hint, ENT_QUOTES, 'UTF-8');
        echo '<span class="legion-site-nav__link is-disabled" title="' . $safeHint . '" aria-disabled="true">';
        echo $safeLabel;
        echo '<span class="legion-site-nav__soon">скоро</span>';
        echo '</span>';
    }
}

if (!function_exists('legion_site_nav_link_badge')) {
    function legion_site_nav_link_badge($href, $label, $badge, $isActive, $badgeClass = 'legion-site-nav__beta') {
        $class = 'legion-site-nav__link' . ($isActive ? ' is-active' : '');
        $safeLabel = htmlspecialchars((string) $label, ENT_QUOTES, 'UTF-8');
        $safeBadge = htmlspecialchars((string) $badge, ENT_QUOTES, 'UTF-8');
        $safeBadgeClass = htmlspecialchars((string) $badgeClass, ENT_QUOTES, 'UTF-8');
        if ($isActive) {
            echo '<span class="' . $class . '" aria-current="page">';
            echo $safeLabel;
            echo '<span class="' . $safeBadgeClass . '">' . $safeBadge . '</span>';
            echo '</span>';
            return;
        }
        echo '<a href="' . htmlspecialchars((string) $href, ENT_QUOTES, 'UTF-8') . '" class="' . $class . '">';
        echo $safeLabel;
        echo '<span class="' . $safeBadgeClass . '">' . $safeBadge . '</span>';
        echo '</a>';
    }
}

if (!function_exists('legion_site_nav_coach_tile')) {
    function legion_site_nav_coach_tile($href, $icon, $name, $isActive) {
        $class = 'legion-site-nav__coach-tile' . ($isActive ? ' is-active' : '');
        $safeName = htmlspecialchars((string) $name, ENT_QUOTES, 'UTF-8');
        $safeHref = htmlspecialchars((string) $href, ENT_QUOTES, 'UTF-8');
        echo '<a href="' . $safeHref . '" class="' . $class . '"' . ($isActive ? ' aria-current="page"' : '') . '>';
        echo '<span class="legion-site-nav__coach-icon" aria-hidden="true">' . $icon . '</span>';
        echo '<span class="legion-site-nav__coach-name">' . $safeName . '</span>';
        echo '</a>';
    }
}

$ratingInfoHref = '/rating-info/';
$aboutHref = '/about/';
if ($legionNavCoachSlug !== '') {
    $ratingInfoHref .= '?from=' . rawurlencode($legionNavCoachSlug);
    $aboutHref .= '?from=' . rawurlencode($legionNavCoachSlug);
}
?>
<nav class="legion-site-nav no-print<?php echo $legionNavMode === 'site' ? ' legion-site-nav--split' : ''; ?>" aria-label="Навигация по сайту">
<?php if ($legionNavMode === 'admin'): ?>
    <div class="legion-site-nav__primary">
        <?php legion_site_nav_link('/', 'Общий рейтинг', false); ?>
        <?php legion_site_nav_link('/diagnostics/', 'Диагностика', false); ?>
        <?php legion_site_nav_link('/admin/', 'Суперадмин', $legionNavActive === 'admin'); ?>
        <button type="button" class="legion-site-nav__link legion-site-nav__btn" id="admin-logout-btn" hidden>Выйти</button>
    </div>
<?php elseif ($legionNavMode === 'diagnostics'): ?>
    <div class="legion-site-nav__primary">
        <?php legion_site_nav_link('/', 'Общий рейтинг', false); ?>
        <?php legion_site_nav_link('/diagnostics/', 'Диагностика', $legionNavActive === 'diagnostics'); ?>
        <?php legion_site_nav_link('/admin/', 'Суперадмин', false); ?>
        <?php foreach ($legionNavExtraLinks as $item): ?>
            <?php
            legion_site_nav_link(
                isset($item['href']) ? $item['href'] : '#',
                isset($item['label']) ? $item['label'] : '',
                !empty($item['active'])
            );
            ?>
        <?php endforeach; ?>
    </div>
<?php else: ?>
    <div class="legion-site-nav__primary">
        <?php legion_site_nav_link('/', 'Общий рейтинг', $legionNavActive === 'club'); ?>
        <?php
        $coachesMenuActive = ($legionNavActive === 'coach');
        $showTrainingTab = (
            $legionNavCoachSlug !== ''
            && isset($coaches[$legionNavCoachSlug])
            && ($legionNavActive === 'coach' || $legionNavActive === 'training')
        );
        ?>
        <button type="button"
                class="legion-site-nav__link legion-site-nav__btn legion-site-nav__coaches-toggle<?php echo $coachesMenuActive ? ' is-active' : ''; ?>"
                id="legion-coaches-toggle"
                aria-expanded="false"
                aria-controls="legion-coaches-drawer">
            Тренеры
            <span class="legion-site-nav__coaches-chevron" aria-hidden="true"></span>
        </button>
        <?php if ($showTrainingTab): ?>
            <?php
            legion_site_nav_link(
                '/' . rawurlencode($legionNavCoachSlug) . '/training.php',
                'Режим Тренировка',
                $legionNavActive === 'training'
            );
            ?>
        <?php endif; ?>
        <?php legion_site_nav_link($ratingInfoHref, 'О системе рейтинга', $legionNavActive === 'rating-info'); ?>
        <?php legion_site_nav_link_badge('/game/', 'Игра', 'beta', $legionNavActive === 'game'); ?>
        <?php legion_site_nav_link($aboutHref, 'О нас', $legionNavActive === 'about'); ?>
    </div>
    <div class="legion-site-nav__coaches" id="legion-coaches-drawer" hidden role="region" aria-label="Тренеры">
        <div class="legion-site-nav__coaches-head">
            <div class="legion-site-nav__coaches-label">Тренеры</div>
            <button type="button" class="legion-site-nav__coaches-close" id="legion-coaches-close" aria-label="Закрыть">×</button>
        </div>
        <div class="legion-site-nav__coaches-grid">
            <?php foreach ($coaches as $slug => $coach): ?>
                <?php
                legion_site_nav_coach_tile(
                    '/' . rawurlencode($slug) . '/',
                    legion_coach_nav_icon($slug),
                    $coach['name'],
                    $legionNavActive === 'coach' && $slug === $legionNavCoachSlug
                );
                ?>
            <?php endforeach; ?>
        </div>
    </div>
    <script>
    (function () {
        var toggle = document.getElementById('legion-coaches-toggle');
        var drawer = document.getElementById('legion-coaches-drawer');
        var closeBtn = document.getElementById('legion-coaches-close');
        if (!toggle || !drawer) return;
        var nav = toggle.closest('.legion-site-nav');
        var closing = false;

        function setOpen(open) {
            if (open) {
                closing = false;
                drawer.hidden = false;
                toggle.setAttribute('aria-expanded', 'true');
                if (nav) nav.classList.add('is-coaches-open');
                requestAnimationFrame(function () {
                    requestAnimationFrame(function () {
                        drawer.classList.add('is-open');
                    });
                });
                return;
            }
            if (drawer.hidden || closing) return;
            closing = true;
            drawer.classList.remove('is-open');
            toggle.setAttribute('aria-expanded', 'false');
            if (nav) nav.classList.remove('is-coaches-open');
            var done = false;
            function finish() {
                if (done) return;
                done = true;
                closing = false;
                drawer.hidden = true;
                drawer.removeEventListener('transitionend', finish);
            }
            drawer.addEventListener('transitionend', finish);
            setTimeout(finish, 340);
        }

        toggle.addEventListener('click', function () {
            setOpen(drawer.hidden || !drawer.classList.contains('is-open'));
        });
        closeBtn && closeBtn.addEventListener('click', function () { setOpen(false); });
        document.addEventListener('click', function (e) {
            if (drawer.hidden) return;
            if (nav && nav.contains(e.target)) return;
            setOpen(false);
        });
        document.addEventListener('keydown', function (e) {
            if (e.key === 'Escape' && !drawer.hidden) setOpen(false);
        });
    })();
    </script>
<?php endif; ?>
</nav>
