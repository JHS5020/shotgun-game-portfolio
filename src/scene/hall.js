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
/**
 * (55차) 테스트 모드 [🏢 복도 조정] 에서 바꾸는 값. front/right/bathR 은 바뀌면 복도를 다시 만든다, glow/bright 는 바로 적용.
 * 사용자가 맞춘 값을 받으면 기본값으로 굳히고 조정 막대는 없앤다.
 */
export const HALL_TUNE = {
  front: 9.6, // 게임 방 문 → 정면 먼 벽 거리 (54차 12m 에서 20% 줄임)
  right: 9.0, // 통로 → 맞은편(오른쪽) 벽 거리 (54차 11.5 에서 당김)
  bathR: 1.9, // 화장실 오른쪽 벽 (예전 0.88 — 시작 시점 바로 오른쪽이 벽이라 답답)
  glow: 1, // 아래층 푸른 불빛 세기 배율
  bright: false, // 모든 구조물이 보이게 환한 빛 (확인용)
};

export function buildHall(scene, DOOR_Z, opts = {}) {
  const clean = !!opts.clean;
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

  // ═════════ 4층 통로 ═════════ (50차: 폭 넓힘, 난간 살이 촘촘히 쭉, 난간 너머는 맞은편 4·3·2층까지만, 1층 불빛이 아래 오른쪽에서 벽에 번쩍)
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
  }, [3, LEN * 5]);
  const grateMat = new THREE.MeshStandardMaterial(withGrit({ map: grate, roughness: 0.6, metalness: 0.4, emissive: 0x1c1414, emissiveIntensity: 1 }, 'metal'));
  box(W + railX + 0.04, 0.06, LEN, grateMat, (railX + 0.02 - W) / 2, -0.03, midZ).castShadow = true; // (55차) 아래에서 올라온 빛을 바닥이 가린다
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
  // 왼쪽 벽 (55차: 54차의 화장실 앞 왼쪽 빈자리는 사용자가 말한 곳이 아니어서 되돌림)
  plane(LEN, 3.4, plaster, -W, 1.6, midZ, Math.PI / 2);
  box(0.5, 0.45, LEN, concrete, -W + 0.1, 3.05, midZ);
  // 화장실 앞 벽의 바깥(통로 쪽) 면: 통로와 같은 회벽 (문 구멍만 비움) — 넓어진 화장실 오른쪽 끝까지
  {
    const zf = bathZ - 0.006;
    plane(W - 0.5, 3.4, plaster, (-W - 0.5) / 2, 1.6, zf);
    plane(BR + 0.02 - 0.5, 3.4, plaster, (BR + 0.52) / 2, 1.6, zf);
    plane(1.0, 3.4 - 2.15 + 0.1, plaster, 0, (3.3 + 2.15) / 2, zf);
  }
  // 난간: 굵은 기둥 + 위·아래 가로대 + 촘촘한 세로 살(쭉 이어짐) + 아래 발판 띠
  const posts = Math.round(LEN / 1.5);
  const postMeshes = [];
  for (let i = 0; i <= posts; i++) postMeshes.push(box(0.045, 1.04, 0.045, metal, railX, 0.52, DOOR_Z + 0.03 + (i * (LEN - 0.06)) / posts));
  const rail = (x, y, r, len = LEN, z = midZ) => {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 8), metal);
    m.rotation.x = Math.PI / 2;
    m.position.set(x, y, z);
    g.add(m);
    return m;
  };
  const shadowers = []; // (55차) 아래에서 올라오는 빛에 그림자를 드리우는 것: 우리 난간·흡연자
  shadowers.push(rail(railX, 1.03, 0.024), rail(railX, 0.12, 0.014));
  box(0.012, 0.1, LEN, metal, railX, 0.05, midZ);
  const balusters = (x, y0, len, z0, gap = 0.12) => {
    const n = Math.floor(len / gap);
    const im = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.008, 0.008, 0.9, 5), metal, n);
    const mm = new THREE.Matrix4();
    for (let i = 0; i < n; i++) {
      mm.makeTranslation(x, y0 + 0.57, z0 - len / 2 + (i + 0.5) * gap);
      im.setMatrixAt(i, mm);
    }
    g.add(im);
    return im;
  };
  shadowers.push(balusters(railX, 0, LEN, midZ), ...postMeshes);
  // 난간 너머: 큰 빈 공간. 맞은편 벽에 붙은 4·3·2층 통로(난간·바닥 끝)만 보이고, 그 아래(1층 쪽)는 칠흑
  const FL = 3.6; // 층 높이
  const spanZ = bathZ + BD + 1 - FZ;
  const spanMid = (bathZ + BD + 1 + FZ) / 2;
  plane(farX * 2 + 6, spanZ, black, farX / 2, -2.6 * FL, spanMid, 0, -Math.PI / 2);
  plane(spanZ, 40, darkWall, farX, -2, spanMid, -Math.PI / 2);
  plane(farX * 2 + 6, spanZ, black, farX / 2, TOP, spanMid, 0, Math.PI / 2);
  // 정면 먼 벽 + 게임 방 앞(왼쪽) 막는 벽
  plane(farX + W + 0.4, 40, darkWall, (farX - W - 0.4) / 2, -2, FZ);
  plane(ROOM_BACK - FZ, 40, darkWall, -W - 0.4, -2, (ROOM_BACK + FZ) / 2, Math.PI / 2);
  const slab = new THREE.MeshStandardMaterial(withGrit({ color: 0x24201f, roughness: 0.9 }, 'wall'));
  const across = [];
  const railX2 = (x0, x1, y, r, z) => {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, x1 - x0, 8), metal);
    m.rotation.z = Math.PI / 2;
    m.position.set((x0 + x1) / 2, y, z);
    g.add(m);
    return m;
  };
  const balustersX = (x0, x1, y0, z, gap = 0.16) => {
    const n = Math.floor((x1 - x0) / gap);
    const im = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.008, 0.008, 0.9, 5), metal, n);
    const mm = new THREE.Matrix4();
    for (let i = 0; i < n; i++) {
      mm.makeTranslation(x0 + (i + 0.5) * gap, y0 + 0.57, z);
      im.setMatrixAt(i, mm);
    }
    g.add(im);
  };
  const FRONT_D = 1.15; // (51차 사용자) 정면 먼 벽(게임 방 벽)에도 붙은 통로 깊이
  for (const [k, lv] of [[0, 4], [1, 3], [2, 2]]) {
    const y = -k * FL;
    // (51차) 맞은편 통로가 게임 방 벽을 뚫고 지나가지 않게: 벽(DOOR_Z)에서 시작해 화장실 뒤까지
    const zA = FZ;
    const zB = bathZ + 4;
    const len = zB - zA;
    const z0 = (zA + zB) / 2;
    const ex = farX - 1.5; // 맞은편 통로 바깥 끝
    // (51차 사용자) 정면 먼 벽에도 통로 + 난간: 우리 통로 난간 바깥에서 맞은편 통로까지 ㄷ 자로 이어진다
    {
      // (54차) 정면 벽이 멀어졌으니 이 통로도 그 벽(FZ)에 붙는다 — 우리 바닥과 겹쳐 지지직하던 것도 사라짐
      const fx0 = -W - 0.4;
      box(ex - fx0, 0.28, FRONT_D, slab, (fx0 + ex) / 2, y - 0.14, FZ + FRONT_D / 2);
      const rz = FZ + FRONT_D;
      railX2(fx0, ex, y + 1.03, 0.022, rz);
      railX2(fx0, ex, y + 0.12, 0.014, rz);
      const np = Math.round((ex - fx0) / 1.5);
      for (let i = 0; i <= np; i++) box(0.04, 1.04, 0.04, metal, fx0 + (i * (ex - fx0)) / np, y + 0.52, rz);
      balustersX(fx0, ex, y, rz);
    }
    void lv;
    box(farX - ex, 0.28, len, slab, (farX + ex) / 2, y - 0.14, z0);
    rail(ex, y + 1.03, 0.022, len, z0);
    rail(ex, y + 0.12, 0.014, len, z0);
    const n = Math.round(len / 1.6);
    for (let i = 0; i <= n; i++) box(0.04, 1.04, 0.04, metal, ex, y + 0.52, z0 - len / 2 + (i * len) / n);
    balusters(ex, y, len, z0, 0.16);
    // (55차 사용자) 우리 통로 바로 아래층의 우리 쪽 통로·난간은 내 자리에서 절대 안 보임 → 없앰
    across.push(y);
  }
  // (51차 사용자) 대각선 끝(오른쪽 맞은편 벽과 정면 벽이 만나는 구석)에 뚫린 출입구 — (54차 사용자) 테두리·붉은 등 없이 구멍만, 안은 암흑
  {
    const dz = FZ + 1.6;
    const dw = 1.1, dh = 2.3;
    const hole = new THREE.Mesh(new THREE.BoxGeometry(0.9, dh, dw), new THREE.MeshBasicMaterial({ color: 0x000000 }));
    hole.position.set(farX + 0.42, dh / 2, dz);
    g.add(hole);
  }
  // 철골 트러스: 통로 위에서 먼 벽까지 가로지르는 보 + 사선 버팀
  const trussMat = new THREE.MeshStandardMaterial(withGrit({ color: 0x4a4342, metalness: 0.5, roughness: 0.55, emissive: 0x2a2026, emissiveIntensity: 1 }, 'metal'));
  for (let z = FZ + 1.2; z < bathZ + 1; z += 2.1) {
    const y0 = 3.4, y1 = 4.3;
    const x0 = z < DOOR_Z + 0.2 ? railX + 0.3 : -W + 0.3; // 게임 방 상자 위는 피한다
    beam(V(x0, y0, z), V(farX, y0, z), 0.07, trussMat);
    beam(V(x0, y1, z), V(farX, y1, z), 0.06, trussMat);
    for (let x = Math.ceil(x0 / 0.8) * 0.8; x < farX - 0.8; x += 0.8) beam(V(x, y0, z), V(x + 0.8, y1, z), 0.035, trussMat);
  }
  for (const x of [1.8, 4.6, 7.4, 10.2]) for (const y of [3.4, 4.3]) beam(V(x, y, FZ + 0.5), V(x, y, bathZ + 1.5), 0.06, trussMat);
  for (let z = FZ + 1.2; z < bathZ - 1; z += 2.1) beam(V(1.8, 3.4, z), V(1.8, 4.3, z + 2.1), 0.035, trussMat);
  // 문 쪽 벽 (게임 방 문): 붉은 벽돌 — 문 양옆·위를 빈틈없이 막는다 (방 안이 들여다보이던 구멍 수정)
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
  const brickPlane = (x0, x1, y0, y1, z) => {
    const t = brickTex.clone();
    t.needsUpdate = true;
    t.repeat.set((x1 - x0) / 1.1, (y1 - y0) / 1.1);
    t.offset.set(x0 / 1.1, y0 / 1.1); // (53차 사용자) 문 위·양옆 벽돌 줄이 어긋나던 것 — 무늬를 세상 좌표에 맞춤
    const m = new THREE.MeshStandardMaterial(withGrit({ map: t, roughness: 0.9, side }, 'wall'));
    plane(x1 - x0, y1 - y0, m, (x0 + x1) / 2, (y0 + y1) / 2, z);
  };
  // (55차 사용자) 게임 방 문 옆·위로 빈 곳이 보였다 → 게임 방은 바닥 아래부터 천장(어둠)까지 꽉 찬 벽돌 상자.
  //   앞면(문 있는 면) + 오른쪽 옆면(난간 너머로 보이는 면). 왼쪽은 통로 벽에서 정면 벽까지 막는 벽
  const RX = railX + 0.06;
  const YB = -3 * FL;
  brickPlane(-W - 0.4, -0.5, -0.06, TOP, DOOR_Z + 0.005);
  brickPlane(0.5, RX, -0.06, TOP, DOOR_Z + 0.005);
  brickPlane(-0.5, 0.5, 2.15, TOP, DOOR_Z + 0.005);
  plane(RX + W + 0.4, -0.06 - YB, darkWall, (RX - W - 0.4) / 2, (YB - 0.06) / 2, DOOR_Z + 0.005); // 우리 바닥 아래
  {
    const depth = DOOR_Z - ROOM_BACK;
    const t = brickTex.clone();
    t.needsUpdate = true;
    t.repeat.set(depth / 1.1, (TOP - YB) / 1.1);
    t.offset.set(ROOM_BACK / 1.1, YB / 1.1);
    const sideMat = new THREE.MeshStandardMaterial(withGrit({ map: t, roughness: 0.9, side }, 'wall'));
    plane(depth, TOP - YB, sideMat, RX, (TOP + YB) / 2, (DOOR_Z + ROOM_BACK) / 2, Math.PI / 2);
    plane(RX + W + 0.4, TOP - YB, darkWall, (RX - W - 0.4) / 2, (TOP + YB) / 2, ROOM_BACK);
  }
  // 난간 바깥쪽: 게임 방 벽은 어두운 콘크리트로 위아래 끝까지 (방 안이 보이지 않게)
  plane(farX + W + 1, 40, darkWall, (farX - W) / 2, -2, bathZ + BD + 0.5, Math.PI);

  // 조명: 통로 왼쪽 벽 위의 흐린 붉은 등, 문 위의 등
  const redLamp = new THREE.PointLight(0xff5a40, 6, 8, 1.3);
  redLamp.position.set(-0.3, 2.6, midZ + 1.8);
  const doorLamp = new THREE.PointLight(0xff7050, 6, 6, 1.4);
  doorLamp.position.set(0, 2.5, DOOR_Z + 0.6);
  const lampMesh = new THREE.Mesh(new THREE.SphereGeometry(0.04, 8, 6), new THREE.MeshStandardMaterial({ color: 0x331008, emissive: 0xff6a40, emissiveIntensity: 3 }));
  lampMesh.position.set(0, 2.4, DOOR_Z + 0.08);
  g.add(redLamp, doorLamp, lampMesh);
  // 1층 클럽 불빛: 아래 오른쪽(1층)에서 올라와 맞은편 벽에 비친 푸른 빛 — 아래(2층 언저리)일수록 세고 위로 갈수록 옅어진다
  const glowTex = softDot();
  const reflTex = canvasTex(32, 128, (c, w, h) => {
    const gr = c.createLinearGradient(0, h, 0, 0);
    gr.addColorStop(0, 'rgba(255,255,255,1)');
    gr.addColorStop(0.45, 'rgba(255,255,255,0.35)');
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = gr;
    c.fillRect(0, 0, w, h);
  });
  reflTex.wrapS = reflTex.wrapT = THREE.ClampToEdgeWrapping;
  // (55차 사용자) 뾰족한 세로 빛줄기 대신, 아래층(1층 무대)에서 올라온 빛이 공간 전체에 퍼진 느낌:
  //  ① 벽(맞은편·정면)에 크고 부드러운 빛 번짐 — 아래일수록 세다, 박자에 맞춰 군데군데 반짝
  //  ② 빈 공간 속 떠 있는 빛 안개(항상 나를 보는 흐린 덩어리) — 빛이 허공에 뿌려진 것처럼
  //  ③ 진짜 조명: 아래에서 위로 비추는 푸른 점 조명 + 그림자 드리우는 스포트라이트(난간 그림자가 왼쪽 벽·보에 비침)
  const BLUE = 0x2f5cff;
  const pools = [];
  const addPool = (x, y, z, ry, w, h, ph, color = BLUE) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: glowTex, color, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
    m.position.set(x, y, z);
    m.rotation.y = ry;
    g.add(m);
    pools.push({ m, ph, base: 0.25 + 0.75 * Math.max(0, Math.min(1, (0.5 - y) / (2.6 * FL))) });
  };
  // 맞은편 벽: 아래(1층 근처)는 넓고 진하게, 위로 갈수록 옅게
  for (let i = 0; i < 26; i++) {
    const y = -2.4 * FL + Math.pow(rnd(), 1.6) * 2.6 * FL;
    const sz = 4 + rnd() * 6;
    addPool(farX - 0.05 - rnd() * 0.02, y, FZ + 1 + rnd() * (bathZ + 2 - FZ), -Math.PI / 2, sz * (1 + rnd()), sz, rnd() * 8, rnd() < 0.8 ? BLUE : 0x6a3cff);
  }
  // 정면 먼 벽에도 같은 빛
  for (let i = 0; i < 12; i++) {
    const y = -2.4 * FL + Math.pow(rnd(), 1.6) * 2.6 * FL;
    const sz = 4 + rnd() * 5;
    addPool(-W + rnd() * (farX + W), y, FZ + 0.05 + rnd() * 0.02, 0, sz * (1 + rnd()), sz, rnd() * 8, rnd() < 0.8 ? BLUE : 0x6a3cff);
  }
  // 빈 공간 속 빛 안개 (스프라이트 — 어느 쪽에서 봐도 납작해 보이지 않음)
  const haze = [];
  for (let i = 0; i < 34; i++) {
    const mat = new THREE.SpriteMaterial({ map: glowTex, color: rnd() < 0.85 ? 0x2a50ff : 0x5a3aff, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
    const sp = new THREE.Sprite(mat);
    const y = -2.6 * FL + Math.pow(rnd(), 1.4) * 2.9 * FL;
    const sz = 3 + rnd() * 5;
    sp.scale.set(sz, sz * (1.2 + rnd() * 0.8), 1);
    sp.position.set(railX + 1.4 + rnd() * (farX - railX - 2.2), y, FZ + 1.2 + rnd() * (bathZ + 1 - FZ));
    g.add(sp);
    haze.push({ m: sp, ph: rnd() * 8, base: 0.35 + 0.65 * Math.max(0, Math.min(1, (0.5 - y) / (2.6 * FL))) });
  }
  // 우리 쪽 왼쪽 벽에 비스듬히 스치는 빛 (부드러운 번짐)
  const sweeps = [];
  for (let i = 0; i < 5; i++) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 2.8), new THREE.MeshBasicMaterial({ map: glowTex, color: 0x2a50ff, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
    m.position.set(-W + 0.01, 1.6, DOOR_Z + 0.9 + i * (LEN / 5));
    m.rotation.set(0, Math.PI / 2, 0.35);
    g.add(m);
    sweeps.push({ m, ph: i * 0.37 });
  }
  // 그림자 드리우는 빛: 아래층 오른쪽 아래에서 우리 통로 왼쪽 벽·보를 향해 — 난간 살 그림자가 벽에 줄무늬로 비친다.
  // 빛의 자리가 천천히 앞뒤로 움직여 그림자도 미끄러진다
  const shadowSpot = new THREE.SpotLight(0x3a62ff, 0, 24, 0.6, 0.55, 1.3);
  shadowSpot.castShadow = true;
  shadowSpot.shadow.mapSize.set(1024, 1024);
  shadowSpot.shadow.camera.near = 0.5;
  shadowSpot.shadow.camera.far = 22;
  shadowSpot.shadow.bias = -0.0008;
  // 자리 계산: 난간 살(높이 0.12~1.02, x=railX) 그림자가 왼쪽 벽(x=-W)의 눈높이(약 1.4~2.4m)에 떨어지게 빛은 난간 바깥 3m·바닥 1.6m 아래
  shadowSpot.position.set(railX + 3.0, -1.6, midZ);
  shadowSpot.target.position.set(-W, 1.9, midZ);
  g.add(shadowSpot, shadowSpot.target);
  for (const o of shadowers) o.castShadow = true;
  // (51차 사용자) 흡연자가 너무 안 보임 → 1층 무대에서 위로 쏘는 불빛이 난간의 그 사람에게도 닿아 번쩍번쩍 보이게
  const upLight = new THREE.SpotLight(0x4a6cff, 0, 9, 0.32, 0.5, 1.2);
  upLight.position.set(railX + 1.6, -3.2, DOOR_Z + 1.9);
  upLight.target.position.set(railX - 0.45, 1.15, DOOR_Z + 1.6);
  g.add(upLight, upLight.target);
  const blue1 = new THREE.PointLight(0x2a5cff, 0, 26, 1.0);
  blue1.position.set(farX - 1, -2.2 * FL, DOOR_Z + 2.5);
  const blue2 = new THREE.PointLight(0x3a40ff, 0, 26, 1.0);
  blue2.position.set(farX - 1.5, -2.2 * FL, DOOR_Z + 7.0);
  const blue4 = new THREE.PointLight(0x2a50ff, 0, 22, 1.0); // (55차) 정면 먼 벽도 아래에서 피어오르는 빛
  blue4.position.set(farX * 0.45, -2.2 * FL, FZ + 2.2);
  g.add(blue4);
  // (55차) 확인용 환한 빛 (테스트 [💡 복도 환하게])
  const brightL = new THREE.HemisphereLight(0xffffff, 0x8899aa, 0);
  g.add(brightL);
  const blue3 = new THREE.PointLight(0x3050ff, 0, 7, 1.4); // 우리 통로까지 은은히 올라오는 빛
  blue3.position.set(railX + 1.2, -1.2, midZ);
  g.add(blue1, blue2, blue3);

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

  // ═════════ 화장실 ═════════
  const bz0 = bathZ;
  const bz1 = bathZ + BD;
  const bmz = (bz0 + bz1) / 2;
  const bw = BR - BL;
  const bmx = (BR + BL) / 2;
  const wallMat = (wm, hm, u0 = 0) => new THREE.MeshStandardMaterial({ map: dirtyTileTex(wm, hm, u0), roughness: 0.62, side });
  plane(BD, BH, wallMat(BD, BH), BL, BH / 2, bmz, Math.PI / 2);
  plane(bw, BH, wallMat(bw, BH), bmx, BH / 2, bz1, Math.PI);
  // 앞 벽 (문 구멍 가운데 x=0)
  plane(-0.5 - BL, BH, wallMat(-0.5 - BL, BH), (BL - 0.5) / 2, BH / 2, bz0 + 0.004);
  plane(BR - 0.5, BH, wallMat(BR - 0.5, BH), (BR + 0.5) / 2, BH / 2, bz0 + 0.004);
  plane(1.0, BH - 2.15, wallMat(1.0, BH - 2.15), 0, (BH + 2.15) / 2, bz0 + 0.004);
  // 오른쪽: 어둡게 칠한 칸막이 벽
  plane(BD, BH, new THREE.MeshStandardMaterial({ map: scrawlTex(BD, BH), roughness: 0.7, side }), BR, BH / 2, bmz, -Math.PI / 2);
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
    const pill = new THREE.Group();
    pill.add(new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.085, 14), new THREE.MeshStandardMaterial({ color: 0x8a3a12, roughness: 0.25, transparent: true, opacity: 0.85 })));
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.031, 0.031, 0.026, 14), new THREE.MeshStandardMaterial({ color: 0xdcd6c8, roughness: 0.6 }));
    cap.position.y = 0.055;
    pill.add(cap);
    const lbl = new THREE.Mesh(new THREE.CylinderGeometry(0.0285, 0.0285, 0.05, 14, 1, true, -1.2, 2.4), new THREE.MeshStandardMaterial({ color: 0xd9d2c0, roughness: 0.9 }));
    pill.add(lbl);
    pill.position.set(BL + 0.5, 0.932, bz0 + 1.3); // (50차) 세면기와 겹치지 않게 세면대 앞쪽 끝으로
    g.add(pill);
    g.userData.pillBottle = pill;
    g.userData.devScreen = scrMat;
  }
  // (50차) 오래 방치된 화장실: 바닥 쓰레기·꽁초·찌그러진 캔·물웅덩이, 세면대 녹물 자국, 떨어진 타일 조각
  {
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
  const st = { shine: 1 };
  const update = (t, dt, camPos) => {
    const beat = t * (124 / 60);
    const flash = (ph) => Math.exp(-(((beat + ph) % 1) * 7));
    const swell = 0.5 + 0.5 * Math.sin(t * 0.9);
    // (55차) 푸른빛 조금 더 밝게(약 1.2배) + 테스트 배율. 반짝임은 군데군데(각자 박자 위상), 전체는 천천히 부풀었다 가라앉음
    const G = HALL_TUNE.glow;
    const grp = Math.floor(beat / 2) % 3;
    for (const gl of pools) {
      const on = Math.floor(gl.ph) % 3 === grp ? 1 : 0.35;
      gl.m.material.opacity = Math.min(1, gl.base * (0.22 + flash(gl.ph * 0.25) * 0.55 * on) * (0.65 + swell * 0.35) * 1.1 * G);
    }
    for (const hz of haze) {
      const on = Math.floor(hz.ph) % 3 === grp ? 1 : 0.4;
      hz.m.material.opacity = Math.min(0.5, hz.base * (0.035 + flash(hz.ph * 0.2) * 0.065 * on) * (0.6 + swell * 0.4) * 1.1 * G);
    }
    for (const sw of sweeps) sw.m.material.opacity = (0.04 + flash(sw.ph) * 0.24) * (0.5 + swell * 0.5) * 1.2 * G;
    blue1.intensity = (25 + flash(0) * 130 * (0.6 + swell * 0.4)) * G;
    blue2.intensity = (22 + flash(0.5) * 115 * (0.6 + (1 - swell) * 0.4)) * G;
    blue4.intensity = (20 + flash(0.75) * 110 * (0.6 + swell * 0.4)) * G;
    blue3.intensity = (1.8 + flash(0.25) * 11) * G;
    upLight.intensity = clean ? 0 : (3.6 + flash(0) * 66 * (0.7 + swell * 0.3)) * G;
    shadowSpot.intensity = (40 + flash(0.1) * 160 * (0.6 + swell * 0.4)) * G;
    shadowSpot.position.z = midZ + Math.sin(t * 0.23) * 3.2;
    shadowSpot.position.x = railX + 3.0 + Math.sin(t * 0.17 + 1) * 0.5;
    shadowSpot.target.position.z = shadowSpot.position.z * 0.6 + midZ * 0.4;
    brightL.intensity = HALL_TUNE.bright ? 2.2 : 0;
    const flick = Math.sin(t * 37) > 0.97 || (Math.sin(t * 0.7) > 0.93 && Math.random() < 0.4);
    tubeMat.emissiveIntensity = flick ? 0.35 : 2.2;
    fluo.intensity = flick ? 1.2 : 7;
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
