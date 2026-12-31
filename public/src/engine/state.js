/**
 * Canonical GameState Constants, Factory, HR Generator, Tech Build Sync & Cloning
 * Pure zero-DOM ES module matching docs/CONTRACTS.md (Gameplay Refinements Iteration 3).
 */

import { normalizeSeed, nextFloat, nextInt, shuffleWithState } from './rng.js';

export const DEPARTMENTS = ['dev', 'sec', 'infra', 'cx'];
export const SUPPORT_ROOMS = ['hr', 'ai_lab', 'conference'];
export const ALL_ROOMS = [...DEPARTMENTS, ...SUPPORT_ROOMS];
export const STAFF_ROLES = ['dev', 'sec', 'infra', 'cx', 'generalist'];

export const TICK_DT = 0.1;
export const MONTH_DURATION_SEC = 45;
export const UPGRADE_QUARTER_WORK = 128; // ~95% of 135s quarter so 1.0x human finishes right before next quarter
export const ALERT_TIMEOUT_SEC = 20; // simulated seconds before unanswered alert auto-triggers worst option
export const TRAIT_SCALE_PER_MONTH = 4.0; // pts/mo per 1.0x deviation from break-even 1.0x room multiplier
export const STARTING_CASH = 320000;
export const OVERDRAFT_LIMIT = -50000;
export const BURNOUT_WARNING_THRESHOLD = 50;
export const STANDARD_TRANSIT_SEC = 2.0;
export const QUARTERLY_REVIEW_MONTHS = [3, 6, 9];
export const QUARTERLY_DRIFT_MONTHS = [4, 7, 10];
export const HUMAN_SKILL_GROWTH_PER_MONTH = 0.08;
export const SKILL_MIN = 0.15;
export const SKILL_MAX = 2.0;
export const HR_CANDIDATE_COUNT = 3;
export const HR_REFRESH_FEE = 10000;
export const QUARTER_INCIDENT_RANGES = { 1: [1, 2], 2: [2, 3], 3: [3, 4], 4: [3, 4] };
export const MIN_INCIDENTS_PER_RUN = 10;
export const MAX_INCIDENTS_PER_RUN = 13;
export const MIN_POACHING_PER_RUN = 1;
export const MAX_POACHING_PER_RUN = 3;
export const STARTING_KPI_MIN = 42;
export const STARTING_KPI_MAX = 58;
export const STARTING_KPI_SUM_MIN = 192;
export const STARTING_KPI_SUM_MAX = 208;
export const AUTO_EXPIRE_COST_MULT = 1.25;
export const AUTO_EXPIRE_WORK_MULT = 1.20;
export const AUTO_EXPIRE_EXTRA_KPI_HIT = -3;
export const POACHING_MISSED_TRAIT_HIT = -4;
export const MAX_MEMO_LOG = 40;
export const ROOM_CHAT_LABEL = {
  dev: 'Product / Dev',
  sec: 'Security',
  infra: 'Servers & Cloud',
  cx: 'Help Desk',
};
export const ROOM_CAPACITY = 6;
export const ROOM_CROWDING_WEIGHTS = [1.0, 1.0, 0.80, 0.65, 0.50, 0.40];
export const TRANSIT_BURNOUT_CAP = 75;
export const BURNOUT_HEALTH_PENALTY = 0.08;
export const MISSED_QUARTER_HEALTH_PENALTY = 0.08;
export const HR_REFRESH_FEE_STEPS = [10000, 20000, 35000, 50000];
export const UPGRADE_STAFFING_THRESHOLD = 0.5;
export const LOW_SECURITY_TRUST_THRESHOLD = 40;
export const LOW_SECURITY_DRAG_THRESHOLD = 20;
export const LOW_SECURITY_MAX_MONTHLY_DRAG = 28000;
export const MONTH12_MAX_ALERT_PROGRESS = 0.48;

export function createEmptyQuarterSpend() {
  return {
    revenue: 0,
    capex: 0,
    capexUpkeep: 0,
    payroll: 0,
    agentCompute: 0,
    agentSetup: 0,
    incidentLoss: 0,
    hrFees: 0,
    hrShocks: 0,
  };
}

export function clamp(val, min, max) {
  const n = Number(val);
  if (!Number.isFinite(n)) return min;
  if (n < min) return min;
  if (n > max) return max;
  return n;
}

export function round2(val) {
  if (!Number.isFinite(val)) return 0;
  return Math.round(val * 100) / 100;
}

export function roundMoney(val) {
  if (!Number.isFinite(val)) return 0;
  return Math.round(val);
}

/**
 * Diminishing returns for crowding more than 2 units into one room.
 * Sorts descending so adding a weaker unit never penalizes a stronger lead.
 */
export function applyCrowdingCurve(outputs) {
  if (!Array.isArray(outputs) || outputs.length === 0) return 0;
  const sorted = outputs
    .filter((v) => typeof v === 'number' && Number.isFinite(v) && v > 0)
    .sort((a, b) => b - a);
  let sum = 0;
  for (let i = 0; i < sorted.length; i += 1) {
    const weight = ROOM_CROWDING_WEIGHTS[Math.min(i, ROOM_CROWDING_WEIGHTS.length - 1)];
    sum += sorted[i] * weight;
  }
  return round2(sum);
}

export function attachData(state, data) {
  Object.defineProperty(state, '_data', {
    value: data,
    enumerable: false,
    writable: true,
    configurable: true,
  });
  return state;
}

export function getData(state) {
  return state && state._data ? state._data : null;
}

export function pickRoomSpeaker(state, deptId) {
  if (!deptId || !Array.isArray(state?.staff)) {
    return { name: 'Ops', kind: 'exec' };
  }
  const stationed = state.staff.filter((u) => !u.targetRoom && u.room === deptId);
  const human = stationed.find((u) => u.kind === 'human');
  if (human) return { name: human.name, kind: 'human' };
  if (stationed.length > 0) return { name: stationed[0].name, kind: stationed[0].kind || 'agent' };
  return { name: 'Ops', kind: 'exec' };
}

