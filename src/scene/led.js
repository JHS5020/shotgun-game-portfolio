// 전광판 (52차 사용자: 완전히 새것 같은 화면 → 오래 써서 헤진 낡은 액정으로)
// 참고 GIF 처럼: 어둡고 고르지 않은 바탕에 바랜 연두빛 글자, 글자·번개는 해상도가 낮아 살짝 계단진 모양,
// 화면 위엔 때·얼룩·긁힘·눌어붙은 잔상·죽은 점, 가장자리는 어둡게.
//   ┌────────┬───────┬────────┐
//   │ DEALER │ ROUND │    YOU │   ← 가운데 = 라운드
//   ├────────┴───┬───┴────────┤
//   │ ⚡⚡⚡       │       ⚡⚡⚡ │   ← 왼쪽 딜러 목숨(왼쪽 끝부터), 오른쪽 내 목숨(오른쪽 끝부터)
//   └────────────┴────────────┘
import * as THREE from 'three';

const W = 768;
const H = 336;
const LOW = 3; // 그림을 1/3 해상도로 그린 뒤 키운다 (낡은 액정의 굵은 화소)
const INK = '#c9eb9c'; // 바랜 연두빛
const INK_DIM = 'rgba(150,190,110,0.16)';
const FONT = '"Lucida Console", "Consolas", "Courier New", monospace';

function rnd(a = 0, b = 1) {
  return a + Math.random() * (b - a);
}

export class Led {
  constructor() {
    this.canvas = document.createElement('canvas');
    this.canvas.width = W;
    this.canvas.height = H;
    this.ctx = this.canvas.getContext('2d');
    this.low = document.createElement('canvas');
    this.low.width = W / LOW;
    this.low.height = H / LOW;
    this.lctx = this.low.getContext('2d');
    this.grime = this._makeGrime();
    this.base = this._makeBase();
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.anisotropy = 8;
    this.draw({ round: 1, hp: { player: 0, dealer: 0 }, maxHp: 0 });
  }

