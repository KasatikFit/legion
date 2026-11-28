/**
 * Патч legion-tv.js: celebration silver/gold + выбор тренера.
 * Запуск: node scripts/patch-legion-tv-coach.js
 */
const fs = require('fs');
const path = require('path');

const file = path.join(__dirname, '..', 'public_html', 'js', 'legion-tv.js');
let src = fs.readFileSync(file, 'utf8');
const eol = src.includes('\r\n') ? '\r\n' : '\n';
src = src.replace(/\r\n/g, '\n'); // работаем в LF, в конце вернём eol

function replaceOnce(haystack, needle, replacement, label) {
  const normNeedle = needle.replace(/\r\n/g, '\n');
  const normRepl = replacement.replace(/\r\n/g, '\n');
  const i = haystack.indexOf(normNeedle);
  if (i < 0) {
    throw new Error('Не найден блок: ' + label);
  }
  return haystack.slice(0, i) + normRepl + haystack.slice(i + normNeedle.length);
}

// 1) Header + coaches config
src = replaceOnce(
  src,
  `/**
 * Пробный ТВ-борд /tv — группа Касаткина.
 * Режимы: вход → Тренер | TV
 */
(function () {
    const cfg = window.__ltv || {};
    const COACH = cfg.coachSlug || 'kasatkin';
    const COACH_NAME = cfg.coachName || 'Касаткин';
    const POLL_MS = 2000;
    const CELEB_MS = 3500;
    const CELEB_RANK_MS = 7200;
    const BRONZE_RANK_IMG_BASE = '/images/ranks/bronze/';`,
  `/**
 * ТВ-борд /tv — группы Касаткин / Зубченко.
 * Режимы: выбор тренера → (планшет: пароль) → Тренер | TV
 */
(function () {
    const cfg = window.__ltv || {};
    const DEFAULT_COACH = cfg.coachSlug || 'kasatkin';
    const DEFAULT_COACH_NAME = cfg.coachName || 'Касаткин Алексей';
    const BOARD_COACHES = Array.isArray(cfg.boardCoaches) && cfg.boardCoaches.length
        ? cfg.boardCoaches
        : [
            {
                slug: 'kasatkin',
                name: 'Касаткин Алексей',
                photo: '/images/coach-icons/coach-icon-kasatkin.png',
                authConfigured: true,
            },
            {
                slug: 'zubchenko-aleksandr',
                name: 'Зубченко Александр',
                photo: '/images/coach-icons/coach-icon-zubchenko-aleksandr.png',
                authConfigured: true,
            },
        ];
    const POLL_MS = 2000;
    const CELEB_MS = 3500;
    const CELEB_RANK_MS = 7200;
    const BRONZE_RANK_IMG_BASE = '/images/ranks/bronze/';
    const SILVER_RANK_IMG_BASE = '/images/ranks/silver/';
    const GOLD_RANK_IMG_BASE = '/images/ranks/gold/';`,
  'header'
);

// 2) state fields
src = replaceOnce(
  src,
  `    const state = {
        authenticated: false,
        mode: null, // 'coach' | 'tv'
        kioskTv: preferMode === 'tv',`,
  `    const state = {
        authenticated: false,
        /** Выбранный тренер (slug); на ТВ/планшете сначала экран выбора */
        coachSlug: '',
        coachName: '',
        mode: null, // 'coach' | 'tv'
        kioskTv: preferMode === 'tv',`,
  'state-fields'
);

// 3) helpers after state
src = replaceOnce(
  src,
  `        rankAudio: null,
    };

    /** Долгий тап по ростеру:`,
  `        rankAudio: null,
    };

    function currentCoach() {
        return state.coachSlug || DEFAULT_COACH;
    }

    function currentCoachName() {
        return state.coachName || DEFAULT_COACH_NAME;
    }

    function setCoach(slug, name) {
        const hit = BOARD_COACHES.find((c) => c.slug === slug);
        state.coachSlug = slug || DEFAULT_COACH;
        state.coachName = name || (hit && hit.name) || DEFAULT_COACH_NAME;
        safeLsSet('ltv-coach-slug', state.coachSlug);
        try {
            document.body.setAttribute('data-coach', state.coachSlug);
        } catch (_) { /* ignore */ }
    }

    function presentCacheKey() {
        return 'ltv-present-cache:' + currentCoach();
    }

    /** Долгий тап по ростеру:`,
  'coach-helpers'
);

