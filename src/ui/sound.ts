import { CONFIG, type HeroKind } from '../config.ts';
import type { GameEvent, GameState } from '../sim/types.ts';

/** 五聲音階（半音），連擊越高就往上爬 */
const SCALE = [0, 3, 5, 7, 10];
const note = (step: number, root = 220) => root * 2 ** (Math.floor(step / 5) + SCALE[((step % 5) + 5) % 5]! / 12);

interface Beep {
  type?: OscillatorType;
  from: number;
  to?: number;
  dur: number;
  gain?: number;
  attack?: number;
  /** 晚幾秒 */
  at?: number;
  /** 送多少去殘響 */
  wet?: number;
  /** 抖音：每秒幾次、多深（Hz） */
  wobble?: [number, number];
  bus?: AudioNode;
}

interface Hiss {
  from: number;
  to?: number;
  dur: number;
  gain?: number;
  at?: number;
  q?: number;
  filter?: BiquadFilterType;
  attack?: number;
  wet?: number;
  bus?: AudioNode;
}

/** 全部的聲音，用 Web Audio 當場合成，沒有音檔 */
export class Sound {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private sfx!: GainNode;
  private music!: GainNode;
  private focusFilter!: BiquadFilterNode;
  private reverb!: ConvolverNode;
  private noise!: AudioBuffer;
  private muted = false;
  private band: Band | null = null;
  /** 同一瞬間太多聲音會糊成一團，限制每種聲音的間隔 */
  private readonly last = new Map<string, number>();

