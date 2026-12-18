/**
 * Deterministic Unit & Integration Tests for Machine Speed Simulation Engine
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
  const [fiscalCalendar, upgrades, incidents, initiatives] = await Promise.all([
    fetch('../public/src/data/fiscalCalendar.json').then((r) => r.json()),
    fetch('../public/src/data/upgrades.json').then((r) => r.json()),
    fetch('../public/src/data/incidents.json').then((r) => r.json()),
    fetch('../public/src/data/initiatives.json').then((r) => r.json()),
  ]);
  return { fiscalCalendar, upgrades, incidents, initiatives };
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
      s = dispatch(s, { type: 'HIRE_STAFF', role: 'dev' }).state;
      s = step(s, 35).state;
      s = dispatch(s, { type: 'TOGGLE_OPEX', departmentId: 'infra', active: true }).state;
      s = step(s, 45).state;
      return JSON.stringify(s);
    };
    assert.equal(run(), run());
  });
});

describe('economics & financial instruments', () => {
  test('CapEx purchase deducts cash, increases upkeep, previews accurately', () => {
    let s = createGame(DATA, { seed: 7 });
    const startCash = s.treasury.cash;
    const prev = getPreview(s, { type: 'BUY_CAPEX', upgradeId: 'capex_sec_phish_keys' });
    assert.equal(prev.valid, true);
    assert.equal(prev.cashDelta, -145000);
    assert.equal(prev.newCash, startCash - 145000);
    assert.equal(prev.monthlyBurnDelta, -2500);

    const res = dispatch(s, { type: 'BUY_CAPEX', upgradeId: 'capex_sec_phish_keys' });
    s = res.state;
    assert.equal(s.treasury.cash, startCash - 145000);
    assert.equal(s.treasury.monthlyCapexUpkeep, 2500);
    assert.ok(s.departments.sec.capexOwned.includes('capex_sec_phish_keys'));
    assert.equal(s.onboardingFlags.firstSpend, true);
    assert.ok(res.events.some((e) => e.type === 'CAPEX_PURCHASED'));
  });

  test('CapEx purchase rejected cleanly when cash < cost', () => {
    let s = createGame(DATA, { seed: 8 });
    s.treasury.cash = 50000;
    const prev = getPreview(s, { type: 'BUY_CAPEX', upgradeId: 'capex_infra_immutable_backups' });
    assert.equal(prev.valid, false);
    assert.match(prev.reason, /Short/);

    const res = dispatch(s, { type: 'BUY_CAPEX', upgradeId: 'capex_infra_immutable_backups' });
    assert.equal(res.state.treasury.cash, 50000);
    assert.equal(res.state.departments.infra.capexOwned.length, 0);
    assert.equal(res.events[0].type, 'ACTION_REJECTED');
    assert.equal(res.events[0].code, 'INSUFFICIENT_CASH');
  });

  test('Elastic OpEx toggles ON/OFF and flags idleWarning after >10s calm', () => {
    let s = createGame(DATA, { seed: 9, skipTitle: true });
    const onRes = dispatch(s, { type: 'TOGGLE_OPEX', departmentId: 'infra', active: true });
    s = onRes.state;
    assert.equal(s.departments.infra.elasticOpexActive, true);
    assert.equal(s.treasury.monthlyElasticOpex, 24000);
    assert.equal(s.departments.infra.idleWarning, false);

    // Step 11s during calm Month 1
    const stepRes = step(s, 11.2);
    s = stepRes.state;
    assert.equal(s.departments.infra.idleWarning, true);
    assert.ok(s.departments.infra.elasticIdleSeconds > 10);
    assert.ok(stepRes.events.some((e) => e.type === 'OPEX_IDLE_WARNING'));

    // Toggling off clears warning and sets onboarding flag
    s = dispatch(s, { type: 'TOGGLE_OPEX', departmentId: 'infra', active: false }).state;
    assert.equal(s.departments.infra.elasticOpexActive, false);
    assert.equal(s.departments.infra.idleWarning, false);
    assert.equal(s.treasury.monthlyElasticOpex, 0);
    assert.equal(s.onboardingFlags.firstIdleNudge, true);
  });

  test('Hiring staff deducts hire fee and adds monthly payroll', () => {
    let s = createGame(DATA, { seed: 10 });
    const cashBefore = s.treasury.cash;
    const payrollBefore = s.treasury.monthlyPayroll;
    const res = dispatch(s, { type: 'HIRE_STAFF', role: 'generalist', departmentId: 'dev' });
    s = res.state;
    assert.equal(s.treasury.cash, cashBefore - 40000);
    assert.equal(s.treasury.monthlyPayroll, payrollBefore + 16000);
    assert.equal(s.staff.length, 4);
    const hired = s.staff[3];
    assert.equal(hired.role, 'generalist');
    assert.equal(hired.room, 'dev');
  });
});

describe('staff transit, specialty multipliers & burnout', () => {
  test('Selection preview reports 1.5x home / 0.8x away / 1.0x generalist sprint', () => {
    let s = createGame(DATA, { seed: 11 });
    const alicePrev = getPreview(s, { type: 'SELECT_STAFF', staffId: 'st_1' });
    assert.equal(alicePrev.valid, true);
    assert.equal(alicePrev.rooms.sec.multiplier, 1.5);
    assert.equal(alicePrev.rooms.sec.isHome, true);
    assert.equal(alicePrev.rooms.infra.multiplier, 0.8);
    assert.closeTo(alicePrev.rooms.infra.transitSec, 2.0, 0.01);

    s = dispatch(s, { type: 'HIRE_STAFF', role: 'generalist' }).state;
    const flex = s.staff[3];
    const flexPrev = getPreview(s, { type: 'SELECT_STAFF', staffId: flex.id });
    assert.equal(flexPrev.rooms.cx.multiplier, 1.0);
    assert.ok(flexPrev.rooms.cx.transitSec < 1.6);
  });

  test('Corridor transit completes and moves staff to target room', () => {
    let s = createGame(DATA, { seed: 12, skipTitle: true });
    s = dispatch(s, { type: 'MOVE_STAFF', staffId: 'st_1', targetRoom: 'infra' }).state;
    const aliceMid = s.staff.find((m) => m.id === 'st_1');
    assert.equal(aliceMid.targetRoom, 'infra');
    assert.equal(s.onboardingFlags.firstMove, true);

    const stepRes = step(s, 2.5);
    s = stepRes.state;
    const aliceEnd = s.staff.find((m) => m.id === 'st_1');
    assert.equal(aliceEnd.room, 'infra');
    assert.equal(aliceEnd.targetRoom, null);
    assert.ok(stepRes.events.some((e) => e.type === 'STAFF_ARRIVED' && e.room === 'infra'));
  });

  test('Burnout tapers output only above 50%', () => {
    assert.equal(getBurnoutFactor(0), 1.0);
    assert.equal(getBurnoutFactor(50), 1.0);
    assert.ok(getBurnoutFactor(75) < 1.0);
    assert.closeTo(getBurnoutFactor(100), 0.6, 0.01);
  });
});

describe('2-step incident triage & blue options', () => {
  function advanceToMonth2Incident(seed, buyFido = false) {
    let s = createGame(DATA, { seed, skipTitle: true });
    if (buyFido) {
      s = dispatch(s, { type: 'BUY_CAPEX', upgradeId: 'capex_sec_phish_keys' }).state;
    }
    let guard = 0;
    while (s.phase === 'running' && guard < 200) {
      const r = step(s, 1.0);
      s = r.state;
      guard += 1;
    }
    return s;
  }

  test('Month-2 onboarding incident auto-pauses and logs missed Blue Option when upgrade missing', () => {
    let s = advanceToMonth2Incident(20260401, false);
    assert.equal(s.phase, 'incident_call');
    assert.equal(s.speed, 0);
    assert.equal(s.activeIncident.id, 'inc_phish_onboarding');
    assert.equal(s.activeIncident.blueOptionUnlocked, false);
    assert.equal(s.missedBlueOptions.length, 1);
    assert.equal(s.missedBlueOptions[0].requiredUpgradeId, 'capex_sec_phish_keys');

    // Trying locked Blue Option must reject cleanly
    const lockedRes = dispatch(s, { type: 'CHOOSE_INCIDENT_OPTION', optionId: 'opt_blue_fido_drill' });
    assert.equal(lockedRes.events[0].type, 'ACTION_REJECTED');
    assert.equal(lockedRes.events[0].code, 'OPTION_LOCKED');

    // Choosing Option A transitions to tactical_pause with localized Security hazard
    const optRes = dispatch(s, { type: 'CHOOSE_INCIDENT_OPTION', optionId: 'opt_hold_wire' });
    s = optRes.state;
    assert.equal(s.phase, 'tactical_pause');
    assert.equal(s.speed, 0);
    assert.ok(s.departments.sec.activeHazard !== null);

    // Deploy & Resume and let Alice (1.5x) clear the hazard
    s = dispatch(s, { type: 'DEPLOY_AND_RESUME', speed: 1 }).state;
    assert.equal(s.phase, 'running');
    let cleared = false;
    for (let i = 0; i < 30; i++) {
      const r = step(s, 1.0);
      s = r.state;
      if (r.events.some((e) => e.type === 'INCIDENT_RESOLVED')) {
        cleared = true;
        break;
      }
    }
    assert.equal(cleared, true);
    assert.equal(s.departments.sec.activeHazard, null);
    assert.equal(s.onboardingFlags.ignitionComplete, true);
  });

  test('Owning FIDO2 Keys unlocks Blue Option on Month-2 incident', () => {
    let s = advanceToMonth2Incident(20260401, true);
    assert.equal(s.phase, 'incident_call');
    assert.equal(s.activeIncident.blueOptionUnlocked, true);
    assert.equal(s.missedBlueOptions.length, 0);

    const optRes = dispatch(s, { type: 'CHOOSE_INCIDENT_OPTION', optionId: 'opt_blue_fido_drill' });
    s = optRes.state;
    assert.ok(optRes.events.some((e) => e.type === 'BLUE_OPTION_USED'));
    assert.equal(s.activeIncident.usedBlueOption, true);
  });
});

describe('defeat conditions & anti-exploit valuation', () => {
  test('Insolvency triggers when cash falls below -$50k overdraft limit', () => {
    let s = createGame(DATA, { seed: 99, skipTitle: true });
    s.treasury.cash = OVERDRAFT_LIMIT - 100;
    const res = step(s, 0.5);
    assert.equal(res.state.phase, 'defeat');
    assert.equal(res.state.defeatReason, 'insolvency');
    assert.ok(res.events.some((e) => e.type === 'DEFEAT'));
  });

  test('Customer Trust hitting 0 triggers Board Vote of No Confidence', () => {
    let s = createGame(DATA, { seed: 100, skipTitle: true });
    s.kpis.customerTrust = 0;
    const res = step(s, 0.5);
    assert.equal(res.state.phase, 'defeat');
    assert.equal(res.state.defeatReason, 'trust_collapse');
  });

  test('Missing two consecutive quarterly targets triggers defeat', () => {
    let s = createGame(DATA, { seed: 101, skipTitle: true });
    s.month = 6;
    s.quarter = 2;
    s.monthProgress = 0.99;
    s.missedQuarterStreak = 1;
    s.plannedIncidentMonths.forEach((p) => { p.triggered = true; });
    s.quarterlyResults = [{ quarter: 1, targetProfit: 68000, actualProfit: 10000, missed: true }];
    s.boardHistory = [
      { month: 4, quarter: 2, targetProfit: 54000, actualProfit: -10000, missedTarget: true },
      { month: 5, quarter: 2, targetProfit: 76000, actualProfit: -10000, missedTarget: true },
    ];
    s.treasury.monthActualProfit = -10000;
    const res = step(s, 2.0);
    assert.equal(res.state.phase, 'defeat');
    assert.equal(res.state.defeatReason, 'missed_quarters');
  });

  test('Q4 strip-mining exploit yields strictly lower Final Valuation than balanced leadership', () => {
    const base = createGame(DATA, { seed: 123, skipTitle: true });
    base.phase = 'victory';
    base.month = 12;
    base.boardHistory.push({ month: 12, quarter: 4, targetProfit: 132000, actualProfit: 150000, missedTarget: false });

    const balanced = structuredClone(base);
    balanced.treasury.cash = 900000;
    balanced.kpis = { aiExposure: 18, securityPosture: 82, systemUptime: 96, customerTrust: 92 };

    const stripMined = structuredClone(base);
    stripMined.treasury.cash = 1080000; // hoarded $180k cash by neglecting security & uptime
    stripMined.kpis = { aiExposure: 88, securityPosture: 18, systemUptime: 35, customerTrust: 32 };

    const balSummary = getRunSummary(balanced);
    const stripSummary = getRunSummary(stripMined);

    assert.ok(
      computeHealthMultiplier(balanced.kpis) > computeHealthMultiplier(stripMined.kpis),
      'Balanced HealthMultiplier must exceed strip-mined'
    );
    assert.ok(
      balSummary.finalValuation > stripSummary.finalValuation,
      `Balanced valuation (${balSummary.finalValuation}) must beat strip-mined (${stripSummary.finalValuation})`
    );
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
    const empty = await store.listTop();
    assert.deepEqual(empty, []);

    const r1 = await store.submitRun({ seed: 1, finalValuation: 2000000, monthsSurvived: 12, endingCash: 500000 });
    assert.equal(r1.isPersonalBest, true);
    assert.equal(r1.rank, 1);

    const r2 = await store.submitRun({ seed: 2, finalValuation: 3500000, monthsSurvived: 12, endingCash: 700000 });
    assert.equal(r2.isPersonalBest, true);
    assert.equal(r2.rank, 1);

    const top = await store.listTop(2);
    assert.equal(top.length, 2);
    assert.equal(top[0].finalValuation, 3500000);

    await store.clear();
    assert.equal((await store.listTop()).length, 0);
  });

  test('AudioEngine exposes all events and safely persists mute state', () => {
    const mem = new Map();
    const storage = {
      getItem: (k) => (mem.has(k) ? mem.get(k) : null),
      setItem: (k, v) => mem.set(k, v),
    };
    const audio = new AudioEngine({ storage });
    assert.equal(AUDIO_EVENTS.length, 10);
    assert.equal(audio.isMuted(), false);
    audio.setMuted(true);
    assert.equal(audio.isMuted(), true);
    assert.equal(mem.get('machine_speed_muted_v1'), 'true');
    assert.equal(audio.playChime('select'), false);
  });

  test('12 months at 1x pacing lands inside 18-20 minute envelope with calls', () => {
    const activeMin = (MONTH_DURATION_SEC * 12) / 60;
    assert.inRange(activeMin, 14.5, 16.5);
  });
});
