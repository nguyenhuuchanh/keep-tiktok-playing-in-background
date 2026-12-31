(() => {
  'use strict';

  const CHANNEL = 'TIKTOK_BG_PLAY_V2';
  const CFG_KEY = '__ttbg_cfg';
  const DEFAULT_CFG = { enabled: true, guardPause: true };

  let reqCounter = 0;
  const pending = new Map();

  const postConfig = (cfg) => {
    const clean = {
      enabled: Boolean(cfg.enabled),
      guardPause: Boolean(cfg.guardPause),
    };
    try {
      sessionStorage.setItem(CFG_KEY, JSON.stringify(clean));
    } catch {
      // Ignore storage restrictions
    }
    window.postMessage(
      {
        channel: CHANNEL,
        type: 'SET_CONFIG',
        ...clean,
      },
      window.location.origin
    );
  };

  const syncFromStorage = async () => {
    if (!chrome?.storage?.local) return;
    try {
      const res = await chrome.storage.local.get(DEFAULT_CFG);
      postConfig(res);
    } catch {
      // Ignore context invalidation
    }
  };

  const askPageHook = (type, timeoutMs = 600) => {
    reqCounter += 1;
    const reqId = reqCounter;
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        pending.delete(reqId);
        resolve(null);
      }, timeoutMs);
      pending.set(reqId, (state) => {
        clearTimeout(timer);
        resolve(state);
      });
      window.postMessage({ channel: CHANNEL, type, reqId }, window.location.origin);
    });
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
      autoplayBlocked: Boolean(raw.autoplayBlocked),
    };
  };

  window.addEventListener('message', (event) => {
    if (
      event.source !== window ||
      event.origin !== window.location.origin ||
      !event.data ||
      event.data.channel !== CHANNEL
    ) {
      return;
    }
    if (event.data.type === 'HOOK_READY') {
      syncFromStorage();
    } else if (event.data.type === 'MEDIA_STATE' && pending.has(event.data.reqId)) {
      const done = pending.get(event.data.reqId);
      pending.delete(event.data.reqId);
      done(sanitizeMediaState(event.data.state));
    }
  });

  chrome.runtime?.onMessage?.addListener((message, _sender, sendResponse) => {
    if (!message || !message.type) return;
    if (message.type === 'GET_MEDIA_STATE' || message.type === 'UNMUTE_ACTIVE') {
      (async () => {
        const state = await askPageHook(message.type);
        sendResponse({ ok: Boolean(state), state });
      })();
      return true;
    }
  });

  chrome.storage?.onChanged?.addListener((changes, areaName) => {
    if (areaName !== 'local') return;
    if (changes.enabled || changes.guardPause) {
      syncFromStorage();
    }
  });

  syncFromStorage();
})();
