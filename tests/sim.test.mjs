/**
 * Deterministic Unit & Integration Tests for Machine Speed (Gameplay Refinements Iteration 5 / Pass 1)
 * Zero-dependency ES module — executed via tests/runner.html.
 */

import { assert, describe, test } from './assert.mjs';
import { loadTestData } from './loadData.mjs';
import {
  ALERT_TIMEOUT_SEC,
  AUTO_EXPIRE_COST_MULT,
  AUTO_EXPIRE_EXTRA_KPI_HIT,
  AUTO_EXPIRE_WORK_MULT,
  BURNOUT_HEALTH_PENALTY,
  HR_REFRESH_FEE_STEPS,
  MAX_INCIDENTS_PER_RUN,
  MAX_POACHING_PER_RUN,
  MIN_INCIDENTS_PER_RUN,
  MIN_POACHING_PER_RUN,
  MISSED_QUARTER_HEALTH_PENALTY,
  MONTH12_MAX_ALERT_PROGRESS,
  MONTH_DURATION_SEC,
  OVERDRAFT_LIMIT,
  POACHING_MISSED_TRAIT_HIT,
  QUARTER_INCIDENT_RANGES,
  ROOM_CAPACITY,
  ROOM_CROWDING_WEIGHTS,
  STARTING_KPI_MAX,
  STARTING_KPI_MIN,
  STARTING_KPI_SUM_MAX,
  STARTING_KPI_SUM_MIN,
  TICK_DT,
  TRANSIT_BURNOUT_CAP,
  UPGRADE_QUARTER_WORK,
  createGame,
  dispatch,
  getPreview,
  getRunSummary,
  step,
} from '../public/src/engine/sim.js';
import {
  HUMAN_SKILL_GROWTH_PER_MONTH,
  LOW_SECURITY_MAX_MONTHLY_DRAG,
  ROOM_CAPACITY as STATE_ROOM_CAPACITY,
  SKILL_MIN,
  STARTING_CASH,
  TRAIT_SCALE_PER_MONTH,
  applyCrowdingCurve,
  cloneState,
  generateCandidate,
  getData,
  planIncidentSchedule,
  planPoachingSchedule,
  rollStartingKpis,
} from '../public/src/engine/state.js';
import { createRng } from '../public/src/engine/rng.js';
import {
  applyQuarterlyAgentDrift,
  classifyCioArchetype,
  computeFinalValuation,
  computeHealthMultiplier,
  computeWeightedHealthMultiplier,
  getLowSecurityMonthlyDrag,
  getProductFactor,
  getSecurityIncidentMultiplier,
} from '../public/src/engine/economics.js';
import { getBurnoutFactor } from '../public/src/engine/staff.js';
import {
  buildAutoExpiredOption,
  buildPendingAlert,
  checkScheduledPoaching,
  queueAlert,
  resolveAllPendingAlertsAsExpired,
} from '../public/src/engine/incidents.js';
import {
  HybridLeaderboardStore,
  LocalLeaderboardStore,
  sanitizePlayerLabel,
} from '../public/src/services/leaderboard.js';
import { AUDIO_EVENTS, AudioEngine } from '../public/src/services/audio.js';
import {
  KICKOFF_TUTORIAL_BEATS,
  createTutorialState,
  resetTutorialForRun,
  startKickoffTutorial,
  advanceKickoffTutorial,
  skipKickoffTutorial,
  replayKickoffTutorial,
  getKickoffPromptState,
  getAlertCoaching,
  getQuarterlyReviewCoaching,
} from '../public/src/ui/tutorial.js';
import { resolveActiveCue } from '../public/src/ui/onboarding.js';

const DATA = await loadTestData();

describe('rng', () => {
  test('mulberry32 is strictly deterministic for identical seeds', () => {
    const a = createRng(20260401);
    const b = createRng(20260401);
    const seqA = Array.from({ length: 12 }, () => a.random());
    const seqB = Array.from({ length: 12 }, () => b.random());
    assert.deepEqual(seqA, seqB);
  });

  test('distinct seeds diverge', () => {
    const a = createRng(101);
    const b = createRng(202);
    assert.notEqual(a.random(), b.random());
  });
});

describe('determinism', () => {
  test('same seed and action sequence yield identical GameState', () => {
    const run = () => {
      let s = createGame(DATA, { seed: 424242 });
      s = dispatch(s, { type: 'START_GAME' }).state; // enters kickoff
      const cand = s.hr.candidates[0];
      s = dispatch(s, { type: 'HIRE_CANDIDATE', candidateId: cand.id, targetRoom: 'dev' }).state;
      s = dispatch(s, { type: 'DEPLOY_AGENT', modelId: 'agent_intern_bot', targetRoom: 'cx' }).state;
      s = dispatch(s, { type: 'BUY_TECH', nodeId: 'sec_sso_mfa' }).state;
      s = dispatch(s, { type: 'START_QUARTER', speed: 1 }).state;
      s = step(s, 35).state;
      return JSON.stringify(s);
    };
    assert.equal(run(), run());
  });

  test('full-run terminal state and RunSummary are byte-for-byte deterministic without wall-clock fields', () => {
    const playToTerminal = () => {
      let s = createGame(DATA, { seed: 20260420 });
      s = dispatch(s, { type: 'START_GAME' }).state;
      for (const room of ['dev', 'cx']) {
        const c = s.hr.candidates[0];
        if (c) {
          s = dispatch(s, { type: 'HIRE_CANDIDATE', candidateId: c.id, targetRoom: room }).state;
        }
      }
      s = dispatch(s, { type: 'START_QUARTER', speed: 2 }).state;
      let guard = 0;
      while (s.phase !== 'victory' && s.phase !== 'defeat' && guard < 8000) {
        guard += 1;
        if (s.phase === 'quarterly_review') {
          s = dispatch(s, { type: 'START_QUARTER', speed: 2 }).state;
          continue;
        }
        if (s.pendingAlerts.length > 0 && s.phase === 'running') {
          s = dispatch(s, { type: 'OPEN_ALERT', alertId: s.pendingAlerts[0].id }).state;
          if (s.activeIncident) {
            const opt = s.activeIncident.options.find((o) => !o.locked) || s.activeIncident.options[0];
            s = dispatch(s, { type: 'CHOOSE_INCIDENT_OPTION', optionId: opt.id }).state;
          }
          continue;
        }
        s = step(s, 0.5).state;
      }
      return s;
    };
    const a = playToTerminal();
    const b = playToTerminal();
    assert.ok(a.phase === 'victory' || a.phase === 'defeat', `Expected terminal phase, got ${a.phase}`);
    assert.ok(a.summary, 'Expected RunSummary on terminal state');
    assert.equal(a.summary.completedAt, undefined, 'Pure engine RunSummary must not stamp wall-clock completedAt');
    assert.equal(JSON.stringify(a), JSON.stringify(b));
  });
});

describe('HR office candidates & human skill growth', () => {
  test('HR starts with 3 unique random candidates, hires walk out of HR during running, refresh works', () => {
    let s = createGame(DATA, { seed: 303, skipTitle: true });
    assert.equal(s.hr.candidates.length, 3);
    const pools = DATA.candidates.portraitPools;
    for (const c of s.hr.candidates) {
      const inFemale = pools.female.portraits.includes(c.portraitId) && pools.female.names.includes(c.name);
      const inMale = pools.male.portraits.includes(c.portraitId) && pools.male.names.includes(c.name);
      assert.ok(inFemale || inMale, `Candidate ${c.name} (${c.portraitId}) mismatched portraitPools`);
    }
    const cand = s.hr.candidates[0];
    const cashBefore = s.treasury.cash;

    const prev = getPreview(s, {
      type: 'HIRE_CANDIDATE',
      candidateId: cand.id,
      targetRoom: 'dev',
    });
    assert.equal(prev.valid, true);
    assert.equal(prev.cashDelta, -cand.hireFee);

    const hireRes = dispatch(s, {
      type: 'HIRE_CANDIDATE',
      candidateId: cand.id,
      targetRoom: 'dev',
    });
    s = hireRes.state;
    assert.equal(s.hr.candidates.length, 3, 'Slot must refill immediately');
    assert.ok(!s.hr.candidates.some((c) => c.id === cand.id), 'Hired candidate replaced');
    assert.equal(s.treasury.cash, cashBefore - cand.hireFee);
    assert.equal(s.treasury.cumulativeSpend.hrFees, cand.hireFee);
    assert.equal(s.treasury.quarterSpend.hrFees, cand.hireFee);

    const spawned = s.staff.find((u) => u.name === cand.name);
    assert.ok(spawned);
    assert.equal(spawned.kind, 'human');
    assert.equal(spawned.avatarId, cand.portraitId);
    assert.deepEqual(spawned.initialSkills, cand.skills);
    assert.equal(spawned.originRoom, 'hr');
    assert.equal(spawned.targetRoom, 'dev');

    s = step(s, 3.0).state;
    assert.equal(s.staff.find((u) => u.id === spawned.id).room, 'dev');

    const prevIds = s.hr.candidates.map((c) => c.id).join(',');
    const refreshRes = dispatch(s, { type: 'REFRESH_CANDIDATES' });
    s = refreshRes.state;
    assert.notEqual(s.hr.candidates.map((c) => c.id).join(','), prevIds);
    assert.ok(refreshRes.events.some((e) => e.type === 'CANDIDATES_REFRESHED'));
  });

  test('Humans gradually improve skills in their active department without mutating initialSkills', () => {
    let s = createGame(DATA, { seed: 304, skipTitle: true });
    const alice0 = s.staff.find((u) => u.id === 'st_1');
    const aliceStart = alice0.skills.sec;
    assert.equal(alice0.initialSkills.sec, aliceStart);
    s = step(s, MONTH_DURATION_SEC * 0.5).state;
    const aliceLater = s.staff.find((u) => u.id === 'st_1');
    assert.ok(aliceLater.skills.sec > aliceStart, `Expected human skill growth (${aliceLater.skills.sec} > ${aliceStart})`);
    assert.equal(aliceLater.initialSkills.sec, aliceStart, 'initialSkills must stay immutable as baseline');
  });
});

describe('proportional room traits (1.0x flat, >1.0x up, <1.0x down) & AI bots', () => {
  test('1.0x room multiplier holds trait flat; >1.0x increases; <1.0x decreases proportionally', () => {
    let s = createGame(DATA, { seed: 410, startPhase: 'kickoff' });
    // Clear staff and place exact controlled multipliers: dev=1.0, infra=1.5, cx=0.5, sec=0.0
    s.staff = [
      { id: 'u_dev', kind: 'human', name: 'Dev1', initials: 'D1', role: 'generalist', room: 'dev', originRoom: null, targetRoom: null, transitProgress: 0, transitDurationSec: 2, skills: { dev: 1.0, sec: 1.0, infra: 1.0, cx: 1.0 }, initialSkills: { dev: 1.0, sec: 1.0, infra: 1.0, cx: 1.0 }, burnout: 0, monthlySalary: 10000, hiredMonth: 1 },
      { id: 'u_inf', kind: 'human', name: 'Inf1', initials: 'I1', role: 'infra', room: 'infra', originRoom: null, targetRoom: null, transitProgress: 0, transitDurationSec: 2, skills: { dev: 0.8, sec: 0.8, infra: 1.5, cx: 0.8 }, initialSkills: { dev: 0.8, sec: 0.8, infra: 1.5, cx: 0.8 }, burnout: 0, monthlySalary: 10000, hiredMonth: 1 },
      { id: 'u_cx', kind: 'human', name: 'Cx1', initials: 'C1', role: 'cx', room: 'cx', originRoom: null, targetRoom: null, transitProgress: 0, transitDurationSec: 2, skills: { dev: 0.5, sec: 0.5, infra: 0.5, cx: 0.5 }, initialSkills: { dev: 0.5, sec: 0.5, infra: 0.5, cx: 0.5 }, burnout: 0, monthlySalary: 10000, hiredMonth: 1 },
    ];
    s = dispatch(s, { type: 'START_QUARTER', speed: 1 }).state;

    // Right at start of Month 1 (no surges, no bots, no upgrades):
    assert.equal(s.roomMultipliers.dev, 1.0);
    assert.equal(s.kpiRates.productQuality, 0);
    assert.ok(s.kpiRates.systemUptime > 0, `Expected positive uptime rate at 1.5x, got ${s.kpiRates.systemUptime}`);
    assert.ok(s.kpiRates.customerTrust < 0, `Expected negative trust rate at 0.5x, got ${s.kpiRates.customerTrust}`);
    assert.ok(s.kpiRates.securityPosture < 0, `Expected negative security rate at 0.0x, got ${s.kpiRates.securityPosture}`);

    const before = { ...s.kpis };
    s = step(s, 20).state;
    // Product stays almost flat (only tiny growth from +0.05/mo human skill growth over 20s)
    assert.ok(Math.abs(s.kpis.productQuality - before.productQuality) < 0.25);
    assert.ok(s.kpis.systemUptime > before.systemUptime);
    assert.ok(s.kpis.customerTrust < before.customerTrust);
    assert.ok(s.kpis.securityPosture < before.securityPosture);
  });

  test('AI Agents contribute to room trait multipliers & Security drag, NEVER to upgrade build speed', () => {
    let s = createGame(DATA, { seed: 404, startPhase: 'kickoff' });
    // Deploy AI agent into empty Product/Dev room (0 humans there!)
    const depRes = dispatch(s, {
      type: 'DEPLOY_AGENT',
      modelId: 'agent_copilot_pro', // baseSkill 0.68, aiRiskPerMonth 1.1
      targetRoom: 'dev',
    });
    s = depRes.state;
    const bot = s.staff.find((u) => u.kind === 'agent');
    assert.ok(bot);
    assert.equal(bot.room, 'dev', 'During kickoff, agent places immediately');
    assert.equal(s.roomMultipliers.dev, 0.68, 'AI Agent reports exact baseSkill (0.68x)');
    assert.equal(s.roomHumanMultipliers.dev, 0, 'AI Agent must NEVER contribute to Human upgrade build speed');
    assert.ok(s.kpiRates.productQuality < 0, '0.68x AI Agent alone holds Product below 1.0x break-even');

    // Queue upgrade in dev -> must be paused (needs_human) despite AI agent in room!
    const buyRes = dispatch(s, { type: 'BUY_TECH', nodeId: 'dev_auto_tests' });
    s = buyRes.state;
    assert.equal(s.departments.dev.deployments[0].status, 'paused');
    assert.equal(s.departments.dev.deployments[0].pausedReason, 'needs_human');
    assert.equal(s.departments.dev.deployments[0].currentSpeed, 0);

    // Start Q1 and step 20s -> upgrade progress must remain 0!
    s = dispatch(s, { type: 'START_QUARTER', speed: 1 }).state;
    s = step(s, 20).state;
    assert.equal(s.departments.dev.deployments[0].progressSec, 0, 'AI agent must not advance upgrade bar');

    // Decommissioning sheds compute & Security drag
    const secRateWithBot = s.kpiRates.securityPosture;
    const decRes = dispatch(s, { type: 'DECOMMISSION_AGENT', agentId: bot.id });
    s = decRes.state;
    assert.equal(s.staff.filter((u) => u.kind === 'agent').length, 0);
    assert.equal(s.treasury.monthlyAgentCompute, 0);
    assert.ok(s.kpiRates.securityPosture > secRateWithBot, 'Decommissioning bot should relieve Security drag');
  });

  test('AI Agent skill drifts randomly at Q2 boundary & is captured in Quarterly Status Report', () => {
    let s = createGame(DATA, { seed: 505, startPhase: 'kickoff' });
    s = dispatch(s, { type: 'DEPLOY_AGENT', modelId: 'agent_turbo_swarm', targetRoom: 'cx' }).state;
    s = dispatch(s, { type: 'START_QUARTER', speed: 1 }).state;
    const bot = s.staff.find((u) => u.kind === 'agent');
    const initialSkill = bot.skill;

    s.month = 3;
    s.quarter = 1;
    s.monthProgress = 0.99;
    s.plannedIncidentMonths.forEach((p) => { p.triggered = true; });
    s.boardHistory = [
      { month: 1, quarter: 1, targetProfit: 16000, actualProfit: 40000, missedTarget: false },
      { month: 2, quarter: 1, targetProfit: 22000, actualProfit: 40000, missedTarget: false },
    ];
    s.treasury.monthActualProfit = 40000;

    const r = step(s, 2.0);
    s = r.state;
    assert.equal(s.phase, 'quarterly_review');
    assert.equal(s.month, 4);
    assert.ok(r.events.some((e) => e.type === 'AGENT_DRIFTED'));
    assert.equal(s.quarterlyDriftLog.length, 1);
    const updatedBot = s.staff.find((u) => u.id === bot.id);
    assert.notEqual(updatedBot.skill, initialSkill);
    assert.inRange(updatedBot.skill, SKILL_MIN, 2.0);

    // Status Report snapshot exists with budget breakdown and drift recap
    const q1 = s.quarterlyResults[0];
    assert.ok(q1 && q1.spend && q1.revenueFactors && q1.monthlySnapshot);
    assert.equal(q1.driftEvents.length, 1);
    assert.ok(q1.spend.agentCompute > 0);
  });
});

describe('quarterly-only upgrades, prerequisites & human multiplier build speed', () => {
  test('Upgrades only allowed in Kickoff/Review; 1.0x finishes in ~1 quarter; 1.2x + 0.8x = 2.0x builds 2x faster', () => {
    let s = createGame(DATA, { seed: 606 });
    s = dispatch(s, { type: 'START_GAME' }).state;
    assert.equal(s.phase, 'kickoff');

    // Technical prerequisite enforced: Hardware FIDO2 Keys requires Company SSO & App MFA
    const prereqFail = dispatch(s, { type: 'BUY_TECH', nodeId: 'capex_sec_phish_keys' });
    assert.equal(prereqFail.events[0].type, 'ACTION_REJECTED');
    assert.equal(prereqFail.events[0].code, 'MISSING_PREREQ');

    // Place exact 1.0x human in infra, and 1.2x + 0.8x = 2.0x humans in sec
    s.staff = [
      { id: 'h1', kind: 'human', name: 'Solo', initials: 'SO', role: 'generalist', room: 'infra', originRoom: null, targetRoom: null, transitProgress: 0, transitDurationSec: 2, skills: { dev: 1.0, sec: 1.0, infra: 1.0, cx: 1.0 }, initialSkills: { dev: 1.0, sec: 1.0, infra: 1.0, cx: 1.0 }, burnout: 0, monthlySalary: 10000, hiredMonth: 1 },
      { id: 'h2', kind: 'human', name: 'Lead', initials: 'LE', role: 'sec', room: 'sec', originRoom: null, targetRoom: null, transitProgress: 0, transitDurationSec: 2, skills: { dev: 0.8, sec: 1.2, infra: 0.8, cx: 0.8 }, initialSkills: { dev: 0.8, sec: 1.2, infra: 0.8, cx: 0.8 }, burnout: 0, monthlySalary: 10000, hiredMonth: 1 },
      { id: 'h3', kind: 'human', name: 'Pair', initials: 'PA', role: 'dev', room: 'sec', originRoom: null, targetRoom: null, transitProgress: 0, transitDurationSec: 2, skills: { dev: 1.2, sec: 0.8, infra: 0.8, cx: 0.8 }, initialSkills: { dev: 1.2, sec: 0.8, infra: 0.8, cx: 0.8 }, burnout: 0, monthlySalary: 10000, hiredMonth: 1 },
    ];
    s.plannedIncidentMonths.forEach((p) => { p.triggered = true; });

    s = dispatch(s, { type: 'BUY_TECH', nodeId: 'infra_autoscale' }).state;
    s = dispatch(s, { type: 'BUY_TECH', nodeId: 'sec_sso_mfa' }).state;

    // Cannot queue a second upgrade in same room while one is building
    const dupRes = dispatch(s, { type: 'BUY_TECH', nodeId: 'sec_edr_alerts' });
    assert.equal(dupRes.events[0].code, 'UPGRADE_IN_PROGRESS');

    s = dispatch(s, { type: 'START_QUARTER', speed: 1 }).state;
    assert.equal(s.phase, 'running');

    // Buying tech outside kickoff/quarterly_review is rejected
    const midQuarterBuy = dispatch(s, { type: 'BUY_TECH', nodeId: 'dev_auto_tests' });
    assert.equal(midQuarterBuy.events[0].code, 'REVIEW_ONLY');

    // Step 65s -> 2.0x room (sec) finishes (~64s), while 1.0x room (infra) is around ~50%!
    s = step(s, 65).state;
    assert.ok(s.departments.sec.capexOwned.includes('sec_sso_mfa'), '2.0x human room should finish in ~64s');
    assert.ok(!s.departments.infra.capexOwned.includes('infra_autoscale'), '1.0x room should still be ~50% done');
    assert.inRange(s.departments.infra.deployments[0].progressSec / UPGRADE_QUARTER_WORK, 0.45, 0.58);

    // Step remaining 67s (total 132s < 135s quarter!) -> 1.0x room finishes right before next quarter!
    s = step(s, 67).state;
    assert.ok(s.departments.infra.capexOwned.includes('infra_autoscale'), '1.0x human room should finish right before next quarter');
  });

  test('Unfinished upgrade carries over into next quarter and blocks picking a new one for that room', () => {
    let s = createGame(DATA, { seed: 607, startPhase: 'kickoff' });
    // Put zero humans in dev and pick a dev upgrade -> stays at 0%
    s = dispatch(s, { type: 'BUY_TECH', nodeId: 'dev_auto_tests' }).state;
    s = dispatch(s, { type: 'START_QUARTER', speed: 1 }).state;

    // Advance straight to Q1 quarterly review
    s.month = 3;
    s.quarter = 1;
    s.monthProgress = 0.99;
    s.plannedIncidentMonths.forEach((p) => { p.triggered = true; });
    s.boardHistory = [
      { month: 1, quarter: 1, targetProfit: 16000, actualProfit: 30000, missedTarget: false },
      { month: 2, quarter: 1, targetProfit: 22000, actualProfit: 30000, missedTarget: false },
    ];
    s.treasury.monthActualProfit = 35000;
    s = step(s, 2.0).state;
    assert.equal(s.phase, 'quarterly_review');
    assert.equal(s.departments.dev.deployments.length, 1, 'Unfinished upgrade must carry over');

    const blocked = dispatch(s, { type: 'BUY_TECH', nodeId: 'dev_prompt_templates' });
    assert.equal(blocked.events[0].code, 'UPGRADE_IN_PROGRESS');
  });
});

