/**
 * Incident & Talent Poaching Response Modal (modals/incidentModal.js)
 * Reads live Security multiplier and timeout/penalty constants directly from the engine.
 */

import { getSecurityIncidentMultiplier } from '../../engine/economics.js';
import { ALERT_TIMEOUT_SEC, POACHING_MISSED_TRAIT_HIT } from '../../engine/state.js';
import {
  makeEl,
  formatMoney,
  DEPTS,
  DEPT_LABEL,
  DEPT_FULL,
  shortKpiName
} from '../shared.js';
import { renderUnitAvatarSvg } from '../avatar.js';
import {
  makeModalHeader,
  formatCostRange,
  collectTraitKeys,
  formatDamageProfile
} from './modalShared.js';

export function renderIncidentCallModal({ overlayEl, state, callbacks }) {
  const inc = state.activeIncident;
  const isPoaching = inc.kind === 'poaching';
  const secMult = isPoaching ? 1.0 : getSecurityIncidentMultiplier(state.kpis?.securityPosture);
  const card = document.createElement('div');
  card.className = 'overlay-card';
  card.appendChild(makeModalHeader(
    isPoaching
      ? '◆ Talent Poaching Alert · Retention Decision'
      : `◆ Choose Response · ${String(inc.category || '').replace(/_/g, ' ').toUpperCase()} · Severity ${inc.severity}/3`,
    isPoaching ? 'is-amber' : (inc.severity >= 3 ? 'is-crimson' : 'is-amber'),
    inc.title,
    false
  ));
  card.appendChild(makeEl('p', 'overlay-body', inc.summary));

  if (isPoaching) {
    renderPoachingProfile(card, state, inc);
  } else {
    renderSecurityImpactBanner(card, state);
  }

  const grid = document.createElement('div');
  grid.className = 'options-grid';
  for (const opt of (inc.options || [])) {
    const isBlue = Boolean(opt.isBlue);
    const isLocked = Boolean(opt.locked);
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `option-card${isBlue ? (isLocked ? ' is-blue-locked' : ' is-blue') : ''}`;
    btn.disabled = isLocked;
    btn.setAttribute('data-testid', isBlue ? 'incident-opt-blue' : `incident-opt-${opt.id}`);

    const head = document.createElement('div');
    head.className = 'option-head';
    head.appendChild(makeEl('span', 'option-title', isBlue ? `✦ ${opt.label}` : opt.label));
    if (isBlue) {
      head.appendChild(makeEl('span', 'option-tag', isLocked
        ? `🔒 Requires: ${inc.blueOptionUpgradeName}`
        : `✦ UNLOCKED BY: ${inc.blueOptionUpgradeName}`));
    }

    const chips = document.createElement('div');
    chips.className = 'option-chips tabular';

    const optSecMult = (!isPoaching && !isBlue) ? secMult : 1.0;
    const rawRange = Array.isArray(opt.costRange) && opt.costRange.length >= 2 ? opt.costRange : null;
    const scaledRange = rawRange
      ? [Math.round(Number(rawRange[0] || 0) * optSecMult), Math.round(Number(rawRange[1] || 0) * optSecMult)]
      : opt.costRange;
    const costText = formatCostRange(scaledRange);
    const hasZeroCost = !Array.isArray(scaledRange) || ((scaledRange[0] || 0) <= 0 && (scaledRange[1] || 0) <= 0);
    const costTone = isBlue
      ? 'is-cobalt-chip'
      : opt.retentionAction === 'depart'
        ? ''
        : hasZeroCost ? 'is-good' : 'is-warn';
    chips.appendChild(makeEl('span', `delta-chip${costTone ? ` ${costTone}` : ''}`, costText));

    if (opt.effectHint) {
      const hintTone = opt.retentionAction === 'depart'
        ? 'is-bad'
        : opt.retentionAction === 'raise'
          ? 'is-warn'
          : opt.retentionAction === 'bonus'
            ? 'is-good'
            : 'is-cobalt-chip';
      chips.appendChild(makeEl('span', `delta-chip ${hintTone}`, opt.effectHint));
    }

    const traitKeys = Array.isArray(opt.affectedTraits) && opt.affectedTraits.length > 0
      ? opt.affectedTraits
      : collectTraitKeys(opt);
    const traitLabels = [...new Set(traitKeys.map(shortKpiName))];
    if (traitLabels.length > 0 || (!isPoaching && !opt.effectHint)) {
      chips.appendChild(makeEl(
        'span',
        'delta-chip',
        traitLabels.length > 0 ? `Affects: ${traitLabels.join(', ')}` : 'Affects: None'
      ));
    }

    const roomCount = (opt.roomImpacts || []).length;
    if (roomCount > 0 || (!isPoaching && !opt.effectHint)) {
      const scopeLabel = `${roomCount} ${roomCount === 1 ? 'department' : 'departments'}`;
      const profileLabel = formatDamageProfile(opt.damageProfile);
      const profileTone = isBlue ? 'is-cobalt-chip' : opt.damageProfile === 'both' ? 'is-bad' : 'is-warn';
      chips.appendChild(makeEl(
        'span',
        `delta-chip ${profileTone}`,
        roomCount > 0 ? `${scopeLabel} · ${profileLabel}` : profileLabel
      ));
    }

    btn.append(head, makeEl('span', 'option-desc', opt.description), chips);
    if (!isLocked) btn.addEventListener('click', () => callbacks.onChooseIncidentOption(opt.id));
    grid.appendChild(btn);
  }

  card.appendChild(grid);
  card.appendChild(makeEl(
    'div',
    'option-hint',
    isPoaching
      ? `Time resumes immediately after your retention decision. Ignoring a poaching alert causes an abrupt walkout (${POACHING_MISSED_TRAIT_HIT} dept score).`
      : `Exact cost and duration remain uncertain until committed. Ignoring an alert for ${ALERT_TIMEOUT_SEC}s triggers an escalated worst-case hit.`
  ));
  overlayEl.appendChild(card);
}

