import { FEEL } from '../config.ts';

export interface Aim {
  /** 彈出去的方向（跟拖的方向相反） */
  angle: number;
  /** 手指拖了多遠（螢幕 px） */
  pulled: number;
  /** 拖得夠遠，放手就會發射 */
  ready: boolean;
}

interface DragHandlers {
  canStart(): boolean;
  /** 拖曳中一直更新；取消或結束時給 null */
  onAim(aim: Aim | null): void;
  onFire(angle: number): void;
}

/** 按住往後拖、放手發射。起點在哪都可以，手指不用壓在角色上。 */
export function attachDrag(el: HTMLElement, h: DragHandlers): void {
  let pointer: number | null = null;
  let startX = 0;
  let startY = 0;
  let aim: Aim | null = null;

  const measure = (e: PointerEvent): Aim => {
    const dx = startX - e.clientX;
    const dy = startY - e.clientY;
    const pulled = Math.hypot(dx, dy);
    return { angle: Math.atan2(dy, dx), pulled, ready: pulled >= FEEL.dragMin };
  };

  const cancel = () => {
    pointer = null;
    aim = null;
    h.onAim(null);
  };

  el.addEventListener('pointerdown', (e) => {
    if (pointer !== null || !e.isPrimary || e.button !== 0 || !h.canStart()) return;
    pointer = e.pointerId;
    startX = e.clientX;
    startY = e.clientY;
    el.setPointerCapture(e.pointerId);
    aim = measure(e);
    h.onAim(aim);
    e.preventDefault();
  });
  el.addEventListener('pointermove', (e) => {
    if (e.pointerId !== pointer) return;
    aim = measure(e);
    h.onAim(aim);
    e.preventDefault();
  });
  el.addEventListener('pointerup', (e) => {
    if (e.pointerId !== pointer) return;
    const last = measure(e);
    cancel();
    if (last.ready) h.onFire(last.angle);
  });
  el.addEventListener('pointercancel', (e) => {
    if (e.pointerId === pointer) cancel();
  });

  // touch-action: none 已經擋掉捲動；舊版 iOS Safari 還是要這一手
  el.addEventListener('touchmove', (e) => e.preventDefault(), { passive: false });
  el.addEventListener('contextmenu', (e) => e.preventDefault());
}
