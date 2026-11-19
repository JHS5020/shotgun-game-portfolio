// 질감 (2026-11-13 사용자: "해상도는 높은데 물건들 자체에 질감이 있게" — 백룸·리썰컴퍼니 같은 느낌).
// 화면을 뭉개지 않고, 물건 표면에 때·긁힘·얼룩·결을 입힌다. 외부 그림 파일 없이 캔버스로 만든다.
// 질감은 회색(밝을수록 원래 색)이라 재질 색과 곱해진다 → 같은 질감을 모든 색에 같이 쓴다.
// 확대될 때는 가장 가까운 픽셀(Nearest)로 보여서 뭉개지지 않고 거칠게 보인다.
import * as THREE from 'three';

const SIZE = 128;
const cache = {};

/** 같은 결과가 나오는 난수 (질감 모양이 새로고침마다 바뀌지 않게) */
function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/** 여러 크기의 얼룩을 겹친 바탕 (value noise 비슷하게) */
function blotches(c, R, n, rMin, rMax, dark, light) {
  for (let i = 0; i < n; i++) {
    const x = R() * SIZE;
    const y = R() * SIZE;
    const r = rMin + R() * (rMax - rMin);
    const a = R() < 0.6 ? `rgba(0,0,0,${dark * (0.4 + R() * 0.6)})` : `rgba(255,255,255,${light * (0.4 + R() * 0.6)})`;
    // 이어 붙여도 이음새가 안 보이게 상하좌우로 한 번씩 더 찍는다
    for (const dx of [-SIZE, 0, SIZE]) {
      for (const dy of [-SIZE, 0, SIZE]) {
        const g = c.createRadialGradient(x + dx, y + dy, 0, x + dx, y + dy, r);
        g.addColorStop(0, a);
        g.addColorStop(1, 'rgba(0,0,0,0)');
        c.fillStyle = g;
        c.fillRect(x + dx - r, y + dy - r, r * 2, r * 2);
      }
    }
  }
}

function speckle(c, R, n, a) {
  for (let i = 0; i < n; i++) {
    c.fillStyle = R() < 0.55 ? `rgba(0,0,0,${a * R()})` : `rgba(255,255,255,${a * 0.6 * R()})`;
    c.fillRect(Math.floor(R() * SIZE), Math.floor(R() * SIZE), 1, 1);
  }
}

function scratches(c, R, n, len, a) {
  c.lineWidth = 1;
  for (let i = 0; i < n; i++) {
    const x = R() * SIZE;
    const y = R() * SIZE;
    const ang = R() * Math.PI * 2;
    const l = len * (0.3 + R());
    c.strokeStyle = R() < 0.5 ? `rgba(255,255,255,${a})` : `rgba(0,0,0,${a * 1.2})`;
    c.beginPath();
    c.moveTo(x, y);
    c.lineTo(x + Math.cos(ang) * l, y + Math.sin(ang) * l);
    c.stroke();
  }
}

