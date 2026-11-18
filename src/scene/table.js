// 샷건 테이블 (거의 정사각형, 앞뒤로 살짝 길다): 청록 펠트 + 흰 선(아이템 2x2 칸 네 개, "딜러"/"나" 칸, 가운데 타원)
// + 얇은 검은 테두리 + 탄 공개 막대 + 가운데를 바라보는 LED 전광판
//
// 위에서 본 배치 (x: 오른쪽, z: 내 쪽) — 사용자 그림(2026-11-11) 기준. 칸들이 서로 바짝 붙어 있다
//   [딜러 칸 2x2]     [딜러]     [딜러 칸 2x2]   ← 칸은 위아래로 길쭉, 테두리에 바짝
//               샷건(가운데 사선)  [탄 막대|||] [전광판]
//   [내 칸 2x2]        [나]       [내 칸 2x2]
import * as THREE from 'three';
import { grit, withGrit } from './grit.js';
import { TABLE_Y, makeShell } from './models.js';
import { Led } from './led.js';
import { animate, ease, wait } from './anim.js';

const T = TABLE_Y;
const V = (x, y, z) => new THREE.Vector3(x, y, z);

// 2026-11-13: 참고 GIF 사진에 맞춰(오차 약 2px) 앞뒤로 긴 테이블로 바꿈. 폭 1.1m · 길이 1.44m.
// 테이블 가운데는 z=TZ (딜러 쪽 끝은 예전 그대로 z≈-0.555, 내 쪽으로 길어졌다).
// 아래 상수/함수 중 L 로 시작하는 것은 테이블 그룹 안(가운데 기준) 좌표, export 된 위치 함수는 세상 좌표.
export const TZ = 0.165; // 테이블 가운데의 z
export const HALF_W = 0.55; // 펠트 반폭 (x)
export const HALF_D = 0.72; // 펠트 반길이 (z)
export const NEAR_Z = TZ + HALF_D; // 내 쪽 펠트 끝 (세상 z)
export const FAR_Z = TZ - HALF_D; // 딜러 쪽 펠트 끝 (세상 z)
export const RIM_W = 0.035; // 테두리 두께
export const RIM_TOP = T + 0.016; // 테두리 윗면 높이
export const CELL_X = 0.15; // 칸 하나의 가로
export const CELL_Z = 0.257; // 칸 하나의 세로 (내 시점에서 위아래로 길쭉)
const GRID_X = [-0.305, 0.305]; // 왼쪽/오른쪽 2x2 칸의 중심 x
// 가운데 띠(탄 막대) 폭만큼 떨어져 있고, 바깥쪽은 테두리와 조금 떨어져 있다 (GIF)
const SIDE_Z = { player: 0.1 + CELL_Z, dealer: -(0.1 + CELL_Z) };
export const ITEM_SCALE = 1.4; // 칸에 놓인 아이템 크기
export const RECT = { x: 0, w: 0.27, d: 0.155, z: 0.6 }; // "딜러"/"나" 칸: 양쪽 칸 사이, 테이블 끝 (z 는 가운데 기준)
export const STRIP = { x: 0.313, z: 0, cell: 0.0375, n: 8, w: 0.095 }; // 내 오른쪽 칸 바로 위 (z 는 가운데 기준)
const LBOARD = V(0.6, T, -0.02); // 전광판: 오른쪽 테두리 위, 탄 막대 옆 (가운데 기준)
export const BOARD_POS = LBOARD.clone().setZ(LBOARD.z + TZ);
const W = (v) => v.setZ(v.z + TZ); // 가운데 기준 → 세상 좌표

/** 아이템 칸의 테이블 위 위치 (slot 0~3 왼쪽 칸, 4~7 오른쪽 칸) */
function lSlot(side, slot) {
  const gx = GRID_X[slot < 4 ? 0 : 1];
  const c = slot % 4;
  const col = c % 2;
  const row = Math.floor(c / 2); // 0 = 가운데 쪽, 1 = 바깥 쪽
  const z = SIDE_Z[side] + (side === 'player' ? 1 : -1) * (row === 0 ? -CELL_Z / 2 : CELL_Z / 2);
  return V(gx - CELL_X / 2 + col * CELL_X, T, z);
}
export const slotPos = (side, slot) => W(lSlot(side, slot));
const lRect = (side) => V(RECT.x, T, side === 'player' ? RECT.z : -RECT.z);
export const rectPos = (side) => W(lRect(side));
// 가운데 원 문양의 반지름 (GIF: 칸을 가로지른다)
export const CIRCLE_R = 0.46;
// 총을 들었을 때 보이는 "딜러"/"나" 글자 크기
const LABEL = { w: 0.36, d: 0.17 };
// (GIF) "나" = 내 네모 칸 안, "딜러" = 딜러 네모 칸 바로 안쪽(원 안)
const lTarget = (side) => (side === 'player' ? V(0, T, RECT.z) : V(0, T, -(RECT.z - RECT.d / 2 - 0.09)));
export const targetPos = (side) => W(lTarget(side));
export const gridCenter = (side) => W(V(0, T, SIDE_Z[side]));
export const stripCenter = () => W(V(STRIP.x, T, STRIP.z));

// ───────── 총이 놓이는 자리 (가운데 사선, 총구는 딜러 쪽 오른쪽 위, 펌프는 오른쪽) ─────────
const MUZZLE_DIR = V(0.42, 0, -0.91).normalize();
const GUN_RIGHT = V(-MUZZLE_DIR.z, 0, MUZZLE_DIR.x); // 오른쪽
const G_Z = MUZZLE_DIR.clone().negate(); // 총의 로컬 z
const G_Y = GUN_RIGHT.clone().negate(); // 총의 로컬 y (펌프/아래가 오른쪽을 보도록)
const G_X = new THREE.Vector3().crossVectors(G_Y, G_Z); // 위쪽 (약실 창이 위를 본다)
export const GUN_REST = {
  pos: V(-0.03, T + 0.019, 0.01 + TZ),
  quat: new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(G_X, G_Y, G_Z)),
};

