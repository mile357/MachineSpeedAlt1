/**
 * Incident Director, Blue Option Gating, Multi-Room Hazards, and Cascades
 * Pure zero-DOM ES module matching docs/CONTRACTS.md (Gameplay Refinements Iteration 1).
 */

import { nextFloat } from './rng.js';
import {
  DEPARTMENTS,
  applyKpiDeltas,
  clamp,
  hasOwnedUpgrade,
  pushMemo,
  roundMoney,
} from './state.js';
import { getEffectiveRoomOutput } from './staff.js';

let _hazardSeq = 1;

function nextHazardId(simTick, room) {
  _hazardSeq += 1;
  return `haz_${simTick}_${room}_${_hazardSeq}`;
}

export function computeThreatScale(state) {
  const productBonus = Math.max(0, ((state.kpis.productQuality ?? 55) - 55) / 100) * 0.35;
  const securityGap = ((100 - clamp(state.kpis.securityPosture ?? 60, 0, 100)) / 100) * 0.28;
  const modBonus = state.modifiers.threatSeverityBonus || 0;
  return clamp(0.95 + modBonus + productBonus + securityGap, 0.85, 1.5);
}

export function selectIncidentForSlot(state, data, slot) {
  const catalog = data?.incidents || [];
  if (catalog.length === 0) return null;

  const used = new Set(state.triggeredIncidentIds);

  if (slot === 'onboarding') {
    const onboarding = catalog.find((i) => i.isOnboarding && !used.has(i.id));
    if (onboarding) return onboarding;
  }

  const eligible = catalog.filter(
    (inc) =>
      !inc.isOnboarding &&
      !used.has(inc.id) &&
      state.month >= (inc.minMonth ?? 1) &&
      state.month <= (inc.maxMonth ?? 12)
  );

  const pool =
    eligible.length > 0
      ? eligible
      : catalog.filter((inc) => !inc.isOnboarding && !used.has(inc.id));

  if (pool.length === 0) return null;

  const r = nextFloat(state.rngState);
  state.rngState = r.nextState;
  const idx = Math.floor(r.value * pool.length);
  return pool[idx];
}

export function triggerIncident(state, data, incidentDef) {
  if (!incidentDef) return [];

  const blueDef = incidentDef.blueOption;
  const upgradeId = blueDef?.requiredUpgradeId || null;
  const upgradeDef = upgradeId ? data.capexById.get(upgradeId) : null;
  const blueUnlocked = Boolean(upgradeId && hasOwnedUpgrade(state, upgradeId));

  const options = (incidentDef.options || []).map((opt) => ({
    ...opt,
    isBlue: false,
    locked: false,
  }));

  if (blueDef) {
    options.push({
      ...blueDef,
      isBlue: true,
      locked: !blueUnlocked,
      requiredUpgradeId: upgradeId,
      requiredUpgradeName: upgradeDef?.name || upgradeId,
    });

    if (!blueUnlocked && !state.missedBlueOptions.some((m) => m.incidentId === incidentDef.id)) {
      state.missedBlueOptions.push({
        incidentId: incidentDef.id,
        incidentTitle: incidentDef.title,
        requiredUpgradeId: upgradeId,
        upgradeName: upgradeDef?.name || upgradeId,
        blueOptionLabel: blueDef.label,
      });
    }
  }

  state.activeIncident = {
    id: incidentDef.id,
    title: incidentDef.title,
    category: incidentDef.category,
    severity: incidentDef.severity || 1,
    isOnboarding: Boolean(incidentDef.isOnboarding),
    summary: incidentDef.summary,
    step: 'call',
    chosenOptionId: null,
    usedBlueOption: false,
    blueOptionUnlocked: blueUnlocked,
    blueOptionUpgradeId: upgradeId,
    blueOptionUpgradeName: upgradeDef?.name || upgradeId,
    options,
    hazardsSpawned: 0,
    hazardsCleared: 0,
    hazardsExpired: 0,
    resolutionMemo: '',
  };

  if (!state.triggeredIncidentIds.includes(incidentDef.id)) {
    state.triggeredIncidentIds.push(incidentDef.id);
  }

  state.phase = 'incident_call';
  state.speed = 0;

  pushMemo(state, `Alert: ${incidentDef.title}`, 'bad');

  return [
    {
      type: 'INCIDENT_TRIGGERED',
      incidentId: incidentDef.id,
      title: incidentDef.title,
      category: incidentDef.category,
      severity: incidentDef.severity || 1,
      isOnboarding: Boolean(incidentDef.isOnboarding),
      blueOptionUnlocked: blueUnlocked,
    },
  ];
}

export function checkScheduledIncidents(state, data) {
  if (state.activeIncident || state.phase !== 'running') return [];
  for (const slot of state.plannedIncidentMonths) {
    if (slot.triggered) continue;
    if (state.month === slot.month && state.monthProgress >= slot.triggerProgress) {
      slot.triggered = true;
      const incDef = selectIncidentForSlot(state, data, slot.slot);
      if (incDef) {
        return triggerIncident(state, data, incDef);
      }
    }
  }
  return [];
}

