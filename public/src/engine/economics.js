/**
 * Economics, Cash Flow, Proportional Room Trait Dynamics, AI Agent Drift & Valuation
 * Pure zero-DOM ES module matching docs/CONTRACTS.md (Gameplay Refinements Iteration 3).
 */

import { nextFloat } from './rng.js';
import {
  BURNOUT_HEALTH_PENALTY,
  DEPARTMENTS,
  IDLE_OPEX_WARNING_SEC,
  LOW_SECURITY_DRAG_THRESHOLD,
  LOW_SECURITY_MAX_MONTHLY_DRAG,
  LOW_SECURITY_TRUST_THRESHOLD,
  MISSED_QUARTER_HEALTH_PENALTY,
  MONTH_DURATION_SEC,
  OVERDRAFT_LIMIT,
  SKILL_MAX,
  SKILL_MIN,
  TRAIT_SCALE_PER_MONTH,
  UPGRADE_STAFFING_THRESHOLD,
  applyCrowdingCurve,
  clamp,
  getMonthConfig,
  pushMemo,
  round2,
  roundMoney,
} from './state.js';

export function getSecurityIncidentMultiplier(securityPosture) {
  const sec = clamp(securityPosture ?? 60, 0, 100);
  if (sec >= 75) {
    return round2(1.0 - ((sec - 75) / 25) * 0.25);
  }
  if (sec < 50) {
    return round2(1.0 + ((50 - sec) / 50) * 1.0);
  }
  return 1.0;
}

export function getLowSecurityMonthlyDrag(securityPosture) {
  const sec = clamp(securityPosture ?? 60, 0, 100);
  if (sec >= LOW_SECURITY_DRAG_THRESHOLD) {
    return 0;
  }
  return roundMoney(
    ((LOW_SECURITY_DRAG_THRESHOLD - sec) / LOW_SECURITY_DRAG_THRESHOLD) * LOW_SECURITY_MAX_MONTHLY_DRAG
  );
}

export function getProductFactor(productQuality) {
  return clamp(0.75 + 0.60 * (clamp(productQuality, 0, 100) / 100), 0.75, 1.35);
}

export function getUptimeFactor(systemUptime) {
  return clamp(0.60 + 0.40 * (clamp(systemUptime, 0, 100) / 100), 0.60, 1.00);
}

export function getCustomerTrustFactor(customerTrust) {
  return clamp(0.55 + 0.45 * (clamp(customerTrust, 0, 100) / 100), 0.55, 1.00);
}

export function computeMonthlyTotals(state, data) {
  const monthCfg = getMonthConfig(data, state.month);
  const baseRevenue = data?.fiscalCalendar?.baseMonthlyRevenue ?? 100000;
  const seasonal = monthCfg?.seasonalMultiplier ?? 1.0;
  const productFactor = getProductFactor(state.kpis.productQuality);
  const uptimeFactor = getUptimeFactor(state.kpis.systemUptime);
  const trustFactor = getCustomerTrustFactor(state.kpis.customerTrust);
  const upgradeBonus = clamp(state.modifiers.devRevenueMultiplier ?? 1.0, 0.5, 3.0);

  const grossMonthlyRevenue = roundMoney(
    baseRevenue * seasonal * productFactor * uptimeFactor * trustFactor * upgradeBonus
  );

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
  const monthlySecurityDrag = getLowSecurityMonthlyDrag(state.kpis.securityPosture);
  const netMonthlyCashFlow = roundMoney(
    grossMonthlyRevenue -
      monthlyPayroll -
      monthlyAgentCompute -
      monthlyCapexUpkeep -
      monthlyElasticOpex -
      monthlySecurityDrag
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
    revenueFactors: {
      baseMonthlyRevenue: baseRevenue,
      seasonalMultiplier: round2(seasonal),
      productFactor: round2(productFactor),
      uptimeFactor: round2(uptimeFactor),
      trustFactor: round2(trustFactor),
      upgradeRevenueBonus: round2(upgradeBonus),
    },
    monthlyPayroll: roundMoney(monthlyPayroll),
    monthlyAgentCompute: roundMoney(monthlyAgentCompute),
    monthlyCapexUpkeep: roundMoney(monthlyCapexUpkeep),
    monthlyElasticOpex: roundMoney(monthlyElasticOpex),
    monthlySecurityDrag: roundMoney(monthlySecurityDrag),
    activeHazardDrainPerSec: roundMoney(activeHazardDrainPerSec),
    netMonthlyCashFlow,
    effectiveNetMonthlyCashFlow,
    runwayMonths,
    overdraftActive: state.treasury.cash < 0 && state.treasury.cash >= OVERDRAFT_LIMIT,
  };
}

