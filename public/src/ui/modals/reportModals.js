/**
 * Board & Leaderboard Modals: Quarterly Status Slide, Year-End Report Card, High Scores (modals/reportModals.js)
 */

import { MISSED_QUARTER_HEALTH_PENALTY } from '../../engine/state.js';
import {
  svgEl,
  makeEl,
  formatMoney,
  VITAL_DEFS
} from '../shared.js';
import {
  makeModalHeader,
  makeStatBox,
  formatDefeatReason
} from './modalShared.js';
import {
  renderTwinCashFlowSvg,
  renderInlineSegmentedBarSvg
} from '../cashFlowBars.js';

export function renderQuarterlyStatusModal({ overlayEl, state, callbacks }) {
  const card = document.createElement('div');
  card.className = 'overlay-card is-wide is-status-slide';
  const lastQ = state.quarterlyResults?.[state.quarterlyResults.length - 1];
  const qNum = lastQ?.quarter ?? Math.max(1, state.quarter - 1);
  const missed = Boolean(lastQ?.missed);

  const totalMissed = state.missedQuartersTotal || (missed ? 1 : 0);
  const singlePen = MISSED_QUARTER_HEALTH_PENALTY.toFixed(2);
  const totalPen = (totalMissed * MISSED_QUARTER_HEALTH_PENALTY).toFixed(2);
  const missedHeadline = totalMissed > 1
    ? `Q${qNum} Missed Target (${totalMissed} missed · -${totalPen}× Health)`
    : `Q${qNum} Missed Target (-${singlePen}× FY26 Health)`;

  card.appendChild(makeModalHeader(
    `${missed ? '▲' : '●'} Conference Room · Q${qNum} Board Status Report`,
    missed ? 'is-amber' : 'is-emerald',
    missed ? missedHeadline : `Q${qNum} Profit Target Met!`,
    false
  ));

  const kpiStrip = document.createElement('div');
  kpiStrip.className = 'status-hero-row tabular';
  const actualP = lastQ?.actualProfit ?? 0;
  const targetP = lastQ?.targetProfit ?? 0;
  const diffP = actualP - targetP;
  const ms = lastQ?.monthlySnapshot || state.treasury;

  kpiStrip.append(
    makeStatBox(`Q${qNum} Profit vs Target`, formatMoney(actualP, { signed: true }),
      `Target ${formatMoney(targetP)} (${formatMoney(diffP, { signed: true })})`, missed ? 'is-warn' : 'is-good'),
    makeStatBox('Cash on Hand', formatMoney(state.treasury.cash),
      `Monthly Run-Rate: ${formatMoney(ms.netMonthlyCashFlow, { signed: true })}/mo`, state.treasury.cash < 100000 ? 'is-warn' : 'is-good'),
    makeStatBox('FY26 Progress', `Q${qNum} / 4 Complete`,
      `Up Next: Q${state.quarter} Upgrade Selection`, 'is-neutral')
  );
  card.appendChild(kpiStrip);

  const midGrid = document.createElement('div');
  midGrid.className = 'report-grid';

  midGrid.append(
    buildKpiTrendPanel(state, lastQ, qNum),
    buildQuarterBudgetPanel(lastQ, qNum)
  );
  card.appendChild(midGrid);

  const actions = document.createElement('div');
  actions.className = 'report-actions';
  actions.appendChild(makeEl('span', 'option-effects', `Next: Click departments to pick Q${state.quarter} upgrades, then press ▶ 1x / 2x to start.`));
  const nextBtn = document.createElement('button');
  nextBtn.type = 'button';
  nextBtn.className = 'cta-primary';
  nextBtn.setAttribute('data-testid', 'btn-quarterly-plan');
  nextBtn.textContent = `Pick Q${state.quarter} Upgrades →`;
  nextBtn.addEventListener('click', () => callbacks.onCloseQuarterlySlide());
  actions.appendChild(nextBtn);
  card.appendChild(actions);

  overlayEl.appendChild(card);
}

