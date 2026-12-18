/**
 * Headless Strategy Balance Tests for Machine Speed (7-Room Fauxel Pivot)
 * Plays full 12-month runs exercising HR hiring, AI agent deployment & drift,
 * Tech Tree deployment, incidents, and quarterly reviews.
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

function playHybridRun(seed) {
  let s = createGame(DATA, { seed });
  s = dispatch(s, { type: 'START_GAME' }).state;

  // Hire 1 human from HR into Dev (unlocks Dev Tech Tree!) + deploy 1 AI Agent into CX
  const cand = s.hr.candidates[0];
  s = dispatch(s, { type: 'HIRE_CANDIDATE', candidateId: cand.id, targetRoom: 'dev' }).state;
  s = dispatch(s, { type: 'DEPLOY_AGENT', modelId: 'agent_intern_bot', targetRoom: 'cx' }).state;

  let incidentsSeen = 0;
  let quartersReviewed = 0;
  let guard = 0;

  while (s.phase !== 'victory' && s.phase !== 'defeat' && guard < 1800) {
    guard += 1;

    if (s.phase === 'incident_call') {
      incidentsSeen += 1;
      const blue = s.activeIncident.options.find((o) => o.isBlue && !o.locked);
      const chosen = blue || s.activeIncident.options[0];
      s = dispatch(s, { type: 'CHOOSE_INCIDENT_OPTION', optionId: chosen.id }).state;
      continue;
    }

    if (s.phase === 'tactical_pause') {
      for (const room of ['dev', 'sec', 'infra', 'cx']) {
        if (s.departments[room].activeHazard && !s.departments[room].elasticOpexActive) {
          s = dispatch(s, { type: 'TOGGLE_OPEX', departmentId: room, active: true }).state;
        }
      }
      s = dispatch(s, { type: 'DEPLOY_AND_RESUME', speed: 1 }).state;
      continue;
    }

    if (s.phase === 'quarterly_review') {
      quartersReviewed += 1;
      const pick = s.pendingInitiativeChoices[0];
      s = dispatch(s, { type: 'CHOOSE_INITIATIVE', initiativeId: pick.id }).state;
      if (s.treasury.cash > 280000) {
        for (const nodeId of ['sec_sso_mfa', 'capex_sec_phish_keys', 'dev_auto_tests']) {
          const buyRes = dispatch(s, { type: 'BUY_TECH', nodeId });
          if (buyRes.events[0]?.type === 'TECH_QUEUED') {
            s = buyRes.state;
            break;
          }
        }
      }
      continue;
    }

    for (const room of ['dev', 'sec', 'infra', 'cx']) {
      if (s.departments[room].idleWarning) {
        s = dispatch(s, { type: 'TOGGLE_OPEX', departmentId: room, active: false }).state;
      }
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
  test('multiple seeds complete 12 months with 6-7 incidents, 3 reviews, AI drift, and victory', () => {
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
      assert.inRange(incidentsSeen, 6, 7, `Expected 6-7 incidents for seed ${seed}, got ${incidentsSeen}`);
      assert.equal(state.quarterlyDriftLog.length, 3, 'AI Agent should drift in Q2, Q3, Q4');
      assert.ok(state.summary !== null);
      assert.ok(state.summary.finalValuation > 0);
      assert.inRange(state.summary.healthMultiplier, 0.5, 1.8);
      assert.ok(state.summary.techsCompleted >= 1, 'Expected at least 1 deployed Tech Tree node');
      assert.inRange(state.elapsedSec, MONTH_DURATION_SEC * 11.5, MONTH_DURATION_SEC * 12.2);
    }
  });
});
