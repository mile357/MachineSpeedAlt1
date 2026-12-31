/**
 * Economics, Valuation Integrity, Security Scaling, Crowding, Correlated HR & CIO Archetype Tests
 */

import { assert, describe, test } from './assert.mjs';
import { loadTestData } from './loadData.mjs';
import {
  ALERT_TIMEOUT_SEC,
  BURNOUT_HEALTH_PENALTY,
  HR_REFRESH_FEE_STEPS,
  MISSED_QUARTER_HEALTH_PENALTY,
  MONTH12_MAX_ALERT_PROGRESS,
  MONTH_DURATION_SEC,
  OVERDRAFT_LIMIT,
  ROOM_CROWDING_WEIGHTS,
  TRANSIT_BURNOUT_CAP,
  createGame,
  dispatch,
  getRunSummary,
  step,
} from '../public/src/engine/sim.js';
import {
  LOW_SECURITY_MAX_MONTHLY_DRAG,
  SKILL_MIN,
  TRAIT_SCALE_PER_MONTH,
  applyCrowdingCurve,
  cloneState,
  generateCandidate,
  getData,
  planIncidentSchedule,
  planPoachingSchedule,
} from '../public/src/engine/state.js';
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
import { getBurnoutFactor, getEffectiveRoomOutput, previewStaffSelection } from '../public/src/engine/staff.js';
import { getUnitSkill } from '../public/src/ui/shared.js';
import {
  buildPendingAlert,
  queueAlert,
  resolveAllPendingAlertsAsExpired,
} from '../public/src/engine/incidents.js';

const DATA = await loadTestData();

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

    // 2. Partial staffing (0.2x effective room output — 0.2x AI bot at full 1.0x in Security): 40% passive bonus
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

    // 1. 20 seeds: every quarter-end month (3, 6, 9, 12) incident & poaching slot <= 0.48
    for (let seed = 1000; seed < 1020; seed += 1) {
      const incPlan = planIncidentSchedule(seed * 7919);
      for (const sl of incPlan.schedule) {
        if (sl.month % 3 === 0) {
          assert.ok(
            sl.triggerProgress <= MONTH12_MAX_ALERT_PROGRESS,
            `Seed ${seed} M${sl.month} incident triggerProgress=${sl.triggerProgress} exceeded ${MONTH12_MAX_ALERT_PROGRESS}`
          );
        }
      }
      const poachPlan = planPoachingSchedule(incPlan.rngState);
      for (const sl of poachPlan.schedule) {
        if (sl.month % 3 === 0) {
          assert.ok(
            sl.triggerProgress <= MONTH12_MAX_ALERT_PROGRESS,
            `Seed ${seed} M${sl.month} poaching triggerProgress=${sl.triggerProgress} exceeded ${MONTH12_MAX_ALERT_PROGRESS}`
          );
        }
      }
    }

    // 1b. Entering quarterly_review floors surviving pendingAlerts with remainingSec < 10 up to 10
    {
      let sQ = createGame(DATA, { seed: 5109, startPhase: 'kickoff' });
      sQ.plannedIncidentMonths = [];
      sQ.plannedPoachingSlots = [];
      sQ.month = 3;
      sQ.quarter = 1;
      sQ.monthProgress = 0.99;
      sQ.treasury.cash = 500000;
      sQ.boardHistory = [
        { month: 1, quarter: 1, targetProfit: 16000, actualProfit: 40000, operatingProfit: 40000, missedTarget: false },
        { month: 2, quarter: 1, targetProfit: 20000, actualProfit: 40000, operatingProfit: 40000, missedTarget: false },
      ];
      sQ = dispatch(sQ, { type: 'START_QUARTER', speed: 1 }).state;
      sQ.pendingAlerts = [
        {
          id: 'alert_low_rem',
          incidentId: 'inc_low_rem',
          quarter: 1,
          title: 'Low Timer Alert',
          remainingSec: 3.5,
          totalSec: ALERT_TIMEOUT_SEC,
          options: [{ id: 'opt_w', label: 'W', costRange: [5000, 5000], isWorstDefault: true, roomImpacts: [] }],
        },
        {
          id: 'alert_high_rem',
          incidentId: 'inc_high_rem',
          quarter: 1,
          title: 'Healthy Timer Alert',
          remainingSec: 15,
          totalSec: ALERT_TIMEOUT_SEC,
          options: [{ id: 'opt_w2', label: 'W', costRange: [5000, 5000], isWorstDefault: true, roomImpacts: [] }],
        },
      ];
      const rQ = step(sQ, 1.0);
      assert.equal(rQ.state.phase, 'quarterly_review');
      const lowAlert = rQ.state.pendingAlerts.find((a) => a.id === 'alert_low_rem');
      const highAlert = rQ.state.pendingAlerts.find((a) => a.id === 'alert_high_rem');
      assert.ok(lowAlert && lowAlert.remainingSec >= 10, `Expected floored remainingSec >= 10, got ${lowAlert?.remainingSec}`);
      assert.equal(lowAlert.remainingSec, 10);
      assert.ok(highAlert && highAlert.remainingSec >= 10, `Expected high alert preserved >= 10, got ${highAlert?.remainingSec}`);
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

    // 2. Security = 0% applies -6.0/mo Trust bleed into kpiRates.customerTrust and $28,000/mo monthlySecurityDrag into netMonthlyCashFlow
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
    assert.equal(sExposed.treasury.monthlySecurityDrag, 28000);
    assert.closeTo(
      sClean.kpiRates.customerTrust - sExposed.kpiRates.customerTrust,
      6.0,
      0.05,
      'Security=0% must apply -6.0/mo Trust bleed'
    );
    assert.equal(
      sClean.treasury.netMonthlyCashFlow - sExposed.treasury.netMonthlyCashFlow,
      28000,
      'Security=0% must subtract $28,000/mo monthlySecurityDrag from netMonthlyCashFlow'
    );
  });
});

