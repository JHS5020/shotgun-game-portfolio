// ───────── (48차) 입장 전 공간: 화장실 → 2층 복도 → 게임 방 문 ─────────
// 사용자 설명(2026-11-17): 시작하면 화장실 안(배경음이 벽 너머로 먹먹하게). 문을 누르면 열고 나간다 → 먹먹함이 사라짐.
// 밖은 클럽 2층의 짧은 일자 복도: 오른쪽은 난간, 난간 너머는 1층이 전혀 보이지 않는 어둠 + 먼 벽에서 푸른 클럽 불빛만 번쩍번쩍.
// 게임 방 문 바로 앞 난간에 팔을 걸치고 담배를 피우는 사람(항상 같은 연출). 한 번 지나가면 쓰지 않으니 통째로 없앤다(dispose).
// 모양·그림은 우리 디자인 (다른 게임 장면을 따라 그리지 않음).
import * as THREE from 'three';
import { makeDoor } from './models.js';
import { withGrit } from './grit.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);

// 복도·화장실 치수 (게임 방 문 = DOOR_Z, 플레이어는 -z 쪽으로 걸어 들어간다. 오른쪽 = +x)
export const HALL = {
  halfW: 1.0, // 복도 폭 2.0
  railX: 0.97,
  bathZ: 6.2, // 화장실 문 (복도 끝)
  bathEnd: 8.6,
  bathHalfW: 1.1,
  farX: 4.8, // 난간 너머 먼 벽
  smoker: V(0.52, 0, 3.75),
  start: V(0.05, 1.62, 8.05),
};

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

// 누렇게 바랜 흰 타일 + 검게 낀 줄눈 + 아래로 갈수록 때 + 얼룩·금
function tileTex(rep) {
  return canvasTex(256, 256, (c, w, h) => {
    c.fillStyle = '#2a2722';
    c.fillRect(0, 0, w, h);
    const n = 8;
    const s = w / n;
    for (let i = 0; i < n; i++)
      for (let j = 0; j < n; j++) {
        const v = 150 + rnd() * 30;
        c.fillStyle = `rgb(${v},${v * 0.97},${v * 0.84})`;
        c.fillRect(i * s + 2, j * s + 2, s - 4, s - 4);
        if (rnd() < 0.15) {
          c.fillStyle = `rgba(70,60,30,${0.15 + rnd() * 0.25})`;
          c.fillRect(i * s + 2, j * s + 2, s - 4, s - 4);
        }
        if (rnd() < 0.08) {
          c.strokeStyle = 'rgba(30,26,20,0.7)';
          c.beginPath();
          c.moveTo(i * s + rnd() * s, j * s + 2);
          c.lineTo(i * s + rnd() * s, j * s + s * 0.6);
          c.lineTo(i * s + rnd() * s, j * s + s - 2);
          c.stroke();
        }
      }
    const g = c.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, 'rgba(40,34,20,0.1)');
    g.addColorStop(1, 'rgba(40,30,15,0.45)');
    c.fillStyle = g;
    c.fillRect(0, 0, w, h);
    for (let i = 0; i < 1400; i++) {
      c.fillStyle = rnd() < 0.6 ? `rgba(20,16,10,${rnd() * 0.25})` : `rgba(255,250,230,${rnd() * 0.08})`;
      c.fillRect(rnd() * w, rnd() * h, 1 + rnd() * 3, 1 + rnd() * 3);
    }
    for (let i = 0; i < 5; i++) {
      // 흘러내린 물때
      const x = rnd() * w;
      c.fillStyle = 'rgba(60,45,20,0.18)';
      c.fillRect(x, rnd() * h * 0.5, 2 + rnd() * 3, h * 0.5);
    }
  }, rep);
}
function floorTileTex(rep) {
  return canvasTex(128, 128, (c, w, h) => {
    const n = 8;
    const s = w / n;
    for (let i = 0; i < n; i++)
      for (let j = 0; j < n; j++) {
        const dark = (i + j) % 2;
        const v = dark ? 34 + rnd() * 10 : 92 + rnd() * 18;
        c.fillStyle = `rgb(${v},${v * 0.96},${v * 0.86})`;
        c.fillRect(i * s, j * s, s, s);
      }
    for (let i = 0; i < 900; i++) {
      c.fillStyle = `rgba(15,12,8,${rnd() * 0.35})`;
      c.fillRect(rnd() * w, rnd() * h, 1 + rnd() * 4, 1 + rnd() * 2);
    }
  }, rep);
}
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
 * 장면에 화장실·복도를 만들어 넣는다. 돌려주는 것: { group, bathDoor, lights, update(t, dt, camPos), dispose() }
 */
