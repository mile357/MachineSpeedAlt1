/**
 * Overlays Controller (overlays.js)
 * All overlays anchor BELOW the 72px Top Strip so Treasury & Sparkline remain visible.
 * Handles: Title Card, Incident Step-1 Call, Tactical Auto-Pause Banner,
 * Quarterly Initiative Draft, Board Report Card, and Local High Scores modal.
 */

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

export function createOverlays({ overlayEl, tacticalEl, callbacks }) {
  let lastRenderKey = '';

  function render({ state, showScoresModal, leaderboardEntries, personalBest }) {
    if (!state) return;

    // 1. Tactical Auto-Pause Floating Banner (does NOT block floorplan clicks!)
    if (state.phase === 'tactical_pause' && state.activeIncident && !showScoresModal) {
      const inc = state.activeIncident;
      const activeRooms = Object.values(state.departments).filter((d) => d.activeHazard).length;
      const key = `tactical|${inc.id}|${activeRooms}`;
      tacticalEl.classList.remove('hidden');
      if (tacticalEl.dataset.key !== key) {
        tacticalEl.dataset.key = key;
        tacticalEl.textContent = '';

        const txt = document.createElement('div');
        txt.className = 'tactical-banner-text';
        const title = document.createElement('div');
        title.className = 'tactical-banner-title';
        title.textContent = `◆ Tactical Pause · ${activeRooms} Active ${activeRooms === 1 ? 'Hazard' : 'Hazards'}`;
        const sub = document.createElement('div');
        sub.className = 'tactical-banner-sub';
        sub.textContent = 'Queue staff dispatches across rooms, then tap Deploy to start timers.';
        txt.append(title, sub);

        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'tactical-deploy-btn';
        btn.setAttribute('data-testid', 'btn-deploy-resume');
        btn.textContent = '▶ Deploy & Resume';
        btn.addEventListener('click', () => callbacks.onDeployAndResume());

        tacticalEl.append(txt, btn);
      }
    } else {
      tacticalEl.classList.add('hidden');
      tacticalEl.dataset.key = '';
    }

    // 2. Modal Overlay Selection (High Scores modal overrides phase overlay)
    let mode = 'none';
    if (showScoresModal) mode = 'scores';
    else if (state.phase === 'title') mode = 'title';
    else if (state.phase === 'incident_call' && state.activeIncident) mode = 'incident';
    else if (state.phase === 'quarterly_review') mode = 'quarterly';
    else if (state.phase === 'victory' || state.phase === 'defeat') mode = 'report';

    if (mode === 'none') {
      overlayEl.classList.add('hidden');
      lastRenderKey = 'none';
      return;
    }

    const renderKey = `${mode}|${state.seed}|${state.phase}|${state.activeIncident?.id || ''}|${state.quarter}|${(leaderboardEntries || []).length}|${personalBest?.finalValuation || 0}`;
    if (renderKey === lastRenderKey) return;
    lastRenderKey = renderKey;

    overlayEl.classList.remove('hidden');
    overlayEl.textContent = '';

    if (mode === 'title') renderTitle(state, personalBest);
    else if (mode === 'incident') renderIncidentCall(state);
    else if (mode === 'quarterly') renderQuarterlyReview(state);
    else if (mode === 'report') renderReportCard(state, personalBest);
    else if (mode === 'scores') renderScoresModal(leaderboardEntries);
  }

  function renderTitle(state, personalBest) {
    const card = document.createElement('div');
    card.className = 'overlay-card is-title';

    const eyebrow = document.createElement('span');
    eyebrow.className = 'eyebrow is-cobalt';
    eyebrow.textContent = 'Après Cyber · Park City, UT';

    const h1 = document.createElement('h1');
    h1.className = 'overlay-title title-wordmark';
    h1.textContent = 'Machine Speed';

    const body = document.createElement('p');
    body.className = 'overlay-body';
    body.textContent = 'Lead AI Pets Co. through FY26 as CIO: balance CapEx architecture, Elastic Cloud OpEx, and live multi-room incident triage before threats strike at machine speed.';

    const cta = document.createElement('button');
    cta.type = 'button';
    cta.className = 'cta-primary';
    cta.setAttribute('data-testid', 'btn-start');
    cta.textContent = 'Start FY26';
    cta.addEventListener('click', () => callbacks.onStartGame());

    const meta = document.createElement('div');
    meta.className = 'title-meta-row tabular';
    const seedSpan = document.createElement('span');
    seedSpan.textContent = `Board Seed: #${state.seed}`;
    meta.appendChild(seedSpan);
    const durSpan = document.createElement('span');
    durSpan.textContent = '12 Months · ~18 Min Run';
    meta.appendChild(durSpan);
    if (personalBest && personalBest.finalValuation > 0) {
      const bestSpan = document.createElement('span');
      bestSpan.textContent = `Local Best: ${formatMoney(personalBest.finalValuation)}`;
      meta.appendChild(bestSpan);
    }

    card.append(eyebrow, h1, body, cta, meta);
    overlayEl.appendChild(card);
  }

  function renderIncidentCall(state) {
    const inc = state.activeIncident;
    const card = document.createElement('div');
    card.className = 'overlay-card';

    const eyebrow = document.createElement('span');
    eyebrow.className = `eyebrow ${inc.severity >= 3 ? 'is-crimson' : 'is-amber'}`;
    const catLabel = String(inc.category || '').replace(/_/g, ' ').toUpperCase();
    eyebrow.textContent = `◆ Executive Call · ${catLabel} · Severity ${inc.severity}/3`;

    const h2 = document.createElement('h2');
    h2.className = 'overlay-title';
    h2.textContent = inc.title;

    const body = document.createElement('p');
    body.className = 'overlay-body';
    body.textContent = inc.summary;

    const grid = document.createElement('div');
    grid.className = 'options-grid';

    for (const opt of (inc.options || [])) {
      const isBlue = Boolean(opt.isBlue);
      const isLocked = Boolean(opt.locked);
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `option-card${isBlue ? (isLocked ? ' is-blue-locked' : ' is-blue') : ''}`;
      btn.disabled = isLocked;
      btn.setAttribute('data-testid', isBlue ? 'incident-opt-blue' : `incident-opt-${opt.id}`);

      const head = document.createElement('div');
      head.className = 'option-head';
      const title = document.createElement('span');
      title.className = 'option-title';
      title.textContent = isBlue ? `✦ ${opt.label}` : opt.label;
      head.appendChild(title);

      if (isBlue) {
        const tag = document.createElement('span');
        tag.className = 'option-tag';
        tag.textContent = isLocked
          ? `🔒 Requires: ${inc.blueOptionUpgradeName}`
          : `✦ UNLOCKED BY: ${inc.blueOptionUpgradeName}`;
        head.appendChild(tag);
      }

      const desc = document.createElement('span');
      desc.className = 'option-desc';
      desc.textContent = opt.description;

      const fx = document.createElement('span');
      fx.className = 'option-effects tabular';
      const parts = [];
      if (opt.cashDelta) parts.push(`${formatMoney(opt.cashDelta, { signed: true })} Cash`);
      for (const [k, v] of Object.entries(opt.kpiDeltas || {})) {
        if (v) parts.push(`${v > 0 ? '+' : ''}${v} ${shortKpiName(k)}`);
      }
      const hazCount = (opt.hazards || []).length;
      if (hazCount > 0) parts.push(`${hazCount} room ${hazCount === 1 ? 'hazard' : 'hazards'}`);
      fx.textContent = parts.join(' · ') || 'No immediate penalty';

      btn.append(head, desc, fx);
      if (!isLocked) {
        btn.addEventListener('click', () => callbacks.onChooseIncidentOption(opt.id));
      }
      grid.appendChild(btn);
    }

    card.append(eyebrow, h2, body, grid);
    overlayEl.appendChild(card);
  }

  function renderQuarterlyReview(state) {
    const card = document.createElement('div');
    card.className = 'overlay-card is-wide';

    const lastQ = state.quarterlyResults?.[state.quarterlyResults.length - 1];
    const eyebrow = document.createElement('span');
    eyebrow.className = `eyebrow ${lastQ?.missed ? 'is-amber' : 'is-emerald'}`;
    eyebrow.textContent = lastQ
      ? `${lastQ.missed ? '▲' : '●'} Q${lastQ.quarter} Board Review · ${lastQ.missed ? 'Target Missed' : 'Target Hit'}`
      : `Q${state.quarter} Board Review`;

    const h2 = document.createElement('h2');
    h2.className = 'overlay-title';
    h2.textContent = 'Select 1 Strategic Initiative';

    const body = document.createElement('p');
    body.className = 'overlay-body tabular';
    body.textContent = lastQ
      ? `Q${lastQ.quarter} Profit: ${formatMoney(lastQ.actualProfit, { signed: true })} vs. Board Target ${formatMoney(lastQ.targetProfit)}. Missed streak: ${state.missedQuarterStreak}/2. Pick one bet for next quarter.`
      : 'Pick one push-your-luck executive bet for the coming quarter.';

    const grid = document.createElement('div');
    grid.className = 'initiatives-grid';

    for (const init of (state.pendingInitiativeChoices || [])) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'initiative-card';
      btn.setAttribute('data-testid', `init-${init.id}`);

      const top = document.createElement('div');
      const title = document.createElement('div');
      title.className = 'initiative-title';
      title.textContent = init.title;
      const desc = document.createElement('p');
      desc.className = 'initiative-desc';
      desc.textContent = init.tagline;
      top.append(title, desc);

      const badges = document.createElement('div');
      badges.className = 'initiative-badges tabular';
      const ben = document.createElement('span');
      ben.className = 'delta-chip is-good';
      ben.textContent = `✓ ${init.benefitLabel}`;
      const cost = document.createElement('span');
      cost.className = 'delta-chip is-warn';
      cost.textContent = `▲ ${init.costLabel}`;
      badges.append(ben, cost);

      btn.append(top, badges);
      btn.addEventListener('click', () => callbacks.onChooseInitiative(init.id));
      grid.appendChild(btn);
    }

    card.append(eyebrow, h2, body, grid);
    overlayEl.appendChild(card);
  }

  function renderReportCard(state, personalBest) {
    const summary = state.summary;
    const isWin = summary?.outcome === 'victory';

    const card = document.createElement('div');
    card.className = 'overlay-card is-wide';

    const eyebrow = document.createElement('span');
    eyebrow.className = `eyebrow ${isWin ? 'is-emerald' : 'is-crimson'}`;
    eyebrow.textContent = isWin
      ? '● FY26 Board Report Card · Victory'
      : `◆ FY26 Terminated · ${formatDefeatReason(summary?.defeatReason)}`;

    const h2 = document.createElement('h2');
    h2.className = 'overlay-title';
    h2.textContent = summary?.archetype?.title || (isWin ? 'FY26 Complete' : 'Board Vote Ended Run');

    const tagline = document.createElement('p');
    tagline.className = 'overlay-body';
    tagline.textContent = summary?.archetype?.tagline || '';

    const hero = document.createElement('div');
    hero.className = 'report-hero';

    const valBox = document.createElement('div');
    valBox.className = 'report-stat-box';
    valBox.append(
      makeEl('div', 'report-stat-label', 'Final Enterprise Valuation'),
      makeEl('div', 'report-stat-value tabular', formatMoney(summary?.finalValuation || 0, { compact: false })),
      makeEl('div', 'report-stat-sub tabular', isWin
        ? `Cash ${formatMoney(summary.endingCash)} + Annualized Profit ${formatMoney(summary.annualizedMonth12Profit)} × ${summary.healthMultiplier.toFixed(2)}× Health`
        : `Survived ${summary?.monthsSurvived || state.month} of 12 months`)
    );

    const kpiBox = document.createElement('div');
    kpiBox.className = 'report-stat-box tabular';
    kpiBox.append(makeEl('div', 'report-stat-label', 'Final Department Posture'));
    const kpiText = document.createElement('div');
    kpiText.className = 'option-desc';
    const k = summary?.kpis || state.kpis;
    kpiText.textContent = `Exposure ${Math.round(k.aiExposure)}% · Security ${Math.round(k.securityPosture)}% · Uptime ${k.systemUptime.toFixed(1)}% · Trust ${Math.round(k.customerTrust)}%`;
    const incText = document.createElement('div');
    incText.className = 'option-effects';
    incText.textContent = `Incidents Resolved: ${summary?.incidentsResolved || 0} · ✦ Blue Options Used: ${summary?.blueOptionsUsed || 0}`;
    kpiBox.append(kpiText, incText);

    hero.append(valBox, kpiBox);

    // Spend Breakdown SVG bars
    const grid = document.createElement('div');
    grid.className = 'report-grid';

    const spendPanel = document.createElement('div');
    spendPanel.className = 'report-panel';
    spendPanel.appendChild(makeEl('div', 'report-stat-label', 'FY26 Spend Breakdown'));
    const sb = summary?.spendBreakdown || state.treasury.cumulativeSpend || {};
    const maxSpend = Math.max(100000, sb.capex || 0, sb.elasticOpex || 0, sb.payroll || 0, sb.incidentLoss || 0);
    const rows = [
      ['CapEx Built', sb.capex || 0, 'spend-capex'],
      ['Elastic OpEx', sb.elasticOpex || 0, 'spend-opex'],
      ['Payroll', sb.payroll || 0, 'spend-payroll'],
      ['Incident Loss', sb.incidentLoss || 0, 'spend-loss']
    ];
    for (const [label, amt, cls] of rows) {
      const r = document.createElement('div');
      r.className = 'spend-row tabular';
      const l = makeEl('span', '', label);
      const svg = svgEl('svg', { class: 'spend-svg', viewBox: '0 0 180 10', preserveAspectRatio: 'none', 'aria-hidden': 'true' });
      svgEl('rect', { class: 'spend-bg', x: 0, y: 0, width: 180, height: 10, rx: 5 }, svg);
      svgEl('rect', { class: cls, x: 0, y: 0, width: ((amt / maxSpend) * 180).toFixed(1), height: 10, rx: 5 }, svg);
      const a = makeEl('span', '', formatMoney(amt));
      r.append(l, svg, a);
      spendPanel.appendChild(r);
    }

    const bestPanel = document.createElement('div');
    bestPanel.className = 'report-panel';
    bestPanel.appendChild(makeEl('div', 'report-stat-label', 'Conference Benchmark'));
    const bestVal = personalBest ? formatMoney(personalBest.finalValuation, { compact: false }) : 'First Recorded Run';
    bestPanel.appendChild(makeEl('div', 'option-title tabular', `Local Best: ${bestVal}`));
    bestPanel.appendChild(makeEl('div', 'option-effects tabular', `Board Seed: #${state.seed}`));
    const viewScoresBtn = document.createElement('button');
    viewScoresBtn.type = 'button';
    viewScoresBtn.className = 'cta-secondary';
    viewScoresBtn.textContent = 'View Local Leaderboard';
    viewScoresBtn.addEventListener('click', () => callbacks.onOpenScores());
    bestPanel.appendChild(viewScoresBtn);

    grid.append(spendPanel, bestPanel);

    // Missed Blue Option / Next-Run Spark
    const spark = document.createElement('div');
    spark.className = 'spark-insight';
    if (summary?.missedBlueOption) {
      const m = summary.missedBlueOption;
      spark.textContent = `✦ Next-Run Spark: Build "${m.upgradeName}" earlier to unlock "${m.blueOptionLabel}" during "${m.incidentTitle}".`;
    } else {
      spark.textContent = '✦ Next-Run Spark: Try a new seed and push Q1/Q2 feature velocity earlier to test higher Machine Speed valuation multipliers.';
    }

    const actions = document.createElement('div');
    actions.className = 'report-actions';
    const seedNote = makeEl('span', 'option-effects tabular', 'Ready for next executive run');
    const replayBtn = document.createElement('button');
    replayBtn.type = 'button';
    replayBtn.className = 'cta-primary';
    replayBtn.setAttribute('data-testid', 'btn-replay');
    replayBtn.textContent = 'Run FY26 Again (New Seed)';
    replayBtn.addEventListener('click', () => callbacks.onRestart());
    actions.append(seedNote, replayBtn);

    card.append(eyebrow, h2, tagline, hero, grid, spark, actions);
    overlayEl.appendChild(card);
  }

  function renderScoresModal(entries) {
    const card = document.createElement('div');
    card.className = 'overlay-card';

    const eyebrow = makeEl('span', 'eyebrow is-cobalt', 'Local Booth Leaderboard');
    const h2 = makeEl('h2', 'overlay-title', 'Top FY26 Runs');

    if (!entries || entries.length === 0) {
      card.append(eyebrow, h2, makeEl('p', 'overlay-body', 'No completed runs recorded on this browser yet. Finish FY26 to claim #1.'));
    } else {
      const table = document.createElement('table');
      table.className = 'scores-table tabular';
      const thead = document.createElement('thead');
      const hr = document.createElement('tr');
      for (const h of ['#', 'Valuation', 'Archetype', 'Outcome', 'Seed']) {
        const th = document.createElement('th');
        th.textContent = h;
        hr.appendChild(th);
      }
      thead.appendChild(hr);
      const tbody = document.createElement('tbody');
      entries.slice(0, 10).forEach((e, idx) => {
        const tr = document.createElement('tr');
        for (const val of [
          `#${idx + 1}`,
          formatMoney(e.finalValuation, { compact: false }),
          e.archetype?.title || '—',
          e.outcome === 'victory' ? '● Victory' : `M${e.monthsSurvived} Defeat`,
          `#${e.seed}`
        ]) {
          const td = document.createElement('td');
          td.textContent = val;
          tr.appendChild(td);
        }
        tbody.appendChild(tr);
      });
      table.append(thead, tbody);
      card.append(eyebrow, h2, table);
    }

    const actions = document.createElement('div');
    actions.className = 'report-actions';
    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'cta-primary';
    closeBtn.setAttribute('data-testid', 'btn-close-scores');
    closeBtn.textContent = 'Close';
    closeBtn.addEventListener('click', () => callbacks.onCloseScores());
    actions.appendChild(makeEl('span', 'option-effects', 'Stored locally in browser'), closeBtn);
    card.appendChild(actions);

    overlayEl.appendChild(card);
  }

  return { render };
}

function makeEl(tag, cls, text) {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  n.textContent = text;
  return n;
}

function shortKpiName(k) {
  if (k === 'aiExposure') return 'Exposure';
  if (k === 'securityPosture') return 'Security';
  if (k === 'systemUptime') return 'Uptime';
  if (k === 'customerTrust') return 'Trust';
  return k;
}

function formatDefeatReason(r) {
  if (r === 'insolvency') return 'Insolvency (Overdraft Limit)';
  if (r === 'trust_collapse') return 'Customer Trust Collapsed';
  if (r === 'missed_quarters') return '2 Consecutive Missed Quarters';
  return 'Run Ended';
}
