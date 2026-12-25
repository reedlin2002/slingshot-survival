import { FineKit, type Kit, type Paint } from './kit.ts';
import type { RigDef } from './rig.ts';

/** 敵人的模型。眼睛都會發光，再暗也找得到。 */
export type UndeadLook = 'office' | 'uncle' | 'vendor' | 'burster' | 'grappler' | 'giant';

/** 一般殭屍有三種打扮，看編號決定 */
export const ZOMBIE_LOOKS: UndeadLook[] = ['office', 'uncle', 'vendor'];

const EYE: Paint = { c: 0xe8ff52, glow: 3.4 };
const TOOTH: Paint = { c: 0xf5ecd0 };
const MOUTH: Paint = { c: 0x2a0a22 };
const BRAIN: Paint = { c: 0xff6f9f, gloss: 0.8, glow: 0.25 };
const INK: Paint = { c: 0x150e1e };

const HIP = 10;
const NECK = 12.5;

/** 殭屍臉：一大一小的眼睛、咧開的嘴、歪掉的下巴 */
function face(k: Kit, skin: Paint, r: number): Kit {
  k.ball(r, skin, { at: [0, r * 0.82, 0], scale: [1.06, 1, 0.98] }, 16);
  k.box(r * 1.25, r * 0.5, r * 0.62, MOUTH, { at: [0, r * 0.34, r * 0.72], rot: [0.1, 0, 0] }, 0.35);
  k.box(r * 1.32, r * 0.42, r * 0.8, skin, { at: [r * 0.08, r * 0.02, r * 0.66], rot: [0.12, 0, 0.09] }, 0.42);
  for (const [x, y, dir] of [[-0.42, 0.52, -1], [-0.12, 0.54, -1], [0.3, 0.52, -1], [-0.25, 0.22, 1], [0.12, 0.24, 1], [0.45, 0.26, 1]] as const) {
    k.cone(r * 0.12, r * 0.24, TOOTH, { at: [x * r, y * r, r * 1.02], rot: [dir > 0 ? 0 : Math.PI, 0, 0] }, 5);
  }
  return k;
}

function eyes(r: number): Kit {
  return new FineKit()
    .ball(r * 0.3, EYE, { at: [-r * 0.42, 0, r * 0.84], scale: [1, 1.1, 0.5] }, 10)
    .ball(r * 0.21, EYE, { at: [r * 0.42, r * 0.06, r * 0.88], scale: [1, 1.1, 0.5] }, 10)
    .ball(r * 0.08, INK, { at: [-r * 0.36, -r * 0.03, r * 1.01] }, 6)
    .ball(r * 0.07, INK, { at: [r * 0.44, r * 0.03, r * 1] }, 6);
}

function zombie(o: { skin: number; body: (k: Kit, skin: Paint) => Kit; head: (k: Kit, skin: Paint) => Kit; sleeve: Paint; leg: (k: Kit, skin: Paint, side: number) => Kit }): RigDef {
  const skin: Paint = { c: o.skin };
  const arm = (side: number) =>
    new FineKit()
      .pill(2.8, 4, o.sleeve, { at: [0, -2.6, 0] }, 8)
      .pill(2.4, 5, skin, { at: [0, -7.4, 0] }, 8)
      .ball(3.4, skin, { at: [0, -12, 0.3] }, 8)
      .box(1.3, 4, 1.3, skin, { at: [side * 1.8, -14.6, 1], rot: [0.4, 0, side * 0.3] }, 0.4)
      .box(1.3, 4.2, 1.3, skin, { at: [0, -15, 1.2], rot: [0.4, 0, 0] }, 0.4)
      .box(1.3, 4, 1.3, skin, { at: [side * -1.8, -14.6, 1], rot: [0.4, 0, side * -0.3] }, 0.4)
      .build();
  return {
    legL: { geo: o.leg(new FineKit(), skin, -1).build(), pivot: [-3.8, HIP, 0] },
    legR: { geo: o.leg(new FineKit(), skin, 1).build(), pivot: [3.8, HIP, 0] },
    body: { geo: o.body(new FineKit(), skin).build(), pivot: [0, HIP, 0] },
    head: { geo: o.head(face(new FineKit(), skin, 10.2), skin).build(), pivot: [0, NECK, 1.5], parent: 'body' },
    eyes: { geo: eyes(10.2).build(), pivot: [0, 9.6, 0], parent: 'head' },
    armL: { geo: arm(-1), pivot: [-7.8, 9.6, 1], parent: 'body' },
    armR: { geo: arm(1), pivot: [7.8, 9.6, 1], parent: 'body' },
  };
}