// 탄 막대가 들어가는 구멍
// (펠트와 틈이 거의 없게: 평소엔 그냥 테이블에 그려진 그림처럼 보인다)
const HOLE = { hx: (STRIP.cell * STRIP.n) / 2 + 0.0003, hz: STRIP.w / 2 + 0.0003 };
// (50차) 아이템 2x2 칸 묶음 네 곳은 따로 떼어 낸 판 — 라운드가 바뀌면 판째 내려가 가운데 밑으로 빠지고 새 판이 올라와 끼워진다
const GHOLE = { hx: CELL_X + 0.003, hz: CELL_Z + 0.003 };
const GRIDS = [];
for (const side of ['player', 'dealer']) for (const gx of GRID_X) GRIDS.push({ side, x: gx, z: SIDE_Z[side], left: gx < 0 });
// "딜러"/"나" 칸의 뚜껑 판: 흰 테두리 선까지 통째로 (보급 때 테이블 아래로 내려가 옆으로 빠진다)
export const RHOLE = { hx: RECT.w / 2 + 0.004, hz: RECT.d / 2 + 0.004 };
// 탄 막대를 둘러싼 큰 직사각형 (펠트 위에 그려진다). 가운데 원은 이 안에는 그리지 않는다
const STRIP_FRAME = { hx: HOLE.hx + 0.014, hz: HOLE.hz + 0.014 };

