/**
 * Services Tests: LocalLeaderboardStore, HybridLeaderboardStore & AudioEngine
 */

import { assert, describe, test } from './assert.mjs';
import {
  HybridLeaderboardStore,
  LocalLeaderboardStore,
  sanitizePlayerLabel,
} from '../public/src/services/leaderboard.js';
import {
  AUDIO_EVENTS,
  AudioEngine,
  DEFAULT_AUDIO_STORAGE_KEY,
  DEFAULT_MUSIC_STORAGE_KEY,
  MUSIC_MASTER_GAIN,
  MUSIC_MAX_RETRIES,
  MUSIC_MODES,
  MUSIC_RETRY_BACKOFF_MS,
  createAudioEngine,
} from '../public/src/services/audio.js';

describe('services: leaderboard & audio', () => {
  test('LocalLeaderboardStore handles missing/corrupted storage and ranks by valuation', async () => {
    const brokenStorage = {
      getItem: () => '{bad json!!!',
      setItem: () => { throw new Error('quota'); },
      removeItem: () => {},
    };
    const store = new LocalLeaderboardStore({ storage: brokenStorage });
    assert.deepEqual(await store.listTop(), []);
    const r1 = await store.submitRun({ seed: 1, finalValuation: 2000000, monthsSurvived: 12, endingCash: 500000 });
    assert.equal(r1.isPersonalBest, true);
    const r2 = await store.submitRun({ seed: 2, finalValuation: 3500000, monthsSurvived: 12, endingCash: 700000 });
    assert.equal(r2.rank, 1);
    assert.equal((await store.listTop(2))[0].finalValuation, 3500000);
    await store.clear();
    assert.equal((await store.listTop()).length, 0);
  });

  test('AudioEngine exposes all events and persists mute state', () => {
    const mem = new Map();
    const storage = {
      getItem: (k) => (mem.has(k) ? mem.get(k) : null),
      setItem: (k, v) => mem.set(k, v),
    };
    const audio = new AudioEngine({ storage });
    assert.equal(AUDIO_EVENTS.length, 11);
    assert.ok(AUDIO_EVENTS.includes('tutorial'));
    audio.setMuted(true);
    assert.equal(audio.isMuted(), true);
    assert.equal(audio.playChime('select'), false);
  });
});

