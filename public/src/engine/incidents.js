/**
 * Incident Director — Live Office Feed Alerts, 20s Auto-Expire, Seeded Ambiguous Responses,
 * and Active Room Event Countdown Bars.
 * Pure zero-DOM ES module matching docs/CONTRACTS.md (Gameplay Refinements Iteration 3).
 */

import { nextFloat, normalizeSeed } from './rng.js';
import {
  ALERT_TIMEOUT_SEC,
  AUTO_EXPIRE_COST_MULT,
  AUTO_EXPIRE_EXTRA_KPI_HIT,
  AUTO_EXPIRE_WORK_MULT,
  DEPARTMENTS,
  MONTH12_MAX_ALERT_PROGRESS,
  MONTH_DURATION_SEC,
  POACHING_MISSED_TRAIT_HIT,
  ROOM_CHAT_LABEL,
  applyCrowdingCurve,
  applyKpiDeltas,
  clamp,
  cloneAlert,
  hasOwnedUpgrade,
  pickRoomSpeaker,
  pushMemo,
  pushTimelineEvent,
  round2,
  roundMoney,
  spendCash,
  syncHumanDeploySlots,
} from './state.js';
import { getEffectiveRoomOutput } from './staff.js';
import { getSecurityIncidentMultiplier } from './economics.js';

const TRAIT_KEYS = ['productQuality', 'securityPosture', 'systemUptime', 'customerTrust'];
const MAX_NEGATIVE_DRAIN_PER_MONTH = -35;

// Roll helpers consume a local stream holder ({ rngState }) — never the shared state.rngState —
// so player-driven RNG consumers (HR refreshes, drift) cannot shift incident/poaching outcomes.
function makeStream(state, label) {
  return { rngState: normalizeSeed(`${state.seed}:${label}`) };
}

function rollRangeInt(state, range) {
  if (!Array.isArray(range) || range.length === 0) return 0;
  const rawLo = Number(range[0] ?? 0);
  const rawHi = Number(range[1] ?? rawLo);
  const lo = Math.round(Math.min(rawLo, rawHi));
  const hi = Math.round(Math.max(rawLo, rawHi));
  if (hi <= lo) return lo;
  const r = nextFloat(state.rngState);
  state.rngState = r.nextState;
  return Math.min(hi, Math.max(lo, lo + Math.floor(r.value * (hi - lo + 1))));
}

function rollRangeNumber(state, range) {
  if (!Array.isArray(range) || range.length === 0) return 0;
  const rawLo = Number(range[0] ?? 0);
  const rawHi = Number(range[1] ?? rawLo);
  const lo = Math.min(rawLo, rawHi);
  const hi = Math.max(rawLo, rawHi);
  if (hi <= lo) return lo;
  if (Number.isInteger(lo) && Number.isInteger(hi)) {
    return rollRangeInt(state, [lo, hi]);
  }
  const r = nextFloat(state.rngState);
  state.rngState = r.nextState;
  return round2(lo + r.value * (hi - lo));
}

function sanitizeDrainPerMonth(raw) {
  const out = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const key of TRAIT_KEYS) {
    const val = raw[key];
    if (typeof val === 'number' && Number.isFinite(val) && val !== 0) {
      out[key] = round2(Math.max(MAX_NEGATIVE_DRAIN_PER_MONTH, val));
    }
  }
  return out;
}

function mergeDrainPerMonth(existing, incoming) {
  const merged = {};
  for (const key of TRAIT_KEYS) {
    const a = typeof existing?.[key] === 'number' ? existing[key] : 0;
    const b = typeof incoming?.[key] === 'number' ? incoming[key] : 0;
    const sum = a + b;
    if (sum !== 0) {
      merged[key] = round2(Math.max(MAX_NEGATIVE_DRAIN_PER_MONTH, sum));
    }
  }
  return merged;
}

export function selectIncidentForQuarter(state, data, quarter, stream = state) {
  const catalog = data?.incidents || [];
  if (catalog.length === 0) return null;

  const used = new Set(state.triggeredIncidentIds || []);
  const qPool = catalog.filter((inc) => !used.has(inc.id) && inc.quarter === quarter);
  const pool = qPool.length > 0 ? qPool : catalog.filter((inc) => !used.has(inc.id));
  if (pool.length === 0) return null;

  const r = nextFloat(stream.rngState);
  stream.rngState = r.nextState;
  const idx = Math.min(pool.length - 1, Math.floor(r.value * pool.length));
  return pool[idx];
}

/**
 * Recompute Blue Option lock status live from owned upgrades (an upgrade can finish
 * during the 20s alert countdown).
 */
export function refreshBlueOptionLock(state, alert) {
  if (!alert) return alert;
  const upgradeId = alert.blueOptionUpgradeId || null;
  const unlocked = Boolean(upgradeId && hasOwnedUpgrade(state, upgradeId));
  alert.blueOptionUnlocked = unlocked;
  for (const opt of alert.options || []) {
    if (opt.isBlue) {
      opt.locked = !hasOwnedUpgrade(state, opt.requiredUpgradeId || upgradeId);
    }
  }
  return alert;
}

