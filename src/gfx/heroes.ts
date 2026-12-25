import type { HeroKind } from '../config.ts';
import { FineKit, type Kit, type Paint } from './kit.ts';
import type { RigDef } from './rig.ts';

/**
 * 四個角色的模型，全部用基本形狀捏的。
 * 臉朝 +Z，腳底在 y = 0。剪影故意做得差很多：
 * 拳擊手上身寬、快遞員背大箱子、工人方方正正拿大板手、護理師下襬張開。
 */

/** 介面用的代表色 */
export const HERO_COLOR: Record<HeroKind, string> = {
  boxer: '#ff4d5e',
  courier: '#1fe0d0',
  worker: '#ffc531',
  nurse: '#ff8fc8',
};

const INK: Paint = { c: 0x17101f, gloss: 0.5 };
const WHITE: Paint = { c: 0xf4f1ff };
const STEEL: Paint = { c: 0xa9b3cc, gloss: 1 };

const HIP = 11;
const NECK = 14;

/** 兩顆大眼睛加眉毛，獨立一個部位才能眨眼 */
function eyes(opts: { x?: number; y?: number; z?: number; size?: number; brow?: Paint; tilt?: number } = {}): Kit {
  const { x = 4.4, y = 0, z = 10.4, size = 2.8, brow = INK, tilt = 0.22 } = opts;
  const k = new FineKit();
  for (const s of [-1, 1]) {
    k.ball(size, INK, { at: [s * x, y, z], scale: [0.72, 1.18, 0.42] }, 10);
    k.ball(size * 0.36, { c: 0xffffff, glow: 0.8 }, { at: [s * x + 0.8, y + 1.5, z + 1.05] }, 6);
    k.box(5.4, 1.7, 1.8, brow, { at: [s * (x + 0.2), y + 4.6, z + 0.2], rot: [-0.2, s * 0.25, s * -tilt] }, 0.4);
  }
  return k;
}

function rig(parts: {
  leg: (side: number) => Kit;
  body: Kit;
  head: Kit;
  eyes: Kit;
  arm: (side: number) => Kit;
  shoulder?: number;
  hip?: number;
}): RigDef {
  const sh = parts.shoulder ?? 9.6;
  const hip = parts.hip ?? 4.4;
  return {
    legL: { geo: parts.leg(-1).build(), pivot: [-hip, HIP, 0] },
    legR: { geo: parts.leg(1).build(), pivot: [hip, HIP, 0] },
    body: { geo: parts.body.build(), pivot: [0, HIP, 0] },
    head: { geo: parts.head.build(), pivot: [0, NECK, 0], parent: 'body' },
    eyes: { geo: parts.eyes.build(), pivot: [0, 9.5, 0], parent: 'head' },
    armL: { geo: parts.arm(-1).build(), pivot: [-sh, 11, 0], parent: 'body' },
    armR: { geo: parts.arm(1).build(), pivot: [sh, 11, 0], parent: 'body' },
  };
}

