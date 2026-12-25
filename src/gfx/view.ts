import * as THREE from 'three';
import { CONFIG, type HeroKind } from '../config.ts';
import type { Enemy, GameEvent, GameState, Hero } from '../sim/types.ts';
import type { Forecast, Preview } from '../sim/trial.ts';
import { Fx } from './fx.ts';
import { HERO_COLOR, heroRigs } from './heroes.ts';
import { Kit } from './kit.ts';
import * as moves from './moves.ts';
import { plainLook, restPose, RigPool, type Look, type Pose, type RigDef } from './rig.ts';
import { CELL, tone } from './sprites.ts';
import type { Stage } from './stage.ts';
import { propKits } from './street.ts';
import { undeadRigs, ZOMBIE_LOOKS, type UndeadLook } from './undead.ts';

/** 模型比碰撞圓大一點，手機上才看得清楚 */
const SIZE: Record<UndeadLook | 'hero', number> = {
  hero: 1.28, office: 1.26, uncle: 1.26, vendor: 1.26, burster: 1.08, grappler: 1.02, giant: 1.02,
};

/** 噴出來的漿是什麼顏色 */
const GOO: Record<UndeadLook, string> = {
  office: '#7dff5a', uncle: '#5ad0ff', vendor: '#d4ff3a', burster: '#ff8a1f', grappler: '#ff3df0', giant: '#a08cff',
};

/** 身高：血條、記號放在頭上多高 */
const TALL: Record<UndeadLook, number> = { office: 52, uncle: 52, vendor: 56, burster: 50, grappler: 74, giant: 118 };

const angleLerp = (a: number, b: number, k: number) => {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return a + d * k;
};

/** 畫面上的一個人：記住上一步的位置，兩步之間用內插，慢動作才會順 */
interface Actor {
  px: number;
  py: number;
  x: number;
  y: number;
  yaw: number;
  /** 各種反應剩幾毫秒 */
  hurt: number;
  squash: number;
  cheer: number;
  act: number;
  spawn: number;
  /** 從場外跳進來的方向 */
  fromX: number;
  fromY: number;
  walk: number;
  seed: number;
}

interface Corpse {
  look: UndeadLook;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  yaw: number;
  spin: number;
  age: number;
  life: number;
}

function newActor(x: number, y: number, seed: number): Actor {
  return { px: x, py: y, x, y, yaw: 0, hurt: 0, squash: 0, cheer: 0, act: 0, spawn: 0, fromX: 0, fromY: 0, walk: seed, seed };
}

/** 正在瞄準時要畫的東西 */
export interface AimView {
  who: number;
  /** 從哪裡彈：飛行中就是當下的位置 */
  x: number;
  y: number;
  angle: number;
  /** 0–1，拉多滿 */
  pull: number;
  ready: boolean;
  preview: Preview | null;
}

const LINK = 9;

/** 把遊戲狀態變成畫面。只讀狀態和事件，不會改到規則。 */
export class View {
  readonly fx: Fx;
  private readonly heroes = {} as Record<HeroKind, RigPool>;
  private readonly undead = {} as Record<UndeadLook, RigPool>;
  private readonly props = {} as Record<'gas' | 'power' | 'tire', RigPool>;
  private readonly links: RigPool;
  private readonly poses = new Map<RigPool, Pose>();
  private readonly hero: Actor[] = [];
  private readonly foes = new Map<number, Actor>();
  private readonly corpses: Corpse[] = [];
  /** 機關剛被撞的晃動 */
  private readonly wobble = new Map<number, number>();
  private room = 0;
  private time = 0;
  /** 鉤子飛出去的進度：哪隻鉤手、從哪裡拉 */
  private readonly pulls = new Map<number, { fromX: number; fromY: number; age: number }>();
  /** 屍潮預告 */
  private warnEdge: string | null = null;
  /** 最近一發飛到哪、往哪飛。停下來的那一步也會打到人，那時 state.shot 已經清掉了 */
  private flight = { who: 0, x: 0, y: 0, dx: 0, dy: -1, speed: 0 };
  /** 開場用的標題畫面：人站在門口擺姿勢 */
  pose: 'play' | 'title' | 'win' | 'lose' = 'play';

  constructor(private readonly stage: Stage) {
    this.fx = new Fx(stage);
    for (const [k, def] of Object.entries(heroRigs())) this.heroes[k as HeroKind] = this.pool(def, 1);
    for (const [k, def] of Object.entries(undeadRigs())) this.undead[k as UndeadLook] = this.pool(def, ZOMBIE_LOOKS.includes(k as UndeadLook) ? 34 : k === 'giant' ? 2 : 8);
    for (const [k, kit] of Object.entries(propKits())) this.props[k as 'gas'] = this.pool({ body: { geo: kit.build(), pivot: [0, 0, 0] } }, 6);
    const link = new Kit().ring(3.4, 1.15, { c: 0xc4cbe4, gloss: 1 }, { scale: [1.35, 1, 1] }, 1, 10);
    this.links = this.pool({ body: { geo: link.build(), pivot: [0, 0, 0] } }, 90);
  }

  private pool(def: RigDef, n: number): RigPool {
    const p = new RigPool(def, n);
    this.poses.set(p, restPose(def));
    this.stage.root.add(p.group);
    return p;
  }

  /** 角色現在畫在哪裡（場地座標），給鏡頭和拖曳用 */
  heroAt(i: number, alpha: number): { x: number; y: number } {
    const a = this.hero[i]!;
    return { x: a.px + (a.x - a.px) * alpha, y: a.py + (a.y - a.py) * alpha };
  }

  /** 趁玩家在看別的畫面，先把這一間的街景蓋好 */
  prepare(s: GameState, room: number): void {
    if (room !== this.room) this.stage.prepare(room, s.seed + room * 13);
  }

  /** 換場景、整局重來 */
  sync(s: GameState): void {
    if (s.room !== this.room) {
      this.room = s.room;
      this.stage.setRoom(s.room, s.seed + s.room * 13);
    }
    this.fx.clear();
    this.foes.clear();
    this.corpses.length = 0;
    this.pulls.clear();
    this.warnEdge = null;
    s.heroes.forEach((h, i) => {
      this.hero[i] = newActor(h.x, h.y, i * 1.7);
    });
    for (const e of s.enemies) this.foes.set(e.id, newActor(e.x, e.y, e.id));
  }

  /** 每走一步模擬就呼叫一次：記位置、把事件變成特效 */
  onStep(s: GameState): void {
    s.heroes.forEach((h, i) => this.track(this.hero[i]!, h));
    if (s.shot) {
      const { who, x, y, dx, dy, speed } = s.shot;
      this.flight = { who, x, y, dx, dy, speed };
    }
    const alive = new Set<number>();
    for (const e of s.enemies) {
      alive.add(e.id);
      const a = this.foes.get(e.id);
      if (a) this.track(a, e);
      else this.foes.set(e.id, newActor(e.x, e.y, e.id));
    }
    for (const e of s.events) this.event(s, e);
    for (const id of this.foes.keys()) if (!alive.has(id)) this.foes.delete(id);
  }

