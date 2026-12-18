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

function sanitizeEntry(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const valuation = Number(raw.finalValuation ?? raw.valuation ?? NaN);
  if (!Number.isFinite(valuation)) return null;

  const outcome = raw.outcome === 'defeat' ? 'defeat' : 'victory';
  const monthsRaw = Number(raw.monthsSurvived ?? raw.monthReached ?? raw.month ?? (outcome === 'victory' ? 12 : 1));
  const monthsSurvived = Math.max(1, Math.min(12, Math.round(Number.isFinite(monthsRaw) ? monthsRaw : 1)));

  return {
    id:
      typeof raw.id === 'string' && raw.id.length > 0
        ? raw.id.slice(0, 80)
        : `run_${raw.seed ?? '0'}_${Date.now()}`,
    seed: Number.isFinite(Number(raw.seed)) ? Number(raw.seed) : 0,
    outcome,
    defeatReason: typeof raw.defeatReason === 'string' ? raw.defeatReason.slice(0, 48) : null,
    monthsSurvived,
    endingCash: Math.round(Number(raw.endingCash ?? raw.cash ?? 0) || 0),
    annualizedMonth12Profit: Math.round(Number(raw.annualizedMonth12Profit ?? 0) || 0),
    healthMultiplier: Number.isFinite(Number(raw.healthMultiplier))
      ? Number(Number(raw.healthMultiplier).toFixed(2))
      : 1.0,
    finalValuation: Math.round(valuation),
    archetype: sanitizeArchetype(raw.archetype),
    kpis: raw.kpis && typeof raw.kpis === 'object' ? { ...raw.kpis } : null,
    spendBreakdown:
      raw.spendBreakdown && typeof raw.spendBreakdown === 'object' ? { ...raw.spendBreakdown } : null,
    incidentsResolved: Math.max(0, Math.round(Number(raw.incidentsResolved ?? 0) || 0)),
    blueOptionsUsed: Math.max(0, Math.round(Number(raw.blueOptionsUsed ?? 0) || 0)),
    missedBlueOption: raw.missedBlueOption ?? null,
    playerLabel:
      typeof raw.playerLabel === 'string' && raw.playerLabel.trim().length > 0
        ? raw.playerLabel.trim().slice(0, 32)
        : 'CIO',
    completedAt:
      typeof raw.completedAt === 'string' && raw.completedAt.length > 0
        ? raw.completedAt
        : new Date().toISOString(),
  };
}

function sortEntries(entries) {
  return entries.slice().sort((a, b) => {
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
  }

  _readAll() {
    if (!this._storage) {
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
    } catch {
      // Keep in-memory fallback when quota exceeded or private mode blocks writes
    }
  }

  /**
   * Persist a RunSummary and return sorted entries, 1-based rank, and personal-best flag.
   * @param {object} summary
   * @returns {Promise<{ entries: object[], entry: object, rank: number, isPersonalBest: boolean }>}
   */
  async submitRun(summary) {
    const existing = sortEntries(this._readAll());
    const prevBest = existing.length > 0 ? existing[0].finalValuation : -Infinity;

    const entry = sanitizeEntry({
      ...summary,
      id:
        summary?.id ||
        `run_${summary?.seed ?? 0}_${Date.now()}_${Math.floor(Math.random() * 10000)}`,
      completedAt: summary?.completedAt || new Date().toISOString(),
    });
    if (!entry) {
      throw new Error('Invalid RunSummary payload');
    }

    const merged = sortEntries([...existing, entry]);
    const trimmed = merged.slice(0, this.maxEntries);
    this._writeAll(trimmed);

    const rankIdx = trimmed.findIndex((e) => e.id === entry.id);
    const rank = rankIdx >= 0 ? rankIdx + 1 : merged.findIndex((e) => e.id === entry.id) + 1;
    const isPersonalBest = existing.length === 0 || entry.finalValuation > prevBest;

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