describe('economics, revenue factors, burnout & defeat invariants', () => {
  test('Product, Uptime, and Customers directly scale Gross Monthly Revenue', () => {
    let sHigh = createGame(DATA, { seed: 701, startPhase: 'kickoff' });
    let sLow = createGame(DATA, { seed: 701, startPhase: 'kickoff' });

    sHigh.kpis = { productQuality: 90, securityPosture: 80, systemUptime: 98, customerTrust: 95 };
    sLow.kpis = { productQuality: 30, securityPosture: 80, systemUptime: 50, customerTrust: 40 };

    sHigh = dispatch(sHigh, { type: 'START_QUARTER', speed: 1 }).state;
    sLow = dispatch(sLow, { type: 'START_QUARTER', speed: 1 }).state;

    assert.ok(sHigh.treasury.grossMonthlyRevenue > sLow.treasury.grossMonthlyRevenue * 1.4,
      `Expected high traits revenue (${sHigh.treasury.grossMonthlyRevenue}) > 1.4x low traits (${sLow.treasury.grossMonthlyRevenue})`);
  });

  test('Insufficient cash rejects Tech cleanly', () => {
    let s = createGame(DATA, { seed: 8, startPhase: 'kickoff' });
    s.treasury.cash = 10000;
    const res = dispatch(s, { type: 'BUY_TECH', nodeId: 'dev_auto_tests' });
    assert.equal(res.state.treasury.cash, 10000);
    assert.equal(res.events[0].code, 'INSUFFICIENT_CASH');
  });

  test('Burnout tapers human output only above 50%; agents never burn out', () => {
    assert.equal(getBurnoutFactor(50, 'human'), 1.0);
    assert.ok(getBurnoutFactor(80, 'human') < 1.0);
    assert.equal(getBurnoutFactor(100, 'agent'), 1.0);
  });

  test('Insolvency and Customers=0 trigger defeat; 2 consecutive missed quarters do not terminate early', () => {
    let s = createGame(DATA, { seed: 99, skipTitle: true });
    s.treasury.cash = OVERDRAFT_LIMIT - 100;
    assert.equal(step(s, 0.5).state.defeatReason, 'insolvency');

    let s2 = createGame(DATA, { seed: 100, skipTitle: true });
    s2.kpis.customerTrust = 0;
    assert.equal(step(s2, 0.5).state.defeatReason, 'trust_collapse');

    let s3 = createGame(DATA, { seed: 101, skipTitle: true });
    s3.month = 6;
    s3.quarter = 2;
    s3.monthProgress = 0.99;
    s3.missedQuarterStreak = 1;
    s3.missedQuartersTotal = 1;
    s3.plannedIncidentMonths.forEach((p) => { p.triggered = true; });
    s3.quarterlyResults = [{ quarter: 1, targetProfit: 60000, actualProfit: 10000, missed: true }];
    s3.boardHistory = [
      { month: 4, quarter: 2, targetProfit: 54000, actualProfit: -10000, missedTarget: true },
      { month: 5, quarter: 2, targetProfit: 76000, actualProfit: -10000, missedTarget: true },
    ];
    s3.treasury.monthActualProfit = -10000;
    const afterQ2 = step(s3, 2.0).state;
    assert.equal(afterQ2.phase, 'quarterly_review');
    assert.equal(afterQ2.defeatReason, null);
    assert.equal(afterQ2.missedQuarterStreak, 2);
    assert.equal(afterQ2.missedQuartersTotal, 2);
  });

  test('Q4 strip-mining exploit yields strictly lower Final Valuation', () => {
    const base = createGame(DATA, { seed: 123, skipTitle: true });
    base.phase = 'victory';
    base.month = 12;
    base.boardHistory.push({ month: 12, quarter: 4, targetProfit: 132000, actualProfit: 150000, missedTarget: false });

    const balanced = cloneState(base);
    balanced.treasury.cash = 900000;
    balanced.kpis = { productQuality: 88, securityPosture: 82, systemUptime: 96, customerTrust: 92 };

    const stripMined = cloneState(base);
    stripMined.treasury.cash = 1080000;
    stripMined.kpis = { productQuality: 30, securityPosture: 18, systemUptime: 35, customerTrust: 32 };

    const balSummary = getRunSummary(balanced);
    const stripSummary = getRunSummary(stripMined);
    assert.ok(computeHealthMultiplier(balanced.kpis) > computeHealthMultiplier(stripMined.kpis));
    assert.ok(balSummary.finalValuation > stripSummary.finalValuation);
  });
});

describe('services: leaderboard & audio', () => {
  test('LocalLeaderboardStore handles missing/corrupted storage and ranks by valuation', async () => {
    const brokenStorage = {
      getItem: () => '{bad json!!!',
      setItem: () => { throw new Error('quota'); },
      removeItem: () => {},
    };
    const store = new LocalLeaderboardStore({ storage: brokenStorage });
    assert.deepEqual(await store.listTop(), []);
    const r1 = await store.submitRun({ seed: 1, finalValuation: 2000000, monthsSurvived: 12, endingCash: 500000 });
    assert.equal(r1.isPersonalBest, true);
    const r2 = await store.submitRun({ seed: 2, finalValuation: 3500000, monthsSurvived: 12, endingCash: 700000 });
    assert.equal(r2.rank, 1);
    assert.equal((await store.listTop(2))[0].finalValuation, 3500000);
    await store.clear();
    assert.equal((await store.listTop()).length, 0);
  });

  test('AudioEngine exposes all events and persists mute state', () => {
    const mem = new Map();
    const storage = {
      getItem: (k) => (mem.has(k) ? mem.get(k) : null),
      setItem: (k, v) => mem.set(k, v),
    };
    const audio = new AudioEngine({ storage });
    assert.equal(AUDIO_EVENTS.length, 11);
    assert.ok(AUDIO_EVENTS.includes('tutorial'));
    audio.setMuted(true);
    assert.equal(audio.isMuted(), true);
    assert.equal(audio.playChime('select'), false);
  });
});

describe('live office feed alerts, ambiguous options & red room event bars', () => {
  test('scheduled incidents appear in pendingAlerts (20s countdown) without pausing the sim', () => {
    let s = createGame(DATA, { seed: 901, startPhase: 'kickoff' });
    s.plannedIncidentMonths = [{ quarter: 1, month: 1, triggerProgress: 0.2, triggered: false }];
    s = dispatch(s, { type: 'START_QUARTER', speed: 1 }).state;
    assert.equal(s.phase, 'running');
    assert.equal(s.pendingAlerts.length, 0);

    // Advance past 20% of 45s month (~10s)
    const r = step(s, 10);
    s = r.state;
    assert.equal(s.phase, 'running', 'Scheduled alert must NOT pause the game');
    assert.equal(s.pendingAlerts.length, 1);
    assert.ok(r.events.some((e) => e.type === 'ALERT_ADDED'));

    const alert = s.pendingAlerts[0];
    assert.equal(alert.totalSec, ALERT_TIMEOUT_SEC);
    assert.inRange(alert.remainingSec, 18.0, 20.0);
    assert.equal(alert.quarter, 1);
    assert.equal(alert.options.length, 3);
    assert.ok(alert.options.some((o) => o.isBlue));
    assert.equal(alert.options.filter((o) => !o.isBlue && o.isWorstDefault).length, 1);
  });

  test('OPEN_ALERT pauses and CHOOSE_INCIDENT_OPTION rolls deterministic ranges, spawns activeEvent, and resumes running', () => {
    const runOnce = () => {
      let s = createGame(DATA, { seed: 902, startPhase: 'kickoff' });
      s.plannedIncidentMonths = [{ quarter: 1, month: 1, triggerProgress: 0.1, triggered: false }];
      s = dispatch(s, { type: 'START_QUARTER', speed: 2 }).state;
      s = step(s, 6).state;
      assert.equal(s.pendingAlerts.length, 1);
      const alert = s.pendingAlerts[0];

      const openRes = dispatch(s, { type: 'OPEN_ALERT', alertId: alert.id });
      s = openRes.state;
      assert.equal(s.phase, 'incident_call');
      assert.equal(s.speed, 0);
      assert.equal(s.preIncidentSpeed, 2);
      assert.ok(openRes.events.some((e) => e.type === 'ALERT_OPENED'));

      const opt = s.activeIncident.options.find((o) => !o.isBlue && !o.isWorstDefault);
      const cashBefore = s.treasury.cash;
      const chooseRes = dispatch(s, { type: 'CHOOSE_INCIDENT_OPTION', optionId: opt.id });
      s = chooseRes.state;

      assert.equal(s.phase, 'running', 'Must resume directly to running (no tactical_pause)');
      assert.equal(s.speed, 2, 'Must restore preIncidentSpeed');
      assert.equal(s.activeIncident, null);
      assert.equal(s.pendingAlerts.length, 0);
      assert.ok(chooseRes.events.some((e) => e.type === 'EVENT_EXECUTED'));

      const rolledCost = cashBefore - s.treasury.cash;
      assert.inRange(rolledCost, opt.costRange[0], opt.costRange[1]);

      const activeRooms = Object.values(s.departments).filter((d) => Boolean(d.activeEvent));
      assert.equal(activeRooms.length, opt.roomImpacts.length);
      for (const imp of opt.roomImpacts) {
        const evt = s.departments[imp.room].activeEvent;
        assert.ok(evt, `Expected activeEvent in ${imp.room}`);
        assert.inRange(evt.workTotal, imp.workRange[0], imp.workRange[1]);
        assert.equal(evt.workRemaining, evt.workTotal);
      }

      return {
        rolledCost,
        rooms: activeRooms.map((d) => ({ room: d.id, work: d.activeEvent.workTotal })),
        history: s.incidentHistory,
      };
    };

    const a = runOnce();
    const b = runOnce();
    assert.deepEqual(a, b, 'Cost and work rolls must be strictly deterministic for the same seed');
  });

  test('unanswered alert expiring after 20s automatically executes isWorstDefault option', () => {
    let s = createGame(DATA, { seed: 903, startPhase: 'kickoff' });
    s.plannedIncidentMonths = [{ quarter: 1, month: 1, triggerProgress: 0.1, triggered: false }];
    s = dispatch(s, { type: 'START_QUARTER', speed: 1 }).state;
    s = step(s, 5).state;
    assert.equal(s.pendingAlerts.length, 1);

    const alert = s.pendingAlerts[0];
    const worstOpt = alert.options.find((o) => !o.isBlue && o.isWorstDefault);
    assert.ok(worstOpt, 'Alert must include a worst-default option');

    // Advance past the 20s expiry window
    const r = step(s, ALERT_TIMEOUT_SEC + 1);
    s = r.state;
    assert.equal(s.pendingAlerts.length, 0, 'Expired alert must be removed');
    assert.ok(r.events.some((e) => e.type === 'ALERT_EXPIRED'));
    assert.ok(r.events.some((e) => e.type === 'EVENT_EXECUTED'));
    assert.equal(s.incidentHistory.length, 1);
    assert.equal(s.incidentHistory[0].optionId, worstOpt.id);
    assert.equal(s.incidentHistory[0].autoExpired, true);
    assert.ok(s.memoLog.some((m) => m.tone === 'bad' && m.text.toLowerCase().includes('missed alert')));
    const activeCount = Object.values(s.departments).filter((d) => Boolean(d.activeEvent)).length;
    assert.ok(activeCount >= 1, 'Worst-default option must spawn activeEvent(s)');
  });

  test('activeEvent drains kpiRates continuously, stalls at 0.0x in empty room, and clears faster with backup', () => {
    let s = createGame(DATA, { seed: 904, startPhase: 'kickoff' });
    s.plannedIncidentMonths = [];
    // Place controlled 1.0x human in infra, 0 staff in sec, 1.0x human in dev, 1.0x AI in cx
    s.staff = [
      { id: 'h_dev', kind: 'human', name: 'Dev', initials: 'DV', role: 'dev', room: 'dev', originRoom: null, targetRoom: null, transitProgress: 0, transitDurationSec: 2, skills: { dev: 1.0, sec: 1.0, infra: 1.0, cx: 1.0 }, initialSkills: { dev: 1.0, sec: 1.0, infra: 1.0, cx: 1.0 }, burnout: 0, monthlySalary: 10000, hiredMonth: 1 },
      { id: 'h_inf', kind: 'human', name: 'Inf', initials: 'IF', role: 'infra', room: 'infra', originRoom: null, targetRoom: null, transitProgress: 0, transitDurationSec: 2, skills: { dev: 1.0, sec: 1.0, infra: 1.0, cx: 1.0 }, initialSkills: { dev: 1.0, sec: 1.0, infra: 1.0, cx: 1.0 }, burnout: 0, monthlySalary: 10000, hiredMonth: 1 },
      { id: 'a_cx', kind: 'agent', modelId: 'agent_copilot_pro', name: 'Bot', initials: 'AI', role: 'cx', room: 'cx', originRoom: null, targetRoom: null, transitProgress: 0, transitDurationSec: 2, skill: 1.0, baseSkill: 1.0, driftMin: -0.1, driftMax: 0.1, aiRiskPerMonth: 0, burnout: 0, monthlyCompute: 5000, hiredMonth: 1 },
    ];
    s = dispatch(s, { type: 'START_QUARTER', speed: 1 }).state;

    const baselineSecRate = s.kpiRates.securityPosture;
    s.departments.sec.activeEvent = {
      id: 'evt_test_sec',
      incidentId: 'inc_test',
      title: 'Test Breach',
      room: 'sec',
      workRemaining: 30,
      workTotal: 30,
      currentSpeed: 0,
      drainPerMonth: { securityPosture: -18 },
      resolutionMemo: 'Cleared test breach.',
    };

    // Tick 10s with EMPTY sec room -> speed 0.0, workRemaining stays 30, kpiRates drops by 18
    s = step(s, 10).state;
    assert.equal(s.departments.sec.activeEvent.currentSpeed, 0);
    assert.equal(s.departments.sec.activeEvent.workRemaining, 30, 'Empty room must stall at 0.0x');
    assert.closeTo(s.kpiRates.securityPosture, baselineSecRate - 18, 0.25, 'Drain must reflect live in kpiRates');

    // Move 1 human + 1 AI agent into sec -> combined speed ~2.0x (clears twice as fast as 1.0x!)
    s = dispatch(s, { type: 'MOVE_STAFF', staffId: 'h_dev', targetRoom: 'sec' }).state;
    s = dispatch(s, { type: 'MOVE_STAFF', staffId: 'a_cx', targetRoom: 'sec' }).state;
    // Allow transit (2s) then observe progress over 5s
    s = step(s, 3).state;
    const remAfterArrive = s.departments.sec.activeEvent.workRemaining;
    assert.ok(s.departments.sec.activeEvent.currentSpeed > 1.8, `Expected ~2.0x combined speed, got ${s.departments.sec.activeEvent.currentSpeed}`);

    s = step(s, 5).state;
    const progressMade = remAfterArrive - s.departments.sec.activeEvent.workRemaining;
    assert.ok(progressMade > 9.0, `Expected >9 work cleared in 5s at ~2.0x, got ${progressMade}`);

    // Finish clearing the event -> emits EVENT_CLEARED and removes activeEvent
    const rDone = step(s, 15);
    s = rDone.state;
    assert.equal(s.departments.sec.activeEvent, null);
    assert.ok(rDone.events.some((e) => e.type === 'EVENT_CLEARED' && e.room === 'sec'));
  });

  test('overlapping events run concurrently across rooms and stack work + drain in the same room', () => {
    let s = createGame(DATA, { seed: 905, startPhase: 'kickoff' });
    s.plannedIncidentMonths = [];
    s = dispatch(s, { type: 'START_QUARTER', speed: 1 }).state;

    // Trigger two alerts in the same room & across rooms by queuing directly via scheduled slots
    const incA = DATA.incidents.incidents[0];
    const incB = DATA.incidents.incidents[1];
    s.departments.sec.activeEvent = {
      id: 'evt_a',
      incidentId: incA.id,
      title: 'First Alert',
      room: 'sec',
      workRemaining: 20,
      workTotal: 20,
      currentSpeed: 1.0,
      drainPerMonth: { securityPosture: -12 },
      resolutionMemo: 'First done.',
    };
    s.departments.cx.activeEvent = {
      id: 'evt_cx',
      incidentId: incB.id,
      title: 'CX Overflow',
      room: 'cx',
      workRemaining: 18,
      workTotal: 18,
      currentSpeed: 1.0,
      drainPerMonth: { customerTrust: -10 },
      resolutionMemo: 'CX done.',
    };

    // Build a pending alert targeting sec (inc_phish_onboarding -> opt_hold_wire targets sec)
    s.plannedIncidentMonths = [];
    s.activeIncident = {
      id: 'alert_stack',
      incidentId: incA.id,
      quarter: 1,
      title: incA.title,
      summary: incA.summary,
      category: incA.category,
      severity: 1,
      damageProfile: 'short_term',
      remainingSec: 20,
      totalSec: 20,
      blueOptionUnlocked: false,
      options: incA.options.map((o) => ({ ...o, isBlue: false, locked: false })),
    };
    s.phase = 'incident_call';
    s.preIncidentSpeed = 1;
    s.speed = 0;

    const stackOpt = s.activeIncident.options[0];
    s = dispatch(s, { type: 'CHOOSE_INCIDENT_OPTION', optionId: stackOpt.id }).state;

    // Both sec (stacked!) and cx (concurrent!) must be active
    assert.ok(s.departments.cx.activeEvent, 'Concurrent event in cx must remain active');
    assert.ok(s.departments.sec.activeEvent.workTotal > 20, 'Same-room overlap must stack workTotal');
    assert.ok(s.departments.sec.activeEvent.workRemaining > 20, 'Same-room overlap must stack workRemaining');
    assert.ok(s.departments.sec.activeEvent.drainPerMonth.securityPosture < -12, 'Same-room overlap must sum drainPerMonth');
  });
});