  private track(a: Actor, p: { x: number; y: number }): void {
    a.px = a.x;
    a.py = a.y;
    a.x = p.x;
    a.y = p.y;
  }

  private lookOf(e: { id: number; kind: Enemy['kind'] }): UndeadLook {
    return e.kind === 'zombie' ? ZOMBIE_LOOKS[e.id % ZOMBIE_LOOKS.length]! : e.kind;
  }

  private event(s: GameState, e: GameEvent): void {
    const { fx, stage } = this;
    const flying = this.flight;
    switch (e.t) {
      case 'room':
        this.sync(s);
        return;
      case 'turn':
        this.hero[e.who]!.cheer = 380;
        return;
      case 'launch': {
        const h = s.heroes[e.who]!;
        const back = Math.atan2(-flying.dy, -flying.dx);
        const color = HERO_COLOR[h.kind];
        fx.ring(h.x, h.y, 14, 56, color, 260, 1.6, CELL.ring);
        fx.puffs(h.x, h.y, 9, '#b9b0dc', 20, 170, back);
        fx.sparks(h.x, 12, h.y, 14, color, 420, back, 0.5);
        stage.lamp(h.x, 30, h.y, 170, tone(color), 3, 260);
        stage.thump(0.5);
        stage.shake(0.22);
        return;
      }
      case 'turnShot': {
        const color = HERO_COLOR[e.kind];
        fx.star(e.x, 20, e.y, 62, color);
        fx.ring(e.x, e.y, 6, e.radius || 54, color, 340, 3.4);
        fx.ring(e.x, e.y, 4, (e.radius || 54) * 1.12, '#ffffff', 230, 1.8, CELL.ring);
        fx.sparks(e.x, 16, e.y, 22, color, 560, e.angle + Math.PI, 0.6);
        stage.lamp(e.x, 40, e.y, 250, tone(color), 5, 340);
        stage.thump(0.9);
        stage.shake(0.36);
        if (e.kind === 'worker') {
          fx.scorch(e.x, e.y, 90);
          fx.debris(e.x, 6, e.y, 14, '#5b5478', 260);
          fx.puffs(e.x, e.y, 12, '#8a80ac', 28, 210);
        } else if (e.kind === 'nurse') {
          for (let i = 0; i < 6; i++) fx.icon(e.x + Math.cos(i) * 34, 24, e.y + Math.sin(i) * 34, CELL.plus, '#7dffd6', 17, 720);
        }
        return;
      }
      case 'wall': {
        this.hero[flying.who]!.squash = 150;
        const color = HERO_COLOR[s.heroes[flying.who]!.kind];
        const dir = Math.atan2(flying.dy, flying.dx);
        fx.sparks(e.x, 12, e.y, 9, '#ffffff', 330, dir, 1);
        fx.ring(e.x, e.y, 4, 30, color, 200, 2.2);
        stage.lamp(e.x, 16, e.y, 110, tone(color), 2.4, 180);
        stage.shake(0.1);
        return;
      }
      case 'hit': {
        const foe = this.foes.get(e.enemy);
        const h = s.heroes[flying.who]!;
        const color = HERO_COLOR[h.kind];
        const dir = Math.atan2(e.y - flying.y, e.x - flying.x);
        const mx = e.x - Math.cos(dir) * 8;
        const my = e.y - Math.sin(dir) * 8;
        const heat = Math.min(1, e.combo / 14);
        fx.star(mx, 24, my, 34 + heat * 22 + (e.dead ? 10 : 0), color);
        fx.sparks(mx, 22, my, 10 + Math.round(heat * 10), color, 420 + heat * 260, dir, 0.9);
        fx.number(e.x, 50, e.y, e.damage, e.combo >= 10 ? '#ff5cc8' : e.combo >= 5 ? '#ffe14d' : '#ffffff', 20 + heat * 13);
        stage.lamp(mx, 24, my, 120, tone(color), 2.6, 160);
        stage.shake(e.dead ? 0.2 : 0.14);
        stage.thump(0.18 + heat * 0.3);
        if (foe) foe.hurt = 170;
        return;
      }
      case 'bump':
        fx.star(e.x, 22, e.y, 28, '#ffe14d');
        fx.sparks(e.x, 18, e.y, 8, '#ffe14d', 330);
        fx.puffs(e.x, e.y, 3, '#b9b0dc', 13, 60);
        stage.shake(0.1);
        return;
      case 'zap': {
        const foe = this.foes.get(e.enemy);
        if (foe) foe.hurt = 170;
        const color = { skill: '#8ff0ff', blast: '#ffb04a', spark: '#9ffcff', move: '#ffffff', bump: '#ffe14d', slam: '#ffb04a', shock: '#8ff6ff' }[e.source];
        fx.number(e.x, 46, e.y, e.damage, color, 17);
        if (e.source === 'slam') {
          fx.puffs(e.x, e.y, 5, '#b9b0dc', 16, 90);
          fx.star(e.x, 18, e.y, 24, '#ffb04a');
          stage.shake(0.1);
        }
        return;
      }
      case 'kill':
        this.kill(s, e);
        return;
      case 'skill': {
        const color = HERO_COLOR[e.kind];
        this.hero[e.who]!.cheer = 520;
        fx.glow(e.x, 26, e.y, 120, color, 260, 0.5);
        stage.lamp(e.x, 40, e.y, 240, tone(color), 4, 320);
        stage.shake(0.24);
        stage.thump(0.5);
        if (e.kind === 'boxer') {
          const r = CONFIG.heroes.boxer.skill.radius;
          fx.ring(e.x, e.y, 10, r, color, 330, 3.6);
          fx.ring(e.x, e.y, 10, r * 0.8, '#fff2d0', 260, 2.4, CELL.ring);
          fx.star(e.x, 24, e.y, 70, color);
          fx.debris(e.x, 5, e.y, 10, '#5b5478', 240);
        } else if (e.kind === 'courier') {
          for (const t of e.targets) fx.bolt(e.x, 34, e.y, t.x, 22, t.y, color, 6);
        } else if (e.kind === 'worker') {
          this.cross(e.x, e.y, color);
        } else {
          fx.ring(e.x, e.y, 8, 120, '#7dffd6', 460, 2.6);
          for (const h of s.heroes) if (h.status === 'ready') fx.icon(h.x, 46, h.y, CELL.heart, '#ff8fc8', 20);
        }
        return;
      }
      case 'spark':
        for (const t of e.targets) fx.bolt(e.x, 24, e.y, t.x, 22, t.y, '#9ffcff', 5);
        return;
      case 'heal': {
        const h = s.heroes[e.who]!;
        fx.number(h.x, 54, h.y, e.amount, '#7dffb0', 19, '+');
        for (let i = 0; i < 3; i++) fx.icon(h.x + (i - 1) * 13, 20 + i * 4, h.y, CELL.plus, '#7dffb0', 10, 560);
        return;
      }
      case 'hurt': {
        const h = s.heroes[e.who]!;
        const a = this.hero[e.who]!;
        a.hurt = 260;
        fx.number(h.x, 56, h.y, e.damage, '#ff4d5e', 21, '-');
        if (e.source === 'bite') {
          fx.bitmark(h.x, 28, h.y);
          for (const f of s.enemies) if (f.kind === 'zombie' && Math.hypot(f.x - h.x, f.y - h.y) < 34) this.foes.get(f.id)!.act = 300;
        }
        fx.sparks(h.x, 24, h.y, 7, '#ff4d5e', 220);
        stage.shake(e.source === 'punch' ? 0.6 : 0.14);
        return;
      }
      case 'down': {
        const h = s.heroes[e.who]!;
        fx.ring(h.x, h.y, 10, 70, '#ff3048', 460, 2.4);
        fx.puffs(h.x, h.y, 8, '#8a80ac', 22, 90);
        stage.flash(tone('#ff1030'), 0.22);
        stage.shake(0.5);
        return;
      }
      case 'dead': {
        const h = s.heroes[e.who]!;
        fx.icon(h.x, 40, h.y, CELL.skull, '#c9c4e8', 34, 1100);
        return;
      }
      case 'revive':
      case 'rescue': {
        const h = s.heroes[e.who]!;
        const color = HERO_COLOR[h.kind];
        this.hero[e.who]!.cheer = 1000;
        if (e.by >= 0) this.hero[e.by]!.cheer = 1000;
        fx.ring(h.x, h.y, 10, 104, '#ffe89a', 520, 3);
        fx.ring(h.x, h.y, 6, 74, color, 420, 3);
        fx.star(h.x, 30, h.y, 72, '#ffe89a');
        for (let i = 0; i < 7; i++) fx.icon(h.x + Math.cos(i * 0.9) * 26, 26, h.y + Math.sin(i * 0.9) * 26, i % 2 ? CELL.heart : CELL.star, i % 2 ? '#ff8fc8' : '#ffe89a', 18, 900);
        stage.lamp(h.x, 50, h.y, 280, tone('#ffd98a'), 4.6, 700);
        stage.thump(0.7);
        if (e.t === 'rescue') fx.debris(h.x, 24, h.y, 10, '#c4cbe4', 260);
        return;
      }
      case 'grab': {
        this.pulls.set(e.enemy, { fromX: e.fromX, fromY: e.fromY, age: 0 });
        const h = s.heroes[e.who]!;
        fx.star(e.fromX, 26, e.fromY, 48, '#ff3df0');
        fx.icon(h.x, 62, h.y, CELL.lock, '#ff7df5', 30, 900);
        stage.flash(tone('#ff20d0'), 0.12);
        stage.shake(0.45);
        return;
      }
      case 'scream': {
        const h = s.heroes[e.who]!;
        for (let i = 0; i < 3; i++) fx.ring(h.x, h.y, 14 + i * 8, 90 + i * 46, '#ff5cc8', 420 + i * 160, 1.6, CELL.ring, 26);
        return;
      }
      case 'knock': {
        const foe = this.foes.get(e.enemy);
        if (foe) foe.act = 520;
        fx.star(e.fromX, 26, e.fromY, 86, '#ff5a3c');
        fx.ring(e.fromX, e.fromY, 10, 96, '#ff5a3c', 380, 3);
        fx.debris(e.fromX, 6, e.fromY, 12, '#5b5478', 300);
        stage.thump(1);
        stage.shake(0.7);
        return;
      }
      case 'blast': {
        const color = e.source === 'bomb' ? '#ffe14d' : '#ff7a26';
        fx.blast(e.x, e.y, e.radius, color);
        stage.shake(e.source === 'bomb' ? 0.4 : 0.66);
        stage.thump(e.source === 'bomb' ? 0.6 : 1);
        return;
      }
      case 'prop':
        this.wobble.set(e.prop, 420);
        if (e.kind === 'power') {
          const r = CONFIG.props.power.reach;
          fx.ring(e.x, e.y, 12, r, '#5af0ff', 420, 3.2);
          for (const t of e.targets) fx.bolt(e.x, 44, e.y, t.x, 24, t.y, '#5af0ff', 6);
          fx.sparks(e.x, 40, e.y, 26, '#8ff6ff', 460);
          stage.lamp(e.x, 50, e.y, 330, tone('#5af0ff'), 5, 460);
          stage.shake(0.36);
        } else if (e.kind === 'tire') {
          fx.ring(e.x, e.y, 12, 44, '#4dffa1', 280, 3);
          fx.sparks(e.x, 16, e.y, 10, '#4dffa1', 360);
        }
        return;
      case 'enter':
        fx.ring(CONFIG.exit.x, 6, 14, 92, '#ffd98a', 480, 3);
        fx.glow(CONFIG.exit.x, 30, 0, 150, '#ffb45a', 460, 0.7);
        return;
      case 'spawn':
        this.arrive(s, e.enemy);
        return;
      case 'warn':
        this.warnEdge = e.edge;
        return;
      case 'horde':
      case 'relief':
        this.warnEdge = null;
        return;
      case 'door':
        stage.door = 1;
        stage.shake(0.3);
        fx.puffs(CONFIG.exit.x, 8, 10, '#ffd9a0', 24, 130, Math.PI / 2);
        return;
      case 'clear':
        this.warnEdge = null;
        return;
    }
  }

