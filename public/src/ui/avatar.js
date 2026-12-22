/**
 * Unified 3-Tone Shaded Pixel-Art Avatars (avatar.js)
 * Shared 1-to-1 across HR Hiring Desk, Office Floorplan sprites, Poaching cards, and Profile Cards.
 */

import { svgEl } from './shared.js';

export const ROLE_PALETTE = {
  dev:        { mid: '#0D9488', hi: '#2DD4BF', dk: '#0F766E' },
  sec:        { mid: '#047857', hi: '#34D399', dk: '#065F46' },
  infra:      { mid: '#EA580C', hi: '#FB923C', dk: '#9A3412' },
  cx:         { mid: '#7C3AED', hi: '#A78BFA', dk: '#5B21B6' },
  generalist: { mid: '#334155', hi: '#64748B', dk: '#1E293B' }
};

export const HAIR_PALETTES = [
  { mid: '#7C4A2D', hi: '#B07A50', dk: '#4A2C1B' },
  { mid: '#1E293B', hi: '#475569', dk: '#0F172A' },
  { mid: '#92400E', hi: '#D97706', dk: '#451A03' },
  { mid: '#3F3F46', hi: '#71717A', dk: '#18181B' },
  { mid: '#2A1C16', hi: '#5C3D2E', dk: '#140D0A' }
];

export const SKIN_TONES = ['#F2C9AC', '#E6B89C', '#C6865A', '#8D5524', '#F5D0B5'];

export function getHumanAppearance(unitOrCand) {
  const key = String(unitOrCand?.avatarId || unitOrCand?.portraitId || unitOrCand?.name || unitOrCand?.id || 'default');
  const hash = Array.from(key).reduce((acc, ch, i) => acc + ch.charCodeAt(0) * (i + 3), 0);
  const role = unitOrCand?.primaryRole || unitOrCand?.role || 'generalist';
  return {
    skin: SKIN_TONES[hash % SKIN_TONES.length],
    hair: HAIR_PALETTES[(hash * 3 + 1) % HAIR_PALETTES.length],
    shirt: ROLE_PALETTE[role] || ROLE_PALETTE.generalist
  };
}

export function drawPixelBot(parent, x, y, unit, isWalking = false) {
  const accent = unit.color || '#0EA5E9';
  const wrap = svgEl('g', { transform: `translate(${Math.round(x)},${Math.round(y)})` }, parent);
  const g = svgEl('g', { class: isWalking ? 'anim-walk' : 'anim-bot-hover', 'shape-rendering': 'crispEdges' }, wrap);

  svgEl('ellipse', { cx: 0, cy: 13, rx: 11, ry: 3, fill: 'rgba(15,23,42,0.28)' }, g);
  svgEl('rect', { x: -1, y: -26, width: 2, height: 6, fill: '#1E293B' }, g);
  svgEl('rect', { x: -3, y: -29, width: 6, height: 4, fill: '#FBBF24', stroke: '#1E293B', 'stroke-width': 1 }, g);
  svgEl('rect', { x: -2, y: -28, width: 2, height: 2, fill: '#FEF08A' }, g);
  svgEl('rect', { x: -14, y: 1, width: 3, height: 9, fill: '#475569', stroke: '#1E293B', 'stroke-width': 1 }, g);
  svgEl('rect', { x: 11, y: 1, width: 3, height: 9, fill: '#475569', stroke: '#1E293B', 'stroke-width': 1 }, g);
  svgEl('rect', { x: -12, y: -20, width: 24, height: 20, fill: '#F8FAFC', stroke: '#1E293B', 'stroke-width': 2 }, g);
  svgEl('rect', { x: -10, y: -18, width: 20, height: 3, fill: '#FFFFFF' }, g);
  svgEl('rect', { x: -10, y: -4, width: 20, height: 2, fill: '#BAE6FD' }, g);
  svgEl('rect', { x: 8, y: -16, width: 2, height: 14, fill: '#CBD5E1' }, g);
  svgEl('rect', { x: -9, y: -15, width: 18, height: 9, fill: '#0F172A' }, g);
  svgEl('rect', { x: -7, y: -13, width: 5, height: 5, fill: '#38BDF8', class: 'anim-led-a' }, g);
  svgEl('rect', { x: 2, y: -13, width: 5, height: 5, fill: '#38BDF8', class: 'anim-led-b' }, g);
  svgEl('rect', { x: -6, y: -12, width: 2, height: 2, fill: '#E0F2FE' }, g);
  svgEl('rect', { x: 3, y: -12, width: 2, height: 2, fill: '#E0F2FE' }, g);
  svgEl('rect', { x: -10, y: 0, width: 20, height: 9, fill: accent, stroke: '#1E293B', 'stroke-width': 2 }, g);
  svgEl('rect', { x: -8, y: 2, width: 16, height: 2, fill: 'rgba(255,255,255,0.35)' }, g);
  svgEl('rect', { x: -5, y: 4, width: 3, height: 3, fill: '#34D399' }, g);
  svgEl('rect', { x: 2, y: 4, width: 3, height: 3, fill: '#FBBF24' }, g);
}

