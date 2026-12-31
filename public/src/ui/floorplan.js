/**
 * Unified Shaded Fauxel Pixel-Art Building (floorplan.js)
 * Layers crisp pixel-art building bitmaps (building_daylight.png / building_dark.png,
 * 230×190 × 4 = 920×760) beneath matched 3-tone shaded SVG sprites (shape-rendering="crispEdges"),
 * subtle ambient animations, true multi-segment doorway hallway pathing,
 * bottom-of-room Upgrade Building progress bars, clickable Kickoff/Review room pickers,
 * pixel-flame Hazard Containment rings, and Selection-IS-Preview floor overlays.
 */

import {
  svgEl as el,
  ROOM_CAPACITY,
  DEPT_SHORT,
  OPS_META,
  getRoomOccupancy,
  getUnitSkill,
  classifyKpi
} from './shared.js';
import {
  drawPixelBot,
  drawPixelHuman,
  getHumanAppearance,
  renderUnitAvatarSvg
} from './avatar.js';

export { getHumanAppearance, renderUnitAvatarSvg, getUnitSkill };

const BUILDING_ASSETS = {
  light: './assets/building_daylight.png',
  dark: './assets/building_dark.png'
};

// Centralized theme palette replacing scattered darkTheme ? '...' : '...' hex ternaries
const PALETTE = {
  light: {
    labelBg: '#FFFFFF',
    labelFg: '#0F172A',
    wall: '#1E293B',
    btnBg: '#EFF6FF',
    btnStroke: '#1D4ED8',
    btnFg: '#1D4ED8',
    occFull: { bg: '#FEF2F2', fg: '#B91C1C', bd: '#B91C1C' },
    occNear: { bg: '#FFFBEB', fg: '#B45309', bd: '#B45309' },
    occNorm: { bg: '#F1F5F9', fg: '#334155', bd: '#1E293B' },
    surge: { bg: '#FFFBEB', stroke: '#B45309', fg: '#92400E' },
    crowd: { bg: '#FFFBEB', stroke: '#B45309', fg: '#92400E' },
    picked: { bg: '#ECFDF5', stroke: '#047857', fg: '#047857' },
    inProg: { bg: '#FFFBEB', stroke: '#B45309', fg: '#92400E' },
    ownedTone: '#047857',
    upCrisis: { frameFill: '#FEF2F2', frameStroke: '#B91C1C', trackFill: '#FEE2E2', progFill: '#B91C1C', trackText: '#7F1D1D', fillText: '#FFFFFF' },
    upPaused: { frameFill: '#FFFBEB', frameStroke: '#B45309', trackFill: '#FEF3C7', progFill: '#B45309', trackText: '#78350F', fillText: '#FFFFFF' },
    upActive: { frameFill: '#FFFFFF', frameStroke: '#1D4ED8', trackFill: '#DBEAFE', progFill: '#1D4ED8', trackText: '#0F172A', fillText: '#FFFFFF' },
    plateDest: { fill: '#EFF6FF', stroke: '#1D4ED8', fg: '#1D4ED8' },
    plateAgent: { stroke: '#1D4ED8', fg: '#1D4ED8' },
    eventFrameFill: '#FEF2F2',
    eventTrackFill: '#FEE2E2',
    eventBgText: '#991B1B'
  },
  dark: {
    labelBg: '#0F172A',
    labelFg: '#F8FAFC',
    wall: '#475569',
    btnBg: '#172554',
    btnStroke: '#60A5FA',
    btnFg: '#93C5FD',
    occFull: { bg: '#450A0A', fg: '#F87171', bd: '#DC2626' },
    occNear: { bg: '#451A03', fg: '#FCD34D', bd: '#D97706' },
    occNorm: { bg: '#1E293B', fg: '#CBD5E1', bd: '#475569' },
    surge: { bg: '#451A03', stroke: '#F59E0B', fg: '#FCD34D' },
    crowd: { bg: '#451A03', stroke: '#D97706', fg: '#FCD34D' },
    picked: { bg: '#064E3B', stroke: '#34D399', fg: '#34D399' },
    inProg: { bg: '#451A03', stroke: '#FBBF24', fg: '#FCD34D' },
    ownedTone: '#34D399',
    upCrisis: { frameFill: '#450A0A', frameStroke: '#F87171', trackFill: '#450A0A', progFill: '#991B1B', trackText: '#FEE2E2', fillText: '#FFFFFF' },
    upPaused: { frameFill: '#451A03', frameStroke: '#F59E0B', trackFill: '#451A03', progFill: '#92400E', trackText: '#FDE68A', fillText: '#FEF3C7' },
    upActive: { frameFill: '#0F172A', frameStroke: '#60A5FA', trackFill: '#1E293B', progFill: '#1D4ED8', trackText: '#F8FAFC', fillText: '#FFFFFF' },
    plateDest: { fill: '#172554', stroke: '#60A5FA', fg: '#93C5FD' },
    plateAgent: { stroke: '#60A5FA', fg: '#93C5FD' },
    eventFrameFill: '#450A0A',
    eventTrackFill: '#450A0A',
    eventBgText: '#FEE2E2'
  }
};

// Exact 1-to-1 coordinate blueprint (virtual 230×190 × 4 = 920×760)
const ROOM_BOUNDS = {
  hr:         { x: 20,  y: 16,  w: 272, h: 208, door: [162, 224], hall: [162, 260], wing: 'support' },
  conference: { x: 300, y: 16,  w: 320, h: 208, door: [460, 224], hall: [460, 260], wing: 'support' },
  ai_lab:     { x: 628, y: 16,  w: 272, h: 208, door: [758, 224], hall: [758, 260], wing: 'support' },
  dev:        { x: 20,  y: 288, w: 408, h: 228, door: [428, 404], hall: [460, 404], wing: 'ops' },
  sec:        { x: 492, y: 288, w: 408, h: 228, door: [492, 404], hall: [460, 404], wing: 'ops' },
  infra:      { x: 20,  y: 520, w: 408, h: 224, door: [428, 636], hall: [460, 636], wing: 'ops' },
  cx:         { x: 492, y: 520, w: 408, h: 224, door: [492, 636], hall: [460, 636], wing: 'ops' }
};

// Stations aligned to desks/racks with comfortable clearance above BOTH
// Red Event Progress Bar (rb.y + rb.h - 46) AND Blue Upgrade Progress Bar (rb.y + rb.h - 24)
const STATIONS = {
  hr: [
    { x: 162, y: 186, pose: 'standing_idle' },
    { x: 112, y: 186, pose: 'standing_idle' }
  ],
  ai_lab: [
    { x: 758, y: 182, pose: 'standing_idle' },
    { x: 696, y: 182, pose: 'standing_idle' }
  ],
  conference: [
    { x: 460, y: 188, pose: 'standing_idle' }
  ],
  dev: [
    { x: 108, y: 384, pose: 'seated_desk' },
    { x: 228, y: 384, pose: 'seated_desk' },
    { x: 108, y: 442, pose: 'seated_desk' },
    { x: 228, y: 442, pose: 'seated_desk' },
    { x: 356, y: 374, pose: 'standing_idle' },
    { x: 356, y: 446, pose: 'standing_idle' }
  ],
  sec: [
    { x: 604, y: 384, pose: 'seated_desk' },
    { x: 724, y: 384, pose: 'seated_desk' },
    { x: 604, y: 442, pose: 'seated_desk' },
    { x: 724, y: 442, pose: 'seated_desk' },
    { x: 834, y: 374, pose: 'standing_radar' },
    { x: 834, y: 446, pose: 'standing_idle' }
  ],
  infra: [
    { x: 74,  y: 618, pose: 'standing_server' },
    { x: 236, y: 616, pose: 'seated_desk' },
    { x: 138, y: 618, pose: 'standing_server' },
    { x: 236, y: 670, pose: 'seated_desk' },
    { x: 120, y: 668, pose: 'standing_server' },
    { x: 364, y: 668, pose: 'standing_idle' }
  ],
  cx: [
    { x: 604, y: 616, pose: 'seated_headset' },
    { x: 724, y: 616, pose: 'seated_headset' },
    { x: 604, y: 670, pose: 'seated_headset' },
    { x: 724, y: 670, pose: 'seated_headset' },
    { x: 840, y: 604, pose: 'standing_idle' },
    { x: 840, y: 672, pose: 'standing_idle' }
  ]
};

// Door lineup positions for moves queued while paused (staggered ~18px so every avatar & plate stays clickable)
const DOOR_QUEUES = {
  dev:    [[402, 404], [384, 390], [384, 418], [366, 404], [348, 390], [348, 418]],
  sec:    [[518, 404], [536, 390], [536, 418], [554, 404], [572, 390], [572, 418]],
  infra:  [[402, 634], [384, 620], [384, 646], [366, 634], [348, 620], [348, 646]],
  cx:     [[518, 634], [536, 620], [536, 646], [554, 634], [572, 620], [572, 646]],
  hr:     [[162, 196], [142, 192], [182, 192], [122, 196], [202, 196], [162, 178]],
  ai_lab: [[758, 196], [738, 192], [778, 192], [718, 196], [798, 196], [758, 178]]
};

// Visual-only Conference Room Gather / Return choreography (8 most senior humans ONLY!)
const CONF_SEATS = [
  { x: 390, y: 100, mug: [390, 112], pose: 'standing_idle' },
  { x: 460, y: 100, mug: [460, 112], pose: 'standing_idle' },
  { x: 530, y: 100, mug: [530, 112], pose: 'standing_idle' },
  { x: 390, y: 176, mug: [390, 154], pose: 'seated_desk' },
  { x: 460, y: 176, mug: [460, 154], pose: 'seated_desk' },
  { x: 530, y: 176, mug: [530, 154], pose: 'seated_desk' },
  { x: 356, y: 132, mug: [382, 128], pose: 'standing_idle' },
  { x: 562, y: 132, mug: [536, 128], pose: 'standing_idle' }
];

