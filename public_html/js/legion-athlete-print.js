/**
 * Печать карточки спортсмена на один лист A4.
 * Зависимости: LegionConfig, LegionCore, LegionUI (опционально).
 */
const LegionAthletePrint = {
    PRINT_PROGRESS_LIMIT: 10,
    PENDING_NORMS_LIMIT: 5,

    RANKS_BLURB: 'Ранг — набор нормативов по упражнениям, который показывает общую физическую готовность спортсмена. Чем выше ранг, тем шире и сложнее сданный набор норм.',

    ensureSheet() {
        let el = document.getElementById('athlete-print-sheet');
        if (!el) {
            el = document.createElement('div');
            el.id = 'athlete-print-sheet';
            el.className = 'athlete-print-sheet';
            el.hidden = true;
            el.setAttribute('aria-hidden', 'true');
            document.body.appendChild(el);
        }
        return el;
    },

    getCoachRank(athlete) {
        if (!athlete) return '?';
        if (athlete.coachRank) return athlete.coachRank;
        if (typeof LegionCoachPage !== 'undefined' && Array.isArray(LegionCoachPage.coachSorted)) {
            const idx = LegionCoachPage.coachSorted.findIndex((a) =>
                LegionCore.athletesMatch(a, athlete)
            );
            if (idx >= 0) return idx + 1;
        }
        const group = this.getCoachGroupPool(athlete);
        if (group.length) {
            const scored = group.map((a) => Object.assign({}, a));
            LegionCore.calculateAllRatings(scored);
            const sorted = LegionCore.sortByTotal(scored);
            const idx = sorted.findIndex((a) => LegionCore.athletesMatch(a, athlete));
            if (idx >= 0) return idx + 1;
        }
        return '?';
    },

    getLeagueLabel(athlete) {
        if (!athlete) return '';
        if (typeof LegionCoachPage !== 'undefined' && typeof LegionCoachPage.getElite === 'function') {
            const elite = LegionCoachPage.getElite();
            if (Array.isArray(elite) && elite.includes(athlete.name)) {
                return 'Элита (топ-10 группы)';
            }
            return 'Любители';
        }
        if (LegionCore.isClubTop25(athlete)) {
            return 'Элита Легиона · ТОП-25';
        }
        return '';
    },

    getRankMarks(athlete) {
        return LegionCore.lookupRankMarks(athlete.name, athlete.coachSlug)
            || (Array.isArray(athlete.rankMarks)
                ? LegionCore.normalizeRankMarksValue(athlete.rankMarks)
                : null);
    },

    getPendingNorms(athlete, clubRank, limit) {
        const max = limit || this.PENDING_NORMS_LIMIT;
        if (!clubRank) return [];
        const marks = this.getRankMarks(athlete);
        const progress = LegionCore.getLeagueProgress(marks, clubRank.league);
        return progress.items
            .filter((item) => !item.done)
            .slice(0, max)
            .map((item) => ({
                name: item.name,
                description: item.description || ''
            }));
    },

    buildNormsBar(completed, total) {
        const done = Math.max(0, Number(completed) || 0);
        const all = Math.max(1, Number(total) || 20);
        const pct = Math.min(100, Math.round((done / all) * 100));
        return `
            <div class="athlete-print-bar" role="img" aria-label="${done} из ${all}">
                <div class="athlete-print-bar-track">
                    <div class="athlete-print-bar-fill" style="width:${pct}%"></div>
                </div>
                <div class="athlete-print-bar-meta">${done} / ${all}</div>
            </div>`;
    },

    buildRanksSectionHtml(athlete, clubRank, rankName, leagueShort, norms) {
        if (!clubRank) {
            return `
                <p class="athlete-print-blurb">${LegionCore.escapeHtml(this.RANKS_BLURB)}</p>
                <p class="athlete-print-empty">Данные о рангах пока не загружены</p>`;
        }

        const pending = this.getPendingNorms(athlete, clubRank, this.PENDING_NORMS_LIMIT);
        const isMax = clubRank.league === 1 && clubRank.completed >= clubRank.total;
        const leagueLine = [
            leagueShort,
            norms ? `нормы ${norms}` : ''
        ].filter(Boolean).join(' · ');

        let body = `
            <p class="athlete-print-blurb">${LegionCore.escapeHtml(this.RANKS_BLURB)}</p>
            <div class="athlete-print-rank-head">
                <div class="athlete-print-rank-current">
                    <span class="athlete-print-kicker">Текущий ранг</span>
                    <div class="athlete-print-rank-title">${LegionCore.escapeHtml(rankName)}</div>
                    ${leagueLine ? `<div class="athlete-print-rank-sub">${LegionCore.escapeHtml(leagueLine)}</div>` : ''}
                </div>
                ${this.buildNormsBar(clubRank.completed, clubRank.total)}
            </div>`;

        if (isMax) {
            body += '<p class="athlete-print-next">Максимальное звание достигнуто</p>';
        } else if (!pending.length) {
            body += '<p class="athlete-print-next">Нормы текущей лиги закрыты</p>';
        } else {
            body += '<div class="athlete-print-todo-lead">Ближайшие нормативы к сдаче</div>';
            body += '<ol class="athlete-print-todo-grid">';
            pending.forEach((item, idx) => {
                body += `<li class="athlete-print-todo-card">
                    <span class="athlete-print-todo-num">${idx + 1}</span>
                    <span class="athlete-print-todo-name">${LegionCore.escapeHtml(item.name)}</span>
                    ${item.description
                        ? `<span class="athlete-print-todo-desc">${LegionCore.escapeHtml(item.description)}</span>`
                        : ''}
                </li>`;
            });
            body += '</ol>';
        }

        return body;
    },

    getCoachGroupPool(athlete) {
        const slug = athlete.coachSlug || '';
        const coachName = athlete.coach || '';
        let pool = (LegionCore.state.athletesData || []).filter((a) => {
            if (a.isCoach) return false;
            if (slug && a.coachSlug) return a.coachSlug === slug;
            if (coachName && a.coach) return a.coach === coachName;
            return false;
        });
        if (!pool.length && typeof LegionPilotTraining !== 'undefined') {
            pool = (LegionPilotTraining.athletes || []).filter((a) => !a.isCoach);
        }
        return pool;
    },

    getClubPool() {
        let pool = (LegionCore.state.athletesData || []).filter((a) => !a.isCoach);
        if (!pool.length && typeof LegionPilotTraining !== 'undefined') {
            pool = (LegionPilotTraining.athletes || []).filter((a) => !a.isCoach);
        }
        return pool;
    },

    exercisePlaceInPool(athlete, exKey, pool) {
        const val = Number(athlete[exKey]) || 0;
        if (val <= 0) return '–';
        const nonZero = (pool || []).filter((a) => Number(a[exKey]) > 0);
        const sorted = [...nonZero].sort((a, b) => Number(b[exKey]) - Number(a[exKey]));
        let currentRank = 1;
        let prevResult = null;
        for (let i = 0; i < sorted.length; i++) {
            const result = Number(sorted[i][exKey]);
            if (prevResult !== null && result !== prevResult) {
                currentRank = i + 1;
            }
            prevResult = result;
            if (LegionCore.athletesMatch(sorted[i], athlete)) {
                return currentRank;
            }
        }
        return '–';
    },

    buildResultsRows(athlete) {
        const groupPool = this.getCoachGroupPool(athlete);
        const clubPool = this.getClubPool();
        let rows = '';
        LegionConfig.EXERCISES.forEach((ex) => {
            const result = Number(athlete[ex.key]) || 0;
            const groupPlace = this.exercisePlaceInPool(athlete, ex.key, groupPool);
            const clubPlace = clubPool.length
                ? this.exercisePlaceInPool(athlete, ex.key, clubPool)
                : (result > 0 ? (athlete[ex.key + '_rank'] || '–') : '–');
            rows += `<tr>
                <td class="athlete-print-td-ex">${LegionCore.escapeHtml(ex.label)}</td>
                <td class="athlete-print-td-num">${result > 0 ? result : '–'}</td>
                <td class="athlete-print-td-num">${groupPlace}</td>
                <td class="athlete-print-td-num">${clubPlace}</td>
            </tr>`;
        });
        return rows;
    },

    buildProgressLines(athlete) {
        const items = LegionCore.getAthleteProgressHistory(
            athlete.name,
            athlete.coachSlug,
            this.PRINT_PROGRESS_LIMIT
        );
        if (!items.length) {
            return '<p class="athlete-print-empty">Пока нет записей о прогрессе</p>';
        }
        let html = '<ol class="athlete-print-progress-list">';
        items.forEach((item) => {
            const line = LegionCore.formatProgressHistoryItem(item);
            html += `<li>${line}</li>`;
        });
        html += '</ol>';
        return html;
    },

    absoluteProfileUrl(athlete) {
        const path = LegionCore.athleteProfileUrl(athlete);
        try {
            return new URL(path, window.location.origin).href;
        } catch (e) {
            return window.location.origin + path;
        }
    },

    /** Реальное загруженное фото — не дефолтный аватар и не SVG-заглушка. */
    resolvePrintPhoto(athlete) {
        if (!athlete) return '';
        if (athlete.hasPhoto === false) return '';

        const raw = String(athlete.photo || '').trim();
        if (!raw) return '';
        if (typeof LegionPilotPhotos !== 'undefined' && LegionPilotPhotos.isPlaceholderPhoto) {
            if (LegionPilotPhotos.isPlaceholderPhoto(raw)) return '';
        } else {
            if (/^data:/i.test(raw)) return '';
            if (/default_avatar\.php/i.test(raw)) return '';
            if (/\/images\/pilot-avatars\/avatar-\d+/i.test(raw)) return '';
            if (raw.indexOf('👤') !== -1) return '';
        }

        if (athlete.hasPhoto === true) {
            if (raw.startsWith('http') || raw.startsWith('/')) return raw;
            return '';
        }

        if (raw.startsWith('http') || raw.startsWith('/')) return raw;
        return '';
    },

    qrImageUrl(data) {
        return 'https://api.qrserver.com/v1/create-qr-code/?size=150x150&margin=8&data='
            + encodeURIComponent(data);
    },

    buildSheetHtml(athlete) {
        const name = athlete.name || '';
        const slug = athlete.coachSlug || '';
        const coachName = athlete.coach || (slug && LegionConfig.getCoach && LegionConfig.getCoach(slug)
            ? LegionConfig.getCoach(slug).name
            : '') || '';
        const photoSrc = this.resolvePrintPhoto(athlete);
        const clubRank = LegionCore.getClubRank(name, slug);
        const meta = clubRank && LegionConfig.LEAGUE_META
            ? (LegionConfig.LEAGUE_META[clubRank.league] || {})
            : {};
        const rankName = clubRank
            ? (clubRank.rankName || 'Начало пути')
            : '—';
        const leagueShort = clubRank
            ? (meta.short || meta.label || '')
            : '';
        const norms = clubRank
            ? `${clubRank.completed}/${clubRank.total}`
            : '—';
        const leagueBadge = this.getLeagueLabel(athlete);
        const coachRank = this.getCoachRank(athlete);
        const overallRank = LegionCore.getClubOverallRank(athlete);
        const dateStr = new Date().toLocaleDateString('ru-RU', {
            day: 'numeric',
            month: 'long',
            year: 'numeric'
        });
        const profileUrl = this.absoluteProfileUrl(athlete);
        const qrSrc = this.qrImageUrl(profileUrl);
        const heroClass = photoSrc
            ? 'athlete-print-hero'
            : 'athlete-print-hero athlete-print-hero--nophoto';
        const photoHtml = photoSrc
            ? `<div class="athlete-print-photo-wrap">
                        <img class="athlete-print-photo" src="${LegionCore.escapeHtmlAttr(photoSrc)}" alt="" width="120" height="120">
                    </div>`
            : '';

        return `
            <div class="athlete-print-inner">
                <header class="athlete-print-header">
                    <div class="athlete-print-brand">
                        <img class="athlete-print-logo" src="/images/legion-logo.png" alt="" width="40" height="40">
                        <div>
                            <div class="athlete-print-brand-name">Легион Силы</div>
                            <div class="athlete-print-brand-sub">Карточка спортсмена</div>
                        </div>
                    </div>
                    <div class="athlete-print-date">${LegionCore.escapeHtml(dateStr)}</div>
                </header>

                <section class="${heroClass}">
                    ${photoHtml}
                    <div class="athlete-print-hero-main">
                        <h1 class="athlete-print-name">${LegionCore.escapeHtml(name)}</h1>
                        <p class="athlete-print-meta">
                            ${coachName ? `Группа: <strong>${LegionCore.escapeHtml(coachName)}</strong>` : ''}
                            ${leagueBadge ? ` · ${LegionCore.escapeHtml(leagueBadge)}` : ''}
                        </p>
                        <div class="athlete-print-stat-row">
                            <div class="athlete-print-stat">
                                <span class="athlete-print-stat-label">У тренера</span>
                                <span class="athlete-print-stat-value">${coachRank}</span>
                            </div>
                            <div class="athlete-print-stat">
                                <span class="athlete-print-stat-label">В клубе</span>
                                <span class="athlete-print-stat-value">${overallRank}</span>
                            </div>
                            <div class="athlete-print-stat athlete-print-stat--wide">
                                <span class="athlete-print-stat-label">Ранг</span>
                                <span class="athlete-print-stat-value athlete-print-stat-value--text">${LegionCore.escapeHtml(rankName)}</span>
                            </div>
                        </div>
                    </div>
                </section>

                <section class="athlete-print-panel athlete-print-section athlete-print-section--ranks">
                    <h2 class="athlete-print-h"><span>Ранги</span></h2>
                    ${this.buildRanksSectionHtml(athlete, clubRank, rankName, leagueShort, norms)}
                </section>

                <section class="athlete-print-cols">
                    <div class="athlete-print-panel athlete-print-col athlete-print-col--results">
                        <h2 class="athlete-print-h"><span>Результаты</span></h2>
                        <table class="athlete-print-table">
                            <thead>
                                <tr>
                                    <th>Упражнение</th>
                                    <th>Результат</th>
                                    <th>В группе</th>
                                    <th>В клубе</th>
                                </tr>
                            </thead>
                            <tbody>${this.buildResultsRows(athlete)}</tbody>
                        </table>
                    </div>
                    <div class="athlete-print-panel athlete-print-col athlete-print-col--progress">
                        <h2 class="athlete-print-h"><span>Прогресс</span></h2>
                        <p class="athlete-print-col-note">10 последних улучшений</p>
                        ${this.buildProgressLines(athlete)}
                    </div>
                </section>

                <footer class="athlete-print-footer">
                    <div class="athlete-print-footer-text">
                        <div class="athlete-print-site">легион-силы.рф</div>
                        <div class="athlete-print-qr-hint">Сканируйте QR — полная карточка онлайн</div>
                    </div>
                    <div class="athlete-print-qr">
                        <img class="athlete-print-qr-img" src="${LegionCore.escapeHtmlAttr(qrSrc)}" alt="QR" width="112" height="112" decoding="async">
                    </div>
                </footer>
            </div>`;
    },

    waitForImages(root) {
        const imgs = Array.from(root.querySelectorAll('img'));
        if (!imgs.length) return Promise.resolve();
        return Promise.all(imgs.map((img) => {
            if (img.complete && img.naturalWidth > 0) return Promise.resolve();
            return new Promise((resolve) => {
                const done = () => resolve();
                img.addEventListener('load', done, { once: true });
                img.addEventListener('error', done, { once: true });
                window.setTimeout(done, 4000);
            });
        }));
    },

    async printAthleteCard(athlete) {
        return this.printAthleteCards(athlete ? [athlete] : []);
    },

    async printAthleteCards(athletes) {
        const list = (athletes || []).filter((a) => a && !a.isCoach);
        if (!list.length) {
            alert('Нет данных спортсмена для печати');
            return;
        }
        const sheet = this.ensureSheet();
        sheet.innerHTML = list.map((athlete, idx) => {
            const pageClass = idx < list.length - 1
                ? 'athlete-print-page athlete-print-page--break'
                : 'athlete-print-page';
            return `<div class="${pageClass}">${this.buildSheetHtml(athlete)}</div>`;
        }).join('');
        sheet.hidden = false;
        sheet.setAttribute('aria-hidden', 'false');
        document.body.classList.add('athlete-print-active');

        try {
            await this.waitForImages(sheet);
            const cleanup = () => {
                document.body.classList.remove('athlete-print-active');
                sheet.hidden = true;
                sheet.setAttribute('aria-hidden', 'true');
                window.removeEventListener('afterprint', cleanup);
            };
            window.addEventListener('afterprint', cleanup);
            window.print();
            window.setTimeout(cleanup, 1500);
        } catch (e) {
            document.body.classList.remove('athlete-print-active');
            sheet.hidden = true;
            console.warn('Печать карточки:', e);
        }
    },

    bindProfileButton(athlete) {
        const btn = document.getElementById('athlete-profile-print-btn');
        if (!btn || !athlete) return;
        btn.hidden = false;
        btn.onclick = (e) => {
            e.preventDefault();
            this.printAthleteCard(athlete);
        };
    }
};
