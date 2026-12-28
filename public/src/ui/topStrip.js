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
  classifyVital
} from './shared.js';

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
const MILESTONE_ICONS = ['🐶', '📋', '🛍', '🎄'];

export function createQuarterlyReport({ sidebarEl, timelineHostEl = null, menuEl, menuBtnEl = null, fiscalCalendar, callbacks }) {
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
  tLabel.textContent = 'Cash on Hand';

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

  const costMini = document.createElement('div');
  costMini.className = 'cost-mini tabular';
  costMini.textContent = 'Pay $0 · AI $0 · Tech $0';

  const runwayEl = document.createElement('span');
  runwayEl.className = 'runway-pill tabular hidden';
  runwayEl.setAttribute('data-testid', 'runway-pill');

  const previewEl = document.createElement('span');
  previewEl.className = 'preview-delta tabular hidden';
  previewEl.setAttribute('data-testid', 'preview-delta');

  treasuryCard.append(tLabel, cashRow, costMini, runwayEl, previewEl);

  // ── Wide Top-Bar FY26 Profit Timeline SVG (1:1 aspect synced via ResizeObserver) ──
  const months = fiscalCalendar?.months || [];
  const targets = months.map((m) => m.targetProfit || 0);
  const maxTarget = Math.max(90000, ...targets);
  const minVal = -40000;
  const maxVal = maxTarget * 1.18;

  const VB_H = 54;
  const PAD_L = 10;
  const PAD_R = 10;
  const PAD_T = 16;
  const PAD_B = 11;
  const PLOT_H = VB_H - PAD_T - PAD_B;
  const BASELINE_Y = VB_H - PAD_B;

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
  let actualLine = null;
  let flagsLayer = null;
  let playheadLine = null;
  let playheadDot = null;
  let lastFlagsKey = '';
  let lastTimelineState = null;

  const milestones = [];
  for (const icon of MILESTONE_ICONS) {
    const found = months.find((m) => m.milestoneIcon === icon);
    if (found) milestones.push(found);
  }

  function rebuildTimelineStatic() {
    if (!sparkSvg || !staticLayer) return;
    setAttr(sparkSvg, 'viewBox', `0 0 ${vbW} ${VB_H}`);
    staticLayer.textContent = '';

    // Inline top-left legend (compact so M4 milestone clears cleanly even at 1024×768)
    const legendTitle = svgEl('text', { class: 'spark-legend-title', x: PAD_L, y: 10 }, staticLayer);
    legendTitle.textContent = 'FY26 Profit';
    const legendItem = svgEl('text', { class: 'spark-legend-item', x: PAD_L + 54, y: 10 }, staticLayer);
    legendItem.textContent = '⋯ Target  ─ Actual';

    // Horizontal zero-profit reference line
    svgEl('line', { class: 'spark-zero', x1: PAD_L, y1: zeroY, x2: vbW - PAD_R, y2: zeroY }, staticLayer);

    // Faint monthly ticks (months 1..11 non-quarter boundaries)
    for (let m = 1; m < 12; m++) {
      if (m % 3 === 0) continue;
      const mx = xForMonth(m);
      svgEl('line', { class: 'spark-gridline', x1: mx, y1: PAD_T, x2: mx, y2: BASELINE_Y }, staticLayer);
    }

    // Stronger quarter vertical dividers + Q1..Q4 labels
    for (let q = 0; q < 4; q++) {
      const qx = xForMonth(q * 3);
      svgEl('line', { class: 'spark-q-divider', x1: qx, y1: PAD_T - 2, x2: qx, y2: BASELINE_Y }, staticLayer);
      const lbl = svgEl('text', { class: 'spark-q-label', x: qx + 4, y: VB_H - 2 }, staticLayer);
      lbl.textContent = `Q${q + 1}`;
    }
    svgEl('line', { class: 'spark-q-divider', x1: xForMonth(12), y1: PAD_T - 2, x2: xForMonth(12), y2: BASELINE_Y }, staticLayer);

    // Dashed target curve
    const targetPts = [`${xForMonth(0).toFixed(1)},${yForVal((targets[0] || 12000) * 0.7).toFixed(1)}`];
    for (let i = 0; i < months.length; i++) {
      targetPts.push(`${xForMonth(i + 1).toFixed(1)},${yForVal(targets[i]).toFixed(1)}`);
    }
    svgEl('polyline', { class: 'spark-target-line', points: targetPts.join(' ') }, staticLayer);

    // Seasonal surge milestones along the top rail with tooltips
    for (const ms of milestones) {
      const ic = svgEl('text', {
        class: 'spark-milestone',
        x: xForMonth(ms.month - 0.5).toFixed(1),
        y: 11,
        'text-anchor': 'middle'
      }, staticLayer);
      ic.textContent = ms.milestoneIcon === '🛍' ? '🛍\uFE0F' : ms.milestoneIcon;
      const tip = svgEl('title', {}, ic);
      tip.textContent = `M${ms.month} · ${ms.milestoneLabel || ms.label || ''}`;
    }

    lastFlagsKey = '';
  }

  function renderTimelineDynamic(state) {
    if (!sparkSvg || !actualLine || !flagsLayer || !playheadLine || !playheadDot || !state) return;

    const t = state.treasury || {};
    const flow = Math.round(t.effectiveNetMonthlyCashFlow ?? t.netMonthlyCashFlow ?? 0);
    const history = state.boardHistory || [];
    const curX = (state.month - 1) + (state.monthProgress || 0);
    const curProfit = t.monthActualProfit !== undefined && state.phase !== 'title' && state.phase !== 'kickoff'
      ? (state.monthProgress > 0.05 ? t.monthActualProfit / Math.max(0.15, state.monthProgress) : flow)
      : flow;

    const pts = [];
    if (history.length > 0) {
      pts.push(`${xForMonth(0).toFixed(1)},${yForVal(history[0].actualProfit * 0.7).toFixed(1)}`);
      for (const h of history) {
        pts.push(`${xForMonth(h.month).toFixed(1)},${yForVal(h.actualProfit).toFixed(1)}`);
      }
    } else if (state.elapsedSec > 0) {
      pts.push(`${xForMonth(0).toFixed(1)},${yForVal(curProfit).toFixed(1)}`);
    }
    if (state.phase !== 'title' && state.phase !== 'kickoff') {
      pts.push(`${xForMonth(curX).toFixed(1)},${yForVal(curProfit).toFixed(1)}`);
    }
    setAttr(actualLine, 'points', pts.join(' '));
    actualLine.classList.toggle('is-negative', curProfit < 0);

    // Event flags (diffed by memoized key so rAF never thrashes DOM)
    const rawEvents = Array.isArray(state.timelineEvents) ? state.timelineEvents : [];
    const flagsKey = `${vbW}|${rawEvents.map((ev) => `${ev.id || ''}:${Number(ev.x ?? 0).toFixed(2)}:${ev.month || 1}:${ev.kind || ''}:${ev.tone || ''}:${ev.icon || ''}:${ev.label || ''}`).join('|')}`;
    if (flagsKey !== lastFlagsKey) {
      lastFlagsKey = flagsKey;
      flagsLayer.textContent = '';

      const sorted = rawEvents
        .map((ev, idx) => ({ ev, idx, x: Number.isFinite(ev?.x) ? ev.x : Math.max(0, (Number(ev?.month || 1) - 1) + Number(ev?.monthProgress || 0)) }))
        .sort((a, b) => (a.x - b.x) || (a.idx - b.idx));

      const placed = [];
      const pillW = 17;
      const pillH = 13;
      const minX = PAD_L + pillW / 2;
      const maxX = Math.max(minX, vbW - PAD_R - pillW / 2);

      for (const item of sorted) {
        const { ev, x } = item;
        const nearby = placed.filter((p) => Math.abs(x - p.rawX) < 0.22);
        const clusterIdx = nearby.length;
        let nudge = 0;
        if (clusterIdx > 0) {
          const step = Math.min(10, 5 + Math.floor((clusterIdx - 1) / 2) * 5);
          nudge = (clusterIdx % 2 === 1 ? 1 : -1) * step;
        }
        const fx = Math.max(minX, Math.min(maxX, xForMonth(x) + nudge));
        const pillY = clusterIdx % 2 === 0 ? 15 : 24;
        placed.push({ rawX: x, fx, pillY });

        const tone = VALID_FLAG_TONES.has(ev.tone) ? ev.tone : 'cobalt';
        const icon = String(ev.icon || (ev.kind === 'upgrade' ? '🔧' : ev.kind === 'blue_option' ? '✦' : '◆'));
        const monthNum = Math.max(1, Math.min(12, Math.round(Number(ev.month || (Math.floor(x) + 1)))));
        const label = String(ev.label || ev.kind || 'Event');

        const fg = svgEl('g', { class: 'spark-flag' }, flagsLayer);
        const tip = svgEl('title', {}, fg);
        tip.textContent = `M${monthNum}: ${label}`;

        svgEl('line', {
          class: `spark-flag-stem is-${tone}`,
          x1: fx.toFixed(1),
          y1: (pillY + pillH).toFixed(1),
          x2: fx.toFixed(1),
          y2: BASELINE_Y.toFixed(1)
        }, fg);

        svgEl('rect', {
          class: `spark-flag-bg is-${tone}`,
          x: (fx - pillW / 2).toFixed(1),
          y: pillY.toFixed(1),
          width: pillW,
          height: pillH,
          rx: 3.5
        }, fg);

        const iconEl = svgEl('text', {
          class: `spark-flag-icon is-${tone}`,
          x: fx.toFixed(1),
          y: (pillY + 9.8).toFixed(1),
          'text-anchor': 'middle'
        }, fg);
        iconEl.textContent = icon;
      }
    }

    const px = xForMonth(curX).toFixed(1);
    const py = yForVal(curProfit).toFixed(1);
    setAttr(playheadLine, 'x1', px);
    setAttr(playheadLine, 'x2', px);
    setAttr(playheadDot, 'cx', px);
    setAttr(playheadDot, 'cy', py);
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
    staticLayer = svgEl('g', { class: 'spark-static-layer' }, sparkSvg);
    actualLine = svgEl('polyline', { class: 'spark-actual-line', points: '' }, sparkSvg);
    flagsLayer = svgEl('g', { class: 'spark-flags-layer' }, sparkSvg);
    playheadLine = svgEl('line', { class: 'spark-playhead', x1: PAD_L, y1: PAD_T - 2, x2: PAD_L, y2: BASELINE_Y }, sparkSvg);
    playheadDot = svgEl('circle', { class: 'spark-playhead-dot', cx: PAD_L, cy: zeroY, r: 4 }, sparkSvg);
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
            if (lastTimelineState) renderTimelineDynamic(lastTimelineState);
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
    const val = document.createElement('span');
    val.className = 'vital-val';
    val.textContent = '—';
    const rate = document.createElement('span');
    rate.className = 'vital-rate is-flat';
    rate.setAttribute('data-testid', `vital-rate-${def.key}`);
    rate.textContent = '— 0.0';
    row.append(lbl, svg, val, rate);
    vitalsList.appendChild(row);
    vitalRefs[def.key] = { def, fill, val, rate };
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

  const tutorialBar = document.createElement('div');
  tutorialBar.className = 'tutorial-reply-bar hidden';
  tutorialBar.setAttribute('data-testid', 'tutorial-reply-bar');

  const tutorialNextBtn = document.createElement('button');
  tutorialNextBtn.type = 'button';
  tutorialNextBtn.className = 'tutorial-next-btn';
  tutorialNextBtn.setAttribute('data-testid', 'btn-tutorial-next');
  tutorialNextBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    callbacks.onTutorialNext?.();
  });

  const tutorialSkipBtn = document.createElement('button');
  tutorialSkipBtn.type = 'button';
  tutorialSkipBtn.className = 'tutorial-skip-btn';
  tutorialSkipBtn.setAttribute('data-testid', 'btn-tutorial-skip');
  tutorialSkipBtn.textContent = 'Skip';
  tutorialSkipBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    callbacks.onTutorialSkip?.();
  });

  tutorialBar.append(tutorialNextBtn, tutorialSkipBtn);

  const alertsList = document.createElement('div');
  alertsList.className = 'alerts-list is-bottom-pinned hidden';
  alertsList.setAttribute('data-testid', 'pending-alerts-list');
  alertsList.setAttribute('aria-live', 'assertive');
  alertsList.setAttribute('aria-atomic', 'false');
  memoCard.append(mLabel, feedBody, tutorialBar, alertsList);

  // ── 7. Bottom Friendly Speed Controls (>= 48px tall) ──
  const cluster = document.createElement('div');
  cluster.className = 'speed-cluster';
  cluster.setAttribute('data-tour-target', 'speed');
  cluster.setAttribute('role', 'group');
  cluster.setAttribute('aria-label', 'Simulation speed');

  const btnPause = makeSpeedBtn('⏸ Pause', 'Space', 'speed-btn is-pause', () => callbacks.onSetSpeed(0));
  const btn1x = makeSpeedBtn('▶ 1x', '1', 'speed-btn', () => callbacks.onSetSpeed(1));
  const btn2x = makeSpeedBtn('▶▶ 2x', '2', 'speed-btn', () => callbacks.onSetSpeed(2));
  btnPause.setAttribute('data-testid', 'btn-pause');
  btn1x.setAttribute('data-testid', 'btn-speed-1');
  btn2x.setAttribute('data-testid', 'btn-speed-2');
  cluster.append(btnPause, btn1x, btn2x);

  sidebarEl.append(header, treasuryCard, vitalsCard, memoCard, cluster);

  let lastMemoKey = '';
  let lastAlertsCount = 0;
  let lastTutorialStep = '';
  let lastMenuKey = '';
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

    const tutorialPrompt = speedOpts?.tutorialPrompt || null;
    if (tutorialPrompt) {
      tutorialBar.classList.remove('hidden');
      setText(tutorialNextBtn, tutorialPrompt.primaryLabel);
      tutorialSkipBtn.classList.toggle('hidden', Boolean(tutorialPrompt.isLast));
    } else {
      tutorialBar.classList.add('hidden');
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
    setText(
      costMini,
      secDrag > 0
        ? `Pay ${formatMoney(payroll)} · AI ${formatMoney(aiComp)} · Tech ${formatMoney(upkeep)} · ⚠ Sec ${formatMoney(secDrag)}`
        : `Pay ${formatMoney(payroll)} · AI ${formatMoney(aiComp)} · Tech ${formatMoney(upkeep)}`
    );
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

    // Wide Top-Bar Profit Timeline SVG (sync width immediately if container changed before ResizeObserver tick)
    lastTimelineState = state;
    if (timelineHostEl && timelineHostEl.clientWidth > 0) {
      const measuredW = Math.max(240, Math.round(timelineHostEl.clientWidth));
      if (measuredW !== vbW) {
        vbW = measuredW;
        rebuildTimelineStatic();
      }
    }
    renderTimelineDynamic(state);

    // 4 Uniform Room Trait Bars + Live Rate/mo
    for (const def of VITAL_DEFS) {
      const ref = vitalRefs[def.key];
      const v = Math.max(0, Math.min(100, Number(state.kpis?.[def.key] ?? 0)));
      const cls = classifyVital(v);
      setAttr(ref.fill, 'width', v.toFixed(1));
      setAttr(ref.fill, 'class', `vital-fill ${cls}`);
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
    const alertsCountChanged = alerts.length !== lastAlertsCount;
    const tutorialStepKey = tutorialPrompt?.step === undefined || tutorialPrompt?.step === null ? '' : String(tutorialPrompt.step);
    const tutorialStepChanged = tutorialStepKey !== lastTutorialStep;
    lastAlertsCount = alerts.length;
    lastTutorialStep = tutorialStepKey;
    if (memoKey !== lastMemoKey) {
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
      feedBody.scrollTop = feedBody.scrollHeight;
    } else if ((alertsCountChanged || tutorialStepChanged) && visibleChats.length > 0) {
      feedBody.scrollTop = feedBody.scrollHeight;
    }

    // Speed buttons
    const defaultLocked = state.phase === 'incident_call' || state.phase === 'title' || state.phase === 'victory' || state.phase === 'defeat';
    const speedLocked = speedOpts ? Boolean(speedOpts.speedLocked) : defaultLocked;
    const canStartQuarter = speedOpts ? Boolean(speedOpts.canStartQuarter) : (state.phase === 'kickoff' || state.phase === 'quarterly_review');
    const isPaused = state.speed === 0 || state.phase !== 'running';
    setAttr(btnPause, 'aria-pressed', String(isPaused));
    setAttr(btn1x, 'aria-pressed', String(!isPaused && state.speed === 1));
    setAttr(btn2x, 'aria-pressed', String(!isPaused && state.speed === 2));
    btnPause.disabled = speedLocked;
    btn1x.disabled = speedLocked;
    btn2x.disabled = speedLocked;
    btn1x.classList.toggle('is-ready-start', canStartQuarter && !speedLocked);
    btn2x.classList.toggle('is-ready-start', canStartQuarter && !speedLocked);
  }

  return { update, renderMenu };
}
