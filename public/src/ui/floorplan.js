/**
 * 7-Room Fauxel-Art Living Office (floorplan.js)
 * Top Support Wing: HR Office (room_hr.jpg), Conference Room (room_conference.jpg),
 *   AI Lab (room_ailab.svg + live animated AI Pets viewport).
 * Central Hallway: SVG transit layer animating boxy SVG Humans & AI Bots.
 * 2×2 Operating Wing: Product/Dev, Security, Servers & Cloud, Help Desk.
 *   Each operating room shows: fauxel backdrop (object-fit: contain), friendly nameplate,
 *   👤/🤖 counts, ONE unmistakable 🔧 Tech Tree button, boxy SVG actors, active Deployment
 *   Wrench pills, Hazard Containment Card (radial ring), and stationary unit chips.
 */

import { createPetsViewport } from './petsViewport.js';
import { formatMoney } from './topStrip.js';

const SVG_NS = 'http://www.w3.org/2000/svg';

function svgEl(tag, attrs = {}, parent = null) {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v !== null && v !== undefined) node.setAttribute(k, String(v));
  }
  if (parent) parent.appendChild(node);
  return node;
}

export const ROOM_ASSETS = {
  hr: './assets/room_hr.jpg',
  conference: './assets/room_conference.jpg',
  ai_lab: './assets/room_ailab.svg',
  dev: './assets/room_dev.jpg',
  sec: './assets/room_sec.jpg',
  infra: './assets/room_infra.jpg',
  cx: './assets/room_cx.jpg'
};

export const PORTRAIT_ASSETS = {
  portrait_1: './assets/portrait_1.jpg',
  portrait_2: './assets/portrait_2.svg',
  portrait_3: './assets/portrait_3.svg',
  portrait_4: './assets/portrait_4.svg',
  portrait_5: './assets/portrait_5.jpg',
  portrait_6: './assets/portrait_6.jpg'
};

const SUPPORT_ROOMS = [
  { id: 'hr', title: 'HR Office', glyph: '🧑‍💼', cta: 'Meet Candidates' },
  { id: 'conference', title: 'Conference Room', glyph: '📊', cta: 'Board Room' },
  { id: 'ai_lab', title: 'AI Lab', glyph: '🤖', cta: 'Build Agents' }
];

const OPS_ROOMS = [
  { id: 'dev', title: 'Product / Dev', kpiKey: 'aiExposure', kpiLabel: 'Risk', lowerIsBetter: true },
  { id: 'sec', title: 'Security', kpiKey: 'securityPosture', kpiLabel: 'Def', lowerIsBetter: false },
  { id: 'infra', title: 'Servers & Cloud', kpiKey: 'systemUptime', kpiLabel: 'Up', lowerIsBetter: false },
  { id: 'cx', title: 'Help Desk', kpiKey: 'customerTrust', kpiLabel: 'Trust', lowerIsBetter: false }
];

const ROLE_SHIRT = {
  dev: '#2563EB',
  sec: '#047857',
  infra: '#EA580C',
  cx: '#7C3AED',
  generalist: '#334155'
};

const SKIN_TONES = ['#F2C9AC', '#E6B89C', '#C6865A', '#8D5524', '#F5D0B5'];
const HAIR_TONES = ['#3B2618', '#1E293B', '#7C2D12', '#52525B', '#2A1C16'];

const RING_R = 19;
const RING_CIRC = 2 * Math.PI * RING_R;

/**
 * Draw a crisp, charming boxy fauxel SVG character (Human OR AI Agent bot).
 */
