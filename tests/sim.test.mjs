/**
 * Deterministic Unit & Integration Tests for Machine Speed (7-Room Fauxel Pivot)
 * Zero-dependency ES module — executed via tests/runner.html (headless Vivaldi CDP).
 */

import { assert, describe, test } from './assert.mjs';
import {
  MONTH_DURATION_SEC,
  OVERDRAFT_LIMIT,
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
      s = dispatch(s, { type: 'START_GAME' }).state;
      const cand = s.hr.candidates[0];
      s = dispatch(s, { type: 'HIRE_CANDIDATE', candidateId: cand.id, targetRoom: 'dev' }).state;
      s = dispatch(s, { type: 'DEPLOY_AGENT', modelId: 'agent_intern_bot', targetRoom: 'cx' }).state;
      s = step(s, 35).state;
      s = dispatch(s, { type: 'TOGGLE_OPEX', departmentId: 'infra', active: true }).state;
      s = step(s, 45).state;
      return JSON.stringify(s);
    };
    assert.equal(run(), run());
  });
});

describe('HR office candidates & human skill growth', () => {
  test('HR starts with 3 unique random candidates, hires walk out of HR, refresh works', () => {
    let s = createGame(DATA, { seed: 303, skipTitle: true });
    assert.equal(s.hr.candidates.length, 3);
    // Verify portrait/name pool pairing across initial candidates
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

describe('AI Lab agents, cyber risk & quarterly random drift', () => {
  test('Deploying AI agent rolls out of ai_lab, raises Cyber Risk, never unlocks Tech slots', () => {
    let s = createGame(DATA, { seed: 404, skipTitle: true });
    const cash0 = s.treasury.cash;
    const prev = getPreview(s, {
      type: 'DEPLOY_AGENT',
      modelId: 'agent_copilot_pro',
      targetRoom: 'dev',
    });
    assert.equal(prev.valid, true);
    assert.equal(prev.cashDelta, -55000);
    assert.equal(prev.aiRiskPerMonth, 3.5);

    const depRes = dispatch(s, {
      type: 'DEPLOY_AGENT',
      modelId: 'agent_copilot_pro',
      targetRoom: 'dev',
    });
    s = depRes.state;
    assert.equal(s.treasury.cash, cash0 - 55000);
    const bot = s.staff.find((u) => u.kind === 'agent');
    assert.ok(bot);
    assert.equal(bot.originRoom, 'ai_lab');
    assert.equal(bot.targetRoom, 'dev');

    // Arrive in dev (0 humans in dev!)
    s = step(s, 3.0).state;
    assert.equal(s.staff.find((u) => u.id === bot.id).room, 'dev');
    assert.equal(s.departments.dev.maxConcurrentDeploys, 0, 'AI agent must NEVER unlock deploy slot');

    const selPrev = getPreview(s, { type: 'SELECT_STAFF', staffId: bot.id });
    assert.equal(selPrev.rooms.dev.unlocksDeploySlot, false);

    // Buy T1 tech in dev with only an AI Agent stationed → must PAUSE (needs_human)
    const buyRes = dispatch(s, { type: 'BUY_TECH', nodeId: 'dev_auto_tests' });
    s = buyRes.state;
    assert.equal(s.departments.dev.deployments[0].status, 'paused');
    assert.equal(s.departments.dev.deployments[0].pausedReason, 'needs_human');
    assert.ok(buyRes.events.some((e) => e.type === 'TECH_PAUSED'));

    // Cyber risk rises noticeably faster with agent active vs without
    let sNoAgent = createGame(DATA, { seed: 404, skipTitle: true });
    s = step(s, 30).state;
    sNoAgent = step(sNoAgent, 30).state;
    assert.ok(
      s.kpis.aiExposure > sNoAgent.kpis.aiExposure,
      'AI Agent must raise Cyber Risk continuously'
    );

    // Decommissioning sheds compute & removes agent
    const decRes = dispatch(s, { type: 'DECOMMISSION_AGENT', agentId: bot.id });
    s = decRes.state;
    assert.equal(s.staff.filter((u) => u.kind === 'agent').length, 0);
    assert.equal(s.treasury.monthlyAgentCompute, 0);
    assert.ok(decRes.events.some((e) => e.type === 'AGENT_DECOMMISSIONED'));
  });

  test('AI Agent skill drifts randomly once per quarter at Q2 boundary', () => {
    let s = createGame(DATA, { seed: 505, skipTitle: true });
    s = dispatch(s, { type: 'DEPLOY_AGENT', modelId: 'agent_turbo_swarm', targetRoom: 'cx' }).state;
    const bot = s.staff.find((u) => u.kind === 'agent');
    const initialSkill = bot.skill;

    // Teleport cleanly to end of Month 3 with scheduled incidents done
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
    assert.equal(s.month, 4);
    assert.ok(r.events.some((e) => e.type === 'AGENT_DRIFTED'));
    assert.equal(s.quarterlyDriftLog.length, 1);
    const updatedBot = s.staff.find((u) => u.id === bot.id);
    assert.notEqual(updatedBot.skill, initialSkill);
    assert.inRange(updatedBot.skill, 0.5, 2.0);
  });
});

describe('branching Tech Trees & human-gated concurrent deployment', () => {
  test('Tech prerequisites enforced; pulling last human pauses deployment mid-flight', () => {
    let s = createGame(DATA, { seed: 606, skipTitle: true });
    // Tier-2 node requires sec_sso_mfa first
    const prereqFail = dispatch(s, { type: 'BUY_TECH', nodeId: 'capex_sec_phish_keys' });
    assert.equal(prereqFail.events[0].type, 'ACTION_REJECTED');
    assert.equal(prereqFail.events[0].code, 'MISSING_PREREQ');

    // Buy Tier-1 node in Security (Alice is stationed there → 1 human slot)
    const buy1 = dispatch(s, { type: 'BUY_TECH', nodeId: 'sec_sso_mfa' });
    s = buy1.state;
    assert.equal(s.departments.sec.deployments[0].status, 'deploying');

    // Queue a second Tier-1 node in Security (only 1 human → queued behind first!)
    s = dispatch(s, { type: 'BUY_TECH', nodeId: 'sec_edr_alerts' }).state;
    assert.equal(s.departments.sec.deployments[1].status, 'queued');
    assert.equal(s.departments.sec.deployments[1].pausedReason, 'waiting_slot');

    // Advance 5s so first node makes progress
    s = step(s, 5.0).state;
    const progressBefore = s.departments.sec.deployments[0].progressSec;
    assert.ok(progressBefore > 4.0);

    // Move Alice out of Security → deployment pauses immediately!
    const moveRes = dispatch(s, { type: 'MOVE_STAFF', staffId: 'st_1', targetRoom: 'infra' });
    s = moveRes.state;
    assert.equal(s.departments.sec.maxConcurrentDeploys, 0);
    assert.equal(s.departments.sec.deployments[0].status, 'paused');
    assert.equal(s.departments.sec.deployments[0].pausedReason, 'needs_human');
    assert.ok(moveRes.events.some((e) => e.type === 'TECH_PAUSED'));

    // While paused, progress does NOT advance
    s = step(s, 5.0).state;
    assert.equal(s.departments.sec.deployments[0].progressSec, progressBefore);

    // Return Alice to Security → resumes and completes sec_sso_mfa
    s = dispatch(s, { type: 'MOVE_STAFF', staffId: 'st_1', targetRoom: 'sec' }).state;
    s = step(s, 14.0).state;
    assert.ok(s.departments.sec.capexOwned.includes('sec_sso_mfa'));
    // Queued second node automatically starts deploying
    assert.equal(s.departments.sec.deployments[0].nodeId, 'sec_edr_alerts');
    assert.equal(s.departments.sec.deployments[0].status, 'deploying');
  });

  test('Completing T1+T2 Security tech unlocks Month-2 Blue Option', () => {
    let s = createGame(DATA, { seed: 20260401, skipTitle: true });
    s = dispatch(s, { type: 'BUY_TECH', nodeId: 'sec_sso_mfa' }).state;
    s = step(s, 13.0).state;
    assert.ok(s.departments.sec.capexOwned.includes('sec_sso_mfa'));

    s = dispatch(s, { type: 'BUY_TECH', nodeId: 'capex_sec_phish_keys' }).state;
    s = step(s, 20.0).state;
    assert.ok(s.departments.sec.capexOwned.includes('capex_sec_phish_keys'));

    let guard = 0;
    while (s.phase === 'running' && guard < 200) {
      s = step(s, 1.0).state;
      guard += 1;
    }
    assert.equal(s.phase, 'incident_call');
    assert.equal(s.activeIncident.id, 'inc_phish_onboarding');
    assert.equal(s.activeIncident.blueOptionUnlocked, true);
    assert.equal(s.missedBlueOptions.length, 0);

    const optRes = dispatch(s, { type: 'CHOOSE_INCIDENT_OPTION', optionId: 'opt_blue_fido_drill' });
    assert.ok(optRes.events.some((e) => e.type === 'BLUE_OPTION_USED'));
  });
});

describe('economics, OpEx, staff & defeat invariants', () => {
  test('Insufficient cash rejects CapEx/Tech cleanly', () => {
    let s = createGame(DATA, { seed: 8 });
    s.treasury.cash = 10000;
    const res = dispatch(s, { type: 'BUY_TECH', nodeId: 'dev_auto_tests' });
    assert.equal(res.state.treasury.cash, 10000);
    assert.equal(res.events[0].code, 'INSUFFICIENT_CASH');
  });

  test('Elastic OpEx toggles ON/OFF and flags idleWarning after >10s calm', () => {
    let s = createGame(DATA, { seed: 9, skipTitle: true });
    s = dispatch(s, { type: 'TOGGLE_OPEX', departmentId: 'infra', active: true }).state;
    assert.equal(s.departments.infra.elasticOpexActive, true);
    const stepRes = step(s, 11.2);
    s = stepRes.state;
    assert.equal(s.departments.infra.idleWarning, true);
    assert.ok(stepRes.events.some((e) => e.type === 'OPEX_IDLE_WARNING'));
    s = dispatch(s, { type: 'TOGGLE_OPEX', departmentId: 'infra', active: false }).state;
    assert.equal(s.departments.infra.idleWarning, false);
  });

  test('Burnout tapers human output only above 50%; agents never burn out', () => {
    assert.equal(getBurnoutFactor(50, 'human'), 1.0);
    assert.ok(getBurnoutFactor(80, 'human') < 1.0);
    assert.equal(getBurnoutFactor(100, 'agent'), 1.0);
  });

  test('Insolvency, Trust=0, and 2 missed quarters trigger defeat', () => {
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
    balanced.kpis = { aiExposure: 18, securityPosture: 82, systemUptime: 96, customerTrust: 92 };

    const stripMined = structuredClone(base);
    stripMined.treasury.cash = 1080000;
    stripMined.kpis = { aiExposure: 88, securityPosture: 18, systemUptime: 35, customerTrust: 32 };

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
