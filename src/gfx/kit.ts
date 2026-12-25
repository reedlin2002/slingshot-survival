import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

/** 顏色、自發光強度、亮面反光（0–1） */
export interface Paint {
  c: number;
  glow?: number;
  gloss?: number;
}

export type V3 = readonly [number, number, number];

export interface Place {
  at?: V3;
  rot?: V3;
  scale?: V3 | number;
}

/**
 * 積木箱：用基本形狀捏模型，最後合成一塊幾何。
 * 顏色、發光、反光都存在頂點上，所以整個角色只要一種材質。
 */
export class Kit {
  private readonly parts: THREE.BufferGeometry[] = [];

  add(source: THREE.BufferGeometry, paint: Paint, p: Place = {}): this {
    for (const name of Object.keys(source.attributes)) {
      if (name !== 'position' && name !== 'normal') source.deleteAttribute(name);
    }
    const g = mergeVertices(source, 1e-4);
    const s = p.scale ?? 1;
    g.applyMatrix4(
      new THREE.Matrix4().compose(
        new THREE.Vector3(...(p.at ?? [0, 0, 0])),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(...(p.rot ?? [0, 0, 0]))),
        typeof s === 'number' ? new THREE.Vector3(s, s, s) : new THREE.Vector3(...s),
      ),
    );
    const n = g.attributes.position!.count;
    const c = new THREE.Color(paint.c);
    const color = new Float32Array(n * 3);
    const fx = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) {
      color.set([c.r, c.g, c.b], i * 3);
      fx.set([paint.glow ?? 0, paint.gloss ?? 0], i * 2);
    }
    g.setAttribute('color', new THREE.BufferAttribute(color, 3));
    g.setAttribute('aFx', new THREE.BufferAttribute(fx, 2));
    g.setAttribute('aHull', hullNormals(g));
    this.parts.push(g);
    return this;
  }

  /** 圓角方塊。圓角只切一段，法線還是圓的，看起來一樣但省很多三角形 */
  box(w: number, h: number, d: number, paint: Paint, p?: Place, round = 0.18, segments = 1): this {
    const r = Math.min(w, h, d) * round;
    return this.add(r > 0 ? new RoundedBoxGeometry(w, h, d, segments, r) : new THREE.BoxGeometry(w, h, d), paint, p);
  }

  ball(r: number, paint: Paint, p?: Place, detail = 14): this {
    return this.add(new THREE.SphereGeometry(r, detail, Math.max(6, Math.round(detail * 0.7))), paint, p);
  }

  /** 球殼的一部分：from、to 是從頭頂往下的角度（0–1 = 0–180°），span 是繞一圈的範圍 */
  shell(r: number, from: number, to: number, paint: Paint, p?: Place, span: [number, number] = [0, 1], detail = 18): this {
    const g = new THREE.SphereGeometry(
      r, detail, 10, span[0] * Math.PI * 2, (span[1] - span[0]) * Math.PI * 2, from * Math.PI, (to - from) * Math.PI,
    );
    return this.add(g, paint, p);
  }

  tube(top: number, bottom: number, h: number, paint: Paint, p?: Place, detail = 12): this {
    return this.add(new THREE.CylinderGeometry(top, bottom, h, detail), paint, p);
  }

  pill(r: number, length: number, paint: Paint, p?: Place, detail = 10): this {
    return this.add(new THREE.CapsuleGeometry(r, length, 4, detail), paint, p);
  }

  ring(r: number, thick: number, paint: Paint, p?: Place, arc = 1, detail = 20): this {
    return this.add(new THREE.TorusGeometry(r, thick, 6, detail, arc * Math.PI * 2), paint, p);
  }

  cone(r: number, h: number, paint: Paint, p?: Place, detail = 10): this {
    return this.add(new THREE.ConeGeometry(r, h, detail), paint, p);
  }

  /** 平面圖形擠出厚度，正面朝 +Z */
  slab(points: readonly (readonly [number, number])[], depth: number, paint: Paint, p?: Place): this {
    const shape = new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y)));
    return this.add(new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false }), paint, p);
  }

  /** 另一箱積木整個搬過來 */
  kit(other: Kit, p: Place = {}): this {
    const s = p.scale ?? 1;
    const m = new THREE.Matrix4().compose(
      new THREE.Vector3(...(p.at ?? [0, 0, 0])),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(...(p.rot ?? [0, 0, 0]))),
      typeof s === 'number' ? new THREE.Vector3(s, s, s) : new THREE.Vector3(...s),
    );
    for (const part of other.parts) {
      const g = part.clone().applyMatrix4(m);
      g.setAttribute('aHull', hullNormals(g));
      this.parts.push(g);
    }
    return this;
  }

  build(): THREE.BufferGeometry {
    const g = mergeGeometries(this.parts);
    if (!g) throw new Error('積木合不起來');
    return g;
  }
}

/** 外框用的法線：同一個位置的頂點取平均，方塊的角才不會裂開 */
function hullNormals(g: THREE.BufferGeometry): THREE.BufferAttribute {
  const pos = g.attributes.position!;
  const nor = g.attributes.normal!;
  const sums = new Map<string, [number, number, number]>();
  const key = (i: number) => `${Math.round(pos.getX(i) * 500)},${Math.round(pos.getY(i) * 500)},${Math.round(pos.getZ(i) * 500)}`;
  for (let i = 0; i < pos.count; i++) {
    const k = key(i);
    const s = sums.get(k) ?? [0, 0, 0];
    s[0] += nor.getX(i);
    s[1] += nor.getY(i);
    s[2] += nor.getZ(i);
    sums.set(k, s);
  }
  const out = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const [x, y, z] = sums.get(key(i))!;
    const d = Math.hypot(x, y, z) || 1;
    out.set([x / d, y / d, z / d], i * 3);
  }
  return new THREE.BufferAttribute(out, 3);
}