export function buildActorSvg(unit, { size = 'sm' } = {}) {
  const isAgent = unit.kind === 'agent';
  const svg = svgEl('svg', {
    class: 'actor-svg',
    viewBox: '0 0 32 38',
    'aria-hidden': 'true'
  });

  // Ground shadow
  svgEl('ellipse', { cx: 16, cy: 35, rx: 10, ry: 3, fill: 'rgba(15,23,42,0.22)' }, svg);

  if (isAgent) {
    const color = unit.color || '#6366F1';
    // Antenna
    svgEl('line', { x1: 16, y1: 3, x2: 16, y2: 10, stroke: '#1E293B', 'stroke-width': 2 }, svg);
    svgEl('circle', { cx: 16, cy: 3, r: 3, fill: '#22D3EE', stroke: '#1E293B', 'stroke-width': 1.5 }, svg);
    // Boxy bot body
    svgEl('rect', { x: 7, y: 10, width: 18, height: 15, rx: 3, fill: color, stroke: '#1E293B', 'stroke-width': 2 }, svg);
    // Visor & LED eyes
    svgEl('rect', { x: 10, y: 13, width: 12, height: 7, rx: 1.5, fill: '#0F172A' }, svg);
    svgEl('rect', { x: 12, y: 15.5, width: 3, height: 2.5, fill: '#38BDF8' }, svg);
    svgEl('rect', { x: 17, y: 15.5, width: 3, height: 2.5, fill: '#38BDF8' }, svg);
    // Torso chassis + hover wheels
    svgEl('rect', { x: 9, y: 25, width: 14, height: 7, rx: 2, fill: '#CBD5E1', stroke: '#1E293B', 'stroke-width': 1.8 }, svg);
    svgEl('circle', { cx: 12, cy: 33, r: 2.5, fill: '#1E293B' }, svg);
    svgEl('circle', { cx: 20, cy: 33, r: 2.5, fill: '#1E293B' }, svg);
  } else {
    // Deterministic skin/hair variety from unit.id
    const hash = Array.from(String(unit.id || 'a')).reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
    const skin = SKIN_TONES[hash % SKIN_TONES.length];
    const hair = HAIR_TONES[(hash * 3) % HAIR_TONES.length];
    const shirt = ROLE_SHIRT[unit.role] || '#334155';

    // Legs
    svgEl('rect', { x: 11, y: 28, width: 4, height: 7, fill: '#1E293B' }, svg);
    svgEl('rect', { x: 17, y: 28, width: 4, height: 7, fill: '#1E293B' }, svg);
    // Shirt torso
    svgEl('rect', { x: 9, y: 19, width: 14, height: 10, rx: 2, fill: shirt, stroke: '#1E293B', 'stroke-width': 1.8 }, svg);
    // Arms
    svgEl('rect', { x: 6, y: 20, width: 3.5, height: 7, rx: 1, fill: skin, stroke: '#1E293B', 'stroke-width': 1.3 }, svg);
    svgEl('rect', { x: 22.5, y: 20, width: 3.5, height: 7, rx: 1, fill: skin, stroke: '#1E293B', 'stroke-width': 1.3 }, svg);
    // Head
    svgEl('rect', { x: 9, y: 6, width: 14, height: 13, rx: 2.5, fill: skin, stroke: '#1E293B', 'stroke-width': 1.8 }, svg);
    // Hair cap
    svgEl('rect', { x: 8, y: 4, width: 16, height: 5.5, rx: 2, fill: hair, stroke: '#1E293B', 'stroke-width': 1.5 }, svg);
    // Eyes
    svgEl('rect', { x: 12, y: 12, width: 2.2, height: 2.5, fill: '#1E293B' }, svg);
    svgEl('rect', { x: 17.8, y: 12, width: 2.2, height: 2.5, fill: '#1E293B' }, svg);
    // Smile
    svgEl('line', { x1: 13.5, y1: 16.5, x2: 18.5, y2: 16.5, stroke: '#1E293B', 'stroke-width': 1.3 }, svg);

    // Subtle amber warning dot if Burnout > 50%
    if ((unit.burnout || 0) > 50) {
      svgEl('circle', { cx: 26, cy: 7, r: 4.5, fill: '#F59E0B', stroke: '#1E293B', 'stroke-width': 1.3 }, svg);
      const t = svgEl('text', { x: 26, y: 9.5, 'text-anchor': 'middle', 'font-size': '7', 'font-weight': '900', fill: '#1E293B' }, svg);
      t.textContent = '!';
    }
  }

  return svg;
}

