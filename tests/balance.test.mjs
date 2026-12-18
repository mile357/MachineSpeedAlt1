/**
 * Headless Strategy Balance Tests for Machine Speed
 * Plays full 12-month runs across multiple seeds and asserts pacing,
 * incident frequency (6-7), KPI bounds, and zero NaN/Infinity drift.
 */

import { assert, describe, test } from './assert.mjs';
import {
  MONTH_DURATION_SEC,
  createGame,
  dispatch,
  step,
} from '../public/src/engine/sim.js';

async function loadData() {
  const [fiscalCalendar, upgrades, incidents, initiatives] = await Promise.all([
    fetch('../public/src/data/fiscalCalendar.json').then((r) => r.json()),
    fetch('../public/src/data/upgrades.json').then((r) => r.json()),
    fetch('../public/src/data/incidents.json').then((r) => r.json()),
    fetch('../public/src/data/initiatives.json').then((r) => r.json()),
  ]);
  return { fiscalCalendar, upgrades, incidents, initiatives };
}

const DATA = await loadData();

function assertNoBadNumbers(state, label) {
  for (const [k, v] of Object.entries(state.kpis)) {
    assert.ok(Number.isFinite(v), `${label}: KPI ${k} is finite (${v})`);
    assert.inRange(v, 0, 100, `${label}: KPI ${k} in [0,100]`);
  }
  assert.ok(Number.isFinite(state.treasury.cash), `${label}: cash is finite`);
  assert.ok(Number.isFinite(state.treasury.netMonthlyCashFlow), `${label}: netMonthlyCashFlow is finite`);
  assert.ok(Number.isFinite(state.modifiers.devRevenueMultiplier), `${label}: devRevenueMultiplier is finite`);
  for (const m of state.staff) {
    assert.inRange(m.burnout, 0, 100, `${label}: staff ${m.id} burnout in [0,100]`);
  }
}

function playBalancedRun(seed) {
  let s = createGame(DATA, { seed });
  s = dispatch(s, { type: 'START_GAME' }).state;

  // Early balanced setup: hire 1 Dev for growth
  s = dispatch(s, { type: 'HIRE_STAFF', role: 'dev', departmentId: 'dev' }).state;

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
      // Turn on matching Elastic OpEx for active hazards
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
      // Invest in a CapEx upgrade if comfortably funded
      if (s.treasury.cash > 350000) {
        const capexTargets = [
          'capex_sec_phish_keys',
          'capex_infra_immutable_backups',
          'capex_dev_eval_harness',
        ];
        for (const id of capexTargets) {
          const buyRes = dispatch(s, { type: 'BUY_CAPEX', upgradeId: id });
          if (buyRes.events[0]?.type === 'CAPEX_PURCHASED') {
            s = buyRes.state;
            break;
          }
        }
      }
      continue;
    }

    // Turn off idle OpEx nudges promptly like an attentive executive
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

describe('balance & pacing across full FY26 runs', () => {
  test('multiple seeds complete 12 months with 6-7 incidents, 3 quarterly reviews, viable victory', () => {
    const seeds = [20260401, 20260402, 20260403, 20260404];
    for (const seed of seeds) {
      const { state, incidentsSeen, quartersReviewed } = playBalancedRun(seed);
      assert.equal(state.phase, 'victory', `Expected victory for seed ${seed}, got ${state.phase} (${state.defeatReason}) at month ${state.month}`);
      assert.equal(state.month, 12);
      assert.equal(quartersReviewed, 3);
      assert.inRange(incidentsSeen, 6, 7, `Expected 6-7 incidents for seed ${seed}, got ${incidentsSeen}`);
      assert.ok(state.summary !== null, 'Victory must populate summary');
      assert.ok(state.summary.finalValuation > 0, 'Final valuation must be positive');
      assert.inRange(state.summary.healthMultiplier, 0.5, 1.8);
      assert.ok(state.summary.archetype && state.summary.archetype.title, 'Archetype must have title');
      assert.inRange(state.elapsedSec, MONTH_DURATION_SEC * 11.5, MONTH_DURATION_SEC * 12.2);
    }
  });
});