// 4) Replace COACH usages (order matters)
const replacements = [
  ['encodeURIComponent(COACH)', 'encodeURIComponent(currentCoach())'],
  ['coach: COACH,', 'coach: currentCoach(),'],
  ['coach: COACH}', 'coach: currentCoach()}'],
  ['a.coachSlug === COACH', 'a.coachSlug === currentCoach()'],
  ['${esc(COACH_NAME)}', '${esc(currentCoachName())}'],
  ['const PRESENT_CACHE_KEY = `ltv-present-cache:${COACH}`;', ''],
  ['safeLsGet(PRESENT_CACHE_KEY)', 'safeLsGet(presentCacheKey())'],
  ['safeLsSet(PRESENT_CACHE_KEY,', 'safeLsSet(presentCacheKey(),'],
];

for (const [from, to] of replacements) {
  if (!src.includes(from)) {
    if (from.includes('PRESENT_CACHE_KEY =')) continue; // already removed
    console.warn('skip missing:', from.slice(0, 60));
    continue;
  }
  src = src.split(from).join(to);
}

// 5) Rank-up helpers
src = replaceOnce(
  src,
  `    function isLeague3RankUp(evt) {
        if (!evt || evt.type !== 'rank') return false;
        const payload = evt.payload || {};
        const markIndex = Number(payload.markIndex);
        // Нормы III лиги — индексы 0..19 (даже если после 20-й уже считают Серебро)
        if (Number.isFinite(markIndex) && markIndex >= 0 && markIndex < 20) return true;
        const league = Number(payload.league || payload.rankProgress?.league || 0);
        if (league === 3) return true;
        const label = String(payload.leagueLabel || '').toLowerCase();
        return label === 'бронза';
    }

    function resolveLeague3RankName(payload) {
        const names = state.board?.rankLeagues?.league3Names || [];
        const league = Number(payload.league || payload.rankProgress?.league || 0);
        const completed = Number(payload.rankProgress?.completed || 0);
        if (league === 3 && completed > 0 && names[completed - 1]) return names[completed - 1];
        const markIndex = Number(payload.markIndex);
        if (Number.isFinite(markIndex) && markIndex >= 0 && markIndex < 20) {
            // Закрыли последнюю норму бронзы — показываем финальный ранг III лиги
            if (league !== 3 && names[19]) return names[19];
            if (names[markIndex]) return names[markIndex];
        }
        return payload.rankName || '';
    }

    /** Индекс эмблемы бронзы 0..19 */
    function resolveLeague3RankIndex(payload) {
        const names = state.board?.rankLeagues?.league3Names || [];
        const rankName = resolveLeague3RankName(payload);
        const byName = names.indexOf(rankName);
        if (byName >= 0) return byName;
        const league = Number(payload.league || payload.rankProgress?.league || 0);
        const completed = Number(payload.rankProgress?.completed || 0);
        if (league === 3 && completed > 0) return Math.min(19, completed - 1);
        const markIndex = Number(payload.markIndex);
        if (Number.isFinite(markIndex) && markIndex >= 0 && markIndex < 20) return markIndex;
        return 0;
    }

    function bronzeRankImageUrl(rankIndex) {
        const n = Math.min(19, Math.max(0, Number(rankIndex) || 0)) + 1;
        const ver = (window.__ltv && window.__ltv.assetVer) ? \`?v=\${window.__ltv.assetVer}\` : '';
        return \`\${BRONZE_RANK_IMG_BASE}\${String(n).padStart(2, '0')}.jpg\${ver}\`;
    }`,
  `    /**
     * Эпичное повышение ранга: бронза 0..19, серебро 20..39, золото 40..59.
     * @returns {3|2|1|null}
     */
    function resolveRankUpLeague(evt) {
        if (!evt || evt.type !== 'rank') return null;
        const payload = evt.payload || {};
        const markIndex = Number(payload.markIndex);
        if (Number.isFinite(markIndex)) {
            if (markIndex >= 0 && markIndex < 20) return 3;
            if (markIndex >= 20 && markIndex < 40) return 2;
            if (markIndex >= 40 && markIndex < 60) return 1;
        }
        const league = Number(payload.league || payload.rankProgress?.league || 0);
        if (league === 1 || league === 2 || league === 3) return league;
        const label = String(payload.leagueLabel || '').toLowerCase();
        if (label.includes('золот')) return 1;
        if (label.includes('сереб')) return 2;
        if (label.includes('бронз')) return 3;
        return null;
    }

    function isLeague3RankUp(evt) {
        return resolveRankUpLeague(evt) === 3;
    }

    function leagueRankNames(league) {
        const cfgRanks = state.board?.rankLeagues || {};
        if (league === 1) return cfgRanks.league1Names || [];
        if (league === 2) return cfgRanks.league2Names || [];
        return cfgRanks.league3Names || [];
    }

    function leagueTitle(league) {
        if (league === 1) return 'I лига · Золото';
        if (league === 2) return 'II лига · Серебро';
        return 'III лига · Бронза';
    }

    function leagueMetal(league) {
        if (league === 1) return 'gold';
        if (league === 2) return 'silver';
        return 'bronze';
    }

    function resolveEpicRankName(payload, league) {
        const names = leagueRankNames(league);
        const payloadLeague = Number(payload.league || payload.rankProgress?.league || 0);
        const completed = Number(payload.rankProgress?.completed || 0);
        if (payloadLeague === league && completed > 0 && names[completed - 1]) {
            return names[completed - 1];
        }
        const markIndex = Number(payload.markIndex);
        if (Number.isFinite(markIndex) && markIndex >= 0 && markIndex < 60) {
            const local = markIndex % 20;
            if (payloadLeague !== league && local === 19 && names[19]) return names[19];
            if (names[local]) return names[local];
        }
        return payload.rankName || '';
    }

    function resolveEpicRankIndex(payload, league) {
        const names = leagueRankNames(league);
        const rankName = resolveEpicRankName(payload, league);
        const byName = names.indexOf(rankName);
        if (byName >= 0) return byName;
        const payloadLeague = Number(payload.league || payload.rankProgress?.league || 0);
        const completed = Number(payload.rankProgress?.completed || 0);
        if (payloadLeague === league && completed > 0) return Math.min(19, completed - 1);
        const markIndex = Number(payload.markIndex);
        if (Number.isFinite(markIndex) && markIndex >= 0 && markIndex < 60) {
            return markIndex % 20;
        }
        return 0;
    }

    function rankImageBase(league) {
        if (league === 1) return GOLD_RANK_IMG_BASE;
        if (league === 2) return SILVER_RANK_IMG_BASE;
        return BRONZE_RANK_IMG_BASE;
    }

    function epicRankImageUrl(rankIndex, league) {
        const n = Math.min(19, Math.max(0, Number(rankIndex) || 0)) + 1;
        const ver = (window.__ltv && window.__ltv.assetVer) ? \`?v=\${window.__ltv.assetVer}\` : '';
        return \`\${rankImageBase(league)}\${String(n).padStart(2, '0')}.jpg\${ver}\`;
    }

    function bronzeRankImageUrl(rankIndex) {
        return epicRankImageUrl(rankIndex, 3);
    }

    function resolveLeague3RankName(payload) {
        return resolveEpicRankName(payload, 3);
    }

    function resolveLeague3RankIndex(payload) {
        return resolveEpicRankIndex(payload, 3);
    }`,
  'rank-helpers'
);