function buildActiveHazard(state, incidentId, def, isOnboarding) {
  const threatScale = isOnboarding ? 1.0 : computeThreatScale(state);
  const workScale = isOnboarding
    ? 1.0
    : clamp(0.9 + 0.34 * (threatScale - 1.0), 0.92, 1.32);
  const drainScale = isOnboarding
    ? 1.0
    : clamp(0.95 + 0.28 * (threatScale - 1.0), 0.95, 1.35);

  const perSec = def.perSecDrain || {};
  return {
    id: nextHazardId(state.simTick, def.room),
    incidentId,
    room: def.room,
    title: def.title,
    description: def.description,
    durationSec: Math.max(12, Math.round(def.durationSec || 40)),
    remainingSec: Math.max(12, Math.round(def.durationSec || 40)),
    workRequired: Math.max(8, Math.round((def.workRequired || 24) * workScale)),
    workDone: 0,
    isPrimary: Boolean(def.isPrimary),
    perSecDrain: {
      cash: roundMoney((perSec.cash || 0) * drainScale),
      productQuality: (perSec.productQuality || 0) * drainScale,
      aiExposure: (perSec.aiExposure || 0) * drainScale,
      securityPosture: (perSec.securityPosture || 0) * drainScale,
      systemUptime: (perSec.systemUptime || 0) * drainScale,
      customerTrust: (perSec.customerTrust || 0) * drainScale,
    },
    cascadeOnExpire: def.cascadeOnExpire
      ? {
          ...def.cascadeOnExpire,
          kpiDeltas: def.cascadeOnExpire.kpiDeltas ? { ...def.cascadeOnExpire.kpiDeltas } : {},
        }
      : null,
    expired: false,
    cleared: false,
  };
}

function recordIncidentLoss(state, amount) {
  if (amount <= 0) return;
  state.treasury.cumulativeSpend.incidentLoss += amount;
  if (state.treasury.quarterSpend) {
    state.treasury.quarterSpend.incidentLoss += amount;
  }
}

export function chooseIncidentOption(state, data, optionId) {
  if (state.phase !== 'incident_call' || !state.activeIncident) {
    return { ok: false, code: 'NO_ACTIVE_CALL', reason: 'No incident call awaiting decision' };
  }

  const opt = state.activeIncident.options.find((o) => o.id === optionId);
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

  if (typeof opt.cashDelta === 'number' && Number.isFinite(opt.cashDelta)) {
    state.treasury.cash += opt.cashDelta;
    if (opt.cashDelta < 0) {
      recordIncidentLoss(state, Math.abs(opt.cashDelta));
      state.treasury.monthActualProfit += opt.cashDelta;
    }
  }
  applyKpiDeltas(state, opt.kpiDeltas);

  let spawned = 0;
  for (const hDef of opt.hazards || []) {
    if (!DEPARTMENTS.includes(hDef.room)) continue;
    state.departments[hDef.room].activeHazard = buildActiveHazard(
      state,
      state.activeIncident.id,
      hDef,
      state.activeIncident.isOnboarding
    );
    spawned += 1;
  }

  state.activeIncident.step = 'triage';
  state.activeIncident.chosenOptionId = opt.id;
  state.activeIncident.usedBlueOption = Boolean(opt.isBlue);
  state.activeIncident.hazardsSpawned = spawned;
  state.activeIncident.resolutionMemo = opt.resolutionMemo || `${state.activeIncident.title} contained.`;

  const events = [
    {
      type: 'INCIDENT_OPTION_CHOSEN',
      incidentId: state.activeIncident.id,
      optionId: opt.id,
      usedBlueOption: Boolean(opt.isBlue),
      hazardsSpawned: spawned,
    },
  ];

  if (opt.isBlue) {
    events.push({
      type: 'BLUE_OPTION_USED',
      incidentId: state.activeIncident.id,
      upgradeId: opt.requiredUpgradeId,
      label: opt.label,
    });
  }

  if (spawned === 0) {
    events.push(...resolveActiveIncident(state));
    state.phase = 'running';
    state.speed = 1;
  } else if (state.settings.autoResumeIncidents) {
    state.phase = 'running';
    state.speed = 1;
  } else {
    state.phase = 'tactical_pause';
    state.speed = 0;
  }

  return { ok: true, events };
}

function resolveActiveIncident(state) {
  if (!state.activeIncident) return [];
  const inc = state.activeIncident;
  const memo = inc.resolutionMemo || `${inc.title} resolved.`;
  const tone = inc.hazardsExpired > 0 ? 'warn' : inc.usedBlueOption ? 'info' : 'good';

  state.incidentHistory.push({
    id: inc.id,
    title: inc.title,
    optionId: inc.chosenOptionId,
    usedBlueOption: inc.usedBlueOption,
    memo,
    month: state.month,
    hazardsExpired: inc.hazardsExpired,
  });

  pushMemo(state, memo, tone);

  if (inc.isOnboarding) {
    state.onboardingFlags.ignitionComplete = true;
  }

  state.activeIncident = null;

  return [
    {
      type: 'INCIDENT_RESOLVED',
      incidentId: inc.id,
      title: inc.title,
      usedBlueOption: inc.usedBlueOption,
      memo,
    },
    { type: 'BOARD_MEMO', text: memo, tone: state.lastBoardMemo?.tone || 'healthy' },
  ];
}

