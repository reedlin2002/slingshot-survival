import { FEEL } from '../config.ts';

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  max: number;
  size: number;
  color: string;
}

interface Ring {
  x: number;
  y: number;
  from: number;
  to: number;
  life: number;
  max: number;
  width: number;
  color: string;
}

interface FloatText {
  x: number;
  y: number;
  text: string;
  size: number;
  color: string;
  life: number;
  max: number;
}

/** '#rrggbb' 加上透明度 */
export function alphaColor(hex: string, alpha: number): string {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${n >> 16}, ${(n >> 8) & 255}, ${n & 255}, ${Math.max(0, Math.min(1, alpha))})`;
}

/** 純畫面的東西：碎片、光圈、數字、拖尾、晃動。都不影響遊戲。 */
export class Fx {
  shakeOn = true;

  private particles: Particle[] = [];
  private rings: Ring[] = [];
  private texts: FloatText[] = [];
  /** corner：在這裡轉彎（反彈），拖尾要從這裡重開一段 */
  private trail: { x: number; y: number; age: number; corner: boolean }[] = [];
  private shakePower = 0;

  update(ms: number, realMs: number): void {
    const dt = ms / 1000;
    for (const p of this.particles) {
      p.life -= ms;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= Math.exp(-4 * dt);
      p.vy *= Math.exp(-4 * dt);
    }
    for (const r of this.rings) r.life -= ms;
    for (const t of this.trail) t.age += ms;
    for (const t of this.texts) t.life -= realMs;
    this.particles = this.particles.filter((p) => p.life > 0);
    this.rings = this.rings.filter((r) => r.life > 0);
    this.texts = this.texts.filter((t) => t.life > 0);
    this.trail = this.trail.filter((t) => t.age < FEEL.trail);
    this.shakePower *= Math.exp((-3 * realMs) / FEEL.shake.decay);
    if (this.shakePower < 0.05) this.shakePower = 0;
  }

  shake(power: number): void {
    if (this.shakeOn) this.shakePower = Math.max(this.shakePower, power);
  }

  shakeOffset(): { x: number; y: number } {
    if (this.shakePower === 0) return { x: 0, y: 0 };
    const a = Math.random() * Math.PI * 2;
    return { x: Math.cos(a) * this.shakePower, y: Math.sin(a) * this.shakePower };
  }

  burst(x: number, y: number, color: string, count: number, speed: number, size = 3): void {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const v = speed * (0.35 + Math.random() * 0.65);
      const max = 260 + Math.random() * 260;
      this.particles.push({
        x,
        y,
        vx: Math.cos(a) * v,
        vy: Math.sin(a) * v,
        life: max,
        max,
        size: size * (0.6 + Math.random() * 0.8),
        color,
      });
    }
  }

  ring(x: number, y: number, from: number, to: number, color: string, ms = 320, width = 4): void {
    this.rings.push({ x, y, from, to, life: ms, max: ms, width, color });
  }

  text(x: number, y: number, text: string, color: string, size = 15): void {
    this.texts.push({ x, y, text, size, color, life: FEEL.number, max: FEEL.number });
  }

  trailPoint(x: number, y: number): void {
    const n = this.trail.length;
    const a = this.trail[n - 2];
    const b = this.trail[n - 1];
    if (a && b) {
      const cross = (b.x - a.x) * (y - b.y) - (b.y - a.y) * (x - b.x);
      const dot = (b.x - a.x) * (x - b.x) + (b.y - a.y) * (y - b.y);
      if (dot <= 0 || Math.abs(cross) > dot * 0.02) b.corner = true;
    }
    this.trail.push({ x, y, age: 0, corner: false });
  }

  clearTrail(): void {
    this.trail.length = 0;
  }

  /** 每段直線畫成一條漸層錐形，不會有圓頭線段互相疊加的痕跡 */
  drawTrail(g: CanvasRenderingContext2D, color: string, radius: number): void {
    const t = this.trail;
    if (t.length < 2) return;
    g.save();
    g.globalCompositeOperation = 'lighter';
    let from = 0;
    for (let i = 1; i < t.length; i++) {
      if (!t[i]!.corner && i < t.length - 1) continue;
      const a = t[from]!;
      const b = t[i]!;
      from = i;
      const len = Math.hypot(b.x - a.x, b.y - a.y);
      if (len < 0.5) continue;
      const ka = 1 - a.age / FEEL.trail;
      const kb = 1 - b.age / FEEL.trail;
      const nx = -(b.y - a.y) / len;
      const ny = (b.x - a.x) / len;
      const wa = radius * 0.85 * ka;
      const wb = radius * 0.85 * kb;
      const grad = g.createLinearGradient(a.x, a.y, b.x, b.y);
      grad.addColorStop(0, alphaColor(color, 0.55 * ka * ka));
      grad.addColorStop(1, alphaColor(color, 0.55 * kb * kb));
      g.fillStyle = grad;
      g.beginPath();
      g.moveTo(a.x + nx * wa, a.y + ny * wa);
      g.lineTo(b.x + nx * wb, b.y + ny * wb);
      g.lineTo(b.x - nx * wb, b.y - ny * wb);
      g.lineTo(a.x - nx * wa, a.y - ny * wa);
      g.fill();
    }
    g.restore();
  }

  drawOver(g: CanvasRenderingContext2D): void {
    g.save();
    for (const r of this.rings) {
      const k = 1 - r.life / r.max;
      const ease = 1 - (1 - k) ** 3;
      g.globalAlpha = 1 - k;
      g.strokeStyle = r.color;
      g.lineWidth = r.width * (1 - k * 0.7);
      g.beginPath();
      g.arc(r.x, r.y, r.from + (r.to - r.from) * ease, 0, Math.PI * 2);
      g.stroke();
    }
    for (const p of this.particles) {
      const k = p.life / p.max;
      g.globalAlpha = Math.min(1, k * 2);
      g.fillStyle = p.color;
      g.beginPath();
      g.arc(p.x, p.y, p.size * k, 0, Math.PI * 2);
      g.fill();
    }
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.lineJoin = 'round';
    for (const t of this.texts) {
      const k = 1 - t.life / t.max;
      const pop = k < 0.12 ? 0.6 + (k / 0.12) * 0.7 : k < 0.24 ? 1.3 - ((k - 0.12) / 0.12) * 0.3 : 1;
      g.globalAlpha = k > 0.7 ? (1 - k) / 0.3 : 1;
      g.font = `900 ${t.size * pop}px system-ui, "PingFang TC", "Microsoft JhengHei", sans-serif`;
      g.strokeStyle = '#0a0b14';
      g.lineWidth = 4;
      const y = t.y - 22 * (1 - (1 - k) ** 2);
      g.strokeText(t.text, t.x, y);
      g.fillStyle = t.color;
      g.fillText(t.text, t.x, y);
    }
    g.restore();
  }
}
