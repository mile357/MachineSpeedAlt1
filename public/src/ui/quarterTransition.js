/**
 * Quarter-End Banner & Conference Room Gather Choreography Controller (quarterTransition.js)
 */

export function createQuarterTransition({ bannerEl, onSkip }) {
  let state = null; // null | { stage: 'banner'|'gathering'|'ready', elapsed, quarter, isVictory, missed }
  let lastBannerKey = '';

  function start({ quarter, isVictory = false, missed = false }) {
    state = {
      stage: 'banner',
      elapsed: 0,
      quarter,
      isVictory: Boolean(isVictory),
      missed: Boolean(missed)
    };
  }

  function clear() {
    state = null;
  }

  function isBlocking() {
    return Boolean(state && (state.stage === 'banner' || state.stage === 'gathering'));
  }

  function isVictoryReportReady() {
    return !state || !state.isVictory || state.stage === 'ready';
  }

  function getStage() {
    return state?.stage ?? null;
  }

  function computeWantGather(gameState, quarterlySlideOpen) {
    if (state) {
      if (state.stage === 'banner') return false;
      if (state.stage === 'gathering') return true;
      if (state.stage === 'ready') {
        if (state.isVictory) return true;
        return gameState.phase === 'quarterly_review' && Boolean(quarterlySlideOpen);
      }
    }
    if (gameState.phase === 'victory') return true;
    return gameState.phase === 'quarterly_review' && Boolean(quarterlySlideOpen);
  }

  function advance(dt, { reduceMotion = false, isGathered = false, onReady = null }) {
    if (!state || state.stage === 'ready') return false;
    if (state.stage === 'banner') {
      state.elapsed += dt;
      const dur = reduceMotion ? 0.45 : 1.35;
      if (state.elapsed >= dur) {
        state.stage = 'gathering';
        state.elapsed = 0;
        return true;
      }
      return false;
    }
    if (state.stage === 'gathering' && isGathered) {
      state.stage = 'ready';
      onReady?.(state);
      return true;
    }
    return false;
  }

  function skip({ onReady = null } = {}) {
    if (!state || state.stage === 'ready') return false;
    if (state.stage === 'banner') {
      state.stage = 'gathering';
      state.elapsed = 0;
      return true;
    }
    if (state.stage === 'gathering') {
      state.stage = 'ready';
      onReady?.(state);
      return true;
    }
    return false;
  }

  function renderBanner() {
    if (!bannerEl) return;
    if (!state || state.stage !== 'banner') {
      bannerEl.classList.add('hidden');
      lastBannerKey = '';
      return;
    }
    const key = `${state.quarter}|${state.isVictory ? 1 : 0}|${state.missed ? 1 : 0}`;
    if (key === lastBannerKey) {
      bannerEl.classList.remove('hidden');
      return;
    }
    lastBannerKey = key;
    bannerEl.textContent = '';

    let modCls = 'is-celebrate';
    let badgeText = 'Board Review';
    let titleText = `🎉 End of Quarter ${state.quarter}`;
    let subText = 'Target met! Team heading to the Conference Room…';
    if (state.isVictory) {
      modCls = 'is-victory';
      badgeText = 'FY26 Complete';
      titleText = '🎉 End of Quarter 4 · FY26 Complete!';
      subText = 'Team gathering in the Conference Room for Year-End Valuation…';
    } else if (state.missed) {
      modCls = 'is-missed';
      badgeText = 'Board Review';
      titleText = `End of Quarter ${state.quarter}`;
      subText = 'Team heading to the Conference Room for Board Review…';
    }

    bannerEl.className = `quarter-banner ${modCls}`;
    const badge = document.createElement('span');
    badge.className = 'quarter-banner-badge';
    badge.textContent = badgeText;
    const title = document.createElement('div');
    title.className = 'quarter-banner-title';
    title.textContent = titleText;
    const sub = document.createElement('div');
    sub.className = 'quarter-banner-sub';
    sub.textContent = subText;
    const skipEl = document.createElement('div');
    skipEl.className = 'quarter-banner-skip';
    skipEl.textContent = 'Click to skip';
    bannerEl.append(badge, title, sub, skipEl);
  }

  if (bannerEl) {
    bannerEl.addEventListener('click', (e) => {
      e.stopPropagation();
      onSkip?.();
    });
    bannerEl.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        e.stopPropagation();
        onSkip?.();
      }
    });
  }

  return {
    start,
    clear,
    isBlocking,
    isVictoryReportReady,
    getStage,
    computeWantGather,
    advance,
    skip,
    renderBanner
  };
}
