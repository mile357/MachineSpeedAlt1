/**
 * Staff & AI Agent Output, Corridor Transit, Human Skill Growth, and Burnout
 * Pure zero-DOM ES module matching docs/CONTRACTS.md (Gameplay Refinements Iteration 3).
 */

import {
  BURNOUT_WARNING_THRESHOLD,
  DEPARTMENTS,
  HUMAN_SKILL_GROWTH_PER_MONTH,
  MONTH_DURATION_SEC,
  ROOM_CAPACITY,
  ROOM_CHAT_LABEL,
  SKILL_MAX,
  SKILL_MIN,
  STANDARD_TRANSIT_SEC,
  TRANSIT_BURNOUT_CAP,
  clamp,
  findFirstFreeStation,
  getRoomHeadcount,
  pushMemo,
  round2,
  roundMoney,
} from './state.js';

const ROOM_TRAIT_KEY = {
  dev: 'productQuality',
  sec: 'securityPosture',
  infra: 'systemUptime',
  cx: 'customerTrust',
};

export function getRoomMultiplier(unit, targetRoom, data) {
  if (unit.kind === 'agent') {
    return clamp(unit.skill ?? 1.0, SKILL_MIN, SKILL_MAX);
  }
  if (unit.skills && typeof unit.skills[targetRoom] === 'number') {
    return clamp(unit.skills[targetRoom], SKILL_MIN, SKILL_MAX);
  }
  const arch = data?.archetypeByRole?.get(unit.role);
  if (unit.role === 'generalist') {
    return arch?.homeMultiplier ?? 0.62;
  }
  const homeRoom = arch?.homeRoom ?? unit.role;
  if (targetRoom === homeRoom) {
    return arch?.homeMultiplier ?? 0.76;
  }
  return arch?.awayMultiplier ?? 0.42;
}

export function getTransitDuration(unit, data) {
  if (unit.kind === 'agent') {
    const model = data?.agentById?.get(unit.modelId);
    const sprintSpeed = model?.sprintSpeed ?? 1.35;
    return round2(STANDARD_TRANSIT_SEC / Math.max(0.5, sprintSpeed));
  }
  const arch = data?.archetypeByRole?.get(unit.role);
  const sprintSpeed = arch?.sprintSpeed ?? (unit.role === 'generalist' ? 1.35 : 1.0);
  return round2(STANDARD_TRANSIT_SEC / Math.max(0.5, sprintSpeed));
}

/**
 * Output tapers smoothly once human burnout exceeds BURNOUT_WARNING_THRESHOLD (50%).
 * AI Agents never suffer burnout (always 1.0).
 */
export function getBurnoutFactor(burnout, kind = 'human') {
  if (kind === 'agent') return 1.0;
  const b = clamp(burnout, 0, 100);
  if (b <= BURNOUT_WARNING_THRESHOLD) return 1.0;
  const excess = (b - BURNOUT_WARNING_THRESHOLD) / (100 - BURNOUT_WARNING_THRESHOLD);
  return round2(clamp(1.0 - excess * 0.4, 0.6, 1.0));
}

export function getEffectiveRoomOutput(state, unit, roomId, data) {
  const mult = getRoomMultiplier(unit, roomId, data);
  const burnoutFactor = getBurnoutFactor(unit.burnout, unit.kind);
  return mult * burnoutFactor;
}

/**
 * Build Selection-IS-Preview room breakdown for a Human or AI Agent.
 */
