// ───────── (48·49차) 입장 전 공간: 화장실 → 4층 통로 → 게임 방 문 ─────────
// 사용자 설명(2026-11-17): 시작하면 화장실 안(배경음이 벽 너머로 먹먹하게). 반짝이는 문을 누르면 열고 나간다 → 먹먹함이 사라짐.
// 밖은 클럽 4층의 생각보다 긴 일자 통로: 왼쪽 벽, 오른쪽 난간, 난간 너머는 어둠 속 철골·아래층 통로 + 푸른 클럽 불빛만 번쩍번쩍.
// 게임 방 문 옆 난간에 팔을 걸치고 담배를 피우는 사람(일반 모드, 항상 같은 연출). 한 번 지나가면 쓰지 않으니 통째로 없앤다(dispose).
// 모양·그림은 우리 디자인 (다른 게임 장면을 따라 그리지 않음).
import * as THREE from 'three';
import { makeDoor, makePillBottle } from './models.js';
import { withGrit } from './grit.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);


function canvasTex(w, h, draw, repeat = [1, 1]) {
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  const c = cv.getContext('2d');
  draw(c, w, h);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(...repeat);
  t.magFilter = THREE.NearestFilter;
  return t;
}
const rnd = (() => {
  let s = 4242;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
})();

function concreteTex(base, rep) {
  return canvasTex(128, 128, (c, w, h) => {
    c.fillStyle = base;
    c.fillRect(0, 0, w, h);
    for (let i = 0; i < 2200; i++) {
      c.fillStyle = rnd() < 0.5 ? `rgba(0,0,0,${rnd() * 0.22})` : `rgba(255,255,255,${rnd() * 0.05})`;
      c.fillRect(rnd() * w, rnd() * h, 1 + rnd() * 2, 1 + rnd() * 2);
    }
    for (let i = 0; i < 6; i++) {
      c.fillStyle = `rgba(0,0,0,${0.08 + rnd() * 0.1})`;
      c.beginPath();
      c.ellipse(rnd() * w, rnd() * h, 6 + rnd() * 20, 4 + rnd() * 12, rnd() * 3, 0, 7);
      c.fill();
    }
  }, rep);
}
function softDot() {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 64;
  const c = cv.getContext('2d');
  const g = c.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,0.9)');
  g.addColorStop(0.5, 'rgba(255,255,255,0.35)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  c.fillStyle = g;
  c.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(cv);
}

/** 두 점 사이에 원기둥(팔·다리)을 놓는다 */
function limb(mesh, a, b) {
  const d = b.clone().sub(a);
  mesh.position.copy(a).addScaledVector(d, 0.5);
  mesh.scale.set(1, d.length(), 1);
  mesh.quaternion.setFromUnitVectors(V(0, 1, 0), d.normalize());
}

/**
 * (58차 사용자) 난간에 두 팔을 걸치고 담배 피우는 "사람" — 괴물이 아니라 실제 사람처럼 부드럽게.
 * 짧은 머리·사람 얼굴(코·귀·눈썹·반쯤 감은 눈·입), 목 뒤로 젖힌 후드, 점퍼, 청바지, 운동화.
 * 굵기가 이어지는 팔다리(가늘어지는 원기둥 + 관절 구), 손(손바닥 + 엄지 + 모은 손가락), 몸통은 회전체(가슴·허리 굴곡).
 * 원점 = 발 사이 바닥, 난간 쪽이 +x. 아래팔은 난간 손잡이 위에 얹힌다.
 */
/**
 * (62차 사용자 참고 그림 — 모양만) 머리에 쓴 넉넉한 후드 한 장의 곡면 (머리 기준 좌표: +x 얼굴, y 위, z 옆).
 * 위쪽은 머리보다 한참 큰 둥근 천(뒤 위가 살짝 뾰족하게 솟음), 얼굴 앞은 크게 트이고 테두리가 앞으로 살짝 말려 나옴,
 * 아래쪽은 목을 감싸며 어깨 쪽으로 넓게 퍼져 몸통 속으로 들어감 — 앞쪽 두 자락은 목 아래에서 V 자로 모인다.
 * k = 크기 배율(안쪽 그늘 면은 조금 작게), 돌려주는 것 = { geo, edge(테두리 곡선 점들) }
 */
/**
 * (63차) 옷 주름: 회전체/원기둥 모양의 각 점을 축(y)에서 바깥으로 fn(각도, y) 만큼 밀어 낸다.
 * 각도 주파수는 정수만 써서 이음매(0 = 2π)가 맞물리고, 이음매 법선도 평균해 선이 보이지 않게 한다.
 */
function radialWrinkle(geo, fn) {
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const y = p.getY(i);
    const z = p.getZ(i);
    const r = Math.hypot(x, z);
    if (r < 1e-6) continue;
    const s = (r + fn(Math.atan2(x, z), y, r)) / r;
    p.setX(i, x * s);
    p.setZ(i, z * s);
  }
  geo.computeVertexNormals();
  smoothSeams(geo);
  return geo;
}

/** 같은 자리에 겹친 점(이음매)들의 법선을 평균 — 매끈하게 이어 보이게 */
function smoothSeams(geo) {
  const p = geo.attributes.position;
  const n = geo.attributes.normal;
  const groups = new Map();
  for (let i = 0; i < p.count; i++) {
    const key = `${Math.round(p.getX(i) * 1e5)},${Math.round(p.getY(i) * 1e5)},${Math.round(p.getZ(i) * 1e5)}`;
    const a = groups.get(key);
    if (a) a.push(i);
    else groups.set(key, [i]);
  }
  const v = new THREE.Vector3();
  for (const a of groups.values()) {
    if (a.length < 2) continue;
    v.set(0, 0, 0);
    for (const i of a) v.x += n.getX(i), v.y += n.getY(i), v.z += n.getZ(i);
    v.normalize();
    for (const i of a) n.setXYZ(i, v.x, v.y, v.z);
  }
}

const bump = (x, c, w) => Math.exp(-((x - c) ** 2) / (w * w));
const sstep = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/**
 * (63차) 주름진 소매 한 토막 (limb 로 놓는 원기둥: y -0.5 = 시작, +0.5 = 끝).
 * bend = 팔꿈치 쪽 끝(+1 / -1): 접히는 안쪽에 몰리는 짧은 주름, bunch = 손목 쪽(+0.5)에 천이 쌓여 생기는 고리 주름, 길게 흐르는 큰 주름.
 */
function sleeveGeo(ra, rb, { bend = 0, bunch = false, seed = 0 } = {}) {
  const geo = new THREE.CylinderGeometry(rb, ra, 1, 28, 26, true);
  return radialWrinkle(geo, (th, y) => {
    let d = 0.0028 * Math.sin(3 * th + seed + y * 2.2) + 0.0018 * Math.sin(5 * th + 1.7 * seed - y * 3); // 길게 흐르는 큰 주름
    if (bend) {
      const e = sstep(0.05, 0.5, y * bend); // 팔꿈치에 가까울수록
      d += e * (0.0055 * Math.sin(y * 46 + 2 * th + seed) * (0.6 + 0.4 * Math.cos(th - seed)) - 0.002);
    }
    if (bunch) {
      const e = sstep(0.0, 0.5, y); // 손목 쪽에 천이 쌓임 — 비스듬한 고리
      d += e * (0.0065 * Math.max(-0.4, Math.sin(y * 58 + 1.5 * Math.sin(th + seed) + th)) + 0.002);
    }
    return d;
  });
}

function hoodSurface(k = 1) {
  const NU = 56;
  const NV = 34;
  const EL0 = -0.32; // (87차) 둥근 부분을 덜 감아 목에서 잘록해 보이지 않게 (-0.5 →) / 둥근 부분이 끝나는 높이 — (65차) 뒤통수 아래로 살짝 감겨 들어간 뒤 목선으로 퍼짐 (일자 기둥처럼 안 보이게)
  const SPLIT = 0.6;
  const cx = -0.03;
  const at = (u, v) => {
    // 트인 각도: 위는 넓게, 목 아래로 갈수록 좁아져 앞에서 모임
    const a = v < SPLIT ? 0.72 : 0.72 - (0.72 - 0.07) * Math.pow((v - SPLIT) / (1 - SPLIT), 0.8);
    const phi = a + u * (Math.PI * 2 - 2 * a);
    const dEdge = Math.min(phi - a, Math.PI * 2 - a - phi);
    const sph = (el) => {
      // (65차 사용자) 머리 굴곡이 비치지 않게: 정수리 꼭지·뒤통수 불룩함·솔기 둔덕·정수리 잔주름 삭제 →
      // 머리에서 떠 있는 매끈하고 넉넉한 천 (뒤쪽만 전체적으로 부드럽게 조금 더 길게)
      // (87차 사용자 사진) 어깨에 비해 후드가 너무 커서 몸이 호리병처럼 보였다 → 후드를 조금 작게(0.156 → 0.138)
      let R = 0.134 + 0.012 * (1 - Math.cos(phi)) * 0.5;
      // 옆면의 큰 접힘 (부드럽고 얕게) — 관자놀이 쪽 테두리에서 뒤 목덜미로 비스듬히
      const side = Math.sin(phi) ** 2;
      R += side * (0.006 * Math.sin(3 * phi + 2.4 * el + 0.6) + 0.003 * Math.sin(5 * phi - 3.1 * el + 1.3)) * sstep(-0.5, 0.1, el) * (1 - bump(el, 1.3, 0.3));
      // 턱 옆 테두리에서 퍼지는 잔주름 (얼굴 트임 아래쪽 귀퉁이)
      R += 0.004 * Math.sin(dEdge * 38 + el * 6) * Math.exp(-dEdge / 0.45) * sstep(0.35, -0.3, el);
      R *= k;
      const lip = Math.exp(-dEdge / 0.22);
      // 테두리가 얼굴 앞으로 살짝 나오고, 이마 위 테두리는 무게로 살짝 처져 내려옴
      const x = cx + R * Math.cos(el) * Math.cos(phi) + 0.026 * lip * Math.max(0, Math.cos(el)) + 0.012 * lip * Math.max(0, Math.sin(el)) * k;
      const y = 0.02 + R * Math.sin(el) - 0.014 * Math.exp(-dEdge / 0.16) * Math.max(0, Math.sin(el)) * k;
      return new THREE.Vector3(x, y, R * Math.cos(el) * Math.sin(phi) * 1.04);
    };
    if (v <= SPLIT) return sph(Math.PI / 2 - (v / SPLIT) * (Math.PI / 2 - EL0));
    const sp = (v - SPLIT) / (1 - SPLIT);
    const P0 = sph(EL0);
    // 둥근 부분의 아래 방향 그대로 이어서(꺾이는 선 없이) → 목을 감싸고 등·어깨 쪽 몸통 속으로
    const T = sph(EL0 - 0.02).sub(P0).normalize();
    const C1 = P0.clone().addScaledVector(T, 0.05);
    const bk = Math.max(0, -Math.cos(phi));
    const sd2 = Math.sin(phi) ** 2;
    // (65차 사용자) 어깨로 퍼지지 않고 목둘레(후드티 목선)로 이어짐: 둥근 부분에서 거의 곧게 내려와 목을 넉넉히 감싸고,
    // 몸통의 목선(머리 기준 약 (-0.04, -0.19), 앞뒤 반지름 0.08·좌우 0.13) 바로 안쪽으로 들어가 합쳐짐. 뒤는 등 위에 조금 더 얹힘, 앞은 가슴에서 V
    const fr = Math.max(0, Math.cos(phi));
    // (86차 사용자) 수녀 두건처럼 목에서 좁아졌다가 몸통이 따로 시작하던 것 → 좁아지지 않고 그대로 넓어지며 어깨·가슴을 덮고 몸통 속으로 (한 벌로 이어짐)
    // (87차 사용자 사진: 오버핏 후드티 뒷모습) 망토처럼 퍼지지 않는다 — 옆은 머리 폭 그대로 거의 곧게 내려와 어깨 속으로,
    // 뒤는 등 위에 납작하게 얹혀 U 자로 끝난다 (뒤가 가장 낮음)
    const W = new THREE.Vector3(-0.045 + (0.13 + 0.015 * bk) * k * Math.cos(phi), -0.15 - 0.03 * bk + 0.02 * fr, 0.152 * k * Math.sin(phi));
    const P3 = new THREE.Vector3(-0.06 + (0.11 + 0.03 * bk) * k * Math.cos(phi), -0.235 - 0.075 * bk + 0.035 * fr, (0.158 + 0.01 * bk) * k * Math.sin(phi));
    const w = sp;
    const m = 1 - w;
    const P = P0.multiplyScalar(m * m * m).addScaledVector(C1, 3 * m * m * w).addScaledVector(W, 3 * m * w * w).addScaledVector(P3, w * w * w);
    // 목에 모이며 생기는 세로 주름 (아래로 갈수록 깊고, 앞 V 쪽은 촘촘) + 턱 아래 앞쪽에 접혀 쌓인 가로 주름
    const g = Math.pow(sp, 1.1) * k;
    const front = Math.max(0, Math.cos(phi));
    const fold = 0.009 * Math.sin(6 * phi + 0.9) + 0.006 * Math.sin(11 * phi + 2.3 + sp * 1.5) + 0.005 * front * Math.sin(17 * phi)
      + 0.008 * front * front * Math.sin(sp * 19 + phi * 3) * bump(sp, 0.45, 0.32) / Math.max(g, 0.15);
    P.x += g * fold * Math.cos(phi);
    P.z += g * fold * Math.sin(phi);
    return P;
  };
  const pos = [];
  for (let j = 0; j <= NV; j++) for (let i = 0; i <= NU; i++) pos.push(...at(i / NU, j / NV).toArray());
  const idx = [];
  for (let j = 0; j < NV; j++)
    for (let i = 0; i < NU; i++) {
      const a = j * (NU + 1) + i;
      const b = a + NU + 1;
      idx.push(a, b, a + 1, a + 1, b, b + 1);
    }
  // (87차) 천 올 무늬를 입히려면 표면 좌표(uv)가 있어야 한다 (예전엔 없어서 매끈한 플라스틱처럼 보였음)
  const uv = [];
  for (let j = 0; j <= NV; j++) for (let i = 0; i <= NU; i++) uv.push(i / NU, (j / NV) * 0.55);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const edge = [];
  for (let j = NV; j >= 1; j--) edge.push(at(0, j / NV));
  for (let j = 1; j <= NV; j++) edge.push(at(1, j / NV));
  // (64차) 테두리에서 조금 안쪽의 박음질 선
  const stitch = [];
  for (let j = NV; j >= 1; j--) stitch.push(at(0.022, j / NV));
  for (let j = 1; j <= NV; j++) stitch.push(at(0.978, j / NV));
  // (87차 사용자 사진) 후드 가운데 솔기: 이마 위 테두리에서 정수리를 넘어 뒤로 내려가는 선 (u = 0.5 = 뒤 한가운데)
  const seam = [];
  for (let j = 1; j <= Math.round(NV * 0.78); j++) seam.push(at(0.5, j / NV));
  return { geo, edge, stitch, seam };
}

/** (87차 사용자) 후드티 천: 저지 니트의 V 자 올이 세로 줄로 촘촘히 (색 지도 + 올록볼록 지도). 반복 붙임 */
let _knit = null;
function knitTex() {
  if (_knit) return _knit;
  const N = 64;
  const cv = document.createElement('canvas');
  cv.width = cv.height = N;
  const c = cv.getContext('2d');
  c.fillStyle = '#9a9a9a';
  c.fillRect(0, 0, N, N);
  // 세로 8줄 × 가로 8단의 V 올 (한 올 = 8px)
  for (let col = 0; col < 8; col++)
    for (let row = 0; row < 8; row++) {
      const x = col * 8;
      const y = row * 8;
      const v = 205 + ((col * 7 + row * 13) % 5) * 6;
      c.strokeStyle = `rgb(${v},${v},${v})`;
      c.lineWidth = 2.2;
      c.beginPath();
      c.moveTo(x + 1, y + 1);
      c.lineTo(x + 4, y + 7);
      c.lineTo(x + 7, y + 1);
      c.stroke();
    }
  const map = new THREE.CanvasTexture(cv);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(26, 30);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  const bump = map.clone();
  bump.colorSpace = THREE.NoColorSpace;
  bump.needsUpdate = true;
  _knit = { map, bump };
  return _knit;
}

