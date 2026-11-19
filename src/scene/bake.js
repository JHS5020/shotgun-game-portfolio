// (76·77차 최적화) 자동 합치기: 한 물체(root) 아래의 부품들 중 가만히 있는 것들을 "똑같이 그려지는 재질"끼리 하나의 모양으로 합쳐 그린다.
// - 원래 부품은 그대로 두고 "보이는 층(layer)"만 옮겨 화면·그림자에서 빼 둔다 (위치·보임 여부·재질은 다른 코드가 그대로 바꿀 수 있음).
// - 매 프레임, 그리기 직전에 합친 부품(과 그 위 부모들)의 자리·회전·크기·보임·재질 값을 확인해서 하나라도 바뀌면
//   그 부품이 든 묶음을 그 자리에서 풀어(원래 부품을 다시 보이게) 같은 프레임에 그대로 보이게 한다 → 겉모습은 합치기 전과 똑같다.
// - 바뀐 부품은 "움직이는 부품"이 되어 묶음에서 빠지고, 그 안쪽(통째로 같이 움직이는 부품들)은 작은 합치기로 따로 합친다.
// - (77차) 움직이던 부품도 한동안(약 1.5초) 가만히 있으면 다시 큰 묶음으로 돌아온다(칸에 놓인 아이템 등).
//   자주 움직였다 멈췄다 하는 부품은 돌아오기까지 점점 더 오래 기다린다(합치기 계산을 너무 자주 하지 않게).
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const HIDE_LAYER = 31;
const STABLE_FRAMES = 30; // 묶음을 다시 합치기 전에 기다리는 프레임
const REJOIN_FRAMES = 90; // 움직이던 부품이 다시 묶음으로 돌아오기까지 (처음)
const REJOIN_MAX = 1800;
const NV = 14;

/** 재질의 "보이는 값"을 out 배열에 쓴다 (매 프레임 비교용, 새 배열을 만들지 않음) */
function matVals(m, out) {
  out[0] = m.color ? m.color.r : -1;
  out[1] = m.color ? m.color.g : -1;
  out[2] = m.color ? m.color.b : -1;
  out[3] = m.emissive ? m.emissive.r : -1;
  out[4] = m.emissive ? m.emissive.g : -1;
  out[5] = m.emissive ? m.emissive.b : -1;
  out[6] = m.emissiveIntensity ?? -1;
  out[7] = m.opacity;
  out[8] = m.roughness ?? -1;
  out[9] = m.metalness ?? -1;
  out[10] = m.transparent ? 1 : 0;
  out[11] = m.visible ? 1 : 0;
  out[12] = m.depthWrite ? 1 : 0;
  out[13] = m.bumpScale ?? -1;
  return out;
}
const TMP = new Float64Array(NV);
// (77차) 재질 값은 재질마다 한 프레임에 한 번만 확인한다 (같은 재질을 쓰는 부품이 많다) — 바뀌면 판(ver)이 올라감
const MAT = new WeakMap();
let FRAME = 0;
/** 그리기마다 한 번 (stage._render) */
export function bakeFrame() {
  FRAME++;
}
function matVer(m) {
  let r = MAT.get(m);
  if (!r) {
    MAT.set(m, (r = { vals: matVals(m, new Float64Array(NV)), ver: 0, f: FRAME }));
    return 0;
  }
  if (r.f !== FRAME) {
    r.f = FRAME;
    matVals(m, TMP);
    for (let i = 0; i < NV; i++)
      if (TMP[i] !== r.vals[i]) {
        r.vals.set(TMP);
        r.ver++;
        break;
      }
  }
  return r.ver;
}
const texId = (t) => (t ? t.uuid : '-');
const BASE_OBC = THREE.Material.prototype.onBeforeCompile.toString();
/** 똑같이 그려지는 재질끼리 같은 열쇠 (값이 같으면 다른 재질 물체라도 하나로 합칠 수 있다) */
function matKey(m) {
  // 셰이더를 고친 재질(잡음 무늬 등)은 그 재질끼리만
  if (m.onBeforeCompile && m.onBeforeCompile.toString() !== BASE_OBC) return 'own:' + m.uuid;
  return [
    m.type, Array.from(matVals(m, TMP), (v) => Math.round(v * 1e5)).join(','), texId(m.map), texId(m.bumpMap), texId(m.normalMap), texId(m.emissiveMap),
    texId(m.roughnessMap), texId(m.metalnessMap), texId(m.alphaMap), texId(m.envMap), m.side, m.flatShading ? 1 : 0, m.vertexColors ? 1 : 0,
    m.wireframe ? 1 : 0, m.depthTest ? 1 : 0, m.fog ? 1 : 0, m.toneMapped ? 1 : 0, m.alphaTest, m.blending, m.polygonOffset ? 1 : 0,
    m.polygonOffsetFactor, m.polygonOffsetUnits, m.colorWrite ? 1 : 0, m.envMapIntensity ?? '', m.normalScale ? `${m.normalScale.x},${m.normalScale.y}` : '',
    m.dithering ? 1 : 0, m.premultipliedAlpha ? 1 : 0, JSON.stringify(m.defines || {}),
  ].join('|');
}

