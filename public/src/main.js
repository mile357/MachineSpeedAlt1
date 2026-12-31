/**
 * Machine Speed — Unified Connected 7-Room Fauxel-Art Building Bootstrap (main.js)
 */

import { createGame, step, dispatch, getPreview, getRunSummary, ROOM_CAPACITY } from './engine/sim.js';
import { createHybridLeaderboardStore } from './services/leaderboard.js';
import { AudioEngine } from './services/audio.js';
import {
  DEPT_NAMES,
  formatMoney,
  getRoomOccupancy as getStateRoomOccupancy
} from './ui/shared.js';
import { createQuarterlyReport } from './ui/topStrip.js';
import { createOfficeFloorplan } from './ui/floorplan.js';
import { createOverlays } from './ui/overlays.js';
import { createChatStream } from './ui/chatStream.js';
import { createProfileCard } from './ui/profileCard.js';
import { createQuarterTransition } from './ui/quarterTransition.js';
import { createTourOverlay } from './ui/tourOverlay.js';
import { bindKeyboardShortcuts } from './ui/keyboard.js';
import { resolveActiveCue } from './ui/onboarding.js';
import {
  createTutorialState,
  resetTutorialForRun,
  startKickoffTutorial,
  advanceKickoffTutorial,
  stepBackKickoffTutorial,
  skipKickoffTutorial,
  replayKickoffTutorial,
  getActiveSpotlight,
  getKickoffWrapUpMessage,
  getAlertCoaching,
  getQuarterlyReviewCoaching
} from './ui/tutorial.js';

const THEME_KEY = 'machine_speed_theme_v1';
const MOTION_KEY = 'machine_speed_reduce_motion_v1';

const EVENT_TO_AUDIO = {
  TECH_QUEUED: 'buy',
  TECH_COMPLETED: 'cleared',
  CANDIDATE_HIRED: 'buy',
  AGENT_DEPLOYED: 'toggle',
  AGENT_DECOMMISSIONED: 'toggle',
  AGENT_DRIFTED: 'quarter',
  STAFF_DISPATCHED: 'dispatch',
  ALERT_ADDED: 'alert',
  BLUE_OPTION_USED: 'blue_option',
  EVENT_CLEARED: 'cleared',
  QUARTERLY_REVIEW_STARTED: 'quarter',
  QUARTER_STARTED: 'select',
  VICTORY: 'victory',
  DEFEAT: 'defeat'
};

async function loadDataPacks() {
  const names = ['fiscalCalendar', 'upgrades', 'incidents', 'agents', 'candidates', 'barks'];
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
  return Math.floor(10000000 + Math.random() * 90000000);
}
function parseUrlSeed() {
  const raw = new URLSearchParams(window.location.search).get('seed');
  if (raw && /^\d+$/.test(raw)) return Number(raw) >>> 0;
  return null;
}

function computeMusicMode(state, fiscalCalendar, { crisisAutoPaused = false } = {}) {
  if (!state) {
    return 'calm';
  }
  if (state.phase === 'incident_call') {
    return 'crisis';
  }
  if (
    state.phase === 'running'
    && state.speed <= 0
    && crisisAutoPaused
    && (state.pendingAlerts?.length > 0)
  ) {
    return 'crisis';
  }
  if (state.phase !== 'running' || state.speed <= 0) {
    return 'calm';
  }
  if (
    (Array.isArray(state.pendingAlerts) && state.pendingAlerts.length > 0)
    || Object.values(state.departments || {}).some((d) => Boolean(d && d.activeEvent))
  ) {
    return 'crisis';
  }
  const monthCfg = Array.isArray(fiscalCalendar?.months)
    ? fiscalCalendar.months.find((m) => m.month === state.month)
    : null;
  if (
    (Array.isArray(state.activeSurges) && state.activeSurges.length > 0)
    || Boolean(monthCfg && (monthCfg.surgeActive === true || (Array.isArray(monthCfg.surgeDepartments) && monthCfg.surgeDepartments.length > 0)))
  ) {
    return 'surge';
  }
  return 'calm';
}