function makeFeltTexture() {
  const ppm = 1200;
  const W = Math.round(HALF_W * 2 * ppm);
  const H = Math.round(HALF_D * 2 * ppm);
  const cv = document.createElement('canvas');
  cv.width = W;
  cv.height = H;
  const c = cv.getContext('2d');
  const X = (x) => (x + HALF_W) * ppm;
  const Y = (z) => (z + HALF_D) * ppm;

  // 바탕: 청록 + 가장자리 어둡게 + 펠트 잡티
  const grad = c.createRadialGradient(W / 2, H * 0.5, 50, W / 2, H / 2, H * 0.62);
  // (41차 사용자) 당구대 같은 선명한 녹색이 아니라, 햇빛·담배 연기에 바랜 오래된 천 (누르스름하게 빠진 녹색)
  grad.addColorStop(0, '#26271f'); // (48차 사용자) 참고 GIF 처럼 초록이 아닌 바랜 잿빛(살짝 올리브)
  grad.addColorStop(0.6, '#1d1e18');
  grad.addColorStop(1, '#0a0b08');
  c.fillStyle = grad;
  c.fillRect(0, 0, W, H);
  for (let i = 0; i < 18000; i++) {
    c.fillStyle = Math.random() < 0.5 ? 'rgba(0,0,0,0.08)' : 'rgba(255,255,255,0.035)';
    c.fillRect(Math.random() * W, Math.random() * H, 2, 2);
  }
  for (let i = 0; i < 8; i++) {
    c.fillStyle = 'rgba(0,0,0,0.07)';
    c.beginPath();
    c.ellipse(Math.random() * W, Math.random() * H, 60 + Math.random() * 120, 30 + Math.random() * 60, Math.random() * 3, 0, Math.PI * 2);
    c.fill();
  }
  // (41차) 색이 고르지 않게 바랜 자리 (넓고 누르스름한 얼룩), 물 먹은 자국의 테두리
  for (let i = 0; i < 16; i++) {
    const x = Math.random() * W;
    const y = Math.random() * H;
    const r = 120 + Math.random() * 300;
    const g = c.createRadialGradient(x, y, r * 0.2, x, y, r);
    g.addColorStop(0, `rgba(150,142,96,${0.03 + Math.random() * 0.05})`);
    g.addColorStop(1, 'rgba(150,142,96,0)');
    c.fillStyle = g;
    c.fillRect(x - r, y - r, r * 2, r * 2);
  }
  for (let i = 0; i < 5; i++) {
    const x = Math.random() * W;
    const y = Math.random() * H;
    const rx = 70 + Math.random() * 130;
    c.strokeStyle = `rgba(30,24,14,${0.1 + Math.random() * 0.08})`;
    c.lineWidth = 2 + Math.random() * 3;
    c.beginPath();
    c.ellipse(x, y, rx, rx * (0.6 + Math.random() * 0.4), Math.random() * 3, 0, Math.PI * 2);
    c.stroke();
    c.fillStyle = 'rgba(40,34,20,0.05)';
    c.fill();
  }
  // 손이 닿는 양 끝(내 쪽·딜러 쪽)과 칸 둘레는 올이 닳아 허옇게
  for (const [y0, y1] of [[H, H - 0.13 * ppm], [0, 0.13 * ppm]]) {
    const g = c.createLinearGradient(0, y0, 0, y1);
    g.addColorStop(0, 'rgba(170,164,130,0.09)');
    g.addColorStop(1, 'rgba(196,190,160,0)');
    c.fillStyle = g;
    c.fillRect(0, Math.min(y0, y1), W, Math.abs(y1 - y0));
  }
  // 컵 자국 (끊어진 고리)
  for (let i = 0; i < 4; i++) {
    const x = Math.random() * W;
    const y = Math.random() * H;
    c.strokeStyle = `rgba(24,16,8,${0.14 + Math.random() * 0.1})`;
    c.lineWidth = 3 + Math.random() * 3;
    c.beginPath();
    const a0 = Math.random() * 6;
    c.arc(x, y, (0.03 + Math.random() * 0.008) * ppm, a0, a0 + 3.5 + Math.random() * 2.4);
    c.stroke();
  }
  // 질감 (2026-11-13): 오래 쓴 펠트 — 손때로 닳아 번들거리는 자리, 쓸린 자국, 담배빵, 얼룩
  for (let i = 0; i < 26; i++) {
    const x = Math.random() * W;
    const y = Math.random() * H;
    const r = 40 + Math.random() * 160;
    const g = c.createRadialGradient(x, y, 0, x, y, r);
    const dark = Math.random() < 0.7;
    g.addColorStop(0, dark ? `rgba(10,6,4,${0.08 + Math.random() * 0.14})` : `rgba(160,170,150,${0.03 + Math.random() * 0.04})`);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = g;
    c.fillRect(x - r, y - r, r * 2, r * 2);
  }
  c.lineCap = 'round';
  for (let i = 0; i < 260; i++) {
    const x = Math.random() * W;
    const y = Math.random() * H;
    const a = Math.random() * Math.PI * 2;
    const l = 15 + Math.random() * 90;
    c.strokeStyle = Math.random() < 0.6 ? `rgba(0,0,0,${0.06 + Math.random() * 0.1})` : `rgba(200,210,190,${0.03 + Math.random() * 0.05})`;
    c.lineWidth = 1 + Math.random() * 2.5;
    c.beginPath();
    c.moveTo(x, y);
    c.quadraticCurveTo(x + Math.cos(a + 0.4) * l * 0.5, y + Math.sin(a + 0.4) * l * 0.5, x + Math.cos(a) * l, y + Math.sin(a) * l);
    c.stroke();
  }
  for (let i = 0; i < 7; i++) {
    const x = Math.random() * W;
    const y = Math.random() * H;
    const r = 5 + Math.random() * 7;
    const g = c.createRadialGradient(x, y, 0, x, y, r * 2.2);
    g.addColorStop(0, 'rgba(8,4,2,0.85)');
    g.addColorStop(0.45, 'rgba(40,24,10,0.5)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = g;
    c.fillRect(x - r * 2.2, y - r * 2.2, r * 4.4, r * 4.4);
  }
  for (let i = 0; i < 60000; i++) {
    c.fillStyle = Math.random() < 0.5 ? 'rgba(0,0,0,0.13)' : 'rgba(255,255,255,0.045)';
    c.fillRect(Math.random() * W, Math.random() * H, 1 + Math.random() * 2, 1);
  }
  // 핏자국
  const blood = (x, z, r, n = 12) => {
    for (let i = 0; i < n; i++) {
      c.fillStyle = `rgba(${70 + Math.random() * 40},6,8,${0.22 + Math.random() * 0.22})`;
      c.beginPath();
      c.arc(X(x) + (Math.random() - 0.5) * r * ppm, Y(z) + (Math.random() - 0.5) * r * ppm, (0.2 + Math.random() * 0.5) * r * ppm * 0.5, 0, Math.PI * 2);
      c.fill();
    }
    for (let i = 0; i < 10; i++) {
      c.fillStyle = 'rgba(80,6,8,0.4)';
      c.beginPath();
      c.arc(X(x) + (Math.random() - 0.5) * r * 3 * ppm, Y(z) + (Math.random() - 0.5) * r * 3 * ppm, 2 + Math.random() * 5, 0, Math.PI * 2);
      c.fill();
    }
  };
  blood(0.08, -0.3, 0.07);
  blood(-0.42, 0.06, 0.045, 8);
  blood(0.05, 0.36, 0.03, 6);

  // 가운데 원 문양 (기능 없음): 아이템 칸을 가로질러 완전한 원으로 이어지고, 탄 막대 직사각형 안만 비워 둔다
  c.save();
  c.beginPath();
  c.rect(0, 0, W, H);
  c.rect(X(STRIP.x - STRIP_FRAME.hx - 0.012), Y(STRIP.z - STRIP_FRAME.hz - 0.012), (STRIP_FRAME.hx * 2 + 0.024) * ppm, (STRIP_FRAME.hz * 2 + 0.024) * ppm);
  c.clip('evenodd');
  c.strokeStyle = 'rgba(214,206,182,0.55)';
  c.lineWidth = 6;
  c.beginPath();
  c.arc(X(0), Y(0), CIRCLE_R * ppm, 0, Math.PI * 2);
  c.stroke();
  c.restore();

  // 흰 선: 아이템 칸 (칸을 가득 채우는 2x2) + "딜러"/"나" 칸
  c.strokeStyle = 'rgba(218,210,186,0.74)'; // (41차) 선도 누렇게 바램
  c.lineWidth = 6;
  c.lineJoin = 'round';
  const rect = (cx, cz, w, d) => c.strokeRect(X(cx - w / 2), Y(cz - d / 2), w * ppm, d * ppm);
  for (const side of ['player', 'dealer']) {
    for (const gx of GRID_X) {
      rect(gx, SIDE_Z[side], CELL_X * 2, CELL_Z * 2);
      c.beginPath();
      c.moveTo(X(gx), Y(SIDE_Z[side] - CELL_Z));
      c.lineTo(X(gx), Y(SIDE_Z[side] + CELL_Z));
      c.moveTo(X(gx - CELL_X), Y(SIDE_Z[side]));
      c.lineTo(X(gx + CELL_X), Y(SIDE_Z[side]));
      c.stroke();
    }
    const rp = lRect(side);
    rect(rp.x, rp.z, RECT.w, RECT.d);
  }
  // 탄 막대: 큰 직사각형 + 안에 세로 직사각형 8개 (일정한 간격, 가운데 선 없음)
  c.lineWidth = 6;
  rect(STRIP.x, STRIP.z, STRIP_FRAME.hx * 2, STRIP_FRAME.hz * 2);
  c.lineWidth = 4.5;
  for (let i = 0; i < STRIP.n; i++) {
    const cx = STRIP.x - (STRIP.cell * STRIP.n) / 2 + STRIP.cell * (i + 0.5);
    rect(cx, STRIP.z, STRIP.cell * 0.78, STRIP.w * 0.8);
  }

  // (41차) 그려진 선이 군데군데 벗겨지고 긁혔다: 천 색의 작은 조각을 온 면에 흩뿌린다 (천 위에서는 안 보이고 선 위에서만 벗겨져 보인다)
  for (let i = 0; i < 26000; i++) {
    c.fillStyle = Math.random() < 0.5 ? 'rgba(46,70,56,0.5)' : 'rgba(38,58,46,0.42)';
    c.fillRect(Math.random() * W, Math.random() * H, 2 + Math.random() * 6, 1 + Math.random() * 2.5);
  }
  for (let i = 0; i < 150; i++) {
    const x = Math.random() * W;
    const y = Math.random() * H;
    const a = Math.random() * Math.PI;
    const l = 20 + Math.random() * 70;
    c.strokeStyle = 'rgba(42,64,51,0.55)';
    c.lineWidth = 2 + Math.random() * 3;
    c.beginPath();
    c.moveTo(x, y);
    c.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l);
    c.stroke();
  }

  // 탄 막대 윗면은 펠트의 같은 자리를 그대로 잘라 쓴다 (이음매가 안 보이게)
  const plen = STRIP.cell * STRIP.n;
  const dcv = document.createElement('canvas');
  dcv.width = Math.round(plen * ppm);
  dcv.height = Math.round(STRIP.w * ppm);
  dcv.getContext('2d').drawImage(cv, X(STRIP.x - plen / 2), Y(STRIP.z - STRIP.w / 2), dcv.width, dcv.height, 0, 0, dcv.width, dcv.height);

  // "딜러"/"나" 칸 뚜껑 판 윗면도 펠트의 같은 자리를 잘라 쓴다
  const rtex = {};
  for (const side of ['player', 'dealer']) {
    const rp = lRect(side);
    const rc = document.createElement('canvas');
    rc.width = Math.round(RHOLE.hx * 2 * ppm);
    rc.height = Math.round(RHOLE.hz * 2 * ppm);
    rc.getContext('2d').drawImage(cv, X(rp.x - RHOLE.hx), Y(rp.z - RHOLE.hz), rc.width, rc.height, 0, 0, rc.width, rc.height);
    rtex[side] = new THREE.CanvasTexture(rc);
    rtex[side].colorSpace = THREE.SRGBColorSpace;
  }

  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  const dtex = new THREE.CanvasTexture(dcv);
  dtex.colorSpace = THREE.SRGBColorSpace;
  return { tex, dtex, rtex };
}

