// 아주 작은 애니메이션 도구. animate()는 끝나면 resolve 되는 Promise를 돌려준다.
import * as THREE from 'three';

export const SPEED = { value: 1 }; // 속도 버튼(1x, 1.5x, 2x)
// (2026-11-14 사용자) 테스트 모드 [⏸ 정지]: 켜면 모든 연출 시계가 멈춘다 (애니메이션·대기 모두). 끄면 멈춘 자리에서 이어서
export const PAUSE = { on: false };
let vnow = 0; // 멈춘 동안은 흐르지 않는 연출 시계 (ms)
let lastReal = null;
export const animNow = () => vnow;

const tasks = new Set();
// 테스트 모드 [초기화]: 진행 중인 모든 연출을 그 자리에서 멈춘다.
// 멈춘 애니메이션/대기는 영원히 끝나지 않으므로, 그것을 기다리던 연출 코드도 거기서 멈춘다.
let epoch = 0;
export const getEpoch = () => epoch;
export function cancelAll() {
  epoch++;
  tasks.clear();
}

export const ease = {
  linear: (t) => t,
  inOut: (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2),
  out: (t) => 1 - Math.pow(1 - t, 3),
  // 딜러 손: 출발은 빠르고 도착할 때쯤 느려짐
  glove: (t) => 1 - Math.pow(1 - t, 2.2),
  in: (t) => t * t * t,
  back: (t) => {
    const c1 = 1.70158;
    const c3 = c1 + 1;
    return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
  },
};

export function animate(ms, fn, easing = ease.inOut) {
  return new Promise((resolve) => {
    const dur = Math.max(1, ms / SPEED.value);
    let start = null;
    const my = epoch;
    const task = (now) => {
      if (my !== epoch) return tasks.delete(task);
      if (start === null) start = now; // now = 연출 시계 (멈춘 동안은 그대로)
      const t = Math.min(1, (now - start) / dur);
      fn(easing(t), t);
      if (t >= 1) {
        tasks.delete(task);
        resolve();
      }
    };
    tasks.add(task);
  });
}

/** 매 프레임 stage 가 호출 */
export function tick(now) {
  if (lastReal !== null && !PAUSE.on) vnow += Math.min(100, now - lastReal); // 탭을 오래 비웠다 와도 한꺼번에 건너뛰지 않게
  lastReal = now;
  for (const t of [...tasks]) t(vnow);
}

/** ms 만큼 기다린다 (연출 시계 기준 — 정지하면 같이 멈춘다) */
export const wait = (ms) =>
  new Promise((r) => {
    const my = epoch;
    const dur = ms / SPEED.value;
    let start = null;
    const task = (now) => {
      if (my !== epoch) return tasks.delete(task);
      if (start === null) start = now;
      if (now - start >= dur) {
        tasks.delete(task);
        r();
      }
    };
    tasks.add(task);
  });

/** 위치/회전/크기를 부드럽게 이동 */
export function moveTo(obj, { pos, quat, rot, scale }, ms, easing = ease.inOut) {
  const p0 = obj.position.clone();
  const q0 = obj.quaternion.clone();
  const s0 = obj.scale.clone();
  const q1 = quat ?? (rot ? new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot)) : null);
  const s1 =
    scale === undefined ? null : typeof scale === 'number' ? new THREE.Vector3(scale, scale, scale) : scale;
  // 손(딜러 장갑)처럼 userData.arc 가 있는 물체는 직선이 아니라 위로 살짝 볼록한 곡선으로 움직이고,
  // 손목은 이동보다 조금 먼저 돌아간다 (사람 손처럼). 아주 짧은 움직임(펀치 등)은 그대로 직선
  const arc = obj.userData?.arc && pos && ms >= 150 ? Math.min(obj.userData.arc, p0.distanceTo(pos) * 0.3) : 0;
  const lead = 1; // (33차 사용자) 손목이 먼저 다 돌아가 있지 않게 — 회전은 이동과 같이 끝난다
  // (2026-11-15 사용자) 딜러 손은 출발할 때 빠르고 도착할 때쯤 느려진다
  if (obj.userData?.isGlove && easing === ease.inOut) easing = ease.glove;
  return animate(
    ms,
    (k, t) => {
      if (pos) {
        obj.position.lerpVectors(p0, pos, k);
        if (arc) obj.position.y += Math.sin(Math.PI * t) * arc;
      }
      if (q1) obj.quaternion.slerpQuaternions(q0, q1, Math.min(1, Math.max(0, k * lead)));
      if (s1) obj.scale.lerpVectors(s0, s1, k);
    },
    easing,
  );
}

/** from 위치에서 총구(-z 방향)가 target 을 향하게 하는 회전 */
export function aimQuat(from, target) {
  const o = new THREE.Object3D();
  o.position.copy(from);
  o.lookAt(from.clone().multiplyScalar(2).sub(target));
  return o.quaternion.clone();
}