describe('leaderboard hardening (SEC-3/4/5)', () => {
  const makeStore = (overrides = {}) => {
    const mem = new Map();
    const storage = {
      getItem: (k) => (mem.has(k) ? mem.get(k) : null),
      setItem: (k, v) => mem.set(k, v),
      removeItem: (k) => mem.delete(k),
      ...overrides,
    };
    return new LocalLeaderboardStore({ storage });
  };

  test('SEC-3: victory outranks defeat regardless of valuation', async () => {
    const store = makeStore();
    await store.submitRun({ seed: 1, outcome: 'defeat', defeatReason: 'insolvency', finalValuation: 622000, monthsSurvived: 8 });
    const r = await store.submitRun({ seed: 2, outcome: 'victory', finalValuation: 297000, monthsSurvived: 12 });
    assert.equal(r.rank, 1);
    const top = await store.listTop(5);
    assert.equal(top[0].outcome, 'victory');
    assert.equal(top[1].outcome, 'defeat');
  });

  test('SEC-4: duplicate submission IDs get unique ids and rank by object identity', async () => {
    const store = makeStore();
    const a = await store.submitRun({ id: 'dup', seed: 1, finalValuation: 500000, monthsSurvived: 12, completedAt: '2026-01-01T00:00:00Z' });
    const b = await store.submitRun({ id: 'dup', seed: 1, finalValuation: 900000, monthsSurvived: 12, completedAt: '2026-01-02T00:00:00Z' });
    assert.notEqual(a.entry.id, b.entry.id);
    assert.equal(b.rank, 1);
    const c = await store.submitRun({ id: 'dup', seed: 1, finalValuation: 100000, monthsSurvived: 12 });
    assert.equal(c.rank, 3);
    const ids = (await store.listTop(10)).map((e) => e.id);
    assert.equal(new Set(ids).size, ids.length);
  });

  test('SEC-5: fuzzed payloads are clamped, whitelisted and capped under 2048 bytes', async () => {
    const store = makeStore();
    const big = 'x'.repeat(200000);
    const quotes = '"'.repeat(200000);
    const r = await store.submitRun({
      id: quotes,
      seed: 1e308,
      finalValuation: 1e308,
      endingCash: -1e308,
      annualizedMonth12Profit: 1e308,
      healthMultiplier: 1e308,
      monthsSurvived: 1e308,
      playerLabel: big,
      completedAt: big,
      defeatReason: quotes,
      archetype: { id: quotes, title: quotes, tagline: quotes },
      kpis: { productQuality: 1e308, securityPosture: -50, systemUptime: 55.4, customerTrust: 'abc', evil: big },
      spendBreakdown: { payroll: 1e308, hrFees: 1234, evil: big },
      missedBlueOption: { incidentTitle: quotes, requiredUpgradeName: quotes, upgradeName: quotes, blueOptionLabel: quotes, evil: big },
    });
    assert.ok(JSON.stringify(r.entry).length < 2048, `entry JSON too large: ${JSON.stringify(r.entry).length}`);
    assert.equal(r.entry.finalValuation, 50_000_000);
    assert.ok(r.entry.completedAt.length <= 32);
    const stored = (await store.listTop(1))[0];
    assert.ok(JSON.stringify(stored).length < 2048);
    assert.equal(JSON.stringify(stored).includes('evil'), false);

    const clean = await store.submitRun({
      seed: 5,
      finalValuation: -1e308,
      kpis: { productQuality: 1e308, securityPosture: -50, systemUptime: 55.4, customerTrust: 'abc', evil: big },
      spendBreakdown: { payroll: 1e308, hrFees: 1234, evil: big },
      missedBlueOption: { incidentTitle: big, requiredUpgradeName: 'Zero Trust', evil: big },
    });
    assert.equal(clean.entry.finalValuation, -50_000_000);
    assert.equal(clean.entry.kpis.productQuality, 100);
    assert.equal(clean.entry.kpis.securityPosture, 0);
    assert.equal(clean.entry.kpis.evil, undefined);
    assert.equal(clean.entry.spendBreakdown.payroll, 50_000_000);
    assert.equal(clean.entry.spendBreakdown.evil, undefined);
    assert.equal(clean.entry.missedBlueOption.incidentTitle.length, 64);
    assert.equal(clean.entry.missedBlueOption.requiredUpgradeName, 'Zero Trust');
    assert.equal(clean.entry.missedBlueOption.evil, undefined);
  });

  test('SEC-5: seedSource custom is preserved and never counts as personal best (defeats neither)', async () => {
    const store = makeStore();
    const custom = await store.submitRun({ seed: 1, seedSource: 'custom', finalValuation: 9_000_000, monthsSurvived: 12 });
    assert.equal(custom.entry.seedSource, 'custom');
    assert.equal(custom.isPersonalBest, false);
    const random = await store.submitRun({ seed: 2, seedSource: 'bogus', finalValuation: 1_000_000, monthsSurvived: 12 });
    assert.equal(random.entry.seedSource, 'random');
    assert.equal(random.isPersonalBest, true, 'a random victory is a PB even if a custom run scored higher');
    const worse = await store.submitRun({ seed: 3, finalValuation: 500_000, monthsSurvived: 12 });
    assert.equal(worse.isPersonalBest, false);
    const defeat = await store.submitRun({ seed: 4, outcome: 'defeat', finalValuation: 99_000_000, monthsSurvived: 5 });
    assert.equal(defeat.isPersonalBest, false);
  });

  test('SEC-5: storage write failure falls back to memory so new runs do not vanish', async () => {
    const store = makeStore({
      setItem: () => {
        throw new Error('QuotaExceededError');
      },
    });
    await store.submitRun({ seed: 1, finalValuation: 1_000_000, monthsSurvived: 12 });
    assert.equal(store._storageWriteFailed, true);
    await store.submitRun({ seed: 2, finalValuation: 2_000_000, monthsSurvived: 12 });
    const top = await store.listTop(5);
    assert.equal(top.length, 2, 'both runs must survive a failed localStorage write');
    assert.equal(top[0].finalValuation, 2_000_000);
  });
});