function makeSmoker() {
  const g = new THREE.Group();
  // (60차 사용자) 거의 검정 계열 옷
  // (61차) 몸통·팔·후드가 한 벌의 후드티 (같은 천)
  // (87차 사용자) 천 느낌: 얼룩진 돌 같던 질감 대신 촘촘한 저지 니트 올(knitTex) + 천 특유의 부드러운 윤기(sheen)
  const knit = knitTex();
  const clothOpts = { color: 0x1c1d21, map: knit.map, bumpMap: knit.bump, bumpScale: 1.2, roughness: 1, sheen: 1, sheenRoughness: 0.55, sheenColor: 0x5a5c64 };
  const jacket = new THREE.MeshPhysicalMaterial(clothOpts);
  const hoodM = new THREE.MeshPhysicalMaterial({ ...clothOpts, side: THREE.DoubleSide });
  const hoodIn = new THREE.MeshStandardMaterial({ color: 0x050506, roughness: 1, side: THREE.BackSide });
  const jeans = new THREE.MeshStandardMaterial(withGrit({ color: 0x131417, roughness: 0.9 }, 'cloth'));
  const shoe = new THREE.MeshStandardMaterial({ color: 0x0d0d0d, roughness: 0.6 });
  const skin = new THREE.MeshStandardMaterial({ color: 0xc09378, roughness: 0.65 });
  const hairM = new THREE.MeshStandardMaterial({ color: 0x17120f, roughness: 0.9 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x1a1210, roughness: 0.6 });
  const seg = (ra, rb, mat) => {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(rb, ra, 1, 18, 1, true), mat);
    g.add(m);
    return m;
  };
  const ball = (r, mat) => {
    const m = new THREE.Mesh(new THREE.SphereGeometry(r, 18, 12), mat);
    g.add(m);
    return m;
  };
  const hip = V(-0.04, 0.94, 0);
  const neckB = V(0.25, 1.4, 0);
  // ── 다리 (오른발을 왼발 앞으로 살짝 꼬고 섬) ──
  for (const [foot, sd] of [[V(-0.12, 0.08, -0.12), -1], [V(0.03, 0.08, 0.06), 1]]) {
    const top = hip.clone().add(V(0, -0.02, sd * 0.09));
    const knee = V(-0.02, 0.5, sd * 0.075 - 0.02);
    limb(seg(0.075, 0.058, jeans), top, knee);
    limb(seg(0.056, 0.045, jeans), knee, foot);
    ball(0.075, jeans).position.copy(top);
    ball(0.057, jeans).position.copy(knee);
    const s = new THREE.Group();
    const up = new THREE.Mesh(new THREE.CapsuleGeometry(0.045, 0.16, 6, 12), shoe);
    up.rotation.z = Math.PI / 2;
    up.scale.set(1, 1, 1.05);
    up.position.y = 0.042; // (60차 사용자) 밑의 흰 판 삭제 — 신발만
    s.add(up);
    s.position.set(foot.x + 0.06, 0, foot.z);
    s.rotation.y = sd * 0.15;
    g.add(s);
  }
  // (60차 사용자) 엉덩이: 두 다리와 몸통을 확실히 잇는 골반 덩어리
  {
    const pelvis = new THREE.Mesh(new THREE.SphereGeometry(0.1, 22, 16), jeans);
    pelvis.position.copy(hip).add(V(-0.01, -0.025, 0));
    pelvis.scale.set(1.15, 1.0, 1.85);
    g.add(pelvis);
  }
  // ── 몸통: 회전체(허리 → 가슴 → 어깨 → 목) ──
  {
    const a = hip.clone();
    const b = neckB.clone();
    const L = a.distanceTo(b);
    // (62차 사용자 참고 그림) 넉넉한 후드티: 허리 굴곡 없이 통으로 떨어지고, 밑단 시보리 위로 천이 살짝 부풀었다 조여짐, 어깨는 둥글게 처짐
    // (87차 사용자) 오버핏 X — 얇은 후드티를 입은 보통 체형: 몸통은 날씬하게, 어깨선은 완만하게 (호리병처럼 위가 좁아지지도 않게)
    const key = [[0, 0.14], [0.035, 0.142], [0.07, 0.155], [0.16, 0.16], [0.4, 0.16], [0.62, 0.166], [0.8, 0.168], [0.87, 0.162], [0.92, 0.15], [0.955, 0.13], [0.982, 0.1], [1, 0.07]];
    // (63차) 촘촘한 회전체에 천 주름: 가슴에서 흘러내리는 세로 주름, 겨드랑이에서 가슴 가운데로 비스듬한 주름, 밑단 위에 쌓인 가로 주름
    const prof = new THREE.SplineCurve(key.map(([t, r]) => new THREE.Vector2(t, r)));
    const pts = [];
    for (let i = 0; i <= 44; i++) {
      const q = prof.getPoint(i / 44); // q.x = 높이 비율, q.y = 반지름
      pts.push(new THREE.Vector2(q.y, q.x * L));
    }
    const lathe = new THREE.LatheGeometry(pts, 64);
    radialWrinkle(lathe, (th, y) => {
      const t = y / L;
      const front = Math.max(0, Math.sin(th)); // 앞(+x) = th π/2
      let d = 0;
      // 세로로 흘러내리는 주름 (아래로 갈수록 깊음)
      d += (0.0065 * Math.sin(5 * th + 0.8 + t * 1.6) + 0.004 * Math.sin(9 * th + 2.2 - t * 2.4) + 0.0025 * Math.sin(14 * th + 0.4)) * sstep(0.85, 0.3, t);
      // 겨드랑이 → 가슴 가운데로 비스듬한 주름
      d += 0.0045 * Math.sin(4 * th * (th < Math.PI ? 1 : -1) + t * 22) * bump(t, 0.7, 0.12) * Math.abs(Math.cos(th)) ** 0.5;
      // 밑단 시보리 위에 쌓인 가로 주름 (출렁이며 이어짐)
      d += 0.006 * Math.max(-0.3, Math.sin(t * L * 120 + 2.2 * Math.sin(2 * th + 0.5) + Math.sin(3 * th))) * bump(t, 0.13, 0.05);
      d *= 1.4;
      return d + 0.0015 * front * bump(t, 0.22, 0.1);
    });
    const torso = new THREE.Mesh(lathe, jacket);
    torso.position.copy(a);
    torso.quaternion.setFromUnitVectors(V(0, 1, 0), b.clone().sub(a).normalize());
    torso.scale.set(0.7, 1, 1.2); // (87차) 얇은 후드티 체형
    g.add(torso);
    // 밑단 시보리 (골지 줄)
    const rib = new THREE.MeshStandardMaterial(withGrit({ color: 0x161719, roughness: 1 }, 'cloth'));
    const hem = new THREE.Mesh(new THREE.CylinderGeometry(0.143, 0.141, 0.05, 32, 1, true), rib);
    hem.position.y = 0.022;
    torso.add(hem);
    // (64차) 시보리 줄·캥거루 주머니는 삭제 — 잠깐 보이는 사람이라 성능을 아낌
  }
  // ── 목 + 머리 (사람 얼굴: +x 쪽) ──
  const headBase = neckB.clone().add(V(0.05, 0.06, 0));
  limb(seg(0.05, 0.046, skin), neckB.clone().add(V(-0.01, -0.03, 0)), headBase);
  const head = new THREE.Group();
  head.position.copy(headBase).add(V(0.02, 0.1, 0));
  {
    const skull = new THREE.Mesh(new THREE.SphereGeometry(0.1, 28, 20), skin);
    skull.scale.set(1.0, 1.15, 0.88);
    head.add(skull);
    const jaw = new THREE.Mesh(new THREE.SphereGeometry(0.075, 20, 14), skin);
    jaw.position.set(0.03, -0.065, 0);
    jaw.scale.set(1.0, 0.8, 1.0);
    head.add(jaw);
    // 짧은 머리 — 정수리·뒤통수 (얼굴 쪽 이마는 비움)
    // 구의 +x(얼굴) 방향은 phi = π — 얼굴 앞 부분만 비우고 정수리부터 뒤통수·옆머리를 덮는다
    const hair = new THREE.Mesh(new THREE.SphereGeometry(0.105, 32, 18, Math.PI + 0.75, Math.PI * 2 - 1.5, 0, Math.PI * 0.6), hairM);
    hair.scale.set(1.0, 1.15, 0.9);
    head.add(hair);
    const top = new THREE.Mesh(new THREE.SphereGeometry(0.106, 32, 10, 0, Math.PI * 2, 0, Math.PI * 0.3), hairM); // 이마 위 머리선
    top.scale.set(1.0, 1.15, 0.9);
    head.add(top);
    const nose = new THREE.Mesh(new THREE.ConeGeometry(0.016, 0.042, 12), skin);
    nose.rotation.z = -Math.PI / 2 - 0.3;
    nose.position.set(0.1, -0.012, 0);
    head.add(nose);
    for (const sz of [-1, 1]) {
      const ear = new THREE.Mesh(new THREE.SphereGeometry(0.022, 12, 8), skin);
      ear.scale.set(0.6, 1.2, 0.4);
      ear.position.set(-0.005, -0.005, sz * 0.088);
      head.add(ear);
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.011, 10, 8), dark);
      eye.scale.set(0.5, 0.42, 1);
      eye.position.set(0.087, 0.02, sz * 0.033);
      head.add(eye);
      const brow = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.008, 0.032), hairM);
      brow.position.set(0.09, 0.042, sz * 0.034);
      brow.rotation.x = sz * 0.12;
      head.add(brow);
    }
    const mouth = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.004, 0.03), dark);
    mouth.position.set(0.097, -0.05, 0);
    head.add(mouth);
    // (61차 사용자) 머리에 딱 붙지 않는 넉넉하고 큰 후드: 머리보다 한참 큰 천 껍질(뒤로 늘어지며 처짐), 얼굴 앞만 크게 트임, 안쪽은 그늘
    // (62차 사용자 참고 그림) 진짜 후드티 후드: 머리보다 한참 큰 둥근 천이 목을 감싸고 어깨로 퍼져 몸통으로 이어짐, 앞은 V 로 모임
    const H = hoodSurface(1);
    const shell = new THREE.Mesh(H.geo, hoodM);
    const inner = new THREE.Mesh(hoodSurface(0.955).geo, hoodIn);
    head.add(shell, inner);
    // 얼굴 둘레 테두리: 천이 말려 접힌 두툼한 단
    const rim = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(H.edge), 90, 0.0085, 8, false), hoodM);
    head.add(rim);
    // (64차) 테두리 안쪽 박음질 선 + 두 겹 단이라 테두리를 조금 더 두툼하게
    rim.geometry.dispose();
    rim.geometry = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(H.edge), 90, 0.011, 8, false);
    const stitchM = new THREE.MeshStandardMaterial({ color: 0x0c0c0e, roughness: 1 });
    head.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(H.stitch), 90, 0.0016, 4, false), stitchM));
    // (87차) 가운데 솔기 — 살짝 도드라진 접힌 선 + 양옆 박음질
    head.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(H.seam), 60, 0.0035, 6, false), hoodM));
    // 후드 끈 두 가닥: V 자 모이는 곳 양옆 구멍에서 늘어짐 + 끝 쇠붙이
    const strM = new THREE.MeshStandardMaterial({ color: 0x2c2c2f, roughness: 0.9 });
    const tipM = new THREE.MeshStandardMaterial({ color: 0x777066, metalness: 0.6, roughness: 0.5 });
    for (const sz of [-1, 1]) {
      const a0 = V(0.085, -0.13, sz * 0.042);
      const a1 = V(0.11, -0.33, sz * 0.05);
      const str = new THREE.Mesh(new THREE.CylinderGeometry(0.0034, 0.0034, 1, 6), strM);
      limb(str, a0, a1);
      head.add(str);
      const tip = new THREE.Mesh(new THREE.CylinderGeometry(0.0045, 0.0045, 0.02, 6), tipM);
      limb(tip, a1, a1.clone().add(V(0.003, -0.02, 0)));
      head.add(tip);
      const eye = new THREE.Mesh(new THREE.TorusGeometry(0.0055, 0.0018, 4, 10), tipM);
      eye.position.copy(a0);
      eye.rotation.y = Math.PI / 2;
      head.add(eye);
    }
  }
  head.rotation.z = -0.22; // 고개를 살짝 숙여 아래 어둠을 본다
  g.add(head);
  // ── 손 (손바닥 + 모은 네 손가락 + 엄지) ──
  const makeHand = () => {
    const h = new THREE.Group();
    const palm = new THREE.Mesh(new THREE.SphereGeometry(0.04, 14, 10), skin);
    palm.scale.set(1.15, 0.55, 0.95);
    const fingers = new THREE.Mesh(new THREE.CapsuleGeometry(0.017, 0.028, 4, 10), skin);
    fingers.rotation.z = Math.PI / 2;
    fingers.scale.set(1, 1, 1.8);
    fingers.position.set(0.045, -0.008, 0);
    const thumb = new THREE.Mesh(new THREE.CapsuleGeometry(0.011, 0.03, 4, 8), skin);
    thumb.position.set(0.018, 0.004, 0.034);
    thumb.rotation.set(0, 0.6, -0.4);
    h.add(palm, fingers, thumb);
    g.add(h);
    return h;
  };
  // ── 팔: 왼팔(-z) 아래팔을 난간 위에 얹음, 오른팔(+z)은 담배를 쥐고 난간과 입 사이를 오간다 ──
  const RAIL_Y = 1.07; // 아래팔 중심 (손잡이 윗면 + 소매 굵기)
  const shL = V(0.235, 1.325, -0.19); // (87차) 보통 어깨 폭
  const shR = V(0.235, 1.325, 0.19);
  const elbowL = V(0.47, RAIL_Y, -0.2);
  const handL = V(0.51, RAIL_Y + 0.004, 0.02);
  // (62차) 넉넉한 소매 + 손목 시보리
  const cuffAt = (cuff, el, hd) => limb(cuff, el.clone().lerp(hd, 0.8), el.clone().lerp(hd, 0.96));
  // (63차) 소매 주름: 팔꿈치 안쪽에 몰리는 주름 + 손목 시보리 위에 쌓이는 주름
  const sleeve = (ra, rb, opts) => {
    const m = new THREE.Mesh(sleeveGeo(ra, rb, opts), jacket);
    g.add(m);
    return m;
  };
  limb(sleeve(0.058, 0.05, { bend: 1, seed: 0.4 }), shL, elbowL);
  limb(sleeve(0.05, 0.045, { bend: -1, bunch: true, seed: 2.1 }), elbowL, elbowL.clone().lerp(handL, 0.82));
  cuffAt(seg(0.041, 0.039, jacket), elbowL, handL);
  // 둥글게 처진 어깨 (혹처럼 튀어나오지 않게 납작한 타원)
  for (const sh of [shL, shR]) {
    const b = ball(0.062, jacket);
    b.position.copy(sh).add(V(-0.01, -0.014, -Math.sign(sh.z) * 0.018));
    b.scale.set(1.0, 0.7, 1.0);
  }
  ball(0.05, jacket).position.copy(elbowL);
  const hL = makeHand();
  hL.position.copy(handL);
  hL.rotation.y = -1.25;
  const uaR = sleeve(0.058, 0.05, { bend: 1, seed: 1.3 });
  const faR = sleeve(0.05, 0.045, { bend: -1, bunch: true, seed: 4.0 });
  const cfR = seg(0.041, 0.039, jacket);
  const elR = ball(0.05, jacket);
  const hR = makeHand();
  // 담배 + 불씨
  const cig = new THREE.Group();
  const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.0042, 0.0042, 0.07, 8), new THREE.MeshStandardMaterial({ color: 0xd8d2c4, roughness: 0.8 }));
  stick.rotation.z = Math.PI / 2;
  stick.position.x = 0.035;
  const emberMat = new THREE.MeshStandardMaterial({ color: 0x331000, emissive: 0xff6a20, emissiveIntensity: 4 });
  const ember = new THREE.Mesh(new THREE.SphereGeometry(0.0062, 10, 8), emberMat);
  ember.position.x = 0.071;
  // (61차 사용자) 담뱃불을 더 밝게 — 불씨 둘레에 은은한 주황 빛 번짐
  const emberGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: softDot(), color: 0xff7a30, transparent: true, opacity: 0.6, depthWrite: false, blending: THREE.AdditiveBlending }));
  emberGlow.scale.setScalar(0.05);
  emberGlow.position.x = 0.071;
  cig.add(stick, ember, emberGlow);
  g.add(cig);
  const R = {
    shoulder: shR,
    elbowRest: V(0.47, RAIL_Y, 0.22),
    handRest: V(0.53, RAIL_Y + 0.01, 0.08),
    elbowUp: V(0.42, RAIL_Y + 0.01, 0.22),
    handUp: head.position.clone().add(V(0.115, -0.075, 0.03)),
  };
  // 연기
  const dot = softDot();
  const puffs = [];
  for (let i = 0; i < 30; i++) {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: dot, color: 0xc4c8cf, transparent: true, opacity: 0, depthWrite: false }));
    sp.visible = false;
    g.add(sp);
    puffs.push({ sp, life: 0, vel: V(0, 0, 0) });
  }
  let nextPuff = 0;
  const spawn = (at, vel, size, alpha = 0.35) => {
    const p = puffs.find((q) => q.life <= 0);
    if (!p) return;
    p.life = 2.6;
    p.size = size;
    p.alpha = alpha;
    p.vel.copy(vel);
    p.sp.position.copy(at);
    p.sp.visible = true;
  };
  let headYaw = 0;
  const tmp = V(0, 0, 0);
  // 항상 같은 순환: 7초마다 담배를 입으로 → 빨아들임(불씨 밝아짐) → 내림 → 내쉬는 연기
  const update = (t, dt, camWorld) => {
    const T = t % 7;
    let u = 0; // 0 = 난간 위, 1 = 입
    if (T > 1 && T < 1.9) u = (1 - Math.cos(((T - 1) / 0.9) * Math.PI)) / 2;
    else if (T >= 1.9 && T < 3.1) u = 1;
    else if (T >= 3.1 && T < 4.1) u = (1 + Math.cos(((T - 3.1) / 1.0) * Math.PI)) / 2;
    const elbow = R.elbowRest.clone().lerp(R.elbowUp, u);
    const hand = R.handRest.clone().lerp(R.handUp, u);
    limb(uaR, R.shoulder, elbow);
    limb(faR, elbow, elbow.clone().lerp(hand, 0.82));
    cuffAt(cfR, elbow, hand);
    elR.position.copy(elbow);
    hR.position.copy(hand);
    hR.rotation.set(0, -0.9 - u * 0.5, u * 1.1);
    cig.position.copy(hand).add(V(0.03, 0.012, 0.012));
    cig.rotation.set(0, -0.5 - u * 0.6, 0.15 + u * 0.4);
    const draw = T >= 1.9 && T < 3.1 ? Math.sin(((T - 1.9) / 1.2) * Math.PI) : 0;
    emberMat.emissiveIntensity = 4 + draw * 9 + Math.sin(t * 7) * 0.4;
    emberGlow.material.opacity = 0.45 + draw * 0.5 + Math.sin(t * 7) * 0.05;
    emberGlow.scale.setScalar(0.045 + draw * 0.035);
    head.rotation.z = -0.22 + u * 0.14;
    // 끝에서 피어오르는 가는 연기
    nextPuff -= dt;
    if (nextPuff <= 0) {
      nextPuff = 0.35;
      ember.getWorldPosition(tmp);
      g.worldToLocal(tmp);
      spawn(tmp.clone(), V(0.01, 0.07, 0), 0.03);
    }
    // 내쉬기
    if (T > 4.1 && T < 5.0 && Math.floor(T * 12) !== Math.floor((T - dt) * 12)) {
      spawn(head.position.clone().add(V(0.14, -0.05, 0)), V(0.2 + rnd() * 0.06, 0.06, (rnd() - 0.5) * 0.08), 0.08, 0.7); // (61차) 내뿜는 연기 진하게
    }
    for (const p of puffs) {
      if (p.life <= 0) continue;
      p.life -= dt;
      p.sp.position.addScaledVector(p.vel, dt);
      p.vel.multiplyScalar(1 - dt * 0.6);
      p.vel.y += dt * 0.02;
      const age = 2.6 - p.life;
      p.sp.scale.setScalar(p.size * (1 + age * 1.6));
      p.sp.material.opacity = Math.max(0, Math.min(1, age * 4) * (p.life / 2.6) * p.alpha);
      if (p.life <= 0) p.sp.visible = false;
    }
    // 지나가는 사람을 힐끗 본다 (가까울 때만, 고개만 조금)
    if (camWorld) {
      g.worldToLocal(tmp.copy(camWorld));
      const near = Math.max(0, 1 - Math.abs(tmp.z) / 1.6);
      const want = near * Math.max(-0.9, Math.min(0.9, Math.atan2(tmp.z, -tmp.x + 0.2) * -0.5));
      headYaw += (want - headYaw) * Math.min(1, dt * 2.5);
      head.rotation.y = headYaw;
    }
  };
  return { group: g, update };
}