/** 加班到變殭屍的上班族 */
function office(): RigDef {
  const shirt: Paint = { c: 0xc9cfe6 };
  return zombie({
    skin: 0x6fbf73,
    sleeve: shirt,
    body: (k) =>
      k
        .pill(6.4, 4.4, shirt, { at: [0, 5.4, 0], scale: [1.12, 0.95, 0.88] }, 10)
        .tube(6.4, 6.8, 3.6, { c: 0x2a2c48 }, { at: [0, -0.4, 0], scale: [1.1, 1, 0.9] }, 10)
        .box(3, 9, 1.4, { c: 0xd4263e }, { at: [0.6, 5.4, 6], rot: [-0.1, 0, 0.16] }, 0.3)
        .ball(2.2, { c: 0x7a1f3a }, { at: [-4.6, 4.4, 4.8], scale: [1.3, 1, 0.4] }, 8)
        .box(4.4, 5.6, 0.9, { c: 0x4be0ff, glow: 0.5 }, { at: [4.4, 6, 5.4], rot: [-0.1, 0.35, -0.1] }, 0.3),
    head: (k) =>
      k
        .shell(10.9, 0.12, 0.42, { c: 0x241a2e }, { at: [0, 8.6, -0.8], scale: [1.08, 1, 1] }, [0.42, 1.08])
        .box(4, 1.8, 8, { c: 0x241a2e }, { at: [-3, 18.4, 2], rot: [0.1, 0.4, 0.2] }, 0.45)
        .box(3, 1.6, 7, { c: 0x241a2e }, { at: [3.4, 18.6, 1], rot: [0.1, -0.5, -0.1] }, 0.45),
    leg: (k, _skin, side) =>
      k
        .pill(2.9, 4.6, { c: 0x2a2c48 }, { at: [0, -3.6, 0] }, 8)
        .box(5.6, 3.8, 9, side < 0 ? INK : { c: 0x6fbf73 }, { at: [0, -8, 1.4] }, 0.4),
  });
}

/** 白色吊嘎、藍白拖的阿伯 */
function uncle(): RigDef {
  return zombie({
    skin: 0x8a9fd8,
    sleeve: { c: 0x8a9fd8 },
    body: (k, skin) =>
      k
        .ball(8.6, { c: 0xe8e4f4 }, { at: [0, 4.6, 1], scale: [1.06, 0.98, 1] }, 14)
        .tube(6.8, 8, 5.6, { c: 0x3a7a5c }, { at: [0, -1.2, 0], scale: [1.1, 1, 0.98] }, 12)
        .box(3, 7, 4, { c: 0xe8e4f4 }, { at: [-4.6, 11, 0.6], rot: [0, 0, -0.15] }, 0.4)
        .box(3, 7, 4, { c: 0xe8e4f4 }, { at: [4.6, 11, 0.6], rot: [0, 0, 0.15] }, 0.4)
        .ball(4, skin, { at: [-7.2, 9.8, 0.6] }, 8)
        .ball(4, skin, { at: [7.2, 9.8, 0.6] }, 8)
        .ball(2.6, { c: 0x8a3a6a }, { at: [3, 5.2, 9.2], scale: [1.2, 0.9, 0.35] }, 8),
    head: (k) =>
      k
        .ball(4.6, BRAIN, { at: [3.6, 16.6, 0.4], scale: [1.2, 0.9, 1.2] }, 10)
        .ball(3.2, BRAIN, { at: [0.8, 17.6, 3], scale: [1, 0.8, 1] }, 8)
        .ball(3, BRAIN, { at: [5.8, 15.4, 4] }, 8)
        .shell(10.8, 0.34, 0.56, { c: 0xd8d4e8 }, { at: [0, 8.6, -0.6], scale: [1.08, 1, 1] }, [0.5, 1]),
    leg: (k, skin) =>
      k
        .pill(2.8, 4.8, skin, { at: [0, -3.6, 0] }, 8)
        .box(5.6, 2.6, 8.6, skin, { at: [0, -7.6, 1.6] }, 0.42)
        .box(7, 1.7, 11, WHITE_SOLE, { at: [0, -9.2, 1.8] }, 0.3)
        .box(7.4, 2.4, 3.6, { c: 0x2f7dff, glow: 0.25 }, { at: [0, -7.4, 3.4] }, 0.42),
  });
}