export function createOfficeFloorplan({ officeGridEl, supportRowEl, opsTopEl, opsBottomEl, transitSvgEl, data, callbacks }) {
  const petsViewport = createPetsViewport();
  const supportRefs = {};
  const opsRefs = {};
  const transitNodes = new Map();

  // ── Build Top Row: 3 Diegetic Support Rooms ──
  for (const meta of SUPPORT_ROOMS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'fauxel-room support-room';
    btn.setAttribute('data-room', meta.id);
    btn.setAttribute('data-testid', `room-${meta.id}`);
    btn.setAttribute('aria-label', `${meta.title}: ${meta.cta}`);
    btn.addEventListener('click', () => callbacks.onSupportRoomClick(meta.id));

    const img = document.createElement('img');
    img.className = 'room-backdrop';
    img.src = ROOM_ASSETS[meta.id];
    img.alt = '';
    img.setAttribute('aria-hidden', 'true');
    const scrim = document.createElement('div');
    scrim.className = 'room-scrim';

    const top = document.createElement('div');
    top.className = 'support-top';
    const badge = document.createElement('span');
    badge.className = 'support-badge';
    badge.textContent = `${meta.glyph} ${meta.title}`;
    const pill = document.createElement('span');
    pill.className = 'support-pill tabular';
    pill.textContent = '';
    top.append(badge, pill);

    btn.append(img, scrim, top);

    if (meta.id === 'ai_lab') {
      const petsWrap = document.createElement('div');
      petsWrap.className = 'ai-lab-pets-wrap';
      petsWrap.appendChild(petsViewport.root);
      btn.appendChild(petsWrap);
    }

    const bottom = document.createElement('div');
    bottom.className = 'support-bottom';
    const cta = document.createElement('span');
    cta.className = 'support-cta-chip';
    cta.textContent = meta.cta;
    bottom.appendChild(cta);
    btn.appendChild(bottom);

    supportRowEl.appendChild(btn);
    supportRefs[meta.id] = { btn, pill, cta };
  }

  // ── Build 2×2 Operating Wing ──
  OPS_ROOMS.forEach((meta, idx) => {
    const card = document.createElement('section');
    card.className = 'fauxel-room ops-room';
    card.setAttribute('data-room', meta.id);
    card.setAttribute('data-testid', `room-${meta.id}`);
    card.setAttribute('aria-label', meta.title);

    card.addEventListener('click', (e) => {
      if (e.target.closest('button')) return;
      callbacks.onRoomClick(meta.id);
    });
    card.addEventListener('dragover', (e) => e.preventDefault());
    card.addEventListener('drop', (e) => {
      e.preventDefault();
      const id = e.dataTransfer?.getData('text/plain');
      if (id) callbacks.onDropStaff(id, meta.id);
    });

    const img = document.createElement('img');
    img.className = 'room-backdrop';
    img.src = ROOM_ASSETS[meta.id];
    img.alt = '';
    img.setAttribute('aria-hidden', 'true');
    const scrim = document.createElement('div');
    scrim.className = 'room-scrim';

    // Top Header: Nameplate + 👤/🤖 counts + KPI badge + ONE unmistakable 🔧 Tech Tree button
    const header = document.createElement('div');
    header.className = 'ops-header';
    const titlePill = document.createElement('div');
    titlePill.className = 'ops-title-pill';
    const tName = document.createElement('span');
    tName.textContent = meta.title;
    const countPip = document.createElement('span');
    countPip.className = 'ops-slot-pip tabular';
    countPip.textContent = '👤 0 · 🤖 0';
    titlePill.append(tName, countPip);

    const kpiBadge = document.createElement('span');
    kpiBadge.className = 'kpi-badge tabular is-good';
    kpiBadge.setAttribute('data-testid', `kpi-${meta.id}`);

    const rightGrp = document.createElement('div');
    rightGrp.className = 'dock-right-actions';
    rightGrp.appendChild(kpiBadge);

    header.append(titlePill, rightGrp);

    // Status row (surge / idle OpEx nudge)
    const statusRow = document.createElement('div');
    statusRow.className = 'ops-status-row';

    // Selection-IS-Preview banner
    const previewBanner = document.createElement('div');
    previewBanner.className = 'room-preview-banner hidden';

    // Self-retiring onboarding speech cue
    const cueEl = document.createElement('div');
    cueEl.className = 'onboarding-cue hidden';
    cueEl.setAttribute('role', 'status');
    cueEl.setAttribute('data-testid', `cue-${meta.id}`);

    // Band 2: Live Floor (Deployment Wrenches + Boxy SVG Characters + Hazard Ring)
    const floor = document.createElement('div');
    floor.className = 'ops-floor';

    const leftStack = document.createElement('div');
    leftStack.className = 'floor-left-stack';
    const deployStrip = document.createElement('div');
    deployStrip.className = 'deploy-strip';
    const actorsRow = document.createElement('div');
    actorsRow.className = 'floor-actors';
    leftStack.append(deployStrip, actorsRow);

    const hazardSlot = document.createElement('div');
    hazardSlot.className = 'hazard-slot hidden';
    floor.append(leftStack, hazardSlot);

    // Band 3: Compact Frosted Dock (stationary unit chips + ONE 🔧 Tech Tree button)
    const dock = document.createElement('div');
    dock.className = 'ops-dock';
    const unitChips = document.createElement('div');
    unitChips.className = 'dock-unit-chips';

    const techBtn = document.createElement('button');
    techBtn.type = 'button';
    techBtn.className = 'tech-tree-btn tabular';
    techBtn.setAttribute('data-testid', `tech-btn-${meta.id}`);
    techBtn.textContent = '🔧 Tech Tree 0/5';
    techBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      callbacks.onOpenTechTree(meta.id);
    });

    dock.append(unitChips, techBtn);
    card.append(img, scrim, header, statusRow, previewBanner, cueEl, floor, dock);

    if (idx < 2) opsTopEl.appendChild(card);
    else opsBottomEl.appendChild(card);

    opsRefs[meta.id] = {
      meta,
      card,
      countPip,
      kpiBadge,
      statusRow,
      previewBanner,
      cueEl,
      deployStrip,
      actorsRow,
      hazardSlot,
      unitChips,
      techBtn,
      lastKeys: { status: '', actors: '', chips: '', deploys: '', hazardId: '' },
      hazardRefs: null
    };
  });

  function update(state, uiState) {
    if (!state) return;
    const { selectedStaffId, selectedPreview, activeCue, darkTheme, reduceMotion } = uiState;

    const anyHazard = Object.values(state.departments).some((d) => Boolean(d.activeHazard));
    const calMonth = data.fiscalCalendar?.months?.[state.month - 1] || null;
    const surgeLabel = calMonth?.surgeActive ? calMonth.milestoneLabel : '';

    // Support rooms update
    const hrCount = state.hr?.candidates?.length ?? 3;
    supportRefs.hr.pill.textContent = `Hire (${hrCount})`;
    supportRefs.hr.pill.className = 'support-pill is-cobalt tabular';

    const isReview = state.phase === 'quarterly_review';
    supportRefs.conference.btn.classList.toggle('is-review-active', isReview);
    supportRefs.conference.pill.textContent = isReview ? `Q${state.quarter} Vote!` : `Q${state.quarter} Ready`;
    supportRefs.conference.pill.className = `support-pill tabular${isReview ? ' is-amber' : ''}`;

    const activeAgents = state.staff.filter((u) => u.kind === 'agent').length;
    supportRefs.ai_lab.pill.textContent = `${activeAgents} Active`;
    supportRefs.ai_lab.pill.className = `support-pill tabular${activeAgents > 0 ? ' is-emerald' : ''}`;

    petsViewport.update({
      frozen: anyHazard,
      dark: darkTheme,
      reducedMotion: reduceMotion,
      month: state.month,
      revMultiplier: state.modifiers?.devRevenueMultiplier || 1,
      surgeLabel,
      started: state.phase !== 'title'
    });

    // Operating rooms update
    for (const meta of OPS_ROOMS) {
      const ref = opsRefs[meta.id];
      const dept = state.departments[meta.id];
      const kpiVal = state.kpis[meta.kpiKey];
      const { cls, glyph } = classifyKpi(kpiVal, meta.lowerIsBetter);
      const valText = meta.id === 'infra' ? `${kpiVal.toFixed(kpiVal >= 99 ? 1 : 0)}%` : `${Math.round(kpiVal)}%`;
      ref.kpiBadge.className = `kpi-badge tabular ${cls}`;
      ref.kpiBadge.textContent = `${glyph} ${meta.kpiLabel} ${valText}`;

      const roomUnits = state.staff.filter((u) => u.room === meta.id && !u.targetRoom);
      const inboundUnits = state.staff.filter((u) => u.targetRoom === meta.id);
      const humanCount = roomUnits.filter((u) => (u.kind || 'human') === 'human').length;
      const agentCount = roomUnits.filter((u) => u.kind === 'agent').length;
      ref.countPip.textContent = `👤 ${humanCount} · 🤖 ${agentCount}`;
      ref.countPip.classList.toggle('is-zero', humanCount === 0 && (dept.deployments || []).length > 0);

      // Tech Tree button label shows unlocked count + live wrench/pause badge
      const ownedCount = (dept.capexOwned || []).length;
      const deploying = (dept.deployments || []).length;
      const anyPaused = (dept.deployments || []).some((d) => d.status === 'paused' && d.pausedReason === 'needs_human');
      ref.techBtn.textContent = anyPaused
        ? `⚠ Tech (${ownedCount}/5)`
        : deploying > 0
          ? `🔧 Deploying (${ownedCount}/5)`
          : `🔧 Tech Tree ${ownedCount}/5`;

      // Highlight drop target + Selection-IS-Preview banner
      const hasHazard = Boolean(dept.activeHazard);
      ref.card.classList.toggle('has-hazard', hasHazard);
      const roomPrev = selectedStaffId && selectedPreview?.valid ? selectedPreview.rooms?.[meta.id] : null;
      if (roomPrev) {
        const isStrong = roomPrev.multiplier >= 1.25;
        const isWeak = roomPrev.multiplier < 0.95;
        ref.card.classList.add('is-drop-target');
        ref.card.classList.toggle('is-strong', isStrong);
        ref.card.classList.toggle('is-weak', isWeak);
        ref.previewBanner.className = `room-preview-banner ${isStrong ? 'is-strong' : isWeak ? 'is-weak' : 'is-neutral'}`;
        const slotHint = roomPrev.unlocksDeploySlot ? ' · +Tech Slot' : ' · Bot Only';
        const base = roomPrev.transitSec > 0 ? `${roomPrev.multiplier.toFixed(1)}× · ${roomPrev.transitSec.toFixed(1)}s` : `${roomPrev.multiplier.toFixed(1)}× Here`;
        ref.previewBanner.textContent = `${base}${slotHint}${roomPrev.transitSec > 0 ? ' — Move here' : ''}`;
      } else {
        ref.card.classList.remove('is-drop-target', 'is-strong', 'is-weak');
        ref.previewBanner.className = 'room-preview-banner hidden';
      }

      // Status chips (Surge / Idle Cloud Boost nudge)
      const isSurgeHere = Boolean(calMonth?.surgeActive && (calMonth.surgeDepartments || []).includes(meta.id));
      const statusKey = `${isSurgeHere}|${dept.elasticOpexActive}|${dept.idleWarning}|${surgeLabel}`;
      if (ref.lastKeys.status !== statusKey) {
        ref.lastKeys.status = statusKey;
        ref.statusRow.textContent = '';
        if (isSurgeHere) {
          const c = document.createElement('span');
          c.className = 'floor-chip is-surge';
          c.textContent = `${calMonth.milestoneIcon || '⚡'} ${calMonth.milestoneLabel}`;
          ref.statusRow.appendChild(c);
        }
        if (dept.elasticOpexActive && dept.idleWarning) {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'floor-chip is-idle-nudge';
          btn.textContent = '▲ Cloud Boost idle — Pause';
          btn.addEventListener('click', (e) => {
            e.stopPropagation();
            callbacks.onToggleOpex(meta.id);
          });
          ref.statusRow.appendChild(btn);
        }
      }

      // Active Deployment Wrench Pills
      const depList = dept.deployments || [];
      const depKey = depList.map((d) => `${d.nodeId}:${d.status}:${d.pausedReason}:${Math.round((d.progressSec / Math.max(1, d.totalSec)) * 20)}`).join('|');
      if (ref.lastKeys.deploys !== depKey) {
        ref.lastKeys.deploys = depKey;
        ref.deployStrip.textContent = '';
        for (const dep of depList.slice(0, 2)) {
          const pct = Math.max(0, Math.min(100, (dep.progressSec / Math.max(1, dep.totalSec)) * 100));
          const isPaused = dep.status === 'paused' || dep.pausedReason === 'needs_human';
          const pill = document.createElement('button');
          pill.type = 'button';
          pill.className = `deploy-pill tabular${isPaused ? ' is-paused' : ''}`;
          pill.addEventListener('click', (e) => {
            e.stopPropagation();
            callbacks.onOpenTechTree(meta.id);
          });
          const lbl = document.createElement('span');
          lbl.textContent = isPaused
            ? `⚠ ${dep.shortName}: Needs Human`
            : `🔧 ${dep.shortName} ${Math.round(pct)}%`;
          const bar = svgEl('svg', { class: 'deploy-bar-svg', viewBox: '0 0 58 6', preserveAspectRatio: 'none', 'aria-hidden': 'true' });
          svgEl('rect', { class: 'deploy-bar-bg', x: 0, y: 0, width: 58, height: 6, rx: 3 }, bar);
          svgEl('rect', { class: 'deploy-bar-fill', x: 0, y: 0, width: (0.58 * pct).toFixed(1), height: 6, rx: 3 }, bar);
          pill.append(lbl, bar);
          ref.deployStrip.appendChild(pill);
        }
      }

      // Boxy SVG Actors on the room floor
      const actorsKey = [
        ...roomUnits.map((u) => `${u.id}:${u.id === selectedStaffId ? 1 : 0}:${getUnitSkill(u, meta.id).toFixed(2)}:${u.burnout > 50 ? 1 : 0}:${u.lastDriftDelta || 0}`),
        ...inboundUnits.map((u) => `in:${u.id}`)
      ].join('|');
      if (ref.lastKeys.actors !== actorsKey) {
        ref.lastKeys.actors = actorsKey;
        ref.actorsRow.textContent = '';
        for (const u of roomUnits) {
          const b = document.createElement('button');
          b.type = 'button';
          b.className = `actor-btn${u.id === selectedStaffId ? ' is-selected' : ''}`;
          b.setAttribute('data-testid', `actor-${u.id}`);
          b.addEventListener('click', (e) => {
            e.stopPropagation();
            callbacks.onSelectStaff(u.id);
          });
          b.appendChild(buildActorSvg(u));
          const tag = document.createElement('span');
          const sk = getUnitSkill(u, meta.id);
          const drift = u.kind === 'agent' ? (u.lastDriftDelta || 0) : 0;
          tag.className = `actor-tag tabular${drift > 0 ? ' is-drift-up' : drift < 0 ? ' is-drift-down' : ''}`;
          tag.textContent = `${u.kind === 'agent' ? 'AI' : u.name.split(' ')[0]} ${sk.toFixed(1)}×${drift > 0 ? '▲' : drift < 0 ? '▼' : ''}`;
          b.appendChild(tag);
          ref.actorsRow.appendChild(b);
        }
        for (const u of inboundUnits) {
          const sp = document.createElement('span');
          sp.className = 'actor-tag';
          sp.textContent = `→ ${u.name.split(' ')[0]}`;
          ref.actorsRow.appendChild(sp);
        }
      }

      // Stationary Unit Chips in Dock
      const chipsKey = roomUnits.map((u) => `${u.id}:${u.id === selectedStaffId ? 1 : 0}:${u.burnout > 50 ? 1 : 0}:${getUnitSkill(u, meta.id).toFixed(1)}`).join('|');
      if (ref.lastKeys.chips !== chipsKey) {
        ref.lastKeys.chips = chipsKey;
        ref.unitChips.textContent = '';
        for (const u of roomUnits) {
          const chip = document.createElement('button');
          chip.type = 'button';
          chip.className = `unit-chip${u.kind === 'agent' ? ' is-agent' : ''}${u.burnout > 50 ? ' is-burnout' : ''}`;
          chip.setAttribute('aria-pressed', String(u.id === selectedStaffId));
          chip.setAttribute('data-testid', `staff-chip-${u.id}`);
          chip.setAttribute('draggable', 'true');
          chip.title = `${u.name} (${u.kind === 'agent' ? 'AI Agent — no Tech slots' : 'Human — unlocks Tech slot'})`;
          chip.addEventListener('click', (e) => {
            e.stopPropagation();
            callbacks.onSelectStaff(u.id);
          });
          chip.addEventListener('dragstart', (e) => {
            e.dataTransfer?.setData('text/plain', u.id);
            callbacks.onSelectStaff(u.id, { fromDrag: true });
          });
          const top = document.createElement('span');
          top.className = 'unit-chip-top';
          top.textContent = u.kind === 'agent' ? '🤖' : u.initials;
          const sub = document.createElement('span');
          sub.className = 'unit-chip-sub tabular';
          sub.textContent = `${getUnitSkill(u, meta.id).toFixed(1)}×`;
          chip.append(top, sub);
          ref.unitChips.appendChild(chip);
        }
      }

      // Hazard Containment Card with Radial Ring
      if (dept.activeHazard) {
        const h = dept.activeHazard;
        if (ref.lastKeys.hazardId !== h.id || !ref.hazardRefs) {
          ref.lastKeys.hazardId = h.id;
          ref.hazardSlot.className = 'hazard-slot';
          ref.hazardSlot.textContent = '';

          const cardBtn = document.createElement('button');
          cardBtn.type = 'button';
          cardBtn.className = 'hazard-card';
          cardBtn.setAttribute('data-testid', `hazard-${meta.id}`);
          cardBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            callbacks.onHazardClick(meta.id);
          });

          const ringSvg = svgEl('svg', { class: 'hazard-ring-svg', viewBox: '0 0 48 48', 'aria-hidden': 'true' });
          svgEl('circle', { class: 'hazard-ring-track', cx: 24, cy: 24, r: RING_R }, ringSvg);
          const ringFill = svgEl('circle', {
            class: 'hazard-ring-fill',
            cx: 24, cy: 24, r: RING_R,
            'stroke-dasharray': RING_CIRC.toFixed(2),
            'stroke-dashoffset': '0'
          }, ringSvg);
          const ringText = svgEl('text', { class: 'hazard-ring-text tabular', x: 24, y: 24 }, ringSvg);

          const hm = document.createElement('div');
          hm.className = 'hazard-meta';
          const ht = document.createElement('div');
          ht.className = 'hazard-title';
          ht.textContent = `◆ ${h.title}`;
          const hd = document.createElement('div');
          hd.className = 'hazard-drain tabular';
          hd.textContent = h.perSecDrain?.cash ? `-${formatMoney(h.perSecDrain.cash)}/s` : 'Active crisis';
          const barSvg = svgEl('svg', { class: 'hazard-bar-svg', viewBox: '0 0 110 6', preserveAspectRatio: 'none', 'aria-hidden': 'true' });
          svgEl('rect', { class: 'hazard-bar-bg', x: 0, y: 0, width: 110, height: 6, rx: 3 }, barSvg);
          const barFill = svgEl('rect', { class: 'hazard-bar-fill', x: 0, y: 0, width: 0, height: 6, rx: 3 }, barSvg);
          const cta = document.createElement('div');
          cta.className = 'hazard-cta';
          cta.textContent = 'Tap to call backup →';
          hm.append(ht, hd, barSvg, cta);
          cardBtn.append(ringSvg, hm);
          ref.hazardSlot.appendChild(cardBtn);
          ref.hazardRefs = { ringFill, ringText, barFill };
        }
        const frac = Math.max(0, Math.min(1, h.remainingSec / Math.max(1, h.durationSec)));
        ref.hazardRefs.ringFill.setAttribute('stroke-dashoffset', (RING_CIRC * (1 - frac)).toFixed(2));
        ref.hazardRefs.ringText.textContent = `${Math.ceil(Math.max(0, h.remainingSec))}s`;
        const workFrac = Math.max(0, Math.min(1, h.workDone / Math.max(1, h.workRequired)));
        ref.hazardRefs.barFill.setAttribute('width', (110 * workFrac).toFixed(1));
      } else if (ref.lastKeys.hazardId !== '') {
        ref.lastKeys.hazardId = '';
        ref.hazardSlot.className = 'hazard-slot hidden';
        ref.hazardSlot.textContent = '';
        ref.hazardRefs = null;
      }

      // Onboarding cue
      if (activeCue && activeCue.room === meta.id) {
        ref.cueEl.classList.remove('hidden');
        ref.cueEl.textContent = activeCue.text;
      } else {
        ref.cueEl.classList.add('hidden');
      }
    }

    updateTransitActors(state);
  }

  function getRoomEl(roomId) {
    if (supportRefs[roomId]) return supportRefs[roomId].btn;
    if (opsRefs[roomId]) return opsRefs[roomId].card;
    return null;
  }

  function updateTransitActors(state) {
    const rect = officeGridEl.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;
    transitSvgEl.setAttribute('viewBox', `0 0 ${rect.width} ${rect.height}`);

    const activeIds = new Set();
    const hallwayY = 234; // center of horizontal hallway band

    for (const u of state.staff) {
      if (!u.targetRoom || !u.originRoom) continue;
      activeIds.add(u.id);
      const srcEl = getRoomEl(u.originRoom);
      const dstEl = getRoomEl(u.targetRoom);
      if (!srcEl || !dstEl) continue;

      const sr = srcEl.getBoundingClientRect();
      const dr = dstEl.getBoundingClientRect();
      const p0x = sr.left - rect.left + sr.width / 2;
      const p0y = sr.top - rect.top + sr.height / 2;
      const p3x = dr.left - rect.left + dr.width / 2;
      const p3y = dr.top - rect.top + dr.height / 2;

      const t = Math.max(0, Math.min(1, u.transitProgress || 0));
      let x, y;
      if (t < 0.25) {
        const k = t / 0.25;
        x = p0x;
        y = p0y + (hallwayY - p0y) * k;
      } else if (t < 0.75) {
        const k = (t - 0.25) / 0.5;
        x = p0x + (p3x - p0x) * k;
        y = hallwayY;
      } else {
        const k = (t - 0.75) / 0.25;
        x = p3x;
        y = hallwayY + (p3y - hallwayY) * k;
      }

      let g = transitNodes.get(u.id);
      if (!g) {
        g = svgEl('g', {}, transitSvgEl);
        svgEl('circle', { cx: 0, cy: 0, r: 16, fill: u.kind === 'agent' ? (u.color || '#6366F1') : (ROLE_SHIRT[u.role] || '#334155'), stroke: '#FFFFFF', 'stroke-width': 2.5 }, g);
        const txt = svgEl('text', { x: 0, y: 4, 'text-anchor': 'middle', fill: '#FFFFFF', 'font-size': '10', 'font-weight': '800' }, g);
        txt.textContent = u.kind === 'agent' ? 'AI' : u.initials;
        transitNodes.set(u.id, g);
      }
      g.setAttribute('transform', `translate(${x.toFixed(1)}, ${y.toFixed(1)})`);
    }

    for (const [id, node] of transitNodes.entries()) {
      if (!activeIds.has(id)) {
        node.remove();
        transitNodes.delete(id);
      }
    }
  }

  return { update };
}

export function getUnitSkill(unit, deptId) {
  if (!unit) return 1.0;
  if (unit.kind === 'agent') return Number(unit.skill ?? 1.0);
  if (unit.skills && typeof unit.skills[deptId] === 'number') return unit.skills[deptId];
  return unit.role === deptId ? 1.5 : (unit.role === 'generalist' ? 1.0 : 0.8);
}

function classifyKpi(val, lowerIsBetter) {
  if (lowerIsBetter) {
    if (val >= 60) return { cls: 'is-crit', glyph: '◆' };
    if (val >= 35) return { cls: 'is-warn', glyph: '▲' };
    return { cls: 'is-good', glyph: '●' };
  }
  if (val < 40) return { cls: 'is-crit', glyph: '◆' };
  if (val < 70) return { cls: 'is-warn', glyph: '▲' };
  return { cls: 'is-good', glyph: '●' };
}
