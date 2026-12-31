/**
 * Web Audio API Synthesized Chimes + Synchronized 3-Stem Adaptive Music Player
 *
 * Implements the AudioEngine contract from docs/CONTRACTS.md:
 *   - AUDIO_EVENTS, MUSIC_MODES
 *   - playChime(eventType)
 *   - setMuted(muted), isMuted(), toggleMuted()             // SFX chimes only
 *   - setMusicMuted(muted), isMusicMuted(), toggleMusicMuted() // BGM stems only
 *   - setMusicMode(mode), getMusicMode()
 *   - unlock()
 *   - registerPack(customHandlers)  // optional hook for future SFX packs
 */

export const AUDIO_EVENTS = [
  'select',
  'dispatch',
  'buy',
  'toggle',
  'alert',
  'blue_option',
  'cleared',
  'quarter',
  'tutorial',
  'victory',
  'defeat',
];

export const MUSIC_MODES = ['calm', 'surge', 'crisis'];

export const DEFAULT_AUDIO_STORAGE_KEY = 'machine_speed_muted_v1';
export const DEFAULT_MUSIC_STORAGE_KEY = 'machine_speed_music_muted_v1';

export const MUSIC_MASTER_GAIN = 0.3;
export const MUSIC_MAX_RETRIES = 3;
export const MUSIC_RETRY_BACKOFF_MS = [2000, 6000, 15000];
const MUSIC_MUTE_FADE_SEC = 0.25;
const MUSIC_CRISIS_FADE_SEC = 0.5;
const MUSIC_STANDARD_FADE_SEC = 1.8;
const MUSIC_START_LOOKAHEAD_SEC = 0.02;

const MUSIC_STEM_URLS = {
  calm: './assets/bgm-calm.m4a',
  surge: './assets/bgm-surge.m4a',
  crisis: './assets/bgm-crisis.m4a',
};

const DEFAULT_RECIPES = {
  select: [{ freq: 523.25, dur: 0.055, gain: 0.055, type: 'sine', delay: 0 }],
  dispatch: [
    { freq: 440.0, dur: 0.06, gain: 0.06, type: 'triangle', delay: 0 },
    { freq: 659.25, dur: 0.08, gain: 0.06, type: 'triangle', delay: 0.05 },
  ],
  buy: [
    { freq: 523.25, dur: 0.07, gain: 0.065, type: 'sine', delay: 0 },
    { freq: 659.25, dur: 0.07, gain: 0.065, type: 'sine', delay: 0.06 },
    { freq: 783.99, dur: 0.14, gain: 0.07, type: 'sine', delay: 0.12 },
  ],
  toggle: [
    { freq: 392.0, dur: 0.05, gain: 0.05, type: 'triangle', delay: 0 },
    { freq: 523.25, dur: 0.05, gain: 0.04, type: 'triangle', delay: 0.035 },
  ],
  alert: [
    { freq: 329.63, dur: 0.12, gain: 0.065, type: 'triangle', delay: 0 },
    { freq: 293.66, dur: 0.18, gain: 0.07, type: 'triangle', delay: 0.13 },
  ],
  blue_option: [
    { freq: 587.33, dur: 0.08, gain: 0.065, type: 'sine', delay: 0 },
    { freq: 880.0, dur: 0.1, gain: 0.07, type: 'sine', delay: 0.07 },
    { freq: 1174.66, dur: 0.22, gain: 0.06, type: 'sine', delay: 0.15 },
  ],
  cleared: [
    { freq: 523.25, dur: 0.08, gain: 0.06, type: 'sine', delay: 0 },
    { freq: 783.99, dur: 0.16, gain: 0.065, type: 'sine', delay: 0.08 },
  ],
  quarter: [
    { freq: 523.25, dur: 0.1, gain: 0.06, type: 'triangle', delay: 0 },
    { freq: 659.25, dur: 0.1, gain: 0.06, type: 'triangle', delay: 0.085 },
    { freq: 783.99, dur: 0.12, gain: 0.065, type: 'sine', delay: 0.17 },
    { freq: 1046.5, dur: 0.3, gain: 0.07, type: 'sine', delay: 0.26 },
  ],
  tutorial: [
    { freq: 659.25, dur: 0.09, gain: 0.052, type: 'sine', delay: 0 },
    { freq: 880.0, dur: 0.16, gain: 0.055, type: 'sine', delay: 0.085 },
  ],
  victory: [
    { freq: 523.25, dur: 0.1, gain: 0.065, type: 'sine', delay: 0 },
    { freq: 659.25, dur: 0.1, gain: 0.065, type: 'sine', delay: 0.09 },
    { freq: 783.99, dur: 0.12, gain: 0.07, type: 'sine', delay: 0.18 },
    { freq: 1046.5, dur: 0.34, gain: 0.075, type: 'sine', delay: 0.28 },
  ],
  defeat: [
    { freq: 293.66, dur: 0.18, gain: 0.065, type: 'triangle', delay: 0 },
    { freq: 246.94, dur: 0.2, gain: 0.065, type: 'triangle', delay: 0.17 },
    { freq: 196.0, dur: 0.36, gain: 0.06, type: 'sine', delay: 0.36 },
  ],
};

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

