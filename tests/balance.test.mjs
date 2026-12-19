/**
 * Headless Strategy Balance Tests for Machine Speed (Gameplay Refinements Iteration 2)
 * Plays full 12-month runs exercising Pre-Q1 Kickoff, HR hiring, AI agent deployment & drift,
 * Quarterly Review upgrade picking (Human-speed builds), Live Office Feed alerts (OPEN_ALERT /
 * CHOOSE_INCIDENT_OPTION), red room activeEvent bars, and Status Report snapshots.
 */

import { assert, describe, test } from './assert.mjs';
import {
  MONTH_DURATION_SEC,
  createGame,
  dispatch,
  step,
} from '../public/src/engine/sim.js';

async function loadData() {
  const [fiscalCalendar, upgrades, incidents, initiatives, agents, candidates] = await Promise.all([
    fetch('../public/src/data/fiscalCalendar.json').then((r) => r.json()),
    fetch('../public/src/data/upgrades.json').then((r) => r.json()),
    fetch('../public/src/data/incidents.json').then((r) => r.json()),
    fetch('../public/src/data/initiatives.json').then((r) => r.json()),
    fetch('../public/src/data/agents.json').then((r) => r.json()),
    fetch('../public/src/data/candidates.json').then((r) => r.json()),
  ]);
  return { fiscalCalendar, upgrades, incidents, initiatives, agents, candidates };
}

const DATA = await loadData();

function assertNoBadNumbers(state, label) {
  for (const [k, v] of Object.entries(state.kpis)) {
    assert.ok(Number.isFinite(v), `${label}: KPI ${k} is finite (${v})`);
    assert.inRange(v, 0, 100, `${label}: KPI ${k} in [0,100]`);
  }
  for (const [k, v] of Object.entries(state.kpiRates || {})) {
    assert.ok(Number.isFinite(v), `${label}: kpiRate ${k} is finite (${v})`);
  }
  assert.ok(Number.isFinite(state.treasury.cash), `${label}: cash is finite`);
  assert.ok(Number.isFinite(state.treasury.netMonthlyCashFlow), `${label}: netMonthlyCashFlow is finite`);
  assert.ok(Number.isFinite(state.treasury.monthlyAgentCompute), `${label}: monthlyAgentCompute is finite`);
  for (const u of state.staff) {
    assert.inRange(u.burnout, 0, 100, `${label}: unit ${u.id} burnout in [0,100]`);
    if (u.kind === 'agent') {
      assert.inRange(u.skill, 0.5, 2.0, `${label}: agent ${u.id} skill in [0.5,2.0]`);
    } else if (u.skills) {
      for (const [dept, val] of Object.entries(u.skills)) {
        assert.inRange(val, 0.5, 2.0, `${label}: human ${u.id} skill.${dept} in [0.5,2.0]`);
      }
    }
  }
}

function tryPickQuarterlyUpgrades(state, candidates) {
  let s = state;
  for (const nodeId of candidates) {
    if (s.treasury.cash < 180000) break;
    const res = dispatch(s, { type: 'BUY_TECH', nodeId });
    if (res.events.some((e) => e.type === 'TECH_QUEUED')) {
      s = res.state;
    }
  }
  return s;
}

function playHybridRun(seed) {
  let s = createGame(DATA, { seed });
  s = dispatch(s, { type: 'START_GAME' }).state;
  assert.equal(s.phase, 'kickoff');

  // Kickoff: hire a strong Dev human (or best candidate for dev) + deploy 1 FetchBot in CX + start Q1 upgrades
  const bestDevCand = [...s.hr.candidates].sort((a, b) => (b.skills.dev || 0) - (a.skills.dev || 0))[0];
  s = dispatch(s, { type: 'HIRE_CANDIDATE', candidateId: bestDevCand.id, targetRoom: 'dev' }).state;
  s = dispatch(s, { type: 'DEPLOY_AGENT', modelId: 'agent_intern_bot', targetRoom: 'cx' }).state;
  s = tryPickQuarterlyUpgrades(s, ['dev_auto_tests', 'sec_sso_mfa', 'infra_autoscale']);
  s = dispatch(s, { type: 'START_QUARTER', speed: 1 }).state;

  let incidentsSeen = 0;
  let quartersReviewed = 0;
  let guard = 0;

  while (s.phase !== 'victory' && s.phase !== 'defeat' && guard < 1800) {
    guard += 1;

    if (s.phase === 'incident_call' && s.activeIncident) {
      incidentsSeen += 1;
      const blue = s.activeIncident.options.find((o) => o.isBlue && !o.locked);
      const safe = s.activeIncident.options.find((o) => !o.isBlue && !o.isWorstDefault);
      const chosen = blue || safe || s.activeIncident.options[0];
      s = dispatch(s, { type: 'CHOOSE_INCIDENT_OPTION', optionId: chosen.id }).state;
      continue;
    }

    if (s.phase === 'running' && s.pendingAlerts && s.pendingAlerts.length > 0) {
      const alert = s.pendingAlerts[0];
      s = dispatch(s, { type: 'OPEN_ALERT', alertId: alert.id }).state;
      continue;
    }

    if (s.phase === 'quarterly_review') {
      quartersReviewed += 1;
      const qRec = s.quarterlyResults[s.quarterlyResults.length - 1];
      assert.ok(qRec && qRec.spend && qRec.revenueFactors, 'Quarterly Status Report snapshot present');
      s = tryPickQuarterlyUpgrades(s, [
        'capex_sec_phish_keys',
        'dev_prompt_templates',
        'capex_infra_immutable_backups',
        'cx_help_docs',
        'capex_dev_eval_harness',
      ]);
      s = dispatch(s, { type: 'START_QUARTER', speed: 1 }).state;
      continue;
    }

    const r = step(s, 1.0);
    s = r.state;
    if (guard % 60 === 0) {
      assertNoBadNumbers(s, `seed=${seed} tick=${s.simTick}`);
    }
  }

  assertNoBadNumbers(s, `seed=${seed} final`);
  return { state: s, incidentsSeen, quartersReviewed };
}

describe('balance & pacing across full FY26 hybrid runs', () => {
  test('multiple seeds complete 12 months with kickoff, 3 quarterly reviews, AI drift, and victory', () => {
    const seeds = [20260401, 20260402, 20260403, 20260404];
    for (const seed of seeds) {
      const { state, incidentsSeen, quartersReviewed } = playHybridRun(seed);
      assert.equal(
        state.phase,
        'victory',
        `Expected victory for seed ${seed}, got ${state.phase} (${state.defeatReason}) at month ${state.month}`
      );
      assert.equal(state.month, 12);
      assert.equal(quartersReviewed, 3);
      assert.inRange(incidentsSeen, 6, 11, `Expected 6-11 live-feed incidents (1-3/quarter) for seed ${seed}, got ${incidentsSeen}`);
      assert.equal(state.quarterlyDriftLog.length, 3, 'AI Agent should drift in Q2, Q3, Q4');
      assert.ok(state.summary !== null);
      assert.ok(state.summary.finalValuation > 0);
      assert.inRange(state.summary.healthMultiplier, 0.5, 1.8);
      assert.ok(state.summary.techsCompleted >= 3, `Expected >= 3 completed upgrades, got ${state.summary.techsCompleted}`);
      assert.inRange(state.elapsedSec, MONTH_DURATION_SEC * 11.5, MONTH_DURATION_SEC * 12.2);
    }
  });
});
