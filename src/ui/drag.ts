import { FEEL } from '../config.ts';

/** 手指拖出來的力：方向是「彈出去」的方向（跟拖的相反），單位是螢幕 px */
export interface Pull {
  x: number;
  y: number;
  length: number;
  /** 拖得夠遠，放手就會發射 */
  ready: boolean;
}

interface DragHandlers {
  /** 現在能不能開始拖 */
  start(): boolean;
  move(pull: Pull): void;
  /** 放手；null = 被系統中斷 */
  end(pull: Pull | null): void;
}

/** 按住往後拖、放手發射。起點在哪都可以，手指不用壓在角色上。 */
export function attachDrag(el: HTMLElement, h: DragHandlers): { cancel(): void } {
  let pointer: number | null = null;
  let startX = 0;
  let startY = 0;

  const measure = (e: PointerEvent): Pull => {
    const x = startX - e.clientX;
    const y = startY - e.clientY;
    const length = Math.hypot(x, y);
    return { x, y, length, ready: length >= FEEL.dragMin };
  };

  el.addEventListener('pointerdown', (e) => {
    if (pointer !== null || !e.isPrimary || e.button !== 0 || !h.start()) return;
    pointer = e.pointerId;
    startX = e.clientX;
    startY = e.clientY;
    el.setPointerCapture(e.pointerId);
    h.move(measure(e));
    e.preventDefault();
  });
  el.addEventListener('pointermove', (e) => {
    if (e.pointerId !== pointer) return;
    h.move(measure(e));
    e.preventDefault();
  });
  const finish = (e: PointerEvent, pull: Pull | null) => {
    if (e.pointerId !== pointer) return;
    pointer = null;
    h.end(pull);
  };
  el.addEventListener('pointerup', (e) => finish(e, measure(e)));
  el.addEventListener('pointercancel', (e) => finish(e, null));

  // touch-action: none 已經擋掉捲動；舊版 iOS Safari 還是要這一手
  el.addEventListener('touchmove', (e) => e.preventDefault(), { passive: false });
  el.addEventListener('contextmenu', (e) => e.preventDefault());

  return {
    /** 外面決定不讓他拖了（輪到別人、子彈時間用完） */
    cancel() {
      pointer = null;
    },
  };
}
