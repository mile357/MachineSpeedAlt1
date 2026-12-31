/**
 * Core Simulation Tests: RNG, Determinism, HR/Staffing, Room Traits, Upgrades, Station Cap & Chat Memos
 */

import { assert, describe, test } from './assert.mjs';
import { loadTestData } from './loadData.mjs';
import {
  MONTH_DURATION_SEC,
  OVERDRAFT_LIMIT,
  ROOM_CAPACITY,
  TICK_DT,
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
  TRAIT_SCALE_PER_MONTH,
  cloneState,
  pushTimelineEvent,
} from '../public/src/engine/state.js';
import {
  checkScheduledPoaching,
  queueAlert,
} from '../public/src/engine/incidents.js';
import { createRng } from '../public/src/engine/rng.js';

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

  test('mid-hallway reverse-redirect computes true return distance and third-room redirect resets transitProgress (no teleport)', () => {
    let s = createGame(DATA, { seed: 4105, startPhase: 'kickoff' });
    s.plannedIncidentMonths = [];
    s.plannedPoachingSlots = [];
    s = dispatch(s, { type: 'START_QUARTER', speed: 1 }).state;

    // 1. Walk Alice sec -> dev for 0.2s (10% of 2.0s transit)
    s = dispatch(s, { type: 'MOVE_STAFF', staffId: 'st_1', targetRoom: 'dev' }).state;
    s = step(s, 0.2).state;
    let alice = s.staff.find((u) => u.id === 'st_1');
    assert.closeTo(alice.transitProgress, 0.1, 0.01);

    // 2. Reverse back to sec -> transitProgress becomes 0.9 (10% remaining to sec), departedFromDoor clears
    s = dispatch(s, { type: 'MOVE_STAFF', staffId: 'st_1', targetRoom: 'sec' }).state;
    alice = s.staff.find((u) => u.id === 'st_1');
    assert.equal(alice.originRoom, 'dev');
    assert.equal(alice.targetRoom, 'sec');
    assert.closeTo(alice.transitProgress, 0.9, 0.01);
    assert.equal(alice.departedFromDoor, false);

    // 3. Immediately redirect mid-hallway to a third room (cx) -> must reset transitProgress to 0 (no 0.2s teleport!)
    s = dispatch(s, { type: 'MOVE_STAFF', staffId: 'st_1', targetRoom: 'cx' }).state;
    alice = s.staff.find((u) => u.id === 'st_1');
    assert.equal(alice.targetRoom, 'cx');
    assert.equal(alice.transitProgress, 0, 'Redirecting mid-hallway to a 3rd room must reset transitProgress to 0');

    s = step(s, 0.5).state;
    alice = s.staff.find((u) => u.id === 'st_1');
    assert.equal(alice.targetRoom, 'cx', 'Must NOT teleport into cx after 0.5s');
    assert.inRange(alice.transitProgress, 0.2, 0.35);

    s = step(s, 2.0).state;
    alice = s.staff.find((u) => u.id === 'st_1');
    assert.equal(alice.room, 'cx', 'Must arrive in cx after full transit duration');
    assert.equal(alice.targetRoom, null);

    // 4. Reverse back to origin after 10% travel arrives back in ~10% of duration (0.3s), not 90%
    s = dispatch(s, { type: 'MOVE_STAFF', staffId: 'st_1', targetRoom: 'dev' }).state;
    s = step(s, 0.2).state;
    s = dispatch(s, { type: 'MOVE_STAFF', staffId: 'st_1', targetRoom: 'cx' }).state;
    s = step(s, 0.3).state;
    alice = s.staff.find((u) => u.id === 'st_1');
    assert.equal(alice.room, 'cx', 'Reversing at 10% must return to origin within ~10% transit time');
    assert.equal(alice.targetRoom, null);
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

describe('core simulation hardening (SIM-6, SIM-7 & dt-chunking invariance)', () => {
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

  test('A9: DECOMMISSION_AGENT while paused pushing cash below OVERDRAFT_LIMIT immediately triggers insolvency defeat', () => {
    let s = createGame(DATA, { seed: 7409, startPhase: 'kickoff' });
    s.plannedIncidentMonths = [];
    s.plannedPoachingSlots = [];
    s = dispatch(s, { type: 'DEPLOY_AGENT', modelId: 'agent_turbo_swarm', targetRoom: 'cx' }).state;
    s = dispatch(s, { type: 'START_QUARTER', speed: 1 }).state;
    s = dispatch(s, { type: 'SET_SPEED', speed: 0 }).state;
    assert.equal(s.phase, 'running');
    assert.equal(s.speed, 0);

    const bot = s.staff.find((u) => u.kind === 'agent');
    assert.ok(bot && bot.monthlyCompute > 0, 'Expected deployed AI bot with positive wind-down fee');
    // Put cash within overdraft so deducting the 1-month wind-down fee pushes cash < OVERDRAFT_LIMIT (-$50k)
    s.treasury.cash = OVERDRAFT_LIMIT + Math.floor(bot.monthlyCompute / 2);

    const res = dispatch(s, { type: 'DECOMMISSION_AGENT', agentId: bot.id });
    assert.ok(res.state.treasury.cash < OVERDRAFT_LIMIT, 'Wind-down fee must push cash below OVERDRAFT_LIMIT');
    assert.equal(res.state.phase, 'defeat', 'Must transition immediately to defeat while paused');
    assert.equal(res.state.defeatReason, 'insolvency');
    assert.equal(res.state.speed, 0);
    assert.ok(res.state.summary && res.state.summary.outcome === 'defeat', 'Defeat summary must be populated');
    assert.ok(
      res.events.some((e) => e.type === 'AGENT_DECOMMISSIONED' && e.agentId === bot.id),
      'Must emit AGENT_DECOMMISSIONED'
    );
    assert.ok(
      res.events.some((e) => e.type === 'DEFEAT' && e.reason === 'insolvency'),
      'Must immediately emit DEFEAT (insolvency)'
    );
  });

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
});

describe('timelineEvents tracking', () => {
  test('timelineEvents starts empty, deep-clones without aliasing, and resets on RESTART', () => {
    let s = createGame(DATA, { seed: 8801 });
    assert.deepEqual(s.timelineEvents, []);

    const evt = pushTimelineEvent(s, {
      kind: 'incident',
      month: 2,
      monthProgress: 0.5,
      label: 'Test Event',
      tone: 'amber',
      icon: '◆',
    });
    assert.equal(evt.month, 2);
    assert.equal(evt.monthProgress, 0.5);
    assert.equal(evt.x, 1.5);
    assert.equal(s.timelineEvents.length, 1);

    const cloned = cloneState(s);
    assert.ok(cloned.timelineEvents !== s.timelineEvents, 'timelineEvents array must not be aliased');
    assert.ok(cloned.timelineEvents[0] !== s.timelineEvents[0], 'timelineEvents entries must not be aliased');
    cloned.timelineEvents[0].label = 'Mutated';
    cloned.timelineEvents.push({ id: 'extra', kind: 'upgrade', month: 3, monthProgress: 0, x: 2, label: 'X', tone: 'emerald', icon: '🔧' });
    assert.equal(s.timelineEvents.length, 1);
    assert.equal(s.timelineEvents[0].label, 'Test Event');

    const restarted = dispatch(s, { type: 'RESTART', seed: 8802 }).state;
    assert.deepEqual(restarted.timelineEvents, []);
  });

  test('completing an upgrade pushes an emerald upgrade timeline event at continuous x', () => {
    let s = createGame(DATA, { seed: 8802, startPhase: 'kickoff' });
    s.plannedIncidentMonths = [];
    s.plannedPoachingSlots = [];
    s = dispatch(s, { type: 'BUY_TECH', nodeId: 'sec_sso_mfa' }).state;
    s = dispatch(s, { type: 'START_QUARTER', speed: 1 }).state;

    // Fast-forward just short of completion by placing deployment near totalSec
    const dep = s.departments.sec.deployments[0];
    dep.progressSec = dep.totalSec - 0.05;
    s.month = 2;
    s.quarter = 1;
    s.monthProgress = 0.4;
    const rngBefore = s.rngState;

    const res = step(s, 1.0);
    s = res.state;
    assert.equal(s.rngState, rngBefore, 'pushTimelineEvent must not mutate state.rngState');
    assert.ok(res.events.some((e) => e.type === 'TECH_COMPLETED' && e.nodeId === 'sec_sso_mfa'));

    const upEvts = s.timelineEvents.filter((e) => e.kind === 'upgrade');
    assert.equal(upEvts.length, 1);
    const entry = upEvts[0];
    assert.equal(entry.icon, '🔧');
    assert.equal(entry.tone, 'emerald');
    assert.equal(entry.label, dep.shortName);
    assert.inRange(entry.x, 0, 12);
    assert.closeTo(entry.x, (entry.month - 1) + entry.monthProgress, 0.002);
    assert.equal(entry.month, 2);
    assert.inRange(entry.monthProgress, 0.4, 0.45);
  });

  test('standard incidents (normal, blue option, auto-expired) and poaching record timelineX and timelineEvents', () => {
    const incDef = DATA.incidents.incidents.find((inc) => inc.blueOption?.requiredUpgradeId);
    assert.ok(incDef, 'Expected an incident with a blueOption');
    const reqUpgradeId = incDef.blueOption.requiredUpgradeId;

    // 1. Standard (normal) incident option
    let sNormal = createGame(DATA, { seed: 8803, startPhase: 'kickoff' });
    sNormal.plannedIncidentMonths = [];
    sNormal.plannedPoachingSlots = [];
    sNormal = dispatch(sNormal, { type: 'START_QUARTER', speed: 1 }).state;
    sNormal.month = 3;
    sNormal.quarter = 1;
    sNormal.monthProgress = 0.25;
    queueAlert(sNormal, sNormal._data, incDef);
    const normalAlertId = sNormal.pendingAlerts[0].id;
    sNormal = dispatch(sNormal, { type: 'OPEN_ALERT', alertId: normalAlertId }).state;
    const normalOpt = sNormal.activeIncident.options.find((o) => !o.isBlue);
    const rngNormal = sNormal.rngState;
    sNormal = dispatch(sNormal, { type: 'CHOOSE_INCIDENT_OPTION', optionId: normalOpt.id }).state;
    assert.equal(sNormal.rngState, rngNormal, 'standard incident timeline event must not mutate rngState');
    assert.equal(sNormal.incidentHistory.length, 1);
    assert.equal(sNormal.incidentHistory[0].monthProgress, 0.25);
    assert.equal(sNormal.incidentHistory[0].timelineX, 2.25);
    assert.equal(sNormal.timelineEvents.length, 1);
    assert.deepEqual(
      {
        kind: sNormal.timelineEvents[0].kind,
        tone: sNormal.timelineEvents[0].tone,
        icon: sNormal.timelineEvents[0].icon,
        label: sNormal.timelineEvents[0].label,
        month: sNormal.timelineEvents[0].month,
        monthProgress: sNormal.timelineEvents[0].monthProgress,
        x: sNormal.timelineEvents[0].x,
      },
      {
        kind: 'incident',
        tone: 'amber',
        icon: '◆',
        label: incDef.title,
        month: 3,
        monthProgress: 0.25,
        x: 2.25,
      }
    );

    // 2. Blue Option incident resolution
    let sBlue = createGame(DATA, { seed: 8804, startPhase: 'kickoff' });
    sBlue.plannedIncidentMonths = [];
    sBlue.plannedPoachingSlots = [];
    const reqUp = sBlue._data.capexById.get(reqUpgradeId);
    sBlue.departments[reqUp.department].capexOwned.push(reqUpgradeId);
    sBlue = dispatch(sBlue, { type: 'START_QUARTER', speed: 1 }).state;
    sBlue.month = 4;
    sBlue.quarter = 2;
    sBlue.monthProgress = 0.6;
    queueAlert(sBlue, sBlue._data, incDef);
    sBlue = dispatch(sBlue, { type: 'OPEN_ALERT', alertId: sBlue.pendingAlerts[0].id }).state;
    const blueOpt = sBlue.activeIncident.options.find((o) => o.isBlue && !o.locked);
    assert.ok(blueOpt, 'Expected unlocked blue option');
    sBlue = dispatch(sBlue, { type: 'CHOOSE_INCIDENT_OPTION', optionId: blueOpt.id }).state;
    assert.equal(sBlue.incidentHistory.length, 1);
    assert.equal(sBlue.incidentHistory[0].monthProgress, 0.6);
    assert.equal(sBlue.incidentHistory[0].timelineX, 3.6);
    assert.equal(sBlue.timelineEvents.length, 1);
    assert.deepEqual(
      {
        kind: sBlue.timelineEvents[0].kind,
        tone: sBlue.timelineEvents[0].tone,
        icon: sBlue.timelineEvents[0].icon,
        label: sBlue.timelineEvents[0].label,
        x: sBlue.timelineEvents[0].x,
      },
      {
        kind: 'blue_option',
        tone: 'cobalt',
        icon: '✦',
        label: incDef.title,
        x: 3.6,
      }
    );

    // 3. Auto-expired standard incident
    let sExp = createGame(DATA, { seed: 8805, startPhase: 'kickoff' });
    sExp.plannedIncidentMonths = [];
    sExp.plannedPoachingSlots = [];
    sExp = dispatch(sExp, { type: 'START_QUARTER', speed: 1 }).state;
    sExp.month = 5;
    sExp.quarter = 2;
    sExp.monthProgress = 0.2;
    queueAlert(sExp, sExp._data, incDef);
    sExp.pendingAlerts[0].remainingSec = 0.05;
    sExp = step(sExp, 0.5).state;
    assert.equal(sExp.incidentHistory.length, 1);
    assert.equal(sExp.incidentHistory[0].autoExpired, true);
    assert.inRange(sExp.incidentHistory[0].timelineX, 4.2, 4.25);
    assert.equal(sExp.timelineEvents.length, 1);
    assert.equal(sExp.timelineEvents[0].kind, 'incident');
    assert.equal(sExp.timelineEvents[0].tone, 'crimson');
    assert.equal(sExp.timelineEvents[0].icon, '◆');
    assert.equal(sExp.timelineEvents[0].label, incDef.title);
    assert.closeTo(sExp.timelineEvents[0].x, sExp.incidentHistory[0].timelineX, 1e-6);

    // 4. Poaching alert (retained vs departed vs auto-expired)
    const makePoachState = (seed) => {
      let s = createGame(DATA, { seed, startPhase: 'kickoff' });
      s.plannedIncidentMonths = [];
      s.plannedPoachingSlots = [{ quarter: 2, month: 6, triggerProgress: 0.3, triggered: false }];
      s = dispatch(s, { type: 'START_QUARTER', speed: 1 }).state;
      s.month = 6;
      s.quarter = 2;
      s.monthProgress = 0.35;
      checkScheduledPoaching(s, s._data);
      assert.equal(s.pendingAlerts.length, 1);
      assert.equal(s.pendingAlerts[0].kind, 'poaching');
      return s;
    };

    let sRetain = makePoachState(8806);
    const poachTitle = sRetain.pendingAlerts[0].title;
    sRetain = dispatch(sRetain, { type: 'OPEN_ALERT', alertId: sRetain.pendingAlerts[0].id }).state;
    sRetain = dispatch(sRetain, { type: 'CHOOSE_INCIDENT_OPTION', optionId: 'opt_poach_bonus' }).state;
    assert.equal(sRetain.incidentHistory[0].monthProgress, 0.35);
    assert.equal(sRetain.incidentHistory[0].timelineX, 5.35);
    assert.equal(sRetain.timelineEvents.length, 1);
    assert.equal(sRetain.timelineEvents[0].kind, 'incident');
    assert.equal(sRetain.timelineEvents[0].tone, 'amber');
    assert.equal(sRetain.timelineEvents[0].icon, '◆');
    assert.equal(sRetain.timelineEvents[0].label, poachTitle);
    assert.equal(sRetain.timelineEvents[0].x, 5.35);

    let sWalk = makePoachState(8807);
    sWalk = dispatch(sWalk, { type: 'OPEN_ALERT', alertId: sWalk.pendingAlerts[0].id }).state;
    sWalk = dispatch(sWalk, { type: 'CHOOSE_INCIDENT_OPTION', optionId: 'opt_poach_walk' }).state;
    assert.equal(sWalk.incidentHistory[0].monthProgress, 0.35);
    assert.equal(sWalk.incidentHistory[0].timelineX, 5.35);
    assert.equal(sWalk.timelineEvents[0].kind, 'incident');
    assert.equal(sWalk.timelineEvents[0].tone, 'crimson');
    assert.equal(sWalk.timelineEvents[0].icon, '◆');

    let sPoachExp = makePoachState(8808);
    sPoachExp.pendingAlerts[0].remainingSec = 0.05;
    sPoachExp = step(sPoachExp, 0.5).state;
    assert.equal(sPoachExp.incidentHistory[0].autoExpired, true);
    assert.inRange(sPoachExp.incidentHistory[0].timelineX, 5.35, 5.4);
    assert.equal(sPoachExp.timelineEvents[0].kind, 'incident');
    assert.equal(sPoachExp.timelineEvents[0].tone, 'crimson');
    assert.equal(sPoachExp.timelineEvents[0].icon, '◆');
    assert.closeTo(sPoachExp.timelineEvents[0].x, sPoachExp.incidentHistory[0].timelineX, 1e-6);
  });
});