describe('iteration 3: scarcity, surges, escalating cadence & talent attrition', () => {
  test('starting cash is $320k, 2 starter humans, sub-1.0x skills un-clamped, traits randomized in [40, 60]', () => {
    assert.equal(STARTING_CASH, 320000);
    assert.equal(SKILL_MIN, 0.15);
    assert.equal(TRAIT_SCALE_PER_MONTH, 4.0);
    assert.equal(HUMAN_SKILL_GROWTH_PER_MONTH, 0.08);

    const a1 = createGame(DATA, { seed: 11111, startPhase: 'kickoff' });
    const a2 = createGame(DATA, { seed: 11111, startPhase: 'kickoff' });
    const b = createGame(DATA, { seed: 22222, startPhase: 'kickoff' });

    assert.equal(a1.treasury.cash, 320000);
    assert.equal(a1.staff.filter((u) => u.kind === 'human').length, 2);
    assert.deepEqual(a1.kpis, a2.kpis, 'Identical seeds must yield identical starting traits');
    assert.ok(
      JSON.stringify(a1.kpis) !== JSON.stringify(b.kpis),
      'Distinct seeds must randomize starting traits'
    );
    for (const v of Object.values(a1.kpis)) {
      assert.inRange(v, 40, 60);
    }

    // Verify off-role human (<0.5x) and FetchBot Lite (0.45x) are NOT clamped to 0.5
    const alice = a1.staff.find((u) => u.id === 'st_1');
    assert.inRange(alice.skills.cx, 0.35, 0.50);
    const sBot = dispatch(a1, { type: 'DEPLOY_AGENT', modelId: 'agent_intern_bot', targetRoom: 'cx' }).state;
    assert.equal(sBot.roomMultipliers.cx, 0.45, 'FetchBot Lite must report exact 0.45x');
    assert.equal(sBot.roomMultipliers.sec, alice.skills.sec, 'Alice reports exact sub-1.0x home skill');
  });

  test('seasonal surge populates activeSurges and subtracts 2.0/mo (1.5x break-even)', () => {
    let s = createGame(DATA, { seed: 1301, startPhase: 'kickoff' });
    s.plannedIncidentMonths = [];
    s.plannedPoachingSlots = [];
    // Find first month with at least one surgeDepartment
    const surgeMonth = DATA.fiscalCalendar.months.find((m) => (m.surgeDepartments || []).length > 0);
    assert.ok(surgeMonth, 'Calendar must include at least one surge month');
    const dept = surgeMonth.surgeDepartments[0];
    const traitMap = { dev: 'productQuality', sec: 'securityPosture', infra: 'systemUptime', cx: 'customerTrust' };
    const trait = traitMap[dept];

    // Put exact 1.0x human in surged room and 1.0x in another room
    s.staff = [
      { id: 's_1', kind: 'human', name: 'S1', initials: 'S1', role: dept, room: dept, originRoom: null, targetRoom: null, transitProgress: 0, transitDurationSec: 2, skills: { dev: 1.0, sec: 1.0, infra: 1.0, cx: 1.0 }, initialSkills: { dev: 1.0, sec: 1.0, infra: 1.0, cx: 1.0 }, burnout: 0, monthlySalary: 10000, hiredMonth: 1 },
    ];
    s.month = surgeMonth.month;
    s.quarter = surgeMonth.quarter;
    s = dispatch(s, { type: 'START_QUARTER', speed: 1 }).state;

    assert.ok(s.activeSurges.includes(dept), `activeSurges must include ${dept} during month ${surgeMonth.month}`);
    assert.closeTo(s.kpiRates[trait], -2.0, 0.05, '1.0x in a surged room must experience -2.0/mo drag');

    // Raising multiplier to 1.5x holds trait at break-even (0/mo)
    s.staff[0].skills[dept] = 1.5;
    s = step(s, 0.1).state;
    assert.closeTo(s.kpiRates[trait], 0.0, 0.1, '1.5x in a surged room should hold trait flat');
  });

  test('escalating event schedule emits Q1: 1-2, Q2: 2-3, Q3: 3-4, Q4: 3-4 (total 10-13, non-constant across 40 seeds)', () => {
    assert.deepEqual(QUARTER_INCIDENT_RANGES, { 1: [1, 2], 2: [2, 3], 3: [3, 4], 4: [3, 4] });
    assert.equal(MIN_INCIDENTS_PER_RUN, 10);
    assert.equal(MAX_INCIDENTS_PER_RUN, 13);
    const totals = new Set();
    for (let seed = 100; seed < 140; seed += 1) {
      const slots = planIncidentSchedule(seed * 997).schedule;
      const byQ = { 1: 0, 2: 0, 3: 0, 4: 0 };
      for (const sl of slots) byQ[sl.quarter] += 1;
      assert.inRange(byQ[1], 1, 2, `seed ${seed} Q1=${byQ[1]}`);
      assert.inRange(byQ[2], 2, 3, `seed ${seed} Q2=${byQ[2]}`);
      assert.inRange(byQ[3], 3, 4, `seed ${seed} Q3=${byQ[3]}`);
      assert.inRange(byQ[4], 3, 4, `seed ${seed} Q4=${byQ[4]}`);
      assert.inRange(slots.length, 10, 13, `seed ${seed} total=${slots.length}`);
      totals.add(slots.length);
    }
    assert.ok(totals.size >= 2, `Expected variance in total incident count across 40 seeds, got ${[...totals].join(',')}`);
  });

  test('talent poaching supports bonus, raise, depart, and 20s expiry (pausing room upgrade)', () => {
    const setupPoach = (seed) => {
      let s = createGame(DATA, { seed, startPhase: 'kickoff' });
      s.plannedIncidentMonths = [];
      s.plannedPoachingSlots = [{ quarter: 2, month: 4, triggerProgress: 0.2, triggered: false }];
      s = dispatch(s, { type: 'BUY_TECH', nodeId: 'sec_sso_mfa' }).state;
      s.month = 4;
      s.quarter = 2;
      s = dispatch(s, { type: 'START_QUARTER', speed: 1 }).state;
      // Step past triggerProgress 0.2 (9s of 45s)
      s = step(s, 10).state;
      assert.equal(s.pendingAlerts.length, 1);
      assert.equal(s.pendingAlerts[0].kind, 'poaching');
      return s;
    };

    // 1. Bonus keeps staff, deducts hrFees, lowers burnout
    let sBonus = setupPoach(1401);
    const targetId = sBonus.pendingAlerts[0].targetStaffId;
    const targetBefore = sBonus.staff.find((u) => u.id === targetId);
    targetBefore.burnout = 40;
    const cashBefore = sBonus.treasury.cash;
    sBonus = dispatch(sBonus, { type: 'OPEN_ALERT', alertId: sBonus.pendingAlerts[0].id }).state;
    sBonus = dispatch(sBonus, { type: 'CHOOSE_INCIDENT_OPTION', optionId: 'opt_poach_bonus' }).state;
    const keptBonus = sBonus.staff.find((u) => u.id === targetId);
    assert.ok(keptBonus, 'Bonus must keep target human');
    assert.ok(sBonus.treasury.cash < cashBefore, 'Bonus must deduct cash');
    assert.ok(sBonus.treasury.cumulativeSpend.hrFees > 0, 'Bonus recorded in hrFees');
    assert.ok(keptBonus.burnout < 30, 'Bonus must reduce burnout');

    // 2. Raise keeps staff, raises monthlySalary
    let sRaise = setupPoach(1402);
    const rId = sRaise.pendingAlerts[0].targetStaffId;
    const salBefore = sRaise.staff.find((u) => u.id === rId).monthlySalary;
    sRaise = dispatch(sRaise, { type: 'OPEN_ALERT', alertId: sRaise.pendingAlerts[0].id }).state;
    sRaise = dispatch(sRaise, { type: 'CHOOSE_INCIDENT_OPTION', optionId: 'opt_poach_raise' }).state;
    assert.ok(sRaise.staff.find((u) => u.id === rId).monthlySalary > salBefore, 'Raise must increase salary');

    // 3. Explicit depart removes human, emits STAFF_DEPARTED, pauses upgrade if room empty
    let sWalk = setupPoach(1403);
    const wId = sWalk.pendingAlerts[0].targetStaffId;
    const wRoom = sWalk.staff.find((u) => u.id === wId).room;
    sWalk = dispatch(sWalk, { type: 'OPEN_ALERT', alertId: sWalk.pendingAlerts[0].id }).state;
    const resWalk = dispatch(sWalk, { type: 'CHOOSE_INCIDENT_OPTION', optionId: 'opt_poach_walk' });
    sWalk = resWalk.state;
    assert.ok(!sWalk.staff.some((u) => u.id === wId), 'Depart must remove human');
    assert.ok(resWalk.events.some((e) => e.type === 'STAFF_DEPARTED' && e.staffId === wId));
    if (wRoom === 'sec') {
      assert.equal(sWalk.departments.sec.deployments[0].status, 'paused', 'Upgrade must pause when last human leaves');
    }

    // 4. 20s expiry auto-executes depart
    let sExp = setupPoach(1404);
    const eId = sExp.pendingAlerts[0].targetStaffId;
    const resExp = step(sExp, ALERT_TIMEOUT_SEC + 1);
    sExp = resExp.state;
    assert.ok(!sExp.staff.some((u) => u.id === eId), 'Unanswered poaching alert must lose human');
    assert.ok(resExp.events.some((e) => e.type === 'STAFF_DEPARTED' && e.reason === 'poaching_missed'));
  });

  test('human hitting 100% burnout resigns with STAFF_DEPARTED (reason: burnout)', () => {
    let s = createGame(DATA, { seed: 1501, startPhase: 'kickoff' });
    s.plannedIncidentMonths = [];
    s.plannedPoachingSlots = [];
    s = dispatch(s, { type: 'START_QUARTER', speed: 1 }).state;
    const alice = s.staff.find((u) => u.id === 'st_1');
    alice.burnout = 98;
    s.departments.sec.activeEvent = {
      id: 'evt_burn',
      incidentId: 'inc_burn',
      title: 'Overtime Crunch',
      room: 'sec',
      workRemaining: 40,
      workTotal: 40,
      currentSpeed: 0.78,
      drainPerMonth: { securityPosture: -10 },
      resolutionMemo: 'Done.',
    };
    const r = step(s, 3.0);
    s = r.state;
    assert.ok(!s.staff.some((u) => u.id === 'st_1'), 'Burned-out human must be removed');
    assert.ok(r.events.some((e) => e.type === 'STAFF_DEPARTED' && e.staffId === 'st_1' && e.reason === 'burnout'));
  });
});

describe('iteration 4: 6-station cap, persistent desks, paused door-queuing & quarter rollover', () => {
  test('ROOM_CAPACITY === 6 is exported from sim.js and state.js', () => {
    assert.equal(ROOM_CAPACITY, 6);
    assert.equal(STATE_ROOM_CAPACITY, 6);
  });

  test('6-station cap counts humans, bots, and inbound transits; rejects 7th with ROOM_FULL without charging cash', () => {
    let s = createGame(DATA, { seed: 4101, startPhase: 'kickoff' });
    s.plannedIncidentMonths = [];
    s.plannedPoachingSlots = [];
    s.treasury.cash = 1000000;

    // Fill dev with 3 humans + 2 AI bots immediately during kickoff (5/6)
    s = dispatch(s, { type: 'HIRE_CANDIDATE', candidateId: s.hr.candidates[0].id, targetRoom: 'dev' }).state;
    s = dispatch(s, { type: 'HIRE_CANDIDATE', candidateId: s.hr.candidates[0].id, targetRoom: 'dev' }).state;
    s = dispatch(s, { type: 'HIRE_STAFF', role: 'dev', departmentId: 'dev' }).state;
    s = dispatch(s, { type: 'DEPLOY_AGENT', modelId: 'agent_intern_bot', targetRoom: 'dev' }).state;
    s = dispatch(s, { type: 'DEPLOY_AGENT', modelId: 'agent_copilot_pro', targetRoom: 'dev' }).state;
    assert.equal(s.roomOccupancy.dev, 5);

    // Start Q1 and send a 6th unit (Marcus, infra -> dev) in transit -> must count toward 6/6 immediately!
    s = dispatch(s, { type: 'START_QUARTER', speed: 1 }).state;
    const marcusMove = dispatch(s, { type: 'MOVE_STAFF', staffId: 'st_2', targetRoom: 'dev' });
    s = marcusMove.state;
    const marcus = s.staff.find((u) => u.id === 'st_2');
    assert.equal(marcus.targetRoom, 'dev');
    assert.equal(s.roomOccupancy.dev, 6, 'Inbound unit in transit must count toward roomOccupancy');
    assert.equal(s.roomOccupancy.infra, 0, 'Origin room occupancy must release on departure');

    const cashBefore = s.treasury.cash;
    const cand = s.hr.candidates[0];

    // getPreview must report invalid / full for all 4 entry paths
    const prevMove = getPreview(s, { type: 'SELECT_STAFF', staffId: 'st_1' });
    assert.equal(prevMove.valid, true);
    assert.equal(prevMove.rooms.dev.occupancy, 6);
    assert.equal(prevMove.rooms.dev.capacity, 6);
    assert.equal(prevMove.rooms.dev.isFull, true);

    const prevCand = getPreview(s, { type: 'HIRE_CANDIDATE', candidateId: cand.id, targetRoom: 'dev' });
    assert.equal(prevCand.valid, false);
    assert.equal(prevCand.isFull, true);
    assert.equal(prevCand.roomFull, true);
    assert.equal(prevCand.occupancy, 6);

    const prevStaff = getPreview(s, { type: 'HIRE_STAFF', role: 'generalist', departmentId: 'dev' });
    assert.equal(prevStaff.valid, false);
    assert.equal(prevStaff.isFull, true);
    assert.equal(prevStaff.roomFull, true);

    const prevAgent = getPreview(s, { type: 'DEPLOY_AGENT', modelId: 'agent_intern_bot', targetRoom: 'dev' });
    assert.equal(prevAgent.valid, false);
    assert.equal(prevAgent.isFull, true);
    assert.equal(prevAgent.roomFull, true);

    // Attempting a 7th unit via MOVE_STAFF, HIRE_CANDIDATE, HIRE_STAFF, DEPLOY_AGENT rejects with ROOM_FULL
    const rejMove = dispatch(s, { type: 'MOVE_STAFF', staffId: 'st_1', targetRoom: 'dev' });
    assert.equal(rejMove.events[0].type, 'ACTION_REJECTED');
    assert.equal(rejMove.events[0].code, 'ROOM_FULL');

    const rejCand = dispatch(s, { type: 'HIRE_CANDIDATE', candidateId: cand.id, targetRoom: 'dev' });
    assert.equal(rejCand.events[0].type, 'ACTION_REJECTED');
    assert.equal(rejCand.events[0].code, 'ROOM_FULL');
    assert.equal(rejCand.state.treasury.cash, cashBefore, 'Rejected HIRE_CANDIDATE must not deduct cash');

    const rejStaff = dispatch(s, { type: 'HIRE_STAFF', role: 'generalist', departmentId: 'dev' });
    assert.equal(rejStaff.events[0].type, 'ACTION_REJECTED');
    assert.equal(rejStaff.events[0].code, 'ROOM_FULL');
    assert.equal(rejStaff.state.treasury.cash, cashBefore, 'Rejected HIRE_STAFF must not deduct cash');

    const rejAgent = dispatch(s, { type: 'DEPLOY_AGENT', modelId: 'agent_intern_bot', targetRoom: 'dev' });
    assert.equal(rejAgent.events[0].type, 'ACTION_REJECTED');
    assert.equal(rejAgent.events[0].code, 'ROOM_FULL');
    assert.equal(rejAgent.state.treasury.cash, cashBefore, 'Rejected DEPLOY_AGENT must not deduct cash');
  });

  test('persistent stationIndex: departures and burnout never rearrange neighbors; new arrival claims lowest open slot', () => {
    let s = createGame(DATA, { seed: 4102, startPhase: 'kickoff' });
    s.plannedIncidentMonths = [];
    s.plannedPoachingSlots = [];
    s.staff = [
      { id: 'u0', kind: 'agent', modelId: 'agent_intern_bot', name: 'Bot0', initials: 'AI', role: 'dev', room: 'dev', stationIndex: 0, originRoom: null, originStationIndex: null, targetRoom: null, targetStationIndex: null, transitProgress: 0, transitDurationSec: 1.5, queuedWhilePaused: false, departedFromDoor: false, skill: 0.25, aiRiskPerMonth: 1.0, driftMin: -0.05, driftMax: 0.05, burnout: 0, monthlyCompute: 4000, hiredMonth: 1 },
      { id: 'u1', kind: 'human', name: 'H1', initials: 'H1', role: 'dev', room: 'dev', stationIndex: 1, originRoom: null, originStationIndex: null, targetRoom: null, targetStationIndex: null, transitProgress: 0, transitDurationSec: 2, queuedWhilePaused: false, departedFromDoor: false, skills: { dev: 0.75, sec: 0.4, infra: 0.4, cx: 0.4 }, initialSkills: { dev: 0.75, sec: 0.4, infra: 0.4, cx: 0.4 }, burnout: 0, monthlySalary: 10000, hiredMonth: 1 },
      { id: 'u2', kind: 'human', name: 'H2', initials: 'H2', role: 'dev', room: 'dev', stationIndex: 2, originRoom: null, originStationIndex: null, targetRoom: null, targetStationIndex: null, transitProgress: 0, transitDurationSec: 2, queuedWhilePaused: false, departedFromDoor: false, skills: { dev: 0.75, sec: 0.4, infra: 0.4, cx: 0.4 }, initialSkills: { dev: 0.75, sec: 0.4, infra: 0.4, cx: 0.4 }, burnout: 0, monthlySalary: 10000, hiredMonth: 1 },
      { id: 'u3', kind: 'human', name: 'H3', initials: 'H3', role: 'dev', room: 'dev', stationIndex: 3, originRoom: null, originStationIndex: null, targetRoom: null, targetStationIndex: null, transitProgress: 0, transitDurationSec: 2, queuedWhilePaused: false, departedFromDoor: false, skills: { dev: 0.75, sec: 0.4, infra: 0.4, cx: 0.4 }, initialSkills: { dev: 0.75, sec: 0.4, infra: 0.4, cx: 0.4 }, burnout: 0, monthlySalary: 10000, hiredMonth: 1 },
      { id: 'u_cx', kind: 'human', name: 'CXer', initials: 'CX', role: 'cx', room: 'cx', stationIndex: 0, originRoom: null, originStationIndex: null, targetRoom: null, targetStationIndex: null, transitProgress: 0, transitDurationSec: 2, queuedWhilePaused: false, departedFromDoor: false, skills: { dev: 0.4, sec: 0.4, infra: 0.4, cx: 0.75 }, initialSkills: { dev: 0.4, sec: 0.4, infra: 0.4, cx: 0.75 }, burnout: 0, monthlySalary: 10000, hiredMonth: 1 },
    ];

    // Move unit at slot 1 out and decommission bot at slot 0
    s = dispatch(s, { type: 'MOVE_STAFF', staffId: 'u1', targetRoom: 'sec' }).state;
    s = dispatch(s, { type: 'DECOMMISSION_AGENT', agentId: 'u0' }).state;

    assert.equal(s.staff.find((u) => u.id === 'u2').stationIndex, 2, 'Slot 2 must not shift after slot 0/1 departures');
    assert.equal(s.staff.find((u) => u.id === 'u3').stationIndex, 3, 'Slot 3 must not shift after slot 0/1 departures');

    // Newly arriving unit must claim lowest open slot (0)
    s = dispatch(s, { type: 'MOVE_STAFF', staffId: 'u_cx', targetRoom: 'dev' }).state;
    assert.equal(s.staff.find((u) => u.id === 'u_cx').stationIndex, 0, 'New arrival must claim lowest free slot 0');

    // Burnout departure at slot 2 must not shift slot 3
    s = dispatch(s, { type: 'START_QUARTER', speed: 1 }).state;
    s.staff.find((u) => u.id === 'u2').burnout = 98;
    s.departments.dev.activeEvent = {
      id: 'evt_slot_burn',
      incidentId: 'inc_slot_burn',
      title: 'Crunch',
      room: 'dev',
      workRemaining: 40,
      workTotal: 40,
      currentSpeed: 1.5,
      drainPerMonth: { productQuality: -10 },
      resolutionMemo: 'Done.',
    };
    const rBurn = step(s, 2.0);
    s = rBurn.state;
    assert.ok(!s.staff.some((u) => u.id === 'u2'), 'u2 should resign at 100% burnout');
    assert.equal(s.staff.find((u) => u.id === 'u3').stationIndex, 3, 'Slot 3 must remain at 3 after burnout resignation');
    assert.equal(s.staff.find((u) => u.id === 'u_cx').stationIndex, 0, 'Slot 0 must remain at 0 after burnout resignation');
  });

  test('paused move queues at door, supports redirect & cancel (STAFF_MOVE_CANCELLED), and unpause keeps departedFromDoor until arrival', () => {
    let s = createGame(DATA, { seed: 4103, startPhase: 'kickoff' });
    s.plannedIncidentMonths = [];
    s.plannedPoachingSlots = [];
    s = dispatch(s, { type: 'START_QUARTER', speed: 1 }).state;
    s = dispatch(s, { type: 'SET_SPEED', speed: 0 }).state;
    assert.equal(s.speed, 0);

    const aliceInitSlot = s.staff.find((u) => u.id === 'st_1').stationIndex;
    assert.equal(s.roomOccupancy.sec, 1);
    assert.equal(s.roomOccupancy.dev, 0);

    // 1. Paused move sec -> dev
    const moveRes = dispatch(s, { type: 'MOVE_STAFF', staffId: 'st_1', targetRoom: 'dev' });
    s = moveRes.state;
    let alice = s.staff.find((u) => u.id === 'st_1');
    assert.equal(alice.queuedWhilePaused, true);
    assert.equal(alice.departedFromDoor, true);
    assert.equal(alice.transitProgress, 0);
    assert.equal(alice.originRoom, 'sec');
    assert.equal(alice.originStationIndex, aliceInitSlot);
    assert.equal(alice.targetRoom, 'dev');
    assert.ok(Number.isInteger(alice.targetStationIndex) && alice.targetStationIndex >= 0 && alice.targetStationIndex < ROOM_CAPACITY);
    assert.equal(s.roomOccupancy.sec, 0);
    assert.equal(s.roomOccupancy.dev, 1);
    assert.equal(moveRes.events[0].type, 'STAFF_DISPATCHED');
    assert.equal(moveRes.events[0].queuedWhilePaused, true);

    // 2. Redirect while paused dev -> infra
    const redirRes = dispatch(s, { type: 'MOVE_STAFF', staffId: 'st_1', targetRoom: 'infra' });
    s = redirRes.state;
    alice = s.staff.find((u) => u.id === 'st_1');
    assert.equal(alice.targetRoom, 'infra');
    assert.equal(alice.queuedWhilePaused, true);
    assert.equal(alice.departedFromDoor, true);
    assert.equal(s.roomOccupancy.dev, 0, 'Redirect must release dev reservation');
    assert.equal(s.roomOccupancy.infra, 2, 'Redirect must reserve slot in infra alongside Marcus');
    assert.ok(Number.isInteger(alice.targetStationIndex));

    // 3. Cancel by dispatching back to sec while paused at door
    const cancelRes = dispatch(s, { type: 'MOVE_STAFF', staffId: 'st_1', targetRoom: 'sec' });
    s = cancelRes.state;
    alice = s.staff.find((u) => u.id === 'st_1');
    assert.ok(cancelRes.events.some((e) => e.type === 'STAFF_MOVE_CANCELLED' && e.staffId === 'st_1'));
    assert.equal(alice.room, 'sec');
    assert.equal(alice.stationIndex, aliceInitSlot);
    assert.equal(alice.originRoom, null);
    assert.equal(alice.originStationIndex, null);
    assert.equal(alice.targetRoom, null);
    assert.equal(alice.targetStationIndex, null);
    assert.equal(alice.queuedWhilePaused, false);
    assert.equal(alice.departedFromDoor, false);
    assert.equal(s.roomOccupancy.sec, 1);
    assert.equal(s.roomOccupancy.infra, 1);

    // 4. Queue again paused (sec -> dev), unpause: departedFromDoor stays true mid-transit, clears on arrival
    s = dispatch(s, { type: 'MOVE_STAFF', staffId: 'st_1', targetRoom: 'dev' }).state;
    const reservedDevSlot = s.staff.find((u) => u.id === 'st_1').targetStationIndex;
    s = dispatch(s, { type: 'SET_SPEED', speed: 1 }).state;
    s = step(s, 0.5).state;
    alice = s.staff.find((u) => u.id === 'st_1');
    assert.equal(alice.targetRoom, 'dev');
    assert.ok(alice.transitProgress > 0 && alice.transitProgress < 1);
    assert.equal(alice.queuedWhilePaused, false, 'queuedWhilePaused clears once walking');
    assert.equal(alice.departedFromDoor, true, 'departedFromDoor must remain true until arrival');

    const arriveRes = step(s, 2.5);
    s = arriveRes.state;
    alice = s.staff.find((u) => u.id === 'st_1');
    assert.equal(alice.room, 'dev');
    assert.equal(alice.stationIndex, reservedDevSlot);
    assert.equal(alice.targetRoom, null);
    assert.equal(alice.targetStationIndex, null);
    assert.equal(alice.departedFromDoor, false, 'departedFromDoor must clear on arrival');
    assert.ok(arriveRes.events.some((e) => e.type === 'STAFF_ARRIVED' && e.staffId === 'st_1' && e.room === 'dev'));
  });

  test('quarter rollover settles in-flight transits cleanly before entering quarterly_review', () => {
    let s = createGame(DATA, { seed: 4104, startPhase: 'kickoff' });
    s.plannedIncidentMonths = [];
    s.plannedPoachingSlots = [];
    s = dispatch(s, { type: 'START_QUARTER', speed: 1 }).state;
    s.month = 3;
    s.quarter = 1;
    s.monthProgress = 0.99;
    s.boardHistory = [
      { month: 1, quarter: 1, targetProfit: 16000, actualProfit: 40000, missedTarget: false },
      { month: 2, quarter: 1, targetProfit: 22000, actualProfit: 40000, missedTarget: false },
    ];
    s.treasury.monthActualProfit = 40000;

    // Dispatch Alice right before month 3 rollover (0.45s left < 2.0s transit)
    s = dispatch(s, { type: 'MOVE_STAFF', staffId: 'st_1', targetRoom: 'dev' }).state;
    const reservedSlot = s.staff.find((u) => u.id === 'st_1').targetStationIndex;
    assert.equal(s.staff.find((u) => u.id === 'st_1').targetRoom, 'dev');

    const r = step(s, 1.0);
    s = r.state;
    assert.equal(s.phase, 'quarterly_review');
    const alice = s.staff.find((u) => u.id === 'st_1');
    assert.equal(alice.room, 'dev', 'In-flight unit must settle into targetRoom at quarter rollover');
    assert.equal(alice.targetRoom, null);
    assert.equal(alice.stationIndex, reservedSlot);
    assert.equal(alice.queuedWhilePaused, false);
    assert.equal(alice.departedFromDoor, false);
    assert.ok(r.events.some((e) => e.type === 'STAFF_ARRIVED' && e.staffId === 'st_1' && e.room === 'dev'));
  });
});