  /** 工人的十字衝擊：四個方向各一道裂地的光 */
  private cross(x: number, z: number, color: string): void {
    const { w, h } = CONFIG.field;
    const arms = [[0, x < w ? w - x : 0], [Math.PI, x], [Math.PI / 2, h - z], [-Math.PI / 2, z]] as const;
    for (const [dir, len] of arms) {
      const cx = x + Math.cos(dir) * len * 0.5;
      const cz = z + Math.sin(dir) * len * 0.5;
      this.fx.beam(cx, cz, dir, len, CONFIG.heroes.worker.skill.width, color);
      for (let d = 24; d < len; d += 34) this.fx.debris(x + Math.cos(dir) * d, 4, z + Math.sin(dir) * d, 2, '#5b5478', 150);
    }
    this.fx.star(x, 20, z, 74, color);
  }

  private arrive(s: GameState, id: number): void {
    const e = s.enemies.find((v) => v.id === id);
    if (!e) return;
    const a = newActor(e.x, e.y, e.id);
    const { w, h } = CONFIG.field;
    // 從最近的場邊跳進來
    const gaps = [e.x, w - e.x, e.y, h - e.y];
    const side = gaps.indexOf(Math.min(...gaps));
    a.fromX = side === 0 ? -46 : side === 1 ? 46 : 0;
    a.fromY = side === 2 ? -30 : side === 3 ? 40 : 0;
    a.spawn = s.round === 0 && s.phase !== 'spawn' ? 1 : 420;
    this.foes.set(id, a);
    if (e.kind === 'giant') {
      this.stage.shake(1);
      this.fx.ring(e.x, e.y, 20, 170, '#ff3b4a', 700, 2.6);
      this.fx.puffs(e.x, e.y, 16, '#8a80ac', 40, 220);
    }
  }

