import { CONFIG, type HeroKind } from '../config.ts';
import { HERO_COLOR } from '../gfx/heroes.ts';
import { closeDoorInput } from '../sim/game.ts';
import type { Forecast } from '../sim/trial.ts';
import type { GameState, HeroStatus } from '../sim/types.ts';
import { button, el, replay, setText, setVar } from './dom.ts';
import { ICON } from './icons.ts';
import { EDGE_TEXT, HERO_NAME, MOVE_TEXT, SHOUTS } from './text.ts';

interface Card {
  root: HTMLElement;
  hp: HTMLElement;
  value: HTMLElement;
  name: HTMLElement;
}

export interface HudInfo {
  street: string;
  danger: Forecast | null;
  /** 子彈時間中 */
  bullet: boolean;
  /** 子彈時間還剩幾成 */
  left: number;
}

const STATUS: Record<HeroStatus, string> = { ready: '', grabbed: '被抓', down: '倒地', dead: '陣亡', inside: '進門了' };

/** 戰鬥時蓋在 3D 畫面上的介面 */
export class Hud {
  readonly root = el('div', 'hud');
  readonly top = el('header', 'top');
  readonly cards = el('footer', 'cards');
  /** 場地和角色卡中間那一條：提示、急轉、關門都放這裡，不會擋到場地 */
  readonly strip = el('div', 'strip');
  private readonly card: Card[] = [];
  private readonly room = el('b');
  private readonly street = el('span', 'street');
  private readonly pips: HTMLElement[] = [];
  private readonly door = el('div', 'door', '<span class="l">開門還要</span><b></b><span class="r">輪</span><i class="bar"><i></i></i>');
  private readonly alerts = el('div', 'alerts');
  private readonly hook = el('div', 'chip hook', `${ICON.lock}<span></span>`);
  private readonly horde = el('div', 'chip horde', '<span></span>');
  private readonly combo = el('div', 'combo', '<b></b><span>連擊</span><em></em>');
  private readonly charge = el('div', 'charge', '<span class="how"></span><span class="gems"></span>');
  private readonly tip = el('div', 'tip');
  private readonly note = el('div', 'note');
  private readonly band = el('div', 'band', '<b></b><span></span>');
  private readonly close: HTMLButtonElement;
  private readonly closeText = el('small');
  private readonly sound: HTMLButtonElement;
  private readonly quake: HTMLButtonElement;
  private comboTimer = 0;
  private bandTimer = 0;
  private gems = '';

  constructor(faces: Record<HeroKind, string>, on: { mute(): void; shake(): void; close(): void }) {
    const badge = el('div', 'room', '<i>第</i>');
    const where = el('div', 'where');
    const dots = el('div', 'pips');
    for (let i = 0; i < CONFIG.rooms.length; i++) dots.append((this.pips[i] = el('i')));
    where.append(this.street, dots);
    badge.append(this.room, el('i', '', '間'), where);
    this.sound = button('tool', ICON.sound, on.mute, '靜音');
    this.quake = button('tool', ICON.shake, on.shake, '關閉畫面晃動');
    const tools = el('div', 'tools');
    tools.append(this.quake, this.sound);
    this.top.append(badge, this.door, tools);

    CONFIG.order.forEach((kind, i) => {
      const root = el('div', 'card');
      setVar(root, '--c', HERO_COLOR[kind]);
      root.innerHTML = `<div class="plate"></div><img alt="" src="${faces[kind]}" /><div class="hp"><i></i><b></b></div><span class="name">${HERO_NAME[kind]}</span>`;
      this.card[i] = {
        root,
        hp: root.querySelector('.hp i')!,
        value: root.querySelector('.hp b')!,
        name: root.querySelector('.name')!,
      };
      this.cards.append(root);
    });

    this.close = button('close', `${ICON.door}<span>關門走人</span>`, on.close);
    this.close.append(this.closeText);
    this.close.hidden = true;
    this.alerts.append(this.hook, this.horde);
    this.strip.append(this.tip, this.note, this.charge, this.close);
    this.root.append(this.top, this.alerts, this.combo, this.band, this.strip, this.cards);
  }