describe('iteration 5 (pass 1): valuation integrity, burnout/staffing guardrails, alert settlement & security mechanics', () => {
  test('H2 run-rate isolates one-time Month-12 shocks from annualizedRunRateProfit, and Q1-Q2 tanking lowers weighted health', () => {
    let s = createGame(DATA, { seed: 5101, startPhase: 'kickoff' });
    s.plannedIncidentMonths = [];
    s.plannedPoachingSlots = [];
    s.month = 12;
    s.quarter = 4;
    s.kpis = { productQuality: 85, securityPosture: 60, systemUptime: 90, customerTrust: 90 };
    s.treasury.cash = 800000;
    s.treasury.monthOperatingProfit = 100000;
    s.treasury.monthActualProfit = 100000;
    s.boardHistory = [
      { month: 7, quarter: 3, targetProfit: 35000, actualProfit: 100000, operatingProfit: 100000, missedTarget: false },
      { month: 8, quarter: 3, targetProfit: 35000, actualProfit: 100000, operatingProfit: 100000, missedTarget: false },
      { month: 9, quarter: 3, targetProfit: 35000, actualProfit: 100000, operatingProfit: 100000, missedTarget: false },
      { month: 10, quarter: 4, targetProfit: 65000, actualProfit: 100000, operatingProfit: 100000, missedTarget: false },
      { month: 11, quarter: 4, targetProfit: 65000, actualProfit: 100000, operatingProfit: 100000, missedTarget: false },
    ];
    s = dispatch(s, { type: 'START_QUARTER', speed: 1 }).state;
    const opProfitBefore = s.treasury.monthOperatingProfit;
    const cashBefore = s.treasury.cash;

    // 1. One-time Month-12 poaching retention bonus hits cash/monthActualProfit, NOT monthOperatingProfit
    const targetHuman = s.staff.find((u) => u.kind === 'human');
    s.pendingAlerts = [
      {
        id: 'alert_poach_m12',
        incidentId: 'poach_m12',
        kind: 'poaching',
        targetStaffId: targetHuman.id,
        targetStaffName: targetHuman.name,
        quarter: 4,
        title: `Poaching Alert: ${targetHuman.name}`,
        category: 'retention',
        severity: 2,
        damageProfile: 'short_term',
        remainingSec: ALERT_TIMEOUT_SEC,
        totalSec: ALERT_TIMEOUT_SEC,
        options: [
          {
            id: 'opt_poach_bonus',
            label: 'Pay Retention Bonus',
            retentionAction: 'bonus',
            costRange: [30000, 30000],
            isBlue: false,
            locked: false,
            isWorstDefault: false,
            roomImpacts: [],
          },
        ],
      },
    ];
    s = dispatch(s, { type: 'OPEN_ALERT', alertId: 'alert_poach_m12' }).state;
    s = dispatch(s, { type: 'CHOOSE_INCIDENT_OPTION', optionId: 'opt_poach_bonus' }).state;
    assert.equal(s.treasury.cash, cashBefore - 30000, 'Retention bonus must hit endingCash at 1x');
    assert.equal(s.treasury.monthOperatingProfit, opProfitBefore, 'Retention bonus must NOT reduce monthOperatingProfit');
    assert.equal(s.treasury.monthActualProfit, opProfitBefore - 30000);

    // 2. One-time Month-12 incident loss hits cash/monthActualProfit, NOT monthOperatingProfit
    const cashBeforeInc = s.treasury.cash;
    s.pendingAlerts = [
      {
        id: 'alert_inc_m12',
        incidentId: 'inc_m12_shock',
        quarter: 4,
        title: 'M12 Shock',
        category: 'ransomware',
        severity: 2,
        damageProfile: 'short_term',
        remainingSec: ALERT_TIMEOUT_SEC,
        totalSec: ALERT_TIMEOUT_SEC,
        options: [
          {
            id: 'opt_pay_m12',
            label: 'Pay one-time recovery',
            costRange: [40000, 40000],
            immediateKpiRanges: {},
            isBlue: false,
            locked: false,
            isWorstDefault: false,
            roomImpacts: [],
          },
        ],
      },
    ];
    s = dispatch(s, { type: 'OPEN_ALERT', alertId: 'alert_inc_m12' }).state;
    s = dispatch(s, { type: 'CHOOSE_INCIDENT_OPTION', optionId: 'opt_pay_m12' }).state;
    assert.equal(s.treasury.cash, cashBeforeInc - 40000, 'Incident loss must hit endingCash at 1x');
    assert.equal(s.treasury.monthOperatingProfit, opProfitBefore, 'Incident loss must NOT reduce monthOperatingProfit');

    // Finalize M12 entry and verify H2 annualizedRunRateProfit ignores the $70k one-time shocks
    s.boardHistory.push({
      month: 12,
      quarter: 4,
      targetProfit: 65000,
      actualProfit: 30000,
      operatingProfit: 100000,
      missedTarget: false,
    });
    const valClean = computeFinalValuation(s, 'victory');
    assert.equal(valClean.annualizedRunRateProfit, 1200000, 'H2 avg operatingProfit ($100k) * 12 must equal $1.2M');
    assert.equal(valClean.annualizedMonth12Profit, valClean.annualizedRunRateProfit);

    // 3. Tanking Q1-Q2 KPIs permanently lowers computeWeightedHealthMultiplier even if Q3-Q4 & Dec 31 are 100%
    const pristine = cloneState(s);
    pristine.kpis = { productQuality: 100, securityPosture: 100, systemUptime: 100, customerTrust: 100 };
    pristine.quarterlyResults = [
      { quarter: 1, kpis: { productQuality: 100, securityPosture: 100, systemUptime: 100, customerTrust: 100 } },
      { quarter: 2, kpis: { productQuality: 100, securityPosture: 100, systemUptime: 100, customerTrust: 100 } },
      { quarter: 3, kpis: { productQuality: 100, securityPosture: 100, systemUptime: 100, customerTrust: 100 } },
      { quarter: 4, kpis: { productQuality: 100, securityPosture: 100, systemUptime: 100, customerTrust: 100 } },
    ];
    const tankedEarly = cloneState(pristine);
    tankedEarly.quarterlyResults[0].kpis = { productQuality: 10, securityPosture: 10, systemUptime: 10, customerTrust: 10 };
    tankedEarly.quarterlyResults[1].kpis = { productQuality: 10, securityPosture: 10, systemUptime: 10, customerTrust: 10 };
    assert.equal(computeWeightedHealthMultiplier(pristine), 1.8);
    assert.ok(
      computeWeightedHealthMultiplier(tankedEarly) < computeWeightedHealthMultiplier(pristine),
      'Tanking Q1-Q2 must permanently lower weighted health even with 100% Dec 31 KPIs'
    );
  });

  test('hallway transit caps burnout at 75% without resigning; crisis-room burnout triggers severance, KPI shock & health penalty', () => {
    assert.equal(TRANSIT_BURNOUT_CAP, 75);
    assert.equal(BURNOUT_HEALTH_PENALTY, 0.08);

    // 1. Reversing human continuously in hallway for 120s caps at 75% and NEVER removes unit
    let sTransit = createGame(DATA, { seed: 5102, startPhase: 'kickoff' });
    sTransit.plannedIncidentMonths = [];
    sTransit.plannedPoachingSlots = [];
    sTransit = dispatch(sTransit, { type: 'START_QUARTER', speed: 1 }).state;
    const alice0 = sTransit.staff.find((u) => u.id === 'st_1');
    alice0.burnout = 70;
    alice0.transitDurationSec = 4;

    for (let i = 0; i < 120; i += 1) {
      const a = sTransit.staff.find((u) => u.id === 'st_1');
      assert.ok(a, 'Transit human must NEVER resign');
      const nextTarget = a.targetRoom === 'dev' ? 'sec' : 'dev';
      sTransit = dispatch(sTransit, { type: 'MOVE_STAFF', staffId: 'st_1', targetRoom: nextTarget }).state;
      sTransit = step(sTransit, 1.0).state;
    }
    const aliceAfter = sTransit.staff.find((u) => u.id === 'st_1');
    assert.ok(aliceAfter, 'Alice must survive 120s of hallway reversals');
    assert.closeTo(aliceAfter.burnout, TRANSIT_BURNOUT_CAP, 0.01, 'Transit burnout must cap at 75%');
    assert.equal(sTransit.burnoutResignations, 0);

    // 2. Crisis-room burnout resignation charges 1-month severance, KPI hits, increments burnoutResignations & lowers healthMultiplier
    let sBurn = createGame(DATA, { seed: 5103, startPhase: 'kickoff' });
    sBurn.plannedIncidentMonths = [];
    sBurn.plannedPoachingSlots = [];
    sBurn.kpis = { productQuality: 80, securityPosture: 80, systemUptime: 80, customerTrust: 80 };
    sBurn = dispatch(sBurn, { type: 'START_QUARTER', speed: 1 }).state;
    const alice = sBurn.staff.find((u) => u.id === 'st_1');
    alice.burnout = 99;
    const severanceExpected = alice.monthlySalary;
    const cashBefore = sBurn.treasury.cash;
    const opBefore = sBurn.treasury.monthOperatingProfit;
    const actualBefore = sBurn.treasury.monthActualProfit;
    const trustBefore = sBurn.kpis.customerTrust;
    const secBefore = sBurn.kpis.securityPosture;
    const hrBefore = sBurn.treasury.cumulativeSpend.hrFees || 0;

    sBurn.departments.sec.activeEvent = {
      id: 'evt_burn_pen',
      incidentId: 'inc_burn_pen',
      title: 'Nightmare Crunch',
      room: 'sec',
      workRemaining: 40,
      workTotal: 40,
      currentSpeed: 0.78,
      drainPerMonth: { securityPosture: -10 },
      resolutionMemo: 'Done.',
    };
    const rBurn = step(sBurn, 1.0);
    sBurn = rBurn.state;

    const depEvt = rBurn.events.find((e) => e.type === 'STAFF_DEPARTED' && e.staffId === 'st_1');
    assert.ok(depEvt && depEvt.reason === 'burnout', 'Must emit STAFF_DEPARTED with reason burnout');
    assert.equal(depEvt.severanceCost, severanceExpected);
    assert.equal(sBurn.burnoutResignations, 1);
    assert.ok(sBurn.treasury.cumulativeSpend.hrFees >= hrBefore + severanceExpected, 'Severance must log to hrFees');
    assert.ok(sBurn.treasury.cash < cashBefore - severanceExpected * 0.5, 'Severance must deduct from cash');
    assert.ok(
      sBurn.treasury.monthActualProfit < sBurn.treasury.monthOperatingProfit - severanceExpected * 0.9,
      'Severance must hit monthActualProfit without reducing monthOperatingProfit'
    );
    assert.ok(sBurn.treasury.monthOperatingProfit >= opBefore - 1000 || sBurn.treasury.monthActualProfit < actualBefore);
    assert.ok(sBurn.kpis.customerTrust <= trustBefore - 5.5, 'Burnout resignation must reduce Customer Trust');
    assert.ok(sBurn.kpis.securityPosture <= secBefore - 5.5, 'Burnout resignation must reduce room trait');

    const zeroBurn = cloneState(sBurn);
    zeroBurn.burnoutResignations = 0;
    const withBurn = cloneState(sBurn);
    withBurn.burnoutResignations = 1;
    assert.closeTo(
      computeWeightedHealthMultiplier(zeroBurn) - computeWeightedHealthMultiplier(withBurn),
      BURNOUT_HEALTH_PENALTY,
      0.01,
      'Each burnout resignation must reduce healthMultiplier by 0.08x'
    );
  });

  test('completed upgrade passive trait deltas scale by clamp(roomMult/0.5, 0, 1) while keeping Blue Options unlocked', () => {
    const setupRoom = (roomStaff) => {
      let s = createGame(DATA, { seed: 5104, startPhase: 'kickoff' });
      s.plannedIncidentMonths = [];
      s.plannedPoachingSlots = [];
      s.kpis = { productQuality: 60, securityPosture: 60, systemUptime: 90, customerTrust: 70 };
      s.departments.sec.capexOwned = ['capex_sec_zero_trust']; // +3.5/mo securityPosture, unlocks inc_phish_onboarding Blue Option
      s.staff = roomStaff;
      s = dispatch(s, { type: 'START_QUARTER', speed: 1 }).state;
      return s;
    };

    const getSecDeltaWithoutUpgrade = (roomMult) => (roomMult - 1.0) * TRAIT_SCALE_PER_MONTH;

    // 1. Deserted room (0.0x): 0% passive bonus (-4.0/mo), Blue Option still unlocked!
    const sEmpty = setupRoom([]);
    const surgeEmpty = sEmpty.activeSurges.includes('sec') ? -2.0 : 0;
    assert.closeTo(sEmpty.kpiRates.securityPosture, getSecDeltaWithoutUpgrade(0.0) + surgeEmpty, 0.05);
    const incDef = DATA.incidents.incidents.find((inc) => inc.id === 'inc_phish_onboarding');
    const alert = buildPendingAlert(sEmpty, getData(sEmpty), incDef);
    assert.equal(alert.blueOptionUnlocked, true, 'Blue Option must stay unlocked in deserted room');

    // 2. Partial staffing (0.2x AI bot with 0 risk): 40% passive bonus (3.5 * 0.4 = +1.4/mo)
    const sPartial = setupRoom([
      {
        id: 'bot_02',
        kind: 'agent',
        modelId: 'agent_intern_bot',
        name: 'TinyBot',
        initials: 'AI',
        role: 'sec',
        room: 'sec',
        stationIndex: 0,
        originRoom: null,
        originStationIndex: null,
        targetRoom: null,
        targetStationIndex: null,
        transitProgress: 0,
        transitDurationSec: 1.5,
        queuedWhilePaused: false,
        departedFromDoor: false,
        skill: 0.2,
        baseSkill: 0.2,
        driftMin: -0.05,
        driftMax: 0.05,
        aiRiskPerMonth: 0,
        burnout: 0,
        monthlyCompute: 4000,
        hiredMonth: 1,
      },
    ]);
    const ztSecDelta =
      DATA.upgrades.capex.find((u) => u.id === 'capex_sec_zero_trust')?.effects?.securityPostureMonthlyDelta ?? 4.0;
    const surgePartial = sPartial.activeSurges.includes('sec') ? -2.0 : 0;
    assert.closeTo(
      sPartial.kpiRates.securityPosture,
      getSecDeltaWithoutUpgrade(0.2) + surgePartial + ztSecDelta * 0.4,
      0.05,
      '0.2x staffing must deliver 40% of completed upgrade passive rate'
    );

    // 3. Threshold staffing (0.5x human): 100% passive bonus
    const sFull = setupRoom([
      {
        id: 'h_05',
        kind: 'human',
        name: 'SecHalf',
        initials: 'SH',
        role: 'sec',
        room: 'sec',
        stationIndex: 0,
        originRoom: null,
        originStationIndex: null,
        targetRoom: null,
        targetStationIndex: null,
        transitProgress: 0,
        transitDurationSec: 2,
        queuedWhilePaused: false,
        departedFromDoor: false,
        skills: { dev: 0.4, sec: 0.5, infra: 0.4, cx: 0.4 },
        initialSkills: { dev: 0.4, sec: 0.5, infra: 0.4, cx: 0.4 },
        burnout: 0,
        monthlySalary: 10000,
        hiredMonth: 1,
      },
    ]);
    const surgeFull = sFull.activeSurges.includes('sec') ? -2.0 : 0;
    assert.closeTo(
      sFull.kpiRates.securityPosture,
      getSecDeltaWithoutUpgrade(0.5) + surgeFull + ztSecDelta,
      0.05,
      '0.5x staffing must deliver 100% of completed upgrade passive rate'
    );
  });

  test('Month-12 alerts clamp triggerProgress <= 0.48 across 20 seeds; remaining pendingAlerts auto-expire before victory/defeat', () => {
    assert.equal(MONTH12_MAX_ALERT_PROGRESS, 0.48);

    // 1. 20 seeds: every Month-12 incident & poaching slot <= 0.48
    for (let seed = 1000; seed < 1020; seed += 1) {
      const incPlan = planIncidentSchedule(seed * 7919);
      for (const sl of incPlan.schedule) {
        if (sl.month === 12) {
          assert.ok(
            sl.triggerProgress <= MONTH12_MAX_ALERT_PROGRESS,
            `Seed ${seed} M12 incident triggerProgress=${sl.triggerProgress} exceeded ${MONTH12_MAX_ALERT_PROGRESS}`
          );
        }
      }
      const poachPlan = planPoachingSchedule(incPlan.rngState);
      for (const sl of poachPlan.schedule) {
        if (sl.month === 12) {
          assert.ok(
            sl.triggerProgress <= MONTH12_MAX_ALERT_PROGRESS,
            `Seed ${seed} M12 poaching triggerProgress=${sl.triggerProgress} exceeded ${MONTH12_MAX_ALERT_PROGRESS}`
          );
        }
      }
    }

    // 2. Non-fatal pendingAlert at end of Month 12 is auto-executed via isWorstDefault before victory
    let sVic = createGame(DATA, { seed: 5105, startPhase: 'kickoff' });
    sVic.plannedIncidentMonths = [];
    sVic.plannedPoachingSlots = [];
    sVic.month = 12;
    sVic.quarter = 4;
    sVic.monthProgress = 0.99;
    sVic.treasury.cash = 500000;
    sVic.treasury.monthActualProfit = 90000;
    sVic.treasury.monthOperatingProfit = 90000;
    sVic.kpis = { productQuality: 80, securityPosture: 60, systemUptime: 80, customerTrust: 80 };
    sVic.boardHistory = [
      { month: 10, quarter: 4, targetProfit: 50000, actualProfit: 80000, operatingProfit: 80000, missedTarget: false },
      { month: 11, quarter: 4, targetProfit: 50000, actualProfit: 80000, operatingProfit: 80000, missedTarget: false },
    ];
    sVic = dispatch(sVic, { type: 'START_QUARTER', speed: 1 }).state;
    sVic.pendingAlerts = [
      {
        id: 'alert_m12_ghost',
        incidentId: 'inc_m12_ghost',
        quarter: 4,
        title: 'Last-Second Ransom',
        category: 'ransomware',
        severity: 2,
        damageProfile: 'short_term',
        remainingSec: 15,
        totalSec: ALERT_TIMEOUT_SEC,
        options: [
          {
            id: 'opt_safe',
            label: 'Contain',
            costRange: [1000, 1000],
            isWorstDefault: false,
            isBlue: false,
            locked: false,
            roomImpacts: [],
          },
          {
            id: 'opt_worst',
            label: 'Ignore & Bleed',
            costRange: [25000, 25000],
            isWorstDefault: true,
            isBlue: false,
            locked: false,
            roomImpacts: [],
          },
        ],
      },
    ];
    const cashBeforeVic = sVic.treasury.cash;
    const rVic = step(sVic, 1.0);
    assert.equal(rVic.state.phase, 'victory');
    assert.equal(rVic.state.pendingAlerts.length, 0, 'Pending alerts must be emptied on M12 completion');
    assert.ok(rVic.events.some((e) => e.type === 'ALERT_EXPIRED' && e.optionId === 'opt_worst'));
    assert.ok(rVic.state.incidentHistory.some((h) => h.optionId === 'opt_worst' && h.autoExpired === true));
    assert.ok(rVic.state.treasury.cash < cashBeforeVic - 15000, 'Worst-default penalty must deduct cash before victory');

    // 3. Fatal pendingAlert at end of Month 12 triggers defeat instead of victory
    let sDef = cloneState(sVic);
    sDef.phase = 'running';
    sDef.speed = 1;
    sDef.month = 12;
    sDef.monthProgress = 0.99;
    sDef.treasury.cash = -35000;
    sDef.incidentHistory = [];
    sDef.pendingAlerts = [
      {
        id: 'alert_m12_fatal',
        incidentId: 'inc_m12_fatal',
        quarter: 4,
        title: 'Fatal Breach',
        category: 'ransomware',
        severity: 3,
        damageProfile: 'short_term',
        remainingSec: 15,
        totalSec: ALERT_TIMEOUT_SEC,
        options: [
          {
            id: 'opt_fatal_worst',
            label: 'Uncontained Loss',
            costRange: [30000, 30000],
            isWorstDefault: true,
            isBlue: false,
            locked: false,
            roomImpacts: [],
          },
        ],
      },
    ];
    const rDef = step(sDef, 1.0);
    assert.equal(rDef.state.phase, 'defeat', 'Fatal M12 pending alert must trigger defeat');
    assert.equal(rDef.state.defeatReason, 'insolvency');

    // Direct helper sanity check
    let sDirect = createGame(DATA, { seed: 5106, startPhase: 'running' });
    sDirect.pendingAlerts = [JSON.parse(JSON.stringify(sVic.pendingAlerts[0] || {
      id: 'alert_direct',
      incidentId: 'inc_direct',
      quarter: 4,
      title: 'Direct',
      options: [{ id: 'opt_w', label: 'W', costRange: [5000, 5000], isWorstDefault: true, roomImpacts: [] }],
    }))];
    const directEvts = resolveAllPendingAlertsAsExpired(sDirect, getData(sDirect));
    assert.equal(sDirect.pendingAlerts.length, 0);
    assert.ok(directEvts.some((e) => e.type === 'ALERT_EXPIRED'));
  });

  test('security live mechanics scale incident cost/work (Blue excluded), bleed Trust below 40%, and drag cash below 20%', () => {
    assert.equal(getSecurityIncidentMultiplier(0), 2.0);
    assert.equal(getSecurityIncidentMultiplier(60), 1.0);
    assert.equal(getSecurityIncidentMultiplier(100), 0.75);
    assert.equal(getLowSecurityMonthlyDrag(0), LOW_SECURITY_MAX_MONTHLY_DRAG);
    assert.equal(getLowSecurityMonthlyDrag(20), 0);
    assert.equal(getLowSecurityMonthlyDrag(60), 0);

    // 1. Standard incident at 0% Security scales cost & room work ~2x vs 60%; Blue Option is NOT penalized
    const runIncident = (secScore, useBlue = false) => {
      let s = createGame(DATA, { seed: 5107, startPhase: 'kickoff' });
      s.plannedIncidentMonths = [];
      s.plannedPoachingSlots = [];
      s.kpis.securityPosture = secScore;
      s.treasury.cash = 500000;
      s = dispatch(s, { type: 'START_QUARTER', speed: 1 }).state;
      // Blue Option lock is recomputed live from owned upgrades, so own the required upgrade
      s.departments.sec.capexOwned = ['capex_sec_zero_trust'];
      const cashBefore = s.treasury.cash;
      s.pendingAlerts = [
        {
          id: 'alert_sec_scale',
          incidentId: 'inc_sec_scale',
          quarter: 1,
          title: 'Ransom Probe',
          category: 'ransomware',
          severity: 2,
          damageProfile: 'short_term',
          remainingSec: ALERT_TIMEOUT_SEC,
          totalSec: ALERT_TIMEOUT_SEC,
          options: [
            {
              id: 'opt_std',
              label: 'Contain manually',
              costRange: [10000, 10000],
              immediateKpiRanges: {},
              isBlue: false,
              locked: false,
              isWorstDefault: false,
              roomImpacts: [{ room: 'sec', title: 'Sweep', workRange: [20, 20], drainPerMonth: { securityPosture: -8 } }],
            },
            {
              id: 'opt_blue',
              label: 'Blue Shield',
              costRange: [10000, 10000],
              immediateKpiRanges: {},
              isBlue: true,
              locked: false,
              isWorstDefault: false,
              requiredUpgradeId: 'capex_sec_zero_trust',
              roomImpacts: [{ room: 'sec', title: 'AutoContain', workRange: [20, 20], drainPerMonth: { securityPosture: -2 } }],
            },
          ],
        },
      ];
      s = dispatch(s, { type: 'OPEN_ALERT', alertId: 'alert_sec_scale' }).state;
      const res = dispatch(s, { type: 'CHOOSE_INCIDENT_OPTION', optionId: useBlue ? 'opt_blue' : 'opt_std' });
      const evt = res.events.find((e) => e.type === 'EVENT_EXECUTED');
      return {
        cost: cashBefore - res.state.treasury.cash,
        work: res.state.departments.sec.activeEvent.workTotal,
        secMult: evt.securityMultiplier,
      };
    };

    const atZero = runIncident(0, false);
    const atSixty = runIncident(60, false);
    const blueAtZero = runIncident(0, true);
    assert.equal(atZero.secMult, 2.0);
    assert.equal(atSixty.secMult, 1.0);
    assert.equal(atZero.cost, 20000);
    assert.equal(atSixty.cost, 10000);
    assert.equal(atZero.work, 40);
    assert.equal(atSixty.work, 20);
    assert.equal(blueAtZero.secMult, 1.0, 'Blue Option must NOT be penalized at 0% Security');
    assert.equal(blueAtZero.cost, 10000);
    assert.equal(blueAtZero.work, 20);

    // 2. Security = 0% applies -6.0/mo Trust bleed into kpiRates.customerTrust and $18,000/mo monthlySecurityDrag into netMonthlyCashFlow
    let sClean = createGame(DATA, { seed: 5108, startPhase: 'kickoff' });
    sClean.plannedIncidentMonths = [];
    sClean.plannedPoachingSlots = [];
    sClean.kpis = { productQuality: 60, securityPosture: 60, systemUptime: 90, customerTrust: 70 };
    sClean = dispatch(sClean, { type: 'START_QUARTER', speed: 1 }).state;

    let sExposed = createGame(DATA, { seed: 5108, startPhase: 'kickoff' });
    sExposed.plannedIncidentMonths = [];
    sExposed.plannedPoachingSlots = [];
    sExposed.kpis = { productQuality: 60, securityPosture: 0, systemUptime: 90, customerTrust: 70 };
    sExposed = dispatch(sExposed, { type: 'START_QUARTER', speed: 1 }).state;

    assert.equal(sClean.treasury.monthlySecurityDrag, 0);
    assert.equal(sExposed.treasury.monthlySecurityDrag, 18000);
    assert.closeTo(
      sClean.kpiRates.customerTrust - sExposed.kpiRates.customerTrust,
      6.0,
      0.05,
      'Security=0% must apply -6.0/mo Trust bleed'
    );
    assert.equal(
      sClean.treasury.netMonthlyCashFlow - sExposed.treasury.netMonthlyCashFlow,
      18000,
      'Security=0% must subtract $18,000/mo monthlySecurityDrag from netMonthlyCashFlow'
    );
  });
});

