/**
 * Shared Modal Building Blocks & Formatters (modals/modalShared.js)
 */

import { makeEl, formatMoney } from '../shared.js';

export function makeModalHeader(eyebrowText, eyebrowCls, titleText, closeable = true, onClose = null) {
  const hdr = document.createElement('div');
  hdr.className = 'modal-header';
  const left = document.createElement('div');
  const eb = makeEl('span', `eyebrow ${eyebrowCls}`, eyebrowText);
  const h2 = makeEl('h2', 'overlay-title', titleText);
  left.append(eb, h2);
  hdr.appendChild(left);
  if (closeable) {
    const close = document.createElement('button');
    close.type = 'button';
    close.className = 'modal-close-btn';
    close.setAttribute('aria-label', 'Close dialog');
    close.setAttribute('data-testid', 'btn-modal-close');
    close.textContent = '✕';
    close.addEventListener('click', () => onClose?.());
    hdr.appendChild(close);
  }
  return hdr;
}

export function makeStatBox(label, val, sub, tone) {
  const box = document.createElement('div');
  box.className = 'report-stat-box';
  const subCls = tone === 'is-warn' ? 'report-stat-sub is-warn' : tone === 'is-neutral' ? 'report-stat-sub is-neutral' : 'report-stat-sub';
  box.append(
    makeEl('div', 'report-stat-label', label),
    makeEl('div', 'status-stat-val', val),
    makeEl('div', subCls, sub)
  );
  return box;
}

export function formatCostRange(range) {
  if (!Array.isArray(range) || range.length < 2) return 'Est. Cost: $0';
  const lo = Math.max(0, Number(range[0] || 0));
  const hi = Math.max(lo, Number(range[1] || 0));
  if (lo === 0 && hi === 0) return 'Est. Cost: $0';
  if (lo === hi) return `Est. Cost: ${formatMoney(lo)}`;
  return `Est. Cost: ${formatMoney(lo)}–${formatMoney(hi)}`;
}

export function collectTraitKeys(opt) {
  const keys = new Set(Object.keys(opt.immediateKpiRanges || {}));
  for (const imp of (opt.roomImpacts || [])) {
    for (const k of Object.keys(imp.drainPerMonth || {})) keys.add(k);
  }
  return [...keys];
}

export function formatDamageProfile(profile) {
  if (profile === 'short_term') return 'Short-term shock';
  if (profile === 'long_term') return 'Long-term drag';
  if (profile === 'both') return 'Short + Long-term';
  return 'Active impact';
}

export function formatDefeatReason(r) {
  if (r === 'insolvency') return 'Insolvency (Overdraft Limit)';
  if (r === 'trust_collapse') return 'Customers Dropped to 0%';
  return 'Run Ended';
}
