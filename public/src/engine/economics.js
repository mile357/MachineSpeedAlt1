/**
 * Economics, Cash Flow, AI Agent Risk/Drift, OpEx Idle Tracking & Valuation
 * Pure zero-DOM ES module matching docs/CONTRACTS.md (7-Room Fauxel Pivot).
 */

import { nextFloat } from './rng.js';
import {
  DEPARTMENTS,
  IDLE_OPEX_WARNING_SEC,
  MONTH_DURATION_SEC,
  OVERDRAFT_LIMIT,
  SKILL_MAX,
  SKILL_MIN,
  clamp,
  getMonthConfig,
  pushMemo,
  round2,
  roundMoney,
} from './state.js';

export function getCustomerTrustFactor(customerTrust) {
  return clamp(0.45 + 0.55 * (customerTrust / 100), 0.45, 1.05);
}

export function computeMonthlyTotals(state, data) {
  const monthCfg = getMonthConfig(data, state.month);
  const baseRevenue = data?.fiscalCalendar?.baseMonthlyRevenue ?? 100000;
  const seasonal = monthCfg?.seasonalMultiplier ?? 1.0;
  const trustFactor = getCustomerTrustFactor(state.kpis.customerTrust);
  const devMult = clamp(state.modifiers.devRevenueMultiplier, 0.5, 4.0);

  const grossMonthlyRevenue = roundMoney(baseRevenue * seasonal * devMult * trustFactor);

  let monthlyPayroll = 0;
  let monthlyAgentCompute = 0;
  for (const unit of state.staff) {
    if (unit.kind === 'agent') {
      monthlyAgentCompute += unit.monthlyCompute ?? unit.monthlySalary ?? 0;
    } else {
      monthlyPayroll += unit.monthlySalary || 0;
    }
  }

  let monthlyCapexUpkeep = 0;
  let monthlyElasticOpex = 0;
  let activeHazardDrainPerSec = 0;
  const opexDiscount = clamp(state.modifiers.elasticOpexDiscount || 0, 0, 0.5);

  for (const deptId of DEPARTMENTS) {
    const dept = state.departments[deptId];
    for (const upgradeId of dept.capexOwned) {
      const up = data.capexById.get(upgradeId);
      if (up) monthlyCapexUpkeep += up.monthlyUpkeep || 0;
    }
    for (const dep of dept.deployments || []) {
      const up = data.capexById.get(dep.nodeId);
      if (up) monthlyCapexUpkeep += up.monthlyUpkeep || 0;
    }
    if (dept.elasticOpexActive && dept.elasticOpexId) {
      const opex = data.opexById.get(dept.elasticOpexId);
      if (opex) {
        monthlyElasticOpex += roundMoney((opex.monthlyBurn || 0) * (1 - opexDiscount));
      }
    }
    if (dept.activeHazard && !dept.activeHazard.cleared && !dept.activeHazard.expired) {
      activeHazardDrainPerSec += Math.max(0, dept.activeHazard.perSecDrain?.cash || 0);
    }
  }

  const monthDurationSec = data?.fiscalCalendar?.monthDurationSec ?? MONTH_DURATION_SEC;
  const netMonthlyCashFlow = roundMoney(
    grossMonthlyRevenue -
      monthlyPayroll -
      monthlyAgentCompute -
      monthlyCapexUpkeep -
      monthlyElasticOpex
  );
  const annualizedHazardBurn = roundMoney(activeHazardDrainPerSec * monthDurationSec);
  const effectiveNetMonthlyCashFlow = roundMoney(netMonthlyCashFlow - annualizedHazardBurn);

  let runwayMonths = null;
  if (effectiveNetMonthlyCashFlow < 0) {
    const cushion = Math.max(0, state.treasury.cash - OVERDRAFT_LIMIT);
    runwayMonths = Number((cushion / Math.abs(effectiveNetMonthlyCashFlow)).toFixed(1));
  }

  return {
    grossMonthlyRevenue,
    monthlyPayroll: roundMoney(monthlyPayroll),
    monthlyAgentCompute: roundMoney(monthlyAgentCompute),
    monthlyCapexUpkeep: roundMoney(monthlyCapexUpkeep),
    monthlyElasticOpex: roundMoney(monthlyElasticOpex),
    activeHazardDrainPerSec: roundMoney(activeHazardDrainPerSec),
    netMonthlyCashFlow,
    effectiveNetMonthlyCashFlow,
    runwayMonths,
    overdraftActive: state.treasury.cash < 0 && state.treasury.cash >= OVERDRAFT_LIMIT,
  };
}

