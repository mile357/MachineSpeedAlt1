/**
 * Diegetic CEO Spotlight Tour Overlay (tourOverlay.js)
 * Zero-XSS DOM card rendered inside #tour-layer (outside .office-stage & #quarterly-sidebar
 * so both regions can be marked inert while the tour is open).
 * Diffs by beat id + stepNum so rAF ticks never thrash DOM or steal focus.
 */

import { makeEl, setText } from './shared.js';

const VALID_POS = new Set(['top', 'bottom', 'center']);
const VALID_TONES = new Set(['neutral', 'emerald', 'amber', 'crimson', 'cobalt']);

export function createTourOverlay({ layerEl, onNext, onBack, onSkip }) {
  let currentKey = '';
  let open = false;
  let cardEl = null;
  let nextBtnEl = null;

  function clear() {
    open = false;
    currentKey = '';
    cardEl = null;
    nextBtnEl = null;
    layerEl.classList.add('hidden');
    layerEl.classList.remove('pos-top', 'pos-bottom', 'pos-center');
    layerEl.setAttribute('aria-hidden', 'true');
    layerEl.removeAttribute('role');
    layerEl.removeAttribute('aria-modal');
    layerEl.removeAttribute('aria-labelledby');
    layerEl.textContent = '';
  }

  function update(spotlight) {
    if (!layerEl) return;
    if (!spotlight || !spotlight.beat) {
      if (open || currentKey !== '') clear();
      return;
    }

    const { beat, stepIndex, stepNum, totalSteps, canBack, isLast } = spotlight;
    const rawPos = spotlight.spotlights?.cardPos || beat.spotlights?.cardPos || 'top';
    const pos = VALID_POS.has(rawPos) ? rawPos : 'top';
    const key = `${beat.id}|${stepNum}|${totalSteps}|${pos}|${canBack ? 1 : 0}|${isLast ? 1 : 0}`;
    if (key === currentKey && open) return;
    currentKey = key;
    open = true;

    layerEl.classList.remove('hidden', 'pos-top', 'pos-bottom', 'pos-center');
    layerEl.classList.add(`pos-${pos}`);
    layerEl.setAttribute('aria-hidden', 'false');
    layerEl.setAttribute('role', 'dialog');
    layerEl.setAttribute('aria-modal', 'true');
    layerEl.setAttribute('aria-labelledby', 'tour-card-title');
    layerEl.textContent = '';

    const card = document.createElement('section');
    card.className = 'tour-card';
    card.setAttribute('data-testid', 'tour-card');

    // Top identity & progress row
    const head = document.createElement('div');
    head.className = 'tour-card-head';

    const ident = document.createElement('div');
    ident.className = 'tour-ceo-ident';
    const avatar = makeEl('span', 'tour-ceo-avatar', '★');
    avatar.setAttribute('aria-hidden', 'true');
    const badge = makeEl('span', 'tour-step-badge tabular', `CEO · Step ${stepNum}/${totalSteps}`);
    badge.setAttribute('data-testid', 'tour-step-badge');
    ident.append(avatar, badge);

    const dots = document.createElement('div');
    dots.className = 'tour-progress-dots';
    dots.setAttribute('aria-hidden', 'true');
    for (let i = 0; i < totalSteps; i += 1) {
      const dot = document.createElement('span');
      dot.className = `tour-dot${i === stepIndex ? ' is-current' : i < stepIndex ? ' is-done' : ''}`;
      dots.appendChild(dot);
    }

    head.append(ident, dots);

    // Title & lead
    const title = makeEl('h2', 'tour-card-title', beat.title || '');
    title.id = 'tour-card-title';
    const lead = makeEl('p', 'tour-card-lead', beat.lead || '');

    // Structured bullets
    const bullets = Array.isArray(beat.bullets) ? beat.bullets : [];
    const list = document.createElement('ul');
    list.className = 'tour-bullets';
    for (const item of bullets) {
      const li = document.createElement('li');
      li.className = 'tour-bullet';
      const tone = VALID_TONES.has(item.tone) ? item.tone : 'neutral';
      const icon = makeEl('span', `tour-bullet-icon is-${tone}`, item.icon || '●');
      icon.setAttribute('aria-hidden', 'true');
      const txt = makeEl('span', 'tour-bullet-text', item.text || '');
      li.append(icon, txt);
      list.appendChild(li);
    }

    // Footer controls (>= 44px touch targets)
    const footer = document.createElement('div');
    footer.className = 'tour-card-footer';

    const skipBtn = makeEl('button', 'tour-skip-btn', 'Skip Tour');
    skipBtn.type = 'button';
    skipBtn.setAttribute('data-testid', 'tour-skip-btn');
    skipBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      onSkip?.();
    });

    const nav = document.createElement('div');
    nav.className = 'tour-nav-group';

    if (canBack) {
      const backBtn = makeEl('button', 'tour-back-btn', '← Back');
      backBtn.type = 'button';
      backBtn.setAttribute('data-testid', 'tour-back-btn');
      backBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        onBack?.();
      });
      nav.appendChild(backBtn);
    }

    const nextBtn = makeEl('button', 'tour-next-btn', '');
    nextBtn.type = 'button';
    nextBtn.setAttribute('data-testid', 'tour-next-btn');
    setText(nextBtn, beat.nextLabel || (isLast ? 'Start Planning' : 'Next →'));
    nextBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      onNext?.();
    });
    nav.appendChild(nextBtn);

    footer.append(skipBtn, nav);
    card.append(head, title, lead, list, footer);
    layerEl.appendChild(card);

    cardEl = card;
    nextBtnEl = nextBtn;
  }

  function focusPrimary() {
    if (open && nextBtnEl && nextBtnEl.isConnected && typeof nextBtnEl.focus === 'function') {
      nextBtnEl.focus();
    } else if (open && cardEl && typeof cardEl.focus === 'function') {
      cardEl.focus();
    }
  }

  return {
    update,
    focusPrimary,
    isOpen: () => open
  };
}
