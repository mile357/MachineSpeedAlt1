/**
 * Economics, Cash Flow, Elastic OpEx Idle Tracking, and Anti-Exploit Valuation
 * Pure zero-DOM ES module matching docs/CONTRACTS.md.
 */

import {
  DEPARTMENTS,
  IDLE_OPEX_WARNING_SEC,
  MONTH_DURATION_SEC,
  OVERDRAFT_LIMIT,
  clamp,
  getMonthConfig,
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
  for (const member of state.staff) {
    monthlyPayroll += member.monthlySalary || 0;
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
    grossMonthlyRevenue - monthlyPayroll - monthlyCapexUpkeep - monthlyElasticOpex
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
  state.treasury.monthlyCapexUpkeep = totals.monthlyCapexUpkeep;
  state.treasury.monthlyElasticOpex = totals.monthlyElasticOpex;
  state.treasury.activeHazardDrainPerSec = totals.activeHazardDrainPerSec;
  state.treasury.netMonthlyCashFlow = totals.netMonthlyCashFlow;
  state.treasury.effectiveNetMonthlyCashFlow = totals.effectiveNetMonthlyCashFlow;
  state.treasury.runwayMonths = totals.runwayMonths;
  state.treasury.overdraftActive = totals.overdraftActive;
  return totals;
}

/**
 * Apply one fixed simulation tick of cash flow and cumulative spend tracking.
 */
export function applyEconomicTick(state, data, dt) {
  const monthDurationSec = data?.fiscalCalendar?.monthDurationSec ?? MONTH_DURATION_SEC;
  const fraction = dt / monthDurationSec;
  const totals = refreshTreasurySnapshot(state, data);

  const prevOverdraft = state.treasury.overdraftActive;
  const deltaRev = totals.grossMonthlyRevenue * fraction;
  const deltaPayroll = totals.monthlyPayroll * fraction;
  const deltaCapexUpkeep = totals.monthlyCapexUpkeep * fraction;
  const deltaElastic = totals.monthlyElasticOpex * fraction;
  const deltaNet = deltaRev - deltaPayroll - deltaCapexUpkeep - deltaElastic;

  state.treasury.cash += deltaNet;
  state.treasury.monthActualProfit += deltaNet;
  state.treasury.cumulativeSpend.payroll += deltaPayroll;
  state.treasury.cumulativeSpend.elasticOpex += deltaElastic;
  state.treasury.cumulativeSpend.capex += 0; // upfront CapEx recorded on purchase
  state.treasury.overdraftActive = state.treasury.cash < 0 && state.treasury.cash >= OVERDRAFT_LIMIT;

  return {
    enteredOverdraft: !prevOverdraft && state.treasury.overdraftActive,
    insolvent: state.treasury.cash < OVERDRAFT_LIMIT,
    upkeepTick: deltaCapexUpkeep,
  };
}

/**
 * Track whether active Elastic OpEx toggles are sitting idle (no matching hazard or surge).
 * Returns newly triggered OPEX_IDLE_WARNING events.
 */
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

    const neededForHazard = Boolean(dept.activeHazard && !dept.activeHazard.cleared && !dept.activeHazard.expired);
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
 * Apply passive monthly KPI & revenue multiplier effects from upgrades, OpEx, staff, and surges.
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

  // Apply owned CapEx & active Elastic OpEx passive monthly deltas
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

  // Staff outputs across rooms (stationary staff only)
  const roomOutput = { dev: 0, sec: 0, infra: 0, cx: 0 };
  for (const member of state.staff) {
    if (member.targetRoom) continue;
    roomOutput[member.role === 'generalist' ? member.room : member.room] += getEffectiveRoomOutput(
      state,
      member,
      member.room,
      data
    );
  }

  // Dev ships revenue upside + raises AI exposure
  devRevDelta += roomOutput.dev * 0.028;
  aiExposureDelta += roomOutput.dev * 3.0 + (state.modifiers.aiExposureGrowthBonus || 0);

  // Sec drains AI exposure + shores up security posture
  aiExposureDelta -= roomOutput.sec * 2.4 + (state.modifiers.securityDrainBonus || 0);
  securityDelta += roomOutput.sec * 1.4;
  if (state.kpis.aiExposure > 50) {
    securityDelta -= (state.kpis.aiExposure - 50) * 0.04;
  }

  // Infra maintains uptime against seasonal surge
  uptimeDelta += roomOutput.infra * 2.6 + (state.modifiers.infraCapacityBonus || 0);

  // CX converts uptime to trust
  if (state.kpis.systemUptime < 85) {
    trustDelta -= (85 - state.kpis.systemUptime) * 0.14;
  }
  trustDelta += roomOutput.cx * 2.4 + (state.modifiers.cxTrustBufferBonus || 0);

  // Gentle soft cap on organic dev growth so multipliers stay balanced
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
 * Compute HealthMultiplier (0.5..1.8) from docs/CONTRACTS.md §3.
 */
export function computeHealthMultiplier(kpis) {
  const uptime = clamp(kpis.systemUptime, 0, 100);
  const trust = clamp(kpis.customerTrust, 0, 100);
  const posture = clamp(kpis.securityPosture, 0, 100);
  const exposure = clamp(kpis.aiExposure, 0, 100);

  const postureGap = posture - exposure; // -100..+100
  const normalizedHealth =
    (uptime / 100) * 0.35 +
    (trust / 100) * 0.35 +
    clamp((postureGap + 100) / 200, 0, 1) * 0.30;

  const mult = clamp(0.5 + normalizedHealth * 1.3, 0.5, 1.8);
  return Number(mult.toFixed(2));
}

export function computeFinalValuation(state, outcomeOverride = null) {
  const outcome = outcomeOverride || (state.phase === 'defeat' ? 'defeat' : 'victory');
  const endingCash = roundMoney(state.treasury.cash);
  const healthMultiplier = computeHealthMultiplier(state.kpis);

  // Use month 12 actual profit when completed, else netMonthlyCashFlow as best run-rate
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

  if (cumulativeSpend.elasticOpex > Math.max(180000, cumulativeSpend.capex * 1.4)) {
    return {
      id: 'cloud_bill_victim',
      title: 'Cloud Bill Victim',
      tagline: 'Kept burst cloud GPUs humming through calm summer nights like a space heater.',
    };
  }

  if (capexCount >= 4 && state.kpis.securityPosture >= 75 && state.kpis.aiExposure <= 25) {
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
