/**
 * Фото спортсменов: загруженные и дефолтные аватары (10 иконок).
 */
const LegionPilotPhotos = {
    avatarCount: 10,

    emojiByIndex: ['🏋️', '🏃', '🥊', '🤸', '🏊', '🚴', '🤼', '🏹', '⛷️', '🥋'],

    normalizeName(name) {
        if (typeof LegionCore !== 'undefined' && LegionCore.normalizePersonName) {
            return LegionCore.normalizePersonName(name);
        }
        return String(name || '').replace(/\u00a0/g, ' ').trim().replace(/\s+/g, ' ');
    },

    avatarIndexFor(athleteOrName) {
        if (athleteOrName && typeof athleteOrName === 'object') {
            const idx = parseInt(athleteOrName.avatarIndex, 10);
            if (!Number.isNaN(idx) && idx >= 1 && idx <= this.avatarCount) {
                return idx;
            }
            athleteOrName = athleteOrName.name;
        }
        const norm = this.normalizeName(athleteOrName);
        if (!norm) return 1;
        let hash = 0;
        for (let i = 0; i < norm.length; i++) {
            hash = ((hash << 5) - hash) + norm.charCodeAt(i);
            hash |= 0;
        }
        if (hash < 0) hash = -hash;
        return (hash % this.avatarCount) + 1;
    },

    emojiFor(athleteOrName) {
        const idx = this.avatarIndexFor(athleteOrName);
        return this.emojiByIndex[idx - 1] || '🏅';
    },

    avatarUrlForIndex(index) {
        let idx = parseInt(index, 10);
        if (Number.isNaN(idx) || idx < 1) idx = 1;
        if (idx > this.avatarCount) idx = this.avatarCount;
        const n = idx < 10 ? '0' + idx : String(idx);
        return '/images/pilot-avatars/avatar-' + n + '.png';
    },

    isPlaceholderPhoto(photo) {
        const raw = String(photo || '').trim();
        if (!raw) return true;
        if (/^data:image\/svg/i.test(raw)) return true;
        if (/default_avatar\.php/i.test(raw)) return true;
        if (/\/images\/pilot-avatars\/avatar-\d+/i.test(raw)) return true;
        if (raw.indexOf('👤') !== -1) return true;
        return false;
    },

    isRealPhotoUrl(photo) {
        const raw = String(photo || '').trim();
        if (!raw || this.isPlaceholderPhoto(raw)) return false;
        if (/^https?:\/\//i.test(raw) || raw.startsWith('/')) return true;
        if (/^data:image\/(jpeg|jpg|png|webp)/i.test(raw)) return true;
        return false;
    },

    photoSrc(athlete) {
        if (!athlete || typeof athlete !== 'object') {
            return this.avatarUrlForIndex(1);
        }
        if (athlete.hasPhoto === false) {
            return this.avatarUrlForIndex(this.avatarIndexFor(athlete));
        }
        if (this.isRealPhotoUrl(athlete.photo)) {
            return String(athlete.photo).trim();
        }
        return this.avatarUrlForIndex(this.avatarIndexFor(athlete));
    },

    resolveUrl(athleteOrName, storedPhoto) {
        if (athleteOrName && typeof athleteOrName === 'object') {
            return this.photoSrc(athleteOrName);
        }
        const raw = String(storedPhoto || '').trim();
        if (this.isRealPhotoUrl(raw)) {
            if (/^https?:\/\//i.test(raw) || raw.startsWith('/') || raw.startsWith('data:')) return raw;
            return '/' + raw.replace(/^\/+/, '');
        }
        return this.avatarUrlForIndex(this.avatarIndexFor(athleteOrName));
    },

    isInlinePhoto(url) {
        return /^data:image\//i.test(String(url || ''));
    },

    withCacheBust(url, bust) {
        const raw = String(url || '');
        if (!bust || this.isInlinePhoto(raw)) return raw;
        const sep = raw.includes('?') ? '&' : '?';
        return `${raw}${sep}v=${encodeURIComponent(bust)}`;
    },

    slotHtml(athlete, bust, className, escAttr) {
        const esc = typeof escAttr === 'function' ? escAttr : (v) => String(v || '');
        const cls = className || 'pilot-photo-img';
        const src = this.withCacheBust(this.photoSrc(athlete), bust);
        const sizeClass = cls.indexOf('row') !== -1 ? 'pilot-avatar-slot--row' : 'pilot-avatar-slot--card';
        return `<span class="pilot-avatar-slot ${sizeClass}">` +
            `<img src="${esc(src)}" alt="" class="${cls}" loading="lazy" decoding="async" onerror="if(window.LegionPilotPhotos)LegionPilotPhotos.onImgError(this)">` +
            `</span>`;
    },

    onImgError(img) {
        if (!img || !img.classList) return;
        img.classList.add('is-broken');
        if (img.dataset.avatarFallback) return;
        img.dataset.avatarFallback = '1';
        img.src = this.avatarUrlForIndex(1);
    }
};