function boxer(): RigDef {
  const skin: Paint = { c: 0xd98b5a };
  const red: Paint = { c: 0xff2740, gloss: 0.9 };
  const gold: Paint = { c: 0xffc93c, gloss: 0.6 };
  return rig({
    shoulder: 11.2,
    leg: () =>
      new FineKit()
        .pill(3.7, 4, skin, { at: [0, -4, 0] })
        .tube(4.2, 4.4, 3.4, red, { at: [0, -6.2, 0] })
        .box(8, 5.4, 11.5, WHITE, { at: [0, -8.4, 1.6] }, 0.38)
        .box(8.4, 1.6, 12, red, { at: [0, -10.2, 1.6] }, 0.3),
    body: new FineKit()
      .tube(7.6, 9.4, 8, gold, { at: [0, 0.6, 0], scale: [1.12, 1, 0.92] }, 14)
      .box(2.2, 7, 1, red, { at: [-9.4, 0, 0], rot: [0, Math.PI / 2, 0] }, 0.2)
      .box(2.2, 7, 1, red, { at: [9.4, 0, 0], rot: [0, Math.PI / 2, 0] }, 0.2)
      .tube(8, 8, 2.6, red, { at: [0, 4.6, 0], scale: [1.14, 1, 0.94] }, 14)
      .ball(2.6, { c: 0xffe27a, glow: 0.7, gloss: 1 }, { at: [0, 4.6, 7.4], scale: [1.4, 1, 0.5] }, 8)
      .pill(8, 3.4, { c: 0x2b2f52 }, { at: [0, 9, 0], scale: [1.3, 0.92, 0.95] }, 12)
      .ball(4.8, skin, { at: [-10.4, 11.4, 0] })
      .ball(4.8, skin, { at: [10.4, 11.4, 0] })
      .tube(4, 4.6, 4, skin, { at: [0, 15, 0] }),
    head: new FineKit()
      .ball(11.6, skin, { at: [0, 9.4, 0], scale: [1.05, 0.98, 1] }, 18)
      .shell(12.9, 0, 0.36, red, { at: [0, 9.7, -0.2], scale: [1.07, 1.02, 1.05] })
      .shell(12.8, 0.3, 0.74, red, { at: [0, 9.6, -0.4], scale: [1.07, 1.02, 1.05] }, [0.5, 1])
      .box(5, 10.5, 9.5, red, { at: [-11.2, 6.8, 2.6], rot: [0, 0.12, 0.06] }, 0.45)
      .box(5, 10.5, 9.5, red, { at: [11.2, 6.8, 2.6], rot: [0, -0.12, -0.06] }, 0.45)
      .box(20, 5.2, 5, red, { at: [0, 16.4, 8.4], rot: [-0.45, 0, 0] }, 0.48)
      .box(6.5, 3.2, 1.6, gold, { at: [0, 16.9, 11], rot: [-0.45, 0, 0] }, 0.4)
      .ball(1.9, { c: 0xc4723f }, { at: [0, 7.4, 11.4] }, 8)
      .box(5.4, 1.5, 1.2, { c: 0x5a1f2a }, { at: [0.6, 3.4, 10.6], rot: [0.25, 0, 0.12] }, 0.4)
      .box(5.6, 2.3, 1, WHITE, { at: [6, 5.4, 9.6], rot: [0, 0.55, 0.5] }, 0.3),
    eyes: eyes({ tilt: 0.34, size: 2.7 }),
    arm: (s) =>
      new FineKit()
        .pill(3.2, 4, skin, { at: [0, -3, 0] })
        .tube(4.6, 5, 3.8, WHITE, { at: [0, -6.2, 0] })
        .ball(7.4, red, { at: [0, -11.4, 0.8], scale: [1, 1.05, 1.16] }, 16)
        .ball(3.2, red, { at: [s * -5.4, -9.6, 4.2], scale: [0.9, 1.3, 1] }, 10)
        .box(9, 1.3, 1, gold, { at: [0, -8.2, 7.4], rot: [0.5, 0, 0] }, 0.4),
  });
}