export function buildPendingAlert(state, data, incidentDef) {
  const blueDef = incidentDef.blueOption;
  const upgradeId = blueDef?.requiredUpgradeId || null;
  const upgradeDef = upgradeId ? data.capexById.get(upgradeId) : null;
  const blueUnlocked = Boolean(upgradeId && hasOwnedUpgrade(state, upgradeId));

  const standardOptions = (incidentDef.options || []).map((opt) => ({
    ...opt,
    isBlue: false,
    locked: false,
    isWorstDefault: Boolean(opt.isWorstDefault),
  }));

  // Deterministic option shuffle derived purely from seed + incidentId (does not advance state.rngState)
  const orderSeed = normalizeSeed(`${state.seed}:${incidentDef.id}:opt_order`);
  const shouldFlip = nextFloat(orderSeed).value >= 0.5;
  if (standardOptions.length === 2 && shouldFlip) {
    [standardOptions[0], standardOptions[1]] = [standardOptions[1], standardOptions[0]];
  }

  const options = [...standardOptions];
  if (blueDef) {
    options.push({
      ...blueDef,
      isBlue: true,
      locked: !blueUnlocked,
      isWorstDefault: false,
      requiredUpgradeId: upgradeId,
      requiredUpgradeName: upgradeDef?.name || upgradeId,
    });
  }

  const seq = (state.pendingAlerts?.length || 0) + (state.triggeredIncidentIds?.length || 0) + 1;
  return cloneAlert({
    id: `alert_${incidentDef.id}_${state.simTick}_${seq}`,
    incidentId: incidentDef.id,
    quarter: incidentDef.quarter || state.quarter,
    title: incidentDef.title,
    summary: incidentDef.summary,
    category: incidentDef.category,
    severity: incidentDef.severity || 1,
    damageProfile: incidentDef.damageProfile || 'short_term',
    remainingSec: ALERT_TIMEOUT_SEC,
    totalSec: ALERT_TIMEOUT_SEC,
    blueOptionUnlocked: blueUnlocked,
    blueOptionUpgradeId: upgradeId,
    blueOptionUpgradeName: upgradeDef?.name || upgradeId,
    options,
  });
}

export function queueAlert(state, data, incidentDef) {
  if (!incidentDef) return [];
  if (!Array.isArray(state.pendingAlerts)) state.pendingAlerts = [];

  const alert = buildPendingAlert(state, data, incidentDef);
  state.pendingAlerts.push(alert);

  if (!state.triggeredIncidentIds.includes(incidentDef.id)) {
    state.triggeredIncidentIds.push(incidentDef.id);
  }

  pushMemo(state, `◆ Alert: ${alert.title} — respond below!`, 'bad', {
    sender: 'ALERT',
    senderKind: 'alert',
    isAlertNotice: true,
  });

  return [
    {
      type: 'ALERT_ADDED',
      alertId: alert.id,
      incidentId: alert.incidentId,
      title: alert.title,
      category: alert.category,
      severity: alert.severity,
      quarter: alert.quarter,
      blueOptionUnlocked: alert.blueOptionUnlocked,
    },
  ];
}

export function checkScheduledIncidents(state, data) {
  if (state.phase !== 'running') return [];
  // Never overlap a new scheduled incident alert with an active pending alert (including poaching)
  if ((state.pendingAlerts || []).length > 0) return [];
  const events = [];
  const monthDurationSec = data?.fiscalCalendar?.monthDurationSec ?? MONTH_DURATION_SEC;

  const incidentSlots = state.plannedIncidentMonths || [];
  for (let slotIdx = 0; slotIdx < incidentSlots.length; slotIdx += 1) {
    const slot = incidentSlots[slotIdx];
    if (slot.triggered) continue;
    const dueNow = state.month === slot.month && state.monthProgress >= slot.triggerProgress;
    const missedMonth = state.month > slot.month;
    if (dueNow || missedMonth) {
      slot.triggered = true;
      // A held-back alert must never fire with less than a full countdown left in Month 12
      if (state.month === 12 && (1 - state.monthProgress) * monthDurationSec < ALERT_TIMEOUT_SEC) {
        continue;
      }
      const quarter = slot.quarter || Math.ceil(slot.month / 3);
      const stream = makeStream(state, `inc_slot:${slot.id || slotIdx}`);
      const incDef = selectIncidentForQuarter(state, data, quarter, stream);
      if (incDef) {
        events.push(...queueAlert(state, data, incDef));
        break;
      }
    }
  }

  return events;
}

function getWorstDefaultScore(opt) {
  const maxCost = Array.isArray(opt.costRange) ? Number(opt.costRange[1] ?? opt.costRange[0] ?? 0) : 0;
  const totalMaxWork = (opt.roomImpacts || []).reduce(
    (sum, imp) => sum + (Array.isArray(imp.workRange) ? Number(imp.workRange[1] ?? imp.workRange[0] ?? 0) : 0),
    0
  );
  const kpiHit = Object.values(opt.immediateKpiRanges || {}).reduce((sum, rng) => {
    const lo = Array.isArray(rng) ? Number(rng[0] ?? 0) : 0;
    return sum + Math.max(0, -lo);
  }, 0);
  return maxCost / 1000 + totalMaxWork + kpiHit * 2;
}

