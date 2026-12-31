import { runAll } from './assert.mjs';
import './sim-core.test.mjs';
import './economics.test.mjs';
import './incidents.test.mjs';
import './leaderboard.test.mjs';
import './tutorial.test.mjs';
import './timeline.test.mjs';
import './cashflow.test.mjs';
import './balance.test.mjs';

function formatReportLines(report) {
  const lines = [];
  for (const r of report.results) {
    const tag = r.status === 'pass' ? '[PASS]' : '[FAIL]';
    lines.push(`${tag} ${r.suite} :: ${r.name} (${r.ms}ms)`);
    if (r.error) {
      lines.push(`  ${r.error.replaceAll('\n', '\n  ')}`);
    }
  }
  return lines;
}

const isBrowser = typeof document !== 'undefined' && typeof window !== 'undefined';

if (isBrowser) {
  const summaryEl = document.getElementById('summary');
  const detailsEl = document.getElementById('details');

  async function mainBrowser() {
    const report = await runAll();
    window.__TEST_RESULTS__ = report;

    const status = report.failed === 0 ? 'PASS' : 'FAIL';
    summaryEl.textContent = `${status}: ${report.passed}/${report.total} passed (${report.failed} failed) in ${report.ms}ms`;
    detailsEl.textContent = formatReportLines(report).join('\n');
    document.title = `[${status}] ${report.passed}/${report.total} — Machine Speed Tests`;
  }

  mainBrowser().catch((err) => {
    window.__TEST_RESULTS__ = {
      passed: 0,
      failed: 1,
      total: 1,
      ms: 0,
      results: [{ suite: 'runner', name: 'bootstrap', status: 'fail', error: String(err) }],
    };
    summaryEl.textContent = `FAIL: runner bootstrap error — ${err}`;
    document.title = '[FAIL] Machine Speed Tests';
  });
} else {
  const log = typeof console !== 'undefined' && console.log ? console.log.bind(console) : globalThis.print;
  const failExit = (msg = 'Test suite failed') => {
    if (typeof process !== 'undefined' && process.exit) {
      process.exitCode = 1;
      return;
    }
    throw new Error(msg);
  };

  try {
    const report = await runAll();
    const status = report.failed === 0 ? 'PASS' : 'FAIL';
    for (const line of formatReportLines(report)) {
      log(line);
    }
    log(`\n${status}: ${report.passed}/${report.total} passed (${report.failed} failed) in ${report.ms}ms`);
    if (report.failed > 0) {
      failExit(`${report.failed} test(s) failed`);
    }
  } catch (err) {
    if (err && String(err.message || '').endsWith('test(s) failed')) {
      throw err;
    }
    log(`FAIL: runner bootstrap error — ${err && err.stack ? err.stack : err}`);
    failExit('Runner bootstrap error');
  }
}
