/**
 * FY26 Profit Timeline Pure Helper Tests (splitProfitSegments & clusterTimelineFlags)
 */

import { assert, describe, test } from './assert.mjs';
import {
  splitProfitSegments,
  clusterTimelineFlags,
  buildTimelineHitColumns,
  createQuarterlyReport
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

describe('buildTimelineHitColumns', () => {
  const xMap = (mFloat) => 22 + (mFloat / 12) * 728;
  const sampleMilestones = [
    { month: 4, quarter: 2, milestoneIcon: '🐶', milestoneLabel: 'Viral Puppy Surge', surgeDepartments: ['infra', 'cx'], boardNote: 'Hold uptime!' },
    { month: 8, quarter: 3, milestoneIcon: '📋', milestoneLabel: 'Board Offsite Scrutiny', surgeDepartments: ['sec'], boardNote: 'SOC2-ish.' },
    { month: 11, quarter: 4, milestoneIcon: '🛍', milestoneLabel: 'Black Friday Drop', surgeDepartments: ['dev', 'cx'], boardNote: 'Checkout surge.' },
    { month: 12, quarter: 4, milestoneIcon: '🎄', milestoneLabel: 'Holiday Frenzy', surgeDepartments: ['dev', 'sec'], boardNote: 'Finish strong.' }
  ];

  test('renders standalone milestones as full-height 44x60 non-overlapping columns', () => {
    const cols = buildTimelineHitColumns(sampleMilestones, [], xMap, { vbW: 760, vbH: 60, maxHitW: 44 });
    assert.equal(cols.length, 4);
    for (let i = 0; i < cols.length; i++) {
      assert.equal(cols[i].type, 'milestone');
      assert.equal(cols[i].hitY, 0);
      assert.equal(cols[i].hitH, 60);
      assert.equal(cols[i].hitW, 44);
      assert.equal(cols[i].testId, `timeline-ms-${sampleMilestones[i].month}`);
      if (i > 0) {
        assert.ok(cols[i - 1].hitX + cols[i - 1].hitW <= cols[i].hitX + 1e-6, 'Adjacent columns must not overlap');
      }
    }
  });

  test('merges same-month milestone and event cluster into ONE combined 60px-tall column', () => {
    const events = [
      { id: 'e1', x: 1.2, month: 2, kind: 'upgrade', tone: 'emerald', icon: '🔧', label: 'Auto Tests' },
      { id: 'e2', x: 3.3, month: 4, kind: 'alert', tone: 'crimson', icon: '◆', label: 'Puppy DDoS' },
      { id: 'e3', x: 3.4, month: 4, kind: 'blue_option', tone: 'cobalt', icon: '✦', label: 'WAF Shield' }
    ];
    const clusters = clusterTimelineFlags(events, xMap, { minGapPx: 18, minX: 33, maxX: 739 });
    const cols = buildTimelineHitColumns(sampleMilestones, clusters, xMap, { vbW: 760, vbH: 60, maxHitW: 44 });

    // M2 flag + M4 combined + M8 ms + M11 ms + M12 ms = 5 columns
    assert.equal(cols.length, 5);
    assert.equal(cols[0].type, 'cluster');
    assert.equal(cols[0].testId, 'timeline-flag-0');
    assert.equal(cols[0].hitY, 0);
    assert.equal(cols[0].hitH, 60);
    assert.equal(cols[0].hitW, 44);

    const m4 = cols.find((c) => c.key === 'ms:4');
    assert.ok(m4, 'Expected combined column for M4');
    assert.equal(m4.type, 'combined');
    assert.equal(m4.testId, 'timeline-ms-4');
    assert.equal(m4.hitY, 0);
    assert.equal(m4.hitH, 60);
    assert.ok(m4.hitW >= 44, `Expected combined hitW >= 44, got ${m4.hitW}`);
    assert.equal(m4.milestone.month, 4);
    assert.equal(m4.events.length, 2);

    for (let i = 1; i < cols.length; i++) {
      assert.ok(cols[i - 1].hitX + cols[i - 1].hitW <= cols[i].hitX + 1e-6, 'Hit columns must never overlap');
    }
  });

  if (typeof document !== 'undefined') {
    test('DOM combined column renders full-height 60px hit rect and opens combined milestone + events popover', () => {
      const host = document.createElement('div');
      const sidebarEl = document.createElement('div');
      const timelineHostEl = document.createElement('div');
      const timelinePopoverEl = document.createElement('div');
      timelinePopoverEl.className = 'timeline-popover hidden';
      const menuEl = document.createElement('div');
      host.append(sidebarEl, timelineHostEl, timelinePopoverEl, menuEl);
      document.body.appendChild(host);

      try {
        const report = createQuarterlyReport({
          sidebarEl,
          timelineHostEl,
          timelinePopoverEl,
          menuEl,
          fiscalCalendar: {
            months: Array.from({ length: 12 }, (_, i) => {
              const ms = sampleMilestones.find((m) => m.month === i + 1);
              return {
                month: i + 1,
                quarter: Math.floor(i / 3) + 1,
                label: `M${i + 1}`,
                targetProfit: 20000,
                milestoneIcon: ms?.milestoneIcon || '',
                milestoneLabel: ms?.milestoneLabel || '',
                surgeDepartments: ms?.surgeDepartments || [],
                boardNote: ms?.boardNote || ''
              };
            })
          },
          callbacks: {
            onSetSpeed() {},
            onOpenAlert() {},
            onToggleMenu() {}
          }
        });

        report.update({
          seed: 12345,
          phase: 'running',
          quarter: 2,
          month: 4,
          monthProgress: 0.5,
          elapsedSec: 160,
          speed: 1,
          treasury: {
            cash: 150000,
            netMonthlyCashFlow: 15000,
            effectiveNetMonthlyCashFlow: 15000,
            monthActualProfit: 7500,
            grossMonthlyRevenue: 80000,
            monthlyPayroll: 45000,
            monthlyAgentCompute: 10000,
            monthlyCapexUpkeep: 10000,
            monthlySecurityDrag: 0
          },
          kpis: { productQuality: 70, securityPosture: 55, systemUptime: 30, customerTrust: 80 },
          kpiRates: { productQuality: 0, securityPosture: -1, systemUptime: -2, customerTrust: 1 },
          departments: { dev: { deployments: [] }, sec: { deployments: [] }, infra: { deployments: [] }, cx: { deployments: [] } },
          pendingAlerts: [],
          memoLog: [],
          boardHistory: [{ month: 1, actualProfit: 12000 }, { month: 2, actualProfit: 15000 }, { month: 3, actualProfit: 18000 }],
          timelineEvents: [
            { id: 'ev-m4', x: 3.4, month: 4, kind: 'alert', tone: 'crimson', icon: '◆', label: 'Puppy DDoS' }
          ]
        });

        const combinedCol = timelineHostEl.querySelector('[data-testid="timeline-ms-4"]');
        assert.ok(combinedCol, 'Combined M4 column should render with timeline-ms-4');
        const hitRect = combinedCol.querySelector('.spark-hit-rect');
        assert.ok(hitRect, 'Combined column should contain .spark-hit-rect');
        assert.equal(hitRect.getAttribute('y'), '0');
        assert.equal(hitRect.getAttribute('height'), '60');
        assert.ok(Number(hitRect.getAttribute('width')) >= 44, 'Combined hit rect width should be >= 44');

        // Verify $0 label and sidebar health glyphs
        const zeroLbl = timelineHostEl.querySelector('.spark-zero-label');
        assert.ok(zeroLbl && zeroLbl.textContent === '$0', 'Expected $0 baseline label');
        assert.equal(sidebarEl.querySelector('[data-testid="vital-glyph-productQuality"]')?.textContent, '●');
        assert.equal(sidebarEl.querySelector('[data-testid="vital-glyph-securityPosture"]')?.textContent, '▲');
        assert.equal(sidebarEl.querySelector('[data-testid="vital-glyph-systemUptime"]')?.textContent, '◆');

        // Clicking combined column opens popover with both Milestone and Events sections
        combinedCol.dispatchEvent(new MouseEvent('click', { bubbles: true }));
        assert.equal(timelinePopoverEl.classList.contains('hidden'), false);
        assert.ok(timelinePopoverEl.querySelector('.timeline-popover-depts')?.textContent.includes('Servers & Cloud'));
        assert.ok(timelinePopoverEl.querySelector('[data-testid="timeline-popover-events-heading"]'));
        assert.ok(timelinePopoverEl.textContent.includes('Puppy DDoS'));
      } finally {
        host.remove();
      }
    });
  }
});
