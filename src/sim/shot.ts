import { CONFIG } from '../config.ts';
import { emit, freeHero, hurtEnemy, isAlive, pushEnemy, removeDead, reviveHero, settleBlasts } from './combat.ts';
import { bounceObstacles, bounceOff, bounceWalls, keepInside, obstaclesOf, propSolid, reflect, solidsOf, STEP } from './geometry.ts';
import { isSliding, slideEnemies } from './knock.ts';
import { direction } from './math.ts';
import { triggerProp } from './props.ts';
import { spark, useMove, useSkill } from './skills.ts';
import type { GameState, Hero, Shot } from './types.ts';
import { damageFactor, speedFactor } from './upgrades.ts';

export function launch(s: GameState, who: number, angle: number): void {
  const hero = s.heroes[who]!;
  const dir = direction(angle);
  const speed = CONFIG.heroes[hero.kind].speed * speedFactor(s);
  const turn = CONFIG.turn;
  s.shot = {
    who,
    x: hero.x,
    y: hero.y,
    dx: dir.x,
    dy: dir.y,
    speed,
    launchSpeed: speed,
    turns: turn.start + CONFIG.upgrades.turn * s.upgrades.turn + (hero.kind === 'courier' ? turn.moves.courier.extra : 0),
    turned: 0,
    pierce: 0,
    nextHit: 1,
    done: false,
    combo: 0,
    walls: 0,
    bounces: 0,
    used: s.heroes.map(() => false),
    kills: 0,
    damage: 0,
    healed: 0,
    friendlyDamage: 0,
    rescued: 0,
    revived: 0,
    entered: false,
  };
  s.phase = 'shot';
  emit(s, { t: 'launch', who });
}

/** 現在可以急轉嗎 */
export function canTurn(s: GameState): boolean {
  return s.shot !== null && !s.shot.done && s.shot.turns > 0;
}

/** 急轉：當場改方向、把速度補回來，再加上角色自己的效果 */
export function turnShot(s: GameState, angle: number): void {
  const shot = s.shot!;
  const dir = direction(angle);
  shot.turns--;
  shot.turned++;
  shot.dx = dir.x;
  shot.dy = dir.y;
  shot.speed = Math.max(shot.speed, shot.launchSpeed * CONFIG.turn.speed);
  useMove(s, shot, s.heroes[shot.who]!, angle);
}

/** 前進一步。角色停下來、被撞飛的敵人也都停了，才回傳 true。 */
export function stepShot(s: GameState): boolean {
  const shot = s.shot!;
  const hero = s.heroes[shot.who]!;
  if (!shot.done && advance(s, shot, hero)) {
    shot.done = true;
    shot.speed = 0;
    if (hero.status === 'ready') settle(s, hero);
    if (!shot.entered) emit(s, { t: 'stop', who: shot.who });
  }
  slideEnemies(s);
  settleBlasts(s);
  s.stats.bestCombo = Math.max(s.stats.bestCombo, shot.combo);
  removeDead(s);
  if (!shot.done || s.enemies.some(isSliding)) return false;
  // 滑過來的敵人可能壓在他身上
  if (hero.status === 'ready') settle(s, hero);
  return true;
}

function advance(s: GameState, shot: Shot, hero: Hero): boolean {
  if (shot.pierce > 0) shot.pierce--;
  shot.speed -= CONFIG.shot.decel * STEP;
  if (shot.speed <= 0) return true;
  shot.x += shot.dx * shot.speed * STEP;
  shot.y += shot.dy * shot.speed * STEP;

  if (s.doorOpen && inDoorway(shot)) {
    shot.entered = true;
    hero.x = CONFIG.exit.x;
    hero.y = 0;
    hero.status = 'inside';
    emit(s, { t: 'enter', who: hero.id });
    return true;
  }

  const r = CONFIG.hero.radius;
  const walls = bounceWalls(shot, r) + bounceObstacles(shot, r, obstaclesOf(s));
  if (walls > 0) {
    shot.walls += walls;
    shot.bounces += walls;
    emit(s, { t: 'wall', x: shot.x, y: shot.y });
  }
  hitProps(s, shot);
  hitEnemies(s, shot);
  hero.x = shot.x;
  hero.y = shot.y;
  settleBlasts(s);
  // 被爆炸炸倒就不會再往前飛了
  if (hero.status !== 'ready') return true;
  const stopped = hitMates(s, shot, hero);
  settleBlasts(s);
  return stopped || (hero.status as Hero['status']) !== 'ready';
}

/** 碰到上緣，而且整個人塞得進門寬 */
function inDoorway(p: Shot): boolean {
  if (p.y > CONFIG.hero.radius || p.dy >= 0) return false;
  return Math.abs(p.x - CONFIG.exit.x) <= CONFIG.exit.w / 2 - CONFIG.hero.radius;
}