export function pushTimelineEvent(state, evt) {
  if (!state || !evt) return null;
  if (!Array.isArray(state.timelineEvents)) state.timelineEvents = [];
  const month = Math.max(1, Math.min(12, Number(evt.month ?? state.month ?? 1)));
  const monthProgress = clamp(Number(evt.monthProgress ?? state.monthProgress ?? 0), 0, 1);
  const x = Number(((month - 1) + monthProgress).toFixed(3));
  const seq = state.timelineEvents.length + 1;
  const entry = {
    id: String(evt.id || `tl_${state.simTick || 0}_${seq}`),
    kind: String(evt.kind || 'incident'), // 'blue_option' | 'incident' | 'upgrade'
    month,
    monthProgress: Number(monthProgress.toFixed(3)),
    x,
    label: String(evt.label || ''),
    tone: String(evt.tone || 'amber'),    // 'cobalt' | 'amber' | 'crimson' | 'emerald'
    icon: String(evt.icon || '◆'),        // '✦' | '◆' | '🔧'
  };
  state.timelineEvents.push(entry);
  return entry;
}

export function pushMemo(state, text, tone = 'info', meta = null) {
  if (!text) return;
  if (!Array.isArray(state.memoLog)) state.memoLog = [];
  state.nextMemoSeq = (state.nextMemoSeq || 0) + 1;
  const isAlertNotice = Boolean(meta?.isAlertNotice);
  const senderKind = meta?.senderKind || (isAlertNotice ? 'alert' : 'exec');
  const sender = meta?.sender || (isAlertNotice ? 'ALERT' : 'Ops');
  const entry = {
    id: `memo_${state.simTick}_${state.nextMemoSeq}`,
    month: state.month,
    text: String(text),
    tone,
    sender,
    senderKind,
    isAlertNotice,
    isBark: Boolean(meta?.isBark),
  };
  state.memoLog.unshift(entry);
  if (state.memoLog.length > MAX_MEMO_LOG) {
    state.memoLog.length = MAX_MEMO_LOG;
  }
  const boardTone =
    tone === 'bad' ? 'critical' : tone === 'warn' ? 'warning' : tone === 'good' ? 'healthy' : 'blue';
  state.lastBoardMemo = {
    text: String(text),
    tone: boardTone,
    timeRemainingSec: 8,
  };
}

export function indexData(rawData) {
  const capexById = new Map();
  const archetypeByRole = new Map();
  const incidentById = new Map();
  const agentById = new Map();

  for (const item of rawData?.upgrades?.capex || []) {
    capexById.set(item.id, item);
  }
  for (const item of rawData?.upgrades?.staffArchetypes || []) {
    archetypeByRole.set(item.role, item);
  }
  for (const item of rawData?.incidents?.incidents || []) {
    incidentById.set(item.id, item);
  }
  for (const model of rawData?.agents?.models || []) {
    agentById.set(model.id, model);
  }

  return {
    raw: rawData,
    fiscalCalendar: rawData?.fiscalCalendar || {
      baseMonthlyRevenue: 100000,
      monthDurationSec: MONTH_DURATION_SEC,
      months: [],
      quarters: [],
    },
    upgrades: rawData?.upgrades || {
      capex: [],
      staffArchetypes: [],
      starterStaff: [],
      staffNamePool: [],
    },
    incidents: rawData?.incidents?.incidents || [],
    agents: rawData?.agents?.models || [],
    candidates: rawData?.candidates || {
      poolSize: HR_CANDIDATE_COUNT,
      refreshFee: HR_REFRESH_FEE,
      humanGrowth: { perMonthWorked: HUMAN_SKILL_GROWTH_PER_MONTH, maxSkill: SKILL_MAX },
      skillBounds: { min: SKILL_MIN, max: SKILL_MAX },
      portraits: ['portrait_1', 'portrait_2', 'portrait_3', 'portrait_4', 'portrait_5', 'portrait_6'],
      names: ['Maya', 'Devon', 'Sora', 'Elena', 'Kenji', 'Tariq'],
      archetypes: [],
    },
    capexById,
    archetypeByRole,
    incidentById,
    agentById,
  };
}

export function getMonthConfig(data, month) {
  const months = data?.fiscalCalendar?.months || [];
  return (
    months.find((m) => m.month === month) ||
    months[0] || {
      month,
      quarter: Math.ceil(month / 3),
      label: `M${month}`,
      seasonalMultiplier: 1.0,
      targetProfit: 30000,
      surgeActive: false,
      surgeDepartments: [],
      milestoneIcon: '',
      milestoneLabel: '',
      boardNote: '',
    }
  );
}

export function getQuarterConfig(data, quarter) {
  const quarters = data?.fiscalCalendar?.quarters || [];
  return (
    quarters.find((q) => q.quarter === quarter) || {
      quarter,
      months: [(quarter - 1) * 3 + 1, (quarter - 1) * 3 + 2, quarter * 3],
      targetProfit: 100000,
      headline: `Q${quarter} Board Review`,
    }
  );
}

function rollFloat(state, lo, hi) {
  const r = nextFloat(state.rngState);
  state.rngState = r.nextState;
  return lo + r.value * (hi - lo);
}

function rollInt(state, lo, hi) {
  const r = nextInt(state.rngState, lo, hi);
  state.rngState = r.nextState;
  return r.value;
}

function roundToNearest(val, stepSize) {
  return Math.round(val / stepSize) * stepSize;
}