  private kill(s: GameState, e: Extract<GameEvent, { t: 'kill' }>): void {
    const { fx, stage } = this;
    const look = this.lookOf({ id: e.enemy, kind: e.kind });
    const a = this.foes.get(e.enemy);
    const color = GOO[look];
    const big = e.kind === 'giant' ? 3 : e.kind === 'grappler' ? 1.7 : 1;
    fx.goo(e.x, e.y, color, 56 * big);
    fx.debris(e.x, 20, e.y, Math.round(5 * big), color, 210);
    fx.glow(e.x, 22, e.y, 64 * big, color, 180, 0.6);
    stage.shake(0.1 * big);
    if (e.kind === 'burster') return;
    const shot = s.shot;
    const speed = shot && !shot.done ? Math.min(560, 170 + shot.speed * 0.42) : 190;
    const dir = shot && !shot.done ? Math.atan2(e.y - shot.y, e.x - shot.x) : Math.random() * 6.3;
    if (this.corpses.length > 24) this.corpses.shift();
    this.corpses.push({
      look, x: e.x, y: 6, z: e.y, vx: Math.cos(dir) * speed, vz: Math.sin(dir) * speed, vy: 210 + Math.random() * 190,
      yaw: a?.yaw ?? 0, spin: 9 + Math.random() * 9, age: 0, life: big > 1 ? 760 : 460 + Math.random() * 160,
    });
    if (big > 1) {
      fx.blast(e.x, e.y, 70 * big, color);
      stage.shake(0.8);
      stage.thump(1);
    }
  }

  /** 每一幀：擺姿勢、畫標記、送出去 */
  frame(s: GameState, alpha: number, ms: number, aim: AimView | null, danger: Forecast | null, lesson = false): void {
    this.time += ms / 1000;
    const pools = [...Object.values(this.heroes), ...Object.values(this.undead), ...Object.values(this.props), this.links];
    pools.forEach((p) => p.begin());
    const hit = new Set(aim?.preview?.enemies ?? []);
    const doomed = new Set(aim?.preview?.deaths ?? []);
    s.heroes.forEach((h, i) => this.drawHero(s, h, this.hero[i]!, alpha, ms, aim, danger));
    // 通關合照只拍人
    if (this.pose !== 'win') {
      for (const e of s.enemies) {
        const a = this.foes.get(e.id);
        if (a) this.drawEnemy(s, e, a, alpha, ms, hit.has(e.id), doomed.has(e.id), danger);
      }
      this.drawCorpses(ms);
      this.drawProps(s, ms);
      this.drawMarks(s, aim);
      if (lesson && s.shot) this.drawLesson(s.shot.x, s.shot.y);
    }
    pools.forEach((p) => p.end());
    this.fx.update(ms);
  }

  /** 腳底在哪、面向哪、往前倒多少，算成矩陣。center 是翻滾的中心高度。 */
  private place(x: number, y: number, z: number, yaw: number, size: number, tilt = 0, roll = 0, center = 0, squash = 1): THREE.Matrix4 {
    const m = new THREE.Matrix4().makeTranslation(x, y, z);
    const t = new THREE.Matrix4();
    m.multiply(t.makeRotationX(-this.stage.lean(z)));
    m.multiply(t.makeRotationY(yaw));
    if (center) m.multiply(t.makeTranslation(0, center * size, 0));
    if (tilt) m.multiply(t.makeRotationX(tilt));
    if (roll) m.multiply(t.makeRotationZ(roll));
    const wide = 1 / Math.sqrt(squash);
    m.multiply(t.makeScale(size * wide, size * squash, size * wide));
    if (center) m.multiply(t.makeTranslation(0, -center, 0));
    return m;
  }

