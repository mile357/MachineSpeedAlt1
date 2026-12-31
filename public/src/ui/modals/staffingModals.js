/**
 * Staffing & Tech Modals: HR Hiring Desk, AI Lab Bot Foundry, Room Upgrades (modals/staffingModals.js)
 */

import {
  HUMAN_SKILL_GROWTH_PER_MONTH,
  HR_REFRESH_FEE,
  MONTH_DURATION_SEC,
  UPGRADE_QUARTER_WORK,
  UPGRADE_STAFFING_THRESHOLD
} from '../../engine/state.js';
import {
  makeEl,
  formatMoney,
  DEPTS,
  DEPT_LABEL,
  DEPT_FULL,
  ROOM_CAPACITY,
  getRoomOccupancy,
  getUnitSkill
} from '../shared.js';
import { renderUnitAvatarSvg } from '../avatar.js';
import { makeModalHeader } from './modalShared.js';

const GOOD_CANDIDATE_SKILL_THRESHOLD = 0.60;

function bindPreview(el, action, callbacks) {
  if (!el || !action) return;
  el.addEventListener('mouseenter', () => callbacks.onPreviewAction?.(action));
  el.addEventListener('focus', () => callbacks.onPreviewAction?.(action));
  el.addEventListener('mouseleave', () => callbacks.onPreviewAction?.(null));
  el.addEventListener('blur', () => callbacks.onPreviewAction?.(null));
}

export function getUnmatchedVacantDepts(state) {
  const candidates = state?.hr?.candidates || [];
  const unmatched = [];
  for (const d of DEPTS) {
    if (getRoomOccupancy(state, d) !== 0) continue;
    const hasGoodMatch = candidates.some((cand) => (
      cand.primaryRole === d
      || cand.role === d
      || (cand.skills?.[d] ?? 0) >= GOOD_CANDIDATE_SKILL_THRESHOLD
    ));
    if (!hasGoodMatch) unmatched.push(d);
  }
  return unmatched;
}

export function renderHrClipboardModal({ overlayEl, state, data, callbacks }) {
  const card = document.createElement('div');
  card.className = 'overlay-card is-wide';
  card.appendChild(makeModalHeader('🧑‍💼 HR Office · Hiring Desk', 'is-cobalt', 'Meet 3 Candidates', true, () => callbacks.onCloseModal()));

  const growthPerMo = data.candidates?.humanGrowth?.perMonthWorked ?? HUMAN_SKILL_GROWTH_PER_MONTH;
  const refreshFee = state.hr?.refreshFee ?? data.candidates?.refreshFee ?? HR_REFRESH_FEE;
  const canAffordRefresh = state.treasury.cash >= refreshFee;
  const unmatchedVacant = getUnmatchedVacantDepts(state);
  const shouldNudgeRefresh = unmatchedVacant.length > 0;

  const toolbar = document.createElement('div');
  toolbar.className = 'hr-toolbar';

  const toolbarCopy = document.createElement('div');
  toolbarCopy.className = 'hr-toolbar-copy';
  toolbarCopy.appendChild(makeEl('span', 'overlay-body', `Humans grow skills (+${growthPerMo.toFixed(2)}×/mo) in their department and build quarterly upgrades using their multiplier.`));

  const refreshBtn = document.createElement('button');
  refreshBtn.type = 'button';
  refreshBtn.className = `hr-refresh-btn tabular${shouldNudgeRefresh ? ' is-refresh-recommended' : ''}`;
  refreshBtn.setAttribute('data-testid', 'btn-refresh-candidates');
  refreshBtn.disabled = !canAffordRefresh;
  const refreshIcon = makeEl('span', 'hr-refresh-icon', '↻');
  refreshIcon.setAttribute('aria-hidden', 'true');
  const refreshLabelText = state.quarter < 4
    ? ` Refresh Candidates (${formatMoney(refreshFee)} · resets Q${Math.min(4, state.quarter + 1)})`
    : ` Refresh Candidates (${formatMoney(refreshFee)})`;
  refreshBtn.append(refreshIcon, makeEl('span', '', refreshLabelText));
  refreshBtn.addEventListener('click', () => callbacks.onRefreshCandidates());

  toolbar.append(toolbarCopy, refreshBtn);
  card.appendChild(toolbar);

  const grid = document.createElement('div');
  grid.className = 'hr-grid';

  const firstOpenRoom = DEPTS.find((d) => getRoomOccupancy(state, d) < ROOM_CAPACITY) || 'dev';

  for (const cand of (state.hr?.candidates || [])) {
    const c = document.createElement('div');
    c.className = 'cand-card';
    c.setAttribute('data-testid', `cand-${cand.id}`);
    const previewRoom = DEPTS.includes(cand.primaryRole) ? cand.primaryRole : firstOpenRoom;
    bindPreview(c, { type: 'HIRE_CANDIDATE', candidateId: cand.id, targetRoom: previewRoom, category: 'people' }, callbacks);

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
      if (!btn.disabled) {
        bindPreview(btn, { type: 'HIRE_CANDIDATE', candidateId: cand.id, targetRoom: d, category: 'people' }, callbacks);
      }
      btn.addEventListener('click', () => callbacks.onHireCandidate(cand.id, d));
      assign.appendChild(btn);
    }

    c.append(head, bio, skillsDiv, cost, assign);
    grid.appendChild(c);
  }

  card.appendChild(grid);
  overlayEl.appendChild(card);
}

