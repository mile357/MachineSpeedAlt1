/**
 * Overlays Controller (overlays.js) — Gameplay Refinements Iteration 1
 * Anchored OVER the Left Living Office Stage so the right-hand Quarterly Report stays 100% visible!
 * Handles:
 *   - Title Screen (with Show Tutorial Messages toggle)
 *   - Live Kickoff & Paused Planning Bar (with CEO Tips replay / Status Report reopen)
 *   - Quarterly Status Report Slide (tracking, profit drivers, past-quarter budget breakdown)
 *     & Live Quarterly Upgrade Planning Bar
 *   - Per-Room Master Upgrade List (with technical prerequisites & Human build-speed estimates)
 *   - HR Hiring Clipboard & AI Lab Agent Foundry
 *   - Incident Step-1 Call (ambiguous response modal), Year-End Report Card, Local High Scores
 */

import { formatMoney } from './topStrip.js';
import { renderUnitAvatarSvg } from './floorplan.js';

const SVG_NS = 'http://www.w3.org/2000/svg';

function svgEl(tag, attrs = {}, parent = null) {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v !== null && v !== undefined) node.setAttribute(k, String(v));
  }
  if (parent) parent.appendChild(node);
  return node;
}

const DEPT_LABEL = {
  dev: 'Dev',
  sec: 'Security',
  infra: 'Servers',
  cx: 'Support'
};

const DEPT_FULL = {
  dev: 'Product / Dev',
  sec: 'Security',
  infra: 'Servers & Cloud',
  cx: 'Help Desk'
};

const DEPTS = ['dev', 'sec', 'infra', 'cx'];
const ROOM_CAPACITY = 6;

function getRoomOccupancy(state, deptId) {
  if (state.roomOccupancy && typeof state.roomOccupancy[deptId] === 'number') {
    return state.roomOccupancy[deptId];
  }
  return state.staff.filter((u) => (!u.targetRoom && u.room === deptId) || u.targetRoom === deptId).length;
}

