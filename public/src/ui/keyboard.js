/**
 * Global Keyboard Shortcuts Controller (keyboard.js)
 * Enforces explicit-play guardrails: Space/1/2 only control speed while running,
 * never hijack focused buttons/menus/inputs, traps Tab inside active blocking
 * modals / spotlight tour dialogs, and never leaks through open modals.
 */

const FOCUSABLE_SELECTOR = [
  'button:not([disabled])',
  'a[href]',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])'
].join(', ');

function findActiveFocusTrapContainer() {
  const tourEl = document.getElementById('tour-layer');
  if (tourEl && !tourEl.classList.contains('hidden') && tourEl.getAttribute('aria-modal') === 'true') {
    return tourEl;
  }
  const overlayEl = document.getElementById('overlay-layer');
  if (
    overlayEl
    && !overlayEl.classList.contains('hidden')
    && overlayEl.getAttribute('aria-modal') === 'true'
    && !overlayEl.classList.contains('is-quarterly')
  ) {
    return overlayEl;
  }
  return null;
}

function getVisibleFocusables(container) {
  if (!container) return [];
  return Array.from(container.querySelectorAll(FOCUSABLE_SELECTOR)).filter((el) => {
    if (el.closest('.hidden, [hidden], [inert], [aria-hidden="true"]')) return false;
    if (typeof el.getClientRects === 'function' && el.getClientRects().length === 0) return false;
    return true;
  });
}

export function bindKeyboardShortcuts({
  onActivity,
  isMenuOpen,
  onCloseMenu,
  onEscape,
  isOverlayBlocked,
  isTourOpen,
  onTourNext,
  onTourBack,
  onTourSkip,
  getPhase,
  getSpeed,
  onTogglePause,
  onSetSpeed,
  getActiveFocusTrapContainer
}) {
  const onKeyDown = (e) => {
    onActivity?.();
    if (e.key === 'Escape') {
      if (isMenuOpen?.()) {
        e.preventDefault();
        onCloseMenu?.();
        return;
      }
      if (isTourOpen?.()) {
        e.preventDefault();
        onTourSkip?.();
        return;
      }
      onEscape?.();
      return;
    }
    if (e.metaKey || e.ctrlKey || e.altKey) {
      return;
    }
    if (e.key === 'Tab' && !isMenuOpen?.()) {
      const trapContainer = getActiveFocusTrapContainer?.() ?? findActiveFocusTrapContainer();
      if (trapContainer) {
        const focusables = getVisibleFocusables(trapContainer);
        if (focusables.length === 0) {
          e.preventDefault();
          return;
        }
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        const active = document.activeElement;
        const inTrap = Boolean(active && trapContainer.contains(active));
        if (e.shiftKey) {
          if (!inTrap || active === first) {
            e.preventDefault();
            last.focus({ preventScroll: true });
          }
        } else if (!inTrap || active === last) {
          e.preventDefault();
          first.focus({ preventScroll: true });
        }
        return;
      }
    }
    const target = e.target;
    if (target && target.closest && target.closest('input, textarea, select, [contenteditable="true"]')) {
      return;
    }
    if (isTourOpen?.()) {
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        onTourNext?.();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        onTourBack?.();
      }
      // Leave Enter/Space native so focused tour buttons activate normally without leaking to play/pause.
      return;
    }
    const overlayBlocksKeys = Boolean(isOverlayBlocked?.());
    if (overlayBlocksKeys) {
      return;
    }
    if (e.code === 'Space') {
      const interactiveEl = target && target.closest && target.closest('button, a, [role="button"], [role="menuitem"], [role="menuitemcheckbox"]');
      const testId = interactiveEl?.getAttribute?.('data-testid') || '';
      const isSpeedBtn = testId === 'btn-pause' || testId === 'btn-speed-1' || testId === 'btn-speed-2';
      const isMenuBtn = testId === 'btn-menu';
      const isKeyboardFocused = Boolean(interactiveEl?.matches?.(':focus-visible'));
      const phase = getPhase?.();
      if (interactiveEl && isKeyboardFocused && !(phase === 'running' && (isSpeedBtn || isMenuBtn))) {
        return;
      }
      if (phase === 'running') {
        e.preventDefault();
        onTogglePause?.(getSpeed?.());
      }
      return;
    }
    if (e.key === '1' || e.key === '2') {
      if (getPhase?.() === 'running') {
        const spd = e.key === '2' ? 2 : 1;
        onSetSpeed?.(spd);
      }
    }
  };

  document.addEventListener('keydown', onKeyDown);
  return () => document.removeEventListener('keydown', onKeyDown);
}