const WHITE_SOLE: Paint = { c: 0xf2f4ff };

/** 夜市攤販：圍裙和漁夫帽 */
function vendor(): RigDef {
  const cloth: Paint = { c: 0xb23a78 };
  return zombie({
    skin: 0xa6c052,
    sleeve: cloth,
    body: (k) =>
      k
        .pill(6.8, 4.4, cloth, { at: [0, 5.4, 0], scale: [1.14, 0.95, 0.9] }, 10)
        .box(12.4, 14, 2, { c: 0xffa73a }, { at: [0, 2.8, 6], rot: [-0.06, 0, 0] }, 0.3)
        .box(6.4, 4, 1.4, { c: 0xd9761c }, { at: [0, 0.6, 7.2], rot: [-0.06, 0, 0] }, 0.3)
        .tube(7, 7.4, 3.4, { c: 0x3a2c58 }, { at: [0, -1, 0], scale: [1.08, 1, 0.9] }, 10),
    head: (k) =>
      k
        .tube(8.6, 11, 6.6, { c: 0xe9e2c8 }, { at: [0, 16, -0.6], rot: [-0.12, 0, 0.1] }, 14)
        .tube(11.4, 15.2, 2.6, { c: 0xe9e2c8 }, { at: [0, 13, -0.2], rot: [-0.12, 0, 0.1] }, 16)
        .tube(11.3, 11.4, 1.6, { c: 0xd4263e }, { at: [0, 14.2, -0.4], rot: [-0.12, 0, 0.1] }, 14),
    leg: (k) =>
      k
        .pill(2.9, 4.6, { c: 0x3a2c58 }, { at: [0, -3.6, 0] }, 8)
        .box(6, 4.6, 9, { c: 0x2ec4a0 }, { at: [0, -7.7, 1.4] }, 0.4),
  });
}

/** 爆裂者：一顆快撐破的橘色大肚子 */
function burster(): RigDef {
  const skin: Paint = { c: 0x9a4bc8, gloss: 0.6 };
  const hot: Paint = { c: 0xff8a1f, glow: 2.6 };
  const k = new FineKit().ball(16, skin, { at: [0, 15, 0], scale: [1.06, 1, 1.02] }, 20);
  // 皮膚裂開，裡面在發光
  for (const [x, y, z, r] of [
    [0, 17, 13.6, 4.6], [-9, 22, 9, 3.6], [9.6, 20, 9, 4], [-12.8, 12, 8, 3], [7.6, 9.4, 13, 3.4], [-5, 8, 14, 2.6],
    [0, 29, 4, 4], [-8, 27, -3, 3.4], [9, 26, -4, 3.2], [13, 13, -6, 3.6], [-13, 17, -6, 3.8], [0, 20, -14.4, 4.6], [5, 10, -14, 3],
  ] as const) {
    k.ball(r, hot, { at: [x, y, z], scale: [1, 1, 0.9] }, 10);
  }
  const limb = (len: number, foot: boolean) =>
    foot
      ? new FineKit().pill(3.8, len, skin, { at: [0, -2.4, 0] }, 8).box(7.4, 4, 9.6, skin, { at: [0, -5, 1.4] }, 0.42).build()
      : new FineKit().pill(3, len, skin, { at: [0, -3.6, 0] }, 8).ball(3.6, skin, { at: [0, -8, 0] }, 8).build();
  return {
    legL: { geo: limb(2, true), pivot: [-7, 7, 0] },
    legR: { geo: limb(2, true), pivot: [7, 7, 0] },
    body: { geo: k.build(), pivot: [0, 3, 0] },
    head: { geo: face(new FineKit(), skin, 7.4).cone(1.4, 5, INK, { at: [2, 14.6, 0], rot: [0, 0, -0.3] }, 6).build(), pivot: [0, 28.6, 5], parent: 'body' },
    eyes: { geo: eyes(7.4).build(), pivot: [0, 7, 0], parent: 'head' },
    armL: { geo: limb(4, false), pivot: [-15.6, 19, 2], parent: 'body' },
    armR: { geo: limb(4, false), pivot: [15.6, 19, 2], parent: 'body' },
  };
}

