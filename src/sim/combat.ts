import { CONFIG } from '../config.ts';
import { distance } from './math.ts';
import { triggerProp } from './props.ts';
import type { Enemy, GameEvent, GameState, Hero, HitSource, HurtSource } from './types.ts';
import { hurtFactor } from './upgrades.ts';

/** 浮點誤差的容忍值：血剩不到這麼多就當作零 */
const EPS = 1e-9;

export function emit(s: GameState, e: GameEvent): void {
  if (!s.quiet) s.events.push(e);
}

export function isAlive(e: Enemy): boolean {
  return e.hp > EPS;
}

/** 還醒著、會被攻擊的人：站著的和被抓的 */
export function isAwake(h: Hero): boolean {
  return h.status === 'ready' || h.status === 'grabbed';
}

/** 扣敵人的血，回傳有沒有打死 */
export function hurtEnemy(s: GameState, e: Enemy, amount: number): boolean {
  if (!isAlive(e)) return false;
  if (s.shot) s.shot.damage += Math.min(e.hp, amount);
  e.hp -= amount;
  if (isAlive(e)) return false;
  killEnemy(s, e);
  return true;
}

export function stunEnemy(s: GameState, e: Enemy, rounds: number): void {
  if (!isAlive(e) || e.stun >= rounds) return;
  e.stun = rounds;
  emit(s, { t: 'stun', enemy: e.id });
}

/** 推敵人一把：(ux, uy) 是方向，speed 是速度，越重推得越少 */
export function pushEnemy(e: Enemy, ux: number, uy: number, speed: number): void {
  const push = CONFIG.enemies[e.kind].pushable;
  if (push === 0) return;
  e.vx += ux * speed * push;
  e.vy += uy * speed * push;
}

/** 敵人死掉：爆裂者會爆炸，鉤手會放人。只有我方那一發造成的才算擊殺。 */
export function killEnemy(s: GameState, e: Enemy): void {
  e.hp = 0;
  const shot = s.shot;
  if (shot) {
    shot.kills++;
    s.stats.kills++;
    const turn = CONFIG.turn;
    if (shot.kills % turn.killsPer === 0 && shot.turns < turn.max) {
      shot.turns++;
      emit(s, { t: 'charge', turns: shot.turns });
    }
    const bomb = CONFIG.upgrades.bomb;
    if (s.upgrades.bomb > 0 && shot.kills % bomb.every === 0) {
      s.blasts.push({
        x: shot.x,
        y: shot.y,
        radius: bomb.radius,
        enemyDamage: bomb.damage * s.upgrades.bomb,
        heroDamage: 0,
        source: 'bomb',
      });
    }
  }
  emit(s, { t: 'kill', enemy: e.id, kind: e.kind, x: e.x, y: e.y, last: !s.enemies.some(isAlive) });
  if (e.kind === 'burster') {
    const b = CONFIG.enemies.burster.blast;
    const tamed = s.upgrades.blast;
    s.blasts.push({
      x: e.x,
      y: e.y,
      radius: b.radius * (1 + CONFIG.upgrades.blast * tamed),
      enemyDamage: b.enemyDamage,
      heroDamage: tamed > 0 ? 0 : b.heroDamage,
      source: 'burster',
    });
  }
  if (e.holding >= 0) freeHero(s, s.heroes[e.holding]!, shot ? s.heroes[shot.who]! : null);
}

/** 碰撞以外的傷害：多記一筆事件給畫面 */
export function zapEnemy(s: GameState, e: Enemy, amount: number, source: HitSource): void {
  if (!isAlive(e)) return;
  const dead = hurtEnemy(s, e, amount);
  emit(s, { t: 'zap', enemy: e.id, x: e.x, y: e.y, damage: amount, dead, source });
}