function courier(): RigDef {
  const skin: Paint = { c: 0xf0b98d };
  const teal: Paint = { c: 0x10b8b0, gloss: 0.5 };
  const deep: Paint = { c: 0x0c4a5c };
  const lime: Paint = { c: 0xc8ff3d, glow: 0.9 };
  const bolt = [[1, 6], [-4, -0.6], [-0.6, -0.6], [-1.6, -6], [4, 1.2], [0.6, 1.2]] as const;
  return rig({
    shoulder: 8.8,
    hip: 3.9,
    leg: () =>
      new FineKit()
        .pill(3.2, 5, { c: 0x202447 }, { at: [0, -4, 0] })
        .box(6.8, 5, 11, teal, { at: [0, -8.6, 1.8] }, 0.4)
        .box(7.2, 1.7, 11.6, lime, { at: [0, -10.2, 1.8] }, 0.3),
    body: new FineKit()
      .pill(6.9, 6, teal, { at: [0, 6, 0], scale: [1.12, 0.95, 0.9] }, 12)
      .tube(7.8, 7.9, 1.8, lime, { at: [0, 5, 0], scale: [1.02, 1, 0.84] }, 14)
      .tube(6.6, 7.2, 3.4, { c: 0x202447 }, { at: [0, -0.4, 0], scale: [1.1, 1, 0.9] })
      .ring(5.2, 2.3, lime, { at: [0, 13.4, 0], rot: [Math.PI / 2, 0, 0] })
      .box(5, 2.4, 9, lime, { at: [5.5, 12.4, -7.5], rot: [0.3, -0.5, 0.3] }, 0.4)
      // 保溫箱：上面和背面都有閃電，從鏡頭這邊一定看得到
      .box(21, 20, 15, deep, { at: [0, 9.6, -13.6] }, 0.12)
      .box(21.8, 3, 15.8, teal, { at: [0, 18.4, -13.6] }, 0.3)
      .box(21.6, 1.4, 15.6, lime, { at: [0, 3.2, -13.6] }, 0.2)
      .slab(bolt, 1.2, { c: 0xe6ff6a, glow: 2.2 }, { at: [0, 19.6, -13.2], rot: [-Math.PI / 2, 0, 0], scale: [1.05, 1.05, 1] })
      .slab(bolt, 1.2, { c: 0xe6ff6a, glow: 2.2 }, { at: [0, 10.4, -21], rot: [0, Math.PI, 0], scale: [1.15, 1.15, 1] }),
    head: new FineKit()
      .ball(10.9, skin, { at: [0, 8.8, 0], scale: [1.03, 1, 1] }, 18)
      .shell(13, 0, 0.47, teal, { at: [0, 9.8, -0.2], scale: [1.05, 1.04, 1.08] }, [0, 1], 22)
      .shell(12.9, 0.4, 0.72, teal, { at: [0, 9.8, -0.3], scale: [1.05, 1.02, 1.06] }, [0.5, 1])
      .shell(13.9, 0.27, 0.46, { c: 0x20123a, glow: 0.25, gloss: 1 }, { at: [0, 9.8, 0.2], scale: [1.04, 1.02, 1.08] }, [0.07, 0.43])
      .box(4.4, 1.8, 24, lime, { at: [0, 23, -1] }, 0.4)
      .box(4.4, 8, 1.8, lime, { at: [0, 18.6, -11.8], rot: [0.55, 0, 0] }, 0.4)
      .ball(2.6, lime, { at: [-13.4, 8.6, 0], scale: [0.5, 1, 1] }, 10)
      .ball(2.6, lime, { at: [13.4, 8.6, 0], scale: [0.5, 1, 1] }, 10)
      .box(4.6, 1.4, 1.2, { c: 0x5a1f2a }, { at: [-0.8, 2.8, 9.8], rot: [0.25, 0, -0.14] }, 0.4),
    eyes: eyes({ y: -1.6, size: 2.7, tilt: 0.05, brow: { c: 0x4a2a1c } }),
    arm: () =>
      new FineKit()
        .pill(3, 6, teal, { at: [0, -4, 0] })
        .tube(3.5, 3.5, 1.6, lime, { at: [0, -6.6, 0] })
        .ball(3.9, { c: 0x202447, gloss: 0.4 }, { at: [0, -10, 0.4] }, 10),
  });
}