/** 鉤手：穿破雨衣的高瘦身影，帽子裡只有一隻紫紅色的眼睛，右手是大鐵鉤 */
function grappler(): RigDef {
  const coat: Paint = { c: 0x3b2a78, gloss: 0.7 };
  const trim: Paint = { c: 0xff3df0, glow: 1.8 };
  const steel: Paint = { c: 0xb9c2dc, gloss: 1 };
  const body = new FineKit()
    .tube(8, 15.5, 34, coat, { at: [0, 17, 0], scale: [1, 1, 0.9] }, 14)
    .tube(15.6, 15.9, 1.8, trim, { at: [0, 0.9, 0], scale: [1, 1, 0.9] }, 14)
    .pill(9.4, 4, coat, { at: [0, 36, 0], scale: [1.22, 0.9, 0.95] }, 12)
    .box(2, 30, 1.6, trim, { at: [0, 19, 11.4], rot: [-0.2, 0, 0] }, 0.3)
    .ring(12.4, 2, steel, { at: [0, 27, 0], rot: [Math.PI / 2 - 0.25, 0.1, 0] }, 1, 18)
    .ring(13.4, 2, steel, { at: [0, 20, 0], rot: [Math.PI / 2 + 0.2, -0.1, 0] }, 1, 18);
  const head = new FineKit()
    .ball(10, { c: 0x0d0718 }, { at: [0, 8, 1.6], scale: [0.96, 1, 0.95] }, 14)
    .shell(12.4, 0, 0.8, coat, { at: [0, 8.6, -1], scale: [1.02, 1.08, 1.04] }, [0.42, 1.08])
    .shell(12.4, 0, 0.3, coat, { at: [0, 8.6, -1], scale: [1.02, 1.08, 1.04] })
    .cone(5, 11, coat, { at: [0, 21, -6.4], rot: [-0.85, 0, 0] }, 10)
    .ring(11.2, 1.5, trim, { at: [0, 8.4, 4], scale: [1, 1.06, 1] }, 1, 22);
  const hook = new FineKit()
    .pill(4, 13, coat, { at: [0, -8, 0] }, 10)
    .tube(4.8, 4.2, 4, steel, { at: [0, -18, 0] })
    .tube(2, 2, 9, steel, { at: [0, -23, 0] })
    .ring(8.4, 2.4, steel, { at: [-1, -34, 0], rot: [0, 0, 2.1] }, 0.7, 18)
    .cone(3.4, 8, steel, { at: [-8.6, -30, 0], rot: [0, 0, 0.35] }, 8)
    .ball(3.4, trim, { at: [0, -18, 0] }, 10);
  const off = new FineKit().pill(3.8, 13, coat, { at: [0, -8, 0] }, 10).ball(4.4, { c: 0x8f86c8 }, { at: [0, -19, 0] }, 10);
  for (const s of [-1, 0, 1]) off.cone(1.3, 7, { c: 0x8f86c8 }, { at: [s * 2.4, -24, 0], rot: [Math.PI, 0, s * 0.2] }, 6);
  return {
    body: { geo: body.build(), pivot: [0, 0, 0] },
    head: { geo: head.build(), pivot: [0, 41, 3], parent: 'body' },
    eyes: { geo: new FineKit().ball(4.6, { c: 0xff4df5, glow: 5 }, { at: [0, 0, 10], scale: [1.1, 0.8, 0.5] }, 12).ball(1.5, INK, { at: [0, 0, 12.4] }, 8).build(), pivot: [0, 8.6, 0], parent: 'head' },
    armL: { geo: off.build(), pivot: [-11.6, 37, 0], parent: 'body' },
    armR: { geo: hook.build(), pivot: [11.6, 37, 0], parent: 'body' },
  };
}

