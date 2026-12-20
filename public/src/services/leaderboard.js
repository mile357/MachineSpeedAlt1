/**
 * Leaderboard Adapter & LocalStorage Implementation
 *
 * Implements the async `LeaderboardAdapter` contract from docs/CONTRACTS.md:
 *   - submitRun(summary) => Promise<{ entries: RunSummary[], rank: number, isPersonalBest: boolean }>
 *   - listTop(limit)     => Promise<RunSummary[]>
 *   - clear()            => Promise<void>
 *
 * Safe in Node, browsers without localStorage, private browsing, quota limits,
 * and corrupted JSON payloads (gracefully falls back to in-memory storage).
 *
 * Future HTTP / SQLite conference booth leaderboard drop-in example:
 *
 *   export class RemoteLeaderboardAdapter {
 *     constructor(baseUrl) { this.baseUrl = baseUrl.replace(/\/$/, ''); }
 *     async submitRun(summary) {
 *       const res = await fetch(`${this.baseUrl}/api/leaderboard`, {
 *         method: 'POST',
 *         headers: { 'Content-Type': 'application/json' },
 *         cache: 'no-store',
 *         body: JSON.stringify(summary),
 *       });
 *       if (!res.ok) throw new Error(`Leaderboard submit failed: ${res.status}`);
 *       return res.json();
 *     }
 *     async listTop(limit = 10) {
 *       const res = await fetch(
 *         `${this.baseUrl}/api/leaderboard?limit=${encodeURIComponent(limit)}`,
 *         { cache: 'no-store' }
 *       );
 *       if (!res.ok) throw new Error(`Leaderboard fetch failed: ${res.status}`);
 *       return res.json();
 *     }
 *     async clear() {
 *       throw new Error('Remote clear requires admin authentication.');
 *     }
 *   }
 */

export const DEFAULT_LEADERBOARD_KEY = 'machine_speed_leaderboard_v1';

function getSafeStorage(storage) {
  if (storage === null) return null;
  if (storage && typeof storage.getItem === 'function' && typeof storage.setItem === 'function') {
    return storage;
  }
  try {
    if (typeof globalThis !== 'undefined' && globalThis.localStorage) {
      return globalThis.localStorage;
    }
  } catch {
    return null;
  }
  return null;
}

function sanitizeArchetype(raw) {
  if (raw && typeof raw === 'object' && typeof raw.title === 'string') {
    return {
      id: typeof raw.id === 'string' ? raw.id.slice(0, 64) : 'balanced_architect',
      title: raw.title.slice(0, 64),
      tagline: typeof raw.tagline === 'string' ? raw.tagline.slice(0, 180) : '',
    };
  }
  if (typeof raw === 'string' && raw.trim().length > 0) {
    return {
      id: raw.toLowerCase().replace(/[^a-z0-9]+/g, '_').slice(0, 64),
      title: raw.trim().slice(0, 64),
      tagline: '',
    };
  }
  return {
    id: 'balanced_architect',
    title: 'Balanced Architect',
    tagline: '',
  };
}

const MAX_ABS_VALUATION = 50_000_000;
const MAX_ENTRY_JSON_CHARS = 2048;
const KPI_KEYS = ['productQuality', 'securityPosture', 'systemUptime', 'customerTrust'];
const SPEND_KEYS = [
  'revenue',
  'capex',
  'capexUpkeep',
  'elasticOpex',
  'payroll',
  'agentCompute',
  'incidentLoss',
  'initiativeCost',
  'hrFees',
];
const MISSED_BLUE_KEYS = ['incidentTitle', 'requiredUpgradeName', 'upgradeName', 'blueOptionLabel'];

function clampNum(val, lo, hi, fallback = 0) {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(lo, Math.min(hi, n));
}

function sanitizeKpis(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const out = {};
  for (const key of KPI_KEYS) {
    if (raw[key] !== undefined) out[key] = Math.round(clampNum(raw[key], 0, 100));
  }
  return out;
}

function sanitizeSpendBreakdown(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const out = {};
  for (const key of SPEND_KEYS) {
    if (raw[key] !== undefined) {
      out[key] = Math.round(clampNum(raw[key], -MAX_ABS_VALUATION, MAX_ABS_VALUATION));
    }
  }
  return out;
}

