/**
 * Суперадмин → вкладка МойКласс: Google за день → связки → занос.
 */
const LegionAdminMoyklass = {
    coaches: [],
    coach: '',
    date: '',
    scan: null,
    payChoices: {},
    busy: false,
    saleManager: { id: 201865, name: 'Камила Марьина' },

    async init() {
        const root = document.getElementById('admin-panel-moyklass');
        if (!root) return;

        document.getElementById('admin-mk-scan')?.addEventListener('click', () => this.scanDay());
        document.getElementById('admin-mk-export')?.addEventListener('click', () => this.exportDay());
        document.getElementById('admin-mk-save-class')?.addEventListener('click', () => this.saveClassId());
        document.getElementById('admin-mk-coach')?.addEventListener('change', (e) => {
            this.coach = e.target.value || '';
            this.scan = null;
            this.payChoices = {};
            this.syncClassIdInput();
            this.renderJournal();
            this.updateExportBtn();
        });
        document.getElementById('admin-mk-date')?.addEventListener('change', (e) => {
            this.date = e.target.value || '';
            // Дата не должна быть нужна, чтобы увидеть список тренеров —
            // на всякий случай подгружаем мету, если ещё пусто
            if (!this.coaches.length) {
                this.ensureMeta().catch(() => {});
            }
        });
        document.getElementById('admin-mk-coach')?.addEventListener('focus', () => {
            if (!this.coaches.length) {
                this.ensureMeta().catch(() => {});
            }
        });

        const journal = document.getElementById('admin-mk-journal');
        journal?.addEventListener('change', (e) => {
            const pay = e.target.closest?.('[data-mk-pay]');
            if (pay) {
                this.payChoices[pay.getAttribute('data-mk-pay') || ''] = String(pay.value || '');
                this.updateExportBtn();
                return;
            }
        });
        journal?.addEventListener('click', (e) => {
            const linkBtn = e.target.closest?.('[data-mk-link-uid]');
            if (linkBtn) {
                e.preventDefault();
                const name = linkBtn.getAttribute('data-mk-link-name') || '';
                const uid = Number(linkBtn.getAttribute('data-mk-link-uid') || 0);
                if (name && uid > 0) this.linkUser(name, uid, linkBtn);
                return;
            }
            const bindBtn = e.target.closest?.('[data-mk-bind]');
            if (bindBtn) {
                e.preventDefault();
                const name = bindBtn.getAttribute('data-mk-bind') || '';
                const row = bindBtn.closest('[data-mk-row]');
                const uid = this.readBindUserId(row);
                if (name && uid > 0) this.linkUser(name, uid, bindBtn);
                else this.setStatus('Введите ID клиента из МойКласс или выберите из поиска', 'error');
                return;
            }
            const lookupBtn = e.target.closest?.('[data-mk-lookup-id]');
            if (lookupBtn) {
                e.preventDefault();
                const row = lookupBtn.closest('[data-mk-row]');
                this.lookupUserId(row, lookupBtn);
                return;
            }
            const sug = e.target.closest?.('[data-mk-suggest-uid]');
            if (sug) {
                e.preventDefault();
                const row = sug.closest('[data-mk-row]');
                const uid = Number(sug.getAttribute('data-mk-suggest-uid') || 0);
                const label = sug.getAttribute('data-mk-suggest-name') || sug.textContent || '';
                const search = row?.querySelector('[data-mk-search]');
                const uidInput = row?.querySelector('[data-mk-uid]');
                const idManual = row?.querySelector('[data-mk-id-input]');
                if (search) search.value = label;
                if (uidInput) uidInput.value = String(uid);
                if (idManual && uid > 0) idManual.value = String(uid);
                const box = row?.querySelector('[data-mk-suggest]');
                if (box) box.hidden = true;
            }
        });
        journal?.addEventListener('input', (e) => {
            const idInput = e.target.closest?.('[data-mk-id-input]');
            if (idInput) {
                const row = idInput.closest('[data-mk-row]');
                const uidInput = row?.querySelector('[data-mk-uid]');
                const n = Number(String(idInput.value || '').replace(/\D/g, '')) || 0;
                if (uidInput) uidInput.value = n > 0 ? String(n) : '';
                return;
            }
            const search = e.target.closest?.('[data-mk-search]');
            if (!search) return;
            const row = search.closest('[data-mk-row]');
            const uidInput = row?.querySelector('[data-mk-uid]');
            if (uidInput) uidInput.value = '';
            const idManual = row?.querySelector('[data-mk-id-input]');
            if (idManual && /^\d+$/.test(String(search.value || '').trim())) {
                idManual.value = String(search.value).trim();
            }
            this.fillSuggest(row, search.value);
        });

        // Сразу грузим тренеров и сегодняшнюю дату — не ждать клика/даты
        const sel = document.getElementById('admin-mk-coach');
        if (sel && !sel.options.length) {
            sel.innerHTML = '<option value="">Загрузка тренеров…</option>';
        }
        const dateEl = document.getElementById('admin-mk-date');
        if (dateEl && !dateEl.value) {
            dateEl.value = this.todayIso();
            this.date = dateEl.value;
        }
        this.ensureMeta().catch((err) => {
            this.setStatus(err.message || 'Не удалось загрузить список тренеров', 'error');
        });
    },

    async ensureMeta() {
        if (this._metaPromise) return this._metaPromise;
        if (this.coaches.length) return;
        this._metaPromise = (async () => {
            const data = await this.api({ action: 'coaches' });
            this.coaches = data.coaches || [];
            this.coach = data.defaultCoach || (this.coaches.find((c) => c.ready) || this.coaches[0] || {}).slug || 'kasatkin';
            this.date = data.today || this.todayIso();
            if (data.saleManager && data.saleManager.id) {
                this.saleManager = data.saleManager;
            }
            this.renderCoachSelect();
            this.syncClassIdInput();
            this.renderManagerLabel();
            const dateEl = document.getElementById('admin-mk-date');
            if (dateEl) dateEl.value = this.date;
        })();
        try {
            await this._metaPromise;
        } finally {
            this._metaPromise = null;
        }
    },

    renderManagerLabel() {
        const el = document.getElementById('admin-mk-manager-label');
        if (!el) return;
        const name = (this.saleManager && this.saleManager.name) || 'Камила Марьина';
        const id = (this.saleManager && this.saleManager.id) || 201865;
        el.textContent = `${name} (${id})`;
    },

    syncClassIdInput() {
        const el = document.getElementById('admin-mk-class-id');
        if (!el) return;
        const c = this.coaches.find((x) => x.slug === this.coach);
        el.value = c && c.classId > 0 ? String(c.classId) : '';
    },

    async saveClassId() {
        if (this.busy) return;
        await this.ensureMeta();
        this.coach = (document.getElementById('admin-mk-coach') || {}).value || this.coach;
        const raw = (document.getElementById('admin-mk-class-id') || {}).value || '';
        const classId = Number(String(raw).replace(/\D/g, '')) || 0;
        this.busy = true;
        this.setStatus('Сохраняем classId группы…');
        try {
            const data = await this.api({
                action: 'save_class',
                coach: this.coach,
                classId,
            });
            if (Array.isArray(data.coaches)) this.coaches = data.coaches;
            this.renderCoachSelect();
            this.syncClassIdInput();
            this.setStatus(data.message || 'Группа сохранена', 'ok');
        } catch (err) {
            this.setStatus(err.message || 'Не удалось сохранить classId', 'error');
        } finally {
            this.busy = false;
            this.updateExportBtn();
        }
    },

    renderCoachSelect() {
        const sel = document.getElementById('admin-mk-coach');
        if (!sel) return;
        // Всех тренеров можно выбрать сразу (classId/связки); скан без таблицы — ошибка отдельно
        sel.innerHTML = this.coaches.map((c) => {
            let label = c.name || c.slug;
            if (c.classId > 0) {
                label += ` · classId ${c.classId}`;
            } else if (!c.ready) {
                label += ` — ${c.hint || 'нет таблицы'}`;
            } else if (c.hint) {
                label += ` (${c.hint})`;
            }
            const selected = c.slug === this.coach ? ' selected' : '';
            return `<option value="${this.escAttr(c.slug)}"${selected}>${this.esc(label)}</option>`;
        }).join('') || '<option value="">Нет тренеров</option>';
        if (this.coach) {
            sel.value = this.coach;
        }
        this.syncClassIdInput();
    },

    readBindUserId(row) {
        if (!row) return 0;
        const hidden = Number(row.querySelector('[data-mk-uid]')?.value || 0) || 0;
        if (hidden > 0) return hidden;
        const manual = Number(String(row.querySelector('[data-mk-id-input]')?.value || '').replace(/\D/g, '')) || 0;
        return manual > 0 ? manual : 0;
    },

    async lookupUserId(row, btn) {
        const uid = this.readBindUserId(row);
        if (uid <= 0) {
            this.setStatus('Введите числовой ID клиента из карточки МойКласс', 'error');
            return;
        }
        if (btn) btn.disabled = true;
        try {
            const data = await this.api({ action: 'get_user', userId: uid, coach: this.coach });
            const u = data.user || {};
            const label = u.fullName || u.name || ('#' + uid);
            const search = row.querySelector('[data-mk-search]');
            const uidInput = row.querySelector('[data-mk-uid]');
            const idManual = row.querySelector('[data-mk-id-input]');
            if (search) search.value = label;
            if (uidInput) uidInput.value = String(uid);
            if (idManual) idManual.value = String(uid);
            this.setStatus(`Найден в MK: ${label} (#${uid})`, 'ok');
        } catch (err) {
            this.setStatus(err.message || 'Ученик не найден', 'error');
        } finally {
            if (btn) btn.disabled = false;
        }
    },

    todayIso() {
        const d = new Date();
        const m = String(d.getMonth() + 1).padStart(2, '0');
        const day = String(d.getDate()).padStart(2, '0');
        return `${d.getFullYear()}-${m}-${day}`;
    },

    async api(body) {
        const resp = await fetch('/api/admin/moyklass.php', {
            method: 'POST',
            credentials: 'same-origin',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body || {}),
        });
        const data = await resp.json().catch(() => ({}));
        if (!resp.ok) throw new Error(data.error || 'Ошибка API');
        return data;
    },

    setStatus(msg, kind) {
        const el = document.getElementById('admin-mk-status');
        if (!el) return;
        el.hidden = !msg;
        el.textContent = msg || '';
        el.className = 'admin-status' + (kind ? ` admin-status--${kind}` : '');
    },

    currentCoachReady() {
        const c = this.coaches.find((x) => x.slug === this.coach);
        return !!(c && c.ready);
    },

    async scanDay() {
        if (this.busy) return;
        await this.ensureMeta();
        this.coach = (document.getElementById('admin-mk-coach') || {}).value || this.coach;
        this.date = (document.getElementById('admin-mk-date') || {}).value || this.date;
        if (!this.currentCoachReady()) {
            this.setStatus('Этот тренер ещё не подключён (нужны Google + MK)', 'error');
            return;
        }
        this.busy = true;
        this.setStatus('Сканируем Google и сверяем с МойКласс…');
        this.payChoices = {};
        try {
            const data = await this.api({
                action: 'scan',
                coach: this.coach,
                date: this.date,
            });
            this.scan = data.moyklass || null;
            this.seedPayChoices();
            this.renderJournal();
            this.updateExportBtn();
            this.setStatus((this.scan && this.scan.message) || 'Скан готов', this.scan && this.scan.ready > 0 ? 'ok' : 'error');
        } catch (err) {
            this.scan = null;
            this.renderJournal();
            this.setStatus(err.message || 'Ошибка скана', 'error');
        } finally {
            this.busy = false;
            this.updateExportBtn();
        }
    },

    seedPayChoices() {
        const rows = (this.scan && this.scan.results) || [];
        rows.forEach((r) => {
            if (!r || !r.name) return;
            if (this.payChoices[r.name]) return;
            // Автоподстановка оплаты только когда в MK реально нечего списывать.
            // Иначе «650» из таблицы на живом АБ уходит в лишнюю продажу → API error.
            if (!r.needPayment) {
                this.payChoices[r.name] = '';
                return;
            }
            if (r.suggestedDebt) {
                this.payChoices[r.name] = 'debt';
            } else if (r.suggestedSubscriptionId) {
                this.payChoices[r.name] = String(r.suggestedSubscriptionId);
            }
        });
    },

    collectPayments() {
        const rows = (this.scan && this.scan.results) || [];
        const payments = [];
        const missingPay = [];
        const names = [];
        rows.forEach((r) => {
            if (!r || r.status !== 'ready') return;
            const name = String(r.name || '').trim();
            if (!name) return;
            names.push(name);
            const choice = String(this.payChoices[name] || '');
            if (!choice) {
                if (r.needPayment) missingPay.push(name);
                return;
            }
            if (choice === 'debt') {
                payments.push({ name, debt: true, subscriptionId: 0 });
            } else {
                const sid = Number(choice) || 0;
                if (sid > 0) payments.push({ name, subscriptionId: sid, debt: false });
                else if (r.needPayment) missingPay.push(name);
            }
        });
        return { payments, missingPay, names };
    },

    updateExportBtn() {
        const btn = document.getElementById('admin-mk-export');
        if (!btn) return;
        const ready = this.scan && Number(this.scan.ready) > 0 ? Number(this.scan.ready) : 0;
        const { missingPay } = this.collectPayments();
        const needLink = this.scan && Number(this.scan.needLink) > 0 ? Number(this.scan.needLink) : 0;
        btn.disabled = this.busy || ready <= 0 || missingPay.length > 0 || needLink > 0;
        if (needLink > 0) btn.textContent = `Сначала подвяжите (${needLink})`;
        else if (missingPay.length) btn.textContent = `Выберите оплату (${missingPay.length})`;
        else if (ready > 0) btn.textContent = `Занести в МойКласс (${ready})`;
        else btn.textContent = 'Занести в МойКласс';
    },

    paySelectHtml(row, types) {
        const name = String(row.name || '');
        const need = !!row.needPayment;
        const choice = String(this.payChoices[name] != null ? this.payChoices[name] : '');
        const withId = (types || []).filter((t) => Number(t && t.id) > 0);
        const opts = withId.map((t) => {
            const id = String(t.id);
            const label = t.label || t.name || `${t.price}₽`;
            const selected = choice === id ? ' selected' : '';
            return `<option value="${this.escAttr(id)}"${selected}>${this.esc(label)}</option>`;
        }).join('');
        const placeholder = need ? '— выберите оплату —' : '— списать с абонемента —';
        return `
            <label class="admin-mk-pay-wrap">
                <span>${need ? 'Оплата' : 'Оплата (опц.)'}</span>
                <select class="admin-mk-pay" data-mk-pay="${this.escAttr(name)}">
                    <option value=""${!choice ? ' selected' : ''}>${this.esc(placeholder)}</option>
                    ${opts}
                    <option value="debt"${choice === 'debt' ? ' selected' : ''}>Д (долг / без продажи)</option>
                </select>
            </label>`;
    },

    bindHtml(row) {
        const name = String(row.name || '');
        const cands = Array.isArray(row.candidates) ? row.candidates : [];
        let candBlock = '';
        if (cands.length) {
            candBlock = `<div class="admin-mk-candidates">${cands.slice(0, 8).map((c) => {
                const full = c.fullName || c.name || ('#' + c.id);
                return `<div class="admin-mk-cand">
                    <strong>${this.esc(full)}</strong>
                    <button type="button" class="admin-btn admin-btn--primary admin-btn--small"
                        data-mk-link-name="${this.escAttr(name)}"
                        data-mk-link-uid="${this.escAttr(String(c.id))}">Да, это он</button>
                </div>`;
            }).join('')}</div>`;
        }
        return `
            <div class="admin-mk-bind-wrap">
                <span>Поиск по ФИО или ввод ID клиента MK</span>
                <input type="search" class="admin-mk-search" data-mk-search placeholder="ФИО или ID…" autocomplete="off">
                <div class="admin-mk-id-row">
                    <input type="number" class="admin-mk-id-input" data-mk-id-input min="1" step="1" placeholder="ID клиента (из карточки MK)">
                    <button type="button" class="admin-btn admin-btn--small" data-mk-lookup-id>Проверить ID</button>
                </div>
                <input type="hidden" data-mk-uid value="">
                <div class="admin-mk-suggest" data-mk-suggest hidden></div>
                <button type="button" class="admin-btn admin-btn--primary admin-btn--small" data-mk-bind="${this.escAttr(name)}">Сохранить связку</button>
            </div>
            ${candBlock}`;
    },

    async fillSuggest(row, query) {
        const box = row?.querySelector('[data-mk-suggest]');
        if (!box) return;
        const q = String(query || '').trim();
        if (q.length < 2 && !/^\d{3,}$/.test(q)) {
            box.hidden = true;
            box.innerHTML = '';
            return;
        }
        try {
            const data = await this.api({ action: 'search_users', q, coach: this.coach });
            const users = data.users || [];
            if (!users.length) {
                box.hidden = false;
                box.innerHTML = '<div class="admin-note" style="padding:8px">Никого не найдено — введите ID вручную</div>';
                return;
            }
            box.hidden = false;
            box.innerHTML = users.map((u) => {
                const label = u.fullName || u.name || ('#' + u.id);
                const tag = u.enrolled ? ' · в группе' : '';
                return `<button type="button" data-mk-suggest-uid="${this.escAttr(String(u.id))}" data-mk-suggest-name="${this.escAttr(label)}">${this.esc(label)} · #${this.esc(String(u.id))}${this.esc(tag)}</button>`;
            }).join('');
        } catch (err) {
            box.hidden = false;
            box.innerHTML = `<div class="admin-error" style="padding:8px">${this.esc(err.message || 'Ошибка поиска')}</div>`;
        }
    },

    renderJournal() {
        const box = document.getElementById('admin-mk-journal');
        const summary = document.getElementById('admin-mk-summary');
        if (!box) return;
        if (!this.scan) {
            if (summary) summary.textContent = '';
            box.innerHTML = '<p class="admin-note">Выберите тренера и дату, затем «Сканировать Google».</p>';
            return;
        }
        const mk = this.scan;
        const rows = mk.results || [];
        const lesson = (mk.lesson && mk.lesson.label) || `classId ${mk.classId || '—'}`;
        if (summary) {
            summary.textContent = `${mk.date || this.date} · к заносу ${mk.ready || 0}`
                + (mk.needPay ? `, нужна оплата ${mk.needPay}` : '')
                + (mk.needLink ? `, подвязать ${mk.needLink}` : '')
                + (mk.already ? `, уже в MK ${mk.already}` : '')
                + `, проблем ${mk.missing || 0} · ${lesson}`
                + (mk.source ? ` · источник: ${mk.source}` : '');
        }
        if (!rows.length) {
            box.innerHTML = '<p class="admin-note">Пусто</p>';
            return;
        }
        const types = mk.paymentTypes || [];
        box.innerHTML = rows.map((r) => {
            const ok = r.status === 'ready';
            const was = r.status === 'already';
            const isErr = r.status === 'error';
            const isVisit = r.status === 'visit';
            const needLink = r.status === 'needs_confirm' || r.status === 'ambiguous'
                || r.status === 'not_found' || r.status === 'mk_pending';
            let cls = 'admin-mk-row is-bad';
            let badge = 'нельзя';
            if (isVisit) {
                cls = 'admin-mk-row is-done';
                badge = 'отмечен';
            } else if (isErr) {
                cls = 'admin-mk-row is-bad';
                badge = 'ошибка API';
            } else if (ok && r.needPayment) {
                cls = 'admin-mk-row is-need';
                badge = 'нужна оплата';
            } else if (ok) {
                cls = 'admin-mk-row is-ready';
                badge = r.willCreateRecord ? 'добавим + отметим' : 'абонемент / готов';
            } else if (was) {
                cls = 'admin-mk-row is-done';
                badge = 'уже отмечен';
            } else if (r.status === 'mk_pending') {
                cls = 'admin-mk-row is-need';
                badge = 'MK позже';
            } else if (needLink) {
                cls = 'admin-mk-row is-need';
                badge = r.status === 'not_found' ? 'нет связки' : 'это он?';
            }
            const sheet = r.sheetMark ? `Таблица: ${r.sheetMark}` : '';
            const mkName = r.mkName
                ? (`MK: ${r.mkName}${r.userId ? ' #' + r.userId : ''}`)
                : (r.userId ? `MK #${r.userId}` : '');
            let actions = `<span class="admin-tag">${this.esc(badge)}</span>`;
            if (ok) actions += this.paySelectHtml(r, types);
            if (r.status === 'needs_confirm' || r.status === 'ambiguous'
                || r.status === 'not_found' || r.status === 'mk_pending') {
                actions = `<span class="admin-tag admin-tag--warn">${this.esc(badge)}</span>` + this.bindHtml(r);
            }
            return `
                <div class="${cls}" data-mk-row="${this.escAttr(r.name || '')}">
                    <div class="admin-mk-row-top">
                        <strong>${this.esc(r.name || '')}</strong>
                        <span class="admin-tag">${this.esc(badge)}</span>
                    </div>
                    <div class="admin-mk-row-msg">${this.esc(r.message || '')}</div>
                    ${(sheet || mkName) ? `<div class="admin-mk-row-msg">${this.esc([sheet, mkName].filter(Boolean).join(' · '))}</div>` : ''}
                    <div class="admin-mk-row-actions">${actions}</div>
                </div>`;
        }).join('');
    },

    async linkUser(name, userId, btn) {
        if (this.busy) return;
        this.busy = true;
        if (btn) btn.disabled = true;
        this.setStatus(`Сохраняем связку: ${name} → #${userId}…`);
        try {
            const data = await this.api({
                action: 'link',
                coach: this.coach,
                date: this.date,
                name,
                userId,
                withScan: true,
            });
            if (data.moyklass) {
                this.scan = data.moyklass;
                this.seedPayChoices();
                this.renderJournal();
            }
            this.setStatus(data.message || 'Связка сохранена', 'ok');
            this.updateExportBtn();
        } catch (err) {
            this.setStatus(err.message || 'Не удалось сохранить связку', 'error');
            if (btn) btn.disabled = false;
        } finally {
            this.busy = false;
            this.updateExportBtn();
        }
    },

    async exportDay() {
        if (this.busy || !this.scan) return;
        const { payments, missingPay, names } = this.collectPayments();
        if (missingPay.length) {
            this.setStatus('Выберите оплату: ' + missingPay.slice(0, 5).join(', '), 'error');
            this.updateExportBtn();
            return;
        }
        if (!names.length) {
            this.setStatus('Некого заносить', 'error');
            return;
        }
        this.busy = true;
        this.setStatus('Заносим в МойКласс…');
        this.updateExportBtn();
        try {
            const data = await this.api({
                action: 'export',
                coach: this.coach,
                date: this.date,
                payments,
                names,
            });
            const mk = data.moyklass || {};
            const ok = !!(mk.ok || mk.done || mk.marked > 0);
            const errs = Number(mk.errors || 0);
            this.setStatus(mk.message || (ok ? 'Готово' : 'С ошибками'), (ok && errs === 0) ? 'ok' : 'error');
            // Показать результат заноса (с текстом API-ошибок), не затирая ресканом
            if (Array.isArray(mk.results) && mk.results.length) {
                const stillReady = mk.results.filter((r) => r && r.status === 'ready').length;
                this.scan = Object.assign({}, this.scan || {}, mk, {
                    results: mk.results,
                    ready: stillReady,
                    paymentTypes: (this.scan && this.scan.paymentTypes) || mk.paymentTypes || [],
                });
                this.renderJournal();
                this.busy = false;
                this.updateExportBtn();
                return;
            }
            await this.scanDay();
        } catch (err) {
            this.setStatus(err.message || 'Ошибка заноса', 'error');
            this.busy = false;
            this.updateExportBtn();
        }
    },

    esc(value) {
        return String(value)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
    },

    escAttr(value) {
        return this.esc(value).replace(/'/g, '&#39;');
    },
};

window.LegionAdminMoyklass = LegionAdminMoyklass;
document.addEventListener('DOMContentLoaded', () => LegionAdminMoyklass.init());
