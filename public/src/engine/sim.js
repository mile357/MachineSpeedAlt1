/**
 * Machine Speed — Fixed-Timestep Simulation Orchestrator
 * Pure zero-DOM ES module implementing docs/CONTRACTS.md §4.1.
 */

import {
  DEPARTMENTS,
  MONTH_DURATION_SEC,
  OVERDRAFT_LIMIT,
  QUARTERLY_REVIEW_MONTHS,
  STAFF_ROLES,
  TICK_DT,
  applyKpiDeltas,
  clamp,
  cloneState,
  createInitialState,
  getData,
  getMonthConfig,
  getQuarterConfig,
  hasOwnedUpgrade,
  indexData,
  roundMoney,
} from './state.js';
import {
  applyEconomicTick,
  applyPassiveRoomDynamics,
  classifyCioArchetype,
  computeFinalValuation,
  computeMonthlyTotals,
  refreshTreasurySnapshot,
  tickElasticOpexIdle,
} from './economics.js';
import {
  dispatchStaffMove,
  getEffectiveRoomOutput,
  pickNextStaffName,
  previewStaffSelection,
  tickStaff,
} from './staff.js';
import {
  checkScheduledIncidents,
  chooseIncidentOption,
  tickHazards,
} from './incidents.js';

export { TICK_DT, MONTH_DURATION_SEC, OVERDRAFT_LIMIT };

/**
 * Build RunSummary payload suitable for Board Report Card and LeaderboardAdapter.submitRun.
 * @param {object} state
 * @returns {object}
 */
export function getRunSummary(state) {
  const outcome = state.phase === 'defeat' ? 'defeat' : 'victory';
  const valuationInfo = computeFinalValuation(state, outcome);
  const archetype = classifyCioArchetype(state, valuationInfo);
  const blueOptionsUsed = state.incidentHistory.filter((h) => h.usedBlueOption).length;

  return {
    id: `run_${state.seed}_${state.simTick}_${state.month}`,
    seed: state.seed,
    outcome,
    defeatReason: state.defeatReason || null,
    monthsSurvived: outcome === 'victory' ? 12 : state.month,
    endingCash: valuationInfo.endingCash,
    annualizedMonth12Profit: valuationInfo.annualizedMonth12Profit,
    healthMultiplier: valuationInfo.healthMultiplier,
    finalValuation: valuationInfo.finalValuation,
    archetype,
    kpis: {
      aiExposure: Math.round(state.kpis.aiExposure),
      securityPosture: Math.round(state.kpis.securityPosture),
      systemUptime: Math.round(state.kpis.systemUptime),
      customerTrust: Math.round(state.kpis.customerTrust),
    },
    spendBreakdown: {
      capex: roundMoney(state.treasury.cumulativeSpend.capex),
      elasticOpex: roundMoney(state.treasury.cumulativeSpend.elasticOpex),
      payroll: roundMoney(state.treasury.cumulativeSpend.payroll),
      incidentLoss: roundMoney(state.treasury.cumulativeSpend.incidentLoss),
      initiativeCost: roundMoney(state.treasury.cumulativeSpend.initiativeCost),
    },
    incidentsResolved: state.incidentHistory.length,
    blueOptionsUsed,
    missedBlueOption: state.missedBlueOptions.length > 0 ? { ...state.missedBlueOptions[0] } : null,
    completedAt: new Date().toISOString(),
  };
}

/**
 * Create a new canonical GameState from loaded data packs.
 * @param {{ fiscalCalendar, upgrades, incidents, initiatives }} data
 * @param {{ seed?: number, autoResumeIncidents?: boolean, skipTitle?: boolean }} [options]
 */
