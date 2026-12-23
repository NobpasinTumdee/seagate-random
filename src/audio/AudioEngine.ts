// Web Audio synth engine with optional file overrides from public/sounds/manifest.json.

export type SoundName =
  | 'tick'
  | 'whoosh'
  | 'riser'
  | 'heartbeat'
  | 'drumroll'
  | 'lock'
  | 'flip'
  | 'glitch'
  | 'impact'
  | 'fanfare'
  | 'sparkle'
  | 'ambient';

export interface PlayOpts {
  /** Seconds for sounds with a length (riser, drumroll). */
  duration?: number;
  /** 0..1 relative gain. */
  gain?: number;
  /** Pitch variation for ticks. */
  pitch?: number;
}

const LS_VOL = 'luckydraw.volume';
const LS_MUTE = 'luckydraw.muted';

class AudioEngine {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private noiseBuf: AudioBuffer | null = null;
  private files = new Map<SoundName, AudioBuffer>();
  private ambientNodes: { stop: () => void } | null = null;
  private heartbeatTimer: number | null = null;
  private rate = 1;
  private listeners = new Set<() => void>();
  volume: number;
  muted: boolean;
  ambientEnabled = true;

  constructor() {
    let v = 0.8;
    let m = false;
    try {
      const sv = localStorage.getItem(LS_VOL);
      if (sv !== null && !Number.isNaN(Number(sv))) v = Math.min(1, Math.max(0, Number(sv)));
      m = localStorage.getItem(LS_MUTE) === '1';
    } catch {
      // ignore
    }
    this.volume = v;
    this.muted = m;
  }

  get unlocked(): boolean {
    return !!this.ctx && this.ctx.state === 'running';
  }

  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private emit() {
    this.listeners.forEach((f) => f());
  }

  /** Must be called from a user gesture (the splash screen). */
  async unlock(): Promise<void> {
    try {
      if (!this.ctx) {
        const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        this.ctx = new AC();
        this.master = this.ctx.createGain();
        this.master.connect(this.ctx.destination);
        this.applyGain();
        const len = this.ctx.sampleRate * 2;
        this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
        const ch = this.noiseBuf.getChannelData(0);
        for (let i = 0; i < len; i++) ch[i] = Math.random() * 2 - 1;
        void this.loadManifest();
      }
      // resume() stays pending forever without a real user gesture; never let it block the show.
      const ctx = this.ctx;
      await Promise.race([ctx.resume(), new Promise((r) => setTimeout(r, 400))]);
      if (ctx.state !== 'running') {
        const retry = () => {
          void ctx.resume().then(() => this.emit());
          window.removeEventListener('pointerdown', retry, true);
          window.removeEventListener('keydown', retry, true);
        };
        window.addEventListener('pointerdown', retry, true);
        window.addEventListener('keydown', retry, true);
      }
    } catch {
      // audio unavailable — the show goes on silently
    }
    this.emit();
  }

  private async loadManifest() {
    try {
      const res = await fetch('sounds/manifest.json', { cache: 'no-cache' });
      if (!res.ok) return;
      const manifest = (await res.json()) as Partial<Record<SoundName, string>>;
      await Promise.all(
        Object.entries(manifest).map(async ([name, file]) => {
          try {
            const r = await fetch(`sounds/${file}`);
            if (!r.ok || !this.ctx) return;
            const buf = await this.ctx.decodeAudioData(await r.arrayBuffer());
            this.files.set(name as SoundName, buf);
          } catch {
            // fall back to synth for this sound
          }
        }),
      );
    } catch {
      // no manifest — synth only
    }
  }

  setVolume(v: number) {
    this.volume = Math.min(1, Math.max(0, v));
    try {
      localStorage.setItem(LS_VOL, String(this.volume));
    } catch {
      // ignore
    }
    this.applyGain();
    this.emit();
  }

  setMuted(m: boolean) {
    this.muted = m;
    try {
      localStorage.setItem(LS_MUTE, m ? '1' : '0');
    } catch {
      // ignore
    }
    this.applyGain();
    this.emit();
  }

  toggleMute() {
    this.setMuted(!this.muted);
  }

  private applyGain() {
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(this.muted ? 0 : this.volume * 0.9, this.ctx.currentTime, 0.02);
  }

  private ready(): { ctx: AudioContext; out: GainNode } | null {
    if (!this.ctx || !this.master || this.ctx.state !== 'running') return null;
    return { ctx: this.ctx, out: this.master };
  }

  private noise(ctx: AudioContext): AudioBufferSourceNode {
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    src.loop = true;
    return src;
  }