function buildTransitPath(originRoom, targetRoom, startPt, endPt) {
  const src = ROOM_BOUNDS[originRoom] || ROOM_BOUNDS.hr;
  const dst = ROOM_BOUNDS[targetRoom] || ROOM_BOUNDS.dev;
  const pts = [startPt, src.door, src.hall];
  if (src.wing === 'support' && dst.wing === 'ops') {
    if (src.hall[0] !== 460) pts.push([460, 260]);
    pts.push(dst.hall);
  } else if (src.wing === 'ops' && dst.wing === 'support') {
    if (src.hall[1] !== 260) pts.push([460, 260]);
    pts.push(dst.hall);
  } else {
    pts.push(dst.hall);
  }
  pts.push(dst.door, endPt);
  return pts;
}

function pointAlongPolyline(pts, t) {
  const clamped = Math.max(0, Math.min(1, t));
  let total = 0;
  const segs = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const len = Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]);
    segs.push(len);
    total += len;
  }
  if (total === 0) return pts[0];
  let dist = clamped * total;
  for (let i = 0; i < segs.length; i++) {
    if (dist <= segs[i] || i === segs.length - 1) {
      const k = segs[i] > 0 ? dist / segs[i] : 0;
      return [pts[i][0] + (pts[i + 1][0] - pts[i][0]) * k, pts[i][1] + (pts[i + 1][1] - pts[i][1]) * k];
    }
    dist -= segs[i];
  }
  return pts[pts.length - 1];
}