  /** 瀏覽器規定要使用者點過才能出聲 */
  unlock(): void {
    if (this.ctx) {
      if (this.ctx.state === 'suspended' && !document.hidden) void this.ctx.resume();
      return;
    }
    if (typeof AudioContext === 'undefined') return;
    const ctx = new AudioContext({ latencyHint: 'interactive' });
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.8;
    const limit = ctx.createDynamicsCompressor();
    limit.threshold.value = -14;
    limit.ratio.value = 8;
    limit.attack.value = 0.002;
    limit.release.value = 0.12;
    this.focusFilter = ctx.createBiquadFilter();
    this.focusFilter.type = 'lowpass';
    this.focusFilter.frequency.value = 20000;
    this.sfx = ctx.createGain();
    this.music = ctx.createGain();
    this.music.gain.value = 0.4;
    this.sfx.connect(this.focusFilter);
    this.music.connect(this.focusFilter);
    this.focusFilter.connect(limit).connect(this.master).connect(ctx.destination);

    this.noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const n = this.noise.getChannelData(0);
    for (let i = 0; i < n.length; i++) n[i] = Math.random() * 2 - 1;
    // 巷子的回音
    const len = Math.floor(ctx.sampleRate * 1.7);
    const room = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = room.getChannelData(c);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 3.2;
    }
    this.reverb = ctx.createConvolver();
    this.reverb.buffer = room;
    const back = ctx.createGain();
    back.gain.value = 0.5;
    this.reverb.connect(back).connect(this.focusFilter);
    this.rain();
    this.band = new Band(this, ctx, this.music);
    document.addEventListener('visibilitychange', () => void (document.hidden ? ctx.suspend() : ctx.resume()));
  }

  setMuted(m: boolean): void {
    this.muted = m;
    if (this.ctx) this.master.gain.setTargetAtTime(m ? 0 : 0.8, this.ctx.currentTime, 0.03);
  }

  /** 子彈時間：整個世界像蒙在水裡 */
  focus(on: boolean): void {
    if (!this.ctx) return;
    this.focusFilter.frequency.setTargetAtTime(on ? 520 : 20000, this.ctx.currentTime, on ? 0.05 : 0.09);
    if (on) this.beep({ type: 'sine', from: 210, to: 62, dur: 0.5, gain: 0.5 });
    else this.hiss({ from: 500, to: 4200, dur: 0.18, gain: 0.14, q: 1.2 });
  }

  /** 配樂的緊張程度 0–1；null = 停 */
  mood(level: number | null, room = 1): void {
    this.band?.set(level, room);
  }

  private rain(): void {
    const ctx = this.ctx!;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = 1900;
    f.Q.value = 0.4;
    const g = ctx.createGain();
    g.gain.value = 0.018;
    src.connect(f).connect(g).connect(this.focusFilter);
    src.start();
  }

  beep(b: Beep): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime + (b.at ?? 0);
    const o = ctx.createOscillator();
    o.type = b.type ?? 'sine';
    o.frequency.setValueAtTime(b.from, t);
    if (b.to) o.frequency.exponentialRampToValueAtTime(b.to, t + b.dur);
    if (b.wobble) {
      const l = ctx.createOscillator();
      const lg = ctx.createGain();
      l.frequency.value = b.wobble[0];
      lg.gain.value = b.wobble[1];
      l.connect(lg).connect(o.frequency);
      l.start(t);
      l.stop(t + b.dur);
    }
    this.shape(o, t, b.dur, b.gain ?? 0.3, b.attack ?? 0.003, b.wet ?? 0, b.bus);
    o.start(t);
    o.stop(t + b.dur + 0.02);
  }

  hiss(h: Hiss): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime + (h.at ?? 0);
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const f = ctx.createBiquadFilter();
    f.type = h.filter ?? 'bandpass';
    f.Q.value = h.q ?? 0.9;
    f.frequency.setValueAtTime(h.from, t);
    if (h.to) f.frequency.exponentialRampToValueAtTime(h.to, t + h.dur);
    src.connect(f);
    this.shape(f, t, h.dur, h.gain ?? 0.3, h.attack ?? 0.002, h.wet ?? 0, h.bus);
    src.start(t, Math.random() * 1.2, h.dur + 0.05);
  }

  private shape(from: AudioNode, t: number, dur: number, gain: number, attack: number, wet: number, bus?: AudioNode): void {
    const g = this.ctx!.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    from.connect(g).connect(bus ?? this.sfx);
    if (wet > 0) {
      const w = this.ctx!.createGain();
      w.gain.value = wet;
      g.connect(w).connect(this.reverb);
    }
  }

  private often(key: string, gap: number): boolean {
    const now = this.ctx?.currentTime ?? 0;
    if (now - (this.last.get(key) ?? -9) < gap) return true;
    this.last.set(key, now);
    return false;
  }

  click(): void {
    this.beep({ type: 'triangle', from: 520, to: 880, dur: 0.07, gain: 0.25 });
  }

  /** 拉弓：越緊越高 */
  creak(pull: number): void {
    if (this.often('creak', 0.05)) return;
    this.beep({ type: 'triangle', from: 90 + pull * 190, to: 100 + pull * 215, dur: 0.05, gain: 0.05 + pull * 0.05 });
  }

  private thump(gain: number, from = 170, dur = 0.13): void {
    this.beep({ from, to: 44, dur, gain });
  }

  play(s: GameState, e: GameEvent): void {
    if (!this.ctx) return;
    switch (e.t) {
      case 'launch':
        this.hiss({ from: 320, to: 3000, dur: 0.24, gain: 0.34, q: 1.1 });
        this.beep({ type: 'triangle', from: 130, to: 560, dur: 0.13, gain: 0.4 });
        this.thump(0.5);
        return;
      case 'wall': {
        const up = Math.min(8, s.shot?.walls ?? 0);
        this.beep({ type: 'triangle', from: note(up, 150), to: note(up, 150) * 0.55, dur: 0.1, gain: 0.34 });
        this.hiss({ from: 2400, to: 700, dur: 0.05, gain: 0.2 });
        return;
      }
      case 'hit': {
        const f = note(Math.min(18, e.combo - 1), 196);
        this.beep({ type: 'square', from: f, dur: 0.12, gain: 0.13 });
        this.beep({ type: 'triangle', from: f * 2, dur: 0.24, gain: 0.24, wet: 0.24 });
        this.hiss({ from: 1700, to: 420, dur: 0.075, gain: 0.5, q: 0.6 });
        this.thump(e.dead ? 0.75 : 0.5, 190);
        return;
      }
      case 'kill':
        if (!this.often('kill', 0.03)) this.hiss({ from: 900, to: 150, dur: 0.19, gain: 0.42, filter: 'lowpass', q: 7 });
        return;
      case 'bump':
        if (this.often('bump', 0.025)) return;
        this.beep({ type: 'sine', from: 1250, to: 760, dur: 0.05, gain: 0.4 });
        this.hiss({ from: 3600, dur: 0.025, gain: 0.28 });
        return;
      case 'zap':
        if (e.source === 'slam' && !this.often('slam', 0.04)) this.thump(0.45, 130, 0.16);
        return;
      case 'turnShot':
        this.hiss({ from: 700, to: 6500, dur: 0.17, gain: 0.4, q: 1.4 });
        this.beep({ type: 'sawtooth', from: 120, to: 720, dur: 0.12, gain: 0.2 });
        this.thump(0.85, 220, 0.24);
        this.hero(e.kind, true);
        return;
      case 'charge':
        this.beep({ type: 'triangle', from: 880, dur: 0.1, gain: 0.24 });
        this.beep({ type: 'triangle', from: 1320, dur: 0.18, gain: 0.24, at: 0.07, wet: 0.3 });
        return;
      case 'skill':
        this.hero(e.kind, false);
        return;
      case 'spark':
        this.zapNoise(0.2);
        return;
      case 'stun':
        if (!this.often('stun', 0.1)) this.beep({ type: 'sine', from: 1600, to: 1100, dur: 0.3, gain: 0.07, wobble: [16, 220] });
        return;
      case 'prop':
        if (e.kind === 'power') this.zapNoise(0.55);
        else if (e.kind === 'tire') this.beep({ type: 'sine', from: 160, to: 520, dur: 0.2, gain: 0.5 });
        return;
      case 'blast':
        this.boom(e.source === 'bomb' ? 0.55 : 1);
        return;
      case 'heal':
        if (!this.often('heal', 0.05)) this.beep({ type: 'sine', from: 780, to: 1180, dur: 0.16, gain: 0.12, wet: 0.3 });
        return;
      case 'hurt':
        if (this.often('hurt', 0.06)) return;
        this.beep({ type: 'sawtooth', from: 210, to: 80, dur: 0.15, gain: 0.26 });
        this.hiss({ from: 900, to: 300, dur: 0.09, gain: 0.32 });
        return;
      case 'down':
        this.beep({ type: 'sawtooth', from: 180, to: 46, dur: 0.7, gain: 0.34, wet: 0.5 });
        this.thump(0.9, 110, 0.5);
        return;
      case 'dead':
        this.beep({ type: 'sine', from: 330, to: 98, dur: 1.3, gain: 0.26, wet: 0.7 });
        return;
      case 'revive':
      case 'rescue':
        [0, 2, 4, 5, 7].forEach((n, i) => this.beep({ type: 'triangle', from: note(n, 392), dur: 0.32, gain: 0.26, at: i * 0.065, wet: 0.6 }));
        this.hiss({ from: 4000, to: 9000, dur: 0.5, gain: 0.07, wet: 0.4 });
        return;
      case 'grab':
        for (let i = 0; i < 9; i++) this.hiss({ from: 3000 + Math.random() * 2500, dur: 0.03, gain: 0.3, at: i * 0.032, q: 9 });
        this.beep({ type: 'sawtooth', from: 400, to: 58, dur: 0.6, gain: 0.3, wet: 0.5 });
        return;
      case 'scream':
        this.beep({ type: 'sawtooth', from: 620, to: 1080, dur: 0.24, gain: 0.13, wobble: [26, 60], wet: 0.5 });
        this.beep({ type: 'sawtooth', from: 1080, to: 480, dur: 0.42, gain: 0.13, at: 0.2, wobble: [22, 70], wet: 0.6 });
        return;
      case 'knock':
        this.boom(0.6);
        this.hiss({ from: 500, to: 2600, dur: 0.3, gain: 0.34 });
        return;
      case 'warn':
        for (let i = 0; i < 3; i++) {
          this.beep({ type: 'square', from: 620, to: 900, dur: 0.24, gain: 0.11, at: i * 0.5, wet: 0.35 });
          this.beep({ type: 'square', from: 900, to: 620, dur: 0.24, gain: 0.11, at: i * 0.5 + 0.25, wet: 0.35 });
        }
        return;
      case 'horde':
        this.beep({ type: 'sawtooth', from: 73, to: 70, dur: 1.1, gain: 0.36, attack: 0.05, wet: 0.5 });
        this.beep({ type: 'sawtooth', from: 110, to: 104, dur: 1.1, gain: 0.26, attack: 0.05, wet: 0.5 });
        return;
      case 'spawn':
        if (e.kind === 'giant') {
          this.boom(1);
          this.beep({ type: 'sawtooth', from: 92, to: 41, dur: 1.5, gain: 0.5, attack: 0.08, wet: 0.7, wobble: [11, 9] });
        } else if (!this.often('groan', 0.5)) this.beep({ type: 'sawtooth', from: 118, to: 74, dur: 0.5, gain: 0.07, attack: 0.09, wobble: [9, 8], wet: 0.4 });
        return;
      case 'door':
        for (let i = 0; i < 12; i++) this.hiss({ from: 900 + i * 60, dur: 0.05, gain: 0.26, at: i * 0.05, q: 3 });
        this.beep({ type: 'triangle', from: 988, dur: 0.5, gain: 0.3, at: 0.62, wet: 0.7 });
        this.beep({ type: 'triangle', from: 784, dur: 0.8, gain: 0.3, at: 0.86, wet: 0.7 });
        return;
      case 'enter':
        [0, 3, 5].forEach((n, i) => this.beep({ type: 'triangle', from: note(n, 523), dur: 0.4, gain: 0.24, at: i * 0.09, wet: 0.6 }));
        return;
      case 'clear':
        this.hiss({ from: 2200, to: 160, dur: 0.5, gain: 0.34 });
        this.thump(0.9, 120, 0.4);
        return;
      case 'pick':
        [0, 2, 5].forEach((n, i) => this.beep({ type: 'square', from: note(n, 330), dur: 0.16, gain: 0.12, at: i * 0.06, wet: 0.3 }));
        return;
      case 'over':
        if (e.result === 'win') [0, 2, 3, 5, 7, 10].forEach((n, i) => this.beep({ type: 'triangle', from: note(n, 262), dur: 0.7, gain: 0.3, at: i * 0.12, wet: 0.7 }));
        else [7, 5, 3, 0].forEach((n, i) => this.beep({ type: 'sawtooth', from: note(n, 98), dur: 0.8, gain: 0.2, at: i * 0.28, wet: 0.7 }));
        return;
    }
  }

  private boom(power: number): void {
    if (this.often('boom', 0.05)) return;
    this.beep({ from: 125, to: 28, dur: 0.75, gain: power });
    this.hiss({ from: 2600, to: 90, dur: 0.85, gain: 0.7 * power, filter: 'lowpass', q: 0.8, wet: 0.5 });
    this.hiss({ from: 5200, dur: 0.05, gain: 0.4 * power });
  }

  private zapNoise(gain: number): void {
    for (let i = 0; i < 7; i++) this.beep({ type: 'sawtooth', from: 300 + Math.random() * 2200, to: 120, dur: 0.045, gain: gain * 0.6, at: i * 0.026 });
    this.hiss({ from: 5200, to: 1500, dur: 0.24, gain, q: 2 });
  }

  private hero(kind: HeroKind, turn: boolean): void {
    const k = turn ? 0.7 : 1;
    if (kind === 'boxer') {
      this.beep({ type: 'square', from: 98, to: 49, dur: 0.4, gain: 0.32 * k, wet: 0.4 });
      this.thump(k, 240, 0.32);
    } else if (kind === 'courier') this.zapNoise(0.34 * k);
    else if (kind === 'worker') {
      for (const f of [142, 213, 331]) this.beep({ type: 'square', from: f, dur: 0.34, gain: 0.11 * k, wet: 0.5 });
      this.thump(k, 150, 0.4);
    } else [0, 3, 5].forEach((n, i) => this.beep({ type: 'sine', from: note(n, 659), dur: 0.36, gain: 0.2 * k, at: i * 0.05, wet: 0.6 }));
  }
}

