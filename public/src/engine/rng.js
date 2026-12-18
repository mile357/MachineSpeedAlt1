/**
 * Deterministic Seeded PRNG (mulberry32)
 * Zero-dependency, pure ES module — identical output in browser and Node.
 */

/**
 * Normalize an arbitrary seed (number or string) to a 32-bit unsigned integer.
 * @param {number|string} seed
 * @returns {number}
 */
export function normalizeSeed(seed) {
  if (typeof seed === 'number' && Number.isFinite(seed)) {
    return seed >>> 0;
  }
  const str = String(seed ?? 20260401);
  // FNV-1a 32-bit hash for string seeds
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/**
 * Advance a mulberry32 PRNG state by one step.
 * Returns both the float in [0, 1) and the next uint32 state so callers
 * can keep RNG state fully JSON-serializable inside GameState.
 *
 * @param {number} state - Current uint32 RNG state
 * @returns {{ value: number, nextState: number }}
 */
export function nextFloat(state) {
  let t = (state >>> 0) + 0x6d2b79f5;
  const nextState = t >>> 0;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  const value = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  return { value, nextState };
}

/**
 * Create a stateful mulberry32 generator object (convenience helper for tests/utilities).
 * @param {number|string} seed
 */
export function createRng(seed) {
  let state = normalizeSeed(seed);
  return {
    get state() {
      return state;
    },
    set state(val) {
      state = val >>> 0;
    },
    random() {
      const r = nextFloat(state);
      state = r.nextState;
      return r.value;
    },
    int(min, maxInclusive) {
      const lo = Math.ceil(min);
      const hi = Math.floor(maxInclusive);
      if (hi <= lo) return lo;
      return lo + Math.floor(this.random() * (hi - lo + 1));
    },
    pick(items) {
      if (!Array.isArray(items) || items.length === 0) return undefined;
      const idx = Math.floor(this.random() * items.length);
      return items[idx];
    },
    shuffle(items) {
      const arr = items.slice();
      for (let i = arr.length - 1; i > 0; i--) {
        const j = Math.floor(this.random() * (i + 1));
        const tmp = arr[i];
        arr[i] = arr[j];
        arr[j] = tmp;
      }
      return arr;
    },
  };
}

/**
 * Pure deterministic integer helper operating on explicit state.
 * @param {number} state
 * @param {number} min
 * @param {number} maxInclusive
 * @returns {{ value: number, nextState: number }}
 */
export function nextInt(state, min, maxInclusive) {
  const r = nextFloat(state);
  const lo = Math.ceil(min);
  const hi = Math.floor(maxInclusive);
  const value = hi <= lo ? lo : lo + Math.floor(r.value * (hi - lo + 1));
  return { value, nextState: r.nextState };
}

/**
 * Pure deterministic shuffle helper operating on explicit state.
 * @template T
 * @param {number} state
 * @param {T[]} items
 * @returns {{ value: T[], nextState: number }}
 */
export function shuffleWithState(state, items) {
  let s = state >>> 0;
  const arr = items.slice();
  for (let i = arr.length - 1; i > 0; i--) {
    const r = nextFloat(s);
    s = r.nextState;
    const j = Math.floor(r.value * (i + 1));
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return { value: arr, nextState: s };
}
