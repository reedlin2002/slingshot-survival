import { CONFIG, type HeroKind, type UpgradeId } from '../config.ts';
import { HERO_COLOR } from '../gfx/heroes.ts';
import type { GameState } from '../sim/types.ts';
import { button, el } from './dom.ts';
import { UPGRADE_ICON } from './icons.ts';
import type { Best } from './record.ts';
import { HERO_NAME, TITLE, UPGRADE_TEXT } from './text.ts';

/** 戰鬥以外的三個畫面：標題、三選一、結算 */
export class Screens {
  readonly root = el('div', 'screens');

  constructor(private readonly faces: Record<HeroKind, string>) {}

  private show(name: string, ...children: HTMLElement[]): HTMLElement {
    const s = el('section', `screen ${name}`);
    s.append(...children);
    this.root.replaceChildren(s);
    return s;
  }

  hide(): void {
    this.root.replaceChildren();
  }

  title(best: Best, start: () => void): void {
    const logo = el('h1', 'logo');
    logo.setAttribute('aria-label', TITLE);
    logo.innerHTML = [...TITLE].map((c) => `<span data-c="${c}">${c}</span>`).join('');
    const line = el('p', 'pitch', '五間安全屋，四個人要一起到');
    const go = button('go', '<b>出發</b>', start);
    const record = el('p', 'record');
    record.textContent = best.room
      ? `${best.won ? '通關過了' : `最遠到第 ${best.room} 間`}　最高 ${best.combo} 連擊`
      : '第一次玩，路上會教你';
    const foot = el('div', 'foot');
    foot.append(go, record);
    const head = el('div', 'head');
    head.append(logo, line);
    this.show('title', head, foot);
  }

  pick(s: GameState, choose: (i: number) => void): void {
    const head = el('div', 'head', `<p class="kicker">第 ${s.room} 間通過</p><h2>挑一樣帶走</h2>`);
    const list = el('div', 'offers');
    s.offer.forEach((id: UpgradeId, i) => {
      const t = UPGRADE_TEXT[id];
      const own = s.upgrades[id];
      const b = button(
        'offer',
        `<span class="icon">${UPGRADE_ICON[id]}</span><span class="what"><b>${t.name}</b><small>${t.desc}</small></span>${own ? `<em>有 ${own} 張</em>` : ''}`,
        () => {
          if (b.classList.contains('took')) return;
          for (const other of list.children) other.classList.add(other === b ? 'took' : 'left');
          choose(i);
        },
      );
      b.style.setProperty('--c', t.color);
      b.style.setProperty('--i', String(i));
      list.append(b);
    });
    const team = el('div', 'team');
    const outside = s.heroes.filter((h) => h.status !== 'inside');
    for (const h of s.heroes) {
      const inside = h.status === 'inside';
      const f = el('div', `face${inside ? '' : ' lost'}`);
      f.style.setProperty('--c', HERO_COLOR[h.kind]);
      f.innerHTML = `<img alt="${HERO_NAME[h.kind]}" src="${this.faces[h.kind]}" /><b>${Math.ceil(inside ? h.hp : CONFIG.hero.returnHp)}</b>`;
      team.append(f);
    }
    const note = el('p', 'note', outside.length ? `${outside.map((h) => HERO_NAME[h.kind]).join('、')}沒進門，下一間剩 ${CONFIG.hero.returnHp} 血` : '四個人都到了');
    this.show('pick', head, list, team, note);
  }

  over(s: GameState, broke: (keyof Best)[], again: () => void): void {
    const win = s.result === 'win';
    const missing = s.heroes.filter((h) => h.status !== 'inside').map((h) => HERO_NAME[h.kind]);
    const [small, big] = !win
      ? [`倒在第 ${s.room} 間`, '全軍覆沒']
      : missing.length
        ? [`${missing.join('、')}沒跟上`, '逃出來了']
        : ['最後一站', '全員到齊'];
    const head = el('div', 'head', `<p class="kicker">${small}</p><h2 class="big">${big}</h2>`);
    const rows: [keyof Best, string, string][] = [
      ['room', '走到', win ? '全通' : `第 ${s.room} 間`],
      ['kills', '擊殺', String(s.stats.kills)],
      ['combo', '最高連擊', String(s.stats.bestCombo)],
      ['rescues', '救人', `${s.stats.rescues} 次`],
    ];
    const list = el('dl', 'stats');
    rows.forEach(([key, name, value], i) => {
      const row = el('div', broke.includes(key) ? 'best' : '', `<dt>${name}</dt><dd>${value}</dd>`);
      row.style.setProperty('--i', String(i));
      list.append(row);
    });
    const go = button('go', '<b>再來一局</b>', again);
    const foot = el('div', 'foot');
    foot.append(list, go);
    this.show(win ? 'over win' : 'over lose', head, foot);
  }
}