/** 撞到機關：都會反彈，輪胎堆還會加速 */
function hitProps(s: GameState, shot: Shot): void {
  for (const p of s.props) {
    if (p.gone || !bounceOff(shot, CONFIG.hero.radius, propSolid(p))) continue;
    shot.walls++;
    shot.bounces++;
    if (p.kind === 'tire') {
      const { boost, maxSpeed } = CONFIG.props.tire;
      shot.speed = Math.max(shot.speed, Math.min(shot.speed * boost, shot.launchSpeed * maxSpeed));
    } else {
      emit(s, { t: 'wall', x: shot.x, y: shot.y });
    }
    triggerProp(s, p);
  }
}

export function collisionDamage(s: GameState, shot: Shot): number {
  const c = CONFIG.shot;
  const base = CONFIG.heroes[s.heroes[shot.who]!.kind].damage;
  const combo = 1 + Math.min(c.comboBonusMax, c.comboBonus * (shot.combo - 1));
  return base * damageFactor(s, shot) * combo * shot.nextHit;
}

function hitEnemies(s: GameState, shot: Shot): void {
  for (const e of s.enemies) {
    if (!isAlive(e) || e.guard > 0) continue;
    const reach = CONFIG.hero.radius + e.radius;
    const nx = shot.x - e.x;
    const ny = shot.y - e.y;
    const d2 = nx * nx + ny * ny;
    if (d2 >= reach * reach) continue;
    const d = Math.sqrt(d2) || 1e-6;
    const ux = nx / d;
    const uy = ny / d;
    // 正在離開就不算撞，否則同一隻會連續扣血
    if (shot.dx * ux + shot.dy * uy >= 0) continue;

    shot.combo++;
    const damage = collisionDamage(s, shot);
    shot.nextHit = 1;
    const dead = hurtEnemy(s, e, damage);
    emit(s, { t: 'hit', enemy: e.id, x: e.x, y: e.y, damage, combo: shot.combo, dead });
    if (dead) {
      shot.speed *= 1 - CONFIG.shot.killSlow;
    } else if (shot.pierce > 0) {
      // 貫穿：把他撞開，自己不轉向
      pushEnemy(e, -ux, -uy, shot.speed * CONFIG.knock.power);
      e.guard = 16;
    } else {
      pushEnemy(e, -ux, -uy, shot.speed * CONFIG.knock.power);
      reflect(shot, ux, uy);
      shot.speed *= 1 - CONFIG.shot.bounceSlow;
      shot.x = e.x + ux * reach;
      shot.y = e.y + uy * reach;
      shot.bounces++;
    }
    if (s.upgrades.spark > 0 && shot.combo % CONFIG.upgrades.spark.every === 0) spark(s, shot);
  }
}

/**
 * 撞到隊友。站著的穿過去、放他的友情技；
 * 被抓的救出來、倒地的扶起來，但這一發就停在他旁邊。
 */
function hitMates(s: GameState, shot: Shot, hero: Hero): boolean {
  const reach = CONFIG.hero.radius * 2;
  for (const mate of s.heroes) {
    if (mate.id === hero.id || mate.status === 'dead' || mate.status === 'inside') continue;
    const dx = hero.x - mate.x;
    const dy = hero.y - mate.y;
    if (dx * dx + dy * dy >= reach * reach) continue;
    if (mate.status === 'ready') {
      if (shot.used[mate.id]) continue;
      shot.used[mate.id] = true;
      useSkill(s, mate);
    } else {
      if (mate.status === 'grabbed') freeHero(s, mate, hero);
      else reviveHero(s, mate, hero);
      return true;
    }
  }
  return false;
}

/** 停下來的人不要疊在別人身上：往外推到剛好碰到 */
export function settle(s: GameState, hero: Hero): void {
  const solids = solidsOf(s);
  const r = CONFIG.hero.radius;
  for (let i = 0; i < 8; i++) {
    let moved = false;
    const push = (x: number, y: number, reach: number) => {
      const dx = hero.x - x;
      const dy = hero.y - y;
      const d = Math.sqrt(dx * dx + dy * dy);
      if (d >= reach - 1e-6) return;
      const ux = d > 0 ? dx / d : 0;
      const uy = d > 0 ? dy / d : 1;
      hero.x = x + ux * reach;
      hero.y = y + uy * reach;
      moved = true;
    };
    for (const m of s.heroes) {
      if (m.id !== hero.id && m.status !== 'dead' && m.status !== 'inside') push(m.x, m.y, r * 2);
    }
    for (const e of s.enemies) if (isAlive(e)) push(e.x, e.y, r + e.radius);
    keepInside(hero, r, solids);
    if (!moved) break;
  }
}
