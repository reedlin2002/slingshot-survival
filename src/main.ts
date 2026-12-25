import { CONFIG, FEEL, type EnemyKind, type HeroKind } from './config.ts';
import { applyInput, closeDoorInput, createGame, step } from './sim/game.ts';
import { obstaclesOf } from './sim/geometry.ts';
import { previewShot } from './sim/trial.ts';
import type { GameEvent } from './sim/types.ts';
import { Clock } from './ui/clock.ts';
import { attachDrag, type Aim } from './ui/drag.ts';
import { Fx } from './ui/fx.ts';
import { UPGRADE_TEXT } from './ui/text.ts';

// 暫時的畫面：只求規則玩得動，之後整個換掉。
const canvas = document.querySelector<HTMLCanvasElement>('#stage')!;
const g = canvas.getContext('2d')!;
const state = createGame(Number(new URLSearchParams(location.search).get('seed') ?? 1));
const clock = new Clock();
const fx = new Fx();
let aim: Aim | null = null;
const prev = new Map<string, { x: number; y: number }>();
const flash = new Map<number, number>();
const view = { scale: 1, x: 0, y: 0, dpr: 1 };

const HERO_COLOR: Record<HeroKind, string> = { boxer: '#ff5a3c', courier: '#38c6ff', worker: '#ffd23a', nurse: '#f3a7ff' };
const HERO_LETTER: Record<HeroKind, string> = { boxer: '拳', courier: '快', worker: '工', nurse: '護' };
const ENEMY_COLOR: Record<EnemyKind, string> = { zombie: '#7fae5a', burster: '#ff9d2e', grappler: '#a06bff', giant: '#c0394b' };

const bar = document.createElement('div');
bar.style.cssText = 'position:fixed;left:0;right:0;bottom:8px;display:flex;gap:8px;justify-content:center';
document.body.append(bar);

function button(label: string, run: () => void): void {
  const b = document.createElement('button');
  b.textContent = label;
  b.style.cssText = 'min-height:44px;padding:0 14px;font:700 15px system-ui';
  b.onclick = run;
  bar.append(b);
}

let shown = '';
function refreshButtons(): void {
  const close = closeDoorInput(state);
  const key = `${state.phase}|${close?.who}|${state.room}`;
  if (key === shown) return;
  shown = key;
  bar.replaceChildren();
  if (close) button('關門', () => applyInput(state, close));
  if (state.phase === 'pick') {
    state.offer.forEach((id, i) => button(UPGRADE_TEXT[id].name, () => applyInput(state, { who: 0, angle: i })));
  }
  if (state.phase === 'over') button(state.result === 'win' ? '贏了，再來' : '輸了，再來', () => location.reload());
}

function resize(): void {
  view.dpr = Math.min(2, devicePixelRatio || 1);
  canvas.width = Math.round(innerWidth * view.dpr);
  canvas.height = Math.round(innerHeight * view.dpr);
  const { w, h } = CONFIG.field;
  view.scale = Math.min(innerWidth / w, (innerHeight - 140) / h);
  view.x = (innerWidth - w * view.scale) / 2;
  view.y = 60;
}
addEventListener('resize', resize);
resize();

function react(e: GameEvent): void {
  switch (e.t) {
    case 'launch':
      fx.clearTrail();
      break;
    case 'wall':
      fx.shake(FEEL.shake.wall);
      break;
    case 'hit':
    case 'zap':
      flash.set(e.enemy, 1);
      if (e.t === 'hit') clock.freeze(e.dead ? FEEL.hitStop.kill : FEEL.hitStop.hit);
      fx.shake(e.dead ? FEEL.shake.kill : FEEL.shake.hit);
      fx.text(e.x, e.y - 12, String(Math.round(e.damage)), e.dead ? '#ffe14d' : '#fff');
      break;
    case 'kill':
      fx.burst(e.x, e.y, '#8dff6a', 14, 260);
      break;
    case 'skill':
      fx.ring(e.x, e.y, 10, 90, HERO_COLOR[e.kind]);
      break;
    case 'blast':
      fx.ring(e.x, e.y, 10, e.radius, '#ff9d2e', 420, 8);
      fx.shake(FEEL.shake.heavy);
      break;
    case 'hurt': {
      const h = state.heroes[e.who]!;
      fx.text(h.x, h.y - 18, `-${Math.round(e.damage)}`, '#ff5a6a');
      break;
    }
  }
}