/** 處理所有排隊的爆炸；打死爆裂者、波及瓦斯桶都會再接著爆 */
export function settleBlasts(s: GameState): void {
  for (let b = s.blasts.shift(); b; b = s.blasts.shift()) {
    emit(s, { t: 'blast', x: b.x, y: b.y, radius: b.radius, source: b.source });
    for (const e of s.enemies) {
      if (!isAlive(e)) continue;
      const d = distance(e.x, e.y, b.x, b.y);
      const reach = b.radius + e.radius;
      if (d > reach) continue;
      zapEnemy(s, e, b.enemyDamage, 'blast');
      if (d > 0) pushEnemy(e, (e.x - b.x) / d, (e.y - b.y) / d, CONFIG.knock.blast * (1 - d / reach));
    }
    for (const p of s.props) {
      if (p.kind !== 'gas' || p.gone) continue;
      if (distance(p.x, p.y, b.x, b.y) <= b.radius + CONFIG.props.gas.radius) triggerProp(s, p);
    }
    if (b.heroDamage <= 0) continue;
    for (const h of s.heroes) {
      if (distance(h.x, h.y, b.x, b.y) <= b.radius + CONFIG.hero.radius) hurtHero(s, h, b.heroDamage, 'blast');
    }
  }
}

export function removeDead(s: GameState): void {
  if (s.enemies.some((e) => !isAlive(e))) s.enemies = s.enemies.filter(isAlive);
  if (s.props.some((p) => p.gone)) s.props = s.props.filter((p) => !p.gone);
}

export function hurtHero(s: GameState, h: Hero, amount: number, source: HurtSource): void {
  if (!isAwake(h)) return;
  const damage = amount * hurtFactor(s);
  const dealt = Math.min(h.hp, damage);
  h.hp -= dealt;
  if (s.shot) s.shot.friendlyDamage += dealt;
  emit(s, { t: 'hurt', who: h.id, damage, source });
  if (h.hp > EPS) return;
  letGo(s, h);
  h.hp = 0;
  h.status = 'down';
  h.downLeft = CONFIG.hero.downRounds;
  h.downSince = s.totalRounds;
  emit(s, { t: 'down', who: h.id });
}

export function healHero(s: GameState, h: Hero, amount: number): void {
  if (!isAwake(h)) return;
  const healed = Math.min(CONFIG.hero.maxHp - h.hp, amount);
  if (healed <= 0) return;
  h.hp += healed;
  if (s.shot) s.shot.healed += healed;
  emit(s, { t: 'heal', who: h.id, amount: healed });
}

/** 抓著這個人的鉤手鬆手，隔幾輪再抓 */
function letGo(s: GameState, h: Hero): void {
  for (const e of s.enemies) {
    if (e.holding !== h.id) continue;
    e.holding = -1;
    e.timer = CONFIG.enemies.grappler.regrab;
    e.timerSince = s.totalRounds;
  }
}

/** 被抓的人得救。by 是救他的人；鉤手不是死在我方手上時是 null */
export function freeHero(s: GameState, h: Hero, by: Hero | null): void {
  letGo(s, h);
  h.status = 'ready';
  if (by) {
    s.stats.rescues++;
    if (s.shot) s.shot.rescued++;
  }
  emit(s, { t: 'rescue', who: h.id, by: by ? by.id : -1 });
  if (by) rescueBonus(s, h, by);
}

/** 強化：救人或扶人時，雙方回血 */
function rescueBonus(s: GameState, h: Hero, by: Hero): void {
  const bonus = CONFIG.upgrades.rescue * s.upgrades.rescue;
  if (bonus <= 0) return;
  healHero(s, h, bonus);
  healHero(s, by, bonus);
}

/** 扶起倒地的人 */
export function reviveHero(s: GameState, h: Hero, by: Hero): void {
  h.status = 'ready';
  h.hp = CONFIG.hero.reviveHp;
  s.stats.rescues++;
  if (s.shot) s.shot.revived++;
  emit(s, { t: 'revive', who: h.id, by: by.id });
  rescueBonus(s, h, by);
}
