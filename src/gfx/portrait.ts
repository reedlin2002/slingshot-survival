import * as THREE from 'three';
import type { HeroKind } from '../config.ts';
import { HERO_COLOR, heroRigs } from './heroes.ts';
import * as moves from './moves.ts';
import { sheet } from './paint.ts';
import { plainLook, restPose, RigPool } from './rig.ts';
import type { Stage } from './stage.ts';
import { world } from './toon.ts';

const SIZE = 224;

/** 用場上同一個 3D 模型拍大頭照，給下面的角色卡和結算用 */
export function portraits(stage: Stage): Record<HeroKind, string> {
  const r = stage.renderer;
  const target = new THREE.WebGLRenderTarget(SIZE, SIZE, { type: THREE.HalfFloatType, samples: 4 });
  const cam = new THREE.PerspectiveCamera(20, 1, 10, 900);
  cam.position.set(0, 46, 176);
  cam.lookAt(0, 33, 0);
  cam.updateMatrixWorld();
  const keep = { neon: world.uNeon.value, line: world.uLine.value };
  world.uNeon.value = 0;
  world.uLine.value = 3.2;
  const lamp = (i: number, x: number, y: number, z: number, c: THREE.Color, power: number) => {
    world.uLampPos.value[i]!.set(x, y, z, 400);
    world.uLampCol.value[i]!.set(c.r * power, c.g * power, c.b * power);
  };
  const out = {} as Record<HeroKind, string>;
  for (const [kind, def] of Object.entries(heroRigs()) as [HeroKind, ReturnType<typeof heroRigs>[HeroKind]][]) {
    const scene = new THREE.Scene();
    const pool = new RigPool(def, 1);
    const pose = restPose(def);
    moves.heroIdle(pose, kind, 1.1, 1, 0);
    pool.begin();
    pool.add(new THREE.Matrix4().makeRotationY(-0.38).scale(new THREE.Vector3(1.12, 1.12, 1.12)), pose, plainLook());
    pool.end();
    scene.add(pool.group);
    lamp(0, -90, 90, 130, new THREE.Color(1, 0.95, 0.9), 2.1);
    lamp(1, 110, 30, 40, new THREE.Color(HERO_COLOR[kind]), 2.4);
    r.setRenderTarget(target);
    r.setClearColor(0x000000, 0);
    r.clear();
    r.render(scene, cam);
    const raw = new Uint16Array(SIZE * SIZE * 4);
    r.readRenderTargetPixels(target, 0, 0, SIZE, SIZE, raw);
    out[kind] = develop(raw);
  }
  r.setRenderTarget(null);
  target.dispose();
  world.uNeon.value = keep.neon;
  world.uLine.value = keep.line;
  for (const c of world.uLampCol.value) c.set(0, 0, 0);
  return out;
}

/** 線性 HDR → 一般圖片，順便上下翻正 */
function develop(raw: Uint16Array): string {
  const [c, g] = sheet(SIZE, SIZE);
  const img = g.createImageData(SIZE, SIZE);
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const from = ((SIZE - 1 - y) * SIZE + x) * 4;
      const to = (y * SIZE + x) * 4;
      const a = THREE.DataUtils.fromHalfFloat(raw[from + 3]!);
      for (let k = 0; k < 3; k++) {
        const v = 1 - Math.exp(-THREE.DataUtils.fromHalfFloat(raw[from + k]!) * 1.35);
        img.data[to + k] = 255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);
      }
      img.data[to + 3] = 255 * Math.min(1, a);
    }
  }
  g.putImageData(img, 0, 0);
  return c.toDataURL('image/png');
}