function renderPoachingProfile(card, state, inc) {
  const target = (state.staff || []).find((u) => u.id === inc.targetStaffId);
  if (!target) return;

  const profile = document.createElement('div');
  profile.className = 'poach-profile-card';
  profile.setAttribute('data-testid', 'poach-target-profile');

  const head = document.createElement('div');
  head.className = 'poach-profile-head';

  const avatarBox = document.createElement('div');
  avatarBox.className = 'poach-avatar-box';
  avatarBox.setAttribute('aria-label', `${target.name} avatar`);
  avatarBox.appendChild(renderUnitAvatarSvg(target));

  const ident = document.createElement('div');
  ident.className = 'poach-ident';
  ident.append(
    makeEl('div', 'poach-name', target.name),
    makeEl('div', 'poach-role', target.title || 'Team Member')
  );

  const chips = document.createElement('div');
  chips.className = 'poach-meta-chips tabular';
  if (target.targetRoom) {
    const fromLbl = DEPT_FULL[target.originRoom || target.room] || target.originRoom || target.room;
    const toLbl = DEPT_FULL[target.targetRoom] || target.targetRoom;
    chips.appendChild(makeEl('span', 'delta-chip is-cobalt-chip', `→ Moving: ${fromLbl} → ${toLbl}`));
  } else {
    chips.appendChild(makeEl('span', 'delta-chip', `● Assigned: ${DEPT_FULL[target.room] || target.room}`));
  }
  chips.appendChild(makeEl('span', 'delta-chip', `${formatMoney(target.monthlySalary)}/mo`));
  if ((target.burnout || 0) > 50) {
    chips.appendChild(makeEl(
      'span',
      `delta-chip ${target.burnout >= 75 ? 'is-bad' : 'is-warn'}`,
      `Burnout ${Math.round(target.burnout)}%`
    ));
  }
  const activeDeps = !target.targetRoom ? (state.departments[target.room]?.deployments || []) : [];
  if (activeDeps.length > 0) {
    chips.appendChild(makeEl('span', 'delta-chip is-cobalt-chip', `🔧 Building: ${activeDeps[0].shortName}`));
  }

  head.append(avatarBox, ident, chips);

  const maxSkill = Math.max(...DEPTS.map((d) => Number(target.skills?.[d] || 0)));
  const skillsGrid = document.createElement('div');
  skillsGrid.className = 'poach-skills-grid tabular';
  for (const d of DEPTS) {
    const val = Number(target.skills?.[d] || 0);
    const isBest = maxSkill > 0 && val >= maxSkill - 0.01;
    const cell = document.createElement('div');
    cell.className = `poach-skill-cell${isBest ? ' is-best' : ''}`;
    cell.appendChild(makeEl('span', 'poach-skill-dept', DEPT_LABEL[d]));

    const valWrap = document.createElement('span');
    valWrap.className = 'poach-skill-val';
    valWrap.appendChild(makeEl('span', '', `${val.toFixed(2)}×`));
    const initVal = target.initialSkills?.[d];
    if (typeof initVal === 'number' && val - initVal >= 0.01) {
      valWrap.appendChild(makeEl('span', 'growth-tag', `+${(val - initVal).toFixed(2)}×`));
    }
    cell.appendChild(valWrap);
    skillsGrid.appendChild(cell);
  }

  profile.append(head, skillsGrid);
  card.appendChild(profile);
}

function renderSecurityImpactBanner(card, state) {
  const sec = Math.round(state.kpis?.securityPosture ?? 60);
  const multVal = getSecurityIncidentMultiplier(sec);
  if (multVal > 1.001) {
    const banner = makeEl(
      'div',
      'sec-impact-banner is-exposed tabular',
      `⚠ Low Security (${sec}%) amplifying standard incident cost & work by ${multVal.toFixed(2)}× (Blue Option shielded)`
    );
    banner.setAttribute('data-testid', 'security-impact-banner');
    card.appendChild(banner);
  } else if (multVal < 0.999) {
    const pct = Math.round((1 - multVal) * 100);
    const banner = makeEl(
      'div',
      'sec-impact-banner is-shielded tabular',
      `🛡 Strong Security (${sec}%) shielding standard incident cost & work (-${pct}%)`
    );
    banner.setAttribute('data-testid', 'security-impact-banner');
    card.appendChild(banner);
  }
}