  private env(ctx: AudioContext, out: AudioNode, t: number, attack: number, decay: number, peak: number): GainNode {
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
    g.connect(out);
    return g;
  }

  private osc(ctx: AudioContext, type: OscillatorType, freq: number, t: number, dur: number, dest: AudioNode, endFreq?: number) {
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (endFreq) o.frequency.exponentialRampToValueAtTime(endFreq, t + dur);
    o.connect(dest);
    o.start(t);
    o.stop(t + dur + 0.05);
    return o;
  }

  /** Speed of the stage being played: sounds with a length (riser, drumroll) and the heartbeat follow it. */
  setRate(rate: number) {
    this.rate = rate;
  }

  play(name: SoundName, opts: PlayOpts = {}) {
    const r = this.ready();
    if (!r) return;
    const { ctx, out } = r;
    const g0 = opts.gain ?? 1;
    const t = ctx.currentTime + 0.005;

    const file = this.files.get(name);
    if (file) {
      const src = ctx.createBufferSource();
      src.buffer = file;
      if (name === 'riser' || name === 'drumroll') src.playbackRate.value = this.rate;
      const g = ctx.createGain();
      g.gain.value = g0;
      src.connect(g).connect(out);
      src.start(t);
      return;
    }

    switch (name) {
      case 'tick': {
        const e = this.env(ctx, out, t, 0.001, 0.008, 0.35 * g0);
        this.osc(ctx, 'square', 1800 * (opts.pitch ?? 1), t, 0.012, e);
        break;
      }
      case 'whoosh': {
        const n = this.noise(ctx);
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.Q.value = 1.2;
        bp.frequency.setValueAtTime(300, t);
        bp.frequency.exponentialRampToValueAtTime(4000, t + 0.35);
        bp.frequency.exponentialRampToValueAtTime(600, t + 0.7);
        const e = this.env(ctx, out, t, 0.2, 0.5, 0.5 * g0);
        n.connect(bp).connect(e);
        n.start(t);
        n.stop(t + 0.8);
        break;
      }
      case 'riser': {
        const d = (opts.duration ?? 3) / this.rate;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(0.28 * g0, t + d);
        g.gain.exponentialRampToValueAtTime(0.0001, t + d + 0.08);
        g.connect(out);
        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.setValueAtTime(400, t);
        lp.frequency.exponentialRampToValueAtTime(6000, t + d);
        lp.connect(g);
        this.osc(ctx, 'sawtooth', 110, t, d, lp, 880);
        this.osc(ctx, 'sawtooth', 112, t, d, lp, 890);
        const n = this.noise(ctx);
        const hp = ctx.createBiquadFilter();
        hp.type = 'highpass';
        hp.frequency.setValueAtTime(800, t);
        hp.frequency.exponentialRampToValueAtTime(8000, t + d);
        const ng = ctx.createGain();
        ng.gain.value = 0.35;
        n.connect(hp).connect(ng).connect(g);
        n.start(t);
        n.stop(t + d + 0.1);
        break;
      }
      case 'heartbeat': {
        const beat = (at: number, amp: number) => {
          const e = this.env(ctx, out, at, 0.005, 0.16, amp * g0);
          this.osc(ctx, 'sine', 62, at, 0.18, e, 40);
        };
        beat(t, 0.9);
        beat(t + 0.17, 0.6);
        break;
      }
      case 'drumroll': {
        const d = (opts.duration ?? 2) / this.rate;
        const count = Math.floor(d * 28);
        for (let i = 0; i < count; i++) {
          const at = t + (i / count) * d;
          const amp = (0.08 + 0.4 * (i / count)) * g0;
          const n = this.noise(ctx);
          const bp = ctx.createBiquadFilter();
          bp.type = 'bandpass';
          bp.frequency.value = 1800;
          bp.Q.value = 0.8;
          const e = this.env(ctx, out, at, 0.002, 0.05, amp);
          n.connect(bp).connect(e);
          n.start(at);
          n.stop(at + 0.07);
        }
        break;
      }
      case 'lock': {
        const e = this.env(ctx, out, t, 0.001, 0.12, 0.45 * g0);
        this.osc(ctx, 'sine', 2400, t, 0.12, e, 1200);
        this.osc(ctx, 'triangle', 180, t, 0.1, e, 90);
        const n = this.noise(ctx);
        const hp = ctx.createBiquadFilter();
        hp.type = 'highpass';
        hp.frequency.value = 3000;
        const ne = this.env(ctx, out, t, 0.001, 0.04, 0.35 * g0);
        n.connect(hp).connect(ne);
        n.start(t);
        n.stop(t + 0.06);
        break;
      }
      case 'flip': {
        const n = this.noise(ctx);
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.value = 2500 + Math.random() * 800;
        bp.Q.value = 3;
        const e = this.env(ctx, out, t, 0.001, 0.025, 0.5 * g0);
        n.connect(bp).connect(e);
        n.start(t);
        n.stop(t + 0.04);
        break;
      }
      case 'glitch': {
        for (let i = 0; i < 6; i++) {
          const at = t + i * 0.035 + Math.random() * 0.02;
          const e = this.env(ctx, out, at, 0.001, 0.03, 0.18 * g0);
          this.osc(ctx, 'square', 200 + Math.random() * 1600, at, 0.03, e);
        }
        break;
      }
      case 'impact': {
        const e = this.env(ctx, out, t, 0.003, 0.7, 0.9 * g0);
        this.osc(ctx, 'sine', 120, t, 0.7, e, 40);
        const n = this.noise(ctx);
        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.setValueAtTime(3000, t);
        lp.frequency.exponentialRampToValueAtTime(200, t + 0.4);
        const ne = this.env(ctx, out, t, 0.002, 0.35, 0.5 * g0);
        n.connect(lp).connect(ne);
        n.start(t);
        n.stop(t + 0.5);
        break;
      }
      case 'fanfare': {
        // Brassy major arpeggio: C E G C' then a held chord.
        const notes = [523.25, 659.25, 783.99, 1046.5];
        notes.forEach((f, i) => {
          const at = t + i * 0.12;
          const e = this.env(ctx, out, at, 0.02, i === notes.length - 1 ? 1.4 : 0.25, 0.22 * g0);
          const lp = ctx.createBiquadFilter();
          lp.type = 'lowpass';
          lp.frequency.value = 2600;
          lp.connect(e);
          this.osc(ctx, 'sawtooth', f, at, i === notes.length - 1 ? 1.5 : 0.3, lp);
          this.osc(ctx, 'square', f / 2, at, i === notes.length - 1 ? 1.5 : 0.3, lp);
        });
        const chordAt = t + notes.length * 0.12;
        [523.25, 659.25, 783.99].forEach((f) => {
          const e = this.env(ctx, out, chordAt, 0.05, 1.6, 0.1 * g0);
          this.osc(ctx, 'sawtooth', f, chordAt, 1.7, e);
        });
        this.play('sparkle', { gain: g0 * 0.8 });
        break;
      }
      case 'sparkle': {
        for (let i = 0; i < 8; i++) {
          const at = t + 0.3 + i * 0.07;
          const e = this.env(ctx, out, at, 0.002, 0.5, 0.08 * g0);
          this.osc(ctx, 'sine', 2000 + Math.random() * 3000, at, 0.5, e);
        }
        break;
      }
      case 'ambient':
        this.startAmbient();
        break;
    }
  }

