/**
 * Shell & Flow Modals: Title Screen, Specify Seed, Start Quarter Confirmation (modals/shellModals.js)
 */

import {
  makeEl,
  formatMoney,
  DEPTS,
  DEPT_FULL,
  getRoomOccupancy
} from '../shared.js';
import { makeModalHeader } from './modalShared.js';

export function renderTitleModal({ overlayEl, state, personalBest, tutorialEnabled, playerHandle, leaderboardMode, callbacks }) {
  const card = document.createElement('div');
  card.className = 'overlay-card is-title';

  card.append(
    makeEl('span', 'eyebrow is-cobalt', 'Après Cyber · Park City, UT'),
    makeEl('h1', 'overlay-title title-wordmark', 'Machine Speed'),
    makeEl('p', 'overlay-body', 'You are CIO of AI Pets Co. Balance Humans & AI Bots, build quarterly tech upgrades, grow all four company scores, and survive FY26 crises.')
  );

  const handleRow = document.createElement('div');
  handleRow.className = 'title-handle-row';
  const handleLabel = document.createElement('label');
  handleLabel.className = 'title-handle-label';
  handleLabel.setAttribute('for', 'input-player-handle');
  handleLabel.textContent = leaderboardMode === 'conference' ? 'Leaderboard Callsign' : 'CIO Callsign';
  const handleInput = document.createElement('input');
  handleInput.id = 'input-player-handle';
  handleInput.type = 'text';
  handleInput.maxLength = 20;
  handleInput.autocomplete = 'off';
  handleInput.spellcheck = false;
  handleInput.placeholder = 'Optional handle (e.g. AlpineCIO)';
  handleInput.className = 'handle-input';
  handleInput.setAttribute('data-testid', 'input-player-handle');
  handleInput.value = playerHandle || '';
  handleInput.addEventListener('input', () => callbacks.onUpdatePlayerLabel?.(handleInput.value));
  handleRow.append(handleLabel, handleInput);
  card.appendChild(handleRow);

  const ctaRow = document.createElement('div');
  ctaRow.className = 'title-cta-row';

  const cta = document.createElement('button');
  cta.type = 'button';
  cta.className = 'cta-primary';
  cta.setAttribute('data-testid', 'btn-start');
  cta.textContent = 'Start FY26 Kickoff';
  cta.addEventListener('click', () => callbacks.onStartGame());

  const seedBtn = document.createElement('button');
  seedBtn.type = 'button';
  seedBtn.className = 'cta-secondary';
  seedBtn.setAttribute('data-testid', 'btn-specify-seed');
  seedBtn.textContent = 'Specify Seed';
  seedBtn.addEventListener('click', () => callbacks.onOpenSeedModal());

  ctaRow.append(cta, seedBtn);
  card.appendChild(ctaRow);

  const tutRow = document.createElement('div');
  tutRow.className = 'title-tutorial-row';
  const tutLabel = document.createElement('label');
  tutLabel.className = 'title-tutorial-label';
  tutLabel.setAttribute('data-testid', 'tutorial-toggle-label');
  const tutCheckbox = document.createElement('input');
  tutCheckbox.type = 'checkbox';
  tutCheckbox.className = 'title-tutorial-checkbox';
  tutCheckbox.setAttribute('data-testid', 'chk-show-tutorial');
  tutCheckbox.checked = Boolean(tutorialEnabled);
  tutCheckbox.addEventListener('change', () => callbacks.onToggleTutorialCheckbox?.(tutCheckbox.checked));
  const tutSpan = document.createElement('span');
  tutSpan.textContent = 'Show Tutorial Messages';
  tutLabel.append(tutCheckbox, tutSpan);
  tutRow.appendChild(tutLabel);
  card.appendChild(tutRow);

  const meta = document.createElement('div');
  meta.className = 'title-meta-row tabular';
  meta.appendChild(makeEl('span', '', `7-Room Office · Seed #${state.seed}`));
  meta.appendChild(makeEl('span', '', leaderboardMode === 'conference' ? 'Live Conference Board' : '4 Quarters · 12 Months'));
  if (personalBest?.finalValuation > 0) {
    meta.appendChild(makeEl('span', '', `Best: ${formatMoney(personalBest.finalValuation)}`));
  }
  card.appendChild(meta);
  overlayEl.appendChild(card);
}