  private drawHero(s: GameState, h: Hero, a: Actor, alpha: number, ms: number, aim: AimView | null, danger: Forecast | null): void {
    // 場上看不到已經進門的人；通關合照反過來，只拍有進門的
    if (h.status === 'inside' ? this.pose === 'play' : this.pose === 'win') return;
    const { fx, stage } = this;
    const pool = this.heroes[h.kind];
    const pose = this.poses.get(pool)!;
    moves.reset(pose);
    const look = plainLook();
    const t = this.time;
    let x = a.px + (a.x - a.px) * alpha;
    let z = a.py + (a.y - a.py) * alpha;
    let y = 0;
    let tilt = 0;
    let roll = 0;
    let center = 0;
    let size = SIZE.hero;
    let squash = 1;
    let facing = Math.sin(a.seed * 3) * 0.35;
    const color = HERO_COLOR[h.kind];
    const mine = s.turn === h.id && this.pose === 'play';
    const flying = s.shot && s.shot.who === h.id && !s.shot.done ? s.shot : null;
    const aiming = aim && aim.who === h.id ? aim : null;
    for (const k of ['hurt', 'squash', 'cheer'] as const) a[k] = Math.max(0, a[k] - ms);

    if (flying) {
      const dir = aiming?.ready ? aiming.angle : Math.atan2(flying.dy, flying.dx);
      facing = Math.atan2(Math.cos(dir), Math.sin(dir));
      moves.heroFly(pose, h.kind, t, a.seed);
      center = 24;
      tilt = 1.25;
      y = 5;
      roll = h.kind === 'courier' ? Math.sin(t * 9) * 0.5 : flying.pierce > 0 || flying.nextHit > 1 ? t * 22 : Math.sin(t * 13) * 0.22;
      squash = a.squash > 0 ? 1 - 0.42 * (a.squash / 150) : 1 + Math.min(0.2, flying.speed / 6000);
      const heat = Math.min(1, flying.combo / 12);
      const trail = flying.combo >= 12 ? '#ff4dc4' : flying.combo >= 6 ? '#ffd23c' : color;
      const dx = Math.cos(Math.atan2(flying.dy, flying.dx));
      const dz = Math.sin(Math.atan2(flying.dy, flying.dx));
      fx.follow(x - dx * 9, 17, z - dz * 9, trail, 9 + heat * 8 + Math.min(5, flying.speed / 230), heat);
      stage.aura(0, x, 34, z, 170 + heat * 70, tone(trail), 1.7 + heat * 1.6);
      if (Math.random() < 0.35 + heat * 0.5) fx.sparks(x, 16, z, 1, trail, 130, Math.atan2(-dz, -dx), 0.8);
      a.yaw = facing;
    } else if (h.status === 'down' || h.status === 'dead') {
      moves.heroDown(pose, t, a.seed, h.status === 'dead');
      facing = 0.5 + a.seed;
      tilt = -1.42;
      y = 9;
      look.misc[2] = h.status === 'dead' ? 1 : 0.45;
    } else if (h.status === 'grabbed') {
      moves.heroGrabbed(pose, t, a.seed);
      y = 13 + Math.sin(t * 6) * 2;
      facing = Math.sin(t * 2.3) * 0.4;
      look.line = [1.6, 0.2, 1.4, 0.9 + Math.sin(t * 9) * 0.4];
    } else {
      if (aiming) {
        facing = Math.atan2(Math.cos(aiming.angle), Math.sin(aiming.angle));
        moves.heroLoad(pose, t, aiming.pull);
        // 往拉的方向後退，像上了膛
        x -= Math.cos(aiming.angle) * aiming.pull * 15;
        z -= Math.sin(aiming.angle) * aiming.pull * 15;
        a.yaw = facing;
      } else {
        moves.heroIdle(pose, h.kind, t, a.seed, mine && s.phase === 'aim' ? 1 : 0);
        if (this.pose !== 'play') facing = 0;
        else if (!mine) {
          // 有殭屍靠近就轉過去盯著
          let near = 120;
          for (const e of s.enemies) {
            const d = Math.hypot(e.x - h.x, e.y - h.y);
            if (d < near) {
              near = d;
              facing = Math.atan2(e.x - h.x, e.y - h.y);
            }
          }
        }
      }
      if (this.pose === 'win' || (a.cheer > 0 && this.pose !== 'lose')) moves.heroCheer(pose, t, a.seed);
      if (this.pose === 'lose') moves.heroDown(pose, t, a.seed, true);
      if (mine) look.line = [...tone(color).toArray(), 0.55 + Math.sin(t * 6) * 0.25] as Look['line'];
      if (mine) stage.aura(0, x, 40, z, 150, tone(color), 0.9);
    }
    if (a.hurt > 0) {
      const k = a.hurt / 260;
      look.tint = [1.6, 0.12, 0.2, k * 0.75];
      x += Math.sin(t * 90) * 2.4 * k;
    }
    a.yaw = angleLerp(a.yaw, facing, 1 - Math.exp(-ms / 70));
    pool.add(this.place(x, y, z, a.yaw, size, tilt, roll, center, squash), pose, look);
    if (this.pose === 'play') this.heroMarks(s, h, x, z, color, mine, flying !== null, danger, aiming !== null);
  }

  /** 腳下的血環、頭上的記號 */
  private heroMarks(s: GameState, h: Hero, x: number, z: number, color: string, mine: boolean, flying: boolean, danger: Forecast | null, aiming: boolean): void {
    const { fx } = this;
    const t = this.time;
    const hp = h.hp / CONFIG.hero.maxHp;
    const low = hp < 0.35;
    if (!flying && h.status !== 'dead') {
      const w = 50;
      fx.floor.push({ x, y: 0.8, z, w: w + 6, h: w + 6, cell: CELL.dot, mode: 1, color: tone('#07040f'), a: 0.42 });
      if (h.status !== 'down') {
        fx.floor.push({ x, y: 0.9, z, w, h: w, cell: CELL.ring, mode: 1, color: tone('#2a2146'), a: 0.95 });
        const c = low ? '#ff3048' : color;
        for (const k of [1, 0.93]) fx.floor.push({ x, y: 1, z, w: w * k, h: w * k, cell: CELL.ring, mode: 1, color: tone(c), arc: hp, boost: low ? 1.5 + 0.8 * Math.sin(t * 9) : 1, a: 1 });
      }
      if (mine && s.phase === 'aim') {
        fx.floor.push({ x, y: 0.7, z, w: 70, h: 70, rot: t * 1.2, cell: CELL.dash, mode: 1, color: tone(color), boost: 2, add: 1 });
        if (!aiming) fx.top.push({ x, y: 78 + Math.sin(t * 6) * 5, z, w: 21, h: 21, cell: CELL.arrow, color: tone(color), boost: 1.5, lift: 60 });
      }
    }
    if (h.status === 'down') {
      // 剩幾輪可以救
      const hurry = h.downLeft <= 1;
      const p = 1 + (hurry ? 0.18 : 0.07) * Math.sin(t * (hurry ? 12 : 5));
      fx.floor.push({ x, y: 1, z, w: 58, h: 58, cell: CELL.ring, mode: 1, color: tone('#ff3048'), boost: 2, arc: h.downLeft / CONFIG.hero.downRounds });
      fx.top.push({ x, y: 40, z, w: 30 * p, h: 30 * p, cell: CELL.digit + Math.max(0, h.downLeft), color: tone('#ff5a6a'), boost: 1.4, lift: 60 });
      fx.top.push({ x: x + 17, y: 50, z, w: 15 * p, h: 15 * p, cell: CELL.plus, color: tone('#ffffff'), boost: 1.3, lift: 61 });
    } else if (h.status === 'grabbed') {
      const p = 1 + 0.14 * Math.sin(t * 9);
      fx.top.push({ x, y: 108, z, w: 24 * p, h: 24 * p, cell: CELL.lock, color: tone('#ff7df5'), boost: 1.5, lift: 60 });
    }
    // 下一次敵人行動會受的傷
    const pain = danger?.hurts[h.id] ?? 0;
    if (pain > 0 && s.phase === 'aim' && !flying && h.status !== 'down' && h.status !== 'dead') {
      const text = String(Math.round(pain));
      const blinkA = 0.75 + 0.25 * Math.sin(t * 7);
      const px = x + 27;
      fx.top.push({ x: px - 7, y: 14, z: z + 6, w: 14, h: 14, cell: CELL.minus, color: tone('#ff4d5e'), a: blinkA, boost: 1.3, lift: 60 });
      [...text].forEach((ch, i) => fx.top.push({ x: px + 3 + i * 9.5, y: 14, z: z + 6, w: 16, h: 16, cell: CELL.digit + Number(ch), color: tone('#ff4d5e'), a: blinkA, boost: 1.3, lift: 60 }));
    }
  }

