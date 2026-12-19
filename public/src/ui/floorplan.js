/**
 * Unified Shaded Fauxel Pixel-Art Building (floorplan.js)
 * Layers crisp pixel-art building bitmaps (building_daylight.png / building_dark.png,
 * 230×190 × 4 = 920×760) beneath matched 3-tone shaded SVG sprites (shape-rendering="crispEdges"),
 * subtle ambient animations, true multi-segment doorway hallway pathing,
 * bottom-of-room Upgrade Building progress bars, clickable Kickoff/Review room pickers,
 * pixel-flame Hazard Containment rings, and Selection-IS-Preview floor overlays.
 */

import { formatMoney } from './topStrip.js';

const SVG_NS = 'http://www.w3.org/2000/svg';

function el(tag, attrs = {}, parent = null) {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v !== null && v !== undefined) node.setAttribute(k, String(v));
  }
  if (parent) parent.appendChild(node);
  return node;
}

const BUILDING_ASSETS = {
  light: './assets/building_daylight.png',
  dark: './assets/building_dark.png'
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
    { x: 364, y: 400, pose: 'standing_idle' },
    { x: 344, y: 440, pose: 'standing_idle' }
  ],
  sec: [
    { x: 604, y: 384, pose: 'seated_desk' },
    { x: 724, y: 384, pose: 'seated_desk' },
    { x: 604, y: 442, pose: 'seated_desk' },
    { x: 724, y: 442, pose: 'seated_desk' },
    { x: 832, y: 404, pose: 'standing_radar' },
    { x: 840, y: 440, pose: 'standing_idle' }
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
    { x: 844, y: 624, pose: 'standing_idle' },
    { x: 836, y: 668, pose: 'standing_idle' }
  ]
};

const OPS_META = [
  { id: 'dev',   title: 'Product / Dev',   kpiKey: 'productQuality',  kpiLabel: 'Prod' },
  { id: 'sec',   title: 'Security',        kpiKey: 'securityPosture', kpiLabel: 'Sec'  },
  { id: 'infra', title: 'Servers & Cloud', kpiKey: 'systemUptime',    kpiLabel: 'Up'   },
  { id: 'cx',    title: 'Help Desk',       kpiKey: 'customerTrust',   kpiLabel: 'Cust' }
];

const ROLE_PALETTE = {
  dev:        { mid: '#0D9488', hi: '#2DD4BF', dk: '#0F766E' },
  sec:        { mid: '#047857', hi: '#34D399', dk: '#065F46' },
  infra:      { mid: '#EA580C', hi: '#FB923C', dk: '#9A3412' },
  cx:         { mid: '#7C3AED', hi: '#A78BFA', dk: '#5B21B6' },
  generalist: { mid: '#334155', hi: '#64748B', dk: '#1E293B' }
};

const HAIR_PALETTES = [
  { mid: '#7C4A2D', hi: '#B07A50', dk: '#4A2C1B' },
  { mid: '#1E293B', hi: '#475569', dk: '#0F172A' },
  { mid: '#92400E', hi: '#D97706', dk: '#451A03' },
  { mid: '#3F3F46', hi: '#71717A', dk: '#18181B' },
  { mid: '#2A1C16', hi: '#5C3D2E', dk: '#140D0A' }
];

const SKIN_TONES = ['#F2C9AC', '#E6B89C', '#C6865A', '#8D5524', '#F5D0B5'];

export function getUnitSkill(unit, deptId) {
  if (!unit) return 1.0;
  if (unit.kind === 'agent') return Number(unit.skill ?? 1.0);
  if (unit.skills && typeof unit.skills[deptId] === 'number') return unit.skills[deptId];
  return unit.role === deptId ? 0.75 : (unit.role === 'generalist' ? 0.62 : 0.42);
}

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

export function getHumanAppearance(unitOrCand) {
  const key = String(unitOrCand?.avatarId || unitOrCand?.portraitId || unitOrCand?.name || unitOrCand?.id || 'default');
  const hash = Array.from(key).reduce((acc, ch, i) => acc + ch.charCodeAt(0) * (i + 3), 0);
  const role = unitOrCand?.primaryRole || unitOrCand?.role || 'generalist';
  return {
    skin: SKIN_TONES[hash % SKIN_TONES.length],
    hair: HAIR_PALETTES[(hash * 3 + 1) % HAIR_PALETTES.length],
    shirt: ROLE_PALETTE[role] || ROLE_PALETTE.generalist
  };
}

export function renderUnitAvatarSvg(unitOrCand) {
  const isAgent = unitOrCand?.kind === 'agent';
  const svg = el('svg', {
    class: 'unit-avatar-svg',
    viewBox: '-20 -33 40 48',
    'shape-rendering': 'crispEdges',
    'aria-hidden': 'true'
  });
  if (isAgent) {
    drawPixelBot(svg, 0, 2, unitOrCand, false);
  } else {
    drawPixelHuman(svg, 0, 2, unitOrCand, 'standing_idle', 0);
  }
  return svg;
}