export function previewStaffSelection(state, staffId, data) {
  const unit = state.staff.find((m) => m.id === staffId);
  if (!unit) {
    return { valid: false, reason: 'Unit not found', staffId, kind: null, role: null, rooms: null };
  }

  const isAgent = unit.kind === 'agent';
  const transitSec = getTransitDuration(unit, data);
  const burnoutFactor = getBurnoutFactor(unit.burnout, unit.kind);
  const rooms = {};

  for (const deptId of DEPARTMENTS) {
    const mult = round2(getRoomMultiplier(unit, deptId, data));
    const isHome = !isAgent && (unit.role === deptId || mult >= 0.70);
    const isCurrent = !unit.targetRoom && unit.room === deptId;
    const isQueuedTarget = unit.targetRoom === deptId;
    const isOriginRoom = Boolean(unit.targetRoom) && (unit.originRoom || unit.room) === deptId;
    const occupancy = getRoomHeadcount(state, deptId);
    const isFull = occupancy >= ROOM_CAPACITY;
    const hasActiveEvent = Boolean(state.departments[deptId].activeEvent);
    const slotTag = isAgent ? 'Trait only' : '+Build Speed';
    const instantWindow = state.phase === 'kickoff' || state.phase === 'quarterly_review';
    const timeTag = isCurrent
      ? 'Here'
      : isQueuedTarget
        ? 'Queued'
        : isFull && !isOriginRoom
          ? `Full (${ROOM_CAPACITY}/${ROOM_CAPACITY})`
          : instantWindow
            ? 'Instant'
            : `${transitSec.toFixed(1)}s`;
    const prefix = isAgent ? '🤖' : mult >= 1.25 ? '✓' : mult >= 1.0 ? '●' : '▲';
    const label = `${prefix} ${mult.toFixed(2)}× · ${slotTag} · ${timeTag}`;

    rooms[deptId] = {
      multiplier: mult,
      label,
      transitSec: isCurrent || isQueuedTarget || instantWindow ? 0 : transitSec,
      isHome,
      isCurrent,
      isQueuedTarget,
      isOriginRoom,
      occupancy,
      capacity: ROOM_CAPACITY,
      isFull,
      hasHazard: hasActiveEvent,
      hasActiveEvent,
      burnoutFactor,
      effectiveRate: round2(mult * burnoutFactor),
      unlocksDeploySlot: !isAgent,
    };
  }

  return {
    valid: true,
    staffId: unit.id,
    kind: unit.kind,
    role: unit.role || 'agent',
    burnout: unit.burnout || 0,
    burnoutWarning: !isAgent && unit.burnout > BURNOUT_WARNING_THRESHOLD,
    rooms,
  };
}

/**
 * Initiate a corridor transit move (instant during kickoff/quarterly_review planning).
 */
