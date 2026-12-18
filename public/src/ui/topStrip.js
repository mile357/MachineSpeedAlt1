/**
 * Top Executive Strip (72px fixed, ALWAYS visible even behind overlays)
 * Left (26%): Cash Bank, Net Burn, conditional Runway pill, live Preview Delta.
 * Center (50%): Inline SVG 12-Month Board Trajectory Sparkline.
 * Right (24%): Stationary Pause / 1x / 2x cluster (>= 48px) + 44x48 ••• menu.
 */

const SVG_NS = 'http://www.w3.org/2000/svg';

function svgEl(tag, attrs = {}, parent = null) {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v !== null && v !== undefined) node.setAttribute(k, String(v));
  }
  if (parent) parent.appendChild(node);
  return node;
}

export function formatMoney(n, { signed = false, compact = true } = {}) {
  const abs = Math.abs(Math.round(n || 0));
  const sign = n < 0 ? '-' : (signed && n > 0 ? '+' : '');
  if (compact) {
    if (abs >= 1_000_000) return `${sign}$${(abs / 1_000_000).toFixed(abs >= 10_000_000 ? 1 : 2)}M`;
    if (abs >= 1000) return `${sign}$${Math.round(abs / 1000)}k`;
  }
  return `${sign}$${abs.toLocaleString('en-US')}`;
}