export function pickWorstDefaultOption(alert) {
  const options = alert?.options || [];
  if (options.length === 0) return null;

  const flagged = options.find((o) => !o.isBlue && o.isWorstDefault === true);
  if (flagged) return flagged;

  const standard = options.filter((o) => !o.isBlue);
  const pool = standard.length > 0 ? standard : options;
  let worst = pool[0];
  let bestScore = getWorstDefaultScore(worst);
  for (let i = 1; i < pool.length; i += 1) {
    const sc = getWorstDefaultScore(pool[i]);
    if (sc > bestScore) {
      bestScore = sc;
      worst = pool[i];
    }
  }
  return worst;
}

const ROOM_TO_TRAIT = {
  dev: 'productQuality',
  sec: 'securityPosture',
  infra: 'systemUptime',
  cx: 'customerTrust',
};

export function buildAutoExpiredOption(alert) {
  const baseOpt = pickWorstDefaultOption(alert);
  const standard = (alert?.options || []).filter((o) => !o.isBlue);

  const maxCostLo = standard.length > 0 ? Math.max(...standard.map((o) => o.costRange?.[0] ?? 0)) : 0;
  const maxCostHi =
    standard.length > 0 ? Math.max(...standard.map((o) => o.costRange?.[1] ?? o.costRange?.[0] ?? 0)) : 0;
  const costLo = Math.round(maxCostLo * AUTO_EXPIRE_COST_MULT);
  const costHi = Math.max(costLo + 4000, Math.round(maxCostHi * AUTO_EXPIRE_COST_MULT));
  const costRange = [costLo, costHi];

  const affectedTraitsSet = new Set();
  for (const opt of standard) {
    for (const trait of opt.affectedTraits || []) {
      affectedTraitsSet.add(trait);
    }
  }
  const affectedTraits = [...affectedTraitsSet];

  const kpiTraitKeys = new Set(affectedTraits);
  for (const opt of standard) {
    if (opt.immediateKpiRanges && typeof opt.immediateKpiRanges === 'object') {
      for (const k of Object.keys(opt.immediateKpiRanges)) {
        kpiTraitKeys.add(k);
      }
    }
  }

  const extraHit = Math.abs(AUTO_EXPIRE_EXTRA_KPI_HIT);
  const immediateKpiRanges = {};
  for (const trait of kpiTraitKeys) {
    let minLo = 0;
    let minHi = 0;
    for (const opt of standard) {
      const rng = opt.immediateKpiRanges?.[trait];
      const rLo = Array.isArray(rng) && rng.length > 0 ? Number(rng[0] ?? 0) : 0;
      const rHi = Array.isArray(rng) && rng.length > 0 ? Number(rng[1] ?? rng[0] ?? 0) : 0;
      if (rLo < minLo) minLo = rLo;
      if (rHi < minHi) minHi = rHi;
    }
    const hi = Math.min(-2, minHi - extraHit);
    const lo = Math.min(hi - 2, minLo - extraHit);
    immediateKpiRanges[trait] = [lo, hi];
  }

  const roomMap = new Map();
  for (const opt of standard) {
    for (const imp of opt.roomImpacts || []) {
      if (!imp?.room) continue;
      let entry = roomMap.get(imp.room);
      if (!entry) {
        entry = {
          room: imp.room,
          title: imp.title || alert?.title || 'Escalated Crisis',
          maxWorkLo: 0,
          maxWorkHi: 0,
          drains: {},
        };
        roomMap.set(imp.room, entry);
      }
      const wLo = Number(imp.workRange?.[0] ?? 0);
      const wHi = Number(imp.workRange?.[1] ?? imp.workRange?.[0] ?? 0);
      if (wHi >= entry.maxWorkHi && imp.title) {
        entry.title = imp.title;
      }
      if (wLo > entry.maxWorkLo) entry.maxWorkLo = wLo;
      if (wHi > entry.maxWorkHi) entry.maxWorkHi = wHi;
      if (imp.drainPerMonth && typeof imp.drainPerMonth === 'object') {
        for (const [trait, val] of Object.entries(imp.drainPerMonth)) {
          if (typeof val === 'number' && Number.isFinite(val) && val < 0) {
            const cur = entry.drains[trait] ?? 0;
            if (val < cur) entry.drains[trait] = val;
          }
        }
      }
    }
  }

  const roomImpacts = [];
  for (const entry of roomMap.values()) {
    const workLo = Math.ceil(entry.maxWorkLo * AUTO_EXPIRE_WORK_MULT);
    const workHi = Math.max(workLo, Math.ceil(entry.maxWorkHi * AUTO_EXPIRE_WORK_MULT));
    const drainPerMonth = {};
    let totalAbsDrain = 0;
    for (const [trait, minDrain] of Object.entries(entry.drains)) {
      const scaled = Math.max(MAX_NEGATIVE_DRAIN_PER_MONTH, Math.round(minDrain * 1.15));
      drainPerMonth[trait] = scaled;
      totalAbsDrain += Math.abs(Math.min(0, scaled));
    }
    roomImpacts.push({
      room: entry.room,
      title: entry.title,
      workRange: [workLo, workHi],
      drainPerMonth,
      _sortScore: workHi + totalAbsDrain,
    });
  }

  roomImpacts.sort((a, b) => b._sortScore - a._sortScore);
  const cappedImpacts = roomImpacts.slice(0, 3).map(({ _sortScore, ...imp }) => imp);

  return {
    ...(baseOpt || {}),
    id: baseOpt?.id || 'opt_auto_expired',
    label: baseOpt?.label || 'Unanswered Crisis',
    isBlue: false,
    locked: false,
    isWorstDefault: true,
    isAutoEscalated: true,
    damageProfile: 'both',
    costRange,
    affectedTraits,
    immediateKpiRanges,
    roomImpacts: cappedImpacts,
    kpiDeltas: baseOpt?.kpiDeltas ? { ...baseOpt.kpiDeltas } : undefined,
    resolutionMemo: 'Alert ignored too long — crisis escalated out of control!',
  };
}

