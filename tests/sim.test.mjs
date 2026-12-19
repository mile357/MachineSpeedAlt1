/**
 * Deterministic Unit & Integration Tests for Machine Speed (Gameplay Refinements Iteration 4)
 * Zero-dependency ES module — executed via tests/runner.html.
 */

import { assert, describe, test } from './assert.mjs';
import {
  ALERT_TIMEOUT_SEC,
  MONTH_DURATION_SEC,
  OVERDRAFT_LIMIT,
  ROOM_CAPACITY,
  UPGRADE_QUARTER_WORK,
  createGame,
  dispatch,
  getPreview,
  getRunSummary,
  step,
} from '../public/src/engine/sim.js';
import {
  HUMAN_SKILL_GROWTH_PER_MONTH,
  ROOM_CAPACITY as STATE_ROOM_CAPACITY,
  SKILL_MIN,
  STARTING_CASH,
  TRAIT_SCALE_PER_MONTH,
  planIncidentSchedule,
} from '../public/src/engine/state.js';
import { createRng } from '../public/src/engine/rng.js';
import { computeHealthMultiplier } from '../public/src/engine/economics.js';
import { getBurnoutFactor } from '../public/src/engine/staff.js';
import { LocalLeaderboardStore } from '../public/src/services/leaderboard.js';
import { AUDIO_EVENTS, AudioEngine } from '../public/src/services/audio.js';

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
      modelId: 'agent_copilot_pro', // baseSkill 0.28, aiRiskPerMonth 1.8
      targetRoom: 'dev',
    });
    s = depRes.state;
    const bot = s.staff.find((u) => u.kind === 'agent');
    assert.ok(bot);
    assert.equal(bot.room, 'dev', 'During kickoff, agent places immediately');
    assert.equal(s.roomMultipliers.dev, 0.28, 'AI Agent must NOT be clamped to 0.5 (SKILL_MIN=0.15)');
    assert.equal(s.roomHumanMultipliers.dev, 0, 'AI Agent must NEVER contribute to Human upgrade build speed');
    assert.ok(s.kpiRates.productQuality < 0, '0.28x AI Agent alone holds Product below 1.0x break-even');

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

  test('Insolvency, Customers=0, and 2 missed quarters trigger defeat', () => {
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
    s3.plannedIncidentMonths.forEach((p) => { p.triggered = true; });
    s3.quarterlyResults = [{ quarter: 1, targetProfit: 68000, actualProfit: 10000, missed: true }];
    s3.boardHistory = [
      { month: 4, quarter: 2, targetProfit: 54000, actualProfit: -10000, missedTarget: true },
      { month: 5, quarter: 2, targetProfit: 76000, actualProfit: -10000, missedTarget: true },
    ];
    s3.treasury.monthActualProfit = -10000;
    assert.equal(step(s3, 2.0).state.defeatReason, 'missed_quarters');
  });

  test('Q4 strip-mining exploit yields strictly lower Final Valuation', () => {
    const base = createGame(DATA, { seed: 123, skipTitle: true });
    base.phase = 'victory';
    base.month = 12;
    base.boardHistory.push({ month: 12, quarter: 4, targetProfit: 132000, actualProfit: 150000, missedTarget: false });

    const balanced = structuredClone(base);
    balanced.treasury.cash = 900000;
    balanced.kpis = { productQuality: 88, securityPosture: 82, systemUptime: 96, customerTrust: 92 };

    const stripMined = structuredClone(base);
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
    assert.equal(AUDIO_EVENTS.length, 10);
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

    // Verify off-role human (<0.5x) and FetchBot Lite (0.20x) are NOT clamped to 0.5
    const alice = a1.staff.find((u) => u.id === 'st_1');
    assert.inRange(alice.skills.cx, 0.35, 0.50);
    const sBot = dispatch(a1, { type: 'DEPLOY_AGENT', modelId: 'agent_intern_bot', targetRoom: 'cx' }).state;
    assert.equal(sBot.roomMultipliers.cx, 0.20, 'FetchBot Lite must report exact 0.20x');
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

  test('escalating event schedule emits Q1: 1-2, Q2: 2-3, Q3: 3-4, Q4: 3-5 (total 9-14)', () => {
    for (let seed = 100; seed < 120; seed += 1) {
      const slots = planIncidentSchedule(seed * 997).schedule;
      const byQ = { 1: 0, 2: 0, 3: 0, 4: 0 };
      for (const sl of slots) byQ[sl.quarter] += 1;
      assert.inRange(byQ[1], 1, 2, `seed ${seed} Q1=${byQ[1]}`);
      assert.inRange(byQ[2], 2, 3, `seed ${seed} Q2=${byQ[2]}`);
      assert.inRange(byQ[3], 3, 4, `seed ${seed} Q3=${byQ[3]}`);
      assert.inRange(byQ[4], 3, 5, `seed ${seed} Q4=${byQ[4]}`);
      assert.inRange(slots.length, 9, 14, `seed ${seed} total=${slots.length}`);
    }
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
