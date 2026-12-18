/**
 * Tiny zero-dependency assertion & test runner for browser ES modules.
 * Works cleanly inside tests/runner.html (headless Vivaldi CDP) and Node.
 */

const _suites = [];
let _currentSuite = null;

export function describe(name, fn) {
  const prev = _currentSuite;
  const suite = { name, tests: [] };
  _suites.push(suite);
  _currentSuite = suite;
  try {
    fn();
  } finally {
    _currentSuite = prev;
  }
}

export function test(name, fn) {
  const suite = _currentSuite || { name: 'default', tests: [] };
  if (!_currentSuite && !_suites.includes(suite)) {
    _suites.push(suite);
  }
  suite.tests.push({ name, fn });
}

export function resetSuites() {
  _suites.length = 0;
  _currentSuite = null;
}

export async function runAll() {
  const results = [];
  let passed = 0;
  let failed = 0;
  const startAll = performance.now();

  for (const suite of _suites) {
    for (const entry of suite.tests) {
      const start = performance.now();
      try {
        await entry.fn();
        passed += 1;
        results.push({
          suite: suite.name,
          name: entry.name,
          status: 'pass',
          ms: Math.round((performance.now() - start) * 100) / 100,
        });
      } catch (err) {
        failed += 1;
        results.push({
          suite: suite.name,
          name: entry.name,
          status: 'fail',
          ms: Math.round((performance.now() - start) * 100) / 100,
          error: err && err.stack ? String(err.stack) : String(err),
        });
      }
    }
  }

  return {
    passed,
    failed,
    total: passed + failed,
    ms: Math.round((performance.now() - startAll) * 100) / 100,
    results,
  };
}

function deepEqual(a, b) {
  if (Object.is(a, b)) return true;
  if (typeof a !== typeof b || a === null || b === null) return false;
  if (typeof a !== 'object') return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a)) {
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) {
      if (!deepEqual(a[i], b[i])) return false;
    }
    return true;
  }
  const keysA = Object.keys(a);
  const keysB = Object.keys(b);
  if (keysA.length !== keysB.length) return false;
  for (const k of keysA) {
    if (!Object.prototype.hasOwnProperty.call(b, k)) return false;
    if (!deepEqual(a[k], b[k])) return false;
  }
  return true;
}

function formatVal(v) {
  try {
    return JSON.stringify(v);
  } catch {
    return String(v);
  }
}

export const assert = {
  ok(value, message = 'Expected value to be truthy') {
    if (!value) {
      throw new Error(`${message} (got ${formatVal(value)})`);
    }
  },
  equal(actual, expected, message) {
    if (!Object.is(actual, expected)) {
      throw new Error(
        message || `Expected ${formatVal(actual)} === ${formatVal(expected)}`
      );
    }
  },
  notEqual(actual, expected, message) {
    if (Object.is(actual, expected)) {
      throw new Error(
        message || `Expected ${formatVal(actual)} !== ${formatVal(expected)}`
      );
    }
  },
  deepEqual(actual, expected, message) {
    if (!deepEqual(actual, expected)) {
      throw new Error(
        message ||
          `Deep equality failed:\n  actual:   ${formatVal(actual)}\n  expected: ${formatVal(expected)}`
      );
    }
  },
  closeTo(actual, expected, tolerance = 1e-6, message) {
    if (typeof actual !== 'number' || Number.isNaN(actual) || Math.abs(actual - expected) > tolerance) {
      throw new Error(
        message || `Expected ${actual} to be within ${tolerance} of ${expected}`
      );
    }
  },
  match(actual, regex, message) {
    if (!regex.test(String(actual))) {
      throw new Error(message || `Expected ${formatVal(actual)} to match ${regex}`);
    }
  },
  inRange(actual, min, max, message) {
    if (typeof actual !== 'number' || !Number.isFinite(actual) || actual < min || actual > max) {
      throw new Error(
        message || `Expected ${actual} to be in [${min}, ${max}]`
      );
    }
  },
  throws(fn, message = 'Expected function to throw') {
    let threw = false;
    try {
      fn();
    } catch {
      threw = true;
    }
    if (!threw) throw new Error(message);
  },
};
