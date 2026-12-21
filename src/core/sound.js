import { storage } from './storage.js';

const SOUND_KEY = 'sound-enabled';

/**
 * Lightweight Web Audio synthesizer for tactile UI & game feedback.
 * Zero external audio assets required.
 */
class SoundEngine {
  constructor() {
    this.enabled = storage.get(SOUND_KEY, true);
    this.ctx = null;
  }

  _ensureContext() {
    if (!this.enabled) return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  setEnabled(next) {
    this.enabled = Boolean(next);
    storage.set(SOUND_KEY, this.enabled);
    if (this.enabled) this.playTick();
  }

  toggle() {
    this.setEnabled(!this.enabled);
    return this.enabled;
  }

  _tone({ freq, endFreq = null, duration = 0.09, type = 'triangle', gain = 0.08, delay = 0 }) {
    const ctx = this._ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const vol = ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq !== null) {
      osc.frequency.exponentialRampToValueAtTime(endFreq, now + duration);
    }

    vol.gain.setValueAtTime(0.0001, now);
    vol.gain.linearRampToValueAtTime(gain, now + 0.01);
    vol.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(vol);
    vol.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  playTick() {
    this._tone({ freq: 520, endFreq: 420, duration: 0.05, type: 'sine', gain: 0.045 });
  }

  playPlace(player) {
    if (player === 'X') {
      this._tone({ freq: 340, endFreq: 520, duration: 0.08, type: 'triangle', gain: 0.075 });
    } else {
      this._tone({ freq: 440, endFreq: 310, duration: 0.09, type: 'sine', gain: 0.075 });
    }
  }

  playWin() {
    [523.25, 659.25, 783.99].forEach((freq, i) => {
      this._tone({ freq, duration: 0.18, type: 'triangle', gain: 0.08, delay: i * 0.085 });
    });
  }

  playLose() {
    [330, 261.63].forEach((freq, i) => {
      this._tone({ freq, duration: 0.22, type: 'sine', gain: 0.07, delay: i * 0.11 });
    });
  }

  playDraw() {
    this._tone({ freq: 320, endFreq: 280, duration: 0.14, type: 'triangle', gain: 0.06, delay: 0 });
    this._tone({ freq: 280, endFreq: 260, duration: 0.18, type: 'triangle', gain: 0.06, delay: 0.11 });
  }
}

export const sound = new SoundEngine();