/** 配樂：16 分音符的小樂隊，壓力越高樂器越多、越滿 */
class Band {
  private level: number | null = null;
  private smooth = 0;
  private room = 1;
  private step = 0;
  private next = 0;

  constructor(private readonly sound: Sound, private readonly ctx: AudioContext, private readonly bus: AudioNode) {
    setInterval(() => this.fill(), 60);
  }

  set(level: number | null, room: number): void {
    if (this.level === null && level !== null) {
      this.next = this.ctx.currentTime + 0.05;
      this.step = 0;
      this.smooth = level;
    }
    this.level = level;
    this.room = room;
  }

  private fill(): void {
    if (this.level === null || this.ctx.state !== 'running') return;
    const beat = 60 / (104 + this.room * 5) / 4;
    if (this.next < this.ctx.currentTime - 0.3) this.next = this.ctx.currentTime;
    while (this.next < this.ctx.currentTime + 0.22) {
      this.smooth += (this.level - this.smooth) * 0.12;
      this.play(this.step, this.next - this.ctx.currentTime, beat);
      this.step = (this.step + 1) % 128;
      this.next += beat;
    }
  }

  private play(step: number, at: number, beat: number): void {
    const { sound, bus } = this;
    const heat = this.smooth;
    const s = step % 16;
    const bar = Math.floor(step / 16);
    const root = 55 * 2 ** ([0, 0, 3, 5][Math.floor(bar / 2) % 4]! / 12) * 2 ** ((this.room - 1) / 12);
    // 大鼓、小鼓、帽
    if (s === 0 || s === 8 || (heat > 0.45 && (s === 6 || s === 11))) sound.beep({ from: 130, to: 42, dur: 0.17, gain: 0.8, at, bus });
    if (s === 4 || s === 12) sound.hiss({ from: 1900, to: 900, dur: 0.12, gain: 0.34 + heat * 0.2, at, bus });
    if (s % 4 === 2 || (heat > 0.3 && s % 2 === 0) || heat > 0.7) sound.hiss({ from: 8200, dur: 0.03, gain: 0.09 + heat * 0.07, at, q: 2, bus });
    // 貝斯
    const line = [1, 0, 0, 1, 0, 0, 1, 0, 1, 0, 1, 0, 0, 1, 0, 0];
    if (line[s]) sound.beep({ type: 'sawtooth', from: root * (s === 13 ? 1.5 : s === 10 ? 2 : 1), dur: beat * 1.7, gain: 0.3 + heat * 0.12, at, bus });
    // 夜市喇叭聲：五聲音階的小旋律
    const tune = [0, -1, 4, -1, 3, 5, -1, 2, -1, 4, -1, 7, 5, -1, 3, -1];
    const n = tune[(s + bar * 3) % 16]!;
    if (n >= 0 && (bar % 4 !== 3 || heat > 0.5)) sound.beep({ type: 'square', from: note(n, root * 4), dur: beat * 1.3, gain: 0.055 + heat * 0.05, at, wet: 0.35, bus });
    // 壓力高：低音鋸齒和半音，聽了會緊張
    if (heat > 0.55 && s % 4 === 0) sound.beep({ type: 'sawtooth', from: root * 2 * (s === 12 ? 1.06 : 1), dur: beat * 3.4, gain: (heat - 0.5) * 0.4, attack: 0.02, at, bus });
  }
}

/** 導演的壓力 → 配樂的緊張程度 */
export function moodOf(s: GameState): number {
  const base = 0.12 + (s.director.pressure / CONFIG.director.pressure.max) * 0.95;
  return Math.min(1, base + (s.director.hordeAt > 0 ? 0.3 : 0) + (s.doorOpen ? 0.2 : 0));
}