export function buildHall(scene, DOOR_Z) {
  const g = new THREE.Group();
  const { halfW, railX, bathZ, bathEnd, bathHalfW, farX } = HALL;
  const hallLen = bathZ - DOOR_Z;
  const midZ = (bathZ + DOOR_Z) / 2;
  const side = THREE.DoubleSide;
  const concrete = new THREE.MeshStandardMaterial(withGrit({ map: concreteTex('#2b2826', [3, 2]), roughness: 0.95, side }, 'wall'));
  const darkWall = new THREE.MeshStandardMaterial(withGrit({ map: concreteTex('#151618', [6, 4]), roughness: 0.95, side }, 'wall'));
  const floorMat = new THREE.MeshStandardMaterial(withGrit({ map: concreteTex('#24211e', [2, 4]), roughness: 0.9 }, 'wall'));
  const metal = new THREE.MeshStandardMaterial(withGrit({ color: 0x2b2c2f, metalness: 0.7, roughness: 0.45 }, 'metal'));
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

  // ── 복도 (2층 발코니) ──
  box(halfW * 2, 0.3, hallLen, floorMat, 0, -0.15, midZ); // 바닥 판 (난간 쪽 끝 두께가 보인다)
  plane(hallLen, 3.0, concrete, -halfW, 1.5, midZ, Math.PI / 2); // 왼쪽 벽
  plane(halfW * 2, hallLen, darkWall, 0, 2.9, midZ, 0, Math.PI / 2); // 복도 천장
  plane(farX - halfW, hallLen + 0.4, black, (farX + halfW) / 2, 4.6, midZ, 0, Math.PI / 2); // 난간 너머 높은 천장(어둠)
  plane(farX * 2, hallLen + 0.4, black, farX / 2, -5, midZ, 0, -Math.PI / 2); // 까마득한 아래 (보이지 않는 1층)
  // 왼쪽 벽 아래 걸레받이·전선관
  box(0.02, 0.1, hallLen, metal, -halfW + 0.01, 0.05, midZ);
  box(0.03, 0.03, hallLen, metal, -halfW + 0.02, 2.55, midZ);
  // 게임 방 쪽 벽 (문 구멍), 화장실 쪽 벽 (문 구멍) — 복도 폭 + 난간 너머 어둠까지 막는다
  for (const [z] of [[DOOR_Z + 0.005], [bathZ - 0.005]]) {
    plane(halfW - 0.5, 3.0, concrete, -(0.5 + halfW) / 2, 1.5, z);
    plane(1.0, 0.85, concrete, 0, 2.575, z);
    plane(farX - 0.5, 9.8, darkWall, (farX + 0.5) / 2, -0.3, z);
  }
  // 먼 벽
  plane(hallLen + 0.4, 9.8, darkWall, farX, -0.3, midZ, -Math.PI / 2);
  // 난간: 기둥 + 위·가운데 가로대 + 아래 판
  const posts = Math.round(hallLen / 0.75);
  for (let i = 0; i <= posts; i++) {
    const z = DOOR_Z + 0.06 + (i * (hallLen - 0.12)) / posts;
    box(0.035, 1.0, 0.035, metal, railX, 0.5, z);
  }
  const topRail = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, hallLen, 10), metal);
  topRail.rotation.x = Math.PI / 2;
  topRail.position.set(railX, 1.0, midZ);
  g.add(topRail);
  for (const y of [0.55, 0.12]) box(0.015, 0.02, hallLen, metal, railX, y, midZ);
  // 난간에 붙은 찢어진 테이프·녹 자국
  box(0.06, 0.06, 0.06, new THREE.MeshStandardMaterial({ color: 0x3f3a2c, roughness: 0.95 }), railX, 1.0, DOOR_Z + 2.6);

  // 철망 씌운 전구 (복도 가운데 위)
  const bulbMat = new THREE.MeshStandardMaterial({ color: 0x3a2a10, emissive: 0xffb060, emissiveIntensity: 3 });
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.035, 10, 8), bulbMat);
  bulb.position.set(-0.45, 2.72, midZ + 0.4);
  g.add(bulb);
  const cage = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 6), new THREE.MeshStandardMaterial({ color: 0x222222, wireframe: true }));
  cage.position.copy(bulb.position);
  g.add(cage);
  const warm = new THREE.PointLight(0xffa860, 7, 4.5, 1.6);
  warm.position.copy(bulb.position).add(V(0.1, -0.1, 0));
  g.add(warm);

  // 난간 너머 먼 벽의 푸른 클럽 불빛 (번쩍번쩍만 — 1층은 보이지 않는다)
  const strips = [];
  for (let i = 0; i < 26; i++) {
    const w = 0.05 + rnd() * 0.16;
    const h = 0.4 + rnd() * 2.0;
    const mat = new THREE.MeshBasicMaterial({ color: 0x3a6cff, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
    m.position.set(farX - 0.02, -2.4 + rnd() * 5.5, DOOR_Z + 0.3 + rnd() * (hallLen - 0.6));
    m.rotation.y = -Math.PI / 2;
    g.add(m);
    strips.push({ m, ph: rnd() * 8, grp: i % 3 });
  }
  // 벽에 번지는 큰 빛 얼룩
  const glowTex = softDot();
  const glows = [];
  for (let i = 0; i < 4; i++) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 2.6), new THREE.MeshBasicMaterial({ map: glowTex, color: 0x2050ff, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
    m.position.set(farX - 0.05, -1.2 + rnd() * 3, DOOR_Z + 0.6 + i * (hallLen / 4));
    m.rotation.y = -Math.PI / 2;
    g.add(m);
    glows.push({ m, ph: i * 1.7 });
  }
  const blue1 = new THREE.PointLight(0x2a5cff, 0, 6.5, 1.4);
  blue1.position.set(2.2, 0.6, DOOR_Z + 1.4);
  const blue2 = new THREE.PointLight(0x3a40ff, 0, 6.5, 1.4);
  blue2.position.set(2.2, 1.2, DOOR_Z + 3.0);
  g.add(blue1, blue2);

  // ── 담배 피우는 사람 ──
  const smoker = makeSmoker();
  smoker.group.position.copy(HALL.smoker);
  g.add(smoker.group);

  // ── 화장실 ──
  const bw = bathHalfW;
  const bLen = bathEnd - bathZ;
  const bMid = (bathEnd + bathZ) / 2;
  const tiles = new THREE.MeshStandardMaterial({ map: tileTex([4, 4]), roughness: 0.55, side });
  const tilesEnd = new THREE.MeshStandardMaterial({ map: tileTex([3.5, 4]), roughness: 0.55, side });
  const bFloor = new THREE.MeshStandardMaterial({ map: floorTileTex([4, 4]), roughness: 0.7 });
  plane(bLen, 2.6, tiles, -bw, 1.3, bMid, Math.PI / 2);
  plane(bLen, 2.6, tiles, bw, 1.3, bMid, -Math.PI / 2);
  plane(bw * 2, 2.6, tilesEnd, 0, 1.3, bathEnd, Math.PI);
  for (const sx of [-1, 1]) plane(bw - 0.5, 2.6, tilesEnd, sx * (0.5 + (bw - 0.5) / 2), 1.3, bathZ + 0.004);
  plane(1.0, 0.45, tilesEnd, 0, 2.375, bathZ + 0.004);
  plane(bw * 2, bLen, bFloor, 0, 0.001, bMid, 0, -Math.PI / 2);
  plane(bw * 2, bLen, new THREE.MeshStandardMaterial({ map: concreteTex('#3a3833', [2, 2]), roughness: 0.95, side }), 0, 2.6, bMid, 0, Math.PI / 2);
  // 형광등 (깜빡임)
  const tubeMat = new THREE.MeshStandardMaterial({ color: 0x9aa89a, emissive: 0xd8f2dc, emissiveIntensity: 2.4 });
  const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.9, 8), tubeMat);
  tube.rotation.x = Math.PI / 2;
  tube.position.set(0, 2.56, bMid + 0.1);
  g.add(tube);
  box(0.09, 0.03, 0.96, metal, 0, 2.585, bMid + 0.1);
  const fluo = new THREE.PointLight(0xd8f0d8, 8, 5.5, 1.5);
  fluo.position.set(0, 2.35, bMid + 0.1);
  g.add(fluo);
  // 세면대 + 금 간 거울 (왼쪽 벽)
  const porcelain = new THREE.MeshStandardMaterial(withGrit({ color: 0xb8b3a6, roughness: 0.35 }, 'paint'));
  const sinkZ = bathZ + 1.1;
  box(0.42, 0.14, 0.5, porcelain, -bw + 0.22, 0.82, sinkZ);
  box(0.3, 0.02, 0.36, new THREE.MeshStandardMaterial({ color: 0x2a2620, roughness: 0.6 }), -bw + 0.24, 0.885, sinkZ);
  box(0.1, 0.7, 0.1, porcelain, -bw + 0.12, 0.4, sinkZ);
  const faucet = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.12, 8), metal);
  faucet.position.set(-bw + 0.06, 0.95, sinkZ);
  faucet.rotation.z = -1.2;
  g.add(faucet);
  const mirror = plane(0.48, 0.62, new THREE.MeshStandardMaterial({ color: 0x1c2226, metalness: 0.9, roughness: 0.18 }), -bw + 0.008, 1.5, sinkZ, Math.PI / 2);
  box(0.02, 0.68, 0.54, metal, -bw + 0.004, 1.5, sinkZ);
  mirror.position.x += 0.008;
  for (const [a, l] of [[0.7, 0.42], [-0.5, 0.3], [1.9, 0.25], [2.6, 0.2]]) {
    const cr = new THREE.Mesh(new THREE.PlaneGeometry(l, 0.003), new THREE.MeshBasicMaterial({ color: 0xa8b0b0 }));
    cr.position.set(-bw + 0.02, 1.58, sinkZ - 0.05);
    cr.rotation.set(0, Math.PI / 2, a);
    cr.position.y += Math.sin(a) * l * 0.3;
    cr.position.z += Math.cos(a) * l * 0.3;
    g.add(cr);
  }
  // 칸막이 두 칸 (오른쪽) + 반쯤 열린 칸 문
  const stallMat = new THREE.MeshStandardMaterial(withGrit({ color: 0x3b3f36, roughness: 0.6 }, 'paint'));
  for (const z of [bathZ + 0.75, bathZ + 1.55]) box(0.72, 1.9, 0.03, stallMat, bw - 0.36, 1.05, z);
  box(0.03, 1.9, 0.7, stallMat, bw - 0.72, 1.05, bathZ + 1.98).rotation.y = 0.6;
  box(0.03, 1.9, 0.62, stallMat, bw - 0.72, 1.05, bathZ + 1.15);
  // 쓰레기통, 바닥 배수구, 물웅덩이
  const bin = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.13, 0.42, 12), metal);
  bin.position.set(-bw + 0.22, 0.21, bathZ + 0.45);
  g.add(bin);
  box(0.16, 0.004, 0.16, metal, 0.05, 0.003, bMid + 0.25);
  plane(0.6, 0.35, new THREE.MeshStandardMaterial({ color: 0x0c0c0c, metalness: 0.6, roughness: 0.08, transparent: true, opacity: 0.55 }), -0.3, 0.003, bMid - 0.1, 0, -Math.PI / 2);

  // 화장실 문 (복도 쪽으로 밀어 연다)
  const bathDoor = makeDoor();
  bathDoor.position.set(0, 0, bathZ);
  bathDoor.rotation.y = Math.PI;
  g.add(bathDoor);
  let knob = null;
  bathDoor.userData.hinge.traverse((o) => {
    if (!knob && o.isMesh && o.geometry.type === 'SphereGeometry') knob = o;
  });
  if (knob) {
    knob.material = knob.material.clone();
    knob.material.emissive = new THREE.Color(0xffd28a);
    knob.material.emissiveIntensity = 0;
  }

  scene.add(g);
  const lights = [warm, blue1, blue2, fluo];

  const st = { hint: 0 };
  const update = (t, dt, camPos) => {
    // 푸른 불빛: 박자처럼 번쩍(약 124BPM)과 느린 물결이 섞인다
    const beat = t * (124 / 60);
    const flash = (ph) => {
      const f = (beat + ph) % 1;
      return Math.exp(-f * 7);
    };
    const swell = 0.5 + 0.5 * Math.sin(t * 0.9);
    for (const s of strips) {
      const on = s.grp === Math.floor(beat / 2) % 3 ? 1 : 0.25;
      s.m.material.opacity = Math.min(1, (0.3 + flash(s.ph * 0.25) * 1.2 * on) * (0.6 + swell * 0.4));
    }
    for (const gl of glows) gl.m.material.opacity = (0.18 + flash(gl.ph * 0.1) * 0.6) * (0.6 + swell * 0.4);
    blue1.intensity = 3 + flash(0) * 26 * (0.6 + swell * 0.4);
    blue2.intensity = 2.5 + flash(0.5) * 22 * (0.6 + (1 - swell) * 0.4);
    // 화장실 형광등: 가끔 지직
    const flick = Math.sin(t * 37) > 0.97 || (Math.sin(t * 0.7) > 0.93 && Math.random() < 0.4);
    tubeMat.emissiveIntensity = flick ? 0.35 : 2.4;
    fluo.intensity = flick ? 1.2 : 8;
    warm.intensity = 7 * (0.92 + Math.sin(t * 13) * 0.04 + (Math.random() < 0.02 ? -0.5 : 0));
    // 문손잡이: 오래 안 누르면 은은하게 빛나 "여기"를 알려 준다
    if (knob) knob.material.emissiveIntensity = st.hint * (0.25 + 0.25 * Math.sin(t * 3));
    smoker.update(t, dt, camPos);
  };
  const dispose = () => {
    scene.remove(g);
    g.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
    });
  };
  return { group: g, bathDoor, lights, update, dispose, st };
}
