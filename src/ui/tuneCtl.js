// 테스트 모드 [🛠 조정] 패널 (2026-11-14 사용자 요청): 정지한 채 딜러 머리·손·총·손에 든 아이템의 위치·각도,
// 딜러 손가락 마디, 연출 값(돋보기 깨는 곳 등)을 바꿔 보고, 맞춘 값을 복사해 보내 주면 코드에 굳힌다.
import * as THREE from 'three';
import { HAND_POSES, HEAD_SHAPE } from '../scene/models.js';
import { TUNE, TUNE_DEFS, setTune, resetTune } from '../tune.js';
import { ITEMS } from '../engine/items.js';

const R2D = 180 / Math.PI;
const f3 = (v) => v.toFixed(3);
const POSE_NAMES = {
  idle: '평소 (기다리는 손)',
  trigger: '총 손잡이 + 검지 방아쇠',
  grip: '막대 감싸 쥐기',
  fist: '주먹 (아이템 쥠)',
  open: '편 손',
  reach: '집으러 가는 손 (텀블러 잡듯)',
  cradle: '펌프 아래에서 받침',
  drape: '위에서 덮어 쥠',
  pinch: '집기',
  relax: '테이블 테두리 잡기 (다시 나타날 때)',
  cuffed: '수갑 찬 손',
  flat: '쫙 편 손',
  invHold: '인버터 든 왼손 (전용)',
  earGrip: '대포폰 귀에 댄 손 (전용)',
};

export class TuneCtl {
  constructor(stage, hud, director) {
    this.st = stage;
    this.hud = hud;
    this.dir = director;
    this.objs = []; // [{ name, obj }]
    this.sel = 0;
    this.pose = 'idle';
    this.poseShow = false;
    // 손 모양 처음 값 (복사·되돌리기용)
    this.head0 = { ...HEAD_SHAPE };
    this.pose0 = {};
    for (const [k, v] of Object.entries(HAND_POSES)) this.pose0[k] = JSON.parse(JSON.stringify(v));
  }

  open() {
    this.refreshObjs();
    this._poseUi();
    this._paramUi();
    // 고른 물건의 지금 값은 계속 갱신
    clearInterval(this._timer);
    this._timer = setInterval(() => this._info(), 250);
  }

