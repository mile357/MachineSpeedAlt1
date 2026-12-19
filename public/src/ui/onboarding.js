/**
 * 3-Minute Self-Teaching Onboarding Nudges (onboarding.js)
 * Shows AT MOST ONE playful, self-retiring speech-bubble cue inside the office during live play.
 */

export function resolveActiveCue(state) {
  if (!state) return null;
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

  // Guided first incident move
  if (!flags.firstMove && anyHazardActive(state) && (state.phase === 'tactical_pause' || state.phase === 'running')) {
    const hazardRoom = firstHazardRoom(state) || 'sec';
    const label = hazardRoom === 'sec' ? 'Security' : hazardRoom === 'dev' ? 'Product / Dev' : hazardRoom === 'infra' ? 'Servers' : 'Help Desk';
    return {
      id: 'firstMove',
      room: hazardRoom,
      text: `Tap a person or bot → Tap ${label}, then ▶ Deploy`
    };
  }

  return null;
}

function anyHazardActive(state) {
  return Object.values(state.departments || {}).some((d) => d && d.activeHazard);
}

function firstHazardRoom(state) {
  for (const [id, d] of Object.entries(state.departments || {})) {
    if (d && d.activeHazard) return id;
  }
  return null;
}