function drawPixelBot(parent, x, y, unit, isWalking = false) {
  const accent = unit.color || '#0EA5E9';
  const wrap = el('g', { transform: `translate(${Math.round(x)},${Math.round(y)})` }, parent);
  const g = el('g', { class: isWalking ? 'anim-walk' : 'anim-bot-hover', 'shape-rendering': 'crispEdges' }, wrap);

  el('ellipse', { cx: 0, cy: 13, rx: 11, ry: 3, fill: 'rgba(15,23,42,0.28)' }, g);
  el('rect', { x: -1, y: -26, width: 2, height: 6, fill: '#1E293B' }, g);
  el('rect', { x: -3, y: -29, width: 6, height: 4, fill: '#FBBF24', stroke: '#1E293B', 'stroke-width': 1 }, g);
  el('rect', { x: -2, y: -28, width: 2, height: 2, fill: '#FEF08A' }, g);
  el('rect', { x: -14, y: 1, width: 3, height: 9, fill: '#475569', stroke: '#1E293B', 'stroke-width': 1 }, g);
  el('rect', { x: 11, y: 1, width: 3, height: 9, fill: '#475569', stroke: '#1E293B', 'stroke-width': 1 }, g);
  el('rect', { x: -12, y: -20, width: 24, height: 20, fill: '#F8FAFC', stroke: '#1E293B', 'stroke-width': 2 }, g);
  el('rect', { x: -10, y: -18, width: 20, height: 3, fill: '#FFFFFF' }, g);
  el('rect', { x: -10, y: -4, width: 20, height: 2, fill: '#BAE6FD' }, g);
  el('rect', { x: 8, y: -16, width: 2, height: 14, fill: '#CBD5E1' }, g);
  el('rect', { x: -9, y: -15, width: 18, height: 9, fill: '#0F172A' }, g);
  el('rect', { x: -7, y: -13, width: 5, height: 5, fill: '#38BDF8', class: 'anim-led-a' }, g);
  el('rect', { x: 2, y: -13, width: 5, height: 5, fill: '#38BDF8', class: 'anim-led-b' }, g);
  el('rect', { x: -6, y: -12, width: 2, height: 2, fill: '#E0F2FE' }, g);
  el('rect', { x: 3, y: -12, width: 2, height: 2, fill: '#E0F2FE' }, g);
  el('rect', { x: -10, y: 0, width: 20, height: 9, fill: accent, stroke: '#1E293B', 'stroke-width': 2 }, g);
  el('rect', { x: -8, y: 2, width: 16, height: 2, fill: 'rgba(255,255,255,0.35)' }, g);
  el('rect', { x: -5, y: 4, width: 3, height: 3, fill: '#34D399' }, g);
  el('rect', { x: 2, y: 4, width: 3, height: 3, fill: '#FBBF24' }, g);
}

function drawPixelHuman(parent, x, y, unit, pose = 'standing_idle', stride = 0) {
  const { skin, hair, shirt } = getHumanAppearance(unit);
  const isSeated = pose === 'seated_desk' || pose === 'seated_headset';

  const wrap = el('g', { transform: `translate(${Math.round(x)},${Math.round(y)})` }, parent);
  const animCls = isSeated ? 'anim-type' : (pose === 'walk' ? 'anim-walk' : (pose === 'standing_server' || pose === 'standing_radar' ? 'anim-work' : ''));
  const g = el('g', { class: animCls, 'shape-rendering': 'crispEdges' }, wrap);

  if (isSeated) {
    el('rect', { x: -10, y: -14, width: 4, height: 4, fill: skin }, g);
    el('rect', { x: 6, y: -14, width: 4, height: 4, fill: skin }, g);
    el('rect', { x: -13, y: -9, width: 26, height: 15, fill: shirt.mid, stroke: '#1E293B', 'stroke-width': 2 }, g);
    el('rect', { x: -11, y: -7, width: 22, height: 3, fill: shirt.hi }, g);
    el('rect', { x: -11, y: -4, width: 3, height: 8, fill: shirt.dk }, g);
    el('rect', { x: 8, y: -4, width: 3, height: 8, fill: shirt.dk }, g);
    el('rect', { x: -6, y: -9, width: 12, height: 6, fill: shirt.dk }, g);
    el('rect', { x: -4, y: -7, width: 8, height: 3, fill: shirt.mid }, g);
    el('rect', { x: -11, y: -26, width: 22, height: 18, fill: hair.mid, stroke: '#1E293B', 'stroke-width': 2 }, g);
    el('rect', { x: -8, y: -24, width: 10, height: 4, fill: hair.hi }, g);
    el('rect', { x: -9, y: -13, width: 18, height: 3, fill: hair.dk }, g);
    el('rect', { x: -13, y: -17, width: 3, height: 4, fill: skin }, g);
    el('rect', { x: 10, y: -17, width: 3, height: 4, fill: skin }, g);
  } else {
    el('ellipse', { cx: 0, cy: 13, rx: 10, ry: 3, fill: 'rgba(15,23,42,0.26)' }, g);
    const lOff = pose === 'walk' ? (stride ? -2 : 2) : 0;
    const rOff = pose === 'walk' ? (stride ? 2 : -2) : 0;
    el('rect', { x: -7, y: 5 + lOff, width: 5, height: 9, fill: '#1E293B' }, g);
    el('rect', { x: 2, y: 5 + rOff, width: 5, height: 9, fill: '#1E293B' }, g);
    el('rect', { x: -11, y: -8, width: 22, height: 14, fill: shirt.mid, stroke: '#1E293B', 'stroke-width': 2 }, g);
    el('rect', { x: -9, y: -6, width: 18, height: 3, fill: shirt.hi }, g);
    el('rect', { x: -9, y: -3, width: 3, height: 7, fill: shirt.dk }, g);
    el('rect', { x: -14, y: -6, width: 4, height: 10, fill: skin, stroke: '#1E293B', 'stroke-width': 1.5 }, g);
    el('rect', { x: 10, y: -6, width: 4, height: 10, fill: skin, stroke: '#1E293B', 'stroke-width': 1.5 }, g);
    if (pose === 'standing_server') {
      el('rect', { x: 13, y: -15, width: 4, height: 12, fill: '#94A3B8', stroke: '#1E293B', 'stroke-width': 1.2, class: 'anim-wrench' }, g);
      el('rect', { x: 12, y: -18, width: 6, height: 4, fill: '#CBD5E1', stroke: '#1E293B', 'stroke-width': 1 }, g);
    }
    el('rect', { x: -10, y: -25, width: 20, height: 17, fill: skin, stroke: '#1E293B', 'stroke-width': 2 }, g);
    el('rect', { x: -11, y: -28, width: 22, height: 8, fill: hair.mid, stroke: '#1E293B', 'stroke-width': 1.8 }, g);
    el('rect', { x: -8, y: -26, width: 9, height: 3, fill: hair.hi }, g);
    el('rect', { x: -5, y: -17, width: 3, height: 4, fill: '#1E293B' }, g);
    el('rect', { x: 2, y: -17, width: 3, height: 4, fill: '#1E293B' }, g);
    el('rect', { x: -4, y: -17, width: 1, height: 1, fill: '#FFFFFF' }, g);
    el('rect', { x: 3, y: -17, width: 1, height: 1, fill: '#FFFFFF' }, g);
    el('rect', { x: -3, y: -11, width: 6, height: 2, fill: '#9A3412' }, g);
  }

  if (pose === 'seated_headset') {
    el('rect', { x: -13, y: -20, width: 3, height: 6, fill: '#0F172A' }, g);
    el('rect', { x: 10, y: -20, width: 3, height: 6, fill: '#0F172A' }, g);
  }

  if ((unit.burnout || 0) > 50) {
    el('rect', { x: 7, y: -30, width: 10, height: 10, fill: '#F59E0B', stroke: '#1E293B', 'stroke-width': 1.5 }, g);
    const ex = el('text', { x: 12, y: -22, 'text-anchor': 'middle', 'font-size': '8', 'font-weight': '900', fill: '#1E293B' }, g);
    ex.textContent = '!';
  }
}

