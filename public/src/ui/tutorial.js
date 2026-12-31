/**
 * Diegetic CEO Spotlight Tour & Live Coaching (tutorial.js)
 * Pure zero-DOM ES module — zero forbidden browser/time/random globals
 * so it can be imported directly by tests/tutorial.test.mjs.
 */

export const KICKOFF_TUTORIAL_BEATS = [
  {
    id: 'kickoff_1',
    stepNum: 1,
    totalSteps: 5,
    badge: '1/5 · Your Goal',
    title: 'Welcome aboard, CIO',
    lead: '$320k cash, 4 depts (2 start empty). Staff at 1.0× to hold steady.',
    bullets: [
      { icon: '●', tone: 'neutral', text: 'Break-even: ≥1.0× grows a dept, <1.0× slips (1.5× during Surges)' },
      { icon: '●', tone: 'emerald', text: 'Win: Max Cash + H2 Profit × Health (Security <40% or Uptime <80% hurts Customers; Security <20% drains Cash)' },
      { icon: '▲', tone: 'crimson', text: 'Early Loss: Cash below -$50k or 0% Customers' },
    ],
    nextLabel: 'Next: People →',
    spotlights: {
      svg: ['dev', 'sec', 'infra', 'cx'],
      sidebar: ['treasury', 'vitals'],
      cardPos: 'top',
    },
    sender: 'CEO',
    senderKind: 'ceo',
    isTutorial: true,
    tone: 'tutorial',
    text: '$320k cash, 4 depts (2 start empty). Break-even: ≥1.0× grows a dept, <1.0× slips (1.5× during Surges). Win: Max Cash + H2 Profit × Health (Security <40% or Uptime <80% hurts Customers; Security <20% drains Cash). Early Loss: Cash below -$50k or 0% Customers.',
  },
  {
    id: 'kickoff_2',
    stepNum: 2,
    totalSteps: 5,
    badge: '2/5 · People',
    title: 'Hire People in HR Office',
    lead: 'Your steady builders — Alice & Marcus already cover 2 departments.',
    bullets: [
      { icon: '✓', tone: 'emerald', text: 'Grow stronger every month (+0.08×/mo)' },
      { icon: '✓', tone: 'emerald', text: 'Only ones who build Department Upgrades' },
      { icon: '⚠', tone: 'amber', text: 'Cost more · can burn out or get poached' },
    ],
    nextLabel: 'Next: AI Bots →',
    spotlights: {
      svg: ['hr'],
      sidebar: [],
      cardPos: 'bottom',
    },
    sender: 'CEO',
    senderKind: 'ceo',
    isTutorial: true,
    tone: 'tutorial',
    text: 'Your steady builders — Alice & Marcus already cover 2 departments. Grow stronger every month (+0.08×/mo). Only ones who build Department Upgrades. Cost more · can burn out or get poached.',
  },
  {
    id: 'kickoff_3',
    stepNum: 3,
    totalSteps: 5,
    badge: '3/5 · AI Bots',
    title: 'Deploy AI Bots in AI Lab',
    lead: 'Fast, tireless backup to fill gaps — with real trade-offs.',
    bullets: [
      { icon: '✓', tone: 'emerald', text: 'Cheaper & instant · zero burnout or poaching' },
      { icon: '⚠', tone: 'amber', text: 'Add monthly Security drag · drift quarterly' },
      { icon: '⚠', tone: 'amber', text: "Can't build Upgrades (People only)" },
    ],
    nextLabel: 'Next: Upgrades →',
    spotlights: {
      svg: ['ai_lab'],
      sidebar: [],
      cardPos: 'bottom',
    },
    sender: 'CEO',
    senderKind: 'ceo',
    isTutorial: true,
    tone: 'tutorial',
    text: "Fast, tireless backup to fill gaps — with real trade-offs. Cheaper & instant · zero burnout or poaching. Add monthly Security drag · drift quarterly. Can't build Upgrades (People only).",
  },
  {
    id: 'kickoff_4',
    stepNum: 4,
    totalSteps: 5,
    badge: '4/5 · Upgrades',
    title: 'Start Department Upgrades',
    lead: 'Click + Upgrade on any department to invest in lasting power.',
    bullets: [
      { icon: '✓', tone: 'emerald', text: 'Boost scores, revenue & crisis ✦ Blue Options' },
      { icon: '●', tone: 'cobalt', text: 'Built by People (~1 quarter at 1.0×; crises pause builds)' },
      { icon: '●', tone: 'neutral', text: 'Unfinished upgrades carry over into next quarter' },
    ],
    nextLabel: 'Next: Timing →',
    spotlights: {
      svg: ['upgrades'],
      sidebar: [],
      cardPos: 'top',
    },
    sender: 'CEO',
    senderKind: 'ceo',
    isTutorial: true,
    tone: 'tutorial',
    text: 'Click + Upgrade on any department to invest in lasting power. Boost scores, revenue & crisis ✦ Blue Options. Built by People (~1 quarter at 1.0×; crises pause builds). Unfinished upgrades carry over into next quarter.',
  },
  {
    id: 'kickoff_5',
    stepNum: 5,
    totalSteps: 5,
    badge: '5/5 · Timing',
    title: 'Know the Timing Rule',
    lead: 'What you can do anytime vs. only between quarters:',
    bullets: [
      { icon: '●', tone: 'emerald', text: 'Anytime: Hire People, deploy AI Bots, move staff' },
      { icon: '◆', tone: 'cobalt', text: 'Kickoff & Quarterly Reviews only: Start new Upgrades' },
      { icon: '●', tone: 'neutral', text: 'Ready? Press ▶ 1x or ▶▶ 2x to launch Q1' },
    ],
    nextLabel: 'Start Planning',
    spotlights: {
      svg: [],
      sidebar: ['speed'],
      cardPos: 'center',
    },
    sender: 'CEO',
    senderKind: 'ceo',
    isTutorial: true,
    tone: 'tutorial',
    text: 'What you can do anytime vs. only between quarters: Anytime: Hire People, deploy AI Bots, move staff. Kickoff & Quarterly Reviews only: Start new Upgrades. Ready? Press ▶ 1x or ▶▶ 2x to launch Q1.',
  },
];

