/**
 * Machine Speed — Unified Connected 7-Room Fauxel-Art Building Bootstrap (main.js)
 */

import { createGame, step, dispatch, getPreview, getRunSummary, ROOM_CAPACITY } from './engine/sim.js';
import { createHybridLeaderboardStore } from './services/leaderboard.js';
import { AudioEngine } from './services/audio.js';
import { createQuarterlyReport, formatMoney } from './ui/topStrip.js';
import { createOfficeFloorplan, renderUnitAvatarSvg, getUnitSkill } from './ui/floorplan.js';
import { createOverlays } from './ui/overlays.js';
import { resolveActiveCue } from './ui/onboarding.js';
import {
  createTutorialState,
  resetTutorialForRun,
  startKickoffTutorial,
  advanceKickoffTutorial,
  skipKickoffTutorial,
  replayKickoffTutorial,
  getKickoffPromptState,
  getAlertCoaching,
  getQuarterlyReviewCoaching
} from './ui/tutorial.js';

const THEME_KEY = 'machine_speed_theme_v1';
const MOTION_KEY = 'machine_speed_reduce_motion_v1';
const IDLE_RESET_MS = 3 * 60 * 1000;
const BARK_INTERVAL_SEC = 10.0;
const MAX_CHAT_FEED = 60;
const OFFICE_SPEAKERS = ['CEO', 'CFO', 'HR Desk', 'Office Pup', 'IT Desk'];