function sanitizeMissedBlueOption(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const out = {};
  for (const key of MISSED_BLUE_KEYS) {
    if (typeof raw[key] === 'string') out[key] = raw[key].slice(0, 64);
  }
  return Object.keys(out).length > 0 ? out : null;
}

function sanitizeCompletedAt(raw) {
  if (typeof raw === 'string' && raw.length > 0) return raw.slice(0, 32);
  return new Date().toISOString();
}

function sanitizeEntry(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const valuation = Number(raw.finalValuation ?? raw.valuation ?? NaN);
  if (!Number.isFinite(valuation)) return null;

  const outcome = raw.outcome === 'defeat' ? 'defeat' : 'victory';
  const monthsRaw = Number(raw.monthsSurvived ?? raw.monthReached ?? raw.month ?? (outcome === 'victory' ? 12 : 1));
  const monthsSurvived = Math.max(1, Math.min(12, Math.round(Number.isFinite(monthsRaw) ? monthsRaw : 1)));

  const entry = {
    id:
      typeof raw.id === 'string' && raw.id.length > 0
        ? raw.id.slice(0, 80)
        : `run_${String(raw.seed ?? '0').slice(0, 16)}_${Date.now()}`,
    seed: Math.round(clampNum(raw.seed, -Number.MAX_SAFE_INTEGER, Number.MAX_SAFE_INTEGER)),
    seedSource: raw.seedSource === 'custom' ? 'custom' : 'random',
    outcome,
    defeatReason: typeof raw.defeatReason === 'string' ? raw.defeatReason.slice(0, 48) : null,
    monthsSurvived,
    endingCash: Math.round(clampNum(raw.endingCash ?? raw.cash, -MAX_ABS_VALUATION, MAX_ABS_VALUATION)),
    annualizedMonth12Profit: Math.round(
      clampNum(raw.annualizedMonth12Profit, -MAX_ABS_VALUATION, MAX_ABS_VALUATION)
    ),
    healthMultiplier: Number.isFinite(Number(raw.healthMultiplier))
      ? Number(clampNum(raw.healthMultiplier, 0, 10).toFixed(2))
      : 1.0,
    finalValuation: Math.round(clampNum(valuation, -MAX_ABS_VALUATION, MAX_ABS_VALUATION)),
    archetype: sanitizeArchetype(raw.archetype),
    kpis: sanitizeKpis(raw.kpis),
    spendBreakdown: sanitizeSpendBreakdown(raw.spendBreakdown),
    incidentsResolved: Math.round(clampNum(raw.incidentsResolved, 0, 1000)),
    blueOptionsUsed: Math.round(clampNum(raw.blueOptionsUsed, 0, 1000)),
    missedBlueOption: sanitizeMissedBlueOption(raw.missedBlueOption),
    playerLabel:
      typeof raw.playerLabel === 'string' && raw.playerLabel.trim().length > 0
        ? raw.playerLabel.trim().slice(0, 32)
        : 'CIO',
    completedAt: sanitizeCompletedAt(raw.completedAt),
  };

  // Hard size cap: shed optional detail (worst case is escape-heavy strings) until it fits.
  const sheddable = [
    () => { entry.archetype.tagline = ''; },
    () => { entry.missedBlueOption = null; },
    () => { entry.spendBreakdown = null; },
    () => { entry.kpis = null; },
  ];
  for (const shed of sheddable) {
    if (JSON.stringify(entry).length < MAX_ENTRY_JSON_CHARS) break;
    shed();
  }
  return entry;
}

function sortEntries(entries) {
  return entries.slice().sort((a, b) => {
    const aWin = a.outcome === 'defeat' ? 0 : 1;
    const bWin = b.outcome === 'defeat' ? 0 : 1;
    if (aWin !== bWin) return bWin - aWin;
    if (b.finalValuation !== a.finalValuation) return b.finalValuation - a.finalValuation;
    if (b.monthsSurvived !== a.monthsSurvived) return b.monthsSurvived - a.monthsSurvived;
    if (b.endingCash !== a.endingCash) return b.endingCash - a.endingCash;
    return String(b.completedAt).localeCompare(String(a.completedAt));
  });
}

