/**
 * 3-Minute Self-Teaching Onboarding Nudges (onboarding.js)
 * Shows AT MOST ONE playful, self-retiring speech-bubble cue inside the office during live play.
 */

export function resolveActiveCue(state, options = {}) {
  if (!state || (options && options.tutorialEnabled === false)) return null;
  const flags = state.onboardingFlags || {};

  if (
    state.phase === 'title' ||
    state.phase === 'kickoff' ||
    state.phase === 'incident_call' ||
    state.phase === 'quarterly_review' ||
    state.phase === 'victory' ||
    state.phase === 'defeat'
  ) {
    return null;
  }

  // Guided first active event move
  if (!flags.firstMove && anyEventActive(state) && state.phase === 'running') {
    const eventRoom = firstEventRoom(state) || 'sec';
    const label = eventRoom === 'sec' ? 'Security' : eventRoom === 'dev' ? 'Product / Dev' : eventRoom === 'infra' ? 'Servers' : 'Help Desk';
    return {
      id: 'firstMove',
      room: eventRoom,
      text: `Tap a person or bot → Tap ${label} to clear event faster`
    };
  }

  return null;
}

function anyEventActive(state) {
  return Object.values(state.departments || {}).some((d) => d && d.activeEvent);
}

function firstEventRoom(state) {
  for (const [id, d] of Object.entries(state.departments || {})) {
    if (d && d.activeEvent) return id;
  }
  return null;
}
