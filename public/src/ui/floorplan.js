/**
 * Unified Shaded Fauxel Pixel-Art Building (floorplan.js)
 * Layers crisp pixel-art building bitmaps (building_daylight.png / building_dark.png,
 * 230×190 × 4 = 920×760) beneath matched 3-tone shaded SVG sprites (shape-rendering="crispEdges"),
 * subtle ambient animations, true multi-segment doorway hallway pathing,
 * in-room Deployment Wrench pills, pixel-flame Hazard Containment rings,
 * and Selection-IS-Preview floor overlays.
 * ZERO redundant bottom chip bars — ONLY the living in-room characters!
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

// Stations aligned directly to desks, chairs, racks & walls in building_*.png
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
    { x: 108, y: 416, pose: 'seated_desk' },
    { x: 228, y: 416, pose: 'seated_desk' },
    { x: 108, y: 486, pose: 'seated_desk' },
    { x: 228, y: 486, pose: 'seated_desk' },
    { x: 364, y: 422, pose: 'standing_idle' },
    { x: 344, y: 466, pose: 'standing_idle' }
  ],
  sec: [
    { x: 604, y: 416, pose: 'seated_desk' },
    { x: 724, y: 416, pose: 'seated_desk' },
    { x: 604, y: 486, pose: 'seated_desk' },
    { x: 724, y: 486, pose: 'seated_desk' },
    { x: 832, y: 426, pose: 'standing_radar' },
    { x: 840, y: 472, pose: 'standing_idle' }
  ],
  infra: [
    { x: 74,  y: 636, pose: 'standing_server' },
    { x: 236, y: 658, pose: 'seated_desk' },
    { x: 138, y: 636, pose: 'standing_server' },
    { x: 236, y: 712, pose: 'seated_desk' },
    { x: 120, y: 682, pose: 'standing_server' },
    { x: 364, y: 706, pose: 'standing_idle' }
  ],
  cx: [
    { x: 604, y: 648, pose: 'seated_headset' },
    { x: 724, y: 648, pose: 'seated_headset' },
    { x: 604, y: 718, pose: 'seated_headset' },
    { x: 724, y: 718, pose: 'seated_headset' },
    { x: 844, y: 648, pose: 'standing_idle' },
    { x: 836, y: 704, pose: 'standing_idle' }
  ]
};

const OPS_META = [
  { id: 'dev',   title: 'Product / Dev',   kpiKey: 'aiExposure',      kpiLabel: 'Risk',  lowerIsBetter: true },
  { id: 'sec',   title: 'Security',        kpiKey: 'securityPosture', kpiLabel: 'Def',   lowerIsBetter: false },
  { id: 'infra', title: 'Servers & Cloud', kpiKey: 'systemUptime',    kpiLabel: 'Up',    lowerIsBetter: false },
  { id: 'cx',    title: 'Help Desk',       kpiKey: 'customerTrust',   kpiLabel: 'Trust', lowerIsBetter: false }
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

const RING_R = 16;
const RING_CIRC = 2 * Math.PI * RING_R;

export function getUnitSkill(unit, deptId) {
  if (!unit) return 1.0;
  if (unit.kind === 'agent') return Number(unit.skill ?? 1.0);
  if (unit.skills && typeof unit.skills[deptId] === 'number') return unit.skills[deptId];
  return unit.role === deptId ? 1.5 : (unit.role === 'generalist' ? 1.0 : 0.8);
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

/**
 * Shared 1-to-1 deterministic appearance palette used by:
 *   1. HR Hiring Desk candidate avatar SVG
 *   2. In-Room office pixel sprite (walking / seated / standing)
 *   3. In-Room Profile Summary Card avatar SVG
 */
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

/**
 * Render a standalone crisp pixel-art SVG avatar matching the exact office sprite.
 * Works identically for HR candidates, human employees, and AI Agent bots!
 */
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

/**
 * 3-tone shaded pixel-art AI Agent bot (matches proto_dev_after.png FetchBot!).
 */
