(() => {
  'use strict';
  if (window.__TIKTOK_BG_PLAY_INSTALLED__) return;
  window.__TIKTOK_BG_PLAY_INSTALLED__ = true;

  const CHANNEL = 'TIKTOK_BG_PLAY_V2';
  const CFG_KEY = '__ttbg_cfg';
  const PAUSE_GUARD_WINDOW_MS = 1800;
  const USER_GESTURE_WINDOW_MS = 350;

  let cfg = { enabled: true, guardPause: true };
  try {
    const raw = sessionStorage.getItem(CFG_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (typeof parsed?.enabled === 'boolean') cfg.enabled = parsed.enabled;
      if (typeof parsed?.guardPause === 'boolean') cfg.guardPause = parsed.guardPause;
    }
  } catch {
    // Keep defaults when sessionStorage is unavailable
  }

  let hiddenTransitionAt = -1e9;
  let lastUserGestureAt = -1e9;
  let blockedPauseCount = 0;
  let wasDisabledWhileHidden = false;

  const docProto = Document.prototype;
  const winProto = typeof Window !== 'undefined' ? Window.prototype : null;
  const origHiddenDesc = Object.getOwnPropertyDescriptor(docProto, 'hidden');
  const origVisDesc = Object.getOwnPropertyDescriptor(docProto, 'visibilityState');
  const origWebkitHiddenDesc = Object.getOwnPropertyDescriptor(docProto, 'webkitHidden');
  const origWebkitVisDesc = Object.getOwnPropertyDescriptor(docProto, 'webkitVisibilityState');
  const origHasFocus = typeof docProto.hasFocus === 'function' ? docProto.hasFocus : null;
  const origOnVisDesc = Object.getOwnPropertyDescriptor(docProto, 'onvisibilitychange');
  const origOnBlurDesc = winProto ? Object.getOwnPropertyDescriptor(winProto, 'onblur') : null;
  const origMediaPause =
    typeof HTMLMediaElement !== 'undefined' && typeof HTMLMediaElement.prototype.pause === 'function'
      ? HTMLMediaElement.prototype.pause
      : null;

  const getRealHidden = () => {
    try {
      if (origHiddenDesc?.get) return Boolean(origHiddenDesc.get.call(document));
    } catch {
      // Ignore
    }
    return false;
  };

  const defineProtoGetter = (proto, prop, enabledVal, origDesc, fallbackVal) => {
    if (!origDesc && (prop === 'webkitHidden' || prop === 'webkitVisibilityState')) return;
    try {
      Object.defineProperty(proto, prop, {
        configurable: true,
        get() {
          if (cfg.enabled) return enabledVal;
          if (origDesc?.get) return origDesc.get.call(this);
          return fallbackVal;
        },
      });
    } catch {
      // Ignore if environment marks property non-configurable
    }
  };

  defineProtoGetter(docProto, 'hidden', false, origHiddenDesc, false);
  defineProtoGetter(docProto, 'visibilityState', 'visible', origVisDesc, 'visible');
  defineProtoGetter(docProto, 'webkitHidden', false, origWebkitHiddenDesc, false);
  defineProtoGetter(docProto, 'webkitVisibilityState', 'visible', origWebkitVisDesc, 'visible');

  if (origHasFocus) {
    try {
      docProto.hasFocus = function () {
        if (cfg.enabled) return true;
        return origHasFocus.call(this);
      };
    } catch {
      // Ignore
    }
  }

  const wrapHandlerProp = (target, prop, origDesc) => {
    if (!target || !origDesc?.set) return;
    const handlers = new WeakMap();
    try {
      Object.defineProperty(target, prop, {
        configurable: true,
        get() {
          return handlers.get(this) || null;
        },
        set(fn) {
          const stored = typeof fn === 'function' ? fn : null;
          if (stored) handlers.set(this, stored);
          else handlers.delete(this);
          const wrapped = stored
            ? function (event) {
                if (cfg.enabled) return undefined;
                return stored.call(this, event);
              }
            : null;
          origDesc.set.call(this, wrapped);
        },
      });
    } catch {
      // Ignore if non-configurable
    }
  };

  wrapHandlerProp(docProto, 'onvisibilitychange', origOnVisDesc);
  if (origOnBlurDesc) {
    wrapHandlerProp(winProto, 'onblur', origOnBlurDesc);
  }

  const noteUserGesture = () => {
    lastUserGestureAt = performance.now();
  };
  window.addEventListener('pointerdown', noteUserGesture, { capture: true, passive: true });
  window.addEventListener('keydown', noteUserGesture, { capture: true, passive: true });
  window.addEventListener('wheel', noteUserGesture, { capture: true, passive: true });

  const blockVisibility = (event) => {
    const realHidden = getRealHidden();
    if (realHidden || event.type === 'pagehide' || event.type === 'freeze') {
      hiddenTransitionAt = performance.now();
      if (!cfg.enabled) wasDisabledWhileHidden = true;
    }
    if (!cfg.enabled) return;
    // Allow one return-to-visible event through if the hook was re-enabled while the tab was hidden.
    if (!realHidden && event.type !== 'pagehide' && event.type !== 'freeze' && wasDisabledWhileHidden) {
      wasDisabledWhileHidden = false;
      return;
    }
    event.stopImmediatePropagation();
    event.stopPropagation();
  };

  const isEditableFocused = () => {
    const active = document.activeElement;
    if (!active || active.nodeType !== 1) return false;
    const tag = active.tagName;
    return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || Boolean(active.isContentEditable);
  };

  const blockWindowBlur = (event) => {
    if (event.target !== window) return;
    if (isEditableFocused()) return;
    if (getRealHidden()) {
      hiddenTransitionAt = performance.now();
    }
    if (!cfg.enabled) return;
    event.stopImmediatePropagation();
    event.stopPropagation();
  };

  window.addEventListener('visibilitychange', blockVisibility, true);
  window.addEventListener('webkitvisibilitychange', blockVisibility, true);
  window.addEventListener('pagehide', blockVisibility, true);
  window.addEventListener('freeze', blockVisibility, true);
  document.addEventListener('visibilitychange', blockVisibility, true);
  document.addEventListener('webkitvisibilitychange', blockVisibility, true);
  document.addEventListener('freeze', blockVisibility, true);
  window.addEventListener('blur', blockWindowBlur, true);

  // Smart auto-pause guard: blocks programmatic pause within 1800ms of tab hide/blur,
  // while still honoring Dynamic Island SMTC Pause after 1800ms or user clicks on page.
  if (origMediaPause) {
    HTMLMediaElement.prototype.pause = function () {
      if (cfg.enabled && cfg.guardPause) {
        const now = performance.now();
        const inTransition = now - hiddenTransitionAt <= PAUSE_GUARD_WINDOW_MS;
        const recentGesture = now - lastUserGestureAt <= USER_GESTURE_WINDOW_MS;
        const isPlayableAudible =
          !this.muted && this.volume > 0 && !this.ended && this.readyState >= 2;
        if (inTransition && !recentGesture && isPlayableAudible) {
          blockedPauseCount += 1;
          return undefined;
        }
      }
      return origMediaPause.call(this);
    };
  }

  const pickActiveVideo = () => {
    const videos = Array.from(document.querySelectorAll('video'));
    if (videos.length === 0) return null;
    const playing = videos.find((v) => !v.paused && !v.ended);
    if (playing) return playing;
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

  const getMediaState = () => {
    const v = pickActiveVideo();
    if (!v) {
      return { hasVideo: false, playing: false, muted: false, volume: 0, blockedPauses: blockedPauseCount };
    }
    return {
      hasVideo: true,
      playing: !v.paused && !v.ended,
      muted: Boolean(v.muted || v.volume === 0),
      volume: Math.round((v.volume || 0) * 100),
      blockedPauses: blockedPauseCount,
    };
  };

  const unmuteActiveVideo = async () => {
    const v = pickActiveVideo();
    if (v) {
      try {
        v.muted = false;
        if (v.volume === 0) v.volume = 0.8;
        if (v.paused) await v.play();
      } catch {
        // Autoplay restriction may require page interaction
      }
    }
    return getMediaState();
  };

  const post = (payload) => {
    window.postMessage({ channel: CHANNEL, ...payload }, window.location.origin);
  };

  window.addEventListener('message', async (event) => {
    if (
      event.source !== window ||
      event.origin !== window.location.origin ||
      !event.data ||
      event.data.channel !== CHANNEL
    ) {
      return;
    }

    if (event.data.type === 'SET_CONFIG') {
      if (typeof event.data.enabled === 'boolean') cfg.enabled = event.data.enabled;
      if (typeof event.data.guardPause === 'boolean') cfg.guardPause = event.data.guardPause;
    } else if (event.data.type === 'GET_MEDIA_STATE') {
      post({ type: 'MEDIA_STATE', reqId: event.data.reqId, state: getMediaState() });
    } else if (event.data.type === 'UNMUTE_ACTIVE') {
      const state = await unmuteActiveVideo();
      post({ type: 'MEDIA_STATE', reqId: event.data.reqId, state });
    }
  });

  post({ type: 'HOOK_READY' });
})();