describe('iteration 6 (pass 2): bot economics, crowding curve, crisis-paused builds, correlated HR & missed-quarter penalty', () => {
  test('bot 4-tier curve, 1-month decommission wind-down fee, and SKILL_MIN drift floor (no upward bounce)', () => {
    const expectedSkills = {
      agent_intern_bot: 0.45,
      agent_copilot_pro: 0.68,
      agent_turbo_swarm: 0.94,
      agent_frontier_oracle: 1.22,
    };
    const models = DATA.agents.models;
    assert.equal(models.length, 4);
    for (const m of models) {
      assert.equal(m.baseSkill, expectedSkills[m.id], `Unexpected baseSkill for ${m.id}`);
    }

    // Compressed ProductFactor bounds [0.75, 1.35]
    assert.equal(getProductFactor(0), 0.75);
    assert.equal(getProductFactor(100), 1.35);

    // Decommission charges 1-month compute fee from cash & monthActualProfit (NOT monthOperatingProfit)
    let s = createGame(DATA, { seed: 6101, startPhase: 'kickoff' });
    s.plannedIncidentMonths = [];
    s.plannedPoachingSlots = [];
    s = dispatch(s, { type: 'DEPLOY_AGENT', modelId: 'agent_turbo_swarm', targetRoom: 'cx' }).state;
    s = dispatch(s, { type: 'START_QUARTER', speed: 1 }).state;
    const bot = s.staff.find((u) => u.kind === 'agent');
    const fee = bot.monthlyCompute;
    assert.equal(fee, 5800);
    const cashBefore = s.treasury.cash;
    const opBefore = s.treasury.monthOperatingProfit;
    const actualBefore = s.treasury.monthActualProfit;
    const computeSpendBefore = s.treasury.cumulativeSpend.agentCompute;

    const decRes = dispatch(s, { type: 'DECOMMISSION_AGENT', agentId: bot.id });
    s = decRes.state;
    const decEvt = decRes.events.find((e) => e.type === 'AGENT_DECOMMISSIONED');
    assert.ok(decEvt);
    assert.equal(decEvt.terminationFee, fee);
    assert.equal(s.treasury.cash, cashBefore - fee, 'Termination fee must deduct from cash');
    assert.equal(s.treasury.monthOperatingProfit, opBefore, 'Termination fee must NOT reduce monthOperatingProfit');
    assert.equal(s.treasury.monthActualProfit, actualBefore - fee, 'Termination fee must hit monthActualProfit');
    assert.equal(s.treasury.cumulativeSpend.agentCompute, computeSpendBefore + fee);

    // Bot at SKILL_MIN (0.15) receiving negative drift stays at 0.15 (never bounces upward!)
    let sFloor = createGame(DATA, { seed: 6102, startPhase: 'running' });
    sFloor.month = 4;
    sFloor.quarter = 2;
    sFloor.staff = [
      {
        id: 'ag_floor',
        kind: 'agent',
        modelId: 'agent_intern_bot',
        name: 'FloorBot',
        initials: 'AI',
        room: 'cx',
        stationIndex: 0,
        originRoom: null,
        originStationIndex: null,
        targetRoom: null,
        targetStationIndex: null,
        transitProgress: 0,
        transitDurationSec: 1.5,
        queuedWhilePaused: false,
        departedFromDoor: false,
        skill: SKILL_MIN,
        aiRiskPerMonth: 1.2,
        driftMin: -0.25,
        driftMax: -0.05,
        lastDriftDelta: 0,
        burnout: 0,
        monthlyCompute: 2500,
        monthlySalary: 2500,
        hiredMonth: 1,
      },
    ];
    const driftEvents = applyQuarterlyAgentDrift(sFloor);
    assert.equal(driftEvents.length, 1);
    assert.equal(driftEvents[0].newSkill, SKILL_MIN, 'Bot at SKILL_MIN drifting negative must remain at SKILL_MIN');
    assert.equal(driftEvents[0].delta, 0);
    assert.equal(sFloor.staff[0].skill, SKILL_MIN);
  });

  test('room crowding applies [1, 1, 0.80, 0.65, 0.50, 0.40] sorted descending across roomMultipliers & crowding flag', () => {
    assert.deepEqual(ROOM_CROWDING_WEIGHTS, [1.0, 1.0, 0.80, 0.65, 0.50, 0.40]);
    assert.equal(applyCrowdingCurve([1.0, 1.0]), 2.0);
    assert.equal(applyCrowdingCurve([1.0, 1.0, 1.0]), 2.8);
    assert.equal(applyCrowdingCurve([0.4, 1.0, 1.0]), 2.32, 'Weak unit must be weighted 0.80, never penalizing 1.0 leads');
    assert.equal(applyCrowdingCurve([1, 1, 1, 1, 1, 1]), 4.35);

    const makeHuman = (id, idx, skill) => ({
      id,
      kind: 'human',
      name: id,
      initials: id.slice(0, 2).toUpperCase(),
      role: 'dev',
      room: 'dev',
      stationIndex: idx,
      originRoom: null,
      originStationIndex: null,
      targetRoom: null,
      targetStationIndex: null,
      transitProgress: 0,
      transitDurationSec: 2,
      queuedWhilePaused: false,
      departedFromDoor: false,
      skills: { dev: skill, sec: 0.4, infra: 0.4, cx: 0.4 },
      initialSkills: { dev: skill, sec: 0.4, infra: 0.4, cx: 0.4 },
      burnout: 0,
      monthlySalary: 12000,
      hiredMonth: 1,
    });

    // 2 units -> no crowding
    let s2 = createGame(DATA, { seed: 6103, startPhase: 'kickoff' });
    s2.staff = [makeHuman('h1', 0, 1.0), makeHuman('h2', 1, 1.0)];
    s2 = dispatch(s2, { type: 'START_QUARTER', speed: 1 }).state;
    assert.equal(s2.roomMultipliers.dev, 2.0);
    assert.equal(s2.roomHumanMultipliers.dev, 2.0);
    assert.equal(s2.roomCrowdingActive.dev, false);

    // 3 units (weak unit added first in array!) -> 1.0*1 + 1.0*1 + 0.5*0.80 = 2.40, crowding active
    let s3 = createGame(DATA, { seed: 6103, startPhase: 'kickoff' });
    s3.staff = [makeHuman('h_weak', 0, 0.5), makeHuman('h1', 1, 1.0), makeHuman('h2', 2, 1.0)];
    s3 = dispatch(s3, { type: 'START_QUARTER', speed: 1 }).state;
    assert.equal(s3.roomMultipliers.dev, 2.4);
    assert.equal(s3.roomHumanMultipliers.dev, 2.4);
    assert.equal(s3.roomCrowdingActive.dev, true);

    // 6 units at 1.0x -> 1 + 1 + 0.8 + 0.65 + 0.5 + 0.4 = 4.35
    let s6 = createGame(DATA, { seed: 6103, startPhase: 'kickoff' });
    s6.staff = Array.from({ length: 6 }, (_, i) => makeHuman(`h${i}`, i, 1.0));
    s6 = dispatch(s6, { type: 'START_QUARTER', speed: 1 }).state;
    assert.equal(s6.roomMultipliers.dev, 4.35);
    assert.equal(s6.roomHumanMultipliers.dev, 4.35);
    assert.equal(s6.roomCrowdingActive.dev, true);
  });

  test('active room crisis pauses upgrade construction (pausedReason: active_event) and resumes when cleared', () => {
    let s = createGame(DATA, { seed: 6104, startPhase: 'kickoff' });
    s.plannedIncidentMonths = [];
    s.plannedPoachingSlots = [];
    s = dispatch(s, { type: 'BUY_TECH', nodeId: 'sec_sso_mfa' }).state;
    s = dispatch(s, { type: 'START_QUARTER', speed: 1 }).state;

    // Build cleanly for 5s
    s = step(s, 5.0).state;
    const progressBeforeCrisis = s.departments.sec.deployments[0].progressSec;
    assert.ok(progressBeforeCrisis > 0, 'Upgrade should build before crisis hits');

    // Inject active room crisis in sec
    s.departments.sec.activeEvent = {
      id: 'evt_pause_test',
      incidentId: 'inc_pause_test',
      title: 'Live Breach',
      room: 'sec',
      workRemaining: 3.0,
      workTotal: 3.0,
      currentSpeed: 0.78,
      drainPerMonth: { securityPosture: -8 },
      resolutionMemo: 'Cleared!',
    };

    // During crisis, progress freezes and pausedReason === 'active_event'
    s = step(s, 2.0).state;
    const depDuring = s.departments.sec.deployments[0];
    assert.equal(depDuring.status, 'paused');
    assert.equal(depDuring.pausedReason, 'active_event');
    assert.equal(depDuring.currentSpeed, 0);
    assert.equal(depDuring.progressSec, progressBeforeCrisis, 'Upgrade progress must stay frozen while room crisis is active');

    // Clear the crisis and verify upgrade resumes building automatically
    const rAfter = step(s, 6.0);
    s = rAfter.state;
    assert.equal(s.departments.sec.activeEvent, null, 'Crisis should have cleared');
    const depAfter = s.departments.sec.deployments[0];
    assert.equal(depAfter.status, 'deploying');
    assert.equal(depAfter.pausedReason, null);
    assert.ok(depAfter.progressSec > progressBeforeCrisis, 'Upgrade must resume building once crisis clears');
  });

  test('correlated HR pricing (top-half skill costs more) and escalating refresh fees reset on quarter rollover', () => {
    assert.deepEqual(HR_REFRESH_FEE_STEPS, [10000, 20000, 35000, 50000]);

    // 1. Sample 30 generated specialists & check top-half skill vs bottom-half salary/hireFee
    const sGen = createGame(DATA, { seed: 6105, startPhase: 'kickoff' });
    const data = getData(sGen);
    const pool = [];
    for (let i = 0; i < 30; i += 1) {
      const c = generateCandidate(sGen, data);
      let skillScore;
      if (c.primaryRole === 'generalist') {
        const vals = Object.values(c.skills);
        skillScore = vals.reduce((a, b) => a + b, 0) / vals.length;
      } else {
        const primary = c.skills[c.primaryRole] || 0;
        const others = Object.entries(c.skills)
          .filter(([k]) => k !== c.primaryRole)
          .map(([, v]) => v);
        skillScore = primary * 0.65 + (others.reduce((a, b) => a + b, 0) / others.length) * 0.35;
      }
      pool.push({ c, skillScore });
    }
    const specialists = pool.filter((p) => p.c.primaryRole !== 'generalist').sort((a, b) => a.skillScore - b.skillScore);
    const half = Math.floor(specialists.length / 2);
    const avg = (arr, fn) => arr.reduce((sum, x) => sum + fn(x), 0) / arr.length;
    const lowSal = avg(specialists.slice(0, half), (p) => p.c.monthlySalary);
    const highSal = avg(specialists.slice(specialists.length - half), (p) => p.c.monthlySalary);
    const lowFee = avg(specialists.slice(0, half), (p) => p.c.hireFee);
    const highFee = avg(specialists.slice(specialists.length - half), (p) => p.c.hireFee);
    assert.ok(highSal > lowSal, `Expected top-half avg salary (${highSal}) > bottom-half (${lowSal})`);
    assert.ok(highFee > lowFee, `Expected top-half avg hireFee (${highFee}) > bottom-half (${lowFee})`);

    // 2. Refresh fee escalates $10k -> $20k -> $35k -> $50k and resets to $10k on quarter rollover
    let s = createGame(DATA, { seed: 6106, startPhase: 'kickoff' });
    s.plannedIncidentMonths = [];
    s.plannedPoachingSlots = [];
    s.treasury.cash = 500000;
    assert.equal(s.hr.refreshFee, 10000);
    assert.equal(s.hr.refreshesThisQuarter, 0);

    for (const [idx, expectedFee] of HR_REFRESH_FEE_STEPS.entries()) {
      const cashBefore = s.treasury.cash;
      const res = dispatch(s, { type: 'REFRESH_CANDIDATES' });
      s = res.state;
      const ev = res.events.find((e) => e.type === 'CANDIDATES_REFRESHED');
      assert.equal(ev.fee, expectedFee, `Refresh #${idx + 1} should charge ${expectedFee}`);
      assert.equal(s.treasury.cash, cashBefore - expectedFee);
      assert.equal(s.hr.refreshesThisQuarter, idx + 1);
      const nextExpected = HR_REFRESH_FEE_STEPS[Math.min(idx + 1, HR_REFRESH_FEE_STEPS.length - 1)];
      assert.equal(s.hr.refreshFee, nextExpected);
    }

    // Extra refresh caps at $50k
    const capRes = dispatch(s, { type: 'REFRESH_CANDIDATES' });
    s = capRes.state;
    assert.equal(capRes.events.find((e) => e.type === 'CANDIDATES_REFRESHED').fee, 50000);

    // Quarter rollover resets refreshFee back to $10k and refreshesThisQuarter to 0
    s = dispatch(s, { type: 'START_QUARTER', speed: 1 }).state;
    s.month = 3;
    s.quarter = 1;
    s.monthProgress = 0.99;
    s.boardHistory = [
      { month: 1, quarter: 1, targetProfit: 16000, actualProfit: 40000, operatingProfit: 40000, missedTarget: false },
      { month: 2, quarter: 1, targetProfit: 20000, actualProfit: 40000, operatingProfit: 40000, missedTarget: false },
    ];
    s.treasury.monthActualProfit = 40000;
    s.treasury.monthOperatingProfit = 40000;
    s = step(s, 2.0).state;
    assert.equal(s.phase, 'quarterly_review');
    assert.equal(s.hr.refreshesThisQuarter, 0);
    assert.equal(s.hr.refreshFee, 10000);
  });

  test('missing Q1 increments missedQuartersTotal and applies -0.08x health penalty even after hitting Q2-Q4', () => {
    assert.equal(MISSED_QUARTER_HEALTH_PENALTY, 0.08);

    let s = createGame(DATA, { seed: 6107, startPhase: 'kickoff' });
    s.plannedIncidentMonths = [];
    s.plannedPoachingSlots = [];
    s.treasury.cash = 500000;
    s = dispatch(s, { type: 'START_QUARTER', speed: 1 }).state;
    s.month = 3;
    s.quarter = 1;
    s.monthProgress = 0.99;
    s.boardHistory = [
      { month: 1, quarter: 1, targetProfit: 16000, actualProfit: 5000, operatingProfit: 5000, missedTarget: true },
      { month: 2, quarter: 1, targetProfit: 20000, actualProfit: 5000, operatingProfit: 5000, missedTarget: true },
    ];
    s.treasury.monthActualProfit = 5000;
    s.treasury.monthOperatingProfit = 5000;
    s = step(s, 2.0).state;
    assert.equal(s.phase, 'quarterly_review');
    assert.equal(s.missedQuartersTotal, 1);

    // Hit Q2-Q4 with identical KPIs and compare penalty directly
    const withMiss = cloneState(s);
    withMiss.phase = 'victory';
    withMiss.kpis = { productQuality: 85, securityPosture: 85, systemUptime: 85, customerTrust: 85 };
    withMiss.quarterlyResults = [
      { quarter: 1, kpis: { ...withMiss.kpis } },
      { quarter: 2, kpis: { ...withMiss.kpis } },
      { quarter: 3, kpis: { ...withMiss.kpis } },
      { quarter: 4, kpis: { ...withMiss.kpis } },
    ];
    const withoutMiss = cloneState(withMiss);
    withoutMiss.missedQuartersTotal = 0;

    assert.closeTo(
      computeWeightedHealthMultiplier(withoutMiss) - computeWeightedHealthMultiplier(withMiss),
      MISSED_QUARTER_HEALTH_PENALTY,
      0.001,
      'One missed quarter must reduce weighted healthMultiplier by 0.08x'
    );
    assert.equal(getRunSummary(withMiss).missedQuartersTotal, 1);
    assert.equal(getRunSummary(withMiss).missedQuarterPenalty, 0.08);
  });
});