export class AudioEngine {
  /**
   * @param {{
   *   storageKey?: string,
   *   musicStorageKey?: string,
   *   storage?: Storage|null,
   *   muted?: boolean,
   *   musicMuted?: boolean,
   *   musicMode?: string,
   *   fetchImpl?: Function|null,
   *   decodeAudioData?: Function|null,
   *   AudioContextClass?: Function|null,
   *   nowFn?: Function,
   *   doc?: Document|null,
   * }} [options]
   */
  constructor({
    storageKey = DEFAULT_AUDIO_STORAGE_KEY,
    musicStorageKey = DEFAULT_MUSIC_STORAGE_KEY,
    storage = undefined,
    muted = undefined,
    musicMuted = undefined,
    musicMode = 'calm',
    fetchImpl = undefined,
    decodeAudioData = undefined,
    AudioContextClass = undefined,
    nowFn = undefined,
    doc = undefined,
  } = {}) {
    this.storageKey = storageKey;
    this.musicStorageKey = musicStorageKey;
    this._storage = getSafeStorage(storage);
    this._muted = typeof muted === 'boolean' ? muted : this._readBool(this.storageKey);
    this._musicMuted = typeof musicMuted === 'boolean' ? musicMuted : this._readBool(this.musicStorageKey);
    this._musicMode = MUSIC_MODES.includes(musicMode) ? musicMode : 'calm';
    this._fetchImpl = fetchImpl;
    this._decodeAudioData = decodeAudioData;
    this._AudioContextClass = AudioContextClass;
    this._nowFn = typeof nowFn === 'function' ? nowFn : () => Date.now();
    this._doc = doc !== undefined ? doc : (typeof document !== 'undefined' ? document : null);
    this._ctx = null;
    this._unlocked = false;
    this._customHandlers = {};
    this._musicLoadPromise = null;
    this._musicStarted = false;
    this._musicLoadAttempts = 0;
    this._musicNextRetryAt = 0;
    this._musicMasterGain = null;
    this._stemGains = null;
    this._stemSources = null;
    this._visibilityListenerBound = false;
    this._onVisibilityChange = () => this._handleVisibilityChange();
    this._bindVisibilityListener();
  }

  _bindVisibilityListener() {
    if (this._visibilityListenerBound) return;
    if (this._doc && typeof this._doc.addEventListener === 'function') {
      this._doc.addEventListener('visibilitychange', this._onVisibilityChange);
      this._visibilityListenerBound = true;
    }
  }

  _handleVisibilityChange() {
    const ctx = this._ctx;
    if (!ctx) return;
    if (this._doc && this._doc.hidden) {
      if (ctx.state === 'running' && typeof ctx.suspend === 'function') {
        try {
          const res = ctx.suspend();
          if (res && typeof res.catch === 'function') res.catch(() => {});
        } catch {
          // ignore suspend errors in partial/stub AudioContext implementations
        }
      }
      return;
    }
    const audioActive = !this._muted || (!this._musicMuted && this._musicStarted);
    if (audioActive && (ctx.state === 'suspended' || ctx.state === 'interrupted')) {
      this._resumeIfNeeded(ctx);
    }
  }