/**
 * (49차) 장면에 화장실·4층 통로를 만들어 넣는다.
 * opts.clean = 깨끗한 화장실(하드 모드용, 거울이 안 깨지고 기계·전선·약 없음) + 문 옆 흡연자 없음.
 * 돌려주는 것: { group, bathDoor, info, update(t, dt, camPos), dispose() }
 *
 * 참고(사용자 사진 `스샷모음/오프닝`, 구도·배치·길이만 — 그림은 우리 것):
 *  - 시작 시점: 화장실 오른쪽 구석에서 대각선 왼쪽을 본다. 왼쪽 벽을 따라 긴 세면대(세면기 셋)와 거울, 가까운 쪽 거울은 깨짐,
 *    가장 가까운 세면대 위에 낡은 기계와 엉킨 전선, 그 옆에 약병. 앞 벽에 종이 수건함, 그 오른쪽(화면 가운데보다 오른쪽)에 문, 오른쪽 가까이 어두운 칸막이 벽.
 *  - 문을 열면: 좁은 철망 통로가 생각보다 길게 앞으로, 왼쪽은 벽, 오른쪽은 난간 — 난간 너머는 큰 어둠 속 머리 위 철골과 아래층 통로 난간이 희미하게(푸른빛).
 */
/**
 * (55차) 테스트 모드 [🏢 복도 조정] 에서 바꾸는 값. front/right/bathR 은 바뀌면 복도를 다시 만든다, glow/bright 는 바로 적용.
 * 사용자가 맞춘 값을 받으면 기본값으로 굳히고 조정 막대는 없앤다.
 */
// (68차 사용자) 복도 값 확정 — 테스트 패널의 [🏢 복도 조정] 칸은 없앰
export const HALL_TUNE = {
  front: 6.5, // 게임 방 문 → 정면 먼 벽 거리 (56차 사용자 값)
  right: 9.5, // 통로 → 맞은편(오른쪽) 벽 거리 (56차 사용자 값)
  bathR: 1.9, // 화장실 오른쪽 벽 (예전 0.88 — 시작 시점 바로 오른쪽이 벽이라 답답)
  glow: 1.0, // 아래층 푸른 불빛 세기 배율 (58차 사용자 값)
  ceil: 5.0, // (57차 사용자) 큰 공간 천장 높이 (56차 6.4 → 낮춤)
  bright: false, // 모든 구조물이 보이게 환한 빛 (확인용)
};

