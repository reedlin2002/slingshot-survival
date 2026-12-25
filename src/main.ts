import { CONFIG, FEEL } from './config.ts';
import { createSandbox, sandboxInput, sandboxStep } from './sim/sandbox.ts';
import { previewShot } from './sim/trial.ts';
import type { GameEvent } from './sim/types.ts';
import { Clock } from './ui/clock.ts';
import { attachDrag, type Aim } from './ui/drag.ts';
import { Fx } from './ui/fx.ts';

// 第一階段：手感測試場。一個角色彈一堆假殭屍。
const canvas = document.querySelector<HTMLCanvasElement>('#stage')!;
const g = canvas.getContext('2d')!;
const state = createSandbox(Number(new URLSearchParams(location.search).get('seed') ?? 1));
const clock = new Clock();
const fx = new Fx();
let aim: Aim | null = null;
let combo = 0;
let prev = { x: state.heroes[0]!.x, y: state.heroes[0]!.y };
const flash = new Map<number, number>();
const view = { scale: 1, x: 0, y: 0, dpr: 1 };

function resize(): void {
  view.dpr = Math.min(2, devicePixelRatio || 1);
  canvas.width = Math.round(innerWidth * view.dpr);
  canvas.height = Math.round(innerHeight * view.dpr);
  const { w, h } = CONFIG.field;
  view.scale = Math.min(innerWidth / w, (innerHeight - 140) / h);
  view.x = (innerWidth - w * view.scale) / 2;
  view.y = (innerHeight - h * view.scale) / 2;
}
addEventListener('resize', resize);
resize();

function react(e: GameEvent): void {
  switch (e.t) {
    case 'wall':
      fx.shake(FEEL.shake.wall);
      fx.burst(e.x, e.y, '#7ae7ff', 4, 120, 2);
      break;
    case 'hit':
      combo = e.combo;
      flash.set(e.enemy, 1);
      clock.freeze(e.dead ? FEEL.hitStop.kill : FEEL.hitStop.hit);
      fx.shake(e.dead ? FEEL.shake.kill : FEEL.shake.hit);
      fx.text(e.x, e.y - 12, String(Math.round(e.damage)), e.dead ? '#ffe14d' : '#fff', 14 + Math.min(12, e.combo));
      fx.burst(e.x, e.y, e.dead ? '#8dff6a' : '#fff', e.dead ? 14 : 5, e.dead ? 260 : 160);
      if (e.dead) fx.ring(e.x, e.y, 8, 34, '#8dff6a');
      break;
    case 'launch':
      combo = 0;
      fx.clearTrail();
      break;
  }
}

attachDrag(canvas, {
  canStart: () => state.phase === 'aim',
  onAim: (a) => (aim = a),
  onFire: (angle) => {
    if (sandboxInput(state, { who: state.turn, angle })) state.events.forEach(react);
  },
});

function draw(): void {
  const hero = state.heroes[0]!;
  const off = fx.shakeOffset();
  g.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);
  g.fillStyle = '#0b0c15';
  g.fillRect(0, 0, innerWidth, innerHeight);
  g.translate(view.x + off.x * view.scale, view.y + off.y * view.scale);
  g.scale(view.scale, view.scale);
  g.fillStyle = '#1b1d2d';
  g.fillRect(0, 0, CONFIG.field.w, CONFIG.field.h);
  g.strokeStyle = '#ff4fd8';
  g.lineWidth = 3;
  g.strokeRect(0, 0, CONFIG.field.w, CONFIG.field.h);

  const x = prev.x + (hero.x - prev.x) * clock.alpha;
  const y = prev.y + (hero.y - prev.y) * clock.alpha;
  fx.drawTrail(g, '#ff6a4d', CONFIG.hero.radius);

  for (const e of state.enemies) {
    const f = flash.get(e.id) ?? 0;
    g.fillStyle = f > 0.5 ? '#fff' : '#7fae5a';
    g.strokeStyle = '#0a0b14';
    g.lineWidth = 4;
    g.beginPath();
    g.arc(e.x, e.y, e.radius * (1 + f * 0.25), 0, Math.PI * 2);
    g.fill();
    g.stroke();
  }
  if (aim?.ready) {
    const p = previewShot(state, 0, aim.angle, 2);
    g.save();
    g.setLineDash([2, 9]);
    g.lineCap = 'round';
    g.lineWidth = 4;
    g.strokeStyle = '#fff';
    g.beginPath();
    p.points.forEach((q, i) => (i ? g.lineTo(q.x, q.y) : g.moveTo(q.x, q.y)));
    g.stroke();
    g.restore();
  }
  g.fillStyle = '#ff6a4d';
  g.strokeStyle = '#fff';
  g.lineWidth = 3.5;
  g.beginPath();
  g.arc(x, y, CONFIG.hero.radius, 0, Math.PI * 2);
  g.fill();
  g.stroke();
  fx.drawOver(g);
  if (combo > 1) {
    g.fillStyle = '#ffe14d';
    g.font = '900 34px system-ui';
    g.textAlign = 'right';
    g.fillText(`${combo} 連擊`, 350, 548);
  }
}

let last = performance.now();
function frame(now: number): void {
  const dt = Math.min(50, now - last);
  last = now;
  const fxMs = clock.advance(dt, () => {
    const h = state.heroes[0]!;
    prev = { x: h.x, y: h.y };
    sandboxStep(state);
    if (state.phase === 'shot') fx.trailPoint(h.x, h.y);
    state.events.forEach(react);
  });
  for (const [id, v] of flash) v < 0.02 ? flash.delete(id) : flash.set(id, v * Math.exp(-dt / 60));
  fx.update(fxMs, dt);
  draw();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

Object.assign(window, { __sandbox: { state, clock } });