export function generateCandidate(state, data, preferredRole = null) {
  const cfg = data.candidates;
  const archetypes = cfg.archetypes || [];
  const usedNames = new Set([
    ...state.staff.map((u) => u.name),
    ...(state.hr?.candidates || []).map((c) => c.name),
  ]);

  let name;
  let portraitId;
  const poolKeys = cfg.portraitPools ? Object.keys(cfg.portraitPools) : [];
  if (poolKeys.length > 0) {
    const poolKey = poolKeys[rollInt(state, 0, poolKeys.length - 1)];
    const pool = cfg.portraitPools[poolKey];
    const poolNames = pool?.names || cfg.names || ['Maya', 'Devon', 'Sora', 'Elena'];
    const availablePoolNames = poolNames.filter((n) => !usedNames.has(n));
    const pickPool = availablePoolNames.length > 0 ? availablePoolNames : poolNames;
    name = pickPool[rollInt(state, 0, pickPool.length - 1)];

    const poolPortraits = pool?.portraits || cfg.portraits || ['portrait_1'];
    portraitId = poolPortraits[rollInt(state, 0, poolPortraits.length - 1)];
  } else {
    const namesPool = cfg.names || ['Maya', 'Devon', 'Sora', 'Elena'];
    const availableNames = namesPool.filter((n) => !usedNames.has(n));
    const pickPool = availableNames.length > 0 ? availableNames : namesPool;
    name = pickPool[rollInt(state, 0, pickPool.length - 1)];

    const portraits = cfg.portraits || ['portrait_1', 'portrait_2', 'portrait_3', 'portrait_4', 'portrait_5', 'portrait_6'];
    portraitId = portraits[rollInt(state, 0, portraits.length - 1)];
  }

  let arch = null;
  if (preferredRole) {
    const matching = archetypes.filter((a) => a.primaryRole === preferredRole);
    if (matching.length > 0) {
      arch = matching[rollInt(state, 0, matching.length - 1)];
    }
  }
  if (!arch && archetypes.length > 0) {
    arch = archetypes[rollInt(state, 0, archetypes.length - 1)];
  }
  if (!arch) {
    arch = {
      primaryRole: 'generalist',
      title: 'Full-Stack Generalist',
      bio: 'Jumps cleanly across any department.',
      hireFeeRange: [30000, 38000],
      salaryRange: [13000, 15500],
      primarySkillRange: [1.05, 1.25],
      otherSkillRange: [0.95, 1.15],
    };
  }

  const bounds = cfg.skillBounds || { min: SKILL_MIN, max: SKILL_MAX };
  const skills = {};
  for (const deptId of DEPARTMENTS) {
    const isPrimary = arch.primaryRole === deptId || arch.primaryRole === 'generalist';
    const range = isPrimary ? arch.primarySkillRange : arch.otherSkillRange;
    const raw = rollFloat(state, range[0], range[1]);
    skills[deptId] = round2(clamp(raw, bounds.min, bounds.max));
  }

  let skillRatio;
  if (arch.primaryRole === 'generalist' || !DEPARTMENTS.includes(arch.primaryRole)) {
    const avgAll = DEPARTMENTS.reduce((sum, d) => sum + skills[d], 0) / DEPARTMENTS.length;
    const minExp = arch.otherSkillRange[0];
    const maxExp = arch.primarySkillRange[1];
    skillRatio = maxExp > minExp ? (avgAll - minExp) / (maxExp - minExp) : 0.5;
  } else {
    const otherDepts = DEPARTMENTS.filter((d) => d !== arch.primaryRole);
    const avgOther3 = otherDepts.reduce((sum, d) => sum + skills[d], 0) / otherDepts.length;
    const weighted = skills[arch.primaryRole] * 0.65 + avgOther3 * 0.35;
    const minExp = arch.primarySkillRange[0] * 0.65 + arch.otherSkillRange[0] * 0.35;
    const maxExp = arch.primarySkillRange[1] * 0.65 + arch.otherSkillRange[1] * 0.35;
    skillRatio = maxExp > minExp ? (weighted - minExp) / (maxExp - minExp) : 0.5;
  }
  skillRatio = clamp(skillRatio, 0, 1);

  const feeNorm = clamp(skillRatio * 0.80 + rollFloat(state, 0, 1) * 0.20, 0, 1);
  const salNorm = clamp(skillRatio * 0.80 + rollFloat(state, 0, 1) * 0.20, 0, 1);
  const hireFee = roundToNearest(
    arch.hireFeeRange[0] + feeNorm * (arch.hireFeeRange[1] - arch.hireFeeRange[0]),
    1000
  );
  const monthlySalary = roundToNearest(
    arch.salaryRange[0] + salNorm * (arch.salaryRange[1] - arch.salaryRange[0]),
    500
  );
  const seq = state.hr.nextCandidateSeq;
  state.hr.nextCandidateSeq += 1;

  return {
    id: `cand_${seq}`,
    name,
    initials: name.slice(0, 2).toUpperCase(),
    title: arch.title,
    bio: arch.bio,
    portraitId,
    avatarId: portraitId,
    primaryRole: arch.primaryRole,
    skills,
    hireFee,
    monthlySalary,
  };
}

export function fillHrCandidates(state, data) {
  const poolSize = data?.candidates?.poolSize ?? HR_CANDIDATE_COUNT;
  while (state.hr.candidates.length < poolSize) {
    state.hr.candidates.push(generateCandidate(state, data));
  }
}

export function countStationedHumans(state, deptId) {
  let count = 0;
  for (const unit of state.staff) {
    if (unit.kind === 'human' && !unit.targetRoom && unit.room === deptId) {
      count += 1;
    }
  }
  return count;
}

function defaultHumanEffectiveOutput(unit, deptId) {
  if (unit.kind !== 'human') return 0;
  const rawSkill =
    unit.skills && typeof unit.skills[deptId] === 'number'
      ? clamp(unit.skills[deptId], SKILL_MIN, SKILL_MAX)
      : unit.role === deptId
        ? 0.76
        : unit.role === 'generalist'
          ? 0.62
          : 0.42;
  const b = clamp(unit.burnout || 0, 0, 100);
  const bf = b <= BURNOUT_WARNING_THRESHOLD
    ? 1.0
    : round2(clamp(1.0 - ((b - BURNOUT_WARNING_THRESHOLD) / (100 - BURNOUT_WARNING_THRESHOLD)) * 0.4, 0.6, 1.0));
  return rawSkill * bf;
}

export function computeHumanBuildSpeed(state, deptId, getEffectiveOutput = null) {
  const data = getData(state);
  const humanOutputs = [];
  for (const unit of state.staff) {
    if (unit.kind !== 'human' || unit.targetRoom || unit.room !== deptId) continue;
    humanOutputs.push(
      getEffectiveOutput
        ? getEffectiveOutput(state, unit, deptId, data)
        : defaultHumanEffectiveOutput(unit, deptId)
    );
  }
  return applyCrowdingCurve(humanOutputs);
}

