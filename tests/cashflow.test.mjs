/**
 * Cash-Flow Twin Bar Layout & Engine P&L Reconciliation Tests
 */

import { assert, describe, test } from './assert.mjs';
import { loadTestData } from './loadData.mjs';
import {
  MONTH_DURATION_SEC,
  createGame,
  dispatch,
  getRunSummary,
  step,
} from '../public/src/engine/sim.js';
import { computeCashFlowLayout } from '../public/src/ui/cashFlowBars.js';

const DATA = await loadTestData();

describe('cashFlowBars.computeCashFlowLayout', () => {
  test('surplus layout sets surplusGap spanning costEndX..revW and no deficit overhang', () => {
    const layout = computeCashFlowLayout({
      revenue: 150000,
      slices: [
        { key: 'people', amount: 50000 },
        { key: 'ai', amount: 25000 },
        { key: 'tech', amount: 15000 },
      ],
      totalWidth: 260,
    });

    assert.equal(layout.isDeficit, false);
    assert.equal(layout.rev, 150000);
    assert.equal(layout.totalCosts, 90000);
    assert.equal(layout.net, 60000);
    assert.equal(layout.deficitOverhang, null);
    assert.ok(layout.surplusGap !== null, 'Expected surplusGap for surplus');
    assert.closeTo(layout.surplusGap.x, layout.costEndX, 1e-6);
    assert.closeTo(layout.surplusGap.x + layout.surplusGap.w, layout.revW, 1e-6);
    assert.equal(layout.segments.length, 3);
    const segSum = layout.segments.reduce((s, seg) => s + seg.w, 0);
    assert.closeTo(segSum, layout.costEndX, 1e-6);
    assert.closeTo(layout.revW, 260, 1e-6);
  });

  test('break-even layout has no surplusGap and no deficitOverhang', () => {
    const layout = computeCashFlowLayout({
      revenue: 100000,
      slices: [
        { key: 'people', amount: 60000 },
        { key: 'tech', amount: 40000 },
      ],
      totalWidth: 260,
    });

    assert.equal(layout.isDeficit, false);
    assert.equal(layout.net, 0);
    assert.equal(layout.surplusGap, null);
    assert.equal(layout.deficitOverhang, null);
    assert.closeTo(layout.revW, layout.costEndX, 1e-6);
  });

  test('deficit layout sets isDeficit and deficitOverhang spanning revW..costEndX', () => {
    const layout = computeCashFlowLayout({
      revenue: 80000,
      slices: [
        { key: 'people', amount: 70000 },
        { key: 'ai', amount: 30000 },
        { key: 'loss', amount: 20000 },
      ],
      totalWidth: 260,
    });

    assert.equal(layout.isDeficit, true);
    assert.equal(layout.net, -40000);
    assert.ok(layout.revW < layout.costEndX, 'revW should be left of costEndX in deficit');
    assert.equal(layout.surplusGap, null);
    assert.ok(layout.deficitOverhang !== null, 'Expected deficitOverhang in deficit');
    assert.closeTo(layout.deficitOverhang.x, layout.revW, 1e-6);
    assert.closeTo(layout.deficitOverhang.x + layout.deficitOverhang.w, layout.costEndX, 1e-6);
  });

  test('small slice clamping keeps sliver >= minSlicePx while preserving total cost width', () => {
    const layout = computeCashFlowLayout({
      revenue: 200000,
      slices: [
        { key: 'people', amount: 100000 },
        { key: 'tech', amount: 1500 },
      ],
      totalWidth: 260,
      minSlicePx: 3,
    });

    const techSeg = layout.segments.find((s) => s.key === 'tech');
    assert.ok(techSeg !== undefined, 'Expected tech segment');
    assert.ok(techSeg.w >= 3, `Expected tech sliver >= 3px, got ${techSeg.w}`);
    const expectedCostW = (101500 / 200000) * 260;
    const sumW = layout.segments.reduce((s, seg) => s + seg.w, 0);
    assert.closeTo(sumW, expectedCostW, 0.1);
    assert.closeTo(layout.costEndX, expectedCostW, 0.1);
  });

  test('tiny total costs with multiple slices never overflow costTotalW or yield NaN', () => {
    const layout = computeCashFlowLayout({
      revenue: 1000000,
      slices: [
        { key: 'people', amount: 1000 },
        { key: 'ai', amount: 1000 },
        { key: 'tech', amount: 1000 },
        { key: 'loss', amount: 1000 },
      ],
      totalWidth: 260,
      minSlicePx: 3,
    });

    const expectedCostW = (4000 / 1000000) * 260;
    assert.closeTo(layout.costEndX, expectedCostW, 0.05);
    assert.ok(Number.isFinite(layout.costEndX));
    for (const seg of layout.segments) {
      assert.ok(Number.isFinite(seg.x) && Number.isFinite(seg.w) && seg.w > 0);
    }
  });

  test('ghost preview slice attaches at costEndX and toggles pushesOverRev accurately', () => {
    const within = computeCashFlowLayout({
      revenue: 150000,
      slices: [{ key: 'people', amount: 100000 }],
      previewAdd: 25000,
      previewCategory: 'people',
      totalWidth: 260,
    });
    assert.ok(within.ghost !== null);
    assert.equal(within.ghost.category, 'people');
    assert.equal(within.ghost.pushesOverRev, false);
    assert.closeTo(within.ghost.x, within.costEndX, 1e-6);

    const over = computeCashFlowLayout({
      revenue: 150000,
      slices: [{ key: 'people', amount: 135000 }],
      previewAdd: 25000,
      previewCategory: 'ai',
      totalWidth: 260,
    });
    assert.ok(over.ghost !== null);
    assert.equal(over.ghost.category, 'ai');
    assert.equal(over.ghost.pushesOverRev, true);
    assert.closeTo(over.ghost.x, over.costEndX, 1e-6);
    assert.ok(over.ghost.x + over.ghost.w <= 260 + 1e-6);
  });

  test('zero revenue and zero costs edge cases never produce NaN or Infinity', () => {
    const zeroAll = computeCashFlowLayout({ revenue: 0, slices: [], totalWidth: 260 });
    assert.equal(zeroAll.isDeficit, false);
    assert.equal(zeroAll.revW, 0);
    assert.equal(zeroAll.costEndX, 0);
    assert.equal(zeroAll.segments.length, 0);
    assert.equal(zeroAll.ghost, null);
    assert.equal(zeroAll.surplusGap, null);
    assert.equal(zeroAll.deficitOverhang, null);
    assert.ok(Number.isFinite(zeroAll.scale) && zeroAll.scale >= 1);

    const zeroRev = computeCashFlowLayout({
      revenue: 0,
      slices: [{ key: 'people', amount: 50000 }],
      totalWidth: 260,
    });
    assert.equal(zeroRev.isDeficit, true);
    assert.equal(zeroRev.revW, 0);
    assert.closeTo(zeroRev.costEndX, 260, 1e-6);
    assert.ok(zeroRev.deficitOverhang !== null);
  });
});