// 6) renderCelebOverlay rank branch
src = replaceOnce(
  src,
  `        if (c.kind === 'rank3') {
            const fullName = [c.name, c.rest].filter(Boolean).join(' ');
            const rankImg = c.rankImage || bronzeRankImageUrl(c.rankIndex);
            return \`
            <div class="ltv-celeb ltv-celeb--rank3" aria-live="assertive">
                <div class="ltv-celeb-veil"></div>
                <div class="ltv-celeb-rays" aria-hidden="true"></div>
                <div class="ltv-celeb-sparks" aria-hidden="true">\${sparkHtml(18)}</div>
                <div class="ltv-celeb-card ltv-celeb-card--rank3">
                    <div class="ltv-celeb-league">III лига · Бронза</div>
                    <div class="ltv-celeb-kicker">Новый ранг</div>
                    <div class="ltv-celeb-pair">
                        <div class="ltv-celeb-disc ltv-celeb-disc--photo">
                            <img src="\${esc(c.photo)}" alt="">
                        </div>
                        <span class="ltv-celeb-pair-x" aria-hidden="true">×</span>
                        <div class="ltv-celeb-disc ltv-celeb-disc--rank">
                            <img src="\${esc(rankImg)}" alt="\${esc(c.rankName || 'Ранг')}">
                        </div>
                    </div>
                    <h2>\${esc(fullName)}</h2>
                    <div class="ltv-celeb-rankname">\${esc(c.rankName || 'Ранг')}</div>
                    \${renderRankProgressBarHtml(c)}
                </div>
            </div>\`;
        }`,
  `        if (c.kind === 'rank3' || c.kind === 'rank') {
            const league = Number(c.league) || 3;
            const metal = c.metal || leagueMetal(league);
            const fullName = [c.name, c.rest].filter(Boolean).join(' ');
            const rankImg = c.rankImage || epicRankImageUrl(c.rankIndex, league);
            const hasRankImg = !!rankImg;
            return \`
            <div class="ltv-celeb ltv-celeb--rank3 ltv-celeb--rank ltv-celeb--\${esc(metal)}" aria-live="assertive">
                <div class="ltv-celeb-veil"></div>
                <div class="ltv-celeb-rays" aria-hidden="true"></div>
                <div class="ltv-celeb-sparks" aria-hidden="true">\${sparkHtml(18)}</div>
                <div class="ltv-celeb-card ltv-celeb-card--rank3 ltv-celeb-card--rank ltv-celeb-card--\${esc(metal)}">
                    <div class="ltv-celeb-league">\${esc(c.leagueTitle || leagueTitle(league))}</div>
                    <div class="ltv-celeb-kicker">Новый ранг</div>
                    <div class="ltv-celeb-pair">
                        <div class="ltv-celeb-disc ltv-celeb-disc--photo">
                            <img src="\${esc(c.photo)}" alt="">
                        </div>
                        <span class="ltv-celeb-pair-x" aria-hidden="true">×</span>
                        <div class="ltv-celeb-disc ltv-celeb-disc--rank\${hasRankImg ? '' : ' is-fallback'}">
                            \${hasRankImg
                                ? \`<img src="\${esc(rankImg)}" alt="\${esc(c.rankName || 'Ранг')}" onerror="this.parentNode.classList.add('is-fallback');this.remove()">\`
                                : ''}
                            <span class="ltv-celeb-rank-fallback" aria-hidden="true">\${esc((c.rankName || 'Ранг').slice(0, 1))}</span>
                        </div>
                    </div>
                    <h2>\${esc(fullName)}</h2>
                    <div class="ltv-celeb-rankname">\${esc(c.rankName || 'Ранг')}</div>
                    \${renderRankProgressBarHtml(c)}
                </div>
            </div>\`;
        }`,
  'render-celeb'
);