export function dispatchStaffMove(state, staffId, targetRoom, data) {
  if (!DEPARTMENTS.includes(targetRoom)) {
    return { ok: false, code: 'INVALID_ROOM', reason: `Unknown room: ${targetRoom}` };
  }
  const unit = state.staff.find((m) => m.id === staffId);
  if (!unit) {
    return { ok: false, code: 'STAFF_NOT_FOUND', reason: `Unknown unit: ${staffId}` };
  }
  if (!unit.targetRoom && unit.room === targetRoom) {
    return { ok: false, code: 'ALREADY_IN_ROOM', reason: `${unit.name} is already in ${targetRoom}` };
  }
  if (unit.targetRoom === targetRoom) {
    return { ok: false, code: 'ALREADY_EN_ROUTE', reason: `${unit.name} is already en route to ${targetRoom}` };
  }

  const origin = unit.targetRoom ? unit.originRoom || unit.room : unit.room;

  // Cancel (if queued at door) or reverse (if mid-hallway) back to origin operating room
  if (unit.targetRoom && targetRoom === origin && DEPARTMENTS.includes(targetRoom)) {
    const slot = findFirstFreeStation(state, targetRoom, unit.originStationIndex, unit.id);
    if (slot === -1) {
      return {
        ok: false,
        code: 'ROOM_FULL',
        reason: `${targetRoom.toUpperCase()} is full (${ROOM_CAPACITY}/${ROOM_CAPACITY} stations)`,
      };
    }

    if ((unit.transitProgress || 0) <= 0) {
      unit.room = targetRoom;
      unit.stationIndex = slot;
      unit.originRoom = null;
      unit.originStationIndex = null;
      unit.targetRoom = null;
      unit.targetStationIndex = null;
      unit.transitProgress = 0;
      unit.queuedWhilePaused = false;
      unit.departedFromDoor = false;
      const restoreLabel = ROOM_CHAT_LABEL[targetRoom] || targetRoom;
      pushMemo(
        state,
        unit.kind === 'agent'
          ? `Move cancelled. Holding ${restoreLabel}.`
          : `Never mind, staying put in ${restoreLabel}!`,
        'info',
        { sender: unit.name, senderKind: unit.kind }
      );
      return {
        ok: true,
        event: {
          type: 'STAFF_MOVE_CANCELLED',
          staffId: unit.id,
          kind: unit.kind,
          name: unit.name,
          room: targetRoom,
        },
      };
    }

    const prevTarget = unit.targetRoom;
    const prevTargetSlot = unit.targetStationIndex ?? null;
    unit.originRoom = prevTarget;
    unit.originStationIndex = prevTargetSlot;
    unit.targetRoom = targetRoom;
    unit.targetStationIndex = slot;
    unit.transitProgress = clamp(1 - unit.transitProgress, 0, 1);
    unit.queuedWhilePaused = false;
    unit.departedFromDoor = false;

    const reverseLabel = ROOM_CHAT_LABEL[targetRoom] || targetRoom;
    pushMemo(
      state,
      unit.kind === 'agent'
        ? `Rolling over to ${reverseLabel}.`
        : `Heading over to ${reverseLabel}!`,
      'info',
      { sender: unit.name, senderKind: unit.kind }
    );

    return {
      ok: true,
      event: {
        type: 'STAFF_DISPATCHED',
        staffId: unit.id,
        kind: unit.kind,
        name: unit.name,
        fromRoom: prevTarget,
        targetRoom,
        transitSec: unit.transitDurationSec,
        queuedWhilePaused: false,
        targetStationIndex: slot,
      },
    };
  }

  // Normal move or redirect
  const slot = findFirstFreeStation(state, targetRoom, null, unit.id);
  if (slot === -1) {
    return {
      ok: false,
      code: 'ROOM_FULL',
      reason: `${targetRoom.toUpperCase()} is full (${ROOM_CAPACITY}/${ROOM_CAPACITY} stations)`,
    };
  }

  if (state.phase === 'kickoff' || state.phase === 'quarterly_review') {
    unit.room = targetRoom;
    unit.stationIndex = slot;
    unit.originRoom = null;
    unit.originStationIndex = null;
    unit.targetRoom = null;
    unit.targetStationIndex = null;
    unit.transitProgress = 0;
    unit.queuedWhilePaused = false;
    unit.departedFromDoor = false;
    const instantLabel = ROOM_CHAT_LABEL[targetRoom] || targetRoom;
    pushMemo(
      state,
      unit.kind === 'agent'
        ? `Relocated to ${instantLabel}.`
        : `Settling into ${instantLabel} now!`,
      'info',
      { sender: unit.name, senderKind: unit.kind }
    );
    return {
      ok: true,
      event: {
        type: 'STAFF_ARRIVED',
        staffId: unit.id,
        kind: unit.kind,
        name: unit.name,
        fromRoom: origin,
        room: targetRoom,
        targetRoom,
        stationIndex: slot,
        transitSec: 0,
      },
    };
  }

  const isPaused = state.speed === 0;
  if (unit.targetRoom) {
    unit.targetRoom = targetRoom;
    unit.targetStationIndex = slot;
    if ((unit.transitProgress || 0) <= 0) {
      unit.queuedWhilePaused = isPaused;
      unit.departedFromDoor = isPaused;
    }
  } else {
    unit.originRoom = unit.room;
    unit.originStationIndex = Number.isInteger(unit.stationIndex) ? unit.stationIndex : null;
    unit.stationIndex = null;
    unit.targetRoom = targetRoom;
    unit.targetStationIndex = slot;
    unit.transitProgress = 0;
    unit.transitDurationSec = getTransitDuration(unit, data);
    unit.queuedWhilePaused = isPaused;
    unit.departedFromDoor = isPaused;
  }

  const destLabel = ROOM_CHAT_LABEL[targetRoom] || targetRoom;
  if (unit.queuedWhilePaused) {
    pushMemo(
      state,
      unit.kind === 'agent'
        ? `Queued at doorway → ${destLabel}.`
        : `Packed up at the door — ready for ${destLabel} on unpause.`,
      'info',
      { sender: unit.name, senderKind: unit.kind }
    );
  } else {
    pushMemo(
      state,
      unit.kind === 'agent'
        ? `Rolling over to ${destLabel}.`
        : `Heading over to ${destLabel}!`,
      'info',
      { sender: unit.name, senderKind: unit.kind }
    );
  }

  return {
    ok: true,
    event: {
      type: 'STAFF_DISPATCHED',
      staffId: unit.id,
      kind: unit.kind,
      name: unit.name,
      fromRoom: unit.originRoom || origin,
      targetRoom,
      transitSec: unit.transitDurationSec,
      queuedWhilePaused: unit.queuedWhilePaused,
      targetStationIndex: slot,
    },
  };
}

/**
 * Advance unit corridor transits, gradual human skill growth (+0.05/mo),
 * and human burnout/recovery (AI Agents never burn out).
 */
