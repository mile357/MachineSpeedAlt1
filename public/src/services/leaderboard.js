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
export const DEFAULT_HANDLE_KEY = 'machine_speed_handle_v1';

const SAFE_HANDLE_RE = /[^A-Za-z0-9 _.-]+/g;

export function sanitizePlayerLabel(raw) {
  if (typeof raw !== 'string') return 'CIO';
  let text = raw.trim();
  if (!text) return 'CIO';
  if (text.includes('@') || text.includes('://')) {
    text = text.split('@')[0].split('://').pop() || '';
  }
  const cleaned = text.replace(SAFE_HANDLE_RE, '').replace(/\s+/g, ' ').replace(/^[ ._-]+|[ ._-]+$/g, '').slice(0, 20).trim();
  return cleaned || 'CIO';
}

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
  'payroll',
  'agentSetup',
  'agentCompute',
  'incidentLoss',
  'hrShocks',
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
    playerLabel: sanitizePlayerLabel(raw.playerLabel),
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

/**
 * Hybrid Conference + Local Leaderboard Adapter.
 * Uses same-origin `/api/leaderboard` when hosted on the Python/SQLite server
 * and seamlessly falls back to `LocalLeaderboardStore` on static/offline hosts.
 */
function classifyRemoteError(err, mode = 'local') {
  const status = Number(err?.status ?? 0);
  if (mode !== 'conference' && (status === 404 || status === 405 || status === 501)) {
    return {
      remoteReason: 'local_only',
      remoteError: null,
    };
  }
  if (status === 429) {
    return {
      remoteReason: 'rate_limited',
      remoteError: 'Shared leaderboard is busy (HTTP 429)',
    };
  }
  if (status >= 400) {
    return {
      remoteReason: 'server_error',
      remoteError: `Shared leaderboard error (HTTP ${status})`,
    };
  }
  if (err?.name === 'AbortError') {
    return {
      remoteReason: 'offline',
      remoteError: 'Upload timed out — server unreachable',
    };
  }
  return {
    remoteReason: 'offline',
    remoteError: 'Network error — could not reach shared leaderboard',
  };
}

export class HybridLeaderboardStore {
  constructor({
    baseUrl = '',
    storageKey = DEFAULT_LEADERBOARD_KEY,
    handleKey = DEFAULT_HANDLE_KEY,
    maxEntries = 20,
    storage = undefined,
    fetchImpl = undefined,
    timeoutMs = 3500,
  } = {}) {
    this.baseUrl = String(baseUrl || '').replace(/\/$/, '');
    this.handleKey = handleKey;
    this.timeoutMs = Math.max(500, Number(timeoutMs) || 3500);
    this._storage = getSafeStorage(storage);
    this._fetch = typeof fetchImpl === 'function'
      ? fetchImpl
      : typeof globalThis !== 'undefined' && typeof globalThis.fetch === 'function'
        ? globalThis.fetch.bind(globalThis)
        : null;
    this.local = new LocalLeaderboardStore({ storageKey, maxEntries, storage });
    this._mode = 'local';
    this._remoteEntries = [];
    this._totalRemoteRuns = 0;
    this._playerLabel = this._readHandle();
  }

  _readHandle() {
    if (!this._storage) return '';
    try {
      const saved = this._storage.getItem(this.handleKey);
      if (!saved) return '';
      const clean = sanitizePlayerLabel(saved);
      return clean === 'CIO' ? '' : clean;
    } catch {
      return '';
    }
  }

  getPlayerLabel() {
    return this._playerLabel || 'CIO';
  }

  getRawHandle() {
    return this._playerLabel || '';
  }

  setPlayerLabel(raw) {
    const clean = typeof raw === 'string' && raw.trim().length > 0 ? sanitizePlayerLabel(raw) : '';
    this._playerLabel = clean === 'CIO' ? '' : clean;
    if (this._storage) {
      try {
        if (this._playerLabel) {
          this._storage.setItem(this.handleKey, this._playerLabel);
        } else {
          this._storage.removeItem(this.handleKey);
        }
      } catch {
        // ignore storage errors
      }
    }
    return this.getPlayerLabel();
  }

  getMode() {
    return this._mode;
  }

  getTotalRemoteRuns() {
    return this._totalRemoteRuns;
  }