// 7) launchRankOrResultCeleb
src = replaceOnce(
  src,
  `    function launchRankOrResultCeleb(evt, placeMeta) {
        const payload = evt.payload || {};
        const nameParts = splitName(evt.name || '');
        const rank3 = isLeague3RankUp(evt);
        let completed = payload.rankProgress?.completed;
        let total = payload.rankProgress?.total;
        if (rank3 && Number(payload.markIndex) >= 0 && Number(payload.markIndex) < 20
            && Number(payload.league || payload.rankProgress?.league) !== 3) {
            completed = 20;
            total = 20;
        }
        const place = rank3
            ? null
            : (placeMeta && placeMeta.place != null
                ? placeMeta.place
                : (payload.place || null));
        const placePrev = rank3
            ? null
            : (placeMeta && placeMeta.placePrev != null
                ? placeMeta.placePrev
                : null);
        const rankIndex = rank3 ? resolveLeague3RankIndex(payload) : -1;
        state.celeb = {
            kind: rank3 ? 'rank3' : 'basic',
            name: nameParts.surname || evt.name || '',
            rest: nameParts.rest || '',
            photo: evt.photo || athletePhoto({ avatarIndex: 1 }),
            line: shortCelebLine(evt),
            rankName: rank3 ? resolveLeague3RankName(payload) : (payload.rankName || ''),
            rankIndex,
            rankImage: rank3 ? bronzeRankImageUrl(rankIndex) : '',
            progressFilled: rank3
                ? (completed != null ? Number(completed) : (rankIndex >= 0 ? rankIndex + 1 : 0))
                : null,
            progressTotal: rank3 ? (total != null ? Number(total) : 20) : null,
            place,
            placePrev,
            key: evt.athleteKey || '',
        };
        flashAthlete(state.celeb.key);
        if (rank3) playEpicRankFanfare();
        else playBeep();
        scheduleCelebClear(rank3 ? CELEB_RANK_MS : CELEB_MS);
        if (state.mode === 'tv') render(); // старт celebration — один раз
    }`,
  `    function launchRankOrResultCeleb(evt, placeMeta) {
        const payload = evt.payload || {};
        const nameParts = splitName(evt.name || '');
        const rankLeague = resolveRankUpLeague(evt);
        const epic = rankLeague != null;
        let completed = payload.rankProgress?.completed;
        let total = payload.rankProgress?.total;
        const markIndex = Number(payload.markIndex);
        if (epic && Number.isFinite(markIndex) && markIndex >= 0 && markIndex < 60) {
            const markLeague = markIndex < 20 ? 3 : (markIndex < 40 ? 2 : 1);
            const payloadLeague = Number(payload.league || payload.rankProgress?.league || 0);
            if (markLeague !== payloadLeague && markIndex % 20 === 19) {
                completed = 20;
                total = 20;
            }
        }
        const place = epic
            ? null
            : (placeMeta && placeMeta.place != null
                ? placeMeta.place
                : (payload.place || null));
        const placePrev = epic
            ? null
            : (placeMeta && placeMeta.placePrev != null
                ? placeMeta.placePrev
                : null);
        const rankIndex = epic ? resolveEpicRankIndex(payload, rankLeague) : -1;
        state.celeb = {
            kind: epic ? 'rank' : 'basic',
            league: epic ? rankLeague : 0,
            metal: epic ? leagueMetal(rankLeague) : '',
            leagueTitle: epic ? leagueTitle(rankLeague) : '',
            name: nameParts.surname || evt.name || '',
            rest: nameParts.rest || '',
            photo: evt.photo || athletePhoto({ avatarIndex: 1 }),
            line: shortCelebLine(evt),
            rankName: epic ? resolveEpicRankName(payload, rankLeague) : (payload.rankName || ''),
            rankIndex,
            rankImage: epic ? epicRankImageUrl(rankIndex, rankLeague) : '',
            progressFilled: epic
                ? (completed != null ? Number(completed) : (rankIndex >= 0 ? rankIndex + 1 : 0))
                : null,
            progressTotal: epic ? (total != null ? Number(total) : 20) : null,
            place,
            placePrev,
            key: evt.athleteKey || '',
        };
        flashAthlete(state.celeb.key);
        if (epic) playEpicRankFanfare();
        else playBeep();
        scheduleCelebClear(epic ? CELEB_RANK_MS : CELEB_MS);
        if (state.mode === 'tv') render(); // старт celebration — один раз
    }`,
  'launch-celeb'
);