function buildKpiTrendPanel(state, lastQ, qNum) {
  const chartPanel = document.createElement('div');
  chartPanel.className = 'report-panel';
  chartPanel.setAttribute('data-testid', 'quarterly-kpi-chart');
  chartPanel.appendChild(makeEl('div', 'report-stat-label', 'Department Scores Over Time'));

  const kpis = lastQ?.kpis || state.kpis;
  const history = Array.isArray(state.kpiHistory) && state.kpiHistory.length >= 2
    ? state.kpiHistory
    : [{ month: 0, ...kpis }, { month: qNum * 3, ...kpis }];

  const trendSeries = VITAL_DEFS.map((v) => ({ key: v.key, label: v.label, cls: v.room }));

  const latestSnap = history[history.length - 1] || kpis;
  const legend = document.createElement('div');
  legend.className = 'kpi-trend-legend tabular';
  for (const s of trendSeries) {
    const item = document.createElement('span');
    item.className = 'kpi-legend-item';
    const swatch = svgEl('svg', {
      class: 'kpi-legend-swatch',
      viewBox: '0 0 22 8',
      width: '22',
      height: '8',
      'aria-hidden': 'true'
    });
    svgEl('line', {
      class: `kpi-trend-line kpi-line-${s.cls}`,
      x1: '1',
      y1: '4',
      x2: '21',
      y2: '4',
      'stroke-width': '2.2',
      'stroke-linecap': 'round'
    }, swatch);
    item.append(
      swatch,
      makeEl('span', 'kpi-legend-label', s.label),
      makeEl('span', 'kpi-legend-val', `${Math.round(latestSnap?.[s.key] ?? kpis?.[s.key] ?? 0)}%`)
    );
    legend.appendChild(item);
  }
  chartPanel.appendChild(legend);

  const svgW = 320;
  const svgH = 124;
  const padL = 26;
  const padR = 12;
  const padT = 10;
  const padB = 20;
  const plotW = svgW - padL - padR;
  const plotH = svgH - padT - padB;
  const minM = Number(history[0]?.month ?? 0);
  const maxM = Math.max(minM + 1, Number(history[history.length - 1]?.month ?? qNum * 3));
  const xFor = (m) => padL + ((m - minM) / (maxM - minM)) * plotW;
  const yFor = (v) => padT + (1 - Math.max(0, Math.min(100, Number(v ?? 0))) / 100) * plotH;

  const svg = svgEl('svg', {
    class: 'kpi-trend-svg',
    viewBox: `0 0 ${svgW} ${svgH}`,
    role: 'img',
    'aria-label': 'Department scores trend over time'
  });

  for (const yVal of [0, 50, 100]) {
    const y = yFor(yVal).toFixed(1);
    svgEl('line', { class: yVal === 0 ? 'kpi-axis-line' : 'kpi-grid-line', x1: padL, y1: y, x2: svgW - padR, y2: y }, svg);
    const yLbl = svgEl('text', { class: 'kpi-axis-label', x: padL - 5, y: (Number(y) + 3).toFixed(1), 'text-anchor': 'end' }, svg);
    yLbl.textContent = String(yVal);
  }

  const tickMonths = [];
  for (const pt of history) {
    const m = Number(pt.month ?? 0);
    if (maxM <= 3 || m === 0 || m === maxM || m % 3 === 0) {
      if (!tickMonths.includes(m)) tickMonths.push(m);
    }
  }
  for (const m of tickMonths) {
    const x = xFor(m).toFixed(1);
    if (m > 0 && m % 3 === 0) {
      svgEl('line', { class: 'kpi-q-divider', x1: x, y1: padT, x2: x, y2: padT + plotH }, svg);
    }
    const xLbl = svgEl('text', {
      class: 'kpi-axis-label',
      x,
      y: svgH - 5,
      'text-anchor': m === minM ? 'start' : (m === maxM ? 'end' : 'middle')
    }, svg);
    xLbl.textContent = m === 0 ? 'Start' : `M${m}`;
  }

  for (const s of trendSeries) {
    const pts = history.map((pt) => `${xFor(Number(pt.month ?? 0)).toFixed(1)},${yFor(pt[s.key]).toFixed(1)}`);
    svgEl('polyline', {
      class: `kpi-trend-line kpi-line-${s.cls}`,
      points: pts.join(' '),
      fill: 'none',
      'stroke-width': '2.2',
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round'
    }, svg);
    const lastPt = history[history.length - 1];
    svgEl('circle', {
      class: `kpi-trend-dot kpi-dot-${s.cls}`,
      cx: xFor(Number(lastPt.month ?? maxM)).toFixed(1),
      cy: yFor(lastPt[s.key]).toFixed(1),
      r: '3.2'
    }, svg);
  }
  chartPanel.appendChild(svg);
  return chartPanel;
}

