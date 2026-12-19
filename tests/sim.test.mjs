/**
 * Deterministic Unit & Integration Tests for Machine Speed (Gameplay Refinements Iteration 1)
 * Zero-dependency ES module — executed via tests/runner.html.
 */

import { assert, describe, test } from './assert.mjs';
import {
  MONTH_DURATION_SEC,
  OVERDRAFT_LIMIT,
  UPGRADE_QUARTER_WORK,
  createGame,
  dispatch,
  getPreview,
  getRunSummary,
  step,
} from '../public/src/engine/sim.js';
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
      modelId: 'agent_copilot_pro', // baseSkill 1.05, aiRiskPerMonth 3.5
      targetRoom: 'dev',
    });
    s = depRes.state;
    const bot = s.staff.find((u) => u.kind === 'agent');
    assert.ok(bot);
    assert.equal(bot.room, 'dev', 'During kickoff, agent places immediately');
    assert.equal(s.roomMultipliers.dev, 1.05, 'AI Agent must contribute to room trait multiplier');
    assert.equal(s.roomHumanMultipliers.dev, 0, 'AI Agent must NEVER contribute to Human upgrade build speed');
    assert.ok(s.kpiRates.productQuality > 0, '1.05x AI Agent should lift Product rate > 0');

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
    assert.inRange(updatedBot.skill, 0.5, 2.0);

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

    // Step 112s -> 2.0x room (sec) finishes (~111s), while 1.0x room (infra) is around ~50%!
    s = step(s, 112).state;
    assert.ok(s.departments.sec.capexOwned.includes('sec_sso_mfa'), '2.0x human room should finish in ~111s');
    assert.ok(!s.departments.infra.capexOwned.includes('infra_autoscale'), '1.0x room should still be ~50% done');
    assert.inRange(s.departments.infra.deployments[0].progressSec / UPGRADE_QUARTER_WORK, 0.48, 0.56);

    // Step remaining 115s (total 227s < 234s quarter!) -> 1.0x room finishes right before next quarter!
    s = step(s, 115).state;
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

    assert.ok(sHigh.treasury.grossMonthlyRevenue > sLow.treasury.grossMonthlyRevenue * 2,
      `Expected high traits revenue (${sHigh.treasury.grossMonthlyRevenue}) > 2x low traits (${sLow.treasury.grossMonthlyRevenue})`);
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