export function buildHall(scene, DOOR_Z, opts = {}) {
  const clean = !!opts.clean;
  const hard = !!opts.hard; // (81차 하드모드) 복도의 푸른 클럽빛이 붉은기 도는 빛으로, 흡연자 대신 비웃는 마네킹
  const g = new THREE.Group();
  const side = THREE.DoubleSide;
  // ── 치수 ──
  const W = 1.0; // 통로 반폭 (50차: 폭 넓힘 — 흡연자와 부딪히지 않게)
  const railX = 0.98;
  const LEN = 9.2; // 통로 길이 ("생각보다 길다")
  const bathZ = DOOR_Z + LEN; // 화장실 문 (통로의 끝)
  const BD = 3.4; // 화장실 안쪽 깊이
  const BL = -1.55; // 화장실 왼쪽 벽 (세면대)
  const BR = HALL_TUNE.bathR; // 화장실 오른쪽 벽 (55차: 넓힘, 벽 앞에 닫힌 변기 칸 문)
  const BH = 2.7;
  const farX = HALL_TUNE.right; // (54차 사용자) 공간 자체가 더 크다 / (55차) 조금 당김
  // (54차 사용자) 정면 벽은 훨씬 멀리 — 딜러가 있는 게임 방만 상자처럼 따로 앞에 튀어나와 있다
  const ROOM_BACK = -2.0; // 게임 방 상자의 뒤 (방 뒤 벽 -1.75 바로 뒤)
  const FZ = DOOR_Z - HALL_TUNE.front; // 정면 먼 벽
  const TOP = 7; // 위쪽 어둠(천장)
  const midZ = (bathZ + DOOR_Z) / 2;

  const concrete = new THREE.MeshStandardMaterial(withGrit({ map: concreteTex('#2e2725', [4, 1.5]), roughness: 0.95, side }, 'wall'));
  const darkWall = new THREE.MeshStandardMaterial(withGrit({ map: concreteTex('#121316', [8, 6]), roughness: 0.95, side }, 'wall'));
  const metal = new THREE.MeshStandardMaterial(withGrit({ color: 0x3a3b40, metalness: 0.6, roughness: 0.45, emissive: 0x0c0c10, emissiveIntensity: 1 }, 'metal'));
  const rustMetal = new THREE.MeshStandardMaterial(withGrit({ color: 0x3a2c26, metalness: 0.6, roughness: 0.6 }, 'metal'));
  const black = new THREE.MeshBasicMaterial({ color: 0x000000, side });
  const plane = (w, h, mat, x, y, z, ry = 0, rx = 0) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
    m.position.set(x, y, z);
    m.rotation.set(rx, ry, 0);
    m.receiveShadow = true;
    g.add(m);
    return m;
  };
  const box = (w, h, d, mat, x, y, z) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    g.add(m);
    return m;
  };
  const beam = (a, b, r, mat) => {
    const d = b.clone().sub(a);
    const m = new THREE.Mesh(new THREE.BoxGeometry(r, d.length(), r), mat);
    m.position.copy(a).addScaledVector(d, 0.5);
    m.quaternion.setFromUnitVectors(V(0, 1, 0), d.normalize());
    g.add(m);
    return m;
  };

  // ═════════ 4층 통로 ═════════ (56차 다시: 콘크리트 천장 아래의 통로, 띄엄띄엄한 난간, H 빔 골조, 벽에서 뻗은 받침, 문마다 등)
  const FL = 3.6; // 층 높이
  const CE = HALL_TUNE.ceil; // 큰 공간의 콘크리트 천장 (57차: 낮춤, 테스트 막대)
  const RH = 0.96; // (56차 사용자) 난간을 조금 낮춤 (흡연자 팔꿈치 높이에 맞춤)
  const SIDE_D = 1.5; // 맞은편 통로 폭
  const FRONT_D = 1.15; // 정면 벽 통로 깊이
  const ex = farX - SIDE_D; // 맞은편 통로 난간 줄
  const fz1 = FZ + FRONT_D; // 정면 통로 난간 줄
  const RX2 = railX + 1.1; // 게임 방 상자의 오른쪽 옆면 (56차: 문 오른쪽 벽을 더 연장)
  const YB = -FL - 0.35; // 게임 방 상자 아래 끝 (3층 높이까지)
  const shadowers = []; // 그림자를 드리우는 것: 우리 난간·바닥·흡연자

  // 바닥 (56차 사용자: 더 좋은 디자인) — 쇠 격자 발판: 걷는 방향의 촘촘한 받침살 + 띄엄띄엄 가로살, 틈은 어둡고
  // 가운데는 많이 밟혀 반들, 가장자리는 녹. 양쪽에 ㄷ 자 테두리 철판
  const grate = canvasTex(128, 128, (c, w, h) => {
    c.fillStyle = '#050506';
    c.fillRect(0, 0, w, h);
    for (let x = 0; x < w; x += 8) {
      const v = 64 + rnd() * 22;
      c.fillStyle = `rgb(${v},${v * 0.93},${v * 0.9})`;
      c.fillRect(x + 1, 0, 3, h);
      c.fillStyle = 'rgba(255,255,255,0.08)';
      c.fillRect(x + 1, 0, 1, h);
    }
    for (let y = 0; y < h; y += 32) {
      c.fillStyle = '#3c3836';
      c.fillRect(0, y, w, 3);
      c.fillStyle = 'rgba(0,0,0,0.5)';
      c.fillRect(0, y + 3, w, 1);
    }
    for (let i = 0; i < 90; i++) {
      c.fillStyle = `rgba(${100 + rnd() * 40},${35 + rnd() * 15},18,${rnd() * 0.35})`;
      c.fillRect(rnd() * w, rnd() * h, 2 + rnd() * 8, 1 + rnd() * 6);
    }
  }, [(W + railX) / 0.32, LEN / 0.32]);
  const grateMat = new THREE.MeshStandardMaterial(withGrit({ map: grate, roughness: 0.5, metalness: 0.55 }, 'metal'));
  const floor = box(W + railX + 0.04, 0.05, LEN, grateMat, (railX + 0.02 - W) / 2, -0.025, midZ);
  shadowers.push(floor);
  const wear = new THREE.Mesh(new THREE.PlaneGeometry(0.7, LEN - 0.4), new THREE.MeshStandardMaterial({ color: 0x8a8580, metalness: 0.7, roughness: 0.3, transparent: true, opacity: 0.12, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }));
  wear.rotation.x = -Math.PI / 2;
  wear.position.set(0.05, 0.002, midZ);
  g.add(wear);
  for (const x of [railX + 0.02, -W + 0.03]) box(0.05, 0.16, LEN, rustMetal, x, -0.06, midZ); // 테두리 철판
  for (let z = DOOR_Z + 0.6; z < bathZ; z += 1.2) box(W + railX, 0.08, 0.06, rustMetal, (railX - W) / 2, -0.09, z); // 바닥 밑 가로 받침

  // 왼쪽 벽: 붉게 얼룩진 회벽
  const plaster = new THREE.MeshStandardMaterial(withGrit({
    map: canvasTex(256, 128, (c, w, h) => {
      c.fillStyle = '#3a302c';
      c.fillRect(0, 0, w, h);
      for (let i = 0; i < 40; i++) {
        const x = rnd() * w, y = rnd() * h, r = 8 + rnd() * 40;
        const gr = c.createRadialGradient(x, y, 0, x, y, r);
        gr.addColorStop(0, rnd() < 0.6 ? 'rgba(110,20,16,0.45)' : 'rgba(10,8,8,0.5)');
        gr.addColorStop(1, 'rgba(0,0,0,0)');
        c.fillStyle = gr;
        c.fillRect(x - r, y - r, r * 2, r * 2);
      }
      for (let i = 0; i < 2500; i++) {
        c.fillStyle = rnd() < 0.5 ? `rgba(0,0,0,${rnd() * 0.25})` : `rgba(230,210,200,${rnd() * 0.06})`;
        c.fillRect(rnd() * w, rnd() * h, 1 + rnd() * 2, 1 + rnd() * 2);
      }
      // 아래쪽 걸레받이 얼룩 + 흘러내린 자국
      c.fillStyle = 'rgba(0,0,0,0.35)';
      c.fillRect(0, h * 0.9, w, h * 0.1);
      for (let i = 0; i < 14; i++) {
        c.fillStyle = `rgba(20,10,8,${0.15 + rnd() * 0.2})`;
        c.fillRect(rnd() * w, 0, 1 + rnd() * 3, h * (0.3 + rnd() * 0.5));
      }
    }, [LEN / 3, 1]),
    roughness: 0.95,
    side,
  }, 'wall'));
  plane(LEN, 3.4, plaster, -W, 1.6, midZ, Math.PI / 2);
  // 왼쪽 벽 디테일: 위쪽 파이프 두 줄 + 받침쇠, 전선관, 배전함
  {
    const pipeM = new THREE.MeshStandardMaterial(withGrit({ color: 0x46403c, metalness: 0.5, roughness: 0.55 }, 'metal'));
    for (const [y, r] of [[2.72, 0.05], [2.9, 0.035]]) {
      const p = new THREE.Mesh(new THREE.CylinderGeometry(r, r, LEN, 10), pipeM);
      p.rotation.x = Math.PI / 2;
      p.position.set(-W + 0.09, y, midZ);
      g.add(p);
    }
    for (let z = DOOR_Z + 0.5; z < bathZ; z += 1.6) box(0.12, 0.3, 0.03, rustMetal, -W + 0.06, 2.8, z);
    const cond = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, LEN, 6), pipeM);
    cond.rotation.x = Math.PI / 2;
    cond.position.set(-W + 0.03, 2.35, midZ);
    g.add(cond);
    const pan = box(0.08, 0.5, 0.36, new THREE.MeshStandardMaterial(withGrit({ color: 0x3a3a34, metalness: 0.4, roughness: 0.6 }, 'paint')), -W + 0.04, 1.75, midZ + 2.3);
    void pan;
    const warn = box(0.004, 0.08, 0.14, new THREE.MeshStandardMaterial({ color: 0x9a7a1a, roughness: 0.7 }), -W + 0.082, 1.88, midZ + 2.3);
    void warn;
  }
  // (56차 사용자) 통로 위는 철골이 아니라 콘크리트: 두꺼운 천장 판 + 아래로 튀어나온 보 + 그 위로 큰 공간 천장까지 올라가는 콘크리트 벽
  const ceilMat = new THREE.MeshStandardMaterial(withGrit({ map: concreteTex('#2c2826', [6, 2]), roughness: 0.95, side }, 'wall'));
  const CY = 3.3; // 통로 천장 아래면
  box(W + railX + 0.3, 0.32, LEN, ceilMat, (railX + 0.3 - W) / 2, CY + 0.16, midZ);
  for (let z = DOOR_Z + 1.1; z < bathZ - 0.3; z += 2.3) box(W + railX + 0.3, 0.26, 0.3, ceilMat, (railX + 0.3 - W) / 2, CY - 0.13, z);
  box(0.3, 0.3, LEN, ceilMat, railX + 0.15, CY - 0.15, midZ); // 바깥 끝 보
  {
    const t = concreteTex('#24211f', [LEN / 2, (CE - CY) / 2]);
    plane(LEN, CE - CY, new THREE.MeshStandardMaterial(withGrit({ map: t, roughness: 0.95, side }, 'wall')), railX + 0.3, (CE + CY) / 2, midZ, Math.PI / 2);
    for (let i = 1; i < 3; i++) box(0.04, 0.05, LEN, ceilMat, railX + 0.32, CY + i * 1.0, midZ); // 층 띠
  }

  // 난간 (56차 사용자: 띄엄띄엄 + 단순한 구조, 조금 낮게) — 1.25m 마다 네모 기둥, 위 손잡이 관 + 가운데 관 + 발끝 판
  const RAIL_GAP = 1.25;
  const railLine = (x0, z0, x1, z1, y, shadow = false) => {
    const dx = x1 - x0, dz = z1 - z0;
    const L = Math.hypot(dx, dz);
    const ang = Math.atan2(dx, dz);
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    const out = [];
    for (const [yy, r] of [[y + RH, 0.024], [y + RH * 0.5, 0.016]]) {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, L, 8), metal);
      m.rotation.set(Math.PI / 2, 0, 0);
      const pv = new THREE.Group();
      pv.position.set(cx, yy, cz);
      pv.rotation.y = ang;
      pv.add(m);
      g.add(pv);
      out.push(m);
    }
    const toe = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.1, L), metal);
    const tp = new THREE.Group();
    tp.position.set(cx, y + 0.05, cz);
    tp.rotation.y = ang;
    tp.add(toe);
    g.add(tp);
    out.push(toe);
    const n = Math.max(1, Math.round(L / RAIL_GAP));
    for (let i = 0; i <= n; i++) {
      const k = i / n;
      out.push(box(0.045, RH + 0.02, 0.045, metal, x0 + dx * k, y + (RH + 0.02) / 2, z0 + dz * k));
    }
    if (shadow) shadowers.push(...out);
    return out;
  };
  railLine(railX, DOOR_Z + 0.02, railX, bathZ - 0.02, 0, true);

  // ── 큰 공간: 바닥(칠흑), 맞은편 벽, 정면 벽, 콘크리트 천장 ──
  const spanZ = bathZ + BD + 1 - FZ;
  const spanMid = (bathZ + BD + 1 + FZ) / 2;
  plane(farX * 2 + 6, spanZ, black, farX / 2, -2.6 * FL, spanMid, 0, -Math.PI / 2);
  const wallTex = (w, h) => concreteTex('#17171a', [w / 2.5, h / 2.5]);
  const wallM = (w, h) => new THREE.MeshStandardMaterial(withGrit({ map: wallTex(w, h), roughness: 0.92, side }, 'wall'));
  const WH = CE + 2.6 * FL;
  const WY = (CE - 2.6 * FL) / 2;
  plane(spanZ, WH, wallM(spanZ, WH), farX, WY, spanMid, -Math.PI / 2);
  plane(farX + W + 0.4, WH, wallM(farX + W + 0.4, WH), (farX - W - 0.4) / 2, WY, FZ);
  plane(ROOM_BACK - FZ, WH, darkWall, -W - 0.4, WY, (ROOM_BACK + FZ) / 2, Math.PI / 2);
  plane(farX + W + 0.4, spanZ, new THREE.MeshStandardMaterial(withGrit({ map: concreteTex('#1e1c1c', [(farX + W) / 2.5, spanZ / 2.5]), roughness: 0.95, side }, 'wall')), (farX - W - 0.4) / 2, CE, spanMid, 0, Math.PI / 2); // 콘크리트 천장
  plane(farX + W + 1, WH, darkWall, (farX - W) / 2, WY, bathZ + BD + 0.5, Math.PI);
  // 벽 디테일: 기둥(벽에서 튀어나온 네모 기둥), 층마다 바닥 판 끝 띠, 세로 배관
  const pilM = new THREE.MeshStandardMaterial(withGrit({ map: concreteTex('#1d1c1e', [1, 6]), roughness: 0.9 }, 'wall'));
  for (let z = FZ + 3.2; z < bathZ + 3; z += 3.4) box(0.3, WH, 0.42, pilM, farX - 0.15, WY, z);
  for (let x = 2.4; x < ex - 0.6; x += 3.4) box(0.42, WH, 0.3, pilM, x, WY, FZ + 0.15);
  {
    const pipeM = new THREE.MeshStandardMaterial(withGrit({ color: 0x3a3532, metalness: 0.5, roughness: 0.6 }, 'metal'));
    for (const [x, z, r] of [[farX - 0.12, FZ + 4.9, 0.06], [farX - 0.1, FZ + 5.1, 0.035], [farX - 0.12, bathZ - 2, 0.07], [5.1, FZ + 0.1, 0.05]]) {
      const p = new THREE.Mesh(new THREE.CylinderGeometry(r, r, WH, 10), pipeM);
      p.position.set(x, WY, z);
      g.add(p);
    }
  }

  // ── 아래층들(4·3·2층)의 맞은편·정면 통로 ──
  const slab = new THREE.MeshStandardMaterial(withGrit({ color: 0x2a2624, roughness: 0.85 }, 'wall'));
  const braceM = new THREE.MeshStandardMaterial(withGrit({ color: 0x3e3936, metalness: 0.5, roughness: 0.55 }, 'metal'));
  const zEnd = bathZ + 4;
  for (const k of [0, 1, 2]) {
    const y = -k * FL;
    // 바닥 판: 정면(벽 ~ fz1, x 는 맞은편 난간 줄까지) / 맞은편(ex ~ 벽, z 는 정면 벽부터 끝까지) — 서로 겹치지 않게 맞닿게만
    box(ex - (-W - 0.4), 0.26, FRONT_D, slab, (ex - W - 0.4) / 2, y - 0.13, FZ + FRONT_D / 2);
    box(farX - ex, 0.26, zEnd - FZ, slab, (farX + ex) / 2, y - 0.13, (zEnd + FZ) / 2);
    // 난간: 정면 줄(-W-0.4 ~ ex) + 맞은편 줄(fz1 ~ 끝) — 구석에서 한 기둥으로 만난다 (56차: 겹치던 것 수정)
    railLine(-W - 0.4, fz1, ex, fz1, y);
    railLine(ex, fz1, ex, zEnd, y);
    // (56차 사용자) 벽에서 통로 바깥 끝까지 뻗은 받침: 바닥 판 밑 가로 보 + 벽 아래쪽에서 올라오는 사선 버팀
    for (let z = FZ + 1.9; z < zEnd; z += 1.8) {
      box(farX - ex, 0.08, 0.06, braceM, (farX + ex) / 2, y - 0.3, z);
      beam(V(farX - 0.02, y - 1.1, z), V(ex + 0.08, y - 0.3, z), 0.06, braceM);
    }
    for (let x = -W + 0.6; x < ex - 0.3; x += 1.8) {
      box(0.06, 0.08, FRONT_D, braceM, x, y - 0.3, FZ + FRONT_D / 2);
      beam(V(x, y - 1.0, FZ + 0.02), V(x, y - 0.3, fz1 - 0.08), 0.06, braceM);
    }
  }

  // ── H 빔 골조 (56차 사용자): 아래에서 올라온 세로 H 빔 기둥 → 그 위 가로 H 빔이 우리 쪽 콘크리트 벽까지 걸침 → 가로 빔과 천장 사이는 X 자 버팀 ──
  const hMat = new THREE.MeshStandardMaterial(withGrit({ color: 0x4a4644, metalness: 0.55, roughness: 0.5 }, 'metal'));
  const hBeam = (a, b, s, up) => {
    const d = b.clone().sub(a);
    const L = d.length();
    const Y = d.clone().normalize();
    const Z = up.clone().sub(Y.clone().multiplyScalar(up.dot(Y))).normalize(); // 날개 면의 법선
    const X = new THREE.Vector3().crossVectors(Y, Z);
    const grp = new THREE.Group();
    grp.add(new THREE.Mesh(new THREE.BoxGeometry(s * 0.09, L, s), hMat)); // 복부
    for (const sz of [-1, 1]) {
      const f = new THREE.Mesh(new THREE.BoxGeometry(s * 0.9, L, s * 0.11), hMat); // 날개
      f.position.z = (sz * s) / 2;
      grp.add(f);
    }
    grp.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(X, Y, Z));
    grp.position.copy(a).addScaledVector(d, 0.5);
    g.add(grp);
    return grp;
  };
  const TB = Math.max(CY + 0.35, CE - 1.25); // 가로 빔 높이 (천장 아래 1.25m)
  const colX = ex - 0.25; // 기둥 줄 (맞은편 통로 바깥)
  const colZs = [];
  for (let z = FZ + fz1 - FZ + 0.6; z < zEnd - 0.5; z += 3.2) colZs.push(z);
  // 가로 빔이 걸치는 곳: 통로 위 콘크리트 벽 / 게임 방 상자 옆면 / 그보다 앞은 왼쪽 막는 벽
  const beamStart = (z) => (z >= DOOR_Z ? railX + 0.3 : z >= ROOM_BACK - 0.2 ? RX2 + 0.02 : -W - 0.4);
  for (const z of colZs) {
    const x0 = beamStart(z);
    hBeam(V(colX, -2.6 * FL, z), V(colX, TB + 0.1, z), 0.26, V(1, 0, 0));
    hBeam(V(x0, TB, z), V(colX + 0.2, TB, z), 0.24, V(0, 1, 0));
    // X 자 버팀: 가로 빔 위 ~ 천장 사이 (칸마다)
    const bays = Math.max(2, Math.round((colX - x0) / 1.6));
    const dxB = (colX - x0) / bays;
    for (let i = 0; i < bays; i++) {
      const xa = x0 + i * dxB, xb = xa + dxB;
      beam(V(xa, TB + 0.12, z), V(xb, CE - 0.05, z), 0.05, hMat);
      beam(V(xa, CE - 0.05, z), V(xb, TB + 0.12, z), 0.05, hMat);
      beam(V(xb, TB + 0.12, z), V(xb, CE - 0.05, z), 0.06, hMat);
    }
    hBeam(V(x0, CE - 0.1, z), V(colX, CE - 0.1, z), 0.16, V(0, 1, 0)); // 위 현
  }
  // 기둥끼리 잇는 세로줄 빔
  if (colZs.length > 1) hBeam(V(colX, TB, colZs[0]), V(colX, TB, colZs[colZs.length - 1]), 0.22, V(0, 1, 0));
  // 정면 쪽 기둥들 (정면 통로 바깥) + 위 빔
  for (let x = 2.2; x < colX - 1; x += 3.2) {
    hBeam(V(x, -2.6 * FL, fz1 + 0.25), V(x, TB + 0.1, fz1 + 0.25), 0.26, V(0, 0, 1));
  }
  hBeam(V(RX2 + 0.1, TB, fz1 + 0.25), V(colX, TB, fz1 + 0.25), 0.22, V(0, 1, 0));

  // ── 문 쪽 벽 (게임 방): 붉은 벽돌 상자 ──
  const brickTex = canvasTex(256, 256, (c, w, h) => {
    c.fillStyle = '#1a0e0c';
    c.fillRect(0, 0, w, h);
    for (let r = 0; r < 16; r++)
      for (let k = 0; k < 9; k++) {
        const x = k * 32 - (r % 2) * 16;
        const v = 60 + rnd() * 40;
        c.fillStyle = `rgb(${v},${v * 0.32},${v * 0.27})`;
        c.fillRect(x + 1, r * 16 + 1, 30, 14);
      }
    for (let i = 0; i < 1500; i++) {
      c.fillStyle = `rgba(0,0,0,${rnd() * 0.3})`;
      c.fillRect(rnd() * w, rnd() * h, 1 + rnd() * 3, 1 + rnd() * 2);
    }
  });
  const brickMat = (u0, v0, w, h) => {
    const t = brickTex.clone();
    t.needsUpdate = true;
    t.repeat.set(w / 1.1, h / 1.1);
    t.offset.set(u0 / 1.1, v0 / 1.1); // (53차) 무늬를 세상 좌표에 맞춤
    return new THREE.MeshStandardMaterial(withGrit({ map: t, roughness: 0.9, side }, 'wall'));
  };
  const brickPlane = (x0, x1, y0, y1, z) => plane(x1 - x0, y1 - y0, brickMat(x0, y0, x1 - x0, y1 - y0), (x0 + x1) / 2, (y0 + y1) / 2, z);
  // (56차 사용자) 문 오른쪽 벽이 뚫려 보였다 → 벽을 오른쪽으로 더 연장(RX2), 아래도 3층 높이까지 채움. 위는 콘크리트 천장까지
  brickPlane(-W - 0.4, -0.5, YB, CE, DOOR_Z + 0.005);
  brickPlane(0.5, RX2, YB, CE, DOOR_Z + 0.005);
  brickPlane(-0.5, 0.5, 2.15, CE, DOOR_Z + 0.005);
  brickPlane(-0.5, 0.5, YB, -0.06, DOOR_Z + 0.005);
  {
    const depth = DOOR_Z - ROOM_BACK;
    const m = brickMat(ROOM_BACK, YB, depth, CE - YB);
    plane(depth, CE - YB, m, RX2, (CE + YB) / 2, (DOOR_Z + ROOM_BACK) / 2, Math.PI / 2);
    plane(RX2 + W + 0.4, CE - YB, darkWall, (RX2 - W - 0.4) / 2, (CE + YB) / 2, ROOM_BACK);
    plane(RX2 + W + 0.4, depth, darkWall, (RX2 - W - 0.4) / 2, YB, (DOOR_Z + ROOM_BACK) / 2, 0, -Math.PI / 2); // 바닥면
    // 모서리 쇠 덧댐 + 벽돌 상자 위아래 띠
    box(0.06, CE - YB, 0.06, rustMetal, RX2, (CE + YB) / 2, DOOR_Z);
    box(RX2 + W + 0.45, 0.12, 0.08, ceilMat, (RX2 - W - 0.4) / 2, -0.12, DOOR_Z + 0.04);
  }

  // ── 조명 ──
  // 통로 왼쪽 벽 위의 흐린 붉은 등, 게임 방 문 위의 등
  const redLamp = new THREE.PointLight(0xff5a40, 6, 8, 1.3);
  redLamp.position.set(-0.3, 2.6, midZ + 1.8);
  const doorLamp = new THREE.PointLight(0xff7050, 6, 6, 1.4);
  doorLamp.position.set(0, 2.5, DOOR_Z + 0.6);
  const lampMesh = new THREE.Mesh(new THREE.SphereGeometry(0.04, 8, 6), new THREE.MeshStandardMaterial({ color: 0x331008, emissive: 0xff6a40, emissiveIntensity: 3 }));
  lampMesh.position.set(0, 2.4, DOOR_Z + 0.08);
  g.add(redLamp, doorLamp, lampMesh);
  const glowTex = softDot();

  // (56차 사용자) "흰빛으로 구조물이 더 잘 보이는 효과" = 위에서 내려오는 차가운 흰 작업등 + 날카로운 그림자.
  //  ① 통로 천장 갓등(내 앞 흡연자·게임 방 문 위, 그림자 드리움) — 난간·흡연자 그림자가 바닥에 진하게
  //  ② 큰 공간 천장에서 아래로 비추는 흰 등 몇 개(그림자 없음) — H 빔·난간 윗면이 희게 드러남
  //  ③ 아주 옅은 흰 달빛(위 앞쪽) — 빛이 안 닿는 곳도 구조의 윤곽만은 남게. 파랗게 깔리던 바탕은 없앰
  const cageM = new THREE.MeshStandardMaterial(withGrit({ color: 0x2a2a2a, metalness: 0.6, roughness: 0.5 }, 'metal'));
  const bulbM = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xe8eeff, emissiveIntensity: 2.4 });
  const fixture = (x, y, z) => {
    const f = new THREE.Group();
    f.add(new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 0.05, 12), cageM));
    const b = new THREE.Mesh(new THREE.SphereGeometry(0.045, 10, 8), bulbM);
    b.position.y = -0.06;
    f.add(b);
    for (let i = 0; i < 4; i++) {
      const w = new THREE.Mesh(new THREE.TorusGeometry(0.065, 0.004, 4, 12, Math.PI), cageM);
      w.rotation.y = (i * Math.PI) / 4;
      w.rotation.z = Math.PI;
      w.position.y = -0.04;
      f.add(w);
    }
    f.position.set(x, y, z);
    g.add(f);
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0xcfd8ff, transparent: true, opacity: 0.5, depthWrite: false, blending: THREE.AdditiveBlending }));
    halo.scale.setScalar(0.5);
    halo.position.set(x, y - 0.08, z);
    g.add(halo);
    return halo;
  };
  // (57차 사용자) 흰 빛이 동그랗게 딱 떨어져 볼품없음 → 가장자리를 완전히 흐리게(penumbra 1), 멀어질수록 빨리 약해지게(decay 2), 세기 낮춤
  // (58차 사용자) 흡연자 위 갓등은 예전처럼 밝게 — 이곳은 밝아야 함 (가장자리만 조금 부드럽게)
  const keyNear = new THREE.SpotLight(hard ? 0xffd9d0 : 0xdfe6ff, 11, 7, 0.95, 0.75, 1.4); // (61차 사용자) 너무 밝아 분위기가 안 삶 → 절반
  keyNear.position.set(0.25, CY - 0.1, DOOR_Z + 1.75);
  keyNear.target.position.set(0.45, 0, DOOR_Z + 1.55);
  keyNear.castShadow = true;
  keyNear.shadow.mapSize.set(1024, 1024);
  keyNear.shadow.bias = -0.0006;
  keyNear.shadow.camera.near = 0.2;
  keyNear.shadow.camera.far = 7;
  g.add(keyNear, keyNear.target);
  const haloNear = fixture(0.25, CY - 0.02, DOOR_Z + 1.75);
  // (57차) 조명 수 줄임: 통로 가운데 등·천장 흰 등 2개 삭제 (갓등 모양만 남김 — 꺼진 등)
  const haloMid = fixture(0, CY - 0.02, midZ + 1.5);
  haloMid.material.opacity = 0.18;
  const hiLights = [];
  {
    const x = colX - 1.4, z = FZ + 3.0;
    const L = new THREE.SpotLight(hard ? 0xffd2c8 : 0xd6defa, 4.5, 0, 1.0, 1, 2);
    L.position.set(x, CE - 0.25, z);
    L.target.position.set(x + 0.2, -FL, z);
    g.add(L, L.target);
    fixture(x, CE - 0.18, z);
    hiLights.push(L);
  }
  const moon = new THREE.DirectionalLight(hard ? 0xffc8c0 : 0xc8d2ff, 0.06);
  moon.position.set(railX + 3, CE + 4, FZ - 2);
  moon.target.position.set(railX + 1, -FL, midZ);
  g.add(moon, moon.target);

  // (56차 사용자) 문은 네모 구멍이 아니라 "문"으로 보이게: 콘크리트 문틀(두 기둥 + 위 인방 + 문턱) + 문 위 작은 등과 그 빛이 벽·문틀에 번진 자국,
  // 반쯤 열린 쇠문짝, 문 옆 번호판. 문 너머는 암흑
  const holeM = new THREE.MeshBasicMaterial({ color: 0x000000 });
  const frameM = new THREE.MeshStandardMaterial(withGrit({ color: 0x3e3a37, roughness: 0.8 }, 'wall'));
  const leafM = new THREE.MeshStandardMaterial(withGrit({ color: 0x2c2f30, metalness: 0.55, roughness: 0.55 }, 'metal'));
  const doorBulbs = [];
  const doorway = (x, y, z, ry, ajar) => {
    const d = new THREE.Group();
    const DW = 0.95, DH = 2.15;
    const hole = new THREE.Mesh(new THREE.BoxGeometry(DW, DH, 0.5), holeM);
    hole.position.set(0, DH / 2, -0.21); // 앞면이 벽보다 4cm 앞 — 벽에 번지는 푸른빛(벽 앞 2cm)이 문 구멍 위로 그려지지 않게
    d.add(hole);
    for (const sx of [-1, 1]) {
      const j = new THREE.Mesh(new THREE.BoxGeometry(0.14, DH + 0.14, 0.12), frameM);
      j.position.set((sx * (DW + 0.14)) / 2, (DH + 0.14) / 2, 0.03);
      d.add(j);
    }
    const lin = new THREE.Mesh(new THREE.BoxGeometry(DW + 0.42, 0.18, 0.16), frameM);
    lin.position.set(0, DH + 0.16, 0.05);
    d.add(lin);
    const sill = new THREE.Mesh(new THREE.BoxGeometry(DW + 0.28, 0.04, 0.2), frameM);
    sill.position.set(0, 0.02, 0.06);
    d.add(sill);
    if (ajar) {
      const lp = new THREE.Group();
      lp.position.set(-DW / 2, 0, -0.02);
      const leaf = new THREE.Mesh(new THREE.BoxGeometry(DW - 0.02, DH - 0.03, 0.045), leafM);
      leaf.position.set((DW - 0.02) / 2, (DH - 0.03) / 2, 0);
      lp.add(leaf);
      lp.rotation.y = ajar;
      d.add(lp);
    }
    // 문 위 등 + 그 빛이 벽과 문틀·바닥에 번진 자국 (진짜 조명 대신 — 조명 수를 늘리지 않음)
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 6), new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff0d8, emissiveIntensity: 2 }));
    bulb.position.set(0, DH + 0.42, 0.1);
    d.add(bulb);
    const cap = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.03, 0.14), cageM);
    cap.position.set(0, DH + 0.47, 0.08);
    d.add(cap);
    // 빛 번짐은 문 위 벽에만 (문 구멍은 검게 남아야 "문"으로 보인다)
    const wash = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 1.1), new THREE.MeshBasicMaterial({ map: glowTex, color: 0xfff0dc, transparent: true, opacity: 0.08, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
    wash.position.set(0, DH + 0.5, 0.012);
    d.add(wash);
    const pool = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 1.1), new THREE.MeshBasicMaterial({ map: glowTex, color: 0xfff0dc, transparent: true, opacity: 0.1, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
    pool.rotation.x = -Math.PI / 2;
    pool.position.set(0, 0.012, 0.55);
    d.add(pool);
    const plate = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.11, 0.01), new THREE.MeshStandardMaterial({ color: 0x8a8270, roughness: 0.7 }));
    plate.position.set(DW / 2 + 0.3, 1.55, 0.01);
    d.add(plate);
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0xfff0dc, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
    halo.scale.setScalar(0.42);
    halo.position.set(0, DH + 0.4, 0.14);
    d.add(halo);
    d.position.set(x, y, z);
    d.rotation.y = ry;
    g.add(d);
    doorBulbs.push({ wash, pool, halo, ph: rnd() * 9, base: [0.08, 0.06, 0.4] });
  };
  // 맞은편 벽(문이 우리 쪽 = -x 를 봄)과 정면 벽(+z 를 봄)의 여러 층에
  doorway(farX, 0, FZ + FRONT_D + 1.0, -Math.PI / 2, 0.5); // 대각선 구석 (4층)
  doorway(farX, 0, FZ + 7.5, -Math.PI / 2, 0);
  doorway(farX, -FL, FZ + 4.2, -Math.PI / 2, -0.9);
  doorway(farX, -FL, bathZ - 1.5, -Math.PI / 2, 0);
  doorway(farX, -2 * FL, FZ + 8.4, -Math.PI / 2, 0.6);
  doorway(4.1, 0, FZ, 0, 0);
  doorway(3.6, -FL, FZ, 0, 0.7);
  doorway(6.8, -2 * FL, FZ, 0, 0);

  // 1층 클럽 불빛: 아래에서 올라와 벽·천장·구조물에 번쩍 (56차: 바탕에 깔리던 어두운 파랑 없앰 — 반짝일 때만 닿는 곳이 밝아지고, 안 닿는 곳도 있음)
  const BLUE = hard ? 0xff3a1c : 0x2f5cff;
  const ALT = hard ? 0xd01e58 : 0x6a3cff;
  const pools = [];
  const addPool = (x, y, z, ry, w, h, ph, color = BLUE, rx = 0) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: glowTex, color, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
    m.position.set(x, y, z);
    m.rotation.set(rx, ry, 0);
    g.add(m);
    pools.push({ m, ph, base: 0.3 + 0.7 * Math.max(0, Math.min(1, (0.5 - y) / (2.6 * FL))) });
  };
  for (let i = 0; i < 22; i++) {
    const y = -2.4 * FL + Math.pow(rnd(), 1.5) * 2.7 * FL;
    const sz = 3 + rnd() * 5;
    addPool(farX - 0.02, y, FZ + 1 + rnd() * (bathZ + 2 - FZ), -Math.PI / 2, sz * (1 + rnd()), sz, rnd() * 9, rnd() < 0.8 ? BLUE : ALT);
  }
  for (let i = 0; i < 10; i++) {
    const y = -2.4 * FL + Math.pow(rnd(), 1.5) * 2.7 * FL;
    const sz = 3 + rnd() * 4;
    addPool(-W + rnd() * (farX + W), y, FZ + 0.02, 0, sz * (1 + rnd()), sz, rnd() * 9, rnd() < 0.8 ? BLUE : ALT);
  }
  for (let i = 0; i < 6; i++) addPool(railX + 1 + rnd() * (farX - railX - 2), CE - 0.03, FZ + 1 + rnd() * (bathZ - FZ), 0, 4 + rnd() * 3, 4 + rnd() * 3, rnd() * 9, BLUE, Math.PI / 2); // 천장에 비친 빛
  const haze = [];
  for (let i = 0; i < 16; i++) {
    const mat = new THREE.SpriteMaterial({ map: glowTex, color: hard ? (rnd() < 0.85 ? 0xff3016 : 0xb81850) : rnd() < 0.85 ? 0x2a50ff : 0x5a3aff, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
    const sp = new THREE.Sprite(mat);
    const y = -2.6 * FL + Math.pow(rnd(), 1.3) * 2.6 * FL;
    const sz = 3 + rnd() * 5;
    sp.scale.set(sz, sz * (1.2 + rnd() * 0.8), 1);
    sp.position.set(railX + 1.4 + rnd() * (farX - railX - 2.2), y, FZ + 1.2 + rnd() * (bathZ + 1 - FZ));
    g.add(sp);
    haze.push({ m: sp, ph: rnd() * 9, base: 0.35 + 0.65 * Math.max(0, Math.min(1, (0.5 - y) / (2.6 * FL))) });
  }
  const sweeps = [];
  for (let i = 0; i < 5; i++) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 2.8), new THREE.MeshBasicMaterial({ map: glowTex, color: hard ? 0xff3016 : 0x2a50ff, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
    m.position.set(-W + 0.01, 1.6, DOOR_Z + 0.9 + i * (LEN / 5));
    m.rotation.set(0, Math.PI / 2, 0.35);
    g.add(m);
    sweeps.push({ m, ph: i * 0.37 });
  }
  // 그림자 드리우는 푸른 빛: 난간 바깥 아래에서 왼쪽 벽 쪽으로 (난간 기둥·바닥 그림자가 벽에)
  const shadowSpot = new THREE.SpotLight(hard ? 0xff4524 : 0x3a62ff, 0, 24, 0.6, 0.55, 1.3);
  shadowSpot.castShadow = true;
  shadowSpot.shadow.mapSize.set(1024, 1024);
  shadowSpot.shadow.camera.near = 0.5;
  shadowSpot.shadow.camera.far = 22;
  shadowSpot.shadow.bias = -0.0008;
  shadowSpot.position.set(railX + 3.0, -1.6, midZ);
  shadowSpot.target.position.set(-W, 1.9, midZ);
  g.add(shadowSpot, shadowSpot.target);
  for (const o of shadowers) o.castShadow = true;
  // 흡연자에게 닿는 아래 불빛
  const upLight = new THREE.SpotLight(hard ? 0xff5a38 : 0x4a6cff, 0, 9, 0.32, 0.5, 1.2);
  upLight.position.set(railX + 1.6, -3.2, DOOR_Z + 1.9);
  upLight.target.position.set(railX - 0.45, 1.15, DOOR_Z + 1.6);
  g.add(upLight, upLight.target);
  const blue1 = new THREE.PointLight(hard ? 0xff2e14 : 0x2a5cff, 0, 26, 1.0);
  blue1.position.set(farX - 2, -2.2 * FL, DOOR_Z + 2.5);
  const blue2 = new THREE.PointLight(hard ? 0xd0224a : 0x3a40ff, 0, 26, 1.0);
  blue2.position.set(farX - 2.5, -2.2 * FL, DOOR_Z + 7.0);
  const blue4 = new THREE.PointLight(hard ? 0xff3a18 : 0x2a50ff, 0, 22, 1.0);
  blue4.position.set(farX * 0.45, -2.2 * FL, FZ + 2.2);
  g.add(blue4);
  const brightL = new THREE.HemisphereLight(0xffffff, 0x8899aa, 0); // 테스트 [💡 복도 환하게]
  g.add(brightL);
  g.add(blue1, blue2);
  void haloMid;
  void haloNear;

  // 난간 너머 먼 것들은 방 안개(FogExp2)에 묻혀 새까매지므로 안개를 끈다 (빛이 닿은 만큼만 보임)
  {
    const cache = new Map();
    g.traverse((o) => {
      if (!o.isMesh) return;
      const p2 = o.getWorldPosition(new THREE.Vector3());
      if (p2.x < railX + 0.8 && p2.y > -1.5) return;
      if (!cache.has(o.material)) {
        const m = o.material.clone();
        m.fog = false;
        cache.set(o.material, m);
      }
      o.material = cache.get(o.material);
    });
    for (const s2 of [...pools, ...sweeps]) s2.m.material.fog = false;
  }

  // 흡연자: 게임 방 문 옆 난간 (하드 모드엔 없음)
  let smoker = null;
  if (!clean) {
    smoker = makeSmoker();
    smoker.group.position.set(railX - 0.47, 0, DOOR_Z + 1.6);
    smoker.group.scale.setScalar(0.96);
    g.add(smoker.group);
    smoker.group.traverse((o) => {
      if (o.isMesh) o.castShadow = true;
    });
  }

  // (81차 하드모드) 난간 너머 맞은편·정면 통로에서 배를 잡고 웃으며 나를 손가락질하는 마네킹 (공포감)
  const mannMats = [];
  if (hard) {
    const mats = [0, 1, 2].map(() => new THREE.MeshStandardMaterial({ color: 0xd2c8bd, roughness: 0.55, emissive: 0x3a1410, emissiveIntensity: 0.1 }));
    for (const m of mats) mannMats.push({ m, ph: rnd() * 9 });
    const mouthM = new THREE.MeshBasicMaterial({ color: 0x000000 });
    let mi = 0;
    // (83차 렉) 마네킹 18개 × 부품 수십 개를 재질별로 한 덩어리씩 합친다 (그리기 수백 번 → 4번). 빛 번쩍임으로 재질 값이 매 프레임 바뀌어 자동 합치기도 안 됐다
    const parts = new Map();
    // (81차 사용자) 마네킹은 내가 지나다니는 복도(x≈0, 문~화장실 사이)를 향한다 — 얼굴과 손가락 모두. 아래층이면 손가락이 위를 가리킨다
    // (87차 사용자) 모두가 "한 점" = 복도를 걷다 오른쪽(난간 너머)을 보는 순간의 내 눈을 정확히 가리킨다 — 그 시점에서 모든 손가락이 나에게 모이게.
    // 내 눈 자리 = stage.intro 3) 통로 걷기에서 오른쪽을 가장 많이 보는 순간(진행 약 0.4)의 카메라 자리
    const AIM = new THREE.Vector3(-0.16, 1.6, DOOR_Z + 5.76);
    const place = (x, y, z) => {
      const dx = AIM.x - x;
      const dz = AIM.z - z;
      const sc = 1.0 + rnd() * 0.12;
      const rotY = Math.atan2(dx, dz);
      // 마네킹 자기 기준(회전·크기 적용 전) 좌표로 바꾼 목표점 — 팔을 이 점으로 곧게 뻗는다
      const frame = new THREE.Object3D();
      frame.position.set(x, y, z);
      frame.rotation.y = rotY;
      frame.scale.setScalar(sc);
      frame.updateMatrixWorld(true);
      const man = makeMannequin(mats[mi++ % 3], mouthM, rnd, frame.worldToLocal(AIM.clone()));
      man.position.set(x, y, z);
      man.rotation.y = rotY;
      man.scale.setScalar(sc);
      man.updateMatrixWorld(true);
      man.traverse((o) => {
        if (!o.isMesh) return;
        if (!parts.has(o.material)) parts.set(o.material, []);
        parts.get(o.material).push(o.geometry.clone().applyMatrix4(o.matrixWorld));
      });
    };
    // 맞은편 통로(우리 쪽 난간 줄 ex 바로 안쪽): 우리를 향해(-x)
    // (86차 사용자) 화장실에서 나와 복도를 볼 때 오른쪽 벽의 맨 오른쪽(화장실 가까운 쪽)에도
    // (87차 사용자) 수를 줄이고 불규칙하게: 둘씩 붙어 선 곳·혼자 선 곳·텅 빈 구간이 섞이게 (25 → 12)
    for (const [k, zs] of [[0, [FZ + 2.4, FZ + 7.6, FZ + 8.5, FZ + 15.6]], [1, [FZ + 4.6, FZ + 13.6]], [2, [FZ + 10.8, FZ + 11.6]]])
      for (const z of zs) place(ex + 0.5, -k * FL, z);
    // 정면 통로(fz1 난간 줄 안쪽): 우리를 향해(+z)
    for (const [k, xs] of [[0, [2.2, 5.6]], [1, [3.6]], [2, [4.8]]])
      for (const x of xs) place(x, -k * FL, fz1 - 0.5);
    for (const [mat, geos] of parts) {
      const mm = new THREE.Mesh(mergeGeometries(geos), mat);
      mm.userData.noBake = true;
      g.add(mm);
      for (const gg of geos) gg.dispose();
    }
  }

  // ═════════ 화장실 ═════════
  const bz0 = bathZ;
  const bz1 = bathZ + BD;
  const bmz = (bz0 + bz1) / 2;
  const bw = BR - BL;
  const bmx = (BR + BL) / 2;
  const wallMat = (wm, hm, u0 = 0) => new THREE.MeshStandardMaterial({ map: clean ? cleanTileTex(wm, hm) : dirtyTileTex(wm, hm, u0), roughness: clean ? 0.38 : 0.62, side });
  plane(BD, BH, wallMat(BD, BH), BL, BH / 2, bmz, Math.PI / 2);
  plane(bw, BH, wallMat(bw, BH), bmx, BH / 2, bz1, Math.PI);
  // 앞 벽 (문 구멍 가운데 x=0)
  plane(-0.5 - BL, BH, wallMat(-0.5 - BL, BH), (BL - 0.5) / 2, BH / 2, bz0 + 0.004);
  plane(BR - 0.5, BH, wallMat(BR - 0.5, BH), (BR + 0.5) / 2, BH / 2, bz0 + 0.004);
  plane(1.0, BH - 2.15, wallMat(1.0, BH - 2.15), 0, (BH + 2.15) / 2, bz0 + 0.004);
  // 오른쪽: 어둡게 칠한 칸막이 벽
  plane(BD, BH, new THREE.MeshStandardMaterial({ map: clean ? cleanTileTex(BD, BH, true) : scrawlTex(BD, BH), roughness: clean ? 0.45 : 0.7, side }), BR, BH / 2, bmz, -Math.PI / 2);
  // (55차 사용자) 오른쪽 벽을 밀어 넓힘 → 그 벽 앞에 닫힌 변기 칸 문 두 개 (칸막이 + 문 + 아래 틈 + 손잡이·잠금 표시)
  {
    const stallMat = new THREE.MeshStandardMaterial(withGrit({ color: 0x2a2422, roughness: 0.7 }, 'paint'));
    const doorMat = new THREE.MeshStandardMaterial(withGrit({ color: 0x3a302c, roughness: 0.65 }, 'paint'));
    const SD = 0.9; // 칸 깊이
    const sx = BR - SD;
    const zs = [bz0 + 0.35, bz0 + 1.25, bz0 + 2.15, bz0 + 3.05];
    for (const z of zs) box(SD, 2.0, 0.035, stallMat, sx + SD / 2, 1.12, z); // 칸막이
    box(0.06, 0.08, zs[3] - zs[0], stallMat, sx, 2.08, (zs[0] + zs[3]) / 2); // 위 가로대
    for (let i = 0; i < 3; i++) {
      const z0 = zs[i] + 0.03, z1 = zs[i + 1] - 0.03;
      const d = box(0.035, 1.78, z1 - z0, doorMat, sx, 1.03, (z0 + z1) / 2);
      d.rotation.y = (rnd() - 0.5) * 0.02;
      const knob = box(0.03, 0.04, 0.02, metal, sx - 0.03, 1.0, z1 - 0.08);
      void knob;
      box(0.004, 0.025, 0.04, new THREE.MeshStandardMaterial({ color: 0x6a1a14, emissive: 0x3a0806, emissiveIntensity: 1 }), sx - 0.02, 1.08, z1 - 0.08); // 사용 중(빨강)
    }
  }
  // 바닥 (깨진 체크 타일)
  plane(bw, BD, new THREE.MeshStandardMaterial({ map: brokenFloorTex([bw / 0.6, BD / 0.6], clean), roughness: 0.75 }), bmx, 0.001, bmz, 0, -Math.PI / 2);
  // 천장 (네모 판)
  plane(bw, BD, new THREE.MeshStandardMaterial({ map: bigTileTex([bw / 0.6, BD / 0.6], true, clean), roughness: 0.9, side }), bmx, BH, bmz, 0, Math.PI / 2);
  // 세면대: 왼쪽 벽을 따라 긴 판 + 세면기 셋 + 수도꼭지
  const counterMat = new THREE.MeshStandardMaterial(withGrit({ color: 0x2c2826, roughness: 0.55 }, 'paint'));
  const CZ0 = bz0 + 0.15, CZ1 = bz0 + 2.75;
  box(0.56, 0.06, CZ1 - CZ0, counterMat, BL + 0.28, 0.86, (CZ0 + CZ1) / 2);
  box(0.5, 0.8, CZ1 - CZ0, new THREE.MeshStandardMaterial(withGrit({ color: 0x1c1817, roughness: 0.8 }, 'wood')), BL + 0.25, 0.43, (CZ0 + CZ1) / 2);
  const porcelain = new THREE.MeshStandardMaterial(withGrit({ color: 0xb4aca2, roughness: 0.35, side }, 'paint'));
  const sinkZs = [bz0 + 0.55, bz0 + 1.05, bz0 + 1.55];
  for (const sz of sinkZs) {
    const basin = new THREE.Mesh(new THREE.SphereGeometry(0.17, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2), porcelain);
    basin.scale.set(0.95, 0.42, 1.2);
    basin.rotation.x = Math.PI;
    basin.position.set(BL + 0.3, 0.96, sz); // 세면대 위에 얹힌 그릇형
    g.add(basin);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.018, 6, 24), porcelain);
    rim.rotation.x = Math.PI / 2;
    rim.scale.set(0.95, 1.2, 1);
    rim.position.set(BL + 0.3, 0.96, sz);
    g.add(rim);
    const tap = new THREE.Group();
    tap.add(new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.018, 0.14, 8), metal));
    const spout = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.11, 8), metal);
    spout.rotation.z = Math.PI / 2;
    spout.position.set(0.05, 0.06, 0);
    tap.add(spout);
    const knob = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.012, 0.012), metal);
    knob.position.y = 0.08;
    tap.add(knob);
    tap.position.set(BL + 0.07, 0.99, sz);
    g.add(tap);
  }
  // 거울: 세면대 위 왼쪽 벽 (가까운 쪽은 깨져 뚫림 — 하드 모드는 말끔)
  // (50차) 거울은 두 장 — 가운데 세로 줄(쇠 테). 나와 가까운 장만 깨져 뚫림 (하드 모드는 둘 다 말끔)
  const CZM = (CZ0 + CZ1) / 2;
  const half = (CZ1 - CZ0) / 2;
  for (const [z, broken] of [[(CZ0 + CZM) / 2, false], [(CZM + CZ1) / 2, !clean]]) {
    const mr = plane(half - 0.02, 0.95, new THREE.MeshStandardMaterial({ map: mirrorTex(!broken), roughness: 0.3, metalness: 0.15, transparent: true, side }), BL + 0.006, 1.48, z, Math.PI / 2);
    mr.renderOrder = 1;
  }
  // 거울 테 (가는 네 변 + 가운데 줄 — 깨진 구멍 뒤로 벽이 보이게)
  for (const y of [1.48 - 0.49, 1.48 + 0.49]) box(0.02, 0.025, CZ1 - CZ0 + 0.04, metal, BL + 0.008, y, CZM);
  for (const z of [CZ0 - 0.01, CZM, CZ1 + 0.01]) box(0.02, 1.0, z === CZM ? 0.035 : 0.025, metal, BL + 0.008, 1.48, z);
  // 종이 수건함 (앞 벽, 문 왼쪽)
  const disp = new THREE.Group();
  disp.add(new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.38, 0.12), new THREE.MeshStandardMaterial(withGrit({ color: 0x1b1a1a, roughness: 0.4, metalness: 0.4 }, 'metal'))));
  const paper = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.12, 0.03), new THREE.MeshStandardMaterial({ color: 0xc9c3b4, roughness: 0.9 }));
  paper.position.set(0, -0.22, 0.04);
  disp.add(paper);
  disp.position.set(-0.82, 1.35, bz0 + 0.07);
  g.add(disp);

  // 일반 모드만: 깨진 거울 조각·기계·엉킨 전선·약병·깨진 타일 조각
  const pillMats = [];
  let pillHit = null;
  let pillArrow = null;
  if (!clean) {
    const shard = new THREE.MeshStandardMaterial({ color: 0x55606a, metalness: 0.8, roughness: 0.2, side });
    for (let i = 0; i < 16; i++) {
      const m = new THREE.Mesh(new THREE.CircleGeometry(0.015 + rnd() * 0.03, 3), shard);
      m.rotation.set(-Math.PI / 2, 0, rnd() * 6);
      const onCounter = i < 9;
      m.position.set(onCounter ? BL + 0.12 + rnd() * 0.35 : BL + 0.6 + rnd() * 0.7, onCounter ? 0.893 : 0.004, onCounter ? bz0 + 1.8 + rnd() * 0.6 : bz0 + 1.5 + rnd() * 1.2);
      g.add(m);
    }
    const chunk = new THREE.MeshStandardMaterial({ color: 0x7c6f68, roughness: 0.9 });
    for (let i = 0; i < 14; i++) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.03 + rnd() * 0.05, 0.015, 0.03 + rnd() * 0.05), chunk);
      m.rotation.y = rnd() * 3;
      m.position.set(BL + 0.6 + rnd() * 1.5, 0.008, bz0 + 0.4 + rnd() * 2.2);
      g.add(m);
    }
    // 깨진 거울 뒤 벽도 부서져 시커먼 구멍 (전선이 그 속에서 나온다)
    {
      const pts = [];
      for (let i = 0; i < 13; i++) {
        const a2 = (i / 13) * Math.PI * 2;
        const r = 0.13 + rnd() * 0.07;
        pts.push(new THREE.Vector2(Math.cos(a2) * r * 1.3, Math.sin(a2) * r));
      }
      const hole = new THREE.Mesh(new THREE.ShapeGeometry(new THREE.Shape(pts)), new THREE.MeshBasicMaterial({ color: 0x070505 }));
      hole.position.set(BL + 0.003, 1.556, bz0 + 2.0);
      hole.rotation.y = Math.PI / 2;
      g.add(hole);
    }
    // 낡은 기계: 회색 몸통 + 둥근 화면 + 눈금 다이얼·단추, 화면이 희미하게 깜빡임 (우리 디자인)
    const dev = new THREE.Group();
    const caseMat = new THREE.MeshStandardMaterial(withGrit({ color: 0x5e5a52, roughness: 0.6 }, 'paint'));
    dev.add(new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.27, 0.3), caseMat));
    const bez = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.19, 0.02), new THREE.MeshStandardMaterial({ color: 0x121212, roughness: 0.5 }));
    bez.position.set(-0.02, 0.02, 0.155);
    dev.add(bez);
    const scrMat = new THREE.MeshStandardMaterial({ color: 0x050805, emissive: 0x2a5a3a, emissiveIntensity: 0.6, roughness: 0.2 });
    const scr = new THREE.Mesh(new THREE.PlaneGeometry(0.21, 0.145), scrMat);
    scr.position.set(-0.02, 0.02, 0.166);
    dev.add(scr);
    for (let i = 0; i < 3; i++) {
      const k = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.012, 10), metal);
      k.rotation.x = Math.PI / 2;
      k.position.set(0.135, 0.08 - i * 0.055, 0.155);
      dev.add(k);
    }
    const lab = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.03, 0.004), new THREE.MeshStandardMaterial({ color: 0xa89a7a, roughness: 0.9 }));
    lab.position.set(-0.05, -0.105, 0.156);
    dev.add(lab);
    dev.position.set(BL + 0.3, 1.03, bz0 + 2.0);
    dev.rotation.y = 1.3; // (50차) 화면이 내 쪽을 조금 더 본다
    g.add(dev);
    // 전선: 기계 뒤 → 깨진 거울 구멍 속(벽 안) / 세면대 끝을 넘어 바닥까지 늘어짐
    const cableMats = [0x141414, 0x1e1e20, 0x3a1210, 0x111a22].map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.6 }));
    const cable = (pts, r, mi) => g.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => V(...p))), 40, r, 6), cableMats[mi % 4]));
    const dx = BL + 0.3, dz = bz0 + 2.0;
    cable([[dx - 0.1, 1.05, dz - 0.05], [BL + 0.05, 1.3, dz - 0.1], [BL - 0.05, 1.55, dz + 0.05]], 0.012, 0);
    cable([[dx - 0.12, 1.0, dz + 0.04], [BL + 0.04, 1.45, dz + 0.2], [BL - 0.05, 1.7, dz + 0.1]], 0.009, 1);
    cable([[dx - 0.1, 0.98, dz - 0.1], [BL + 0.1, 1.15, dz - 0.4], [BL + 0.02, 1.62, dz - 0.25], [BL - 0.05, 1.5, dz - 0.15]], 0.008, 2);
    for (let i = 0; i < 6; i++) {
      const sx = dx + 0.05 + rnd() * 0.08, sz = dz - 0.12 + rnd() * 0.24;
      const ex = BL + 0.62 + rnd() * 0.35, ez = dz - 0.5 + rnd() * 1.0;
      cable([[sx, 0.98, sz], [BL + 0.55, 0.92 + rnd() * 0.04, sz + (ez - sz) * 0.3], [BL + 0.62, 0.6, sz + (ez - sz) * 0.6], [ex, 0.02, ez], [ex + 0.2 + rnd() * 0.3, 0.012, ez + (rnd() - 0.5) * 0.4]], 0.006 + rnd() * 0.006, i);
    }
    // 약병 (주황 갈색 병 + 흰 뚜껑 + 붙은 종이) — 나중에 하드 모드 진입용으로 반짝일 자리
    // (82차 사용자) 디테일을 올린 약병 (models.js makePillBottle: 속에 캡슐, 나사산, 톱니 뚜껑, 처방 종이)
    const pill = makePillBottle();
    // (83차) 자동 합치기에서 뺀다 — 합쳐진 원본은 숨김 층으로 옮겨져서, 복제한 확대 병의 몸통/뚜껑이 따로 안 보이는 일이 있었다
    pill.traverse((o) => (o.userData.noBake = true));
    pill.position.set(BL + 0.5, 0.932, bz0 + 1.3); // (50차) 세면기와 겹치지 않게 세면대 앞쪽 끝으로
    g.add(pill);
    g.userData.pillBottle = pill;
    g.userData.devScreen = scrMat;
    // (81차 하드모드) 약병이 하드모드 입구 — 문처럼 노란 화살표·빛으로 표시하고, 병보다 큰 보이지 않는 상자로 누르기 쉽게
    pill.traverse((o) => {
      if (!o.isMesh) return;
      o.material = o.material.clone();
      o.material.emissive = new THREE.Color(0xffc23a);
      o.material.emissiveIntensity = 0;
      pillMats.push(o.material);
    });
    pillHit = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.4, 0.34), new THREE.MeshBasicMaterial({ visible: false }));
    pillHit.position.copy(pill.position);
    pillHit.position.y += 0.05;
    g.add(pillHit);
    {
      const sh = new THREE.Shape();
      sh.moveTo(0, 0);
      sh.lineTo(0.09, 0.1);
      sh.lineTo(0.036, 0.1);
      sh.lineTo(0.036, 0.22);
      sh.lineTo(-0.036, 0.22);
      sh.lineTo(-0.036, 0.1);
      sh.lineTo(-0.09, 0.1);
      sh.closePath();
      const am = new THREE.MeshBasicMaterial({ color: 0xffcc33, transparent: true, opacity: 0, depthWrite: false, side });
      pillArrow = new THREE.Group();
      pillArrow.add(new THREE.Mesh(new THREE.ShapeGeometry(sh), am));
      const gl = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.5), new THREE.MeshBasicMaterial({ map: softDot(), color: 0xffaa22, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
      gl.position.set(0, 0.11, -0.01);
      pillArrow.add(gl);
      pillArrow.userData.mats = [am, gl.material];
      pillArrow.userData.baseY = pill.position.y + 0.12; // (89차 사용자) 화살표는 작게 — 병 바로 위에서 콕콕
      pillArrow.scale.setScalar(0.38);
      pillArrow.position.set(pill.position.x, pillArrow.userData.baseY, pill.position.z);
      pillArrow.renderOrder = 5;
      g.add(pillArrow);
    }
  }
  // (50차) 오래 방치된 화장실: 바닥 쓰레기·꽁초·찌그러진 캔·물웅덩이, 세면대 녹물 자국, 떨어진 타일 조각 (하드 모드의 깨끗한 화장실에는 없음)
  if (!clean) {
    const paperM = new THREE.MeshStandardMaterial({ color: 0x8f877a, roughness: 0.95 });
    for (let i = 0; i < 9; i++) {
      const m = new THREE.Mesh(new THREE.IcosahedronGeometry(0.03 + rnd() * 0.03, 0), paperM);
      m.scale.set(1, 0.6, 1.2);
      m.rotation.set(rnd() * 3, rnd() * 3, rnd() * 3);
      m.position.set(BL + 0.55 + rnd() * 1.9, 0.02, bz0 + 0.2 + rnd() * (BD - 0.5));
      g.add(m);
    }
    const buttM = new THREE.MeshStandardMaterial({ color: 0xb8a88a, roughness: 0.9 });
    for (let i = 0; i < 12; i++) {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.025, 6), buttM);
      m.rotation.set(Math.PI / 2, 0, rnd() * 6);
      m.position.set(BL + 0.5 + rnd() * 2.0, 0.004, bz0 + 0.2 + rnd() * (BD - 0.4));
      g.add(m);
    }
    const can = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.028, 0.09, 12), new THREE.MeshStandardMaterial(withGrit({ color: 0x5a1c18, metalness: 0.6, roughness: 0.4 }, 'metal')));
    can.rotation.set(Math.PI / 2, 0, 0.7);
    can.scale.set(1, 0.7, 1);
    can.position.set(0.35, 0.03, bz0 + 1.2);
    g.add(can);
    const puddleM = new THREE.MeshStandardMaterial({ color: 0x0c0a09, roughness: 0.05, metalness: 0.4, transparent: true, opacity: 0.75 });
    for (const [x, z, r] of [[BL + 0.75, bz0 + 1.0, 0.32], [BL + 1.3, bz0 + 2.3, 0.22], [0.2, bz0 + 0.6, 0.18]]) {
      const m = new THREE.Mesh(new THREE.CircleGeometry(r, 14), puddleM);
      m.rotation.x = -Math.PI / 2;
      m.scale.set(1, 0.6 + rnd() * 0.5, 1);
      m.position.set(x, 0.003, z);
      g.add(m);
    }
    const rustM = new THREE.MeshBasicMaterial({ color: 0x3a1a08, transparent: true, opacity: 0.55, depthWrite: false });
    for (const sz of sinkZs) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(0.03, 0.5), rustM);
      m.position.set(BL + 0.506, 0.62, sz + (rnd() - 0.5) * 0.1);
      m.rotation.y = Math.PI / 2;
      g.add(m);
    }
    const tileM = new THREE.MeshStandardMaterial({ color: 0x8a7a76, roughness: 0.7 });
    for (let i = 0; i < 10; i++) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.06 + rnd() * 0.12, 0.008, 0.05 + rnd() * 0.1), tileM);
      m.rotation.set((rnd() - 0.5) * 0.3, rnd() * 3, 0);
      const nearWall = rnd() < 0.5;
      m.position.set(nearWall ? BR - 0.08 - rnd() * 0.3 : BL + 0.6 + rnd() * 1.6, 0.006, nearWall ? bz0 + 0.3 + rnd() * 2.6 : bz0 + 0.3 + rnd() * 2.8);
      g.add(m);
    }
  }
  // 형광등 (분홍빛이 도는 흐린 빛, 가끔 지직)
  const tubeMat = new THREE.MeshStandardMaterial({ color: 0x9a8a88, emissive: clean ? 0xffc6d6 : 0xffd8d0, emissiveIntensity: 2.2 }); // (83차) 하드: 덜 빨간 연분홍
  const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 1.0, 8), tubeMat);
  tube.rotation.x = Math.PI / 2;
  tube.position.set(bmx + 0.2, BH - 0.04, bmz);
  g.add(tube);
  const fluo = new THREE.PointLight(clean ? 0xffb4c8 : 0xffd2c6, 7, 6, 1.5);
  fluo.position.set(bmx + 0.2, BH - 0.3, bmz);
  g.add(fluo);

  // 화장실 문 (통로 쪽으로 밀어 연다) — 문 전체가 살짝 반짝반짝 (누를 수 있는 것)
  const bathDoor = makeDoor();
  bathDoor.position.set(0, 0, bz0);
  bathDoor.rotation.y = Math.PI;
  g.add(bathDoor);
  const shine = [];
  bathDoor.traverse((o) => {
    if (o.isMesh && o.material && !o.material.isMeshBasicMaterial) {
      o.material = o.material.clone();
      o.material.emissive = new THREE.Color(0xffc23a);
      o.material.emissiveIntensity = 0;
      shine.push(o.material);
    }
  });

  // (50차) 누르라는 표시: 문 앞 위에서 아래를 가리키며 오르내리는 노란 화살표
  const arrow = new THREE.Group();
  {
    const sh = new THREE.Shape();
    sh.moveTo(0, 0);
    sh.lineTo(0.11, 0.12);
    sh.lineTo(0.045, 0.12);
    sh.lineTo(0.045, 0.26);
    sh.lineTo(-0.045, 0.26);
    sh.lineTo(-0.045, 0.12);
    sh.lineTo(-0.11, 0.12);
    sh.closePath();
    const am = new THREE.MeshBasicMaterial({ color: 0xffcc33, transparent: true, opacity: 0, depthWrite: false, side });
    const m = new THREE.Mesh(new THREE.ShapeGeometry(sh), am);
    arrow.add(m);
    const glow = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 0.6), new THREE.MeshBasicMaterial({ map: softDot(), color: 0xffaa22, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
    glow.position.set(0, 0.13, -0.01);
    arrow.add(glow);
    arrow.userData.mats = [am, glow.material];
    // (51차 사용자) 종이 수건함 아래에서 문손잡이를 가리킨다 (끝이 오른쪽 = 손잡이 쪽)
    // (53차 사용자) 아래에서 대각선 오른쪽 위로 손잡이(-0.38, 1.0)를 가리킨다
    arrow.position.set(-0.45, 0.93, bz0 + 0.1);
    arrow.rotation.set(0, 0.35, (Math.PI * 3) / 4);
    arrow.scale.setScalar(0.75);
    arrow.renderOrder = 5;
    g.add(arrow);
  }

  scene.add(g);

  const info = {
    bathZ: bz0,
    start: V(0.44, 1.6, bz1 - 0.36),
    startLook: V(-1.25, 1.22, bz0 + 0.25),
    doorAt: V(0, 1.62, bz0 + 0.55), // 문 앞에 선 자리
    outLook: V(0.55, 1.5, DOOR_Z), // 문을 열었을 때: 통로를 따라 살짝 오른쪽
    doorZ: DOOR_Z,
  };
  const st = { shine: 1, pillShine: 1 };
  // (60차 사용자) 게임 방 문을 차는 순간부터 복도의 모든 조명(클럽 푸른빛·달빛·작업등)이 게임 방까지 비추던 것 → 0.35초 만에 끔
  // 고정 조명은 매 프레임 처음 세기로 되돌린 뒤(아래 update 끝에서) 줄이므로 겹쳐서 계속 줄지 않는다
  const hallLights = [];
  g.traverse((o) => {
    if (o.isLight) {
      o.userData.i0 = o.intensity;
      hallLights.push(o);
    }
  });
  const update = (t, dt, camPos) => {
    for (const L of hallLights) L.intensity = L.userData.i0;
    const beat = t * (124 / 60);
    const flash = (ph) => Math.exp(-(((beat + ph) % 1) * 7));
    const swell = 0.5 + 0.5 * Math.sin(t * 0.9);
    // (55차) 푸른빛 조금 더 밝게(약 1.2배) + 테스트 배율. 반짝임은 군데군데(각자 박자 위상), 전체는 천천히 부풀었다 가라앉음
    // (58차 사용자) 화장실 안에는 클럽 푸른빛이 못 들어온다 — 조명은 벽을 뚫고 비추므로, 내가 화장실 안이면 문이 열린 만큼만
    const inBath = camPos && camPos.z > bz0 + 0.02;
    const doorOpen = Math.min(1, Math.abs(bathDoor.userData.hinge.rotation.y) / 1.2);
    const G = HALL_TUNE.glow * (inBath ? doorOpen : 1);
    const grp = Math.floor(beat / 2) % 3;
    for (const gl of pools) {
      const on = Math.floor(gl.ph) % 3 === grp ? 1 : 0.35;
      gl.m.material.opacity = Math.min(1, gl.base * (0.02 + flash(gl.ph * 0.25) * 0.7 * on) * (0.65 + swell * 0.35) * 1.1 * G);
    }
    for (const hz of haze) {
      const on = Math.floor(hz.ph) % 3 === grp ? 1 : 0.4;
      hz.m.material.opacity = Math.min(0.5, hz.base * (0.004 + flash(hz.ph * 0.2) * 0.08 * on) * (0.6 + swell * 0.4) * 1.1 * G);
    }
    for (const sw of sweeps) sw.m.material.opacity = (0.01 + flash(sw.ph) * 0.26) * (0.5 + swell * 0.5) * 1.2 * G;
    // (56차 사용자) 바탕에 깔리던 어두운 파랑을 없앰: 기본 세기를 거의 0 으로, 반짝일 때만 밝게
    blue1.intensity = (3 + flash(0) * 170 * (0.6 + swell * 0.4)) * G;
    blue2.intensity = (3 + flash(0.5) * 150 * (0.6 + (1 - swell) * 0.4)) * G;
    blue4.intensity = (3 + flash(0.75) * 150 * (0.6 + swell * 0.4)) * G;
    // 흰 작업등: 거의 그대로, 가까운 갓등은 가끔 지직
    const kf = Math.sin(t * 23) > 0.985 || (Math.sin(t * 0.41) > 0.96 && Math.random() < 0.3);
    keyNear.intensity = kf ? 2 : 11;
    for (const db of doorBulbs) {
      const f = Math.sin(t * 17 + db.ph * 7) > 0.992 ? 0.3 : 1;
      db.wash.material.opacity = db.base[0] * f;
      db.pool.material.opacity = db.base[1] * f;
      db.halo.material.opacity = db.base[2] * f;
    }
    upLight.intensity = clean ? 0 : (1 + flash(0) * 70 * (0.7 + swell * 0.3)) * G;
    shadowSpot.intensity = (6 + flash(0.1) * 200 * (0.6 + swell * 0.4)) * G;
    shadowSpot.position.z = midZ + Math.sin(t * 0.23) * 3.2;
    shadowSpot.position.x = railX + 3.0 + Math.sin(t * 0.17 + 1) * 0.5;
    shadowSpot.target.position.z = shadowSpot.position.z * 0.6 + midZ * 0.4;
    brightL.intensity = HALL_TUNE.bright ? 2.2 : 0;
    const flick = !clean && (Math.sin(t * 37) > 0.97 || (Math.sin(t * 0.7) > 0.93 && Math.random() < 0.4)); // 깨끗한 화장실의 형광등은 깜빡이지 않는다
    // (81차 사용자) 하드 화장실은 밝은 흰 형광등이 아니라 클럽 조명 — 붉은 자홍빛이 박자에 맞춰 부풀었다 가라앉는다
    // (83차 사용자) 너무 어둡고 너무 빨갰다 → 밝은 연분홍 빛이 박자에 맞춰 살짝만 부푼다 (어두워지지 않음)
    tubeMat.emissiveIntensity = clean ? 1.8 + flash(0.2) * 0.8 : flick ? 0.35 : 2.2;
    fluo.intensity = clean ? 6.5 + flash(0.2) * 2.5 : flick ? 1.2 : 7;
    redLamp.intensity = 6 * (0.9 + Math.sin(t * 11) * 0.05 + (Math.random() < 0.02 ? -0.5 : 0));
    if (g.userData.devScreen) g.userData.devScreen.emissiveIntensity = 0.45 + Math.random() * 0.25 + (Math.sin(t * 2.3) > 0.9 ? 0.6 : 0);
    // 문 전체가 살짝 반짝반짝 (은은한 숨 + 가끔 스치는 반짝임)
    // (50차) 다른 불빛에 묻히지 않게: 노란빛, 빠른 주기(약 0.9초), 더 세게 + 화살표 (문 연출 시작 1.2초 뒤부터)
    st.age = (st.age || 0) + dt;
    // (51차 사용자) 처음부터 빛나지 않고 5초쯤 기다렸다가 반짝 + 화살표 등장
    const show = st.shine * Math.min(1, Math.max(0, (st.age - 5) / 0.6));
    const pulse = 0.5 + 0.5 * Math.sin(t * 7);
    const sh = show * (0.006 + 0.026 * pulse); // (53차 사용자) 화살표가 있으니 문 노란 빛은 은은하게만
    for (const m of shine) m.emissiveIntensity = sh;
    {
      const b = Math.abs(Math.sin(t * 3.5)) * 0.042; // 대각선을 따라 손잡이 쪽으로 콕콕
      arrow.position.x = -0.45 - b;
      arrow.position.y = 0.93 - b;
    }
    arrow.userData.mats[0].opacity = show * 0.95;
    arrow.userData.mats[1].opacity = show * (0.35 + 0.35 * pulse);
    // (81차) 약병: 같은 표시 (화살표가 병을 향해 콕콕)
    if (pillArrow) {
      const showP = st.pillShine * Math.min(1, Math.max(0, (st.age - 5) / 0.6));
      pillArrow.position.y = pillArrow.userData.baseY + Math.abs(Math.sin(t * 3.5 + 1)) * 0.02;
      pillArrow.userData.mats[0].opacity = showP * 0.95;
      pillArrow.userData.mats[1].opacity = showP * (0.35 + 0.35 * pulse);
      for (const m of pillMats) m.emissiveIntensity = showP * (0.05 + 0.5 * pulse);
    }
    // (81차 하드모드) 비웃는 마네킹: 붉은 번쩍임에 맞춰 흐릿하게 드러난다
    for (const mm of mannMats) mm.m.emissiveIntensity = 0.1 + flash(mm.ph) * 1.5 * (0.7 + swell * 0.3) * G;
    if (smoker) smoker.update(t, dt, camPos);
    if (st.roomMode) {
      st.roomK = Math.min(1, (st.roomK || 0) + dt / 0.35);
      for (const L of hallLights) L.intensity *= 1 - st.roomK;
    }
  };
  // (57차 사용자) 게임 방에 들어간 뒤 복도를 지울 때 렉 → 장면에서는 바로 빼고, 모양·재질·그림 정리는 한 번에 조금씩 (프레임마다 나눠서)
  const dispose = () => {
    scene.remove(g);
    const list = new Set();
    g.traverse((o) => {
      if (o.geometry) list.add(o.geometry);
      const ms = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
      for (const m of ms) {
        list.add(m); // 그림(텍스처)은 다른 물건과 같이 쓰는 질감이 있을 수 있어 지우지 않는다 (작음)
      }
      if (o.shadow?.map) list.add(o.shadow.map);
    });
    const items = [...list];
    const step = () => {
      const t0 = performance.now();
      while (items.length && performance.now() - t0 < 3) items.pop().dispose();
      if (items.length) setTimeout(step, 30);
    };
    setTimeout(step, 400);
  };
  return { group: g, bathDoor, info, update, dispose, st, pill: pillHit ? { group: g.userData.pillBottle, hit: pillHit } : null };
}

