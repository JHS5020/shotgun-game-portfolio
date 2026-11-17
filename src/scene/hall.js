// ───────── (48·49차) 입장 전 공간: 화장실 → 4층 통로 → 게임 방 문 ─────────
// 사용자 설명(2026-11-17): 시작하면 화장실 안(배경음이 벽 너머로 먹먹하게). 반짝이는 문을 누르면 열고 나간다 → 먹먹함이 사라짐.
// 밖은 클럽 4층의 생각보다 긴 일자 통로: 왼쪽 벽, 오른쪽 난간, 난간 너머는 어둠 속 철골·아래층 통로 + 푸른 클럽 불빛만 번쩍번쩍.
// 게임 방 문 옆 난간에 팔을 걸치고 담배를 피우는 사람(일반 모드, 항상 같은 연출). 한 번 지나가면 쓰지 않으니 통째로 없앤다(dispose).
// 모양·그림은 우리 디자인 (다른 게임 장면을 따라 그리지 않음).
import * as THREE from 'three';
import { makeDoor } from './models.js';
import { withGrit } from './grit.js';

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

/** 난간에 팔을 걸치고 담배 피우는 사람 (얼굴은 후드 그늘 속, 담뱃불만 붉게) */
function makeSmoker() {
  const g = new THREE.Group();
  const coat = new THREE.MeshStandardMaterial(withGrit({ color: 0x1d1e23, roughness: 0.92 }, 'cloth'));
  const jeans = new THREE.MeshStandardMaterial(withGrit({ color: 0x1b2131, roughness: 0.9 }, 'cloth'));
  const shoe = new THREE.MeshStandardMaterial({ color: 0x0c0c0c, roughness: 0.6 });
  const skin = new THREE.MeshStandardMaterial(withGrit({ color: 0x6b5446, roughness: 0.8 }, 'skin'));
  const shadow = new THREE.MeshStandardMaterial({ color: 0x050505, roughness: 1 });
  const unit = (r, mat) => new THREE.Mesh(new THREE.CylinderGeometry(r, r * 0.9, 1, 10), mat);
  const joint = (p, r, mat) => {
    const m = new THREE.Mesh(new THREE.SphereGeometry(r, 10, 8), mat);
    m.position.copy(p);
    g.add(m);
    return m;
  };
  // 서 있는 자리 기준(원점 = 발 사이 바닥). 난간 쪽(+x)을 보며 상체를 숙여 팔꿈치를 난간에 올린다
  const hip = V(-0.02, 0.93, 0);
  const shoulder = V(0.26, 1.36, 0);
  // 다리 (오른발을 왼발 앞으로 꼬고 섬)
  for (const [foot, side] of [[V(-0.1, 0.05, -0.11), -1], [V(0.04, 0.05, 0.05), 1]]) {
    const knee = V(-0.03, 0.5, side * 0.07 - 0.02);
    const up = unit(0.068, jeans);
    limb(up, hip.clone().add(V(0, 0, side * 0.09)), knee);
    const lo = unit(0.056, jeans);
    limb(lo, knee, foot);
    const sh = new THREE.Mesh(new THREE.BoxGeometry(0.27, 0.08, 0.1), shoe);
    sh.position.copy(foot).add(V(0.07, -0.01, 0));
    g.add(up, lo, sh);
  }
  // 몸통 (외투, 아래가 살짝 넓음) — 엉덩이에서 어깨로 기울어진 통
  {
    const a = hip.clone().add(V(0, -0.02, 0));
    const b = shoulder.clone().add(V(-0.03, -0.02, 0));
    const len = a.distanceTo(b);
    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.13, len - 0.12, 6, 14), coat);
    torso.position.copy(a).lerp(b, 0.5);
    torso.quaternion.setFromUnitVectors(V(0, 1, 0), b.clone().sub(a).normalize());
    torso.scale.set(0.85, 1, 1.3); // 앞뒤로 얇고 어깨는 넓게
    g.add(torso);
    // 외투 자락 (엉덩이 아래로 조금)
    const hem = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.17, 0.2, 12, 1, true), coat);
    hem.position.copy(hip).add(V(-0.03, -0.12, 0));
    hem.scale.z = 1.25;
    g.add(hem);
  }
  // 머리 + 후드
  const neck = shoulder.clone().add(V(0.06, 0.1, 0));
  const head = new THREE.Group();
  head.position.copy(neck).add(V(0.03, 0.1, 0));
  const hood = new THREE.Mesh(new THREE.SphereGeometry(0.135, 14, 10), coat);
  hood.scale.set(1.05, 1.1, 1.0);
  const face = new THREE.Mesh(new THREE.SphereGeometry(0.1, 12, 8, -Math.PI / 2.6, Math.PI / 1.3, 0.5, 2.0), shadow);
  face.position.x = 0.045;
  face.rotation.y = Math.PI / 2;
  const chin = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 6), skin);
  chin.position.set(0.1, -0.06, 0);
  chin.scale.set(0.7, 0.6, 1);
  head.add(hood, face, chin);
  head.rotation.z = -0.25; // 고개를 살짝 숙여 아래 어둠을 본다
  g.add(head);
  // 팔: 왼팔(-z)은 난간 위에 걸침, 오른팔(+z)은 담배를 쥐고 입과 난간 사이를 오간다
  const elbowL = V(0.44, 1.03, -0.16);
  const handL = V(0.47, 1.04, 0.06);
  const uaL = unit(0.055, coat);
  const faL = unit(0.05, coat);
  limb(uaL, shoulder.clone().add(V(0, 0, -0.17)), elbowL);
  limb(faL, elbowL, handL);
  const hL = new THREE.Mesh(new THREE.SphereGeometry(0.04, 8, 6), skin);
  hL.position.copy(handL);
  g.add(uaL, faL, hL);
  joint(elbowL, 0.052, coat);
  joint(shoulder.clone().add(V(0, 0, -0.17)), 0.07, coat);
  joint(shoulder.clone().add(V(0, 0, 0.17)), 0.07, coat);
  const elR = joint(V(0, 0, 0), 0.052, coat);
  const uaR = unit(0.055, coat);
  const faR = unit(0.05, coat);
  const hR = new THREE.Mesh(new THREE.SphereGeometry(0.04, 8, 6), skin);
  g.add(uaR, faR, hR);
  // 담배 + 불씨
  const cig = new THREE.Group();
  const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.07, 6), new THREE.MeshStandardMaterial({ color: 0xd8d2c4, roughness: 0.8 }));
  stick.rotation.z = Math.PI / 2;
  stick.position.x = 0.035;
  const emberMat = new THREE.MeshStandardMaterial({ color: 0x331000, emissive: 0xff5a14, emissiveIntensity: 2 });
  const ember = new THREE.Mesh(new THREE.SphereGeometry(0.0055, 8, 6), emberMat);
  ember.position.x = 0.071;
  cig.add(stick, ember);
  g.add(cig);
  const R = {
    shoulder: shoulder.clone().add(V(0, 0, 0.17)),
    elbowRest: V(0.45, 1.03, 0.2),
    handRest: V(0.55, 1.07, 0.1),
    elbowUp: V(0.4, 1.05, 0.2),
    handUp: head.position.clone().add(V(0.11, -0.07, 0.03)),
  };
  // 연기
  const dot = softDot();
  const puffs = [];
  for (let i = 0; i < 14; i++) {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: dot, color: 0x8a8f99, transparent: true, opacity: 0, depthWrite: false }));
    sp.visible = false;
    g.add(sp);
    puffs.push({ sp, life: 0, vel: V(0, 0, 0) });
  }
  let nextPuff = 0;
  const spawn = (at, vel, size) => {
    const p = puffs.find((q) => q.life <= 0);
    if (!p) return;
    p.life = 2.6;
    p.size = size;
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
    limb(faR, elbow, hand);
    elR.position.copy(elbow);
    hR.position.copy(hand);
    cig.position.copy(hand).add(V(0.01, 0.01, 0));
    cig.rotation.set(0, -0.5 - u * 0.6, 0.15 + u * 0.4);
    const draw = T >= 1.9 && T < 3.1 ? Math.sin(((T - 1.9) / 1.2) * Math.PI) : 0;
    emberMat.emissiveIntensity = 1.6 + draw * 5 + Math.sin(t * 7) * 0.2;
    head.rotation.z = -0.25 + u * 0.12;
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
      spawn(head.position.clone().add(V(0.14, -0.05, 0)), V(0.16 + rnd() * 0.05, 0.05, (rnd() - 0.5) * 0.06), 0.06);
    }
    for (const p of puffs) {
      if (p.life <= 0) continue;
      p.life -= dt;
      p.sp.position.addScaledVector(p.vel, dt);
      p.vel.multiplyScalar(1 - dt * 0.6);
      p.vel.y += dt * 0.02;
      const age = 2.6 - p.life;
      p.sp.scale.setScalar(p.size * (1 + age * 1.6));
      p.sp.material.opacity = Math.max(0, Math.min(1, age * 4) * (p.life / 2.6) * 0.35);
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
export function buildHall(scene, DOOR_Z, opts = {}) {
  const clean = !!opts.clean;
  const g = new THREE.Group();
  const side = THREE.DoubleSide;
  // ── 치수 ──
  const W = 0.62; // 통로 반폭 (폭 1.24)
  const railX = 0.6;
  const LEN = 9.2; // 통로 길이 ("생각보다 길다")
  const bathZ = DOOR_Z + LEN; // 화장실 문 (통로의 끝)
  const BD = 3.4; // 화장실 안쪽 깊이
  const BL = -1.55; // 화장실 왼쪽 벽 (세면대)
  const BR = 0.88; // 화장실 오른쪽 칸막이
  const BH = 2.7;
  const farX = 8;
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

  // ═════════ 4층 통로 ═════════
  // 철망 바닥 (가로 살), 바닥 판 두께, 아래는 어둠
  const grate = canvasTex(64, 64, (c, w, h) => {
    c.fillStyle = '#0b0b0c';
    c.fillRect(0, 0, w, h);
    for (let i = 0; i < 8; i++) {
      const v = 70 + rnd() * 25;
      c.fillStyle = `rgb(${v},${v * 0.86},${v * 0.82})`;
      c.fillRect(0, i * 8 + 1, w, 5);
      c.fillStyle = 'rgba(0,0,0,0.35)';
      c.fillRect(0, i * 8 + 4, w, 2);
    }
    for (let i = 0; i < 120; i++) {
      c.fillStyle = `rgba(90,30,20,${rnd() * 0.3})`;
      c.fillRect(rnd() * w, rnd() * h, 2 + rnd() * 6, 1 + rnd() * 3);
    }
  }, [2, LEN * 5]);
  const grateMat = new THREE.MeshStandardMaterial(withGrit({ map: grate, roughness: 0.6, metalness: 0.4, emissive: 0x1c1414, emissiveIntensity: 1 }, 'metal'));
  box(W * 2, 0.06, LEN, grateMat, 0, -0.03, midZ);
  box(0.05, 0.16, LEN, rustMetal, railX + 0.02, -0.06, midZ); // 통로 끝 테두리 철판
  // 왼쪽 벽: 붉게 얼룩진 회벽 + 위쪽에 튀어나온 콘크리트 보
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
    }, [LEN / 3, 1]),
    roughness: 0.95,
    side,
  }, 'wall'));
  plane(LEN, 3.4, plaster, -W, 1.6, midZ, Math.PI / 2);
  box(0.5, 0.45, LEN, concrete, -W + 0.1, 3.05, midZ);
  // 난간: 기둥 + 위·가운데 가로대 + 아래 발판 띠
  const posts = Math.round(LEN / 1.15);
  for (let i = 0; i <= posts; i++) box(0.035, 1.02, 0.035, metal, railX, 0.51, DOOR_Z + 0.05 + (i * (LEN - 0.1)) / posts);
  const rail = (y, r) => {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, LEN, 8), metal);
    m.rotation.x = Math.PI / 2;
    m.position.set(railX, y, midZ);
    g.add(m);
  };
  rail(1.02, 0.022);
  rail(0.55, 0.014);
  box(0.012, 0.1, LEN, metal, railX, 0.05, midZ);
  // 난간 너머: 까마득한 어둠 + 아래층 통로들(난간만 희미하게) + 머리 위 철골
  plane(farX * 2, LEN + 6, black, farX / 2, -14, midZ, 0, -Math.PI / 2);
  plane(LEN + 6, 30, darkWall, farX, 0, midZ, -Math.PI / 2);
  plane(farX * 2, LEN + 6, black, farX / 2, 7, midZ, 0, Math.PI / 2);
  for (const [lx, ly, len, dz] of [[2.0, -3.2, LEN + 4, -0.5], [3.6, -6.4, LEN + 6, 0.8], [1.2, 3.4, LEN + 2, 0.4]]) {
    const z0 = midZ + dz;
    box(1.1, 0.05, len, grateMat, lx + 0.5, ly, z0);
    const n = Math.round(len / 1.2);
    for (let i = 0; i <= n; i++) box(0.03, 1.0, 0.03, metal, lx, ly + 0.5, z0 - len / 2 + (i * len) / n);
    const r = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, len, 6), metal);
    r.rotation.x = Math.PI / 2;
    r.position.set(lx, ly + 1.0, z0);
    g.add(r);
  }
  // 철골 트러스: 통로 위에서 먼 벽까지 가로지르는 보 + 사선 버팀
  const trussMat = new THREE.MeshStandardMaterial(withGrit({ color: 0x4a4342, metalness: 0.5, roughness: 0.55, emissive: 0x2a2026, emissiveIntensity: 1 }, 'metal'));
  for (let z = DOOR_Z + 0.6; z < bathZ + 1; z += 2.1) {
    const y0 = 3.4, y1 = 4.3;
    beam(V(-W + 0.3, y0, z), V(farX, y0, z), 0.07, trussMat);
    beam(V(-W + 0.3, y1, z), V(farX, y1, z), 0.06, trussMat);
    for (let x = 0; x < farX - 0.8; x += 0.8) beam(V(x, y0, z), V(x + 0.8, y1, z), 0.035, trussMat);
  }
  for (const [y, x] of [[3.4, 1.8], [4.3, 1.8], [3.4, 4.2], [4.3, 4.2]]) beam(V(x, y, DOOR_Z - 0.5), V(x, y, bathZ + 1.5), 0.06, trussMat);
  for (let z = DOOR_Z + 0.6; z < bathZ - 1; z += 2.1) beam(V(1.8, 3.4, z), V(1.8, 4.3, z + 2.1), 0.035, trussMat);
  // 문 쪽 벽 (게임 방 문): 붉은 벽돌 / 화장실 쪽 벽
  const brick = new THREE.MeshStandardMaterial(withGrit({
    map: canvasTex(256, 256, (c, w, h) => {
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
    }, [3, 3]),
    roughness: 0.9,
    side,
  }, 'wall'));
  plane(W - 0.5, 3.4, brick, -(0.5 + W) / 2, 1.6, DOOR_Z + 0.005);
  plane(1.0, 1.2, brick, 0, 2.75, DOOR_Z + 0.005);
  plane(railX + 0.6 - 0.5, 3.4, brick, 0.5 + (railX + 0.6 - 0.5) / 2, 1.6, DOOR_Z + 0.005);
  plane(farX - railX, 30, darkWall, (farX + railX) / 2, 0, DOOR_Z - 0.6);
  plane(farX + W, 30, darkWall, (farX - W) / 2, 0, bathZ + BD + 0.5, Math.PI);

  // 조명: 통로 왼쪽 벽 위의 흐린 붉은 등, 문 위의 등, 난간 너머 푸른 클럽 불빛
  const redLamp = new THREE.PointLight(0xff5a40, 6, 8, 1.3);
  redLamp.position.set(-0.3, 2.6, midZ + 1.8);
  const doorLamp = new THREE.PointLight(0xff7050, 6, 6, 1.4);
  doorLamp.position.set(0, 2.5, DOOR_Z + 0.6);
  const lampMesh = new THREE.Mesh(new THREE.SphereGeometry(0.04, 8, 6), new THREE.MeshStandardMaterial({ color: 0x331008, emissive: 0xff6a40, emissiveIntensity: 3 }));
  lampMesh.position.set(0, 2.4, DOOR_Z + 0.08);
  g.add(redLamp, doorLamp, lampMesh);
  const strips = [];
  for (let i = 0; i < 30; i++) {
    const w = 0.06 + rnd() * 0.2;
    const h = 0.5 + rnd() * 2.6;
    const mat = new THREE.MeshBasicMaterial({ color: 0x3a6cff, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
    m.position.set(farX - 0.02, -6 + rnd() * 9, DOOR_Z - 1 + rnd() * (LEN + 2));
    m.rotation.y = -Math.PI / 2;
    g.add(m);
    strips.push({ m, ph: rnd() * 8, grp: i % 3 });
  }
  const glowTex = softDot();
  const glows = [];
  for (let i = 0; i < 7; i++) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(7, 7), new THREE.MeshBasicMaterial({ map: glowTex, color: 0x2050ff, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
    m.position.set(farX - 0.05, -5 + rnd() * 9, DOOR_Z - 1 + i * (LEN / 5));
    m.rotation.y = -Math.PI / 2;
    g.add(m);
    glows.push({ m, ph: i * 1.7 });
  }
  const blue1 = new THREE.PointLight(0x2a5cff, 0, 12, 1.0);
  blue1.position.set(3.2, -1.5, DOOR_Z + 2.5);
  const blue2 = new THREE.PointLight(0x3a40ff, 0, 12, 1.0);
  blue2.position.set(2.6, 2.8, DOOR_Z + 6.0);
  g.add(blue1, blue2);

  // 흡연자: 게임 방 문 옆 난간 (하드 모드엔 없음)
  let smoker = null;
  if (!clean) {
    smoker = makeSmoker();
    smoker.group.position.set(0.13, 0, DOOR_Z + 1.6);
    smoker.group.scale.setScalar(0.96);
    g.add(smoker.group);
  }

  // ═════════ 화장실 ═════════
  const bz0 = bathZ;
  const bz1 = bathZ + BD;
  const bmz = (bz0 + bz1) / 2;
  const bw = BR - BL;
  const bmx = (BR + BL) / 2;
  const tiles = new THREE.MeshStandardMaterial({ map: bigTileTex([bz1 - bz0, BH].map((v) => v / 0.6)), roughness: 0.6, side });
  const tilesEnd = new THREE.MeshStandardMaterial({ map: bigTileTex([bw / 0.6, BH / 0.6]), roughness: 0.6, side });
  plane(BD, BH, tiles, BL, BH / 2, bmz, Math.PI / 2);
  plane(bw, BH, tilesEnd, bmx, BH / 2, bz1, Math.PI);
  // 앞 벽 (문 구멍 가운데 x=0)
  plane(-0.5 - BL, BH, tilesEnd, (BL - 0.5) / 2, BH / 2, bz0 + 0.004);
  plane(BR - 0.5, BH, tilesEnd, (BR + 0.5) / 2, BH / 2, bz0 + 0.004);
  plane(1.0, BH - 2.15, tilesEnd, 0, (BH + 2.15) / 2, bz0 + 0.004);
  // 오른쪽: 어둡게 칠한 칸막이 벽
  plane(BD, BH, new THREE.MeshStandardMaterial(withGrit({ color: 0x2a1c1c, roughness: 0.7, side }, 'paint')), BR, BH / 2, bmz, -Math.PI / 2);
  // 바닥 (깨진 체크 타일)
  plane(bw, BD, new THREE.MeshStandardMaterial({ map: brokenFloorTex([bw / 0.6, BD / 0.6], clean), roughness: 0.75 }), bmx, 0.001, bmz, 0, -Math.PI / 2);
  // 천장 (네모 판)
  plane(bw, BD, new THREE.MeshStandardMaterial({ map: bigTileTex([bw / 0.6, BD / 0.6], true), roughness: 0.9, side }), bmx, BH, bmz, 0, Math.PI / 2);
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
  const mirror = plane(CZ1 - CZ0, 0.95, new THREE.MeshStandardMaterial({ map: mirrorTex(clean), roughness: 0.3, metalness: 0.15, transparent: true, side }), BL + 0.006, 1.48, (CZ0 + CZ1) / 2, Math.PI / 2);
  // 거울 테 (가는 네 변만 — 깨진 구멍 뒤로 타일 벽이 보이게)
  for (const y of [1.48 - 0.49, 1.48 + 0.49]) box(0.02, 0.025, CZ1 - CZ0 + 0.04, metal, BL + 0.008, y, (CZ0 + CZ1) / 2);
  for (const z of [CZ0 - 0.01, CZ1 + 0.01]) box(0.02, 1.0, 0.025, metal, BL + 0.008, 1.48, z);
  mirror.renderOrder = 1;
  // 종이 수건함 (앞 벽, 문 왼쪽)
  const disp = new THREE.Group();
  disp.add(new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.38, 0.12), new THREE.MeshStandardMaterial(withGrit({ color: 0x1b1a1a, roughness: 0.4, metalness: 0.4 }, 'metal'))));
  const paper = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.12, 0.03), new THREE.MeshStandardMaterial({ color: 0xc9c3b4, roughness: 0.9 }));
  paper.position.set(0, -0.22, 0.04);
  disp.add(paper);
  disp.position.set(-0.82, 1.35, bz0 + 0.07);
  g.add(disp);

  // 일반 모드만: 깨진 거울 조각·기계·엉킨 전선·약병·깨진 타일 조각
  if (!clean) {
    const shard = new THREE.MeshStandardMaterial({ color: 0x55606a, metalness: 0.8, roughness: 0.2, side });
    for (let i = 0; i < 16; i++) {
      const m = new THREE.Mesh(new THREE.CircleGeometry(0.015 + rnd() * 0.03, 3), shard);
      m.rotation.set(-Math.PI / 2, 0, rnd() * 6);
      const onCounter = i < 9;
      m.position.set(onCounter ? BL + 0.12 + rnd() * 0.35 : BL + 0.6 + rnd() * 0.7, onCounter ? 0.893 : 0.004, onCounter ? bz0 + 1.75 + rnd() * 0.7 : bz0 + 1.5 + rnd() * 1.2);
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
    dev.rotation.y = Math.PI / 2 + 0.55; // 방 쪽(나)을 비스듬히 본다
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
    const pill = new THREE.Group();
    pill.add(new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.085, 14), new THREE.MeshStandardMaterial({ color: 0x8a3a12, roughness: 0.25, transparent: true, opacity: 0.85 })));
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.031, 0.031, 0.026, 14), new THREE.MeshStandardMaterial({ color: 0xdcd6c8, roughness: 0.6 }));
    cap.position.y = 0.055;
    pill.add(cap);
    const lbl = new THREE.Mesh(new THREE.CylinderGeometry(0.0285, 0.0285, 0.05, 14, 1, true, -1.2, 2.4), new THREE.MeshStandardMaterial({ color: 0xd9d2c0, roughness: 0.9 }));
    pill.add(lbl);
    pill.position.set(BL + 0.33, 0.932, bz0 + 1.3);
    g.add(pill);
    g.userData.pillBottle = pill;
    g.userData.devScreen = scrMat;
  }
  // 형광등 (분홍빛이 도는 흐린 빛, 가끔 지직)
  const tubeMat = new THREE.MeshStandardMaterial({ color: 0x9a8a88, emissive: 0xffd8d0, emissiveIntensity: 2.2 });
  const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 1.0, 8), tubeMat);
  tube.rotation.x = Math.PI / 2;
  tube.position.set(bmx + 0.2, BH - 0.04, bmz);
  g.add(tube);
  const fluo = new THREE.PointLight(0xffd2c6, 7, 6, 1.5);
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
      o.material.emissive = new THREE.Color(0xfff0dc);
      o.material.emissiveIntensity = 0;
      shine.push(o.material);
    }
  });

  scene.add(g);

  const info = {
    bathZ: bz0,
    start: V(0.44, 1.6, bz1 - 0.36),
    startLook: V(-1.25, 1.22, bz0 + 0.25),
    doorAt: V(0, 1.62, bz0 + 0.55), // 문 앞에 선 자리
    outLook: V(0.55, 1.5, DOOR_Z), // 문을 열었을 때: 통로를 따라 살짝 오른쪽
    doorZ: DOOR_Z,
  };
  const st = { shine: 1 };
  const update = (t, dt, camPos) => {
    const beat = t * (124 / 60);
    const flash = (ph) => Math.exp(-(((beat + ph) % 1) * 7));
    const swell = 0.5 + 0.5 * Math.sin(t * 0.9);
    for (const s of strips) {
      const on = s.grp === Math.floor(beat / 2) % 3 ? 1 : 0.25;
      s.m.material.opacity = Math.min(1, (0.25 + flash(s.ph * 0.25) * 1.2 * on) * (0.6 + swell * 0.4));
    }
    for (const gl of glows) gl.m.material.opacity = (0.3 + flash(gl.ph * 0.1) * 0.7) * (0.6 + swell * 0.4);
    blue1.intensity = 10 + flash(0) * 60 * (0.6 + swell * 0.4);
    blue2.intensity = 9 + flash(0.5) * 50 * (0.6 + (1 - swell) * 0.4);
    const flick = Math.sin(t * 37) > 0.97 || (Math.sin(t * 0.7) > 0.93 && Math.random() < 0.4);
    tubeMat.emissiveIntensity = flick ? 0.35 : 2.2;
    fluo.intensity = flick ? 1.2 : 7;
    redLamp.intensity = 6 * (0.9 + Math.sin(t * 11) * 0.05 + (Math.random() < 0.02 ? -0.5 : 0));
    if (g.userData.devScreen) g.userData.devScreen.emissiveIntensity = 0.45 + Math.random() * 0.25 + (Math.sin(t * 2.3) > 0.9 ? 0.6 : 0);
    // 문 전체가 살짝 반짝반짝 (은은한 숨 + 가끔 스치는 반짝임)
    const sh = st.shine * (0.012 + 0.022 * (0.5 + 0.5 * Math.sin(t * 2.4)) + 0.03 * Math.max(0, Math.sin(t * 0.9) - 0.8) * 5);
    for (const m of shine) m.emissiveIntensity = sh;
    if (smoker) smoker.update(t, dt, camPos);
  };
  const dispose = () => {
    scene.remove(g);
    g.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
    });
  };
  return { group: g, bathDoor, info, update, dispose, st };
}

// 큰 네모 벽 타일 (분홍빛 도는 잿빛, 줄눈·얼룩·흘러내린 때). ceil = 천장 판(더 어둡고 누렇게)
function bigTileTex(rep, ceil = false) {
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
    const cx = w * 0.29, cy = h * 0.42; // 텍스처 왼쪽 = 나와 가까운 끝 (기계 바로 위)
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
