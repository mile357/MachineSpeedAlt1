/**
 * FY26 Profit Timeline Pure Helper Tests (splitProfitSegments & clusterTimelineFlags)
 */

import { assert, describe, test } from './assert.mjs';
import {
  splitProfitSegments,
  clusterTimelineFlags
} from '../public/src/ui/topStrip.js';

describe('splitProfitSegments', () => {
  test('returns empty array for empty, invalid, or single-point input', () => {
    assert.deepEqual(splitProfitSegments([]), []);
    assert.deepEqual(splitProfitSegments(null), []);
    assert.deepEqual(splitProfitSegments([{ x: 1, val: 5000 }]), []);
  });

  test('keeps all-positive series in a single positive segment', () => {
    const segs = splitProfitSegments([
      { x: 0, val: 10000 },
      { x: 1, val: 15000 },
      { x: 2, val: 22000 }
    ]);
    assert.equal(segs.length, 1);
    assert.equal(segs[0].sign, 'positive');
    assert.equal(segs[0].points.length, 3);
    assert.deepEqual(segs[0].points[0], { x: 0, val: 10000 });
    assert.deepEqual(segs[0].points[2], { x: 2, val: 22000 });
  });

  test('keeps all-negative series in a single negative segment', () => {
    const segs = splitProfitSegments([
      { x: 0, val: -5000 },
      { x: 1, val: -12000 },
      { x: 2, val: -3000 }
    ]);
    assert.equal(segs.length, 1);
    assert.equal(segs[0].sign, 'negative');
    assert.equal(segs[0].points.length, 3);
  });

  test('splits positive-to-negative crossing at exact linear zero intercept', () => {
    const segs = splitProfitSegments([
      { x: 2, val: 30000 },
      { x: 3, val: -10000 }
    ]);
    assert.equal(segs.length, 2);
    assert.equal(segs[0].sign, 'positive');
    assert.equal(segs[1].sign, 'negative');
    assert.closeTo(segs[0].points[1].x, 2.75, 1e-9);
    assert.equal(segs[0].points[1].val, 0);
    assert.closeTo(segs[1].points[0].x, 2.75, 1e-9);
    assert.equal(segs[1].points[0].val, 0);
    assert.deepEqual(segs[1].points[1], { x: 3, val: -10000 });
  });

  test('splits negative-to-positive turnaround seamlessly on zero', () => {
    const segs = splitProfitSegments([
      { x: 4, val: -10000 },
      { x: 6, val: 30000 }
    ]);
    assert.equal(segs.length, 2);
    assert.equal(segs[0].sign, 'negative');
    assert.equal(segs[1].sign, 'positive');
    assert.closeTo(segs[0].points[1].x, 4.5, 1e-9);
    assert.equal(segs[0].points[1].val, 0);
    assert.closeTo(segs[1].points[0].x, 4.5, 1e-9);
    assert.equal(segs[1].points[0].val, 0);
  });

  test('handles multi-crossing wave cleanly with every segment >= 2 points', () => {
    const segs = splitProfitSegments([
      { x: 0, val: 100 },
      { x: 1, val: -100 },
      { x: 2, val: 100 },
      { x: 3, val: -100 }
    ]);
    assert.equal(segs.length, 4);
    assert.deepEqual(segs.map((s) => s.sign), ['positive', 'negative', 'positive', 'negative']);
    assert.deepEqual(segs.map((s) => s.points.length), [2, 3, 3, 2]);
    for (const seg of segs) {
      assert.ok(seg.points.length >= 2, 'Each segment must have at least 2 points');
    }
    assert.closeTo(segs[0].points[1].x, 0.5, 1e-9);
    assert.closeTo(segs[1].points[2].x, 1.5, 1e-9);
    assert.closeTo(segs[2].points[2].x, 2.5, 1e-9);
  });

  test('handles touching zero cleanly without dangling 1-point segments', () => {
    // Starts at 0 and goes negative -> single negative segment
    const startZeroNeg = splitProfitSegments([
      { x: 0, val: 0 },
      { x: 1, val: -5000 }
    ]);
    assert.equal(startZeroNeg.length, 1);
    assert.equal(startZeroNeg[0].sign, 'negative');
    assert.equal(startZeroNeg[0].points.length, 2);

    // Touches 0 between positive and negative
    const touchZeroCross = splitProfitSegments([
      { x: 0, val: 10000 },
      { x: 1, val: 0 },
      { x: 2, val: -10000 }
    ]);
    assert.equal(touchZeroCross.length, 2);
    assert.equal(touchZeroCross[0].sign, 'positive');
    assert.equal(touchZeroCross[1].sign, 'negative');
    assert.deepEqual(touchZeroCross[0].points[1], { x: 1, val: 0 });
    assert.deepEqual(touchZeroCross[1].points[0], { x: 1, val: 0 });

    // Touches 0 from below and stays negative
    const touchZeroNeg = splitProfitSegments([
      { x: 0, val: -5000 },
      { x: 1, val: 0 },
      { x: 2, val: -8000 }
    ]);
    assert.equal(touchZeroNeg.length, 1);
    assert.equal(touchZeroNeg[0].sign, 'negative');
    assert.equal(touchZeroNeg[0].points.length, 3);
  });
});

