/**
 * Overlays Coordinator (overlays.js)
 * Anchored over the Left Living Office Stage so the right-hand Quarterly Report stays 100% visible.
 * Delegates modal bodies to focused modules in ./modals/ while owning the top Paused/Planning bar,
 * memoized render keys, and accessible focus/aria-labelledby lifecycle.
 */

import { HR_REFRESH_FEE } from '../engine/state.js';
import {
  makeEl,
  DEPTS,
  getRoomOccupancy
} from './shared.js';
import {
  renderTitleModal,
  renderSeedModal,
  renderConfirmStartQuarterModal
} from './modals/shellModals.js';
import {
  renderHrClipboardModal,
  renderAiLabModal,
  renderRoomUpgradesModal
} from './modals/staffingModals.js';
import { renderIncidentCallModal } from './modals/incidentModal.js';
import {
  renderQuarterlyStatusModal,
  renderReportCardModal,
  renderScoresModal
} from './modals/reportModals.js';

export function createOverlays({ overlayEl, planningBarEl, data, callbacks }) {
  let lastRenderKey = '';
  let lastPlanKey = '';
  let prevMode = 'none';
  const confirmDecommState = { agentId: null };

  function focusFirstInteractive() {
    if (!overlayEl || overlayEl.contains(document.activeElement)) return;
    const target = overlayEl.querySelector('input:not([disabled]), .cta-primary:not([disabled]), .modal-close-btn')
      || overlayEl.querySelector('button:not([disabled])');
    if (target && typeof target.focus === 'function') target.focus();
  }

  function syncModalA11y(mode) {
    if (mode === 'none') {
      overlayEl.removeAttribute('aria-labelledby');
      return;
    }
    const titleEl = overlayEl.querySelector('.overlay-title');
    if (titleEl) {
      titleEl.id = 'overlay-modal-title';
      overlayEl.setAttribute('aria-labelledby', 'overlay-modal-title');
    } else {
      overlayEl.removeAttribute('aria-labelledby');
    }
  }

  function renderPlanningBar(state, { hidePlanningBar, tutorialAutoPause }) {
    if (!planningBarEl) return;
    const inKickoff = state.phase === 'kickoff';
    const inReview = state.phase === 'quarterly_review';
    const isManualPause = state.phase === 'running' && state.speed === 0;
    if (!(inKickoff || inReview || isManualPause) || hidePlanningBar) {
      planningBarEl.classList.remove('is-open');
      planningBarEl.inert = true;
      planningBarEl.setAttribute('aria-hidden', 'true');
      lastPlanKey = '';
      return;
    }

    const queuedCount = DEPTS.filter((d) => (state.departments[d].deployments || []).length > 0).length;
    const doneQ = state.quarterlyResults?.[state.quarterlyResults.length - 1]?.quarter ?? Math.max(1, state.quarter - 1);
    const pKey = `${state.phase}|${state.speed}|${state.quarter}|${doneQ}|${queuedCount}|${state.staff.length}|${tutorialAutoPause || ''}`;
    planningBarEl.classList.add('is-open', 'is-paused-banner');
    planningBarEl.classList.toggle('is-planning', inKickoff || inReview);
    planningBarEl.inert = false;
    planningBarEl.removeAttribute('aria-hidden');
    if (pKey === lastPlanKey) return;
    lastPlanKey = pKey;
    planningBarEl.textContent = '';

    const info = document.createElement('div');
    info.className = 'planning-bar-info';
    const badge = makeEl('span', 'planning-badge is-paused-pill', '⏸ PAUSED');
    badge.setAttribute('data-testid', 'paused-banner-badge');
    let msgText;
    if (inKickoff) {
      msgText = `Q1 Kickoff · Hire & pick upgrades (${queuedCount}/4 depts) · Press ▶ 1x / 2x to start`;
    } else if (inReview) {
      msgText = `Q${doneQ} Review · Pick Q${state.quarter} upgrades (${queuedCount}/4 active) · Press ▶ 1x / 2x to start`;
    } else if (isManualPause && tutorialAutoPause === 'first_incident') {
      msgText = 'CEO Tip · Click the red alert in Team Chat (bottom-right) to respond';
    } else if (isManualPause && tutorialAutoPause === 'first_poaching') {
      msgText = 'CEO Tip · Click the poaching alert in Team Chat (bottom-right) to respond';
    } else {
      msgText = 'Simulation Paused · Stage moves at doorways · Press ▶ 1x / 2x or Space to resume';
    }
    const msg = makeEl('span', 'planning-msg tabular', msgText);
    info.append(badge, msg);
    planningBarEl.appendChild(info);

    if (inKickoff || inReview) {
      const actions = document.createElement('div');
      actions.className = 'planning-bar-actions';

      const infoBtn = document.createElement('button');
      infoBtn.type = 'button';
      infoBtn.className = 'planning-sec-btn';
      infoBtn.setAttribute('data-testid', inKickoff ? 'btn-replay-tutorial' : 'btn-reopen-status');
      infoBtn.textContent = inKickoff ? '💬 CEO Tips' : '📊 Status Report';
      infoBtn.addEventListener('click', () => {
        if (inKickoff) callbacks.onReplayKickoffTutorial?.();
        else callbacks.onOpenQuarterlySlide();
      });

      actions.appendChild(infoBtn);
      planningBarEl.appendChild(actions);
    }
  }

  function resolveMode(state, opts) {
    if (opts.showSeedModal) return 'seed';
    if (opts.showScoresModal) return 'scores';
    if (state.phase === 'title') return 'title';
    if (state.phase === 'incident_call' && state.activeIncident) return 'incident';
    if (state.phase === 'defeat' || (state.phase === 'victory' && opts.victoryReportReady)) return 'report';
    if (opts.pendingStartConfirm) return 'confirm_start';
    if (opts.activeModal === 'hr') return 'hr';
    if (opts.activeModal === 'ai_lab') return 'ai_lab';
    if (opts.activeModal === 'tech_tree' && opts.techTreeRoom) return 'tech_tree';
    if (state.phase === 'quarterly_review' && opts.quarterlySlideOpen) return 'quarterly_status';
    return 'none';
  }

  function computeDynamicKey(mode, state, opts) {
    const occKey = DEPTS.map((d) => getRoomOccupancy(state, d)).join(',');
    if (mode === 'hr') {
      const fee = state.hr?.refreshFee ?? data.candidates?.refreshFee ?? HR_REFRESH_FEE;
      return `${(state.hr?.candidates || []).map((c) => c.id).join(',')}:${fee}:${Math.floor(state.treasury.cash / 1000)}:${occKey}`;
    }
    if (mode === 'ai_lab') {
      const agents = state.staff.filter((u) => u.kind === 'agent');
      return `${agents.map((a) => `${a.id}:${a.room}:${a.skill.toFixed(2)}`).join(',')}:${Math.floor(state.treasury.cash / 1000)}:${occKey}`;
    }
    if (mode === 'tech_tree') {
      const d = state.departments[opts.techTreeRoom];
      const hSpeed = state.roomHumanMultipliers?.[opts.techTreeRoom] ?? 0;
      return `${opts.techTreeRoom}:${hSpeed.toFixed(2)}:${d.capexOwned.join(',')}:${d.deployments.map((x) => `${x.nodeId}:${x.status}:${Math.floor(x.progressSec)}`).join(',')}:${Math.floor(state.treasury.cash / 1000)}`;
    }
    if (mode === 'incident') {
      const inc = state.activeIncident;
      if (inc?.kind === 'poaching') {
        const tgt = (state.staff || []).find((u) => u.id === inc.targetStaffId);
        const depId = tgt && !tgt.targetRoom ? state.departments[tgt.room]?.deployments?.[0]?.nodeId || '' : '';
        return `poach:${inc.targetStaffId || ''}:${tgt?.room || ''}:${tgt?.targetRoom || ''}:${Math.round(tgt?.burnout || 0)}:${depId}`;
      }
      return `sec:${Math.round(state.kpis?.securityPosture ?? 60)}`;
    }
    if (mode === 'confirm_start') {
      return `spd:${opts.pendingStartConfirm?.speed || 1}:${Math.floor(state.treasury.cash / 1000)}:${occKey}`;
    }
    if (mode === 'quarterly_status') {
      const lastQ = state.quarterlyResults?.[state.quarterlyResults.length - 1];
      return `${lastQ?.quarter || 0}:${lastQ?.actualProfit || 0}:${Math.floor(state.treasury.cash / 1000)}:${(state.kpiHistory || []).length}`;
    }
    if (mode === 'scores') {
      const confSig = (opts.leaderboardEntries || []).map((e) => `${e.id || ''}:${e.finalValuation || 0}`).join(',');
      const locSig = (opts.localLeaderboardEntries || []).map((e) => `${e.id || ''}:${e.finalValuation || 0}`).join(',');
      return `scope:${opts.scoresScope}:mode:${opts.leaderboardMode}:conf:${confSig}:loc:${locSig}`;
    }
    if (mode === 'report') {
      return `sub:${opts.lastSubmitMeta?.mode || ''}:${opts.lastSubmitMeta?.rank ?? ''}:${opts.lastSubmitMeta?.savedToShared ? 1 : 0}:${opts.lastSubmitMeta?.remoteReason || ''}:${opts.lastSubmitMeta?.retrying ? 1 : 0}`;
    }
    return '';
  }

  function render({
    state,
    activeModal,
    techTreeRoom,
    quarterlySlideOpen,
    victoryReportReady = true,
    hidePlanningBar = false,
    showScoresModal,
    showSeedModal = false,
    pendingStartConfirm = null,
    leaderboardEntries,
    localLeaderboardEntries = [],
    leaderboardMode = 'local',
    scoresScope = 'local',
    lastSubmitMeta = null,
    playerHandle = '',
    personalBest,
    tutorialEnabled = true,
    tutorialAutoPause = null
  }) {
    if (!state) return;

    renderPlanningBar(state, { hidePlanningBar, tutorialAutoPause });

    const opts = {
      activeModal,
      techTreeRoom,
      quarterlySlideOpen,
      victoryReportReady,
      showScoresModal,
      showSeedModal,
      pendingStartConfirm,
      leaderboardMode,
      scoresScope,
      leaderboardEntries,
      localLeaderboardEntries,
      lastSubmitMeta
    };
    const mode = resolveMode(state, opts);

    if (mode === 'none') {
      overlayEl.classList.add('hidden');
      overlayEl.classList.remove('is-quarterly', 'is-below-header');
      overlayEl.textContent = '';
      overlayEl.removeAttribute('aria-labelledby');
      lastRenderKey = 'none';
      prevMode = 'none';
      confirmDecommState.agentId = null;
      return;
    }

    const dynamicPart = computeDynamicKey(mode, state, opts);
    const renderKey = `${mode}|${state.seed}|${state.phase}|${victoryReportReady ? 1 : 0}|${state.activeIncident?.id || ''}|${state.quarter}|${(leaderboardEntries || []).length}|${personalBest?.finalValuation || 0}|${mode === 'title' ? `${tutorialEnabled ? 1 : 0}:${leaderboardMode}` : ''}|${dynamicPart}`;
    if (renderKey === lastRenderKey) return;
    lastRenderKey = renderKey;

    overlayEl.classList.remove('hidden');
    overlayEl.classList.toggle('is-quarterly', mode === 'quarterly_status');
    overlayEl.classList.toggle('is-below-header', mode === 'hr' || mode === 'ai_lab' || mode === 'tech_tree');
    overlayEl.textContent = '';
    if (mode !== 'ai_lab') confirmDecommState.agentId = null;

    if (mode === 'seed') renderSeedModal({ overlayEl, callbacks });
    else if (mode === 'confirm_start') renderConfirmStartQuarterModal({ overlayEl, state, pendingStartConfirm, callbacks });
    else if (mode === 'title') renderTitleModal({ overlayEl, state, personalBest, tutorialEnabled, playerHandle, leaderboardMode, callbacks });
    else if (mode === 'hr') renderHrClipboardModal({ overlayEl, state, data, callbacks });
    else if (mode === 'ai_lab') renderAiLabModal({ overlayEl, state, data, confirmState: confirmDecommState, callbacks });
    else if (mode === 'tech_tree') renderRoomUpgradesModal({ overlayEl, state, data, roomId: techTreeRoom, callbacks });
    else if (mode === 'incident') renderIncidentCallModal({ overlayEl, state, callbacks });
    else if (mode === 'quarterly_status') renderQuarterlyStatusModal({ overlayEl, state, callbacks });
    else if (mode === 'report') renderReportCardModal({ overlayEl, state, personalBest, conferenceEntries: leaderboardEntries, leaderboardMode, lastSubmitMeta, callbacks });
    else if (mode === 'scores') renderScoresModal({ overlayEl, conferenceEntries: leaderboardEntries, localEntries: localLeaderboardEntries, leaderboardMode, scoresScope, callbacks });

    syncModalA11y(mode);
    if (prevMode === 'none' || mode !== prevMode) focusFirstInteractive();
    prevMode = mode;
  }

  return { render };
}