  /** Heartbeat loop with adjustable BPM; returns a setter. */
  startHeartbeat(bpm: number): (bpm: number) => void {
    this.stopHeartbeat();
    let current = bpm;
    const loop = () => {
      this.play('heartbeat');
      this.heartbeatTimer = window.setTimeout(loop, 60000 / (current * this.rate));
    };
    loop();
    return (b: number) => {
      current = b;
    };
  }

  stopHeartbeat() {
    if (this.heartbeatTimer !== null) clearTimeout(this.heartbeatTimer);
    this.heartbeatTimer = null;
  }

  startAmbient() {
    const r = this.ready();
    if (!r || this.ambientNodes || !this.ambientEnabled) return;
    const { ctx, out } = r;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.05, ctx.currentTime + 3);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 900;
    lp.connect(g).connect(out);
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.08;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 300;
    lfo.connect(lfoGain).connect(lp.frequency);
    lfo.start();
    const oscs = [130.81, 196, 246.94, 329.63].map((f, i) => {
      const o = ctx.createOscillator();
      o.type = i % 2 ? 'triangle' : 'sine';
      o.frequency.value = f;
      o.detune.value = (i - 1.5) * 6;
      o.connect(lp);
      o.start();
      return o;
    });
    this.ambientNodes = {
      stop: () => {
        const now = ctx.currentTime;
        g.gain.cancelScheduledValues(now);
        g.gain.setTargetAtTime(0.0001, now, 0.4);
        setTimeout(() => {
          oscs.forEach((o) => o.stop());
          lfo.stop();
          g.disconnect();
        }, 1500);
      },
    };
  }

  stopAmbient() {
    this.ambientNodes?.stop();
    this.ambientNodes = null;
  }

  stopAll() {
    this.stopHeartbeat();
    this.stopAmbient();
  }
}

export const audio = new AudioEngine();