function computeRoomSpeed(state, deptId, data) {
  const outputs = [];
  for (const unit of state.staff) {
    if (unit.targetRoom || unit.room !== deptId) continue;
    outputs.push(getEffectiveRoomOutput(state, unit, deptId, data));
  }
  return applyCrowdingCurve(outputs);
}

function hasActiveMovingCrisis(state, data) {
  for (const deptId of DEPARTMENTS) {
    if (!state.departments?.[deptId]?.activeEvent) continue;
    if (computeRoomSpeed(state, deptId, data) > 0) return true;
  }
  return false;
}

export function checkScheduledPoaching(state, data) {
  if (state.phase !== 'running') return [];
  // Never overlap a poaching alert with any pending alert (incident or poaching)
  if ((state.pendingAlerts || []).length > 0) return [];
  // Defer poaching while staff are actively clearing a room crisis (unless past Month-12 cutoff)
  const atMonth12Cutoff = state.month === 12 && state.monthProgress >= MONTH12_MAX_ALERT_PROGRESS;
  if (!atMonth12Cutoff && hasActiveMovingCrisis(state, data)) return [];
  const events = [];
  const monthDurationSec = data?.fiscalCalendar?.monthDurationSec ?? MONTH_DURATION_SEC;

  const poachSlots = state.plannedPoachingSlots || [];
  for (let slotIdx = 0; slotIdx < poachSlots.length; slotIdx += 1) {
    const slot = poachSlots[slotIdx];
    if (slot.triggered) continue;
    const dueNow = state.month === slot.month && state.monthProgress >= slot.triggerProgress;
    const missedMonth = state.month > slot.month;
    if (!dueNow && !missedMonth) continue;

    slot.triggered = true;
    // Never fire with less than a full countdown left in Month 12
    if (state.month === 12 && (1 - state.monthProgress) * monthDurationSec < ALERT_TIMEOUT_SEC) {
      continue;
    }
    const humans = state.staff.filter((u) => u.kind === 'human');
    if (humans.length < 2) continue;

    const pendingPoachIds = new Set(
      (state.pendingAlerts || [])
        .filter((a) => a.kind === 'poaching' && a.targetStaffId)
        .map((a) => a.targetStaffId)
    );
    const eligible = humans.filter((h) => !pendingPoachIds.has(h.id));
    if (eligible.length === 0) continue;

    // Prefer peak single-room skill, longest tenure, active-room skill, then id
    eligible.sort((a, b) => {
      const peakA = Math.max(...DEPARTMENTS.map((d) => a.skills?.[d] || 0));
      const peakB = Math.max(...DEPARTMENTS.map((d) => b.skills?.[d] || 0));
      if (Math.abs(peakB - peakA) > 0.001) return peakB - peakA;
      const tenureDiff = (a.hiredMonth || 1) - (b.hiredMonth || 1);
      if (tenureDiff !== 0) return tenureDiff;
      const activeA = a.skills?.[a.room] || 0;
      const activeB = b.skills?.[b.room] || 0;
      if (Math.abs(activeB - activeA) > 0.001) return activeB - activeA;
      return String(a.id).localeCompare(String(b.id));
    });
    const topPool = eligible.slice(0, Math.min(2, eligible.length));
    const poachStream = makeStream(state, `poach_slot:${slot.id || slotIdx}`);
    const r = nextFloat(poachStream.rngState);
    const target = topPool[Math.min(topPool.length - 1, Math.floor(r.value * topPool.length))];

    if (!Array.isArray(state.pendingAlerts)) state.pendingAlerts = [];
    const seq = (state.pendingAlerts.length || 0) + (state.triggeredIncidentIds?.length || 0) + state.simTick + 1;
    const alert = cloneAlert({
      id: `alert_poach_${target.id}_${state.simTick}_${seq}`,
      incidentId: `poach_${target.id}_q${slot.quarter || state.quarter}`,
      kind: 'poaching',
      targetStaffId: target.id,
      targetStaffName: target.name,
      quarter: slot.quarter || state.quarter,
      title: `Poaching Alert: ${target.name}`,
      category: 'retention',
      severity: 2,
      damageProfile: 'short_term',
      summary: `A rival AI startup just sent ${target.name} an aggressive offer to jump ship.`,
      remainingSec: ALERT_TIMEOUT_SEC,
      totalSec: ALERT_TIMEOUT_SEC,
      blueOptionUnlocked: false,
      blueOptionUpgradeId: null,
      blueOptionUpgradeName: null,
      options: [
        {
          id: 'opt_poach_bonus',
          label: 'Pay Retention Bonus',
          description: `Offer a one-time retention package to keep ${target.name} focused and energized.`,
          isWorstDefault: false,
          isBlue: false,
          locked: false,
          damageProfile: 'short_term',
          costRange: [25000, 42000],
          affectedTraits: [],
          effectHint: `Keeps ${target.name} · Reduces burnout`,
          retentionAction: 'bonus',
          roomImpacts: [],
          resolutionMemo: `${target.name} accepted the retention bonus and is staying!`,
        },
        {
          id: 'opt_poach_raise',
          label: 'Match Competitor Salary',
          description: `Avoid upfront cash drain by bumping ${target.name}'s monthly compensation.`,
          isWorstDefault: false,
          isBlue: false,
          locked: false,
          damageProfile: 'long_term',
          costRange: [0, 0],
          salaryDeltaRange: [2500, 4500],
          affectedTraits: [],
          effectHint: `Keeps ${target.name} · +$2.5k–$4.5k/mo payroll`,
          retentionAction: 'raise',
          roomImpacts: [],
          resolutionMemo: `Matched rival offer to retain ${target.name}.`,
        },
        {
          id: 'opt_poach_walk',
          label: `Let ${target.name} Walk`,
          description: "Hold the budget line and let them take the rival offer. You'll need to backfill in HR.",
          isWorstDefault: true,
          isBlue: false,
          locked: false,
          damageProfile: 'long_term',
          costRange: [0, 0],
          affectedTraits: [],
          effectHint: `Loses ${target.name} permanently`,
          retentionAction: 'depart',
          roomImpacts: [],
          resolutionMemo: `${target.name} left for a rival startup.`,
        },
      ],
    });

    state.pendingAlerts.push(alert);
    pushMemo(state, `◆ Poaching Alert: ${target.name} — respond below!`, 'bad', {
      sender: 'ALERT',
      senderKind: 'alert',
      isAlertNotice: true,
    });
    events.push({
      type: 'ALERT_ADDED',
      alertId: alert.id,
      incidentId: alert.incidentId,
      kind: 'poaching',
      targetStaffId: target.id,
      title: alert.title,
      category: 'retention',
      severity: 2,
      quarter: alert.quarter,
      blueOptionUnlocked: false,
    });
    break;
  }

  return events;
}

