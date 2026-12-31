// Zero-dependency WebAudio Wasteland Ritual Soundscape (muted by default)

class WastelandSoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private windNode: AudioBufferSourceNode | null = null;
  private windLfo: OscillatorNode | null = null;
  private crackleTimer: number | null = null;
  private enabled = false;

  isEnabled(): boolean {
    return this.enabled;
  }

  private ensureContext(): AudioContext | null {
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (!AudioCtx) return null;
      if (!this.ctx) {
        this.ctx = new AudioCtx();
        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.value = 0.16;
        this.masterGain.connect(this.ctx.destination);
      }
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      return this.ctx;
    } catch {
      return null;
    }
  }

  private startAmbient() {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain || this.windNode) return;

    try {
      // 4-second seamless pink/brownish noise buffer for coastal wasteland wind
      const length = ctx.sampleRate * 4;
      const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      let lastOut = 0;
      for (let i = 0; i < length; i++) {
        const white = Math.random() * 2 - 1;
        data[i] = (lastOut + 0.04 * white) / 1.04;
        lastOut = data[i];
        data[i] *= 2.4;
      }

      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.loop = true;

      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 260;
      filter.Q.value = 1.6;

      const lfo = ctx.createOscillator();
      lfo.type = 'sine';
      lfo.frequency.value = 0.11;
      const lfoGain = ctx.createGain();
      lfoGain.gain.value = 120;
      lfo.connect(lfoGain);
      lfoGain.connect(filter.frequency);

      const windGain = ctx.createGain();
      windGain.gain.value = 0.22;

      src.connect(filter);
      filter.connect(windGain);
      windGain.connect(this.masterGain);

      src.start();
      lfo.start();
      this.windNode = src;
      this.windLfo = lfo;

      // Subtle campfire crackle micro-pops
      this.crackleTimer = window.setInterval(() => {
        if (!this.enabled || !this.ctx || !this.masterGain) return;
        if (Math.random() > 0.42) return;
        try {
          const now = this.ctx.currentTime;
          const osc = this.ctx.createOscillator();
          const gain = this.ctx.createGain();
          osc.type = 'triangle';
          osc.frequency.setValueAtTime(900 + Math.random() * 1400, now);
          osc.frequency.exponentialRampToValueAtTime(140, now + 0.025);
          gain.gain.setValueAtTime(0.035, now);
          gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.028);
          osc.connect(gain);
          gain.connect(this.masterGain);
          osc.start(now);
          osc.stop(now + 0.03);
        } catch {
          // ignore
        }
      }, 650);
    } catch {
      // ignore audio failures
    }
  }

  private stopAmbient() {
    if (this.crackleTimer !== null) {
      window.clearInterval(this.crackleTimer);
      this.crackleTimer = null;
    }
    try {
      this.windNode?.stop();
      this.windNode?.disconnect();
    } catch {
      // ignore
    }
    try {
      this.windLfo?.stop();
      this.windLfo?.disconnect();
    } catch {
      // ignore
    }
    this.windNode = null;
    this.windLfo = null;
  }

  setEnabled(on: boolean): boolean {
    this.enabled = on;
    if (on) {
      const ctx = this.ensureContext();
      if (!ctx) {
        this.enabled = false;
        return false;
      }
      this.startAmbient();
      this.playStoneThud();
    } else {
      this.stopAmbient();
    }
    return this.enabled;
  }

  toggle(): boolean {
    return this.setEnabled(!this.enabled);
  }

  /** Solemn bronze gong on new Era or Legend chronicle */
  playChime() {
    if (!this.enabled) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;

    try {
      const now = ctx.currentTime;
      const partials = [
        { freq: 110, gain: 0.36, dur: 2.6 },
        { freq: 221.5, gain: 0.2, dur: 2.1 },
        { freq: 335, gain: 0.12, dur: 1.7 },
        { freq: 523, gain: 0.07, dur: 1.1 },
      ];
      for (const p of partials) {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(p.freq, now);
        g.gain.setValueAtTime(0.0001, now);
        g.gain.linearRampToValueAtTime(p.gain, now + 0.025);
        g.gain.exponentialRampToValueAtTime(0.0001, now + p.dur);
        osc.connect(g);
        g.connect(this.masterGain);
        osc.start(now);
        osc.stop(now + p.dur + 0.05);
      }
    } catch {
      // ignore
    }
  }

  /** Heavy stone chisel thud on intervention queued or dilemma decree */
  playStoneThud() {
    if (!this.enabled) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;

    try {
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(135, now);
      osc.frequency.exponentialRampToValueAtTime(36, now + 0.2);
      g.gain.setValueAtTime(0.5, now);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.24);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 0.26);
    } catch {
      // ignore
    }
  }

  /** Distant wasteland storm / blood moon thunder rumble */
  playThunder() {
    if (!this.enabled) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;

    try {
      const now = ctx.currentTime;
      const len = Math.floor(ctx.sampleRate * 1.5);
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const ch = buf.getChannelData(0);
      for (let i = 0; i < len; i++) {
        ch[i] = Math.random() * 2 - 1;
      }

      const src = ctx.createBufferSource();
      src.buffer = buf;

      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(340, now);
      filter.frequency.exponentialRampToValueAtTime(55, now + 1.4);

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.55, now + 0.08);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 1.45);

      src.connect(filter);
      filter.connect(g);
      g.connect(this.masterGain);
      src.start(now);
      src.stop(now + 1.5);
    } catch {
      // ignore
    }
  }

  /** Sombre low bell toll on exile or death */
  playToll() {
    if (!this.enabled) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;

    try {
      const now = ctx.currentTime;
      const tones = [
        { freq: 82.4, gain: 0.42, dur: 2.3 },
        { freq: 164.8, gain: 0.18, dur: 1.8 },
        { freq: 246.9, gain: 0.09, dur: 1.2 },
      ];
      for (const item of tones) {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(item.freq, now);
        g.gain.setValueAtTime(0.001, now);
        g.gain.linearRampToValueAtTime(item.gain, now + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, now + item.dur);
        osc.connect(g);
        g.connect(this.masterGain);
        osc.start(now);
        osc.stop(now + item.dur + 0.05);
      }
    } catch {
      // ignore
    }
  }
}

export const wastelandAudio = new WastelandSoundEngine();