// (81차 하드모드) 배를 잡고 웃으며 손가락질하는 마네킹 — 멀고 어두워 보이니 세밀함보다 큰 윤곽·자세 위주.
// 앞(+z)을 본다. 얼굴은 없고(매끈), 크게 찢어진 검은 입만. 골반은 좁고, 어깨·가슴이 넓은 역삼각 몸통으로 뒤로 젖힌 웃음 자세.
let _mannGeo = null;
function makeMannequin(mat, mouthM, rand, aim = new THREE.Vector3(0, 1.5, 5)) {
  if (!_mannGeo) {
    _mannGeo = {
      seg: new THREE.CylinderGeometry(1, 1, 1, 8),
      ball: new THREE.SphereGeometry(1, 10, 8),
      head: new THREE.SphereGeometry(0.105, 14, 12),
      jaw: new THREE.SphereGeometry(0.075, 10, 8),
      mouth: new THREE.CircleGeometry(0.05, 14),
      foot: new THREE.BoxGeometry(0.09, 0.05, 0.24),
    };
  }
  const G = _mannGeo;
  const m = new THREE.Group();
  const V3 = (a) => new THREE.Vector3(a[0], a[1], a[2]);
  // (85차 사용자) 공을 붙인 듯한 관절 대신: 양 끝이 둥글고 가운데가 살짝 불룩한 매끈한 한 덩어리 팔다리 (이웃 마디와 끝이 겹쳐 이어진다)
  const limb = (parent, a, b, r0, r1 = r0, bulge = 0.1) => {
    const d = V3(b).sub(V3(a));
    const L = d.length();
    const pts = [];
    for (let i = 0; i <= 4; i++) {
      const t = -Math.PI / 2 + (i / 4) * (Math.PI / 2);
      pts.push(new THREE.Vector2(Math.cos(t) * r0 + (i === 0 ? 0.0001 : 0), Math.sin(t) * r0));
    }
    for (let i = 1; i < 6; i++) {
      const k = i / 6;
      pts.push(new THREE.Vector2((r0 + (r1 - r0) * k) * (1 + bulge * Math.sin(Math.PI * k)), L * k));
    }
    for (let i = 0; i <= 4; i++) {
      const t = (i / 4) * (Math.PI / 2);
      pts.push(new THREE.Vector2(Math.cos(t) * r1 + (i === 4 ? 0.0001 : 0), L + Math.sin(t) * r1));
    }
    const seg = new THREE.Mesh(new THREE.LatheGeometry(pts, 10), mat);
    seg.position.set(a[0], a[1], a[2]);
    seg.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
    parent.add(seg);
  };
  // 다리: 넓게 벌리고 무릎을 굽힌 채 버팀 (웃음에 몸이 꺾인 자세)
  const lean = 0.5 + rand() * 0.14; // 몸통이 앞으로 숙는 정도
  for (const sx of [-1, 1]) {
    const hip = [sx * 0.085, 0.92, 0.0];
    const knee = [sx * 0.2, 0.5, 0.1 + sx * 0.02 * (rand() - 0.5)];
    const ankle = [sx * 0.25, 0.07, -0.02];
    limb(m, hip, knee, 0.078, 0.052, 0.14);
    limb(m, knee, ankle, 0.052, 0.034, 0.16);
    const foot = new THREE.Mesh(G.foot, mat);
    foot.position.set(ankle[0], 0.03, 0.06);
    foot.rotation.y = sx * 0.28;
    m.add(foot);
  }
  // 골반(좁은 타원) + 몸통: 허리는 가늘고 가슴·어깨가 넓다
  const pelvis = new THREE.Group();
  pelvis.position.set(0, 0.93, 0);
  pelvis.rotation.x = lean;
  m.add(pelvis);
  // (85차 사용자) 몸통은 공·원통을 붙이지 않고 한 덩어리로 깎는다: 골반 → 가는 허리 → 넓은 가슴 → 비스듬한 어깨 → 목, 앞뒤로 납작
  {
    const prof = [
      [0.0001, -0.11], [0.07, -0.1], [0.115, -0.06], [0.128, 0.0], [0.118, 0.07], [0.098, 0.15], [0.094, 0.21], [0.108, 0.28],
      [0.145, 0.36], [0.176, 0.44], [0.192, 0.51], [0.205, 0.57], [0.196, 0.615], [0.14, 0.66], [0.06, 0.69], [0.0001, 0.7],
    ].map(([x, y]) => new THREE.Vector2(x, y));
    const torso = new THREE.Mesh(new THREE.LatheGeometry(prof, 18), mat);
    torso.scale.set(1, 1, 0.62);
    pelvis.add(torso);
  }
  // 머리: 뒤로 크게 젖혀 웃는다 + 벌어진 턱 + 크게 찢어진 검은 입
  const neck = new THREE.Group();
  neck.position.set(0, 0.7, 0.01);
  neck.rotation.x = -(0.95 + rand() * 0.3);
  pelvis.add(neck);
  limb(neck, [0, -0.04, 0], [0, 0.12, 0], 0.045, 0.036, 0);
  const head = new THREE.Mesh(G.head, mat);
  head.scale.set(0.9, 1.1, 1);
  head.position.y = 0.19;
  neck.add(head);
  const jaw = new THREE.Mesh(G.jaw, mat);
  jaw.scale.set(1, 0.7, 0.9);
  jaw.position.set(0, 0.09, 0.05);
  jaw.rotation.x = 0.5;
  neck.add(jaw);
  const mouth = new THREE.Mesh(G.mouth, mouthM);
  mouth.scale.set(1.5, 1.0, 1);
  mouth.position.set(0, 0.145, 0.105);
  mouth.rotation.x = -0.15;
  neck.add(mouth);
  // 한 팔은 배를 잡는다 (팔꿈치는 뒤로 꺾이고 손은 배에 납작)
  {
    const S = [-0.2, 0.6, 0.0];
    const E = [-0.27, 0.32, 0.1];
    const H = [-0.05, 0.1, 0.17];
    limb(pelvis, S, E, 0.05, 0.036, 0.12);
    limb(pelvis, E, H, 0.036, 0.026, 0.1);
    const hand = new THREE.Mesh(G.ball, mat);
    hand.scale.set(0.05, 0.03, 0.05);
    hand.position.set(H[0], H[1], H[2] + 0.015);
    pelvis.add(hand);
  }
  // 손가락질하는 팔: 몸통 숙임과 상관없이 aim(마네킹 기준 좌표의 목표점, 87차: 내 눈)을 어깨에서 곧게 가리킨다
  {
    const th = pelvis.rotation.x;
    const sh = [0.2, 0.6, 0.0];
    const S = [sh[0], 0.93 + sh[1] * Math.cos(th), sh[1] * Math.sin(th)];
    const d = [aim.x - S[0], aim.y - S[1], aim.z - S[2]];
    const len = Math.hypot(...d);
    const at = (k) => [S[0] + (d[0] / len) * k, S[1] + (d[1] / len) * k, S[2] + (d[2] / len) * k];
    limb(m, S, at(0.26), 0.05, 0.036, 0.12);
    limb(m, at(0.26), at(0.5), 0.036, 0.027, 0.1);
    const fist = new THREE.Mesh(G.ball, mat);
    fist.scale.set(0.042, 0.04, 0.05);
    fist.position.set(...at(0.54));
    m.add(fist);
    limb(m, at(0.54), at(0.7), 0.011, 0.009, 0); // 쭉 뻗은 검지
  }
  return m;
}