  setTools(mute: boolean, shake: boolean): void {
    this.sound.innerHTML = mute ? ICON.mute : ICON.sound;
    this.sound.setAttribute('aria-label', mute ? '打開聲音' : '靜音');
    this.sound.classList.toggle('off', mute);
    this.quake.innerHTML = shake ? ICON.shake : ICON.still;
    this.quake.setAttribute('aria-label', shake ? '關閉畫面晃動' : '打開畫面晃動');
    this.quake.classList.toggle('off', !shake);
  }

  /** 每一幀呼叫，內容沒變就不會碰 DOM */
  update(s: GameState, info: HudInfo, ms: number): void {
    const room = CONFIG.rooms[s.room - 1]!;
    setText(this.room, String(s.room));
    setText(this.street, info.street);
    this.pips.forEach((p, i) => {
      p.className = i + 1 < s.room ? 'done' : i + 1 === s.room ? 'now' : '';
    });

    const left = Math.max(0, room.doorAfter - s.round);
    this.door.classList.toggle('open', s.doorOpen);
    this.door.classList.toggle('soon', !s.doorOpen && left <= 2);
    setText(this.door.querySelector('.l')!, s.doorOpen ? '門開了' : '開門還要');
    setText(this.door.querySelector('b')!, s.doorOpen ? '衝！' : String(left));
    setText(this.door.querySelector('.r')!, s.doorOpen ? '' : '輪');
    setVar(this.door, '--k', String(Math.min(1, s.round / room.doorAfter)));

    s.heroes.forEach((h, i) => {
      const c = this.card[i]!;
      const turn = s.turn === i && (s.phase === 'aim' || s.phase === 'shot');
      c.root.className = `card ${h.status}${turn ? ' turn' : ''}${h.hp < 35 && h.status !== 'down' ? ' low' : ''}`;
      const hp = h.status === 'down' || h.status === 'dead' ? 0 : h.hp;
      setVar(c.hp, '--k', (hp / CONFIG.hero.maxHp).toFixed(3));
      setText(c.value, h.status === 'dead' ? '—' : String(Math.ceil(hp)));
      const name = HERO_NAME[h.kind];
      setText(c.name, h.status === 'down' ? `倒地 剩${h.downLeft}輪` : h.status === 'ready' ? (turn ? `輪到${name}` : name) : STATUS[h.status]);
    });

    this.alert(s, info);

    const canClose = closeDoorInput(s) !== null;
    if (this.close.hidden === canClose) this.close.hidden = !canClose;
    if (canClose) {
      const out = s.heroes.filter((h) => h.status !== 'inside').length;
      setText(this.closeText, `丟下 ${out} 人，下一間剩 ${CONFIG.hero.returnHp} 血`);
    }

    this.updateCharge(s, info);
    this.describe(s);
    this.comboTimer -= ms;
    if (this.comboTimer < 0) this.combo.classList.remove('on');
    this.bandTimer -= ms;
    if (this.bandTimer < 0) this.band.classList.remove('on');
  }

  private alert(s: GameState, info: HudInfo): void {
    let text = '';
    const held = s.enemies.find((e) => e.holding >= 0);
    const hooks = s.enemies.filter((e) => e.kind === 'grappler' && e.holding < 0).sort((a, b) => a.timer - b.timer);
    if (held) {
      const h = s.heroes[held.holding]!;
      text = `${HERO_NAME[h.kind]}被抓住，剩 ${Math.ceil(h.hp)} 血`;
    } else if (hooks[0]) {
      const who = info.danger?.grabs.find((g) => g.enemy === hooks[0]!.id);
      text = who && s.phase === 'aim' ? `這輪結束會抓${HERO_NAME[s.heroes[who.who]!.kind]}` : `鉤手 ${Math.max(1, hooks[0].timer)} 輪後抓人`;
    }
    this.hook.classList.toggle('on', text !== '');
    this.hook.classList.toggle('hot', !!held || (hooks[0]?.timer ?? 9) <= 1);
    if (text) setText(this.hook.querySelector('span')!, text);

    const coming = s.director.hordeAt > 0;
    this.horde.classList.toggle('on', coming);
    if (coming) setText(this.horde.querySelector('span')!, `屍潮：${EDGE_TEXT[s.director.hordeEdge]}`);
  }

