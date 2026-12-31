/**
 * Incident Director, Alerts, Active Event Bars, Poaching, Variance & Auto-Expire Tests
 */

import { assert, describe, test } from './assert.mjs';
import { loadTestData } from './loadData.mjs';
import {
  ALERT_TIMEOUT_SEC,
  AUTO_EXPIRE_COST_MULT,
  AUTO_EXPIRE_EXTRA_KPI_HIT,
  AUTO_EXPIRE_WORK_MULT,
  MAX_INCIDENTS_PER_RUN,
  MAX_POACHING_PER_RUN,
  MIN_INCIDENTS_PER_RUN,
  MIN_POACHING_PER_RUN,
  MONTH_DURATION_SEC,
  POACHING_MISSED_TRAIT_HIT,
  QUARTER_INCIDENT_RANGES,
  STARTING_KPI_MAX,
  STARTING_KPI_MIN,
  STARTING_KPI_SUM_MAX,
  STARTING_KPI_SUM_MIN,
  TICK_DT,
  createGame,
  dispatch,
  step,
} from '../public/src/engine/sim.js';
import {
  HUMAN_SKILL_GROWTH_PER_MONTH,
  ROOM_CHAT_LABEL,
  SKILL_MIN,
  STARTING_CASH,
  TRAIT_SCALE_PER_MONTH,
  getData,
  planIncidentSchedule,
  planPoachingSchedule,
  rollStartingKpis,
} from '../public/src/engine/state.js';
import {
  buildAutoExpiredOption,
  buildPendingAlert,
  checkScheduledPoaching,
  queueAlert,
} from '../public/src/engine/incidents.js';
import {
  DEPT_FULL,
  DEPT_LABEL,
  DEPT_NAMES,
  DEPT_SHORT,
  VITAL_DEFS,
  shortKpiName,
} from '../public/src/ui/shared.js';
import { describeIncidentOptionChips } from '../public/src/ui/modals/modalShared.js';

