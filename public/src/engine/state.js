/**
 * Canonical GameState Constants, Factory, and Cloning Utilities
 * Pure zero-DOM ES module matching docs/CONTRACTS.md.
 */

import { normalizeSeed, nextFloat } from './rng.js';

export const DEPARTMENTS = ['dev', 'sec', 'infra', 'cx'];
export const STAFF_ROLES = ['dev', 'sec', 'infra', 'cx', 'generalist'];

export const TICK_DT = 0.1;
export const MONTH_DURATION_SEC = 78;
export const STARTING_CASH = 650000;
export const OVERDRAFT_LIMIT = -50000;
export const IDLE_OPEX_WARNING_SEC = 10;
export const BURNOUT_WARNING_THRESHOLD = 50;
export const STANDARD_TRANSIT_SEC = 2.0;
export const QUARTERLY_REVIEW_MONTHS = [3, 6, 9];
export const MAX_INCIDENTS_PER_RUN = 7;

export function clamp(val, min, max) {
  const n = Number(val);
  if (!Number.isFinite(n)) return min;
  if (n < min) return min;
  if (n > max) return max;
  return n;
}

export function roundMoney(val) {
  if (!Number.isFinite(val)) return 0;
  return Math.round(val);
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

export function indexData(rawData) {
  const capexById = new Map();
  const opexById = new Map();
  const opexByDept = new Map();
  const archetypeByRole = new Map();
  const incidentById = new Map();

  for (const item of rawData?.upgrades?.capex || []) {
    capexById.set(item.id, item);
  }
  for (const item of rawData?.upgrades?.elasticOpex || []) {
    opexById.set(item.id, item);
    opexByDept.set(item.department, item);
  }
  for (const item of rawData?.upgrades?.staffArchetypes || []) {
    archetypeByRole.set(item.role, item);
  }
  for (const item of rawData?.incidents?.incidents || []) {
    incidentById.set(item.id, item);
  }

  return {
    raw: rawData,
    fiscalCalendar: rawData?.fiscalCalendar || { baseMonthlyRevenue: 100000, monthDurationSec: MONTH_DURATION_SEC, months: [], quarters: [] },
    upgrades: rawData?.upgrades || { capex: [], elasticOpex: [], staffArchetypes: [], starterStaff: [], staffNamePool: [] },
    incidents: rawData?.incidents?.incidents || [],
    initiatives: rawData?.initiatives?.quarters || {},
    capexById,
    opexById,
    opexByDept,
    archetypeByRole,
    incidentById,
  };
}

export function getMonthConfig(data, month) {
  const months = data?.fiscalCalendar?.months || [];
  return months.find((m) => m.month === month) || months[0] || {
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
  };
}

export function getQuarterConfig(data, quarter) {
  const quarters = data?.fiscalCalendar?.quarters || [];
  return quarters.find((q) => q.quarter === quarter) || {
    quarter,
    months: [(quarter - 1) * 3 + 1, (quarter - 1) * 3 + 2, quarter * 3],
    targetProfit: 100000,
    headline: `Q${quarter} Board Review`,
  };
}

export function planIncidentSchedule(rngState) {
  let s = rngState >>> 0;
  const pickProgress = (lo, hi) => {
    const r = nextFloat(s);
    s = r.nextState;
    return Number((lo + r.value * (hi - lo)).toFixed(3));
  };
  const q4CountRoll = nextFloat(s);
  s = q4CountRoll.nextState;
  const includeLateQ4 = q4CountRoll.value >= 0.45; // 6 or 7 total incidents per run

  const schedule = [
    // Q1: 1 gentle onboarding incident in Month 2
    { month: 2, triggerProgress: 0.38, slot: 'onboarding', triggered: false },
    // Q2: 2 escalating incidents
    { month: 4, triggerProgress: pickProgress(0.42, 0.58), slot: 'q2_a', triggered: false },
    { month: 6, triggerProgress: pickProgress(0.28, 0.46), slot: 'q2_b', triggered: false },
    // Q3: 2 multi-room cascading incidents
    { month: 7, triggerProgress: pickProgress(0.50, 0.68), slot: 'q3_a', triggered: false },
    { month: 9, triggerProgress: pickProgress(0.28, 0.46), slot: 'q3_b', triggered: false },
    // Q4: 1–2 climax incidents
    { month: 10, triggerProgress: pickProgress(0.45, 0.65), slot: 'q4_a', triggered: false },
  ];
  if (includeLateQ4) {
    schedule.push({
      month: 12,
      triggerProgress: pickProgress(0.22, 0.40),
      slot: 'q4_b',
      triggered: false,
    });
  }
  return { schedule, rngState: s };
}

export function createInitialState(rawData, options = {}) {
  const data = rawData && rawData.capexById ? rawData : indexData(rawData);
  const seed = normalizeSeed(options.seed ?? 20260401);
  const planned = planIncidentSchedule(seed);

  const departments = {};
  for (const deptId of DEPARTMENTS) {
    const opex = data.opexByDept.get(deptId);
    departments[deptId] = {
      id: deptId,
      capexOwned: [],
      elasticOpexId: opex ? opex.id : '',
      elasticOpexActive: false,
      elasticIdleSeconds: 0,
      idleWarning: false,
      activeHazard: null,
    };
  }

  const starterStaffRaw = data.upgrades.starterStaff || [
    { id: 'st_1', name: 'Alice', initials: 'AL', role: 'sec', room: 'sec', monthlySalary: 15000 },
    { id: 'st_2', name: 'Marcus', initials: 'MA', role: 'infra', room: 'infra', monthlySalary: 14500 },
    { id: 'st_3', name: 'Priya', initials: 'PR', role: 'cx', room: 'cx', monthlySalary: 12000 },
  ];

  const staff = starterStaffRaw.map((member, idx) => {
    const arch = data.archetypeByRole.get(member.role);
    const sprintSpeed = arch?.sprintSpeed ?? (member.role === 'generalist' ? 1.35 : 1.0);
    return {
      id: member.id || `st_${idx + 1}`,
      name: member.name,
      initials: member.initials || member.name.slice(0, 2).toUpperCase(),
      role: member.role,
      room: member.room || arch?.homeRoom || 'dev',
      originRoom: null,
      targetRoom: null,
      transitProgress: 0,
      transitDurationSec: STANDARD_TRANSIT_SEC / sprintSpeed,
      burnout: 0,
      monthlySalary: member.monthlySalary ?? arch?.monthlySalary ?? 14000,
      hiredMonth: 1,
    };
  });

  const state = {
    seed,
    rngState: planned.rngState,
    phase: options.skipTitle ? 'running' : 'title',
    speed: options.skipTitle ? 1 : 0,
    elapsedSec: 0,
    month: 1,
    monthProgress: 0,
    quarter: 1,
    simTick: 0,
    tickAccumulator: 0,

    treasury: {
      cash: STARTING_CASH,
      grossMonthlyRevenue: 0,
      monthlyPayroll: 0,
      monthlyCapexUpkeep: 0,
      monthlyElasticOpex: 0,
      activeHazardDrainPerSec: 0,
      netMonthlyCashFlow: 0,
      effectiveNetMonthlyCashFlow: 0,
      monthActualProfit: 0,
      runwayMonths: null,
      overdraftActive: false,
      cumulativeSpend: {
        capex: 0,
        elasticOpex: 0,
        payroll: 0,
        incidentLoss: 0,
        initiativeCost: 0,
      },
    },

    kpis: {
      aiExposure: 15,
      securityPosture: 55,
      systemUptime: 98,
      customerTrust: 85,
    },

    modifiers: {
      devRevenueMultiplier: 1.0,
      aiExposureGrowthBonus: 0,
      securityDrainBonus: 0,
      infraCapacityBonus: 0,
      cxTrustBufferBonus: 0,
      elasticOpexDiscount: 0,
      threatSeverityBonus: 0,
    },

    departments,
    staff,
    nextStaffSeq: staff.length + 1,

    boardHistory: [],
    quarterlyResults: [],
    missedQuarterStreak: 0,
    activeInitiatives: [],
    pendingInitiativeChoices: [],

    triggeredIncidentIds: [],
    plannedIncidentMonths: planned.schedule,
    activeIncident: null,
    incidentHistory: [],
    lastBoardMemo: null,
    missedBlueOptions: [],

    settings: {
      autoResumeIncidents: Boolean(options.autoResumeIncidents),
    },

    onboardingFlags: {
      firstSpend: false,
      firstMove: false,
      firstIdleNudge: false,
      ignitionComplete: false,
    },

    defeatReason: null,
    summary: null,
  };

  attachData(state, data);
  return state;
}

function cloneHazard(hazard) {
  if (!hazard) return null;
  return {
    ...hazard,
    perSecDrain: { ...hazard.perSecDrain },
    cascadeOnExpire: hazard.cascadeOnExpire
      ? {
          ...hazard.cascadeOnExpire,
          kpiDeltas: hazard.cascadeOnExpire.kpiDeltas
            ? { ...hazard.cascadeOnExpire.kpiDeltas }
            : {},
        }
      : null,
  };
}

export function cloneState(state) {
  const departments = {};
  for (const deptId of DEPARTMENTS) {
    const d = state.departments[deptId];
    departments[deptId] = {
      ...d,
      capexOwned: d.capexOwned.slice(),
      activeHazard: cloneHazard(d.activeHazard),
    };
  }

  const next = {
    ...state,
    treasury: {
      ...state.treasury,
      cumulativeSpend: { ...state.treasury.cumulativeSpend },
    },
    kpis: { ...state.kpis },
    modifiers: { ...state.modifiers },
    departments,
    staff: state.staff.map((m) => ({ ...m })),
    boardHistory: state.boardHistory.map((h) => ({ ...h })),
    quarterlyResults: state.quarterlyResults.map((q) => ({ ...q })),
    activeInitiatives: state.activeInitiatives.slice(),
    pendingInitiativeChoices: state.pendingInitiativeChoices.map((c) => ({
      ...c,
      kpiDeltas: c.kpiDeltas ? { ...c.kpiDeltas } : {},
      modifierDeltas: c.modifierDeltas ? { ...c.modifierDeltas } : {},
    })),
    triggeredIncidentIds: state.triggeredIncidentIds.slice(),
    plannedIncidentMonths: state.plannedIncidentMonths.map((p) => ({ ...p })),
    activeIncident: state.activeIncident
      ? {
          ...state.activeIncident,
          options: state.activeIncident.options.map((o) => ({
            ...o,
            kpiDeltas: o.kpiDeltas ? { ...o.kpiDeltas } : {},
            hazards: (o.hazards || []).map((hz) => ({
              ...hz,
              perSecDrain: { ...(hz.perSecDrain || {}) },
              cascadeOnExpire: hz.cascadeOnExpire
                ? {
                    ...hz.cascadeOnExpire,
                    kpiDeltas: hz.cascadeOnExpire.kpiDeltas
                      ? { ...hz.cascadeOnExpire.kpiDeltas }
                      : {},
                  }
                : null,
            })),
          })),
        }
      : null,
    incidentHistory: state.incidentHistory.map((h) => ({ ...h })),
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
  for (const key of ['aiExposure', 'securityPosture', 'systemUptime', 'customerTrust']) {
    if (typeof deltas[key] === 'number' && Number.isFinite(deltas[key])) {
      state.kpis[key] = clamp(state.kpis[key] + deltas[key], 0, 100);
    }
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
