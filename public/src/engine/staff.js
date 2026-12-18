/**
 * Staff Specialty Output, Corridor Transit, and Burnout / Recovery
 * Pure zero-DOM ES module matching docs/CONTRACTS.md.
 */

import { BURNOUT_WARNING_THRESHOLD, DEPARTMENTS, STANDARD_TRANSIT_SEC, clamp } from './state.js';

export function getRoomMultiplier(member, targetRoom, data) {
  const arch = data?.archetypeByRole?.get(member.role);
  if (member.role === 'generalist') {
    return arch?.homeMultiplier ?? 1.0;
  }
  const homeRoom = arch?.homeRoom ?? member.role;
  if (targetRoom === homeRoom) {
    return arch?.homeMultiplier ?? 1.5;
  }
  return arch?.awayMultiplier ?? 0.8;
}

export function getTransitDuration(member, data) {
  const arch = data?.archetypeByRole?.get(member.role);
  const sprintSpeed = arch?.sprintSpeed ?? (member.role === 'generalist' ? 1.35 : 1.0);
  return Number((STANDARD_TRANSIT_SEC / Math.max(0.5, sprintSpeed)).toFixed(2));
}

/**
 * Output tapers smoothly once burnout exceeds BURNOUT_WARNING_THRESHOLD (50%).
 * At burnout <= 50: 1.0x
 * At burnout = 100: 0.6x
 */
export function getBurnoutFactor(burnout) {
  const b = clamp(burnout, 0, 100);
  if (b <= BURNOUT_WARNING_THRESHOLD) return 1.0;
  const excess = (b - BURNOUT_WARNING_THRESHOLD) / (100 - BURNOUT_WARNING_THRESHOLD);
  return Number(clamp(1.0 - excess * 0.4, 0.6, 1.0).toFixed(2));
}

export function getEffectiveRoomOutput(state, member, roomId, data) {
  const mult = getRoomMultiplier(member, roomId, data);
  const burnoutFactor = getBurnoutFactor(member.burnout);
  return mult * burnoutFactor;
}

/**
 * Build Selection-IS-Preview room breakdown for a staff member.
 */
export function previewStaffSelection(state, staffId, data) {
  const member = state.staff.find((m) => m.id === staffId);
  if (!member) {
    return { valid: false, reason: 'Staff member not found', staffId, role: null, rooms: null };
  }

  const transitSec = getTransitDuration(member, data);
  const burnoutFactor = getBurnoutFactor(member.burnout);
  const rooms = {};

  for (const deptId of DEPARTMENTS) {
    const mult = getRoomMultiplier(member, deptId, data);
    const isHome = member.role === deptId;
    const isCurrent = !member.targetRoom && member.room === deptId;
    const hasHazard = Boolean(
      state.departments[deptId].activeHazard &&
        !state.departments[deptId].activeHazard.cleared &&
        !state.departments[deptId].activeHazard.expired
    );
    const label =
      member.role === 'generalist'
        ? `● 1.0× Flex · ${isCurrent ? 'Here' : `${transitSec.toFixed(1)}s`}`
        : isHome
          ? `✓ 1.5× Specialist · ${isCurrent ? 'Here' : `${transitSec.toFixed(1)}s`}`
          : `▲ 0.8× Cross-Trained · ${isCurrent ? 'Here' : `${transitSec.toFixed(1)}s`}`;

    rooms[deptId] = {
      multiplier: mult,
      label,
      transitSec: isCurrent ? 0 : transitSec,
      isHome,
      hasHazard,
      burnoutFactor,
      effectiveRate: Number((mult * burnoutFactor).toFixed(2)),
    };
  }

  return {
    valid: true,
    staffId: member.id,
    role: member.role,
    burnout: member.burnout,
    burnoutWarning: member.burnout > BURNOUT_WARNING_THRESHOLD,
    rooms,
  };
}

/**
 * Initiate a corridor transit move.
 */
export function dispatchStaffMove(state, staffId, targetRoom, data) {
  if (!DEPARTMENTS.includes(targetRoom)) {
    return { ok: false, code: 'INVALID_ROOM', reason: `Unknown room: ${targetRoom}` };
  }
  const member = state.staff.find((m) => m.id === staffId);
  if (!member) {
    return { ok: false, code: 'STAFF_NOT_FOUND', reason: `Unknown staff member: ${staffId}` };
  }
  if (!member.targetRoom && member.room === targetRoom) {
    return { ok: false, code: 'ALREADY_IN_ROOM', reason: `${member.name} is already in ${targetRoom}` };
  }
  if (member.targetRoom === targetRoom) {
    return { ok: false, code: 'ALREADY_EN_ROUTE', reason: `${member.name} is already en route to ${targetRoom}` };
  }

  const origin = member.targetRoom ? member.originRoom || member.room : member.room;
  member.originRoom = origin;
  member.targetRoom = targetRoom;
  member.transitProgress = 0;
  member.transitDurationSec = getTransitDuration(member, data);

  return {
    ok: true,
    event: {
      type: 'STAFF_DISPATCHED',
      staffId: member.id,
      name: member.name,
      fromRoom: origin,
      targetRoom,
      transitSec: member.transitDurationSec,
    },
  };
}

/**
 * Advance staff corridor transits and burnout/recovery on a fixed tick.
 */
export function tickStaff(state, dt) {
  const events = [];

  for (const member of state.staff) {
    if (member.targetRoom) {
      const dur = Math.max(0.2, member.transitDurationSec || STANDARD_TRANSIT_SEC);
      member.transitProgress = clamp(member.transitProgress + dt / dur, 0, 1);
      // Light fatigue during sprint
      member.burnout = clamp(member.burnout + 1.2 * dt, 0, 100);
      if (member.transitProgress >= 1) {
        const arrivedRoom = member.targetRoom;
        member.room = arrivedRoom;
        member.originRoom = null;
        member.targetRoom = null;
        member.transitProgress = 0;
        events.push({
          type: 'STAFF_ARRIVED',
          staffId: member.id,
          name: member.name,
          room: arrivedRoom,
        });
      }
      continue;
    }

    // Check if fighting an active crisis in current room
    const hazard = state.departments[member.room]?.activeHazard;
    if (hazard && !hazard.cleared && !hazard.expired) {
      // Accumulate burnout visibly during overtime crisis triage
      member.burnout = clamp(member.burnout + 2.6 * dt, 0, 100);
    } else {
      // Recover gradually in calm rooms
      member.burnout = clamp(member.burnout - 2.0 * dt, 0, 100);
    }
  }

  return events;
}

/**
 * Pick the next unique name from upgrades.staffNamePool.
 */
export function pickNextStaffName(state, data) {
  const pool = data?.upgrades?.staffNamePool || ['Devon', 'Sora', 'Elena', 'Kenji'];
  const used = new Set(state.staff.map((m) => m.name));
  for (const candidate of pool) {
    if (!used.has(candidate)) return candidate;
  }
  const base = pool[state.nextStaffSeq % pool.length];
  return `${base} ${state.nextStaffSeq}`;
}