export function getRoomOccupiedSlots(state, deptId, excludeUnitId = null) {
  const occupied = new Set();
  for (const u of state.staff || []) {
    if (excludeUnitId && u.id === excludeUnitId) continue;
    if (!u.targetRoom && u.room === deptId && Number.isInteger(u.stationIndex) && u.stationIndex >= 0 && u.stationIndex < ROOM_CAPACITY) {
      occupied.add(u.stationIndex);
    } else if (u.targetRoom === deptId && Number.isInteger(u.targetStationIndex) && u.targetStationIndex >= 0 && u.targetStationIndex < ROOM_CAPACITY) {
      occupied.add(u.targetStationIndex);
    }
  }
  return occupied;
}

export function getRoomHeadcount(state, deptId, excludeUnitId = null) {
  let count = 0;
  for (const u of state.staff || []) {
    if (excludeUnitId && u.id === excludeUnitId) continue;
    if (!u.targetRoom && u.room === deptId) {
      count += 1;
    } else if (u.targetRoom === deptId) {
      count += 1;
    }
  }
  return count;
}

export function findFirstFreeStation(state, deptId, preferredIndex = null, excludeUnitId = null) {
  if (getRoomHeadcount(state, deptId, excludeUnitId) >= ROOM_CAPACITY) {
    return -1;
  }
  const occupied = getRoomOccupiedSlots(state, deptId, excludeUnitId);
  if (
    Number.isInteger(preferredIndex) &&
    preferredIndex >= 0 &&
    preferredIndex < ROOM_CAPACITY &&
    !occupied.has(preferredIndex)
  ) {
    return preferredIndex;
  }
  for (let i = 0; i < ROOM_CAPACITY; i += 1) {
    if (!occupied.has(i)) return i;
  }
  return -1;
}

export function normalizeStaffStations(state) {
  for (const u of state.staff || []) {
    if (
      !u.targetRoom &&
      DEPARTMENTS.includes(u.room) &&
      (!Number.isInteger(u.stationIndex) || u.stationIndex < 0 || u.stationIndex >= ROOM_CAPACITY)
    ) {
      const slot = findFirstFreeStation(state, u.room, null, u.id);
      u.stationIndex = slot >= 0 ? slot : null;
    }
  }
  state.roomOccupancy = {
    dev: getRoomHeadcount(state, 'dev'),
    sec: getRoomHeadcount(state, 'sec'),
    infra: getRoomHeadcount(state, 'infra'),
    cx: getRoomHeadcount(state, 'cx'),
  };
}

/**
 * Derive per-room Human build speed and active deployment paused/deploying status.
 * Only non-transiting HUMANS contribute to upgrade build speed (AI Agents NEVER do).
 */
export function syncHumanDeploySlots(state, getEffectiveOutput = null) {
  normalizeStaffStations(state);
  const events = [];
  for (const deptId of DEPARTMENTS) {
    const dept = state.departments[deptId];
    const slots = countStationedHumans(state, deptId);
    const buildSpeed = computeHumanBuildSpeed(state, deptId, getEffectiveOutput);
    const hasCrisis = Boolean(dept.activeEvent);
    dept.maxConcurrentDeploys = slots;
    if (state.roomHumanMultipliers) {
      state.roomHumanMultipliers[deptId] = buildSpeed;
    }

    dept.deployments.forEach((dep) => {
      const prevStatus = dep.status;
      if (hasCrisis) {
        dep.currentSpeed = 0;
        dep.status = 'paused';
        dep.pausedReason = 'active_event';
        if (prevStatus === 'deploying') {
          events.push({
            type: 'TECH_PAUSED',
            departmentId: deptId,
            nodeId: dep.nodeId,
            shortName: dep.shortName,
            reason: 'active_event',
          });
        }
      } else if (buildSpeed <= 0) {
        dep.currentSpeed = buildSpeed;
        dep.status = 'paused';
        dep.pausedReason = 'needs_human';
        if (prevStatus === 'deploying') {
          events.push({
            type: 'TECH_PAUSED',
            departmentId: deptId,
            nodeId: dep.nodeId,
            shortName: dep.shortName,
            reason: 'needs_human',
          });
        }
      } else {
        dep.currentSpeed = buildSpeed;
        dep.status = 'deploying';
        dep.pausedReason = null;
      }
    });
  }
  return events;
}

export function planIncidentSchedule(rngState) {
  let s = rngState >>> 0;
  const pickFloat = (lo, hi) => {
    const r = nextFloat(s);
    s = r.nextState;
    return Number((lo + r.value * (hi - lo)).toFixed(3));
  };
  const pickInt = (lo, hi) => {
    const r = nextInt(s, lo, hi);
    s = r.nextState;
    return r.value;
  };

  const counts = {};
  let total = 0;
  for (let quarter = 1; quarter <= 4; quarter += 1) {
    const [minCount, maxCount] = QUARTER_INCIDENT_RANGES[quarter];
    counts[quarter] = pickInt(minCount, maxCount);
    total += counts[quarter];
  }
  if (total < MIN_INCIDENTS_PER_RUN) {
    const deficit = MIN_INCIDENTS_PER_RUN - total;
    const maxBump = Math.max(0, QUARTER_INCIDENT_RANGES[4][1] - counts[4]);
    const bump = Math.min(deficit, maxBump);
    counts[4] += bump;
    total += bump;
  }

  const schedule = [];
  const usedKeys = new Set();

  for (let quarter = 1; quarter <= 4; quarter += 1) {
    const count = counts[quarter];
    const monthsPool = [(quarter - 1) * 3 + 1, (quarter - 1) * 3 + 2, quarter * 3];

    // Distribute slots evenly across the 3 months of the quarter
    const monthCounts = new Map();
    if (count <= 3) {
      const pool = monthsPool.slice();
      for (let i = 0; i < count; i += 1) {
        const idx = pickInt(0, pool.length - 1);
        const m = pool.splice(idx, 1)[0];
        monthCounts.set(m, 1);
      }
    } else {
      for (const m of monthsPool) monthCounts.set(m, 1);
      const extraPool = monthsPool.slice();
      const extras = count - 3;
      for (let i = 0; i < extras; i += 1) {
        const idx = pickInt(0, extraPool.length - 1);
        const m = extraPool.splice(idx, 1)[0];
        monthCounts.set(m, (monthCounts.get(m) || 0) + 1);
      }
    }

    for (const month of monthsPool) {
      const k = monthCounts.get(month) || 0;
      const isQuarterEnd = month % 3 === 0;
      if (k === 1) {
        const lo = month === 1 ? 0.35 : isQuarterEnd ? 0.14 : 0.16;
        const hi = isQuarterEnd ? MONTH12_MAX_ALERT_PROGRESS : 0.84;
        let progress = pickFloat(lo, hi);
        let key = `${month}:${progress}`;
        let guard = 0;
        while (usedKeys.has(key) && guard < 10) {
          progress = Number(clamp(progress + 0.05, lo, hi).toFixed(3));
          key = `${month}:${progress}`;
          guard += 1;
        }
        usedKeys.add(key);
        schedule.push({ quarter, month, triggerProgress: progress, triggered: false });
      } else if (k >= 2) {
        const p1 = isQuarterEnd ? pickFloat(0.12, 0.24) : pickFloat(month === 1 ? 0.25 : 0.16, 0.42);
        const p2 = isQuarterEnd ? pickFloat(0.34, MONTH12_MAX_ALERT_PROGRESS) : pickFloat(0.58, 0.84);
        usedKeys.add(`${month}:${p1}`);
        usedKeys.add(`${month}:${p2}`);
        schedule.push({ quarter, month, triggerProgress: p1, triggered: false });
        schedule.push({ quarter, month, triggerProgress: p2, triggered: false });
      }
    }
  }

  schedule.sort((a, b) => a.month - b.month || a.triggerProgress - b.triggerProgress);
  return { schedule, rngState: s };
}