export function executeIncidentOption(state, data, alert, opt, options = {}) {
  const autoExpired = Boolean(options.autoExpired);
  const events = [];
  // Per-(incident, option) deterministic roll stream; never touches state.rngState
  const rolls = makeStream(state, `roll:${alert.incidentId}:${opt.id}`);

  // Special handling for Talent Poaching retention dilemmas
  if (opt.retentionAction) {
    const costRange = Array.isArray(opt.costRange) ? opt.costRange : [0, 0];
    let rolledCost = 0;
    let rolledKpis = {};
    const targetIdx = state.staff.findIndex((u) => u.id === alert.targetStaffId);
    const targetUnit = targetIdx >= 0 ? state.staff[targetIdx] : null;
    const targetName = targetUnit?.name || alert.targetStaffName || 'Teammate';

    if (opt.retentionAction === 'bonus') {
      if (!targetUnit) {
        pushMemo(
          state,
          `${targetName} already departed before the retention bonus reached them — $0 charged.`,
          'warn',
          { sender: 'HR Desk', senderKind: 'exec' }
        );
      } else {
        rolledCost = Math.max(0, roundMoney(rollRangeInt(rolls, costRange)));
        spendCash(state, 'hrFees', rolledCost, { affectsActualProfit: true, subCategory: 'hrShocks' });
        targetUnit.burnout = clamp((targetUnit.burnout || 0) - 15, 0, 100);
        pushMemo(
          state,
          `Thanks for the $${Math.round(rolledCost / 1000)}k bonus — I'm staying! (-15% burnout)`,
          'good',
          { sender: targetName, senderKind: 'human' }
        );
      }
    } else if (opt.retentionAction === 'raise') {
      if (!targetUnit) {
        pushMemo(
          state,
          `${targetName} already departed before the counter-offer reached them — no raise applied.`,
          'warn',
          { sender: 'HR Desk', senderKind: 'exec' }
        );
      } else {
        const sRange = Array.isArray(opt.salaryDeltaRange) ? opt.salaryDeltaRange : [2500, 4500];
        const rawDelta = rollRangeInt(rolls, sRange);
        const salaryDelta = Math.round(rawDelta / 500) * 500;
        targetUnit.monthlySalary = (targetUnit.monthlySalary || 0) + salaryDelta;
        pushMemo(
          state,
          `Appreciate the +$${(salaryDelta / 1000).toFixed(1)}k/mo match — staying put!`,
          'warn',
          { sender: targetName, senderKind: 'human' }
        );
      }
    } else if (opt.retentionAction === 'depart') {
      if (targetIdx >= 0) {
        const [removed] = state.staff.splice(targetIdx, 1);
        syncHumanDeploySlots(state, getEffectiveRoomOutput);
        if (autoExpired) {
          const trait = ROOM_TO_TRAIT[removed.room];
          if (trait) {
            rolledKpis = { [trait]: POACHING_MISSED_TRAIT_HIT };
            applyKpiDeltas(state, rolledKpis);
          }
          pushMemo(
            state,
            `Walked out without a handoff! (${POACHING_MISSED_TRAIT_HIT} dept score)`,
            'bad',
            { sender: removed.name, senderKind: 'human' }
          );
        } else {
          pushMemo(state, 'Taking the rival offer — wishing the team all the best!', 'bad', {
            sender: removed.name,
            senderKind: 'human',
          });
        }
        events.push({
          type: 'STAFF_DEPARTED',
          staffId: removed.id,
          name: removed.name,
          reason: autoExpired ? 'poaching_missed' : 'poaching_declined',
        });
      } else {
        pushMemo(state, `${targetName} had already departed.`, 'warn', {
          sender: 'HR Desk',
          senderKind: 'exec',
        });
      }
    }

    const memo = opt.resolutionMemo || `${alert.title} resolved.`;
    const mp = Number(clamp(state.monthProgress || 0, 0, 1).toFixed(3));
    const timelineX = Number(((state.month - 1) + mp).toFixed(3));
    state.incidentHistory.push({
      id: alert.incidentId,
      alertId: alert.id,
      kind: alert.kind || 'poaching',
      title: alert.title,
      optionId: opt.id,
      usedBlueOption: false,
      autoExpired,
      rolledCost,
      rolledKpis,
      roomsAffected: [],
      memo,
      month: state.month,
      monthProgress: mp,
      timelineX,
    });
    pushTimelineEvent(state, {
      kind: 'incident',
      label: alert.title,
      icon: '◆',
      tone: (autoExpired || opt.retentionAction === 'depart') ? 'crimson' : 'amber',
    });

    events.unshift({
      type: 'INCIDENT_OPTION_CHOSEN',
      alertId: alert.id,
      incidentId: alert.incidentId,
      optionId: opt.id,
      usedBlueOption: false,
      autoExpired,
      rolledCost,
      roomsAffected: [],
    });
    events.push({
      type: 'EVENT_EXECUTED',
      alertId: alert.id,
      incidentId: alert.incidentId,
      title: alert.title,
      optionId: opt.id,
      autoExpired,
      rolledCost,
      rolledKpis,
      impacts: [],
    });

    return { events, rolledCost, rolledKpis, impacts: [] };
  }

  // 1. Deterministic cost roll from costRange [lo, hi] (scaled by security posture for standard options)
  const secMult = opt.isBlue ? 1.0 : getSecurityIncidentMultiplier(state.kpis.securityPosture);
  const costRange = Array.isArray(opt.costRange) ? opt.costRange : [0, 0];
  const rawCost = Math.max(0, roundMoney(rollRangeInt(rolls, costRange)));
  const rolledCost = opt.isBlue ? rawCost : Math.max(0, roundMoney(rawCost * secMult));
  spendCash(state, 'incidentLoss', rolledCost, { affectsActualProfit: true });

  // 2. Deterministic immediate KPI deltas from immediateKpiRanges
  const rolledKpis = {};
  if (opt.immediateKpiRanges && typeof opt.immediateKpiRanges === 'object') {
    for (const key of TRAIT_KEYS) {
      const range = opt.immediateKpiRanges[key];
      if (Array.isArray(range) && range.length > 0) {
        rolledKpis[key] = rollRangeNumber(rolls, range);
      }
    }
    applyKpiDeltas(state, rolledKpis);
  }

  // 3. Apply roomImpacts as red activeEvent bars (stacking cleanly when overlapping)
  const appliedImpacts = [];
  for (const impact of opt.roomImpacts || []) {
    if (!DEPARTMENTS.includes(impact.room)) continue;
    const dept = state.departments[impact.room];
    const rawWork = Math.max(1, rollRangeInt(rolls, impact.workRange || [16, 24]));
    const work = opt.isBlue ? rawWork : Math.max(1, Math.round(rawWork * secMult));
    const drain = sanitizeDrainPerMonth(impact.drainPerMonth);
    const speed = computeRoomSpeed(state, impact.room, data);
    const title = impact.title || alert.title;

    if (!dept.activeEvent) {
      dept.activeEvent = {
        id: `evt_${alert.incidentId}_${impact.room}_${state.simTick}_${(state.incidentHistory?.length || 0) + 1}`,
        incidentId: alert.incidentId,
        title,
        room: impact.room,
        workRemaining: work,
        workTotal: work,
        currentSpeed: speed,
        drainPerMonth: drain,
        resolutionMemo: opt.resolutionMemo || `Resolved: ${title}`,
      };
    } else {
      dept.activeEvent.workRemaining = round2(dept.activeEvent.workRemaining + work);
      dept.activeEvent.workTotal = round2(dept.activeEvent.workTotal + work);
      dept.activeEvent.drainPerMonth = mergeDrainPerMonth(dept.activeEvent.drainPerMonth, drain);
      dept.activeEvent.currentSpeed = speed;
      if (title && dept.activeEvent.title !== title && !dept.activeEvent.title.endsWith(' (+)')) {
        dept.activeEvent.title = `${title} (+)`;
      }
      if (opt.resolutionMemo) {
        dept.activeEvent.resolutionMemo = opt.resolutionMemo;
      }
    }

    appliedImpacts.push({
      room: impact.room,
      title,
      work,
      drainPerMonth: { ...drain },
    });
  }

  // Record missed Blue Options at resolution/expiry time (not queue time) so an upgrade that
  // finished mid-countdown never produces a false miss.
  if (
    !opt.isBlue &&
    alert.blueOptionUpgradeId &&
    !hasOwnedUpgrade(state, alert.blueOptionUpgradeId) &&
    !state.missedBlueOptions.some((m) => m.incidentId === alert.incidentId)
  ) {
    const blueOpt = (alert.options || []).find((o) => o.isBlue);
    state.missedBlueOptions.push({
      incidentId: alert.incidentId,
      incidentTitle: alert.title,
      requiredUpgradeId: alert.blueOptionUpgradeId,
      upgradeName: alert.blueOptionUpgradeName,
      blueOptionLabel: blueOpt?.label || '',
    });
  }

  const roomsAffected = appliedImpacts.map((imp) => imp.room);
  const memo = opt.resolutionMemo || `${alert.title} resolved.`;
  const mp = Number(clamp(state.monthProgress || 0, 0, 1).toFixed(3));
  const timelineX = Number(((state.month - 1) + mp).toFixed(3));
  const historyEntry = {
    id: alert.incidentId,
    alertId: alert.id,
    kind: alert.kind || 'incident',
    title: alert.title,
    optionId: opt.id,
    usedBlueOption: Boolean(opt.isBlue),
    autoExpired,
    rolledCost,
    securityMultiplier: secMult,
    rolledKpis,
    roomsAffected,
    memo,
    month: state.month,
    monthProgress: mp,
    timelineX,
  };
  state.incidentHistory.push(historyEntry);
  if (opt.isBlue) {
    pushTimelineEvent(state, {
      kind: 'blue_option',
      label: alert.title,
      icon: '✦',
      tone: 'cobalt',
    });
  } else {
    pushTimelineEvent(state, {
      kind: 'incident',
      label: alert.title,
      icon: '◆',
      tone: autoExpired ? 'crimson' : 'amber',
    });
  }

  if (autoExpired) {
    pushMemo(state, `Missed alert: ${alert.title} — worst-case impact struck!`, 'bad', {
      sender: 'ALERT',
      senderKind: 'alert',
      isAlertNotice: true,
    });
  } else {
    const costLabel = rolledCost > 0 ? ` (-$${Math.round(rolledCost / 1000)}k)` : '';
    const speaker = pickRoomSpeaker(state, roomsAffected[0] || null);
    if (opt.isBlue) {
      pushMemo(state, `✦ ${alert.title}: ${opt.label}`, 'info', {
        sender: speaker.name,
        senderKind: speaker.kind,
      });
    } else {
      pushMemo(state, `On it — ${opt.label}${costLabel} (${alert.title}).`, 'warn', {
        sender: speaker.name,
        senderKind: speaker.kind,
      });
    }
  }

  events.push({
    type: 'INCIDENT_OPTION_CHOSEN',
    alertId: alert.id,
    incidentId: alert.incidentId,
    optionId: opt.id,
    usedBlueOption: Boolean(opt.isBlue),
    autoExpired,
    rolledCost,
    roomsAffected,
  });

  if (opt.isBlue) {
    events.push({
      type: 'BLUE_OPTION_USED',
      incidentId: alert.incidentId,
      upgradeId: opt.requiredUpgradeId,
      label: opt.label,
    });
  }

  events.push({
    type: 'EVENT_EXECUTED',
    alertId: alert.id,
    incidentId: alert.incidentId,
    title: alert.title,
    optionId: opt.id,
    autoExpired,
    rolledCost,
    securityMultiplier: secMult,
    rolledKpis,
    impacts: appliedImpacts,
  });

  return { events, rolledCost, rolledKpis, impacts: appliedImpacts };
}

