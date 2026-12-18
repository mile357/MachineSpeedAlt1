/**
 * 3-Minute Self-Teaching Onboarding Nudges (onboarding.js)
 * Shows AT MOST ONE playful, self-retiring speech-bubble cue inside the office.
 */

export function resolveActiveCue(state) {
  if (!state) return null;
  const flags = state.onboardingFlags || {};

  if (state.phase === 'title' || state.phase === 'incident_call' || state.phase === 'quarterly_review' || state.phase === 'victory' || state.phase === 'defeat') {
    return null;
  }

  // Step 1: First action in Month 1 (visit HR, AI Lab, or open Tech Tree)
  if (!flags.firstSpend && state.month === 1 && !anyHazardActive(state)) {
    return {
      id: 'firstSpend',
      room: 'dev',
      text: '👋 Click HR to hire, AI Lab for bots, or 🔧 Tech Tree!'
    };
  }

  // Step 2: Guided first incident move
  if (!flags.firstMove && anyHazardActive(state) && (state.phase === 'tactical_pause' || state.phase === 'running')) {
    const hazardRoom = firstHazardRoom(state) || 'sec';
    const label = hazardRoom === 'sec' ? 'Security' : hazardRoom === 'dev' ? 'Product / Dev' : hazardRoom === 'infra' ? 'Servers' : 'Help Desk';
    return {
      id: 'firstMove',
      room: hazardRoom,
      text: `Tap a person or bot → Tap ${label}, then ▶ Deploy`
    };
  }

  // Step 3: Idle Elastic Boost nudge
  if (!flags.firstIdleNudge) {
    const idleRoom = firstIdleOpexRoom(state);
    if (idleRoom) {
      return {
        id: 'firstIdleNudge',
        room: idleRoom,
        text: 'Cloud Boost idle — open 🔧 Tech Tree to pause'
      };
    }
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

function firstIdleOpexRoom(state) {
  for (const [id, d] of Object.entries(state.departments || {})) {
    if (d && d.elasticOpexActive && (d.idleWarning || d.elasticIdleSeconds >= 10)) {
      return id;
    }
  }
  return null;
}