export function planPoachingSchedule(rngState, incidentSchedule = null) {
  let s = rngState >>> 0;
  const pickFloat = (lo, hi) => {
    const r = nextFloat(s);
    s = r.nextState;
    return Number((lo + r.value * (hi - lo)).toFixed(3));
  };
  const pickInt = (lo, hi) => {
    const r = nextInt(s, lo, hi);
    s = r.nextState;
    return r.value;
  };

  const countRoll = nextFloat(s);
  s = countRoll.nextState;
  const count = countRoll.value < 0.25 ? 1 : countRoll.value < 0.75 ? 2 : 3;

  const shuffled = shuffleWithState(s, [2, 3, 4]);
  s = shuffled.nextState;
  const chosenQuarters = shuffled.value.slice(0, count).sort((a, b) => a - b);

  const incidentsByMonth = new Map();
  if (Array.isArray(incidentSchedule)) {
    for (const slot of incidentSchedule) {
      if (!slot || typeof slot.month !== 'number') continue;
      if (!incidentsByMonth.has(slot.month)) incidentsByMonth.set(slot.month, []);
      incidentsByMonth.get(slot.month).push(slot.triggerProgress ?? 0.5);
    }
  }

  const schedule = [];
  for (const quarter of chosenQuarters) {
    const mLo = (quarter - 1) * 3 + 1;
    const mHi = quarter * 3;
    const qMonths = [mLo, mLo + 1, mHi];
    let month;
    if (incidentsByMonth.size > 0) {
      const minCount = Math.min(...qMonths.map((m) => (incidentsByMonth.get(m) || []).length));
      const quietMonths = qMonths.filter((m) => (incidentsByMonth.get(m) || []).length === minCount);
      month = quietMonths[pickInt(0, quietMonths.length - 1)];
    } else {
      month = pickInt(mLo, mHi);
    }

    let triggerProgress;
    const sameMonthInc = incidentsByMonth.get(month) || [];
    if (month % 3 === 0) {
      if (sameMonthInc.length > 0 && sameMonthInc[0] <= 0.28) {
        triggerProgress = pickFloat(0.36, 0.45);
      } else if (sameMonthInc.length > 0) {
        triggerProgress = pickFloat(0.15, 0.24);
      } else {
        triggerProgress = pickFloat(0.15, 0.45);
      }
    } else if (sameMonthInc.length === 1) {
      triggerProgress = sameMonthInc[0] < 0.5 ? pickFloat(0.66, 0.84) : pickFloat(0.16, 0.34);
    } else {
      triggerProgress = pickFloat(0.30, 0.75);
    }

    schedule.push({
      quarter,
      month,
      triggerProgress,
      triggered: false,
    });
  }

  return { schedule, rngState: s };
}

export function rollStartingKpis(rngState) {
  let s = rngState >>> 0;
  const sumRoll = nextInt(s, STARTING_KPI_SUM_MIN, STARTING_KPI_SUM_MAX);
  s = sumRoll.nextState;
  let rem = sumRoll.value;

  const vals = [0, 0, 0, 0];
  for (let i = 0; i < 3; i += 1) {
    const lo = Math.max(STARTING_KPI_MIN, rem - (3 - i) * STARTING_KPI_MAX);
    const hi = Math.min(STARTING_KPI_MAX, rem - (3 - i) * STARTING_KPI_MIN);
    const r = nextInt(s, lo, hi);
    s = r.nextState;
    vals[i] = r.value;
    rem -= r.value;
  }
  vals[3] = rem;

  const shuffled = shuffleWithState(s, vals);
  s = shuffled.nextState;
  const [productQuality, securityPosture, systemUptime, customerTrust] = shuffled.value;

  return {
    kpis: {
      productQuality,
      securityPosture,
      systemUptime,
      customerTrust,
    },
    rngState: s,
  };
}

function defaultSkillsForRole(role) {
  const skills = { dev: 0.42, sec: 0.42, infra: 0.42, cx: 0.42 };
  if (role === 'generalist') {
    return { dev: 0.62, sec: 0.62, infra: 0.62, cx: 0.62 };
  }
  if (DEPARTMENTS.includes(role)) {
    skills[role] = 0.76;
  }
  return skills;
}

