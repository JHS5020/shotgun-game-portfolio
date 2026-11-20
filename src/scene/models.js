// 3D 모델: 외부 파일 없이 기본 도형으로 만든다. (나중에 직접 만든 모델로 교체할 자리)
// 아이템 모델은 "세운 상태"로 만들고, userData.restRot 으로 테이블에 눕힌다.
import * as THREE from 'three';
import { animate } from './anim.js';
import { withGrit } from './grit.js';

export const TABLE_Y = 0.825; // 테이블(펠트) 윗면 높이

// 모든 재질에 때·긁힘 질감을 입힌다 (kind 를 주면 그 질감: metal/wood/cloth/skin/rubber/paint)
const M = (color, opts = {}, kind) => new THREE.MeshStandardMaterial(withGrit({ color, roughness: 0.6, metalness: 0.1, ...opts }, kind));
const glow = (color, intensity = 2) =>
  new THREE.MeshStandardMaterial({ color: 0x000000, emissive: color, emissiveIntensity: intensity });

function mesh(geo, mat, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

// ───────── 탄 (세로로 선 상태, 바닥이 y=0) ─────────
// 2026-11-13: 너무 진하지 않게 채도를 낮춤 (빨강·파랑 구분은 쉽게). 색은 여기서만 바꾸면 된다
export const SHELL_COLORS = { live: 0x9e3a34, blank: 0x3c5f9c, unknown: 0x4a4a52 };

export function makeShell(type = 'unknown') {
  const g = new THREE.Group();
  const bodyMat = M(SHELL_COLORS[type], { roughness: 0.4, emissive: SHELL_COLORS[type], emissiveIntensity: 0.12 });
  g.add(mesh(new THREE.CylinderGeometry(0.0115, 0.0115, 0.046, 14), bodyMat, 0, 0.035, 0));
  // (50차) 황동은 거친 질감(범프) 없이 매끈하게 — 반짝이는 쇠에 잔 질감이 있으면 화면이 아주 살짝만 흔들려도
  // 반사광이 픽셀마다 켜졌다 꺼졌다 하며 "울렁울렁 떨리는" 것처럼 보였다 (탄 확인·약실 확인)
  const brass = new THREE.MeshStandardMaterial({ color: 0xc9a24a, metalness: 0.8, roughness: 0.42, side: THREE.DoubleSide });
  // (53차 사용자: 탄 아랫부분이 지글지글) 원인 = 황동·밑동 턱·뇌관의 바닥 면이 같은 높이에 겹쳐 있었고(면 겹침), 아주 가는 홈·주름 띠는 화소보다 얇았다.
  // → 황동은 한 덩어리 회전체(밑동 턱 포함)로, 뇌관만 따로(겹치는 면 없이), 가는 홈·주름 띠는 뺌
  const prof = [
    [0.0042, 0],
    [0.0134, 0],
    [0.0134, 0.0022],
    [0.0125, 0.0028],
    [0.0125, 0.012],
    [0.0112, 0.012],
  ].map(([x, y]) => new THREE.Vector2(x, y));
  g.add(mesh(new THREE.LatheGeometry(prof, 24), brass, 0, 0, 0));
  g.add(mesh(new THREE.CylinderGeometry(0.0042, 0.0042, 0.0016, 14), new THREE.MeshStandardMaterial({ color: 0x9a958a, metalness: 0.8, roughness: 0.45 }), 0, 0.0002, 0));
  const shade = new THREE.MeshStandardMaterial({ color: 0x000000, transparent: true, opacity: 0.32, roughness: 0.8 });
  for (let i = 0; i < 3; i++) {
    const cr = mesh(new THREE.BoxGeometry(0.02, 0.0004, 0.0007), shade, 0, 0.0582, 0);
    cr.rotation.y = (i * Math.PI) / 3;
    g.add(cr);
  }
  g.add(mesh(new THREE.CylinderGeometry(0.0018, 0.0018, 0.0005, 8), shade, 0, 0.0583, 0));
  g.userData.setType = (t) => {
    bodyMat.color.setHex(SHELL_COLORS[t]);
    bodyMat.emissive.setHex(SHELL_COLORS[t]);
  };
  g.userData.bodyMat = bodyMat;
  return g;
}

// ───────── 산탄총 (총구 -z, 바깥 그룹에서 0.75배) ─────────
export const GUN_SX = 0.82;
export const GUN_SY = 0.85;
/** (71차) 미터 단위 UV(Extrude 등)를 촘촘하게 — 질감 한 장이 물건 하나에 크게 늘어나 보이지 않게 */
function uvScale(geo, k) {
  const uv = geo.attributes.uv;
  if (!uv) return geo;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * k, uv.getY(i) * k);
  uv.needsUpdate = true;
  return geo;
}
export function makeGun() {
  const outer = new THREE.Group();
  const g = new THREE.Group();
  // 2026-11-13 사용자: 총이 전체적으로 더 얇게 — 길이는 그대로, 폭(GUN_SX)·위아래 높이(GUN_SY)만 줄인다
  g.scale.set(0.75 * GUN_SX, 0.75 * GUN_SY, 0.75);
  outer.add(g);

  const metal = M(0x26262b, { metalness: 0.85, roughness: 0.38 });
  const barrelMat = M(0x26262b, { metalness: 0.85, roughness: 0.32 });
  const wood = M(0x4e2c1b, { roughness: 0.7 }, 'wood');
  const dark = M(0x050505, { roughness: 0.9 });

  // ── 총 모양 (2026-11-13 디자인 개선: 치수·총열 축·펌프·잘리는 자리는 그대로, 생김새만 다듬음) ──
  const steel = M(0x3a3a40, { metalness: 0.9, roughness: 0.3 });
  const woodDark = M(0x341c11, { roughness: 0.75 }, 'wood');
  const rubber = M(0x101010, { roughness: 0.95 }, 'rubber');
  // 몸통(리시버): 각진 상자 위에 둥근 등 + 아래 방아쇠 뭉치
  // (39차 사용자) 약실 창이 "가려졌다 사라지는" 게 아니라 진짜로 열리게: 몸통 오른쪽에 실제 구멍(약실 공간)을 내고,
  // 그 구멍을 막는 노리쇠 덮개가 펌프를 당기면 뒤(개머리판 쪽)로 밀려 들어가며 열린다. 탄은 그 공간 안에 놓여 있다.
  // 구멍: x -0.002~0.025(깊이), y -0.008~0.019, z -0.066~0.006
  g.add(mesh(new THREE.BoxGeometry(0.023, 0.058, 0.2), metal, -0.0135, -0.008, 0)); // 왼쪽 절반(통짜)
  g.add(mesh(new THREE.BoxGeometry(0.027, 0.029, 0.2), metal, 0.0115, -0.0225, 0)); // 오른쪽: 구멍 아래
  g.add(mesh(new THREE.BoxGeometry(0.027, 0.002, 0.2), metal, 0.0115, 0.02, 0)); // 구멍 위
  g.add(mesh(new THREE.BoxGeometry(0.027, 0.027, 0.034), metal, 0.0115, 0.0055, -0.083)); // 구멍 앞
  g.add(mesh(new THREE.BoxGeometry(0.027, 0.027, 0.094), metal, 0.0115, 0.0055, 0.053)); // 구멍 뒤 (덮개가 이 속으로 들어간다)
  const topGeo = new THREE.CylinderGeometry(0.025, 0.025, 0.2, 14, 1, false, Math.PI / 2, Math.PI);
  topGeo.rotateX(Math.PI / 2); // 축을 총 길이 방향(z)으로, 둥근 면이 위로
  g.add(mesh(topGeo, metal, 0, 0.021, 0));
  g.add(mesh(new THREE.BoxGeometry(0.03, 0.02, 0.1), metal, 0, -0.046, 0.04)); // 방아쇠 뭉치
  g.add(mesh(new THREE.BoxGeometry(0.052, 0.006, 0.19), steel, 0, -0.012, 0)); // 옆구리 띠 (닳아 번들거림)
  for (const z of [-0.085, 0.085]) {
    const pin = mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.053, 8), steel, 0, 0.004, z); // 몸통을 꿰는 핀
    pin.rotation.z = Math.PI / 2;
    g.add(pin);
  }
  const rear = mesh(new THREE.BoxGeometry(0.012, 0.007, 0.012), steel, 0, 0.049, 0.07); // 가늠자
  g.add(rear);
  // 총열/탄창 관은 톱으로 잘리는 자리(CUT_Z, 펌프 바로 앞)에서 앞뒤 두 조각. 앞 조각은 복구 연출용으로 재질을 따로 둔다
  const CUT_Z = -0.36;
  const frontMat = barrelMat.clone();
  const frontTubeMat = metal.clone();
  // 복구 연출(2026-11-14 사용자: 투명도만 바꾸지 말고 안개 속에서 서서히 드러나듯): 잡음 무늬로 군데군데부터 생겨나고,
  // (2026-11-14) 흰 안개 빛 없이 검은 쇠가 군데군데 채워지듯. dis 1 = 다 보임, 0 = 없음
  const dis = { value: 1 };
  for (const mat of [frontMat, frontTubeMat]) dissolvable(mat, dis);
  // 그림자도 같은 무늬로 생겨난다 (그림자가 먼저 다 나와 버리지 않게)
  const disDepth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  const disDist = new THREE.MeshDistanceMaterial();
  dissolvable(disDepth, dis);
  dissolvable(disDist, dis);
  const BACK = { z1: -0.1 };
  const barrel = mesh(new THREE.CylinderGeometry(0.015, 0.016, BACK.z1 - CUT_Z, 16), barrelMat, 0, 0.02, (BACK.z1 + CUT_Z) / 2);
  barrel.rotation.x = Math.PI / 2;
  const FRONT = { len: 0.6 + CUT_Z, z0: CUT_Z };
  const tip = mesh(new THREE.CylinderGeometry(0.015, 0.015, FRONT.len, 16), frontMat, 0, 0.02, FRONT.z0 - FRONT.len / 2);
  tip.rotation.x = Math.PI / 2;
  // (tip 의 로컬: +y = 개머리판 쪽, -z = 위) 총구 테 + 가늠쇠 — 잘리면 같이 떨어져 나간다
  tip.add(mesh(new THREE.CylinderGeometry(0.0175, 0.0175, 0.016, 16), frontMat, 0, -FRONT.len / 2 + 0.008, 0));
  tip.add(mesh(new THREE.SphereGeometry(0.0038, 8, 6), frontMat, 0, -FRONT.len / 2 + 0.02, -0.017));
  const tube = mesh(new THREE.CylinderGeometry(0.012, 0.012, BACK.z1 - CUT_Z, 12), metal, 0, -0.014, (BACK.z1 + CUT_Z) / 2);
  tube.rotation.x = Math.PI / 2;
  const TUBE_FRONT = { len: 0.44 + CUT_Z, z0: CUT_Z };
  const tubeTip = mesh(new THREE.CylinderGeometry(0.012, 0.012, TUBE_FRONT.len, 12), frontTubeMat, 0, -0.014, TUBE_FRONT.z0 - TUBE_FRONT.len / 2);
  tubeTip.rotation.x = Math.PI / 2;
  tubeTip.add(mesh(new THREE.CylinderGeometry(0.0138, 0.0125, 0.014, 12), frontTubeMat, 0, -TUBE_FRONT.len / 2 + 0.005, 0)); // 탄창 관 마개
  tubeTip.add(mesh(new THREE.BoxGeometry(0.012, 0.014, 0.034), frontTubeMat, 0, -TUBE_FRONT.len / 2 + 0.03, -0.017)); // 총열과 관을 묶는 띠
  for (const part of [tip, tubeTip])
    part.traverse((o) => {
      if (o.isMesh) {
        o.customDepthMaterial = disDepth;
        o.customDistanceMaterial = disDist;
      }
    });
  // 펌프(손잡이): 2026-11-13 사용자 — 동그란 원통이 아니라 아래가 둥근 U자 단면, 더 길게 (0.15 → 0.19).
  // 홈이 파인 나무 + 몸통까지 이어진 쇠막대 두 줄 (펌프와 함께 움직인다). 펌프 로컬: z = 총 길이 방향(+z 개머리판 쪽)
  const uGeo = (r, top, len) => {
    const s = new THREE.Shape();
    s.moveTo(-r, top);
    s.lineTo(-r, 0);
    s.absarc(0, 0, r, Math.PI, Math.PI * 2, false); // 아래 반원
    s.lineTo(r, top);
    s.quadraticCurveTo(r, top + 0.004, r - 0.004, top + 0.004);
    s.lineTo(-r + 0.004, top + 0.004);
    s.quadraticCurveTo(-r, top + 0.004, -r, top);
    const geo = new THREE.ExtrudeGeometry(s, { depth: len, bevelEnabled: false, curveSegments: 10 });
    geo.translate(0, 0, -len / 2);
    uvScale(geo, 5);
    return geo;
  };
  const PUMP_LEN = 0.19;
  const pump = mesh(uGeo(0.0235, 0.012, PUMP_LEN), wood, 0, -0.016, -0.22);
  for (let i = 0; i < 9; i++) pump.add(mesh(uGeo(0.0245, 0.0105, 0.006), woodDark, 0, 0, -0.072 + i * 0.018));
  for (const sx of [-1, 1]) pump.add(mesh(new THREE.BoxGeometry(0.004, 0.007, 0.09), steel, sx * 0.016, 0.002, 0.135));
  // 개머리판: 손잡이(반권총형)에서 뒤로 갈수록 아래로 처지는 한 덩어리 나무 + 끝의 고무 받침
  // 2026-11-13 사용자: 손잡이(방아쇠 아래) 덜 튀어나오게, 개머리판 위쪽은 살짝 파이게
  const prof = new THREE.Shape();
  const pts = [[0.1, 0.012], [0.19, -0.004], [0.26, -0.028], [0.32, -0.04], [0.415, -0.05], [0.415, -0.165], [0.33, -0.142], [0.215, -0.085], [0.17, -0.084], [0.14, -0.108], [0.106, -0.102], [0.112, -0.062], [0.1, -0.04]];
  prof.moveTo(pts[0][0], pts[0][1]);
  for (const [x, y] of pts.slice(1)) prof.lineTo(x, y);
  prof.closePath();
  const stockGeo = new THREE.ExtrudeGeometry(prof, { depth: 0.032, bevelEnabled: true, bevelThickness: 0.005, bevelSize: 0.005, bevelSegments: 2 });
  stockGeo.translate(0, 0, -0.016);
  uvScale(stockGeo, 5); // (71차) 질감이 개머리판 하나에 크게 늘어나 굵은 네모 화소로 보이던 것 → 촘촘한 나뭇결로
  const stock = mesh(stockGeo, wood);
  stock.rotation.y = -Math.PI / 2; // 옆모습(로컬 x) → 총의 길이 방향(z)
  const pad = mesh(new THREE.BoxGeometry(0.044, 0.122, 0.012), rubber, 0, -0.1075, 0.421);
  const grip = mesh(new THREE.BoxGeometry(0.03, 0.004, 0.045), woodDark, 0, -0.088, 0.12); // 손잡이의 미끄럼 방지 홈
  grip.rotation.x = 1.2;
  const guard = mesh(new THREE.TorusGeometry(0.02, 0.0035, 6, 12, Math.PI), steel, 0, -0.056, 0.06);
  guard.rotation.set(0, Math.PI / 2, Math.PI);
  const trigger = mesh(new THREE.BoxGeometry(0.005, 0.02, 0.006), steel, 0, -0.064, 0.065);
  trigger.rotation.x = -0.35;
  // 약실 창(배출구): 오른쪽 옆구리의 움푹한 검은 창 + 테두리
  const port = new THREE.Object3D(); // (예전의 검은 덮개 판 — 이제는 진짜 구멍이라 쓰지 않는다)
  // 약실 속 벽 (안쪽 면만 보이는 어두운 상자)
  const cav = new THREE.Mesh(new THREE.BoxGeometry(0.0268, 0.0268, 0.0718), new THREE.MeshStandardMaterial({ color: 0x1b1b1e, metalness: 0.6, roughness: 0.6, side: THREE.BackSide }));
  cav.position.set(0.0115, 0.0055, -0.03);
  g.add(cav);
  // 구멍 테두리 (살짝 도드라진 쇠 띠 네 줄)
  for (const [h, l, y, z] of [
    [0.003, 0.078, 0.0205, -0.03],
    [0.003, 0.078, -0.0095, -0.03],
    [0.033, 0.003, 0.0055, -0.0675],
    [0.033, 0.003, 0.0055, 0.0075],
  ]) g.add(mesh(new THREE.BoxGeometry(0.0016, h, l), steel, 0.0252, y, z));
  // 노리쇠 덮개: 닫혀 있으면 구멍을 꽉 막고, 펌프를 당기면 뒤로 밀려 들어간다 (syncBolt)
  const bolt = new THREE.Group();
  bolt.add(mesh(new THREE.BoxGeometry(0.0081, 0.0262, 0.0716), steel));
  bolt.add(mesh(new THREE.BoxGeometry(0.0006, 0.004, 0.05), dark, 0.0041, -0.006, 0.004)); // 덮개의 긴 홈
  bolt.add(mesh(new THREE.BoxGeometry(0.0008, 0.0262, 0.004), metal, 0.0041, 0, -0.0338)); // 앞 끝 턱
  bolt.position.set(0.0205, 0.0055, -0.03);
  g.add(bolt);
  g.add(barrel, tip, tube, tubeTip, pump, stock, pad, grip, guard, trigger, port);

  // 약실 속 탄: 옆구리 창(port)으로 보인다. 돋보기 연출 때만 보임
  const chamber = makeShell('unknown');
  chamber.rotation.x = -Math.PI / 2; // 탄 바닥(금속)이 개머리판 쪽
  chamber.position.set(0.0115, 0.0055, -0.004); // 약실 공간 안쪽에 누워 있다
  chamber.scale.set(0.86 / GUN_SX, 1, 0.86 / GUN_SY); // 총을 얇게 줄인 만큼 탄은 원래 굵기로 되돌린다 (탄 로컬 z = 총의 위아래)
  chamber.visible = false;
  g.add(chamber);

  // ── (41차 디테일) 덧붙이는 부품들: 치수·움직이는 부품은 그대로 ──
  const steelLt = M(0x6c6c74, { metalness: 0.92, roughness: 0.24 }, 'metal'); // 모서리가 닳아 드러난 쇠
  const screw = (x, y, z, r = 0.0028) => {
    const s = mesh(new THREE.CylinderGeometry(r, r, 0.0012, 10), steelLt, x, y, z);
    s.rotation.z = Math.PI / 2;
    g.add(s);
    const slot = mesh(new THREE.BoxGeometry(0.0005, r * 1.6, 0.0006), dark, x + Math.sign(x) * 0.0006, y, z);
    slot.rotation.x = (x * 913 + z * 77) % 3;
    g.add(slot);
  };
  // 몸통 왼쪽 면: 새긴 테두리 + 나사 셋 + 작은 번호판(글자 대신 줄)
  for (const [h, l, y, z] of [
    [0.0008, 0.15, 0.014, 0],
    [0.0008, 0.15, -0.028, 0],
    [0.042, 0.0008, -0.007, -0.075],
    [0.042, 0.0008, -0.007, 0.075],
  ]) g.add(mesh(new THREE.BoxGeometry(0.0005, h, l), dark, -0.0252, y, z));
  screw(-0.0256, 0.006, -0.062);
  screw(-0.0256, -0.02, 0.062);
  screw(-0.0256, 0.006, 0.06, 0.0022);
  g.add(mesh(new THREE.BoxGeometry(0.0006, 0.011, 0.034), steelLt, -0.0254, -0.004, 0.0));
  for (let i = 0; i < 3; i++) g.add(mesh(new THREE.BoxGeometry(0.0004, 0.0011, 0.026 - i * 0.006), dark, -0.0258, -0.001 - i * 0.003, -0.002 + i * 0.003));
  // 오른쪽 면: 약실 뒤쪽 나사 둘
  screw(0.0256, 0.008, 0.07);
  screw(0.0256, -0.022, 0.03, 0.0022);
  // 몸통 윗등의 납작한 줄(빛 반사를 막는 홈)과 닳은 어깨 모서리
  g.add(mesh(new THREE.BoxGeometry(0.009, 0.0012, 0.19), steel, 0, 0.0462, 0));
  for (let i = 0; i < 12; i++) g.add(mesh(new THREE.BoxGeometry(0.0092, 0.0006, 0.0018), dark, 0, 0.047, -0.085 + i * 0.0145));
  for (const sx of [-1, 1]) g.add(mesh(new THREE.BoxGeometry(0.0012, 0.0012, 0.198), steelLt, sx * 0.0248, 0.0208, 0));
  // 아래쪽 탄 넣는 구멍(어두운 홈) + 탄 받침 쇠판
  g.add(mesh(new THREE.BoxGeometry(0.03, 0.0012, 0.07), dark, 0, -0.0374, -0.058));
  g.add(mesh(new THREE.BoxGeometry(0.022, 0.0012, 0.05), steel, 0, -0.0381, -0.052));
  // 방아쇠 뭉치: 가로지르는 안전 단추(붉은 띠) + 펌프 풀림 쇠
  const safe = mesh(new THREE.CylinderGeometry(0.003, 0.003, 0.034, 10), steelLt, 0, -0.043, 0.083);
  safe.rotation.z = Math.PI / 2;
  g.add(safe);
  const safeRed = mesh(new THREE.CylinderGeometry(0.0032, 0.0032, 0.0022, 10), M(0x8e1512, { roughness: 0.5 }), -0.0152, -0.043, 0.083);
  safeRed.rotation.z = Math.PI / 2;
  g.add(safeRed);
  g.add(mesh(new THREE.BoxGeometry(0.0034, 0.006, 0.014), steelLt, -0.0163, -0.052, 0.008));
  // 손잡이의 미끄럼 방지 무늬 (양쪽): 어두운 판 + 빗금
  for (const sx of [-1, 1]) {
    const pnl = new THREE.Group();
    pnl.add(mesh(new THREE.BoxGeometry(0.0006, 0.05, 0.032), woodDark));
    for (let i = 0; i < 9; i++) {
      for (const dir of [-1, 1]) {
        const ln = mesh(new THREE.BoxGeometry(0.0004, 0.0007, 0.03), M(0x1e100a, { roughness: 0.9 }), sx * 0.0004, -0.022 + i * 0.0055, 0);
        ln.rotation.x = dir * 0.75;
        pnl.add(ln);
      }
    }
    pnl.position.set(sx * 0.0213, -0.058, 0.133);
    pnl.rotation.x = -0.28;
    g.add(pnl);
  }
  // 개머리판 끝: 밝은 사이판 + 받침 나사 둘, 아래 멜빵 고리
  g.add(mesh(new THREE.BoxGeometry(0.044, 0.122, 0.0018), M(0xb7b09c, { roughness: 0.8 }), 0, -0.1075, 0.4142));
  for (const y of [-0.068, -0.148]) {
    const ps = mesh(new THREE.CylinderGeometry(0.0034, 0.0034, 0.0012, 10), steel, 0, y, 0.4274);
    ps.rotation.x = Math.PI / 2;
    g.add(ps);
  }
  g.add(mesh(new THREE.CylinderGeometry(0.0028, 0.0028, 0.008, 8), steelLt, 0, -0.148, 0.345));
  const sling = mesh(new THREE.TorusGeometry(0.0062, 0.0012, 6, 14), steelLt, 0, -0.157, 0.345);
  sling.rotation.y = Math.PI / 2;
  g.add(sling);
  // 총열 뿌리의 고정 고리 (몸통 바로 앞)
  const collar = mesh(new THREE.CylinderGeometry(0.0172, 0.0172, 0.01, 16), steel, 0, 0.02, -0.105);
  collar.rotation.x = Math.PI / 2;
  g.add(collar);

  // 총구 + 섬광 + 총구 구멍
  const muzzle = new THREE.Object3D();
  muzzle.position.set(0, 0.02, -0.62);
  const flashMesh = new THREE.Mesh(
    new THREE.ConeGeometry(0.05, 0.16, 10),
    new THREE.MeshBasicMaterial({ color: 0xffd27a, transparent: true, opacity: 0.95 }),
  );
  flashMesh.rotation.x = -Math.PI / 2;
  flashMesh.position.z = -0.08;
  flashMesh.visible = false;
  muzzle.add(flashMesh);
  const flashLight = new THREE.PointLight(0xffb050, 0, 4, 2);
  muzzle.add(flashLight);
  const bore = new THREE.Mesh(new THREE.CircleGeometry(0.011, 16), new THREE.MeshBasicMaterial({ color: 0x000000 }));
  bore.rotation.y = Math.PI;
  bore.position.z = 0.019;
  muzzle.add(bore);
  // 잘렸을 때만: 잘린 면 바로 앞에 총열 구멍(위)과 탄창 관 구멍(아래) — 쇠 테두리가 남은 검은 구멍 두 개
  const tubeBore = new THREE.Mesh(new THREE.CircleGeometry(0.0085, 14), new THREE.MeshBasicMaterial({ color: 0x000000 }));
  tubeBore.rotation.y = Math.PI;
  tubeBore.position.set(0, -0.034, -0.0015);
  tubeBore.visible = false;
  muzzle.add(tubeBore);
  g.add(muzzle);

  outer.userData = {
    inner: g,
    pump,
    port,
    bolt,
    /** 덮개는 펌프가 당겨진 만큼(1.5배) 뒤로 열린다 — 반만 당겨도 거의 다 열림 */
    syncBolt() {
      bolt.position.z = -0.03 + Math.max(0, Math.min(0.0705, (pump.position.z + 0.22) * 1.5));
    },
    chamber,
    muzzle,
    flashMesh,
    flashLight,
    barrelMat,
    tip,
    /** 약실 창 한가운데 (바깥 그룹 기준) */
    chamberCenter: new THREE.Vector3(0.027 * GUN_SX, 0.008 * GUN_SY, -0.031).multiplyScalar(0.75),
    /** 톱으로 잘리는 자리 (바깥 그룹 기준) */
    cutLocal: new THREE.Vector3(0, 0.02 * GUN_SY, CUT_Z).multiplyScalar(0.75),
    /** 잘려 나가는 조각의 크기 (바깥 그룹 기준) */
    cutPiece: { barrelLen: FRONT.len * 0.75, tubeLen: TUBE_FRONT.len * 0.75, z0: CUT_Z * 0.75 },
    /** 톱으로 잘린 상태: 펌프 앞으로 조금만 남긴다 */
    setCut(cut) {
      for (const [m, f, y] of [[tip, FRONT, 0.02], [tubeTip, TUBE_FRONT, -0.014]]) {
        m.visible = !cut;
        m.scale.y = 1;
        m.position.set(0, y, f.z0 - f.len / 2);
      }
      dis.value = 1;
      muzzle.position.z = cut ? CUT_Z : -0.62;
      // 잘린 면(원통 마개)에 가려지지 않게 구멍을 면 바로 앞에 붙인다
      bore.position.z = cut ? -0.0015 : 0.019;
      tubeBore.visible = cut;
    },
    /** 잘린 총열 복구: 원래 자리에서 안개 속에서 드러나듯 군데군데부터 생겨나 채워진다 (미끄러져 붙지 않는다). k: 0 → 1 */
    setRestore(k) {
      for (const [m, f, y] of [[tip, FRONT, 0.02], [tubeTip, TUBE_FRONT, -0.014]]) {
        m.visible = true;
        m.scale.y = 1;
        m.position.set(0, y, f.z0 - f.len / 2);
      }
      tubeBore.visible = false; // 잘린 면 구멍은 새 총열 속으로 사라진다
      bore.position.z = 0.019;
      dis.value = k;
      if (k >= 1) muzzle.position.z = -0.62;
    },
  };
  return outer;
}

