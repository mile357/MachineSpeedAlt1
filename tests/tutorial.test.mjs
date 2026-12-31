/**
 * Diegetic CEO Tutorial, Onboarding Cues & Alert Resume-Speed Tests
 */

import { assert, describe, test } from './assert.mjs';
import { loadTestData } from './loadData.mjs';
import {
  createGame,
  dispatch,
  step,
} from '../public/src/engine/sim.js';
import { getData } from '../public/src/engine/state.js';
import {
  buildPendingAlert,
  checkScheduledPoaching,
  queueAlert,
} from '../public/src/engine/incidents.js';
import { AUDIO_EVENTS } from '../public/src/services/audio.js';
import {
  KICKOFF_TUTORIAL_BEATS,
  createTutorialState,
  resetTutorialForRun,
  startKickoffTutorial,
  advanceKickoffTutorial,
  stepBackKickoffTutorial,
  skipKickoffTutorial,
  replayKickoffTutorial,
  getActiveSpotlight,
  getKickoffWrapUpMessage,
  getKickoffPromptState,
  getAlertCoaching,
  getQuarterlyReviewCoaching,
} from '../public/src/ui/tutorial.js';
import { resolveActiveCue } from '../public/src/ui/onboarding.js';

const DATA = await loadTestData();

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

  test('Kickoff 5-beat spotlight progression, step-back, skip, wrap-up, and replay state transitions', () => {
    assert.equal(KICKOFF_TUTORIAL_BEATS.length, 5);
    const expectedBadges = [
      '1/5 · Your Goal',
      '2/5 · People',
      '3/5 · AI Bots',
      '4/5 · Upgrades',
      '5/5 · Timing',
    ];
    for (let i = 0; i < KICKOFF_TUTORIAL_BEATS.length; i += 1) {
      const beat = KICKOFF_TUTORIAL_BEATS[i];
      assert.equal(beat.id, `kickoff_${i + 1}`);
      assert.equal(beat.stepNum, i + 1);
      assert.equal(beat.totalSteps, 5);
      assert.equal(beat.badge, expectedBadges[i]);
      assert.ok(beat.title && beat.lead && beat.nextLabel && beat.text);
      assert.equal(beat.bullets.length, 3);
      assert.ok(Array.isArray(beat.spotlights.svg) && Array.isArray(beat.spotlights.sidebar));
      assert.ok(['top', 'bottom', 'center'].includes(beat.spotlights.cardPos));
      assert.equal(beat.sender, 'CEO');
      assert.equal(beat.senderKind, 'ceo');
      assert.equal(beat.isTutorial, true);
      assert.equal(beat.tone, 'tutorial');
    }

    const tut = createTutorialState({ enabled: true });
    assert.equal(getActiveSpotlight(tut, 'kickoff'), null);

    const first = startKickoffTutorial(tut);
    assert.ok(first && first.isTutorial && first.senderKind === 'ceo' && first.tone === 'tutorial');
    assert.equal(first.badge, '1/5 · Your Goal');
    assert.equal(tut.kickoffActive, true);
    assert.equal(tut.kickoffStep, 0);
    assert.equal(tut.kickoffExpanded, false, 'Team Chat must not expand during kickoff');
    assert.equal(tut.kickoffDone, false);
    assert.equal(tut.kickoffSkipped, false);

    // Step back from beat 0 returns null
    assert.equal(stepBackKickoffTutorial(tut), null);

    let spot = getActiveSpotlight(tut, 'kickoff');
    assert.ok(spot && spot.stepIndex === 0 && spot.stepNum === 1 && spot.totalSteps === 5);
    assert.equal(spot.canBack, false);
    assert.equal(spot.isLast, false);
    assert.equal(getActiveSpotlight(tut, 'running'), null);

    let prompt = getKickoffPromptState(tut, 'kickoff');
    assert.ok(prompt && prompt.step === 1 && prompt.total === 5 && prompt.isLast === false);
    assert.equal(prompt.expandTeamChat, false);
    assert.equal(prompt.showReplyBar, false);
    assert.equal(prompt.showSpotlight, true);
    assert.equal(prompt.primaryLabel, 'Next: People →');
    assert.equal(getKickoffPromptState(tut, 'running'), null);

    // Advance to beat 2, verify stepBack moves back silently (chime: false), then advance through beat 5
    const adv2 = advanceKickoffTutorial(tut);
    assert.equal(adv2.done, false);
    assert.equal(adv2.message.badge, '2/5 · People');
    spot = getActiveSpotlight(tut, 'kickoff');
    assert.equal(spot.canBack, true);

    const back1 = stepBackKickoffTutorial(tut);
    assert.ok(back1 && back1.chime === false && back1.beat.id === 'kickoff_1');
    assert.equal(tut.kickoffStep, 0);

    assert.equal(advanceKickoffTutorial(tut).message.badge, '2/5 · People');
    assert.equal(advanceKickoffTutorial(tut).message.badge, '3/5 · AI Bots');
    assert.equal(advanceKickoffTutorial(tut).message.badge, '4/5 · Upgrades');
    const adv5 = advanceKickoffTutorial(tut);
    assert.equal(adv5.done, false);
    assert.equal(adv5.message.badge, '5/5 · Timing');

    spot = getActiveSpotlight(tut, 'kickoff');
    assert.ok(spot && spot.stepIndex === 4 && spot.stepNum === 5 && spot.isLast === true && spot.canBack === true);
    assert.equal(spot.spotlights.cardPos, 'center');

    prompt = getKickoffPromptState(tut, 'kickoff');
    assert.ok(prompt && prompt.step === 5 && prompt.total === 5 && prompt.isLast === true);
    assert.equal(prompt.primaryLabel, 'Start Planning');
    assert.equal(prompt.expandTeamChat, false);
    assert.equal(prompt.showReplyBar, false);
    assert.equal(prompt.showSpotlight, true);

    // 5th advance marks kickoffDone: true, kickoffActive: false, kickoffExpanded: false
    const finalAdv = advanceKickoffTutorial(tut);
    assert.equal(finalAdv.done, true);
    assert.equal(finalAdv.message, null);
    assert.equal(tut.kickoffActive, false);
    assert.equal(tut.kickoffDone, true);
    assert.equal(tut.kickoffExpanded, false);
    assert.equal(getActiveSpotlight(tut, 'kickoff'), null);
    assert.equal(getKickoffPromptState(tut, 'kickoff'), null);

    // Wrap-up cheat-sheet posts once and deduplicates
    const wrap1 = getKickoffWrapUpMessage(tut);
    assert.ok(wrap1 && wrap1.isTutorial && wrap1.sender === 'CEO' && wrap1.badge === 'CEO' && wrap1.month === 1);
    assert.equal(wrap1.id, 'ceo_kickoff_wrapup');
    assert.ok(wrap1.text.includes('FY26 is yours!'));
    assert.equal(getKickoffWrapUpMessage(tut), null, 'Wrap-up message must deduplicate via kickoffWrapUpSent');

    // Skip marks skipped & inactive, keeps kickoffExpanded false
    replayKickoffTutorial(tut);
    skipKickoffTutorial(tut);
    assert.equal(tut.kickoffActive, false);
    assert.equal(tut.kickoffDone, true);
    assert.equal(tut.kickoffSkipped, true);
    assert.equal(tut.kickoffExpanded, false);
    assert.equal(getActiveSpotlight(tut, 'kickoff'), null);

    // Replay re-enables and restarts from beat 0, clearing skipped flag while keeping wrap-up deduplicated
    tut.enabled = false;
    const replayed = replayKickoffTutorial(tut);
    assert.equal(tut.enabled, true);
    assert.equal(tut.kickoffActive, true);
    assert.equal(tut.kickoffStep, 0);
    assert.equal(tut.kickoffIndex, 0);
    assert.equal(tut.kickoffDone, false);
    assert.equal(tut.kickoffSkipped, false);
    assert.equal(tut.kickoffExpanded, false);
    assert.equal(tut.kickoffWrapUpSent, true, 'Replay must keep kickoffWrapUpSent deduplicated');
    assert.ok(replayed && replayed.badge === '1/5 · Your Goal' && replayed.isTutorial);
    assert.ok(getActiveSpotlight(tut, 'kickoff'));
    assert.equal(getKickoffWrapUpMessage(tut), null, 'Replay must not emit a duplicate wrap-up message');
    assert.ok(KICKOFF_TUTORIAL_BEATS[0].bullets[1].text.includes('Infra <80%'), 'Step 1 bullet must mention Infra <80%');
    assert.ok(KICKOFF_TUTORIAL_BEATS[0].text.includes('Infra <80%'), 'Step 1 summary must mention Infra <80%');
    assert.ok(KICKOFF_TUTORIAL_BEATS[0].bullets[2].text.includes('0% Support'), 'Step 1 bullet must use canonical Support score name');
  });

  test('mid-run coaching deduplicates first incident, first poaching, and quarterly reminders', () => {
    const tut = createTutorialState({ enabled: true });

    // First standard incident
    const inc1 = getAlertCoaching(tut, { kind: 'incident', title: 'Ransomware Drill' });
    assert.ok(inc1 && inc1.shouldPause === true && inc1.reason === 'first_incident');
    assert.equal(inc1.message.isTutorial, true);
    assert.equal(inc1.message.badge, 'ALERT TIP');
    assert.ok(inc1.message.text.includes('Red Alert') && inc1.message.text.includes('20s') && inc1.message.text.includes('worst-case impact'));
    assert.equal(tut.autoPauseReason, 'first_incident');
    assert.equal(getAlertCoaching(tut, { kind: 'incident', title: 'Second Incident' }), null);

    // First poaching alert
    const poach1 = getAlertCoaching(tut, { kind: 'poaching', title: 'Poaching Alert: Alice' });
    assert.ok(poach1 && poach1.shouldPause === true && poach1.reason === 'first_poaching');
    assert.equal(poach1.message.isTutorial, true);
    assert.equal(poach1.message.badge, 'POACHING TIP');
    assert.ok(poach1.message.text.includes('Poaching alert') && poach1.message.text.includes('red alert card below Team Chat') && poach1.message.text.includes('-4 dept score'));
    assert.equal(tut.autoPauseReason, 'first_poaching');
    assert.equal(getAlertCoaching(tut, { kind: 'poaching', title: 'Poaching Alert: Marcus' }), null);

    // Quarterly review coaching: full tip for Q2, dedupe Q2, short reminders for Q3 and Q4
    const q2 = getQuarterlyReviewCoaching(tut, 2);
    assert.ok(q2 && q2.isTutorial && q2.badge === 'UPGRADE TIP');
    assert.ok(q2.text.includes('Q2') && q2.text.includes('departments') && q2.text.includes('AI Bots'));
    assert.equal(getQuarterlyReviewCoaching(tut, 2), null);

    const q3 = getQuarterlyReviewCoaching(tut, 3);
    assert.ok(q3 && q3.isTutorial && q3.badge === 'Q3 TIP');
    assert.ok(q3.text.includes('department Upgrades'));
    assert.ok(q3.text.length < q2.text.length, 'Q3 reminder should be shorter than first review tip');

    const q4 = getQuarterlyReviewCoaching(tut, 4);
    assert.ok(q4 && q4.isTutorial && q4.badge === 'Q4 TIP');
    assert.ok(q4.text.includes('department Upgrades'));
    assert.ok(q4.text.length < q2.text.length, 'Q4 reminder should be shorter than first review tip');
  });

  test('enabled: false gates tutorial & onboarding cues; resetTutorialForRun preserves enabled', () => {
    const tut = createTutorialState({ enabled: false });
    assert.equal(startKickoffTutorial(tut), null);
    assert.equal(tut.kickoffActive, false);
    assert.equal(tut.kickoffDone, true);
    assert.equal(tut.kickoffExpanded, false);
    assert.equal(getActiveSpotlight(tut, 'kickoff'), null);
    assert.equal(getKickoffWrapUpMessage(tut), null);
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
    tut.kickoffSkipped = true;
    tut.kickoffWrapUpSent = true;
    resetTutorialForRun(tut);
    assert.equal(tut.enabled, false, 'resetTutorialForRun must preserve enabled: false');
    assert.equal(tut.kickoffIndex, -1);
    assert.equal(tut.kickoffStep, -1);
    assert.equal(tut.kickoffActive, false);
    assert.equal(tut.kickoffDone, false);
    assert.equal(tut.kickoffSkipped, false);
    assert.equal(tut.kickoffExpanded, false);
    assert.equal(tut.kickoffWrapUpSent, false);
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
