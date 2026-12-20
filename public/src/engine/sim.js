/**
 * Machine Speed — Fixed-Timestep Simulation Orchestrator
 * Pure zero-DOM ES module implementing docs/CONTRACTS.md (Gameplay Refinements Iteration 3).
 */

import {
  ALERT_TIMEOUT_SEC,
  AUTO_EXPIRE_COST_MULT,
  AUTO_EXPIRE_EXTRA_KPI_HIT,
  AUTO_EXPIRE_WORK_MULT,
  BURNOUT_HEALTH_PENALTY,
  DEPARTMENTS,
  HR_REFRESH_FEE,
  HR_REFRESH_FEE_STEPS,
  MAX_INCIDENTS_PER_RUN,
  MAX_POACHING_PER_RUN,
  MIN_INCIDENTS_PER_RUN,
  MIN_POACHING_PER_RUN,
  MISSED_QUARTER_HEALTH_PENALTY,
  MONTH12_MAX_ALERT_PROGRESS,
  MONTH_DURATION_SEC,
  OVERDRAFT_LIMIT,
  POACHING_MISSED_TRAIT_HIT,
  QUARTERLY_DRIFT_MONTHS,
  QUARTERLY_REVIEW_MONTHS,
  QUARTER_INCIDENT_RANGES,
  ROOM_CAPACITY,
  ROOM_CHAT_LABEL,
  ROOM_CROWDING_WEIGHTS,
  STAFF_ROLES,
  STARTING_KPI_MAX,
  STARTING_KPI_MIN,
  STARTING_KPI_SUM_MAX,
  STARTING_KPI_SUM_MIN,
  TICK_DT,
  TRANSIT_BURNOUT_CAP,
  UPGRADE_QUARTER_WORK,
  clamp,
  cloneState,
  computeHumanBuildSpeed,
  createEmptyQuarterSpend,
  createInitialState,
  fillHrCandidates,
  findFirstFreeStation,
  generateCandidate,
  getData,
  getMonthConfig,
  getQuarterConfig,
  getRoomHeadcount,
  hasOwnedUpgrade,
  indexData,
  isDeployingUpgrade,
  pickRoomSpeaker,
  pushMemo,
  round2,
  roundMoney,
  syncHumanDeploySlots,
} from './state.js';
import {
  applyEconomicTick,
  applyPassiveRoomDynamics,
  applyQuarterlyAgentDrift,
  classifyCioArchetype,
  computeFinalValuation,
  computeMonthlyTotals,
  computeRoomDynamics,
  getMonthOperatingProfit,
  refreshTreasurySnapshot,
  tickElasticOpexIdle,
} from './economics.js';
import {
  dispatchStaffMove,
  getEffectiveRoomOutput,
  getTransitDuration,
  pickNextStaffName,
  previewStaffSelection,
  tickStaff,
} from './staff.js';
import {
  checkScheduledIncidents,
  checkScheduledPoaching,
  chooseIncidentOption,
  openAlert,
  resolveAllPendingAlertsAsExpired,
  tickActiveEvents,
  tickPendingAlerts,
} from './incidents.js';

export {
  TICK_DT,
  MONTH_DURATION_SEC,
  UPGRADE_QUARTER_WORK,
  ALERT_TIMEOUT_SEC,
  OVERDRAFT_LIMIT,
  ROOM_CAPACITY,
  ROOM_CHAT_LABEL,
  ROOM_CROWDING_WEIGHTS,
  TRANSIT_BURNOUT_CAP,
  BURNOUT_HEALTH_PENALTY,
  MISSED_QUARTER_HEALTH_PENALTY,
  HR_REFRESH_FEE_STEPS,
  MONTH12_MAX_ALERT_PROGRESS,
  QUARTER_INCIDENT_RANGES,
  MIN_INCIDENTS_PER_RUN,
  MAX_INCIDENTS_PER_RUN,
  MIN_POACHING_PER_RUN,
  MAX_POACHING_PER_RUN,
  STARTING_KPI_MIN,
  STARTING_KPI_MAX,
  STARTING_KPI_SUM_MIN,
  STARTING_KPI_SUM_MAX,
  AUTO_EXPIRE_COST_MULT,
  AUTO_EXPIRE_WORK_MULT,
  AUTO_EXPIRE_EXTRA_KPI_HIT,
  POACHING_MISSED_TRAIT_HIT,
};

/**
 * Build RunSummary payload suitable for Board Report Card and LeaderboardAdapter.submitRun.
 */
export function getRunSummary(state) {
  const outcome = state.phase === 'defeat' ? 'defeat' : 'victory';
  const valuationInfo = computeFinalValuation(state, outcome);
  const archetype = classifyCioArchetype(state, valuationInfo);
  const blueOptionsUsed = state.incidentHistory.filter((h) => h.usedBlueOption).length;
  const humanCount = state.staff.filter((u) => u.kind !== 'agent').length;
  const agentCount = state.staff.filter((u) => u.kind === 'agent').length;
  const techsCompleted = DEPARTMENTS.reduce(
    (sum, d) => sum + state.departments[d].capexOwned.length,
    0
  );

  return {
    id: `run_${state.seed}_${state.simTick}_${state.month}`,
    seed: state.seed,
    outcome,
    defeatReason: state.defeatReason || null,
    monthsSurvived: outcome === 'victory' ? 12 : state.month,
    endingCash: valuationInfo.endingCash,
    annualizedRunRateProfit: valuationInfo.annualizedRunRateProfit,
    annualizedMonth12Profit: valuationInfo.annualizedMonth12Profit,
    healthMultiplier: valuationInfo.healthMultiplier,
    burnoutResignations: state.burnoutResignations || 0,
    burnoutPenalty: valuationInfo.burnoutPenalty || 0,
    missedQuartersTotal: state.missedQuartersTotal || 0,
    missedQuarterPenalty: valuationInfo.missedQuarterPenalty || 0,
    finalValuation: valuationInfo.finalValuation,
    archetype,
    kpis: {
      productQuality: Math.round(state.kpis.productQuality),
      securityPosture: Math.round(state.kpis.securityPosture),
      systemUptime: Math.round(state.kpis.systemUptime),
      customerTrust: Math.round(state.kpis.customerTrust),
    },
    spendBreakdown: {
      capex: roundMoney(state.treasury.cumulativeSpend.capex),
      capexUpkeep: roundMoney(state.treasury.cumulativeSpend.capexUpkeep || 0),
      elasticOpex: roundMoney(state.treasury.cumulativeSpend.elasticOpex),
      payroll: roundMoney(state.treasury.cumulativeSpend.payroll),
      agentCompute: roundMoney(state.treasury.cumulativeSpend.agentCompute || 0),
      incidentLoss: roundMoney(state.treasury.cumulativeSpend.incidentLoss),
      initiativeCost: roundMoney(state.treasury.cumulativeSpend.initiativeCost || 0),
      hrFees: roundMoney(state.treasury.cumulativeSpend.hrFees || 0),
    },
    humanCount,
    agentCount,
    techsCompleted,
    incidentsResolved: state.incidentHistory.length,
    blueOptionsUsed,
    missedBlueOption:
      state.missedBlueOptions.length > 0 ? { ...state.missedBlueOptions[0] } : null,
  };
}