  _resumeIfNeeded(ctx) {
    if (!ctx || (ctx.state !== 'suspended' && ctx.state !== 'interrupted')) return false;
    if (typeof ctx.resume !== 'function') return false;
    try {
      const res = ctx.resume();
      if (res && typeof res.catch === 'function') res.catch(() => {});
      return true;
    } catch {
      return false;
    }
  }

  _readBool(key) {
    if (!this._storage) return false;
    try {
      return this._storage.getItem(key) === 'true';
    } catch {
      return false;
    }
  }

  _writeBool(key, value) {
    if (!this._storage) return;
    try {
      this._storage.setItem(key, value ? 'true' : 'false');
    } catch {
      // ignore storage errors
    }
  }

  /**
   * Register custom SFX/chime handlers keyed by eventType.
   * Each handler receives (ctx, now, eventType).
   * @param {Record<string, Function>} customHandlers
   */
  registerPack(customHandlers) {
    if (customHandlers && typeof customHandlers === 'object') {
      this._customHandlers = { ...this._customHandlers, ...customHandlers };
    }
  }

  isMuted() {
    return this._muted;
  }

  setMuted(muted) {
    this._muted = Boolean(muted);
    this._writeBool(this.storageKey, this._muted);
    return this._muted;
  }

  toggleMuted() {
    return this.setMuted(!this._muted);
  }

  isMusicMuted() {
    return this._musicMuted;
  }

  setMusicMuted(muted) {
    const prevMuted = this._musicMuted;
    this._musicMuted = Boolean(muted);
    this._writeBool(this.musicStorageKey, this._musicMuted);

    if (this._musicMasterGain && this._ctx) {
      if (!this._musicMuted) {
        this._resumeIfNeeded(this._ctx);
      }
      const target = this._musicMuted ? 0 : MUSIC_MASTER_GAIN;
      const fallbackCurrent = prevMuted ? 0 : MUSIC_MASTER_GAIN;
      this._rampGain(this._musicMasterGain, fallbackCurrent, target, MUSIC_MUTE_FADE_SEC);
    } else if (!this._musicMuted && !this._musicStarted && this._unlocked && this._ctx) {
      this._resumeIfNeeded(this._ctx);
      this._loadAndStartMusic(this._ctx);
    }

    return this._musicMuted;
  }

  toggleMusicMuted() {
    return this.setMusicMuted(!this._musicMuted);
  }

  getMusicMode() {
    return this._musicMode;
  }

  /**
   * Switch active adaptive music stem ('calm' | 'surge' | 'crisis').
   * Smoothly crossfades once stems are started; remembers desired mode before unlock.
   * @param {string} mode
   * @returns {string}
   */
  setMusicMode(mode) {
    if (typeof mode !== 'string' || !MUSIC_MODES.includes(mode)) {
      return this._musicMode;
    }
    if (mode === this._musicMode) {
      return this._musicMode;
    }

    const prevMode = this._musicMode;
    this._musicMode = mode;

    if (this._musicStarted && this._ctx && this._stemGains) {
      const fadeSec = mode === 'crisis' ? MUSIC_CRISIS_FADE_SEC : MUSIC_STANDARD_FADE_SEC;
      for (const stem of MUSIC_MODES) {
        const gainNode = this._stemGains[stem];
        if (!gainNode) continue;
        const fallbackCurrent = stem === prevMode ? 1 : 0;
        const target = stem === mode ? 1 : 0;
        this._rampGain(gainNode, fallbackCurrent, target, fadeSec);
      }
    }

    return this._musicMode;
  }

  _rampGain(gainNode, fallbackCurrent, target, durationSec) {
    const param = gainNode && gainNode.gain;
    if (!param) return;
    const now = typeof this._ctx.currentTime === 'number' ? this._ctx.currentTime : 0;
    const currentVal =
      typeof param.value === 'number' && Number.isFinite(param.value) ? param.value : fallbackCurrent;
    try {
      if (typeof param.cancelScheduledValues === 'function') {
        param.cancelScheduledValues(now);
      }
      if (typeof param.setValueAtTime === 'function') {
        param.setValueAtTime(currentVal, now);
      }
      if (typeof param.linearRampToValueAtTime === 'function') {
        param.linearRampToValueAtTime(target, now + durationSec);
      }
    } catch {
      // ignore scheduling errors in partial/stub AudioContext implementations
    }
  }