export function tickPendingAlerts(state, data, dt) {
  if (state.phase !== 'running' || !Array.isArray(state.pendingAlerts) || state.pendingAlerts.length === 0) {
    return [];
  }

  const events = [];
  const remaining = [];

  for (const alert of state.pendingAlerts) {
    refreshBlueOptionLock(state, alert);
    alert.remainingSec = Math.max(0, round2((alert.remainingSec ?? ALERT_TIMEOUT_SEC) - dt));
    if (alert.remainingSec <= 0) {
      const worstOpt =
        alert.kind === 'poaching' ? pickWorstDefaultOption(alert) : buildAutoExpiredOption(alert);
      events.push({
        type: 'ALERT_EXPIRED',
        alertId: alert.id,
        incidentId: alert.incidentId,
        title: alert.title,
        optionId: worstOpt?.id || null,
      });
      if (worstOpt) {
        const res = executeIncidentOption(state, data, alert, worstOpt, { autoExpired: true });
        events.push(...res.events);
      }
    } else {
      remaining.push(alert);
    }
  }

  state.pendingAlerts = remaining;
  return events;
}

export function resolveAllPendingAlertsAsExpired(state, data) {
  if (!Array.isArray(state.pendingAlerts) || state.pendingAlerts.length === 0) {
    return [];
  }

  const events = [];
  for (const alert of state.pendingAlerts) {
    const worstOpt =
      alert.kind === 'poaching' ? pickWorstDefaultOption(alert) : buildAutoExpiredOption(alert);
    events.push({
      type: 'ALERT_EXPIRED',
      alertId: alert.id,
      incidentId: alert.incidentId,
      title: alert.title,
      optionId: worstOpt?.id || null,
    });
    if (worstOpt) {
      const res = executeIncidentOption(state, data, alert, worstOpt, { autoExpired: true });
      events.push(...res.events);
    }
  }

  state.pendingAlerts = [];
  return events;
}