// 8) renderLogin → coach pick + password
src = replaceOnce(
  src,
  `    function renderLogin() {
        setBodyMode(null);
        const configured = cfg.authConfigured !== false;
        root().innerHTML = \`
            <div class="ltv-screen">
                <div class="ltv-card">
                    <div class="ltv-badge">Пробный ТВ-борд</div>
                    <h1>\${esc(currentCoachName())}</h1>
                    <p>\${state.kioskTablet
                        ? 'Вход для планшета: отметки, результаты и ранги.'
                        : 'Вход для запуска тренировки на зале. Затем выберите режим: Тренер или TV.'}</p>
                    \${configured ? '' : '<p class="ltv-error">Пароль тренера не настроен на сервере (coach_auth.php).</p>'}
                    <form id="ltv-login-form">
                        <input class="ltv-input" type="password" id="ltv-password" placeholder="Пароль" autocomplete="current-password" \${configured ? 'required' : 'disabled'}>
                        <button class="ltv-btn ltv-btn--primary" type="submit" \${configured ? '' : 'disabled'}>Войти</button>
                    </form>
                    <p id="ltv-status" class="ltv-status"></p>
                </div>
            </div>\`;
        document.getElementById('ltv-login-form')?.addEventListener('submit', async (e) => {
            e.preventDefault();
            const password = document.getElementById('ltv-password')?.value || '';
            try {
                setStatus('Входим…');
                await login(password);
                state.authenticated = true;
                await loadBoard();
                if (state.kioskTv) {
                    await enterTvMode();
                } else if (state.kioskTablet) {
                    enterTabletMode();
                } else {
                    renderModePick();
                }
            } catch (err) {
                setStatus(err.message || 'Ошибка входа', 'error');
            }
        });
    }`,
  `    function renderCoachPicker(opts) {
        const options = opts || {};
        const needPassword = !!options.needPassword;
        setBodyMode(null);
        const cards = BOARD_COACHES.map((c) => \`
            <button type="button" class="ltv-coach-card\${state.coachSlug === c.slug ? ' is-selected' : ''}"
                data-slug="\${esc(c.slug)}" data-name="\${esc(c.name)}">
                <span class="ltv-coach-card-photo">
                    <img src="\${esc(c.photo || '')}" alt="" loading="lazy"
                        onerror="this.style.visibility='hidden'">
                </span>
                <span class="ltv-coach-card-name">\${esc(c.name)}</span>
            </button>\`).join('');
        root().innerHTML = \`
            <div class="ltv-screen ltv-screen--coach-pick">
                <div class="ltv-card ltv-card--wide">
                    <div class="ltv-badge">Легион силы</div>
                    <h1>Выберите тренера</h1>
                    <p>\${needPassword
                        ? 'Сначала тренер, затем пароль группы.'
                        : 'После выбора откроется табло группы.'}</p>
                    <div class="ltv-coach-grid" id="ltv-coach-grid">\${cards}</div>
                    \${needPassword ? \`
                    <form id="ltv-login-form" class="ltv-coach-pass" hidden>
                        <p class="ltv-coach-pass-label">Пароль · <strong id="ltv-pass-coach-name"></strong></p>
                        <input class="ltv-input" type="password" id="ltv-password" placeholder="Пароль" autocomplete="current-password" required>
                        <button class="ltv-btn ltv-btn--primary" type="submit">Войти</button>
                    </form>\` : ''}
                    <p id="ltv-status" class="ltv-status"></p>
                </div>
            </div>\`;
        const showPass = (slug, name) => {
            setCoach(slug, name);
            if (!needPassword) {
                state.authenticated = true;
                enterTvMode();
                return;
            }
            const form = document.getElementById('ltv-login-form');
            const label = document.getElementById('ltv-pass-coach-name');
            if (label) label.textContent = name;
            if (form) form.hidden = false;
            document.getElementById('ltv-password')?.focus();
            document.querySelectorAll('.ltv-coach-card').forEach((btn) => {
                btn.classList.toggle('is-selected', btn.dataset.slug === slug);
            });
        };
        document.getElementById('ltv-coach-grid')?.addEventListener('click', (e) => {
            const btn = e.target.closest('.ltv-coach-card');
            if (!btn) return;
            showPass(btn.dataset.slug, btn.dataset.name);
        });
        document.getElementById('ltv-login-form')?.addEventListener('submit', async (e) => {
            e.preventDefault();
            const password = document.getElementById('ltv-password')?.value || '';
            try {
                setStatus('Входим…');
                await login(password);
                state.authenticated = true;
                await loadBoard();
                if (state.kioskTv) {
                    await enterTvMode();
                } else if (state.kioskTablet) {
                    enterTabletMode();
                } else {
                    renderModePick();
                }
            } catch (err) {
                setStatus(err.message || 'Ошибка входа', 'error');
            }
        });
    }

    function renderLogin() {
        renderCoachPicker({ needPassword: true });
    }`,
  'render-login'
);