export class LocalLeaderboardStore {
  /**
   * @param {{ storageKey?: string, maxEntries?: number, storage?: Storage|null }} [options]
   */
  constructor({ storageKey = DEFAULT_LEADERBOARD_KEY, maxEntries = 20, storage = undefined } = {}) {
    this.storageKey = storageKey;
    this.maxEntries = Math.max(1, Math.min(100, Math.floor(Number(maxEntries) || 20)));
    this._storage = getSafeStorage(storage);
    this._memoryFallback = [];
    this._storageWriteFailed = false;
  }

  _readAll() {
    if (!this._storage || this._storageWriteFailed) {
      return this._memoryFallback.slice();
    }
    try {
      const raw = this._storage.getItem(this.storageKey);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return [];
      return parsed.map(sanitizeEntry).filter(Boolean);
    } catch {
      return this._memoryFallback.slice();
    }
  }

  _writeAll(entries) {
    const trimmed = sortEntries(entries).slice(0, this.maxEntries);
    this._memoryFallback = trimmed;
    if (!this._storage) return;
    try {
      this._storage.setItem(this.storageKey, JSON.stringify(trimmed));
      this._storageWriteFailed = false;
    } catch {
      // Quota exceeded / private mode: serve reads from memory so new runs don't vanish
      this._storageWriteFailed = true;
    }
  }

  /**
   * Persist a RunSummary and return sorted entries, 1-based rank, and personal-best flag.
   * @param {object} summary
   * @returns {Promise<{ entries: object[], entry: object, rank: number, isPersonalBest: boolean }>}
   */
  async submitRun(summary) {
    const existing = sortEntries(this._readAll());
    // Personal best only counts random-seed victories (never custom seeds or defeats)
    const priorRandomWins = existing.filter(
      (e) => e.outcome === 'victory' && e.seedSource !== 'custom'
    );
    const prevBest = priorRandomWins.reduce((m, e) => Math.max(m, e.finalValuation), -Infinity);

    const entry = sanitizeEntry({
      ...summary,
      id:
        summary?.id ||
        `run_${String(summary?.seed ?? 0).slice(0, 16)}_${Date.now()}_${Math.floor(Math.random() * 10000)}`,
      completedAt: summary?.completedAt || new Date().toISOString(),
    });
    if (!entry) {
      throw new Error('Invalid RunSummary payload');
    }
    if (existing.some((e) => e.id === entry.id)) {
      const suffix = `_${Date.now().toString(36)}_${Math.floor(Math.random() * 1e4)}`;
      entry.id = `${entry.id.slice(0, 80 - suffix.length)}${suffix}`;
    }

    const merged = sortEntries([...existing, entry]);
    const trimmed = merged.slice(0, this.maxEntries);
    this._writeAll(trimmed);

    const rankIdx = trimmed.indexOf(entry);
    const rank = rankIdx >= 0 ? rankIdx + 1 : merged.indexOf(entry) + 1;
    const isPersonalBest =
      entry.outcome === 'victory' &&
      entry.seedSource !== 'custom' &&
      (priorRandomWins.length === 0 || entry.finalValuation > prevBest);

    return {
      entries: trimmed,
      entry,
      rank,
      isPersonalBest,
    };
  }

  /**
   * List top N runs sorted by finalValuation desc, monthsSurvived desc, endingCash desc.
   * @param {number} [limit=10]
   * @returns {Promise<object[]>}
   */
  async listTop(limit = 10) {
    const cap = Math.max(1, Math.min(this.maxEntries, Math.floor(Number(limit) || 10)));
    return sortEntries(this._readAll()).slice(0, cap);
  }

  /**
   * Remove all locally stored runs.
   * @returns {Promise<void>}
   */
  async clear() {
    this._memoryFallback = [];
    if (!this._storage) return;
    try {
      this._storage.removeItem(this.storageKey);
    } catch {
      // ignore storage errors
    }
  }
}

export function createLeaderboardStore(options) {
  return new LocalLeaderboardStore(options);
}