/**
 * Create a new canonical GameState from loaded data packs.
 */
export function createGame(data, options = {}) {
  const indexed = indexData(data);
  const state = createInitialState(indexed, options);
  syncHumanDeploySlots(state, getEffectiveRoomOutput);
  refreshTreasurySnapshot(state, indexed, getEffectiveRoomOutput);
  return state;
}

function finalizeDefeat(state, reason) {
  state.phase = 'defeat';
  state.speed = 0;
  state.defeatReason = reason;
  state.summary = getRunSummary(state);
  return [
    {
      type: 'DEFEAT',
      reason,
      month: state.month,
      summary: state.summary,
    },
  ];
}

function finalizeVictory(state) {
  state.phase = 'victory';
  state.speed = 0;
  state.month = 12;
  state.monthProgress = 1.0;
  state.summary = getRunSummary(state);
  return [
    {
      type: 'VICTORY',
      summary: state.summary,
    },
  ];
}

function checkImmediateDefeatConditions(state) {
  if (state.treasury.cash < OVERDRAFT_LIMIT) {
    return finalizeDefeat(state, 'insolvency');
  }
  if (state.kpis.customerTrust <= 0) {
    return finalizeDefeat(state, 'trust_collapse');
  }
  return [];
}

/**
 * Advance Human-multiplier-scaled upgrade builds in all 4 operating departments.
 * Only non-transiting HUMANS contribute to upgrade speed (1.0x finishes right before next quarter;
 * 1.2x + 0.8x = 2.0x builds twice as fast; AI Agents contribute 0 to upgrade build speed).
 */
function tickDeployments(state, data, dt) {
  const events = [];
  events.push(...syncHumanDeploySlots(state, getEffectiveRoomOutput));

  for (const deptId of DEPARTMENTS) {
    const dept = state.departments[deptId];
    const buildSpeed = computeHumanBuildSpeed(state, deptId, getEffectiveRoomOutput);
    const hasCrisis = Boolean(dept.activeEvent);
    const remaining = [];

    for (const dep of dept.deployments) {
      if (hasCrisis) {
        dep.currentSpeed = 0;
        dep.status = 'paused';
        dep.pausedReason = 'active_event';
        remaining.push(dep);
        continue;
      }
      dep.currentSpeed = buildSpeed;
      if (dep.status !== 'deploying' || buildSpeed <= 0) {
        remaining.push(dep);
        continue;
      }

      dep.progressSec = clamp(dep.progressSec + dt * buildSpeed, 0, dep.totalSec);
      if (dep.progressSec >= dep.totalSec) {
        const up = data.capexById.get(dep.nodeId);
        if (!dept.capexOwned.includes(dep.nodeId)) {
          dept.capexOwned.push(dep.nodeId);
        }
        if (up?.effects?.devRevenueMultiplierDelta) {
          state.modifiers.devRevenueMultiplier = clamp(
            state.modifiers.devRevenueMultiplier + up.effects.devRevenueMultiplierDelta,
            0.5,
            3.0
          );
        }
        const speaker = pickRoomSpeaker(state, deptId);
        const memo = `✓ ${dep.shortName} is live in ${ROOM_CHAT_LABEL[deptId] || deptId.toUpperCase()}!`;
        pushMemo(state, memo, 'good', { sender: speaker.name, senderKind: speaker.kind });
        events.push({
          type: 'TECH_COMPLETED',
          nodeId: dep.nodeId,
          departmentId: deptId,
          name: up?.name || dep.name,
          shortName: dep.shortName,
          unlocksBlueOptionLabel: up?.unlocksBlueOptionLabel || null,
        });
        events.push({
          type: 'CAPEX_PURCHASED',
          upgradeId: dep.nodeId,
          departmentId: deptId,
          cost: up?.capexCost || 0,
          name: up?.name || dep.name,
        });
      } else {
        remaining.push(dep);
      }
    }

    dept.deployments = remaining;
  }

  events.push(...syncHumanDeploySlots(state, getEffectiveRoomOutput));
  return events;
}

function roundSpendObj(s) {
  return {
    revenue: roundMoney(s?.revenue || 0),
    capex: roundMoney(s?.capex || 0),
    capexUpkeep: roundMoney(s?.capexUpkeep || 0),
    elasticOpex: roundMoney(s?.elasticOpex || 0),
    payroll: roundMoney(s?.payroll || 0),
    agentCompute: roundMoney(s?.agentCompute || 0),
    incidentLoss: roundMoney(s?.incidentLoss || 0),
    hrFees: roundMoney(s?.hrFees || 0),
  };
}

