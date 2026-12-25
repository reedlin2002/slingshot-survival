/** 小工具：建元素、只在真的變了才動 DOM */

export function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', html = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html) e.innerHTML = html;
  return e;
}

export function button(cls: string, html: string, run: () => void, label = ''): HTMLButtonElement {
  const b = el('button', cls, html);
  b.type = 'button';
  if (label) b.setAttribute('aria-label', label);
  b.addEventListener('click', run);
  return b;
}

const texts = new WeakMap<Element, string>();
export function setText(e: Element, text: string): void {
  if (texts.get(e) === text) return;
  texts.set(e, text);
  e.textContent = text;
}

const vars = new WeakMap<HTMLElement, Map<string, string>>();
export function setVar(e: HTMLElement, name: string, value: string): void {
  let m = vars.get(e);
  if (!m) vars.set(e, (m = new Map()));
  if (m.get(name) === value) return;
  m.set(name, value);
  e.style.setProperty(name, value);
}

/** 重新播放一次 CSS 動畫 */
export function replay(e: HTMLElement, cls: string): void {
  e.classList.remove(cls);
  void e.offsetWidth;
  e.classList.add(cls);
}