// (81차 하드모드) 깨끗한 화장실 벽: 큰 타일(0.3m)·가는 줄눈·옅은 흐림뿐
function cleanTileTex(wm, hm, dark = false) {
  const PX = 110;
  const W = Math.max(64, Math.round(wm * PX));
  const H = Math.max(64, Math.round(hm * PX));
  const t = canvasTex(W, H, (c, w, h) => {
    const T = 0.3 * PX;
    c.fillStyle = dark ? '#5e6164' : '#a2a6aa';
    c.fillRect(0, 0, w, h);
    for (let i = 0; i * T < w; i++)
      for (let j = 0; j * T < h; j++) {
        const v = (dark ? 84 : 178) + rnd() * 6;
        c.fillStyle = `rgb(${v},${v + 2},${v + 4})`;
        c.fillRect(i * T + 1.5, h - (j + 1) * T + 1.5, T - 3, T - 3);
      }
    const gr = c.createLinearGradient(0, h, 0, 0);
    gr.addColorStop(0, 'rgba(40,44,50,0.10)');
    gr.addColorStop(1, 'rgba(255,255,255,0.0)');
    c.fillStyle = gr;
    c.fillRect(0, 0, w, h);
  });
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}

// 큰 네모 벽 타일 (분홍빛 도는 잿빛, 줄눈·얼룩·흘러내린 때). ceil = 천장 판(더 어둡고 누렇게)
function bigTileTex(rep, ceil = false, clean = false) {
  if (clean) {
    return canvasTex(128, 128, (c, w, h) => {
      c.fillStyle = '#7b7e80';
      c.fillRect(0, 0, w, h);
      const s = w / 2;
      for (let i = 0; i < 2; i++)
        for (let j = 0; j < 2; j++) {
          const v = 176 + rnd() * 5;
          c.fillStyle = `rgb(${v},${v + 1},${v + 3})`;
          c.fillRect(i * s + 2, j * s + 2, s - 4, s - 4);
        }
    }, rep);
  }
  return canvasTex(128, 128, (c, w, h) => {
    c.fillStyle = '#231c1b';
    c.fillRect(0, 0, w, h);
    const n = 2;
    const s = w / n;
    for (let i = 0; i < n; i++)
      for (let j = 0; j < n; j++) {
        const v = (ceil ? 70 : 120) + rnd() * 25;
        c.fillStyle = ceil ? `rgb(${v},${v * 0.92},${v * 0.78})` : `rgb(${v},${v * 0.88},${v * 0.86})`;
        c.fillRect(i * s + 2, j * s + 2, s - 4, s - 4);
      }
    for (let i = 0; i < 1800; i++) {
      c.fillStyle = rnd() < 0.65 ? `rgba(30,18,16,${rnd() * 0.3})` : `rgba(255,240,235,${rnd() * 0.06})`;
      c.fillRect(rnd() * w, rnd() * h, 1 + rnd() * 3, 1 + rnd() * 3);
    }
    for (let i = 0; i < 4; i++) {
      c.fillStyle = 'rgba(50,25,20,0.2)';
      c.fillRect(rnd() * w, rnd() * h * 0.4, 2 + rnd() * 4, h * 0.6);
    }
  }, rep);
}
// 체크 바닥 타일 (군데군데 깨져 떨어진 칸 — clean 이면 멀쩡)
function brokenFloorTex(rep, clean) {
  return canvasTex(128, 128, (c, w, h) => {
    const n = 4;
    const s = w / n;
    for (let i = 0; i < n; i++)
      for (let j = 0; j < n; j++) {
        const dark = (i + j) % 2;
        const v = dark ? 40 + rnd() * 10 : 105 + rnd() * 20;
        c.fillStyle = `rgb(${v},${v * 0.9},${v * 0.88})`;
        c.fillRect(i * s, j * s, s, s);
        c.fillStyle = 'rgba(10,6,6,0.6)';
        c.fillRect(i * s, j * s, s, 1);
        c.fillRect(i * s, j * s, 1, s);
        if (!clean && rnd() < 0.12) {
          c.fillStyle = '#16100e';
          c.beginPath();
          c.moveTo(i * s + rnd() * s * 0.3, j * s + rnd() * s * 0.3);
          c.lineTo(i * s + s - rnd() * s * 0.2, j * s + rnd() * s * 0.4);
          c.lineTo(i * s + s * 0.5 + rnd() * s * 0.4, j * s + s - rnd() * s * 0.2);
          c.fill();
        }
      }
    for (let i = 0; i < 1200; i++) {
      c.fillStyle = `rgba(15,8,6,${rnd() * 0.35})`;
      c.fillRect(rnd() * w, rnd() * h, 1 + rnd() * 4, 1 + rnd() * 2);
    }
  }, rep);
}
// 거울: 어둑하게 비치는 판 + 물때. 깨진 경우 가까운 쪽(오른쪽 끝)에 뾰족하게 뚫린 구멍과 방사형 금
function mirrorTex(clean) {
  const t = canvasTex(512, 192, (c, w, h) => {
    const gr = c.createLinearGradient(0, 0, w, h);
    gr.addColorStop(0, '#6a6466');
    gr.addColorStop(0.5, '#4c4a4e');
    gr.addColorStop(1, '#5e5658');
    c.fillStyle = gr;
    c.fillRect(0, 0, w, h);
    for (let i = 0; i < 30; i++) {
      c.fillStyle = `rgba(200,190,180,${rnd() * 0.05})`;
      c.beginPath();
      c.ellipse(rnd() * w, rnd() * h, 10 + rnd() * 50, 4 + rnd() * 20, rnd() * 3, 0, 7);
      c.fill();
    }
    c.fillStyle = 'rgba(30,20,15,0.4)';
    c.fillRect(0, h - 10, w, 10);
    if (clean) return;
    // 구멍: 가까운 쪽 (텍스처 오른쪽 = 방 안쪽 끝, 나와 가까움)
    const cx = w * 0.58, cy = h * 0.42; // (50차) 가까운 거울 장의 기계 바로 위
    c.globalCompositeOperation = 'destination-out';
    c.beginPath();
    const N = 17;
    for (let i = 0; i <= N; i++) {
      const a = (i / N) * Math.PI * 2;
      const r = (i % 2 ? 26 : 60) + rnd() * 28;
      const x = cx + Math.cos(a) * r * 1.2;
      const y = cy + Math.sin(a) * r;
      i ? c.lineTo(x, y) : c.moveTo(x, y);
    }
    c.fill();
    c.globalCompositeOperation = 'source-over';
    c.strokeStyle = 'rgba(220,220,225,0.5)';
    c.lineWidth = 1;
    for (let i = 0; i < 14; i++) {
      const a = rnd() * Math.PI * 2;
      let x = cx + Math.cos(a) * 60, y = cy + Math.sin(a) * 50;
      c.beginPath();
      c.moveTo(x, y);
      for (let k = 0; k < 4; k++) {
        x += Math.cos(a + (rnd() - 0.5) * 0.6) * (25 + rnd() * 30);
        y += Math.sin(a + (rnd() - 0.5) * 0.6) * (20 + rnd() * 25);
        c.lineTo(x, y);
      }
      c.stroke();
    }
  });
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}

