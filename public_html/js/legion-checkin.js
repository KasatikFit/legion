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
        tab: 'checkin', // checkin | results | ranks
        query: '',
        detailKey: null,
        slotPick: null,
        flash: null,
        flashTimer: null,
        status: '',
        statusKind: '',
        serverOffsetMs: 0,
        pollTimer: null,
        busy: false,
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
        return p.leagueLabel ? `${p.leagueLabel} · старт` : 'Без ранга';
    }

    async function loadBoard() {
        const data = await api(`/api/board/state.php?coach=${encodeURIComponent(COACH)}`);
        syncServerTime(data);
        state.board = data;
        return data;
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
        if (data.state) {
            syncServerTime(data.state);
            state.board = data.state;
        }
        state.slotPick = null;
        return data;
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

    function renderCheckinTab() {
        const list = filteredRoster();
        if (!list.length) {
            return `<p class="lci-empty">${state.query ? 'Никого не найдено' : 'Список группы пуст'}</p>`;
        }
        return `
            <div class="lci-grid">
                ${list.map((a) => `
                    <button type="button" class="lci-card${a.present ? ' is-on' : ''}" data-checkin-key="${esc(a.key)}">
                        ${avaImgHtml(a)}
                        <strong>${esc(a.name)}</strong>
                        <small>${a.present
                            ? `На тренировке · ${slotLabel(a.presentSlot || a.homeSlot)}`
                            : 'Нажми, чтобы отметиться'}</small>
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
                            <small>${esc(rankTitle(a))}${a.present ? ` · на зале ${slotLabel(a.presentSlot)}` : ''}</small>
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
                        <small>${esc(rankTitle(athlete))}</small>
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
                        <small>${esc(athlete.rankProgress?.leagueLabel || 'Бронза')} · ${athlete.rankProgress?.completed || 0}/${athlete.rankProgress?.total || 20}</small>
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

    function renderBody() {
        if (state.tab === 'checkin') return renderCheckinTab();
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
                </nav>
                ${showSearch ? `<input class="lci-search" id="lci-search" type="search" placeholder="Найди себя…" value="${esc(state.query)}" enterkeyhint="search" autocomplete="off">` : ''}
                <div id="lci-body">${renderBody()}</div>
                <p id="lci-status" class="lci-status${state.statusKind ? ' is-' + state.statusKind : ''}">${esc(state.status)}</p>
            </div>
            ${renderSlotPick()}
            ${renderFlash()}`;

        bindUi();
    }

    function bindUi() {
        root().querySelectorAll('[data-tab]').forEach((btn) => {
            btn.addEventListener('click', () => {
                state.tab = btn.getAttribute('data-tab') || 'checkin';
                state.detailKey = null;
                state.slotPick = null;
                render();
            });
        });

        const search = document.getElementById('lci-search');
        if (search) {
            search.addEventListener('input', () => {
                state.query = search.value || '';
                const body = document.getElementById('lci-body');
                if (!body) return;
                if (state.tab === 'checkin') body.innerHTML = renderCheckinTab();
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
                    if (data.state) {
                        syncServerTime(data.state);
                        state.board = data.state;
                    }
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
                    if (data.state) {
                        syncServerTime(data.state);
                        state.board = data.state;
                    }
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
                    if (!confirm(`Снять отметку у «${athlete.name}»?`)) return;
                    state.busy = true;
                    try {
                        setStatus('Снимаем…');
                        const outSlot = athlete.presentSlot || athlete.homeSlot || checkinSlotNow() || 17;
                        await doCheckin(athlete, 'out', outSlot);
                        setStatus('Отметка снята', 'ok');
                        render();
                    } catch (err) {
                        setStatus(err.message || 'Ошибка', 'error');
                    } finally {
                        state.busy = false;
                    }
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
            if (state.busy || state.flash || state.slotPick) return;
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