export function createOfficeFloorplan({ svgEl, data, callbacks }) {
  const bgImage = el('image', {
    class: 'building-bitmap',
    x: 0, y: 0, width: 920, height: 760,
    href: BUILDING_ASSETS.light,
    preserveAspectRatio: 'none'
  }, svgEl);

  const ambientLayer = el('g', { id: 'layer-ambient' }, svgEl);
  const petsLayer = el('g', { id: 'layer-pets' }, svgEl);
  const reviewPickLayer = el('g', { id: 'layer-review-picks' }, svgEl);
  const dropLayer = el('g', { id: 'layer-drop' }, svgEl);
  const actorsLayer = el('g', { id: 'layer-actors' }, svgEl);
  const chromeLayer = el('g', { id: 'layer-chrome' }, svgEl);
  const dropLabelLayer = el('g', { id: 'layer-drop-labels' }, svgEl);
  const hazardLayer = el('g', { id: 'layer-hazards' }, svgEl);
  const cueLayer = el('g', { id: 'layer-cue' }, svgEl);

  let builtTheme = null;
  let lastActorsKey = '';
  let lastChromeKey = '';
  let lastReviewPickKey = '';
  let lastDropKey = '';
  let lastDropHoverKey = '';
  const dropZoneRefs = {};
  let lastCueKey = '';
  let lastPetsKey = '';
  let lastEventKey = '';
  let lastMugsKey = '';
  const eventBarRefs = {};

  // Visual-only Conference Room Gather / Return choreography (ZERO sim.js mutation!)
  const CONF_SEATS = [
    { x: 404, y: 100, mug: [404, 112], pose: 'standing_idle' },
    { x: 460, y: 100, mug: [460, 112], pose: 'standing_idle' },
    { x: 516, y: 100, mug: [516, 112], pose: 'standing_idle' },
    { x: 404, y: 176, mug: [404, 154], pose: 'seated_desk' },
    { x: 460, y: 176, mug: [460, 154], pose: 'seated_desk' },
    { x: 516, y: 176, mug: [516, 154], pose: 'seated_desk' },
    { x: 356, y: 132, mug: [382, 128], pose: 'standing_idle' },
    { x: 562, y: 132, mug: [536, 128], pose: 'standing_idle' },
    { x: 326, y: 178, mug: null, pose: 'standing_idle' },
    { x: 594, y: 178, mug: null, pose: 'standing_idle' },
    { x: 326, y: 106, mug: null, pose: 'standing_idle' },
    { x: 594, y: 106, mug: null, pose: 'standing_idle' }
  ];
  const confMugsLayer = el('g', { id: 'layer-conf-mugs', 'shape-rendering': 'crispEdges' }, ambientLayer);
  const gatherState = {
    mode: 'office',
    progress: 0,
    lastWantGather: false
  };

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

  function updatePetsPen(frozen, productScore, productFactor, month) {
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

  function makeSvgButton({ x, y, w, h, label, bg, stroke, textColor, testId, onClick }) {
    const g = el('g', {
      class: 'svg-btn',
      role: 'button',
      tabindex: '0',
      'data-testid': testId,
      'aria-label': label
    });
    el('rect', { class: 'svg-btn-bg', x, y, width: w, height: h, rx: 7, fill: bg, stroke, 'stroke-width': 2 }, g);
    const t = el('text', { class: 'svg-btn-text', x: x + w / 2, y: y + h / 2 + 3.5, 'text-anchor': 'middle', 'font-size': '10', 'font-weight': '800', fill: textColor }, g);
    t.textContent = label;
    g.addEventListener('click', (e) => { e.stopPropagation(); onClick(); });
    g.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); onClick(); }
    });
    return g;
  }

  function update(state, uiState) {
    if (!state) return;
    const { selectedStaffId, selectedPreview, hoveredRoomId, activeCue, darkTheme } = uiState;
    const labelBg = darkTheme ? '#0F172A' : '#FFFFFF';
    const labelFg = darkTheme ? '#F8FAFC' : '#0F172A';
    const wall = darkTheme ? '#475569' : '#1E293B';
    const btnBg = darkTheme ? '#172554' : '#EFF6FF';
    const btnStroke = darkTheme ? '#60A5FA' : '#1D4ED8';
    const btnFg = darkTheme ? '#93C5FD' : '#1D4ED8';

    if (builtTheme !== darkTheme) {
      builtTheme = darkTheme;
      bgImage.setAttribute('href', darkTheme ? BUILDING_ASSETS.dark : BUILDING_ASSETS.light);
      buildAmbientAnimations();
      lastChromeKey = '';
      lastReviewPickKey = '';
      lastActorsKey = '';
      lastDropKey = '';
      lastCueKey = '';
      lastPetsKey = '';
      lastEventKey = '';
    }

    const anyEvent = Object.values(state.departments).some((d) => Boolean(d.activeEvent));
    const prodFactor = state.treasury?.revenueFactors?.productFactor ?? 1.15;
    updatePetsPen(anyEvent, state.kpis?.productQuality ?? 55, prodFactor, state.month);

    const isKickoff = state.phase === 'kickoff';
    const isReview = state.phase === 'quarterly_review';
    const inPlanningWindow = isKickoff || isReview;

    // ── 0. Whole-Room Clickable Upgrade Pickers during Kickoff / Quarterly Review ──
    const reviewPickKey = inPlanningWindow && !selectedStaffId
      ? `${state.phase}|${OPS_META.map((m) => {
          const d = state.departments[m.id];
          const picked = (state.reviewPickedRooms || []).includes(m.id);
          return `${m.id}:${d.deployments.length}:${picked ? 1 : 0}:${d.deployments[0]?.nodeId || ''}`;
        }).join(',')}`
      : 'off';

    if (reviewPickKey !== lastReviewPickKey) {
      lastReviewPickKey = reviewPickKey;
      reviewPickLayer.textContent = '';

      if (inPlanningWindow && !selectedStaffId) {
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

          rg.addEventListener('click', (e) => {
            e.stopPropagation();
            callbacks.onOpenUpgrades(meta.id);
          });
          rg.addEventListener('keydown', (e) => {
            if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); callbacks.onOpenUpgrades(meta.id); }
          });
        }
      }
    }

    // ── 1. Room Signs, Trait Badges, Live Multiplier Pills & Bottom Upgrade Progress Bars ──
    const hrCount = state.hr?.candidates?.length ?? 3;
    const agentCount = state.staff.filter((u) => u.kind === 'agent').length;

    const activeSurges = Array.isArray(state.activeSurges) ? state.activeSurges : [];
    const chromeKeyParts = [hrCount, agentCount, state.phase, state.quarter, darkTheme ? 1 : 0, activeSurges.join(',')];
    for (const meta of OPS_META) {
      const d = state.departments[meta.id];
      const mult = state.roomMultipliers?.[meta.id] ?? 0;
      const picked = (state.reviewPickedRooms || []).includes(meta.id);
      chromeKeyParts.push(
        meta.id,
        Math.round(state.kpis?.[meta.kpiKey] ?? 0),
        mult.toFixed(2),
        d.capexOwned.length,
        picked ? 1 : 0,
        (d.deployments || []).map((x) => `${x.nodeId}:${x.status}:${(x.currentSpeed || 0).toFixed(1)}:${Math.round((x.progressSec / Math.max(1, x.totalSec)) * 40)}`).join(',')
      );
    }
    const chromeKey = chromeKeyParts.join('|');
    if (chromeKey !== lastChromeKey) {
      lastChromeKey = chromeKey;
      chromeLayer.textContent = '';

      // Support wing interactive zones + crisp corner signs
      const supportDefs = [
        { id: 'hr', x: 20, y: 16, w: 272, h: 208, title: 'HR Office', pill: `Hire (${hrCount})`, pillBg: '#1D4ED8', pillFg: '#FFFFFF' },
        { id: 'conference', x: 300, y: 16, w: 320, h: 208, title: 'Conference Room', pill: isReview ? `Q${Math.max(1, state.quarter - 1)} Review` : isKickoff ? 'Kickoff' : `Next: Q${Math.min(3, state.quarter)}`, pillBg: isReview ? '#B45309' : labelBg, pillFg: isReview ? '#FFFFFF' : labelFg },
        { id: 'ai_lab', x: 628, y: 16, w: 272, h: 208, title: 'AI Lab', pill: `${agentCount} ${agentCount === 1 ? 'Bot' : 'Bots'}`, pillBg: agentCount > 0 ? '#047857' : '#1D4ED8', pillFg: '#FFFFFF' }
      ];
      for (const sr of supportDefs) {
        const rg = el('g', {
          class: 'svg-room-btn',
          role: 'button',
          tabindex: '0',
          'data-testid': `room-${sr.id}`,
          'aria-label': `${sr.title}: ${sr.pill}`
        }, chromeLayer);
        el('rect', { class: 'svg-room-tint', x: sr.x, y: sr.y, width: sr.w, height: sr.h, fill: sr.id === 'conference' && isReview ? '#F59E0B' : '#1D4ED8', opacity: sr.id === 'conference' && isReview ? '0.16' : '0' }, rg);
        rg.addEventListener('click', () => callbacks.onSupportRoomClick(sr.id));
        rg.addEventListener('keydown', (e) => {
          if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); callbacks.onSupportRoomClick(sr.id); }
        });

        el('rect', { x: sr.x + 8, y: sr.y + sr.h - 28, width: 118, height: 22, rx: 6, fill: labelBg, stroke: wall, 'stroke-width': 1.8 }, rg);
        const st = el('text', { x: sr.x + 16, y: sr.y + sr.h - 13, 'font-size': '10.5', 'font-weight': '800', fill: labelFg }, rg);
        st.textContent = sr.title;

        el('rect', { x: sr.x + sr.w - 92, y: sr.y + sr.h - 29, width: 84, height: 24, rx: 7, fill: sr.pillBg, stroke: wall, 'stroke-width': 1.8 }, rg);
        const pt = el('text', { x: sr.x + sr.w - 50, y: sr.y + sr.h - 13, 'text-anchor': 'middle', 'font-size': '9.8', 'font-weight': '800', fill: sr.pillFg }, rg);
        pt.textContent = sr.pill;
      }

      // Operating rooms: clean top band + bottom-of-room Upgrade Building Progress Bar
      for (const meta of OPS_META) {
        const rb = ROOM_BOUNDS[meta.id];
        const dept = state.departments[meta.id];
        const kpiVal = state.kpis?.[meta.kpiKey] ?? 0;
        const kpiState = classifyKpi(kpiVal);
        const kpiTxt = `${Math.round(kpiVal)}%`;

        const titleW = meta.id === 'infra' ? 118 : 106;
        el('rect', { x: rb.x + 8, y: rb.y + 4, width: titleW, height: 22, rx: 6, fill: labelBg, stroke: wall, 'stroke-width': 1.6 }, chromeLayer);
        const rt = el('text', { x: rb.x + 15, y: rb.y + 19, 'font-size': '10.2', 'font-weight': '800', fill: labelFg }, chromeLayer);
        rt.textContent = meta.title;

        // Room Trait Pill
        const kpiX = rb.x + 8 + titleW + 5;
        el('rect', { x: kpiX, y: rb.y + 4, width: 74, height: 22, rx: 11, fill: kpiState.bg, stroke: kpiState.fg, 'stroke-width': 1.5 }, chromeLayer);
        const kt = el('text', { x: kpiX + 37, y: rb.y + 19, 'text-anchor': 'middle', 'font-size': '9.8', 'font-weight': '800', fill: kpiState.fg }, chromeLayer);
        kt.textContent = `${kpiState.glyph} ${meta.kpiLabel} ${kpiTxt}`;

        // Live Combined Room Multiplier Pill (1.0x normally, 1.5x during seasonal Surge)
        const isSurged = activeSurges.includes(meta.id);
        const breakEven = isSurged ? 1.5 : 1.0;
        const roomMult = state.roomMultipliers?.[meta.id] ?? 0;
        const multState = roomMult > breakEven + 0.01
          ? { bg: '#ECFDF5', fg: '#047857', arrow: '▲' }
          : roomMult < breakEven - 0.01
            ? { bg: '#FEF2F2', fg: '#B91C1C', arrow: '▼' }
            : { bg: '#F1F5F9', fg: '#334155', arrow: '•' };
        const multX = kpiX + 79;
        el('rect', { x: multX, y: rb.y + 4, width: 58, height: 22, rx: 11, fill: multState.bg, stroke: multState.fg, 'stroke-width': 1.5 }, chromeLayer);
        const mt = el('text', { x: multX + 29, y: rb.y + 19, 'text-anchor': 'middle', 'font-size': '9.8', 'font-weight': '800', fill: multState.fg }, chromeLayer);
        mt.textContent = `${multState.arrow} ${roomMult.toFixed(1)}×`;

        // Seasonal Surge badge cleanly below room title (zero header crowding)
        if (isSurged) {
          const sg = el('g', { 'data-testid': `surge-badge-${meta.id}` }, chromeLayer);
          el('rect', {
            x: rb.x + 8, y: rb.y + 30, width: 92, height: 20, rx: 10,
            fill: darkTheme ? '#451A03' : '#FFFBEB',
            stroke: darkTheme ? '#F59E0B' : '#B45309',
            'stroke-width': 1.5
          }, sg);
          const sTxt = el('text', {
            x: rb.x + 54, y: rb.y + 43.5, 'text-anchor': 'middle',
            'font-size': '9.2', 'font-weight': '800',
            fill: darkTheme ? '#FCD34D' : '#92400E'
          }, sg);
          sTxt.textContent = '🔥 Surge · 1.5×';
        }

        // Right header action/status badge
        const ownedCount = (dept.capexOwned || []).length;
        const deps = dept.deployments || [];
        const pickedHere = (state.reviewPickedRooms || []).includes(meta.id);

        if (inPlanningWindow) {
          const btnLabel = pickedHere
            ? '✓ Queued'
            : deps.length > 0
              ? '⏳ In Progress'
              : '+ Upgrade';
          chromeLayer.appendChild(makeSvgButton({
            x: rb.x + rb.w - 104,
            y: rb.y + 3,
            w: 96,
            h: 24,
            label: btnLabel,
            bg: pickedHere ? '#ECFDF5' : deps.length > 0 ? '#FFFBEB' : btnBg,
            stroke: pickedHere ? '#047857' : deps.length > 0 ? '#B45309' : btnStroke,
            textColor: pickedHere ? '#047857' : deps.length > 0 ? '#92400E' : btnFg,
            testId: `tech-btn-${meta.id}`,
            onClick: () => callbacks.onOpenUpgrades(meta.id)
          }));
        } else if (ownedCount > 0) {
          el('rect', { x: rb.x + rb.w - 80, y: rb.y + 4, width: 72, height: 22, rx: 11, fill: labelBg, stroke: '#047857', 'stroke-width': 1.4 }, chromeLayer);
          const ot = el('text', { x: rb.x + rb.w - 44, y: rb.y + 19, 'text-anchor': 'middle', 'font-size': '9.5', 'font-weight': '800', fill: '#047857' }, chromeLayer);
          ot.textContent = `✓ ${ownedCount} Live`;
        }

        // Bottom-of-Room "Upgrade Building" Progress Bar
        if (deps.length > 0) {
          const d0 = deps[0];
          const pct = Math.max(0, Math.min(100, Math.round((d0.progressSec / Math.max(1, d0.totalSec)) * 100)));
          const speed = Number(d0.currentSpeed || 0);
          const paused = d0.status === 'paused' || speed <= 0;
          const barX = rb.x + 8;
          const barY = rb.y + rb.h - 24;
          const barW = rb.w - 16;
          const barH = 19;
          const innerW = barW - 4;
          const fillW = Math.max(pct > 0 ? 4 : 0, (innerW * pct) / 100);

          const bgG = el('g', {
            class: inPlanningWindow ? 'svg-btn' : '',
            'data-testid': `upgrade-bar-${meta.id}`
          }, chromeLayer);

          // Outer frame
          el('rect', {
            x: barX, y: barY, width: barW, height: barH, rx: 6,
            fill: paused ? '#FFFBEB' : (darkTheme ? '#0F172A' : '#FFFFFF'),
            stroke: paused ? '#B45309' : '#1D4ED8',
            'stroke-width': 1.8
          }, bgG);
          // Track + Progress Fill
          el('rect', { x: barX + 2, y: barY + 2, width: innerW, height: barH - 4, rx: 4, fill: paused ? '#FEF3C7' : (darkTheme ? '#1E293B' : '#DBEAFE') }, bgG);
          if (fillW > 0) {
            el('rect', { x: barX + 2, y: barY + 2, width: fillW.toFixed(1), height: barH - 4, rx: 4, fill: paused ? '#D97706' : '#2563EB' }, bgG);
          }
          // Left label + Right %/speed
          const textColor = pct > 52 && !paused ? '#FFFFFF' : (paused ? '#92400E' : (darkTheme ? '#F8FAFC' : '#0F172A'));
          const leftTxt = el('text', { x: barX + 8, y: barY + 13, 'font-size': '9.5', 'font-weight': '800', fill: textColor }, bgG);
          leftTxt.textContent = paused ? `⚠ ${d0.shortName} · Needs Human` : `🔧 ${d0.shortName}`;

          const rightColor = pct > 88 && !paused ? '#FFFFFF' : (paused ? '#92400E' : (darkTheme ? '#E2E8F0' : '#1E3A8A'));
          const rightTxt = el('text', { x: barX + barW - 8, y: barY + 13, 'text-anchor': 'end', 'font-size': '9.5', 'font-weight': '800', fill: rightColor }, bgG);
          rightTxt.textContent = paused ? `${pct}% · 0.0×` : `${pct}% · ${speed.toFixed(1)}×`;

          if (inPlanningWindow) {
            bgG.addEventListener('click', (e) => { e.stopPropagation(); callbacks.onOpenUpgrades(meta.id); });
          }
        }
      }
    }

    // ── 2. Clean Selection & Hover Room Highlight (zero DOM thrash on pointerenter!) ──
    const dropKey = `${selectedStaffId || ''}|${selectedPreview?.valid ? 1 : 0}`;
    if (dropKey !== lastDropKey) {
      lastDropKey = dropKey;
      lastDropHoverKey = '';
      dropLayer.textContent = '';
      dropLabelLayer.textContent = '';
      for (const k of Object.keys(dropZoneRefs)) delete dropZoneRefs[k];

      if (selectedStaffId && selectedPreview?.valid) {
        const selectedUnit = state.staff.find((u) => u.id === selectedStaffId);
        for (const meta of OPS_META) {
          const rb = ROOM_BOUNDS[meta.id];
          const prev = selectedPreview.rooms?.[meta.id];
          if (!prev) continue;
          const isCurrent = selectedUnit && selectedUnit.room === meta.id && !selectedUnit.targetRoom;
          const color = prev.multiplier >= 0.70 ? '#047857' : prev.multiplier >= 0.50 ? '#1D4ED8' : '#B45309';
          const bg = prev.multiplier >= 0.70 ? '#ECFDF5' : prev.multiplier >= 0.50 ? '#EFF6FF' : '#FFFBEB';
          const handlePick = (e) => {
            e.stopPropagation();
            if (!isCurrent) callbacks.onRoomClick(meta.id);
            else callbacks.onSelectStaff(selectedStaffId);
          };

          const dg = el('g', {
            class: 'svg-drop-zone',
            'data-testid': `room-${meta.id}`,
            role: 'button',
            tabindex: '0',
            'aria-label': `${meta.title}: ${prev.multiplier.toFixed(2)}x`
          }, dropLayer);
          const rect = el('rect', {
            class: 'svg-drop-fill',
            x: rb.x + 3, y: rb.y + 3, width: rb.w - 6, height: rb.h - 6, rx: 4,
            fill: '#1D4ED8',
            'fill-opacity': isCurrent ? '0.07' : '0.03',
            stroke: isCurrent ? '#047857' : '#94A3B8',
            'stroke-opacity': isCurrent ? '0.7' : '0.45',
            'stroke-width': '2',
            'stroke-dasharray': '6 5'
          }, dg);
          dg.addEventListener('pointerenter', () => callbacks.onHoverRoom(meta.id));
          dg.addEventListener('pointerleave', () => callbacks.onHoverRoom(null));
          dg.addEventListener('click', handlePick);

          dropZoneRefs[meta.id] = { rect, rb, prev, isCurrent, color, bg };
        }
      }
    }

    const dropHoverKey = `${dropKey}|${hoveredRoomId || ''}`;
    if (dropHoverKey !== lastDropHoverKey) {
      lastDropHoverKey = dropHoverKey;
      dropLabelLayer.textContent = '';
      for (const meta of OPS_META) {
        const ref = dropZoneRefs[meta.id];
        if (!ref) continue;
        const isHovered = hoveredRoomId === meta.id;
        const active = isHovered && !ref.isCurrent;
        ref.rect.setAttribute('fill', active ? ref.color : '#1D4ED8');
        ref.rect.setAttribute('fill-opacity', active ? '0.24' : (ref.isCurrent ? '0.07' : '0.03'));
        ref.rect.setAttribute('stroke', active ? ref.color : (ref.isCurrent ? '#047857' : '#94A3B8'));
        ref.rect.setAttribute('stroke-opacity', active ? '1' : (ref.isCurrent ? '0.7' : '0.45'));
        ref.rect.setAttribute('stroke-width', active ? '5' : '2');
        ref.rect.setAttribute('stroke-dasharray', active ? '10 5' : '6 5');

        if (active) {
          const { rb, prev, color } = ref;
          const dept = state.departments[meta.id];
          const hasUpgradeBar = (dept?.deployments || []).length > 0;
          const hasEventBar = Boolean(dept?.activeEvent);
          const pillY = hasEventBar && hasUpgradeBar ? rb.y + rb.h - 76 : (hasEventBar || hasUpgradeBar) ? rb.y + rb.h - 52 : rb.y + rb.h - 36;
          const lg = el('g', { 'pointer-events': 'none' }, dropLabelLayer);
          el('rect', { x: rb.x + rb.w / 2 - 96, y: pillY, width: 192, height: 26, rx: 13, fill: color, stroke: '#FFFFFF', 'stroke-width': 2.5 }, lg);
          const lt = el('text', { x: rb.x + rb.w / 2, y: pillY + 17, 'text-anchor': 'middle', 'font-size': '11', 'font-weight': '800', fill: '#FFFFFF' }, lg);
          lt.textContent = `Click to move here · ${prev.multiplier.toFixed(2)}×`;
        }
      }
    }

    // ── 3. Living Shaded Pixel-Art Characters + Conference Room Gather/Return Choreography ──
    const wantGather = state.phase === 'quarterly_review' || state.phase === 'victory';
    const dtVisual = Math.min(0.1, Math.max(0, uiState.dtVisual || 0));
    const reduceMotion = Boolean(uiState.reduceMotion);

    if (wantGather !== gatherState.lastWantGather) {
      gatherState.lastWantGather = wantGather;
      if (reduceMotion) {
        gatherState.mode = wantGather ? 'gathered' : 'office';
        gatherState.progress = wantGather ? 1 : 0;
      } else {
        gatherState.mode = wantGather ? 'gathering' : 'returning';
        gatherState.progress = wantGather ? gatherState.progress : (1 - gatherState.progress);
        if (gatherState.progress < 0 || gatherState.progress > 1) gatherState.progress = 0;
      }
    }
    if (gatherState.mode === 'gathering') {
      gatherState.progress = Math.min(1, gatherState.progress + dtVisual * 1.0);
      if (gatherState.progress >= 1) gatherState.mode = 'gathered';
    } else if (gatherState.mode === 'returning') {
      gatherState.progress = Math.min(1, gatherState.progress + dtVisual * 1.0);
      if (gatherState.progress >= 1) {
        gatherState.mode = 'office';
        gatherState.progress = 0;
      }
    }

    const mugCount = gatherState.mode === 'gathered' ? Math.min(state.staff.length, 8) : 0;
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

    const stationIdx = {};
    const unitCoords = new Map();
    for (const u of state.staff) {
      if (u.targetRoom && u.originRoom) continue;
      const r = u.room in STATIONS ? u.room : 'dev';
      const idx = stationIdx[r] || 0;
      stationIdx[r] = idx + 1;
      const st = STATIONS[r][idx % STATIONS[r].length];
      unitCoords.set(u.id, { x: st.x, y: st.y, pose: st.pose, room: r });
    }

    const gatherKeyPart = `${gatherState.mode}:${gatherState.progress.toFixed(2)}`;
    const actorsKey = gatherKeyPart + '|' + state.staff.map((u) => {
      const c = unitCoords.get(u.id);
      return `${u.id}:${u.room}:${u.targetRoom || ''}:${(u.transitProgress || 0).toFixed(2)}:${u.id === selectedStaffId ? 1 : 0}:${getUnitSkill(u, u.room).toFixed(2)}:${u.burnout > 50 ? 1 : 0}:${u.lastDriftDelta || 0}:${c?.x || 0}`;
    }).join('|');

    if (actorsKey !== lastActorsKey) {
      lastActorsKey = actorsKey;
      actorsLayer.textContent = '';

      state.staff.forEach((u, uIdx) => {
        let x, y, pose = 'standing_idle', stride = 0;

        if (gatherState.mode !== 'office') {
          const homeRoom = u.room in ROOM_BOUNDS ? u.room : 'dev';
          const homeInfo = unitCoords.get(u.id) || { x: STATIONS[homeRoom][0].x, y: STATIONS[homeRoom][0].y, pose: STATIONS[homeRoom][0].pose };
          const seat = CONF_SEATS[uIdx % CONF_SEATS.length];

          if (gatherState.mode === 'gathered') {
            x = seat.x;
            y = seat.y;
            pose = seat.pose;
          } else {
            const rawT = gatherState.mode === 'gathering' ? gatherState.progress : (1 - gatherState.progress);
            const path = buildTransitPath(homeRoom, 'conference', [homeInfo.x, homeInfo.y], [seat.x, seat.y]);
            [x, y] = pointAlongPolyline(path, rawT);
            pose = 'walk';
            stride = Math.floor(gatherState.progress * 14) % 2;
          }
        } else if (u.targetRoom && u.originRoom) {
          const srcSt = STATIONS[u.originRoom]?.[0] || { x: ROOM_BOUNDS[u.originRoom].door[0], y: ROOM_BOUNDS[u.originRoom].door[1] - 24 };
          const dstSt = STATIONS[u.targetRoom]?.[0] || { x: ROOM_BOUNDS[u.targetRoom].door[0], y: ROOM_BOUNDS[u.targetRoom].door[1] + 24 };
          const path = buildTransitPath(u.originRoom, u.targetRoom, [srcSt.x, srcSt.y], [dstSt.x, dstSt.y]);
          [x, y] = pointAlongPolyline(path, u.transitProgress || 0);
          pose = 'walk';
          stride = Math.floor((u.transitProgress || 0) * 16) % 2;
        } else {
          const info = unitCoords.get(u.id);
          x = info.x;
          y = info.y;
          pose = info.pose;
        }

        const isSel = u.id === selectedStaffId;
        const ag = el('g', {
          class: `svg-actor${isSel ? ' is-selected' : ''}`,
          role: 'button',
          tabindex: '0',
          'data-testid': `actor-${u.id}`,
          'aria-label': `${u.name}, ${u.kind === 'agent' ? 'AI Agent' : 'Human'}, ${getUnitSkill(u, u.room).toFixed(1)}x`
        }, actorsLayer);

        el('rect', { x: x - 24, y: y - 30, width: 48, height: 56, rx: 10, fill: 'transparent' }, ag);
        el('circle', { class: 'svg-actor-ring', cx: x, cy: y - 6, r: 23, fill: 'rgba(29,78,216,0.12)', stroke: isSel ? '#1D4ED8' : '#60A5FA', 'stroke-width': isSel ? 3 : 2, opacity: isSel ? '1' : '0' }, ag);

        if (u.kind === 'agent') drawPixelBot(ag, x, y - 4, u, pose === 'walk');
        else drawPixelHuman(ag, x, y, u, pose, stride);

        const drift = u.kind === 'agent' ? (u.lastDriftDelta || 0) : 0;
        const shortName = u.kind === 'agent' ? u.name.split(' ')[0].slice(0, 8) : u.name.split(' ')[0];
        const sk = getUnitSkill(u, u.targetRoom || u.room);
        const plateTxt = `${shortName} ${sk.toFixed(1)}×${drift > 0 ? '▲' : drift < 0 ? '▼' : ''}`;
        const plateW = Math.max(58, plateTxt.length * 5.6 + 10);
        const plateTop = y + 9;
        const plateStroke = u.kind === 'agent' ? '#1D4ED8' : (drift > 0 ? '#047857' : drift < 0 ? '#B91C1C' : wall);
        el('rect', { x: x - plateW / 2, y: plateTop, width: plateW, height: 15, rx: 7, fill: labelBg, stroke: plateStroke, 'stroke-width': 1.4 }, ag);
        const nt = el('text', { x, y: plateTop + 11, 'text-anchor': 'middle', 'font-size': '9', 'font-weight': '800', fill: u.kind === 'agent' ? '#1D4ED8' : labelFg }, ag);
        nt.textContent = plateTxt;

        ag.addEventListener('click', (e) => { e.stopPropagation(); callbacks.onSelectStaff(u.id); });
        ag.addEventListener('keydown', (e) => {
          if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); callbacks.onSelectStaff(u.id); }
        });
      });
    }

    // ── 4. Active Room Event Red Progress Bars (stacked cleanly above Upgrade Bar if present) ──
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

        el('rect', {
          class: 'svg-event-frame',
          x: barX, y: barY, width: barW, height: barH, rx: 6,
          fill: darkTheme ? '#450A0A' : '#FEF2F2',
          stroke: '#B91C1C',
          'stroke-width': 1.8
        }, eg);
        el('rect', {
          x: fillX, y: barY + 2, width: innerW, height: barH - 4, rx: 4,
          fill: darkTheme ? '#450A0A' : '#FEE2E2'
        }, eg);
        const fillRect = el('rect', {
          x: fillX, y: barY + 2, width: innerW, height: barH - 4, rx: 4,
          fill: '#B91C1C'
        }, eg);

        const bgTextClr = darkTheme ? '#FEE2E2' : '#991B1B';
        const bgTextGroup = el('g', { 'clip-path': `url(#${bgClipId})`, 'pointer-events': 'none' }, eg);
        const bgLeftTxt = el('text', {
          x: barX + 8, y: barY + 13,
          'font-size': '9.5', 'font-weight': '800', fill: bgTextClr
        }, bgTextGroup);
        const bgRightTxt = el('text', {
          x: barX + barW - 8, y: barY + 13,
          'text-anchor': 'end', 'font-size': '9.5', 'font-weight': '800', fill: bgTextClr
        }, bgTextGroup);

        const fillTextGroup = el('g', { 'clip-path': `url(#${fillClipId})`, 'pointer-events': 'none', 'aria-hidden': 'true' }, eg);
        const fillLeftTxt = el('text', {
          x: barX + 8, y: barY + 13,
          'font-size': '9.5', 'font-weight': '800', fill: '#FFFFFF'
        }, fillTextGroup);
        const fillRightTxt = el('text', {
          x: barX + barW - 8, y: barY + 13,
          'text-anchor': 'end', 'font-size': '9.5', 'font-weight': '800', fill: '#FFFFFF'
        }, fillTextGroup);

        eg.addEventListener('click', (e) => {
          e.stopPropagation();
          callbacks.onEventBarClick(meta.id);
        });
        eg.addEventListener('keydown', (e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            e.stopPropagation();
            callbacks.onEventBarClick(meta.id);
          }
        });

        eventBarRefs[meta.id] = {
          fillRect,
          fillClipRect,
          bgClipRect,
          bgLeftTxt,
          bgRightTxt,
          fillLeftTxt,
          fillRightTxt,
          barX,
          barW,
          fillX,
          innerW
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

    // ── 5. Self-Retiring Onboarding Speech Bubble (centered in clear Main Hallway) ──
    const cueKey = activeCue ? `${activeCue.id}:${activeCue.room}:${activeCue.text}` : '';
    if (cueKey !== lastCueKey) {
      lastCueKey = cueKey;
      cueLayer.textContent = '';
      if (activeCue) {
        const cw = 436;
        const cx = 460 - cw / 2;
        const cy = 246;
        el('rect', { x: cx, y: cy, width: cw, height: 28, rx: 14, fill: '#1D4ED8', stroke: '#FFFFFF', 'stroke-width': 2 }, cueLayer);
        const ct = el('text', { x: 460, y: cy + 18, 'text-anchor': 'middle', 'font-size': '11', 'font-weight': '700', fill: '#FFFFFF' }, cueLayer);
        ct.textContent = activeCue.text;
      }
    }
  }

  return {
    update,
    isGatheringActive: () => gatherState.mode === 'gathering' || gatherState.mode === 'returning'
  };
}

function classifyKpi(val) {
  if (val < 40) return { bg: '#FEF2F2', fg: '#B91C1C', glyph: '◆' };
  if (val < 65) return { bg: '#FFFBEB', fg: '#B45309', glyph: '▲' };
  return { bg: '#ECFDF5', fg: '#047857', glyph: '●' };
}
