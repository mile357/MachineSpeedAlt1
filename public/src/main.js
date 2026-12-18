/**
 * Machine Speed — Application Bootstrap & Loop (main.js)
 * Connects the pure simulation engine (`engine/sim.js`) to the zero-dependency UI.
 * Handles RAF loop, keyboard shortcuts, audio chimes, local leaderboard persistence,
 * Screen Wake Lock, theme/reduce-motion persistence, and 3-min idle attract reset.
 */

import { createGame, step, dispatch, getPreview, getRunSummary } from './engine/sim.js';
import { LocalLeaderboardStore } from './services/leaderboard.js';
import { AudioEngine } from './services/audio.js';
import { createTopStrip, formatMoney } from './ui/topStrip.js';
import { createFloorplan } from './ui/floorplan.js';
import { createOverlays } from './ui/overlays.js';
import { resolveActiveCue } from './ui/onboarding.js';

const THEME_KEY = 'machine_speed_theme_v1';
const MOTION_KEY = 'machine_speed_reduce_motion_v1';
const IDLE_RESET_MS = 3 * 60 * 1000;

const EVENT_TO_AUDIO = {
  CAPEX_PURCHASED: 'buy',
  OPEX_TOGGLED: 'toggle',
  STAFF_HIRED: 'buy',
  STAFF_DISPATCHED: 'dispatch',
  INCIDENT_TRIGGERED: 'alert',
  BLUE_OPTION_USED: 'blue_option',
  HAZARD_CLEARED: 'cleared',
  QUARTERLY_REVIEW_STARTED: 'quarter',
  VICTORY: 'victory',
  DEFEAT: 'defeat'
};

async function loadDataPacks() {
  const names = ['fiscalCalendar', 'upgrades', 'incidents', 'initiatives'];
  const entries = await Promise.all(
    names.map(async (name) => {
      const res = await fetch(`./src/data/${name}.json`);
      if (!res.ok) throw new Error(`Failed to load ${name}.json (${res.status})`);
      return [name, await res.json()];
    })
  );
  return Object.fromEntries(entries);
}

function safeStorageGet(key) {
  try { return window.localStorage.getItem(key); } catch { return null; }
}

function safeStorageSet(key, val) {
  try { window.localStorage.setItem(key, val); } catch { /* ignore */ }
}

function nextSeed() {
  return Math.floor(Date.now() % 100000000) ^ Math.floor(Math.random() * 0x7fffffff);
}

