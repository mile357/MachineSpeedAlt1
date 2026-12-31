/**
 * Side "Quarterly Board Report" Executive Clipboard + Top-Bar FY26 Profit Timeline (topStrip.js)
 * Right-hand ~28% sidebar (~344px at 1280×800), ALWAYS visible even during overlays.
 * Top bar displays the wide FY26 Profit Roadmap SVG with seasonal surge milestones & event flags.
 * Sidebar displays: Report Header, Cash on Hand + Monthly Profit (+ Runway when < 0),
 * 4 Uniform Room Trait Bars (with live score + increase/decrease rate),
 * Team Chat (with bottom-pinned Red Alerts), and bottom Speed Controls + ••• Menu.
 */

import { STARTING_CASH, ALERT_TIMEOUT_SEC } from '../engine/state.js';
import {
  svgEl,
  setText,
  formatMoney,
  formatTraitRate,
  VITAL_DEFS,
  classifyVital,
  classifyKpi,
  DEPT_NAMES
} from './shared.js';
import { renderTwinCashFlowSvg } from './cashFlowBars.js';

export { formatMoney, formatTraitRate, VITAL_DEFS, classifyVital };

function setAttr(node, name, val) {
  const next = String(val);
  if (node.getAttribute(name) !== next) node.setAttribute(name, next);
}