describe('pass 3: variance normalization, true dilemmas, option shuffle, auto-expire & poaching targeting', () => {
  test('planPoachingSchedule emits 1..3 alerts in Q2-Q4 (never 0), Month-12 <= 0.45, with seed variety', () => {
    assert.equal(MIN_POACHING_PER_RUN, 1);
    assert.equal(MAX_POACHING_PER_RUN, 3);
    const counts = new Set();
    for (let seed = 200; seed < 240; seed += 1) {
      const slots = planPoachingSchedule(seed * 7919).schedule;
      assert.inRange(slots.length, 1, 3, `seed ${seed} poaching count=${slots.length}`);
      counts.add(slots.length);
      for (const sl of slots) {
        assert.inRange(sl.quarter, 2, 4, `poaching quarter must be Q2-Q4 (got ${sl.quarter})`);
        if (sl.month === 12) {
          assert.ok(sl.triggerProgress <= 0.45, `seed ${seed} M12 poaching triggerProgress=${sl.triggerProgress} > 0.45`);
        }
      }
    }
    assert.ok(counts.size >= 2, `Expected poaching count variety across 40 seeds, got ${[...counts].join(',')}`);
  });

  test('rollStartingKpis & createGame clamp traits in [42, 58] with sum in [192, 208] and deterministic variety', () => {
    assert.equal(STARTING_KPI_MIN, 42);
    assert.equal(STARTING_KPI_MAX, 58);
    assert.equal(STARTING_KPI_SUM_MIN, 192);
    assert.equal(STARTING_KPI_SUM_MAX, 208);

    const a1 = rollStartingKpis(77777).kpis;
    const a2 = rollStartingKpis(77777).kpis;
    assert.deepEqual(a1, a2, 'rollStartingKpis must be deterministic per seed');

    const sums = new Set();
    const shapes = new Set();
    for (let seed = 300; seed < 330; seed += 1) {
      const s = createGame(DATA, { seed: seed * 1013, startPhase: 'kickoff' });
      const vals = Object.values(s.kpis);
      for (const v of vals) {
        assert.inRange(v, STARTING_KPI_MIN, STARTING_KPI_MAX, `seed ${seed} KPI=${v}`);
      }
      const sum = vals.reduce((acc, v) => acc + v, 0);
      assert.inRange(sum, STARTING_KPI_SUM_MIN, STARTING_KPI_SUM_MAX, `seed ${seed} KPI sum=${sum}`);
      sums.add(sum);
      shapes.add(vals.join(','));
    }
    assert.ok(sums.size >= 2, 'Expected varied starting KPI sums across 30 seeds');
    assert.ok(shapes.size >= 10, 'Expected varied starting KPI shapes across 30 seeds');
  });

  test('buildPendingAlert deterministically shuffles standard options by (seed, incidentId) without mutating rngState and pins Blue 3rd', () => {
    const incDef = DATA.incidents.incidents[0];
    const orderings = new Set();
    for (let seed = 400; seed < 430; seed += 1) {
      const s = createGame(DATA, { seed: seed * 3571, startPhase: 'running' });
      const rngBefore = s.rngState;
      const alert1 = buildPendingAlert(s, getData(s), incDef);
      const alert2 = buildPendingAlert(s, getData(s), incDef);

      assert.equal(s.rngState, rngBefore, 'buildPendingAlert must not mutate state.rngState');
      assert.equal(alert1.options.length, 3);
      assert.equal(alert1.options[2].isBlue, true, 'Blue Option must remain pinned at index 2');
      assert.deepEqual(
        alert1.options.map((o) => o.id),
        alert2.options.map((o) => o.id),
        'Standard option shuffle must be deterministic for identical (seed, incidentId)'
      );
      orderings.add(`${alert1.options[0].id}|${alert1.options[1].id}`);
    }
    assert.equal(orderings.size, 2, `Expected both standard option orderings across 30 seeds, got ${orderings.size}`);
  });

  test('buildAutoExpiredOption & 20s expiry are strictly worse than both standard options; missed poaching deducts -4 room trait', () => {
    assert.equal(AUTO_EXPIRE_COST_MULT, 1.25);
    assert.equal(AUTO_EXPIRE_WORK_MULT, 1.20);
    assert.equal(AUTO_EXPIRE_EXTRA_KPI_HIT, -3);
    assert.equal(POACHING_MISSED_TRAIT_HIT, -4);

    // 1. Direct buildAutoExpiredOption check & 20s standard alert expiry
    const sDirect = createGame(DATA, { seed: 7101, startPhase: 'running' });
    const incDef = DATA.incidents.incidents.find((inc) => inc.quarter === 2) || DATA.incidents.incidents[0];
    const alert = buildPendingAlert(sDirect, getData(sDirect), incDef);
    const stdOpts = alert.options.filter((o) => !o.isBlue);
    const maxStdCostLo = Math.max(...stdOpts.map((o) => o.costRange[0]));
    const maxStdCostHi = Math.max(...stdOpts.map((o) => o.costRange[1]));
    const maxStdWorkHi = Math.max(
      ...stdOpts.map((o) => o.roomImpacts.reduce((sum, imp) => sum + imp.workRange[1], 0))
    );

    const escalated = buildAutoExpiredOption(alert);
    assert.equal(escalated.isAutoEscalated, true);
    assert.equal(escalated.isWorstDefault, true);
    assert.equal(escalated.isBlue, false);
    assert.ok(escalated.costRange[0] >= Math.round(maxStdCostLo * AUTO_EXPIRE_COST_MULT), 'Escalated cost min must beat both standard options');
    assert.ok(escalated.costRange[1] > maxStdCostHi, 'Escalated cost max must strictly exceed both standard options');
    const escWorkHi = escalated.roomImpacts.reduce((sum, imp) => sum + imp.workRange[1], 0);
    assert.ok(escWorkHi > maxStdWorkHi, `Escalated workTotal (${escWorkHi}) must strictly exceed both standard options (${maxStdWorkHi})`);
    for (const rng of Object.values(escalated.immediateKpiRanges)) {
      assert.ok(rng[1] <= -2 && rng[0] <= rng[1] - 2, 'Escalated immediateKpiRanges must guarantee negative shock');
    }

    // Also verify 20s expiry in simulation uses escalated payload
    let sExpInc = createGame(DATA, { seed: 7102, startPhase: 'kickoff' });
    sExpInc.plannedIncidentMonths = [];
    sExpInc.plannedPoachingSlots = [];
    sExpInc.treasury.cash = 500000;
    sExpInc = dispatch(sExpInc, { type: 'START_QUARTER', speed: 1 }).state;
    const cashBeforeExp = sExpInc.treasury.cash;
    sExpInc.pendingAlerts = [buildPendingAlert(sExpInc, getData(sExpInc), incDef)];
    const rExpInc = step(sExpInc, ALERT_TIMEOUT_SEC + 1);
    sExpInc = rExpInc.state;
    const expEvt = rExpInc.events.find((e) => e.type === 'EVENT_EXECUTED');
    assert.ok(expEvt, 'Expired standard alert must emit EVENT_EXECUTED');
    assert.ok(
      expEvt.rolledCost >= escalated.costRange[0] || cashBeforeExp - sExpInc.treasury.cash > maxStdCostLo,
      'Expired standard alert must apply escalated cost'
    );

    // 2. Poaching: explicit opt_poach_walk leaves traits intact; 20s expiry deducts -4 from departed human's room trait
    const setupPoach = (seed) => {
      let s = createGame(DATA, { seed, startPhase: 'kickoff' });
      s.plannedIncidentMonths = [];
      s.plannedPoachingSlots = [{ quarter: 2, month: 4, triggerProgress: 0.2, triggered: false }];
      s.kpis = { productQuality: 60, securityPosture: 60, systemUptime: 60, customerTrust: 60 };
      s.month = 4;
      s.quarter = 2;
      s = dispatch(s, { type: 'START_QUARTER', speed: 1 }).state;
      s = step(s, 10).state;
      assert.equal(s.pendingAlerts.length, 1);
      assert.equal(s.pendingAlerts[0].kind, 'poaching');
      return s;
    };
    const traitMap = { dev: 'productQuality', sec: 'securityPosture', infra: 'systemUptime', cx: 'customerTrust' };

    let sWalk = setupPoach(7103);
    const wId = sWalk.pendingAlerts[0].targetStaffId;
    const wTrait = traitMap[sWalk.staff.find((u) => u.id === wId).room];
    const wTraitBefore = sWalk.kpis[wTrait];
    sWalk = dispatch(sWalk, { type: 'OPEN_ALERT', alertId: sWalk.pendingAlerts[0].id }).state;
    const resWalk = dispatch(sWalk, { type: 'CHOOSE_INCIDENT_OPTION', optionId: 'opt_poach_walk' });
    assert.equal(resWalk.state.kpis[wTrait], wTraitBefore, 'Explicit opt_poach_walk must leave room trait intact');

    let sMiss = setupPoach(7103);
    const mId = sMiss.pendingAlerts[0].targetStaffId;
    const mTrait = traitMap[sMiss.staff.find((u) => u.id === mId).room];
    // Freeze natural rate drift over 21s by comparing against a no-poaching control run
    let sCtrl = setupPoach(7103);
    sCtrl.pendingAlerts = [];
    const rMiss = step(sMiss, ALERT_TIMEOUT_SEC + 1);
    const rCtrl = step(sCtrl, ALERT_TIMEOUT_SEC + 1);
    assert.ok(rMiss.events.some((e) => e.type === 'STAFF_DEPARTED' && e.reason === 'poaching_missed'));
    const expHist = rMiss.state.incidentHistory.find((h) => h.autoExpired === true);
    assert.ok(expHist, 'Missed poaching must record autoExpired history entry');
    assert.ok(
      rMiss.state.kpis[mTrait] < rCtrl.state.kpis[mTrait] - 2.0,
      `Missed poaching must hit departed human's room trait (${mTrait}): miss=${rMiss.state.kpis[mTrait]} vs ctrl=${rCtrl.state.kpis[mTrait]}`
    );
    if (expHist.rolledKpis) {
      assert.equal(expHist.rolledKpis[mTrait], POACHING_MISSED_TRAIT_HIT);
    }
  });

  test('checkScheduledPoaching targets 1.40x specialist over 0.68x 4-room generalist, with tenure tiebreak', () => {
    // 1. Specialist (peak 1.40, sum 2.60) beats generalist (peak 0.68, sum 2.72)
    let sSpec = createGame(DATA, { seed: 7201, startPhase: 'running' });
    sSpec.plannedIncidentMonths = [];
    sSpec.month = 4;
    sSpec.quarter = 2;
    sSpec.monthProgress = 0.5;
    sSpec.plannedPoachingSlots = [{ quarter: 2, month: 4, triggerProgress: 0.2, triggered: false }];
    sSpec.staff = [
      { id: 'gen_1', kind: 'human', name: 'Gen', initials: 'GN', role: 'generalist', room: 'dev', stationIndex: 0, originRoom: null, originStationIndex: null, targetRoom: null, targetStationIndex: null, transitProgress: 0, transitDurationSec: 2, queuedWhilePaused: false, departedFromDoor: false, skills: { dev: 0.68, sec: 0.68, infra: 0.68, cx: 0.68 }, initialSkills: { dev: 0.68, sec: 0.68, infra: 0.68, cx: 0.68 }, burnout: 0, monthlySalary: 10000, hiredMonth: 1 },
      { id: 'spec_1', kind: 'human', name: 'Spec', initials: 'SP', role: 'sec', room: 'sec', stationIndex: 0, originRoom: null, originStationIndex: null, targetRoom: null, targetStationIndex: null, transitProgress: 0, transitDurationSec: 2, queuedWhilePaused: false, departedFromDoor: false, skills: { dev: 0.40, sec: 1.40, infra: 0.40, cx: 0.40 }, initialSkills: { dev: 0.40, sec: 1.40, infra: 0.40, cx: 0.40 }, burnout: 0, monthlySalary: 12000, hiredMonth: 3 },
      { id: 'jun_1', kind: 'human', name: 'Jun', initials: 'JR', role: 'cx', room: 'cx', stationIndex: 0, originRoom: null, originStationIndex: null, targetRoom: null, targetStationIndex: null, transitProgress: 0, transitDurationSec: 2, queuedWhilePaused: false, departedFromDoor: false, skills: { dev: 0.30, sec: 0.30, infra: 0.30, cx: 0.50 }, initialSkills: { dev: 0.30, sec: 0.30, infra: 0.30, cx: 0.50 }, burnout: 0, monthlySalary: 8000, hiredMonth: 2 },
    ];
    // Verify topPool excludes the 0.50 junior, and if we check across seeds spec_1 is targeted first (tenure tiebreak tested below)
    const evtsSpec = checkScheduledPoaching(sSpec, getData(sSpec));
    assert.ok(evtsSpec.some((e) => e.type === 'ALERT_ADDED'));
    assert.ok(
      sSpec.pendingAlerts[0].targetStaffId === 'spec_1' || sSpec.pendingAlerts[0].targetStaffId === 'gen_1',
      `Expected topPool member, got ${sSpec.pendingAlerts[0].targetStaffId}`
    );
    // With 2 specialists at 1.40 (tenure 1 vs 2) and 1 generalist at 0.68, generalist must NEVER be picked
    const pickedIds = new Set();
    for (let seed = 7210; seed < 7230; seed += 1) {
      const sTie = createGame(DATA, { seed, startPhase: 'running' });
      sTie.plannedIncidentMonths = [];
      sTie.month = 4;
      sTie.quarter = 2;
      sTie.monthProgress = 0.5;
      sTie.plannedPoachingSlots = [{ quarter: 2, month: 4, triggerProgress: 0.2, triggered: false }];
      sTie.staff = [
        { id: 'gen_1', kind: 'human', name: 'Gen', initials: 'GN', role: 'generalist', room: 'dev', stationIndex: 0, originRoom: null, originStationIndex: null, targetRoom: null, targetStationIndex: null, transitProgress: 0, transitDurationSec: 2, queuedWhilePaused: false, departedFromDoor: false, skills: { dev: 0.68, sec: 0.68, infra: 0.68, cx: 0.68 }, initialSkills: { dev: 0.68, sec: 0.68, infra: 0.68, cx: 0.68 }, burnout: 0, monthlySalary: 10000, hiredMonth: 1 },
        { id: 'spec_new', kind: 'human', name: 'SpecNew', initials: 'SN', role: 'infra', room: 'infra', stationIndex: 0, originRoom: null, originStationIndex: null, targetRoom: null, targetStationIndex: null, transitProgress: 0, transitDurationSec: 2, queuedWhilePaused: false, departedFromDoor: false, skills: { dev: 0.40, sec: 0.40, infra: 1.40, cx: 0.40 }, initialSkills: { dev: 0.40, sec: 0.40, infra: 1.40, cx: 0.40 }, burnout: 0, monthlySalary: 12000, hiredMonth: 3 },
        { id: 'spec_vet', kind: 'human', name: 'SpecVet', initials: 'SV', role: 'sec', room: 'sec', stationIndex: 0, originRoom: null, originStationIndex: null, targetRoom: null, targetStationIndex: null, transitProgress: 0, transitDurationSec: 2, queuedWhilePaused: false, departedFromDoor: false, skills: { dev: 0.40, sec: 1.40, infra: 0.40, cx: 0.40 }, initialSkills: { dev: 0.40, sec: 1.40, infra: 0.40, cx: 0.40 }, burnout: 0, monthlySalary: 12000, hiredMonth: 1 },
      ];
      checkScheduledPoaching(sTie, getData(sTie));
      pickedIds.add(sTie.pendingAlerts[0].targetStaffId);
    }
    assert.ok(!pickedIds.has('gen_1'), '0.68x generalist must never be targeted ahead of two 1.40x specialists');
    assert.ok(pickedIds.has('spec_vet'), 'Senior 1.40x specialist (hiredMonth: 1) must be targeted via tenure tiebreak');
  });
});

describe('kpiHistory tracking & deep cloning', () => {
  test('state.kpiHistory starts at month 0, records completed month 1, and deep-clones without aliasing', () => {
    let s = createGame(DATA, { seed: 7301, startPhase: 'kickoff' });
    s.plannedIncidentMonths = [];
    s.plannedPoachingSlots = [];

    assert.ok(Array.isArray(s.kpiHistory), 'kpiHistory must be an array');
    assert.equal(s.kpiHistory.length, 1, 'kpiHistory must start with length 1 (month 0)');
    assert.deepEqual(s.kpiHistory[0], {
      month: 0,
      productQuality: Math.round(s.kpis.productQuality),
      securityPosture: Math.round(s.kpis.securityPosture),
      systemUptime: Math.round(s.kpis.systemUptime),
      customerTrust: Math.round(s.kpis.customerTrust),
    });

    // Verify cloneState deep-clones kpiHistory without aliasing
    const cloned = cloneState(s);
    assert.deepEqual(cloned.kpiHistory, s.kpiHistory);
    assert.ok(cloned.kpiHistory !== s.kpiHistory, 'kpiHistory array must not be aliased');
    assert.ok(cloned.kpiHistory[0] !== s.kpiHistory[0], 'kpiHistory entry objects must not be aliased');
    cloned.kpiHistory[0].productQuality = 99;
    cloned.kpiHistory.push({
      month: 99,
      productQuality: 10,
      securityPosture: 10,
      systemUptime: 10,
      customerTrust: 10,
    });
    assert.equal(s.kpiHistory.length, 1, 'Mutating cloned kpiHistory must not affect original length');
    assert.notEqual(s.kpiHistory[0].productQuality, 99, 'Mutating cloned kpiHistory entry must not affect original');

    // Advance through 1 full month -> month 1 snapshot appended
    s = dispatch(s, { type: 'START_QUARTER', speed: 1 }).state;
    s = step(s, MONTH_DURATION_SEC + 1).state;
    assert.equal(s.kpiHistory.length, 2, 'kpiHistory must append an entry after completing month 1');
    const m1 = s.kpiHistory[1];
    assert.equal(m1.month, 1);
    for (const key of ['productQuality', 'securityPosture', 'systemUptime', 'customerTrust']) {
      assert.ok(Number.isFinite(m1[key]) && Number.isInteger(m1[key]), `${key} must be a finite integer, got ${m1[key]}`);
      assert.inRange(m1[key], 0, 100, `${key} must be in 0..100, got ${m1[key]}`);
    }
  });
});

describe('team chat: action & movement chat memos', () => {
  test('movement modes, config actions, and same-tick memos emit unique enriched chat entries', () => {
    let s = createGame(DATA, { seed: 7401, startPhase: 'kickoff' });
    s.plannedIncidentMonths = [];
    s.plannedPoachingSlots = [];
    const alice0 = s.staff.find((u) => u.id === 'st_1');
    assert.ok(alice0, 'Expected starter human st_1');

    const expectNewMemo = (prevLen, nextState, label) => {
      assert.ok(
        nextState.memoLog.length > prevLen,
        `${label} must append a memoLog entry (before=${prevLen}, after=${nextState.memoLog.length})`
      );
      const entry = nextState.memoLog[0];
      assert.ok(entry && typeof entry.id === 'string' && entry.id.length > 0, `${label} memo must have non-empty id`);
      assert.ok(typeof entry.sender === 'string' && entry.sender.trim().length > 0, `${label} memo must have non-empty sender`);
      assert.ok(typeof entry.senderKind === 'string' && entry.senderKind.trim().length > 0, `${label} memo must have non-empty senderKind`);
      assert.ok(typeof entry.text === 'string' && entry.text.trim().length > 0, `${label} memo must have non-empty text`);
      return entry;
    };

    // 1. Instant MOVE_STAFF during kickoff (simTick 0)
    let len = s.memoLog.length;
    let res = dispatch(s, { type: 'MOVE_STAFF', staffId: alice0.id, targetRoom: 'dev' });
    assert.ok(!res.events.some((e) => e.type === 'ACTION_REJECTED'), 'Kickoff MOVE_STAFF must succeed');
    s = res.state;
    const moveInstant = expectNewMemo(len, s, 'kickoff MOVE_STAFF');
    assert.equal(moveInstant.sender, alice0.name);
    assert.equal(moveInstant.senderKind, alice0.kind);

    // 2. HIRE_CANDIDATE during kickoff (same simTick 0)
    len = s.memoLog.length;
    const cand = s.hr.candidates[0];
    res = dispatch(s, { type: 'HIRE_CANDIDATE', candidateId: cand.id, targetRoom: 'cx' });
    assert.ok(!res.events.some((e) => e.type === 'ACTION_REJECTED'), 'HIRE_CANDIDATE must succeed');
    s = res.state;
    expectNewMemo(len, s, 'HIRE_CANDIDATE');

    // 3. DEPLOY_AGENT during kickoff (same simTick 0)
    len = s.memoLog.length;
    res = dispatch(s, { type: 'DEPLOY_AGENT', modelId: 'agent_intern_bot', targetRoom: 'dev' });
    assert.ok(!res.events.some((e) => e.type === 'ACTION_REJECTED'), 'DEPLOY_AGENT must succeed');
    s = res.state;
    expectNewMemo(len, s, 'DEPLOY_AGENT');

    // 4. BUY_TECH during kickoff (same simTick 0)
    len = s.memoLog.length;
    res = dispatch(s, { type: 'BUY_TECH', nodeId: 'dev_auto_tests' });
    assert.ok(!res.events.some((e) => e.type === 'ACTION_REJECTED'), 'BUY_TECH must succeed');
    s = res.state;
    expectNewMemo(len, s, 'BUY_TECH');

    // 5. REFRESH_CANDIDATES during kickoff (same simTick 0)
    len = s.memoLog.length;
    res = dispatch(s, { type: 'REFRESH_CANDIDATES' });
    assert.ok(!res.events.some((e) => e.type === 'ACTION_REJECTED'), 'REFRESH_CANDIDATES must succeed');
    s = res.state;
    expectNewMemo(len, s, 'REFRESH_CANDIDATES');

    // Check uniqueness across entries emitted on the exact same simTick (0)
    const sameTickIds = s.memoLog.map((m) => m.id);
    assert.equal(new Set(sameTickIds).size, sameTickIds.length, 'Same-tick memoLog entries must have unique ids');

    // Start quarter, then pause to test queued & cancelled door moves
    s = dispatch(s, { type: 'START_QUARTER', speed: 1 }).state;
    s = dispatch(s, { type: 'SET_SPEED', speed: 0 }).state;

    // 6. Queued MOVE_STAFF while paused
    len = s.memoLog.length;
    res = dispatch(s, { type: 'MOVE_STAFF', staffId: alice0.id, targetRoom: 'infra' });
    assert.ok(!res.events.some((e) => e.type === 'ACTION_REJECTED'), 'Paused MOVE_STAFF must succeed');
    s = res.state;
    const moveQueued = expectNewMemo(len, s, 'paused MOVE_STAFF');
    assert.equal(moveQueued.sender, alice0.name);
    assert.equal(moveQueued.senderKind, alice0.kind);

    // 7. Cancelled MOVE_STAFF back to origin room at door
    len = s.memoLog.length;
    res = dispatch(s, { type: 'MOVE_STAFF', staffId: alice0.id, targetRoom: 'dev' });
    assert.ok(res.events.some((e) => e.type === 'STAFF_MOVE_CANCELLED'), 'Returning to origin at door must cancel move');
    s = res.state;
    const moveCancelled = expectNewMemo(len, s, 'cancelled MOVE_STAFF');
    assert.equal(moveCancelled.sender, alice0.name);
    assert.equal(moveCancelled.senderKind, alice0.kind);

    // 8. Dispatched MOVE_STAFF while running
    s = dispatch(s, { type: 'SET_SPEED', speed: 1 }).state;
    len = s.memoLog.length;
    res = dispatch(s, { type: 'MOVE_STAFF', staffId: alice0.id, targetRoom: 'infra' });
    assert.ok(!res.events.some((e) => e.type === 'ACTION_REJECTED'), 'Running MOVE_STAFF must succeed');
    s = res.state;
    const moveRunning = expectNewMemo(len, s, 'running MOVE_STAFF');
    assert.equal(moveRunning.sender, alice0.name);
    assert.equal(moveRunning.senderKind, alice0.kind);

    // Final uniqueness check across the full memoLog
    const allIds = s.memoLog.map((m) => m.id);
    assert.equal(new Set(allIds).size, allIds.length, 'All memoLog entries must have unique ids');
  });
});

