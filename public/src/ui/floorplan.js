/**
 * Unified Close-to-Top-Down 7-Room Fauxel-Art Architectural Building (floorplan.js)
 * ONE continuous connected building SVG (viewBox="0 0 920 760"):
 *   - Shared walls, glass Conference Room south wall, real open doorways onto Main Hallway.
 *   - Horizontal Main Hallway (y=226..286) + Vertical Spine (x=430..490).
 *   - Rich flat-color fauxel furniture (ZERO gradients, crisp #1E293B outlines).
 *   - ZERO redundant bottom chip bars — ONLY the living in-room characters (>= 48x48 hit target).
 *   - Station-interacting poses + true multi-segment doorway polyline pathing!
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

// Kept exported for HR Candidate Clipboard portraits in overlays.js
export const PORTRAIT_ASSETS = {
  portrait_1: './assets/portrait_1.jpg',
  portrait_2: './assets/portrait_2.svg',
  portrait_3: './assets/portrait_3.svg',
  portrait_4: './assets/portrait_4.svg',
  portrait_5: './assets/portrait_5.jpg',
  portrait_6: './assets/portrait_6.jpg'
};

// ── Building Coordinate Blueprint (920 × 760) ──
const ROOM_BOUNDS = {
  hr:         { x: 20,  y: 16,  w: 274, h: 210, door: [162, 226], hall: [162, 256], wing: 'support' },
  conference: { x: 300, y: 16,  w: 320, h: 210, door: [460, 226], hall: [460, 256], wing: 'support' },
  ai_lab:     { x: 626, y: 16,  w: 274, h: 210, door: [758, 226], hall: [758, 256], wing: 'support' },
  dev:        { x: 20,  y: 286, w: 410, h: 226, door: [430, 404], hall: [460, 404], wing: 'ops' },
  sec:        { x: 490, y: 286, w: 410, h: 226, door: [490, 404], hall: [460, 404], wing: 'ops' },
  infra:      { x: 20,  y: 518, w: 410, h: 226, door: [430, 634], hall: [460, 634], wing: 'ops' },
  cx:         { x: 490, y: 518, w: 410, h: 226, door: [490, 634], hall: [460, 634], wing: 'ops' }
};

// Exact interactive stations inside every room
const STATIONS = {
  hr: [
    { x: 162, y: 170, pose: 'standing_idle' },
    { x: 120, y: 176, pose: 'standing_idle' }
  ],
  ai_lab: [
    { x: 758, y: 178, pose: 'standing_idle' },
    { x: 700, y: 176, pose: 'standing_idle' }
  ],
  conference: [
    { x: 460, y: 178, pose: 'standing_idle' }
  ],
  dev: [
    { x: 108, y: 392, pose: 'seated_desk' },
    { x: 230, y: 392, pose: 'seated_desk' },
    { x: 152, y: 344, pose: 'standing_board' },
    { x: 108, y: 468, pose: 'seated_desk' },
    { x: 230, y: 468, pose: 'seated_desk' },
    { x: 356, y: 464, pose: 'standing_idle' }
  ],
  sec: [
    { x: 616, y: 392, pose: 'seated_desk' },
    { x: 738, y: 392, pose: 'seated_desk' },
    { x: 642, y: 344, pose: 'standing_radar' },
    { x: 616, y: 468, pose: 'seated_desk' },
    { x: 738, y: 468, pose: 'seated_desk' },
    { x: 834, y: 388, pose: 'standing_board' }
  ],
  infra: [
    { x: 84,  y: 598, pose: 'standing_server' },
    { x: 256, y: 626, pose: 'seated_desk' },
    { x: 152, y: 598, pose: 'standing_server' },
    { x: 256, y: 700, pose: 'seated_desk' },
    { x: 148, y: 682, pose: 'standing_server' },
    { x: 356, y: 696, pose: 'standing_board' }
  ],
  cx: [
    { x: 616, y: 624, pose: 'seated_headset' },
    { x: 738, y: 624, pose: 'seated_headset' },
    { x: 618, y: 576, pose: 'standing_board' },
    { x: 616, y: 700, pose: 'seated_headset' },
    { x: 738, y: 700, pose: 'seated_headset' },
    { x: 836, y: 686, pose: 'standing_idle' }
  ]
};

const OPS_META = [
  { id: 'dev',   title: 'Product / Dev',   kpiKey: 'aiExposure',      kpiLabel: 'Risk',  lowerIsBetter: true },
  { id: 'sec',   title: 'Security',        kpiKey: 'securityPosture', kpiLabel: 'Def',   lowerIsBetter: false },
  { id: 'infra', title: 'Servers & Cloud', kpiKey: 'systemUptime',    kpiLabel: 'Up',    lowerIsBetter: false },
  { id: 'cx',    title: 'Help Desk',       kpiKey: 'customerTrust',   kpiLabel: 'Trust', lowerIsBetter: false }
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

const LIGHT_PAL = {
  wall: '#1E293B',
  wallFill: '#334155',
  hall: '#EFE7D2',
  hallLine: '#DDD2B6',
  hrFloor: '#F3E7CA',
  confFloor: '#E1CEA8',
  labFloor: '#DCEAF4',
  devFloor: '#EBD3AA',
  secFloor: '#CBD5E1',
  infraFloor: '#D6DCE5',
  cxFloor: '#E8D8B9',
  plankLine: '#D3B88D',
  tileLine: '#B6C2D2',
  labelBg: '#FFFFFF',
  labelText: '#0F172A',
  labelSub: '#475569',
  btnBg: '#EFF6FF',
  btnStroke: '#1D4ED8',
  btnText: '#1D4ED8'
};

const DARK_PAL = {
  wall: '#0F172A',
  wallFill: '#475569',
  hall: '#243044',
  hallLine: '#334155',
  hrFloor: '#3A352C',
  confFloor: '#332C24',
  labFloor: '#1C2E40',
  devFloor: '#383026',
  secFloor: '#1E293B',
  infraFloor: '#252F3E',
  cxFloor: '#352E24',
  plankLine: '#2B241C',
  tileLine: '#2E3B4E',
  labelBg: '#0F172A',
  labelText: '#F8FAFC',
  labelSub: '#94A3B8',
  btnBg: '#172554',
  btnStroke: '#60A5FA',
  btnText: '#93C5FD'
};

const RING_R = 16;
const RING_CIRC = 2 * Math.PI * RING_R;

export function getUnitSkill(unit, deptId) {
  if (!unit) return 1.0;
  if (unit.kind === 'agent') return Number(unit.skill ?? 1.0);
  if (unit.skills && typeof unit.skills[deptId] === 'number') return unit.skills[deptId];
  return unit.role === deptId ? 1.5 : (unit.role === 'generalist' ? 1.0 : 0.8);
}

/**
 * Multi-segment orthogonal hallway polyline:
 * fromStation → fromDoor → fromHall → (corner) → toHall → toDoor → toStation
 */
function buildTransitPath(originRoom, targetRoom, startPt, endPt) {
  const src = ROOM_BOUNDS[originRoom] || ROOM_BOUNDS.hr;
  const dst = ROOM_BOUNDS[targetRoom] || ROOM_BOUNDS.dev;
  const pts = [startPt, src.door, src.hall];
  if (src.wing === 'support' && dst.wing === 'ops') {
    if (src.hall[0] !== 460) pts.push([460, 256]);
    pts.push(dst.hall);
  } else if (src.wing === 'ops' && dst.wing === 'support') {
    if (src.hall[1] !== 256) pts.push([460, 256]);
    pts.push(dst.hall);
  } else if (src.wing === 'ops' && dst.wing === 'ops') {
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
    const dx = pts[i + 1][0] - pts[i][0];
    const dy = pts[i + 1][1] - pts[i][1];
    const len = Math.hypot(dx, dy);
    segs.push(len);
    total += len;
  }
  if (total === 0) return pts[0];
  let dist = clamped * total;
  for (let i = 0; i < segs.length; i++) {
    if (dist <= segs[i] || i === segs.length - 1) {
      const k = segs[i] > 0 ? dist / segs[i] : 0;
      return [
        pts[i][0] + (pts[i + 1][0] - pts[i][0]) * k,
        pts[i][1] + (pts[i + 1][1] - pts[i][1]) * k
      ];
    }
    dist -= segs[i];
  }
  return pts[pts.length - 1];
}