export function createOverlays({ overlayEl, planningBarEl, data, callbacks }) {
  let lastRenderKey = '';
  let lastPlanKey = '';
  let prevMode = 'none';
  let confirmDecommAgentId = null;

  function focusFirstInteractive() {
    if (!overlayEl || overlayEl.contains(document.activeElement)) return;
    const target = overlayEl.querySelector('input:not([disabled]), .cta-primary:not([disabled]), .modal-close-btn')
      || overlayEl.querySelector('button:not([disabled])');
    if (target && typeof target.focus === 'function') target.focus();
  }

  function syncModalA11y(mode) {
    if (mode === 'none') {
      overlayEl.removeAttribute('aria-labelledby');
      return;
    }
    const titleEl = overlayEl.querySelector('.overlay-title');
    if (titleEl) {
      titleEl.id = 'overlay-modal-title';
      overlayEl.setAttribute('aria-labelledby', 'overlay-modal-title');
    } else {
      overlayEl.removeAttribute('aria-labelledby');
    }
  }

  function render({
    state,
    activeModal,
    techTreeRoom,
    quarterlySlideOpen,
    victoryReportReady = true,
    hidePlanningBar = false,
    showScoresModal,
    showSeedModal = false,
    pendingStartConfirm = null,
    leaderboardEntries,
    localLeaderboardEntries = [],
    leaderboardMode = 'local',
    scoresScope = 'local',
    lastSubmitMeta = null,
    playerHandle = '',
    personalBest,
    tutorialEnabled = true,
    tutorialAutoPause = null
  }) {
    if (!state) return;

    // 1. Unified Slim High-Contrast Paused / Planning Banner (sits above building, ZERO room overlap!)
    if (planningBarEl) {
      const inKickoff = state.phase === 'kickoff';
      const inReview = state.phase === 'quarterly_review';
      const isManualPause = state.phase === 'running' && state.speed === 0;
      if ((inKickoff || inReview || isManualPause) && !hidePlanningBar) {
        const queuedCount = DEPTS.filter((d) => (state.departments[d].deployments || []).length > 0).length;
        const doneQ = state.quarterlyResults?.[state.quarterlyResults.length - 1]?.quarter ?? Math.max(1, state.quarter - 1);
        const pKey = `${state.phase}|${state.speed}|${state.quarter}|${doneQ}|${queuedCount}|${state.staff.length}|${tutorialAutoPause || ''}`;
        planningBarEl.classList.remove('hidden');
        planningBarEl.classList.add('is-paused-banner');
        planningBarEl.classList.toggle('is-planning', inKickoff || inReview);
        if (pKey !== lastPlanKey) {
          lastPlanKey = pKey;
          planningBarEl.textContent = '';

          const info = document.createElement('div');
          info.className = 'planning-bar-info';
          const badge = makeEl('span', 'planning-badge is-paused-pill', '⏸ PAUSED');
          badge.setAttribute('data-testid', 'paused-banner-badge');
          let msgText;
          if (inKickoff) {
            msgText = `Q1 Kickoff · Hire & pick upgrades (${queuedCount}/4 rooms) · Press ▶ 1x / 2x to start`;
          } else if (inReview) {
            msgText = `Q${doneQ} Review · Pick Q${state.quarter} upgrades (${queuedCount}/4 active) · Press ▶ 1x / 2x to start`;
          } else if (isManualPause && tutorialAutoPause === 'first_incident') {
            msgText = 'CEO Tip · Click the red alert in Team Chat (bottom-right) to respond';
          } else if (isManualPause && tutorialAutoPause === 'first_poaching') {
            msgText = 'CEO Tip · Click the poaching alert in Team Chat (bottom-right) to respond';
          } else {
            msgText = 'Simulation Paused · Stage moves at doorways · Press ▶ 1x / 2x or Space to resume';
          }
          const msg = makeEl('span', 'planning-msg tabular', msgText);
          info.append(badge, msg);
          planningBarEl.appendChild(info);

          if (inKickoff || inReview) {
            const actions = document.createElement('div');
            actions.className = 'planning-bar-actions';

            const infoBtn = document.createElement('button');
            infoBtn.type = 'button';
            infoBtn.className = 'planning-sec-btn';
            infoBtn.setAttribute('data-testid', inKickoff ? 'btn-replay-tutorial' : 'btn-reopen-status');
            infoBtn.textContent = inKickoff ? '💬 CEO Tips' : '📊 Status Report';
            infoBtn.addEventListener('click', () => {
              if (inKickoff) callbacks.onReplayKickoffTutorial?.();
              else callbacks.onOpenQuarterlySlide();
            });

            actions.appendChild(infoBtn);
            planningBarEl.appendChild(actions);
          }
        }
      } else {
        planningBarEl.classList.add('hidden');
        planningBarEl.classList.remove('is-paused-banner', 'is-planning');
        lastPlanKey = '';
      }
    }

    // 2. Determine which overlay sits over the office
    let mode = 'none';
    if (showSeedModal) mode = 'seed';
    else if (showScoresModal) mode = 'scores';
    else if (state.phase === 'title') mode = 'title';
    else if (state.phase === 'incident_call' && state.activeIncident) mode = 'incident';
    else if (state.phase === 'defeat' || (state.phase === 'victory' && victoryReportReady)) mode = 'report';
    else if (pendingStartConfirm) mode = 'confirm_start';
    else if (activeModal === 'hr') mode = 'hr';
    else if (activeModal === 'ai_lab') mode = 'ai_lab';
    else if (activeModal === 'tech_tree' && techTreeRoom) mode = 'tech_tree';
    else if (state.phase === 'quarterly_review' && quarterlySlideOpen) mode = 'quarterly_status';

    if (mode === 'none') {
      overlayEl.classList.add('hidden');
      overlayEl.classList.remove('is-quarterly');
      overlayEl.textContent = '';
      overlayEl.removeAttribute('aria-labelledby');
      lastRenderKey = 'none';
      prevMode = 'none';
      confirmDecommAgentId = null;
      return;
    }

    const occKey = DEPTS.map((d) => getRoomOccupancy(state, d)).join(',');
    let dynamicPart = '';
    if (mode === 'hr') {
      dynamicPart = `${(state.hr?.candidates || []).map((c) => c.id).join(',')}:${state.hr?.refreshFee || 10000}:${Math.floor(state.treasury.cash / 1000)}:${occKey}`;
    } else if (mode === 'ai_lab') {
      const agents = state.staff.filter((u) => u.kind === 'agent');
      dynamicPart = `${agents.map((a) => `${a.id}:${a.room}:${a.skill.toFixed(2)}`).join(',')}:${Math.floor(state.treasury.cash / 1000)}:${occKey}`;
    } else if (mode === 'tech_tree') {
      const d = state.departments[techTreeRoom];
      const hSpeed = state.roomHumanMultipliers?.[techTreeRoom] ?? 0;
      dynamicPart = `${techTreeRoom}:${hSpeed.toFixed(2)}:${d.capexOwned.join(',')}:${d.deployments.map((x) => `${x.nodeId}:${x.status}:${Math.floor(x.progressSec)}`).join(',')}:${Math.floor(state.treasury.cash / 1000)}`;
    } else if (mode === 'incident') {
      const inc = state.activeIncident;
      if (inc?.kind === 'poaching') {
        const tgt = (state.staff || []).find((u) => u.id === inc.targetStaffId);
        const depId = tgt && !tgt.targetRoom ? state.departments[tgt.room]?.deployments?.[0]?.nodeId || '' : '';
        dynamicPart = `poach:${inc.targetStaffId || ''}:${tgt?.room || ''}:${tgt?.targetRoom || ''}:${Math.round(tgt?.burnout || 0)}:${depId}`;
      } else {
        dynamicPart = `sec:${Math.round(state.kpis?.securityPosture ?? 60)}`;
      }
    } else if (mode === 'confirm_start') {
      dynamicPart = `spd:${pendingStartConfirm?.speed || 1}:${Math.floor(state.treasury.cash / 1000)}:${occKey}`;
    } else if (mode === 'quarterly_status') {
      const lastQ = state.quarterlyResults?.[state.quarterlyResults.length - 1];
      dynamicPart = `${lastQ?.quarter || 0}:${lastQ?.actualProfit || 0}:${Math.floor(state.treasury.cash / 1000)}:${(state.kpiHistory || []).length}`;
    } else if (mode === 'scores') {
      dynamicPart = `scope:${scoresScope}:mode:${leaderboardMode}:loc:${(localLeaderboardEntries || []).length}`;
    } else if (mode === 'report') {
      dynamicPart = `sub:${lastSubmitMeta?.mode || ''}:${lastSubmitMeta?.rank ?? ''}:${lastSubmitMeta?.savedToShared ? 1 : 0}`;
    }

    const renderKey = `${mode}|${state.seed}|${state.phase}|${victoryReportReady ? 1 : 0}|${state.activeIncident?.id || ''}|${state.quarter}|${(leaderboardEntries || []).length}|${personalBest?.finalValuation || 0}|${mode === 'title' ? `${tutorialEnabled ? 1 : 0}:${leaderboardMode}` : ''}|${dynamicPart}`;
    if (renderKey === lastRenderKey) return;
    lastRenderKey = renderKey;

    overlayEl.classList.remove('hidden');
    overlayEl.classList.toggle('is-quarterly', mode === 'quarterly_status');
    overlayEl.textContent = '';
    if (mode !== 'ai_lab') confirmDecommAgentId = null;

    if (mode === 'seed') renderSeedModal();
    else if (mode === 'confirm_start') renderConfirmStartQuarter(state, pendingStartConfirm);
    else if (mode === 'title') renderTitle(state, personalBest, tutorialEnabled, playerHandle, leaderboardMode);
    else if (mode === 'hr') renderHrClipboard(state);
    else if (mode === 'ai_lab') renderAiLab(state);
    else if (mode === 'tech_tree') renderRoomUpgrades(state, techTreeRoom);
    else if (mode === 'incident') renderIncidentCall(state);
    else if (mode === 'quarterly_status') renderQuarterlyStatusSlide(state);
    else if (mode === 'report') renderReportCard(state, personalBest, leaderboardEntries, leaderboardMode, lastSubmitMeta);
    else if (mode === 'scores') renderScoresModal(leaderboardEntries, localLeaderboardEntries, leaderboardMode, scoresScope);

    syncModalA11y(mode);
    if (prevMode === 'none' || mode !== prevMode) focusFirstInteractive();
    prevMode = mode;
  }

  function makeModalHeader(eyebrowText, eyebrowCls, titleText, closeable = true, onClose = null) {
    const hdr = document.createElement('div');
    hdr.className = 'modal-header';
    const left = document.createElement('div');
    const eb = makeEl('span', `eyebrow ${eyebrowCls}`, eyebrowText);
    const h2 = makeEl('h2', 'overlay-title', titleText);
    left.append(eb, h2);
    hdr.appendChild(left);
    if (closeable) {
      const close = document.createElement('button');
      close.type = 'button';
      close.className = 'modal-close-btn';
      close.setAttribute('aria-label', 'Close dialog');
      close.setAttribute('data-testid', 'btn-modal-close');
      close.textContent = '✕';
      close.addEventListener('click', () => (onClose ? onClose() : callbacks.onCloseModal()));
      hdr.appendChild(close);
    }
    return hdr;
  }

  function renderTitle(state, personalBest, tutorialEnabled, playerHandle, leaderboardMode) {
    const card = document.createElement('div');
    card.className = 'overlay-card is-title';

    card.append(
      makeEl('span', 'eyebrow is-cobalt', 'Après Cyber · Park City, UT'),
      makeEl('h1', 'overlay-title title-wordmark', 'Machine Speed'),
      makeEl('p', 'overlay-body', 'You are CIO of AI Pets Co. Balance Humans & AI Bots, build quarterly tech upgrades, grow all four company scores, and survive FY26 crises.')
    );

    const handleRow = document.createElement('div');
    handleRow.className = 'title-handle-row';
    const handleLabel = document.createElement('label');
    handleLabel.className = 'title-handle-label';
    handleLabel.setAttribute('for', 'input-player-handle');
    handleLabel.textContent = leaderboardMode === 'conference' ? 'Leaderboard Callsign' : 'CIO Callsign';
    const handleInput = document.createElement('input');
    handleInput.id = 'input-player-handle';
    handleInput.type = 'text';
    handleInput.maxLength = 20;
    handleInput.autocomplete = 'off';
    handleInput.spellcheck = false;
    handleInput.placeholder = 'Optional handle (e.g. AlpineCIO)';
    handleInput.className = 'handle-input';
    handleInput.setAttribute('data-testid', 'input-player-handle');
    handleInput.value = playerHandle || '';
    handleInput.addEventListener('input', () => callbacks.onUpdatePlayerLabel?.(handleInput.value));
    handleRow.append(handleLabel, handleInput);
    card.appendChild(handleRow);

    const ctaRow = document.createElement('div');
    ctaRow.className = 'title-cta-row';

    const cta = document.createElement('button');
    cta.type = 'button';
    cta.className = 'cta-primary';
    cta.setAttribute('data-testid', 'btn-start');
    cta.textContent = 'Start FY26 Kickoff';
    cta.addEventListener('click', () => callbacks.onStartGame());

    const seedBtn = document.createElement('button');
    seedBtn.type = 'button';
    seedBtn.className = 'cta-secondary';
    seedBtn.setAttribute('data-testid', 'btn-specify-seed');
    seedBtn.textContent = 'Specify Seed';
    seedBtn.addEventListener('click', () => callbacks.onOpenSeedModal());

    ctaRow.append(cta, seedBtn);
    card.appendChild(ctaRow);

    const tutRow = document.createElement('div');
    tutRow.className = 'title-tutorial-row';
    const tutLabel = document.createElement('label');
    tutLabel.className = 'title-tutorial-label';
    tutLabel.setAttribute('data-testid', 'tutorial-toggle-label');
    const tutCheckbox = document.createElement('input');
    tutCheckbox.type = 'checkbox';
    tutCheckbox.className = 'title-tutorial-checkbox';
    tutCheckbox.setAttribute('data-testid', 'chk-show-tutorial');
    tutCheckbox.checked = Boolean(tutorialEnabled);
    tutCheckbox.addEventListener('change', () => callbacks.onToggleTutorialCheckbox?.(tutCheckbox.checked));
    const tutSpan = document.createElement('span');
    tutSpan.textContent = 'Show Tutorial Messages';
    tutLabel.append(tutCheckbox, tutSpan);
    tutRow.appendChild(tutLabel);
    card.appendChild(tutRow);

    const meta = document.createElement('div');
    meta.className = 'title-meta-row tabular';
    meta.appendChild(makeEl('span', '', `7-Room Office · Seed #${state.seed}`));
    meta.appendChild(makeEl('span', '', leaderboardMode === 'conference' ? 'Live Conference Board' : '4 Quarters · 12 Months'));
    if (personalBest?.finalValuation > 0) {
      meta.appendChild(makeEl('span', '', `Best: ${formatMoney(personalBest.finalValuation)}`));
    }
    card.appendChild(meta);
    overlayEl.appendChild(card);
  }

  // ── HR Hiring Clipboard ──
  function renderHrClipboard(state) {
    const card = document.createElement('div');
    card.className = 'overlay-card is-wide';
    card.appendChild(makeModalHeader('🧑‍💼 HR Office · Hiring Desk', 'is-cobalt', 'Meet 3 Candidates'));

    const subRow = document.createElement('div');
    subRow.className = 'report-actions';
    subRow.appendChild(makeEl('span', 'overlay-body', 'Humans grow skills (+0.08×/mo) in their room and build quarterly upgrades using their multiplier.'));
    const refreshFee = state.hr?.refreshFee || 10000;
    const refreshBtn = document.createElement('button');
    refreshBtn.type = 'button';
    refreshBtn.className = 'cta-secondary tabular';
    refreshBtn.setAttribute('data-testid', 'btn-refresh-candidates');
    refreshBtn.disabled = state.treasury.cash < refreshFee;
    refreshBtn.textContent = state.quarter < 4
      ? `↻ Refresh Candidates (${formatMoney(refreshFee)} · resets Q${Math.min(4, state.quarter + 1)})`
      : `↻ Refresh Candidates (${formatMoney(refreshFee)})`;
    refreshBtn.addEventListener('click', () => callbacks.onRefreshCandidates());
    subRow.appendChild(refreshBtn);
    card.appendChild(subRow);

    const grid = document.createElement('div');
    grid.className = 'hr-grid';

    for (const cand of (state.hr?.candidates || [])) {
      const c = document.createElement('div');
      c.className = 'cand-card';
      c.setAttribute('data-testid', `cand-${cand.id}`);

      const head = document.createElement('div');
      head.className = 'cand-head';
      const avatarBox = document.createElement('div');
      avatarBox.className = 'cand-avatar-box';
      avatarBox.setAttribute('aria-label', `${cand.name} avatar`);
      avatarBox.appendChild(renderUnitAvatarSvg(cand));
      const meta = document.createElement('div');
      meta.append(
        makeEl('div', 'cand-name', cand.name),
        makeEl('div', 'cand-role', cand.title)
      );
      head.append(avatarBox, meta);

      const bio = makeEl('div', 'cand-bio', cand.bio);

      const maxSkill = Math.max(...DEPTS.map((d) => cand.skills?.[d] || 0));
      const skillsDiv = document.createElement('div');
      skillsDiv.className = 'cand-skills tabular';
      for (const d of DEPTS) {
        const val = cand.skills?.[d] || 0.4;
        const sc = document.createElement('div');
        sc.className = `skill-chip${val >= maxSkill - 0.01 ? ' is-best' : ''}`;
        sc.append(makeEl('span', '', DEPT_LABEL[d]), makeEl('span', '', `${val.toFixed(2)}×`));
        skillsDiv.appendChild(sc);
      }

      const cost = makeEl('div', 'cand-cost tabular', `${formatMoney(cand.hireFee)} hire · ${formatMoney(cand.monthlySalary)}/mo`);
      const affordable = state.treasury.cash >= cand.hireFee;

      const assign = document.createElement('div');
      assign.className = 'dept-assign-row';
      for (const d of DEPTS) {
        const occ = getRoomOccupancy(state, d);
        const isFull = occ >= ROOM_CAPACITY;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'assign-btn';
        btn.disabled = !affordable || isFull;
        btn.setAttribute('data-testid', `hire-${cand.id}-${d}`);
        btn.textContent = isFull ? `${DEPT_LABEL[d]} (${ROOM_CAPACITY}/${ROOM_CAPACITY})` : `→ ${DEPT_LABEL[d]}`;
        btn.addEventListener('click', () => callbacks.onHireCandidate(cand.id, d));
        assign.appendChild(btn);
      }

      c.append(head, bio, skillsDiv, cost, assign);
      grid.appendChild(c);
    }

    card.appendChild(grid);
    overlayEl.appendChild(card);
  }

  // ── AI Lab Agent Foundry ──
  function renderAiLab(state) {
    const card = document.createElement('div');
    card.className = 'overlay-card is-wide';
    card.appendChild(makeModalHeader('🤖 AI Lab · Agent Foundry', 'is-amber', 'Deploy Autonomous AI Agents'));

    card.appendChild(makeEl('p', 'overlay-body', 'AI Agents add to a room\'s trait multiplier with zero burnout — but they do NOT build upgrades, continuously drag Security down, and drift randomly once per quarter.'));

    const grid = document.createElement('div');
    grid.className = 'agent-grid';
    for (const model of (data.agents?.models || [])) {
      const m = document.createElement('div');
      m.className = 'agent-card';
      const head = document.createElement('div');
      head.className = 'agent-head';
      head.append(
        makeEl('span', 'agent-name', `🤖 ${model.name}`),
        makeEl('span', 'delta-chip tabular', `${formatMoney(model.setupCost)} · ${formatMoney(model.monthlyCompute)}/mo`)
      );
      m.appendChild(head);
      m.appendChild(makeEl('div', 'cand-bio', model.description));

      const stats = document.createElement('div');
      stats.className = 'agent-stats tabular';
      stats.append(
        makeEl('span', 'delta-chip is-good', `${model.baseSkill.toFixed(2)}× trait`),
        makeEl('span', 'delta-chip is-bad', `-${model.aiRiskPerMonth} Sec/mo`),
        makeEl('span', 'delta-chip is-warn', `Drift ${model.driftMin}..+${model.driftMax}/Q`),
        makeEl('span', 'delta-chip', 'No Tech Build')
      );
      m.appendChild(stats);

      const affordable = state.treasury.cash >= model.setupCost;
      const assign = document.createElement('div');
      assign.className = 'dept-assign-row';
      for (const d of DEPTS) {
        const occ = getRoomOccupancy(state, d);
        const isFull = occ >= ROOM_CAPACITY;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'assign-btn';
        btn.disabled = !affordable || isFull;
        btn.setAttribute('data-testid', `deploy-${model.id}-${d}`);
        btn.textContent = isFull ? `Full (${ROOM_CAPACITY}/${ROOM_CAPACITY})` : `Deploy → ${DEPT_LABEL[d]}`;
        btn.addEventListener('click', () => callbacks.onDeployAgent(model.id, d));
        assign.appendChild(btn);
      }
      m.appendChild(assign);
      grid.appendChild(m);
    }
    card.appendChild(grid);

    const activeAgents = state.staff.filter((u) => u.kind === 'agent');
    if (activeAgents.length > 0) {
      const hdr = makeEl('div', 'report-stat-label', `Active AI Fleet (${activeAgents.length}) — 1-mo wind-down fee; sheds Compute & Security drag`);
      card.appendChild(hdr);
      const list = document.createElement('div');
      list.className = 'active-agents-list';
      for (const a of activeAgents) {
        const pill = document.createElement('div');
        pill.className = 'active-agent-pill tabular';
        const driftTxt = a.lastDriftDelta ? ` (${a.lastDriftDelta > 0 ? '+' : ''}${a.lastDriftDelta.toFixed(2)})` : '';
        pill.appendChild(makeEl('span', '', `🤖 ${a.name} · ${DEPT_LABEL[a.room] || a.room} · ${a.skill.toFixed(2)}×${driftTxt}`));
        const db = document.createElement('button');
        db.type = 'button';
        db.className = 'decomm-btn';
        db.setAttribute('data-testid', `decomm-${a.id}`);
        const baseLabel = `Decommission (-${formatMoney(a.monthlyCompute)})`;
        const isConfirming = confirmDecommAgentId === a.id;
        db.textContent = isConfirming ? 'Confirm?' : baseLabel;
        if (isConfirming) db.classList.add('is-confirming');
        db.addEventListener('click', () => {
          if (confirmDecommAgentId === a.id) {
            confirmDecommAgentId = null;
            callbacks.onDecommissionAgent(a.id);
            return;
          }
          confirmDecommAgentId = a.id;
          for (const other of overlayEl.querySelectorAll('.decomm-btn.is-confirming')) {
            other.classList.remove('is-confirming');
            other.textContent = other.getAttribute('data-base-label') || other.textContent;
          }
          db.classList.add('is-confirming');
          db.textContent = 'Confirm?';
        });
        db.setAttribute('data-base-label', baseLabel);
        pill.appendChild(db);
        list.appendChild(pill);
      }
      card.appendChild(list);
    }

    overlayEl.appendChild(card);
  }

  // ── Per-Room Master Upgrade List (Quarterly Review & Kickoff Only) ──
  function renderRoomUpgrades(state, roomId) {
    const dept = state.departments[roomId];
    const allNodes = (data.upgrades?.capex || []).filter((n) => n.department === roomId);
    const byId = new Map((data.upgrades?.capex || []).map((n) => [n.id, n]));
    const humanSpeed = state.roomHumanMultipliers?.[roomId] ?? 0;
    const activeDep = (dept.deployments || [])[0] || null;
    const inReviewWindow = state.phase === 'kickoff' || state.phase === 'quarterly_review';
    const monthDur = data.fiscalCalendar?.monthDurationSec ?? 45;
    const defaultWork = data.upgrades?.capex?.[0]?.deploySeconds ?? 128;

    const card = document.createElement('div');
    card.className = 'overlay-card is-wide';
    card.appendChild(makeModalHeader(`🔧 ${DEPT_FULL[roomId]} · Upgrades`, 'is-cobalt', `Choose Q${state.quarter} Upgrade`));

    // Human build speed strip
    const speedBanner = document.createElement('div');
    speedBanner.className = `upgrade-speed-bar tabular${humanSpeed > 0 ? '' : ' is-warn'}`;
    if (humanSpeed > 0) {
      const estMo = (defaultWork / humanSpeed) / monthDur;
      speedBanner.textContent = `👤 Human Build Speed in ${DEPT_FULL[roomId]}: ${humanSpeed.toFixed(2)}× · Est. ${estMo.toFixed(1)} months (1.0× ≈ 1 quarter · AI Bots don't build upgrades)`;
    } else {
      speedBanner.textContent = `⚠ 0 Humans currently in ${DEPT_FULL[roomId]} — upgrade will pause until you hire or move a Human here (AI Bots don't build upgrades).`;
    }
    card.appendChild(speedBanner);

    const staffingNote = makeEl(
      'div',
      'upgrade-staffing-note tabular',
      'Note: Room crises pause construction until cleared. Completed upgrades require ≥0.5× room staff for full passive trait boost (0% in deserted rooms; Blue Options stay unlocked).'
    );
    card.appendChild(staffingNote);

    if (activeDep) {
      const pct = Math.round((activeDep.progressSec / Math.max(1, activeDep.totalSec)) * 100);
      const busyNote = makeEl('div', 'spark-insight tabular',
        `🔧 Building now: ${activeDep.name} (${pct}% complete). This build continues through Q${state.quarter}; once it finishes you can pick your next upgrade at the following Quarterly Review.`);
      card.appendChild(busyNote);
    }

    // Sort master list: Available -> Building -> Locked (tech prereq) -> Completed
    const rankNode = (n) => {
      if (activeDep && activeDep.nodeId === n.id) return 0;
      const owned = dept.capexOwned.includes(n.id);
      if (owned) return 3;
      const missing = (n.requires || []).filter((r) => !dept.capexOwned.includes(r));
      return missing.length === 0 ? 1 : 2;
    };
    const sorted = [...allNodes].sort((a, b) => rankNode(a) - rankNode(b) || a.capexCost - b.capexCost);

    const list = document.createElement('div');
    list.className = 'upgrade-master-list';

    for (const node of sorted) {
      const owned = dept.capexOwned.includes(node.id);
      const isBuilding = Boolean(activeDep && activeDep.nodeId === node.id);
      const missingPrereqs = (node.requires || []).filter((r) => !dept.capexOwned.includes(r));
      const affordable = state.treasury.cash >= node.capexCost;

      let rowCls = 'upgrade-row';
      if (owned) rowCls += ' is-owned';
      else if (isBuilding) rowCls += ' is-building';
      else if (missingPrereqs.length > 0) rowCls += ' is-locked';

      const row = document.createElement('div');
      row.className = rowCls;
      row.setAttribute('data-testid', `tech-node-${node.id}`);

      const main = document.createElement('div');
      main.className = 'upgrade-row-main';

      const titleLine = document.createElement('div');
      titleLine.className = 'upgrade-row-title-line';
      titleLine.appendChild(makeEl('span', 'upgrade-row-title', node.name));
      if (owned) titleLine.appendChild(makeEl('span', 'delta-chip is-good', '✓ Live'));
      else if (isBuilding) {
        const pct = Math.round((activeDep.progressSec / Math.max(1, activeDep.totalSec)) * 100);
        titleLine.appendChild(makeEl('span', 'delta-chip is-cobalt-chip', `🔧 Building ${pct}%`));
      } else if (missingPrereqs.length > 0) {
        const reqNames = missingPrereqs.map((id) => byId.get(id)?.shortName || id).join(', ');
        titleLine.appendChild(makeEl('span', 'delta-chip is-warn', `🔒 Requires: ${reqNames}`));
      }

      const desc = makeEl('div', 'upgrade-row-desc', node.summary);

      const chips = document.createElement('div');
      chips.className = 'upgrade-row-chips tabular';
      const eff = node.effects || {};
      if (eff.productQualityMonthlyDelta) chips.appendChild(makeEl('span', 'delta-chip is-good', `+${eff.productQualityMonthlyDelta} Product/mo`));
      if (eff.securityPostureMonthlyDelta) chips.appendChild(makeEl('span', 'delta-chip is-good', `+${eff.securityPostureMonthlyDelta} Security/mo`));
      if (eff.systemUptimeMonthlyDelta) chips.appendChild(makeEl('span', 'delta-chip is-good', `+${eff.systemUptimeMonthlyDelta} Uptime/mo`));
      if (eff.customerTrustMonthlyDelta) chips.appendChild(makeEl('span', 'delta-chip is-good', `+${eff.customerTrustMonthlyDelta} Customers/mo`));
      if (eff.devRevenueMultiplierDelta) chips.appendChild(makeEl('span', 'delta-chip is-good', `+${Math.round(eff.devRevenueMultiplierDelta * 100)}% Rev`));
      if (node.unlocksBlueOptionLabel) chips.appendChild(makeEl('span', 'delta-chip is-cobalt-chip', `✦ Blue Option: ${node.unlocksBlueOptionLabel}`));

      main.append(titleLine, desc, chips);

      const right = document.createElement('div');
      right.className = 'upgrade-row-cta tabular';
      right.appendChild(makeEl('div', 'upgrade-row-cost', `${formatMoney(node.capexCost)} · ${formatMoney(node.monthlyUpkeep)}/mo`));

      if (!owned && !isBuilding) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'tech-deploy-btn tabular';
        btn.setAttribute('data-testid', `buy-tech-${node.id}`);
        const disabled = !inReviewWindow || Boolean(activeDep) || missingPrereqs.length > 0 || !affordable;
        btn.disabled = disabled;
        if (!inReviewWindow) btn.textContent = 'Review Only';
        else if (activeDep) btn.textContent = 'Room Busy';
        else if (missingPrereqs.length > 0) btn.textContent = 'Locked';
        else if (!affordable) btn.textContent = `Need ${formatMoney(node.capexCost)}`;
        else btn.textContent = `Build (${formatMoney(node.capexCost)})`;
        btn.addEventListener('click', () => callbacks.onBuyTech(node.id));
        right.appendChild(btn);
      }

      row.append(main, right);
      list.appendChild(row);
    }

    card.appendChild(list);
    overlayEl.appendChild(card);
  }

  function renderIncidentCall(state) {
    const inc = state.activeIncident;
    const isPoaching = inc.kind === 'poaching';
    const card = document.createElement('div');
    card.className = 'overlay-card';
    card.appendChild(makeModalHeader(
      isPoaching
        ? '◆ Talent Poaching Alert · Retention Decision'
        : `◆ Choose Response · ${String(inc.category || '').replace(/_/g, ' ').toUpperCase()} · Severity ${inc.severity}/3`,
      isPoaching ? 'is-amber' : (inc.severity >= 3 ? 'is-crimson' : 'is-amber'),
      inc.title,
      false
    ));
    card.appendChild(makeEl('p', 'overlay-body', inc.summary));

    if (isPoaching) {
      const target = (state.staff || []).find((u) => u.id === inc.targetStaffId);
      if (target) {
        const profile = document.createElement('div');
        profile.className = 'poach-profile-card';
        profile.setAttribute('data-testid', 'poach-target-profile');

        const head = document.createElement('div');
        head.className = 'poach-profile-head';

        const avatarBox = document.createElement('div');
        avatarBox.className = 'poach-avatar-box';
        avatarBox.setAttribute('aria-label', `${target.name} avatar`);
        avatarBox.appendChild(renderUnitAvatarSvg(target));

        const ident = document.createElement('div');
        ident.className = 'poach-ident';
        ident.append(
          makeEl('div', 'poach-name', target.name),
          makeEl('div', 'poach-role', target.title || 'Team Member')
        );

        const chips = document.createElement('div');
        chips.className = 'poach-meta-chips tabular';
        if (target.targetRoom) {
          const fromLbl = DEPT_FULL[target.originRoom || target.room] || target.originRoom || target.room;
          const toLbl = DEPT_FULL[target.targetRoom] || target.targetRoom;
          chips.appendChild(makeEl('span', 'delta-chip is-cobalt-chip', `→ Moving: ${fromLbl} → ${toLbl}`));
        } else {
          chips.appendChild(makeEl('span', 'delta-chip', `● Assigned: ${DEPT_FULL[target.room] || target.room}`));
        }
        chips.appendChild(makeEl('span', 'delta-chip', `${formatMoney(target.monthlySalary)}/mo`));
        if ((target.burnout || 0) > 50) {
          chips.appendChild(makeEl(
            'span',
            `delta-chip ${target.burnout >= 75 ? 'is-bad' : 'is-warn'}`,
            `Burnout ${Math.round(target.burnout)}%`
          ));
        }
        const activeDeps = !target.targetRoom ? (state.departments[target.room]?.deployments || []) : [];
        if (activeDeps.length > 0) {
          chips.appendChild(makeEl('span', 'delta-chip is-cobalt-chip', `🔧 Building: ${activeDeps[0].shortName}`));
        }

        head.append(avatarBox, ident, chips);

        const maxSkill = Math.max(...DEPTS.map((d) => Number(target.skills?.[d] || 0)));
        const skillsGrid = document.createElement('div');
        skillsGrid.className = 'poach-skills-grid tabular';
        for (const d of DEPTS) {
          const val = Number(target.skills?.[d] || 0);
          const isBest = maxSkill > 0 && val >= maxSkill - 0.01;
          const cell = document.createElement('div');
          cell.className = `poach-skill-cell${isBest ? ' is-best' : ''}`;
          cell.appendChild(makeEl('span', 'poach-skill-dept', DEPT_LABEL[d]));

          const valWrap = document.createElement('span');
          valWrap.className = 'poach-skill-val';
          valWrap.appendChild(makeEl('span', '', `${val.toFixed(2)}×`));
          const initVal = target.initialSkills?.[d];
          if (typeof initVal === 'number' && val - initVal >= 0.01) {
            valWrap.appendChild(makeEl('span', 'growth-tag', `+${(val - initVal).toFixed(2)}×`));
          }
          cell.appendChild(valWrap);
          skillsGrid.appendChild(cell);
        }

        profile.append(head, skillsGrid);
        card.appendChild(profile);
      }
    } else {
      const sec = Math.round(state.kpis?.securityPosture ?? 60);
      if (sec < 50) {
        const mult = (1 + ((50 - sec) / 50)).toFixed(2);
        const banner = makeEl(
          'div',
          'sec-impact-banner is-exposed tabular',
          `⚠ Low Security (${sec}%) amplifying standard incident cost & work by ${mult}× (Blue Option shielded)`
        );
        banner.setAttribute('data-testid', 'security-impact-banner');
        card.appendChild(banner);
      } else if (sec >= 75) {
        const pct = Math.round(((sec - 75) / 25) * 25);
        const banner = makeEl(
          'div',
          'sec-impact-banner is-shielded tabular',
          `🛡 Strong Security (${sec}%) shielding standard incident cost & work (-${pct}%)`
        );
        banner.setAttribute('data-testid', 'security-impact-banner');
        card.appendChild(banner);
      }
    }

    const grid = document.createElement('div');
    grid.className = 'options-grid';
    for (const opt of (inc.options || [])) {
      const isBlue = Boolean(opt.isBlue);
      const isLocked = Boolean(opt.locked);
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `option-card${isBlue ? (isLocked ? ' is-blue-locked' : ' is-blue') : ''}`;
      btn.disabled = isLocked;
      btn.setAttribute('data-testid', isBlue ? 'incident-opt-blue' : `incident-opt-${opt.id}`);

      const head = document.createElement('div');
      head.className = 'option-head';
      head.appendChild(makeEl('span', 'option-title', isBlue ? `✦ ${opt.label}` : opt.label));
      if (isBlue) {
        head.appendChild(makeEl('span', 'option-tag', isLocked
          ? `🔒 Requires: ${inc.blueOptionUpgradeName}`
          : `✦ UNLOCKED BY: ${inc.blueOptionUpgradeName}`));
      }

      const chips = document.createElement('div');
      chips.className = 'option-chips tabular';

      // 1. Immediate Cost Range
      const costText = formatCostRange(opt.costRange);
      const hasZeroCost = !Array.isArray(opt.costRange) || ((opt.costRange[0] || 0) <= 0 && (opt.costRange[1] || 0) <= 0);
      const costTone = isBlue
        ? 'is-cobalt-chip'
        : opt.retentionAction === 'depart'
          ? ''
          : hasZeroCost ? 'is-good' : 'is-warn';
      chips.appendChild(makeEl('span', `delta-chip${costTone ? ` ${costTone}` : ''}`, costText));

      // 1b. Poaching / retention effectHint chip
      if (opt.effectHint) {
        const hintTone = opt.retentionAction === 'depart'
          ? 'is-bad'
          : opt.retentionAction === 'raise'
            ? 'is-warn'
            : opt.retentionAction === 'bonus'
              ? 'is-good'
              : 'is-cobalt-chip';
        chips.appendChild(makeEl('span', `delta-chip ${hintTone}`, opt.effectHint));
      }

      // 2. Affected Traits (omit when empty on poaching/retention options)
      const traitKeys = Array.isArray(opt.affectedTraits) && opt.affectedTraits.length > 0
        ? opt.affectedTraits
        : collectTraitKeys(opt);
      const traitLabels = [...new Set(traitKeys.map(shortKpiName))];
      if (traitLabels.length > 0 || (!isPoaching && !opt.effectHint)) {
        chips.appendChild(makeEl(
          'span',
          'delta-chip',
          traitLabels.length > 0 ? `Affects: ${traitLabels.join(', ')}` : 'Affects: None'
        ));
      }

      // 3. Scope & Damage Profile badge (omit when 0 rooms on poaching/retention options)
      const roomCount = (opt.roomImpacts || []).length;
      if (roomCount > 0 || (!isPoaching && !opt.effectHint)) {
        const scopeLabel = `${roomCount} ${roomCount === 1 ? 'room' : 'rooms'}`;
        const profileLabel = formatDamageProfile(opt.damageProfile);
        const profileTone = isBlue ? 'is-cobalt-chip' : opt.damageProfile === 'both' ? 'is-bad' : 'is-warn';
        chips.appendChild(makeEl(
          'span',
          `delta-chip ${profileTone}`,
          roomCount > 0 ? `${scopeLabel} · ${profileLabel}` : profileLabel
        ));
      }

      btn.append(head, makeEl('span', 'option-desc', opt.description), chips);
      if (!isLocked) btn.addEventListener('click', () => callbacks.onChooseIncidentOption(opt.id));
      grid.appendChild(btn);
    }

    card.appendChild(grid);
    card.appendChild(makeEl('div', 'option-hint',
      isPoaching
        ? 'Time resumes immediately after your retention decision. Ignoring a poaching alert causes an abrupt walkout (-4 room score).'
        : 'Exact cost and duration remain uncertain until committed. Ignoring an alert for 20s triggers an escalated worst-case hit.'));
    overlayEl.appendChild(card);
  }

  // ── Quarterly Board Status Report Slide (Tracking + Profit Drivers + Past-Quarter Budget) ──
  function renderQuarterlyStatusSlide(state) {
    const card = document.createElement('div');
    card.className = 'overlay-card is-wide is-status-slide';
    const lastQ = state.quarterlyResults?.[state.quarterlyResults.length - 1];
    const qNum = lastQ?.quarter ?? Math.max(1, state.quarter - 1);
    const missed = Boolean(lastQ?.missed);

    const totalMissed = state.missedQuartersTotal || (missed ? 1 : 0);
    const missedHeadline = totalMissed > 1
      ? `Q${qNum} Missed Target (${totalMissed} missed · -${(totalMissed * 0.08).toFixed(2)}× Health)`
      : `Q${qNum} Missed Target (-0.08× FY26 Health)`;

    card.appendChild(makeModalHeader(
      `${missed ? '▲' : '●'} Conference Room · Q${qNum} Board Status Report`,
      missed ? 'is-amber' : 'is-emerald',
      missed ? missedHeadline : `Q${qNum} Profit Target Met!`,
      false
    ));

    // Row 1: Headline Tracking Metrics
    const kpiStrip = document.createElement('div');
    kpiStrip.className = 'status-hero-row tabular';
    const actualP = lastQ?.actualProfit ?? 0;
    const targetP = lastQ?.targetProfit ?? 0;
    const diffP = actualP - targetP;
    const ms = lastQ?.monthlySnapshot || state.treasury;

    kpiStrip.append(
      makeStatBox(`Q${qNum} Profit vs Target`, formatMoney(actualP, { signed: true }),
        `Target ${formatMoney(targetP)} (${formatMoney(diffP, { signed: true })})`, missed ? 'is-warn' : 'is-good'),
      makeStatBox('Cash on Hand', formatMoney(state.treasury.cash),
        `Monthly Run-Rate: ${formatMoney(ms.netMonthlyCashFlow, { signed: true })}/mo`, state.treasury.cash < 100000 ? 'is-warn' : 'is-good'),
      makeStatBox('FY26 Progress', `Q${qNum} / 4 Complete`,
        `Up Next: Q${state.quarter} Upgrade Selection`, 'is-neutral')
    );
    card.appendChild(kpiStrip);

    // Row 2: Compact 2-Panel Layout (Room Scores Line Graph + Past-Quarter Budget Breakdown)
    const midGrid = document.createElement('div');
    midGrid.className = 'report-grid';

    // Left: Room Scores Over Time SVG Line Graph
    const chartPanel = document.createElement('div');
    chartPanel.className = 'report-panel';
    chartPanel.setAttribute('data-testid', 'quarterly-kpi-chart');
    chartPanel.appendChild(makeEl('div', 'report-stat-label', 'Room Scores Over Time'));

    const kpis = lastQ?.kpis || state.kpis;
    const history = Array.isArray(state.kpiHistory) && state.kpiHistory.length >= 2
      ? state.kpiHistory
      : [{ month: 0, ...kpis }, { month: qNum * 3, ...kpis }];

    const trendSeries = [
      { key: 'productQuality', label: 'Product', cls: 'dev' },
      { key: 'securityPosture', label: 'Security', cls: 'sec' },
      { key: 'systemUptime', label: 'Uptime', cls: 'infra' },
      { key: 'customerTrust', label: 'Customers', cls: 'cx' }
    ];

    const latestSnap = history[history.length - 1] || kpis;
    const legend = document.createElement('div');
    legend.className = 'kpi-trend-legend tabular';
    for (const s of trendSeries) {
      const item = document.createElement('span');
      item.className = 'kpi-legend-item';
      item.append(
        makeEl('span', `kpi-legend-dot is-${s.cls}`, ''),
        makeEl('span', 'kpi-legend-label', s.label),
        makeEl('span', 'kpi-legend-val', `${Math.round(latestSnap?.[s.key] ?? kpis?.[s.key] ?? 0)}%`)
      );
      legend.appendChild(item);
    }
    chartPanel.appendChild(legend);

    const svgW = 320;
    const svgH = 124;
    const padL = 26;
    const padR = 12;
    const padT = 10;
    const padB = 20;
    const plotW = svgW - padL - padR;
    const plotH = svgH - padT - padB;
    const minM = Number(history[0]?.month ?? 0);
    const maxM = Math.max(minM + 1, Number(history[history.length - 1]?.month ?? qNum * 3));
    const xFor = (m) => padL + ((m - minM) / (maxM - minM)) * plotW;
    const yFor = (v) => padT + (1 - Math.max(0, Math.min(100, Number(v ?? 0))) / 100) * plotH;

    const svg = svgEl('svg', {
      class: 'kpi-trend-svg',
      viewBox: `0 0 ${svgW} ${svgH}`,
      role: 'img',
      'aria-label': 'Room scores trend over time'
    });

    for (const yVal of [0, 50, 100]) {
      const y = yFor(yVal).toFixed(1);
      svgEl('line', {
        class: yVal === 0 ? 'kpi-axis-line' : 'kpi-grid-line',
        x1: padL,
        y1: y,
        x2: svgW - padR,
        y2: y
      }, svg);
      const yLbl = svgEl('text', {
        class: 'kpi-axis-label',
        x: padL - 5,
        y: (Number(y) + 3).toFixed(1),
        'text-anchor': 'end'
      }, svg);
      yLbl.textContent = String(yVal);
    }

    // X-axis ticks (always Start + quarter marks + latest month; all months when <= 3)
    const tickMonths = [];
    for (const pt of history) {
      const m = Number(pt.month ?? 0);
      if (maxM <= 3 || m === 0 || m === maxM || m % 3 === 0) {
        if (!tickMonths.includes(m)) tickMonths.push(m);
      }
    }
    for (const m of tickMonths) {
      const x = xFor(m).toFixed(1);
      if (m > 0 && m % 3 === 0) {
        svgEl('line', {
          class: 'kpi-q-divider',
          x1: x,
          y1: padT,
          x2: x,
          y2: padT + plotH
        }, svg);
      }
      const xLbl = svgEl('text', {
        class: 'kpi-axis-label',
        x,
        y: svgH - 5,
        'text-anchor': m === minM ? 'start' : (m === maxM ? 'end' : 'middle')
      }, svg);
      xLbl.textContent = m === 0 ? 'Start' : `M${m}`;
    }

    for (const s of trendSeries) {
      const pts = history.map((pt) => `${xFor(Number(pt.month ?? 0)).toFixed(1)},${yFor(pt[s.key]).toFixed(1)}`);
      svgEl('polyline', {
        class: `kpi-trend-line kpi-line-${s.cls}`,
        points: pts.join(' '),
        fill: 'none',
        'stroke-width': '2.2',
        'stroke-linecap': 'round',
        'stroke-linejoin': 'round'
      }, svg);
      const lastPt = history[history.length - 1];
      svgEl('circle', {
        class: `kpi-trend-dot kpi-dot-${s.cls}`,
        cx: xFor(Number(lastPt.month ?? maxM)).toFixed(1),
        cy: yFor(lastPt[s.key]).toFixed(1),
        r: '3.2'
      }, svg);
    }
    chartPanel.appendChild(svg);

    // Right: Past-Quarter Budget Breakdown
    const sp = lastQ?.spend || {};
    const revAmt = sp.revenue || 0;
    const peopleAmt = (sp.payroll || 0) + (sp.hrFees || 0);
    const techAmt = (sp.capex || 0) + (sp.capexUpkeep || 0);
    const botAmt = sp.agentCompute || 0;
    const lossAmt = sp.incidentLoss || 0;
    const maxBudget = Math.max(80000, revAmt, peopleAmt, techAmt, botAmt, lossAmt);

    const budgetPanel = document.createElement('div');
    budgetPanel.className = 'report-panel';
    budgetPanel.appendChild(makeEl('div', 'report-stat-label', `Q${qNum} Budget Breakdown`));
    const budgetGrid = document.createElement('div');
    budgetGrid.className = 'budget-grid-compact';

    for (const [label, amt, cls] of [
      [`Q${qNum} Revenue`, revAmt, 'spend-payroll'],
      ['People & HR', peopleAmt, 'spend-capex'],
      ['Tech / CapEx', techAmt, 'spend-compute'],
      ['AI Bots', botAmt, 'spend-bots'],
      ['Incident Loss', lossAmt, 'spend-loss']
    ]) {
      const r = document.createElement('div');
      r.className = 'spend-row tabular';
      const bSvg = svgEl('svg', { class: 'spend-svg', viewBox: '0 0 140 9', preserveAspectRatio: 'none', 'aria-hidden': 'true' });
      svgEl('rect', { class: 'spend-bg', x: 0, y: 0, width: 140, height: 9, rx: 4.5 }, bSvg);
      svgEl('rect', { class: cls, x: 0, y: 0, width: ((amt / maxBudget) * 140).toFixed(1), height: 9, rx: 4.5 }, bSvg);
      r.append(makeEl('span', '', label), bSvg, makeEl('span', '', formatMoney(amt)));
      budgetGrid.appendChild(r);
    }
    budgetPanel.appendChild(budgetGrid);

    if (lastQ?.driftEvents && lastQ.driftEvents.length > 0) {
      const driftWrap = document.createElement('div');
      driftWrap.className = 'drift-recap-row tabular';
      for (const d of lastQ.driftEvents) {
        driftWrap.appendChild(makeEl('span', `delta-chip ${d.delta >= 0 ? 'is-good' : 'is-warn'}`,
          `🤖 ${d.agentName}: ${d.delta >= 0 ? '+' : ''}${d.delta.toFixed(2)}× → ${d.newSkill.toFixed(2)}×`));
      }
      budgetPanel.appendChild(driftWrap);
    }

    midGrid.append(chartPanel, budgetPanel);
    card.appendChild(midGrid);

    // Footer CTA -> Dismiss slide & click rooms to pick Q(N+1) upgrades!
    const actions = document.createElement('div');
    actions.className = 'report-actions';
    actions.appendChild(makeEl('span', 'option-effects', `Next: Click rooms to pick Q${state.quarter} upgrades, then press ▶ 1x / 2x to start.`));
    const nextBtn = document.createElement('button');
    nextBtn.type = 'button';
    nextBtn.className = 'cta-primary';
    nextBtn.setAttribute('data-testid', 'btn-quarterly-plan');
    nextBtn.textContent = `Pick Q${state.quarter} Upgrades →`;
    nextBtn.addEventListener('click', () => callbacks.onCloseQuarterlySlide());
    actions.appendChild(nextBtn);
    card.appendChild(actions);

    overlayEl.appendChild(card);
  }

  function makeStatBox(label, val, sub, tone) {
    const box = document.createElement('div');
    box.className = 'report-stat-box';
    const subCls = tone === 'is-warn' ? 'report-stat-sub is-warn' : tone === 'is-neutral' ? 'report-stat-sub is-neutral' : 'report-stat-sub';
    box.append(
      makeEl('div', 'report-stat-label', label),
      makeEl('div', 'status-stat-val', val),
      makeEl('div', subCls, sub)
    );
    return box;
  }

  function renderReportCard(state, personalBest, conferenceEntries, leaderboardMode, lastSubmitMeta) {
    const s = state.summary;
    const isWin = s?.outcome === 'victory';
    const card = document.createElement('div');
    card.className = 'overlay-card is-wide';
    card.appendChild(makeModalHeader(
      isWin ? '● FY26 Board Report Card · Victory' : `◆ Terminated · ${formatDefeatReason(s?.defeatReason)}`,
      isWin ? 'is-emerald' : 'is-crimson',
      s?.archetype?.title || (isWin ? 'FY26 Complete' : 'Run Ended'),
      false
    ));
    if (s?.archetype?.tagline) card.appendChild(makeEl('p', 'overlay-body', s.archetype.tagline));

    const hero = document.createElement('div');
    hero.className = 'report-hero';
    const runRate = s?.annualizedRunRateProfit ?? s?.annualizedMonth12Profit ?? 0;
    const valBox = document.createElement('div');
    valBox.className = 'report-stat-box';
    valBox.append(
      makeEl('div', 'report-stat-label', 'Final Enterprise Valuation'),
      makeEl('div', 'report-stat-value tabular', formatMoney(s?.finalValuation || 0, { compact: false })),
      makeEl('div', 'report-stat-sub tabular', isWin
        ? `Cash ${formatMoney(s.endingCash)} + H2 Run-Rate ${formatMoney(runRate)} × ${s.healthMultiplier.toFixed(2)}× FY26 Health`
        : `Survived ${s?.monthsSurvived || state.month} / 12 months`)
    );
    const kpiBox = document.createElement('div');
    kpiBox.className = 'report-stat-box tabular';
    kpiBox.append(
      makeEl('div', 'report-stat-label', 'FY26 Office Snapshot'),
      makeEl('div', 'option-desc', `👤 ${s?.humanCount ?? 0} Humans · 🤖 ${s?.agentCount ?? 0} AI Agents · 🔧 ${s?.techsCompleted ?? 0} Upgrades Live`),
      makeEl('div', 'option-effects', `Incidents: ${s?.incidentsResolved || 0} · ✦ Blue Options: ${s?.blueOptionsUsed || 0}`)
    );
    if ((s?.burnoutResignations || 0) > 0) {
      kpiBox.appendChild(makeEl(
        'div',
        'report-burnout-note',
        `🔥 ${s.burnoutResignations} Burnout ${s.burnoutResignations === 1 ? 'Resignation' : 'Resignations'} (-${(s.burnoutPenalty || 0).toFixed(2)}× Health)`
      ));
    }
    if ((s?.missedQuartersTotal || 0) > 0) {
      kpiBox.appendChild(makeEl(
        'div',
        'report-missed-note',
        `▲ ${s.missedQuartersTotal} Missed ${s.missedQuartersTotal === 1 ? 'Quarter' : 'Quarters'} (-${(s.missedQuarterPenalty || 0).toFixed(2)}× Health)`
      ));
    }
    hero.append(valBox, kpiBox);

    const grid = document.createElement('div');
    grid.className = 'report-grid';
    const sb = s?.spendBreakdown || state.treasury.cumulativeSpend || {};
    const maxSpend = Math.max(100000, (sb.capex || 0) + (sb.capexUpkeep || 0), (sb.payroll || 0) + (sb.hrFees || 0), sb.agentCompute || 0, sb.incidentLoss || 0);
    const spendPanel = document.createElement('div');
    spendPanel.className = 'report-panel';
    spendPanel.appendChild(makeEl('div', 'report-stat-label', 'FY26 Spend Breakdown'));
    for (const [label, amt, cls] of [
      ['Tech / CapEx', (sb.capex || 0) + (sb.capexUpkeep || 0), 'spend-capex'],
      ['People & HR', (sb.payroll || 0) + (sb.hrFees || 0), 'spend-payroll'],
      ['AI Bots', sb.agentCompute || 0, 'spend-compute'],
      ['Incident Loss', sb.incidentLoss || 0, 'spend-loss']
    ]) {
      const r = document.createElement('div');
      r.className = 'spend-row tabular';
      const svg = svgEl('svg', { class: 'spend-svg', viewBox: '0 0 140 9', preserveAspectRatio: 'none', 'aria-hidden': 'true' });
      svgEl('rect', { class: 'spend-bg', x: 0, y: 0, width: 140, height: 9, rx: 4.5 }, svg);
      svgEl('rect', { class: cls, x: 0, y: 0, width: ((amt / maxSpend) * 140).toFixed(1), height: 9, rx: 4.5 }, svg);
      r.append(makeEl('span', '', label), svg, makeEl('span', '', formatMoney(amt)));
      spendPanel.appendChild(r);
    }

    const bestPanel = document.createElement('div');
    bestPanel.className = 'report-panel';
    const isConfLive = leaderboardMode === 'conference';
    const confTop = isConfLive && conferenceEntries?.[0] ? conferenceEntries[0] : null;
    let rankLine;
    if (isConfLive && lastSubmitMeta?.savedToShared && lastSubmitMeta.rank) {
      rankLine = `Conference Rank #${lastSubmitMeta.rank}${lastSubmitMeta.totalRuns ? ` of ${lastSubmitMeta.totalRuns}` : ''}`;
    } else if (isConfLive && lastSubmitMeta && !lastSubmitMeta.savedToShared) {
      rankLine = 'Custom Seed · Saved Locally';
    } else if (confTop) {
      rankLine = `Conference #1: ${formatMoney(confTop.finalValuation, { compact: false })}`;
    } else {
      rankLine = `Local Best: ${personalBest ? formatMoney(personalBest.finalValuation, { compact: false }) : 'First Run!'}`;
    }
    bestPanel.append(
      makeEl('div', 'report-stat-label', isConfLive ? 'Live Conference Leaderboard' : 'Local High Scores'),
      makeEl('div', 'option-title tabular', rankLine),
      makeEl('div', 'option-effects tabular', `Seed #${state.seed}`)
    );
    const lbBtn = document.createElement('button');
    lbBtn.type = 'button';
    lbBtn.className = 'cta-secondary';
    lbBtn.setAttribute('data-testid', 'btn-view-leaderboard');
    lbBtn.textContent = isConfLive ? 'View Conference Board' : 'View Top Runs';
    lbBtn.addEventListener('click', () => callbacks.onOpenScores());
    bestPanel.appendChild(lbBtn);
    grid.append(spendPanel, bestPanel);

    const spark = document.createElement('div');
    spark.className = 'spark-insight';
    spark.textContent = s?.missedBlueOption
      ? `✦ Next-Run Spark: Build "${s.missedBlueOption.upgradeName}" earlier to unlock "${s.missedBlueOption.blueOptionLabel}".`
      : '✦ Next-Run Spark: Stack two Humans in a room to finish upgrades in half a quarter!';

    const actions = document.createElement('div');
    actions.className = 'report-actions';
    const replay = document.createElement('button');
    replay.type = 'button';
    replay.className = 'cta-primary';
    replay.setAttribute('data-testid', 'btn-replay');
    replay.textContent = 'Run FY26 Again (New Seed)';
    replay.addEventListener('click', () => callbacks.onRestart());
    actions.append(makeEl('span', 'option-effects', 'Ready for next executive run'), replay);

    card.append(hero, grid, spark, actions);
    overlayEl.appendChild(card);
  }

  function renderScoresModal(conferenceEntries, localEntries, leaderboardMode, scoresScope) {
    const isConfLive = leaderboardMode === 'conference';
    const showingConf = isConfLive && scoresScope !== 'local';
    const entries = showingConf ? conferenceEntries : localEntries;

    const card = document.createElement('div');
    card.className = 'overlay-card is-wide';
    card.appendChild(makeModalHeader(
      isConfLive ? 'Après Cyber · Live Conference Board' : 'Local High Scores',
      'is-cobalt',
      showingConf ? 'Conference Top 10 (Random Seeds)' : 'Top Runs on This Device',
      true,
      () => callbacks.onCloseScores()
    ));

    if (isConfLive) {
      const scopeRow = document.createElement('div');
      scopeRow.className = 'scores-scope-row';
      scopeRow.setAttribute('role', 'group');
      scopeRow.setAttribute('aria-label', 'Leaderboard scope');
      for (const [id, label] of [
        ['conference', 'Conference Top 10'],
        ['local', 'This Device']
      ]) {
        const btn = document.createElement('button');
        btn.type = 'button';
        const active = (id === 'conference') === showingConf;
        btn.className = `scores-scope-btn${active ? ' is-active' : ''}`;
        btn.setAttribute('data-testid', `btn-scope-${id}`);
        btn.setAttribute('aria-pressed', active ? 'true' : 'false');
        btn.textContent = label;
        btn.addEventListener('click', () => callbacks.onSwitchScoresScope?.(id));
        scopeRow.appendChild(btn);
      }
      card.appendChild(scopeRow);
    }

    if (!entries || entries.length === 0) {
      card.appendChild(makeEl(
        'p',
        'overlay-body',
        showingConf
          ? 'No conference runs submitted yet — finish FY26 on a random seed to claim #1!'
          : 'No completed runs recorded on this browser yet.'
      ));
    } else {
      const table = document.createElement('table');
      table.className = 'scores-table tabular';
      const thead = document.createElement('thead');
      const hr = document.createElement('tr');
      for (const h of ['#', 'Player', 'Valuation', 'Archetype', 'Outcome', 'Seed']) {
        hr.appendChild(makeEl('th', '', h));
      }
      thead.appendChild(hr);
      const tbody = document.createElement('tbody');
      entries.slice(0, 10).forEach((e, idx) => {
        const tr = document.createElement('tr');
        [
          `#${idx + 1}`,
          e.playerLabel || 'CIO',
          formatMoney(e.finalValuation, { compact: false }),
          e.archetype?.title || '—',
          e.outcome === 'victory' ? '● Victory' : `M${e.monthsSurvived} Defeat`,
          `#${e.seed}`
        ].forEach((v, colIdx) => {
          const td = makeEl('td', '', v);
          if (colIdx === 5 && e.seedSource === 'custom') {
            td.appendChild(makeEl('span', 'seed-custom-badge', 'Custom'));
          }
          tr.appendChild(td);
        });
        tbody.appendChild(tr);
      });
      table.append(thead, tbody);
      card.appendChild(table);
    }
    const actions = document.createElement('div');
    actions.className = 'report-actions';
    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'cta-primary';
    closeBtn.setAttribute('data-testid', 'btn-close-scores');
    closeBtn.textContent = 'Close';
    closeBtn.addEventListener('click', () => callbacks.onCloseScores());
    actions.append(
      makeEl(
        'span',
        'option-effects',
        showingConf
          ? 'Shared conference leaderboard · random seeds only'
          : 'Stored locally on this browser'
      ),
      closeBtn
    );
    card.appendChild(actions);
    overlayEl.appendChild(card);
  }

  function renderSeedModal() {
    const card = document.createElement('div');
    card.className = 'overlay-card is-seed-modal';
    card.appendChild(makeModalHeader('Custom Run Seed', 'is-cobalt', 'Specify Seed', true, () => callbacks.onCloseSeedModal()));
    card.appendChild(makeEl('p', 'overlay-body', 'Enter any number to play an exact FY26 seed (share the same number for head-to-head runs).'));

    const form = document.createElement('form');
    form.className = 'seed-form';
    form.noValidate = true;

    const input = document.createElement('input');
    input.type = 'text';
    input.inputMode = 'numeric';
    input.pattern = '[0-9]*';
    input.autocomplete = 'off';
    input.placeholder = 'e.g. 20260401';
    input.className = 'seed-input tabular';
    input.setAttribute('data-testid', 'input-seed');
    input.setAttribute('aria-label', 'Run seed number');

    const errorEl = makeEl('div', 'seed-error hidden', '');
    errorEl.setAttribute('data-testid', 'seed-error');
    errorEl.setAttribute('role', 'alert');

    const actions = document.createElement('div');
    actions.className = 'report-actions';

    const cancelBtn = document.createElement('button');
    cancelBtn.type = 'button';
    cancelBtn.className = 'cta-secondary';
    cancelBtn.setAttribute('data-testid', 'btn-seed-cancel');
    cancelBtn.textContent = 'Cancel';
    cancelBtn.addEventListener('click', () => callbacks.onCloseSeedModal());

    const applyBtn = document.createElement('button');
    applyBtn.type = 'submit';
    applyBtn.className = 'cta-primary';
    applyBtn.setAttribute('data-testid', 'btn-seed-apply');
    applyBtn.textContent = 'Start With Seed';

    actions.append(cancelBtn, applyBtn);
    form.append(input, errorEl, actions);

    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const raw = input.value.trim();
      if (!raw || !/^\d+$/.test(raw)) {
        errorEl.textContent = 'Please enter digits only (e.g. 20260401).';
        errorEl.classList.remove('hidden');
        input.focus();
        return;
      }
      errorEl.classList.add('hidden');
      callbacks.onApplySeed(Number(raw) >>> 0);
    });

    input.addEventListener('input', () => {
      if (!errorEl.classList.contains('hidden')) {
        errorEl.classList.add('hidden');
      }
    });

    card.appendChild(form);
    overlayEl.appendChild(card);

    requestAnimationFrame(() => input.focus());
  }

  function renderConfirmStartQuarter(state, pendingStartConfirm) {
    const isKickoff = state.phase === 'kickoff';
    const q = state.quarter || 1;
    const speed = pendingStartConfirm?.speed === 2 ? 2 : 1;
    const speedLabel = speed === 2 ? '▶▶ 2x' : '▶ 1x';
    const emptyRooms = DEPTS
      .filter((d) => getRoomOccupancy(state, d) === 0)
      .map((d) => DEPT_FULL[d]);
    const activeBuilds = DEPTS.filter((d) => (state.departments[d].deployments || []).length > 0).length;

    const card = document.createElement('div');
    card.className = 'overlay-card is-compact';
    card.setAttribute('data-testid', 'confirm-start-modal');
    card.appendChild(
      makeModalHeader(
        isKickoff ? 'Q1 Kickoff Reminder' : `Q${q} Planning Reminder`,
        'is-amber',
        `Start Q${q} without hiring or upgrading?`,
        true,
        () => callbacks.onCancelStartQuarter?.()
      )
    );

    const facts = [`${formatMoney(state.treasury.cash)} cash on hand`];
    if (emptyRooms.length > 0) {
      facts.push(`${emptyRooms.length} empty ${emptyRooms.length === 1 ? 'room' : 'rooms'} (${emptyRooms.join(', ')})`);
    }
    facts.push(`${activeBuilds}/4 rooms building an upgrade`);

    card.appendChild(
      makeEl(
        'p',
        'overlay-body',
        `You haven't hired new staff or queued an upgrade yet (${facts.join(' · ')}). Upgrades can only be started during Kickoff and Quarterly Reviews.`
      )
    );

    const actions = document.createElement('div');
    actions.className = 'report-actions';

    const startBtn = document.createElement('button');
    startBtn.type = 'button';
    startBtn.className = 'cta-secondary';
    startBtn.setAttribute('data-testid', 'btn-confirm-start-anyway');
    startBtn.textContent = `Start Q${q} Anyway (${speedLabel})`;
    startBtn.addEventListener('click', () => callbacks.onConfirmStartQuarter?.());

    const backBtn = document.createElement('button');
    backBtn.type = 'button';
    backBtn.className = 'cta-primary';
    backBtn.setAttribute('data-testid', 'btn-confirm-plan-back');
    backBtn.textContent = 'Go Back & Plan';
    backBtn.addEventListener('click', () => callbacks.onCancelStartQuarter?.());

    actions.append(startBtn, backBtn);
    card.appendChild(actions);
    overlayEl.appendChild(card);

    requestAnimationFrame(() => backBtn.focus());
  }

  return { render };
}