describe('clusterTimelineFlags', () => {
  const xMap = (mFloat) => 10 + (mFloat / 12) * 740;

  test('returns empty array for empty or non-array input', () => {
    assert.deepEqual(clusterTimelineFlags([], xMap), []);
    assert.deepEqual(clusterTimelineFlags(null, xMap), []);
  });

  test('keeps spaced events separate with single icon badges', () => {
    const events = [
      { id: 'e1', x: 1, month: 2, kind: 'upgrade', tone: 'emerald', icon: '🔧', label: 'Auto Tests' },
      { id: 'e2', x: 4, month: 5, kind: 'blue_option', tone: 'cobalt', icon: '✦', label: 'Shield' },
      { id: 'e3', x: 8, month: 9, kind: 'alert', tone: 'crimson', icon: '◆', label: 'Breach' }
    ];
    const clusters = clusterTimelineFlags(events, xMap, { minGapPx: 18, minX: 18, maxX: 742 });
    assert.equal(clusters.length, 3);
    assert.equal(clusters[0].count, 1);
    assert.equal(clusters[0].badgeText, '🔧');
    assert.equal(clusters[1].badgeText, '✦');
    assert.equal(clusters[2].badgeText, '◆');
  });

  test('collapses overlapping events within minGapPx into one cluster with count badge', () => {
    const events = [
      { id: 'u1', x: 5.0, month: 6, kind: 'upgrade', tone: 'emerald', icon: '🔧', label: 'Auto Tests' },
      { id: 'a1', x: 5.1, month: 6, kind: 'alert', tone: 'crimson', icon: '◆', label: 'Breach Drill' }
    ];
    // dx = 0.1 month -> ~6.17px (< 18px)
    const clusters = clusterTimelineFlags(events, xMap, { minGapPx: 18, minX: 18, maxX: 742 });
    assert.equal(clusters.length, 1);
    assert.equal(clusters[0].count, 2);
    assert.equal(clusters[0].tone, 'crimson');
    assert.equal(clusters[0].icon, '◆');
    assert.equal(clusters[0].badgeText, '◆2');
    assert.equal(clusters[0].events.length, 2);
  });

  test('applies severity priority crimson > amber > cobalt > emerald and icon tiebreak', () => {
    const base = { x: 2.0, month: 3, kind: 'event' };
    const c1 = clusterTimelineFlags([
      { ...base, id: '1', tone: 'emerald', icon: '🔧', label: 'E' },
      { ...base, id: '2', tone: 'cobalt', icon: '✦', label: 'C' }
    ], xMap);
    assert.equal(c1[0].tone, 'cobalt');
    assert.equal(c1[0].icon, '✦');

    const c2 = clusterTimelineFlags([
      { ...base, id: '1', tone: 'cobalt', icon: '◆', label: 'C' },
      { ...base, id: '2', tone: 'amber', icon: '🔧', label: 'A' }
    ], xMap);
    assert.equal(c2[0].tone, 'amber');
    assert.equal(c2[0].icon, '🔧');

    const c3 = clusterTimelineFlags([
      { ...base, id: '1', tone: 'amber', icon: '✦', label: 'A' },
      { ...base, id: '2', tone: 'crimson', icon: '◆', label: 'R' }
    ], xMap);
    assert.equal(c3[0].tone, 'crimson');
    assert.equal(c3[0].icon, '◆');

    // Same tone tiebreak: ◆ / ✦ before 🔧
    const c4 = clusterTimelineFlags([
      { ...base, id: '1', tone: 'invalid_tone', icon: '🔧', label: 'Tool' },
      { ...base, id: '2', tone: 'cobalt', icon: '✦', label: 'Star' }
    ], xMap);
    assert.equal(c4[0].tone, 'cobalt');
    assert.equal(c4[0].icon, '✦');
    assert.equal(c4[0].badgeText, '✦2');
  });

  test('sorts deterministically and assigns quarters 1..4 accurately', () => {
    const events = [
      { id: 'q4', x: 9.2, month: 10, kind: 'upgrade', tone: 'emerald', icon: '🔧', label: 'Q4' },
      { id: 'q1', x: 0.5, month: 1, kind: 'upgrade', tone: 'emerald', icon: '🔧', label: 'Q1' },
      { id: 'q3', x: 6.0, month: 7, kind: 'upgrade', tone: 'emerald', icon: '🔧', label: 'Q3' },
      { id: 'q2', x: 3.0, month: 4, kind: 'upgrade', tone: 'emerald', icon: '🔧', label: 'Q2' }
    ];
    const clusters = clusterTimelineFlags(events, xMap);
    assert.deepEqual(clusters.map((c) => c.events[0].id), ['q1', 'q2', 'q3', 'q4']);
    assert.deepEqual(clusters.map((c) => c.quarter), [1, 2, 3, 4]);
    assert.ok(clusters[0].key.startsWith('ev:q1'));
  });
});