export function refreshTreasurySnapshot(state, data) {
  const totals = computeMonthlyTotals(state, data);
  state.treasury.grossMonthlyRevenue = totals.grossMonthlyRevenue;
  state.treasury.monthlyPayroll = totals.monthlyPayroll;
  state.treasury.monthlyAgentCompute = totals.monthlyAgentCompute;
  state.treasury.monthlyCapexUpkeep = totals.monthlyCapexUpkeep;
  state.treasury.monthlyElasticOpex = totals.monthlyElasticOpex;
  state.treasury.activeHazardDrainPerSec = totals.activeHazardDrainPerSec;
  state.treasury.netMonthlyCashFlow = totals.netMonthlyCashFlow;
  state.treasury.effectiveNetMonthlyCashFlow = totals.effectiveNetMonthlyCashFlow;
  state.treasury.runwayMonths = totals.runwayMonths;
  state.treasury.overdraftActive = totals.overdraftActive;
  return totals;
}

export function applyEconomicTick(state, data, dt) {
  const monthDurationSec = data?.fiscalCalendar?.monthDurationSec ?? MONTH_DURATION_SEC;
  const fraction = dt / monthDurationSec;
  const totals = refreshTreasurySnapshot(state, data);

  const prevOverdraft = state.treasury.overdraftActive;
  const deltaRev = totals.grossMonthlyRevenue * fraction;
  const deltaPayroll = totals.monthlyPayroll * fraction;
  const deltaAgentCompute = totals.monthlyAgentCompute * fraction;
  const deltaCapexUpkeep = totals.monthlyCapexUpkeep * fraction;
  const deltaElastic = totals.monthlyElasticOpex * fraction;
  const deltaNet = deltaRev - deltaPayroll - deltaAgentCompute - deltaCapexUpkeep - deltaElastic;

  state.treasury.cash += deltaNet;
  state.treasury.monthActualProfit += deltaNet;
  state.treasury.cumulativeSpend.payroll += deltaPayroll;
  state.treasury.cumulativeSpend.agentCompute += deltaAgentCompute;
  state.treasury.cumulativeSpend.elasticOpex += deltaElastic;
  state.treasury.overdraftActive = state.treasury.cash < 0 && state.treasury.cash >= OVERDRAFT_LIMIT;

  return {
    enteredOverdraft: !prevOverdraft && state.treasury.overdraftActive,
    insolvent: state.treasury.cash < OVERDRAFT_LIMIT,
  };
}

export function tickElasticOpexIdle(state, data, dt) {
  const monthCfg = getMonthConfig(data, state.month);
  const surgeDepts = monthCfg?.surgeActive ? monthCfg.surgeDepartments || [] : [];
  const events = [];

  for (const deptId of DEPARTMENTS) {
    const dept = state.departments[deptId];
    if (!dept.elasticOpexActive) {
      dept.elasticIdleSeconds = 0;
      dept.idleWarning = false;
      continue;
    }

    const neededForHazard = Boolean(
      dept.activeHazard && !dept.activeHazard.cleared && !dept.activeHazard.expired
    );
    const neededForSurge = surgeDepts.includes(deptId);
    const needed = neededForHazard || neededForSurge;

    if (needed) {
      dept.elasticIdleSeconds = 0;
      dept.idleWarning = false;
    } else {
      const wasWarning = dept.idleWarning;
      dept.elasticIdleSeconds = Number((dept.elasticIdleSeconds + dt).toFixed(2));
      if (dept.elasticIdleSeconds > IDLE_OPEX_WARNING_SEC) {
        dept.idleWarning = true;
        if (!wasWarning) {
          const opex = data.opexById.get(dept.elasticOpexId);
          events.push({
            type: 'OPEX_IDLE_WARNING',
            departmentId: deptId,
            opexId: dept.elasticOpexId,
            message: opex?.idleHint || `Idle Elastic OpEx in ${deptId}`,
          });
        }
      }
    }
  }

  return events;
}