export function createTopStrip({ stripEl, menuEl, fiscalCalendar, callbacks }) {
  // Build static structure ONCE — ticks update targeted nodes only.
  stripEl.textContent = '';

  // LEFT: Treasury (26%)
  const treasuryBlock = document.createElement('div');
  treasuryBlock.className = 'treasury-block';

  const labelEl = document.createElement('div');
  labelEl.className = 'treasury-label';
  labelEl.textContent = 'Treasury · FY26';

  const rowEl = document.createElement('div');
  rowEl.className = 'treasury-row';

  const cashEl = document.createElement('span');
  cashEl.className = 'treasury-cash tabular';
  cashEl.setAttribute('data-testid', 'treasury-cash');
  cashEl.textContent = '$650k';

  const burnEl = document.createElement('span');
  burnEl.className = 'burn-badge tabular is-positive';
  burnEl.setAttribute('data-testid', 'treasury-burn');
  burnEl.textContent = '+$0/mo';

  rowEl.append(cashEl, burnEl);

  const subRow = document.createElement('div');
  subRow.className = 'treasury-subrow';

  const fiscalMini = document.createElement('span');
  fiscalMini.className = 'fiscal-mini tabular';
  fiscalMini.textContent = 'M1 Jan · Q1';

  const runwayEl = document.createElement('span');
  runwayEl.className = 'runway-pill tabular hidden';
  runwayEl.setAttribute('data-testid', 'runway-pill');

  const previewEl = document.createElement('span');
  previewEl.className = 'preview-delta tabular hidden';
  previewEl.setAttribute('data-testid', 'preview-delta');

  subRow.append(fiscalMini, runwayEl, previewEl);
  treasuryBlock.append(labelEl, rowEl, subRow);

  // CENTER: 12-Month Board Trajectory SVG Sparkline (50%)
  const sparkBlock = document.createElement('div');
  sparkBlock.className = 'sparkline-block';

  const sparkHeader = document.createElement('div');
  sparkHeader.className = 'sparkline-header';

  const sparkTitle = document.createElement('span');
  sparkTitle.textContent = '12-Month Board Profit Trajectory';

  const legend = document.createElement('span');
  legend.className = 'sparkline-legend';
  const tItem = document.createElement('span');
  tItem.className = 'legend-item';
  const tSw = document.createElement('span');
  tSw.className = 'legend-swatch is-target';
  tItem.append(tSw, document.createTextNode('Target'));

  const aItem = document.createElement('span');
  aItem.className = 'legend-item';
  const aSw = document.createElement('span');
  aSw.className = 'legend-swatch is-actual';
  aItem.append(aSw, document.createTextNode('Actual'));

  legend.append(tItem, aItem);
  sparkHeader.append(sparkTitle, legend);

  const VB_W = 540;
  const VB_H = 46;
  const PAD_L = 10;
  const PAD_R = 14;
  const PAD_T = 13;
  const PAD_B = 11;
  const PLOT_W = VB_W - PAD_L - PAD_R;
  const PLOT_H = VB_H - PAD_T - PAD_B;

  const sparkSvg = svgEl('svg', {
    class: 'sparkline-svg',
    viewBox: `0 0 ${VB_W} ${VB_H}`,
    preserveAspectRatio: 'none',
    role: 'img',
    'aria-label': '12-month board profit trajectory sparkline'
  });

  const months = fiscalCalendar?.months || [];
  const targets = months.map((m) => m.targetProfit || 0);
  const maxTarget = Math.max(140000, ...targets);
  const minVal = -40000;
  const maxVal = maxTarget * 1.18;

  const xForMonth = (mFloat) => PAD_L + ((Math.max(0, Math.min(12, mFloat))) / 12) * PLOT_W;
  const yForVal = (v) => {
    const clamped = Math.max(minVal, Math.min(maxVal, v));
    const t = (clamped - minVal) / (maxVal - minVal);
    return PAD_T + (1 - t) * PLOT_H;
  };

  // Zero profit line
  const zeroY = yForVal(0);
  svgEl('line', { class: 'spark-zero', x1: PAD_L, y1: zeroY, x2: VB_W - PAD_R, y2: zeroY }, sparkSvg);

  // Q1–Q4 gridlines and labels
  for (let q = 0; q < 4; q++) {
    const qx = xForMonth(q * 3);
    svgEl('line', { class: 'spark-gridline', x1: qx, y1: PAD_T - 2, x2: qx, y2: VB_H - PAD_B }, sparkSvg);
    const lbl = svgEl('text', { class: 'spark-q-label', x: qx + 4, y: VB_H - 1 }, sparkSvg);
    lbl.textContent = `Q${q + 1}`;
  }
  svgEl('line', { class: 'spark-gridline', x1: xForMonth(12), y1: PAD_T - 2, x2: xForMonth(12), y2: VB_H - PAD_B }, sparkSvg);

  // Dotted Board Target Line
  const targetPts = [`${xForMonth(0).toFixed(1)},${yForVal((targets[0] || 16000) * 0.7).toFixed(1)}`];
  for (let i = 0; i < months.length; i++) {
    targetPts.push(`${xForMonth(i + 1).toFixed(1)},${yForVal(targets[i]).toFixed(1)}`);
  }
  svgEl('polyline', { class: 'spark-target-line', points: targetPts.join(' ') }, sparkSvg);

  // Seasonal milestone icons (🐶 Viral Q2, 🎄 Q4 Peak)
  const viralMonth = months.find((m) => m.milestoneIcon === '🐶');
  if (viralMonth) {
    const mx = xForMonth(viralMonth.month - 0.5);
    const icon = svgEl('text', { class: 'spark-milestone', x: mx, y: 10, 'text-anchor': 'middle' }, sparkSvg);
    icon.textContent = '🐶';
  }
  const holidayMonth = months.find((m) => m.milestoneIcon === '🎄');
  if (holidayMonth) {
    const mx = xForMonth(holidayMonth.month - 0.5);
    const icon = svgEl('text', { class: 'spark-milestone', x: mx, y: 10, 'text-anchor': 'middle' }, sparkSvg);
    icon.textContent = '🎄';
  }

  // Dynamic Actual line + playhead
  const actualLine = svgEl('polyline', { class: 'spark-actual-line', points: '' }, sparkSvg);
  const playheadLine = svgEl('line', { class: 'spark-playhead', x1: PAD_L, y1: PAD_T - 2, x2: PAD_L, y2: VB_H - PAD_B }, sparkSvg);
  const playheadDot = svgEl('circle', { class: 'spark-playhead-dot', cx: PAD_L, cy: zeroY, r: 4 }, sparkSvg);

  sparkBlock.append(sparkHeader, sparkSvg);

  // RIGHT: Time Speed Cluster & ••• Menu (24%)
  const controlsBlock = document.createElement('div');
  controlsBlock.className = 'controls-block';

  const cluster = document.createElement('div');
  cluster.className = 'speed-cluster';
  cluster.setAttribute('role', 'group');
  cluster.setAttribute('aria-label', 'Simulation speed');

  const btnPause = makeSpeedBtn('⏸ PAUSED', 'Space', 'speed-btn is-pause', 0, () => callbacks.onSetSpeed(0));
  const btn1x = makeSpeedBtn('▶ 1x', '1', 'speed-btn', 1, () => callbacks.onSetSpeed(1));
  const btn2x = makeSpeedBtn('▶▶ 2x', '2', 'speed-btn', 2, () => callbacks.onSetSpeed(2));
  btnPause.setAttribute('data-testid', 'btn-pause');
  btn1x.setAttribute('data-testid', 'btn-speed-1');
  btn2x.setAttribute('data-testid', 'btn-speed-2');

  cluster.append(btnPause, btn1x, btn2x);

  const menuBtn = document.createElement('button');
  menuBtn.type = 'button';
  menuBtn.className = 'menu-btn';
  menuBtn.setAttribute('aria-label', 'Open settings menu');
  menuBtn.setAttribute('aria-haspopup', 'menu');
  menuBtn.setAttribute('aria-expanded', 'false');
  menuBtn.setAttribute('data-testid', 'btn-menu');
  menuBtn.textContent = '•••';
  menuBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    callbacks.onToggleMenu();
  });

  controlsBlock.append(cluster, menuBtn);
  stripEl.append(treasuryBlock, sparkBlock, controlsBlock);

  // Menu popover state helper
  function renderMenu({ open, darkTheme, muted, autoResume, reduceMotion }) {
    menuBtn.setAttribute('aria-expanded', String(open));
    menuEl.classList.toggle('hidden', !open);
    if (!open) return;

    menuEl.textContent = '';

    const items = [
      { label: 'Dark Slate Theme', state: darkTheme ? 'ON' : 'OFF', on: darkTheme, testId: 'menu-theme', action: callbacks.onToggleTheme },
      { label: 'Audio Chimes', state: muted ? 'OFF' : 'ON', on: !muted, testId: 'menu-audio', action: callbacks.onToggleAudio },
      { label: 'Auto-Resume Incidents', state: autoResume ? 'ON' : 'OFF', on: autoResume, testId: 'menu-autoresume', action: callbacks.onToggleAutoResume },
      { label: 'Reduce Motion', state: reduceMotion ? 'ON' : 'OFF', on: reduceMotion, testId: 'menu-motion', action: callbacks.onToggleReduceMotion }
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
        it.action();
      });
      menuEl.appendChild(btn);
    }

    const d1 = document.createElement('div');
    d1.className = 'menu-divider';
    menuEl.appendChild(d1);

    const scoresBtn = document.createElement('button');
    scoresBtn.type = 'button';
    scoresBtn.className = 'menu-item';
    scoresBtn.setAttribute('role', 'menuitem');
    scoresBtn.setAttribute('data-testid', 'menu-scores');
    scoresBtn.textContent = 'Local High Scores';
    scoresBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      callbacks.onOpenScores();
    });

    const restartBtn = document.createElement('button');
    restartBtn.type = 'button';
    restartBtn.className = 'menu-item is-danger';
    restartBtn.setAttribute('role', 'menuitem');
    restartBtn.setAttribute('data-testid', 'menu-restart');
    restartBtn.textContent = 'Restart FY26 (New Seed)';
    restartBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      callbacks.onRestart();
    });

    menuEl.append(scoresBtn, restartBtn);
  }

  function makeSpeedBtn(label, kbdHint, cls, val, onClick) {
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
    b.addEventListener('click', onClick);
    return b;
  }

  function update(state, previewInfo = null) {
    if (!state) return;
    const t = state.treasury;

    // Cash
    cashEl.textContent = formatMoney(t.cash, { compact: true });
    cashEl.classList.toggle('is-overdraft', t.cash < 0);

    // Net Monthly Burn
    const flow = Math.round(t.effectiveNetMonthlyCashFlow ?? t.netMonthlyCashFlow ?? 0);
    burnEl.textContent = `${flow >= 0 ? '● ' : '◆ '}${formatMoney(flow, { signed: true, compact: true })}/mo`;
    burnEl.classList.toggle('is-positive', flow >= 0);
    burnEl.classList.toggle('is-negative', flow < 0);

    // Fiscal date
    const mData = months[state.month - 1];
    const mLabel = mData ? mData.label : `M${state.month}`;
    fiscalMini.textContent = `M${state.month} ${mLabel} · Q${state.quarter}`;

    // Preview Delta (Selection IS Preview)
    if (previewInfo && previewInfo.label) {
      previewEl.textContent = previewInfo.label;
      previewEl.classList.remove('hidden');
      previewEl.classList.toggle('is-insufficient', !previewInfo.valid);
      runwayEl.classList.add('hidden');
    } else {
      previewEl.classList.add('hidden');
      // Conditional Runway pill (ONLY when burn < 0)
      if (flow < 0 && t.runwayMonths !== null && t.runwayMonths !== undefined) {
        const mo = Math.max(0, t.runwayMonths);
        runwayEl.textContent = `▲ ${mo < 1 ? '<1' : mo.toFixed(1)} mo runway`;
        runwayEl.classList.remove('hidden');
        runwayEl.classList.toggle('is-critical', mo < 3);
      } else {
        runwayEl.classList.add('hidden');
      }
    }

    // Actual Profit Sparkline
    const history = state.boardHistory || [];
    const curX = (state.month - 1) + (state.monthProgress || 0);
    const curProfit = t.monthActualProfit !== undefined && state.phase !== 'title'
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
    if (state.phase !== 'title') {
      pts.push(`${xForMonth(curX).toFixed(1)},${yForVal(curProfit).toFixed(1)}`);
    }
    actualLine.setAttribute('points', pts.join(' '));
    actualLine.classList.toggle('is-negative', curProfit < 0);

    const px = xForMonth(curX);
    const py = yForVal(curProfit);
    playheadLine.setAttribute('x1', px.toFixed(1));
    playheadLine.setAttribute('x2', px.toFixed(1));
    playheadDot.setAttribute('cx', px.toFixed(1));
    playheadDot.setAttribute('cy', py.toFixed(1));

    // Speed buttons state
    const isPaused = state.speed === 0 || state.phase !== 'running';
    btnPause.setAttribute('aria-pressed', String(isPaused));
    btn1x.setAttribute('aria-pressed', String(!isPaused && state.speed === 1));
    btn2x.setAttribute('aria-pressed', String(!isPaused && state.speed === 2));
  }

  return { update, renderMenu };
}
