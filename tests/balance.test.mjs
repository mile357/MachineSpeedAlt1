/**
 * Headless Strategy Balance Tests for Machine Speed (Gameplay Refinements Iteration 3)
 * Verifies:
 * 1) Active multi-seed 12-month strategies (hiring early, pairing/shuffling into weak rooms & surges,
 *    answering live alerts & poaching dilemmas, buying upgrades) consistently achieve Victory.
 * 2) Naive "do nothing / never hire or move" strategy cannot coast to an easy Victory.
 */

import { assert, describe, test } from './assert.mjs';
import { loadTestData } from './loadData.mjs';
import {
  MONTH_DURATION_SEC,
  createGame,
  dispatch,
  step,
} from '../public/src/engine/sim.js';
import { SKILL_MIN } from '../public/src/engine/state.js';

const DATA = await loadTestData();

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
      assert.inRange(u.skill, SKILL_MIN, 2.0, `${label}: agent ${u.id} skill in [${SKILL_MIN},2.0]`);
    } else if (u.skills) {
      for (const [dept, val] of Object.entries(u.skills)) {
        assert.inRange(val, SKILL_MIN, 2.0, `${label}: human ${u.id} skill.${dept} in [${SKILL_MIN},2.0]`);
      }
    }
  }
}

function tryPickQuarterlyUpgrades(state, candidates, cashReserve = 95000) {
  let s = state;
  for (const nodeId of candidates) {
    if (s.treasury.cash < cashReserve) break;
    const res = dispatch(s, { type: 'BUY_TECH', nodeId });
    if (res.events.some((e) => e.type === 'TECH_QUEUED')) {
      s = res.state;
    }
  }
  return s;
}

function hireBestForRoom(state, targetRoom, maxCashFloor = 80000) {
  let s = state;
  if (s.treasury.cash < maxCashFloor) return s;
  const best = [...s.hr.candidates].sort((a, b) => (b.skills[targetRoom] || 0) - (a.skills[targetRoom] || 0))[0];
  if (!best || s.treasury.cash - best.hireFee < maxCashFloor - 25000) return s;
  const res = dispatch(s, { type: 'HIRE_CANDIDATE', candidateId: best.id, targetRoom });
  return res.events.some((e) => e.type === 'CANDIDATE_HIRED') ? res.state : s;
}

const DEPT_TO_TRAIT = {
  dev: 'productQuality',
  sec: 'securityPosture',
  infra: 'systemUptime',
  cx: 'customerTrust',
};