describe('iteration 6 (pass 2): bot economics, crowding curve, crisis-paused builds, correlated HR & missed-quarter penalty', () => {
  test('bot 4-tier curve, full 1.0x Security output, downward sec drift, 1-month decommission wind-down fee & SKILL_MIN floor', () => {
    const expectedSkills = {
      agent_intern_bot: 0.34,
      agent_copilot_pro: 0.68,
      agent_turbo_swarm: 0.98,
      agent_frontier_oracle: 1.25,
    };
    const models = DATA.agents.models;
    assert.equal(models.length, 4);
    for (const m of models) {
      assert.equal(m.baseSkill, expectedSkills[m.id], `Unexpected baseSkill for ${m.id}`);
    }

    // Higher tiers strictly beat FetchBot Lite on monthly compute & Security drag per 1.0x output
    const fetchBot = models.find((m) => m.id === 'agent_intern_bot');
    const fetchCostPer = fetchBot.monthlyCompute / fetchBot.baseSkill;
    const fetchRiskPer = fetchBot.aiRiskPerMonth / fetchBot.baseSkill;
    for (const m of models) {
      if (m.tier >= 2) {
        assert.ok(
          m.monthlyCompute / m.baseSkill < fetchCostPer,
          `${m.id} compute/1.0x must beat FetchBot Lite`
        );
        assert.ok(
          m.aiRiskPerMonth / m.baseSkill < fetchRiskPer,
          `${m.id} risk/1.0x must beat FetchBot Lite`
        );
      }
    }

    // getEffectiveRoomOutput, previewStaffSelection, and getUnitSkill report full 1.0x bot skill in sec (matching dev)
    {
      let sSec = createGame(DATA, { seed: 6199, startPhase: 'kickoff' });
      sSec = dispatch(sSec, { type: 'DEPLOY_AGENT', modelId: 'agent_turbo_swarm', targetRoom: 'sec' }).state;
      const botSec = sSec.staff.find((u) => u.kind === 'agent');
      assert.closeTo(getEffectiveRoomOutput(sSec, botSec, 'sec', getData(sSec)), botSec.skill, 1e-6);
      assert.closeTo(getEffectiveRoomOutput(sSec, botSec, 'dev', getData(sSec)), botSec.skill, 1e-6);
      const prev = previewStaffSelection(sSec, botSec.id, getData(sSec));
      assert.equal(prev.rooms.sec.multiplier, 0.98);
      assert.equal(prev.rooms.dev.multiplier, 0.98);
      assert.equal(getUnitSkill(botSec, 'sec'), 0.98);
      assert.equal(getUnitSkill(botSec, 'dev'), 0.98);
      assert.ok(sSec.roomMultipliers.sec >= sSec.staff.find((u) => u.id === 'st_1').skills.sec + 0.9);
    }

    // Quarterly drift for a bot stationed in sec biases downward (-0.10) vs non-sec rooms
    {
      const makeDriftState = (room) => {
        const s = createGame(DATA, { seed: 6198, startPhase: 'running' });
        s.month = 4;
        s.quarter = 2;
        s.rngState = 123456789;
        s.staff = [
          {
            id: 'ag_drift',
            kind: 'agent',
            modelId: 'agent_copilot_pro',
            name: 'DriftBot',
            initials: 'AI',
            room,
            stationIndex: 0,
            originRoom: null,
            originStationIndex: null,
            targetRoom: null,
            targetStationIndex: null,
            transitProgress: 0,
            transitDurationSec: 1.5,
            queuedWhilePaused: false,
            departedFromDoor: false,
            skill: 0.9,
            aiRiskPerMonth: 1.25,
            driftMin: -0.14,
            driftMax: 0.15,
            lastDriftDelta: 0,
            burnout: 0,
            monthlyCompute: 3800,
            monthlySalary: 3800,
            hiredMonth: 1,
          },
        ];
        return s;
      };
      const sSecD = makeDriftState('sec');
      const sDevD = makeDriftState('dev');
      const dSec = applyQuarterlyAgentDrift(sSecD)[0];
      const dDev = applyQuarterlyAgentDrift(sDevD)[0];
      assert.closeTo(dSec.delta, dDev.delta - 0.1, 0.05, 'Bot in sec must drift ~0.10 lower than identical bot in dev');
      assert.ok(dSec.delta < dDev.delta, `Expected sec drift (${dSec.delta}) < dev drift (${dDev.delta})`);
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
    assert.equal(fee, 7600);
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

describe('economic hardening & CIO archetypes (SIM-8 & OpEx retirement)', () => {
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
        s.treasury.cumulativeSpend.agentCompute = 56000; // 28% > 25% threshold (was 35%)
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
        // Qualifies for BOTH wartime_legend AND over_engineered_bunker; bunker must win priority
        s._testHealth = 1.3;
        s.kpis.securityPosture = 84;
        s.departments.sec.capexOwned = ['sec_sso_mfa', 'sec_edr_alerts', 'capex_sec_zero_trust'];
        s.incidentHistory = [
          { usedBlueOption: true, autoExpired: false },
          { usedBlueOption: true, autoExpired: false },
        ];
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

  test('A8: overdraft Victory with negative endingCash and negative H2 run-rate floors finalValuation at $0', () => {
    const s = createGame(DATA, { seed: 8908, startPhase: 'running' });
    s.phase = 'victory';
    s.month = 12;
    s.treasury.cash = -9321;
    s.kpis = { productQuality: 65, securityPosture: 60, systemUptime: 70, customerTrust: 68 };
    s.boardHistory = [
      { month: 7, quarter: 3, targetProfit: 35000, actualProfit: -12000, operatingProfit: -12000, missedTarget: true },
      { month: 8, quarter: 3, targetProfit: 35000, actualProfit: -10000, operatingProfit: -10000, missedTarget: true },
      { month: 9, quarter: 3, targetProfit: 35000, actualProfit: -8000, operatingProfit: -8000, missedTarget: true },
      { month: 10, quarter: 4, targetProfit: 65000, actualProfit: -15000, operatingProfit: -15000, missedTarget: true },
      { month: 11, quarter: 4, targetProfit: 65000, actualProfit: -11000, operatingProfit: -11000, missedTarget: true },
      { month: 12, quarter: 4, targetProfit: 65000, actualProfit: -9000, operatingProfit: -9000, missedTarget: true },
    ];

    const val = computeFinalValuation(s, 'victory');
    assert.equal(val.endingCash, -9321);
    assert.ok(val.annualizedRunRateProfit < 0, 'Expected negative H2 annualizedRunRateProfit');
    assert.equal(val.finalValuation, 0, 'Victory finalValuation must floor at $0 instead of going negative');

    const summary = getRunSummary(s);
    assert.equal(summary.outcome, 'victory');
    assert.equal(summary.finalValuation, 0, 'getRunSummary must also report finalValuation === 0');
  });
});