export function tickStaff(state, dt, data) {
  const events = [];
  const monthDurationSec = data?.fiscalCalendar?.monthDurationSec ?? MONTH_DURATION_SEC;
  const growthPerMonth = data?.candidates?.humanGrowth?.perMonthWorked ?? HUMAN_SKILL_GROWTH_PER_MONTH;
  const maxSkill = data?.candidates?.humanGrowth?.maxSkill ?? SKILL_MAX;
  const growthTick = (growthPerMonth * dt) / monthDurationSec;
  const departedIds = new Set();

  for (const unit of state.staff) {
    if (unit.targetRoom) {
      const dur = Math.max(0.2, unit.transitDurationSec || STANDARD_TRANSIT_SEC);
      unit.transitProgress = clamp(unit.transitProgress + dt / dur, 0, 1);
      if (unit.transitProgress > 0) {
        unit.queuedWhilePaused = false;
      }
      if (unit.kind === 'human' && (unit.burnout || 0) < TRANSIT_BURNOUT_CAP) {
        unit.burnout = Math.min(TRANSIT_BURNOUT_CAP, (unit.burnout || 0) + 1.2 * dt);
      }
      if (unit.transitProgress >= 1) {
        const arrivedRoom = unit.targetRoom;
        const arrivedSlot = Number.isInteger(unit.targetStationIndex)
          ? unit.targetStationIndex
          : findFirstFreeStation(state, arrivedRoom, null, unit.id);
        unit.room = arrivedRoom;
        unit.stationIndex = arrivedSlot >= 0 ? arrivedSlot : null;
        unit.originRoom = null;
        unit.originStationIndex = null;
        unit.targetRoom = null;
        unit.targetStationIndex = null;
        unit.transitProgress = 0;
        unit.queuedWhilePaused = false;
        unit.departedFromDoor = false;
        events.push({
          type: 'STAFF_ARRIVED',
          staffId: unit.id,
          kind: unit.kind,
          name: unit.name,
          room: arrivedRoom,
          stationIndex: unit.stationIndex,
        });
      }
      continue;
    }

    if (unit.kind === 'agent') {
      unit.burnout = 0;
      continue;
    }

    if (DEPARTMENTS.includes(unit.room)) {
      if (!unit.skills) {
        unit.skills = { dev: 0.42, sec: 0.42, infra: 0.42, cx: 0.42 };
      }
      const curr = clamp(unit.skills[unit.room] ?? 0.6, SKILL_MIN, maxSkill);
      unit.skills[unit.room] = Math.min(maxSkill, curr + growthTick);
    }

    const activeEvent = state.departments[unit.room]?.activeEvent;
    if (activeEvent) {
      unit.burnout = clamp(unit.burnout + 2.2 * dt, 0, 100);
      if (unit.burnout >= 100) {
        departedIds.add(unit.id);
        state.burnoutResignations = (state.burnoutResignations || 0) + 1;
        const severanceCost = roundMoney(unit.monthlySalary || 0);
        if (severanceCost > 0) {
          state.treasury.cash -= severanceCost;
          state.treasury.monthActualProfit -= severanceCost;
          state.treasury.cumulativeSpend.hrFees =
            (state.treasury.cumulativeSpend.hrFees || 0) + severanceCost;
          if (state.treasury.quarterSpend) {
            state.treasury.quarterSpend.hrFees =
              (state.treasury.quarterSpend.hrFees || 0) + severanceCost;
          }
        }
        state.kpis.customerTrust = clamp((state.kpis.customerTrust ?? 0) - 6, 0, 100);
        if (unit.room !== 'cx') {
          const roomTrait = ROOM_TRAIT_KEY[unit.room];
          if (roomTrait) {
            state.kpis[roomTrait] = clamp((state.kpis[roomTrait] ?? 0) - 6, 0, 100);
          }
        } else {
          state.kpis.productQuality = clamp((state.kpis.productQuality ?? 0) - 4, 0, 100);
        }
        const sevText =
          severanceCost > 0 ? ` -$${Math.round(severanceCost / 1000)}k severance & morale hit.` : ' Morale hit.';
        pushMemo(
          state,
          `🔥 I'm completely burned out — I have to resign.${sevText}`,
          'bad',
          { sender: unit.name, senderKind: 'human' }
        );
        events.push({
          type: 'STAFF_DEPARTED',
          staffId: unit.id,
          name: unit.name,
          reason: 'burnout',
          severanceCost,
        });
      }
    } else {
      unit.burnout = clamp(unit.burnout - 2.5 * dt, 0, 100);
    }
  }

  if (departedIds.size > 0) {
    state.staff = state.staff.filter((u) => !departedIds.has(u.id));
  }

  return events;
}

export function pickNextStaffName(state, data) {
  const pool = data?.candidates?.names || data?.upgrades?.staffNamePool || ['Devon', 'Sora', 'Elena', 'Kenji'];
  const used = new Set(state.staff.map((m) => m.name));
  for (const candidate of pool) {
    if (!used.has(candidate)) return candidate;
  }
  const base = pool[state.nextStaffSeq % pool.length];
  return `${base} ${state.nextStaffSeq}`;
}
