import { runAll } from './assert.mjs';
import './sim.test.mjs';
import './balance.test.mjs';

const summaryEl = document.getElementById('summary');
const detailsEl = document.getElementById('details');

async function main() {
  const report = await runAll();
  window.__TEST_RESULTS__ = report;

  const status = report.failed === 0 ? 'PASS' : 'FAIL';
  summaryEl.textContent = `${status}: ${report.passed}/${report.total} passed (${report.failed} failed) in ${report.ms}ms`;

  const lines = [];
  for (const r of report.results) {
    const tag = r.status === 'pass' ? '[PASS]' : '[FAIL]';
    lines.push(`${tag} ${r.suite} :: ${r.name} (${r.ms}ms)`);
    if (r.error) {
      lines.push(`  ${r.error.replaceAll('\n', '\n  ')}`);
    }
  }
  detailsEl.textContent = lines.join('\n');
  document.title = `[${status}] ${report.passed}/${report.total} — Machine Speed Tests`;
}

main().catch((err) => {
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
