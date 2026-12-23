/**
 * Global Keyboard Shortcuts Controller (keyboard.js)
 * Enforces explicit-play guardrails: Space/1/2 only control speed while running,
 * never hijack focused buttons/menus/inputs, and never leak through open modals.
 */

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
  onSetSpeed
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
