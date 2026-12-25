import { CONFIG } from '../config.ts';

const STEP_MS = 1000 / CONFIG.stepsPerSecond;

/**
 * 畫面的時間：停格、慢動作、加速都只改「真實時間換幾步」，
 * 模擬本身永遠是固定 1/120 秒一步，所以怎麼演都不會影響結果。
 */
export class Clock {
  /** 整體倍速，autoplay 用 */
  speed = 1;
  /** 子彈時間：1 = 正常，越小越慢。每一幀由外面決定。 */
  bullet = 1;
  /** 快轉幾倍：飛行快停下來、沒事可做的時候 */
  coast = 1;
  /** 規則停住、動畫照跑，拍照用：等數字飄完、殭屍走進場，才是瞄準時真正看到的樣子 */
  paused = false;

  private freezeMs = 0;
  private slowMs = 0;
  private slowRate = 1;
  private acc = 0;

  /** 命中停格。加速播放時略過。 */
  freeze(ms: number): void {
    if (this.speed > 1) return;
    this.freezeMs = Math.max(this.freezeMs, ms);
  }

  /** 放慢到 rate 倍，持續 ms（真實時間）。加速播放時略過。 */
  slow(rate: number, ms: number): void {
    if (this.speed > 1) return;
    this.slowRate = rate;
    this.slowMs = Math.max(this.slowMs, ms);
  }

  get isSlow(): boolean {
    return this.slowMs > 0;
  }

  /** 上一步到這一步之間走到哪了（0–1），畫面用來內插 */
  get alpha(): number {
    return Math.min(1, this.acc / STEP_MS);
  }

  /** 推進 dt 毫秒真實時間，該走一步就呼叫 step。回傳特效該前進多少毫秒。 */
  advance(dt: number, step: () => void): number {
    if (this.paused) return dt;
    let left = dt;
    let fx = 0;
    while (left > 1e-6) {
      if (this.freezeMs > 0) {
        const used = Math.min(left, this.freezeMs);
        this.freezeMs -= used;
        left -= used;
        continue;
      }
      const slow = this.slowMs > 0;
      const show = (slow ? this.slowRate : this.coast) * this.bullet;
      const rate = show * this.speed;
      let used = Math.min(left, (STEP_MS - this.acc) / rate);
      if (slow) used = Math.min(used, this.slowMs);
      this.acc += used * rate;
      left -= used;
      fx += used * show;
      if (slow) this.slowMs = Math.max(0, this.slowMs - used);
      if (this.acc >= STEP_MS - 1e-6) {
        this.acc = 0;
        step();
        // 停格要停在「剛撞到」的位置，所以把內插推到這一步的終點
        if (this.freezeMs > 0) this.acc = STEP_MS * 0.999;
      }
    }
    return fx;
  }

  reset(): void {
    this.freezeMs = 0;
    this.slowMs = 0;
    this.acc = 0;
    this.bullet = 1;
    this.coast = 1;
  }
}