export function createOfficeFloorplan({ svgEl, callbacks }) {
  const bgImage = el('image', {
    class: 'building-bitmap',
    x: 0, y: 0, width: 920, height: 760,
    href: BUILDING_ASSETS.light,
    preserveAspectRatio: 'none'
  }, svgEl);

  const ambientLayer = el('g', { id: 'layer-ambient' }, svgEl);
  const petsLayer = el('g', { id: 'layer-pets' }, svgEl);
  const supportZoneLayer = el('g', { id: 'layer-support-zones' }, svgEl);
  const reviewPickLayer = el('g', { id: 'layer-review-picks' }, svgEl);
  const actorsLayer = el('g', { id: 'layer-actors' }, svgEl);
  const dropLayer = el('g', { id: 'layer-drop' }, svgEl);
  const selectedHitLayer = el('g', { id: 'layer-selected-hit' }, svgEl);
  const chromeLayer = el('g', { id: 'layer-chrome' }, svgEl);
  const dropLabelLayer = el('g', { id: 'layer-drop-labels' }, svgEl);
  const hazardLayer = el('g', { id: 'layer-hazards' }, svgEl);
  const cueLayer = el('g', { id: 'layer-cue' }, svgEl);
  const tourSpotlightLayer = el('g', { id: 'layer-tour-spotlight' }, svgEl);
  const confMugsLayer = el('g', { id: 'layer-conf-mugs', 'shape-rendering': 'crispEdges' }, ambientLayer);

  let builtTheme = null;
  const actorNodes = new Map(); // u.id -> { g, key }
  let lastSeed = null;
  let selectedHit = null; // { id, rect }
  let lastChromeKey = '';
  let lastReviewPickKey = '';
  let lastDropKey = '';
  let lastDropHoverKey = '';
  const dropZoneRefs = {};
  let lastCueKey = '';
  let lastPetsKey = '';
  let lastEventKey = '';
  let lastMugsKey = '';
  let lastTourKey = '';
  let lastSelectedStaffId = null;
  const eventBarRefs = {};

  const lastRenderedPositions = new Map();
  const lastDoorPositions = new Map();
  const gatherStarts = new Map();
  const gatherState = { mode: 'office', progress: 0, lastWantGather: false };

  // Clicking empty hallway / office background deselects active staff member
  svgEl.addEventListener('click', () => {
    if (lastSelectedStaffId) callbacks.onDeselectStaff?.();
  });

  function bindActivate(node, handler) {
    node.addEventListener('click', (e) => {
      handler(e);
      if (e.detail > 0 && typeof node.blur === 'function') node.blur();
    });
    node.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || (e.key === ' ' && node.matches?.(':focus-visible'))) {
        e.preventDefault();
        handler(e);
      }
    });
  }

  function makeSvgButton({ x, y, w, h, label, bg, stroke, textColor, testId, onClick }) {
    const g = el('g', {
      class: 'svg-btn',
      role: 'button',
      tabindex: '0',
      'data-testid': testId,
      'aria-label': label
    });
    const hitW = Math.max(w + 12, 58);
    const hitH = Math.max(h + 32, 58);
    el('rect', {
      x: x - (hitW - w) / 2,
      y: y - (hitH - h) / 2,
      width: hitW,
      height: hitH,
      rx: 10,
      fill: 'transparent'
    }, g);
    el('rect', { class: 'svg-btn-bg', x, y, width: w, height: h, rx: 7, fill: bg, stroke, 'stroke-width': 2 }, g);
    const t = el('text', { class: 'svg-btn-text', x: x + w / 2, y: y + h / 2 + 3.5, 'text-anchor': 'middle', 'font-size': '10', 'font-weight': '800', fill: textColor }, g);
    t.textContent = label;
    bindActivate(g, (e) => { e.stopPropagation(); onClick(); });
    return g;
  }

  // ── Layer A: Ambient Building LEDs & Coffee Steam ──
  function buildAmbientAnimations() {
    ambientLayer.textContent = '';

    const s = el('rect', { x: 382, y: 372, width: 3, height: 5, fill: '#FFFFFF', opacity: 0.7, class: 'anim-steam' }, ambientLayer);
    s.setAttribute('shape-rendering', 'crispEdges');

    for (const rx of [48, 104, 160]) {
      el('rect', { x: rx, y: 592, width: 4, height: 4, fill: '#34D399', class: 'anim-led-a' }, ambientLayer);
      el('rect', { x: rx + 12, y: 604, width: 4, height: 4, fill: '#FBBF24', class: 'anim-led-b' }, ambientLayer);
      el('rect', { x: rx, y: 616, width: 4, height: 4, fill: '#38BDF8', class: 'anim-led-a' }, ambientLayer);
    }

    el('rect', { x: 564, y: 328, width: 4, height: 22, fill: '#34D399', opacity: 0.65, class: 'anim-radar-sweep' }, ambientLayer);

    for (const py of [104, 160]) {
      el('rect', { x: 656, y: py, width: 4, height: 4, fill: '#A5F3FC', class: 'anim-led-a' }, ambientLayer);
      el('rect', { x: 668, y: py, width: 4, height: 4, fill: '#A5F3FC', class: 'anim-led-b' }, ambientLayer);
    }

    ambientLayer.appendChild(confMugsLayer);
    lastMugsKey = '';
  }

  // ── Layer B: AI Pets Habitat Pen ──
  function renderPetsPenLayer(frozen, productScore, productFactor, month) {
    const petCount = month >= 8 || productScore >= 80 ? 4 : month >= 4 || productScore >= 68 ? 3 : month >= 2 || productScore >= 58 ? 2 : 1;
    const key = `${frozen}|${petCount}|${productFactor.toFixed(2)}`;
    if (key === lastPetsKey) return;
    lastPetsKey = key;
    petsLayer.textContent = '';

    const g = el('g', { 'shape-rendering': 'crispEdges' }, petsLayer);
    if (frozen) {
      el('rect', { x: 708, y: 84, width: 172, height: 96, fill: 'rgba(254,226,226,0.72)', stroke: '#B91C1C', 'stroke-width': 3 }, g);
    }

    const p1Wrap = el('g', { transform: 'translate(734,144)' }, g);
    const p1 = el('g', { class: frozen ? '' : 'anim-pet-a' }, p1Wrap);
    el('ellipse', { cx: 0, cy: 10, rx: 10, ry: 3, fill: 'rgba(15,23,42,0.18)' }, p1);
    el('rect', { x: -13, y: -11, width: 6, height: 10, fill: '#B45309', stroke: '#1E293B', 'stroke-width': 1.2 }, p1);
    el('rect', { x: 7, y: -11, width: 6, height: 10, fill: '#B45309', stroke: '#1E293B', 'stroke-width': 1.2 }, p1);
    el('rect', { x: -10, y: -12, width: 20, height: 18, fill: '#F59E0B', stroke: '#1E293B', 'stroke-width': 1.8 }, p1);
    el('rect', { x: -8, y: -10, width: 16, height: 4, fill: '#FDE047' }, p1);
    el('rect', { x: -6, y: -5, width: 3, height: 3, fill: '#1E293B' }, p1);
    el('rect', { x: 3, y: -5, width: 3, height: 3, fill: '#1E293B' }, p1);
    el('rect', { x: -2, y: -1, width: 4, height: 3, fill: '#78350F' }, p1);

    if (petCount >= 2) {
      const p2Wrap = el('g', { transform: 'translate(778,144)' }, g);
      const p2 = el('g', { class: frozen ? '' : 'anim-pet-b' }, p2Wrap);
      el('ellipse', { cx: 0, cy: 10, rx: 10, ry: 3, fill: 'rgba(15,23,42,0.18)' }, p2);
      el('polygon', { points: '-9,-11 -6,-20 0,-12', fill: '#1D4ED8', stroke: '#1E293B', 'stroke-width': 1.2 }, p2);
      el('polygon', { points: '9,-11 6,-20 0,-12', fill: '#1D4ED8', stroke: '#1E293B', 'stroke-width': 1.2 }, p2);
      el('rect', { x: -10, y: -12, width: 20, height: 18, fill: '#93C5FD', stroke: '#1E293B', 'stroke-width': 1.8 }, p2);
      el('rect', { x: -8, y: -10, width: 16, height: 4, fill: '#DBEAFE' }, p2);
      el('rect', { x: -6, y: -5, width: 3, height: 3, fill: '#1E293B' }, p2);
      el('rect', { x: 3, y: -5, width: 3, height: 3, fill: '#1E293B' }, p2);
    }

    if (petCount >= 3) {
      const p3Wrap = el('g', { transform: 'translate(822,146)' }, g);
      const p3 = el('g', { class: frozen ? '' : 'anim-pet-a' }, p3Wrap);
      el('ellipse', { cx: 0, cy: 9, rx: 10, ry: 3, fill: 'rgba(15,23,42,0.18)' }, p3);
      el('rect', { x: -10, y: -11, width: 20, height: 16, fill: '#6EE7B7', stroke: '#1E293B', 'stroke-width': 1.8 }, p3);
      el('rect', { x: -7, y: -7, width: 14, height: 7, fill: '#064E3B' }, p3);
      el('rect', { x: -5, y: -5, width: 3, height: 3, fill: '#34D399' }, p3);
      el('rect', { x: 2, y: -5, width: 3, height: 3, fill: '#34D399' }, p3);
    }

    if (petCount >= 4) {
      const p4Wrap = el('g', { transform: 'translate(860,144)' }, g);
      const p4 = el('g', { class: frozen ? '' : 'anim-pet-b' }, p4Wrap);
      el('ellipse', { cx: 0, cy: 10, rx: 9, ry: 3, fill: 'rgba(15,23,42,0.18)' }, p4);
      el('rect', { x: -8, y: -18, width: 5, height: 8, fill: '#EA580C', stroke: '#1E293B', 'stroke-width': 1.2 }, p4);
      el('rect', { x: 3, y: -18, width: 5, height: 8, fill: '#EA580C', stroke: '#1E293B', 'stroke-width': 1.2 }, p4);
      el('rect', { x: -9, y: -11, width: 18, height: 16, fill: '#FB923C', stroke: '#1E293B', 'stroke-width': 1.8 }, p4);
      el('rect', { x: -5, y: -4, width: 10, height: 8, fill: '#FFFFFF' }, p4);
      el('rect', { x: -5, y: -6, width: 2.5, height: 2.5, fill: '#1E293B' }, p4);
      el('rect', { x: 2.5, y: -6, width: 2.5, height: 2.5, fill: '#1E293B' }, p4);
    }

    if (frozen) {
      el('rect', { x: 842, y: 88, width: 32, height: 22, rx: 4, fill: '#B91C1C' }, g);
      el('path', { d: 'M853,99 V96 A5,5 0 0,1 863,96 V99', fill: 'none', stroke: '#FFFFFF', 'stroke-width': 2 }, g);
      el('rect', { x: 851, y: 99, width: 14, height: 8, fill: '#FFFFFF' }, g);
    }

    el('rect', { x: 716, y: 162, width: 152, height: 16, rx: 8, fill: '#FFFFFF', stroke: frozen ? '#B91C1C' : '#64748B', 'stroke-width': 1.2 }, g);
    const t = el('text', { x: 792, y: 173.5, 'text-anchor': 'middle', 'font-size': '9.5', 'font-weight': '800', fill: frozen ? '#B91C1C' : '#0F172A' }, g);
    t.textContent = frozen ? 'Safe Mode · Incident' : `${petCount} AI ${petCount === 1 ? 'Pet' : 'Pets'} · ${productFactor.toFixed(2)}× Rev`;
  }

  // ── Layer C: Whole-Room Clickable Upgrade Pickers (Kickoff / Quarterly Review) ──
  function renderReviewPicksLayer(state, { inPlanningWindow, selectedStaffId, hideReviewPicks }) {
    const reviewPickKey = inPlanningWindow && !selectedStaffId && !hideReviewPicks
      ? `${state.phase}|${OPS_META.map((m) => {
          const d = state.departments[m.id];
          const picked = (state.reviewPickedRooms || []).includes(m.id);
          return `${m.id}:${d.deployments.length}:${picked ? 1 : 0}:${d.deployments[0]?.nodeId || ''}`;
        }).join(',')}`
      : 'off';

    if (reviewPickKey === lastReviewPickKey) return;
    lastReviewPickKey = reviewPickKey;
    reviewPickLayer.textContent = '';

    if (!inPlanningWindow || selectedStaffId || hideReviewPicks) return;

    for (const meta of OPS_META) {
      const rb = ROOM_BOUNDS[meta.id];
      const dept = state.departments[meta.id];
      const hasDep = (dept.deployments || []).length > 0;
      const pickedHere = (state.reviewPickedRooms || []).includes(meta.id);
      const strokeClr = pickedHere ? '#047857' : hasDep ? '#B45309' : '#1D4ED8';
      const fillClr = pickedHere ? '#047857' : hasDep ? '#F59E0B' : '#1D4ED8';

      const rg = el('g', {
        class: 'svg-review-room',
        role: 'button',
        tabindex: '0',
        'data-testid': `pick-room-${meta.id}`,
        'aria-label': `Choose upgrade for ${meta.title}`
      }, reviewPickLayer);
      el('rect', {
        class: 'svg-review-tint',
        x: rb.x + 3, y: rb.y + 3, width: rb.w - 6, height: rb.h - 6, rx: 5,
        fill: fillClr,
        'fill-opacity': hasDep ? '0.07' : '0.11',
        stroke: strokeClr,
        'stroke-width': hasDep ? '2.5' : '3',
        'stroke-dasharray': hasDep ? '6 4' : '8 4'
      }, rg);

      if (!hasDep) {
        const cx = rb.x + rb.w / 2;
        const cy = rb.y + rb.h - 16;
        el('rect', { x: cx - 86, y: cy - 11, width: 172, height: 22, rx: 11, fill: '#1D4ED8', stroke: '#FFFFFF', 'stroke-width': 2 }, rg);
        const pt = el('text', { x: cx, y: cy + 3.5, 'text-anchor': 'middle', 'font-size': '10', 'font-weight': '800', fill: '#FFFFFF' }, rg);
        pt.textContent = '+ Click to Choose Upgrade';
      }

      bindActivate(rg, (e) => {
        e.stopPropagation();
        callbacks.onOpenUpgrades(meta.id);
      });
    }
  }

  // ── Layer D: Room Signs, Trait Badges, Live Multiplier Pills & Bottom Upgrade Progress Bars ──
  function renderRoomChromeLayer(state, { isKickoff, isReview, inPlanningWindow, darkTheme }, p) {
    const hrCount = state.hr?.candidates?.length ?? 3;
    const humanCount = state.staff.filter((u) => (u.kind || 'human') === 'human').length;
    const agentCount = state.staff.filter((u) => u.kind === 'agent').length;
    const agentRisk = state.staff
      .filter((u) => u.kind === 'agent')
      .reduce((sum, a) => sum + (a.aiRiskPerMonth || 0), 0);
    const activeSurges = Array.isArray(state.activeSurges) ? state.activeSurges : [];

    const chromeKeyParts = [
      hrCount,
      humanCount,
      agentCount,
      agentRisk.toFixed(1),
      state.phase,
      state.quarter,
      darkTheme ? 1 : 0,
      activeSurges.join(',')
    ];
    for (const meta of OPS_META) {
      const d = state.departments[meta.id];
      const mult = state.roomMultipliers?.[meta.id] ?? 0;
      const picked = (state.reviewPickedRooms || []).includes(meta.id);
      const occ = getRoomOccupancy(state, meta.id);
      chromeKeyParts.push(
        meta.id,
        occ,
        state.roomCrowdingActive?.[meta.id] ? 1 : 0,
        Math.round(state.kpis?.[meta.kpiKey] ?? 0),
        mult.toFixed(2),
        d.capexOwned.length,
        picked ? 1 : 0,
        (d.deployments || []).map((x) => `${x.nodeId}:${x.status}:${x.pausedReason || ''}:${(x.currentSpeed || 0).toFixed(1)}:${Math.round((x.progressSec / Math.max(1, x.totalSec)) * 40)}`).join(',')
      );
    }
    const chromeKey = chromeKeyParts.join('|');
    if (chromeKey === lastChromeKey) return;
    lastChromeKey = chromeKey;
    supportZoneLayer.textContent = '';
    chromeLayer.textContent = '';

    // Support wing interactive zones + crisp corner signs
    const supportDefs = [
      { id: 'hr', x: 20, y: 16, w: 272, h: 208, title: 'HR Office', pill: `Hire (${hrCount})`, pillBg: '#1D4ED8', pillFg: '#FFFFFF' },
      { id: 'conference', x: 300, y: 16, w: 320, h: 208, title: 'Conference Room', pill: isReview ? `Q${Math.max(1, state.quarter - 1)} Review` : isKickoff ? '💬 CEO Tips' : (state.quarter >= 4 ? 'Year-End Board' : `Q${state.quarter} Review`), pillBg: isReview ? '#B45309' : p.labelBg, pillFg: isReview ? '#FFFFFF' : p.labelFg },
      { id: 'ai_lab', x: 628, y: 16, w: 272, h: 208, title: 'AI Lab', pill: 'Deploy', pillBg: '#1D4ED8', pillFg: '#FFFFFF', ariaLabel: `AI Lab: Deploy (${agentCount} active, ${agentRisk > 0 ? `-${agentRisk.toFixed(1)} Sec/mo` : '0 Sec drag'})` }
    ];
    for (const sr of supportDefs) {
      const bgHit = el('g', { class: 'svg-room-btn', 'aria-hidden': 'true' }, supportZoneLayer);
      el('rect', { class: 'svg-room-tint', x: sr.x, y: sr.y, width: sr.w, height: sr.h, fill: sr.id === 'conference' && isReview ? '#F59E0B' : '#1D4ED8', opacity: sr.id === 'conference' && isReview ? '0.16' : '0' }, bgHit);
      bgHit.addEventListener('click', (e) => { e.stopPropagation(); callbacks.onSupportRoomClick(sr.id); });

      const rg = el('g', {
        class: 'svg-room-btn',
        role: 'button',
        tabindex: '0',
        'data-testid': `room-${sr.id}`,
        'aria-label': sr.ariaLabel || `${sr.title}: ${sr.pill}`
      }, chromeLayer);
      bindActivate(rg, (e) => { e.stopPropagation(); callbacks.onSupportRoomClick(sr.id); });

      el('rect', { x: sr.x, y: sr.y + sr.h - 62, width: sr.w, height: 62, rx: 6, fill: 'transparent' }, rg);

      el('rect', { x: sr.x + 8, y: sr.y + sr.h - 28, width: 118, height: 22, rx: 6, fill: p.labelBg, stroke: p.wall, 'stroke-width': 1.8 }, rg);
      const st = el('text', { x: sr.x + 16, y: sr.y + sr.h - 13, 'font-size': '10.5', 'font-weight': '800', fill: p.labelFg }, rg);
      st.textContent = sr.title;

      el('rect', { x: sr.x + sr.w - 92, y: sr.y + sr.h - 29, width: 84, height: 24, rx: 7, fill: sr.pillBg, stroke: p.wall, 'stroke-width': 1.8 }, rg);
      const pt = el('text', { x: sr.x + sr.w - 50, y: sr.y + sr.h - 13, 'text-anchor': 'middle', 'font-size': '9.8', 'font-weight': '800', fill: sr.pillFg }, rg);
      pt.textContent = sr.pill;
    }

    // HR Office top-wall workforce telemetry pills (pointer-events: none so clicking anywhere opens HR)
    const hrRb = ROOM_BOUNDS.hr;
    const hrHumansG = el('g', { 'data-testid': 'room-hr-humans', 'pointer-events': 'none' }, chromeLayer);
    el('rect', { x: hrRb.x + 8, y: hrRb.y + 4, width: 112, height: 22, rx: 11, fill: p.labelBg, stroke: p.wall, 'stroke-width': 1.5 }, hrHumansG);
    const hrHumansTxt = el('text', { x: hrRb.x + 8 + 56, y: hrRb.y + 18.5, 'text-anchor': 'middle', 'font-size': '10.5', 'font-weight': '800', fill: p.labelFg }, hrHumansG);
    hrHumansTxt.textContent = `👤 ${humanCount} ${humanCount === 1 ? 'Human' : 'Humans'}`;

    const hrNoteG = el('g', { 'data-testid': 'room-hr-note', 'pointer-events': 'none' }, chromeLayer);
    el('rect', { x: hrRb.x + hrRb.w - 122, y: hrRb.y + 4, width: 114, height: 22, rx: 6, fill: p.occNorm.bg, stroke: p.occNorm.bd, 'stroke-width': 1.3 }, hrNoteG);
    const hrNoteTxt = el('text', { x: hrRb.x + hrRb.w - 65, y: hrRb.y + 18.5, 'text-anchor': 'middle', 'font-size': '9.5', 'font-weight': '700', fill: p.occNorm.fg }, hrNoteG);
    hrNoteTxt.textContent = 'Builds Tech · +Skill';

    // AI Lab top-wall workforce telemetry pills (pointer-events: none so clicking anywhere opens AI Lab)
    const aiRb = ROOM_BOUNDS.ai_lab;
    const botTone = agentCount > 0
      ? { bg: p.btnBg, bd: p.btnStroke, fg: p.btnFg }
      : { bg: p.labelBg, bd: p.wall, fg: p.labelFg };
    const aiBotsG = el('g', { 'data-testid': 'room-ai-bots', 'pointer-events': 'none' }, chromeLayer);
    el('rect', { x: aiRb.x + 8, y: aiRb.y + 4, width: 96, height: 22, rx: 11, fill: botTone.bg, stroke: botTone.bd, 'stroke-width': 1.5 }, aiBotsG);
    const aiBotsTxt = el('text', { x: aiRb.x + 8 + 48, y: aiRb.y + 18.5, 'text-anchor': 'middle', 'font-size': '10.5', 'font-weight': '800', fill: botTone.fg }, aiBotsG);
    aiBotsTxt.textContent = `🤖 ${agentCount} ${agentCount === 1 ? 'Bot' : 'Bots'}`;

    const riskTone = agentRisk >= 4.0 ? p.occFull : agentRisk > 0 ? p.occNear : p.occNorm;
    const riskText = agentRisk >= 4.0
      ? `⚠ -${agentRisk.toFixed(1)} Sec/mo`
      : agentRisk > 0
        ? `-${agentRisk.toFixed(1)} Sec/mo`
        : '0 Security drag';
    const aiRiskG = el('g', { 'data-testid': 'room-ai-risk', 'pointer-events': 'none' }, chromeLayer);
    el('rect', { x: aiRb.x + aiRb.w - 154, y: aiRb.y + 4, width: 146, height: 22, rx: 11, fill: riskTone.bg, stroke: riskTone.bd, 'stroke-width': 1.4 }, aiRiskG);
    const aiRiskTxt = el('text', { x: aiRb.x + aiRb.w - 81, y: aiRb.y + 18.5, 'text-anchor': 'middle', 'font-size': '10.0', 'font-weight': '800', fill: riskTone.fg }, aiRiskG);
    aiRiskTxt.textContent = riskText;

    // Operating rooms: top header band + bottom-of-room Upgrade Building Progress Bar
    for (const meta of OPS_META) {
      const rb = ROOM_BOUNDS[meta.id];
      const dept = state.departments[meta.id];
      const kpiVal = state.kpis?.[meta.kpiKey] ?? 0;
      const kpiState = classifyKpi(kpiVal);
      const kpiTxt = `${Math.round(kpiVal)}%`;

      const titleW = 72;
      el('rect', { x: rb.x + 8, y: rb.y + 4, width: titleW, height: 22, rx: 6, fill: p.labelBg, stroke: p.wall, 'stroke-width': 1.6 }, chromeLayer);
      const rt = el('text', { x: rb.x + 8 + titleW / 2, y: rb.y + 18.5, 'text-anchor': 'middle', 'font-size': '9.8', 'font-weight': '800', fill: p.labelFg }, chromeLayer);
      rt.textContent = meta.title;

      const occ = getRoomOccupancy(state, meta.id);
      const occTone = occ >= ROOM_CAPACITY ? p.occFull : occ === ROOM_CAPACITY - 1 ? p.occNear : p.occNorm;
      const capX = rb.x + 8 + titleW + 4;
      const capG = el('g', { 'data-testid': `room-cap-${meta.id}` }, chromeLayer);
      el('rect', { x: capX, y: rb.y + 4, width: 34, height: 22, rx: 11, fill: occTone.bg, stroke: occTone.bd, 'stroke-width': 1.4 }, capG);
      const ct = el('text', { x: capX + 17, y: rb.y + 18.5, 'text-anchor': 'middle', 'font-size': '10.2', 'font-weight': '800', fill: occTone.fg }, capG);
      ct.textContent = `${occ}/${ROOM_CAPACITY}`;

      const kpiX = capX + 34 + 4;
      const kpiW = 58;
      el('rect', { x: kpiX, y: rb.y + 4, width: kpiW, height: 22, rx: 11, fill: kpiState.bg, stroke: kpiState.fg, 'stroke-width': 1.5 }, chromeLayer);
      const kt = el('text', { x: kpiX + kpiW / 2, y: rb.y + 18.5, 'text-anchor': 'middle', 'font-size': '10.2', 'font-weight': '800', fill: kpiState.fg }, chromeLayer);
      kt.textContent = `${kpiState.glyph} ${kpiTxt}`;

      const isSurged = activeSurges.includes(meta.id);
      const breakEven = isSurged ? 1.5 : 1.0;
      const roomMult = state.roomMultipliers?.[meta.id] ?? 0;
      const isAbove = roomMult > breakEven + 0.01;
      const isBelow = roomMult < breakEven - 0.01;
      const multState = isAbove
        ? { bg: '#ECFDF5', fg: '#047857', arrow: '▲' }
        : isBelow
          ? { bg: '#FEF2F2', fg: '#B91C1C', arrow: '▼' }
          : { bg: '#F1F5F9', fg: '#334155', arrow: '•' };
      const showTwoDecimals = (isBelow || isAbove) && roomMult.toFixed(1) === breakEven.toFixed(1);
      const multX = kpiX + kpiW + 4;
      el('rect', { x: multX, y: rb.y + 4, width: 56, height: 22, rx: 11, fill: multState.bg, stroke: multState.fg, 'stroke-width': 1.5 }, chromeLayer);
      const mt = el('text', { x: multX + 28, y: rb.y + 18.5, 'text-anchor': 'middle', 'font-size': '10.2', 'font-weight': '800', fill: multState.fg }, chromeLayer);
      mt.textContent = `${multState.arrow} ${roomMult.toFixed(showTwoDecimals ? 2 : 1)}×`;

      if (isSurged) {
        const sg = el('g', { 'data-testid': `surge-badge-${meta.id}` }, chromeLayer);
        el('rect', { x: rb.x + 8, y: rb.y + 30, width: 92, height: 20, rx: 10, fill: p.surge.bg, stroke: p.surge.stroke, 'stroke-width': 1.5 }, sg);
        const sTxt = el('text', { x: rb.x + 54, y: rb.y + 43.5, 'text-anchor': 'middle', 'font-size': '9.2', 'font-weight': '800', fill: p.surge.fg }, sg);
        sTxt.textContent = '🔥 Surge · 1.5×';
      }

      if (state.roomCrowdingActive?.[meta.id]) {
        const crowdX = isSurged ? rb.x + 106 : rb.x + 8;
        const cg = el('g', { 'data-testid': `crowd-badge-${meta.id}` }, chromeLayer);
        el('rect', { x: crowdX, y: rb.y + 30, width: 94, height: 20, rx: 10, fill: p.crowd.bg, stroke: p.crowd.stroke, 'stroke-width': 1.2 }, cg);
        const cTxt = el('text', { x: crowdX + 47, y: rb.y + 43.5, 'text-anchor': 'middle', 'font-size': '8.8', 'font-weight': '800', fill: p.crowd.fg }, cg);
        cTxt.textContent = '👥 Crowded (3rd+)';
      }

      const ownedCount = (dept.capexOwned || []).length;
      const deps = dept.deployments || [];
      const pickedHere = (state.reviewPickedRooms || []).includes(meta.id);

      if (inPlanningWindow) {
        const btnLabel = pickedHere ? '✓ Queued' : deps.length > 0 ? '⏳ In Progress' : '+ Upgrade';
        const btnTone = pickedHere ? p.picked : deps.length > 0 ? p.inProg : { bg: p.btnBg, stroke: p.btnStroke, fg: p.btnFg };
        chromeLayer.appendChild(makeSvgButton({
          x: rb.x + rb.w - 100,
          y: rb.y + 3,
          w: 92,
          h: 24,
          label: btnLabel,
          bg: btnTone.bg,
          stroke: btnTone.stroke,
          textColor: btnTone.fg,
          testId: `tech-btn-${meta.id}`,
          onClick: () => callbacks.onOpenUpgrades(meta.id)
        }));
      } else if (ownedCount > 0) {
        el('rect', { x: rb.x + rb.w - 80, y: rb.y + 4, width: 72, height: 22, rx: 11, fill: p.labelBg, stroke: p.ownedTone, 'stroke-width': 1.4 }, chromeLayer);
        const ot = el('text', { x: rb.x + rb.w - 44, y: rb.y + 19, 'text-anchor': 'middle', 'font-size': '9.5', 'font-weight': '800', fill: p.ownedTone }, chromeLayer);
        ot.textContent = `✓ ${ownedCount} Live`;
      }

      if (deps.length > 0) {
        renderUpgradeProgressBar(meta, rb, deps[0], inPlanningWindow, p);
      }
    }
  }

  function renderUpgradeProgressBar(meta, rb, d0, inPlanningWindow, p) {
    const pct = Math.max(0, Math.min(100, Math.round((d0.progressSec / Math.max(1, d0.totalSec)) * 100)));
    const speed = Number(d0.currentSpeed || 0);
    const crisisPaused = d0.pausedReason === 'active_event';
    const paused = crisisPaused || d0.status === 'paused' || speed <= 0;
    const barX = rb.x + 8;
    const barY = rb.y + rb.h - 24;
    const barW = rb.w - 16;
    const barH = 19;
    const innerW = barW - 4;
    const fillX = barX + 2;
    const fillW = Math.max(pct > 0 ? 4 : 0, (innerW * pct) / 100);
    const tone = crisisPaused ? p.upCrisis : paused ? p.upPaused : p.upActive;

    const bgAttrs = {
      class: inPlanningWindow ? 'svg-btn' : '',
      'data-testid': `upgrade-bar-${meta.id}`
    };
    if (inPlanningWindow) {
      bgAttrs.role = 'button';
      bgAttrs.tabindex = '0';
      bgAttrs['aria-label'] = `Manage upgrades for ${meta.title}`;
    }
    const bgG = el('g', bgAttrs, chromeLayer);

    if (inPlanningWindow) {
      el('rect', { x: barX, y: barY - 2, width: barW, height: barH + 7, rx: 8, fill: 'transparent' }, bgG);
    }

    // Dual clipPaths guarantee >= 5.0:1 AA contrast across both filled & unfilled bar regions
    const fillClipId = `upgrade-fill-clip-${meta.id}`;
    const bgClipId = `upgrade-bg-clip-${meta.id}`;
    const defs = el('defs', {}, bgG);
    const fillClip = el('clipPath', { id: fillClipId }, defs);
    el('rect', { x: fillX, y: barY, width: fillW.toFixed(1), height: barH }, fillClip);
    const bgClip = el('clipPath', { id: bgClipId }, defs);
    el('rect', { x: (fillX + fillW).toFixed(1), y: barY, width: Math.max(0, innerW - fillW + 2).toFixed(1), height: barH }, bgClip);

    el('rect', { x: barX, y: barY, width: barW, height: barH, rx: 6, fill: tone.frameFill, stroke: tone.frameStroke, 'stroke-width': 1.8 }, bgG);
    el('rect', { x: fillX, y: barY + 2, width: innerW, height: barH - 4, rx: 4, fill: tone.trackFill }, bgG);
    if (fillW > 0) {
      el('rect', { x: fillX, y: barY + 2, width: fillW.toFixed(1), height: barH - 4, rx: 4, fill: tone.progFill }, bgG);
    }

    const leftLabel = crisisPaused
      ? `🔥 ${d0.shortName} · Paused (Crisis)`
      : paused
        ? `⚠ ${d0.shortName} · Needs Human`
        : `🔧 ${d0.shortName}`;
    const rightLabel = paused ? `${pct}% · 0.0×` : `${pct}% · ${speed.toFixed(1)}×`;

    const bgTextGroup = el('g', { 'clip-path': `url(#${bgClipId})`, 'pointer-events': 'none' }, bgG);
    const bgLeftTxt = el('text', { x: barX + 8, y: barY + 13, 'font-size': '9.5', 'font-weight': '800', fill: tone.trackText }, bgTextGroup);
    bgLeftTxt.textContent = leftLabel;
    const bgRightTxt = el('text', { x: barX + barW - 8, y: barY + 13, 'text-anchor': 'end', 'font-size': '9.5', 'font-weight': '800', fill: tone.trackText }, bgTextGroup);
    bgRightTxt.textContent = rightLabel;

    const fillTextGroup = el('g', { 'clip-path': `url(#${fillClipId})`, 'pointer-events': 'none', 'aria-hidden': 'true' }, bgG);
    const fillLeftTxt = el('text', { x: barX + 8, y: barY + 13, 'font-size': '9.5', 'font-weight': '800', fill: tone.fillText }, fillTextGroup);
    fillLeftTxt.textContent = leftLabel;
    const fillRightTxt = el('text', { x: barX + barW - 8, y: barY + 13, 'text-anchor': 'end', 'font-size': '9.5', 'font-weight': '800', fill: tone.fillText }, fillTextGroup);
    fillRightTxt.textContent = rightLabel;

    if (inPlanningWindow) {
      bindActivate(bgG, (e) => { e.stopPropagation(); callbacks.onOpenUpgrades(meta.id); });
    }
  }

  // ── Layer E: Full-Room Drop-Zone Overlay (above actors so clicking ANYWHERE in target room works) ──
  function renderDropZonesLayer(state, { selectedStaffId, selectedPreview, hoveredRoomId }) {
    const selectedUnit = selectedStaffId ? state.staff.find((u) => u.id === selectedStaffId) : null;
    const dropOccKey = OPS_META.map((m) => getRoomOccupancy(state, m.id)).join(',');
    const dropKey = `${selectedStaffId || ''}|${selectedPreview?.valid ? 1 : 0}|${selectedUnit?.room || ''}|${selectedUnit?.targetRoom || ''}|${selectedUnit?.originRoom || ''}|${dropOccKey}`;

    if (dropKey !== lastDropKey) {
      lastDropKey = dropKey;
      lastDropHoverKey = '';
      dropLayer.textContent = '';
      dropLabelLayer.textContent = '';
      for (const k of Object.keys(dropZoneRefs)) delete dropZoneRefs[k];

      if (selectedUnit && selectedPreview?.valid) {
        for (const meta of OPS_META) {
          const rb = ROOM_BOUNDS[meta.id];
          const prev = selectedPreview.rooms?.[meta.id];
          if (!prev) continue;
          const isCurrent = !selectedUnit.targetRoom && selectedUnit.room === meta.id;
          const isQueuedTarget = Boolean(selectedUnit.targetRoom) && selectedUnit.targetRoom === meta.id;
          const isOriginRoom = Boolean(selectedUnit.targetRoom) && (selectedUnit.originRoom || selectedUnit.room) === meta.id;
          const occ = getRoomOccupancy(state, meta.id);
          const isFull = occ >= ROOM_CAPACITY && !isCurrent && !isQueuedTarget;
          const color = isFull
            ? '#B91C1C'
            : isQueuedTarget
              ? '#1D4ED8'
              : isOriginRoom
                ? '#B45309'
                : prev.multiplier >= 0.70 ? '#047857' : prev.multiplier >= 0.50 ? '#1D4ED8' : '#B45309';

          const handlePick = (e) => {
            e.stopPropagation();
            if (isCurrent || isQueuedTarget) callbacks.onSelectStaff(selectedStaffId);
            else callbacks.onRoomClick(meta.id);
          };

          const dg = el('g', {
            class: 'svg-drop-zone',
            'data-testid': `room-${meta.id}`,
            role: 'button',
            tabindex: '0',
            'aria-label': isFull
              ? `${meta.title}: Full (${ROOM_CAPACITY}/${ROOM_CAPACITY})`
              : isQueuedTarget
                ? `${meta.title}: Queued Destination`
                : isOriginRoom
                  ? `${meta.title}: Cancel move and stay here`
                  : `${meta.title}: ${prev.multiplier.toFixed(2)}x`
          }, dropLayer);

          const baseFill = isQueuedTarget ? '#1D4ED8' : isFull ? '#B91C1C' : '#1D4ED8';
          const baseFillOp = isQueuedTarget ? '0.12' : isFull ? '0.07' : (isCurrent ? '0.06' : '0.025');
          const baseStroke = isQueuedTarget ? '#1D4ED8' : isFull ? '#B91C1C' : (isCurrent ? '#047857' : isOriginRoom ? '#B45309' : '#94A3B8');
          const baseStrokeOp = isQueuedTarget ? '0.95' : isFull ? '0.78' : (isCurrent ? '0.7' : isOriginRoom ? '0.8' : '0.45');
          const baseStrokeW = isQueuedTarget ? '3.5' : '2';

          const rect = el('rect', {
            class: 'svg-drop-fill',
            x: rb.x + 3, y: rb.y + 3, width: rb.w - 6, height: rb.h - 6, rx: 4,
            fill: baseFill,
            'fill-opacity': baseFillOp,
            stroke: baseStroke,
            'stroke-opacity': baseStrokeOp,
            'stroke-width': baseStrokeW,
            'stroke-dasharray': isQueuedTarget ? '8 4' : '6 5'
          }, dg);
          dg.addEventListener('pointerenter', () => callbacks.onHoverRoom(meta.id));
          dg.addEventListener('pointerleave', () => callbacks.onHoverRoom(null));
          bindActivate(dg, handlePick);

          dropZoneRefs[meta.id] = {
            rect, rb, prev, color,
            isCurrent, isQueuedTarget, isOriginRoom, isFull,
            baseFill, baseFillOp, baseStroke, baseStrokeOp, baseStrokeW
          };
        }
      }
    }

    const dropHoverKey = `${dropKey}|${hoveredRoomId || ''}`;
    if (dropHoverKey === lastDropHoverKey) return;
    lastDropHoverKey = dropHoverKey;
    dropLabelLayer.textContent = '';

    for (const meta of OPS_META) {
      const ref = dropZoneRefs[meta.id];
      if (!ref) continue;
      const isHovered = hoveredRoomId === meta.id;
      const active = isHovered && !ref.isCurrent;
      ref.rect.setAttribute('fill', active ? ref.color : ref.baseFill);
      ref.rect.setAttribute('fill-opacity', active ? (ref.isFull ? '0.16' : '0.22') : ref.baseFillOp);
      ref.rect.setAttribute('stroke', active ? ref.color : ref.baseStroke);
      ref.rect.setAttribute('stroke-opacity', active ? '1' : ref.baseStrokeOp);
      ref.rect.setAttribute('stroke-width', active ? '4.5' : ref.baseStrokeW);
      ref.rect.setAttribute('stroke-dasharray', active ? '10 5' : (ref.isQueuedTarget ? '8 4' : '6 5'));

      if (active || ref.isQueuedTarget) {
        const { rb, prev, color } = ref;
        const dept = state.departments[meta.id];
        const hasUpgradeBar = (dept?.deployments || []).length > 0;
        const hasEventBar = Boolean(dept?.activeEvent);
        const pillY = hasEventBar && hasUpgradeBar ? rb.y + rb.h - 76 : (hasEventBar || hasUpgradeBar) ? rb.y + rb.h - 52 : rb.y + rb.h - 36;
        const text = ref.isQueuedTarget
          ? '→ Queued Destination'
          : ref.isOriginRoom
            ? 'Click to cancel move · Stay here'
            : ref.isFull
              ? `Full · ${ROOM_CAPACITY}/${ROOM_CAPACITY}`
              : `Click to move here · ${prev.multiplier.toFixed(2)}×`;
        const pw = Math.max(136, text.length * 6.5 + 24);
        const lg = el('g', { 'pointer-events': 'none' }, dropLabelLayer);
        el('rect', { x: rb.x + rb.w / 2 - pw / 2, y: pillY, width: pw, height: 26, rx: 13, fill: color, stroke: '#FFFFFF', 'stroke-width': 2.5 }, lg);
        const lt = el('text', { x: rb.x + rb.w / 2, y: pillY + 17, 'text-anchor': 'middle', 'font-size': '10.5', 'font-weight': '800', fill: '#FFFFFF' }, lg);
        lt.textContent = text;
      }
    }
  }

  // ── Layer F: Living Shaded Pixel-Art Characters + Persistent Desks + Door Queues + 8-Human Gather ──
  function renderActorsLayer(state, { selectedStaffId, wantGather, dtVisual, reduceMotion, darkTheme }, p) {
    const seniorHumans = state.staff.filter((u) => u.kind === 'human').slice(0, 8);
    const gatherSeatById = new Map();
    seniorHumans.forEach((u, idx) => gatherSeatById.set(u.id, idx));

    const usedFallback = new Map();
    const unitCoords = new Map();
    for (const u of state.staff) {
      if (u.targetRoom && u.originRoom) continue;
      const r = u.room in STATIONS ? u.room : 'dev';
      const list = STATIONS[r];
      let idx = Number.isInteger(u.stationIndex) && u.stationIndex >= 0 && u.stationIndex < list.length ? u.stationIndex : -1;
      if (idx === -1) {
        if (!usedFallback.has(r)) usedFallback.set(r, new Set());
        const seen = usedFallback.get(r);
        for (const other of state.staff) {
          if (!other.targetRoom && other.room === r && Number.isInteger(other.stationIndex)) seen.add(other.stationIndex);
        }
        idx = 0;
        while (seen.has(idx) && idx < list.length) idx++;
        if (idx >= list.length) idx = idx % list.length;
        seen.add(idx);
      }
      const st = list[idx];
      unitCoords.set(u.id, { x: st.x, y: st.y, pose: st.pose, room: r });
    }

    const queueCounters = {};
    const doorQueueMap = new Map();
    for (const u of state.staff) {
      const isQueued = Boolean(
        u.targetRoom
        && u.originRoom
        && (u.transitProgress || 0) <= 0
        && (u.queuedWhilePaused || state.speed === 0)
      );
      if (!isQueued) continue;
      const qRoom = u.originRoom in DOOR_QUEUES ? u.originRoom : 'dev';
      const qIdx = queueCounters[qRoom] || 0;
      queueCounters[qRoom] = qIdx + 1;
      const qPts = DOOR_QUEUES[qRoom];
      const pt = qPts[qIdx % qPts.length];
      doorQueueMap.set(u.id, { room: qRoom, qIdx, x: pt[0], y: pt[1] });
      lastDoorPositions.set(u.id, [pt[0], pt[1]]);
    }

    if (wantGather !== gatherState.lastWantGather) {
      gatherState.lastWantGather = wantGather;
      gatherStarts.clear();
      for (const u of seniorHumans) {
        const seatIdx = gatherSeatById.get(u.id);
        const seat = CONF_SEATS[seatIdx];
        const prevPos = lastRenderedPositions.get(u.id);
        const home = unitCoords.get(u.id);
        const startRoom = wantGather
          ? (u.originRoom && u.targetRoom ? (u.originRoom in ROOM_BOUNDS ? u.originRoom : 'dev') : (u.room in ROOM_BOUNDS ? u.room : 'dev'))
          : 'conference';
        const fallbackPt = wantGather
          ? (home ? [home.x, home.y] : (STATIONS[startRoom]?.[0] ? [STATIONS[startRoom][0].x, STATIONS[startRoom][0].y] : [460, 260]))
          : [seat.x, seat.y];
        gatherStarts.set(u.id, {
          room: startRoom,
          x: prevPos ? prevPos[0] : fallbackPt[0],
          y: prevPos ? prevPos[1] : fallbackPt[1]
        });
      }
      if (reduceMotion) {
        gatherState.mode = wantGather ? 'gathered' : 'office';
        gatherState.progress = wantGather ? 1 : 0;
      } else {
        gatherState.mode = wantGather ? 'gathering' : 'returning';
        gatherState.progress = 0;
      }
    }
    if (gatherState.mode === 'gathering') {
      gatherState.progress = Math.min(1, gatherState.progress + dtVisual * 0.8);
      if (gatherState.progress >= 1) gatherState.mode = 'gathered';
    } else if (gatherState.mode === 'returning') {
      gatherState.progress = Math.min(1, gatherState.progress + dtVisual * 0.8);
      if (gatherState.progress >= 1) {
        gatherState.mode = 'office';
        gatherState.progress = 0;
        gatherStarts.clear();
      }
    }

    const mugCount = gatherState.mode === 'gathered' ? seniorHumans.length : 0;
    const mugsKey = `${mugCount}`;
    if (mugsKey !== lastMugsKey) {
      lastMugsKey = mugsKey;
      confMugsLayer.textContent = '';
      for (let i = 0; i < mugCount; i++) {
        const seat = CONF_SEATS[i];
        if (!seat?.mug) continue;
        const [mx, my] = seat.mug;
        el('rect', { x: mx - 4, y: my - 4, width: 8, height: 8, fill: '#FFFFFF', stroke: '#1E293B', 'stroke-width': 1.5 }, confMugsLayer);
        el('rect', { x: mx - 2, y: my - 2, width: 4, height: 4, fill: '#78350F' }, confMugsLayer);
        el('rect', { x: mx - 1, y: my - 10, width: 2, height: 5, fill: '#FFFFFF', opacity: 0.78, class: 'anim-steam' }, confMugsLayer);
      }
    }

    const renderItems = [];
    state.staff.forEach((u, uIdx) => {
      let x, y, pose = 'standing_idle', stride = 0, isQueued = false, isWalking = false;
      const seatIdx = gatherSeatById.get(u.id);
      const inGatherChoreo = gatherState.mode !== 'office' && seatIdx !== undefined;

      if (inGatherChoreo) {
        const seat = CONF_SEATS[seatIdx];
        if (gatherState.mode === 'gathered') {
          x = seat.x;
          y = seat.y;
          pose = seat.pose;
        } else {
          const start = gatherStarts.get(u.id);
          const homeRoom = u.room in ROOM_BOUNDS ? u.room : 'dev';
          const homeInfo = unitCoords.get(u.id) || { x: STATIONS[homeRoom][0].x, y: STATIONS[homeRoom][0].y, pose: STATIONS[homeRoom][0].pose };
          if (gatherState.mode === 'gathering') {
            const sRoom = start?.room || homeRoom;
            const sPt = start ? [start.x, start.y] : [homeInfo.x, homeInfo.y];
            const path = buildTransitPath(sRoom, 'conference', sPt, [seat.x, seat.y]);
            [x, y] = pointAlongPolyline(path, gatherState.progress);
          } else {
            const sPt = start ? [start.x, start.y] : [seat.x, seat.y];
            const path = buildTransitPath('conference', homeRoom, sPt, [homeInfo.x, homeInfo.y]);
            [x, y] = pointAlongPolyline(path, gatherState.progress);
          }
          pose = 'walk';
          isWalking = true;
          stride = Math.floor(gatherState.progress * 14) % 2;
        }
      } else if (doorQueueMap.has(u.id)) {
        const q = doorQueueMap.get(u.id);
        x = q.x;
        y = q.y;
        pose = 'standing_idle';
        isQueued = true;
      } else if (u.targetRoom && u.originRoom) {
        let startPt;
        if (u.departedFromDoor) {
          const remembered = lastDoorPositions.get(u.id);
          startPt = remembered || (DOOR_QUEUES[u.originRoom]?.[0] || ROOM_BOUNDS[u.originRoom]?.door || [460, 260]);
        } else {
          const origList = STATIONS[u.originRoom] || [];
          const origIdx = Number.isInteger(u.originStationIndex) && origList[u.originStationIndex] ? u.originStationIndex : 0;
          const srcSt = origList[origIdx] || { x: ROOM_BOUNDS[u.originRoom].door[0], y: ROOM_BOUNDS[u.originRoom].door[1] - 24 };
          startPt = [srcSt.x, srcSt.y];
        }
        const dstList = STATIONS[u.targetRoom] || [];
        const dstIdx = Number.isInteger(u.targetStationIndex) && dstList[u.targetStationIndex] ? u.targetStationIndex : 0;
        const dstSt = dstList[dstIdx] || { x: ROOM_BOUNDS[u.targetRoom].door[0], y: ROOM_BOUNDS[u.targetRoom].door[1] + 24 };
        const path = buildTransitPath(u.originRoom, u.targetRoom, startPt, [dstSt.x, dstSt.y]);
        [x, y] = pointAlongPolyline(path, u.transitProgress || 0);
        pose = 'walk';
        isWalking = true;
        stride = Math.floor((u.transitProgress || 0) * 16) % 2;
      } else {
        const info = unitCoords.get(u.id);
        x = info.x;
        y = info.y;
        pose = info.pose;
      }

      lastRenderedPositions.set(u.id, [x, y]);
      const isSel = u.id === selectedStaffId;
      const zOrder = isSel ? 3 : isQueued ? 2 : isWalking ? 1 : 0;
      renderItems.push({ u, uIdx, x, y, pose, stride, isQueued, isWalking, isSel, zOrder });
    });

    renderItems.sort((a, b) => a.zOrder - b.zOrder || a.uIdx - b.uIdx);

    const liveIds = new Set(state.staff.map((u) => u.id));
    for (const [id, rec] of actorNodes) {
      if (!liveIds.has(id)) {
        rec.g.remove();
        actorNodes.delete(id);
      }
    }

    renderItems.forEach((item, i) => {
      const { u, x, y, pose, stride, isQueued, isWalking, isSel } = item;
      const showDest = Boolean(u.targetRoom && (isQueued || isWalking) && gatherState.mode === 'office');
      const drift = u.kind === 'agent' ? (u.lastDriftDelta || 0) : 0;
      const shortName = u.name.split(' ')[0];
      const sk = getUnitSkill(u, u.targetRoom || u.room);
      const plateTxt = showDest
        ? `${shortName} → ${DEPT_SHORT[u.targetRoom] || u.targetRoom}`
        : `${shortName} ${sk.toFixed(1)}×${drift > 0 ? '▲' : drift < 0 ? '▼' : ''}`;
      const ariaSkill = getUnitSkill(u, u.room).toFixed(1);
      const structKey = [
        u.kind, u.name, u.avatarId || '', u.primaryRole || u.role || '', u.color || '',
        isSel ? 1 : 0, showDest ? 1 : 0, plateTxt, pose, stride, darkTheme ? 1 : 0, drift,
        (u.burnout || 0) > 50 ? 1 : 0, ariaSkill
      ].join('|');

      let rec = actorNodes.get(u.id);
      if (!rec) {
        const g = el('g', { class: 'svg-actor', role: 'button', tabindex: '0', 'data-testid': `actor-${u.id}` });
        const uid = u.id;
        bindActivate(g, (e) => { e.stopPropagation(); callbacks.onSelectStaff(uid); });
        rec = { g, key: null };
        actorNodes.set(u.id, rec);
      }
      const ag = rec.g;

      if (rec.key !== structKey) {
        rec.key = structKey;
        ag.textContent = '';
        ag.setAttribute('class', `svg-actor${isSel ? ' is-selected' : ''}`);
        ag.setAttribute('aria-label', `${u.name}, ${u.kind === 'agent' ? 'AI Bot' : 'Human'}, ${ariaSkill}x`);

        el('rect', { x: -29, y: -32, width: 58, height: 60, rx: 10, fill: 'transparent' }, ag);
        el('circle', {
          class: 'svg-actor-ring',
          cx: 0, cy: -6, r: 23,
          fill: isSel ? 'rgba(29,78,216,0.14)' : 'rgba(96,165,250,0.12)',
          stroke: isSel ? '#1D4ED8' : '#60A5FA',
          'stroke-width': isSel ? 3 : 2,
          opacity: isSel ? '1' : '0'
        }, ag);

        if (u.kind === 'agent') drawPixelBot(ag, 0, -4, u, pose === 'walk');
        else drawPixelHuman(ag, 0, 0, u, pose, stride);

        const plateW = Math.max(62, Math.ceil(plateTxt.length * 6.0 + 14));
        const plateTop = 9;
        const plateFill = showDest ? p.plateDest.fill : p.labelBg;
        const plateStroke = showDest
          ? p.plateDest.stroke
          : (u.kind === 'agent'
              ? p.plateAgent.stroke
              : (drift > 0 ? '#047857' : drift < 0 ? '#B91C1C' : p.wall));
        const plateFg = showDest
          ? p.plateDest.fg
          : (u.kind === 'agent' ? p.plateAgent.fg : p.labelFg);
        el('rect', { x: -plateW / 2, y: plateTop, width: plateW, height: 16, rx: 8, fill: plateFill, stroke: plateStroke, 'stroke-width': showDest ? 1.8 : 1.4 }, ag);
        const nt = el('text', { x: 0, y: plateTop + 12, 'text-anchor': 'middle', 'font-size': '9.8', 'font-weight': '800', fill: plateFg }, ag);
        nt.textContent = plateTxt;
      }

      ag.setAttribute('transform', `translate(${x.toFixed(1)}, ${y.toFixed(1)})`);
      if (actorsLayer.children[i] !== ag) {
        const wasFocused = document.activeElement === ag;
        actorsLayer.insertBefore(ag, actorsLayer.children[i] || null);
        if (wasFocused && typeof ag.focus === 'function') ag.focus({ preventScroll: true });
      }

      if (isSel) {
        if (!selectedHit || selectedHit.id !== u.id) {
          selectedHitLayer.textContent = '';
          const uid = u.id;
          const hit = el('rect', {
            x: x - 29, y: y - 32, width: 58, height: 60, rx: 10,
            fill: 'transparent',
            class: 'svg-actor',
            role: 'button',
            tabindex: '-1',
            'aria-label': `Deselect ${u.name}`
          }, selectedHitLayer);
          hit.addEventListener('click', (e) => {
            e.stopPropagation();
            callbacks.onSelectStaff(uid);
          });
          selectedHit = { id: u.id, rect: hit };
        }
        selectedHit.rect.setAttribute('x', (x - 29).toFixed(1));
        selectedHit.rect.setAttribute('y', (y - 32).toFixed(1));
      }
    });

    while (actorsLayer.children.length > renderItems.length) actorsLayer.lastElementChild.remove();

    if (!renderItems.some((it) => it.isSel) && selectedHit) {
      selectedHitLayer.textContent = '';
      selectedHit = null;
    }
  }

  // ── Layer G: Active Room Event Red Progress Bars (stacked cleanly above Upgrade Bar if present) ──
  function renderActiveEventBarsLayer(state, { darkTheme }, p) {
    const eventKey = OPS_META.map((m) => {
      const d = state.departments[m.id];
      const hasDep = (d.deployments || []).length > 0 ? 1 : 0;
      return `${m.id}:${d.activeEvent?.id || ''}:${hasDep}:${darkTheme ? 1 : 0}`;
    }).join('|');

    if (eventKey !== lastEventKey) {
      lastEventKey = eventKey;
      hazardLayer.textContent = '';
      for (const k of Object.keys(eventBarRefs)) delete eventBarRefs[k];

      for (const meta of OPS_META) {
        const dept = state.departments[meta.id];
        const ev = dept.activeEvent;
        if (!ev) continue;
        const rb = ROOM_BOUNDS[meta.id];
        const hasDep = (dept.deployments || []).length > 0;
        const barX = rb.x + 8;
        const barY = hasDep ? (rb.y + rb.h - 46) : (rb.y + rb.h - 24);
        const barW = rb.w - 16;
        const barH = 19;
        const innerW = barW - 4;

        const eg = el('g', {
          class: 'svg-btn svg-event-bar',
          role: 'button',
          tabindex: '0',
          'data-testid': `event-bar-${meta.id}`,
          'aria-label': `Active event in ${meta.title}: ${ev.title}. Click to select backup teammate.`
        }, hazardLayer);

        const fillX = barX + 2;
        const fillClipId = `event-fill-clip-${meta.id}`;
        const bgClipId = `event-bg-clip-${meta.id}`;
        const defs = el('defs', {}, eg);
        const fillClip = el('clipPath', { id: fillClipId }, defs);
        const fillClipRect = el('rect', { x: barX, y: barY, width: barW, height: barH }, fillClip);
        const bgClip = el('clipPath', { id: bgClipId }, defs);
        const bgClipRect = el('rect', { x: barX + barW, y: barY, width: 0, height: barH }, bgClip);

        el('rect', { x: barX, y: hasDep ? barY : barY - 2, width: barW, height: hasDep ? barH : barH + 7, rx: 8, fill: 'transparent' }, eg);
        el('rect', { class: 'svg-event-frame', x: barX, y: barY, width: barW, height: barH, rx: 6, fill: p.eventFrameFill, stroke: '#B91C1C', 'stroke-width': 1.8 }, eg);
        el('rect', { x: fillX, y: barY + 2, width: innerW, height: barH - 4, rx: 4, fill: p.eventTrackFill }, eg);
        const fillRect = el('rect', { x: fillX, y: barY + 2, width: innerW, height: barH - 4, rx: 4, fill: '#B91C1C' }, eg);

        const bgTextGroup = el('g', { 'clip-path': `url(#${bgClipId})`, 'pointer-events': 'none' }, eg);
        const bgLeftTxt = el('text', { x: barX + 8, y: barY + 13, 'font-size': '9.5', 'font-weight': '800', fill: p.eventBgText }, bgTextGroup);
        const bgRightTxt = el('text', { x: barX + barW - 8, y: barY + 13, 'text-anchor': 'end', 'font-size': '9.5', 'font-weight': '800', fill: p.eventBgText }, bgTextGroup);

        const fillTextGroup = el('g', { 'clip-path': `url(#${fillClipId})`, 'pointer-events': 'none', 'aria-hidden': 'true' }, eg);
        const fillLeftTxt = el('text', { x: barX + 8, y: barY + 13, 'font-size': '9.5', 'font-weight': '800', fill: '#FFFFFF' }, fillTextGroup);
        const fillRightTxt = el('text', { x: barX + barW - 8, y: barY + 13, 'text-anchor': 'end', 'font-size': '9.5', 'font-weight': '800', fill: '#FFFFFF' }, fillTextGroup);

        bindActivate(eg, (e) => {
          e.stopPropagation();
          callbacks.onEventBarClick(meta.id);
        });

        eventBarRefs[meta.id] = {
          fillRect, fillClipRect, bgClipRect,
          bgLeftTxt, bgRightTxt, fillLeftTxt, fillRightTxt,
          barX, barW, fillX, innerW
        };
      }
    }

    for (const meta of OPS_META) {
      const ev = state.departments[meta.id].activeEvent;
      const ref = eventBarRefs[meta.id];
      if (!ev || !ref) continue;
      const workTotal = Math.max(0.01, Number(ev.workTotal || 1));
      const workRem = Math.max(0, Math.min(workTotal, Number(ev.workRemaining ?? 0)));
      const pct = Math.max(0, Math.min(100, Math.round((workRem / workTotal) * 100)));
      const speed = Number(ev.currentSpeed || 0);
      const fillW = pct > 0 ? Math.max(4, (ref.innerW * pct) / 100) : 0;
      const splitX = pct >= 100 ? ref.barX + ref.barW : pct <= 0 ? ref.barX : ref.fillX + fillW;

      ref.fillRect.setAttribute('width', fillW.toFixed(1));
      ref.fillClipRect.setAttribute('width', Math.max(0, splitX - ref.barX).toFixed(1));
      ref.bgClipRect.setAttribute('x', splitX.toFixed(1));
      ref.bgClipRect.setAttribute('width', Math.max(0, (ref.barX + ref.barW) - splitX).toFixed(1));

      const rawTitle = String(ev.title || 'Active Event');
      const shortTitle = rawTitle.length > 28 ? `${rawTitle.slice(0, 27)}…` : rawTitle;
      const leftLabel = `◆ ${shortTitle}`;
      const rightLabel = speed <= 0 ? '0.0× · Send Staff!' : `${pct}% · ${speed.toFixed(1)}×`;

      ref.bgLeftTxt.textContent = leftLabel;
      ref.fillLeftTxt.textContent = leftLabel;
      ref.bgRightTxt.textContent = rightLabel;
      ref.fillRightTxt.textContent = rightLabel;
    }
  }

  // ── Layer H: Self-Retiring Onboarding Speech Bubble ──
  function renderCueLayer(activeCue) {
    const cueKey = activeCue ? `${activeCue.id}:${activeCue.room}:${activeCue.text}` : '';
    if (cueKey === lastCueKey) return;
    lastCueKey = cueKey;
    cueLayer.textContent = '';
    if (!activeCue) return;
    const cw = 436;
    const cx = 460 - cw / 2;
    const cy = 246;
    el('rect', { x: cx, y: cy, width: cw, height: 28, rx: 14, fill: '#1D4ED8', stroke: '#FFFFFF', 'stroke-width': 2 }, cueLayer);
    const ct = el('text', { x: 460, y: cy + 18, 'text-anchor': 'middle', 'font-size': '11', 'font-weight': '700', fill: '#FFFFFF' }, cueLayer);
    ct.textContent = activeCue.text;
  }

  function roundedRectCutoutPath(x, y, w, h, r) {
    const cr = Math.max(0, Math.min(r, w / 2, h / 2));
    return [
      `M${x + cr},${y}`,
      `H${x + w - cr}`,
      `A${cr},${cr} 0 0 1 ${x + w},${y + cr}`,
      `V${y + h - cr}`,
      `A${cr},${cr} 0 0 1 ${x + w - cr},${y + h}`,
      `H${x + cr}`,
      `A${cr},${cr} 0 0 1 ${x},${y + h - cr}`,
      `V${y + cr}`,
      `A${cr},${cr} 0 0 1 ${x + cr},${y}`,
      'Z'
    ].join(' ');
  }

  // ── Layer I: Diegetic CEO Spotlight Tour Scrim & Cutout Rings ──
  function renderTourSpotlightLayer(tourSpotlight, phase) {
    const targets = Array.isArray(tourSpotlight?.spotlights?.svg)
      ? tourSpotlight.spotlights.svg
      : [];
    const tourKey = tourSpotlight
      ? `${tourSpotlight.beat?.id || ''}|${phase}|${targets.join(',')}`
      : '';
    if (tourKey === lastTourKey) return;
    lastTourKey = tourKey;
    tourSpotlightLayer.textContent = '';
    if (!tourSpotlight) return;

    const holes = [];
    for (const id of targets) {
      if (id === 'upgrades') {
        // Exact match to makeSvgButton({ x: rb.x + rb.w - 100, y: rb.y + 3, w: 92, h: 24 }) padded by 4px
        for (const meta of OPS_META) {
          const rb = ROOM_BOUNDS[meta.id];
          if (!rb) continue;
          holes.push({ x: rb.x + rb.w - 104, y: rb.y - 1, w: 100, h: 32, r: 10 });
        }
      } else if (ROOM_BOUNDS[id]) {
        const rb = ROOM_BOUNDS[id];
        holes.push({ x: rb.x - 2, y: rb.y - 2, w: rb.w + 4, h: rb.h + 4, r: 10 });
      }
    }

    const parts = ['M0,0 H920 V760 H0 Z'];
    for (const h of holes) {
      parts.push(roundedRectCutoutPath(h.x, h.y, h.w, h.h, h.r));
    }
    el('path', {
      class: 'tour-svg-scrim',
      'fill-rule': 'evenodd',
      d: parts.join(' '),
      'data-testid': 'tour-svg-scrim'
    }, tourSpotlightLayer);

    for (const h of holes) {
      el('rect', {
        class: 'tour-svg-ring-halo',
        x: h.x, y: h.y, width: h.w, height: h.h, rx: h.r
      }, tourSpotlightLayer);
      el('rect', {
        class: 'tour-svg-ring',
        x: h.x, y: h.y, width: h.w, height: h.h, rx: h.r
      }, tourSpotlightLayer);
    }
  }

  function update(state, uiState, tourSpotlightArg = undefined) {
    if (!state) return;
    const {
      selectedStaffId,
      selectedPreview,
      hoveredRoomId,
      activeCue,
      darkTheme
    } = uiState;
    const tourSpotlight = tourSpotlightArg !== undefined ? tourSpotlightArg : (uiState.tourSpotlight || null);
    lastSelectedStaffId = selectedStaffId || null;
    const p = darkTheme ? PALETTE.dark : PALETTE.light;

    if (builtTheme !== darkTheme) {
      builtTheme = darkTheme;
      bgImage.setAttribute('href', darkTheme ? BUILDING_ASSETS.dark : BUILDING_ASSETS.light);
      buildAmbientAnimations();
      lastChromeKey = '';
      lastReviewPickKey = '';
      lastDropKey = '';
      lastCueKey = '';
      lastPetsKey = '';
      lastEventKey = '';
      lastTourKey = '';
    }

    if (state.phase === 'title' || state.seed !== lastSeed) {
      lastSeed = state.seed;
      gatherState.mode = 'office';
      gatherState.progress = 0;
      gatherState.lastWantGather = false;
      gatherStarts.clear();
      lastRenderedPositions.clear();
      lastDoorPositions.clear();
    }

    const activeIds = new Set(state.staff.map((u) => u.id));
    for (const id of [...lastRenderedPositions.keys()]) if (!activeIds.has(id)) lastRenderedPositions.delete(id);
    for (const id of [...lastDoorPositions.keys()]) if (!activeIds.has(id)) lastDoorPositions.delete(id);

    const anyEvent = Object.values(state.departments).some((d) => Boolean(d.activeEvent));
    const prodFactor = state.treasury?.revenueFactors?.productFactor ?? 1.15;
    renderPetsPenLayer(anyEvent, state.kpis?.productQuality ?? 55, prodFactor, state.month);

    const isKickoff = state.phase === 'kickoff';
    const isReview = state.phase === 'quarterly_review';
    const inPlanningWindow = isKickoff || isReview;
    const hideReviewPicks = Boolean(uiState.hideReviewPicks);

    renderReviewPicksLayer(state, { inPlanningWindow, selectedStaffId, hideReviewPicks });
    renderRoomChromeLayer(state, { isKickoff, isReview, inPlanningWindow, darkTheme }, p);
    renderDropZonesLayer(state, { selectedStaffId, selectedPreview, hoveredRoomId });
    renderActorsLayer(state, {
      selectedStaffId,
      wantGather: Boolean(uiState.wantGather),
      dtVisual: Math.min(0.1, Math.max(0, uiState.dtVisual || 0)),
      reduceMotion: Boolean(uiState.reduceMotion),
      darkTheme
    }, p);
    renderActiveEventBarsLayer(state, { darkTheme }, p);
    renderCueLayer(activeCue);
    renderTourSpotlightLayer(tourSpotlight, state.phase);
  }

  return {
    update,
    isGathered: () => gatherState.mode === 'gathered',
    isGatheringActive: () => gatherState.mode === 'gathering' || gatherState.mode === 'returning'
  };
}