function drawPlanks(parent, x, y, w, h, color, step = 18) {
  for (let py = y + step; py < y + h; py += step) {
    el('line', { x1: x, y1: py, x2: x + w, y2: py, stroke: color, 'stroke-width': 1 }, parent);
  }
}

function drawTiles(parent, x, y, w, h, color, step = 28) {
  for (let py = y + step; py < y + h; py += step) {
    el('line', { x1: x, y1: py, x2: x + w, y2: py, stroke: color, 'stroke-width': 1 }, parent);
  }
  for (let px = x + step; px < x + w; px += step) {
    el('line', { x1: px, y1: y, x2: px, y2: y + h, stroke: color, 'stroke-width': 1 }, parent);
  }
}

function drawDesk(parent, cx, cy, monitorColor = '#38BDF8', dark = false, doubleMonitor = true) {
  const g = el('g', {}, parent);
  // Chair tucked behind/below desk
  el('rect', { x: cx - 12, y: cy + 8, width: 24, height: 14, rx: 4, fill: '#334155', stroke: '#1E293B', 'stroke-width': 1.5 }, g);
  // Desk slab
  el('rect', { x: cx - 34, y: cy - 22, width: 68, height: 28, rx: 3, fill: dark ? '#6B553E' : '#D4B082', stroke: '#1E293B', 'stroke-width': 2 }, g);
  // Keyboard
  el('rect', { x: cx - 12, y: cy - 4, width: 24, height: 6, rx: 1, fill: '#475569' }, g);
  if (doubleMonitor) {
    el('rect', { x: cx - 26, y: cy - 19, width: 24, height: 12, rx: 1.5, fill: '#1E293B' }, g);
    el('rect', { x: cx - 24, y: cy - 17, width: 20, height: 8, fill: monitorColor }, g);
    el('rect', { x: cx + 2, y: cy - 19, width: 24, height: 12, rx: 1.5, fill: '#1E293B' }, g);
    el('rect', { x: cx + 4, y: cy - 17, width: 20, height: 8, fill: monitorColor }, g);
  } else {
    el('rect', { x: cx - 14, y: cy - 19, width: 28, height: 12, rx: 1.5, fill: '#1E293B' }, g);
    el('rect', { x: cx - 12, y: cy - 17, width: 24, height: 8, fill: monitorColor }, g);
  }
}

function drawPlant(parent, x, y) {
  const g = el('g', {}, parent);
  el('circle', { cx: x, cy: y, r: 10, fill: '#C2410C', stroke: '#1E293B', 'stroke-width': 1.8 }, g);
  el('rect', { x: x - 9, y: y - 9, width: 9, height: 9, rx: 2, fill: '#16A34A', stroke: '#1E293B', 'stroke-width': 1.3 }, g);
  el('rect', { x: x, y: y - 10, width: 9, height: 9, rx: 2, fill: '#22C55E', stroke: '#1E293B', 'stroke-width': 1.3 }, g);
  el('rect', { x: x - 4, y: y - 2, width: 9, height: 9, rx: 2, fill: '#15803D', stroke: '#1E293B', 'stroke-width': 1.3 }, g);
}

function drawMiniBot(parent, x, y, color, animClass = 'anim-bot-hover', scale = 1) {
  const g = el('g', { transform: `translate(${x},${y}) scale(${scale})` }, parent);
  const inner = el('g', { class: animClass }, g);
  el('ellipse', { cx: 0, cy: 13, rx: 10, ry: 3, fill: 'rgba(15,23,42,0.22)' }, inner);
  el('line', { x1: 0, y1: -18, x2: 0, y2: -12, stroke: '#1E293B', 'stroke-width': 2 }, inner);
  el('circle', { cx: 0, cy: -19, r: 2.8, fill: '#22D3EE', stroke: '#1E293B', 'stroke-width': 1.3 }, inner);
  el('rect', { x: -10, y: -12, width: 20, height: 15, rx: 3, fill: color || '#6366F1', stroke: '#1E293B', 'stroke-width': 2 }, inner);
  el('rect', { x: -7, y: -8, width: 14, height: 7, rx: 1.5, fill: '#0F172A' }, inner);
  el('rect', { x: -5, y: -6, width: 3.5, height: 3, fill: '#38BDF8', class: 'anim-led-a' }, inner);
  el('rect', { x: 1.5, y: -6, width: 3.5, height: 3, fill: '#38BDF8', class: 'anim-led-b' }, inner);
  el('rect', { x: -8, y: 3, width: 16, height: 7, rx: 2, fill: '#CBD5E1', stroke: '#1E293B', 'stroke-width': 1.6 }, inner);
  el('circle', { cx: -5, cy: 11, r: 2.4, fill: '#1E293B' }, inner);
  el('circle', { cx: 5, cy: 11, r: 2.4, fill: '#1E293B' }, inner);
  return g;
}

function drawMiniHuman(parent, x, y, unit, pose = 'standing_idle', isHeadset = false) {
  const hash = Array.from(String(unit.id || 'a')).reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
  const skin = SKIN_TONES[hash % SKIN_TONES.length];
  const hair = HAIR_TONES[(hash * 3) % HAIR_TONES.length];
  const shirt = ROLE_SHIRT[unit.role] || '#334155';

  const isSeated = pose === 'seated_desk' || pose === 'seated_headset';
  const py = isSeated ? y + 11 : y;
  const g = el('g', { transform: `translate(${x},${py})` }, parent);
  const animCls = isSeated
    ? 'anim-type'
    : (pose === 'walk' ? 'anim-walk' : (pose === 'standing_board' || pose === 'standing_server' || pose === 'standing_radar' ? 'anim-work' : ''));
  const inner = el('g', { class: animCls }, g);

  if (!isSeated) {
    el('ellipse', { cx: 0, cy: 14, rx: 9, ry: 3, fill: 'rgba(15,23,42,0.22)' }, inner);
    el('rect', { x: -5, y: 6, width: 4, height: 8, fill: '#1E293B' }, inner);
    el('rect', { x: 1, y: 6, width: 4, height: 8, fill: '#1E293B' }, inner);
  }
  // Torso
  el('rect', { x: -8, y: -4, width: 16, height: 11, rx: 2.5, fill: shirt, stroke: '#1E293B', 'stroke-width': 1.8 }, inner);
  // Arms
  el('rect', { x: -11, y: -3, width: 3.5, height: 7.5, rx: 1, fill: skin, stroke: '#1E293B', 'stroke-width': 1.2 }, inner);
  el('rect', { x: 7.5, y: -3, width: 3.5, height: 7.5, rx: 1, fill: skin, stroke: '#1E293B', 'stroke-width': 1.2 }, inner);
  // Wrench prop when inspecting server racks!
  if (pose === 'standing_server') {
    el('rect', { x: 10, y: -9, width: 3, height: 10, rx: 1, fill: '#94A3B8', stroke: '#1E293B', 'stroke-width': 1.2, class: 'anim-wrench' }, inner);
  }
  // Head
  el('rect', { x: -7.5, y: -17, width: 15, height: 13.5, rx: 3, fill: skin, stroke: '#1E293B', 'stroke-width': 1.8 }, inner);
  // Hair cap
  el('rect', { x: -8.5, y: -19.5, width: 17, height: 6, rx: 2.5, fill: hair, stroke: '#1E293B', 'stroke-width': 1.4 }, inner);
  // Headset arc & mic for Help Desk!
  if (isHeadset || pose === 'seated_headset') {
    el('rect', { x: -9.5, y: -14, width: 3, height: 6, rx: 1, fill: '#1E293B' }, inner);
    el('rect', { x: 6.5, y: -14, width: 3, height: 6, rx: 1, fill: '#1E293B' }, inner);
    el('line', { x1: 8, y1: -9, x2: 2, y2: -7, stroke: '#38BDF8', 'stroke-width': 1.6 }, inner);
  }
  // Eyes & smile
  el('rect', { x: -4, y: -11.5, width: 2.2, height: 2.5, fill: '#1E293B' }, inner);
  el('rect', { x: 1.8, y: -11.5, width: 2.2, height: 2.5, fill: '#1E293B' }, inner);
  el('line', { x1: -2.5, y1: -6.5, x2: 2.5, y2: -6.5, stroke: '#1E293B', 'stroke-width': 1.2 }, inner);

  // Burnout badge ONLY > 50%
  if ((unit.burnout || 0) > 50) {
    el('circle', { cx: 10, cy: -17, r: 5, fill: '#F59E0B', stroke: '#1E293B', 'stroke-width': 1.4 }, inner);
    const ex = el('text', { x: 10, y: -14.5, 'text-anchor': 'middle', 'font-size': '7.5', 'font-weight': '900', fill: '#1E293B' }, inner);
    ex.textContent = '!';
  }
  return g;
}