function drawPixelBot(parent, x, y, unit, isWalking = false) {
  const accent = unit.color || '#0EA5E9';
  const wrap = el('g', { transform: `translate(${Math.round(x)},${Math.round(y)})` }, parent);
  const g = el('g', { class: isWalking ? 'anim-walk' : 'anim-bot-hover', 'shape-rendering': 'crispEdges' }, wrap);

  // Hover ground shadow
  el('ellipse', { cx: 0, cy: 13, rx: 11, ry: 3, fill: 'rgba(15,23,42,0.28)' }, g);
  // Antenna + glowing amber tip
  el('rect', { x: -1, y: -26, width: 2, height: 6, fill: '#1E293B' }, g);
  el('rect', { x: -3, y: -29, width: 6, height: 4, fill: '#FBBF24', stroke: '#1E293B', 'stroke-width': 1 }, g);
  el('rect', { x: -2, y: -28, width: 2, height: 2, fill: '#FEF08A' }, g);
  // Side wheel pods
  el('rect', { x: -14, y: 1, width: 3, height: 9, fill: '#475569', stroke: '#1E293B', 'stroke-width': 1 }, g);
  el('rect', { x: 11, y: 1, width: 3, height: 9, fill: '#475569', stroke: '#1E293B', 'stroke-width': 1 }, g);
  // Glossy white-and-sky chassis (3-tone shading)
  el('rect', { x: -12, y: -20, width: 24, height: 20, fill: '#F8FAFC', stroke: '#1E293B', 'stroke-width': 2 }, g);
  el('rect', { x: -10, y: -18, width: 20, height: 3, fill: '#FFFFFF' }, g);
  el('rect', { x: -10, y: -4, width: 20, height: 2, fill: '#BAE6FD' }, g);
  el('rect', { x: 8, y: -16, width: 2, height: 14, fill: '#CBD5E1' }, g);
  // Dark visor + blinking cyan pixel eyes
  el('rect', { x: -9, y: -15, width: 18, height: 9, fill: '#0F172A' }, g);
  el('rect', { x: -7, y: -13, width: 5, height: 5, fill: '#38BDF8', class: 'anim-led-a' }, g);
  el('rect', { x: 2, y: -13, width: 5, height: 5, fill: '#38BDF8', class: 'anim-led-b' }, g);
  el('rect', { x: -6, y: -12, width: 2, height: 2, fill: '#E0F2FE' }, g);
  el('rect', { x: 3, y: -12, width: 2, height: 2, fill: '#E0F2FE' }, g);
  // Colored tier collar + LEDs
  el('rect', { x: -10, y: 0, width: 20, height: 9, fill: accent, stroke: '#1E293B', 'stroke-width': 2 }, g);
  el('rect', { x: -8, y: 2, width: 16, height: 2, fill: 'rgba(255,255,255,0.35)' }, g);
  el('rect', { x: -5, y: 4, width: 3, height: 3, fill: '#34D399' }, g);
  el('rect', { x: 2, y: 4, width: 3, height: 3, fill: '#FBBF24' }, g);
}

/**
 * 3-tone shaded pixel-art Human sprite (matches proto_dev_after.png Nadia!).
 */