function completeMonth(state, data) {
  const events = [];

  if (state.month === 12) {
    events.push(...resolveAllPendingAlertsAsExpired(state, data));
    const endDefeat = checkImmediateDefeatConditions(state);
    if (endDefeat.length > 0) {
      events.push(...endDefeat);
      return events;
    }
  }

  const monthCfg = getMonthConfig(data, state.month);
  const actualProfit = roundMoney(state.treasury.monthActualProfit);
  const operatingProfit = roundMoney(getMonthOperatingProfit(state));
  const targetProfit = monthCfg?.targetProfit ?? 30000;
  const missedTarget = actualProfit < targetProfit;

  state.boardHistory.push({
    month: state.month,
    quarter: state.quarter,
    targetProfit,
    actualProfit,
    operatingProfit,
    missedTarget,
  });

  if (!Array.isArray(state.kpiHistory)) state.kpiHistory = [];
  state.kpiHistory.push({
    month: state.month,
    productQuality: Math.round(state.kpis.productQuality),
    securityPosture: Math.round(state.kpis.securityPosture),
    systemUptime: Math.round(state.kpis.systemUptime),
    customerTrust: Math.round(state.kpis.customerTrust),
  });

  state.treasury.monthActualProfit = 0;
  state.treasury.monthOperatingProfit = 0;
  state.treasury.monthBotWindDownFees = 0;

  let quarterRecord = null;
  if (state.month % 3 === 0) {
    const q = state.quarter;
    const qCfg = getQuarterConfig(data, q);
    const qMonths = state.boardHistory.filter((h) => h.quarter === q);
    const qActual = qMonths.reduce((sum, h) => sum + h.actualProfit, 0);
    const qOperating = qMonths.reduce(
      (sum, h) => sum + (typeof h.operatingProfit === 'number' ? h.operatingProfit : h.actualProfit),
      0
    );
    const qTarget = qCfg?.targetProfit ?? qMonths.reduce((sum, h) => sum + h.targetProfit, 0);
    const qMissed = qActual < qTarget;

    // Settle any in-flight transits into destination rooms before Quarter Review / Victory snapshot
    let settledAny = false;
    for (const unit of state.staff) {
      if (!unit.targetRoom) continue;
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
      settledAny = true;
      events.push({
        type: 'STAFF_ARRIVED',
        staffId: unit.id,
        kind: unit.kind,
        name: unit.name,
        room: arrivedRoom,
        stationIndex: unit.stationIndex,
      });
    }
    if (settledAny) {
      syncHumanDeploySlots(state, getEffectiveRoomOutput);
    }

    // Capture full Status Report snapshot before rolling into next quarter
    const totals = computeMonthlyTotals(state, data);
    const rates = computeRoomDynamics(state, data, getEffectiveRoomOutput);

    quarterRecord = {
      quarter: q,
      targetProfit: qTarget,
      actualProfit: qActual,
      operatingProfit: qOperating,
      missed: qMissed,
      spend: roundSpendObj(state.treasury.quarterSpend),
      kpis: {
        productQuality: Math.round(state.kpis.productQuality),
        securityPosture: Math.round(state.kpis.securityPosture),
        systemUptime: Math.round(state.kpis.systemUptime),
        customerTrust: Math.round(state.kpis.customerTrust),
      },
      kpiRates: { ...rates },
      revenueFactors: { ...totals.revenueFactors },
      monthlySnapshot: {
        grossMonthlyRevenue: totals.grossMonthlyRevenue,
        monthlyPayroll: totals.monthlyPayroll,
        monthlyAgentCompute: totals.monthlyAgentCompute,
        monthlyCapexUpkeep: totals.monthlyCapexUpkeep,
        monthlyElasticOpex: totals.monthlyElasticOpex,
        monthlySecurityDrag: totals.monthlySecurityDrag,
        netMonthlyCashFlow: totals.netMonthlyCashFlow,
      },
      endingCash: roundMoney(state.treasury.cash),
      driftEvents: [],
    };
    state.quarterlyResults.push(quarterRecord);
    state.treasury.quarterSpend = createEmptyQuarterSpend();

    if (qMissed) {
      state.missedQuarterStreak += 1;
      state.missedQuartersTotal = (state.missedQuartersTotal || 0) + 1;
    } else {
      state.missedQuarterStreak = 0;
    }

    const refreshSteps =
      Array.isArray(data.candidates?.refreshFeeSchedule) && data.candidates.refreshFeeSchedule.length > 0
        ? data.candidates.refreshFeeSchedule
        : HR_REFRESH_FEE_STEPS;
    state.hr.refreshesThisQuarter = 0;
    state.hr.refreshFee = refreshSteps[0];

    if (state.month === 12) {
      events.push(...finalizeVictory(state));
      return events;
    }

    if (QUARTERLY_REVIEW_MONTHS.includes(state.month)) {
      state.phase = 'quarterly_review';
      state.speed = 0;
      state.reviewPickedRooms = [];
      events.push({
        type: 'QUARTERLY_REVIEW_STARTED',
        quarter: q,
        targetProfit: qTarget,
        actualProfit: qActual,
        missed: qMissed,
      });
    }
  }

  if (state.month < 12) {
    state.month += 1;
    state.quarter = Math.ceil(state.month / 3);
    state.monthProgress = 0;
    const nextCfg = getMonthConfig(data, state.month);
    events.push({
      type: 'MONTH_ADVANCED',
      month: state.month,
      quarter: state.quarter,
      label: nextCfg?.label || `M${state.month}`,
      milestoneLabel: nextCfg?.milestoneLabel || '',
    });

    // Quarterly AI Agent random skill drift (start of Q2, Q3, Q4: months 4, 7, 10)
    if (QUARTERLY_DRIFT_MONTHS.includes(state.month)) {
      const driftEvents = applyQuarterlyAgentDrift(state);
      if (quarterRecord && driftEvents.length > 0) {
        quarterRecord.driftEvents = driftEvents.map((e) => ({
          agentId: e.agentId,
          agentName: e.agentName,
          oldSkill: e.oldSkill,
          newSkill: e.newSkill,
          delta: e.delta,
          message: e.message,
        }));
      }
      events.push(...driftEvents);
    }
  }

  return events;
}

/**
 * Advance simulation using fixed 0.1s ticks when phase === 'running' and speed > 0.
 */
export function step(state, dtSeconds) {
  const data = getData(state);
  if (!data) {
    return {
      state,
      events: [{ type: 'ACTION_REJECTED', code: 'MISSING_DATA', reason: 'GameState missing data catalog' }],
    };
  }

  if (state.phase !== 'running' || state.speed <= 0 || !Number.isFinite(dtSeconds) || dtSeconds <= 0) {
    return { state, events: [] };
  }

  const next = cloneState(state);
  const events = [];
  const monthDurationSec = data?.fiscalCalendar?.monthDurationSec ?? MONTH_DURATION_SEC;

  const clampedDt = Math.min(dtSeconds, 600);
  next.tickAccumulator += clampedDt * next.speed;

  while (next.tickAccumulator >= TICK_DT - 1e-9 && next.phase === 'running' && next.speed > 0) {
    const preDefeat = checkImmediateDefeatConditions(next);
    if (preDefeat.length > 0) {
      events.push(...preDefeat);
      break;
    }

    next.tickAccumulator = Math.max(0, next.tickAccumulator - TICK_DT);
    next.simTick += 1;
    next.elapsedSec = Number((next.elapsedSec + TICK_DT).toFixed(2));
    next.monthProgress = clamp(next.monthProgress + TICK_DT / monthDurationSec, 0, 1);

    if (next.lastBoardMemo) {
      next.lastBoardMemo.timeRemainingSec = Math.max(0, next.lastBoardMemo.timeRemainingSec - TICK_DT);
      if (next.lastBoardMemo.timeRemainingSec <= 0) {
        next.lastBoardMemo = null;
      }
    }

    // 1. Staff movement, human skill growth, and burnout/resignation
    events.push(...tickStaff(next, TICK_DT, data));

    // 2. Human-multiplier-scaled quarterly upgrade builds
    events.push(...tickDeployments(next, data, TICK_DT));

    // 3. Proportional room trait dynamics (1.0x = flat, >1.0x rises, <1.0x drops)
    applyPassiveRoomDynamics(next, data, TICK_DT, getEffectiveRoomOutput);

    // 4. Economics & treasury tick
    const econTick = applyEconomicTick(next, data, TICK_DT);
    if (econTick.enteredOverdraft) {
      events.push({ type: 'OVERDRAFT_WARNING', cash: roundMoney(next.treasury.cash) });
    }

    // 5. Elastic OpEx idle tracking
    events.push(...tickElasticOpexIdle(next, data, TICK_DT));

    // 6. Active room event red bars (progress countdown)
    events.push(...tickActiveEvents(next, data, TICK_DT));

    // 7. Pending Live Office Feed alerts (20s countdown & worst-case auto-expire)
    events.push(...tickPendingAlerts(next, data, TICK_DT));

    // 8. Scheduled incidents & talent poaching alerts (adds red alerts to Live Feed without pausing)
    events.push(...checkScheduledIncidents(next, data));
    events.push(...checkScheduledPoaching(next, data));

    // 9. Immediate defeat checks (cash < OVERDRAFT_LIMIT, customerTrust <= 0)
    const defeatEvents = checkImmediateDefeatConditions(next);
    if (defeatEvents.length > 0) {
      events.push(...defeatEvents);
      break;
    }

    // 10. Month rollover, quarterly review, and quarterly AI agent drift
    if (next.monthProgress >= 1 - 1e-6) {
      events.push(...completeMonth(next, data));
      if (next.phase !== 'running') break;
    }
  }

  syncHumanDeploySlots(next, getEffectiveRoomOutput);
  refreshTreasurySnapshot(next, data, getEffectiveRoomOutput);
  return { state: next, events };
}

/**
 * Pure Selection-IS-Preview helper for Sidebar & Room highlighting.
 */
