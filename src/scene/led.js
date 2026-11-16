// 전광판: 새까만 화면에 초록 선으로 글자와 번개를 그린다 (도트가 아니라 부드러운 선, 약간 번지는 빛).
// 배치:
//   ┌──────┬────┬──────┐
//   │ 딜러 │ 1  │  나  │   ← 가운데 숫자 = 라운드
//   ├──────┴────┴──────┤
//   │ ⚡⚡⚡   │   ⚡⚡⚡ │   ← 왼쪽 딜러 목숨, 오른쪽 내 목숨
//   └─────────┴─────────┘
import * as THREE from 'three';

const W = 768;
const H = 336;
const FONT = 'bold 100px "Malgun Gothic", "Apple SD Gothic Neo", "Noto Sans KR", sans-serif';
const BRIGHT = '#6dff8a';
const DIM = '#16452150';
const GLOW = '#3dff60';

export class Led {
  constructor() {
    this.canvas = document.createElement('canvas');
    this.canvas.width = W;
    this.canvas.height = H;
    this.ctx = this.canvas.getContext('2d');
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.anisotropy = 8;
    this.draw({ round: 1, hp: { player: 0, dealer: 0 }, maxHp: 0 });
  }

  /** 상태 전체를 다시 그린다. blink = {side, index} 이면 그 번개만 on 값대로 켜거나 끈다 (hp 와 상관없이) */
  draw({ round, hp, maxHp, blink = null, on = true }) {
    const c = this.ctx;
    c.fillStyle = '#010302';
    c.fillRect(0, 0, W, H);
    c.lineCap = 'round';
    c.lineJoin = 'round';

    // 칸 나누는 가는 선
    c.strokeStyle = '#1e6a30';
    c.lineWidth = 3;
    c.shadowColor = GLOW;
    c.shadowBlur = 8;
    c.beginPath();
    c.rect(10, 10, W - 20, H - 20);
    c.moveTo(10, 168);
    c.lineTo(W - 10, 168);
    c.moveTo(296, 10);
    c.lineTo(296, 168);
    c.moveTo(472, 10);
    c.lineTo(472, 168);
    c.moveTo(W / 2, 168);
    c.lineTo(W / 2, H - 10);
    c.stroke();

    // 글자 (속은 어둡게, 테두리는 밝은 초록 선)
    c.font = FONT;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.lineWidth = 3.5;
    c.strokeStyle = BRIGHT;
    c.fillStyle = 'rgba(40,160,70,0.28)';
    c.shadowBlur = 14;
    for (const [text, x] of [['딜러', 153], ['나', 619], [String(round), 384]]) {
      c.fillText(text, x, 92);
      c.strokeText(text, x, 92);
    }

    // 목숨 번개
    // (43차 사용자) 가운데 정렬이 아니라 양쪽 끝으로 몬다: 딜러 목숨은 왼쪽 끝부터, 내 목숨은 오른쪽 끝부터 (한쪽 최대 6개)
    const GAP = 56;
    for (const side of ['dealer', 'player']) {
      for (let i = 0; i < maxHp; i++) {
        const lit = blink && blink.side === side && blink.index === i ? on : i < hp[side];
        // (44차 사용자) 꺼진 목숨은 테두리도 남기지 않는다
        if (lit) this._bolt(side === 'dealer' ? 50 + i * GAP : W - 50 - i * GAP, 250, true);
      }
    }
    c.shadowBlur = 0;
    // (43차 디테일) 낡은 화면: 작은 영문 표지, 구석의 눈금, 가로 주사선, 가장자리 그늘, 죽은 점 몇 개
    c.font = 'bold 15px monospace';
    c.textAlign = 'left';
    c.fillStyle = '#2f9a48';
    c.fillText('DEALER', 22, 28);
    c.fillText('RND', 306, 28);
    c.textAlign = 'right';
    c.fillText('YOU', W - 22, 28);
    c.fillText('CH.A', W / 2 - 14, H - 24);
    c.textAlign = 'left';
    c.fillText('CH.B', W / 2 + 14, H - 24);
    c.strokeStyle = '#1e6a30';
    c.lineWidth = 2;
    c.beginPath();
    for (let x = 30; x < W - 20; x += 24) {
      c.moveTo(x, 168);
      c.lineTo(x, x % 120 === 30 ? 180 : 174);
    }
    c.stroke();
    c.fillStyle = 'rgba(0,0,0,0.3)';
    for (let y = 0; y < H; y += 4) c.fillRect(0, y, W, 1.4);
    const vg = c.createRadialGradient(W / 2, H / 2, H * 0.3, W / 2, H / 2, W * 0.62);
    vg.addColorStop(0, 'rgba(0,0,0,0)');
    vg.addColorStop(1, 'rgba(0,0,0,0.5)');
    c.fillStyle = vg;
    c.fillRect(0, 0, W, H);
    c.fillStyle = '#010302';
    for (const [x, y] of [[214, 118], [530, 60], [641, 214], [97, 268], [402, 300]]) c.fillRect(x, y, 5, 3);
    this.texture.needsUpdate = true;
  }

  _bolt(cx, cy, lit) {
    const c = this.ctx;
    const s = 4.4;
    c.beginPath();
    c.moveTo(cx + 1 * s, cy - 7 * s);
    c.lineTo(cx - 3 * s, cy + 1 * s);
    c.lineTo(cx, cy + 1 * s);
    c.lineTo(cx - 1 * s, cy + 7 * s);
    c.lineTo(cx + 3 * s, cy - 1 * s);
    c.lineTo(cx, cy - 1 * s);
    c.closePath();
    c.lineWidth = lit ? 4 : 2.5;
    c.strokeStyle = lit ? BRIGHT : '#1b5a2a';
    c.shadowBlur = lit ? 16 : 0;
    c.fillStyle = lit ? 'rgba(80,255,120,0.55)' : 'rgba(0,0,0,0)';
    c.fill();
    c.stroke();
  }

  flush() {
    this.texture.needsUpdate = true;
  }
}
