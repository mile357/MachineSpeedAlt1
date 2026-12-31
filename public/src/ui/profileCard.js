/**
 * Unified Click/Tap Unit Profile & Move Card (profileCard.js)
 * Renders anchored in-room or hallway Profile & Move card with desktop & iPad parity.
 */

import { HUMAN_SKILL_GROWTH_PER_MONTH } from '../engine/state.js';
import {
  DEPTS,
  DEPT_NAMES,
  DEPT_SHORT,
  ROOM_CAPACITY,
  formatMoney,
  getRoomOccupancy,
  getUnitSkill
} from './shared.js';
import { renderUnitAvatarSvg } from './avatar.js';

export function createProfileCard({ profileCardEl, callbacks }) {
  let lastProfileKey = '';
  let confirmDecommId = null;
  let wasVisible = false;
  let returnFocusEl = null;

  function hide({ restoreFocus = true } = {}) {
    profileCardEl.classList.add('hidden');
    lastProfileKey = '';
    if (wasVisible) {
      wasVisible = false;
      const opener = returnFocusEl;
      returnFocusEl = null;
      if (restoreFocus && opener && opener.isConnected && typeof opener.focus === 'function') {
        const active = document.activeElement;
        const focusInsideOrLost = !active
          || active === document.body
          || active === document.documentElement
          || profileCardEl.contains(active);
        if (focusInsideOrLost) {
          opener.focus({ preventScroll: true });
        }
      }
    }
  }

  function resetConfirm() {
    confirmDecommId = null;
  }

  function render(state, { selectedStaffId, hoveredRoomId, blocking = false }) {
    if (confirmDecommId && confirmDecommId !== selectedStaffId) {
      confirmDecommId = null;
    }
    if (blocking || !selectedStaffId) {
      hide({ restoreFocus: !blocking });
      return { missingUnit: false };
    }
    const u = state.staff.find((s) => s.id === selectedStaffId);
    if (!u) {
      hide();
      return { missingUnit: true };
    }

    const opening = !wasVisible;
    if (opening) {
      const active = document.activeElement;
      returnFocusEl = active && active !== document.body && active !== document.documentElement && !profileCardEl.contains(active)
        ? active
        : null;
      wasVisible = true;
    }

    const isQueuedPaused = Boolean(u.targetRoom && (u.transitProgress || 0) <= 0 && (u.queuedWhilePaused || state.speed === 0));
    const anchorRoom = (!u.targetRoom && u.room in DEPT_NAMES)
      ? u.room
      : (isQueuedPaused && u.originRoom in DEPT_NAMES)
        ? u.originRoom
        : 'hallway';
    const isAgent = u.kind === 'agent';
    const occKey = DEPTS.map((d) => getRoomOccupancy(state, d)).join(',');
    const skillsKey = isAgent
      ? `${u.skill.toFixed(2)}:${u.lastDriftDelta || 0}`
      : DEPTS.map((d) => `${(u.skills?.[d] ?? 0).toFixed(2)}:${(u.initialSkills?.[d] ?? 0).toFixed(2)}`).join(',');
    const key = `exp|${u.id}|${anchorRoom}|${u.room}|${u.targetRoom || ''}|${u.originRoom || ''}|${isQueuedPaused ? 1 : 0}|${occKey}|${skillsKey}|${Math.round(u.burnout || 0)}`;

    if (key === lastProfileKey) {
      for (const btn of profileCardEl.querySelectorAll('.profile-dept-row')) {
        btn.classList.toggle('is-hovered', btn.getAttribute('data-skill-dept') === hoveredRoomId);
      }
      return { missingUnit: false };
    }
    lastProfileKey = key;

    const prevFocusedTestId = !opening && profileCardEl.contains(document.activeElement)
      ? document.activeElement.getAttribute('data-testid')
      : null;

    const doorAwayCls = (isQueuedPaused && anchorRoom in DEPT_NAMES) ? ' is-door-away' : '';
    profileCardEl.className = `profile-card pos-${anchorRoom}${doorAwayCls} is-expanded`;
    profileCardEl.textContent = '';

    const head = document.createElement('div');
    head.className = 'profile-head';
    const av = document.createElement('div');
    av.className = 'profile-avatar-box';
    av.appendChild(renderUnitAvatarSvg(u));
    const ident = document.createElement('div');
    ident.className = 'profile-ident';
    const nm = document.createElement('div');
    nm.className = 'profile-name';
    nm.textContent = u.name;
    const ttl = document.createElement('div');
    ttl.className = 'profile-title';
    ttl.textContent = u.title || (isAgent ? 'Autonomous AI Bot' : 'Team Member');
    ident.append(nm, ttl);
    head.append(av, ident);

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'profile-close';
    closeBtn.setAttribute('aria-label', 'Close profile card');
    closeBtn.setAttribute('data-testid', 'profile-close');
    closeBtn.textContent = '✕';
    closeBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      callbacks.onClose();
    });
    head.appendChild(closeBtn);
    profileCardEl.appendChild(head);

    const tags = document.createElement('div');
    tags.className = 'profile-tags tabular';
    if (isAgent) {
      const drift = u.lastDriftDelta || 0;
      const riskChip = document.createElement('span');
      riskChip.className = 'delta-chip is-bad';
      riskChip.textContent = `-${u.aiRiskPerMonth} Sec/mo`;
      const noBuild = document.createElement('span');
      noBuild.className = 'delta-chip is-warn';
      noBuild.textContent = 'No Upgrades';
      tags.append(riskChip, noBuild);
      if (drift !== 0) {
        const dChip = document.createElement('span');
        dChip.className = `delta-chip ${drift > 0 ? 'is-good' : 'is-bad'}`;
        dChip.textContent = `${drift > 0 ? '↑+' : '↓'}${drift.toFixed(2)}× drift`;
        tags.appendChild(dChip);
      }
    } else {
      const buildChip = document.createElement('span');
      buildChip.className = 'delta-chip is-good';
      buildChip.textContent = `Builds · +${HUMAN_SKILL_GROWTH_PER_MONTH.toFixed(2)}×/mo`;
      tags.appendChild(buildChip);
      const bo = u.burnout || 0;
      if (bo > 50) {
        const bChip = document.createElement('span');
        bChip.className = bo >= 75 ? 'delta-chip is-bad' : 'delta-chip is-warn';
        bChip.textContent = bo >= 75
          ? `🔥 Burnout ${Math.round(bo)}% · 100% = Resigns!`
          : `Burnout ${Math.round(bo)}%`;
        tags.appendChild(bChip);
      }
    }
    profileCardEl.appendChild(tags);

    if (u.targetRoom) {
      const banner = document.createElement('div');
      banner.className = 'profile-move-banner';
      banner.setAttribute('data-testid', 'profile-move-banner');
      banner.textContent = `${isQueuedPaused ? 'Queued' : 'Moving'} → ${DEPT_NAMES[u.targetRoom] || u.targetRoom}`;
      profileCardEl.appendChild(banner);
    }

    const list = document.createElement('div');
    list.className = 'profile-dept-list tabular';
    for (const d of DEPTS) {
      const isCurrent = u.room === d && !u.targetRoom;
      const isQueuedTarget = Boolean(u.targetRoom) && u.targetRoom === d;
      const isOriginRoom = Boolean(u.targetRoom) && (u.originRoom || u.room) === d;
      const occ = getRoomOccupancy(state, d);
      const isFull = occ >= ROOM_CAPACITY && !isCurrent && !isQueuedTarget;
      const isHov = hoveredRoomId === d;

      const row = document.createElement('button');
      row.type = 'button';
      row.disabled = isFull;
      row.setAttribute('data-testid', `profile-move-${d}`);
      row.className = `profile-dept-row${isCurrent ? ' is-current' : ''}${isQueuedTarget ? ' is-queued-target' : ''}${isOriginRoom ? ' is-origin-cancel' : ''}${isFull ? ' is-full' : ''}${isHov ? ' is-hovered' : ''}`;
      row.setAttribute('data-skill-dept', d);

      const dLabel = document.createElement('span');
      if (isCurrent) dLabel.textContent = `● ${DEPT_NAMES[d]}`;
      else if (isQueuedTarget) dLabel.textContent = `→ ${DEPT_NAMES[d]}`;
      else if (isOriginRoom) dLabel.textContent = `↩ Stay in ${DEPT_SHORT[d] || DEPT_NAMES[d]} (Cancel)`;
      else dLabel.textContent = DEPT_NAMES[d];

      const valWrap = document.createElement('span');
      valWrap.className = 'profile-skill-val';
      if (isQueuedTarget) {
        const qb = document.createElement('span');
        qb.className = 'queued-badge';
        qb.textContent = isQueuedPaused ? '→ Queued' : '→ En Route';
        valWrap.appendChild(qb);
      } else if (isFull) {
        const fb = document.createElement('span');
        fb.className = 'full-badge';
        fb.textContent = `Full ${ROOM_CAPACITY}/${ROOM_CAPACITY}`;
        valWrap.appendChild(fb);
      }
      const curSkill = getUnitSkill(u, d);
      valWrap.appendChild(document.createTextNode(`${curSkill.toFixed(2)}×`));
      if (!isAgent && u.initialSkills && typeof u.initialSkills[d] === 'number') {
        const delta = curSkill - u.initialSkills[d];
        if (delta >= 0.01) {
          const g = document.createElement('span');
          g.className = 'growth-tag';
          g.textContent = `+${delta.toFixed(2)}×`;
          valWrap.appendChild(g);
        }
      }

      row.append(dLabel, valWrap);
      row.addEventListener('pointerenter', () => callbacks.onHoverRoom(d));
      row.addEventListener('pointerleave', () => callbacks.onLeaveRoom(d));
      row.addEventListener('click', (e) => {
        e.stopPropagation();
        if (isCurrent || isQueuedTarget) {
          callbacks.onClose();
        } else if (isFull) {
          callbacks.onRoomFull(d);
        } else {
          callbacks.onMoveStaff(u.id, d);
        }
      });
      list.appendChild(row);
    }
    profileCardEl.appendChild(list);

    if (isAgent) {
      const db = document.createElement('button');
      db.type = 'button';
      db.className = 'profile-decomm-btn';
      db.setAttribute('data-testid', 'profile-decomm');
      const baseLabel = `Decommission (-${formatMoney(u.monthlyCompute)} fee · saves ${formatMoney(u.monthlyCompute)}/mo)`;
      const confirmLabel = `Confirm Decommission (-${formatMoney(u.monthlyCompute)})?`;
      const alreadyConfirming = confirmDecommId === u.id;
      db.textContent = alreadyConfirming ? confirmLabel : baseLabel;
      db.classList.toggle('is-confirming', alreadyConfirming);
      db.addEventListener('click', (e) => {
        e.stopPropagation();
        const id = u.id;
        if (confirmDecommId !== id) {
          confirmDecommId = id;
          db.textContent = confirmLabel;
          db.classList.add('is-confirming');
          return;
        }
        confirmDecommId = null;
        callbacks.onDecommission(id);
      });
      profileCardEl.appendChild(db);
    } else {
      const hint = document.createElement('div');
      hint.className = 'profile-hint';
      hint.textContent = u.targetRoom
        ? 'Tap origin to cancel · Tap any department to redirect'
        : 'Tap any department to move';
      profileCardEl.appendChild(hint);
    }

    if (opening) {
      const focusTarget = profileCardEl.querySelector('.profile-close')
        || profileCardEl.querySelector('.profile-dept-row:not([disabled])');
      if (focusTarget && typeof focusTarget.focus === 'function') {
        focusTarget.focus({ preventScroll: true });
      }
    } else if (prevFocusedTestId) {
      const restored = profileCardEl.querySelector(`[data-testid="${prevFocusedTestId}"]:not([disabled])`);
      if (restored && typeof restored.focus === 'function') {
        restored.focus({ preventScroll: true });
      }
    }

    return { missingUnit: false };
  }

  return { render, hide, resetConfirm };
}
