/**
 * Subtle Web Audio API Synthesized Chimes (Zero External Audio Files)
 *
 * Implements the AudioEngine contract from docs/CONTRACTS.md:
 *   - AUDIO_EVENTS
 *   - playChime(eventType)
 *   - setMuted(muted)
 *   - isMuted()
 *   - unlock()
 *   - registerPack(customHandlers)  // optional hook for future SFX/music packs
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

export const DEFAULT_AUDIO_STORAGE_KEY = 'machine_speed_muted_v1';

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
   * @param {{ storageKey?: string, storage?: Storage|null, muted?: boolean }} [options]
   */
  constructor({ storageKey = DEFAULT_AUDIO_STORAGE_KEY, storage = undefined, muted = undefined } = {}) {
    this.storageKey = storageKey;
    this._storage = getSafeStorage(storage);
    this._muted = typeof muted === 'boolean' ? muted : this._readMuted();
    this._ctx = null;
    this._customHandlers = {};
  }

  _readMuted() {
    if (!this._storage) return false;
    try {
      return this._storage.getItem(this.storageKey) === 'true';
    } catch {
      return false;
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
    if (this._storage) {
      try {
        this._storage.setItem(this.storageKey, this._muted ? 'true' : 'false');
      } catch {
        // ignore storage errors
      }
    }
    return this._muted;
  }

  _ensureContext() {
    if (this._ctx) return this._ctx;
    try {
      const AudioCtx =
        typeof globalThis !== 'undefined'
          ? globalThis.AudioContext || globalThis.webkitAudioContext
          : null;
      if (!AudioCtx) return null;
      this._ctx = new AudioCtx();
      return this._ctx;
    } catch {
      return null;
    }
  }

  /**
   * Lazily create or resume AudioContext on first user gesture.
   */
  unlock() {
    const ctx = this._ensureContext();
    if (!ctx) return;
    if (ctx.state === 'suspended' && typeof ctx.resume === 'function') {
      try {
        const res = ctx.resume();
        if (res && typeof res.catch === 'function') res.catch(() => {});
      } catch {
        // ignore autoplay restrictions
      }
    }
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

    if (ctx.state === 'suspended' && typeof ctx.resume === 'function') {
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