function eligible(o) {
  if (!o.isMesh || o.isInstancedMesh || o.isSkinnedMesh) return false;
  if (Array.isArray(o.material) || !o.material) return false;
  const m = o.material;
  if (m.opacity < 1 || m.visible === false) return false;
  // 투명 재질은 불투명도 1·깊이 기록·불투명한 그림일 때만 (그러면 불투명과 똑같이 그려진다)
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
    this.dynamic = new Map(); // 움직이는 부품 → {still: 가만히 있은 프레임, wait: 돌아오기까지 기다릴 프레임, sub: 안쪽 작은 합치기}
    this.waits = new WeakMap(); // 부품 → 다음에 기다릴 프레임 (자주 움직이면 늘어남)
    this.nodes = []; // 지켜보는 부품들 (스냅샷)
    this.watched = new Set();
    this.groups = new Map(); // key → {meshes, merged}
    this.keyMap = new Map(); // 부품 → 이 합치기의 묶음 열쇠
    this.dirty = new Set(); // 다시 합칠 묶음 key
    this.calm = 0;
    this.ticks = 0;
    this.out = new THREE.Group();
    this.out.name = 'autoBaked';
    this.out.userData.noBake = true;
    this.out.matrixAutoUpdate = false;
    root.add(this.out);
    this._rescan();
    // 큰 합치기는 처음에 바로 합친다 (작은 합치기는 잠잠해지기를 기다렸다가)
    if (!deferred) this._mergeDirty(Infinity);
  }

  /** o 가 아직 root 아래에 있나 */
  _under(o) {
    for (let p = o; p; p = p.parent) if (p === this.root) return true;
    return false;
  }
  /** o 의 위쪽(o 자신 제외)에 손대지 않는/움직이는 부품이 있나 */
  _blockedAbove(o) {
    for (let p = o.parent; p && p !== this.root; p = p.parent) if (this.exclude.has(p) || this.dynamic.has(p) || p === this.out) return true;
    return false;
  }
  _blocked(o) {
    return this.exclude.has(o) || this.dynamic.has(o) || o === this.out || this._blockedAbove(o);
  }
  _visible(o) {
    for (let p = o; p && p !== this.root; p = p.parent) if (!p.visible) return false;
    return true;
  }
  _snap(o, n = { o }) {
    n.parent = o.parent;
    n.p = (n.p || new THREE.Vector3()).copy(o.position);
    n.q = (n.q || new THREE.Quaternion()).copy(o.quaternion);
    n.s = (n.s || new THREE.Vector3()).copy(o.scale);
    n.v = o.visible;
    n.mtx = o.matrixAutoUpdate ? null : (n.mtx || new THREE.Matrix4()).copy(o.matrix);
    n.mesh = !!o.isMesh;
    if (n.mesh) {
      n.mat = o.material;
      n.geo = o.geometry;
      n.cs = o.castShadow;
      n.rs = o.receiveShadow;
      n.mv = o.material && !Array.isArray(o.material) ? matVer(o.material) : -1;
    }
    return n;
  }
  /** 지난번과 달라졌나 (자리·회전·크기·보임·부모, 부품이면 재질·모양·그림자·재질 값까지) */
  _changed(n) {
    const o = n.o;
    if (o.parent !== n.parent || o.visible !== n.v) return true;
    if (n.mtx) {
      if (!o.matrix.equals(n.mtx)) return true;
    } else if (!o.position.equals(n.p) || !o.quaternion.equals(n.q) || !o.scale.equals(n.s)) return true;
    if (n.mesh) {
      if (o.material !== n.mat || o.geometry !== n.geo || o.castShadow !== n.cs || o.receiveShadow !== n.rs) return true;
      if (n.mv >= 0 && matVer(o.material) !== n.mv) return true;
    }
    return false;
  }

  _keyOf(o) {
    return `${matKey(o.material)}|${o.castShadow ? 1 : 0}|${o.receiveShadow ? 1 : 0}|${o.material.vertexColors && o.geometry.attributes.color ? 1 : 0}`;
  }
  _watch(o) {
    if (this.watched.has(o)) return;
    this.watched.add(o);
    this.nodes.push(this._snap(o));
  }
  /** 부품들을 묶음에 넣고, 그 부품과 위쪽 부모들을 지켜본다 */
  _addMeshes(meshes) {
    for (const o of meshes) {
      const k = this._keyOf(o);
      let g = this.groups.get(k);
      if (!g) this.groups.set(k, (g = { meshes: [], merged: null }));
      g.meshes.push(o);
      this.keyMap.set(o, k);
      if (g.merged) this._unmerge(k);
      this.dirty.add(k);
      for (let p = o; p && p !== this.root; p = p.parent) this._watch(p);
    }
  }
  /** 아직 묶음에 없는 부품을 찾아 넣는다 — 처음, 그리고 가끔(약 2초마다): 숨어 있었거나 투명했던 부품(딜러 등장 전 등) */
  _rescan() {
    const meshes = [];
    const walk = (o) => {
      if (o === this.out || this.exclude.has(o) || this.dynamic.has(o)) return;
      if (o !== this.root && !o.visible) return;
      if (o !== this.root && !this.keyMap.has(o) && eligible(o)) meshes.push(o);
      for (const c of o.children) walk(c);
    };
    walk(this.root);
    if (meshes.length) this._addMeshes(meshes);
  }
  /** 묶음 하나를 합친다. 지금 보이지 않거나 합칠 수 없는 부품은 빼고(다시 찾기로 나중에) */
  _merge(k) {
    const g = this.groups.get(k);
    if (!g || g.merged) return;
    g.meshes = g.meshes.filter((o) => {
      if (this.keyMap.get(o) === k && this._under(o) && !this._blocked(o) && this._visible(o) && eligible(o) && this._keyOf(o) === k) return true;
      if (this.keyMap.get(o) === k) this.keyMap.delete(o);
      return false;
    });
    const live = g.meshes;
    if (!live.length) {
      this.groups.delete(k);
      return;
    }
    if (live.length < this.minGroup) return; // 하나뿐이면 합칠 것이 없다 (묶음은 남겨 둠 — 같은 재질 부품이 나중에 생기면 같이)
    const root = this.root;
    root.updateMatrixWorld(true);
    const inv = root.matrixWorld.clone().invert();
    const withColor = k.endsWith('|1');
    const keep = withColor ? ['position', 'normal', 'uv', 'color'] : ['position', 'normal', 'uv'];
    const pieces = [];
    const m = new THREE.Matrix4();
    for (const o of live) {
      const geo = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
      for (const name of Object.keys(geo.attributes)) if (!keep.includes(name)) geo.deleteAttribute(name);
      geo.morphAttributes = {};
      if (!geo.attributes.normal) geo.computeVertexNormals();
      if (!geo.attributes.uv) geo.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(geo.attributes.position.count * 2), 2));
      geo.clearGroups();
      m.multiplyMatrices(inv, o.matrixWorld);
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
  }
  /** 잠잠할 때 다시 합칠 묶음들을 합친다 (한 프레임에 너무 많이 하지 않게 꼭짓점 수로 나눔) */
  _mergeDirty(budget) {
    let used = 0;
    for (const k of [...this.dirty]) {
      if (used > budget) break;
      this.dirty.delete(k);
      this._merge(k);
      const g = this.groups.get(k);
      if (g?.merged) used += g.merged.geometry.attributes.position.count;
    }
  }

  _unmerge(k) {
    const g = this.groups.get(k);
    if (!g?.merged) return;
    this.out.remove(g.merged);
    g.merged.geometry.dispose();
    g.merged = null;
    for (const o of g.meshes) o.layers.set(0);
  }
  /** 부품 o(와 그 아래)가 든 묶음을 풀어 원래 부품으로 보이게 */
  _release(o) {
    let hit = false;
    const visit = (x) => {
      const k = this.keyMap.get(x);
      if (k !== undefined) {
        if (this.groups.get(k)?.merged) hit = true;
        this._unmerge(k);
        this.dirty.add(k);
      }
      if (!this.dynamic.has(x) || x === o) for (const c of x.children) visit(c);
    };
    visit(o);
    return hit;
  }
  /** 움직이는 부품이 다시 가만히 있게 됨 → 큰 묶음으로 돌아옴 */
  _rejoin(o, d) {
    if (d.sub) d.sub.dispose();
    this.dynamic.delete(o);
    // 그 아래 지켜보던 부품들은 스냅샷을 새로 (움직이는 동안의 값은 낡았다)
    for (const n of d.kids) {
      this._snap(n.o, n);
      this.nodes.push(n);
    }
    this._rescan();
  }

  /** 그리기 직전에 부른다: 바뀐 부품이 있으면 그 묶음을 바로 풀고, 잠잠해지면 다시 합친다 */
  update() {
    const isScene = this.root.type === 'Scene';
    if (!isScene && !this.root.parent) return;
    this.ticks++;
    let hit = false;
    let prune = false;
    const stash = [];
    for (const n of this.nodes) {
      const o = n.o;
      const d = this.dynamic.get(o);
      if (d) {
        // 움직이는 부품: 다시 가만히 있으면 돌아오기까지 센다
        if (d.sub) d.sub.update();
        if (this._changed(n)) {
          this._snap(o, n);
          d.still = 0;
        } else if (++d.still >= d.wait) {
          if (!this._under(o)) prune = true;
          else if (!this._blockedAbove(o)) this._rejoin(o, d);
        }
        continue;
      }
      if (!this._changed(n)) continue;
      if (this._blockedAbove(o)) {
        // 위쪽이 이미 움직이는 부품이면 그쪽(작은 합치기)이 맡는다
        this._snap(o, n);
        continue;
      }
      // 바뀌었다 → 그 부품(과 그 아래)이 든 묶음을 바로 풀고 움직이는 부품으로.
      if (this._release(o)) hit = true;
      const wait = this.waits.get(o) || REJOIN_FRAMES;
      this.waits.set(o, Math.min(REJOIN_MAX, wait * 2));
      const d2 = { still: 0, wait, sub: null, kids: [] };
      this.dynamic.set(o, d2);
      this._snap(o, n);
      stash.push(o);
      // 통째로 움직이는 묶음이면 그 안쪽 부품끼리는 따로 합친다 (손가락·담뱃갑처럼 안에서는 가만히 있는 부품들)
      if (!o.isMesh && o.parent && this.depth < 4) d2.sub = this._spawnSub(o);
      hit = true;
    }
    // 움직이는 부품의 안쪽은 따로 맡겨 두고(작은 합치기) 매 프레임 확인하지 않는다 — 돌아올 때 다시 지켜봄
    if (stash.length) {
      const set = new Set(stash);
      this.nodes = this.nodes.filter((n) => {
        // 가장 바깥의 새 움직이는 부품을 찾는다
        let top = null;
        for (let p = n.o.parent; p && p !== this.root; p = p.parent) if (set.has(p)) top = p;
        if (!top) return true;
        const dt = this.dynamic.get(top);
        dt.kids.push(n);
        // 안쪽에 이미 움직이는 부품이 있었으면 그 작은 합치기는 정리 (바깥 작은 합치기가 통째로 맡음 — 두 번 그리지 않게)
        const dk = this.dynamic.get(n.o);
        if (dk) {
          if (dk.sub) dk.sub.dispose();
          for (const k of dk.kids) dt.kids.push(k);
          this.dynamic.delete(n.o);
        }
        return false;
      });
    }
    if (prune || this.ticks % 600 === 0) this._prune();
    if (hit) {
      this.calm = 0;
      return;
    }
    if (this.ticks % 120 === 0) this._rescan();
    if (this.dirty.size && ++this.calm >= STABLE_FRAMES) this._mergeDirty(60000);
  }
  /** root 아래에서 빠진 부품(버려진 아이템 등)은 지켜보지 않는다 */
  _prune() {
    this.nodes = this.nodes.filter((n) => {
      if (this._under(n.o)) return true;
      this.watched.delete(n.o);
      const d = this.dynamic.get(n.o);
      if (d) {
        if (d.sub) d.sub.dispose();
        for (const k of d.kids) this.watched.delete(k.o);
        this.dynamic.delete(n.o);
      }
      return false;
    });
    for (const [o, k] of this.keyMap)
      if (!this._under(o)) {
        this.keyMap.delete(o);
        const g = this.groups.get(k);
        if (g) {
          if (g.merged) this._unmerge(k);
          g.meshes = g.meshes.filter((x) => x !== o);
          this.dirty.add(k);
        }
      }
  }

  _spawnSub(o) {
    let n = 0;
    o.traverse((c) => eligible(c) && n++);
    if (n < 4) return null;
    return new AutoBaker(o, { minGroup: this.minGroup, depth: this.depth + 1, deferred: true });
  }
  dispose() {
    for (const d of this.dynamic.values()) if (d.sub) d.sub.dispose();
    this.dynamic.clear();
    for (const k of [...this.groups.keys()]) this._unmerge(k);
    if (this.out.parent) this.out.parent.remove(this.out);
    this.groups.clear();
    this.keyMap.clear();
    this.nodes = [];
    this.watched.clear();
  }

  /** 합친 그리기 수 (안쪽 작은 합치기 포함) */
  get calls() {
    let n = this.out.children.length;
    for (const d of this.dynamic.values()) if (d.sub) n += d.sub.calls;
    return n;
  }
  get subCount() {
    let n = 0;
    for (const d of this.dynamic.values()) if (d.sub) n += 1 + d.sub.subCount;
    return n;
  }
}