  private drawEnemy(s: GameState, e: Enemy, a: Actor, alpha: number, ms: number, hit: boolean, doomed: boolean, danger: Forecast | null): void {
    const { fx } = this;
    const kind = this.lookOf(e);
    const pool = this.undead[kind];
    const pose = this.poses.get(pool)!;
    moves.reset(pose);
    const look = plainLook();
    const t = this.time;
    let x = a.px + (a.x - a.px) * alpha;
    let z = a.py + (a.y - a.py) * alpha;
    let y = 0;
    let tilt = 0;
    let roll = 0;
    let center = 0;
    a.hurt = Math.max(0, a.hurt - ms);
    a.act = Math.max(0, a.act - ms);
    a.spawn = Math.max(0, a.spawn - ms);

    // 面向最近的人
    let target: Hero | null = null;
    let near = Infinity;
    for (const h of s.heroes) {
      if (h.status !== 'ready' && h.status !== 'grabbed') continue;
      const d = Math.hypot(h.x - e.x, h.y - e.y);
      if (d < near) {
        near = d;
        target = h;
      }
    }
    let facing = target ? Math.atan2(target.x - x, target.y - z) : 0;
    const speed = Math.hypot(e.vx, e.vy);
    const moved = Math.hypot(a.x - a.px, a.y - a.py);
    const walking = s.phase === 'move' && moved > 0.02;

    if (kind === 'burster') moves.bursterPulse(pose, t, a.seed, near < 60);
    else if (kind === 'grappler') {
      const ready = e.holding < 0 && e.timer <= 1 ? 1 : 0;
      moves.grapplerSway(pose, t, a.seed, ready, e.holding >= 0);
    } else if (kind === 'giant') {
      moves.giantIdle(pose, t);
      if (walking) moves.giantWalk(pose, (a.walk += ms / 620));
      if (a.act > 0) moves.giantSwing(pose, 1 - a.act / 520);
    } else {
      moves.undeadIdle(pose, t, a.seed);
      if (walking) moves.undeadWalk(pose, (a.walk += ms / 360));
      if (a.act > 0) moves.undeadBite(pose, 1 - a.act / 300);
    }
    if (kind === 'burster' && walking) {
      a.walk += ms / 320;
      y = Math.abs(Math.sin(a.walk * Math.PI)) * 5;
    }
    if (speed > 20 && kind !== 'grappler' && kind !== 'giant') {
      if (kind !== 'burster') moves.undeadThrown(pose, t, a.seed);
      facing = Math.atan2(-e.vx, -e.vy);
      center = 22;
      tilt = -Math.min(1.35, speed / 230);
      roll = Math.min(1, speed / 400) * Math.sin(t * 20 + a.seed) * 0.7;
      y = Math.min(16, speed * 0.045);
      if (Math.random() < 0.3) fx.puffs(x, z, 1, '#8a80ac', 9, 20);
    } else if (e.stun > 0) {
      if (kind !== 'burster' && kind !== 'grappler' && kind !== 'giant') moves.undeadStun(pose, t, a.seed);
      for (let i = 0; i < 3; i++) {
        const o = t * 4 + (i / 3) * Math.PI * 2;
        fx.air.push({ x: x + Math.cos(o) * 15, y: TALL[kind] + 4 + Math.sin(o * 2) * 2, z: z + Math.sin(o) * 9, w: 12, h: 12, rot: t * 3, cell: CELL.dizzy, color: tone('#ffe14d'), boost: 1.6, lift: 20 });
      }
      look.misc[2] = 0.35;
    }
    if (a.spawn > 0) {
      // 翻過護欄跳進來
      const k = a.spawn / 420;
      x += a.fromX * k;
      z += a.fromY * k;
      y += Math.sin((1 - k) * Math.PI) * 34;
      tilt = k * 0.5;
      if (a.spawn - ms <= 0) fx.puffs(x, z, 4, '#8a80ac', 13, 60);
    }
    if (a.hurt > 0) {
      const k = a.hurt / 170;
      look.tint = k > 0.45 ? [1.25, 1.25, 1.25, 0.92] : [1.6, 0.3, 0.4, k];
      x += Math.sin(t * 95) * 2 * k;
    }
    if (doomed) look.line = [1.7, 0.08, 0.14, 1.5];
    else if (hit) look.line = [1.3, 1.3, 1.45, 1.2];
    if (danger?.attackers.includes(e.id) && s.phase === 'aim') {
      if (!hit && !doomed) look.line = [1.7, 0.1, 0.14, 0.5 + 0.35 * Math.sin(t * 7)];
      fx.top.push({ x, y: TALL[kind] + 13 + Math.sin(t * 8 + a.seed) * 2, z, w: 17, h: 17, cell: CELL.bang, color: tone('#ff4d5e'), boost: 1.5, lift: 60 });
    }
    a.yaw = angleLerp(a.yaw, facing, 1 - Math.exp(-ms / 90));
    pool.add(this.place(x, y, z, a.yaw, SIZE[kind], tilt, roll, center), pose, look);

    fx.floor.push({ x, y: 0.6, z, w: e.radius * 2.7, h: e.radius * 2.7, cell: CELL.glow, mode: 1, color: tone('#04020a'), a: 0.85 });
    if (doomed) fx.top.push({ x, y: TALL[kind] + 10, z, w: 22, h: 22, cell: CELL.skull, color: tone('#ffffff'), boost: 1.4, lift: 62 });
    const strong = kind === 'grappler' || kind === 'giant';
    if (e.hp < e.maxHp || strong) this.bar(x, TALL[kind] + (doomed ? -4 : 0), z, strong ? 46 : 26, e.hp / e.maxHp, strong ? '#ff4df5' : '#ff5a4a');
    if (kind === 'grappler') this.grapplerMarks(s, e, x, z, pool, danger, ms);
    if (kind === 'burster') {
      const r = CONFIG.enemies.burster.blast.radius * (1 + CONFIG.upgrades.blast * s.upgrades.blast);
      if (hit || doomed || near < 60) fx.floor.push({ x, y: 1, z, w: r * 2, h: r * 2, rot: t * 0.6, cell: CELL.dash, mode: 1, color: tone('#ff8a1f'), boost: 2, add: 1, a: 0.8 });
    }
  }

  private bar(x: number, y: number, z: number, w: number, k: number, color: string): void {
    const top = this.fx.top;
    top.push({ x, y, z, w: w + 4, h: 8.5, cell: CELL.solid, color: tone('#0a0614'), lift: 50 });
    const fill = Math.max(0.02, k) * w;
    top.push({ x: x - (w - fill) / 2, y, z, w: fill, h: 4.8, cell: CELL.solid, color: tone(color), boost: 1.4, lift: 51 });
  }