function makeCfLegendItem(key, labelText, extraCls = '') {
  const item = document.createElement('span');
  item.className = `cf-legend-item${extraCls ? ` ${extraCls}` : ''}`;
  const swatch = document.createElement('span');
  swatch.className = `cf-swatch is-${key}`;
  swatch.setAttribute('aria-hidden', 'true');
  item.append(swatch, document.createTextNode(labelText));
  return item;
}

function buildQuarterBudgetPanel(lastQ, qNum) {
  const sp = lastQ?.spend || {};
  const revAmt = sp.revenue || 0;
  const payrollAmt = sp.payroll || 0;
  const aiSetupAmt = sp.agentSetup || 0;
  const aiPlAmt = Math.max(0, (sp.agentCompute || 0) - aiSetupAmt);
  const techUpkeepAmt = sp.capexUpkeep || 0;
  const hrShocksAmt = sp.hrShocks || 0;
  const shocksAmt = (sp.incidentLoss || 0) + hrShocksAmt;
  const plOutAmt = payrollAmt + aiPlAmt + techUpkeepAmt + shocksAmt;
  const plNet = lastQ?.actualProfit ?? (revAmt - plOutAmt);
  const opProfit = lastQ?.operatingProfit;
  const marginPct = revAmt > 0 ? Math.round((plNet / revAmt) * 100) : 0;

  const capexAmt = sp.capex || 0;
  const hiringAmt = Math.max(0, (sp.hrFees || 0) - hrShocksAmt);
  const investTotal = capexAmt + hiringAmt + aiSetupAmt;

  const budgetPanel = document.createElement('div');
  budgetPanel.className = 'report-panel';
  budgetPanel.setAttribute('data-testid', 'quarterly-pnl-panel');

  // 1. Header Row
  const hdr = document.createElement('div');
  hdr.className = 'qcf-header tabular';
  hdr.append(
    makeEl('span', 'report-stat-label', `Q${qNum} P&L vs Revenue`),
    makeEl(
      'span',
      `qcf-net-pill ${plNet >= 0 ? 'is-good' : 'is-bad'}`,
      `${plNet >= 0 ? '● ' : '◆ '}${formatMoney(plNet, { signed: true })} (${marginPct}%)`
    )
  );
  budgetPanel.appendChild(hdr);

  // 2. Expanded Twin Paired Bars SVG
  budgetPanel.appendChild(renderTwinCashFlowSvg({
    idPrefix: 'q-cf',
    svgClass: 'qcf-bars-svg',
    width: 340,
    height: 24,
    barH: 9,
    gapY: 3,
    padY: 1.5,
    revenue: revAmt,
    slices: [
      { key: 'people', amount: payrollAmt },
      { key: 'ai', amount: aiPlAmt },
      { key: 'tech', amount: techUpkeepAmt },
      { key: 'loss', amount: shocksAmt }
    ],
    ariaLabel: `Q${qNum} P&L vs revenue: ${formatMoney(revAmt)} revenue vs ${formatMoney(plOutAmt)} P&L costs, net ${formatMoney(plNet, { signed: true })} (${marginPct}%)`
  }));

  // 3. P&L Summary + Color-Dot Breakdown
  const subParts = [`Rev ${formatMoney(revAmt)}`, `P&L Costs ${formatMoney(plOutAmt)}`];
  if (typeof opProfit === 'number' && shocksAmt > 0) {
    subParts.push(`Operating ${formatMoney(opProfit, { signed: true })}`);
  }
  budgetPanel.appendChild(makeEl('div', 'qcf-subline tabular', subParts.join(' · ')));

  const plLegend = document.createElement('div');
  plLegend.className = 'cf-legend-row is-quarterly tabular';
  plLegend.append(
    makeCfLegendItem('people', `Payroll ${formatMoney(payrollAmt)}`),
    makeCfLegendItem('ai', `AI ${formatMoney(aiPlAmt)}`),
    makeCfLegendItem('tech', `Tech Upkeep ${formatMoney(techUpkeepAmt)}`)
  );
  if (shocksAmt > 0) {
    plLegend.appendChild(makeCfLegendItem('loss', `Shocks ${formatMoney(shocksAmt)}`, 'is-loss'));
  }
  budgetPanel.appendChild(plLegend);

  // 4. Revenue Drivers Strip
  if (lastQ?.revenueFactors) {
    const rf = lastQ.revenueFactors;
    const seasonF = Number(rf.seasonalMultiplier ?? 1);
    const prodF = Number(rf.productFactor ?? 1);
    const upF = Number(rf.uptimeFactor ?? 1);
    const trustF = Number(rf.trustFactor ?? 1);
    const techBonusF = Number(rf.upgradeRevenueBonus ?? 1);
    const drvParts = [
      `Season ${seasonF.toFixed(2)}×`,
      `Prod ${prodF.toFixed(2)}×`,
      `Uptime ${upF.toFixed(2)}×`,
      `Cust ${trustF.toFixed(2)}×`
    ];
    if (techBonusF > 1.005) {
      drvParts.push(`Tech ${techBonusF.toFixed(2)}×`);
    }
    budgetPanel.appendChild(makeEl('div', 'qcf-drivers tabular', `Rev Drivers: ${drvParts.join(' · ')}`));
  }

  // 5. Below-the-Line Growth Investments Box
  const investBox = document.createElement('div');
  investBox.className = 'qcf-invest-box tabular';
  if (investTotal > 0) {
    const iHdr = document.createElement('div');
    iHdr.className = 'qcf-invest-head';
    iHdr.append(
      makeEl('span', '', 'Growth Investments (Cash · Not in Profit Target)'),
      makeEl('span', '', formatMoney(investTotal))
    );
    investBox.appendChild(iHdr);
    const investSvg = renderInlineSegmentedBarSvg({
      slices: [
        { key: 'tech', amount: capexAmt },
        { key: 'people', amount: hiringAmt },
        { key: 'ai', amount: aiSetupAmt }
      ],
      totalWidth: 340,
      height: 7,
      ariaLabel: `Q${qNum} growth investments totaling ${formatMoney(investTotal)}: CapEx ${formatMoney(capexAmt)}, Hiring ${formatMoney(hiringAmt)}, AI Setup ${formatMoney(aiSetupAmt)}`
    });
    investSvg.classList.add('qcf-invest-svg');
    investBox.appendChild(investSvg);
    const investLegend = document.createElement('div');
    investLegend.className = 'cf-legend-row is-quarterly tabular';
    if (capexAmt > 0) investLegend.appendChild(makeCfLegendItem('tech', `CapEx ${formatMoney(capexAmt)}`));
    if (hiringAmt > 0) investLegend.appendChild(makeCfLegendItem('people', `Hiring ${formatMoney(hiringAmt)}`));
    if (aiSetupAmt > 0) investLegend.appendChild(makeCfLegendItem('ai', `AI Setup ${formatMoney(aiSetupAmt)}`));
    investBox.appendChild(investLegend);
  } else {
    investBox.appendChild(makeEl('span', 'qcf-invest-empty', `No one-time Q${qNum} investments`));
  }
  budgetPanel.appendChild(investBox);

  if (lastQ?.driftEvents && lastQ.driftEvents.length > 0) {
    const driftWrap = document.createElement('div');
    driftWrap.className = 'drift-recap-row tabular';
    for (const d of lastQ.driftEvents.slice(0, 2)) {
      driftWrap.appendChild(makeEl(
        'span',
        `delta-chip drift-chip ${d.delta >= 0 ? 'is-good' : 'is-warn'}`,
        `🤖 ${d.agentName}: ${d.delta >= 0 ? '+' : ''}${d.delta.toFixed(2)}× → ${d.newSkill.toFixed(2)}×`
      ));
    }
    if (lastQ.driftEvents.length > 2) {
      const remaining = lastQ.driftEvents.slice(2);
      const moreChip = makeEl('span', 'delta-chip drift-chip is-more', `+${remaining.length} more`);
      moreChip.setAttribute(
        'title',
        remaining.map((d) => `${d.agentName}: ${d.delta >= 0 ? '+' : ''}${d.delta.toFixed(2)}× → ${d.newSkill.toFixed(2)}×`).join(' · ')
      );
      driftWrap.appendChild(moreChip);
    }
    budgetPanel.appendChild(driftWrap);
  }

  return budgetPanel;
}