export function openAlert(state, alertId, resumeSpeed = null) {
  if (state.phase !== 'running') {
    return { ok: false, code: 'INVALID_PHASE', reason: `Cannot open alert during ${state.phase}` };
  }
  const alert = (state.pendingAlerts || []).find((a) => a.id === alertId);
  if (!alert) {
    return { ok: false, code: 'ALERT_NOT_FOUND', reason: `Alert not found: ${alertId}` };
  }

  const fallbackSpeed = resumeSpeed === 2 ? 2 : 1;
  state.preIncidentSpeed = state.speed > 0 ? state.speed : fallbackSpeed;
  refreshBlueOptionLock(state, alert);
  state.activeIncident = cloneAlert(alert);
  state.phase = 'incident_call';
  state.speed = 0;

  return {
    ok: true,
    events: [
      {
        type: 'ALERT_OPENED',
        alertId: alert.id,
        incidentId: alert.incidentId,
        title: alert.title,
      },
    ],
  };
}

export function chooseIncidentOption(state, data, optionId) {
  if (state.phase !== 'incident_call' || !state.activeIncident) {
    return { ok: false, code: 'NO_ACTIVE_CALL', reason: 'No incident call awaiting decision' };
  }

  const active = state.activeIncident;
  refreshBlueOptionLock(state, active);
  const opt = (active.options || []).find((o) => o.id === optionId);
  if (!opt) {
    return { ok: false, code: 'INVALID_OPTION', reason: `Unknown option: ${optionId}` };
  }
  if (opt.locked) {
    return {
      ok: false,
      code: 'OPTION_LOCKED',
      reason: `Requires completed tech: ${opt.requiredUpgradeName || opt.requiredUpgradeId}`,
    };
  }

  if (Array.isArray(state.pendingAlerts)) {
    state.pendingAlerts = state.pendingAlerts.filter((a) => a.id !== active.id);
  }

  const res = executeIncidentOption(state, data, active, opt, { autoExpired: false });

  state.activeIncident = null;
  state.phase = 'running';
  const autoResume = state.settings?.autoResumeIncidents !== false;
  state.speed = autoResume ? (state.preIncidentSpeed > 0 ? state.preIncidentSpeed : 1) : 0;

  return { ok: true, events: res.events };
}