function drawPixelHuman(parent, x, y, unit, pose = 'standing_idle', stride = 0) {
  const { skin, hair, shirt } = getHumanAppearance(unit);
  const isSeated = pose === 'seated_desk' || pose === 'seated_headset';

  const wrap = el('g', { transform: `translate(${Math.round(x)},${Math.round(y)})` }, parent);
  const animCls = isSeated ? 'anim-type' : (pose === 'walk' ? 'anim-walk' : (pose === 'standing_server' || pose === 'standing_radar' ? 'anim-work' : ''));
  const g = el('g', { class: animCls, 'shape-rendering': 'crispEdges' }, wrap);

  if (isSeated) {
    // Tiny hands typing on keyboard in front
    el('rect', { x: -10, y: -14, width: 4, height: 4, fill: skin }, g);
    el('rect', { x: 6, y: -14, width: 4, height: 4, fill: skin }, g);
    // Shaded hoodie shoulders tucked into chair
    el('rect', { x: -13, y: -9, width: 26, height: 15, fill: shirt.mid, stroke: '#1E293B', 'stroke-width': 2 }, g);
    el('rect', { x: -11, y: -7, width: 22, height: 3, fill: shirt.hi }, g);
    el('rect', { x: -11, y: -4, width: 3, height: 8, fill: shirt.dk }, g);
    el('rect', { x: 8, y: -4, width: 3, height: 8, fill: shirt.dk }, g);
    // Hoodie hood drape
    el('rect', { x: -6, y: -9, width: 12, height: 6, fill: shirt.dk }, g);
    el('rect', { x: -4, y: -7, width: 8, height: 3, fill: shirt.mid }, g);
    // Head + multi-tone rounded hair (back view facing monitor)
    el('rect', { x: -11, y: -26, width: 22, height: 18, fill: hair.mid, stroke: '#1E293B', 'stroke-width': 2 }, g);
    el('rect', { x: -8, y: -24, width: 10, height: 4, fill: hair.hi }, g);
    el('rect', { x: -9, y: -13, width: 18, height: 3, fill: hair.dk }, g);
    el('rect', { x: -13, y: -17, width: 3, height: 4, fill: skin }, g);
    el('rect', { x: 10, y: -17, width: 3, height: 4, fill: skin }, g);
  } else {
    // Ground shadow
    el('ellipse', { cx: 0, cy: 13, rx: 10, ry: 3, fill: 'rgba(15,23,42,0.26)' }, g);
    // 2-frame crisp pixel walking legs!
    const lOff = pose === 'walk' ? (stride ? -2 : 2) : 0;
    const rOff = pose === 'walk' ? (stride ? 2 : -2) : 0;
    el('rect', { x: -7, y: 5 + lOff, width: 5, height: 9, fill: '#1E293B' }, g);
    el('rect', { x: 2, y: 5 + rOff, width: 5, height: 9, fill: '#1E293B' }, g);
    // Torso (3-tone shaded hoodie/shirt)
    el('rect', { x: -11, y: -8, width: 22, height: 14, fill: shirt.mid, stroke: '#1E293B', 'stroke-width': 2 }, g);
    el('rect', { x: -9, y: -6, width: 18, height: 3, fill: shirt.hi }, g);
    el('rect', { x: -9, y: -3, width: 3, height: 7, fill: shirt.dk }, g);
    // Arms
    el('rect', { x: -14, y: -6, width: 4, height: 10, fill: skin, stroke: '#1E293B', 'stroke-width': 1.5 }, g);
    el('rect', { x: 10, y: -6, width: 4, height: 10, fill: skin, stroke: '#1E293B', 'stroke-width': 1.5 }, g);
    // Tilting pixel wrench when standing at Server Rack!
    if (pose === 'standing_server') {
      el('rect', { x: 13, y: -15, width: 4, height: 12, fill: '#94A3B8', stroke: '#1E293B', 'stroke-width': 1.2, class: 'anim-wrench' }, g);
      el('rect', { x: 12, y: -18, width: 6, height: 4, fill: '#CBD5E1', stroke: '#1E293B', 'stroke-width': 1 }, g);
    }
    // Head + expressive face + shaded hair
    el('rect', { x: -10, y: -25, width: 20, height: 17, fill: skin, stroke: '#1E293B', 'stroke-width': 2 }, g);
    el('rect', { x: -11, y: -28, width: 22, height: 8, fill: hair.mid, stroke: '#1E293B', 'stroke-width': 1.8 }, g);
    el('rect', { x: -8, y: -26, width: 9, height: 3, fill: hair.hi }, g);
    el('rect', { x: -5, y: -17, width: 3, height: 4, fill: '#1E293B' }, g);
    el('rect', { x: 2, y: -17, width: 3, height: 4, fill: '#1E293B' }, g);
    el('rect', { x: -4, y: -17, width: 1, height: 1, fill: '#FFFFFF' }, g);
    el('rect', { x: 3, y: -17, width: 1, height: 1, fill: '#FFFFFF' }, g);
    el('rect', { x: -3, y: -11, width: 6, height: 2, fill: '#9A3412' }, g);
  }

  // Headset for Help Desk
  if (pose === 'seated_headset') {
    el('rect', { x: -13, y: -20, width: 3, height: 6, fill: '#0F172A' }, g);
    el('rect', { x: 10, y: -20, width: 3, height: 6, fill: '#0F172A' }, g);
  }

  // Burnout alert badge ONLY > 50%
  if ((unit.burnout || 0) > 50) {
    el('rect', { x: 7, y: -30, width: 10, height: 10, fill: '#F59E0B', stroke: '#1E293B', 'stroke-width': 1.5 }, g);
    const ex = el('text', { x: 12, y: -22, 'text-anchor': 'middle', 'font-size': '8', 'font-weight': '900', fill: '#1E293B' }, g);
    ex.textContent = '!';
  }
}