const DATA = await loadTestData();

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

    // Move 1 human (1.0x) + 1 AI agent (1.0x full effectiveness in Security) into sec -> combined speed ~2.0x
    s = dispatch(s, { type: 'MOVE_STAFF', staffId: 'h_dev', targetRoom: 'sec' }).state;
    s = dispatch(s, { type: 'MOVE_STAFF', staffId: 'a_cx', targetRoom: 'sec' }).state;
    // Allow transit (2s) then observe progress over 5s
    s = step(s, 3).state;
    const remAfterArrive = s.departments.sec.activeEvent.workRemaining;
    assert.ok(
      s.departments.sec.activeEvent.currentSpeed >= 1.98 && s.departments.sec.activeEvent.currentSpeed <= 2.1,
      `Expected ~2.0x combined speed (1.0x human + 1.0x bot in sec), got ${s.departments.sec.activeEvent.currentSpeed}`
    );

    s = step(s, 5).state;
    const progressMade = remAfterArrive - s.departments.sec.activeEvent.workRemaining;
    assert.ok(progressMade > 9.5, `Expected >9.5 work cleared in 5s at ~2.0x, got ${progressMade}`);

    // Finish clearing the event -> emits EVENT_CLEARED and removes activeEvent
    const rDone = step(s, 25);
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

    // Verify off-role human (<0.5x) and FetchBot Lite (0.34x) are NOT clamped to 0.5
    const alice = a1.staff.find((u) => u.id === 'st_1');
    assert.inRange(alice.skills.cx, 0.35, 0.50);
    const sBot = dispatch(a1, { type: 'DEPLOY_AGENT', modelId: 'agent_intern_bot', targetRoom: 'cx' }).state;
    assert.equal(sBot.roomMultipliers.cx, 0.34, 'FetchBot Lite must report exact 0.34x');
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

    // 5. Ghost employee: resolving bonus or raise after target already departed charges $0 and logs HR memo
    for (const actionOpt of ['opt_poach_bonus', 'opt_poach_raise']) {
      let sGhost = setupPoach(actionOpt === 'opt_poach_bonus' ? 1405 : 1406);
      const ghostId = sGhost.pendingAlerts[0].targetStaffId;
      sGhost.staff = sGhost.staff.filter((u) => u.id !== ghostId);
      sGhost = dispatch(sGhost, { type: 'OPEN_ALERT', alertId: sGhost.pendingAlerts[0].id }).state;
      const cashBeforeGhost = sGhost.treasury.cash;
      const hrBeforeGhost = sGhost.treasury.cumulativeSpend.hrFees || 0;
      const resGhost = dispatch(sGhost, { type: 'CHOOSE_INCIDENT_OPTION', optionId: actionOpt });
      assert.ok(!resGhost.events.some((e) => e.type === 'ACTION_REJECTED'));
      assert.equal(resGhost.state.treasury.cash, cashBeforeGhost, `${actionOpt} on departed employee must charge $0`);
      assert.equal(resGhost.state.treasury.cumulativeSpend.hrFees || 0, hrBeforeGhost, `${actionOpt} must not log hrFees`);
      assert.equal(resGhost.state.incidentHistory[0].rolledCost, 0);
      assert.ok(
        resGhost.state.memoLog[0].text.toLowerCase().includes('already departed'),
        `Expected already-departed HR memo for ${actionOpt}, got: ${resGhost.state.memoLog[0].text}`
      );
    }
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
        if (sl.month % 3 === 0) {
          assert.ok(sl.triggerProgress <= 0.45, `seed ${seed} M${sl.month} poaching triggerProgress=${sl.triggerProgress} > 0.45`);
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

describe('incident hardening (SIM-1..5)', () => {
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

  test('B5: pending 20s alert counts down in real time at 2x speed (alive at 10s real, expires at 20s real) with dt-chunking invariance', () => {
    const incDef = DATA.incidents.incidents[0];
    const setupAt2x = () => {
      let s = createGame(DATA, { seed: 8505, startPhase: 'kickoff' });
      s.plannedIncidentMonths = [];
      s.plannedPoachingSlots = [];
      s.treasury.cash = 500000;
      s = dispatch(s, { type: 'START_QUARTER', speed: 2 }).state;
      queueAlert(s, getData(s), incDef);
      return s;
    };

    // 1. At 2x speed, 10 real seconds = 20s sim, but alert must NOT expire (10s real remaining)
    let s2x = setupAt2x();
    assert.equal(s2x.pendingAlerts.length, 1);
    assert.equal(s2x.pendingAlerts[0].remainingSec, ALERT_TIMEOUT_SEC);

    const rHalf = step(s2x, 10);
    s2x = rHalf.state;
    assert.equal(s2x.pendingAlerts.length, 1, '20s alert at 2x must NOT expire after 10 real seconds');
    assert.equal(s2x.pendingAlerts[0].remainingSec, 10, 'Expected exact 10s remaining after 10 real seconds at 2x');
    assert.ok(!rHalf.events.some((e) => e.type === 'ALERT_EXPIRED'));

    // Still alive at 19.9 real seconds (0.1s remaining)
    const rAlmost = step(s2x, 9.9);
    s2x = rAlmost.state;
    assert.equal(s2x.pendingAlerts.length, 1, '20s alert at 2x must still be pending at 19.9 real seconds');
    assert.closeTo(s2x.pendingAlerts[0].remainingSec, 0.1, 1e-6);

    // Expires right at 20.0 real seconds (40s sim)
    const rExp = step(s2x, 0.1);
    s2x = rExp.state;
    assert.equal(s2x.pendingAlerts.length, 0, '20s alert at 2x must expire at 20 real seconds');
    assert.ok(rExp.events.some((e) => e.type === 'ALERT_EXPIRED'));
    assert.equal(s2x.elapsedSec, 40, '20 real seconds at 2x speed corresponds to 40s sim');

    // 2. dt-chunking invariance at 2x speed across 1.0s, 10x0.1s, and 60fps (1/60s) chunks
    let sCoarse = setupAt2x();
    let sTick = setupAt2x();
    let sFrames = setupAt2x();

    for (let sec = 0; sec < 10; sec += 1) {
      sCoarse = step(sCoarse, 1.0).state;
      for (let t = 0; t < 10; t += 1) {
        sTick = step(sTick, 0.1).state;
      }
      for (let f = 0; f < 60; f += 1) {
        sFrames = step(sFrames, 1 / 60).state;
      }
    }

    assert.equal(sCoarse.pendingAlerts[0].remainingSec, 10);
    assert.equal(sTick.pendingAlerts[0].remainingSec, sCoarse.pendingAlerts[0].remainingSec);
    assert.equal(sFrames.pendingAlerts[0].remainingSec, sCoarse.pendingAlerts[0].remainingSec);
    assert.equal(sTick.simTick, sCoarse.simTick);
    assert.equal(sFrames.simTick, sCoarse.simTick);

    // Step another 10 real seconds under all three chunkings -> all expire identically
    let coarseExpired = false;
    let tickExpired = false;
    let framesExpired = false;
    for (let sec = 0; sec < 10; sec += 1) {
      const rc = step(sCoarse, 1.0);
      sCoarse = rc.state;
      if (rc.events.some((e) => e.type === 'ALERT_EXPIRED')) coarseExpired = true;
      for (let t = 0; t < 10; t += 1) {
        const rt = step(sTick, 0.1);
        sTick = rt.state;
        if (rt.events.some((e) => e.type === 'ALERT_EXPIRED')) tickExpired = true;
      }
      for (let f = 0; f < 60; f += 1) {
        const rf = step(sFrames, 1 / 60);
        sFrames = rf.state;
        if (rf.events.some((e) => e.type === 'ALERT_EXPIRED')) framesExpired = true;
      }
    }
    assert.equal(coarseExpired, true);
    assert.equal(tickExpired, true);
    assert.equal(framesExpired, true);
    assert.equal(sCoarse.pendingAlerts.length, 0);
    assert.equal(sTick.pendingAlerts.length, 0);
    assert.equal(sFrames.pendingAlerts.length, 0);
    assert.closeTo(sTick.treasury.cash, sCoarse.treasury.cash, 1e-4);
    assert.closeTo(sFrames.treasury.cash, sCoarse.treasury.cash, 1e-4);
  });

  test('Incident modal option chips clearly separate Scores/Boosts from named Cleanup/Quick-drill departments across all 50 scenarios', () => {
    const lockpaw = DATA.incidents.incidents.find((i) => i.id === 'inc_ransom_lockpaw');
    assert.ok(lockpaw, 'LockPaw Ransomware must exist in incidents.json');

    const payOpt = lockpaw.options.find((o) => o.id === 'opt_pay_ransom');
    const payChips = describeIncidentOptionChips({ ...payOpt, isBlue: false });
    assert.equal(payChips.scoresChip.text, 'Scores: Security, Infra, Support');
    assert.equal(payChips.cleanupChip.text, 'Cleanup: Infra · Short-term shock');
    assert.equal(payChips.isPositiveBlue, false);

    const rebuildOpt = lockpaw.options.find((o) => o.id === 'opt_refuse_rebuild');
    const rebuildChips = describeIncidentOptionChips({ ...rebuildOpt, isBlue: false });
    assert.equal(rebuildChips.scoresChip.text, 'Scores: Security, Infra, Support');
    assert.equal(rebuildChips.cleanupChip.text, 'Cleanup: Security, Infra, Support · Long-term drag');

    const blueChips = describeIncidentOptionChips({ ...lockpaw.blueOption, isBlue: true });
    assert.equal(blueChips.isPositiveBlue, true);
    assert.equal(blueChips.scoresChip.text, 'Boosts: Security, Infra');
    assert.equal(blueChips.cleanupChip.text, 'Quick drill: Infra');

    // Verify all 150 options across all 50 scenarios
    for (const inc of DATA.incidents.incidents) {
      for (const opt of inc.options) {
        const res = describeIncidentOptionChips({ ...opt, isBlue: false });
        assert.ok(res.scoresChip && res.scoresChip.text.startsWith('Scores: '), `${inc.id}/${opt.id} must use Scores: chip`);
        assert.ok(res.cleanupChip && res.cleanupChip.text.startsWith('Cleanup: '), `${inc.id}/${opt.id} must name Cleanup departments`);
        assert.ok(!res.cleanupChip.text.includes('department'), `${inc.id}/${opt.id} must not use ambiguous department-count phrasing`);
        for (const imp of opt.roomImpacts) {
          assert.ok(
            res.cleanupChip.text.includes(DEPT_NAMES[imp.room]),
            `${inc.id}/${opt.id} cleanup chip "${res.cleanupChip.text}" must name ${DEPT_NAMES[imp.room]}`
          );
        }
      }
      const bRes = describeIncidentOptionChips({ ...inc.blueOption, isBlue: true });
      assert.equal(bRes.isPositiveBlue, true, `${inc.id} Blue Option should be positive/zero-drain`);
      assert.ok(bRes.scoresChip && bRes.scoresChip.text.startsWith('Boosts: '), `${inc.id} Blue Option must use Boosts: chip`);
      assert.ok(bRes.cleanupChip && bRes.cleanupChip.text.startsWith('Quick drill: '), `${inc.id} Blue Option must use Quick drill: chip`);
      assert.ok(!bRes.cleanupChip.text.includes('Short-term shock'), `${inc.id} Blue Option must not say Short-term shock`);
    }

    // Poaching options keep effectHint and omit Scores/Cleanup chips
    const poachChips = describeIncidentOptionChips(
      { affectedTraits: [], roomImpacts: [], effectHint: 'Keeps Alice · Reduces burnout', retentionAction: 'bonus' },
      { isPoaching: true }
    );
    assert.equal(poachChips.scoresChip, null);
    assert.equal(poachChips.cleanupChip, null);
  });

  test('Department and outcome score terminology is 1-to-1 uniform (Dev, Security, Infra, Support)', () => {
    const expected = { dev: 'Dev', sec: 'Security', infra: 'Infra', cx: 'Support' };
    for (const [id, name] of Object.entries(expected)) {
      assert.equal(DEPT_NAMES[id], name);
      assert.equal(DEPT_FULL[id], name);
      assert.equal(DEPT_LABEL[id], name);
      assert.equal(DEPT_SHORT[id], name);
      assert.equal(ROOM_CHAT_LABEL[id], name);
      const vital = VITAL_DEFS.find((v) => v.room === id);
      assert.ok(vital, `Missing VITAL_DEFS entry for ${id}`);
      assert.equal(vital.label, name);
      assert.equal(vital.shortLabel, name);
      assert.equal(vital.title, name);
      assert.equal(shortKpiName(vital.key), name);
    }
  });
});