describe('AudioEngine Web Audio synth & HybridLeaderboardStore', () => {
  test('AudioEngine synthesizes every AUDIO_EVENTS chime via fake AudioContext, honors mute & custom packs', () => {
    const prevAudioCtx = globalThis.AudioContext;
    const prevWebkitCtx = globalThis.webkitAudioContext;
    const createdOscillators = [];
    const createdGains = [];
    let resumeCalls = 0;

    class FakeAudioContext {
      constructor() {
        this.state = 'suspended';
        this.currentTime = 1.25;
        this.destination = { kind: 'destination' };
      }
      resume() {
        resumeCalls += 1;
        this.state = 'running';
        return Promise.resolve();
      }
      createOscillator() {
        const osc = {
          type: 'sine',
          freqCalls: [],
          connectedTo: null,
          startedAt: null,
          stoppedAt: null,
          frequency: {
            setValueAtTime(freq, at) {
              osc.freqCalls.push({ freq, at });
            },
          },
          connect(node) {
            this.connectedTo = node;
          },
          start(at) {
            this.startedAt = at;
          },
          stop(at) {
            this.stoppedAt = at;
          },
        };
        createdOscillators.push(osc);
        return osc;
      }
      createGain() {
        const gainNode = {
          ramps: [],
          connectedTo: null,
          gain: {
            setValueAtTime(v, at) {
              gainNode.ramps.push({ kind: 'set', v, at });
            },
            exponentialRampToValueAtTime(v, at) {
              gainNode.ramps.push({ kind: 'exp', v, at });
            },
          },
          connect(node) {
            this.connectedTo = node;
          },
        };
        createdGains.push(gainNode);
        return gainNode;
      }
    }

    try {
      globalThis.AudioContext = FakeAudioContext;
      delete globalThis.webkitAudioContext;

      const engine = new AudioEngine({ storage: null, muted: false });
      engine.unlock();
      assert.equal(resumeCalls, 1, 'unlock() must resume suspended AudioContext');

      for (const evt of AUDIO_EVENTS) {
        const beforeCount = createdOscillators.length;
        const ok = engine.playChime(evt);
        assert.equal(ok, true, `playChime('${evt}') must return true`);
        assert.ok(createdOscillators.length > beforeCount, `playChime('${evt}') must create oscillator(s)`);
      }

      const lastOsc = createdOscillators[createdOscillators.length - 1];
      const lastGain = createdGains[createdGains.length - 1];
      assert.ok(lastOsc.startedAt >= 1.25 && lastOsc.stoppedAt > lastOsc.startedAt);
      assert.equal(lastOsc.connectedTo, lastGain);
      assert.equal(lastGain.connectedTo.kind, 'destination');
      assert.ok(lastGain.ramps.length >= 3);

      // Unknown event returns false without creating oscillators
      const countBeforeUnknown = createdOscillators.length;
      assert.equal(engine.playChime('nonexistent_chime'), false);
      assert.equal(createdOscillators.length, countBeforeUnknown);

      // Muted engine suppresses synthesis
      engine.setMuted(true);
      assert.equal(engine.playChime('victory'), false);
      assert.equal(createdOscillators.length, countBeforeUnknown);

      // Custom pack handler overrides recipe cleanly when unmuted
      engine.setMuted(false);
      let customHit = null;
      engine.registerPack({
        tutorial(ctx, now, eventType) {
          customHit = { now, eventType, hasDest: Boolean(ctx.destination) };
        },
      });
      assert.equal(engine.playChime('tutorial'), true);
      assert.deepEqual(customHit, { now: 1.25, eventType: 'tutorial', hasDest: true });
    } finally {
      if (prevAudioCtx === undefined) delete globalThis.AudioContext;
      else globalThis.AudioContext = prevAudioCtx;
      if (prevWebkitCtx === undefined) delete globalThis.webkitAudioContext;
      else globalThis.webkitAudioContext = prevWebkitCtx;
    }
  });

  test('HybridLeaderboardStore syncs with remote conference API, sanitizes handles, and falls back locally when offline', async () => {
    assert.equal(sanitizePlayerLabel('  ParkCity_CIO!  '), 'ParkCity_CIO');
    assert.equal(sanitizePlayerLabel('exec@corp.com'), 'exec');
    assert.equal(sanitizePlayerLabel(''), 'CIO');

    const mem = new Map();
    const fakeStorage = {
      getItem: (k) => (mem.has(k) ? mem.get(k) : null),
      setItem: (k, v) => mem.set(k, String(v)),
      removeItem: (k) => mem.delete(k),
    };

    const remoteBoard = [];
    const onlineFetch = async (url, opts = {}) => {
      if (opts.method === 'POST') {
        const body = JSON.parse(opts.body);
        remoteBoard.push({ ...body, id: `srv_${remoteBoard.length + 1}` });
        remoteBoard.sort((a, b) => b.finalValuation - a.finalValuation);
        return {
          ok: true,
          status: 201,
          json: async () => ({
            entry: remoteBoard[0],
            entries: remoteBoard,
            rank: 1,
            totalRuns: remoteBoard.length,
            isPersonalBest: true,
            savedToShared: true,
            mode: 'conference',
          }),
        };
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({ entries: remoteBoard, totalRuns: remoteBoard.length, mode: 'conference' }),
      };
    };

    const store = new HybridLeaderboardStore({ storage: fakeStorage, fetchImpl: onlineFetch });
    assert.equal(store.setPlayerLabel('SkiCISO'), 'SkiCISO');
    assert.equal(store.getRawHandle(), 'SkiCISO');

    const initList = await store.listTop(10);
    assert.equal(store.getMode(), 'conference');
    assert.equal(initList.length, 0);

    const sub = await store.submitRun({
      seed: 20260401,
      seedSource: 'random',
      outcome: 'victory',
      monthsSurvived: 12,
      finalValuation: 2_350_000,
      archetype: { id: 'wartime_legend', title: 'Wartime Legend' },
    });
    assert.equal(sub.savedToShared, true);
    assert.equal(sub.seedSource, 'random');
    assert.equal(sub.remoteReason, 'ok');
    assert.equal(sub.remoteError, null);
    assert.equal(sub.rank, 1);
    assert.equal(sub.entries[0].playerLabel, 'SkiCISO');

    // Custom seed stays local-only even when conference server is live
    const customSub = await store.submitRun({
      seed: 9999,
      seedSource: 'custom',
      outcome: 'victory',
      monthsSurvived: 12,
      finalValuation: 9_000_000,
    });
    assert.equal(customSub.savedToShared, false);
    assert.equal(customSub.seedSource, 'custom');
    assert.equal(customSub.remoteReason, 'custom_seed');
    assert.equal(customSub.remoteError, null);
    assert.equal(remoteBoard.length, 1);

    // Offline/static fallback (404 from static http.server) degrades seamlessly to local
    const offlineStore = new HybridLeaderboardStore({
      storage: fakeStorage,
      fetchImpl: async () => ({ ok: false, status: 404, json: async () => ({}) }),
    });
    const localList = await offlineStore.listTop(10);
    assert.equal(offlineStore.getMode(), 'local');
    assert.equal(localList.length, 2, 'offline fallback reads locally saved runs');
  });

  test('HybridLeaderboardStore reports remoteReason accurately and retryRemoteUpload avoids local duplicates', async () => {
    const mem = new Map();
    const fakeStorage = {
      getItem: (k) => (mem.has(k) ? mem.get(k) : null),
      setItem: (k, v) => mem.set(k, String(v)),
      removeItem: (k) => mem.delete(k),
    };

    const runSummary = {
      id: 'run_retry_1',
      seed: 77771234,
      seedSource: 'random',
      outcome: 'victory',
      monthsSurvived: 12,
      finalValuation: 1_900_000,
    };

    // 429 -> rate_limited
    const rateLimitedStore = new HybridLeaderboardStore({
      storage: fakeStorage,
      fetchImpl: async () => ({ ok: false, status: 429, json: async () => ({ error: 'busy' }) }),
    });
    const r429 = await rateLimitedStore.submitRun(runSummary);
    assert.equal(r429.savedToShared, false);
    assert.equal(r429.seedSource, 'random');
    assert.equal(r429.remoteReason, 'rate_limited');
    assert.ok(typeof r429.remoteError === 'string' && r429.remoteError.length > 0);
    assert.equal((await rateLimitedStore.listLocalTop(10)).length, 1);

    // 500 -> server_error
    const serverErrStore = new HybridLeaderboardStore({
      storage: fakeStorage,
      fetchImpl: async () => ({ ok: false, status: 500, json: async () => ({ error: 'boom' }) }),
    });
    const r500 = await serverErrStore.retryRemoteUpload(runSummary);
    assert.equal(r500.savedToShared, false);
    assert.equal(r500.remoteReason, 'server_error');
    assert.ok(typeof r500.remoteError === 'string' && r500.remoteError.length > 0);
    assert.equal((await serverErrStore.listLocalTop(10)).length, 1, 'retry must not duplicate local entries');

    // Network failure -> offline
    const offlineStore = new HybridLeaderboardStore({
      storage: fakeStorage,
      fetchImpl: async () => { throw new Error('network down'); },
    });
    const rOff = await offlineStore.retryRemoteUpload(runSummary);
    assert.equal(rOff.savedToShared, false);
    assert.equal(rOff.remoteReason, 'offline');
    assert.ok(typeof rOff.remoteError === 'string' && rOff.remoteError.length > 0);
    assert.equal((await offlineStore.listLocalTop(10)).length, 1, 'retry must not duplicate local entries');

    // Subsequent retry succeeds -> ok, remote saved, still only 1 local entry!
    let postCalls = 0;
    const recoveredStore = new HybridLeaderboardStore({
      storage: fakeStorage,
      fetchImpl: async (_url, opts = {}) => {
        if (opts.method === 'POST') postCalls += 1;
        return {
          ok: true,
          status: 201,
          json: async () => ({
            entry: runSummary,
            entries: [runSummary],
            rank: 1,
            totalRuns: 1,
            isPersonalBest: true,
            savedToShared: true,
          }),
        };
      },
    });
    const rOk = await recoveredStore.retryRemoteUpload(runSummary);
    assert.equal(postCalls, 1);
    assert.equal(rOk.savedToShared, true);
    assert.equal(rOk.seedSource, 'random');
    assert.equal(rOk.remoteReason, 'ok');
    assert.equal(rOk.remoteError, null);
    assert.equal(rOk.rank, 1);
    assert.equal(rOk.totalRuns, 1);
    assert.equal(rOk.mode, 'conference');
    assert.equal((await recoveredStore.listLocalTop(10)).length, 1, 'successful retry must not duplicate local entries');
  });
});