export function createOfficeFloorplan({ svgEl, data, callbacks }) {
  // Layer hierarchy inside ONE continuous 920×760 building SVG
  const archLayer = el('g', { id: 'layer-arch' }, svgEl);
  const furnLayer = el('g', { id: 'layer-furn' }, svgEl);
  const petsLayer = el('g', { id: 'layer-pets' }, svgEl);
  const dropLayer = el('g', { id: 'layer-drop' }, svgEl);
  const actorsLayer = el('g', { id: 'layer-actors' }, svgEl);
  const dropLabelLayer = el('g', { id: 'layer-drop-labels' }, svgEl);
  const chromeLayer = el('g', { id: 'layer-chrome' }, svgEl);
  const hazardLayer = el('g', { id: 'layer-hazards' }, svgEl);
  const cueLayer = el('g', { id: 'layer-cue' }, svgEl);

  let builtTheme = null;
  let lastActorsKey = '';
  let lastChromeKey = '';
  let lastDropKey = '';
  let lastCueKey = '';
  let lastPetsKey = '';
  let lastHazKey = '';

  // Static hazard refs for smooth radial countdown updates without DOM thrash
  const hazardRingRefs = {};

  function buildStaticBuilding(dark) {
    const P = dark ? DARK_PAL : LIGHT_PAL;
    archLayer.textContent = '';
    furnLayer.textContent = '';

    // ── Outer Building Slab ──
    el('rect', { x: 14, y: 10, width: 892, height: 740, rx: 14, fill: P.wallFill, stroke: P.wall, 'stroke-width': 5 }, archLayer);

    // ── Floor surfaces for all 7 rooms + continuous T-Hallway ──
    // Horizontal Hallway (y=226..286) + Vertical Spine (x=430..490, y=286..744)
    el('rect', { x: 20, y: 226, width: 880, height: 60, fill: P.hall }, archLayer);
    el('rect', { x: 430, y: 280, width: 60, height: 464, fill: P.hall }, archLayer);
    drawTiles(archLayer, 20, 226, 880, 60, P.hallLine, 30);
    drawTiles(archLayer, 430, 286, 60, 458, P.hallLine, 30);

    // Top Support Wing floors
    el('rect', { x: 20, y: 16, width: 274, height: 210, fill: P.hrFloor }, archLayer);
    drawPlanks(archLayer, 20, 16, 274, 210, P.plankLine, 16);

    el('rect', { x: 300, y: 16, width: 320, height: 210, fill: P.confFloor }, archLayer);
    drawPlanks(archLayer, 300, 16, 320, 210, P.plankLine, 16);

    el('rect', { x: 626, y: 16, width: 274, height: 210, fill: P.labFloor }, archLayer);
    drawTiles(archLayer, 626, 16, 274, 210, P.tileLine, 26);

    // Operating Wing floors
    el('rect', { x: 20, y: 286, width: 410, height: 226, fill: P.devFloor }, archLayer);
    drawPlanks(archLayer, 20, 286, 410, 226, P.plankLine, 18);

    el('rect', { x: 490, y: 286, width: 410, height: 226, fill: P.secFloor }, archLayer);
    drawTiles(archLayer, 490, 286, 410, 226, P.tileLine, 26);

    el('rect', { x: 20, y: 518, width: 410, height: 226, fill: P.infraFloor }, archLayer);
    drawTiles(archLayer, 20, 518, 410, 226, P.tileLine, 28);

    el('rect', { x: 490, y: 518, width: 410, height: 226, fill: P.cxFloor }, archLayer);
    drawPlanks(archLayer, 490, 518, 410, 226, P.plankLine, 18);

    // ── Shared Interior Structural Walls WITH REAL OPEN DOORWAYS ──
    const wStyle = { stroke: P.wall, 'stroke-width': 6, 'stroke-linecap': 'square' };
    // Dividers between HR | Conference | AI Lab
    el('line', { x1: 297, y1: 16, x2: 297, y2: 226, ...wStyle }, archLayer);
    el('line', { x1: 623, y1: 16, x2: 623, y2: 226, ...wStyle }, archLayer);

    // South wall of HR (open door: x=132..192)
    el('line', { x1: 20, y1: 226, x2: 132, y2: 226, ...wStyle }, archLayer);
    el('line', { x1: 192, y1: 226, x2: 300, y2: 226, ...wStyle }, archLayer);

    // GLASS south wall of Conference Room (open door: x=430..490)
    el('line', { x1: 300, y1: 226, x2: 430, y2: 226, stroke: '#38BDF8', 'stroke-width': 5 }, archLayer);
    el('line', { x1: 490, y1: 226, x2: 623, y2: 226, stroke: '#38BDF8', 'stroke-width': 5 }, archLayer);
    for (let gx = 326; gx < 430; gx += 26) el('line', { x1: gx, y1: 221, x2: gx, y2: 231, stroke: P.wall, 'stroke-width': 2 }, archLayer);
    for (let gx = 516; gx < 620; gx += 26) el('line', { x1: gx, y1: 221, x2: gx, y2: 231, stroke: P.wall, 'stroke-width': 2 }, archLayer);

    // South wall of AI Lab (open door: x=728..788)
    el('line', { x1: 623, y1: 226, x2: 728, y2: 226, ...wStyle }, archLayer);
    el('line', { x1: 788, y1: 226, x2: 900, y2: 226, ...wStyle }, archLayer);

    // North wall of Dev & Sec (separating horizontal hallway)
    el('line', { x1: 20, y1: 286, x2: 430, y2: 286, ...wStyle }, archLayer);
    el('line', { x1: 490, y1: 286, x2: 900, y2: 286, ...wStyle }, archLayer);

    // Horizontal divider between Dev/Infra and Sec/CX
    el('line', { x1: 20, y1: 515, x2: 430, y2: 515, ...wStyle }, archLayer);
    el('line', { x1: 490, y1: 515, x2: 900, y2: 515, ...wStyle }, archLayer);

    // East wall of Dev & Infra along vertical hallway (open doors: y=374..434 & y=604..664)
    el('line', { x1: 430, y1: 286, x2: 430, y2: 374, ...wStyle }, archLayer);
    el('line', { x1: 430, y1: 434, x2: 430, y2: 604, ...wStyle }, archLayer);
    el('line', { x1: 430, y1: 664, x2: 430, y2: 744, ...wStyle }, archLayer);

    // West wall of Sec & CX along vertical hallway (open doors: y=374..434 & y=604..664)
    el('line', { x1: 490, y1: 286, x2: 490, y2: 374, ...wStyle }, archLayer);
    el('line', { x1: 490, y1: 434, x2: 490, y2: 604, ...wStyle }, archLayer);
    el('line', { x1: 490, y1: 664, x2: 490, y2: 744, ...wStyle }, archLayer);

    // Subtle welcome mats at doorways
    const mats = [
      [142, 224, 40, 6], [440, 224, 40, 6], [738, 224, 40, 6],
      [428, 384, 6, 40], [486, 384, 6, 40],
      [428, 614, 6, 40], [486, 614, 6, 40]
    ];
    for (const [mx, my, mw, mh] of mats) {
      el('rect', { x: mx, y: my, width: mw, height: mh, fill: dark ? '#475569' : '#94A3B8' }, archLayer);
    }

    // Single centered Hallway signage + plants (duplicate removed)
    const hLbl = el('text', { x: 460, y: 260, 'text-anchor': 'middle', 'font-size': '10', 'font-weight': '800', 'letter-spacing': '2.5', fill: P.labelSub }, archLayer);
    hLbl.textContent = 'MAIN HALLWAY';
    drawPlant(furnLayer, 44, 256);
    drawPlant(furnLayer, 876, 256);
    drawPlant(furnLayer, 460, 722);

    // ── HR OFFICE FURNITURE ──
    // Corkboard with colorful resumes on north wall
    el('rect', { x: 96, y: 22, width: 124, height: 22, rx: 3, fill: '#B45309', stroke: '#1E293B', 'stroke-width': 2 }, furnLayer);
    for (const [rx, rc] of [[104, '#DBEAFE'], [128, '#FECACA'], [152, '#D1FAE5'], [176, '#FEF3C7'], [196, '#EDE9FE']]) {
      el('rect', { x: rx, y: 25, width: 16, height: 16, fill: rc, stroke: '#1E293B', 'stroke-width': 1 }, furnLayer);
    }
    // Recruiter desk + smiling resident HR lead
    drawDesk(furnLayer, 158, 114, '#34D399', dark, false);
    drawMiniHuman(furnLayer, 158, 114, { id: 'hr_lead', role: 'cx', burnout: 0 }, 'seated_desk');
    // 2 coral visitor chairs
    el('rect', { x: 112, y: 146, width: 22, height: 18, rx: 5, fill: '#FB7185', stroke: '#1E293B', 'stroke-width': 1.5 }, furnLayer);
    el('rect', { x: 182, y: 146, width: 22, height: 18, rx: 5, fill: '#FB7185', stroke: '#1E293B', 'stroke-width': 1.5 }, furnLayer);
    drawPlant(furnLayer, 48, 88);
    // Water cooler
    el('rect', { x: 256, y: 82, width: 22, height: 22, rx: 3, fill: '#F8FAFC', stroke: '#1E293B', 'stroke-width': 1.8 }, furnLayer);
    el('circle', { cx: 267, cy: 93, r: 7, fill: '#7DD3FC', stroke: '#0284C7', 'stroke-width': 1.5 }, furnLayer);

    // ── CONFERENCE ROOM FURNITURE + 5 TINY EXECS WITH STEAMING MUGS ──
    // Hockey-stick profit whiteboard on north wall
    el('rect', { x: 392, y: 22, width: 136, height: 24, rx: 3, fill: '#FFFFFF', stroke: '#1E293B', 'stroke-width': 2 }, furnLayer);
    el('polyline', { points: '404,41 432,38 458,36 486,32 516,25', fill: 'none', stroke: '#047857', 'stroke-width': 2.5 }, furnLayer);
    // Big oval wood table
    el('rect', { x: 368, y: 92, width: 184, height: 68, rx: 30, fill: '#B08968', stroke: '#1E293B', 'stroke-width': 2.5 }, furnLayer);
    // Tiny execs + mugs
    const execSeats = [
      { x: 398, y: 78,  id: 'ex1', role: 'dev',   mug: [408, 102] },
      { x: 460, y: 76,  id: 'ex2', role: 'sec',   mug: [460, 102] },
      { x: 522, y: 78,  id: 'ex3', role: 'infra', mug: [510, 102] },
      { x: 416, y: 162, id: 'ex4', role: 'cx',    mug: [426, 146] },
      { x: 504, y: 162, id: 'ex5', role: 'generalist', mug: [494, 146] }
    ];
    for (const ex of execSeats) {
      drawMiniHuman(furnLayer, ex.x, ex.y, { id: ex.id, role: ex.role, burnout: 0 }, 'standing_idle');
      el('rect', { x: ex.mug[0] - 4, y: ex.mug[1] - 4, width: 8, height: 8, rx: 1.5, fill: '#FFFFFF', stroke: '#1E293B', 'stroke-width': 1.2 }, furnLayer);
      el('path', { d: `M${ex.mug[0]},${ex.mug[1] - 7} Q${ex.mug[0] + 2},${ex.mug[1] - 11} ${ex.mug[0]},${ex.mug[1] - 14}`, fill: 'none', stroke: '#94A3B8', 'stroke-width': 1.3, class: 'anim-steam' }, furnLayer);
    }

    // ── AI LAB FURNITURE ──
    // Big AI Training Screen
    el('rect', { x: 700, y: 22, width: 120, height: 22, rx: 3, fill: '#0F172A', stroke: '#1E293B', 'stroke-width': 2 }, furnLayer);
    el('polyline', { points: '710,36 730,36 742,27 754,39 768,32 790,34 810,27', fill: 'none', stroke: '#22D3EE', 'stroke-width': 2 }, furnLayer);
    // 2 Glowing Cyan Charging Pods (left wall)
    for (const py of [66, 128]) {
      el('rect', { x: 642, y: py, width: 42, height: 48, rx: 8, fill: '#CFFAFE', stroke: '#1E293B', 'stroke-width': 2 }, furnLayer);
      el('rect', { x: 650, y: py + 8, width: 26, height: 28, rx: 4, fill: '#22D3EE', stroke: '#0E7490', 'stroke-width': 1.5 }, furnLayer);
      el('rect', { x: 656, y: py + 17, width: 14, height: 11, rx: 2, fill: '#0F172A' }, furnLayer);
      el('rect', { x: 659, y: py + 21, width: 3, height: 3, fill: '#A5F3FC', class: 'anim-led-a' }, furnLayer);
      el('rect', { x: 664, y: py + 21, width: 3, height: 3, fill: '#A5F3FC', class: 'anim-led-b' }, furnLayer);
    }
    // Live AI Pets Pen (right side of AI Lab — populated dynamically in petsLayer!)
    el('rect', { x: 702, y: 68, width: 182, height: 102, rx: 10, fill: '#DCFCE7', stroke: '#1E293B', 'stroke-width': 2.5 }, furnLayer);
    el('rect', { x: 708, y: 74, width: 170, height: 24, rx: 4, fill: '#EFF6FF' }, furnLayer);

    // ── PRODUCT / DEV FURNITURE ──
    // Blue accent rug
    el('rect', { x: 46, y: 356, width: 248, height: 138, rx: 8, fill: dark ? '#1E3A5F' : '#DBEAFE', opacity: 0.7 }, furnLayer);
    // Sticky-note whiteboard on north wall (clear below 34px header strip!)
    el('rect', { x: 88, y: 326, width: 132, height: 22, rx: 3, fill: '#FFFFFF', stroke: '#1E293B', 'stroke-width': 2 }, furnLayer);
    for (const [sx, sy, sc] of [[96, 331, '#FDE047'], [114, 334, '#86EFAC'], [134, 330, '#93C5FD'], [152, 334, '#FCA5A5'], [172, 330, '#FDE047'], [192, 334, '#C4B5FD']]) {
      el('rect', { x: sx, y: sy, width: 9, height: 9, fill: sc }, furnLayer);
    }
    // Espresso bar + yellow beanbag
    el('rect', { x: 320, y: 392, width: 64, height: 28, rx: 4, fill: '#92400E', stroke: '#1E293B', 'stroke-width': 2 }, furnLayer);
    el('rect', { x: 332, y: 397, width: 18, height: 16, rx: 2, fill: '#10B981', stroke: '#1E293B', 'stroke-width': 1.5 }, furnLayer);
    el('circle', { cx: 368, cy: 406, r: 5, fill: '#FFFFFF', stroke: '#1E293B', 'stroke-width': 1.2 }, furnLayer);
    el('circle', { cx: 344, cy: 472, r: 17, fill: '#FACC15', stroke: '#1E293B', 'stroke-width': 2 }, furnLayer);
    drawPlant(furnLayer, 44, 482);
    // 4 dual-monitor desks
    drawDesk(furnLayer, 108, 392, '#38BDF8', dark, true);
    drawDesk(furnLayer, 230, 392, '#60A5FA', dark, true);
    drawDesk(furnLayer, 108, 468, '#38BDF8', dark, true);
    drawDesk(furnLayer, 230, 468, '#A5B4FC', dark, true);

    // ── SECURITY FURNITURE ──
    el('rect', { x: 556, y: 356, width: 248, height: 138, rx: 8, fill: dark ? '#064E3B' : '#CCFBF1', opacity: 0.5 }, furnLayer);
    // Threat radar wall screen (clear below header strip!)
    el('rect', { x: 562, y: 326, width: 158, height: 22, rx: 3, fill: '#0F172A', stroke: '#1E293B', 'stroke-width': 2 }, furnLayer);
    el('circle', { cx: 590, cy: 337, r: 7, fill: 'none', stroke: '#34D399', 'stroke-width': 1.5, class: 'anim-radar' }, furnLayer);
    el('circle', { cx: 590, cy: 337, r: 2.8, fill: '#34D399' }, furnLayer);
    el('polyline', { points: '614,342 630,334 644,340 662,331 680,339 704,333', fill: 'none', stroke: '#38BDF8', 'stroke-width': 2 }, furnLayer);
    // Heavy Steel Security Vault
    el('rect', { x: 806, y: 332, width: 64, height: 44, rx: 5, fill: '#475569', stroke: '#1E293B', 'stroke-width': 2.5 }, furnLayer);
    el('circle', { cx: 838, cy: 354, r: 10, fill: '#94A3B8', stroke: '#1E293B', 'stroke-width': 2 }, furnLayer);
    el('circle', { cx: 838, cy: 354, r: 3.5, fill: '#1E293B' }, furnLayer);
    drawPlant(furnLayer, 868, 482);
    // 4 SOC analyst consoles
    drawDesk(furnLayer, 616, 392, '#34D399', dark, true);
    drawDesk(furnLayer, 738, 392, '#22D3EE', dark, true);
    drawDesk(furnLayer, 616, 468, '#34D399', dark, true);
    drawDesk(furnLayer, 738, 468, '#38BDF8', dark, true);

    // ── SERVERS & CLOUD (INFRA) FURNITURE ──
    // Steel cable tray lines (clear below header strip!)
    el('line', { x1: 48, y1: 598, x2: 260, y2: 598, stroke: '#64748B', 'stroke-width': 4 }, furnLayer);
    // 3 Top Blinking Server/GPU Racks (shifted down to y=558 so header never touches them!)
    for (const [rx, led] of [[48, '#34D399'], [114, '#22D3EE'], [180, '#34D399']]) {
      el('rect', { x: rx, y: 558, width: 52, height: 34, rx: 4, fill: '#1E293B', stroke: '#0F172A', 'stroke-width': 2 }, furnLayer);
      el('rect', { x: rx + 6, y: 563, width: 40, height: 6, rx: 1, fill: '#334155' }, furnLayer);
      el('rect', { x: rx + 6, y: 572, width: 40, height: 6, rx: 1, fill: '#334155' }, furnLayer);
      el('rect', { x: rx + 6, y: 581, width: 40, height: 6, rx: 1, fill: '#334155' }, furnLayer);
      el('circle', { cx: rx + 12, cy: 566, r: 1.8, fill: led, class: 'anim-led-a' }, furnLayer);
      el('circle', { cx: rx + 20, cy: 575, r: 1.8, fill: '#FBBF24', class: 'anim-led-b' }, furnLayer);
      el('circle', { cx: rx + 12, cy: 584, r: 1.8, fill: '#38BDF8', class: 'anim-led-a' }, furnLayer);
    }
    // Side GPU Rack Bank
    for (const ry of [624, 676]) {
      el('rect', { x: 46, y: ry, width: 64, height: 42, rx: 4, fill: '#1E293B', stroke: '#0F172A', 'stroke-width': 2 }, furnLayer);
      el('rect', { x: 52, y: ry + 8, width: 52, height: 8, fill: '#334155' }, furnLayer);
      el('rect', { x: 52, y: ry + 22, width: 52, height: 8, fill: '#334155' }, furnLayer);
      el('circle', { cx: 60, cy: ry + 12, r: 2.2, fill: '#34D399', class: 'anim-led-b' }, furnLayer);
      el('circle', { cx: 68, cy: ry + 26, r: 2.2, fill: '#22D3EE', class: 'anim-led-a' }, furnLayer);
    }
    // Cooling Unit
    el('rect', { x: 332, y: 632, width: 56, height: 44, rx: 6, fill: '#94A3B8', stroke: '#1E293B', 'stroke-width': 2 }, furnLayer);
    el('circle', { cx: 360, cy: 654, r: 14, fill: '#CBD5E1', stroke: '#1E293B', 'stroke-width': 1.8 }, furnLayer);
    el('line', { x1: 348, y1: 654, x2: 372, y2: 654, stroke: '#475569', 'stroke-width': 2 }, furnLayer);
    el('line', { x1: 360, y1: 642, x2: 360, y2: 666, stroke: '#475569', 'stroke-width': 2 }, furnLayer);
    // 2 NOC consoles
    drawDesk(furnLayer, 256, 626, '#22D3EE', dark, true);
    drawDesk(furnLayer, 256, 700, '#38BDF8', dark, true);

    // ── HELP DESK (CX) FURNITURE ──
    el('rect', { x: 556, y: 588, width: 248, height: 138, rx: 8, fill: dark ? '#064E3B' : '#DCFCE7', opacity: 0.55 }, furnLayer);
    // Happy-Customer wall board (clear below header strip!)
    el('rect', { x: 556, y: 558, width: 140, height: 22, rx: 3, fill: '#FFFFFF', stroke: '#1E293B', 'stroke-width': 2 }, furnLayer);
    el('circle', { cx: 576, cy: 569, r: 7, fill: '#34D399', stroke: '#1E293B', 'stroke-width': 1.5 }, furnLayer);
    el('path', { d: 'M572,570 Q576,574 580,570', fill: 'none', stroke: '#1E293B', 'stroke-width': 1.5 }, furnLayer);
    const cxWall = el('text', { x: 636, y: 573, 'text-anchor': 'middle', 'font-size': '10', 'font-weight': '800', fill: '#047857' }, furnLayer);
    cxWall.textContent = 'CSAT · HAPPY PETS';
    // Water cooler & plant
    el('rect', { x: 842, y: 562, width: 24, height: 24, rx: 3, fill: '#F8FAFC', stroke: '#1E293B', 'stroke-width': 1.8 }, furnLayer);
    el('circle', { cx: 854, cy: 574, r: 8, fill: '#7DD3FC', stroke: '#0284C7', 'stroke-width': 1.5 }, furnLayer);
    drawPlant(furnLayer, 868, 712);
    // 4 Support desks
    drawDesk(furnLayer, 616, 624, '#C4B5FD', dark, false);
    drawDesk(furnLayer, 738, 624, '#FDE68A', dark, false);
    drawDesk(furnLayer, 616, 700, '#86EFAC', dark, false);
    drawDesk(furnLayer, 738, 700, '#C4B5FD', dark, false);
  }

  function updatePetsPen(frozen, revMultiplier, month) {
    const petCount = month >= 8 || revMultiplier >= 1.5 ? 4 : month >= 4 || revMultiplier >= 1.25 ? 3 : month >= 2 || revMultiplier >= 1.08 ? 2 : 1;
    const key = `${frozen}|${petCount}|${revMultiplier.toFixed(2)}`;
    if (key === lastPetsKey) return;
    lastPetsKey = key;
    petsLayer.textContent = '';

    const g = el('g', {}, petsLayer);
    if (frozen) {
      el('rect', { x: 704, y: 70, width: 178, height: 98, rx: 9, fill: '#FEE2E2', stroke: '#B91C1C', 'stroke-width': 2.5 }, g);
    }
    // Pixel Pup (outer <g> holds translate; inner <g> runs CSS bob so transform never clobbers!)
    const p1Wrap = el('g', { transform: 'translate(730,118)' }, g);
    const p1 = el('g', { class: frozen ? '' : 'anim-pet-a' }, p1Wrap);
    el('circle', { cx: -9, cy: -8, r: 5, fill: '#B45309' }, p1);
    el('circle', { cx: 9, cy: -8, r: 5, fill: '#B45309' }, p1);
    el('rect', { x: -10, y: -9, width: 20, height: 17, rx: 7, fill: '#F59E0B', stroke: '#1E293B', 'stroke-width': 1.6 }, p1);
    el('circle', { cx: -4, cy: -2, r: 1.8, fill: '#1E293B' }, p1);
    el('circle', { cx: 4, cy: -2, r: 1.8, fill: '#1E293B' }, p1);
    el('path', { d: frozen ? 'M-4,5 Q0,2 4,5' : 'M-4,3 Q0,6 4,3', fill: 'none', stroke: '#1E293B', 'stroke-width': 1.4 }, p1);

    // Astro Cat
    if (petCount >= 2) {
      const p2Wrap = el('g', { transform: 'translate(772,118)' }, g);
      const p2 = el('g', { class: frozen ? '' : 'anim-pet-b' }, p2Wrap);
      el('polygon', { points: '-8,-8 -5,-16 0,-9', fill: '#1D4ED8' }, p2);
      el('polygon', { points: '8,-8 5,-16 0,-9', fill: '#1D4ED8' }, p2);
      el('rect', { x: -10, y: -9, width: 20, height: 17, rx: 7, fill: '#93C5FD', stroke: '#1E293B', 'stroke-width': 1.6 }, p2);
      el('circle', { cx: -4, cy: -2, r: 1.8, fill: '#1E293B' }, p2);
      el('circle', { cx: 4, cy: -2, r: 1.8, fill: '#1E293B' }, p2);
    }
    // Robo Hamster
    if (petCount >= 3) {
      const p3Wrap = el('g', { transform: 'translate(814,120)' }, g);
      const p3 = el('g', { class: frozen ? '' : 'anim-pet-a' }, p3Wrap);
      el('rect', { x: -10, y: -9, width: 20, height: 16, rx: 6, fill: '#6EE7B7', stroke: '#1E293B', 'stroke-width': 1.6 }, p3);
      el('rect', { x: -7, y: -5, width: 14, height: 7, rx: 2, fill: '#064E3B' }, p3);
      el('circle', { cx: -3, cy: -1.5, r: 1.6, fill: '#34D399' }, p3);
      el('circle', { cx: 3, cy: -1.5, r: 1.6, fill: '#34D399' }, p3);
    }
    // Alpine Bunny
    if (petCount >= 4) {
      const p4Wrap = el('g', { transform: 'translate(854,118)' }, g);
      const p4 = el('g', { class: frozen ? '' : 'anim-pet-b' }, p4Wrap);
      el('rect', { x: -6, y: -19, width: 4, height: 11, rx: 2, fill: '#FFFFFF', stroke: '#1E293B', 'stroke-width': 1.3 }, p4);
      el('rect', { x: 2, y: -19, width: 4, height: 11, rx: 2, fill: '#FFFFFF', stroke: '#1E293B', 'stroke-width': 1.3 }, p4);
      el('circle', { cx: 0, cy: 0, r: 9, fill: '#FFFFFF', stroke: '#1E293B', 'stroke-width': 1.5 }, p4);
      el('circle', { cx: -3, cy: -1, r: 1.6, fill: '#1E293B' }, p4);
      el('circle', { cx: 3, cy: -1, r: 1.6, fill: '#1E293B' }, p4);
    }

    // Padlock badge when frozen
    if (frozen) {
      el('rect', { x: 842, y: 76, width: 32, height: 22, rx: 5, fill: '#B91C1C' }, g);
      el('path', { d: 'M853,87 V84 A5,5 0 0,1 863,84 V87', fill: 'none', stroke: '#FFFFFF', 'stroke-width': 2 }, g);
      el('rect', { x: 851, y: 87, width: 14, height: 8, rx: 2, fill: '#FFFFFF' }, g);
    }
    // Caption strip inside pen
    el('rect', { x: 716, y: 144, width: 154, height: 18, rx: 9, fill: '#FFFFFF', stroke: frozen ? '#B91C1C' : '#CBD5E1', 'stroke-width': 1.2 }, g);
    const t = el('text', { x: 793, y: 156.5, 'text-anchor': 'middle', 'font-size': '9.5', 'font-weight': '800', fill: frozen ? '#B91C1C' : '#0F172A' }, g);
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
    el('rect', { class: 'svg-btn-bg', x, y, width: w, height: h, rx: 8, fill: bg, stroke, 'stroke-width': 2 }, g);
    const t = el('text', { class: 'svg-btn-text', x: x + w / 2, y: y + h / 2 + 4, 'text-anchor': 'middle', 'font-size': '11', 'font-weight': '800', fill: textColor }, g);
    t.textContent = label;
    g.addEventListener('click', (e) => {
      e.stopPropagation();
      onClick();
    });
    g.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        e.stopPropagation();
        onClick();
      }
    });
    return g;
  }

  function update(state, uiState) {
    if (!state) return;
    const { selectedStaffId, selectedPreview, activeCue, darkTheme } = uiState;
    const P = darkTheme ? DARK_PAL : LIGHT_PAL;

    if (builtTheme !== darkTheme) {
      builtTheme = darkTheme;
      buildStaticBuilding(darkTheme);
      lastChromeKey = '';
      lastActorsKey = '';
      lastDropKey = '';
      lastCueKey = '';
      lastPetsKey = '';
      lastHazKey = '';
    }

    const anyHazard = Object.values(state.departments).some((d) => Boolean(d.activeHazard));
    updatePetsPen(anyHazard, state.modifiers?.devRevenueMultiplier || 1, state.month);

    // ── 1. Room Signs, Support Click Zones, Tech Tree Buttons & Deployment Wrenches ──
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

      // Support room clickable badges + full-room gentle hover hit zone
      const supportDefs = [
        { id: 'hr', x: 20, y: 16, w: 274, h: 210, title: 'HR Office', pill: `Hire (${hrCount})`, pillBg: '#1D4ED8', pillFg: '#FFFFFF' },
        { id: 'conference', x: 300, y: 16, w: 320, h: 210, title: 'Conference Room', pill: isReview ? `Q${state.quarter} Vote!` : `Q${state.quarter} Ready`, pillBg: isReview ? '#B45309' : P.labelBg, pillFg: isReview ? '#FFFFFF' : P.labelText },
        { id: 'ai_lab', x: 626, y: 16, w: 274, h: 210, title: 'AI Lab', pill: `${agentCount} ${agentCount === 1 ? 'Bot' : 'Bots'}`, pillBg: agentCount > 0 ? '#047857' : '#1D4ED8', pillFg: '#FFFFFF' }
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

        // Clean bottom-left corner nameplate inside room
        el('rect', { x: sr.x + 8, y: sr.y + sr.h - 32, width: 118, height: 24, rx: 7, fill: P.labelBg, stroke: P.wall, 'stroke-width': 1.8 }, rg);
        const st = el('text', { x: sr.x + 17, y: sr.y + sr.h - 16, 'font-size': '11', 'font-weight': '800', fill: P.labelText }, rg);
        st.textContent = sr.title;

        // Action pill bottom-right (keeps north wall art clear!)
        el('rect', { x: sr.x + sr.w - 86, y: sr.y + sr.h - 34, width: 78, height: 26, rx: 8, fill: sr.pillBg, stroke: P.wall, 'stroke-width': 1.8 }, rg);
        const pt = el('text', { x: sr.x + sr.w - 47, y: sr.y + sr.h - 17, 'text-anchor': 'middle', 'font-size': '10.5', 'font-weight': '800', fill: sr.pillFg }, rg);
        pt.textContent = sr.pill;
      }

      // Operating room floating signs + KPI + ONE crisp 🔧 Tech X/5 button + deploy wrench bar
      for (const meta of OPS_META) {
        const rb = ROOM_BOUNDS[meta.id];
        const dept = state.departments[meta.id];
        const kpiVal = state.kpis[meta.kpiKey];
        const kpiState = classifyKpi(kpiVal, meta.lowerIsBetter);
        const kpiTxt = meta.id === 'infra' ? `${kpiVal.toFixed(kpiVal >= 99 ? 1 : 0)}%` : `${Math.round(kpiVal)}%`;

        // Room Sign (top-left of room, sized generously for "Servers & Cloud")
        const titleW = meta.id === 'infra' ? 124 : 112;
        el('rect', { x: rb.x + 8, y: rb.y + 6, width: titleW, height: 24, rx: 7, fill: P.labelBg, stroke: P.wall, 'stroke-width': 1.8 }, chromeLayer);
        const rt = el('text', { x: rb.x + 16, y: rb.y + 22, 'font-size': '11', 'font-weight': '800', fill: P.labelText }, chromeLayer);
        rt.textContent = meta.title;

        // KPI Badge (clean gap after sign)
        const kpiX = rb.x + 8 + titleW + 6;
        el('rect', { x: kpiX, y: rb.y + 6, width: 78, height: 24, rx: 12, fill: kpiState.bg, stroke: kpiState.fg, 'stroke-width': 1.6 }, chromeLayer);
        const kt = el('text', { x: kpiX + 39, y: rb.y + 22, 'text-anchor': 'middle', 'font-size': '10.5', 'font-weight': '800', fill: kpiState.fg }, chromeLayer);
        kt.textContent = `${kpiState.glyph} ${meta.kpiLabel} ${kpiTxt}`;

        // ONE crisp 🔧 Tech X/5 button (top-right, zero ellipsis!)
        const ownedCount = (dept.capexOwned || []).length;
        const deps = dept.deployments || [];
        const anyPaused = deps.some((d) => d.status === 'paused' && d.pausedReason === 'needs_human');
        const techLabel = anyPaused
          ? `⚠ Tech ${ownedCount}/5`
          : deps.length > 0
            ? `🔧 Live ${ownedCount}/5`
            : `🔧 Tech ${ownedCount}/5`;
        const techBtn = makeSvgButton({
          x: rb.x + rb.w - 118,
          y: rb.y + 5,
          w: 110,
          h: 26,
          label: techLabel,
          bg: anyPaused ? '#FFFBEB' : P.btnBg,
          stroke: anyPaused ? '#B45309' : P.btnStroke,
          textColor: anyPaused ? '#92400E' : P.btnText,
          testId: `tech-btn-${meta.id}`,
          onClick: () => callbacks.onOpenTechTree(meta.id)
        });
        chromeLayer.appendChild(techBtn);

        // Active Deployment Wrench Pill inside room (below header, clear of desks)
        if (deps.length > 0) {
          const d0 = deps[0];
          const pct = Math.max(0, Math.min(100, Math.round((d0.progressSec / Math.max(1, d0.totalSec)) * 100)));
          const paused = d0.status === 'paused' || d0.pausedReason === 'needs_human';
          const dg = el('g', { class: 'svg-btn', role: 'button', tabindex: '0' }, chromeLayer);
          el('rect', { x: rb.x + 8, y: rb.y + 38, width: 178, height: 22, rx: 6, fill: paused ? '#FFFBEB' : '#EFF6FF', stroke: paused ? '#B45309' : '#1D4ED8', 'stroke-width': 1.6 }, dg);
          el('rect', { x: rb.x + 12, y: rb.y + 53, width: 170, height: 4, rx: 2, fill: '#E2E8F0' }, dg);
          el('rect', { x: rb.x + 12, y: rb.y + 53, width: (1.7 * pct).toFixed(1), height: 4, rx: 2, fill: paused ? '#B45309' : '#1D4ED8' }, dg);
          const dt = el('text', { x: rb.x + 15, y: rb.y + 50, 'font-size': '9.5', 'font-weight': '800', fill: paused ? '#92400E' : '#1D4ED8' }, dg);
          dt.textContent = paused ? `⚠ ${d0.shortName}: Needs Human` : `🔧 ${d0.shortName} · ${pct}%`;
          dg.addEventListener('click', (e) => { e.stopPropagation(); callbacks.onOpenTechTree(meta.id); });
        }

        // Idle Elastic OpEx nudge chip
        if (dept.elasticOpexActive && dept.idleWarning) {
          const ig = makeSvgButton({
            x: rb.x + rb.w - 150,
            y: rb.y + 38,
            w: 142,
            h: 22,
            label: '▲ Cloud idle — Pause',
            bg: '#FFFBEB',
            stroke: '#B45309',
            textColor: '#92400E',
            testId: `idle-nudge-${meta.id}`,
            onClick: () => callbacks.onToggleOpex(meta.id)
          });
          chromeLayer.appendChild(ig);
        }
      }
    }

    // ── 2. Selection IS Preview Drop Zones (tint behind actors, pill ABOVE actors!) ──
    const dropKey = `${selectedStaffId || ''}|${selectedPreview?.valid ? 1 : 0}`;
    if (dropKey !== lastDropKey) {
      lastDropKey = dropKey;
      dropLayer.textContent = '';
      dropLabelLayer.textContent = '';
      if (selectedStaffId && selectedPreview?.valid) {
        const selectedUnit = state.staff.find((u) => u.id === selectedStaffId);
        for (const meta of OPS_META) {
          const rb = ROOM_BOUNDS[meta.id];
          const prev = selectedPreview.rooms?.[meta.id];
          if (!prev) continue;
          const strong = prev.multiplier >= 1.25;
          const weak = prev.multiplier < 0.95;
          const color = strong ? '#047857' : weak ? '#B45309' : '#1D4ED8';
          const bg = strong ? '#ECFDF5' : weak ? '#FFFBEB' : '#EFF6FF';
          const handlePick = (e) => {
            e.stopPropagation();
            if (prev.transitSec > 0) callbacks.onRoomClick(meta.id);
            else callbacks.onSelectStaff(selectedStaffId);
          };

          // Floor tint behind actors
          const dg = el('g', { class: 'svg-drop-zone', 'data-testid': `room-${meta.id}`, role: 'button', tabindex: '0' }, dropLayer);
          el('rect', { class: 'svg-drop-fill', x: rb.x + 3, y: rb.y + 3, width: rb.w - 6, height: rb.h - 6, rx: 4, fill: color, opacity: 0.16, stroke: color, 'stroke-width': 3.5, 'stroke-dasharray': '8 5' }, dg);
          dg.addEventListener('click', handlePick);

          // Crisp pill banner ABOVE actors, clear near bottom-center of room
          const slotTxt = prev.unlocksDeploySlot ? ' · +Tech Slot' : ' · Bot Only';
          const label = prev.transitSec > 0
            ? `Move ${selectedUnit?.name?.split(' ')[0] || ''} here (${prev.multiplier.toFixed(1)}×${slotTxt})`
            : `${prev.multiplier.toFixed(1)}× Here${slotTxt}`;
          const lg = el('g', { class: 'svg-drop-zone', role: 'button', tabindex: '0' }, dropLabelLayer);
          el('rect', { x: rb.x + rb.w / 2 - 126, y: rb.y + rb.h - 32, width: 252, height: 26, rx: 13, fill: bg, stroke: color, 'stroke-width': 2.2 }, lg);
          const lt = el('text', { x: rb.x + rb.w / 2, y: rb.y + rb.h - 15, 'text-anchor': 'middle', 'font-size': '11', 'font-weight': '800', fill: color }, lg);
          lt.textContent = label;
          lg.addEventListener('click', handlePick);
        }
      }
    }

    // ── 3. Living Characters (Station-Bound + True Doorway Polyline Transit) ──
    // Assign each stationary unit in a room to a unique interactive station
    const stationIndexByRoom = {};
    const unitCoords = new Map();
    for (const u of state.staff) {
      if (u.targetRoom && u.originRoom) continue;
      const r = u.room in STATIONS ? u.room : 'dev';
      const idx = stationIndexByRoom[r] || 0;
      stationIndexByRoom[r] = idx + 1;
      const list = STATIONS[r];
      const st = list[idx % list.length];
      unitCoords.set(u.id, { x: st.x, y: st.y, pose: st.pose, room: r });
    }

    const actorsKey = state.staff.map((u) => {
      const c = unitCoords.get(u.id);
      return `${u.id}:${u.room}:${u.targetRoom || ''}:${(u.transitProgress || 0).toFixed(2)}:${u.id === selectedStaffId ? 1 : 0}:${getUnitSkill(u, u.room).toFixed(2)}:${u.burnout > 50 ? 1 : 0}:${u.lastDriftDelta || 0}:${c?.x || 0}`;
    }).join('|');

    if (actorsKey !== lastActorsKey) {
      lastActorsKey = actorsKey;
      actorsLayer.textContent = '';

      for (const u of state.staff) {
        let x, y, pose = 'standing_idle';
        if (u.targetRoom && u.originRoom) {
          const srcSt = STATIONS[u.originRoom]?.[0] || { x: ROOM_BOUNDS[u.originRoom].door[0], y: ROOM_BOUNDS[u.originRoom].door[1] - 24 };
          const dstSt = STATIONS[u.targetRoom]?.[0] || { x: ROOM_BOUNDS[u.targetRoom].door[0], y: ROOM_BOUNDS[u.targetRoom].door[1] + 24 };
          const path = buildTransitPath(u.originRoom, u.targetRoom, [srcSt.x, srcSt.y], [dstSt.x, dstSt.y]);
          [x, y] = pointAlongPolyline(path, u.transitProgress || 0);
          pose = 'walk';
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

        // Generous >= 48x52px transparent hit target around character
        el('rect', { x: x - 24, y: y - 28, width: 48, height: 54, rx: 10, fill: 'transparent' }, ag);
        // Hover / selection ring
        el('circle', { class: 'svg-actor-ring', cx: x, cy: y - 2, r: 22, fill: 'rgba(29,78,216,0.12)', stroke: isSel ? '#1D4ED8' : '#60A5FA', 'stroke-width': isSel ? 3 : 2, opacity: isSel ? '1' : '0' }, ag);

        if (u.kind === 'agent') {
          drawMiniBot(ag, x, y, u.color, pose === 'walk' ? 'anim-walk' : 'anim-bot-hover');
        } else {
          drawMiniHuman(ag, x, y, u, pose, pose === 'seated_headset');
        }

        // Crisp floating nameplate pill beneath character
        const isSeatedPose = u.kind !== 'agent' && (pose === 'seated_desk' || pose === 'seated_headset');
        const plateTop = isSeatedPose ? y + 23 : y + 14;
        const drift = u.kind === 'agent' ? (u.lastDriftDelta || 0) : 0;
        const shortName = u.kind === 'agent' ? (u.name.split(' ')[0].slice(0, 8)) : u.name.split(' ')[0];
        const sk = getUnitSkill(u, u.targetRoom || u.room);
        const plateTxt = `${shortName} ${sk.toFixed(1)}×${drift > 0 ? '▲' : drift < 0 ? '▼' : ''}`;
        const plateW = Math.max(58, plateTxt.length * 5.6 + 10);
        const plateColor = u.kind === 'agent' ? '#1D4ED8' : (drift > 0 ? '#047857' : drift < 0 ? '#B91C1C' : P.wall);
        el('rect', { x: x - plateW / 2, y: plateTop, width: plateW, height: 15, rx: 7, fill: P.labelBg, stroke: plateColor, 'stroke-width': 1.4 }, ag);
        const nt = el('text', { x, y: plateTop + 11, 'text-anchor': 'middle', 'font-size': '9', 'font-weight': '800', fill: u.kind === 'agent' ? '#1D4ED8' : P.labelText }, ag);
        nt.textContent = plateTxt;

        ag.addEventListener('click', (e) => {
          e.stopPropagation();
          callbacks.onSelectStaff(u.id);
        });
        ag.addEventListener('keydown', (e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            e.stopPropagation();
            callbacks.onSelectStaff(u.id);
          }
        });
      }
    }

    // ── 4. Active Room Hazards (Radial SVG Countdown Card right inside affected room) ──
    const activeHazKey = OPS_META.map((m) => `${m.id}:${state.departments[m.id].activeHazard?.id || ''}`).join('|');
    if (activeHazKey !== lastHazKey) {
      lastHazKey = activeHazKey;
      hazardLayer.textContent = '';
      for (const k of Object.keys(hazardRingRefs)) delete hazardRingRefs[k];

      for (const meta of OPS_META) {
        const h = state.departments[meta.id].activeHazard;
        if (!h) continue;
        const rb = ROOM_BOUNDS[meta.id];
        const hx = rb.x + rb.w - 178;
        const hy = rb.y + rb.h - 62;

        const hg = el('g', { class: 'svg-hazard-btn', role: 'button', tabindex: '0', 'data-testid': `hazard-${meta.id}` }, hazardLayer);
        el('rect', { class: 'svg-hazard-bg', x: hx, y: hy, width: 170, height: 54, rx: 10, fill: '#FFFFFF', stroke: '#B91C1C', 'stroke-width': 2.5 }, hg);
        el('circle', { cx: hx + 26, cy: hy + 27, r: RING_R, fill: 'none', stroke: '#FEE2E2', 'stroke-width': 5 }, hg);
        const rFill = el('circle', {
          cx: hx + 26, cy: hy + 27, r: RING_R, fill: 'none', stroke: '#B91C1C', 'stroke-width': 5,
          'stroke-linecap': 'round',
          'stroke-dasharray': RING_CIRC.toFixed(2),
          'stroke-dashoffset': '0',
          transform: `rotate(-90 ${hx + 26} ${hy + 27})`
        }, hg);
        const rTxt = el('text', { x: hx + 26, y: hy + 30.5, 'text-anchor': 'middle', 'font-size': '10', 'font-weight': '800', fill: '#B91C1C' }, hg);

        const ht = el('text', { x: hx + 50, y: hy + 18, 'font-size': '10', 'font-weight': '800', fill: '#B91C1C' }, hg);
        ht.textContent = h.title.slice(0, 19);
        const hd = el('text', { x: hx + 50, y: hy + 31, 'font-size': '9', 'font-weight': '700', fill: '#334155' }, hg);
        hd.textContent = h.perSecDrain?.cash ? `-${formatMoney(h.perSecDrain.cash)}/s · Tap backup` : 'Tap for backup →';
        el('rect', { x: hx + 50, y: hy + 38, width: 108, height: 6, rx: 3, fill: '#E2E8F0' }, hg);
        const bFill = el('rect', { x: hx + 50, y: hy + 38, width: 0, height: 6, rx: 3, fill: '#047857' }, hg);

        hg.addEventListener('click', (e) => { e.stopPropagation(); callbacks.onHazardClick(meta.id); });
        hazardRingRefs[meta.id] = { rFill, rTxt, bFill };
      }
    }
    // Live countdown & containment bar updates (no DOM recreate!)
    for (const meta of OPS_META) {
      const h = state.departments[meta.id].activeHazard;
      const hr = hazardRingRefs[meta.id];
      if (!h || !hr) continue;
      const frac = Math.max(0, Math.min(1, h.remainingSec / Math.max(1, h.durationSec)));
      hr.rFill.setAttribute('stroke-dashoffset', (RING_CIRC * (1 - frac)).toFixed(2));
      hr.rTxt.textContent = `${Math.ceil(Math.max(0, h.remainingSec))}s`;
      const wf = Math.max(0, Math.min(1, h.workDone / Math.max(1, h.workRequired)));
      hr.bFill.setAttribute('width', (108 * wf).toFixed(1));
    }

    // ── 5. Self-Retiring Onboarding Speech Bubble (centered in clear Main Hallway!) ──
    const cueKey = activeCue ? `${activeCue.id}:${activeCue.room}:${activeCue.text}` : '';
    if (cueKey !== lastCueKey) {
      lastCueKey = cueKey;
      cueLayer.textContent = '';
      if (activeCue) {
        const cw = 436;
        const cx = 460 - cw / 2;
        const cy = 242;
        el('rect', { x: cx, y: cy, width: cw, height: 28, rx: 14, fill: '#1D4ED8', stroke: '#FFFFFF', 'stroke-width': 2 }, cueLayer);
        const ct = el('text', { x: 460, y: cy + 18, 'text-anchor': 'middle', 'font-size': '11', 'font-weight': '700', fill: '#FFFFFF' }, cueLayer);
        ct.textContent = activeCue.text;
      }
    }
  }

  return { update };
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