  _ensureContext() {
    this._bindVisibilityListener();
    if (this._ctx) return this._ctx;
    try {
      const AudioCtx =
        this._AudioContextClass !== undefined
          ? this._AudioContextClass
          : typeof globalThis !== 'undefined'
            ? globalThis.AudioContext || globalThis.webkitAudioContext
            : null;
      if (!AudioCtx) return null;
      this._ctx = new AudioCtx();
      return this._ctx;
    } catch {
      return null;
    }
  }

  _resolveFetch() {
    if (this._fetchImpl !== undefined) {
      return typeof this._fetchImpl === 'function' ? this._fetchImpl : null;
    }
    if (typeof globalThis !== 'undefined' && typeof globalThis.fetch === 'function') {
      return globalThis.fetch.bind(globalThis);
    }
    return null;
  }

  _decodeBuffer(ctx, arrayBuffer) {
    if (typeof this._decodeAudioData === 'function') {
      return Promise.resolve().then(() => this._decodeAudioData(ctx, arrayBuffer));
    }
    if (typeof ctx.decodeAudioData !== 'function') {
      return Promise.reject(new Error('decodeAudioData unavailable'));
    }
    return new Promise((resolve, reject) => {
      let settled = false;
      const ok = (decoded) => {
        if (!settled) {
          settled = true;
          resolve(decoded);
        }
      };
      const fail = (err) => {
        if (!settled) {
          settled = true;
          reject(err);
        }
      };
      try {
        const maybePromise = ctx.decodeAudioData(arrayBuffer, ok, fail);
        if (maybePromise && typeof maybePromise.then === 'function') {
          maybePromise.then(ok, fail);
        }
      } catch (err) {
        fail(err);
      }
    });
  }

  _loadAndStartMusic(ctx) {
    if (this._musicStarted) return Promise.resolve(true);
    if (this._musicLoadPromise) return this._musicLoadPromise;
    if (this._musicLoadAttempts >= MUSIC_MAX_RETRIES) return Promise.resolve(false);
    if (this._nowFn() < this._musicNextRetryAt) return Promise.resolve(false);

    const fetchFn = this._resolveFetch();
    const hasDecoder =
      typeof this._decodeAudioData === 'function' || typeof ctx.decodeAudioData === 'function';
    if (
      !fetchFn ||
      !hasDecoder ||
      typeof ctx.createBufferSource !== 'function' ||
      typeof ctx.createGain !== 'function'
    ) {
      return Promise.resolve(false);
    }

    const attemptNumber = this._musicLoadAttempts + 1;
    this._musicLoadAttempts = attemptNumber;

    const loadPromise = (async () => {
      const entries = await Promise.all(
        MUSIC_MODES.map(async (mode) => {
          const res = await fetchFn(MUSIC_STEM_URLS[mode]);
          if (!res || !res.ok || typeof res.arrayBuffer !== 'function') {
            throw new Error(`Failed to fetch music stem: ${mode}`);
          }
          const arrayBuffer = await res.arrayBuffer();
          const decoded = await this._decodeBuffer(ctx, arrayBuffer);
          if (!decoded) {
            throw new Error(`Failed to decode music stem: ${mode}`);
          }
          return [mode, decoded];
        }),
      );

      const buffers = Object.fromEntries(entries);
      const now = typeof ctx.currentTime === 'number' ? ctx.currentTime : 0;
      const startTime = now + MUSIC_START_LOOKAHEAD_SEC;

      const musicMasterGain = ctx.createGain();
      const initMaster = this._musicMuted ? 0 : MUSIC_MASTER_GAIN;
      this._initGainParam(musicMasterGain, initMaster, startTime);

      const stemGains = {};
      const stemSources = {};
      const createdNodes = [musicMasterGain];

      try {
        for (const mode of MUSIC_MODES) {
          const source = ctx.createBufferSource();
          source.buffer = buffers[mode];
          source.loop = true;

          const gainNode = ctx.createGain();
          const initGain = mode === this._musicMode ? 1 : 0;
          this._initGainParam(gainNode, initGain, startTime);

          source.connect(gainNode);
          gainNode.connect(musicMasterGain);

          stemSources[mode] = source;
          stemGains[mode] = gainNode;
          createdNodes.push(source, gainNode);
        }

        musicMasterGain.connect(ctx.destination);

        // Start all 3 stems at the exact same timestamp for bar-for-bar lockstep playback
        for (const mode of MUSIC_MODES) {
          stemSources[mode].start(startTime);
        }

        this._musicMasterGain = musicMasterGain;
        this._stemGains = stemGains;
        this._stemSources = stemSources;
        this._musicStarted = true;
        this._musicLoadAttempts = 0;
        this._musicNextRetryAt = 0;
        return true;
      } catch (err) {
        for (const node of createdNodes) {
          try {
            if (typeof node.disconnect === 'function') node.disconnect();
          } catch {
            // ignore cleanup errors
          }
        }
        throw err;
      }
    })().catch(() => {
      this._musicLoadPromise = null;
      const delayIdx = Math.min(MUSIC_RETRY_BACKOFF_MS.length - 1, Math.max(0, attemptNumber - 1));
      this._musicNextRetryAt =
        attemptNumber >= MUSIC_MAX_RETRIES
          ? Infinity
          : this._nowFn() + MUSIC_RETRY_BACKOFF_MS[delayIdx];
      return false;
    });

    this._musicLoadPromise = loadPromise;
    return loadPromise;
  }

