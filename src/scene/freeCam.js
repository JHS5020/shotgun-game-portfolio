// 자유 카메라 (테스트 모드 전용): 게임 연출과 상관없이 카메라를 직접 움직여 시점 각도를 찾는다.
// W/A/S/D 이동, Space 위, C 아래, Shift 천천히, 마우스 드래그 = 시선 회전.
// 휴대폰: 화면 왼쪽 아래 원(stick) = 이동, ▲▼ 버튼 = 위아래(vert), 🐢 = 천천히(slowLock), 화면을 손가락으로 끌기 = 시선 회전.
// 켜져 있는 동안에도 게임은 그대로 돌아가고, 화면만 이 카메라로 본다.
import * as THREE from 'three';

const MOVE_KEYS = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'Space', 'KeyC', 'ShiftLeft', 'ShiftRight'];

export class FreeCam {
  constructor(stage) {
    this.stage = stage;
    this.active = false;
    this.pos = new THREE.Vector3();
    this.yaw = 0; // 0 = 딜러 쪽(-z)을 본다, + = 왼쪽으로 돈다
    this.pitch = 0; // + = 위를 본다
    this.keys = new Set();
    this.drag = null;
    this.speed = 0.6; // 초당 m
    this.slow = 0.15; // Shift 누르고 있을 때
    this._ray = new THREE.Raycaster();
    this._ray.layers.enableAll();
    this.stick = { x: 0, y: 0 }; // 휴대폰 이동 원: x + 오른쪽, y + 아래(= 뒤로)
    this.vert = 0; // 휴대폰 ▲(1) ▼(-1)
    this.slowLock = false; // 휴대폰 🐢

    window.addEventListener('keydown', (e) => this._key(e, true));
    window.addEventListener('keyup', (e) => this._key(e, false));
    window.addEventListener('blur', () => this.keys.clear());
    const cv = stage.canvas;
    cv.addEventListener('pointerdown', (e) => {
      if (!this.active) return;
      this.drag = { x: e.clientX, y: e.clientY, id: e.pointerId };
    });
    window.addEventListener('pointermove', (e) => {
      if (!this.active || !this.drag || e.pointerId !== this.drag.id) return;
      const dx = e.clientX - this.drag.x;
      const dy = e.clientY - this.drag.y;
      this.drag.x = e.clientX;
      this.drag.y = e.clientY;
      const sens = 0.0035 * (this._slow() ? 0.3 : 1);
      this.yaw -= dx * sens;
      this.pitch = THREE.MathUtils.clamp(this.pitch - dy * sens, -1.55, 1.55);
    });
    // 다른 손가락(이동 원 등)을 뗄 때 시선 끌기까지 끊기지 않게 같은 손가락만
    const end = (e) => {
      if (this.drag && e.pointerId === this.drag.id) this.drag = null;
    };
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);
  }

  _key(e, down) {
    if (!this.active) return;
    const tag = e.target?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    if (!MOVE_KEYS.includes(e.code)) return;
    // Space 가 방금 누른 버튼을 다시 누르거나 페이지를 스크롤하지 않게
    e.preventDefault();
    if (document.activeElement instanceof HTMLButtonElement) document.activeElement.blur();
    if (down) this.keys.add(e.code);
    else this.keys.delete(e.code);
  }

  /** 지금 게임 카메라 위치·방향에서 시작한다 */
  enable() {
    const cam = this.stage.camera;
    this.pos.copy(cam.position);
    const dir = cam.getWorldDirection(new THREE.Vector3());
    this.setDir(dir);
    this.keys.clear();
    this.active = true;
  }
  disable() {
    this.active = false;
    this.keys.clear();
    this.drag = null;
    this.stick = { x: 0, y: 0 };
    this.vert = 0;
  }
  _slow() {
    return this.slowLock || this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
  }

  setDir(dir) {
    dir = dir.clone().normalize();
    this.pitch = Math.asin(THREE.MathUtils.clamp(dir.y, -1, 1));
    this.yaw = Math.atan2(-dir.x, -dir.z);
  }
  /** {pos, look} 시점으로 바로 옮긴다 */
  jumpTo(view) {
    this.pos.copy(view.pos);
    this.setDir(view.look.clone().sub(view.pos));
  }
  dir() {
    const c = Math.cos(this.pitch);
    return new THREE.Vector3(-Math.sin(this.yaw) * c, Math.sin(this.pitch), -Math.cos(this.yaw) * c);
  }

  update(dt) {
    const k = this.keys;
    // (54차 사용자) 화장실·복도는 넓어서 테이블용 속도(0.6m/초)로는 답답하다 → 4배
    const big = this.stage.hall ? 4 : 1;
    const sp = (this._slow() ? this.slow : this.speed) * big * dt;
    const fw = new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw)); // 바닥과 나란한 앞
    const right = new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
    if (k.has('KeyW')) this.pos.addScaledVector(fw, sp);
    if (k.has('KeyS')) this.pos.addScaledVector(fw, -sp);
    if (k.has('KeyD')) this.pos.addScaledVector(right, sp);
    if (k.has('KeyA')) this.pos.addScaledVector(right, -sp);
    if (k.has('Space')) this.pos.y += sp;
    if (k.has('KeyC')) this.pos.y -= sp;
    // 휴대폰 이동 원 (가운데 조금은 무시) + ▲▼
    const { x, y } = this.stick;
    if (Math.hypot(x, y) > 0.12) {
      this.pos.addScaledVector(fw, -y * sp);
      this.pos.addScaledVector(right, x * sp);
    }
    if (this.vert) this.pos.y += this.vert * sp;
  }

  apply(camera) {
    camera.position.copy(this.pos);
    camera.rotation.set(this.pitch, this.yaw, 0, 'YXZ');
  }

  /**
   * 저장할 시점: pos = 카메라 위치, look = 화면 한가운데(십자선)가 가리키는 물체 위의 점.
   * 아무것도 안 걸리면 1m 앞.
   */
  currentView() {
    const dir = this.dir();
    this._ray.set(this.pos, dir);
    this._ray.far = 3;
    this._ray.camera = this.stage.camera; // (53차) 복도의 스프라이트(빛 번짐)에 닿아도 오류 나지 않게
    const hits = this._ray
      .intersectObjects(this.stage.scene.children, true)
      .filter((h) => h.object.isMesh && h.object.visible && h.object.material?.visible !== false && h.distance > 0.05);
    const d = hits.length ? hits[0].distance : 1;
    return { pos: this.pos.clone(), look: this.pos.clone().addScaledVector(dir, d) };
  }
}