/**
 * Passive monthly KPI dynamics:
 * - Completed Tech Tree nodes & active Elastic OpEx apply passive buffs.
 * - Humans & AI Agents drive room output based on live skills.
 * - Active AI Agents continuously raise Cyber Risk (aiExposure).
 */
export function applyPassiveRoomDynamics(state, data, dt, getEffectiveRoomOutput) {
  const monthDurationSec = data?.fiscalCalendar?.monthDurationSec ?? MONTH_DURATION_SEC;
  const fraction = dt / monthDurationSec;
  const monthCfg = getMonthConfig(data, state.month);
  const surgeDepts = monthCfg?.surgeActive ? monthCfg.surgeDepartments || [] : [];

  let devRevDelta = 0;
  let aiExposureDelta = 1.4; // natural baseline AI feature pressure
  let securityDelta = -1.2; // natural posture entropy if unstaffed
  let uptimeDelta = surgeDepts.includes('infra') ? -4.5 : 1.5;
  let trustDelta = surgeDepts.includes('cx') ? -3.4 : 0.6;

  // Completed Tech Tree nodes & active Elastic OpEx
  for (const deptId of DEPARTMENTS) {
    const dept = state.departments[deptId];
    for (const upgradeId of dept.capexOwned) {
      const up = data.capexById.get(upgradeId);
      const eff = up?.effects;
      if (!eff) continue;
      aiExposureDelta += eff.aiExposureMonthlyDelta || 0;
      securityDelta += eff.securityPostureMonthlyDelta || 0;
      uptimeDelta += eff.systemUptimeMonthlyDelta || 0;
      trustDelta += eff.customerTrustMonthlyDelta || 0;
    }
    if (dept.elasticOpexActive && dept.elasticOpexId) {
      const opex = data.opexById.get(dept.elasticOpexId);
      const eff = opex?.effects;
      if (eff) {
        aiExposureDelta += eff.aiExposureMonthlyDelta || 0;
        securityDelta += eff.securityPostureMonthlyDelta || 0;
        uptimeDelta += eff.systemUptimeMonthlyDelta || 0;
        trustDelta += eff.customerTrustMonthlyDelta || 0;
      }
    }
  }

  // Unit outputs & AI Agent continuous cyber risk
  const roomOutput = { dev: 0, sec: 0, infra: 0, cx: 0 };
  for (const unit of state.staff) {
    if (unit.kind === 'agent') {
      aiExposureDelta += unit.aiRiskPerMonth || 0;
    }
    if (unit.targetRoom || !DEPARTMENTS.includes(unit.room)) continue;
    roomOutput[unit.room] += getEffectiveRoomOutput(state, unit, unit.room, data);
  }

  devRevDelta += roomOutput.dev * 0.028;
  aiExposureDelta += roomOutput.dev * 3.0 + (state.modifiers.aiExposureGrowthBonus || 0);

  aiExposureDelta -= roomOutput.sec * 2.4 + (state.modifiers.securityDrainBonus || 0);
  securityDelta += roomOutput.sec * 1.4;
  if (state.kpis.aiExposure > 50) {
    securityDelta -= (state.kpis.aiExposure - 50) * 0.04;
  }

  uptimeDelta += roomOutput.infra * 2.6 + (state.modifiers.infraCapacityBonus || 0);

  if (state.kpis.systemUptime < 85) {
    trustDelta -= (85 - state.kpis.systemUptime) * 0.14;
  }
  trustDelta += roomOutput.cx * 2.4 + (state.modifiers.cxTrustBufferBonus || 0);

  if (state.modifiers.devRevenueMultiplier < 2.6) {
    state.modifiers.devRevenueMultiplier = clamp(
      state.modifiers.devRevenueMultiplier + devRevDelta * fraction,
      0.5,
      2.6
    );
  }

  state.kpis.aiExposure = clamp(state.kpis.aiExposure + aiExposureDelta * fraction, 0, 100);
  state.kpis.securityPosture = clamp(state.kpis.securityPosture + securityDelta * fraction, 0, 100);
  state.kpis.systemUptime = clamp(state.kpis.systemUptime + uptimeDelta * fraction, 0, 100);
  state.kpis.customerTrust = clamp(state.kpis.customerTrust + trustDelta * fraction, 0, 100);
}

