/**
 * Кабинет родителя (Kasatkin v1).
 */
(function () {
    const state = {
        session: null,
        tab: 'profile',
        dashboard: null,
        attendance: null,
        payments: null,
        mode: 'boot', // boot | login | reset | change | app
        error: '',
        busy: false,
    };

    const main = () => document.getElementById('parent-main');

    function esc(s) {
        return String(s == null ? '' : s)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
    }

    async function api(path, options) {
        const opts = options || {};
        const resp = await fetch('/api/parent/' + path, Object.assign({
            credentials: 'same-origin',
            headers: { 'Content-Type': 'application/json' },
        }, opts));
        let data = {};
        try {
            data = await resp.json();
        } catch (e) {
            data = {};
        }
        if (!resp.ok) {
            const err = new Error(data.error || ('Ошибка ' + resp.status));
            err.code = resp.status;
            err.data = data;
            throw err;
        }
        return data;
    }

    function formatDateRu(iso) {
        if (!iso || !/^\d{4}-\d{2}-\d{2}/.test(iso)) return iso || '—';
        const [y, m, d] = iso.slice(0, 10).split('-');
        return d + '.' + m + '.' + y;
    }

    function eventLabel(ev) {
        const map = {
            debt_opened: 'Появился долг',
            debt_cleared: 'Долг закрыт',
            payment: 'Оплата',
            attendance_mark: 'Отметка',
        };
        return map[ev.type] || ev.type;
    }

    function childFullName() {
        const fromDash = state.dashboard && state.dashboard.athlete && state.dashboard.athlete.name;
        if (fromDash) return String(fromDash);
        if (state.session && state.session.athleteName) return String(state.session.athleteName);
        return '';
    }

    function updateEyebrow() {
        const el = document.getElementById('parent-eyebrow');
        if (!el) return;
        const name = childFullName();
        el.textContent = name || 'Кабинет родителя';
    }

    function render() {
        const el = main();
        if (!el) return;
        updateEyebrow();
        if (state.mode === 'boot') {
            el.innerHTML = '<p class="parent-loading">Загрузка…</p>';
            return;
        }
        if (state.mode === 'login') {
            el.innerHTML = renderLogin();
            bindLogin();
            return;
        }
        if (state.mode === 'reset') {
            el.innerHTML = renderReset();
            bindReset();
            return;
        }
        if (state.mode === 'change') {
            el.innerHTML = renderChangePassword();
            bindChangePassword();
            return;
        }
        el.innerHTML = renderApp();
        bindApp();
    }

    function renderLogin() {
        return `
            <section class="parent-card">
                <h2>Вход</h2>
                <p class="parent-note">Фамилия и имя ребёнка из группы Касаткина. Первый пароль — <strong>1234</strong>, его нужно сменить.</p>
                <form id="parent-login-form">
                    <label class="parent-field">
                        <span>Фамилия и имя</span>
                        <input type="text" name="name" autocomplete="username" required placeholder="Иванов Иван" enterkeyhint="next">
                    </label>
                    <label class="parent-field">
                        <span>Пароль</span>
                        <input type="password" name="password" autocomplete="current-password" required placeholder="1234" enterkeyhint="go">
                    </label>
                    ${state.error ? `<p class="parent-error">${esc(state.error)}</p>` : ''}
                    <button type="submit" class="parent-btn" ${state.busy ? 'disabled' : ''}>Войти</button>
                </form>
                <button type="button" class="parent-link-btn" id="parent-forgot">Забыли пароль?</button>
            </section>`;
    }

    function renderReset() {
        return `
            <section class="parent-card">
                <h2>Восстановление пароля</h2>
                <p class="parent-note">Запрос уйдёт тренеру. После подтверждения пароль снова будет <strong>1234</strong> — его нужно сменить при входе.</p>
                <form id="parent-reset-form">
                    <label class="parent-field">
                        <span>Фамилия и имя ребёнка</span>
                        <input type="text" name="name" required placeholder="Иванов Иван">
                    </label>
                    ${state.error ? `<p class="parent-error">${esc(state.error)}</p>` : ''}
                    <button type="submit" class="parent-btn" ${state.busy ? 'disabled' : ''}>Отправить запрос</button>
                    <button type="button" class="parent-btn parent-btn--ghost" id="parent-back-login">Назад ко входу</button>
                </form>
            </section>`;
    }

    function renderChangePassword() {
        return `
            <section class="parent-card">
                <h2>Смена пароля</h2>
                <p class="parent-note">Придумайте свой пароль (не меньше 6 символов, не 1234).</p>
                <form id="parent-change-form">
                    <label class="parent-field">
                        <span>Текущий пароль</span>
                        <input type="password" name="current" required autocomplete="current-password" placeholder="1234">
                    </label>
                    <label class="parent-field">
                        <span>Новый пароль</span>
                        <input type="password" name="next" required autocomplete="new-password" minlength="6">
                    </label>
                    <label class="parent-field">
                        <span>Ещё раз</span>
                        <input type="password" name="next2" required autocomplete="new-password" minlength="6">
                    </label>
                    ${state.error ? `<p class="parent-error">${esc(state.error)}</p>` : ''}
                    <button type="submit" class="parent-btn" ${state.busy ? 'disabled' : ''}>Сохранить</button>
                </form>
            </section>`;
    }

    function renderApp() {
        const name = state.session && state.session.athleteName ? state.session.athleteName : 'Ребёнок';
        return `
            <div class="parent-tabs" role="tablist">
                <button type="button" class="parent-tab${state.tab === 'profile' ? ' is-active' : ''}" data-tab="profile">Профиль</button>
                <button type="button" class="parent-tab${state.tab === 'attendance' ? ' is-active' : ''}" data-tab="attendance">Посещаемость</button>
            </div>
            <div id="parent-tab-body">${renderTabBody()}</div>
            <button type="button" class="parent-btn parent-btn--ghost" id="parent-logout">Выйти · ${esc(name)}</button>
        `;
    }

    function renderTabBody() {
        if (state.error) {
            return `<p class="parent-error">${esc(state.error)}</p>` + renderTabContent();
        }
        return renderTabContent();
    }

    function renderTabContent() {
        if (state.tab === 'attendance') return renderAttendance();
        return renderProfile();
    }

    function renderProfile() {
        const d = state.dashboard;
        if (!d) return '<p class="parent-loading">Загрузка профиля…</p>';
        const a = d.athlete || {};
        const r = d.ranking || {};
        const photo = a.photo
            ? `<img class="parent-avatar" src="${esc(a.photo)}" alt="">`
            : `<div class="parent-avatar" aria-hidden="true"></div>`;
        const results = (d.results || []).map((row) => {
            const val = row.value > 0 ? String(row.value) : '—';
            const hasPlace = row.place && Number(row.place) > 0;
            const placeNum = hasPlace ? Number(row.place) : 0;
            const placeClass = placeNum === 1
                ? ' is-gold'
                : placeNum === 2
                    ? ' is-silver'
                    : placeNum === 3
                        ? ' is-bronze'
                        : (hasPlace ? ' is-place' : ' is-empty');
            const placeText = hasPlace ? `${placeNum} место` : 'нет сдачи';
            return `
                <li class="parent-result${placeClass}">
                    <div class="parent-result-main">
                        <span class="parent-result-label">${esc(row.label)}</span>
                        <span class="parent-result-place">${esc(placeText)}</span>
                    </div>
                    <strong class="parent-result-value">${esc(val)}</strong>
                </li>`;
        }).join('');
        return `
            <section class="parent-card">
                <div class="parent-profile-head">
                    ${photo}
                    <div class="parent-profile-meta">
                        <h2>${esc(a.name || '')}</h2>
                        <p>${a.age != null ? (a.age + ' лет') : 'Возраст не указан'} · группа Касаткина</p>
                    </div>
                </div>
                <div class="parent-stats">
                    <div class="parent-stat"><strong>${r.groupPlace || '—'}</strong><span>место в группе</span></div>
                    <div class="parent-stat"><strong>${r.percentile != null ? r.percentile + '%' : '—'}</strong><span>лучше стольких в группе</span></div>
                </div>
            </section>
            <section class="parent-card">
                <h2>Результаты</h2>
                <ul class="parent-results">${results || '<li>Пока нет результатов</li>'}</ul>
            </section>`;
    }

    function renderAttendance() {
        const data = state.attendance;
        if (!data) return '<p class="parent-loading">Загрузка посещаемости…</p>';
        const days = data.days || [];
        if (!days.length) {
            return `<section class="parent-card"><h2>Посещаемость</h2><p class="parent-note">Пока нет отметок.</p></section>`;
        }
        const items = days.slice(0, 60).map((d) => {
            const slots = (d.slots || []).length ? ` · слот ${(d.slots || []).join(', ')}` : '';
            const mark = d.mark ? ` · ${d.mark}` : '';
            const debt = d.isDebt ? ' <span class="parent-badge parent-badge--debt">Долг</span>' : '';
            return `<li><span>${esc(formatDateRu(d.date))}${esc(slots)}${esc(mark)}${debt}</span><span class="parent-badge parent-badge--ok">Был</span></li>`;
        }).join('');
        return `<section class="parent-card"><h2>Посещаемость</h2><ul class="parent-list">${items}</ul></section>`;
    }

    function bindLogin() {
        const form = document.getElementById('parent-login-form');
        if (form) {
            form.addEventListener('submit', async (e) => {
                e.preventDefault();
                state.busy = true;
                state.error = '';
                render();
                const fd = new FormData(form);
                try {
                    const data = await api('login.php', {
                        method: 'POST',
                        body: JSON.stringify({
                            name: fd.get('name'),
                            password: fd.get('password'),
                        }),
                    });
                    state.session = data;
                    if (data.mustChangePassword) {
                        state.mode = 'change';
                    } else {
                        state.mode = 'app';
                        await loadAppData();
                    }
                } catch (err) {
                    state.error = err.message || 'Ошибка входа';
                    state.mode = 'login';
                } finally {
                    state.busy = false;
                    render();
                }
            });
        }
        const forgot = document.getElementById('parent-forgot');
        if (forgot) {
            forgot.addEventListener('click', () => {
                state.mode = 'reset';
                state.error = '';
                render();
            });
        }
    }

    function bindReset() {
        const form = document.getElementById('parent-reset-form');
        if (form) {
            form.addEventListener('submit', async (e) => {
                e.preventDefault();
                state.busy = true;
                state.error = '';
                render();
                const fd = new FormData(form);
                try {
                    const data = await api('reset_request.php', {
                        method: 'POST',
                        body: JSON.stringify({ name: fd.get('name') }),
                    });
                    state.error = '';
                    state.mode = 'login';
                    alert(data.message || 'Запрос отправлен');
                } catch (err) {
                    state.error = err.message || 'Ошибка';
                    state.mode = 'reset';
                } finally {
                    state.busy = false;
                    render();
                }
            });
        }
        const back = document.getElementById('parent-back-login');
        if (back) {
            back.addEventListener('click', () => {
                state.mode = 'login';
                state.error = '';
                render();
            });
        }
    }

    function bindChangePassword() {
        const form = document.getElementById('parent-change-form');
        if (!form) return;
        form.addEventListener('submit', async (e) => {
            e.preventDefault();
            const fd = new FormData(form);
            const next = String(fd.get('next') || '');
            const next2 = String(fd.get('next2') || '');
            if (next !== next2) {
                state.error = 'Пароли не совпадают';
                render();
                return;
            }
            state.busy = true;
            state.error = '';
            render();
            try {
                await api('change_password.php', {
                    method: 'POST',
                    body: JSON.stringify({
                        currentPassword: fd.get('current'),
                        newPassword: next,
                    }),
                });
                if (state.session) state.session.mustChangePassword = false;
                state.mode = 'app';
                await loadAppData();
            } catch (err) {
                state.error = err.message || 'Ошибка';
                if (err.data && err.data.mustChangePassword) state.mode = 'change';
            } finally {
                state.busy = false;
                render();
            }
        });
    }

    function bindApp() {
        document.querySelectorAll('.parent-tab').forEach((btn) => {
            btn.addEventListener('click', async () => {
                state.tab = btn.getAttribute('data-tab') || 'profile';
                state.error = '';
                render();
                await ensureTabData(state.tab);
                render();
            });
        });
        const logout = document.getElementById('parent-logout');
        if (logout) {
            logout.addEventListener('click', async () => {
                try {
                    await api('logout.php', { method: 'POST', body: '{}' });
                } catch (e) { /* ignore */ }
                state.session = null;
                state.dashboard = null;
                state.attendance = null;
                state.payments = null;
                state.mode = 'login';
                state.error = '';
                render();
            });
        }
        const syncBtn = document.getElementById('parent-sync-btn');
        if (syncBtn) {
            syncBtn.addEventListener('click', async () => {
                state.busy = true;
                render();
                try {
                    await api('sync.php', { method: 'POST', body: JSON.stringify({ force: true }) });
                    state.payments = await api('payments.php');
                    state.attendance = await api('attendance.php');
                } catch (err) {
                    state.error = err.message || 'Синк не удался';
                } finally {
                    state.busy = false;
                    render();
                }
            });
        }
    }

    async function ensureTabData(tab) {
        try {
            if (tab === 'profile' && !state.dashboard) {
                state.dashboard = await api('profile.php');
            }
            if (tab === 'attendance' && !state.attendance) {
                state.attendance = await api('attendance.php');
            }
        } catch (err) {
            if (err.data && err.data.mustChangePassword) {
                state.mode = 'change';
            } else {
                state.error = err.message || 'Ошибка загрузки';
            }
        }
    }

    async function loadAppData() {
        state.dashboard = null;
        state.attendance = null;
        state.payments = null;
        await ensureTabData('profile');
    }

    async function boot() {
        state.mode = 'boot';
        render();
        try {
            const s = await api('session.php');
            if (!s.authenticated) {
                state.mode = 'login';
                render();
                return;
            }
            state.session = s;
            if (s.mustChangePassword) {
                state.mode = 'change';
                render();
                return;
            }
            state.mode = 'app';
            await loadAppData();
            render();
        } catch (err) {
            state.mode = 'login';
            state.error = err.message || '';
            render();
        }
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', boot);
    } else {
        boot();
    }
})();