  private updateCharge(s: GameState, info: HudInfo): void {
    const shot = s.phase === 'shot' ? s.shot : null;
    const on = shot !== null && !shot.done;
    this.charge.classList.toggle('on', on);
    this.charge.classList.toggle('empty', on && shot!.turns === 0);
    this.charge.classList.toggle('bullet', info.bullet);
    if (!on) return;
    setText(this.charge.querySelector('.how')!, shot!.turns === 0 ? '急轉用完了' : info.bullet ? MOVE_TEXT[s.heroes[shot!.who]!.kind] : '急轉');
    const gems = '<i></i>'.repeat(shot!.turns);
    if (gems !== this.gems) {
      const box = this.charge.querySelector<HTMLElement>('.gems')!;
      if (gems.length > this.gems.length) replay(this.charge, 'gain');
      box.innerHTML = gems;
      this.gems = gems;
    }
    setVar(this.charge, '--left', info.left.toFixed(2));
  }

  /** 連擊數字跳一下 */
  hit(combo: number): void {
    if (combo < 2) return;
    setText(this.combo.querySelector('b')!, String(combo));
    const shout = SHOUTS.find(([at]) => combo >= at);
    setText(this.combo.querySelector('em')!, shout?.[1] ?? '');
    this.combo.dataset.heat = String(shout ? SHOUTS.length - SHOUTS.indexOf(shout) : 0);
    this.combo.classList.add('on');
    replay(this.combo, 'pop');
    this.comboTimer = 1300;
  }

  /** 橫過畫面的大字：屍潮、開門、過關 */
  announce(text: string, sub: string, kind: 'danger' | 'good' | 'boss', ms = 1400): void {
    setText(this.band.querySelector('b')!, text);
    setText(this.band.querySelector('span')!, sub);
    this.band.dataset.kind = kind;
    replay(this.band, 'on');
    this.bandTimer = ms;
    // 兩個都在畫面上緣，大字出來就先收掉連擊
    this.combo.classList.remove('on');
  }

  /** 教學提示；沒有提示的時候，這一條改寫現在的狀況 */
  say(tip: string | null, aiming: boolean): void {
    // 這一列只放得下一句：關門按鈕最優先，再來是教學
    if (!this.close.hidden) tip = null;
    this.tip.classList.toggle('on', tip !== null);
    if (tip !== null && this.tip.textContent !== tip) {
      this.tip.textContent = tip;
      replay(this.tip, 'fresh');
    }
    const quiet = tip !== null || this.charge.classList.contains('on') || !this.close.hidden;
    this.note.classList.toggle('on', !quiet && this.words !== '');
    this.note.classList.toggle('foe', this.foes);
    this.note.classList.toggle('dim', aiming);
    if (this.words) setText(this.note, this.words);
  }

  private words = '';
  private foes = false;

  /** 平常寫輪到的人急轉會怎樣，敵人行動時就寫敵人 */
  private describe(s: GameState): void {
    const h = s.heroes[s.turn]!;
    this.foes = s.phase === 'move' || s.phase === 'act' || s.phase === 'spawn';
    if (this.foes) this.words = '殭屍行動中';
    else if (s.phase === 'skip') this.words = `${HERO_NAME[h.kind]}${h.status === 'grabbed' ? '被抓著，這輪動不了' : '倒著，這輪動不了'}`;
    else if (s.phase === 'aim') this.words = `急轉：${MOVE_TEXT[h.kind]}`;
    else this.words = '';
  }
}
