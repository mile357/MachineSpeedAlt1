/**
 * Zero-Modal First-60-Second Guided Ignition (onboarding.js)
 * Shows AT MOST ONE ephemeral, self-retiring inline cue anchored to a room.
 * Retires permanently once each corresponding onboarding action is performed.
 */

const CUE_DEFS = {
  firstSpend: {
    room: 'dev',
    text: 'Launch AI Pets: toggle Cloud GPUs or Hire 1 Dev to start FY26'
  },
  firstMove: {
    room: 'sec',
    text: 'Tap specialist chip → Tap Security room, then tap ▶ Deploy'
  },
  firstIdleNudge: {
    room: null, // Dynamically anchored to the room with idle OpEx
    text: 'Idle Elastic OpEx draining margin — tap switch to pause'
  }
};

/**
 * Determine the single active onboarding cue (if any).
 * Returns { id, room, text } or null.
 */
export function resolveActiveCue(state) {
  if (!state) return null;
  const flags = state.onboardingFlags || {};

  // Do not show room cues during full-screen overlays
  if (state.phase === 'title' || state.phase === 'incident_call' || state.phase === 'quarterly_review' || state.phase === 'victory' || state.phase === 'defeat') {
    return null;
  }

  // Cue 1: Month 1 launch action (before first spend/toggle/hire)
  if (!flags.firstSpend && state.month === 1 && !anyHazardActive(state)) {
    return { id: 'firstSpend', room: CUE_DEFS.firstSpend.room, text: CUE_DEFS.firstSpend.text };
  }

  // Cue 2: First guided incident tactical move
  if (!flags.firstMove && anyHazardActive(state) && (state.phase === 'tactical_pause' || state.phase === 'running')) {
    const hazardRoom = firstHazardRoom(state) || 'sec';
    const roomLabel = hazardRoom === 'sec' ? 'Security' : hazardRoom === 'dev' ? 'Product / Dev' : hazardRoom === 'infra' ? 'Platform / Infra' : 'Help Desk / CX';
    return {
      id: 'firstMove',
      room: hazardRoom,
      text: `Tap a specialist chip → Tap ${roomLabel}, then ▶ Deploy`
    };
  }

  // Cue 3: First Idle OpEx nudge
  if (!flags.firstIdleNudge) {
    const idleRoom = firstIdleOpexRoom(state);
    if (idleRoom) {
      return { id: 'firstIdleNudge', room: idleRoom, text: CUE_DEFS.firstIdleNudge.text };
    }
  }

  return null;
}

function anyHazardActive(state) {
  if (!state.departments) return false;
  return Object.values(state.departments).some((d) => d && d.activeHazard);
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