function manageActiveRooms(state) {
  let s = state;
  const humans = s.staff.filter((u) => u.kind === 'human');
  const depts = ['dev', 'sec', 'infra', 'cx'];
  // 1. Rotate any high-burnout human (>= 70) out of active event rooms
  const calmRooms = depts.filter((d) => !s.departments[d].activeEvent);
  for (const h of humans) {
    if (h.burnout >= 70 && s.departments[h.room]?.activeEvent && calmRooms.length > 0 && !h.targetRoom) {
      const target = calmRooms.sort((a, b) => s.kpis[DEPT_TO_TRAIT[a]] - s.kpis[DEPT_TO_TRAIT[b]])[0];
      s = dispatch(s, { type: 'MOVE_STAFF', staffId: h.id, targetRoom: target }).state;
    }
  }
  // 2. If any room has an active event and speed < 1.0x, rush the best calm human
  const urgentRoom = depts
    .filter((d) => s.departments[d].activeEvent && (s.roomMultipliers[d] || 0) < 1.0)
    .sort((a, b) => s.departments[b].activeEvent.workRemaining - s.departments[a].activeEvent.workRemaining)[0];
  if (urgentRoom) {
    const helper = humans
      .filter((h) => !h.targetRoom && h.room !== urgentRoom && !s.departments[h.room]?.activeEvent && h.burnout < 60 && (s.roomOccupancy[h.room] > 1 || s.kpis[DEPT_TO_TRAIT[h.room]] >= 45))
      .sort((a, b) => (b.skills[urgentRoom] || 0) - (a.skills[urgentRoom] || 0))[0];
    if (helper) {
      s = dispatch(s, { type: 'MOVE_STAFF', staffId: helper.id, targetRoom: urgentRoom }).state;
      return s;
    }
  }
  // 2b. Rescue any critically low room (< 38%) or slipping Customers (< 45%) from the healthiest calm room
  const criticalRoom = depts
    .filter((d) => !s.departments[d].activeEvent && (s.roomMultipliers[d] || 0) < 1.1 && (s.kpis[DEPT_TO_TRAIT[d]] < 38 || (d === 'cx' && s.kpis.customerTrust < 45)))
    .sort((a, b) => s.kpis[DEPT_TO_TRAIT[a]] - s.kpis[DEPT_TO_TRAIT[b]])[0];
  if (criticalRoom) {
    const donor = depts
      .filter((d) => d !== criticalRoom && !s.departments[d].activeEvent && s.kpis[DEPT_TO_TRAIT[d]] >= 55 && (s.roomMultipliers[d] || 0) >= 0.7)
      .sort((a, b) => s.kpis[DEPT_TO_TRAIT[b]] - s.kpis[DEPT_TO_TRAIT[a]])[0];
    if (donor) {
      const mover = humans
        .filter((h) => !h.targetRoom && h.room === donor && h.burnout < 60)
        .sort((a, b) => (b.skills[criticalRoom] || 0) - (a.skills[criticalRoom] || 0))[0];
      if (mover) {
        s = dispatch(s, { type: 'MOVE_STAFF', staffId: mover.id, targetRoom: criticalRoom }).state;
        return s;
      }
    }
  }
  // 3. Proactively rebalance surplus staff from strong rooms (>= 72% & not surging) to weakest room (< 50% or surging)
  const needyRooms = depts
    .filter((d) => !s.departments[d].activeEvent && (s.kpis[DEPT_TO_TRAIT[d]] < 52 || (s.activeSurges || []).includes(d)))
    .sort((a, b) => s.kpis[DEPT_TO_TRAIT[a]] - s.kpis[DEPT_TO_TRAIT[b]]);
  if (needyRooms.length > 0) {
    const target = needyRooms[0];
    const donor = depts
      .filter((d) => d !== target && !s.departments[d].activeEvent && !(s.activeSurges || []).includes(d) && s.kpis[DEPT_TO_TRAIT[d]] >= 68 && (s.roomMultipliers[d] || 0) >= 0.9)
      .sort((a, b) => s.kpis[DEPT_TO_TRAIT[b]] - s.kpis[DEPT_TO_TRAIT[a]])[0];
    if (donor) {
      const mover = humans
        .filter((h) => !h.targetRoom && h.room === donor && h.burnout < 65)
        .sort((a, b) => (b.skills[target] || 0) - (a.skills[target] || 0))[0];
      if (mover) {
        s = dispatch(s, { type: 'MOVE_STAFF', staffId: mover.id, targetRoom: target }).state;
      }
    }
  }
  return s;
}