/**
 * Once per quarter (start of Q2, Q3, Q4 — months 4, 7, 10), every active AI Agent's
 * skill fluctuates randomly UP or DOWN using the deterministic seeded PRNG.
 */
export function applyQuarterlyAgentDrift(state) {
  const events = [];
  const quarter = Math.ceil(state.month / 3);

  for (const unit of state.staff) {
    if (unit.kind !== 'agent') continue;
    const minD = typeof unit.driftMin === 'number' ? unit.driftMin : -0.3;
    const maxD = typeof unit.driftMax === 'number' ? unit.driftMax : 0.3;

    const r = nextFloat(state.rngState);
    state.rngState = r.nextState;
    let delta = round2(minD + r.value * (maxD - minD));
    // Guarantee non-trivial swing (minimum magnitude 0.05)
    if (Math.abs(delta) < 0.05) {
      delta = r.value >= 0.5 ? 0.08 : -0.08;
    }

    const oldSkill = round2(unit.skill);
    let newSkill = round2(clamp(oldSkill + delta, SKILL_MIN, SKILL_MAX));
    // If clamped flat at boundary, nudge inward so drift stays observable unless impossible
    if (newSkill === oldSkill) {
      newSkill = oldSkill >= SKILL_MAX ? round2(oldSkill - 0.1) : round2(oldSkill + 0.1);
    }
    const appliedDelta = round2(newSkill - oldSkill);
    unit.skill = newSkill;
    unit.lastDriftDelta = appliedDelta;

    const sign = appliedDelta >= 0 ? '+' : '';
    const message =
      appliedDelta >= 0
        ? `Q${quarter} model update: ${unit.name} improved ${sign}${appliedDelta.toFixed(2)}× (now ${newSkill.toFixed(2)}×)!`
        : `Q${quarter} drift: ${unit.name} hallucinated ${appliedDelta.toFixed(2)}× (now ${newSkill.toFixed(2)}×).`;

    state.quarterlyDriftLog.push({
      quarter,
      agentId: unit.id,
      agentName: unit.name,
      oldSkill,
      newSkill,
      delta: appliedDelta,
      message,
    });
    pushMemo(state, message, appliedDelta >= 0 ? 'good' : 'warn');
    events.push({
      type: 'AGENT_DRIFTED',
      quarter,
      agentId: unit.id,
      agentName: unit.name,
      oldSkill,
      newSkill,
      delta: appliedDelta,
      message,
    });
  }

  return events;
}

export function computeHealthMultiplier(kpis) {
  const uptime = clamp(kpis.systemUptime, 0, 100);
  const trust = clamp(kpis.customerTrust, 0, 100);
  const posture = clamp(kpis.securityPosture, 0, 100);
  const exposure = clamp(kpis.aiExposure, 0, 100);

  const postureGap = posture - exposure;
  const normalizedHealth =
    (uptime / 100) * 0.35 +
    (trust / 100) * 0.35 +
    clamp((postureGap + 100) / 200, 0, 1) * 0.3;

  const mult = clamp(0.5 + normalizedHealth * 1.3, 0.5, 1.8);
  return Number(mult.toFixed(2));
}

