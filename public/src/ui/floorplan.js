/**
 * 2×2 Architectural Office Floorplan + Central Corridor Cross (floorplan.js)
 * Uniform 3-Band Room Cards (NO Bottom Bar):
 *   Band 1 (44px): Glyph + Title + CapEx owned pips + 1-to-1 KPI badge
 *   Band 2 (flex): Live floor pawns + AI Pets Viewport (Dev) + Radial Hazard Card
 *   Band 3 (68px): Stationary 48x48 Staff Chips + Hire | CapEx 2-tap | OpEx 1-tap toggle
 *
 * Updates targeted DOM nodes cleanly so clicks/focus/2-tap confirms never flicker on ticks.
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

const ROOMS = [
  { id: 'dev', title: 'Product / Dev', glyph: '⚡', kpiKey: 'aiExposure', kpiLabel: 'Exposure', lowerIsBetter: true },
  { id: 'sec', title: 'Security', glyph: '🛡', kpiKey: 'securityPosture', kpiLabel: 'Posture', lowerIsBetter: false },
  { id: 'infra', title: 'Platform / Infra', glyph: '🖥', kpiKey: 'systemUptime', kpiLabel: 'Uptime', lowerIsBetter: false },
  { id: 'cx', title: 'Help Desk / CX', glyph: '💬', kpiKey: 'customerTrust', kpiLabel: 'Trust', lowerIsBetter: false }
];

const ROLE_SHORT = {
  dev: 'DEV',
  sec: 'SEC',
  infra: 'INF',
  cx: 'CX',
  generalist: 'FLX'
};

const ROLE_COLOR = {
  dev: '#1D4ED8',
  sec: '#047857',
  infra: '#4338CA',
  cx: '#B45309',
  generalist: '#334155'
};

const RING_R = 23;
const RING_CIRC = 2 * Math.PI * RING_R;
const BURNOUT_R = 22;
const BURNOUT_CIRC = 2 * Math.PI * BURNOUT_R;

export function createFloorplan({ containerEl, transitSvgEl, data, callbacks }) {
  const petsViewport = createPetsViewport();
  const roomRefs = {};
  const transitNodes = new Map();

  // Build 4 uniform 3-band room cards ONCE
  for (const meta of ROOMS) {
    const card = document.createElement('section');
    card.className = 'room-card';
    card.setAttribute('data-room', meta.id);
    card.setAttribute('data-testid', `room-${meta.id}`);
    card.setAttribute('aria-label', meta.title);

    // Click anywhere on room card while a staff member is selected → dispatch
    card.addEventListener('click', (e) => {
      if (e.target.closest('button')) return;
      callbacks.onRoomClick(meta.id);
    });

    // Optional desktop drag-and-drop onto room
    card.addEventListener('dragover', (e) => {
      e.preventDefault();
    });
    card.addEventListener('drop', (e) => {
      e.preventDefault();
      const staffId = e.dataTransfer?.getData('text/plain');
      if (staffId) callbacks.onDropStaff(staffId, meta.id);
    });

    // Band 1: Identity & KPI (44px)
    const header = document.createElement('div');
    header.className = 'room-band-header';

    const ident = document.createElement('div');
    ident.className = 'room-identity';
    const glyph = document.createElement('span');
    glyph.className = 'room-glyph';
    glyph.setAttribute('aria-hidden', 'true');
    glyph.textContent = meta.glyph;
    const title = document.createElement('h2');
    title.className = 'room-title';
    title.textContent = meta.title;
    const capexPips = document.createElement('div');
    capexPips.className = 'room-capex-pips';
    ident.append(glyph, title, capexPips);

    const kpiBadge = document.createElement('div');
    kpiBadge.className = 'kpi-badge tabular is-good';
    kpiBadge.setAttribute('data-testid', `kpi-${meta.id}`);
    header.append(ident, kpiBadge);

    // Band 2: Live Floor (flex: 1)
    const floor = document.createElement('div');
    floor.className = 'room-band-floor';

    const previewBanner = document.createElement('div');
    previewBanner.className = 'room-preview-banner hidden';

    const floorPawnsArea = document.createElement('div');
    floorPawnsArea.className = 'floor-pawns-area';

    const statusRow = document.createElement('div');
    statusRow.className = 'floor-status-row';

    const pawnsRow = document.createElement('div');
    pawnsRow.className = 'floor-pawns-row';

    floorPawnsArea.append(statusRow, pawnsRow);
    floor.append(previewBanner, floorPawnsArea);

    // Product / Dev embeds the Live AI Pets SVG Viewport
    if (meta.id === 'dev') {
      floor.appendChild(petsViewport.root);
    }

    // Slot for Hazard Containment Card (inserted/updated only when hazard changes)
    const hazardSlot = document.createElement('div');
    hazardSlot.className = 'hazard-slot hidden';
    floor.appendChild(hazardSlot);

    // Self-retiring inline onboarding cue slot
    const cueEl = document.createElement('div');
    cueEl.className = 'onboarding-cue hidden';
    cueEl.setAttribute('role', 'status');
    cueEl.setAttribute('data-testid', `cue-${meta.id}`);
    floor.appendChild(cueEl);

    // Band 3: Stationary Action Dock (68px, ZERO drawers)
    const dock = document.createElement('div');
    dock.className = 'room-band-dock';

    const staffGroup = document.createElement('div');
    staffGroup.className = 'dock-staff-group';

    const budgetGroup = document.createElement('div');
    budgetGroup.className = 'dock-budget-group';

    // CapEx 2-Tap Inline Confirm Slot
    const capexBtn = document.createElement('button');
    capexBtn.type = 'button';
    capexBtn.className = 'capex-btn';
    capexBtn.setAttribute('data-testid', `capex-${meta.id}`);
    const capexName = document.createElement('span');
    capexName.className = 'capex-name';
    const capexMeta = document.createElement('span');
    capexMeta.className = 'capex-meta tabular';
    const capexBlue = document.createElement('span');
    capexBlue.className = 'capex-blue';
    capexBtn.append(capexName, capexMeta, capexBlue);
    capexBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const id = capexBtn.dataset.upgradeId;
      if (id) callbacks.onCapexClick(id);
    });

    // Elastic OpEx 1-Tap Reversible Toggle Switch
    const opexBtn = document.createElement('button');
    opexBtn.type = 'button';
    opexBtn.className = 'opex-toggle';
    opexBtn.setAttribute('role', 'switch');
    opexBtn.setAttribute('aria-checked', 'false');
    opexBtn.setAttribute('data-testid', `opex-${meta.id}`);
    const opexText = document.createElement('span');
    opexText.className = 'opex-text';
    const opexLabel = document.createElement('span');
    opexLabel.className = 'opex-label';
    const opexBurn = document.createElement('span');
    opexBurn.className = 'opex-burn tabular';
    opexText.append(opexLabel, opexBurn);
    const swTrack = document.createElement('span');
    swTrack.className = 'switch-track';
    const swThumb = document.createElement('span');
    swThumb.className = 'switch-thumb';
    swTrack.appendChild(swThumb);
    opexBtn.append(opexText, swTrack);
    opexBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      callbacks.onToggleOpex(meta.id);
    });

    budgetGroup.append(capexBtn, opexBtn);
    dock.append(staffGroup, budgetGroup);

    card.append(header, floor, dock);
    containerEl.appendChild(card);

    roomRefs[meta.id] = {
      meta,
      card,
      capexPips,
      kpiBadge,
      previewBanner,
      statusRow,
      pawnsRow,
      hazardSlot,
      cueEl,
      staffGroup,
      capexBtn,
      capexName,
      capexMeta,
      capexBlue,
      opexBtn,
      opexLabel,
      opexBurn,
      lastKeys: {
        pips: '',
        status: '',
        pawns: '',
        dockStaff: '',
        hazardId: ''
      },
      hazardRefs: null
    };
  }

  // Helper: lookup CapEx / OpEx / Staff data
  const capexByRoom = { dev: [], sec: [], infra: [], cx: [] };
  for (const c of (data.upgrades?.capex || [])) {
    if (capexByRoom[c.department]) capexByRoom[c.department].push(c);
  }
  const opexByRoom = {};
  for (const o of (data.upgrades?.elasticOpex || [])) {
    opexByRoom[o.department] = o;
  }
  const archetypeByRole = {};
  for (const a of (data.upgrades?.staffArchetypes || [])) {
    archetypeByRole[a.role] = a;
  }

  function update(state, uiState) {
    if (!state) return;
    const { selectedStaffId, selectedPreview, armedCapexId, armedHireRoom, activeCue, darkTheme, reduceMotion } = uiState;

    const anyHazard = Object.values(state.departments).some((d) => Boolean(d.activeHazard));
    const calMonth = data.fiscalCalendar?.months?.[state.month - 1] || null;
    const surgeLabel = calMonth?.surgeActive ? calMonth.milestoneLabel : '';

    // Update AI Pets Viewport (freezes immediately when any hazard is active!)
    petsViewport.update({
      frozen: anyHazard,
      dark: darkTheme,
      reducedMotion: reduceMotion,
      month: state.month,
      revMultiplier: state.modifiers?.devRevenueMultiplier || 1,
      surgeLabel,
      started: state.phase !== 'title'
    });

    for (const meta of ROOMS) {
      const ref = roomRefs[meta.id];
      const dept = state.departments[meta.id];
      const kpiVal = state.kpis[meta.kpiKey];

      // 1. KPI Badge (color + redundant shape + tabular-nums)
      const { cls, glyph } = classifyKpi(kpiVal, meta.lowerIsBetter);
      const formattedVal = meta.id === 'infra' ? `${kpiVal.toFixed(kpiVal >= 99 ? 1 : 0)}%` : `${Math.round(kpiVal)}%`;
      ref.kpiBadge.className = `kpi-badge tabular ${cls}`;
      ref.kpiBadge.textContent = `${glyph} ${meta.kpiLabel}: ${formattedVal}`;

      // 2. CapEx Owned Pips in Header
      const pipsKey = dept.capexOwned.join(',');
      if (ref.lastKeys.pips !== pipsKey) {
        ref.lastKeys.pips = pipsKey;
        ref.capexPips.textContent = '';
        for (const id of dept.capexOwned) {
          const item = capexByRoom[meta.id].find((c) => c.id === id);
          if (!item) continue;
          const pip = document.createElement('span');
          pip.className = 'capex-pip';
          pip.textContent = `✦ ${item.shortName}`;
          ref.capexPips.appendChild(pip);
        }
      }

      // 3. Room Highlight & Selection-IS-Preview Banner
      const hasHazard = Boolean(dept.activeHazard);
      ref.card.classList.toggle('has-hazard', hasHazard);

      const roomPrev = selectedStaffId && selectedPreview?.valid ? selectedPreview.rooms?.[meta.id] : null;
      if (roomPrev) {
        const isSpec = roomPrev.isHome && roomPrev.multiplier > 1.0;
        const isGen = selectedPreview.role === 'generalist';
        ref.card.classList.add('is-drop-target');
        ref.card.classList.toggle('is-specialist', isSpec);
        ref.card.classList.toggle('is-away', !isSpec && !isGen);
        ref.previewBanner.className = `room-preview-banner ${isSpec ? 'is-specialist' : isGen ? 'is-generalist' : 'is-away'}`;
        ref.previewBanner.textContent = roomPrev.transitSec > 0 ? `${roomPrev.label} — Tap room` : roomPrev.label;
      } else {
        ref.card.classList.remove('is-drop-target', 'is-specialist', 'is-away');
        ref.previewBanner.className = 'room-preview-banner hidden';
      }

      // 4. Floor Status Chips (Surge / Active OpEx / Idle OpEx Nudge)
      const isSurgeHere = Boolean(calMonth?.surgeActive && (calMonth.surgeDepartments || []).includes(meta.id));
      const opexDef = opexByRoom[meta.id];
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
        if (dept.elasticOpexActive && dept.idleWarning && opexDef) {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'floor-chip is-idle-nudge';
          btn.setAttribute('data-testid', `idle-nudge-${meta.id}`);
          btn.textContent = `▲ ${opexDef.idleHint}`;
          btn.addEventListener('click', (e) => {
            e.stopPropagation();
            callbacks.onToggleOpex(meta.id);
          });
          ref.statusRow.appendChild(btn);
        } else if (dept.elasticOpexActive && opexDef) {
          const c = document.createElement('span');
          c.className = 'floor-chip is-opex-active';
          c.textContent = `● ${opexDef.shortName} Active`;
          ref.statusRow.appendChild(c);
        }
      }

      // 5. Floor Visual Pawns (staff currently positioned in this room)
      const roomPawns = state.staff.filter((s) => s.room === meta.id && !s.targetRoom);
      const inboundPawns = state.staff.filter((s) => s.targetRoom === meta.id);
      const pawnsKey = [
        ...roomPawns.map((s) => `${s.id}:${s.id === selectedStaffId ? 1 : 0}:${hasHazard ? 1 : 0}:${s.burnout > 50 ? 1 : 0}`),
        ...inboundPawns.map((s) => `in:${s.id}`)
      ].join('|');
      if (ref.lastKeys.pawns !== pawnsKey) {
        ref.lastKeys.pawns = pawnsKey;
        ref.pawnsRow.textContent = '';
        if (roomPawns.length === 0 && inboundPawns.length === 0) {
          const note = document.createElement('span');
          note.className = 'empty-room-note';
          note.textContent = hasHazard ? 'Unstaffed — tap a specialist chip' : 'No staff stationed';
          ref.pawnsRow.appendChild(note);
        } else {
          for (const s of roomPawns) {
            const p = document.createElement('button');
            p.type = 'button';
            p.className = `floor-pawn${s.id === selectedStaffId ? ' is-selected' : ''}${hasHazard ? ' is-working-hazard' : ''}`;
            p.addEventListener('click', (e) => {
              e.stopPropagation();
              callbacks.onSelectStaff(s.id);
            });
            const dot = document.createElement('span');
            dot.className = `pawn-dot role-${s.role}`;
            dot.textContent = s.initials;
            const nm = document.createElement('span');
            nm.textContent = s.name;
            const arch = archetypeByRole[s.role];
            const isHome = s.role === meta.id;
            const multVal = s.role === 'generalist' ? (arch?.homeMultiplier ?? 1.0) : (isHome ? (arch?.homeMultiplier ?? 1.5) : (arch?.awayMultiplier ?? 0.8));
            const mult = document.createElement('span');
            mult.className = `pawn-mult tabular${isHome ? ' is-home' : (s.role !== 'generalist' ? ' is-away' : '')}`;
            mult.textContent = `${multVal.toFixed(1)}×`;
            p.append(dot, nm, mult);
            ref.pawnsRow.appendChild(p);
          }
          for (const s of inboundPawns) {
            const p = document.createElement('span');
            p.className = 'floor-pawn is-transit';
            p.textContent = `→ ${s.name} arriving…`;
            ref.pawnsRow.appendChild(p);
          }
        }
      }

      // 6. Localized Hazard Containment Card with SVG Radial Countdown Ring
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

          const ringSvg = svgEl('svg', { class: 'hazard-ring-svg', viewBox: '0 0 56 56', 'aria-hidden': 'true' });
          svgEl('circle', { class: 'hazard-ring-track', cx: 28, cy: 28, r: RING_R }, ringSvg);
          const ringFill = svgEl('circle', {
            class: 'hazard-ring-fill',
            cx: 28, cy: 28, r: RING_R,
            'stroke-dasharray': RING_CIRC.toFixed(2),
            'stroke-dashoffset': '0'
          }, ringSvg);
          const ringText = svgEl('text', { class: 'hazard-ring-text tabular', x: 28, y: 28 }, ringSvg);

          const hMeta = document.createElement('div');
          hMeta.className = 'hazard-meta';
          const hTitle = document.createElement('div');
          hTitle.className = 'hazard-title';
          hTitle.textContent = `◆ ${h.title}`;
          const hDrain = document.createElement('div');
          hDrain.className = 'hazard-drain tabular';
          const drainParts = [];
          if (h.perSecDrain?.cash) drainParts.push(`-${formatMoney(h.perSecDrain.cash, { compact: true })}/s`);
          if (h.perSecDrain?.systemUptime) drainParts.push(`Uptime ${h.perSecDrain.systemUptime}/s`);
          if (h.perSecDrain?.customerTrust) drainParts.push(`Trust ${h.perSecDrain.customerTrust}/s`);
          hDrain.textContent = drainParts.join(' · ') || 'Active containment required';

          const barSvg = svgEl('svg', { class: 'hazard-bar-svg', viewBox: '0 0 140 7', preserveAspectRatio: 'none', 'aria-hidden': 'true' });
          svgEl('rect', { class: 'hazard-bar-bg', x: 0, y: 0, width: 140, height: 7, rx: 3.5 }, barSvg);
          const barFill = svgEl('rect', { class: 'hazard-bar-fill', x: 0, y: 0, width: 0, height: 7, rx: 3.5 }, barSvg);

          const cta = document.createElement('div');
          cta.className = 'hazard-cta';
          cta.textContent = 'Tap to pick best specialist →';

          hMeta.append(hTitle, hDrain, barSvg, cta);
          cardBtn.append(ringSvg, hMeta);
          ref.hazardSlot.appendChild(cardBtn);
          ref.hazardRefs = { ringFill, ringText, barFill };
        }
        // Smooth live ring/progress update via SVG attributes (zero style=!)
        const frac = Math.max(0, Math.min(1, h.remainingSec / Math.max(1, h.durationSec)));
        const offset = RING_CIRC * (1 - frac);
        ref.hazardRefs.ringFill.setAttribute('stroke-dashoffset', offset.toFixed(2));
        ref.hazardRefs.ringText.textContent = `${Math.ceil(Math.max(0, h.remainingSec))}s`;
        const workFrac = Math.max(0, Math.min(1, h.workDone / Math.max(1, h.workRequired)));
        ref.hazardRefs.barFill.setAttribute('width', (140 * workFrac).toFixed(1));
      } else {
        if (ref.lastKeys.hazardId !== '') {
          ref.lastKeys.hazardId = '';
          ref.hazardSlot.className = 'hazard-slot hidden';
          ref.hazardSlot.textContent = '';
          ref.hazardRefs = null;
        }
      }

      // 7. Stationary Band 3 Staff Chips (home role anchored here — never teleport!)
      const homeStaff = state.staff.filter((s) => (s.role === 'generalist' ? s.room === meta.id : s.role === meta.id));
      const hireArch = archetypeByRole[meta.id];
      const canAffordHire = state.treasury.cash >= (hireArch?.hireFee || 999999);
      const isHireArmed = armedHireRoom === meta.id;
      const dockStaffKey = [
        ...homeStaff.map((s) => `${s.id}:${s.id === selectedStaffId ? 1 : 0}:${s.room !== meta.id ? 1 : 0}:${Math.round(s.burnout > 50 ? s.burnout : 0)}`),
        `hire:${canAffordHire ? 1 : 0}:${isHireArmed ? 1 : 0}`
      ].join('|');

      if (ref.lastKeys.dockStaff !== dockStaffKey) {
        ref.lastKeys.dockStaff = dockStaffKey;
        ref.staffGroup.textContent = '';

        for (const s of homeStaff) {
          const chip = document.createElement('button');
          chip.type = 'button';
          chip.className = `staff-chip${s.room !== meta.id ? ' is-away-room' : ''}`;
          chip.setAttribute('aria-pressed', String(s.id === selectedStaffId));
          chip.setAttribute('data-testid', `staff-chip-${s.id}`);
          chip.setAttribute('draggable', 'true');
          chip.title = `${s.name} (${ROLE_SHORT[s.role] || s.role}) — currently in ${s.room.toUpperCase()}${s.burnout > 50 ? ` · Burnout ${Math.round(s.burnout)}%` : ''}`;
          chip.addEventListener('click', (e) => {
            e.stopPropagation();
            callbacks.onSelectStaff(s.id);
          });
          chip.addEventListener('dragstart', (e) => {
            e.dataTransfer?.setData('text/plain', s.id);
            callbacks.onSelectStaff(s.id, { fromDrag: true });
          });

          // Burnout ring ONLY when burnout > 50% (Quiet Until Triggered)
          if (s.burnout > 50) {
            const bSvg = svgEl('svg', { class: 'staff-chip-ring', viewBox: '0 0 50 50', 'aria-hidden': 'true' });
            svgEl('circle', { class: 'burnout-track', cx: 25, cy: 25, r: BURNOUT_R }, bSvg);
            const bf = Math.min(1, s.burnout / 100);
            svgEl('circle', {
              class: `burnout-arc${s.burnout >= 78 ? ' is-high' : ''}`,
              cx: 25, cy: 25, r: BURNOUT_R,
              'stroke-dasharray': BURNOUT_CIRC.toFixed(2),
              'stroke-dashoffset': (BURNOUT_CIRC * (1 - bf)).toFixed(2)
            }, bSvg);
            chip.appendChild(bSvg);
          }

          const init = document.createElement('span');
          init.className = 'staff-chip-initials';
          init.textContent = s.initials;
          const rLbl = document.createElement('span');
          rLbl.className = 'staff-chip-role';
          rLbl.textContent = s.room !== meta.id ? `→${s.room.toUpperCase()}` : (ROLE_SHORT[s.role] || s.role);
          chip.append(init, rLbl);
          ref.staffGroup.appendChild(chip);
        }

        // + Hire chip (>= 48px)
        const hireBtn = document.createElement('button');
        hireBtn.type = 'button';
        hireBtn.className = `hire-chip tabular${isHireArmed ? ' is-armed' : ''}`;
        hireBtn.setAttribute('data-testid', `hire-${meta.id}`);
        hireBtn.disabled = !canAffordHire && !isHireArmed;
        hireBtn.title = hireArch ? `Hire ${hireArch.label} (${formatMoney(hireArch.hireFee)} + ${formatMoney(hireArch.monthlySalary)}/mo)` : 'Hire';
        const hTop = document.createElement('span');
        hTop.textContent = isHireArmed ? 'Confirm' : '+ Hire';
        const hBot = document.createElement('span');
        hBot.textContent = hireArch ? formatMoney(hireArch.hireFee, { compact: true }) : '';
        hireBtn.append(hTop, hBot);
        hireBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          callbacks.onHireClick(meta.id, meta.id);
        });
        ref.staffGroup.appendChild(hireBtn);
      }

      // 8. CapEx 2-Tap Inline Confirm Slot
      const nextCapex = capexByRoom[meta.id].find((c) => !dept.capexOwned.includes(c.id));
      if (!nextCapex) {
        ref.capexBtn.disabled = true;
        ref.capexBtn.dataset.upgradeId = '';
        ref.capexBtn.className = 'capex-btn is-complete';
        ref.capexName.textContent = '✓ All Built';
        ref.capexMeta.textContent = `${dept.capexOwned.length}/2 CapEx`;
        ref.capexBlue.textContent = '';
      } else {
        const isArmed = armedCapexId === nextCapex.id;
        const canAfford = state.treasury.cash >= nextCapex.capexCost;
        ref.capexBtn.disabled = !canAfford && !isArmed;
        ref.capexBtn.dataset.upgradeId = nextCapex.id;
        ref.capexBtn.className = `capex-btn${isArmed ? ' is-armed' : ''}${!canAfford ? ' is-insufficient' : ''}`;
        ref.capexName.textContent = isArmed ? `Confirm ${formatMoney(nextCapex.capexCost)}` : nextCapex.shortName;
        ref.capexMeta.textContent = isArmed
          ? `Tap again to build`
          : `${formatMoney(nextCapex.capexCost)} · ${formatMoney(nextCapex.monthlyUpkeep)}/mo`;
        ref.capexBlue.textContent = `✦ ${nextCapex.unlocksBlueOptionLabel}`;
        ref.capexBtn.title = `${nextCapex.name}: ${nextCapex.description} Unlocks Blue Option: ${nextCapex.unlocksBlueOptionLabel}`;
      }

      // 9. Elastic OpEx Toggle Switch
      if (opexDef) {
        const discounted = Math.round(opexDef.monthlyBurn * (1 - (state.modifiers?.elasticOpexDiscount || 0)));
        ref.opexBtn.setAttribute('aria-checked', String(dept.elasticOpexActive));
        ref.opexBtn.classList.toggle('is-idle', Boolean(dept.elasticOpexActive && dept.idleWarning));
        ref.opexLabel.textContent = opexDef.shortName;
        ref.opexBurn.textContent = dept.elasticOpexActive
          ? (dept.idleWarning ? `▲ Idle ${formatMoney(discounted)}/mo` : `ON · -${formatMoney(discounted)}/mo`)
          : `OFF · ${formatMoney(discounted)}/mo`;
        ref.opexBtn.title = `${opexDef.name} (${formatMoney(discounted)}/mo reversible)`;
      }

      // 10. Ephemeral self-retiring inline onboarding cue
      if (activeCue && activeCue.room === meta.id) {
        ref.cueEl.classList.remove('hidden');
        ref.cueEl.textContent = activeCue.text;
      } else {
        ref.cueEl.classList.add('hidden');
      }
    }

    // 11. Animated Transit Pawns across Central Corridor Cross (SVG overlay)
    updateTransitPawns(state);
  }

  function updateTransitPawns(state) {
    const rect = containerEl.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;

    transitSvgEl.setAttribute('viewBox', `0 0 ${rect.width} ${rect.height}`);

    const activeIds = new Set();
    for (const s of state.staff) {
      if (!s.targetRoom || !s.originRoom) continue;
      activeIds.add(s.id);

      const srcEl = roomRefs[s.originRoom]?.card;
      const dstEl = roomRefs[s.targetRoom]?.card;
      if (!srcEl || !dstEl) continue;

      const sr = srcEl.getBoundingClientRect();
      const dr = dstEl.getBoundingClientRect();
      const p0x = sr.left - rect.left + sr.width / 2;
      const p0y = sr.top - rect.top + sr.height / 2;
      const hubX = rect.width / 2;
      const hubY = rect.height / 2;
      const p2x = dr.left - rect.left + dr.width / 2;
      const p2y = dr.top - rect.top + dr.height / 2;

      const t = Math.max(0, Math.min(1, s.transitProgress || 0));
      let x, y;
      if (t < 0.5) {
        const u = t * 2;
        x = p0x + (hubX - p0x) * u;
        y = p0y + (hubY - p0y) * u;
      } else {
        const u = (t - 0.5) * 2;
        x = hubX + (p2x - hubX) * u;
        y = hubY + (p2y - hubY) * u;
      }

      let g = transitNodes.get(s.id);
      if (!g) {
        g = svgEl('g', {}, transitSvgEl);
        svgEl('circle', { cx: 0, cy: 0, r: 16, fill: ROLE_COLOR[s.role] || '#0F172A', stroke: '#FFFFFF', 'stroke-width': 2.5 }, g);
        const txt = svgEl('text', { x: 0, y: 4, 'text-anchor': 'middle', fill: '#FFFFFF', 'font-size': '10', 'font-weight': '800' }, g);
        txt.textContent = s.initials;
        transitNodes.set(s.id, g);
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