export function getPreview(state, action) {
  const data = getData(state);
  if (!data || !action || typeof action !== 'object') {
    return { valid: false, reason: 'Invalid preview request' };
  }

  const currentTotals = computeMonthlyTotals(state, data);

  if (action.type === 'SELECT_STAFF') {
    return previewStaffSelection(state, action.staffId, data);
  }

  if (action.type === 'BUY_TECH' || action.type === 'BUY_CAPEX') {
    const nodeId = action.nodeId ?? action.upgradeId;
    const up = data.capexById.get(nodeId);
    if (!up) {
      return {
        valid: false,
        reason: 'Unknown tech node',
        cashDelta: 0,
        newCash: roundMoney(state.treasury.cash),
        monthlyBurnDelta: 0,
        newNetMonthlyCashFlow: currentTotals.netMonthlyCashFlow,
        deploySeconds: UPGRADE_QUARTER_WORK,
        humanBuildSpeed: 0,
        estQuarters: null,
        willPauseForHuman: true,
        missingPrereqs: [],
        unlocksBlueOptionLabel: null,
      };
    }
    const owned = hasOwnedUpgrade(state, up.id);
    const deploying = isDeployingUpgrade(state, up.id);
    const dept = state.departments[up.department];
    const inReviewWindow = state.phase === 'kickoff' || state.phase === 'quarterly_review';
    const roomBusy = (dept?.deployments || []).length > 0;
    const missingPrereqs = (up.requires || []).filter((reqId) => !hasOwnedUpgrade(state, reqId));
    const humanBuildSpeed = computeHumanBuildSpeed(state, up.department, getEffectiveRoomOutput);
    const totalWork = up.deploySeconds || UPGRADE_QUARTER_WORK;
    const monthDur = data?.fiscalCalendar?.monthDurationSec ?? MONTH_DURATION_SEC;
    const estQuarters = humanBuildSpeed > 0 ? round2((totalWork / humanBuildSpeed) / (monthDur * 3)) : null;
    const willPauseForHuman = humanBuildSpeed <= 0;
    const affordable = state.treasury.cash >= up.capexCost;
    const burnDelta = -(up.monthlyUpkeep || 0);

    let valid = true;
    let reason = willPauseForHuman
      ? 'Needs a Human in room to build'
      : `Builds at ${humanBuildSpeed.toFixed(2)}× (~${(estQuarters * 3).toFixed(1)} mo)`;

    if (!inReviewWindow) {
      valid = false;
      reason = 'Choose upgrades during Quarterly Review';
    } else if (owned) {
      valid = false;
      reason = 'Already completed';
    } else if (deploying) {
      valid = false;
      reason = 'Currently building';
    } else if (roomBusy) {
      valid = false;
      reason = 'Current upgrade still finishing';
    } else if (missingPrereqs.length > 0) {
      valid = false;
      reason = 'Prerequisite required';
    } else if (!affordable) {
      valid = false;
      reason = `Short $${(up.capexCost - roundMoney(state.treasury.cash)).toLocaleString()}`;
    }

    return {
      valid,
      reason,
      cashDelta: owned || deploying ? 0 : -up.capexCost,
      newCash: roundMoney(state.treasury.cash + (owned || deploying ? 0 : -up.capexCost)),
      monthlyBurnDelta: owned || deploying ? 0 : burnDelta,
      newNetMonthlyCashFlow: roundMoney(
        currentTotals.netMonthlyCashFlow + (owned || deploying ? 0 : burnDelta)
      ),
      deploySeconds: totalWork,
      humanBuildSpeed,
      estQuarters,
      willPauseForHuman,
      missingPrereqs,
      unlocksBlueOptionLabel: up.unlocksBlueOptionLabel || null,
    };
  }

  if (action.type === 'TOGGLE_OPEX') {
    const dept = state.departments[action.departmentId];
    if (!dept) {
      return {
        valid: false,
        reason: 'Unknown department',
        nextActive: false,
        monthlyBurnDelta: 0,
        newNetMonthlyCashFlow: currentTotals.netMonthlyCashFlow,
      };
    }
    const opex = data.opexById.get(dept.elasticOpexId);
    if (!opex) {
      return {
        valid: false,
        reason: 'No Elastic OpEx configured',
        nextActive: false,
        monthlyBurnDelta: 0,
        newNetMonthlyCashFlow: currentTotals.netMonthlyCashFlow,
      };
    }
    const nextActive = typeof action.active === 'boolean' ? action.active : !dept.elasticOpexActive;
    const discount = clamp(state.modifiers.elasticOpexDiscount || 0, 0, 0.5);
    const effectiveBurn = roundMoney(opex.monthlyBurn * (1 - discount));
    const monthlyBurnDelta =
      nextActive === dept.elasticOpexActive ? 0 : nextActive ? -effectiveBurn : effectiveBurn;
    return {
      valid: true,
      reason: nextActive ? `Enable ${opex.shortName}` : `Pause ${opex.shortName}`,
      nextActive,
      monthlyBurnDelta,
      newNetMonthlyCashFlow: roundMoney(currentTotals.netMonthlyCashFlow + monthlyBurnDelta),
    };
  }

  if (action.type === 'HIRE_CANDIDATE') {
    const cand = (state.hr?.candidates || []).find((c) => c.id === action.candidateId);
    if (!cand) {
      return {
        valid: false,
        reason: 'Candidate not found',
        cashDelta: 0,
        newCash: roundMoney(state.treasury.cash),
        monthlyBurnDelta: 0,
        newNetMonthlyCashFlow: currentTotals.netMonthlyCashFlow,
        targetRoom: action.targetRoom || null,
        candidateName: '',
        skills: null,
        occupancy: 0,
        capacity: ROOM_CAPACITY,
        isFull: false,
        roomFull: false,
      };
    }
    const targetRoom = DEPARTMENTS.includes(action.targetRoom) ? action.targetRoom : 'dev';
    const occupancy = getRoomHeadcount(state, targetRoom);
    const roomFull = occupancy >= ROOM_CAPACITY;
    const affordable = state.treasury.cash >= cand.hireFee;
    const burnDelta = -cand.monthlySalary;
    return {
      valid: affordable && !roomFull,
      reason: roomFull
        ? `Room full (${ROOM_CAPACITY}/${ROOM_CAPACITY})`
        : affordable
          ? `Hire ${cand.name} → ${targetRoom.toUpperCase()}`
          : `Short $${(cand.hireFee - roundMoney(state.treasury.cash)).toLocaleString()}`,
      cashDelta: -cand.hireFee,
      newCash: roundMoney(state.treasury.cash - cand.hireFee),
      monthlyBurnDelta: burnDelta,
      newNetMonthlyCashFlow: roundMoney(currentTotals.netMonthlyCashFlow + burnDelta),
      targetRoom,
      candidateName: cand.name,
      skills: { ...cand.skills },
      occupancy,
      capacity: ROOM_CAPACITY,
      isFull: roomFull,
      roomFull,
    };
  }

  if (action.type === 'DEPLOY_AGENT') {
    const model = data.agentById.get(action.modelId);
    if (!model) {
      return {
        valid: false,
        reason: 'Unknown AI Agent model',
        cashDelta: 0,
        newCash: roundMoney(state.treasury.cash),
        monthlyBurnDelta: 0,
        newNetMonthlyCashFlow: currentTotals.netMonthlyCashFlow,
        aiRiskPerMonth: 0,
        targetRoom: action.targetRoom || null,
        modelName: '',
        occupancy: 0,
        capacity: ROOM_CAPACITY,
        isFull: false,
        roomFull: false,
      };
    }
    const targetRoom = DEPARTMENTS.includes(action.targetRoom) ? action.targetRoom : 'dev';
    const occupancy = getRoomHeadcount(state, targetRoom);
    const roomFull = occupancy >= ROOM_CAPACITY;
    const affordable = state.treasury.cash >= model.setupCost;
    const burnDelta = -model.monthlyCompute;
    return {
      valid: affordable && !roomFull,
      reason: roomFull
        ? `Room full (${ROOM_CAPACITY}/${ROOM_CAPACITY})`
        : affordable
          ? `Deploy ${model.shortName} → ${targetRoom.toUpperCase()}`
          : `Short $${(model.setupCost - roundMoney(state.treasury.cash)).toLocaleString()}`,
      cashDelta: -model.setupCost,
      newCash: roundMoney(state.treasury.cash - model.setupCost),
      monthlyBurnDelta: burnDelta,
      newNetMonthlyCashFlow: roundMoney(currentTotals.netMonthlyCashFlow + burnDelta),
      aiRiskPerMonth: model.aiRiskPerMonth,
      targetRoom,
      modelName: model.name,
      occupancy,
      capacity: ROOM_CAPACITY,
      isFull: roomFull,
      roomFull,
    };
  }

  if (action.type === 'HIRE_STAFF') {
    const arch = data.archetypeByRole.get(action.role);
    if (!arch) {
      return {
        valid: false,
        reason: 'Unknown staff role',
        cashDelta: 0,
        newCash: roundMoney(state.treasury.cash),
        monthlyBurnDelta: 0,
        newNetMonthlyCashFlow: currentTotals.netMonthlyCashFlow,
        role: action.role,
        targetRoom: null,
        occupancy: 0,
        capacity: ROOM_CAPACITY,
        isFull: false,
        roomFull: false,
      };
    }
    const targetRoom = DEPARTMENTS.includes(action.departmentId)
      ? action.departmentId
      : arch.homeRoom || 'dev';
    const occupancy = getRoomHeadcount(state, targetRoom);
    const roomFull = occupancy >= ROOM_CAPACITY;
    const affordable = state.treasury.cash >= arch.hireFee;
    const burnDelta = -arch.monthlySalary;
    return {
      valid: affordable && !roomFull,
      reason: roomFull
        ? `Room full (${ROOM_CAPACITY}/${ROOM_CAPACITY})`
        : affordable
          ? `Hire ${arch.shortLabel}`
          : `Short $${(arch.hireFee - roundMoney(state.treasury.cash)).toLocaleString()}`,
      cashDelta: -arch.hireFee,
      newCash: roundMoney(state.treasury.cash - arch.hireFee),
      monthlyBurnDelta: burnDelta,
      newNetMonthlyCashFlow: roundMoney(currentTotals.netMonthlyCashFlow + burnDelta),
      role: arch.role,
      targetRoom,
      occupancy,
      capacity: ROOM_CAPACITY,
      isFull: roomFull,
      roomFull,
    };
  }

  return { valid: false, reason: `Unsupported preview action: ${action.type}` };
}