function shuffleArray(list) {
  const arr = list.slice();
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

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

async function boot() {
  const data = await loadDataPacks();
  const leaderboard = createHybridLeaderboardStore();
  const audio = new AudioEngine();

  let leaderboardEntries = await leaderboard.listTop(10);
  let localLeaderboardEntries = await leaderboard.listLocalTop(10);
  let state = createGame(data, { seed: parseUrlSeed() ?? nextSeed() });

  const ui = {
    selectedStaffId: null,
    hoveredRoomId: null,
    activeModal: 'none',       // 'none' | 'hr' | 'ai_lab' | 'tech_tree'
    techTreeRoom: null,
    quarterlySlideOpen: false,
    tutorial: createTutorialState({ enabled: true }),
    lastRunSpeed: 1,
    quarterTransition: null,   // null | { stage: 'banner'|'gathering'|'ready', elapsed: 0, quarter, isVictory, missed }
    menuOpen: false,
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
    confirmDecommId: null,
    darkTheme: safeStorageGet(THEME_KEY) === 'dark',
    reduceMotion: safeStorageGet(MOTION_KEY) === 'true'
      || (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches)
  };

  let lastProfileKey = '';
  let lastBannerKey = '';
  let memoTimer = null;
  let tutorialChimeTimer = null;
  let lastFrameMs = performance.now();
  let lastFrameErrorMs = -Infinity;
  let lastFocusedBeforeModal = null;

  function clearTutorialChimeTimer() {
    if (tutorialChimeTimer) {
      clearTimeout(tutorialChimeTimer);
      tutorialChimeTimer = null;
    }
  }
  let lastActivityMs = performance.now();
  let submittedRunId = null;

  // UI-only Team Chat stream & idle bark state (NEVER touches state.rngState)
  let chatFeed = [];
  const seenMemoIds = new Set();
  let idleChatSec = 0;
  let uiChatSeq = 0;
  let barkDeck = [];
  let lastBarkSpeaker = '';

  function trimChatFeed() {
    if (chatFeed.length > MAX_CHAT_FEED) {
      chatFeed = chatFeed.slice(-MAX_CHAT_FEED);
    }
  }

  function isInitialWelcomeMemo(entry) {
    return Boolean(
      entry &&
      entry.id === 'memo_0_1' &&
      entry.sender === 'CEO' &&
      entry.senderKind === 'exec'
    );
  }

  function syncEngineMemosToChat() {
    const ordered = (state.memoLog || []).slice().reverse();
    let added = false;
    for (const entry of ordered) {
      const key = entry.id || `${entry.month ?? state.month}:${entry.text}`;
      if (seenMemoIds.has(key)) continue;
      seenMemoIds.add(key);
      if (ui.tutorial.enabled && isInitialWelcomeMemo(entry)) continue;
      chatFeed.push({
        id: key,
        month: entry.month ?? state.month,
        sender: entry.sender || (entry.isAlertNotice ? 'ALERT' : 'Ops'),
        senderKind: entry.senderKind || (entry.isAlertNotice ? 'alert' : 'exec'),
        text: String(entry.text || ''),
        tone: entry.tone || 'info',
        isAlertNotice: Boolean(entry.isAlertNotice),
        isBark: Boolean(entry.isBark)
      });
      added = true;
    }
    if (added) {
      trimChatFeed();
      idleChatSec = 0;
    }
  }

  function resetChatStream() {
    chatFeed = [];
    seenMemoIds.clear();
    idleChatSec = 0;
    lastBarkSpeaker = '';
    syncEngineMemosToChat();
  }

  function pushUiChat({ sender, senderKind = 'exec', text, tone = 'info', isBark = false }) {
    uiChatSeq += 1;
    chatFeed.push({
      id: `uichat_${uiChatSeq}`,
      month: state.month,
      sender,
      senderKind,
      text,
      tone,
      isAlertNotice: false,
      isBark
    });
    trimChatFeed();
    idleChatSec = 0;
  }

  function pushTutorialChat(msg, { delayChimeMs = 0 } = {}) {
    if (!msg) return;
    uiChatSeq += 1;
    chatFeed.push({
      id: `uichat_${uiChatSeq}`,
      month: state.month,
      sender: msg.sender || 'CEO',
      senderKind: 'ceo',
      text: msg.text,
      tone: 'tutorial',
      badge: msg.badge || 'TIP',
      isAlertNotice: false,
      isBark: false,
      isTutorial: true
    });
    trimChatFeed();
    idleChatSec = 0;
    if (delayChimeMs > 0) {
      clearTutorialChimeTimer();
      tutorialChimeTimer = setTimeout(() => {
        tutorialChimeTimer = null;
        audio.playChime('tutorial');
      }, delayChimeMs);
    } else {
      audio.playChime('tutorial');
    }
  }

  function pickActiveSpeaker(voice) {
    if (voice === 'human') {
      const humans = state.staff.filter((u) => u.kind !== 'agent');
      if (humans.length === 0) return { sender: 'Alice', senderKind: 'human' };
      const pool = humans.length > 1 ? humans.filter((u) => u.name !== lastBarkSpeaker) : humans;
      const list = pool.length > 0 ? pool : humans;
      const pick = list[Math.floor(Math.random() * list.length)];
      return { sender: pick.name, senderKind: 'human' };
    }
    if (voice === 'agent') {
      const bots = state.staff.filter((u) => u.kind === 'agent');
      if (bots.length === 0) return null;
      const pool = bots.length > 1 ? bots.filter((u) => u.name !== lastBarkSpeaker) : bots;
      const list = pool.length > 0 ? pool : bots;
      const pick = list[Math.floor(Math.random() * list.length)];
      return { sender: pick.name, senderKind: 'agent' };
    }
    const pool = OFFICE_SPEAKERS.length > 1
      ? OFFICE_SPEAKERS.filter((name) => name !== lastBarkSpeaker)
      : OFFICE_SPEAKERS;
    const list = pool.length > 0 ? pool : OFFICE_SPEAKERS;
    const pick = list[Math.floor(Math.random() * list.length)];
    return { sender: pick, senderKind: 'exec' };
  }

  function emitSpeedChat(speed) {
    if (speed === 0) {
      pushUiChat({ sender: 'CEO', senderKind: 'exec', text: 'Holding the clock — stage your moves!', tone: 'info' });
    } else if (speed === 1) {
      pushUiChat({ sender: 'Ops', senderKind: 'exec', text: 'Cruising at 1× speed.', tone: 'info' });
    } else if (speed === 2) {
      const sp = pickActiveSpeaker('human');
      pushUiChat({ sender: sp.sender, senderKind: sp.senderKind, text: '2× Machine Speed! Hold onto your coffee.', tone: 'info' });
    }
  }

  function updateReportSidebar() {
    const speedLocked = isSpeedControlLocked();
    const expandTeamChat = state.phase === 'kickoff' && Boolean(ui.tutorial.kickoffExpanded);
    const tutorialPrompt = getKickoffPromptState(ui.tutorial, state.phase);
    report.update(state, buildPreviewInfo(), {
      speedLocked,
      canStartQuarter: (state.phase === 'kickoff' || state.phase === 'quarterly_review') && !speedLocked,
      chatFeed,
      expandTeamChat,
      tutorialPrompt
    });
  }

  function triggerIdleBark() {
    const sourceBarks = data.barks?.barks || [];
    if (sourceBarks.length === 0) {
      idleChatSec = 0;
      return;
    }
    const hasBots = state.staff.some((u) => u.kind === 'agent');
    let chosen = null;
    let chosenSpeaker = null;
    for (let attempt = 0; attempt < 2 && !chosen; attempt += 1) {
      if (barkDeck.length === 0) {
        barkDeck = shuffleArray(sourceBarks);
      }
      const tries = barkDeck.length;
      for (let i = 0; i < tries; i += 1) {
        const candidate = barkDeck.shift();
        if (!candidate) continue;
        if (candidate.voice === 'agent' && !hasBots) {
          barkDeck.push(candidate);
          continue;
        }
        const speaker = pickActiveSpeaker(candidate.voice);
        if (!speaker) {
          barkDeck.push(candidate);
          continue;
        }
        chosen = candidate;
        chosenSpeaker = speaker;
        break;
      }
      if (!chosen) {
        barkDeck = shuffleArray(sourceBarks);
      }
    }
    if (!chosen || !chosenSpeaker) {
      idleChatSec = 0;
      return;
    }
    lastBarkSpeaker = chosenSpeaker.sender;
    pushUiChat({
      sender: chosenSpeaker.sender,
      senderKind: chosenSpeaker.senderKind,
      text: chosen.text,
      tone: 'bark',
      isBark: true
    });
    updateReportSidebar();
  }

  const sidebarEl = document.getElementById('quarterly-sidebar');
  const menuEl = document.getElementById('menu-popover');
  const buildingSvgEl = document.getElementById('building-svg');
  const officeTipEl = document.getElementById('office-tip');
  const planningBarEl = document.getElementById('planning-bar');
  const profileCardEl = document.getElementById('unit-profile-card');
  const quarterBannerEl = document.getElementById('quarter-banner');
  const overlayEl = document.getElementById('overlay-layer');
  const memoToastEl = document.getElementById('board-memo-toast');

  const DEPT_NAMES = {
    dev: 'Product / Dev',
    sec: 'Security',
    infra: 'Servers & Cloud',
    cx: 'Help Desk'
  };
  const DEPT_SHORT = {
    dev: 'Dev',
    sec: 'Sec',
    infra: 'Srv',
    cx: 'Help'
  };

  function getRoomOccupancy(deptId) {
    if (state.roomOccupancy && typeof state.roomOccupancy[deptId] === 'number') {
      return state.roomOccupancy[deptId];
    }
    return state.staff.filter((u) => (!u.targetRoom && u.room === deptId) || u.targetRoom === deptId).length;
  }

  function isQuarterBlocking() {
    const qt = ui.quarterTransition;
    return Boolean(qt && (qt.stage === 'banner' || qt.stage === 'gathering'));
  }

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
    ui.quarterlySlideOpen = false;
    sendAction({ type: 'START_QUARTER', speed: cleanSpeed });
  }

  function computeWantGather() {
    const qt = ui.quarterTransition;
    if (qt) {
      if (qt.stage === 'banner') return false;
      if (qt.stage === 'gathering') return true;
      if (qt.stage === 'ready') {
        if (qt.isVictory) return true;
        return state.phase === 'quarterly_review' && Boolean(ui.quarterlySlideOpen);
      }
    }
    if (state.phase === 'victory') return true;
    return state.phase === 'quarterly_review' && Boolean(ui.quarterlySlideOpen);
  }

  function advanceQuarterTransition(dt) {
    const qt = ui.quarterTransition;
    if (!qt || qt.stage === 'ready') return false;
    if (qt.stage === 'banner') {
      qt.elapsed += dt;
      const dur = ui.reduceMotion ? 0.45 : 1.35;
      if (qt.elapsed >= dur) {
        qt.stage = 'gathering';
        qt.elapsed = 0;
        return true;
      }
      return false;
    }
    if (qt.stage === 'gathering') {
      if (floorplan.isGathered()) {
        qt.stage = 'ready';
        if (!qt.isVictory) ui.quarterlySlideOpen = true;
        return true;
      }
    }
    return false;
  }

  function skipQuarterTransition() {
    const qt = ui.quarterTransition;
    if (!qt || qt.stage === 'ready') return;
    if (qt.stage === 'banner') {
      qt.stage = 'gathering';
      qt.elapsed = 0;
      renderAll(0);
    } else if (qt.stage === 'gathering') {
      qt.stage = 'ready';
      if (!qt.isVictory) ui.quarterlySlideOpen = true;
      renderAll(0);
    }
  }

  function applyPreferences() {
    document.documentElement.setAttribute('data-theme', ui.darkTheme ? 'dark' : 'light');
    document.documentElement.setAttribute('data-reduce-motion', String(ui.reduceMotion));
  }
  applyPreferences();

  function closeModals() {
    const closingModal = ui.activeModal;
    ui.activeModal = 'none';
    ui.techTreeRoom = null;
    ui.showScoresModal = false;
    ui.showSeedModal = false;
    ui.pendingStartConfirm = null;
    if (ui.modalPausedRun) {
      ui.modalPausedRun = false;
      if ((closingModal === 'hr' || closingModal === 'ai_lab') && state.phase === 'running' && state.speed === 0) {
        const res = dispatch(state, { type: 'SET_SPEED', speed: ui.preModalSpeed === 2 ? 2 : 1 });
        state = res.state;
      }
    }
  }

  function pauseRunForModal() {
    if (state.phase === 'running' && state.speed > 0) {
      ui.preModalSpeed = state.speed === 2 ? 2 : 1;
      ui.lastRunSpeed = ui.preModalSpeed;
      ui.modalPausedRun = true;
      const res = dispatch(state, { type: 'SET_SPEED', speed: 0 });
      state = res.state;
    }
  }

  function openSeedModal() {
    ui.menuOpen = false;
    ui.showSeedModal = true;
    audio.playChime('select');
    renderAll();
  }

  function closeSeedModal() {
    ui.showSeedModal = false;
    renderAll();
  }

  function applySeed(seedNumber) {
    const num = Number(seedNumber);
    if (!Number.isFinite(num) || num < 0) return;
    const cleanSeed = Math.floor(num) >>> 0;
    ui.seedSource = 'custom';
    ui.menuOpen = false;
    closeModals();
    ui.selectedStaffId = null;
    ui.hoveredRoomId = null;
    ui.quarterlySlideOpen = false;
    ui.lastRunSpeed = 1;
    ui.quarterTransition = null;
    clearTutorialChimeTimer();
    resetTutorialForRun(ui.tutorial);
    submittedRunId = null;
    ui.lastSubmitMeta = null;
    requestWakeLock();
    let res = dispatch(state, { type: 'RESTART', seed: cleanSeed });
    state = res.state;
    resetChatStream();
    handleEvents(res.events);
    res = dispatch(state, { type: 'START_GAME' });
    state = res.state;
    syncEngineMemosToChat();
    pushUiChat({
      sender: 'Ops',
      senderKind: 'exec',
      text: `Loaded custom Seed #${cleanSeed}!`,
      tone: 'info'
    });
    handleEvents(res.events);
    showToast(`Seed #${cleanSeed} loaded — FY26 Kickoff!`);
    renderAll();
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
        showToast(ev.reason || `That room is already full (${ROOM_CAPACITY}/${ROOM_CAPACITY} stations)!`);
      }
      else if (ev.type === 'TECH_COMPLETED') showToast(`✓ ${ev.shortName || ev.name || 'Upgrade'} is now live!`);
      else if (ev.type === 'TECH_PAUSED' && ev.reason === 'needs_human') showToast(`⚠ ${ev.shortName || 'Upgrade'} paused — send a Human to build!`);
      else if (ev.type === 'TECH_PAUSED' && ev.reason === 'active_event') showToast(`🔥 ${ev.shortName || 'Upgrade'} paused — clear the room crisis to resume!`);
      else if (ev.type === 'AGENT_DRIFTED' && ev.message) showToast(ev.message);

      if (ev.type === 'KICKOFF_STARTED') {
        ui.quarterlySlideOpen = false;
        ui.quarterTransition = null;
        ui.selectedStaffId = null;
        ui.hoveredRoomId = null;
        closeModals();
        resetTutorialForRun(ui.tutorial);
        if (ui.tutorial.enabled) {
          chatFeed = chatFeed.filter((m) => !isInitialWelcomeMemo(m));
        }
        const firstBeat = startKickoffTutorial(ui.tutorial);
        if (firstBeat) pushTutorialChat(firstBeat);
      }
      if (ev.type === 'QUARTERLY_REVIEW_STARTED') {
        ui.quarterlySlideOpen = false;
        ui.quarterTransition = {
          stage: 'banner',
          elapsed: 0,
          quarter: ev.quarter || Math.max(1, state.quarter - 1),
          isVictory: false,
          missed: Boolean(ev.missed)
        };
        ui.selectedStaffId = null;
        ui.hoveredRoomId = null;
        closeModals();
      }
      if (ev.type === 'QUARTER_STARTED') {
        ui.quarterTransition = null;
        ui.tutorial.kickoffDone = true;
        ui.tutorial.kickoffExpanded = false;
        ui.tutorial.autoPauseReason = null;
      }
      if (ev.type === 'ALERT_ADDED') {
        showToast(`⚠ Red Alert: ${ev.alert?.title || ev.title || 'Incident'}`);
        const coaching = getAlertCoaching(ui.tutorial, ev);
        if (coaching) {
          if (coaching.shouldPause && state.phase === 'running' && state.speed > 0) {
            ui.lastRunSpeed = state.speed === 2 ? 2 : 1;
            const pauseRes = dispatch(state, { type: 'SET_SPEED', speed: 0 });
            state = pauseRes.state;
          }
          pushTutorialChat(coaching.message, { delayChimeMs: 360 });
        }
      }
      if (ev.type === 'ALERT_OPENED') {
        ui.selectedStaffId = null;
        ui.hoveredRoomId = null;
        closeModals();
      }
      if (ev.type === 'VICTORY') {
        ui.quarterlySlideOpen = false;
        ui.quarterTransition = {
          stage: 'banner',
          elapsed: 0,
          quarter: 4,
          isVictory: true,
          missed: false
        };
        ui.selectedStaffId = null;
        ui.hoveredRoomId = null;
        closeModals();
        if (state.summary) submitCompletedRun();
      } else if (ev.type === 'DEFEAT') {
        ui.quarterTransition = null;
        if (state.summary) submitCompletedRun();
      }
    }
  }

  async function submitCompletedRun() {
    const summary = state.summary || getRunSummary(state);
    if (!summary || summary.id === submittedRunId) return;
    submittedRunId = summary.id;
    try {
      const res = await leaderboard.submitRun({ ...summary, seedSource: ui.seedSource });
      leaderboardEntries = res.entries || [];
      localLeaderboardEntries = res.localEntries || (await leaderboard.listLocalTop(10));
      ui.lastSubmitMeta = {
        rank: res.rank ?? null,
        totalRuns: res.totalRuns ?? leaderboardEntries.length,
        savedToShared: Boolean(res.savedToShared),
        mode: res.mode || leaderboard.getMode(),
      };
      if (leaderboard.getMode() === 'conference' && ui.scoresScope !== 'local') {
        ui.scoresScope = 'conference';
      }
      renderAll();
    } catch { /* ignore */ }
  }

  async function openScoresModal() {
    ui.menuOpen = false;
    leaderboardEntries = await leaderboard.listTop(10);
    localLeaderboardEntries = await leaderboard.listLocalTop(10);
    if (leaderboard.getMode() !== 'conference') {
      ui.scoresScope = 'local';
    }
    ui.showScoresModal = true;
    renderAll();
  }

  function sendAction(action) {
    lastActivityMs = performance.now();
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
    syncPlanningWindow();
    syncEngineMemosToChat();
    if (action.type === 'SET_SPEED' && prevPhase === 'running' && state.phase === 'running' && state.speed !== prevSpeed) {
      emitSpeedChat(state.speed);
    }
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
        lastActivityMs = performance.now();
        if (isQuarterBlocking()) return;
        ui.menuOpen = false;
        ui.selectedStaffId = null;
        ui.hoveredRoomId = null;
        ui.tutorial.autoPauseReason = null;
        closeModals();
        sendAction({ type: 'OPEN_ALERT', alertId, resumeSpeed: ui.lastRunSpeed || 1 });
      },
      onTutorialNext() {
        lastActivityMs = performance.now();
        const res = advanceKickoffTutorial(ui.tutorial);
        if (res.message) pushTutorialChat(res.message);
        else audio.playChime('select');
        renderAll();
      },
      onTutorialSkip() {
        lastActivityMs = performance.now();
        skipKickoffTutorial(ui.tutorial);
        audio.playChime('select');
        renderAll();
      },
      onToggleTutorial() {
        lastActivityMs = performance.now();
        ui.tutorial.enabled = !ui.tutorial.enabled;
        if (!ui.tutorial.enabled) {
          ui.tutorial.kickoffDone = true;
          ui.tutorial.kickoffExpanded = false;
          ui.tutorial.autoPauseReason = null;
        }
        audio.playChime('select');
        pushUiChat({
          sender: 'Ops',
          senderKind: 'exec',
          text: ui.tutorial.enabled ? 'CEO tutorial tips are now ON.' : 'CEO tutorial tips are now OFF.',
          tone: 'info'
        });
        renderAll();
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
        const sp = pickActiveSpeaker('human');
        pushUiChat({
          sender: sp.sender,
          senderKind: sp.senderKind,
          text: ui.darkTheme ? 'Ooh, dark mode! My eyes thank you.' : 'Lights back on — crisp alpine daylight!',
          tone: 'info'
        });
        renderAll();
      },
      onToggleAudio() {
        audio.setMuted(!audio.isMuted());
        if (!audio.isMuted()) audio.playChime('select');
        const sp = pickActiveSpeaker('human');
        pushUiChat({
          sender: sp.sender,
          senderKind: sp.senderKind,
          text: audio.isMuted() ? 'Muting the office chimes — stealth mode.' : 'Chimes back on! Love that quarter fanfare.',
          tone: 'info'
        });
        renderMenu();
        updateReportSidebar();
      },
      onToggleAutoResume() {
        sendAction({ type: 'SET_SETTING', key: 'autoResumeIncidents', value: !state.settings.autoResumeIncidents });
        audio.playChime('select');
        pushUiChat({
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
        pushUiChat({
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
        ui.menuOpen = false;
        closeModals();
        ui.selectedStaffId = null;
        ui.hoveredRoomId = null;
        ui.quarterlySlideOpen = false;
        ui.lastRunSpeed = 1;
        ui.quarterTransition = null;
        ui.lastSubmitMeta = null;
        clearTutorialChimeTimer();
        resetTutorialForRun(ui.tutorial);
        submittedRunId = null;
    ui.lastSubmitMeta = null;
        lastActivityMs = performance.now();
        ui.seedSource = 'random';
        const res = dispatch(state, { type: 'RESTART', seed: nextSeed() });
        state = res.state;
        resetChatStream();
        handleEvents(res.events);
        renderAll();
      }
    }
  });

  const floorplan = createOfficeFloorplan({
    svgEl: buildingSvgEl,
    data,
    callbacks: {
      onSupportRoomClick(roomId) {
        lastActivityMs = performance.now();
        if (isQuarterBlocking()) {
          if (roomId === 'conference' && ui.quarterTransition?.stage === 'gathering') {
            skipQuarterTransition();
          }
          return;
        }
        ui.selectedStaffId = null;
        if (roomId === 'hr') {
          pauseRunForModal();
          ui.activeModal = 'hr';
          audio.playChime('select');
          renderAll();
        } else if (roomId === 'ai_lab') {
          pauseRunForModal();
          ui.activeModal = 'ai_lab';
          audio.playChime('select');
          renderAll();
        } else if (roomId === 'conference') {
          if (state.phase === 'quarterly_review') {
            ui.quarterlySlideOpen = true;
            audio.playChime('select');
            renderAll();
          } else if (state.phase === 'kickoff') {
            showToast('Conference Room · Board Reviews happen at the end of Q1, Q2, and Q3');
          } else {
            showToast(`Conference Room · Next Board Review & Upgrade Pick at end of Q${Math.min(3, state.quarter)}`);
          }
        }
      },
      onOpenUpgrades(deptId) {
        lastActivityMs = performance.now();
        if (isQuarterBlocking()) return;
        if (state.phase !== 'kickoff' && state.phase !== 'quarterly_review') {
          showToast('Upgrades are chosen during Quarterly Board Reviews!');
          return;
        }
        ui.selectedStaffId = null;
        ui.activeModal = 'tech_tree';
        ui.techTreeRoom = deptId;
        audio.playChime('select');
        renderAll();
      },
      onSelectStaff(staffId) {
        lastActivityMs = performance.now();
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
        lastActivityMs = performance.now();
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
        lastActivityMs = performance.now();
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

  const overlays = createOverlays({
    overlayEl,
    planningBarEl,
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
          resetChatStream();
        }
        audio.playChime('select');
        renderAll();
      },
      onReplayKickoffTutorial() {
        closeModals();
        const msg = replayKickoffTutorial(ui.tutorial);
        if (msg) pushTutorialChat(msg);
        renderAll();
      },
      onCloseQuarterlySlide() {
        ui.quarterlySlideOpen = false;
        audio.playChime('select');
        const qMsg = getQuarterlyReviewCoaching(ui.tutorial, state.quarter);
        if (qMsg) pushTutorialChat(qMsg, { delayChimeMs: 120 });
        renderAll();
      },
      onOpenQuarterlySlide() {
        closeModals();
        ui.quarterlySlideOpen = true;
        audio.playChime('select');
        renderAll();
      },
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
        const res = sendAction({ type: 'BUY_TECH', nodeId });
        if (!res.events.some((e) => e.type === 'ACTION_REJECTED')) {
          closeModals();
          renderAll();
        }
      },
      onChooseIncidentOption(optionId) {
        sendAction({ type: 'CHOOSE_INCIDENT_OPTION', optionId });
      },
      async onOpenScores() {
        await openScoresModal();
      },
      onCloseScores() {
        ui.showScoresModal = false;
        renderAll();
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
        closeModals();
        ui.selectedStaffId = null;
        ui.hoveredRoomId = null;
        ui.quarterlySlideOpen = false;
        ui.lastRunSpeed = 1;
        ui.quarterTransition = null;
        ui.lastSubmitMeta = null;
        clearTutorialChimeTimer();
        resetTutorialForRun(ui.tutorial);
        submittedRunId = null;
    ui.lastSubmitMeta = null;
        lastActivityMs = performance.now();
        ui.seedSource = 'random';
        const res = dispatch(state, { type: 'RESTART', seed: nextSeed() });
        state = res.state;
        resetChatStream();
        handleEvents(res.events);
        renderAll();
      }
    }
  });

  function renderQuarterBanner() {
    if (!quarterBannerEl) return;
    const qt = ui.quarterTransition;
    if (!qt || qt.stage !== 'banner') {
      quarterBannerEl.classList.add('hidden');
      lastBannerKey = '';
      return;
    }
    const key = `${qt.quarter}|${qt.isVictory ? 1 : 0}|${qt.missed ? 1 : 0}`;
    if (key === lastBannerKey) {
      quarterBannerEl.classList.remove('hidden');
      return;
    }
    lastBannerKey = key;
    quarterBannerEl.textContent = '';

    let modCls = 'is-celebrate';
    let badgeText = 'Board Review';
    let titleText = `🎉 End of Quarter ${qt.quarter}`;
    let subText = 'Target met! Team heading to the Conference Room…';
    if (qt.isVictory) {
      modCls = 'is-victory';
      badgeText = 'FY26 Complete';
      titleText = '🎉 End of Quarter 4 · FY26 Complete!';
      subText = 'Team gathering in the Conference Room for Year-End Valuation…';
    } else if (qt.missed) {
      modCls = 'is-missed';
      badgeText = 'Board Review';
      titleText = `End of Quarter ${qt.quarter}`;
      subText = 'Team heading to the Conference Room for Board Review…';
    }

    quarterBannerEl.className = `quarter-banner ${modCls}`;
    const badge = document.createElement('span');
    badge.className = 'quarter-banner-badge';
    badge.textContent = badgeText;
    const title = document.createElement('div');
    title.className = 'quarter-banner-title';
    title.textContent = titleText;
    const sub = document.createElement('div');
    sub.className = 'quarter-banner-sub';
    sub.textContent = subText;
    const skip = document.createElement('div');
    skip.className = 'quarter-banner-skip';
    skip.textContent = 'Click to skip';
    quarterBannerEl.append(badge, title, sub, skip);
  }

  if (quarterBannerEl) {
    quarterBannerEl.addEventListener('click', (e) => {
      e.stopPropagation();
      skipQuarterTransition();
    });
    quarterBannerEl.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        e.stopPropagation();
        skipQuarterTransition();
      }
    });
  }

  function renderProfileCard() {
    if (ui.confirmDecommId && ui.confirmDecommId !== ui.selectedStaffId) ui.confirmDecommId = null;
    if (isQuarterBlocking()) {
      profileCardEl.classList.add('hidden');
      lastProfileKey = '';
      return;
    }
    const activeId = ui.selectedStaffId;
    if (!activeId) {
      profileCardEl.classList.add('hidden');
      lastProfileKey = '';
      return;
    }
    const u = state.staff.find((s) => s.id === activeId);
    if (!u) {
      ui.selectedStaffId = null;
      ui.hoveredRoomId = null;
      profileCardEl.classList.add('hidden');
      lastProfileKey = '';
      return;
    }

    const isQueuedPaused = Boolean(u.targetRoom && (u.transitProgress || 0) <= 0 && (u.queuedWhilePaused || state.speed === 0));
    const anchorRoom = (!u.targetRoom && u.room in DEPT_NAMES)
      ? u.room
      : (isQueuedPaused && u.originRoom in DEPT_NAMES)
        ? u.originRoom
        : 'hallway';
    const isAgent = u.kind === 'agent';
    const occKey = ['dev', 'sec', 'infra', 'cx'].map((d) => getRoomOccupancy(d)).join(',');
    const skillsKey = isAgent
      ? `${u.skill.toFixed(2)}:${u.lastDriftDelta || 0}`
      : ['dev', 'sec', 'infra', 'cx'].map((d) => `${(u.skills?.[d] ?? 0).toFixed(2)}:${(u.initialSkills?.[d] ?? 0).toFixed(2)}`).join(',');
    const key = `exp|${u.id}|${anchorRoom}|${u.room}|${u.targetRoom || ''}|${u.originRoom || ''}|${isQueuedPaused ? 1 : 0}|${occKey}|${skillsKey}|${Math.round(u.burnout || 0)}`;
    if (key === lastProfileKey) {
      for (const btn of profileCardEl.querySelectorAll('.profile-dept-row')) {
        btn.classList.toggle('is-hovered', btn.getAttribute('data-skill-dept') === ui.hoveredRoomId);
      }
      return;
    }
    lastProfileKey = key;

    const doorAwayCls = (isQueuedPaused && anchorRoom in DEPT_NAMES) ? ' is-door-away' : '';
    profileCardEl.className = `profile-card pos-${anchorRoom}${doorAwayCls} is-expanded`;
    profileCardEl.textContent = '';

    const head = document.createElement('div');
    head.className = 'profile-head';
    const av = document.createElement('div');
    av.className = 'profile-avatar-box';
    av.appendChild(renderUnitAvatarSvg(u));
    const ident = document.createElement('div');
    ident.className = 'profile-ident';
    const nm = document.createElement('div');
    nm.className = 'profile-name';
    nm.textContent = u.name;
    const ttl = document.createElement('div');
    ttl.className = 'profile-title';
    ttl.textContent = u.title || (isAgent ? 'Autonomous AI Agent' : 'Team Member');
    ident.append(nm, ttl);
    head.append(av, ident);

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'profile-close';
    closeBtn.setAttribute('aria-label', 'Close profile card');
    closeBtn.setAttribute('data-testid', 'profile-close');
    closeBtn.textContent = '✕';
    closeBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      ui.selectedStaffId = null;
      ui.hoveredRoomId = null;
      renderAll();
    });
    head.appendChild(closeBtn);
    profileCardEl.appendChild(head);

    const tags = document.createElement('div');
    tags.className = 'profile-tags tabular';
    if (isAgent) {
      const drift = u.lastDriftDelta || 0;
      const riskChip = document.createElement('span');
      riskChip.className = 'delta-chip is-bad';
      riskChip.textContent = `-${u.aiRiskPerMonth} Sec/mo`;
      const noBuild = document.createElement('span');
      noBuild.className = 'delta-chip is-warn';
      noBuild.textContent = 'No Tech Build';
      tags.append(riskChip, noBuild);
      if (drift !== 0) {
        const dChip = document.createElement('span');
        dChip.className = `delta-chip ${drift > 0 ? 'is-good' : 'is-bad'}`;
        dChip.textContent = `${drift > 0 ? '↑+' : '↓'}${drift.toFixed(2)}× drift`;
        tags.appendChild(dChip);
      }
    } else {
      const buildChip = document.createElement('span');
      buildChip.className = 'delta-chip is-good';
      buildChip.textContent = 'Builds · +0.08×/mo';
      tags.appendChild(buildChip);
      const bo = u.burnout || 0;
      if (bo > 50) {
        const bChip = document.createElement('span');
        bChip.className = bo >= 75 ? 'delta-chip is-bad' : 'delta-chip is-warn';
        bChip.textContent = bo >= 75
          ? `🔥 Burnout ${Math.round(bo)}% · 100% = Resigns!`
          : `Burnout ${Math.round(bo)}%`;
        tags.appendChild(bChip);
      }
    }
    profileCardEl.appendChild(tags);

    if (u.targetRoom) {
      const banner = document.createElement('div');
      banner.className = 'profile-move-banner';
      banner.setAttribute('data-testid', 'profile-move-banner');
      banner.textContent = `${isQueuedPaused ? 'Queued' : 'Moving'} → ${DEPT_NAMES[u.targetRoom] || u.targetRoom}`;
      profileCardEl.appendChild(banner);
    }

    const list = document.createElement('div');
    list.className = 'profile-dept-list tabular';
    for (const d of ['dev', 'sec', 'infra', 'cx']) {
      const isCurrent = u.room === d && !u.targetRoom;
      const isQueuedTarget = Boolean(u.targetRoom) && u.targetRoom === d;
      const isOriginRoom = Boolean(u.targetRoom) && (u.originRoom || u.room) === d;
      const occ = getRoomOccupancy(d);
      const isFull = occ >= ROOM_CAPACITY && !isCurrent && !isQueuedTarget;
      const isHov = ui.hoveredRoomId === d;

      const row = document.createElement('button');
      row.type = 'button';
      row.disabled = isFull;
      row.setAttribute('data-testid', `profile-move-${d}`);
      row.className = `profile-dept-row${isCurrent ? ' is-current' : ''}${isQueuedTarget ? ' is-queued-target' : ''}${isOriginRoom ? ' is-origin-cancel' : ''}${isFull ? ' is-full' : ''}${isHov ? ' is-hovered' : ''}`;
      row.setAttribute('data-skill-dept', d);

      const dLabel = document.createElement('span');
      if (isCurrent) dLabel.textContent = `● ${DEPT_NAMES[d]}`;
      else if (isQueuedTarget) dLabel.textContent = `→ ${DEPT_NAMES[d]}`;
      else if (isOriginRoom) dLabel.textContent = `↩ Stay in ${DEPT_SHORT[d] || DEPT_NAMES[d]} (Cancel)`;
      else dLabel.textContent = DEPT_NAMES[d];

      const valWrap = document.createElement('span');
      valWrap.className = 'profile-skill-val';
      if (isQueuedTarget) {
        const qb = document.createElement('span');
        qb.className = 'queued-badge';
        qb.textContent = isQueuedPaused ? '→ Queued' : '→ En Route';
        valWrap.appendChild(qb);
      } else if (isFull) {
        const fb = document.createElement('span');
        fb.className = 'full-badge';
        fb.textContent = `Full ${ROOM_CAPACITY}/${ROOM_CAPACITY}`;
        valWrap.appendChild(fb);
      }
      const curSkill = getUnitSkill(u, d);
      valWrap.appendChild(document.createTextNode(`${curSkill.toFixed(2)}×`));
      if (!isAgent && u.initialSkills && typeof u.initialSkills[d] === 'number') {
        const delta = curSkill - u.initialSkills[d];
        if (delta >= 0.01) {
          const g = document.createElement('span');
          g.className = 'growth-tag';
          g.textContent = `+${delta.toFixed(2)}×`;
          valWrap.appendChild(g);
        }
      }

      row.append(dLabel, valWrap);
      row.addEventListener('pointerenter', () => {
        if (ui.hoveredRoomId !== d) { ui.hoveredRoomId = d; renderAll(); }
      });
      row.addEventListener('pointerleave', () => {
        if (ui.hoveredRoomId === d) { ui.hoveredRoomId = null; renderAll(); }
      });
      row.addEventListener('click', (e) => {
        e.stopPropagation();
        if (isCurrent || isQueuedTarget) {
          ui.selectedStaffId = null;
          ui.hoveredRoomId = null;
          renderAll();
        } else if (isFull) {
          showToast(`${DEPT_NAMES[d] || d} is already full (${ROOM_CAPACITY}/${ROOM_CAPACITY} stations)!`);
        } else {
          const id = u.id;
          ui.selectedStaffId = null;
          ui.hoveredRoomId = null;
          sendAction({ type: 'MOVE_STAFF', staffId: id, targetRoom: d });
        }
      });
      list.appendChild(row);
    }
    profileCardEl.appendChild(list);

    if (isAgent) {
      const db = document.createElement('button');
      db.type = 'button';
      db.className = 'profile-decomm-btn';
      db.setAttribute('data-testid', 'profile-decomm');
      const baseLabel = `Decommission (-${formatMoney(u.monthlyCompute)} fee · saves ${formatMoney(u.monthlyCompute)}/mo)`;
      const confirmLabel = `Confirm Decommission (-${formatMoney(u.monthlyCompute)})?`;
      const alreadyConfirming = ui.confirmDecommId === u.id;
      db.textContent = alreadyConfirming ? confirmLabel : baseLabel;
      db.classList.toggle('is-confirming', alreadyConfirming);
      db.addEventListener('click', (e) => {
        e.stopPropagation();
        const id = u.id;
        if (ui.confirmDecommId !== id) {
          ui.confirmDecommId = id;
          db.textContent = confirmLabel;
          db.classList.add('is-confirming');
          return;
        }
        ui.confirmDecommId = null;
        ui.selectedStaffId = null;
        ui.hoveredRoomId = null;
        sendAction({ type: 'DECOMMISSION_AGENT', agentId: id });
      });
      profileCardEl.appendChild(db);
    } else {
      const hint = document.createElement('div');
      hint.className = 'profile-hint';
      hint.textContent = u.targetRoom
        ? 'Tap origin to cancel · Tap any room to redirect'
        : 'Tap any room to move';
      profileCardEl.appendChild(hint);
    }
  }

  function renderMenu() {
    report.renderMenu({
      open: ui.menuOpen,
      darkTheme: ui.darkTheme,
      muted: audio.isMuted(),
      autoResume: Boolean(state.settings?.autoResumeIncidents),
      reduceMotion: ui.reduceMotion,
      tutorialEnabled: ui.tutorial.enabled
    });
  }

  function buildPreviewInfo() {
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

  function updateOfficeTip() {
    if (!officeTipEl) return;
    const planningBarShowing = state.phase === 'kickoff'
      || state.phase === 'quarterly_review'
      || (state.phase === 'running' && state.speed === 0);
    officeTipEl.classList.toggle('hidden', planningBarShowing);
    if (state.phase === 'kickoff') {
      officeTipEl.textContent = 'Kickoff: Hire in HR/AI Lab · Click rooms for Q1 upgrades · Press ▶ 1x / 2x to start';
    } else if (state.phase === 'quarterly_review') {
      officeTipEl.textContent = 'Quarterly Review: Click any room to choose its next upgrade, then press ▶ 1x / 2x to start';
    } else {
      officeTipEl.textContent = 'Click HR or AI Lab to hire · Click any person or bot to move · 1.0× holds room score steady';
    }
  }

  function renderAll(dtVisual = 0) {
    const selectedPreview = ui.selectedStaffId
      ? getPreview(state, { type: 'SELECT_STAFF', staffId: ui.selectedStaffId })
      : null;
    const activeCue = resolveActiveCue(state, { tutorialEnabled: ui.tutorial.enabled });
    const wantGather = computeWantGather();
    const blockingQuarter = isQuarterBlocking();
    const victoryReportReady = !ui.quarterTransition || !ui.quarterTransition.isVictory || ui.quarterTransition.stage === 'ready';

    const speedLocked = isSpeedControlLocked();
    const expandTeamChat = state.phase === 'kickoff' && Boolean(ui.tutorial.kickoffExpanded);
    const tutorialPrompt = getKickoffPromptState(ui.tutorial, state.phase);
    updateOfficeTip();
    report.update(state, buildPreviewInfo(), {
      speedLocked,
      canStartQuarter: (state.phase === 'kickoff' || state.phase === 'quarterly_review') && !speedLocked,
      chatFeed,
      expandTeamChat,
      tutorialPrompt
    });
    renderMenu();
    renderQuarterBanner();
    renderProfileCard();
    floorplan.update(state, {
      selectedStaffId: ui.selectedStaffId,
      selectedPreview,
      hoveredRoomId: ui.hoveredRoomId,
      activeCue,
      wantGather,
      hideReviewPicks: blockingQuarter,
      darkTheme: ui.darkTheme,
      reduceMotion: ui.reduceMotion,
      dtVisual
    });
    const modalWasOpen = !overlayEl.classList.contains('hidden');
    const focusBeforeRender = document.activeElement;
    overlays.render({
      state,
      activeModal: ui.activeModal,
      techTreeRoom: ui.techTreeRoom,
      quarterlySlideOpen: ui.quarterlySlideOpen,
      tutorialEnabled: ui.tutorial.enabled,
      tutorialAutoPause: ui.tutorial.autoPauseReason,
      victoryReportReady,
      hidePlanningBar: blockingQuarter,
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
    syncModalInert(modalWasOpen, focusBeforeRender);
  }

  function syncModalInert(modalWasOpen, focusBeforeRender) {
    const modalOpen = !overlayEl.classList.contains('hidden');
    const stageEl = document.querySelector('.office-stage');
    const sidebarRegionEl = document.querySelector('.report-sidebar');
    // Quarterly status slide sits over the lower office only and the sidebar's ▶ Start controls must stay usable.
    const sidebarBlocked = modalOpen && !overlayEl.classList.contains('is-quarterly');
    if (stageEl) stageEl.inert = modalOpen;
    if (sidebarRegionEl) sidebarRegionEl.inert = sidebarBlocked;
    if (modalOpen && !modalWasOpen) {
      lastFocusedBeforeModal = focusBeforeRender && focusBeforeRender !== document.body ? focusBeforeRender : null;
    } else if (!modalOpen && modalWasOpen) {
      const target = lastFocusedBeforeModal;
      lastFocusedBeforeModal = null;
      if (target && target.isConnected && typeof target.focus === 'function' && !target.closest('[inert]')) {
        target.focus();
      }
    }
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
      ui.hoveredRoomId = null;
      renderAll();
      return;
    }
    if (e.metaKey || e.ctrlKey || e.altKey) {
      return;
    }
    const target = e.target;
    if (target && target.closest && target.closest('input, textarea, select, [contenteditable="true"]')) {
      return;
    }
    const overlayBlocksKeys = isSpeedControlLocked() || ui.menuOpen || ui.activeModal !== 'none';
    if (overlayBlocksKeys) {
      return;
    }
    if (e.code === 'Space') {
      if (target && target.closest && target.closest('button, a, [role="button"], [role="menuitem"], [role="menuitemcheckbox"]')) {
        return;
      }
      if (state.phase === 'running') {
        e.preventDefault();
        if (state.speed > 0) {
          ui.lastRunSpeed = state.speed === 2 ? 2 : 1;
          sendAction({ type: 'SET_SPEED', speed: 0 });
        } else {
          ui.tutorial.autoPauseReason = null;
          sendAction({ type: 'SET_SPEED', speed: ui.lastRunSpeed || 1 });
        }
      }
      return;
    }
    if (e.key === '1' || e.key === '2') {
      if (state.phase === 'running') {
        const spd = e.key === '2' ? 2 : 1;
        ui.lastRunSpeed = spd;
        ui.tutorial.autoPauseReason = null;
        sendAction({ type: 'SET_SPEED', speed: spd });
      }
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

    const qtStage = ui.quarterTransition?.stage;
    const qtActive = qtStage === 'banner' || qtStage === 'gathering';

    if (state.phase === 'running' && state.speed > 0) {
      const res = step(state, dt);
      state = res.state;
      syncEngineMemosToChat();
      handleEvents(res.events);
      advanceQuarterTransition(dt);
      const crisisActive = (state.pendingAlerts || []).length > 0 || Boolean(ui.tutorial.autoPauseReason);
      if (state.phase === 'running' && state.speed > 0 && !crisisActive) {
        idleChatSec += realDt;
        if (idleChatSec >= BARK_INTERVAL_SEC) {
          triggerIdleBark();
        }
      }
      renderAll(dt);
      if (ui.quarterTransition?.stage === 'gathering' && floorplan.isGathered()) {
        advanceQuarterTransition(0);
        renderAll(0);
      }
    } else if (qtActive || floorplan.isGatheringActive()) {
      if (ui.quarterTransition?.stage === 'gathering') {
        renderAll(dt);
        if (advanceQuarterTransition(dt)) renderAll(0);
      } else {
        advanceQuarterTransition(dt);
        renderAll(dt);
        if (ui.quarterTransition?.stage === 'gathering' && floorplan.isGathered()) {
          advanceQuarterTransition(0);
          renderAll(0);
        }
      }
    } else if ((state.phase === 'victory' || state.phase === 'defeat') && !ui.showScoresModal) {
      if (nowMs - lastActivityMs > IDLE_RESET_MS) {
        lastActivityMs = nowMs;
        closeModals();
        ui.selectedStaffId = null;
        ui.hoveredRoomId = null;
        ui.quarterlySlideOpen = false;
        ui.tutorial = createTutorialState({ enabled: true });
        ui.lastRunSpeed = 1;
        ui.quarterTransition = null;
        ui.lastSubmitMeta = null;
        clearTutorialChimeTimer();
        submittedRunId = null;
    ui.lastSubmitMeta = null;
        ui.seedSource = 'random';
        state = createGame(data, { seed: nextSeed() });
        resetChatStream();
        renderAll(dt);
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

  resetChatStream();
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
