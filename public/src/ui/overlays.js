/**
 * Overlays Controller (overlays.js) — 7-Room Fauxel-Art Office Edition
 * Anchored OVER the Left Living Office Stage so the right-hand Quarterly Report stays 100% visible!
 * Handles: Title, HR Hiring Clipboard, AI Lab Agent Foundry, 2-2-1 Tech Tree (+ Elastic Boost),
 * Incident Step-1 Call, Tactical Auto-Pause Banner, Quarterly Initiative Draft, Board Report Card,
 * and Local High Scores modal.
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

export function createOverlays({ overlayEl, tacticalEl, data, callbacks }) {
  let lastRenderKey = '';

  function render({ state, activeModal, techTreeRoom, showScoresModal, leaderboardEntries, personalBest }) {
    if (!state) return;

    // 1. Tactical Auto-Pause Banner (keeps office live & clickable!)
    if (state.phase === 'tactical_pause' && state.activeIncident && activeModal === 'none' && !showScoresModal) {
      const inc = state.activeIncident;
      const activeRooms = Object.values(state.departments).filter((d) => d.activeHazard).length;
      const key = `tactical|${inc.id}|${activeRooms}`;
      tacticalEl.classList.remove('hidden');
      if (tacticalEl.dataset.key !== key) {
        tacticalEl.dataset.key = key;
        tacticalEl.textContent = '';

        const txt = document.createElement('div');
        txt.className = 'tactical-banner-text';
        const title = document.createElement('div');
        title.className = 'tactical-banner-title';
        title.textContent = `◆ Tactical Pause · ${activeRooms} Active ${activeRooms === 1 ? 'Hazard' : 'Hazards'}`;
        const sub = document.createElement('div');
        sub.className = 'tactical-banner-sub';
        sub.textContent = 'Move humans or bots to crisis rooms, then tap Deploy.';
        txt.append(title, sub);

        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'tactical-deploy-btn';
        btn.setAttribute('data-testid', 'btn-deploy-resume');
        btn.textContent = '▶ Deploy & Resume';
        btn.addEventListener('click', () => callbacks.onDeployAndResume());

        tacticalEl.append(txt, btn);
      }
    } else {
      tacticalEl.classList.add('hidden');
      tacticalEl.dataset.key = '';
    }

    // 2. Determine which overlay sits over the office
    let mode = 'none';
    if (showScoresModal) mode = 'scores';
    else if (state.phase === 'title') mode = 'title';
    else if (state.phase === 'incident_call' && state.activeIncident) mode = 'incident';
    else if (state.phase === 'quarterly_review') mode = 'quarterly';
    else if (state.phase === 'victory' || state.phase === 'defeat') mode = 'report';
    else if (activeModal === 'hr') mode = 'hr';
    else if (activeModal === 'ai_lab') mode = 'ai_lab';
    else if (activeModal === 'tech_tree' && techTreeRoom) mode = 'tech_tree';

    if (mode === 'none') {
      overlayEl.classList.add('hidden');
      overlayEl.classList.remove('is-quarterly');
      lastRenderKey = 'none';
      return;
    }

    // Tight render key so ticks update Tech Tree progress smoothly without flickering buttons
    let dynamicPart = '';
    if (mode === 'hr') {
      dynamicPart = `${(state.hr?.candidates || []).map((c) => c.id).join(',')}:${Math.floor(state.treasury.cash / 1000)}`;
    } else if (mode === 'ai_lab') {
      const agents = state.staff.filter((u) => u.kind === 'agent');
      dynamicPart = `${agents.map((a) => `${a.id}:${a.room}:${a.skill.toFixed(2)}`).join(',')}:${Math.floor(state.treasury.cash / 1000)}`;
    } else if (mode === 'tech_tree') {
      const d = state.departments[techTreeRoom];
      dynamicPart = `${techTreeRoom}:${d.capexOwned.join(',')}:${d.maxConcurrentDeploys}:${d.elasticOpexActive}:${d.deployments.map((x) => `${x.nodeId}:${x.status}:${Math.floor(x.progressSec)}`).join(',')}:${Math.floor(state.treasury.cash / 1000)}`;
    }

    const renderKey = `${mode}|${state.seed}|${state.phase}|${state.activeIncident?.id || ''}|${state.quarter}|${(leaderboardEntries || []).length}|${personalBest?.finalValuation || 0}|${dynamicPart}`;
    if (renderKey === lastRenderKey) return;
    lastRenderKey = renderKey;

    overlayEl.classList.remove('hidden');
    overlayEl.classList.toggle('is-quarterly', mode === 'quarterly');
    overlayEl.textContent = '';

    if (mode === 'title') renderTitle(state, personalBest);
    else if (mode === 'hr') renderHrClipboard(state);
    else if (mode === 'ai_lab') renderAiLab(state);
    else if (mode === 'tech_tree') renderTechTree(state, techTreeRoom);
    else if (mode === 'incident') renderIncidentCall(state);
    else if (mode === 'quarterly') renderQuarterlyReview(state);
    else if (mode === 'report') renderReportCard(state, personalBest);
    else if (mode === 'scores') renderScoresModal(leaderboardEntries);
  }

  function makeModalHeader(eyebrowText, eyebrowCls, titleText, closeable = true) {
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
      close.addEventListener('click', () => callbacks.onCloseModal());
      hdr.appendChild(close);
    }
    return hdr;
  }

  function renderTitle(state, personalBest) {
    const card = document.createElement('div');
    card.className = 'overlay-card is-title';

    card.append(
      makeEl('span', 'eyebrow is-cobalt', 'Après Cyber · Park City, UT'),
      makeEl('h1', 'overlay-title title-wordmark', 'Machine Speed'),
      makeEl('p', 'overlay-body', 'Welcome to AI Pets Co.! Hire growing humans in HR, deploy quirky AI Agents in the AI Lab, roll out branching Tech Trees, and survive FY26 crises.')
    );

    const cta = document.createElement('button');
    cta.type = 'button';
    cta.className = 'cta-primary';
    cta.setAttribute('data-testid', 'btn-start');
    cta.textContent = 'Start FY26';
    cta.addEventListener('click', () => callbacks.onStartGame());
    card.appendChild(cta);

    const meta = document.createElement('div');
    meta.className = 'title-meta-row tabular';
    meta.appendChild(makeEl('span', '', `7-Room Office · Seed #${state.seed}`));
    meta.appendChild(makeEl('span', '', 'Humans unlock Tech · AI drifts quarterly'));
    if (personalBest?.finalValuation > 0) {
      meta.appendChild(makeEl('span', '', `Local Best: ${formatMoney(personalBest.finalValuation)}`));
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
    subRow.appendChild(makeEl('span', 'overlay-body', 'Humans grow skills (+0.05×/mo) in their room and UNLOCK Tech Tree deployment slots.'));
    const refreshFee = state.hr?.refreshFee || 10000;
    const refreshBtn = document.createElement('button');
    refreshBtn.type = 'button';
    refreshBtn.className = 'cta-secondary tabular';
    refreshBtn.setAttribute('data-testid', 'btn-refresh-candidates');
    refreshBtn.disabled = state.treasury.cash < refreshFee;
    refreshBtn.textContent = `↻ Refresh Candidates (${formatMoney(refreshFee)})`;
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

      // Skill chips highlighting strongest dept
      const maxSkill = Math.max(...DEPTS.map((d) => cand.skills?.[d] || 0));
      const skillsDiv = document.createElement('div');
      skillsDiv.className = 'cand-skills tabular';
      for (const d of DEPTS) {
        const val = cand.skills?.[d] || 0.8;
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
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'assign-btn';
        btn.disabled = !affordable;
        btn.setAttribute('data-testid', `hire-${cand.id}-${d}`);
        btn.textContent = `→ ${DEPT_LABEL[d]}`;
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

    card.appendChild(makeEl('p', 'overlay-body', 'AI Agents add fast throughput with zero burnout — but they continuously raise Cyber Risk, drift randomly UP or DOWN once per quarter, and NEVER unlock Tech Tree slots.'));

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
        makeEl('span', 'delta-chip is-good', `${model.baseSkill.toFixed(2)}× base`),
        makeEl('span', 'delta-chip is-bad', `+${model.aiRiskPerMonth} Risk/mo`),
        makeEl('span', 'delta-chip is-warn', `Drift ${model.driftMin}..+${model.driftMax}/Q`)
      );
      m.appendChild(stats);

      const affordable = state.treasury.cash >= model.setupCost;
      const assign = document.createElement('div');
      assign.className = 'dept-assign-row';
      for (const d of DEPTS) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'assign-btn';
        btn.disabled = !affordable;
        btn.setAttribute('data-testid', `deploy-${model.id}-${d}`);
        btn.textContent = `Deploy → ${DEPT_LABEL[d]}`;
        btn.addEventListener('click', () => callbacks.onDeployAgent(model.id, d));
        assign.appendChild(btn);
      }
      m.appendChild(assign);
      grid.appendChild(m);
    }
    card.appendChild(grid);

    // Active agents list with Decommission button
    const activeAgents = state.staff.filter((u) => u.kind === 'agent');
    if (activeAgents.length > 0) {
      const hdr = makeEl('div', 'report-stat-label', `Active AI Fleet (${activeAgents.length}) — Decommission to shed Risk & Compute`);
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
        db.textContent = 'Decommission';
        db.addEventListener('click', () => callbacks.onDecommissionAgent(a.id));
        pill.appendChild(db);
        list.appendChild(pill);
      }
      card.appendChild(list);
    }

    overlayEl.appendChild(card);
  }

  // ── Per-Room 2-2-1 Diamond DAG Tech Tree + Elastic Boost Toggle ──
  function renderTechTree(state, roomId) {
    const dept = state.departments[roomId];
    const nodes = (data.upgrades?.capex || []).filter((n) => n.department === roomId);
    const opexDef = (data.upgrades?.elasticOpex || []).find((o) => o.department === roomId);

    const card = document.createElement('div');
    card.className = 'overlay-card is-wide';
    card.appendChild(makeModalHeader(`🔧 ${DEPT_FULL[roomId]} · Tech Tree`, 'is-cobalt', `Upgrade & Deploy`));

    // Human-gated deployment slot banner + Emergency Elastic Boost toggle
    const topBar = document.createElement('div');
    topBar.className = 'report-actions';
    const activeDeploys = (dept.deployments || []).filter((d) => d.status === 'deploying').length;
    const slotText = makeEl('span', 'eyebrow ' + (dept.maxConcurrentDeploys > 0 ? 'is-emerald' : 'is-amber'),
      `👤 Human Deploy Slots: ${activeDeploys} / ${dept.maxConcurrentDeploys} active (Humans only)`);
    topBar.appendChild(slotText);

    if (opexDef) {
      const discounted = Math.round(opexDef.monthlyBurn * (1 - (state.modifiers?.elasticOpexDiscount || 0)));
      const opexBtn = document.createElement('button');
      opexBtn.type = 'button';
      opexBtn.className = `opex-mini-btn tabular${dept.elasticOpexActive && dept.idleWarning ? ' is-idle' : ''}`;
      opexBtn.setAttribute('role', 'switch');
      opexBtn.setAttribute('aria-checked', String(dept.elasticOpexActive));
      opexBtn.setAttribute('data-testid', `opex-${roomId}`);
      opexBtn.textContent = dept.elasticOpexActive
        ? `⚡ ${opexDef.shortName}: ON (-${formatMoney(discounted)}/mo)`
        : `⚡ ${opexDef.shortName}: OFF (${formatMoney(discounted)}/mo)`;
      opexBtn.addEventListener('click', () => callbacks.onToggleOpex(roomId));
      topBar.appendChild(opexBtn);
    }
    card.appendChild(topBar);

    // 2-2-1 Diamond DAG with SVG connector lines
    const dagWrap = document.createElement('div');
    dagWrap.className = 'tech-dag-wrap';

    const linesSvg = svgEl('svg', { class: 'tech-dag-lines', viewBox: '0 0 600 260', preserveAspectRatio: 'none', 'aria-hidden': 'true' });
    const t10Owned = dept.capexOwned.includes(nodes.find((n) => n.tier === 1 && n.col === 0)?.id);
    const t11Owned = dept.capexOwned.includes(nodes.find((n) => n.tier === 1 && n.col === 1)?.id);
    const t20Owned = dept.capexOwned.includes(nodes.find((n) => n.tier === 2 && n.col === 0)?.id);
    const t21Owned = dept.capexOwned.includes(nodes.find((n) => n.tier === 2 && n.col === 1)?.id);

    svgEl('line', { class: `tech-edge${t10Owned ? ' is-unlocked' : ''}`, x1: 185, y1: 62, x2: 215, y2: 62 }, linesSvg);
    svgEl('line', { class: `tech-edge${t11Owned ? ' is-unlocked' : ''}`, x1: 185, y1: 196, x2: 215, y2: 196 }, linesSvg);
    svgEl('line', { class: `tech-edge${t20Owned ? ' is-unlocked' : ''}`, x1: 385, y1: 62, x2: 415, y2: 128 }, linesSvg);
    svgEl('line', { class: `tech-edge${t21Owned ? ' is-unlocked' : ''}`, x1: 385, y1: 196, x2: 415, y2: 128 }, linesSvg);
    dagWrap.appendChild(linesSvg);

    for (const node of nodes) {
      const owned = dept.capexOwned.includes(node.id);
      const dep = (dept.deployments || []).find((d) => d.nodeId === node.id);
      const missingPrereqs = (node.requires || []).filter((r) => !dept.capexOwned.includes(r));
      const affordable = state.treasury.cash >= node.capexCost;

      const nDiv = document.createElement('div');
      let stateCls = 'is-ready';
      let statusLabel = 'Ready';
      if (owned) { stateCls = 'is-owned'; statusLabel = '✓ Live'; }
      else if (dep) {
        const pct = Math.round((dep.progressSec / Math.max(1, dep.totalSec)) * 100);
        if (dep.status === 'paused' || dep.pausedReason === 'needs_human') {
          stateCls = 'is-paused';
          statusLabel = `⚠ Needs Human (${pct}%)`;
        } else {
          stateCls = 'is-deploying';
          statusLabel = `🔧 ${pct}%`;
        }
      } else if (missingPrereqs.length > 0) {
        stateCls = 'is-locked';
        statusLabel = '🔒 Locked';
      }

      nDiv.className = `tech-node ${stateCls}`;
      nDiv.setAttribute('data-tier', String(node.tier));
      nDiv.setAttribute('data-col', String(node.col));
      nDiv.setAttribute('data-testid', `tech-node-${node.id}`);

      const top = document.createElement('div');
      top.className = 'tech-node-top';
      top.append(
        makeEl('span', 'tech-node-title', node.shortName),
        makeEl('span', 'tech-node-status tabular', statusLabel)
      );

      nDiv.append(
        top,
        makeEl('div', 'tech-node-summary', node.summary),
        makeEl('div', 'tech-node-meta tabular', `${formatMoney(node.capexCost)} · ${formatMoney(node.monthlyUpkeep)}/mo · ⏱ ${node.deploySeconds}s`)
      );

      if (node.unlocksBlueOptionLabel) {
        nDiv.appendChild(makeEl('div', 'tech-node-blue', `✦ Blue Option: ${node.unlocksBlueOptionLabel}`));
      }

      if (!owned && !dep) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'tech-deploy-btn tabular';
        btn.disabled = missingPrereqs.length > 0 || !affordable;
        btn.setAttribute('data-testid', `buy-tech-${node.id}`);
        btn.textContent = missingPrereqs.length > 0
          ? 'Requires prior tier'
          : !affordable
            ? `Need ${formatMoney(node.capexCost)}`
            : `Deploy (${node.deploySeconds}s)`;
        btn.addEventListener('click', () => callbacks.onBuyTech(node.id));
        nDiv.appendChild(btn);
      }

      dagWrap.appendChild(nDiv);
    }

    card.appendChild(dagWrap);
    overlayEl.appendChild(card);
  }

  function renderIncidentCall(state) {
    const inc = state.activeIncident;
    const card = document.createElement('div');
    card.className = 'overlay-card';
    card.appendChild(makeModalHeader(`◆ Executive Call · ${String(inc.category || '').replace(/_/g, ' ').toUpperCase()} · Severity ${inc.severity}/3`, inc.severity >= 3 ? 'is-crimson' : 'is-amber', inc.title, false));
    card.appendChild(makeEl('p', 'overlay-body', inc.summary));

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

      const parts = [];
      if (opt.cashDelta) parts.push(`${formatMoney(opt.cashDelta, { signed: true })} Cash`);
      for (const [k, v] of Object.entries(opt.kpiDeltas || {})) {
        if (v) parts.push(`${v > 0 ? '+' : ''}${v} ${shortKpiName(k)}`);
      }
      const hazCount = (opt.hazards || []).length;
      if (hazCount > 0) parts.push(`${hazCount} room ${hazCount === 1 ? 'hazard' : 'hazards'}`);

      btn.append(head, makeEl('span', 'option-desc', opt.description), makeEl('span', 'option-effects tabular', parts.join(' · ') || 'No immediate penalty'));
      if (!isLocked) btn.addEventListener('click', () => callbacks.onChooseIncidentOption(opt.id));
      grid.appendChild(btn);
    }

    card.appendChild(grid);
    overlayEl.appendChild(card);
  }

  function renderQuarterlyReview(state) {
    const card = document.createElement('div');
    card.className = 'overlay-card is-wide';
    const lastQ = state.quarterlyResults?.[state.quarterlyResults.length - 1];
    card.appendChild(makeModalHeader(
      lastQ ? `${lastQ.missed ? '▲' : '●'} Conference Room · Q${lastQ.quarter} Board Review` : `Q${state.quarter} Board Review`,
      lastQ?.missed ? 'is-amber' : 'is-emerald',
      'Pick 1 Strategic Bet',
      false
    ));
    if (lastQ) {
      card.appendChild(makeEl('p', 'overlay-body tabular',
        `Q${lastQ.quarter} Profit: ${formatMoney(lastQ.actualProfit, { signed: true })} vs. Target ${formatMoney(lastQ.targetProfit)}. Missed streak: ${state.missedQuarterStreak}/2.`));
    }

    const grid = document.createElement('div');
    grid.className = 'initiatives-grid';
    for (const init of (state.pendingInitiativeChoices || [])) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'initiative-card';
      btn.setAttribute('data-testid', `init-${init.id}`);
      const top = document.createElement('div');
      top.append(makeEl('div', 'initiative-title', init.title), makeEl('p', 'initiative-desc', init.tagline));
      const badges = document.createElement('div');
      badges.className = 'initiative-badges tabular';
      badges.append(makeEl('span', 'delta-chip is-good', `✓ ${init.benefitLabel}`), makeEl('span', 'delta-chip is-warn', `▲ ${init.costLabel}`));
      btn.append(top, badges);
      btn.addEventListener('click', () => callbacks.onChooseInitiative(init.id));
      grid.appendChild(btn);
    }
    card.appendChild(grid);
    overlayEl.appendChild(card);
  }

  function renderReportCard(state, personalBest) {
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
    const valBox = document.createElement('div');
    valBox.className = 'report-stat-box';
    valBox.append(
      makeEl('div', 'report-stat-label', 'Final Enterprise Valuation'),
      makeEl('div', 'report-stat-value tabular', formatMoney(s?.finalValuation || 0, { compact: false })),
      makeEl('div', 'report-stat-sub tabular', isWin
        ? `Cash ${formatMoney(s.endingCash)} + Annualized ${formatMoney(s.annualizedMonth12Profit)} × ${s.healthMultiplier.toFixed(2)}× Health`
        : `Survived ${s?.monthsSurvived || state.month} / 12 months`)
    );
    const kpiBox = document.createElement('div');
    kpiBox.className = 'report-stat-box tabular';
    kpiBox.append(
      makeEl('div', 'report-stat-label', 'FY26 Office Snapshot'),
      makeEl('div', 'option-desc', `👤 ${s?.humanCount ?? 0} Humans · 🤖 ${s?.agentCount ?? 0} AI Agents · 🔧 ${s?.techsCompleted ?? 0} Techs Live`),
      makeEl('div', 'option-effects', `Incidents: ${s?.incidentsResolved || 0} · ✦ Blue Options: ${s?.blueOptionsUsed || 0}`)
    );
    hero.append(valBox, kpiBox);

    const grid = document.createElement('div');
    grid.className = 'report-grid';
    const sb = s?.spendBreakdown || state.treasury.cumulativeSpend || {};
    const maxSpend = Math.max(100000, sb.capex || 0, sb.elasticOpex || 0, sb.payroll || 0, sb.agentCompute || 0, sb.incidentLoss || 0);
    const spendPanel = document.createElement('div');
    spendPanel.className = 'report-panel';
    spendPanel.appendChild(makeEl('div', 'report-stat-label', 'Spend Breakdown'));
    for (const [label, amt, cls] of [
      ['Tech CapEx', sb.capex || 0, 'spend-capex'],
      ['Payroll + HR', (sb.payroll || 0) + (sb.hrFees || 0), 'spend-payroll'],
      ['AI Compute', sb.agentCompute || 0, 'spend-compute'],
      ['Cloud OpEx', sb.elasticOpex || 0, 'spend-opex'],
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
    bestPanel.append(
      makeEl('div', 'report-stat-label', 'Conference Leaderboard'),
      makeEl('div', 'option-title tabular', `Local Best: ${personalBest ? formatMoney(personalBest.finalValuation, { compact: false }) : 'First Run!'}`),
      makeEl('div', 'option-effects tabular', `Seed #${state.seed}`)
    );
    const lbBtn = document.createElement('button');
    lbBtn.type = 'button';
    lbBtn.className = 'cta-secondary';
    lbBtn.textContent = 'View Top Runs';
    lbBtn.addEventListener('click', () => callbacks.onOpenScores());
    bestPanel.appendChild(lbBtn);
    grid.append(spendPanel, bestPanel);

    const spark = document.createElement('div');
    spark.className = 'spark-insight';
    spark.textContent = s?.missedBlueOption
      ? `✦ Next-Run Spark: Build "${s.missedBlueOption.upgradeName}" earlier to unlock "${s.missedBlueOption.blueOptionLabel}".`
      : '✦ Next-Run Spark: Experiment with balancing growing humans against higher-tier AI agents across Q2–Q4!';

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

  function renderScoresModal(entries) {
    const card = document.createElement('div');
    card.className = 'overlay-card';
    card.appendChild(makeModalHeader('Local Booth Leaderboard', 'is-cobalt', 'Top FY26 Runs'));
    if (!entries || entries.length === 0) {
      card.appendChild(makeEl('p', 'overlay-body', 'No completed runs recorded on this browser yet.'));
    } else {
      const table = document.createElement('table');
      table.className = 'scores-table tabular';
      const thead = document.createElement('thead');
      const hr = document.createElement('tr');
      for (const h of ['#', 'Valuation', 'Archetype', 'Outcome', 'Seed']) {
        hr.appendChild(makeEl('th', '', h));
      }
      thead.appendChild(hr);
      const tbody = document.createElement('tbody');
      entries.slice(0, 10).forEach((e, idx) => {
        const tr = document.createElement('tr');
        for (const v of [
          `#${idx + 1}`,
          formatMoney(e.finalValuation, { compact: false }),
          e.archetype?.title || '—',
          e.outcome === 'victory' ? '● Victory' : `M${e.monthsSurvived} Defeat`,
          `#${e.seed}`
        ]) tr.appendChild(makeEl('td', '', v));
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
    actions.append(makeEl('span', 'option-effects', 'Stored locally in browser'), closeBtn);
    card.appendChild(actions);
    overlayEl.appendChild(card);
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
  if (k === 'aiExposure') return 'Risk';
  if (k === 'securityPosture') return 'Security';
  if (k === 'systemUptime') return 'Uptime';
  if (k === 'customerTrust') return 'Trust';
  return k;
}

function formatDefeatReason(r) {
  if (r === 'insolvency') return 'Insolvency (Overdraft Limit)';
  if (r === 'trust_collapse') return 'Customer Trust Collapsed';
  if (r === 'missed_quarters') return '2 Consecutive Missed Quarters';
  return 'Run Ended';
}