  /** 鉤手：倒數、鎖定誰、鐵鍊 */
  private grapplerMarks(s: GameState, e: Enemy, x: number, z: number, pool: RigPool, danger: Forecast | null, ms: number): void {
    const { fx } = this;
    const t = this.time;
    const from = new THREE.Vector3(0, -30, 0).applyMatrix4(pool.worldOf('armR'));
    const held = s.heroes[e.holding];
    if (held) {
      const h = this.hero[held.id]!;
      const pull = this.pulls.get(e.id);
      let to = new THREE.Vector3(h.x, 32, h.y);
      if (pull) {
        // 鉤子先飛出去，再把人扯回來
        pull.age += ms;
        const k = Math.min(1, pull.age / 260);
        const far = new THREE.Vector3(pull.fromX, 28, pull.fromY);
        to = k < 0.4 ? from.clone().lerp(far, k / 0.4) : far.lerp(to, (k - 0.4) / 0.6);
        if (k >= 1) this.pulls.delete(e.id);
      }
      this.chain(from, to);
      return;
    }
    if (s.phase !== 'aim' && s.phase !== 'shot') return;
    const soon = e.timer <= 1;
    const p = 1 + (soon ? 0.16 : 0.05) * Math.sin(t * (soon ? 13 : 4));
    fx.top.push({ x: x - 9, y: 96, z, w: 23 * p, h: 23 * p, cell: CELL.lock, color: tone('#ff7df5'), boost: 1.4, lift: 60 });
    fx.top.push({ x: x + 13, y: 96, z, w: 25 * p, h: 25 * p, cell: CELL.digit + Math.max(1, Math.min(9, e.timer)), color: tone(soon ? '#ff4d5e' : '#ffffff'), boost: 1.4, lift: 60 });
    const grab = danger?.grabs.find((g) => g.enemy === e.id);
    if (grab && s.phase === 'aim') {
      const h = this.hero[grab.who]!;
      this.dashes(x, z, h.x, h.y, '#ff4df5');
      fx.floor.push({ x: h.x, y: 1.2, z: h.y, w: 76 + Math.sin(t * 8) * 6, h: 76 + Math.sin(t * 8) * 6, rot: 0, cell: CELL.aim, mode: 1, color: tone('#ff4df5'), boost: 2.2, add: 1 });
    }
  }

  private dashes(x0: number, z0: number, x1: number, z1: number, color: string): void {
    const d = Math.hypot(x1 - x0, z1 - z0);
    const dir = Math.atan2(z1 - z0, x1 - x0);
    for (let k = (this.time * 60) % 16; k < d; k += 16) {
      this.fx.floor.push({ x: x0 + Math.cos(dir) * k, y: 1.4, z: z0 + Math.sin(dir) * k, w: 9, h: 4, rot: -dir, cell: CELL.solid, mode: 1, color: tone(color), boost: 1.8, add: 1, a: 0.85 });
    }
  }