export function renderSeedModal({ overlayEl, callbacks }) {
  const card = document.createElement('div');
  card.className = 'overlay-card is-seed-modal';
  card.appendChild(makeModalHeader('Custom Run Seed', 'is-cobalt', 'Specify Seed', true, () => callbacks.onCloseSeedModal()));
  card.appendChild(makeEl('p', 'overlay-body', 'Enter any number to play an exact FY26 seed (share the same number for head-to-head runs).'));

  const form = document.createElement('form');
  form.className = 'seed-form';
  form.noValidate = true;

  const input = document.createElement('input');
  input.type = 'text';
  input.inputMode = 'numeric';
  input.pattern = '[0-9]*';
  input.autocomplete = 'off';
  input.placeholder = 'e.g. 20260401';
  input.className = 'seed-input tabular';
  input.setAttribute('data-testid', 'input-seed');
  input.setAttribute('aria-label', 'Run seed number');

  const errorEl = makeEl('div', 'seed-error hidden', '');
  errorEl.setAttribute('data-testid', 'seed-error');
  errorEl.setAttribute('role', 'alert');

  const actions = document.createElement('div');
  actions.className = 'report-actions';

  const cancelBtn = document.createElement('button');
  cancelBtn.type = 'button';
  cancelBtn.className = 'cta-secondary';
  cancelBtn.setAttribute('data-testid', 'btn-seed-cancel');
  cancelBtn.textContent = 'Cancel';
  cancelBtn.addEventListener('click', () => callbacks.onCloseSeedModal());

  const applyBtn = document.createElement('button');
  applyBtn.type = 'submit';
  applyBtn.className = 'cta-primary';
  applyBtn.setAttribute('data-testid', 'btn-seed-apply');
  applyBtn.textContent = 'Start With Seed';

  actions.append(cancelBtn, applyBtn);
  form.append(input, errorEl, actions);

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const raw = input.value.trim();
    if (!raw || !/^\d+$/.test(raw)) {
      errorEl.textContent = 'Please enter digits only (e.g. 20260401).';
      errorEl.classList.remove('hidden');
      input.focus();
      return;
    }
    errorEl.classList.add('hidden');
    callbacks.onApplySeed(Number(raw) >>> 0);
  });

  input.addEventListener('input', () => {
    if (!errorEl.classList.contains('hidden')) {
      errorEl.classList.add('hidden');
    }
  });

  card.appendChild(form);
  overlayEl.appendChild(card);

  requestAnimationFrame(() => input.focus());
}

export function renderConfirmStartQuarterModal({ overlayEl, state, pendingStartConfirm, callbacks }) {
  const isKickoff = state.phase === 'kickoff';
  const q = state.quarter || 1;
  const speed = pendingStartConfirm?.speed === 2 ? 2 : 1;
  const speedLabel = speed === 2 ? '▶▶ 2x' : '▶ 1x';
  const emptyRooms = DEPTS
    .filter((d) => getRoomOccupancy(state, d) === 0)
    .map((d) => DEPT_FULL[d]);
  const activeBuilds = DEPTS.filter((d) => (state.departments[d].deployments || []).length > 0).length;

  const card = document.createElement('div');
  card.className = 'overlay-card is-compact';
  card.setAttribute('data-testid', 'confirm-start-modal');
  card.appendChild(
    makeModalHeader(
      isKickoff ? 'Q1 Kickoff Reminder' : `Q${q} Planning Reminder`,
      'is-amber',
      `Start Q${q} without hiring or upgrading?`,
      true,
      () => callbacks.onCancelStartQuarter?.()
    )
  );

  const facts = [`${formatMoney(state.treasury.cash)} cash on hand`];
  if (emptyRooms.length > 0) {
    facts.push(`${emptyRooms.length} empty ${emptyRooms.length === 1 ? 'department' : 'departments'} (${emptyRooms.join(', ')})`);
  }
  facts.push(`${activeBuilds}/4 depts building an upgrade`);

  card.appendChild(
    makeEl(
      'p',
      'overlay-body',
      `You haven't hired new staff or queued an upgrade yet (${facts.join(' · ')}). Upgrades can only be started during Kickoff and Quarterly Reviews.`
    )
  );

  const actions = document.createElement('div');
  actions.className = 'report-actions';

  const startBtn = document.createElement('button');
  startBtn.type = 'button';
  startBtn.className = 'cta-secondary';
  startBtn.setAttribute('data-testid', 'btn-confirm-start-anyway');
  startBtn.textContent = `Start Q${q} Anyway (${speedLabel})`;
  startBtn.addEventListener('click', () => callbacks.onConfirmStartQuarter?.());

  const backBtn = document.createElement('button');
  backBtn.type = 'button';
  backBtn.className = 'cta-primary';
  backBtn.setAttribute('data-testid', 'btn-confirm-plan-back');
  backBtn.textContent = 'Go Back & Plan';
  backBtn.addEventListener('click', () => callbacks.onCancelStartQuarter?.());

  actions.append(startBtn, backBtn);
  card.appendChild(actions);
  overlayEl.appendChild(card);

  requestAnimationFrame(() => backBtn.focus());
}