function make(kind) {
  const cv = document.createElement('canvas');
  cv.width = cv.height = SIZE;
  const c = cv.getContext('2d');
  if (kind === 'steel') return makeSteel();
  const R = rng({ metal: 11, wood: 23, cloth: 37, skin: 41, paint: 53, wall: 67, rubber: 79 }[kind] ?? 5);
  c.fillStyle = '#e4e4e4';
  c.fillRect(0, 0, SIZE, SIZE);
  switch (kind) {
    case 'metal': // 쇠: 손때·녹 얼룩 + 잔긁힘이 많다
      blotches(c, R, 30, 6, 28, 0.5, 0.12);
      blotches(c, R, 14, 3, 9, 0.6, 0);
      scratches(c, R, 120, 16, 0.35);
      speckle(c, R, 2600, 0.5);
      break;
    case 'wood': // 나무: 가로 결 + 옹이 + 닳은 자국
      for (let y = 0; y < SIZE; y++) {
        const v = Math.sin(y * 0.55 + Math.sin(y * 0.09) * 3) * 0.5 + 0.5;
        c.fillStyle = `rgba(0,0,0,${0.1 + v * 0.38})`;
        c.fillRect(0, y, SIZE, 1);
      }
      blotches(c, R, 18, 4, 20, 0.45, 0.12);
      scratches(c, R, 60, 12, 0.3);
      speckle(c, R, 1800, 0.45);
      break;
    case 'cloth': // 천(장갑): 올 무늬 + 손때 얼룩
      for (let y = 0; y < SIZE; y += 2) {
        c.fillStyle = 'rgba(0,0,0,0.06)';
        c.fillRect(0, y, SIZE, 1);
      }
      for (let x = 0; x < SIZE; x += 2) {
        c.fillStyle = 'rgba(0,0,0,0.04)';
        c.fillRect(x, 0, 1, SIZE);
      }
      blotches(c, R, 26, 5, 24, 0.38, 0.05);
      speckle(c, R, 2000, 0.35);
      break;
    case 'skin': // 얼굴: 얼룩덜룩 + 잔주름 같은 점
      blotches(c, R, 34, 6, 30, 0.3, 0.1);
      blotches(c, R, 40, 2, 5, 0.35, 0);
      speckle(c, R, 2200, 0.3);
      break;
    case 'rubber': // 테이블 테두리: 닳고 갈라진 고무·가죽
      blotches(c, R, 28, 4, 22, 0.45, 0.15);
      scratches(c, R, 100, 9, 0.35);
      speckle(c, R, 3000, 0.5);
      break;
    case 'wall': // 벽·바닥: 거친 콘크리트 + 물때
      blotches(c, R, 40, 6, 40, 0.4, 0.1);
      for (let i = 0; i < 18; i++) {
        const x = R() * SIZE;
        const g = c.createLinearGradient(0, 0, 0, SIZE);
        g.addColorStop(0, 'rgba(0,0,0,0.25)');
        g.addColorStop(1, 'rgba(0,0,0,0)');
        c.fillStyle = g;
        c.fillRect(x, 0, 1 + R() * 3, SIZE * (0.3 + R() * 0.7));
      }
      speckle(c, R, 3000, 0.45);
      break;
    default: // paint: 칠이 벗겨지고 때 탄 물건 (소품 공통)
      blotches(c, R, 28, 5, 26, 0.45, 0.12);
      scratches(c, R, 70, 12, 0.32);
      speckle(c, R, 2400, 0.45);
  }
  const map = new THREE.CanvasTexture(cv);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.magFilter = THREE.NearestFilter; // 가까이 봐도 뭉개지지 않고 거칠게
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.anisotropy = 4;
  map.userData.opaque = true; // (76차) 완전히 불투명한 그림 — 합치기(bake.js)가 투명 재질도 합쳐도 되는지 판단할 때
  const bump = map.clone();
  bump.colorSpace = THREE.NoColorSpace;
  bump.needsUpdate = true;
  return { map, bump };
}

/**
 * (78차) 닳은 쇠(수갑·톱): 한 방향으로 난 가는 연마 결 + 손이 많이 닿는 곳의 반들반들 닳은 줄 + 손때·지문 얼룩 + 녹 슨 작은 점 + 깊게 팬 긁힘.
 * 색(map) 말고 거칠기(roughnessMap)도 같이 — 닳은 곳은 반짝이고 손때 낀 곳은 탁하게 빛을 받는다.
 */