export function createInitialState(rawData, options = {}) {
  const data = rawData && rawData.capexById ? rawData : indexData(rawData);
  const seed = normalizeSeed(options.seed ?? 20260401);
  const planned = planIncidentSchedule(seed);
  const plannedPoaching = planPoachingSchedule(planned.rngState, planned.schedule);
  const startKpiRoll = rollStartingKpis(plannedPoaching.rngState);
  const initRng = startKpiRoll.rngState;
  const startKpis = startKpiRoll.kpis;

  const departments = {};
  for (const deptId of DEPARTMENTS) {
    departments[deptId] = {
      id: deptId,
      capexOwned: [],
      deployments: [],
      maxConcurrentDeploys: 0,
      activeEvent: null,
    };
  }

  const starterStaffRaw = data.upgrades.starterStaff || [
    {
      id: 'st_1',
      kind: 'human',
      name: 'Alice',
      initials: 'AL',
      title: 'SOC Night-Shift Lead',
      bio: 'Loves packet captures and fresh Park City powder.',
      portraitId: 'portrait_1',
      role: 'sec',
      room: 'sec',
      monthlySalary: 13500,
      skills: { dev: 0.42, sec: 0.78, infra: 0.45, cx: 0.40 },
    },
    {
      id: 'st_2',
      kind: 'human',
      name: 'Marcus',
      initials: 'MA',
      title: 'Cloud Firefighter',
      bio: 'Keeps the GPU cluster purring at 99.9% during TikTok storms.',
      portraitId: 'portrait_2',
      role: 'infra',
      room: 'infra',
      monthlySalary: 13000,
      skills: { dev: 0.45, sec: 0.40, infra: 0.76, cx: 0.42 },
    },
  ];

  const roomSlotCounts = { dev: 0, sec: 0, infra: 0, cx: 0 };
  const staff = starterStaffRaw.map((member, idx) => {
    const arch = data.archetypeByRole.get(member.role);
    const sprintSpeed = arch?.sprintSpeed ?? (member.role === 'generalist' ? 1.35 : 1.0);
    const skills = member.skills ? { ...member.skills } : defaultSkillsForRole(member.role);
    const portraitId = member.portraitId || `portrait_${(idx % 6) + 1}`;
    const startRoom = member.room || arch?.homeRoom || 'dev';
    let stationIndex = null;
    if (DEPARTMENTS.includes(startRoom)) {
      if (roomSlotCounts[startRoom] < ROOM_CAPACITY) {
        stationIndex = roomSlotCounts[startRoom];
        roomSlotCounts[startRoom] += 1;
      }
    }
    return {
      id: member.id || `st_${idx + 1}`,
      kind: member.kind === 'agent' ? 'agent' : 'human',
      name: member.name,
      initials: member.initials || member.name.slice(0, 2).toUpperCase(),
      title: member.title || arch?.label || 'Specialist',
      bio: member.bio || '',
      portraitId,
      avatarId: member.avatarId || portraitId,
      role: member.role,
      room: startRoom,
      stationIndex,
      originRoom: null,
      originStationIndex: null,
      targetRoom: null,
      targetStationIndex: null,
      transitProgress: 0,
      transitDurationSec: Number((STANDARD_TRANSIT_SEC / sprintSpeed).toFixed(2)),
      queuedWhilePaused: false,
      departedFromDoor: false,
      skills,
      initialSkills: { ...skills },
      burnout: 0,
      monthlySalary: member.monthlySalary ?? arch?.monthlySalary ?? 14000,
      hiredMonth: 1,
    };
  });

  const initialPhase = options.startPhase
    ? options.startPhase
    : options.skipTitle
      ? 'running'
      : 'title';

  const state = {
    seed,
    rngState: initRng,
    phase: initialPhase,
    speed: initialPhase === 'running' ? 1 : 0,
    elapsedSec: 0,
    month: 1,
    monthProgress: 0,
    quarter: 1,
    simTick: 0,
    tickAccumulator: 0,

    treasury: {
      cash: STARTING_CASH,
      grossMonthlyRevenue: 0,
      revenueFactors: {
        baseMonthlyRevenue: data.fiscalCalendar?.baseMonthlyRevenue ?? 110000,
        seasonalMultiplier: 0.85,
        productFactor: 1.15,
        uptimeFactor: 0.80,
        trustFactor: 0.78,
        upgradeRevenueBonus: 1.0,
      },
      monthlyPayroll: 0,
      monthlyAgentCompute: 0,
      monthlyCapexUpkeep: 0,
      monthlySecurityDrag: 0,
      netMonthlyCashFlow: 0,
      effectiveNetMonthlyCashFlow: 0,
      monthActualProfit: 0,
      monthOperatingProfit: 0,
      monthBotWindDownFees: 0,
      runwayMonths: null,
      overdraftActive: false,
      quarterSpend: createEmptyQuarterSpend(),
      cumulativeSpend: {
        capex: 0,
        capexUpkeep: 0,
        payroll: 0,
        agentCompute: 0,
        agentSetup: 0,
        incidentLoss: 0,
        hrFees: 0,
        hrShocks: 0,
      },
    },

    kpis: startKpis,
    kpiHistory: [
      {
        month: 0,
        productQuality: Math.round(startKpis.productQuality),
        securityPosture: Math.round(startKpis.securityPosture),
        systemUptime: Math.round(startKpis.systemUptime),
        customerTrust: Math.round(startKpis.customerTrust),
      },
    ],

    kpiRates: {
      productQuality: 0,
      securityPosture: 0,
      systemUptime: 0,
      customerTrust: 0,
    },

    roomMultipliers: {
      dev: 0,
      sec: 0,
      infra: 0,
      cx: 0,
    },

    roomHumanMultipliers: {
      dev: 0,
      sec: 0,
      infra: 0,
      cx: 0,
    },

    roomOccupancy: {
      dev: 0,
      sec: 0,
      infra: 0,
      cx: 0,
    },

    roomCrowdingActive: {
      dev: false,
      sec: false,
      infra: false,
      cx: false,
    },

    modifiers: {
      devRevenueMultiplier: 1.0,
      securityDrainBonus: 0,
      infraCapacityBonus: 0,
      cxTrustBufferBonus: 0,
      threatSeverityBonus: 0,
    },

    departments,
    hr: {
      candidates: [],
      refreshFee:
        data.candidates?.refreshFeeSchedule?.[0] ?? data.candidates?.refreshFee ?? HR_REFRESH_FEE,
      refreshesThisQuarter: 0,
      nextCandidateSeq: 1,
    },
    staff,
    nextStaffSeq: staff.length + 1,
    agentNameCounters: {},

    boardHistory: [],
    quarterlyResults: [],
    quarterlyDriftLog: [],
    missedQuarterStreak: 0,
    missedQuartersTotal: 0,
    burnoutResignations: 0,
    reviewPickedRooms: [],

    activeSurges: [],
    triggeredIncidentIds: [],
    plannedIncidentMonths: planned.schedule,
    plannedPoachingSlots: plannedPoaching.schedule,
    pendingAlerts: [],
    preIncidentSpeed: 1,
    activeIncident: null,
    incidentHistory: [],
    timelineEvents: [],
    memoLog: [],
    nextMemoSeq: 0,
    lastBoardMemo: null,
    missedBlueOptions: [],

    settings: {
      autoResumeIncidents: options.autoResumeIncidents !== false,
    },

    onboardingFlags: {
      firstSpend: false,
      firstMove: false,
      ignitionComplete: false,
    },

    defeatReason: null,
    summary: null,
  };

  attachData(state, data);
  fillHrCandidates(state, data);
  syncHumanDeploySlots(state);
  pushMemo(
    state,
    'Welcome to FY26! Hire your crew in HR/AI Lab, pick Q1 upgrades, and hit ▶ 1x when ready.',
    'info',
    { sender: 'CEO', senderKind: 'exec' }
  );
  return state;
}

