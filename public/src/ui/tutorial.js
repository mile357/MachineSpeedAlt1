/**
 * Diegetic CEO Tutorial & Live Coaching (tutorial.js)
 * Pure zero-DOM ES module — zero window/document/localStorage references
 * so it can be imported directly by tests/sim.test.mjs.
 */

export const KICKOFF_TUTORIAL_BEATS = [
  {
    id: 'kickoff_1',
    title: 'Welcome, CIO',
    text: 'Welcome aboard, CIO! You start FY26 with $320k cash and 2 starter Humans (Alice & Marcus). Your goal: maximize Year-End Valuation = Cash + H2 profit run-rate × Health. Room scores drive revenue, so click any person or bot to move them — an empty room bleeds -4.0/mo, and you\'ll need 1.5× in 🔥 Surges!',
  },
  {
    id: 'kickoff_2',
    title: 'HR Office · Humans',
    text: 'Click the HR Office (top-left) to hire Humans. Staff every room so no score bleeds -4.0/mo. Humans grow +0.08×/mo in their active room and are the ONLY ones who can build upgrades — but crisis burnout at 100% triggers a resignation!',
  },
  {
    id: 'kickoff_3',
    title: 'AI Lab · AI Bots',
    text: 'Click the AI Lab (top-right) to spin up AI Bots. They fill rooms fast with burnout-free output to lift room scores, but they cannot build upgrades, drag Security down every month, and drift in skill each quarter.',
  },
  {
    id: 'kickoff_4',
    title: 'Upgrades & Launch',
    text: 'Click any of the 4 operating rooms now (or at Quarterly Reviews) to queue an upgrade — it builds at Human speed and unlocks ✦ Blue Options for crises. When you\'re ready to start Q1, click ▶ 1x or ▶▶ 2x below!',
  },
];

export const TUTORIAL_COACHING = {
  firstIncident(title) {
    const label = title ? ` "${title}"` : '';
    return `Heads up — our first Red Alert${label} just landed! I auto-paused the clock so its 20s countdown is frozen while you read. Click the red alert card below to weigh the dilemmas (or trigger a ✦ Blue Option if unlocked). Ignoring an alert triggers an escalated hit!`;
  },
  firstPoaching(title) {
    const label = title ? ` (${title})` : '';
    return `Rival poaching alert${label}! Competitors target your highest-skill Humans. I auto-paused the clock — click the red alert card below to inspect their Target Profile Card and pick a bonus, raise, or let them walk. Ignoring it causes an abrupt -4 room-score walkout!`;
  },
  firstReview(nextQuarter) {
    return `Q${nextQuarter} planning is open! Click any of the 4 operating rooms to pick an upgrade. Only Humans build upgrades (stacking more builds faster; AI Bots don't help), active room crises pause builds, and unfinished builds carry over. Press ▶ 1x or ▶▶ 2x when you're ready!`;
  },
  laterReview(nextQuarter) {
    return `Q${nextQuarter} is up next — check any open operating rooms to queue fresh upgrades before pressing ▶ 1x or ▶▶ 2x!`;
  },
};

/**
 * Create mutable tutorial progress state.
 * @param {{ enabled?: boolean }} [options]
 */
export function createTutorialState({ enabled = true } = {}) {
  return {
    enabled: Boolean(enabled),
    kickoffIndex: -1,
    kickoffDone: false,
    kickoffExpanded: false,
    seenFirstIncident: false,
    seenFirstPoaching: false,
    seenFirstReview: false,
    lastReviewQuarterCoached: 0,
    autoPauseReason: null,
  };
}

/**
 * Reset per-run tutorial progress flags while preserving enabled unless overridden.
 * @param {object} tut
 * @param {{ enabled?: boolean }} [options]
 */
export function resetTutorialForRun(tut, { enabled } = {}) {
  if (typeof enabled === 'boolean') {
    tut.enabled = enabled;
  }
  tut.kickoffIndex = -1;
  tut.kickoffDone = false;
  tut.kickoffExpanded = false;
  tut.seenFirstIncident = false;
  tut.seenFirstPoaching = false;
  tut.seenFirstReview = false;
  tut.lastReviewQuarterCoached = 0;
  tut.autoPauseReason = null;
  return tut;
}

function makeKickoffMessage(index) {
  return {
    sender: 'CEO',
    senderKind: 'ceo',
    isTutorial: true,
    tone: 'tutorial',
    badge: `${index + 1}/${KICKOFF_TUTORIAL_BEATS.length}`,
    text: KICKOFF_TUTORIAL_BEATS[index].text,
  };
}