function makeSteel() {
  const R = rng(97);
  const cv = document.createElement('canvas');
  cv.width = cv.height = SIZE;
  const c = cv.getContext('2d');
  const rv = document.createElement('canvas'); // 거칠기: 밝을수록 거침
  rv.width = rv.height = SIZE;
  const r = rv.getContext('2d');
  c.fillStyle = '#e2e2e2';
  c.fillRect(0, 0, SIZE, SIZE);
  r.fillStyle = '#b4b4b4';
  r.fillRect(0, 0, SIZE, SIZE);
  // 연마 결: 가로로 가는 줄이 촘촘히 (밝고 어두운 줄이 섞임)
  for (let y = 0; y < SIZE; y++) {
    const v = R();
    c.fillStyle = v < 0.5 ? `rgba(0,0,0,${0.03 + R() * 0.07})` : `rgba(255,255,255,${0.03 + R() * 0.06})`;
    c.fillRect(0, y, SIZE, 1);
    r.fillStyle = `rgba(${v < 0.5 ? '255,255,255' : '0,0,0'},${0.04 + R() * 0.08})`;
    r.fillRect(0, y, SIZE, 1);
  }
  // 반들반들 닳은 줄 (손이 쓸고 지나간 자리): 밝고 매끈
  for (let i = 0; i < 7; i++) {
    const y = R() * SIZE;
    const h = 3 + R() * 9;
    for (const dy of [-SIZE, 0, SIZE]) {
      const g = c.createLinearGradient(0, y + dy - h, 0, y + dy + h);
      g.addColorStop(0, 'rgba(255,255,255,0)');
      g.addColorStop(0.5, `rgba(255,255,255,${0.12 + R() * 0.12})`);
      g.addColorStop(1, 'rgba(255,255,255,0)');
      c.fillStyle = g;
      c.fillRect(0, y + dy - h, SIZE, h * 2);
      const gr = r.createLinearGradient(0, y + dy - h, 0, y + dy + h);
      gr.addColorStop(0, 'rgba(0,0,0,0)');
      gr.addColorStop(0.5, 'rgba(0,0,0,0.45)');
      gr.addColorStop(1, 'rgba(0,0,0,0)');
      r.fillStyle = gr;
      r.fillRect(0, y + dy - h, SIZE, h * 2);
    }
  }
  // 손때·지문 얼룩: 어둡고 탁함
  for (let i = 0; i < 16; i++) {
    const x = R() * SIZE;
    const y = R() * SIZE;
    const rad = 4 + R() * 14;
    for (const dx of [-SIZE, 0, SIZE])
      for (const dy of [-SIZE, 0, SIZE]) {
        const g = c.createRadialGradient(x + dx, y + dy, 0, x + dx, y + dy, rad);
        g.addColorStop(0, `rgba(40,34,28,${0.18 + R() * 0.2})`);
        g.addColorStop(1, 'rgba(0,0,0,0)');
        c.fillStyle = g;
        c.fillRect(x + dx - rad, y + dy - rad, rad * 2, rad * 2);
        const gr = r.createRadialGradient(x + dx, y + dy, 0, x + dx, y + dy, rad);
        gr.addColorStop(0, 'rgba(255,255,255,0.5)');
        gr.addColorStop(1, 'rgba(255,255,255,0)');
        r.fillStyle = gr;
        r.fillRect(x + dx - rad, y + dy - rad, rad * 2, rad * 2);
      }
  }
  // 지문 같은 잔 동심 줄 몇 개
  c.lineWidth = 1;
  for (let i = 0; i < 4; i++) {
    const x = R() * SIZE;
    const y = R() * SIZE;
    for (let k = 2; k < 8; k += 1.6) {
      c.strokeStyle = 'rgba(30,26,22,0.12)';
      c.beginPath();
      c.ellipse(x, y, k * 1.3, k, R() * 3, 0, Math.PI * 2);
      c.stroke();
    }
  }
  // 녹 슨 작은 점 (갈색, 거침)
  for (let i = 0; i < 70; i++) {
    const x = R() * SIZE;
    const y = R() * SIZE;
    const s = 0.6 + R() * 1.8;
    c.fillStyle = `rgba(${90 + R() * 40},${48 + R() * 20},${24},${0.35 + R() * 0.4})`;
    c.beginPath();
    c.arc(x, y, s, 0, Math.PI * 2);
    c.fill();
    r.fillStyle = 'rgba(255,255,255,0.8)';
    r.beginPath();
    r.arc(x, y, s, 0, Math.PI * 2);
    r.fill();
  }
  // 깊게 팬 긁힘: 밝은 줄(쇠 속살) + 옆 그늘
  for (let i = 0; i < 26; i++) {
    const x = R() * SIZE;
    const y = R() * SIZE;
    const a = (R() - 0.5) * 1.2;
    const l = 8 + R() * 26;
    const ex = x + Math.cos(a) * l;
    const ey = y + Math.sin(a) * l;
    c.strokeStyle = 'rgba(0,0,0,0.3)';
    c.beginPath();
    c.moveTo(x, y + 1);
    c.lineTo(ex, ey + 1);
    c.stroke();
    c.strokeStyle = `rgba(255,255,255,${0.35 + R() * 0.3})`;
    c.beginPath();
    c.moveTo(x, y);
    c.lineTo(ex, ey);
    c.stroke();
    r.strokeStyle = 'rgba(0,0,0,0.6)';
    r.beginPath();
    r.moveTo(x, y);
    r.lineTo(ex, ey);
    r.stroke();
  }
  speckle(c, R, 1400, 0.3);
  const tex = (cvs, color) => {
    const t = new THREE.CanvasTexture(cvs);
    if (color) t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.magFilter = THREE.NearestFilter;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.anisotropy = 4;
    t.userData.opaque = true;
    return t;
  };
  const map = tex(cv, true);
  const bump = map.clone();
  bump.colorSpace = THREE.NoColorSpace;
  bump.needsUpdate = true;
  return { map, bump, rough: tex(rv, false) };
}

/** kind: metal | steel | wood | cloth | skin | rubber | wall | paint */
export function grit(kind = 'paint') {
  if (!cache[kind]) cache[kind] = make(kind);
  return cache[kind];
}

/** 재질 옵션에 질감을 붙인다. 이미 map 이 있으면 bump 만 */
export function withGrit(opts = {}, kind) {
  const k = kind ?? ((opts.metalness ?? 0) >= 0.5 ? 'metal' : 'paint');
  const t = grit(k);
  const out = { ...opts };
  if (!out.map) out.map = t.map;
  if (!out.bumpMap) {
    out.bumpMap = t.bump;
    out.bumpScale = k === 'metal' || k === 'steel' ? 0.6 : 0.9;
  }
  if (t.rough && !out.roughnessMap) {
    // 거칠기 지도(0.3~0.9 정도)를 곱하므로 기본 거칠기를 올려 평균을 맞춘다
    out.roughnessMap = t.rough;
    out.roughness = Math.min(1, (opts.roughness ?? 0.3) * 1.55);
  }
  return out;
}