/** 구멍 뚫린 펠트 판 (탄 막대가 아래에서 올라올 수 있게) */
function makeFeltGeometry() {
  const s = new THREE.Shape();
  s.moveTo(-HALF_W, -HALF_D);
  s.lineTo(HALF_W, -HALF_D);
  s.lineTo(HALF_W, HALF_D);
  s.lineTo(-HALF_W, HALF_D);
  s.closePath();
  // 모양의 y = -z (판을 눕히면 y 가 -z 가 된다)
  const h = new THREE.Path();
  const cx = STRIP.x;
  const cy = -STRIP.z;
  h.moveTo(cx - HOLE.hx, cy - HOLE.hz);
  h.lineTo(cx - HOLE.hx, cy + HOLE.hz);
  h.lineTo(cx + HOLE.hx, cy + HOLE.hz);
  h.lineTo(cx + HOLE.hx, cy - HOLE.hz);
  h.closePath();
  s.holes.push(h);
  for (const gd of GRIDS) {
    const gh = new THREE.Path();
    const gy = -gd.z;
    gh.moveTo(gd.x - GHOLE.hx, gy - GHOLE.hz);
    gh.lineTo(gd.x - GHOLE.hx, gy + GHOLE.hz);
    gh.lineTo(gd.x + GHOLE.hx, gy + GHOLE.hz);
    gh.lineTo(gd.x + GHOLE.hx, gy - GHOLE.hz);
    gh.closePath();
    s.holes.push(gh);
  }
  for (const side of ['player', 'dealer']) {
    const rp = lRect(side);
    const rh = new THREE.Path();
    const ry = -rp.z;
    rh.moveTo(rp.x - RHOLE.hx, ry - RHOLE.hz);
    rh.lineTo(rp.x - RHOLE.hx, ry + RHOLE.hz);
    rh.lineTo(rp.x + RHOLE.hx, ry + RHOLE.hz);
    rh.lineTo(rp.x + RHOLE.hx, ry - RHOLE.hz);
    rh.closePath();
    s.holes.push(rh);
  }
  const geo = new THREE.ShapeGeometry(s);
  const pos = geo.attributes.position;
  const uv = geo.attributes.uv;
  for (let i = 0; i < pos.count; i++) {
    uv.setXY(i, (pos.getX(i) + HALF_W) / (HALF_W * 2), (pos.getY(i) + HALF_D) / (HALF_D * 2));
  }
  return geo;
}