  /** 바탕: 고르지 않은 뒷불빛(가운데 왼쪽이 조금 밝고 구석은 어두움) */
  _makeBase() {
    const cv = document.createElement('canvas');
    cv.width = W;
    cv.height = H;
    const c = cv.getContext('2d');
    c.fillStyle = '#0a0d09';
    c.fillRect(0, 0, W, H);
    const g = c.createRadialGradient(W * 0.42, H * 0.45, 10, W * 0.45, H * 0.5, W * 0.6);
    g.addColorStop(0, 'rgba(60,78,44,0.55)');
    g.addColorStop(0.6, 'rgba(30,40,24,0.35)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = g;
    c.fillRect(0, 0, W, H);
    // 뒷불빛 얼룩 (번진 띠)
    for (let i = 0; i < 6; i++) {
      const x = rnd(0, W), y = rnd(0, H), r = rnd(60, 180);
      const gg = c.createRadialGradient(x, y, 0, x, y, r);
      gg.addColorStop(0, `rgba(${rnd() < 0.5 ? '70,84,40' : '20,24,14'},${rnd(0.15, 0.35)})`);
      gg.addColorStop(1, 'rgba(0,0,0,0)');
      c.fillStyle = gg;
      c.fillRect(0, 0, W, H);
    }
    // 눌어붙은 잔상 (예전에 오래 떠 있던 글자·선이 희미하게)
    c.globalAlpha = 0.07;
    c.fillStyle = INK;
    c.font = `52px ${FONT}`;
    c.fillText('8888', 300, 130);
    c.fillText('-- --', 70, 270);
    c.globalAlpha = 1;
    return cv;
  }

  /** 화면 위의 때: 손때 얼룩, 긁힘, 먼지, 죽은 점, 가장자리 그늘, 가로 주사선 */
  _makeGrime() {
    const cv = document.createElement('canvas');
    cv.width = W;
    cv.height = H;
    const c = cv.getContext('2d');
    for (let i = 0; i < 18; i++) {
      const x = rnd(0, W), y = rnd(0, H), r = rnd(20, 90);
      const g = c.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, `rgba(${rnd() < 0.5 ? '40,34,22' : '0,0,0'},${rnd(0.15, 0.4)})`);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      c.fillStyle = g;
      c.fillRect(x - r, y - r, r * 2, r * 2);
    }
    // 긁힘 (가는 흰 선, 살짝 휘어짐)
    for (let i = 0; i < 22; i++) {
      c.strokeStyle = `rgba(210,220,190,${rnd(0.05, 0.18)})`;
      c.lineWidth = rnd(0.6, 1.4);
      c.beginPath();
      const x = rnd(0, W), y = rnd(0, H), a = rnd(0, Math.PI), l = rnd(30, 160);
      c.moveTo(x, y);
      c.quadraticCurveTo(x + Math.cos(a) * l * 0.5 + rnd(-8, 8), y + Math.sin(a) * l * 0.5 + rnd(-8, 8), x + Math.cos(a) * l, y + Math.sin(a) * l);
      c.stroke();
    }
    // 먼지
    for (let i = 0; i < 500; i++) {
      c.fillStyle = rnd() < 0.7 ? `rgba(0,0,0,${rnd(0.2, 0.6)})` : `rgba(200,200,170,${rnd(0.05, 0.2)})`;
      c.fillRect(rnd(0, W), rnd(0, H), rnd(1, 3), rnd(1, 2.5));
    }
    // 죽은 화소 (굵은 화소 크기)
    for (let i = 0; i < 9; i++) {
      c.fillStyle = rnd() < 0.7 ? '#020302' : 'rgba(201,235,156,0.5)';
      c.fillRect(Math.floor(rnd(0, W / LOW)) * LOW, Math.floor(rnd(0, H / LOW)) * LOW, LOW, LOW);
    }
    // 죽은 세로줄 하나 (희미)
    c.fillStyle = 'rgba(0,0,0,0.35)';
    c.fillRect(Math.floor(rnd(0.6, 0.9) * W / LOW) * LOW, 0, LOW, H);
    // 주사선
    c.fillStyle = 'rgba(0,0,0,0.22)';
    for (let y = 0; y < H; y += LOW) c.fillRect(0, y + LOW - 1, W, 1);
    // 가장자리 그늘
    const vg = c.createRadialGradient(W / 2, H / 2, H * 0.25, W / 2, H / 2, W * 0.6);
    vg.addColorStop(0, 'rgba(0,0,0,0)');
    vg.addColorStop(1, 'rgba(0,0,0,0.75)');
    c.fillStyle = vg;
    c.fillRect(0, 0, W, H);
    return cv;
  }

  /** 상태 전체를 다시 그린다. blink = {side, index} 이면 그 번개만 on 값대로 켜거나 끈다 (hp 와 상관없이) */
  draw(args) {
    this._last = args;
    const { round, hp, maxHp, blink = null, on = true } = args;
    const l = this.lctx;
    l.setTransform(1, 0, 0, 1, 0, 0);
    l.clearRect(0, 0, W / LOW, H / LOW);
    l.setTransform(1 / LOW, 0, 0, 1 / LOW, 0, 0); // 아래 좌표는 원래 크기 기준
    l.lineCap = 'square';
    l.lineJoin = 'miter';

    // 칸 나누는 선 (바랜 선)
    l.strokeStyle = 'rgba(160,200,120,0.45)';
    l.lineWidth = 4;
    l.beginPath();
    l.rect(14, 14, W - 28, H - 28);
    l.moveTo(14, 164);
    l.lineTo(W - 14, 164);
    l.moveTo(300, 14);
    l.lineTo(300, 164);
    l.moveTo(468, 14);
    l.lineTo(468, 164);
    l.moveTo(W / 2, 164);
    l.lineTo(W / 2, H - 14);
    l.stroke();

    // 글자
    l.fillStyle = INK;
    l.textBaseline = 'middle';
    l.font = `54px ${FONT}`;
    l.textAlign = 'left';
    l.fillText('DEALER', 36, 92);
    l.textAlign = 'right';
    l.fillText('YOU', W - 36, 92);
    l.textAlign = 'center';
    l.font = `26px ${FONT}`;
    l.fillText('ROUND', 384, 50);
    l.font = `66px ${FONT}`;
    l.fillText(String(round), 384, 112);

    // 목숨 번개: 양쪽 끝으로 몬다 (딜러 = 왼쪽 끝부터, 나 = 오른쪽 끝부터, 한쪽 최대 6개). 꺼진 목숨은 그리지 않는다
    const GAP = 56;
    for (const side of ['dealer', 'player']) {
      for (let i = 0; i < maxHp; i++) {
        const lit = blink && blink.side === side && blink.index === i ? on : i < hp[side];
        // (50차) 3라운드(목숨 6): 양쪽 끝 2개는 잡음 낀 번개 — 여기부터는 회복이 안 된다는 암시
        const cx = side === 'dealer' ? 54 + i * GAP : W - 54 - i * GAP;
        if (lit) maxHp >= 6 && i < 2 ? this._noisyBolt(cx, 250) : this._bolt(cx, 250);
      }
    }

    // 합치기: 바탕 → 굵은 화소로 키운 글자(살짝 번짐) → 때
    const c = this.ctx;
    c.globalAlpha = 1;
    c.drawImage(this.base, 0, 0);
    c.imageSmoothingEnabled = false;
    // 아주 옅은 번짐 (낡은 액정의 글자 테두리가 흐릿함)
    c.globalAlpha = 0.35;
    c.filter = 'blur(3px)';
    c.drawImage(this.low, 0, 0, W, H);
    c.filter = 'none';
    // 밝기가 고르지 않게 살짝 떨림
    c.globalAlpha = 0.86 + Math.random() * 0.08;
    c.drawImage(this.low, 0, 0, W, H);
    c.globalAlpha = 1;
    c.imageSmoothingEnabled = true;
    c.drawImage(this.grime, 0, 0);
    this.texture.needsUpdate = true;
  }