  // ───────── ① 물건 ─────────
  refreshObjs() {
    const st = this.st;
    const d = st.dealer.userData;
    const list = [
      { name: '딜러 머리', obj: d.head },
      { name: '딜러 오른손 (내 기준 왼쪽)', obj: d.gloves.r },
      { name: '딜러 왼손 (내 기준 오른쪽)', obj: d.gloves.l },
      { name: '총', obj: st.gun },
    ];
    const seen = new Set(list.map((x) => x.obj));
    const push = (obj, tag) => {
      if (!obj || seen.has(obj)) return;
      seen.add(obj);
      const id = obj.userData?.itemId;
      list.push({ name: `${id ? ITEMS[id]?.name ?? id : '물건'} ${tag}`, obj });
    };
    push(this.dir.active?.mesh, '(지금 쓰는 중)');
    for (const o of st.holdSways.keys()) push(o, '(손에 듦)');
    if (st.cutPiece) push(st.cutPiece, '(잘린 총열)');
    // 테이블 위로 들려 있는 아이템
    for (const o of st.temps) if (o.userData?.itemId && o.position.y > 0.95) push(o, '(들림)');
    this.objs = list;
    const cur = this.objs[this.sel]?.obj;
    this.sel = Math.max(0, this.objs.findIndex((x) => x.obj === cur));
    this.hud.tuneSelect(
      'obj',
      this.objs.map((x, i) => [i, (st.tuneOffsets.has(x.obj) ? '✎ ' : '') + x.name]),
      this.sel,
      (v) => {
        this.sel = Number(v);
        this._objUi();
      },
    );
    this._objUi();
  }
  _off(obj, make = false) {
    let o = this.st.tuneOffsets.get(obj);
    if (!o && make) {
      o = { p: new THREE.Vector3(), r: new THREE.Euler() };
      this.st.tuneOffsets.set(obj, o);
    }
    return o;
  }
  _objUi() {
    const o = this._off(this.objs[this.sel]?.obj);
    const p = o?.p ?? new THREE.Vector3();
    const r = o?.r ?? new THREE.Euler();
    this.hud.tuneRows('obj', [
      { id: 'obj:px', label: '좌우 X (+ 내 기준 오른쪽)', value: f3(p.x), step: 0.002, min: -0.3, max: 0.3 },
      { id: 'obj:py', label: '위아래 Y (+ 위)', value: f3(p.y), step: 0.002, min: -0.3, max: 0.3 },
      { id: 'obj:pz', label: '앞뒤 Z (+ 내 쪽)', value: f3(p.z), step: 0.002, min: -0.3, max: 0.3 },
      { id: 'obj:rx', label: '회전 X (도, 물건 자기 축)', value: (r.x * R2D).toFixed(1), step: 1, min: -180, max: 180 },
      { id: 'obj:ry', label: '회전 Y (도)', value: (r.y * R2D).toFixed(1), step: 1, min: -180, max: 180 },
      { id: 'obj:rz', label: '회전 Z (도)', value: (r.z * R2D).toFixed(1), step: 1, min: -180, max: 180 },
      // (2026-11-14 사용자 24차) 딜러 머리만: 위아래·양옆·앞뒤로 늘리기
      ...(this.objs[this.sel]?.obj === this.st.dealer.userData.head
        ? [
            { id: 'head:w', group: '머리 크기 (1 = 그대로)', label: '양옆으로 늘림', value: HEAD_SHAPE.w.toFixed(2), step: 0.02, min: 0.4, max: 2 },
            { id: 'head:h', group: '머리 크기 (1 = 그대로)', label: '위아래로 늘림', value: HEAD_SHAPE.h.toFixed(2), step: 0.02, min: 0.4, max: 2 },
            { id: 'head:d', group: '머리 크기 (1 = 그대로)', label: '앞뒤로 늘림', value: HEAD_SHAPE.d.toFixed(2), step: 0.02, min: 0.4, max: 2 },
          ]
        : []),
    ]);
    this._info();
  }
  _info() {
    const it = this.objs[this.sel];
    if (!it) return this.hud.tuneInfo('');
    const obj = it.obj;
    const o = this._off(obj);
    const p = obj.position.clone();
    const q = obj.quaternion.clone();
    if (o) {
      p.add(o.p);
      q.multiply(new THREE.Quaternion().setFromEuler(o.r));
    }
    const e = new THREE.Euler().setFromQuaternion(q);
    this.hud.tuneInfo(`지금 자리 (${f3(p.x)}, ${f3(p.y)}, ${f3(p.z)})\n지금 각도(도) (${(e.x * R2D).toFixed(1)}, ${(e.y * R2D).toFixed(1)}, ${(e.z * R2D).toFixed(1)})`);
  }
  objReset() {
    const it = this.objs[this.sel];
    if (it) this.st.tuneOffsets.delete(it.obj);
    this.refreshObjs();
  }

