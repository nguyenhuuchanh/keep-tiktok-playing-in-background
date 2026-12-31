(() => {
  'use strict';

  const DEFAULT_CFG = { enabled: true, guardPause: true };
  const toggleEnabled = document.getElementById('toggle-enabled');
  const toggleGuard = document.getElementById('toggle-guard');
  const badgeEl = document.getElementById('status-badge');
  const mediaBox = document.getElementById('media-box');
  const mediaStatus = document.getElementById('media-status');
  const blockedCount = document.getElementById('blocked-count');
  const btnUnmute = document.getElementById('btn-unmute');

  let activeTabId = null;

  function renderConfig(cfg) {
    const isOn = Boolean(cfg.enabled);
    toggleEnabled.checked = isOn;
    toggleGuard.checked = Boolean(cfg.guardPause);
    toggleGuard.disabled = !isOn;
    badgeEl.textContent = isOn ? 'Đang bật' : 'Đang tắt';
    badgeEl.classList.toggle('badge-on', isOn);
    badgeEl.classList.toggle('badge-off', !isOn);
  }

  function showOutsideHint() {
    mediaBox.classList.remove('hidden');
    btnUnmute.classList.add('hidden');
    mediaStatus.textContent = 'Mở tiktok.com để dùng';
    blockedCount.textContent = 'Tiện ích chỉ chạy trên trang TikTok.';
  }

  function renderMediaState(state) {
    if (!state) {
      showOutsideHint();
      return;
    }
    mediaBox.classList.remove('hidden');
    if (!state.hasVideo) {
      mediaStatus.textContent = 'Không tìm thấy video trên tab này';
      btnUnmute.classList.add('hidden');
    } else if (state.muted) {
      mediaStatus.textContent = state.playing ? 'Đang phát (đang tắt tiếng)' : 'Tạm dừng (đang tắt tiếng)';
      btnUnmute.classList.remove('hidden');
    } else {
      mediaStatus.textContent = state.playing ? `Đang phát (${state.volume}%)` : `Đang tạm dừng (${state.volume}%)`;
      btnUnmute.classList.add('hidden');
    }
    if (state.autoplayBlocked) {
      blockedCount.textContent = 'Chrome chặn tự phát: hãy bấm vào trang TikTok 1 lần.';
    } else {
      blockedCount.textContent =
        state.blockedPauses > 0 ? `Đã chặn ${state.blockedPauses} lần tự ép Pause` : 'Chưa phát sinh tự ép Pause';
    }
  }

  function isTikTokUrl(url) {
    if (!url || typeof url !== 'string') return false;
    try {
      const u = new URL(url);
      return u.protocol === 'https:' && (u.hostname === 'tiktok.com' || u.hostname.endsWith('.tiktok.com'));
    } catch {
      return false;
    }
  }

  async function queryMedia(type) {
    if (!activeTabId) {
      showOutsideHint();
      return;
    }
    try {
      const res = await chrome.tabs.sendMessage(activeTabId, { type });
      if (res?.ok) renderMediaState(res.state);
      else showOutsideHint();
    } catch {
      showOutsideHint();
    }
  }

  toggleEnabled.addEventListener('change', async () => {
    const next = { enabled: toggleEnabled.checked, guardPause: toggleGuard.checked };
    renderConfig(next);
    await chrome.storage.local.set(next);
  });

  toggleGuard.addEventListener('change', async () => {
    await chrome.storage.local.set({ guardPause: toggleGuard.checked });
  });

  btnUnmute.addEventListener('click', async () => {
    await queryMedia('UNMUTE_ACTIVE');
  });

  (async () => {
    try {
      const cfg = await chrome.storage.local.get(DEFAULT_CFG);
      renderConfig(cfg);
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (tab?.id && (!tab.url || isTikTokUrl(tab.url))) {
        activeTabId = tab.id;
        await queryMedia('GET_MEDIA_STATE');
      } else {
        showOutsideHint();
      }
    } catch {
      showOutsideHint();
    }
  })();
})();