attachDrag(canvas, {
  canStart: () => state.phase === 'aim',
  onAim: (a) => (aim = a),
  onFire: (angle) => {
    if (applyInput(state, { who: state.turn, angle })) state.events.forEach(react);
  },
});

function ball(x: number, y: number, r: number, fill: string, stroke: string, label = ''): void {
  g.fillStyle = fill;
  g.strokeStyle = stroke;
  g.lineWidth = 3.5;
  g.beginPath();
  g.arc(x, y, r, 0, Math.PI * 2);
  g.fill();
  g.stroke();
  g.fillStyle = '#0a0b14';
  g.font = '700 13px system-ui';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(label, x, y);
}

function at(key: string, x: number, y: number): { x: number; y: number } {
  const p = prev.get(key);
  return p ? { x: p.x + (x - p.x) * clock.alpha, y: p.y + (y - p.y) * clock.alpha } : { x, y };
}

function draw(): void {
  const off = fx.shakeOffset();
  g.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);
  g.fillStyle = '#0b0c15';
  g.fillRect(0, 0, innerWidth, innerHeight);
  g.fillStyle = '#fff';
  g.font = '700 15px system-ui';
  g.textAlign = 'left';
  g.textBaseline = 'middle';
  const left = CONFIG.rooms[state.room - 1]!.doorAfter - state.round;
  g.fillText(`第 ${state.room} 間　第 ${state.round + 1} 輪　${state.doorOpen ? '門開了' : `門還有 ${left} 輪`}　輪到 ${HERO_LETTER[state.heroes[state.turn]!.kind]}`, 12, 32);

  g.translate(view.x + off.x * view.scale, view.y + off.y * view.scale);
  g.scale(view.scale, view.scale);
  g.fillStyle = '#1b1d2d';
  g.fillRect(0, 0, CONFIG.field.w, CONFIG.field.h);
  g.fillStyle = state.doorOpen ? '#7dffb0' : '#444a66';
  g.fillRect(CONFIG.exit.x - CONFIG.exit.w / 2, -8, CONFIG.exit.w, 10);
  g.fillStyle = '#59607f';
  for (const o of obstaclesOf(state)) {
    g.beginPath();
    if (o.shape === 'rect') g.rect(o.x - o.w / 2, o.y - o.h / 2, o.w, o.h);
    else g.arc(o.x, o.y, o.r, 0, Math.PI * 2);
    g.fill();
  }
  fx.drawTrail(g, HERO_COLOR[state.heroes[state.turn]!.kind], CONFIG.hero.radius);
  for (const e of state.enemies) {
    const p = at(`e${e.id}`, e.x, e.y);
    ball(p.x, p.y, e.radius, (flash.get(e.id) ?? 0) > 0.5 ? '#fff' : ENEMY_COLOR[e.kind], '#0a0b14', String(Math.ceil(e.hp)));
  }
  if (aim?.ready && state.phase === 'aim') {
    const p = previewShot(state, state.turn, aim.angle, 2);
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
  for (const h of state.heroes) {
    if (h.status === 'inside' || h.status === 'dead') continue;
    const p = at(`h${h.id}`, h.x, h.y);
    g.globalAlpha = h.status === 'down' ? 0.4 : 1;
    ball(p.x, p.y, CONFIG.hero.radius, HERO_COLOR[h.kind], h.id === state.turn ? '#fff' : '#0a0b14', HERO_LETTER[h.kind]);
    g.globalAlpha = 1;
    g.fillStyle = '#fff';
    g.font = '700 10px system-ui';
    g.fillText(String(Math.ceil(h.hp)), p.x, p.y + 24);
  }
  fx.drawOver(g);
}

let last = performance.now();
function frame(now: number): void {
  const dt = Math.min(50, now - last);
  last = now;
  const fxMs = clock.advance(dt, () => {
    prev.clear();
    for (const h of state.heroes) prev.set(`h${h.id}`, { x: h.x, y: h.y });
    for (const e of state.enemies) prev.set(`e${e.id}`, { x: e.x, y: e.y });
    step(state);
    if (state.phase === 'shot' && state.shot) fx.trailPoint(state.shot.x, state.shot.y);
    state.events.forEach(react);
  });
  for (const [id, v] of flash) v < 0.02 ? flash.delete(id) : flash.set(id, v * Math.exp(-dt / 60));
  fx.update(fxMs, dt);
  refreshButtons();
  draw();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

Object.assign(window, { __game: { state, clock } });
