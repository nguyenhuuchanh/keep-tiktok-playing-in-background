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

  function renderMediaState(state) {
    if (!state) {
      mediaBox.classList.add('hidden');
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
    blockedCount.textContent =
      state.blockedPauses > 0 ? `Đã chặn ${state.blockedPauses} lần tự ép Pause` : 'Chưa phát sinh tự ép Pause';
  }

  async function queryMedia(type) {
    if (!activeTabId) return;
    try {
      const res = await chrome.tabs.sendMessage(activeTabId, { type });
      if (res?.ok) renderMediaState(res.state);
    } catch {
      mediaBox.classList.add('hidden');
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
      if (tab?.id) {
        activeTabId = tab.id;
        await queryMedia('GET_MEDIA_STATE');
      }
    } catch {
      mediaBox.classList.add('hidden');
    }
  })();
})();