export function cloneActiveEvent(ev) {
  if (!ev) return null;
  return {
    ...ev,
    drainPerMonth: ev.drainPerMonth ? { ...ev.drainPerMonth } : {},
  };
}

function cloneIncidentOption(o) {
  const clonedImmediate = {};
  if (o.immediateKpiRanges && typeof o.immediateKpiRanges === 'object') {
    for (const [k, range] of Object.entries(o.immediateKpiRanges)) {
      clonedImmediate[k] = Array.isArray(range) ? range.slice() : range;
    }
  }
  return {
    ...o,
    costRange: Array.isArray(o.costRange) ? o.costRange.slice() : undefined,
    salaryDeltaRange: Array.isArray(o.salaryDeltaRange) ? o.salaryDeltaRange.slice() : undefined,
    affectedTraits: Array.isArray(o.affectedTraits) ? o.affectedTraits.slice() : undefined,
    immediateKpiRanges: o.immediateKpiRanges ? clonedImmediate : undefined,
    roomImpacts: Array.isArray(o.roomImpacts)
      ? o.roomImpacts.map((imp) => ({
          ...imp,
          workRange: Array.isArray(imp.workRange) ? imp.workRange.slice() : undefined,
          drainPerMonth: imp.drainPerMonth ? { ...imp.drainPerMonth } : {},
        }))
      : [],
    kpiDeltas: o.kpiDeltas ? { ...o.kpiDeltas } : undefined,
  };
}

export function cloneAlert(alert) {
  if (!alert) return null;
  return {
    ...alert,
    options: Array.isArray(alert.options) ? alert.options.map(cloneIncidentOption) : [],
  };
}

export function cloneState(state) {
  const departments = {};
  for (const deptId of DEPARTMENTS) {
    const d = state.departments[deptId];
    departments[deptId] = {
      ...d,
      capexOwned: d.capexOwned.slice(),
      deployments: (d.deployments || []).map((dep) => ({ ...dep })),
      activeEvent: cloneActiveEvent(d.activeEvent),
    };
  }

  const next = {
    ...state,
    missedQuartersTotal: state.missedQuartersTotal || 0,
    burnoutResignations: state.burnoutResignations || 0,
    treasury: {
      ...state.treasury,
      monthlySecurityDrag: state.treasury.monthlySecurityDrag ?? 0,
      monthOperatingProfit: state.treasury.monthOperatingProfit ?? 0,
      monthBotWindDownFees: state.treasury.monthBotWindDownFees ?? 0,
      revenueFactors: state.treasury.revenueFactors ? { ...state.treasury.revenueFactors } : {},
      quarterSpend: state.treasury.quarterSpend
        ? { ...state.treasury.quarterSpend }
        : createEmptyQuarterSpend(),
      cumulativeSpend: { ...state.treasury.cumulativeSpend },
    },
    kpis: { ...state.kpis },
    kpiHistory: Array.isArray(state.kpiHistory)
      ? state.kpiHistory.map((h) => ({ ...h }))
      : [],
    kpiRates: state.kpiRates ? { ...state.kpiRates } : { productQuality: 0, securityPosture: 0, systemUptime: 0, customerTrust: 0 },
    roomMultipliers: state.roomMultipliers ? { ...state.roomMultipliers } : { dev: 0, sec: 0, infra: 0, cx: 0 },
    roomHumanMultipliers: state.roomHumanMultipliers ? { ...state.roomHumanMultipliers } : { dev: 0, sec: 0, infra: 0, cx: 0 },
    roomOccupancy: state.roomOccupancy ? { ...state.roomOccupancy } : { dev: 0, sec: 0, infra: 0, cx: 0 },
    roomCrowdingActive: state.roomCrowdingActive ? { ...state.roomCrowdingActive } : { dev: false, sec: false, infra: false, cx: false },
    modifiers: { ...state.modifiers },
    departments,
    hr: {
      ...state.hr,
      refreshesThisQuarter: state.hr?.refreshesThisQuarter || 0,
      candidates: (state.hr?.candidates || []).map((c) => ({
        ...c,
        skills: { ...c.skills },
      })),
    },
    staff: state.staff.map((m) => ({
      ...m,
      skills: m.skills ? { ...m.skills } : undefined,
      initialSkills: m.initialSkills ? { ...m.initialSkills } : undefined,
    })),
    agentNameCounters: { ...(state.agentNameCounters || {}) },
    boardHistory: state.boardHistory.map((h) => ({ ...h })),
    quarterlyResults: state.quarterlyResults.map((q) => ({
      ...q,
      spend: q.spend ? { ...q.spend } : undefined,
      kpis: q.kpis ? { ...q.kpis } : undefined,
      kpiRates: q.kpiRates ? { ...q.kpiRates } : undefined,
      revenueFactors: q.revenueFactors ? { ...q.revenueFactors } : undefined,
      monthlySnapshot: q.monthlySnapshot ? { ...q.monthlySnapshot } : undefined,
      driftEvents: Array.isArray(q.driftEvents) ? q.driftEvents.map((d) => ({ ...d })) : undefined,
    })),
    quarterlyDriftLog: (state.quarterlyDriftLog || []).map((d) => ({ ...d })),
    reviewPickedRooms: (state.reviewPickedRooms || []).slice(),
    activeSurges: (state.activeSurges || []).slice(),
    triggeredIncidentIds: state.triggeredIncidentIds.slice(),
    plannedIncidentMonths: state.plannedIncidentMonths.map((p) => ({ ...p })),
    plannedPoachingSlots: (state.plannedPoachingSlots || []).map((p) => ({ ...p })),
    pendingAlerts: (state.pendingAlerts || []).map(cloneAlert),
    activeIncident: cloneAlert(state.activeIncident),
    incidentHistory: state.incidentHistory.map((h) => ({
      ...h,
      rolledKpis: h.rolledKpis ? { ...h.rolledKpis } : undefined,
      roomsAffected: Array.isArray(h.roomsAffected) ? h.roomsAffected.slice() : undefined,
    })),
    timelineEvents: Array.isArray(state.timelineEvents)
      ? state.timelineEvents.map((e) => ({ ...e }))
      : [],
    memoLog: (state.memoLog || []).map((m) => ({ ...m })),
    nextMemoSeq: state.nextMemoSeq || 0,
    lastBoardMemo: state.lastBoardMemo ? { ...state.lastBoardMemo } : null,
    missedBlueOptions: state.missedBlueOptions.map((m) => ({ ...m })),
    settings: { ...state.settings },
    onboardingFlags: { ...state.onboardingFlags },
    summary: state.summary ? JSON.parse(JSON.stringify(state.summary)) : null,
  };

  if (state._data) {
    attachData(next, state._data);
  }
  return next;
}

