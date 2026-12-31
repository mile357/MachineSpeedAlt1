/**
 * Cash-Flow Twin Paired Bars — Pure Layout Helper & CSP-Safe SVG Renderer
 * Zero DOM/window globals in computeCashFlowLayout; zero innerHTML or inline styles anywhere.
 */

import { svgEl } from './shared.js';

function sanitizeNonNeg(val) {
  const n = Number(val);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

/**
 * Pure zero-DOM layout calculator for paired Revenue vs. Outflows horizontal bars.
 */
export function computeCashFlowLayout({
  revenue = 0,
  slices = [],
  previewAdd = 0,
  previewCategory = null,
  totalWidth = 260,
  minSlicePx = 3,
} = {}) {
  const rev = sanitizeNonNeg(revenue);
  const prevAdd = sanitizeNonNeg(previewAdd);
  const width = sanitizeNonNeg(totalWidth) || 260;
  const minPx = sanitizeNonNeg(minSlicePx);

  const activeSlices = (Array.isArray(slices) ? slices : [])
    .map((s) => ({
      key: String(s?.key || 'tech'),
      amount: sanitizeNonNeg(s?.amount),
    }))
    .filter((s) => s.amount > 0);

  const totalCosts = activeSlices.reduce((sum, s) => sum + s.amount, 0);
  const projectedCosts = totalCosts + prevAdd;
  const scale = Math.max(1, rev, projectedCosts);
  const revW = (rev / scale) * width;
  const costTotalW = (totalCosts / scale) * width;

  let widths = activeSlices.map((s) => (s.amount / scale) * width);

  if (activeSlices.length > 0 && costTotalW > 0) {
    if (costTotalW >= activeSlices.length * minPx) {
      widths = widths.map((w) => Math.max(minPx, w));
      const excess = widths.reduce((sum, w) => sum + w, 0) - costTotalW;
      if (excess > 0.01) {
        const totalSlack = widths.reduce((sum, w) => sum + Math.max(0, w - minPx), 0);
        if (totalSlack > 0) {
          const ratio = Math.min(1, excess / totalSlack);
          widths = widths.map((w) => {
            const slack = Math.max(0, w - minPx);
            return w - slack * ratio;
          });
        }
      }
    } else if (activeSlices.length === 1) {
      widths = [Math.min(costTotalW, minPx)];
    } else {
      const rawSum = widths.reduce((sum, w) => sum + w, 0);
      if (rawSum > 0) {
        const factor = costTotalW / rawSum;
        widths = widths.map((w) => w * factor);
      }
    }
  }

  let cursorX = 0;
  const segments = activeSlices.map((s, idx) => {
    const w = widths[idx];
    const seg = { key: s.key, amount: s.amount, x: cursorX, w };
    cursorX += w;
    return seg;
  });
  const costEndX = cursorX;

  let ghost = null;
  if (prevAdd > 0) {
    const rawGhostW = (prevAdd / scale) * width;
    const availW = Math.max(0, width - costEndX);
    const ghostW = Math.min(availW, Math.max(minPx, rawGhostW));
    ghost = {
      x: costEndX,
      w: ghostW,
      category: previewCategory || 'tech',
      pushesOverRev: projectedCosts > rev,
    };
  }

  const net = rev - totalCosts;
  const isDeficit = totalCosts > rev;
  const surplusGap = !isDeficit && revW - costEndX > 0.5
    ? { x: costEndX, w: revW - costEndX }
    : null;
  const deficitOverhang = isDeficit && costEndX - revW > 0.5
    ? { x: revW, w: costEndX - revW }
    : null;

  return {
    rev,
    totalCosts,
    projectedCosts,
    net,
    scale,
    totalWidth: width,
    revW,
    costEndX,
    isDeficit,
    segments,
    ghost,
    surplusGap,
    deficitOverhang,
  };
}

/**
 * CSP-safe SVG renderer for twin paired Revenue (top) vs. Costs (bottom) bars.
 */
export function renderTwinCashFlowSvg({
  idPrefix = 'cf',
  svgClass = 'cf-bars-svg',
  width = 260,
  height = 20,
  barH = 7,
  gapY = 3,
  padY = 1.5,
  revenue = 0,
  slices = [],
  previewAdd = 0,
  previewCategory = null,
  ariaLabel = 'Cash flow comparison',
} = {}) {
  const layout = computeCashFlowLayout({
    revenue,
    slices,
    previewAdd,
    previewCategory,
    totalWidth: width,
  });

  const revY = padY;
  const costY = padY + barH + gapY;
  const rx = Math.min(3.5, barH / 2);

  const svg = svgEl('svg', {
    class: svgClass,
    viewBox: `0 0 ${width} ${height}`,
    preserveAspectRatio: 'none',
    role: 'img',
    'aria-label': ariaLabel,
  });

  const defs = svgEl('defs', {}, svg);

  const burnPattern = svgEl(
    'pattern',
    {
      id: `${idPrefix}-burn-hatch`,
      width: '6',
      height: '6',
      patternUnits: 'userSpaceOnUse',
      patternTransform: 'rotate(45)',
    },
    defs
  );
  svgEl('line', { class: 'cf-hatch-line', x1: '0', y1: '0', x2: '0', y2: '6' }, burnPattern);

  const ghostPattern = svgEl(
    'pattern',
    {
      id: `${idPrefix}-ghost-hatch`,
      width: '5',
      height: '5',
      patternUnits: 'userSpaceOnUse',
      patternTransform: 'rotate(-45)',
    },
    defs
  );
  svgEl('line', { class: 'cf-ghost-hatch-line', x1: '0', y1: '0', x2: '0', y2: '5' }, ghostPattern);

  const costClip = svgEl('clipPath', { id: `${idPrefix}-cost-clip` }, defs);
  svgEl('rect', { x: '0', y: String(costY), width: String(width), height: String(barH), rx: String(rx) }, costClip);

  // Top track: Revenue
  svgEl('rect', { class: 'cf-track', x: '0', y: String(revY), width: String(width), height: String(barH), rx: String(rx) }, svg);
  if (layout.revW > 0) {
    svgEl(
      'rect',
      {
        class: 'cf-bar-rev',
        x: '0',
        y: String(revY),
        width: layout.revW.toFixed(2),
        height: String(barH),
        rx: String(rx),
      },
      svg
    );
  }

  // Bottom track: Costs + Ghost + Margin/Deficit
  svgEl('rect', { class: 'cf-track', x: '0', y: String(costY), width: String(width), height: String(barH), rx: String(rx) }, svg);
  const costGroup = svgEl('g', { 'clip-path': `url(#${idPrefix}-cost-clip)` }, svg);

  layout.segments.forEach((seg, idx) => {
    svgEl(
      'rect',
      {
        class: `cf-seg is-${seg.key}`,
        'data-cf-seg': seg.key,
        x: seg.x.toFixed(2),
        y: String(costY),
        width: seg.w.toFixed(2),
        height: String(barH),
      },
      costGroup
    );
    if (idx > 0) {
      svgEl(
        'line',
        {
          class: 'cf-seg-gap',
          x1: seg.x.toFixed(2),
          x2: seg.x.toFixed(2),
          y1: String(costY),
          y2: String(costY + barH),
        },
        costGroup
      );
    }
  });

  if (layout.ghost) {
    svgEl(
      'rect',
      {
        class: `cf-ghost-slice is-${layout.ghost.category}${layout.ghost.pushesOverRev ? ' is-over-rev' : ''}`,
        'data-testid': 'cf-ghost-slice',
        x: layout.ghost.x.toFixed(2),
        y: String(costY),
        width: layout.ghost.w.toFixed(2),
        height: String(barH),
      },
      costGroup
    );
    svgEl(
      'rect',
      {
        class: 'cf-ghost-hatch',
        fill: `url(#${idPrefix}-ghost-hatch)`,
        x: layout.ghost.x.toFixed(2),
        y: String(costY),
        width: layout.ghost.w.toFixed(2),
        height: String(barH),
      },
      costGroup
    );
  }

  if (layout.surplusGap) {
    const gapStart = layout.ghost
      ? Math.min(layout.revW, layout.ghost.x + layout.ghost.w)
      : layout.surplusGap.x;
    const gapW = Math.max(0, layout.revW - gapStart);
    if (gapW > 1) {
      svgEl(
        'rect',
        {
          class: 'cf-margin-gap',
          x: gapStart.toFixed(2),
          y: (costY + 0.5).toFixed(2),
          width: gapW.toFixed(2),
          height: (barH - 1).toFixed(2),
          rx: '2',
        },
        costGroup
      );
    }
  }

  if (layout.deficitOverhang) {
    svgEl(
      'rect',
      {
        class: 'cf-burn-overhang',
        fill: `url(#${idPrefix}-burn-hatch)`,
        'data-testid': 'cf-burn-overhang',
        x: layout.deficitOverhang.x.toFixed(2),
        y: String(costY),
        width: layout.deficitOverhang.w.toFixed(2),
        height: String(barH),
      },
      costGroup
    );
  }

  // Deficit crisp top cap outside clip
  if (layout.deficitOverhang) {
    svgEl(
      'line',
      {
        class: 'cf-burn-cap',
        x1: layout.deficitOverhang.x.toFixed(2),
        x2: (layout.deficitOverhang.x + layout.deficitOverhang.w).toFixed(2),
        y1: (costY - 1.2).toFixed(2),
        y2: (costY - 1.2).toFixed(2),
      },
      svg
    );
  }

  // Vertical Revenue reference marker
  if (layout.revW > 0.5 && layout.revW < width - 0.5) {
    svgEl(
      'line',
      {
        class: `cf-rev-marker${layout.isDeficit ? ' is-deficit' : ''}`,
        x1: layout.revW.toFixed(2),
        x2: layout.revW.toFixed(2),
        y1: '0',
        y2: String(height),
      },
      svg
    );
  }

  return svg;
}

let inlineBarSeq = 0;

/**
 * Compact single-track segmented SVG bar (e.g. Growth Investments breakdown in Quarterly Review).
 */
export function renderInlineSegmentedBarSvg({
  idPrefix = null,
  slices = [],
  totalWidth = 260,
  height = 8,
  ariaLabel = 'Allocation breakdown',
} = {}) {
  const width = sanitizeNonNeg(totalWidth) || 260;
  const h = sanitizeNonNeg(height) || 8;
  const rx = Math.min(3.5, h / 2);

  const layout = computeCashFlowLayout({
    revenue: 0,
    slices,
    previewAdd: 0,
    totalWidth: width,
  });

  inlineBarSeq += 1;
  const clipId = idPrefix ? `${idPrefix}-seg-clip` : `seg-bar-clip-${inlineBarSeq}`;
  const svg = svgEl('svg', {
    class: 'cf-inline-bar-svg',
    viewBox: `0 0 ${width} ${h}`,
    preserveAspectRatio: 'none',
    role: 'img',
    'aria-label': ariaLabel,
  });

  const defs = svgEl('defs', {}, svg);
  const clip = svgEl('clipPath', { id: clipId }, defs);
  svgEl('rect', { x: '0', y: '0', width: String(width), height: String(h), rx: String(rx) }, clip);

  svgEl('rect', { class: 'cf-track', x: '0', y: '0', width: String(width), height: String(h), rx: String(rx) }, svg);

  const group = svgEl('g', { 'clip-path': `url(#${clipId})` }, svg);
  layout.segments.forEach((seg, idx) => {
    svgEl(
      'rect',
      {
        class: `cf-seg is-${seg.key}`,
        'data-cf-seg': seg.key,
        x: seg.x.toFixed(2),
        y: '0',
        width: seg.w.toFixed(2),
        height: String(h),
      },
      group
    );
    if (idx > 0) {
      svgEl(
        'line',
        {
          class: 'cf-seg-gap',
          x1: seg.x.toFixed(2),
          x2: seg.x.toFixed(2),
          y1: '0',
          y2: String(h),
        },
        group
      );
    }
  });

  return svg;
}