describe('Diegetic CEO tutorial & alert resumeSpeed', () => {
  test('AUDIO_EVENTS includes tutorial chime', () => {
    assert.ok(AUDIO_EVENTS.includes('tutorial'), 'AUDIO_EVENTS must include "tutorial"');
  });

  test('OPEN_ALERT honors resumeSpeed when paused and falls back to 1 when omitted', () => {
    // Case 1: Paused with explicit resumeSpeed: 2 -> resumes at 2x
    let s2 = createGame(DATA, { seed: 8101, startPhase: 'kickoff' });
    s2.plannedIncidentMonths = [{ quarter: 1, month: 1, triggerProgress: 0.1, triggered: false }];
    s2 = dispatch(s2, { type: 'START_QUARTER', speed: 2 }).state;
    s2 = step(s2, 6).state;
    assert.equal(s2.pendingAlerts.length, 1);
    s2 = dispatch(s2, { type: 'SET_SPEED', speed: 0 }).state;
    assert.equal(s2.speed, 0);

    const open2 = dispatch(s2, { type: 'OPEN_ALERT', alertId: s2.pendingAlerts[0].id, resumeSpeed: 2 });
    s2 = open2.state;
    assert.equal(s2.phase, 'incident_call');
    assert.equal(s2.preIncidentSpeed, 2, 'resumeSpeed: 2 must preserve preIncidentSpeed === 2 while paused');
    const opt2 = s2.activeIncident.options.find((o) => !o.isBlue);
    s2 = dispatch(s2, { type: 'CHOOSE_INCIDENT_OPTION', optionId: opt2.id }).state;
    assert.equal(s2.phase, 'running');
    assert.equal(s2.speed, 2, 'Must resume at 2x after CHOOSE_INCIDENT_OPTION');

    // Case 2: Paused without resumeSpeed -> falls back to 1x
    let s1 = createGame(DATA, { seed: 8102, startPhase: 'kickoff' });
    s1.plannedIncidentMonths = [{ quarter: 1, month: 1, triggerProgress: 0.1, triggered: false }];
    s1 = dispatch(s1, { type: 'START_QUARTER', speed: 2 }).state;
    s1 = step(s1, 6).state;
    assert.equal(s1.pendingAlerts.length, 1);
    s1 = dispatch(s1, { type: 'SET_SPEED', speed: 0 }).state;
    assert.equal(s1.speed, 0);

    const open1 = dispatch(s1, { type: 'OPEN_ALERT', alertId: s1.pendingAlerts[0].id });
    s1 = open1.state;
    assert.equal(s1.phase, 'incident_call');
    assert.equal(s1.preIncidentSpeed, 1, 'Without resumeSpeed while paused, preIncidentSpeed must fall back to 1');
    const opt1 = s1.activeIncident.options.find((o) => !o.isBlue);
    s1 = dispatch(s1, { type: 'CHOOSE_INCIDENT_OPTION', optionId: opt1.id }).state;
    assert.equal(s1.phase, 'running');
    assert.equal(s1.speed, 1, 'Must resume at 1x fallback');
  });

  test('Kickoff 4-beat progression, skip, and replay state transitions', () => {
    assert.equal(KICKOFF_TUTORIAL_BEATS.length, 4);
    const tut = createTutorialState({ enabled: true });

    const first = startKickoffTutorial(tut);
    assert.ok(first && first.isTutorial && first.senderKind === 'ceo' && first.tone === 'tutorial');
    assert.equal(first.badge, '1/4');
    assert.equal(tut.kickoffExpanded, true);
    assert.equal(tut.kickoffDone, false);

    let prompt = getKickoffPromptState(tut, 'kickoff');
    assert.ok(prompt && prompt.step === 1 && prompt.total === 4 && prompt.isLast === false);
    assert.equal(getKickoffPromptState(tut, 'running'), null);

    // 3 advances reach beat 4 (isLast: true)
    const adv2 = advanceKickoffTutorial(tut);
    assert.equal(adv2.done, false);
    assert.equal(adv2.message.badge, '2/4');

    const adv3 = advanceKickoffTutorial(tut);
    assert.equal(adv3.done, false);
    assert.equal(adv3.message.badge, '3/4');

    const adv4 = advanceKickoffTutorial(tut);
    assert.equal(adv4.done, false);
    assert.equal(adv4.message.badge, '4/4');

    prompt = getKickoffPromptState(tut, 'kickoff');
    assert.ok(prompt && prompt.step === 4 && prompt.total === 4 && prompt.isLast === true);

    // 4th advance marks kickoffDone: true while keeping kickoffExpanded: true
    const finalAdv = advanceKickoffTutorial(tut);
    assert.equal(finalAdv.done, true);
    assert.equal(finalAdv.message, null);
    assert.equal(tut.kickoffDone, true);
    assert.equal(tut.kickoffExpanded, true);
    assert.equal(getKickoffPromptState(tut, 'kickoff'), null);

    // Skip collapses expanded Team Chat
    skipKickoffTutorial(tut);
    assert.equal(tut.kickoffDone, true);
    assert.equal(tut.kickoffExpanded, false);

    // Replay re-enables and restarts from beat 0
    tut.enabled = false;
    const replayed = replayKickoffTutorial(tut);
    assert.equal(tut.enabled, true);
    assert.equal(tut.kickoffIndex, 0);
    assert.equal(tut.kickoffDone, false);
    assert.equal(tut.kickoffExpanded, true);
    assert.ok(replayed && replayed.badge === '1/4' && replayed.isTutorial);
  });

  test('mid-run coaching deduplicates first incident, first poaching, and quarterly reminders', () => {
    const tut = createTutorialState({ enabled: true });

    // First standard incident
    const inc1 = getAlertCoaching(tut, { kind: 'incident', title: 'Ransomware Drill' });
    assert.ok(inc1 && inc1.shouldPause === true && inc1.reason === 'first_incident');
    assert.equal(inc1.message.isTutorial, true);
    assert.equal(inc1.message.badge, 'ALERT TIP');
    assert.equal(tut.autoPauseReason, 'first_incident');
    assert.equal(getAlertCoaching(tut, { kind: 'incident', title: 'Second Incident' }), null);

    // First poaching alert
    const poach1 = getAlertCoaching(tut, { kind: 'poaching', title: 'Poaching Alert: Alice' });
    assert.ok(poach1 && poach1.shouldPause === true && poach1.reason === 'first_poaching');
    assert.equal(poach1.message.isTutorial, true);
    assert.equal(poach1.message.badge, 'POACHING TIP');
    assert.equal(tut.autoPauseReason, 'first_poaching');
    assert.equal(getAlertCoaching(tut, { kind: 'poaching', title: 'Poaching Alert: Marcus' }), null);

    // Quarterly review coaching: full tip for Q2, dedupe Q2, short reminders for Q3 and Q4
    const q2 = getQuarterlyReviewCoaching(tut, 2);
    assert.ok(q2 && q2.isTutorial && q2.badge === 'UPGRADE TIP');
    assert.ok(q2.text.includes('Q2'));
    assert.equal(getQuarterlyReviewCoaching(tut, 2), null);

    const q3 = getQuarterlyReviewCoaching(tut, 3);
    assert.ok(q3 && q3.isTutorial && q3.badge === 'Q3 TIP');
    assert.ok(q3.text.length < q2.text.length, 'Q3 reminder should be shorter than first review tip');

    const q4 = getQuarterlyReviewCoaching(tut, 4);
    assert.ok(q4 && q4.isTutorial && q4.badge === 'Q4 TIP');
    assert.ok(q4.text.length < q2.text.length, 'Q4 reminder should be shorter than first review tip');
  });

  test('enabled: false gates tutorial & onboarding cues; resetTutorialForRun preserves enabled', () => {
    const tut = createTutorialState({ enabled: false });
    assert.equal(startKickoffTutorial(tut), null);
    assert.equal(tut.kickoffDone, true);
    assert.equal(tut.kickoffExpanded, false);
    assert.equal(getKickoffPromptState(tut, 'kickoff'), null);
    assert.equal(getAlertCoaching(tut, { kind: 'incident', title: 'Test' }), null);
    assert.equal(getAlertCoaching(tut, { kind: 'poaching', title: 'Test' }), null);
    assert.equal(getQuarterlyReviewCoaching(tut, 2), null);

    // Onboarding cue gating when tutorialEnabled: false
    const s = createGame(DATA, { seed: 8103, skipTitle: true });
    s.departments.sec.activeEvent = {
      id: 'evt_cue',
      incidentId: 'inc_cue',
      title: 'Test Alert',
      room: 'sec',
      workRemaining: 20,
      workTotal: 20,
      currentSpeed: 1,
      drainPerMonth: { securityPosture: -6 },
      resolutionMemo: 'Cleared',
    };
    s.onboardingFlags.firstMove = false;
    assert.ok(resolveActiveCue(s, { tutorialEnabled: true }), 'Cue should resolve when tutorialEnabled is true');
    assert.equal(resolveActiveCue(s, { tutorialEnabled: false }), null, 'Cue must be suppressed when tutorialEnabled is false');

    // resetTutorialForRun resets progress while preserving enabled flag
    tut.seenFirstIncident = true;
    tut.seenFirstPoaching = true;
    tut.seenFirstReview = true;
    tut.lastReviewQuarterCoached = 3;
    tut.autoPauseReason = 'first_incident';
    tut.kickoffDone = true;
    resetTutorialForRun(tut);
    assert.equal(tut.enabled, false, 'resetTutorialForRun must preserve enabled: false');
    assert.equal(tut.kickoffIndex, -1);
    assert.equal(tut.kickoffDone, false);
    assert.equal(tut.kickoffExpanded, false);
    assert.equal(tut.seenFirstIncident, false);
    assert.equal(tut.seenFirstPoaching, false);
    assert.equal(tut.seenFirstReview, false);
    assert.equal(tut.lastReviewQuarterCoached, 0);
    assert.equal(tut.autoPauseReason, null);
  });

  test('multi-room incident resolution posts incident-wide resolutionMemo only once (on final room)', () => {
    let s = createGame(DATA, { seed: 8104, skipTitle: true });
    // Starter Alice is in sec, Marcus is in infra; place matching multi-room activeEvents from the same incident
    const sharedMemo = 'Zero-Trust shut the spoof down across both teams.';
    s.departments.sec.activeEvent = {
      id: 'evt_multi_sec',
      incidentId: 'inc_multi_test',
      title: 'Audit Forwarding Rules',
      room: 'sec',
      workRemaining: 2,
      workTotal: 2,
      currentSpeed: 1,
      drainPerMonth: { securityPosture: -4 },
      resolutionMemo: sharedMemo,
    };
    s.departments.infra.activeEvent = {
      id: 'evt_multi_infra',
      incidentId: 'inc_multi_test',
      title: 'Rotate Gateway Tokens',
      room: 'infra',
      workRemaining: 4,
      workTotal: 4,
      currentSpeed: 1,
      drainPerMonth: { systemUptime: -4 },
      resolutionMemo: sharedMemo,
    };

    const res = step(s, 10);
    s = res.state;

    const cleared = res.events.filter((e) => e.type === 'EVENT_CLEARED');
    assert.equal(cleared.length, 2, 'Both affected rooms should clear');

    const sharedMatches = s.memoLog.filter((m) => m.text === sharedMemo);
    assert.equal(sharedMatches.length, 1, 'Incident-wide resolutionMemo must be posted exactly once');

    const firstRoomMemo = s.memoLog.find((m) => m.text.includes('Cleared "Audit Forwarding Rules"'));
    assert.ok(firstRoomMemo, 'Earlier-finishing room must post a distinct room-specific completion line');
  });

  test('poaching and incident alerts never overlap in pendingAlerts or during active staffed room crises', () => {
    let s = createGame(DATA, { seed: 8105, skipTitle: true });
    s.month = 4;
    s.quarter = 2;
    s.monthProgress = 0.05;
    // Schedule an incident and a poaching alert at the exact same moment!
    s.plannedIncidentMonths = [{ quarter: 2, month: 4, triggerProgress: 0.2, triggered: false }];
    s.plannedPoachingSlots = [{ quarter: 2, month: 4, triggerProgress: 0.2, triggered: false }];

    // Advance past 0.2 -> ONLY the incident alert fires; poaching stays deferred
    s = step(s, 10).state;
    assert.equal(s.pendingAlerts.length, 1, 'Only 1 alert may appear in pendingAlerts at a time');
    assert.notEqual(s.pendingAlerts[0].kind, 'poaching', 'Incident fires first while poaching defers');
    assert.equal(s.plannedPoachingSlots[0].triggered, false, 'Poaching slot must remain untriggered while incident is pending');

    // Open & resolve the incident alert -> spawns a staffed activeEvent; place an explicit staffed crisis in sec (Alice is in sec)
    const alertId = s.pendingAlerts[0].id;
    s = dispatch(s, { type: 'OPEN_ALERT', alertId }).state;
    const opt = s.activeIncident.options.find((o) => !o.locked);
    s = dispatch(s, { type: 'CHOOSE_INCIDENT_OPTION', optionId: opt.id }).state;

    // Ensure a staffed room crisis is active in sec (Alice is stationed in sec)
    s.departments.sec.activeEvent = {
      id: 'evt_overlap_guard',
      incidentId: 'inc_overlap_guard',
      title: 'Contain Breach',
      room: 'sec',
      workRemaining: 3,
      workTotal: 3,
      currentSpeed: 1,
      drainPerMonth: { securityPosture: -4 },
      resolutionMemo: 'Breach contained.',
    };
    // Clear any other room events so only sec is active
    s.departments.dev.activeEvent = null;
    s.departments.infra.activeEvent = null;
    s.departments.cx.activeEvent = null;

    // Step 1s while Alice is actively clearing sec -> poaching must still wait!
    s = step(s, 1).state;
    assert.equal(s.pendingAlerts.length, 0, 'Poaching must wait while a staffed room crisis is actively being cleared');
    assert.equal(s.plannedPoachingSlots[0].triggered, false);

    // Step enough for Alice to finish clearing sec -> poaching fires cleanly right after!
    s = step(s, 8).state;
    assert.equal(s.departments.sec.activeEvent, null, 'Room crisis should be cleared');
    assert.equal(s.pendingAlerts.length, 1, 'Deferred poaching alert should fire once crisis clears');
    assert.equal(s.pendingAlerts[0].kind, 'poaching');

    // Conversely, while poaching is pending, a newly due incident alert must wait until poaching is answered!
    s.plannedIncidentMonths = [{ quarter: 2, month: 4, triggerProgress: 0.25, triggered: false }];
    s = step(s, 1).state;
    assert.equal(s.pendingAlerts.length, 1, 'Incident must not overlap while poaching alert is pending');
    assert.equal(s.pendingAlerts[0].kind, 'poaching');
    assert.equal(s.plannedIncidentMonths[0].triggered, false);

    // Answer poaching -> deferred incident immediately fires on next tick!
    const poachId = s.pendingAlerts[0].id;
    s = dispatch(s, { type: 'OPEN_ALERT', alertId: poachId }).state;
    s = dispatch(s, { type: 'CHOOSE_INCIDENT_OPTION', optionId: 'opt_poach_raise' }).state;
    s = step(s, 0.5).state;
    assert.equal(s.pendingAlerts.length, 1, 'Deferred incident should fire once poaching is resolved');
    assert.notEqual(s.pendingAlerts[0].kind, 'poaching');
  });
});

