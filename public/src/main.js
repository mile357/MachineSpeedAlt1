/**
 * Machine Speed — Unified Connected 7-Room Fauxel-Art Building Bootstrap (main.js)
 */

import { createGame, step, dispatch, getPreview, getRunSummary } from './engine/sim.js';
import { LocalLeaderboardStore } from './services/leaderboard.js';
import { AudioEngine } from './services/audio.js';
import { createQuarterlyReport, formatMoney } from './ui/topStrip.js';
import { createOfficeFloorplan } from './ui/floorplan.js';
import { createOverlays } from './ui/overlays.js';
import { resolveActiveCue } from './ui/onboarding.js';

const THEME_KEY = 'machine_speed_theme_v1';
const MOTION_KEY = 'machine_speed_reduce_motion_v1';
const IDLE_RESET_MS = 3 * 60 * 1000;

const EVENT_TO_AUDIO = {
  TECH_QUEUED: 'buy',
  TECH_COMPLETED: 'cleared',
  CANDIDATE_HIRED: 'buy',
  AGENT_DEPLOYED: 'toggle',
  AGENT_DECOMMISSIONED: 'toggle',
  AGENT_DRIFTED: 'quarter',
  OPEX_TOGGLED: 'toggle',
  STAFF_DISPATCHED: 'dispatch',
  INCIDENT_TRIGGERED: 'alert',
  BLUE_OPTION_USED: 'blue_option',
  HAZARD_CLEARED: 'cleared',
  QUARTERLY_REVIEW_STARTED: 'quarter',
  VICTORY: 'victory',
  DEFEAT: 'defeat'
};