function makeEl(tag, cls, text) {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  n.textContent = text;
  return n;
}

function shortKpiName(k) {
  if (k === 'productQuality') return 'Product';
  if (k === 'securityPosture') return 'Security';
  if (k === 'systemUptime') return 'Uptime';
  if (k === 'customerTrust') return 'Customers';
  return k;
}

function formatCostRange(range) {
  if (!Array.isArray(range) || range.length < 2) return 'Est. Cost: $0';
  const lo = Math.max(0, Number(range[0] || 0));
  const hi = Math.max(lo, Number(range[1] || 0));
  if (lo === 0 && hi === 0) return 'Est. Cost: $0';
  if (lo === hi) return `Est. Cost: ${formatMoney(lo)}`;
  return `Est. Cost: ${formatMoney(lo)}–${formatMoney(hi)}`;
}

function collectTraitKeys(opt) {
  const keys = new Set(Object.keys(opt.immediateKpiRanges || {}));
  for (const imp of (opt.roomImpacts || [])) {
    for (const k of Object.keys(imp.drainPerMonth || {})) keys.add(k);
  }
  return [...keys];
}

function formatDamageProfile(profile) {
  if (profile === 'short_term') return 'Short-term shock';
  if (profile === 'long_term') return 'Long-term drag';
  if (profile === 'both') return 'Short + Long-term';
  return 'Active impact';
}

function formatDefeatReason(r) {
  if (r === 'insolvency') return 'Insolvency (Overdraft Limit)';
  if (r === 'trust_collapse') return 'Customers Dropped to 0%';
  return 'Run Ended';
}