export function computeFinalValuation(state, outcomeOverride = null) {
  const outcome = outcomeOverride || (state.phase === 'defeat' ? 'defeat' : 'victory');
  const endingCash = roundMoney(state.treasury.cash);
  const healthMultiplier = computeHealthMultiplier(state.kpis);

  const m12Entry = state.boardHistory.find((h) => h.month === 12);
  const month12Profit = m12Entry
    ? m12Entry.actualProfit
    : state.month === 12 && state.treasury.monthActualProfit !== 0
      ? state.treasury.monthActualProfit
      : state.treasury.netMonthlyCashFlow;
  const annualizedMonth12Profit = roundMoney(month12Profit * 12);

  const finalValuation =
    outcome === 'victory'
      ? Math.round(endingCash + Math.max(0, annualizedMonth12Profit) * healthMultiplier)
      : Math.max(0, endingCash);

  return {
    endingCash,
    annualizedMonth12Profit,
    healthMultiplier,
    finalValuation,
  };
}

export function classifyCioArchetype(state, valuationInfo) {
  const { cumulativeSpend } = state.treasury;
  const capexCount = DEPARTMENTS.reduce((sum, d) => sum + state.departments[d].capexOwned.length, 0);
  const agentCount = state.staff.filter((u) => u.kind === 'agent').length;
  const blueUsed = state.incidentHistory.filter((h) => h.usedBlueOption).length;
  const totalExpired = state.incidentHistory.reduce((sum, h) => sum + (h.hazardsExpired || 0), 0);

  if (state.phase === 'defeat') {
    if (state.defeatReason === 'insolvency') {
      return {
        id: 'runway_burner',
        title: 'Runway Burner',
        tagline: 'Turned Series A cash into vibes before the Q4 holiday frenzy arrived.',
      };
    }
    if (state.defeatReason === 'trust_collapse') {
      return {
        id: 'viral_meltdown',
        title: 'Viral Meltdown',
        tagline: 'The pets were adorable until every customer switched to rival kittens.',
      };
    }
    return {
      id: 'board_evicted',
      title: 'Two-Quarter Casualty',
      tagline: 'Missed two consecutive Board targets — Park City chairlift revoked.',
    };
  }

  if (state.kpis.aiExposure >= 65 && (totalExpired >= 2 || state.kpis.securityPosture < 45)) {
    return {
      id: 'move_fast_breached',
      title: 'Move Fast & Breached Things',
      tagline: 'Shipped viral pet features at Mach 2 while leaving the SOC door propped open.',
    };
  }

  if (agentCount >= 3 && cumulativeSpend.agentCompute > cumulativeSpend.payroll * 0.45) {
    return {
      id: 'agent_gambler',
      title: 'Agent Fleet Gambler',
      tagline: 'Scaled an army of moody AI bots and rode quarterly model updates like powder.',
    };
  }

  if (cumulativeSpend.elasticOpex > Math.max(180000, cumulativeSpend.capex * 1.4)) {
    return {
      id: 'cloud_bill_victim',
      title: 'Cloud Bill Victim',
      tagline: 'Kept burst cloud GPUs humming through calm summer nights like a space heater.',
    };
  }

  if (capexCount >= 6 && state.kpis.securityPosture >= 75 && state.kpis.aiExposure <= 25) {
    return {
      id: 'over_engineered_bunker',
      title: 'Over-Engineered Bunker',
      tagline: 'Fort Knox for virtual corgis — zero breaches, bulletproof audit vault.',
    };
  }

  if (valuationInfo.healthMultiplier >= 1.38 && blueUsed >= 1 && totalExpired === 0) {
    return {
      id: 'wartime_legend',
      title: 'Wartime Legend',
      tagline: 'Turned crises into non-events while compounding enterprise valuation at machine speed.',
    };
  }

  return {
    id: 'balanced_architect',
    title: 'Balanced Architect',
    tagline: 'Hit board targets while keeping the pets thriving and the SOC calm.',
  };
}
