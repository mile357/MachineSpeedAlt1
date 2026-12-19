/**
 * Machine Speed — Unified Connected 7-Room Fauxel-Art Building Bootstrap (main.js)
 */

import { createGame, step, dispatch, getPreview, getRunSummary } from './engine/sim.js';
import { LocalLeaderboardStore } from './services/leaderboard.js';
import { AudioEngine } from './services/audio.js';
import { createQuarterlyReport, formatMoney } from './ui/topStrip.js';
import { createOfficeFloorplan, renderUnitAvatarSvg, getUnitSkill } from './ui/floorplan.js';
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
  ALERT_ADDED: 'alert',
  BLUE_OPTION_USED: 'blue_option',
  EVENT_CLEARED: 'cleared',
  QUARTERLY_REVIEW_STARTED: 'quarter',
  QUARTER_STARTED: 'select',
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
    hoveredRoomId: null,
    activeModal: 'none',       // 'none' | 'hr' | 'ai_lab' | 'tech_tree'
    techTreeRoom: null,
    kickoffIntroOpen: true,
    quarterlySlideOpen: true,
    menuOpen: false,
    showScoresModal: false,
    darkTheme: safeStorageGet(THEME_KEY) === 'dark',
    reduceMotion: safeStorageGet(MOTION_KEY) === 'true'
      || (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches)
  };

  let lastProfileKey = '';
  let memoTimer = null;
  let lastFrameMs = performance.now();
  let lastActivityMs = performance.now();
  let submittedRunId = null;

  const sidebarEl = document.getElementById('quarterly-sidebar');
  const menuEl = document.getElementById('menu-popover');
  const buildingSvgEl = document.getElementById('building-svg');
  const officeTipEl = document.getElementById('office-tip');
  const planningBarEl = document.getElementById('planning-bar');
  const profileCardEl = document.getElementById('unit-profile-card');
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
      else if (ev.type === 'TECH_COMPLETED') showToast(`✓ ${ev.shortName || ev.name || 'Upgrade'} is now live!`);
      else if (ev.type === 'TECH_PAUSED' && ev.reason === 'needs_human') showToast(`⚠ ${ev.shortName || 'Upgrade'} paused — send a Human to build!`);
      else if (ev.type === 'AGENT_DRIFTED' && ev.message) showToast(ev.message);

      if (ev.type === 'KICKOFF_STARTED') {
        ui.kickoffIntroOpen = true;
        ui.selectedStaffId = null;
        ui.hoveredRoomId = null;
        closeModals();
      }
      if (ev.type === 'QUARTERLY_REVIEW_STARTED') {
        ui.quarterlySlideOpen = true;
        ui.selectedStaffId = null;
        ui.hoveredRoomId = null;
        closeModals();
      }
      if (ev.type === 'ALERT_OPENED') {
        ui.selectedStaffId = null;
        ui.hoveredRoomId = null;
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
          return;
        }
        if (state.phase === 'kickoff' || state.phase === 'quarterly_review' || state.phase === 'incident_call') {
          return;
        }
        sendAction({ type: 'SET_SPEED', speed });
      },
      onOpenAlert(alertId) {
        lastActivityMs = performance.now();
        ui.menuOpen = false;
        ui.selectedStaffId = null;
        ui.hoveredRoomId = null;
        closeModals();
        sendAction({ type: 'OPEN_ALERT', alertId });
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
        ui.kickoffIntroOpen = true;
        ui.quarterlySlideOpen = true;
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
          if (state.phase === 'quarterly_review') {
            ui.quarterlySlideOpen = true;
            audio.playChime('select');
            renderAll();
          } else if (state.phase === 'kickoff') {
            ui.kickoffIntroOpen = true;
            audio.playChime('select');
            renderAll();
          } else {
            showToast(`Conference Room · Next Board Review & Upgrade Pick at end of Q${Math.min(3, state.quarter)}`);
          }
        }
      },
      onOpenUpgrades(deptId) {
        lastActivityMs = performance.now();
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
        ui.hoveredRoomId = null;
        if (ui.selectedStaffId === staffId) {
          ui.selectedStaffId = null;
        } else {
          ui.selectedStaffId = staffId;
          audio.playChime('select');
        }
        renderAll();
      },
      onHoverRoom(roomId) {
        if (ui.hoveredRoomId === roomId) return;
        ui.hoveredRoomId = roomId;
        renderAll();
      },
      onRoomClick(deptId) {
        lastActivityMs = performance.now();
        if (ui.selectedStaffId) {
          const staffId = ui.selectedStaffId;
          ui.selectedStaffId = null;
          ui.hoveredRoomId = null;
          sendAction({ type: 'MOVE_STAFF', staffId, targetRoom: deptId });
        }
      },
      onEventBarClick(deptId) {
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
      }
    }
  });

  const overlays = createOverlays({
    overlayEl,
    tacticalEl,
    planningBarEl,
    data,
    callbacks: {
      onStartGame() {
        audio.playChime('select');
        requestWakeLock();
        sendAction({ type: 'START_GAME' });
      },
      onCloseKickoffIntro() {
        ui.kickoffIntroOpen = false;
        audio.playChime('select');
        renderAll();
      },
      onOpenKickoffIntro() {
        closeModals();
        ui.kickoffIntroOpen = true;
        audio.playChime('select');
        renderAll();
      },
      onCloseQuarterlySlide() {
        ui.quarterlySlideOpen = false;
        audio.playChime('select');
        renderAll();
      },
      onOpenQuarterlySlide() {
        closeModals();
        ui.quarterlySlideOpen = true;
        audio.playChime('select');
        renderAll();
      },
      onStartQuarter() {
        closeModals();
        ui.selectedStaffId = null;
        ui.kickoffIntroOpen = false;
        ui.quarterlySlideOpen = false;
        sendAction({ type: 'START_QUARTER', speed: 1 });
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
        ui.kickoffIntroOpen = true;
        ui.quarterlySlideOpen = true;
        submittedRunId = null;
        sendAction({ type: 'RESTART', seed: nextSeed() });
      }
    }
  });

  const DEPT_NAMES = {
    dev: 'Product / Dev',
    sec: 'Security',
    infra: 'Servers & Cloud',
    cx: 'Help Desk'
  };

  function renderProfileCard() {
    if (!ui.selectedStaffId) {
      profileCardEl.classList.add('hidden');
      lastProfileKey = '';
      return;
    }
    const u = state.staff.find((s) => s.id === ui.selectedStaffId);
    if (!u) {
      ui.selectedStaffId = null;
      ui.hoveredRoomId = null;
      profileCardEl.classList.add('hidden');
      lastProfileKey = '';
      return;
    }

    const posKey = (!u.targetRoom && u.room in DEPT_NAMES) ? u.room : 'hallway';
    const isAgent = u.kind === 'agent';
    const skillsKey = isAgent
      ? `${u.skill.toFixed(2)}:${u.lastDriftDelta || 0}`
      : ['dev', 'sec', 'infra', 'cx'].map((d) => `${(u.skills?.[d] ?? 0).toFixed(2)}:${(u.initialSkills?.[d] ?? 0).toFixed(2)}`).join(',');
    const key = `${u.id}|${posKey}|${skillsKey}|${Math.round(u.burnout || 0)}`;
    if (key === lastProfileKey) {
      for (const btn of profileCardEl.querySelectorAll('.profile-dept-row')) {
        btn.classList.toggle('is-hovered', btn.getAttribute('data-skill-dept') === ui.hoveredRoomId);
      }
      return;
    }
    lastProfileKey = key;

    profileCardEl.className = `profile-card pos-${posKey}`;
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
    head.append(av, ident, closeBtn);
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

    const list = document.createElement('div');
    list.className = 'profile-dept-list tabular';
    for (const d of ['dev', 'sec', 'infra', 'cx']) {
      const row = document.createElement('button');
      row.type = 'button';
      const isCurrent = u.room === d && !u.targetRoom;
      const isHov = ui.hoveredRoomId === d;
      row.className = `profile-dept-row${isCurrent ? ' is-current' : ''}${isHov ? ' is-hovered' : ''}`;
      row.setAttribute('data-skill-dept', d);
      row.setAttribute('data-testid', `profile-move-${d}`);

      const dLabel = document.createElement('span');
      dLabel.textContent = isCurrent ? `● ${DEPT_NAMES[d]}` : DEPT_NAMES[d];

      const valWrap = document.createElement('span');
      valWrap.className = 'profile-skill-val';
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
        if (isCurrent) {
          ui.selectedStaffId = null;
          ui.hoveredRoomId = null;
          renderAll();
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
      db.textContent = `Decommission (${formatMoney(u.monthlyCompute)}/mo saved)`;
      db.addEventListener('click', (e) => {
        e.stopPropagation();
        const id = u.id;
        ui.selectedStaffId = null;
        ui.hoveredRoomId = null;
        sendAction({ type: 'DECOMMISSION_AGENT', agentId: id });
      });
      profileCardEl.appendChild(db);
    } else {
      const hint = document.createElement('div');
      hint.className = 'profile-hint';
      hint.textContent = 'Hover or click any room to move';
      profileCardEl.appendChild(hint);
    }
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
        label: `Moving ${u.name} · ${u.kind === 'agent' ? 'Bot (Trait only)' : 'Human (Trait + Upgrade Speed)'}`
      };
    }
    return null;
  }

  function updateOfficeTip() {
    if (!officeTipEl) return;
    if (state.phase === 'kickoff') {
      officeTipEl.textContent = 'Kickoff: Hire in HR/AI Lab · Click any room to pick Q1 upgrades · Click people to arrange';
    } else if (state.phase === 'quarterly_review') {
      officeTipEl.textContent = 'Quarterly Review: Click any room to choose its next upgrade, then click ▶ Start Quarter';
    } else {
      officeTipEl.textContent = 'Click HR or AI Lab to hire · Click any person or bot to move · 1.0× holds room score steady';
    }
  }

  function renderAll(dtVisual = 0) {
    const selectedPreview = ui.selectedStaffId
      ? getPreview(state, { type: 'SELECT_STAFF', staffId: ui.selectedStaffId })
      : null;
    const activeCue = resolveActiveCue(state);

    updateOfficeTip();
    report.update(state, buildPreviewInfo());
    renderMenu();
    renderProfileCard();
    floorplan.update(state, {
      selectedStaffId: ui.selectedStaffId,
      selectedPreview,
      hoveredRoomId: ui.hoveredRoomId,
      activeCue,
      darkTheme: ui.darkTheme,
      reduceMotion: ui.reduceMotion,
      dtVisual
    });
    overlays.render({
      state,
      activeModal: ui.activeModal,
      techTreeRoom: ui.techTreeRoom,
      kickoffIntroOpen: ui.kickoffIntroOpen,
      quarterlySlideOpen: ui.quarterlySlideOpen,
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
      ui.hoveredRoomId = null;
      renderAll();
      return;
    }
    if (e.code === 'Space' && !e.target.closest('button')) {
      e.preventDefault();
      if (state.phase === 'running') {
        sendAction({ type: 'SET_SPEED', speed: state.speed === 0 ? 1 : 0 });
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
        ui.kickoffIntroOpen = true;
        ui.quarterlySlideOpen = true;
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