export const TUTORIAL_COACHING = {
  firstIncident(title) {
    const label = title ? ` "${title}"` : '';
    return `Red Alert${label}! Clock auto-paused — click the red alert card below within 20s to respond. Ignoring triggers worst-case impact.`;
  },
  firstPoaching(title) {
    const label = title ? ` (${title})` : '';
    return `Poaching alert${label}! Clock auto-paused — click the red alert card below Team Chat to match the offer or let them walk (-4 dept score if ignored).`;
  },
  firstReview(nextQuarter) {
    return `Q${nextQuarter} planning is open! Queue Upgrades on your open departments (People build them; AI Bots don't; crises pause builds), then press ▶ 1x / 2x.`;
  },
  laterReview(nextQuarter) {
    return `Q${nextQuarter} planning is open — queue any open department Upgrades before pressing ▶ 1x / 2x.`;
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
    kickoffStep: -1,
    kickoffActive: false,
    kickoffDone: false,
    kickoffSkipped: false,
    kickoffExpanded: false,
    kickoffWrapUpSent: false,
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
  tut.kickoffStep = -1;
  tut.kickoffActive = false;
  tut.kickoffDone = false;
  tut.kickoffSkipped = false;
  tut.kickoffExpanded = false;
  tut.kickoffWrapUpSent = false;
  tut.seenFirstIncident = false;
  tut.seenFirstPoaching = false;
  tut.seenFirstReview = false;
  tut.lastReviewQuarterCoached = 0;
  tut.autoPauseReason = null;
  return tut;
}

function makeKickoffMessage(index) {
  const beat = KICKOFF_TUTORIAL_BEATS[index];
  return {
    id: beat.id,
    stepNum: beat.stepNum,
    totalSteps: beat.totalSteps,
    sender: 'CEO',
    senderKind: 'ceo',
    isTutorial: true,
    tone: 'tutorial',
    badge: beat.badge,
    title: beat.title,
    lead: beat.lead,
    bullets: beat.bullets,
    nextLabel: beat.nextLabel,
    spotlights: beat.spotlights,
    text: beat.text,
  };
}

/**
 * Start the 5-beat kickoff CEO Spotlight Tour if enabled.
 * @param {object} tut
 */
export function startKickoffTutorial(tut) {
  if (!tut.enabled) {
    tut.kickoffActive = false;
    tut.kickoffDone = true;
    tut.kickoffSkipped = false;
    tut.kickoffExpanded = false;
    return null;
  }
  tut.kickoffIndex = 0;
  tut.kickoffStep = 0;
  tut.kickoffActive = true;
  tut.kickoffDone = false;
  tut.kickoffSkipped = false;
  tut.kickoffExpanded = false;
  tut.kickoffWrapUpSent = false;
  return makeKickoffMessage(0);
}

/**
 * Advance to the next kickoff tutorial beat, or mark the spotlight tour done.
 * @param {object} tut
 */
export function advanceKickoffTutorial(tut) {
  if (!tut?.enabled || !tut.kickoffActive || tut.kickoffDone || tut.kickoffSkipped || tut.kickoffStep < 0) {
    return { done: true, message: null };
  }
  if (tut.kickoffStep + 1 < KICKOFF_TUTORIAL_BEATS.length) {
    tut.kickoffStep += 1;
    tut.kickoffIndex = tut.kickoffStep;
    return { done: false, message: makeKickoffMessage(tut.kickoffStep) };
  }
  tut.kickoffActive = false;
  tut.kickoffDone = true;
  tut.kickoffExpanded = false;
  return { done: true, message: null };
}

/**
 * Step backward 1 beat in the kickoff spotlight tour (silent, no chime).
 * @param {object} tut
 */
export function stepBackKickoffTutorial(tut) {
  if (!tut?.enabled || !tut.kickoffActive || tut.kickoffDone || tut.kickoffSkipped || tut.kickoffStep <= 0) {
    return null;
  }
  tut.kickoffStep -= 1;
  tut.kickoffIndex = tut.kickoffStep;
  return { beat: KICKOFF_TUTORIAL_BEATS[tut.kickoffStep], chime: false };
}

/**
 * Skip and dismiss the kickoff spotlight tour.
 * @param {object} tut
 */
export function skipKickoffTutorial(tut) {
  tut.kickoffActive = false;
  tut.kickoffDone = true;
  tut.kickoffSkipped = true;
  tut.kickoffExpanded = false;
  return tut;
}

/**
 * Re-enable and restart the kickoff spotlight tour from beat 0.
 * @param {object} tut
 */
export function replayKickoffTutorial(tut) {
  tut.enabled = true;
  tut.kickoffIndex = 0;
  tut.kickoffStep = 0;
  tut.kickoffActive = true;
  tut.kickoffDone = false;
  tut.kickoffSkipped = false;
  tut.kickoffExpanded = false;
  return makeKickoffMessage(0);
}

/**
 * Return the active CEO Spotlight Tour overlay descriptor, or null if inactive.
 * @param {object} tut
 * @param {string} phase
 */
export function getActiveSpotlight(tut, phase) {
  if (
    !tut ||
    !tut.enabled ||
    phase !== 'kickoff' ||
    !tut.kickoffActive ||
    tut.kickoffDone ||
    tut.kickoffSkipped
  ) {
    return null;
  }
  const totalSteps = KICKOFF_TUTORIAL_BEATS.length;
  const stepIndex = tut.kickoffStep;
  if (typeof stepIndex !== 'number' || stepIndex < 0 || stepIndex >= totalSteps) {
    return null;
  }
  const beat = KICKOFF_TUTORIAL_BEATS[stepIndex];
  return {
    beat,
    stepIndex,
    stepNum: beat.stepNum,
    totalSteps,
    canBack: stepIndex > 0,
    isLast: stepIndex >= totalSteps - 1,
    spotlights: beat.spotlights,
  };
}

/**
 * Return a single concise CEO Team Chat cheat-sheet message after finishing or skipping
 * the spotlight tour (deduplicated via tut.kickoffWrapUpSent).
 * @param {object} tut
 */
export function getKickoffWrapUpMessage(tut) {
  if (!tut || !tut.enabled || tut.kickoffWrapUpSent) return null;
  tut.kickoffWrapUpSent = true;
  return {
    id: 'ceo_kickoff_wrapup',
    sender: 'CEO',
    senderKind: 'ceo',
    isTutorial: true,
    tone: 'tutorial',
    badge: 'CEO',
    month: 1,
    text: 'FY26 is yours! Hire & move anytime, queue Upgrades before starting Q1, and press ▶ 1x / 2x when ready. (💬 CEO Tips replays this tour.)',
  };
}

/**
 * Get the active kickoff prompt UI state, or null if no kickoff prompt should show.
 * Team Chat never expands during kickoff so the sidebar keeps stable coordinates,
 * and the inline reply bar stays hidden while the Spotlight overlay handles stepping.
 * @param {object} tut
 * @param {string} phase
 */
export function getKickoffPromptState(tut, phase) {
  const spotlight = getActiveSpotlight(tut, phase);
  if (!spotlight) {
    return null;
  }
  return {
    step: spotlight.stepNum,
    total: spotlight.totalSteps,
    isLast: spotlight.isLast,
    primaryLabel: spotlight.beat.nextLabel,
    expandTeamChat: false,
    showReplyBar: false,
    showSpotlight: true,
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