function labelTexture(text) {
  const cv = document.createElement('canvas');
  cv.width = 512;
  cv.height = 256;
  const c = cv.getContext('2d');
  c.fillStyle = 'rgba(245,243,235,0.95)';
  c.font = `bold ${text.length > 1 ? 185 : 200}px "Malgun Gothic", "Apple SD Gothic Neo", sans-serif`;
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.shadowColor = 'rgba(255,255,255,0.6)';
  c.shadowBlur = 18;
  c.fillText(text, 256, 136);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function buildTable(scene) {
  const group = new THREE.Group();
  group.position.z = TZ; // 테이블 가운데
  scene.add(group);

  // 펠트
  const feltTex = makeFeltTexture();
  const felt = new THREE.Mesh(makeFeltGeometry(), new THREE.MeshStandardMaterial(withGrit({ map: feltTex.tex, roughness: 0.95 }, 'cloth')));
  felt.material.bumpMap = grit('cloth').bump.clone();
  felt.material.bumpMap.needsUpdate = true;
  felt.material.bumpMap.repeat.set(9, 12);
  felt.material.bumpScale = 1.2;
  felt.rotation.x = -Math.PI / 2;
  felt.position.y = T;
  felt.receiveShadow = true;
  group.add(felt);

  // (50차) 칸 묶음 판 네 개: 펠트와 같은 재질·같은 그림 자리(UV 를 테이블 좌표로) → 이음매 없이 붙어 보인다. 밑은 얕은 암흑 구덩이
  const grids = [];
  for (const gd of GRIDS) {
    const pg = new THREE.Group();
    pg.position.set(gd.x, T, gd.z);
    const geo = new THREE.PlaneGeometry(GHOLE.hx * 2, GHOLE.hz * 2);
    const pp = geo.attributes.position;
    const uv = geo.attributes.uv;
    for (let i = 0; i < pp.count; i++) uv.setXY(i, (gd.x + pp.getX(i) + HALF_W) / (HALF_W * 2), (-gd.z + pp.getY(i) + HALF_D) / (HALF_D * 2));
    const top = new THREE.Mesh(geo, felt.material);
    top.rotation.x = -Math.PI / 2;
    top.receiveShadow = true;
    const slab = new THREE.Mesh(new THREE.BoxGeometry(GHOLE.hx * 2 - 0.0005, 0.008, GHOLE.hz * 2 - 0.0005), new THREE.MeshStandardMaterial({ color: 0x1e1f1a, roughness: 0.9 }));
    slab.position.y = -0.0042;
    pg.add(top, slab);
    group.add(pg);
    // (52차) 구덩이를 깊게 — 판이 구덩이 바닥과 같은 높이까지 내려가 검게 깜빡이던 것(면이 겹침) 수정
    const pit = new THREE.Mesh(new THREE.BoxGeometry(GHOLE.hx * 2 + 0.004, 0.3, GHOLE.hz * 2 + 0.004), new THREE.MeshBasicMaterial({ color: 0x000000, side: THREE.BackSide }));
    pit.position.set(gd.x, T - 0.15, gd.z);
    group.add(pit);
    // (53차 사용자) 테이블 속은 암흑: 구멍 밑에 옅은 검은 막을 여러 겹 — 깊이 내려갈수록 막을 많이 지나 점점 까맣게 묻힌다 (판·아이템 모두)
    for (let k = 1; k <= 6; k++) {
      const veil = new THREE.Mesh(
        new THREE.PlaneGeometry(GHOLE.hx * 2 + 0.004, GHOLE.hz * 2 + 0.004),
        new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.32, depthWrite: false }),
      );
      veil.rotation.x = -Math.PI / 2;
      veil.position.set(gd.x, T - 0.012 - k * 0.016, gd.z);
      veil.renderOrder = 2;
      group.add(veil);
    }
    grids.push({ ...gd, panel: pg, home: pg.position.clone() });
  }

  // 얇은 검은 테두리 (가죽 덧댄 고무 느낌)
  const rimMat = new THREE.MeshStandardMaterial(withGrit({ color: 0x24221f, roughness: 0.55, metalness: 0.25 }, 'rubber'));
  const RW = RIM_W;
  const RH = 0.032;
  const rimY = RIM_TOP - RH / 2;
  const rails = [
    [HALF_W * 2 + RW * 2, RH, RW, 0, -HALF_D - RW / 2],
    [HALF_W * 2 + RW * 2, RH, RW, 0, HALF_D + RW / 2],
    [RW, RH, HALF_D * 2, -HALF_W - RW / 2, 0],
    [RW, RH, HALF_D * 2, HALF_W + RW / 2, 0],
  ];
  for (const [w, h, d, x, z] of rails) {
    const r = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), rimMat);
    r.position.set(x, rimY, z);
    r.castShadow = true;
    r.receiveShadow = true;
    group.add(r);
  }
  // (44차 디테일) 테두리: 안쪽 가장자리를 따라 박힌 황동 징(한 번에 그리는 묶음), 네 귀의 황동 덧쇠와 못, 닳아 드러난 바깥 모서리, 테이프로 때운 자리 둘
  {
    const brass = new THREE.MeshStandardMaterial(withGrit({ color: 0x8f733a, metalness: 0.85, roughness: 0.42 }, 'metal'));
    const pts = [];
    const STEP = 0.17; // (51차 사용자) 너무 많았다 → 절반 아래로 → (52차) 20% 더 줄임
    for (let x = -HALF_W + 0.03; x <= HALF_W - 0.03 + 1e-6; x += STEP) for (const sz of [-1, 1]) pts.push([x, sz * (HALF_D + RW * 0.24)]);
    for (let z = -HALF_D + 0.03; z <= HALF_D - 0.03 + 1e-6; z += STEP) for (const sx of [-1, 1]) pts.push([sx * (HALF_W + RW * 0.24), z]);
    const tacks = new THREE.InstancedMesh(new THREE.SphereGeometry(0.0034, 8, 5, 0, Math.PI * 2, 0, Math.PI / 2), brass, pts.length);
    const mt = new THREE.Matrix4();
    pts.forEach(([x, z], i) => tacks.setMatrixAt(i, mt.makeScale(1, 0.55, 1).setPosition(x, RIM_TOP - 0.0002, z)));
    tacks.castShadow = false;
    group.add(tacks);
    for (const sx of [-1, 1])
      for (const sz of [-1, 1]) {
        const cx = sx * (HALF_W + RW / 2);
        const cz = sz * (HALF_D + RW / 2);
        const a = new THREE.Mesh(new THREE.BoxGeometry(RW + 0.004, 0.0016, 0.085), brass);
        a.position.set(cx, RIM_TOP + 0.0006, cz - sz * 0.025);
        const b = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.0016, RW + 0.004), brass);
        b.position.set(cx - sx * 0.025, RIM_TOP + 0.0006, cz);
        const side1 = new THREE.Mesh(new THREE.BoxGeometry(0.0016, RH * 0.9, 0.07), brass);
        side1.position.set(sx * (HALF_W + RW + 0.0006), rimY, cz - sz * 0.02);
        const side2 = new THREE.Mesh(new THREE.BoxGeometry(0.07, RH * 0.9, 0.0016), brass);
        side2.position.set(cx - sx * 0.02, rimY, sz * (HALF_D + RW + 0.0006));
        group.add(a, b, side1, side2);
        for (const [dx, dz] of [[0, 0.05], [0.05, 0], [0, 0]]) {
          const nail = new THREE.Mesh(new THREE.CylinderGeometry(0.0026, 0.0026, 0.0012, 8), new THREE.MeshStandardMaterial({ color: 0x4a3a1c, metalness: 0.8, roughness: 0.5 }));
          nail.position.set(cx - sx * dx, RIM_TOP + 0.0016, cz - sz * dz);
          group.add(nail);
        }
      }
    // 닳아 드러난 바깥 위 모서리 (가는 밝은 줄)
    const wear = new THREE.MeshStandardMaterial({ color: 0x4f4a42, roughness: 0.7 });
    for (const sz of [-1, 1]) {
      const w = new THREE.Mesh(new THREE.BoxGeometry(HALF_W * 2 - 0.1, 0.0012, 0.0014), wear);
      w.position.set(0, RIM_TOP - 0.0002, sz * (HALF_D + RW - 0.0004));
      group.add(w);
    }
    for (const sx of [-1, 1]) {
      const w = new THREE.Mesh(new THREE.BoxGeometry(0.0014, 0.0012, HALF_D * 2 - 0.1), wear);
      w.position.set(sx * (HALF_W + RW - 0.0004), RIM_TOP - 0.0002, 0);
      group.add(w);
    }
    // 찢어진 데를 테이프로 감아 때운 자리
    const tape = new THREE.MeshStandardMaterial({ color: 0x3d3a34, roughness: 0.92 });
    for (const [x, z, alongX, len] of [[-HALF_W - RW / 2, -0.21, false, 0.05], [0.31, -HALF_D - RW / 2, true, 0.038]]) {
      const tp = new THREE.Mesh(new THREE.BoxGeometry(alongX ? len : RW + 0.003, RH + 0.002, alongX ? RW + 0.003 : len), tape);
      tp.position.set(x, rimY, z);
      tp.rotation.y = 0.04;
      group.add(tp);
    }
  }
  // 테이블 몸통(옆판 + 밑판)과 다리
  const bodyMat = new THREE.MeshStandardMaterial(withGrit({ color: 0x141210, roughness: 0.8 }, 'wood'));
  const OW = HALF_W * 2 + RW * 2;
  const OD = HALF_D * 2 + RW * 2;
  const skirt = [
    [OW, 0.12, 0.02, 0, -OD / 2 + 0.01],
    [OW, 0.12, 0.02, 0, OD / 2 - 0.01],
    [0.02, 0.12, OD, -OW / 2 + 0.01, 0],
    [0.02, 0.12, OD, OW / 2 - 0.01, 0],
  ];
  for (const [w, h, d, x, z] of skirt) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), bodyMat);
    m.position.set(x, T - 0.075, z);
    group.add(m);
  }
  const bottom = new THREE.Mesh(new THREE.BoxGeometry(OW, 0.02, OD), bodyMat);
  bottom.position.y = T - 0.33; // (53차) 내려간 판이 밑판에 가려 사라지지 않게 구덩이보다 아래로
  group.add(bottom);
  for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([a, b]) => [a * (OW / 2 - 0.05), b * (OD / 2 - 0.05)])) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.07, T - 0.14, 0.07), bodyMat);
    leg.position.set(x, (T - 0.14) / 2, z);
    group.add(leg);
  }

  // ───────── "딜러"/"나" 칸: 뚜껑 판 + 그 밑의 어두운 구덩이 (보급 상자가 여기로 올라온다) ─────────
  const rects = {};
  for (const side of ['player', 'dealer']) {
    const rp = lRect(side);
    const dir = side === 'player' ? 1 : -1; // 테이블 끝(바깥) 방향
    // 구덩이: 가운데 쪽으로는 뚜껑이 숨을 만큼, 바깥쪽으로는 테이블 몸통 안쪽 벽까지
    const inner = rp.z - dir * (RHOLE.hz + RECT.d + 0.03);
    const outer = dir * (HALF_D + RIM_W - 0.022);
    const pit = new THREE.Mesh(
      new THREE.BoxGeometry(RHOLE.hx * 2 + 0.01, 0.11, Math.abs(outer - inner)),
      new THREE.MeshBasicMaterial({ color: 0x000000, side: THREE.BackSide }), // (50차 사용자) 테이블 속은 완전한 암흑
    );
    pit.position.set(rp.x, T - 0.0555, (inner + outer) / 2);
    group.add(pit);
    const lid = new THREE.Group();
    lid.position.set(rp.x, T, rp.z);
    const top = new THREE.Mesh(new THREE.PlaneGeometry(RHOLE.hx * 2, RHOLE.hz * 2), new THREE.MeshStandardMaterial({ map: feltTex.rtex[side], roughness: 0.95 }));
    top.rotation.x = -Math.PI / 2;
    top.receiveShadow = true;
    const slab = new THREE.Mesh(new THREE.BoxGeometry(RHOLE.hx * 2 - 0.0005, 0.008, RHOLE.hz * 2 - 0.0005), new THREE.MeshStandardMaterial({ color: 0x1e1f1a, roughness: 0.9 }));
    slab.position.y = -0.0042;
    lid.add(top, slab);
    group.add(lid);
    rects[side] = { lid, pit, dir, home: lid.position.clone() };
  }

  // ───────── 탄 공개 막대: 축에 고정된 채 제자리에서 휙 뒤집힌다 ─────────
  const plen = STRIP.cell * STRIP.n;
  const well = new THREE.Mesh(
    new THREE.BoxGeometry(HOLE.hx * 2, 0.11, HOLE.hz * 2),
    new THREE.MeshBasicMaterial({ color: 0x000000, side: THREE.BackSide }), // (50차 사용자) 탄 막대가 뒤집힐 때 보이는 속도 완전한 암흑
  );
  well.position.set(STRIP.x, T - 0.055, STRIP.z);
  group.add(well);

  const drum = new THREE.Group();
  const DRUM_Y = T - 0.0055;
  drum.position.set(STRIP.x, DRUM_Y, STRIP.z);
  const dbody = new THREE.Mesh(new THREE.BoxGeometry(plen, 0.011, STRIP.w), new THREE.MeshStandardMaterial({ color: 0x1a1a1e, metalness: 0.6, roughness: 0.4 }));
  const dtop = new THREE.Mesh(new THREE.PlaneGeometry(plen, STRIP.w), new THREE.MeshStandardMaterial({ map: feltTex.dtex, roughness: 0.95 }));
  dtop.rotation.x = -Math.PI / 2;
  dtop.position.y = 0.0057;
  dtop.receiveShadow = true;
  const dbottom = new THREE.Mesh(new THREE.PlaneGeometry(plen, STRIP.w), new THREE.MeshStandardMaterial({ color: 0x2a2a30, metalness: 0.7, roughness: 0.35 }));
  dbottom.rotation.x = Math.PI / 2;
  dbottom.position.y = -0.0057;
  // 가로축 (막대 양 끝 축)
  const axle = new THREE.Mesh(new THREE.CylinderGeometry(0.0035, 0.0035, plen + 0.02, 10), new THREE.MeshStandardMaterial({ color: 0x555555, metalness: 1, roughness: 0.3 }));
  axle.rotation.z = Math.PI / 2;
  drum.add(dbody, dtop, dbottom, axle);
  const under = new THREE.Group(); // 막대 밑면에 붙은 탄들
  drum.add(under);
  group.add(drum);

  const qTex = labelTexture('?');
  const setDrumShells = (types) => {
    under.clear();
    for (let i = 0; i < STRIP.n; i++) {
      const x = -plen / 2 + STRIP.cell * (i + 0.5);
      const sock = new THREE.Mesh(new THREE.BoxGeometry(0.027, 0.002, 0.058), new THREE.MeshStandardMaterial({ color: 0x0c0c0e }));
      sock.position.set(x, -0.0065, 0);
      under.add(sock);
      const t = types === 'hidden' ? 'hidden' : types[i];
      if (t === 'hidden') {
        const cap = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.016, 0.05), new THREE.MeshStandardMaterial({ color: 0x2c2c33, roughness: 0.6 }));
        cap.position.set(x, -0.014, 0);
        const q = new THREE.Mesh(new THREE.PlaneGeometry(0.026, 0.026), new THREE.MeshBasicMaterial({ map: qTex, transparent: true }));
        q.rotation.x = Math.PI / 2;
        q.position.set(x, -0.0225, 0);
        under.add(cap, q);
      } else if (t) {
        const s = makeShell(t);
        // 탄을 앞뒤(z)로 눕히고, 탄두(금속 부분)는 내 쪽
        s.rotation.x = Math.PI / 2;
        s.position.set(x, -0.018, -0.029);
        under.add(s);
      }
    }
  };

  /** 막대가 축에 고정된 채 제자리에서 "삭" 뒤집혀 탄을 보여주고, hold 동안 기다렸다가 다시 "삭" 덮는다 */
  const FLIP_MS = 200;
  const flipStrip = async (types, { onWhirr, onClack, hold } = {}) => {
    setDrumShells(types);
    onWhirr?.();
    await animate(FLIP_MS, (k) => (drum.rotation.x = Math.PI * k), ease.inOut);
    onClack?.();
    await hold?.();
    onWhirr?.();
    await animate(FLIP_MS, (k) => (drum.rotation.x = Math.PI * (1 - k)), ease.inOut);
    onClack?.();
    drum.rotation.x = 0;
  };

  // ───────── LED 전광판: 오른쪽 가장자리에서 테이블 가운데를 바라본다 ─────────
  const led = new Led();
  const board = new THREE.Group();
  board.position.copy(LBOARD);
  board.lookAt(V(0, T, LBOARD.z)); // +z(화면) 가 가운데(-x)를 향한다
  // (52차 사용자, 참고 GIF) 새것 같던 몸통 → 녹슬고 때 탄 두꺼운 쇠 상자
  const housingMat = new THREE.MeshStandardMaterial(withGrit({ color: 0x4a3d31, metalness: 0.45, roughness: 0.78 }, 'metal'));
  const tilt = new THREE.Group();
  tilt.position.y = 0.062;
  tilt.rotation.x = -0.32; // 살짝 위를 본다
  const housing = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.09, 0.045), housingMat);
  housing.castShadow = true;
  const bezel = new THREE.Mesh(new THREE.BoxGeometry(0.166, 0.076, 0.003), new THREE.MeshStandardMaterial({ color: 0x050505, roughness: 0.8 }));
  bezel.position.z = 0.0235;
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.156, 0.068), new THREE.MeshBasicMaterial({ map: led.texture, toneMapped: false }));
  screen.position.z = 0.0262;
  tilt.add(housing, bezel, screen);
  // (52차) 화면을 두르는 두툼한 쇠 테 (모서리가 닳고 녹 번짐)
  {
    const rimM = new THREE.MeshStandardMaterial(withGrit({ color: 0x5a4a3a, metalness: 0.5, roughness: 0.7 }, 'metal'));
    for (const [w, h, x, y] of [[0.176, 0.008, 0, 0.0385], [0.176, 0.008, 0, -0.0385], [0.008, 0.07, 0.084, 0], [0.008, 0.07, -0.084, 0]]) {
      const r = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.007), rimM);
      r.position.set(x, y, 0.026);
      tilt.add(r);
    }
  }
  for (const x of [-0.081, 0.081]) {
    const sc = new THREE.Mesh(new THREE.CylinderGeometry(0.0035, 0.0035, 0.003, 8), new THREE.MeshStandardMaterial({ color: 0x777777, metalness: 1 }));
    sc.rotation.x = Math.PI / 2;
    sc.position.set(x, 0.037, 0.0245);
    tilt.add(sc);
  }
  // (43차 디테일) 네 귀 나사, 화면 아래 이름판과 붉은 전원 불, 위쪽 식히는 틈, 옆 손잡이 쇠, 뒤에서 늘어진 전선 두 가닥, 받침 볼트
  {
    const steelB = new THREE.MeshStandardMaterial({ color: 0x77777a, metalness: 1, roughness: 0.35 });
    const darkB = new THREE.MeshStandardMaterial({ color: 0x070707, roughness: 0.8 });
    for (const [x, y] of [[-0.081, -0.037], [0.081, -0.037]]) {
      const sc = new THREE.Mesh(new THREE.CylinderGeometry(0.0035, 0.0035, 0.003, 8), steelB);
      sc.rotation.x = Math.PI / 2;
      sc.position.set(x, y, 0.0245);
      tilt.add(sc);
    }
    const plate = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.004, 0.0012), new THREE.MeshStandardMaterial({ color: 0x8a7a48, metalness: 0.8, roughness: 0.4 }));
    plate.position.set(-0.055, -0.0412, 0.0232);
    tilt.add(plate);
    const pw = new THREE.Mesh(new THREE.SphereGeometry(0.0016, 8, 6), new THREE.MeshStandardMaterial({ color: 0x300404, emissive: 0xff2a1a, emissiveIntensity: 2.2 }));
    pw.position.set(0.07, -0.0412, 0.0236);
    tilt.add(pw);
    for (let i = 0; i < 9; i++) {
      const slit = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.0012, 0.03), darkB);
      slit.position.set(-0.048 + i * 0.012, 0.0452, -0.002);
      tilt.add(slit);
    }
    for (const sx of [-1, 1]) {
      const h1 = new THREE.Mesh(new THREE.BoxGeometry(0.004, 0.05, 0.006), steelB);
      h1.position.set(sx * 0.094, 0, 0);
      tilt.add(h1);
      for (const y of [-0.025, 0.025]) {
        const j = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.005, 0.008), steelB);
        j.position.set(sx * 0.092, y, 0);
        tilt.add(j);
      }
    }
    const cableM = new THREE.MeshStandardMaterial({ color: 0x0b0b0b, roughness: 0.7 });
    for (const [x0, x1, sag] of [[-0.03, -0.06, 0.03], [0.02, 0.05, 0.045]]) {
      const curve = new THREE.CatmullRomCurve3([V(x0, 0.075, -0.02), V((x0 + x1) / 2, 0.06 - sag, -0.06), V(x1, 0.012, -0.075), V(x1 * 1.1, -0.04, -0.07)]);
      const cb = new THREE.Mesh(new THREE.TubeGeometry(curve, 16, 0.0028, 6), cableM);
      cb.castShadow = true;
      board.add(cb);
    }
    for (const sx of [-1, 1]) {
      const bolt = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.004, 6), steelB);
      bolt.position.set(sx * 0.058, 0.031, 0.012);
      board.add(bolt);
    }
  }
  const foot = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.03, 0.05), housingMat);
  foot.position.y = 0.015;
  board.add(tilt, foot);
  const boardLight = new THREE.PointLight(0x40ff70, 0.12, 0.4, 2);
  boardLight.position.set(0, 0.06, 0.08);
  board.add(boardLight);
  group.add(board);
  group.updateMatrixWorld(true);
  const screenWorld = screen.getWorldPosition(new THREE.Vector3());
  const screenNormal = V(0, 0, 1).applyQuaternion(screen.getWorldQuaternion(new THREE.Quaternion()));

  // ───────── "딜러" / "나" 글씨 (총을 들었을 때만) ─────────
  const labels = {};
  const pickRects = {};
  for (const [side, text] of [['dealer', '딜러'], ['player', '나']]) {
    const m = new THREE.Mesh(
      // 2026-11-12: 글자를 더 크게
      new THREE.PlaneGeometry(LABEL.w, LABEL.d),
      new THREE.MeshBasicMaterial({ map: labelTexture(text), transparent: true, opacity: 0, depthWrite: false }),
    );
    m.rotation.x = -Math.PI / 2;
    m.position.copy(lTarget(side)).add(V(0, 0.001, 0));
    group.add(m);
    labels[side] = m;
    // 누르는 칸도 더 크게 (글자보다 넉넉히)
    // (73차 사용자) 딜러 칸은 멀어서 화면에 납작하게 보인다 → 세로(앞뒤)로 길고 조금 넓게 (딜러 쪽으로 더 늘림)
    const dl = side === 'dealer';
    const hit = new THREE.Mesh(new THREE.PlaneGeometry(LABEL.w * (dl ? 1.45 : 1.25), LABEL.d * (dl ? 2.4 : 1.45)), new THREE.MeshBasicMaterial({ visible: false }));
    hit.rotation.x = -Math.PI / 2;
    hit.position.copy(lTarget(side)).add(V(0, 0.002, dl ? -0.06 : 0));
    hit.userData.pick = { type: 'rect', target: side === 'dealer' ? 'opponent' : 'self' };
    hit.visible = false;
    group.add(hit);
    pickRects[side] = hit;
  }
  const showLabels = (on) => {
    for (const side of ['dealer', 'player']) {
      const mat = labels[side].material;
      const from = mat.opacity;
      animate(250, (k) => (mat.opacity = from + ((on ? 1 : 0) - from) * k));
      pickRects[side].visible = on;
    }
  };

  return {
    group,
    led,
    screenWorld,
    screenNormal,
    stripCenter: stripCenter(),
    flipStrip,
    showLabels,
    pickRects: [pickRects.dealer, pickRects.player],
    rects,
    grids,
  };
}

export { wait };