  _boltPath(l, cx, cy, j = () => 0, shift = 0) {
    const s = 4.4;
    const pts = [[1, -7], [-3, 1], [0, 1], [-1, 7], [3, -1], [0, -1]];
    l.beginPath();
    pts.forEach(([x, y], k) => {
      const px = cx + shift + x * s + j();
      const py = cy + y * s + j();
      k ? l.lineTo(px, py) : l.moveTo(px, py);
    });
    l.closePath();
  }
  _bolt(cx, cy) {
    const l = this.lctx;
    this._boltPath(l, cx, cy);
    l.fillStyle = INK;
    l.fill();
  }

  /** (50차) 잡음 낀 번개: 꼭짓점이 매번 조금씩 튀고, 군데군데 빠지고, 주변에 잡음 점·가로 줄이 깜빡인다 */
  _noisyBolt(cx, cy) {
    const l = this.lctx;
    const s = 4.4;
    const j = () => (Math.random() - 0.5) * s;
    const shift = Math.random() < 0.25 ? (Math.random() - 0.5) * 14 : 0;
    l.save();
    l.globalAlpha = Math.random() < 0.15 ? 0.35 : 0.7 + Math.random() * 0.3;
    this._boltPath(l, cx, cy, j, shift);
    l.fillStyle = INK;
    l.fill();
    // 빠진 조각
    l.globalCompositeOperation = 'destination-out';
    for (let k = 0; k < 3; k++) l.fillRect(cx - 20, cy - 30 + Math.random() * 60, 40, 3 + Math.random() * 5);
    l.globalCompositeOperation = 'source-over';
    l.fillStyle = INK;
    for (let k = 0; k < 22; k++) {
      l.globalAlpha = Math.random() * 0.8;
      l.fillRect(cx - 22 + Math.random() * 44, cy - 34 + Math.random() * 68, 3, 3);
    }
    if (Math.random() < 0.5) {
      l.globalAlpha = 0.25 + Math.random() * 0.4;
      l.fillRect(cx - 26, cy - 30 + Math.random() * 60, 52, 3);
    }
    l.restore();
    void INK_DIM;
  }
  /** 잡음 번개가 있으면 매 순간 조금씩 다시 그린다 (stage 가 매 프레임 부름, 약 15번/초) */
  tick(t) {
    const a = this._last;
    if (!a || !(a.maxHp >= 6)) return;
    if (t - (this._tickT || 0) < 0.066) return;
    this._tickT = t;
    this.draw(a);
  }

  flush() {
    this.texture.needsUpdate = true;
  }
}