export function applyKpiDeltas(state, deltas) {
  if (!deltas || typeof deltas !== 'object') return;
  for (const key of ['productQuality', 'securityPosture', 'systemUptime', 'customerTrust']) {
    if (typeof deltas[key] === 'number' && Number.isFinite(deltas[key])) {
      state.kpis[key] = clamp(state.kpis[key] + deltas[key], 0, 100);
    }
  }
  // Translate legacy positive aiExposure penalties from incidents into Security Defense hits
  if (typeof deltas.aiExposure === 'number' && Number.isFinite(deltas.aiExposure) && deltas.aiExposure !== 0) {
    state.kpis.securityPosture = clamp(state.kpis.securityPosture - deltas.aiExposure * 0.5, 0, 100);
  }
}

export function hasOwnedUpgrade(state, upgradeId) {
  if (!upgradeId) return false;
  for (const deptId of DEPARTMENTS) {
    if (state.departments[deptId].capexOwned.includes(upgradeId)) {
      return true;
    }
  }
  return false;
}

export function isDeployingUpgrade(state, upgradeId) {
  if (!upgradeId) return false;
  for (const deptId of DEPARTMENTS) {
    if ((state.departments[deptId].deployments || []).some((d) => d.nodeId === upgradeId)) {
      return true;
    }
  }
  return false;
}

/**
 * Unified treasury cash & spend ledger helper.
 * Deducts cash and records spend in cumulativeSpend and quarterSpend (plus optional actualProfit/botWindDown).
 */
export function spendCash(
  state,
  category,
  amount,
  { affectsActualProfit = false, botWindDown = false, subCategory = null } = {}
) {
  if (!amount || amount <= 0) return;
  state.treasury.cash -= amount;
  if (affectsActualProfit) {
    state.treasury.monthActualProfit -= amount;
  }
  if (botWindDown) {
    state.treasury.monthBotWindDownFees = (state.treasury.monthBotWindDownFees || 0) + amount;
  }
  if (category) {
    state.treasury.cumulativeSpend[category] = (state.treasury.cumulativeSpend[category] || 0) + amount;
    if (state.treasury.quarterSpend) {
      state.treasury.quarterSpend[category] = (state.treasury.quarterSpend[category] || 0) + amount;
    }
  }
  if (subCategory) {
    state.treasury.cumulativeSpend[subCategory] = (state.treasury.cumulativeSpend[subCategory] || 0) + amount;
    if (state.treasury.quarterSpend) {
      state.treasury.quarterSpend[subCategory] = (state.treasury.quarterSpend[subCategory] || 0) + amount;
    }
  }
}

/**
 * Build a canonical human or AI agent staff unit and advance state.nextStaffSeq.
 */
export function makeStaffUnit(
  state,
  {
    kind = 'human',
    originRoom = 'hr',
    targetRoom,
    slot,
    instantPlace = false,
    queuedWhilePaused = false,
    transitDurationSec = STANDARD_TRANSIT_SEC,
    name,
    initials,
    title,
    monthlySalary,
    // Human-specific fields
    bio = '',
    portraitId = null,
    avatarId = null,
    role = 'generalist',
    skills = null,
    // Agent-specific fields
    modelId = null,
    color = '#6366F1',
    tier = 1,
    skill = 1.0,
    aiRiskPerMonth = 0,
    driftMin = 0,
    driftMax = 0,
    monthlyCompute = 0,
  }
) {
  const idPrefix = kind === 'agent' ? 'ag' : 'st';
  const id = `${idPrefix}_${state.nextStaffSeq}`;
  state.nextStaffSeq += 1;

  const base = {
    id,
    kind,
    name,
    initials,
    title,
    room: instantPlace ? targetRoom : originRoom,
    stationIndex: instantPlace ? slot : null,
    originRoom: instantPlace ? null : originRoom,
    originStationIndex: null,
    targetRoom: instantPlace ? null : targetRoom,
    targetStationIndex: instantPlace ? null : slot,
    transitProgress: 0,
    transitDurationSec,
    queuedWhilePaused,
    departedFromDoor: queuedWhilePaused,
    burnout: 0,
    monthlySalary,
    hiredMonth: state.month,
  };

  if (kind === 'agent') {
    return {
      ...base,
      modelId,
      color,
      tier,
      skill: round2(skill),
      aiRiskPerMonth,
      driftMin,
      driftMax,
      lastDriftDelta: 0,
      monthlyCompute,
    };
  }

  return {
    ...base,
    bio,
    portraitId,
    avatarId: avatarId || portraitId,
    role,
    skills: { ...(skills || {}) },
    initialSkills: { ...(skills || {}) },
  };
}
