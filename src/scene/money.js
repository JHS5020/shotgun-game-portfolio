// (70차 사용자) 3라운드까지 이기면: 딜러 쪽 어둠에서 닫힌 돈가방을 얹은 쇠판이
// 기계 팔(접이식 붐) 하나에 받쳐 위잉 내 앞까지 온다 → 철컥 열리면 오만 원 지폐 색의 돈다발이 가득.
// 지폐 그림은 진짜 지폐를 따라 그리지 않는다 — 색(노란 주황)과 "50000" 정도만.
import * as THREE from 'three';
import { withGrit } from './grit.js';

const M = (color, opts = {}, kind) => new THREE.MeshStandardMaterial(withGrit({ color, roughness: 0.6, metalness: 0.1, ...opts }, kind));

// 지폐 크기 (실제 154 x 68 mm), 다발 하나 100장 ≈ 1 cm
const BW = 0.154;
const BD = 0.068;
const BH = 0.011;

function billFace() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 226;
  const g = c.getContext('2d');
  const gr = g.createLinearGradient(0, 0, 512, 226);
  gr.addColorStop(0, '#e3a43e');
  gr.addColorStop(0.5, '#eeb850');
  gr.addColorStop(1, '#d0862a');
  g.fillStyle = gr;
  g.fillRect(0, 0, 512, 226);
  // 가는 무늬 결
  g.globalAlpha = 0.18;
  g.strokeStyle = '#8a5a1c';
  for (let i = 0; i < 60; i++) {
    g.beginPath();
    g.ellipse(170, 113, 40 + i * 3.4, 22 + i * 1.6, 0, 0, Math.PI * 2);
    g.stroke();
  }
  g.globalAlpha = 1;
  // 빈 원(비침 자리) + 테두리
  g.fillStyle = 'rgba(255, 240, 205, 0.55)';
  g.beginPath();
  g.ellipse(395, 113, 46, 58, 0, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = 'rgba(120, 72, 20, 0.6)';
  g.lineWidth = 5;
  g.strokeRect(8, 8, 496, 210);
  g.fillStyle = '#7a4612';
  g.font = 'bold 44px Georgia, serif';
  g.fillText('50000', 26, 58);
  g.font = 'bold 30px Georgia, serif';
  g.fillText('50000', 380, 208);
  // 띠지 (다발을 묶은 종이 띠)
  g.fillStyle = '#efe6d2';
  g.fillRect(232, 0, 54, 226);
  g.fillStyle = '#8b2f22';
  g.fillRect(232, 0, 54, 10);
  g.fillRect(232, 216, 54, 10);
  g.fillStyle = '#5a4a38';
  g.font = '15px sans-serif';
  g.save();
  g.translate(266, 113);
  g.rotate(-Math.PI / 2);
  g.fillText('100', -12, 0);
  g.restore();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
function billEdge(band) {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 32;
  const g = c.getContext('2d');
  g.fillStyle = '#e2b062';
  g.fillRect(0, 0, 256, 32);
  for (let y = 0; y < 32; y += 2) {
    g.fillStyle = `rgba(${150 + Math.random() * 60}, ${100 + Math.random() * 40}, 40, 0.35)`;
    g.fillRect(0, y, 256, 1);
  }
  if (band) {
    g.fillStyle = '#efe6d2';
    g.fillRect(116, 0, 27, 32);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** 돈가방 + 쇠판 + 기계 팔. setReach(z) = 판의 가운데 z (팔은 뒤 어둠의 고정점에서 늘어남) */
export function makeMoneyRig(tableY) {
  const rig = new THREE.Group();
  const plate = new THREE.Group();
  rig.add(plate);

  // ── 쇠판: 두꺼운 철판 + 테두리 + 볼트 ──
  const steel = M(0x3a3c40, { metalness: 0.75, roughness: 0.45 }, 'metal');
  const dark = M(0x1d1e21, { metalness: 0.6, roughness: 0.55 }, 'metal');
  const PW = 0.6;
  const PD = 0.42;
  const base = new THREE.Mesh(new THREE.BoxGeometry(PW, 0.018, PD), steel);
  plate.add(base);
  for (const [w, d, x, z] of [[PW + 0.012, 0.012, 0, PD / 2], [PW + 0.012, 0.012, 0, -PD / 2], [0.012, PD, PW / 2, 0], [0.012, PD, -PW / 2, 0]]) {
    const r = new THREE.Mesh(new THREE.BoxGeometry(w, 0.026, d), dark);
    r.position.set(x, 0.004, z);
    plate.add(r);
  }
  const boltGeo = new THREE.CylinderGeometry(0.007, 0.007, 0.006, 8);
  const brass = M(0x8c7a4a, { metalness: 0.8, roughness: 0.35 });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const b = new THREE.Mesh(boltGeo, brass);
    b.position.set(sx * (PW / 2 - 0.03), 0.012, sz * (PD / 2 - 0.03));
    plate.add(b);
  }
  // 판 밑의 보강 살
  for (const x of [-0.18, 0, 0.18]) {
    const rib = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.02, PD - 0.04), dark);
    rib.position.set(x, -0.018, 0);
    plate.add(rib);
  }

  // ── 연결부: 판 뒤 밑의 관절 상자 + 경첩 원통 + 유압 실린더 하나 ──
  const joint = new THREE.Group();
  joint.position.set(0, -0.03, -PD / 2 + 0.02);
  plate.add(joint);
  const jBox = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.04, 0.08), dark);
  joint.add(jBox);
  const hinge = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.13, 14), steel);
  hinge.rotation.z = Math.PI / 2;
  hinge.position.set(0, -0.025, -0.045);
  joint.add(hinge);
  const piston = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.16, 10), M(0xb8b8b8, { metalness: 0.9, roughness: 0.25 }));
  piston.rotation.x = Math.PI / 2 - 0.35;
  piston.position.set(0.045, -0.03, 0.07);
  joint.add(piston);
  const pistonBody = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.1, 10), dark);
  pistonBody.rotation.x = Math.PI / 2 - 0.35;
  pistonBody.position.set(0.045, -0.05, -0.02);
  joint.add(pistonBody);

  // ── 기계 팔: 뒤 어둠의 고정점에서 늘어나는 3단 접이식 붐 + 따라붙는 전선 ──
  const ANCHOR_Z = -2.1;
  const SEG = 0.85;
  const sizes = [[0.085, 0.07], [0.068, 0.056], [0.052, 0.043]];
  const segs = sizes.map(([w, h], i) => {
    const s = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, SEG), i === 0 ? dark : steel);
    s.add(body);
    // 끝의 쇠 테 + 경고 띠
    const ring = new THREE.Mesh(new THREE.BoxGeometry(w + 0.01, h + 0.01, 0.025), dark);
    ring.position.z = SEG / 2 - 0.0125;
    s.add(ring);
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(w + 0.002, h + 0.002, 0.03), M(0x9c7a1e, { roughness: 0.7 }, 'paint'));
    stripe.position.z = SEG / 2 - 0.06;
    s.add(stripe);
    rig.add(s);
    return s;
  });
  const cableMat = M(0x111111, { roughness: 0.9 });
  const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 1, 6), cableMat);
  rig.add(cable);

  // ── 돈가방: 검은 가죽 몸통 + 쇠 모서리 + 손잡이 + 걸쇠 둘, 뚜껑은 먼 쪽(딜러 쪽) 모서리가 경첩 ──
  const CW = 0.37; // 지폐 두 줄이 꽉 차게
  const CD = 0.32;
  const CH = 0.085; // 몸통 높이
  const LH = 0.035; // 뚜껑 높이
  const leather = new THREE.MeshStandardMaterial({ color: 0x15110e, roughness: 0.48, metalness: 0.05 }); // 매끈한 가죽 (질감 얼룩 없이)
  const lining = M(0x3a0f12, { roughness: 0.95 }, 'cloth');
  const chrome = new THREE.MeshStandardMaterial({ color: 0x77736a, metalness: 0.7, roughness: 0.42 }); // 닳은 쇠 (너무 하얗게 뜨지 않게)
  const bag = new THREE.Group();
  bag.position.y = 0.009;
  plate.add(bag);
  const wall = (w, h, d, x, y, z, mat = leather) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    bag.add(m);
    return m;
  };
  const T = 0.012;
  wall(CW, T, CD, 0, T / 2, 0);
  wall(CW, CH, T, 0, CH / 2, CD / 2 - T / 2);
  wall(CW, CH, T, 0, CH / 2, -CD / 2 + T / 2);
  wall(T, CH, CD - 2 * T, CW / 2 - T / 2, CH / 2, 0);
  wall(T, CH, CD - 2 * T, -CW / 2 + T / 2, CH / 2, 0);
  wall(CW - 2 * T - 0.002, 0.002, CD - 2 * T - 0.002, 0, T + 0.001, 0, lining);
  // 쇠 모서리 (몸통 네 귀)
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) wall(0.024, CH + 0.003, 0.024, sx * (CW / 2 - 0.013), CH / 2, sz * (CD / 2 - 0.013), chrome);
  // 손잡이 (내 쪽 옆면)
  const handle = new THREE.Mesh(new THREE.TorusGeometry(0.045, 0.009, 8, 18, Math.PI), leather);
  handle.rotation.x = Math.PI / 2; // 내 쪽으로 튀어나온 반원
  handle.position.set(0, CH - 0.03, CD / 2);
  bag.add(handle);
  for (const sx of [-1, 1]) wall(0.018, 0.016, 0.01, sx * 0.045, CH - 0.03, CD / 2 + 0.004, chrome);

  // 돈다발: 2 x 4 칸 x 6층 = 48 다발 (InstancedMesh 하나) + 위에 비스듬히 얹힌 다발 몇 개
  const face = billFace();
  // 조명이 가까워 밝게 날아가지 않게 지폐 색을 조금 눌러 둠 (오만 원권 같은 노란 주황)
  const P = (map, color = 0xd49a4a) => new THREE.MeshStandardMaterial({ map, color, roughness: 0.85, metalness: 0 });
  const edgeA = billEdge(false);
  const edgeB = billEdge(true);
  const mats = [P(edgeA), P(edgeA), P(face, 0xc98e40), P(null, 0xa8742e), P(edgeB), P(edgeB)];
  const bGeo = new THREE.BoxGeometry(BW, BH, BD);
  const cols = 2;
  const rows = 4;
  const layers = 6;
  const loose = [
    [-0.06, 0.06, 0.25],
    [0.09, -0.04, -0.35],
    [0.01, -0.09, 0.12],
    [-0.13, -0.08, -0.2],
    [0.12, 0.09, 0.4],
  ];
  const inst = new THREE.InstancedMesh(bGeo, mats, cols * rows * layers + loose.length);
  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  let k = 0;
  const gx = (CW - 2 * T - cols * BW) / (cols + 1);
  const gz = (CD - 2 * T - rows * BD) / (rows + 1);
  for (let l = 0; l < layers; l++)
    for (let c = 0; c < cols; c++)
      for (let r = 0; r < rows; r++) {
        const x = -CW / 2 + T + gx * (c + 1) + BW * (c + 0.5) + (Math.random() - 0.5) * 0.004;
        const z = -CD / 2 + T + gz * (r + 1) + BD * (r + 0.5) + (Math.random() - 0.5) * 0.003;
        e.set(0, (Math.random() - 0.5) * 0.04, 0);
        q.setFromEuler(e);
        m4.compose(new THREE.Vector3(x, T + 0.002 + BH * (l + 0.5), z), q, new THREE.Vector3(1, 1, 1));
        inst.setMatrixAt(k++, m4);
      }
  const top = T + BH * layers + 0.002;
  for (const [x, z, yaw] of loose) {
    e.set((Math.random() - 0.5) * 0.12, yaw, (Math.random() - 0.5) * 0.15);
    q.setFromEuler(e);
    m4.compose(new THREE.Vector3(x, top + BH * 0.6, z), q, new THREE.Vector3(1, 1, 1));
    inst.setMatrixAt(k++, m4);
  }
  inst.castShadow = false;
  bag.add(inst);

  // 뚜껑 (경첩 = 먼 쪽 윗모서리)
  const lidPivot = new THREE.Group();
  lidPivot.position.set(0, CH, -CD / 2);
  bag.add(lidPivot);
  const lid = new THREE.Group();
  lid.position.z = CD / 2;
  lidPivot.add(lid);
  const lw = (w, h, d, x, y, z, mat = leather) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    lid.add(m);
    return m;
  };
  lw(CW, T, CD, 0, LH - T / 2, 0);
  lw(CW, LH, T, 0, LH / 2, CD / 2 - T / 2);
  lw(CW, LH, T, 0, LH / 2, -CD / 2 + T / 2);
  lw(T, LH, CD - 2 * T, CW / 2 - T / 2, LH / 2, 0);
  lw(T, LH, CD - 2 * T, -CW / 2 + T / 2, LH / 2, 0);
  lw(CW - 2 * T - 0.002, 0.002, CD - 2 * T - 0.002, 0, LH - T - 0.001, 0, lining);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) lw(0.024, LH + 0.003, 0.024, sx * (CW / 2 - 0.013), LH / 2, sz * (CD / 2 - 0.013), chrome);
  // 뚜껑 가장자리의 박음질 선
  lw(CW - 0.05, 0.002, 0.003, 0, LH + 0.001, CD / 2 - 0.022, M(0x4a3a2a, { roughness: 1 }));
  // 걸쇠 두 개: 몸통 쪽 받침 + 뚜껑 쪽 고리 (철컥 할 때 튀어 오름)
  const latches = [];
  for (const sx of [-1, 1]) {
    wall(0.04, 0.03, 0.008, sx * 0.15, CH - 0.016, CD / 2 + 0.002, chrome);
    const flap = new THREE.Group();
    flap.position.set(sx * 0.15, CH + 0.012, CD / 2 + 0.006);
    const f = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.03, 0.006), chrome);
    f.position.y = -0.015;
    flap.add(f);
    bag.add(flap);
    latches.push(flap);
  }

  const fit = (s, z0, z1, y) => {
    s.position.set(0, y, (z0 + z1) / 2);
  };
  /** 판 가운데를 z 로 (y 는 판 높이). 붐은 고정점에서 판 뒤 연결부까지 세 토막이 겹쳐 늘어난다 */
  const setReach = (z, y) => {
    plate.position.set(0, y, z);
    const endZ = z - PD / 2 - 0.02; // 연결부 뒤 끝
    const span = Math.max(SEG, endZ - ANCHOR_Z);
    const step = (span - SEG) / 2;
    const by = y - 0.055;
    segs.forEach((s, i) => fit(s, ANCHOR_Z + step * i, ANCHOR_Z + step * i + SEG, by));
    cable.position.set(0.05, by + 0.02, (ANCHOR_Z + endZ) / 2);
    cable.scale.y = span;
    cable.rotation.x = Math.PI / 2;
  };
  setReach(-1.2, tableY + 0.16);

  rig.userData = {
    plate,
    bag,
    lidPivot,
    latches,
    setReach,
    /** 뚜껑 열림 0~1 (먼 쪽으로 젖혀짐) */
    setOpen(k) {
      lidPivot.rotation.x = -1.95 * k;
    },
    /** 걸쇠 튀어 오름 0~1 */
    setLatch(k) {
      for (const l of latches) l.rotation.x = -1.1 * k;
    },
  };
  return rig;
}