export function getActiveHazardCount(state) {
  let count = 0;
  for (const deptId of DEPARTMENTS) {
    const hz = state.departments[deptId].activeHazard;
    if (hz && !hz.cleared && !hz.expired) count += 1;
  }
  return count;
}

export function tickHazards(state, data, dt) {
  const events = [];

  for (const deptId of DEPARTMENTS) {
    const dept = state.departments[deptId];
    const hz = dept.activeHazard;
    if (!hz || hz.cleared || hz.expired) continue;

    const drainCash = (hz.perSecDrain?.cash || 0) * dt;
    if (drainCash > 0) {
      state.treasury.cash -= drainCash;
      recordIncidentLoss(state, drainCash);
      state.treasury.monthActualProfit -= drainCash;
    }
    applyKpiDeltas(state, {
      productQuality: (hz.perSecDrain?.productQuality || 0) * dt,
      aiExposure: (hz.perSecDrain?.aiExposure || 0) * dt,
      securityPosture: (hz.perSecDrain?.securityPosture || 0) * dt,
      systemUptime: (hz.perSecDrain?.systemUptime || 0) * dt,
      customerTrust: (hz.perSecDrain?.customerTrust || 0) * dt,
    });

    // Both stationary humans AND AI agents help clear active hazards
    let roomWorkRate = 0;
    for (const unit of state.staff) {
      if (unit.targetRoom || unit.room !== deptId) continue;
      roomWorkRate += getEffectiveRoomOutput(state, unit, deptId, data);
    }

    if (dept.elasticOpexActive && dept.elasticOpexId) {
      const opex = data.opexById.get(dept.elasticOpexId);
      const mult = opex?.effects?.hazardWorkMultiplier || 1.0;
      roomWorkRate *= mult;
    }

    hz.workDone = clamp(hz.workDone + roomWorkRate * dt, 0, hz.workRequired);
    hz.remainingSec = Math.max(0, Number((hz.remainingSec - dt).toFixed(2)));

    if (hz.workDone >= hz.workRequired) {
      hz.cleared = true;
      dept.activeHazard = null;
      if (state.activeIncident) {
        state.activeIncident.hazardsCleared += 1;
      }
      events.push({
        type: 'HAZARD_CLEARED',
        room: deptId,
        hazardId: hz.id,
        title: hz.title,
      });
      continue;
    }

    if (hz.remainingSec <= 0) {
      hz.expired = true;
      const cascade = hz.cascadeOnExpire;
      dept.activeHazard = null;
      if (state.activeIncident) {
        state.activeIncident.hazardsExpired += 1;
      }

      if (cascade) {
        if (typeof cascade.cashDelta === 'number' && Number.isFinite(cascade.cashDelta)) {
          state.treasury.cash += cascade.cashDelta;
          if (cascade.cashDelta < 0) {
            recordIncidentLoss(state, Math.abs(cascade.cashDelta));
            state.treasury.monthActualProfit += cascade.cashDelta;
          }
        }
        applyKpiDeltas(state, cascade.kpiDeltas);

        const targetRoom =
          cascade.targetRoom || (cascade.type === 'spawn_ticket_flood' ? 'cx' : null);
        if (
          targetRoom &&
          DEPARTMENTS.includes(targetRoom) &&
          !state.departments[targetRoom].activeHazard
        ) {
          state.departments[targetRoom].activeHazard = buildActiveHazard(
            state,
            hz.incidentId,
            {
              room: targetRoom,
              title: 'Secondary Ticket Flood',
              description: cascade.label || 'Cascade spillover from expired hazard.',
              durationSec: 26,
              workRequired: 18,
              isPrimary: false,
              perSecDrain: {
                cash: 250,
                productQuality: 0,
                aiExposure: 0,
                securityPosture: 0,
                systemUptime: 0,
                customerTrust: -0.25,
              },
              cascadeOnExpire: {
                type: 'kpi_hit',
                label: 'Unanswered tickets erode Customers (-8)',
                cashDelta: -10000,
                kpiDeltas: { customerTrust: -8 },
              },
            },
            false
          );
          if (state.activeIncident) {
            state.activeIncident.hazardsSpawned += 1;
          }
        }

        pushMemo(state, `Cascade: ${cascade.label || hz.title}`, 'bad');
      }

      events.push({
        type: 'HAZARD_EXPIRED',
        room: deptId,
        hazardId: hz.id,
        title: hz.title,
        cascadeLabel: cascade?.label || '',
      });
    }
  }

  if (state.activeIncident && state.activeIncident.step === 'triage' && getActiveHazardCount(state) === 0) {
    events.push(...resolveActiveIncident(state));
  }

  return events;
}