async function boot() {
  const data = await loadDataPacks();
  const leaderboard = createHybridLeaderboardStore();
  const audio = new AudioEngine();

  let localLeaderboardEntries = await leaderboard.listLocalTop(10);
  let leaderboardEntries = localLeaderboardEntries;
  let state = createGame(data, { seed: parseUrlSeed() ?? nextSeed() });

  const ui = {
    selectedStaffId: null,
    hoveredRoomId: null,
    previewAction: null,
    activeModal: 'none',       // 'none' | 'hr' | 'ai_lab' | 'tech_tree'
    techTreeRoom: null,
    quarterlySlideOpen: false,
    tutorial: createTutorialState({ enabled: true }),
    lastRunSpeed: 1,
    menuOpen: false,
    menuPausedRun: false,
    preMenuSpeed: 1,
    showScoresModal: false,
    scoresScope: leaderboard.getMode() === 'conference' ? 'conference' : 'local',
    lastSubmitMeta: null,
    showSeedModal: false,
    planningWindowKey: '',
    planningActions: { hiredCount: 0, upgradedCount: 0 },
    pendingStartConfirm: null,
    seedSource: parseUrlSeed() !== null ? 'custom' : 'random',
    preModalSpeed: 1,
    modalPausedRun: false,
    crisisAutoPaused: false,
    darkTheme: safeStorageGet(THEME_KEY) === 'dark',
    reduceMotion: safeStorageGet(MOTION_KEY) === 'true'
      || (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches)
  };

  let memoTimer = null;
  let activeToastAlertId = null;
  let lastFrameMs = performance.now();
  let lastFrameErrorMs = -Infinity;
  let lastFocusedBeforeModal = null;
  let submittedRunId = null;
  let renderDirty = true;
  let lastRenderedTick = -1;
  let lastRenderedPhase = '';
  let lastRenderedSeed = -1;

  function markDirty() {
    renderDirty = true;
  }

  const officeStageEl = document.getElementById('office-stage');
  const buildingWrapEl = document.querySelector('.building-wrap');
  const brandEl = document.getElementById('office-brand');
  const sidebarEl = document.getElementById('quarterly-sidebar');
  const menuEl = document.getElementById('menu-popover');
  const menuBtnEl = document.getElementById('global-menu-btn');
  const buildingSvgEl = document.getElementById('building-svg');
  const timelineHostEl = document.getElementById('profit-timeline-host');
  const timelinePopoverEl = document.getElementById('timeline-popover');
  const profileCardEl = document.getElementById('unit-profile-card');
  const quarterBannerEl = document.getElementById('quarter-banner');
  const overlayEl = document.getElementById('overlay-layer');
  const tourLayerEl = document.getElementById('tour-layer');
  const memoToastEl = document.getElementById('board-memo-toast');

  const chat = createChatStream({ barks: data.barks?.barks || [], audio });

  const getRoomOccupancy = (deptId) => getStateRoomOccupancy(state, deptId);

  const quarterTransition = createQuarterTransition({
    bannerEl: quarterBannerEl,
    onSkip: () => skipQuarterTransition()
  });

  function isQuarterBlocking() {
    return quarterTransition.isBlocking();
  }

  function isOverlayBlockingTour(victoryReportReady = quarterTransition.isVictoryReportReady()) {
    return (
      ui.showSeedModal
      || ui.showScoresModal
      || state.phase === 'title'
      || (state.phase === 'incident_call' && Boolean(state.activeIncident))
      || state.phase === 'defeat'
      || (state.phase === 'victory' && victoryReportReady)
      || Boolean(ui.pendingStartConfirm)
      || ui.activeModal !== 'none'
      || (state.phase === 'quarterly_review' && ui.quarterlySlideOpen)
    );
  }

  function computeTourSpotlight(victoryReportReady = quarterTransition.isVictoryReportReady()) {
    if (isQuarterBlocking() || isOverlayBlockingTour(victoryReportReady)) return null;
    return getActiveSpotlight(ui.tutorial, state.phase);
  }

  function handleTourNext() {
    const res = advanceKickoffTutorial(ui.tutorial);
    if (res.done) {
      const wrapUp = getKickoffWrapUpMessage(ui.tutorial);
      if (wrapUp) chat.pushTutorialChat(state, wrapUp);
      else audio.playChime('select');
    } else {
      audio.playChime('select');
    }
    renderAll();
    if (tourOverlay.isOpen()) tourOverlay.focusPrimary();
  }

  function handleTourBack() {
    const res = stepBackKickoffTutorial(ui.tutorial);
    if (res) {
      renderAll();
      if (tourOverlay.isOpen()) tourOverlay.focusPrimary();
    }
  }

  function handleTourSkip() {
    skipKickoffTutorial(ui.tutorial);
    const wrapUp = getKickoffWrapUpMessage(ui.tutorial);
    if (wrapUp) chat.pushTutorialChat(state, wrapUp);
    else audio.playChime('select');
    renderAll();
  }

  const tourOverlay = createTourOverlay({
    layerEl: tourLayerEl,
    onNext: handleTourNext,
    onBack: handleTourBack,
    onSkip: handleTourSkip
  });

  function isSpeedControlLocked() {
    return (
      state.phase === 'title'
      || state.phase === 'incident_call'
      || state.phase === 'victory'
      || state.phase === 'defeat'
      || isQuarterBlocking()
      || ui.showSeedModal
      || ui.showScoresModal
      || Boolean(ui.pendingStartConfirm)
      || (state.phase === 'quarterly_review' && ui.quarterlySlideOpen)
      || Boolean(getActiveSpotlight(ui.tutorial, state.phase))
    );
  }

  function syncPlanningWindow() {
    const key = `${state.seed}|${state.phase}|${state.quarter}`;
    if (ui.planningWindowKey !== key) {
      ui.planningWindowKey = key;
      ui.planningActions = { hiredCount: 0, upgradedCount: 0 };
      ui.pendingStartConfirm = null;
    }
  }

  function needsStartQuarterConfirm() {
    syncPlanningWindow();
    if (state.phase !== 'kickoff' && state.phase !== 'quarterly_review') return false;
    const hasHired = ui.planningActions.hiredCount > 0 || (state.phase === 'kickoff' && state.staff.length > 2);
    const queuedInWindow = (state.reviewPickedRooms || []).length > 0;
    const activeBuilds = Object.values(state.departments).filter((d) => (d.deployments || []).length > 0).length;
    const hasUpgraded = ui.planningActions.upgradedCount > 0
      || queuedInWindow
      || (state.phase === 'kickoff' && activeBuilds > 0);
    if (hasHired || hasUpgraded) return false;
    if (state.phase === 'kickoff') return true;
    const openUpgradeRoom = Object.values(state.departments).some(
      (d) => (d.deployments || []).length === 0 && (d.capexOwned || []).length < 5
    );
    const hasCashToAct = (state.treasury?.cash ?? 0) >= 10000;
    return openUpgradeRoom || hasCashToAct;
  }

  function startQuarterWithSpeed(spd = 1, { skipConfirm = false } = {}) {
    const cleanSpeed = spd === 2 ? 2 : 1;
    if (!skipConfirm && needsStartQuarterConfirm()) {
      closeModals();
      ui.pendingStartConfirm = { speed: cleanSpeed };
      audio.playChime('select');
      renderAll();
      return;
    }
    ui.lastRunSpeed = cleanSpeed;
    closeModals();
    ui.selectedStaffId = null;
    ui.hoveredRoomId = null;
    ui.previewAction = null;
    ui.quarterlySlideOpen = false;
    sendAction({ type: 'START_QUARTER', speed: cleanSpeed });
  }

  function onQuarterTransitionReady(qt) {
    if (!qt.isVictory) ui.quarterlySlideOpen = true;
  }

  function advanceQuarterTransition(dt) {
    return quarterTransition.advance(dt, {
      reduceMotion: ui.reduceMotion,
      isGathered: floorplan.isGathered(),
      onReady: onQuarterTransitionReady
    });
  }

  function skipQuarterTransition() {
    if (quarterTransition.skip({ onReady: onQuarterTransitionReady })) {
      renderAll(0);
    }
  }

  function applyPreferences() {
    document.documentElement.setAttribute('data-theme', ui.darkTheme ? 'dark' : 'light');
    document.documentElement.setAttribute('data-reduce-motion', String(ui.reduceMotion));
  }
  applyPreferences();

  function resumeRunAfterModal() {
    if (!ui.modalPausedRun) return;
    ui.modalPausedRun = false;
    if (state.phase === 'running' && state.speed === 0) {
      const res = dispatch(state, { type: 'SET_SPEED', speed: ui.preModalSpeed === 2 ? 2 : 1 });
      state = res.state;
    }
  }

  function closeModals() {
    report.closeTimelinePopover?.();
    const closingModal = ui.activeModal;
    const closingSeed = ui.showSeedModal;
    const closingScores = ui.showScoresModal;
    ui.activeModal = 'none';
    ui.techTreeRoom = null;
    ui.previewAction = null;
    ui.showScoresModal = false;
    ui.showSeedModal = false;
    ui.pendingStartConfirm = null;
    if (closingModal === 'hr' || closingModal === 'ai_lab' || closingSeed || closingScores) {
      resumeRunAfterModal();
    } else if (ui.modalPausedRun) {
      ui.modalPausedRun = false;
    }
  }

  function pauseRunForModal() {
    ui.crisisAutoPaused = false;
    if (state.phase === 'running' && state.speed > 0) {
      ui.preModalSpeed = state.speed === 2 ? 2 : 1;
      ui.lastRunSpeed = ui.preModalSpeed;
      ui.modalPausedRun = true;
      const res = dispatch(state, { type: 'SET_SPEED', speed: 0 });
      state = res.state;
    }
  }

  function openMenu() {
    report.closeTimelinePopover?.();
    ui.menuOpen = true;
    if (state.phase === 'running' && state.speed > 0) {
      ui.menuPausedRun = true;
      ui.preMenuSpeed = state.speed === 2 ? 2 : 1;
      ui.lastRunSpeed = ui.preMenuSpeed;
      ui.crisisAutoPaused = false;
      const res = dispatch(state, { type: 'SET_SPEED', speed: 0 });
      state = res.state;
      renderAll();
    } else {
      renderMenu();
    }
  }

  function closeMenu({ transferPauseToModal = false } = {}) {
    if (!ui.menuOpen && !ui.menuPausedRun) return;
    ui.menuOpen = false;
    if (transferPauseToModal && ui.menuPausedRun) {
      ui.modalPausedRun = true;
      ui.preModalSpeed = ui.preMenuSpeed === 2 ? 2 : 1;
      ui.menuPausedRun = false;
      renderMenu();
      return;
    }
    if (ui.menuPausedRun) {
      ui.menuPausedRun = false;
      const modalBlocking = ui.activeModal !== 'none'
        || ui.showScoresModal
        || ui.showSeedModal
        || Boolean(ui.pendingStartConfirm)
        || (state.phase === 'quarterly_review' && ui.quarterlySlideOpen);
      if (state.phase === 'running' && state.speed === 0 && !modalBlocking) {
        const res = dispatch(state, { type: 'SET_SPEED', speed: ui.preMenuSpeed === 2 ? 2 : 1 });
        state = res.state;
      }
      renderAll();
      if (tourOverlay.isOpen()) tourOverlay.focusPrimary();
      return;
    }
    renderMenu();
    if (tourOverlay.isOpen()) tourOverlay.focusPrimary();
  }

  function openSeedModal() {
    closeMenu({ transferPauseToModal: true });
    pauseRunForModal();
    ui.showSeedModal = true;
    audio.playChime('select');
    renderAll();
  }

  function closeSeedModal() {
    ui.showSeedModal = false;
    if (ui.activeModal === 'none' && !ui.showScoresModal) {
      resumeRunAfterModal();
    }
    renderAll();
  }

  function startNewRun({
    seed = nextSeed(),
    startGame = false,
    seedSource = 'random',
    resetTutorialEnabled = false,
    customSeedNotice = false,
    dtVisual = 0
  } = {}) {
    report.closeTimelinePopover?.();
    dismissToast();
    ui.menuOpen = false;
    ui.menuPausedRun = false;
    closeModals();
    ui.selectedStaffId = null;
    ui.hoveredRoomId = null;
    ui.previewAction = null;
    ui.quarterlySlideOpen = false;
    ui.lastRunSpeed = 1;
    ui.crisisAutoPaused = false;
    quarterTransition.clear();
    profileCard.resetConfirm();
    chat.clearTutorialChimeTimer();
    if (resetTutorialEnabled) {
      ui.tutorial = createTutorialState({ enabled: true });
    } else {
      resetTutorialForRun(ui.tutorial);
    }
    submittedRunId = null;
    ui.lastSubmitMeta = null;
    ui.seedSource = seedSource;

    if (resetTutorialEnabled) {
      state = createGame(data, { seed });
      chat.reset(state, { tutorialEnabled: ui.tutorial.enabled });
    } else {
      const res = dispatch(state, { type: 'RESTART', seed });
      state = res.state;
      chat.reset(state, { tutorialEnabled: ui.tutorial.enabled });
      handleEvents(res.events);
    }

    if (startGame) {
      requestWakeLock();
      const res = dispatch(state, { type: 'START_GAME' });
      state = res.state;
      chat.syncEngineMemos(state, { tutorialEnabled: ui.tutorial.enabled });
      if (customSeedNotice) {
        chat.pushUiChat(state, {
          sender: 'Ops',
          senderKind: 'exec',
          text: `Loaded custom Seed #${seed}!`,
          tone: 'info'
        });
      }
      handleEvents(res.events);
      if (customSeedNotice) {
        showToast(`Seed #${seed} loaded — FY26 Kickoff!`);
      }
    }

    renderAll(dtVisual);
  }

  function applySeed(seedNumber) {
    const num = Number(seedNumber);
    if (!Number.isFinite(num) || num < 0) return;
    const cleanSeed = Math.floor(num) >>> 0;
    startNewRun({
      seed: cleanSeed,
      startGame: true,
      seedSource: 'custom',
      customSeedNotice: true
    });
  }

  function clearToastInteractivity() {
    activeToastAlertId = null;
    if (!memoToastEl) return;
    memoToastEl.classList.remove('is-clickable');
    memoToastEl.setAttribute('role', 'status');
    memoToastEl.removeAttribute('tabindex');
    memoToastEl.removeAttribute('aria-label');
  }

  function dismissToast() {
    if (memoTimer) {
      clearTimeout(memoTimer);
      memoTimer = null;
    }
    clearToastInteractivity();
    memoToastEl?.classList.add('hidden');
  }

  function openPendingAlert(alertId) {
    if (!alertId || isQuarterBlocking()) return;
    if (!(state.pendingAlerts || []).some((a) => a.id === alertId)) {
      dismissToast();
      return;
    }
    dismissToast();
    ui.menuOpen = false;
    ui.menuPausedRun = false;
    ui.selectedStaffId = null;
    ui.hoveredRoomId = null;
    ui.tutorial.autoPauseReason = null;
    closeModals();
    sendAction({ type: 'OPEN_ALERT', alertId, resumeSpeed: ui.lastRunSpeed || 1 });
  }

  function showToast(text, { alertId = null } = {}) {
    if (!text || !memoToastEl) return;
    memoToastEl.textContent = text;
    if (alertId) {
      activeToastAlertId = alertId;
      memoToastEl.classList.add('is-clickable');
      memoToastEl.setAttribute('role', 'button');
      memoToastEl.setAttribute('tabindex', '0');
      memoToastEl.setAttribute('aria-label', `${text} — click to respond`);
    } else {
      clearToastInteractivity();
    }
    memoToastEl.classList.remove('hidden');
    if (memoTimer) clearTimeout(memoTimer);
    memoTimer = setTimeout(() => {
      clearToastInteractivity();
      memoToastEl.classList.add('hidden');
      memoTimer = null;
    }, 4200);
  }

  if (memoToastEl) {
    memoToastEl.addEventListener('click', (e) => {
      if (!activeToastAlertId) return;
      e.stopPropagation();
      openPendingAlert(activeToastAlertId);
    });
    memoToastEl.addEventListener('keydown', (e) => {
      if (!activeToastAlertId) return;
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        e.stopPropagation();
        openPendingAlert(activeToastAlertId);
      }
    });
  }

  function handleEvents(events) {
    if (!events || events.length === 0) return;
    for (const ev of events) {
      const sound = EVENT_TO_AUDIO[ev.type];
      if (sound) audio.playChime(sound);

      if (ev.type === 'BOARD_MEMO' && ev.text) showToast(ev.text);
      else if (ev.type === 'ALERT_EXPIRED') showToast('⚠ Missed alert — worst-case impact struck!');
      else if (ev.type === 'STAFF_DEPARTED') {
        if (ui.selectedStaffId === ev.staffId) {
          ui.selectedStaffId = null;
          ui.hoveredRoomId = null;
        }
        audio.playChime('alert');
        showToast(ev.reason === 'burnout'
          ? `🔥 ${ev.name} burned out and resigned!`
          : `👋 ${ev.name} left for a rival startup!`);
      }
      else if (ev.type === 'STAFF_MOVE_CANCELLED') {
        showToast(`↩ ${ev.name || 'Teammate'} staying in ${DEPT_NAMES[ev.room] || ev.room}`);
      }
      else if (ev.type === 'ACTION_REJECTED' && ev.code === 'ROOM_FULL') {
        showToast(ev.reason || `That department is already full (${ROOM_CAPACITY}/${ROOM_CAPACITY} stations)!`);
      }
      else if (ev.type === 'TECH_COMPLETED') showToast(`✓ ${ev.shortName || ev.name || 'Upgrade'} is now live!`);
      else if (ev.type === 'TECH_PAUSED' && ev.reason === 'needs_human') showToast(`⚠ ${ev.shortName || 'Upgrade'} paused — send a Human to build!`);
      else if (ev.type === 'TECH_PAUSED' && ev.reason === 'active_event') showToast(`🔥 ${ev.shortName || 'Upgrade'} paused — clear the department crisis to resume!`);
      else if (ev.type === 'AGENT_DRIFTED' && ev.message) showToast(ev.message);

      if (ev.type === 'KICKOFF_STARTED') {
        ui.quarterlySlideOpen = false;
        ui.crisisAutoPaused = false;
        quarterTransition.clear();
        ui.selectedStaffId = null;
        ui.hoveredRoomId = null;
        closeModals();
        resetTutorialForRun(ui.tutorial);
        if (ui.tutorial.enabled) {
          chat.stripInitialWelcome();
        }
        const firstBeat = startKickoffTutorial(ui.tutorial);
        if (firstBeat) audio.playChime('tutorial');
      }
      if (ev.type === 'QUARTERLY_REVIEW_STARTED') {
        ui.quarterlySlideOpen = false;
        ui.crisisAutoPaused = false;
        quarterTransition.start({
          quarter: ev.quarter || Math.max(1, state.quarter - 1),
          isVictory: false,
          missed: Boolean(ev.missed)
        });
        ui.selectedStaffId = null;
        ui.hoveredRoomId = null;
        closeModals();
      }
      if (ev.type === 'QUARTER_STARTED') {
        ui.crisisAutoPaused = false;
        quarterTransition.clear();
        ui.tutorial.kickoffActive = false;
        ui.tutorial.kickoffDone = true;
        ui.tutorial.kickoffExpanded = false;
        ui.tutorial.autoPauseReason = null;
      }
      if (ev.type === 'ALERT_ADDED') {
        const alertId = ev.alertId || ev.alert?.id || null;
        showToast(`⚠ Red Alert: ${ev.alert?.title || ev.title || 'Incident'}`, { alertId });
        const coaching = getAlertCoaching(ui.tutorial, ev);
        if (coaching) {
          if (coaching.shouldPause && state.phase === 'running' && state.speed > 0) {
            ui.lastRunSpeed = state.speed === 2 ? 2 : 1;
            const pauseRes = dispatch(state, { type: 'SET_SPEED', speed: 0 });
            state = pauseRes.state;
            ui.crisisAutoPaused = true;
          }
          chat.pushTutorialChat(state, coaching.message, { delayChimeMs: 360 });
        }
      }
      if (ev.type === 'ALERT_OPENED') {
        if (activeToastAlertId && (!ev.alertId || ev.alertId === activeToastAlertId)) {
          dismissToast();
        }
        ui.crisisAutoPaused = false;
        ui.selectedStaffId = null;
        ui.hoveredRoomId = null;
        closeModals();
      }
      if (ev.type === 'VICTORY') {
        ui.quarterlySlideOpen = false;
        ui.crisisAutoPaused = false;
        quarterTransition.start({
          quarter: 4,
          isVictory: true,
          missed: false
        });
        ui.selectedStaffId = null;
        ui.hoveredRoomId = null;
        closeModals();
        if (state.summary) submitCompletedRun();
      } else if (ev.type === 'DEFEAT') {
        ui.crisisAutoPaused = false;
        quarterTransition.clear();
        if (state.summary) submitCompletedRun();
      }
    }
  }

  async function submitCompletedRun() {
    const summary = state.summary || getRunSummary(state);
    if (!summary || summary.id === submittedRunId) return;
    const runId = summary.id;
    submittedRunId = runId;
    try {
      const res = await leaderboard.submitRun({ ...summary, seedSource: ui.seedSource });
      if (submittedRunId !== runId) return;
      leaderboardEntries = res.entries || [];
      localLeaderboardEntries = res.localEntries || (await leaderboard.listLocalTop(10));
      if (submittedRunId !== runId) return;
      ui.lastSubmitMeta = {
        rank: res.rank ?? null,
        totalRuns: res.totalRuns ?? leaderboardEntries.length,
        savedToShared: Boolean(res.savedToShared),
        mode: res.mode || leaderboard.getMode(),
        seedSource: res.seedSource ?? ui.seedSource,
        remoteReason: res.remoteReason ?? null,
        remoteError: res.remoteError ?? null,
        retrying: false
      };
      if (leaderboard.getMode() === 'conference' && ui.scoresScope !== 'local') {
        ui.scoresScope = 'conference';
      }
      renderAll();
    } catch { /* ignore */ }
  }

  async function retryLeaderboardUpload() {
    if (ui.lastSubmitMeta?.retrying) return;
    const summary = state.summary || getRunSummary(state);
    if (!summary || typeof leaderboard.retryRemoteUpload !== 'function') return;
    const runId = summary.id;
    if (submittedRunId !== runId) return;
    ui.lastSubmitMeta = { ...(ui.lastSubmitMeta || {}), retrying: true };
    renderAll();
    try {
      const res = await leaderboard.retryRemoteUpload({ ...summary, seedSource: ui.seedSource });
      if (submittedRunId !== runId) return;
      if (Array.isArray(res?.entries)) leaderboardEntries = res.entries;
      if (Array.isArray(res?.localEntries)) localLeaderboardEntries = res.localEntries;
      ui.lastSubmitMeta = {
        rank: res?.rank ?? ui.lastSubmitMeta?.rank ?? null,
        totalRuns: res?.totalRuns ?? leaderboardEntries.length,
        savedToShared: Boolean(res?.savedToShared),
        mode: res?.mode || leaderboard.getMode(),
        seedSource: res?.seedSource ?? ui.seedSource,
        remoteReason: res?.remoteReason ?? null,
        remoteError: res?.remoteError ?? null,
        retrying: false
      };
      if (leaderboard.getMode() === 'conference' && ui.scoresScope !== 'local') {
        ui.scoresScope = 'conference';
      }
    } catch (err) {
      if (submittedRunId !== runId) return;
      ui.lastSubmitMeta = {
        ...(ui.lastSubmitMeta || {}),
        savedToShared: false,
        remoteReason: ui.lastSubmitMeta?.remoteReason || 'server_error',
        remoteError: err?.message ? String(err.message) : 'Upload failed',
        retrying: false
      };
    }
    renderAll();
  }

  function openScoresModal() {
    closeMenu({ transferPauseToModal: true });
    pauseRunForModal();
    if (leaderboard.getMode() !== 'conference') {
      ui.scoresScope = 'local';
    }
    ui.showScoresModal = true;
    renderAll();
    leaderboard.listLocalTop(10).then((local) => {
      if (Array.isArray(local)) {
        localLeaderboardEntries = local;
        if (ui.showScoresModal) renderAll();
      }
    }).catch(() => { /* ignore */ });
    leaderboard.listTop(10).then((remote) => {
      if (Array.isArray(remote)) {
        leaderboardEntries = remote;
        if (leaderboard.getMode() !== 'conference') {
          ui.scoresScope = 'local';
        }
        if (ui.showScoresModal) renderAll();
      }
    }).catch(() => { /* ignore */ });
  }

  function sendAction(action) {
    syncPlanningWindow();
    const prevPhase = state.phase;
    const prevSpeed = state.speed;
    const res = dispatch(state, action);
    state = res.state;
    const rejected = res.events.some((e) => e.type === 'ACTION_REJECTED');
    if (!rejected && (prevPhase === 'kickoff' || prevPhase === 'quarterly_review')) {
      if (action.type === 'HIRE_CANDIDATE' || action.type === 'DEPLOY_AGENT' || action.type === 'HIRE_STAFF') {
        ui.planningActions.hiredCount += 1;
      } else if (action.type === 'BUY_TECH') {
        ui.planningActions.upgradedCount += 1;
      }
    }
    if (action.type === 'SET_SPEED') {
      ui.crisisAutoPaused = false;
    }
    syncPlanningWindow();
    chat.syncEngineMemos(state, { tutorialEnabled: ui.tutorial.enabled });
    if (action.type === 'SET_SPEED' && prevPhase === 'running' && state.phase === 'running' && state.speed !== prevSpeed) {
      chat.emitSpeedChat(state, state.speed);
    }
    handleEvents(res.events);
    renderAll();
    return res;
  }

  function updateReportSidebar(
    tourSpotlight = computeTourSpotlight(quarterTransition.isVictoryReportReady()),
    blockingQuarter = isQuarterBlocking()
  ) {
    const speedLocked = isSpeedControlLocked();
    const expandTeamChat = state.phase === 'kickoff' && Boolean(ui.tutorial.kickoffExpanded);
    report.update(state, buildPreviewInfo(), {
      speedLocked,
      canStartQuarter: (state.phase === 'kickoff' || state.phase === 'quarterly_review') && !speedLocked,
      chatFeed: chat.getFeed(),
      expandTeamChat,
      tourSpotlight,
      blockingQuarter,
      quarterlySlideOpen: ui.quarterlySlideOpen,
      tutorialAutoPause: ui.tutorial.autoPauseReason,
      tourOpen: Boolean(tourSpotlight)
    });
  }

  function handleReplayKickoffTutorial() {
    ui.menuOpen = false;
    ui.menuPausedRun = false;
    closeModals();
    ui.selectedStaffId = null;
    ui.hoveredRoomId = null;
    const msg = replayKickoffTutorial(ui.tutorial);
    if (msg) audio.playChime('tutorial');
    renderAll();
  }

  function handleOpenQuarterlySlide() {
    closeModals();
    ui.quarterlySlideOpen = true;
    audio.playChime('select');
    renderAll();
  }

  const report = createQuarterlyReport({
    sidebarEl,
    timelineHostEl,
    brandEl,
    timelinePopoverEl,
    menuEl,
    menuBtnEl,
    fiscalCalendar: data.fiscalCalendar,
    callbacks: {
      onReplayKickoffTutorial: handleReplayKickoffTutorial,
      onOpenQuarterlySlide: handleOpenQuarterlySlide,
      onSetSpeed(speed) {
        ui.menuPausedRun = false;
        if (state.phase === 'title') {
          sendAction({ type: 'START_GAME' });
          return;
        }
        if (isSpeedControlLocked()) return;
        if (state.phase === 'kickoff' || state.phase === 'quarterly_review') {
          if (speed > 0) startQuarterWithSpeed(speed);
          return;
        }
        if (state.phase === 'running') {
          if (speed > 0) {
            ui.lastRunSpeed = speed === 2 ? 2 : 1;
            ui.tutorial.autoPauseReason = null;
          }
          sendAction({ type: 'SET_SPEED', speed });
        }
      },
      onOpenAlert(alertId) {
        openPendingAlert(alertId);
      },
      onToggleTutorial() {
        ui.tutorial.enabled = !ui.tutorial.enabled;
        if (!ui.tutorial.enabled) {
          ui.tutorial.kickoffActive = false;
          ui.tutorial.kickoffDone = true;
          ui.tutorial.kickoffExpanded = false;
          ui.tutorial.autoPauseReason = null;
        }
        audio.playChime('select');
        chat.pushUiChat(state, {
          sender: 'Ops',
          senderKind: 'exec',
          text: ui.tutorial.enabled ? 'CEO tutorial tips are now ON.' : 'CEO tutorial tips are now OFF.',
          tone: 'info'
        });
        renderAll();
      },
      onToggleMenu() {
        if (!ui.menuOpen) openMenu();
        else closeMenu();
      },
      onToggleTheme() {
        ui.darkTheme = !ui.darkTheme;
        safeStorageSet(THEME_KEY, ui.darkTheme ? 'dark' : 'light');
        applyPreferences();
        audio.playChime('select');
        const sp = chat.pickActiveSpeaker(state, 'human');
        chat.pushUiChat(state, {
          sender: sp.sender,
          senderKind: sp.senderKind,
          text: ui.darkTheme ? 'Ooh, dark mode! My eyes thank you.' : 'Lights back on — crisp alpine daylight!',
          tone: 'info'
        });
        renderAll();
      },
      onToggleAudio() {
        audio.unlock();
        audio.setMuted(!audio.isMuted());
        if (!audio.isMuted()) audio.playChime('select');
        const sp = chat.pickActiveSpeaker(state, 'human');
        chat.pushUiChat(state, {
          sender: sp.sender,
          senderKind: sp.senderKind,
          text: audio.isMuted() ? 'Muting the office chimes — stealth mode.' : 'Chimes back on! Love that quarter fanfare.',
          tone: 'info'
        });
        renderMenu();
        updateReportSidebar();
      },
      onToggleMusic() {
        audio.unlock();
        const nextMuted = audio.toggleMusicMuted();
        if (!audio.isMuted()) audio.playChime('select');
        const sp = chat.pickActiveSpeaker(state, 'human');
        chat.pushUiChat(state, {
          sender: sp.sender,
          senderKind: sp.senderKind,
          text: nextMuted ? 'Pausing the office playlist — quiet focus mode.' : 'Playlist back on! Setting the mood for FY26.',
          tone: 'info'
        });
        renderMenu();
        updateReportSidebar();
      },
      onToggleAutoResume() {
        sendAction({ type: 'SET_SETTING', key: 'autoResumeIncidents', value: !state.settings.autoResumeIncidents });
        audio.playChime('select');
        chat.pushUiChat(state, {
          sender: 'Ops',
          senderKind: 'exec',
          text: state.settings.autoResumeIncidents ? 'Auto-resume after incidents is ON.' : 'Auto-resume after incidents is OFF.',
          tone: 'info'
        });
        renderAll();
      },
      onToggleReduceMotion() {
        ui.reduceMotion = !ui.reduceMotion;
        safeStorageSet(MOTION_KEY, String(ui.reduceMotion));
        applyPreferences();
        audio.playChime('select');
        chat.pushUiChat(state, {
          sender: 'Ops',
          senderKind: 'exec',
          text: ui.reduceMotion ? 'Reduced motion enabled — nice and calm.' : 'Full office animations back ON!',
          tone: 'info'
        });
        renderAll();
      },
      async onOpenScores() {
        await openScoresModal();
      },
      onOpenSeedModal() {
        openSeedModal();
      },
      onRestart() {
        startNewRun({ seed: nextSeed(), startGame: false, seedSource: 'random' });
      }
    }
  });

  const floorplan = createOfficeFloorplan({
    svgEl: buildingSvgEl,
    data,
    callbacks: {
      onSupportRoomClick(roomId) {
        if (isQuarterBlocking()) {
          if (roomId === 'conference' && quarterTransition.getStage() === 'gathering') {
            skipQuarterTransition();
          }
          return;
        }
        ui.selectedStaffId = null;
        if (roomId === 'hr') {
          report.closeTimelinePopover?.();
          pauseRunForModal();
          ui.activeModal = 'hr';
          audio.playChime('select');
          renderAll();
        } else if (roomId === 'ai_lab') {
          report.closeTimelinePopover?.();
          pauseRunForModal();
          ui.activeModal = 'ai_lab';
          audio.playChime('select');
          renderAll();
        } else if (roomId === 'conference') {
          if (state.phase === 'quarterly_review') {
            report.closeTimelinePopover?.();
            ui.quarterlySlideOpen = true;
            audio.playChime('select');
            renderAll();
          } else if (state.phase === 'kickoff') {
            const msg = replayKickoffTutorial(ui.tutorial);
            if (msg) audio.playChime('tutorial');
            renderAll();
          } else {
            showToast(`Conference Room · Next Board Review & Upgrade Pick at end of Q${Math.min(3, state.quarter)}`);
          }
        }
      },
      onOpenUpgrades(deptId) {
        if (isQuarterBlocking()) return;
        if (state.phase !== 'kickoff' && state.phase !== 'quarterly_review') {
          showToast('Upgrades are chosen during Quarterly Board Reviews!');
          return;
        }
        report.closeTimelinePopover?.();
        ui.selectedStaffId = null;
        ui.activeModal = 'tech_tree';
        ui.techTreeRoom = deptId;
        audio.playChime('select');
        renderAll();
      },
      onSelectStaff(staffId) {
        if (isQuarterBlocking()) return;
        ui.hoveredRoomId = null;
        if (ui.selectedStaffId === staffId) {
          ui.selectedStaffId = null;
        } else {
          ui.selectedStaffId = staffId;
          audio.playChime('select');
        }
        renderAll();
      },
      onDeselectStaff() {
        if (!ui.selectedStaffId) return;
        ui.selectedStaffId = null;
        ui.hoveredRoomId = null;
        renderAll();
      },
      onHoverRoom(roomId) {
        if (ui.hoveredRoomId === roomId) return;
        ui.hoveredRoomId = roomId;
        renderAll();
      },
      onRoomClick(deptId) {
        if (isQuarterBlocking()) return;
        if (ui.selectedStaffId) {
          const staffId = ui.selectedStaffId;
          const u = state.staff.find((s) => s.id === staffId);
          if (!u) {
            ui.selectedStaffId = null;
            ui.hoveredRoomId = null;
            renderAll();
            return;
          }
          const isCurrent = !u.targetRoom && u.room === deptId;
          const isQueuedTarget = Boolean(u.targetRoom) && u.targetRoom === deptId;
          const isOriginCancel = Boolean(u.targetRoom) && (u.originRoom || u.room) === deptId;
          if (isCurrent || isQueuedTarget) {
            ui.selectedStaffId = null;
            ui.hoveredRoomId = null;
            renderAll();
            return;
          }
          if (!isOriginCancel && getRoomOccupancy(deptId) >= ROOM_CAPACITY) {
            showToast(`${DEPT_NAMES[deptId] || deptId} is already full (${ROOM_CAPACITY}/${ROOM_CAPACITY} stations)!`);
            return;
          }
          ui.selectedStaffId = null;
          ui.hoveredRoomId = null;
          sendAction({ type: 'MOVE_STAFF', staffId, targetRoom: deptId });
        }
      },
      onEventBarClick(deptId) {
        if (isQuarterBlocking()) return;
        if (getRoomOccupancy(deptId) >= ROOM_CAPACITY) {
          showToast(`${DEPT_NAMES[deptId] || deptId} is already full (${ROOM_CAPACITY}/${ROOM_CAPACITY} stations)!`);
          return;
        }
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
      }
    }
  });

  const profileCard = createProfileCard({
    profileCardEl,
    callbacks: {
      onClose() {
        ui.selectedStaffId = null;
        ui.hoveredRoomId = null;
        renderAll();
      },
      onHoverRoom(deptId) {
        if (ui.hoveredRoomId !== deptId) {
          ui.hoveredRoomId = deptId;
          renderAll();
        }
      },
      onLeaveRoom(deptId) {
        if (ui.hoveredRoomId === deptId) {
          ui.hoveredRoomId = null;
          renderAll();
        }
      },
      onRoomFull(deptId) {
        showToast(`${DEPT_NAMES[deptId] || deptId} is already full (${ROOM_CAPACITY}/${ROOM_CAPACITY} stations)!`);
      },
      onMoveStaff(staffId, targetRoom) {
        ui.selectedStaffId = null;
        ui.hoveredRoomId = null;
        sendAction({ type: 'MOVE_STAFF', staffId, targetRoom });
      },
      onDecommission(agentId) {
        ui.selectedStaffId = null;
        ui.hoveredRoomId = null;
        sendAction({ type: 'DECOMMISSION_AGENT', agentId });
      }
    }
  });

  const overlays = createOverlays({
    overlayEl,
    data,
    callbacks: {
      onStartGame() {
        audio.playChime('select');
        requestWakeLock();
        sendAction({ type: 'START_GAME' });
      },
      onToggleTutorialCheckbox(checked) {
        ui.tutorial.enabled = Boolean(checked);
        if (state.phase === 'title') {
          chat.reset(state, { tutorialEnabled: ui.tutorial.enabled });
        }
        audio.playChime('select');
        renderAll();
      },
      onReplayKickoffTutorial: handleReplayKickoffTutorial,
      onCloseQuarterlySlide() {
        ui.quarterlySlideOpen = false;
        audio.playChime('select');
        const qMsg = getQuarterlyReviewCoaching(ui.tutorial, state.quarter);
        if (qMsg) chat.pushTutorialChat(state, qMsg, { delayChimeMs: 120 });
        renderAll();
      },
      onOpenQuarterlySlide: handleOpenQuarterlySlide,
      onStartQuarter() {
        startQuarterWithSpeed(ui.lastRunSpeed || 1);
      },
      onConfirmStartQuarter() {
        const speed = ui.pendingStartConfirm?.speed || ui.lastRunSpeed || 1;
        startQuarterWithSpeed(speed, { skipConfirm: true });
      },
      onCancelStartQuarter() {
        ui.pendingStartConfirm = null;
        audio.playChime('select');
        renderAll();
      },
      onCloseModal() {
        closeModals();
        renderAll();
      },
      onPreviewAction(action) {
        const prevKey = ui.previewAction ? JSON.stringify(ui.previewAction) : '';
        const nextKey = action ? JSON.stringify(action) : '';
        if (prevKey === nextKey) return;
        ui.previewAction = action || null;
        updateReportSidebar(computeTourSpotlight(quarterTransition.isVictoryReportReady()), isQuarterBlocking());
      },
      onHireCandidate(candidateId, targetRoom) {
        ui.previewAction = null;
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
        ui.previewAction = null;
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
        ui.previewAction = null;
        const res = sendAction({ type: 'BUY_TECH', nodeId });
        if (!res.events.some((e) => e.type === 'ACTION_REJECTED')) {
          closeModals();
          renderAll();
        }
      },
      onChooseIncidentOption(optionId) {
        sendAction({ type: 'CHOOSE_INCIDENT_OPTION', optionId });
      },
      onOpenScores() {
        openScoresModal();
      },
      onCloseScores() {
        ui.showScoresModal = false;
        if (ui.activeModal === 'none' && !ui.showSeedModal) {
          resumeRunAfterModal();
        }
        renderAll();
      },
      onRetryLeaderboardUpload() {
        retryLeaderboardUpload();
      },
      onSwitchScoresScope(scope) {
        ui.scoresScope = scope === 'local' ? 'local' : 'conference';
        renderAll();
      },
      onUpdatePlayerLabel(raw) {
        leaderboard.setPlayerLabel(raw);
      },
      onOpenSeedModal() {
        openSeedModal();
      },
      onCloseSeedModal() {
        closeSeedModal();
      },
      onApplySeed(seedNumber) {
        applySeed(seedNumber);
      },
      onRestart() {
        startNewRun({ seed: nextSeed(), startGame: false, seedSource: 'random' });
      }
    }
  });

  function renderMenu() {
    report.renderMenu({
      open: ui.menuOpen,
      darkTheme: ui.darkTheme,
      muted: audio.isMuted(),
      musicMuted: audio.isMusicMuted(),
      autoResume: Boolean(state.settings?.autoResumeIncidents),
      reduceMotion: ui.reduceMotion,
      tutorialEnabled: ui.tutorial.enabled
    });
  }

  function buildPreviewInfo() {
    if (ui.previewAction) {
      const pv = getPreview(state, ui.previewAction);
      if (pv) {
        const category = ui.previewAction.category
          || (ui.previewAction.type === 'HIRE_CANDIDATE'
            ? 'people'
            : ui.previewAction.type === 'DEPLOY_AGENT'
              ? 'ai'
              : 'tech');
        const burnDelta = pv.monthlyBurnDelta || 0;
        const cashDelta = pv.cashDelta || 0;
        let label;
        if (!pv.valid) {
          label = pv.reason || 'Unavailable';
        } else if (burnDelta < 0) {
          const upfrontTxt = cashDelta < 0 ? `${formatMoney(cashDelta)} now · ` : '';
          label = `${pv.reason} · ${upfrontTxt}${formatMoney(burnDelta)}/mo → ${formatMoney(pv.newNetMonthlyCashFlow, { signed: true })}/mo`;
        } else {
          const upfrontTxt = cashDelta < 0 ? ` · ${formatMoney(cashDelta)} now` : '';
          label = `${pv.reason || ''}${upfrontTxt}`;
        }
        return {
          valid: Boolean(pv.valid),
          label,
          monthlyBurnDelta: burnDelta,
          category,
          cashDelta,
          newNetMonthlyCashFlow: pv.newNetMonthlyCashFlow
        };
      }
    }
    if (ui.selectedStaffId) {
      const u = state.staff.find((s) => s.id === ui.selectedStaffId);
      if (!u) return null;
      return {
        valid: true,
        label: `Moving ${u.name} · ${u.kind === 'agent' ? 'Bot (Trait only)' : 'Human (Trait + Upgrade Speed)'}`
      };
    }
    return null;
  }

  function renderFloorplanOnly(dtVisual = 0) {
    const selectedPreview = ui.selectedStaffId
      ? getPreview(state, { type: 'SELECT_STAFF', staffId: ui.selectedStaffId })
      : null;
    const activeCue = resolveActiveCue(state, { tutorialEnabled: ui.tutorial.enabled });
    const wantGather = quarterTransition.computeWantGather(state, ui.quarterlySlideOpen);
    const blockingQuarter = isQuarterBlocking();
    const tourSpotlight = computeTourSpotlight();
    quarterTransition.renderBanner();
    floorplan.update(state, {
      selectedStaffId: ui.selectedStaffId,
      selectedPreview,
      hoveredRoomId: ui.hoveredRoomId,
      activeCue,
      wantGather,
      hideReviewPicks: blockingQuarter,
      darkTheme: ui.darkTheme,
      reduceMotion: ui.reduceMotion,
      dtVisual,
      tourSpotlight
    });
  }

  function renderAll(dtVisual = 0, { force = true } = {}) {
    if (
      ui.crisisAutoPaused
      && (
        state.speed > 0
        || (state.phase !== 'running' && state.phase !== 'incident_call')
        || !(state.pendingAlerts?.length > 0)
      )
    ) {
      ui.crisisAutoPaused = false;
    }
    audio.setMusicMode(computeMusicMode(state, data.fiscalCalendar, { crisisAutoPaused: ui.crisisAutoPaused }));
    const stateChanged = state.simTick !== lastRenderedTick
      || state.phase !== lastRenderedPhase
      || state.seed !== lastRenderedSeed;
    if (!force && !renderDirty && !stateChanged) {
      if (dtVisual > 0 && (isQuarterBlocking() || floorplan.isGatheringActive())) {
        renderFloorplanOnly(dtVisual);
      }
      return;
    }
    renderDirty = false;
    lastRenderedTick = state.simTick;
    lastRenderedPhase = state.phase;
    lastRenderedSeed = state.seed;

    const selectedPreview = ui.selectedStaffId
      ? getPreview(state, { type: 'SELECT_STAFF', staffId: ui.selectedStaffId })
      : null;
    const activeCue = resolveActiveCue(state, { tutorialEnabled: ui.tutorial.enabled });
    const wantGather = quarterTransition.computeWantGather(state, ui.quarterlySlideOpen);
    const blockingQuarter = isQuarterBlocking();
    const victoryReportReady = quarterTransition.isVictoryReportReady();
    const tourSpotlight = computeTourSpotlight(victoryReportReady);
    const modalWasOpen = !overlayEl.classList.contains('hidden');
    const tourWasOpen = tourOverlay.isOpen();
    const focusBeforeRender = document.activeElement;

    const isGameplayPaused = (
      state.phase === 'kickoff'
      || state.phase === 'quarterly_review'
      || (state.phase === 'running' && state.speed === 0)
    ) && !blockingQuarter;
    const isAlertAutoPause = (
      state.phase === 'running'
      && state.speed === 0
      && !blockingQuarter
      && (ui.tutorial.autoPauseReason === 'first_incident' || ui.tutorial.autoPauseReason === 'first_poaching')
    );
    if (officeStageEl) {
      officeStageEl.classList.toggle('is-paused', isGameplayPaused);
      officeStageEl.classList.toggle('is-alert-pause', isAlertAutoPause);
    }
    if (buildingWrapEl) {
      buildingWrapEl.classList.toggle('is-paused', isGameplayPaused);
      buildingWrapEl.classList.toggle('is-alert-pause', isAlertAutoPause);
    }

    updateReportSidebar(tourSpotlight, blockingQuarter);
    renderMenu();
    quarterTransition.renderBanner();
    const cardRes = profileCard.render(state, {
      selectedStaffId: ui.selectedStaffId,
      hoveredRoomId: ui.hoveredRoomId,
      blocking: blockingQuarter || Boolean(tourSpotlight)
    });
    if (cardRes.missingUnit) {
      ui.selectedStaffId = null;
      ui.hoveredRoomId = null;
    }
    floorplan.update(state, {
      selectedStaffId: ui.selectedStaffId,
      selectedPreview,
      hoveredRoomId: ui.hoveredRoomId,
      activeCue,
      wantGather,
      hideReviewPicks: blockingQuarter,
      darkTheme: ui.darkTheme,
      reduceMotion: ui.reduceMotion,
      dtVisual,
      tourSpotlight
    });
    overlays.render({
      state,
      activeModal: ui.activeModal,
      techTreeRoom: ui.techTreeRoom,
      quarterlySlideOpen: ui.quarterlySlideOpen,
      tutorialEnabled: ui.tutorial.enabled,
      victoryReportReady,
      showScoresModal: ui.showScoresModal,
      showSeedModal: ui.showSeedModal,
      pendingStartConfirm: ui.pendingStartConfirm,
      leaderboardEntries,
      localLeaderboardEntries,
      leaderboardMode: leaderboard.getMode(),
      scoresScope: ui.scoresScope,
      lastSubmitMeta: ui.lastSubmitMeta,
      playerHandle: leaderboard.getRawHandle(),
      personalBest: localLeaderboardEntries[0] || leaderboardEntries[0] || null
    });
    tourOverlay.update(tourSpotlight);
    syncModalInert(modalWasOpen, tourWasOpen, focusBeforeRender);
  }

  function syncModalInert(modalWasOpen, tourWasOpen, focusBeforeRender) {
    const modalOpen = !overlayEl.classList.contains('hidden');
    const tourOpen = tourOverlay.isOpen();
    const stageEl = document.querySelector('.office-stage');
    const sidebarRegionEl = document.querySelector('.report-sidebar');
    // Quarterly status slide sits over the lower office only so the sidebar stays readable and scrollable.
    const sidebarBlocked = (modalOpen && !overlayEl.classList.contains('is-quarterly')) || tourOpen;
    if (stageEl) {
      stageEl.inert = modalOpen || tourOpen;
      stageEl.classList.toggle('is-tour-active', tourOpen && !modalOpen);
    }
    if (sidebarRegionEl) sidebarRegionEl.inert = sidebarBlocked;

    const anyWasOpen = modalWasOpen || tourWasOpen;
    const anyOpen = modalOpen || tourOpen;
    if (anyOpen && !anyWasOpen) {
      const candidate = focusBeforeRender && focusBeforeRender !== document.body ? focusBeforeRender : null;
      const isSpeedBtn = Boolean(candidate?.closest?.('.speed-cluster'));
      const isMenuFocus = Boolean(candidate?.closest?.('.menu-btn, #menu-popover'));
      const isKeyboardFocused = Boolean(candidate?.matches?.(':focus-visible'));
      lastFocusedBeforeModal = candidate && !isMenuFocus && (!isSpeedBtn || isKeyboardFocused) ? candidate : null;
    } else if (!anyOpen && anyWasOpen) {
      const target = lastFocusedBeforeModal;
      lastFocusedBeforeModal = null;
      if (
        target
        && target.isConnected
        && typeof target.focus === 'function'
        && !target.closest('[inert]')
        && !target.closest('.menu-btn, #menu-popover')
      ) {
        target.focus();
      }
    }
    if (tourOpen && !tourWasOpen) {
      tourOverlay.focusPrimary();
    }
  }

  const unlockAudio = () => {
    audio.unlock();
  };
  document.addEventListener('pointerdown', unlockAudio, { passive: true });
  document.addEventListener('touchstart', unlockAudio, { passive: true });

  document.addEventListener('click', (e) => {
    audio.unlock();
    if (ui.menuOpen && !e.target.closest('#menu-popover') && !e.target.closest('.menu-btn')) {
      menuBtnEl?.blur?.();
      closeMenu();
    }
    if (
      report.isTimelinePopoverOpen?.()
      && !e.target.closest('#timeline-popover')
      && !e.target.closest('#profit-timeline-host')
    ) {
      report.closeTimelinePopover?.();
    }
  }, true);

  bindKeyboardShortcuts({
    onActivity() {
      audio.unlock();
    },
    isMenuOpen() {
      return ui.menuOpen;
    },
    onCloseMenu() {
      closeMenu();
      if (tourOverlay.isOpen()) {
        tourOverlay.focusPrimary();
      } else if (menuBtnEl && menuBtnEl.isConnected && typeof menuBtnEl.focus === 'function') {
        menuBtnEl.focus({ preventScroll: true });
      }
    },
    onEscape() {
      if (ui.menuOpen) {
        closeMenu();
        if (tourOverlay.isOpen()) {
          tourOverlay.focusPrimary();
        } else if (menuBtnEl && menuBtnEl.isConnected && typeof menuBtnEl.focus === 'function') {
          menuBtnEl.focus({ preventScroll: true });
        }
        return;
      }
      if (report.isTimelinePopoverOpen?.()) {
        report.closeTimelinePopover?.({ restoreFocus: true });
        return;
      }
      closeModals();
      ui.selectedStaffId = null;
      ui.hoveredRoomId = null;
      renderAll();
    },
    isOverlayBlocked() {
      return isSpeedControlLocked() || ui.menuOpen || ui.activeModal !== 'none';
    },
    isTourOpen() {
      return tourOverlay.isOpen();
    },
    onTourNext() {
      handleTourNext();
    },
    onTourBack() {
      handleTourBack();
    },
    onTourSkip() {
      handleTourSkip();
    },
    getPhase() {
      return state.phase;
    },
    getSpeed() {
      return state.speed;
    },
    onTogglePause(currentSpeed) {
      if (currentSpeed > 0) {
        ui.lastRunSpeed = currentSpeed === 2 ? 2 : 1;
        sendAction({ type: 'SET_SPEED', speed: 0 });
      } else {
        ui.tutorial.autoPauseReason = null;
        sendAction({ type: 'SET_SPEED', speed: ui.lastRunSpeed || 1 });
      }
    },
    onSetSpeed(spd) {
      ui.lastRunSpeed = spd;
      ui.tutorial.autoPauseReason = null;
      sendAction({ type: 'SET_SPEED', speed: spd });
    }
  });

  async function requestWakeLock() {
    try {
      if ('wakeLock' in navigator && typeof navigator.wakeLock.request === 'function') {
        await navigator.wakeLock.request('screen');
      }
    } catch { /* silent fallback */ }
  }

  function frame(nowMs) {
    try {
      frameBody(nowMs);
    } catch (err) {
      lastFrameMs = nowMs;
      if (nowMs - lastFrameErrorMs > 5000) {
        lastFrameErrorMs = nowMs;
        console.error('Machine Speed frame error (game loop kept alive):', err);
        showToast('⚠ Hiccup in the office — recovered and still running!');
      }
    } finally {
      requestAnimationFrame(frame);
    }
  }

  function frameBody(nowMs) {
    const realDt = Math.min(0.25, Math.max(0, (nowMs - lastFrameMs) / 1000));
    const dt = realDt;
    lastFrameMs = nowMs;

    const qtStage = quarterTransition.getStage();
    const qtActive = qtStage === 'banner' || qtStage === 'gathering';

    if (state.phase === 'running' && state.speed > 0) {
      const prevTick = state.simTick;
      const res = step(state, dt);
      state = res.state;
      if (res.state.simTick !== prevTick || res.events.length > 0) markDirty();
      chat.syncEngineMemos(state, { tutorialEnabled: ui.tutorial.enabled });
      handleEvents(res.events);
      if (advanceQuarterTransition(dt)) markDirty();
      const crisisActive = (state.pendingAlerts || []).length > 0 || Boolean(ui.tutorial.autoPauseReason);
      if (chat.tickIdleBark(state, realDt, { crisisActive })) {
        markDirty();
      }
      renderAll(dt, { force: false });
      if (quarterTransition.getStage() === 'gathering' && floorplan.isGathered()) {
        if (advanceQuarterTransition(0)) markDirty();
        renderAll(0, { force: false });
      }
    } else if (qtActive || floorplan.isGatheringActive()) {
      if (quarterTransition.getStage() === 'gathering') {
        renderAll(dt, { force: false });
        if (advanceQuarterTransition(dt)) renderAll(0);
      } else {
        if (advanceQuarterTransition(dt)) markDirty();
        renderAll(dt, { force: false });
        if (quarterTransition.getStage() === 'gathering' && floorplan.isGathered()) {
          if (advanceQuarterTransition(0)) markDirty();
          renderAll(0, { force: false });
        }
      }
    }
  }

  window.addEventListener('resize', () => renderAll());

  const debugEnabled = window.location.hostname === '127.0.0.1'
    || window.location.hostname === 'localhost'
    || new URLSearchParams(window.location.search).get('debug') === '1';
  if (debugEnabled) {
    const deepFreeze = (obj) => {
      if (obj && typeof obj === 'object' && !Object.isFrozen(obj)) {
        Object.freeze(obj);
        for (const key of Object.keys(obj)) deepFreeze(obj[key]);
      }
      return obj;
    };
    const cloneState = () => {
      try { return structuredClone(state); } catch { return JSON.parse(JSON.stringify(state)); }
    };
    window.__MACHINE_SPEED__ = {
      getState: () => deepFreeze(cloneState()),
      getTutorialState: () => ({ ...ui.tutorial })
    };
  }

  chat.reset(state, { tutorialEnabled: ui.tutorial.enabled });
  renderAll();
  requestAnimationFrame(frame);

  // Hydrate shared leaderboard in the background so Title screen never blocks on network latency
  leaderboard.listTop(10).then((remote) => {
    if (Array.isArray(remote)) {
      leaderboardEntries = remote;
      if (leaderboard.getMode() === 'conference' && !ui.showScoresModal) {
        ui.scoresScope = 'conference';
      }
      renderAll();
    }
  }).catch(() => { /* stay on local fallback */ });
}

boot().catch((err) => {
  const overlay = document.getElementById('overlay-layer');
  if (overlay) {
    overlay.classList.remove('hidden');
    overlay.textContent = `Failed to initialize Machine Speed: ${err.message}`;
  }
});