// ───────── 아이템 ─────────

function makeMagnifier() {
  const g = new THREE.Group();
  const brass = M(0xb08d4a, { metalness: 0.9, roughness: 0.28 });
  // (40차) 하얗게 막힌 판처럼 보이던 것 → 아래가 비쳐 보이는 유리. 납작한 면이라 조명 반사가 면 전체를 하얗게 덮었다 → 반사 없는 재질
  const glassMat = new THREE.MeshBasicMaterial({ color: 0xcfe6f2, transparent: true, opacity: 0.17, side: THREE.DoubleSide, depthWrite: false });
  const cy = 0.042;
  g.add(mesh(new THREE.CylinderGeometry(0.0075, 0.009, 0.07, 12), M(0x2b1a10, { roughness: 0.5 }, 'wood'), 0, -0.028, 0));
  // (40차 디테일) 손잡이: 테와 이어지는 황동 목 + 띠 + 끝 마개, 깎아 낸 홈 세 줄
  const brassDk = M(0x7c6230, { metalness: 0.85, roughness: 0.4 });
  g.add(mesh(new THREE.CylinderGeometry(0.0068, 0.0092, 0.011, 12), brass, 0, 0.0055, 0));
  g.add(mesh(new THREE.CylinderGeometry(0.0096, 0.0096, 0.0022, 12), brassDk, 0, -0.0005, 0));
  g.add(mesh(new THREE.CylinderGeometry(0.0088, 0.0088, 0.002, 12), brass, 0, -0.013, 0));
  for (let i = 0; i < 3; i++) {
    const gr = mesh(new THREE.TorusGeometry(0.0084 + i * 0.0003, 0.0007, 5, 14), M(0x130b06, { roughness: 0.7 }), 0, -0.03 - i * 0.009, 0);
    gr.rotation.x = Math.PI / 2;
    g.add(gr);
  }
  g.add(mesh(new THREE.CylinderGeometry(0.0098, 0.0094, 0.0045, 12), brass, 0, -0.0648, 0));
  g.add(mesh(new THREE.SphereGeometry(0.0042, 10, 6), brassDk, 0, -0.068, 0));
  // (54차 사용자) 정확히 가로로 반이 아니라: 왼쪽(-x)이 덜 깨져 더 높이 남는다 — 남는 테·유리는 각도 π-BA ~ 2π
  const BA = 0.42;
  const lower = mesh(new THREE.TorusGeometry(0.034, 0.0045, 8, 22, Math.PI + BA), brass, 0, cy, 0);
  lower.rotation.z = Math.PI - BA;
  const lowerGlass = new THREE.Mesh(new THREE.CircleGeometry(0.034, 24, Math.PI - BA, Math.PI + BA), glassMat);
  lowerGlass.position.y = cy;
  g.add(lower, lowerGlass);
  // 테 안쪽의 어두운 턱 (유리를 무는 홈)
  const lowerIn = mesh(new THREE.TorusGeometry(0.0302, 0.0013, 5, 22, Math.PI + BA), brassDk, 0, cy, 0);
  lowerIn.rotation.z = Math.PI - BA;
  g.add(lowerIn);

  const upper = new THREE.Group();
  upper.add(mesh(new THREE.TorusGeometry(0.034, 0.0045, 8, 16, Math.PI - BA), brass, 0, cy, 0));
  const upperGlass = new THREE.Mesh(new THREE.CircleGeometry(0.034, 18, 0, Math.PI - BA), glassMat);
  upperGlass.position.y = cy;
  upper.add(upperGlass);
  upper.add(mesh(new THREE.TorusGeometry(0.0302, 0.0013, 5, 16, Math.PI - BA), brassDk, 0, cy, 0));
  g.add(upper);

  // 깨진 뒤 남는 유리: 아래 둘레를 따라 돌다가, 왼쪽 위(높게 남은 곳)에서 오른쪽 끝까지 제멋대로 깨진 선으로 돌아온다.
  // 깨진 선은 비스듬한 현을 따라가되 살짝 휘고(활 모양), 왼쪽일수록 더 높이 솟고, 큰 이빨·잔 톱니·움푹 빠진 곳이 섞인다.
  const spikes = new THREE.Group();
  const shardMat = glassMat.clone();
  shardMat.opacity = 0.32;
  const RG = 0.0335;
  const Lp = new THREE.Vector2(Math.cos(Math.PI - BA) * RG, Math.sin(Math.PI - BA) * RG);
  const Rp = new THREE.Vector2(RG, 0);
  const chord = Rp.clone().sub(Lp).normalize();
  const nUp = new THREE.Vector2(-chord.y, chord.x);
  if (nUp.y < 0) nUp.negate();
  const brokenGlass = (amp, z, opacity) => {
    const sh = new THREE.Shape();
    sh.moveTo(Rp.x, Rp.y);
    for (let a = Math.PI * 2; a >= Math.PI - BA; a -= 0.12) sh.lineTo(Math.cos(a) * RG, Math.sin(a) * RG);
    sh.lineTo(Lp.x, Lp.y);
    let t = 0.02;
    const edge = [];
    while (t < 0.98) {
      const base = Lp.clone().lerp(Rp, t).addScaledVector(nUp, Math.sin(Math.PI * t) * 0.0024 * amp); // 살짝 휜 활 모양
      const left = 1 - t; // 왼쪽일수록 높다
      let h;
      const r = Math.random();
      if (r < 0.18) h = (0.006 + Math.random() * 0.01) * (0.4 + left) * amp; // 큰 이빨
      else if (r < 0.32) h = -(0.001 + Math.random() * 0.003); // 움푹 빠진 곳
      else h = (Math.random() * 0.004 + left * 0.003) * amp; // 잔 톱니
      const pt = base.addScaledVector(nUp, h);
      if (pt.length() > RG * 0.97) pt.multiplyScalar((RG * 0.97) / pt.length());
      sh.lineTo(pt.x, pt.y);
      edge.push(pt.clone());
      t += 0.025 + Math.random() * 0.06;
    }
    sh.lineTo(Rp.x, Rp.y);
    const mat = shardMat.clone();
    mat.opacity = opacity;
    const m = new THREE.Mesh(new THREE.ShapeGeometry(sh), mat);
    m.position.set(0, cy, z);
    const line = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints([Lp, ...edge, Rp].map((p) => new THREE.Vector3(p.x, p.y, 0))),
      new THREE.LineBasicMaterial({ color: 0xeaf6ff, transparent: true, opacity: 0.5 }),
    );
    line.position.copy(m.position);
    spikes.add(m, line);
  };
  brokenGlass(1, 0.0005, 0.2);
  brokenGlass(0.8, -0.0005, 0.14);
  // 남은 유리에 뻗은 금 (깨진 선 위의 점에서 테 쪽으로 구불구불)
  const crackMat = new THREE.LineBasicMaterial({ color: 0xf0f8ff, transparent: true, opacity: 0.38 });
  for (let k = 0; k < 7; k++) {
    const st = Lp.clone().lerp(Rp, Math.random());
    let px = st.x;
    let py = st.y;
    const a0 = -Math.PI / 2 + (Math.random() - 0.5) * 2.2;
    const pts = [new THREE.Vector3(px, py, 0)];
    const n = 3 + Math.floor(Math.random() * 4);
    for (let q = 0; q < n; q++) {
      const a = a0 + (Math.random() - 0.5) * 0.9;
      const l = 0.004 + Math.random() * 0.007;
      px += Math.cos(a) * l;
      py += Math.sin(a) * l;
      if (px * px + py * py > 0.031 * 0.031) break;
      pts.push(new THREE.Vector3(px, py, 0));
    }
    const ln = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), crackMat);
    ln.position.set(0, cy, 0.0002);
    spikes.add(ln);
  }
  // 테가 끊긴 양 끝: 자로 잘린 듯 끝나지 않고, 조금 더 이어진 테 토막이 살짝 휘어 바깥으로 들려 있다
  const bent = (a0, len, bendX, bendZ) => {
    const piv = new THREE.Group();
    piv.position.set(Math.cos(a0) * 0.034, cy + Math.sin(a0) * 0.034, 0);
    const tor = mesh(new THREE.TorusGeometry(0.034, 0.0041, 7, 4, Math.abs(len)), brass, -Math.cos(a0) * 0.034, -Math.sin(a0) * 0.034, 0);
    tor.rotation.z = len > 0 ? a0 : a0 + len;
    piv.add(tor);
    piv.rotation.set(bendX, 0, bendZ);
    spikes.add(piv);
  };
  bent(Math.PI - BA, -0.16, 0.22, 0.05); // 왼쪽 위 끝: 위로 조금 더 이어져 앞으로 휨
  bent(0, 0.09, -0.15, -0.04); // 오른쪽 끝: 짧게 남아 뒤로 살짝 휨
  spikes.visible = false;
  g.add(spikes);

  g.userData = {
    restRot: [-Math.PI / 2, 0, 0],
    slotYaw: -0.4, // (66차 사용자) 칸에 일자 세로가 아니라 렌즈가 오른쪽 위로 비스듬히 (칸 맞춤 계산 뒤에 돌림)
    restY: 0.006,
    upper,
    spikes,
    /** 동그란 렌즈 절반이 떨어져 나간다. 떨어진 조각을 돌려준다 */
    breakOff() {
      spikes.visible = true;
      lowerGlass.visible = false; // 깨진 유리 모양(spikes)이 대신한다
      g.updateMatrixWorld();
      const piece = upper;
      return piece;
    },
  };
  return g;
}

function makeCuffs() {
  // (38차 사용자) 더 자세한 수갑 + 평소에는 접혀 있다(두 고리가 나란히 붙고 사슬은 그 사이 위로 접힘) — 쓸 때 펴진다.
  // 고리 하나 = 두 겹 뺨판(얇은 고리 두 장을 리벳으로 이음) + 그 사이로 드나드는 톱니 팔 + 열쇠 구멍 달린 잠금 몸통 + 사슬 고리 눈.
  // 고리의 축은 z, 펴지면 두 고리는 x 방향으로 ±0.047. setOpen(i, k): i 번째 팔을 k(0 닫힘 ~ 1 열림)만큼 연다. setFold(k): 1 접힘 ~ 0 펴짐
  const g = new THREE.Group();
  const steel = M(0xa9a9b0, { metalness: 0.95, roughness: 0.27 }, 'steel'); // (78차) 닳은 쇠 질감
  const dark = M(0x55555c, { metalness: 0.9, roughness: 0.4 }, 'steel');
  const black = M(0x0c0c0d, { roughness: 0.7 });
  const R = 0.0165;
  const D = THREE.MathUtils.degToRad;
  const pivots = [];
  const makeOne = () => {
    const c = new THREE.Group();
    // 두 겹 뺨판: 30° → 200°
    for (const z of [-0.0026, 0.0026]) {
      const f = mesh(new THREE.TorusGeometry(R, 0.0017, 6, 26, D(170)), steel, 0, 0, z);
      f.rotation.z = D(30);
      f.scale.z = 0.75;
      c.add(f);
    }
    // 뺨판을 잇는 리벳
    for (const deg of [58, 96, 134, 172]) {
      const r = mesh(new THREE.CylinderGeometry(0.0011, 0.0011, 0.0072, 8), dark, R * Math.cos(D(deg)), R * Math.sin(D(deg)), 0);
      r.rotation.x = Math.PI / 2;
      c.add(r);
    }
    // 잠금 몸통: 두툼한 덩어리 + 덧판 + 열쇠 구멍 + 이중 잠금 핀 + 사슬 고리 눈
    const lx = R * Math.cos(D(14));
    const ly = R * Math.sin(D(14));
    const lock = new THREE.Group();
    lock.position.set(lx, ly, 0);
    lock.rotation.z = D(14);
    lock.add(mesh(new THREE.BoxGeometry(0.0105, 0.0178, 0.0082), dark));
    lock.add(mesh(new THREE.BoxGeometry(0.0118, 0.0124, 0.0064), steel, 0.0004, 0.0006, 0));
    for (const z of [-1, 1]) {
      const hole = mesh(new THREE.CylinderGeometry(0.0013, 0.0013, 0.0004, 10), black, 0.0006, 0.0018, z * 0.0042);
      hole.rotation.x = Math.PI / 2;
      lock.add(hole);
      lock.add(mesh(new THREE.BoxGeometry(0.0008, 0.0026, 0.0004), black, 0.0006, 0.0002, z * 0.0042));
      const rv = mesh(new THREE.CylinderGeometry(0.0009, 0.0009, 0.0005, 8), steel, -0.0022, -0.0062, z * 0.0042);
      rv.rotation.x = Math.PI / 2;
      lock.add(rv);
    }
    lock.add(mesh(new THREE.CylinderGeometry(0.0007, 0.0007, 0.0022, 6), steel, 0.0058, -0.004, 0).rotateZ(Math.PI / 2));
    const eye = mesh(new THREE.TorusGeometry(0.0026, 0.0011, 6, 12), steel, 0.0072, 0.003, 0);
    lock.add(eye);
    c.add(lock);
    // 경첩 + 열리는 팔 (200° → 352°): 뺨판 사이의 한 겹, 끝쪽 바깥에 톱니
    const pivot = new THREE.Group();
    pivot.position.set(R * Math.cos(D(200)), R * Math.sin(D(200)), 0);
    const arm = new THREE.Group();
    arm.position.copy(pivot.position).negate();
    const armArc = mesh(new THREE.TorusGeometry(R, 0.0021, 6, 26, D(152)), steel);
    armArc.rotation.z = D(200);
    armArc.scale.z = 0.8;
    arm.add(armArc);
    for (let i = 0; i < 9; i++) {
      const an = D(268 + i * 9.5);
      const t = mesh(new THREE.BoxGeometry(0.0016, 0.0013, 0.0026), steel, (R + 0.0023) * Math.cos(an), (R + 0.0023) * Math.sin(an), 0);
      t.rotation.z = an + 0.5;
      arm.add(t);
    }
    pivot.add(arm);
    c.add(pivot);
    const hingePin = mesh(new THREE.CylinderGeometry(0.0026, 0.0026, 0.0086, 10), dark, pivot.position.x, pivot.position.y, 0);
    hingePin.rotation.x = Math.PI / 2;
    c.add(hingePin);
    for (const z of [-1, 1]) {
      const cap = mesh(new THREE.CylinderGeometry(0.0034, 0.0034, 0.0008, 10), steel, pivot.position.x, pivot.position.y, z * 0.0045);
      cap.rotation.x = Math.PI / 2;
      c.add(cap);
    }
    pivots.push(pivot);
    return c;
  };
  const left = makeOne();
  const right = makeOne();
  g.add(left, right);
  // 사슬 4마디
  const links = [];
  for (let i = 0; i < 4; i++) {
    const l = mesh(new THREE.TorusGeometry(0.004, 0.0012, 6, 12), steel);
    l.scale.x = 1.3;
    links.push(l);
    g.add(l);
  }
  // 펴짐(0) ↔ 접힘(1): 고리가 가운데로 모이며 잠금 몸통이 위·안쪽으로 돌고, 사슬은 그 사이 위로 접혀 올라간다
  const SPREAD = [[-0.0195, 0.004, 0], [-0.0065, 0.004, 0], [0.0065, 0.004, 0], [0.0195, 0.004, 0]];
  const FOLDED = [[-0.0062, 0.0245, 0.9], [-0.0022, 0.0325, 0.35], [0.0026, 0.0328, -0.35], [0.007, 0.0255, -0.9]];
  const setFold = (k) => {
    // (39차 사용자) 접히면 두 고리가 서로 살짝 겹치고, 한쪽(오른쪽)이 다른 쪽 위에 비스듬히 얹힌다
    const x = 0.047 + (0.0162 - 0.047) * k;
    const rz = D(52) * k;
    left.position.set(-x, 0, 0);
    left.rotation.set(0, 0, rz);
    right.position.set(x, 0.0012 * k, 0.0046 * k);
    right.rotation.set(0.1 * k, Math.PI + 0.16 * k, rz); // 좌우 대칭 (잠금 몸통이 서로 사슬 쪽)
    links.forEach((l, i) => {
      const a0 = SPREAD[i];
      const a1 = FOLDED[i];
      l.position.set(a0[0] + (a1[0] - a0[0]) * k, a0[1] + (a1[1] - a0[1]) * k, i % 2 ? 0.0006 * k : -0.0006 * k);
      l.rotation.set(0, i % 2 ? Math.PI / 2 : 0, 0);
      l.rotateOnWorldAxis(new THREE.Vector3(0, 0, 1), a1[2] * k);
    });
    g.userData.fold = k;
  };
  g.userData = {
    restRot: [-Math.PI / 2, 0, 0], // (39차) 칸에 놓이면 내 쪽에서 거꾸로 V(∧): 사슬·잠금 쪽이 멀리, 두 고리가 내 쪽
    restY: 0.005,
    cuffs: [left, right],
    setOpen(i, k) {
      pivots[i].rotation.z = -1.7 * k;
    },
    setFold,
  };
  setFold(1);
  return g;
}