function worker(): RigDef {
  const skin: Paint = { c: 0xc77c50 };
  const yellow: Paint = { c: 0xffbf1f, gloss: 0.9 };
  const orange: Paint = { c: 0xff6a1a };
  const tape: Paint = { c: 0xe9ff8a, glow: 1.1 };
  const beard: Paint = { c: 0x4a2618 };
  const shirt: Paint = { c: 0x2d4a86 };
  return rig({
    shoulder: 12.4,
    hip: 5.2,
    leg: () =>
      new FineKit()
        .pill(4.4, 3.6, { c: 0x2a3358 }, { at: [0, -4, 0] })
        .box(9.4, 6, 12.5, { c: 0x7a4524 }, { at: [0, -8, 1.6] }, 0.34)
        .box(9.8, 1.8, 13, INK, { at: [0, -10.1, 1.6] }, 0.3),
    body: new FineKit()
      .box(23, 16, 15, orange, { at: [0, 6.6, 0] }, 0.42)
      .box(23.8, 2.6, 15.8, tape, { at: [0, 4.4, 0] }, 0.4)
      .box(3.2, 15, 16, tape, { at: [-6, 8, 0] }, 0.3)
      .box(3.2, 15, 16, tape, { at: [6, 8, 0] }, 0.3)
      .box(24, 4, 16, { c: 0x5a3520 }, { at: [0, -0.6, 0] }, 0.4)
      .box(6, 6, 4.5, { c: 0x7a4a2a }, { at: [-9, -1.8, 7] }, 0.3)
      .box(5, 4, 2, STEEL, { at: [0, -0.6, 8.2] }, 0.3)
      .ball(5.6, shirt, { at: [-11.4, 11.2, 0] })
      .ball(5.6, shirt, { at: [11.4, 11.2, 0] }),
    head: new FineKit()
      .ball(11.4, skin, { at: [0, 8.6, 0], scale: [1.1, 0.95, 1] }, 18)
      .shell(12, 0.56, 1, beard, { at: [0, 8.8, 0.5], scale: [1.1, 1.05, 1.03] })
      .ball(6.6, beard, { at: [0, 0.8, 6.6], scale: [1.2, 0.9, 0.8] }, 12)
      .ball(2.7, { c: 0xe08a5c }, { at: [0, 6.6, 11.4], scale: [1.25, 1, 1] }, 8)
      .box(9, 2.6, 2.6, beard, { at: [0, 4, 11], rot: [0.2, 0, 0] }, 0.48)
      .shell(13.4, 0, 0.5, yellow, { at: [0, 11, -0.4], scale: [1.08, 0.98, 1.06] }, [0, 1], 22)
      .tube(16.4, 16.8, 1.9, yellow, { at: [0, 11, 0.8], scale: [1, 1, 1.05] }, 22)
      .box(4.6, 3, 25, yellow, { at: [0, 23.4, -0.6], rot: [0.02, 0, 0] }, 0.45)
      .box(2.4, 2.4, 19, yellow, { at: [-6.6, 21.4, -0.6] }, 0.45)
      .box(2.4, 2.4, 19, yellow, { at: [6.6, 21.4, -0.6] }, 0.45)
      .tube(3.6, 4, 3.6, INK, { at: [0, 16.6, 13], rot: [Math.PI / 2 - 0.2, 0, 0] })
      .ball(3, { c: 0xfff4c8, glow: 4 }, { at: [0, 17, 14.8], scale: [1, 1, 0.5] }, 10),
    eyes: eyes({ y: -0.6, x: 4.8, z: 10.9, size: 2.4, brow: beard, tilt: 0.12 }),
    arm: (s) => {
      const k = new FineKit()
        .pill(4, 5, shirt, { at: [0, -3.6, 0] })
        .pill(3.5, 2, skin, { at: [0, -8, 0] })
        .ball(5, { c: 0xe0b070 }, { at: [0, -12, 0.6] }, 12);
      if (s > 0) {
        // 大板手，比他的頭還長
        const jaw = [[-7, 0], [-6.4, 8], [-2.6, 12], [-3, 6], [0, 3.4], [3, 6], [2.6, 12], [6.4, 8], [7, 0], [3, -4], [-3, -4]] as const;
        k.box(4.4, 23, 3.4, { c: 0xe23a2e, gloss: 0.6 }, { at: [0, -12, 11], rot: [Math.PI / 2, 0, 0] }, 0.3);
        k.slab(jaw, 4, STEEL, { at: [0, -10, 22], rot: [Math.PI / 2, 0, 0] });
      }
      return k;
    },
  });
}

