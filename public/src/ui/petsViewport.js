/**
 * Live AI Pets SVG Viewport (Product / Dev room)
 * Pure state-driven inline SVG with zero inline style= attributes (strict CSP).
 * Thrives and multiplies during calm growth; IMMEDIATELY freezes to a static
 * worried/padlocked frame whenever any hazard is active.
 */

const SVG_NS = 'http://www.w3.org/2000/svg';

function el(tag, attrs = {}, parent = null) {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v !== null && v !== undefined) {
      node.setAttribute(k, String(v));
    }
  }
  if (parent) parent.appendChild(node);
  return node;
}

/**
 * Create the reusable pets viewport DOM element.
 * Returns { root, update(snapshot) } so ticks only mutate targeted nodes.
 */
export function createPetsViewport() {
  const root = document.createElement('div');
  root.className = 'pets-viewport';
  root.setAttribute('role', 'img');
  root.setAttribute('aria-label', 'AI Pets companion status viewport');

  const svg = el('svg', {
    class: 'pets-svg',
    viewBox: '0 0 192 108',
    'aria-hidden': 'true'
  }, root);

  // Backdrop sky & hills
  const sky = el('rect', { x: 0, y: 0, width: 192, height: 108, fill: '#EFF6FF' }, svg);
  const sun = el('circle', { cx: 164, cy: 20, r: 10, fill: '#FDE68A' }, svg);
  // Subtle Park City alpine peak silhouette
  const mountain = el('polygon', { points: '0,76 34,42 62,64 96,34 134,62 162,40 192,70 192,108 0,108', fill: '#DBEAFE' }, svg);
  const ground = el('rect', { x: 0, y: 74, width: 192, height: 34, fill: '#DCFCE7' }, svg);

  // Sparkles (hidden when frozen)
  const sparkles = el('g', { class: 'pet-sparkle' }, svg);
  el('path', { d: 'M24,22 L26,27 L31,29 L26,31 L24,36 L22,31 L17,29 L22,27 Z', fill: '#F59E0B' }, sparkles);
  el('path', { d: 'M122,16 L123.5,19.5 L127,21 L123.5,22.5 L122,26 L120.5,22.5 L117,21 L120.5,19.5 Z', fill: '#1D4ED8' }, sparkles);
  el('path', { d: 'M78,18 L79.2,21 L82.2,22.2 L79.2,23.4 L78,26.4 L76.8,23.4 L73.8,22.2 L76.8,21 Z', fill: '#047857' }, sparkles);

  // Pet 1: Pixel Pup (always present)
  const pup = el('g', { class: 'pet-bob-a', transform: 'translate(32, 48)' }, svg);
  el('ellipse', { cx: 18, cy: 28, rx: 14, ry: 4, fill: 'rgba(15,23,42,0.12)' }, pup);
  el('circle', { cx: 7, cy: 9, r: 6, fill: '#B45309' }, pup);
  el('circle', { cx: 29, cy: 9, r: 6, fill: '#B45309' }, pup);
  el('rect', { x: 6, y: 8, width: 24, height: 20, rx: 10, fill: '#F59E0B', stroke: '#92400E', 'stroke-width': 1.5 }, pup);
  el('circle', { cx: 14, cy: 16, r: 2, fill: '#0F172A' }, pup);
  el('circle', { cx: 22, cy: 16, r: 2, fill: '#0F172A' }, pup);
  el('circle', { cx: 18, cy: 20, r: 1.7, fill: '#78350F' }, pup);
  const pupMouth = el('path', { d: 'M14,23 Q18,26 22,23', fill: 'none', stroke: '#78350F', 'stroke-width': 1.4, 'stroke-linecap': 'round' }, pup);

  // Pet 2: Astro Cat (unlocks quickly)
  const cat = el('g', { class: 'pet-bob-b', transform: 'translate(78, 46)' }, svg);
  el('ellipse', { cx: 17, cy: 30, rx: 13, ry: 4, fill: 'rgba(15,23,42,0.12)' }, cat);
  el('line', { x1: 17, y1: 1, x2: 17, y2: 7, stroke: '#1D4ED8', 'stroke-width': 1.6 }, cat);
  el('circle', { cx: 17, cy: 1, r: 2.5, fill: '#60A5FA' }, cat);
  el('polygon', { points: '7,12 10,2 15,10', fill: '#1D4ED8' }, cat);
  el('polygon', { points: '27,12 24,2 19,10', fill: '#1D4ED8' }, cat);
  el('rect', { x: 6, y: 9, width: 22, height: 21, rx: 9, fill: '#93C5FD', stroke: '#1E3A8A', 'stroke-width': 1.5 }, cat);
  el('circle', { cx: 13, cy: 18, r: 2, fill: '#0F172A' }, cat);
  el('circle', { cx: 21, cy: 18, r: 2, fill: '#0F172A' }, cat);
  const catMouth = el('path', { d: 'M13,24 Q17,27 21,24', fill: 'none', stroke: '#1E3A8A', 'stroke-width': 1.4, 'stroke-linecap': 'round' }, cat);

  // Pet 3: Robo Hamster (growth tier 2)
  const robo = el('g', { class: 'pet-bob-a', transform: 'translate(122, 50)' }, svg);
  el('ellipse', { cx: 15, cy: 26, rx: 12, ry: 3.5, fill: 'rgba(15,23,42,0.12)' }, robo);
  el('rect', { x: 4, y: 6, width: 22, height: 20, rx: 8, fill: '#6EE7B7', stroke: '#047857', 'stroke-width': 1.5 }, robo);
  el('rect', { x: 7, y: 10, width: 16, height: 9, rx: 4, fill: '#064E3B' }, robo);
  el('circle', { cx: 12, cy: 14.5, r: 1.8, fill: '#34D399' }, robo);
  el('circle', { cx: 18, cy: 14.5, r: 1.8, fill: '#34D399' }, robo);
  const roboMouth = el('path', { d: 'M12,22 Q15,24.5 18,22', fill: 'none', stroke: '#047857', 'stroke-width': 1.4, 'stroke-linecap': 'round' }, robo);

  // Pet 4: Alpine Bunny (late-year / viral tier)
  const bunny = el('g', { class: 'pet-bob-b', transform: 'translate(154, 48)' }, svg);
  el('ellipse', { cx: 14, cy: 28, rx: 10, ry: 3.5, fill: 'rgba(15,23,42,0.12)' }, bunny);
  el('rect', { x: 6, y: 0, width: 5, height: 14, rx: 2.5, fill: '#FFFFFF', stroke: '#475569', 'stroke-width': 1.3 }, bunny);
  el('rect', { x: 17, y: 0, width: 5, height: 14, rx: 2.5, fill: '#FFFFFF', stroke: '#475569', 'stroke-width': 1.3 }, bunny);
  el('circle', { cx: 14, cy: 18, r: 10, fill: '#FFFFFF', stroke: '#475569', 'stroke-width': 1.4 }, bunny);
  el('circle', { cx: 11, cy: 17, r: 1.7, fill: '#0F172A' }, bunny);
  el('circle', { cx: 17, cy: 17, r: 1.7, fill: '#0F172A' }, bunny);
  const bunnyMouth = el('path', { d: 'M11,22 Q14,24 17,22', fill: 'none', stroke: '#475569', 'stroke-width': 1.3, 'stroke-linecap': 'round' }, bunny);

  // Padlock alert badge (shown ONLY when frozen on active hazard)
  const lockGroup = el('g', { transform: 'translate(148, 8)', visibility: 'hidden' }, svg);
  el('rect', { x: 0, y: 0, width: 34, height: 22, rx: 6, fill: '#B91C1C' }, lockGroup);
  el('path', { d: 'M12,11 V8 A5,5 0 0,1 22,8 V11', fill: 'none', stroke: '#FFFFFF', 'stroke-width': 2 }, lockGroup);
  el('rect', { x: 10, y: 11, width: 14, height: 8, rx: 2, fill: '#FFFFFF' }, lockGroup);
  el('circle', { cx: 17, cy: 15, r: 1.3, fill: '#B91C1C' }, lockGroup);

  // Bottom status bar pill inside SVG
  const pillBg = el('rect', { x: 8, y: 84, width: 176, height: 18, rx: 9, fill: '#FFFFFF', stroke: '#CBD5E1', 'stroke-width': 1 }, svg);
  const pillText = el('text', {
    x: 96,
    y: 96.5,
    'text-anchor': 'middle',
    'font-size': '10',
    'font-weight': '800',
    fill: '#0F172A'
  }, svg);
  pillText.textContent = 'AI Pets · Ready to Launch';

  let lastKey = '';

  function update({ frozen = false, dark = false, reducedMotion = false, month = 1, revMultiplier = 1, surgeLabel = '', activePetCount = null, started = false }) {
    const petCount = activePetCount !== null
      ? Math.max(1, Math.min(4, activePetCount))
      : (month >= 8 || revMultiplier >= 1.5 ? 4 : month >= 4 || revMultiplier >= 1.25 ? 3 : month >= 2 || revMultiplier >= 1.08 ? 2 : 1);

    const key = `${frozen}|${dark}|${reducedMotion}|${petCount}|${revMultiplier.toFixed(2)}|${surgeLabel}|${started}`;
    if (key === lastKey) return;
    lastKey = key;

    root.classList.toggle('is-frozen', frozen);
    root.classList.toggle('is-reduced', reducedMotion);

    if (frozen) {
      sky.setAttribute('fill', dark ? '#450A0A' : '#FEF2F2');
      sun.setAttribute('fill', dark ? '#991B1B' : '#FCA5A5');
      mountain.setAttribute('fill', dark ? '#7F1D1D' : '#FEE2E2');
      ground.setAttribute('fill', dark ? '#3F1D1D' : '#FECACA');
      sparkles.setAttribute('visibility', 'hidden');
      lockGroup.setAttribute('visibility', 'visible');

      pupMouth.setAttribute('d', 'M14,25 Q18,22 22,25');
      catMouth.setAttribute('d', 'M13,26 Q17,23 21,26');
      roboMouth.setAttribute('d', 'M12,24 Q15,21.5 18,24');
      bunnyMouth.setAttribute('d', 'M11,24 Q14,21 17,24');

      pillBg.setAttribute('fill', dark ? '#111827' : '#FFFFFF');
      pillBg.setAttribute('stroke', '#B91C1C');
      pillText.setAttribute('fill', dark ? '#F87171' : '#B91C1C');
      pillText.textContent = 'Safe Mode · Incident Active';
      root.setAttribute('aria-label', 'AI Pets paused in safe mode due to active incident');
    } else {
      sky.setAttribute('fill', dark ? '#172554' : '#EFF6FF');
      sun.setAttribute('fill', dark ? '#FBBF24' : '#FDE68A');
      mountain.setAttribute('fill', dark ? '#1E3A8A' : '#DBEAFE');
      ground.setAttribute('fill', dark ? '#064E3B' : '#DCFCE7');
      sparkles.setAttribute('visibility', started ? 'visible' : 'hidden');
      lockGroup.setAttribute('visibility', 'hidden');

      pupMouth.setAttribute('d', 'M14,23 Q18,26 22,23');
      catMouth.setAttribute('d', 'M13,24 Q17,27 21,24');
      roboMouth.setAttribute('d', 'M12,22 Q15,24.5 18,22');
      bunnyMouth.setAttribute('d', 'M11,22 Q14,24 17,22');

      pillBg.setAttribute('fill', dark ? '#111827' : '#FFFFFF');
      pillBg.setAttribute('stroke', dark ? '#334155' : '#CBD5E1');
      pillText.setAttribute('fill', dark ? '#F8FAFC' : '#0F172A');
      if (!started) {
        pillText.textContent = 'AI Pets · Ready to Launch';
      } else if (surgeLabel) {
        pillText.textContent = `${surgeLabel} · ${revMultiplier.toFixed(2)}× Rev`;
      } else {
        pillText.textContent = `${petCount} AI ${petCount === 1 ? 'Pet' : 'Pets'} · ${revMultiplier.toFixed(2)}× Rev`;
      }
      root.setAttribute('aria-label', `${petCount} AI ${petCount === 1 ? 'Pet' : 'Pets'} active, revenue multiplier ${revMultiplier.toFixed(2)}x`);
    }

    pup.setAttribute('visibility', 'visible');
    cat.setAttribute('visibility', petCount >= 2 ? 'visible' : 'hidden');
    robo.setAttribute('visibility', petCount >= 3 ? 'visible' : 'hidden');
    bunny.setAttribute('visibility', petCount >= 4 ? 'visible' : 'hidden');
  }

  return { root, update };
}
