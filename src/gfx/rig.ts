import * as THREE from 'three';
import { LAYER, outline, toon } from './toon.ts';

/** 可動的部位。parent 沒寫就接在腳底。 */
export interface PartDef {
  geo: THREE.BufferGeometry;
  /** 關節位置，相對於 parent 的關節 */
  pivot: readonly [number, number, number];
  parent?: string;
}

export type RigDef = Record<string, PartDef>;

/** 一個部位的姿勢 */
export interface Joint {
  rx: number;
  ry: number;
  rz: number;
  x: number;
  y: number;
  z: number;
  sx: number;
  sy: number;
  sz: number;
}

export type Pose = Record<string, Joint>;

export interface Look {
  /** 整個人染成這個顏色，a = 比例（受擊閃白用） */
  tint: [number, number, number, number];
  /** 自發光加強、（保留）、去色、（保留） */
  misc: [number, number, number, number];
  /** 外框顏色，a = 加粗幾倍，0 = 平常的黑框 */
  line: [number, number, number, number];
}

export function plainLook(): Look {
  return { tint: [1, 1, 1, 0], misc: [0, 0, 0, 0], line: [0, 0, 0, 0] };
}

export function restPose(def: RigDef): Pose {
  return Object.fromEntries(
    Object.keys(def).map((k) => [k, { rx: 0, ry: 0, rz: 0, x: 0, y: 0, z: 0, sx: 1, sy: 1, sz: 1 }]),
  );
}

interface PartSlot {
  name: string;
  parent: number;
  pivot: THREE.Vector3;
  body: THREE.InstancedMesh;
  line: THREE.InstancedMesh;
  world: THREE.Matrix4;
}

const E = new THREE.Euler();
const Q = new THREE.Quaternion();
const P = new THREE.Vector3();
const S = new THREE.Vector3();

/** 同一種角色的全部分身，一個部位只畫一次 */
export class RigPool {
  readonly group = new THREE.Group();
  readonly def: RigDef;
  private readonly slots: PartSlot[] = [];
  private readonly tint: THREE.InstancedBufferAttribute;
  private readonly misc: THREE.InstancedBufferAttribute;
  private readonly lineCol: THREE.InstancedBufferAttribute;
  private count = 0;

  constructor(def: RigDef, private readonly capacity: number) {
    this.def = def;
    const attr = (size: number) => {
      const a = new THREE.InstancedBufferAttribute(new Float32Array(capacity * size), size);
      a.setUsage(THREE.DynamicDrawUsage);
      return a;
    };
    this.tint = attr(4);
    this.misc = attr(4);
    this.lineCol = attr(4);
    const names = Object.keys(def);
    for (const name of names) {
      const part = def[name]!;
      // 每個 pool 有自己的 instance 屬性，幾何的頂點資料還是共用
      const geo = new THREE.BufferGeometry();
      geo.setIndex(part.geo.index);
      for (const [k, v] of Object.entries(part.geo.attributes)) geo.setAttribute(k, v);
      geo.setAttribute('iTint', this.tint);
      geo.setAttribute('iMisc', this.misc);
      geo.setAttribute('iLine', this.lineCol);
      const body = new THREE.InstancedMesh(geo, toon, capacity);
      const line = new THREE.InstancedMesh(geo, outline, capacity);
      line.instanceMatrix = body.instanceMatrix;
      body.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      body.layers.enable(LAYER.mirror);
      body.layers.enable(LAYER.caster);
      for (const m of [body, line]) {
        m.frustumCulled = false;
        m.count = 0;
        this.group.add(m);
      }
      this.slots.push({
        name,
        parent: part.parent ? names.indexOf(part.parent) : -1,
        pivot: new THREE.Vector3(...part.pivot),
        body,
        line,
        world: new THREE.Matrix4(),
      });
    }
  }

  begin(): void {
    this.count = 0;
  }

  /** 放一個分身；root 是腳底的位置和方向。回傳後可以用 worldOf 查部位在哪。 */
  add(root: THREE.Matrix4, pose: Pose, look: Look): void {
    if (this.count >= this.capacity) return;
    const i = this.count++;
    for (const slot of this.slots) {
      const j = pose[slot.name]!;
      P.set(slot.pivot.x + j.x, slot.pivot.y + j.y, slot.pivot.z + j.z);
      slot.world.compose(P, Q.setFromEuler(E.set(j.rx, j.ry, j.rz)), S.set(j.sx, j.sy, j.sz));
      slot.world.premultiply(slot.parent < 0 ? root : this.slots[slot.parent]!.world);
      slot.body.setMatrixAt(i, slot.world);
    }
    this.tint.array.set(look.tint, i * 4);
    this.misc.array.set(look.misc, i * 4);
    this.lineCol.array.set(look.line, i * 4);
  }

  /** 剛剛放的那個分身，某個部位現在的矩陣 */
  worldOf(name: string): THREE.Matrix4 {
    return this.slots.find((s) => s.name === name)!.world;
  }

  end(): void {
    for (const a of [this.tint, this.misc, this.lineCol]) a.needsUpdate = true;
    for (const s of this.slots) {
      s.body.count = this.count;
      s.line.count = this.count;
      s.body.instanceMatrix.needsUpdate = true;
    }
  }
}