export function createGame(data, options = {}) {
  const indexed = indexData(data);
  const state = createInitialState(indexed, options);
  refreshTreasurySnapshot(state, indexed);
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

function completeMonth(state, data) {
  const events = [];
  const monthCfg = getMonthConfig(data, state.month);
  const actualProfit = roundMoney(state.treasury.monthActualProfit);
  const targetProfit = monthCfg?.targetProfit ?? 30000;
  const missedTarget = actualProfit < targetProfit;

  state.boardHistory.push({
    month: state.month,
    quarter: state.quarter,
    targetProfit,
    actualProfit,
    missedTarget,
  });

  state.treasury.monthActualProfit = 0;

  // Quarter close check (Months 3, 6, 9, 12)
  if (state.month % 3 === 0) {
    const q = state.quarter;
    const qCfg = getQuarterConfig(data, q);
    const qMonths = state.boardHistory.filter((h) => h.quarter === q);
    const qActual = qMonths.reduce((sum, h) => sum + h.actualProfit, 0);
    const qTarget = qCfg?.targetProfit ?? qMonths.reduce((sum, h) => sum + h.targetProfit, 0);
    const qMissed = qActual < qTarget;

    state.quarterlyResults.push({
      quarter: q,
      targetProfit: qTarget,
      actualProfit: qActual,
      missed: qMissed,
    });

    if (qMissed) {
      state.missedQuarterStreak += 1;
    } else {
      state.missedQuarterStreak = 0;
    }

    if (state.missedQuarterStreak >= 2) {
      events.push(...finalizeDefeat(state, 'missed_quarters'));
      return events;
    }

    if (state.month === 12) {
      events.push(...finalizeVictory(state));
      return events;
    }

    // Trigger Q1/Q2/Q3 Strategic Initiative Draft
    if (QUARTERLY_REVIEW_MONTHS.includes(state.month)) {
      const choices = data.initiatives[String(q)] || [];
      if (choices.length > 0) {
        state.pendingInitiativeChoices = choices.map((c) => ({
          ...c,
          kpiDeltas: c.kpiDeltas ? { ...c.kpiDeltas } : {},
          modifierDeltas: c.modifierDeltas ? { ...c.modifierDeltas } : {},
        }));
        state.phase = 'quarterly_review';
        state.speed = 0;
        events.push({
          type: 'QUARTERLY_REVIEW_STARTED',
          quarter: q,
          targetProfit: qTarget,
          actualProfit: qActual,
          missed: qMissed,
          choices: state.pendingInitiativeChoices,
        });
      }
    }
  }

  // Advance calendar month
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
  }

  return events;
}