  // ───────── ② 손 모양 ─────────
  _poseUi() {
    this.hud.tuneSelect(
      'pose',
      Object.keys(HAND_POSES).map((k) => [k, POSE_NAMES[k] ?? k]),
      this.pose,
      (v) => {
        this.pose = v;
        if (this.poseShow) this.showPose(true);
        this._poseUi();
      },
    );
    const P = HAND_POSES[this.pose];
    const J = P.j ?? [1.45, 1.7, 1.05];
    const fj = P.fj?.[0];
    const F = ['검지', '중지', '약지', '새끼'];
    const rows = [];
    F.forEach((n, i) => rows.push({ id: `pose:curl${i}`, group: '손가락 굽힘 (0 = 폄, 1 = 다 접음)', label: n, value: P.curl[i].toFixed(2), step: 0.02, min: -0.5, max: 1.5 }));
    ['뿌리 마디', '가운데 마디', '끝 마디'].forEach((n, i) => rows.push({ id: `pose:j${i}`, group: '마디별 굽는 비율 (네 손가락 공통)', label: n, value: J[i].toFixed(2), step: 0.05, min: 0, max: 3 }));
    ['뿌리 마디', '가운데 마디', '끝 마디'].forEach((n, i) =>
      rows.push({ id: `pose:fj${i}`, group: '검지만 따로 (도, 비우면 위 값대로)', label: n, value: fj ? (fj[i] * R2D).toFixed(0) : '', step: 2, min: -90, max: 150 }),
    );
    // 손가락 뿌리 회전 (2026-11-14 사용자 요청)
    F.forEach((n, i) => rows.push({ id: `pose:fy${i}`, group: '손가락 뿌리 옆으로 젖힘 (도, + 엄지 쪽)', label: n, value: ((P.fy?.[i] ?? 0) * R2D).toFixed(0), step: 2, min: -90, max: 90 }));
    F.forEach((n, i) => rows.push({ id: `pose:fz${i}`, group: '손가락 뿌리 비틀기 (도)', label: n, value: ((P.fz?.[i] ?? 0) * R2D).toFixed(0), step: 2, min: -90, max: 90 }));
    rows.push({ id: 'pose:ty', group: '엄지', label: '뿌리 옆으로 (도)', value: ((P.ty ?? 0) * R2D).toFixed(0), step: 2, min: -120, max: 120 });
    rows.push({ id: 'pose:tz', group: '엄지', label: '뿌리 비틀기 (도)', value: ((P.tz ?? 0) * R2D).toFixed(0), step: 2, min: -120, max: 120 });
    rows.push({ id: 'pose:thumb0', group: '엄지', label: '첫 마디 굽힘 (뿌리 쪽)', value: (P.thumb0 ?? P.thumb * 0.5).toFixed(2), step: 0.02, min: -0.5, max: 2 });
    rows.push({ id: 'pose:thumb1', group: '엄지', label: '끝 마디 굽힘', value: (P.thumb1 ?? P.thumb * 0.9).toFixed(2), step: 0.02, min: -0.5, max: 2 });
    rows.push({ id: 'pose:thumbIn', group: '엄지', label: '손바닥 쪽으로 넘어옴', value: P.thumbIn.toFixed(2), step: 0.02, min: -1.5, max: 1.5 });
    rows.push({ id: 'pose:spread', group: '손가락 사이 벌림', label: '벌림', value: (P.spread ?? 0).toFixed(2), step: 0.01, min: -0.5, max: 1 });
    this.hud.tuneRows('pose', rows);
  }
  showPose(on) {
    this.poseShow = on;
    this.st.handPose.r = on ? this.pose : null;
    this.st.handPose.l = on ? this.pose : null;
  }

  // ───────── ③ 연출 값 ─────────
  _paramUi() {
    this.hud.tuneRows(
      'param',
      TUNE_DEFS.map(([k, g, label, , step, min, max]) => ({ id: `param:${k}`, group: g, label, value: TUNE[k], step, min, max })),
    );
  }