describe('AudioEngine synchronized 3-stem adaptive music', () => {
  function makeFakeAudioContextClass({ callbackDecode = false } = {}) {
    const instances = [];

    class FakeMusicAudioContext {
      constructor() {
        this.state = 'suspended';
        this.currentTime = 2.0;
        this.destination = { kind: 'destination' };
        this.resumeCalls = 0;
        this.oscillators = [];
        this.sources = [];
        this.gains = [];
        this.decodedCalls = 0;
        instances.push(this);
      }
      resume() {
        this.resumeCalls += 1;
        this.state = 'running';
        return Promise.resolve();
      }
      decodeAudioData(buf, ok, fail) {
        this.decodedCalls += 1;
        const decoded = { id: `buf_${this.decodedCalls}`, byteLength: buf.byteLength };
        if (callbackDecode) {
          setTimeout(() => ok(decoded), 0);
          return undefined;
        }
        return Promise.resolve(decoded);
      }
      createBufferSource() {
        const src = {
          buffer: null,
          loop: false,
          connectedTo: null,
          startedAt: null,
          connect(node) {
            this.connectedTo = node;
          },
          start(at) {
            this.startedAt = at;
          },
          disconnect() {},
        };
        this.sources.push(src);
        return src;
      }
      createOscillator() {
        const osc = {
          type: 'sine',
          connectedTo: null,
          frequency: { setValueAtTime() {} },
          connect(node) {
            this.connectedTo = node;
          },
          start() {},
          stop() {},
        };
        this.oscillators.push(osc);
        return osc;
      }
      createGain() {
        const node = {
          connectedTo: null,
          events: [],
          gain: {
            value: 1,
            cancelScheduledValues(at) {
              node.events.push({ kind: 'cancel', at });
            },
            setValueAtTime(v, at) {
              node.events.push({ kind: 'set', v, at });
            },
            linearRampToValueAtTime(v, at) {
              node.events.push({ kind: 'linear', v, at });
            },
            exponentialRampToValueAtTime(v, at) {
              node.events.push({ kind: 'exp', v, at });
            },
          },
          connect(target) {
            this.connectedTo = target;
          },
          disconnect() {},
        };
        this.gains.push(node);
        return node;
      }
    }

    return { FakeMusicAudioContext, instances };
  }

  function makeMemoryStorage() {
    const map = new Map();
    return {
      map,
      getItem: (k) => (map.has(k) ? map.get(k) : null),
      setItem: (k, v) => map.set(k, String(v)),
    };
  }

  function makeOkFetch() {
    const urls = [];
    const fetchImpl = async (url) => {
      urls.push(url);
      return {
        ok: true,
        status: 200,
        arrayBuffer: async () => new ArrayBuffer(16),
      };
    };
    return { fetchImpl, urls };
  }

  test('music mute persists independently of SFX mute and handles storage failures', () => {
    const storage = makeMemoryStorage();
    const engine = createAudioEngine({ storage });
    assert.deepEqual(MUSIC_MODES, ['calm', 'surge', 'crisis']);
    assert.equal(engine.isMuted(), false);
    assert.equal(engine.isMusicMuted(), false);

    // Muting music does NOT mute SFX
    assert.equal(engine.toggleMusicMuted(), true);
    assert.equal(engine.isMusicMuted(), true);
    assert.equal(engine.isMuted(), false);
    assert.equal(storage.map.get(DEFAULT_MUSIC_STORAGE_KEY), 'true');
    assert.equal(storage.map.get(DEFAULT_AUDIO_STORAGE_KEY), undefined);

    // Muting SFX does NOT affect music mute
    assert.equal(engine.toggleMuted(), true);
    assert.equal(engine.isMuted(), true);
    assert.equal(engine.isMusicMuted(), true);
    assert.equal(storage.map.get(DEFAULT_AUDIO_STORAGE_KEY), 'true');

    // Reloaded engine reads both persisted keys independently
    const reloaded = createAudioEngine({ storage });
    assert.equal(reloaded.isMuted(), true);
    assert.equal(reloaded.isMusicMuted(), true);

    reloaded.setMusicMuted(false);
    assert.equal(reloaded.isMusicMuted(), false);
    assert.equal(reloaded.isMuted(), true);

    // Quota/private-mode storage throwing never crashes
    const brokenStorage = {
      getItem: () => { throw new Error('denied'); },
      setItem: () => { throw new Error('quota'); },
    };
    const safeEngine = createAudioEngine({ storage: brokenStorage });
    assert.equal(safeEngine.isMusicMuted(), false);
    assert.equal(safeEngine.setMusicMuted(true), true);
    assert.equal(safeEngine.isMusicMuted(), true);
  });

  test('unlock() loads 3 stems once, starts them in lockstep with desired mode, and crossfades cleanly', async () => {
    const storage = makeMemoryStorage();
    const { FakeMusicAudioContext, instances } = makeFakeAudioContextClass();
    const { fetchImpl, urls } = makeOkFetch();

    const engine = createAudioEngine({
      storage,
      AudioContextClass: FakeMusicAudioContext,
      fetchImpl,
    });

    // Mode tracking before unlock + invalid mode ignored safely
    assert.equal(engine.getMusicMode(), 'calm');
    assert.equal(engine.setMusicMode('invalid_mode'), 'calm');
    assert.equal(engine.setMusicMode('surge'), 'surge');

    // Repeated unlock() calls share a single in-flight fetch promise (no double-fetch)
    const p1 = engine.unlock();
    const p2 = engine.unlock();
    assert.equal(p1, p2);
    const started = await p1;
    assert.equal(started, true);
    assert.equal(urls.length, 3);
    assert.deepEqual(urls, [
      './assets/bgm-calm.m4a',
      './assets/bgm-surge.m4a',
      './assets/bgm-crisis.m4a',
    ]);

    const ctx = instances[0];
    assert.equal(ctx.sources.length, 3);
    const startTimes = ctx.sources.map((s) => s.startedAt);
    assert.equal(new Set(startTimes).size, 1, 'all 3 stems must start at the exact same timestamp');
    assert.ok(startTimes[0] >= ctx.currentTime);
    for (const src of ctx.sources) {
      assert.equal(src.loop, true);
      assert.ok(src.buffer);
    }

    // Graph routing: source -> stemGain -> musicMasterGain -> destination
    const masterGain = ctx.gains[0];
    const [calmGain, surgeGain, crisisGain] = ctx.gains.slice(1);
    assert.equal(masterGain.connectedTo, ctx.destination);
    assert.equal(masterGain.gain.value, MUSIC_MASTER_GAIN);
    for (let i = 0; i < 3; i += 1) {
      assert.equal(ctx.sources[i].connectedTo, ctx.gains[i + 1]);
      assert.equal(ctx.gains[i + 1].connectedTo, masterGain);
    }
    // Initial gains reflect 'surge' selected before unlock completed
    assert.equal(calmGain.gain.value, 0);
    assert.equal(surgeGain.gain.value, 1);
    assert.equal(crisisGain.gain.value, 0);

    // Repeated unlock() after start never re-fetches
    await engine.unlock();
    assert.equal(urls.length, 3);

    // Entering 'crisis' uses 0.5s crossfade anchored with cancel + setValueAtTime
    ctx.currentTime = 10.0;
    const beforeCrisisLen = crisisGain.events.length;
    engine.setMusicMode('crisis');
    const crisisEvents = crisisGain.events.slice(beforeCrisisLen);
    assert.equal(crisisEvents[0].kind, 'cancel');
    assert.equal(crisisEvents[0].at, 10.0);
    assert.equal(crisisEvents[1].kind, 'set');
    assert.equal(crisisEvents[1].at, 10.0);
    assert.equal(crisisEvents[2].kind, 'linear');
    assert.equal(crisisEvents[2].v, 1);
    assert.equal(crisisEvents[2].at, 10.5);
    const surgeToCrisis = surgeGain.events.slice(-1)[0];
    assert.equal(surgeToCrisis.kind, 'linear');
    assert.equal(surgeToCrisis.v, 0);
    assert.equal(surgeToCrisis.at, 10.5);

    // No-op when setting same mode again
    const crisisEventCount = crisisGain.events.length;
    engine.setMusicMode('crisis');
    assert.equal(crisisGain.events.length, crisisEventCount);

    // Cooling down from 'crisis' -> 'calm' uses 1.8s crossfade
    ctx.currentTime = 20.0;
    engine.setMusicMode('calm');
    const calmUp = calmGain.events.slice(-1)[0];
    const crisisDown = crisisGain.events.slice(-1)[0];
    assert.equal(calmUp.v, 1);
    assert.equal(calmUp.at, 21.8);
    assert.equal(crisisDown.v, 0);
    assert.equal(crisisDown.at, 21.8);

    // Switching 'calm' -> 'surge' uses 1.8s crossfade
    ctx.currentTime = 30.0;
    engine.setMusicMode('surge');
    assert.equal(surgeGain.events.slice(-1)[0].v, 1);
    assert.equal(surgeGain.events.slice(-1)[0].at, 31.8);
    assert.equal(calmGain.events.slice(-1)[0].v, 0);
    assert.equal(calmGain.events.slice(-1)[0].at, 31.8);

    // Music mute ramps master gain over 0.25s without affecting SFX
    ctx.currentTime = 40.0;
    const beforeMuteLen = masterGain.events.length;
    engine.setMusicMuted(true);
    const muteEvents = masterGain.events.slice(beforeMuteLen);
    assert.equal(muteEvents[0].kind, 'cancel');
    assert.equal(muteEvents[1].kind, 'set');
    assert.equal(muteEvents[2].kind, 'linear');
    assert.equal(muteEvents[2].v, 0);
    assert.equal(muteEvents[2].at, 40.25);

    // Unmuting ramps master gain back to MUSIC_MASTER_GAIN over 0.25s
    ctx.currentTime = 41.0;
    engine.setMusicMuted(false);
    const unmuteRamp = masterGain.events.slice(-1)[0];
    assert.equal(unmuteRamp.kind, 'linear');
    assert.equal(unmuteRamp.v, MUSIC_MASTER_GAIN);
    assert.equal(unmuteRamp.at, 41.25);
  });

  test('unlock() supports legacy callback-style decodeAudioData', async () => {
    const { FakeMusicAudioContext, instances } = makeFakeAudioContextClass({ callbackDecode: true });
    const { fetchImpl } = makeOkFetch();
    const engine = createAudioEngine({
      storage: null,
      AudioContextClass: FakeMusicAudioContext,
      fetchImpl,
    });
    const ok = await engine.unlock();
    assert.equal(ok, true);
    assert.equal(instances[0].sources.length, 3);
    assert.equal(new Set(instances[0].sources.map((s) => s.startedAt)).size, 1);
  });

  test('missing/failing fetch degrades silently without breaking SFX and respects retry backoff & cap', async () => {
    const { FakeMusicAudioContext, instances } = makeFakeAudioContextClass();

    // Missing fetch
    const noFetchEngine = createAudioEngine({
      storage: null,
      AudioContextClass: FakeMusicAudioContext,
      fetchImpl: null,
    });
    assert.equal(await noFetchEngine.unlock(), false);
    assert.equal(noFetchEngine.playChime('select'), true);
    assert.equal(instances[0].oscillators.length, 1);

    // Rejecting / non-OK fetch respects backoff (2s) and succeeds after backoff elapses
    let now = 10_000;
    let shouldFail = true;
    let fetchCalls = 0;
    const flakyFetch = async () => {
      fetchCalls += 1;
      if (shouldFail) throw new Error('network down');
      return { ok: true, status: 200, arrayBuffer: async () => new ArrayBuffer(8) };
    };
    const flakyEngine = createAudioEngine({
      storage: null,
      AudioContextClass: FakeMusicAudioContext,
      fetchImpl: flakyFetch,
      nowFn: () => now,
    });
    assert.equal(await flakyEngine.unlock(), false);
    assert.equal(fetchCalls, 3, 'attempt 1 fetches 3 stems');
    assert.equal(flakyEngine.playChime('select'), true);

    // Immediate retry before backoff window MUST NOT re-fetch
    shouldFail = false;
    assert.equal(await flakyEngine.unlock(), false);
    assert.equal(fetchCalls, 3, 'no retry allowed before backoff expires');

    // Recovery succeeds cleanly once backoff elapses
    now += MUSIC_RETRY_BACKOFF_MS[0];
    assert.equal(await flakyEngine.unlock(), true);
    assert.equal(fetchCalls, 6);
    assert.equal(instances[1].sources.length, 3);

    // Hard retry cap at MUSIC_MAX_RETRIES (3 attempts) with 2s / 6s backoff
    let capNow = 0;
    let capFetches = 0;
    const alwaysFail = async () => {
      capFetches += 1;
      throw new Error('wifi offline');
    };
    const cappedEngine = createAudioEngine({
      storage: null,
      AudioContextClass: FakeMusicAudioContext,
      fetchImpl: alwaysFail,
      nowFn: () => capNow,
    });
    assert.equal(MUSIC_MAX_RETRIES, 3);
    assert.equal(await cappedEngine.unlock(), false); // attempt 1
    assert.equal(capFetches, 3);
    capNow += 1999;
    assert.equal(await cappedEngine.unlock(), false); // still backed off
    assert.equal(capFetches, 3);
    capNow += 1; // 2000ms
    assert.equal(await cappedEngine.unlock(), false); // attempt 2
    assert.equal(capFetches, 6);
    capNow += 5999;
    assert.equal(await cappedEngine.unlock(), false); // still backed off
    assert.equal(capFetches, 6);
    capNow += 1; // +6000ms
    assert.equal(await cappedEngine.unlock(), false); // attempt 3 (final)
    assert.equal(capFetches, 9);
    capNow += 60_000;
    assert.equal(await cappedEngine.unlock(), false); // capped permanently
    assert.equal(capFetches, 9, 'must never issue a 4th attempt after 3 failures');
  });

  test('unlock() defers music stem fetch while muted and loads once unmuted', async () => {
    const { FakeMusicAudioContext, instances } = makeFakeAudioContextClass();
    const { fetchImpl, urls } = makeOkFetch();

    const engine = createAudioEngine({
      storage: null,
      musicMuted: true,
      AudioContextClass: FakeMusicAudioContext,
      fetchImpl,
    });
    assert.equal(await engine.unlock(), false);
    assert.equal(urls.length, 0, 'must not fetch .m4a stems while music is muted');

    // Unmuting after unlock triggers stem loading cleanly
    engine.setMusicMuted(false);
    await new Promise((resolve) => setTimeout(resolve, 10));
    assert.equal(urls.length, 3, 'unmuting after unlock must fetch all 3 stems');
    assert.equal(instances[0].sources.length, 3);
  });

  test('AudioEngine resumes iPad Safari interrupted AudioContext on unlock, playChime, and visibilitychange', () => {
    const listeners = {};
    const fakeDoc = {
      hidden: false,
      addEventListener(type, fn) {
        listeners[type] = fn;
      },
    };

    const { FakeMusicAudioContext, instances } = makeFakeAudioContextClass();
    const engine = createAudioEngine({
      storage: null,
      musicMuted: true,
      AudioContextClass: FakeMusicAudioContext,
      doc: fakeDoc,
    });

    // unlock() creates ctx (suspended -> resumed)
    engine.unlock();
    const ctx = instances[0];
    assert.equal(ctx.resumeCalls, 1);

    // Simulate iPad Safari interrupting context -> unlock() resumes
    ctx.state = 'interrupted';
    engine.unlock();
    assert.equal(ctx.resumeCalls, 2);

    // Interrupted again -> playChime() resumes
    ctx.state = 'interrupted';
    assert.equal(engine.playChime('select'), true);
    assert.equal(ctx.resumeCalls, 3);

    // visibilitychange while hidden does NOT resume
    ctx.state = 'interrupted';
    fakeDoc.hidden = true;
    listeners.visibilitychange();
    assert.equal(ctx.resumeCalls, 3);

    // visibilitychange returning to foreground DOES resume
    fakeDoc.hidden = false;
    listeners.visibilitychange();
    assert.equal(ctx.resumeCalls, 4);
  });

  test('static-only host 404/501 falls back to local_only without error, SPEND_KEYS keeps agentSetup and hrShocks, and hidden tab suspends running AudioContext', async () => {
    const makeStoreWithStatus = (status) => {
      const mem = new Map();
      const storage = {
        getItem: (k) => (mem.has(k) ? mem.get(k) : null),
        setItem: (k, v) => mem.set(k, String(v)),
        removeItem: (k) => mem.delete(k),
      };
      return new HybridLeaderboardStore({
        storage,
        fetchImpl: async () => ({ ok: false, status, json: async () => ({}) }),
      });
    };

    const runSummary = {
      id: 'run_static_1',
      seed: 12345,
      seedSource: 'random',
      outcome: 'victory',
      monthsSurvived: 12,
      finalValuation: 2_100_000,
      spendBreakdown: {
        revenue: 500_000,
        agentSetup: 40_000,
        agentCompute: 12_000,
        hrShocks: 18_000,
        hrFees: 5_000,
      },
    };

    for (const status of [404, 405, 501]) {
      const store = makeStoreWithStatus(status);
      const res = await store.submitRun(runSummary);
      assert.equal(res.savedToShared, false);
      assert.equal(res.remoteReason, 'local_only');
      assert.equal(res.remoteError, null);
      assert.equal(res.entry.spendBreakdown.agentSetup, 40_000);
      assert.equal(res.entry.spendBreakdown.hrShocks, 18_000);
    }

    // In conference mode, 404/501 remain server_error so real regressions are still surfaced
    const confStore = makeStoreWithStatus(501);
    confStore._mode = 'conference';
    const confRes = await confStore.submitRun(runSummary);
    assert.equal(confRes.remoteReason, 'server_error');
    assert.ok(typeof confRes.remoteError === 'string' && confRes.remoteError.length > 0);

    // Hidden tab suspends a running AudioContext; returning visible resumes it
    const listeners = {};
    const fakeDoc = {
      hidden: false,
      addEventListener(type, fn) {
        listeners[type] = fn;
      },
    };
    let suspendCalls = 0;
    let resumeCalls = 0;
    class SuspendableAudioContext {
      constructor() {
        this.state = 'running';
        this.currentTime = 0;
        this.destination = { kind: 'destination' };
      }
      suspend() {
        suspendCalls += 1;
        this.state = 'suspended';
        return Promise.resolve();
      }
      resume() {
        resumeCalls += 1;
        this.state = 'running';
        return Promise.resolve();
      }
    }
    const audio = createAudioEngine({
      storage: null,
      musicMuted: true,
      AudioContextClass: SuspendableAudioContext,
      doc: fakeDoc,
    });
    audio.unlock();
    assert.equal(suspendCalls, 0);

    fakeDoc.hidden = true;
    listeners.visibilitychange();
    assert.equal(suspendCalls, 1);

    fakeDoc.hidden = false;
    listeners.visibilitychange();
    assert.equal(resumeCalls, 1);
  });
});