/**
 * Advance simulation using fixed 0.1s ticks when phase === 'running' and speed > 0.
 * @param {object} state
 * @param {number} dtSeconds
 * @returns {{ state: object, events: object[] }}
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

  // Cap single frame dt to prevent huge spiral-of-death jumps if tab was backgrounded
  const clampedDt = Math.min(dtSeconds, 600);
  next.tickAccumulator += clampedDt * next.speed;

  while (next.tickAccumulator >= TICK_DT - 1e-9 && next.phase === 'running' && next.speed > 0) {
    // 0. Check pre-tick defeat invariants (e.g., cash < overdraft or trust already <= 0)
    const preDefeat = checkImmediateDefeatConditions(next);
    if (preDefeat.length > 0) {
      events.push(...preDefeat);
      break;
    }

    next.tickAccumulator = Math.max(0, next.tickAccumulator - TICK_DT);
    next.simTick += 1;
    next.elapsedSec = Number((next.elapsedSec + TICK_DT).toFixed(2));
    next.monthProgress = clamp(next.monthProgress + TICK_DT / monthDurationSec, 0, 1);

    // Decay transient board memo
    if (next.lastBoardMemo) {
      next.lastBoardMemo.timeRemainingSec = Math.max(0, next.lastBoardMemo.timeRemainingSec - TICK_DT);
      if (next.lastBoardMemo.timeRemainingSec <= 0) {
        next.lastBoardMemo = null;
      }
    }

    // 1. Staff movement & burnout
    events.push(...tickStaff(next, TICK_DT));

    // 2. Passive room dynamics (KPIs & organic Dev multiplier)
    applyPassiveRoomDynamics(next, data, TICK_DT, getEffectiveRoomOutput);

    // 3. Economics & treasury tick
    const econTick = applyEconomicTick(next, data, TICK_DT);
    if (econTick.enteredOverdraft) {
      events.push({ type: 'OVERDRAFT_WARNING', cash: roundMoney(next.treasury.cash) });
    }

    // 4. Elastic OpEx idle tracking
    events.push(...tickElasticOpexIdle(next, data, TICK_DT));

    // 5. Active hazard drains, containment, and cascades
    events.push(...tickHazards(next, data, TICK_DT));

    // 6. Immediate defeat checks
    const defeatEvents = checkImmediateDefeatConditions(next);
    if (defeatEvents.length > 0) {
      events.push(...defeatEvents);
      break;
    }

    // 7. Scheduled incidents (may transition to 'incident_call' and auto-pause)
    const incEvents = checkScheduledIncidents(next, data);
    if (incEvents.length > 0) {
      events.push(...incEvents);
      break;
    }

    // 8. Month rollover & quarterly checks
    if (next.monthProgress >= 1 - 1e-6) {
      events.push(...completeMonth(next, data));
      if (next.phase !== 'running') break;
    }
  }

  refreshTreasurySnapshot(next, data);
  return { state: next, events };
}

/**
 * Pure Selection-IS-Preview helper for Top Strip & Room Floor highlighting.
 * @param {object} state
 * @param {object} action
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

  if (action.type === 'BUY_CAPEX') {
    const up = data.capexById.get(action.upgradeId);
    if (!up) {
      return { valid: false, reason: 'Unknown CapEx upgrade', cashDelta: 0, newCash: roundMoney(state.treasury.cash), monthlyBurnDelta: 0, newNetMonthlyCashFlow: currentTotals.netMonthlyCashFlow, unlocksBlueOptionLabel: '' };
    }
    const owned = hasOwnedUpgrade(state, up.id);
    if (owned) {
      return { valid: false, reason: 'Already owned', cashDelta: 0, newCash: roundMoney(state.treasury.cash), monthlyBurnDelta: 0, newNetMonthlyCashFlow: currentTotals.netMonthlyCashFlow, unlocksBlueOptionLabel: up.unlocksBlueOptionLabel };
    }
    const affordable = state.treasury.cash >= up.capexCost;
    const burnDelta = -(up.monthlyUpkeep || 0);
    return {
      valid: affordable,
      reason: affordable ? 'Ready to build' : `Short $${(up.capexCost - roundMoney(state.treasury.cash)).toLocaleString()}`,
      cashDelta: -up.capexCost,
      newCash: roundMoney(state.treasury.cash - up.capexCost),
      monthlyBurnDelta: burnDelta,
      newNetMonthlyCashFlow: roundMoney(currentTotals.netMonthlyCashFlow + burnDelta),
      unlocksBlueOptionLabel: up.unlocksBlueOptionLabel || '',
    };
  }

  if (action.type === 'TOGGLE_OPEX') {
    const dept = state.departments[action.departmentId];
    if (!dept) {
      return { valid: false, reason: 'Unknown department', nextActive: false, monthlyBurnDelta: 0, newNetMonthlyCashFlow: currentTotals.netMonthlyCashFlow };
    }
    const opex = data.opexById.get(dept.elasticOpexId);
    if (!opex) {
      return { valid: false, reason: 'No Elastic OpEx configured', nextActive: false, monthlyBurnDelta: 0, newNetMonthlyCashFlow: currentTotals.netMonthlyCashFlow };
    }
    const nextActive = typeof action.active === 'boolean' ? action.active : !dept.elasticOpexActive;
    const discount = clamp(state.modifiers.elasticOpexDiscount || 0, 0, 0.5);
    const effectiveBurn = roundMoney(opex.monthlyBurn * (1 - discount));
    const monthlyBurnDelta = nextActive === dept.elasticOpexActive ? 0 : nextActive ? -effectiveBurn : effectiveBurn;
    return {
      valid: true,
      reason: nextActive ? `Enable ${opex.shortName}` : `Pause ${opex.shortName}`,
      nextActive,
      monthlyBurnDelta,
      newNetMonthlyCashFlow: roundMoney(currentTotals.netMonthlyCashFlow + monthlyBurnDelta),
    };
  }

  if (action.type === 'HIRE_STAFF') {
    const arch = data.archetypeByRole.get(action.role);
    if (!arch) {
      return { valid: false, reason: 'Unknown staff role', cashDelta: 0, newCash: roundMoney(state.treasury.cash), monthlyBurnDelta: 0, newNetMonthlyCashFlow: currentTotals.netMonthlyCashFlow, role: action.role, targetRoom: null };
    }
    const targetRoom =
      DEPARTMENTS.includes(action.departmentId)
        ? action.departmentId
        : arch.homeRoom || 'dev';
    const affordable = state.treasury.cash >= arch.hireFee;
    const burnDelta = -arch.monthlySalary;
    return {
      valid: affordable,
      reason: affordable ? `Hire ${arch.shortLabel}` : `Short $${(arch.hireFee - roundMoney(state.treasury.cash)).toLocaleString()}`,
      cashDelta: -arch.hireFee,
      newCash: roundMoney(state.treasury.cash - arch.hireFee),
      monthlyBurnDelta: burnDelta,
      newNetMonthlyCashFlow: roundMoney(currentTotals.netMonthlyCashFlow + burnDelta),
      role: arch.role,
      targetRoom,
    };
  }

  return { valid: false, reason: `Unsupported preview action: ${action.type}` };
}

/**
 * Apply an executive/player intent action.
 * @param {object} state
 * @param {object} action
 * @returns {{ state: object, events: object[] }}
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
      next.phase = 'running';
      next.speed = typeof action.speed === 'number' ? clamp(action.speed, 0, 2) : 1;
      events.push({ type: 'GAME_STARTED', seed: next.seed, speed: next.speed });
      break;
    }

    case 'SET_SPEED': {
      const targetSpeed = action.speed === 0 || action.speed === 1 || action.speed === 2 ? action.speed : null;
      if (targetSpeed === null) {
        return reject('INVALID_SPEED', 'Speed must be 0, 1, or 2');
      }
      if (next.phase === 'incident_call' || next.phase === 'quarterly_review' || next.phase === 'victory' || next.phase === 'defeat' || next.phase === 'title') {
        return reject('PHASE_LOCKED', `Cannot change speed during ${next.phase}`);
      }
      if (next.phase === 'tactical_pause' && targetSpeed > 0) {
        next.phase = 'running';
      }
      next.speed = targetSpeed;
      events.push({ type: 'SPEED_CHANGED', speed: targetSpeed });
      break;
    }

    case 'BUY_CAPEX': {
      if (next.phase === 'victory' || next.phase === 'defeat') {
        return reject('GAME_OVER', 'Game has ended');
      }
      const up = data.capexById.get(action.upgradeId);
      if (!up) {
        return reject('UNKNOWN_UPGRADE', `Unknown upgrade: ${action.upgradeId}`);
      }
      if (hasOwnedUpgrade(next, up.id)) {
        return reject('ALREADY_OWNED', `${up.shortName} is already built`);
      }
      if (next.treasury.cash < up.capexCost) {
        return reject('INSUFFICIENT_CASH', `Need $${up.capexCost.toLocaleString()} for ${up.shortName}`);
      }

      next.treasury.cash -= up.capexCost;
      next.treasury.cumulativeSpend.capex += up.capexCost;
      next.departments[up.department].capexOwned.push(up.id);
      if (up.effects?.devRevenueMultiplierDelta) {
        next.modifiers.devRevenueMultiplier = clamp(
          next.modifiers.devRevenueMultiplier + up.effects.devRevenueMultiplierDelta,
          0.5,
          3.5
        );
      }
      next.onboardingFlags.firstSpend = true;
      events.push({
        type: 'CAPEX_PURCHASED',
        upgradeId: up.id,
        departmentId: up.department,
        cost: up.capexCost,
        name: up.name,
      });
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
      if (next.treasury.cash < arch.hireFee) {
        return reject('INSUFFICIENT_CASH', `Need $${arch.hireFee.toLocaleString()} to hire ${arch.shortLabel}`);
      }

      const targetRoom = DEPARTMENTS.includes(action.departmentId)
        ? action.departmentId
        : arch.homeRoom || 'dev';
      const name = pickNextStaffName(next, data);
      const staffMember = {
        id: `st_${next.nextStaffSeq}`,
        name,
        initials: name.slice(0, 2).toUpperCase(),
        role: arch.role,
        room: targetRoom,
        originRoom: null,
        targetRoom: null,
        transitProgress: 0,
        transitDurationSec: Number((2.0 / Math.max(0.5, arch.sprintSpeed || 1.0)).toFixed(2)),
        burnout: 0,
        monthlySalary: arch.monthlySalary,
        hiredMonth: next.month,
      };

      next.nextStaffSeq += 1;
      next.treasury.cash -= arch.hireFee;
      next.treasury.cumulativeSpend.capex += 0;
      next.treasury.cumulativeSpend.payroll += arch.hireFee;
      next.staff.push(staffMember);
      next.onboardingFlags.firstSpend = true;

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

    case 'CHOOSE_INITIATIVE': {
      if (next.phase !== 'quarterly_review') {
        return reject('INVALID_PHASE', 'No quarterly review active');
      }
      const card = next.pendingInitiativeChoices.find((c) => c.id === action.initiativeId);
      if (!card) {
        return reject('INVALID_INITIATIVE', `Unknown initiative: ${action.initiativeId}`);
      }
      if (typeof card.cashDelta === 'number' && Number.isFinite(card.cashDelta)) {
        next.treasury.cash += card.cashDelta;
        if (card.cashDelta < 0) {
          next.treasury.cumulativeSpend.initiativeCost += Math.abs(card.cashDelta);
        }
      }
      applyKpiDeltas(next, card.kpiDeltas);
      if (card.modifierDeltas) {
        for (const [k, v] of Object.entries(card.modifierDeltas)) {
          if (typeof v === 'number' && Number.isFinite(v) && k in next.modifiers) {
            next.modifiers[k] += v;
          }
        }
        next.modifiers.elasticOpexDiscount = clamp(next.modifiers.elasticOpexDiscount, 0, 0.5);
        next.modifiers.devRevenueMultiplier = clamp(next.modifiers.devRevenueMultiplier, 0.5, 3.5);
      }
      next.activeInitiatives.push(card.id);
      next.pendingInitiativeChoices = [];
      next.lastBoardMemo = {
        text: `Board approved: ${card.title}`,
        tone: 'blue',
        timeRemainingSec: 7,
      };
      next.phase = 'running';
      next.speed = 1;
      events.push({
        type: 'INITIATIVE_CHOSEN',
        initiativeId: card.id,
        title: card.title,
      });
      events.push(...checkImmediateDefeatConditions(next));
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

  refreshTreasurySnapshot(next, data);
  return { state: next, events };
}