async function loadDataPacks() {
  const names = ['fiscalCalendar', 'upgrades', 'incidents', 'initiatives', 'agents', 'candidates'];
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

  const ui = {
    selectedStaffId: null,
    activeModal: 'none',       // 'none' | 'hr' | 'ai_lab' | 'tech_tree'
    techTreeRoom: null,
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

  const sidebarEl = document.getElementById('quarterly-sidebar');
  const menuEl = document.getElementById('menu-popover');
  const buildingSvgEl = document.getElementById('building-svg');
  const officeTipEl = document.getElementById('office-tip');
  const inspectBarEl = document.getElementById('unit-inspect-bar');
  const overlayEl = document.getElementById('overlay-layer');
  const tacticalEl = document.getElementById('tactical-banner');
  const memoToastEl = document.getElementById('board-memo-toast');

  function applyPreferences() {
    document.documentElement.setAttribute('data-theme', ui.darkTheme ? 'dark' : 'light');
    document.documentElement.setAttribute('data-reduce-motion', String(ui.reduceMotion));
  }
  applyPreferences();

  function closeModals() {
    ui.activeModal = 'none';
    ui.techTreeRoom = null;
    ui.showScoresModal = false;
  }

  function showToast(text) {
    if (!text) return;
    memoToastEl.textContent = text;
    memoToastEl.classList.remove('hidden');
    if (memoTimer) clearTimeout(memoTimer);
    memoTimer = setTimeout(() => memoToastEl.classList.add('hidden'), 4200);
  }

  function handleEvents(events) {
    if (!events || events.length === 0) return;
    for (const ev of events) {
      const sound = EVENT_TO_AUDIO[ev.type];
      if (sound) audio.playChime(sound);

      if (ev.type === 'BOARD_MEMO' && ev.text) showToast(ev.text);
      else if (ev.type === 'HAZARD_EXPIRED' && ev.cascadeLabel) showToast(`Cascade: ${ev.cascadeLabel}`);
      else if (ev.type === 'TECH_COMPLETED') showToast(`✓ ${ev.shortName || ev.name || 'Tech'} is now live!`);
      else if (ev.type === 'TECH_PAUSED' && ev.reason === 'needs_human') showToast(`⚠ ${ev.shortName || 'Tech'} paused — send a Human to resume!`);
      else if (ev.type === 'AGENT_DRIFTED' && ev.message) showToast(ev.message);

      if (ev.type === 'INCIDENT_TRIGGERED' || ev.type === 'QUARTERLY_REVIEW_STARTED') {
        ui.selectedStaffId = null;
        closeModals();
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
    } catch { /* ignore */ }
  }

  function sendAction(action) {
    lastActivityMs = performance.now();
    const res = dispatch(state, action);
    state = res.state;
    handleEvents(res.events);
    renderAll();
    return res;
  }

  const report = createQuarterlyReport({
    sidebarEl,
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
        closeModals();
        ui.selectedStaffId = null;
        submittedRunId = null;
        sendAction({ type: 'RESTART', seed: nextSeed() });
      }
    }
  });

  const floorplan = createOfficeFloorplan({
    svgEl: buildingSvgEl,
    data,
    callbacks: {
      onSupportRoomClick(roomId) {
        lastActivityMs = performance.now();
        ui.selectedStaffId = null;
        if (roomId === 'hr') {
          ui.activeModal = 'hr';
          audio.playChime('select');
          renderAll();
        } else if (roomId === 'ai_lab') {
          ui.activeModal = 'ai_lab';
          audio.playChime('select');
          renderAll();
        } else if (roomId === 'conference') {
          showToast(state.phase === 'quarterly_review'
            ? 'Board Review in progress!'
            : `Conference Room · Next Board Vote end of Q${Math.min(3, state.quarter)}`);
        }
      },
      onOpenTechTree(deptId) {
        lastActivityMs = performance.now();
        ui.selectedStaffId = null;
        ui.activeModal = 'tech_tree';
        ui.techTreeRoom = deptId;
        audio.playChime('select');
        renderAll();
      },
      onSelectStaff(staffId) {
        lastActivityMs = performance.now();
        if (ui.selectedStaffId === staffId) {
          ui.selectedStaffId = null;
        } else {
          ui.selectedStaffId = staffId;
          audio.playChime('select');
        }
        renderAll();
      },
      onRoomClick(deptId) {
        lastActivityMs = performance.now();
        if (ui.selectedStaffId) {
          const staffId = ui.selectedStaffId;
          ui.selectedStaffId = null;
          sendAction({ type: 'MOVE_STAFF', staffId, targetRoom: deptId });
        }
      },
      onHazardClick(deptId) {
        lastActivityMs = performance.now();
        const others = state.staff.filter((u) => u.room !== deptId || u.targetRoom);
        const pick = others.sort((a, b) => {
          const sa = a.kind === 'agent' ? a.skill : (a.skills?.[deptId] ?? 0.8);
          const sb = b.kind === 'agent' ? b.skill : (b.skills?.[deptId] ?? 0.8);
          return sb - sa;
        })[0];
        if (pick) {
          ui.selectedStaffId = pick.id;
          audio.playChime('select');
          renderAll();
        }
      },
      onToggleOpex(deptId) {
        sendAction({ type: 'TOGGLE_OPEX', departmentId: deptId });
      }
    }
  });

  const overlays = createOverlays({
    overlayEl,
    tacticalEl,
    data,
    callbacks: {
      onStartGame() {
        audio.playChime('select');
        requestWakeLock();
        sendAction({ type: 'START_GAME' });
      },
      onCloseModal() {
        closeModals();
        renderAll();
      },
      onHireCandidate(candidateId, targetRoom) {
        const res = sendAction({ type: 'HIRE_CANDIDATE', candidateId, targetRoom });
        if (!res.events.some((e) => e.type === 'ACTION_REJECTED')) {
          closeModals();
          renderAll();
        }
      },
      onRefreshCandidates() {
        sendAction({ type: 'REFRESH_CANDIDATES' });
      },
      onDeployAgent(modelId, targetRoom) {
        const res = sendAction({ type: 'DEPLOY_AGENT', modelId, targetRoom });
        if (!res.events.some((e) => e.type === 'ACTION_REJECTED')) {
          closeModals();
          renderAll();
        }
      },
      onDecommissionAgent(agentId) {
        sendAction({ type: 'DECOMMISSION_AGENT', agentId });
      },
      onBuyTech(nodeId) {
        sendAction({ type: 'BUY_TECH', nodeId });
      },
      onToggleOpex(deptId) {
        sendAction({ type: 'TOGGLE_OPEX', departmentId: deptId });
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
        closeModals();
        ui.selectedStaffId = null;
        submittedRunId = null;
        sendAction({ type: 'RESTART', seed: nextSeed() });
      }
    }
  });

  function renderInspectBar() {
    if (!ui.selectedStaffId) {
      inspectBarEl.classList.add('hidden');
      officeTipEl.classList.remove('hidden');
      return;
    }
    const u = state.staff.find((s) => s.id === ui.selectedStaffId);
    if (!u) {
      ui.selectedStaffId = null;
      inspectBarEl.classList.add('hidden');
      officeTipEl.classList.remove('hidden');
      return;
    }
    officeTipEl.classList.add('hidden');
    inspectBarEl.classList.remove('hidden');
    inspectBarEl.textContent = '';

    const meta = document.createElement('span');
    meta.className = 'inspect-meta tabular';
    if (u.kind === 'agent') {
      const drift = u.lastDriftDelta ? ` (drift ${u.lastDriftDelta > 0 ? '+' : ''}${u.lastDriftDelta.toFixed(2)})` : '';
      meta.textContent = `🤖 ${u.name} · ${u.skill.toFixed(2)}×${drift} · +${u.aiRiskPerMonth} Risk/mo · ${formatMoney(u.monthlyCompute)}/mo`;
      inspectBarEl.appendChild(meta);
      const decomm = document.createElement('button');
      decomm.type = 'button';
      decomm.className = 'inspect-btn is-danger';
      decomm.textContent = 'Decommission';
      decomm.addEventListener('click', () => {
        const id = u.id;
        ui.selectedStaffId = null;
        sendAction({ type: 'DECOMMISSION_AGENT', agentId: id });
      });
      inspectBarEl.appendChild(decomm);
    } else {
      const sk = u.skills || {};
      meta.textContent = `👤 ${u.name} · D:${(sk.dev ?? 0.8).toFixed(1)}× S:${(sk.sec ?? 0.8).toFixed(1)}× I:${(sk.infra ?? 0.8).toFixed(1)}× C:${(sk.cx ?? 0.8).toFixed(1)}×${u.burnout > 50 ? ` · Burn ${Math.round(u.burnout)}%` : ''}`;
      inspectBarEl.appendChild(meta);
    }

    const doneBtn = document.createElement('button');
    doneBtn.type = 'button';
    doneBtn.className = 'inspect-btn';
    doneBtn.textContent = 'Cancel';
    doneBtn.addEventListener('click', () => {
      ui.selectedStaffId = null;
      renderAll();
    });
    inspectBarEl.appendChild(doneBtn);
  }

  function renderMenu() {
    report.renderMenu({
      open: ui.menuOpen,
      darkTheme: ui.darkTheme,
      muted: audio.isMuted(),
      autoResume: Boolean(state.settings?.autoResumeIncidents),
      reduceMotion: ui.reduceMotion
    });
  }

  function buildPreviewInfo() {
    if (ui.selectedStaffId) {
      const u = state.staff.find((s) => s.id === ui.selectedStaffId);
      if (!u) return null;
      return {
        valid: true,
        label: `Moving ${u.name} · ${u.kind === 'agent' ? 'Bot (no Tech slots)' : 'Human (+Tech slot)'}`
      };
    }
    return null;
  }

  function renderAll(dtVisual = 0) {
    const selectedPreview = ui.selectedStaffId
      ? getPreview(state, { type: 'SELECT_STAFF', staffId: ui.selectedStaffId })
      : null;
    const activeCue = resolveActiveCue(state);

    report.update(state, buildPreviewInfo());
    renderMenu();
    renderInspectBar();
    floorplan.update(state, {
      selectedStaffId: ui.selectedStaffId,
      selectedPreview,
      activeCue,
      darkTheme: ui.darkTheme,
      reduceMotion: ui.reduceMotion,
      dtVisual
    });
    overlays.render({
      state,
      activeModal: ui.activeModal,
      techTreeRoom: ui.techTreeRoom,
      showScoresModal: ui.showScoresModal,
      leaderboardEntries,
      personalBest: leaderboardEntries[0] || null
    });
  }

  document.addEventListener('click', (e) => {
    lastActivityMs = performance.now();
    if (ui.menuOpen && !e.target.closest('#menu-popover') && !e.target.closest('.menu-btn')) {
      ui.menuOpen = false;
      renderMenu();
    }
  });

  document.addEventListener('keydown', (e) => {
    lastActivityMs = performance.now();
    if (e.key === 'Escape') {
      ui.menuOpen = false;
      closeModals();
      ui.selectedStaffId = null;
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

  async function requestWakeLock() {
    try {
      if ('wakeLock' in navigator && typeof navigator.wakeLock.request === 'function') {
        await navigator.wakeLock.request('screen');
      }
    } catch { /* silent fallback */ }
  }

  function frame(nowMs) {
    const dt = Math.min(0.25, Math.max(0, (nowMs - lastFrameMs) / 1000));
    lastFrameMs = nowMs;

    if (state.phase === 'running' && state.speed > 0) {
      const res = step(state, dt);
      state = res.state;
      handleEvents(res.events);
      renderAll(dt);
    } else if (floorplan.isGatheringActive()) {
      // Smoothly animate Conference Room gather/return walk even while paused for Quarterly Review!
      floorplan.update(state, {
        selectedStaffId: ui.selectedStaffId,
        selectedPreview: null,
        activeCue: null,
        darkTheme: ui.darkTheme,
        reduceMotion: ui.reduceMotion,
        dtVisual: dt
      });
    } else if ((state.phase === 'victory' || state.phase === 'defeat') && !ui.showScoresModal) {
      if (nowMs - lastActivityMs > IDLE_RESET_MS) {
        lastActivityMs = nowMs;
        closeModals();
        ui.selectedStaffId = null;
        submittedRunId = null;
        state = createGame(data, { seed: nextSeed() });
        renderAll(dt);
      }
    }

    requestAnimationFrame(frame);
  }

  window.addEventListener('resize', () => renderAll());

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
