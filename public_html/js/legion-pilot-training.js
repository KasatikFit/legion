/**
 * Режим тренировки — ввод результатов и отметки рангов на зале.
 */
const LegionPilotTraining = {
    athletes: [],
    archivedAthletes: [],
    rankData: {},
    history: [],
    achievements: {},
    baseline: {},
    currentExercise: 'pull',
    viewMode: 'results',
    /** 'auto' — общий список; 3|2|1 — только спортсмены в этой лиге */
    rankViewLeague: 'auto',
    historyAthlete: '',
    focusIdx: null,
    authenticated: false,
    /** Bearer-токен после логина (не зависит от PHP session cookie) */
    authToken: '',
    shellReady: false,
    importPresets: [],
    coachProfile: null,
    coachRankLeague: 'auto',
    expandedResultName: null,
    expandedRankName: null,
    printSelectedKeys: {},
    plansCache: [],
    plansActiveId: '',
    plansBound: false,
    attendanceBound: false,
    attendanceDate: '',
    attendanceDay: null,
    attendanceExportOpen: false,
    attendanceExportBusy: false,
    attendanceFamilies: [],
    attendanceFamiliesOpen: false,
    attendancePreview: null,
    attendancePreviewLoading: false,
    attendanceMarkChoices: {},
    attendanceFamilyPick: {},
    moyklassConfigured: false,
    moyklassSlots: { 17: 0, 18: 0, 19: 0 },
    moyklassClassId: 0,
    moyklassProbe: null,
    moyklassBusy: false,
    moyklassLastExport: null,
    moyklassExportOpen: false,
    moyklassPreview: null,
    moyklassPreviewLoading: false,
    /** name → '' | 'debt' | subscriptionTypeId */
    moyklassPayChoices: {},
    moyklassSubscriptionTypes: [],
    moyklassSubscriptionTypesMeta: { source: '', savedAt: '' },
    moyklassLinksOverview: null,
    moyklassLinksFilter: '',
    moyklassLinksBusy: false,
    parentsBound: false,

    athleteKey(athlete) {
        if (!athlete) return '';
        if (athlete.id) return 'id:' + String(athlete.id);
        return 'name:' + String(athlete.name || '');
    },

    getExerciseList() {
        if (typeof LegionConfig !== 'undefined' && Array.isArray(LegionConfig.EXERCISES) && LegionConfig.EXERCISES.length) {
            return LegionConfig.EXERCISES;
        }
        return [
            { key: 'push', label: 'Отжимания', tabShort: 'Отжим.' },
            { key: 'pull', label: 'Подтягивания', tabShort: 'Подтяг.' },
            { key: 'hang', label: 'Вис (сек)', tabShort: 'Вис' },
            { key: 'burpee', label: 'Бёрпи за 1 мин', tabShort: 'Бёрпи' },
            { key: 'crunch', label: 'Скручивания', tabShort: 'Скруч.' },
            { key: 'jump', label: 'Прыжок в длину (см)', tabShort: 'Прыжок' }
        ];
    },

    rankLeagues: [
        { id: 3, label: 'Бронза' },
        { id: 2, label: 'Серебро' },
        { id: 1, label: 'Золото' }
    ],

    get coachSlug() {
        return (typeof window !== 'undefined' && window.__legionCoachSlug)
            ? window.__legionCoachSlug
            : 'pilot-demo';
    },

    apiCoachQuery() {
        return `coach=${encodeURIComponent(this.coachSlug)}`;
    },

    apiCoachBody(payload) {
        return Object.assign({ coach: this.coachSlug }, payload || {});
    },

    authTokenStorageKey() {
        return `legionCoachToken:${this.coachSlug || ''}`;
    },

    loadStoredAuthToken() {
        try {
            const t = sessionStorage.getItem(this.authTokenStorageKey()) || '';
            this.authToken = t;
            return t;
        } catch (_) {
            this.authToken = '';
            return '';
        }
    },

    storeAuthToken(token) {
        this.authToken = token ? String(token) : '';
        try {
            if (this.authToken) {
                sessionStorage.setItem(this.authTokenStorageKey(), this.authToken);
            } else {
                sessionStorage.removeItem(this.authTokenStorageKey());
            }
        } catch (_) { /* private mode */ }
    },

    clearAuthToken() {
        this.storeAuthToken('');
    },

    authHeaders(extra) {
        const headers = Object.assign({}, extra || {});
        if (this.authToken) {
            headers['X-Legion-Coach-Token'] = this.authToken;
        }
        return headers;
    },

    /** Группы с ТВ/планшет-бордом: тот же write-path, что у приложения. */
    isBoardCoach() {
        return this.coachSlug === 'kasatkin' || this.coachSlug === 'zubchenko-aleksandr';
    },

    resultSaveUrl() {
        return this.isBoardCoach() ? '/api/board/tablet_result.php' : '/api/coach/update_result.php';
    },

    rankSaveUrl() {
        return this.isBoardCoach() ? '/api/board/tablet_rank.php' : '/api/coach/update_rank_mark.php';
    },

    async ensureAuthForSave() {
        // Board-группы пишут в tablet_* — PHP-сессия не нужна.
        if (this.isBoardCoach()) return true;
        if (!this.authToken) this.loadStoredAuthToken();
        try {
            const session = await this.checkSession();
            if (!session.authenticated) {
                this.authenticated = false;
                this.clearAuthToken();
                this.showLogin();
                throw new Error('Сессия истекла — войдите снова (пароль тренера)');
            }
            this.authenticated = true;
            return true;
        } catch (err) {
            if (err && err.message && err.message.indexOf('Сессия') === 0) throw err;
            this.authenticated = false;
            this.clearAuthToken();
            this.showLogin();
            throw new Error('Сессия истекла — войдите снова (пароль тренера)');
        }
    },

    async verifyResultInApi(name, exercise, expected) {
        try {
            const resp = await fetch(`/api/coach/get_athletes.php?${this.apiCoachQuery()}`, {
                credentials: 'same-origin',
                cache: 'no-store'
            });
            if (!resp.ok) return true; // не блокируем, если публичный GET недоступен
            const data = await resp.json();
            const list = Array.isArray(data.athletes) ? data.athletes : [];
            const row = list.find((a) => a && a.name === name);
            if (!row) return false;
            const got = Number(row[exercise]);
            return !Number.isNaN(got) && Math.abs(got - Number(expected)) <= 0.0001;
        } catch (_) {
            return true;
        }
    },

    athleteRef(athleteOrName, extra) {
        const body = Object.assign({}, extra || {});
        if (athleteOrName && typeof athleteOrName === 'object') {
            if (athleteOrName.name) body.name = athleteOrName.name;
            if (athleteOrName.id) body.athleteId = Number(athleteOrName.id);
        } else if (athleteOrName) {
            body.name = athleteOrName;
            const found = this.athletes.find((a) => a.name === athleteOrName)
                || (this.archivedAthletes || []).find((a) => a.name === athleteOrName);
            if (found && found.id) body.athleteId = Number(found.id);
        }
        return body;
    },

    findAthleteByName(name) {
        return this.athletes.find((a) => a.name === name)
            || (this.archivedAthletes || []).find((a) => a.name === name)
            || null;
    },

    async boot() {
        this.bindLoginForm();
        this.loadStoredAuthToken();
        try {
            const session = await this.checkSession();
            if (!session.authenticated) {
                this.clearAuthToken();
                if (!session.authConfigured) {
                    this.showAuthSetupError();
                }
                return;
            }
            this.authenticated = true;
            await this.loadAthletes();
            this.render();
        } catch (err) {
            this.showBootError(err);
        }
    },

    showAuthSetupError() {
        const root = document.getElementById('pilot-training-root');
        if (!root) return;
        root.innerHTML = `
            <div class="pilot-login-card">
                <h2>Нужна настройка на сервере</h2>
                <p class="error">Создайте файл <code>api/coach_auth.php</code> (скопируйте из <code>coach_auth.example.php</code>) и задайте пароль для группы <code>${this.coachSlug}</code>.</p>
            </div>`;
        this.shellReady = false;
    },

    showBootError(err) {
        const root = document.getElementById('pilot-training-root');
        if (!root) return;
        root.innerHTML = `<p class="error">${err.message || err}</p>`;
        this.shellReady = false;
    },

    async checkSession() {
        if (!this.authToken) this.loadStoredAuthToken();
        const resp = await fetch(`/api/coach/session.php?${this.apiCoachQuery()}`, {
            credentials: 'same-origin',
            headers: this.authHeaders()
        });
        if (!resp.ok) {
            return { authenticated: false, authConfigured: window.__pilotAuthConfigured !== false };
        }
        const data = await resp.json();
        return {
            authenticated: !!data.authenticated,
            authConfigured: data.authConfigured !== false,
            authMode: data.authMode || ''
        };
    },

    bindLoginForm() {
        const form = document.getElementById('pilot-login-form');
        if (!form || form.dataset.bound === '1') return;
        form.dataset.bound = '1';
        form.addEventListener('submit', async (e) => {
            e.preventDefault();
            const password = document.getElementById('pilot-login-password').value;
            const errEl = document.getElementById('pilot-login-error');
            if (errEl) errEl.style.display = 'none';
            try {
                const resp = await fetch('/api/coach/login.php', {
                    method: 'POST',
                    credentials: 'same-origin',
                    headers: this.authHeaders({ 'Content-Type': 'application/json' }),
                    body: JSON.stringify(this.apiCoachBody({ password }))
                });
                let data = {};
                try {
                    data = await resp.json();
                } catch (parseErr) {
                    throw new Error('Сервер вернул не JSON — проверьте api/coach/login.php');
                }
                if (!resp.ok) {
                    throw new Error(data.error || 'Неверный пароль');
                }
                if (data.token) {
                    this.storeAuthToken(data.token);
                }
                this.authenticated = true;
                await this.loadAthletes();
                this.shellReady = false;
                this.render();
            } catch (err) {
                if (errEl) {
                    errEl.textContent = err.message || 'Ошибка входа';
                    errEl.style.display = 'block';
                }
            }
        });
    },

    showLogin() {
        const root = document.getElementById('pilot-training-root');
        if (!root) return;
        const staticLogin = document.getElementById('pilot-login-static');
        if (staticLogin) {
            this.bindLoginForm();
            return;
        }
        root.innerHTML = `
            <div class="pilot-login-card">
                <h2>Вход тренера</h2>
                <p>Пилотная группа — режим тренировки</p>
                <form id="pilot-login-form">
                    <input type="password" id="pilot-login-password" placeholder="Пароль" autocomplete="current-password" required>
                    <button type="submit" class="pilot-btn pilot-btn--primary" style="width:100%">Войти</button>
                </form>
                <p id="pilot-login-error" class="error" style="margin-top:12px;display:none"></p>
            </div>`;
        this.shellReady = false;
        this.bindLoginForm();
    },

    applyMetaFromApi(data) {
        this.history = Array.isArray(data.history) ? data.history : [];
        this.achievements = data.achievements && typeof data.achievements === 'object'
            ? data.achievements
            : {};
        if (typeof LegionCore !== 'undefined') {
            LegionCore.state.serverHistory = this.history;
            LegionCore.state.serverAchievements = this.achievements;
        }
    },

    applyRankState(data) {
        this.rankData = data.ranks || {};
        if (typeof LegionCore !== 'undefined') {
            LegionCore.state.rankData = { ...this.rankData };
        }
        this.athletes.forEach((a) => {
            if (Array.isArray(a.rankMarks) && typeof LegionCore !== 'undefined') {
                a.rankMarks = LegionCore.normalizeRankMarksValue(a.rankMarks);
                LegionCore.applyRankData(this.rankData, [a]);
            }
        });
        this.applyCoachProfileFromApi(data.coachBenchmark, data.ranks);
    },

    applyCoachProfileFromApi(benchmark, ranks) {
        if (!benchmark || typeof benchmark !== 'object' || !benchmark.name) {
            this.coachProfile = null;
            return;
        }
        this.coachProfile = { ...benchmark };
        if (typeof LegionCore === 'undefined') {
            return;
        }
        // Нельзя подтягивать rankMarks тренера через lookup из rankData:
        // после сохранения там ещё старые отметки, и чекбоксы «откатываются».
        const normalized = LegionCore.normalizeRankMarksValue(this.coachProfile.rankMarks);
        this.coachProfile.rankMarks = normalized || new Array(60).fill(0);
        if (ranks && typeof ranks === 'object') {
            this.rankData = { ...this.rankData, ...ranks };
        }
        const norm = LegionCore.normalizePersonName(this.coachProfile.name);
        this.rankData[`${this.coachSlug}:${norm}`] = this.coachProfile.rankMarks;
        this.rankData[norm] = this.coachProfile.rankMarks;
        LegionCore.state.rankData = { ...this.rankData };
    },

    async loadAthletes() {
        const resp = await fetch(`/api/coach/get_athletes.php?${this.apiCoachQuery()}`, { credentials: 'same-origin' });
        let data = {};
        try {
            data = await resp.json();
        } catch (parseErr) {
            throw new Error('Сервер вернул не JSON при загрузке группы');
        }
        if (!resp.ok) {
            throw new Error(data.error || 'Не удалось загрузить группу');
        }
        this.athletes = Array.isArray(data.athletes) ? data.athletes : [];
        this.archivedAthletes = Array.isArray(data.archivedAthletes) ? data.archivedAthletes : [];
        this.updatedAt = data.updatedAt || '';
        this.applyMetaFromApi(data);
        this.applyRankState(data);
        this.baseline = {};
        this.athletes.forEach((a) => {
            this.baseline[a.name] = {};
            this.getExerciseList().forEach((ex) => {
                this.baseline[a.name][ex.key] = Number(a[ex.key]) || 0;
            });
        });
    },

    setStatus(text, kind) {
        const el = document.getElementById('pilot-save-status');
        if (!el) return;
        el.textContent = text;
        el.className = 'pilot-training-status' + (kind ? ` is-${kind}` : '');
    },

    flushResultInput(input) {
        if (!input) return Promise.resolve();
        const name = input.getAttribute('data-name');
        const exercise = input.getAttribute('data-exercise');
        return Promise.resolve(this.saveResult(name, exercise, input.value, input));
    },

    async saveResult(name, exercise, value, inputEl) {
        const raw = String(value).trim().replace(',', '.');
        if (raw === '') {
            if (inputEl && inputEl.dataset.saved !== undefined) {
                const saved = parseFloat(inputEl.dataset.saved);
                inputEl.value = !Number.isNaN(saved) && saved > 0 ? String(saved) : '';
            }
            return;
        }

        const num = parseFloat(raw);
        if (Number.isNaN(num) || num < 0) {
            this.setStatus('Некорректное значение', 'error');
            return;
        }

        if (inputEl && inputEl.dataset.saved !== undefined) {
            const savedNum = parseFloat(inputEl.dataset.saved);
            if (!Number.isNaN(savedNum) && savedNum === num) {
                return;
            }
        }

        this.setStatus('Сохранение…', 'saving');
        try {
            await this.ensureAuthForSave();
            const resp = await fetch(this.resultSaveUrl(), {
                method: 'POST',
                credentials: 'same-origin',
                headers: this.authHeaders({ 'Content-Type': 'application/json' }),
                body: JSON.stringify(this.apiCoachBody(this.athleteRef(
                    this.findAthleteByName(name) || { name },
                    { exercise, value: num }
                )))
            });
            const data = await resp.json();
            if (!resp.ok) {
                if (resp.status === 401) {
                    this.authenticated = false;
                    this.showLogin();
                    throw new Error('Сессия истекла — войдите снова (пароль тренера)');
                }
                throw new Error(data.error || 'Ошибка сохранения');
            }
            if (data.verifiedValue != null && Math.abs(Number(data.verifiedValue) - num) > 0.0001) {
                throw new Error(
                    `Сервер не подтвердил запись (ожидали ${num}, в БД ${data.verifiedValue})`
                );
            }
            const okApi = await this.verifyResultInApi(name, exercise, num);
            if (!okApi) {
                throw new Error('Запись не появилась в рейтинге — обновите страницу и войдите снова');
            }
            const athlete = this.athletes.find((a) => a.name === name);
            if (athlete) athlete[exercise] = num;
            if (Array.isArray(data.history)) {
                this.history = data.history;
                if (typeof LegionCore !== 'undefined') {
                    LegionCore.state.serverHistory = this.history;
                }
            }
            if (data.achievements) {
                this.achievements = data.achievements;
                if (typeof LegionCore !== 'undefined') {
                    LegionCore.state.serverAchievements = this.achievements;
                }
            }
            if (inputEl) {
                inputEl.dataset.saved = String(num);
            }
            if (data.updatedAt) {
                this.updatedAt = data.updatedAt;
                const upd = document.getElementById('pilot-training-updated');
                if (upd) upd.textContent = 'Обновлено: ' + data.updatedAt;
            }
            this.setStatus(`Сохранено ✓ ${data.updatedAt || ''}`.trim(), 'ok');
        } catch (err) {
            this.setStatus(err.message || 'Ошибка', 'error');
        }
    },

    rankMarkIndex(league, slot) {
        const offset = league === 3 ? 0 : (league === 2 ? 20 : 40);
        return offset + slot;
    },

    getLeagueColumnsMeta(league) {
        if (typeof LegionCore === 'undefined') {
            return Array.from({ length: 20 }, (_, i) => ({
                slot: i,
                rankName: `Звание ${i + 1}`,
                exercise: `Упражнение ${i + 1}`,
                description: ''
            }));
        }
        const list = LegionCore.getLeagueExerciseList(league);
        return Array.from({ length: 20 }, (_, i) => ({
            slot: i,
            rankName: list.names[i] || `Звание ${i + 1}`,
            exercise: list.exercises[i] || '',
            description: list.descriptions[i] || ''
        }));
    },

    getAthleteClubRank(name) {
        if (typeof LegionCore === 'undefined') return null;
        return LegionCore.getClubRank(name, this.coachSlug);
    },

    getAthleteActiveLeague(name) {
        const rank = this.getAthleteClubRank(name);
        return rank ? rank.league : 3;
    },

    athletesForRankView() {
        return this.filterAthletes(this.athletesByLeague());
    },

    athletesByLeague() {
        if (this.rankViewLeague === 'auto') {
            return this.athletes;
        }
        return this.athletes.filter(
            (a) => this.getAthleteActiveLeague(a.name) === this.rankViewLeague
        );
    },

    filterAthletes(list) {
        if (typeof LegionCore === 'undefined' || !LegionCore.filterBySearch) {
            return list;
        }
        return LegionCore.filterBySearch(list);
    },

    updatePilotSearchStatus() {
        if (typeof LegionCore === 'undefined') return;
        if (this.viewMode === 'import' || this.viewMode === 'history'
            || this.viewMode === 'attendance' || this.viewMode === 'parents') {
            LegionCore.updateSearchStatus(0, { hidden: true });
            return;
        }
        let list = this.athletes;
        if (this.viewMode === 'ranks') {
            list = this.athletesByLeague();
        } else if (this.viewMode === 'archive') {
            list = this.archivedAthletes || [];
        }
        LegionCore.updateSearchStatus(this.filterAthletes(list).length);
    },

    shortExerciseLabel(exercise, maxLen) {
        const limit = maxLen || 12;
        const s = String(exercise || '').trim();
        if (!s) return '—';
        if (s.length <= limit) return s;
        return s.slice(0, limit - 1) + '…';
    },

    emptyRankMessage() {
        if (this.rankViewLeague === 3) {
            return 'В бронзовой лиге никого нет — все спортсмены уже перешли в серебро или золото.';
        }
        if (this.rankViewLeague === 2) {
            return 'В серебряной лиге никого нет — все ещё на бронзе или уже на золоте.';
        }
        if (this.rankViewLeague === 1) {
            return 'В золотой лиге никого нет — спортсмены ещё не дошли до этой лиги.';
        }
        return 'Нет спортсменов в списке.';
    },

    getLeagueForAthleteRow(name) {
        if (this.rankViewLeague !== 'auto') {
            return this.rankViewLeague;
        }
        return this.getAthleteActiveLeague(name);
    },

    countLeagueDone(name, league, source) {
        let n = 0;
        for (let slot = 0; slot < 20; slot++) {
            if (this.isRankMarkDone(name, league, slot, source)) n++;
        }
        return n;
    },

    leagueMeta(leagueId) {
        return this.rankLeagues.find((l) => l.id === leagueId) || { id: leagueId, label: 'Лига' };
    },

    displaySurname(name) {
        const parts = String(name).trim().split(/\s+/);
        return parts[0] || name;
    },

    isRankMarkDone(name, league, slot, source) {
        let marks = null;
        const coachMatch = this.coachProfile
            && this.coachProfile.name === name
            && Array.isArray(this.coachProfile.rankMarks);
        const athlete = this.athletes.find((a) => a.name === name);
        const athleteMarks = athlete && Array.isArray(athlete.rankMarks) ? athlete.rankMarks : null;

        if (source === 'coach') {
            marks = coachMatch ? this.coachProfile.rankMarks : athleteMarks;
        } else if (source === 'athlete') {
            marks = athleteMarks || (coachMatch ? this.coachProfile.rankMarks : null);
        } else if (coachMatch && !athleteMarks) {
            marks = this.coachProfile.rankMarks;
        } else {
            marks = athleteMarks || (coachMatch ? this.coachProfile.rankMarks : null);
        }

        if (!marks) return false;
        const idx = this.rankMarkIndex(league, slot);
        return !!marks[idx];
    },

    formatAthleteRank(name) {
        if (typeof LegionCore === 'undefined') return '—';
        const rank = LegionCore.getClubRank(name, 'pilot-demo');
        if (!rank) return '—';
        return LegionCore.formatRankDisplay(name, this.coachSlug);
    },

    async toggleRankMark(name, league, slot, checked, inputEl) {
        const idx = this.rankMarkIndex(league, slot);
        const athlete = this.athletes.find((a) => a.name === name);
        if (!athlete) return;

        const next = checked ? 1 : 0;
        const leagueBefore = this.getAthleteActiveLeague(name);

        if (inputEl) inputEl.disabled = true;
        this.setStatus('Сохранение…', 'saving');

        try {
            await this.ensureAuthForSave();
            const resp = await fetch(this.rankSaveUrl(), {
                method: 'POST',
                credentials: 'same-origin',
                headers: this.authHeaders({ 'Content-Type': 'application/json' }),
                body: JSON.stringify(this.apiCoachBody(this.athleteRef(
                    this.findAthleteByName(name) || { name },
                    { markIndex: idx, value: next }
                )))
            });
            const data = await resp.json();
            if (!resp.ok) {
                if (resp.status === 401) {
                    this.authenticated = false;
                    this.showLogin();
                    throw new Error('Сессия истекла — войдите снова (пароль тренера)');
                }
                throw new Error(data.error || 'Ошибка');
            }

            if (!Array.isArray(athlete.rankMarks)) {
                athlete.rankMarks = new Array(60).fill(0);
            }
            if (Array.isArray(data.rankMarks) && data.rankMarks.length >= 60) {
                athlete.rankMarks = LegionCore.normalizeRankMarksValue(data.rankMarks);
            } else {
                athlete.rankMarks[idx] = next;
            }

            const norm = typeof LegionCore !== 'undefined'
                ? LegionCore.normalizePersonName(name)
                : name;
            this.rankData[`${this.coachSlug}:${norm}`] = athlete.rankMarks;
            this.rankData[norm] = athlete.rankMarks;
            if (typeof LegionCore !== 'undefined') {
                LegionCore.state.rankData = { ...this.rankData };
                LegionCore.applyRankData(this.rankData, [athlete]);
                if (next === 1) {
                    await LegionCore.loadRankHistoryFromServer();
                }
            }

            const leagueAfter = this.getAthleteActiveLeague(name);
            const leagueChanged = leagueBefore !== leagueAfter;
            const leftLeagueTab = this.rankViewLeague !== 'auto'
                && leagueAfter !== this.rankViewLeague;
            const rolledBack = leagueChanged && leagueAfter > leagueBefore;

            if (rolledBack) {
                this.setStatus(
                    `Возврат в «${this.leagueMeta(leagueAfter).label}»`,
                    'ok'
                );
            } else if (leagueChanged || leftLeagueTab) {
                this.setStatus(
                    `Открыта лига «${this.leagueMeta(leagueAfter).label}» ✓`,
                    'ok'
                );
            } else {
                this.setStatus('Сохранено ✓', 'ok');
            }
            this.updateRanksView();

            if (data.updatedAt) {
                this.updatedAt = data.updatedAt;
                const upd = document.getElementById('pilot-training-updated');
                if (upd) upd.textContent = 'Обновлено: ' + data.updatedAt;
            }
        } catch (err) {
            if (inputEl) {
                inputEl.checked = !checked;
                inputEl.disabled = false;
            }
            this.setStatus(err.message || 'Ошибка', 'error');
        }
    },

    render() {
        const root = document.getElementById('pilot-training-root');
        if (!root) return;

        if (!this.shellReady) {
            this.renderShell(root);
            this.shellReady = true;
        }

        this.updateViewMode();
        this.restoreFocus();
    },

    renderShell(root) {
        // Новая разметка — обработчики нужно навесить заново
        this.attendanceBound = false;
        this.parentsBound = false;
        root.innerHTML = `<div class="pilot-training">
            <div class="pilot-training-header">
                <div>
                    <span class="pilot-badge">Режим тренировки</span>
                    <h2 id="pilot-training-title" style="margin:4px 0 0"></h2>
                </div>
                <div class="pilot-training-actions">
                    <a href="/${this.coachSlug}/" class="pilot-btn pilot-btn--ghost">К рейтингу</a>
                    <button type="button" class="pilot-btn" id="pilot-logout-btn">Выйти</button>
                </div>
            </div>
            <p class="pilot-updated" id="pilot-training-updated"></p>
            <div class="pilot-search-wrap no-print" id="pilot-search-wrap">
                <div class="search-bar" role="search">
                    <div class="search-bar-inner">
                        <span class="search-icon" aria-hidden="true">
                            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                                <circle cx="11" cy="11" r="7" stroke="currentColor" stroke-width="2"/>
                                <path d="M20 20L16.5 16.5" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>
                            </svg>
                        </span>
                        <input type="search" id="athlete-search" class="search-input"
                            placeholder="Найти спортсмена по фамилии или имени…"
                            autocomplete="off" enterkeyhint="search" aria-describedby="athlete-search-status">
                        <button type="button" class="search-clear" id="athlete-search-clear" aria-label="Очистить поиск" hidden>
                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                                <path d="M6 6L18 18M18 6L6 18" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"/>
                            </svg>
                        </button>
                    </div>
                    <p class="search-status" id="athlete-search-status" aria-live="polite"></p>
                </div>
            </div>
            <div class="pilot-mode-tabs" id="pilot-mode-tabs"></div>
            <div id="pilot-results-panel">
                <div class="pilot-exercise-tabs" id="pilot-exercise-tabs"></div>
            </div>
            <div id="pilot-ranks-panel" hidden>
                <div class="pilot-rank-league-tabs" id="pilot-rank-league-tabs"></div>
                <p class="pilot-rank-hint" id="pilot-rank-hint"></p>
            </div>
            <div id="pilot-history-panel" hidden>
                <div class="pilot-history-toolbar">
                    <label class="pilot-history-filter">
                        <span>Спортсмен</span>
                        <select id="pilot-history-athlete"></select>
                    </label>
                </div>
            </div>
            <div id="pilot-athletes-panel" class="pilot-athletes-panel" hidden>
                <p class="pilot-athletes-note">Фото (JPG/PNG/WebP, до 3 МБ), дата рождения и ФИО. Без фото — спортивный персонаж. Ушедших отправляйте во вкладку «Архив».</p>
                <div class="pilot-photos-toolbar">
                    <button type="button" class="pilot-btn" id="pilot-photos-recompress">Сжать уже загруженные</button>
                    <span id="pilot-photos-recompress-status" class="pilot-import-status" hidden></span>
                </div>
                <input type="file" id="pilot-photo-file" accept="image/jpeg,image/png,image/webp" hidden>
                <div class="pilot-training-table-wrap pilot-profile-table-wrap">
                    <table class="pilot-training-table pilot-profile-table">
                        <thead>
                            <tr><th>Фото</th><th>ФИО</th><th>Дата рождения</th><th>Возраст</th><th></th></tr>
                        </thead>
                        <tbody id="pilot-athletes-tbody"></tbody>
                    </table>
                </div>
            </div>
            <div id="pilot-archive-panel" class="pilot-archive-panel" hidden>
                <p class="pilot-archive-note">Не участвуют в рейтинге и тренировке. Можно вернуть или удалить насовсем (результаты и фото пропадут).</p>
                <div class="pilot-training-table-wrap">
                    <table class="pilot-training-table pilot-archive-table">
                        <thead>
                            <tr><th>ФИО</th><th>В архиве</th><th></th></tr>
                        </thead>
                        <tbody id="pilot-archive-tbody"></tbody>
                    </table>
                </div>
            </div>
            <div id="pilot-print-panel" class="pilot-print-panel" hidden>
                <p class="pilot-print-note">Отметьте спортсменов и нажмите «Печать карточек» — каждый лист A4, как на полной карточке. Дефолтные иконки на печать не попадают.</p>
                <div class="pilot-print-toolbar">
                    <button type="button" class="pilot-btn" id="pilot-print-select-all">Выбрать всех</button>
                    <button type="button" class="pilot-btn" id="pilot-print-clear">Снять выбор</button>
                    <button type="button" class="pilot-btn pilot-btn--primary" id="pilot-print-run">Печать карточек</button>
                    <span class="pilot-print-count" id="pilot-print-count"></span>
                </div>
                <div class="pilot-print-list" id="pilot-print-list"></div>
            </div>
            <div id="pilot-attendance-panel" class="pilot-attendance-panel" hidden>
                <p class="pilot-plans-note">Посещаемость копится при отметках на планшете <a href="/checkin/" target="_blank" rel="noopener">/checkin</a>. Списание абонемента на сервере — при заносе отметок в Google ниже (не при самоотметке ребёнка).</p>
                <div class="pilot-plans-editor">
                    <div class="pilot-plans-fields">
                        <label class="pilot-import-field">
                            <span>День</span>
                            <input type="date" id="pilot-att-date">
                        </label>
                        <div class="pilot-plans-actions" style="align-self:end;margin:0">
                            <button type="button" class="pilot-btn" id="pilot-att-reload">Обновить</button>
                            <button type="button" class="pilot-btn pilot-btn--primary" id="pilot-att-export">Занести отметки (Google)</button>
                        </div>
                    </div>
                    <p id="pilot-att-status" class="pilot-import-status" hidden></p>
                    <div id="pilot-att-body" class="pilot-att-body"></div>
                </div>
                <div id="pilot-att-modal" class="pilot-att-modal" hidden>
                    <div class="pilot-att-modal-card pilot-att-modal-card--wide">
                        <h3>Занос посещаемости</h3>
                        <p id="pilot-att-modal-summary" class="pilot-plans-note"></p>
                        <div id="pilot-att-modal-preview" class="pilot-att-preview"></div>
                        <div class="pilot-plans-actions">
                            <button type="button" class="pilot-btn pilot-btn--primary" id="pilot-att-confirm">Занести в таблицу</button>
                            <button type="button" class="pilot-btn" id="pilot-att-cancel">Отмена</button>
                        </div>
                        <div id="pilot-att-busy" class="pilot-att-busy" hidden>
                            <div class="pilot-att-busy-inner">
                                <div class="pilot-att-spinner" aria-hidden="true"></div>
                                <p id="pilot-att-busy-text">Заносим в Google…</p>
                            </div>
                        </div>
                    </div>
                </div>
            </div>
            <div id="pilot-parents-panel" class="pilot-parents-panel" hidden>
                <p class="pilot-plans-note">Кабинет родителя: <a href="/parent/" target="_blank" rel="noopener">/parent/</a>. Сброс пароля → снова <code>1234</code> со сменой при входе. Ведомость подтягивается из Google Sheets.</p>
                <div class="pilot-plans-actions" style="margin-bottom:12px">
                    <button type="button" class="pilot-btn pilot-btn--primary" id="pilot-parents-sync">Обновить ведомость</button>
                    <button type="button" class="pilot-btn" id="pilot-parents-reload">Обновить запросы</button>
                </div>
                <p id="pilot-parents-sync-status" class="pilot-import-status" hidden></p>
                <h3 class="pilot-import-subtitle">Запросы на сброс пароля</h3>
                <div id="pilot-parents-resets" class="pilot-parents-resets"></div>
            </div>
            <div id="pilot-coach-panel" class="pilot-coach-panel" hidden>
                <p class="pilot-coach-note">Профиль тренера создаётся автоматически. Имя берётся из настройки группы (<code>api/coaches.php</code>) — это название вкладки тренера на сайте.</p>
                <h3 class="pilot-coach-name" id="pilot-coach-name"></h3>
                <section class="pilot-coach-section">
                    <h4>Результаты</h4>
                    <div class="pilot-coach-results-grid" id="pilot-coach-results-grid"></div>
                </section>
                <section class="pilot-coach-section">
                    <h4>Ранги</h4>
                    <div class="pilot-rank-league-tabs" id="pilot-coach-rank-league-tabs"></div>
                    <p class="pilot-rank-hint" id="pilot-coach-rank-hint"></p>
                    <div class="pilot-ranks-split pilot-ranks-split--coach" id="pilot-coach-ranks-split">
                        <div class="pilot-ranks-names-pane">
                            <table class="pilot-training-table pilot-ranks-table pilot-ranks-names-table">
                                <thead id="pilot-coach-ranks-names-thead"></thead>
                                <tbody id="pilot-coach-ranks-names-tbody"></tbody>
                            </table>
                        </div>
                        <div class="pilot-ranks-scroll-pane">
                            <table class="pilot-training-table pilot-ranks-table pilot-ranks-data-table">
                                <thead id="pilot-coach-ranks-data-thead"></thead>
                                <tbody id="pilot-coach-ranks-data-tbody"></tbody>
                            </table>
                        </div>
                    </div>
                </section>
            </div>
            <div id="pilot-import-panel" class="pilot-import-panel" hidden>
                <section class="pilot-import-block">
                    <h3 class="pilot-import-subtitle">Список детей из Google Таблицы</h3>
                    <p class="pilot-import-note">Скопируйте колонку с фамилией и именем (Ctrl+C) и вставьте ниже — по одному на строку. Если имя уже есть в группе, система попросит первую букву отчества (например, «Сокадин Дмитрий А.»).</p>
                    <label class="pilot-import-field">
                        <span>Фамилия и имя</span>
                        <textarea id="pilot-import-names-list" rows="10" placeholder="Сокадин Дмитрий&#10;Комзолов Матвей&#10;Конченко Матвей"></textarea>
                    </label>
                    <div class="pilot-import-actions">
                        <button type="button" class="pilot-btn pilot-btn--primary" id="pilot-import-names-btn">Добавить в группу</button>
                    </div>
                    <p id="pilot-import-names-status" class="pilot-import-status" hidden></p>
                </section>
                <hr class="pilot-import-divider">
                <section class="pilot-import-block">
                    <h3 class="pilot-import-subtitle">Полный импорт из таблиц</h3>
                    <p class="pilot-import-note">Импорт спортсменов и результатов из Google Таблиц в MySQL. Первая строка с данными в старых таблицах (норматив тренера) пропускается — тренер редактируется во вкладке «Тренер».</p>
                <label class="pilot-import-field">
                    <span>Шаблон тренера (подставить ссылки)</span>
                    <select id="pilot-import-preset">
                        <option value="">— выберите или вставьте вручную —</option>
                    </select>
                </label>
                <label class="pilot-import-field">
                    <span>Ссылка на таблицу результатов (CSV)</span>
                    <input type="url" id="pilot-import-results-url" placeholder="https://docs.google.com/.../pub?...&output=csv" autocomplete="off">
                </label>
                <label class="pilot-import-field">
                    <span>Ссылка на таблицу рангов (CSV, необязательно)</span>
                    <input type="url" id="pilot-import-ranks-url" placeholder="https://docs.google.com/.../pub?...&output=csv" autocomplete="off">
                </label>
                <label class="pilot-import-check">
                    <input type="checkbox" id="pilot-import-keep-history" checked>
                    <span>Сохранить историю изменений и не сбрасывать достижения вручную (пересчитаются после импорта)</span>
                </label>
                <div class="pilot-import-actions">
                    <button type="button" class="pilot-btn pilot-btn--primary" id="pilot-import-btn">Импортировать в базу</button>
                </div>
                <p id="pilot-import-status" class="pilot-import-status" hidden></p>
                </section>
            </div>
            <div class="pilot-add-row" id="pilot-add-row">
                <input type="text" id="pilot-new-name" placeholder="ФИО нового спортсмена" enterkeyhint="done">
                <input type="date" id="pilot-new-birthdate" class="pilot-new-birthdate" title="Дата рождения (необязательно)" aria-label="Дата рождения">
                <button type="button" class="pilot-btn pilot-btn--primary" id="pilot-add-btn">Добавить</button>
            </div>
            <p id="pilot-save-status" class="pilot-training-status"></p>
            <div class="pilot-training-table-wrap" id="pilot-training-table-wrap">
                <table class="pilot-training-table">
                    <thead id="pilot-training-thead"></thead>
                    <tbody id="pilot-training-tbody"></tbody>
                </table>
            </div>
            <div class="pilot-ranks-split" id="pilot-ranks-split" hidden>
                <div class="pilot-ranks-names-pane">
                    <table class="pilot-training-table pilot-ranks-table pilot-ranks-names-table">
                        <thead id="pilot-ranks-names-thead"></thead>
                        <tbody id="pilot-ranks-names-tbody"></tbody>
                    </table>
                </div>
                <div class="pilot-ranks-scroll-pane" id="pilot-ranks-scroll-pane">
                    <table class="pilot-training-table pilot-ranks-table pilot-ranks-data-table">
                        <thead id="pilot-ranks-data-thead"></thead>
                        <tbody id="pilot-ranks-data-tbody"></tbody>
                    </table>
                </div>
            </div>
            <div class="pilot-ranks-mobile" id="pilot-ranks-mobile" hidden></div>
        </div>`;

        const modeTabs = root.querySelector('#pilot-mode-tabs');
        // Посещаемость — у тренеров с TV/планшетом (kasatkin, zubchenko)
        const boardTabs = this.hasBoardAttendance()
            ? '<button type="button" class="pilot-mode-tab" data-mode="attendance">Посещаемость</button>'
                + (this.coachSlug === 'kasatkin'
                    ? '<button type="button" class="pilot-mode-tab" data-mode="parents">Родители</button>'
                    : '')
            : '';
        modeTabs.innerHTML = `
            <button type="button" class="pilot-mode-tab" data-mode="results">Результаты</button>
            <button type="button" class="pilot-mode-tab" data-mode="ranks">Ранги</button>
            ${boardTabs}
            <button type="button" class="pilot-mode-tab" data-mode="athletes">Спортсмены</button>
            <button type="button" class="pilot-mode-tab" data-mode="archive">Архив</button>
            <button type="button" class="pilot-mode-tab" data-mode="coach">Тренер</button>
            <button type="button" class="pilot-mode-tab" data-mode="print">Печать</button>
            <button type="button" class="pilot-mode-tab" data-mode="history">История</button>
            <button type="button" class="pilot-mode-tab" data-mode="import">Импорт</button>`;
        modeTabs.querySelectorAll('[data-mode]').forEach((btn) => {
            btn.addEventListener('click', () => {
                this.viewMode = btn.getAttribute('data-mode');
                this.updateViewMode();
            });
        });

        if (this.hasBoardAttendance()) {
            this.bindAttendancePanel(root);
        }
        if (this.coachSlug === 'kasatkin') {
            this.bindParentsPanel(root);
        }

        const printPanel = root.querySelector('#pilot-print-panel');
        if (printPanel) {
            printPanel.addEventListener('change', (e) => {
                const cb = e.target.closest('.pilot-print-check');
                if (!cb) return;
                const key = cb.getAttribute('data-key');
                if (!key) return;
                if (cb.checked) this.printSelectedKeys[key] = true;
                else delete this.printSelectedKeys[key];
                this.updatePrintCount();
            });
            const selectAll = root.querySelector('#pilot-print-select-all');
            if (selectAll) {
                selectAll.addEventListener('click', () => this.selectAllPrintAthletes(true));
            }
            const clearBtn = root.querySelector('#pilot-print-clear');
            if (clearBtn) {
                clearBtn.addEventListener('click', () => this.selectAllPrintAthletes(false));
            }
            const runBtn = root.querySelector('#pilot-print-run');
            if (runBtn) {
                runBtn.addEventListener('click', () => this.runBatchPrint());
            }
        }

        const exTabs = root.querySelector('#pilot-exercise-tabs');
        this.getExerciseList().forEach((item) => {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'pilot-exercise-tab';
            btn.dataset.exercise = item.key;
            btn.textContent = item.tabShort || item.label;
            btn.title = item.label;
            btn.addEventListener('click', () => {
                this.captureFocus();
                this.currentExercise = item.key;
                this.updateResultsView();
                this.restoreFocus();
            });
            exTabs.appendChild(btn);
        });

        const leagueTabs = root.querySelector('#pilot-rank-league-tabs');
        const autoBtn = document.createElement('button');
        autoBtn.type = 'button';
        autoBtn.className = 'pilot-rank-league-tab';
        autoBtn.dataset.league = 'auto';
        autoBtn.textContent = 'По прогрессу';
        autoBtn.addEventListener('click', () => {
            this.rankViewLeague = 'auto';
            this.updateRanksView();
        });
        leagueTabs.appendChild(autoBtn);

        this.rankLeagues.forEach((lg) => {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'pilot-rank-league-tab';
            btn.dataset.league = String(lg.id);
            btn.textContent = lg.label;
            btn.addEventListener('click', () => {
                this.rankViewLeague = lg.id;
                this.updateRanksView();
            });
            leagueTabs.appendChild(btn);
        });

        const coachLeagueTabs = root.querySelector('#pilot-coach-rank-league-tabs');
        if (coachLeagueTabs) {
            const coachAutoBtn = document.createElement('button');
            coachAutoBtn.type = 'button';
            coachAutoBtn.className = 'pilot-rank-league-tab';
            coachAutoBtn.dataset.league = 'auto';
            coachAutoBtn.textContent = 'По прогрессу';
            coachAutoBtn.addEventListener('click', () => {
                this.coachRankLeague = 'auto';
                this.updateCoachView();
            });
            coachLeagueTabs.appendChild(coachAutoBtn);
            this.rankLeagues.forEach((lg) => {
                const btn = document.createElement('button');
                btn.type = 'button';
                btn.className = 'pilot-rank-league-tab';
                btn.dataset.league = String(lg.id);
                btn.textContent = lg.label;
                btn.addEventListener('click', () => {
                    this.coachRankLeague = lg.id;
                    this.updateCoachView();
                });
                coachLeagueTabs.appendChild(btn);
            });
        }

        const coachResultsGrid = root.querySelector('#pilot-coach-results-grid');
        if (coachResultsGrid) {
            coachResultsGrid.addEventListener('blur', (e) => {
                const input = e.target.closest('.pilot-coach-result-input');
                if (!input) return;
                this.flushCoachResultInput(input);
            }, true);
        }

        const coachRanksSplit = root.querySelector('#pilot-coach-ranks-split');
        if (coachRanksSplit) {
            coachRanksSplit.addEventListener('change', (e) => {
                const input = e.target.closest('.pilot-coach-rank-check');
                if (!input) return;
                const league = parseInt(input.getAttribute('data-league'), 10);
                const slot = parseInt(input.getAttribute('data-slot'), 10);
                this.toggleCoachRankMark(league, slot, input.checked, input);
            });
        }

        const ranksSplit = root.querySelector('#pilot-ranks-split');
        if (ranksSplit) {
            ranksSplit.addEventListener('change', (e) => {
                const input = e.target.closest('.pilot-rank-check');
                if (!input || input.classList.contains('pilot-coach-rank-check')) return;
                const name = input.getAttribute('data-name');
                const league = parseInt(input.getAttribute('data-league'), 10);
                const slot = parseInt(input.getAttribute('data-slot'), 10);
                this.toggleRankMark(name, league, slot, input.checked, input);
            });
        }

        const ranksMobile = root.querySelector('#pilot-ranks-mobile');
        if (ranksMobile) {
            ranksMobile.addEventListener('click', (e) => {
                const toggleBtn = e.target.closest('.pilot-rank-mobile-toggle');
                if (toggleBtn) {
                    const name = toggleBtn.getAttribute('data-name') || '';
                    this.expandedRankName = this.expandedRankName === name ? null : name;
                    this.renderRankMobileList();
                    return;
                }
            });
            ranksMobile.addEventListener('change', (e) => {
                const input = e.target.closest('.pilot-rank-check');
                if (!input) return;
                const name = input.getAttribute('data-name');
                const league = parseInt(input.getAttribute('data-league'), 10);
                const slot = parseInt(input.getAttribute('data-slot'), 10);
                this.toggleRankMark(name, league, slot, input.checked, input);
            });
        }

        root.querySelector('#pilot-logout-btn').addEventListener('click', async () => {
            try {
                await fetch(`/api/coach/logout.php?${this.apiCoachQuery()}`, {
                    credentials: 'same-origin',
                    headers: this.authHeaders()
                });
            } catch (_) { /* ignore */ }
            this.authenticated = false;
            this.clearAuthToken();
            this.shellReady = false;
            this.showLogin();
        });

        root.querySelector('#pilot-add-btn').addEventListener('click', () => this.addAthlete());

        const athletesPanel = root.querySelector('#pilot-athletes-panel');
        if (athletesPanel) {
            athletesPanel.addEventListener('change', (e) => {
                const input = e.target.closest('.pilot-birthdate-input');
                if (!input) return;
                const name = input.getAttribute('data-name');
                if (!name) return;
                this.saveBirthdate(name, input.value, input, input.getAttribute('data-athlete-id'));
            });
            athletesPanel.addEventListener('click', (e) => {
                const uploadBtn = e.target.closest('.pilot-photo-upload-btn');
                if (uploadBtn) {
                    const athleteName = uploadBtn.getAttribute('data-name');
                    const athleteId = uploadBtn.getAttribute('data-athlete-id') || '';
                    const input = document.getElementById('pilot-photo-file');
                    if (input && athleteName) {
                        input.setAttribute('data-athlete-name', athleteName);
                        if (athleteId) input.setAttribute('data-athlete-id', athleteId);
                        else input.removeAttribute('data-athlete-id');
                        input.click();
                    }
                    return;
                }
                const removeBtn = e.target.closest('.pilot-photo-remove-btn');
                if (removeBtn) {
                    this.removePhoto(
                        removeBtn.getAttribute('data-name'),
                        removeBtn.getAttribute('data-athlete-id')
                    );
                    return;
                }
                const renameBtn = e.target.closest('.pilot-rename-btn');
                if (renameBtn) {
                    this.renameAthlete(
                        renameBtn.getAttribute('data-rename'),
                        renameBtn.getAttribute('data-athlete-id')
                    );
                    return;
                }
                const archiveBtn = e.target.closest('.pilot-archive-btn');
                if (archiveBtn) {
                    this.archiveAthlete(
                        archiveBtn.getAttribute('data-archive'),
                        archiveBtn.getAttribute('data-athlete-id')
                    );
                }
            });
        }

        const archivePanel = root.querySelector('#pilot-archive-panel');
        if (archivePanel) {
            archivePanel.addEventListener('click', (e) => {
                const restoreBtn = e.target.closest('.pilot-restore-btn');
                if (restoreBtn) {
                    this.restoreAthlete(
                        restoreBtn.getAttribute('data-restore'),
                        restoreBtn.getAttribute('data-athlete-id')
                    );
                    return;
                }
                const deleteBtn = e.target.closest('.pilot-delete-forever-btn');
                if (deleteBtn) {
                    this.deleteAthleteForever(
                        deleteBtn.getAttribute('data-delete'),
                        deleteBtn.getAttribute('data-athlete-id')
                    );
                }
            });
        }

        const tbody = root.querySelector('#pilot-training-tbody');
        tbody.addEventListener('blur', (e) => {
            const input = e.target.closest('.pilot-result-input');
            if (!input) return;
            this.flushResultInput(input);
        }, true);

        tbody.addEventListener('keydown', (e) => {
            const input = e.target.closest('.pilot-result-input');
            if (!input) return;
            if (e.key !== 'Enter') return;
            e.preventDefault();
            const idx = parseInt(input.getAttribute('data-idx'), 10);
            this.flushResultInput(input).then(() => {
                const next = tbody.querySelector(`.pilot-result-input[data-idx="${idx + 1}"]`);
                if (next) {
                    next.focus();
                    if (next.select) next.select();
                }
            });
        });

        tbody.addEventListener('click', (e) => {
            const delBtn = e.target.closest('.pilot-history-delete');
            if (delBtn) {
                e.preventDefault();
                this.deleteHistoryEntry(delBtn.getAttribute('data-id'));
                return;
            }
            const histBtn = e.target.closest('.pilot-history-btn');
            if (histBtn) {
                this.historyAthlete = histBtn.getAttribute('data-name') || '';
                this.viewMode = 'history';
                this.updateViewMode();
                return;
            }
            const archiveBtn = e.target.closest('.pilot-archive-btn');
            if (archiveBtn) {
                this.archiveAthlete(
                    archiveBtn.getAttribute('data-archive'),
                    archiveBtn.getAttribute('data-athlete-id')
                );
                return;
            }
            const renameBtn = e.target.closest('.pilot-rename-btn');
            if (renameBtn) {
                this.renameAthlete(
                    renameBtn.getAttribute('data-rename'),
                    renameBtn.getAttribute('data-athlete-id')
                );
                return;
            }
            const toggleBtn = e.target.closest('.pilot-result-toggle');
            if (toggleBtn) {
                const name = toggleBtn.getAttribute('data-name') || '';
                this.expandedResultName = this.expandedResultName === name ? null : name;
                this.renderResultRows(this.currentExercise);
            }
        });

        tbody.addEventListener('error', (e) => {
            const img = e.target;
            if (!img || !img.classList) return;
            if (!img.classList.contains('pilot-row-photo') && !img.classList.contains('pilot-photo-img')) {
                return;
            }
            if (typeof LegionPilotPhotos !== 'undefined') {
                LegionPilotPhotos.onImgError(img);
            }
        }, true);

        const historyPanel = root.querySelector('#pilot-history-panel');
        if (historyPanel) {
            historyPanel.addEventListener('change', (e) => {
                if (e.target.id === 'pilot-history-athlete') {
                    this.historyAthlete = e.target.value;
                    this.updateHistoryView();
                }
            });
        }

        const importPreset = root.querySelector('#pilot-import-preset');
        if (importPreset) {
            importPreset.addEventListener('change', () => {
                const slug = importPreset.value;
                const preset = this.importPresets.find((c) => c.slug === slug);
                if (!preset) return;
                const resultsInput = document.getElementById('pilot-import-results-url');
                const ranksInput = document.getElementById('pilot-import-ranks-url');
                if (resultsInput) resultsInput.value = preset.resultsUrl || '';
                if (ranksInput) ranksInput.value = preset.ranksUrl || '';
            });
        }

        const importBtn = root.querySelector('#pilot-import-btn');
        if (importBtn) {
            importBtn.addEventListener('click', () => this.runSheetsImport());
        }

        const importNamesBtn = root.querySelector('#pilot-import-names-btn');
        if (importNamesBtn) {
            importNamesBtn.addEventListener('click', () => this.runNamesImport());
        }

        const photoFile = root.querySelector('#pilot-photo-file');
        if (photoFile) {
            photoFile.addEventListener('change', () => {
                const name = photoFile.getAttribute('data-athlete-name') || '';
                const athleteId = photoFile.getAttribute('data-athlete-id') || '';
                const file = photoFile.files && photoFile.files[0];
                photoFile.value = '';
                photoFile.removeAttribute('data-athlete-name');
                photoFile.removeAttribute('data-athlete-id');
                if (name && file) {
                    this.uploadPhoto(name, file, athleteId);
                }
            });
        }

        root.querySelector('#pilot-photos-recompress')?.addEventListener('click', () => {
            this.recompressExistingPhotos();
        });

        if (typeof LegionCore !== 'undefined') {
            LegionCore.initSearchBar(() => this.updateViewMode());
        }

        this.loadImportPresets();
    },

    captureFocus() {
        const active = document.activeElement;
        if (active && active.classList && active.classList.contains('pilot-result-input')) {
            this.focusIdx = parseInt(active.getAttribute('data-idx'), 10);
            if (Number.isNaN(this.focusIdx)) this.focusIdx = null;
        }
    },

    restoreFocus() {
        if (this.viewMode !== 'results' || this.focusIdx === null) return;
        const input = document.querySelector(`.pilot-result-input[data-idx="${this.focusIdx}"]`);
        if (!input) return;
        input.focus();
        const len = input.value.length;
        try {
            input.setSelectionRange(len, len);
        } catch (e) {
            /* type=number */
        }
    },

    hasBoardAttendance() {
        return this.coachSlug === 'kasatkin' || this.coachSlug === 'zubchenko-aleksandr';
    },

    normalizeViewMode() {
        if (this.viewMode === 'photos' || this.viewMode === 'profile') {
            this.viewMode = 'athletes';
        }
        if (this.viewMode === 'plans') {
            this.viewMode = 'results';
        }
        if (this.viewMode === 'attendance' && !this.hasBoardAttendance()) {
            this.viewMode = 'results';
        }
        if (this.viewMode === 'parents' && this.coachSlug !== 'kasatkin') {
            this.viewMode = 'results';
        }
    },

    updateViewMode() {
        this.normalizeViewMode();

        const resultsPanel = document.getElementById('pilot-results-panel');
        const ranksPanel = document.getElementById('pilot-ranks-panel');
        const historyPanel = document.getElementById('pilot-history-panel');
        const athletesPanel = document.getElementById('pilot-athletes-panel');
        const archivePanel = document.getElementById('pilot-archive-panel');
        const printPanel = document.getElementById('pilot-print-panel');
        const importPanel = document.getElementById('pilot-import-panel');
        const coachPanel = document.getElementById('pilot-coach-panel');
        const attendancePanel = document.getElementById('pilot-attendance-panel');
        const parentsPanel = document.getElementById('pilot-parents-panel');
        const addRow = document.getElementById('pilot-add-row');
        const tableWrap = document.getElementById('pilot-training-table-wrap');
        const ranksSplit = document.getElementById('pilot-ranks-split');
        const ranksMobile = document.getElementById('pilot-ranks-mobile');
        const saveStatus = document.getElementById('pilot-save-status');

        document.querySelectorAll('.pilot-mode-tab').forEach((btn) => {
            btn.classList.toggle('is-active', btn.getAttribute('data-mode') === this.viewMode);
        });

        if (resultsPanel) resultsPanel.hidden = this.viewMode !== 'results';
        if (ranksPanel) ranksPanel.hidden = this.viewMode !== 'ranks';
        if (historyPanel) historyPanel.hidden = this.viewMode !== 'history';
        if (athletesPanel) athletesPanel.hidden = this.viewMode !== 'athletes';
        if (archivePanel) archivePanel.hidden = this.viewMode !== 'archive';
        if (printPanel) printPanel.hidden = this.viewMode !== 'print';
        if (importPanel) importPanel.hidden = this.viewMode !== 'import';
        if (coachPanel) coachPanel.hidden = this.viewMode !== 'coach';
        if (attendancePanel) attendancePanel.hidden = this.viewMode !== 'attendance';
        if (parentsPanel) parentsPanel.hidden = this.viewMode !== 'parents';
        if (addRow) addRow.hidden = !(this.viewMode === 'results' || this.viewMode === 'ranks');
        if (tableWrap) {
            tableWrap.hidden = this.viewMode === 'import'
                || this.viewMode === 'athletes'
                || this.viewMode === 'archive'
                || this.viewMode === 'print'
                || this.viewMode === 'coach'
                || this.viewMode === 'attendance'
                || this.viewMode === 'parents'
                || this.viewMode === 'ranks';
        }
        if (ranksSplit) {
            ranksSplit.hidden = this.viewMode !== 'ranks';
        }
        if (ranksMobile) {
            ranksMobile.hidden = this.viewMode !== 'ranks';
        }
        if (saveStatus) {
            // Спортсмены/архив тоже показывают статус — иначе ошибки загрузки «молчат»
            saveStatus.hidden = this.viewMode === 'import'
                || this.viewMode === 'print'
                || this.viewMode === 'history'
                || this.viewMode === 'attendance'
                || this.viewMode === 'parents';
        }

        if (this.viewMode === 'results') {
            this.updateResultsView();
        } else if (this.viewMode === 'coach') {
            this.updateCoachView();
        } else if (this.viewMode === 'attendance') {
            this.updateAttendanceView();
        } else if (this.viewMode === 'parents') {
            this.updateParentsView();
        } else if (this.viewMode === 'athletes') {
            this.updateAthletesView();
        } else if (this.viewMode === 'archive') {
            this.updateArchiveView();
        } else if (this.viewMode === 'print') {
            this.updatePrintView();
        } else if (this.viewMode === 'ranks') {
            this.updateRanksView();
        } else if (this.viewMode === 'history') {
            this.updateHistoryView();
        } else if (this.viewMode === 'import') {
            this.updateImportView();
        }

        const searchWrap = document.getElementById('pilot-search-wrap');
        if (searchWrap) {
            searchWrap.hidden = this.viewMode === 'import'
                || this.viewMode === 'coach'
                || this.viewMode === 'attendance'
                || this.viewMode === 'parents'
                || this.viewMode === 'history';
        }

        this.updatePilotSearchStatus();
    },

    bindPlansPanel(root) {
        if (this.plansBound) return;
        this.plansBound = true;
        root.querySelector('#pilot-plan-save')?.addEventListener('click', () => this.savePlanFromForm());
        root.querySelector('#pilot-plan-new')?.addEventListener('click', () => this.resetPlanForm());
    },

    todayIsoLocal() {
        // Как в coach-app и на сервере board: Europe/Samara, не TZ браузера планшета
        try {
            const fmt = new Intl.DateTimeFormat('en-CA', {
                timeZone: 'Europe/Samara',
                year: 'numeric',
                month: '2-digit',
                day: '2-digit',
            });
            return fmt.format(new Date());
        } catch (_) {
            const d = new Date();
            const y = d.getFullYear();
            const m = String(d.getMonth() + 1).padStart(2, '0');
            const day = String(d.getDate()).padStart(2, '0');
            return `${y}-${m}-${day}`;
        }
    },

    formatPlanDate(iso) {
        if (!iso) return '';
        const [y, m, d] = String(iso).split('-');
        return `${d}.${m}.${y}`;
    },

    setPlansStatus(msg, kind) {
        const el = document.getElementById('pilot-plans-status');
        if (!el) return;
        if (!msg) {
            el.hidden = true;
            el.textContent = '';
            return;
        }
        el.hidden = false;
        el.textContent = msg;
        el.className = 'pilot-import-status' + (kind === 'error' ? ' is-error' : kind === 'ok' ? ' is-ok' : '');
    },

    resetPlanForm() {
        const idEl = document.getElementById('pilot-plan-id');
        const dateEl = document.getElementById('pilot-plan-date');
        const titleEl = document.getElementById('pilot-plan-title');
        const textEl = document.getElementById('pilot-plan-text');
        if (idEl) idEl.value = '';
        if (dateEl) dateEl.value = this.todayIsoLocal();
        if (titleEl) titleEl.value = '';
        if (textEl) textEl.value = '';
        this.setPlansStatus('');
    },

    fillPlanForm(plan) {
        if (!plan) {
            this.resetPlanForm();
            return;
        }
        const idEl = document.getElementById('pilot-plan-id');
        const dateEl = document.getElementById('pilot-plan-date');
        const titleEl = document.getElementById('pilot-plan-title');
        const textEl = document.getElementById('pilot-plan-text');
        if (idEl) idEl.value = plan.id || '';
        if (dateEl) dateEl.value = plan.date || this.todayIsoLocal();
        if (titleEl) titleEl.value = plan.title || '';
        if (textEl) textEl.value = plan.text || '';
    },

    async loadPlans() {
        const resp = await fetch(`/api/board/plans.php?coach=${encodeURIComponent(this.coachSlug)}`, {
            credentials: 'same-origin'
        });
        const data = await resp.json().catch(() => ({}));
        if (!resp.ok) throw new Error(data.error || 'Не удалось загрузить планы');
        this.plansCache = Array.isArray(data.plans) ? data.plans : [];
        this.plansActiveId = data.activePlanId || '';
        return data;
    },

    renderPlansList() {
        const list = document.getElementById('pilot-plans-list');
        if (!list) return;
        if (!this.plansCache.length) {
            list.innerHTML = '<p class="pilot-history-empty">Пока нет сохранённых занятий. Создайте первый план выше.</p>';
            return;
        }
        list.innerHTML = this.plansCache.map((p) => {
            const active = p.id === this.plansActiveId;
            const preview = String(p.text || '').trim().split('\n').slice(0, 3).join(' · ');
            return `
                <article class="pilot-plan-card${active ? ' is-active' : ''}" data-id="${this.escAttr(p.id)}">
                    <div class="pilot-plan-card-head">
                        <strong>${this.esc(p.title || 'Тренировка')}</strong>
                        <span>${this.esc(this.formatPlanDate(p.date))}${active ? ' · на TV' : ''}</span>
                    </div>
                    <p class="pilot-plan-card-preview">${this.esc(preview || 'Пустой план')}</p>
                    <div class="pilot-plan-card-actions">
                        <button type="button" class="pilot-btn" data-plan-edit="${this.escAttr(p.id)}">Изменить</button>
                        <button type="button" class="pilot-btn" data-plan-activate="${this.escAttr(p.id)}" ${active ? 'disabled' : ''}>На TV</button>
                        <button type="button" class="pilot-btn pilot-history-delete" data-plan-delete="${this.escAttr(p.id)}">Удалить</button>
                    </div>
                </article>`;
        }).join('');

        list.querySelectorAll('[data-plan-edit]').forEach((btn) => {
            btn.addEventListener('click', () => {
                const plan = this.plansCache.find((x) => x.id === btn.getAttribute('data-plan-edit'));
                this.fillPlanForm(plan);
                this.setPlansStatus('Редактирование занятия', 'ok');
            });
        });
        list.querySelectorAll('[data-plan-activate]').forEach((btn) => {
            btn.addEventListener('click', () => this.activatePlan(btn.getAttribute('data-plan-activate')));
        });
        list.querySelectorAll('[data-plan-delete]').forEach((btn) => {
            btn.addEventListener('click', () => this.deletePlan(btn.getAttribute('data-plan-delete')));
        });
    },

    async updatePlansView() {
        const title = document.getElementById('pilot-training-title');
        if (title) title.textContent = 'Планы занятий';
        const upd = document.getElementById('pilot-training-updated');
        if (upd) upd.textContent = 'Активный план виден на /tv';

        try {
            await this.loadPlans();
            if (!document.getElementById('pilot-plan-id')?.value) {
                const today = this.plansCache.find((p) => p.date === this.todayIsoLocal());
                const active = this.plansCache.find((p) => p.id === this.plansActiveId);
                this.fillPlanForm(today || active || null);
                if (!today && !active) this.resetPlanForm();
            }
            this.renderPlansList();
        } catch (err) {
            this.setPlansStatus(err.message || 'Ошибка загрузки планов', 'error');
        }
    },

    async savePlanFromForm() {
        const id = document.getElementById('pilot-plan-id')?.value || '';
        const date = document.getElementById('pilot-plan-date')?.value || this.todayIsoLocal();
        const title = document.getElementById('pilot-plan-title')?.value || '';
        const text = document.getElementById('pilot-plan-text')?.value || '';
        try {
            this.setPlansStatus('Сохраняем…');
            const resp = await fetch('/api/board/plans.php', {
                method: 'POST',
                credentials: 'same-origin',
                headers: this.authHeaders({ 'Content-Type': 'application/json' }),
                body: JSON.stringify({
                    coach: this.coachSlug,
                    action: 'save',
                    id,
                    date,
                    title,
                    text,
                    activate: true
                })
            });
            const data = await resp.json().catch(() => ({}));
            if (!resp.ok) throw new Error(data.error || 'Не удалось сохранить');
            this.plansCache = Array.isArray(data.plans) ? data.plans : [];
            this.plansActiveId = data.activePlanId || '';
            if (data.plan) this.fillPlanForm(data.plan);
            this.renderPlansList();
            this.setPlansStatus('Сохранено и показано на TV', 'ok');
        } catch (err) {
            this.setPlansStatus(err.message || 'Ошибка сохранения', 'error');
        }
    },

    async activatePlan(planId) {
        try {
            const resp = await fetch('/api/board/plans.php', {
                method: 'POST',
                credentials: 'same-origin',
                headers: this.authHeaders({ 'Content-Type': 'application/json' }),
                body: JSON.stringify({ coach: this.coachSlug, action: 'activate', id: planId })
            });
            const data = await resp.json().catch(() => ({}));
            if (!resp.ok) throw new Error(data.error || 'Не удалось активировать');
            this.plansCache = Array.isArray(data.plans) ? data.plans : [];
            this.plansActiveId = data.activePlanId || '';
            this.renderPlansList();
            this.setPlansStatus('План на TV обновлён', 'ok');
        } catch (err) {
            this.setPlansStatus(err.message || 'Ошибка', 'error');
        }
    },

    async deletePlan(planId) {
        if (!confirm('Удалить это занятие из списка планов?')) return;
        try {
            const resp = await fetch('/api/board/plans.php', {
                method: 'POST',
                credentials: 'same-origin',
                headers: this.authHeaders({ 'Content-Type': 'application/json' }),
                body: JSON.stringify({ coach: this.coachSlug, action: 'delete', id: planId })
            });
            const data = await resp.json().catch(() => ({}));
            if (!resp.ok) throw new Error(data.error || 'Не удалось удалить');
            this.plansCache = Array.isArray(data.plans) ? data.plans : [];
            this.plansActiveId = data.activePlanId || '';
            if (document.getElementById('pilot-plan-id')?.value === planId) this.resetPlanForm();
            this.renderPlansList();
            this.setPlansStatus('Удалено', 'ok');
        } catch (err) {
            this.setPlansStatus(err.message || 'Ошибка', 'error');
        }
    },

    bindParentsPanel(root) {
        if (this.parentsBound) return;
        this.parentsBound = true;
        root.querySelector('#pilot-parents-reload')?.addEventListener('click', () => this.updateParentsView());
        root.querySelector('#pilot-parents-sync')?.addEventListener('click', () => this.syncParentLedger());
        root.querySelector('#pilot-parents-resets')?.addEventListener('click', (e) => {
            const approveBtn = e.target.closest('[data-parent-approve]');
            if (approveBtn) {
                this.decideParentReset(approveBtn.getAttribute('data-parent-approve'), true);
                return;
            }
            const rejectBtn = e.target.closest('[data-parent-reject]');
            if (rejectBtn) {
                this.decideParentReset(rejectBtn.getAttribute('data-parent-reject'), false);
            }
        });
    },

    async updateParentsView() {
        const title = document.getElementById('pilot-training-title');
        if (title) title.textContent = 'Родители';
        const upd = document.getElementById('pilot-training-updated');
        if (upd) upd.textContent = 'Сброс пароля и синк ведомости';
        await this.loadParentResets();
    },

    async loadParentResets() {
        const box = document.getElementById('pilot-parents-resets');
        if (!box) return;
        box.innerHTML = '<p class="note">Загрузка…</p>';
        try {
            const resp = await fetch(`/api/parent/reset_list.php?coach=${encodeURIComponent(this.coachSlug)}`, {
                credentials: 'same-origin'
            });
            const data = await resp.json().catch(() => ({}));
            if (!resp.ok) throw new Error(data.error || 'Не удалось загрузить запросы');
            const items = Array.isArray(data.items) ? data.items : [];
            if (!items.length) {
                box.innerHTML = '<p class="pilot-history-empty">Нет ожидающих запросов.</p>';
                return;
            }
            box.innerHTML = items.map((it) => `
                <article class="pilot-plan-card">
                    <div class="pilot-plan-card-head">
                        <strong>${this.esc(it.athleteName || '')}</strong>
                        <span>${this.esc(it.createdAt || '')}</span>
                    </div>
                    <div class="pilot-plan-card-actions">
                        <button type="button" class="pilot-btn pilot-btn--primary" data-parent-approve="${this.escAttr(String(it.id))}">Сбросить на 1234</button>
                        <button type="button" class="pilot-btn" data-parent-reject="${this.escAttr(String(it.id))}">Отклонить</button>
                    </div>
                </article>
            `).join('');
        } catch (err) {
            box.innerHTML = `<p class="error">${this.esc(err.message || 'Ошибка')}</p>`;
        }
    },

    async decideParentReset(id, approve) {
        if (!id) return;
        if (approve && !confirm('Сбросить пароль на 1234? Родитель должен будет сменить его при входе.')) return;
        try {
            const resp = await fetch('/api/parent/reset_decide.php', {
                method: 'POST',
                credentials: 'same-origin',
                headers: this.authHeaders({ 'Content-Type': 'application/json' }),
                body: JSON.stringify({ coach: this.coachSlug, id: Number(id), approve: !!approve })
            });
            const data = await resp.json().catch(() => ({}));
            if (!resp.ok) throw new Error(data.error || 'Ошибка');
            await this.loadParentResets();
            this.setStatus(approve ? 'Пароль сброшен на 1234' : 'Запрос отклонён', 'ok');
        } catch (err) {
            this.setStatus(err.message || 'Ошибка', 'error');
        }
    },

    async syncParentLedger() {
        const status = document.getElementById('pilot-parents-sync-status');
        if (status) {
            status.hidden = false;
            status.className = 'pilot-import-status';
            status.textContent = 'Синхронизация ведомости…';
        }
        try {
            const resp = await fetch('/api/parent/sync.php', {
                method: 'POST',
                credentials: 'same-origin',
                headers: this.authHeaders({ 'Content-Type': 'application/json' }),
                body: JSON.stringify({ force: true })
            });
            const data = await resp.json().catch(() => ({}));
            if (!resp.ok) throw new Error(data.error || data.message || 'Синк не удался');
            const msg = data.message || 'Готово';
            if (status) {
                status.className = 'pilot-import-status is-ok';
                status.textContent = msg;
            }
            this.setStatus(msg, 'ok');
        } catch (err) {
            const msg = err.message || 'Ошибка синка';
            if (status) {
                status.className = 'pilot-import-status is-error';
                status.textContent = msg;
            }
            this.setStatus(msg, 'error');
        }
    },

    bindAttendancePanel(root) {
        if (this.attendanceBound) return;
        this.attendanceBound = true;
        root.querySelector('#pilot-att-date')?.addEventListener('change', (e) => {
            this.attendanceDate = e.target.value || this.todayIsoLocal();
            this.attendanceExportOpen = false;
            this.attendancePreview = null;
            this.updateAttendanceView();
        });
        root.querySelector('#pilot-att-reload')?.addEventListener('click', () => this.updateAttendanceView());
        root.querySelector('#pilot-att-export')?.addEventListener('click', () => this.openAttendanceExportModal());
        root.querySelector('#pilot-att-cancel')?.addEventListener('click', () => {
            if (this.attendanceExportBusy) return;
            this.attendanceExportOpen = false;
            this.setAttendanceExportBusy(false);
            this.renderAttendanceBody();
        });
        root.querySelector('#pilot-att-modal')?.addEventListener('click', (e) => {
            if (e.target === e.currentTarget) {
                if (this.attendanceExportBusy) return;
                this.attendanceExportOpen = false;
                this.setAttendanceExportBusy(false);
                this.renderAttendanceBody();
            }
        });
        root.querySelector('#pilot-att-confirm')?.addEventListener('click', () => this.exportAttendanceDay());
        root.querySelector('#pilot-att-modal-preview')?.addEventListener('change', (e) => {
            this.onAttendanceMarkControlChange(e);
        });
        root.querySelector('#pilot-att-modal-preview')?.addEventListener('input', (e) => {
            this.onAttendanceMarkControlChange(e);
        });
        root.addEventListener('click', (e) => {
            const toggle = e.target.closest('[data-att-family-toggle]');
            if (toggle) {
                e.preventDefault();
                this.attendanceFamiliesOpen = !this.attendanceFamiliesOpen;
                this.renderAttendanceBody();
                return;
            }
            const linkBtn = e.target.closest('#pilot-att-family-link');
            if (linkBtn) {
                e.preventDefault();
                this.linkAttendanceFamily();
                return;
            }
            const unlinkBtn = e.target.closest('[data-att-family-unlink]');
            if (unlinkBtn) {
                e.preventDefault();
                const idx = parseInt(unlinkBtn.getAttribute('data-att-family-unlink'), 10);
                if (!Number.isNaN(idx)) this.unlinkAttendanceFamily(idx);
                return;
            }
            const syncBtn = e.target.closest('#pilot-att-subs-sheets');
            if (syncBtn) {
                e.preventDefault();
                this.importSubscriptionsFromSheets();
            }
        });
        root.addEventListener('change', (e) => {
            const cb = e.target.closest('[data-att-family-pick]');
            if (!cb) return;
            const name = cb.getAttribute('data-att-family-pick') || '';
            if (!name) return;
            if (cb.checked) this.attendanceFamilyPick[name] = true;
            else delete this.attendanceFamilyPick[name];
        });
    },

    findMoyklassSubTypeByPrice(price) {
        const p = Number(price) || 0;
        if (p <= 0) return null;
        const list = Array.isArray(this.moyklassSubscriptionTypes) ? this.moyklassSubscriptionTypes : [];
        return list.find((t) => Number(t.price) === p) || null;
    },

    attendancePaymentOptions() {
        const opts = [
            { value: '', label: 'Выберите…' },
            { value: 'Д', label: 'Д' },
        ];
        // У тренера в Google не предлагаем длинные аб 30 и 100 — только разовые / 8 / 10 / 12 / 50
        const blockedVisits = { 30: true, 100: true };
        const types = Array.isArray(this.moyklassSubscriptionTypes) ? this.moyklassSubscriptionTypes : [];
        const seen = {};
        types.forEach((t) => {
            const price = Number(t.price) || 0;
            const visits = Number(t.visitCount) || 0;
            if (price <= 0 || seen[price]) return;
            if (blockedVisits[visits]) return;
            seen[price] = true;
            let label = t.label || t.name || String(price);
            if (visits > 1) {
                label = `${price} → 1/${visits}`;
            } else if (visits === 1) {
                label = `${price}${t.name ? ' · ' + t.name : ''}`;
            }
            opts.push({
                value: String(price),
                label,
                subscriptionId: Number(t.id) || 0,
                visitCount: visits,
            });
        });
        // fallback если каталог ещё пуст
        if (Object.keys(seen).length === 0) {
            [
                { value: '490', label: '490 (пробное)', visitCount: 1 },
                { value: '650', label: '650 (разовое)', visitCount: 1 },
                { value: '4600', label: '4600 → 1/8', visitCount: 8 },
                { value: '5750', label: '5750 → 1/10', visitCount: 10 },
                { value: '6900', label: '6900 → 1/12', visitCount: 12 },
                { value: '24750', label: '24750 → 1/50', visitCount: 50 },
            ].forEach((o) => opts.push(o));
        }
        opts.push({ value: '+', label: '+ свой абонемент' });
        return opts;
    },

    markValueFromPaymentChoice(choice) {
        if (!choice || !choice.type) return '';
        const t = choice.type;
        if (t === 'Д') return 'Д';
        if (t === '+') {
            const sum = String(choice.sum || '').trim();
            const sessions = parseInt(choice.sessions, 10);
            if (!sum || !sessions || sessions < 1) return '';
            return `1/${sessions} ${sum}`;
        }
        if (t === 'auto' && choice.mark) return String(choice.mark);
        const price = Number(t);
        if (price > 0) {
            const cat = this.findMoyklassSubTypeByPrice(price);
            const visits = Number(choice.visitCount)
                || (cat && Number(cat.visitCount))
                || 0;
            if (visits <= 1) return String(price);
            return `1/${visits} ${price}`;
        }
        return '';
    },

    collectMoyklassSellItems() {
        const results = (this.attendancePreview && this.attendancePreview.results) || [];
        const items = [];
        results.forEach((row) => {
            const name = row.name || '';
            if (!name) return;
            if (row.status === 'already_marked' || row.status === 'active_sub' || row.status === 'not_found') {
                return;
            }
            const choice = this.attendanceMarkChoices[name];
            if (!choice || !choice.type || choice.type === 'Д' || choice.type === '+' || choice.type === 'auto') {
                return;
            }
            const price = Number(choice.type);
            if (!(price > 0)) return;
            const cat = this.findMoyklassSubTypeByPrice(price);
            const sid = Number(cat && cat.id) || 0;
            if (sid <= 0) return;
            items.push({ name, subscriptionId: sid, price });
        });
        return items;
    },

    setAttendanceSubsStatus(msg, kind) {
        const el = document.getElementById('pilot-att-subs-status');
        if (!el) return;
        if (!msg) {
            el.hidden = true;
            el.textContent = '';
            return;
        }
        el.hidden = false;
        el.textContent = msg;
        el.className = 'pilot-import-status' + (kind === 'error' ? ' is-error' : kind === 'ok' ? ' is-ok' : '');
    },

    formatSubsImportReport(data) {
        const matched = (data.matched || []).length;
        const unmatched = (data.unmatched || []).map((r) => r.name || r).filter(Boolean);
        const ambiguous = (data.ambiguous || []).map((r) => r.name || r).filter(Boolean);
        let msg = `Импорт: ${data.imported || 0} абонементов, совпало имён: ${matched}`;
        if (unmatched.length) {
            msg += `. Не найдены: ${unmatched.slice(0, 8).join(', ')}${unmatched.length > 8 ? '…' : ''}`;
        }
        if (ambiguous.length) {
            msg += `. Неоднозначная фамилия: ${ambiguous.slice(0, 5).join(', ')}${ambiguous.length > 5 ? '…' : ''}`;
        }
        return msg;
    },

    async importSubscriptionsFromSheets() {
        this.setAttendanceSubsStatus('Тянем абонементы из Google…');
        try {
            const data = await this.postAttendanceAction({ action: 'import_from_sheets' });
            let msg = this.formatSubsImportReport(data);
            if (data.warning) msg += ' — ' + data.warning;
            this.setAttendanceSubsStatus(msg, data.warning ? '' : 'ok');
            await this.updateAttendanceView();
            this.setAttendanceSubsStatus(msg, data.warning ? '' : 'ok');
        } catch (err) {
            this.setAttendanceSubsStatus(err.message || 'Ошибка импорта из Google', 'error');
        }
    },

    renderAttendanceSubsSyncBlock() {
        return `
            <section class="pilot-att-subs-sync" id="pilot-att-subs-sync">
                <h3 class="pilot-import-subtitle">Абонементы из Google</h3>
                <p class="pilot-plans-note">Синхронизация остатков с ведомостью (ФИО и отметка: <code>2/8 4600</code> или <code>Д</code>).</p>
                <div class="pilot-plans-actions" style="margin-bottom:8px">
                    <button type="button" class="pilot-btn pilot-btn--primary" id="pilot-att-subs-sheets">Выгрузить абонементы из Google таблиц</button>
                </div>
                <p id="pilot-att-subs-status" class="pilot-import-status" hidden></p>
            </section>`;
    },

    async importSubscriptionsFromText() {
        const text = document.getElementById('pilot-att-subs-text')?.value || '';
        if (!String(text).trim()) {
            this.setAttendanceSubsStatus('Вставьте строки ФИО и отметки', 'error');
            return;
        }
        this.setAttendanceSubsStatus('Импортируем…');
        try {
            const data = await this.postAttendanceAction({
                action: 'import_subscriptions',
                text,
            });
            this.setAttendanceSubsStatus(this.formatSubsImportReport(data), 'ok');
        } catch (err) {
            this.setAttendanceSubsStatus(err.message || 'Ошибка импорта', 'error');
        }
    },

    setAttendanceExportBusy(on, text) {
        this.attendanceExportBusy = !!on;
        const busy = document.getElementById('pilot-att-busy');
        const busyText = document.getElementById('pilot-att-busy-text');
        const confirm = document.getElementById('pilot-att-confirm');
        const cancel = document.getElementById('pilot-att-cancel');
        const exportBtn = document.getElementById('pilot-att-export');
        if (busyText && text) busyText.textContent = text;
        if (busy) busy.hidden = !on;
        if (confirm) confirm.disabled = !!on;
        if (cancel) cancel.disabled = !!on;
        if (exportBtn) exportBtn.disabled = !!on || !(this.attendanceDay && this.attendanceDay.total > 0);
    },

    async openAttendanceExportModal() {
        const att = this.attendanceDay;
        if (!att || !(att.total > 0)) {
            this.setAttendanceStatus('За этот день никто не отметился', 'error');
            return;
        }
        if (this.attendanceExportBusy) return;
        this.attendanceExportOpen = true;
        this.attendancePreviewLoading = true;
        this.attendancePreview = null;
        this.attendanceMarkChoices = {};
        this.renderAttendanceBody();
        this.setAttendanceExportBusy(true, 'Сверяем с Google…');
        this.setAttendanceStatus('Считаем абонементы…');
        try {
            const data = await this.postAttendanceAction({
                action: 'preview',
                date: this.attendanceDate || this.todayIsoLocal(),
            });
            this.attendancePreview = data;
            if (Array.isArray(data.families)) this.attendanceFamilies = data.families;
            (data.results || []).forEach((row) => {
                if (row.status === 'active_sub' && row.proposedMark) {
                    this.attendanceMarkChoices[row.name] = { type: 'auto', mark: row.proposedMark };
                }
            });
            this.attendancePreviewLoading = false;
            this.setAttendanceExportBusy(false);
            this.renderAttendanceBody();
            const src = data.previewSource === 'sheets' ? ' (Google)' : ' (сервер)';
            this.setAttendanceStatus((data.message || '') + src);
        } catch (err) {
            this.attendancePreviewLoading = false;
            this.attendanceExportOpen = false;
            this.setAttendanceExportBusy(false);
            this.renderAttendanceBody();
            this.setAttendanceStatus(err.message || 'Ошибка превью', 'error');
        }
    },

    onAttendanceMarkControlChange(e) {
        const select = e.target.closest('[data-att-pay]');
        const custom = e.target.closest('[data-att-custom]');
        if (select) {
            const name = select.getAttribute('data-att-pay') || '';
            const type = select.value || '';
            this.attendanceMarkChoices[name] = { type, sum: '', sessions: '' };
            this.renderAttendanceExportPreview();
            return;
        }
        if (custom) {
            const name = custom.getAttribute('data-att-name') || '';
            const field = custom.getAttribute('data-att-custom');
            const cur = this.attendanceMarkChoices[name] || { type: '+' };
            cur.type = '+';
            if (field === 'sum') cur.sum = custom.value;
            if (field === 'sessions') cur.sessions = custom.value;
            this.attendanceMarkChoices[name] = cur;
        }
    },

    dayAttendanceNames() {
        const att = this.attendanceDay || { groups: [] };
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
    },

    attendanceApiUrl() {
        return `/api/board/attendance.php?coach=${encodeURIComponent(this.coachSlug)}`;
    },

    async postAttendanceAction(body) {
        const resp = await fetch(this.attendanceApiUrl(), {
            method: 'POST',
            credentials: 'same-origin',
            headers: this.authHeaders({ 'Content-Type': 'application/json' }),
            body: JSON.stringify(Object.assign({ coach: this.coachSlug }, body || {})),
        });
        const data = await resp.json().catch(() => ({}));
        if (!resp.ok) throw new Error(data.error || 'Ошибка запроса посещаемости');
        return data;
    },

    async linkAttendanceFamily() {
        const picked = Object.keys(this.attendanceFamilyPick).filter((n) => this.attendanceFamilyPick[n]);
        if (picked.length < 2) {
            this.setAttendanceStatus('Выберите минимум двух детей для семейного абонемента', 'error');
            return;
        }
        try {
            // Сервер сам load→merge→save — клиентский список не перезаписывает файл целиком
            const data = await this.postAttendanceAction({
                action: 'add_family',
                names: picked,
            });
            this.attendanceFamilies = Array.isArray(data.families) ? data.families : [];
            this.attendanceFamilyPick = {};
            this.renderAttendanceBody();
            this.setAttendanceStatus('Семейный абонемент сохранён', 'ok');
        } catch (err) {
            this.setAttendanceStatus(err.message || 'Ошибка сохранения семьи', 'error');
        }
    },

    async unlinkAttendanceFamily(idx) {
        try {
            const data = await this.postAttendanceAction({
                action: 'remove_family',
                index: idx,
            });
            this.attendanceFamilies = Array.isArray(data.families) ? data.families : [];
            this.renderAttendanceBody();
            this.setAttendanceStatus('Связка удалена', 'ok');
        } catch (err) {
            this.setAttendanceStatus(err.message || 'Ошибка удаления семьи', 'error');
        }
    },

    setAttendanceStatus(msg, kind) {
        const el = document.getElementById('pilot-att-status');
        if (!el) return;
        if (!msg) {
            el.hidden = true;
            el.textContent = '';
            return;
        }
        el.hidden = false;
        el.textContent = msg;
        el.className = 'pilot-import-status' + (kind === 'error' ? ' is-error' : kind === 'ok' ? ' is-ok' : '');
    },

    async loadAttendanceDay(date) {
        const day = date || this.attendanceDate || this.todayIsoLocal();
        this.attendanceDate = day;
        const resp = await fetch(
            `/api/board/attendance.php?coach=${encodeURIComponent(this.coachSlug)}&date=${encodeURIComponent(day)}`,
            { credentials: 'same-origin' }
        );
        const data = await resp.json().catch(() => ({}));
        if (!resp.ok) throw new Error(data.error || 'Не удалось загрузить посещаемость');
        this.attendanceDay = data.attendance || null;
        if (Array.isArray(data.families)) this.attendanceFamilies = data.families;
        if (Array.isArray(data.moyklassSubscriptionTypes)) {
            this.moyklassSubscriptionTypes = data.moyklassSubscriptionTypes;
        }
        return this.attendanceDay;
    },

    setMoyklassStatus(msg, kind) {
        const el = document.getElementById('pilot-att-mk-status');
        if (!el) return;
        if (!msg) {
            el.hidden = true;
            el.textContent = '';
            return;
        }
        el.hidden = false;
        el.textContent = msg;
        el.className = 'pilot-import-status' + (kind === 'error' ? ' is-error' : kind === 'ok' ? ' is-ok' : '');
    },

    renderMoyklassSlotLabel() {
        const el = document.getElementById('pilot-att-mk-slots');
        if (!el) return;
        const cid = this.moyklassClassId
            || (this.moyklassSlots && (this.moyklassSlots[19] || this.moyklassSlots.classId))
            || 0;
        const mids = (this.moyklassProbe && Array.isArray(this.moyklassProbe.managerIds))
            ? this.moyklassProbe.managerIds
            : [];
        el.textContent = `Менеджер: ${mids.length ? mids.join(',') : '—'} · группа 19:00: classId ${cid || '—'} · отметки 17/18/19 → сюда`
            + (this.moyklassConfigured ? '' : ' · ключ ещё не настроен');
    },

    renderMoyklassTypesLabel() {
        const el = document.getElementById('pilot-att-mk-types');
        if (!el) return;
        const types = Array.isArray(this.moyklassSubscriptionTypes) ? this.moyklassSubscriptionTypes : [];
        const withId = types.filter((t) => Number(t.id) > 0).length;
        const meta = this.moyklassSubscriptionTypesMeta || {};
        const src = meta.source === 'api' ? 'API' : (meta.source === 'seed' ? 'прайс' : (meta.source || '—'));
        if (!types.length) {
            el.textContent = 'Виды абонементов: нет — нажмите «Подтянуть виды аб-в»';
            return;
        }
        const prices = types
            .map((t) => Number(t.price) || 0)
            .filter((p) => p > 0)
            .slice(0, 8)
            .join(', ');
        el.textContent = `Виды: ${types.length} (${withId} с id) · источник ${src}`
            + (prices ? ` · ${prices}₽` : '')
            + (withId === 0 ? ' · без id продажа в MK недоступна — подтяните виды' : '');
    },

    renderMoyklassProbeBody() {
        const box = document.getElementById('pilot-att-mk-probe-body');
        if (!box) return;
        const probe = this.moyklassProbe;
        if (!probe) {
            box.hidden = true;
            box.innerHTML = '';
            return;
        }
        const managers = probe.managers || [];
        const classes = probe.classes || [];
        const lessons = probe.lessons || [];
        const suggested = probe.suggestedSlots || {};
        const sugMgr = Number(probe.suggestedManagerId || 0);
        const bound = Array.isArray(probe.managerIds) ? probe.managerIds.map(Number) : [];
        box.hidden = false;
        box.innerHTML = `
            <p class="pilot-plans-note">${this.esc(probe.message || '')}</p>
            <div class="pilot-att-group">
                <div class="pilot-att-group-head"><strong>Менеджеры</strong><span>${managers.length}</span></div>
                <ul class="pilot-att-list">
                    ${managers.slice(0, 80).map((m) => {
                        const isSug = sugMgr && Number(m.id) === sugMgr;
                        const isBound = bound.indexOf(Number(m.id)) >= 0;
                        const mark = isBound ? ' ✓ привязан' : (isSug ? ' ← Касаткин?' : '');
                        return `<li>
                            <strong>${this.esc(m.id)}</strong> · ${this.esc(m.name || 'без имени')}${mark}
                            <button type="button" class="pilot-btn pilot-btn--tiny" data-mk-manager-id="${this.esc(m.id)}">Выбрать</button>
                        </li>`;
                    }).join('') || '<li class="is-muted">Справочник менеджеров пуст — смотрите managerIds у групп</li>'}
                </ul>
            </div>
            <div class="pilot-att-group" style="margin-top:10px">
                <div class="pilot-att-group-head"><strong>Группы</strong><span>${classes.length}</span></div>
                <ul class="pilot-att-list">
                    ${classes.slice(0, 50).map((c) => {
                        const mids = Array.isArray(c.managerIds) ? c.managerIds.join(',') : '';
                        return `<li><strong>${this.esc(c.id)}</strong> · ${this.esc(c.name || 'без имени')}${c.beginTime ? ' · ' + this.esc(c.beginTime) : ''}${mids ? ' · mgr ' + this.esc(mids) : ''}</li>`;
                    }).join('') || '<li class="is-muted">Пусто</li>'}
                </ul>
            </div>
            <div class="pilot-att-group" style="margin-top:10px">
                <div class="pilot-att-group-head"><strong>Занятия</strong><span>${this.esc(probe.dateFrom || '')}…${this.esc(probe.dateTo || '')}</span></div>
                <ul class="pilot-att-list">
                    ${lessons.slice(0, 50).map((l) =>
                        `<li>${this.esc(String(l.date || '').slice(0, 10))} ${this.esc(l.beginTime || '')} · class ${this.esc(l.classId)} ${this.esc(l.className || '')} · lesson ${this.esc(l.id)}</li>`
                    ).join('') || '<li class="is-muted">Пусто — сначала привяжите менеджера</li>'}
                </ul>
            </div>
            <p class="pilot-plans-note" style="margin-top:10px">Подсказка: менеджер ${this.esc(sugMgr || '—')} · группа 19:00 classId ${this.esc(probe.suggestedClassId || suggested[19] || '—')}</p>`;
    },

    renderMoyklassExportBody() {
        const box = document.getElementById('pilot-att-mk-export-body');
        if (!box) return;
        const mk = this.moyklassLastExport;
        const rows = (mk && mk.results) || [];
        if (!mk && !rows.length) {
            box.hidden = true;
            box.innerHTML = '';
            return;
        }
        const statusLabel = (s) => {
            if (s === 'visit') return 'отмечен';
            if (s === 'already') return 'уже был';
            if (s === 'ready') return 'к отправке';
            if (s === 'no_record') return 'нет записи';
            if (s === 'needs_confirm') return 'подтвердите';
            if (s === 'ambiguous') return 'выберите';
            if (s === 'not_found' || s === 'empty') return 'не найден';
            if (s === 'no_lesson') return 'нет занятия';
            if (s === 'error') return 'ошибка';
            return s || '—';
        };
        box.hidden = false;
        const head = mk && mk.message
            ? `<p class="pilot-plans-note" style="margin-bottom:8px">${this.esc(mk.message)}</p>`
            : '';
        box.innerHTML = `
            <div class="pilot-att-group">
                <div class="pilot-att-group-head"><strong>Отчёт МойКласс</strong><span>${rows.length}</span></div>
                ${head}
                <ul class="pilot-att-list">
                    ${rows.slice(0, 80).map((r) =>
                        `<li>${this.esc(r.name)} · <strong>${this.esc(statusLabel(r.status))}</strong>${r.message ? ' — ' + this.esc(r.message) : ''}</li>`
                    ).join('') || '<li class="is-muted">Пусто</li>'}
                </ul>
            </div>`;
    },

    async loadMoyklassProbe() {
        this.moyklassBusy = true;
        this.setMoyklassStatus('Загружаем группы МойКласс…');
        try {
            const resp = await fetch(
                `/api/board/moyklass_probe.php?coach=${encodeURIComponent(this.coachSlug)}&days=3`,
                { credentials: 'same-origin' }
            );
            const data = await resp.json().catch(() => ({}));
            if (!resp.ok) throw new Error(data.error || 'Ошибка probe');
            this.moyklassProbe = data;
            this.moyklassConfigured = !!data.configured;
            if (data.configSlots) this.moyklassSlots = data.configSlots;
            if (data.configClassId != null) this.moyklassClassId = Number(data.configClassId) || 0;
            this.renderMoyklassSlotLabel();
            this.renderMoyklassProbeBody();
            this.setMoyklassStatus(data.message || 'Готово', data.configured ? 'ok' : 'error');
        } catch (err) {
            this.setMoyklassStatus(err.message || 'Ошибка МойКласс', 'error');
        } finally {
            this.moyklassBusy = false;
        }
    },

    async applyMoyklassManagerIds(ids) {
        const managerIds = (ids || []).map((x) => Number(x)).filter((x) => x > 0);
        if (!managerIds.length) {
            this.setMoyklassStatus('Нет id менеджера Касаткина', 'error');
            return;
        }
        this.moyklassBusy = true;
        this.setMoyklassStatus('Привязываем менеджера…');
        try {
            const data = await this.postAttendanceAction({
                action: 'moyklass_save_managers',
                managerIds,
            });
            if (this.moyklassProbe) {
                this.moyklassProbe.managerIds = data.managerIds || managerIds;
            }
            this.renderMoyklassSlotLabel();
            this.setMoyklassStatus(data.message || 'Менеджер привязан', 'ok');
            await this.loadMoyklassProbe();
        } catch (err) {
            this.setMoyklassStatus(err.message || 'Не удалось сохранить менеджера', 'error');
        } finally {
            this.moyklassBusy = false;
        }
    },

    async applyMoyklassSuggestedManager() {
        const probe = this.moyklassProbe || {};
        let mid = Number(probe.suggestedManagerId || 0);
        if (!mid && Array.isArray(probe.managers)) {
            const hit = probe.managers.find((m) => {
                const n = String(m.name || '').toLowerCase();
                return n.includes('камила') || n.includes('марьин') || n.includes('марин')
                    || n.includes('касаткин') || n.includes('kasatkin');
            });
            if (hit) mid = Number(hit.id) || 0;
        }
        if (!mid) {
            this.setMoyklassStatus('Сначала «Показать группы» — выберите Касаткина в списке менеджеров', 'error');
            return;
        }
        await this.applyMoyklassManagerIds([mid]);
    },

    async applyMoyklassSuggestedSlots() {
        const probe = this.moyklassProbe || {};
        const classId = Number(probe.suggestedClassId)
            || Number((probe.suggestedSlots && probe.suggestedSlots[19]) || 0)
            || 0;
        if (!classId) {
            this.setMoyklassStatus('Сначала привяжите менеджера и загрузите группы — нет группы 19:00', 'error');
            return;
        }
        this.moyklassBusy = true;
        this.setMoyklassStatus('Привязываем группу 19:00…');
        try {
            const data = await this.postAttendanceAction({
                action: 'moyklass_save_slots',
                slots: { classId, 17: classId, 18: classId, 19: classId },
            });
            if (data.moyklassSlots) this.moyklassSlots = data.moyklassSlots;
            if (data.moyklassClassId != null) this.moyklassClassId = Number(data.moyklassClassId) || classId;
            else this.moyklassClassId = classId;
            this.renderMoyklassSlotLabel();
            this.setMoyklassStatus(data.message || 'Группа привязана', 'ok');
        } catch (err) {
            this.setMoyklassStatus(err.message || 'Не удалось сохранить группу', 'error');
        } finally {
            this.moyklassBusy = false;
        }
    },

    dayAttendancePeopleList() {
        const att = this.attendanceDay;
        const seen = Object.create(null);
        const list = [];
        ((att && att.groups) || []).forEach((g) => {
            (g.athletes || []).forEach((a) => {
                const name = (a && a.name) ? String(a.name).trim() : '';
                if (!name || seen[name]) return;
                seen[name] = true;
                list.push({
                    name,
                    slot: g.slot != null ? g.slot : (a.slot != null ? a.slot : null),
                    label: g.label || '',
                });
            });
        });
        return list;
    },

    async openMoyklassExportConfirm() {
        const people = this.dayAttendancePeopleList();
        if (!people.length) {
            this.setMoyklassStatus('За этот день никто не отметился', 'error');
            return;
        }
        const cid = this.moyklassClassId
            || (this.moyklassSlots && (this.moyklassSlots[19] || this.moyklassSlots.classId))
            || 0;
        if (!cid) {
            this.setMoyklassStatus('Сначала привяжите группу 19:00', 'error');
            return;
        }
        this.moyklassExportOpen = true;
        this.moyklassPreview = null;
        this.moyklassPreviewLoading = true;
        this.moyklassPayChoices = {};
        this.setMoyklassModalStatus('');
        this.renderMoyklassExportConfirm();
        this.setMoyklassStatus('Сверяем имена с МойКласс…');
        try {
            const data = await this.postAttendanceAction({
                action: 'moyklass_preview',
                date: this.attendanceDate || this.todayIsoLocal(),
            });
            this.moyklassPreview = data.moyklass || null;
            if (Array.isArray(this.moyklassPreview && this.moyklassPreview.paymentTypes)) {
                this.moyklassSubscriptionTypes = this.moyklassPreview.paymentTypes;
            }
            this.moyklassPreviewLoading = false;
            this.renderMoyklassExportConfirm();
            this.setMoyklassStatus(
                (this.moyklassPreview && this.moyklassPreview.message) || 'Сверка готова',
                this.moyklassPreview && this.moyklassPreview.ready > 0 ? 'ok' : 'error'
            );
        } catch (err) {
            this.moyklassPreviewLoading = false;
            this.moyklassPreview = null;
            this.renderMoyklassExportConfirm();
            this.setMoyklassStatus(err.message || 'Не удалось сверить с МойКласс', 'error');
        }
    },

    closeMoyklassExportConfirm() {
        this.moyklassExportOpen = false;
        this.moyklassPreviewLoading = false;
        const modal = document.getElementById('pilot-att-mk-modal');
        if (modal) modal.hidden = true;
        const confirmBtn = document.getElementById('pilot-att-mk-confirm');
        if (confirmBtn) confirmBtn.disabled = false;
    },

    collectMoyklassPayments() {
        const mk = this.moyklassPreview;
        const rows = (mk && mk.results) || [];
        const payments = [];
        const missingPay = [];
        rows.forEach((r) => {
            if (!r || r.status !== 'ready') return;
            const name = String(r.name || '').trim();
            if (!name) return;
            const choice = String(this.moyklassPayChoices[name] || '');
            const need = !!r.needPayment;
            if (!choice) {
                if (need) missingPay.push(name);
                return;
            }
            if (choice === 'debt') {
                payments.push({ name, debt: true, subscriptionId: 0 });
                return;
            }
            const sid = Number(choice) || 0;
            if (sid > 0) {
                payments.push({ name, subscriptionId: sid, debt: false });
            } else if (need) {
                missingPay.push(name);
            }
        });
        return { payments, missingPay };
    },

    moyklassPaySelectHtml(row, payTypes) {
        const name = String((row && row.name) || '');
        const need = !!(row && row.needPayment);
        const choice = String(this.moyklassPayChoices[name] || '');
        const types = Array.isArray(payTypes) ? payTypes : [];
        const withId = types.filter((t) => Number(t && t.id) > 0);
        const options = withId.length ? withId : types;
        const placeholder = need
            ? '— выберите оплату —'
            : '— списать с абонемента —';
        const opts = options.map((t) => {
            const id = Number(t.id) || 0;
            if (id <= 0) return '';
            const val = String(id);
            const label = t.label || t.name || (t.price ? `${t.price}₽` : 'оплата');
            const selected = choice === val ? ' selected' : '';
            return `<option value="${this.escAttr(val)}"${selected}>${this.esc(label)}</option>`;
        }).filter(Boolean).join('');
        const debtSelected = choice === 'debt' ? ' selected' : '';
        const emptySelected = !choice ? ' selected' : '';
        return `
            <label class="pilot-att-pay-wrap">
                <span class="pilot-att-pay-label">${need ? 'Оплата' : 'Оплата (опц.)'}</span>
                <select class="pilot-att-pay-select" data-mk-pay-name="${this.escAttr(name)}">
                    <option value=""${emptySelected}>${this.esc(placeholder)}</option>
                    ${opts}
                    <option value="debt"${debtSelected}>Д (долг / без продажи)</option>
                </select>
            </label>`;
    },

    setMoyklassModalStatus(msg, kind) {
        const el = document.getElementById('pilot-att-mk-modal-status');
        if (!el) return;
        if (!msg) {
            el.hidden = true;
            el.textContent = '';
            return;
        }
        el.hidden = false;
        el.textContent = msg;
        el.className = 'pilot-import-status' + (kind === 'error' ? ' is-error' : kind === 'ok' ? ' is-ok' : '');
    },

    renderMoyklassExportConfirm() {
        const modal = document.getElementById('pilot-att-mk-modal');
        const summary = document.getElementById('pilot-att-mk-modal-summary');
        const hint = document.getElementById('pilot-att-mk-modal-hint');
        const preview = document.getElementById('pilot-att-mk-modal-preview');
        const confirmBtn = document.getElementById('pilot-att-mk-confirm');
        if (!modal) return;
        modal.hidden = !this.moyklassExportOpen;
        if (!this.moyklassExportOpen) return;

        const dateLabel = this.formatPlanDate(this.attendanceDate || this.todayIsoLocal());
        const mk = this.moyklassPreview;
        const ready = mk && Number(mk.ready) > 0 ? Number(mk.ready) : 0;
        const already = mk && Number(mk.already) > 0 ? Number(mk.already) : 0;
        const needPay = mk && Number(mk.needPay) > 0 ? Number(mk.needPay) : 0;
        const rows = (mk && mk.results) || [];
        const needConfirmCount = rows.filter((r) =>
            r && (r.status === 'needs_confirm' || r.status === 'ambiguous')
        ).length;
        const payTypes = (mk && Array.isArray(mk.paymentTypes))
            ? mk.paymentTypes
            : (this.moyklassSubscriptionTypes || []);
        const payReady = mk ? mk.paymentTypesReady !== false : true;
        const { missingPay } = this.collectMoyklassPayments();
        const blockPay = ready > 0 && missingPay.length > 0;

        if (confirmBtn) {
            confirmBtn.disabled = this.moyklassPreviewLoading || ready <= 0 || this.moyklassBusy || blockPay;
            if (needConfirmCount > 0 && ready <= 0) {
                confirmBtn.textContent = 'Сначала подтвердите совпадения';
            } else if (blockPay) {
                confirmBtn.textContent = `Выберите оплату (${missingPay.length})`;
            } else if (ready > 0) {
                confirmBtn.textContent = `Отправить в МойКласс (${ready})`;
            } else if (already > 0) {
                confirmBtn.textContent = 'Все уже отмечены';
            } else {
                confirmBtn.textContent = 'Отправить в МойКласс';
            }
        }

        if (hint) {
            const parts = [];
            if (needConfirmCount > 0) {
                parts.push('Нажмите «Да, это он» у ученика — связка сохранится.');
            }
            if (needPay > 0) {
                parts.push('Без абонемента выберите разовое / аб или «Д». У кого абонемент — можно дополнительно продать новый.');
            }
            if (!payReady) {
                parts.push('Виды оплат без id MK — нажмите «Обновить виды абонементов» в блоке МойКласс.');
            }
            if (parts.length) {
                hint.hidden = false;
                hint.textContent = parts.join(' ');
            } else {
                hint.hidden = true;
                hint.textContent = '';
            }
        }

        if (this.moyklassPreviewLoading) {
            if (summary) summary.textContent = `${dateLabel} · сверяем имена и занятие в МойКласс…`;
            if (preview) preview.innerHTML = '<div class="pilot-att-row is-muted">Загрузка…</div>';
            return;
        }

        if (!mk) {
            if (summary) summary.textContent = `${dateLabel} · сверка не удалась`;
            if (preview) preview.innerHTML = '<div class="pilot-att-row is-missing">Нет данных превью</div>';
            return;
        }

        const lessonLabel = (mk.lesson && mk.lesson.label) || `classId ${mk.classId || '—'}`;
        if (summary) {
            summary.textContent = `${dateLabel} · к отправке ${mk.ready || 0}`
                + (already ? `, уже отмечены ${already}` : '')
                + (needPay ? `, нужна оплата ${needPay}` : '')
                + (needConfirmCount ? `, подтвердить ${needConfirmCount}` : '')
                + `, проблем ${mk.missing || 0} · ${lessonLabel}`;
        }

        if (preview) {
            if (!rows.length) {
                preview.innerHTML = '<div class="pilot-att-row is-muted">Список пуст</div>';
            } else {
                preview.innerHTML = rows.map((r) => {
                    const ok = r.status === 'ready';
                    const was = r.status === 'already';
                    const needConfirm = r.status === 'needs_confirm' || r.status === 'ambiguous';
                    const needPayRow = ok && !!r.needPayment;
                    let rowClass = 'pilot-att-row is-missing';
                    let badge = 'нельзя';
                    if (ok && needPayRow) {
                        rowClass = 'pilot-att-row is-confirm';
                        badge = 'нужна оплата';
                    } else if (ok) {
                        rowClass = 'pilot-att-row is-auto';
                        badge = 'абонемент';
                    } else if (was) {
                        rowClass = 'pilot-att-row is-done';
                        badge = 'уже отмечен';
                    } else if (needConfirm) {
                        rowClass = 'pilot-att-row is-confirm';
                        badge = r.status === 'ambiguous' ? 'кто это?' : 'это он?';
                    }
                    const lesson = r.lessonLabel || lessonLabel;
                    const mkName = r.mkName ? ` · в MK: ${r.mkName}` : '';
                    const cands = Array.isArray(r.candidates) ? r.candidates : [];
                    let actions = `<span class="pilot-att-mark-badge">${badge}</span>`;
                    let confirmBlock = '';
                    let payBlock = '';
                    if (needConfirm && cands.length) {
                        confirmBlock = `<div class="pilot-att-confirm-list">${cands.slice(0, 8).map((c) => {
                            const full = c.fullName || c.name || ('#' + c.id);
                            return `
                                <div class="pilot-att-confirm-item">
                                    <div class="pilot-att-confirm-fio">
                                        <span class="pilot-att-confirm-label">В МойКласс:</span>
                                        <strong>${this.esc(full)}</strong>
                                    </div>
                                    <button type="button" class="pilot-btn pilot-btn--primary pilot-att-link-btn"
                                        data-mk-link-name="${this.escAttr(r.name || '')}"
                                        data-mk-link-uid="${this.escAttr(String(c.id))}">Да, это он</button>
                                </div>`;
                        }).join('')}</div>`;
                        actions = `<span class="pilot-att-mark-badge">${badge}</span>`;
                    }
                    if (ok) {
                        payBlock = this.moyklassPaySelectHtml(r, payTypes);
                        actions = `<span class="pilot-att-mark-badge">${badge}</span>${payBlock}`;
                    }
                    return `
                        <div class="${rowClass}">
                            <div class="pilot-att-row-main">
                                <strong>${this.esc(r.name || '')}</strong>
                                <span class="pilot-att-row-msg">${this.esc(r.message || '')}</span>
                                ${(ok || was) ? `<span class="pilot-att-row-msg">Занятие: ${this.esc(lesson)}${this.esc(mkName)}</span>` : ''}
                                ${confirmBlock}
                            </div>
                            <div class="pilot-att-row-actions">${needConfirm ? '' : actions}</div>
                        </div>`;
                }).join('');
            }
        }
    },

    async linkMoyklassUser(boardName, userId, btnEl) {
        const name = String(boardName || '').trim();
        const uid = Number(userId) || 0;
        if (!name || uid <= 0) return;
        if (this.moyklassBusy) return;
        this.moyklassBusy = true;
        if (btnEl) btnEl.disabled = true;
        this.setMoyklassModalStatus(`Сохраняем связку: ${name}…`);
        this.setMoyklassStatus(`Сохраняем связку: ${name}…`);
        try {
            const data = await this.postAttendanceAction({
                action: 'moyklass_link_user',
                name,
                userId: uid,
                date: this.attendanceDate || this.todayIsoLocal(),
                withPreview: true,
            });
            if (data.linksOverview) {
                this.moyklassLinksOverview = data.linksOverview;
                this.renderMoyklassLinksBody();
            }
            if (data.moyklass) {
                this.moyklassPreview = data.moyklass;
                this.renderMoyklassExportConfirm();
            } else if (this.moyklassExportOpen) {
                await this.openMoyklassExportConfirm();
            }
            const msg = data.message || 'Связка сохранена';
            this.setMoyklassModalStatus(msg, 'ok');
            this.setMoyklassStatus(msg, 'ok');
        } catch (err) {
            const msg = err.message || 'Не удалось сохранить связку';
            this.setMoyklassModalStatus(msg, 'error');
            this.setMoyklassStatus(msg, 'error');
            if (btnEl) btnEl.disabled = false;
        } finally {
            this.moyklassBusy = false;
            this.renderMoyklassExportConfirm();
        }
    },

    async exportAttendanceToMoyklass() {
        const ready = this.moyklassPreview && Number(this.moyklassPreview.ready) > 0
            ? Number(this.moyklassPreview.ready)
            : 0;
        const already = this.moyklassPreview && Number(this.moyklassPreview.already) > 0
            ? Number(this.moyklassPreview.already)
            : 0;
        if (ready <= 0) {
            if (already > 0) {
                this.setMoyklassStatus(`Все уже отмечены в МойКласс (${already})`, 'ok');
            } else {
                this.setMoyklassStatus('Некого отправлять — сверка не нашла готовых учеников', 'error');
            }
            return;
        }
        const { payments, missingPay } = this.collectMoyklassPayments();
        if (missingPay.length) {
            const msg = `Выберите оплату: ${missingPay.slice(0, 5).join(', ')}${missingPay.length > 5 ? '…' : ''}`;
            this.setMoyklassModalStatus(msg, 'error');
            this.setMoyklassStatus(msg, 'error');
            this.renderMoyklassExportConfirm();
            return;
        }
        this.closeMoyklassExportConfirm();
        this.moyklassBusy = true;
        this.setMoyklassStatus('Заносим в МойКласс…');
        try {
            const data = await this.postAttendanceAction({
                action: 'moyklass_export',
                date: this.attendanceDate || this.todayIsoLocal(),
                payments,
            });
            this.moyklassLastExport = data.moyklass || null;
            if (data.attendance) this.attendanceDay = data.attendance;
            this.renderAttendanceBody();
            this.renderMoyklassExportBody();
            const mk = data.moyklass || {};
            const ok = !!(mk.ok || mk.done || (mk.marked > 0));
            const msg = mk.message
                || (ok ? 'Отправка завершена' : 'Отправка с ошибками');
            this.setMoyklassStatus(msg, ok ? 'ok' : 'error');
            if (ok) {
                window.alert(msg);
            }
        } catch (err) {
            this.setMoyklassStatus(err.message || 'Ошибка заноса в МойКласс', 'error');
        } finally {
            this.moyklassBusy = false;
        }
    },

    async syncMoyklassSubscriptions() {
        this.moyklassBusy = true;
        this.setMoyklassStatus('Тянем остатки абонементов из МойКласс…');
        try {
            const data = await this.postAttendanceAction({ action: 'moyklass_sync_subs' });
            const msg = (data.subscriptions && data.subscriptions.message) || 'Абонементы обновлены';
            this.setMoyklassStatus(msg, 'ok');
        } catch (err) {
            this.setMoyklassStatus(err.message || 'Ошибка синхронизации абонементов', 'error');
        } finally {
            this.moyklassBusy = false;
        }
    },

    async syncMoyklassSubscriptionTypes() {
        this.moyklassBusy = true;
        this.setMoyklassStatus('Тянем виды абонементов из МойКласс…');
        try {
            const data = await this.postAttendanceAction({ action: 'moyklass_sync_sub_types' });
            if (Array.isArray(data.moyklassSubscriptionTypes)) {
                this.moyklassSubscriptionTypes = data.moyklassSubscriptionTypes;
            }
            this.moyklassSubscriptionTypesMeta = {
                source: 'api',
                savedAt: data.savedAt || '',
            };
            this.renderMoyklassTypesLabel();
            this.setMoyklassStatus(data.message || 'Виды абонементов обновлены', 'ok');
        } catch (err) {
            this.setMoyklassStatus(err.message || 'Ошибка синхронизации видов', 'error');
        } finally {
            this.moyklassBusy = false;
        }
    },

    async loadMoyklassLinksOverview() {
        this.moyklassLinksBusy = true;
        this.setMoyklassStatus('Тянем записанных у Касаткина (joins) — обычно до минуты…');
        const box = document.getElementById('pilot-att-mk-links-box');
        if (box) box.hidden = false;
        const stats = document.getElementById('pilot-att-mk-links-stats');
        if (stats) stats.textContent = 'Загрузка записей в группу…';
        try {
            const data = await this.postAttendanceAction({ action: 'moyklass_links' });
            this.moyklassLinksOverview = data.linksOverview || null;
            this.renderMoyklassLinksBody();
            this.setMoyklassStatus(data.message || 'Связки загружены', 'ok');
        } catch (err) {
            this.setMoyklassStatus(err.message || 'Не удалось загрузить клиентов MK', 'error');
            if (stats) stats.textContent = 'Ошибка загрузки — попробуйте ещё раз';
        } finally {
            this.moyklassLinksBusy = false;
        }
    },

    moyklassLinksPassFilter(text) {
        const q = String(this.moyklassLinksFilter || '').trim().toLowerCase();
        if (!q) return true;
        return String(text || '').toLowerCase().indexOf(q) >= 0;
    },

    filterMoyklassUsersByQuery(query) {
        const q = String(query || '').trim().toLowerCase().replace(/ё/g, 'е');
        const mkUsers = (this.moyklassLinksOverview && Array.isArray(this.moyklassLinksOverview.mkUsers))
            ? this.moyklassLinksOverview.mkUsers
            : [];
        if (!q) return mkUsers.slice(0, 12);
        const out = [];
        for (let i = 0; i < mkUsers.length; i++) {
            const u = mkUsers[i];
            const label = String((u && (u.fullName || u.name)) || '').toLowerCase().replace(/ё/g, 'е');
            if (label.indexOf(q) >= 0) {
                out.push(u);
                if (out.length >= 20) break;
            }
        }
        return out;
    },

    resolveMoyklassUserIdByTypedName(typed) {
        const q = String(typed || '').trim().toLowerCase().replace(/ё/g, 'е');
        if (!q) return 0;
        const hits = this.filterMoyklassUsersByQuery(q);
        const exact = hits.filter((u) => {
            const label = String((u && (u.fullName || u.name)) || '').toLowerCase().replace(/ё/g, 'е');
            return label === q;
        });
        if (exact.length === 1) return Number(exact[0].id) || 0;
        if (hits.length === 1) return Number(hits[0].id) || 0;
        return 0;
    },

    renderMoyklassUserSuggest(row, query) {
        if (!row) return;
        const box = row.querySelector('[data-mk-manual-suggest]');
        if (!box) return;
        const q = String(query || '').trim();
        if (!q) {
            box.hidden = true;
            box.innerHTML = '';
            return;
        }
        const hits = this.filterMoyklassUsersByQuery(q);
        if (!hits.length) {
            box.hidden = false;
            box.innerHTML = '<div class="pilot-att-mk-suggest-empty">Никого не найдено</div>';
            return;
        }
        box.hidden = false;
        box.innerHTML = hits.map((u) => {
            const id = Number(u.id) || 0;
            const label = u.fullName || u.name || ('#' + id);
            return `<button type="button" class="pilot-att-mk-suggest-item" data-mk-suggest-uid="${this.escAttr(String(id))}" data-mk-suggest-name="${this.escAttr(label)}">${this.esc(label)}</button>`;
        }).join('');
    },

    renderMoyklassLinksBody() {
        const box = document.getElementById('pilot-att-mk-links-box');
        const body = document.getElementById('pilot-att-mk-links-body');
        const stats = document.getElementById('pilot-att-mk-links-stats');
        if (!body) return;
        if (box) box.hidden = false;

        const ov = this.moyklassLinksOverview;
        if (!ov) {
            if (stats) stats.textContent = 'Нажмите «Клиенты и связки», чтобы подтянуть список';
            body.innerHTML = '<div class="pilot-att-row is-muted">Пока пусто</div>';
            return;
        }

        const st = ov.stats || {};
        if (stats) {
            const classes = Array.isArray(st.classIds) ? st.classIds.length : (Array.isArray(ov.classIds) ? ov.classIds.length : 0);
            stats.textContent = `На сайте: ${st.board || 0} · связок: ${st.linked || 0}`
                + ` · без связки: ${st.unlinked || 0}`
                + ` · записаны у Касаткина: ${st.mkUsers || 0}`
                + (classes ? ` · групп MK: ${classes}` : '');
        }

        const links = Array.isArray(ov.links) ? ov.links : [];
        const unlinked = Array.isArray(ov.unlinked) ? ov.unlinked : [];

        const rows = [];

        links.forEach((l) => {
            const board = l.boardName || '';
            const mk = l.fullName || l.mkName || ('#' + l.userId);
            if (!this.moyklassLinksPassFilter(board + ' ' + mk)) return;
            rows.push(`
                <div class="pilot-att-row is-auto" data-mk-manual-row="${this.escAttr(board)}">
                    <div class="pilot-att-row-main">
                        <strong>${this.esc(board)}</strong>
                        <span class="pilot-att-row-msg">→ в MK: <strong>${this.esc(mk)}</strong> · #${this.esc(String(l.userId || ''))}</span>
                    </div>
                    <div class="pilot-att-row-actions">
                        <button type="button" class="pilot-btn pilot-btn--tiny" data-mk-manual-unlink="${this.escAttr(board)}">Отвязать</button>
                    </div>
                </div>`);
        });

        unlinked.forEach((board) => {
            if (!this.moyklassLinksPassFilter(board)) return;
            rows.push(`
                <div class="pilot-att-row is-confirm" data-mk-manual-row="${this.escAttr(board)}">
                    <div class="pilot-att-row-main">
                        <strong>${this.esc(board)}</strong>
                        <span class="pilot-att-row-msg">Нет связки — введите ФИО клиента в МойКласс</span>
                        <div class="pilot-att-mk-search-wrap">
                            <input type="search" class="pilot-att-mk-user-search" data-mk-manual-search
                                placeholder="Начните вводить ФИО в МойКласс…" autocomplete="off">
                            <input type="hidden" data-mk-manual-uid value="">
                            <div class="pilot-att-mk-suggest" data-mk-manual-suggest hidden></div>
                        </div>
                    </div>
                    <div class="pilot-att-row-actions">
                        <button type="button" class="pilot-btn pilot-btn--primary pilot-att-link-btn" data-mk-manual-link="${this.escAttr(board)}">Связать</button>
                    </div>
                </div>`);
        });

        if (!rows.length) {
            body.innerHTML = '<div class="pilot-att-row is-muted">Никого по фильтру</div>';
            return;
        }
        body.innerHTML = rows.join('');
    },

    async manualLinkMoyklassUser(boardName, userId, btnEl) {
        const name = String(boardName || '').trim();
        const uid = Number(userId) || 0;
        if (!name || uid <= 0) return;
        if (this.moyklassLinksBusy) return;
        this.moyklassLinksBusy = true;
        if (btnEl) btnEl.disabled = true;
        this.setMoyklassStatus(`Связываем: ${name}…`);
        try {
            const data = await this.postAttendanceAction({
                action: 'moyklass_link_user',
                name,
                userId: uid,
            });
            if (data.linksOverview) this.moyklassLinksOverview = data.linksOverview;
            this.renderMoyklassLinksBody();
            this.setMoyklassStatus(data.message || 'Связка сохранена', 'ok');
        } catch (err) {
            this.setMoyklassStatus(err.message || 'Не удалось связать', 'error');
            if (btnEl) btnEl.disabled = false;
        } finally {
            this.moyklassLinksBusy = false;
        }
    },

    async manualUnlinkMoyklassUser(boardName, btnEl) {
        const name = String(boardName || '').trim();
        if (!name) return;
        if (this.moyklassLinksBusy) return;
        this.moyklassLinksBusy = true;
        if (btnEl) btnEl.disabled = true;
        this.setMoyklassStatus(`Снимаем связку: ${name}…`);
        try {
            const data = await this.postAttendanceAction({
                action: 'moyklass_unlink_user',
                name,
            });
            if (data.linksOverview) this.moyklassLinksOverview = data.linksOverview;
            this.renderMoyklassLinksBody();
            this.setMoyklassStatus(data.message || 'Связка снята', 'ok');
        } catch (err) {
            this.setMoyklassStatus(err.message || 'Не удалось отвязать', 'error');
            if (btnEl) btnEl.disabled = false;
        } finally {
            this.moyklassLinksBusy = false;
        }
    },

    async sellMoyklassSubscriptions(items) {
        if (!items || !items.length) return null;
        return this.postAttendanceAction({
            action: 'moyklass_sell_subs',
            date: this.attendanceDate || this.todayIsoLocal(),
            items,
        });
    },

    renderAttendanceFamiliesBlock() {
        const names = this.dayAttendanceNames();
        const families = this.attendanceFamilies || [];
        const open = !!this.attendanceFamiliesOpen;
        const countLabel = families.length
            ? `${families.length} связк${families.length === 1 ? 'а' : (families.length < 5 ? 'и' : 'ок')}`
            : 'нет связок';
        const familyHtml = families.length
            ? `<ul class="pilot-att-family-list">${families.map((g, idx) => `
                <li>
                    <span>${g.map((n) => this.esc(n)).join(' + ')}</span>
                    <button type="button" class="pilot-btn pilot-btn--tiny" data-att-family-unlink="${idx}">Удалить</button>
                </li>`).join('')}</ul>`
            : '<p class="pilot-plans-note">Пока нет связок. Отметьте братьев/сестёр ниже и нажмите «Связать».</p>';
        const pickHtml = names.length
            ? `<div class="pilot-att-family-pick">${names.map((n) => `
                <label class="pilot-att-family-pick-item">
                    <input type="checkbox" data-att-family-pick="${this.escAttr(n)}" ${this.attendanceFamilyPick[n] ? 'checked' : ''}>
                    <span>${this.esc(n)}</span>
                </label>`).join('')}</div>
                <button type="button" class="pilot-btn" id="pilot-att-family-link">Связать выбранных</button>`
            : '<p class="pilot-plans-note">Отметьте детей на планшете — появятся в списке для связки.</p>';
        return `
            <div class="pilot-att-group pilot-att-families${open ? ' is-open' : ''}">
                <button type="button" class="pilot-att-family-toggle" data-att-family-toggle aria-expanded="${open ? 'true' : 'false'}">
                    <span class="pilot-att-family-toggle-main">
                        <strong>Семейный АБ</strong>
                        <span class="pilot-att-family-toggle-meta">${this.esc(countLabel)}</span>
                    </span>
                    <span class="pilot-att-family-chevron" aria-hidden="true"></span>
                </button>
                <div class="pilot-att-family-panel" ${open ? '' : 'hidden'}>
                    <p class="pilot-plans-note">Отметка только пришедшему; счётчик общий. Связки сохраняются на сервере.</p>
                    ${familyHtml}
                    ${pickHtml}
                </div>
            </div>`;
    },

    renderAttendanceExportPreview() {
        const preview = document.getElementById('pilot-att-modal-preview');
        if (!preview || !this.attendanceExportOpen) return;

        if (this.attendancePreviewLoading) {
            preview.innerHTML = '<div class="pilot-att-row is-muted">Сверяем с ведомостью…</div>';
            return;
        }

        const results = (this.attendancePreview && this.attendancePreview.results) || [];
        if (!results.length) {
            preview.innerHTML = '<div class="pilot-att-row is-muted">Нет данных превью</div>';
            return;
        }

        const opts = this.attendancePaymentOptions();
        preview.innerHTML = results.map((row) => {
            const name = row.name || '';
            const status = row.status || '';
            const choice = this.attendanceMarkChoices[name] || { type: '' };
            let right = '';
            let rowClass = 'pilot-att-row';

            if (status === 'active_sub') {
                rowClass += ' is-auto';
                right = `<span class="pilot-att-mark-badge">→ ${this.esc(row.proposedMark || '')}</span>`;
            } else if (status === 'already_marked') {
                rowClass += ' is-done';
                right = `<span class="pilot-att-mark-badge">уже ${this.esc(row.currentMark || row.proposedMark || '')}</span>`;
            } else if (status === 'not_found') {
                rowClass += ' is-missing';
                right = '<span class="pilot-att-mark-badge">нет в таблице</span>';
            } else {
                rowClass += ' is-pay';
                const optionsHtml = opts.map((o) =>
                    `<option value="${this.escAttr(o.value)}" ${choice.type === o.value ? 'selected' : ''}>${this.esc(o.label)}</option>`
                ).join('');
                let custom = '';
                if (choice.type === '+') {
                    custom = `
                        <div class="pilot-att-custom">
                            <input type="number" min="1" step="1" placeholder="Сумма" data-att-custom="sum" data-att-name="${this.escAttr(name)}" value="${this.escAttr(choice.sum || '')}">
                            <input type="number" min="1" step="1" placeholder="Занятий" data-att-custom="sessions" data-att-name="${this.escAttr(name)}" value="${this.escAttr(choice.sessions || '')}">
                        </div>`;
                }
                right = `
                    <select class="pilot-att-pay-select" data-att-pay="${this.escAttr(name)}">${optionsHtml}</select>
                    ${custom}`;
            }

            return `
                <div class="${rowClass}">
                    <div class="pilot-att-row-main">
                        <strong>${this.esc(name)}</strong>
                        <span class="pilot-att-row-msg">${this.esc(row.message || '')}</span>
                    </div>
                    <div class="pilot-att-row-actions">${right}</div>
                </div>`;
        }).join('');
    },

    renderAttendanceBody() {
        const body = document.getElementById('pilot-att-body');
        const dateEl = document.getElementById('pilot-att-date');
        const exportBtn = document.getElementById('pilot-att-export');
        const modal = document.getElementById('pilot-att-modal');
        const att = this.attendanceDay || {
            date: this.attendanceDate || this.todayIsoLocal(),
            total: 0,
            groups: [],
            export: null,
            sheetsConfigured: false,
        };
        const groups = att.groups || [];
        if (dateEl && this.attendanceDate) dateEl.value = this.attendanceDate;
        if (exportBtn) exportBtn.disabled = !(att.total > 0);

        if (body) {
            const groupsHtml = groups.some((g) => g.count > 0)
                ? groups.map((g) => `
                    <div class="pilot-att-group">
                        <div class="pilot-att-group-head">
                            <strong>${this.esc(g.label)}</strong>
                            <span>${g.count} чел.</span>
                        </div>
                        <ul class="pilot-att-list">
                            ${(g.athletes || []).map((a) => `<li>${this.esc(a.name)}</li>`).join('') || '<li class="is-muted">Никого</li>'}
                        </ul>
                    </div>`).join('')
                : '<p class="pilot-history-empty">За этот день пока никто не отметился.</p>';
            body.innerHTML = `
                <h3 class="pilot-att-title">Посещаемость · ${this.esc(this.formatPlanDate(att.date || this.attendanceDate))} · ${att.total || 0}</h3>
                ${groupsHtml}
                ${this.renderAttendanceFamiliesBlock()}
                ${this.renderAttendanceSubsSyncBlock()}
                ${att.export ? `<p class="pilot-plans-note" style="margin-top:12px">Последний занос: ${this.esc(att.export.message || '')}</p>` : ''}
                ${!att.sheetsConfigured ? '<p class="pilot-plans-note">Webhook Google ещё не настроен. Скопируйте <code>api/board_sheets.example.php</code> → <code>board_sheets.php</code>, вставьте URL Apps Script из <code>board_sheets_appscript.gs.example</code>. Освободите место на Google Диске перед деплоем.</p>' : ''}`;
        }

        if (modal) {
            modal.hidden = !this.attendanceExportOpen;
            if (this.attendanceExportOpen) {
                const summary = document.getElementById('pilot-att-modal-summary');
                const total = att.total || 0;
                if (summary) {
                    summary.textContent = this.attendancePreviewLoading || this.attendanceExportBusy
                        ? `${this.formatPlanDate(this.attendanceDate)} · сверяем ${total} чел. с ведомостью…`
                        : `${this.formatPlanDate(this.attendanceDate)} · ${total} чел. Проверьте отметки и нажмите «Занести».`;
                }
                this.renderAttendanceExportPreview();
                if (this.attendanceExportBusy || this.attendancePreviewLoading) {
                    this.setAttendanceExportBusy(
                        true,
                        this.attendancePreviewLoading
                            ? 'Сверяем с Google…'
                            : 'Записываем в Google…'
                    );
                }
            }
        }
    },

    async updateAttendanceView() {
        const title = document.getElementById('pilot-training-title');
        if (title) title.textContent = 'Посещаемость';
        const upd = document.getElementById('pilot-training-updated');
        if (upd) upd.textContent = 'Отметки с планшета · занос в Google';

        if (!this.attendanceDate) this.attendanceDate = this.todayIsoLocal();
        const dateEl = document.getElementById('pilot-att-date');
        if (dateEl) dateEl.value = this.attendanceDate;

        try {
            this.setAttendanceStatus('Загрузка…');
            await this.loadAttendanceDay(this.attendanceDate);
            this.renderAttendanceBody();
            this.setAttendanceStatus('');
        } catch (err) {
            this.renderAttendanceBody();
            this.setAttendanceStatus(err.message || 'Ошибка загрузки', 'error');
        }
    },

    collectAttendanceExportMarks() {
        const results = (this.attendancePreview && this.attendancePreview.results) || [];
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
            const choice = this.attendanceMarkChoices[name];
            const mark = this.markValueFromPaymentChoice(choice);
            if (!mark) {
                missingPay.push(name);
                return;
            }
            marks.push({ name, mark });
        });

        return { marks, missingPay, notFound };
    },

    async exportAttendanceDay() {
        if (this.attendanceExportBusy) return;
        const packed = this.collectAttendanceExportMarks();
        if (packed.missingPay.length) {
            this.setAttendanceStatus(
                'Укажите оплату: ' + packed.missingPay.slice(0, 5).join(', ')
                    + (packed.missingPay.length > 5 ? '…' : ''),
                'error'
            );
            return;
        }
        if (!packed.marks.length) {
            this.setAttendanceStatus(
                packed.notFound.length
                    ? 'Некого заносить: дети не найдены в ведомости'
                    : 'Некого заносить (все уже отмечены или список пуст)',
                'error'
            );
            return;
        }
        const n = packed.marks.length;
        try {
            this.setAttendanceExportBusy(true, `Записываем в Google… ${n} чел.`);
            this.setAttendanceStatus('Заносим посещаемость…');
            const resp = await fetch(this.attendanceApiUrl(), {
                method: 'POST',
                credentials: 'same-origin',
                headers: this.authHeaders({ 'Content-Type': 'application/json' }),
                body: JSON.stringify({
                    coach: this.coachSlug,
                    action: 'export',
                    date: this.attendanceDate || this.todayIsoLocal(),
                    marks: packed.marks,
                }),
            });
            const data = await resp.json().catch(() => ({}));
            if (!resp.ok) throw new Error(data.error || 'Не удалось занести');
            if (data.attendance) this.attendanceDay = data.attendance;
            if (Array.isArray(data.families)) this.attendanceFamilies = data.families;
            this.attendanceExportOpen = false;
            this.attendancePreview = null;
            this.setAttendanceExportBusy(false);
            this.renderAttendanceBody();
            let msg = data.export?.message || 'Готово';
            if (packed.notFound.length) {
                msg += '. Не найдены в таблице: ' + packed.notFound.join(', ');
            }
            const ok = data.export?.sheetsOk !== false;
            this.setAttendanceStatus(msg, ok ? 'ok' : 'error');
        } catch (err) {
            this.setAttendanceExportBusy(false);
            this.setAttendanceStatus(err.message || 'Ошибка заноса', 'error');
        }
    },

    updateCoachView() {
        const title = document.getElementById('pilot-training-title');
        if (title) title.textContent = 'Тренер';

        const upd = document.getElementById('pilot-training-updated');
        if (upd) upd.textContent = this.updatedAt ? 'Обновлено: ' + this.updatedAt : '';

        const nameEl = document.getElementById('pilot-coach-name');
        if (nameEl) {
            nameEl.textContent = this.coachProfile && this.coachProfile.name
                ? this.coachProfile.name
                : 'Загрузка…';
        }

        document.querySelectorAll('#pilot-coach-rank-league-tabs .pilot-rank-league-tab').forEach((btn) => {
            const val = btn.getAttribute('data-league');
            const active = val === 'auto'
                ? this.coachRankLeague === 'auto'
                : parseInt(val, 10) === this.coachRankLeague;
            btn.classList.toggle('is-active', active);
        });

        const hint = document.getElementById('pilot-coach-rank-hint');
        if (hint) {
            if (this.coachRankLeague === 'auto') {
                hint.textContent = 'Отметки нормативов тренера по текущей лиге. Снятие всех галочек серебра/золота — откат на уровень ниже.';
            } else {
                const lg = this.leagueMeta(this.coachRankLeague);
                hint.textContent = `Нормативы «${lg.label}» для тренера.`;
            }
        }

        this.renderCoachResultsGrid();
        this.renderCoachRankRows();
    },

    renderCoachResultsGrid() {
        const grid = document.getElementById('pilot-coach-results-grid');
        if (!grid) return;
        const coach = this.coachProfile;
        if (!coach) {
            grid.innerHTML = '<p class="note">Профиль тренера загружается…</p>';
            return;
        }

        let html = '';
        this.getExerciseList().forEach((ex) => {
            const val = Number(coach[ex.key]) || 0;
            const step = ex.key === 'hang' || ex.key === 'jump' ? 'any' : '1';
            html += `<label class="pilot-coach-result-field">
                <span>${this.esc(ex.label)}</span>
                <input type="number" inputmode="decimal" class="pilot-coach-result-input"
                    min="0" step="${step}" data-exercise="${ex.key}"
                    value="${val > 0 ? val : ''}" data-saved="${val}"
                    aria-label="${this.escAttr(coach.name + ' ' + ex.label)}">
            </label>`;
        });
        grid.innerHTML = html;
    },

    getCoachActiveLeague() {
        const coach = this.coachProfile;
        if (!coach) return 3;
        return this.getAthleteActiveLeague(coach.name);
    },

    renderCoachRankRows() {
        const namesTbody = document.getElementById('pilot-coach-ranks-names-tbody');
        const dataTbody = document.getElementById('pilot-coach-ranks-data-tbody');
        const namesThead = document.getElementById('pilot-coach-ranks-names-thead');
        const dataThead = document.getElementById('pilot-coach-ranks-data-thead');
        const coach = this.coachProfile;
        if (!namesTbody || !dataTbody || !namesThead || !dataThead) return;

        if (!coach) {
            namesTbody.innerHTML = '<tr><td class="pilot-rank-empty">Нет данных тренера</td></tr>';
            dataTbody.innerHTML = '<tr><td colspan="24" class="pilot-rank-empty"></td></tr>';
            return;
        }

        const isAuto = this.coachRankLeague === 'auto';
        const league = isAuto ? this.getCoachActiveLeague() : this.coachRankLeague;
        const columns = this.getLeagueColumnsMeta(league);
        const rank = this.getAthleteClubRank(coach.name);
        const meta = this.leagueMeta(league);
        const done = this.countLeagueDone(coach.name, league, 'coach');
        const nextOpen = Math.min(done, 19);

        namesThead.innerHTML = `<tr class="pilot-ranks-head-names"><th class="col-name">ФИО</th></tr>`;

        let dataHead = `<tr class="pilot-ranks-head-names">`;
        if (isAuto) {
            dataHead += `<th class="col-rank-league-h">Лига</th>`;
        }
        dataHead += `<th class="col-rank-title-h">Звание</th>
            <th class="col-rank-progress-h">Счёт</th>`;
        if (isAuto) {
            dataHead += `<th colspan="20" class="col-rank-ex-group">Нормативы (текущая лига)</th>`;
        } else {
            columns.forEach((col) => {
                const shortEx = this.shortExerciseLabel(col.exercise);
                const title = col.rankName + ' — ' + (col.description || col.exercise);
                dataHead += `<th class="col-rank-ex" title="${this.escAttr(title)}">${this.esc(shortEx)}</th>`;
            });
        }
        dataHead += `<th class="col-rank-rankname-h">Следующий</th></tr>`;
        dataThead.innerHTML = dataHead;

        const rowClass = `pilot-rank-row row-coach-benchmark${done >= 20 ? ' pilot-rank-row--complete' : ''}`;

        namesTbody.innerHTML = `<tr data-coach="1" data-league="${league}" class="${rowClass}">
            <td class="col-name"><strong>${this.esc(coach.name)}</strong></td>
        </tr>`;

        let row = `<tr data-coach="1" data-league="${league}" class="${rowClass}">`;
        if (isAuto) {
            row += `<td class="col-rank-league">${this.esc(meta.label)}</td>`;
        }
        row += `<td class="col-rank-title">${rank && rank.rankName ? this.esc(rank.rankName) : '—'}</td>`;
        row += `<td class="col-rank-progress">${done}/20</td>`;

        columns.forEach((col) => {
            const isDone = this.isRankMarkDone(coach.name, league, col.slot, 'coach');
            const isNext = !isDone && col.slot === nextOpen;
            const tip = `${col.rankName}: ${col.description || col.exercise}`;
            const shortEx = this.shortExerciseLabel(col.exercise);
            row += `<td class="col-rank-check-cell${isDone ? ' is-done' : ''}${isNext ? ' is-next' : ''}">`;
            row += `<label class="pilot-rank-check-label" title="${this.escAttr(tip)}">`;
            if (isAuto) {
                row += `<span class="pilot-rank-cell-ex">${this.esc(shortEx)}</span>`;
            }
            row += `<input type="checkbox" class="pilot-rank-check pilot-coach-rank-check"`;
            row += ` data-league="${league}" data-slot="${col.slot}"`;
            row += isDone ? ' checked' : '';
            row += ` aria-label="${this.escAttr(coach.name + ' — ' + col.exercise)}">`;
            row += `<span class="pilot-rank-check-ui" aria-hidden="true"></span>`;
            row += `</label></td>`;
        });

        const nextCol = columns[nextOpen] || columns[0];
        const normLabel = nextCol
            ? (done >= 20 ? 'Лига пройдена' : nextCol.exercise)
            : '';
        row += `<td class="col-rank-norm" title="${this.escAttr(normLabel)}">${this.esc(
            this.shortExerciseLabel(normLabel, 28)
        )}</td>`;
        row += '</tr>';
        dataTbody.innerHTML = row;

        requestAnimationFrame(() => {
            this.syncRankSplitRowHeights('pilot-coach-ranks-names-tbody', 'pilot-coach-ranks-data-tbody', {
                namesHeadId: 'pilot-coach-ranks-names-thead',
                dataHeadId: 'pilot-coach-ranks-data-thead',
            });
        });
    },

    async flushCoachResultInput(input) {
        if (!input || !this.coachProfile) return;
        const exercise = input.getAttribute('data-exercise');
        const raw = String(input.value).trim().replace(',', '.');
        if (raw === '') {
            const saved = parseFloat(input.dataset.saved);
            input.value = !Number.isNaN(saved) && saved > 0 ? String(saved) : '';
            return;
        }
        const num = parseFloat(raw);
        if (Number.isNaN(num) || num < 0) {
            this.setStatus('Некорректное значение', 'error');
            return;
        }
        const saved = parseFloat(input.dataset.saved) || 0;
        if (num === saved) return;

        input.disabled = true;
        this.setStatus('Сохранение…', 'saving');
        try {
            const resp = await fetch('/api/coach/update_coach_result.php', {
                method: 'POST',
                credentials: 'same-origin',
                headers: this.authHeaders({ 'Content-Type': 'application/json' }),
                body: JSON.stringify(this.apiCoachBody({ exercise, value: num }))
            });
            const data = await resp.json();
            if (!resp.ok) {
                if (resp.status === 401) {
                    this.authenticated = false;
                    throw new Error('Сессия истекла — войдите снова');
                }
                throw new Error(data.error || 'Ошибка');
            }

            if (data.coachBenchmark) {
                this.applyCoachProfileFromApi(data.coachBenchmark);
            } else if (this.coachProfile) {
                this.coachProfile[exercise] = num;
            }
            input.dataset.saved = String(num);
            input.value = num > 0 ? String(num) : '';
            // Профиль тренера ≠ рейтинг группы: не переписываем «Обновлено» группы
            this.setStatus('Сохранено в профиле тренера ✓', 'ok');
        } catch (err) {
            this.setStatus(err.message || 'Ошибка', 'error');
        } finally {
            input.disabled = false;
        }
    },

    async toggleCoachRankMark(league, slot, checked, inputEl) {
        if (!this.coachProfile) return;
        const idx = this.rankMarkIndex(league, slot);
        const next = checked ? 1 : 0;
        const leagueBefore = this.getCoachActiveLeague();

        if (inputEl) inputEl.disabled = true;
        this.setStatus('Сохранение…', 'saving');

        try {
            const resp = await fetch('/api/coach/update_coach_rank_mark.php', {
                method: 'POST',
                credentials: 'same-origin',
                headers: this.authHeaders({ 'Content-Type': 'application/json' }),
                body: JSON.stringify(this.apiCoachBody({ markIndex: idx, value: next }))
            });
            const data = await resp.json();
            if (!resp.ok) {
                if (resp.status === 401) {
                    this.authenticated = false;
                    throw new Error('Сессия истекла — войдите снова');
                }
                throw new Error(data.error || 'Ошибка');
            }

            if (data.coachBenchmark) {
                this.applyCoachProfileFromApi(data.coachBenchmark);
            } else if (data.rankMarks != null && this.coachProfile) {
                const marks = LegionCore.normalizeRankMarksValue(data.rankMarks);
                if (marks) {
                    this.coachProfile.rankMarks = marks;
                    const norm = LegionCore.normalizePersonName(this.coachProfile.name);
                    this.rankData[`${this.coachSlug}:${norm}`] = marks;
                    this.rankData[norm] = marks;
                    LegionCore.state.rankData = { ...this.rankData };
                }
            }

            const leagueAfter = this.getCoachActiveLeague();
            if (leagueBefore !== leagueAfter) {
                this.setStatus(`Лига тренера: «${this.leagueMeta(leagueAfter).label}»`, 'ok');
            } else {
                this.setStatus('Сохранено в профиле тренера ✓', 'ok');
            }
            this.renderCoachRankRows();
        } catch (err) {
            if (inputEl) inputEl.checked = !checked;
            this.setStatus(err.message || 'Ошибка', 'error');
        } finally {
            if (inputEl) inputEl.disabled = false;
        }
    },

    updateResultsView() {
        const ex = this.currentExercise;
        const exLabel = (this.getExerciseList().find((e) => e.key === ex) || {}).label || ex;
        const title = document.getElementById('pilot-training-title');
        if (title) title.textContent = exLabel;

        const upd = document.getElementById('pilot-training-updated');
        if (upd) upd.textContent = this.updatedAt ? 'Обновлено: ' + this.updatedAt : '';

        document.querySelectorAll('.pilot-exercise-tab').forEach((btn) => {
            btn.classList.toggle('is-active', btn.getAttribute('data-exercise') === ex);
        });

        const thead = document.getElementById('pilot-training-thead');
        if (thead) {
            thead.innerHTML = `<tr>
                <th class="col-name">Спортсмен</th>
            </tr>`;
        }

        const table = document.querySelector('.pilot-training-table');
        if (table) {
            table.classList.remove('pilot-ranks-table');
            table.classList.add('pilot-results-compact');
        }

        this.renderResultRows(ex);
    },

    syncRankSplitRowHeights(namesBodyId, dataBodyId, options) {
        const opts = options || {};
        const pairs = [];

        if (opts.namesHeadId && opts.dataHeadId) {
            const nameHeadRow = document.querySelector(`#${opts.namesHeadId} tr`);
            const dataHeadRow = document.querySelector(`#${opts.dataHeadId} tr`);
            if (nameHeadRow && dataHeadRow) {
                pairs.push([nameHeadRow, dataHeadRow]);
            }
        }

        const nameRows = document.querySelectorAll(`#${namesBodyId} tr`);
        const dataRows = document.querySelectorAll(`#${dataBodyId} tr`);
        const count = Math.min(nameRows.length, dataRows.length);
        for (let i = 0; i < count; i++) {
            pairs.push([nameRows[i], dataRows[i]]);
        }

        pairs.forEach(([left, right]) => {
            left.style.height = '';
            right.style.height = '';
        });
        pairs.forEach(([left, right]) => {
            const h = Math.max(left.offsetHeight, right.offsetHeight);
            left.style.height = `${h}px`;
            right.style.height = `${h}px`;
        });
    },

    updateRanksView() {
        const title = document.getElementById('pilot-training-title');
        if (title) title.textContent = 'Ранги';

        const upd = document.getElementById('pilot-training-updated');
        if (upd) upd.textContent = this.updatedAt ? 'Обновлено: ' + this.updatedAt : '';

        const hint = document.getElementById('pilot-rank-hint');
        if (hint) {
            if (this.rankViewLeague === 'auto') {
                hint.textContent = 'Общая таблица достижений: у каждого свои 20 нормативов текущей лиги. Если снять все галочки серебра — спортсмен вернётся в бронзу; все галочки золота — в серебро.';
            } else {
                const lg = this.leagueMeta(this.rankViewLeague);
                hint.textContent = `Только спортсмены в «${lg.label}». Сдали все 20 — появятся во вкладке следующей лиги. Сняли все галочки — вернутся на уровень ниже.`;
            }
        }

        document.querySelectorAll('.pilot-rank-league-tab').forEach((btn) => {
            const val = btn.getAttribute('data-league');
            const active = val === 'auto'
                ? this.rankViewLeague === 'auto'
                : parseInt(val, 10) === this.rankViewLeague;
            btn.classList.toggle('is-active', active);
        });

        const isAuto = this.rankViewLeague === 'auto';
        const showLeagueCol = isAuto;
        const headerLeague = isAuto ? 3 : this.rankViewLeague;
        const columns = this.getLeagueColumnsMeta(headerLeague);

        const namesThead = document.getElementById('pilot-ranks-names-thead');
        const dataThead = document.getElementById('pilot-ranks-data-thead');
        if (namesThead) {
            namesThead.innerHTML = `<tr class="pilot-ranks-head-names"><th class="col-name">ФИО</th></tr>`;
        }
        if (dataThead) {
            let dataHead = `<tr class="pilot-ranks-head-names">`;
            if (showLeagueCol) {
                dataHead += `<th class="col-rank-league-h">Лига</th>`;
            }
            dataHead += `<th class="col-rank-title-h">Звание</th>
                <th class="col-rank-progress-h">Счёт</th>`;
            if (isAuto) {
                dataHead += `<th colspan="20" class="col-rank-ex-group">Нормативы (текущая лига)</th>`;
            } else {
                columns.forEach((col) => {
                    const shortEx = this.shortExerciseLabel(col.exercise);
                    const title = col.rankName + ' — ' + (col.description || col.exercise);
                    dataHead += `<th class="col-rank-ex" title="${this.escAttr(title)}">${this.esc(shortEx)}</th>`;
                });
            }
            dataHead += `<th class="col-rank-rankname-h">Следующий</th></tr>`;
            dataThead.innerHTML = dataHead;
        }

        this.renderRankRows();
        this.renderRankMobileList();
    },

    renderRankMobileList() {
        const root = document.getElementById('pilot-ranks-mobile');
        if (!root) return;

        const list = this.athletesForRankView();
        if (!list.length) {
            const q = typeof LegionCore !== 'undefined' ? LegionCore.state.searchQuery : '';
            const msg = q ? 'Никого не найдено по запросу.' : this.emptyRankMessage();
            root.innerHTML = `<p class="pilot-rank-empty">${this.esc(msg)}</p>`;
            return;
        }

        const isAuto = this.rankViewLeague === 'auto';
        let html = '';
        list.forEach((a) => {
            const league = this.getLeagueForAthleteRow(a.name);
            const columns = this.getLeagueColumnsMeta(league);
            const rank = this.getAthleteClubRank(a.name);
            const meta = this.leagueMeta(league);
            const done = this.countLeagueDone(a.name, league, 'athlete');
            const expanded = this.expandedRankName === a.name;
            const left = Math.max(0, 20 - done);
            const title = rank && rank.rankName ? rank.rankName : '—';
            const rowClass = `pilot-rank-mobile-card${done >= 20 ? ' is-complete' : ''}${expanded ? ' is-expanded' : ''}`;

            html += `<article class="${rowClass}" data-athlete="${this.escAttr(a.name)}">`;
            html += `<button type="button" class="pilot-rank-mobile-toggle" data-name="${this.escAttr(a.name)}"
                aria-expanded="${expanded ? 'true' : 'false'}">
                <span class="pilot-rank-mobile-main">
                    <span class="pilot-rank-mobile-name">${this.esc(a.name)}</span>
                    <span class="pilot-rank-mobile-meta">`;
            if (isAuto) {
                html += `<span class="pilot-rank-mobile-league">${this.esc(meta.label)}</span>`;
            }
            html += `<span class="pilot-rank-mobile-title">${this.esc(title)}</span>
                        <span class="pilot-rank-mobile-progress">${done}/20</span>
                        <span class="pilot-rank-mobile-left">${left > 0 ? 'осталось ' + left : 'лига сдана'}</span>
                    </span>
                </span>
                <span class="pilot-rank-mobile-chevron" aria-hidden="true"></span>
            </button>`;

            if (expanded) {
                html += '<ul class="pilot-rank-mobile-list">';
                columns.forEach((col) => {
                    const isDone = this.isRankMarkDone(a.name, league, col.slot, 'athlete');
                    const tip = col.description || col.exercise;
                    html += `<li class="pilot-rank-mobile-item${isDone ? ' is-done' : ''}">
                        <label class="pilot-rank-mobile-label">
                            <input type="checkbox" class="pilot-rank-check"
                                data-name="${this.escAttr(a.name)}"
                                data-athlete-id="${a.id ? this.escAttr(String(a.id)) : ''}"
                                data-league="${league}" data-slot="${col.slot}"
                                ${isDone ? ' checked' : ''}
                                aria-label="${this.escAttr(a.name + ' — ' + col.exercise)}">
                            <span class="pilot-rank-check-ui" aria-hidden="true"></span>
                            <span class="pilot-rank-mobile-item-text">
                                <span class="pilot-rank-mobile-item-ex">${this.esc(col.exercise)}</span>
                                ${tip && tip !== col.exercise
                                    ? `<span class="pilot-rank-mobile-item-desc">${this.esc(tip)}</span>`
                                    : ''}
                            </span>
                        </label>
                    </li>`;
                });
                html += '</ul>';
            }
            html += '</article>';
        });
        root.innerHTML = html;
    },

    getHistoryForAthlete(name) {
        const athlete = this.findAthleteByName(name);
        const athleteId = athlete && athlete.id ? Number(athlete.id) : 0;
        const norm = typeof LegionCore !== 'undefined'
            ? LegionCore.normalizePersonName(name)
            : name;
        return this.history
            .filter((e) => {
                if (athleteId > 0 && e.athleteId && Number(e.athleteId) === athleteId) {
                    return true;
                }
                if (e.coachSlug && e.coachSlug !== this.coachSlug) {
                    return false;
                }
                const en = typeof LegionCore !== 'undefined'
                    ? LegionCore.normalizePersonName(e.name)
                    : e.name;
                return en === norm;
            })
            .slice()
            .reverse();
    },

    formatHistoryEntry(entry) {
        if (typeof LegionCore !== 'undefined' && LegionCore.formatHistoryChangeText) {
            const exLabel = LegionConfig.EXERCISES.find((x) => x.key === entry.exercise);
            const label = exLabel ? exLabel.label : entry.exercise;
            const clone = { ...entry };
            if (!clone.exercise) return LegionCore.formatHistoryChangeText(clone);
            return `<span class="pilot-history-ex">${this.esc(label)}</span> · ${LegionCore.formatHistoryChangeText(clone)}`;
        }
        return `${entry.date}: ${entry.oldVal} → ${entry.newVal}`;
    },

    updateHistoryView() {
        const title = document.getElementById('pilot-training-title');
        if (title) title.textContent = 'История изменений';

        const addRow = document.getElementById('pilot-add-row');
        if (addRow) addRow.hidden = true;

        const upd = document.getElementById('pilot-training-updated');
        if (upd) upd.textContent = this.updatedAt ? 'Обновлено: ' + this.updatedAt : '';

        if (!this.historyAthlete && this.athletes.length) {
            this.historyAthlete = this.athletes[0].name;
        }

        const select = document.getElementById('pilot-history-athlete');
        if (select) {
            select.innerHTML = this.athletes.map((a) =>
                `<option value="${this.escAttr(a.name)}"${a.name === this.historyAthlete ? ' selected' : ''}>${this.esc(a.name)}</option>`
            ).join('');
        }

        const thead = document.getElementById('pilot-training-thead');
        if (thead) {
            thead.innerHTML = `<tr>
                <th>Дата</th>
                <th>Изменение</th>
                <th></th>
            </tr>`;
        }

        const table = document.querySelector('.pilot-training-table');
        if (table) table.classList.remove('pilot-ranks-table');

        const tbody = document.getElementById('pilot-training-tbody');
        if (!tbody) return;

        const entries = this.historyAthlete ? this.getHistoryForAthlete(this.historyAthlete) : [];
        if (!entries.length) {
            tbody.innerHTML = `<tr><td colspan="3" class="pilot-history-empty">Нет записей${
                this.historyAthlete ? ' у ' + this.esc(this.historyAthlete) : ''
            }. Изменения появятся после сохранения результатов.</td></tr>`;
            return;
        }

        let html = '';
        entries.forEach((entry) => {
            html += `<tr data-history-id="${this.escAttr(entry.id || '')}">
                <td class="col-history-date">${this.esc(entry.date || '')}</td>
                <td class="col-history-text">${this.formatHistoryEntry(entry)}</td>
                <td class="col-history-actions">`;
            if (entry.id) {
                html += `<button type="button" class="pilot-btn pilot-btn--danger pilot-history-delete" data-id="${this.escAttr(entry.id)}" title="Удалить запись">✕</button>`;
            }
            html += `</td></tr>`;
        });
        tbody.innerHTML = html;
    },

    async deleteHistoryEntry(id) {
        if (!id) return;
        if (!confirm('Удалить эту запись из истории? Текущий результат спортсмена не изменится.')) return;

        this.setStatus('Удаление…', 'saving');
        try {
            const resp = await fetch('/api/coach/delete_history.php', {
                method: 'POST',
                credentials: 'same-origin',
                headers: this.authHeaders({ 'Content-Type': 'application/json' }),
                body: JSON.stringify(this.apiCoachBody({ id }))
            });
            const data = await resp.json();
            if (!resp.ok) throw new Error(data.error || 'Ошибка');

            this.applyMetaFromApi(data);
            if (data.updatedAt) {
                this.updatedAt = data.updatedAt;
            }
            this.updateHistoryView();
            this.setStatus('Запись удалена', 'ok');
        } catch (err) {
            this.setStatus(err.message || 'Ошибка', 'error');
        }
    },

    renderResultRows(ex) {
        const tbody = document.getElementById('pilot-training-tbody');
        if (!tbody) return;

        const exLabel = (this.getExerciseList().find((e) => e.key === ex) || {}).label || ex;
        const step = ex === 'hang' || ex === 'jump' ? 'any' : '1';
        const athletes = this.filterAthletes(this.athletes);
        let html = '';

        if (!athletes.length) {
            const q = typeof LegionCore !== 'undefined' ? LegionCore.state.searchQuery : '';
            tbody.innerHTML = `<tr><td class="pilot-rank-empty">${
                q ? 'Никого не найдено. Попробуйте другое имя.' : 'В группе пока нет спортсменов.'
            }</td></tr>`;
            return;
        }

        athletes.forEach((a, idx) => {
            const was = this.baseline[a.name] ? (this.baseline[a.name][ex] || 0) : 0;
            const now = Number(a[ex]) || 0;
            const displayVal = now > 0 ? now : '';
            const expanded = this.expandedResultName === a.name;

            html += `<tr data-athlete="${this.escAttr(a.name)}" data-athlete-id="${a.id ? this.escAttr(String(a.id)) : ''}" class="pilot-result-row${expanded ? ' is-expanded' : ''}">
                <td class="pilot-result-cell">
                    <div class="pilot-result-main">
                        <button type="button" class="pilot-result-toggle" data-name="${this.escAttr(a.name)}"
                            aria-expanded="${expanded ? 'true' : 'false'}" title="Действия">
                            <span class="pilot-result-name">${this.esc(a.name)}</span>
                            <span class="pilot-result-was">было ${was || '—'}</span>
                        </button>
                        <input type="number" inputmode="decimal" enterkeyhint="next"
                            class="pilot-result-input" min="0" step="${step}"
                            value="${displayVal}" data-idx="${idx}" data-name="${this.escAttr(a.name)}"
                            data-athlete-id="${a.id ? this.escAttr(String(a.id)) : ''}"
                            data-exercise="${ex}" data-saved="${now}"
                            aria-label="${this.escAttr(a.name)} ${this.escAttr(exLabel)}">
                    </div>
                    <div class="pilot-result-actions">
                        <button type="button" class="pilot-btn pilot-history-btn" data-name="${this.escAttr(a.name)}" title="История">История</button>
                        <button type="button" class="pilot-btn pilot-rename-btn" data-rename="${this.escAttr(a.name)}" data-athlete-id="${a.id ? this.escAttr(String(a.id)) : ''}" title="Изменить ФИО">ФИО</button>
                        <button type="button" class="pilot-btn pilot-btn--danger pilot-archive-btn" data-archive="${this.escAttr(a.name)}" data-athlete-id="${a.id ? this.escAttr(String(a.id)) : ''}">В архив</button>
                    </div>
                </td>
            </tr>`;
        });

        tbody.innerHTML = html;
    },

    renderRankRows() {
        const namesTbody = document.getElementById('pilot-ranks-names-tbody');
        const dataTbody = document.getElementById('pilot-ranks-data-tbody');
        if (!namesTbody || !dataTbody) return;

        const isAuto = this.rankViewLeague === 'auto';
        const list = this.athletesForRankView();
        const colSpan = (isAuto ? 4 : 3) + 20 + 1;

        if (!list.length) {
            const q = typeof LegionCore !== 'undefined' ? LegionCore.state.searchQuery : '';
            const msg = q ? 'Никого не найдено по запросу.' : this.emptyRankMessage();
            namesTbody.innerHTML = `<tr><td class="pilot-rank-empty">${this.esc(msg)}</td></tr>`;
            dataTbody.innerHTML = `<tr><td colspan="${colSpan - 1}" class="pilot-rank-empty"></td></tr>`;
            return;
        }

        let namesHtml = '';
        let dataHtml = '';
        list.forEach((a) => {
            const league = this.getLeagueForAthleteRow(a.name);
            const columns = this.getLeagueColumnsMeta(league);
            const rank = this.getAthleteClubRank(a.name);
            const meta = this.leagueMeta(league);
            const done = this.countLeagueDone(a.name, league, 'athlete');
            const nextOpen = Math.min(done, 19);
            const rowClass = `pilot-rank-row${done >= 20 ? ' pilot-rank-row--complete' : ''}`;
            const attr = `data-athlete="${this.escAttr(a.name)}" data-athlete-id="${a.id ? this.escAttr(String(a.id)) : ''}" data-league="${league}"`;

            namesHtml += `<tr ${attr} class="${rowClass}">`;
            namesHtml += `<td class="col-name" title="${this.escAttr(a.name)}">${this.esc(a.name)}</td>`;
            namesHtml += `</tr>`;

            dataHtml += `<tr ${attr} class="${rowClass}">`;
            if (isAuto) {
                dataHtml += `<td class="col-rank-league">${this.esc(meta.label)}</td>`;
            }
            dataHtml += `<td class="col-rank-title">${rank && rank.rankName ? this.esc(rank.rankName) : '—'}</td>`;
            dataHtml += `<td class="col-rank-progress">${done}/20</td>`;

            columns.forEach((col) => {
                const isDone = this.isRankMarkDone(a.name, league, col.slot, 'athlete');
                const isNext = !isDone && col.slot === nextOpen;
                const tip = `${col.rankName}: ${col.description || col.exercise}`;
                const shortEx = this.shortExerciseLabel(col.exercise);
                dataHtml += `<td class="col-rank-check-cell${isDone ? ' is-done' : ''}${isNext ? ' is-next' : ''}">`;
                dataHtml += `<label class="pilot-rank-check-label" title="${this.escAttr(tip)}">`;
                if (isAuto) {
                    dataHtml += `<span class="pilot-rank-cell-ex">${this.esc(shortEx)}</span>`;
                }
                dataHtml += `<input type="checkbox" class="pilot-rank-check"`;
                dataHtml += ` data-name="${this.escAttr(a.name)}" data-athlete-id="${a.id ? this.escAttr(String(a.id)) : ''}" data-league="${league}" data-slot="${col.slot}"`;
                dataHtml += isDone ? ' checked' : '';
                dataHtml += ` aria-label="${this.escAttr(a.name + ' — ' + col.exercise)}">`;
                dataHtml += `<span class="pilot-rank-check-ui" aria-hidden="true"></span>`;
                dataHtml += `</label></td>`;
            });

            const nextCol = columns[nextOpen] || columns[0];
            const normLabel = nextCol
                ? (done >= 20 ? 'Лига пройдена' : nextCol.exercise)
                : '';
            dataHtml += `<td class="col-rank-norm" title="${this.escAttr(normLabel)}">${this.esc(
                this.shortExerciseLabel(normLabel, 28)
            )}</td>`;
            dataHtml += `</tr>`;
        });

        namesTbody.innerHTML = namesHtml;
        dataTbody.innerHTML = dataHtml;
        requestAnimationFrame(() => {
            this.syncRankSplitRowHeights('pilot-ranks-names-tbody', 'pilot-ranks-data-tbody', {
                namesHeadId: 'pilot-ranks-names-thead',
                dataHeadId: 'pilot-ranks-data-thead',
            });
        });
    },

    promptPatronymicInitial(baseName) {
        const letter = window.prompt(
            `В группе уже есть «${baseName}».\nВведите первую букву отчества для второго спортсмена:`
        );
        if (letter === null) return null;
        const trimmed = String(letter).trim();
        if (!trimmed) return null;
        return trimmed.slice(0, 1).toLocaleUpperCase('ru-RU');
    },

    async submitAddAthlete(name, options) {
        const opts = options || {};
        const body = this.apiCoachBody({ name });
        if (opts.patronymicInitial) {
            body.patronymicInitial = opts.patronymicInitial;
        }
        if (opts.birthdate) {
            body.birthdate = opts.birthdate;
        }
        const resp = await fetch('/api/coach/add_athlete.php', {
            method: 'POST',
            credentials: 'same-origin',
            headers: this.authHeaders({ 'Content-Type': 'application/json' }),
            body: JSON.stringify(body)
        });
        const data = await resp.json();
        if (resp.status === 409 && data.code === 'needs_patronymic') {
            const baseName = data.baseName || name;
            const letter = this.promptPatronymicInitial(baseName);
            if (!letter) {
                return { cancelled: true };
            }
            return this.submitAddAthlete(baseName, { patronymicInitial: letter });
        }
        if (!resp.ok) throw new Error(data.error || 'Ошибка');
        return data;
    },

    async addAthlete() {
        const input = document.getElementById('pilot-new-name');
        const birthInput = document.getElementById('pilot-new-birthdate');
        const name = input ? input.value.trim() : '';
        const birthdate = birthInput ? birthInput.value : '';
        if (!name) return;
        this.setStatus('Добавление…', 'saving');
        try {
            const data = await this.submitAddAthlete(name, birthdate ? { birthdate } : {});
            if (data.cancelled) {
                this.setStatus('Добавление отменено', 'error');
                return;
            }
            if (input) input.value = '';
            if (birthInput) birthInput.value = '';
            await this.loadAthletes();
            this.focusIdx = this.athletes.length - 1;
            this.updateViewMode();
            this.setStatus('Спортсмен добавлен', 'ok');
        } catch (err) {
            this.setStatus(err.message, 'error');
        }
    },

    async archiveAthlete(name, athleteId) {
        if (!name && !athleteId) return;
        const label = name || ('#' + athleteId);
        if (!confirm(`Отправить «${label}» в архив?\nРезультаты и ранги сохранятся — можно вернуть позже.`)) return;
        try {
            const resp = await fetch('/api/coach/archive_athlete.php', {
                method: 'POST',
                credentials: 'same-origin',
                headers: this.authHeaders({ 'Content-Type': 'application/json' }),
                body: JSON.stringify(this.apiCoachBody(this.athleteRef(
                    this.findAthleteByName(name) || { name, id: athleteId ? Number(athleteId) : 0 }
                )))
            });
            const data = await resp.json();
            if (!resp.ok) throw new Error(data.error || 'Ошибка');
            await this.loadAthletes();
            this.focusIdx = null;
            this.expandedResultName = null;
            this.updateViewMode();
            this.setStatus('В архиве', 'ok');
        } catch (err) {
            this.setStatus(err.message, 'error');
        }
    },

    async restoreAthlete(name, athleteId) {
        if (!name && !athleteId) return;
        try {
            const resp = await fetch('/api/coach/restore_athlete.php', {
                method: 'POST',
                credentials: 'same-origin',
                headers: this.authHeaders({ 'Content-Type': 'application/json' }),
                body: JSON.stringify(this.apiCoachBody(this.athleteRef(
                    (this.archivedAthletes || []).find((a) => a.name === name || String(a.id) === String(athleteId))
                    || { name, id: athleteId ? Number(athleteId) : 0 }
                )))
            });
            const data = await resp.json();
            if (!resp.ok) throw new Error(data.error || 'Ошибка');
            await this.loadAthletes();
            this.updateViewMode();
            this.setStatus('Восстановлен из архива', 'ok');
        } catch (err) {
            this.setStatus(err.message, 'error');
        }
    },

    async deleteAthleteForever(name, athleteId) {
        if (!name && !athleteId) return;
        const label = name || ('#' + athleteId);
        if (!confirm(
            `Удалить «${label}» насовсем?\n\nБудут стёрты результаты, ранги, история, фото и абонемент на сервере.\nЭто нельзя отменить.`
        )) return;
        try {
            const resp = await fetch('/api/coach/delete_athlete.php', {
                method: 'POST',
                credentials: 'same-origin',
                headers: this.authHeaders({ 'Content-Type': 'application/json' }),
                body: JSON.stringify(this.apiCoachBody(this.athleteRef(
                    (this.archivedAthletes || []).find((a) => a.name === name || String(a.id) === String(athleteId))
                    || { name, id: athleteId ? Number(athleteId) : 0 }
                )))
            });
            const data = await resp.json();
            if (!resp.ok) throw new Error(data.error || 'Ошибка');
            await this.loadAthletes();
            this.updateViewMode();
            this.setStatus('Удалён насовсем', 'ok');
        } catch (err) {
            this.setStatus(err.message, 'error');
        }
    },

    async renameAthlete(name, athleteId) {
        if (!name && !athleteId) return;
        const current = name || '';
        const next = window.prompt('Новое ФИО (фамилия и имя):', current);
        if (next === null) return;
        const newName = String(next).trim();
        if (!newName || newName === current) return;
        this.setStatus('Переименование…', 'saving');
        try {
            const resp = await fetch('/api/coach/rename_athlete.php', {
                method: 'POST',
                credentials: 'same-origin',
                headers: this.authHeaders({ 'Content-Type': 'application/json' }),
                body: JSON.stringify(this.apiCoachBody(this.athleteRef(
                    this.findAthleteByName(name) || { name, id: athleteId ? Number(athleteId) : 0 },
                    { newName }
                )))
            });
            const data = await resp.json();
            if (!resp.ok) throw new Error(data.error || 'Ошибка');
            if (this.expandedResultName === name) {
                this.expandedResultName = data.name || newName;
            }
            if (this.historyAthlete === name) {
                this.historyAthlete = data.name || newName;
            }
            await this.loadAthletes();
            this.updateViewMode();
            this.setStatus('ФИО обновлено', 'ok');
        } catch (err) {
            this.setStatus(err.message, 'error');
        }
    },

    renderAthletesArchiveRows() {
        const tbody = document.getElementById('pilot-archive-tbody');
        if (!tbody) return;

        const list = this.filterAthletes(this.archivedAthletes || []);
        if (!(this.archivedAthletes || []).length) {
            tbody.innerHTML = '<tr><td colspan="3" class="pilot-rank-empty">Архив пуст.</td></tr>';
            return;
        }
        if (!list.length) {
            tbody.innerHTML = '<tr><td colspan="3" class="pilot-rank-empty">Никого не найдено. Попробуйте другое имя.</td></tr>';
            return;
        }

        let html = '';
        list.forEach((a) => {
            const idAttr = a.id ? this.escAttr(String(a.id)) : '';
            html += `<tr>
                <td class="col-name">${this.esc(a.name)}</td>
                <td>${a.archivedAt ? this.esc(a.archivedAt) : '—'}</td>
                <td class="col-actions">
                    <button type="button" class="pilot-btn pilot-restore-btn" data-restore="${this.escAttr(a.name)}" data-athlete-id="${idAttr}">Вернуть</button>
                    <button type="button" class="pilot-btn pilot-btn--danger pilot-delete-forever-btn" data-delete="${this.escAttr(a.name)}" data-athlete-id="${idAttr}">Удалить</button>
                </td>
            </tr>`;
        });
        tbody.innerHTML = html;
    },

    updateArchiveView() {
        const title = document.getElementById('pilot-training-title');
        if (title) title.textContent = 'Архив';
        const upd = document.getElementById('pilot-training-updated');
        if (upd) {
            upd.textContent = this.updatedAt ? 'Обновлено: ' + this.updatedAt : '';
        }
        this.renderAthletesArchiveRows();
    },

    photoUrl(athlete, bust) {
        const base = typeof LegionPilotPhotos !== 'undefined'
            ? LegionPilotPhotos.resolveUrl(athlete)
            : (athlete.photo || '');
        if (typeof LegionPilotPhotos !== 'undefined') {
            return LegionPilotPhotos.withCacheBust(base, bust);
        }
        if (!bust || String(base).startsWith('data:')) return base;
        const sep = base.includes('?') ? '&' : '?';
        return `${base}${sep}v=${encodeURIComponent(bust)}`;
    },

    photoImgMarkup(athlete, bust, className) {
        if (typeof LegionPilotPhotos !== 'undefined' && LegionPilotPhotos.slotHtml) {
            return LegionPilotPhotos.slotHtml(athlete, bust, className, (v) => this.escAttr(v));
        }
        const url = this.photoUrl(athlete, bust);
        return `<img src="${this.escAttr(url)}" alt="" class="${className || 'pilot-photo-img'}" loading="lazy">`;
    },

    updatePrintCount() {
        const el = document.getElementById('pilot-print-count');
        if (!el) return;
        const n = Object.keys(this.printSelectedKeys || {}).length;
        el.textContent = n ? `Выбрано: ${n}` : 'Никто не выбран';
    },

    selectAllPrintAthletes(selected) {
        const athletes = this.filterAthletes(this.athletes);
        if (selected) {
            athletes.forEach((a) => {
                this.printSelectedKeys[this.athleteKey(a)] = true;
            });
        } else {
            this.printSelectedKeys = {};
        }
        this.updatePrintView();
    },

    runBatchPrint() {
        const keys = this.printSelectedKeys || {};
        const selected = this.athletes.filter((a) => keys[this.athleteKey(a)]);
        if (!selected.length) {
            alert('Отметьте хотя бы одного спортсмена');
            return;
        }
        selected.forEach((a) => {
            if (!a.coachSlug) a.coachSlug = this.coachSlug;
            if (!a.coach && typeof LegionConfig !== 'undefined' && LegionConfig.getCoach) {
                const c = LegionConfig.getCoach(this.coachSlug);
                if (c) a.coach = c.name;
            }
        });
        if (typeof LegionAthletePrint === 'undefined' || !LegionAthletePrint.printAthleteCards) {
            alert('Модуль печати не загружен');
            return;
        }
        LegionAthletePrint.printAthleteCards(selected);
    },

    updatePrintView() {
        const title = document.getElementById('pilot-training-title');
        if (title) title.textContent = 'Печать карточек';

        const upd = document.getElementById('pilot-training-updated');
        if (upd) upd.textContent = this.updatedAt ? 'Обновлено: ' + this.updatedAt : '';

        const listEl = document.getElementById('pilot-print-list');
        if (!listEl) return;

        if (!this.athletes.length) {
            listEl.innerHTML = '<p class="note">В группе пока нет спортсменов</p>';
            this.updatePrintCount();
            return;
        }

        const athletes = this.filterAthletes(this.athletes);
        if (!athletes.length) {
            listEl.innerHTML = '<p class="note">Никого не найдено по поиску</p>';
            this.updatePrintCount();
            return;
        }

        let html = '';
        athletes.forEach((a) => {
            const key = this.athleteKey(a);
            const checked = this.printSelectedKeys[key] ? ' checked' : '';
            const thumb = this.photoImgMarkup(a, this.updatedAt || '', 'pilot-photo-img pilot-photo-img--row');
            html += `<label class="pilot-print-item">
                <input type="checkbox" class="pilot-print-check" data-key="${this.escAttr(key)}"${checked}>
                <span class="pilot-print-item-photo">${thumb}</span>
                <span class="pilot-print-item-name">${this.esc(a.name)}</span>
            </label>`;
        });
        listEl.innerHTML = html;
        this.updatePrintCount();
    },

    computeAge(birthdate) {
        if (!birthdate) return null;
        const born = new Date(`${birthdate}T12:00:00`);
        if (Number.isNaN(born.getTime())) return null;
        const today = new Date();
        let age = today.getFullYear() - born.getFullYear();
        const monthDiff = today.getMonth() - born.getMonth();
        if (monthDiff < 0 || (monthDiff === 0 && today.getDate() < born.getDate())) {
            age -= 1;
        }
        return age >= 0 ? age : null;
    },

    formatAgeLabel(athlete) {
        if (athlete && typeof athlete.age === 'number' && athlete.age >= 0) {
            return String(athlete.age);
        }
        const computed = athlete ? this.computeAge(athlete.birthdate) : null;
        return computed !== null ? String(computed) : '—';
    },

    updateAthletesView() {
        const title = document.getElementById('pilot-training-title');
        if (title) title.textContent = 'Спортсмены';

        const upd = document.getElementById('pilot-training-updated');
        if (upd) {
            upd.textContent = this.updatedAt ? 'Обновлено: ' + this.updatedAt : '';
        }

        const tbody = document.getElementById('pilot-athletes-tbody');
        if (tbody) {
            if (!this.athletes.length) {
                tbody.innerHTML = '<tr><td colspan="5" class="note">В группе пока нет спортсменов.</td></tr>';
            } else {
                const athletes = this.filterAthletes(this.athletes);
                if (!athletes.length) {
                    tbody.innerHTML = '<tr><td colspan="5" class="note">Никого не найдено. Попробуйте другое имя.</td></tr>';
                } else {
                    const bust = this.updatedAt || Date.now();
                    let html = '';
                    athletes.forEach((a) => {
                        const birthVal = a.birthdate || '';
                        const idAttr = a.id ? this.escAttr(String(a.id)) : '';
                        const hasOwn = !!(a.hasPhoto && a.photo);
                        html += `<tr>
                            <td class="pilot-profile-photo-cell">
                                ${this.photoImgMarkup(a, bust, 'pilot-photo-img pilot-photo-img--row')}
                                <div class="pilot-profile-photo-actions">
                                    <button type="button" class="pilot-btn pilot-btn--tiny pilot-btn--primary pilot-photo-upload-btn" data-name="${this.escAttr(a.name)}" data-athlete-id="${idAttr}">Загрузить</button>
                                    ${hasOwn ? `<button type="button" class="pilot-btn pilot-btn--tiny pilot-photo-remove-btn" data-name="${this.escAttr(a.name)}" data-athlete-id="${idAttr}">Убрать</button>` : ''}
                                </div>
                            </td>
                            <td>${this.esc(a.name)}</td>
                            <td><input type="date" class="pilot-birthdate-input" data-name="${this.escAttr(a.name)}" data-athlete-id="${idAttr}" value="${this.escAttr(birthVal)}"></td>
                            <td class="pilot-age-cell" data-name="${this.escAttr(a.name)}">${this.esc(this.formatAgeLabel(a))}</td>
                            <td class="col-actions">
                                <button type="button" class="pilot-btn pilot-rename-btn" data-rename="${this.escAttr(a.name)}" data-athlete-id="${idAttr}">Изменить ФИО</button>
                                <button type="button" class="pilot-btn pilot-btn--danger pilot-archive-btn" data-archive="${this.escAttr(a.name)}" data-athlete-id="${idAttr}">В архив</button>
                            </td>
                        </tr>`;
                    });
                    tbody.innerHTML = html;
                }
            }
        }
    },

    async saveBirthdate(name, birthdate, inputEl, athleteId) {
        this.setStatus('Сохранение…', 'saving');
        const athlete = this.findAthleteByName(name);
        const prev = athlete ? (athlete.birthdate || '') : '';
        try {
            const resp = await fetch('/api/coach/update_birthdate.php', {
                method: 'POST',
                credentials: 'same-origin',
                headers: this.authHeaders({ 'Content-Type': 'application/json' }),
                body: JSON.stringify(this.apiCoachBody(this.athleteRef(
                    athlete || { name, id: athleteId ? Number(athleteId) : 0 },
                    { birthdate }
                )))
            });
            const data = await resp.json();
            if (!resp.ok) throw new Error(data.error || 'Ошибка');
            if (athlete) {
                athlete.birthdate = data.birthdate || null;
                if (typeof data.age === 'number') {
                    athlete.age = data.age;
                } else {
                    delete athlete.age;
                }
            }
            const esc = typeof CSS !== 'undefined' && CSS.escape
                ? CSS.escape(name)
                : name.replace(/"/g, '\\"');
            const ageCell = document.querySelector(`.pilot-age-cell[data-name="${esc}"]`);
            if (ageCell) {
                ageCell.textContent = typeof data.age === 'number' ? String(data.age) : '—';
            }
            if (data.updatedAt) this.updatedAt = data.updatedAt;
            this.setStatus('Сохранено', 'ok');
        } catch (err) {
            if (inputEl) inputEl.value = prev;
            this.setStatus(err.message, 'error');
        }
    },

    async preparePhotoFile(file) {
        if (!file) return null;
        const type = String(file.type || '').toLowerCase();
        const nameLower = String(file.name || '').toLowerCase();
        if (type.includes('heic') || type.includes('heif') || /\.heic$|\.heif$/i.test(nameLower)) {
            throw new Error('HEIC с iPhone не поддерживается — выберите «Самое совместимое» или сохраните как JPG');
        }
        const maxBytes = 3 * 1024 * 1024;
        const needsResize = file.size > maxBytes || file.size > 900 * 1024;
        if (!needsResize || !/^image\/(jpeg|jpg|png|webp)$/i.test(type)) {
            if (file.size > maxBytes) {
                throw new Error('Файл больше 3 МБ — сожмите фото или выберите JPG поменьше');
            }
            return file;
        }
        try {
            const bitmap = await createImageBitmap(file);
            const side = Math.min(bitmap.width, bitmap.height, 1280);
            const sx = Math.floor((bitmap.width - Math.min(bitmap.width, bitmap.height)) / 2);
            const sy = Math.floor((bitmap.height - Math.min(bitmap.width, bitmap.height)) / 2);
            const srcSide = Math.min(bitmap.width, bitmap.height);
            const canvas = document.createElement('canvas');
            canvas.width = side;
            canvas.height = side;
            const ctx = canvas.getContext('2d');
            if (!ctx) {
                bitmap.close();
                return file;
            }
            ctx.drawImage(bitmap, sx, sy, srcSide, srcSide, 0, 0, side, side);
            bitmap.close();
            const blob = await new Promise((resolve) => {
                canvas.toBlob(resolve, 'image/jpeg', 0.85);
            });
            if (!blob || blob.size < 32) return file;
            const base = String(file.name || 'photo').replace(/\.[^.]+$/, '') || 'photo';
            return new File([blob], `${base}.jpg`, { type: 'image/jpeg', lastModified: Date.now() });
        } catch (_) {
            if (file.size > maxBytes) {
                throw new Error('Файл больше 3 МБ — сожмите фото или выберите JPG поменьше');
            }
            return file;
        }
    },

    async uploadPhoto(name, file, athleteId) {
        if (!name || !file) return;
        this.setStatus('Загрузка фото…', 'saving');
        try {
            const prepared = await this.preparePhotoFile(file);
            const fd = new FormData();
            fd.append('name', name);
            fd.append('photo', prepared);
            fd.append('coach', this.coachSlug);
            const id = athleteId || (this.findAthleteByName(name) || {}).id;
            if (id) fd.append('athleteId', String(id));

            const resp = await fetch('/api/coach/upload_photo.php', {
                method: 'POST',
                credentials: 'same-origin',
                headers: this.authHeaders(),
                body: fd
            });
            const data = await resp.json().catch(() => ({}));
            if (!resp.ok) {
                if (resp.status === 401) {
                    this.clearAuthToken();
                    this.authenticated = false;
                    this.showLogin();
                    throw new Error('Сессия истекла — войдите в режим тренировки снова');
                }
                throw new Error(data.error || `Ошибка загрузки (${resp.status})`);
            }

            const athlete = this.findAthleteByName(name);
            if (athlete) {
                athlete.photo = data.photo;
                athlete.hasPhoto = !!data.hasPhoto;
                if (data.avatarIndex) athlete.avatarIndex = data.avatarIndex;
            }
            if (data.updatedAt) this.updatedAt = data.updatedAt;
            if (this.viewMode === 'athletes') this.updateAthletesView();
            else this.updateViewMode();
            this.setStatus('Фото сохранено', 'ok');
        } catch (err) {
            this.setStatus(err.message || 'Ошибка', 'error');
        }
    },

    async removePhoto(name, athleteId) {
        if (!name) return;
        if (!confirm(`Убрать загруженное фото у «${name}»? Будет показан спортивный персонаж.`)) return;

        this.setStatus('Удаление фото…', 'saving');
        try {
            const resp = await fetch('/api/coach/remove_photo.php', {
                method: 'POST',
                credentials: 'same-origin',
                headers: this.authHeaders({ 'Content-Type': 'application/json' }),
                body: JSON.stringify(this.apiCoachBody(this.athleteRef(
                    this.findAthleteByName(name) || { name, id: athleteId ? Number(athleteId) : 0 }
                )))
            });
            const data = await resp.json();
            if (!resp.ok) throw new Error(data.error || 'Ошибка');

            const athlete = this.findAthleteByName(name);
            if (athlete) {
                athlete.photo = data.photo;
                athlete.hasPhoto = false;
            }
            if (data.updatedAt) this.updatedAt = data.updatedAt;
            if (this.viewMode === 'athletes') this.updateAthletesView();
            else this.updateViewMode();
            this.setStatus('Фото удалено', 'ok');
        } catch (err) {
            this.setStatus(err.message || 'Ошибка', 'error');
        }
    },

    async recompressExistingPhotos() {
        const btn = document.getElementById('pilot-photos-recompress');
        const status = document.getElementById('pilot-photos-recompress-status');
        if (btn) btn.disabled = true;
        if (status) {
            status.hidden = false;
            status.className = 'pilot-import-status';
            status.textContent = 'Сжимаем фото…';
        }
        this.setStatus('Сжимаем уже загруженные фото…', 'saving');
        try {
            const resp = await fetch('/api/coach/recompress_photos.php', {
                method: 'POST',
                credentials: 'same-origin',
                headers: this.authHeaders({ 'Content-Type': 'application/json' }),
                body: JSON.stringify({ coach: this.coachSlug }),
            });
            const data = await resp.json().catch(() => ({}));
            if (!resp.ok) throw new Error(data.error || 'Не удалось сжать');
            await this.loadAthletes();
            if (this.viewMode === 'athletes') this.updateAthletesView();
            const msg = data.message || 'Готово';
            if (status) {
                status.className = 'pilot-import-status is-ok';
                status.textContent = msg;
            }
            this.setStatus(msg, 'ok');
        } catch (err) {
            const msg = err.message || 'Ошибка сжатия';
            if (status) {
                status.className = 'pilot-import-status is-error';
                status.textContent = msg;
            }
            this.setStatus(msg, 'error');
        } finally {
            if (btn) btn.disabled = false;
        }
    },

    updateImportView() {
        const title = document.getElementById('pilot-training-title');
        if (title) title.textContent = 'Импорт';

        const upd = document.getElementById('pilot-training-updated');
        if (upd) {
            upd.textContent = this.updatedAt
                ? `Текущие данные в базе обновлены: ${this.updatedAt}`
                : '';
        }
    },

    async loadImportPresets() {
        const select = document.getElementById('pilot-import-preset');
        if (!select) return;
        try {
            const resp = await fetch(`/api/coach/import_presets.php?${this.apiCoachQuery()}`, { credentials: 'same-origin' });
            if (!resp.ok) return;
            const data = await resp.json();
            this.importPresets = Array.isArray(data.coaches) ? data.coaches : [];
            select.innerHTML = '';
            this.importPresets.forEach((coach) => {
                const opt = document.createElement('option');
                opt.value = coach.slug;
                opt.textContent = coach.name;
                if (coach.slug === this.coachSlug) {
                    opt.selected = true;
                }
                select.appendChild(opt);
            });
            const preset = this.importPresets.find((c) => c.slug === this.coachSlug) || this.importPresets[0];
            if (preset) {
                const resultsInput = document.getElementById('pilot-import-results-url');
                const ranksInput = document.getElementById('pilot-import-ranks-url');
                if (resultsInput && preset.resultsUrl) resultsInput.value = preset.resultsUrl;
                if (ranksInput && preset.ranksUrl) ranksInput.value = preset.ranksUrl;
            }
        } catch (e) {
            console.warn('Пресеты импорта недоступны', e);
        }
    },

    setImportStatus(message, kind) {
        const el = document.getElementById('pilot-import-status');
        if (!el) return;
        el.hidden = !message;
        el.textContent = message || '';
        el.className = 'pilot-import-status' + (kind ? ` pilot-import-status--${kind}` : '');
    },

    setNamesImportStatus(message, kind) {
        const el = document.getElementById('pilot-import-names-status');
        if (!el) return;
        el.hidden = !message;
        el.textContent = message || '';
        el.className = 'pilot-import-status' + (kind ? ` pilot-import-status--${kind}` : '');
    },

    async runNamesImport() {
        const textarea = document.getElementById('pilot-import-names-list');
        const names = textarea ? textarea.value : '';
        const btn = document.getElementById('pilot-import-names-btn');

        if (!names.trim()) {
            this.setNamesImportStatus('Вставьте список ФИО — по одному на строку', 'error');
            return;
        }

        if (btn) btn.disabled = true;
        this.setNamesImportStatus('Добавление в группу…', 'saving');

        try {
            const resp = await fetch('/api/coach/import_names.php', {
                method: 'POST',
                credentials: 'same-origin',
                headers: this.authHeaders({ 'Content-Type': 'application/json' }),
                body: JSON.stringify(this.apiCoachBody({ names }))
            });
            const data = await resp.json();
            if (!resp.ok) throw new Error(data.error || 'Ошибка импорта');

            let patronymicAdded = 0;
            const needsList = Array.isArray(data.needsPatronymic) ? data.needsPatronymic : [];
            for (let i = 0; i < needsList.length; i++) {
                const baseName = needsList[i];
                const letter = this.promptPatronymicInitial(baseName);
                if (!letter) continue;
                try {
                    await this.submitAddAthlete(baseName, { patronymicInitial: letter });
                    patronymicAdded++;
                } catch (addErr) {
                    this.setNamesImportStatus(addErr.message || 'Ошибка добавления', 'error');
                    return;
                }
            }

            if (data.addedCount > 0 || patronymicAdded > 0) {
                await this.loadAthletes();
            }

            let msg = `Добавлено: ${data.addedCount + patronymicAdded}`;
            if (patronymicAdded > 0 && data.addedCount > 0) {
                msg = `Добавлено: ${data.addedCount + patronymicAdded} (из них с буквой отчества: ${patronymicAdded})`;
            } else if (patronymicAdded > 0) {
                msg = `Добавлено с буквой отчества: ${patronymicAdded}`;
            }
            if (data.skippedCount > 0) {
                msg += ` · пропущено (уже в группе): ${data.skippedCount}`;
            }
            const unresolved = needsList.length - patronymicAdded;
            if (unresolved > 0) {
                msg += ` · без отчества не добавлено: ${unresolved}`;
            }
            if (data.addedCount === 0 && patronymicAdded === 0 && data.skippedCount > 0 && needsList.length === 0) {
                msg = `Все ${data.skippedCount} имён уже есть в группе`;
            }
            this.setNamesImportStatus(msg, 'ok');

            if ((data.addedCount > 0 || patronymicAdded > 0) && textarea) {
                textarea.value = '';
            }
        } catch (err) {
            this.setNamesImportStatus(err.message || 'Ошибка импорта', 'error');
        } finally {
            if (btn) btn.disabled = false;
        }
    },

    async runSheetsImport() {
        const resultsUrl = (document.getElementById('pilot-import-results-url') || {}).value || '';
        const ranksUrl = (document.getElementById('pilot-import-ranks-url') || {}).value || '';
        const keepHistory = !!(document.getElementById('pilot-import-keep-history') || {}).checked;
        const btn = document.getElementById('pilot-import-btn');

        if (!resultsUrl.trim()) {
            this.setImportStatus('Укажите ссылку на таблицу результатов', 'error');
            return;
        }

        if (!confirm('Импорт заменит список спортсменов и их результаты в базе этой группы. Продолжить?')) {
            return;
        }

        if (btn) btn.disabled = true;
        this.setImportStatus('Загрузка таблиц и запись в базу…', 'saving');

        try {
            const resp = await fetch('/api/coach/import_sheets.php', {
                method: 'POST',
                credentials: 'same-origin',
                headers: this.authHeaders({ 'Content-Type': 'application/json' }),
                body: JSON.stringify(this.apiCoachBody({ resultsUrl, ranksUrl, keepHistory }))
            });
            const data = await resp.json();
            if (!resp.ok) throw new Error(data.error || 'Ошибка импорта');

            await this.loadAthletes();
            this.viewMode = 'results';
            this.updateViewMode();
            this.setImportStatus(
                `Готово: ${data.athletes} спортсменов, ранги у ${data.withRanks || 0} · хранилище: ${data.storage || '—'}`,
                'ok'
            );
        } catch (err) {
            this.setImportStatus(err.message || 'Ошибка импорта', 'error');
        } finally {
            if (btn) btn.disabled = false;
        }
    },

    esc(value) {
        return String(value)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;');
    },

    escAttr(value) {
        return String(value)
            .replace(/&/g, '&amp;')
            .replace(/"/g, '&quot;')
            .replace(/</g, '&lt;');
    }
};

document.addEventListener('DOMContentLoaded', () => {
    LegionPilotTraining.boot().catch((err) => {
        const root = document.getElementById('pilot-training-root');
        if (root) root.innerHTML = `<p class="error">${err.message || err}</p>`;
    });
});