async function boot() {
  const data = await loadDataPacks();
  const leaderboard = new LocalLeaderboardStore();
  const audio = new AudioEngine();

  let leaderboardEntries = await leaderboard.listTop(10);
  let state = createGame(data, { seed: 20260401 });

  // UI-only ephemeral interaction state
  const ui = {
    selectedStaffId: null,
    armedCapexId: null,
    armedHireRoom: null,
    menuOpen: false,
    showScoresModal: false,
    darkTheme: safeStorageGet(THEME_KEY) === 'dark',
    reduceMotion: safeStorageGet(MOTION_KEY) === 'true'
      || (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches)
  };

  let memoTimer = null;
  let lastFrameMs = performance.now();
  let lastActivityMs = performance.now();
  let submittedRunId = null;

  const stripEl = document.getElementById('top-strip');
  const menuEl = document.getElementById('menu-popover');
  const floorplanEl = document.getElementById('floorplan');
  const transitSvgEl = document.getElementById('transit-layer');
  const overlayEl = document.getElementById('overlay-layer');
  const tacticalEl = document.getElementById('tactical-banner');
  const memoToastEl = document.getElementById('board-memo-toast');

  function applyPreferences() {
    document.documentElement.setAttribute('data-theme', ui.darkTheme ? 'dark' : 'light');
    document.documentElement.setAttribute('data-reduce-motion', String(ui.reduceMotion));
  }
  applyPreferences();

  function clearArmed() {
    ui.selectedStaffId = null;
    ui.armedCapexId = null;
    ui.armedHireRoom = null;
  }

  function showToast(text) {
    if (!text) return;
    memoToastEl.textContent = text;
    memoToastEl.classList.remove('hidden');
    if (memoTimer) clearTimeout(memoTimer);
    memoTimer = setTimeout(() => {
      memoToastEl.classList.add('hidden');
    }, 4600);
  }

  function handleEvents(events) {
    if (!events || events.length === 0) return;
    for (const ev of events) {
      const sound = EVENT_TO_AUDIO[ev.type];
      if (sound) audio.playChime(sound);

      if (ev.type === 'BOARD_MEMO' && ev.text) {
        showToast(`Board Memo: ${ev.text}`);
      }
      if (ev.type === 'HAZARD_EXPIRED' && ev.cascadeLabel) {
        showToast(`Cascade: ${ev.cascadeLabel}`);
      }
      if (ev.type === 'INCIDENT_TRIGGERED') {
        clearArmed();
      }
      if ((ev.type === 'VICTORY' || ev.type === 'DEFEAT') && state.summary) {
        submitCompletedRun();
      }
    }
  }

  async function submitCompletedRun() {
    const summary = state.summary || getRunSummary(state);
    if (!summary || summary.id === submittedRunId) return;
    submittedRunId = summary.id;
    try {
      const res = await leaderboard.submitRun(summary);
      leaderboardEntries = res.entries;
      renderAll();
    } catch { /* ignore storage errors */ }
  }

  function sendAction(action) {
    lastActivityMs = performance.now();
    const res = dispatch(state, action);
    state = res.state;
    handleEvents(res.events);
    renderAll();
    return res;
  }

  const topStrip = createTopStrip({
    stripEl,
    menuEl,
    fiscalCalendar: data.fiscalCalendar,
    callbacks: {
      onSetSpeed(speed) {
        lastActivityMs = performance.now();
        if (state.phase === 'title') {
          sendAction({ type: 'START_GAME' });
          if (speed !== 1) sendAction({ type: 'SET_SPEED', speed });
          return;
        }
        if (state.phase === 'tactical_pause' && speed > 0) {
          sendAction({ type: 'DEPLOY_AND_RESUME', speed });
          return;
        }
        sendAction({ type: 'SET_SPEED', speed });
      },
      onToggleMenu() {
        ui.menuOpen = !ui.menuOpen;
        renderMenu();
      },
      onToggleTheme() {
        ui.darkTheme = !ui.darkTheme;
        safeStorageSet(THEME_KEY, ui.darkTheme ? 'dark' : 'light');
        applyPreferences();
        audio.playChime('select');
        renderAll();
      },
      onToggleAudio() {
        audio.setMuted(!audio.isMuted());
        if (!audio.isMuted()) audio.playChime('select');
        renderMenu();
      },
      onToggleAutoResume() {
        sendAction({ type: 'SET_SETTING', key: 'autoResumeIncidents', value: !state.settings.autoResumeIncidents });
        audio.playChime('select');
        renderMenu();
      },
      onToggleReduceMotion() {
        ui.reduceMotion = !ui.reduceMotion;
        safeStorageSet(MOTION_KEY, String(ui.reduceMotion));
        applyPreferences();
        audio.playChime('select');
        renderAll();
      },
      async onOpenScores() {
        ui.menuOpen = false;
        leaderboardEntries = await leaderboard.listTop(10);
        ui.showScoresModal = true;
        renderAll();
      },
      onRestart() {
        ui.menuOpen = false;
        ui.showScoresModal = false;
        clearArmed();
        submittedRunId = null;
        sendAction({ type: 'RESTART', seed: nextSeed() });
      }
    }
  });

  const floorplan = createFloorplan({
    containerEl: floorplanEl,
    transitSvgEl,
    data,
    callbacks: {
      onSelectStaff(staffId, opts = {}) {
        lastActivityMs = performance.now();
        ui.armedCapexId = null;
        ui.armedHireRoom = null;
        if (!opts.fromDrag && ui.selectedStaffId === staffId) {
          ui.selectedStaffId = null;
        } else {
          ui.selectedStaffId = staffId;
          audio.playChime('select');
        }
        renderAll();
      },
      onRoomClick(roomId) {
        lastActivityMs = performance.now();
        if (ui.selectedStaffId) {
          const staffId = ui.selectedStaffId;
          ui.selectedStaffId = null;
          sendAction({ type: 'MOVE_STAFF', staffId, targetRoom: roomId });
          return;
        }
        // Tapping empty room cancels any armed 2-tap confirm
        if (ui.armedCapexId || ui.armedHireRoom) {
          clearArmed();
          renderAll();
        }
      },
      onDropStaff(staffId, roomId) {
        lastActivityMs = performance.now();
        ui.selectedStaffId = null;
        sendAction({ type: 'MOVE_STAFF', staffId, targetRoom: roomId });
      },
      onHazardClick(roomId) {
        lastActivityMs = performance.now();
        ui.armedCapexId = null;
        ui.armedHireRoom = null;
        // Auto-select the best available specialist (matching role first, lowest burnout)
        const candidates = state.staff.filter((s) => s.room !== roomId || s.targetRoom);
        const matching = candidates.filter((s) => s.role === roomId).sort((a, b) => a.burnout - b.burnout);
        const generalists = candidates.filter((s) => s.role === 'generalist').sort((a, b) => a.burnout - b.burnout);
        const pick = matching[0] || generalists[0] || candidates[0];
        if (pick) {
          ui.selectedStaffId = pick.id;
          audio.playChime('select');
          renderAll();
        }
      },
      onCapexClick(upgradeId) {
        lastActivityMs = performance.now();
        ui.selectedStaffId = null;
        ui.armedHireRoom = null;
        if (ui.armedCapexId === upgradeId) {
          ui.armedCapexId = null;
          sendAction({ type: 'BUY_CAPEX', upgradeId });
        } else {
          ui.armedCapexId = upgradeId;
          audio.playChime('select');
          renderAll();
        }
      },
      onHireClick(role, deptId) {
        lastActivityMs = performance.now();
        ui.selectedStaffId = null;
        ui.armedCapexId = null;
        if (ui.armedHireRoom === deptId) {
          ui.armedHireRoom = null;
          sendAction({ type: 'HIRE_STAFF', role, departmentId: deptId });
        } else {
          ui.armedHireRoom = deptId;
          audio.playChime('select');
          renderAll();
        }
      },
      onToggleOpex(deptId) {
        lastActivityMs = performance.now();
        clearArmed();
        sendAction({ type: 'TOGGLE_OPEX', departmentId: deptId });
      }
    }
  });

  const overlays = createOverlays({
    overlayEl,
    tacticalEl,
    callbacks: {
      onStartGame() {
        audio.playChime('select');
        requestWakeLock();
        sendAction({ type: 'START_GAME' });
      },
      onChooseIncidentOption(optionId) {
        sendAction({ type: 'CHOOSE_INCIDENT_OPTION', optionId });
      },
      onDeployAndResume() {
        sendAction({ type: 'DEPLOY_AND_RESUME', speed: 1 });
      },
      onChooseInitiative(initiativeId) {
        sendAction({ type: 'CHOOSE_INITIATIVE', initiativeId });
      },
      async onOpenScores() {
        leaderboardEntries = await leaderboard.listTop(10);
        ui.showScoresModal = true;
        renderAll();
      },
      onCloseScores() {
        ui.showScoresModal = false;
        renderAll();
      },
      onRestart() {
        ui.showScoresModal = false;
        clearArmed();
        submittedRunId = null;
        sendAction({ type: 'RESTART', seed: nextSeed() });
      }
    }
  });

  function renderMenu() {
    topStrip.renderMenu({
      open: ui.menuOpen,
      darkTheme: ui.darkTheme,
      muted: audio.isMuted(),
      autoResume: Boolean(state.settings?.autoResumeIncidents),
      reduceMotion: ui.reduceMotion
    });
  }

  function buildPreviewInfo() {
    if (ui.armedCapexId) {
      const p = getPreview(state, { type: 'BUY_CAPEX', upgradeId: ui.armedCapexId });
      return {
        valid: p.valid,
        label: p.valid
          ? `CapEx Preview: ${formatMoney(p.cashDelta, { signed: true })} Cash · ${formatMoney(p.monthlyBurnDelta, { signed: true })}/mo`
          : (p.reason || 'Insufficient cash')
      };
    }
    if (ui.armedHireRoom) {
      const p = getPreview(state, { type: 'HIRE_STAFF', role: ui.armedHireRoom, departmentId: ui.armedHireRoom });
      return {
        valid: p.valid,
        label: p.valid
          ? `Hire Preview: ${formatMoney(p.cashDelta, { signed: true })} Cash · ${formatMoney(p.monthlyBurnDelta, { signed: true })}/mo`
          : (p.reason || 'Insufficient cash')
      };
    }
    if (ui.selectedStaffId) {
      const st = state.staff.find((s) => s.id === ui.selectedStaffId);
      return {
        valid: true,
        label: st ? `Moving ${st.name} · tap room` : ''
      };
    }
    return null;
  }

  function renderAll() {
    const selectedPreview = ui.selectedStaffId
      ? getPreview(state, { type: 'SELECT_STAFF', staffId: ui.selectedStaffId })
      : null;
    const activeCue = resolveActiveCue(state);

    topStrip.update(state, buildPreviewInfo());
    renderMenu();
    floorplan.update(state, {
      selectedStaffId: ui.selectedStaffId,
      selectedPreview,
      armedCapexId: ui.armedCapexId,
      armedHireRoom: ui.armedHireRoom,
      activeCue,
      darkTheme: ui.darkTheme,
      reduceMotion: ui.reduceMotion
    });
    overlays.render({
      state,
      showScoresModal: ui.showScoresModal,
      leaderboardEntries,
      personalBest: leaderboardEntries[0] || null
    });
  }

  // Global tap outside cancels menu / armed confirmations
  document.addEventListener('click', (e) => {
    lastActivityMs = performance.now();
    if (ui.menuOpen && !e.target.closest('#menu-popover') && !e.target.closest('.menu-btn')) {
      ui.menuOpen = false;
      renderMenu();
    }
    if ((ui.armedCapexId || ui.armedHireRoom) && !e.target.closest('.capex-btn') && !e.target.closest('.hire-chip')) {
      ui.armedCapexId = null;
      ui.armedHireRoom = null;
      renderAll();
    }
  });

  // Keyboard shortcuts (Space = Pause/Resume, 1/2 = Speed, Esc = Cancel/Close)
  document.addEventListener('keydown', (e) => {
    lastActivityMs = performance.now();
    if (e.key === 'Escape') {
      ui.menuOpen = false;
      ui.showScoresModal = false;
      clearArmed();
      renderAll();
      return;
    }
    if (e.code === 'Space' && !e.target.closest('button')) {
      e.preventDefault();
      if (state.phase === 'running') {
        sendAction({ type: 'SET_SPEED', speed: state.speed === 0 ? 1 : 0 });
      } else if (state.phase === 'tactical_pause') {
        sendAction({ type: 'DEPLOY_AND_RESUME', speed: 1 });
      }
      return;
    }
    if (e.key === '1' && state.phase === 'running') sendAction({ type: 'SET_SPEED', speed: 1 });
    if (e.key === '2' && state.phase === 'running') sendAction({ type: 'SET_SPEED', speed: 2 });
  });

  // Graceful Screen Wake Lock API for standing conference iPads
  async function requestWakeLock() {
    try {
      if ('wakeLock' in navigator && typeof navigator.wakeLock.request === 'function') {
        await navigator.wakeLock.request('screen');
      }
    } catch { /* silent fallback */ }
  }

  // Main fixed-timestep simulation loop
  function frame(nowMs) {
    const dt = Math.min(0.25, Math.max(0, (nowMs - lastFrameMs) / 1000));
    lastFrameMs = nowMs;

    if (state.phase === 'running' && state.speed > 0) {
      const res = step(state, dt);
      state = res.state;
      handleEvents(res.events);
      renderAll();
    } else if ((state.phase === 'title' || state.phase === 'victory' || state.phase === 'defeat') && !ui.showScoresModal) {
      // Kiosk 3-minute idle attract reset ONLY on Title or finished Report Card
      if (state.phase !== 'title' && nowMs - lastActivityMs > IDLE_RESET_MS) {
        lastActivityMs = nowMs;
        clearArmed();
        submittedRunId = null;
        state = createGame(data, { seed: nextSeed() });
        renderAll();
      }
    }

    requestAnimationFrame(frame);
  }

  // Re-render on resize so transit SVG coordinates stay crisp
  window.addEventListener('resize', () => renderAll());

  // Expose tiny read-only test handle (no mutation cheats) for automated smoke checks
  window.__MACHINE_SPEED__ = {
    getState: () => state
  };

  renderAll();
  requestAnimationFrame(frame);
}

boot().catch((err) => {
  const overlay = document.getElementById('overlay-layer');
  if (overlay) {
    overlay.classList.remove('hidden');
    overlay.textContent = `Failed to initialize Machine Speed: ${err.message}`;
  }
});