function buildShareSummaryText(state) {
  const s = state?.summary || {};
  const isWin = s.outcome === 'victory';
  const outcomeLabel = isWin
    ? 'VICTORY'
    : `DEFEAT (${formatDefeatReason(s.defeatReason)}, M${s.monthsSurvived || state.month}/12)`;
  const val = formatMoney(s.finalValuation || 0, { compact: false });
  const arch = s.archetype?.title || (isWin ? 'FY26 Complete' : 'Run Ended');
  const cash = formatMoney(s.endingCash ?? state?.treasury?.cash ?? 0);
  const runRate = formatMoney(s.annualizedRunRateProfit ?? s.annualizedMonth12Profit ?? 0, { signed: true });
  const k = s.kpis || state?.kpis || {};
  const healthLine = `Product ${Math.round(k.productQuality ?? 0)}% · Security ${Math.round(k.securityPosture ?? 0)}% · Uptime ${Math.round(k.systemUptime ?? 0)}% · Customers ${Math.round(k.customerTrust ?? 0)}%`;
  return [
    `Machine Speed (Après Cyber) — ${outcomeLabel}`,
    `Valuation: ${val} | ${arch}`,
    `Cash: ${cash} | H2 Profit Run-Rate: ${runRate}/yr | Seed #${state.seed}`,
    `Dept Health: ${healthLine}`,
  ].join('\n');
}