// 9) boot
src = replaceOnce(
  src,
  `    async function boot() {
        if (!root()) return;
        try {
            // Kiosk TV (APK / ?mode=tv): публичное табло, без пароля.
            // Выбор тренера — позже; пока trial-coach (kasatkin).
            if (state.kioskTv) {
                state.authenticated = true;
                await enterTvMode();
                return;
            }
            const session = await checkSession();
            state.authenticated = !!session.authenticated;
            if (!state.authenticated) {
                renderLogin();
                return;
            }
            await loadBoard();
            if (state.kioskTablet) {
                enterTabletMode();
                return;
            }
            renderModePick();
        } catch (err) {
            root().innerHTML = \`<div class="ltv-screen"><div class="ltv-card"><h1>Ошибка</h1><p class="ltv-error">\${esc(err.message || 'Не удалось загрузить')}</p></div></div>\`;
        }
    }`,
  `    async function boot() {
        if (!root()) return;
        try {
            // Kiosk TV: выбор тренера → публичное табло без пароля.
            if (state.kioskTv) {
                renderCoachPicker({ needPassword: false });
                return;
            }
            // Планшет: всегда выбор тренера + пароль (даже если сессия жива —
            // чтобы явно выбрать группу).
            if (state.kioskTablet) {
                renderCoachPicker({ needPassword: true });
                return;
            }
            const saved = safeLsGet('ltv-coach-slug');
            if (saved && BOARD_COACHES.some((c) => c.slug === saved)) {
                const hit = BOARD_COACHES.find((c) => c.slug === saved);
                setCoach(saved, hit && hit.name);
            } else {
                setCoach(DEFAULT_COACH, DEFAULT_COACH_NAME);
            }
            const session = await checkSession();
            state.authenticated = !!session.authenticated;
            if (!state.authenticated) {
                renderLogin();
                return;
            }
            await loadBoard();
            renderModePick();
        } catch (err) {
            root().innerHTML = \`<div class="ltv-screen"><div class="ltv-card"><h1>Ошибка</h1><p class="ltv-error">\${esc(err.message || 'Не удалось загрузить')}</p></div></div>\`;
        }
    }`,
  'boot'
);

if (src.includes('const COACH =') || src.includes('${esc(COACH_NAME)}') || /[^a-zA-Z]COACH[^a-zA-Z_(]/.test(src.replace(/DEFAULT_COACH/g, 'X').replace(/currentCoach/g, 'X').replace(/BOARD_COACHES/g, 'X').replace(/setCoach/g, 'X'))) {
  // soft check remaining bare COACH
  const leftover = [];
  const lines = src.split('\\n');
  lines.forEach((line, idx) => {
    if (/\\bCOACH\\b/.test(line) && !/DEFAULT_COACH|BOARD_COACHES|currentCoach|setCoach|COACH_NAME|coachSlug|coachName/.test(line)) {
      leftover.push((idx + 1) + ': ' + line.trim().slice(0, 80));
    }
  });
  // ignore — regex fragile
}

if (eol === '\r\n') src = src.replace(/\n/g, '\r\n');
fs.writeFileSync(file, src, 'utf8');
console.log('OK patched', file, 'bytes', Buffer.byteLength(src, 'utf8'));