/**
 * Apply an executive/player intent action.
 */
export function dispatch(state, action) {
  const data = getData(state);
  if (!data) {
    return {
      state,
      events: [{ type: 'ACTION_REJECTED', code: 'MISSING_DATA', reason: 'GameState missing data catalog' }],
    };
  }

  if (!action || typeof action !== 'object' || !action.type) {
    return {
      state,
      events: [{ type: 'ACTION_REJECTED', code: 'INVALID_ACTION', reason: 'Missing action type' }],
    };
  }

  const reject = (code, reason) => ({
    state,
    events: [{ type: 'ACTION_REJECTED', code, reason }],
  });

  if (action.type === 'RESTART') {
    const fresh = createGame(data.raw, {
      seed: action.seed ?? state.seed + 1,
      autoResumeIncidents: state.settings.autoResumeIncidents,
      skipTitle: false,
    });
    return { state: fresh, events: [{ type: 'SPEED_CHANGED', speed: 0 }] };
  }

  const next = cloneState(state);
  const events = [];

  switch (action.type) {
    case 'START_GAME': {
      if (next.phase !== 'title') {
        return reject('INVALID_PHASE', 'Game already started');
      }
      if (action.skipKickoff) {
        next.phase = 'running';
        next.speed = typeof action.speed === 'number' ? clamp(action.speed, 0, 2) : 1;
        events.push({ type: 'GAME_STARTED', seed: next.seed, speed: next.speed });
      } else {
        next.phase = 'kickoff';
        next.speed = 0;
        next.reviewPickedRooms = [];
        events.push({ type: 'KICKOFF_STARTED', seed: next.seed });
      }
      break;
    }

    case 'START_QUARTER':
    case 'COMPLETE_QUARTERLY_REVIEW': {
      if (next.phase !== 'kickoff' && next.phase !== 'quarterly_review') {
        return reject('INVALID_PHASE', `Cannot start quarter during ${next.phase}`);
      }
      const resumeSpeed = action.speed === 2 ? 2 : 1;
      const fromPhase = next.phase;
      next.phase = 'running';
      next.speed = resumeSpeed;
      next.reviewPickedRooms = [];
      pushMemo(
        next,
        fromPhase === 'kickoff'
          ? 'Q1 is live! Keep rooms above 1.0× to grow scores and finish upgrades.'
          : `Q${next.quarter} is underway! Great board meeting — back to desks!`,
        'info',
        { sender: 'CEO', senderKind: 'exec' }
      );
      events.push({
        type: 'QUARTER_STARTED',
        quarter: next.quarter,
        fromPhase,
        speed: resumeSpeed,
      });
      events.push({ type: 'SPEED_CHANGED', speed: resumeSpeed });
      break;
    }

    case 'SET_SPEED': {
      const targetSpeed = action.speed === 0 || action.speed === 1 || action.speed === 2 ? action.speed : null;
      if (targetSpeed === null) {
        return reject('INVALID_SPEED', 'Speed must be 0, 1, or 2');
      }
      if (
        next.phase === 'incident_call' ||
        next.phase === 'quarterly_review' ||
        next.phase === 'kickoff' ||
        next.phase === 'victory' ||
        next.phase === 'defeat' ||
        next.phase === 'title'
      ) {
        return reject('PHASE_LOCKED', `Cannot change speed during ${next.phase}`);
      }
      if (next.phase === 'tactical_pause' && targetSpeed > 0) {
        next.phase = 'running';
      }
      next.speed = targetSpeed;
      events.push({ type: 'SPEED_CHANGED', speed: targetSpeed });
      break;
    }

    case 'BUY_TECH':
    case 'BUY_CAPEX': {
      if (next.phase === 'victory' || next.phase === 'defeat') {
        return reject('GAME_OVER', 'Game has ended');
      }
      if (next.phase !== 'kickoff' && next.phase !== 'quarterly_review') {
        return reject('REVIEW_ONLY', 'Upgrades can only be chosen during Kickoff or Quarterly Reviews');
      }
      const nodeId = action.nodeId ?? action.upgradeId;
      const up = data.capexById.get(nodeId);
      if (!up) {
        return reject('UNKNOWN_UPGRADE', `Unknown tech node: ${nodeId}`);
      }
      if (hasOwnedUpgrade(next, up.id)) {
        return reject('ALREADY_OWNED', `${up.shortName} is already completed`);
      }
      if (isDeployingUpgrade(next, up.id)) {
        return reject('ALREADY_DEPLOYING', `${up.shortName} is already building`);
      }
      const dept = next.departments[up.department];
      if ((dept.deployments || []).length > 0) {
        return reject('UPGRADE_IN_PROGRESS', `${up.department.toUpperCase()} already has an upgrade building`);
      }
      const missingPrereqs = (up.requires || []).filter((reqId) => !hasOwnedUpgrade(next, reqId));
      if (missingPrereqs.length > 0) {
        return reject('MISSING_PREREQ', `Complete prerequisite tech first: ${missingPrereqs.join(', ')}`);
      }
      if (next.treasury.cash < up.capexCost) {
        return reject('INSUFFICIENT_CASH', `Need $${up.capexCost.toLocaleString()} for ${up.shortName}`);
      }

      next.treasury.cash -= up.capexCost;
      next.treasury.cumulativeSpend.capex += up.capexCost;
      if (next.treasury.quarterSpend) {
        next.treasury.quarterSpend.capex += up.capexCost;
      }
      const totalSec = Math.max(10, Number(up.deploySeconds || UPGRADE_QUARTER_WORK));
      const buildSpeed = computeHumanBuildSpeed(next, up.department, getEffectiveRoomOutput);

      dept.deployments.push({
        nodeId: up.id,
        name: up.name,
        shortName: up.shortName,
        progressSec: 0,
        totalSec,
        currentSpeed: buildSpeed,
        status: buildSpeed > 0 ? 'deploying' : 'paused',
        pausedReason: buildSpeed > 0 ? null : 'needs_human',
      });
      if (!next.reviewPickedRooms.includes(up.department)) {
        next.reviewPickedRooms.push(up.department);
      }

      const slotEvents = syncHumanDeploySlots(next, getEffectiveRoomOutput);
      const depEntry = dept.deployments[0];
      next.onboardingFlags.firstSpend = true;

      if (depEntry.status === 'paused') {
        pushMemo(
          next,
          `Queued ${up.shortName} in ${ROOM_CHAT_LABEL[up.department] || up.department.toUpperCase()} — send a Human over to start building!`,
          'warn',
          { sender: 'Ops', senderKind: 'exec' }
        );
        events.push({
          type: 'TECH_PAUSED',
          departmentId: up.department,
          nodeId: up.id,
          shortName: up.shortName,
          reason: 'needs_human',
        });
      } else {
        const speaker = pickRoomSpeaker(next, up.department);
        pushMemo(
          next,
          `Kicking off ${up.shortName} in ${ROOM_CHAT_LABEL[up.department] || up.department.toUpperCase()} (${buildSpeed.toFixed(1)}× speed)!`,
          'info',
          { sender: speaker.name, senderKind: speaker.kind }
        );
      }

      events.push({
        type: 'TECH_QUEUED',
        nodeId: up.id,
        departmentId: up.department,
        cost: up.capexCost,
        totalSec,
        currentSpeed: buildSpeed,
        status: depEntry.status,
        pausedReason: depEntry.pausedReason,
        name: up.name,
      });
      events.push(...slotEvents);
      break;
    }

    case 'TOGGLE_OPEX': {
      if (next.phase === 'victory' || next.phase === 'defeat') {
        return reject('GAME_OVER', 'Game has ended');
      }
      const dept = next.departments[action.departmentId];
      if (!dept) {
        return reject('INVALID_ROOM', `Unknown department: ${action.departmentId}`);
      }
      const nextActive = typeof action.active === 'boolean' ? action.active : !dept.elasticOpexActive;
      const wasIdleWarning = dept.idleWarning;
      dept.elasticOpexActive = nextActive;
      dept.elasticIdleSeconds = 0;
      dept.idleWarning = false;

      if (nextActive) {
        next.onboardingFlags.firstSpend = true;
      } else if (wasIdleWarning) {
        next.onboardingFlags.firstIdleNudge = true;
      }
      events.push({
        type: 'OPEX_TOGGLED',
        departmentId: action.departmentId,
        opexId: dept.elasticOpexId,
        active: nextActive,
      });
      break;
    }

    case 'HIRE_CANDIDATE': {
      if (next.phase === 'victory' || next.phase === 'defeat') {
        return reject('GAME_OVER', 'Game has ended');
      }
      if (!DEPARTMENTS.includes(action.targetRoom)) {
        return reject('INVALID_ROOM', `Invalid department: ${action.targetRoom}`);
      }
      const idx = next.hr.candidates.findIndex((c) => c.id === action.candidateId);
      if (idx === -1) {
        return reject('CANDIDATE_NOT_FOUND', `Candidate not found: ${action.candidateId}`);
      }
      const cand = next.hr.candidates[idx];
      const slot = findFirstFreeStation(next, action.targetRoom);
      if (slot === -1) {
        return reject('ROOM_FULL', `${action.targetRoom.toUpperCase()} is full (${ROOM_CAPACITY}/${ROOM_CAPACITY} stations)`);
      }
      if (next.treasury.cash < cand.hireFee) {
        return reject('INSUFFICIENT_CASH', `Need $${cand.hireFee.toLocaleString()} to hire ${cand.name}`);
      }

      const instantPlace = next.phase === 'kickoff' || next.phase === 'quarterly_review';
      const queuedWhilePaused = !instantPlace && next.speed === 0;
      const unit = {
        id: `st_${next.nextStaffSeq}`,
        kind: 'human',
        name: cand.name,
        initials: cand.initials,
        title: cand.title,
        bio: cand.bio,
        portraitId: cand.portraitId,
        avatarId: cand.avatarId || cand.portraitId,
        role: cand.primaryRole,
        room: instantPlace ? action.targetRoom : 'hr',
        stationIndex: instantPlace ? slot : null,
        originRoom: instantPlace ? null : 'hr',
        originStationIndex: null,
        targetRoom: instantPlace ? null : action.targetRoom,
        targetStationIndex: instantPlace ? null : slot,
        transitProgress: 0,
        transitDurationSec: getTransitDuration({ kind: 'human', role: cand.primaryRole }, data),
        queuedWhilePaused,
        departedFromDoor: queuedWhilePaused,
        skills: { ...cand.skills },
        initialSkills: { ...cand.skills },
        burnout: 0,
        monthlySalary: cand.monthlySalary,
        hiredMonth: next.month,
      };

      next.nextStaffSeq += 1;
      next.treasury.cash -= cand.hireFee;
      next.treasury.cumulativeSpend.hrFees += cand.hireFee;
      if (next.treasury.quarterSpend) {
        next.treasury.quarterSpend.hrFees += cand.hireFee;
      }
      next.staff.push(unit);
      next.onboardingFlags.firstSpend = true;

      next.hr.candidates.splice(idx, 1, generateCandidate(next, data));
      fillHrCandidates(next, data);
      syncHumanDeploySlots(next, getEffectiveRoomOutput);

      pushMemo(
        next,
        `Hey team! Excited to jump into ${ROOM_CHAT_LABEL[action.targetRoom] || action.targetRoom.toUpperCase()}!`,
        'good',
        { sender: unit.name, senderKind: 'human' }
      );
      events.push({
        type: 'CANDIDATE_HIRED',
        staffId: unit.id,
        candidateId: cand.id,
        name: unit.name,
        targetRoom: action.targetRoom,
        hireFee: cand.hireFee,
      });
      events.push({
        type: 'STAFF_HIRED',
        staffId: unit.id,
        name: unit.name,
        role: unit.role,
        room: action.targetRoom,
        hireFee: cand.hireFee,
      });
      events.push({
        type: instantPlace ? 'STAFF_ARRIVED' : 'STAFF_DISPATCHED',
        staffId: unit.id,
        kind: 'human',
        name: unit.name,
        fromRoom: 'hr',
        room: action.targetRoom,
        targetRoom: action.targetRoom,
        stationIndex: instantPlace ? slot : null,
        targetStationIndex: instantPlace ? null : slot,
        queuedWhilePaused,
        transitSec: instantPlace ? 0 : unit.transitDurationSec,
      });
      break;
    }

    case 'REFRESH_CANDIDATES': {
      if (next.phase === 'victory' || next.phase === 'defeat') {
        return reject('GAME_OVER', 'Game has ended');
      }
      const steps =
        Array.isArray(data.candidates?.refreshFeeSchedule) && data.candidates.refreshFeeSchedule.length > 0
          ? data.candidates.refreshFeeSchedule
          : HR_REFRESH_FEE_STEPS;
      const fee = next.hr.refreshFee ?? steps[0];
      if (next.treasury.cash < fee) {
        return reject('INSUFFICIENT_CASH', `Need $${fee.toLocaleString()} to refresh HR candidates`);
      }
      next.treasury.cash -= fee;
      next.treasury.cumulativeSpend.hrFees += fee;
      if (next.treasury.quarterSpend) {
        next.treasury.quarterSpend.hrFees += fee;
      }
      next.hr.refreshesThisQuarter = (next.hr.refreshesThisQuarter || 0) + 1;
      next.hr.refreshFee = steps[Math.min(next.hr.refreshesThisQuarter, steps.length - 1)];
      next.hr.candidates = [];
      fillHrCandidates(next, data);
      pushMemo(
        next,
        `Fresh stack of 3 résumés on the hiring desk (-$${Math.round(fee / 1000)}k).`,
        'info',
        { sender: 'HR Desk', senderKind: 'exec' }
      );
      events.push({
        type: 'CANDIDATES_REFRESHED',
        fee,
        nextRefreshFee: next.hr.refreshFee,
        refreshesThisQuarter: next.hr.refreshesThisQuarter,
        count: next.hr.candidates.length,
      });
      break;
    }

    case 'DEPLOY_AGENT': {
      if (next.phase === 'victory' || next.phase === 'defeat') {
        return reject('GAME_OVER', 'Game has ended');
      }
      if (!DEPARTMENTS.includes(action.targetRoom)) {
        return reject('INVALID_ROOM', `Invalid department: ${action.targetRoom}`);
      }
      const model = data.agentById.get(action.modelId);
      if (!model) {
        return reject('UNKNOWN_AGENT', `Unknown AI agent model: ${action.modelId}`);
      }
      const slot = findFirstFreeStation(next, action.targetRoom);
      if (slot === -1) {
        return reject('ROOM_FULL', `${action.targetRoom.toUpperCase()} is full (${ROOM_CAPACITY}/${ROOM_CAPACITY} stations)`);
      }
      if (next.treasury.cash < model.setupCost) {
        return reject('INSUFFICIENT_CASH', `Need $${model.setupCost.toLocaleString()} for ${model.shortName}`);
      }

      const existingSame = next.staff.filter((u) => u.kind === 'agent' && u.modelId === model.id).length;
      if (!next.agentNameCounters || typeof next.agentNameCounters !== 'object') next.agentNameCounters = {};
      // Monotonic per-model counter: decommissioning #1 then redeploying yields #3, never a duplicate #2
      const agentSeq = Math.max(next.agentNameCounters[model.id] || 0, existingSame) + 1;
      next.agentNameCounters[model.id] = agentSeq;
      const agentName = `${model.shortName} #${agentSeq}`;
      const transitSec = round2(2.0 / Math.max(0.5, model.sprintSpeed || 1.35));
      const instantPlace = next.phase === 'kickoff' || next.phase === 'quarterly_review';
      const queuedWhilePaused = !instantPlace && next.speed === 0;
      const unit = {
        id: `ag_${next.nextStaffSeq}`,
        kind: 'agent',
        modelId: model.id,
        name: agentName,
        initials: 'AI',
        title: model.name,
        color: model.color || '#6366F1',
        tier: model.tier || 1,
        room: instantPlace ? action.targetRoom : 'ai_lab',
        stationIndex: instantPlace ? slot : null,
        originRoom: instantPlace ? null : 'ai_lab',
        originStationIndex: null,
        targetRoom: instantPlace ? null : action.targetRoom,
        targetStationIndex: instantPlace ? null : slot,
        transitProgress: 0,
        transitDurationSec: transitSec,
        queuedWhilePaused,
        departedFromDoor: queuedWhilePaused,
        skill: round2(model.baseSkill),
        aiRiskPerMonth: model.aiRiskPerMonth,
        driftMin: model.driftMin,
        driftMax: model.driftMax,
        lastDriftDelta: 0,
        burnout: 0,
        monthlySalary: model.monthlyCompute,
        monthlyCompute: model.monthlyCompute,
        hiredMonth: next.month,
      };

      next.nextStaffSeq += 1;
      next.treasury.cash -= model.setupCost;
      next.treasury.cumulativeSpend.agentCompute += model.setupCost;
      if (next.treasury.quarterSpend) {
        next.treasury.quarterSpend.agentCompute += model.setupCost;
      }
      next.staff.push(unit);
      next.onboardingFlags.firstSpend = true;

      pushMemo(
        next,
        `Online in ${ROOM_CHAT_LABEL[action.targetRoom] || action.targetRoom.toUpperCase()} (${unit.skill.toFixed(2)}× · -${model.aiRiskPerMonth} Sec/mo). Ready for tasks!`,
        'info',
        { sender: agentName, senderKind: 'agent' }
      );
      events.push({
        type: 'AGENT_DEPLOYED',
        agentId: unit.id,
        modelId: model.id,
        name: unit.name,
        targetRoom: action.targetRoom,
        setupCost: model.setupCost,
      });
      events.push({
        type: instantPlace ? 'STAFF_ARRIVED' : 'STAFF_DISPATCHED',
        staffId: unit.id,
        kind: 'agent',
        name: unit.name,
        fromRoom: 'ai_lab',
        room: action.targetRoom,
        targetRoom: action.targetRoom,
        stationIndex: instantPlace ? slot : null,
        targetStationIndex: instantPlace ? null : slot,
        queuedWhilePaused,
        transitSec: instantPlace ? 0 : transitSec,
      });
      break;
    }

    case 'DECOMMISSION_AGENT': {
      if (next.phase === 'victory' || next.phase === 'defeat') {
        return reject('GAME_OVER', 'Game has ended');
      }
      const idx = next.staff.findIndex((u) => u.id === action.agentId && u.kind === 'agent');
      if (idx === -1) {
        return reject('AGENT_NOT_FOUND', `AI Agent not found: ${action.agentId}`);
      }
      const [removed] = next.staff.splice(idx, 1);
      const terminationFee = roundMoney(removed.monthlyCompute || removed.monthlySalary || 0);
      if (terminationFee > 0) {
        next.treasury.cash -= terminationFee;
        next.treasury.monthActualProfit -= terminationFee;
        next.treasury.monthBotWindDownFees = (next.treasury.monthBotWindDownFees || 0) + terminationFee;
        next.treasury.cumulativeSpend.agentCompute =
          (next.treasury.cumulativeSpend.agentCompute || 0) + terminationFee;
        if (next.treasury.quarterSpend) {
          next.treasury.quarterSpend.agentCompute =
            (next.treasury.quarterSpend.agentCompute || 0) + terminationFee;
        }
      }
      const feeNote =
        terminationFee > 0 ? ` (-$${terminationFee.toLocaleString()} wind-down fee)` : '';
      pushMemo(
        next,
        `Powered down ${removed.name}${feeNote}. Compute & Security drag cleared.`,
        'info',
        { sender: 'AI Lab', senderKind: 'exec' }
      );
      events.push({
        type: 'AGENT_DECOMMISSIONED',
        agentId: removed.id,
        name: removed.name,
        terminationFee,
      });
      break;
    }

    case 'HIRE_STAFF': {
      if (next.phase === 'victory' || next.phase === 'defeat') {
        return reject('GAME_OVER', 'Game has ended');
      }
      if (!STAFF_ROLES.includes(action.role)) {
        return reject('INVALID_ROLE', `Unknown role: ${action.role}`);
      }
      const arch = data.archetypeByRole.get(action.role);
      if (!arch) {
        return reject('INVALID_ROLE', `Missing archetype for role: ${action.role}`);
      }
      const targetRoom = DEPARTMENTS.includes(action.departmentId)
        ? action.departmentId
        : arch.homeRoom || 'dev';
      const slot = findFirstFreeStation(next, targetRoom);
      if (slot === -1) {
        return reject('ROOM_FULL', `${targetRoom.toUpperCase()} is full (${ROOM_CAPACITY}/${ROOM_CAPACITY} stations)`);
      }
      if (next.treasury.cash < arch.hireFee) {
        return reject('INSUFFICIENT_CASH', `Need $${arch.hireFee.toLocaleString()} to hire ${arch.shortLabel}`);
      }

      const name = pickNextStaffName(next, data);
      const skills =
        arch.role === 'generalist'
          ? { dev: 0.62, sec: 0.62, infra: 0.62, cx: 0.62 }
          : { dev: 0.42, sec: 0.42, infra: 0.42, cx: 0.42, [arch.role]: 0.76 };

      const portraitId = `portrait_${(next.nextStaffSeq % 6) + 1}`;
      const queuedWhilePaused = next.phase === 'running' && next.speed === 0;
      const staffMember = {
        id: `st_${next.nextStaffSeq}`,
        kind: 'human',
        name,
        initials: name.slice(0, 2).toUpperCase(),
        title: arch.label,
        bio: arch.description || '',
        portraitId,
        avatarId: portraitId,
        role: arch.role,
        room: queuedWhilePaused ? 'hr' : targetRoom,
        stationIndex: queuedWhilePaused ? null : slot,
        originRoom: queuedWhilePaused ? 'hr' : null,
        originStationIndex: null,
        targetRoom: queuedWhilePaused ? targetRoom : null,
        targetStationIndex: queuedWhilePaused ? slot : null,
        transitProgress: 0,
        transitDurationSec: round2(2.0 / Math.max(0.5, arch.sprintSpeed || 1.0)),
        queuedWhilePaused,
        departedFromDoor: queuedWhilePaused,
        skills,
        initialSkills: { ...skills },
        burnout: 0,
        monthlySalary: arch.monthlySalary,
        hiredMonth: next.month,
      };

      next.nextStaffSeq += 1;
      next.treasury.cash -= arch.hireFee;
      next.treasury.cumulativeSpend.hrFees += arch.hireFee;
      if (next.treasury.quarterSpend) {
        next.treasury.quarterSpend.hrFees += arch.hireFee;
      }
      next.staff.push(staffMember);
      next.onboardingFlags.firstSpend = true;
      syncHumanDeploySlots(next, getEffectiveRoomOutput);

      pushMemo(
        next,
        `Hey team! Excited to jump into ${ROOM_CHAT_LABEL[targetRoom] || targetRoom.toUpperCase()}!`,
        'good',
        { sender: staffMember.name, senderKind: 'human' }
      );

      events.push({
        type: 'STAFF_HIRED',
        staffId: staffMember.id,
        name: staffMember.name,
        role: staffMember.role,
        room: targetRoom,
        hireFee: arch.hireFee,
      });
      break;
    }

    case 'MOVE_STAFF': {
      if (next.phase === 'victory' || next.phase === 'defeat') {
        return reject('GAME_OVER', 'Game has ended');
      }
      const res = dispatchStaffMove(next, action.staffId, action.targetRoom, data);
      if (!res.ok) {
        return reject(res.code, res.reason);
      }
      next.onboardingFlags.firstMove = true;
      events.push(res.event);
      events.push(...syncHumanDeploySlots(next, getEffectiveRoomOutput));
      break;
    }

    case 'OPEN_ALERT': {
      const res = openAlert(next, action.alertId, action.resumeSpeed);
      if (!res.ok) {
        return reject(res.code, res.reason);
      }
      events.push(...res.events);
      break;
    }

    case 'CHOOSE_INCIDENT_OPTION': {
      const res = chooseIncidentOption(next, data, action.optionId);
      if (!res.ok) {
        return reject(res.code, res.reason);
      }
      events.push(...res.events);
      events.push(...checkImmediateDefeatConditions(next));
      break;
    }

    case 'DEPLOY_AND_RESUME': {
      if (next.phase !== 'tactical_pause' && next.phase !== 'running') {
        return reject('INVALID_PHASE', `Cannot deploy during ${next.phase}`);
      }
      const resumeSpeed = action.speed === 2 ? 2 : 1;
      next.phase = 'running';
      next.speed = resumeSpeed;
      events.push({ type: 'SPEED_CHANGED', speed: resumeSpeed });
      break;
    }

    case 'SET_SETTING': {
      if (action.key === 'autoResumeIncidents') {
        next.settings.autoResumeIncidents = Boolean(action.value);
      } else {
        return reject('INVALID_SETTING', `Unknown setting: ${action.key}`);
      }
      break;
    }

    default:
      return reject('UNKNOWN_ACTION', `Unknown action type: ${action.type}`);
  }

  syncHumanDeploySlots(next, getEffectiveRoomOutput);
  refreshTreasurySnapshot(next, data, getEffectiveRoomOutput);
  return { state: next, events };
}