// (50차) 오래 방치된 화장실 벽: 벽마다 하나뿐인 그림 (반복 없음). 0.3m 타일, 바닥 쪽으로 짙어지는 때,
// 깨진 타일(금), 떨어져 나간 타일(시멘트), 위에서 흘러내린 녹물, 곰팡이 얼룩, 긁힌 자국
function dirtyTileTex(wm, hm) {
  const PX = 130; // 1m 당 픽셀
  const W = Math.max(64, Math.round(wm * PX));
  const H = Math.max(64, Math.round(hm * PX));
  const t = canvasTex(W, H, (c, w, h) => {
    const T = 0.3 * PX;
    c.fillStyle = '#4a3e3a';
    c.fillRect(0, 0, w, h);
    for (let i = 0; i * T < w; i++)
      for (let j = 0; j * T < h; j++) {
        const x = i * T, y = h - (j + 1) * T;
        const r = rnd();
        if (r < 0.07) {
          // 떨어져 나간 타일: 거친 회색 시멘트
          c.fillStyle = `rgb(${52 + rnd() * 14},${46 + rnd() * 10},${42})`;
          c.fillRect(x + 2, y + 2, T - 4, T - 4);
          for (let k = 0; k < 60; k++) {
            c.fillStyle = `rgba(0,0,0,${rnd() * 0.4})`;
            c.fillRect(x + rnd() * T, y + rnd() * T, 2, 2);
          }
          continue;
        }
        const v = 112 + rnd() * 28;
        c.fillStyle = `rgb(${v},${v * 0.86},${v * 0.82})`;
        c.fillRect(x + 1, y + 1, T - 2, T - 2);
        if (r < 0.2) {
          // 금 간 타일
          c.strokeStyle = 'rgba(20,12,10,0.8)';
          c.lineWidth = 1.2;
          c.beginPath();
          let px = x + rnd() * T, py = y + 2;
          c.moveTo(px, py);
          for (let k = 0; k < 4; k++) {
            px += (rnd() - 0.5) * T * 0.5;
            py += T * 0.25;
            c.lineTo(px, py);
          }
          c.stroke();
          if (rnd() < 0.4) {
            c.fillStyle = 'rgba(40,28,24,0.9)';
            c.beginPath();
            c.moveTo(x + 2, y + 2);
            c.lineTo(x + 2 + T * (0.2 + rnd() * 0.3), y + 2);
            c.lineTo(x + 2, y + 2 + T * (0.2 + rnd() * 0.3));
            c.fill();
          }
        }
      }
    // 바닥 쪽으로 짙어지는 때
    const gr = c.createLinearGradient(0, h, 0, h * 0.35);
    gr.addColorStop(0, 'rgba(25,15,10,0.85)');
    gr.addColorStop(1, 'rgba(25,15,10,0)');
    c.fillStyle = gr;
    c.fillRect(0, 0, w, h);
    // 흘러내린 녹물·때 줄기
    for (let i = 0; i < w / 40; i++) {
      const x = rnd() * w;
      const len = h * (0.2 + rnd() * 0.6);
      const y0 = rnd() * h * 0.3;
      const g2 = c.createLinearGradient(0, y0, 0, y0 + len);
      g2.addColorStop(0, `rgba(${80 + rnd() * 40},${35 + rnd() * 20},10,0.5)`);
      g2.addColorStop(1, 'rgba(60,30,10,0)');
      c.fillStyle = g2;
      c.fillRect(x, y0, 2 + rnd() * 6, len);
    }
    // 곰팡이·얼룩
    for (let i = 0; i < (w * h) / 9000; i++) {
      const x = rnd() * w, y = h * (0.3 + rnd() * 0.7), r = 10 + rnd() * 45;
      const g3 = c.createRadialGradient(x, y, 0, x, y, r);
      g3.addColorStop(0, rnd() < 0.5 ? 'rgba(20,24,12,0.55)' : 'rgba(40,22,14,0.5)');
      g3.addColorStop(1, 'rgba(0,0,0,0)');
      c.fillStyle = g3;
      c.fillRect(x - r, y - r, r * 2, r * 2);
    }
    // 긁힌 자국
    c.strokeStyle = 'rgba(30,20,18,0.5)';
    for (let i = 0; i < w / 25; i++) {
      c.lineWidth = 0.6 + rnd();
      c.beginPath();
      const x = rnd() * w, y = rnd() * h;
      c.moveTo(x, y);
      c.lineTo(x + (rnd() - 0.5) * 60, y + (rnd() - 0.5) * 30);
      c.stroke();
    }
    for (let i = 0; i < (w * h) / 60; i++) {
      c.fillStyle = rnd() < 0.7 ? `rgba(20,12,10,${rnd() * 0.3})` : `rgba(255,240,230,${rnd() * 0.05})`;
      c.fillRect(rnd() * w, rnd() * h, 1 + rnd() * 2, 1 + rnd() * 2);
    }
  });
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}
// (50차) 칸막이 벽: 벗겨진 검붉은 페인트 + 긁어 쓴 낙서 + 녹
function scrawlTex(wm, hm) {
  const PX = 110;
  const t = canvasTex(Math.round(wm * PX), Math.round(hm * PX), (c, w, h) => {
    c.fillStyle = '#2a1b1a';
    c.fillRect(0, 0, w, h);
    for (let i = 0; i < 40; i++) {
      const x = rnd() * w, y = rnd() * h, r = 6 + rnd() * 30;
      c.fillStyle = `rgba(${60 + rnd() * 30},${55 + rnd() * 20},${50},${0.5 + rnd() * 0.4})`;
      c.beginPath();
      c.ellipse(x, y, r, r * (0.4 + rnd() * 0.6), rnd() * 3, 0, 7);
      c.fill();
    }
    c.strokeStyle = 'rgba(190,180,170,0.35)';
    for (let i = 0; i < 26; i++) {
      c.lineWidth = 0.8 + rnd() * 1.2;
      c.beginPath();
      let x = rnd() * w, y = h * (0.25 + rnd() * 0.5);
      c.moveTo(x, y);
      for (let k = 0; k < 5; k++) {
        x += (rnd() - 0.3) * 18;
        y += (rnd() - 0.5) * 16;
        c.lineTo(x, y);
      }
      c.stroke();
    }
    const gr = c.createLinearGradient(0, h, 0, h * 0.5);
    gr.addColorStop(0, 'rgba(15,8,6,0.8)');
    gr.addColorStop(1, 'rgba(15,8,6,0)');
    c.fillStyle = gr;
    c.fillRect(0, 0, w, h);
    for (let i = 0; i < (w * h) / 50; i++) {
      c.fillStyle = `rgba(0,0,0,${rnd() * 0.3})`;
      c.fillRect(rnd() * w, rnd() * h, 1 + rnd() * 2, 1 + rnd() * 2);
    }
  });
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}