/**
 * Start the 4-beat kickoff tutorial if enabled.
 * @param {object} tut
 */
export function startKickoffTutorial(tut) {
  if (!tut.enabled) {
    tut.kickoffDone = true;
    tut.kickoffExpanded = false;
    return null;
  }
  tut.kickoffIndex = 0;
  tut.kickoffDone = false;
  tut.kickoffExpanded = true;
  return makeKickoffMessage(0);
}

/**
 * Advance to the next kickoff tutorial beat, or mark done while keeping tips expanded.
 * @param {object} tut
 */
export function advanceKickoffTutorial(tut) {
  if (!tut.enabled || tut.kickoffDone || tut.kickoffIndex < 0) {
    return { done: true, message: null };
  }
  if (tut.kickoffIndex + 1 < KICKOFF_TUTORIAL_BEATS.length) {
    tut.kickoffIndex += 1;
    return { done: false, message: makeKickoffMessage(tut.kickoffIndex) };
  }
  tut.kickoffDone = true;
  tut.kickoffExpanded = true;
  return { done: true, message: null };
}

/**
 * Skip and collapse the kickoff tutorial.
 * @param {object} tut
 */
export function skipKickoffTutorial(tut) {
  tut.kickoffDone = true;
  tut.kickoffExpanded = false;
  return tut;
}

/**
 * Re-enable and restart the kickoff tutorial from beat 0.
 * @param {object} tut
 */
export function replayKickoffTutorial(tut) {
  tut.enabled = true;
  tut.kickoffIndex = 0;
  tut.kickoffDone = false;
  tut.kickoffExpanded = true;
  return makeKickoffMessage(0);
}

/**
 * Get the active kickoff prompt UI state, or null if no kickoff prompt should show.
 * @param {object} tut
 * @param {string} phase
 */
export function getKickoffPromptState(tut, phase) {
  if (phase !== 'kickoff' || !tut?.enabled || tut.kickoffDone || tut.kickoffIndex < 0) {
    return null;
  }
  const total = KICKOFF_TUTORIAL_BEATS.length;
  const step = tut.kickoffIndex + 1;
  const isLast = tut.kickoffIndex >= total - 1;
  return {
    step,
    total,
    isLast,
    primaryLabel: isLast ? 'Got it · Ready to Plan' : `Got it (${step}/${total}) →`,
  };
}

/**
 * Return one-time CEO coaching + auto-pause instruction for first incident or first poaching alert.
 * @param {object} tut
 * @param {object} alertEvent
 */
export function getAlertCoaching(tut, alertEvent) {
  if (!tut?.enabled || !alertEvent) return null;
  const isPoaching = alertEvent.kind === 'poaching';
  if (isPoaching) {
    if (tut.seenFirstPoaching) return null;
    tut.seenFirstPoaching = true;
    tut.autoPauseReason = 'first_poaching';
    return {
      shouldPause: true,
      reason: 'first_poaching',
      message: {
        sender: 'CEO',
        senderKind: 'ceo',
        isTutorial: true,
        tone: 'tutorial',
        badge: 'POACHING TIP',
        text: TUTORIAL_COACHING.firstPoaching(alertEvent.title),
      },
    };
  }
  if (tut.seenFirstIncident) return null;
  tut.seenFirstIncident = true;
  tut.autoPauseReason = 'first_incident';
  return {
    shouldPause: true,
    reason: 'first_incident',
    message: {
      sender: 'CEO',
      senderKind: 'ceo',
      isTutorial: true,
      tone: 'tutorial',
      badge: 'ALERT TIP',
      text: TUTORIAL_COACHING.firstIncident(alertEvent.title),
    },
  };
}

/**
 * Return CEO upgrade-planning coaching message once per quarterly review window.
 * @param {object} tut
 * @param {number} nextQuarter
 */
export function getQuarterlyReviewCoaching(tut, nextQuarter) {
  if (!tut?.enabled) return null;
  if (tut.lastReviewQuarterCoached === nextQuarter) return null;
  tut.lastReviewQuarterCoached = nextQuarter;
  if (!tut.seenFirstReview) {
    tut.seenFirstReview = true;
    return {
      sender: 'CEO',
      senderKind: 'ceo',
      isTutorial: true,
      tone: 'tutorial',
      badge: 'UPGRADE TIP',
      text: TUTORIAL_COACHING.firstReview(nextQuarter),
    };
  }
  return {
    sender: 'CEO',
    senderKind: 'ceo',
    isTutorial: true,
    tone: 'tutorial',
    badge: `Q${nextQuarter} TIP`,
    text: TUTORIAL_COACHING.laterReview(nextQuarter),
  };
}