  async _fetchJson(url, options = {}) {
    if (!this._fetch) throw new Error('fetch unavailable');
    const hasAbort = typeof AbortController === 'function';
    const ctrl = hasAbort ? new AbortController() : null;
    const timer = ctrl ? setTimeout(() => ctrl.abort(), this.timeoutMs) : null;
    try {
      const res = await this._fetch(url, {
        ...options,
        cache: 'no-store',
        signal: ctrl ? ctrl.signal : undefined,
      });
      if (!res || !res.ok) {
        const status = res ? res.status : 0;
        const err = new Error(`HTTP ${status}`);
        err.status = status;
        throw err;
      }
      return await res.json();
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  async listLocalTop(limit = 10) {
    return this.local.listTop(limit);
  }

  async listTop(limit = 10) {
    const cap = Math.max(1, Math.min(50, Math.floor(Number(limit) || 10)));
    try {
      const data = await this._fetchJson(`${this.baseUrl}/api/leaderboard?limit=${encodeURIComponent(cap)}`);
      if (data && Array.isArray(data.entries)) {
        this._mode = 'conference';
        this._remoteEntries = data.entries.map(sanitizeEntry).filter(Boolean);
        this._totalRemoteRuns = Number(data.totalRuns) || this._remoteEntries.length;
        return this._remoteEntries.slice(0, cap);
      }
    } catch {
      // Static hosting or offline: fall back cleanly to local store
    }
    this._mode = 'local';
    return this.local.listTop(cap);
  }

  async _submitRemoteOnly(enriched, localRes) {
    const seedSource = enriched.seedSource === 'custom' ? 'custom' : 'random';
    if (seedSource === 'custom') {
      return {
        ...localRes,
        localEntries: localRes.entries,
        entries: this._mode === 'conference' ? this._remoteEntries : localRes.entries,
        savedToShared: false,
        mode: this._mode,
        totalRuns: this._totalRemoteRuns,
        seedSource: 'custom',
        remoteReason: 'custom_seed',
        remoteError: null,
      };
    }

    try {
      const remote = await this._fetchJson(`${this.baseUrl}/api/leaderboard`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(enriched),
      });
      if (remote && Array.isArray(remote.entries)) {
        this._mode = 'conference';
        this._remoteEntries = remote.entries.map(sanitizeEntry).filter(Boolean);
        this._totalRemoteRuns = Number(remote.totalRuns) || this._remoteEntries.length;
        const savedToShared = Boolean(remote.savedToShared);
        return {
          entry: sanitizeEntry(remote.entry) || localRes.entry,
          entries: this._remoteEntries,
          localEntries: localRes.entries,
          rank: remote.rank ?? null,
          totalRuns: this._totalRemoteRuns,
          isPersonalBest: Boolean(remote.isPersonalBest),
          savedToShared,
          mode: 'conference',
          seedSource,
          remoteReason: savedToShared ? 'ok' : 'custom_seed',
          remoteError: null,
        };
      }
      return {
        ...localRes,
        localEntries: localRes.entries,
        savedToShared: false,
        mode: this._mode,
        totalRuns: this._totalRemoteRuns,
        seedSource,
        remoteReason: 'server_error',
        remoteError: 'Unexpected response from shared leaderboard',
      };
    } catch (err) {
      const { remoteReason, remoteError } = classifyRemoteError(err, this._mode);
      return {
        ...localRes,
        localEntries: localRes.entries,
        savedToShared: false,
        mode: this._mode,
        totalRuns: this._totalRemoteRuns,
        seedSource,
        remoteReason,
        remoteError,
      };
    }
  }

  async submitRun(summary) {
    const seedSource = summary?.seedSource === 'custom' ? 'custom' : 'random';
    const enriched = {
      ...summary,
      seedSource,
      playerLabel: sanitizePlayerLabel(summary?.playerLabel || this.getPlayerLabel()),
    };
    const localRes = await this.local.submitRun(enriched);
    return this._submitRemoteOnly(enriched, localRes);
  }

  /**
   * Retry ONLY the remote POST /api/leaderboard upload without duplicating the local entry.
   * @param {object} summary
   */
  async retryRemoteUpload(summary) {
    const seedSource = summary?.seedSource === 'custom' ? 'custom' : 'random';
    const enriched = {
      ...summary,
      seedSource,
      playerLabel: sanitizePlayerLabel(summary?.playerLabel || this.getPlayerLabel()),
    };
    const localEntries = await this.local.listTop(this.local.maxEntries);
    const matchedIdx = enriched.id ? localEntries.findIndex((e) => e.id === enriched.id) : -1;
    const entry = matchedIdx >= 0 ? localEntries[matchedIdx] : sanitizeEntry(enriched);
    const localRes = {
      entry,
      entries: localEntries,
      rank: matchedIdx >= 0 ? matchedIdx + 1 : null,
      isPersonalBest: false,
    };
    return this._submitRemoteOnly(enriched, localRes);
  }

  async clear() {
    this._remoteEntries = [];
    this._totalRemoteRuns = 0;
    return this.local.clear();
  }
}

export function createHybridLeaderboardStore(options) {
  return new HybridLeaderboardStore(options);
}