export function getActiveEventCount(state) {
  let count = 0;
  for (const deptId of DEPARTMENTS) {
    if (state.departments[deptId]?.activeEvent) count += 1;
  }
  return count;
}

export function tickActiveEvents(state, data, dt) {
  const events = [];

  for (const deptId of DEPARTMENTS) {
    const dept = state.departments[deptId];
    const ev = dept.activeEvent;
    if (!ev) continue;

    const speed = computeRoomSpeed(state, deptId, data);
    ev.currentSpeed = speed;

    if (speed > 0) {
      ev.workRemaining = Math.max(0, ev.workRemaining - dt * speed);
    }

    if (ev.workRemaining <= 0) {
      const eventId = ev.id;
      const title = ev.title;
      const incidentId = ev.incidentId;
      const resolutionMemo = ev.resolutionMemo || `Resolved: ${title}`;
      dept.activeEvent = null;

      const stillActiveElsewhere = Boolean(
        incidentId &&
          DEPARTMENTS.some(
            (otherId) =>
              otherId !== deptId && state.departments[otherId]?.activeEvent?.incidentId === incidentId
          )
      );
      const alreadyPostedMemo = Boolean(
        resolutionMemo &&
          Array.isArray(state.memoLog) &&
          state.memoLog.slice(0, 12).some((m) => m && m.text === resolutionMemo)
      );
      const roomLabel = ROOM_CHAT_LABEL[deptId] || deptId.toUpperCase();
      const memo =
        stillActiveElsewhere || alreadyPostedMemo
          ? `✓ Cleared "${title}" in ${roomLabel}!`
          : resolutionMemo;

      const speaker = pickRoomSpeaker(state, deptId);
      pushMemo(state, memo, 'good', { sender: speaker.name, senderKind: speaker.kind });
      events.push({
        type: 'EVENT_CLEARED',
        room: deptId,
        eventId,
        title,
        memo,
      });
    }
  }

  return events;
}