  _initGainParam(gainNode, value, startTime) {
    const param = gainNode && gainNode.gain;
    if (!param) return;
    try {
      param.value = value;
    } catch {
      // ignore read-only gain properties
    }
    try {
      if (typeof param.setValueAtTime === 'function') {
        param.setValueAtTime(value, startTime);
      }
    } catch {
      // ignore scheduling errors
    }
  }

  /**
   * Lazily create/resume AudioContext on first user gesture and start loading adaptive BGM stems
   * only when music is unmuted. Safe to call repeatedly; stem fetching is guarded and retry-capped.
   * @returns {Promise<boolean>|undefined}
   */
  unlock() {
    const ctx = this._ensureContext();
    if (!ctx) return undefined;
    this._unlocked = true;
    this._resumeIfNeeded(ctx);
    if (this._musicMuted) {
      return Promise.resolve(false);
    }
    return this._loadAndStartMusic(ctx);
  }

  /**
   * Play a subtle synthesized chime for the given semantic event type.
   * @param {string} eventType
   * @returns {boolean}
   */
  playChime(eventType) {
    if (this._muted) return false;
    const ctx = this._ensureContext();
    if (!ctx) return false;

    if ((ctx.state === 'suspended' || ctx.state === 'interrupted') && typeof ctx.resume === 'function') {
      try {
        const res = ctx.resume();
        if (res && typeof res.catch === 'function') res.catch(() => {});
      } catch {
        return false;
      }
    }

    const now = typeof ctx.currentTime === 'number' ? ctx.currentTime : 0;
    const custom = this._customHandlers[eventType];
    if (typeof custom === 'function') {
      try {
        custom(ctx, now, eventType);
        return true;
      } catch {
        return false;
      }
    }

    const notes = DEFAULT_RECIPES[eventType];
    if (!notes) return false;

    try {
      for (const note of notes) {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = note.type || 'sine';
        osc.frequency.setValueAtTime(note.freq, now + note.delay);

        const start = now + note.delay;
        const end = start + note.dur;
        gain.gain.setValueAtTime(0.0001, start);
        gain.gain.exponentialRampToValueAtTime(note.gain, start + Math.min(0.015, note.dur * 0.25));
        gain.gain.exponentialRampToValueAtTime(0.0001, end);

        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(start);
        osc.stop(end + 0.01);
      }
      return true;
    } catch {
      return false;
    }
  }
}

export function createAudioEngine(options) {
  return new AudioEngine(options);
}
