// (76차 최적화) 자동 합치기: 한 물체(root) 아래의 부품들 중 가만히 있는 것들을 재질별로 하나의 모양으로 합쳐 그린다.
// - 원래 부품은 그대로 두고 "보이는 층(layer)"만 옮겨 화면·그림자에서 빼 둔다 (위치·보임 여부·재질은 다른 코드가 그대로 바꿀 수 있음).
// - 매 프레임, 그리기 직전에 합친 부품(과 그 위 부모들)의 자리·회전·크기·보임·재질을 확인해서 하나라도 바뀌면
//   그 부품이 든 묶음을 그 자리에서 풀어(원래 부품을 다시 보이게) 같은 프레임에 그대로 보이게 한다 → 겉모습은 합치기 전과 똑같다.
// - 한 번 움직인 부품은 "움직이는 부품"으로 기억해 다음부터 합치지 않고, 나머지는 잠시 가만히 있으면 다시 합친다.
// - 처음 합칠 때 있던 부품만 다룬다 (나중에 붙은 물체는 손대지 않음).
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const HIDE_LAYER = 31;
const STABLE_FRAMES = 30;

/** 재질의 "보이는 값"을 숫자 배열로 (매 프레임 비교용) */
function matVals(m) {
  return [
    m.color?.r ?? -1, m.color?.g ?? -1, m.color?.b ?? -1,
    m.emissive?.r ?? -1, m.emissive?.g ?? -1, m.emissive?.b ?? -1,
    m.emissiveIntensity ?? -1, m.opacity, m.roughness ?? -1, m.metalness ?? -1,
    m.transparent ? 1 : 0, m.visible ? 1 : 0, m.depthWrite ? 1 : 0, m.bumpScale ?? -1,
  ];
}
const texId = (t) => (t ? t.uuid : '-');
/** 똑같이 그려지는 재질끼리 같은 열쇠 (값이 같으면 다른 재질 물체라도 하나로 합칠 수 있다) */
function matKey(m) {
  // 셰이더를 고친 재질(잡음 무늬 등)은 그 재질끼리만
  if (m.onBeforeCompile && m.onBeforeCompile.toString() !== THREE.Material.prototype.onBeforeCompile.toString()) return 'own:' + m.uuid;
  return [
    m.type, matVals(m).map((v) => Math.round(v * 1e5)).join(','), texId(m.map), texId(m.bumpMap), texId(m.normalMap), texId(m.emissiveMap),
    texId(m.roughnessMap), texId(m.metalnessMap), texId(m.alphaMap), texId(m.envMap), m.side, m.flatShading ? 1 : 0, m.vertexColors ? 1 : 0,
    m.wireframe ? 1 : 0, m.depthTest ? 1 : 0, m.fog ? 1 : 0, m.toneMapped ? 1 : 0, m.alphaTest, m.blending, m.polygonOffset ? 1 : 0,
    m.polygonOffsetFactor, m.polygonOffsetUnits, m.colorWrite ? 1 : 0, m.envMapIntensity ?? '', m.normalScale ? `${m.normalScale.x},${m.normalScale.y}` : '',
    m.dithering ? 1 : 0, m.premultipliedAlpha ? 1 : 0, JSON.stringify(m.defines || {}),
  ].join('|');
}
function sameVals(a, b) {
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

function eligible(o) {
  if (!o.isMesh || o.isInstancedMesh || o.isSkinnedMesh) return false;
  if (Array.isArray(o.material) || !o.material) return false;
  const m = o.material;
  if (m.opacity < 1 || m.visible === false) return false;
  // 투명 재질은 불투명도 1·깊이 기록·그림 없음일 때만 (그러면 불투명과 똑같이 그려진다)
  if (m.transparent && (!m.depthWrite || (m.map && !m.map.userData?.opaque) || m.alphaMap)) return false;
  if (o.customDepthMaterial || o.customDistanceMaterial) return false;
  if (o.renderOrder !== 0 || o.geometry.morphAttributes?.position) return false;
  if (o.userData.pick || o.userData.noBake) return false;
  if (m.aoMap || m.lightMap) return false;
  if (!o.geometry.attributes.position) return false;
  return true;
}

export class AutoBaker {
  /** root 아래를 합친다. exclude = 손대지 않을 물체(그 아래 전부) */
  constructor(root, { exclude = [], minGroup = 2, depth = 0, deferred = false } = {}) {
    this.depth = depth;
    this.root = root;
    this.exclude = new Set(exclude);
    this.minGroup = minGroup;
    this.dynamic = new Set(); // 한 번 움직인 부품(그 아래는 합치지 않음)
    this.nodes = []; // 지켜보는 부품들 {o, parent, p, q, s, v, mat, geo, cs, rs, mtx}
    this.groups = new Map(); // key → {meshes, merged}
    this.dirty = new Set(); // 다시 합칠 묶음 key
    this.calm = 0;
    this.ticks = 0;
    this.subs = [];
    this.keyMap = new Map(); // 부품 → 이 합치기의 묶음 열쇠 // 통째로 움직이는 묶음(손·들고 있는 아이템 등) 안쪽을 따로 합치는 작은 합치기들
    this.out = new THREE.Group();
    this.out.name = 'autoBaked';
    this.out.userData.noBake = true;
    this.out.matrixAutoUpdate = false;
    root.add(this.out);
    // 작은 합치기는 바로 합치지 않고 잠잠해지기를 기다렸다가 (다시 찾기와 같은 방식으로) 합친다
    if (deferred) this._rescan();
    else this._build();
  }

  _blocked(o) {
    for (let p = o; p && p !== this.root; p = p.parent) if (this.exclude.has(p) || this.dynamic.has(p) || p === this.out) return true;
    return false;
  }
  _visible(o) {
    for (let p = o; p && p !== this.root; p = p.parent) if (!p.visible) return false;
    return true;
  }
  _snap(o) {
    return {
      o,
      parent: o.parent,
      p: o.position.clone(),
      q: o.quaternion.clone(),
      s: o.scale.clone(),
      v: o.visible,
      mtx: o.matrixAutoUpdate ? null : o.matrix.clone(),
      mat: o.material,
      geo: o.geometry,
      cs: o.castShadow,
      rs: o.receiveShadow,
      mv: o.material ? matVals(o.material) : null,
    };
  }
  /** 0 = 그대로, 1 = 재질만 잠깐 바뀜(투명해짐 등 — 묶음만 풀었다가 돌아오면 다시 합침), 2 = 움직임·보임·바꿔 끼움(움직이는 부품) */
  _changed(n) {
    const o = n.o;
    if (o.parent !== n.parent || o.visible !== n.v) return 2;
    if (n.mtx) {
      if (!o.matrix.equals(n.mtx)) return 2;
    } else if (!o.position.equals(n.p) || !o.quaternion.equals(n.q) || !o.scale.equals(n.s)) return 2;
    if (n.geo !== undefined) {
      if (o.material !== n.mat || o.geometry !== n.geo || o.castShadow !== n.cs || o.receiveShadow !== n.rs) return 2;
      if (!sameVals(matVals(o.material), n.mv)) return 1;
    }
    return 0;
  }

  /** 처음: 지금 있는 부품들을 훑어 묶음을 만든다 */
  _build() {
    const root = this.root;
    root.updateMatrixWorld(true);
    const meshes = [];
    root.traverse((o) => {
      if (o === root || o === this.out) return;
      if (this._blocked(o)) return;
      if (eligible(o) && this._visible(o)) meshes.push(o);
    });
    this._addMeshes(meshes);
    for (const k of this.groups.keys()) this._merge(k);
  }
  _keyOf(o) {
    return `${matKey(o.material)}|${o.castShadow ? 1 : 0}|${o.receiveShadow ? 1 : 0}|${o.material.vertexColors && o.geometry.attributes.color ? 1 : 0}`;
  }
  /** 부품들을 묶음에 넣고 지켜볼 목록에 더한다 (이미 합친 묶음이면 풀었다가 잠잠해지면 다시 합침) */
  _addMeshes(meshes) {
    const root = this.root;
    const keyOf = (o) => this._keyOf(o);
    const watched = new Set(this.nodes.map((n) => n.o));
    const added = [];
    for (const o of meshes) {
      const k = keyOf(o);
      if (!this.groups.has(k)) this.groups.set(k, { meshes: [], merged: null });
      const g = this.groups.get(k);
      g.meshes.push(o);
      this.keyMap.set(o, k);
      added.push(o);
      if (g.merged) this._unmerge(k);
      this.dirty.add(k);
    }
    for (const o of added)
      for (let p = o; p && p !== root; p = p.parent)
        if (!watched.has(p)) {
          watched.add(p);
          const n = this._snap(p);
          if (!p.isMesh) n.geo = undefined;
          this.nodes.push(n);
        }
  }
  /** 가끔(약 2초마다) 아직 묶음에 없는 부품을 다시 찾는다 — 처음엔 숨어 있었거나 투명했던 부품(딜러 등장 전 등) */
  _rescan() {
    const meshes = [];
    this.root.traverse((o) => {
      if (o === this.root || this.keyMap.has(o) || this.dynamic.has(o)) return;
      if (eligible(o) && this._visible(o) && !this._blocked(o)) meshes.push(o);
    });
    if (meshes.length) this._addMeshes(meshes);
  }
  _merge(k) {
    const g = this.groups.get(k);
    if (!g) return true;
    if (g.merged) return true;
    const root = this.root;
    root.updateMatrixWorld(true);
    const inv = root.matrixWorld.clone().invert();
    g.meshes = g.meshes.filter((o) => !this._blocked(o) && this.keyMap.get(o) === k);
    // 지금 잠깐 투명하거나 숨겨진 부품, 재질 값이 달라진 부품이 있으면 나중에 다시 (false = 아직)
    if (g.meshes.some((o) => !eligible(o) || !this._visible(o))) return false;
    // 재질 값이 아예 바뀐 부품은 이 묶음에서 빼서 나중에 새 묶음으로 (다시 찾기 _rescan)
    g.meshes = g.meshes.filter((o) => {
      if (this._keyOf(o) === k) return true;
      this.keyMap.delete(o);
      return false;
    });
    const live = g.meshes;
    if (live.length < this.minGroup) return true; // 하나뿐이면 합칠 것이 없다 (묶음은 남겨 둠 — 같은 재질 부품이 나중에 생기면 같이)
    const withColor = k.endsWith('|1');
    const pieces = [];
    for (const o of live) {
      let geo = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
      for (const name of Object.keys(geo.attributes)) if (!['position', 'normal', 'uv', ...(withColor ? ['color'] : [])].includes(name)) geo.deleteAttribute(name);
      geo.morphAttributes = {};
      if (!geo.attributes.normal) geo.computeVertexNormals();
      if (!geo.attributes.uv) geo.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(geo.attributes.position.count * 2), 2));
      geo.clearGroups();
      const m = inv.clone().multiply(o.matrixWorld);
      geo.applyMatrix4(m);
      // 거울처럼 뒤집힌(음수 크기) 부품은 삼각형 감김이 뒤집혀 앞뒤가 바뀐다 → 감김을 되돌린다
      if (m.determinant() < 0) {
        for (const name of Object.keys(geo.attributes)) {
          const a = geo.attributes[name];
          const n = a.itemSize;
          for (let t = 0; t + 2 < a.count; t += 3) {
            for (let c = 0; c < n; c++) {
              const i1 = (t + 1) * n + c;
              const i2 = (t + 2) * n + c;
              const tmp = a.array[i1];
              a.array[i1] = a.array[i2];
              a.array[i2] = tmp;
            }
          }
        }
      }
      pieces.push(geo);
    }
    const merged = mergeGeometries(pieces, false);
    for (const p of pieces) p.dispose();
    if (!merged) {
      for (const o of live) {
        this.keyMap.delete(o);
        o.userData.noBake = true; // 합칠 수 없는 모양 — 다시 시도하지 않음
      }
      this.groups.delete(k);
      return;
    }
    const mesh = new THREE.Mesh(merged, live[0].material);
    mesh.castShadow = live[0].castShadow;
    mesh.receiveShadow = live[0].receiveShadow;
    mesh.matrixAutoUpdate = false;
    mesh.userData.noBake = true;
    this.out.add(mesh);
    g.merged = mesh;
    for (const o of live) o.layers.set(HIDE_LAYER);
    // 재질 상태를 지금 값으로 다시 기억
    for (const n of this.nodes) if (n.geo !== undefined && this.keyMap.get(n.o) === k) n.mv = matVals(n.o.material);
    return true;
  }

  _unmerge(k) {
    const g = this.groups.get(k);
    if (!g?.merged) return;
    this.out.remove(g.merged);
    g.merged.geometry.dispose();
    g.merged = null;
    for (const o of g.meshes) o.layers.set(0);
  }

  /** 그리기 직전에 부른다: 바뀐 부품이 있으면 그 묶음을 바로 풀고, 잠잠해지면 다시 합친다 */
  update() {
    // 안쪽 작은 합치기들: 묶음이 장면에서 빠졌으면 정리
    for (let i = this.subs.length - 1; i >= 0; i--) {
      const s = this.subs[i];
      if (!s.root.parent) {
        s.dispose();
        this.subs.splice(i, 1);
      } else s.update();
    }
    if (!this.root.parent && this.root.type !== 'Scene') return;
    let hit = false;
    let moved = false;
    for (const n of this.nodes) {
      if (this.dynamic.has(n.o)) continue;
      const c = this._changed(n);
      if (!c) continue;
      const ks = new Set();
      if (c === 2) {
        // 이 부품(과 그 아래)은 움직이는 부품 — 앞으로 합치지 않고 원래대로 보이게.
        // 통째로 움직이는 묶음이면 그 안쪽 부품끼리는 따로 합친다 (손가락·담뱃갑처럼 안에서는 가만히 있는 부품들)
        this.dynamic.add(n.o);
        moved = true;
        if (!n.o.isMesh && n.o.parent && this.depth < 4) this._spawnSub(n.o);
        n.o.traverse((x) => this.keyMap.has(x) && ks.add(this.keyMap.get(x)));
      } else if (this.keyMap.has(n.o)) ks.add(this.keyMap.get(n.o));
      for (const k of ks) {
        if (this.groups.get(k)?.merged) hit = true;
        this._unmerge(k);
        this.dirty.add(k);
      }
      if (c === 1 && !ks.size) continue;
    }
    if (moved) this.nodes = this.nodes.filter((n) => !this._blocked(n.o));
    if (hit || moved) {
      this.calm = 0;
      return;
    }
    if (++this.ticks % 120 === 0 && !this.dirty.size) this._rescan();
    if (this.dirty.size && ++this.calm >= STABLE_FRAMES) {
      for (const k of [...this.dirty]) if (this._merge(k) !== false) this.dirty.delete(k);
      this.calm = 0;
    }
  }

  _spawnSub(o) {
    let n = 0;
    o.traverse((c) => eligible(c) && n++);
    if (n < 4) return;
    const sub = new AutoBaker(o, { minGroup: this.minGroup, depth: this.depth + 1, deferred: true });
    this.subs.push(sub);
  }
  dispose() {
    for (const s of this.subs) s.dispose();
    this.subs = [];
    for (const k of [...this.groups.keys()]) this._unmerge(k);
    this.root.remove(this.out);
    this.groups.clear();
    this.nodes = [];
  }

  get calls() {
    return this.out.children.length;
  }
}