function formatChatInitials(sender, senderKind, isAlertNotice) {
  if (senderKind === 'agent') return '🤖';
  if (isAlertNotice || senderKind === 'alert') return '◆';
  const parts = String(sender || 'OP').trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0] || ''}${parts[1][0] || ''}`.toUpperCase();
  }
  return (parts[0] || 'OP').slice(0, 2).toUpperCase();
}

const VALID_FLAG_TONES = new Set(['cobalt', 'emerald', 'amber', 'crimson']);
const TONE_PRIORITY = { crimson: 4, amber: 3, cobalt: 2, emerald: 1 };
const MILESTONE_ICONS = ['🐶', '📋', '🛍', '🎄'];

function clampNum(val, min, max) {
  return Math.max(min, Math.min(max, val));
}

function quarterForMonthFloat(x) {
  if (x < 3) return 1;
  if (x < 6) return 2;
  if (x < 9) return 3;
  return 4;
}

function iconTiebreakRank(icon) {
  if (icon === '◆') return 3;
  if (icon === '✦') return 2;
  if (icon === '🔧') return 0;
  return 1;
}

/**
 * Pure zero-DOM helper: split a profit series into contiguous positive (>=0)
 * and negative (<0) segments with exact linear zero-crossing interpolation.
 *
 * @param {Array<{ x: number, val: number }>} points
 * @returns {Array<{ sign: 'positive' | 'negative', points: Array<{ x: number, val: number }> }>}
 */
export function splitProfitSegments(points) {
  if (!Array.isArray(points) || points.length < 2) return [];
  const clean = [];
  for (const p of points) {
    const x = Number(p?.x);
    const val = Number(p?.val);
    if (Number.isFinite(x) && Number.isFinite(val)) {
      clean.push({ x, val });
    }
  }
  if (clean.length < 2) return [];

  const segments = [];
  const pushEdge = (sign, a, b) => {
    const last = segments[segments.length - 1];
    if (last && last.sign === sign) {
      last.points.push({ x: b.x, val: b.val });
    } else {
      segments.push({
        sign,
        points: [
          { x: a.x, val: a.val },
          { x: b.x, val: b.val }
        ]
      });
    }
  };

  for (let i = 0; i < clean.length - 1; i++) {
    const p0 = clean[i];
    const p1 = clean[i + 1];
    const strictCross = (p0.val > 0 && p1.val < 0) || (p0.val < 0 && p1.val > 0);
    if (strictCross) {
      const a0 = Math.abs(p0.val);
      const a1 = Math.abs(p1.val);
      const t = a0 / (a0 + a1);
      const zx = p0.x + (p1.x - p0.x) * t;
      const cross = { x: zx, val: 0 };
      const s0 = p0.val > 0 ? 'positive' : 'negative';
      const s1 = p1.val > 0 ? 'positive' : 'negative';
      pushEdge(s0, p0, cross);
      pushEdge(s1, cross, p1);
    } else {
      const pairSign = (p0.val < 0 || p1.val < 0) ? 'negative' : 'positive';
      pushEdge(pairSign, p0, p1);
    }
  }

  return segments.filter((seg) => seg.points.length >= 2);
}

/**
 * Pure zero-DOM helper: greedily cluster nearby timeline events along X so
 * bottom-rail badges never overlap, picking highest-severity tone & icon.
 *
 * @param {Array<object>} rawEvents
 * @param {(mFloat: number) => number} xForMonth
 * @param {{ minGapPx?: number, minX?: number, maxX?: number }} [opts]
 */
export function clusterTimelineFlags(
  rawEvents,
  xForMonth,
  { minGapPx = 18, minX = 18, maxX = 742 } = {}
) {
  if (!Array.isArray(rawEvents) || rawEvents.length === 0) return [];
  const lo = Number.isFinite(minX) ? minX : 18;
  const hi = Math.max(lo, Number.isFinite(maxX) ? maxX : 742);
  const gap = Math.max(0, Number.isFinite(minGapPx) ? minGapPx : 18);

  const normalized = rawEvents.map((ev, idx) => {
    const x = Number.isFinite(ev?.x)
      ? Number(ev.x)
      : Math.max(0, (Number(ev?.month || 1) - 1) + Number(ev?.monthProgress || 0));
    const tone = VALID_FLAG_TONES.has(ev?.tone) ? ev.tone : 'cobalt';
    const icon = String(ev?.icon || (ev?.kind === 'upgrade' ? '🔧' : ev?.kind === 'blue_option' ? '✦' : '◆'));
    const month = clampNum(Math.round(Number(ev?.month || (Math.floor(x) + 1))), 1, 12);
    const label = String(ev?.label || ev?.kind || 'Event');
    const kind = String(ev?.kind || 'event');
    const id = ev?.id !== undefined && ev?.id !== null ? String(ev.id) : '';
    return { idx, id, x, month, kind, tone, icon, label };
  });

  normalized.sort((a, b) => (a.x - b.x) || (a.idx - b.idx));

  const groups = [];
  for (const item of normalized) {
    const clampedPx = clampNum(xForMonth(item.x), lo, hi);
    const last = groups[groups.length - 1];
    if (!last || (clampedPx - last.anchorPx) >= gap) {
      groups.push({ anchorPx: clampedPx, pxList: [clampedPx], items: [item] });
    } else {
      last.pxList.push(clampedPx);
      last.items.push(item);
    }
  }

  const clusters = groups.map((g) => {
    const count = g.items.length;
    const rawX = g.items.reduce((sum, e) => sum + e.x, 0) / count;
    const meanPx = g.pxList.reduce((sum, p) => sum + p, 0) / count;
    const fx = clampNum(meanPx, lo, hi);

    let winner = g.items[0];
    for (let i = 1; i < g.items.length; i++) {
      const cand = g.items[i];
      const tDiff = (TONE_PRIORITY[cand.tone] || 0) - (TONE_PRIORITY[winner.tone] || 0);
      if (tDiff > 0) {
        winner = cand;
      } else if (tDiff === 0) {
        const iDiff = iconTiebreakRank(cand.icon) - iconTiebreakRank(winner.icon);
        if (iDiff > 0) winner = cand;
      }
    }

    const key = `ev:${g.items.map((e) => e.id || `${e.month}:${e.kind}:${e.x.toFixed(2)}`).join(',')}`;
    const events = g.items.map(({ id, month, x, kind, tone, icon, label }) => ({
      id,
      month,
      x,
      kind,
      tone,
      icon,
      label
    }));

    return {
      key,
      rawX,
      fx,
      quarter: quarterForMonthFloat(rawX),
      tone: winner.tone,
      icon: winner.icon,
      count,
      badgeText: count > 1 ? `${winner.icon}${count}` : winner.icon,
      events
    };
  });

  // Nudge consecutive cluster centers apart cleanly within [lo, hi]
  if (gap > 0 && clusters.length > 1) {
    for (let i = 1; i < clusters.length; i++) {
      if (clusters[i].fx - clusters[i - 1].fx < gap) {
        clusters[i].fx = Math.min(hi, clusters[i - 1].fx + gap);
      }
    }
    for (let i = clusters.length - 2; i >= 0; i--) {
      if (clusters[i + 1].fx - clusters[i].fx < gap) {
        clusters[i].fx = Math.max(lo, clusters[i + 1].fx - gap);
      }
    }
  }

  return clusters;
}

/**
 * Pure zero-DOM helper: unify top-rail milestones and bottom-rail event clusters
 * into non-overlapping full-height (y=0, height=vbH) hit columns with midpoint
 * horizontal partitioning so touch targets hit >= 44x60px whenever spacing permits.
 * When a milestone and event cluster share a month or sit within mergeGapPx,
 * they combine into ONE full-height hit column whose popover shows both sections.
 *
 * @param {Array<object>} milestones
 * @param {Array<object>} clusters
 * @param {(mFloat: number) => number} xForMonth
 * @param {{ vbW?: number, vbH?: number, maxHitW?: number, mergeGapPx?: number }} [opts]
 */
export function buildTimelineHitColumns(
  milestones,
  clusters,
  xForMonth,
  { vbW = 760, vbH = 60, maxHitW = 44, mergeGapPx = 22 } = {}
) {
  const width = Math.max(100, Number.isFinite(vbW) ? vbW : 760);
  const height = Math.max(44, Number.isFinite(vbH) ? vbH : 60);
  const targetW = Math.max(24, Number.isFinite(maxHitW) ? maxHitW : 44);
  const mergeGap = Math.max(0, Number.isFinite(mergeGapPx) ? mergeGapPx : 22);

  const msEntries = (Array.isArray(milestones) ? milestones : []).map((ms) => {
    const month = clampNum(Math.round(Number(ms?.month || 1)), 1, 12);
    const mx = clampNum(xForMonth(month - 0.5), 0, width);
    const quarter = ms?.quarter || quarterForMonthFloat(month - 0.5);
    return {
      ms,
      month,
      mx,
      quarter,
      clusters: []
    };
  });

  const standaloneClusters = [];
  const clusterList = Array.isArray(clusters) ? clusters : [];
  for (let idx = 0; idx < clusterList.length; idx++) {
    const cluster = clusterList[idx];
    if (!cluster) continue;
    const fx = clampNum(Number(cluster.fx ?? 0), 0, width);
    const evMonths = Array.isArray(cluster.events) ? cluster.events.map((e) => Number(e.month)) : [];

    let bestMs = null;
    let bestDist = Infinity;
    for (const m of msEntries) {
      const sameMonth = evMonths.includes(m.month);
      const dist = Math.abs(fx - m.mx);
      if ((sameMonth || dist <= mergeGap) && dist < bestDist) {
        bestDist = dist;
        bestMs = m;
      }
    }

    if (bestMs) {
      bestMs.clusters.push({ cluster, clusterIdx: idx });
    } else {
      standaloneClusters.push({ cluster, clusterIdx: idx, fx });
    }
  }

  const rawCols = [];
  for (const m of msEntries) {
    const fxs = m.clusters.map((c) => clampNum(Number(c.cluster.fx ?? m.mx), 0, width));
    const spanMin = Math.min(m.mx, ...fxs);
    const spanMax = Math.max(m.mx, ...fxs);
    const cx = (spanMin + spanMax) / 2;
    const events = m.clusters
      .flatMap((c) => (Array.isArray(c.cluster.events) ? c.cluster.events : []))
      .slice()
      .sort((a, b) => (Number(a.x ?? 0) - Number(b.x ?? 0)));
    rawCols.push({
      type: m.clusters.length > 0 ? 'combined' : 'milestone',
      key: `ms:${m.month}`,
      testId: `timeline-ms-${m.month}`,
      quarter: m.quarter,
      milestone: m.ms,
      mx: m.mx,
      clusters: m.clusters,
      events,
      spanMin,
      spanMax,
      cx
    });
  }

  for (const sc of standaloneClusters) {
    rawCols.push({
      type: 'cluster',
      key: sc.cluster.key,
      testId: `timeline-flag-${sc.clusterIdx}`,
      quarter: sc.cluster.quarter || 1,
      milestone: null,
      mx: null,
      clusters: [{ cluster: sc.cluster, clusterIdx: sc.clusterIdx }],
      events: Array.isArray(sc.cluster.events) ? sc.cluster.events : [],
      spanMin: sc.fx,
      spanMax: sc.fx,
      cx: sc.fx
    });
  }

  rawCols.sort((a, b) => (a.cx - b.cx) || (a.spanMin - b.spanMin));

  const n = rawCols.length;
  const bounds = new Array(n + 1);
  bounds[0] = 0;
  bounds[n] = width;
  for (let i = 1; i < n; i++) {
    const prev = rawCols[i - 1];
    const curr = rawCols[i];
    const mid = prev.spanMax <= curr.spanMin
      ? (prev.spanMax + curr.spanMin) / 2
      : (prev.cx + curr.cx) / 2;
    bounds[i] = clampNum(mid, bounds[i - 1], width);
  }

  return rawCols.map((col, i) => {
    const leftBound = bounds[i];
    const rightBound = bounds[i + 1];
    const corridorW = Math.max(0, rightBound - leftBound);
    const contentSpan = Math.max(0, col.spanMax - col.spanMin);
    const desiredW = Math.max(targetW, contentSpan + 18);
    const hitW = Math.min(corridorW, desiredW);
    const hitX = corridorW <= hitW
      ? leftBound
      : clampNum(col.cx - hitW / 2, leftBound, rightBound - hitW);

    return {
      ...col,
      leftBound,
      rightBound,
      hitX,
      hitY: 0,
      hitW,
      hitH: height
    };
  });
}

export function createQuarterlyReport({
  sidebarEl,
  timelineHostEl = null,
  timelinePopoverEl = null,
  brandEl = null,
  menuEl,
  menuBtnEl = null,
  fiscalCalendar,
  callbacks
}) {
  sidebarEl.textContent = '';

  // ── 1. Clipboard Header ──
  const header = document.createElement('div');
  header.className = 'sb-header';
  const titleWrap = document.createElement('div');
  titleWrap.className = 'sb-title-wrap';
  const eyebrow = document.createElement('span');
  eyebrow.className = 'sb-eyebrow';
  eyebrow.textContent = 'AI Pets Co. · Q1 FY26 Report';
  const title = document.createElement('h1');
  title.className = 'sb-title';
  title.textContent = 'Quarterly Report';
  const period = document.createElement('span');
  period.className = 'sb-period tabular';
  period.textContent = 'Month 1 · Jan · FY26';
  titleWrap.append(eyebrow, title, period);

  // Global ••• trigger lives outside inert sidebar/stage/overlays (#global-menu-btn)
  const menuBtn = menuBtnEl || document.getElementById('global-menu-btn');
  if (menuBtn) {
    menuBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      callbacks.onToggleMenu();
      if (e.detail > 0 && typeof menuBtn.blur === 'function') menuBtn.blur();
    });
  }
  header.append(titleWrap);

  // ── 2. Cash on Hand & Monthly Profit Card ──
  const treasuryCard = document.createElement('div');
  treasuryCard.className = 'sb-card';
  treasuryCard.setAttribute('data-tour-target', 'treasury');
  const tLabel = document.createElement('div');
  tLabel.className = 'sb-card-label';
  const tTitle = document.createElement('span');
  tTitle.textContent = 'Cash on Hand';
  const revOutEl = document.createElement('span');
  revOutEl.className = 'cf-rev-out tabular';
  revOutEl.setAttribute('data-testid', 'treasury-rev-out');
  revOutEl.textContent = 'Rev $0 · Out $0';
  tLabel.append(tTitle, revOutEl);

  const cashRow = document.createElement('div');
  cashRow.className = 'cash-row';
  const cashEl = document.createElement('span');
  cashEl.className = 'treasury-cash tabular';
  cashEl.setAttribute('data-testid', 'treasury-cash');
  cashEl.textContent = formatMoney(STARTING_CASH, { compact: true });
  const burnEl = document.createElement('span');
  burnEl.className = 'burn-badge tabular is-positive';
  burnEl.setAttribute('data-testid', 'treasury-burn');
  burnEl.textContent = '+$0/mo';
  cashRow.append(cashEl, burnEl);

  const cfBarsHost = document.createElement('div');
  cfBarsHost.className = 'cf-bars-host';
  cfBarsHost.setAttribute('data-testid', 'treasury-cashflow-bars');

  const costMini = document.createElement('div');
  costMini.className = 'cost-mini cf-legend-row tabular';

  function makeLegendItem(key, labelText, extraCls = '') {
    const item = document.createElement('span');
    item.className = `cf-legend-item${extraCls ? ` ${extraCls}` : ''}`;
    const swatch = document.createElement('span');
    swatch.className = `cf-swatch is-${key}`;
    swatch.setAttribute('aria-hidden', 'true');
    item.append(swatch, document.createTextNode(labelText));
    return item;
  }

  costMini.append(
    makeLegendItem('people', 'Pay $0'),
    makeLegendItem('ai', 'AI $0'),
    makeLegendItem('tech', 'Tech $0')
  );

  const runwayEl = document.createElement('span');
  runwayEl.className = 'runway-pill tabular hidden';
  runwayEl.setAttribute('data-testid', 'runway-pill');

  const previewEl = document.createElement('span');
  previewEl.className = 'preview-delta tabular hidden';
  previewEl.setAttribute('data-testid', 'preview-delta');

  treasuryCard.append(tLabel, cashRow, cfBarsHost, costMini, runwayEl, previewEl);

  // ── Wide Top-Bar FY26 Profit Timeline SVG (1:1 aspect synced via ResizeObserver) ──
  const months = fiscalCalendar?.months || [];
  const targets = months.map((m) => m.targetProfit || 0);
  const maxTarget = Math.max(90000, ...targets);
  const minVal = -40000;
  const maxVal = maxTarget * 1.18;

  const VB_H = 60;
  const PAD_L = 22;
  const PAD_R = 10;
  const PAD_T = 16;
  const BASELINE_Y = 42;
  const PLOT_H = BASELINE_Y - PAD_T;
  const CHIP_Y = 45;
  const CHIP_H = 13;

  let vbW = 760;
  if (timelineHostEl && timelineHostEl.clientWidth > 0) {
    vbW = Math.max(240, Math.round(timelineHostEl.clientWidth));
  }

  const xForMonth = (mFloat) => PAD_L + (Math.max(0, Math.min(12, mFloat)) / 12) * Math.max(10, vbW - PAD_L - PAD_R);
  const yForVal = (v) => {
    const clamped = Math.max(minVal, Math.min(maxVal, v));
    return PAD_T + (1 - (clamped - minVal) / (maxVal - minVal)) * PLOT_H;
  };
  const zeroY = yForVal(0);

  let sparkSvg = null;
  let staticLayer = null;
  let flagStemsLayer = null;
  let actualLayer = null;
  let flagsLayer = null;
  let columnsLayer = null;
  let playheadLine = null;
  let playheadDot = null;
  let lastActualKey = '';
  let lastFlagsKey = '';
  let lastTimelineState = null;
  let lastIsGameplayPaused = false;
  let lastTimelineSeed = null;
  let activePopoverKey = null;
  let timelinePopoverTrigger = null;
  const columnNodeMap = new Map();

  const milestones = [];
  for (const icon of MILESTONE_ICONS) {
    const found = months.find((m) => m.milestoneIcon === icon);
    if (found) milestones.push(found);
  }

  function syncActiveMarkerClasses() {
    for (const [key, node] of columnNodeMap.entries()) {
      const isActive = key === activePopoverKey;
      node.classList.toggle('is-active', isActive);
      setAttr(node, 'aria-expanded', String(isActive));
    }
  }

  function closeTimelinePopover({ restoreFocus = false } = {}) {
    const prevKey = activePopoverKey;
    const wasOpen = Boolean(prevKey) || Boolean(timelinePopoverEl && !timelinePopoverEl.classList.contains('hidden'));
    const trigger = timelinePopoverTrigger;
    activePopoverKey = null;
    timelinePopoverTrigger = null;
    if (timelinePopoverEl) {
      timelinePopoverEl.classList.add('hidden');
      timelinePopoverEl.classList.remove('align-q1', 'align-q2', 'align-q3', 'align-q4');
    }
    if (wasOpen) {
      syncActiveMarkerClasses();
      if (restoreFocus) {
        const target = (trigger && trigger.isConnected)
          ? trigger
          : (prevKey ? columnNodeMap.get(prevKey) : null);
        if (target && target.isConnected && typeof target.focus === 'function') {
          target.focus({ preventScroll: true });
        }
      }
    }
  }

  function isTimelinePopoverOpen() {
    return Boolean(activePopoverKey && timelinePopoverEl && !timelinePopoverEl.classList.contains('hidden'));
  }

  function appendMilestonePopoverBody(ms) {
    const surgeDepts = Array.isArray(ms.surgeDepartments) ? ms.surgeDepartments : [];
    if (surgeDepts.length > 0) {
      const deptNames = surgeDepts.map((d) => DEPT_NAMES[d] || d).join(', ');
      const deptsEl = document.createElement('div');
      deptsEl.className = 'timeline-popover-depts';
      deptsEl.textContent = `Surge: ${deptNames}`;
      timelinePopoverEl.appendChild(deptsEl);
    }
    if (ms.boardNote) {
      const noteEl = document.createElement('div');
      noteEl.className = 'timeline-popover-note';
      noteEl.textContent = String(ms.boardNote);
      timelinePopoverEl.appendChild(noteEl);
    }
  }

  function appendEventsPopoverBody(events, { showSectionLabel = false } = {}) {
    if (!Array.isArray(events) || events.length === 0) return;
    if (showSectionLabel) {
      const evMonths = events.map((e) => e.month);
      const minM = Math.min(...evMonths);
      const maxM = Math.max(...evMonths);
      const secLbl = document.createElement('div');
      secLbl.className = 'timeline-popover-section-label tabular';
      secLbl.setAttribute('data-testid', 'timeline-popover-events-heading');
      secLbl.textContent = events.length === 1
        ? `Event · M${minM}`
        : `${events.length} Events · M${minM}${maxM > minM ? `–M${maxM}` : ''}`;
      timelinePopoverEl.appendChild(secLbl);
    }

    const list = document.createElement('div');
    list.className = 'timeline-popover-list';
    for (const ev of events) {
      const item = document.createElement('div');
      item.className = 'timeline-popover-item';
      const badge = document.createElement('span');
      badge.className = `timeline-popover-badge is-${ev.tone}`;
      badge.setAttribute('aria-hidden', 'true');
      badge.textContent = ev.icon;
      const mEl = document.createElement('span');
      mEl.className = 'timeline-popover-month tabular';
      mEl.textContent = `M${ev.month}`;
      const lEl = document.createElement('span');
      lEl.className = 'timeline-popover-label';
      lEl.textContent = ev.label;
      item.append(badge, mEl, lEl);
      list.appendChild(item);
    }
    timelinePopoverEl.appendChild(list);
  }

  function renderTimelinePopover(marker, { focusClose = true } = {}) {
    if (!timelinePopoverEl || !marker) return;
    timelinePopoverEl.textContent = '';

    const head = document.createElement('div');
    head.className = 'timeline-popover-head';
    const titleEl = document.createElement('div');
    titleEl.className = 'timeline-popover-title';
    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'timeline-popover-close';
    closeBtn.textContent = '✕';
    closeBtn.setAttribute('aria-label', 'Close timeline details');
    closeBtn.setAttribute('data-testid', 'timeline-popover-close');
    closeBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      closeTimelinePopover({ restoreFocus: true });
    });
    head.append(titleEl, closeBtn);
    timelinePopoverEl.appendChild(head);

    if (marker.type === 'milestone' || marker.type === 'combined') {
      const ms = marker.ms;
      const msTitle = ms.milestoneLabel || ms.label || 'Milestone';
      const iconText = ms.milestoneIcon === '🛍' ? '🛍\uFE0F' : (ms.milestoneIcon || '');
      titleEl.textContent = `${iconText ? `${iconText} ` : ''}M${ms.month} · ${msTitle}`;
      appendMilestonePopoverBody(ms);
      if (marker.type === 'combined' && Array.isArray(marker.events) && marker.events.length > 0) {
        appendEventsPopoverBody(marker.events, { showSectionLabel: true });
      }
    } else if (marker.type === 'cluster') {
      const events = marker.events || marker.cluster?.events || [];
      const evMonths = events.map((e) => e.month);
      const minM = evMonths.length ? Math.min(...evMonths) : 1;
      const maxM = evMonths.length ? Math.max(...evMonths) : minM;
      titleEl.textContent = events.length === 1
        ? `Month ${minM} Event`
        : `${events.length} Events · M${minM}${maxM > minM ? `–M${maxM}` : ''}`;
      appendEventsPopoverBody(events, { showSectionLabel: false });
    }

    const q = marker.quarter || 1;
    timelinePopoverEl.classList.remove('hidden');
    timelinePopoverEl.classList.toggle('align-q1', q === 1);
    timelinePopoverEl.classList.toggle('align-q2', q === 2);
    timelinePopoverEl.classList.toggle('align-q3', q === 3);
    timelinePopoverEl.classList.toggle('align-q4', q === 4);

    if (focusClose && typeof closeBtn.focus === 'function') {
      closeBtn.focus({ preventScroll: true });
    }
  }

  function togglePopoverMarker(marker, triggerEl = null) {
    if (!marker) return;
    if (activePopoverKey === marker.key && isTimelinePopoverOpen()) {
      closeTimelinePopover({ restoreFocus: true });
      return;
    }
    timelinePopoverTrigger = triggerEl || (document.activeElement && document.activeElement !== document.body ? document.activeElement : null);
    activePopoverKey = marker.key;
    renderTimelinePopover(marker, { focusClose: true });
    syncActiveMarkerClasses();
  }

  function bindHitTargetActivation(node, marker) {
    node.addEventListener('click', (e) => {
      e.stopPropagation();
      togglePopoverMarker(marker, node);
    });
    node.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        e.stopPropagation();
        togglePopoverMarker(marker, node);
      }
    });
  }

  if (timelinePopoverEl) {
    timelinePopoverEl.addEventListener('click', (e) => {
      e.stopPropagation();
    });
  }

  function rebuildTimelineStatic() {
    if (!sparkSvg || !staticLayer) return;
    setAttr(sparkSvg, 'viewBox', `0 0 ${vbW} ${VB_H}`);
    staticLayer.textContent = '';

    // Single inline top-left legend (flows natively across fonts and clears M4 🐶 cleanly)
    const legend = svgEl('text', { class: 'spark-legend', x: 10, y: 10.5 }, staticLayer);
    const legendTitle = svgEl('tspan', { class: 'spark-legend-title' }, legend);
    legendTitle.textContent = 'FY26 Profit';
    const legendItem = svgEl('tspan', { dx: 8, class: 'spark-legend-item' }, legend);
    legendItem.textContent = '⋯ Target  ─ Actual';

    // Horizontal zero-profit reference line + crisp $0 axis label on left gutter
    svgEl('line', { class: 'spark-zero', x1: PAD_L, y1: zeroY, x2: vbW - PAD_R, y2: zeroY }, staticLayer);
    const zeroLbl = svgEl('text', {
      class: 'spark-zero-label tabular',
      x: String(PAD_L - 3),
      y: (zeroY + 2.8).toFixed(1),
      'text-anchor': 'end'
    }, staticLayer);
    zeroLbl.textContent = '$0';

    // Faint monthly ticks (months 1..11 non-quarter boundaries)
    for (let m = 1; m < 12; m++) {
      if (m % 3 === 0) continue;
      const mx = xForMonth(m);
      svgEl('line', { class: 'spark-gridline', x1: mx, y1: PAD_T, x2: mx, y2: BASELINE_Y }, staticLayer);
    }

    // Stronger quarter vertical dividers + subtle Q1..Q4 labels
    for (let q = 0; q < 4; q++) {
      const qx = xForMonth(q * 3);
      svgEl('line', { class: 'spark-q-divider', x1: qx, y1: PAD_T - 2, x2: qx, y2: BASELINE_Y }, staticLayer);
      const lbl = svgEl('text', { class: 'spark-q-label', x: qx + 4, y: PAD_T + 7 }, staticLayer);
      lbl.textContent = `Q${q + 1}`;
    }
    svgEl('line', { class: 'spark-q-divider', x1: xForMonth(12), y1: PAD_T - 2, x2: xForMonth(12), y2: BASELINE_Y }, staticLayer);

    // Dashed target curve
    const targetPts = [`${xForMonth(0).toFixed(1)},${yForVal((targets[0] || 12000) * 0.7).toFixed(1)}`];
    for (let i = 0; i < months.length; i++) {
      targetPts.push(`${xForMonth(i + 1).toFixed(1)},${yForVal(targets[i]).toFixed(1)}`);
    }
    svgEl('polyline', { class: 'spark-target-line', points: targetPts.join(' ') }, staticLayer);

    lastActualKey = '';
    lastFlagsKey = '';
  }

  function renderTimelineDynamic(state, isGameplayPaused = false) {
    if (!sparkSvg || !actualLayer || !flagStemsLayer || !columnsLayer || !playheadLine || !playheadDot || !state) return;

    const t = state.treasury || {};
    const flow = Math.round(t.effectiveNetMonthlyCashFlow ?? t.netMonthlyCashFlow ?? 0);
    const history = state.boardHistory || [];
    const mp = clampNum(Number(state.monthProgress || 0), 0, 1);
    const curX = (state.month - 1) + mp;
    const curProfit = t.monthActualProfit !== undefined && state.phase !== 'title' && state.phase !== 'kickoff'
      ? Number(t.monthActualProfit) + flow * (1 - mp)
      : flow;

    const rawPts = [];
    if (history.length > 0) {
      rawPts.push({ x: 0, val: Number(history[0].actualProfit || 0) * 0.7 });
      for (const h of history) {
        rawPts.push({ x: Number(h.month), val: Number(h.actualProfit || 0) });
      }
    } else if (state.elapsedSec > 0) {
      rawPts.push({ x: 0, val: curProfit });
    }
    if (state.phase !== 'title' && state.phase !== 'kickoff') {
      rawPts.push({ x: curX, val: curProfit });
    }

    const segments = splitProfitSegments(rawPts);
    const actualKey = `${vbW}|${segments.map((seg) => `${seg.sign}:${seg.points.map((p) => `${xForMonth(p.x).toFixed(1)},${yForVal(p.val).toFixed(1)}`).join(' ')}`).join('|')}`;
    if (actualKey !== lastActualKey) {
      lastActualKey = actualKey;
      actualLayer.textContent = '';
      for (const seg of segments) {
        const ptsAttr = seg.points.map((p) => `${xForMonth(p.x).toFixed(1)},${yForVal(p.val).toFixed(1)}`).join(' ');
        svgEl('polyline', {
          class: `spark-actual-seg is-${seg.sign}`,
          points: ptsAttr
        }, actualLayer);
      }
    }

    // Unified full-height (44x60px) hit columns for milestones, clustered event chips, and combined columns
    const rawEvents = Array.isArray(state.timelineEvents) ? state.timelineEvents : [];
    const flagsKey = `${vbW}|${rawEvents.map((ev) => `${ev.id || ''}:${Number(ev.x ?? 0).toFixed(2)}:${ev.month || 1}:${ev.kind || ''}:${ev.tone || ''}:${ev.icon || ''}:${ev.label || ''}`).join('|')}`;
    if (flagsKey !== lastFlagsKey) {
      lastFlagsKey = flagsKey;
      flagStemsLayer.textContent = '';
      columnsLayer.textContent = '';
      columnNodeMap.clear();

      const minX = PAD_L + 11;
      const maxX = Math.max(minX, vbW - PAD_R - 11);
      const clusters = clusterTimelineFlags(rawEvents, xForMonth, { minGapPx: 18, minX, maxX });
      const columns = buildTimelineHitColumns(milestones, clusters, xForMonth, {
        vbW,
        vbH: VB_H,
        maxHitW: 44,
        mergeGapPx: 22
      });

      let refreshedActiveMarker = null;

      for (const col of columns) {
        // Render background hairlines behind actualLayer
        for (const { cluster } of col.clusters) {
          svgEl('line', {
            class: `spark-flag-stem is-${cluster.tone}`,
            x1: cluster.fx.toFixed(1),
            y1: String(PAD_T),
            x2: cluster.fx.toFixed(1),
            y2: String(CHIP_Y)
          }, flagStemsLayer);
        }

        const isActive = activePopoverKey === col.key;
        const ms = col.milestone;
        const msLabel = ms ? (ms.milestoneLabel || ms.label || 'Milestone') : '';
        const evTipText = col.events.map((e) => `M${e.month}: ${e.label}`).join(' · ');

        let tipText = '';
        let ariaText = '';
        let btnClasses = 'spark-hit-target';
        if (col.type === 'combined') {
          btnClasses += ' spark-milestone-btn spark-flag is-combined';
          tipText = `M${ms.month} · ${msLabel} · ${evTipText}`;
          ariaText = `Month ${ms.month} milestone: ${msLabel}; ${col.events.length} timeline ${col.events.length === 1 ? 'event' : 'events'}: ${evTipText}`;
        } else if (col.type === 'milestone') {
          btnClasses += ' spark-milestone-btn';
          tipText = `M${ms.month} · ${msLabel}`;
          ariaText = `Month ${ms.month} milestone: ${msLabel}`;
        } else {
          btnClasses += ' spark-flag';
          tipText = evTipText;
          ariaText = col.events.length > 1 ? `${col.events.length} timeline events: ${evTipText}` : evTipText;
        }
        if (isActive) btnClasses += ' is-active';

        const colG = svgEl('g', {
          class: btnClasses,
          role: 'button',
          tabindex: '0',
          'data-testid': col.testId,
          'aria-label': ariaText,
          'aria-expanded': String(isActive)
        }, columnsLayer);

        const tip = svgEl('title', {}, colG);
        tip.textContent = tipText;

        svgEl('rect', {
          class: 'spark-hit-rect',
          x: col.hitX.toFixed(1),
          y: '0',
          width: col.hitW.toFixed(1),
          height: String(VB_H)
        }, colG);

        if (ms) {
          const ic = svgEl('text', {
            class: 'spark-milestone',
            x: col.mx.toFixed(1),
            y: '11',
            'text-anchor': 'middle'
          }, colG);
          ic.textContent = ms.milestoneIcon === '🛍' ? '🛍\uFE0F' : ms.milestoneIcon;
        }

        for (const { cluster, clusterIdx } of col.clusters) {
          const fx = cluster.fx;
          const chipW = cluster.count > 1 ? 22 : 16;
          const chipHost = col.type === 'combined'
            ? svgEl('g', { 'data-testid': `timeline-flag-${clusterIdx}` }, colG)
            : colG;

          svgEl('rect', {
            class: `spark-flag-bg is-${cluster.tone}`,
            x: (fx - chipW / 2).toFixed(1),
            y: String(CHIP_Y),
            width: String(chipW),
            height: String(CHIP_H),
            rx: '3.5'
          }, chipHost);

          const iconEl = svgEl('text', {
            class: `spark-flag-icon is-${cluster.tone}`,
            x: fx.toFixed(1),
            y: (CHIP_Y + 9.6).toFixed(1),
            'text-anchor': 'middle'
          }, chipHost);
          iconEl.textContent = cluster.badgeText;
        }

        const marker = col.type === 'combined'
          ? { type: 'combined', key: col.key, quarter: col.quarter, ms, events: col.events }
          : col.type === 'milestone'
            ? { type: 'milestone', key: col.key, quarter: col.quarter, ms }
            : { type: 'cluster', key: col.key, quarter: col.quarter, cluster: col.clusters[0].cluster, events: col.events };

        bindHitTargetActivation(colG, marker);
        columnNodeMap.set(col.key, colG);
        if (isActive && isTimelinePopoverOpen()) {
          refreshedActiveMarker = marker;
        }
      }

      if (refreshedActiveMarker) {
        renderTimelinePopover(refreshedActiveMarker, { focusClose: false });
      }
    }

    const px = xForMonth(curX).toFixed(1);
    const py = yForVal(curProfit).toFixed(1);
    setAttr(playheadLine, 'x1', px);
    setAttr(playheadLine, 'x2', px);
    setAttr(playheadDot, 'cx', px);
    setAttr(playheadDot, 'cy', py);
    playheadDot.classList.toggle('is-paused', Boolean(isGameplayPaused));
    playheadDot.classList.toggle('is-negative', !isGameplayPaused && curProfit < 0);
  }

  if (timelineHostEl) {
    timelineHostEl.textContent = '';
    sparkSvg = svgEl('svg', {
      class: 'sparkline-svg',
      viewBox: `0 0 ${vbW} ${VB_H}`,
      preserveAspectRatio: 'xMidYMid meet',
      role: 'img',
      'aria-label': 'FY26 board profit trajectory chart'
    });
    // Strict Z-order so profit line is 100% unobstructed:
    // 1. staticLayer -> 2. flagStemsLayer -> 3. actualLayer -> 4. playhead -> 5. flagsLayer
    staticLayer = svgEl('g', { class: 'spark-static-layer' }, sparkSvg);
    flagStemsLayer = svgEl('g', { class: 'spark-flag-stems-layer' }, sparkSvg);
    actualLayer = svgEl('g', { class: 'spark-actual-layer' }, sparkSvg);
    playheadLine = svgEl('line', { class: 'spark-playhead', x1: PAD_L, y1: PAD_T - 2, x2: PAD_L, y2: BASELINE_Y }, sparkSvg);
    playheadDot = svgEl('circle', { class: 'spark-playhead-dot', cx: PAD_L, cy: zeroY, r: 4 }, sparkSvg);
    flagsLayer = svgEl('g', { class: 'spark-flags-layer' }, sparkSvg);
    columnsLayer = svgEl('g', { class: 'spark-columns-layer' }, flagsLayer);
    rebuildTimelineStatic();
    timelineHostEl.appendChild(sparkSvg);

    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver((entries) => {
        const entry = entries[0];
        const nextW = Math.round(entry?.contentRect?.width || timelineHostEl.clientWidth || 0);
        if (nextW > 0) {
          const clampedW = Math.max(240, nextW);
          if (clampedW !== vbW) {
            vbW = clampedW;
            rebuildTimelineStatic();
            if (lastTimelineState) renderTimelineDynamic(lastTimelineState, lastIsGameplayPaused);
          }
        }
      });
      ro.observe(timelineHostEl);
    }
  }

  // ── 4. Four Uniform Department Health Bars (Score + Live Increase/Decrease Rate) ──
  const vitalsCard = document.createElement('div');
  vitalsCard.className = 'sb-card';
  vitalsCard.setAttribute('data-tour-target', 'vitals');
  const vLabel = document.createElement('div');
  vLabel.className = 'sb-card-label';
  const vLeft = document.createElement('span');
  vLeft.textContent = 'Department Health';
  const vRight = document.createElement('span');
  vRight.textContent = 'Score · Rate/mo';
  vLabel.append(vLeft, vRight);

  const vitalsList = document.createElement('div');
  vitalsList.className = 'vitals-list';
  const vitalRefs = {};
  for (const def of VITAL_DEFS) {
    const row = document.createElement('div');
    row.className = 'vital-row tabular';
    row.setAttribute('data-testid', `vital-${def.key}`);
    const lbl = document.createElement('span');
    lbl.className = 'vital-label';
    lbl.textContent = def.label;
    const svg = svgEl('svg', { class: 'vital-svg', viewBox: '0 0 100 9', preserveAspectRatio: 'none', 'aria-hidden': 'true' });
    svgEl('rect', { class: 'vital-bg', x: 0, y: 0, width: 100, height: 9, rx: 4.5 }, svg);
    const fill = svgEl('rect', { class: 'vital-fill is-good', x: 0, y: 0, width: 55, height: 9, rx: 4.5 }, svg);
    const glyph = document.createElement('span');
    glyph.className = 'vital-glyph is-good';
    glyph.setAttribute('aria-hidden', 'true');
    glyph.setAttribute('data-testid', `vital-glyph-${def.key}`);
    glyph.textContent = '●';
    const val = document.createElement('span');
    val.className = 'vital-val';
    val.textContent = '—';
    const rate = document.createElement('span');
    rate.className = 'vital-rate is-flat';
    rate.setAttribute('data-testid', `vital-rate-${def.key}`);
    rate.textContent = '— 0.0';
    row.append(lbl, svg, glyph, val, rate);
    vitalsList.appendChild(row);
    vitalRefs[def.key] = { def, fill, glyph, val, rate };
  }
  vitalsCard.append(vLabel, vitalsList);

  // ── 4. Team Chat (Chronological Stream + Bottom-Pinned Red Alerts) ──
  const memoCard = document.createElement('div');
  memoCard.className = 'sb-card memo-card';
  memoCard.setAttribute('data-tour-target', 'chat');
  const mLabel = document.createElement('div');
  mLabel.className = 'sb-card-label';
  const mTitle = document.createElement('span');
  mTitle.setAttribute('data-testid', 'team-chat-title');
  mTitle.textContent = 'Team Chat';
  const mAlertBadge = document.createElement('span');
  mAlertBadge.className = 'alert-count-badge tabular hidden';
  mAlertBadge.setAttribute('data-testid', 'alert-count-badge');
  mLabel.append(mTitle, mAlertBadge);

  const feedBody = document.createElement('div');
  feedBody.className = 'feed-body';
  feedBody.setAttribute('aria-live', 'polite');
  const memoList = document.createElement('div');
  memoList.className = 'chat-list';
  memoList.setAttribute('data-testid', 'team-chat-list');
  feedBody.append(memoList);

  const alertsList = document.createElement('div');
  alertsList.className = 'alerts-list is-bottom-pinned hidden';
  alertsList.setAttribute('data-testid', 'pending-alerts-list');
  alertsList.setAttribute('aria-live', 'assertive');
  alertsList.setAttribute('aria-atomic', 'false');
  memoCard.append(mLabel, feedBody, alertsList);

  // ── 7. Unified Bottom Speed Dock (Paused Status Cap + >=48px Speed Controls) ──
  const speedDock = document.createElement('div');
  speedDock.className = 'speed-dock';

  const pauseCapEl = document.createElement('div');
  pauseCapEl.id = 'planning-bar';
  pauseCapEl.className = 'speed-pause-cap hidden';
  pauseCapEl.setAttribute('role', 'status');
  pauseCapEl.setAttribute('aria-live', 'polite');

  const cluster = document.createElement('div');
  cluster.className = 'speed-cluster';
  cluster.setAttribute('data-tour-target', 'speed');
  cluster.setAttribute('role', 'group');
  cluster.setAttribute('aria-label', 'Simulation speed');

  const btnPause = makeSpeedBtn('⏸ Pause', 'Space', 'speed-btn is-pause', () => callbacks.onSetSpeed(0));
  const btnPauseText = btnPause.firstChild;
  const btnPauseHint = btnPause.lastChild;
  const btn1x = makeSpeedBtn('▶ 1x', '1', 'speed-btn', () => callbacks.onSetSpeed(1));
  const btn1xHint = btn1x.lastChild;
  const btn2x = makeSpeedBtn('▶▶ 2x', '2', 'speed-btn', () => callbacks.onSetSpeed(2));
  const btn2xHint = btn2x.lastChild;
  btnPause.setAttribute('data-testid', 'btn-pause');
  btn1x.setAttribute('data-testid', 'btn-speed-1');
  btn2x.setAttribute('data-testid', 'btn-speed-2');
  cluster.append(btnPause, btn1x, btn2x);
  speedDock.append(pauseCapEl, cluster);

  sidebarEl.append(header, treasuryCard, vitalsCard, memoCard, speedDock);

  let lastCashFlowKey = '';
  let lastCostMiniKey = '';
  let lastMemoKey = '';
  let lastAlertsCount = 0;
  let lastMenuKey = '';
  let lastBrandKey = '';
  let lastPauseCapKey = '';
  const alertNodeCache = new Map();

  function makeSpeedBtn(label, kbdHint, cls, onClick) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = cls;
    b.setAttribute('aria-pressed', 'false');
    const txt = document.createElement('span');
    txt.textContent = label;
    const hint = document.createElement('span');
    hint.className = 'kbd-hint';
    hint.textContent = `(${kbdHint})`;
    b.append(txt, hint);
    b.addEventListener('click', (e) => {
      onClick(e);
      if (e.detail > 0 && typeof b.blur === 'function') b.blur();
    });
    return b;
  }

  let confirmRestart = false;

  function blurMenuFocusOnPointer(e, btn) {
    if (e.detail > 0) {
      if (btn && typeof btn.blur === 'function') btn.blur();
      if (menuBtn && typeof menuBtn.blur === 'function') menuBtn.blur();
    }
  }

  function renderMenu({ open, darkTheme, muted, musicMuted = false, autoResume, reduceMotion, tutorialEnabled = true }) {
    const key = `${open}|${darkTheme}|${muted}|${musicMuted}|${autoResume}|${reduceMotion}|${tutorialEnabled}`;
    if (key === lastMenuKey) return;
    lastMenuKey = key;

    if (menuBtn) menuBtn.setAttribute('aria-expanded', String(open));
    menuEl.classList.toggle('hidden', !open);
    if (!open) {
      confirmRestart = false;
      return;
    }

    menuEl.textContent = '';
    const items = [
      { label: 'Dark Slate Theme', state: darkTheme ? 'ON' : 'OFF', on: darkTheme, testId: 'menu-theme', action: callbacks.onToggleTheme },
      { label: 'Sound Effects (SFX)', state: muted ? 'OFF' : 'ON', on: !muted, testId: 'menu-audio', action: callbacks.onToggleAudio },
      { label: 'Background Music', state: musicMuted ? 'OFF' : 'ON', on: !musicMuted, testId: 'menu-music', action: callbacks.onToggleMusic },
      { label: 'Auto-Resume Incidents', state: autoResume ? 'ON' : 'OFF', on: autoResume, testId: 'menu-autoresume', action: callbacks.onToggleAutoResume },
      { label: 'Reduce Motion', state: reduceMotion ? 'ON' : 'OFF', on: reduceMotion, testId: 'menu-motion', action: callbacks.onToggleReduceMotion },
      { label: 'CEO Tutorial Tips', state: tutorialEnabled ? 'ON' : 'OFF', on: Boolean(tutorialEnabled), testId: 'menu-tutorial', action: callbacks.onToggleTutorial }
    ];
    for (const it of items) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'menu-item';
      btn.setAttribute('role', 'menuitemcheckbox');
      btn.setAttribute('aria-checked', String(it.on));
      btn.setAttribute('data-testid', it.testId);
      const lbl = document.createElement('span');
      lbl.textContent = it.label;
      const st = document.createElement('span');
      st.className = `menu-state${it.on ? ' is-on' : ''}`;
      st.textContent = it.state;
      btn.append(lbl, st);
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        blurMenuFocusOnPointer(e, btn);
        it.action();
      });
      menuEl.appendChild(btn);
    }

    const d = document.createElement('div');
    d.className = 'menu-divider';
    menuEl.appendChild(d);

    const scoresBtn = document.createElement('button');
    scoresBtn.type = 'button';
    scoresBtn.className = 'menu-item';
    scoresBtn.setAttribute('role', 'menuitem');
    scoresBtn.setAttribute('data-testid', 'menu-scores');
    scoresBtn.textContent = 'High Scores';
    scoresBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      blurMenuFocusOnPointer(e, scoresBtn);
      callbacks.onOpenScores();
    });

    const seedBtn = document.createElement('button');
    seedBtn.type = 'button';
    seedBtn.className = 'menu-item';
    seedBtn.setAttribute('role', 'menuitem');
    seedBtn.setAttribute('data-testid', 'menu-specify-seed');
    seedBtn.textContent = 'Specify Seed…';
    seedBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      blurMenuFocusOnPointer(e, seedBtn);
      callbacks.onOpenSeedModal();
    });

    const restartBtn = document.createElement('button');
    restartBtn.type = 'button';
    restartBtn.className = 'menu-item is-danger';
    restartBtn.setAttribute('role', 'menuitem');
    restartBtn.setAttribute('data-testid', 'menu-restart');
    restartBtn.textContent = confirmRestart ? 'Tap Again to Restart FY26' : 'Restart FY26 (New Seed)';
    restartBtn.classList.toggle('is-confirming', confirmRestart);
    restartBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      blurMenuFocusOnPointer(e, restartBtn);
      if (!confirmRestart) {
        confirmRestart = true;
        restartBtn.textContent = 'Tap Again to Restart FY26';
        restartBtn.classList.add('is-confirming');
        return;
      }
      confirmRestart = false;
      callbacks.onRestart();
    });

    menuEl.append(scoresBtn, seedBtn, restartBtn);
  }

  function update(state, previewInfo = null, speedOpts = null) {
    if (!state) return;

    const tourSpotlight = speedOpts?.tourSpotlight || null;
    const tourActive = Boolean(tourSpotlight);
    const focusSet = new Set(Array.isArray(tourSpotlight?.spotlights?.sidebar) ? tourSpotlight.spotlights.sidebar : []);
    sidebarEl.classList.toggle('is-tour-active', tourActive);
    const tourTargets = {
      treasury: treasuryCard,
      vitals: vitalsCard,
      chat: memoCard,
      speed: cluster
    };
    for (const [key, node] of Object.entries(tourTargets)) {
      node.classList.toggle('is-tour-focus', tourActive && focusSet.has(key));
    }

    const t = state.treasury;
    const mData = months[state.month - 1];
    setText(eyebrow, `AI Pets Co. · Q${state.quarter} FY26 Report`);
    if (state.phase === 'kickoff') {
      setText(period, 'Kickoff · Setup Q1 Team & Upgrades');
    } else if (state.phase === 'quarterly_review') {
      const doneQ = state.quarterlyResults?.[state.quarterlyResults.length - 1]?.quarter ?? Math.max(1, state.quarter - 1);
      setText(period, `Q${doneQ} Review · Plan Q${state.quarter}`);
    } else {
      setText(period, `Month ${state.month} · ${mData?.label || ''} · Q${state.quarter}`);
    }

    // Cash & Monthly Profit
    setText(cashEl, formatMoney(t.cash, { compact: true }));
    cashEl.classList.toggle('is-overdraft', t.cash < 0);

    const flow = Math.round(t.effectiveNetMonthlyCashFlow ?? t.netMonthlyCashFlow ?? 0);
    setText(burnEl, `${flow >= 0 ? '● ' : '◆ '}${formatMoney(flow, { signed: true, compact: true })}/mo`);
    burnEl.classList.toggle('is-positive', flow >= 0);
    burnEl.classList.toggle('is-negative', flow < 0);

    const payroll = Math.round(t.monthlyPayroll || 0);
    const aiComp = Math.round(t.monthlyAgentCompute || 0);
    const upkeep = Math.round(t.monthlyCapexUpkeep || 0);
    const secDrag = Math.round(t.monthlySecurityDrag || 0);
    const rev = Math.round(t.grossMonthlyRevenue || 0);
    const totalOut = payroll + aiComp + upkeep + secDrag;

    setText(revOutEl, `Rev ${formatMoney(rev, { compact: true })} · Out ${formatMoney(totalOut, { compact: true })}`);

    const previewAdd = previewInfo?.valid ? Math.max(0, -(previewInfo.monthlyBurnDelta || 0)) : 0;
    const previewCat = previewInfo?.category || null;
    const cashFlowKey = `${rev}|${payroll}|${aiComp}|${upkeep}|${secDrag}|${previewAdd}|${previewCat}`;
    if (cashFlowKey !== lastCashFlowKey) {
      lastCashFlowKey = cashFlowKey;
      cfBarsHost.textContent = '';
      cfBarsHost.appendChild(renderTwinCashFlowSvg({
        idPrefix: 'sb-cf',
        svgClass: 'cf-bars-svg',
        width: 260,
        height: 20,
        barH: 7,
        gapY: 3,
        padY: 1.5,
        revenue: rev,
        slices: [
          { key: 'people', amount: payroll },
          { key: 'ai', amount: aiComp },
          { key: 'tech', amount: upkeep },
          { key: 'loss', amount: secDrag }
        ],
        previewAdd,
        previewCategory: previewCat,
        ariaLabel: `Monthly cash flow: ${formatMoney(rev)} revenue vs ${formatMoney(totalOut)} costs, net ${formatMoney(flow, { signed: true })}/mo`
      }));
    }

    const costMiniKey = `${payroll}|${aiComp}|${upkeep}|${secDrag}`;
    if (costMiniKey !== lastCostMiniKey) {
      lastCostMiniKey = costMiniKey;
      costMini.textContent = '';
      costMini.append(
        makeLegendItem('people', `Pay ${formatMoney(payroll)}`),
        makeLegendItem('ai', `AI ${formatMoney(aiComp)}`),
        makeLegendItem('tech', `Tech ${formatMoney(upkeep)}`)
      );
      if (secDrag > 0) {
        costMini.appendChild(makeLegendItem('loss', `⚠ Sec ${formatMoney(secDrag)}`, 'is-loss'));
      }
    }
    costMini.classList.toggle('is-sec-drag', secDrag > 0);

    // Live Selection-IS-Preview delta
    if (previewInfo && previewInfo.label) {
      setText(previewEl, previewInfo.label);
      previewEl.classList.remove('hidden');
      previewEl.classList.toggle('is-insufficient', !previewInfo.valid);
      runwayEl.classList.add('hidden');
    } else {
      previewEl.classList.add('hidden');
      if (flow < 0 && t.runwayMonths !== null && t.runwayMonths !== undefined) {
        const mo = Math.max(0, t.runwayMonths);
        setText(runwayEl, `▲ ${mo < 1 ? '<1' : mo.toFixed(1)} mo runway left`);
        runwayEl.classList.remove('hidden');
        runwayEl.classList.toggle('is-critical', mo < 3);
      } else {
        runwayEl.classList.add('hidden');
      }
    }

    // Close timeline popover when returning to title or changing seed
    if (state.phase === 'title' || (lastTimelineSeed !== null && state.seed !== lastTimelineSeed)) {
      closeTimelinePopover();
    }
    lastTimelineSeed = state.seed;

    // Gameplay paused state computation (shared by brand badge, playhead dot, speed dock)
    const blockingQuarter = Boolean(speedOpts?.blockingQuarter);
    const quarterlySlideOpen = Boolean(speedOpts?.quarterlySlideOpen);
    const tutorialAutoPause = speedOpts?.tutorialAutoPause || null;
    const tourOpen = Boolean(speedOpts?.tourOpen);
    const inKickoff = state.phase === 'kickoff';
    const inReview = state.phase === 'quarterly_review';
    const isManualPause = state.phase === 'running' && state.speed === 0;
    const isGameplayPaused = (inKickoff || inReview || isManualPause) && !blockingQuarter;
    const isAlertAutoPause = isManualPause && (tutorialAutoPause === 'first_incident' || tutorialAutoPause === 'first_poaching');
    const doneQ = state.quarterlyResults?.[state.quarterlyResults.length - 1]?.quarter ?? Math.max(1, state.quarter - 1);

    // Top-left fixed-width brand badge (never shifts layout between active & paused)
    if (brandEl) {
      const phaseTag = inKickoff
        ? 'Q1 KICKOFF'
        : inReview
          ? `Q${doneQ} REVIEW`
          : tutorialAutoPause === 'first_incident'
            ? 'ALERT TIP'
            : tutorialAutoPause === 'first_poaching'
              ? 'POACH TIP'
              : 'STOPPED';
      const brandKey = `${isGameplayPaused}|${isGameplayPaused ? phaseTag : 'HQ'}|${isAlertAutoPause}`;
      if (brandKey !== lastBrandKey) {
        lastBrandKey = brandKey;
        brandEl.classList.toggle('is-paused', isGameplayPaused);
        brandEl.classList.toggle('is-alert-pause', isAlertAutoPause);
        brandEl.textContent = '';
        if (isGameplayPaused) {
          const pausedSpan = document.createElement('span');
          pausedSpan.className = 'office-brand-paused';
          pausedSpan.setAttribute('data-testid', 'paused-banner-badge');
          pausedSpan.textContent = '⏸ PAUSED';
          const tagSpan = document.createElement('span');
          tagSpan.className = 'office-brand-tag';
          tagSpan.textContent = phaseTag;
          brandEl.append(pausedSpan, tagSpan);
        } else {
          const titleSpan = document.createElement('span');
          titleSpan.className = 'office-brand-title';
          titleSpan.textContent = 'AI Pets Co.';
          const tagSpan = document.createElement('span');
          tagSpan.className = 'office-brand-tag';
          tagSpan.textContent = 'Park City HQ';
          brandEl.append(titleSpan, tagSpan);
        }
      }
    }

    // Wide Top-Bar Profit Timeline SVG (sync width immediately if container changed before ResizeObserver tick)
    lastTimelineState = state;
    lastIsGameplayPaused = isGameplayPaused;
    if (timelineHostEl && timelineHostEl.clientWidth > 0) {
      const measuredW = Math.max(240, Math.round(timelineHostEl.clientWidth));
      if (measuredW !== vbW) {
        vbW = measuredW;
        rebuildTimelineStatic();
      }
    }
    renderTimelineDynamic(state, isGameplayPaused);

    // 4 Uniform Room Trait Bars + Redundant Semantic Health Glyph + Live Rate/mo
    for (const def of VITAL_DEFS) {
      const ref = vitalRefs[def.key];
      const v = Math.max(0, Math.min(100, Number(state.kpis?.[def.key] ?? 0)));
      const cls = classifyVital(v);
      const kpiMeta = classifyKpi(v);
      setAttr(ref.fill, 'width', v.toFixed(1));
      setAttr(ref.fill, 'class', `vital-fill ${cls}`);
      setText(ref.glyph, kpiMeta.glyph);
      const nextGlyphCls = `vital-glyph ${cls}`;
      if (ref.glyph.className !== nextGlyphCls) ref.glyph.className = nextGlyphCls;
      setText(ref.val, `${Math.round(v)}%`);

      const rateVal = state.kpiRates?.[def.key] ?? 0;
      const fmt = formatTraitRate(rateVal);
      setText(ref.rate, fmt.text.replace(/\/m$/, ''));
      const nextRateCls = `vital-rate ${fmt.cls}`;
      if (ref.rate.className !== nextRateCls) ref.rate.className = nextRateCls;
    }

    // Team Chat — Pending Red Alerts (bottom-pinned right above speed cluster, cached DOM nodes)
    const alerts = state.pendingAlerts || [];
    if (alerts.length > 0) {
      setText(mAlertBadge, `${alerts.length} ${alerts.length === 1 ? 'Alert' : 'Alerts'}`);
      mAlertBadge.classList.remove('hidden');
      alertsList.classList.remove('hidden');
    } else {
      mAlertBadge.classList.add('hidden');
      alertsList.classList.add('hidden');
    }

    const activeAlertIds = new Set(alerts.map((a) => a.id));
    for (const [id, entry] of alertNodeCache.entries()) {
      if (!activeAlertIds.has(id)) {
        entry.btn.remove();
        alertNodeCache.delete(id);
      }
    }

    alerts.forEach((alert, idx) => {
      let entry = alertNodeCache.get(alert.id);
      if (!entry) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'alert-feed-item';
        btn.setAttribute('data-testid', `alert-item-${alert.id}`);

        const topRow = document.createElement('div');
        topRow.className = 'alert-feed-top';
        const titleEl = document.createElement('span');
        titleEl.className = 'alert-feed-title';
        const timeEl = document.createElement('span');
        timeEl.className = 'alert-feed-time tabular';
        topRow.append(titleEl, timeEl);

        const barSvg = svgEl('svg', {
          class: 'alert-feed-bar-svg',
          viewBox: '0 0 100 4',
          preserveAspectRatio: 'none',
          'aria-hidden': 'true'
        });
        svgEl('rect', { class: 'alert-feed-bar-bg', x: 0, y: 0, width: 100, height: 4, rx: 2 }, barSvg);
        const barFill = svgEl('rect', { class: 'alert-feed-bar-fill', x: 0, y: 0, width: 100, height: 4, rx: 2 }, barSvg);

        btn.append(topRow, barSvg);
        const alertId = alert.id;
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          callbacks.onOpenAlert(alertId);
        });

        entry = { btn, titleEl, timeEl, barFill, lastTitle: '', lastTime: '', lastWidth: '' };
        alertNodeCache.set(alertId, entry);
      }

      if (alertsList.children[idx] !== entry.btn) {
        alertsList.insertBefore(entry.btn, alertsList.children[idx] || null);
      }

      const nextTitle = `◆ ${alert.title}`;
      if (entry.lastTitle !== nextTitle) {
        entry.lastTitle = nextTitle;
        entry.titleEl.textContent = nextTitle;
        entry.btn.setAttribute('aria-label', `Respond to alert: ${alert.title}`);
      }

      const total = Math.max(1, Number(alert.totalSec || ALERT_TIMEOUT_SEC));
      const rem = Math.max(0, Number(alert.remainingSec ?? 0));
      const nextTime = `${Math.ceil(rem)}s`;
      if (entry.lastTime !== nextTime) {
        entry.lastTime = nextTime;
        entry.timeEl.textContent = nextTime;
      }

      const pct = Math.max(0, Math.min(100, (rem / total) * 100));
      const nextWidth = pct.toFixed(1);
      if (entry.lastWidth !== nextWidth) {
        entry.lastWidth = nextWidth;
        entry.barFill.setAttribute('width', nextWidth);
      }
    });

    // Team Chat — Chronological Messages (oldest → newest at bottom)
    const chats = Array.isArray(speedOpts?.chatFeed)
      ? speedOpts.chatFeed
      : (state.memoLog || []).slice().reverse();
    const visibleChats = chats.slice(-30);
    const memoKey = visibleChats.map((m) => `${m.id || m.text}:${m.month ?? ''}:${m.isTutorial || m.senderKind === 'ceo' ? 1 : 0}:${m.badge || ''}`).join('|');
    const memoChanged = memoKey !== lastMemoKey;
    const alertsCountChanged = alerts.length !== lastAlertsCount;
    lastAlertsCount = alerts.length;
    if (memoChanged) {
      lastMemoKey = memoKey;
      memoList.textContent = '';
      if (visibleChats.length === 0) {
        const empty = document.createElement('div');
        empty.className = 'chat-empty';
        empty.textContent = 'Team Chat quiet — click HR, AI Lab, or any department to start.';
        memoList.appendChild(empty);
      } else {
        for (const item of visibleChats) {
          const isTutorial = Boolean(item.isTutorial || item.senderKind === 'ceo');
          const isAlertNotice = !isTutorial && Boolean(item.isAlertNotice || item.senderKind === 'alert');
          const senderKind = isTutorial ? 'ceo' : (item.senderKind || (isAlertNotice ? 'alert' : 'exec'));
          const sender = String(item.sender || (isTutorial ? 'CEO' : (isAlertNotice ? 'ALERT' : 'Ops')));
          const isBark = !isTutorial && Boolean(item.isBark || item.tone === 'bark');
          const toneCls = isTutorial
            ? ' is-tutorial'
            : isAlertNotice
              ? ' is-alert-notice'
              : isBark
                ? ' is-bark'
                : item.tone === 'good'
                  ? ' is-good'
                  : item.tone === 'warn'
                    ? ' is-warn'
                    : item.tone === 'bad'
                      ? ' is-bad'
                      : '';

          const row = document.createElement('div');
          row.className = `chat-row${toneCls}`;
          if (isTutorial) row.setAttribute('data-testid', 'chat-tutorial-msg');

          const avKindCls = isTutorial
            ? 'is-ceo'
            : senderKind === 'human'
              ? 'is-human'
              : senderKind === 'agent'
                ? 'is-agent'
                : isAlertNotice
                  ? 'is-alert'
                  : 'is-exec';
          const avatar = document.createElement('span');
          avatar.className = `chat-avatar ${avKindCls}`;
          avatar.setAttribute('aria-hidden', 'true');
          avatar.textContent = isTutorial ? '★' : formatChatInitials(sender, senderKind, isAlertNotice);

          const body = document.createElement('div');
          body.className = 'chat-body';

          const head = document.createElement('div');
          head.className = 'chat-head';
          const senderEl = document.createElement('span');
          senderEl.className = 'chat-sender';
          senderEl.textContent = sender;
          const monthEl = document.createElement('span');
          monthEl.className = 'chat-month tabular';
          monthEl.textContent = `M${item.month || state.month}`;
          if (isTutorial) {
            const senderWrap = document.createElement('span');
            senderWrap.className = 'chat-sender-wrap';
            const badgeEl = document.createElement('span');
            badgeEl.className = 'chat-tutorial-badge';
            badgeEl.textContent = String(item.badge || 'TIP');
            senderWrap.append(senderEl, badgeEl);
            head.append(senderWrap, monthEl);
          } else {
            head.append(senderEl, monthEl);
          }

          const textEl = document.createElement('div');
          textEl.className = 'chat-text';
          textEl.textContent = String(item.text || '');

          body.append(head, textEl);
          row.append(avatar, body);
          memoList.appendChild(row);
        }
      }
    }

    // Unified sidebar speed dock pause status cap
    const prevPauseCapKey = lastPauseCapKey;
    speedDock.classList.toggle('is-paused', isGameplayPaused);
    speedDock.classList.toggle('is-alert-pause', isAlertAutoPause);
    if (!isGameplayPaused) {
      pauseCapEl.classList.add('hidden');
      lastPauseCapKey = '';
    } else {
      pauseCapEl.classList.remove('hidden');
      const queuedCount = ['dev', 'sec', 'infra', 'cx']
        .filter((d) => (state.departments?.[d]?.deployments || []).length > 0)
        .length;
      let capMsg = '';
      let capBtn = null;
      if (inKickoff) {
        capMsg = `Hire & pick Q1 upgrades (${queuedCount}/4) · Press ▶ 1x/2x`;
        if (!tourOpen) {
          capBtn = {
            text: '💬 CEO Tips',
            testId: 'btn-replay-tutorial',
            onClick: () => callbacks.onReplayKickoffTutorial?.()
          };
        }
      } else if (inReview && !quarterlySlideOpen) {
        capMsg = `Pick Q${state.quarter} upgrades (${queuedCount}/4 active) · Press ▶ 1x/2x`;
        capBtn = {
          text: '📊 Status Report',
          testId: 'btn-reopen-status',
          onClick: () => callbacks.onOpenQuarterlySlide?.()
        };
      } else if (inReview && quarterlySlideOpen) {
        capMsg = `Reviewing Q${doneQ} Report · Click "Pick Q${state.quarter} Upgrades →" to plan`;
      } else if (tutorialAutoPause === 'first_incident') {
        capMsg = '↑ Tap the red alert above to respond';
      } else if (tutorialAutoPause === 'first_poaching') {
        capMsg = '↑ Tap the poaching alert above to respond';
      } else {
        capMsg = 'Stage moves at doorways · Press ▶ 1x/2x or Space';
      }

      const capKey = `${capMsg}|${capBtn ? capBtn.testId : ''}|${isAlertAutoPause}`;
      if (capKey !== lastPauseCapKey) {
        lastPauseCapKey = capKey;
        pauseCapEl.textContent = '';
        const msgSpan = document.createElement('span');
        msgSpan.className = 'speed-pause-cap-msg';
        msgSpan.textContent = capMsg;
        pauseCapEl.appendChild(msgSpan);
        if (capBtn) {
          const secBtn = document.createElement('button');
          secBtn.type = 'button';
          secBtn.className = 'planning-sec-btn';
          secBtn.setAttribute('data-testid', capBtn.testId);
          secBtn.textContent = capBtn.text;
          const handler = capBtn.onClick;
          secBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            handler();
          });
          pauseCapEl.appendChild(secBtn);
        }
      }
    }
    const pauseCapChanged = lastPauseCapKey !== prevPauseCapKey;

    // Scroll Team Chat AFTER alertsList and pauseCapEl resize the feed container
    if (memoChanged || ((alertsCountChanged || pauseCapChanged) && visibleChats.length > 0)) {
      feedBody.scrollTop = feedBody.scrollHeight;
    }

    // Speed buttons
    const defaultLocked = state.phase === 'incident_call' || state.phase === 'title' || state.phase === 'victory' || state.phase === 'defeat';
    const speedLocked = speedOpts ? Boolean(speedOpts.speedLocked) : defaultLocked;
    const canStartQuarter = speedOpts ? Boolean(speedOpts.canStartQuarter) : (state.phase === 'kickoff' || state.phase === 'quarterly_review');
    const isPaused = state.speed === 0 || state.phase !== 'running';
    const showSpeedKeyHints = state.phase === 'running';
    setAttr(btnPause, 'aria-pressed', String(isPaused));
    setAttr(btn1x, 'aria-pressed', String(!isPaused && state.speed === 1));
    setAttr(btn2x, 'aria-pressed', String(!isPaused && state.speed === 2));
    btnPause.disabled = speedLocked;
    btn1x.disabled = speedLocked;
    btn2x.disabled = speedLocked;
    btnPauseHint.classList.toggle('hidden', !showSpeedKeyHints);
    btn1xHint.classList.toggle('hidden', !showSpeedKeyHints);
    btn2xHint.classList.toggle('hidden', !showSpeedKeyHints);
    setText(btnPauseText, isGameplayPaused ? '⏸ PAUSED' : '⏸ Pause');
    const readyToResume = (canStartQuarter || (isManualPause && !isAlertAutoPause)) && !speedLocked;
    btn1x.classList.toggle('is-ready-start', readyToResume);
    btn2x.classList.toggle('is-ready-start', readyToResume);
  }

  return { update, renderMenu, closeTimelinePopover, isTimelinePopoverOpen };
}