async function copyTextToClipboard(text) {
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // fall through to legacy textarea fallback
  }
  try {
    if (typeof document !== 'undefined' && typeof document.createElement === 'function' && document.body) {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.setAttribute('aria-hidden', 'true');
      document.body.appendChild(ta);
      try {
        ta.select();
        return Boolean(typeof document.execCommand === 'function' && document.execCommand('copy'));
      } finally {
        ta.remove();
      }
    }
  } catch {
    // ignore fallback errors
  }
  return false;
}

export function renderReportCardModal({ overlayEl, state, personalBest, conferenceEntries, leaderboardMode, lastSubmitMeta, callbacks }) {
  const s = state.summary;
  const isWin = s?.outcome === 'victory';
  const card = document.createElement('div');
  card.className = 'overlay-card is-wide';
  card.appendChild(makeModalHeader(
    isWin ? '● FY26 Board Report Card · Victory' : `◆ Terminated · ${formatDefeatReason(s?.defeatReason)}`,
    isWin ? 'is-emerald' : 'is-crimson',
    s?.archetype?.title || (isWin ? 'FY26 Complete' : 'Run Ended'),
    false
  ));
  if (s?.archetype?.tagline) card.appendChild(makeEl('p', 'overlay-body', s.archetype.tagline));

  const hero = document.createElement('div');
  hero.className = 'report-hero';
  const runRate = s?.annualizedRunRateProfit ?? s?.annualizedMonth12Profit ?? 0;
  const runRateLabel = runRate < 0 ? '$0 (run-rate floor)' : formatMoney(runRate);
  const valBox = document.createElement('div');
  valBox.className = 'report-stat-box';
  valBox.append(
    makeEl('div', 'report-stat-label', 'Final Enterprise Valuation'),
    makeEl('div', 'report-stat-value tabular', formatMoney(s?.finalValuation || 0, { compact: false })),
    makeEl('div', 'report-stat-sub tabular', isWin
      ? `Cash ${formatMoney(s.endingCash)} + H2 Run-Rate ${runRateLabel} × ${s.healthMultiplier.toFixed(2)}× FY26 Health`
      : `Survived ${s?.monthsSurvived || state.month} / 12 months`)
  );
  const kpiBox = document.createElement('div');
  kpiBox.className = 'report-stat-box tabular';
  kpiBox.append(
    makeEl('div', 'report-stat-label', 'FY26 Office Snapshot'),
    makeEl('div', 'option-desc', `👤 ${s?.humanCount ?? 0} Humans · 🤖 ${s?.agentCount ?? 0} AI Bots · 🔧 ${s?.techsCompleted ?? 0} Upgrades Live`),
    makeEl('div', 'option-effects', `Incidents: ${s?.incidentsResolved || 0} · ✦ Blue Options: ${s?.blueOptionsUsed || 0}`)
  );
  if ((s?.burnoutResignations || 0) > 0) {
    kpiBox.appendChild(makeEl(
      'div',
      'report-burnout-note',
      `🔥 ${s.burnoutResignations} Burnout ${s.burnoutResignations === 1 ? 'Resignation' : 'Resignations'} (-${(s.burnoutPenalty || 0).toFixed(2)}× Health)`
    ));
  }
  if ((s?.missedQuartersTotal || 0) > 0) {
    kpiBox.appendChild(makeEl(
      'div',
      'report-missed-note',
      `▲ ${s.missedQuartersTotal} Missed ${s.missedQuartersTotal === 1 ? 'Quarter' : 'Quarters'} (-${(s.missedQuarterPenalty || 0).toFixed(2)}× Health)`
    ));
  }
  hero.append(valBox, kpiBox);

  const grid = document.createElement('div');
  grid.className = 'report-grid';
  const sb = s?.spendBreakdown || state.treasury.cumulativeSpend || {};
  const maxSpend = Math.max(100000, (sb.capex || 0) + (sb.capexUpkeep || 0), (sb.payroll || 0) + (sb.hrFees || 0), sb.agentCompute || 0, sb.incidentLoss || 0);
  const spendPanel = document.createElement('div');
  spendPanel.className = 'report-panel';
  spendPanel.appendChild(makeEl('div', 'report-stat-label', 'FY26 Spend Breakdown'));
  for (const [label, amt, cls, key] of [
    ['People & HR', (sb.payroll || 0) + (sb.hrFees || 0), 'spend-people', 'people'],
    ['AI Bots', sb.agentCompute || 0, 'spend-ai', 'ai'],
    ['Tech / CapEx', (sb.capex || 0) + (sb.capexUpkeep || 0), 'spend-tech', 'tech'],
    ['Incident Loss', sb.incidentLoss || 0, 'spend-loss', 'loss']
  ]) {
    const r = document.createElement('div');
    r.className = 'spend-row tabular';
    const svg = svgEl('svg', { class: 'spend-svg', viewBox: '0 0 140 9', preserveAspectRatio: 'none', 'aria-hidden': 'true' });
    svgEl('rect', { class: 'spend-bg', x: 0, y: 0, width: 140, height: 9, rx: 4.5 }, svg);
    svgEl('rect', { class: cls, x: 0, y: 0, width: ((amt / maxSpend) * 140).toFixed(1), height: 9, rx: 4.5 }, svg);
    const labelWrap = makeCfLegendItem(key, label);
    labelWrap.classList.add('spend-label-wrap');
    r.append(labelWrap, svg, makeEl('span', '', formatMoney(amt)));
    spendPanel.appendChild(r);
  }

  const bestPanel = document.createElement('div');
  bestPanel.className = 'report-panel';
  const isConfLive = leaderboardMode === 'conference';
  const confTop = isConfLive && conferenceEntries?.[0] ? conferenceEntries[0] : null;
  const isCustomSeed = lastSubmitMeta?.seedSource === 'custom' || lastSubmitMeta?.remoteReason === 'custom_seed';
  const remoteReason = lastSubmitMeta?.remoteReason;
  const needsRetry = Boolean(
    lastSubmitMeta
    && !lastSubmitMeta.savedToShared
    && !isCustomSeed
    && (remoteReason === 'rate_limited' || remoteReason === 'offline' || remoteReason === 'server_error')
  );
  let rankLine;
  if (lastSubmitMeta?.savedToShared && lastSubmitMeta.rank) {
    rankLine = `Conference Rank #${lastSubmitMeta.rank}${lastSubmitMeta.totalRuns ? ` of ${lastSubmitMeta.totalRuns}` : ''}`;
  } else if (lastSubmitMeta && !lastSubmitMeta.savedToShared && isCustomSeed) {
    rankLine = 'Custom Seed · Saved Locally';
  } else if (needsRetry) {
    if (remoteReason === 'rate_limited') {
      rankLine = 'Shared board busy — saved locally';
    } else if (remoteReason === 'offline') {
      rankLine = 'Offline — saved locally';
    } else {
      rankLine = 'Upload failed — saved locally';
    }
  } else if (confTop) {
    rankLine = `Conference #1: ${formatMoney(confTop.finalValuation, { compact: false })}`;
  } else {
    rankLine = `Local Best: ${personalBest ? formatMoney(personalBest.finalValuation, { compact: false }) : 'First Run!'}`;
  }
  bestPanel.append(
    makeEl('div', 'report-stat-label', isConfLive ? 'Live Conference Leaderboard' : 'High Scores'),
    makeEl('div', 'option-title tabular', rankLine),
    makeEl('div', 'option-effects tabular', `Seed #${state.seed}`)
  );
  if (needsRetry) {
    const retryBtn = document.createElement('button');
    retryBtn.type = 'button';
    retryBtn.className = 'cta-secondary';
    retryBtn.setAttribute('data-testid', 'btn-retry-upload');
    retryBtn.disabled = Boolean(lastSubmitMeta?.retrying);
    retryBtn.textContent = lastSubmitMeta?.retrying ? 'Retrying...' : 'Retry Upload';
    retryBtn.addEventListener('click', () => callbacks.onRetryLeaderboardUpload?.());
    bestPanel.appendChild(retryBtn);
  }
  const lbBtn = document.createElement('button');
  lbBtn.type = 'button';
  lbBtn.className = 'cta-secondary';
  lbBtn.setAttribute('data-testid', 'btn-view-leaderboard');
  lbBtn.textContent = isConfLive ? 'View Conference Board' : 'View Top Runs';
  lbBtn.addEventListener('click', () => callbacks.onOpenScores());
  bestPanel.appendChild(lbBtn);
  grid.append(spendPanel, bestPanel);

  const spark = document.createElement('div');
  spark.className = 'spark-insight';
  spark.textContent = s?.missedBlueOption
    ? `✦ Next-Run Spark: Build "${s.missedBlueOption.upgradeName}" earlier to unlock "${s.missedBlueOption.blueOptionLabel}".`
    : '✦ Next-Run Spark: Stack two Humans in a department to finish upgrades in half a quarter!';

  const actions = document.createElement('div');
  actions.className = 'report-actions';
  const copyBtn = document.createElement('button');
  copyBtn.type = 'button';
  copyBtn.className = 'cta-secondary';
  copyBtn.setAttribute('data-testid', 'btn-copy-result');
  copyBtn.textContent = 'Copy Result';
  let copyTimer = null;
  copyBtn.addEventListener('click', async () => {
    const ok = await copyTextToClipboard(buildShareSummaryText(state));
    if (copyTimer) clearTimeout(copyTimer);
    copyBtn.textContent = ok ? '✓ Copied!' : 'Copy Failed';
    copyTimer = setTimeout(() => {
      copyBtn.textContent = 'Copy Result';
      copyTimer = null;
    }, 2000);
  });
  const replay = document.createElement('button');
  replay.type = 'button';
  replay.className = 'cta-primary';
  replay.setAttribute('data-testid', 'btn-replay');
  replay.textContent = 'Run FY26 Again (New Seed)';
  replay.addEventListener('click', () => callbacks.onRestart());
  actions.append(makeEl('span', 'option-effects', 'Ready for next executive run'), copyBtn, replay);

  card.append(hero, grid, spark, actions);
  overlayEl.appendChild(card);
}

