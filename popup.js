(() => {
  'use strict';

  const DEFAULT_CFG = {
    enabled: true,
    guardPause: true,
    autoScroll: false,
    cleanMode: false,
    playbackRate: 1.0,
  };

  const isValidRate = (val) => typeof val === 'number' && Number.isFinite(val);
  const clampRate = (val) => {
    if (!isValidRate(val)) return 1.0;
    const clamped = Math.min(2.0, Math.max(0.5, val));
    return Math.round(clamped * 100) / 100;
  };
  const formatRate = (rate) => `${Number(clampRate(rate).toFixed(2))}×`;

  const getById = (id) =>
    document && typeof document.getElementById === 'function' ? document.getElementById(id) : null;

  const btnPowerHero = getById('btn-power-hero');
  const heroTitle = getById('hero-title');
  const heroSub = getById('hero-sub');
  const toggleGuard = getById('toggle-guard');
  const toggleAutoScroll = getById('toggle-autoscroll');
  const toggleClean = getById('toggle-clean');
  const badgeEl = getById('status-badge');
  const mediaBox = getById('media-box');
  const mediaStatus = getById('media-status');
  const blockedCount = getById('blocked-count');
  const btnUnmute = getById('btn-unmute');
  const btnPip = getById('btn-pip');
  const speedReadout = getById('speed-readout');
  const tabControls = getById('tab-controls');
  const tabUtils = getById('tab-utils');
  const tabIndicator = getById('tab-indicator');
  const panelControls = getById('panel-controls');
  const panelUtils = getById('panel-utils');
  const speedChips =
    document && typeof document.querySelectorAll === 'function'
      ? Array.from(document.querySelectorAll('.speed-chip'))
      : [];

  let currentCfg = { ...DEFAULT_CFG };
  let activeTabId = null;

  const safeStorageSet = async (patch) => {
    if (!chrome?.storage?.local?.set) return;
    try {
      await chrome.storage.local.set(patch);
    } catch {
      // Ignore storage write errors
    }
  };

  function renderSpeed(rate) {
    const r = clampRate(rate);
    if (speedReadout) speedReadout.textContent = formatRate(r);
    for (const chip of speedChips) {
      const chipRate = Number(chip.getAttribute?.('data-rate'));
      const match = Math.abs(chipRate - r) < 0.01;
      chip.classList?.toggle('active', match);
      chip.setAttribute?.('aria-pressed', String(match));
    }
  }

  function renderConfig(cfg) {
    const isOn = Boolean(cfg.enabled);
    currentCfg = {
      enabled: isOn,
      guardPause: Boolean(cfg.guardPause),
      autoScroll: Boolean(cfg.autoScroll),
      cleanMode: Boolean(cfg.cleanMode),
      playbackRate: isValidRate(cfg.playbackRate) ? clampRate(cfg.playbackRate) : 1.0,
    };

    if (btnPowerHero) {
      btnPowerHero.classList?.toggle('is-on', isOn);
      btnPowerHero.classList?.toggle('is-off', !isOn);
      btnPowerHero.setAttribute?.('aria-pressed', String(isOn));
    }
    if (heroTitle) heroTitle.textContent = isOn ? 'Giữ video chạy nền' : 'Đã tạm tắt chạy nền';
    if (heroSub) {
      heroSub.textContent = isOn
        ? 'Chống ẩn tab & tự dừng khi đổi tab'
        : 'Bấm vòng tròn để bật bảo vệ lại';
    }
    if (toggleGuard) {
      toggleGuard.checked = currentCfg.guardPause;
      toggleGuard.disabled = !isOn;
    }
    if (toggleAutoScroll) toggleAutoScroll.checked = currentCfg.autoScroll;
    if (toggleClean) toggleClean.checked = currentCfg.cleanMode;
    if (badgeEl) {
      badgeEl.textContent = isOn ? 'Đang bật' : 'Đang tắt';
      badgeEl.classList?.toggle('badge-on', isOn);
      badgeEl.classList?.toggle('badge-off', !isOn);
    }
    renderSpeed(currentCfg.playbackRate);
  }

  function switchTab(tab) {
    const showUtils = tab === 'utils';
    if (tabControls) {
      tabControls.classList?.toggle('active', !showUtils);
      tabControls.setAttribute?.('aria-selected', String(!showUtils));
    }
    if (tabUtils) {
      tabUtils.classList?.toggle('active', showUtils);
      tabUtils.setAttribute?.('aria-selected', String(showUtils));
    }
    if (panelControls) panelControls.classList?.toggle('hidden', showUtils);
    if (panelUtils) panelUtils.classList?.toggle('hidden', !showUtils);
    if (tabIndicator && tabIndicator.style) {
      tabIndicator.style.transform = showUtils ? 'translateX(100%)' : 'translateX(0%)';
    }
  }

  function showOutsideHint() {
    if (mediaBox) mediaBox.classList?.remove('hidden');
    if (btnUnmute) btnUnmute.classList?.add('hidden');
    if (btnPip) {
      btnPip.disabled = true;
      btnPip.textContent = 'Cửa sổ nổi';
      btnPip.classList?.remove('is-active');
    }
    if (mediaStatus) mediaStatus.textContent = 'Mở tiktok.com để dùng';
    if (blockedCount) blockedCount.textContent = 'Tiện ích chỉ chạy trên trang TikTok.';
  }

  function renderMediaState(state) {
    if (!state) {
      showOutsideHint();
      return;
    }
    if (mediaBox) mediaBox.classList?.remove('hidden');
    if (!state.hasVideo) {
      if (mediaStatus) mediaStatus.textContent = 'Không tìm thấy video trên tab này';
      if (btnUnmute) btnUnmute.classList?.add('hidden');
      if (btnPip) {
        btnPip.disabled = true;
        btnPip.textContent = 'Cửa sổ nổi';
        btnPip.classList?.remove('is-active');
      }
    } else {
      if (state.muted) {
        if (mediaStatus) {
          mediaStatus.textContent = state.playing
            ? 'Đang phát (đang tắt tiếng)'
            : 'Tạm dừng (đang tắt tiếng)';
        }
        if (btnUnmute) btnUnmute.classList?.remove('hidden');
      } else {
        if (mediaStatus) {
          mediaStatus.textContent = state.playing
            ? `Đang phát (${state.volume}%)`
            : `Đang tạm dừng (${state.volume}%)`;
        }
        if (btnUnmute) btnUnmute.classList?.add('hidden');
      }
      if (btnPip) {
        btnPip.disabled = false;
        btnPip.textContent = state.inPip ? 'Thoát nổi' : 'Cửa sổ nổi';
        btnPip.classList?.toggle('is-active', Boolean(state.inPip));
      }
    }

    if (isValidRate(state.playbackRate)) {
      currentCfg.playbackRate = clampRate(state.playbackRate);
      renderSpeed(currentCfg.playbackRate);
    }
    if (typeof state.autoScroll === 'boolean' && toggleAutoScroll) {
      currentCfg.autoScroll = state.autoScroll;
      toggleAutoScroll.checked = state.autoScroll;
    }
    if (typeof state.cleanMode === 'boolean' && toggleClean) {
      currentCfg.cleanMode = state.cleanMode;
      toggleClean.checked = state.cleanMode;
    }

    if (blockedCount) {
      if (state.autoplayBlocked) {
        blockedCount.textContent = 'Chrome chặn tự phát: hãy bấm vào trang TikTok 1 lần.';
      } else if (state.pipError) {
        blockedCount.textContent = 'Hãy bấm vào video trước khi bật cửa sổ nổi (PiP).';
      } else {
        blockedCount.textContent =
          state.blockedPauses > 0
            ? `Đã chặn ${state.blockedPauses} lần tự ép Pause`
            : 'Chưa phát sinh tự ép Pause';
      }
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

  async function queryMedia(type, extra = {}) {
    if (!activeTabId) {
      showOutsideHint();
      return false;
    }
    try {
      const res = await chrome.tabs.sendMessage(activeTabId, { type, ...extra });
      if (res?.ok) {
        renderMediaState(res.state);
        return true;
      }
      showOutsideHint();
      return false;
    } catch {
      showOutsideHint();
      return false;
    }
  }

  async function setEnabled(nextEnabled) {
    const next = { ...currentCfg, enabled: Boolean(nextEnabled) };
    renderConfig(next);
    await safeStorageSet({ enabled: next.enabled });
  }

  if (btnPowerHero) {
    btnPowerHero.addEventListener('click', () => {
      void setEnabled(!currentCfg.enabled);
    });
  }

  if (toggleGuard) {
    toggleGuard.addEventListener('change', async () => {
      const val = Boolean(toggleGuard.checked);
      currentCfg.guardPause = val;
      await safeStorageSet({ guardPause: val });
    });
  }

  if (toggleAutoScroll) {
    toggleAutoScroll.addEventListener('change', async () => {
      const val = Boolean(toggleAutoScroll.checked);
      currentCfg.autoScroll = val;
      await safeStorageSet({ autoScroll: val });
    });
  }

  if (toggleClean) {
    toggleClean.addEventListener('change', async () => {
      const val = Boolean(toggleClean.checked);
      currentCfg.cleanMode = val;
      await safeStorageSet({ cleanMode: val });
    });
  }

  for (const chip of speedChips) {
    chip.addEventListener('click', async () => {
      const rawRate = Number(chip.getAttribute?.('data-rate'));
      if (!isValidRate(rawRate)) return;
      const rate = clampRate(rawRate);
      currentCfg.playbackRate = rate;
      renderSpeed(rate);
      if (activeTabId) {
        const ok = await queryMedia('SET_SPEED', { playbackRate: rate });
        if (!ok) await safeStorageSet({ playbackRate: rate });
      } else {
        await safeStorageSet({ playbackRate: rate });
      }
    });
  }

  if (btnUnmute) {
    btnUnmute.addEventListener('click', () => {
      void queryMedia('UNMUTE_ACTIVE');
    });
  }

  if (btnPip) {
    btnPip.addEventListener('click', () => {
      void queryMedia('TOGGLE_PIP');
    });
  }

  if (tabControls) {
    tabControls.addEventListener('click', () => switchTab('controls'));
  }
  if (tabUtils) {
    tabUtils.addEventListener('click', () => switchTab('utils'));
  }

  if (chrome?.storage?.onChanged?.addListener) {
    chrome.storage.onChanged.addListener((changes, areaName) => {
      if (areaName !== 'local') return;
      const patch = {};
      if (changes.enabled) {
        patch.enabled = changes.enabled.newValue === undefined ? DEFAULT_CFG.enabled : Boolean(changes.enabled.newValue);
      }
      if (changes.guardPause) {
        patch.guardPause = changes.guardPause.newValue === undefined ? DEFAULT_CFG.guardPause : Boolean(changes.guardPause.newValue);
      }
      if (changes.autoScroll) {
        patch.autoScroll = changes.autoScroll.newValue === undefined ? DEFAULT_CFG.autoScroll : Boolean(changes.autoScroll.newValue);
      }
      if (changes.cleanMode) {
        patch.cleanMode = changes.cleanMode.newValue === undefined ? DEFAULT_CFG.cleanMode : Boolean(changes.cleanMode.newValue);
      }
      if (changes.playbackRate) {
        patch.playbackRate = isValidRate(changes.playbackRate.newValue)
          ? clampRate(changes.playbackRate.newValue)
          : DEFAULT_CFG.playbackRate;
      }
      if (Object.keys(patch).length > 0) {
        renderConfig({ ...currentCfg, ...patch });
      }
    });
  }

  function enableTransitionsAfterPaint() {
    if (!document || !document.body || !document.body.classList) return;
    const markReady = () => document.body.classList.add('ready');
    if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(() => requestAnimationFrame(markReady));
    } else if (typeof setTimeout === 'function') {
      setTimeout(markReady, 32);
    } else {
      markReady();
    }
  }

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
    } finally {
      enableTransitionsAfterPaint();
    }
  })();
})();