/** 巨漢：把紅綠燈整根拔起來當武器 */
function giant(): RigDef {
  const skin: Paint = { c: 0x7b6fc4 };
  const cloth: Paint = { c: 0x4a2f3e };
  const leg = () =>
    new FineKit()
      .pill(8.4, 8, cloth, { at: [0, -8, 0] }, 12)
      .box(18, 9, 22, { c: 0x2c2338 }, { at: [0, -17.4, 2.6] }, 0.38);
  const body = new FineKit()
    .ball(25, skin, { at: [0, 17, 0], scale: [1.16, 1, 0.92] }, 22)
    .tube(24, 21, 12, cloth, { at: [0, 0, 0], scale: [1.06, 1, 0.86] }, 18)
    .ball(15, skin, { at: [-24, 30, 0] }, 16)
    .ball(17, skin, { at: [25, 31, 0] }, 16)
    .box(9, 46, 4, { c: 0xffb020 }, { at: [-6, 20, 21.6], rot: [-0.3, 0, 0.5] }, 0.3)
    .ball(7, { c: 0xb8437a }, { at: [12, 14, 20], scale: [1.2, 0.9, 0.35] }, 10)
    .ring(22, 3, { c: 0x9aa4c0, gloss: 1 }, { at: [0, 36, 0], rot: [Math.PI / 2 - 0.2, 0, 0], scale: [1.1, 0.9, 1] }, 1, 24);
  for (const [x, y, z] of [[-24, 45, 2], [-30, 41, 5], [26, 48, 2], [33, 43, 4]] as const) body.cone(3, 11, TOOTH, { at: [x, y, z], rot: [0, 0, -x * 0.018] }, 6);
  const head = face(new FineKit(), skin, 14)
    .cone(9, 21, { c: 0xff6a1a, gloss: 0.4 }, { at: [0, 33, -1], rot: [-0.1, 0, 0.12] }, 16)
    .tube(6.4, 7.6, 4.4, { c: 0xffffff, glow: 0.6 }, { at: [0.2, 32, -1], rot: [-0.1, 0, 0.12] }, 16)
    .box(20, 2.6, 20, { c: 0xff6a1a }, { at: [-1.2, 23, 0], rot: [-0.1, 0, 0.12] }, 0.3);
  const fist = new FineKit().pill(10, 16, skin, { at: [0, -14, 0] }, 14).ball(13, skin, { at: [0, -32, 1] }, 14);
  const club = new FineKit()
    .pill(11, 16, skin, { at: [0, -14, 0] }, 14)
    .ball(14, skin, { at: [0, -32, 1] }, 14)
    .tube(3.4, 3.4, 74, { c: 0x8892ac, gloss: 0.8 }, { at: [0, -33, 22], rot: [Math.PI / 2, 0, 0] })
    .box(17, 40, 14, { c: 0x1c2033, gloss: 0.6 }, { at: [0, -33, 58], rot: [Math.PI / 2, 0, 0] }, 0.2);
  const lamp = (c: number, glow: number, z: number) => club.ball(6, { c, glow }, { at: [0, -25.6, z], scale: [1, 0.5, 1] }, 12);
  lamp(0xff2a3c, 4.5, 46);
  lamp(0x4a3a10, 0.2, 58);
  lamp(0x0c4a2a, 0.2, 70);
  return {
    legL: { geo: leg().build(), pivot: [-13, 22, 0] },
    legR: { geo: leg().build(), pivot: [13, 22, 0] },
    body: { geo: body.build(), pivot: [0, 22, 0] },
    head: { geo: head.build(), pivot: [0, 37, 9], parent: 'body' },
    eyes: { geo: eyes(14).build(), pivot: [0, 13.4, 0], parent: 'head' },
    armL: { geo: fist.build(), pivot: [-31, 31, 2], parent: 'body' },
    armR: { geo: club.build(), pivot: [33, 32, 2], parent: 'body' },
  };
}

export function undeadRigs(): Record<UndeadLook, RigDef> {
  return { office: office(), uncle: uncle(), vendor: vendor(), burster: burster(), grappler: grappler(), giant: giant() };
}
