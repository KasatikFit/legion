/**
 * Планшет самоотметки /checkin/ — без логина (trial: kasatkin).
 * Вкладки: Отметка | Результаты | Ранги.
 */
(function () {
    const cfg = window.__lci || {};
    const COACH = cfg.coachSlug || 'kasatkin';
    const COACH_NAME = cfg.coachName || 'Касаткин';
    const BOARD_TZ = 'Europe/Samara';
    const POLL_MS = 4000;

    const state = {
        board: null,
        tab: 'checkin', // checkin | results | ranks | rating-hall | rating-club
        query: '',
        detailKey: null,
        slotPick: null,
        checkoutAsk: null, // athlete to remove check-in
        flash: null,
        flashTimer: null,
        status: '',
        statusKind: '',
        serverOffsetMs: 0,
        pollTimer: null,
        busy: false,
        ratings: null,
        ratingsAt: 0,
        ratingsLoading: false,
    };

    function root() {
        return document.getElementById('lci-root');
    }

    function esc(s) {
        return String(s ?? '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
    }

    function setStatus(msg, kind) {
        state.status = msg || '';
        state.statusKind = kind || '';
        const el = document.getElementById('lci-status');
        if (!el) return;
        el.textContent = state.status;
        el.className = 'lci-status' + (kind ? ' is-' + kind : '');
    }

    async function api(url, options) {
        const resp = await fetch(url, {
            credentials: 'same-origin',
            ...(options || {}),
        });
        const data = await resp.json().catch(() => ({}));
        if (!resp.ok) throw new Error(data.error || ('HTTP ' + resp.status));
        return data;
    }

    function syncServerTime(data) {
        const ts = Number(data && data.serverTime);
        if (!Number.isFinite(ts) || ts <= 0) return;
        const nextOffset = (ts * 1000) - Date.now();
        if (!Number.isFinite(state.serverOffsetMs) || Math.abs(nextOffset - state.serverOffsetMs) > 1500) {
            state.serverOffsetMs = nextOffset;
        }
    }

    function serverNow() {
        return new Date(Date.now() + (state.serverOffsetMs || 0));
    }

    function samaraParts(d) {
        const dt = d instanceof Date ? d : serverNow();
        try {
            const parts = new Intl.DateTimeFormat('en-GB', {
                timeZone: BOARD_TZ,
                hour: '2-digit',
                minute: '2-digit',
                second: '2-digit',
                hour12: false,
            }).formatToParts(dt);
            return {
                hour: Number(parts.find((p) => p.type === 'hour')?.value),
                minute: Number(parts.find((p) => p.type === 'minute')?.value),
                second: Number(parts.find((p) => p.type === 'second')?.value),
            };
        } catch (_) {
            return {
                hour: (dt.getUTCHours() + 4) % 24,
                minute: dt.getUTCMinutes(),
                second: dt.getUTCSeconds(),
            };
        }
    }

    /** Авто-слот отметки: до 17:25 → 17, до 18:25 → 18, до 20:30 → 19. */
    function checkinSlotNow(d) {
        const { hour, minute } = samaraParts(d);
        const minutes = hour * 60 + minute;
        if (minutes <= 17 * 60 + 25) return 17;
        if (minutes <= 18 * 60 + 25) return 18;
        if (minutes <= 20 * 60 + 30) return 19;
        return null;
    }

    function slotLabel(slot) {
        if (slot == null) return '—';
        return `${String(slot).padStart(2, '0')}:00`;
    }

    function athletePhoto(row) {
        const idx = (row && row.avatarIndex) || 1;
        const fallback = `/api/pilot/default_avatar.php?i=${idx}`;
        if (!row) return fallback;
        if (row.hasPhoto === false) return fallback;
        const photo = String(row.photo || '').trim();
        if (!photo) return fallback;
        if (/^https?:\/\//i.test(photo)
            && photo.indexOf('/images/coach-athletes/') === -1
            && photo.indexOf('/images/pilot-athletes/') === -1
            && photo.indexOf('/images/pilot-avatars/') === -1) {
            return fallback;
        }
        return photo;
    }

    function avaImgHtml(row, className) {
        const cls = className ? ` class="${className}"` : '';
        const idx = (row && row.avatarIndex) || 1;
        const fallback = `/api/pilot/default_avatar.php?i=${idx}`;
        return `<img${cls} src="${esc(athletePhoto(row))}" alt="" loading="lazy" decoding="async" onerror="this.onerror=null;this.src='${esc(fallback)}'">`;
    }

    function rosterAll() {
        return state.board?.rosterAll || state.board?.roster || [];
    }

    function filteredRoster() {
        const q = state.query.trim().toLowerCase();
        const list = rosterAll();
        if (!q) return list;
        return list.filter((a) => String(a.name || '').toLowerCase().includes(q));
    }

    function findAthlete(key) {
        return rosterAll().find((a) => a.key === key) || null;
    }

    function leagueNames(league) {
        const cfgRanks = state.board?.rankLeagues || {};
        if (league === 2) return cfgRanks.league2Names || [];
        if (league === 1) return cfgRanks.league1Names || [];
        return cfgRanks.league3Names || [];
    }

    function leagueExercises(league) {
        const cfgRanks = state.board?.rankLeagues || {};
        if (league === 2) return cfgRanks.league2Exercises || [];
        if (league === 1) return cfgRanks.league1Exercises || [];
        return cfgRanks.league3Exercises || [];
    }

    function markOffset(league) {
        return league === 3 ? 0 : league === 2 ? 20 : 40;
    }

    function rankTitle(row) {
        if (!row) return '—';
        if (row.rankName) return row.rankName;
        const p = row.rankProgress || {};
        if (p.rankName) return p.rankName;
        return p.leagueLabel ? `${p.leagueLabel} · старт` : 'Без ранга';
    }

    function athleteResultsMeta(a) {
        const hall = a.hallPlace != null ? a.hallPlace : a.place;
        const club = a.clubPlace;
        const rank = rankTitle(a);
        const done = a.rankProgress?.completed != null ? a.rankProgress.completed : 0;
        const total = a.rankProgress?.total != null ? a.rankProgress.total : 20;
        const hallPart = hall ? `${hall} место в зале` : '— место в зале';
        const clubPart = club ? `${club} в клубе` : '— в клубе';
        return `${hallPart}, ${clubPart}, ранг: ${rank} ${done} из ${total} упражнений в лиге выполнено`;
    }

    const PRESENT_CACHE_KEY = `lci-present-cache:${COACH}`;

    function safeLsGet(key) {
        try {
            return window.localStorage ? localStorage.getItem(key) : null;
        } catch (_) {
            return null;
        }
    }

    function safeLsSet(key, value) {
        try {
            if (window.localStorage) localStorage.setItem(key, value);
        } catch (_) { /* ignore */ }
    }

    function readPresentCache() {
        try {
            const raw = safeLsGet(PRESENT_CACHE_KEY);
            if (!raw) return null;
            const parsed = JSON.parse(raw);
            if (!parsed || !Array.isArray(parsed.present)) return null;
            return parsed;
        } catch (_) {
            return null;
        }
    }

    function writePresentCache(board) {
        if (!board || !board.date) return;
        try {
            safeLsSet(PRESENT_CACHE_KEY, JSON.stringify({
                date: String(board.date || ''),
                present: Array.isArray(board.present) ? board.present : [],
                savedAt: Date.now(),
            }));
        } catch (_) { /* ignore */ }
    }

    function patchRosterPresentFlags(list, presentRows) {
        if (!Array.isArray(list)) return list;
        const byKey = new Map();
        (presentRows || []).forEach((row) => {
            if (row && row.key) byKey.set(row.key, row);
        });
        return list.map((a) => {
            if (!a || !a.key) return a;
            const hit = byKey.get(a.key);
            if (hit) {
                return Object.assign({}, a, {
                    present: true,
                    presentInSession: true,
                    presentSlot: hit.presentSlot != null ? hit.presentSlot : (hit.slot != null ? hit.slot : a.presentSlot),
                });
            }
            if (a.present) {
                return Object.assign({}, a, {
                    present: false,
                    presentInSession: false,
                    presentSlot: null,
                });
            }
            return a;
        });
    }

    function applyBoard(data, opts) {
        const options = opts || {};
        const prev = state.board;
        let next = data;
        if (!next || typeof next !== 'object') return prev;

        const nextDate = String(next.date || '');
        let nextPresent = Array.isArray(next.present) ? next.present : [];
        const prevPresent = Array.isArray(prev && prev.present) ? prev.present : [];
        const prevDate = String((prev && prev.date) || '');

        if (!options.trustEmptyPresent
            && nextPresent.length === 0
            && prevPresent.length > 0
            && nextDate
            && nextDate === prevDate) {
            nextPresent = prevPresent;
            next = Object.assign({}, next, {
                present: nextPresent,
                presentCount: nextPresent.length,
                rosterAll: patchRosterPresentFlags(next.rosterAll, nextPresent),
                roster: patchRosterPresentFlags(next.roster, nextPresent),
            });
        }

        if (nextPresent.length === 0 && !options.trustEmptyPresent) {
            const cached = readPresentCache();
            if (cached && cached.date === nextDate && cached.present.length > 0) {
                nextPresent = cached.present;
                next = Object.assign({}, next, {
                    present: nextPresent,
                    presentCount: nextPresent.length,
                    rosterAll: patchRosterPresentFlags(next.rosterAll || next.roster, nextPresent),
                    roster: patchRosterPresentFlags(next.roster, nextPresent),
                });
            }
        }

        writePresentCache(next);
        state.board = next;
        syncServerTime(next);
        return next;
    }

    async function loadBoard() {
        const data = await api(`/api/board/state.php?coach=${encodeURIComponent(COACH)}`);
        return applyBoard(data);
    }

    async function doCheckin(athlete, action, slot) {
        const data = await api('/api/board/checkin.php', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                coach: COACH,
                athleteKey: athlete.key,
                name: athlete.name,
                athleteId: athlete.id || 0,
                action,
                slot,
            }),
        });
        if (data.state) applyBoard(data.state, { trustEmptyPresent: true });
        state.slotPick = null;
        return data;
    }

    function placeBadgeHtml(athlete) {
        const place = athlete && athlete.place != null ? Number(athlete.place) : 0;
        if (!place || place < 1) return '';
        return `<span class="lci-place" aria-label="Место ${place}">${place}</span>`;
    }

    function showFlash(athlete, slot) {
        if (state.flashTimer) clearTimeout(state.flashTimer);
        state.flash = {
            name: athlete.name,
            photo: athletePhoto(athlete),
            avatarIndex: athlete.avatarIndex || 1,
            slot,
        };
        render();
        state.flashTimer = setTimeout(() => {
            state.flash = null;
            render();
        }, 1600);
    }

    function slotHint() {
        const slot = checkinSlotNow();
        if (slot == null) return { text: 'Выберите слот вручную', idle: true };
        return { text: `Сейчас отмечаем · ${slotLabel(slot)}`, idle: false };
    }

    function renderFlash() {
        if (!state.flash) return '';
        const f = state.flash;
        const fallback = `/api/pilot/default_avatar.php?i=${f.avatarIndex || 1}`;
        return `
            <div class="lci-flash" id="lci-flash">
                <div class="lci-flash-card">
                    <img src="${esc(f.photo || fallback)}" alt="" onerror="this.onerror=null;this.src='${esc(fallback)}'">
                    <h2>Готово!</h2>
                    <p><strong>${esc(f.name)}</strong></p>
                    <p>Группа ${esc(slotLabel(f.slot))}</p>
                </div>
            </div>`;
    }

    function renderSlotPick() {
        if (!state.slotPick) return '';
        const pick = state.slotPick;
        const suggest = checkinSlotNow();
        return `
            <div class="lci-modal" id="lci-slot-pick">
                <div class="lci-modal-card">
                    ${avaImgHtml(pick)}
                    <h2>${esc(pick.name)}</h2>
                    <p class="lci-status">На какую группу?</p>
                    <div class="lci-slot-grid">
                        ${[17, 18, 19].map((h) => `
                            <button type="button" class="lci-slot-btn${Number(suggest) === h ? ' is-suggested' : ''}" data-pick-slot="${h}">
                                ${slotLabel(h)}
                            </button>`).join('')}
                    </div>
                    <button type="button" class="lci-btn lci-btn--ghost" id="lci-slot-cancel">Отмена</button>
                </div>
            </div>`;
    }

    function renderCheckoutAsk() {
        if (!state.checkoutAsk) return '';
        const a = state.checkoutAsk;
        return `
            <div class="lci-modal" id="lci-checkout-ask" role="dialog" aria-modal="true" aria-labelledby="lci-checkout-title">
                <div class="lci-modal-card lci-modal-card--confirm">
                    ${avaImgHtml(a)}
                    <h2 id="lci-checkout-title">Удалить отметку?</h2>
                    <p class="lci-confirm-text">Вы хотите удалить отметку <strong>${esc(a.name)}</strong> с занятия?</p>
                    <div class="lci-confirm-actions">
                        <button type="button" class="lci-btn lci-btn--primary lci-btn--lg" id="lci-checkout-ok">ОК</button>
                        <button type="button" class="lci-btn lci-btn--ghost lci-btn--lg" id="lci-checkout-cancel">Отмена</button>
                    </div>
                </div>
            </div>`;
    }

    function subLabel(a) {
        const sub = a && a.subscription;
        if (!sub) return '';
        if (sub.hasDebt || sub.label === 'D') return 'D';
        const used = Number(sub.used);
        const total = Number(sub.total);
        if (total > 0 && Number.isFinite(used)) return `${used}/${total}`;
        if (sub.label) {
            const m = String(sub.label).match(/(\d+)\s*(?:из|\/)\s*(\d+)/i);
            if (m) return `${m[1]}/${m[2]}`;
            return String(sub.label);
        }
        return '';
    }

    function checkinCardHint(a) {
        const sub = subLabel(a);
        const subHtml = sub
            ? (sub === 'D'
                ? ` · <span class="lci-sub lci-sub--debt">D</span>`
                : ` · <span class="lci-sub">${esc(sub)}</span>`)
            : '';
        if (a.present) {
            return `${slotLabel(a.presentSlot || a.homeSlot)}${subHtml}`;
        }
        if (sub) {
            return `<span class="lci-sub${sub === 'D' ? ' lci-sub--debt' : ''}">${esc(sub)}</span> · нажми, чтобы отметиться`;
        }
        return 'Нажми, чтобы отметиться';
    }

    function renderCheckinTab() {
        const list = filteredRoster();
        if (!list.length) {
            return `<p class="lci-empty">${state.query ? 'Никого не найдено' : 'Список группы пуст'}</p>`;
        }
        return `
            <div class="lci-grid">
                ${list.map((a) => `
                    <button type="button" class="lci-card${a.present ? ' is-on' : ''}${subLabel(a) === 'D' ? ' has-debt' : ''}" data-checkin-key="${esc(a.key)}">
                        ${placeBadgeHtml(a)}
                        ${avaImgHtml(a)}
                        <strong>${esc(a.name)}</strong>
                        <small>${checkinCardHint(a)}</small>
                    </button>`).join('')}
            </div>`;
    }

    function renderAthleteList(mode) {
        const list = filteredRoster();
        if (!list.length) {
            return `<p class="lci-empty">${state.query ? 'Никого не найдено' : 'Список группы пуст'}</p>`;
        }
        return `
            <div class="lci-list">
                ${list.map((a) => `
                    <button type="button" class="lci-list-item" data-open-detail="${esc(a.key)}" data-detail-mode="${esc(mode)}">
                        ${avaImgHtml(a)}
                        <div>
                            <strong>${esc(a.name)}</strong>
                            <small>${esc(athleteResultsMeta(a))}</small>
                        </div>
                    </button>`).join('')}
            </div>`;
    }

    function renderResultsDetail(athlete) {
        const exercises = state.board?.exercises || [];
        return `
            <div class="lci-detail">
                <button type="button" class="lci-btn lci-btn--ghost" id="lci-detail-back">← Назад к списку</button>
                <div class="lci-detail-head">
                    ${avaImgHtml(athlete)}
                    <div>
                        <h2>${esc(athlete.name)}</h2>
                        <small>${esc(athleteResultsMeta(athlete))}</small>
                    </div>
                </div>
                <div class="lci-ex-grid">
                    ${exercises.map((ex) => `
                        <label>${esc(ex.tabShort || ex.label)}
                            <input type="number" inputmode="decimal"
                                data-result-ex="${esc(ex.key)}"
                                data-name="${esc(athlete.name)}"
                                data-id="${athlete.id || 0}"
                                value="${athlete.results && athlete.results[ex.key] > 0 ? athlete.results[ex.key] : ''}"
                                data-saved="${athlete.results && athlete.results[ex.key] > 0 ? athlete.results[ex.key] : 0}">
                        </label>`).join('')}
                </div>
            </div>`;
    }

    function renderRanksDetail(athlete) {
        const league = athlete.rankProgress?.league || athlete.league || 3;
        const offset = markOffset(league);
        const names = leagueNames(league);
        const exercisesRank = leagueExercises(league);
        const marks = athlete.rankMarks || [];
        return `
            <div class="lci-detail">
                <button type="button" class="lci-btn lci-btn--ghost" id="lci-detail-back">← Назад к списку</button>
                <div class="lci-detail-head">
                    ${avaImgHtml(athlete)}
                    <div>
                        <h2>${esc(athlete.name)}</h2>
                        <small>${esc(athleteResultsMeta(athlete))}</small>
                    </div>
                </div>
                <div class="lci-rank-grid">
                    ${Array.from({ length: 20 }, (_, i) => {
                        const on = !!marks[offset + i];
                        return `<button type="button" class="lci-rank-chip${on ? ' is-on' : ''}"
                            data-rank-idx="${offset + i}"
                            data-name="${esc(athlete.name)}"
                            data-id="${athlete.id || 0}"
                            data-on="${on ? 1 : 0}">
                            ${esc(names[i] || ('Норма ' + (i + 1)))}
                            <small>${esc(exercisesRank[i] || '')}</small>
                        </button>`;
                    }).join('')}
                </div>
            </div>`;
    }

    function isRatingTab(tab) {
        return tab === 'rating-hall' || tab === 'rating-club';
    }

    function filteredRatingRows(kind) {
        const list = (state.ratings && state.ratings[kind]) || [];
        const q = state.query.trim().toLowerCase();
        if (!q) return list;
        return list.filter((a) => String(a.name || '').toLowerCase().includes(q));
    }

    function renderRatingTab(kind) {
        if (state.ratingsLoading && !state.ratings) {
            return '<p class="lci-empty">Загружаем рейтинг…</p>';
        }
        const rows = filteredRatingRows(kind);
        if (!rows.length) {
            return `<p class="lci-empty">${state.query ? 'Никого не найдено' : 'Пока нет результатов в рейтинге'}</p>`;
        }
        const title = kind === 'hall' ? 'Рейтинг зала' : 'Общий рейтинг клуба';
        return `
            <div class="lci-rating">
                <p class="lci-rating-note">${esc(title)}</p>
                <ol class="lci-rating-list">
                    ${rows.map((a) => `
                        <li class="lci-rating-row${!a.coachSlug || a.coachSlug === COACH ? ' is-group' : ''}">
                            <span class="lci-rating-place">${a.place || '—'}</span>
                            ${avaImgHtml(a, 'lci-rating-ava')}
                            <div class="lci-rating-meta">
                                <strong>${esc(a.name)}</strong>
                                <small>${kind === 'club' && a.coachName ? esc(a.coachName) : ''}</small>
                            </div>
                            ${kind === 'hall' && a.total != null
                                ? `<span class="lci-rating-points" aria-label="${a.total} очков">${a.total}</span>`
                                : (kind === 'club' && a.total != null
                                    ? `<span class="lci-rating-points" aria-label="${a.total} очков">${a.total}</span>`
                                    : '')}
                        </li>`).join('')}
                </ol>
            </div>`;
    }

    async function ensureRatings(force) {
        const fresh = state.ratings && (Date.now() - (state.ratingsAt || 0) < 25000);
        if (!force && fresh) return state.ratings;
        if (state.ratingsLoading) return state.ratings;
        state.ratingsLoading = true;
        try {
            const data = await api(`/api/board/ratings.php?coach=${encodeURIComponent(COACH)}`);
            state.ratings = {
                hall: Array.isArray(data.hall) ? data.hall : [],
                club: Array.isArray(data.club) ? data.club : [],
            };
            state.ratingsAt = Date.now();
            return state.ratings;
        } finally {
            state.ratingsLoading = false;
        }
    }

    function renderBody() {
        if (state.tab === 'checkin') return renderCheckinTab();
        if (state.tab === 'rating-hall') return renderRatingTab('hall');
        if (state.tab === 'rating-club') return renderRatingTab('club');
        if (state.detailKey) {
            const athlete = findAthlete(state.detailKey);
            if (!athlete) {
                state.detailKey = null;
                return state.tab === 'ranks' ? renderAthleteList('ranks') : renderAthleteList('results');
            }
            return state.tab === 'ranks'
                ? renderRanksDetail(athlete)
                : renderResultsDetail(athlete);
        }
        return state.tab === 'ranks' ? renderAthleteList('ranks') : renderAthleteList('results');
    }

    function render() {
        const el = root();
        if (!el) return;
        const hint = slotHint();
        const showSearch = !(state.detailKey && (state.tab === 'results' || state.tab === 'ranks'));

        el.innerHTML = `
            <div class="lci-app">
                <header class="lci-header">
                    <div class="lci-brand">
                        <img class="lci-logo" src="/images/legion-logo.png" alt="">
                        <div>
                            <h1>Легион Силы</h1>
                            <small>${esc(COACH_NAME)}</small>
                        </div>
                    </div>
                    <div class="lci-slot-pill${hint.idle ? ' is-idle' : ''}">${esc(hint.text)}</div>
                </header>
                <nav class="lci-tabs">
                    <button type="button" class="lci-tab${state.tab === 'checkin' ? ' is-active' : ''}" data-tab="checkin">Отметка</button>
                    <button type="button" class="lci-tab${state.tab === 'results' ? ' is-active' : ''}" data-tab="results">Результаты</button>
                    <button type="button" class="lci-tab${state.tab === 'ranks' ? ' is-active' : ''}" data-tab="ranks">Ранги</button>
                    <button type="button" class="lci-tab${state.tab === 'rating-hall' ? ' is-active' : ''}" data-tab="rating-hall">Рейтинг зала</button>
                    <button type="button" class="lci-tab${state.tab === 'rating-club' ? ' is-active' : ''}" data-tab="rating-club">Общий рейтинг</button>
                </nav>
                ${showSearch ? `<input class="lci-search" id="lci-search" type="search" placeholder="Найди себя…" value="${esc(state.query)}" enterkeyhint="search" autocomplete="off">` : ''}
                <div id="lci-body">${renderBody()}</div>
                <p id="lci-status" class="lci-status${state.statusKind ? ' is-' + state.statusKind : ''}">${esc(state.status)}</p>
            </div>
            ${renderSlotPick()}
            ${renderCheckoutAsk()}
            ${renderFlash()}`;

        bindUi();
    }

    function bindUi() {
        root().querySelectorAll('[data-tab]').forEach((btn) => {
            btn.addEventListener('click', async () => {
                state.tab = btn.getAttribute('data-tab') || 'checkin';
                state.detailKey = null;
                state.slotPick = null;
                state.checkoutAsk = null;
                render();
                if (isRatingTab(state.tab)) {
                    try {
                        await ensureRatings(false);
                        if (isRatingTab(state.tab)) render();
                    } catch (err) {
                        setStatus(err.message || 'Не удалось загрузить рейтинг', 'error');
                    }
                }
            });
        });

        const search = document.getElementById('lci-search');
        if (search) {
            search.addEventListener('input', () => {
                state.query = search.value || '';
                const body = document.getElementById('lci-body');
                if (!body) return;
                if (state.tab === 'checkin') body.innerHTML = renderCheckinTab();
                else if (state.tab === 'rating-hall') body.innerHTML = renderRatingTab('hall');
                else if (state.tab === 'rating-club') body.innerHTML = renderRatingTab('club');
                else if (!state.detailKey) {
                    body.innerHTML = state.tab === 'ranks'
                        ? renderAthleteList('ranks')
                        : renderAthleteList('results');
                }
                bindListHandlers();
            });
        }

        bindListHandlers();

        document.getElementById('lci-detail-back')?.addEventListener('click', () => {
            state.detailKey = null;
            render();
        });

        document.getElementById('lci-slot-cancel')?.addEventListener('click', () => {
            state.slotPick = null;
            render();
        });
        document.getElementById('lci-slot-pick')?.addEventListener('click', (e) => {
            if (e.target === e.currentTarget) {
                state.slotPick = null;
                render();
            }
        });
        root().querySelectorAll('[data-pick-slot]').forEach((btn) => {
            btn.addEventListener('click', async () => {
                const pick = state.slotPick;
                const chosen = Number(btn.getAttribute('data-pick-slot'));
                if (!pick || !chosen || state.busy) return;
                await runCheckin(pick, 'in', chosen);
            });
        });

        document.getElementById('lci-checkout-cancel')?.addEventListener('click', () => {
            state.checkoutAsk = null;
            render();
        });
        document.getElementById('lci-checkout-ask')?.addEventListener('click', (e) => {
            if (e.target === e.currentTarget) {
                state.checkoutAsk = null;
                render();
            }
        });
        document.getElementById('lci-checkout-ok')?.addEventListener('click', async () => {
            const athlete = state.checkoutAsk;
            if (!athlete || state.busy) return;
            state.busy = true;
            try {
                setStatus('Снимаем…');
                const outSlot = athlete.presentSlot || athlete.homeSlot || checkinSlotNow() || 17;
                state.checkoutAsk = null;
                await doCheckin(athlete, 'out', outSlot);
                setStatus('Отметка снята', 'ok');
                render();
            } catch (err) {
                setStatus(err.message || 'Ошибка', 'error');
                render();
            } finally {
                state.busy = false;
            }
        });

        root().querySelectorAll('input[data-result-ex]').forEach((input) => {
            const save = async () => {
                const raw = input.value.trim();
                const num = raw === '' ? 0 : parseFloat(raw.replace(',', '.'));
                const saved = parseFloat(input.dataset.saved || '0') || 0;
                if (Number.isNaN(num) || num === saved || state.busy) return;
                state.busy = true;
                try {
                    setStatus('Сохраняем…');
                    const data = await api('/api/board/tablet_result.php', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({
                            coach: COACH,
                            name: input.dataset.name,
                            athleteId: Number(input.dataset.id || 0),
                            exercise: input.dataset.resultEx,
                            value: num,
                        }),
                    });
                    if (data.state) applyBoard(data.state);
                    input.dataset.saved = String(num);
                    setStatus('Результат сохранён', 'ok');
                    render();
                } catch (err) {
                    setStatus(err.message || 'Ошибка', 'error');
                } finally {
                    state.busy = false;
                }
            };
            input.addEventListener('change', save);
            input.addEventListener('blur', save);
        });

        root().querySelectorAll('[data-rank-idx]').forEach((btn) => {
            btn.addEventListener('click', async () => {
                if (state.busy) return;
                const on = btn.getAttribute('data-on') === '1';
                const next = on ? 0 : 1;
                state.busy = true;
                try {
                    setStatus('Сохраняем ранг…');
                    const data = await api('/api/board/tablet_rank.php', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({
                            coach: COACH,
                            name: btn.dataset.name,
                            athleteId: Number(btn.dataset.id || 0),
                            markIndex: Number(btn.dataset.rankIdx),
                            value: next,
                        }),
                    });
                    if (data.state) applyBoard(data.state);
                    setStatus(next ? 'Норма отмечена' : 'Норма снята', 'ok');
                    render();
                } catch (err) {
                    setStatus(err.message || 'Ошибка', 'error');
                } finally {
                    state.busy = false;
                }
            });
        });
    }

    function bindListHandlers() {
        root().querySelectorAll('[data-checkin-key]').forEach((btn) => {
            btn.addEventListener('click', async () => {
                if (state.busy) return;
                const key = btn.getAttribute('data-checkin-key');
                const athlete = findAthlete(key);
                if (!athlete) return;

                if (athlete.present) {
                    state.checkoutAsk = {
                        key: athlete.key,
                        name: athlete.name,
                        id: athlete.id || 0,
                        photo: athletePhoto(athlete),
                        avatarIndex: athlete.avatarIndex || 1,
                        hasPhoto: athlete.hasPhoto,
                        presentSlot: athlete.presentSlot,
                        homeSlot: athlete.homeSlot,
                    };
                    render();
                    return;
                }

                const autoSlot = checkinSlotNow();
                if (autoSlot == null) {
                    state.slotPick = {
                        key: athlete.key,
                        name: athlete.name,
                        id: athlete.id || 0,
                        photo: athletePhoto(athlete),
                        avatarIndex: athlete.avatarIndex || 1,
                        hasPhoto: athlete.hasPhoto,
                    };
                    render();
                    return;
                }
                await runCheckin(athlete, 'in', autoSlot);
            });
        });

        root().querySelectorAll('[data-open-detail]').forEach((btn) => {
            btn.addEventListener('click', () => {
                state.detailKey = btn.getAttribute('data-open-detail');
                const mode = btn.getAttribute('data-detail-mode');
                if (mode === 'ranks' || mode === 'results') state.tab = mode;
                render();
            });
        });
    }

    async function runCheckin(athlete, action, slot) {
        if (state.busy) return;
        state.busy = true;
        try {
            setStatus(`Отмечаем на ${slotLabel(slot)}…`);
            await doCheckin(athlete, action, slot);
            showFlash(athlete, slot);
            setStatus(`${athlete.name} · ${slotLabel(slot)}`, 'ok');
        } catch (err) {
            setStatus(err.message || 'Ошибка', 'error');
            render();
        } finally {
            state.busy = false;
        }
    }

    function startPoll() {
        if (state.pollTimer) clearInterval(state.pollTimer);
        state.pollTimer = setInterval(async () => {
            if (state.busy || state.flash || state.slotPick || state.checkoutAsk) return;
            try {
                const prevKey = state.detailKey;
                await loadBoard();
                // Не сбрасывать ввод, если фокус в поле результата
                const active = document.activeElement;
                if (active && active.matches && active.matches('input[data-result-ex]')) return;
                state.detailKey = prevKey && findAthlete(prevKey) ? prevKey : state.detailKey;
                render();
            } catch (_) { /* keep last frame */ }
        }, POLL_MS);
    }

    async function boot() {
        const el = root();
        if (!el) return;
        el.innerHTML = '<p class="lci-empty">Загрузка…</p>';
        try {
            await loadBoard();
            render();
            startPoll();
        } catch (err) {
            el.innerHTML = `<p class="lci-empty">Не удалось загрузить: ${esc(err.message || err)}</p>`;
        }
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', boot);
    } else {
        boot();
    }
})();
