(function() {
  const cfg = window.__ltv || {};
  const COACH = cfg.coachSlug || "kasatkin";
  const COACH_NAME = cfg.coachName || "\u041A\u0430\u0441\u0430\u0442\u043A\u0438\u043D";
  const POLL_MS = 2e3;
  const CELEB_MS = 3500;
  const CELEB_RANK_MS = 7200;
  const BRONZE_RANK_IMG_BASE = "/images/ranks/bronze/";
  const FLASH_MS = 2400;
  const PLACE_UP_HOLD_MS = 1500;
  const FOCUS_SLIDE_MS = 12e3;
  const ROSTER_PAGE_SIZE = 8;
  const ROSTER_PAGE_MS = 1e4;
  const BOARD_TZ = "Europe/Samara";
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
    } catch (_) {
    }
  }
  let urlParams;
  try {
    urlParams = new URLSearchParams(window.location.search || "");
  } catch (_) {
    urlParams = { get: function() {
      return null;
    } };
  }
  const preferMode = String(cfg.preferMode || urlParams.get("mode") || "").trim().toLowerCase();
  const isNativeApp = !!(urlParams.get("appVer") || cfg.appVer);
  const state = {
    authenticated: false,
    mode: null,
    // 'coach' | 'tv'
    kioskTv: preferMode === "tv",
    /** Планшет-приложение: сразу coach, без планов и смены режима */
    kioskTablet: preferMode === "tablet",
    coachTab: "roster",
    // roster | results | plan | rating-hall | rating-club
    showAllRoster: false,
    slotPick: null,
    // { key, name, id, photo }
    checkoutAsk: null,
    plans: [],
    activePlanId: "",
    tvChrome: false,
    board: null,
    status: "",
    statusKind: "",
    muted: safeLsGet("ltv-muted") === "1",
    ratings: null,
    ratingsAt: 0,
    ratingsLoading: false,
    ratingQuery: "",
    seenEvents: /* @__PURE__ */ new Set(),
    flashKeys: /* @__PURE__ */ new Set(),
    placeUpKeys: /* @__PURE__ */ new Set(),
    placeHold: null,
    // { key, prevPlace, nextPlace, evt }
    placeHoldTimer: null,
    celebQueue: [],
    pollTimer: null,
    clockTimer: null,
    sideSlideTimer: null,
    focusSlide: 0,
    // индекс карточки «Фокус» среди присутствующих
    rosterPage: 0,
    rosterPageTimer: null,
    rosterPageSig: "",
    /** Разница serverTime − Date.now(), мс. Часы и слоты считаем от сервера. */
    serverOffsetMs: 0,
    celeb: null,
    celebTimer: null,
    fitBound: false,
    audioCtx: null,
    audioStop: null,
    rankAudio: null
  };
  const ROSTER_LONG_PRESS_MS = 1200;
  const ROSTER_LONG_PRESS_MOVE_PX = 12;
  const rosterLongPress = {
    timer: null,
    key: null,
    pointerId: null,
    startX: 0,
    startY: 0,
    armed: false
  };
  function clearRosterLongPress() {
    if (rosterLongPress.timer) {
      clearTimeout(rosterLongPress.timer);
      rosterLongPress.timer = null;
    }
    rosterLongPress.key = null;
    rosterLongPress.pointerId = null;
    rosterLongPress.armed = false;
  }
  const root = () => document.getElementById("ltv-root");
  function esc(s) {
    return String(s != null ? s : "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }
  function setStatus(msg, kind) {
    state.status = msg || "";
    state.statusKind = kind || "";
    const el = document.getElementById("ltv-status");
    if (el) {
      el.textContent = state.status;
      el.className = "ltv-status" + (kind ? ` is-${kind}` : "");
    }
  }
  async function api(url, options) {
    const resp = await fetch(url, Object.assign({ credentials: "same-origin" }, options || {}));
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      throw new Error(data.error || `\u041E\u0448\u0438\u0431\u043A\u0430 ${resp.status}`);
    }
    return data;
  }
  async function checkSession() {
    return api(`/api/coach/session.php?coach=${encodeURIComponent(COACH)}`);
  }
  async function login(password) {
    return api("/api/coach/login.php", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ coach: COACH, password })
    });
  }
  const PRESENT_CACHE_KEY = "ltv-present-cache:" + COACH;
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
        date: String(board.date || ""),
        present: Array.isArray(board.present) ? board.present : [],
        savedAt: Date.now()
      }));
    } catch (_) {
    }
  }
  function patchRosterPresentFlags(list, presentRows) {
    if (!Array.isArray(list)) return list;
    const byKey = /* @__PURE__ */ new Map();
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
          presentSlot: hit.presentSlot != null ? hit.presentSlot : hit.slot != null ? hit.slot : a.presentSlot
        });
      }
      if (a.present) {
        return Object.assign({}, a, {
          present: false,
          presentInSession: false,
          presentSlot: null
        });
      }
      return a;
    });
  }
  function applyBoard(data, opts) {
    const options = opts || {};
    const prev = state.board;
    let next = data;
    if (!next || typeof next !== "object") return prev;
    const nextDate = String(next.date || "");
    let nextPresent = Array.isArray(next.present) ? next.present : [];
    const prevPresent = Array.isArray(prev && prev.present) ? prev.present : [];
    const prevDate = String(prev && prev.date || "");
    if (!options.trustEmptyPresent && nextPresent.length === 0 && prevPresent.length > 0 && nextDate && nextDate === prevDate) {
      nextPresent = prevPresent;
      next = Object.assign({}, next, {
        present: nextPresent,
        presentCount: nextPresent.length,
        rosterAll: patchRosterPresentFlags(next.rosterAll, nextPresent),
        roster: patchRosterPresentFlags(next.roster, nextPresent)
      });
    }
    if (nextPresent.length === 0 && !options.trustEmptyPresent) {
      const cached = readPresentCache();
      if (cached && cached.date === nextDate && Array.isArray(cached.present) && cached.present.length > 0) {
        nextPresent = cached.present;
        next = Object.assign({}, next, {
          present: nextPresent,
          presentCount: nextPresent.length,
          rosterAll: patchRosterPresentFlags(next.rosterAll || next.roster, nextPresent),
          roster: patchRosterPresentFlags(next.roster, nextPresent)
        });
      }
    }
    if (Array.isArray(next.present) && next.present.length > 0 || options.trustEmptyPresent) {
      writePresentCache(next);
    }
    state.board = next;
    syncServerTime(next);
    return next;
  }
  async function loadBoard() {
    const data = await api(`/api/board/state.php?coach=${encodeURIComponent(COACH)}`);
    return applyBoard(data);
  }
  function syncServerTime(data) {
    const ts = Number(data && data.serverTime);
    if (!Number.isFinite(ts) || ts <= 0) return;
    const nextOffset = ts * 1e3 - Date.now();
    if (!Number.isFinite(state.serverOffsetMs) || Math.abs(nextOffset - state.serverOffsetMs) > 1500) {
      state.serverOffsetMs = nextOffset;
    }
  }
  function serverNow() {
    return new Date(Date.now() + (state.serverOffsetMs || 0));
  }
  function boardTickSignature(board) {
    if (!board) return "";
    const events = (board.events || []).map((e) => e && e.id).join(",");
    const present = (board.present || []).map((a) => {
      const f = a.focus || {};
      const sk = f.strong ? `${f.strong.key}:${f.strong.place}` : "";
      const wk = f.weak ? `${f.weak.key}:${f.weak.place}:${f.weak.action || ""}` : "";
      return `${a.key}:${a.presentSlot}:${a.place}:${sk}:${wk}`;
    }).join(",");
    return [
      board.date || "",
      board.planText || "",
      board.activePlanId || "",
      board.presentCount || 0,
      events,
      present
    ].join("|");
  }
  function athletePhoto(row) {
    const idx = row && row.avatarIndex || 1;
    const fallback = `/api/pilot/default_avatar.php?i=${idx}`;
    if (!row) return fallback;
    if (row.hasPhoto === false) return fallback;
    const photo = String(row.photo || "").trim();
    if (!photo) return fallback;
    if (/^https?:\/\//i.test(photo) && photo.indexOf("/images/coach-athletes/") === -1 && photo.indexOf("/images/pilot-athletes/") === -1 && photo.indexOf("/images/pilot-avatars/") === -1) {
      return fallback;
    }
    return photo;
  }
  function avaImgHtml(row, className) {
    const cls = className ? ` class="${className}"` : "";
    const idx = row && row.avatarIndex || 1;
    const fallback = `/api/pilot/default_avatar.php?i=${idx}`;
    return `<img${cls} src="${esc(athletePhoto(row))}" alt="" loading="lazy" decoding="async" onerror="this.onerror=null;this.src='${esc(fallback)}'">`;
  }
  function sessionInfo() {
    var _a;
    return ((_a = state.board) == null ? void 0 : _a.session) || {
      slots: [17, 18, 19],
      slotMode: "auto",
      activeSlot: null,
      clockSlot: null,
      label: "\u041F\u0435\u0440\u0435\u0440\u044B\u0432",
      endsLabel: "",
      slotEndMinute: 55
    };
  }
  function slotEndMinute() {
    const endMin = Number(sessionInfo().slotEndMinute);
    return Number.isFinite(endMin) ? endMin : 55;
  }
  function samaraParts(d) {
    var _a, _b, _c;
    const dt = d instanceof Date ? d : serverNow();
    try {
      const parts = new Intl.DateTimeFormat("en-GB", {
        timeZone: BOARD_TZ,
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        hour12: false
      }).formatToParts(dt);
      return {
        hour: Number((_a = parts.find((p) => p.type === "hour")) == null ? void 0 : _a.value),
        minute: Number((_b = parts.find((p) => p.type === "minute")) == null ? void 0 : _b.value),
        second: Number((_c = parts.find((p) => p.type === "second")) == null ? void 0 : _c.value)
      };
    } catch (_) {
      const utcH = dt.getUTCHours();
      return {
        hour: (utcH + 4) % 24,
        minute: dt.getUTCMinutes(),
        second: dt.getUTCSeconds()
      };
    }
  }
  function clockSlotNow(d) {
    const slots = sessionInfo().slots || [17, 18, 19];
    const endMinute = slotEndMinute();
    const { hour, minute } = samaraParts(d);
    if (!slots.map(Number).includes(hour)) return null;
    if (minute > endMinute) return null;
    return hour;
  }
  function checkinSlotNow(d) {
    const { hour, minute } = samaraParts(d);
    const minutes = hour * 60 + minute;
    if (minutes <= 17 * 60 + 25) return 17;
    if (minutes <= 18 * 60 + 25) return 18;
    if (minutes <= 20 * 60 + 30) return 19;
    return null;
  }
  function activeSlot() {
    const clock = clockSlotNow();
    if (clock != null) return clock;
    const fromServer = sessionInfo().displaySlot;
    if (fromServer != null) return Number(fromServer);
    const next = nextSlotInfo();
    if (!next.tomorrow && presentForSlot(next.slot).length > 0) {
      return next.slot;
    }
    return null;
  }
  function nextSlotInfo(d) {
    const dt = d instanceof Date ? d : serverNow();
    const slots = (sessionInfo().slots || [17, 18, 19]).map(Number).sort((a, b) => a - b);
    const { hour, minute, second } = samaraParts(dt);
    const nowSec = hour * 3600 + minute * 60 + second;
    for (let i = 0; i < slots.length; i += 1) {
      const startSec = slots[i] * 3600;
      if (nowSec < startSec) {
        return { slot: slots[i], remainingSec: startSec - nowSec, tomorrow: false };
      }
    }
    const first = slots[0] != null ? slots[0] : 17;
    return {
      slot: first,
      remainingSec: 24 * 3600 - nowSec + first * 3600,
      tomorrow: true
    };
  }
  function presentForSlot(slot) {
    var _a, _b;
    if (slot == null) return [];
    const all = ((_a = state.board) == null ? void 0 : _a.rosterAll) || [];
    if (all.length) {
      return all.filter((a) => a.present && Number(a.presentSlot) === Number(slot));
    }
    return (((_b = state.board) == null ? void 0 : _b.present) || []).filter((a) => Number(a.presentSlot) === Number(slot));
  }
  function slotLabel(slot) {
    if (slot == null) return "\u041F\u0435\u0440\u0435\u0440\u044B\u0432";
    return `${String(slot).padStart(2, "0")}:00`;
  }
  function athletesWord(count) {
    const n = Math.abs(Math.floor(Number(count) || 0));
    const mod10 = n % 10;
    const mod100 = n % 100;
    if (mod10 === 1 && mod100 !== 11) return "\u0430\u0442\u043B\u0435\u0442";
    if (mod10 >= 2 && mod10 <= 4 && (mod100 < 10 || mod100 >= 20)) return "\u0430\u0442\u043B\u0435\u0442\u0430";
    return "\u0430\u0442\u043B\u0435\u0442\u043E\u0432";
  }
  function athletesCountLabel(count, pageInfo) {
    const n = Math.max(0, Math.floor(Number(count) || 0));
    let label = `${n} ${athletesWord(n)}`;
    if (pageInfo && pageInfo.pages > 1) {
      label += ` \xB7 ${pageInfo.page + 1}/${pageInfo.pages}`;
    }
    return label;
  }
  function rosterPageSignature(rows) {
    return (rows || []).map((a) => a && a.key || "").join(",");
  }
  function rosterPageCount(total) {
    const n = Math.max(0, Math.floor(Number(total) || 0));
    return Math.max(1, Math.ceil(n / ROSTER_PAGE_SIZE));
  }
  function sliceRosterPage(rows) {
    const list = rows || [];
    const total = list.length;
    if (!isTvSafeLayout() || total <= ROSTER_PAGE_SIZE) {
      return { slice: list, page: 0, pages: 1, total };
    }
    const sig = rosterPageSignature(list);
    if (sig !== state.rosterPageSig) {
      state.rosterPageSig = sig;
      state.rosterPage = 0;
    }
    const pages = rosterPageCount(total);
    if (state.rosterPage >= pages) state.rosterPage = 0;
    if (state.rosterPage < 0) state.rosterPage = 0;
    const start = state.rosterPage * ROSTER_PAGE_SIZE;
    return {
      slice: list.slice(start, start + ROSTER_PAGE_SIZE),
      page: state.rosterPage,
      pages,
      total
    };
  }
  function stopRosterPageTimer() {
    if (state.rosterPageTimer) {
      clearInterval(state.rosterPageTimer);
      state.rosterPageTimer = null;
    }
  }
  function ensureRosterPages() {
    if (state.rosterPageTimer) return;
    state.rosterPageTimer = setInterval(() => {
      if (state.mode !== "tv" || state.celeb || state.placeHold) return;
      if (activeSlot() == null) return;
      const rows = presentForActiveSlot();
      const pages = rosterPageCount(rows.length);
      if (pages < 2) return;
      state.rosterPage = (state.rosterPage + 1) % pages;
      refreshTvBoard();
    }, ROSTER_PAGE_MS);
  }
  function formatCountdown(sec) {
    const s = Math.max(0, Math.floor(sec));
    const h = Math.floor(s / 3600);
    const m = Math.floor(s % 3600 / 60);
    const r = s % 60;
    if (h > 0) {
      return `${h}:${String(m).padStart(2, "0")}`;
    }
    return `${m}:${String(r).padStart(2, "0")}`;
  }
  function countdownState(d) {
    const dt = d instanceof Date ? d : serverNow();
    const endMinute = slotEndMinute();
    const totalSec = endMinute * 60;
    const slot = clockSlotNow(dt);
    if (slot == null) {
      const next = nextSlotInfo(dt);
      return {
        active: false,
        warn: false,
        remainingSec: next.remainingSec,
        progress: 0,
        label: formatCountdown(next.remainingSec),
        nextSlot: next.slot,
        tomorrow: !!next.tomorrow
      };
    }
    const { minute, second } = samaraParts(dt);
    const elapsed = minute * 60 + second;
    const remainingSec = Math.max(0, totalSec - elapsed);
    const progress = totalSec > 0 ? remainingSec / totalSec : 0;
    return {
      active: true,
      warn: remainingSec > 0 && remainingSec <= 5 * 60,
      remainingSec,
      progress,
      label: formatCountdown(remainingSec),
      nextSlot: null,
      tomorrow: false
    };
  }
  function renderCountdownHtml(compact) {
    const c = countdownState();
    const stateCls = !c.active ? " is-idle" : c.warn ? " is-warn" : "";
    const offset = (100 * (1 - c.progress)).toFixed(2);
    return `
            <div class="ltv-countdown${compact ? " ltv-countdown--compact" : ""}${stateCls}" id="ltv-countdown" aria-label="\u0414\u043E \u043A\u043E\u043D\u0446\u0430 \u0442\u0440\u0435\u043D\u0438\u0440\u043E\u0432\u043A\u0438">
                <svg class="ltv-countdown-svg" viewBox="0 0 100 100" aria-hidden="true">
                    <circle class="ltv-countdown-track" cx="50" cy="50" r="42" pathLength="100"></circle>
                    <circle class="ltv-countdown-ring" id="ltv-countdown-ring" cx="50" cy="50" r="42"
                        pathLength="100" stroke-dasharray="100" stroke-dashoffset="${offset}"></circle>
                </svg>
                <div class="ltv-countdown-center">
                    <span class="ltv-countdown-time" id="ltv-countdown-time">${esc(c.label)}</span>
                </div>
            </div>`;
  }
  function updateCountdown(d) {
    const c = countdownState(d);
    const rootEl = document.getElementById("ltv-countdown");
    const timeEl = document.getElementById("ltv-countdown-time");
    const ringEl = document.getElementById("ltv-countdown-ring");
    if (rootEl && timeEl && ringEl) {
      timeEl.textContent = c.label;
      ringEl.setAttribute("stroke-dashoffset", String((100 * (1 - c.progress)).toFixed(2)));
      rootEl.classList.toggle("is-idle", !c.active);
      rootEl.classList.toggle("is-warn", !!c.warn);
    }
    const breakTimer = document.getElementById("ltv-break-timer");
    if (breakTimer) {
      const when = c.tomorrow ? "\u0437\u0430\u0432\u0442\u0440\u0430" : "\u0447\u0435\u0440\u0435\u0437";
      breakTimer.textContent = `${when} ${formatCountdown(c.remainingSec)}`;
    }
  }
  function presentForActiveSlot() {
    var _a, _b;
    const slot = activeSlot();
    if (slot == null) return [];
    const all = ((_a = state.board) == null ? void 0 : _a.rosterAll) || [];
    if (all.length) {
      return all.filter((a) => a.present && Number(a.presentSlot) === Number(slot));
    }
    return (((_b = state.board) == null ? void 0 : _b.present) || []).filter((a) => Number(a.presentSlot) === Number(slot));
  }
  function rankTitle(row) {
    if (!row) return "\u2014";
    if (row.rankName) return row.rankName;
    const p = row.rankProgress || {};
    if (p.rankName) return p.rankName;
    return p.leagueLabel ? `${p.leagueLabel} \xB7 \u0441\u0442\u0430\u0440\u0442` : "\u0411\u0435\u0437 \u0440\u0430\u043D\u0433\u0430";
  }
  function athleteResultsMeta(a) {
    var _a, _b, _c, _d;
    const hall = a.hallPlace != null ? a.hallPlace : a.place;
    const club = a.clubPlace;
    const rank = rankTitle(a);
    const done = ((_a = a.rankProgress) == null ? void 0 : _a.completed) != null ? a.rankProgress.completed : 0;
    const total = ((_b = a.rankProgress) == null ? void 0 : _b.total) != null ? a.rankProgress.total : 20;
    const hallPart = hall ? `${hall} \u043C\u0435\u0441\u0442\u043E \u0432 \u0437\u0430\u043B\u0435` : "\u2014 \u043C\u0435\u0441\u0442\u043E \u0432 \u0437\u0430\u043B\u0435";
    const clubPart = club ? `${club} \u0432 \u043A\u043B\u0443\u0431\u0435` : "\u2014 \u0432 \u043A\u043B\u0443\u0431\u0435";
    return `${hallPart}, ${clubPart}, \u0440\u0430\u043D\u0433: ${rank} ${done} \u0438\u0437 ${total} \u0443\u043F\u0440\u0430\u0436\u043D\u0435\u043D\u0438\u0439 \u0432 \u043B\u0438\u0433\u0435 \u0432\u044B\u043F\u043E\u043B\u043D\u0435\u043D\u043E`;
  }
  function titleCaseWord(word) {
    const s = String(word || "");
    if (!s) return "";
    return s.split("-").map((part) => {
      if (!part) return part;
      const lower = part.toLocaleLowerCase("ru");
      return lower.charAt(0).toLocaleUpperCase("ru") + lower.slice(1);
    }).join("-");
  }
  function splitName(fullName) {
    const parts = String(fullName || "").trim().split(/\s+/).filter(Boolean);
    if (!parts.length) return { surname: "\u2014", rest: "" };
    return {
      surname: titleCaseWord(parts[0]),
      rest: parts.slice(1).map(titleCaseWord).join(" ")
    };
  }
  function personNameShort(fullName) {
    const parts = String(fullName || "").trim().split(/\s+/).filter(Boolean);
    if (!parts.length) return "\u2014";
    const surname = titleCaseWord(parts[0]);
    const first = parts[1] ? titleCaseWord(parts[1]) : "";
    return first ? `${surname} ${first}` : surname;
  }
  function leagueLabel(row) {
    const p = row && row.rankProgress ? row.rankProgress : {};
    if (p.leagueLabel) return p.leagueLabel;
    if (row && row.leagueLabel) return row.leagueLabel;
    const league = Number(p.league || (row == null ? void 0 : row.league) || 3);
    if (league === 1) return "\u0417\u043E\u043B\u043E\u0442\u043E";
    if (league === 2) return "\u0421\u0435\u0440\u0435\u0431\u0440\u043E";
    return "\u0411\u0440\u043E\u043D\u0437\u0430";
  }
  function progressPct(row) {
    const p = row.rankProgress || {};
    const total = Number(p.total) || 20;
    const completed = Number(p.completed) || 0;
    return Math.max(0, Math.min(100, Math.round(completed / total * 100)));
  }
  function ensureAudioCtx() {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return null;
    if (!state.audioCtx) state.audioCtx = new Ctx();
    if (state.audioCtx.state === "suspended") {
      state.audioCtx.resume().catch(() => {
      });
    }
    return state.audioCtx;
  }
  function stopAudio() {
    if (typeof state.audioStop === "function") {
      try {
        state.audioStop();
      } catch (_) {
      }
    }
    state.audioStop = null;
    if (state.rankAudio) {
      try {
        state.rankAudio.pause();
        state.rankAudio.currentTime = 0;
      } catch (_) {
      }
      state.rankAudio = null;
    }
  }
  function tone(ctx, { freq, type = "sawtooth", start, dur, gain = 0.05, attack = 0.02, detune = 0, filterFreq = 0 }) {
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.value = freq;
    o.detune.value = detune;
    let node = o;
    if (filterFreq > 0) {
      const f = ctx.createBiquadFilter();
      f.type = "lowpass";
      f.frequency.value = filterFreq;
      o.connect(f);
      node = f;
    }
    node.connect(g);
    g.connect(ctx.destination);
    const t0 = ctx.currentTime + start;
    const t1 = t0 + dur;
    g.gain.setValueAtTime(1e-4, t0);
    g.gain.exponentialRampToValueAtTime(gain, t0 + attack);
    g.gain.exponentialRampToValueAtTime(1e-4, t1);
    o.start(t0);
    o.stop(t1 + 0.02);
    return o;
  }
  function noiseHit(ctx, start, dur = 0.18, gain = 0.06) {
    const len = Math.max(1, Math.floor(ctx.sampleRate * dur));
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i += 1) {
      data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const filter = ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.value = 180;
    filter.Q.value = 0.7;
    const g = ctx.createGain();
    src.connect(filter);
    filter.connect(g);
    g.connect(ctx.destination);
    const t0 = ctx.currentTime + start;
    g.gain.setValueAtTime(gain, t0);
    g.gain.exponentialRampToValueAtTime(1e-4, t0 + dur);
    src.start(t0);
    src.stop(t0 + dur + 0.02);
  }
  function playBeep() {
    if (state.muted) return;
    try {
      const ctx = ensureAudioCtx();
      if (!ctx) return;
      tone(ctx, { freq: 523.25, type: "triangle", start: 0, dur: 0.18, gain: 0.045 });
      tone(ctx, { freq: 659.25, type: "triangle", start: 0.12, dur: 0.28, gain: 0.04 });
    } catch (_) {
    }
  }
  const RANK3_AUDIO_URL = "/audio/rank-bronze.mp3";
  function playEpicRankFanfare() {
    if (state.muted) return;
    stopAudio();
    try {
      const ver = window.__ltv && window.__ltv.assetVer ? `?v=${window.__ltv.assetVer}` : "";
      const audio = new Audio(`${RANK3_AUDIO_URL}${ver}`);
      audio.preload = "auto";
      audio.volume = 0.85;
      state.rankAudio = audio;
      const playPromise = audio.play();
      if (playPromise && typeof playPromise.catch === "function") {
        playPromise.catch(() => {
          playEpicRankFanfareSynth();
        });
      }
      audio.addEventListener("error", () => {
        if (state.rankAudio === audio) state.rankAudio = null;
        playEpicRankFanfareSynth();
      }, { once: true });
    } catch (_) {
      playEpicRankFanfareSynth();
    }
  }
  function scheduleCelebClear(minHoldMs) {
    clearTimeout(state.celebTimer);
    let minDone = false;
    let audioDone = !state.rankAudio;
    let finished = false;
    const finish = () => {
      if (finished || !minDone || !audioDone) return;
      finished = true;
      clearTimeout(state.celebTimer);
      state.celeb = null;
      stopAudio();
      pumpCelebQueue();
    };
    state.celebTimer = setTimeout(() => {
      minDone = true;
      finish();
    }, minHoldMs);
    const audio = state.rankAudio;
    if (!audio) return;
    const markAudioDone = () => {
      audioDone = true;
      finish();
    };
    audio.addEventListener("ended", markAudioDone, { once: true });
    audio.addEventListener("error", markAudioDone, { once: true });
    setTimeout(markAudioDone, Math.max(minHoldMs + 500, 3e4));
  }
  function playEpicRankFanfareSynth() {
    if (state.muted) return;
    try {
      const ctx = ensureAudioCtx();
      if (!ctx) return;
      const nodes = [];
      nodes.push(tone(ctx, { freq: 98, type: "sawtooth", start: 0, dur: 2.8, gain: 0.035, filterFreq: 420 }));
      nodes.push(tone(ctx, { freq: 130.81, type: "sawtooth", start: 0.05, dur: 2.6, gain: 0.03, filterFreq: 520, detune: -8 }));
      noiseHit(ctx, 0, 0.22, 0.08);
      noiseHit(ctx, 0.55, 0.18, 0.06);
      noiseHit(ctx, 1.35, 0.28, 0.09);
      const fanfare = [
        [261.63, 0.15, 0.22, 0.055],
        [329.63, 0.32, 0.22, 0.055],
        [392, 0.5, 0.24, 0.06],
        [523.25, 0.72, 0.45, 0.07],
        [392, 1.2, 0.18, 0.05],
        [523.25, 1.38, 0.18, 0.055],
        [659.25, 1.56, 0.2, 0.06],
        [783.99, 1.78, 0.85, 0.075]
      ];
      fanfare.forEach(([freq, start, dur, gain]) => {
        nodes.push(tone(ctx, { freq, type: "sawtooth", start, dur, gain, filterFreq: 2400, attack: 0.015 }));
        nodes.push(tone(ctx, { freq: freq * 1.5, type: "triangle", start, dur, gain: gain * 0.45, filterFreq: 3200 }));
      });
      [523.25, 659.25, 783.99, 1046.5].forEach((freq, i) => {
        nodes.push(tone(ctx, {
          freq,
          type: i % 2 ? "triangle" : "sawtooth",
          start: 2.55,
          dur: 1.6,
          gain: 0.045 - i * 6e-3,
          filterFreq: 2800,
          attack: 0.04
        }));
      });
      state.audioStop = () => {
        nodes.forEach((n) => {
          try {
            n.stop();
          } catch (_) {
          }
        });
      };
      setTimeout(() => {
        if (state.audioStop) state.audioStop = null;
      }, 4500);
    } catch (_) {
    }
  }
  function refreshTvBoard() {
    if (state.mode !== "tv") return;
    if (state.celeb || state.placeHold) return;
    render();
  }
  function flashAthlete(key) {
    if (!key) return;
    state.flashKeys.add(key);
    setTimeout(() => {
      state.flashKeys.delete(key);
      refreshTvBoard();
    }, FLASH_MS);
  }
  function athletePlaceFromBoard(board, athleteKey) {
    if (!board || !athleteKey) return 0;
    const pool = [
      ...board.present || [],
      ...board.rosterAll || board.roster || []
    ];
    const hit = pool.find((a) => a && a.key === athleteKey);
    const place = Number(hit && hit.place);
    return Number.isFinite(place) && place > 0 ? place : 0;
  }
  function shortCelebLine(evt) {
    const payload = evt.payload || {};
    if (evt.type === "result") {
      const label = payload.exerciseLabel || payload.exercise || "\u0420\u0435\u0437\u0443\u043B\u044C\u0442\u0430\u0442";
      const shortLabel = String(label).length > 18 ? String(label).slice(0, 16) + "\u2026" : label;
      return `${shortLabel}: ${payload.value}`;
    }
    if (evt.type === "rank") {
      return payload.rankName ? `\u0420\u0430\u043D\u0433: ${payload.rankName}` : "\u041D\u043E\u0432\u0430\u044F \u043D\u043E\u0440\u043C\u0430";
    }
    return "";
  }
  function isLeague3RankUp(evt) {
    return resolveRankUpLeague(evt) === 3;
  }
  function resolveRankUpLeague(evt) {
    var _a;
    if (!evt || evt.type !== "rank") return null;
    const payload = evt.payload || {};
    const markIndex = Number(payload.markIndex);
    if (Number.isFinite(markIndex)) {
      if (markIndex >= 0 && markIndex < 20) return 3;
      if (markIndex >= 20 && markIndex < 40) return 2;
      if (markIndex >= 40 && markIndex < 60) return 1;
    }
    const league = Number(payload.league || ((_a = payload.rankProgress) == null ? void 0 : _a.league) || 0);
    if (league === 1 || league === 2 || league === 3) return league;
    const label = String(payload.leagueLabel || "").toLowerCase();
    if (label.indexOf("золот") >= 0) return 1;
    if (label.indexOf("сереб") >= 0) return 2;
    if (label.indexOf("бронз") >= 0) return 3;
    return null;
  }

  function resolveLeague3RankName(payload) {
    var _a, _b, _c, _d;
    const names = ((_b = (_a = state.board) == null ? void 0 : _a.rankLeagues) == null ? void 0 : _b.league3Names) || [];
    const league = Number(payload.league || ((_c = payload.rankProgress) == null ? void 0 : _c.league) || 0);
    const completed = Number(((_d = payload.rankProgress) == null ? void 0 : _d.completed) || 0);
    if (league === 3 && completed > 0 && names[completed - 1]) return names[completed - 1];
    const markIndex = Number(payload.markIndex);
    if (Number.isFinite(markIndex) && markIndex >= 0 && markIndex < 20) {
      if (league !== 3 && names[19]) return names[19];
      if (names[markIndex]) return names[markIndex];
    }
    return payload.rankName || "";
  }
  function resolveLeague3RankIndex(payload) {
    var _a, _b, _c, _d;
    const names = ((_b = (_a = state.board) == null ? void 0 : _a.rankLeagues) == null ? void 0 : _b.league3Names) || [];
    const rankName = resolveLeague3RankName(payload);
    const byName = names.indexOf(rankName);
    if (byName >= 0) return byName;
    const league = Number(payload.league || ((_c = payload.rankProgress) == null ? void 0 : _c.league) || 0);
    const completed = Number(((_d = payload.rankProgress) == null ? void 0 : _d.completed) || 0);
    if (league === 3 && completed > 0) return Math.min(19, completed - 1);
    const markIndex = Number(payload.markIndex);
    if (Number.isFinite(markIndex) && markIndex >= 0 && markIndex < 20) return markIndex;
    return 0;
  }
  function bronzeRankImageUrl(rankIndex) {
    const n = Math.min(19, Math.max(0, Number(rankIndex) || 0)) + 1;
    const ver = window.__ltv && window.__ltv.assetVer ? `?v=${window.__ltv.assetVer}` : "";
    return `${BRONZE_RANK_IMG_BASE}${String(n).padStart(2, "0")}.jpg${ver}`;
  }
  function sparkHtml(count) {
    const bits = [];
    for (let i = 0; i < count; i += 1) {
      const left = (i * 37 + 13) % 100;
      const delay = i * 17 % 80 / 100;
      const dur = 1.4 + i * 13 % 20 / 20;
      bits.push(`<i class="ltv-spark" style="--x:${left}%;--d:${delay}s;--t:${dur}s"></i>`);
    }
    return bits.join("");
  }
  function celebPlaceHtml(c) {
    const place = c.place != null && c.place !== "" ? Number(c.place) : 0;
    const prev = c.placePrev != null && c.placePrev !== "" ? Number(c.placePrev) : 0;
    if (prev > 0 && place > 0 && place < prev) {
      return `<div class="ltv-celeb-place ltv-celeb-place--up">\u2191 <s>#${esc(prev)}</s> \u2192 #${esc(place)}</div>`;
    }
    if (place > 0) {
      return c.kind === "rank3" ? `<div class="ltv-celeb-place">\u041C\u0435\u0441\u0442\u043E \u0432 \u0433\u0440\u0443\u043F\u043F\u0435 \xB7 #${esc(place)}</div>` : `<div class="ltv-celeb-place">#${esc(place)}</div>`;
    }
    return "";
  }
  function renderRankProgressBarHtml(c) {
    const total = Math.max(1, Number(c.progressTotal) || 20);
    let filled = Number(c.progressFilled);
    if (!Number.isFinite(filled) || filled < 0) {
      filled = Number(c.rankIndex) >= 0 ? Number(c.rankIndex) + 1 : 0;
    }
    filled = Math.max(0, Math.min(total, filled));
    const cells = [];
    for (let i = 0; i < total; i += 1) {
      cells.push(`<i class="ltv-celeb-pseg${i < filled ? " is-on" : ""}"></i>`);
    }
    return `
            <div class="ltv-celeb-pbar" aria-label="\u041F\u0440\u043E\u0433\u0440\u0435\u0441\u0441 \u043B\u0438\u0433\u0438 ${filled} \u0438\u0437 ${total}">
                <div class="ltv-celeb-pbar-track">${cells.join("")}</div>
            </div>`;
  }
  function renderCelebOverlay() {
    const c = state.celeb;
    if (!c) return "";
    if (c.kind === "rank3") {
      const fullName = [c.name, c.rest].filter(Boolean).join(" ");
      const rankImg = c.rankImage || bronzeRankImageUrl(c.rankIndex);
      return `
            <div class="ltv-celeb ltv-celeb--rank3" aria-live="assertive">
                <div class="ltv-celeb-veil"></div>
                <div class="ltv-celeb-rays" aria-hidden="true"></div>
                <div class="ltv-celeb-sparks" aria-hidden="true">${sparkHtml(18)}</div>
                <div class="ltv-celeb-card ltv-celeb-card--rank3">
                    <div class="ltv-celeb-league">III \u043B\u0438\u0433\u0430 \xB7 \u0411\u0440\u043E\u043D\u0437\u0430</div>
                    <div class="ltv-celeb-kicker">\u041D\u043E\u0432\u044B\u0439 \u0440\u0430\u043D\u0433</div>
                    <div class="ltv-celeb-pair">
                        <div class="ltv-celeb-disc ltv-celeb-disc--photo">
                            <img src="${esc(c.photo)}" alt="">
                        </div>
                        <span class="ltv-celeb-pair-x" aria-hidden="true">\xD7</span>
                        <div class="ltv-celeb-disc ltv-celeb-disc--rank">
                            <img src="${esc(rankImg)}" alt="${esc(c.rankName || "\u0420\u0430\u043D\u0433")}">
                        </div>
                    </div>
                    <h2>${esc(fullName)}</h2>
                    <div class="ltv-celeb-rankname">${esc(c.rankName || "\u0420\u0430\u043D\u0433")}</div>
                    ${renderRankProgressBarHtml(c)}
                </div>
            </div>`;
    }
    return `
            <div class="ltv-celeb">
                <div class="ltv-celeb-card">
                    <img src="${esc(c.photo)}" alt="">
                    <h2>${esc(c.name)}</h2>
                    ${c.rest ? `<div class="ltv-celeb-rest">${esc(c.rest)}</div>` : ""}
                    <p>${esc(c.line)}</p>
                    ${celebPlaceHtml(c)}
                </div>
            </div>`;
  }
  function mountCelebOverlay() {
    let host = document.getElementById("ltv-celeb-host");
    if (!host) {
      host = document.createElement("div");
      host.id = "ltv-celeb-host";
      document.body.appendChild(host);
    }
    host.innerHTML = renderCelebOverlay();
  }
  function launchRankOrResultCeleb(evt, placeMeta) {
    var _a, _b, _c;
    const payload = evt.payload || {};
    const nameParts = splitName(evt.name || "");
    const rankLeague = resolveRankUpLeague(evt);
    const rank3 = rankLeague != null;
    let completed = (_a = payload.rankProgress) == null ? void 0 : _a.completed;
    let total = (_b = payload.rankProgress) == null ? void 0 : _b.total;
    if (rank3 && Number(payload.markIndex) >= 0 && Number(payload.markIndex) < 20 && Number(payload.league || ((_c = payload.rankProgress) == null ? void 0 : _c.league)) !== 3) {
      completed = 20;
      total = 20;
    }
    const place = rank3 ? null : placeMeta && placeMeta.place != null ? placeMeta.place : payload.place || null;
    const placePrev = rank3 ? null : placeMeta && placeMeta.placePrev != null ? placeMeta.placePrev : null;
    const rankIndex = rank3 ? resolveLeague3RankIndex(payload) : -1;
    state.celeb = {
      kind: rank3 ? "rank3" : "basic",
      name: nameParts.surname || evt.name || "",
      rest: nameParts.rest || "",
      photo: evt.photo || athletePhoto({ avatarIndex: 1 }),
      line: shortCelebLine(evt),
      rankName: rank3 ? resolveLeague3RankName(payload) : payload.rankName || "",
      rankIndex,
      rankImage: rank3 ? bronzeRankImageUrl(rankIndex) : "",
      progressFilled: rank3 ? completed != null ? Number(completed) : rankIndex >= 0 ? rankIndex + 1 : 0 : null,
      progressTotal: rank3 ? total != null ? Number(total) : 20 : null,
      place,
      placePrev,
      key: evt.athleteKey || ""
    };
    flashAthlete(state.celeb.key);
    if (rank3) playEpicRankFanfare();
    else playBeep();
    scheduleCelebClear(rank3 ? CELEB_RANK_MS : CELEB_MS);
    if (state.mode === "tv") render();
  }
  function celebBusy() {
    return !!(state.celeb || state.placeHold);
  }
  function runCelebJob(job) {
    if (!job || !job.evt) return;
    if (job.kind === "placeHold") {
      startPlaceUpHold(job.evt, job.prevPlace, job.nextPlace);
      return;
    }
    launchRankOrResultCeleb(job.evt, job.placeMeta || null);
  }
  function enqueueOrRunCeleb(job) {
    if (celebBusy()) {
      state.celebQueue.push(job);
      return;
    }
    runCelebJob(job);
  }
  function pumpCelebQueue() {
    if (celebBusy()) return;
    const next = state.celebQueue.shift();
    if (!next) {
      if (state.mode === "tv") render();
      return;
    }
    runCelebJob(next);
  }
  function startPlaceUpHold(evt, prevPlace, nextPlace) {
    const key = evt.athleteKey || "";
    if (state.placeHoldTimer) {
      clearTimeout(state.placeHoldTimer);
      state.placeHoldTimer = null;
    }
    if (state.placeHold && state.placeHold.key) {
      state.placeUpKeys.delete(state.placeHold.key);
    }
    state.placeHold = { key, prevPlace, nextPlace, evt };
    if (key) state.placeUpKeys.add(key);
    flashAthlete(key);
    if (state.mode === "tv") render();
    state.placeHoldTimer = setTimeout(() => {
      state.placeUpKeys.delete(key);
      state.placeHold = null;
      state.placeHoldTimer = null;
      launchRankOrResultCeleb(evt, { placePrev: prevPlace, place: nextPlace });
    }, PLACE_UP_HOLD_MS);
  }
  function showCelebration(evt, prevBoard) {
    if (!evt || !evt.id) return;
    if (state.seenEvents.has(evt.id)) return;
    state.seenEvents.add(evt.id);
    if (evt.type === "checkin") {
      flashAthlete(evt.athleteKey);
      refreshTvBoard();
      return;
    }
    if (evt.type !== "result" && evt.type !== "rank") return;
    if (evt.type === "rank" && state.mode === "tv") {
      const prevPlace = athletePlaceFromBoard(prevBoard, evt.athleteKey);
      const nextPlace = Number(evt.payload && evt.payload.place);
      if (prevPlace > 0 && nextPlace > 0 && nextPlace < prevPlace) {
        enqueueOrRunCeleb({
          kind: "placeHold",
          evt,
          prevPlace,
          nextPlace
        });
        return;
      }
    }
    enqueueOrRunCeleb({ kind: "direct", evt, placeMeta: null });
  }
  function consumeNewEvents(prevEvents, nextEvents, prevBoard) {
    const prevIds = new Set((prevEvents || []).map((e) => e.id));
    (nextEvents || []).forEach((evt) => {
      if (!prevIds.has(evt.id)) showCelebration(evt, prevBoard);
    });
  }
  function stopPolling() {
    if (state.pollTimer) {
      clearInterval(state.pollTimer);
      state.pollTimer = null;
    }
    if (state.clockTimer) {
      clearInterval(state.clockTimer);
      state.clockTimer = null;
    }
    if (state.sideSlideTimer) {
      clearInterval(state.sideSlideTimer);
      state.sideSlideTimer = null;
    }
    stopRosterPageTimer();
    if (state.placeHoldTimer) {
      clearTimeout(state.placeHoldTimer);
      state.placeHoldTimer = null;
    }
    state.placeHold = null;
    state.placeUpKeys.clear();
    state.celebQueue = [];
  }
  function startTvLoop() {
    stopPolling();
    state.pollTimer = setInterval(async () => {
      try {
        const prev = state.board;
        const prevSig = boardTickSignature(prev);
        const next = await loadBoard();
        consumeNewEvents(prev && prev.events, next.events, prev);
        if (boardTickSignature(next) !== prevSig) {
          refreshTvBoard();
        }
      } catch (_) {
      }
    }, POLL_MS);
    ensureClock();
    ensureFocusSlides();
  }
  function focusCandidates(rows) {
    return (rows || []).filter((a) => a && a.focus && (a.focus.weak || a.focus.strong));
  }
  function applyFocusSlideActive() {
    const rootEl = document.getElementById("ltv-side-slides");
    if (!rootEl) return;
    const slides = rootEl.querySelectorAll(".ltv-side-slide");
    const n = slides.length;
    if (n < 1) return;
    const idx = (state.focusSlide % n + n) % n;
    state.focusSlide = idx;
    slides.forEach((el, i) => {
      el.classList.toggle("is-active", i === idx);
    });
  }
  function ensureFocusSlides() {
    if (state.sideSlideTimer) return;
    state.sideSlideTimer = setInterval(() => {
      if (state.mode !== "tv" || state.celeb || state.placeHold) return;
      const rootEl = document.getElementById("ltv-side-slides");
      if (!rootEl) return;
      const n = rootEl.querySelectorAll(".ltv-side-slide").length;
      if (n < 2) return;
      state.focusSlide = (state.focusSlide + 1) % n;
      applyFocusSlideActive();
    }, FOCUS_SLIDE_MS);
  }
  function ensureClock() {
    if (state.clockTimer) return;
    let lastSlotKey = String(clockSlotNow());
    state.clockTimer = setInterval(() => {
      const now = serverNow();
      const el = document.getElementById("ltv-clock");
      if (el) el.textContent = formatClock(now);
      updateCountdown(now);
      const slotKey = String(clockSlotNow(now));
      if (slotKey !== lastSlotKey) {
        lastSlotKey = slotKey;
        if (state.mode === "tv") refreshTvBoard();
      }
    }, 1e3);
  }
  function formatClock(d) {
    const dt = d instanceof Date ? d : serverNow();
    try {
      return new Intl.DateTimeFormat("ru-RU", {
        timeZone: BOARD_TZ,
        hour: "2-digit",
        minute: "2-digit",
        hour12: false
      }).format(dt);
    } catch (_) {
      const h = dt.getUTCHours();
      const m = dt.getUTCMinutes();
      const samaraH = (h + 4) % 24;
      return `${String(samaraH).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
    }
  }
  function formatDateRu(iso) {
    if (!iso) return "";
    const [y, m, d] = String(iso).split("-");
    return `${d}.${m}.${y}`;
  }
  function renderLogin() {
    var _a;
    setBodyMode(null);
    const configured = cfg.authConfigured !== false;
    root().innerHTML = `
            <div class="ltv-screen">
                <div class="ltv-card">
                    <div class="ltv-badge">\u041F\u0440\u043E\u0431\u043D\u044B\u0439 \u0422\u0412-\u0431\u043E\u0440\u0434</div>
                    <h1>${esc(COACH_NAME)}</h1>
                    <p>${state.kioskTablet ? "\u0412\u0445\u043E\u0434 \u0434\u043B\u044F \u043F\u043B\u0430\u043D\u0448\u0435\u0442\u0430: \u043E\u0442\u043C\u0435\u0442\u043A\u0438, \u0440\u0435\u0437\u0443\u043B\u044C\u0442\u0430\u0442\u044B \u0438 \u0440\u0430\u043D\u0433\u0438." : "\u0412\u0445\u043E\u0434 \u0434\u043B\u044F \u0437\u0430\u043F\u0443\u0441\u043A\u0430 \u0442\u0440\u0435\u043D\u0438\u0440\u043E\u0432\u043A\u0438 \u043D\u0430 \u0437\u0430\u043B\u0435. \u0417\u0430\u0442\u0435\u043C \u0432\u044B\u0431\u0435\u0440\u0438\u0442\u0435 \u0440\u0435\u0436\u0438\u043C: \u0422\u0440\u0435\u043D\u0435\u0440 \u0438\u043B\u0438 TV."}</p>
                    ${configured ? "" : '<p class="ltv-error">\u041F\u0430\u0440\u043E\u043B\u044C \u0442\u0440\u0435\u043D\u0435\u0440\u0430 \u043D\u0435 \u043D\u0430\u0441\u0442\u0440\u043E\u0435\u043D \u043D\u0430 \u0441\u0435\u0440\u0432\u0435\u0440\u0435 (coach_auth.php).</p>'}
                    <form id="ltv-login-form">
                        <input class="ltv-input" type="password" id="ltv-password" placeholder="\u041F\u0430\u0440\u043E\u043B\u044C" autocomplete="current-password" ${configured ? "required" : "disabled"}>
                        <button class="ltv-btn ltv-btn--primary" type="submit" ${configured ? "" : "disabled"}>\u0412\u043E\u0439\u0442\u0438</button>
                    </form>
                    <p id="ltv-status" class="ltv-status"></p>
                </div>
            </div>`;
    (_a = document.getElementById("ltv-login-form")) == null ? void 0 : _a.addEventListener("submit", async (e) => {
      var _a2;
      e.preventDefault();
      const password = ((_a2 = document.getElementById("ltv-password")) == null ? void 0 : _a2.value) || "";
      try {
        setStatus("\u0412\u0445\u043E\u0434\u0438\u043C\u2026");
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
        setStatus(err.message || "\u041E\u0448\u0438\u0431\u043A\u0430 \u0432\u0445\u043E\u0434\u0430", "error");
      }
    });
  }
  async function enterTvMode() {
    var _a;
    state.mode = "tv";
    try {
      ensureAudioCtx();
    } catch (_) {
    }
    try {
      await loadBoard();
    } catch (err) {
      if (!state.board) {
        state.board = {
          present: [],
          planText: "",
          presentCount: 0,
          date: "",
          events: []
        };
      }
      state.status = err && err.message ? err.message : "\u041D\u0435\u0442 \u0441\u0432\u044F\u0437\u0438 \u0441 API";
      state.statusKind = "error";
    }
    (((_a = state.board) == null ? void 0 : _a.events) || []).forEach((e) => {
      if (e && e.id) state.seenEvents.add(e.id);
    });
    startTvLoop();
    render();
  }
  function enterTabletMode() {
    state.mode = "coach";
    if (state.coachTab === "plan") state.coachTab = "roster";
    render();
  }
  function renderModePick() {
    var _a, _b, _c;
    if (state.kioskTv) {
      enterTvMode();
      return;
    }
    if (state.kioskTablet) {
      enterTabletMode();
      return;
    }
    setBodyMode(null);
    stopPolling();
    mountCelebOverlay();
    root().innerHTML = `
            <div class="ltv-screen">
                <div class="ltv-card">
                    <div class="ltv-badge">${esc(COACH_NAME)}</div>
                    <h1>\u0412\u044B\u0431\u0435\u0440\u0438\u0442\u0435 \u0440\u0435\u0436\u0438\u043C</h1>
                    <p>\u0422\u0440\u0435\u043D\u0435\u0440 \u2014 \u043E\u0442\u043C\u0435\u0442\u043A\u0438, \u0440\u0435\u0437\u0443\u043B\u044C\u0442\u0430\u0442\u044B \u0438 \u0440\u0430\u043D\u0433\u0438 \u043D\u0430 \u043F\u043B\u0430\u043D\u0448\u0435\u0442\u0435. TV \u2014 \u0442\u0430\u0431\u043B\u043E \u043D\u0430 \u044D\u043A\u0440\u0430\u043D\u0435 \u0437\u0430\u043B\u0430.</p>
                    <div class="ltv-mode-choice">
                        <button type="button" class="ltv-btn" id="ltv-go-coach">
                            \u0422\u0440\u0435\u043D\u0435\u0440
                            <span>\u041F\u043B\u0430\u043D\u0448\u0435\u0442</span>
                        </button>
                        <button type="button" class="ltv-btn" id="ltv-go-tv">
                            TV
                            <span>\u0422\u0435\u043B\u0435\u0432\u0438\u0437\u043E\u0440 / \u0431\u043E\u043B\u044C\u0448\u043E\u0439 \u044D\u043A\u0440\u0430\u043D</span>
                        </button>
                    </div>
                    <div class="ltv-btn-row" style="margin-top:16px">
                        <button type="button" class="ltv-btn ltv-btn--ghost" id="ltv-logout">\u0412\u044B\u0439\u0442\u0438</button>
                    </div>
                </div>
            </div>`;
    (_a = document.getElementById("ltv-go-coach")) == null ? void 0 : _a.addEventListener("click", () => {
      state.mode = "coach";
      state.coachTab = "roster";
      render();
    });
    (_b = document.getElementById("ltv-go-tv")) == null ? void 0 : _b.addEventListener("click", () => {
      enterTvMode();
    });
    (_c = document.getElementById("ltv-logout")) == null ? void 0 : _c.addEventListener("click", async () => {
      try {
        await api(`/api/coach/logout.php?coach=${encodeURIComponent(COACH)}`, { method: "POST" });
      } catch (_) {
      }
      state.authenticated = false;
      state.mode = null;
      renderLogin();
    });
  }
  function placeClass(place) {
    const p = Number(place);
    if (p === 1) return " is-top1";
    if (p === 2) return " is-top2";
    if (p === 3) return " is-top3";
    if (p >= 4 && p <= 10) return " is-top10";
    return "";
  }
  function placeMedalHtml(place) {
    const p = Number(place);
    if (p < 1 || p > 3) return "";
    return `
            <span class="ltv-medal ltv-medal--${p}" aria-label="${p} \u043C\u0435\u0441\u0442\u043E">
                <svg class="ltv-medal-svg" viewBox="0 0 64 72" aria-hidden="true">
                    <path class="ltv-medal-ribbon ltv-medal-ribbon--l" d="M22 2 L32 22 L18 22 Z"/>
                    <path class="ltv-medal-ribbon ltv-medal-ribbon--r" d="M42 2 L46 22 L32 22 Z"/>
                    <circle class="ltv-medal-ring" cx="32" cy="44" r="20"/>
                    <circle class="ltv-medal-disc" cx="32" cy="44" r="15.5"/>
                    <text class="ltv-medal-text" x="32" y="50" text-anchor="middle">${p}</text>
                </svg>
            </span>`;
  }
  function placeBadgeHtml(place, kind) {
    const p = Number(place);
    return `<span class="ltv-place-badge ltv-place-badge--${esc(kind)}" aria-label="${p} \u043C\u0435\u0441\u0442\u043E"><span class="ltv-place-badge-num">${p}</span></span>`;
  }
  function placeHtml(place) {
    const p = Number(place);
    if (!p) return "\u2014";
    if (p <= 3) return placeMedalHtml(p);
    if (p <= 10) return placeBadgeHtml(p, "top10");
    return placeBadgeHtml(p, "rest");
  }
  function nameHtml(row) {
    const name = splitName(row.name);
    const base = name.rest ? `<span class="ltv-name-line"><span class="ltv-surname">${esc(name.surname)}</span> <span class="ltv-firstname">${esc(name.rest)}</span></span>` : `<span class="ltv-name-line"><span class="ltv-surname">${esc(name.surname)}</span></span>`;
    const place = Number(row.place);
    if (!isTvSafeLayout() && place >= 1 && place <= 10) {
      return `${base}<span class="ltv-top10" title="\u0422\u043E\u043F-10 \u0433\u0440\u0443\u043F\u043F\u044B">\u0422\u041E\u041F-10</span>`;
    }
    return base;
  }
  function renderAthleteCells(row, opts) {
    var _a, _b, _c, _d;
    const showProgress = !opts || opts.showProgress !== false;
    const flash = state.flashKeys.has(row.key) ? " is-flash" : "";
    const placeUp = state.placeUpKeys.has(row.key) ? " is-place-up" : "";
    const top = placeClass(row.place);
    const completed = (_b = (_a = row.rankProgress) == null ? void 0 : _a.completed) != null ? _b : 0;
    const total = (_d = (_c = row.rankProgress) == null ? void 0 : _c.total) != null ? _d : 20;
    const league = leagueLabel(row);
    const leagueClass = league === "\u0417\u043E\u043B\u043E\u0442\u043E" ? "gold" : league === "\u0421\u0435\u0440\u0435\u0431\u0440\u043E" ? "silver" : "bronze";
    return {
      flash,
      placeUp,
      top,
      leagueClass,
      htmlPlace: placeHtml(row.place),
      htmlAva: avaImgHtml(row, "ltv-ava"),
      htmlName: nameHtml(row),
      htmlRank: `<span class="ltv-rank-title ltv-rank-title--${leagueClass}">${esc(rankTitle(row))}</span>`,
      htmlProgress: showProgress ? `
                <div class="ltv-progress-label">
                    <span class="ltv-league-tag ltv-league-tag--${leagueClass}">${esc(league)}</span>
                    <span>${completed}/${total}</span>
                </div>
                <div class="ltv-progress-bar ltv-progress-bar--${leagueClass}"><i style="width:${progressPct(row)}%"></i></div>` : ""
    };
  }
  function isTvSafeLayout() {
    return !!(state.kioskTv || typeof document !== "undefined" && document.body && document.body.classList.contains("ltv-mode-tv"));
  }
  function presentLayout(count) {
    const n = Math.max(0, Math.floor(Number(count) || 0));
    if (isTvSafeLayout()) {
      const k = Math.min(ROSTER_PAGE_SIZE, n);
      if (k <= 1) return { cols: 1, rows: 1, mode: "cards", density: "solo", showProgress: true };
      if (k <= 2) return { cols: 1, rows: k, mode: "cards", density: "roomy", showProgress: true };
      if (k <= 4) return { cols: 2, rows: Math.ceil(k / 2), mode: "cards", density: "snug", showProgress: true };
      if (k <= 6) return { cols: 2, rows: Math.ceil(k / 2), mode: "cards", density: "dense", showProgress: true };
      return { cols: 2, rows: 4, mode: "cards", density: "dense", showProgress: true };
    }
    const showProgress = n < 10;
    if (n <= 6) return { cols: 1, rows: n, mode: "table", density: "roomy", showProgress };
    if (n <= 10) return { cols: 1, rows: n, mode: "table", density: "snug", showProgress };
    if (n <= 16) return { cols: 2, rows: Math.ceil(n / 2), mode: "cards", density: "dense", showProgress: false };
    return { cols: 3, rows: Math.ceil(n / 3), mode: "cards", density: "dense", showProgress: false };
  }
  function renderPresentCards(rows, layout) {
    const cellOpts = { showProgress: !!layout.showProgress };
    const gridStyle = `--ltv-cols:${layout.cols};--ltv-rows:${layout.rows}`;
    return `<div class="ltv-roster-fill"><div class="ltv-card-grid" style="${gridStyle}">${rows.map((row) => {
      const c = renderAthleteCells(row, cellOpts);
      return `
                <article class="ltv-athlete-tile${c.flash}${c.placeUp}${c.top}" data-key="${esc(row.key)}">
                    <div class="ltv-athlete-tile-main">
                        ${c.htmlAva}
                        <div class="ltv-name-cell">
                            <div class="ltv-name-rank-flow">
                                ${c.htmlName}
                                <div class="ltv-rank">${c.htmlRank}</div>
                            </div>
                        </div>
                        <div class="ltv-place">${c.htmlPlace}</div>
                    </div>
                    ${layout.showProgress ? `<div class="ltv-athlete-tile-meta"><div class="ltv-progress">${c.htmlProgress}</div></div>` : ""}
                </article>`;
    }).join("")}</div></div>`;
  }
  function renderPresentList(rows) {
    if (!rows.length) {
      return '<div class="ltv-roster-fill"><p class="ltv-empty">\u041F\u043E\u043A\u0430 \u043D\u0438\u043A\u0442\u043E \u043D\u0435 \u043E\u0442\u043C\u0435\u0442\u0438\u043B\u0441\u044F. \u041E\u0442\u043A\u0440\u043E\u0439\u0442\u0435 \u0440\u0435\u0436\u0438\u043C \xAB\u0422\u0440\u0435\u043D\u0435\u0440\xBB \u043D\u0430 \u043F\u043B\u0430\u043D\u0448\u0435\u0442\u0435.</p></div>';
    }
    const layout = presentLayout(rows.length);
    if (layout.mode === "cards") {
      return renderPresentCards(rows, layout);
    }
    const cellOpts = { showProgress: !!layout.showProgress };
    return `
            <div class="ltv-fit-scaler"><div class="ltv-fit-content">
            <table class="ltv-table${layout.showProgress ? "" : " ltv-table--no-progress"}">
                <thead>
                    <tr>
                        <th>\u0420\u0435\u0439\u0442\u0438\u043D\u0433</th>
                        <th></th>
                        <th>\u0424\u0418\u041E</th>
                        <th>\u0420\u0430\u043D\u0433</th>
                        ${layout.showProgress ? "<th>\u041F\u0440\u043E\u0433\u0440\u0435\u0441\u0441</th>" : ""}
                    </tr>
                </thead>
                <tbody>
                    ${rows.map((row) => {
      const c = renderAthleteCells(row, cellOpts);
      return `
                            <tr class="${c.flash}${c.placeUp}${c.top}" data-key="${esc(row.key)}">
                                <td class="ltv-place">${c.htmlPlace}</td>
                                <td>${c.htmlAva}</td>
                                <td class="ltv-name-cell">${c.htmlName}</td>
                                <td class="ltv-rank">${c.htmlRank}</td>
                                ${layout.showProgress ? `<td class="ltv-progress">${c.htmlProgress}</td>` : ""}
                            </tr>`;
    }).join("")}
                </tbody>
            </table>
            </div></div>`;
  }
  function fitScalerInWrap(wrap) {
    if (!wrap) return;
    const scaler = wrap.querySelector(".ltv-fit-scaler");
    const content = wrap.querySelector(".ltv-fit-content");
    if (!scaler || !content) return;
    const availH = wrap.clientHeight;
    const availW = wrap.clientWidth;
    if (availH < 8 || availW < 8) return;
    const isPlan = wrap.classList.contains("ltv-plan-wrap");
    const tvSafe = isTvSafeLayout();
    content.style.transform = "none";
    content.style.transformOrigin = "top left";
    if (isPlan) {
      wrap.style.display = "flex";
      wrap.style.alignItems = "flex-start";
      wrap.style.justifyContent = tvSafe ? "flex-start" : "center";
      const planEl = content.querySelector(".ltv-plan");
      if (planEl) {
        planEl.style.minHeight = "";
        planEl.style.alignContent = "";
        planEl.style.width = "";
      }
      if (tvSafe) {
        content.style.width = "100%";
        content.style.maxWidth = "100%";
        content.style.transform = "none";
        content.style.boxSizing = "border-box";
        scaler.style.width = "100%";
        scaler.style.height = "auto";
        scaler.style.margin = "0";
        const needH3 = Math.max(content.scrollHeight, content.offsetHeight, 1);
        if (needH3 > availH + 2) {
          const scale2 = Math.max(0.55, Math.min(1, availH / needH3));
          content.style.transformOrigin = "top left";
          content.style.transform = `scale(${scale2})`;
          content.style.width = `${(100 / scale2).toFixed(2)}%`;
          scaler.style.height = `${Math.ceil(needH3 * scale2)}px`;
        }
        return;
      }
      content.style.width = "max-content";
      content.style.transform = "none";
      scaler.style.width = "auto";
      scaler.style.height = "auto";
      scaler.style.margin = "0";
      const needW2 = Math.max(content.scrollWidth, content.offsetWidth, 1);
      const needH2 = Math.max(content.scrollHeight, content.offsetHeight, 1);
      const scale = Math.min(1.55, availW / needW2, availH / needH2);
      content.style.width = `${needW2}px`;
      content.style.transformOrigin = "top center";
      content.style.transform = scale >= 0.999 && scale <= 1.001 ? "none" : `scale(${scale})`;
      scaler.style.width = `${Math.ceil(needW2 * scale)}px`;
      scaler.style.height = `${Math.ceil(needH2 * scale)}px`;
      scaler.style.margin = "0 auto";
      return;
    }
    const table = content.querySelector(".ltv-table");
    const grid = content.querySelector(".ltv-card-grid");
    if (table) table.style.borderSpacing = "";
    if (grid) grid.style.gap = "";
    content.style.width = `${availW}px`;
    content.style.transform = "none";
    content.style.transformOrigin = "top left";
    scaler.style.width = `${availW}px`;
    scaler.style.height = "auto";
    scaler.style.margin = "0";
    let needH = content.scrollHeight;
    let needW = content.scrollWidth;
    if (needH < 1) return;
    const overflowH = needH > availH + 2;
    const overflowW = needW > availW + 4;
    if (overflowH || overflowW) {
      let scale = Math.min(1, availH / needH, availW / Math.max(needW, 1));
      if (tvSafe) scale = Math.max(0.5, scale);
      content.style.width = `${availW / Math.max(scale, 0.01)}px`;
      needH = content.scrollHeight;
      needW = content.scrollWidth;
      scale = Math.min(1, availH / needH, availW / Math.max(needW, 1));
      if (tvSafe) scale = Math.max(0.5, scale);
      content.style.width = `${availW / Math.max(scale, 0.01)}px`;
      content.style.transform = `scale(${scale})`;
      scaler.style.width = `${availW}px`;
      scaler.style.height = `${Math.ceil(needH * scale)}px`;
      return;
    }
    if (tvSafe) {
      content.style.width = "100%";
      content.style.transform = "none";
      scaler.style.width = "100%";
      scaler.style.height = "auto";
      return;
    }
    let leftover = availH - needH;
    if (leftover > 16) {
      if (table && table.tBodies[0] && table.tBodies[0].rows.length) {
        const rows = table.tBodies[0].rows.length;
        const gap = Math.min(40, 8 + leftover * 0.92 / rows);
        table.style.borderSpacing = `0 ${gap.toFixed(1)}px`;
      } else if (grid && grid.children.length) {
        const cols = Math.max(1, Number(String(grid.style.getPropertyValue("--ltv-cols") || getComputedStyle(grid).getPropertyValue("--ltv-cols")).trim()) || 2);
        const rowCount = Math.max(1, Math.ceil(grid.children.length / cols));
        const gap = Math.min(22, 8 + leftover * 0.85 / rowCount);
        grid.style.gap = `${gap.toFixed(1)}px`;
      }
      needH = content.scrollHeight;
      leftover = availH - needH;
    }
    const fillScale = Math.min(1.85, availH / Math.max(needH, 1));
    if (fillScale > 1.02) {
      content.style.width = `${availW / fillScale}px`;
      needH = content.scrollHeight;
      const finalScale = Math.min(
        fillScale,
        availH / Math.max(needH, 1),
        availW / Math.max(content.scrollWidth, 1)
      );
      content.style.width = `${availW / Math.max(finalScale, 0.01)}px`;
      needH = content.scrollHeight;
      content.style.transform = `scale(${finalScale})`;
      scaler.style.width = `${availW}px`;
      scaler.style.height = `${Math.ceil(needH * finalScale)}px`;
      return;
    }
    content.style.width = "100%";
    content.style.transform = "none";
    scaler.style.width = "100%";
    scaler.style.height = "auto";
  }
  function fitRosterGrid() {
    if (!isTvSafeLayout()) return;
    const wrap = document.querySelector(".ltv-panel--roster .ltv-table-wrap");
    const fill = wrap && wrap.querySelector(".ltv-roster-fill");
    const grid = fill && fill.querySelector(".ltv-card-grid");
    if (!wrap || !fill || !grid) return;
    const rows = Math.max(1, parseInt(grid.style.getPropertyValue("--ltv-rows"), 10) || 1);
    const cols = Math.max(1, parseInt(grid.style.getPropertyValue("--ltv-cols"), 10) || 1);
    const availH = wrap.clientHeight;
    const availW = wrap.clientWidth;
    if (availH < 40 || availW < 40) return;
    const gap = rows >= 4 ? 4 : rows >= 3 ? 6 : 8;
    const rowH = Math.max(36, Math.floor((availH - gap * (rows - 1)) / rows));
    fill.style.position = "absolute";
    fill.style.left = "0";
    fill.style.top = "0";
    fill.style.right = "0";
    fill.style.bottom = "0";
    fill.style.width = "auto";
    fill.style.height = "auto";
    fill.style.overflow = "hidden";
    grid.style.transform = "none";
    grid.style.width = "100%";
    grid.style.height = "100%";
    grid.style.gap = `${gap}px`;
    grid.style.gridTemplateColumns = `repeat(${cols}, minmax(0, 1fr))`;
    grid.style.gridTemplateRows = `repeat(${rows}, minmax(0, 1fr))`;
    grid.style.alignContent = "stretch";
    grid.querySelectorAll(".ltv-athlete-tile").forEach((tile) => {
      tile.style.maxHeight = `${rowH}px`;
      tile.style.minHeight = "0";
      tile.style.overflow = "hidden";
      tile.style.boxSizing = "border-box";
    });
  }
  function fitTvBoard() {
    if (state.mode !== "tv") return;
    const tableWrap = document.querySelector(".ltv-table-wrap");
    if (tableWrap && tableWrap.querySelector(".ltv-fit-scaler")) {
      fitScalerInWrap(tableWrap);
    } else if (tableWrap && tableWrap.querySelector(".ltv-card-grid")) {
      fitRosterGrid();
    }
    fitScalerInWrap(document.querySelector(".ltv-plan-wrap"));
  }
  function bindTvFit() {
    if (state.fitBound) return;
    state.fitBound = true;
    window.addEventListener("resize", () => {
      if (state.mode === "tv") {
        requestAnimationFrame(fitTvBoard);
      }
    });
  }
  function scheduleTvFit() {
    bindTvFit();
    requestAnimationFrame(() => {
      fitTvBoard();
      const imgs = document.querySelectorAll(".ltv-table-wrap img, .ltv-plan-wrap img");
      let left = imgs.length;
      if (!left) return;
      imgs.forEach((img) => {
        if (img.complete) {
          left -= 1;
          if (!left) fitTvBoard();
          return;
        }
        img.addEventListener("load", () => {
          left -= 1;
          if (!left) fitTvBoard();
        }, { once: true });
        img.addEventListener("error", () => {
          left -= 1;
          if (!left) fitTvBoard();
        }, { once: true });
      });
    });
  }
  function setBodyMode(mode) {
    document.documentElement.classList.toggle("ltv-html-tv", mode === "tv");
    document.body.classList.toggle("ltv-mode-tv", mode === "tv");
    document.body.classList.toggle("ltv-mode-coach", mode === "coach");
  }
  function exercisePlaceLabel(place) {
    const p = Number(place);
    if (!p) return "";
    return `${p}-\u0435 \u043C\u0435\u0441\u0442\u043E`;
  }
  function exercisePlaceHtml(place) {
    const p = Number(place);
    if (!p) return "";
    return `${p}-\u0435 <span class="ltv-focus-gold">\u043C\u0435\u0441\u0442\u043E</span>`;
  }
  function hashSeed(str) {
    let h = 2166136261;
    const s = String(str || "");
    for (let i = 0; i < s.length; i += 1) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }
  function seededPick(items, count, seed) {
    const pool = (items || []).slice();
    let s = seed >>> 0;
    for (let i = pool.length - 1; i > 0; i -= 1) {
      s = Math.imul(s, 1103515245) + 12345 >>> 0;
      const j = s % (i + 1);
      const tmp = pool[i];
      pool[i] = pool[j];
      pool[j] = tmp;
    }
    return pool.slice(0, Math.max(0, count));
  }
  function rankTipExercises(athlete, count = 3) {
    var _a, _b;
    const league = Number(((_a = athlete == null ? void 0 : athlete.rankProgress) == null ? void 0 : _a.league) || (athlete == null ? void 0 : athlete.league) || 3);
    const offset = markOffset(league);
    const exercises = leagueExercises(league);
    const marks = (athlete == null ? void 0 : athlete.rankMarks) || [];
    const pending = [];
    for (let i = 0; i < 20; i += 1) {
      if (marks[offset + i]) continue;
      const label = String(exercises[i] || "").trim();
      if (label) pending.push(label);
    }
    if (!pending.length) return [];
    const seed = hashSeed(`${((_b = state.board) == null ? void 0 : _b.date) || ""}|${athlete.key || athlete.name || ""}|rank-tips`);
    return seededPick(pending, count, seed);
  }
  function renderFocusCardHtml(a) {
    const f = a.focus || {};
    const who = f.firstName || personNameShort(a.name) || "\u2014";
    const title = rankTitle(a);
    const placeMeta = a.place ? `${Number(a.place)} <span class="ltv-focus-gold">\u043C\u0435\u0441\u0442\u043E</span> \u0432 \u0433\u0440\u0443\u043F\u043F\u0435` : "\u0432 \u0433\u0440\u0443\u043F\u043F\u0435";
    const whoMeta = title && title !== "\u2014" ? `${placeMeta} \u2014 ${esc(title)}` : placeMeta;
    const weak = f.weak ? `<p class="ltv-focus-line ltv-focus-line--weak"><span class="ltv-focus-label">\u0417\u043E\u043D\u0430 \u0440\u043E\u0441\u0442\u0430</span>: ${esc((f.weak.action && String(f.weak.action).trim()) || f.weak.label || "")}</p>` : '<p class="ltv-focus-line">\u0421\u0434\u0430\u0439 \u043E\u0441\u0442\u0430\u043B\u044C\u043D\u044B\u0435 \u0442\u0435\u0441\u0442\u044B \u0434\u0438\u0430\u0433\u043D\u043E\u0441\u0442\u0438\u043A\u0438</p>';
    const tips = rankTipExercises(a, 3);
    const rankLine = tips.length ? `<p class="ltv-focus-line ltv-focus-line--rank"><span class="ltv-focus-label">\u0420\u0430\u043D\u0433</span>: \u0432\u044B\u043F\u043E\u043B\u043D\u0438 ${tips.map((t) => esc(t)).join(", ")}</p>` : '<p class="ltv-focus-line ltv-focus-line--rank"><span class="ltv-focus-label">\u0420\u0430\u043D\u0433</span>: \u0432\u0441\u0435 \u043D\u043E\u0440\u043C\u044B \u043B\u0438\u0433\u0438 \u0437\u0430\u043A\u0440\u044B\u0442\u044B</p>';
    return `
            <article class="ltv-focus-card">
                ${avaImgHtml(a, "ltv-focus-ava")}
                <div class="ltv-focus-body">
                    <h4 class="ltv-focus-who">${esc(who)} <span class="ltv-focus-who-meta">\xB7 ${whoMeta}</span></h4>
                    ${weak}
                    ${rankLine}
                </div>
            </article>`;
  }
  function renderSideSlidesHtml(board, rows) {
    const list = focusCandidates(rows);
    if (!list.length) {
      return `
            <div class="ltv-side-slides" id="ltv-side-slides">
                <div class="ltv-side-slide is-active" data-slide="0">
                    <h3 class="ltv-side-title">\u0410\u043D\u0430\u043B\u0438\u0437</h3>
                    <p class="ltv-side-empty">\u041D\u0443\u0436\u043D\u044B \u0440\u0435\u0437\u0443\u043B\u044C\u0442\u0430\u0442\u044B \u0434\u0438\u0430\u0433\u043D\u043E\u0441\u0442\u0438\u043A\u0438 \u2014 \u0442\u043E\u0433\u0434\u0430 \u043F\u043E\u043A\u0430\u0436\u0435\u043C \u0441\u0438\u043B\u044C\u043D\u044B\u0435 \u0438 \u0441\u043B\u0430\u0431\u044B\u0435 \u0441\u0442\u043E\u0440\u043E\u043D\u044B</p>
                </div>
            </div>`;
    }
    if (state.focusSlide >= list.length) {
      state.focusSlide = 0;
    }
    const active = (state.focusSlide % list.length + list.length) % list.length;
    state.focusSlide = active;
    const slides = list.map((a, i) => `
                <div class="ltv-side-slide${i === active ? " is-active" : ""}" data-slide="${i}">
                    <h3 class="ltv-side-title">\u0410\u043D\u0430\u043B\u0438\u0437</h3>
                    ${renderFocusCardHtml(a)}
                </div>`).join("");
    return `
            <div class="ltv-side-slides" id="ltv-side-slides">
                ${slides}
            </div>`;
  }
  function renderBreakPanel() {
    const next = nextSlotInfo();
    const early = presentForSlot(next.slot);
    const when = next.tomorrow ? "\u0437\u0430\u0432\u0442\u0440\u0430" : "\u0447\u0435\u0440\u0435\u0437";
    const list = early.length ? `<div class="ltv-break-list">${early.map((a) => `
                <article class="ltv-break-person">
                    ${avaImgHtml(a, "ltv-break-ava")}
                    <strong>${esc(personNameShort(a.name))}</strong>
                </article>`).join("")}</div>` : '<p class="ltv-break-empty">\u041F\u043E\u043A\u0430 \u043D\u0438\u043A\u0442\u043E \u043D\u0435 \u043E\u0442\u043C\u0435\u0447\u0435\u043D \u043D\u0430 \u0441\u043B\u0435\u0434\u0443\u044E\u0449\u0443\u044E \u0433\u0440\u0443\u043F\u043F\u0443</p>';
    return `
            <div class="ltv-fit-scaler"><div class="ltv-fit-content">
                <div class="ltv-break">
                    <p class="ltv-break-kicker">\u041F\u0435\u0440\u0435\u0440\u044B\u0432</p>
                    <h3 class="ltv-break-title">\u0421\u043B\u0435\u0434\u0443\u044E\u0449\u0430\u044F \u0433\u0440\u0443\u043F\u043F\u0430 \xB7 ${esc(slotLabel(next.slot))}</h3>
                    <p class="ltv-break-timer" id="ltv-break-timer">${esc(when)} ${esc(formatCountdown(next.remainingSec))}</p>
                    <h4 class="ltv-break-sub">\u0423\u0436\u0435 \u043E\u0442\u043C\u0435\u0447\u0435\u043D\u044B \xB7 ${early.length}</h4>
                    ${list}
                </div>
            </div></div>`;
  }
  function renderPlanHtml(planText) {
    const plan = String(planText || "").trim();
    if (!plan) {
      return '<div class="ltv-plan is-empty">\u0422\u0440\u0435\u043D\u0435\u0440 \u0435\u0449\u0451 \u043D\u0435 \u0437\u0430\u043F\u043E\u043B\u043D\u0438\u043B \u043F\u043B\u0430\u043D \u0437\u0430\u043D\u044F\u0442\u0438\u044F.</div>';
    }
    const lines = plan.split(/\n/).map((l) => l.trimEnd()).filter((l) => l.length);
    const cols = lines.length > 12;
    const rows = cols ? Math.ceil(lines.length / 2) : lines.length;
    return `
            <div class="ltv-plan${cols ? " ltv-plan--cols" : ""}" style="--ltv-plan-rows:${rows}">
                ${lines.map((line) => `<div class="ltv-plan-line">${esc(line)}</div>`).join("")}
            </div>`;
  }
  function renderTv() {
    var _a, _b, _c, _d;
    const board = state.board || { present: [], planText: "", presentCount: 0, date: "" };
    const slot = activeSlot();
    const rows = presentForActiveSlot();
    const pageInfo = slot == null ? { slice: [], page: 0, pages: 1, total: presentForSlot(nextSlotInfo().slot).length } : sliceRosterPage(rows);
    const visibleRows = slot == null ? rows : pageInfo.slice;
    const plan = (board.planText || "").trim();
    const layout = presentLayout(visibleRows.length);
    const densityClass = `ltv-density-${layout.density}`;
    const gridClass = `ltv-rows-${layout.rows} ltv-cols-${layout.cols}`;
    setBodyMode("tv");
    const countRight = slot == null ? athletesCountLabel(pageInfo.total) : athletesCountLabel(pageInfo.total, pageInfo);
    root().innerHTML = `
            <div class="ltv-display ${densityClass} ${gridClass}" id="ltv-display">
                <header class="ltv-display-header" id="ltv-header-hotspot">
                    <div class="ltv-brand">
                        <img class="ltv-logo" src="/images/legion-logo.png" alt="\u041B\u0435\u0433\u0438\u043E\u043D \u0421\u0438\u043B\u044B" width="72" height="72">
                    </div>
                    <div class="ltv-brand-name">\u041B\u0435\u0433\u0438\u043E\u043D \u0421\u0438\u043B\u044B</div>
                    <div class="ltv-header-right">
                        ${renderCountdownHtml(false)}
                        <div class="ltv-clock" id="ltv-clock">${esc(formatClock())}</div>
                    </div>
                </header>
                <div class="ltv-display-main">
                    <section class="ltv-panel ltv-panel--roster">
                        <h2 class="ltv-panel-title ltv-panel-title--split">
                            <span class="ltv-panel-title-left">${slot == null ? `\u041F\u0435\u0440\u0435\u0440\u044B\u0432 \xB7 \u0441\u043B\u0435\u0434. ${esc(slotLabel(nextSlotInfo().slot))}` : `\u0413\u0440\u0443\u043F\u043F\u0430 ${esc(slotLabel(slot))}`}</span>
                            <span class="ltv-panel-title-right">${esc(countRight)}</span>
                        </h2>
                        <div class="ltv-table-wrap">
                            ${slot == null ? renderBreakPanel() : renderPresentList(visibleRows)}
                        </div>
                    </section>
                    <section class="ltv-panel ltv-panel--plan">
                        <div class="ltv-plan-block">
                            <div class="ltv-plan-head">
                                <h2 class="ltv-panel-title">\u041F\u043B\u0430\u043D \u0442\u0440\u0435\u043D\u0438\u0440\u043E\u0432\u043A\u0438</h2>
                            </div>
                            <div class="ltv-plan-wrap">
                                <div class="ltv-fit-scaler"><div class="ltv-fit-content">
                                    ${renderPlanHtml(plan)}
                                </div></div>
                            </div>
                        </div>
                        <div class="ltv-side-block">
                            ${renderSideSlidesHtml(board, rows)}
                        </div>
                    </section>
                </div>
                <footer class="ltv-display-foot${state.tvChrome ? " is-open" : ""}" id="ltv-foot">
                    <span>${state.kioskTv ? "Kiosk TV \xB7 \u0443\u0434\u0435\u0440\u0436\u0438\u0432\u0430\u0439\u0442\u0435 \u043B\u043E\u0433\u043E\u0442\u0438\u043F 1 \u0441\u0435\u043A \u2014 \u043D\u0430\u0441\u0442\u0440\u043E\u0439\u043A\u0438" : "\u0423\u0434\u0435\u0440\u0436\u0438\u0432\u0430\u0439\u0442\u0435 \u043B\u043E\u0433\u043E\u0442\u0438\u043F 1 \u0441\u0435\u043A \u2014 \u043D\u0430\u0441\u0442\u0440\u043E\u0439\u043A\u0438"} \xB7 v${esc(String(window.__ltv && window.__ltv.assetVer || ""))}</span>
                    <span class="ltv-foot-actions">
                        ${state.kioskTv ? "" : '<button type="button" class="ltv-btn ltv-btn--ghost" id="ltv-test-rank3">\u0422\u0435\u0441\u0442 \u0440\u0430\u043D\u0433\u0430 III</button>'}
                        <button type="button" class="ltv-btn ltv-btn--ghost" id="ltv-mute">${state.muted ? "\u0417\u0432\u0443\u043A: \u0432\u044B\u043A\u043B" : "\u0417\u0432\u0443\u043A: \u0432\u043A\u043B"}</button>
                        ${state.kioskTv ? "" : '<button type="button" class="ltv-btn ltv-btn--ghost" id="ltv-back-modes">\u0421\u043C\u0435\u043D\u0438\u0442\u044C \u0440\u0435\u0436\u0438\u043C</button>'}
                    </span>
                </footer>
            </div>
            ${state.kioskTv && !isNativeApp && !document.fullscreenElement ? '<button type="button" class="ltv-kiosk-hint" id="ltv-kiosk-hint">\u041D\u0430\u0436\u043C\u0438\u0442\u0435 \u0434\u043B\u044F \u043F\u043E\u043B\u043D\u043E\u044D\u043A\u0440\u0430\u043D\u043D\u043E\u0433\u043E \u0440\u0435\u0436\u0438\u043C\u0430</button>' : ""}`;
    mountCelebOverlay();
    (_a = document.getElementById("ltv-kiosk-hint")) == null ? void 0 : _a.addEventListener("click", async () => {
      var _a2;
      try {
        await document.documentElement.requestFullscreen();
      } catch (_) {
      }
      (_a2 = document.getElementById("ltv-kiosk-hint")) == null ? void 0 : _a2.remove();
    });
    (_b = document.getElementById("ltv-mute")) == null ? void 0 : _b.addEventListener("click", () => {
      state.muted = !state.muted;
      safeLsSet("ltv-muted", state.muted ? "1" : "0");
      if (state.muted) stopAudio();
      render();
    });
    (_c = document.getElementById("ltv-test-rank3")) == null ? void 0 : _c.addEventListener("click", () => {
      var _a2, _b2, _c2, _d2, _e, _f, _g, _h;
      ensureAudioCtx();
      const sample = (((_a2 = state.board) == null ? void 0 : _a2.present) || [])[0];
      const nameParts = splitName((sample == null ? void 0 : sample.name) || "\u041A\u043E\u043D\u0447\u0435\u043D\u043A\u043E \u041C\u0430\u0442\u0432\u0435\u0439");
      const names = ((_c2 = (_b2 = state.board) == null ? void 0 : _b2.rankLeagues) == null ? void 0 : _c2.league3Names) || [];
      let rankIndex = 4;
      if ((sample == null ? void 0 : sample.rankName) && names.length) {
        const idx = names.indexOf(sample.rankName);
        if (idx >= 0) rankIndex = idx;
      } else if (((_d2 = sample == null ? void 0 : sample.rankProgress) == null ? void 0 : _d2.completed) > 0) {
        rankIndex = Math.min(19, Number(sample.rankProgress.completed) - 1);
      }
      const rankName = names[rankIndex] || (sample == null ? void 0 : sample.rankName) || "\u0413\u043B\u0430\u0434\u0438\u0430\u0442\u043E\u0440";
      state.celeb = {
        kind: "rank3",
        name: nameParts.surname,
        rest: nameParts.rest,
        photo: sample ? athletePhoto(sample) : athletePhoto({ avatarIndex: 1 }),
        line: "",
        rankName,
        rankIndex,
        rankImage: bronzeRankImageUrl(rankIndex),
        progressFilled: (_f = (_e = sample == null ? void 0 : sample.rankProgress) == null ? void 0 : _e.completed) != null ? _f : rankIndex + 1,
        progressTotal: (_h = (_g = sample == null ? void 0 : sample.rankProgress) == null ? void 0 : _g.total) != null ? _h : 20,
        place: null,
        placePrev: null,
        key: (sample == null ? void 0 : sample.key) || ""
      };
      playEpicRankFanfare();
      scheduleCelebClear(CELEB_RANK_MS);
      render();
    });
    (_d = document.getElementById("ltv-back-modes")) == null ? void 0 : _d.addEventListener("click", () => {
      stopPolling();
      state.mode = null;
      state.celeb = null;
      stopAudio();
      state.tvChrome = false;
      renderModePick();
    });
    const hotspot = document.getElementById("ltv-header-hotspot");
    let holdTimer = null;
    const clearHold = () => {
      if (holdTimer) {
        clearTimeout(holdTimer);
        holdTimer = null;
      }
    };
    const startHold = () => {
      clearHold();
      holdTimer = setTimeout(() => {
        state.tvChrome = !state.tvChrome;
        const foot = document.getElementById("ltv-foot");
        if (foot) foot.classList.toggle("is-open", state.tvChrome);
        requestAnimationFrame(fitTvBoard);
      }, 900);
    };
    ["mousedown", "touchstart"].forEach((ev) => hotspot == null ? void 0 : hotspot.addEventListener(ev, startHold, { passive: true }));
    ["mouseup", "mouseleave", "touchend", "touchcancel"].forEach((ev) => hotspot == null ? void 0 : hotspot.addEventListener(ev, clearHold));
    scheduleTvFit();
    ensureFocusSlides();
    applyFocusSlideActive();
    if (slot != null && pageInfo.pages > 1) {
      ensureRosterPages();
    } else {
      stopRosterPageTimer();
    }
  }
  function leagueNames(league) {
    var _a;
    const cfgRanks = ((_a = state.board) == null ? void 0 : _a.rankLeagues) || {};
    if (league === 2) return cfgRanks.league2Names || [];
    if (league === 1) return cfgRanks.league1Names || [];
    return cfgRanks.league3Names || [];
  }
  function leagueExercises(league) {
    var _a;
    const cfgRanks = ((_a = state.board) == null ? void 0 : _a.rankLeagues) || {};
    if (league === 2) return cfgRanks.league2Exercises || [];
    if (league === 1) return cfgRanks.league1Exercises || [];
    return cfgRanks.league3Exercises || [];
  }
  function markOffset(league) {
    return league === 3 ? 0 : league === 2 ? 20 : 40;
  }
  async function loadPlansList() {
    const data = await api(`/api/board/plans.php?coach=${encodeURIComponent(COACH)}`);
    state.plans = Array.isArray(data.plans) ? data.plans : [];
    state.activePlanId = data.activePlanId || "";
    if (data.state) applyBoard(data.state, { trustEmptyPresent: true });
    return data;
  }
  async function doCheckin(athlete, action, slot) {
    const data = await api("/api/board/checkin.php", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        coach: COACH,
        athleteKey: athlete.key,
        name: athlete.name,
        athleteId: athlete.id || 0,
        action,
        slot
      })
    });
    if (data.state) applyBoard(data.state, { trustEmptyPresent: true });
    state.slotPick = null;
    return data;
  }
  function rosterPlaceBadge(athlete) {
    const place = athlete && athlete.place != null ? Number(athlete.place) : 0;
    if (!place || place < 1) return "";
    return `<span class="ltv-roster-place" aria-label="\u041C\u0435\u0441\u0442\u043E ${place}">${place}</span>`;
  }
  async function ensureCoachRatings(force) {
    const fresh = state.ratings && Date.now() - (state.ratingsAt || 0) < 25e3;
    if (!force && fresh) return state.ratings;
    if (state.ratingsLoading) return state.ratings;
    state.ratingsLoading = true;
    try {
      const data = await api(`/api/board/ratings.php?coach=${encodeURIComponent(COACH)}`);
      state.ratings = {
        hall: Array.isArray(data.hall) ? data.hall : [],
        club: Array.isArray(data.club) ? data.club : []
      };
      state.ratingsAt = Date.now();
      return state.ratings;
    } finally {
      state.ratingsLoading = false;
    }
  }
  function renderCoachRatingList(kind) {
    const list = ((state.ratings && state.ratings[kind]) || []).filter((a) => {
      const q = String(state.ratingQuery || "").trim().toLowerCase();
      if (!q) return true;
      return String(a.name || "").toLowerCase().includes(q);
    });
    if (!list.length) {
      return `<p class="ltv-empty">${state.ratingQuery ? "\u041D\u0438\u043A\u043E\u0433\u043E \u043D\u0435 \u043D\u0430\u0439\u0434\u0435\u043D\u043E" : "\u041F\u043E\u043A\u0430 \u043D\u0435\u0442 \u0440\u0435\u0437\u0443\u043B\u044C\u0442\u0430\u0442\u043E\u0432 \u0432 \u0440\u0435\u0439\u0442\u0438\u043D\u0433\u0435"}</p>`;
    }
    return `<ol class="ltv-rating-list">${list.map((a) => `
                <li class="ltv-rating-row${!a.coachSlug || a.coachSlug === COACH ? " is-group" : ""}">
                    <span class="ltv-rating-place">${a.place || "\u2014"}</span>
                    ${avaImgHtml(a)}
                    <div class="ltv-rating-meta">
                        <strong>${esc(a.name)}</strong>
                        <small>${kind === "club" && a.coachName ? esc(a.coachName) : ""}</small>
                    </div>
                    ${a.total != null ? `<span class="ltv-rating-points">${a.total}</span>` : ""}
                </li>`).join("")}</ol>`;
  }
  function renderCoachRatingTab(kind) {
    if (state.ratingsLoading && !state.ratings) {
      return '<p class="ltv-empty">\u0417\u0430\u0433\u0440\u0443\u0436\u0430\u0435\u043C \u0440\u0435\u0439\u0442\u0438\u043D\u0433\u2026</p>';
    }
    const title = kind === "hall" ? "\u0420\u0435\u0439\u0442\u0438\u043D\u0433 \u0437\u0430\u043B\u0430" : "\u041E\u0431\u0449\u0438\u0439 \u0440\u0435\u0439\u0442\u0438\u043D\u0433 \u043A\u043B\u0443\u0431\u0430";
    return `
                <div class="ltv-rating">
                    <p class="ltv-note">${esc(title)}</p>
                    <input class="ltv-input" id="ltv-rating-search" type="search" placeholder="\u041D\u0430\u0439\u0434\u0438 \u0441\u0435\u0431\u044F\u2026" value="${esc(state.ratingQuery || "")}" enterkeyhint="search" autocomplete="off">
                    <div id="ltv-rating-body">${renderCoachRatingList(kind)}</div>
                </div>`;
  }
  function renderCoach() {
    var _a, _b, _c;
    stopPolling();
    ensureClock();
    setBodyMode("coach");
    mountCelebOverlay();
    const board = state.board || { roster: [], present: [], planText: "", presentCount: 0 };
    const sess = sessionInfo();
    const roster = board.rosterAll || board.roster || [];
    const present = board.present || [];
    const exercises = board.exercises || [];
    const pickSlots = sess.slots || [17, 18, 19];
    const checkin = checkinSlotNow();
    let body = "";
    if (state.coachTab === "roster") {
      body = `
                <div class="ltv-roster">
                    ${roster.map((a) => `
                        <button type="button" class="ltv-roster-item${a.present ? " is-on" : ""}" data-key="${esc(a.key)}">
                            ${rosterPlaceBadge(a)}
                            ${avaImgHtml(a)}
                            <strong>${esc(a.name)}</strong>
                            <small>${a.present ? `${slotLabel(a.presentSlot || a.homeSlot)}${a.subscription && (a.subscription.hasDebt || a.subscription.label === "D") ? " \xB7 D" : a.subscription && a.subscription.label ? ` \xB7 ${esc(a.subscription.label)}` : ""}` : esc(rankTitle(a))}</small>
                        </button>`).join("")}
                </div>
                ${state.slotPick ? `
                <div class="ltv-slot-pick" id="ltv-slot-pick">
                    <div class="ltv-slot-pick-card ltv-slot-pick-card--compact">
                        ${avaImgHtml(state.slotPick)}
                        <h2>${esc(state.slotPick.name)}</h2>
                        <div class="ltv-slot-pick-grid">
                            ${pickSlots.map((h) => `
                                <button type="button" class="ltv-slot-pick-btn${Number(checkin) === Number(h) ? " is-suggested" : ""}" data-pick-slot="${h}">
                                    ${slotLabel(h)}
                                </button>`).join("")}
                        </div>
                        <button type="button" class="ltv-btn ltv-btn--ghost" id="ltv-slot-pick-cancel">\u041E\u0442\u043C\u0435\u043D\u0430</button>
                    </div>
                </div>` : ""}
                ${state.checkoutAsk ? `
                <div class="ltv-slot-pick" id="ltv-checkout-ask">
                    <div class="ltv-slot-pick-card ltv-confirm-card">
                        ${avaImgHtml(state.checkoutAsk)}
                        <h2>\u0423\u0434\u0430\u043B\u0438\u0442\u044C \u043E\u0442\u043C\u0435\u0442\u043A\u0443?</h2>
                        <p>\u0412\u044B \u0445\u043E\u0442\u0438\u0442\u0435 \u0443\u0434\u0430\u043B\u0438\u0442\u044C \u043E\u0442\u043C\u0435\u0442\u043A\u0443 <strong>${esc(state.checkoutAsk.name)}</strong> \u0441 \u0437\u0430\u043D\u044F\u0442\u0438\u044F?</p>
                        <div class="ltv-confirm-actions">
                            <button type="button" class="ltv-btn ltv-btn--primary ltv-btn--lg" id="ltv-checkout-ok">\u041E\u041A</button>
                            <button type="button" class="ltv-btn ltv-btn--ghost ltv-btn--lg" id="ltv-checkout-cancel">\u041E\u0442\u043C\u0435\u043D\u0430</button>
                        </div>
                    </div>
                </div>` : ""}`;
    } else if (state.coachTab === "results") {
      if (!present.length) {
        body = '<p class="ltv-empty">\u0421\u043D\u0430\u0447\u0430\u043B\u0430 \u043E\u0442\u043C\u0435\u0442\u044C\u0442\u0435 \u0434\u0435\u0442\u0435\u0439 \u0432\u043E \u0432\u043A\u043B\u0430\u0434\u043A\u0435 \xAB\u041D\u0430 \u0442\u0440\u0435\u043D\u0438\u0440\u043E\u0432\u043A\u0435\xBB.</p>';
      } else {
        body = `<div class="ltv-present-list">${present.map((a) => {
          var _a2, _b2, _c2, _d;
          const league = ((_a2 = a.rankProgress) == null ? void 0 : _a2.league) || 3;
          const offset = markOffset(league);
          const exercisesRank = leagueExercises(league);
          const marks = a.rankMarks || [];
          const chips = Array.from({ length: 20 }, (_, i) => {
            const on = !!marks[offset + i];
            const label = String(exercisesRank[i] || "\u041D\u043E\u0440\u043C\u0430 " + (i + 1)).trim();
            return {
              on,
              idx: offset + i,
              html: `<button type="button" class="ltv-rank-chip${on ? " is-on" : ""}"
                                data-rank="${esc(a.key)}" data-idx="${offset + i}" data-name="${esc(a.name)}" data-id="${a.id || 0}" data-on="${on ? 1 : 0}">
                                ${esc(label)}
                            </button>`
            };
          });
          chips.sort((x, y) => Number(x.on) - Number(y.on) || x.idx - y.idx);
          return `
                        <article class="ltv-athlete-card" data-key="${esc(a.key)}">
                            <div class="ltv-athlete-card-head">
                                ${avaImgHtml(a)}
                                <div>
                                    <strong class="ltv-name">${esc(a.name)}</strong>
                                    <div class="ltv-note" style="margin:0">${esc(athleteResultsMeta(a))}</div>
                                </div>
                            </div>
                            <div class="ltv-ex-grid">
                                ${exercises.map((ex) => `
                                    <label>${esc(ex.tabShort || ex.label)}
                                        <input type="number" inputmode="decimal" data-result="${esc(a.key)}" data-ex="${esc(ex.key)}"
                                            data-name="${esc(a.name)}" data-id="${a.id || 0}"
                                            value="${a.results && a.results[ex.key] > 0 ? a.results[ex.key] : ""}"
                                            data-saved="${a.results && a.results[ex.key] > 0 ? a.results[ex.key] : 0}">
                                    </label>`).join("")}
                            </div>
                            <div class="ltv-rank-grid">
                                ${chips.map((c) => c.html).join("")}
                            </div>
                        </article>`;
        }).join("")}</div>`;
      }
    } else if (state.coachTab === "plan" && !state.kioskTablet) {
      const plans = state.plans || [];
      const activeId = state.activePlanId || board.activePlanId || "";
      if (!plans.length) {
        body = '<p class="ltv-empty">\u041D\u0435\u0442 \u0441\u043E\u0445\u0440\u0430\u043D\u0451\u043D\u043D\u044B\u0445 \u043F\u043B\u0430\u043D\u043E\u0432. \u0421\u043E\u0437\u0434\u0430\u0439\u0442\u0435 \u043F\u043B\u0430\u043D \u0432 \u043B\u0438\u0447\u043D\u043E\u043C \u043A\u0430\u0431\u0438\u043D\u0435\u0442\u0435 \u0442\u0440\u0435\u043D\u0435\u0440\u0430 (\u0440\u0435\u0436\u0438\u043C \u0442\u0440\u0435\u043D\u0438\u0440\u043E\u0432\u043A\u0438).</p>';
      } else {
        body = `<div class="ltv-plan-list">${plans.map((p) => {
          const active = String(p.id) === String(activeId);
          const preview = String(p.text || "").trim().split(/\n/).slice(0, 4).join("\n");
          return `
                        <article class="ltv-plan-card${active ? " is-active" : ""}">
                            <div class="ltv-plan-card-head">
                                <strong>${esc(p.title || "\u0411\u0435\u0437 \u043D\u0430\u0437\u0432\u0430\u043D\u0438\u044F")}</strong>
                                <span>${esc(p.date ? formatDateRu(p.date) : "")}</span>
                            </div>
                            <pre class="ltv-plan-card-text">${esc(preview || "\u2014")}</pre>
                            <button type="button" class="ltv-btn${active ? "" : " ltv-btn--primary"}" data-activate-plan="${esc(p.id)}" ${active ? "disabled" : ""}>
                                ${active ? "\u0410\u043A\u0442\u0438\u0432\u0435\u043D \u043D\u0430 TV" : "\u041F\u043E\u043A\u0430\u0437\u0430\u0442\u044C \u043D\u0430 TV"}
                            </button>
                        </article>`;
        }).join("")}</div>`;
      }
    } else if (state.coachTab === "rating-hall" || state.coachTab === "rating-club") {
      body = renderCoachRatingTab(state.coachTab === "rating-hall" ? "hall" : "club");
    } else if (state.coachTab === "plan" && state.kioskTablet) {
      state.coachTab = "roster";
      body = '<p class="ltv-empty">\u0417\u0430\u0433\u0440\u0443\u0437\u043A\u0430\u2026</p>';
    } else {
      body = '<p class="ltv-empty">\u0412\u044B\u0431\u0435\u0440\u0438\u0442\u0435 \u0432\u043A\u043B\u0430\u0434\u043A\u0443.</p>';
    }
    root().innerHTML = `
            <div class="ltv-coach">
                <header class="ltv-coach-header">
                    <h1>${esc(COACH_NAME)}</h1>
                    <div class="ltv-coach-actions">
                        <div class="ltv-clock ltv-clock--coach" id="ltv-clock">${esc(formatClock())}</div>
                        ${state.kioskTablet ? "" : '<button type="button" class="ltv-btn ltv-btn--ghost" id="ltv-back-modes">\u0420\u0435\u0436\u0438\u043C\u044B</button>'}
                    </div>
                </header>
                <div class="ltv-tabs${state.kioskTablet ? " ltv-tabs--tablet" : ""}">
                    <button type="button" class="ltv-btn${state.coachTab === "roster" ? " is-active" : ""}" data-tab="roster">\u041D\u0430 \u0442\u0440\u0435\u043D\u0438\u0440\u043E\u0432\u043A\u0435</button>
                    <button type="button" class="ltv-btn${state.coachTab === "results" ? " is-active" : ""}" data-tab="results">\u0420\u0435\u0437\u0443\u043B\u044C\u0442\u0430\u0442\u044B \u0438 \u0440\u0430\u043D\u0433\u0438</button>
                    <button type="button" class="ltv-btn${state.coachTab === "rating-hall" ? " is-active" : ""}" data-tab="rating-hall">\u0420\u0435\u0439\u0442\u0438\u043D\u0433 \u0437\u0430\u043B\u0430</button>
                    <button type="button" class="ltv-btn${state.coachTab === "rating-club" ? " is-active" : ""}" data-tab="rating-club">\u041E\u0431\u0449\u0438\u0439 \u0440\u0435\u0439\u0442\u0438\u043D\u0433</button>
                    ${state.kioskTablet ? "" : `<button type="button" class="ltv-btn${state.coachTab === "plan" ? " is-active" : ""}" data-tab="plan">\u041F\u043B\u0430\u043D</button>`}
                </div>
                ${body}
                <p id="ltv-status" class="ltv-status${state.statusKind ? " is-" + state.statusKind : ""}">${esc(state.status)}</p>
            </div>`;
    if (state.kioskTablet && state.coachTab === "plan") {
      state.coachTab = "roster";
      render();
      return;
    }
    root().querySelectorAll("[data-tab]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const tab = btn.getAttribute("data-tab");
        if (state.kioskTablet && tab === "plan") return;
        state.coachTab = tab;
        if (tab === "plan") {
          try {
            setStatus("\u0417\u0430\u0433\u0440\u0443\u0436\u0430\u0435\u043C \u043F\u043B\u0430\u043D\u044B\u2026");
            await loadPlansList();
            setStatus("");
          } catch (err) {
            setStatus(err.message || "\u041E\u0448\u0438\u0431\u043A\u0430 \u043F\u043B\u0430\u043D\u043E\u0432", "error");
          }
        }
        if (tab === "rating-hall" || tab === "rating-club") {
          try {
            setStatus("\u0417\u0430\u0433\u0440\u0443\u0436\u0430\u0435\u043C \u0440\u0435\u0439\u0442\u0438\u043D\u0433\u2026");
            await ensureCoachRatings(false);
            setStatus("");
          } catch (err) {
            setStatus(err.message || "\u041E\u0448\u0438\u0431\u043A\u0430 \u0440\u0435\u0439\u0442\u0438\u043D\u0433\u0430", "error");
          }
        }
        render();
      });
    });
    const ratingSearch = document.getElementById("ltv-rating-search");
    if (ratingSearch) {
      ratingSearch.addEventListener("input", () => {
        state.ratingQuery = ratingSearch.value || "";
        const box = document.getElementById("ltv-rating-body");
        if (box) {
          box.innerHTML = renderCoachRatingList(state.coachTab === "rating-hall" ? "hall" : "club");
        }
      });
    }
    (_a = document.getElementById("ltv-back-modes")) == null ? void 0 : _a.addEventListener("click", () => {
      if (state.kioskTablet) return;
      state.mode = null;
      renderModePick();
    });
    clearRosterLongPress();
    root().querySelectorAll(".ltv-roster-item").forEach((btn) => {
      const key = btn.getAttribute("data-key");
      const athlete = roster.find((a) => a.key === key);
      if (!athlete) return;
      let skipClick = false;
      const openPicker = () => {
        clearRosterLongPress();
        state.slotPick = {
          key: athlete.key,
          name: athlete.name,
          id: athlete.id || 0,
          photo: athletePhoto(athlete),
          avatarIndex: athlete.avatarIndex || 1,
          hasPhoto: athlete.hasPhoto
        };
        render();
      };
      btn.addEventListener("pointerdown", (e) => {
        if (athlete.present) return;
        if (e.pointerType === "mouse" && e.button !== 0) return;
        skipClick = false;
        clearRosterLongPress();
        rosterLongPress.key = key;
        rosterLongPress.pointerId = e.pointerId;
        rosterLongPress.startX = e.clientX;
        rosterLongPress.startY = e.clientY;
        rosterLongPress.armed = true;
        try {
          btn.setPointerCapture(e.pointerId);
        } catch (_) {
        }
        rosterLongPress.timer = setTimeout(() => {
          if (!rosterLongPress.armed || rosterLongPress.key !== key) {
            clearRosterLongPress();
            return;
          }
          if (!btn.isConnected || !btn.hasPointerCapture(e.pointerId)) {
            clearRosterLongPress();
            return;
          }
          skipClick = true;
          clearRosterLongPress();
          openPicker();
        }, ROSTER_LONG_PRESS_MS);
      });
      btn.addEventListener("pointermove", (e) => {
        if (!rosterLongPress.armed || rosterLongPress.pointerId !== e.pointerId) return;
        const dx = e.clientX - rosterLongPress.startX;
        const dy = e.clientY - rosterLongPress.startY;
        if (dx * dx + dy * dy > ROSTER_LONG_PRESS_MOVE_PX * ROSTER_LONG_PRESS_MOVE_PX) {
          clearRosterLongPress();
        }
      });
      const endPress = (e) => {
        if (rosterLongPress.pointerId != null && e.pointerId !== rosterLongPress.pointerId) return;
        clearRosterLongPress();
      };
      btn.addEventListener("pointerup", endPress);
      btn.addEventListener("pointercancel", endPress);
      btn.addEventListener("lostpointercapture", () => clearRosterLongPress());
      btn.addEventListener("click", async () => {
        if (skipClick) {
          skipClick = false;
          return;
        }
        clearRosterLongPress();
        if (athlete.present) {
          state.checkoutAsk = {
            key: athlete.key,
            name: athlete.name,
            id: athlete.id || 0,
            photo: athletePhoto(athlete),
            avatarIndex: athlete.avatarIndex || 1,
            hasPhoto: athlete.hasPhoto,
            presentSlot: athlete.presentSlot,
            homeSlot: athlete.homeSlot
          };
          render();
          return;
        }
        const autoSlot = checkinSlotNow();
        if (autoSlot == null) {
          openPicker();
          return;
        }
        try {
          setStatus(`\u041E\u0442\u043C\u0435\u0447\u0430\u0435\u043C \u043D\u0430 ${slotLabel(autoSlot)}\u2026`);
          await doCheckin(athlete, "in", autoSlot);
          setStatus(`${athlete.name} \xB7 ${slotLabel(autoSlot)}`, "ok");
          render();
        } catch (err) {
          setStatus(err.message || "\u041E\u0448\u0438\u0431\u043A\u0430", "error");
        }
      });
    });
    (_b = document.getElementById("ltv-slot-pick-cancel")) == null ? void 0 : _b.addEventListener("click", () => {
      state.slotPick = null;
      render();
    });
    (_c = document.getElementById("ltv-slot-pick")) == null ? void 0 : _c.addEventListener("click", (e) => {
      if (e.target === e.currentTarget) {
        state.slotPick = null;
        render();
      }
    });
    const checkoutCancel = document.getElementById("ltv-checkout-cancel");
    if (checkoutCancel) {
      checkoutCancel.addEventListener("click", () => {
        state.checkoutAsk = null;
        render();
      });
    }
    const checkoutAskEl = document.getElementById("ltv-checkout-ask");
    if (checkoutAskEl) {
      checkoutAskEl.addEventListener("click", (e) => {
        if (e.target === e.currentTarget) {
          state.checkoutAsk = null;
          render();
        }
      });
    }
    const checkoutOk = document.getElementById("ltv-checkout-ok");
    if (checkoutOk) {
      checkoutOk.addEventListener("click", async () => {
        const athlete = state.checkoutAsk;
        if (!athlete) return;
        try {
          setStatus("\u0421\u043D\u0438\u043C\u0430\u0435\u043C\u2026");
          const outSlot = athlete.presentSlot || athlete.homeSlot || checkinSlotNow() || pickSlots[0];
          state.checkoutAsk = null;
          await doCheckin(athlete, "out", outSlot);
          setStatus("\u041F\u043E\u0441\u0435\u0449\u0435\u043D\u0438\u0435 \u0441\u043D\u044F\u0442\u043E", "ok");
          render();
        } catch (err) {
          setStatus(err.message || "\u041E\u0448\u0438\u0431\u043A\u0430", "error");
          render();
        }
      });
    }
    root().querySelectorAll("[data-pick-slot]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const pick = state.slotPick;
        const chosen = Number(btn.getAttribute("data-pick-slot"));
        if (!pick || !chosen) return;
        try {
          setStatus(`\u041E\u0442\u043C\u0435\u0447\u0430\u0435\u043C \u043D\u0430 ${slotLabel(chosen)}\u2026`);
          await doCheckin(pick, "in", chosen);
          setStatus(`${pick.name} \xB7 ${slotLabel(chosen)}`, "ok");
          render();
        } catch (err) {
          setStatus(err.message || "\u041E\u0448\u0438\u0431\u043A\u0430", "error");
        }
      });
    });
    root().querySelectorAll("[data-activate-plan]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const id = btn.getAttribute("data-activate-plan");
        if (!id) return;
        try {
          setStatus("\u0410\u043A\u0442\u0438\u0432\u0438\u0440\u0443\u0435\u043C \u043F\u043B\u0430\u043D\u2026");
          const data = await api("/api/board/plans.php", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ coach: COACH, action: "activate", id })
          });
          state.plans = Array.isArray(data.plans) ? data.plans : state.plans;
          state.activePlanId = data.activePlanId || id;
          if (data.state) applyBoard(data.state);
          setStatus("\u041F\u043B\u0430\u043D \u043D\u0430 TV", "ok");
          render();
        } catch (err) {
          setStatus(err.message || "\u041E\u0448\u0438\u0431\u043A\u0430", "error");
        }
      });
    });
    root().querySelectorAll("input[data-result]").forEach((input) => {
      const save = async () => {
        const raw = input.value.trim();
        const num = raw === "" ? 0 : parseFloat(raw.replace(",", "."));
        const saved = parseFloat(input.dataset.saved || "0") || 0;
        if (Number.isNaN(num) || num === saved) return;
        try {
          setStatus("\u0421\u043E\u0445\u0440\u0430\u043D\u044F\u0435\u043C \u0440\u0435\u0437\u0443\u043B\u044C\u0442\u0430\u0442\u2026");
          await api("/api/coach/update_result.php", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              coach: COACH,
              name: input.dataset.name,
              athleteId: Number(input.dataset.id || 0),
              exercise: input.dataset.ex,
              value: num
            })
          });
          input.dataset.saved = String(num);
          await loadBoard();
          setStatus("\u0420\u0435\u0437\u0443\u043B\u044C\u0442\u0430\u0442 \u0441\u043E\u0445\u0440\u0430\u043D\u0451\u043D", "ok");
          render();
        } catch (err) {
          setStatus(err.message || "\u041E\u0448\u0438\u0431\u043A\u0430", "error");
        }
      };
      input.addEventListener("change", save);
      input.addEventListener("blur", save);
    });
    root().querySelectorAll("[data-rank]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const on = btn.getAttribute("data-on") === "1";
        const next = on ? 0 : 1;
        try {
          setStatus("\u0421\u043E\u0445\u0440\u0430\u043D\u044F\u0435\u043C \u0440\u0430\u043D\u0433\u2026");
          await api("/api/coach/update_rank_mark.php", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              coach: COACH,
              name: btn.dataset.name,
              athleteId: Number(btn.dataset.id || 0),
              markIndex: Number(btn.dataset.idx),
              value: next
            })
          });
          await loadBoard();
          setStatus(next ? "\u041D\u043E\u0440\u043C\u0430 \u043E\u0442\u043C\u0435\u0447\u0435\u043D\u0430" : "\u041D\u043E\u0440\u043C\u0430 \u0441\u043D\u044F\u0442\u0430", "ok");
          render();
        } catch (err) {
          setStatus(err.message || "\u041E\u0448\u0438\u0431\u043A\u0430", "error");
        }
      });
    });
  }
  function render() {
    if (!state.authenticated) {
      renderLogin();
      return;
    }
    if (state.mode === "tv") {
      renderTv();
      return;
    }
    if (state.mode === "coach") {
      renderCoach();
      return;
    }
    renderModePick();
  }
  async function boot() {
    if (!root()) return;
    try {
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
      root().innerHTML = `<div class="ltv-screen"><div class="ltv-card"><h1>\u041E\u0448\u0438\u0431\u043A\u0430</h1><p class="ltv-error">${esc(err.message || "\u041D\u0435 \u0443\u0434\u0430\u043B\u043E\u0441\u044C \u0437\u0430\u0433\u0440\u0443\u0437\u0438\u0442\u044C")}</p></div></div>`;
    }
  }
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})();