describe('engine quarterly P&L vs capital outlays ledger split', () => {
  test('agentSetup, capex, and hrFees track cleanly and Q1 P&L reconciles to actualProfit within $5', () => {
    let s = createGame(DATA, { seed: 4242, startPhase: 'kickoff' });
    s.plannedIncidentMonths = [];
    s.plannedPoachingSlots = [];

    const cand = s.hr.candidates[0];
    assert.ok(cand, 'Expected at least one HR candidate');
    const agentModel = DATA.agents.models[0];
    assert.ok(agentModel, 'Expected at least one AI agent model');
    const tech = DATA.upgrades.capex.find((u) => u.capexCost > 0 && u.capexCost <= 80000);
    assert.ok(tech, 'Expected an affordable tech upgrade');

    // Hire candidate (non-P&L hrFees)
    let res = dispatch(s, { type: 'HIRE_CANDIDATE', candidateId: cand.id, targetRoom: 'dev' });
    assert.ok(res.events.every((e) => e.type !== 'ACTION_REJECTED'), 'Hire should succeed');
    s = res.state;

    // Deploy AI bot (non-P&L agentSetup inside agentCompute)
    res = dispatch(s, { type: 'DEPLOY_AGENT', modelId: agentModel.id, targetRoom: 'dev' });
    assert.ok(res.events.every((e) => e.type !== 'ACTION_REJECTED'), 'Deploy agent should succeed');
    s = res.state;
    const deployedAgent = s.staff.find((u) => u.kind === 'agent' && u.modelId === agentModel.id);
    assert.ok(deployedAgent, 'Expected deployed agent in staff');

    // Buy tech upgrade (non-P&L CapEx)
    res = dispatch(s, { type: 'BUY_TECH', nodeId: tech.id });
    assert.ok(res.events.every((e) => e.type !== 'ACTION_REJECTED'), 'Buy tech should succeed');
    s = res.state;

    // Decommission AI bot (P&L wind-down fee inside agentCompute, NOT agentSetup)
    res = dispatch(s, { type: 'DECOMMISSION_AGENT', agentId: deployedAgent.id });
    assert.ok(res.events.every((e) => e.type !== 'ACTION_REJECTED'), 'Decommission should succeed');
    s = res.state;

    // Start Q1 and step 3 months to quarterly_review
    s = dispatch(s, { type: 'START_QUARTER', speed: 1 }).state;
    const totalSec = MONTH_DURATION_SEC * 3 + 5;
    let elapsed = 0;
    while (elapsed < totalSec && s.phase === 'running') {
      const stepped = step(s, 0.5);
      s = stepped.state;
      elapsed += 0.5;
    }

    assert.equal(s.phase, 'quarterly_review', 'Expected Q1 to reach quarterly_review');
    assert.equal(s.quarterlyResults.length, 1);

    const lastQ = s.quarterlyResults[0];
    const sp = lastQ.spend;
    assert.ok(sp.agentSetup > 0, `Expected agentSetup > 0, got ${sp.agentSetup}`);
    assert.ok(sp.capex > 0, `Expected capex > 0, got ${sp.capex}`);
    assert.ok(sp.hrFees > 0, `Expected hrFees > 0, got ${sp.hrFees}`);
    assert.ok(sp.agentCompute > sp.agentSetup, 'Expected wind-down fee in agentCompute - agentSetup');
    assert.equal(sp.hrShocks, 0, 'Hiring fee should not be tagged as hrShocks');

    const computedProfit =
      sp.revenue -
      (sp.payroll + (sp.agentCompute - sp.agentSetup) + sp.capexUpkeep + sp.incidentLoss + sp.hrShocks);
    assert.closeTo(
      computedProfit,
      lastQ.actualProfit,
      5,
      `Q1 P&L mismatch: computed=${computedProfit}, actualProfit=${lastQ.actualProfit}, spend=${JSON.stringify(sp)}`
    );

    // Also verify run summary exposes backward-compatible + new keys
    const summary = getRunSummary(s);
    assert.equal(summary.spendBreakdown.agentSetup, sp.agentSetup);
    assert.equal(summary.spendBreakdown.hrShocks, sp.hrShocks);
    assert.equal(summary.spendBreakdown.capex, sp.capex);
    assert.equal(summary.spendBreakdown.hrFees, sp.hrFees);
  });

  test('burnout severance and poaching retention bonus tag hrShocks and reconcile to actualProfit', () => {
    let s = createGame(DATA, { seed: 5151, startPhase: 'kickoff' });
    s.plannedIncidentMonths = [];
    s.plannedPoachingSlots = [];
    s = dispatch(s, { type: 'START_QUARTER', speed: 1 }).state;

    // 1. Trigger a poaching retention bonus (P&L hrFees + hrShocks)
    const targetHuman = s.staff.find((u) => u.kind === 'human');
    assert.ok(targetHuman, 'Expected starter human');
    s.pendingAlerts = [
      {
        id: 'alert_cf_poach',
        incidentId: 'poach_cf_test',
        kind: 'poaching',
        targetStaffId: targetHuman.id,
        targetStaffName: targetHuman.name,
        quarter: 1,
        title: `Poaching Alert: ${targetHuman.name}`,
        category: 'retention',
        severity: 2,
        damageProfile: 'short_term',
        remainingSec: 20,
        totalSec: 20,
        options: [
          {
            id: 'opt_bonus',
            label: 'Retention Bonus',
            retentionAction: 'bonus',
            costRange: [15000, 15000],
            isBlue: false,
            locked: false,
            isWorstDefault: false,
            roomImpacts: [],
          },
        ],
      },
    ];
    s = dispatch(s, { type: 'OPEN_ALERT', alertId: 'alert_cf_poach' }).state;
    s = dispatch(s, { type: 'CHOOSE_INCIDENT_OPTION', optionId: 'opt_bonus' }).state;
    assert.equal(s.treasury.quarterSpend.hrShocks, 15000);
    assert.equal(s.treasury.cumulativeSpend.hrShocks, 15000);

    // 2. Trigger burnout resignation severance (P&L hrFees + hrShocks)
    const burned = s.staff.find((u) => u.kind === 'human');
    const expectedSev = Math.round(burned.monthlySalary);
    burned.burnout = 99.8;
    s.departments[burned.room].activeEvent = {
      incidentId: 'burn_test',
      title: 'Test Outage',
      remainingWork: 500,
      totalWork: 500,
      drainPerMonth: {},
    };
    s = step(s, 0.5).state;
    assert.equal(s.treasury.quarterSpend.hrShocks, 15000 + expectedSev);
    assert.equal(s.treasury.cumulativeSpend.hrShocks, 15000 + expectedSev);

    // Clear active event so Q1 finishes cleanly
    for (const d of ['dev', 'sec', 'infra', 'cx']) {
      s.departments[d].activeEvent = null;
    }

    const totalSec = MONTH_DURATION_SEC * 3 + 5;
    let elapsed = 0;
    while (elapsed < totalSec && s.phase === 'running') {
      s = step(s, 0.5).state;
      elapsed += 0.5;
    }

    assert.equal(s.phase, 'quarterly_review');
    const lastQ = s.quarterlyResults[0];
    const sp = lastQ.spend;
    assert.equal(sp.hrShocks, 15000 + expectedSev);
    const computedProfit =
      sp.revenue -
      (sp.payroll + (sp.agentCompute - sp.agentSetup) + sp.capexUpkeep + sp.incidentLoss + sp.hrShocks);
    assert.closeTo(computedProfit, lastQ.actualProfit, 5);
  });
});
