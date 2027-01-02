(() => {
  'use strict';

  const CHANNEL = 'TIKTOK_BG_PLAY_V2';
  const CLEAN_STYLE_ID = 'ttbg-clean-style';
  const CLEAN_ATTR = 'data-ttbg-clean';
  const SPEED_MIN = 0.5;
  const SPEED_MAX = 2.0;
  const SPEED_STEP = 0.25;
  const AUTO_SCROLL_DEBOUNCE_MS = 1500;
  const ARROW_FALLBACK_DELAY_MS = 150;
  const HUD_DURATION_MS = 950;
  const HOOK_READY_MAX = 3;
  const HOOK_READY_COOLDOWN_MS = 2000;

  const DEFAULT_CFG = {
    enabled: true,
    guardPause: true,
    autoScroll: false,
    cleanMode: false,
    playbackRate: 1.0,
  };

  let currentCfg = { ...DEFAULT_CFG };
  let hookReadyCount = 0;
  let lastHookReadyAt = -1e9;
  let lastAutoScrollAt = -1e9;
  const autoScrollState = typeof WeakMap === 'function' ? new WeakMap() : null;
  const pending = new Map();

  const isValidRate = (val) => typeof val === 'number' && Number.isFinite(val);
  const clampRate = (val) => {
    if (!isValidRate(val)) return 1.0;
    const clamped = Math.min(SPEED_MAX, Math.max(SPEED_MIN, val));
    return Math.round(clamped * 100) / 100;
  };
  const formatRate = (rate) => `${Number(clampRate(rate).toFixed(2))}×`;

  const makeReqId = () => {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID();
    }
    return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
  };

  const sanitizeCfg = (raw, fallback = DEFAULT_CFG) => {
    const base = raw && typeof raw === 'object' ? raw : {};
    return {
      enabled: typeof base.enabled === 'boolean' ? base.enabled : Boolean(fallback.enabled),
      guardPause: typeof base.guardPause === 'boolean' ? base.guardPause : Boolean(fallback.guardPause),
      autoScroll: typeof base.autoScroll === 'boolean' ? base.autoScroll : Boolean(fallback.autoScroll),
      cleanMode: typeof base.cleanMode === 'boolean' ? base.cleanMode : Boolean(fallback.cleanMode),
      playbackRate: isValidRate(base.playbackRate) ? clampRate(base.playbackRate) : clampRate(fallback.playbackRate),
    };
  };

  const safeStorageSet = async (patch) => {
    if (!chrome?.storage?.local?.set) return;
    try {
      await chrome.storage.local.set(patch);
    } catch {
      // Ignore context invalidation or storage quota failures
    }
  };

  // --- Scoped Clean Mode CSS (preserves video player, controls, search, comments, bare <footer>) ---
  const CLEAN_CSS = `
    html[${CLEAN_ATTR}="1"] [data-e2e="side-nav-container"],
    html[${CLEAN_ATTR}="1"] [class*="DivSideNavContainer"],
    html[${CLEAN_ATTR}="1"] [class*="DivSideNavPlaceholderContainer"],
    html[${CLEAN_ATTR}="1"] [data-e2e="nav-footer"],
    html[${CLEAN_ATTR}="1"] [class*="DivFooterContainer"],
    html[${CLEAN_ATTR}="1"] [class*="DivCopyright"],
    html[${CLEAN_ATTR}="1"] [data-e2e="top-get-app"],
    html[${CLEAN_ATTR}="1"] [data-e2e="get-app-btn"],
    html[${CLEAN_ATTR}="1"] [data-e2e="bottom-get-app"],
    html[${CLEAN_ATTR}="1"] [data-e2e="download-app-button"],
    html[${CLEAN_ATTR}="1"] [data-e2e="promo-banner"],
    html[${CLEAN_ATTR}="1"] [data-e2e="login-banner"],
    html[${CLEAN_ATTR}="1"] [data-e2e="nav-explore"],
    html[${CLEAN_ATTR}="1"] [data-e2e="nav-live"],
    html[${CLEAN_ATTR}="1"] [class*="DivPromotionBanner"],
    html[${CLEAN_ATTR}="1"] [class*="DivPromotionContainer"],
    html[${CLEAN_ATTR}="1"] [class*="DivBottomPromotion"],
    html[${CLEAN_ATTR}="1"] [class*="DivGetApp"],
    html[${CLEAN_ATTR}="1"] [class*="DivDownloadApp"],
    html[${CLEAN_ATTR}="1"] [class*="DivCoinsBanner"] {
      display: none !important;
    }

    html[${CLEAN_ATTR}="1"] main,
    html[${CLEAN_ATTR}="1"] [class*="DivMainContainer"] {
      margin-inline: auto !important;
      max-width: 100% !important;
    }
  `;

  const ensureCleanStyle = () => {
    if (document.getElementById(CLEAN_STYLE_ID)) return;
    const parent = document.head || document.documentElement;
    if (!parent || typeof document.createElement !== 'function') return;
    const style = document.createElement('style');
    style.id = CLEAN_STYLE_ID;
    style.textContent = CLEAN_CSS;
    parent.appendChild(style);
  };

  const applyCleanMode = (enabled) => {
    ensureCleanStyle();
    if (!document.documentElement) return;
    if (enabled) {
      document.documentElement.setAttribute(CLEAN_ATTR, '1');
    } else {
      document.documentElement.removeAttribute(CLEAN_ATTR);
    }
  };

  // --- Transient closed-Shadow micro-HUD (ISOLATED world, zero idle animations) ---
  let hudEl = null;
  let hudTimer = null;

  const ensureHud = () => {
    if (hudEl) return hudEl;
    if (
      typeof document.createElement !== 'function' ||
      !document.documentElement ||
      typeof document.documentElement.appendChild !== 'function'
    ) {
      return null;
    }
    try {
      const host = document.createElement('div');
      host.id = 'ttbg-hud-host';
      host.style.cssText =
        'position:fixed!important;top:64px!important;left:50%!important;transform:translateX(-50%)!important;' +
        'z-index:2147483647!important;pointer-events:none!important;background:none!important;border:0!important;' +
        'margin:0!important;padding:0!important;display:block!important;';
      if (typeof host.attachShadow !== 'function') return null;
      const root = host.attachShadow({ mode: 'closed' });
      const style = document.createElement('style');
      style.textContent = `
        :host { all: initial; }
        .pill {
          font-family: "Segoe UI Variable Text", "Segoe UI", system-ui, sans-serif;
          font-size: 12.5px;
          font-weight: 700;
          letter-spacing: 0.01em;
          color: #f8f5ff;
          background: rgba(19, 17, 32, 0.84);
          border: 1px solid rgba(196, 181, 253, 0.45);
          box-shadow: 0 10px 26px -10px rgba(0, 0, 0, 0.65), inset 0 1px 0 rgba(255, 255, 255, 0.16);
          backdrop-filter: blur(14px);
          border-radius: 999px;
          padding: 7px 14px;
          white-space: nowrap;
          opacity: 0;
          transform: translateY(-6px);
          pointer-events: none;
        }
        .pill.show {
          opacity: 1;
          transform: translateY(0);
        }
        @media (prefers-reduced-motion: no-preference) {
          .pill {
            transition: opacity 150ms ease, transform 160ms cubic-bezier(0.22, 1, 0.36, 1);
          }
        }
      `;
      const pill = document.createElement('div');
      pill.className = 'pill';
      pill.setAttribute('role', 'status');
      pill.setAttribute('aria-live', 'polite');
      root.appendChild(style);
      root.appendChild(pill);
      document.documentElement.appendChild(host);
      hudEl = pill;
      return pill;
    } catch {
      return null;
    }
  };

  const showHud = (text) => {
    const pill = ensureHud();
    if (!pill) return;
    pill.textContent = String(text || '');
    pill.classList.add('show');
    if (typeof clearTimeout === 'function' && hudTimer !== null) {
      clearTimeout(hudTimer);
      hudTimer = null;
    }
    if (typeof setTimeout === 'function') {
      hudTimer = setTimeout(() => {
        pill.classList.remove('show');
        hudTimer = null;
      }, HUD_DURATION_MS);
    }
  };

  // --- Video & DOM helpers ---
  const isEditableFocused = () => {
    let active = document.activeElement;
    while (active && active.shadowRoot && active.shadowRoot.activeElement) {
      active = active.shadowRoot.activeElement;
    }
    if (!active || active.nodeType !== 1) return false;
    const tag = active.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
    if (active.isContentEditable) return true;
    const role = typeof active.getAttribute === 'function' ? active.getAttribute('role') : null;
    return role === 'textbox' || role === 'searchbox' || role === 'combobox';
  };

  const isVideoEl = (el) => Boolean(el && el.nodeType === 1 && el.tagName === 'VIDEO');

  const pickActiveVideo = () => {
    const videos = document.querySelectorAll('video');
    if (videos.length === 0) return null;
    for (const v of videos) {
      if (!v.paused && !v.ended) return v;
    }
    let best = videos[0];
    let bestArea = 0;
    for (const v of videos) {
      const r = v.getBoundingClientRect();
      const area = Math.max(0, r.width) * Math.max(0, r.height);
      if (area > bestArea) {
        bestArea = area;
        best = v;
      }
    }
    return best;
  };

  // --- Config sync (bridge -> page-hook ONLY; NO sessionStorage read, NO SYNC_CFG) ---
  const postConfig = (cfg) => {
    const clean = sanitizeCfg(cfg, DEFAULT_CFG);
    currentCfg = clean;
    applyCleanMode(clean.cleanMode);
    window.postMessage(
      {
        channel: CHANNEL,
        type: 'SET_CONFIG',
        enabled: clean.enabled,
        guardPause: clean.guardPause,
        playbackRate: clean.playbackRate,
      },
      window.location.origin
    );
  };

  const syncFromStorage = async () => {
    if (!chrome?.storage?.local?.get) return;
    try {
      const res = await chrome.storage.local.get(DEFAULT_CFG);
      postConfig(res);
    } catch {
      // Ignore context invalidation
    }
  };

  const askPageHook = (type, extra = {}, timeoutMs = 700) => {
    const reqId = makeReqId();
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        pending.delete(reqId);
        resolve(null);
      }, timeoutMs);
      pending.set(reqId, (state) => {
        clearTimeout(timer);
        resolve(state);
      });
      window.postMessage({ channel: CHANNEL, type, reqId, ...extra }, window.location.origin);
    });
  };

  const buildLocalMediaState = (extra = {}) => {
    const v = pickActiveVideo();
    return {
      hasVideo: Boolean(v),
      playing: Boolean(v && !v.paused && !v.ended),
      muted: Boolean(v && (v.muted || v.volume === 0)),
      volume: v ? Math.min(100, Math.max(0, Math.round((Number(v.volume) || 0) * 100))) : 0,
      blockedPauses: 0,
      playbackRate: currentCfg.playbackRate,
      inPip: Boolean(document.pictureInPictureElement),
      autoScroll: currentCfg.autoScroll,
      cleanMode: currentCfg.cleanMode,
      autoplayBlocked: Boolean(extra.autoplayBlocked),
      pipError: Boolean(extra.pipError),
    };
  };

  const sanitizeMediaState = (raw) => {
    if (!raw || typeof raw !== 'object') return null;
    const vol = Number(raw.volume);
    const bp = Number(raw.blockedPauses);
    return {
      hasVideo: Boolean(raw.hasVideo),
      playing: Boolean(raw.playing),
      muted: Boolean(raw.muted),
      volume: Number.isFinite(vol) ? Math.min(100, Math.max(0, Math.round(vol))) : 0,
      blockedPauses: Number.isFinite(bp) ? Math.min(999999, Math.max(0, Math.floor(bp))) : 0,
      playbackRate: currentCfg.playbackRate,
      inPip: Boolean(document.pictureInPictureElement),
      autoScroll: currentCfg.autoScroll,
      cleanMode: currentCfg.cleanMode,
      autoplayBlocked: Boolean(raw.autoplayBlocked),
      pipError: Boolean(raw.pipError),
    };
  };

  // --- Speed & PiP actions (ISOLATED world) ---
  const setSpeedAndPersist = async (nextRate, notifyHook = true) => {
    if (!isValidRate(nextRate)) return sanitizeMediaState(buildLocalMediaState());
    const rate = clampRate(nextRate);
    currentCfg = { ...currentCfg, playbackRate: rate };
    showHud(`Tốc độ ${formatRate(rate)}`);
    let hookState = null;
    if (notifyHook) {
      hookState = await askPageHook('SET_SPEED', { playbackRate: rate });
    } else {
      window.postMessage(
        {
          channel: CHANNEL,
          type: 'SET_CONFIG',
          enabled: currentCfg.enabled,
          guardPause: currentCfg.guardPause,
          playbackRate: rate,
        },
        window.location.origin
      );
    }
    await safeStorageSet({ playbackRate: rate });
    return hookState || buildLocalMediaState();
  };

  const togglePiP = async () => {
    let pipError = false;
    try {
      if (document.pictureInPictureElement) {
        if (typeof document.exitPictureInPicture === 'function') {
          await document.exitPictureInPicture();
          showHud('Đã thoát cửa sổ nổi');
        }
        const hookState = await askPageHook('GET_MEDIA_STATE');
        return hookState ? { ...hookState, pipError: false } : buildLocalMediaState({ pipError: false });
      }
      const v = pickActiveVideo();
      if (!v) {
        showHud('Không thấy video');
        return buildLocalMediaState({ pipError: true });
      }
      if (typeof v.requestPictureInPicture !== 'function') {
        showHud('Không hỗ trợ PiP');
        return buildLocalMediaState({ pipError: true });
      }
      await v.requestPictureInPicture();
      showHud('Đã bật cửa sổ nổi');
    } catch {
      pipError = true;
      showHud('Bấm vào video để bật PiP');
    }
    const hookState = await askPageHook('GET_MEDIA_STATE');
    return hookState ? { ...hookState, pipError } : buildLocalMediaState({ pipError });
  };

  // --- Auto-Scroll (ISOLATED world, specific selectors + 150ms ArrowDown fallback) ---
  const NEXT_BTN_SELECTORS = [
    'button[data-e2e="arrow-right"]',
    'button[data-e2e="feed-navigation-next"]',
    'button[data-e2e="browse-next"]',
    '[data-e2e="arrow-right"]',
    'button[aria-label*="next video" i]',
    'button[aria-label*="video tiếp" i]',
  ];

  const isElementVisible = (el) => {
    if (!el || el.disabled) return false;
    try {
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return false;
      if (typeof window.getComputedStyle === 'function') {
        const cs = window.getComputedStyle(el);
        if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) === 0) {
          return false;
        }
      }
      return true;
    } catch {
      return false;
    }
  };

  const findNextVideoButton = () => {
    if (typeof document.querySelector !== 'function') return null;
    for (const sel of NEXT_BTN_SELECTORS) {
      try {
        if (typeof document.querySelectorAll === 'function') {
          for (const el of document.querySelectorAll(sel)) {
            if (isElementVisible(el)) return el;
          }
        } else {
          const single = document.querySelector(sel);
          if (single && isElementVisible(single)) return single;
        }
      } catch {
        // Ignore unsupported selector
      }
    }
    return null;
  };

  const findScrollableContainer = (video) => {
    let cur = video ? video.parentElement : null;
    while (cur && cur !== document.body && cur !== document.documentElement) {
      try {
        if (cur.scrollHeight > cur.clientHeight + 40 && typeof window.getComputedStyle === 'function') {
          const ov = window.getComputedStyle(cur).overflowY;
          if (ov === 'auto' || ov === 'scroll') return cur;
        }
      } catch {
        // Ignore
      }
      cur = cur.parentElement;
    }
    return null;
  };

  const triggerNextVideo = (video) => {
    const nextBtn = findNextVideoButton();
    if (nextBtn && typeof nextBtn.click === 'function') {
      nextBtn.click();
      showHud('Tự cuộn → Video tiếp');
      return 'button';
    }

    const prevVideo = pickActiveVideo();
    const prevSrc = prevVideo ? prevVideo.currentSrc || prevVideo.src || '' : '';
    const prevScrollY = typeof window.scrollY === 'number' ? window.scrollY : 0;
    const container = findScrollableContainer(video);
    const prevContainerTop = container ? container.scrollTop : 0;

    try {
      if (typeof KeyboardEvent === 'function') {
        const target =
          document.activeElement && document.activeElement !== document.body
            ? document.activeElement
            : document.body || document;
        const ev = new KeyboardEvent('keydown', {
          key: 'ArrowDown',
          code: 'ArrowDown',
          keyCode: 40,
          which: 40,
          bubbles: true,
          cancelable: true,
        });
        target.dispatchEvent?.(ev);
      }
    } catch {
      // Ignore synthetic key errors
    }

    // Wait 150ms after ArrowDown before falling back to scrollBy; skip if video or scroll already changed.
    if (typeof setTimeout === 'function') {
      setTimeout(() => {
        try {
          const curVideo = pickActiveVideo();
          const curSrc = curVideo ? curVideo.currentSrc || curVideo.src || '' : '';
          const curScrollY = typeof window.scrollY === 'number' ? window.scrollY : 0;
          const curContainerTop = container ? container.scrollTop : 0;
          if (
            curVideo !== prevVideo ||
            curSrc !== prevSrc ||
            curScrollY !== prevScrollY ||
            curContainerTop !== prevContainerTop
          ) {
            return;
          }
          const step = container ? container.clientHeight || 600 : window.innerHeight || 600;
          if (container && typeof container.scrollBy === 'function') {
            container.scrollBy({ top: step, behavior: 'smooth' });
          } else if (typeof window.scrollBy === 'function') {
            window.scrollBy({ top: step, behavior: 'smooth' });
          }
        } catch {
          // Ignore scroll errors
        }
      }, ARROW_FALLBACK_DELAY_MS);
    }

    showHud('Tự cuộn → Video tiếp');
    return 'arrow-fallback';
  };

  const getVideoScrollState = (v) => {
    if (!autoScrollState) return { scrolled: false };
    let st = autoScrollState.get(v);
    if (!st) {
      st = { scrolled: false };
      autoScrollState.set(v, st);
    }
    return st;
  };

  const handleAutoScrollEvent = (event) => {
    if (!currentCfg.autoScroll) return;
    const v = event.target;
    if (!isVideoEl(v)) return;

    // Fast-path O(1) checks before querying active video or triggering getBoundingClientRect().
    const st = getVideoScrollState(v);
    const dur = Number(v.duration);
    const ct = Number(v.currentTime);

    if (event.type === 'ended') {
      if (!Number.isFinite(dur) || dur <= 0.5) return;
    } else if (event.type === 'timeupdate') {
      if (v.paused) return;
      if (!Number.isFinite(dur) || dur <= 0.5 || !Number.isFinite(ct)) return;
      const resetThreshold = Math.min(0.8, dur * 0.4);
      if (ct < resetThreshold) {
        st.scrolled = false;
        return;
      }
      const rateForWindow = isValidRate(v.playbackRate) ? clampRate(v.playbackRate) : currentCfg.playbackRate;
      const leadWindow = Math.min(dur * 0.45, Math.max(0.35, 0.34 * rateForWindow));
      if (ct < dur - leadWindow) return;
    }

    if (isEditableFocused()) return;
    const active = pickActiveVideo();
    if (active && v !== active) return;

    const now = performance.now();
    if (st.scrolled || now - lastAutoScrollAt < AUTO_SCROLL_DEBOUNCE_MS) return;
    st.scrolled = true;
    lastAutoScrollAt = now;
    triggerNextVideo(v);
  };

  document.addEventListener('timeupdate', handleAutoScrollEvent, true);
  document.addEventListener('ended', handleAutoScrollEvent, true);

  // --- Keyboard shortcuts (ISOLATED world: [, ], r, c, p) ---
  window.addEventListener(
    'keydown',
    (e) => {
      if (!e || e.repeat || e.isComposing || e.keyCode === 229 || e.ctrlKey || e.altKey || e.metaKey) {
        return;
      }
      if (isEditableFocused()) return;
      const key = typeof e.key === 'string' ? e.key : '';
      const lower = key.toLowerCase();

      if (key === '[') {
        void setSpeedAndPersist(currentCfg.playbackRate - SPEED_STEP, false);
      } else if (key === ']') {
        void setSpeedAndPersist(currentCfg.playbackRate + SPEED_STEP, false);
      } else if (lower === 'r' && !e.shiftKey) {
        void setSpeedAndPersist(1.0, false);
      } else if (lower === 'c' && !e.shiftKey) {
        const nextClean = !currentCfg.cleanMode;
        currentCfg = { ...currentCfg, cleanMode: nextClean };
        applyCleanMode(nextClean);
        showHud(nextClean ? 'Xem gọn: Bật' : 'Xem gọn: Tắt');
        void safeStorageSet({ cleanMode: nextClean });
      } else if (lower === 'p' && !e.shiftKey) {
        void togglePiP();
      }
    },
    true
  );

  // --- MAIN <-> ISOLATED message listener (NO SYNC_CFG, rate-limited HOOK_READY) ---
  window.addEventListener('message', (event) => {
    if (
      event.source !== window ||
      event.origin !== window.location.origin ||
      !event.data ||
      event.data.channel !== CHANNEL
    ) {
      return;
    }
    const msg = event.data;
    if (msg.type === 'HOOK_READY') {
      const now = performance.now();
      if (hookReadyCount >= HOOK_READY_MAX || now - lastHookReadyAt < HOOK_READY_COOLDOWN_MS) {
        return;
      }
      hookReadyCount += 1;
      lastHookReadyAt = now;
      void syncFromStorage();
    } else if (msg.type === 'MEDIA_STATE' && typeof msg.reqId === 'string' && pending.has(msg.reqId)) {
      const done = pending.get(msg.reqId);
      pending.delete(msg.reqId);
      done(sanitizeMediaState(msg.state));
    }
  });

  // --- Extension runtime listener (popup -> bridge; NO SYNC_CFG) ---
  chrome.runtime?.onMessage?.addListener((message, sender, sendResponse) => {
    if (sender?.id && chrome.runtime?.id && sender.id !== chrome.runtime.id) return;
    if (!message || !message.type) return;
    if (message.type === 'GET_MEDIA_STATE' || message.type === 'UNMUTE_ACTIVE') {
      (async () => {
        const state = await askPageHook(message.type);
        sendResponse({ ok: Boolean(state), state });
      })();
      return true;
    }
    if (message.type === 'TOGGLE_PIP') {
      (async () => {
        const state = await togglePiP();
        sendResponse({ ok: Boolean(state), state });
      })();
      return true;
    }
    if (message.type === 'SET_SPEED') {
      if (!isValidRate(message.playbackRate)) {
        sendResponse({ ok: false, error: 'invalid_rate' });
        return;
      }
      (async () => {
        const state = await setSpeedAndPersist(message.playbackRate, true);
        sendResponse({ ok: Boolean(state), state });
      })();
      return true;
    }
  });

  chrome.storage?.onChanged?.addListener((changes, areaName) => {
    if (areaName !== 'local') return;
    if (
      changes.enabled ||
      changes.guardPause ||
      changes.autoScroll ||
      changes.cleanMode ||
      changes.playbackRate
    ) {
      void syncFromStorage();
    }
  });

  ensureCleanStyle();
  void syncFromStorage();
})();
