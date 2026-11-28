/**
 * Приложение тренера (телефон) /coach-app/
 * Вкладки: Занятие | Результаты | Ранги | Посещаемость | Ещё
 */
(function () {
    const cfg = window.__lca || {};
    const COACH = cfg.coachSlug || 'kasatkin';
    const COACH_NAME = cfg.coachName || 'Касаткин';
    const CABINET_URL = cfg.cabinetUrl || ('/' + COACH + '/training.php');
    const CHECKIN_URL = cfg.checkinUrl || '/checkin/';
    const BOARD_TZ = 'Europe/Samara';
    const POLL_MS = 5000;

    const state = {
        authenticated: false,
        authConfigured: !!cfg.authConfigured,
        board: null,
        tab: 'session', // session | results | ranks | attendance | more
        moreView: 'menu', // menu | rating-hall | rating-club | plan
        query: '',
        filter: 'all', // all | missing | present
        forcedSlot: null,
        detailKey: null,
        slotPick: null,
        checkoutAsk: null,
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
        // attendance
        attendanceDate: '',
        attendanceDay: null,
        attendanceFamilies: [],
        attendanceFamiliesOpen: false,
        attendanceFamilyPick: {},
        attendanceExportOpen: false,
        attendancePreview: null,
        attendancePreviewLoading: false,
        attendanceMarkChoices: {},
        loginError: '',
    };

    function root() {
        return document.getElementById('lca-root');
    }

    function esc(s) {
        return String(s == null ? '' : s)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
    }

    function escAttr(s) {
        return esc(s).replace(/'/g, '&#39;');
    }

    function setStatus(msg, kind) {
        state.status = msg || '';
        state.statusKind = kind || '';
        const el = document.getElementById('lca-status');
        if (!el) return;
        el.textContent = state.status;
        el.className = 'lca-status' + (kind ? ' is-' + kind : '');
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
                hour: Number(parts.find((p) => p.type === 'hour').value),
                minute: Number(parts.find((p) => p.type === 'minute').value),
                second: Number(parts.find((p) => p.type === 'second').value),
            };
        } catch (_) {
            return {
                hour: (dt.getUTCHours() + 4) % 24,
                minute: dt.getUTCMinutes(),
                second: dt.getUTCSeconds(),
            };
        }
    }

    function checkinSlotNow(d) {
        const parts = samaraParts(d);
        const minutes = parts.hour * 60 + parts.minute;
        if (minutes <= 17 * 60 + 25) return 17;
        if (minutes <= 18 * 60 + 25) return 18;
        if (minutes <= 20 * 60 + 30) return 19;
        return null;
    }

    function activeSlot() {
        if (state.forcedSlot != null) return Number(state.forcedSlot);
        return checkinSlotNow();
    }

    function slotLabel(slot) {
        if (slot == null) return '—';
        return String(slot).padStart(2, '0') + ':00';
    }

    function todayIsoLocal() {
        const d = serverNow();
        try {
            const fmt = new Intl.DateTimeFormat('en-CA', {
                timeZone: BOARD_TZ,
                year: 'numeric',
                month: '2-digit',
                day: '2-digit',
            });
            return fmt.format(d);
        } catch (_) {
            const y = d.getFullYear();
            const m = String(d.getMonth() + 1).padStart(2, '0');
            const day = String(d.getDate()).padStart(2, '0');
            return y + '-' + m + '-' + day;
        }
    }

    function formatDateRu(iso) {
        const s = String(iso || '');
        const m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
        if (!m) return s || '—';
        return m[3] + '.' + m[2] + '.' + m[1];
    }

    function athletePhoto(row) {
        const idx = (row && row.avatarIndex) || 1;
        const fallback = '/api/pilot/default_avatar.php?i=' + idx;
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
        const cls = className ? ' class="' + className + '"' : '';
        const idx = (row && row.avatarIndex) || 1;
        const fallback = '/api/pilot/default_avatar.php?i=' + idx;
        return '<img' + cls + ' src="' + esc(athletePhoto(row)) + '" alt="" loading="lazy" decoding="async" onerror="this.onerror=null;this.src=\'' + esc(fallback) + '\'">';
    }

    function rosterAll() {
        return (state.board && (state.board.rosterAll || state.board.roster)) || [];
    }

    function presentList() {
        return (state.board && state.board.present) || [];
    }

    function findAthlete(key) {
        return rosterAll().find((a) => a.key === key) || null;
    }

    function subLabel(a) {
        const sub = a && a.subscription;
        if (!sub) return '';
        if (sub.hasDebt || sub.label === 'D') return 'D';
        const used = Number(sub.used);
        const total = Number(sub.total);
        if (total > 0 && Number.isFinite(used)) return used + '/' + total;
        if (sub.label) {
            const m = String(sub.label).match(/(\d+)\s*(?:из|\/)\s*(\d+)/i);
            if (m) return m[1] + '/' + m[2];
            return String(sub.label);
        }
        return '';
    }

    function rankTitle(row) {
        if (!row) return '—';
        if (row.rankName) return row.rankName;
        const p = row.rankProgress || {};
        if (p.rankName) return p.rankName;
        return p.leagueLabel ? (p.leagueLabel + ' · старт') : 'Без ранга';
    }

    function athleteResultsMeta(a) {
        const hall = a.hallPlace != null ? a.hallPlace : a.place;
        const club = a.clubPlace;
        const rank = rankTitle(a);
        const done = a.rankProgress && a.rankProgress.completed != null ? a.rankProgress.completed : 0;
        const total = a.rankProgress && a.rankProgress.total != null ? a.rankProgress.total : 20;
        const hallPart = hall ? (hall + ' место в зале') : '— место в зале';
        const clubPart = club ? (club + ' в клубе') : '— в клубе';
        return hallPart + ', ' + clubPart + ', ранг: ' + rank + ' ' + done + ' из ' + total + ' упражнений в лиге выполнено';
    }

    function leagueNames(league) {
        const cfgRanks = (state.board && state.board.rankLeagues) || {};
        if (league === 2) return cfgRanks.league2Names || [];
        if (league === 1) return cfgRanks.league1Names || [];
        return cfgRanks.league3Names || [];
    }

    function leagueExercises(league) {
        const cfgRanks = (state.board && state.board.rankLeagues) || {};
        if (league === 2) return cfgRanks.league2Exercises || [];
        if (league === 1) return cfgRanks.league1Exercises || [];
        return cfgRanks.league3Exercises || [];
    }

    function markOffset(league) {
        return league === 3 ? 0 : league === 2 ? 20 : 40;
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
        let nextPresent = Array.isArray(next.present) ? next.present : [];
        const prevPresent = Array.isArray(prev && prev.present) ? prev.present : [];
        const nextDate = String(next.date || '');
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
        state.board = next;
        syncServerTime(next);
        return next;
    }

    async function loadBoard() {
        const data = await api('/api/board/state.php?coach=' + encodeURIComponent(COACH));
        return applyBoard(data);
    }

    async function checkSession() {
        return api('/api/coach/session.php?coach=' + encodeURIComponent(COACH));
    }

    async function login(password) {
        return api('/api/coach/login.php', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ coach: COACH, password }),
        });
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

    function filteredSessionRoster() {
        const q = state.query.trim().toLowerCase();
        let list = rosterAll();
        if (state.filter === 'present') list = list.filter((a) => a.present);
        if (state.filter === 'missing') list = list.filter((a) => !a.present);
        if (q) list = list.filter((a) => String(a.name || '').toLowerCase().includes(q));
        return list;
    }

    function filteredPresentRoster() {
        const q = state.query.trim().toLowerCase();
        let list = presentList().length
            ? presentList()
            : rosterAll().filter((a) => a.present);
        if (q) list = list.filter((a) => String(a.name || '').toLowerCase().includes(q));
        return list;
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
        }, 1400);
    }

    /* ---------- Attendance ---------- */

    function attendanceApiUrl() {
        return '/api/board/attendance.php?coach=' + encodeURIComponent(COACH);
    }

    async function postAttendanceAction(body) {
        return api(attendanceApiUrl(), {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(Object.assign({ coach: COACH }, body || {})),
        });
    }

    async function loadAttendanceDay(date) {
        const day = date || state.attendanceDate || todayIsoLocal();
        state.attendanceDate = day;
        const data = await api(
            attendanceApiUrl() + '&date=' + encodeURIComponent(day)
        );
        state.attendanceDay = data.attendance || null;
        if (Array.isArray(data.families)) state.attendanceFamilies = data.families;
        return state.attendanceDay;
    }

    function attendancePaymentOptions() {
        return [
            { value: '', label: 'Выберите…' },
            { value: 'Д', label: 'Д' },
            { value: '490', label: '490 (пробное)' },
            { value: '650', label: '650 (разовое)' },
            { value: '4600', label: '4600 → 1/8' },
            { value: '5750', label: '5750 → 1/10' },
            { value: '+', label: '+ свой абонемент' },
        ];
    }

    function markValueFromPaymentChoice(choice) {
        if (!choice || !choice.type) return '';
        const t = choice.type;
        if (t === 'Д' || t === '490' || t === '650') return t;
        if (t === '4600') return '1/8 4600';
        if (t === '5750') return '1/10 5750';
        if (t === '+') {
            const sum = String(choice.sum || '').trim();
            const sessions = parseInt(choice.sessions, 10);
            if (!sum || !sessions || sessions < 1) return '';
            return '1/' + sessions + ' ' + sum;
        }
        if (t === 'auto' && choice.mark) return String(choice.mark);
        return '';
    }

    function dayAttendanceNames() {
        const att = state.attendanceDay || { groups: [] };
        const names = [];
        const seen = {};
        (att.groups || []).forEach((g) => {
            (g.athletes || []).forEach((a) => {
                const n = String(a.name || '').trim();
                if (!n || seen[n]) return;
                seen[n] = true;
                names.push(n);
            });
        });
        return names;
    }

    function collectAttendanceExportMarks() {
        const results = (state.attendancePreview && state.attendancePreview.results) || [];
        const marks = [];
        const missingPay = [];
        const notFound = [];
        results.forEach((row) => {
            const name = row.name || '';
            if (!name) return;
            if (row.status === 'already_marked') return;
            if (row.status === 'not_found') {
                notFound.push(name);
                return;
            }
            if (row.status === 'active_sub' && row.proposedMark) {
                marks.push({ name, mark: String(row.proposedMark) });
                return;
            }
            const choice = state.attendanceMarkChoices[name];
            const mark = markValueFromPaymentChoice(choice);
            if (!mark) {
                missingPay.push(name);
                return;
            }
            marks.push({ name, mark });
        });
        return { marks, missingPay, notFound };
    }

    async function openAttendanceExport() {
        const att = state.attendanceDay;
        if (!att || !(att.total > 0)) {
            setStatus('За этот день никто не отметился', 'error');
            return;
        }
        state.attendanceExportOpen = true;
        state.attendancePreviewLoading = true;
        state.attendancePreview = null;
        state.attendanceMarkChoices = {};
        render();
        setStatus('Считаем абонементы…');
        try {
            const data = await postAttendanceAction({
                action: 'preview',
                date: state.attendanceDate || todayIsoLocal(),
            });
            state.attendancePreview = data;
            if (Array.isArray(data.families)) state.attendanceFamilies = data.families;
            (data.results || []).forEach((row) => {
                if (row.status === 'active_sub' && row.proposedMark) {
                    state.attendanceMarkChoices[row.name] = { type: 'auto', mark: row.proposedMark };
                }
            });
            state.attendancePreviewLoading = false;
            const src = data.previewSource === 'sheets' ? ' (Google)' : ' (сервер)';
            setStatus((data.message || '') + src);
            render();
        } catch (err) {
            state.attendancePreviewLoading = false;
            state.attendanceExportOpen = false;
            setStatus(err.message || 'Ошибка превью', 'error');
            render();
        }
    }

    async function exportAttendanceDay() {
        const packed = collectAttendanceExportMarks();
        if (packed.missingPay.length) {
            setStatus(
                'Укажите оплату: ' + packed.missingPay.slice(0, 5).join(', ')
                    + (packed.missingPay.length > 5 ? '…' : ''),
                'error'
            );
            return;
        }
        if (!packed.marks.length) {
            setStatus(
                packed.notFound.length
                    ? 'Некого заносить: дети не найдены в ведомости'
                    : 'Некого заносить (все уже отмечены или список пуст)',
                'error'
            );
            return;
        }
        try {
            setStatus('Заносим посещаемость…');
            const data = await postAttendanceAction({
                action: 'export',
                date: state.attendanceDate || todayIsoLocal(),
                marks: packed.marks,
            });
            if (data.attendance) state.attendanceDay = data.attendance;
            if (Array.isArray(data.families)) state.attendanceFamilies = data.families;
            if (data.state) applyBoard(data.state, { trustEmptyPresent: true });
            state.attendanceExportOpen = false;
            state.attendancePreview = null;
            let msg = (data.export && data.export.message) || 'Готово';
            if (packed.notFound.length) {
                msg += '. Не найдены в таблице: ' + packed.notFound.join(', ');
            }
            const ok = !(data.export && data.export.sheetsOk === false);
            setStatus(msg, ok ? 'ok' : 'error');
            render();
        } catch (err) {
            setStatus(err.message || 'Ошибка заноса', 'error');
        }
    }

    /* ---------- Ratings / plans ---------- */

    async function ensureRatings(force) {
        const fresh = state.ratings && (Date.now() - (state.ratingsAt || 0) < 25000);
        if (!force && fresh) return state.ratings;
        if (state.ratingsLoading) return state.ratings;
        state.ratingsLoading = true;
        try {
            const data = await api('/api/board/ratings.php?coach=' + encodeURIComponent(COACH));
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

    async function activatePlan(planId) {
        const data = await api('/api/board/plans.php?coach=' + encodeURIComponent(COACH), {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ coach: COACH, action: 'activate', id: planId }),
        });
        if (data.state) applyBoard(data.state, { trustEmptyPresent: true });
        return data;
    }

    /* ---------- Render pieces ---------- */

    function renderLogin() {
        return `
            <div class="lca-gate">
                <form class="lca-card" id="lca-login-form">
                    <img src="/images/legion-logo.png" alt="">
                    <h2>Тренер</h2>
                    <p>${esc(COACH_NAME)} · отметки, результаты и занос в Google</p>
                    ${state.authConfigured
                        ? `<input class="lca-input" type="password" name="password" placeholder="Пароль" autocomplete="current-password" required>
                           <button class="lca-btn lca-btn--primary lca-btn-block" type="submit">Войти</button>`
                        : '<p class="lca-note">Пароль не настроен. Скопируйте api/coach_auth.example.php → api/coach_auth.php</p>'}
                    ${state.loginError ? `<p class="lca-status is-error">${esc(state.loginError)}</p>` : ''}
                </form>
            </div>`;
    }

    function renderSessionTab() {
        const suggest = checkinSlotNow();
        const forced = state.forcedSlot;
        const list = filteredSessionRoster();
        const presentCount = rosterAll().filter((a) => a.present).length;
        return `
            <div class="lca-toolbar">
                <div class="lca-slot-row">
                    ${[17, 18, 19].map((h) => `
                        <button type="button" class="lca-slot-btn${Number(forced) === h ? ' is-active' : ''}${Number(suggest) === h && forced == null ? ' is-suggested' : ''}" data-force-slot="${h}">
                            ${slotLabel(h)}
                        </button>`).join('')}
                </div>
                <div class="lca-filters">
                    <button type="button" class="lca-filter${state.filter === 'all' ? ' is-active' : ''}" data-filter="all">Все</button>
                    <button type="button" class="lca-filter${state.filter === 'missing' ? ' is-active' : ''}" data-filter="missing">Не отмечены</button>
                    <button type="button" class="lca-filter${state.filter === 'present' ? ' is-active' : ''}" data-filter="present">На зале · ${presentCount}</button>
                </div>
                <input class="lca-search" id="lca-search" type="search" placeholder="Поиск по ФИО…" value="${esc(state.query)}" autocomplete="off">
            </div>
            ${!list.length
                ? `<p class="lca-empty">${state.query || state.filter !== 'all' ? 'Никого не найдено' : 'Список группы пуст'}</p>`
                : `<div class="lca-list">                ${list.map((a) => {
                    const sub = subLabel(a);
                    const subHtml = sub
                        ? (sub === 'D'
                            ? '<span class="lca-sub lca-sub--debt">D</span>'
                            : '<span class="lca-sub">' + esc(sub) + '</span>')
                        : '';
                    const actionHint = a.present
                        ? esc(slotLabel(a.presentSlot || a.homeSlot))
                        : 'доотметить';
                    const small = [subHtml, actionHint].filter(Boolean).join(' · ');
                    return `
                        <button type="button" class="lca-row${a.present ? ' is-on' : ''}${sub === 'D' ? ' has-debt' : ''}" data-checkin-key="${esc(a.key)}">
                            ${avaImgHtml(a)}
                            <div>
                                <strong>${esc(a.name)}</strong>
                                <small>${small}</small>
                            </div>
                            <span class="lca-badge${a.present ? ' is-on' : ''}">${a.present ? '✓' : '—'}</span>
                        </button>`;
                }).join('')}</div>`}`;
    }

    function renderAthletePicker(mode) {
        const list = filteredPresentRoster();
        if (!list.length) {
            return '<p class="lca-empty">Сначала отметьте детей во вкладке «Занятие».</p>';
        }
        return `
            <input class="lca-search" id="lca-search" type="search" placeholder="Поиск…" value="${esc(state.query)}" autocomplete="off">
            <div class="lca-list">
                ${list.map((a) => `
                    <button type="button" class="lca-row" data-open-detail="${esc(a.key)}" data-detail-mode="${esc(mode)}">
                        ${avaImgHtml(a)}
                        <div>
                            <strong>${esc(a.name)}</strong>
                            <small>${esc(athleteResultsMeta(a))}</small>
                        </div>
                        <span class="lca-badge">›</span>
                    </button>`).join('')}
            </div>`;
    }

    function renderResultsDetail(athlete) {
        const exercises = (state.board && state.board.exercises) || [];
        return `
            <div class="lca-detail">
                <button type="button" class="lca-btn lca-btn--ghost" id="lca-detail-back">← К списку</button>
                <div class="lca-detail-head">
                    ${avaImgHtml(athlete)}
                    <div>
                        <h2>${esc(athlete.name)}</h2>
                        <small>${esc(athleteResultsMeta(athlete))}</small>
                    </div>
                </div>
                <div class="lca-ex-grid">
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
        const league = (athlete.rankProgress && athlete.rankProgress.league) || athlete.league || 3;
        const offset = markOffset(league);
        const names = leagueNames(league);
        const exercisesRank = leagueExercises(league);
        const marks = athlete.rankMarks || [];
        const chips = Array.from({ length: 20 }, (_, i) => {
            const on = !!marks[offset + i];
            return { on, idx: offset + i, label: names[i] || ('Норма ' + (i + 1)), ex: exercisesRank[i] || '' };
        });
        chips.sort((x, y) => Number(x.on) - Number(y.on) || x.idx - y.idx);
        return `
            <div class="lca-detail">
                <button type="button" class="lca-btn lca-btn--ghost" id="lca-detail-back">← К списку</button>
                <div class="lca-detail-head">
                    ${avaImgHtml(athlete)}
                    <div>
                        <h2>${esc(athlete.name)}</h2>
                        <small>${esc(athleteResultsMeta(athlete))}</small>
                    </div>
                </div>
                <div class="lca-rank-grid">
                    ${chips.map((c) => `
                        <button type="button" class="lca-rank-chip${c.on ? ' is-on' : ''}"
                            data-rank-idx="${c.idx}"
                            data-name="${esc(athlete.name)}"
                            data-id="${athlete.id || 0}"
                            data-on="${c.on ? 1 : 0}">
                            ${esc(c.label)}
                            <small>${esc(c.ex)}</small>
                        </button>`).join('')}
                </div>
            </div>`;
    }

    function renderAttendanceExportPreview() {
        if (state.attendancePreviewLoading) {
            return '<div class="lca-att-row is-muted">Сверяем с ведомостью…</div>';
        }
        const results = (state.attendancePreview && state.attendancePreview.results) || [];
        if (!results.length) {
            return '<div class="lca-att-row is-muted">Нет данных превью</div>';
        }
        const opts = attendancePaymentOptions();
        return results.map((row) => {
            const name = row.name || '';
            const status = row.status || '';
            const choice = state.attendanceMarkChoices[name] || { type: '' };
            let right = '';
            let rowClass = 'lca-att-row';
            if (status === 'active_sub') {
                rowClass += ' is-auto';
                right = '<span class="lca-att-mark-badge">→ ' + esc(row.proposedMark || '') + '</span>';
            } else if (status === 'already_marked') {
                rowClass += ' is-done';
                right = '<span class="lca-att-mark-badge">уже ' + esc(row.currentMark || row.proposedMark || '') + '</span>';
            } else if (status === 'not_found') {
                rowClass += ' is-missing';
                right = '<span class="lca-att-mark-badge">нет в таблице</span>';
            } else {
                rowClass += ' is-pay';
                const optionsHtml = opts.map((o) =>
                    '<option value="' + escAttr(o.value) + '"' + (choice.type === o.value ? ' selected' : '') + '>' + esc(o.label) + '</option>'
                ).join('');
                let custom = '';
                if (choice.type === '+') {
                    custom = `
                        <div class="lca-att-custom">
                            <input type="number" min="1" step="1" placeholder="Сумма" data-att-custom="sum" data-att-name="${escAttr(name)}" value="${escAttr(choice.sum || '')}">
                            <input type="number" min="1" step="1" placeholder="Занятий" data-att-custom="sessions" data-att-name="${escAttr(name)}" value="${escAttr(choice.sessions || '')}">
                        </div>`;
                }
                right = '<select class="lca-att-pay-select" data-att-pay="' + escAttr(name) + '">' + optionsHtml + '</select>' + custom;
            }
            return `
                <div class="${rowClass}">
                    <div class="lca-att-row-main">
                        <strong>${esc(name)}</strong>
                        <span class="lca-att-row-msg">${esc(row.message || '')}</span>
                        ${right}
                    </div>
                </div>`;
        }).join('');
    }

    function renderAttendanceFamilies() {
        const names = dayAttendanceNames();
        const families = state.attendanceFamilies || [];
        const open = !!state.attendanceFamiliesOpen;
        const familyHtml = families.length
            ? `<ul class="lca-family-list">${families.map((g, idx) => `
                <li>
                    <span>${g.map((n) => esc(n)).join(' + ')}</span>
                    <button type="button" class="lca-btn" data-att-family-unlink="${idx}">Удалить</button>
                </li>`).join('')}</ul>`
            : '<p class="lca-note">Пока нет связок.</p>';
        const pickHtml = names.length
            ? `<div class="lca-family-pick">${names.map((n) => `
                <label class="lca-family-pick-item">
                    <input type="checkbox" data-att-family-pick="${escAttr(n)}" ${state.attendanceFamilyPick[n] ? 'checked' : ''}>
                    <span>${esc(n)}</span>
                </label>`).join('')}</div>
                <button type="button" class="lca-btn lca-btn-block" id="lca-att-family-link">Связать выбранных</button>`
            : '<p class="lca-note">Отметьте детей — появятся для связки.</p>';
        return `
            <div class="lca-att-group">
                <button type="button" class="lca-btn lca-btn--ghost lca-btn-block" data-att-family-toggle>
                    Семейный АБ · ${families.length || 0}${open ? ' ▴' : ' ▾'}
                </button>
                ${open ? `<div style="margin-top:10px">${familyHtml}${pickHtml}</div>` : ''}
            </div>`;
    }

    function renderAttendanceTab() {
        if (!state.attendanceDate) state.attendanceDate = todayIsoLocal();
        const att = state.attendanceDay || {
            date: state.attendanceDate,
            total: 0,
            groups: [],
            export: null,
            sheetsConfigured: false,
        };
        const groups = att.groups || [];

        if (state.attendanceExportOpen) {
            return `
                <div class="lca-att-head">
                    <button type="button" class="lca-btn lca-btn--ghost" id="lca-att-export-cancel">← Назад</button>
                    <p class="lca-note">${esc(formatDateRu(state.attendanceDate))} · ${att.total || 0} чел. Проверьте отметки и занесите.</p>
                    <div class="lca-att-preview">${renderAttendanceExportPreview()}</div>
                    <button type="button" class="lca-btn lca-btn--primary lca-btn--lg lca-btn-block" id="lca-att-confirm" ${state.attendancePreviewLoading ? 'disabled' : ''}>Занести</button>
                </div>`;
        }

        const groupsHtml = groups.some((g) => g.count > 0)
            ? groups.map((g) => `
                <div class="lca-att-group">
                    <div class="lca-att-group-head">
                        <strong>${esc(g.label)}</strong>
                        <span>${g.count} чел.</span>
                    </div>
                    <ul class="lca-att-list">
                        ${(g.athletes || []).map((a) => '<li>' + esc(a.name) + '</li>').join('') || '<li>Никого</li>'}
                    </ul>
                </div>`).join('')
            : '<p class="lca-empty">За этот день пока никто не отметился.</p>';

        return `
            <div class="lca-att-head">
                <input class="lca-att-date" id="lca-att-date" type="date" value="${esc(state.attendanceDate)}">
                <button type="button" class="lca-btn lca-btn--primary lca-btn--lg lca-btn-block" id="lca-att-export" ${!(att.total > 0) ? 'disabled' : ''}>Занести отметки</button>
                ${att.export ? `<p class="lca-note">Последний занос: ${esc(att.export.message || '')}</p>` : ''}
                ${!att.sheetsConfigured ? '<p class="lca-note">Webhook Google ещё не настроен на сервере.</p>' : ''}
                <p class="lca-note">МойКласс — во вкладке «Посещаемость» полного кабинета тренера.</p>
            </div>
            ${groupsHtml}
            ${renderAttendanceFamilies()}`;
    }

    function renderRating(kind) {
        if (state.ratingsLoading && !state.ratings) {
            return '<p class="lca-empty">Загружаем рейтинг…</p>';
        }
        const list = ((state.ratings && state.ratings[kind]) || []);
        const q = state.query.trim().toLowerCase();
        const rows = q ? list.filter((a) => String(a.name || '').toLowerCase().includes(q)) : list;
        if (!rows.length) {
            return `<p class="lca-empty">${q ? 'Никого не найдено' : 'Пока нет результатов'}</p>`;
        }
        return `
            <button type="button" class="lca-btn lca-btn--ghost" data-more-view="menu">← Ещё</button>
            <input class="lca-search" id="lca-search" type="search" placeholder="Поиск…" value="${esc(state.query)}" autocomplete="off">
            <ol class="lca-rating-list">
                ${rows.map((a) => `
                    <li class="lca-rating-row${!a.coachSlug || a.coachSlug === COACH ? ' is-group' : ''}">
                        <span class="lca-rating-place">${a.place || '—'}</span>
                        ${avaImgHtml(a, 'lca-rating-ava')}
                        <div class="lca-rating-meta">
                            <strong>${esc(a.name)}</strong>
                            <small>${kind === 'club' && a.coachName ? esc(a.coachName) : ''}</small>
                        </div>
                        ${a.total != null ? `<span class="lca-rating-points">${a.total}</span>` : ''}
                    </li>`).join('')}
            </ol>`;
    }

    function renderPlan() {
        const plans = (state.board && state.board.plans) || [];
        const activeId = (state.board && state.board.activePlanId) || '';
        return `
            <button type="button" class="lca-btn lca-btn--ghost" data-more-view="menu">← Ещё</button>
            ${!plans.length
                ? '<p class="lca-empty">Нет сохранённых планов. Создайте в полном кабинете.</p>'
                : `<div class="lca-menu">${plans.map((p) => {
                    const active = String(p.id) === String(activeId);
                    const preview = String(p.text || '').trim().split('\n').slice(0, 4).join('\n');
                    return `
                        <div class="lca-plan-card${active ? ' is-active' : ''}">
                            <strong>${esc(p.title || p.date || 'План')}</strong>
                            <div class="lca-plan-text">${esc(preview || 'Пустой план')}</div>
                            <button type="button" class="lca-btn${active ? '' : ' lca-btn--primary'}" data-activate-plan="${esc(p.id)}" ${active ? 'disabled' : ''}>
                                ${active ? 'Активен' : 'Сделать активным'}
                            </button>
                        </div>`;
                }).join('')}</div>`}`;
    }

    function renderMoreTab() {
        if (state.moreView === 'rating-hall') return renderRating('hall');
        if (state.moreView === 'rating-club') return renderRating('club');
        if (state.moreView === 'plan') return renderPlan();
        return `
            <div class="lca-menu">
                <p class="lca-note">Дополнительно на телефоне и ссылки в полный кабинет.</p>
                <button type="button" class="lca-btn lca-btn-block" data-more-view="rating-hall">Рейтинг зала</button>
                <button type="button" class="lca-btn lca-btn-block" data-more-view="rating-club">Общий рейтинг</button>
                <button type="button" class="lca-btn lca-btn-block" data-more-view="plan">План занятия</button>
                <a class="lca-btn lca-btn-block" href="${esc(CHECKIN_URL)}" target="_blank" rel="noopener">Самоотметка детей (/checkin)</a>
                <a class="lca-btn lca-btn-block" href="${esc(CABINET_URL)}" target="_blank" rel="noopener">Полный кабинет</a>
                <button type="button" class="lca-btn lca-btn--ghost lca-btn-block" id="lca-logout">Выйти</button>
            </div>`;
    }

    function renderBody() {
        if (state.tab === 'session') return renderSessionTab();
        if (state.tab === 'attendance') return renderAttendanceTab();
        if (state.tab === 'more') return renderMoreTab();
        if (state.detailKey) {
            const athlete = findAthlete(state.detailKey);
            if (!athlete) {
                state.detailKey = null;
                return state.tab === 'ranks' ? renderAthletePicker('ranks') : renderAthletePicker('results');
            }
            return state.tab === 'ranks' ? renderRanksDetail(athlete) : renderResultsDetail(athlete);
        }
        return state.tab === 'ranks' ? renderAthletePicker('ranks') : renderAthletePicker('results');
    }

    function headerChip() {
        const slot = activeSlot();
        const date = (state.board && state.board.date) || todayIsoLocal();
        if (state.tab === 'attendance') return formatDateRu(state.attendanceDate || date);
        if (slot == null) return 'Слот вручную';
        return 'Слот ' + slotLabel(slot);
    }

    function renderFlash() {
        if (!state.flash) return '';
        const f = state.flash;
        const fallback = '/api/pilot/default_avatar.php?i=' + (f.avatarIndex || 1);
        return `
            <div class="lca-flash">
                <div class="lca-flash-card">
                    <img src="${esc(f.photo || fallback)}" alt="" onerror="this.onerror=null;this.src='${esc(fallback)}'">
                    <h2>Готово</h2>
                    <p><strong>${esc(f.name)}</strong></p>
                    <p>${esc(slotLabel(f.slot))}</p>
                </div>
            </div>`;
    }

    function renderSlotPick() {
        if (!state.slotPick) return '';
        const pick = state.slotPick;
        const suggest = checkinSlotNow();
        return `
            <div class="lca-modal" id="lca-slot-pick">
                <div class="lca-card">
                    ${avaImgHtml(pick)}
                    <h2>${esc(pick.name)}</h2>
                    <p>На какую группу?</p>
                    <div class="lca-slot-row">
                        ${[17, 18, 19].map((h) => `
                            <button type="button" class="lca-slot-btn${Number(suggest) === h ? ' is-suggested' : ''}" data-pick-slot="${h}">${slotLabel(h)}</button>
                        `).join('')}
                    </div>
                    <button type="button" class="lca-btn lca-btn--ghost" id="lca-slot-cancel">Отмена</button>
                </div>
            </div>`;
    }

    function renderCheckoutAsk() {
        if (!state.checkoutAsk) return '';
        const a = state.checkoutAsk;
        return `
            <div class="lca-modal" id="lca-checkout-ask">
                <div class="lca-card">
                    ${avaImgHtml(a)}
                    <h2>Удалить отметку?</h2>
                    <p>Снять <strong>${esc(a.name)}</strong> с занятия?</p>
                    <div class="lca-confirm-actions">
                        <button type="button" class="lca-btn lca-btn--primary lca-btn--lg" id="lca-checkout-ok">ОК</button>
                        <button type="button" class="lca-btn lca-btn--ghost lca-btn--lg" id="lca-checkout-cancel">Отмена</button>
                    </div>
                </div>
            </div>`;
    }

    function renderApp() {
        const hintIdle = activeSlot() == null && state.tab === 'session';
        return `
            <div class="lca-app">
                <header class="lca-header">
                    <div class="lca-brand">
                        <img class="lca-logo" src="/images/legion-logo.png" alt="">
                        <div>
                            <h1>Тренер</h1>
                            <small>${esc(COACH_NAME)}</small>
                        </div>
                    </div>
                    <div class="lca-chip${hintIdle ? ' is-idle' : ''}">${esc(headerChip())}</div>
                </header>
                <div class="lca-main" id="lca-body">${renderBody()}</div>
                <p id="lca-status" class="lca-status${state.statusKind ? ' is-' + state.statusKind : ''}">${esc(state.status)}</p>
            </div>
            <nav class="lca-nav" aria-label="Разделы">
                <button type="button" class="lca-nav-btn${state.tab === 'session' ? ' is-active' : ''}" data-tab="session">Занятие</button>
                <button type="button" class="lca-nav-btn${state.tab === 'results' ? ' is-active' : ''}" data-tab="results">Результаты</button>
                <button type="button" class="lca-nav-btn${state.tab === 'ranks' ? ' is-active' : ''}" data-tab="ranks">Ранги</button>
                <button type="button" class="lca-nav-btn${state.tab === 'attendance' ? ' is-active' : ''}" data-tab="attendance">Посещ.</button>
                <button type="button" class="lca-nav-btn${state.tab === 'more' ? ' is-active' : ''}" data-tab="more">Ещё</button>
            </nav>
            ${renderSlotPick()}
            ${renderCheckoutAsk()}
            ${renderFlash()}`;
    }

    function render() {
        const el = root();
        if (!el) return;
        if (!state.authenticated) {
            el.innerHTML = renderLogin();
            bindLogin();
            return;
        }
        el.innerHTML = renderApp();
        bindUi();
    }

    function bindLogin() {
        document.getElementById('lca-login-form')?.addEventListener('submit', async (e) => {
            e.preventDefault();
            const fd = new FormData(e.target);
            const password = String(fd.get('password') || '');
            state.loginError = '';
            try {
                await login(password);
                state.authenticated = true;
                setStatus('');
                await loadBoard();
                render();
                startPoll();
            } catch (err) {
                state.loginError = err.message || 'Ошибка входа';
                render();
            }
        });
    }

    async function runCheckin(athlete, action, slot) {
        if (state.busy) return;
        state.busy = true;
        try {
            setStatus('Отмечаем на ' + slotLabel(slot) + '…');
            await doCheckin(athlete, action, slot);
            showFlash(athlete, slot);
            setStatus(athlete.name + ' · ' + slotLabel(slot), 'ok');
        } catch (err) {
            setStatus(err.message || 'Ошибка', 'error');
            render();
        } finally {
            state.busy = false;
        }
    }

    function bindSearch() {
        const search = document.getElementById('lca-search');
        if (!search) return;
        search.addEventListener('input', () => {
            state.query = search.value || '';
            const body = document.getElementById('lca-body');
            if (!body) return;
            if (state.tab === 'session') body.innerHTML = renderSessionTab();
            else if (state.tab === 'more' && (state.moreView === 'rating-hall' || state.moreView === 'rating-club')) {
                body.innerHTML = renderRating(state.moreView === 'rating-hall' ? 'hall' : 'club');
            } else if (!state.detailKey && (state.tab === 'results' || state.tab === 'ranks')) {
                body.innerHTML = renderAthletePicker(state.tab);
            }
            bindListHandlers();
            bindMoreHandlers();
            bindSessionExtra();
        });
    }

    function bindSessionExtra() {
        root().querySelectorAll('[data-force-slot]').forEach((btn) => {
            btn.addEventListener('click', () => {
                const h = Number(btn.getAttribute('data-force-slot'));
                state.forcedSlot = state.forcedSlot === h ? null : h;
                render();
            });
        });
        root().querySelectorAll('[data-filter]').forEach((btn) => {
            btn.addEventListener('click', () => {
                state.filter = btn.getAttribute('data-filter') || 'all';
                render();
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
                    state.checkoutAsk = athlete;
                    render();
                    return;
                }
                const autoSlot = activeSlot();
                if (autoSlot == null) {
                    state.slotPick = athlete;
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

    function bindMoreHandlers() {
        root().querySelectorAll('[data-more-view]').forEach((btn) => {
            btn.addEventListener('click', async () => {
                state.moreView = btn.getAttribute('data-more-view') || 'menu';
                state.query = '';
                render();
                if (state.moreView === 'rating-hall' || state.moreView === 'rating-club') {
                    try {
                        await ensureRatings(false);
                        if (state.tab === 'more') render();
                    } catch (err) {
                        setStatus(err.message || 'Не удалось загрузить рейтинг', 'error');
                    }
                }
            });
        });
        root().querySelectorAll('[data-activate-plan]').forEach((btn) => {
            btn.addEventListener('click', async () => {
                if (state.busy) return;
                state.busy = true;
                try {
                    setStatus('Активируем план…');
                    await activatePlan(btn.getAttribute('data-activate-plan'));
                    setStatus('План активен', 'ok');
                    render();
                } catch (err) {
                    setStatus(err.message || 'Ошибка', 'error');
                } finally {
                    state.busy = false;
                }
            });
        });
    }

    function bindAttendanceHandlers() {
        document.getElementById('lca-att-date')?.addEventListener('change', async (e) => {
            state.attendanceDate = e.target.value || todayIsoLocal();
            state.attendanceExportOpen = false;
            state.attendancePreview = null;
            try {
                setStatus('Загрузка…');
                await loadAttendanceDay(state.attendanceDate);
                setStatus('');
                render();
            } catch (err) {
                setStatus(err.message || 'Ошибка загрузки', 'error');
                render();
            }
        });
        document.getElementById('lca-att-export')?.addEventListener('click', () => openAttendanceExport());
        document.getElementById('lca-att-export-cancel')?.addEventListener('click', () => {
            state.attendanceExportOpen = false;
            state.attendancePreview = null;
            render();
        });
        document.getElementById('lca-att-confirm')?.addEventListener('click', () => exportAttendanceDay());
        root().querySelector('[data-att-family-toggle]')?.addEventListener('click', () => {
            state.attendanceFamiliesOpen = !state.attendanceFamiliesOpen;
            render();
        });
        root().querySelectorAll('[data-att-family-pick]').forEach((el) => {
            el.addEventListener('change', () => {
                const name = el.getAttribute('data-att-family-pick') || '';
                state.attendanceFamilyPick[name] = !!el.checked;
            });
        });
        document.getElementById('lca-att-family-link')?.addEventListener('click', async () => {
            const picked = Object.keys(state.attendanceFamilyPick).filter((n) => state.attendanceFamilyPick[n]);
            if (picked.length < 2) {
                setStatus('Выберите минимум двух детей', 'error');
                return;
            }
            try {
                const data = await postAttendanceAction({ action: 'add_family', names: picked });
                state.attendanceFamilies = Array.isArray(data.families) ? data.families : [];
                state.attendanceFamilyPick = {};
                setStatus('Семейный абонемент сохранён', 'ok');
                render();
            } catch (err) {
                setStatus(err.message || 'Ошибка', 'error');
            }
        });
        root().querySelectorAll('[data-att-family-unlink]').forEach((btn) => {
            btn.addEventListener('click', async () => {
                try {
                    const data = await postAttendanceAction({
                        action: 'remove_family',
                        index: Number(btn.getAttribute('data-att-family-unlink')),
                    });
                    state.attendanceFamilies = Array.isArray(data.families) ? data.families : [];
                    setStatus('Связка удалена', 'ok');
                    render();
                } catch (err) {
                    setStatus(err.message || 'Ошибка', 'error');
                }
            });
        });
        root().querySelectorAll('[data-att-pay]').forEach((sel) => {
            sel.addEventListener('change', () => {
                const name = sel.getAttribute('data-att-pay') || '';
                state.attendanceMarkChoices[name] = { type: sel.value || '', sum: '', sessions: '' };
                const body = document.getElementById('lca-body');
                if (body && state.attendanceExportOpen) {
                    body.innerHTML = renderAttendanceTab();
                    bindAttendanceHandlers();
                }
            });
        });
        root().querySelectorAll('[data-att-custom]').forEach((input) => {
            input.addEventListener('input', () => {
                const name = input.getAttribute('data-att-name') || '';
                const field = input.getAttribute('data-att-custom');
                const cur = state.attendanceMarkChoices[name] || { type: '+' };
                cur.type = '+';
                if (field === 'sum') cur.sum = input.value;
                if (field === 'sessions') cur.sessions = input.value;
                state.attendanceMarkChoices[name] = cur;
            });
        });
    }

    function bindUi() {
        root().querySelectorAll('.lca-nav [data-tab]').forEach((btn) => {
            btn.addEventListener('click', async () => {
                const tab = btn.getAttribute('data-tab') || 'session';
                state.tab = tab;
                state.detailKey = null;
                state.slotPick = null;
                state.checkoutAsk = null;
                state.moreView = 'menu';
                state.query = '';
                if (tab !== 'attendance') {
                    state.attendanceExportOpen = false;
                }
                render();
                if (tab === 'attendance') {
                    try {
                        if (!state.attendanceDate) state.attendanceDate = todayIsoLocal();
                        setStatus('Загрузка…');
                        await loadAttendanceDay(state.attendanceDate);
                        setStatus('');
                        render();
                    } catch (err) {
                        setStatus(err.message || 'Ошибка загрузки', 'error');
                    }
                }
            });
        });

        bindSearch();
        bindSessionExtra();
        bindListHandlers();
        bindMoreHandlers();
        if (state.tab === 'attendance') bindAttendanceHandlers();

        document.getElementById('lca-detail-back')?.addEventListener('click', () => {
            state.detailKey = null;
            render();
        });

        document.getElementById('lca-slot-cancel')?.addEventListener('click', () => {
            state.slotPick = null;
            render();
        });
        root().querySelectorAll('[data-pick-slot]').forEach((btn) => {
            btn.addEventListener('click', async () => {
                const pick = state.slotPick;
                const chosen = Number(btn.getAttribute('data-pick-slot'));
                if (!pick || !chosen || state.busy) return;
                await runCheckin(pick, 'in', chosen);
            });
        });

        document.getElementById('lca-checkout-cancel')?.addEventListener('click', () => {
            state.checkoutAsk = null;
            render();
        });
        document.getElementById('lca-checkout-ok')?.addEventListener('click', async () => {
            const athlete = state.checkoutAsk;
            if (!athlete || state.busy) return;
            state.busy = true;
            try {
                setStatus('Снимаем…');
                const outSlot = athlete.presentSlot || athlete.homeSlot || activeSlot() || 17;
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

        document.getElementById('lca-logout')?.addEventListener('click', async () => {
            try {
                await api('/api/coach/logout.php?coach=' + encodeURIComponent(COACH), { method: 'POST' });
            } catch (_) { /* ignore */ }
            state.authenticated = false;
            state.board = null;
            if (state.pollTimer) clearInterval(state.pollTimer);
            render();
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

    function startPoll() {
        if (state.pollTimer) clearInterval(state.pollTimer);
        state.pollTimer = setInterval(async () => {
            if (!state.authenticated || state.busy || state.flash || state.slotPick || state.checkoutAsk || state.attendanceExportOpen) return;
            try {
                const prevKey = state.detailKey;
                await loadBoard();
                const active = document.activeElement;
                if (active && active.matches && active.matches('input[data-result-ex], .lca-search, .lca-att-date, .lca-att-pay-select, [data-att-custom]')) return;
                state.detailKey = prevKey && findAthlete(prevKey) ? prevKey : state.detailKey;
                render();
            } catch (_) { /* keep last frame */ }
        }, POLL_MS);
    }

    async function boot() {
        const el = root();
        if (!el) return;
        el.innerHTML = '<p class="lca-empty">Загрузка…</p>';
        try {
            const session = await checkSession();
            state.authenticated = !!session.authenticated;
            state.authConfigured = session.authConfigured != null ? !!session.authConfigured : state.authConfigured;
            if (state.authenticated) {
                await loadBoard();
                render();
                startPoll();
            } else {
                render();
            }
        } catch (err) {
            el.innerHTML = '<p class="lca-empty">Не удалось загрузить: ' + esc(err.message || err) + '</p>';
        }
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', boot);
    } else {
        boot();
    }
})();