function playActiveRun(seed, { ignoreAlerts = false } = {}) {
  let s = createGame(DATA, { seed });
  s = dispatch(s, { type: 'START_GAME' }).state;
  assert.equal(s.phase, 'kickoff');

  // Kickoff: hire a Dev + CX human to cover empty rooms + deploy PromptPaw Pro in CX + start Q1 upgrades
  s = hireBestForRoom(s, 'dev', 60000);
  s = hireBestForRoom(s, 'cx', 60000);
  s = dispatch(s, { type: 'DEPLOY_AGENT', modelId: 'agent_copilot_pro', targetRoom: 'cx' }).state;
  s = tryPickQuarterlyUpgrades(s, ['sec_sso_mfa', 'infra_autoscale', 'dev_auto_tests'], 95000);
  s = dispatch(s, { type: 'START_QUARTER', speed: 1 }).state;

  let incidentsSeen = 0;
  let quartersReviewed = 0;
  let guard = 0;

  while (s.phase !== 'victory' && s.phase !== 'defeat' && guard < 1800) {
    guard += 1;

    if (s.phase === 'incident_call' && s.activeIncident) {
      incidentsSeen += 1;
      if (s.activeIncident.kind === 'poaching') {
        const protectProfit = s.missedQuarterStreak >= 1 || s.treasury.cash < 200000;
        const pick = protectProfit ? 'opt_poach_raise' : 'opt_poach_bonus';
        s = dispatch(s, { type: 'CHOOSE_INCIDENT_OPTION', optionId: pick }).state;
        continue;
      }
      const blue = s.activeIncident.options.find((o) => o.isBlue && !o.locked);
      const stdOpts = s.activeIncident.options.filter((o) => !o.isBlue);
      let chosen = blue;
      if (!chosen && stdOpts.length > 0) {
        const expectedCost = (o) => ((o.costRange?.[0] ?? 0) + (o.costRange?.[1] ?? o.costRange?.[0] ?? 0)) / 2;
        const totalWork = (o) => (o.roomImpacts || []).reduce(
          (sum, imp) => sum + ((imp.workRange?.[0] ?? 0) + (imp.workRange?.[1] ?? imp.workRange?.[0] ?? 0)) / 2,
          0
        );
        const hitsCriticalRoom = (o) => (o.roomImpacts || []).some((imp) => (
          s.kpis[DEPT_TO_TRAIT[imp.room]] < 42
        ));
        const hitsBusyOrCriticalRoom = (o) => (o.roomImpacts || []).some((imp) => (
          Boolean(s.departments[imp.room]?.activeEvent) || s.kpis[DEPT_TO_TRAIT[imp.room]] < 42
        ));
        const protectProfit = s.missedQuarterStreak >= 1 || s.treasury.cash < 100000;
        if (stdOpts.length >= 2) {
          const sortedByCost = [...stdOpts].sort((a, b) => expectedCost(a) - expectedCost(b));
          const sortedByWork = [...stdOpts].sort((a, b) => totalWork(a) - totalWork(b));
          if (protectProfit) {
            const cheaper = sortedByCost[0];
            const pricier = sortedByCost[1];
            chosen = hitsCriticalRoom(cheaper) && !hitsCriticalRoom(pricier) ? pricier : cheaper;
          } else {
            const [first, second] = sortedByWork;
            const firstRisky = hitsBusyOrCriticalRoom(first);
            const secondRisky = hitsBusyOrCriticalRoom(second);
            chosen = firstRisky && !secondRisky ? second : first;
          }
        } else {
          chosen = stdOpts[0];
        }
      }
      chosen = chosen || s.activeIncident.options[0];
      s = dispatch(s, { type: 'CHOOSE_INCIDENT_OPTION', optionId: chosen.id }).state;
      continue;
    }

    if (!ignoreAlerts && s.phase === 'running' && s.pendingAlerts && s.pendingAlerts.length > 0) {
      const alert = s.pendingAlerts[0];
      s = dispatch(s, { type: 'OPEN_ALERT', alertId: alert.id }).state;
      continue;
    }

    if (s.phase === 'quarterly_review') {
      quartersReviewed += 1;
      const qRec = s.quarterlyResults[s.quarterlyResults.length - 1];
      assert.ok(qRec && qRec.spend && qRec.revenueFactors, 'Quarterly Status Report snapshot present');
      // Add reinforcements into weakest KPI room if budget permits
      if (s.staff.filter((u) => u.kind === 'human').length < 6) {
        const weakestRoom = ['dev', 'sec', 'infra', 'cx'].sort((a, b) => s.kpis[DEPT_TO_TRAIT[a]] - s.kpis[DEPT_TO_TRAIT[b]])[0];
        s = hireBestForRoom(s, weakestRoom, 100000);
      }
      s = tryPickQuarterlyUpgrades(s, [
        'capex_sec_phish_keys',
        'dev_prompt_templates',
        'capex_infra_immutable_backups',
        'cx_help_docs',
        'capex_dev_eval_harness',
      ], 145000);
      s = dispatch(s, { type: 'START_QUARTER', speed: 1 }).state;
      continue;
    }

    if (guard % 5 === 0) {
      s = manageActiveRooms(s);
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

function playPassiveRun(seed) {
  let s = createGame(DATA, { seed });
  s = dispatch(s, { type: 'START_GAME' }).state;
  s = dispatch(s, { type: 'START_QUARTER', speed: 1 }).state;
  let guard = 0;
  while (s.phase !== 'victory' && s.phase !== 'defeat' && guard < 1800) {
    guard += 1;
    if (s.phase === 'quarterly_review') {
      s = dispatch(s, { type: 'START_QUARTER', speed: 1 }).state;
      continue;
    }
    s = step(s, 1.0).state;
  }
  return s;
}

describe('balance & pacing across full FY26 runs (Iteration 3)', () => {
  test('active multi-seed strategies achieve healthy roguelite win rate with kickoff, 3 quarterly reviews, AI drift, and victory', () => {
    const seeds = [20260401, 20260402, 20260403, 20260404, 20260405, 20260406, 20260407, 20260408];
    let victories = 0;
    for (const seed of seeds) {
      const { state, incidentsSeen, quartersReviewed } = playActiveRun(seed);
      assert.ok(state.phase === 'victory' || state.phase === 'defeat', `Seed ${seed} must terminate`);
      if (state.phase === 'victory') {
        victories += 1;
        assert.equal(state.month, 12);
        assert.equal(quartersReviewed, 3);
        assert.inRange(incidentsSeen, 10, 16, `Expected 10-16 alerts (10-13 incidents + 1-3 poaching) for seed ${seed}, got ${incidentsSeen}`);
        assert.equal(state.quarterlyDriftLog.length, 3, 'AI Agent should drift in Q2, Q3, Q4');
        assert.ok(state.summary !== null);
        assert.ok(state.summary.finalValuation > 0);
        assert.inRange(state.summary.healthMultiplier, 0.5, 1.8);
        assert.ok(state.summary.techsCompleted >= 2, `Expected >= 2 completed upgrades, got ${state.summary.techsCompleted}`);
        assert.inRange(state.elapsedSec, MONTH_DURATION_SEC * 11.5, MONTH_DURATION_SEC * 12.2);
      }
    }
    assert.ok(victories >= 4, `Expected >= 4/8 active-strategy victories (healthy roguelite balance), got ${victories}/8`);
  });

  test('passive do-nothing strategy cannot coast to victory', () => {
    const s = playPassiveRun(20260401);
    assert.equal(s.phase, 'defeat', `Expected passive strategy to lose, got ${s.phase} at month ${s.month}`);
  });

  test('active team that ignores all alerts (auto-expire) cannot win on 20260401', () => {
    const { state } = playActiveRun(20260401, { ignoreAlerts: true });
    assert.equal(state.phase, 'defeat', `Expected alert-ignoring active team to lose, got ${state.phase} at month ${state.month}`);
  });

  test('multi-strategy balance bands: balanced rivals human_only, no_upgrades trails sharply, reckless bot_spam collapses', () => {
    const runStrategy = (seed, mode) => {
      let s = createGame(DATA, { seed });
      s = dispatch(s, { type: 'START_GAME' }).state;

      if (mode === 'human_only') {
        s = hireBestForRoom(s, 'dev', 50000);
        s = hireBestForRoom(s, 'cx', 50000);
        s = hireBestForRoom(s, 'dev', 50000);
        s = tryPickQuarterlyUpgrades(s, ['sec_sso_mfa', 'infra_autoscale', 'dev_auto_tests', 'cx_help_docs'], 75000);
      } else if (mode === 'balanced') {
        s = hireBestForRoom(s, 'dev', 50000);
        s = hireBestForRoom(s, 'cx', 50000);
        s = dispatch(s, { type: 'DEPLOY_AGENT', modelId: 'agent_copilot_pro', targetRoom: 'cx' }).state;
        s = dispatch(s, { type: 'DEPLOY_AGENT', modelId: 'agent_copilot_pro', targetRoom: 'dev' }).state;
        s = tryPickQuarterlyUpgrades(s, ['sec_sso_mfa', 'infra_autoscale', 'dev_auto_tests', 'cx_help_docs'], 75000);
      } else if (mode === 'no_upgrades') {
        s = hireBestForRoom(s, 'dev', 50000);
        s = hireBestForRoom(s, 'cx', 50000);
        s = hireBestForRoom(s, 'sec', 50000);
      } else if (mode === 'bot_spam') {
        s = dispatch(s, { type: 'DEPLOY_AGENT', modelId: 'agent_turbo_swarm', targetRoom: 'dev' }).state;
        s = dispatch(s, { type: 'DEPLOY_AGENT', modelId: 'agent_turbo_swarm', targetRoom: 'cx' }).state;
        s = dispatch(s, { type: 'DEPLOY_AGENT', modelId: 'agent_copilot_pro', targetRoom: 'infra' }).state;
        s = dispatch(s, { type: 'DEPLOY_AGENT', modelId: 'agent_copilot_pro', targetRoom: 'sec' }).state;
      }

      s = dispatch(s, { type: 'START_QUARTER', speed: 1 }).state;
      let guard = 0;
      while (s.phase !== 'victory' && s.phase !== 'defeat' && guard < 1800) {
        guard += 1;
        if (s.phase === 'incident_call' && s.activeIncident) {
          if (s.activeIncident.kind === 'poaching') {
            const pick = s.treasury.cash < 180000 ? 'opt_poach_raise' : 'opt_poach_bonus';
            s = dispatch(s, { type: 'CHOOSE_INCIDENT_OPTION', optionId: pick }).state;
            continue;
          }
          const blue = s.activeIncident.options.find((o) => o.isBlue && !o.locked);
          const stdOpts = s.activeIncident.options.filter((o) => !o.isBlue);
          const expectedCost = (o) => ((o.costRange?.[0] ?? 0) + (o.costRange?.[1] ?? o.costRange?.[0] ?? 0)) / 2;
          const totalWork = (o) => (o.roomImpacts || []).reduce(
            (sum, imp) => sum + ((imp.workRange?.[0] ?? 0) + (imp.workRange?.[1] ?? imp.workRange?.[0] ?? 0)) / 2,
            0
          );
          let chosen = blue;
          if (!chosen && stdOpts.length >= 2) {
            chosen = s.treasury.cash < 100000
              ? [...stdOpts].sort((a, b) => expectedCost(a) - expectedCost(b))[0]
              : [...stdOpts].sort((a, b) => totalWork(a) - totalWork(b))[0];
          }
          chosen = chosen || stdOpts[0] || s.activeIncident.options[0];
          s = dispatch(s, { type: 'CHOOSE_INCIDENT_OPTION', optionId: chosen.id }).state;
          continue;
        }
        if (s.phase === 'running' && s.pendingAlerts.length > 0) {
          s = dispatch(s, { type: 'OPEN_ALERT', alertId: s.pendingAlerts[0].id }).state;
          continue;
        }
        if (s.phase === 'quarterly_review') {
          const humans = s.staff.filter((u) => u.kind === 'human').length;
          const agents = s.staff.filter((u) => u.kind === 'agent').length;
          const depts = ['dev', 'sec', 'infra', 'cx'];
          if (mode === 'human_only') {
            if (humans < 8) {
              const weak = [...depts].sort((a, b) => s.kpis[DEPT_TO_TRAIT[a]] - s.kpis[DEPT_TO_TRAIT[b]])[0];
              s = hireBestForRoom(s, weak, 70000);
            }
            s = tryPickQuarterlyUpgrades(s, [
              'capex_sec_phish_keys', 'dev_prompt_templates', 'capex_infra_immutable_backups',
              'capex_cx_status_ai', 'capex_dev_eval_harness', 'capex_infra_edge_waf',
            ], 90000);
          } else if (mode === 'balanced') {
            if (humans < 7) {
              const weak = [...depts].sort((a, b) => s.kpis[DEPT_TO_TRAIT[a]] - s.kpis[DEPT_TO_TRAIT[b]])[0];
              s = hireBestForRoom(s, weak, 70000);
            }
            if (agents < 3 && s.kpis.securityPosture >= 55 && s.treasury.cash > 130000) {
              const target = s.kpis.productQuality < s.kpis.systemUptime ? 'dev' : 'infra';
              s = dispatch(s, { type: 'DEPLOY_AGENT', modelId: 'agent_turbo_swarm', targetRoom: target }).state;
            }
            s = tryPickQuarterlyUpgrades(s, [
              'capex_sec_zero_trust', 'capex_infra_immutable_backups', 'capex_sec_phish_keys',
              'capex_cx_status_ai', 'dev_prompt_templates', 'capex_dev_eval_harness',
            ], 90000);
          } else if (mode === 'no_upgrades') {
            if (humans < 8) {
              const weak = [...depts].sort((a, b) => s.kpis[DEPT_TO_TRAIT[a]] - s.kpis[DEPT_TO_TRAIT[b]])[0];
              s = hireBestForRoom(s, weak, 60000);
            }
          } else if (mode === 'bot_spam') {
            if (agents < 6 && s.treasury.cash > 80000) {
              const weak = [...depts].sort((a, b) => s.kpis[DEPT_TO_TRAIT[a]] - s.kpis[DEPT_TO_TRAIT[b]])[0];
              s = dispatch(s, { type: 'DEPLOY_AGENT', modelId: 'agent_turbo_swarm', targetRoom: weak }).state;
            }
          }
          s = dispatch(s, { type: 'START_QUARTER', speed: 1 }).state;
          continue;
        }
        if (guard % 5 === 0) s = manageActiveRooms(s);
        s = step(s, 1.0).state;
      }
      return s;
    };

    const seeds = Array.from({ length: 12 }, (_, i) => 20260401 + i);
    const stats = {};
    for (const mode of ['human_only', 'balanced', 'no_upgrades', 'bot_spam']) {
      let wins = 0;
      let valSum = 0;
      const archetypes = new Set();
      for (const seed of seeds) {
        const s = runStrategy(seed, mode);
        if (s.summary?.archetype?.id) archetypes.add(s.summary.archetype.id);
        if (s.phase === 'victory') {
          wins += 1;
          valSum += s.summary.finalValuation;
        }
      }
      stats[mode] = {
        wins,
        avgVal: wins > 0 ? Math.round(valSum / wins) : 0,
        archetypes,
      };
    }

    assert.ok(stats.human_only.wins >= 9, `human_only should win >=9/12, got ${stats.human_only.wins}/12`);
    assert.ok(stats.balanced.wins >= 9, `balanced should win >=9/12, got ${stats.balanced.wins}/12`);
    assert.ok(
      stats.balanced.avgVal >= stats.human_only.avgVal * 0.78,
      `balanced avgVal ($${stats.balanced.avgVal}) must stay competitive (>=78%) with human_only ($${stats.human_only.avgVal})`
    );
    assert.ok(
      stats.no_upgrades.wins <= 8,
      `no_upgrades should not coast easily (<=8/12 wins), got ${stats.no_upgrades.wins}/12`
    );
    assert.ok(
      stats.no_upgrades.avgVal < stats.balanced.avgVal * 0.45,
      `no_upgrades avgVal ($${stats.no_upgrades.avgVal}) must trail balanced ($${stats.balanced.avgVal}) sharply`
    );
    assert.ok(
      stats.bot_spam.wins <= 2,
      `reckless bot_spam must collapse (<=2/12 wins), got ${stats.bot_spam.wins}/12`
    );
    const combinedWinArchetypes = new Set([...stats.human_only.archetypes, ...stats.balanced.archetypes]);
    assert.ok(
      combinedWinArchetypes.size >= 3,
      `Expected >=3 distinct archetypes across healthy runs, got ${[...combinedWinArchetypes].join(', ')}`
    );
  });
});