export function createOfficeFloorplan({ svgEl, data, callbacks }) {
  // Base pixel-art building PNG layer (swaps Daylight <-> Dark Slate cleanly!)
  const bgImage = el('image', {
    class: 'building-bitmap',
    x: 0, y: 0, width: 920, height: 760,
    href: BUILDING_ASSETS.light,
    preserveAspectRatio: 'none'
  }, svgEl);

  const ambientLayer = el('g', { id: 'layer-ambient' }, svgEl);
  const petsLayer = el('g', { id: 'layer-pets' }, svgEl);
  const dropLayer = el('g', { id: 'layer-drop' }, svgEl);
  const actorsLayer = el('g', { id: 'layer-actors' }, svgEl);
  const chromeLayer = el('g', { id: 'layer-chrome' }, svgEl);
  const dropLabelLayer = el('g', { id: 'layer-drop-labels' }, svgEl);
  const hazardLayer = el('g', { id: 'layer-hazards' }, svgEl);
  const cueLayer = el('g', { id: 'layer-cue' }, svgEl);

  let builtTheme = null;
  let lastActorsKey = '';
  let lastChromeKey = '';
  let lastDropKey = '';
  let lastDropHoverKey = '';
  const dropZoneRefs = {};
  let lastCueKey = '';
  let lastPetsKey = '';
  let lastHazKey = '';
  let lastMugsKey = '';
  const hazardRingRefs = {};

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
    mode: 'office',     // 'office' | 'gathering' | 'gathered' | 'returning'
    progress: 0,        // 0..1
    lastWantGather: false
  };

  function buildAmbientAnimations() {
    ambientLayer.textContent = '';

    // 1. Rising 1px coffee steam puff at Dev espresso bar (Conference Room stays empty during normal play!)
    const s = el('rect', { x: 382, y: 372, width: 3, height: 5, fill: '#FFFFFF', opacity: 0.7, class: 'anim-steam' }, ambientLayer);
    s.setAttribute('shape-rendering', 'crispEdges');

    // 2. Twinkling Server Rack LED columns aligned to shifted racks (9, 23, 37) * 4
    for (const rx of [48, 104, 160]) {
      el('rect', { x: rx, y: 592, width: 4, height: 4, fill: '#34D399', class: 'anim-led-a' }, ambientLayer);
      el('rect', { x: rx + 12, y: 604, width: 4, height: 4, fill: '#FBBF24', class: 'anim-led-b' }, ambientLayer);
      el('rect', { x: rx, y: 616, width: 4, height: 4, fill: '#38BDF8', class: 'anim-led-a' }, ambientLayer);
    }

    // 3. Subtle sweeping radar scan bar in Security wall monitor
    el('rect', { x: 564, y: 328, width: 4, height: 22, fill: '#34D399', opacity: 0.65, class: 'anim-radar-sweep' }, ambientLayer);

    // 4. Blinking cyan eyes in AI Lab charging pods
    for (const py of [104, 160]) {
      el('rect', { x: 656, y: py, width: 4, height: 4, fill: '#A5F3FC', class: 'anim-led-a' }, ambientLayer);
      el('rect', { x: 668, y: py, width: 4, height: 4, fill: '#A5F3FC', class: 'anim-led-b' }, ambientLayer);
    }

    // Re-attach dynamic Conference Room coffee mugs layer
    ambientLayer.appendChild(confMugsLayer);
    lastMugsKey = '';
  }

  function updatePetsPen(frozen, revMultiplier, month) {
    const petCount = month >= 8 || revMultiplier >= 1.5 ? 4 : month >= 4 || revMultiplier >= 1.25 ? 3 : month >= 2 || revMultiplier >= 1.08 ? 2 : 1;
    const key = `${frozen}|${petCount}|${revMultiplier.toFixed(2)}`;
    if (key === lastPetsKey) return;
    lastPetsKey = key;
    petsLayer.textContent = '';

    const g = el('g', { 'shape-rendering': 'crispEdges' }, petsLayer);
    if (frozen) {
      el('rect', { x: 708, y: 84, width: 172, height: 96, fill: 'rgba(254,226,226,0.72)', stroke: '#B91C1C', 'stroke-width': 3 }, g);
    }

    // 1. Pixel Pup (warm amber multi-tone, inside AI Lab pen at x=734, y=144)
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

    // 2. Astro Kitten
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

    // 3. Robo Hamster
    if (petCount >= 3) {
      const p3Wrap = el('g', { transform: 'translate(822,146)' }, g);
      const p3 = el('g', { class: frozen ? '' : 'anim-pet-a' }, p3Wrap);
      el('ellipse', { cx: 0, cy: 9, rx: 10, ry: 3, fill: 'rgba(15,23,42,0.18)' }, p3);
      el('rect', { x: -10, y: -11, width: 20, height: 16, fill: '#6EE7B7', stroke: '#1E293B', 'stroke-width': 1.8 }, p3);
      el('rect', { x: -7, y: -7, width: 14, height: 7, fill: '#064E3B' }, p3);
      el('rect', { x: -5, y: -5, width: 3, height: 3, fill: '#34D399' }, p3);
      el('rect', { x: 2, y: -5, width: 3, height: 3, fill: '#34D399' }, p3);
    }

    // 4. Cyber Corgi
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
    t.textContent = frozen ? 'Safe Mode · Incident' : `${petCount} AI ${petCount === 1 ? 'Pet' : 'Pets'} · ${revMultiplier.toFixed(2)}× Rev`;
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
    const t = el('text', { class: 'svg-btn-text', x: x + w / 2, y: y + h / 2 + 4, 'text-anchor': 'middle', 'font-size': '10.5', 'font-weight': '800', fill: textColor }, g);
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
      lastActorsKey = '';
      lastDropKey = '';
      lastCueKey = '';
      lastPetsKey = '';
      lastHazKey = '';
    }

    const anyHazard = Object.values(state.departments).some((d) => Boolean(d.activeHazard));
    updatePetsPen(anyHazard, state.modifiers?.devRevenueMultiplier || 1, state.month);

    // ── 1. Room Signs, KPI Badges, Support Room Click Zones & Tech Tree Buttons ──
    const hrCount = state.hr?.candidates?.length ?? 3;
    const agentCount = state.staff.filter((u) => u.kind === 'agent').length;
    const isReview = state.phase === 'quarterly_review';

    const chromeKeyParts = [hrCount, agentCount, isReview ? 1 : 0, state.quarter, darkTheme ? 1 : 0];
    for (const meta of OPS_META) {
      const d = state.departments[meta.id];
      chromeKeyParts.push(
        meta.id,
        Math.round(state.kpis[meta.kpiKey]),
        d.capexOwned.length,
        d.maxConcurrentDeploys,
        d.elasticOpexActive ? 1 : 0,
        d.idleWarning ? 1 : 0,
        (d.deployments || []).map((x) => `${x.nodeId}:${x.status}:${Math.round((x.progressSec / Math.max(1, x.totalSec)) * 20)}`).join(',')
      );
    }
    const chromeKey = chromeKeyParts.join('|');
    if (chromeKey !== lastChromeKey) {
      lastChromeKey = chromeKey;
      chromeLayer.textContent = '';

      // Support wing interactive zones + crisp corner signs
      const supportDefs = [
        { id: 'hr', x: 20, y: 16, w: 272, h: 208, title: 'HR Office', pill: `Hire (${hrCount})`, pillBg: '#1D4ED8', pillFg: '#FFFFFF' },
        { id: 'conference', x: 300, y: 16, w: 320, h: 208, title: 'Conference Room', pill: isReview ? `Q${state.quarter} Vote!` : `Q${state.quarter} Ready`, pillBg: isReview ? '#B45309' : labelBg, pillFg: isReview ? '#FFFFFF' : labelFg },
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

        el('rect', { x: sr.x + sr.w - 86, y: sr.y + sr.h - 29, width: 78, height: 24, rx: 7, fill: sr.pillBg, stroke: wall, 'stroke-width': 1.8 }, rg);
        const pt = el('text', { x: sr.x + sr.w - 47, y: sr.y + sr.h - 13, 'text-anchor': 'middle', 'font-size': '10', 'font-weight': '800', fill: sr.pillFg }, rg);
        pt.textContent = sr.pill;
      }

      // Operating rooms: clean top band (rb.y+4..rb.y+28) clears EVERY piece of wall art & server rack!
      for (const meta of OPS_META) {
        const rb = ROOM_BOUNDS[meta.id];
        const dept = state.departments[meta.id];
        const kpiVal = state.kpis[meta.kpiKey];
        const kpiState = classifyKpi(kpiVal, meta.lowerIsBetter);
        const kpiTxt = meta.id === 'infra' ? `${kpiVal.toFixed(kpiVal >= 99 ? 1 : 0)}%` : `${Math.round(kpiVal)}%`;

        const titleW = meta.id === 'infra' ? 124 : 112;
        el('rect', { x: rb.x + 8, y: rb.y + 4, width: titleW, height: 22, rx: 6, fill: labelBg, stroke: wall, 'stroke-width': 1.6 }, chromeLayer);
        const rt = el('text', { x: rb.x + 16, y: rb.y + 19, 'font-size': '10.5', 'font-weight': '800', fill: labelFg }, chromeLayer);
        rt.textContent = meta.title;

        const kpiX = rb.x + 8 + titleW + 6;
        el('rect', { x: kpiX, y: rb.y + 4, width: 76, height: 22, rx: 11, fill: kpiState.bg, stroke: kpiState.fg, 'stroke-width': 1.5 }, chromeLayer);
        const kt = el('text', { x: kpiX + 38, y: rb.y + 19, 'text-anchor': 'middle', 'font-size': '10', 'font-weight': '800', fill: kpiState.fg }, chromeLayer);
        kt.textContent = `${kpiState.glyph} ${meta.kpiLabel} ${kpiTxt}`;

        const ownedCount = (dept.capexOwned || []).length;
        const deps = dept.deployments || [];
        const anyPaused = deps.some((d) => d.status === 'paused' && d.pausedReason === 'needs_human');
        const techLabel = anyPaused
          ? `⚠ Tech ${ownedCount}/5`
          : deps.length > 0
            ? `🔧 Live ${ownedCount}/5`
            : `🔧 Tech ${ownedCount}/5`;
        chromeLayer.appendChild(makeSvgButton({
          x: rb.x + rb.w - 118,
          y: rb.y + 3,
          w: 110,
          h: 24,
          label: techLabel,
          bg: anyPaused ? '#FFFBEB' : btnBg,
          stroke: anyPaused ? '#B45309' : btnStroke,
          textColor: anyPaused ? '#92400E' : btnFg,
          testId: `tech-btn-${meta.id}`,
          onClick: () => callbacks.onOpenTechTree(meta.id)
        }));

        // Active Deployment Wrench Pill
        if (deps.length > 0) {
          const d0 = deps[0];
          const pct = Math.max(0, Math.min(100, Math.round((d0.progressSec / Math.max(1, d0.totalSec)) * 100)));
          const paused = d0.status === 'paused' || d0.pausedReason === 'needs_human';
          const dg = el('g', { class: 'svg-btn', role: 'button', tabindex: '0' }, chromeLayer);
          el('rect', { x: rb.x + 8, y: rb.y + 31, width: 178, height: 22, rx: 6, fill: paused ? '#FFFBEB' : '#EFF6FF', stroke: paused ? '#B45309' : '#1D4ED8', 'stroke-width': 1.6 }, dg);
          el('rect', { x: rb.x + 12, y: rb.y + 46, width: 170, height: 4, rx: 2, fill: '#E2E8F0' }, dg);
          el('rect', { x: rb.x + 12, y: rb.y + 46, width: (1.7 * pct).toFixed(1), height: 4, rx: 2, fill: paused ? '#B45309' : '#1D4ED8' }, dg);
          const dt = el('text', { x: rb.x + 15, y: rb.y + 43, 'font-size': '9.5', 'font-weight': '800', fill: paused ? '#92400E' : '#1D4ED8' }, dg);
          dt.textContent = paused ? `⚠ ${d0.shortName}: Needs Human` : `🔧 ${d0.shortName} · ${pct}%`;
          dg.addEventListener('click', (e) => { e.stopPropagation(); callbacks.onOpenTechTree(meta.id); });
        }

        if (dept.elasticOpexActive && dept.idleWarning) {
          chromeLayer.appendChild(makeSvgButton({
            x: rb.x + rb.w - 150,
            y: rb.y + 31,
            w: 142,
            h: 22,
            label: '▲ Cloud idle — Pause',
            bg: '#FFFBEB',
            stroke: '#B45309',
            textColor: '#92400E',
            testId: `idle-nudge-${meta.id}`,
            onClick: () => callbacks.onToggleOpex(meta.id)
          }));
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
          const color = prev.multiplier >= 1.25 ? '#047857' : prev.multiplier < 0.95 ? '#B45309' : '#1D4ED8';
          const bg = prev.multiplier >= 1.25 ? '#ECFDF5' : prev.multiplier < 0.95 ? '#FFFBEB' : '#EFF6FF';
          const handlePick = (e) => {
            e.stopPropagation();
            if (prev.transitSec > 0) callbacks.onRoomClick(meta.id);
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
          const lg = el('g', { 'pointer-events': 'none' }, dropLabelLayer);
          el('rect', { x: rb.x + rb.w / 2 - 96, y: rb.y + rb.h - 32, width: 192, height: 26, rx: 13, fill: color, stroke: '#FFFFFF', 'stroke-width': 2.5 }, lg);
          const lt = el('text', { x: rb.x + rb.w / 2, y: rb.y + rb.h - 15, 'text-anchor': 'middle', 'font-size': '11', 'font-weight': '800', fill: '#FFFFFF' }, lg);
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
        // Preserve smooth reversal if toggled mid-walk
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

    // Steaming coffee mugs appear on the Conference Room table once team is gathered!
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

        // Generous >= 48×54px clickable hit box
        el('rect', { x: x - 24, y: y - 30, width: 48, height: 56, rx: 10, fill: 'transparent' }, ag);
        el('circle', { class: 'svg-actor-ring', cx: x, cy: y - 6, r: 23, fill: 'rgba(29,78,216,0.12)', stroke: isSel ? '#1D4ED8' : '#60A5FA', 'stroke-width': isSel ? 3 : 2, opacity: isSel ? '1' : '0' }, ag);

        if (u.kind === 'agent') drawPixelBot(ag, x, y - 4, u, pose === 'walk');
        else drawPixelHuman(ag, x, y, u, pose, stride);

        // Crisp Retina floating nameplate beneath character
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

    // ── 4. Active Room Hazards (Pixel Flame + Radial SVG Countdown Card) ──
    const activeHazKey = OPS_META.map((m) => `${m.id}:${state.departments[m.id].activeHazard?.id || ''}`).join('|');
    if (activeHazKey !== lastHazKey) {
      lastHazKey = activeHazKey;
      hazardLayer.textContent = '';
      for (const k of Object.keys(hazardRingRefs)) delete hazardRingRefs[k];

      for (const meta of OPS_META) {
        const h = state.departments[meta.id].activeHazard;
        if (!h) continue;
        const rb = ROOM_BOUNDS[meta.id];
        const hx = rb.x + rb.w - 208;
        const hy = rb.y + rb.h - 62;

        const hg = el('g', { class: 'svg-hazard-btn', role: 'button', tabindex: '0', 'data-testid': `hazard-${meta.id}` }, hazardLayer);
        // Animated pixel flame beacon beside card!
        const fl = el('g', { class: 'anim-flame', 'shape-rendering': 'crispEdges', transform: `translate(${hx - 18},${hy + 12})` }, hg);
        el('rect', { x: 2, y: 8, width: 12, height: 14, fill: '#DC2626' }, fl);
        el('rect', { x: 4, y: 4, width: 8, height: 10, fill: '#F97316' }, fl);
        el('rect', { x: 6, y: 12, width: 4, height: 8, fill: '#FDE047' }, fl);

        el('rect', { class: 'svg-hazard-bg', x: hx, y: hy, width: 200, height: 54, rx: 10, fill: '#FFFFFF', stroke: '#B91C1C', 'stroke-width': 2.5 }, hg);
        el('circle', { cx: hx + 26, cy: hy + 27, r: RING_R, fill: 'none', stroke: '#FEE2E2', 'stroke-width': 5 }, hg);
        const rFill = el('circle', {
          cx: hx + 26, cy: hy + 27, r: RING_R, fill: 'none', stroke: '#B91C1C', 'stroke-width': 5,
          'stroke-linecap': 'round',
          'stroke-dasharray': RING_CIRC.toFixed(2),
          'stroke-dashoffset': '0',
          transform: `rotate(-90 ${hx + 26} ${hy + 27})`
        }, hg);
        const rTxt = el('text', { x: hx + 26, y: hy + 30.5, 'text-anchor': 'middle', 'font-size': '10', 'font-weight': '800', fill: '#B91C1C' }, hg);
        const ht = el('text', { x: hx + 50, y: hy + 18, 'font-size': '9.8', 'font-weight': '800', fill: '#B91C1C' }, hg);
        ht.textContent = h.title.length > 26 ? `${h.title.slice(0, 25)}…` : h.title;
        const hd = el('text', { x: hx + 50, y: hy + 31, 'font-size': '9', 'font-weight': '700', fill: '#334155' }, hg);
        hd.textContent = h.perSecDrain?.cash ? `-${formatMoney(h.perSecDrain.cash)}/s · Tap backup` : 'Tap for backup →';
        el('rect', { x: hx + 50, y: hy + 38, width: 138, height: 6, rx: 3, fill: '#E2E8F0' }, hg);
        const bFill = el('rect', { x: hx + 50, y: hy + 38, width: 0, height: 6, rx: 3, fill: '#047857' }, hg);

        hg.addEventListener('click', (e) => { e.stopPropagation(); callbacks.onHazardClick(meta.id); });
        hazardRingRefs[meta.id] = { rFill, rTxt, bFill };
      }
    }
    for (const meta of OPS_META) {
      const h = state.departments[meta.id].activeHazard;
      const hr = hazardRingRefs[meta.id];
      if (!h || !hr) continue;
      const frac = Math.max(0, Math.min(1, h.remainingSec / Math.max(1, h.durationSec)));
      hr.rFill.setAttribute('stroke-dashoffset', (RING_CIRC * (1 - frac)).toFixed(2));
      hr.rTxt.textContent = `${Math.ceil(Math.max(0, h.remainingSec))}s`;
      const wf = Math.max(0, Math.min(1, h.workDone / Math.max(1, h.workRequired)));
      hr.bFill.setAttribute('width', (138 * wf).toFixed(1));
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

function classifyKpi(val, lowerIsBetter) {
  if (lowerIsBetter) {
    if (val >= 60) return { bg: '#FEF2F2', fg: '#B91C1C', glyph: '◆' };
    if (val >= 35) return { bg: '#FFFBEB', fg: '#B45309', glyph: '▲' };
    return { bg: '#ECFDF5', fg: '#047857', glyph: '●' };
  }
  if (val < 40) return { bg: '#FEF2F2', fg: '#B91C1C', glyph: '◆' };
  if (val < 70) return { bg: '#FFFBEB', fg: '#B45309', glyph: '▲' };
  return { bg: '#ECFDF5', fg: '#047857', glyph: '●' };
}