  private chain(from: THREE.Vector3, to: THREE.Vector3): void {
    const pose = this.poses.get(this.links)!;
    const look = plainLook();
    const d = from.distanceTo(to);
    const n = Math.min(40, Math.ceil(d / LINK));
    const dir = to.clone().sub(from).normalize();
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(1, 0, 0), dir);
    const one = new THREE.Vector3(1.15, 1.15, 1.15);
    for (let i = 0; i <= n; i++) {
      const k = i / Math.max(1, n);
      const p = from.clone().lerp(to, k);
      p.y += Math.sin(this.time * 30 + i) * 0.6 - Math.sin(k * Math.PI) * Math.min(7, d * 0.05);
      const turn = new THREE.Quaternion().setFromAxisAngle(dir, i % 2 ? Math.PI / 2 : 0).multiply(q);
      this.links.add(new THREE.Matrix4().compose(p, turn, one), pose, look);
    }
  }

  private drawCorpses(ms: number): void {
    const dt = ms / 1000;
    for (let i = this.corpses.length - 1; i >= 0; i--) {
      const c = this.corpses[i]!;
      c.age += ms;
      c.vy -= 900 * dt;
      c.x += c.vx * dt;
      c.y = Math.max(0, c.y + c.vy * dt);
      c.z += c.vz * dt;
      if (c.x < 8 || c.x > CONFIG.field.w - 8) c.vx *= -0.5;
      if (c.z < 8 || c.z > CONFIG.field.h - 8) c.vz *= -0.5;
      c.x = Math.min(CONFIG.field.w - 8, Math.max(8, c.x));
      c.z = Math.min(CONFIG.field.h - 8, Math.max(8, c.z));
      const k = c.age / c.life;
      if (k >= 1) {
        this.fx.goo(c.x, c.z, GOO[c.look], 40);
        this.fx.debris(c.x, 12, c.z, 4, GOO[c.look], 150);
        this.corpses.splice(i, 1);
        continue;
      }
      const pool = this.undead[c.look];
      const pose = this.poses.get(pool)!;
      moves.reset(pose);
      if (c.look !== 'grappler' && c.look !== 'burster') moves.undeadThrown(pose, this.time, i);
      const look = plainLook();
      if (c.age < 70) look.tint = [1.25, 1.25, 1.25, 0.9];
      look.misc[2] = k * 0.5;
      const size = SIZE[c.look] * (k > 0.8 ? 1 + (k - 0.8) * 1.4 : 1);
      pool.add(this.place(c.x, c.y, c.z, c.yaw, size, -c.spin * (c.age / 1000), 0, 24), pose, look);
    }
  }

  private drawProps(s: GameState, ms: number): void {
    const t = this.time;
    for (const p of s.props) {
      const pool = this.props[p.kind];
      const pose = this.poses.get(pool)!;
      moves.reset(pose);
      const look = plainLook();
      const w = Math.max(0, (this.wobble.get(p.id) ?? 0) - ms);
      this.wobble.set(p.id, w);
      const k = w / 420;
      const live = p.wait === 0;
      if (p.kind === 'power') {
        look.misc[2] = live ? 0 : 0.75;
        look.misc[0] = live ? 0.4 * Math.sin(t * 5) : -0.9;
        if (live && Math.random() < 0.05) this.fx.sparks(p.x, 46, p.y, 3, '#8ff6ff', 120);
        if (!live) this.fx.top.push({ x: p.x, y: 60, z: p.y, w: 19, h: 19, cell: CELL.digit + p.wait, color: tone('#8ff6ff'), a: 0.85, lift: 40 });
        if (live) this.fx.floor.push({ x: p.x, y: 0.7, z: p.y, w: 50, h: 50, rot: -t, cell: CELL.dash, mode: 1, color: tone('#5af0ff'), boost: 1.3, add: 1, a: 0.6 });
      } else if (p.kind === 'gas') {
        this.fx.floor.push({ x: p.x, y: 0.7, z: p.y, w: 42, h: 42, rot: t, cell: CELL.dash, mode: 1, color: tone('#ff7a3c'), boost: 1.3, add: 1, a: 0.6 });
      } else {
        this.fx.floor.push({ x: p.x, y: 0.7, z: p.y, w: 50, h: 50, rot: t * 2, cell: CELL.dash, mode: 1, color: tone('#4dffa1'), boost: 1.3, add: 1, a: 0.6 });
      }
      const squash = 1 - 0.3 * k * Math.cos(w * 0.05);
      pool.add(this.place(p.x, 0, p.y, 0.3 * Math.sin(p.id), 1.12, k * 0.2 * Math.sin(w * 0.06), 0, 0, squash), pose, look);
    }
  }

  /** 瞄準線、出口箭頭、屍潮紅光 */
  private drawMarks(s: GameState, aim: AimView | null): void {
    const { fx, stage } = this;
    const t = this.time;
    if (aim) this.drawAim(s, aim);
    if (s.doorOpen && s.phase !== 'clear') {
      for (let i = 0; i < 3; i++) {
        const k = (t * 1.3 + i / 3) % 1;
        fx.floor.push({ x: CONFIG.exit.x, y: 1.3, z: 96 - k * 78, w: 30, h: 30, rot: Math.PI / 2, cell: CELL.chevron, mode: 1, color: tone('#ffd98a'), boost: 2.2, add: 1, a: Math.sin(k * Math.PI) });
      }
      stage.aura(1, CONFIG.exit.x, 60, 12, 210, tone('#ffb45a'), 1.5 + 0.3 * Math.sin(t * 4));
    } else if (this.warnEdge) {
      const { w, h } = CONFIG.field;
      const spin = 0.5 + 0.5 * Math.sin(t * 9);
      const at = { top: [w / 2, 0], bottom: [w / 2, h], left: [0, h / 2], right: [w, h / 2] }[this.warnEdge]!;
      const flat = this.warnEdge === 'top' || this.warnEdge === 'bottom';
      stage.aura(1, at[0]!, 50, at[1]!, 330, tone('#ff1f3a'), 1.2 + spin * 3);
      const inward = { top: -Math.PI / 2, bottom: Math.PI / 2, left: 0, right: Math.PI }[this.warnEdge]!;
      for (let i = 0; i < 5; i++) {
        const o = (i + 0.5) / 5;
        const push = 18 + ((t * 1.6 + i * 0.13) % 1) * 26;
        const x = flat ? o * w : at[0]! + Math.cos(inward) * push;
        const z = flat ? at[1]! - Math.sin(inward) * push : o * h;
        fx.floor.push({ x, y: 1.3, z, w: 26, h: 26, rot: inward, cell: CELL.chevron, mode: 1, color: tone('#ff2f4a'), boost: 2.6, add: 1, a: 0.4 + spin * 0.6 });
        fx.floor.push({ x: flat ? o * w : at[0]!, y: 1, z: flat ? at[1]! : o * h, w: flat ? w / 3 : 70, h: flat ? 70 : h / 3, cell: CELL.glow, mode: 1, color: tone('#ff1f3a'), boost: 1.4, add: 1, a: 0.35 + spin * 0.4 });
      }
    } else stage.aura(1, 0, -500, 0, 1, tone('#000000'), 0);
  }

  /** 教急轉：身邊一圈往外推的箭頭，意思是「現在可以往任何方向轉」。時間放慢了，所以用真實時間動 */
  private drawLesson(x: number, z: number): void {
    const t = performance.now() / 1000;
    const { floor } = this.fx;
    floor.push({ x, y: 1.6, z, w: 96, h: 96, rot: t * 0.9, cell: CELL.dash, mode: 1, color: tone('#29e3ff'), boost: 2.6, add: 1 });
    for (let i = 0; i < 8; i++) {
      const dir = (i / 8) * Math.PI * 2;
      const k = (t * 1.4 + (i % 2) * 0.5) % 1;
      const r = 54 + k * 26;
      floor.push({ x: x + Math.cos(dir) * r, y: 1.7, z: z + Math.sin(dir) * r, w: 20, h: 20, rot: -dir, cell: CELL.chevron, mode: 1, color: tone('#ffffff'), boost: 2.4, add: 0.6, a: Math.sin(k * Math.PI) });
    }
  }

  private drawAim(s: GameState, aim: AimView): void {
    const { fx } = this;
    const t = this.time;
    const color = HERO_COLOR[s.heroes[aim.who]!.kind];
    // 橡皮筋：從人往後拉
    const bx = aim.x - Math.cos(aim.angle) * (18 + aim.pull * 22);
    const bz = aim.y - Math.sin(aim.angle) * (18 + aim.pull * 22);
    const len = Math.hypot(bx - aim.x, bz - aim.y);
    fx.floor.push({ x: (bx + aim.x) / 2, y: 1.4, z: (bz + aim.y) / 2, w: len, h: 9 * (1.2 - aim.pull * 0.6), rot: -aim.angle, cell: CELL.solid, mode: 1, color: tone(aim.ready ? color : '#8a80ac'), a: 0.75, boost: 1.6 });
    fx.floor.push({ x: bx, y: 1.6, z: bz, w: 20, h: 20, cell: CELL.dot, mode: 1, color: tone(aim.ready ? '#ffffff' : '#8a80ac'), boost: 1.5 });
    if (!aim.ready || !aim.preview) return;
    const pts = aim.preview.points;
    let run = -((t * 90) % 15);
    let total = 0;
    for (let i = 1; i < pts.length; i++) total += Math.hypot(pts[i]!.x - pts[i - 1]!.x, pts[i]!.y - pts[i - 1]!.y);
    let walked = 0;
    for (let i = 1; i < pts.length; i++) {
      const p = pts[i - 1]!;
      const q = pts[i]!;
      const d = Math.hypot(q.x - p.x, q.y - p.y);
      const dir = Math.atan2(q.y - p.y, q.x - p.x);
      for (; run < d; run += 15) {
        if (run < 0) continue;
        const k = (walked + run) / total;
        const w = 12 - k * 5;
        fx.floor.push({ x: p.x + Math.cos(dir) * run, y: 1.8, z: p.y + Math.sin(dir) * run, w, h: w, rot: -dir, cell: CELL.chevron, mode: 1, color: tone(i === 1 ? '#ffffff' : color), boost: 2.2, add: 0.6, a: 1 - k * 0.62 });
      }
      run -= d;
      walked += d;
      const last = i === pts.length - 1;
      fx.floor.push({ x: q.x, y: 1.9, z: q.y, w: last ? 34 : 24, h: last ? 34 : 24, rot: t * 2, cell: last ? CELL.dash : CELL.ring, mode: 1, color: tone(color), boost: 2.2, add: 1, a: 0.9 });
    }
  }

  /** 標題和結算用：這些人依序站到指定的位置，地上清乾淨 */
  arrange(who: readonly number[], spots: readonly (readonly [number, number])[]): void {
    this.fx.clear();
    who.forEach((id, i) => {
      const [x, z] = spots[i]!;
      const a = this.hero[id]!;
      a.px = a.x = x;
      a.py = a.y = z;
      a.yaw = 0;
    });
  }
}