describe('P2 engine hardening (SIM-1..8) & leaderboard hardening (SEC-3/4/5)', () => {
  test('SIM-1: ignored Month-12 alerts never fire with < ALERT_TIMEOUT_SEC left (held-back slots are skipped)', () => {
    for (const seed of [11, 222, 3333, 44444, 555555, 6666666]) {
      let s = createGame(DATA, { seed, startPhase: 'kickoff' });
      s = dispatch(s, { type: 'START_QUARTER', speed: 1 }).state;
      s.month = 12;
      s.quarter = 4;
      s.monthProgress = 0.2;
      s.treasury.cash = 5_000_000;
      s.plannedIncidentMonths = [
        { quarter: 4, month: 12, triggerProgress: 0.3, triggered: false },
        { quarter: 4, month: 12, triggerProgress: 0.34, triggered: false },
        { quarter: 4, month: 12, triggerProgress: 0.38, triggered: false },
      ];
      s.plannedPoachingSlots = [{ quarter: 4, month: 12, triggerProgress: 0.44, triggered: false }];

      let alertsSeen = 0;
      let guard = 0;
      while (s.phase === 'running' && s.month === 12 && guard < 1000) {
        guard += 1;
        const r = step(s, TICK_DT);
        s = r.state;
        for (const ev of r.events) {
          if (ev.type !== 'ALERT_ADDED' || s.month !== 12) continue;
          alertsSeen += 1;
          const remainingSec = (1 - s.monthProgress) * MONTH_DURATION_SEC;
          assert.ok(
            remainingSec >= ALERT_TIMEOUT_SEC - 1e-6,
            `Seed ${seed}: M12 alert fired with only ${remainingSec.toFixed(2)}s left`
          );
        }
      }
      assert.ok(alertsSeen >= 1, `Seed ${seed}: at least the first on-time M12 alert must fire`);
      assert.ok(
        s.plannedIncidentMonths.every((sl) => sl.triggered),
        'Held-back M12 incident slots must be marked triggered (skipped), not left dangling'
      );
    }
  });

  test('SIM-2: settings.autoResumeIncidents=false returns to paused running; default keeps preIncidentSpeed', () => {
    const run = (autoResume) => {
      let s = createGame(DATA, { seed: 902, startPhase: 'kickoff' });
      s.plannedIncidentMonths = [{ quarter: 1, month: 1, triggerProgress: 0.1, triggered: false }];
      s.plannedPoachingSlots = [];
      if (autoResume !== undefined) s.settings.autoResumeIncidents = autoResume;
      s = dispatch(s, { type: 'START_QUARTER', speed: 2 }).state;
      s = step(s, 6).state;
      s = dispatch(s, { type: 'OPEN_ALERT', alertId: s.pendingAlerts[0].id }).state;
      const opt = s.activeIncident.options.find((o) => !o.isBlue && !o.locked);
      return dispatch(s, { type: 'CHOOSE_INCIDENT_OPTION', optionId: opt.id }).state;
    };
    const dflt = run(undefined);
    assert.equal(dflt.settings.autoResumeIncidents, true, 'autoResumeIncidents must default to true');
    assert.equal(dflt.phase, 'running');
    assert.equal(dflt.speed, 2);
    const off = run(false);
    assert.equal(off.phase, 'running');
    assert.equal(off.speed, 0, 'autoResumeIncidents=false must leave the run paused');
    const on = run(true);
    assert.equal(on.speed, 2);
  });

  test('SIM-3: every incident option affectedTraits matches its immediateKpiRanges + drain trait keys', () => {
    const incs = DATA.incidents.incidents;
    assert.equal(incs.length, 50);
    for (const inc of incs) {
      for (const opt of [...inc.options, ...(inc.blueOption ? [inc.blueOption] : [])]) {
        const expected = new Set(Object.keys(opt.immediateKpiRanges || {}));
        for (const imp of opt.roomImpacts || []) {
          for (const k of Object.keys(imp.drainPerMonth || {})) expected.add(k);
        }
        const actual = new Set(opt.affectedTraits || []);
        assert.deepEqual([...actual].sort(), [...expected].sort(), `${inc.id}/${opt.id} affectedTraits mismatch`);
      }
    }
  });

  test('SIM-4: Blue Option unlocks live when an upgrade finishes mid-countdown; misses recorded at resolution', () => {
    const incDef = DATA.incidents.incidents.find((inc) => inc.id === 'inc_phish_onboarding');
    const upgradeId = incDef.blueOption.requiredUpgradeId;
    const setup = () => {
      let s = createGame(DATA, { seed: 7404, startPhase: 'kickoff' });
      s.plannedIncidentMonths = [];
      s.plannedPoachingSlots = [];
      s = dispatch(s, { type: 'START_QUARTER', speed: 1 }).state;
      queueAlert(s, getData(s), incDef);
      return s;
    };

    // Queueing alone must not record a miss
    let s = setup();
    assert.equal(s.missedBlueOptions.length, 0, 'No miss may be recorded at queue time');
    assert.equal(s.pendingAlerts[0].blueOptionUnlocked, false);
    assert.equal(s.pendingAlerts[0].options.find((o) => o.isBlue).locked, true);

    // Upgrade completes during the countdown -> Blue Option unlocks, no false miss
    s.departments[Object.keys(s.departments).find((d) => d === 'sec')].capexOwned.push(upgradeId);
    s = step(s, 1).state;
    assert.equal(s.pendingAlerts[0].blueOptionUnlocked, true);
    assert.equal(s.pendingAlerts[0].options.find((o) => o.isBlue).locked, false);
    s = dispatch(s, { type: 'OPEN_ALERT', alertId: s.pendingAlerts[0].id }).state;
    const res = dispatch(s, { type: 'CHOOSE_INCIDENT_OPTION', optionId: incDef.blueOption.id });
    assert.ok(res.events.some((e) => e.type === 'BLUE_OPTION_USED'), 'Blue Option must be selectable after mid-countdown unlock');
    assert.equal(res.state.missedBlueOptions.length, 0);

    // Locked Blue + upgrade lands only while the dialog is open: choose-time recompute still unlocks
    let s2 = setup();
    s2 = dispatch(s2, { type: 'OPEN_ALERT', alertId: s2.pendingAlerts[0].id }).state;
    s2.departments.sec.capexOwned.push(upgradeId);
    const res2 = dispatch(s2, { type: 'CHOOSE_INCIDENT_OPTION', optionId: incDef.blueOption.id });
    assert.ok(res2.events.some((e) => e.type === 'BLUE_OPTION_USED'));

    // Answering with a standard option while still locked records the miss at resolution time
    let s3 = setup();
    s3 = dispatch(s3, { type: 'OPEN_ALERT', alertId: s3.pendingAlerts[0].id }).state;
    const stdOpt = s3.activeIncident.options.find((o) => !o.isBlue);
    s3 = dispatch(s3, { type: 'CHOOSE_INCIDENT_OPTION', optionId: stdOpt.id }).state;
    assert.equal(s3.missedBlueOptions.length, 1);
    assert.equal(s3.missedBlueOptions[0].incidentId, incDef.id);
    assert.equal(s3.missedBlueOptions[0].requiredUpgradeId, upgradeId);

    // Expiry also records the miss
    let s4 = setup();
    s4 = step(s4, ALERT_TIMEOUT_SEC + 1).state;
    assert.equal(s4.pendingAlerts.length, 0);
    assert.equal(s4.missedBlueOptions.length, 1);
  });

  test('SIM-5: HR refreshes during kickoff never change which incident fires or its rolled values', () => {
    const run = (refreshes) => {
      let s = createGame(DATA, { seed: 8405, startPhase: 'kickoff' });
      for (let i = 0; i < refreshes; i += 1) {
        s = dispatch(s, { type: 'REFRESH_CANDIDATES' }).state;
      }
      s = dispatch(s, { type: 'START_QUARTER', speed: 1 }).state;
      let guard = 0;
      while (s.pendingAlerts.length === 0 && s.phase === 'running' && guard < 3000) {
        guard += 1;
        s = step(s, 1).state;
      }
      assert.equal(s.pendingAlerts.length, 1, 'a scheduled alert must fire');
      const alert = s.pendingAlerts[0];
      s = dispatch(s, { type: 'OPEN_ALERT', alertId: alert.id }).state;
      const opt =
        s.activeIncident.options.find(
          (o) => !o.isBlue && !o.retentionAction && Object.keys(o.immediateKpiRanges || {}).length > 0
        ) || s.activeIncident.options.find((o) => !o.isBlue);
      const res = dispatch(s, { type: 'CHOOSE_INCIDENT_OPTION', optionId: opt.id });
      const ex = res.events.find((e) => e.type === 'EVENT_EXECUTED');
      return {
        incidentId: alert.incidentId,
        optionIds: alert.options.map((o) => o.id),
        optionId: opt.id,
        rolledKpis: ex.rolledKpis,
      };
    };
    const base = run(0);
    const refreshed = run(3);
    assert.deepEqual(refreshed, base);
  });

  test('SIM-6: build and crisis progress keep raw floats (no per-tick 2-decimal quantization)', () => {
    let s = createGame(DATA, { seed: 9406, startPhase: 'kickoff' });
    s.plannedIncidentMonths = [];
    s.plannedPoachingSlots = [];
    s = dispatch(s, { type: 'BUY_TECH', nodeId: 'sec_sso_mfa' }).state;
    s = dispatch(s, { type: 'START_QUARTER', speed: 1 }).state;
    const dep = s.departments.sec.deployments[0];
    assert.ok(dep, 'sec deployment must exist');
    s.departments.infra.activeEvent = {
      id: 'evt_raw_float',
      incidentId: 'inc_raw_float',
      title: 'Raw Float Crisis',
      room: 'infra',
      workRemaining: 10,
      workTotal: 10,
      currentSpeed: 1,
      drainPerMonth: {},
      resolutionMemo: 'done',
    };
    s = step(s, TICK_DT).state;
    const dep2 = s.departments.sec.deployments[0];
    assert.ok(dep2.currentSpeed > 0);
    assert.closeTo(dep2.progressSec, dep.progressSec + TICK_DT * dep2.currentSpeed, 1e-9);
    const ev = s.departments.infra.activeEvent;
    assert.ok(ev.currentSpeed > 0);
    assert.closeTo(ev.workRemaining, 10 - TICK_DT * ev.currentSpeed, 1e-9);
  });

  test('SIM-7: AI agent names use a monotonic per-model counter (no duplicate after decommission)', () => {
    let s = createGame(DATA, { seed: 7407, startPhase: 'kickoff' });
    s = dispatch(s, { type: 'DEPLOY_AGENT', modelId: 'agent_intern_bot', targetRoom: 'cx' }).state;
    s = dispatch(s, { type: 'DEPLOY_AGENT', modelId: 'agent_intern_bot', targetRoom: 'cx' }).state;
    const bots = s.staff.filter((u) => u.kind === 'agent');
    assert.equal(bots.length, 2);
    assert.ok(bots[0].name.endsWith('#1') && bots[1].name.endsWith('#2'));
    s = dispatch(s, { type: 'DECOMMISSION_AGENT', agentId: bots[0].id }).state;
    s = dispatch(s, { type: 'DEPLOY_AGENT', modelId: 'agent_intern_bot', targetRoom: 'cx' }).state;
    const names = s.staff.filter((u) => u.kind === 'agent').map((u) => u.name);
    assert.equal(new Set(names).size, names.length, 'agent names must be unique');
    assert.ok(names.some((n) => n.endsWith('#3')), 'redeploy after decommission must be #3');
    assert.equal(s.agentNameCounters.agent_intern_bot, 3);
    assert.equal(cloneState(s).agentNameCounters.agent_intern_bot, 3);
  });

  test('SIM-8: Month-12 bot dump wind-down fees count against operating profit', () => {
    let s = createGame(DATA, { seed: 8408, startPhase: 'kickoff' });
    s.plannedIncidentMonths = [];
    s.plannedPoachingSlots = [];
    s = dispatch(s, { type: 'DEPLOY_AGENT', modelId: 'agent_intern_bot', targetRoom: 'cx' }).state;
    s = dispatch(s, { type: 'START_QUARTER', speed: 1 }).state;
    s.month = 12;
    s.quarter = 4;
    s.monthProgress = 0.5;
    s.treasury.cash = 5_000_000;
    const bot = s.staff.find((u) => u.kind === 'agent');
    assert.equal(s.treasury.monthBotWindDownFees, 0);
    s = dispatch(s, { type: 'DECOMMISSION_AGENT', agentId: bot.id }).state;
    const fee = s.treasury.monthBotWindDownFees;
    assert.ok(fee > 0, 'wind-down fee must be tracked');
    assert.equal(cloneState(s).treasury.monthBotWindDownFees, fee);
    s = step(s, 40).state;
    const m12 = s.boardHistory.find((h) => h.month === 12);
    assert.ok(m12, 'Month 12 must be recorded');
    assert.closeTo(m12.operatingProfit, m12.actualProfit, 1, 'fee must be deducted from operating profit too');
    assert.equal(s.treasury.monthBotWindDownFees, 0, 'fee tracker must reset after month completes');
  });

  const makeStore = (overrides = {}) => {
    const mem = new Map();
    const storage = {
      getItem: (k) => (mem.has(k) ? mem.get(k) : null),
      setItem: (k, v) => mem.set(k, v),
      removeItem: (k) => mem.delete(k),
      ...overrides,
    };
    return new LocalLeaderboardStore({ storage });
  };

  test('SEC-3: victory outranks defeat regardless of valuation', async () => {
    const store = makeStore();
    await store.submitRun({ seed: 1, outcome: 'defeat', defeatReason: 'insolvency', finalValuation: 622000, monthsSurvived: 8 });
    const r = await store.submitRun({ seed: 2, outcome: 'victory', finalValuation: 297000, monthsSurvived: 12 });
    assert.equal(r.rank, 1);
    const top = await store.listTop(5);
    assert.equal(top[0].outcome, 'victory');
    assert.equal(top[1].outcome, 'defeat');
  });

  test('SEC-4: duplicate submission IDs get unique ids and rank by object identity', async () => {
    const store = makeStore();
    const a = await store.submitRun({ id: 'dup', seed: 1, finalValuation: 500000, monthsSurvived: 12, completedAt: '2026-01-01T00:00:00Z' });
    const b = await store.submitRun({ id: 'dup', seed: 1, finalValuation: 900000, monthsSurvived: 12, completedAt: '2026-01-02T00:00:00Z' });
    assert.notEqual(a.entry.id, b.entry.id);
    assert.equal(b.rank, 1);
    const c = await store.submitRun({ id: 'dup', seed: 1, finalValuation: 100000, monthsSurvived: 12 });
    assert.equal(c.rank, 3);
    const ids = (await store.listTop(10)).map((e) => e.id);
    assert.equal(new Set(ids).size, ids.length);
  });

  test('SEC-5: fuzzed payloads are clamped, whitelisted and capped under 2048 bytes', async () => {
    const store = makeStore();
    const big = 'x'.repeat(200000);
    const quotes = '"'.repeat(200000);
    const r = await store.submitRun({
      id: quotes,
      seed: 1e308,
      finalValuation: 1e308,
      endingCash: -1e308,
      annualizedMonth12Profit: 1e308,
      healthMultiplier: 1e308,
      monthsSurvived: 1e308,
      playerLabel: big,
      completedAt: big,
      defeatReason: quotes,
      archetype: { id: quotes, title: quotes, tagline: quotes },
      kpis: { productQuality: 1e308, securityPosture: -50, systemUptime: 55.4, customerTrust: 'abc', evil: big },
      spendBreakdown: { payroll: 1e308, hrFees: 1234, evil: big },
      missedBlueOption: { incidentTitle: quotes, requiredUpgradeName: quotes, upgradeName: quotes, blueOptionLabel: quotes, evil: big },
    });
    assert.ok(JSON.stringify(r.entry).length < 2048, `entry JSON too large: ${JSON.stringify(r.entry).length}`);
    assert.equal(r.entry.finalValuation, 50_000_000);
    assert.ok(r.entry.completedAt.length <= 32);
    const stored = (await store.listTop(1))[0];
    assert.ok(JSON.stringify(stored).length < 2048);
    assert.equal(JSON.stringify(stored).includes('evil'), false);

    const clean = await store.submitRun({
      seed: 5,
      finalValuation: -1e308,
      kpis: { productQuality: 1e308, securityPosture: -50, systemUptime: 55.4, customerTrust: 'abc', evil: big },
      spendBreakdown: { payroll: 1e308, hrFees: 1234, evil: big },
      missedBlueOption: { incidentTitle: big, requiredUpgradeName: 'Zero Trust', evil: big },
    });
    assert.equal(clean.entry.finalValuation, -50_000_000);
    assert.equal(clean.entry.kpis.productQuality, 100);
    assert.equal(clean.entry.kpis.securityPosture, 0);
    assert.equal(clean.entry.kpis.evil, undefined);
    assert.equal(clean.entry.spendBreakdown.payroll, 50_000_000);
    assert.equal(clean.entry.spendBreakdown.evil, undefined);
    assert.equal(clean.entry.missedBlueOption.incidentTitle.length, 64);
    assert.equal(clean.entry.missedBlueOption.requiredUpgradeName, 'Zero Trust');
    assert.equal(clean.entry.missedBlueOption.evil, undefined);
  });

  test('SEC-5: seedSource custom is preserved and never counts as personal best (defeats neither)', async () => {
    const store = makeStore();
    const custom = await store.submitRun({ seed: 1, seedSource: 'custom', finalValuation: 9_000_000, monthsSurvived: 12 });
    assert.equal(custom.entry.seedSource, 'custom');
    assert.equal(custom.isPersonalBest, false);
    const random = await store.submitRun({ seed: 2, seedSource: 'bogus', finalValuation: 1_000_000, monthsSurvived: 12 });
    assert.equal(random.entry.seedSource, 'random');
    assert.equal(random.isPersonalBest, true, 'a random victory is a PB even if a custom run scored higher');
    const worse = await store.submitRun({ seed: 3, finalValuation: 500_000, monthsSurvived: 12 });
    assert.equal(worse.isPersonalBest, false);
    const defeat = await store.submitRun({ seed: 4, outcome: 'defeat', finalValuation: 99_000_000, monthsSurvived: 5 });
    assert.equal(defeat.isPersonalBest, false);
  });

  test('SEC-5: storage write failure falls back to memory so new runs do not vanish', async () => {
    const store = makeStore({
      setItem: () => {
        throw new Error('QuotaExceededError');
      },
    });
    await store.submitRun({ seed: 1, finalValuation: 1_000_000, monthsSurvived: 12 });
    assert.equal(store._storageWriteFailed, true);
    await store.submitRun({ seed: 2, finalValuation: 2_000_000, monthsSurvived: 12 });
    const top = await store.listTop(5);
    assert.equal(top.length, 2, 'both runs must survive a failed localStorage write');
    assert.equal(top[0].finalValuation, 2_000_000);
  });
});

describe('Phase A3: dt-chunking invariance, AudioEngine Web Audio synth, CIO archetypes & OpEx retirement', () => {
  test('dt-chunking invariance: step(1.0) vs 10x0.1 vs 60fps frames produce identical simulation state', () => {
    const setup = () => {
      let s = createGame(DATA, { seed: 777001, startPhase: 'kickoff' });
      s = dispatch(s, { type: 'BUY_TECH', nodeId: 'sec_sso_mfa' }).state;
      s = dispatch(s, { type: 'DEPLOY_AGENT', modelId: 'agent_copilot_pro', targetRoom: 'cx' }).state;
      s = dispatch(s, { type: 'START_QUARTER', speed: 1 }).state;
      s = dispatch(s, { type: 'MOVE_STAFF', staffId: 'st_2', targetRoom: 'dev' }).state;
      return s;
    };

    let sCoarse = setup();
    let sTick = setup();
    let sFrames = setup();

    for (let sec = 0; sec < 12; sec += 1) {
      sCoarse = step(sCoarse, 1.0).state;
      for (let t = 0; t < 10; t += 1) {
        sTick = step(sTick, 0.1).state;
      }
      for (let f = 0; f < 60; f += 1) {
        sFrames = step(sFrames, 1 / 60).state;
      }
    }

    for (const [label, other] of [
      ['10x0.1s', sTick],
      ['60fps (16.67ms)', sFrames],
    ]) {
      assert.equal(other.simTick, sCoarse.simTick, `${label}: simTick must match coarse 1.0s steps`);
      assert.closeTo(other.elapsedSec, sCoarse.elapsedSec, 1e-6, `${label}: elapsedSec must match`);
      assert.closeTo(other.monthProgress, sCoarse.monthProgress, 1e-6, `${label}: monthProgress must match`);
      assert.closeTo(other.treasury.cash, sCoarse.treasury.cash, 1e-4, `${label}: cash must match`);
      for (const k of ['productQuality', 'securityPosture', 'systemUptime', 'customerTrust']) {
        assert.closeTo(other.kpis[k], sCoarse.kpis[k], 1e-6, `${label}: KPI ${k} must match`);
      }
      assert.closeTo(
        other.departments.sec.deployments[0].progressSec,
        sCoarse.departments.sec.deployments[0].progressSec,
        1e-6,
        `${label}: upgrade build progress must match`
      );
      assert.equal(
        other.staff.find((u) => u.id === 'st_2').room,
        sCoarse.staff.find((u) => u.id === 'st_2').room,
        `${label}: transited staff room must match`
      );
    }
  });

  test('AudioEngine synthesizes every AUDIO_EVENTS chime via fake AudioContext, honors mute & custom packs', () => {
    const prevAudioCtx = globalThis.AudioContext;
    const prevWebkitCtx = globalThis.webkitAudioContext;
    const createdOscillators = [];
    const createdGains = [];
    let resumeCalls = 0;

    class FakeAudioContext {
      constructor() {
        this.state = 'suspended';
        this.currentTime = 1.25;
        this.destination = { kind: 'destination' };
      }
      resume() {
        resumeCalls += 1;
        this.state = 'running';
        return Promise.resolve();
      }
      createOscillator() {
        const osc = {
          type: 'sine',
          freqCalls: [],
          connectedTo: null,
          startedAt: null,
          stoppedAt: null,
          frequency: {
            setValueAtTime(freq, at) {
              osc.freqCalls.push({ freq, at });
            },
          },
          connect(node) {
            this.connectedTo = node;
          },
          start(at) {
            this.startedAt = at;
          },
          stop(at) {
            this.stoppedAt = at;
          },
        };
        createdOscillators.push(osc);
        return osc;
      }
      createGain() {
        const gainNode = {
          ramps: [],
          connectedTo: null,
          gain: {
            setValueAtTime(v, at) {
              gainNode.ramps.push({ kind: 'set', v, at });
            },
            exponentialRampToValueAtTime(v, at) {
              gainNode.ramps.push({ kind: 'exp', v, at });
            },
          },
          connect(node) {
            this.connectedTo = node;
          },
        };
        createdGains.push(gainNode);
        return gainNode;
      }
    }

    try {
      globalThis.AudioContext = FakeAudioContext;
      delete globalThis.webkitAudioContext;

      const engine = new AudioEngine({ storage: null, muted: false });
      engine.unlock();
      assert.equal(resumeCalls, 1, 'unlock() must resume suspended AudioContext');

      for (const evt of AUDIO_EVENTS) {
        const beforeCount = createdOscillators.length;
        const ok = engine.playChime(evt);
        assert.equal(ok, true, `playChime('${evt}') must return true`);
        assert.ok(createdOscillators.length > beforeCount, `playChime('${evt}') must create oscillator(s)`);
      }

      const lastOsc = createdOscillators[createdOscillators.length - 1];
      const lastGain = createdGains[createdGains.length - 1];
      assert.ok(lastOsc.startedAt >= 1.25 && lastOsc.stoppedAt > lastOsc.startedAt);
      assert.equal(lastOsc.connectedTo, lastGain);
      assert.equal(lastGain.connectedTo.kind, 'destination');
      assert.ok(lastGain.ramps.length >= 3);

      // Unknown event returns false without creating oscillators
      const countBeforeUnknown = createdOscillators.length;
      assert.equal(engine.playChime('nonexistent_chime'), false);
      assert.equal(createdOscillators.length, countBeforeUnknown);

      // Muted engine suppresses synthesis
      engine.setMuted(true);
      assert.equal(engine.playChime('victory'), false);
      assert.equal(createdOscillators.length, countBeforeUnknown);

      // Custom pack handler overrides recipe cleanly when unmuted
      engine.setMuted(false);
      let customHit = null;
      engine.registerPack({
        tutorial(ctx, now, eventType) {
          customHit = { now, eventType, hasDest: Boolean(ctx.destination) };
        },
      });
      assert.equal(engine.playChime('tutorial'), true);
      assert.deepEqual(customHit, { now: 1.25, eventType: 'tutorial', hasDest: true });
    } finally {
      if (prevAudioCtx === undefined) delete globalThis.AudioContext;
      else globalThis.AudioContext = prevAudioCtx;
      if (prevWebkitCtx === undefined) delete globalThis.webkitAudioContext;
      else globalThis.webkitAudioContext = prevWebkitCtx;
    }
  });

  test('CIO archetype spread covers all 6 victory + 2 defeat archetypes and TOGGLE_OPEX is retired', () => {
    const base = createGame(DATA, { seed: 8801, startPhase: 'running' });
    const rejected = dispatch(base, { type: 'TOGGLE_OPEX', departmentId: 'dev' });
    assert.ok(rejected.events.some((e) => e.type === 'ACTION_REJECTED' && e.code === 'UNKNOWN_ACTION'));
    assert.equal(base.treasury.monthlyElasticOpex, undefined, 'monthlyElasticOpex must be retired');
    assert.equal(base.treasury.cumulativeSpend.elasticOpex, undefined, 'cumulativeSpend.elasticOpex must be retired');

    const makeWin = (patch) => {
      const s = cloneState(base);
      s.phase = 'victory';
      s.kpis = { productQuality: 72, securityPosture: 72, systemUptime: 76, customerTrust: 76 };
      s.departments.dev.capexOwned = ['dev_auto_tests', 'dev_prompt_templates'];
      s.departments.sec.capexOwned = ['sec_sso_mfa'];
      s.departments.infra.capexOwned = ['infra_autoscale'];
      s.departments.cx.capexOwned = ['cx_help_docs'];
      s.missedQuartersTotal = 0;
      s.incidentHistory = [];
      patch(s);
      return classifyCioArchetype(s, { healthMultiplier: s._testHealth ?? 1.25 }).id;
    };

    assert.equal(
      makeWin((s) => {
        s.kpis.securityPosture = 44;
        s.kpis.productQuality = 68;
      }),
      'move_fast_breached'
    );
    assert.equal(
      makeWin((s) => {
        s.staff.push(
          { id: 'a1', kind: 'agent' },
          { id: 'a2', kind: 'agent' },
          { id: 'a3', kind: 'agent' }
        );
        s.treasury.cumulativeSpend.payroll = 200000;
        s.treasury.cumulativeSpend.agentCompute = 90000;
      }),
      'agent_gambler'
    );
    assert.equal(
      makeWin((s) => {
        s.departments.dev.capexOwned = [];
        s.departments.sec.capexOwned = [];
        s.departments.infra.capexOwned = [];
        s.departments.cx.capexOwned = [];
      }),
      'duct_tape_survivor'
    );
    assert.equal(
      makeWin((s) => {
        s._testHealth = 1.28;
        s.incidentHistory = [
          { usedBlueOption: true, autoExpired: false },
          { usedBlueOption: true, autoExpired: false },
        ];
      }),
      'wartime_legend'
    );
    assert.equal(
      makeWin((s) => {
        s._testHealth = 1.2;
        s.kpis.securityPosture = 84;
        s.departments.sec.capexOwned = ['sec_sso_mfa', 'sec_edr_alerts', 'capex_sec_zero_trust'];
      }),
      'over_engineered_bunker'
    );
    assert.equal(
      makeWin((s) => {
        s._testHealth = 1.18;
      }),
      'balanced_architect'
    );

    const defIns = cloneState(base);
    defIns.phase = 'defeat';
    defIns.defeatReason = 'insolvency';
    assert.equal(classifyCioArchetype(defIns, { healthMultiplier: 0.7 }).id, 'runway_burner');

    const defTrust = cloneState(base);
    defTrust.phase = 'defeat';
    defTrust.defeatReason = 'trust_collapse';
    assert.equal(classifyCioArchetype(defTrust, { healthMultiplier: 0.7 }).id, 'viral_meltdown');
  });

  test('HybridLeaderboardStore syncs with remote conference API, sanitizes handles, and falls back locally when offline', async () => {
    assert.equal(sanitizePlayerLabel('  ParkCity_CIO!  '), 'ParkCity_CIO');
    assert.equal(sanitizePlayerLabel('exec@corp.com'), 'exec');
    assert.equal(sanitizePlayerLabel(''), 'CIO');

    const mem = new Map();
    const fakeStorage = {
      getItem: (k) => (mem.has(k) ? mem.get(k) : null),
      setItem: (k, v) => mem.set(k, String(v)),
      removeItem: (k) => mem.delete(k),
    };

    const remoteBoard = [];
    const onlineFetch = async (url, opts = {}) => {
      if (opts.method === 'POST') {
        const body = JSON.parse(opts.body);
        remoteBoard.push({ ...body, id: `srv_${remoteBoard.length + 1}` });
        remoteBoard.sort((a, b) => b.finalValuation - a.finalValuation);
        return {
          ok: true,
          status: 201,
          json: async () => ({
            entry: remoteBoard[0],
            entries: remoteBoard,
            rank: 1,
            totalRuns: remoteBoard.length,
            isPersonalBest: true,
            savedToShared: true,
            mode: 'conference',
          }),
        };
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({ entries: remoteBoard, totalRuns: remoteBoard.length, mode: 'conference' }),
      };
    };

    const store = new HybridLeaderboardStore({ storage: fakeStorage, fetchImpl: onlineFetch });
    assert.equal(store.setPlayerLabel('SkiCISO'), 'SkiCISO');
    assert.equal(store.getRawHandle(), 'SkiCISO');

    const initList = await store.listTop(10);
    assert.equal(store.getMode(), 'conference');
    assert.equal(initList.length, 0);

    const sub = await store.submitRun({
      seed: 20260401,
      seedSource: 'random',
      outcome: 'victory',
      monthsSurvived: 12,
      finalValuation: 2_350_000,
      archetype: { id: 'wartime_legend', title: 'Wartime Legend' },
    });
    assert.equal(sub.savedToShared, true);
    assert.equal(sub.rank, 1);
    assert.equal(sub.entries[0].playerLabel, 'SkiCISO');

    // Custom seed stays local-only even when conference server is live
    const customSub = await store.submitRun({
      seed: 9999,
      seedSource: 'custom',
      outcome: 'victory',
      monthsSurvived: 12,
      finalValuation: 9_000_000,
    });
    assert.equal(customSub.savedToShared, false);
    assert.equal(remoteBoard.length, 1);

    // Offline/static fallback (404 from static http.server) degrades seamlessly to local
    const offlineStore = new HybridLeaderboardStore({
      storage: fakeStorage,
      fetchImpl: async () => ({ ok: false, status: 404, json: async () => ({}) }),
    });
    const localList = await offlineStore.listTop(10);
    assert.equal(offlineStore.getMode(), 'local');
    assert.equal(localList.length, 2, 'offline fallback reads locally saved runs');
  });
});