function nurse(): RigDef {
  const skin: Paint = { c: 0xffd2b0 };
  const coat: Paint = { c: 0xf3f6ff };
  const pink: Paint = { c: 0xff6fb5, gloss: 0.4 };
  const hair: Paint = { c: 0x7a3df0, gloss: 0.9 };
  const mint: Paint = { c: 0x7dffd6, glow: 1.5 };
  const plus = [[-1.5, 5], [1.5, 5], [1.5, 1.5], [5, 1.5], [5, -1.5], [1.5, -1.5], [1.5, -5], [-1.5, -5], [-1.5, -1.5], [-5, -1.5], [-5, 1.5], [-1.5, 1.5]] as const;
  return rig({
    shoulder: 8.4,
    hip: 3.6,
    leg: () =>
      new FineKit()
        .pill(3, 5, pink, { at: [0, -4, 0] })
        .box(6.6, 4.8, 10.4, WHITE, { at: [0, -8.6, 1.6] }, 0.42)
        .box(6.9, 1.6, 10.8, pink, { at: [0, -10.2, 1.6] }, 0.3),
    body: new FineKit()
      .tube(6.4, 12.6, 14, coat, { at: [0, 3.6, 0], scale: [1.04, 1, 0.92] }, 16)
      .tube(12.7, 13, 1.8, pink, { at: [0, -3, 0], scale: [1.04, 1, 0.92] }, 16)
      .pill(6.4, 3, coat, { at: [0, 9, 0], scale: [1.12, 0.95, 0.9] }, 12)
      .box(3.4, 12, 1.2, pink, { at: [0, 6, 8], rot: [-0.32, 0, 0] }, 0.3)
      .ring(5, 1, { c: 0x2a2440 }, { at: [0, 11, 2.6], rot: [0.9, 0, 0] })
      .ball(2, STEEL, { at: [3.6, 6.4, 8.2], scale: [1, 1, 0.5] }, 8)
      // 急救箱背在後面，十字朝上朝後都看得到
      .box(15, 13, 8, pink, { at: [0, 8.4, -10.4] }, 0.28)
      .slab(plus, 1.2, mint, { at: [0, 8.6, -14.2], rot: [0, Math.PI, 0] })
      .slab(plus, 1.2, mint, { at: [0, 14.6, -10.4], rot: [-Math.PI / 2, 0, 0], scale: [0.72, 0.72, 1] }),
    head: new FineKit()
      .ball(11.2, skin, { at: [0, 9, 0], scale: [1.03, 0.98, 1] }, 18)
      .shell(12.4, 0, 0.4, hair, { at: [0, 9.6, -0.4], scale: [1.07, 1.04, 1.06] })
      .shell(12.6, 0.28, 0.76, hair, { at: [0, 9.4, -0.6], scale: [1.08, 1.04, 1.06] }, [0.45, 1.05])
      .box(17, 5, 5, hair, { at: [1.4, 17, 8.4], rot: [-0.5, 0, -0.14] }, 0.48)
      .ball(6.6, hair, { at: [0, 24.4, -4] }, 14)
      .ring(5.2, 1.5, pink, { at: [0, 20.6, -3], rot: [Math.PI / 2 - 0.3, 0, 0] })
      .box(4.4, 11, 6, hair, { at: [-11, 5, 2], rot: [0, 0, 0.1] }, 0.48)
      .box(4.4, 11, 6, hair, { at: [11, 5, 2], rot: [0, 0, -0.1] }, 0.48)
      .shell(11.9, 0.5, 0.82, { c: 0xbdf5ff }, { at: [0, 9.2, 0.3], scale: [1.02, 1, 1.02] }, [0.1, 0.4]),
    eyes: eyes({ y: 0.6, size: 2.9, tilt: -0.08, brow: hair }),
    arm: () =>
      new FineKit()
        .pill(3.1, 5, coat, { at: [0, -3.6, 0] })
        .tube(3.6, 3.7, 1.7, pink, { at: [0, -7, 0] })
        .ball(3.6, skin, { at: [0, -9.6, 0.3] }, 10)
        // 電擊板
        .box(8, 3, 8, pink, { at: [0, -12.4, 1] }, 0.3)
        .box(6.4, 1.6, 6.4, mint, { at: [0, -14, 1] }, 0.3),
  });
}

export function heroRigs(): Record<HeroKind, RigDef> {
  return { boxer: boxer(), courier: courier(), worker: worker(), nurse: nurse() };
}