  // ───────── 값 바뀜 ─────────
  set(id, v) {
    const [sec, key] = id.split(':');
    if (sec === 'obj') {
      const it = this.objs[this.sel];
      if (!it) return;
      const o = this._off(it.obj, true);
      if (key[0] === 'p') o.p[key[1]] = v;
      else o.r[key[1]] = v / R2D;
      this._info();
    } else if (sec === 'pose') {
      const P = HAND_POSES[this.pose];
      if (key.startsWith('curl')) P.curl = P.curl.map((c, i) => (i === Number(key[4]) ? v : c));
      else if (key[0] === 'j' && key.length === 2) {
        const J = [...(P.j ?? [1.45, 1.7, 1.05])];
        J[Number(key[1])] = v;
        P.j = J;
      } else if (key.startsWith('fj')) {
        const i = Number(key[2]);
        const J = P.j ?? [1.45, 1.7, 1.05];
        const cur = P.fj?.[0] ?? J.map((m) => P.curl[0] * m);
        const row = [...cur];
        row[i] = v / R2D;
        P.fj = [row, P.fj?.[1] ?? null, P.fj?.[2] ?? null, P.fj?.[3] ?? null];
      } else if (key === 'fy0' || key === 'fy1' || key === 'fy2' || key === 'fy3' || key.startsWith('fz')) {
        const arr = key.slice(0, 2);
        const row = [...(P[arr] ?? [0, 0, 0, 0])];
        row[Number(key[2])] = v / R2D;
        P[arr] = row;
      } else if (key === 'ty' || key === 'tz') P[key] = v / R2D;
      else P[key] = v;
    } else if (sec === 'head') {
      if (v > 0.2 && v < 3) HEAD_SHAPE[key] = v;
      this.st.applyHeadShape();
    } else if (sec === 'param') {
      setTune(key, v);
      // (84차) 딜러 가면 값은 바로 다시 만든다
      if (/^(mask|eye|mouth|sad)/.test(key)) this.st.dealer.userData.rebuildMask?.();
    }
  }

  /** [📋 바꾼 값 복사] 글 */
  copyText() {
    const L = [];
    const st = this.st;
    if (st.tuneOffsets.size) {
      L.push('[① 물건 위치·각도]');
      for (const [obj, o] of st.tuneOffsets) {
        const name = this.objs.find((x) => x.obj === obj)?.name ?? obj.userData?.itemId ?? '물건';
        const p = obj.position.clone().add(o.p);
        const q = obj.quaternion.clone().multiply(new THREE.Quaternion().setFromEuler(o.r));
        const e = new THREE.Euler().setFromQuaternion(q);
        L.push(
          `${name}: 이동 (${f3(o.p.x)}, ${f3(o.p.y)}, ${f3(o.p.z)}) 회전(도) (${(o.r.x * R2D).toFixed(1)}, ${(o.r.y * R2D).toFixed(1)}, ${(o.r.z * R2D).toFixed(1)})` +
            ` → 자리 (${f3(p.x)}, ${f3(p.y)}, ${f3(p.z)}) 각도 (${(e.x * R2D).toFixed(1)}, ${(e.y * R2D).toFixed(1)}, ${(e.z * R2D).toFixed(1)})`,
        );
      }
      const scene = this.dir.holdName ?? '';
      if (scene) L.push(`(장면: ${scene})`);
    }
    if (HEAD_SHAPE.w !== this.head0.w || HEAD_SHAPE.h !== this.head0.h || HEAD_SHAPE.d !== this.head0.d) {
      L.push(`[① 딜러 머리 크기] 양옆 ${HEAD_SHAPE.w.toFixed(2)} · 위아래 ${HEAD_SHAPE.h.toFixed(2)} · 앞뒤 ${HEAD_SHAPE.d.toFixed(2)}`);
    }
    const poseLines = [];
    for (const [k, v] of Object.entries(HAND_POSES)) {
      if (JSON.stringify(v) !== JSON.stringify(this.pose0[k])) poseLines.push(`${k}: ${JSON.stringify(v, (_, x) => (typeof x === 'number' ? Math.round(x * 1000) / 1000 : x))}`);
    }
    if (poseLines.length) L.push('[② 손 모양]', ...poseLines);
    const pl = TUNE_DEFS.filter(([k, , , def]) => TUNE[k] !== def).map(([k, g, label]) => `${g} · ${label}: ${TUNE[k]} (${k})`);
    if (pl.length) L.push('[③ 연출 값]', ...pl);
    return L.length ? L.join('\n') : '(바꾼 값이 없습니다)';
  }
  resetAll() {
    this.st.tuneOffsets.clear();
    for (const [k, v] of Object.entries(this.pose0)) HAND_POSES[k] = JSON.parse(JSON.stringify(v));
    Object.assign(HEAD_SHAPE, this.head0);
    this.st.applyHeadShape();
    resetTune();
    this.st.dealer.userData.rebuildMask?.();
    this.open();
  }
}
