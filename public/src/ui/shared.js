/**
 * Shared UI Primitives, Formatting & Domain Labels (shared.js)
 * Breaks lateral imports across topStrip.js, floorplan.js, overlays.js, and main.js.
 */

import { ROOM_CAPACITY } from '../engine/sim.js';

export { ROOM_CAPACITY };

export const SVG_NS = 'http://www.w3.org/2000/svg';

export function svgEl(tag, attrs = {}, parent = null) {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v !== null && v !== undefined) node.setAttribute(k, String(v));
  }
  if (parent) parent.appendChild(node);
  return node;
}

export function makeEl(tag, cls = '', text = '') {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  node.textContent = text;
  return node;
}

export function setText(node, val) {
  if (!node) return;
  const next = String(val ?? '');
  if (node.textContent !== next) node.textContent = next;
}

export function formatMoney(n, { signed = false, compact = true } = {}) {
  const abs = Math.abs(Math.round(n || 0));
  const sign = n < 0 ? '-' : (signed && n > 0 ? '+' : '');
  if (compact) {
    if (abs >= 1_000_000) return `${sign}$${(abs / 1_000_000).toFixed(abs >= 10_000_000 ? 1 : 2)}M`;
    if (abs >= 1000) {
      if (abs < 20000 && abs % 1000 !== 0) {
        const k = (abs / 1000).toFixed(1).replace(/\.0$/, '');
        return `${sign}$${k}k`;
      }
      return `${sign}$${Math.round(abs / 1000)}k`;
    }
  }
  return `${sign}$${abs.toLocaleString('en-US')}`;
}

export function formatTraitRate(rate) {
  const r = Number(rate || 0);
  if (Math.abs(r) < 0.05) return { text: '— 0.0/m', cls: 'is-flat' };
  if (r > 0) return { text: `▲+${r.toFixed(1)}/m`, cls: 'is-up' };
  return { text: `▼${r.toFixed(1)}/m`, cls: 'is-down' };
}

export const DEPTS = ['dev', 'sec', 'infra', 'cx'];

export const DEPT_NAMES = {
  dev: 'Product / Dev',
  sec: 'Security',
  infra: 'Servers & Cloud',
  cx: 'Help Desk'
};

export const DEPT_FULL = DEPT_NAMES;

export const DEPT_LABEL = {
  dev: 'Dev',
  sec: 'Security',
  infra: 'Servers',
  cx: 'Support'
};

export const DEPT_SHORT = {
  dev: 'Dev',
  sec: 'Sec',
  infra: 'Srv',
  cx: 'Help'
};

export const VITAL_DEFS = [
  { key: 'productQuality', room: 'dev', label: 'Product', shortLabel: 'Prod', title: 'Product / Dev' },
  { key: 'securityPosture', room: 'sec', label: 'Security', shortLabel: 'Sec', title: 'Security' },
  { key: 'systemUptime', room: 'infra', label: 'Uptime', shortLabel: 'Up', title: 'Servers & Cloud' },
  { key: 'customerTrust', room: 'cx', label: 'Customers', shortLabel: 'Cust', title: 'Help Desk' }
];

export const OPS_META = VITAL_DEFS.map((v) => ({
  id: v.room,
  title: v.title,
  kpiKey: v.key,
  kpiLabel: v.shortLabel
}));

export function shortKpiName(key) {
  const hit = VITAL_DEFS.find((v) => v.key === key);
  return hit ? hit.label : key;
}

export function getRoomOccupancy(state, deptId) {
  if (state?.roomOccupancy && typeof state.roomOccupancy[deptId] === 'number') {
    return state.roomOccupancy[deptId];
  }
  return (state?.staff || []).filter((u) => (!u.targetRoom && u.room === deptId) || u.targetRoom === deptId).length;
}

export function getUnitSkill(unit, deptId) {
  if (!unit) return 1.0;
  if (unit.kind === 'agent') {
    return Number(unit.skill ?? 1.0);
  }
  if (unit.skills && typeof unit.skills[deptId] === 'number') return unit.skills[deptId];
  return unit.role === deptId ? 0.75 : (unit.role === 'generalist' ? 0.62 : 0.42);
}

export function classifyVital(val) {
  if (val < 40) return 'is-crit';
  if (val < 65) return 'is-warn';
  return 'is-good';
}

export function classifyKpi(val) {
  if (val < 40) return { bg: '#FEF2F2', fg: '#B91C1C', glyph: '◆' };
  if (val < 65) return { bg: '#FFFBEB', fg: '#B45309', glyph: '▲' };
  return { bg: '#ECFDF5', fg: '#047857', glyph: '●' };
}
