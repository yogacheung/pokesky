/**
 * Procedural Web Audio API synthesizer for PokéSky: Winged Odyssey.
 * Zero external audio files required; respects mute state and browser autoplay rules.
 */

export class SkyAudio {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.bgmTimer = null;
    this.bgmStep = 0;
    this.bgmRunning = false;
  }

  unlock() {
    if (this.muted) return;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  setMuted(muted) {
    this.muted = Boolean(muted);
    if (this.muted) {
      this.stopBgm();
    }
  }

  _tone({
    freq = 440,
    endFreq = null,
    type = 'triangle',
    duration = 0.12,
    gain = 0.12,
    delay = 0,
  }) {
    if (this.muted || !this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const amp = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq !== null) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), now + duration);
    }
    amp.gain.setValueAtTime(0.0001, now);
    amp.gain.linearRampToValueAtTime(gain, now + 0.012);
    amp.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(amp);
    amp.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  playShot(pitchOffset = 0) {
    this._tone({
      freq: 520 + pitchOffset,
      endFreq: 240,
      type: 'triangle',
      duration: 0.075,
      gain: 0.045,
    });
  }

  playRing(combo = 1) {
    const scale = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66];
    const base = scale[Math.min(scale.length - 1, Math.max(0, combo - 1) % scale.length)];
    this._tone({ freq: base, endFreq: base * 1.25, type: 'sine', duration: 0.13, gain: 0.09 });
    this._tone({ freq: base * 1.5, type: 'triangle', duration: 0.14, gain: 0.05, delay: 0.045 });
  }

  playDash() {
    this._tone({ freq: 240, endFreq: 760, type: 'sawtooth', duration: 0.16, gain: 0.065 });
    this._tone({ freq: 620, endFreq: 180, type: 'sine', duration: 0.18, gain: 0.05, delay: 0.03 });
  }

  playSpecial() {
    const notes = [392, 523.25, 659.25, 783.99, 1046.5];
    notes.forEach((n, i) => {
      this._tone({ freq: n, type: 'sawtooth', duration: 0.18, gain: 0.065, delay: i * 0.045 });
    });
  }

  playHit() {
    this._tone({ freq: 185, endFreq: 68, type: 'sawtooth', duration: 0.18, gain: 0.11 });
  }

  playEnemyDown() {
    this._tone({ freq: 310, endFreq: 560, type: 'square', duration: 0.09, gain: 0.05 });
  }

  playHeal() {
    [523.25, 659.25, 783.99].forEach((f, i) => {
      this._tone({ freq: f, type: 'sine', duration: 0.16, gain: 0.07, delay: i * 0.055 });
    });
  }

  playBossWarning() {
    [220, 185, 220, 185].forEach((f, i) => {
      this._tone({ freq: f, type: 'sawtooth', duration: 0.19, gain: 0.08, delay: i * 0.22 });
    });
  }

  playVictory() {
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
      this._tone({ freq: f, type: 'triangle', duration: 0.28, gain: 0.09, delay: i * 0.1 });
    });
  }

  startBgm() {
    if (this.muted || this.bgmRunning) return;
    this.unlock();
    this.bgmRunning = true;
    // Uplifting sky-flight pentatonic arpeggio
    const melody = [
      261.63, 329.63, 392.0, 523.25,
      293.66, 392.0, 440.0, 587.33,
      220.0, 329.63, 392.0, 493.88,
      196.0, 293.66, 392.0, 523.25,
    ];
    this.bgmTimer = window.setInterval(() => {
      if (this.muted || !this.ctx || this.ctx.state !== 'running') return;
      const note = melody[this.bgmStep % melody.length];
      this.bgmStep += 1;
      this._tone({ freq: note, type: 'sine', duration: 0.19, gain: 0.024 });
    }, 220);
  }

  stopBgm() {
    this.bgmRunning = false;
    if (this.bgmTimer !== null) {
      window.clearInterval(this.bgmTimer);
      this.bgmTimer = null;
    }
  }
}