export function renderScoresModal({ overlayEl, conferenceEntries, localEntries, leaderboardMode, scoresScope, callbacks }) {
  const isConfLive = leaderboardMode === 'conference';
  const showingConf = isConfLive && scoresScope !== 'local';
  const entries = showingConf ? conferenceEntries : localEntries;

  const card = document.createElement('div');
  card.className = 'overlay-card is-wide';
  card.appendChild(makeModalHeader(
    isConfLive ? 'Après Cyber · Live Conference Board' : 'High Scores',
    'is-cobalt',
    showingConf ? 'Conference Top 10 (Random Seeds)' : 'Top Runs on This Device',
    true,
    () => callbacks.onCloseScores()
  ));

  if (isConfLive) {
    const scopeRow = document.createElement('div');
    scopeRow.className = 'scores-scope-row';
    scopeRow.setAttribute('role', 'group');
    scopeRow.setAttribute('aria-label', 'Leaderboard scope');
    for (const [id, label] of [
      ['conference', 'Conference Top 10'],
      ['local', 'This Device']
    ]) {
      const btn = document.createElement('button');
      btn.type = 'button';
      const active = (id === 'conference') === showingConf;
      btn.className = `scores-scope-btn${active ? ' is-active' : ''}`;
      btn.setAttribute('data-testid', `btn-scope-${id}`);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
      btn.textContent = label;
      btn.addEventListener('click', () => callbacks.onSwitchScoresScope?.(id));
      scopeRow.appendChild(btn);
    }
    card.appendChild(scopeRow);
  }

  if (!entries || entries.length === 0) {
    card.appendChild(makeEl(
      'p',
      'overlay-body',
      showingConf
        ? 'No conference runs submitted yet — finish FY26 on a random seed to claim #1!'
        : 'No completed runs recorded on this browser yet.'
    ));
  } else {
    const table = document.createElement('table');
    table.className = 'scores-table tabular';
    const thead = document.createElement('thead');
    const hr = document.createElement('tr');
    for (const h of ['#', 'Player', 'Valuation', 'Archetype', 'Outcome', 'Seed']) {
      hr.appendChild(makeEl('th', '', h));
    }
    thead.appendChild(hr);
    const tbody = document.createElement('tbody');
    entries.slice(0, 10).forEach((e, idx) => {
      const tr = document.createElement('tr');
      [
        `#${idx + 1}`,
        e.playerLabel || 'CIO',
        formatMoney(e.finalValuation, { compact: false }),
        e.archetype?.title || '—',
        e.outcome === 'victory' ? '● Victory' : `M${e.monthsSurvived} Defeat`,
        `#${e.seed}`
      ].forEach((v, colIdx) => {
        const td = makeEl('td', '', v);
        if (colIdx === 5 && e.seedSource === 'custom') {
          td.appendChild(makeEl('span', 'seed-custom-badge', 'Custom'));
        }
        tr.appendChild(td);
      });
      tbody.appendChild(tr);
    });
    table.append(thead, tbody);
    card.appendChild(table);
  }
  const actions = document.createElement('div');
  actions.className = 'report-actions';
  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'cta-primary';
  closeBtn.setAttribute('data-testid', 'btn-close-scores');
  closeBtn.textContent = 'Close';
  closeBtn.addEventListener('click', () => callbacks.onCloseScores());
  actions.append(
    makeEl(
      'span',
      'option-effects',
      showingConf
        ? 'Shared conference leaderboard · random seeds only'
        : 'Stored locally on this browser'
    ),
    closeBtn
  );
  card.appendChild(actions);
  overlayEl.appendChild(card);
}