export function drawPixelHuman(parent, x, y, unit, pose = 'standing_idle', stride = 0) {
  const { skin, hair, shirt } = getHumanAppearance(unit);
  const isSeated = pose === 'seated_desk' || pose === 'seated_headset';

  const wrap = svgEl('g', { transform: `translate(${Math.round(x)},${Math.round(y)})` }, parent);
  const animCls = isSeated ? 'anim-type' : (pose === 'walk' ? 'anim-walk' : (pose === 'standing_server' || pose === 'standing_radar' ? 'anim-work' : ''));
  const g = svgEl('g', { class: animCls, 'shape-rendering': 'crispEdges' }, wrap);

  if (isSeated) {
    svgEl('rect', { x: -10, y: -14, width: 4, height: 4, fill: skin }, g);
    svgEl('rect', { x: 6, y: -14, width: 4, height: 4, fill: skin }, g);
    svgEl('rect', { x: -13, y: -9, width: 26, height: 15, fill: shirt.mid, stroke: '#1E293B', 'stroke-width': 2 }, g);
    svgEl('rect', { x: -11, y: -7, width: 22, height: 3, fill: shirt.hi }, g);
    svgEl('rect', { x: -11, y: -4, width: 3, height: 8, fill: shirt.dk }, g);
    svgEl('rect', { x: 8, y: -4, width: 3, height: 8, fill: shirt.dk }, g);
    svgEl('rect', { x: -6, y: -9, width: 12, height: 6, fill: shirt.dk }, g);
    svgEl('rect', { x: -4, y: -7, width: 8, height: 3, fill: shirt.mid }, g);
    svgEl('rect', { x: -11, y: -26, width: 22, height: 18, fill: hair.mid, stroke: '#1E293B', 'stroke-width': 2 }, g);
    svgEl('rect', { x: -8, y: -24, width: 10, height: 4, fill: hair.hi }, g);
    svgEl('rect', { x: -9, y: -13, width: 18, height: 3, fill: hair.dk }, g);
    svgEl('rect', { x: -13, y: -17, width: 3, height: 4, fill: skin }, g);
    svgEl('rect', { x: 10, y: -17, width: 3, height: 4, fill: skin }, g);
  } else {
    svgEl('ellipse', { cx: 0, cy: 13, rx: 10, ry: 3, fill: 'rgba(15,23,42,0.26)' }, g);
    const lOff = pose === 'walk' ? (stride ? -2 : 2) : 0;
    const rOff = pose === 'walk' ? (stride ? 2 : -2) : 0;
    svgEl('rect', { x: -7, y: 5 + lOff, width: 5, height: 9, fill: '#1E293B' }, g);
    svgEl('rect', { x: 2, y: 5 + rOff, width: 5, height: 9, fill: '#1E293B' }, g);
    svgEl('rect', { x: -11, y: -8, width: 22, height: 14, fill: shirt.mid, stroke: '#1E293B', 'stroke-width': 2 }, g);
    svgEl('rect', { x: -9, y: -6, width: 18, height: 3, fill: shirt.hi }, g);
    svgEl('rect', { x: -9, y: -3, width: 3, height: 7, fill: shirt.dk }, g);
    svgEl('rect', { x: -14, y: -6, width: 4, height: 10, fill: skin, stroke: '#1E293B', 'stroke-width': 1.5 }, g);
    svgEl('rect', { x: 10, y: -6, width: 4, height: 10, fill: skin, stroke: '#1E293B', 'stroke-width': 1.5 }, g);
    if (pose === 'standing_server') {
      svgEl('rect', { x: 13, y: -15, width: 4, height: 12, fill: '#94A3B8', stroke: '#1E293B', 'stroke-width': 1.2, class: 'anim-wrench' }, g);
      svgEl('rect', { x: 12, y: -18, width: 6, height: 4, fill: '#CBD5E1', stroke: '#1E293B', 'stroke-width': 1 }, g);
    }
    svgEl('rect', { x: -10, y: -25, width: 20, height: 17, fill: skin, stroke: '#1E293B', 'stroke-width': 2 }, g);
    svgEl('rect', { x: -11, y: -28, width: 22, height: 8, fill: hair.mid, stroke: '#1E293B', 'stroke-width': 1.8 }, g);
    svgEl('rect', { x: -8, y: -26, width: 9, height: 3, fill: hair.hi }, g);
    svgEl('rect', { x: -5, y: -17, width: 3, height: 4, fill: '#1E293B' }, g);
    svgEl('rect', { x: 2, y: -17, width: 3, height: 4, fill: '#1E293B' }, g);
    svgEl('rect', { x: -4, y: -17, width: 1, height: 1, fill: '#FFFFFF' }, g);
    svgEl('rect', { x: 3, y: -17, width: 1, height: 1, fill: '#FFFFFF' }, g);
    svgEl('rect', { x: -3, y: -11, width: 6, height: 2, fill: '#9A3412' }, g);
  }

  if (pose === 'seated_headset') {
    svgEl('rect', { x: -13, y: -20, width: 3, height: 6, fill: '#0F172A' }, g);
    svgEl('rect', { x: 10, y: -20, width: 3, height: 6, fill: '#0F172A' }, g);
  }

  if ((unit.burnout || 0) > 50) {
    svgEl('rect', { x: 7, y: -30, width: 10, height: 10, fill: '#F59E0B', stroke: '#1E293B', 'stroke-width': 1.5 }, g);
    const ex = svgEl('text', { x: 12, y: -22, 'text-anchor': 'middle', 'font-size': '8', 'font-weight': '900', fill: '#1E293B' }, g);
    ex.textContent = '!';
  }
}

export function renderUnitAvatarSvg(unitOrCand) {
  const isAgent = unitOrCand?.kind === 'agent';
  const svg = svgEl('svg', {
    class: 'unit-avatar-svg',
    viewBox: '-20 -33 40 48',
    'shape-rendering': 'crispEdges',
    'aria-hidden': 'true'
  });
  if (isAgent) {
    drawPixelBot(svg, 0, 2, unitOrCand, false);
  } else {
    drawPixelHuman(svg, 0, 2, unitOrCand, 'standing_idle', 0);
  }
  return svg;
}

export const createUnitAvatarSvg = renderUnitAvatarSvg;