/** 재질에 "안개 속에서 드러나기" 효과를 붙인다. u.value: 0(없음) → 1(다 보임) */
export function dissolvable(mat, u, sc = 1) {
  if (sc !== 1) mat.customProgramCacheKey = () => 'dis' + sc; // 무늬 크기가 다르면 다른 그림 프로그램
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uDis = u;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vDisP;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvDisP = (modelMatrix * vec4(position, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
varying vec3 vDisP;
uniform float uDis;
float dHash(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
float dNoise(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(dHash(i), dHash(i + vec3(1,0,0)), f.x), mix(dHash(i + vec3(0,1,0)), dHash(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(dHash(i + vec3(0,0,1)), dHash(i + vec3(1,0,1)), f.x), mix(dHash(i + vec3(0,1,1)), dHash(i + vec3(1,1,1)), f.x), f.y), f.z);
}`,
      )
      .replace(
        '#include <clipping_planes_fragment>',
        `#include <clipping_planes_fragment>
if (uDis < 0.999) {
  float n = dNoise(vDisP * ${(45 * sc).toFixed(1)}) * 0.7 + dNoise(vDisP * ${(150 * sc).toFixed(1)}) * 0.3;
  float edge = uDis * 1.35 - 0.2;
  if (n > edge) discard;
}`,
      );
  };
  mat.customProgramCacheKey = () => 'dissolve';
}

function makeSaw() {
  // 접이식 톱 (2026-11-15 사용자 사진 `스샷모음/아이템/톱*` 참고): 반달처럼 휜 붉은 손잡이(아래쪽 절반은 검은 고무 그립·홈),
  // 끝은 갈고리처럼 말리고 구멍이 뚫림. 경첩에 볼트·잠금 쇠. 날은 예전보다 길고, 끝으로 갈수록 좁아진다.
  // 접으면 곧은 날이 휜 손잡이의 현(줄)을 따라 들어가서 날 끝은 갈고리 속에 숨고, 손잡이 안쪽(오목한 쪽)으로 날 가운데만 살짝 보인다.
  // blade 는 경첩(원점)을 축으로 z 회전: 0 = 펼침, closedAngle = 접힘. 톱니는 펼쳤을 때 날의 아래쪽(-y) 가장자리
  const g = new THREE.Group();
  const red = M(0xc42c1c, { roughness: 0.48 }, 'paint');
  const black = M(0x151517, { roughness: 0.8 }, 'rubber');
  const steel = M(0xc6c9cf, { metalness: 0.9, roughness: 0.26 }, 'steel'); // (78차) 닳은 쇠 질감
  const dark = M(0x2a2a2c, { metalness: 0.6, roughness: 0.4 }, 'steel');
  // 손잡이 (경첩에서 -x 로, 위로 볼록하게 휘며 내려가 끝이 아래로 말린 갈고리)
  const HL = 0.17; // 손잡이 길이
  const hs = new THREE.Shape();
  hs.moveTo(0.015, 0.012);
  hs.quadraticCurveTo(-0.085, 0.026, -HL + 0.012, -0.022); // 바깥(볼록한) 쪽
  hs.quadraticCurveTo(-HL - 0.004, -0.032, -HL + 0.001, -0.05); // 끝이 둥글게
  hs.quadraticCurveTo(-HL + 0.012, -0.061, -HL + 0.026, -0.052); // 갈고리 아래
  hs.quadraticCurveTo(-HL + 0.03, -0.044, -HL + 0.024, -0.038); // 갈고리 안쪽으로 살짝 말림
  hs.quadraticCurveTo(-0.08, -0.016, 0.004, -0.013); // 안쪽(오목한) 쪽
  hs.quadraticCurveTo(0.018, -0.008, 0.015, 0.012);
  // 끝 구멍
  const hole = new THREE.Path();
  hole.absellipse(-HL + 0.011, -0.04, 0.0045, 0.0065, 0, Math.PI * 2, true);
  hs.holes.push(hole);
  const handle = mesh(
    new THREE.ExtrudeGeometry(hs, { depth: 0.013, bevelEnabled: true, bevelSize: 0.0025, bevelThickness: 0.0025, bevelSegments: 3, curveSegments: 14 }),
    red,
    0,
    0,
    -0.0065,
  );
  g.add(handle);
  // 검은 고무 그립: 손잡이 아래쪽 절반(갈고리 쪽)을 양쪽에서 감싼다
  const gs = new THREE.Shape();
  gs.moveTo(-0.05, 0.007);
  gs.quadraticCurveTo(-0.1, 0.008, -HL + 0.014, -0.02);
  gs.quadraticCurveTo(-HL + 0.0, -0.032, -HL + 0.004, -0.046);
  gs.quadraticCurveTo(-HL + 0.014, -0.054, -HL + 0.024, -0.046);
  gs.quadraticCurveTo(-0.1, -0.02, -0.05, -0.0145);
  gs.closePath();
  const gh = new THREE.Path();
  gh.absellipse(-HL + 0.011, -0.04, 0.0058, 0.0078, 0, Math.PI * 2, true);
  gs.holes.push(gh);
  g.add(mesh(new THREE.ExtrudeGeometry(gs, { depth: 0.0186, bevelEnabled: true, bevelSize: 0.001, bevelThickness: 0.001, bevelSegments: 1, curveSegments: 10 }), black, 0, 0, -0.0093));
  // 그립의 가로 홈
  for (let i = 0; i < 7; i++) {
    const x = -0.058 - i * 0.012;
    const yc = 0.007 - 0.13 * ((x + 0.05) / -0.12) ** 2 * 0.2 - 0.008;
    g.add(mesh(new THREE.BoxGeometry(0.0022, 0.016, 0.0196), M(0x29292b, { roughness: 0.9 }), x, yc - 0.004 - i * 0.0018, 0).rotateZ(0.12 + i * 0.03));
  }
  // 손잡이 위쪽 결 (홈 두 줄) — 경첩 쪽 붉은 부분
  for (const s of [-1, 1]) g.add(mesh(new THREE.BoxGeometry(0.04, 0.0012, 0.0008), M(0x8e1d12, { roughness: 0.6 }), -0.03, 0.004, s * 0.0091));
  // 경첩 볼트 + 와셔
  g.add(mesh(new THREE.CylinderGeometry(0.0055, 0.0055, 0.0205, 14), steel, 0, 0, 0).rotateX(Math.PI / 2));
  for (const s of [-1, 1]) g.add(mesh(new THREE.CylinderGeometry(0.0028, 0.0028, 0.0012, 6), dark, 0, 0, s * 0.0106).rotateX(Math.PI / 2));
  // 잠금 쇠 (경첩 옆 위쪽에 튀어나온 얇은 쇠 고리)
  const lk = new THREE.Shape();
  lk.moveTo(-0.004, 0.011);
  lk.lineTo(-0.032, 0.014);
  lk.lineTo(-0.04, 0.02);
  lk.lineTo(-0.036, 0.022);
  lk.lineTo(-0.027, 0.017);
  lk.lineTo(-0.002, 0.016);
  lk.closePath();
  g.add(mesh(new THREE.ExtrudeGeometry(lk, { depth: 0.0016, bevelEnabled: false }), steel, 0, 0, 0.0096)); // (31차) 손잡이 면과 겹쳐 깜빡이던 것 → 면 밖으로
  // 날: 길어짐. 뿌리는 넓고 끝으로 좁아지며 톱니 쪽으로 살짝 휜다
  const blade = new THREE.Group();
  const L = 0.15;
  const shape = new THREE.Shape();
  const teeth = 19;
  const edge = (x) => -(0.0115 - (0.004 * x) / L + 0.006 * (x / L) ** 2); // 톱니 쪽 가장자리 (-y)
  // (30차 사용자) 날을 더 넓게(길이는 그대로): 등을 올려 폭을 키움 — 접으면 휜 손잡이 가운데 아래로 톱등 가운데가 보인다
  // (31차 사용자) 경첩 쪽 뿌리는 좁게(접었을 때 손잡이 밖으로 안 튀어나옴) → 가운데에서만 넓어졌다가 끝으로 좁아짐
  const back = (x) => {
    const u = x / L;
    const r = Math.min(1, u / 0.28);
    return 0.0095 + 0.0095 * r * r * (3 - 2 * r) - 0.0115 * Math.pow(u, 1.3);
  }; // 등 (+y)
  shape.moveTo(-0.004, back(0));
  for (let i = 1; i <= 12; i++) shape.lineTo((L * i) / 12, back((L * i) / 12));
  shape.lineTo(L + 0.004, (edge(L) + back(L)) / 2 + 0.002);
  for (let i = teeth; i >= 0; i--) {
    const x = (L * i) / teeth;
    shape.lineTo(x, edge(x));
    if (i > 0) shape.lineTo(x - L / teeth / 2, edge(x) - 0.005);
  }
  shape.lineTo(-0.004, edge(0));
  shape.closePath();
  blade.add(mesh(new THREE.ExtrudeGeometry(shape, { depth: 0.0014, bevelEnabled: false }), steel, 0, 0, -0.0007));
  // 날 등의 얇은 홈 줄 (반짝임)
  blade.add(mesh(new THREE.BoxGeometry(L * 0.7, 0.0012, 0.0016), M(0x8f9399, { metalness: 0.9, roughness: 0.3 }), L * 0.42, 0.009, 0));
  // (47차 디테일) 날: 뿌리의 고정 리벳, 양면에 찍힌 표시(짧은 줄 몇 개), 군데군데 녹 얼룩 / 손잡이: 벗겨진 페인트 자국
  {
    const rust = M(0x6b3a1c, { roughness: 0.95 });
    const etch = M(0x7c8086, { metalness: 0.8, roughness: 0.45 });
    for (const s of [-1, 1]) {
      blade.add(mesh(new THREE.CylinderGeometry(0.0022, 0.0022, 0.0004, 8), dark, 0.016, 0.003, s * 0.0009).rotateX(Math.PI / 2));
      for (let i = 0; i < 4; i++) blade.add(mesh(new THREE.BoxGeometry(i === 0 ? 0.008 : 0.004, 0.0011, 0.0002), etch, 0.03 + i * 0.0065 + (i ? 0.003 : 0), 0.0025, s * 0.00082));
      void rust; // (51차 사용자) 녹 얼룩 삭제
    }
    const chip = M(0x3a1410, { roughness: 0.9 });
    for (const [x, y, w, h] of [[-0.022, 0.009, 0.006, 0.003], [-0.041, 0.0095, 0.004, 0.002], [-0.012, -0.009, 0.005, 0.0025], [-0.033, -0.01, 0.003, 0.002]])
      for (const s of [-1, 1]) g.add(mesh(new THREE.BoxGeometry(w, h, 0.0003), chip, x, y, s * 0.0092).rotateZ(0.3));
  }
  g.add(blade);
  // 접힌 각: 곧은 날이 휜 손잡이의 현을 따라 들어간다 (끝은 갈고리 속)
  const closedAngle = Math.atan2(-0.036, -(HL - 0.02));
  blade.rotation.z = closedAngle; // 처음에는 접혀 있다
  g.userData = { restRot: [-Math.PI / 2, 0, 0], restY: 0.009, slotScale: 0.9, // (28차 사용자) 톱을 더 크게 (0.7 → 0.9)
  length: L, blade, openAngle: 0, closedAngle };
  return g;
}

/**
 * 지포 라이터 (2026-11-15 사용자): 은색 네모 몸통 + 옆 경첩으로 젖혀 여는 뚜껑("팅~") + 구멍 뚫린 바람막이·심지·부싯돌 바퀴 + 불꽃.
 * 세운 상태, 원점 = 바닥 가운데. userData.lid(경첩 그룹).rotation.z: 0 닫힘 → OPEN 활짝 (오른쪽으로 젖혀짐)
 */
function makeZippo() {
  const z = new THREE.Group();
  const chrome = M(0xb9bbc2, { metalness: 0.92, roughness: 0.22 }, 'metal');
  const steel = M(0x8d9097, { metalness: 0.85, roughness: 0.35 }, 'metal');
  const dark = M(0x1a1a1c, { roughness: 0.8 });
  const ZW = 0.024;
  const ZD = 0.012;
  const BH = 0.035;
  const LH = 0.0145;
  z.add(mesh(roundSlab(ZW, BH, ZD, 0.003), chrome, 0, BH / 2, 0));
  // (45차 디테일) 앞면에 새긴 가는 테두리와 마름모 무늬, 닳아 누렇게 드러난 아래 모서리, 바닥의 나사
  for (const [w, h, x, y] of [
    [ZW * 0.74, 0.0005, 0, BH * 0.9],
    [ZW * 0.74, 0.0005, 0, BH * 0.12],
    [0.0005, BH * 0.78, -ZW * 0.37, BH * 0.51],
    [0.0005, BH * 0.78, ZW * 0.37, BH * 0.51],
  ]) z.add(mesh(new THREE.BoxGeometry(w, h, 0.0003), dark, x, y, ZD / 2 + 0.0001));
  const dia = mesh(new THREE.BoxGeometry(0.0075, 0.0075, 0.0003), dark, 0, BH * 0.52, ZD / 2 + 0.0001);
  dia.rotation.z = Math.PI / 4;
  z.add(dia);
  const dia2 = mesh(new THREE.BoxGeometry(0.004, 0.004, 0.0004), chrome, 0, BH * 0.52, ZD / 2 + 0.0002);
  dia2.rotation.z = Math.PI / 4;
  z.add(dia2);
  z.add(mesh(new THREE.BoxGeometry(ZW * 0.9, 0.0016, ZD * 1.004), M(0x9a7d3c, { metalness: 0.85, roughness: 0.45 }), 0, 0.0012, 0));
  z.add(mesh(new THREE.CylinderGeometry(0.0022, 0.0022, 0.0006, 8), steel, ZW * 0.2, -0.0002, 0));
  // 몸통과 뚜껑 사이 가는 선
  z.add(mesh(new THREE.BoxGeometry(ZW * 1.002, 0.0008, ZD * 1.002), steel, 0, BH - 0.0004, 0));
  // 바람막이(구멍 뚫린 쇠 통) + 구멍
  const CH = 0.0125;
  z.add(mesh(new THREE.BoxGeometry(ZW * 0.78, CH, ZD * 0.74), steel, -ZW * 0.06, BH + CH / 2, 0));
  for (let r = 0; r < 2; r++) {
    for (let c = 0; c < 4; c++) {
      for (const sz of [-1, 1]) {
        z.add(mesh(new THREE.CylinderGeometry(0.0011, 0.0011, 0.0006, 6), dark, -ZW * 0.06 - 0.0066 + c * 0.0044, BH + 0.004 + r * 0.0045, sz * (ZD * 0.37 + 0.0002)).rotateX(Math.PI / 2));
      }
    }
  }
  // 심지
  z.add(mesh(new THREE.CylinderGeometry(0.0016, 0.0018, 0.004, 8), M(0x3a3026, { roughness: 1 }), -ZW * 0.06, BH + CH + 0.0015, 0));
  // 부싯돌 바퀴 (오른쪽, 엄지로 굴림)
  const wheel = mesh(new THREE.CylinderGeometry(0.0034, 0.0034, 0.0055, 12), steel, ZW * 0.34, BH + CH * 0.75, 0);
  wheel.rotation.x = Math.PI / 2;
  z.add(wheel);
  // 뚜껑: 오른쪽 경첩
  const lid = new THREE.Group();
  lid.position.set(ZW / 2, BH, 0);
  lid.add(mesh(roundSlab(ZW, LH, ZD, 0.003), chrome, -ZW / 2, LH / 2, 0));
  lid.add(mesh(new THREE.CylinderGeometry(0.0013, 0.0013, ZD * 0.5, 8), steel, 0, 0.001, 0).rotateX(Math.PI / 2));
  z.add(lid);
  // 불꽃: 심지 위
  const flame = new THREE.Mesh(new THREE.ConeGeometry(0.0055, 0.022, 8), new THREE.MeshBasicMaterial({ color: 0xffb040, transparent: true, opacity: 0.95 }));
  flame.position.set(-ZW * 0.06, BH + CH + 0.0035 + 0.011, 0);
  flame.visible = false;
  z.add(flame);
  z.userData = { lid, flame, wheel, OPEN: -2.55, height: BH + LH };
  return z;
}

// 담배: 담배 갑(뚜껑을 위로 열고 닫는다, 안에 담배 10개비가 꽉). 라이터(지포)는 쓸 때 꺼낸다.
// 연출에서 갑은 한 손, 라이터는 다른 손이 따로 든다. 세운 상태: 갑의 위(뚜껑)가 +y
function makeCigarette() {
  const g = new THREE.Group();
  const PW = 0.05; // 갑 폭 (x)
  const PH = 0.08; // 갑 높이 (y)
  const PD = 0.022; // 갑 두께 (z)
  const BODY = 0.06; // 몸통 높이 (그 위는 뚜껑)
  const packMat = M(0x2f2c28, { roughness: 0.8 });
  const bandMat = M(0xcfc6b0, { roughness: 0.85 });
  const foilMat = M(0xb9b4a8, { metalness: 0.6, roughness: 0.4 });
  const pack = new THREE.Group();
  // 몸통: 위가 뚫린 상자 (앞뒤옆 + 바닥)
  pack.add(mesh(new THREE.BoxGeometry(PW, BODY, 0.0016), packMat, 0, BODY / 2, PD / 2));
  pack.add(mesh(new THREE.BoxGeometry(PW, BODY, 0.0016), packMat, 0, BODY / 2, -PD / 2));
  for (const sx of [-1, 1]) pack.add(mesh(new THREE.BoxGeometry(0.0016, BODY, PD), packMat, (sx * PW) / 2, BODY / 2, 0));
  pack.add(mesh(new THREE.BoxGeometry(PW, 0.0016, PD), packMat, 0, 0.0008, 0));
  // 앞면 띠 + 문양 (상표 없음)
  pack.add(mesh(new THREE.BoxGeometry(PW * 0.98, 0.012, 0.0005), bandMat, 0, BODY * 0.72, PD / 2 + 0.001));
  pack.add(mesh(new THREE.TorusGeometry(0.008, 0.0012, 6, 18), bandMat, 0, BODY * 0.36, PD / 2 + 0.001));
  pack.add(mesh(new THREE.ConeGeometry(0.0065, 0.011, 3), bandMat, 0, BODY * 0.36, PD / 2 + 0.0012).rotateX(Math.PI / 2));
  // (40차 디테일) 앞면: 문양을 두른 가는 테두리, 아래쪽 경고문 칸(글자 대신 줄), 금빛 뜯는 띠 / 뒷면: 줄무늬 표(바코드 같은), 옆면 이음매
  const goldMat = M(0xa8873a, { metalness: 0.7, roughness: 0.4 });
  const inkMat = M(0x14120f, { roughness: 0.9 });
  const fz = PD / 2 + 0.0011;
  for (const [w, h, x, y] of [
    [0.03, 0.0007, 0, BODY * 0.36 + 0.013],
    [0.03, 0.0007, 0, BODY * 0.36 - 0.013],
    [0.0007, 0.026, -0.015, BODY * 0.36],
    [0.0007, 0.026, 0.015, BODY * 0.36],
  ]) pack.add(mesh(new THREE.BoxGeometry(w, h, 0.0004), bandMat, x, y, fz));
  pack.add(mesh(new THREE.BoxGeometry(PW * 0.86, 0.0085, 0.0004), bandMat, 0, 0.0068, fz));
  for (let i = 0; i < 3; i++) pack.add(mesh(new THREE.BoxGeometry(PW * (i === 2 ? 0.5 : 0.76), 0.0009, 0.0003), inkMat, i === 2 ? -PW * 0.13 : 0, 0.009 - i * 0.0022, fz + 0.0003));
  pack.add(mesh(new THREE.BoxGeometry(PW * 1.004, 0.0012, PD * 1.02), goldMat, 0, BODY * 0.935, 0));
  for (let i = 0; i < 11; i++) pack.add(mesh(new THREE.BoxGeometry(i % 3 === 0 ? 0.0012 : 0.0006, 0.009, 0.0003), bandMat, -0.016 + i * 0.0021, 0.011, -PD / 2 - 0.0011));
  pack.add(mesh(new THREE.BoxGeometry(0.0004, BODY * 0.96, 0.0012), inkMat, PW / 2 + 0.0009, BODY / 2, -0.003));
  // 담배 10개비 (앞줄 5 + 뒷줄 5), 필터가 위. 몸통보다 조금 길어 뚜껑 안으로 들어간다 (갑을 뚫고 나오지 않는다)
  const CIG_L = 0.07;
  const FILTER = 0.018;
  const filterMat = M(0xc98a3e, { roughness: 0.8 });
  const paperMat = M(0xeeeae0, { roughness: 0.9 });
  const makeCig = () => {
    // x 방향 길이 CIG_L, 필터가 +x, 원점이 가운데
    const c = new THREE.Group();
    c.add(mesh(new THREE.CylinderGeometry(0.0042, 0.0042, CIG_L - FILTER, 10), paperMat, -FILTER / 2, 0, 0).rotateZ(Math.PI / 2));
    c.add(mesh(new THREE.CylinderGeometry(0.0043, 0.0043, FILTER, 10), filterMat, (CIG_L - FILTER) / 2, 0, 0).rotateZ(Math.PI / 2));
    return c;
  };
  let cig = null;
  for (let row = 0; row < 2; row++) {
    for (let i = 0; i < 5; i++) {
      const c = makeCig();
      c.rotation.z = Math.PI / 2; // 필터가 위
      c.position.set(-0.0184 + i * 0.0092, 0.0018 + CIG_L / 2, row ? -0.0048 : 0.0048);
      pack.add(c);
      if (row === 0 && i === 2) cig = c; // 앞줄 가운데 한 개비를 뽑는다
    }
  }
  // 은박 (뒤쪽 위)
  pack.add(mesh(new THREE.BoxGeometry(PW * 0.94, 0.012, 0.0008), foilMat, 0, BODY - 0.002, -PD / 2 + 0.002));
  const ember = mesh(new THREE.SphereGeometry(0.0038, 8, 6), glow(0xff5a10, 0), -CIG_L / 2, 0, 0);
  cig.add(ember);
  // 뚜껑: 뒤쪽 경첩. lidPivot.rotation.x = 0 닫힘, -2.0 위로 활짝 열림
  const lidPivot = new THREE.Group();
  lidPivot.position.set(0, BODY, -PD / 2);
  const LH = PH - BODY;
  const lid = new THREE.Group();
  lid.add(mesh(new THREE.BoxGeometry(PW, LH, 0.0016), packMat, 0, LH / 2, 0)); // 뒷면
  lid.add(mesh(new THREE.BoxGeometry(PW, LH, 0.0016), packMat, 0, LH / 2, PD)); // 앞면
  lid.add(mesh(new THREE.BoxGeometry(PW, 0.0016, PD), packMat, 0, LH, PD / 2)); // 윗면
  for (const sx of [-1, 1]) lid.add(mesh(new THREE.BoxGeometry(0.0016, LH, PD), packMat, (sx * PW) / 2, LH / 2, PD / 2));
  lid.add(mesh(new THREE.BoxGeometry(PW * 0.98, 0.004, 0.0005), bandMat, 0, LH * 0.5, PD + 0.001));
  // (40차) 뚜껑을 넘어가는 봉인 띠 (윗면에서 앞면으로)
  lid.add(mesh(new THREE.BoxGeometry(0.009, 0.0005, PD * 0.9), bandMat, 0.012, LH + 0.001, PD / 2));
  lid.add(mesh(new THREE.BoxGeometry(0.009, LH * 0.6, 0.0005), bandMat, 0.012, LH * 0.72, PD + 0.0012));
  lidPivot.add(lid);
  pack.add(lidPivot);
  g.add(pack);
  // (2026-11-15 사용자) 라이터는 테이블에 없다 — 쓸 때 꺼내 쓰는 지포 라이터 (갑에 붙어 있지 않은 따로 된 물건)
  const lighter = makeZippo();
  const { flame, lid: lighterLid } = lighter.userData;
  g.userData = { restRot: [-Math.PI / 2, 0, 0.25], restY: PD / 2, pack, cig, cigLen: CIG_L, ember, lighter, flame, lid: lighterLid, lidPivot, packH: PH };
  return g;
}

// 맥주: 캔맥주 (세워서 놓는다). 남색 몸통 + 크림색 띠 + 흰 별 (상표 글자 없음).
// 위쪽 따개(tab)는 뒤쪽 리벳을 축으로 들린다 → 앞쪽에 마시는 구멍(hole)이 열린다. 앞 = +z
function beerLabel() {
  // (53차 사용자: 더 고급스럽게) 캔을 두르는 그림 — 깊은 검녹색 바탕에 금박 띠·문장(초승달과 별)·세리프 글씨, 뒷면은 작은 글씨와 바코드
  const cv = document.createElement('canvas');
  cv.width = 1024;
  cv.height = 384;
  const c = cv.getContext('2d');
  const W = cv.width;
  const H = cv.height;
  const bg = c.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#0b1a16');
  bg.addColorStop(0.5, '#123128');
  bg.addColorStop(1, '#0a1512');
  c.fillStyle = bg;
  c.fillRect(0, 0, W, H);
  // 가는 세로 결 (무광 질감)
  for (let x = 0; x < W; x += 3) {
    c.fillStyle = `rgba(255,255,255,${Math.random() * 0.025})`;
    c.fillRect(x, 0, 1, H);
  }
  const gold = c.createLinearGradient(0, 0, W, 0);
  for (let k = 0; k <= 8; k++) gold.addColorStop(k / 8, k % 2 ? '#e9cf86' : '#a77f34');
  c.fillStyle = gold;
  c.strokeStyle = gold;
  // 위아래 금박 띠 (두 줄씩)
  for (const y of [26, 40, H - 44, H - 30]) c.fillRect(0, y, W, y === 26 || y === H - 30 ? 5 : 2);
  // 앞면 가운데(가로 중앙)가 캔 앞
  const cx = W / 2;
  // 문장: 금테 원 + 초승달 + 별
  c.lineWidth = 4;
  c.beginPath();
  c.arc(cx, 150, 62, 0, Math.PI * 2);
  c.stroke();
  c.lineWidth = 1.5;
  c.beginPath();
  c.arc(cx, 150, 54, 0, Math.PI * 2);
  c.stroke();
  c.beginPath();
  c.arc(cx - 6, 150, 34, 0, Math.PI * 2);
  c.fill();
  c.fillStyle = '#123128';
  c.beginPath();
  c.arc(cx + 8, 140, 30, 0, Math.PI * 2);
  c.fill();
  c.fillStyle = gold;
  const star = (x, y, r) => {
    c.beginPath();
    for (let k = 0; k < 10; k++) {
      const a = -Math.PI / 2 + (k * Math.PI) / 5;
      const rr = k % 2 ? r * 0.42 : r;
      k ? c.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr) : c.moveTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
    }
    c.closePath();
    c.fill();
  };
  star(cx + 22, 128, 11);
  // 문장 양옆 월계수 같은 잎 줄
  for (const sx of [-1, 1]) {
    for (let k = 0; k < 7; k++) {
      const a = Math.PI / 2 + sx * (0.5 + k * 0.28);
      const x = cx + Math.cos(a) * 82;
      const y = 150 + Math.sin(a) * 82;
      c.save();
      c.translate(x, y);
      c.rotate(a + (sx > 0 ? Math.PI / 2 : -Math.PI / 2));
      c.beginPath();
      c.ellipse(0, 0, 4, 10, 0, 0, Math.PI * 2);
      c.fill();
      c.restore();
    }
  }
  // 이름 (가상의 상표)
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.font = 'bold 54px "Nanum Myeongjo", Georgia, "Times New Roman", serif';
  c.fillText('NOCTURNE', cx, 262);
  c.font = '20px Georgia, "Times New Roman", serif';
  c.fillText('P R E M I U M   L A G E R', cx, 306);
  c.font = 'italic 15px Georgia, serif';
  c.fillText('— est. 1931 —', cx, 70);
  c.fillRect(cx - 120, 285, 240, 1.5);
  // 뒷면(양 끝): 작은 글씨 줄 + 바코드 + 동그란 표시
  c.globalAlpha = 0.75;
  for (const bx of [80, W - 80]) {
    for (let k = 0; k < 7; k++) c.fillRect(bx - 60 + (k % 2) * 8, 110 + k * 16, 120 - (k % 3) * 22, 4);
  }
  c.globalAlpha = 1;
  c.fillStyle = '#e8e2cf';
  c.fillRect(W - 150, 250, 100, 70);
  c.fillStyle = '#111';
  for (let x = W - 144; x < W - 56; x += 2 + Math.floor(Math.random() * 3)) c.fillRect(x, 256, Math.random() < 0.5 ? 1 : 2.5, 52);
  c.strokeStyle = gold;
  c.lineWidth = 2;
  c.beginPath();
  c.arc(100, 285, 22, 0, Math.PI * 2);
  c.stroke();
  // 손때·긁힘 (살짝)
  for (let k = 0; k < 40; k++) {
    c.strokeStyle = `rgba(255,255,255,${Math.random() * 0.08})`;
    c.lineWidth = 0.8;
    c.beginPath();
    const x = Math.random() * W;
    const y = Math.random() * H;
    c.moveTo(x, y);
    c.lineTo(x + (Math.random() - 0.5) * 40, y + (Math.random() - 0.5) * 6);
    c.stroke();
  }
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
let _beerLabel = null;

function makeBeer() {
  // (53차 사용자) 시중 맥주캔처럼: 아래가 오목하게 좁아지는 바닥, 위가 좁아지는 어깨·목, 말아 접은 테(이중 접합), 오목한 뚜껑,
  // 가운데 리벳에 물린 진짜 따개(손가락 구멍 뚫린 둥근 판, 앞코가 마시는 구멍 자국 위), 물방울 모양 눌린 자국. 겉은 고급 라벨 그림
  const g = new THREE.Group();
  const R = 0.02;
  const alu = M(0xc9ccd2, { metalness: 0.9, roughness: 0.28 });
  alu.side = THREE.DoubleSide;
  const lidY = 0.0709;
  const prof = [
    [0, 0.0045], [0.008, 0.004], [0.0125, 0.0012], [0.015, 0], [0.0168, 0.0006], [0.0192, 0.0035], [0.02, 0.0065],
    [0.02, 0.0625], [0.0193, 0.0655], [0.0176, 0.0695], [0.0172, 0.0712], [0.0177, 0.0722], [0.0174, 0.073], [0.0166, 0.0727],
    [0.0161, 0.0712], [0.0156, lidY], [0, lidY],
  ].map(([x, y]) => new THREE.Vector2(x, y));
  g.add(mesh(new THREE.LatheGeometry(prof, 40), alu));
  // 라벨 (앞면 = +z 가 그림 가운데)
  if (!_beerLabel) _beerLabel = beerLabel();
  const labelMat = new THREE.MeshStandardMaterial({ map: _beerLabel, metalness: 0.45, roughness: 0.38 });
  g.add(mesh(new THREE.CylinderGeometry(R + 0.0003, R + 0.0003, 0.056, 48, 1, true, Math.PI, Math.PI * 2), labelMat, 0, 0.0345, 0));
  // 뚜껑: 눌린 고리, 마시는 구멍의 물방울 모양 눌린 자국, 가운데 리벳
  const press = mesh(new THREE.TorusGeometry(R * 0.66, 0.0004, 4, 30), alu, 0, lidY + 0.0002, 0);
  press.rotation.x = Math.PI / 2;
  g.add(press);
  const drop = new THREE.Shape();
  // (shape y 가 -로 갈수록 캔 앞쪽 +z — 아래에서 x 축으로 -90도 눕힘)
  drop.moveTo(0, -0.0012);
  drop.bezierCurveTo(-0.0052, -0.0012, -0.0062, -0.0085, 0, -0.0122);
  drop.bezierCurveTo(0.0062, -0.0085, 0.0052, -0.0012, 0, -0.0012);
  const score = new THREE.Line(new THREE.BufferGeometry().setFromPoints(drop.getPoints(24)), new THREE.LineBasicMaterial({ color: 0x6d7077 }));
  score.rotation.x = -Math.PI / 2;
  score.position.set(0, lidY + 0.0003, 0);
  g.add(score);
  // 마시는 구멍 (처음엔 숨김)
  const hole = new THREE.Mesh(new THREE.ShapeGeometry(drop), new THREE.MeshBasicMaterial({ color: 0x050505, side: THREE.DoubleSide }));
  hole.rotation.x = -Math.PI / 2;
  hole.position.set(0, lidY + 0.00035, 0);
  hole.visible = false;
  g.add(hole);
  // 따개: 리벳(가운데)을 축으로 뒤쪽 손가락 고리가 들린다. 앞코는 구멍 자국 위
  const tabPivot = new THREE.Group();
  tabPivot.position.set(0, lidY + 0.0006, 0);
  const ts = new THREE.Shape();
  const tw = 0.0047;
  const y0 = -0.0042; // 앞코 (shape y = -z)
  const y1 = 0.0128; // 뒤 고리 끝
  ts.moveTo(-tw * 0.6, y0);
  ts.quadraticCurveTo(0, y0 - 0.0016, tw * 0.6, y0);
  ts.lineTo(tw, y0 + 0.004);
  ts.lineTo(tw, y1 - 0.004);
  ts.quadraticCurveTo(tw, y1, 0, y1);
  ts.quadraticCurveTo(-tw, y1, -tw, y1 - 0.004);
  ts.lineTo(-tw, y0 + 0.004);
  ts.lineTo(-tw * 0.6, y0);
  const fh = new THREE.Path();
  fh.absellipse(0, 0.0083, 0.0029, 0.0025, 0, Math.PI * 2, true);
  ts.holes.push(fh);
  const tabGeo = new THREE.ExtrudeGeometry(ts, { depth: 0.0005, bevelEnabled: true, bevelThickness: 0.00015, bevelSize: 0.0002, bevelSegments: 1, curveSegments: 14 });
  tabGeo.rotateX(Math.PI / 2); // shape y → +z ... 아래에서 뒤집음
  tabGeo.scale(1, 1, -1); // shape y → -z (앞코가 +z 쪽)
  const tab = new THREE.Mesh(tabGeo, alu);
  tab.castShadow = true;
  tabPivot.add(tab);
  // 따개 판의 눌린 홈 (힘 받는 줄)
  tabPivot.add(mesh(new THREE.BoxGeometry(0.0006, 0.0003, 0.006), M(0x9a9da4, { metalness: 0.9, roughness: 0.35 }), 0, 0.0006, -0.001));
  g.add(tabPivot);
  g.add(mesh(new THREE.CylinderGeometry(0.0014, 0.0016, 0.0012, 10), alu, 0, lidY + 0.0006, 0));
  g.userData = {
    restRot: [0, 0.4, 0],
    restY: 0,
    tab: tabPivot,
    cap: tabPivot,
    hole,
    canH: lidY + 0.002,
    /** 따개를 든다 k: 0 → 1 (1 = 들렸다가 다시 눕혀짐은 연출에서) */
    setTab(a) {
      tabPivot.rotation.x = a;
    },
  };
  return g;
}

function makeInverter() {
  // (37차 사용자) 다시 만든 인버터: 테두리가 바깥으로 튀어나온 얕은 쇠 쟁반 안에, 가운데 큰 선택 스위치(크롬 테 + 검은 손잡이, 기본은 세로),
  // 스위치 양옆에 둥근 흰 표시등 두 개씩(전선으로 이어짐), 양옆 회로판·아래 단자대, 위로 넘나드는 낡은 전선.
  // valve.rotation.y: 0 = 세로(기본) → +90도(위에서 보면 반시계) = 가로(작동). setTop(on) = 표시등 네 개를 한꺼번에 켠다
  const g = new THREE.Group();
  const W = 0.08;
  const D = 0.05;
  const frame = M(0x8d8c88, { metalness: 0.85, roughness: 0.42 }, 'metal');
  const frameDk = M(0x5c5b58, { metalness: 0.8, roughness: 0.5 }, 'metal');
  const dark = M(0x131211, { roughness: 0.8 });
  const chrome = M(0xd6d6d2, { metalness: 0.95, roughness: 0.16 });
  // (53차 사용자: 화면이 움직일 때 모서리가 지지직) 원인 = 긴 벽·짧은 벽·날개가 귀퉁이에서 같은 자리를 차지해
  // 윗면·바깥면이 똑같은 평면에 겹쳐 있었다 → 부품끼리 서로 겹치지 않고 맞닿게만 (모양은 그대로)
  const WALL = 0.0026;
  const WH = 0.0125;
  // 바닥 판 (벽 안쪽에만)
  g.add(mesh(new THREE.BoxGeometry(W - WALL * 2, 0.003, D - WALL * 2), dark, 0, 0.0015, 0));
  for (const [w, d, x, z] of [
    [W, WALL, 0, D / 2 - WALL / 2],
    [W, WALL, 0, -D / 2 + WALL / 2],
    [WALL, D - WALL * 2, W / 2 - WALL / 2, 0], // 짧은 벽은 긴 벽 사이에 끼움
    [WALL, D - WALL * 2, -W / 2 + WALL / 2, 0],
  ]) g.add(mesh(new THREE.BoxGeometry(w, WH, d), frame, x, WH / 2, z));
  // 바깥으로 튀어나온 테두리 날개(위쪽 가장자리) + 아래쪽 받침 턱 — 벽 바깥면에서 시작해 귀퉁이에서 서로 겹치지 않게
  const LIP = 0.0042;
  for (const [w, d, x, z] of [
    [W + LIP * 2, LIP, 0, D / 2 + LIP / 2],
    [W + LIP * 2, LIP, 0, -D / 2 - LIP / 2],
    [LIP, D, W / 2 + LIP / 2, 0],
    [LIP, D, -W / 2 - LIP / 2, 0],
  ]) {
    g.add(mesh(new THREE.BoxGeometry(w, 0.0016, d), frame, x, WH - 0.0008, z));
    g.add(mesh(new THREE.BoxGeometry(w * 0.985, 0.0011, d * 0.7), frameDk, x, 0.0022, z));
  }
  // 테두리 날개의 볼트 (네 귀 + 긴 변 가운데)
  for (const [x, z] of [
    [-1, -1], [1, -1], [-1, 1], [1, 1], [0, -1], [0, 1],
  ]) {
    const bx = x * (W / 2 + LIP / 2);
    const bz = z * (D / 2 + LIP / 2);
    g.add(mesh(new THREE.CylinderGeometry(0.0013, 0.0013, 0.0012, 6), frameDk, bx, WH + 0.0005, bz));
  }
  // 안쪽 벽을 따라 도는 보강 띠
  for (const sz of [-1, 1]) g.add(mesh(new THREE.BoxGeometry(W - WALL * 2, 0.0012, 0.0012), frameDk, 0, 0.0078, sz * (D / 2 - WALL - 0.0006)));

  // 전선: 지나가는 점들을 잇는 굵기 있는 줄
  const wire = (pts, color, r = 0.00095) => {
    const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)));
    const w = new THREE.Mesh(new THREE.TubeGeometry(curve, 14, r, 5), M(color, { roughness: 0.75 }));
    w.castShadow = true;
    g.add(w);
  };

  // 양옆 회로판 + 부품, 작은 빨강/파랑 불
  const pcb = M(0x1b3552, { roughness: 0.6 });
  const leds = [];
  for (const sx of [-1, 1]) {
    g.add(mesh(new THREE.BoxGeometry(0.0155, 0.0016, 0.03), pcb, sx * 0.0285, 0.0038, -0.003));
    // 납땜 점
    for (let i = 0; i < 5; i++) g.add(mesh(new THREE.CylinderGeometry(0.0006, 0.0006, 0.0005, 6), chrome, sx * (0.023 + (i % 3) * 0.0045), 0.0048, -0.015 + i * 0.0052));
    // 검은 칩·원통 콘덴서·저항
    g.add(mesh(new THREE.BoxGeometry(0.0058, 0.0024, 0.0074), M(0x0b0b0b, { roughness: 0.5 }), sx * 0.0298, 0.0058, -0.0095));
    g.add(mesh(new THREE.CylinderGeometry(0.0021, 0.0021, 0.0052, 10), M(0x1c1c22, { roughness: 0.5 }), sx * 0.0255, 0.0072, 0.0015));
    g.add(mesh(new THREE.CylinderGeometry(0.0021, 0.0021, 0.0004, 10), chrome, sx * 0.0255, 0.01, 0.0015));
    const res = mesh(new THREE.CylinderGeometry(0.0009, 0.0009, 0.0056, 8), M(0xb89a62, { roughness: 0.7 }), sx * 0.0325, 0.0056, 0.0025);
    res.rotation.x = Math.PI / 2;
    g.add(res);
    const l = mesh(new THREE.SphereGeometry(0.0013, 8, 6), glow(sx < 0 ? 0xff2020 : 0x2a6cff, 1.6), sx * 0.033, 0.0056, -0.0155);
    leds.push(l);
    g.add(l);
  }
  // 아래쪽 단자대: 검은 받침 + 나사 머리(일자 홈)
  for (const sx of [-1, 1]) {
    g.add(mesh(new THREE.BoxGeometry(0.021, 0.0046, 0.0076), M(0x0e0e10, { roughness: 0.6 }), sx * 0.0255, 0.0052, D / 2 - WALL - 0.0045));
    for (let i = 0; i < 3; i++) {
      const tx = sx * (0.0185 + i * 0.007);
      g.add(mesh(new THREE.CylinderGeometry(0.0019, 0.0019, 0.0016, 10), chrome, tx, 0.0082, D / 2 - WALL - 0.0045));
      const slot = mesh(new THREE.BoxGeometry(0.003, 0.0004, 0.0006), dark, tx, 0.0091, D / 2 - WALL - 0.0045);
      slot.rotation.y = i * 0.9 + (sx > 0 ? 0.4 : 1.3);
      g.add(slot);
    }
  }

  // 가운데 선택 스위치: 둥근 쇠 받침 → 눈금 판 → 굵은 크롬 테 → 검은 몸통 → 손잡이
  g.add(mesh(new THREE.CylinderGeometry(0.0158, 0.0164, 0.0034, 28), frameDk, 0, 0.0047, 0));
  g.add(mesh(new THREE.CylinderGeometry(0.0146, 0.0146, 0.0012, 28), M(0xdedbd0, { roughness: 0.5 }), 0, 0.007, 0));
  // 눈금 (세로·가로 자리에 굵은 눈금, 사이에 가는 눈금)
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const big = i % 3 === 0;
    const t = mesh(new THREE.BoxGeometry(big ? 0.0011 : 0.0006, 0.0003, big ? 0.0032 : 0.002), dark, Math.sin(a) * 0.0126, 0.0078, Math.cos(a) * 0.0126);
    t.rotation.y = a;
    g.add(t);
  }
  const ring = mesh(new THREE.TorusGeometry(0.0108, 0.0019, 10, 30), chrome, 0, 0.0086, 0);
  ring.rotation.x = Math.PI / 2;
  g.add(ring);
  g.add(mesh(new THREE.CylinderGeometry(0.0104, 0.0108, 0.0042, 26), chrome, 0, 0.0082, 0));
  const valve = new THREE.Group();
  valve.add(mesh(new THREE.CylinderGeometry(0.0086, 0.0092, 0.0036, 24), dark, 0, 0.0018, 0));
  // 손잡이: 가운데가 높고 양 끝으로 낮아지는 날개 (옆에서 보면 사다리꼴), 한쪽 끝에 흰 표시 줄
  const wing = new THREE.Shape();
  wing.moveTo(-0.0118, 0);
  wing.lineTo(0.0118, 0);
  wing.lineTo(0.0102, 0.0046);
  wing.lineTo(0.004, 0.0066);
  wing.lineTo(-0.004, 0.0066);
  wing.lineTo(-0.0102, 0.0046);
  wing.closePath();
  const wingGeo = new THREE.ExtrudeGeometry(wing, { depth: 0.0054, bevelEnabled: true, bevelSize: 0.0005, bevelThickness: 0.0005, bevelSegments: 1 });
  wingGeo.translate(0, 0, -0.0027);
  const lever = new THREE.Mesh(wingGeo, dark);
  lever.castShadow = true;
  lever.rotation.y = Math.PI / 2; // 긴 쪽이 z(세로)
  lever.position.y = 0.0034;
  valve.add(lever);
  valve.add(mesh(new THREE.BoxGeometry(0.0011, 0.0004, 0.0052), M(0xe8e6de, { roughness: 0.5 }), 0, 0.0103, -0.0062));
  valve.position.set(0, 0.0102, 0);
  g.add(valve);

  // 스위치 양옆의 둥근 표시등 두 개씩: 쇠 고리 + 우윳빛 돔. 켜지면 은은한 흰빛
  const lampOff = M(0x77756d, { roughness: 0.35 });
  const lampOn = new THREE.MeshStandardMaterial({ color: 0xcfcbbb, emissive: 0xefe9d6, emissiveIntensity: 1.0, roughness: 0.4 });
  const topLeds = [];
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const x = sx * 0.0186;
      const z = sz * 0.0056 - 0.0004;
      g.add(mesh(new THREE.CylinderGeometry(0.0034, 0.0037, 0.0046, 16), chrome, x, 0.0058, z));
      const dome = mesh(new THREE.SphereGeometry(0.0027, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), lampOff, x, 0.008, z);
      dome.scale.y = 0.7;
      topLeds.push(dome);
      g.add(dome);
      // 표시등 → 회로판으로 가는 전선
      wire([[x + sx * 0.003, 0.0062, z], [x + sx * 0.0055, 0.0088, z + sz * 0.002], [sx * 0.0275, 0.0062, z + sz * 0.004]], sz < 0 ? 0x8f1512 : 0x1a1a1a, 0.0008);
    }
  }
  // 위쪽으로 넘나드는 낡은 전선 (붉은 선 여러 가닥 + 검은 선, 벽을 타고 넘는다)
  wire([[-0.031, 0.0052, -0.012], [-0.022, 0.0118, -0.019], [-0.008, 0.0128, -0.0215], [0.004, 0.0098, -0.016], [0.0, 0.009, -0.0105]], 0x8f1512, 0.0011);
  wire([[0.031, 0.0052, -0.013], [0.024, 0.0122, -0.0205], [0.011, 0.0132, -0.0222], [0.003, 0.0108, -0.017]], 0x6e1010, 0.001);
  wire([[-0.0255, 0.0098, 0.0015], [-0.019, 0.0128, -0.012], [-0.006, 0.0118, -0.0195], [0.013, 0.0124, -0.019], [0.0255, 0.0098, 0.0015]], 0x191919, 0.0012);
  wire([[-0.034, 0.0052, 0.004], [-0.0362, 0.0105, 0.01], [-0.031, 0.0128, 0.0165], [-0.0255, 0.0082, 0.0195]], 0x8f1512, 0.0009);
  wire([[0.034, 0.0052, 0.003], [0.0366, 0.0112, 0.009], [0.03, 0.0126, 0.0162], [0.0185, 0.0086, 0.0195]], 0x191919, 0.001);
  wire([[-0.0115, 0.0056, 0.0195], [-0.004, 0.0074, 0.0168], [0.005, 0.0062, 0.0188], [0.0115, 0.0056, 0.0195]], 0xb08a1c, 0.0008);
  // 전선 묶은 절연 테이프
  for (const [x, y, z, ry] of [
    [-0.008, 0.0128, -0.0215, 0.2],
    [0.013, 0.0126, -0.0195, -0.3],
  ]) {
    const t = mesh(new THREE.BoxGeometry(0.0044, 0.003, 0.0036), M(0x0c0c0c, { roughness: 0.95 }), x, y, z);
    t.rotation.y = ry;
    g.add(t);
  }
  const setTop = (on) => topLeds.forEach((l) => (l.material = on ? lampOn : lampOff));
  g.userData = { restRot: [0, 0.3, 0], restY: 0, valve, leds, topLeds, setTop };
  return g;
}

// 대포폰: 접힌 폴더폰. 세운 상태 기준 아래 반쪽(키패드) + 경첩 + 위 반쪽(화면).
// hinge.rotation.x: CLOSED = 접힘, OPEN = 펼침. 화면은 위 반쪽의 안쪽 면.
// (17차 사용자: 너무 투박함 → 다듬기, 더 세로로 길고 화면은 작게) 2026-11-14
const PHONE_W = 0.044;
const PHONE_HALF = 0.057;
const PHONE_T = 0.0062; // (53차 사용자) 벽돌 같던 두께(0.011) → 얇게
/** 모서리가 둥근 납작한 판 (가로 w, 세로 h, 두께 t, 모서리 반지름 r) — 가운데가 원점 */
function roundSlab(w, h, t, r) {
  const sh = new THREE.Shape();
  const x0 = -w / 2,
    y0 = -h / 2;
  sh.moveTo(x0 + r, y0);
  sh.lineTo(x0 + w - r, y0);
  sh.quadraticCurveTo(x0 + w, y0, x0 + w, y0 + r);
  sh.lineTo(x0 + w, y0 + h - r);
  sh.quadraticCurveTo(x0 + w, y0 + h, x0 + w - r, y0 + h);
  sh.lineTo(x0 + r, y0 + h);
  sh.quadraticCurveTo(x0, y0 + h, x0, y0 + h - r);
  sh.lineTo(x0, y0 + r);
  sh.quadraticCurveTo(x0, y0, x0 + r, y0);
  const b = Math.min(0.0018, t * 0.25);
  const geo = new THREE.ExtrudeGeometry(sh, { depth: t - b * 2, bevelEnabled: true, bevelThickness: b, bevelSize: b, bevelSegments: 2, curveSegments: 5 });
  geo.translate(0, 0, -(t - b * 2) / 2);
  return geo;
}
/** 한쪽 끝(r0 = 아래 y-, r1 = 위 y+)을 따로 둥글릴 수 있는 판. 두께 방향 모서리도 넉넉히 굴린다 (옛 폴더폰의 조약돌 같은 몸통) */
function pebbleSlab(w, h, t, r0, r1) {
  const sh = new THREE.Shape();
  const x0 = -w / 2,
    y0 = -h / 2;
  sh.moveTo(x0 + r0, y0);
  sh.lineTo(x0 + w - r0, y0);
  sh.absarc(x0 + w - r0, y0 + r0, r0, -Math.PI / 2, 0, false);
  sh.lineTo(x0 + w, y0 + h - r1);
  sh.absarc(x0 + w - r1, y0 + h - r1, r1, 0, Math.PI / 2, false);
  sh.lineTo(x0 + r1, y0 + h);
  sh.absarc(x0 + r1, y0 + h - r1, r1, Math.PI / 2, Math.PI, false);
  sh.lineTo(x0, y0 + r0);
  sh.absarc(x0 + r0, y0 + r0, r0, Math.PI, Math.PI * 1.5, false);
  const b = t * 0.36;
  const geo = new THREE.ExtrudeGeometry(sh, { depth: t - b * 2, bevelEnabled: true, bevelThickness: b, bevelSize: b * 0.8, bevelOffset: -b * 0.8, bevelSegments: 5, curveSegments: 10 });
  geo.translate(0, 0, -(t - b * 2) / 2);
  return geo;
}
function makePhone() {
  const g = new THREE.Group();
  const body = M(0x1d1f24, { roughness: 0.42, metalness: 0.35 }, 'paint');
  const trim = M(0x6a6e77, { roughness: 0.3, metalness: 0.8 }, 'metal');
  const dark = M(0x0a0c10, { roughness: 0.2 });
  // 아래 반쪽 (키패드가 +z 면) — 모서리가 둥근 판, 아래 끝은 살짝 더 둥글게
  const bottom = new THREE.Group();
  // (43차 사용자) 각진 네모가 아니라 옛 폴더폰처럼 둥글게: 바깥 끝은 크게 둥글고, 두께 모서리도 조약돌처럼 굴렸다
  bottom.add(mesh(pebbleSlab(PHONE_W, PHONE_HALF, PHONE_T, 0.0155, 0.006), body, 0, PHONE_HALF / 2, 0));
  // 키패드 판(살짝 들어간 검은 판) + 작은 숫자 키 4x3 + 통화·종료 키
  // (55차 사용자) 버튼이 많이 튀어나와 있었다 → 판·키를 거의 겉면 높이로 낮춤 (판 +0.15mm, 키 윗면 +0.45mm)
  bottom.add(mesh(pebbleSlab(PHONE_W * 0.8, PHONE_HALF * 0.6, 0.0003, 0.0095, 0.003), dark, 0, PHONE_HALF * 0.39, PHONE_T / 2));
  const keyMat = M(0x5d626a, { roughness: 0.55, emissive: 0x0e2a1c, emissiveIntensity: 0.5 });
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 3; c++) {
      bottom.add(mesh(roundSlab(0.0095, 0.0055, 0.0012, 0.0018), keyMat, -0.0115 + c * 0.0115, 0.0112 + r * 0.0068, PHONE_T / 2 - 0.00015));
    }
  }
  bottom.add(mesh(roundSlab(0.008, 0.005, 0.0012, 0.0018), M(0x2f6b3c, { roughness: 0.5 }), -0.0135, 0.0395, PHONE_T / 2 - 0.00015));
  bottom.add(mesh(roundSlab(0.008, 0.005, 0.0012, 0.0018), M(0x7a2a24, { roughness: 0.5 }), 0.0135, 0.0395, PHONE_T / 2 - 0.00015));
  // 둥근 방향키
  bottom.add(mesh(new THREE.CylinderGeometry(0.0062, 0.0062, 0.0012, 20), trim, 0, 0.047, PHONE_T / 2 - 0.0003).rotateX(Math.PI / 2));
  bottom.add(mesh(new THREE.CylinderGeometry(0.0024, 0.0024, 0.0012, 12), keyMat, 0, 0.047, PHONE_T / 2 - 0.0001).rotateX(Math.PI / 2));
  // 아래 끝 마이크 구멍
  bottom.add(mesh(new THREE.BoxGeometry(0.006, 0.0012, 0.001), dark, 0, 0.0034, PHONE_T / 2 + 0.0001));
  g.add(bottom);

  // 화면 (알 수 없는 패턴이 지지직)
  const cv = document.createElement('canvas');
  cv.width = 96;
  cv.height = 112;
  const ctx = cv.getContext('2d');
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.NearestFilter;
  // (35차 사용자) 흰 바탕에 알 수 없는 기하학 무늬(점 무늬·네모 속 타원·집 모양 블록)가 왼쪽 위 대각선으로 계속 흘러간다
  const TILE = 64;
  const tile = document.createElement('canvas');
  tile.width = tile.height = TILE;
  {
    const c = tile.getContext('2d');
    c.fillStyle = '#f4f4f0';
    c.fillRect(0, 0, TILE, TILE);
    c.fillStyle = '#111';
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
      const r = 0.7 + ((x * 3 + y * 5) % 4) * 0.35;
      c.beginPath();
      c.arc(x * 8 + (y % 2) * 4 + 2, y * 8 + 2, r, 0, 7);
      c.fill();
    }
    c.lineWidth = 1.6;
    c.strokeStyle = '#111';
    c.fillStyle = '#f4f4f0';
    // 네모 속 타원 두 장
    for (const [x, y] of [[2, 2], [22, 2]]) {
      c.fillRect(x, y, 18, 22);
      c.strokeRect(x, y, 18, 22);
      c.beginPath();
      c.ellipse(x + 9, y + 12, 5, 7, 0, 0, 7);
      c.lineWidth = 2.2;
      c.stroke();
      c.lineWidth = 1.6;
    }
    // 집 모양 블록 (세모 지붕 + 네모 칸들)
    c.beginPath();
    c.moveTo(34, 46);
    c.lineTo(46, 32);
    c.lineTo(58, 46);
    c.closePath();
    c.fill();
    c.stroke();
    for (const [x, y, w, h] of [[34, 46, 12, 12], [46, 46, 12, 12], [4, 40, 26, 10], [4, 50, 13, 10]]) {
      c.fillRect(x, y, w, h);
      c.strokeRect(x, y, w, h);
    }
    c.beginPath();
    c.arc(52, 14, 6, 0, 7);
    c.fill();
    c.stroke();
  }
  // (36차 사용자) 더 조잡하게: 삐뚤게 겹친 낙서 — 어긋난 선·엑스표·지그재그·삐져나온 덧칠·얼룩 (값은 고정된 난수라 매번 같다)
  {
    const c = tile.getContext('2d');
    let sd = 7;
    const rnd = () => (sd = (sd * 16807) % 2147483647) / 2147483647;
    c.strokeStyle = '#111';
    c.fillStyle = '#111';
    for (let i = 0; i < 9; i++) {
      c.lineWidth = 0.8 + rnd() * 2.2;
      const x = rnd() * TILE;
      const y = rnd() * TILE;
      c.beginPath();
      c.moveTo(x, y);
      for (let j = 0; j < 3; j++) c.lineTo(x + (rnd() - 0.5) * 26, y + (rnd() - 0.5) * 26);
      c.stroke();
    }
    for (let i = 0; i < 5; i++) {
      const x = rnd() * TILE;
      const y = rnd() * TILE;
      const r = 2 + rnd() * 3;
      c.lineWidth = 1.2;
      c.beginPath();
      c.moveTo(x - r, y - r);
      c.lineTo(x + r, y + r * 0.8);
      c.moveTo(x + r, y - r * 0.9);
      c.lineTo(x - r * 0.8, y + r);
      c.stroke();
    }
    for (let i = 0; i < 6; i++) {
      c.save();
      c.translate(rnd() * TILE, rnd() * TILE);
      c.rotate((rnd() - 0.5) * 1.2);
      if (i % 2) c.fillRect(-3, -2, 4 + rnd() * 7, 2 + rnd() * 4);
      else {
        c.lineWidth = 1;
        c.strokeRect(-4, -3, 5 + rnd() * 8, 4 + rnd() * 6);
      }
      c.restore();
    }
    c.fillStyle = '#f4f4f0';
    for (let i = 0; i < 7; i++) c.fillRect(rnd() * TILE, rnd() * TILE, 2 + rnd() * 6, 1 + rnd() * 3);
  }
  let pat = null;
  let patInv = null;
  const drawScreen = (mode = 'off', time = 0, hard = false) => {
    if (mode === 'pattern' && hard) {
      // (81차 사용자) 하드모드: 거의 검은(하지만 꺼진 검정이 아닌, 켜진 화면의 어두운 청회색) 바탕에 흰 무늬가 오른쪽 아래 대각선으로 흐른다
      if (!patInv) {
        const inv = document.createElement('canvas');
        inv.width = tile.width;
        inv.height = tile.height;
        const ic = inv.getContext('2d');
        ic.drawImage(tile, 0, 0);
        ic.globalCompositeOperation = 'difference';
        ic.fillStyle = '#ffffff';
        ic.fillRect(0, 0, inv.width, inv.height);
        ic.globalCompositeOperation = 'lighter';
        ic.fillStyle = '#0c1420'; // 꺼진 화면보다 또렷이 밝은 어두운 바탕
        ic.fillRect(0, 0, inv.width, inv.height);
        patInv = ctx.createPattern(inv, 'repeat');
      }
      const off = (time * 234) % TILE;
      ctx.save();
      ctx.fillStyle = '#0c1420';
      ctx.fillRect(0, 0, 96, 112);
      ctx.translate(48, 56);
      ctx.rotate(-0.13);
      ctx.translate(off, off);
      ctx.fillStyle = patInv;
      ctx.fillRect(-140 - off, -140 - off, 280, 280);
      ctx.restore();
      tex.needsUpdate = true;
      return;
    }
    if (mode === 'pattern') {
      pat ??= ctx.createPattern(tile, 'repeat');
      const off = (time * 234) % TILE; // (37차) 다시 3배 // 왼쪽 위로 흘러가는 속도 (px/초) — (36차 사용자) 3배
      ctx.save();
      ctx.fillStyle = '#f4f4f0';
      ctx.fillRect(0, 0, 96, 112);
      ctx.translate(48, 56);
      ctx.rotate(-0.13);
      ctx.translate(-off, -off);
      ctx.fillStyle = pat;
      ctx.fillRect(-140 + off, -140 + off, 280, 280);
      ctx.restore();
      tex.needsUpdate = true;
      return;
    }
    ctx.fillStyle = mode === 'off' ? '#05070a' : '#0b1a12';
    ctx.fillRect(0, 0, 96, 112);
    if (mode === 'glitch') {
      // 잡음 블록 + 가로 줄 + 알 수 없는 기호
      for (let i = 0; i < 70; i++) {
        const v = Math.random();
        ctx.fillStyle = v < 0.5 ? `rgba(120,255,170,${0.15 + Math.random() * 0.5})` : `rgba(255,255,255,${Math.random() * 0.35})`;
        ctx.fillRect(Math.random() * 96, Math.random() * 112, 2 + Math.random() * 14, 1 + Math.random() * 4);
      }
      ctx.fillStyle = 'rgba(160,255,190,0.9)';
      ctx.font = 'bold 16px monospace';
      const glyphs = '#%&@$?!/<>[]{}=+*01';
      for (let r = 0; r < 4; r++) {
        let line = '';
        for (let c = 0; c < 6; c++) line += glyphs[Math.floor(Math.random() * glyphs.length)];
        ctx.fillText(line, 4 + Math.random() * 6, 24 + r * 24);
      }
      const y = Math.random() * 112;
      ctx.fillStyle = 'rgba(255,255,255,0.5)';
      ctx.fillRect(0, y, 96, 2);
    }
    tex.needsUpdate = true;
  };
  drawScreen('off');

  // 위 반쪽: 경첩에 매달려 접혔다 펼쳐진다
  const hinge = new THREE.Group();
  hinge.position.set(0, PHONE_HALF, PHONE_T / 2);
  const top = new THREE.Group();
  top.add(mesh(pebbleSlab(PHONE_W, PHONE_HALF, PHONE_T * 0.85, 0.006, 0.0155), body, 0, PHONE_HALF / 2, -PHONE_T * 0.45));
  // 화면 테두리(검은 판) + 작은 화면 + 위쪽 수화구 틈
  top.add(mesh(roundSlab(PHONE_W * 0.8, PHONE_HALF * 0.66, 0.001, 0.003), dark, 0, PHONE_HALF * 0.52, -PHONE_T * 0.02 - 0.0006));
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(PHONE_W * 0.64, PHONE_HALF * 0.48), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }));
  screen.position.set(0, PHONE_HALF * 0.5, -PHONE_T * 0.02);
  top.add(screen);
  top.add(mesh(new THREE.BoxGeometry(0.01, 0.0014, 0.001), trim, 0, PHONE_HALF * 0.9, -PHONE_T * 0.02));
  // 경첩 원통 (양쪽 끝 마디) — 따로 된 부품: 부러뜨리면 빠져서 떨어진다 (2026-11-15 사용자)
  const hingePart = new THREE.Group();
  // (53차 사용자) 경첩은 두 반쪽 두께를 감싸는 둥근 통(축이 경첩 축) — 접든 펴든 가운데가 자연스럽게 이어져 보인다. 양 끝은 쇠 마개
  hingePart.add(mesh(new THREE.CylinderGeometry(PHONE_T * 0.9, PHONE_T * 0.9, PHONE_W * 0.7, 20), body, 0, 0, 0).rotateZ(Math.PI / 2));
  for (const sx of [-1, 1]) hingePart.add(mesh(new THREE.CylinderGeometry(PHONE_T * 0.82, PHONE_T * 0.82, PHONE_W * 0.1, 20), trim, sx * PHONE_W * 0.4, 0, 0).rotateZ(Math.PI / 2));
  hinge.add(hingePart);
  // 바깥쪽 작은 창 + 안테나 꼭지
  top.add(mesh(roundSlab(0.017, 0.011, 0.0012, 0.002), dark, 0, PHONE_HALF * 0.55, -PHONE_T * 0.88));
  top.add(mesh(new THREE.CylinderGeometry(0.0026, 0.003, 0.012, 10), body, PHONE_W * 0.3, PHONE_HALF - 0.0005, -PHONE_T * 0.6));
  // (42차 디테일) 겉면: 작은 창의 쇠 테, 그 위 알림 불, 아래 스피커 틈 세 줄, 위쪽 쇠 띠 / 뒷면(아래 반쪽): 배터리 덮개 이음매·나사·붙은 딱지 / 옆면: 버튼 둘, 아래 끝 충전 구멍
  const zo = -PHONE_T * 0.875;
  top.add(mesh(roundSlab(0.0205, 0.0145, 0.0006, 0.003), trim, 0, PHONE_HALF * 0.55, zo - 0.0002));
  top.add(mesh(new THREE.SphereGeometry(0.0009, 8, 6), glow(0x3ad06a, 0.7), 0.0125, PHONE_HALF * 0.76, zo - 0.0003));
  for (let i = 0; i < 3; i++) top.add(mesh(new THREE.BoxGeometry(0.011 - i * 0.002, 0.0009, 0.0006), dark, 0, PHONE_HALF * 0.27 - i * 0.0028, zo - 0.0002));
  top.add(mesh(new THREE.BoxGeometry(PHONE_W * 0.7, 0.0014, 0.0006), trim, 0, PHONE_HALF * 0.9, zo - 0.0002));
  const zb = -PHONE_T / 2;
  bottom.add(mesh(new THREE.BoxGeometry(PHONE_W * 0.9, 0.0007, 0.0005), dark, 0, PHONE_HALF * 0.66, zb - 0.0002));
  for (const sx of [-1, 1]) bottom.add(mesh(new THREE.CylinderGeometry(0.0011, 0.0011, 0.0006, 8), trim, sx * PHONE_W * 0.36, PHONE_HALF * 0.9, zb - 0.0002).rotateX(Math.PI / 2));
  bottom.add(mesh(new THREE.BoxGeometry(0.02, 0.012, 0.0004), M(0xb9b29c, { roughness: 0.9 }), -0.003, PHONE_HALF * 0.34, zb - 0.0002).rotateZ(0.06));
  for (let i = 0; i < 3; i++) bottom.add(mesh(new THREE.BoxGeometry(0.015 - i * 0.004, 0.0009, 0.0003), M(0x1c1a16, { roughness: 0.9 }), -0.004, PHONE_HALF * 0.34 + 0.003 - i * 0.0028, zb - 0.0005).rotateZ(0.06));
  for (const y of [0.6, 0.76]) bottom.add(mesh(new THREE.BoxGeometry(0.0012, 0.006, 0.003), trim, -PHONE_W / 2 - 0.0003, PHONE_HALF * y, 0));
  bottom.add(mesh(new THREE.BoxGeometry(0.008, 0.001, 0.0028), dark, 0, 0.0002, 0));
  hinge.add(top);
  g.add(hinge);
  const CLOSED = Math.PI * 0.996; // (55차 사용자) 더 꼭 닫히게 (버튼을 낮춰서 가능)
  // 옛날 폴더폰처럼 일자로 다 펴지지 않고 넓은 V 자에서 멈춘다 (약 160도)
  const OPEN = 0.33;
  hinge.rotation.x = CLOSED;

  g.userData = {
    restRot: [-Math.PI / 2, 0, 0.35],
    restY: 0.006,
    hinge,
    top,
    bottom,
    hingePart,
    CLOSED,
    OPEN,
    drawScreen,
  };
  return g;
}

function makeAdrenaline() {
  // 사용자 사진 참고: 검은 금속 틀(세로 막대 4개)로 감싼 유리관 속에 청록빛 코일 약물. 위는 좁은 손잡이 마개,
  // 아래 뚜껑을 열면 구불구불한 가시가 잔뜩 (가시 쪽이 -y)
  const g = new THREE.Group();
  const iron = M(0x1e1d1b, { metalness: 0.75, roughness: 0.45 });
  const rust = M(0x3a2a20, { metalness: 0.5, roughness: 0.7 });
  const glass = new THREE.MeshPhysicalMaterial({ color: 0xffffff, transparent: true, opacity: 0.22, roughness: 0.1 });
  g.add(mesh(new THREE.CylinderGeometry(0.0125, 0.0125, 0.06, 16), glass));
  // 코일 약물 (주입하면 줄어든다)
  const liquid = new THREE.Group();
  const coilMat = M(0x6fb3bd, { metalness: 0.6, roughness: 0.3, emissive: 0x1f5a63, emissiveIntensity: 0.8 });
  for (let i = 0; i < 12; i++) liquid.add(mesh(new THREE.TorusGeometry(0.0095, 0.0016, 6, 18), coilMat, 0, -0.026 + i * 0.0047, 0).rotateX(Math.PI / 2));
  liquid.add(mesh(new THREE.CylinderGeometry(0.0085, 0.0085, 0.054, 12), M(0x2b5d66, { emissive: 0x153f45, emissiveIntensity: 0.6 })));
  g.add(liquid);
  // 위아래 테
  for (const y of [-0.031, 0.031]) g.add(mesh(new THREE.CylinderGeometry(0.0145, 0.0145, 0.008, 16), iron, 0, y, 0));
  // 금속 틀 막대 4개 + 마디
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    g.add(mesh(new THREE.BoxGeometry(0.0035, 0.066, 0.0035), iron, Math.cos(a) * 0.0145, 0, Math.sin(a) * 0.0145));
    for (const y of [-0.015, 0.015]) g.add(mesh(new THREE.BoxGeometry(0.0055, 0.004, 0.0055), rust, Math.cos(a) * 0.0145, y, Math.sin(a) * 0.0145));
  }
  // 위: 좁은 손잡이 마개
  g.add(mesh(new THREE.CylinderGeometry(0.0085, 0.0095, 0.022, 14), iron, 0, 0.046, 0));
  g.add(mesh(new THREE.CylinderGeometry(0.0098, 0.0098, 0.004, 14), rust, 0, 0.056, 0));
  // (43차 디테일) 유리관의 눈금 고리, 틀 막대의 대갈못, 옆에 달린 작은 밸브 꼭지, 위 손잡이 고리, 낡은 꼬리표
  for (let i = 0; i < 5; i++) {
    const tick = mesh(new THREE.TorusGeometry(0.0127, 0.00035, 4, 20, i % 2 ? 1.2 : 2.2), M(0x0c0c0c, { roughness: 0.6 }), 0, -0.02 + i * 0.01, 0);
    tick.rotation.set(Math.PI / 2, 0, 0.4);
    g.add(tick);
  }
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    for (const y of [-0.027, 0, 0.027]) g.add(mesh(new THREE.SphereGeometry(0.0013, 6, 5), M(0x8a8a8e, { metalness: 0.9, roughness: 0.3 }), Math.cos(a) * 0.0166, y, Math.sin(a) * 0.0166));
  }
  const knob = mesh(new THREE.CylinderGeometry(0.0026, 0.0026, 0.007, 8), rust, 0.0178, 0.031, 0);
  knob.rotation.z = Math.PI / 2;
  g.add(knob);
  g.add(mesh(new THREE.BoxGeometry(0.0016, 0.0085, 0.0034), iron, 0.022, 0.031, 0));
  const loop = mesh(new THREE.TorusGeometry(0.0058, 0.0013, 6, 16), iron, 0, 0.0625, 0);
  g.add(loop);
  const tag = mesh(new THREE.BoxGeometry(0.011, 0.007, 0.0004), M(0xb9ad8c, { roughness: 0.9 }), -0.012, 0.052, 0.006);
  tag.rotation.set(0.2, 0.5, 0.5);
  g.add(tag);
  // 아래: 구불구불한 가시가 잔뜩
  const spikes = new THREE.Group();
  const spikeMat = M(0xb0b0b8, { metalness: 0.95, roughness: 0.2 });
  // (2026-11-15 사용자) 핵심 가시 6개만 남김
  const N = 6;
  for (let i = 0; i < N; i++) {
    const a = i * 2.39996; // 해바라기 배치로 고르게
    const r = 0.0105 * Math.sqrt((i + 0.5) / N);
    const len = 0.03 + Math.random() * 0.016;
    const w = 0.004 + Math.random() * 0.004;
    const pts = [];
    for (let j = 0; j <= 6; j++) {
      const t = j / 6;
      const ph = a + t * 5 + Math.random() * 0.3;
      pts.push(new THREE.Vector3(Math.cos(a) * r * (1 + t * 0.6) + Math.cos(ph) * w * t, -0.035 - len * t, Math.sin(a) * r * (1 + t * 0.6) + Math.sin(ph) * w * t));
    }
    spikes.add(mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 14, 0.001, 5), spikeMat));
  }
  g.add(spikes);
  // 뚜껑 (가시를 덮는다)
  const cap = new THREE.Group();
  cap.add(mesh(new THREE.CylinderGeometry(0.0145, 0.013, 0.05, 16), iron, 0, -0.06, 0));
  cap.add(mesh(new THREE.CylinderGeometry(0.0152, 0.0152, 0.006, 16), rust, 0, -0.038, 0));
  // (43차) 뚜껑의 경고 띠(누런 띠 + 검은 빗금)와 끝 마개
  cap.add(mesh(new THREE.CylinderGeometry(0.0143, 0.0138, 0.007, 16), M(0x9a7a1c, { roughness: 0.7 }), 0, -0.058, 0));
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const st = mesh(new THREE.BoxGeometry(0.0022, 0.0078, 0.0006), M(0x0c0c0c, { roughness: 0.8 }), Math.cos(a) * 0.0142, -0.058, Math.sin(a) * 0.0142);
    st.rotation.set(0, -a + Math.PI / 2, 0.5);
    cap.add(st);
  }
  cap.add(mesh(new THREE.CylinderGeometry(0.0105, 0.0085, 0.004, 14), rust, 0, -0.087, 0));
  g.add(cap);
  g.userData = {
    restRot: [0, 0.4, Math.PI / 2],
    restY: 0.015,
    cap,
    plunge: (ms) =>
      animate(ms, (k) => {
        liquid.scale.y = Math.max(0.02, 1 - k);
        liquid.position.y = -0.03 * k;
      }),
  };
  return g;
}

function makePill() {
  // 성냥갑처럼 생긴 직육면체 약 상자 (사용자 사진 참고): 겉 상자(종이) 안에서 속 서랍이 옆(+x)으로 밀려 나온다.
  // 서랍 안에는 은박 판에 흰 알약들이 박혀 있다. 밖에서는 알약이 보이지 않는다
  const g = new THREE.Group();
  const W = 0.078; // 2026-11-12: 두께는 그대로, 가로·세로를 키움
  const Hh = 0.012;
  const D = 0.048;
  const card = M(0xe6dfcc, { roughness: 0.85 });
  const ink = M(0x1f1d1a, { roughness: 0.9 });
  // 겉 상자: 위·아래·앞·뒤 판 (양 옆은 뚫려 있다)
  g.add(mesh(new THREE.BoxGeometry(W, 0.0012, D), card, 0, Hh, 0));
  g.add(mesh(new THREE.BoxGeometry(W, 0.0012, D), card, 0, 0.0006, 0));
  for (const sz of [-1, 1]) g.add(mesh(new THREE.BoxGeometry(W, Hh, 0.0012), card, 0, Hh / 2, (sz * D) / 2));
  // (53차 사용자) 윗면 인쇄만 180도 돌림 (내가 들었을 때 바로 보이게)
  const top = new THREE.Group();
  top.rotation.y = Math.PI;
  g.add(top);
  // 윗면 인쇄 (글자 대신 줄 + 마름모 문양)
  for (let i = 0; i < 4; i++) top.add(mesh(new THREE.BoxGeometry(W * (i ? 0.55 : 0.8), 0.0003, 0.0018), ink, -0.004 + (i ? 0.008 : 0), Hh + 0.0008, -0.012 + i * 0.0045));
  const dia = mesh(new THREE.BoxGeometry(0.008, 0.0003, 0.008), ink, -0.018, Hh + 0.0008, 0.009);
  dia.rotation.y = Math.PI / 4;
  top.add(dia);
  top.add(mesh(new THREE.BoxGeometry(0.03, 0.0003, 0.0012), ink, 0.006, Hh + 0.0008, 0.012));
  // (42차 디테일) 윗면의 가는 인쇄 테두리, 귀퉁이의 붉은 세모 표시, 앞 옆면의 찍힌 번호(줄), 종이 접힌 이음매
  for (const [w, d, x, z] of [
    [W * 0.92, 0.0006, 0, -D * 0.44],
    [W * 0.92, 0.0006, 0, D * 0.44],
    [0.0006, D * 0.88, -W * 0.46, 0],
    [0.0006, D * 0.88, W * 0.46, 0],
  ]) top.add(mesh(new THREE.BoxGeometry(w, 0.0003, d), ink, x, Hh + 0.0008, z));
  const tri = mesh(new THREE.CylinderGeometry(0.0042, 0.0042, 0.0003, 3), M(0x8e1a14, { roughness: 0.8 }), W * 0.34, Hh + 0.0009, D * 0.26);
  top.add(tri);
  top.add(mesh(new THREE.BoxGeometry(0.0007, 0.0004, 0.003), card, W * 0.34, Hh + 0.0011, D * 0.262));
  for (let i = 0; i < 6; i++) g.add(mesh(new THREE.BoxGeometry(0.0022 + (i % 2) * 0.0016, 0.0032, 0.0003), ink, -W * 0.3 + i * 0.0052, Hh * 0.5, D / 2 + 0.0008));
  g.add(mesh(new THREE.BoxGeometry(W * 0.98, 0.0005, 0.0003), M(0xb9b09a, { roughness: 0.9 }), 0, Hh * 0.86, D / 2 + 0.0008));
  g.add(mesh(new THREE.BoxGeometry(W * 0.98, 0.0005, 0.0003), M(0xb9b09a, { roughness: 0.9 }), 0, Hh * 0.86, -D / 2 - 0.0008));
  // 속 서랍 (+x 로 밀면 나온다)
  const tray = new THREE.Group();
  const trayMat = new THREE.MeshStandardMaterial({ color: 0x6e6e6e, roughness: 0.9 }); // (38차 사용자) 서랍 속은 겉 종이 무늬 없이 그냥 회색
  tray.add(mesh(new THREE.BoxGeometry(W * 0.96, 0.001, D * 0.92), trayMat, 0, 0.0018, 0));
  for (const sx of [-1, 1]) tray.add(mesh(new THREE.BoxGeometry(0.001, Hh * 0.75, D * 0.92), trayMat, (sx * W * 0.96) / 2, Hh * 0.4, 0));
  for (const sz of [-1, 1]) tray.add(mesh(new THREE.BoxGeometry(W * 0.96, Hh * 0.75, 0.001), trayMat, 0, Hh * 0.4, (sz * D * 0.92) / 2));
  // 은박 판 + 흰 알약 4x3 = 12알 (30차 사용자: 알약을 작게, 서랍을 빼면 9알쯤 보이고 나머지 3알은 상자에 가려짐)
  tray.add(mesh(new THREE.BoxGeometry(W * 0.86, 0.0012, D * 0.8), new THREE.MeshStandardMaterial({ color: 0x7c7c7c, roughness: 0.85 }), 0, 0.003, 0));
  const pillMat = M(0xf1eee6, { roughness: 0.45 });
  let pill = null;
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 4; c++) {
      const p = mesh(new THREE.CapsuleGeometry(0.003, 0.0055, 6, 10), pillMat, 0.0264 - c * 0.0176, 0.0052, -0.0125 + r * 0.0125);
      p.rotation.set(0, 0.72, Math.PI / 2); // (37차 사용자) 알약은 가로가 아니라 대각선으로 누워 있다
      tray.add(p);
      if (r === 1 && c === 0) pill = p; // 꺼내 먹는 알약: 가장 먼저 드러나는 줄의 가운데
    }
  }
  g.add(tray);
  g.userData = { restRot: [0, 0.8, 0], restY: 0, tray, pill, trayOut: W * 0.74 };
  return g;
}

function makeConverter() {
  // 기억 지우개 펜: 은색 몸통, 아래는 검은 손잡이 + 누르는 버튼. 빛은 위쪽 뚜껑 끝(+y)의 발광부에서 나온다.
  // 물건에 위쪽 끝을 대고 버튼을 누르면 뚜껑 쪽이 번쩍
  const g = new THREE.Group();
  const silver = M(0xc8ccd2, { metalness: 0.95, roughness: 0.2 });
  g.add(mesh(new THREE.CylinderGeometry(0.0062, 0.0062, 0.07, 14), silver, 0, 0, 0));
  g.add(mesh(new THREE.CylinderGeometry(0.0066, 0.0066, 0.03, 14), M(0x111111, { roughness: 0.45 }), 0, -0.046, 0));
  const button = mesh(new THREE.BoxGeometry(0.003, 0.008, 0.004), M(0xb01818, { roughness: 0.4 }), 0.0072, -0.036, 0);
  g.add(button);
  // 위쪽 뚜껑: 검은 고리 + 유리 발광부
  g.add(mesh(new THREE.CylinderGeometry(0.0071, 0.0066, 0.012, 14), M(0x222226, { metalness: 0.6, roughness: 0.3 }), 0, 0.041, 0));
  const lensMat = glow(0xff3a3a, 1.2);
  const lens = mesh(new THREE.SphereGeometry(0.0062, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), lensMat, 0, 0.047, 0);
  g.add(lens);
  const ring = mesh(new THREE.TorusGeometry(0.0068, 0.0011, 6, 14), silver, 0, 0.047, 0);
  ring.rotation.x = Math.PI / 2;
  g.add(ring);
  // 클립
  g.add(mesh(new THREE.BoxGeometry(0.002, 0.03, 0.004), silver, -0.0075, 0.018, 0));
  // (40차 디테일) 손잡이의 미끄럼 방지 홈, 끝 마개, 몸통의 이음매 두 줄, 버튼 받침, 작은 초록 표시창, 클립 뿌리
  const cvDark = M(0x0a0a0b, { roughness: 0.6 });
  for (let i = 0; i < 6; i++) {
    const kn = mesh(new THREE.TorusGeometry(0.0067, 0.00055, 5, 14), M(0x2a2a2d, { metalness: 0.5, roughness: 0.4 }), 0, -0.04 - i * 0.0036, 0);
    kn.rotation.x = Math.PI / 2;
    g.add(kn);
  }
  g.add(mesh(new THREE.CylinderGeometry(0.0058, 0.005, 0.0035, 14), silver, 0, -0.0627, 0));
  for (const y of [0.027, 0.0235, -0.027]) g.add(mesh(new THREE.CylinderGeometry(0.00635, 0.00635, 0.0011, 14), cvDark, 0, y, 0));
  g.add(mesh(new THREE.BoxGeometry(0.0022, 0.012, 0.0062), cvDark, 0.0064, -0.036, 0));
  g.add(mesh(new THREE.BoxGeometry(0.0006, 0.007, 0.0026), glow(0x39d06a, 0.9), 0.0061, 0.006, 0.0006));
  g.add(mesh(new THREE.BoxGeometry(0.0034, 0.004, 0.0048), silver, -0.007, 0.0325, 0));
  g.add(mesh(new THREE.SphereGeometry(0.0016, 8, 6), silver, -0.0082, 0.0035, 0));
  g.userData = { restRot: [0, -0.3, Math.PI / 2], restY: 0.0065, lensMat, button, tipY: 0.053 };
  return g;
}

const BUILDERS = {
  magnifier: makeMagnifier,
  cuffs: makeCuffs,
  saw: makeSaw,
  cigarette: makeCigarette,
  beer: makeBeer,
  inverter: makeInverter,
  phone: makePhone,
  adrenaline: makeAdrenaline,
  pill: makePill,
  converter: makeConverter,
};

export function makeItem(id) {
  const g = BUILDERS[id]();
  // (39차 최적화) 아주 작은 부품(볼트·납땜 점·눈금·얇은 전선 등)은 그림자를 드리우지 않는다 — 그림자가 눈에 보이지 않는 크기
  g.traverse((o) => {
    if (!o.isMesh || !o.castShadow) return;
    o.geometry.boundingSphere ?? o.geometry.computeBoundingSphere();
    if (o.geometry.boundingSphere.radius * Math.max(o.scale.x, o.scale.y, o.scale.z) < 0.0034) o.castShadow = false;
  });
  g.userData.itemId = id;
  return g;
}

// ───────── 딜러: 커다란 얼굴 + 흰 천장갑 두 개 (몸은 어둠) ─────────
// 2026-11-13 사용자: 손가락·손바닥이 진짜로 접히는 손. 손 좌표: +Y = 손등, +Z = 손가락 방향, 손바닥은 -Y.
// 손가락은 마디 3개(관절마다 +X 축으로 돌면 손바닥 쪽으로 굽음), 엄지는 마디 2개.
// userData.setHand(이름 또는 {curl:[4], thumb, thumbIn, spread, ...}) / userData.hand = 지금 값
//   fy / fz = 손가락마다 뿌리 회전 [검지, 중지, 약지, 새끼] (라디안) — fy 옆으로 젖힘(+ 엄지 쪽), fz 손가락 비틀기
//   ty / tz = 엄지 뿌리 회전 (라디안) — ty 옆으로, tz 비틀기
// 더 자세히 (2026-11-14, 테스트 [🛠 조정]에서 바꿀 수 있음):
//   j = 손가락 마디별 굽는 비율 [뿌리, 가운데, 끝] (기본 [1.45, 1.7, 1.05] — curl 에 곱함)
//   fj = 손가락마다 마디 각도를 직접 [[뿌리, 가운데, 끝] x 4] (라디안, 검지부터. null 이면 curl 로)
//   thumb0 / thumb1 = 엄지 첫 마디(뿌리 쪽)·끝 마디 굽힘 (없으면 thumb 에서 계산)
/** 딜러 머리 늘리기 (2026-11-14 사용자 24차, [🛠 조정] ① 딜러 머리): w = 양옆, h = 위아래, d = 앞뒤 (1 = 그대로) */
export const HEAD_SHAPE = { w: 1, h: 1, d: 1 };
export const HAND_POSES = {
  // (2026-11-15 사용자가 [🛠 조정]으로 맞춤) 딜러가 다시 나타날 때 테이블 테두리를 잡는 손
  relax: { curl: [0.7, 0.78, 0.74, 0.72], thumb: 0.25, thumbIn: 0.2, spread: 0.04, ty: 0.419, thumb0: 0.18, thumb1: 1.68 },
  // (28차 사용자) 테이블 윗면을 잡는 손: 손바닥은 테두리 위, 손가락은 테두리 안쪽 끝을 넘어 펠트 쪽으로 살짝 굽어 내려앉음
  // (29차 사용자가 [🛠 조정]으로 맞춤) 테두리를 꽉 움켜쥔 손 — 복귀할 때만 쓴다 (주먹 fist 와는 별개)
  edge: { curl: [1, 1, 1, 1], thumb: 0.85, thumbIn: 0.9, spread: 0, fy: [0, 0, 0, 0], ty: 2.094, tz: -0.559, thumb0: 1.22, thumb1: 1.26, fz: [0, 0, 0, 0.035] },
  // (2026-11-15 사용자) 수갑에 묶인 두 손: 거의 주먹으로 접힘 (위에서 덮어 쥠·주먹 값을 바꿔도 이 손은 그대로)
  // (30차 사용자) 약 상자를 받친 손: 손바닥이 위, 네 손가락 위에 상자를 올리고 엄지로 위를 누름
  tray: { curl: [0.28, 0.26, 0.3, 0.34], j: [1.45, 2.95, 2.15], thumb: 0.15, thumb0: 0.8, thumb1: 1.14, thumbIn: 0.14, spread: 0.14, ty: 0.593, tz: -0.384, fy: [0, 0.07, 0, 0] }, // (31차 사용자 값)
  // (31차 사용자 [🛠 조정]) 톱 손잡이를 거꾸로 쥔 주먹
  sawFist: { curl: [0.88, 1.04, 0.96, 0.86], thumb: 0.85, thumbIn: 0.24, spread: 0, fy: [0, 0, 0, 0], ty: 1.466, tz: 0.733, thumb0: 1.18, thumb1: 1.7, fz: [0, 0, 0, 0], j: [1.2, 1.7, 1] },
  // (30차 사용자 [🛠 조정]) 인버터를 세워 쥔 왼손: 정면으로 쥔 주먹, 엄지가 위를 덮음
  // (33차 사용자 값) 인버터를 든 왼손 전용 / 대포폰을 귀에 댄 손 전용 — 다른 행동에는 쓰지 않는다
  invHold: { curl: [0.55, 0.6, 0.65, 0.74], j: [1, 1.5, 1.1], thumb: 0.35, thumbIn: -1.5, thumb0: 1.06, thumb1: 0.94, spread: 0.02, fy: [0.349, 0.279, 0.14, 0], ty: 0.838, tz: -0.593 },
  earGrip: { curl: [0.78, 0.8, 0.82, 0.68], thumb: 0.6, thumbIn: 1.14, spread: 0, ty: 0.14, thumb0: -0.5, tz: -1.99, thumb1: 1.32 },
  hold: { curl: [0.86, 0.88, 0.9, 0.92], thumb: 0.6, thumbIn: 0.8, spread: 0, ty: 1.431, thumb0: 0.88, thumb1: 1.56, tz: 0.105 },
  cuffed: { curl: [0.86, 0.88, 0.9, 0.92], thumb: 0.6, thumbIn: 0.8, spread: 0, ty: 0.6, thumb0: 0.45, thumb1: 1.2 },
  // (2026-11-14 GIF `딜러방에처음진입할때야`) 기다리는 손: 손바닥이 나를 보고 손가락마다 벌린 채, 아주 살짝 오므림
  // (2026-11-14 사용자 2차) 사람 손처럼: 뿌리 마디는 조금, 끝으로 갈수록 더 굽음. 엄지는 첫 마디를 펴고 끝 마디를 살짝 굽힘
  // (2026-11-14 사용자가 [🛠 조정]으로 맞춤)
  // (2026-11-14 사용자가 [🛠 조정]으로 다시 맞춤 — 24차)
  // (2026-11-15 사용자가 [🛠 조정]으로 다시 맞춤 — 25차)
  idle: {
    curl: [0.34, 0.34, 0.38, 0.44], j: [1, 1.35, 1.25], thumb: 0.3, thumb0: 0.32, thumb1: 1.12, thumbIn: -0.48, spread: 0.43,
    ty: 0.524, tz: -0.419, fz: [-0.419, 0.035, 0, 0.035], fy: [0.07, -0.105, -0.07, 0], fj: [[0.314, 0.435, 0.375], null, null, null],
  },
  flat: { curl: [0.05, 0.05, 0.05, 0.05], thumb: 0.05, thumbIn: 0, spread: 0.02 },
  open: { curl: [0.02, 0.02, 0.02, 0.02], thumb: 0, thumbIn: -0.25, spread: 0.16 },
  // (2026-11-14 사용자 24차) 세워진 텀블러를 잡으러 가는 손: 평소보다 적당히 더 펴고 엄지를 벌림
  // (2026-11-15 사용자가 [🛠 조정]으로 맞춤)
  reach: { curl: [0.16, 0.18, 0.2, 0.24], j: [0.8, 1.3, 1.1], thumb: 0.15, thumb0: 0.29, thumb1: 0.3, thumbIn: -0.35, spread: 0.14, ty: -0.175, tz: -0.524 },
  // (2026-11-14 사용자가 [🛠 조정]으로 맞춤 — 24차)
  fist: { curl: [1, 1, 1, 1], thumb: 0.85, thumbIn: 0.9, spread: 0, fy: [0, 0, 0, 0], ty: 1.292, tz: -0.105, thumb0: 0.66, thumb1: 1.59 },
  // 손잡이·펌프처럼 굵은 막대를 감싸 쥠 (주먹보다 덜 접힘)
  grip: { curl: [0.78, 0.8, 0.82, 0.84], thumb: 0.6, thumbIn: 0.75, spread: 0 },
  // 펌프를 위에서 덮어 손가락이 앞면을 타고 내려옴 (손가락 뿌리는 펴고 끝마디 위주로 굽힘)
  drape: { curl: [0.62, 0.64, 0.66, 0.7], thumb: 0.55, thumbIn: 0.85, spread: 0.01 },
  // 펌프를 아래에서 받쳐 감싸 쥠: 손가락은 앞면을 타고 위로, 엄지는 반대편으로 올라감
  cradle: { curl: [0.8, 0.82, 0.84, 0.87], thumb: 0.35, thumbIn: 0.15, spread: 0 },
  // (2026-11-14 사용자) 방아쇠를 잡는 손: 나머지 네 손가락은 손잡이를 감싸 쥐고, 검지는 뿌리 마디를 펴고 끝으로 갈수록 점점 접어 방아쇠에
  trigger: { curl: [0.5, 0.82, 0.84, 0.86], fj: [[0.15, 0.75, 0.7], null, null, null], thumb: 0.6, thumbIn: 0.75, spread: 0 },
  // (29차 사용자) 전화기 집듯이 판을 손바닥에 얹고 감싸 쥠 (손가락은 판 가장자리를 넘어 살짝 굽고, 엄지는 옆을 따라 누름)
  phone: { curl: [0.55, 0.6, 0.65, 0.7], j: [1.0, 1.5, 1.1], thumb: 0.35, thumbIn: 0.35, thumb0: 0.2, thumb1: 0.45, spread: 0.02 },
  // (29차 사용자) 엄지·검지로만 집고 나머지 세 손가락은 다 접음 (담배 한 개비·알약)
  // (29차 2 사용자) 손가락 사이가 담배 굵기 정도 — 엄지·검지 끝 사이(중심 간) 약 3cm = 손가락 굵기 빼면 약 1.3cm 틈 (손 모델에서 잰 값)
  // (30차 사용자) 담배가 손가락에서 떨어져 보임 → 더 오므려 두 손가락이 담배를 실제로 누르게 (끝 사이 중심 약 2cm)
  pick: { curl: [0.45, 1, 1, 1], fj: [[0.9, 0.95, 0.6], null, null, null], thumb: 0.5, thumbIn: 0.45, thumb0: 0.2, thumb1: 0.3, ty: -0.3, spread: 0 },
  // 작은 물건을 엄지·검지로 집음
  pinch: { curl: [0.45, 0.55, 0.65, 0.7], thumb: 0.5, thumbIn: 0.6, spread: 0.02 },
};
function makeGlove(thumbSide) {
  const g = new THREE.Group();
  const cloth = M(0xd8c39e, { roughness: 0.95 }, 'cloth');
  const seam = M(0x9a968e);
  // 손바닥: 모서리가 둥근 납작한 덩어리 (손등 쪽이 살짝 볼록)
  const shape = new THREE.Shape();
  const W = 0.036,
    L0 = -0.036,
    L1 = 0.034,
    r = 0.014;
  shape.moveTo(-W + r, L0);
  shape.lineTo(W - r, L0);
  shape.quadraticCurveTo(W, L0, W, L0 + r);
  shape.lineTo(W, L1 - r * 0.5);
  shape.quadraticCurveTo(W, L1, W - r * 0.5, L1);
  shape.lineTo(-W + r * 0.5, L1);
  shape.quadraticCurveTo(-W, L1, -W, L1 - r * 0.5);
  shape.lineTo(-W, L0 + r);
  shape.quadraticCurveTo(-W, L0, -W + r, L0);
  const palmGeo = new THREE.ExtrudeGeometry(shape, { depth: 0.012, bevelEnabled: true, bevelThickness: 0.007, bevelSize: 0.006, bevelSegments: 3, curveSegments: 6 });
  palmGeo.translate(0, 0, -0.006);
  palmGeo.rotateX(Math.PI / 2); // 모양의 y → 손가락 방향(+Z), 두께 → Y
  const palm = mesh(palmGeo, cloth, 0, 0, 0);
  g.add(palm);
  // (45차 디테일 — 신사의 장갑) 손목 끝의 말아 접은 단, 손등의 검은 단추 하나와 짧은 트임. (손목·소매는 여전히 없다 — 손만 떠 있다)
  {
    const hem = mesh(new THREE.CapsuleGeometry(0.0138, 0.046, 4, 12), M(0xc9b28c, { roughness: 0.95 }, 'cloth'), 0, 0.0005, L0 + 0.0015);
    hem.rotation.z = Math.PI / 2;
    hem.scale.set(1, 1, 0.5);
    g.add(hem);
    g.add(mesh(new THREE.CylinderGeometry(0.0034, 0.0034, 0.0016, 12), M(0x0d0c0e, { roughness: 0.35, metalness: 0.3 }), -thumbSide * 0.012, 0.0138, L0 + 0.013));
    g.add(mesh(new THREE.BoxGeometry(0.0011, 0.0008, 0.016), seam, -thumbSide * 0.021, 0.0131, L0 + 0.012));
  }
  // 손등 박음질 세 줄
  for (let i = 0; i < 3; i++) g.add(mesh(new THREE.BoxGeometry(0.0018, 0.001, 0.034), seam, -0.015 + i * 0.015, 0.0132, 0.0));

  // 손가락: 검지(엄지 쪽)부터 새끼
  const fingers = [];
  // 2026-11-13 사용자: 손가락이 생각보다 훨씬 길다 (예전보다 약 1.4배)
  // 2026-11-14 사용자: 손가락을 조금 더 길고 얇게
  const segLen = [
    [0.039, 0.027, 0.022],
    [0.044, 0.031, 0.024],
    [0.042, 0.029, 0.023],
    [0.033, 0.023, 0.02],
  ];
  for (let i = 0; i < 4; i++) {
    const fx = thumbSide * (0.026 - i * 0.0175);
    const base = new THREE.Group();
    base.position.set(fx, -0.001, L1 + 0.002 - Math.abs(i - 1.3) * 0.003);
    g.add(base);
    const joints = [];
    let parent = base;
    for (let s = 0; s < 3; s++) {
      const j = new THREE.Group();
      parent.add(j);
      const len = segLen[i][s];
      const rad = 0.0081 - (i === 3 ? 0.0007 : 0); // (2026-11-14 사용자) 마디가 나뉘어 보이지 않게 굵기를 같게, 겹치게. 2차: 조금 더 두껍게
      const seg = mesh(new THREE.CapsuleGeometry(rad, len, 4, 10), cloth, 0, 0, len / 2);
      seg.rotation.x = Math.PI / 2;
      j.add(seg);
      joints.push(j);
      const next = new THREE.Group();
      next.position.z = len;
      j.add(next);
      parent = next;
    }
    fingers.push({ base, joints, side: thumbSide * (1.5 - i) });
  }
  // 엄지: 손바닥 옆 아래쪽에서 비스듬히 앞으로
  const tBase = new THREE.Group();
  tBase.position.set(thumbSide * 0.034, -0.007, -0.006);
  g.add(tBase);
  const tJoints = [];
  {
    let parent = tBase;
    for (const [len, rad] of [
      [0.036, 0.0105],
      [0.027, 0.0095],
    ]) {
      const j = new THREE.Group();
      parent.add(j);
      const seg = mesh(new THREE.CapsuleGeometry(rad, len - rad * 0.6, 4, 10), cloth, 0, 0, len / 2);
      seg.rotation.x = Math.PI / 2;
      j.add(seg);
      tJoints.push(j);
      const next = new THREE.Group();
      next.position.z = len;
      j.add(next);
      parent = next;
    }
  }
  // 엄지 뿌리 두툼한 살
  const mound = mesh(new THREE.SphereGeometry(1, 12, 10), cloth, thumbSide * 0.024, -0.008, -0.012);
  mound.scale.set(0.016, 0.01, 0.024);
  g.add(mound);

  const hand = { curl: [0.3, 0.3, 0.3, 0.3], thumb: 0.2, thumbIn: 0.2, spread: 0.04 };
  const J0 = [1.45, 1.7, 1.05];
  const apply = () => {
    const J = hand.j ?? J0;
    fingers.forEach((f, i) => {
      const c = hand.curl[i];
      const fj = hand.fj?.[i];
      // 뿌리 마디는 덜, 가운데 마디가 가장 많이, 끝마디는 그 다음 (주먹이면 약 85·100·60도)
      for (let s = 0; s < 3; s++) f.joints[s].rotation.set(fj ? fj[s] : c * J[s], 0, 0);
      f.base.rotation.set(0, f.side * hand.spread * (1 - c) + thumbSide * (hand.fy?.[i] ?? 0), thumbSide * (hand.fz?.[i] ?? 0));
    });
    // 엄지: thumbIn 만큼 손바닥 쪽으로 넘어오고(안쪽으로 돎), thumb 만큼 마디가 굽음
    const ti = hand.thumbIn;
    const t0 = hand.thumb0 ?? hand.thumb * 0.5;
    const t1 = hand.thumb1 ?? hand.thumb * 0.9;
    tBase.rotation.set(0.35 + ti * 0.55, thumbSide * (0.75 - ti * 0.95 + (hand.ty ?? 0)), thumbSide * (-0.5 * ti + (hand.tz ?? 0)));
    tJoints[0].rotation.set(t0, -thumbSide * t0 * 0.7, 0);
    tJoints[1].rotation.set(t1, -thumbSide * t1 * 0.22, 0);
  };
  apply();
  g.userData.hand = hand;
  g.userData.setHand = (p) => {
    const src = typeof p === 'string' ? HAND_POSES[p] : p;
    if (!src) return;
    hand.curl = src.curl;
    hand.thumb = src.thumb;
    hand.thumbIn = src.thumbIn;
    hand.spread = src.spread ?? 0;
    hand.j = src.j;
    hand.fj = src.fj;
    hand.thumb0 = src.thumb0;
    hand.thumb1 = src.thumb1;
    hand.fy = src.fy;
    hand.fz = src.fz;
    hand.ty = src.ty;
    hand.tz = src.tz;
    apply();
  };
  g.userData.applyHand = apply;
  // (29차) 엄지 끝과 검지 끝 사이 가운데 (이 손 좌표) — 작은 물건을 집을 때 그 물건이 오는 곳
  g.userData.pinchLocal = () => {
    g.updateMatrixWorld(true);
    const inv = new THREE.Matrix4().copy(g.matrixWorld).invert();
    const iTip = fingers[0].joints[2].children.find((c) => c.isGroup && !c.isMesh) ?? fingers[0].joints[2];
    const a = iTip.getWorldPosition(new THREE.Vector3()).applyMatrix4(inv);
    const tTip = tJoints[1].children.find((c) => c.isGroup && !c.isMesh) ?? tJoints[1];
    const b = tTip.getWorldPosition(new THREE.Vector3()).applyMatrix4(inv);
    g.userData.pinchGap = a.distanceTo(b); // 두 손가락 끝 사이 거리 (이 손 좌표)
    return a.add(b).multiplyScalar(0.5);
  };
  g.userData.setHand('relax');
  return g;
}

/**
 * (82차 사용자) 캡슐 알약: 빨간 뚜껑 쪽(조금 굵고 짧다)이 파란 몸통(가늘고 길다) 위에 끼워진 실제 캡슐 모양. 가로(x축)로 눕힘, 가운데가 원점.
 *  detail: true 면 반들거리는 겉면·잠금 홈·작은 각인 글씨까지 (가까이 보이는 큰 캡슐), false 면 병 속 작은 캡슐용 가벼운 모양
 */
export function makeCapsule({ r = 0.0098, len = 0.06, detail = true } = {}) {
  const g = new THREE.Group();
  const seg = detail ? 26 : 10;
  const rc = r * 1.07; // 빨간 뚜껑이 미세하게 더 굵다
  const Lc = len * 0.47; // 빨간 쪽 길이
  const Lb = len * 0.62; // 파란 쪽 길이 (겹치는 만큼 안으로 들어간다)
  // 둥근 끝(반구) → 곧은 통 → 열린 끝. 점 간격을 고르게 해서 각인 글씨가 늘어나지 않게
  const profile = (rad, L, groove) => {
    const pts = [];
    const n = detail ? 10 : 4;
    for (let i = 0; i <= n; i++) {
      const a = (i / n) * (Math.PI / 2);
      pts.push(new THREE.Vector2(Math.sin(a) * rad, -Math.cos(a) * rad));
    }
    const straight = L - rad;
    const step = (Math.PI / 2) * rad / n;
    const m = Math.max(2, Math.round(straight / step));
    for (let i = 1; i <= m; i++) {
      const y = (i / m) * straight;
      let rr = rad;
      // 열린 끝 조금 안쪽의 잠금 홈 (뚜껑 쪽만)
      if (groove && detail) {
        const d = straight - y;
        if (d > 0.0022 && d < 0.0042) rr = rad - 0.00035 * Math.sin(((d - 0.0022) / 0.002) * Math.PI);
      }
      pts.push(new THREE.Vector2(rr, y));
    }
    pts.push(new THREE.Vector2(rad - 0.0007, straight)); // 열린 끝의 두께
    return pts;
  };
  const mat = (color, emis, map = null) =>
    detail
      ? new THREE.MeshPhysicalMaterial({ color, roughness: 0.18, metalness: 0.0, clearcoat: 1, clearcoatRoughness: 0.12, emissive: emis, emissiveIntensity: 0.55, map, side: THREE.DoubleSide })
      : new THREE.MeshStandardMaterial({ color, roughness: 0.3, emissive: emis, emissiveIntensity: 0.4 });
  // 파란 몸통의 작은 흰 각인 (가까이서만 보임)
  let imprint = null;
  if (detail && typeof document !== 'undefined') {
    const cv = document.createElement('canvas');
    cv.width = 256;
    cv.height = 256;
    const c = cv.getContext('2d');
    c.fillStyle = '#1d4fc4';
    c.fillRect(0, 0, 256, 256);
    c.save();
    c.translate(128, 150);
    c.rotate(Math.PI / 2);
    c.fillStyle = '#c9d4ee';
    c.font = 'bold 24px sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText('SG 4', 0, 0);
    c.restore();
    imprint = new THREE.CanvasTexture(cv);
    imprint.colorSpace = THREE.SRGBColorSpace;
  }
  const red = new THREE.Mesh(new THREE.LatheGeometry(profile(rc, Lc, true), seg), mat(0xb3141a, 0x3a0406));
  red.rotation.z = -Math.PI / 2; // 둥근 끝이 왼쪽, 열린 끝이 오른쪽
  red.position.x = -len / 2 + rc;
  red.name = 'capRed';
  const blue = new THREE.Mesh(new THREE.LatheGeometry(profile(r, Lb, false), seg, Math.PI), mat(imprint ? 0xffffff : 0x1d4fc4, 0x061a44, imprint));
  blue.rotation.z = Math.PI / 2; // 둥근 끝이 오른쪽, 열린 끝이 왼쪽
  blue.position.x = len / 2 - r;
  blue.name = 'capBlue';
  g.add(red, blue);
  return g;
}

/**
 * (82차 사용자) 약병: 어깨·목이 있는 호박색 병(속에 빨강·파랑 캡슐이 비침), 목의 나사산, 톱니 무늬의 어린이 보호 뚜껑(윗면에 누르고 돌리라는 표시),
 *  글씨·바코드가 있는 처방 종이. 크기·자리는 예전 병과 같다(높이 약 8.5cm, 반지름 2.8cm, 가운데가 원점). 뚜껑 묶음의 이름은 'cap'.
 */
export function makePillBottle() {
  const g = new THREE.Group();
  const amber = new THREE.MeshStandardMaterial({ color: 0x9a4410, roughness: 0.18, metalness: 0.05, transparent: true, opacity: 0.72, side: THREE.DoubleSide, depthWrite: false });
  // 병 몸통 (아래 둥근 모서리 → 곧은 벽 → 둥근 어깨 → 목)
  const R = 0.028, B = -0.0425;
  const prof = [
    [0, B], [R - 0.004, B], [R - 0.001, B + 0.001], [R, B + 0.004],
    [R, 0.031], [R - 0.0015, 0.0355], [R - 0.004, 0.0385], [0.0215, 0.0405], [0.0205, 0.042], [0.0205, 0.0545], [0.019, 0.0548],
  ].map(([x, y]) => new THREE.Vector2(x, y));
  const body = new THREE.Mesh(new THREE.LatheGeometry(prof, 28), amber);
  body.renderOrder = 2;
  g.add(body);
  // 바닥의 두꺼운 유리 테
  const base = new THREE.Mesh(new THREE.TorusGeometry(R - 0.003, 0.0022, 6, 28), new THREE.MeshStandardMaterial({ color: 0x5a2408, roughness: 0.3, transparent: true, opacity: 0.85 }));
  base.rotation.x = Math.PI / 2;
  base.position.y = B + 0.002;
  g.add(base);
  // 목의 나사산 (뚜껑이 열리면 보인다)
  {
    const pts = [];
    for (let i = 0; i <= 60; i++) {
      const a = (i / 60) * Math.PI * 2 * 2.2;
      pts.push(new THREE.Vector3(Math.cos(a) * 0.0209, 0.044 + (i / 60) * 0.008, Math.sin(a) * 0.0209));
    }
    g.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 90, 0.0011, 5, false), amber));
  }
  // 속의 캡슐들 (병 바닥에 아무렇게나 쌓여 비친다)
  {
    let s = 7;
    const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 11; i++) {
      const c = makeCapsule({ r: 0.0042, len: 0.02, detail: false });
      const lay = i < 7 ? 0 : 1;
      const a = rnd() * Math.PI * 2;
      const rr = lay ? rnd() * 0.012 : 0.006 + rnd() * 0.012;
      c.position.set(Math.cos(a) * rr, B + 0.006 + lay * 0.008 + rnd() * 0.003, Math.sin(a) * rr);
      c.rotation.set((rnd() - 0.5) * 0.6, rnd() * Math.PI * 2, (rnd() - 0.5) * 0.7);
      g.add(c);
    }
  }
  // 처방 종이 (글씨·빨간 경고 띠·바코드)
  {
    const cv = document.createElement('canvas');
    cv.width = 512;
    cv.height = 256;
    const c = cv.getContext('2d');
    c.fillStyle = '#e4dcc8';
    c.fillRect(0, 0, 512, 256);
    // 누렇게 바랜 얼룩
    for (let i = 0; i < 40; i++) {
      c.fillStyle = `rgba(120,90,40,${0.02 + Math.random() * 0.05})`;
      c.beginPath();
      c.arc(Math.random() * 512, Math.random() * 256, 6 + Math.random() * 30, 0, Math.PI * 2);
      c.fill();
    }
    c.fillStyle = '#8a1214';
    c.fillRect(0, 0, 512, 44);
    c.fillStyle = '#f2e9d6';
    c.font = 'bold 28px sans-serif';
    c.textBaseline = 'middle';
    c.fillText('경고 — 복용 후 되돌릴 수 없음', 18, 23);
    c.fillStyle = '#1d1712';
    c.font = 'bold 58px serif';
    c.fillText('℞', 18, 92);
    c.font = 'bold 30px sans-serif';
    c.fillText('No. 0413', 92, 84);
    c.font = '22px sans-serif';
    c.fillText('성명: ____________', 92, 120);
    c.fillText('1일 1캡슐 · 삼킬 것', 18, 158);
    c.fillText('조제: 지하 4층', 18, 190);
    // 바코드
    let x = 330;
    for (let i = 0; i < 46; i++) {
      const w = 1 + ((i * 7) % 4);
      if (i % 2 === 0) c.fillRect(x, 140, w, 70);
      x += w + 1;
    }
    c.font = '14px monospace';
    c.fillText('4 0413 81 0000', 336, 224);
    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    const lbl = new THREE.Mesh(new THREE.CylinderGeometry(R + 0.0006, R + 0.0006, 0.05, 32, 1, true, -1.6, 3.2), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.85 }));
    lbl.position.y = -0.006;
    lbl.renderOrder = 3;
    g.add(lbl);
  }
  // 어린이 보호 뚜껑: 톱니 테두리 + 아래 테 + 윗면의 화살표 표시
  {
    const cap = new THREE.Group();
    cap.name = 'cap';
    const capMat = new THREE.MeshStandardMaterial({ color: 0xdcd6c8, roughness: 0.55 });
    const shell = new THREE.Mesh(new THREE.CylinderGeometry(0.0298, 0.0302, 0.026, 32), capMat);
    cap.add(shell);
    const NR = 40;
    const ridgeGeo = new THREE.BoxGeometry(0.0022, 0.021, 0.0016);
    for (let i = 0; i < NR; i++) {
      const a = (i / NR) * Math.PI * 2;
      const rib = new THREE.Mesh(ridgeGeo, capMat);
      rib.position.set(Math.cos(a) * 0.0303, 0.001, Math.sin(a) * 0.0303);
      rib.rotation.y = -a;
      cap.add(rib);
    }
    const lip = new THREE.Mesh(new THREE.TorusGeometry(0.0302, 0.0016, 6, 36), capMat);
    lip.rotation.x = Math.PI / 2;
    lip.position.y = -0.0125;
    cap.add(lip);
    // 윗면: 살짝 들어간 원 + "누르고 돌리세요" 화살표
    const cv = document.createElement('canvas');
    cv.width = 256;
    cv.height = 256;
    const c = cv.getContext('2d');
    c.fillStyle = '#dcd6c8';
    c.fillRect(0, 0, 256, 256);
    c.strokeStyle = '#a49c8a';
    c.lineWidth = 6;
    c.beginPath();
    c.arc(128, 128, 104, 0, Math.PI * 2);
    c.stroke();
    c.fillStyle = '#6e6656';
    c.font = 'bold 26px sans-serif';
    c.textAlign = 'center';
    c.fillText('눌러서', 128, 108);
    c.fillText('돌리세요', 128, 142);
    c.lineWidth = 7;
    c.strokeStyle = '#6e6656';
    c.beginPath();
    c.arc(128, 128, 78, Math.PI * 0.15, Math.PI * 0.85);
    c.stroke();
    c.beginPath();
    c.moveTo(128 + Math.cos(Math.PI * 0.15) * 78 + 14, 128 + Math.sin(Math.PI * 0.15) * 78 - 4);
    c.lineTo(128 + Math.cos(Math.PI * 0.15) * 78 - 6, 128 + Math.sin(Math.PI * 0.15) * 78 - 16);
    c.lineTo(128 + Math.cos(Math.PI * 0.15) * 78 - 4, 128 + Math.sin(Math.PI * 0.15) * 78 + 12);
    c.closePath();
    c.fillStyle = '#6e6656';
    c.fill();
    const tt = new THREE.CanvasTexture(cv);
    tt.colorSpace = THREE.SRGBColorSpace;
    const top = new THREE.Mesh(new THREE.CircleGeometry(0.0297, 32), new THREE.MeshStandardMaterial({ map: tt, roughness: 0.6 }));
    top.rotation.x = -Math.PI / 2;
    top.position.y = 0.0131;
    cap.add(top);
    cap.position.y = 0.055;
    g.add(cap);
  }
  return g;
}

export function makeDealer() {
  const root = new THREE.Group();
  const head = new THREE.Group();
  // (2026-11-14 사용자) 얼굴의 점(때 무늬)은 감자 같아서 없앤다 — 매끈한 얼굴
  const faceMat = new THREE.MeshStandardMaterial({ color: 0xd6bc98, roughness: 0.62, metalness: 0.03, emissive: 0x1c130a, emissiveIntensity: 1 });
  const black = new THREE.MeshBasicMaterial({ color: 0x000000 });
  const ink = M(0x1a1010, { roughness: 1 });

  // 2026-11-13 사용자: 얼굴형은 참고 GIF(정수리는 둥글고 아래턱이 넓은 큰 얼굴), 생김새는 우리 디자인으로 덜 조잡하게.
  // 매끈한 도자기 가면 같은 얼굴: 구를 직접 깎아 이마 둔덕·눈두덩·광대·콧대·넓은 턱을 만든다 (나중에 다른 디자인으로 교체 예정)
  const S = { x: 0.222, y: 0.232, z: 0.17 };
  const faceGeo = new THREE.SphereGeometry(1, 72, 54);
  {
    const p = faceGeo.attributes.position;
    const g = (x, y, cx, cy, sx, sy) => Math.exp(-(((x - cx) / sx) ** 2) - ((y - cy) / sy) ** 2);
    for (let i = 0; i < p.count; i++) {
      let x = p.getX(i),
        y = p.getY(i),
        z = p.getZ(i);
      const front = Math.max(0, z); // 앞면에만 이목구비
      // 아래턱이 넓고 묵직하게, 정수리는 살짝 좁게
      const w = y < 0 ? 1 + 0.07 * Math.min(1, -y * 2) * (1 - Math.max(0, -y - 0.75) * 2.5) : 1;
      x *= w;
      if (y < -0.6) y = -0.6 + (y + 0.6) * 0.75; // 턱 끝은 둥글게 납작
      let dz = 0;
      dz += 0.1 * g(x, y, 0, 0.4, 0.7, 0.09); // 이마 아래 눈썹 둔덕
      dz -= 0.26 * (g(x, y, -0.36, 0.18, 0.25, 0.18) + g(x, y, 0.36, 0.18, 0.25, 0.18)); // 깊은 눈두덩 (큰 눈)
      dz += 0.08 * (g(x, y, -0.52, -0.08, 0.16, 0.13) + g(x, y, 0.52, -0.08, 0.16, 0.13)); // 광대
      dz -= 0.05 * (g(x, y, -0.45, -0.3, 0.14, 0.16) + g(x, y, 0.45, -0.3, 0.14, 0.16)); // 광대 밑 볼 꺼짐
      dz += 0.16 * g(x, y, 0, 0.02, 0.07, 0.28) + 0.1 * g(x, y, 0, -0.13, 0.12, 0.08); // 콧대 + 코끝
      dz -= 0.05 * g(x, y, 0, -0.27, 0.1, 0.04); // 코 밑 인중 홈
      dz += 0.05 * g(x, y, 0, -0.38, 0.3, 0.05); // 입술 둔덕
      dz += 0.06 * g(x, y, 0, -0.66, 0.22, 0.09); // 턱끝
      z += dz * front;
      p.setXYZ(i, x, y, z);
    }
    faceGeo.computeVertexNormals();
  }
  const face = mesh(faceGeo, faceMat);
  face.scale.set(S.x, S.y, S.z);
  head.add(face);
  // 얼굴 표면 위의 z 좌표 (깎은 모양 그대로 앞에서 광선을 쏴서 잰다)
  face.updateMatrixWorld(true);
  const ray = new THREE.Raycaster();
  const surf = (x, y) => {
    ray.set(new THREE.Vector3(x, y, 1), new THREE.Vector3(0, 0, -1));
    const hit = ray.intersectObject(face, false)[0];
    return hit ? hit.point.z : 0;
  };

  // 얼굴 표면에 딱 붙는 평평한 모양 (2D 윤곽 → 표면 높이로 휘어 붙임)
  const decal = (outline, mat, lift = 0.0012) => {
    const geo = new THREE.ShapeGeometry(new THREE.Shape(outline.map(([x, y]) => new THREE.Vector2(x, y))), 1);
    const p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) p.setZ(i, surf(p.getX(i), p.getY(i)) + lift);
    geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, mat);
    head.add(m);
    return m;
  };
  // 매번 같은 얼굴이 나오도록 고정된 잔떨림
  const jit = (i, a) => Math.sin(i * 12.9898 + a * 78.233) * 0.5;

  // 2026-11-13(2) 사용자: 눈을 크게. 깊게 꺼진 큰 눈구멍 + 그 안의 작은 빛나는 눈동자. 양쪽이 아주 조금 다르다(섬뜩하게)
  const eyes = [];
  [-1, 1].forEach((sx) => {
    const x = sx * 0.078,
      y = 0.042 + (sx > 0 ? -0.003 : 0);
    const rw = sx > 0 ? 0.04 : 0.038,
      rh = sx > 0 ? 0.031 : 0.033;
    const pts = [];
    for (let i = 0; i < 28; i++) {
      const a = (i / 28) * Math.PI * 2;
      // 위는 둥글고 아래는 살짝 처진 눈구멍, 가장자리는 손으로 판 듯 고르지 않게
      const r = 1 + 0.06 * jit(i, sx) + (Math.sin(a) < 0 ? 0.12 * -Math.sin(a) : 0);
      pts.push([x + Math.cos(a) * rw * r, y + Math.sin(a) * rh * r * (Math.sin(a) < 0 ? 1.08 : 1)]);
    }
    // 움푹 꺼진 자리라 가장자리를 이은 평면이 구멍을 덮는다 → 눈동자는 그 평면보다 앞에
    decal(pts, black, 0.0008);
    // (42차 딜러 2안) 눈구멍 둘레에 번진 어두운 그늘 (잠 못 잔 듯 퀭하게)
    decal(pts.map(([px, py]) => [x + (px - x) * 1.34, y - 0.003 + (py - y) * 1.42]), new THREE.MeshBasicMaterial({ color: 0x1a0f10, transparent: true, opacity: 0.26, depthWrite: false }), 0.0004);
    let rimZ = -1;
    for (const [px, py] of pts) rimZ = Math.max(rimZ, surf(px, py));
    const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.0062, 12, 10), glow(0xfff4d8, 3));
    pupil.scale.z = 0.4;
    pupil.position.set(x - sx * 0.006, y - 0.004, rimZ + 0.0025);
    head.add(pupil);
    eyes.push(pupil);
  });

  // 입: 얼굴을 가로지르는 비뚤어진 검은 틈. 입술 가장자리는 고르지 않게 갈라져 있다
  //  'smile' = 넓게 찢어진 듯 한쪽이 더 올라간 비웃음, 'threat' = 좁고 입꼬리가 처지며 더 벌어짐
  const mouthShape = (w, y0, curve, open, crook, seed, sf = surf, parent = head, lift = 0.0012, mouthMat = null) => {
    const N = 26;
    const top = [],
      bot = [];
    for (let i = 0; i <= N; i++) {
      const t = (i / N) * 2 - 1;
      const cx = t * w;
      const cy = y0 + curve * t * t + crook * t + 0.02 * curve * t * t * t;
      const h = open * Math.pow(Math.max(0, 1 - t * t), 0.7);
      top.push([cx, cy + h * 0.45 + 0.0015 * jit(i, seed)]);
      bot.push([cx, cy - h * 0.55 - 0.0025 * Math.abs(jit(i + 50, seed))]);
    }
    // 볼록한 얼굴을 따라 휘도록 위·아래 선 사이를 띠로 촘촘히 채운다 (평면 하나면 가운데가 얼굴 속에 묻힌다)
    const R = 4;
    const pos = [],
      idx = [];
    for (let i = 0; i <= N; i++)
      for (let j = 0; j <= R; j++) {
        const x = top[i][0] + (bot[i][0] - top[i][0]) * (j / R);
        const y = top[i][1] + (bot[i][1] - top[i][1]) * (j / R);
        pos.push(x, y, sf(x, y) + lift);
      }
    for (let i = 0; i < N; i++)
      for (let j = 0; j < R; j++) {
        const a = i * (R + 1) + j,
          b = a + R + 1;
        idx.push(a, a + 1, b, b, a + 1, b + 1);
      }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setIndex(idx);
    const m = new THREE.Mesh(geo, mouthMat ?? new THREE.MeshBasicMaterial({ color: 0x000000, side: THREE.DoubleSide }));
    parent.add(m);
    return m;
  };
  const grin = mouthShape(0.098, -0.092, 0.032, 0.014, 0.004, 1);
  const frown = mouthShape(0.075, -0.088, -0.016, 0.02, -0.003, 2);
  frown.visible = false;
  // (42차 딜러 2안) 웃는 틈 사이로 가지런하지만 너무 많은 이가 보인다 (웃을 때만 — grin 에 붙어 같이 숨는다)
  {
    const toothMat = new THREE.MeshStandardMaterial({ color: 0xb7aa88, roughness: 0.5, emissive: 0x241f16, emissiveIntensity: 1 });
    const w = 0.098, y0 = -0.092, curve = 0.032, open = 0.014, crook = 0.004;
    const NT = 19;
    for (let i = 0; i < NT; i++) {
      const t = ((i + 0.5) / NT) * 1.7 - 0.85;
      const cx = t * w;
      const cy = y0 + curve * t * t + crook * t + 0.02 * curve * t * t * t;
      const h = open * Math.pow(Math.max(0, 1 - t * t), 0.7);
      const th = h * 0.5;
      const tooth = new THREE.Mesh(new THREE.PlaneGeometry((w * 1.7) / NT - 0.0011, th), toothMat);
      tooth.position.set(cx, cy + h * 0.45 - th / 2 - 0.0006, surf(cx, cy) + 0.0019);
      tooth.rotation.z = (2 * curve * t + crook) * 0.9;
      tooth.rotation.y = Math.atan2(surf(cx + 0.004, cy) - surf(cx - 0.004, cy), 0.008) * -1;
      grin.add(tooth);
    }
  }
  // 입꼬리 끝에서 볼 쪽으로 이어지는 가는 주름 (웃을 때)
  const lineMat = ink;
  const crease = (pts) => {
    const curve = new THREE.CatmullRomCurve3(pts.map(([x, y]) => new THREE.Vector3(x, y, surf(x, y) + 0.0015)));
    const m = new THREE.Mesh(new THREE.TubeGeometry(curve, 16, 0.0016, 5, false), lineMat);
    head.add(m);
    return m;
  };
  const smileCreases = [-1, 1].map((sx) => crease([[sx * 0.1, -0.056], [sx * 0.112, -0.048], [sx * 0.118, -0.034]]));
  // 위협적인 얼굴용: 눈구멍 위에 안쪽이 내려간 짙은 주름 (처음엔 숨겨 둔다)
  const brows = [-1, 1].map((sx) => {
    const br = crease([[sx * 0.03, 0.074], [sx * 0.07, 0.088], [sx * 0.112, 0.094]]);
    br.visible = false;
    return br;
  });
  /** 'smile' = 비웃는 얼굴, 'threat' = 입꼬리가 내려가고 눈썹이 찡그린 위협적인 얼굴 */
  let hard = false; // (81차 하드모드) 하회탈 가면
  let lockSmile = false; // 4라운드: 맞아도 항상 웃는 얼굴
  let reqMood = 'smile';
  const maskParts = { group: null, happy: null, sad: null };
  const applyMood = () => {
    const t = reqMood === 'threat' && !(hard && lockSmile);
    if (hard) {
      if (maskParts.happy) maskParts.happy.visible = !t;
      if (maskParts.sad) maskParts.sad.visible = t;
      return;
    }
    grin.visible = !t;
    for (const c of smileCreases) c.visible = !t;
    frown.visible = t;
    for (const b of brows) b.visible = t;
  };
  const setMood = (mood) => {
    reqMood = mood;
    applyMood();
  };
  // (41차 딜러 디자인 1안) 오래된 도자기 가면처럼 가는 금: 이마에서 내 기준 왼쪽 눈으로 내려오는 금 + 갈라진 가지, 턱 옆의 짧은 금
  {
    const crackMat = M(0x2a211c, { roughness: 1 });
    const crack = (pts, r = 0.0009) => {
      const curve = new THREE.CatmullRomCurve3(pts.map(([x, y]) => new THREE.Vector3(x, y, surf(x, y) + 0.0009)));
      head.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 24, r, 4, false), crackMat));
    };
    crack([[-0.03, 0.2], [-0.041, 0.168], [-0.036, 0.142], [-0.052, 0.118], [-0.058, 0.094], [-0.07, 0.08]]);
    crack([[-0.036, 0.142], [-0.02, 0.13], [-0.014, 0.112]], 0.0007);
    crack([[-0.052, 0.118], [-0.072, 0.122], [-0.086, 0.112]], 0.0006);
    crack([[0.118, -0.118], [0.104, -0.134], [0.108, -0.152], [0.092, -0.166]], 0.0008);
    crack([[0.104, -0.134], [0.088, -0.13]], 0.0006);
  }
  // (41차 딜러 디자인 1안) 턱 아래 어둠 속에 보이는 건 흰 깃 두 장과 검은 나비넥타이뿐 (몸은 여전히 어둠)
  {
    const collarMat = new THREE.MeshStandardMaterial({ color: 0xcfc8ba, roughness: 0.8, side: THREE.DoubleSide });
    const tieMat = new THREE.MeshStandardMaterial({ color: 0x0e0d0f, roughness: 0.55, side: THREE.DoubleSide });
    const neck = new THREE.Group();
    for (const sx of [-1, 1]) {
      const sh = new THREE.Shape();
      sh.moveTo(0, 0);
      sh.lineTo(sx * 0.062, 0.012);
      sh.lineTo(sx * 0.07, -0.03);
      sh.lineTo(sx * 0.02, -0.052);
      sh.closePath();
      const wing = new THREE.Mesh(new THREE.ShapeGeometry(sh), collarMat);
      wing.rotation.set(-0.35, sx * 0.5, 0);
      wing.position.set(sx * 0.006, 0, 0);
      neck.add(wing);
      // 나비넥타이 날개 (가운데가 잘록)
      const bw = new THREE.Shape();
      bw.moveTo(sx * 0.006, 0.006);
      bw.lineTo(sx * 0.044, 0.02);
      bw.quadraticCurveTo(sx * 0.05, 0, sx * 0.044, -0.02);
      bw.lineTo(sx * 0.006, -0.006);
      bw.closePath();
      const bow = new THREE.Mesh(new THREE.ExtrudeGeometry(bw, { depth: 0.006, bevelEnabled: false }), tieMat);
      bow.position.set(0, -0.03, 0.022);
      bow.rotation.y = sx * 0.22;
      neck.add(bow);
    }
    const knot = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.016, 0.012), tieMat);
    knot.position.set(0, -0.03, 0.028);
    neck.add(knot);
    neck.position.set(0, -0.2, 0.075);
    // (45차) 고개를 젖히거나 돌려도 깃과 나비넥타이는 턱에 붙어 딸려 가지 않고 제자리에 똑바로 서 있다 (머리의 회전만 되돌린다)
    const neckPivot = new THREE.Group();
    neckPivot.add(neck);
    head.add(neckPivot);
    knot.onBeforeRender = () => neckPivot.quaternion.copy(head.quaternion).invert();
  }
  // (42차 딜러 2안 — 더 섬뜩하고 신사답게) 도자기 위에 칠한 듯 반들거리는 검은 머리(가르마를 타 뒤로 넘김), 가는 콧수염, 외알 안경과 늘어진 줄
  {
    const hairMat = new THREE.MeshStandardMaterial({ color: 0x17151b, roughness: 0.2, metalness: 0.35 });
    const strand = (pts, r, mat) => head.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p))), 20, r, 4), mat));
    // (44차 딜러 3안) 칠한 머리는 어둠 속에서 머리가 잘린 것처럼 보였다 → 머리카락 대신 살짝 비뚤게 눌러쓴 실크해트.
    // 어둠에 묻히지 않게 검정이 아닌 짙은 잿빛 + 검붉은 띠 + 챙 가장자리의 밝은 테
    {
      const felt = new THREE.MeshStandardMaterial({ color: 0x2b2930, roughness: 0.62, metalness: 0.05 });
      const feltTop = new THREE.MeshStandardMaterial({ color: 0x34323a, roughness: 0.5, metalness: 0.1 });
      const band = new THREE.MeshStandardMaterial({ color: 0x5e1218, roughness: 0.45, metalness: 0.1 });
      const edge = new THREE.MeshStandardMaterial({ color: 0x55525c, roughness: 0.4, metalness: 0.2 });
      const hat = new THREE.Group();
      // 챙: 납작한 원반, 양옆이 살짝 말려 올라간다
      const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.205, 0.2, 0.009, 40), felt);
      hat.add(brim);
      const rim = new THREE.Mesh(new THREE.TorusGeometry(0.2035, 0.0045, 6, 44), edge);
      rim.rotation.x = Math.PI / 2;
      rim.position.y = 0.004;
      hat.add(rim);
      // 통: 위로 갈수록 살짝 벌어지고 윗판은 조금 밝다
      const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.142, 0.13, 0.17, 36), felt);
      crown.position.y = 0.089;
      hat.add(crown);
      const lid = new THREE.Mesh(new THREE.CylinderGeometry(0.1425, 0.1425, 0.004, 36), feltTop);
      lid.position.y = 0.175;
      hat.add(lid);
      const ribbon = new THREE.Mesh(new THREE.CylinderGeometry(0.1335, 0.1318, 0.034, 36), band);
      ribbon.position.y = 0.022;
      hat.add(ribbon);
      // 띠 옆의 작은 매듭과, 띠에 꽂힌 낡은 카드 한 장 (딜러)
      const knotH = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.04, 0.03), band);
      knotH.position.set(-0.132, 0.022, 0.02);
      hat.add(knotH);
      const card = new THREE.Mesh(new THREE.BoxGeometry(0.001, 0.07, 0.048), new THREE.MeshStandardMaterial({ color: 0xcfc6ae, roughness: 0.8 }));
      card.position.set(0.118, 0.06, 0.066);
      card.rotation.set(0.1, -0.52, -0.16);
      hat.add(card);
      const pip = new THREE.Mesh(new THREE.BoxGeometry(0.0012, 0.014, 0.014), new THREE.MeshStandardMaterial({ color: 0x6a1016, roughness: 0.7 }));
      pip.position.set(0.1188, 0.066, 0.0665);
      pip.rotation.set(0.1 + Math.PI / 4, -0.52, -0.16);
      hat.add(pip);
      hat.position.set(0.012, 0.192, -0.012);
      hat.rotation.set(-0.1, 0, -0.13); // 살짝 뒤로, 한쪽으로 비뚤게
      hat.traverse((o) => o.isMesh && (o.castShadow = true));
      head.add(hat);
    }
    // 가는 콧수염: 인중에서 양쪽으로 가늘게 뻗어 끝이 살짝 말려 올라간다
    // (51차 사용자) 콧수염 삭제
    void hairMat;
    // 외알 안경 (내 기준 오른쪽 눈): 가는 금테(유리는 그리지 않는다 — 어둠 위에서는 희미한 유리도 눈을 가렸다), 줄은 볼 옆으로 늘어져 깃 쪽으로
    const gold = new THREE.MeshStandardMaterial({ color: 0xb6924a, roughness: 0.3, metalness: 0.9 });
    const ex = 0.078, ey = 0.039;
    let ez = 0;
    for (let i = 0; i < 12; i++) ez = Math.max(ez, surf(ex + Math.cos((i / 12) * 6.283) * 0.046, ey + Math.sin((i / 12) * 6.283) * 0.04));
    const mono = new THREE.Group();
    mono.name = 'mono';
    mono.add(new THREE.Mesh(new THREE.TorusGeometry(0.047, 0.0021, 8, 40), gold));
    mono.position.set(ex, ey, ez + 0.006);
    mono.rotation.y = 0.16;
    head.add(mono);
    strand([[ex + 0.045, ey - 0.012, ez - 0.002], [ex + 0.058, -0.04, ez - 0.02], [ex + 0.05, -0.12, 0.09], [0.06, -0.19, 0.085], [0.03, -0.215, 0.09]], 0.0007, gold);
  }
  // 콧방울 그림자 두 점
  [-0.012, 0.012].forEach((x) => {
    const n = new THREE.Mesh(new THREE.SphereGeometry(1, 8, 6), ink);
    n.scale.set(0.004, 0.0028, 0.003);
    n.position.set(x, -0.033, surf(x, -0.033) - 0.001);
    head.add(n);
  });

  // (82차 사용자) 하드모드 가면: 원래 얼굴(얼굴형·눈코입·외알 안경·금)은 지우지 않고 그대로 두고,
  //  그보다 작은 흰 가면 한 장을 얼굴 위에 "얹는다"(얼굴 표면을 따라 살짝 떠 있는 판 — 광대가 뚫고 나오지 않게 늘 얼굴보다 앞).
  //  웃는 눈(가는 초승달)·큰 초승달 입 ↔ 한 번 맞으면 위아래로 뒤집은 슬픈 눈·입. 눈과 입은 뚫려 있는 느낌의 새까만 면.
  const mono = head.getObjectByName('mono');
  const monoZ0 = mono ? mono.position.z : 0;
  let monoMaskZ = monoZ0;
  {
    const maskGroup = new THREE.Group();
    maskGroup.visible = false;
    // 가면 윤곽: 둥근 이마 → 광대에서 가장 넓고 → 아래로 좁아지는 둥근 턱 (얼굴보다 한 둘레 작다)
    const MH = 0.142; // 가면 맨 위 y (이마가 조금 보이게 모자 챙보다 아래)
    const MB = -0.178; // 턱 끝 y (원래 턱보다 위)
    const tOf = (y) => Math.min(1, Math.max(0, (MH - y) / (MH - MB)));
    const hwAt = (t) => {
      let w = 0.166 * (1 - 0.72 * Math.pow(t, 2.3));
      if (t < 0.24) w *= Math.sqrt(Math.max(0, 1 - Math.pow(1 - t / 0.24, 2))); // 둥근 이마
      if (t > 0.86) w *= Math.sqrt(Math.max(0, 1 - Math.pow((t - 0.86) / 0.14, 2))); // 둥근 턱
      return w;
    };
    // 얼굴 높이 지도(광선을 몇백 번만 쏴서 격자로 재고, 사이는 이어 계산) — 눈두덩처럼 꺼진 곳은 메워 가면이 평평하게 덮는다
    const GX0 = -0.2, GY0 = -0.2, GS = 0.02, GN = 21, GM = 19;
    const raw = new Float32Array(GN * GM);
    for (let j = 0; j < GM; j++)
      for (let i = 0; i < GN; i++) {
        const x = GX0 + i * GS, y = GY0 + j * GS;
        const z = surf(x, y);
        raw[j * GN + i] = z || 0.17 * Math.sqrt(Math.max(0, 1 - (x / 0.222) ** 2 - (y / 0.232) ** 2));
      }
    let blur = raw.slice();
    const K = [1, 4, 6, 4, 1];
    for (let pass = 0; pass < 3; pass++) {
      for (const dir of [0, 1]) {
        const out = new Float32Array(GN * GM);
        for (let j = 0; j < GM; j++)
          for (let i = 0; i < GN; i++) {
            let s = 0, w = 0;
            for (let k = -2; k <= 2; k++) {
              const ii = dir ? i : Math.min(GN - 1, Math.max(0, i + k));
              const jj = dir ? Math.min(GM - 1, Math.max(0, j + k)) : j;
              s += blur[jj * GN + ii] * K[k + 2];
              w += K[k + 2];
            }
            out[j * GN + i] = s / w;
          }
        blur = out;
      }
    }
    const samp = (arr, x, y) => {
      const fx = Math.min(GN - 1.001, Math.max(0, (x - GX0) / GS));
      const fy = Math.min(GM - 1.001, Math.max(0, (y - GY0) / GS));
      const i = Math.floor(fx), j = Math.floor(fy), u = fx - i, v = fy - j;
      const a = arr[j * GN + i], b = arr[j * GN + i + 1], c = arr[(j + 1) * GN + i], d = arr[(j + 1) * GN + i + 1];
      return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v;
    };
    // 가면 표면 z: (메운 얼굴 ⊔ 진짜 얼굴)을 부드럽게 합친 것 + 떠 있는 틈(가운데는 조금 더, 가장자리는 얼굴에 거의 붙음)
    const zAt = (x, y) => {
      const t = tOf(y);
      const hw = Math.max(0.01, hwAt(t));
      const e = Math.max(Math.min(1, Math.abs(x) / hw), t < 0.12 ? (0.12 - t) / 0.12 : 0, t > 0.85 ? (t - 0.85) / 0.15 : 0);
      const a = samp(blur, x, y), b = samp(raw, x, y);
      const sm = (a + b + Math.sqrt((a - b) * (a - b) + 0.006 * 0.006)) / 2;
      return sm + 0.005 + 0.007 * (1 - e * e);
    };
    const NS = 28;
    const NT = 40;
    const pos = [];
    const idx = [];
    for (let j = 0; j <= NT; j++) {
      const t = j / NT;
      const y = MH + (MB - MH) * t;
      const hw = hwAt(t);
      for (let i = 0; i <= NS; i++) {
        const x = (i / NS * 2 - 1) * hw;
        pos.push(x, y, zAt(x, y));
      }
    }
    for (let j = 0; j < NT; j++)
      for (let i = 0; i < NS; i++) {
        const a0 = j * (NS + 1) + i;
        const b0 = a0 + NS + 1;
        idx.push(a0, a0 + 1, b0, b0, a0 + 1, b0 + 1);
      }
    const mg = new THREE.BufferGeometry();
    mg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    mg.setIndex(idx);
    mg.computeVertexNormals();
    const maskMat = new THREE.MeshStandardMaterial({ color: 0xf7f5ef, roughness: 0.38, metalness: 0.0, emissive: 0x4a473f, emissiveIntensity: 1, side: THREE.DoubleSide });
    const shell = mesh(mg, maskMat);
    maskGroup.add(shell);
    // 가면 가장자리의 두께(둥근 테) — 옆에서 봐도 종이처럼 얇지 않게
    {
      const loop = [];
      const NE = 40;
      for (let j = 0; j <= NE; j++) {
        const t = j / NE;
        const y = MH + (MB - MH) * t;
        const x = hwAt(t);
        loop.push(new THREE.Vector3(x, y, zAt(x, y) - 0.0015));
      }
      for (let j = NE - 1; j >= 1; j--) {
        const t = j / NE;
        const y = MH + (MB - MH) * t;
        const x = -hwAt(t);
        loop.push(new THREE.Vector3(x, y, zAt(x, y) - 0.0015));
      }
      maskGroup.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(loop, true), 160, 0.0024, 6, true), maskMat));
    }
    const hole = new THREE.MeshBasicMaterial({ color: 0x000000, side: THREE.DoubleSide }); // 뚫려 있는 듯한 새까만 면
    const LIFT = 0.0012;
    // 위·아래 선 사이를 띠로 촘촘히 채워 가면 표면에 붙인다 (flipAbout: 그 y 를 기준으로 위아래를 뒤집음 = 슬픈 얼굴)
    const strip = (parent, top, bot, flipAbout = null) => {
      const N = top.length - 1;
      const R = 5;
      const pp = [];
      const ii = [];
      for (let i = 0; i <= N; i++)
        for (let j = 0; j <= R; j++) {
          const x = top[i][0] + (bot[i][0] - top[i][0]) * (j / R);
          let y = top[i][1] + (bot[i][1] - top[i][1]) * (j / R);
          if (flipAbout !== null) y = 2 * flipAbout - y;
          pp.push(x, y, zAt(x, y) + LIFT);
        }
      for (let i = 0; i < N; i++)
        for (let j = 0; j < R; j++) {
          const a0 = i * (R + 1) + j;
          const b0 = a0 + R + 1;
          ii.push(a0, a0 + 1, b0, b0, a0 + 1, b0 + 1);
        }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pp, 3));
      geo.setIndex(ii);
      const m = new THREE.Mesh(geo, hole);
      parent.add(m);
      return m;
    };
    // 눈: 가는 초승달(위 선과 아래 선이 둘 다 위로 휘고, 가운데만 조금 두껍고 양 끝은 뾰족) — 바깥 끝이 살짝 높다
    const EYE = { x: 0.079, y: 0.046, hw: 0.047, top: 0.03, bot: 0.018 };
    const crescentEye = (parent, sx, flip) => {
      const N = 24;
      const cx = sx * EYE.x;
      const ox = cx + sx * EYE.hw, oy = EYE.y + 0.006;
      const ix = cx - sx * EYE.hw, iy = EYE.y - 0.006;
      const top = [];
      const bot = [];
      for (let i = 0; i <= N; i++) {
        const t = i / N;
        const bx = ox + (ix - ox) * t;
        const by = oy + (iy - oy) * t;
        const sn = Math.sin(Math.PI * t);
        top.push([bx, by + EYE.top * Math.pow(sn, 0.9)]);
        bot.push([bx, by + EYE.bot * Math.pow(sn, 1.35)]);
      }
      return strip(parent, top, bot, flip ? EYE.y + 0.012 : null);
    };
    // 입: 얼굴 폭 대부분을 가로지르는 가늘고 긴 초승달 — 위 선은 얕게, 아래 선은 깊게 휘고 양 끝은 뾰족
    const MOUTH = { hw: 0.104, yC: -0.06, dTop: 0.022, dBot: 0.052 };
    const crescentMouth = (parent, flip) => {
      const N = 34;
      const top = [];
      const bot = [];
      for (let i = 0; i <= N; i++) {
        const t = (i / N) * 2 - 1;
        const k = 1 - t * t;
        top.push([t * MOUTH.hw, MOUTH.yC - MOUTH.dTop * k]);
        bot.push([t * MOUTH.hw, MOUTH.yC - MOUTH.dBot * Math.pow(k, 0.85)]);
      }
      return strip(parent, top, bot, flip ? MOUTH.yC - MOUTH.dBot / 2 : null);
    };
    const happy = new THREE.Group();
    maskGroup.add(happy);
    for (const sx of [-1, 1]) crescentEye(happy, sx, false);
    crescentMouth(happy, false);
    const sad = new THREE.Group();
    sad.visible = false;
    maskGroup.add(sad);
    for (const sx of [-1, 1]) crescentEye(sad, sx, true);
    crescentMouth(sad, true);
    // 양옆 검은 끈: 가면 가장자리에서 머리 옆을 감아 뒤로
    {
      const band = new THREE.MeshStandardMaterial({ color: 0x121212, roughness: 0.8 });
      const y = 0.04;
      const rx = 0.222 * Math.sqrt(1 - (y / 0.232) ** 2) * 1.008; // 머리 겉면에 붙어 감긴다 (옆으로 튀어나오지 않게)
      const rz = 0.17 * Math.sqrt(1 - (y / 0.232) ** 2) * 1.008;
      const hx = hwAt(tOf(y)) - 0.004;
      for (const sx of [-1, 1]) {
        const pts = [new THREE.Vector3(sx * hx, y, zAt(sx * hx, y) - 0.002)];
        const a0 = Math.asin(Math.min(0.99, (hx + 0.012) / rx));
        for (let i = 0; i <= 6; i++) {
          const a = a0 + (1.9 - a0) * (i / 6);
          pts.push(new THREE.Vector3(sx * rx * Math.sin(a), y + 0.01 * (i / 6), rz * Math.cos(a)));
        }
        const tube = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 24, 0.0026, 5, false), band);
        tube.scale.set(1, 1.3, 1); // 살짝 납작한 끈
        tube.position.y = -y * 0.3;
        maskGroup.add(tube);
      }
    }
    // 외알 안경은 가면 위로 (가면 눈 위에 걸친 듯)
    if (mono) {
      let z = -1;
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * Math.PI * 2;
        z = Math.max(z, zAt(mono.position.x + Math.cos(a) * 0.047, mono.position.y + Math.sin(a) * 0.042));
      }
      monoMaskZ = z + 0.009;
    }
    maskParts.group = maskGroup;
    maskParts.happy = happy;
    maskParts.sad = sad;
    head.add(maskGroup);
  }
  const setHard = (on) => {
    hard = !!on;
    if (maskParts.group) maskParts.group.visible = hard;
    if (mono) mono.position.z = hard ? monoMaskZ : monoZ0;
    reqMood = 'smile';
    applyMood();
  };
  // 2026-11-13: 참고 GIF 사진에 맞춤 — 얼굴 가운데는 테이블 면보다 약 37cm 위, 딜러 쪽 테이블 끝에서 약 20cm 뒤, 폭 약 39cm
  // 2026-11-14 사용자: 얼굴이 테이블에 너무 붙어 있다 → 조금 더 뒤로
  // (2026-11-14 GIF 맞춤) 딜러 시점에서 GIF 와 같은 크기·자리로 보이게 아주 살짝 낮춤
  // (2026-11-14 사용자가 [🛠 조정]으로 맞춤) 10cm 아래, 30cm 뒤로
  head.position.set(0, 1.075, -1.14);
  head.scale.set(0.87 * HEAD_SHAPE.w, 0.87 * HEAD_SHAPE.h, 0.87 * HEAD_SHAPE.d);
  root.add(head);

  // 바깥 그룹은 연출이 움직이고, 안쪽 그룹은 둥둥 떠다니는 흔들림용
  const wrap = (inner) => {
    const outer = new THREE.Group();
    outer.add(inner);
    outer.userData.inner = inner;
    return outer;
  };
  const gloves = { r: wrap(makeGlove(1)), l: wrap(makeGlove(-1)) };
  for (const k of ['r', 'l']) gloves[k].userData.inner.scale.setScalar(1.08); // 2026-11-14 사용자: 손이 조금 더 크게
  // 쉬는 자세: 손등이 위로, 자기 앞에 붙어 둥둥
  // 기다리는 자세 (2026-11-14 GIF `딜러방에처음진입할때야` 끝 무렵): 두 손을 얼굴 바로 아래 가까이 들고, 손바닥이 나를 보며 손가락을 벌린다.
  // 손가락은 위(살짝 바깥), 손등은 딜러 쪽
  // (2026-11-14 사용자 2차) 손바닥이 너무 나를 본다 → 손바닥이 안쪽(가운데)·아래로 더 돌아가 덜 보이게
  const restRot = (side) => {
    // 손가락은 위로 세우면 손바닥이 앞(나)만 보게 되므로: 손바닥을 안쪽(서로 마주 보는 쪽)으로 많이 돌리고, 손가락 끝을 살짝 내 쪽으로 기울인다
    const Z = new THREE.Vector3(0.2 * side, 1, 0.42).normalize(); // 손가락 방향 (side -1 = 내 기준 왼쪽 손)
    const Yb = new THREE.Vector3(0.85 * side, 0, -0.7); // 손등 (바깥·뒤) → 손바닥은 안쪽·앞
    Yb.addScaledVector(Z, -Yb.dot(Z)).normalize();
    const X = new THREE.Vector3().crossVectors(Yb, Z);
    return new THREE.Euler().setFromRotationMatrix(new THREE.Matrix4().makeBasis(X, Yb, Z));
  };
  // (2026-11-14 사용자가 [🛠 조정]으로 오른손을 맞춤: 손 자기 축으로 (5, -20, -30)도 더 돌림) → 왼손은 좌우 대칭으로 같이
  const restTurn = (side) => {
    const D = Math.PI / 180;
    const q = new THREE.Quaternion().setFromEuler(restRot(side));
    q.multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(5 * D, 20 * D * side, 30 * D * side)));
    // (2026-11-15 사용자 [🛠 조정]) 왼손을 자기 축으로 (12, 14, 9)도 더 돌림 → 오른손은 왼손 기준 좌우 대칭
    q.multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(12 * D, 14 * D * side, 9 * D * side)));
    return new THREE.Euler().setFromQuaternion(q);
  };
  // (2026-11-15 사용자) 두 손 모두 11.6cm 뒤로
  const gloveRest = {
    r: { pos: new THREE.Vector3(-0.165, 0.9, -0.946), rot: restTurn(-1) },
    l: { pos: new THREE.Vector3(0.165, 0.9, -0.946), rot: restTurn(1) },
  };

  for (const k of ['r', 'l']) {
    // (2026-11-15 사용자) 손이 곡선을 그리지 않고 거의 직선으로, 출발은 빠르고 도착할 때 느려지게 (anim.moveTo)
    gloves[k].userData.arc = 0.01;
    gloves[k].userData.isGlove = true;
    gloves[k].position.copy(gloveRest[k].pos);
    gloves[k].rotation.copy(gloveRest[k].rot);
    root.add(gloves[k]);
  }

  // 투명도(어둠에서 나타나기)를 위해 재질 목록을 모아둔다
  const mats = new Set();
  root.traverse((o) => {
    if (o.material) mats.add(o.material);
  });
  for (const m of mats) m.transparent = true;

  // 부위별 재질 (얼굴이 먼저, 손은 나중에 어둠에서 나타나게)
  const partMats = { head: new Set(), r: new Set(), l: new Set() };
  const partObj = { head, r: gloves.r, l: gloves.l };
  for (const [k, o] of Object.entries(partObj)) o.traverse((c) => c.material && partMats[k].add(c.material));
  const setPart = (k, v) => {
    for (const m of partMats[k]) m.opacity = v;
    partObj[k].visible = v > 0.001;
  };
  root.userData = {
    head,
    faceMat,
    eyes,
    setMood,
    setHard,
    /** 4라운드: 하드 가면은 맞아도 늘 웃는 얼굴 */
    setLockSmile(v) {
      lockSmile = !!v;
      applyMood();
    },
    gloves,
    gloveRest,
    setOpacity(v) {
      for (const k of Object.keys(partObj)) setPart(k, v);
      root.visible = v > 0.001;
    },
    /** 'head' | 'r' | 'l' 만 따로 */
    setPartOpacity(k, v) {
      root.visible = true;
      setPart(k, v);
    },
  };
  return root;
}

// ───────── 방 소품 ─────────
export function makeChair() {
  // (47차 디테일) 낡은 나무 의자: 찢어진 검붉은 인조가죽 방석(징 박힘·삐져나온 솜), 다리 사이 가로대, 쇠 덧대와 나사, 등받이 살 세 개
  const g = new THREE.Group();
  const wood = M(0x3b2416, { roughness: 0.8 }, 'wood');
  const iron = M(0x3a3836, { metalness: 0.7, roughness: 0.55 }, 'metal');
  g.add(mesh(new THREE.BoxGeometry(0.45, 0.04, 0.42), wood, 0, 0.46, 0));
  for (const [x, z] of [[-0.2, -0.18], [0.2, -0.18], [-0.2, 0.18], [0.2, 0.18]]) g.add(mesh(new THREE.BoxGeometry(0.035, 0.46, 0.035), wood, x, 0.23, z));
  for (const x of [-0.2, 0.2]) g.add(mesh(new THREE.BoxGeometry(0.035, 0.5, 0.035), wood, x, 0.71, 0.19));
  g.add(mesh(new THREE.BoxGeometry(0.42, 0.08, 0.025), wood, 0, 0.88, 0.19));
  // 방석
  const vinyl = M(0x3a1214, { roughness: 0.45 }, 'rubber');
  const cush = mesh(new THREE.BoxGeometry(0.41, 0.045, 0.38, 6, 1, 6), vinyl, 0, 0.502, -0.005);
  {
    const p = cush.geometry.attributes.position;
    for (let i = 0; i < p.count; i++) if (p.getY(i) > 0) {
      const x = p.getX(i) / 0.205, z = p.getZ(i) / 0.19;
      p.setY(i, p.getY(i) + 0.008 * (1 - x * x) * (1 - z * z) - 0.006 * Math.max(0, 1 - Math.hypot(x, z + 0.2) * 1.6));
    }
    cush.geometry.computeVertexNormals();
  }
  g.add(cush);
  const brass = M(0x7d6534, { metalness: 0.85, roughness: 0.45 });
  for (let i = 0; i < 12; i++) for (const s of [-1, 1]) g.add(mesh(new THREE.SphereGeometry(0.0045, 6, 4), brass, -0.19 + i * 0.0345, 0.49, s * 0.188));
  // 찢어진 자리 + 삐져나온 누런 솜
  const tear = mesh(new THREE.PlaneGeometry(0.07, 0.016), M(0x0d0606, { roughness: 1 }), 0.07, 0.529, 0.05);
  tear.rotation.set(-Math.PI / 2, 0, 0.5);
  g.add(tear);
  for (const [x, z, r] of [[0.065, 0.048, 0.011], [0.08, 0.04, 0.008], [0.053, 0.058, 0.007]]) {
    const fl = mesh(new THREE.SphereGeometry(r, 7, 5), M(0xb3a37a, { roughness: 1 }), x, 0.529, z);
    fl.scale.set(1, 0.45, 1);
    g.add(fl);
  }
  // 다리 가로대
  for (const z of [-0.18, 0.18]) g.add(mesh(new THREE.BoxGeometry(0.37, 0.022, 0.022), wood, 0, 0.13, z));
  for (const x of [-0.2, 0.2]) g.add(mesh(new THREE.BoxGeometry(0.022, 0.022, 0.33), wood, x, 0.18, 0));
  // 등받이 세로 살
  for (const x of [-0.1, 0, 0.1]) g.add(mesh(new THREE.BoxGeometry(0.03, 0.34, 0.018), wood, x, 0.67, 0.19));
  // 쇠 덧대 (방석 밑 귀퉁이) + 나사, 등받이 이음 쇠
  for (const [x, z] of [[-0.2, -0.18], [0.2, -0.18], [-0.2, 0.18], [0.2, 0.18]]) {
    g.add(mesh(new THREE.BoxGeometry(0.06, 0.003, 0.012), iron, x * 0.85, 0.438, z));
    g.add(mesh(new THREE.CylinderGeometry(0.003, 0.003, 0.002, 6), iron, x, 0.4, z + Math.sign(z) * 0.018).rotateX(Math.PI / 2));
  }
  for (const x of [-0.2, 0.2]) g.add(mesh(new THREE.BoxGeometry(0.04, 0.05, 0.003), iron, x, 0.85, 0.172));
  return g;
}

export function makeDoor() {
  const g = new THREE.Group();
  const frameMat = M(0x2a1d14, { roughness: 0.8 }, 'wood');
  g.add(mesh(new THREE.BoxGeometry(0.08, 2.15, 0.12), frameMat, -0.5, 1.075, 0));
  g.add(mesh(new THREE.BoxGeometry(0.08, 2.15, 0.12), frameMat, 0.5, 1.075, 0));
  g.add(mesh(new THREE.BoxGeometry(1.08, 0.08, 0.12), frameMat, 0, 2.15, 0));
  const hinge = new THREE.Group();
  hinge.position.set(-0.46, 0, 0);
  const panel = mesh(new THREE.BoxGeometry(0.92, 2.08, 0.05), M(0x3d2a1c, { roughness: 0.75 }), 0.46, 1.04, 0);
  hinge.add(panel);
  // (47차 디테일) 문: 아래쪽 긁힌 쇠 차는 판(발로 차고 들어오니까), 들여다보는 작은 창(쇠 덮개), 경첩 셋, 덧댄 잠금 쇠와 자물쇠, 문틀의 페인트 벗겨짐
  {
    const iron = M(0x34322f, { metalness: 0.75, roughness: 0.5 }, 'metal');
    const rust = M(0x5a3018, { roughness: 0.95 });
    for (const s of [-1, 1]) {
      const zf = s * 0.027;
      hinge.add(mesh(new THREE.BoxGeometry(0.86, 0.26, 0.004), iron, 0.46, 0.15, zf));
      for (const x of [0.06, 0.46, 0.86]) for (const y of [0.04, 0.26]) hinge.add(mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.004, 6), iron, x, y, zf + s * 0.002).rotateX(Math.PI / 2));
      for (const [x, y, w] of [[0.3, 0.17, 0.12], [0.55, 0.11, 0.08], [0.62, 0.2, 0.05]]) hinge.add(mesh(new THREE.BoxGeometry(w, 0.0025, 0.0006), M(0x8a857c, { metalness: 0.8, roughness: 0.4 }), x, y, zf + s * 0.0023).rotateZ(0.15));
      hinge.add(mesh(new THREE.CircleGeometry(0.03, 8), rust, 0.2, 0.08, zf + s * 0.0023).rotateY(s < 0 ? Math.PI : 0));
      // 들여다보는 창
      hinge.add(mesh(new THREE.BoxGeometry(0.2, 0.07, 0.006), iron, 0.46, 1.62, zf));
      hinge.add(mesh(new THREE.BoxGeometry(0.16, 0.03, 0.007), M(0x050505, { roughness: 1 }), 0.46, 1.62, zf));
      // 자물쇠 판
      hinge.add(mesh(new THREE.BoxGeometry(0.07, 0.2, 0.006), iron, 0.84, 1.08, zf));
      hinge.add(mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.008, 10), M(0x6f6a5a, { metalness: 0.9, roughness: 0.35 }), 0.84, 1.13, zf).rotateX(Math.PI / 2));
    }
    for (const y of [0.25, 1.04, 1.85]) {
      g.add(mesh(new THREE.BoxGeometry(0.03, 0.12, 0.07), iron, -0.465, y, 0));
      g.add(mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.13, 8), iron, -0.465, y, 0));
    }
    const chip = M(0x4a3a2c, { roughness: 0.9 });
    for (const [x, y, w, h] of [[-0.5, 0.6, 0.082, 0.07], [0.5, 1.4, 0.082, 0.12], [-0.5, 1.75, 0.082, 0.05], [0.2, 2.15, 0.12, 0.082]])
      g.add(mesh(new THREE.BoxGeometry(w, h, 0.122), chip, x, y, 0));
  }
  hinge.add(mesh(new THREE.SphereGeometry(0.03, 10, 8), M(0x8a7a50, { metalness: 0.9, roughness: 0.3 }), 0.84, 1.0, -0.04));
  // 문 판자 홈
  for (let i = 0; i < 3; i++) hinge.add(mesh(new THREE.BoxGeometry(0.004, 2.0, 0.052), M(0x24180f), 0.23 + i * 0.23, 1.04, 0));
  g.add(hinge);
  g.userData = { hinge };
  return g;
}