/**
 * Compute live room multipliers (Humans+Bots for traits; Humans-only for upgrades)
 * and exact monthly trait change rates exposed directly to the UI sidebar.
 *
 * Core Rule:
 *   combinedRoomMultiplier === 1.0 -> 0.0/mo base change
 *   combinedRoomMultiplier  >  1.0 -> increases proportionally (+(M - 1) * 6.0 / mo)
 *   combinedRoomMultiplier  <  1.0 -> decreases proportionally ((M - 1) * 6.0 / mo)
 * Plus transparent additive modifiers: completed upgrades, seasonal surges, and AI Bot Security drag.
 */
export function computeRoomDynamics(state, data, getEffectiveRoomOutput) {
  const monthCfg = getMonthConfig(data, state.month);
  const surgeDepts = monthCfg?.surgeActive ? monthCfg.surgeDepartments || [] : [];

  const unitOutputs = { dev: [], sec: [], infra: [], cx: [] };
  const humanOutputs = { dev: [], sec: [], infra: [], cx: [] };
  let totalAgentSecurityDrag = 0;

  for (const unit of state.staff) {
    if (unit.kind === 'agent') {
      totalAgentSecurityDrag += unit.aiRiskPerMonth || 0;
    }
    if (unit.targetRoom || !DEPARTMENTS.includes(unit.room)) continue;
    const out = getEffectiveRoomOutput(state, unit, unit.room, data);
    unitOutputs[unit.room].push(out);
    if (unit.kind === 'human') {
      humanOutputs[unit.room].push(out);
    }
  }

  const roomMult = {
    dev: applyCrowdingCurve(unitOutputs.dev),
    sec: applyCrowdingCurve(unitOutputs.sec),
    infra: applyCrowdingCurve(unitOutputs.infra),
    cx: applyCrowdingCurve(unitOutputs.cx),
  };
  const humanMult = {
    dev: applyCrowdingCurve(humanOutputs.dev),
    sec: applyCrowdingCurve(humanOutputs.sec),
    infra: applyCrowdingCurve(humanOutputs.infra),
    cx: applyCrowdingCurve(humanOutputs.cx),
  };
  state.roomCrowdingActive = {
    dev: unitOutputs.dev.length >= 3,
    sec: unitOutputs.sec.length >= 3,
    infra: unitOutputs.infra.length >= 3,
    cx: unitOutputs.cx.length >= 3,
  };

  let productRate = (roomMult.dev - 1.0) * TRAIT_SCALE_PER_MONTH;
  let securityRate = (roomMult.sec - 1.0) * TRAIT_SCALE_PER_MONTH - totalAgentSecurityDrag;
  let uptimeRate = (roomMult.infra - 1.0) * TRAIT_SCALE_PER_MONTH;
  let trustRate = (roomMult.cx - 1.0) * TRAIT_SCALE_PER_MONTH;

  // Expose active seasonal surges & pressure (2.0/mo raises break-even from 1.0x to 1.5x at TRAIT_SCALE=4.0)
  state.activeSurges = [...surgeDepts];
  if (surgeDepts.includes('dev')) productRate -= 2.0;
  if (surgeDepts.includes('sec')) securityRate -= 2.0;
  if (surgeDepts.includes('infra')) uptimeRate -= 2.0;
  if (surgeDepts.includes('cx')) trustRate -= 2.0;

  // Completed upgrades, active Elastic OpEx additive buffs, and active room event drains
  for (const deptId of DEPARTMENTS) {
    const dept = state.departments[deptId];
    const staffingFactor = clamp(roomMult[deptId] / UPGRADE_STAFFING_THRESHOLD, 0, 1);
    for (const upgradeId of dept.capexOwned) {
      const up = data.capexById.get(upgradeId);
      const eff = up?.effects;
      if (!eff) continue;
      productRate += (eff.productQualityMonthlyDelta || 0) * staffingFactor;
      securityRate += (eff.securityPostureMonthlyDelta || 0) * staffingFactor;
      uptimeRate += (eff.systemUptimeMonthlyDelta || 0) * staffingFactor;
      trustRate += (eff.customerTrustMonthlyDelta || 0) * staffingFactor;
    }
    if (dept.elasticOpexActive && dept.elasticOpexId) {
      const opex = data.opexById.get(dept.elasticOpexId);
      const eff = opex?.effects;
      if (eff) {
        productRate += eff.productQualityMonthlyDelta || 0;
        securityRate += eff.securityPostureMonthlyDelta || 0;
        uptimeRate += eff.systemUptimeMonthlyDelta || 0;
        trustRate += eff.customerTrustMonthlyDelta || 0;
      }
    }
    if (dept.activeEvent && dept.activeEvent.drainPerMonth) {
      const drain = dept.activeEvent.drainPerMonth;
      productRate += drain.productQuality || 0;
      securityRate += drain.securityPosture || 0;
      uptimeRate += drain.systemUptime || 0;
      trustRate += drain.customerTrust || 0;
    }
  }

  // Severe uptime outages gently erode Customer Trust
  if (state.kpis.systemUptime < 80) {
    trustRate -= (80 - state.kpis.systemUptime) * 0.12;
  }

  // Weak security erodes Customer Trust (up to -6.0/mo at 0%)
  if (state.kpis.securityPosture < LOW_SECURITY_TRUST_THRESHOLD) {
    trustRate -= (LOW_SECURITY_TRUST_THRESHOLD - state.kpis.securityPosture) * 0.15;
  }

  const rates = {
    productQuality: round2(productRate),
    securityPosture: round2(securityRate),
    systemUptime: round2(uptimeRate),
    customerTrust: round2(trustRate),
  };

  state.roomMultipliers = {
    dev: round2(roomMult.dev),
    sec: round2(roomMult.sec),
    infra: round2(roomMult.infra),
    cx: round2(roomMult.cx),
  };
  state.roomHumanMultipliers = {
    dev: round2(humanMult.dev),
    sec: round2(humanMult.sec),
    infra: round2(humanMult.infra),
    cx: round2(humanMult.cx),
  };
  state.kpiRates = rates;
  return rates;
}

