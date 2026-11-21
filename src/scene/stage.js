// 3D 무대: 어두운 지하 방, 테이블, 총, 딜러(얼굴+장갑), 카메라(내 시선), 터치 판정, 화면 효과.
// 플레이어는 손이 없다. 시선(카메라)만 움직이고, 물건이 시야 앞으로 떠 와서 쓰인다.
import * as THREE from 'three';
import { tick, animate, moveTo, aimQuat, ease, wait, PAUSE } from './anim.js';
const wait0 = wait;
/** (66차) 보급 상자에서 알약 상자를 보여 줄 때의 기울기 (라디안) */
export const PILL_SHOW = { x: 1.0, y: 0.0, z: 0.55 };
import { makeMoneyRig } from './money.js';
import { TABLE_Y, makeGun, makeDealer, makeShell, makeItem, dissolvable, makeChair, makeDoor, makeCapsule, HAND_POSES, HEAD_SHAPE, GUN_SX, GUN_SY } from './models.js';
import { buildTable, rectPos, RECT, RHOLE, slotPos, gridCenter, GUN_REST, ITEM_SCALE, RIM_TOP, HALF_W, HALF_D, RIM_W, STRIP, BOARD_POS, CELL_X, CELL_Z, TZ, NEAR_Z, FAR_Z, stripCenter } from './table.js';
import { FreeCam } from './freeCam.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { AutoBaker, bakeFrame } from './bake.js';
import { makeHaze } from './haze.js';
import { withGrit } from './grit.js';
import { buildHall } from './hall.js';
import { TUNE } from '../tune.js';

// 딜러 장갑(바깥 묶음) 기준 주먹 속 자리: 손바닥 쪽(-Y)·손가락 쪽(+Z) (안쪽 손 크기 1.08 포함)
// (2026-11-15) 주먹 속 = 손가락 뿌리 마디 안쪽 (손바닥 아래 3cm, 손가락 뿌리보다 1.5cm 손목 쪽). 예전 (0,-0.035,0.048)은 손가락 앞이라
// 쥔 손잡이가 손가락 바깥으로 보였다
export const GRIP_FIST = new THREE.Vector3(0, -0.031, 0.023);
const T = TABLE_Y;
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const UP = V(0, 1, 0);
const DOOR_Z = 2.4;
// 내 자리 눈 위치 (2026-11-13: 참고 GIF 사진에 맞춘 값. 테이블 내 쪽 끝에서 약 18cm 뒤, 테이블 면보다 49cm 위)
const SEAT = V(0.003, 1.311, 1.067);
// 시선 방향: 아래로 숙인 각도(도)로 만든다
const pitchLook = (pos, deg, d = 1) => pos.clone().add(V(0, -Math.sin((deg * Math.PI) / 180) * d, -Math.cos((deg * Math.PI) / 180) * d));
// 가로 화면 고정 시점. 탄 막대·전광판은 그 물건 기준 상대 좌표라서 물건을 옮겨도 따라간다
// (GIF 맞춤 2026-11-13: 딜러 시선 = 12.6도 숙임, 기본 시선 = 41.7도 숙임. 고개를 숙이면 눈이 아주 조금 올라가고 뒤로 간다)
const BASE_EYE = V(0.002, 1.349, 1.11);
const FIXED = {
  base: { pos: BASE_EYE, look: pitchLook(BASE_EYE, 41.7, 0.8) }, // 내 차례(행동 고르기): 테이블 전체를 내려다봄
  sit: { pos: SEAT, look: pitchLook(SEAT, 12.6) }, // 딜러를 쏠 때, 딜러가 장전·행동할 때
  // 총을 들었을 때 (참고 GIF 2026-11-13): 시선은 기본 시선 그대로
  gunHeld: { pos: BASE_EYE, look: pitchLook(BASE_EYE, 41.7, 0.8) },
  // 나를 겨눌 때 (사용자 GIF): 고개를 들어 딜러를 본다 (딜러를 쏠 때 시선과 같음)
  aimSelf: { pos: SEAT, look: pitchLook(SEAT, 12.6) },
  // (2026-11-15 사용자 자유 카메라 좌표 pos(0.145,0.977,0.319) look(0.285,0.827,0.171) → 탄 막대 가운데 기준)
  stripRel: { pos: V(-0.168, 0.152, 0.154), look: V(-0.028, 0.002, 0.006) }, // 탄 확인 (탄 막대 가운데 기준)
  boardRel: { pos: V(-0.11, 0.11, 0.103), look: V(-0.027, 0.064, 0.027) }, // 라이프 확인 (전광판 바닥 가운데 기준)
};
const rel = (origin, r) => ({ pos: origin.clone().add(r.pos), look: origin.clone().add(r.look) });
/** 총 자세: 총구 방향 muzzle, 펌프(총의 -y)가 pumpDir 쪽을 보게 */
function gunBasis(muzzle, pumpDir) {
  const z = muzzle.clone().normalize().negate();
  const y = pumpDir.clone().negate();
  y.addScaledVector(z, -y.dot(z)).normalize();
  const x = new THREE.Vector3().crossVectors(y, z);
  return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
}
// 총 모델 안에서 약실·총구까지의 거리 (바깥 그룹 기준, 0.75배)
const GUN_MUZZLE_LEN = 0.62 * 0.75;
// 딜러가 자기를 겨눌 때 몸을 펴며 고개가 올라가는 높이
const SELF_RAISE = 0; // (2026-11-13 사용자) 자기를 겨눌 때 고개가 올라가는 효과 없음 (예전 0.1)
// 딜러가 맞아 날아갈 때 손: 위로 들리는 높이(m)와 손바닥이 보이게 젖히는 각(라디안). 사용자: "조금씩 늘려 가자"
const VANISH_HAND_UP = 0.07;
const VANISH_HAND_TILT = 0.6;
// 딜러가 자기를 겨눌 때 총구 방향
// 2026-11-13 사용자: 개머리판은 테이블 아래가 아니라 테이블 위 (내 쪽으로 눕혀 턱을 겨눈다, 테이블 위 약 7cm)
// 2026-11-13(2): 총을 옆으로 눕히지 않는다 — 내가 딜러를 겨눌 때처럼 바로 선(손잡이가 아래) 총이 나→딜러 방향으로 놓여 턱을 겨눈다
// (2026-11-14 사용자 그림 `총그림판.png`) 총 전체가 테이블 위에 보인다: 총구는 딜러 턱 밑, 총 몸통은 내 쪽으로 거의 눕혀
// 테이블 위로 뻗고(개머리판이 테이블 위 약 4cm), 총은 뒤집혀 펌프가 하늘을 본다. 이 값은 총구가 향하는 방향(내 쪽 → 딜러, 살짝 위)
// (2026-11-14 사용자 2차) 비스듬하게 말고 나와 일직선 (예전 x 0.22)
const DEALER_SELF_DIR = V(0, 0.2, -0.95).normalize();
// 수갑 찬 딜러의 두 손: 테이블 끝에 모아 둔다 (사용자 좌표로 보는 자리)
// (2026-11-15 사용자) 수갑에 묶인 손을 좀 더 뒤로 (8cm)
// (2026-11-15 사용자) 거의 주먹으로 접은 두 손이 서로 마주 본다 (손등은 바깥, 손가락은 내 쪽·살짝 위)
const cuffHandRot = (sx) => {
  const Z = V(0, 0.45, 1).normalize(); // 손가락 (sx: -1 = 내 기준 왼쪽 손). (50차 사용자) 바깥으로 벌어진 V 자 → 두 손이 나란히
  const Y = V(sx, 0.15, 0).addScaledVector(Z, -V(sx, 0.15, 0).dot(Z)).normalize(); // 손등 = 바깥
  const X = new THREE.Vector3().crossVectors(Y, Z);
  return new THREE.Euler().setFromRotationMatrix(new THREE.Matrix4().makeBasis(X, Y, Z));
};
const CUFF_HANDS = {
  // (35차 사용자) 두 손을 조금 더 벌린다 — 수갑 고리 두 개(가운데에서 ±0.08)와 손목이 맞게
  r: { pos: V(-0.08, 0.875, -0.76), rot: cuffHandRot(-1) },
  l: { pos: V(0.08, 0.875, -0.76), rot: cuffHandRot(1) },
};
export const CUFF_POINT = V(0, 0.88, -0.796); // 수갑이 걸리는 손목 사이
const PADDLE_SWING = 2.0; // 제세동기 패드가 몸 옆에서 돌아 들어오는 각 (라디안)
// 수갑에 묶인 딜러가 평소 바라보는 곳: 수갑이 아니라 앞쪽 조금 아래 (죄지은 듯 시선을 피한다)
// (36차 사용자) 조금 더 내려 테이블의 총 쪽을 본다 (나를 보지 않는다)
export const CUFF_IDLE_GAZE = V(0, 0.86, 0.1);
export const BOW_GAZE = V(0, 1.0, 0.0); // 대포폰을 귀에 댈 때의 숙임 (예전 값 그대로)
// 딜러가 나에게 수갑을 채울 때/채워진 채 쉴 때 보여 주는 시선 (사용자 좌표): 내 왼쪽 아래
// (GIF 7, 2026-11-13) 고개를 왼쪽 아래로 확 돌려 테이블 내 쪽 왼편에 놓인 수갑을 내려다본다 (몸도 살짝 왼쪽으로)
export const PLAYER_CUFF_VIEW = { pos: SEAT.clone().add(V(-0.05, -0.02, -0.03)), look: V(-0.33, 0.825, NEAR_Z - 0.08) };
// 수갑 보여 주기 (사용자 좌표를 딜러 손이 낮아진 만큼 옮김)
export const CUFF_VIEW = { pos: V(-0.289, 1.147, -0.427), look: V(0.92, 0.08, -1.456) };
// 딜러가 톱을 테이블에 박았을 때의 클로즈업 (사용자 좌표 2026-11-12). 이 시점 그대로 잘린 자리를 벤다
export const SAW_VIEW = { pos: V(0.045, 0.98, -0.031 + TZ), look: V(0.095, 0.826, -0.264 + TZ) };

function noiseTexture(base, spots, size = 256, repeat = 4) {
  const cv = document.createElement('canvas');
  cv.width = cv.height = size;
  const c = cv.getContext('2d');
  c.fillStyle = base;
  c.fillRect(0, 0, size, size);
  for (let i = 0; i < size * 12; i++) {
    c.fillStyle = Math.random() < 0.5 ? 'rgba(0,0,0,0.12)' : 'rgba(255,255,255,0.03)';
    c.fillRect(Math.random() * size, Math.random() * size, 2, 2);
  }
  for (let i = 0; i < spots; i++) {
    c.fillStyle = `rgba(0,0,0,${0.08 + Math.random() * 0.15})`;
    c.beginPath();
    c.ellipse(Math.random() * size, Math.random() * size, 10 + Math.random() * 40, 6 + Math.random() * 30, Math.random() * 3, 0, Math.PI * 2);
    c.fill();
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeat, repeat);
  return tex;
}

/** 오른쪽 벽 벽돌 무늬 */
function brickTexture() {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 256;
  const c = cv.getContext('2d');
  c.fillStyle = '#1c1512';
  c.fillRect(0, 0, 256, 256);
  const bh = 32;
  for (let row = 0; row < 8; row++) {
    const off = row % 2 ? 32 : 0;
    for (let col = -1; col < 5; col++) {
      const r = 58 + Math.random() * 25;
      c.fillStyle = `rgb(${r},${r * 0.55},${r * 0.45})`;
      c.fillRect(col * 64 + off + 3, row * bh + 3, 58, bh - 6);
      for (let i = 0; i < 30; i++) {
        c.fillStyle = 'rgba(0,0,0,0.15)';
        c.fillRect(col * 64 + off + 3 + Math.random() * 56, row * bh + 3 + Math.random() * 26, 3, 3);
      }
    }
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 2.5);
  return tex;
}

