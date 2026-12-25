import { CONFIG } from '../config.ts';
import { emit, isAlive, stunEnemy, zapEnemy } from './combat.ts';
import { distance } from './math.ts';
import type { GameState, Prop } from './types.ts';

export function placeProps(s: GameState): void {
  s.props = CONFIG.rooms[s.room - 1]!.props.map((p) => ({ id: s.nextId++, ...p, wait: 0, gone: false }));
}

/** 角色或被撞飛的敵人撞到機關 */
export function triggerProp(s: GameState, p: Prop): void {
  if (p.gone || p.wait > 0) return;
  const c = CONFIG.props;
  if (p.kind === 'gas') {
    p.gone = true;
    emit(s, { t: 'prop', prop: p.id, kind: p.kind, x: p.x, y: p.y, targets: [] });
    s.blasts.push({ x: p.x, y: p.y, ...c.gas.blast, source: 'gas' });
    return;
  }
  if (p.kind === 'tire') {
    emit(s, { t: 'prop', prop: p.id, kind: p.kind, x: p.x, y: p.y, targets: [] });
    return;
  }
  p.wait = c.power.recharge;
  const targets = s.enemies.filter((e) => isAlive(e) && distance(e.x, e.y, p.x, p.y) <= c.power.reach + e.radius);
  emit(s, { t: 'prop', prop: p.id, kind: p.kind, x: p.x, y: p.y, targets: targets.map((e) => ({ x: e.x, y: e.y })) });
  for (const e of targets) {
    zapEnemy(s, e, c.power.damage, 'shock');
    stunEnemy(s, e, c.power.stun);
  }
}

/** 每輪結束：變電箱慢慢充電 */
export function rechargeProps(s: GameState): void {
  for (const p of s.props) if (p.wait > 0) p.wait--;
}
