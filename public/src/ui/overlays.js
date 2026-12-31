/**
 * Overlays Coordinator (overlays.js)
 * Anchored over the Left Living Office Stage so the right-hand Quarterly Report stays 100% visible.
 * Delegates modal bodies to focused modules in ./modals/ while owning memoized render keys
 * and accessible focus/aria-labelledby lifecycle.
 */

import { HR_REFRESH_FEE } from '../engine/state.js';
import {
  makeEl,
  formatMoney,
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

export function createOverlays({ overlayEl, data, callbacks }) {
  let lastRenderKey = '';
  let prevMode = 'none';
  const confirmDecommState = { agentId: null };

  function focusFirstInteractive() {
    if (!overlayEl || overlayEl.contains(document.activeElement)) return;
    const target = overlayEl.querySelector('input:not([disabled]), .cta-primary:not([disabled]), .modal-close-btn')
      || overlayEl.querySelector('button:not([disabled])');
    if (target && typeof target.focus === 'function') target.focus({ preventScroll: true });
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
    tutorialEnabled = true
  }) {
    if (!state) return;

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
      const wasPreviewModal = prevMode === 'hr' || prevMode === 'ai_lab' || prevMode === 'tech_tree';
      overlayEl.classList.add('hidden');
      overlayEl.classList.remove('is-quarterly', 'is-below-header');
      overlayEl.textContent = '';
      overlayEl.removeAttribute('aria-labelledby');
      lastRenderKey = 'none';
      prevMode = 'none';
      confirmDecommState.agentId = null;
      if (wasPreviewModal) callbacks.onPreviewAction?.(null);
      return;
    }

    const dynamicPart = computeDynamicKey(mode, state, opts);
    const renderKey = `${mode}|${state.seed}|${state.phase}|${victoryReportReady ? 1 : 0}|${state.activeIncident?.id || ''}|${state.quarter}|${(leaderboardEntries || []).length}|${personalBest?.finalValuation || 0}|${mode === 'title' ? `${tutorialEnabled ? 1 : 0}:${leaderboardMode}` : ''}|${dynamicPart}`;
    if (renderKey === lastRenderKey) return;
    lastRenderKey = renderKey;

    overlayEl.classList.remove('hidden');
    overlayEl.classList.toggle('is-quarterly', mode === 'quarterly_status');
    overlayEl.classList.toggle('is-below-header', mode === 'hr' || mode === 'ai_lab' || mode === 'tech_tree');

    if (mode === 'title' && prevMode === 'title' && overlayEl.querySelector('.overlay-card.is-title #input-player-handle')) {
      const handleLabel = overlayEl.querySelector('label[for="input-player-handle"]');
      if (handleLabel) {
        handleLabel.textContent = leaderboardMode === 'conference' ? 'Leaderboard Callsign' : 'CIO Callsign';
      }
      const tutCheckbox = overlayEl.querySelector('input[data-testid="chk-show-tutorial"]');
      if (tutCheckbox) tutCheckbox.checked = Boolean(tutorialEnabled);
      const metaRow = overlayEl.querySelector('.title-meta-row');
      if (metaRow) {
        metaRow.textContent = '';
        metaRow.appendChild(makeEl('span', '', `7-Room Office · Seed #${state.seed}`));
        metaRow.appendChild(makeEl('span', '', leaderboardMode === 'conference' ? 'Live Conference Board' : '4 Quarters · 12 Months'));
        if (personalBest?.finalValuation > 0) {
          metaRow.appendChild(makeEl('span', '', `Best: ${formatMoney(personalBest.finalValuation)}`));
        }
      }
      syncModalA11y(mode);
      return;
    }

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

    if (mode !== prevMode && (prevMode === 'hr' || prevMode === 'ai_lab' || prevMode === 'tech_tree')) {
      callbacks.onPreviewAction?.(null);
    }
    syncModalA11y(mode);
    if (prevMode === 'none' || mode !== prevMode) focusFirstInteractive();
    prevMode = mode;
  }

  return { render };
}