export function renderAiLabModal({ overlayEl, state, data, confirmState, callbacks }) {
  const card = document.createElement('div');
  card.className = 'overlay-card is-wide';
  card.appendChild(makeModalHeader('🤖 AI Lab · Bot Foundry', 'is-amber', 'Deploy Autonomous AI Bots', true, () => callbacks.onCloseModal()));

  card.appendChild(makeEl('p', 'overlay-body', 'AI Bots add to a department\'s score multiplier with zero burnout — but they do NOT build upgrades, continuously drag Security down, and drift randomly once per quarter.'));

  const firstOpenRoom = DEPTS.find((d) => getRoomOccupancy(state, d) < ROOM_CAPACITY) || 'dev';
  const grid = document.createElement('div');
  grid.className = 'agent-grid';
  for (const model of (data.agents?.models || [])) {
    const m = document.createElement('div');
    m.className = 'agent-card';
    bindPreview(m, { type: 'DEPLOY_AGENT', modelId: model.id, targetRoom: firstOpenRoom, category: 'ai' }, callbacks);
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
      makeEl('span', 'delta-chip is-good', `${model.baseSkill.toFixed(2)}× score`),
      makeEl('span', 'delta-chip is-bad', `-${model.aiRiskPerMonth} Sec/mo`),
      makeEl('span', 'delta-chip is-warn', `Drift ${model.driftMin}..+${model.driftMax}/Q`),
      makeEl('span', 'delta-chip', 'No Upgrades')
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
      if (!btn.disabled) {
        bindPreview(btn, { type: 'DEPLOY_AGENT', modelId: model.id, targetRoom: d, category: 'ai' }, callbacks);
      }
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
      const effSkill = getUnitSkill(a, a.room);
      pill.appendChild(makeEl('span', '', `🤖 ${a.name} · ${DEPT_LABEL[a.room] || a.room} · ${effSkill.toFixed(2)}×${driftTxt}`));
      const db = document.createElement('button');
      db.type = 'button';
      db.className = 'decomm-btn';
      db.setAttribute('data-testid', `decomm-${a.id}`);
      const baseLabel = `Decommission (-${formatMoney(a.monthlyCompute)})`;
      const isConfirming = confirmState.agentId === a.id;
      db.textContent = isConfirming ? 'Confirm?' : baseLabel;
      if (isConfirming) db.classList.add('is-confirming');
      db.addEventListener('click', () => {
        if (confirmState.agentId === a.id) {
          confirmState.agentId = null;
          callbacks.onDecommissionAgent(a.id);
          return;
        }
        confirmState.agentId = a.id;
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

function buildUpgradeTree(allNodes) {
  const byDeptId = new Map(allNodes.map((n, idx) => [n.id, { node: n, idx }]));
  const depthCache = new Map();

  const getDepth = (id, visiting = new Set()) => {
    if (depthCache.has(id)) return depthCache.get(id);
    if (visiting.has(id)) return 0;
    visiting.add(id);
    const entry = byDeptId.get(id);
    const prereqs = (entry?.node.requires || []).filter((r) => byDeptId.has(r));
    const depth = prereqs.length === 0
      ? 0
      : 1 + Math.max(...prereqs.map((r) => getDepth(r, visiting)));
    visiting.delete(id);
    depthCache.set(id, depth);
    return depth;
  };

  for (const n of allNodes) getDepth(n.id);

  const roots = [];
  const childrenByParent = new Map();

  for (const n of allNodes) {
    const prereqs = (n.requires || []).filter((r) => byDeptId.has(r));
    if (prereqs.length === 0) {
      roots.push(n);
      continue;
    }
    let anchor = prereqs[0];
    for (let i = 1; i < prereqs.length; i += 1) {
      const cand = prereqs[i];
      const dCand = depthCache.get(cand);
      const dAnchor = depthCache.get(anchor);
      if (dCand > dAnchor || (dCand === dAnchor && byDeptId.get(cand).idx > byDeptId.get(anchor).idx)) {
        anchor = cand;
      }
    }
    if (!childrenByParent.has(anchor)) childrenByParent.set(anchor, []);
    childrenByParent.get(anchor).push(n);
  }

  const ordered = [];
  const visited = new Set();
  const visit = (node, depth, hasNextSibling) => {
    if (visited.has(node.id)) return;
    visited.add(node.id);
    ordered.push({ node, depth, hasNextSibling });
    const kids = childrenByParent.get(node.id) || [];
    for (let i = 0; i < kids.length; i += 1) {
      visit(kids[i], depth + 1, i < kids.length - 1);
    }
  };

  for (const root of roots) {
    visit(root, 0, false);
  }
  for (const n of allNodes) {
    if (!visited.has(n.id)) visit(n, 0, false);
  }

  return ordered;
}

export function renderRoomUpgradesModal({ overlayEl, state, data, roomId, callbacks }) {
  const dept = state.departments[roomId];
  const allNodes = (data.upgrades?.capex || []).filter((n) => n.department === roomId);
  const byId = new Map((data.upgrades?.capex || []).map((n) => [n.id, n]));
  const humanSpeed = state.roomHumanMultipliers?.[roomId] ?? 0;
  const activeDep = (dept.deployments || [])[0] || null;
  const inReviewWindow = state.phase === 'kickoff' || state.phase === 'quarterly_review';
  const monthDur = data.fiscalCalendar?.monthDurationSec ?? MONTH_DURATION_SEC;
  const defaultWork = data.upgrades?.capex?.[0]?.deploySeconds ?? UPGRADE_QUARTER_WORK;

  const card = document.createElement('div');
  card.className = 'overlay-card is-wide';
  card.appendChild(makeModalHeader(`🔧 ${DEPT_FULL[roomId]} · Upgrades`, 'is-cobalt', `Choose Q${state.quarter} Upgrade`, true, () => callbacks.onCloseModal()));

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
    `Humans in this department need ≥1.0× combined skill to finish in one quarter (AI Bots don't build tech). Monthly upkeep starts when queued. Department crises pause construction until cleared. Completed upgrades require ≥${UPGRADE_STAFFING_THRESHOLD.toFixed(1)}× department staff for full passive Dept Health boost (0% in deserted departments; Blue Options stay unlocked).`
  );
  card.appendChild(staffingNote);

  if (activeDep) {
    const pct = Math.round((activeDep.progressSec / Math.max(1, activeDep.totalSec)) * 100);
    const busyNote = makeEl(
      'div',
      'spark-insight tabular',
      `🔧 Building now: ${activeDep.name} (${pct}% complete). This build continues through Q${state.quarter}; once it finishes you can pick your next upgrade at the following Quarterly Review.`
    );
    card.appendChild(busyNote);
  }

  const ordered = buildUpgradeTree(allNodes);

  const list = document.createElement('div');
  list.className = 'upgrade-master-list';

  for (const { node, depth, hasNextSibling } of ordered) {
    const owned = dept.capexOwned.includes(node.id);
    const isBuilding = Boolean(activeDep && activeDep.nodeId === node.id);
    const missingPrereqs = (node.requires || []).filter((r) => !dept.capexOwned.includes(r));
    const affordable = state.treasury.cash >= node.capexCost;

    let rowCls = 'upgrade-row';
    if (owned) rowCls += ' is-owned';
    else if (isBuilding) rowCls += ' is-building';
    else if (missingPrereqs.length > 0) rowCls += ' is-locked';
    if (depth > 0) {
      rowCls += ` is-upgrade-child upgrade-depth-${Math.min(depth, 3)}`;
      if (hasNextSibling) rowCls += ' has-next-sibling';
    }

    const row = document.createElement('div');
    row.className = rowCls;
    row.setAttribute('data-testid', `tech-node-${node.id}`);
    const canBuyNode = inReviewWindow && !owned && !isBuilding && !activeDep && missingPrereqs.length === 0 && affordable;
    if (canBuyNode) {
      bindPreview(row, { type: 'BUY_TECH', nodeId: node.id, category: 'tech' }, callbacks);
    }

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
      btn.disabled = !inReviewWindow || Boolean(activeDep) || missingPrereqs.length > 0 || !affordable;
      if (!inReviewWindow) btn.textContent = 'Review Only';
      else if (activeDep) btn.textContent = 'Dept Busy';
      else if (missingPrereqs.length > 0) btn.textContent = 'Locked';
      else if (!affordable) btn.textContent = `Need ${formatMoney(node.capexCost)}`;
      else btn.textContent = `Build (${formatMoney(node.capexCost)})`;
      if (!btn.disabled) {
        bindPreview(btn, { type: 'BUY_TECH', nodeId: node.id, category: 'tech' }, callbacks);
      }
      btn.addEventListener('click', () => callbacks.onBuyTech(node.id));
      right.appendChild(btn);
    }

    row.append(main, right);
    list.appendChild(row);
  }

  card.appendChild(list);
  overlayEl.appendChild(card);
}