export class Stage {
  constructor(container) {
    this.container = container;
    const renderer = (this.renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' }));
    // (38차 최적화) 화면은 늘 색감 필터용 그림판(자체 가장자리 다듬기 4x)을 거쳐 그려지므로, 캔버스 쪽 가장자리 다듬기는 쓰이지 않으면서 메모리·시간만 썼다 → 끔 // (37차) 외장 그래픽이 있으면 그걸 쓰게 요청
    // (28차 휴대폰 성능) 터치 화면(휴대폰·태블릿)은 픽셀 밀도를 1.5배까지만, 그림자는 가벼운 방식으로
    this.lowPower = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, this.lowPower ? 1.5 : 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = this.lowPower ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.1;
    container.appendChild(renderer.domElement);
    this.canvas = renderer.domElement;
    this._initRetro();

    this.fx = {};
    for (const name of ['vignette', 'flash', 'fade']) {
      const d = document.createElement('div');
      d.className = `fx fx-${name}`;
      container.appendChild(d);
      this.fx[name] = d;
    }
    this.fx.fade.style.opacity = '1';
    // (58차 사용자) 불러오는 중 표시: 검은 화면 오른쪽 아래에서 빙글빙글 (CSS 회전이라 계산으로 바빠도 돈다)
    const ld = document.createElement('div');
    ld.className = 'loading-ind';
    ld.innerHTML = '<span class="spin"></span><span class="txt">LOADING</span>';
    container.appendChild(ld);
    this.fx.loading = ld;

    const scene = (this.scene = new THREE.Scene());
    scene.background = new THREE.Color(0x000000);
    scene.fog = new THREE.FogExp2(0x000000, 0.16);

    this.camera = new THREE.PerspectiveCamera(54.6, 1, 0.01, 40);
    scene.add(this.camera); // 카메라에 붙인 물건(제세동기 패드)이 그려지게
    this.base = { pos: V(0, 2, 0.8), look: V(0, T, 0) };
    this.camPos = this.base.pos.clone();
    this.camLook = this.base.look.clone();
    this.bob = V(0, 0, 0);
    this.roll = 0; // 고개 기울임 (라디안)
    this.zoom = 1; // 1보다 크면 살짝 당겨 본다 (시야각을 좁힘)
    this.shakeAmt = 0;
    this.idleSway = 1; // 0 이면 미세한 흔들림 없음
    // 실제 카메라는 camPos/camLook 을 아주 짧게 늦게 따라간다 → 시선 이동이 이어질 때 뚝뚝 끊기지 않는다
    this._eyeP = this.camPos.clone();
    this._eyeL = this.camLook.clone();
    // 내 손으로 하는 동작에 시선·몸이 살짝 따라간다 (followObj = 내가 쥔 물건)
    this.followObj = null;
    this.followAmt = 0;
    this._follow = V(0, 0, 0);
    this._followBody = V(0, 0, 0);
    this._followPrev = null;
    this._tv = [V(0, 0, 0), V(0, 0, 0), V(0, 0, 0)];
    // 총 반동: 고개가 툭 들렸다 돌아온다
    this.kick = 0;
    this._kickT = 0;
    // 손에 든 총은 미세하게 흔들리고(숨·손떨림), 펌프를 당기면 더 크게 덜컥인다. 그릴 때만 더했다가 되돌린다
    this._jolt = 0;
    this._joltV = 0;
    this._swP = V(0, 0, 0);
    this._swQ = new THREE.Quaternion();
    this._swE = new THREE.Euler();
    this._gunBaseP = V(0, 0, 0);
    this._gunBaseQ = new THREE.Quaternion();
    this._swayOn = false;
    // 손에 든 아이템도 사람 손처럼 가만히 있지 않고 아주 조금씩 흔들린다 (mesh → { glove, amp, w, ph, ... }). 그릴 때만 더했다 되돌린다
    this.holdSways = new Map();
    // (2026-11-15 사용자) 딜러가 쥔 아이템: 손이 아이템을 쥔 관계 그대로 매 프레임 붙어 다닌다 (mesh → {k, p, q, f})
    this.grips = new Map();
    this._gripTmp = new THREE.Vector3();
    this._holdOn = [];
    // 펌프를 당길 때 시선이 펌프 쪽으로 살짝 (0~1, 목표 → 실제는 조금 늦게 따라감)
    this._pumpLook = 0;
    this._pumpLookT = 0;
    this._pumpLookV = 0;
    this.handDrift = 0; // (27차) 사람 손처럼 느리게 떠도는 총 흔들림 (0~1, _applyGunSway)
    this._pumpBody = 0; // (24차) 펌프질하는 동안 총 전체가 같이 움직이는 정도 (용수철처럼 따라감)
    this._pumpBodyV = 0;
    this.sfx = null; // 소리 (director 가 넣어 준다: 펌프 철컥-착)

    const _n0 = this.scene.children.length;
    this._buildRoom();
    // (39차 최적화) 방의 벽·소품은 움직이지 않는다 → 매 프레임 자리 계산을 건너뛴다 (문은 열리니 제외)
    for (const o of this.scene.children.slice(_n0)) {
      if (o === this.door || o.isLight || o === this.badBulb?.mesh) continue;
      o.updateMatrixWorld(true);
      o.traverse((c) => {
        c.matrixAutoUpdate = false;
      });
    }
    this.hall = buildHall(scene, DOOR_Z);
    this.table = buildTable(scene);
    this.drawer = this._makeDrawer(scene);

    this.gun = makeGun();
    scene.add(this.gun);
    this.gun.userData.hit = this._hitBox(this.gun, [0.08, 0.17, 0.93], [0, -0.032, -0.132], { type: 'gun' }); // (87차 버그) 실제 총 크기(아래로 처진 개머리판 포함)에 맞춤 — 예전 [0.08,0.12,0.75] 는 개머리판 아래·끝이 안 눌렸다
    this._bakeGun();
    this.gunToRest();

    this.dealer = makeDealer();
    scene.add(this.dealer);
    this.headBase = this.dealer.userData.head.position.clone();
    this.headScale = this.dealer.userData.head.scale.x / HEAD_SHAPE.w;
    this.headDrop = 0;
    this.gazeTarget = SEAT.clone();
    this.gazeOn = true;
    this.headTilt = 0;
    this.headYaw = 0;
    // 딜러 손 모양을 연출이 직접 정할 때 (HAND_POSES 이름 또는 값). null 이면 자동(쥐고 있으면 쥔 모양, 아니면 살짝 굽힌 손)
    this.handPose = { r: null, l: null };
    this.gloveFollow = null;
    this.hideDealer();

    this.slots = { player: Array(8).fill(null), dealer: Array(8).fill(null) };
    this.highlights = [];
    this.temps = new Set();
    this.tuneOffsets = new Map(); // 테스트 [🛠 조정] 물건 → { p: Vector3, r: Euler }
    this._tq = new THREE.Quaternion();
    this.particles = [];
    this.stuck = []; // 테이블에 꽂힌 돋보기 등
    this.shells = []; // 테이블에 떨어져 남은 탄피
    this.raycaster = new THREE.Raycaster();
    this.raycaster.layers.enableAll(); // (76차) 합치기로 화면에서 빠진 원래 부품(층 31)도 누르기 판정에는 그대로
    this.viewOverrides = {}; // 자유 카메라로 저장한 시점 (이름 → {pos, look})
    this.freeCam = new FreeCam(this);

    window.addEventListener('resize', () => this.resize());
    this.resize();
    this.clock = new THREE.Clock();
    this._dummy = new THREE.Object3D();
    renderer.setAnimationLoop((now) => this._frame(now));
  }

  // ───────── 방 ─────────
  _buildRoom() {
    const s = this.scene;
    const floorMat = new THREE.MeshStandardMaterial(withGrit({ map: noiseTexture('#26221f', 30, 256, 6), roughness: 0.95 }, 'wall'));
    // (55차 사용자) 예전 바닥(6x9m)이 방 밖 복도 난간 너머까지 튀어나와 흡연자 앞에 "검은 바닥"으로 보였다 → 방 크기에 딱 맞춤
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(1.45 * 2, DOOR_Z + 1.75), floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.z = (DOOR_Z - 1.75) / 2;
    floor.receiveShadow = false; // (52차 사용자) 테이블 밑 바닥에 아이템 그림자가 비쳐 보이던 것 — 그림자는 테이블 위에만
    s.add(floor);

    // 2026-11-13: 참고 GIF처럼 방을 좁게 — 딜러 시선에서 양옆 벽과 소품, 딜러 뒤 조명이 보인다 (모양은 우리 디자인)
    const RX = 1.45; // 양옆 벽
    const BZ = -1.75; // 딜러 뒤 벽
    const CH = 2.45; // 천장 높이
    const wallMat = new THREE.MeshStandardMaterial(withGrit({ map: noiseTexture('#2a2724', 40, 256, 3), roughness: 0.95 }, 'wall'));
    const brickMat = new THREE.MeshStandardMaterial(withGrit({ map: brickTexture(), roughness: 0.9 }, 'wall'));
    const wall = (w, h, x, y, z, ry, mat = wallMat) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
      m.position.set(x, y, z);
      m.rotation.y = ry;
      m.receiveShadow = true;
      s.add(m);
      return m;
    };
    const depth = DOOR_Z - BZ;
    const midZ = (DOOR_Z + BZ) / 2;
    // 딜러 뒤는 아무것도 없는 완전한 암흑 (2026-11-13 사용자: 딜러 뒤에 구조물 없음)
    wall(RX * 2, CH, 0, CH / 2, BZ, 0, new THREE.MeshBasicMaterial({ color: 0x000000 }));
    wall(depth, CH, -RX, CH / 2, midZ, Math.PI / 2);
    wall(depth, CH, RX, CH / 2, midZ, -Math.PI / 2, brickMat); // 오른쪽: 벽돌
    // 문이 있는 뒷벽 (가운데에 문 구멍, 폭 1.0)
    const sideW = RX - 0.5;
    wall(sideW, CH, -(0.5 + sideW / 2), CH / 2, DOOR_Z, Math.PI);
    wall(sideW, CH, 0.5 + sideW / 2, CH / 2, DOOR_Z, Math.PI);
    wall(1.0, CH - 2.15, 0, (CH + 2.15) / 2, DOOR_Z, Math.PI);
    const ceil = new THREE.Mesh(new THREE.PlaneGeometry(RX * 2, depth), wallMat);
    ceil.rotation.x = Math.PI / 2;
    ceil.position.set(0, CH, midZ);
    s.add(ceil);
    // (48차) 문 밖 = 화장실 → 2층 복도 (hall.js, 입장 연출이 끝나면 통째로 없앤다)

    this.door = makeDoor();
    this.door.position.set(0, 0, DOOR_Z);
    this.door.rotation.y = Math.PI;
    s.add(this.door);

    const chair = makeChair();
    chair.position.set(0, 0, SEAT.z + 0.2);
    s.add(chair);

    // ── 소품 (크기·자리는 GIF, 모양은 우리 것) ──
    const dark = (c, o = {}) => new THREE.MeshStandardMaterial(withGrit({ color: c, roughness: 0.8, ...o }));
    const box = (w, h, d, mat, x, y, z, ry = 0) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      m.position.set(x, y, z);
      m.rotation.y = ry;
      m.castShadow = true;
      m.receiveShadow = true;
      s.add(m);
      return m;
    };
    // 왼쪽: 큰 스피커 두 대 + 앰프 (클럽 지하 창고)
    const cone = (parent, r, y, z) => {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(r, r * 0.12, 8, 24), dark(0x2c2a27, { metalness: 0.4 }));
      const mem = new THREE.Mesh(new THREE.CircleGeometry(r * 0.95, 24), dark(0x121110));
      const cap = new THREE.Mesh(new THREE.SphereGeometry(r * 0.25, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), dark(0x1d1c1a));
      cap.rotation.x = Math.PI / 2;
      for (const m of [ring, mem, cap]) {
        m.position.set(0, y, z);
        parent.add(m);
      }
    };
    const spk = (x, z, h, ry) => {
      const cab = box(0.5, h, 0.42, dark(0x1b1917), x, h / 2, z, ry);
      cone(cab, 0.15, -h * 0.17, 0.212);
      cone(cab, 0.08, h * 0.25, 0.212);
      return cab;
    };
    spk(-1.22, -1.05, 0.9, Math.PI / 2 - 0.5);
    spk(-1.25, -0.45, 0.62, Math.PI / 2 - 0.25);
    box(0.5, 0.18, 0.42, dark(0x3a3631, { metalness: 0.5 }), -1.22, 0.99, -1.05, Math.PI / 2 - 0.5); // 앰프
    box(0.08, 0.1, 0.12, dark(0x5c5650, { metalness: 0.6 }), -1.15, 1.13, -1.0, 0.3);
    // 왼쪽 벽 선반 + 쌓인 테이프·서류
    box(0.35, 0.03, 1.0, dark(0x2a2018), -RX + 0.18, 1.35, -0.1);
    for (let i = 0; i < 5; i++) box(0.22, 0.03, 0.14, dark([0x3b3530, 0x2f2a26, 0x4a4038][i % 3]), -RX + 0.2, 1.38 + i * 0.03, -0.35 + (i % 2) * 0.04, i * 0.2);
    // 오른쪽: 낡은 장비 선반(라디오 같은 상자) + 상자들
    box(0.45, 0.8, 0.5, dark(0x231d18), 1.0, 0.4, -1.05);
    const radio = box(0.36, 0.22, 0.28, dark(0x4b453d, { metalness: 0.35 }), 0.95, 0.91, -1.0, -0.5);
    for (let i = 0; i < 4; i++) {
      const knob = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.02, 10), dark(0x111111));
      knob.rotation.x = Math.PI / 2;
      knob.position.set(-0.12 + i * 0.05, -0.05, 0.145);
      radio.add(knob);
    }
    const dial = new THREE.Mesh(new THREE.PlaneGeometry(0.2, 0.06), new THREE.MeshBasicMaterial({ color: 0x6a5a30 }));
    dial.position.set(0, 0.05, 0.141);
    radio.add(dial);
    box(0.45, 0.4, 0.45, dark(0x2b2015), 1.15, 0.2, 0.0, 0.3);
    box(0.35, 0.3, 0.35, dark(0x33261a), 1.1, 0.55, 0.03, 0.1);
    // 천장 들보와 배관
    const pipeMat = new THREE.MeshStandardMaterial(withGrit({ color: 0x3a3632, metalness: 0.7, roughness: 0.5 }));
    const pipe = (len, x, y, z, rx, rz, r = 0.04) => {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 10), pipeMat);
      m.position.set(x, y, z);
      m.rotation.set(rx, 0, rz);
      s.add(m);
    };
    for (const z of [-1.2, -0.3, 0.6, 1.5]) box(RX * 2, 0.12, 0.1, dark(0x1e1a17), 0, CH - 0.06, z);
    pipe(depth, -1.15, CH - 0.15, midZ, Math.PI / 2, 0, 0.05);
    pipe(depth, 1.2, CH - 0.18, midZ, Math.PI / 2, 0, 0.035);
    pipe(CH, -RX + 0.06, CH / 2, 0.9, 0, 0, 0.04);
    // 늘어진 전선
    const cableMat = new THREE.MeshStandardMaterial({ color: 0x0a0a0a, roughness: 0.8 });
    for (const [x1, z1, x2, z2, sag] of [[1.3, -1.0, 1.2, 0.8, 0.3], [-1.3, 0.6, -1.1, -0.9, 0.3]]) {
      const curve = new THREE.CatmullRomCurve3([V(x1, CH - 0.1, z1), V((x1 + x2) / 2, CH - 0.1 - sag, (z1 + z2) / 2), V(x2, CH - 0.1, z2)]);
      s.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 20, 0.01, 5), cableMat));
    }
    // (44차 디테일) 벽에 붙은 바랜 포스터 두 장(글자 대신 도형)과, 오른쪽 벽돌 벽의 희미한 네온 관(빛은 내지 않고 관만 빛난다)
    {
      const poster = (hue, seed) => {
        const cv = document.createElement('canvas');
        cv.width = 128;
        cv.height = 180;
        const c = cv.getContext('2d');
        let sd = seed;
        const rnd = () => (sd = (sd * 16807) % 2147483647) / 2147483647;
        c.fillStyle = `hsl(${hue}, 22%, 30%)`;
        c.fillRect(0, 0, 128, 180);
        c.fillStyle = `hsl(${hue + 30}, 30%, 55%)`;
        c.beginPath();
        c.arc(64, 70, 38, 0, 7);
        c.fill();
        c.fillStyle = '#16120f';
        c.beginPath();
        c.moveTo(40, 96);
        c.lineTo(64, 34);
        c.lineTo(88, 96);
        c.fill();
        for (let i = 0; i < 4; i++) c.fillRect(16, 122 + i * 12, 96 - i * 18, 6);
        for (let i = 0; i < 900; i++) {
          c.fillStyle = rnd() < 0.5 ? 'rgba(0,0,0,0.18)' : 'rgba(210,200,170,0.1)';
          c.fillRect(rnd() * 128, rnd() * 180, 1 + rnd() * 3, 1 + rnd() * 2);
        }
        c.fillStyle = 'rgba(20,14,10,0.55)'; // 찢겨 나간 귀퉁이
        c.beginPath();
        c.moveTo(128, 180);
        c.lineTo(128 - 30 - rnd() * 20, 180);
        c.lineTo(128, 180 - 34 - rnd() * 20);
        c.fill();
        const t = new THREE.CanvasTexture(cv);
        t.colorSpace = THREE.SRGBColorSpace;
        return new THREE.MeshStandardMaterial({ map: t, roughness: 0.95 });
      };
      const p1 = new THREE.Mesh(new THREE.PlaneGeometry(0.36, 0.5), poster(350, 11));
      p1.position.set(-RX + 0.004, 1.72, -0.72);
      p1.rotation.set(0, Math.PI / 2, 0.03);
      s.add(p1);
      const p2 = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.42), poster(200, 29));
      p2.position.set(-RX + 0.005, 1.6, 0.42);
      p2.rotation.set(0, Math.PI / 2, -0.05);
      s.add(p2);
      // 네온 관: 고리 하나 + 아래를 가리키는 화살 (꺼질 듯 어둡게)
      const neon = new THREE.MeshStandardMaterial({ color: 0x2a0a14, emissive: 0xff2e63, emissiveIntensity: 1.25, roughness: 0.4 });
      const sign = new THREE.Group();
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.12, 0.009, 8, 40, Math.PI * 1.7), neon);
      ring.rotation.z = 0.5;
      sign.add(ring);
      const arrow = new THREE.Mesh(
        new THREE.TubeGeometry(new THREE.CatmullRomCurve3([V(0, 0.06, 0), V(0, -0.2, 0), V(-0.06, -0.14, 0), V(0, -0.2, 0), V(0.06, -0.14, 0)], false, 'catmullrom', 0), 30, 0.008, 6),
        neon,
      );
      sign.add(arrow);
      const back = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.5, 0.012), new THREE.MeshStandardMaterial({ color: 0x100e0d, roughness: 0.9 }));
      back.position.set(0, -0.06, -0.016);
      sign.add(back);
      sign.position.set(RX - 0.03, 1.78, -0.72);
      sign.rotation.y = -Math.PI / 2;
      s.add(sign);
      this.neonMat = neon;
    }
    // 고장 나서 깜빡이는 먼 전구
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.03, 8, 6), new THREE.MeshStandardMaterial({ color: 0, emissive: 0xffa040, emissiveIntensity: 2 }));
    bulb.position.set(-1.5, 2.3, -1.7);
    s.add(bulb);
    this.badBulb = { mesh: bulb, light: new THREE.PointLight(0xffa040, 0.5, 2.5, 2) };
    this.badBulb.light.position.copy(bulb.position);
    s.add(this.badBulb.light);

    // 손 앞 조명 (2026-11-13): 테이블 위 조명은 테이블만 비춰서 눈앞에 든 총·아이템이 그늘에 묻혔다 (약실이 안 보임).
    // GIF처럼 머리 위 앞쪽에서 손에 든 물건을 은은하게 비춘다
    const handLight = new THREE.PointLight(0xffd8b0, 1.6, 1.4, 2);
    handLight.position.set(0.12, 1.72, 0.78);
    s.add(handLight);
    // 조명: 내 왼쪽 위, 오른쪽 위(조금 뒤)에서 테이블을 비춘다
    s.add(new THREE.HemisphereLight(0x2a2430, 0x050405, 0.22));
    const spot = (color, x, intensity, shadow) => {
      const l = new THREE.SpotLight(color, intensity, 6, 0.52, 0.65, 1.6);
      l.position.set(x, 2.35, 1.5);
      l.target.position.set(x * 0.1, T, -0.25);
      if (shadow) {
        l.castShadow = true;
        l.shadow.mapSize.set(1024, 1024);
        l.shadow.bias = -0.0005;
      }
      s.add(l, l.target);
      return l;
    };
    this.lights = [spot(0xffe0b0, -0.8, 26, false), spot(0xe6eeff, 0.8, 26, true)];
    // 펠트에서 튕긴 빛이 딜러 얼굴 아래를 비춘다 (48차: 펠트가 잿빛이 되어 빛도 누르스름한 잿빛)
    const bounce = new THREE.PointLight(0xa8a48a, 0.7, 1.6, 2);
    bounce.position.set(0, 0.95, -0.4);
    s.add(bounce);
    // 방 벽·소품이 어둠 속에 희미하게 보이도록 (GIF: 붉고 어두운 지하)
    for (const [x, y, z, c, i] of [[-1.05, 1.9, -0.8, 0xff7a50, 0.5], [1.05, 1.8, -0.8, 0xff6a48, 0.45], [0, 2.2, -1.3, 0xff5030, 0.3]]) {
      const l = new THREE.PointLight(c, i, 2.6, 1.6);
      l.position.set(x, y, z);
      s.add(l);
    }

    // 빛 속을 떠다니는 먼지
    const n = 260;
    const pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      pos[i * 3] = (Math.random() - 0.5) * 2.2;
      pos[i * 3 + 1] = 0.85 + Math.random() * 1.6;
      pos[i * 3 + 2] = -0.8 + Math.random() * 2.2;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    // 먼지 알갱이: 네모가 아니라 둥글고 흐린 점
    const dcv = document.createElement('canvas');
    dcv.width = dcv.height = 32;
    const dc = dcv.getContext('2d');
    const dg = dc.createRadialGradient(16, 16, 0, 16, 16, 16);
    dg.addColorStop(0, 'rgba(255,255,255,1)');
    dg.addColorStop(0.4, 'rgba(255,255,255,0.5)');
    dg.addColorStop(1, 'rgba(255,255,255,0)');
    dc.fillStyle = dg;
    dc.fillRect(0, 0, 32, 32);
    this.dust = new THREE.Points(geo, new THREE.PointsMaterial({ color: 0xcfc8b0, size: 0.005, map: new THREE.CanvasTexture(dcv), transparent: true, opacity: 0.35, depthWrite: false }));
    s.add(this.dust);
    // (78차) 딜러 뒤 어둠 속 희미한 빛줄기·연기
    this.haze = makeHaze();
    s.add(this.haze.group);
  }

  /** 터치하기 쉽도록 보이지 않는 큰 판정 상자 */
  _hitBox(parent, size, offset, pick) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(...size), new THREE.MeshBasicMaterial({ visible: false }));
    m.position.set(...offset);
    m.userData.pick = pick;
    parent.add(m);
    return m;
  }

  /**
   * 화면 색감 (참고 GIF 느낌): 장면을 원래 해상도 그대로 그린 뒤 채도를 조금 낮추고 붉은 갈색 쪽으로만.
   * 2026-11-13 사용자: 픽셀을 굵게 하거나 색 단계를 줄이는 건 "흐려지는 안경" 같아서 없앰 — 질감은 물건 표면(grit.js)으로.
   * stage.retro = false 면 끈다 (테스트 패널 🎨 버튼)
   */
  _initRetro() {
    this.retro = true;
    const rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 });
    const mat = new THREE.ShaderMaterial({
      uniforms: { tDiffuse: { value: rt.texture } },
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: `
        uniform sampler2D tDiffuse; varying vec2 vUv;
        void main() {
          gl_FragColor = vec4(texture2D(tDiffuse, vUv).rgb, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          vec3 c = gl_FragColor.rgb;
          float l = dot(c, vec3(0.299, 0.587, 0.114));
          c = mix(vec3(l), c, 0.78);          // 채도 조금 낮춤
          c *= vec3(1.06, 0.96, 0.9);         // 붉은 갈색 쪽으로
          vec2 q = vUv - 0.5;
          c *= 1.0 - dot(q, q) * 0.55;        // 가장자리 살짝 어둡게
          gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
        }`,
      depthTest: false,
      depthWrite: false,
      toneMapped: true,
    });
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat);
    quad.frustumCulled = false;
    const scene = new THREE.Scene();
    scene.add(quad);
    this.post = { rt, mat, scene, cam: new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1) };
  }
  _sizeRetro() {
    if (!this.post) return;
    const pr = this.renderer.getPixelRatio();
    const w = Math.round((this.viewW ?? window.innerWidth) * pr);
    const h = Math.round((this.viewH ?? window.innerHeight) * pr);
    this.post.rt.setSize(w, h);
  }
  /** 테스트 [🛠 조정]: 물건마다 더한 위치·각도(그릴 때만, 진짜 애니메이션 값은 그대로) */
  _tuneApply() {
    if (!this.tuneOffsets.size) return null;
    const saved = [];
    for (const [obj, o] of this.tuneOffsets) {
      saved.push([obj, obj.position.clone(), obj.quaternion.clone()]);
      obj.position.add(o.p);
      obj.quaternion.multiply(this._tq.setFromEuler(o.r));
    }
    return saved;
  }
  _render() {
    const tuned = this._tuneApply();
    // (76차 최적화) 합친 부품 확인 — 바뀐 부품이 있으면 이번 프레임부터 원래 부품으로 그린다 (조정 값을 더한 뒤에 확인)
    if (this.bakers) {
      bakeFrame();
      for (const b of this.bakers) b.update();
    }
    this._renderNow();
    if (tuned) for (let i = tuned.length - 1; i >= 0; i--) {
      tuned[i][0].position.copy(tuned[i][1]);
      tuned[i][0].quaternion.copy(tuned[i][2]);
    }
    this._renderAfter();
  }
  _renderNow() {
    if (this.retro && this.post) {
      this.renderer.setRenderTarget(this.post.rt);
      this.renderer.render(this.scene, this.camera);
      this.renderer.setRenderTarget(null);
      this.renderer.render(this.post.scene, this.post.cam);
    } else {
      this.renderer.render(this.scene, this.camera);
    }
  }
  _renderAfter() {
    // 총 흔들림은 그리는 동안만 — 애니메이션이 쓰는 진짜 자리는 그대로 둔다
    if (this._swayOn) {
      this.gun.position.copy(this._gunBaseP);
      this.gun.quaternion.copy(this._gunBaseQ);
      this._swayOn = false;
    }
    // 거꾸로 되돌린다 (같은 장갑이 두 번 들어가 있어도 처음 자리로)
    for (let i = this._holdOn.length - 1; i >= 0; i--) {
      const r = this._holdOn[i];
      r.obj.position.copy(r.p);
      r.obj.quaternion.copy(r.q);
    }
    this._holdOn.length = 0;
  }
  /**
   * 손에 든 아이템이 미세하게 살아 움직이게 한다 (2026-11-13 사용자: 실제 사람이 들고 있듯이 조금씩).
   * glove = 그 물건을 쥔 딜러 장갑('r'/'l', 같이 흔들린다). amp = 흔들림 크기(1 = 기본). 다시 부르면 값만 바뀐다
   */
  holdSway(obj, { glove = null, amp = 1 } = {}) {
    const h = this.holdSways.get(obj);
    if (h) {
      h.glove = glove;
      h.amp = amp;
      return;
    }
    this.holdSways.set(obj, { glove, amp, w: 0, ph: Math.random() * 10 });
  }
  /** 흔들림을 서서히 멈춘다 (now = true 면 바로) */
  unholdSway(obj, now = false) {
    const h = this.holdSways.get(obj);
    if (!h) return;
    if (now) this.holdSways.delete(obj);
    else h.amp = 0;
  }
  /**
   * (2026-11-15 사용자) 딜러 장갑 k 가 아이템 mesh 를 쥔다: 그 뒤로는 아이템이 어떻게 움직이든 손이 쥔 모양 그대로 붙어 다닌다.
   * p = 아이템 자기 좌표에서 주먹 속이 오는 곳(아이템 크기 1 기준), q = 아이템 기준 장갑 회전, f = 장갑 기준 주먹 속 자리
   */
  grip(mesh, k, { p, q, f = GRIP_FIST, pose = 'fist' }) {
    for (const [o, g] of this.grips) if (g.k === k && o !== mesh) this.grips.delete(o);
    this.grips.set(mesh, { k, p: p.clone(), q: q.clone(), f: f.clone(), pose });
  }
  release(mesh) {
    this.grips.delete(mesh);
  }
  /** (29차) 딜러 손(k)이 pose 손 모양일 때 엄지·검지 끝 사이 가운데 — 장갑(바깥 그룹) 좌표. 집는 물건을 이 자리에 맞춘다 */
  pinchOf(k, pose = 'pick') {
    const inner = this.dealer.userData.gloves[k].userData.inner;
    const h0 = inner.userData.hand ? { ...inner.userData.hand } : null;
    inner.userData.setHand(pose);
    const v = inner.userData.pinchLocal().multiply(inner.scale);
    if (h0) inner.userData.setHand(h0);
    return v;
  }
  releaseGlove(k) {
    for (const [o, g] of this.grips) if (g.k === k) this.grips.delete(o);
  }
  /** 쥔 관계로 장갑 자리를 아이템에서 계산한다 */
  gloveFromGrip(mesh, g, outP = new THREE.Vector3(), outQ = new THREE.Quaternion()) {
    outQ.copy(mesh.quaternion).multiply(g.q);
    outP.copy(g.p).multiply(mesh.scale).applyQuaternion(mesh.quaternion).add(mesh.position);
    outP.sub(this._gripTmp.copy(g.f).applyQuaternion(outQ));
    return [outP, outQ];
  }
  _applyGrips() {
    if (!this.grips.size) return;
    const gl = this.dealer.userData.gloves;
    for (const [mesh, g] of this.grips) {
      if (!mesh.parent) {
        this.grips.delete(mesh);
        continue;
      }
      this.gloveFromGrip(mesh, g, gl[g.k].position, gl[g.k].quaternion);
    }
  }
  _applyHoldSway(t, dt) {
    const d = this.dealer.userData;
    for (const [obj, h] of this.holdSways) {
      h.w += (h.amp - h.w) * (1 - Math.exp(-dt * 4)); // 켜고 끌 때 툭 튀지 않게 서서히
      if (h.amp === 0 && h.w < 0.01) {
        this.holdSways.delete(obj);
        continue;
      }
      if (!obj.parent) continue;
      const s = (f, p) => Math.sin(t * f + h.ph + p);
      // 느린 숨 + 손의 미세한 떨림 (몇 mm, 1~2도)
      const ox = (s(1.1, 0) * 0.6 + s(2.3, 1.7) * 0.4) * 0.0028 * h.w;
      const oy = (s(1.4, 2.1) * 0.6 + s(2.9, 0.4) * 0.4) * 0.0032 * h.w;
      const oz = s(0.9, 1.2) * 0.002 * h.w;
      this._swE.set(s(1.2, 0.3) * 0.022 * h.w, s(0.8, 2.6) * 0.02 * h.w, s(1.6, 1.1) * 0.026 * h.w);
      this._swQ.setFromEuler(this._swE);
      const targets = [obj];
      if (h.glove) targets.push(d.gloves[h.glove]);
      for (const o of targets) {
        this._holdOn.push({ obj: o, p: o.position.clone(), q: o.quaternion.clone() });
        o.position.x += ox;
        o.position.y += oy;
        o.position.z += oz;
      }
      obj.quaternion.multiply(this._swQ);
    }
  }
  /**
   * 여러 물체를 여러 지점을 "지나치며" 한 번에 매끈하게 옮긴다 (2026-11-13 사용자: 여기서 여기까지 가서 멈추고 다음 좌표로 — 이러면 안 된다).
   * tracks = [{ obj, keys: [{pos?, quat?, rot?, scale?}, ...], w?: [구간 시간 비율], follow?: {obj, off} }]
   *  - 위치는 Catmull-Rom 곡선(지금 자리 → keys), 회전·크기는 같은 구간을 따라 이어서 바뀐다. 중간 지점에서 멈추지 않는다.
   *  - follow: 그 물체(예: 쥔 아이템)를 따라간다. off = 마지막에 그 물체에서 떨어진 자리(세상 기준). 처음 떨어진 만큼에서 off 로 서서히
   */
  flow(tracks, ms, easing = ease.inOut) {
    const fns = tracks.map((tr) => {
      const o = tr.obj;
      if (tr.follow) {
        const off0 = o.position.clone().sub(tr.follow.obj.position);
        const off1 = tr.follow.off ?? off0;
        const q0 = o.quaternion.clone();
        const q1 = tr.quat ?? (tr.rot ? new THREE.Quaternion().setFromEuler(new THREE.Euler(...tr.rot)) : null);
        return (k) => {
          o.position.copy(tr.follow.obj.position).add(off0.clone().lerp(off1, k));
          if (q1) o.quaternion.slerpQuaternions(q0, q1, Math.min(1, k * 1.2));
        };
      }
      const n = tr.keys.length;
      const ws = tr.w ?? Array(n).fill(1);
      const tot = ws.reduce((a, b) => a + b, 0);
      const cum = [0];
      for (const x of ws) cum.push(cum[cum.length - 1] + x / tot);
      const P = [o.position.clone()];
      const Q = [o.quaternion.clone()];
      const S = [o.scale.x];
      for (const kf of tr.keys) {
        P.push(kf.pos ? kf.pos.clone() : P[P.length - 1].clone());
        Q.push(kf.quat ? kf.quat.clone() : kf.rot ? new THREE.Quaternion().setFromEuler(new THREE.Euler(...kf.rot)) : Q[Q.length - 1].clone());
        S.push(kf.scale ?? S[S.length - 1]);
      }
      // 점이 둘뿐이면 직선 대신 살짝 볼록하게 (arc), 여럿이면 곡선이 알아서 휜다
      const curve = n > 1 ? new THREE.CatmullRomCurve3(P, false, 'centripetal') : null;
      const arc = tr.arc ?? (n === 1 && o.userData?.arc ? Math.min(o.userData.arc, P[0].distanceTo(P[1]) * 0.3) : 0);
      const tmpQ = new THREE.Quaternion();
      return (k) => {
        let i = 0;
        while (i < n - 1 && k > cum[i + 1]) i++;
        const u = Math.min(1, Math.max(0, (k - cum[i]) / (cum[i + 1] - cum[i] || 1)));
        if (curve) {
          // 곡선의 매개변수를 구간 시간 비율에 맞춘다 (점 i → i+1 이 그 구간의 시간)
          o.position.copy(curve.getPoint(Math.min(1, (i + u) / n)));
        } else {
          o.position.lerpVectors(P[0], P[1], k);
          if (arc) o.position.y += Math.sin(Math.PI * k) * arc;
        }
        // 회전: 구간마다 이어서 (구간 경계에서 부드럽게 넘어가도록 양 끝을 살짝 완만하게)
        const uq = n > 1 ? u * u * (3 - 2 * u) * 0.5 + u * 0.5 : u;
        o.quaternion.copy(tmpQ.slerpQuaternions(Q[i], Q[i + 1], uq));
        o.scale.setScalar(S[i] + (S[i + 1] - S[i]) * u);
      };
    });
    return animate(ms, (k) => fns.forEach((f) => f(k)), easing);
  }
  /** 손에 든 총의 미세한 흔들림 + 펌프·충격 때의 덜컥임 (2026-11-13 사용자: 사람은 총을 그 좌표에 고정한 듯 가만히 들 수 없다) */
  _applyGunSway(t, dt) {
    const g = this.gun;
    this._nerveNow ??= 0;
    this._joltV += (-this._jolt * 240 - this._joltV * 17) * dt;
    this._jolt += this._joltV * dt;
    const held = g.position.distanceToSquared(GUN_REST.pos) > 0.0009;
    if (!held) {
      this._jolt = this._joltV = 0;
      return;
    }
    const n = (f, ph) => Math.sin(t * f + ph);
    const j = this._jolt;
    this._gunBaseP.copy(g.position);
    this._gunBaseQ.copy(g.quaternion);
    // (24차) 펌프를 당기는 동안 총 전체가 같이 끌려와 기울고(총구가 살짝 들리고 옆으로 구름), 밀면 돌아가며 살짝 지나친다
    if (dt > 0) {
      const dd = Math.min(dt, 0.05);
      this._pumpBodyV += ((this._pumpLookT - this._pumpBody) * 150 - this._pumpBodyV * 15) * dd;
      this._pumpBody += this._pumpBodyV * dd;
    }
    const pb = this._pumpBody;
    const back = this._swP.set(0, 0, 1).applyQuaternion(g.quaternion).multiplyScalar(j + pb * 0.014); // 개머리판 쪽으로 밀린다
    g.position.add(back);
    g.position.y -= pb * 0.008;
    g.position.x += (n(1.3, 0) * 0.6 + n(2.9, 1.1) * 0.4) * 0.002;
    g.position.y += (n(1.7, 2) * 0.6 + n(3.3, 0.3) * 0.4) * 0.0024 - Math.abs(j) * 0.25;
    g.position.z += n(1.1, 1.5) * 0.0016;
    this._swE.set(n(1.5, 0.7) * 0.006 + j * 2.6 - pb * 0.06, n(1.2, 2.2) * 0.007 + j * 0.8 + pb * 0.035, n(0.9, 0.4) * 0.004 + pb * 0.09);
    // 긴장한 손 떨림 (nerve 0~1, 내가 총을 들고 고르거나 딜러를 겨눌 때): 빠르고 잘게 달달
    const nv = (this._nerveNow += ((this.nerve || 0) - this._nerveNow) * Math.min(1, dt * 4));
    if (nv > 0.002) {
      g.position.x += (n(19, 0.3) * 0.6 + n(27, 1.9) * 0.4) * 0.0011 * nv;
      g.position.y += (n(23, 2.4) * 0.6 + n(31, 0.8) * 0.4) * 0.0011 * nv;
      this._swE.x += (n(21, 1.2) * 0.6 + n(29, 2.7) * 0.4) * 0.005 * nv;
      this._swE.y += (n(17, 0.5) * 0.6 + n(33, 1.4) * 0.4) * 0.004 * nv;
    }
    // (2026-11-15 사용자 27차) 사람이 움직이며 든 총: 좌표에 꽂힌 듯 고정되지 않고 느리게 떠돌며 흔들린다 (handDrift 0~1).
    // 내가 딜러를 쏜 뒤 내리고 펌프질하는 동안 켠다. 테이블에 가까워질수록 저절로 줄어 놓을 때 튀지 않는다
    this._driftNow ??= 0;
    const dv = (this._driftNow += ((this.handDrift || 0) - this._driftNow) * Math.min(1, dt * 3));
    if (dv > 0.002) {
      const near = Math.min(1, Math.sqrt(g.position.distanceToSquared(GUN_REST.pos)) / 0.15);
      const a = dv * near;
      g.position.x += (n(0.71, 0.4) * 0.5 + n(1.33, 2.1) * 0.32 + n(2.47, 1.0) * 0.18) * 0.011 * a;
      g.position.y += (n(0.59, 1.3) * 0.5 + n(1.21, 0.2) * 0.32 + n(2.11, 2.6) * 0.18) * 0.012 * a;
      g.position.z += (n(0.83, 2.2) * 0.6 + n(1.67, 0.9) * 0.4) * 0.008 * a;
      this._swE.x += (n(0.67, 0.9) * 0.55 + n(1.43, 2.4) * 0.3 + n(2.6, 0.5) * 0.15) * 0.035 * a;
      this._swE.y += (n(0.53, 1.7) * 0.55 + n(1.27, 0.3) * 0.3 + n(2.3, 1.9) * 0.15) * 0.03 * a;
      this._swE.z += (n(0.77, 2.9) * 0.55 + n(1.51, 1.4) * 0.3 + n(2.9, 0.1) * 0.15) * 0.045 * a;
    }
    g.quaternion.multiply(this._swQ.setFromEuler(this._swE));
    this._swayOn = true;
  }
  /** 총이 덜컥 (펌프를 당기거나 놓을 때). amount = 밀리는 거리(m) 정도 */
  gunJolt(amount = 0.012) {
    this._joltV += amount * 16;
  }
  /** (87차 사용자) 가로 고정: 휴대폰을 세워 들고 있어도(화면이 세로여도) 페이지 전체를 90도 돌려 가로 화면으로 보여 준다 */
  setForceLand(on) {
    this.forceLand = !!on;
    this.resize();
  }
  /** 화면(손가락) 좌표 → 3D 그림 안의 -1~1 좌표. 가로 고정으로 돌려 놓았으면 돌린 만큼 되돌려 계산한다 */
  ndcAt(clientX, clientY) {
    if (this.landRot) {
      // body 가 translateX(W) rotate(90deg) 로 돌아 있음: 화면 (X, Y) = (W - ly, lx)
      const lx = clientY;
      const ly = (this._flW ?? window.innerWidth) - clientX;
      return new THREE.Vector2((lx / this.viewW) * 2 - 1, -(ly / this.viewH) * 2 + 1);
    }
    const rect = this.canvas.getBoundingClientRect();
    return new THREE.Vector2(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
  }
  resize() {
    let iw = window.innerWidth;
    let ih = window.innerHeight;
    const fl = !!this.forceLand && iw < ih;
    // (87차 사용자, 아이폰 홈 화면 앱) 상태 막대 밑까지 그리는데 innerHeight 는 상태 막대만큼 작게 알려 줘서 아래에 검은 띠가 남았다 → 실제 화면 크기로
    const standalone = navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
    if (fl && standalone && screen.width < screen.height) {
      iw = Math.max(iw, screen.width);
      ih = Math.max(ih, screen.height);
    }
    this._flW = iw;
    this.landRot = fl;
    document.documentElement.classList.toggle('force-land', fl);
    const bs = document.body.style;
    bs.width = fl ? ih + 'px' : '';
    bs.height = fl ? iw + 'px' : '';
    bs.setProperty('--fl-x', iw + 'px');
    const w = fl ? ih : iw;
    let h = fl ? iw : ih;
    const fullH = h;
    // (38차 사용자) 세로로 든 화면: 가로 화면과 똑같은 그림(16:9)을 가운데에 작게 그리고 위아래는 검게 둔다
    let top = 0;
    if (w / h < 1) {
      const hh = Math.round((w * 9) / 16);
      top = Math.round((h - hh) / 2);
      h = hh;
    }
    this.viewW = w;
    this.viewH = h;
    this.renderer.domElement.style.marginTop = top + 'px';
    // (81차 사용자) 세로 화면: 자막·말 상자 등이 그림(16:9) 밖 검은 띠가 아니라 그림 안에 들어오게 — CSS 가 이 값으로 위치를 계산한다
    const rs = document.documentElement.style;
    rs.setProperty('--view-top', top + 'px');
    rs.setProperty('--view-h', h + 'px');
    rs.setProperty('--view-bot', fullH - top - h + 'px');
    this.renderer.setSize(w, h);
    this._sizeRetro();
    this.camera.aspect = w / h;
    // (37차 사용자) 세로 화면도 PC·가로 화면과 똑같은 시점으로 해 본다 (세로 전용 시점 끔 — 되돌리려면 w / h < 0.8)
    this.portrait = false;
    this.baseFov = this.portrait ? 85 : 54.6; // 가로: GIF 사진과 같은 시야 (세로 54.6도 ≈ 가로 86도)
    this._applyFov();
    this.camera.updateProjectionMatrix(); // 화면 비율이 바뀌었으니 항상 다시 계산
    // 기본 시선: 테이블을 위에서 내려다본다 (딜러는 화면 밖). 내가 행동할 때 이 시선
    const D = THREE.MathUtils.degToRad;
    const newBase = this.portrait
      ? this._fit(V(0, T, TZ + 0.02), HALF_W + 0.04, HALF_D + 0.04, D(86))
      : { pos: FIXED.base.pos.clone(), look: FIXED.base.look.clone() };
    // 기본 자세로 있는 중이면 바로 반영 (자유 카메라로 저장한 기본 시점이 있으면 그대로 둔다)
    if (!this.viewOverrides.base && this.camPos.distanceTo(this.base.pos) < 0.01) {
      this.camPos.copy(newBase.pos);
      this.camLook.copy(newBase.look);
    }
    this.base = newBase;
  }

  _applyFov() {
    const f = this.freeCam?.active ? 1 : this.zoom;
    const fov = THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(this.baseFov) / 2) / f));
    if (Math.abs(this.camera.fov - fov) > 1e-4) {
      this.camera.fov = fov;
      this.camera.updateProjectionMatrix();
    }
  }
  /** 살짝 당겨 보기 (z=1 이 원래) */
  zoomTo(z, ms = 500) {
    const z0 = this.zoom;
    return animate(ms, (k) => (this.zoom = z0 + (z - z0) * k));
  }
  /** center 를 elev(올려다본 각도, 라디안) 방향에서, 가로 halfW·세로 halfH 가 화면에 꽉 차게 보는 시선 */
  _fit(center, halfW, halfH, elev, azim = 0, margin = 1) {
    const vf = THREE.MathUtils.degToRad(this.baseFov) / 2;
    const hf = Math.atan(Math.tan(vf) * this.camera.aspect);
    const d = Math.max(halfW / Math.tan(hf), halfH / Math.tan(vf)) * margin;
    const dir = V(Math.sin(azim) * Math.cos(elev), Math.sin(elev), Math.cos(azim) * Math.cos(elev));
    return { pos: center.clone().addScaledVector(dir, d), look: center.clone() };
  }

  /**
   * (37차 최적화) 그래픽 품질. mode = 'auto'(기본) | 0 높음 | 1 보통 | 2 낮음.
   * 'auto' 는 높음(터치 화면은 보통)에서 시작해, 프레임이 느리면(_watchFps) 한 단계씩 스스로 낮춘다.
   * 단계가 바꾸는 것: 그리는 해상도(가장 큰 부담)와 그림자 해상도
   */
  setGfx(mode) {
    this.gfxMode = mode;
    this._fps = null;
    this.setQuality(mode === 'auto' ? (this.lowPower ? 1 : 0) : Number(mode));
  }
  setQuality(n) {
    this.quality = n;
    const dpr = window.devicePixelRatio || 1;
    // (57차 사용자) 그래픽을 낮춰도 딜러 얼굴은 또렷하게 — 화면 해상도는 최소 1배(기기 화소 그대로, 휴대폰은 1배 상한)를 지키고,
    // 아끼는 건 해상도 대신 가장자리 다듬기·그림자 크기·작은 조명에서
    const pr = n === 0 ? Math.min(dpr, 2) : n === 1 ? Math.min(dpr, 1.5) : Math.min(dpr, 1);
    this.renderer.setPixelRatio(pr);
    this.renderer.setSize(this.viewW ?? window.innerWidth, this.viewH ?? window.innerHeight);
    // 가장자리 다듬기(계단 현상 줄이기): 높음 4x / 보통 2x / 낮음 끔
    const smp = n === 0 ? 4 : n === 1 ? 2 : 0;
    if (this.post && this.post.rt.samples !== smp) {
      this.post.rt.samples = smp;
      this.post.rt.dispose();
    }
    this._sizeRetro();
    // 낮음: 화면에 거의 영향이 없는 작은 조명 3개(깜빡이는 먼 전구·펠트 반사광·전광판 불빛)를 끈다 (조명 12 → 9개)
    if (!this._minorLights) {
      this._minorLights = [];
      this.scene.traverse((o) => {
        if (o.isPointLight && (o === this.badBulb?.light || o.distance === 0.4 || (o.distance === 1.6 && o.color.getHex() === 0x5fb3a6))) this._minorLights.push(o);
      });
    }
    for (const l of this._minorLights) l.visible = n < 2;
    // (78차) 낮음: 딜러 뒤 빛줄기·연기 끔, 작은 부품은 그림자를 안 드리우고, 표면의 오돌토돌한 요철(bump) 계산도 끔
    if (this.haze) this.haze.group.visible = n < 2;
    this._applyLow(this.scene);
    const sz = n === 2 ? 512 : 1024;
    for (const l of this.lights ?? []) {
      if (!l.castShadow || l.shadow.mapSize.x === sz) continue;
      l.shadow.mapSize.set(sz, sz);
      l.shadow.map?.dispose();
      l.shadow.map = null;
    }
    this.onQuality?.(n);
  }
  /**
   * (78차) 그래픽 '낮음' 일 때 root 아래를 가볍게: 지름 2cm 안 되는 작은 부품은 그림자를 드리우지 않고(그림자 그리기 횟수가 줄어듦),
   * 모든 재질의 요철(bumpMap) 계산을 끈다(휴대폰에서 화소마다 하는 계산이 꽤 큼). 보통·높음으로 돌아오면 원래대로.
   * 칸에 새로 놓이는 아이템도 setSlotItem 에서 부른다.
   */
  _applyLow(root) {
    const low = this.quality === 2;
    const box = this._lowBox ?? (this._lowBox = new THREE.Sphere());
    root.updateMatrixWorld(true);
    root.traverse((o) => {
      if (!o.isMesh || o.userData.noBake === true && o.parent?.name === 'autoBaked') return;
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      for (const m of mats) {
        if (!m) continue;
        if (low && m.bumpMap) {
          m.userData._bump = m.bumpMap;
          m.bumpMap = null;
          m.needsUpdate = true;
        } else if (!low && m.userData._bump) {
          m.bumpMap = m.userData._bump;
          m.userData._bump = null;
          m.needsUpdate = true;
        }
      }
      if (low && o.castShadow) {
        if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere();
        box.copy(o.geometry.boundingSphere).applyMatrix4(o.matrixWorld);
        if (box.radius < 0.01) {
          o.castShadow = false;
          o.userData._lowShadow = true;
        }
      } else if (!low && o.userData._lowShadow) {
        o.castShadow = true;
        o.userData._lowShadow = false;
      }
    });
  }
  /** 자동 품질: 2.5초씩 평균 프레임을 재서 40 아래면 한 단계 낮춘다 (올리지는 않는다 — 오르락내리락 방지) */
  _watchFps(now) {
    if (this.gfxMode !== 'auto' || this.quality >= 1) return; // (80차 사용자) 자동은 높음 → 보통까지만. 낮음은 직접 골라야
    const f = (this._fps ??= { last: now, t: 0, n: 0, skip: 4000 });
    const d = now - f.last;
    f.last = now;
    if (d <= 0 || d > 250) return; // 탭을 바꿨거나 불러오느라 멈춘 프레임은 세지 않는다
    if (f.skip > 0) {
      f.skip -= d; // 시작 직후(불러오는 중)와 단계를 바꾼 직후는 재지 않는다
      return;
    }
    f.t += d;
    f.n++;
    if (f.t < 2500) return;
    const fps = (f.n * 1000) / f.t;
    f.t = 0;
    f.n = 0;
    if (fps < 40) {
      f.skip = 1500;
      this.setQuality(this.quality + 1);
    }
  }

  _frame(now) {
    tick(now);
    this._watchFps(now);
    this.gun?.userData.syncBolt?.();
    const realDt = Math.min(0.05, this.clock.getDelta());
    // (2026-11-14) 테스트 [⏸ 정지] 중에는 흔들림·둥둥·파티클도 모두 멈춘다 (자유 카메라만 움직임)
    const dt = PAUSE.on ? 0 : realDt;
    this._time = (this._time ?? 0) + dt;
    const t = this._time;
    const d = this.dealer.userData;
    if (this._selfLive && this._selfLive !== this._selfKey()) {
      this._selfLive = this._selfKey();
      const sp = this.gunPose('dealerSelf');
      this.gun.position.copy(sp.pos);
      this.gun.quaternion.copy(sp.quat);
    }
    this._applyGunSway(t, dt);

    // 딜러: 둥둥 + 시선
    d.head.position.y = this.headBase.y + Math.sin(t * 1.9) * 0.01 + this.headDrop; // (2026-11-14 사용자) 둥둥 조금 더 빠르게
    for (const k of ['r', 'l']) {
      // 머리와 같은 박자로 (한 몸처럼). 테이블 테두리를 잡고 있는 동안은 둥둥 없이 (테두리를 뚫지 않게)
      d.gloves[k].userData.inner.position.y = (this.handPose[k] === 'relax' || this.handPose[k] === 'edge') ? 0 : Math.sin(t * 1.9 - 0.35 + (k === 'r' ? 0 : 0.25)) * 0.007;
    }
    if (this.gazeOn) {
      this._dummy.position.copy(d.head.position);
      this._dummy.lookAt(this.gazeTarget);
      if (!this._headQ) this._headQ = d.head.quaternion.clone();
      this._headQ.slerp(this._dummy.quaternion, 1 - Math.exp(-dt * 4));
      d.head.quaternion.copy(this._headQ);
      if (this.headTilt) d.head.rotateZ(this.headTilt); // 고개 갸웃 (내 기준 + = 왼쪽 아래)
      if (this.headYaw) d.head.rotateY(this.headYaw); // 고개 좌우 (몸 비틀기, + = 내 기준 오른쪽)
    } else this._headQ = null;
    if (this.gloveFollow) {
      this.gun.updateMatrixWorld();
      // 펌프를 쥔 손은 펌프와 같이 앞뒤로 움직인다 (펌프 자리 근처를 쥔 손)
      const pz = this.gun.userData.pump.position.z + 0.22;
      for (const k of ['r', 'l']) {
        const f = this.gloveFollow[k];
        if (!f) continue;
        // f = 총 기준 위치(Vector3) 또는 { p: 총 기준 위치, q: 총 기준 회전 }
        const p = (f.isVector3 ? f : f.p).clone();
        if (pz > 1e-4 && p.z < -0.1 && p.z > -0.32 && Math.abs(p.y) < 0.06) p.z += pz;
        d.gloves[k].position.copy(this.gun.localToWorld(p));
        d.gloves[k].quaternion.copy(this.gun.quaternion);
        if (f.q) d.gloves[k].quaternion.multiply(f.q);
      }
    }
    // 손 모양(손가락 접힘): 연출이 정한 모양(handPose) > 총을 쥐고 있으면 쥐는 법의 모양 > 평소엔 편 손.
    // (2026-11-14 사용자) 손가락 모양은 부드럽게 바뀔 필요 없이 한 프레임에 샥 바뀌어도 된다 (손 위치·움직임만 부드럽게)
    for (const k of ['r', 'l']) {
      const inner = d.gloves[k].userData.inner?.userData;
      if (!inner?.hand) continue;
      // 평소엔 손바닥이 보이게 벌린 손(idle). 총이나 아이템을 잡으면 주먹 쥐듯 접는다
      const f = this.gloveFollow?.[k];
      let held = false;
      for (const h of this.holdSways.values()) if (h.glove === k && h.amp > 0) held = true;
      let gripPose = null;
      for (const g of this.grips.values()) if (g.k === k) gripPose = g.pose ?? 'fist';
      const name = this.handPose[k] ?? (f ? (f.hand ?? 'grip') : gripPose ?? (held ? 'fist' : this.dealerCuffed ? 'cuffed' : 'idle'));
      const tgt = typeof name === 'string' ? HAND_POSES[name] : name;
      if (tgt) inner.setHand(tgt); // 테스트 [조정]에서 손 모양 값을 바꾸면 바로 보이도록 매 프레임 적용
    }

    // 먼지
    const p = this.dust.geometry.attributes.position;
    for (let i = 0; i < p.count; i++) {
      let y = p.getY(i) + Math.sin(t * 0.3 + i) * 0.0004 - 0.0002;
      if (y < 0.85) y = 2.4;
      p.setY(i, y);
      p.setX(i, p.getX(i) + Math.sin(t * 0.2 + i * 3) * 0.0003);
    }
    p.needsUpdate = true;
    if (this.haze?.group.visible) this.haze.update(t);

    if (this.hall) {
      // 일시정지 중엔 화장실·통로(흡연자·불빛)도 멈춘다
      this._hallT = (this._hallT ?? 0) + (PAUSE.on ? 0 : dt);
      this.hall.update(this._hallT, PAUSE.on ? 0 : dt, this.camera.position);
    }
    // (81차 사용자) 하드모드: 아주 가끔(약 35~90초마다) 게임 방 조명이 잠깐 지직거린다 — 너무 자주 하지 않는다
    if (this.hardFlicker && !this.hall && !PAUSE.on) {
      const F = (this._flk ??= { next: 25 + Math.random() * 30, left: 0, on: false });
      F.next -= dt;
      if (F.left <= 0 && F.next <= 0) {
        F.left = 0.3 + Math.random() * 0.45;
        F.next = 35 + Math.random() * 55;
      }
      let f = 1;
      if (F.left > 0) {
        F.left -= dt;
        f = Math.random() < 0.6 ? 0.08 + Math.random() * 0.3 : 1;
      }
      for (const l of this.lights ?? []) {
        l.userData.i0 ??= l.intensity;
        l.intensity = l.userData.i0 * f;
      }
    }
    if (this.pillDisp) this.pillDisp.userData.spin.rotation.y += (PAUSE.on ? 0 : dt) * 1.15; // (81차) 약병이 한 방향으로 계속 천천히 회전
    // (75차 최적화) 3라운드 잡음 번개: 전광판을 가까이 볼 때만 초당 15번, 멀리서는 초당 5번 다시 그림 (그림을 올리는 비용)
    this.table.led.tick(t, this.camera.position.distanceTo(this.table.screenWorld) < 0.9);
    // 깜빡이는 전구
    const fl = Math.random() < 0.06 ? Math.random() * 0.2 : 0.5;
    this.badBulb.light.intensity = fl;
    this.badBulb.mesh.material.emissiveIntensity = fl * 4;

    // 파티클 / 던져진 물건
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const q = this.particles[i];
      q.life -= dt;
      if (q.update) {
        // 직접 물리를 계산하는 물체 (잘린 총열 등)
        q.update(Math.min(dt, 0.05));
        if (q.life <= 0) {
          this.scene.remove(q.mesh);
          if (q.disposeMat) q.mesh.material.dispose();
          this.particles.splice(i, 1);
        }
        continue;
      }
      q.vel.y -= 9.8 * dt * q.gravity;
      q.mesh.position.addScaledVector(q.vel, dt);
      if (q.helix && !q.bounced) {
        // 나선: 날아가는 길 둘레를 작게 돈다
        const h = q.helix;
        const a0 = h.ph;
        h.ph += h.w * dt;
        q.mesh.position.addScaledVector(h.side, (Math.cos(h.ph) - Math.cos(a0)) * h.r);
        q.mesh.position.y += (Math.sin(h.ph) - Math.sin(a0)) * h.r;
      }
      q.mesh.rotation.x += q.spin * dt;
      q.mesh.rotation.z += q.spin * 0.7 * dt;
      if (q.floorY !== undefined && q.mesh.position.y < q.floorY) {
        q.mesh.position.y = q.floorY;
        if (q.settle && q.bounced) {
          // 탄피: 한 번 통 튀고 테이블에 눕는다 (다음 장전까지 남는다)
          q.mesh.rotation.set(0, Math.random() * Math.PI * 2, Math.PI / 2);
          this.shells.push(q.mesh);
          this.particles.splice(i, 1);
          continue;
        }
        q.bounced = true;
        q.vel.multiplyScalar(0.3);
        q.vel.y = Math.abs(q.vel.y) * 0.3;
        q.spin *= 0.5;
      }
      if (q.life < 0.3) q.mesh.scale.setScalar(Math.max(0.001, q.life / 0.3) * (q.baseScale ?? 1));
      if (q.life <= 0) {
        this.scene.remove(q.mesh);
        this.particles.splice(i, 1);
      }
    }

    this._applyGrips();
    // 손에 든 아이템의 미세한 흔들림 (그리는 동안만)
    this._applyHoldSway(t, dt);

    // 하이라이트 깜빡임
    for (const h of this.highlights) h.material.opacity = 0.55 + Math.sin(t * 6) * 0.35;

    // 카메라
    this.shakeAmt *= Math.pow(0.02, dt);
    this._applyFov();
    if (this.freeCam.active) {
      // 자유 카메라: 게임 연출(흔들림·기울임 포함)과 상관없이 내가 움직이는 대로
      this.freeCam.update(realDt);
      this.freeCam.apply(this.camera);
      this._render();
      return;
    }
    const s = this.shakeAmt;
    // 시선 이동을 아주 짧게 늦게 따라간다 (연달아 움직일 때 뚝 멈췄다 출발하지 않게). 순간 이동(컷)은 바로
    // (50차) 컷 판정: 목표 시선이 "한 프레임에" 크게 바뀌었을 때만 순간 이동. 예전엔 따라가는 거리(0.3/0.45)로 판정해서
    // 빠른 시점 이동(딜러 수갑 확인 등) 도중 거리가 넘을 때마다 툭툭 순간 이동 → 끊김처럼 보였다.
    if (!this._tgtP) {
      this._tgtP = this.camPos.clone();
      this._tgtL = this.camLook.clone();
    }
    const jumpP = this._tgtP.distanceTo(this.camPos);
    const jumpL = this._tgtL.distanceTo(this.camLook);
    this._tgtP.copy(this.camPos);
    this._tgtL.copy(this.camLook);
    if (!this.camDirect && (jumpP > 0.25 || jumpL > 0.5)) this.snapCam();
    const ke = this.camDirect ? 1 : 1 - Math.exp(-dt * 14); // camDirect = 아주 빠른 시점 이동을 늦지 않게 그대로 따라감
    this._eyeP.lerp(this.camPos, ke);
    this._eyeL.lerp(this.camLook, ke);
    // 내가 쥔 물건 쪽으로 시선이 살짝 끌려가고, 물건이 움직이면 몸도 아주 살짝 따라 움직인다
    const [tOff, tBody, tmp] = this._tv;
    tOff.set(0, 0, 0);
    tBody.set(0, 0, 0);
    if (this.followObj && this.followAmt > 0 && dt > 0) {
      const o = this.followObj.getWorldPosition(tmp);
      if (this._followPrev) {
        const vel = o.clone().sub(this._followPrev).divideScalar(dt);
        tBody.copy(vel).multiplyScalar(0.012 * this.followAmt);
        if (tBody.length() > 0.012) tBody.setLength(0.012);
      }
      this._followPrev = (this._followPrev ?? V(0, 0, 0)).copy(o);
      const dist = this._eyeL.distanceTo(this._eyeP);
      tOff.copy(o).sub(this._eyeL).multiplyScalar(0.16 * this.followAmt);
      if (tOff.length() > dist * 0.07) tOff.setLength(dist * 0.07);
    } else this._followPrev = null;
    this._follow.lerp(tOff, 1 - Math.exp(-dt * 3));
    this._followBody.lerp(tBody, 1 - Math.exp(-dt * 5));
    // 반동: 목표(_kickT)가 툭 올라갔다 천천히 줄고, 고개는 그걸 빠르게 따라간다
    this._kickT *= Math.exp(-dt * 6);
    this.kick += (this._kickT - this.kick) * (1 - Math.exp(-dt * 30));
    this.camera.position.set(
      this._eyeP.x + this.bob.x + this._followBody.x + (Math.random() - 0.5) * s,
      this._eyeP.y + this.bob.y + this._followBody.y + (Math.random() - 0.5) * s,
      this._eyeP.z + this.bob.z + this._followBody.z + (Math.random() - 0.5) * s,
    );
    this.camera.lookAt(tmp.copy(this._eyeL).add(this._follow));
    if (this.roll) this.camera.rotateZ(this.roll);
    if (this.kick > 0.0005) this.camera.rotateX(this.kick);
    // 펌프 쪽으로 고개가 살짝 (오른쪽·아래) + 고개 기울임까지 — 펌프보다 조금 늦게, 용수철처럼 이어서 따라가고 돌아올 때 살짝 지나친다
    // (2026-11-14 사용자 24차: 펌프만 움직이고 너무 미세하다 → 시선 이동·회전이 부드럽게 이어지게)
    if (dt > 0) {
      this._pumpLookV += ((this._pumpLookT - this._pumpLook) * 110 - this._pumpLookV * 16) * Math.min(dt, 0.05);
      this._pumpLook += this._pumpLookV * Math.min(dt, 0.05);
    }
    if (Math.abs(this._pumpLook) > 0.002) {
      const pl = this._pumpLook;
      this.camera.rotateY(-0.06 * pl);
      this.camera.rotateX(-0.04 * pl);
      this.camera.rotateZ(-0.035 * pl);
      this.camera.position.y -= 0.006 * pl;
    }
    // 가만히 있어도 사람 눈처럼 아주 미세하게 숨 쉬고 흔들린다 (0.2도 이하)
    if (this.idleSway) {
      const a = this.idleSway;
      this.camera.position.y += Math.sin(t * 1.15) * 0.0022 * a;
      this.camera.rotateY((Math.sin(t * 0.31) * 0.6 + Math.sin(t * 0.73 + 1.3) * 0.4) * 0.0022 * a);
      this.camera.rotateX((Math.sin(t * 0.47 + 0.7) * 0.6 + Math.sin(t * 1.15) * 0.4) * 0.0018 * a);
    }
    this._render();
  }

  /** 카메라를 지금 목표 시선에 바로 맞춘다 (컷) */
  snapCam() {
    this._eyeP.copy(this.camPos);
    this._eyeL.copy(this.camLook);
  }
  /** 내 손에 쥔 물건 쪽으로 시선이 살짝 따라가게 (obj = null 이면 그만) */
  follow(obj, amount = 1) {
    this.followObj = obj;
    this.followAmt = obj ? amount : 0;
    this._followPrev = null;
  }
  /** 총 반동에 고개가 툭 들린다 */
  headKick(amount = 0.05) {
    this._kickT = amount;
  }

  // ───────── 기본 도구 ─────────
  add(obj) {
    this.scene.add(obj);
    this.temps.add(obj);
    return obj;
  }
  remove(obj) {
    this.scene.remove(obj);
    this.temps.delete(obj);
    this.holdSways.delete(obj);
    this.grips.delete(obj);
  }
  /** 화면 흔들림: 사용자 요청(2026-11-12)으로 끔. 부르는 곳은 그대로 두고 아무것도 하지 않는다 */
  shake() {}

  flash(color, ms = 400, strength = 1) {
    const el = this.fx.flash;
    el.style.background = color;
    return animate(ms, (k) => (el.style.opacity = String(strength * (1 - k))), ease.out);
  }
  fade(to, ms = 800) {
    const el = this.fx.fade;
    const from = Number(el.style.opacity || 0);
    return animate(ms, (k) => (el.style.opacity = String(from + (to - from) * k)));
  }
  vignette(mode) {
    this.fx.vignette.className = `fx fx-vignette ${mode ?? ''}`;
  }
  spawnBits(pos, { count = 14, color = 0xbfe8ff, size = 0.01, speed = 1.2, life = 1.4, emissive = false, gravity = 1 } = {}) {
    const mat = emissive
      ? new THREE.MeshBasicMaterial({ color })
      : new THREE.MeshStandardMaterial({ color, transparent: true, opacity: 0.75, roughness: 0.05, metalness: 0.3 });
    for (let i = 0; i < count; i++) {
      const m = new THREE.Mesh(new THREE.TetrahedronGeometry(size * (0.5 + Math.random())), mat);
      m.position.copy(pos);
      this.scene.add(m);
      this.particles.push({
        mesh: m,
        vel: V((Math.random() - 0.5) * speed, Math.random() * speed, (Math.random() - 0.5) * speed),
        spin: (Math.random() - 0.5) * 20,
        gravity,
        life: life * (0.6 + Math.random() * 0.6),
        floorY: T + 0.003,
      });
    }
  }
  sparks(pos, count = 16) {
    this.spawnBits(pos, { count, color: 0xffd060, emissive: true, size: 0.005, speed: 1.4, life: 0.6 });
  }
  /** 물건을 던져 날려 보낸다 (떨어지며 작아져 사라짐) */
  toss(obj, vel, spin = 12, life = 1.6) {
    this.temps.delete(obj);
    this.holdSways.delete(obj);
    this.grips.delete(obj);
    this.particles.push({ mesh: obj, vel, spin, gravity: 1, life, floorY: -10, baseScale: obj.scale.x });
  }

  // ───────── 카메라 (내 시선) ─────────
  fwd() {
    return this.camLook.clone().sub(this.camPos).normalize();
  }
  frame() {
    const fw = this.fwd();
    const right = new THREE.Vector3().crossVectors(fw, UP).normalize();
    const up = new THREE.Vector3().crossVectors(right, fw).normalize();
    return { fw, right, up };
  }
  /** 지금 시선 기준의 한 점: 앞 f, 오른쪽 r, 위 u */
  viewPoint(f, r = 0, u = 0) {
    const { fw, right, up } = this.frame();
    return this.camPos.clone().addScaledVector(fw, f).addScaledVector(right, r).addScaledVector(up, u);
  }
  /** 어떤 시선 view 에서의 한 점 (아직 그 시선으로 움직이기 전에 계산할 때) */
  viewPointOf(view, f, r = 0, u = 0) {
    const fw = view.look.clone().sub(view.pos).normalize();
    const right = new THREE.Vector3().crossVectors(fw, UP).normalize();
    const up = new THREE.Vector3().crossVectors(right, fw).normalize();
    return view.pos.clone().addScaledVector(fw, f).addScaledVector(right, r).addScaledVector(up, u);
  }
  /**
   * 시선 이동 (2026-11-13: 사람 고개처럼).
   * 바라보는 점을 직선으로 옮기지 않고, 좌우(요)·위아래(피치) 각도를 함께 돌린다.
   * 고개(회전)가 먼저 출발하고 몸(눈 위치)은 살짝 늦게 따라오며, 좌우로 크게 돌 땐 고개가 아주 살짝 숙여졌다 올라온다.
   */
  cameraTo(view, ms = 700, easing = ease.inOut) {
    const p0 = this.camPos.clone();
    const p1 = view.pos.clone();
    const d0 = this.camLook.clone().sub(p0);
    const d1 = view.look.clone().sub(p1);
    const L0 = d0.length() || 1;
    const L1 = d1.length() || 1;
    const yp = (d) => [Math.atan2(d.x, -d.z), Math.asin(THREE.MathUtils.clamp(d.y / d.length(), -1, 1))];
    const [y0, q0] = yp(d0);
    let [y1, q1] = yp(d1);
    while (y1 - y0 > Math.PI) y1 -= Math.PI * 2;
    while (y1 - y0 < -Math.PI) y1 += Math.PI * 2;
    const dip = Math.min(0.035, Math.abs(y1 - y0) * 0.06); // 좌우로 돌 때 살짝 숙임
    const lag = ms >= 160 ? 0.08 : 0; // 몸이 따라오는 시간차
    const c = (x) => Math.min(1, Math.max(0, x));
    return animate(
      ms,
      (_, t) => {
        const kr = easing(c(t / (1 - lag * 0.5)));
        const kp = easing(c((t - lag) / (1 - lag)));
        this.camPos.lerpVectors(p0, p1, kp);
        const yaw = y0 + (y1 - y0) * kr;
        const pitch = q0 + (q1 - q0) * kr - dip * Math.sin(Math.PI * kr);
        const L = L0 + (L1 - L0) * kr;
        const dir = V(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch));
        this.camLook.copy(this.camPos).addScaledVector(dir, L);
      },
      ease.linear,
    );
  }
  /** 미리 정한 시선들 */
  view(name) {
    const o = this.viewOverrides[name];
    if (o) return { pos: o.pos.clone(), look: o.look.clone() };
    return this.defaultView(name);
  }
  /** 자유 카메라로 저장한 시점. 게임 카메라가 마침 그 시점에 있으면 바로 옮긴다 */
  setViewOverride(name, view) {
    const old = this.view(name);
    const here = this.camPos.distanceTo(old.pos) < 0.01 && this.camLook.distanceTo(old.look) < 0.01;
    if (view) this.viewOverrides[name] = { pos: view.pos.clone(), look: view.look.clone() };
    else delete this.viewOverrides[name];
    if (here) {
      const v = this.view(name);
      this.camPos.copy(v.pos);
      this.camLook.copy(v.look);
    }
  }
  /** 코드에 정해 둔 원래 시점 */
  defaultView(name) {
    const D = THREE.MathUtils.degToRad;
    // 세로 화면은 폭이 좁아서 비스듬히 보면 멀어진다 → 거의 바로 위에서 내려다본다
    const E = (deg) => D(this.portrait ? Math.max(deg, 86) : deg);
    switch (name) {
      case 'sit': // 의자에 앉아 건너편 딜러를 본다 (딜러 차례, 쏠 때)
        return { pos: FIXED.sit.pos.clone(), look: FIXED.sit.look.clone() };
      case 'gunHeld': // 총을 들고 누구를 쏠지 고를 때
        if (this.portrait) return this._nudge(V(0, 1.0, -0.4), 0.35, V(0, 0.02, 0.07));
        return { pos: FIXED.gunHeld.pos.clone(), look: FIXED.gunHeld.look.clone() };
      case 'aimDealer': // 딜러를 겨눌 때 (사용자 GIF): 고개를 들어 딜러와 테이블이 함께 보이는 시선 (sit 과 같음)
        return { pos: FIXED.sit.pos.clone(), look: FIXED.sit.look.clone() };
      case 'aimSelf': // 나를 겨눌 때: 고개를 들어 딜러를 본다
        if (this.portrait) return { pos: FIXED.sit.pos.clone(), look: FIXED.sit.look.clone() };
        return { pos: FIXED.aimSelf.pos.clone(), look: FIXED.aimSelf.look.clone() };
      case 'board': {
        if (!this.portrait) return rel(BOARD_POS, FIXED.boardRel);
        // 전광판에 얼굴을 바짝 대고 본다
        const sw = this.table.screenWorld;
        const v = this._fit(sw, 0.105, 0.062, 0);
        const d = v.pos.distanceTo(sw);
        return { pos: sw.clone().addScaledVector(this.table.screenNormal, d), look: sw.clone() };
      }
      case 'strip': // 탄 막대를 가까이
        if (!this.portrait) return rel(stripCenter(), FIXED.stripRel);
        return this._fit(this.table.stripCenter.clone(), 0.2, 0.07, E(62));
      // ── 아이템을 쓸 때의 시선: 기본 시선에서 고개만 살짝 돌리거나 숙인다 (크게 움직이지 않는다) ──
      case 'myItems':
        return this._nudge(gridCenter('player'), 0.15);
      case 'dealerItems': // 몸을 조금 앞으로 내밀어 딜러 칸을 본다
        return this._nudge(gridCenter('dealer'), 0.45, V(0, 0.03, -0.1));
      case 'gun':
        return this._nudge(GUN_REST.pos.clone(), 0.3);
      case 'rim': // 내 앞 테이블 테두리 쪽으로 살짝 (돋보기 내려치는 곳)
        return this._nudge(this.rimPoint(), 0.3);
      case 'hold': // 고개를 조금 들어 손 앞을 본다 (총을 들고 들여다보거나 자를 때)
        return this._nudge(SEAT.clone().add(V(0, -0.3, -0.45)), 0.35);
      case 'down': // 고개를 살짝 숙인다
        return this._nudge(SEAT.clone().add(V(0, -0.4, -0.25)), 0.25, V(0, 0.01, -0.02));
      case 'face':
        return { pos: SEAT.clone(), look: this.headPos() };
      default:
        return { pos: this.base.pos.clone(), look: this.base.look.clone() };
    }
  }
  /** 기본 시선에서 target 쪽으로 고개를 amount(0~1) 만큼 돌린 시선. lean = 몸을 살짝 움직임 */
  _nudge(target, amount, lean = null) {
    const b = this.view('base');
    const pos = lean ? b.pos.clone().add(lean) : b.pos.clone();
    const d0 = b.look.clone().sub(b.pos);
    const d1 = target.clone().sub(pos).setLength(d0.length());
    return { pos, look: pos.clone().add(d0.lerp(d1, amount)) };
  }
  /** 딜러가 내 왼손목에 채운 수갑이 놓이는 자리 */
  playerCuffPoint() {
    // (GIF 7) 내 왼손이 놓인 자리: 테이블 내 쪽 왼편 모서리 안쪽. 수갑은 테이블 위에 눕혀 놓인다
    return V(-0.33, T + 0.02, NEAR_Z - 0.02); // 내 왼손목: 테이블 내 쪽 끝 바로 안 (2026-11-13: 조금 더 내 쪽으로)
  }
  /** 수갑이 걸린 내 왼손 쪽을 보는 시선 (사용자 좌표) */
  playerCuffView() {
    return { pos: PLAYER_CUFF_VIEW.pos.clone(), look: PLAYER_CUFF_VIEW.look.clone() };
  }
  /** 돋보기가 꽂히는 내 앞 테두리 위의 점 */
  rimPoint(dealer = false) {
    if (dealer) return V(-0.24, RIM_TOP, FAR_Z - RIM_W / 2); // 딜러 앞 테두리 (내 것의 반대편)
    return V(0.24, RIM_TOP, NEAR_Z + RIM_W / 2);
  }
  rollTo(r, ms = 400) {
    const r0 = this.roll;
    return animate(ms, (k) => (this.roll = r0 + (r - r0) * k));
  }
  look(name, ms = 700, easing) {
    return this.cameraTo(this.view(name), ms, easing);
  }

  // ───────── 터치 판정 ─────────
  pick(clientX, clientY) {
    const ndc = this.ndcAt(clientX, clientY);
    this.raycaster.setFromCamera(ndc, this.camera);
    const objs = [...this.table.pickRects.filter((r) => r.visible)];
    // 총을 든 동안에는 "딜러"/"나" 칸만 누를 수 있다 (든 총이 칸을 가려도 쏠 수 있게)
    if (objs.length) {
      const hits = this.raycaster.intersectObjects(objs, false);
      return hits.length ? hits[0].object.userData.pick : null;
    }
    // (86차 사용자) 고르는 중(노란 네모)이면: 네모 안쪽을 누르면 그 칸 — 앞 칸 아이템이 가려도 네모 기준으로 고른다
    if (this.hlPick) {
      const pt = this.raycaster.ray.intersectPlane(new THREE.Plane(UP, -(T + 0.01)), new THREE.Vector3());
      if (pt) {
        const { side, slots } = this.hlPick;
        for (const slot of slots) {
          const c = slotPos(side, slot);
          if (Math.abs(pt.x - c.x) <= CELL_X / 2 && Math.abs(pt.z - c.z) <= CELL_Z / 2) return { type: 'item', side, slot };
        }
      }
    }
    // 1) 샷건: 보이지 않는 판정 상자 (총보다 두툼해서 누르기 쉽다)
    const gunHits = this.raycaster.intersectObjects([this.gun.userData.hit], false);
    // 2) 아이템: 눈에 보이는 아이템 모양에 광선이 닿으면 그 아이템 (겹쳐 보이는 위쪽 칸 오조작 방지)
    const meshes = [];
    for (const side of ['player', 'dealer']) {
      this.slots[side].forEach((m, slot) => {
        if (!m?.userData.hit) return;
        m.traverse((o) => {
          if (o.isMesh) {
            o.userData._slot = { side, slot };
            meshes.push(o);
          }
        });
      });
    }
    const direct = this.raycaster.intersectObjects(meshes, false);
    // (87차 버그) 총 판정 상자(높이 12cm)가 비스듬한 시선에서는 옆 칸 아이템 위까지 덮어, 보이는 아이템을 눌러도 총이 잡혔다 →
    // 눈에 보이는 아이템을 눌렀고 그 앞에 총 "몸체"가 없으면 아이템이 먼저
    if (gunHits.length) {
      if (!direct.length) return gunHits[0].object.userData.pick;
      const gunMeshes = [];
      this.gun.traverse((o) => o.isMesh && o.visible && o !== this.gun.userData.hit && gunMeshes.push(o));
      const body = this.raycaster.intersectObjects(gunMeshes, false);
      if (body.length && body[0].distance <= direct[0].distance) return gunHits[0].object.userData.pick;
    }
    if (direct.length) {
      const { side, slot } = direct[0].object.userData._slot;
      return { type: 'item', side, slot };
    }
    // 3) 그래도 안 닿으면 테이블 면의 눌린 지점에서 가장 가까운 칸 (칸 사각형 안일 때만)
    const plane = new THREE.Plane(UP, -(T + 0.01));
    const pt = this.raycaster.ray.intersectPlane(plane, new THREE.Vector3());
    if (!pt) return null;
    let best = null;
    let bestD = Infinity;
    for (const side of ['player', 'dealer']) {
      this.slots[side].forEach((m, slot) => {
        if (!m?.userData.hit) return;
        const c = slotPos(side, slot);
        const nx = Math.abs(pt.x - c.x) / (CELL_X / 2);
        const nz = Math.abs(pt.z - c.z) / (CELL_Z / 2);
        if (nx > 1.08 || nz > 1.08) return;
        const d = nx * nx + nz * nz;
        if (d < bestD) {
          bestD = d;
          best = { type: 'item', side, slot };
        }
      });
    }
    return best;
  }

  // ───────── 아이템 칸 ─────────
  _restTransform(m, side, slot) {
    const p = slotPos(side, slot);
    m.rotation.set(...(m.userData.restRot ?? [0, 0, 0]));
    m.scale.setScalar(ITEM_SCALE);
    // 칸보다 길면 칸의 대각선 방향으로 비스듬히 놓고, 그래도 길면 조금 줄인다
    const fit = this._slotFit(m);
    if (fit.yaw) m.rotateOnWorldAxis(UP, fit.yaw);
    if (m.userData.slotYaw) m.rotateOnWorldAxis(UP, m.userData.slotYaw);
    const sc = fit.scale * (m.userData.slotScale ?? 1);
    if (sc !== 1) m.scale.setScalar(ITEM_SCALE * sc);
    if (side === 'dealer') m.rotateOnWorldAxis(UP, Math.PI);
    m.position.set(p.x, p.y + (m.userData.restY ?? 0), p.z);
    // 모델 원점이 한쪽에 치우쳐 있어도(톱의 경첩 등) 눈에 보이는 모양의 가운데가 칸 가운데에 오게
    m.updateMatrixWorld(true);
    const c = new THREE.Box3().setFromObject(m).getCenter(new THREE.Vector3());
    m.position.x += p.x - c.x;
    m.position.z += p.z - c.z;
  }
  _slotFit(m) {
    const id = m.userData.itemId;
    this._fitCache ??= {};
    if (id && this._fitCache[id]) return this._fitCache[id];
    m.position.set(0, 0, 0);
    m.updateMatrixWorld(true);
    const size = new THREE.Box3().setFromObject(m).getSize(new THREE.Vector3());
    const W = CELL_X * 0.88;
    const Dp = CELL_Z * 0.88;
    let fit = { yaw: 0, scale: 1 };
    if (size.x > W || size.z > Dp) {
      const diag = Math.atan2(CELL_Z, CELL_X); // 칸 대각선이 x축과 이루는 각
      const long = Math.max(size.x, size.z);
      const short = Math.min(size.x, size.z);
      // 긴 쪽이 대각선을 따라가게 돌린다
      const yaw = size.x >= size.z ? diag : diag - Math.PI / 2;
      const room = Math.hypot(W, Dp) - short * 0.6;
      fit = { yaw, scale: Math.min(1, room / long) };
    }
    if (id) this._fitCache[id] = fit;
    return fit;
  }
  setSlotItem(side, slot, id) {
    const old = this.slots[side][slot];
    if (old) this.scene.remove(old);
    this.slots[side][slot] = null;
    if (!id) return null;
    const m = makeItem(id);
    this._restTransform(m, side, slot);
    // 판정 상자는 아이템 회전과 상관없이 칸을 덮도록 월드 기준으로 붙인다
    const hit = new THREE.Mesh(new THREE.BoxGeometry(CELL_X * 0.94, 0.1, CELL_Z * 0.94), new THREE.MeshBasicMaterial({ visible: false }));
    hit.position.copy(slotPos(side, slot)).add(V(0, 0.05, 0));
    hit.userData.pick = { type: 'item', side, slot };
    this.scene.add(hit);
    m.userData.hit = hit;
    this.scene.add(m);
    this.slots[side][slot] = m;
    if (this.quality === 2) this._applyLow(m);
    this._bake(m);
    return m;
  }
  /** (75차 최적화) 칸에 놓인 아이템은 부품이 수십 개라(아이템 16개면 700개 넘음) 그리기 횟수가 많았다 →
   *  가만히 놓여 있는 동안에는 같은 재질끼리 하나로 합친 모양으로 그린다(원래 부품은 숨김, 누르기 판정은 그대로).
   *  칸에서 꺼낼 때(takeSlotItem) 원래대로. 합친 모양은 아이템 종류별로 한 번만 만들어 다시 쓴다 */
  _bake(m) {
    const id = m.userData.itemId;
    if (!id || m.userData.baked) return;
    const meshes = [];
    const mats = [];
    const ok = (o) => o.isMesh && !o.isInstancedMesh && !o.isSkinnedMesh && !Array.isArray(o.material) && !o.customDepthMaterial && !o.geometry.morphAttributes?.position;
    let hidden = false;
    m.traverse((o) => {
      if (!o.visible) hidden = true;
      if (o !== m && ok(o) && this._visibleUnder(o, m)) {
        meshes.push(o);
        if (!mats.includes(o.material)) mats.push(o.material);
      }
    });
    if (meshes.length < 4) return;
    this._bakeCache ??= {};
    m.updateMatrixWorld(true);
    let parts = this._bakeCache[id];
    if (!parts || parts.nMats !== mats.length) {
      const inv = m.matrixWorld.clone().invert();
      const groups = new Map();
      for (const o of meshes) {
        let g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
        for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
        if (!g.attributes.normal) g.computeVertexNormals();
        if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
        g.applyMatrix4(inv.clone().multiply(o.matrixWorld));
        const key = `${mats.indexOf(o.material)}|${o.castShadow ? 1 : 0}|${o.receiveShadow ? 1 : 0}`;
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(g);
      }
      parts = [];
      for (const [key, gs] of groups) {
        const geo = gs.length === 1 ? gs[0] : mergeGeometries(gs, false);
        if (!geo) return;
        const [mi, cs, rs] = key.split('|').map(Number);
        parts.push({ geo, mi, cs: !!cs, rs: !!rs });
      }
      parts.nMats = mats.length;
      this._bakeCache[id] = parts;
    }
    const grp = new THREE.Group();
    grp.name = 'baked';
    for (const pt of parts) {
      const bm = new THREE.Mesh(pt.geo, mats[pt.mi]);
      bm.castShadow = pt.cs;
      bm.receiveShadow = pt.rs;
      grp.add(bm);
    }
    for (const o of meshes) o.visible = false;
    m.add(grp);
    m.userData.baked = { grp, meshes };
    void hidden;
  }
  /** (75차 최적화) 총은 부품이 144개 — 움직이지 않는 몸통 부품(총열 뒤쪽·몸통·개머리판 등)만 재질별로 합친다.
   *  펌프·노리쇠 덮개·약실·총구·잘리는 앞 총열(복구 때 잡음 무늬)처럼 움직이거나 바뀌는 부품은 그대로 둔다 */
  _bakeGun() {
    const ud = this.gun.userData;
    const root = ud.inner;
    const dyn = new Set();
    for (const [k, v] of Object.entries(ud)) if (k !== 'inner' && v?.isObject3D) dyn.add(v);
    const isStatic = (o) => {
      for (let p = o; p && p !== root; p = p.parent) if (dyn.has(p) || !p.visible) return false;
      return true;
    };
    const meshes = [];
    root.traverse((o) => {
      if (o.isMesh && !o.isInstancedMesh && !Array.isArray(o.material) && !o.customDepthMaterial && isStatic(o)) meshes.push(o);
    });
    root.updateMatrixWorld(true);
    const inv = root.matrixWorld.clone().invert();
    const groups = new Map();
    for (const o of meshes) {
      const g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
      for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
      if (!g.attributes.normal) g.computeVertexNormals();
      if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
      g.applyMatrix4(inv.clone().multiply(o.matrixWorld));
      const key = o.material;
      if (!groups.has(key)) groups.set(key, { gs: [], cs: false, rs: false });
      const e = groups.get(key);
      e.gs.push(g);
      e.cs ||= o.castShadow;
      e.rs ||= o.receiveShadow;
    }
    const grp = new THREE.Group();
    grp.name = 'gunBaked';
    for (const [mat, e] of groups) {
      const geo = e.gs.length === 1 ? e.gs[0] : mergeGeometries(e.gs, false);
      if (!geo) return;
      const bm = new THREE.Mesh(geo, mat);
      bm.castShadow = e.cs;
      bm.receiveShadow = e.rs;
      grp.add(bm);
    }
    for (const o of meshes) o.visible = false;
    root.add(grp);
  }
  _visibleUnder(o, root) {
    for (let p = o; p && p !== root; p = p.parent) if (!p.visible) return false;
    return true;
  }
  _unbake(m) {
    const b = m?.userData.baked;
    if (!b) return;
    m.remove(b.grp);
    for (const o of b.meshes) o.visible = true;
    m.userData.baked = null;
  }
  /** 보급 상자에서 보여 줄 때의 기울기 (o 는 이미 내 눈을 보고 있음, +z 가 나) */
  _showTilt(o, id) {
    if (id === 'inverter') {
      // (50차 사용자) 인버터는 윗면(스위치·표시등)이 나를 보게 — 앞이 보이게 비스듬히
      o.rotateX(Math.PI / 2);
      o.rotateZ(0.35);
      o.rotateX(-0.25);
    } else if (id === 'pill') {
      // (66차 사용자) 알약 상자: 세로로 세우지 않고 비스듬히 눕혀 위쪽 케이스(인쇄 면)가 보이게
      o.rotateX(PILL_SHOW.x);
      o.rotateY(PILL_SHOW.y);
      o.rotateZ(PILL_SHOW.z);
    } else {
      o.rotateY(-0.6);
      o.rotateZ(0.55);
      o.rotateX(-0.3);
    }
  }
  /** 상자 속 어둠에서 떠오르기. (66차 사용자) 톱은 상자를 뚫지 않게 아주 작게 나와서, 입구를 벗어나면 순식간에 커진다 */
  async _riseFromCrate(m, id, origin, showAt, SS) {
    const tiny = id === 'saw';
    const s0 = tiny ? 0.02 : 0.3;
    m.scale.setScalar(s0);
    await animate(
      300,
      (k) => {
        m.position.lerpVectors(origin, showAt, ease.out(k));
        if (!tiny) m.scale.setScalar(s0 + (SS - s0) * ease.out(k));
        else {
          const g = Math.min(1, Math.max(0, (k - 0.45) / 0.3)); // 입구를 벗어난 뒤 0.09초 만에
          const e = 1 - (1 - g) ** 3;
          m.scale.setScalar(s0 + (SS - s0) * e);
        }
      },
      ease.linear,
    );
    m.position.copy(showAt);
    m.scale.setScalar(SS);
  }
  /** (51차 사용자) 보여 줄 때 큰 아이템이 상자와 겹치지 않게: 그 자세의 아이템 아랫면이 상자 윗면(열린 뚜껑 포함)보다 위에 오도록 올린다 */
  _clearOfCrate(m, show, q, sc, sup, P) {
    const p0 = m.position.clone();
    const q0 = m.quaternion.clone();
    const s0 = m.scale.clone();
    m.position.copy(show);
    m.quaternion.copy(q);
    m.scale.setScalar(sc);
    m.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(m);
    m.position.copy(p0);
    m.quaternion.copy(q0);
    m.scale.copy(s0);
    m.updateMatrixWorld(true);
    const top = P.y + sup.bh + 0.012; // 상자 입구 + 여유
    const out = show.clone();
    if (box.min.y < top) out.y += top - box.min.y;
    // 열린 뚜껑(가운데 쪽으로 젖혀져 세워짐)과도 겹치지 않게: 아이템이 상자 영역에서 뚜껑 쪽으로 넘으면 바깥쪽으로 조금 민다
    return out;
  }
  /** (50차) 점들이 모두 화면 안(가장자리 margin)에 들어오도록, pitch 도 숙여 내려다보는 시점을 계산 (내 자리 쪽에서, 가운데 정렬) */
  _fitView(pts, pitchDeg, margin = 0.9) {
    const box = new THREE.Box3().setFromPoints(pts);
    const C = box.getCenter(new THREE.Vector3());
    const a = THREE.MathUtils.degToRad(pitchDeg);
    const dir = V(0, -Math.sin(a), -Math.cos(a));
    const cam = this.camera.clone();
    const v = new THREE.Vector3();
    let pos = null;
    for (let d = 0.3; d < 3; d += 0.01) {
      cam.position.copy(C).addScaledVector(dir, -d);
      cam.lookAt(C);
      cam.updateMatrixWorld();
      let ok = true;
      let cy = 0;
      for (const p of pts) {
        v.copy(p).project(cam);
        if (Math.abs(v.x) > margin || Math.abs(v.y) > margin) ok = false;
        cy += v.y;
      }
      if (ok) {
        pos = cam.position.clone();
        break;
      }
    }
    pos = pos || C.clone().addScaledVector(dir, -1.2);
    return { pos, look: C.clone() };
  }
  /** 아이템 보급 상자: 검은 쇠판 위에 얹힌 상자 (테이블 밑 보이지 않는 곳에서 나타난다) */
  _makeSupply(side) {
    const p = rectPos(side);
    const dir = side === 'player' ? 1 : -1;
    const g = new THREE.Group(); // 판 + 상자. g.position.y = 판 윗면 높이(테이블 기준)
    // 2026-11-13: 상자 바닥 판도 테이블과 같은 펠트(같은 무늬·색) → 다 올라오면 원래 테이블 위에 상자가 그냥 놓인 것처럼 보인다
    const feltTop = this.table.rects[side].lid.children[0].material;
    const edge = new THREE.MeshStandardMaterial({ color: 0x16231c, roughness: 0.9 });
    const plate = new THREE.Mesh(new THREE.BoxGeometry(RHOLE.hx * 2 - 0.002, 0.006, RHOLE.hz * 2 - 0.002), [edge, edge, feltTop, edge, edge, edge]);
    plate.receiveShadow = true;
    plate.position.y = -0.003;
    g.add(plate);
    // 상자 (어두운 나무 + 쇠 테두리) + 경첩에 달린 뚜껑
    const crate = new THREE.Group();
    const wood = new THREE.MeshStandardMaterial(withGrit({ color: 0x3a2416, roughness: 0.7 }, 'wood')); // (45차) 나뭇결·때
    const iron = new THREE.MeshStandardMaterial(withGrit({ color: 0x2a2a2f, metalness: 0.8, roughness: 0.4 }, 'metal'));
    const bw = RECT.w * 0.74;
    const bd = RECT.d * 0.78;
    const bh = 0.07;
    // (50차 사용자) 상자는 속이 뚫려 있다 — 네 벽만 있고, 안은 딜러 뒤처럼 끝이 안 보이는 완전한 암흑 (아이템은 그 어둠 속에서 떠오른다)
    const base = new THREE.Group();
    const WT = 0.008; // 벽 두께
    for (const [w, d, x, z] of [[bw, WT, 0, bd / 2 - WT / 2], [bw, WT, 0, -bd / 2 + WT / 2], [WT, bd - WT * 2, bw / 2 - WT / 2, 0], [WT, bd - WT * 2, -bw / 2 + WT / 2, 0]]) {
      const wall = new THREE.Mesh(new THREE.BoxGeometry(w, bh, d), wood);
      wall.position.set(x, bh / 2, z);
      base.add(wall);
    }
    const voidBox = new THREE.Mesh(new THREE.BoxGeometry(bw - WT * 2 - 0.0005, bh * 3, bd - WT * 2 - 0.0005), new THREE.MeshBasicMaterial({ color: 0x000000, side: THREE.BackSide }));
    voidBox.position.y = bh - bh * 1.5 - 0.0005; // 윗면은 상자 입구 바로 아래 (뚜껑 쪽 면은 뒷면이라 안 보임)
    voidBox.renderOrder = -1;
    base.add(voidBox);
    // 입구를 덮는 검은 판 (안쪽 깊이가 어디인지 알 수 없게 — 위에서 보면 그냥 시커먼 구멍)
    const mouth = new THREE.Mesh(new THREE.PlaneGeometry(bw - WT * 2, bd - WT * 2), new THREE.MeshBasicMaterial({ color: 0x000000 }));
    mouth.rotation.x = -Math.PI / 2;
    mouth.position.y = bh * 0.55;
    base.add(mouth);
    const band = new THREE.Group(); // 상자를 두른 쇠띠 (네 변만 — 입구를 막지 않게)
    for (const [w, d, x, z] of [[bw + 0.004, 0.003, 0, bd / 2 + 0.0005], [bw + 0.004, 0.003, 0, -bd / 2 - 0.0005], [0.003, bd + 0.004, bw / 2 + 0.0005, 0], [0.003, bd + 0.004, -bw / 2 - 0.0005, 0]]) {
      const b2 = new THREE.Mesh(new THREE.BoxGeometry(w, 0.012, d), iron);
      b2.position.set(x, bh * 0.55, z);
      band.add(b2);
    }
    crate.add(base, band);
    const lidPivot = new THREE.Group();
    lidPivot.position.set(0, bh, -dir * (bd / 2)); // 테이블 가운데 쪽 경첩
    const lid = new THREE.Mesh(new THREE.BoxGeometry(bw, 0.014, bd), wood);
    lid.position.set(0, 0.007, dir * (bd / 2));
    lidPivot.add(lid);
    // (45차 디테일) 널빤지 이음 줄, 네 귀의 쇠 덧대, 뚜껑을 가로지르는 쇠띠 두 줄과 찍힌 표시, 걸쇠, 옆 손잡이 줄
    {
      const gap = new THREE.MeshStandardMaterial({ color: 0x140c07, roughness: 0.9 });
      const rope = new THREE.MeshStandardMaterial({ color: 0x8a7a58, roughness: 0.95 });
      for (const y of [bh * 0.3, bh * 0.82]) {
        for (const sz of [-1, 1]) {
          const ln = new THREE.Mesh(new THREE.BoxGeometry(bw * 0.99, 0.0012, 0.0008), gap);
          ln.position.set(0, y, sz * (bd / 2 + 0.0003));
          crate.add(ln);
        }
        for (const sx of [-1, 1]) {
          const ln = new THREE.Mesh(new THREE.BoxGeometry(0.0008, 0.0012, bd * 0.99), gap);
          ln.position.set(sx * (bw / 2 + 0.0003), y, 0);
          crate.add(ln);
        }
      }
      for (const sx of [-1, 1])
        for (const sz of [-1, 1]) {
          const c1 = new THREE.Mesh(new THREE.BoxGeometry(0.014, bh, 0.0026), iron);
          c1.position.set(sx * (bw / 2 - 0.006), bh / 2, sz * (bd / 2 + 0.0012));
          const c2 = new THREE.Mesh(new THREE.BoxGeometry(0.0026, bh, 0.014), iron);
          c2.position.set(sx * (bw / 2 + 0.0012), bh / 2, sz * (bd / 2 - 0.006));
          crate.add(c1, c2);
          for (const y of [0.012, bh - 0.012]) {
            const rv = new THREE.Mesh(new THREE.SphereGeometry(0.0022, 6, 5), iron);
            rv.position.set(sx * (bw / 2 - 0.006), y, sz * (bd / 2 + 0.0026));
            crate.add(rv);
          }
        }
      for (const sx of [-1, 1]) {
        const strap = new THREE.Mesh(new THREE.BoxGeometry(bw * 0.07, 0.0165, bd + 0.004), iron);
        strap.position.set(sx * bw * 0.3, 0, 0);
        lid.add(strap);
      }
      const stamp = new THREE.MeshStandardMaterial({ color: 0x1a100a, roughness: 0.95 });
      for (const [w, d, x, z] of [[0.05, 0.0024, 0, -0.018], [0.05, 0.0024, 0, 0.018], [0.0024, 0.036, -0.025, 0], [0.0024, 0.036, 0.025, 0], [0.03, 0.0026, 0, 0]]) {
        const sm = new THREE.Mesh(new THREE.BoxGeometry(w, 0.0006, d), stamp);
        sm.position.set(x, 0.0073, z);
        lid.add(sm);
      }
      const hasp = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.022, 0.003), iron);
      hasp.position.set(0, -0.006, dir * (bd / 2 + 0.0018));
      lid.add(hasp);
      const staple = new THREE.Mesh(new THREE.TorusGeometry(0.0045, 0.0013, 6, 12), iron);
      staple.position.set(0, bh * 0.72, dir * (bd / 2 + 0.003));
      staple.rotation.y = Math.PI / 2;
      crate.add(staple);
      for (const sx of [-1, 1]) {
        const h = new THREE.Mesh(new THREE.TorusGeometry(0.016, 0.0028, 6, 14, Math.PI), rope);
        h.position.set(sx * (bw / 2 + 0.002), bh * 0.62, 0);
        h.rotation.set(Math.PI, Math.PI / 2, 0);
        crate.add(h);
      }
    }
    crate.add(lidPivot);
    g.add(crate);
    this.add(g);
    return { g, crate, lidPivot, dir, bh, p };
  }
  /** 보급: 양쪽 "딜러"/"나" 칸에서 동시에
   *  ① 칸의 판이 살짝 가라앉았다가 테이블 가운데 쪽(밑)으로 빠져 숨고 → ② 바깥쪽 밑에서 상자를 얹은 판이 들어와 그대로 올라온다
   *  → ③ 상자가 열리고 아이템이 하나씩 떠올라 나에게 한 번 보여 준 뒤 빈 칸으로 → ④ 상자가 닫히고 나타날 때의 반대로 사라진다
   *  → ⑤ 숨었던 원래 판이 돌아와 올라와서 테이블이 원래대로 */
  async supplyItems(given, onItem, lost = null, onLost = null) {
    const sides = ['player', 'dealer'].filter((s) => given[s]?.length || lost?.[s]?.length);
    const SINK = 0.014; // 판이 가라앉는 깊이
    const LOW = -0.104; // 상자 판이 숨어 있는 높이 (상자 윗면까지 테이블 아래)
    await Promise.all(
      sides.map(async (side) => {
        const { lid, dir, home } = this.table.rects[side];
        const sup = this._makeSupply(side);
        const P = sup.p;
        const away = RHOLE.hz * 2 + 0.02; // 원래 판이 가운데 쪽으로 빠지는 거리
        const IN = 0.085; // 상자 판이 바깥쪽에서 들어오는 거리
        sup.g.position.set(P.x, T + LOW, P.z + dir * IN);
        // ① 원래 판: 살짝 가라앉고 → 가운데 쪽(밑)으로 쓱
        await animate(180, (k) => (lid.position.y = home.y - SINK * k), ease.inOut);
        await animate(380, (k) => (lid.position.z = home.z - dir * away * k), ease.inOut);
        lid.visible = false;
        // ② 바깥쪽 밑에서 상자 판이 들어와 → 그대로 올라온다
        await animate(380, (k) => (sup.g.position.z = P.z + dir * IN * (1 - k)), ease.out);
        await animate(480, (k) => (sup.g.position.y = T + LOW * (1 - k)), ease.out);
        sup.g.position.y = T;
        // (17차 사용자, GIF `아이템이나오는장면`) 내 상자가 열릴 즈음 시점이 더 낮게 내 아이템 칸 쪽으로 — 내 8칸이 거의 화면을 채우고
        // 총은 위쪽 끝에 겨우 걸칠 만큼. 상자가 닫히고 바닥이 내려가면 원래 시점으로 돌아간다
        let back = null;
        if (side === 'player' && !this.portrait) {
          back = { pos: this.camPos.clone(), look: this.camLook.clone() };
          // (50차 사용자) 내 아이템 8칸이 화면 안에 빠짐없이 다 보이게: 8칸의 네 귀를 화면에 맞춰 시점을 계산
          const pts = [];
          for (let i = 0; i < 8; i++) {
            const c = slotPos('player', i);
            for (const sx of [-1, 1]) for (const sz of [-1, 1]) pts.push(V(c.x + sx * CELL_X * 0.5, T, c.z + sz * CELL_Z * 0.5));
          }
          // (51차 사용자 스크린샷) 더 가깝게 — 내 8칸과 "나" 칸이 화면을 꽉 채우고, 딜러 쪽은 안 보여도 된다
          const rp = rectPos('player');
          for (const sx of [-1, 1]) pts.push(V(rp.x + sx * RECT.w * 0.5, T, rp.z + RECT.d * 0.5));
          this.cameraTo(this._fitView(pts, 60, 0.93), 650, ease.inOut);
        }
        // ③ 상자가 열리고, 아이템이 하나씩 떠올라 보여 준 뒤 빈 칸으로
        await animate(300, (k) => (sup.lidPivot.rotation.x = sup.dir * -1.95 * k), ease.out);
        const origin = P.clone().add(V(0, sup.bh * 0.2, 0)); // (50차) 상자 속 어둠(입구 판 아래)에서 떠오른다
        const show = P.clone().add(V(0, 0.15, side === 'player' ? 0.02 : 0));
        for (const { slot, id } of given[side]) {
          onItem?.(side);
          const m = this.setSlotItem(side, slot, id);
          const target = m.position.clone();
          const qSlot = m.quaternion.clone();
          const sSlot = m.scale.x; // (29차 사용자) 칸에 놓일 크기 (톱처럼 칸 크기가 다른 아이템이 마지막에 갑자기 커지지 않게)
          // 보여 줄 때: 내 눈을 향하되 정면 일자가 아니라 대각선으로 기울이고, 오른쪽은 앞으로·왼쪽은 뒤로 틀어 입체감 있게
          const o = new THREE.Object3D();
          o.position.copy(show);
          o.lookAt(this.camPos);
          this._showTilt(o, id);
          const qShow = o.quaternion.clone();
          const SS = ITEM_SCALE * 1.05;
          const showAt = this._clearOfCrate(m, show, qShow, SS, sup, P);
          m.position.copy(origin);
          m.quaternion.copy(qShow);
          await this._riseFromCrate(m, id, origin, showAt, SS);
          // 흔들지 않고 그대로 잠깐 보여 준다
          await wait(450);
          await animate(
            380,
            (k) => {
              m.position.lerpVectors(showAt, target, k);
              m.position.y += Math.sin(k * Math.PI) * 0.05;
              m.quaternion.slerpQuaternions(qShow, qSlot, k);
              m.scale.setScalar(SS + (sSlot - SS) * k);
            },
            ease.inOut,
          );
          m.position.copy(target);
          m.quaternion.copy(qSlot);
          this._restTransform(m, side, slot);
          await wait(80);
        }
        // (51차 사용자) 칸이 꽉 차서 못 받는 아이템: 상자에서 떠올라 보여 주고 → 「아쉽군… 이건 가질 수 없어.」 → 도로 어둠 속으로
        // (52차 사용자) 못 받는 게 여러 개여도 하나만 보여 주고 나머지는 건너뛰며 받기를 끝낸다
        for (const id of (lost?.[side] ?? []).slice(0, 1)) {
          onItem?.(side);
          const m = makeItem(id);
          this.scene.add(m);
          const o = new THREE.Object3D();
          o.position.copy(show);
          o.lookAt(this.camPos);
          this._showTilt(o, id);
          const qShow = o.quaternion.clone();
          const SS = ITEM_SCALE * 1.05;
          const showAt = this._clearOfCrate(m, show, qShow, SS, sup, P);
          m.position.copy(origin);
          m.quaternion.copy(qShow);
          await this._riseFromCrate(m, id, origin, showAt, SS);
          await (onLost?.(side, id) ?? wait(900));
          await animate(360, (k) => {
            m.position.lerpVectors(showAt, origin, k);
            m.scale.setScalar(SS + (0.3 - SS) * k);
          }, ease.in);
          this.scene.remove(m);
          await wait(80);
        }
        // ④ 상자가 닫히고, 올라온 길을 거꾸로 — 내려가서 바깥쪽 밑으로 사라진다
        await animate(260, (k) => (sup.lidPivot.rotation.x = sup.dir * -1.95 * (1 - k)), ease.in);
        await animate(420, (k) => (sup.g.position.y = T + LOW * k), ease.in);
        if (back) this.cameraTo(back, 600, ease.inOut);
        await animate(340, (k) => (sup.g.position.z = P.z + dir * IN * k), ease.in);
        this.remove(sup.g);
        // ⑤ 원래 판이 가운데 쪽 밑에서 돌아와 올라온다
        lid.visible = true;
        await animate(380, (k) => (lid.position.z = home.z - dir * away * (1 - k)), ease.inOut);
        await animate(200, (k) => (lid.position.y = home.y - SINK * (1 - k)), ease.out);
        lid.position.copy(home);
      }),
    );
  }
  async spawnSlotItem(side, slot, id) {
    const m = this.setSlotItem(side, slot, id);
    const target = m.position.clone();
    const sSlot = m.scale.x;
    m.position.y += 0.18;
    m.scale.setScalar(0.01);
    await moveTo(m, { pos: target, scale: sSlot }, 380, ease.out);
  }
  _dropHit(m) {
    if (m?.userData.hit) {
      this.scene.remove(m.userData.hit);
      m.userData.hit = null;
    }
  }
  /** 칸에서 아이템을 꺼낸다 (연출용으로 넘기고 칸은 비운다) */
  takeSlotItem(side, slot, fallbackId) {
    let m = this.slots[side][slot];
    this.slots[side][slot] = null;
    this._unbake(m);
    if (!m) {
      m = makeItem(fallbackId);
      this._restTransform(m, side, slot);
      this.scene.add(m);
    }
    this._dropHit(m);
    this.temps.add(m);
    return m;
  }
  syncSlots(game) {
    for (const side of ['player', 'dealer']) {
      for (let i = 0; i < 8; i++) {
        const id = game.items[side][i] ?? null;
        const cur = this.slots[side][i]?.userData.itemId ?? null;
        if (id !== cur) this.setSlotItem(side, i, id);
      }
    }
  }
  clearSlots() {
    for (const side of ['player', 'dealer']) {
      for (let i = 0; i < 8; i++) {
        const m = this.slots[side][i];
        if (m) {
          this._dropHit(m);
          this.scene.remove(m);
        }
        this.slots[side][i] = null;
      }
    }
  }
  /**
   * (50차 사용자) 라운드가 바뀔 때 지난 아이템을 치우는 방법: 아이템 칸 묶음(2x2) 네 판이 한꺼번에 살짝 가라앉아
   * 테이블 가운데 쪽 밑으로 빠져 사라지고(위에 놓인 아이템도 판과 함께), 바깥쪽 밑에서 새 판이 들어와 올라와 끼워진다.
   */
  async swapGrids() {
    // (51·52차 사용자) 한쪽(내 쪽/딜러 쪽)의 왼쪽·오른쪽 판 두 장끼리만 만난다: 깊게 가라앉고 → 0.3초 → 아이템을 실은 채
    // 서로를 향해 옆으로만 테이블 밑으로 들어가 그쪽 가운데에서 만나 (아이템은 거기서 사라짐) → 0.7초 → 빈 판이 가운데에서 양옆으로 나와 → 올라와 끼워진다.
    // 판은 새로 만들지 않고 같은 판을 다시 쓴다(아이템만 없앰) — 만들고 지우는 것보다 가볍다
    const grids = this.table.grids;
    const SINK = 0.115; // 세워진 맥주 캔도 테이블 밑으로 들어갈 만큼 깊게
    this.sfx?.clack?.();
    const loads = grids.map((gd) => {
      const slots = gd.left ? [0, 1, 2, 3] : [4, 5, 6, 7];
      const items = slots.map((i) => this.slots[gd.side][i]).filter(Boolean);
      for (const m of items) this._dropHit(m);
      const wp = gd.panel.getWorldPosition(new THREE.Vector3());
      return { gd, slots, items, offs: items.map((m) => m.position.clone().sub(wp)) };
    });
    const follow = (L) => {
      const wp = L.gd.panel.getWorldPosition(new THREE.Vector3());
      L.items.forEach((m, j) => m.position.copy(wp).add(L.offs[j]));
    };
    // 오른쪽 판이 조금 더 깊이 — 가운데에서 만날 때 왼쪽 판 밑으로 지나간다 (같은 높이면 면이 겹쳐 깜빡임)
    const depth = (gd) => SINK + (gd.left ? 0 : 0.02);
    // (53차 사용자) 내려갔다 멈추고 옆으로 가지 않는다 — 거의 다 내려갈 즈음 옆으로 출발해 한 곡선(포물선 느낌)으로 이어진다.
    // 아이템도 판에 붙은 채 함께
    const DOWN = 300, SIDE = 520, LAP = 90; // 옆으로는 내려가기가 끝나기 0.09초 전에 출발
    const total = DOWN + SIDE - LAP;
    this.sfx?.drawer?.(0.5);
    await animate(total, (k, raw) => {
      const t = raw * total;
      const ky = ease.in(Math.min(1, t / DOWN));
      const kx = ease.inOut(Math.max(0, Math.min(1, (t - (DOWN - LAP)) / SIDE)));
      for (const L of loads) {
        L.gd.panel.position.y = L.gd.home.y - depth(L.gd) * ky;
        L.gd.panel.position.x = L.gd.home.x * (1 - kx);
        follow(L);
      }
    }, (x) => x);
    for (const L of loads) {
      for (const m of L.items) this.scene.remove(m);
      for (const i of L.slots) if (L.items.includes(this.slots[L.gd.side][i])) this.slots[L.gd.side][i] = null;
      L.gd.panel.visible = false;
    }
    // ④ 0.7초 뒤 빈 새 판이 가운데에서 양옆으로 나온다
    await wait(700);
    for (const L of loads) L.gd.panel.visible = true;
    this.sfx?.drawer?.(0.5, true);
    {
      // 나오면서 거의 다 나왔을 즈음 올라오기 시작 — 한 곡선
      const OUT = 480, UP = 220, LAP2 = 80;
      const tot = OUT + UP - LAP2;
      await animate(tot, (k, raw) => {
        const t = raw * tot;
        const kx = ease.inOut(Math.min(1, t / OUT));
        const ky = ease.out(Math.max(0, Math.min(1, (t - (OUT - LAP2)) / UP)));
        for (const L of loads) {
          L.gd.panel.position.x = L.gd.home.x * kx;
          L.gd.panel.position.y = L.gd.home.y - depth(L.gd) * (1 - ky);
        }
      }, (x) => x);
    }
    for (const L of loads) L.gd.panel.position.copy(L.gd.home);
    this.sfx?.thud?.();
  }
  /** 칸 모두 흔들며 사라지기 (라운드 끝) */
  async vanishSlots() {
    const all = [];
    for (const side of ['player', 'dealer']) for (const m of this.slots[side]) if (m) all.push(m);
    await Promise.all(all.map((m, i) => wait(i * 40).then(() => moveTo(m, { pos: m.position.clone().add(V(0, 0.12, 0)), scale: 0.01 }, 300, ease.in))));
    this.clearSlots();
  }
  highlightSlots(side, slots) {
    this.clearHighlights();
    this.hlPick = { side, slots: [...slots] };
    for (const i of slots) {
      // 칸 모양(세로로 긴 직사각형) 테두리
      const hw = CELL_X / 2 - 0.006;
      const hd = CELL_Z / 2 - 0.006;
      const t = 0.014;
      const V2 = (x, y) => new THREE.Vector2(x, y);
      const shape = new THREE.Shape([V2(-hw, -hd), V2(hw, -hd), V2(hw, hd), V2(-hw, hd)]);
      shape.holes.push(new THREE.Path([V2(-hw + t, -hd + t), V2(-hw + t, hd - t), V2(hw - t, hd - t), V2(hw - t, -hd + t)]));
      const ring = new THREE.Mesh(
        new THREE.ShapeGeometry(shape),
        new THREE.MeshBasicMaterial({ color: 0xffe14d, transparent: true, opacity: 0.9, depthWrite: false, depthTest: false }),
      );
      ring.rotation.set(-Math.PI / 2, 0, 0);
      ring.position.copy(slotPos(side, i)).add(V(0, 0.002, 0));
      this.scene.add(ring);
      this.highlights.push(ring);
    }
  }
  clearHighlights() {
    for (const h of this.highlights) this.scene.remove(h);
    this.highlights = [];
    this.hlPick = null;
  }

  // ───────── 총 ─────────
  gunToRest() {
    this.gun.position.copy(GUN_REST.pos);
    this.gun.quaternion.copy(GUN_REST.quat);
  }
  gunPose(name) {
    const head = this.headPos();
    switch (name) {
      case 'held': {
        // 총을 든 자세 (오른손잡이): 오른손(방아쇠)은 명치 앞, 왼손(펌프)은 왼쪽 어깨 라인.
        // 총열은 왼쪽 앞을 향한다. 몸 기준이라 시선과 상관없이 늘 같은 자리
        // (참고 GIF 2026-11-13) 기본 시선 그대로: 개머리판은 화면 오른쪽 아래 밖(가슴), 총구는 화면 왼쪽 위 — 테이블 먼 왼쪽 위까지 길게
        return this.gunInView('gunHeld', [0.72, -0.3, 0.24], [0.42, -0.6, 0.57], V(0.15, -1, 0.1));
      }
      case 'eject': {
        // 맥주 마신 뒤: 오른손 방아쇠(가슴 오른쪽), 왼손 펌프. 총구는 왼쪽 위, 옆면이 완전히 눕지 않고 살짝 앞을 본다
        const flat = this.fwd().setY(0).normalize();
        const right = new THREE.Vector3().crossVectors(flat, UP);
        const pos = this.camPos.clone().addScaledVector(flat, 0.24).addScaledVector(right, 0.1).add(V(0, -0.23, 0));
        const muzzle = flat.clone().multiplyScalar(0.7).addScaledVector(right, -0.55).addScaledVector(UP, 0.5);
        return { pos, quat: gunBasis(muzzle, UP.clone().negate().addScaledVector(right, 0.15).addScaledVector(flat, 0.45)) };
      }
      case 'aimDealer': {
        // 딜러를 겨눔 (사용자 GIF, 2026-11-13 다시): 개머리판을 오른쪽 어깨에 견착하고 총열은 딜러 머리를 향해 거의 수평 일직선.
        // 화면에서는 오른쪽 아래 모서리에서 가운데로 뻗은 대각선처럼 보이지만 그건 원근 때문이다
        const v = this.view('aimDealer');
        const flat = v.look.clone().sub(v.pos).setY(0).normalize();
        const right = new THREE.Vector3().crossVectors(flat, UP).normalize();
        const shoulder = v.pos.clone().addScaledVector(right, 0.09).add(V(0, -0.14, 0)); // 뺨을 개머리판에 댄다: 총이 오른쪽 눈 바로 아래
        const target = head.clone().add(V(0.02, -0.1, 0)); // 턱 바로 아래
        const dir = target.sub(shoulder).normalize();
        const pos = shoulder.addScaledVector(dir, this.gunBackLen());
        return { pos, quat: gunBasis(dir, V(0, -1, 0).addScaledVector(right, 0.15)) };
      }
      case 'aimSelf': {
        // 나를 겨눔 (사용자 GIF): 딜러를 보는 시선 그대로, 총은 거의 세워 대부분 화면 아래 밖에 있고
        // 총구만 화면 아래 가운데에 걸쳐 보인다. 총구는 아래에서 위로, 살짝 내 쪽으로 기울어 내 턱을 겨눈다 (총구 구멍이 보임)
        return this.gunInView('aimSelf', [0.1, 0.0, -0.031], V(0, 0.9, 0.43), V(0, 0, -1)); // (2026-11-14 사용자 24차) 총구 구멍이 더 크게 — 조금 더 가까이. (GIF 14) 총구가 턱 바로 앞, 화면 아래 가운데를 크게 차지
      }
      case 'selfLow': {
        // 나를 겨누러/겨눔에서 돌아가는 중간: 총이 화면 왼쪽 아래 밖으로 내려가 돌아가는 중
        // 총구는 내 왼쪽 어깨 아래, 총 몸통은 테이블 끝보다 내 쪽에서 아래로 (화면 밖, 테이블을 뚫지 않는다)
        const tipAt = SEAT.clone().add(V(-0.18, -0.3, -0.02));
        const muzzle = V(-0.3, 0.9, -0.3).normalize();
        const pos = tipAt.clone().addScaledVector(muzzle, -GUN_MUZZLE_LEN);
        return { pos, quat: gunBasis(muzzle, V(0.3, 0, -1)) };
      }
      case 'near': {
        // 시야 오른쪽 아래로 가까이 끌어온다
        const { fw, right, up } = this.frame();
        const pos = this.viewPoint(0.38, 0.12, -0.12);
        const dir = fw.clone().addScaledVector(right, -0.4).addScaledVector(up, 0.15);
        return { pos, quat: aimQuat(pos, pos.clone().add(dir)) };
      }
      case 'peek': {
        // 약실 확인 (GIF 13, 2026-11-13 다시): 기본 시선 그대로, 총을 아주 가깝게 비스듬히 든다.
        // 개머리판은 화면 왼쪽 아래 밖, 총열은 화면 오른쪽 위로. 약실 창(총의 +x 면)이 내 눈을 보고, 화면 왼쪽 가운데 아래에 크게 보인다
        const v = this.view('base');
        const fw = v.look.clone().sub(v.pos).normalize();
        const right = new THREE.Vector3().crossVectors(fw, UP).normalize();
        const up = new THREE.Vector3().crossVectors(right, fw).normalize();
        const target = this.viewPointOf(v, 0.2, -0.035, -0.03);
        const barrel = fw.clone().multiplyScalar(0.5).addScaledVector(right, 0.78).addScaledVector(up, 0.38).normalize();
        const z = barrel.clone().negate();
        const toEye = v.pos.clone().sub(target).normalize();
        const x = toEye.addScaledVector(z, -toEye.dot(z)).normalize();
        const y = new THREE.Vector3().crossVectors(z, x).normalize();
        const quat = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
        const pos = target.clone().sub(this.gun.userData.chamberCenter.clone().applyQuaternion(quat));
        return { pos, quat };
      }
      case 'saw': {
        // 톱질: 총을 몸 쪽으로 바짝 당겨 왼손으로 든다. 총구는 오른쪽(조금 앞), 총 위쪽이 하늘을 본다.
        // 잘리는 자리는 테이블 끝 바로 앞(내 쪽) → 잘린 총열은 테이블 위가 아니라 테이블 아래로 떨어진다
        // (2026-11-13 GIF 다시) 총구는 앞(먼 쪽)·살짝 오른쪽 위로, 개머리판은 화면 아래 왼쪽 밖(가슴 아래)으로 비스듬히 세워 든다.
        // 잘리는 자리(펌프 바로 앞)가 화면 가운데 조금 아래에 온다 → 톱은 그 위를 가로질러 썬다
        const bv = this.view('base');
        const flat = bv.look.clone().sub(bv.pos).setY(0).normalize();
        const rgt = new THREE.Vector3().crossVectors(flat, UP).normalize();
        // 화면에서 왼쪽 아래 → 오른쪽 위로 비스듬히 보이게 총구를 오른쪽으로 더 튼다 (거의 수직으로 서 보이면 안 됨)
        const muzzle = flat.clone().addScaledVector(rgt, 0.55).addScaledVector(UP, 0.4).normalize();
        const z = muzzle.clone().negate();
        const y = UP.clone().addScaledVector(z, -UP.dot(z)).normalize();
        const x = new THREE.Vector3().crossVectors(y, z);
        const quat = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
        const cutAt = this.viewPointOf(bv, 0.4, -0.02, -0.07);
        const pos = cutAt.sub(this.gun.userData.cutLocal.clone().applyQuaternion(quat));
        return { pos, quat };
      }
      case 'inspect': {
        // 약실 창이 내 쪽을 보게 옆으로 들고 몰래 들여다본다
        const { fw, right } = this.frame();
        const pos = this.viewPoint(0.4, 0.03, -0.07);
        const x = fw.clone().negate();
        const z = right.clone().negate();
        const y = new THREE.Vector3().crossVectors(z, x).normalize();
        return { pos, quat: new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z)) };
      }
      case 'dealerReady': {
        // 준비 자세 (사용자 초안 그림): 얼굴 바로 아래 가슴 앞에 총을 가로로 든다. 옆면(약실 창 쪽)이 나를 보고,
        // 총구는 내 오른쪽(딜러의 왼쪽) 살짝 아래. 딜러 오른손은 손잡이, 왼손은 펌프
        // 2026-11-12: 총구가 (내 기준) 오른쪽 아래로 조금 더 처지고, 개머리판은 딜러 쪽·총열은 테이블(내) 쪽으로 비스듬히
        // 2026-11-13(2) 사용자: 총열이 조금 더 테이블(내) 쪽으로 나와 있게 (0.35 → 0.55)
        const pos = V(-0.02, 0.955, -0.6);
        return { pos, quat: gunBasis(V(1, -0.13, 0.55), V(0, -1, 0)) };
      }
      case 'dealerTurn': {
        // 준비 자세 → 자기 겨눔 중간: 펌프 쥔 손이 위로 돌아 올라가며(총이 뒤집히기 시작) 총구가 턱 쪽으로, 개머리판은 내 쪽으로 돈다
        const pos = V(0.06, 1.0, -0.45);
        return { pos, quat: gunBasis(V(0.85, 0.25, -0.45), V(0.4, 0, 0.9)) };
      }
      case 'dealerAim': {
        // 오른쪽 어깨(딜러 기준 오른쪽 = 내 왼쪽)에 견착하고 나를 겨눈다
        // (GIF 2) 턱 아래 거의 가운데에서 나를 똑바로 겨눈다 — 총이 총구만 보일 만큼 일직선
        const pos = V(-0.05, 0.965, -0.5);
        return { pos, quat: aimQuat(pos, this.camPos) };
      }
      case 'dealerSelf': {
        // 자기를 겨눔 (사용자 그림): 총구는 턱 바로 밑에서 턱을 향하고, 총은 뒤집혀(펌프가 위) 내 쪽 테이블 위로 길게 눕는다.
        // 두 손은 준비 자세에서 쥔 그대로 — 왼손 펌프(턱 가까이), 오른손 방아쇠(테이블 위 앞쪽)
        // (2026-11-14 사용자 2차) 비스듬하지 않게 나와 일직선, 조금 위로 (높이·앞뒤·세운 각도는 테스트 [🛠 조정] 값)
        const h = this.headBase.clone().add(V(0, SELF_RAISE + TUNE.dSelfUp, TUNE.dSelfFwd));
        const el = THREE.MathUtils.degToRad(TUNE.dSelfTilt);
        const dir = DEALER_SELF_DIR.clone().applyAxisAngle(V(1, 0, 0), el);
        return this.tipPose(h.add(V(0, -0.18, 0.115)), dir, V(0, 1, 0));
      }
      case 'dealerInspect': {
        const pos = V(0.0, 1.07, -0.62);
        const x = V(0, 0, -1);
        const z = V(1, 0, 0);
        const y = new THREE.Vector3().crossVectors(z, x);
        return { pos, quat: new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z)) };
      }
      case 'dealerHold': {
        const pos = V(0.0, 0.93, -0.47);
        return { pos, quat: aimQuat(pos, V(0.4, 0.93, -0.32)) };
      }
      default:
        return GUN_REST;
    }
  }
  // ───────── GIF 따라 하기용: 시선 기준으로 총구 끝 자리와 방향을 정해 총 자세를 만든다 ─────────
  /** 총구 끝(tip, 세상 좌표)·총구 방향·펌프(아랫면) 방향으로 총 자세 */
  /** 총 원점에서 개머리판 끝까지의 길이 (어깨에 견착할 때) */
  gunBackLen() {
    if (this._gunBack == null) {
      const box = new THREE.Box3();
      const inv = this.gun.matrixWorld.clone().invert();
      this.gun.updateMatrixWorld(true);
      inv.copy(this.gun.matrixWorld).invert();
      this.gun.traverse((o) => {
        if (!o.isMesh || !o.visible || o.material?.visible === false || o.userData.pick) return;
        const g = o.geometry;
        if (!g.boundingBox) g.computeBoundingBox();
        box.union(g.boundingBox.clone().applyMatrix4(o.matrixWorld).applyMatrix4(inv));
      });
      this._gunBack = Math.max(0.15, box.max.z * this.gun.scale.z);
    }
    return this._gunBack;
  }
  tipPose(tip, muzzle, pumpDir = V(0, 0, -1)) {
    const m = muzzle.clone().normalize();
    return { pos: tip.clone().addScaledVector(m, -GUN_MUZZLE_LEN), quat: gunBasis(m, pumpDir) };
  }
  /** 시선 viewName 의 한 점 [앞 f, 오른쪽 r, 위 u] 에 총구 끝. dir = 세상 방향(Vector3) 또는 그 시선 기준 [앞, 오른쪽, 위] */
  gunInView(viewName, [f, r, u], dir, pumpDir = V(0, 0, -1)) {
    const v = this.view(viewName);
    const fw = v.look.clone().sub(v.pos).normalize();
    const right = new THREE.Vector3().crossVectors(fw, UP).normalize();
    const up = new THREE.Vector3().crossVectors(right, fw).normalize();
    const tip = this.viewPointOf(v, f, r, u);
    const d = dir.isVector3 ? dir.clone() : fw.multiplyScalar(dir[0]).addScaledVector(right, dir[1]).addScaledVector(up, dir[2]);
    return this.tipPose(tip, d, pumpDir);
  }
  /** 시선 viewName 의 한 점에 총구 끝, 개머리판 쪽은 내 자리(SEAT) 기준 anchor 쪽으로 (총구 방향 = anchor → 총구 끝) */
  gunFromAnchor(viewName, fru, anchor, pumpDir = V(0, -1, 0)) {
    const tip = this.viewPointOf(this.view(viewName), ...fru);
    return this.tipPose(tip, tip.clone().sub(SEAT.clone().add(anchor)), pumpDir);
  }
  /** 총을 자세들을 차례로 지나며 옮긴다: keys = [[pose, ms, easing?], ...] */
  async gunKeys(keys) {
    for (const [p, ms, easing] of keys) await moveTo(this.gun, { pos: p.pos, quat: p.quat }, ms, easing ?? ease.inOut);
  }
  /**
   * 여러 자세를 "지나치는" 매끈한 곡선 (2026-11-13 사용자: 사진 이어 붙이듯 각 잡고 멈추면 안 된다).
   * 위치는 Catmull-Rom 곡선, 방향은 총구·아랫면 방향을 각각 곡선으로 이어 돌린다 → 중간에 멈추거나 꺾이는 곳이 없다.
   * pts = [{pos, quat}...] (첫 번째 = 지금 자세), w = 구간마다 쓰는 시간 비율. 돌려주는 함수: k(0~1) → {pos, quat}
   */
  _poseSpline(pts, w = null) {
    const n = pts.length - 1;
    const ws = w ?? Array(n).fill(1);
    const total = ws.reduce((a, b) => a + b, 0);
    const cum = [0];
    for (const x of ws) cum.push(cum[cum.length - 1] + x / total);
    const P = new THREE.CatmullRomCurve3(pts.map((p) => p.pos.clone()), false, 'catmullrom', 0.5);
    const Mz = new THREE.CatmullRomCurve3(pts.map((p) => V(0, 0, -1).applyQuaternion(p.quat)), false, 'catmullrom', 0.5);
    const Pm = new THREE.CatmullRomCurve3(pts.map((p) => V(0, -1, 0).applyQuaternion(p.quat)), false, 'catmullrom', 0.5);
    return (k) => {
      let i = 0;
      while (i < n - 1 && k > cum[i + 1]) i++;
      const u = Math.min(1, Math.max(0, (k - cum[i]) / (cum[i + 1] - cum[i] || 1)));
      const t = Math.min(1, (i + u) / n);
      const mz = Mz.getPoint(t);
      const pm = Pm.getPoint(t);
      // 두 자세뿐이거나 방향이 거의 반대라 곡선이 0 근처를 지나면 그 구간은 구면 보간
      if (n === 1 || mz.length() < 0.35 || pm.length() < 0.35) {
        return { pos: P.getPoint(t), quat: pts[i].quat.clone().slerp(pts[i + 1].quat, u) };
      }
      return { pos: P.getPoint(t), quat: gunBasis(mz, pm) };
    };
  }
  /** 총을 여러 자세를 지나 한 번에 매끈하게 옮긴다. keys = [pose | [pose, 시간 비율]] */
  gunPath(keys, ms, easing = ease.inOut) {
    const g = this.gun;
    const pts = [{ pos: g.position.clone(), quat: g.quaternion.clone() }];
    const w = [];
    for (const k of keys) {
      const [p, wt] = Array.isArray(k) ? k : [k, 1];
      pts.push(typeof p === 'string' ? this.gunPose(p) : p);
      w.push(wt);
    }
    const f = this._poseSpline(pts, w);
    return animate(ms, (k) => {
      const p = f(k);
      g.position.copy(p.pos);
      g.quaternion.copy(p.quat);
    }, easing);
  }
  /** 테이블의 총을 집어 들 때 첫 순간 (사용자 GIF): 총구 끝은 테이블 위 그 자리에 둔 채, 그 끝을 축으로 개머리판 쪽이 먼저 내 쪽 위로 들린다 */
  async pickTilt(ms = 160) {
    const g = this.gun;
    const dir0 = V(0, 0, -1).applyQuaternion(GUN_REST.quat);
    const pump = V(0, -1, 0).applyQuaternion(GUN_REST.quat);
    const tip0 = GUN_REST.pos.clone().addScaledVector(dir0, GUN_MUZZLE_LEN);
    const stock = GUN_REST.pos.clone().addScaledVector(dir0, -0.29).add(V(0, 0.2, 0.06));
    const tip1 = tip0.clone().add(V(0, 0.02, 0));
    const d1 = tip1.clone().sub(stock).normalize();
    await animate(ms, (k) => {
      const p = this.tipPose(tip0.clone().lerp(tip1, k), dir0.clone().lerp(d1, k).normalize(), pump);
      g.position.copy(p.pos);
      g.quaternion.copy(p.quat);
    }, ease.out);
  }
  /** 총을 쏜 반동: 총구가 위·뒤로 툭 튀었다 돌아온다 */
  async recoil(kick = 0.035, rot = 0.22) {
    const g = this.gun;
    const p0 = g.position.clone();
    const q0 = g.quaternion.clone();
    const back = V(0, 0, 1).applyQuaternion(q0); // 총의 +z = 개머리판 쪽
    const q1 = q0.clone().multiply(new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), rot));
    await animate(70, (k) => {
      g.position.copy(p0).addScaledVector(back, kick * k);
      g.quaternion.slerpQuaternions(q0, q1, k);
    }, ease.out);
    await animate(260, (k) => {
      g.position.copy(p0).addScaledVector(back, kick * (1 - k));
      g.quaternion.slerpQuaternions(q1, q0, k);
    }, ease.inOut);
  }

  /** 총을 옮긴다. 테이블에서 집을 때는 먼저 살짝 들어 올리고, 내려놓을 때는 위에서 살며시 내려놓는다 */
  async moveGun(name, ms = 600, easing) {
    const p = this.gunPose(name);
    const g = this.gun;
    const LIFT = V(0, 0.07, 0);
    const atRest = g.position.distanceTo(GUN_REST.pos) < 0.01;
    if (atRest && name !== 'rest') {
      await moveTo(g, { pos: GUN_REST.pos.clone().add(LIFT) }, ms * 0.35, ease.out);
      await this._arcGun(p, ms * 0.75, easing);
      return;
    }
    if (name === 'rest' && !atRest) {
      // 딜러가 쥐고 있으면: 내려놓는 동안 손도 위에서 덮어 쥔 모양으로 서서히 고쳐 쥔다 (손이 테이블을 뚫지 않게)
      if (this.gloveFollow) this._morphGrip(this.gripRest(), ms * 0.9);
      await this._arcGun({ pos: GUN_REST.pos.clone().add(LIFT), quat: GUN_REST.quat }, ms * 0.75, easing);
      await moveTo(g, { pos: GUN_REST.pos.clone() }, ms * 0.3, ease.inOut);
      return;
    }
    await moveTo(g, { pos: p.pos, quat: p.quat }, ms, easing);
  }
  /** 직선이 아니라 위로 살짝 볼록한 곡선을 그리며 옮긴다 */
  _arcGun(p, ms, easing = ease.inOut) {
    const g = this.gun;
    const p0 = g.position.clone();
    const q0 = g.quaternion.clone();
    const bump = Math.min(0.1, p0.distanceTo(p.pos) * 0.25); // 총이 돌면서 테이블을 스치지 않을 만큼 위로
    return animate(
      ms,
      (k) => {
        g.position.lerpVectors(p0, p.pos, k);
        g.position.y += Math.sin(k * Math.PI) * bump;
        g.quaternion.slerpQuaternions(q0, p.quat, k);
      },
      easing,
    );
  }
  chamberWorld() {
    this.gun.updateMatrixWorld();
    return this.gun.localToWorld(this.gun.userData.chamberCenter.clone());
  }
  muzzleWorld() {
    this.gun.updateMatrixWorld();
    return this.gun.userData.muzzle.getWorldPosition(new THREE.Vector3());
  }
  chamberShow(type) {
    const c = this.gun.userData.chamber;
    // (39차) 약실 속에 탄을 놓는다 — 보이는 건 펌프를 당겨 덮개가 열렸을 때
    if (!type) {
      c.visible = false;
      return;
    }
    c.userData.setType(type);
    c.userData.bodyMat.emissiveIntensity = 0.55;
    c.visible = true;
  }
  /**
   * 펌프를 당긴다. half=true 면 반만 당겨 "철컥" 약실을 연다 (닫는 건 pumpClose).
   * (2026-11-13 사용자) 나든 딜러든: 당겼다가 바로 튕겨 돌아오지 않는다 — 실제 장전처럼 끝까지 쭉 당겨 "철컥" 걸리고,
   * 그 자리에서 0.3초쯤 멈췄다가(그사이 탄이 빠져나감) 앞으로 밀어 "착" 잠근다. hold = 끝에서 멈추는 시간(ms)
   */
  async pump({ eject = null, half = false, by = 'player', hold = 100, sound = true, onMove = null } = {}) { // (36차 사용자) 당긴 뒤 멈춤 0.15 → 0.1초
    const { pump } = this.gun.userData;
    const z0 = -0.22;
    const dist = half ? 0.045 : 0.07;
    // (2026-11-13 사용자) 내가 펌프를 당길 땐 시선이 아주 살짝 오른쪽 아래(펌프 쪽)로 따라갔다가, 밀면 돌아온다
    const glance = by === 'player' && !half && this.followObj === this.gun;
    // onMove(dz): 펌프가 움직인 거리(총 기준) — 따로 움직이는 손이 펌프를 그대로 따라가게
    const set = (z) => {
      pump.position.z = z;
      onMove?.(z - z0);
      if (glance) this._pumpLookT = (z - z0) / dist;
    };
    // 펌프를 당길 땐 총 전체가 뒤로 덜컥, 밀 땐 앞으로 덜컥 (고정된 채 펌프만 움직이지 않는다)
    if (sound) this.sfx?.rackPull();
    this.gunJolt(half ? 0.004 : 0.006);
    // 처음엔 힘을 주며 천천히 → 끝까지 빠르게 쭉 (끝에 턱 걸린다)
    await animate(half ? 150 : 190, (k) => set(z0 + dist * k), (t) => t * t);
    this.gunJolt(half ? 0.006 : 0.012); // 끝에 걸리는 덜컥
    if (eject) this.ejectShell(eject, by);
    if (half) return;
    // 끝까지 당긴 채 잠깐 (손이 거기서 멈춰 있다)
    await wait(hold);
    if (sound) this.sfx?.rackPush();
    await animate(160, (k) => set(z0 + dist * (1 - k)), (t) => t * t);
    this._pumpLookT = 0;
    this.gunJolt(-0.014); // 앞으로 "착" 잠김
  }
  /** 탄피 배출: 포물선을 그리며 테이블에 떨어져, 다음 장전 때까지 그대로 남는다.
   *  나 = 탄 막대 직사각형 왼쪽 언저리, 딜러 = 그 반대편(테이블 가운데를 기준으로 맞은편) */
  ejectShell(type, by = 'player') {
    const sh = makeShell(type);
    const p0 = this.chamberWorld();
    sh.position.copy(p0);
    this.scene.add(sh);
    const j = () => (Math.random() - 0.5) * 0.05;
    // (2026-11-14 사용자 24차) 내가 뺀 탄은 처음 라운드 시작 때 탄 개수를 보여 주는 탄 막대의 왼쪽 살짝 위(딜러 쪽)에 떨어진다.
    // 철컥 하면 배출구에서 위로 튀어 올라 빙글빙글 돌며 잠깐 떠 있다가 중력으로 점점 빨라지며 툭 떨어진다 (진짜 포물선)
    const land =
      by === 'player'
        ? V(STRIP.x - (STRIP.cell * STRIP.n) / 2 - 0.05 + j() * 0.5, T + 0.012, TZ + STRIP.z + 0.06 + j() * 0.4) // (2026-11-15 사용자) 탄 막대 왼쪽 아래(내 쪽)
        : V(-0.13 + j(), T + 0.012, -0.04 + j());
    // (59차 사용자) 바로 전 탄피와는 다른 자리에: 세 자리 중 지난번이 아닌 곳 (+ 약간의 흔들림)
    {
      const spots = by === 'player' ? [[0, 0], [0.055, -0.04], [-0.035, 0.05]] : [[0, 0], [-0.06, 0.045], [0.05, 0.05]];
      this._shellSpot ??= {};
      const last = this._shellSpot[by] ?? -1;
      let i = Math.floor(Math.random() * spots.length);
      if (i === last) i = (i + 1 + Math.floor(Math.random() * (spots.length - 1))) % spots.length;
      this._shellSpot[by] = i;
      land.x += spots[i][0];
      land.z += spots[i][1];
    }
    const g = 9.8;
    const vy0 = by === 'player' ? 1.25 + Math.random() * 0.2 : 1.1 + Math.random() * 0.2; // 위로 튀는 속도 (2026-11-15 사용자: 내 탄피 조금 더 낮게)
    const dy = p0.y - land.y;
    const t = (vy0 + Math.sqrt(vy0 * vy0 + 2 * g * Math.max(0, dy))) / g; // 날아가는 시간
    const vel = land.clone().sub(p0).setY(0).divideScalar(t);
    vel.y = vy0;
    sh.rotation.set(Math.random() * 6, Math.random() * 6, Math.PI / 2);
    // (50차 사용자) 탄피가 쌓여 겹쳐 보이지 않게: 새 탄피가 떨어질 즈음, 같은 쪽에 남아 있던 탄피는 스르륵 사라진다 (한쪽에 하나만)
    // (51차) 내려앉은 탄피는 particles 에서 this.shells 로 옮겨지므로 둘 다 본다 → 쪽마다 1개만 남음
    sh.userData.shellSide = by;
    const oldP = this.particles.filter((q) => q.settle && q.side === by);
    const oldS = this.shells.filter((m) => m.userData.shellSide === by);
    // (52차 사용자) 새 탄피가 튀어나오는 순간, 남아 있던 탄피는 총열 복구의 거꾸로 — 잡음 무늬로 군데군데 동시에 비어 가며 사라진다
    for (const q of oldP) {
      const i = this.particles.indexOf(q);
      if (i >= 0) this.particles.splice(i, 1);
      this._dissolveAway(q.mesh, 650);
    }
    for (const m of oldS) {
      const i = this.shells.indexOf(m);
      if (i >= 0) this.shells.splice(i, 1);
      this._dissolveAway(m, 650);
    }
    this.particles.push({ mesh: sh, vel, spin: 13 + Math.random() * 5, gravity: 1, life: Infinity, floorY: T + 0.012, settle: true, side: by });
  }
  /** (52차) 물체가 잡음 무늬로 군데군데 비어 가며 사라진다 (총열 복구의 거꾸로). 재질은 복제 */
  _dissolveAway(mesh, ms) {
    const u = { value: 1 };
    const mats = [];
    mesh.traverse((o) => {
      if (!o.isMesh) return;
      o.castShadow = false;
      o.material = o.material.clone();
      dissolvable(o.material, u, 7);
      mats.push(o.material);
    });
    return animate(ms, (k) => (u.value = 1 - k), ease.inOut).then(() => {
      this.scene.remove(mesh);
      for (const m of mats) m.dispose();
    });
  }
  /** 물체를 ms 동안 옅게 해서 없앤다 (재질은 복제해서 다른 물체에 영향 없게) */
  _fadeAway(mesh, ms) {
    const mats = [];
    mesh.traverse((o) => {
      if (o.isMesh) {
        o.material = o.material.clone();
        o.material.transparent = true;
        mats.push([o.material, o.material.opacity]);
      }
    });
    return animate(ms, (k) => {
      for (const [m, o0] of mats) m.opacity = o0 * (1 - k);
    }).then(() => {
      this.scene.remove(mesh);
      for (const [m] of mats) m.dispose();
    });
  }
  /** 테이블에 남은 탄피를 치운다. ms > 0 이면 그동안 스르륵 옅어지며 사라진다 */
  clearShells(ms = 0) {
    const meshes = [...this.shells];
    for (let i = this.particles.length - 1; i >= 0; i--) {
      if (this.particles[i].settle) {
        meshes.push(this.particles[i].mesh);
        this.particles.splice(i, 1);
      }
    }
    this.shells = [];
    if (ms <= 0 || !meshes.length) {
      for (const sh of meshes) this.scene.remove(sh);
      return Promise.resolve();
    }
    const mats = [];
    for (const sh of meshes)
      sh.traverse((o) => {
        if (o.isMesh) {
          o.material.transparent = true;
          mats.push(o.material);
        }
      });
    return animate(ms, (k) => mats.forEach((mt) => (mt.opacity = 1 - k))).then(() => meshes.forEach((sh) => this.scene.remove(sh)));
  }
  async pumpClose() {
    const { pump } = this.gun.userData;
    const z1 = pump.position.z;
    this.sfx?.rackPush();
    await animate(150, (k) => (pump.position.z = z1 + (-0.22 - z1) * k), (t) => t * t);
    this.gunJolt(-0.009);
  }
  async fire(live) {
    const { flashMesh, flashLight } = this.gun.userData;
    if (!live) {
      this.shake(0.006);
      return;
    }
    flashMesh.visible = true;
    flashLight.intensity = 60;
    this._muzzleBeam(); // (51차 사용자) 섬광을 앞으로 쏘듯: 총구 앞쪽으로 뻗는 강한 빛줄기 + 앞을 비추는 스포트라이트
    this.shake(0.05);
    if (this.followObj === this.gun) this.headKick(0.07); // 내가 쏘면 반동에 고개가 툭 들린다
    // 반동: 총구가 위·뒤로 툭 튀었다 돌아온다 (사용자 GIF)
    const kick = this.recoil();
    await animate(120, (k) => {
      flashLight.intensity = 60 * (1 - k);
      flashMesh.scale.setScalar(1 + k);
    });
    flashMesh.visible = false;
    flashMesh.scale.setScalar(1);
    this.muzzleSmoke();
    await kick;
  }
  /** (51차) 총구 섬광 장치: 장면에 늘 있고(조명 수가 바뀌면 그림 프로그램을 다시 만들어 끊기므로) 쏠 때만 켠다 */
  _flashRig() {
    if (this._fr) return this._fr;
    const g = new THREE.Group();
    // 앞으로 뻗는 빛기둥: 총구에서 가늘게 시작해 앞으로 넓어지며 옅어짐 (더하기 섞기)
    const LEN = 1.5;
    const geo = new THREE.CylinderGeometry(0.012, 0.32, LEN, 24, 8, true);
    geo.translate(0, -LEN / 2, 0);
    geo.rotateX(Math.PI / 2); // 아래(-y)로 뻗던 기둥이 -z(총구 방향)로 뻗게
    const beamMat = new THREE.ShaderMaterial({
      uniforms: { uA: { value: 0 } },
      vertexShader: 'varying float vD; varying vec3 vN; varying vec3 vV; void main(){ vD = -position.z / ' + LEN.toFixed(2) + '; vec4 mv = modelViewMatrix * vec4(position,1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }',
      fragmentShader: 'uniform float uA; varying float vD; varying vec3 vN; varying vec3 vV; void main(){ float edge = pow(abs(dot(vN, vV)), 1.6); float f = pow(1.0 - vD, 2.2) * edge * uA; gl_FragColor = vec4(vec3(1.0, 0.86, 0.6) * f, 1.0); }',
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const beam = new THREE.Mesh(geo, beamMat);
    beam.frustumCulled = false;
    // 총구의 눈부신 별 모양 섬광
    const cv = document.createElement('canvas');
    cv.width = cv.height = 128;
    const c = cv.getContext('2d');
    const rg = c.createRadialGradient(64, 64, 0, 64, 64, 64);
    rg.addColorStop(0, 'rgba(255,255,240,1)');
    rg.addColorStop(0.18, 'rgba(255,220,150,0.9)');
    rg.addColorStop(1, 'rgba(255,160,60,0)');
    c.fillStyle = rg;
    c.fillRect(0, 0, 128, 128);
    c.globalCompositeOperation = 'lighter';
    c.strokeStyle = 'rgba(255,240,200,0.8)';
    for (let i = 0; i < 6; i++) {
      const a2 = (i / 6) * Math.PI * 2 + 0.3;
      c.lineWidth = 3;
      c.beginPath();
      c.moveTo(64, 64);
      c.lineTo(64 + Math.cos(a2) * 62, 64 + Math.sin(a2) * 62);
      c.stroke();
    }
    const flare = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(cv), blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, opacity: 0 }));
    flare.scale.setScalar(0.001);
    // 앞을 비추는 강한 빛 (평소엔 0)
    const spot = new THREE.SpotLight(0xffd9a0, 0, 7, 0.3, 0.35, 1.4);
    spot.castShadow = false;
    const tgt = new THREE.Object3D();
    tgt.position.set(0, 0, -1);
    g.add(beam, flare, spot, tgt);
    spot.target = tgt;
    g.visible = true;
    beam.visible = false;
    this.scene.add(g);
    this._fr = { g, beam, beamMat, flare, spot };
    return this._fr;
  }
  async _muzzleBeam() {
    const fr = this._flashRig();
    this.gun.updateMatrixWorld(true);
    const m0 = this.muzzleWorld();
    const dir = V(0, 0, -1).applyQuaternion(this.gun.getWorldQuaternion(new THREE.Quaternion())).normalize();
    fr.g.position.copy(m0);
    fr.g.quaternion.setFromUnitVectors(V(0, 0, -1), dir);
    fr.beam.visible = true;
    fr.beam.scale.set(1, 1, 0.4);
    await animate(150, (k) => {
      const out = Math.min(1, k * 4); // 순식간에 앞으로 뻗음
      fr.beam.scale.set(1 + k * 0.4, 1 + k * 0.4, 0.4 + out * 0.8 + k * 0.3);
      fr.beamMat.uniforms.uA.value = 1.8 * (1 - k) * (1 - k);
      fr.flare.material.opacity = 1 - k;
      fr.flare.scale.setScalar(0.32 * (0.6 + k * 0.6));
      fr.spot.intensity = 30 * (1 - k) * (1 - k);
    });
    fr.beam.visible = false;
    fr.flare.material.opacity = 0;
    fr.spot.intensity = 0;
  }
  /** (17차 사용자, GIF 2) 실탄을 쏘면 섬광 뒤 총구에서 회색 연기가 뭉게뭉게 퍼지며 천천히 올라가 사라진다 */
  muzzleSmoke() {
    // (50차 사용자) 동그란 덩어리 → 진짜 연기처럼: 불규칙한 결의 연기 조각들이 처음엔 앞으로 확 퍼졌다가,
    // 곧 느려지며 화면 오른쪽 위로 흐르고(살짝 꼬이며 길게 늘어짐), 총구에서는 가는 연기 줄기가 잠시 더 피어오른다
    if (!this._smokeTexs) {
      this._smokeTexs = [];
      for (let v = 0; v < 3; v++) {
        const c = document.createElement('canvas');
        c.width = c.height = 128;
        const g = c.getContext('2d');
        for (let i = 0; i < 26; i++) {
          const r = 10 + Math.random() * 26;
          const x = 64 + (Math.random() - 0.5) * 70;
          const y = 64 + (Math.random() - 0.5) * 50;
          const grd = g.createRadialGradient(x, y, 0, x, y, r);
          grd.addColorStop(0, `rgba(255,255,255,${0.12 + Math.random() * 0.18})`);
          grd.addColorStop(1, 'rgba(255,255,255,0)');
          g.fillStyle = grd;
          g.fillRect(0, 0, 128, 128);
        }
        // 가장자리가 둥근 원이 아니게: 바깥으로 갈수록 지운다
        g.globalCompositeOperation = 'destination-in';
        const m = g.createRadialGradient(64, 64, 20, 64, 64, 64);
        m.addColorStop(0, 'rgba(0,0,0,1)');
        m.addColorStop(1, 'rgba(0,0,0,0)');
        g.fillStyle = m;
        g.fillRect(0, 0, 128, 128);
        this._smokeTexs.push(new THREE.CanvasTexture(c));
      }
    }
    const camR = V(1, 0, 0).applyQuaternion(this.camera.quaternion);
    const camU = V(0, 1, 0).applyQuaternion(this.camera.quaternion);
    const drift = camR.clone().multiplyScalar(0.2).addScaledVector(camU, 0.15).add(V(0, 0.06, 0)); // (51차) 더 오른쪽 위로 흘러 사라짐
    const puff = (pos, vel, { delay = 0, life = 2.2, s0 = 0.03, s1 = 0.3, op = 0.3 } = {}) => {
      const mat = new THREE.SpriteMaterial({ map: this._smokeTexs[(Math.random() * 3) | 0], color: 0xb3ada4, transparent: true, opacity: 0, depthWrite: false });
      mat.rotation = Math.random() * 6.28;
      const sp = new THREE.Sprite(mat);
      sp.position.copy(pos);
      sp.scale.setScalar(0.001);
      this.scene.add(sp);
      let age = -delay;
      const ph = Math.random() * 6.28;
      const stretch = 1.2 + Math.random() * 0.6;
      const spin = (Math.random() - 0.5) * 0.6;
      this.particles.push({
        mesh: sp,
        disposeMat: true,
        life: life + delay,
        update: (dt) => {
          age += dt;
          if (age < 0) return;
          const k = Math.min(1, age / life);
          vel.multiplyScalar(Math.exp(-dt * 3.0)); // 처음 힘은 금방 빠지고
          vel.addScaledVector(drift, dt * 1.6); // 오른쪽 위로 흘러간다
          sp.position.addScaledVector(vel, dt);
          sp.position.addScaledVector(camR, Math.sin(age * 2.3 + ph) * 0.012 * dt); // 꼬이며
          const sc = s0 + (s1 - s0) * (1 - Math.pow(1 - k, 2.2));
          sp.scale.set(sc * stretch, sc, 1); // 옆으로 길게 늘어진 연기 결
          mat.opacity = op * Math.min(1, k * 10) * Math.pow(1 - k, 1.4);
          mat.rotation += dt * spin;
        },
      });
    };
    const m0 = this.muzzleWorld();
    const dir = V(0, 0, -1).applyQuaternion(this.gun.quaternion).normalize();
    // 1) 쏘는 순간 앞으로 터지는 연기
    for (let i = 0; i < 10; i++) {
      const p = m0.clone().addScaledVector(dir, 0.02 + Math.random() * 0.06);
      const v = dir.clone().multiplyScalar(0.35 + Math.random() * 0.5).add(V((Math.random() - 0.5) * 0.12, (Math.random() - 0.3) * 0.1, (Math.random() - 0.5) * 0.12));
      puff(p, v, { delay: i * 0.02, life: 1.8 + Math.random() * 1.2, s0: 0.04, s1: 0.22 + Math.random() * 0.2, op: 0.26 });
    }
    // 2) 총구에서 가는 연기 줄기가 1.3초쯤 더 피어오른다 (총이 움직이면 총구를 따라감)
    (async () => {
      await wait(120);
      for (let i = 0; i < 16; i++) {
        const p = this.muzzleWorld();
        const v = V(0, 0.03, 0).addScaledVector(drift, 0.4);
        puff(p, v, { life: 1.6 + Math.random() * 0.8, s0: 0.012, s1: 0.07 + Math.random() * 0.05, op: 0.22 * (1 - i / 18) });
        await wait(80);
      }
    })();
  }
  setCut(cut) {
    this.gun.userData.setCut(cut);
  }
  /** 잘려 나간 총열 끝 조각을 총의 그 자리에 만든다 (총에서는 앞 조각이 사라진다) */
  _spawnCutPiece() {
    this.gun.updateMatrixWorld();
    const ud = this.gun.userData;
    const metal = ud.barrelMat;
    const cp = ud.cutPiece;
    const piece = new THREE.Group();
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.015 * 0.75, 0.015 * 0.75, cp.barrelLen, 14), metal);
    bar.rotation.x = Math.PI / 2;
    bar.position.set(0, 0.02 * 0.75, -cp.barrelLen / 2);
    const tub = new THREE.Mesh(new THREE.CylinderGeometry(0.012 * 0.75, 0.012 * 0.75, cp.tubeLen, 10), metal);
    tub.rotation.x = Math.PI / 2;
    tub.position.set(0, -0.014 * 0.75, -cp.tubeLen / 2);
    piece.add(bar, tub);
    // 조각의 원점 = 잘린 자리 (총 기준 z = cp.z0)
    piece.position.copy(this.gun.localToWorld(V(0, 0, cp.z0)));
    piece.quaternion.copy(this.gun.quaternion);
    piece.scale.set(GUN_SX, GUN_SY, 1); // 얇게 줄인 총과 같은 굵기
    this.add(piece);
    this.cutPiece = piece;
    this.setCut(true);
    return piece;
  }
  /** (내가 자를 때) 몸 쪽에서 잘린 총열이 중력으로 테이블 아래 어둠 속으로 떨어진다 */
  fallBarrelTip(onHit) {
    const piece = this._spawnCutPiece();
    this.cutPiece = null;
    // (2026-11-14 사용자 2차) 물리 엔진처럼 계산하지 않는다 (테이블에 걸려 버그처럼 보였다) —
    // 잘린 그대로 뚝 떨어지지 않게, 총구 쪽이 처지며 살짝 돌면서 내 쪽 아래 어둠으로 떨어질 뿐. 바닥에 닿을 때 소리
    const cp = this.gun.userData.cutPiece;
    piece.updateMatrixWorld();
    const cut = piece.position.clone();
    const com = piece.localToWorld(V(0, 0, -cp.barrelLen / 2));
    const off = cut.clone().sub(com); // 무게중심 → 잘린 자리 (조각 원점)
    const dir = com.clone().sub(cut).normalize(); // 잘린 자리 → 총구
    const side = new THREE.Vector3().crossVectors(dir, UP);
    if (side.lengthSq() < 1e-4) side.set(1, 0, 0);
    side.normalize();
    const spin = TUNE.tipSpin;
    // 총구 쪽이 아래로 처지는 회전 + 총열 축으로 아주 살짝 구름
    const w = side.clone().multiplyScalar(-2.2 * spin).addScaledVector(dir, 0.8 * spin * (Math.random() < 0.5 ? -1 : 1));
    const vel = V(0.02, -0.15, 0.5); // 내 쪽(테이블 밖)으로 툭
    const q = piece.quaternion.clone();
    const dq = new THREE.Quaternion();
    const ax = new THREE.Vector3();
    const floorY = 0.05;
    let landed = false;
    this.particles.push({
      mesh: piece,
      life: 1.6,
      update: (dt) => {
        if (landed) return;
        vel.y -= 9.8 * dt;
        com.addScaledVector(vel, dt);
        const a = w.length() * dt;
        if (a > 1e-6) {
          dq.setFromAxisAngle(ax.copy(w).normalize(), a);
          q.premultiply(dq);
          off.applyQuaternion(dq);
        }
        if (com.y < floorY) {
          com.y = floorY;
          landed = true; // 바닥(어둠 속)에 닿으면 그대로 — 보이지 않는 곳이라 튀기지 않는다
          onHit?.(true);
        }
        piece.quaternion.copy(q);
        piece.position.copy(com).add(off);
      },
    });
  }
  /** (딜러가 테이블 위 총을 벨 때) 잘린 끝이 그 자리에서 딜러 쪽 네모 칸 언저리로 살짝 밀려나며 틀어진다 */
  async slideCutPiece(ms = 260) {
    const piece = this._spawnCutPiece();
    const p0 = piece.position.clone();
    const q0 = piece.quaternion.clone();
    const dest = p0.clone().add(V(-0.085, -0.006, -0.135));
    const q1 = new THREE.Quaternion().setFromAxisAngle(UP, -0.75).multiply(q0);
    await animate(ms, (k) => {
      piece.position.lerpVectors(p0, dest, k);
      piece.position.y += Math.sin(k * Math.PI) * 0.018;
      piece.quaternion.slerpQuaternions(q0, q1, k);
    }, ease.out);
  }
  /** 총을 쏘면 잘린 끝 조각을 치운다 */
  clearCutPiece() {
    if (this.cutPiece) this.remove(this.cutPiece);
    this.cutPiece = null;
  }
  /** (80차 사용자) 잘린 조각이 뚝 사라지지 않고, 총열 복구의 거꾸로 — 잡음 무늬로 군데군데 비어 가며 사라진다 */
  dissolveCutPiece(ms = 700) {
    const p = this.cutPiece;
    if (!p) return Promise.resolve();
    this.cutPiece = null;
    return this._dissolveAway(p, ms);
  }
  /** 잘린 총열 복구: 상대(딜러) 맥주캔 칸 쪽 위에서 총열을 내려다보면, 투명도 0 이던 총열이 제자리에 스르륵 다시 생긴다 */
  async restoreBarrel() {
    const g = this.gun;
    g.updateMatrixWorld();
    const ud = g.userData;
    const cutAt = g.localToWorld(V(0, 0.015, ud.cutPiece.z0));
    const tipAt = g.localToWorld(V(0, 0.015, -0.62 * 0.75));
    const mid = cutAt.clone().lerp(tipAt, 0.5);
    // 딜러 쪽 오른쪽 칸(초기화 때 딜러 맥주캔이 있는 칸) 위에서 아래로
    const can = slotPos('dealer', 4);
    const view = { pos: V(can.x + 0.05, T + 0.33, can.z + 0.02), look: mid.clone() };
    // (72차 사용자) 시점을 옮기자마자 바로 복구 시작 — 시선이 도착하기를 기다리지 않는다
    this.dissolveCutPiece(); // 아직 남아 있으면 거꾸로 사라지게
    ud.setRestore(0);
    const cam = this.cameraTo(view, 650);
    await wait(220);
    // 안개 속에서 서서히 — 처음엔 아주 느리게 군데군데, 점점 빨리 채워진다
    await animate(1900, (k) => ud.setRestore(k), (t) => t * t * (3 - 2 * t) * 0.85 + t * 0.15);
    await cam;
    this.setCut(false);
    await wait(400);
  }

  /** 총을 든 손이 떨린다 (ms 동안, 끝나면 원래 자리).
   *  (2026-11-14 사용자 24차) 부르르르 빠른 진동이 아니라 사람이 떨듯이: 초당 2~3번 크게 출렁이는 흔들림 +
   *  초당 9~11번의 잔떨림(세졌다 약해졌다 함) + 가끔 힘이 풀렸다 다시 잡는 툭 */
  async trembleGun(ms, amp = 0.0022) {
    const g = this.gun;
    const p0 = g.position.clone();
    const q0 = g.quaternion.clone();
    const e = new THREE.Euler();
    const dq = new THREE.Quaternion();
    const ph = Array.from({ length: 10 }, () => Math.random() * 6.28);
    const jerkAt = 0.3 + Math.random() * 0.35;
    await animate(
      ms,
      (k, raw) => {
        const t = raw * ms * 0.001;
        const n = (f, i) => Math.sin(t * f + ph[i]);
        // 큰 출렁임 (2~3Hz, 서로 어긋난 두 사인)
        const sx = n(14.5, 0) * 0.6 + n(19.8, 1) * 0.4;
        const sy = n(16.9, 2) * 0.6 + n(12.1, 3) * 0.4;
        // 잔떨림 (9~11Hz), 세기가 천천히 변한다
        const env = 0.55 + 0.45 * Math.sin(t * 4.3 + ph[4]);
        const tx = n(61, 5) * env;
        const ty = n(67, 6) * env;
        // 힘이 한 번 풀렸다 다시 잡는 툭 (아래로 살짝 떨어졌다 돌아옴)
        const dj = raw - jerkAt;
        const jerk = dj > 0 && dj < 0.12 ? Math.sin((dj / 0.12) * Math.PI) : 0;
        const A = amp * Math.min(1, raw * 6) * Math.min(1, (1 - raw) * 8 + 0.15);
        g.position.set(p0.x + (sx * 1.1 + tx * 0.45) * A, p0.y + (sy * 1.0 + ty * 0.45) * A - jerk * A * 1.6, p0.z + n(9.7, 7) * A * 0.5);
        e.set((n(15.6, 8) * 1.2 + ty * 0.5) * A * 1.4 + jerk * A * 2, (n(13.3, 9) * 1.2 + tx * 0.5) * A * 1.4, 0);
        g.quaternion.copy(q0).multiply(dq.setFromEuler(e));
      },
      ease.linear,
    );
    g.position.copy(p0);
    g.quaternion.copy(q0);
  }
  /** 손으로 집어 든 것처럼: 살짝 들어 올렸다가 곡선을 그리며 target 으로 */
  /** 칸의 물건을 집어 target 으로: 멈춤 없이 한 번에 — 살짝 들리며 출발해 곡선으로 와서 부드럽게 멈춘다 */
  async liftArc(m, target, ms = 520, extra = {}) {
    const p0 = m.position.clone();
    const s0 = m.scale.x;
    const s1 = extra.scale ?? s0;
    const q0 = m.quaternion.clone();
    const bump = Math.min(0.08, p0.distanceTo(target) * 0.2);
    const c1 = p0.clone().add(V(0, 0.07, 0));
    const c2 = target.clone().add(V(0, bump, 0));
    await animate(ms, (k) => {
      const u = 1 - k;
      m.position.copy(p0).multiplyScalar(u * u * u).addScaledVector(c1, 3 * u * u * k).addScaledVector(c2, 3 * u * k * k).addScaledVector(target, k * k * k);
      m.scale.setScalar(s0 + (s1 - s0) * k);
      // 오는 동안 손에 쥔 방향으로 서서히 돌린다 (도착해서 갑자기 휙 돌지 않게)
      if (extra.quat) m.quaternion.slerpQuaternions(q0, extra.quat, Math.min(1, k * 1.1));
    });
  }
  /** 화면 밝기(노출)를 바꾼다. 1.1 이 평소. 제세동기 충격 때 하얗게 날아갔다 돌아온다 */
  exposure(to, ms = 600) {
    const r = this.renderer;
    const from = r.toneMappingExposure;
    return animate(ms, (k) => (r.toneMappingExposure = from + (to - from) * k), ease.out);
  }
  /**
   * 제세동기 패드 (GIF 8, 2026-11-13 다시): 양옆에서 가로로 쑥 들어와 내 가슴에 닿는다.
   * 전기 충격을 주는 판은 세로로 긴 큰 직사각형, 뒤에 투박한 손잡이 상자, 조잡하게 얽힌 전선과 스프링 선이 화면 밖으로 뻗는다.
   * 카메라에 붙어 있어 시선이 움직여도 따라온다
   */
  showPaddles() {
    this.hidePaddles(0);
    const mat = new THREE.MeshStandardMaterial(withGrit({ color: 0x1a1918, roughness: 0.6, metalness: 0.25 }, 'rubber'));
    const steel = new THREE.MeshStandardMaterial(withGrit({ color: 0x6f6a62, roughness: 0.5, metalness: 0.8 }, 'metal'));
    const wireMats = [0x3a1a16, 0x1c1c1c, 0x2e2925].map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.7 })); // (52차) 활기찬 색 없이
    const group = new THREE.Group();
    for (const sx of [-1, 1]) {
      const p = new THREE.Group();
      // 충격판: 세로로 긴 직사각형 (가슴 쪽 면이 쇠)
      const plate = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.23, 0.13), steel);
      const back = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.25, 0.15), mat);
      back.position.x = sx * 0.02;
      const handle = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.07, 0.06), mat);
      handle.position.set(sx * 0.068, 0.02, 0);
      const knob = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.02, 10), steel);
      knob.rotation.z = Math.PI / 2;
      knob.position.set(sx * 0.11, 0.06, 0.02);
      p.add(plate, back, handle, knob);
      // (45차 디테일) 뒤판의 볼트 넷, 위쪽 경고 띠(누런 바탕에 검은 빗금), 손잡이의 붉은 충전 단추와 켜진 작은 불, 쇠판을 무는 테
      {
        const xo = sx * 0.0355;
        for (const y of [-0.105, 0.105]) for (const zz of [-0.058, 0.058]) {
          const b = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.004, 8), steel);
          b.rotation.z = Math.PI / 2;
          b.position.set(xo, y, zz);
          p.add(b);
        }
        const warn = new THREE.Mesh(new THREE.BoxGeometry(0.002, 0.03, 0.11), new THREE.MeshStandardMaterial({ color: 0x4a3f36, roughness: 0.75 }));
        warn.position.set(xo, 0.07, 0);
        p.add(warn);
        for (let i = 0; i < 6; i++) {
          const sl = new THREE.Mesh(new THREE.BoxGeometry(0.0024, 0.036, 0.007), new THREE.MeshStandardMaterial({ color: 0x0c0c0c, roughness: 0.8 }));
          sl.position.set(xo + sx * 0.0004, 0.07, -0.046 + i * 0.0185);
          sl.rotation.x = 0.6;
          p.add(sl);
        }
        const btn = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.008, 12), new THREE.MeshStandardMaterial({ color: 0x8e1512, roughness: 0.45 }));
        btn.position.set(sx * 0.068, 0.058, -0.012);
        p.add(btn);
        const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.0045, 8, 6), new THREE.MeshStandardMaterial({ color: 0x331a04, emissive: 0xff8a1a, emissiveIntensity: 2.4 }));
        lamp.position.set(sx * 0.094, 0.03, 0.031);
        p.add(lamp);
        for (const zz of [-0.066, 0.066]) {
          const fr = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.236, 0.004), mat);
          fr.position.set(sx * 0.002, 0, zz);
          p.add(fr);
        }
      }
      // (52차 사용자) 위쪽 전선: 굵은 전선들, 칙칙한 색만(검정·잿빛·바랜 갈색·검붉은), 훨씬 조잡하게 —
      // 제각각 꺾이고 엉키고 늘어진 굵은 가닥, 덕지덕지 감은 검은 테이프 뭉치, 이어 붙인 매듭, 케이블 타이, 손잡이 쪽 찢어진 고무 꼭지
      {
        const cols = [0x141414, 0x232120, 0x2e2925, 0x3a1a16, 0x1c1e20, 0x302a22];
        const wm = cols.map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.55 + Math.random() * 0.3 }));
        const spine = (t) => V(sx * (0.1 + t * 0.55), 0.03 + t * 0.17 + Math.sin(t * 5.2) * 0.025, -t * 0.06 + Math.sin(t * 3.1) * 0.025);
        const K = 6;
        for (let j = 0; j < K; j++) {
          const pts = [];
          const N = 28;
          const tw = 2.2 + j * 0.6;
          const ph = Math.random() * 6.28;
          for (let i = 0; i <= N; i++) {
            const t = i / N;
            const c = spine(t);
            const a2 = t * Math.PI * 2 * tw + (j / K) * Math.PI * 2 + ph;
            // 꺾임: 매끈하게 감기지 않고 마디마다 제멋대로 튀어나감
            const kink = (Math.random() - 0.5) * 0.022;
            const sag = Math.max(0, Math.sin((t - 0.12 * j) * 7)) ** 3 * (0.02 + (j % 3) * 0.016); // 늘어진 고리
            const r = 0.011 + sag + Math.abs(kink);
            pts.push(c.add(V(kink * 0.6, Math.cos(a2) * r - sag * 0.8, Math.sin(a2) * r)));
          }
          const rad = 0.0055 + (j % 3) * 0.0018;
          p.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, false, 'catmullrom', 0.2), 90, rad, 6), wm[j % wm.length]));
        }
        // 덕지덕지 감은 검은 테이프 뭉치 (굵기·길이 제각각, 비뚤게)
        const tape = new THREE.MeshStandardMaterial({ color: 0x0b0b0b, roughness: 0.4 });
        for (const [t, rr, len] of [[0.05, 0.024, 0.05], [0.22, 0.02, 0.03], [0.38, 0.026, 0.045], [0.55, 0.019, 0.025], [0.74, 0.023, 0.04]]) {
          const c = spine(t);
          const d = spine(t + 0.01).sub(c).normalize();
          const tp = new THREE.Mesh(new THREE.CylinderGeometry(rr, rr * (0.8 + Math.random() * 0.4), len, 7), tape);
          tp.position.copy(c);
          tp.quaternion.setFromUnitVectors(V(0, 1, 0), d).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler((Math.random() - 0.5) * 0.5, 0, (Math.random() - 0.5) * 0.5)));
          tp.scale.set(1, 1, 0.75 + Math.random() * 0.4);
          p.add(tp);
        }
        // 이어 붙인 매듭 덩어리
        for (const t of [0.3, 0.63]) {
          const kn = new THREE.Mesh(new THREE.IcosahedronGeometry(0.017, 0), wm[1]);
          kn.position.copy(spine(t)).add(V(0, 0.012, 0.006));
          kn.scale.set(1.3, 0.8, 1);
          p.add(kn);
        }
        // 케이블 타이
        for (const t of [0.14, 0.47, 0.85]) {
          const c = spine(t);
          const tie = new THREE.Mesh(new THREE.TorusGeometry(0.02, 0.0022, 4, 10), new THREE.MeshStandardMaterial({ color: 0x1a1a1a, roughness: 0.6 }));
          tie.position.copy(c);
          tie.quaternion.setFromUnitVectors(V(0, 0, 1), spine(t + 0.01).sub(c).normalize());
          p.add(tie);
        }
        const boot = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.024, 0.05, 7), mat);
        boot.position.copy(spine(0)).add(V(-sx * 0.012, 0, 0));
        boot.quaternion.setFromUnitVectors(V(0, 1, 0), spine(0.02).sub(spine(0)).normalize());
        p.add(boot);
      }
      // (51차 디테일) 손잡이 홈(미끄럼 방지 줄), 판 가장자리 쇠 테, 옆면 이름판, 판에 묻은 젤 자국
      {
        const ridge = new THREE.MeshStandardMaterial({ color: 0x0b0b0b, roughness: 0.9 });
        for (let i = 0; i < 5; i++) {
          const r = new THREE.Mesh(new THREE.BoxGeometry(0.072, 0.004, 0.062), ridge);
          r.position.set(sx * 0.068, -0.006 + i * 0.011, 0);
          p.add(r);
        }
        const rim = new THREE.Mesh(new THREE.BoxGeometry(0.004, 0.236, 0.136), steel);
        rim.position.set(-sx * 0.006, 0, 0);
        rim.scale.set(1, 1, 1);
        p.add(rim);
        const tag = new THREE.Mesh(new THREE.BoxGeometry(0.002, 0.02, 0.05), new THREE.MeshStandardMaterial({ color: 0xb8b0a0, roughness: 0.5, metalness: 0.4 }));
        tag.position.set(sx * 0.0355, -0.07, 0.02);
        p.add(tag);
        for (let i = 0; i < 3; i++) {
          const ln = new THREE.Mesh(new THREE.BoxGeometry(0.0022, 0.0018, 0.036 - i * 0.008), new THREE.MeshStandardMaterial({ color: 0x1a1a1a }));
          ln.position.set(sx * 0.0368, -0.064 - i * 0.005, 0.02);
          p.add(ln);
        }
        const gel = new THREE.Mesh(new THREE.BoxGeometry(0.0012, 0.15, 0.09), new THREE.MeshStandardMaterial({ color: 0x9fb3b0, roughness: 0.12, metalness: 0.1, transparent: true, opacity: 0.35 }));
        gel.position.set(-sx * 0.0075, -0.01, 0.005);
        p.add(gel);
      }
      // 조잡한 전선 세 가닥: 제각각 늘어져 있다
      for (let w = 0; w < 3; w++) {
        const pts = [];
        for (let i = 0; i <= 6; i++) {
          const t = i / 6;
          pts.push(new THREE.Vector3(sx * (0.09 + t * 0.5), -0.04 - w * 0.03 - Math.sin(t * Math.PI) * (0.05 + w * 0.03) + (i % 2) * 0.012, 0.03 - w * 0.03 + Math.sin(t * 7 + w) * 0.015));
        }
        p.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 40, 0.0065, 6), wireMats[w]));
      }
      // 판이 가슴(카메라 아래·뒤)을 향하도록 안쪽으로 살짝 틀고 기울인다
      p.rotation.set(0.15, sx * 0.95, sx * -0.1);
      p.userData.home = new THREE.Vector3(sx * 0.2, -0.13, -0.3);
      p.scale.setScalar(1.3); // (29차 2 사용자) 패드 자체를 크게
      p.userData.sx = sx;
      p.userData.rot0 = p.rotation.clone();
      // (29차 사용자) 눈을 뜨는 순간부터 양쪽에 직사각형 판이 가슴에 댄 자리 그대로 보인다 (돌아 들어오지 않음)
      p.position.copy(p.userData.home);
      group.add(p);
    }
    this.camera.add(group);
    this.paddles = group;
    return group;
  }
  /** 패드가 양옆에서 가로로 쑥 들어와 가슴을 꾹 누른다 (충격 순간) */
  async joltPaddles() {
    if (!this.paddles) return;
    const ps = this.paddles.children;
    // (29차 사용자) 이미 가슴에 댄 채 — 충격 순간 꾹 누르기만 한다
    await animate(80, (k) => ps.forEach((p) => p.position.copy(p.userData.home).add(V(-p.userData.sx * 0.02 * k, 0, 0.03 * k))), ease.out);
    await animate(240, (k) => ps.forEach((p) => p.position.copy(p.userData.home).add(V(-p.userData.sx * 0.02 * (1 - k), 0, 0.03 * (1 - k)))), ease.inOut);
  }
  /** 패드 하나를 내 옆(카메라 기준 sx*0.32, 몸 옆)을 축으로 phi 만큼 바깥·뒤로 돌린 자리에 둔다 (0 = 가슴에 댄 자리) */
  _paddleSwing(p, rot0, phi) {
    const sx = p.userData.sx;
    p.userData.rot0 ??= rot0.clone();
    const pivot = V(sx * 0.32, p.userData.home.y, 0.05);
    const rel = p.userData.home.clone().sub(pivot);
    const th = -sx * phi;
    const c = Math.cos(th);
    const s2 = Math.sin(th);
    p.position.set(pivot.x + rel.x * c + rel.z * s2, pivot.y, pivot.z - rel.x * s2 + rel.z * c);
    p.rotation.set(rot0.x, rot0.y + th, rot0.z);
  }
  /** 패드를 양옆으로 (가로로) 빼서 치운다 */
  async hidePaddles(ms = 380) {
    const g = this.paddles;
    if (!g) return;
    this.paddles = null;
    if (ms > 0) {
      const ps = g.children;
      // (29차 사용자) 각 판의 바깥쪽 끝(화면 밖으로 살짝 나가 있는 쪽)을 축으로 문짝처럼 돈다:
      // 안쪽 끝이 먼저 가슴에서 떨어져 앞으로 들리고 → 그대로 바깥으로 넘어가 화면 옆 밖으로 사라진다
      const Y = V(0, 1, 0);
      const info = ps.map((p) => {
        const sx = p.userData.sx;
        const q0 = p.quaternion.clone();
        const ends = [V(0, 0, 0.075), V(0, 0, -0.075)].map((v) => v.multiplyScalar(p.scale.x).applyQuaternion(q0).add(p.position));
        const pivot = sx * ends[0].x > sx * ends[1].x ? ends[0] : ends[1];
        return { sx, q0, pivot, rel: p.position.clone().sub(pivot) };
      });
      const dq = new THREE.Quaternion();
      await animate(ms * 1.62, (k) => ps.forEach((p, i) => {
        const { sx, q0, pivot, rel } = info[i];
        dq.setFromAxisAngle(Y, -sx * 2.3 * k);
        p.position.copy(pivot).add(rel.clone().applyQuaternion(dq));
        p.quaternion.copy(dq).multiply(q0);
      }), ease.inOut);
    }
    this.camera.remove(g);
    g.traverse((o) => o.geometry?.dispose());
  }
  /** 화면 흐림 (px). 정신이 들 때 흐릿하다 또렷해지는 연출 */
  blur(px, ms = 600) {
    const el = this.canvas;
    const from = this._blur ?? 0;
    return animate(ms, (k) => {
      this._blur = from + (px - from) * k;
      el.style.filter = this._blur > 0.05 ? `blur(${this._blur.toFixed(2)}px)` : '';
    });
  }
  /** 고개를 target 쪽으로 살짝 돌린다 (지금 시선 기준) */
  glance(target, amount = 0.2, ms = 350) {
    const d0 = this.camLook.clone().sub(this.camPos);
    const d1 = target.clone().sub(this.camPos).setLength(d0.length());
    return this.cameraTo({ pos: this.camPos.clone(), look: this.camPos.clone().add(d0.lerp(d1, amount)) }, ms);
  }

  // ───────── 딜러 ─────────
  headPos() {
    return this.dealer.userData.head.position.clone();
  }
  gazeAt(point) {
    this.gazeTarget.copy(point);
  }
  gazeAtPlayer() {
    // 수갑을 차고 있는 동안 딜러는 고개를 숙이고 계속 수갑을 본다
    this.gazeTarget.copy(this.dealerCuffed ? CUFF_IDLE_GAZE : this.view('sit').pos);
  }
  gloveTo(k, pos, ms = 450, rot) {
    this.releaseGlove(k);
    return moveTo(this.dealer.userData.gloves[k], { pos, rot }, ms);
  }
  /** 딜러 장갑의 쉬는 자세 (수갑을 찼으면 두 손을 모은 자세) */
  gloveRestPose() {
    return this.dealerCuffed ? CUFF_HANDS : this.dealer.userData.gloveRest;
  }
  glovesRest(ms = 450) {
    this.grips.clear();
    const { gloves } = this.dealer.userData;
    const gloveRest = this.gloveRestPose();
    if (ms <= 0) {
      for (const k of ['r', 'l']) {
        gloves[k].position.copy(gloveRest[k].pos);
        gloves[k].rotation.copy(gloveRest[k].rot);
      }
      return Promise.resolve();
    }
    return Promise.all(
      ['r', 'l'].map((k) => moveTo(gloves[k], { pos: gloveRest[k].pos, rot: [gloveRest[k].rot.x, gloveRest[k].rot.y, gloveRest[k].rot.z] }, ms)),
    );
  }
  /** 딜러 머리 크기 (HEAD_SHAPE 로 양옆·위아래·앞뒤를 따로 늘림) */
  applyHeadShape() {
    this.dealer.userData.head.scale.set(this.headScale * HEAD_SHAPE.w, this.headScale * HEAD_SHAPE.h, this.headScale * HEAD_SHAPE.d);
  }
  gloveWorld(k) {
    return this.dealer.userData.gloves[k].position.clone();
  }
  /** 장갑이 총을 쥐는 자리: 총 기준 위치 p + 총 기준 회전 q. 회전은 그 자세(pose)에서 세상 기준으로 원하는 장갑 방향(basis)으로 정한다 */
  _grip(pose, spec) {
    const gq = this.gunPose(pose).quat;
    const inv = gq.clone().invert();
    const out = {};
    for (const k of ['r', 'l']) {
      const [X, Y, Z] = spec[k].basis.map((v) => v.clone().normalize());
      const wq = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(X, Y, Z));
      out[k] = { p: spec[k].p.clone(), q: inv.clone().multiply(wq), hand: spec[k].hand ?? 'grip' };
    }
    return out;
  }
  /** 준비 자세에서 쥐는 법: 오른손은 손잡이, 왼손은 펌프. 손등이 나를 보고 손가락이 총 위를 감싼다 */
  gripReady() {
    // (참고 사진 2026-11-13) 오른손은 손잡이를 주먹으로 감싸 쥐고(손가락이 총구 쪽), 왼손은 펌프를 위에서 덮어 손가락이 내 쪽 앞면을 타고 아래로 늘어진다
    const mk = (y, z) => {
      const Z = z.clone().normalize();
      const Y = y.clone().addScaledVector(Z, -y.dot(Z)).normalize();
      return [new THREE.Vector3().crossVectors(Y, Z), Y, Z];
    };
    const out = this._grip('dealerReady', {
      r: { p: V(0.03, -0.055, 0.095), basis: mk(V(0, 0.3, 0.95), V(1, -0.1, 0.3)), hand: 'trigger' }, // (2026-11-14) 검지는 방아쇠에
      l: { p: V(0, 0, 0), basis: mk(V(0, -1, -0.3), V(0, 0.3, 1)), hand: 'cradle' },
    });
    // (2026-11-13 사용자) 펌프 쥔 손: 아래에서 위로 감싸 쥔다 — 손바닥이 펌프 밑을 받치고, 네 손가락은 내 쪽 앞면을 타고 위로 감아 올라와 보이고,
    // 엄지는 펌프 뒤(딜러 쪽)로 올라가 총 위로 끝이 살짝 보인다. 손 자리는 펌프 가운데 바로 아래 → 총 기준으로 바꾼다
    const pose = this.gunPose('dealerReady');
    const pumpL = this._pumpLocal();
    const pumpW = pumpL.clone().applyQuaternion(pose.quat).add(pose.pos);
    const at = pumpW.add(V(0, -0.032, -0.006));
    out.l.p = at.sub(pose.pos).applyQuaternion(pose.quat.clone().invert());
    return out;
  }
  /** 펌프 가운데의 총 기준 위치 (펌프를 당기지 않은 상태) */
  _pumpLocal() {
    const g = this.gun;
    g.updateMatrixWorld(true);
    // 펌프 원통의 가운데 (펌프에 붙은 쇠막대는 몸통 쪽으로 길게 뻗어 있어 상자 가운데를 쓰면 안 된다).
    // (쥐는 법을 정할 때는 펌프가 밀려 있는 상태라고 본다)
    return g.worldToLocal(g.userData.pump.getWorldPosition(V(0, 0, 0)));
  }
  /** 세상 좌표로 정한 손 자리(at)·손 방향(basis = [X, Y=손등, Z=손가락])을 그 자세(pose)의 총 기준으로 바꾼다 */
  _gripAt(pose, spec) {
    const inv = pose.quat.clone().invert();
    const out = {};
    for (const k of ['r', 'l']) {
      const [X, Y, Z] = spec[k].basis.map((v) => v.clone().normalize());
      const wq = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(X, Y, Z));
      out[k] = { p: spec[k].at.clone().sub(pose.pos).applyQuaternion(inv), q: inv.clone().multiply(wq), hand: spec[k].hand ?? 'grip' };
    }
    return out;
  }
  /** 테이블에 놓인 총을 쥐는 법: 두 손 모두 손등이 위로, 위에서 덮어 쥔다 (손가락은 총을 가로질러 감싼다).
   *  오른손은 손잡이, 왼손은 펌프. (총은 옆으로 누워 있어 총의 +x 가 하늘) */
  gripRest() {
    const across = V(0.91, -0.35, 0.42); // 총을 가로지르는 방향(손가락), 살짝 아래로 굽힘
    const Y = UP.clone();
    const B = (Z) => {
      const z = Z.clone().addScaledVector(Y, -Z.dot(Y)).normalize().addScaledVector(Y, -0.35).normalize();
      const y = Y.clone().addScaledVector(z, -Y.dot(z)).normalize();
      return [new THREE.Vector3().crossVectors(y, z), y, z];
    };
    // 오른손(방아쇠): 손목이 내 쪽을 향하고 손가락이 딜러 쪽으로 손잡이를 감싼다 (살짝 비스듬히)
    const trig = V(0.38, 0, -0.92);
    // 왼손(펌프, 내 기준 오른쪽): (2026-11-13 사용자: 어색함) 공중에 떠서 펌프 뒤끝을 거꾸로 쥐던 것을 —
    // 딜러 쪽에서 손을 덮어 손바닥이 펌프 가운데 위에 얹히고, 손가락은 펌프를 넘어 내 쪽으로 감싸 내려온다
    return this._grip('rest', {
      r: { p: V(0.042, -0.045, 0.09), basis: B(trig), hand: 'trigger' },
      l: { p: V(0.03, -0.014, -0.215), basis: B(across), hand: 'drape' },
    });
  }
  /** 딜러가 테이블의 총을 집는다: 총을 보고 → 오른손이 먼저 곡선을 그리며 손잡이를 위에서 덮어 쥐고, 왼손이 조금 늦게 펌프 →
   *  쥔 채 살짝 들어 올린다. (그다음 준비 자세로 가져가는 건 호출하는 쪽에서 dealerMoveGun) */
  async dealerGrabGun(ms = 580) { // (29차 사용자) 손이 바로 와서 바로 들고 가는 느낌 → 여유 있게
    const atRest = this.gun.position.distanceTo(GUN_REST.pos) < 0.01;
    const grip = atRest ? this.gripRest() : this.gripReady();
    this.gun.updateMatrixWorld();
    this.gazeAt(this.gun.position);
    const gl = this.dealer.userData.gloves;
    const target = (k) => ({ pos: this.gun.localToWorld(grip[k].p.clone()), quat: this.gun.quaternion.clone().multiply(grip[k].q) });
    // 손은 쥘 자리 바로 위까지 와서 → 살며시 내려 쥔다
    // (33차 사용자) 손 모양은 바로 바뀌어도 되지만 손의 회전은 이동과 함께 — 총에 닿는 바로 그때 끝난다
    // (예전엔 가는 길의 60%쯤에서 손목이 이미 다 돌아가 있었다). 쥘 자리 위로 다가와 살며시 내려앉는 한 곡선
    // (37차 사용자) 오른손은 거의 정확히 반 바퀴(약 180도)를 돌아야 해서 "가까운 쪽"이 우연히 내 기준 오른쪽이었다 —
    // 왼손과 거울처럼, 위에서 봤을 때 반대 방향(내 기준 왼쪽)으로 돌게 회전 방향을 직접 정한다 (mirror = true)
    const glide = (k, pos, quat, T, hover, mirror = false) => {
      const p0 = gl[k].position.clone();
      const q0 = gl[k].quaternion.clone();
      const d = quat.clone().multiply(q0.clone().invert());
      if (d.w < 0) d.set(-d.x, -d.y, -d.z, -d.w);
      let ang = 2 * Math.acos(Math.min(1, d.w));
      const sn = Math.sqrt(Math.max(1e-9, 1 - d.w * d.w));
      const axis = new THREE.Vector3(d.x / sn, d.y / sn, d.z / sn);
      if (mirror && axis.y < 0) ang -= Math.PI * 2; // 위에서 봐 시계 방향으로 돌던 것 → 반시계로
      const dq = new THREE.Quaternion();
      return animate(T, (kk) => {
        gl[k].position.lerpVectors(p0, pos, kk);
        gl[k].position.y += hover * Math.sin(Math.PI * Math.pow(kk, 0.8)) * (1 - kk * 0.4);
        gl[k].quaternion.copy(dq.setFromAxisAngle(axis, ang * kk).multiply(q0));
      }, ease.inOut);
    };
    const reach = async (k, delay) => {
      await wait(delay);
      const t = target(k);
      await glide(k, t.pos, t.quat, ms, 0.035, k === 'r' && atRest);
    };
    if (atRest) {
      // (2026-11-14 사용자 24차) 오른손은 출발할 때부터 방아쇠 쥔 손 모양으로 손잡이로,
      // 왼손은 펌프를 아래에서 받치는 손 모양(cradle)으로 출발해 펌프를 받쳐 쥘 자리로 곧장 간다 (테이블을 조금 뚫어도 됨).
      // 두 손이 쥐면 그대로 들어 올려 준비 자세로 당겨 온다 (총의 움직임은 예전 그대로).
      // (36차 사용자) 손 모양은 출발할 때가 아니라 두 손이 모두 총에 닿은 바로 그때 바뀐다 (손 자리·회전은 그대로)
      const ready = this.gripReady();
      const reachL = async (delay) => {
        await wait(delay);
        const pos = this.gun.localToWorld(ready.l.p.clone());
        const quat = this.gun.quaternion.clone().multiply(ready.l.q);
        await glide('l', pos, quat, ms * 0.95, 0.012);
      };
      await Promise.all([reach('r', 0), reachL(ms * 0.12)]);
      this.gloveFollow = { r: grip.r, l: ready.l };
      this.handPose.r = null;
      this.handPose.l = null;
      await wait(110); // 쥐고 잠깐
      // (35차 사용자) 쥔 채 살짝 들어 올리던 단계 삭제 — 버벅거려 보였다. 바로 준비 자세로 가져간다 (dealerMoveGun 의 곡선이 테이블을 피한다)
      return;
    }
    await Promise.all([reach('r', 0), reach('l', ms * 0.25)]);
    this.gloveFollow = grip;
  }
  /** 총과 쥐는 손을 함께 움직인다: poses 를 차례로 지나며, 손은 gripTo 쪽으로 서서히 고쳐 쥔다 */
  async dealerMoveGun(poses, ms, gripTo, easing = ease.inOut, arc = null, gw = [0, 1]) {
    const g = this.gun;
    // 테이블 가까이에서 출발하면 위로 볼록하게 들어 올리며 옮긴다 (돌아가는 총이 테이블을 뚫지 않게)
    if (arc === null) arc = g.position.y < T + 0.1 ? 0.1 : 0;
    const pts = [{ pos: g.position.clone(), quat: g.quaternion.clone() }, ...poses.map((n) => (typeof n === 'string' ? this.gunPose(n) : n))];
    const f0 = this.gloveFollow ?? gripTo;
    const from = {};
    for (const k of ['r', 'l']) from[k] = f0[k]?.p ? f0[k] : gripTo[k];
    // 쥐고 있지 않던 손(gloveFollow[k] = null)이 새로 쥐는 경우: 지금 손 자리에서 출발해 총을 따라 움직이는 쥘 자리로 서서히 합류
    const gl = this.dealer.userData.gloves;
    const join = {};
    for (const k of ['r', 'l']) {
      if (this.gloveFollow && !this.gloveFollow[k] && gripTo[k]) {
        join[k] = { p: gl[k].position.clone(), q: gl[k].quaternion.clone() };
        from[k] = null;
        this.handPose[k] = 'open'; // 다가가는 동안 손을 편다 → 쥐면 쥐는 모양
      }
    }
    const tq = new THREE.Quaternion();
    // 한 손을 뗀 채(gripTo[k] = null) 옮기면 그 손은 따라가지 않는다
    const mix = (k, t) =>
      from[k] && gripTo[k] ? { p: from[k].p.clone().lerp(gripTo[k].p, t), q: from[k].q.clone().slerp(gripTo[k].q, t), hand: (t < 0.5 ? from[k] : gripTo[k]).hand } : null;
    // 중간 자세에서 멈칫하지 않게 한 곡선으로 지나간다
    const path = this._poseSpline(pts);
    await animate(
      ms,
      (k) => {
        const p = path(k);
        g.position.copy(p.pos);
        if (arc) g.position.y += Math.sin(Math.PI * k) * arc;
        g.quaternion.copy(p.quat);
        // 고쳐 쥐는 건 gw 구간에서만 (그 밖에서는 쥔 그대로 총을 따라간다)
        const kg = Math.min(1, Math.max(0, (k - gw[0]) / (gw[1] - gw[0])));
        const kk = kg * kg * (3 - 2 * kg);
        this.gloveFollow = { r: mix('r', kk), l: mix('l', kk) };
        if (join.r || join.l) {
          g.updateMatrixWorld();
          const kj = Math.min(1, Math.max(0, (k - 0.1) / 0.85));
          const kjs = kj * kj * (3 - 2 * kj);
          for (const kk2 of ['r', 'l']) {
            const j = join[kk2];
            if (!j) continue;
            gl[kk2].position.lerpVectors(j.p, g.localToWorld(gripTo[kk2].p.clone()), kjs);
            gl[kk2].quaternion.slerpQuaternions(j.q, tq.copy(g.quaternion).multiply(gripTo[kk2].q), kjs);
          }
        }
      },
      easing,
    );
    for (const k of ['r', 'l']) if (join[k]) this.handPose[k] = null;
    this.gloveFollow = gripTo;
  }
  /** 손을 그 자세(pose)·쥐는 법(grip)에서의 세상 위치·방향으로 옮긴다 (총을 따라가지 않고 따로 움직일 때) */
  _gloveToGrip(k, pose, grip, ms, easing) {
    const pos = grip[k].p.clone().applyQuaternion(pose.quat).add(pose.pos);
    const quat = pose.quat.clone().multiply(grip[k].q);
    return moveTo(this.dealer.userData.gloves[k], { pos, quat }, ms, easing);
  }
  /** 준비 자세 → 자기 겨눔 (2026-11-14 사용자 그림): 손을 떼거나 고쳐 쥐지 않는다 — 준비 자세로 쥔 두 손이 붙은 채,
   *  펌프 쥔 왼손이 위로 돌아 올라가고 오른손이 따라 돌아 총이 뒤집히며 총구가 턱 밑으로 온다 (오른손 방아쇠, 왼손 펌프) */
  async dealerAimSelf(ms = 1100) {
    this.handPose.l = null;
    await this.dealerMoveGun(['dealerTurn', 'dealerSelf'], ms * 0.8, this.gripReady(), ease.inOut, 0);
    // (2026-11-15 사용자) 이미 자기를 겨누고 있을 때도 테스트 [🛠 조정]의 딜러 자기 겨눔 값을 바꾸면 바로 보이게
    this._selfLive = this._selfKey();
    await wait(ms * 0.2);
  }
  _selfKey() {
    return `${TUNE.dSelfUp}|${TUNE.dSelfFwd}|${TUNE.dSelfTilt}`;
  }
  /** 자기 겨눔 → 준비 자세 (공포탄): 그대로 쥔 채 거꾸로 돈다 */
  async dealerBackToReady(ms = 900) {
    this._selfLive = null;
    const d0 = this.headDrop;
    await Promise.all([
      animate(ms * 0.8, (k) => (this.headDrop = d0 * (1 - k))),
      this.dealerMoveGun(['dealerTurn', 'dealerReady'], ms * 0.8, this.gripReady(), ease.inOut, 0),
    ]);
    await wait(ms * 0.2);
  }
  /** 딜러가 자기를 쏴서 실탄 (사용자 GIF): 섬광에 얼굴이 하얗게 → 머리와 손은 순식간에 사라지고,
   *  총은 손에서 튕겨 위로 솟았다가 테이블 위로 떨어진다 (탄피가 튐) */
  async dealerShotSelf(eject) {
    this._selfLive = null;
    const d = this.dealer.userData;
    const g = this.gun;
    this.gazeOn = false;
    this.gloveFollow = null;
    const em0 = d.faceMat.emissive.clone();
    const ei0 = d.faceMat.emissiveIntensity;
    d.faceMat.emissive.setHex(0xffffff);
    d.faceMat.emissiveIntensity = 2.5;
    // (2026-11-13 사용자) 총은 위로 솟구치지 않는다 — 맞는 순간 손에서 빠져 곧바로 테이블 쪽으로 떨어진다
    const gunFly = (async () => {
      this.ejectShell(eject, 'dealer');
      // 떨어진다: 몸통은 먼저 눕고(테이블을 뚫지 않게) 테이블에 툭 → 작게 한 번 튄다
      const p1 = g.position.clone();
      const q1 = g.quaternion.clone();
      // 서 있던 총은 테이블 끝 너머에서 넘어오므로, 테이블 끝을 넘는 높이로 넘어지며 떨어진다 (테이블을 뚫지 않게)
      const pc = p1.clone().lerp(GUN_REST.pos, 0.5).setY(Math.max(p1.y, GUN_REST.pos.y) + 0.12);
      await animate(340, (k) => {
        const u = 1 - k;
        g.position.copy(p1).multiplyScalar(u * u).addScaledVector(pc, 2 * u * k).addScaledVector(GUN_REST.pos, k * k);
        g.quaternion.slerpQuaternions(q1, GUN_REST.quat, Math.min(1, k * 1.5));
      }, (t) => t * t);
      await animate(110, (k) => (g.position.y = GUN_REST.pos.y + Math.sin(k * Math.PI) * 0.025), ease.linear);
      this.gunToRest();
    })();
    await wait(60);
    d.faceMat.emissive.copy(em0);
    d.faceMat.emissiveIntensity = ei0;
    for (const e of d.eyes) e.material.emissiveIntensity = 15;
    // 손도 평소 모양 그대로가 아니라 조금 위로 들리며 손바닥이 보이게 젖혀진 채 뒤로 날아간다 (dealerVanish 와 같은 방식, 더 빠르게)
    const gl = d.gloves;
    const g0 = { r: gl.r.position.clone(), l: gl.l.position.clone() };
    const q0 = { r: gl.r.quaternion.clone(), l: gl.l.quaternion.clone() };
    const tq = new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), -VANISH_HAND_TILT);
    const hz0 = d.head.position.z;
    await animate(
      100,
      (k) => {
        d.setOpacity(1 - k);
        d.head.position.z = hz0 - 0.5 * k;
        for (const kk of ['r', 'l']) {
          gl[kk].position.set(g0[kk].x, g0[kk].y + VANISH_HAND_UP * Math.sin(k * Math.PI * 0.5), g0[kk].z - 0.4 * k);
          gl[kk].quaternion.slerpQuaternions(q0[kk], q0[kk].clone().premultiply(tq), Math.min(1, k * 1.6));
        }
      },
      (t) => 1 - (1 - t) * (1 - t),
    );
    d.setOpacity(0);
    d.head.position.z = hz0;
    for (const kk of ['r', 'l']) {
      gl[kk].position.copy(g0[kk]);
      gl[kk].quaternion.copy(q0[kk]);
    }
    this.headDrop = 0;
    await gunFly;
  }
  /** 쥔 손의 위치/방향(총 기준)을 지금 것에서 gripTo 로 서서히 바꾼다 */
  _morphGrip(gripTo, ms) {
    const f0 = this.gloveFollow;
    if (!f0) return Promise.resolve();
    return animate(ms, (k) => {
      if (!this.gloveFollow) return;
      const out = {};
      for (const kk of ['r', 'l']) {
        const a = f0[kk];
        const b = gripTo[kk];
        out[kk] = a?.p && b ? { p: a.p.clone().lerp(b.p, k), q: a.q.clone().slerp(b.q, k), hand: (k < 0.5 ? a : b).hand } : b;
      }
      this.gloveFollow = out;
    });
  }
  /** 쏘고 난 딜러: 총을 그냥 놓고 손은 제자리로, 총은 저절로 빠르게 테이블 제자리로 돌아간다 */
  async dealerDropGun() {
    const g = this.gun;
    const release = this.dealerReleaseGun();
    await wait(70);
    const p0 = g.position.clone();
    const q0 = g.quaternion.clone();
    await animate(
      380,
      (k) => {
        g.position.lerpVectors(p0, GUN_REST.pos, k);
        g.position.y += Math.sin(Math.PI * k) * 0.06;
        g.quaternion.slerpQuaternions(q0, GUN_REST.quat, Math.min(1, k * 1.15));
      },
      ease.inOut,
    );
    this.gunToRest();
    await release;
  }
  /** 총을 놓는다: 손을 살짝 들어 총에서 뗀 뒤, 오른손 먼저 천천히 제자리로 */
  async dealerReleaseGun() {
    const held = !!this.gloveFollow;
    this.gloveFollow = null;
    if (held) {
      // (2026-11-15 사용자) 총이 빠르게 제자리로 돌아가니 손도: 손 모양은 그 순간 바로 평소 손으로 바뀌고,
      // 손은 곧장 빠르게 제자리로 (출발 빠르고 도착할 때 느려짐)
      const gl = this.dealer.userData.gloves;
      const rest = this.gloveRestPose();
      await Promise.all(['r', 'l'].map((k) => moveTo(gl[k], { pos: rest[k].pos, rot: [rest[k].rot.x, rest[k].rot.y, rest[k].rot.z] }, 360, ease.glove)));
      return;
    }
    await this.glovesRest(400);
  }
  hideDealer() {
    this.dealer.userData.setOpacity(0);
    this.dealer.position.z = -1.6;
  }
  async dealerAppear(ms = 2400) {
    this.dealer.position.z = -1.6;
    await animate(
      ms,
      (k) => {
        this.dealer.userData.setOpacity(Math.min(1, k * 1.3));
        this.dealer.position.z = -1.6 * (1 - k);
      },
      ease.out,
    );
  }
  /** 실탄에 맞은 딜러 (2026-11-13 사용자·GIF): 검은 파편 같은 효과 없이, 섬광 속에서 뒤의 암흑으로 순식간에 사라진다 */
  async dealerVanish(cuff = null) {
    const d = this.dealer.userData;
    this.gloveFollow = null;
    this.gazeOn = false;
    const gl = d.gloves;
    const g0 = { r: gl.r.position.clone(), l: gl.l.position.clone() };
    const q0 = { r: gl.r.quaternion.clone(), l: gl.l.quaternion.clone() };
    // (50차 사용자) 수갑을 찬 채 맞으면: 수갑도 같이 날아간다 — 한쪽 고리가 풀려 내 기준 왼쪽 손(r)에만 매달린 채
    let cuffOff = null;
    if (cuff) {
      cuff.userData.setOpen?.(1, 1);
      gl.r.updateMatrixWorld();
      cuffOff = new THREE.Matrix4().copy(gl.r.matrixWorld).invert().multiply(cuff.matrixWorld);
      this._cuffMats(cuff);
    }
    const followCuff = (a) => {
      if (!cuff) return;
      gl.r.updateMatrixWorld();
      new THREE.Matrix4().multiplyMatrices(gl.r.matrixWorld, cuffOff).decompose(cuff.position, cuff.quaternion, cuff.scale);
      this._cuffOpacity(cuff, a);
    };
    // (2026-11-13 사용자) 손은 평소 모양 그대로 밀려나지 않는다 — 조금 위로 들리며 손바닥이 일부 보이게 젖혀진 채 날아간다.
    // 너무 많이 들지 않는다 (조금씩 늘려 가며 맞출 값: VANISH_HAND_UP 높이, VANISH_HAND_TILT 젖힘)
    const tilt = {
      r: q0.r.clone().premultiply(new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), -VANISH_HAND_TILT)),
      l: q0.l.clone().premultiply(new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), -VANISH_HAND_TILT)),
    };
    const hz0 = d.head.position.z;
    // 훨씬 빠르게 날아간다 (0.2초 → 0.11초)
    await animate(
      110,
      (k) => {
        d.setOpacity(1 - k);
        d.head.position.z = hz0 - 0.55 * k;
        for (const kk of ['r', 'l']) {
          const sx = kk === 'r' ? -1 : 1;
          gl[kk].position.set(g0[kk].x + sx * 0.04 * k, g0[kk].y + VANISH_HAND_UP * Math.sin(k * Math.PI * 0.5), g0[kk].z - 0.45 * k);
          gl[kk].quaternion.slerpQuaternions(q0[kk], tilt[kk], Math.min(1, k * 1.6));
        }
        followCuff(1 - k);
      },
      (t) => 1 - (1 - t) * (1 - t),
    );
    if (cuff) cuff.visible = false;
    d.setOpacity(0);
    d.head.position.z = hz0;
    for (const kk of ['r', 'l']) {
      gl[kk].position.copy(g0[kk]);
      gl[kk].quaternion.copy(q0[kk]);
    }
  }
  /** 딜러가 자기를 쏴서 실탄: 턱이 위로 젖혀지며 뒤로 날아가 순식간에 어둠 속으로 사라진다.
   *  두 손은 손바닥이 나를 보며 같이 뒤로 넘어가고, 총은 탄피를 뱉으며 원래 테이블 자리로 돌아간다 */
  async dealerBlownBack(eject) {
    const d = this.dealer.userData;
    const g = this.gun;
    this.gazeOn = false;
    this.gloveFollow = null;
    const hp = this.headPos();
    for (const e of d.eyes) e.material.emissiveIntensity = 15;
    const h0 = d.head.position.clone();
    const hq0 = d.head.quaternion.clone();
    const hq1 = new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.95, 0, 0)); // 턱이 위로
    const gl = d.gloves;
    const g0 = { r: gl.r.position.clone(), l: gl.l.position.clone() };
    const gq0 = { r: gl.r.quaternion.clone(), l: gl.l.quaternion.clone() };
    // 손바닥(-y)이 나를 보고 손가락은 위로 → 뒤로 넘어간다
    const palm = (sx) => new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(V(sx, 0, 0), V(0, 0, -1), V(0, 1, 0)));
    const gq1 = { r: palm(-1), l: palm(1) };
    // 총은 딜러와 같이 날아가지 않는다: 손에서 빠지며 철컥 탄피를 뱉고, 원래 테이블 자리로 툭 돌아간다
    const p0 = g.position.clone();
    const q0 = g.quaternion.clone();
    this.pump({ eject, by: 'dealer', hold: 90, sound: false });
    animate(
      520,
      (k) => {
        g.position.lerpVectors(p0, GUN_REST.pos, k);
        g.position.y += Math.sin(k * Math.PI) * 0.09;
        g.quaternion.slerpQuaternions(q0, GUN_REST.quat, k);
      },
      ease.inOut,
    ).then(() => this.gunToRest());
    await animate(
      460,
      (k) => {
        d.head.position.set(h0.x, h0.y + 0.14 * k, h0.z - 0.9 * k);
        d.head.quaternion.slerpQuaternions(hq0, hq1, Math.min(1, k * 1.6));
        for (const s of ['r', 'l']) {
          const sx = s === 'r' ? -1 : 1;
          gl[s].position.set(g0[s].x + sx * 0.12 * k, g0[s].y + 0.3 * k, g0[s].z - 0.85 * k);
          gl[s].quaternion.slerpQuaternions(gq0[s], gq1[s], Math.min(1, k * 1.8));
        }
        d.setOpacity(Math.max(0, 1 - k * 1.25));
      },
      ease.out,
    );
    d.setOpacity(0);
  }
  /** 알약이 잘못 들어갔다: 오른손이 번개처럼 볼 옆으로, 고개가 45도로 "삐그덕" → 0.7초 뒤 테이블 아래로 쓰러져 사라진다 */
  async dealerPillFail(sound) {
    // (29차 사용자) 앞으로 고개가 떨어지며 기울던 것 삭제 → 내가 실탄으로 맞혔을 때처럼 두 손이 손바닥을 내 쪽으로 보이며 확 들린 채
    // 갑자기 0.5초 굳어 버리고(미세하게 부들) → 그대로 옆으로 기울며 테이블 아래로 푹 쓰러진다
    const d = this.dealer.userData;
    const gl = d.gloves;
    this.gloveFollow = null;
    this.handPose.r = null;
    this.handPose.l = null;
    this.gazeOn = false;
    const g0s = { r: gl.r.position.clone(), l: gl.l.position.clone() };
    const q0s = { r: gl.r.quaternion.clone(), l: gl.l.quaternion.clone() };
    const stiff = {};
    for (const kk of ['r', 'l']) {
      const sx = kk === 'r' ? -1 : 1;
      stiff[kk] = {
        pos: g0s[kk].clone().add(V(sx * 0.03, VANISH_HAND_UP * 0.9, -0.02)),
        quat: q0s[kk].clone().premultiply(new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), -VANISH_HAND_TILT)),
      };
    }
    const hq0 = d.head.quaternion.clone();
    const qJerk = hq0.clone().multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.12, 0, 0)));
    const hz0 = d.head.position.z;
    sound?.neckCreak();
    // 확 굳는다 (0.09초)
    await animate(90, (k) => {
      for (const kk of ['r', 'l']) {
        gl[kk].position.lerpVectors(g0s[kk], stiff[kk].pos, k);
        gl[kk].quaternion.slerpQuaternions(q0s[kk], stiff[kk].quat, k);
      }
      d.head.quaternion.slerpQuaternions(hq0, qJerk, k);
      d.head.position.z = hz0 - 0.02 * k;
    }, ease.out);
    // 0.5초 그대로 굳어 있다 (31차 사용자: 떨지 않는다)
    await wait(500);
    d.head.position.x = 0;
    d.head.position.z = hz0;
    const qDown = qJerk;
    // 옆으로 기울며 테이블 아래로 푹
    sound?.thud();
    const qSide = qDown.clone().multiply(new THREE.Quaternion().setFromAxisAngle(V(0, 0, 1), 0.9));
    const hx0 = d.head.position.x;
    const dropA = this.headDrop;
    const g0 = { r: gl.r.position.clone(), l: gl.l.position.clone() };
    await animate(320, (k) => {
      d.head.quaternion.slerpQuaternions(qDown, qSide, Math.min(1, k * 1.5));
      d.head.position.x = hx0 - 0.15 * k;
      this.headDrop = dropA - 0.5 * k;
      for (const s of ['r', 'l']) gl[s].position.set(g0[s].x - 0.06 * k, g0[s].y - 0.4 * k, g0[s].z - 0.05 * k);
      d.setOpacity(1 - k * k);
    }, ease.in);
    d.setOpacity(0);
    d.head.position.x = hx0;
    this.headDrop = 0;
  }
  /** 어둠 속에서 나타난다 (처음 등장·총에 맞았을 때·알약 실패·자기를 쏜 뒤 모두 같다):
   *  두 손이 먼저 어둠 속에서 나와 테이블 끝을 양손으로 턱 잡고 → 그 사이로 얼굴이 올라오고 → 손이 제자리로.
   *  threat=false 면 표정을 바꾸지 않는다 (처음 등장) */
  async dealerReturn(ms = 1600, sound = null, { threat = true, lookUp = false, speed = 1 } = {}) {
    // (66차 사용자) 재등장은 speed 배로 빠르게 (처음 입장은 1)
    ms /= speed;
    const wait = (t) => wait0(t / speed);
    this.resetDealerPose();
    this.gloveFollow = null;
    const d = this.dealer.userData;
    if (threat) d.setMood('threat'); // 한 번 쓰러졌다 돌아오면 위협적인 얼굴
    this.dealer.position.z = 0;
    d.setOpacity(0);
    const gl = d.gloves;
    // 1) 두 손이 어둠 속에서 동시에 나와 테이블 끝(딜러 쪽 테두리)을 잡는다.
    // (28차 사용자) 손 모양 'edge' — 손바닥이 테두리 윗면에 얹히고 손가락이 펠트 쪽으로 굽어 내려앉는다 (_edgeGrip).
    // 테두리를 잡은 동안은 이 손, 다 나타나 테이블에서 뗄 때는 평소 손(idle)으로 바뀌며 제자리로
    const edge = this._edgeGrip();
    // (50차 사용자) 수갑을 찬 채 돌아올 땐 평소보다 두 손을 모아 테두리를 잡는다 (수갑이 손목 사이에)
    const cuff = this.dealerCuffed ? this._dealerCuffMesh?.() : null;
    if (this.dealerCuffed) {
      edge.r.pos.x = -0.085;
      edge.l.pos.x = 0.085;
    }
    const cuffAt = () => {
      if (!cuff) return;
      cuff.position.copy(gl.r.position).lerp(gl.l.position, 0.5).add(V(0, 0.012, -0.05));
      cuff.rotation.set(0, 0, 0);
    };
    if (cuff) {
      cuff.userData.setOpen?.(0, 0);
      cuff.userData.setOpen?.(1, 0);
      this._cuffMats(cuff);
      cuff.visible = true;
    }
    const from = {
      r: edge.r.pos.clone().add(V(-0.04, 0.1, -0.5)),
      l: edge.l.pos.clone().add(V(0.04, 0.1, -0.5)),
    };
    const q0 = {};
    const q1 = { r: edge.r.quat, l: edge.l.quat };
    for (const s of ['r', 'l']) {
      q0[s] = q1[s].clone().multiply(new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), 0.5));
      gl[s].position.copy(from[s]);
      gl[s].quaternion.copy(q0[s]);
      this.handPose[s] = 'edge';
    }
    // 테두리 위로 넘어와서(살짝 높게) 손가락을 걸치며 내려앉는다 — 테두리를 뚫지 않게 위에서 내려온다
    await animate(
      ms * 0.55,
      (k) => {
        for (const s of ['r', 'l']) {
          gl[s].position.lerpVectors(from[s], edge[s].pos, k);
          gl[s].position.y += Math.sin(k * Math.PI * 0.5 + Math.PI * 0.5) * 0.04 * (1 - k) + Math.sin(k * Math.PI) * 0.03;
          gl[s].quaternion.slerpQuaternions(q0[s], q1[s], k);
          d.setPartOpacity(s, Math.min(1, k * 1.5));
        }
        cuffAt();
        if (cuff) this._cuffOpacity(cuff, Math.min(1, k * 1.5));
      },
      ease.out,
    );
    sound?.thud();
    this.shake(0.008);
    await wait(280);
    // 2) 테이블을 짚고 얼굴이 뒤의 보이지 않는 어둠 속에서 그대로 앞으로 스윽 나온다
    //    (2026-11-14 사용자: 누워 있다 일어나듯 아래에서 올라오지 않는다)
    const head = d.head;
    const hz = this.headBase.z;
    const drop0 = 0;
    this.headDrop = drop0;
    // (2026-11-14 사용자) 알약 실패 뒤: 처음부터 정면을 보며 나오지 않고, 천장을 본 채 나오다가 → 정면(나)을 바라본다
    let turned = !lookUp;
    if (lookUp) {
      head.position.z = hz - 0.6;
      const up = head.position.clone().add(V(0, 1, 0.22));
      this.gazeAt(up);
      this._dummy.position.copy(head.position);
      this._dummy.lookAt(up);
      head.quaternion.copy(this._dummy.quaternion);
      this._headQ = head.quaternion.clone();
    } else this.gazeAtPlayer();
    await animate(
      ms * 0.75,
      (k) => {
        if (!turned && k > 0.72) {
          turned = true;
          this.gazeAtPlayer();
        }
        head.position.z = hz - 0.6 * (1 - k);
        this.headDrop = drop0 * (1 - k);
        d.setPartOpacity('head', Math.min(1, k * 1.3));
        // 몸을 끌어올리느라 손이 테이블을 살짝 누른다
        for (const s of ['r', 'l']) gl[s].position.y = edge[s].pos.y - Math.sin(k * Math.PI) * 0.001;
      },
      ease.out,
    );
    head.position.z = hz;
    this.headDrop = 0;
    d.setOpacity(1);
    await wait(lookUp ? 650 : 300); // 고개가 천장에서 나를 보도록 내려오는 동안
    // 3) 테이블에서 손을 떼며 평소 손 모양으로 (한 프레임에) → 제자리로 (수갑을 찼으면 묶인 손 자리, 수갑도 따라감)
    this.handPose.r = null;
    this.handPose.l = null;
    if (cuff) {
      const c0 = cuff.position.clone();
      await Promise.all([this.glovesRest(ms * 0.35), animate(ms * 0.35, (k) => cuff.position.lerpVectors(c0, CUFF_POINT, k), ease.inOut)]);
      this._cuffOpacity(cuff, 1);
      return;
    }
    await this.glovesRest(ms * 0.35);
  }
  /** (50차) 수갑 재질을 이 수갑만의 것으로 (투명도를 따로 바꿀 수 있게) */
  _cuffMats(cuff) {
    if (cuff.userData._ownMats) return;
    cuff.userData._ownMats = true;
    const map = new Map();
    cuff.traverse((o) => {
      if (!o.isMesh) return;
      if (!map.has(o.material)) {
        const m = o.material.clone();
        m.transparent = true;
        map.set(o.material, m);
      }
      o.material = map.get(o.material);
    });
  }
  _cuffOpacity(cuff, a) {
    cuff.traverse((o) => {
      if (o.isMesh) {
        o.material.opacity = a;
        o.material.depthWrite = a > 0.98;
      }
    });
  }
  /**
   * (2026-11-15 사용자) 딜러 왼손 쪽 테이블 밑 서랍 (딜러가 대포폰을 넣는다). 닫혀 있으면 앞판이 테이블 옆판과 같은 면.
   * drawerTo(k, ms): k = 0 닫힘 ~ 1 열림 (딜러 쪽으로 빠져나온다)
   */
  _makeDrawer(scene) {
    const wood = new THREE.MeshStandardMaterial(withGrit({ color: 0x1d1813, roughness: 0.8 }, 'wood'));
    const inside = new THREE.MeshStandardMaterial({ color: 0x0d0b09, roughness: 0.95 });
    const brass = new THREE.MeshStandardMaterial(withGrit({ color: 0x8a7348, metalness: 0.8, roughness: 0.4 }, 'metal'));
    const g = new THREE.Group();
    const W = 0.24;
    const H = 0.07;
    const Dp = 0.24;
    const box = (w, h, d, x, y, z, m) => {
      const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
      b.position.set(x, y, z);
      g.add(b);
    };
    // 앞판(딜러 쪽, 조금 크게) + 양옆 + 뒤 + 바닥 — 원점은 앞판 바깥면 가운데
    box(W + 0.012, H + 0.01, 0.016, 0, 0, 0.008, wood);
    box(0.01, H - 0.008, Dp, -W / 2 + 0.005, -0.004, Dp / 2 + 0.008, wood);
    box(0.01, H - 0.008, Dp, W / 2 - 0.005, -0.004, Dp / 2 + 0.008, wood);
    box(W, H - 0.008, 0.01, 0, -0.004, Dp + 0.011, wood);
    box(W - 0.02, 0.008, Dp, 0, -H / 2 + 0.004, Dp / 2 + 0.008, inside);
    const knob = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.014, 12), brass);
    knob.rotation.x = Math.PI / 2;
    knob.position.set(0, 0.004, -0.007);
    g.add(knob);
    this._drawerHome = V(0.22, TABLE_Y - 0.072, FAR_Z - RIM_W - 0.001);
    g.position.copy(this._drawerHome);
    g.userData = { open: 0, OUT: 0.18, knob: () => knob.getWorldPosition(new THREE.Vector3()), floorY: TABLE_Y - 0.072 - H / 2 + 0.008 };
    scene.add(g);
    return g;
  }
  drawerTo(k, ms = 450, easing = ease.inOut) {
    const g = this.drawer;
    const k0 = g.userData.open;
    return animate(ms, (t) => {
      g.userData.open = k0 + (k - k0) * t;
      g.position.z = this._drawerHome.z - g.userData.OUT * g.userData.open;
    }, easing);
  }
  /**
   * 테이블 딜러 쪽 테두리를 잡은 두 손의 자리·방향.
   * (28차 사용자) 테이블 윗부분을 잡는 느낌: 손등이 위, 손바닥은 테두리 윗면에 얹히고 손가락은 테두리 안쪽 끝을 넘어 펠트 쪽으로 굽어 내려앉는다.
   * 손 모델의 모든 꼭짓점을 테이블 면(테두리 윗면·펠트)과 비교해, 어느 손가락도 테이블을 뚫지 않게 높이를 맞춘다
   */
  _edgeGrip() {
    // (29차 사용자 [🛠 조정]) 오른손(내 기준 왼쪽) 자리 (-0.2, 0.864, -0.565) 각도(도) (5.7, 11.3, -1.1) 그대로, 왼손은 좌우 대칭
    const D = Math.PI / 180;
    const P = { x: 0.14, y: 0.864, z: -0.565 }; // (33차 사용자) 양손을 0.2 씩 가운데로 (±0.34 → ±0.14)
    const mk = (sx) => ({
      pos: V(sx * P.x, P.y, P.z),
      quat: new THREE.Quaternion().setFromEuler(new THREE.Euler(5.7 * D, -sx * 11.3 * D, sx * 1.1 * D)),
    });
    return { r: mk(-1), l: mk(1) };
  }
  /** (28차) 손 모양으로 테이블을 안 뚫는 높이를 계산하던 옛 방식 — 29차부터 사용자 값으로 고정 (참고용) */
  _edgeGripSolve() {
    const d = this.dealer.userData;
    const out = {};
    const v = new THREE.Vector3();
    const surf = (p) => {
      if (Math.abs(p.x) > HALF_W + RIM_W) return null;
      if (p.z >= FAR_Z) return TABLE_Y;
      if (p.z >= FAR_Z - RIM_W) return RIM_TOP;
      return null;
    };
    for (const k of ['r', 'l']) {
      const g = d.gloves[k];
      const inner = g.userData.inner;
      const sx = k === 'r' ? -1 : 1;
      // 손가락 방향: 내 쪽(+z)으로, 조금 가운데로 모이며 살짝 아래로
      const Zf = V(-sx * 0.2, -0.1, 1).normalize();
      const Xa = new THREE.Vector3().crossVectors(UP, Zf).normalize();
      const Ya = new THREE.Vector3().crossVectors(Zf, Xa).normalize();
      const quat = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(Xa, Ya, Zf));
      // 잠깐 그 모양·방향으로 두고 잰다
      const p0 = g.position.clone();
      const q0 = g.quaternion.clone();
      const iy = inner.position.y;
      const h0 = inner.userData.hand;
      inner.userData.setHand(HAND_POSES.edge);
      inner.position.y = 0;
      g.position.set(sx * 0.2, RIM_TOP + 0.1, 0);
      g.quaternion.copy(quat);
      g.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(g);
      // 손목 쪽 끝이 테이블 바깥 끝보다 3cm 뒤 → 손바닥이 테두리 위에 얹힘
      g.position.z += FAR_Z - RIM_W - 0.03 - box.min.z;
      g.updateMatrixWorld(true);
      let need = -Infinity;
      g.traverse((o) => {
        if (!o.isMesh || !o.visible || !o.geometry?.attributes?.position) return;
        const pa = o.geometry.attributes.position;
        for (let i = 0; i < pa.count; i++) {
          v.fromBufferAttribute(pa, i).applyMatrix4(o.matrixWorld);
          const s = surf(v);
          if (s !== null) need = Math.max(need, s - v.y);
        }
      });
      const pos = g.position.clone();
      if (Number.isFinite(need)) pos.y += need + 0.0012; // 가장 낮은 곳이 테이블에 닿을락 말락
      g.position.copy(p0);
      g.quaternion.copy(q0);
      inner.position.y = iy;
      if (h0) inner.userData.setHand(h0);
      g.updateMatrixWorld(true);
      out[k] = { pos, quat };
    }
    return out;
  }
  /** 테스트 [초기화]: 딜러를 바로 제자리에 보이게 */
  showDealerNow() {
    this.dealer.position.z = 0;
    const d = this.dealer.userData;
    this.applyHeadShape();
    d.setOpacity(1);
    this.resetDealerPose();
  }
  dealerGone() {
    return !this.dealer.visible;
  }
  resetDealerPose() {
    const d = this.dealer.userData;
    this.gazeOn = true;
    this.headDrop = 0;
    d.head.position.copy(this.headBase);
    d.head.rotation.set(0, 0, 0);
    this.applyHeadShape();
    for (const e of d.eyes) e.material.emissiveIntensity = 3;
    this.glovesRest(0);
  }
  async dealerEyesFlare() {
    const d = this.dealer.userData;
    await animate(600, (k) => {
      for (const e of d.eyes) e.material.emissiveIntensity = 3 + 12 * Math.sin(k * Math.PI);
    });
  }
  async dealerRecoil() {
    const d = this.dealer.userData;
    this.gazeOn = false;
    await animate(
      130,
      (k) => {
        d.head.position.z = this.headBase.z - 0.15 * k;
        d.head.rotation.x = -0.4 * k;
      },
      ease.out,
    );
    await animate(800, (k) => {
      d.head.position.z = this.headBase.z - 0.15 * (1 - k);
      d.head.rotation.x = -0.4 * (1 - k);
      for (const e of d.eyes) e.material.emissiveIntensity = Math.random() < 0.5 ? 0.2 : 3;
    });
    for (const e of d.eyes) e.material.emissiveIntensity = 3;
    this.gazeOn = true;
  }

  /**
   * (53차 사용자) 테스트: 화장실 / 복도 / 게임 방으로 순간 이동. 화장실·복도는 다시 만들어서 보여 주고, 게임 방으로 오면 없앤다.
   * 자유 카메라는 main 이 켠다
   */
  testGoto(where, sound) {
    if (where === 'room') {
      this.dropHall();
      if (this._testDoorRot != null) this.door.userData.hinge.rotation.y = this._testDoorRot;
      this._testDoorRot = null;
      const sit = this.view('sit');
      this.camPos.copy(sit.pos);
      this.camLook.copy(sit.look);
      this.snapCam();
      this.camera.position.copy(this.camPos);
      this.camera.lookAt(this.camLook);
      sound?.setMood('normal');
      return;
    }
    // (86차 사용자) 하드모드 화장실·복도도 테스트로 (깨끗한 화장실 + 붉은 복도·마네킹)
    const hardHall = where === 'hardBath' || where === 'hardHall';
    if (hardHall) where = where === 'hardBath' ? 'bath' : 'hall';
    if (this.hall && !!this.hall.hard !== hardHall) this.dropHall();
    if (!this.hall) {
      this.hall = buildHall(this.scene, DOOR_Z, hardHall ? { clean: true, hard: true } : undefined);
      this.hall.hard = hardHall;
      this._hallT = 0;
    }
    const H = this.hall;
    const I = H.info;
    if (this._testDoorRot == null) this._testDoorRot = this.door.userData.hinge.rotation.y;
    this.door.userData.hinge.rotation.y = 0; // 게임 방 문은 닫힌 채
    H.st.shine = where === 'bath' ? 1 : 0;
    H.st.age = 0;
    if (where === 'bath') {
      H.bathDoor.userData.hinge.rotation.y = 0;
      this.camPos.copy(I.start);
      this.camLook.copy(I.startLook);
      sound?.setMood('bath');
    } else {
      H.bathDoor.userData.hinge.rotation.y = -1.75;
      this.camPos.set(-0.06, 1.6, I.bathZ - 0.3);
      this.camLook.copy(I.outLook);
      sound?.setMood('hall');
    }
    this.bob.set(0, 0, 0);
    this.roll = 0;
    this.snapCam();
    // 자유 카메라는 지금 카메라 자리에서 시작하므로 카메라도 바로 옮겨 둔다
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camLook);
    if (this.freeCam?.active) this.freeCam.jumpTo({ pos: this.camPos.clone(), look: this.camLook.clone() });
  }
  /** (55차) 테스트: 복도 치수를 바꿨을 때 다시 만든다 (문 열린 정도·반짝임 상태는 이어 받음) */
  rebuildHall() {
    const old = this.hall;
    if (!old) return;
    const doorRot = old.bathDoor.userData.hinge.rotation.y;
    const shine = old.st.shine;
    const age = old.st.age;
    old.dispose();
    this.hall = buildHall(this.scene, DOOR_Z, old.hard ? { clean: true, hard: true } : undefined);
    this.hall.hard = old.hard;
    this.hall.bathDoor.userData.hinge.rotation.y = doorRot;
    this.hall.st.shine = shine;
    this.hall.st.age = age;
  }
  /** (48차) 화장실·복도를 없앤다 (입장이 끝났거나, 테스트 모드·이어하기로 건너뛸 때) */
  dropHall() {
    if (!this.hall) return;
    if (this.hall.baker) {
      this.bakers = this.bakers.filter((b) => b !== this.hall.baker);
      this.hall.baker.dispose();
    }
    this.hall.dispose(); // (57차) 장면에서는 바로 빼고, 메모리 정리는 조금씩 나눠서 (렉 없이)
    this.hall = null;
  }
  /**
   * (50차) 셰이더를 미리 만들어 둔다 — 문을 박차고 방이 처음 보일 때, 그리고 복도를 없애 조명 수가 바뀔 때
   * 모든 재질의 셰이더를 그 자리에서 새로 만드느라 크게 멈추던(렉) 것을 없앤다.
   * 숨겨 둔 물체(딜러 등)도 잠깐 보이게 해서 같이 만든다. 화면이 검을 때(입장 전) 부른다.
   */
  async precompile() {
    // (58차 사용자) 시작을 누르면 바로 검은 화면 + 오른쪽 아래 로딩 표시 → 다 그려 두면 빠르게 켜짐
    this.fx.loading.classList.add('on');
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))); // 검은 화면·로딩 표시가 먼저 그려지게
    try {
      await this._precompile();
    } finally {
      this.fx.loading.classList.remove('on');
    }
  }
  /** (76차 최적화) 가만히 있는 부품 자동 합치기: 방·테이블·딜러 얼굴/두 손·복도 (bake.js). 처음 한 번만 */
  _makeBakers() {
    if (!this.bakers) {
      const d = this.dealer.userData;
      const ex = [this.gun, this.dealer, this.table.group, this.hall?.group, this._warmRT, ...this.temps].filter(Boolean);
      // 칸 위 아이템도 같이 합친다 (같은 종류 아이템끼리 재질 값이 같아 더 줄어든다). 움직이면 그 순간 풀린다
      this.bakers = [
        new AutoBaker(this.gun.userData.inner),
        new AutoBaker(this.scene, { exclude: ex }),
        new AutoBaker(this.table.group),
        new AutoBaker(d.head),
        new AutoBaker(d.gloves.r),
        new AutoBaker(d.gloves.l),
      ];
    }
    if (this.hall && !this.hall.baker) {
      this.hall.baker = new AutoBaker(this.hall.group);
      this.bakers.push(this.hall.baker);
    }
  }
  _precompile() {
    this._makeBakers();
    this._flashRig();
    const r = this.renderer;
    // (52차) 아이템 모델도 미리 — 처음 나오는 아이템이 그 자리에서 그림 프로그램을 만드느라 "틱" 소리보다 한발 늦게 나타났다
    const warm = new THREE.Group();
    for (const id of ['magnifier', 'cuffs', 'saw', 'cigarette', 'beer', 'inverter', 'phone', 'adrenaline', 'pill', 'converter']) {
      const m = makeItem(id);
      m.position.set(0, T + 0.05, TZ);
      warm.add(m);
    }
    for (const t of ['live', 'blank', 'unknown']) warm.add(makeShell(t));
    warm.add(makeMoneyRig(T)); // (70차) 마지막 승리의 돈가방도 미리 (나타날 때 멈칫하지 않게)
    this.scene.add(warm);
    const hidden = [];
    this.scene.traverse((o) => {
      if (!o.visible) {
        hidden.push(o);
        o.visible = true;
      }
    });
    const prevRT = r.getRenderTarget();
    if (this.retro && this.post) r.setRenderTarget(this.post.rt);
    try {
      if (this.hall) {
        // 복도가 없는 게임 중 조명 구성으로 한 번
        this.scene.remove(this.hall.group);
        r.compile(this.scene, this.camera);
        this.scene.add(this.hall.group);
      }
      // 지금 구성(복도 포함)으로 한 번 — 화면 밖에 있는 게임 방 물체까지
      r.compile(this.scene, this.camera);
      // (57차 사용자: 문 열 때·복도 걸을 때·게임 방 들어갈 때 렉) 셰이더만이 아니라 그림(텍스처)·모양(정점)도 처음 화면에 나올 때
      // 그래픽 카드로 올라가느라 멈췄다 → 화면이 검을 때 모든 물체를 한 번 작은 그림판에 그려서 전부 미리 올려 둔다 (그림자 지도 포함)
      const tiny = (this._warmRT ??= new THREE.WebGLRenderTarget(64, 64));
      const culled = [];
      this.scene.traverse((o) => {
        if ((o.isMesh || o.isSprite || o.isLine || o.isPoints) && o.frustumCulled) {
          culled.push(o);
          o.frustumCulled = false;
        }
      });
      r.setRenderTarget(tiny);
      r.render(this.scene, this.camera);
      for (const o of culled) o.frustumCulled = true;
    } catch (e) {
      console.warn('precompile', e);
    }
    r.setRenderTarget(prevRT);
    for (const o of hidden) o.visible = false;
    this.scene.remove(warm);
    // 셰이더 연결이 다 끝날 때까지 기다린다 (부르는 쪽이 화면이 검은 동안 await)
    return r.compileAsync ? r.compileAsync(this.scene, this.camera).catch(() => {}) : Promise.resolve();
  }
  /** (48차) 화면에서 obj 를 누를 때까지 기다린다. 2.5초가 지나면 hintSt.hint 가 서서히 1 (문손잡이가 은은히 빛남) */
  _tapOn(obj, hintSt) {
    return new Promise((resolve) => {
      const rc = new THREE.Raycaster();
      rc.layers.enableAll(); // (76차) 합쳐진 문 부품도 눌리게
      let down = null;
      let alive = true;
      const t0 = performance.now();
      const hintLoop = () => {
        if (!alive) return;
        if (hintSt) hintSt.hint = Math.max(0, Math.min(1, (performance.now() - t0 - 2500) / 1500));
        requestAnimationFrame(hintLoop);
      };
      hintLoop();
      const onDown = (ev) => (down = { x: ev.clientX, y: ev.clientY });
      const onUp = (ev) => {
        if (!down || Math.hypot(ev.clientX - down.x, ev.clientY - down.y) > 14) return;
        down = null;
        const ndc = this.ndcAt(ev.clientX, ev.clientY);
        rc.setFromCamera(ndc, this.camera);
        if (!rc.intersectObject(obj, true).length) return;
        alive = false;
        if (hintSt) hintSt.hint = 0;
        this.canvas.removeEventListener('pointerdown', onDown);
        this.canvas.removeEventListener('pointerup', onUp);
        resolve();
      };
      this.canvas.addEventListener('pointerdown', onDown);
      this.canvas.addEventListener('pointerup', onUp);
    });
  }

  /** (81차 하드모드) 목록 [{id, obj}] 중 하나를 누를 때까지 기다린다 → 누른 것의 id (문과 약병 둘 다 눌릴 때) */
  _tapAny(list) {
    return new Promise((resolve) => {
      const rc = new THREE.Raycaster();
      rc.layers.enableAll();
      let down = null;
      const onDown = (ev) => (down = { x: ev.clientX, y: ev.clientY });
      const onUp = (ev) => {
        if (!down || Math.hypot(ev.clientX - down.x, ev.clientY - down.y) > 14) return;
        down = null;
        const ndc = this.ndcAt(ev.clientX, ev.clientY);
        rc.setFromCamera(ndc, this.camera);
        // 가장 가까이 맞은 것
        let best = null;
        for (const it of list) {
          const hit = rc.intersectObject(it.obj, true)[0];
          if (hit && (!best || hit.distance < best.d)) best = { id: it.id, d: hit.distance };
        }
        if (!best) return;
        this.canvas.removeEventListener('pointerdown', onDown);
        this.canvas.removeEventListener('pointerup', onUp);
        resolve(best.id);
      };
      this.canvas.addEventListener('pointerdown', onDown);
      this.canvas.addEventListener('pointerup', onUp);
    });
  }

  /**
   * (81차 하드모드) 약병을 눌렀을 때: 카메라가 부드럽게 병 가까이로 → 비스듬히 세운 약병이 가운데 위에서 천천히 돈다 → ask()(HUD 의 [먹는다]/[내려놓는다])
   * 돌려주는 값: 'put'(내려놓음 — 처음 시점으로 돌아옴) | 'eat'(삼킴 — 암전까지 연출하고 돌려줌)
   */
  async _pillScene(sound, ask) {
    const H = this.hall;
    const pill = H.pill.group;
    H.st.pillShine = 0;
    H.st.shine = 0;
    const wp = pill.getWorldPosition(new THREE.Vector3());
    const from = { pos: this.camPos.clone(), look: this.camLook.clone() };
    const dir = from.pos.clone().sub(wp).setY(0).normalize();
    const pos = wp.clone().addScaledVector(dir, 0.72).add(V(0, 0.3, 0));
    const look = wp.clone().add(V(0, 0.07, 0));
    pill.visible = false;
    // 카메라에 붙은 약병 (비스듬히, 가운데 위) — 자기만의 재질이라 원래 병의 빛 표시와 섞이지 않는다
    const disp = pill.clone(true);
    disp.visible = true;
    disp.position.set(0, 0, 0);
    disp.rotation.set(0, 0, 0);
    disp.scale.setScalar(2.3);
    const dispMats = [];
    disp.traverse((o) => {
      o.layers.set(0); // (83차) 혹시 합치기로 숨김 층에 있던 부품도 보이게
      if (!o.isMesh) return;
      o.material = o.material.clone();
      o.material.emissive = new THREE.Color(0x9a6a2a);
      o.material.emissiveIntensity = 0.32;
      dispMats.push(o.material);
    });
    const spin = new THREE.Group();
    spin.add(disp);
    const holder = new THREE.Group();
    holder.add(spin);
    this.camera.add(holder);
    holder.userData.spin = spin;
    holder.userData.disp = disp;
    holder.userData.mats = dispMats;
    // (84차 사용자) 확대된 약통은 화면 가운데에서 생기지 않고, 세면대에 놓인 그 자리·크기·방향에서 출발해 가운데 위로 날아오며 커진다.
    //  카메라가 움직이는 동안에도 출발점은 매 프레임 "지금 카메라에서 본 진짜 병 자리"로 다시 잰다
    const camQ = new THREE.Quaternion();
    const pq = pill.getWorldQuaternion(new THREE.Quaternion());
    const s0 = pill.getWorldScale(new THREE.Vector3()).x / 2.3;
    const P1 = new THREE.Vector3(0, 0.085, -0.56);
    const Q1 = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.16, 0, 0.34));
    const placeAt = (k) => {
      this.camera.updateMatrixWorld();
      const p = this.camera.worldToLocal(wp.clone());
      this.camera.getWorldQuaternion(camQ);
      const q = camQ.invert().multiply(pq);
      holder.position.lerpVectors(p, P1, k);
      holder.quaternion.slerpQuaternions(q, Q1, k);
      holder.scale.setScalar(s0 + (1 - s0) * k);
    };
    placeAt(0);
    // (81차 사용자) 시점이 다 옮겨질 때 약통도 같이 다 커지게 — 같은 시간·같은 속도 곡선
    await Promise.all([this.cameraTo({ pos, look }, 1500, ease.inOut), animate(1500, (k) => placeAt(k), ease.inOut)]);
    this.pillDisp = holder; // 다 온 뒤부터 천천히 돈다
    const ans = await ask();
    if (ans === 'put') {
      // 내려놓기: 도는 것을 멈추고 똑바로 돌려 세운 뒤, 세면대의 제자리로 날아가며 원래 크기로
      this.pillDisp = null;
      const sy0 = spin.rotation.y;
      const sy1 = Math.round(sy0 / (Math.PI * 2)) * Math.PI * 2;
      await Promise.all([
        animate(1100, (k) => {
          placeAt(1 - k);
          spin.rotation.y = sy0 + (sy1 - sy0) * Math.min(1, k * 1.4);
        }, ease.inOut),
        this.cameraTo(from, 1100, ease.inOut),
      ]);
      this.camera.remove(holder);
      this.pillDisp = null;
      for (const m of dispMats) m.dispose();
      pill.visible = true;
      H.st.pillShine = 1;
      H.st.shine = 1;
      H.st.age = 6; // 표시는 바로 다시 보이게
      return 'put';
    }
    await this._pillEat(sound, holder);
    return 'eat';
  }

  /** 삼키는 장면: 병이 가운데로 → 뚜껑이 열리고 병은 왼쪽 아래로 내려가 사라짐 → 빨간 캡슐 하나 → 입으로 → 시점이 위로 젖혀지며 뒤로 넘어가 암전 */
  async _pillEat(sound, holder) {
    const spin = holder.userData.spin;
    const disp = holder.userData.disp;
    const cap = disp.getObjectByName('cap');
    // 1) 가운데로, 똑바로 세워지며 (회전은 멈춘다)
    const r0 = holder.rotation.z;
    const x0 = holder.position.y;
    const spin0 = spin.rotation.y;
    this.pillDisp = null; // 회전 멈춤
    await animate(520, (k) => {
      holder.rotation.z = r0 * (1 - k);
      holder.rotation.x = 0.16 * (1 - k);
      holder.position.y = x0 + (0.0 - x0) * k;
      spin.rotation.y = spin0 + (Math.round(spin0 / (Math.PI * 2)) * Math.PI * 2 - spin0) * k;
    }, ease.inOut);
    // 2) 뚜껑이 열린다
    sound?.clack?.();
    const c0 = cap ? cap.position.clone() : null;
    if (cap) {
      await animate(420, (k) => {
        // (87차 사용자) 뚜껑은 왼쪽으로 젖혀 열림 — 가운데로 솟는 캡슐과 겹치지 않게 (병과 함께 왼쪽 아래로 빠짐)
        cap.position.set(c0.x - 0.07 * k, c0.y + 0.035 * k, c0.z);
        cap.rotation.z = 1.15 * k;
      }, ease.out);
    }
    // 3) 병이 기울며 왼쪽 아래로 내려가 사라지고, 입구에서 빨간·파란 캡슐 하나가 올라와 가운데에 선다
    //    (캡슐은 병 입구 위에서 시작해 병을 뚫지 않는다. 한쪽이 미세하게 커서 다른 쪽이 그 안으로 들어간 실제 캡슐 모양)
    // (82차 사용자) 조금 더 길고 디테일한 캡슐 (models.js makeCapsule: 빨간 뚜껑이 파란 몸통 위에 끼워짐, 잠금 홈, 각인, 반들거리는 겉면)
    const capsule = makeCapsule();
    capsule.scale.setScalar(1.7);
    const bottleTop = 0.125; // 병 입구 위쪽 (holder 기준)
    capsule.position.set(0, bottleTop, 0);
    capsule.scale.setScalar(0.3);
    holder.add(capsule);
    const sp0 = spin.position.clone();
    const mats = holder.userData.mats;
    for (const m of mats) m.transparent = true;
    await Promise.all([
      animate(950, (k) => {
        spin.position.set(sp0.x - 0.34 * k, sp0.y - 0.36 * k, sp0.z + 0.04 * k);
        spin.scale.setScalar(1 - 0.55 * k);
        spin.rotation.z = 0.5 * k;
        for (const m of mats) m.opacity = 1 - Math.max(0, (k - 0.55) / 0.45);
      }, ease.in),
      animate(850, (k) => {
        // 입구에서 솟아올라(커지며) 위로 살짝 떴다가 가운데로 내려앉는다
        const up = Math.sin(Math.min(1, k * 1.25) * Math.PI * 0.5);
        const y = bottleTop + 0.05 * up - (bottleTop + 0.05 * up - 0.0) * Math.max(0, (k - 0.35) / 0.65) ** 1.6;
        capsule.position.set(0, y, 0);
        capsule.scale.setScalar(0.3 + 1.4 * Math.min(1, k * 2.2));
        capsule.rotation.z = 0.5 * (1 - k);
      }, ease.inOut),
    ]);
    spin.visible = false;
    await wait(650);
    // 4) (84차 사용자) 입에 넣는 연출을 더: 캡슐이 내 쪽으로 돌아서며 입(화면 아래 가운데)으로 다가오고, 고개를 살짝 숙여 받는다 →
    //    쏙 들어가면 꿀꺽 삼키며 고개가 까딱 → 1초 뒤 시점이 위로 젖혀지며 뒤로 넘어가고 어두워진다
    const look0 = this.camLook.clone();
    const pos0 = this.camPos.clone();
    const roll0 = this.roll;
    const cp0 = capsule.position.clone();
    const rz0 = capsule.rotation.z;
    await animate(750, (k) => {
      capsule.position.set(cp0.x + 0.015 * Math.sin(k * Math.PI), cp0.y - 0.2 * k, cp0.z + 0.3 * k);
      capsule.rotation.set(0.45 * k, 1.2 * k, rz0 * (1 - k) + 0.25 * k);
      capsule.scale.setScalar(1.7 - 0.25 * k);
      this.camLook.set(look0.x, look0.y - 0.14 * k, look0.z);
      this.roll = roll0 - 0.05 * Math.sin(k * Math.PI * 0.5);
    }, ease.inOut);
    const cp1 = capsule.position.clone();
    await animate(300, (k) => {
      capsule.position.set(cp1.x, cp1.y - 0.3 * k, cp1.z + 0.1 * k);
      capsule.rotation.x = 0.45 + 0.6 * k;
      this.camLook.set(look0.x, look0.y - 0.14 + 0.06 * k, look0.z);
      this.roll = roll0 - 0.05 + 0.05 * k;
    }, ease.in);
    capsule.visible = false;
    sound?.clack?.();
    await wait(260);
    sound?.gulpOne?.();
    // 꿀꺽: 고개가 아래로 까딱했다 돌아온다
    const lk = this.camLook.clone();
    await animate(420, (k) => this.camLook.set(lk.x, lk.y - 0.06 * Math.sin(k * Math.PI), lk.z), ease.inOut);
    await wait(320); // 입에 넣은 뒤 약 1초(0.26+0.42+0.32) 뒤에 쓰러진다
    const look1 = this.camLook.clone();
    const dark = (async () => {
      await wait(700);
      await this.fade(1, 800);
    })();
    await animate(1500, (k) => {
      const back = k * k;
      this.camLook.set(look1.x, look1.y + 1.7 * back, look1.z - 0.4 * back);
      this.camPos.set(pos0.x, pos0.y - 0.16 * back, pos0.z + 0.22 * back);
      this.roll = roll0 + 0.5 * back;
    }, ease.linear);
    await dark;
    this.camera.remove(holder);
    for (const m of mats) m.dispose();
    capsule.traverse((o) => o.material?.dispose?.());
    this.roll = 0;
  }

  /** 하드모드로 다시 시작: (검은 화면에서) 지저분한 화장실을 지우고 깨끗한 화장실 + 붉은 복도를 만들어 처음 시점으로 */
  async _hardReset(sound) {
    this.fx.loading.classList.add('on');
    this.bob.set(0, 0, 0);
    this.roll = 0;
    sound?.setMood('bath');
    this.dropHall();
    this.hall = buildHall(this.scene, DOOR_Z, { clean: true, hard: true });
    this.hall.hard = true;
    this.hall.st.age = 0;
    this._hallT = 0;
    this.dealer.userData.setHard?.(true); // 딜러는 하회탈을 쓴다
    await this.precompile(); // 화면이 검은 동안 새 화장실·복도를 전부 미리 그려 둔다
    const I = this.hall.info;
    this.camPos.copy(I.start);
    this.camLook.copy(I.startLook);
    this.snapCam();
    this.hall.bathDoor.userData.hinge.rotation.y = 0;
    await wait(400);
    await this.fade(0, 900);
  }

  // ───────── 입장 연출 (48차): 화장실 → 문을 눌러 나감 → 2층 복도 → 게임 방 문을 박차고 → 걸어와서 → 앉는다 ─────────
  async intro(sound, { ask = null } = {}) {
    const hinge = this.door.userData.hinge;
    hinge.rotation.y = 0;
    this.hideDealer();
    await this.precompile();
    let hardMode = false; // (81차) 화장실 세면대의 알약을 삼키면 하드모드
    let H = this.hall;
    if (!H) {
      this.camPos.set(0, 1.62, DOOR_Z + 1.5);
      this.camLook.set(0, 1.45, DOOR_Z);
      await this.fade(0, 900);
      await wait(400);
    } else {
      // (49차, 사용자 사진 `스샷모음/오프닝`) 화장실 오른쪽 구석에서 대각선 왼쪽(세면대·깨진 거울·기계) — 앞 벽 오른쪽에 문
      let I = H.info;
      let bh = H.bathDoor.userData.hinge;
      bh.rotation.y = 0;
      sound.setMood('bath'); // 화장실 안: 클럽 음악이 벽 두 겹 너머로 아주 먹먹하게
      this.camPos.copy(I.start);
      this.camLook.copy(I.startLook);
      this.snapCam();
      H.st.age = 0; // 문 반짝임·화살표는 화장실이 보인 뒤 5초부터
      await this.fade(0, 380); // (58차) 준비가 끝나면 화면이 빠르게 켜짐
      // 문 전체가 살짝 반짝반짝 (누를 수 있는 것) — 세면대의 약병도 같은 표시 (누르면 하드모드 선택)
      for (;;) {
        const pick = H.pill && ask ? await this._tapAny([{ id: 'door', obj: H.bathDoor }, { id: 'pill', obj: H.pill.hit }]) : (await this._tapOn(H.bathDoor), 'door');
        if (pick === 'door') break;
        const ans = await this._pillScene(sound, ask);
        if (ans === 'eat') {
          hardMode = true;
          await this._hardReset(sound);
          H = this.hall;
          I = H.info; // (81차) 새로 만든 화장실의 문·자리를 쓴다 (예전 문을 열어서 문을 뚫고 지나가던 것)
          bh = H.bathDoor.userData.hinge;
          await this._tapOn(H.bathDoor); // 깨끗한 화장실: 문만 누를 수 있다
          break;
        }
      }
      H.st.shine = 0;
      const walkBob = (phase, w) => {
        this.bob.y = -Math.abs(Math.sin(phase * Math.PI)) * 0.03 * w;
        this.bob.x = Math.sin(phase * Math.PI) * 0.01 * w;
        this.roll = Math.sin(phase * Math.PI) * 0.018 * w;
      };
      const stepper = () => {
        let last = 0;
        return (phase) => {
          const st = Math.floor(phase + 0.5);
          if (st !== last) {
            last = st;
            sound.footstep();
          }
        };
      };
      // 1) 문으로 걸어가며 고개를 문 쪽으로
      {
        const p0 = this.camPos.clone();
        const l0 = this.camLook.clone();
        const dl = V(0, 1.42, I.bathZ - 1);
        const step = stepper();
        await animate(1300, (k, raw) => {
          this.camPos.lerpVectors(p0, I.doorAt, k);
          this.camLook.lerpVectors(l0, dl, Math.min(1, k * 1.25));
          const ph = raw * 3.2;
          walkBob(ph, Math.sin(raw * Math.PI));
          if (raw > 0.05 && raw < 0.95) step(ph);
        }, ease.inOut);
      }
      // 2) 밀어 연다 → 먹먹함이 걷힘 → 문턱으로 한 걸음, 시선은 사진 구도(통로를 따라 살짝 오른쪽)
      sound.creak();
      if (sound.clack) sound.clack();
      sound.setMood('hall');
      animate(700, (t) => (bh.rotation.y = -1.75 * t), ease.out);
      {
        const p1 = this.camPos.clone();
        const l1 = this.camLook.clone();
        const thr = V(-0.06, 1.6, I.bathZ - 0.3);
        await animate(900, (k, raw) => {
          this.camPos.lerpVectors(p1, thr, k);
          this.camLook.lerpVectors(l1, I.outLook, k);
          walkBob(raw * 2, Math.sin(raw * Math.PI) * 0.7);
        }, ease.inOut);
      }
      this.bob.set(0, 0, 0);
      this.roll = 0;
      await wait(450);
      // 3) 긴 통로를 걷는다 — 잠깐 걷다가 오른쪽(난간 너머 어둠·철골·푸른 불빛)을 보고 다시 앞 → 게임 방 문 앞
      {
        const p2 = this.camPos.clone();
        const end = V(-0.3, 1.6, I.doorZ + 1.15);
        const l2 = this.camLook.clone();
        const fwd = V(-0.08, 1.45, I.doorZ);
        const sm = (a, b2, x) => {
          const u = Math.max(0, Math.min(1, (x - a) / (b2 - a)));
          return u * u * (3 - 2 * u);
        };
        const look = new THREE.Vector3();
        const right = new THREE.Vector3();
        const A = 0.08;
        const DUR = 8600;
        const STEPS = 17;
        const step = stepper();
        await animate(DUR, (k, raw) => {
          const s = raw < A ? (raw * raw) / (2 * A) / (1 - A / 2) : (raw - A / 2) / (1 - A / 2);
          this.camPos.lerpVectors(p2, end, Math.min(1, s));
          look.lerpVectors(l2, fwd, sm(0.0, 0.12, s));
          right.set(this.camPos.x + 3.2, -0.2, this.camPos.z - 1.2); // 난간 너머 맞은편 4·3·2층과 아래서 번쩍이는 빛
          look.lerp(right, sm(0.16, 0.27, s) * (1 - sm(0.54, 0.67, s)) * 0.85); // (50차) 난간 너머를 30% 더 오래
          this.camLook.copy(look);
          const ph = s * STEPS;
          walkBob(ph, Math.min(1, raw * 8));
          if (raw > 0.02) step(ph);
        }, ease.linear);
      }
    }
    // 걸어가면서 문을 박차고, 멈추지 않고 그대로 안으로 들어간다
    const start = this.camPos.clone();
    const end = V(0.0, 1.45, 1.38);
    const lookStart = this.camLook.clone();
    const lookEnd = V(0, 1.0, -0.6);
    const KICK = 0.3; // (49차, GIF) 걸음 중 문을 차는 순간 (전체 진행의 비율)
    let kicked = false;
    let entered = false;
    let lastStep = -1;
    await animate(
      1900,
      (k, raw) => {
        // 문까지는 걸음 그대로, 차고 나면 빨려 들어가듯 빠르게 테이블 앞으로
        const u = raw < KICK ? raw * 0.45 : 0.45 * KICK + (1 - 0.45 * KICK) * (1 - Math.pow(1 - (raw - KICK) / (1 - KICK), 2.2));
        this.camPos.lerpVectors(start, end, u);
        this.camLook.lerpVectors(lookStart, lookEnd, Math.min(1, Math.max(0, (raw - KICK + 0.05) / 0.4)));
        const phase = raw * 5;
        this.bob.y = -Math.abs(Math.sin(phase * Math.PI)) * 0.035;
        this.bob.x = Math.sin(phase * Math.PI) * 0.012;
        // (17차 사용자, GIF) 걸을 때 화면도 걸음마다 좌우로 살짝 기운다 (고개 흔들림)
        this.roll = Math.sin(phase * Math.PI) * 0.022 * Math.min(1, raw * 6) * Math.min(1, (1 - raw) * 8);
        // 차는 순간: 몸이 앞으로 확 실렸다가 돌아온다
        const kk = (raw - KICK + 0.05) / 0.12;
        this.bob.z = kk > 0 && kk < 1 ? -Math.sin(kk * Math.PI) * 0.12 : 0;
        if (!kicked && raw >= KICK && this.hall) this.hall.st.roomMode = true; // (60차) 문을 차는 순간부터 복도 조명은 게임 방을 비추지 않게
        if (!kicked && raw >= KICK) {
          kicked = true;
          sound.doorKick();
          this.shake(0.07);
          this.spawnBits(V(0, 1.2, DOOR_Z - 0.1), { count: 30, color: 0x6a5a4a, size: 0.015, speed: 1.4, gravity: 0.6 });
          animate(220, (t) => (hinge.rotation.y = -1.85 * t), ease.out).then(() => animate(300, (t) => (hinge.rotation.y = -1.85 + 0.25 * t)));
        }
        const step = Math.floor(phase + 0.5);
        if (step !== lastStep && raw < 0.98) {
          lastStep = step;
          if (Math.abs(raw - KICK) > 0.04) sound.footstep();
        }
        // (48차) 방 안으로 들어서면 음악은 다시 벽 너머로 먹먹하게
        if (!entered && raw > 0.42) {
          entered = true;
          sound.setMood('normal');
        }
      },
      ease.linear,
    );
    this.bob.set(0, 0, 0);
    this.roll = 0;
    // 앉는다 (49차 GIF: 들어서자마자 곧 앉음) — 앉는 그때 딜러도 거의 같이 어둠에서 나온다 (손 먼저 → 얼굴)
    sound.creak();
    const sit = this.view('sit');
    const sitting = this.cameraTo({ pos: sit.pos.clone().add(V(0, -0.05, 0)), look: sit.look }, 480, ease.inOut).then(() => this.cameraTo(sit, 220, ease.out));
    await wait(150);
    sound.drone();
    this.gazeAtPlayer();
    await Promise.all([sitting, this.dealerReturn(1900, sound, { threat: false })]);
    this.dropHall();
    await wait(400);
    return hardMode ? 'hard' : 'normal';
  }

  /** 새 게임: 모든 연출 상태 초기화 */
  /** (70차 사용자) 3라운드까지 이겼을 때: 딜러 쪽 어둠에서 닫힌 돈가방을 얹은 판이 기계 팔에 받쳐 위잉 내 앞까지 →
   *  멈추며 살짝 내려앉고 → 걸쇠 철컥 철컥 → 뚜껑이 열리며 돈다발이 가득 → 시선이 가방 안을 내려다본다 */
  async victoryMoney(sound) {
    const rig = makeMoneyRig(T);
    const u = rig.userData;
    this.add(rig);
    const Y0 = T + 0.17; // 테이블 위 물건(총·아이템) 위로 지나가는 높이
    const Y1 = T + 0.075; // 내 앞에 멈춰 내려앉은 높이
    const Z0 = -1.35;
    const Z1 = 0.36;
    u.setReach(Z0, Y0);
    await this.cameraTo({ pos: V(0, 1.36, 1.1), look: V(0, 0.9, -0.2) }, 700, ease.inOut);
    const MS = 4800; // (80차 사용자) 50% 더 느리게 3.2 → 4.8초
    sound?.servo?.(MS / 1000 + 0.2);
    await animate(
      MS,
      (k) => {
        // 출발은 천천히, 끝에서 부드럽게 멈춤 + 모터 진동 같은 미세한 떨림
        const z = Z0 + (Z1 - Z0) * k;
        const jit = Math.sin(k * 210) * 0.0009 * (1 - k);
        u.setReach(z, Y0 + jit);
        u.plate.rotation.z = Math.sin(k * 37) * 0.003 * (1 - k);
      },
      ease.inOut,
    );
    // 시선이 가방을 내려다보며 다가감 + 판이 살짝 내려앉음
    const look = V(0, Y1 + 0.05, Z1 - 0.02);
    this.cameraTo({ pos: V(0, 1.3, Z1 + 0.5), look }, 900, ease.inOut);
    await animate(450, (k) => u.setReach(Z1, Y0 + (Y1 - Y0) * k), ease.out);
    sound?.thud?.();
    await wait(450);
    // 철컥 철컥 (걸쇠 둘)
    for (let i = 0; i < 2; i++) {
      const l = u.latches[i];
      sound?.latch?.();
      await animate(90, (k) => (l.rotation.x = -1.1 * k), ease.out);
      await wait(160);
    }
    await wait(250);
    // 뚜껑이 먼 쪽으로 젖혀지며 열림 (처음엔 살짝 들리다가 쭉)
    sound?.clank?.();
    await animate(900, (k) => u.setOpen(k), (t) => (t < 0.15 ? t * 0.6 : 0.09 + (t - 0.15) * (0.91 / 0.85)) ** 0.85);
    await this.cameraTo({ pos: V(0, 1.24, Z1 + 0.36), look: V(0, Y1 + 0.03, Z1 - 0.03) }, 1400, ease.inOut);
    await wait(1200);
  }
  resetAll({ keepDealer = false } = {}) {
    for (const o of [...this.temps]) this.remove(o);
    this.holdSways.clear();
    this.grips.clear();
    this._selfLive = null;
    this._pumpLookT = this._pumpLook = this._pumpLookV = 0;
    this._pumpBody = this._pumpBodyV = 0;
    this.handDrift = this._driftNow = 0;
    this.follow(null);
    this._kickT = this.kick = 0;
    this.hidePaddles(0);
    this.renderer.toneMappingExposure = 1.1;
    this.headTilt = 0;
    this.headYaw = 0;
    this.drawer.userData.open = 0;
    this.drawer.position.copy(this._drawerHome);
    for (const c of [...this.drawer.children]) if (c.userData.itemId) this.drawer.remove(c);
    for (const r of Object.values(this.table.rects)) {
      r.lid.position.copy(r.home);
      r.lid.visible = true;
    }
    for (const q of this.particles) this.scene.remove(q.mesh);
    this.particles = [];
    this.clearShells();
    this.clearStuck();
    this.clearHighlights();
    this.clearSlots();
    this.gun.visible = true;
    this.gunToRest();
    this.cutPiece = null;
    this.setCut(false);
    this.chamberShow(null);
    this.gun.userData.pump.position.z = -0.22;
    this.gloveFollow = null;
    this.handPose = { r: null, l: null };
    const home = this.view('base');
    this.camPos.copy(home.pos);
    this.camLook.copy(home.look);
    this.bob.set(0, 0, 0);
    this.camDirect = false;
    this.roll = 0;
    this.zoom = 1;
    this._blur = 0;
    this.canvas.style.filter = '';
    this.fx.flash.style.opacity = '0';
    this.dealerCuffed = false;
    this.resetDealerPose();
    if (!keepDealer) this.hideDealer();
    this.table.showLabels(false);
    this.vignette(null);
  }
  clearStuck() {
    for (const m of this.stuck) this.scene.remove(m);
    this.stuck = [];
  }
  /** (86차 사용자) 테이블에 꽂힌 돋보기만 작아지며 사라진다 (본 탄이 총에서 나갈 때 / 돋보기를 또 쓸 때 — 두 개가 겹쳐 꽂히지 않게) */
  async shrinkStuck(ms = 260) {
    if (!this.stuck.length) return;
    const cut = this.cutPiece;
    this.cutPiece = null;
    const p = this.shrinkLeftovers(ms, { shells: false }); // 대상 목록은 부르는 즉시 정해진다
    this.cutPiece = cut;
    await p;
  }
  /** 테이블에 남은 것(꽂힌 돋보기·탄피·잘린 총열 조각)이 있나 */
  hasLeftovers() {
    return this.stuck.length > 0 || this.shells.length > 0 || !!this.cutPiece || this.particles.some((p) => p.settle);
  }
  /**
   * (79차 사용자) 테이블에 남은 것을 순식간에 없애지 않고, 아주 빠르게 작아지며 사라지게 한다 (아이템 판을 갈기 전 등).
   * 각 물건은 자기 모양의 가운데를 향해 줄어든다(가속하며 0 까지).
   */
  async shrinkLeftovers(ms = 240, { shells = true } = {}) {
    const objs = [...this.stuck, ...(shells ? this.shells : [])];
    for (let i = this.particles.length - 1; i >= 0; i--)
      if (shells && this.particles[i].settle) {
        objs.push(this.particles[i].mesh);
        this.particles.splice(i, 1);
      }
    if (this.cutPiece) objs.push(this.cutPiece);
    this.stuck = [];
    if (shells) this.shells = [];
    this.cutPiece = null;
    const list = [...new Set(objs)].filter((o) => o.parent);
    if (!list.length) return;
    const box = new THREE.Box3();
    const items = list.map((o) => {
      o.updateMatrixWorld(true);
      const c = box.setFromObject(o).getCenter(new THREE.Vector3());
      o.parent.worldToLocal(c);
      return { o, c, p0: o.position.clone(), s0: o.scale.clone() };
    });
    await animate(ms, (k) => {
      const f = Math.max(0, 1 - k * k); // 처음엔 살짝, 끝으로 갈수록 빨리
      for (const it of items) {
        it.o.position.copy(it.c).addScaledVector(it.p0.clone().sub(it.c), f);
        it.o.scale.copy(it.s0).multiplyScalar(Math.max(1e-4, f));
      }
    });
    for (const it of items) this.remove(it.o);
  }
}