export function refreshTreasurySnapshot(state, data, getEffectiveRoomOutput = null) {
  const totals = computeMonthlyTotals(state, data);
  state.treasury.grossMonthlyRevenue = totals.grossMonthlyRevenue;
  state.treasury.revenueFactors = totals.revenueFactors;
  state.treasury.monthlyPayroll = totals.monthlyPayroll;
  state.treasury.monthlyAgentCompute = totals.monthlyAgentCompute;
  state.treasury.monthlyCapexUpkeep = totals.monthlyCapexUpkeep;
  state.treasury.monthlyElasticOpex = totals.monthlyElasticOpex;
  state.treasury.monthlySecurityDrag = totals.monthlySecurityDrag;
  state.treasury.activeHazardDrainPerSec = totals.activeHazardDrainPerSec;
  state.treasury.netMonthlyCashFlow = totals.netMonthlyCashFlow;
  state.treasury.effectiveNetMonthlyCashFlow = totals.effectiveNetMonthlyCashFlow;
  state.treasury.runwayMonths = totals.runwayMonths;
  state.treasury.overdraftActive = totals.overdraftActive;
  if (getEffectiveRoomOutput) {
    computeRoomDynamics(state, data, getEffectiveRoomOutput);
  }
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
  const deltaSecDrag = (totals.monthlySecurityDrag || 0) * fraction;
  const deltaNet =
    deltaRev - deltaPayroll - deltaAgentCompute - deltaCapexUpkeep - deltaElastic - deltaSecDrag;

  state.treasury.cash += deltaNet;
  state.treasury.monthActualProfit += deltaNet;
  state.treasury.monthOperatingProfit = (state.treasury.monthOperatingProfit || 0) + deltaNet;
  state.treasury.cumulativeSpend.payroll += deltaPayroll;
  state.treasury.cumulativeSpend.agentCompute += deltaAgentCompute;
  state.treasury.cumulativeSpend.capexUpkeep =
    (state.treasury.cumulativeSpend.capexUpkeep || 0) + deltaCapexUpkeep;
  state.treasury.cumulativeSpend.elasticOpex += deltaElastic;
  if (deltaSecDrag > 0) {
    state.treasury.cumulativeSpend.incidentLoss =
      (state.treasury.cumulativeSpend.incidentLoss || 0) + deltaSecDrag;
  }

  if (state.treasury.quarterSpend) {
    state.treasury.quarterSpend.revenue += deltaRev;
    state.treasury.quarterSpend.payroll += deltaPayroll;
    state.treasury.quarterSpend.agentCompute += deltaAgentCompute;
    state.treasury.quarterSpend.capexUpkeep += deltaCapexUpkeep;
    state.treasury.quarterSpend.elasticOpex += deltaElastic;
    if (deltaSecDrag > 0) {
      state.treasury.quarterSpend.incidentLoss =
        (state.treasury.quarterSpend.incidentLoss || 0) + deltaSecDrag;
    }
  }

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

    const neededForEvent = Boolean(dept.activeEvent);
    const neededForSurge = surgeDepts.includes(deptId);
    const needed = neededForEvent || neededForSurge;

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

export function applyPassiveRoomDynamics(state, data, dt, getEffectiveRoomOutput) {
  const monthDurationSec = data?.fiscalCalendar?.monthDurationSec ?? MONTH_DURATION_SEC;
  const fraction = dt / monthDurationSec;
  const rates = computeRoomDynamics(state, data, getEffectiveRoomOutput);

  state.kpis.productQuality = clamp(state.kpis.productQuality + rates.productQuality * fraction, 0, 100);
  state.kpis.securityPosture = clamp(state.kpis.securityPosture + rates.securityPosture * fraction, 0, 100);
  state.kpis.systemUptime = clamp(state.kpis.systemUptime + rates.systemUptime * fraction, 0, 100);
  state.kpis.customerTrust = clamp(state.kpis.customerTrust + rates.customerTrust * fraction, 0, 100);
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
    if (Math.abs(delta) < 0.04) {
      delta = r.value >= 0.5 ? 0.04 : -0.04;
    }

    const oldSkill = round2(unit.skill);
    let newSkill = round2(clamp(oldSkill + delta, SKILL_MIN, SKILL_MAX));
    if (newSkill === oldSkill) {
      if (delta > 0 && oldSkill < SKILL_MAX) {
        newSkill = round2(clamp(oldSkill + 0.04, SKILL_MIN, SKILL_MAX));
      } else if (delta < 0 && oldSkill > SKILL_MIN) {
        newSkill = round2(clamp(oldSkill - 0.04, SKILL_MIN, SKILL_MAX));
      }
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
    const chatMessage =
      appliedDelta >= 0
        ? `Model update clicked! Output bumped to ${newSkill.toFixed(2)}× (${sign}${appliedDelta.toFixed(2)}).`
        : `Model drifted down to ${newSkill.toFixed(2)}× (${appliedDelta.toFixed(2)}) this quarter...`;
    pushMemo(state, chatMessage, appliedDelta >= 0 ? 'good' : 'warn', {
      sender: unit.name,
      senderKind: 'agent',
    });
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
  const product = clamp(kpis.productQuality ?? 55, 0, 100);
  const posture = clamp(kpis.securityPosture ?? 60, 0, 100);
  const uptime = clamp(kpis.systemUptime ?? 92, 0, 100);
  const trust = clamp(kpis.customerTrust ?? 82, 0, 100);

  const normalizedHealth =
    (product / 100) * 0.25 +
    (posture / 100) * 0.25 +
    (uptime / 100) * 0.25 +
    (trust / 100) * 0.25;

  const mult = clamp(0.5 + normalizedHealth * 1.3, 0.5, 1.8);
  return Number(mult.toFixed(2));
}

export function computeWeightedHealthMultiplier(state) {
  const weights = { 1: 0.15, 2: 0.2, 3: 0.25, 4: 0.4 };
  const qResults = state?.quarterlyResults || [];
  let baseMult;

  if (qResults.length > 0) {
    const byQuarter = new Map();
    for (const qRec of qResults) {
      if (qRec && qRec.quarter >= 1 && qRec.quarter <= 4 && qRec.kpis) {
        byQuarter.set(qRec.quarter, computeHealthMultiplier(qRec.kpis));
      }
    }
    if (!byQuarter.has(4)) {
      byQuarter.set(4, computeHealthMultiplier(state.kpis || {}));
    }

    let weightedSum = 0;
    let weightTotal = 0;
    for (const [q, mult] of byQuarter.entries()) {
      const w = weights[q] || 0;
      if (w > 0) {
        weightedSum += mult * w;
        weightTotal += w;
      }
    }
    baseMult = weightTotal > 0 ? weightedSum / weightTotal : computeHealthMultiplier(state.kpis || {});
  } else {
    baseMult = computeHealthMultiplier(state?.kpis || {});
  }

  const burnoutPenalty = round2((state?.burnoutResignations || 0) * BURNOUT_HEALTH_PENALTY);
  const missedQuarterPenalty = round2((state?.missedQuartersTotal || 0) * MISSED_QUARTER_HEALTH_PENALTY);
  return Number(clamp(baseMult - burnoutPenalty - missedQuarterPenalty, 0.5, 1.8).toFixed(2));
}

export function getMonthOperatingProfit(state) {
  const t = state.treasury;
  const base = t.monthOperatingProfit ?? t.monthActualProfit ?? 0;
  // One-time bot wind-down fees count against operating profit so a Month-12 bot dump
  // cannot inflate the annualized run-rate.
  return base - (t.monthBotWindDownFees || 0);
}

export function computeFinalValuation(state, outcomeOverride = null) {
  const outcome = outcomeOverride || (state.phase === 'defeat' ? 'defeat' : 'victory');
  const endingCash = roundMoney(state.treasury.cash);
  const healthMultiplier = computeWeightedHealthMultiplier(state);
  const burnoutPenalty = round2((state.burnoutResignations || 0) * BURNOUT_HEALTH_PENALTY);
  const missedQuarterPenalty = round2((state.missedQuartersTotal || 0) * MISSED_QUARTER_HEALTH_PENALTY);

  const h2Entries = (state.boardHistory || []).filter((h) => h.month >= 7 && h.month <= 12);
  let annualizedRunRateProfit;
  if (h2Entries.length >= 2) {
    const h2Sum = h2Entries.reduce(
      (sum, h) => sum + (typeof h.operatingProfit === 'number' ? h.operatingProfit : h.actualProfit),
      0
    );
    annualizedRunRateProfit = roundMoney((h2Sum / h2Entries.length) * 6 * 2);
  } else {
    const m12Entry = (state.boardHistory || []).find((h) => h.month === 12);
    const month12Profit = m12Entry
      ? typeof m12Entry.operatingProfit === 'number'
        ? m12Entry.operatingProfit
        : m12Entry.actualProfit
      : state.month === 12 && getMonthOperatingProfit(state) !== 0
        ? getMonthOperatingProfit(state)
        : state.month === 12 && state.treasury.monthActualProfit !== 0
          ? state.treasury.monthActualProfit
          : state.treasury.netMonthlyCashFlow;
    annualizedRunRateProfit = roundMoney(month12Profit * 12);
  }

  const finalValuation =
    outcome === 'victory'
      ? Math.round(endingCash + Math.max(0, annualizedRunRateProfit) * healthMultiplier)
      : Math.max(0, endingCash);

  return {
    endingCash,
    annualizedRunRateProfit,
    annualizedMonth12Profit: annualizedRunRateProfit,
    healthMultiplier,
    burnoutPenalty,
    missedQuarterPenalty,
    finalValuation,
  };
}

export function classifyCioArchetype(state, valuationInfo) {
  const { cumulativeSpend } = state.treasury;
  const capexCount = DEPARTMENTS.reduce((sum, d) => sum + state.departments[d].capexOwned.length, 0);
  const agentCount = state.staff.filter((u) => u.kind === 'agent').length;
  const blueUsed = state.incidentHistory.filter((h) => h.usedBlueOption).length;
  const totalExpired = state.incidentHistory.filter((h) => h.autoExpired).length;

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

  if (state.kpis.securityPosture < 40 && (totalExpired >= 2 || state.kpis.productQuality >= 70)) {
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

  if (capexCount >= 6 && state.kpis.securityPosture >= 75) {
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
