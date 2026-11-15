// 감독: 엔진 이벤트를 하나씩 받아 3D 연출 + 소리 + 자막으로 바꾼다.
// 플레이어는 손이 없다 — 물건이 시야 앞으로 떠 와서 쓰이고 버려진다.
// 딜러는 큰 얼굴(시선)과 흰 장갑 두 개로만 움직인다.
import * as THREE from 'three';
import { animate, moveTo, wait, ease } from './scene/anim.js';
import { TABLE_Y, makeShell } from './scene/models.js';
import { slotPos, RIM_TOP, HALF_W, RIM_W, NEAR_Z, TZ } from './scene/table.js';
import { CUFF_POINT, CUFF_VIEW, SAW_VIEW, GRIP_FIST } from './scene/stage.js';
import { ITEMS } from './engine/items.js';
import { TUNE } from './tune.js';

const T = TABLE_Y;
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const SHELL = { live: '실탄', blank: '공포탄' };
const UP = V(0, 1, 0);
const DEALER_HEART = V(0.06, 0.97, -0.8); // 딜러 심장 (얼굴 아래 어둠 속 몸통)
// (2026-11-15 사용자) 딜러가 아이템을 쥐는 곳: p = 아이템 자기 좌표(크기 1)에서 주먹 속이 오는 곳, a = 주먹을 꿰뚫는 축(엄지 쪽),
// pose = 손 모양, f = 장갑 기준 주먹 속 자리(굵은 물건은 손바닥을 더 띄움)
const DEALER_GRIP = {
  magnifier: { a: [0, 1, 0], p: [0, -0.042, 0] },
  saw: { a: [-1, 0, 0], p: [-0.1, -0.008, 0] },
  beer: { a: [0, 1, 0], p: [0, 0.035, 0], pose: 'grip', f: [0, -0.06, 0.05] },
  pill: { a: [1, 0, 0], p: [-0.026, 0.008, 0] },
  inverter: { a: [1, 0, 0], p: [-0.028, 0.006, 0] },
  cigarette: { a: [0, 1, 0], p: [0, 0.025, 0], pose: 'grip', f: [0, -0.05, 0.05] },
  phone: { a: [0, 1, 0], p: [0, 0.02, 0], pose: 'grip', f: [0, -0.045, 0.05] },
  adrenaline: { a: [0, 1, 0], p: [0, 0.02, 0] },
  cuffs: { a: [0, 0, 1], p: [0, 0, 0] },
  converter: { a: [0, 1, 0], p: [0, -0.03, 0] },
};
// 대포폰 자막용: position 1 = 두 번째 탄 (0 은 지금 약실의 탄)
const ORDINAL = ['첫 번째', '두 번째', '세 번째', '네 번째', '다섯 번째', '여섯 번째', '일곱 번째', '여덟 번째'];
const itemLabel = (id) => `${ITEMS[id].icon} ${ITEMS[id].name}`;
const shuffled = (arr) => {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
};

export class Director {
  constructor(stage, sound, hud) {
    this.stage = stage;
    this.sound = sound;
    this.hud = hud;
    stage.sfx = sound; // 펌프 철컥-착은 stage.pump 가 당기고 미는 순간에 맞춰 직접 낸다
    this.reset();
  }

  reset() {
    this.round = 1;
    this.hud.sayClear?.();
    this.maxHp = 3;
    this.hp = { player: 3, dealer: 3 };
    this.tally = null;
    this.active = null; // 지금 쓰이는 아이템 {side, item, mesh, glove}
    this.skipNext = new Set(); // 미리 연출한 이벤트 (아드레날린/변환기 앞부분)
    this.cuffMesh = { player: null, dealer: null };
    this.dead = false;
    this.stage.dealer.userData.setMood('smile'); // 새 게임: 실실 웃는 얼굴
    this.holds = this.holds ?? new Set();
    this._release = null; // (멈춰 있던 연출은 이어서 진행하지 않는다)
    this.fallen = false; // 실탄/알약으로 암전된 상태 (소생 연출 대기)
    this.fallenCaption = null;
    this.afterHit = null; // 맞은 뒤(소생 후)에 마저 할 총 내려놓기
    this.dealerGunAway = null; // 딜러가 자기를 쏴서 총과 함께 날아간 상태 (돌아와서 총을 내려놓는다)
    this.home = 'sit'; // 연출이 끝나면 돌아갈 시선: 내 차례 = base(테이블), 딜러 차례 = sit(딜러)
  }

  /** 테스트 [초기화]: 연출 상태를 지금 게임 상태에 맞춘다 (화면은 내 차례 기본 시점) */
  resetForTest(game, reload) {
    this.round = game.round;
    this.maxHp = game.maxHp ?? this.maxHp;
    this.hp = { ...game.hp };
    this.tally = reload && reload.live != null ? { live: reload.live, blank: reload.blank } : null;
    this.active = null;
    this.skipNext.clear();
    this.cuffMesh = { player: null, dealer: null };
    this.dead = false;
    this._release = null;
    this.fallen = false;
    this.fallenCaption = null;
    this.afterHit = null;
    this.dealerGunAway = null;
    this.home = 'base';
    this.drawLed();
  }

  /** 지금 차례에 맞는 시선으로 돌아간다 */
  async goHome(ms = 550) {
    const st = this.stage;
    if (st.followObj && st.followObj !== st.gun) st.follow(null);
    const v = st.view(this.home);
    if (st.camPos.distanceTo(v.pos) < 0.01 && st.camLook.distanceTo(v.look) < 0.01) return;
    await st.cameraTo(v, ms);
  }

  /** 개발용 정보창에 넘길 내용 */
  devInfo(game) {
    return {
      round: this.round,
      maxHp: this.maxHp,
      hp: { ...this.hp },
      tally: this.tally,
      total: game ? game.getPublicShellCount() : null,
      hints: game ? game.knownShells('player') : [],
    };
  }

  // ───────── LED 전광판 ─────────
  drawLed(blink = null, on = true) {
    this.stage.table.led.draw({ round: this.round, hp: this.hp, maxHp: this.maxHp, blink, on });
  }
  async blinkLed(side, index, times = 4) {
    for (let i = 0; i < times; i++) {
      this.drawLed({ side, index }, false);
      this.sound.beep();
      await wait(160);
      this.drawLed({ side, index }, true);
      await wait(160);
    }
    this.drawLed();
  }
  /** 몸을 앞으로 빼서 전광판을 보고 돌아온다 */
  async peekBoard(during) {
    const st = this.stage;
    await st.look('board', 700);
    await during?.();
    await wait(500);
    await this.goHome(650);
  }

  // ───────── 이벤트 재생 ─────────
  async play(e, game) {
    this.hud.log(e);
    const key = e.type + (e.item ?? '');
    if (this.skipNext.has(key)) {
      this.skipNext.delete(key);
      return;
    }
    const fn = this['on_' + e.type];
    if (fn) await fn.call(this, e, game);
  }

  async on_roundStart(e) {
    const st = this.stage;
    this.round = e.round;
    this.maxHp = e.maxHp;
    this.hp = { player: e.maxHp, dealer: e.maxHp };
    this.tally = null;
    this.drawLed();
    if (this.dead) {
      // 쓰러졌다가 정신을 차린다
      st.resetAll({ keepDealer: true });
      this.dead = false;
      this.sound.mute(false);
      this.sound.setMood('normal'); // 끊겼던 BGM 을 되살린다
      await st.fade(0, 1400);
    }
    this.home = 'sit';
    await st.look('sit', 600);
    if (st.dealerGone()) {
      this.sound.drone();
      await st.dealerReturn(1800, this.sound);
    }
    st.gazeAtPlayer();
    this.hud.title(`ROUND ${e.round}`);
    this.hud.caption(`${e.round}라운드 — 체력 ${e.maxHp}`, 'round');
    await this.peekBoard(() => this.blinkLed('player', -1, 2));
  }

  async on_reload(e) {
    const st = this.stage;
    const known = e.live !== null;
    this.tally = known ? { live: e.live, blank: e.blank } : null;
    st.clearStuck();
    for (const side of ['player', 'dealer']) this._removeCuffs(side);
    if (st.gun.userData.tip.visible === false) st.setCut(false);
    st.clearCutPiece();
    // 아이템 보급이 먼저: "딜러"/"나" 칸에서 상자가 올라와 빈 칸에 하나씩
    const gp = e.itemsGiven.player;
    const gd = e.itemsGiven.dealer;
    if (gp.length || gd.length) {
      await st.look('base', 550);
      this.sound.whirr();
      await st.supplyItems(e.itemsGiven, () => this.sound.insert());
      await wait(400);
    }
    // 그다음 탄 개수 공개
    // 탄 공개 막대: 1·2R = 빨간탄/파란탄을 섞어서, 3R = 회색 탄을 장전 개수만큼 (종류는 비공개)
    // (보여 주는 순서는 실제 장전 순서와 무관)
    const types = known ? shuffled([...Array(e.live).fill('live'), ...Array(e.blank).fill('blank')]) : Array(e.total).fill('unknown');
    // 탄 확인으로 확대되는 동안 지난 장전의 탄피를 치운다
    await Promise.all([st.look('strip', 850, ease.inOut), wait(150).then(() => st.clearShells(400))]);
    await st.table.flipStrip(types, {
      onWhirr: () => this.sound.whirr(),
      onClack: () => this.sound.clack(),
      // 1라운드에서만 딜러가 말로 설명한다 (참고 GIF). 그 뒤로는 탄 막대만 보고 판단
      hold: () => (this.round === 1 && known ? this.say(`실탄 ${e.live}발. 공포탄 ${e.blank}발.`, 1200).then(() => wait(700)) : wait(known ? 1900 : 1600)),
    });
    // 딜러가 총을 잡고 한 발씩 철컥철컥 장전
    st.gazeAt(st.gun.position);
    await st.look('sit', 600);
    await st.dealerGrabGun();
    await st.dealerMoveGun(['dealerReady'], 650, st.gripReady());
    await this._dealerLoad(e.total);
    // (2026-11-13 사용자) 장전 뒤 펌프는 당기지 않는다 — 다 넣으면 총은 바로 테이블로 내려가고, 그와 동시에 내 시선도 내 차례 화면으로
    st.gazeAtPlayer();
    await Promise.all([st.dealerDropGun(), this.goHome(650)]);
  }
  /** 딜러가 탄을 장전한다: 탄은 그리지 않고, 오른손으로 총 아래 장전구에 한 발씩 밀어 넣듯 착… 착… (조금 느긋하게) */
  async _dealerLoad(n) {
    const st = this.stage;
    // (2026-11-14 사용자) 장전하는 동안 총이 아니라 나를 본다 — "어떤 순서로 넣는지 너는 모른다"는 듯. 아래를 내려다보지 않는다
    st.gazeAtPlayer();
    // (2026-11-14 사용자 24차) 준비 자세로 쥔 그대로: 오른손은 방아쇠 쥔 손 모양 그대로 손잡이에 있고,
    // 약실에 밀어 넣듯 손목만 까딱까딱 (총도 아주 살짝 덜컥)
    const held = st.gloveFollow;
    const r0 = held?.r;
    if (r0?.q) {
      const ax = V(1, 0, 0);
      const tq = new THREE.Quaternion();
      for (let i = 0; i < n; i++) {
        this.sound.shellLoad();
        // (2026-11-15 사용자) 탄 넣는 속도 조금 더 빠르게 (200+90 → 160+60ms)
        await animate(
          160,
          (k) => {
            const a = Math.sin(k * Math.PI);
            tq.setFromAxisAngle(ax, -a * 0.32);
            st.gloveFollow = { l: held.l, r: { p: r0.p.clone().add(V(0, -a * 0.012, a * 0.01)), q: r0.q.clone().multiply(tq), hand: r0.hand } };
          },
          ease.inOut,
        );
        st.gunJolt(0.004);
        if (i < n - 1) await wait(60);
      }
      st.gloveFollow = held;
    } else {
      for (let i = 0; i < n; i++) {
        this.sound.shellLoad();
        await wait(260);
      }
    }
    // 마지막 탄을 넣으면 곧바로 총을 내려놓는다 (on_reload)
  }

  // ───────── 테스트 모드: 장면 고정 ─────────
  /** 테스트 패널에서 체크한 장면에서 연출을 멈춘다 ([▶ 계속]을 누르면 이어서 진행) */
  setHold(name, on) {
    if (on) this.holds.add(name);
    else this.holds.delete(name);
  }
  releaseHold() {
    this._release?.();
  }
  async _hold(name) {
    if (!this.holds.has(name)) return;
    this.hud.caption(`⏸ 고정 중 (${name}) — 테스트 패널의 [▶ 계속]`, 'system');
    await new Promise((r) => (this._release = r));
    this._release = null;
  }

  async on_turn(e) {
    this.stage.clearStuck();
    this.calmTurn = false;
    this.stage.nerve = 0;
    this.hud.caption(e.side === 'player' ? '나의 차례' : '딜러의 차례', 'turn');
    this.home = e.side === 'player' ? 'base' : 'sit';
    if (e.side === 'player') this.stage.gazeAtPlayer();
  }
  async on_extraTurn(e) {
    // (2026-11-13 사용자) 탄 결과를 글로 알려 주지 않는다
    await wait(300);
  }
  /** 수갑이 철컥철컥: 딜러는 두 손을 바깥으로 비틀었다 돌아오기를 times 번 / 내 쪽은 늘어진 고리가 흔들린다 */
  async _clink(side, times = 2) {
    const st = this.stage;
    const m = this.cuffMesh[side];
    const gl = st.dealer.userData.gloves;
    for (let i = 0; i < times; i++) {
      if (side === 'dealer') {
        // (2026-11-15 사용자) 손이 너무 빨라 소리도 빨랐다 → 찰칵… 찰칵… 천천히: 양옆으로 벌려 사슬이 팽팽해지는 순간 소리
        const rest = st.gloveRestPose();
        const x0 = { r: rest.r.pos.x, l: rest.l.pos.x };
        const z0 = { r: rest.r.rot.z, l: rest.l.rot.z };
        let clanked = false;
        await animate(
          420,
          (k) => {
            const a = Math.sin(k * Math.PI) * 0.5;
            if (!clanked && k > 0.4) {
              clanked = true;
              this.sound.clank();
            }
            gl.r.rotation.z = z0.r + a;
            gl.l.rotation.z = z0.l - a;
            gl.r.position.x = x0.r - a * 0.03;
            gl.l.position.x = x0.l + a * 0.03;
            if (m) m.rotation.z = Math.sin(k * Math.PI * 2) * 0.12;
          },
          ease.inOut,
        );
        if (i < times - 1) await wait(260);
      } else {
        this.sound.clank();
        // 내 손목의 수갑: 손목에 걸린 고리를 축으로, 위로 선 나머지 부분이 시계 방향으로 20도쯤 넘어갔다 돌아온다 (철컥)
        const P = st.playerCuffPoint();
        await animate(
          120,
          (k) => {
            if (!m) return;
            const ang = Math.PI / 2 - Math.sin(k * Math.PI) * 0.35;
            m.rotation.set(0, 0, ang);
            m.position.copy(this._cuffPos(P, ang, m.scale.x));
          },
          ease.linear,
        );
        await wait(25);
      }
      st.shake(side === 'dealer' ? 0.004 : 0.012);
    }
  }
  async on_skip(e) {
    const st = this.stage;
    this.hud.caption(e.side === 'player' ? '⛓️ 족쇄 때문에 내 차례를 건너뛴다' : '⛓️ 딜러는 족쇄에 묶여 움직일 수 없다', 'system');
    // 수갑이 걸린 쪽으로 시선을 옮겨 착착(철컥철컥) 한 번 더 보여 준다
    if (e.side === 'dealer') {
      st.gazeAt(CUFF_POINT);
      await st.cameraTo(CUFF_VIEW, 650);
      await this._clink('dealer', 2);
      await wait(700);
      st.gazeAtPlayer();
    } else {
      await st.cameraTo(st.playerCuffView(), 650);
      await this._clink('player', 2);
      await wait(700);
    }
    await this.goHome(650);
  }
  async on_uncuffed(e) {
    const st = this.stage;
    if (e.side === 'dealer') {
      // 철컥 한 번 → 두 번째에 수갑이 "뽀각" 열려 그대로 아래로 떨어진다 → 손은 천천히 원래대로
      st.gazeAt(CUFF_POINT);
      await st.cameraTo(CUFF_VIEW, 600);
      await this._clink('dealer', 1);
      await wait(250);
      await this._breakCuffs('dealer');
      this.hud.caption('딜러의 족쇄가 풀렸다', 'system');
      await wait(250);
      await st.glovesRest(950);
      st.gazeAtPlayer();
      await wait(400);
    } else {
      // 내 차례에 풀릴 때: 철컥 하면서 아래로 떨어지고 끝
      await st.cameraTo(st.playerCuffView(), 600);
      await this._breakCuffs('player');
      this.hud.caption('족쇄가 풀렸다', 'system');
      await wait(600);
    }
    await this.goHome(650);
  }
  /** 수갑 고리가 열리며 그대로 아래로 툭 떨어진다 */
  async _breakCuffs(side) {
    const st = this.stage;
    const m = this.cuffMesh[side];
    if (side === 'dealer') {
      st.dealerCuffed = false;
      this.sound.phoneSnap();
    }
    this.sound.clank();
    st.shake(0.01);
    if (!m) return;
    this.cuffMesh[side] = null;
    await animate(90, (k) => {
      m.userData.setOpen?.(0, k);
      m.userData.setOpen?.(1, k);
    });
    st.temps.delete(m);
    // 딜러 것은 그대로 아래로, 내 것은 테이블 위에서 풀려 왼쪽 밖으로 밀려 떨어진다
    const vel = side === 'player' ? V(-1.3, 0.5, 0.5) : V(0, -0.15, 0);
    st.particles.push({ mesh: m, vel, spin: side === 'player' ? 6 : 2, gravity: 1, life: 1.2, floorY: -10, baseScale: m.scale.x });
    await wait(250);
  }
  _removeCuffs(side, animated = false) {
    const m = this.cuffMesh[side];
    if (side === 'dealer' && this.stage.dealerCuffed) {
      this.stage.dealerCuffed = false;
      this.stage.glovesRest(animated ? 500 : 0);
      if (animated) this.stage.gazeAtPlayer();
    }
    if (!m) return;
    this.cuffMesh[side] = null;
    if (animated) {
      this.sound.clank();
      this.stage.toss(m, V(0, -0.3, 0), 4, 1.0);
    } else this.stage.remove(m);
  }

  // ───────── 발사 ─────────
  /** 플레이어가 총을 집어 든다 (main 에서 호출): 고개를 살짝 들고 머리를 뒤로 빼서 딜러가 조금 보인다 */
  async playerPickGun() {
    const st = this.stage;
    this.sound.whoosh();
    st.follow(st.gun, 1);
    // (사용자 GIF) 개머리판 쪽이 먼저 들리며 → 총구가 왼쪽으로 돌며 든 자세로 — 멈춤 없이 한 동작 (2026-11-13)
    const atRest = st.gun.position.distanceTo(st.gunPose('rest').pos) < 0.01;
    const lookP = st.look('gunHeld', 600);
    if (atRest) {
      const tilt = this._gk('pickTilt');
      const held = st.gunPose('held');
      const mid = { pos: tilt.pos.clone().lerp(held.pos, 0.5).add(V(0, 0.05, 0)), quat: tilt.quat.clone().slerp(held.quat, 0.5) };
      await st.gunPath([[tilt, 0.7], [mid, 1], [held, 1.1]], 640, ease.inOut);
    } else await st.gunPath(['held'], 560);
    await lookP;
    st.table.showLabels(true);
    // (2026-11-14 사용자) 총을 들고 고르는 동안에도 손이 조금 떨린다 (돋보기로 확인한 턴은 제외)
    st.nerve = this.calmTurn ? 0 : 0.35;
  }
  async playerPutGunDown() {
    const st = this.stage;
    st.table.showLabels(false);
    st.nerve = 0;
    await Promise.all([this._gunToTable(560), st.look('base', 560)]);
    st.follow(null);
    this.sound.thud();
  }
  /** 쥔 총을 테이블 제자리로: 위에서 살며시 내려놓는다 (한 곡선) */
  _gunToTable(ms) {
    const st = this.stage;
    const rest = st.gunPose('rest');
    const above = { pos: rest.pos.clone().add(V(0, 0.06, 0.02)), quat: rest.quat };
    return st.gunPath([[above, 1.4], [rest, 0.6]], ms, ease.inOut);
  }

  /** GIF 따라 하기용 총 키프레임 (시선 기준 좌표) */
  /** 말 상자 (딜러의 말·대포폰 정보): 글자가 한 글자씩 지지직. 다 찍히면 resolve */
  say(text, hold = 2000) {
    return this.hud.say(text, { hold, tick: () => this.sound.typeTick() });
  }
  _gk(name) {
    const st = this.stage;
    const W = (x, y, z) => V(x, y, z);
    switch (name) {
      case 'pickTilt': { // 총 집기 첫 순간: 총구 끝은 테이블 위 그 자리, 개머리판 쪽이 먼저 내 쪽 위로 들린다
        const r = st.gunPose('rest');
        const dir0 = W(0, 0, -1).applyQuaternion(r.quat);
        const pump = W(0, -1, 0).applyQuaternion(r.quat);
        const tip = r.pos.clone().addScaledVector(dir0, 0.465).add(W(0, 0.02, 0));
        const stock = r.pos.clone().addScaledVector(dir0, -0.29).add(W(0, 0.2, 0.06));
        return st.tipPose(tip, tip.clone().sub(stock), pump);
      }
      case 'lower': { // 든 자세에서 손을 조금 내리며 몸 쪽으로 (쏘러 가는 첫 움직임, 총을 눕히지 않는다)
        const h = st.gunPose('held');
        return { pos: h.pos.clone().add(W(-0.04, -0.13, 0.05)), quat: h.quat.clone().slerp(st.gunPose('selfLow').quat, 0.3) };
      }
      case 'heldLow': // 총 든 자세보다 조금 왼쪽·몸 쪽 (화면 아래에서 돌아올 때 거치는 곳, 테이블 끝을 스치지 않게)
        return { pos: st.gunPose('held').pos.clone().add(W(-0.12, 0, 0.1)), quat: st.gunPose('held').quat };
      case 'selfRise1': // 화면 왼쪽 아래 밖: 총을 세워 든다
        return st.gunInView('aimSelf', [0.3, -0.1, -0.2], W(0, 1, 0.05), W(0, 0, -1));
      case 'selfRise2': // 세운 총이 화면 왼쪽 가운데까지 올라온다
        return st.gunInView('aimSelf', [0.24, -0.06, -0.05], W(0, 1, 0.1), W(0, 0, -1));
      case 'selfRise3': // 가운데로 오며 총구가 내 쪽으로 기운다
        return st.gunInView('aimSelf', [0.18, -0.01, -0.07], W(0, 0.92, 0.4), W(0, 0, -1));
      case 'selfOut1': // 찰칵 뒤: 총구가 살짝 오른쪽 위로 들리며 세워진다
        return st.gunInView('aimSelf', [0.17, 0.03, -0.05], W(0.05, 1, 0.1), W(0, 0, -1));
      case 'selfOut2':
        return st.gunInView('aimSelf', [0.22, 0.03, -0.03], W(-0.15, 1, 0), W(0, 0, -1));
      // 딜러를 겨누러 (GIF 0.05초 분석 2026-11-13): 총구가 먼저 화면 왼쪽 아래에서 오른쪽 위를 보며 들어와 가운데로 오는 동안,
      // 화면 아래 밖의 개머리판은 왼쪽에서 오른쪽으로 돌아 오른쪽 어깨에 붙는다
      case 'dealerIn1':
        return st.gunInView('aimDealer', [0.42, -0.3, -0.17], [0.45, 0.6, 0.65], W(0.2, -0.6, 0.6));
      case 'dealerIn2':
        return st.gunInView('aimDealer', [0.52, -0.2, -0.12], [0.5, 0.4, 0.75], W(0.1, -0.6, 0.7));
      case 'dealerIn3':
        return st.gunInView('aimDealer', [0.6, -0.05, -0.1], [0.75, -0.3, 0.55], W(0.1, -0.85, 0.3));
      case 'afterDealer': // 쏜 뒤 (GIF): 딜러를 보는 시선 그대로 총이 화면 왼쪽 아래로 내려온다. 총구는 왼쪽 앞, 개머리판은 화면 아래 가운데 밖
        return st.gunInView('aimDealer', [0.5, -0.24, -0.11], [0.5, -0.62, 0.12], W(0.1, -1, 0));
      default:
        return st.gunPose(name);
    }
  }

  async on_shot(e) {
    const st = this.stage;
    const s = this.sound;
    const live = e.shell === 'live';
    st.table.showLabels(false);
    const atSelf = e.shooter === e.target;

    if (e.shooter === 'player') {
      // 2026-11-13 사용자: 사진 이어 붙이듯 각 잡고 끊어 움직이지 말고 한 동작으로 부드럽게 (총을 가로로 눕히는 단계 없음).
      // 총은 여러 자세를 곡선으로 "지나치며" 움직이고, 고개는 조금 늦게 출발해 같이 든다
      st.follow(st.gun, 0.5);
      if (atSelf) {
        s.setMood('tension');
        st.gazeAtPlayer();
        // 손을 내리며 → 화면 왼쪽 아래 밖에서 총을 세워 → 가운데로 올라오며 총구가 내 쪽으로 기울어 → 화면 아래에 총구만 걸친다
        const keys = [
          [this._gk('lower'), 1.0],
          [st.gunPose('selfLow'), 1.2],
          [this._gk('selfRise1'), 0.8],
          [this._gk('selfRise2'), 1.0],
          [this._gk('selfRise3'), 0.7],
          [st.gunPose('aimSelf'), 0.7],
        ];
        await Promise.all([st.gunPath(keys, 1700, ease.inOut), wait(220).then(() => st.look('aimSelf', 650, ease.inOut))]);
        s.breath();
        await this._hold('aimSelf');
        st.nerve = 0;
        if (this.calmTurn) await wait(900); // 탄을 알고 있다 — 떨지 않는다
        else await st.trembleGun(900); // 달달달달 떨다가 당긴다
      } else {
        // 딜러가 나를 겨누는 것처럼 한 번에: 손을 살짝 내렸다 → 총구가 왼쪽 아래에서 오른쪽 위를 보며 들어와 → 어깨에 견착
        // 2026-11-13 사용자: 개머리판이 왼쪽으로 슉 갔다 돌아오는 것 없앰 → 든 자세에서 어깨까지 곧장 (중간에 살짝 낮게 지나갈 뿐)
        const held = st.gunPose('held');
        const aim = st.gunPose('aimDealer');
        const mid = { pos: held.pos.clone().lerp(aim.pos, 0.5).add(V(0, -0.03, 0)), quat: held.quat.clone().slerp(aim.quat, 0.55) };
        if (!this.calmTurn) st.nerve = 0.5; // 딜러를 겨눌 때도 조금 떤다
        await Promise.all([st.gunPath([mid, aim], 950, ease.inOut), wait(80).then(() => st.look('aimDealer', 700, ease.inOut))]);
        await this._hold('aimDealer');
        await wait(1000);
      }
    } else {
      st.follow(null);
      if (this.home !== 'sit') await st.look('sit', 450);
      st.gazeAt(st.gun.position);
      await st.dealerGrabGun();
      s.setMood('tension');
      // 총을 들어 올려 준비 자세: 가슴 앞에 가로로, 옆면이 나를 본다
      await st.dealerMoveGun(['dealerReady'], 560, st.gripReady());
      st.gazeAtPlayer();
      await this._hold('dealerReady');
      await wait(450);
      if (atSelf) {
        // (사용자 GIF) 왼손을 떼어 펴고 → 몸을 펴며 총을 세워 총구를 턱 밑에 → 왼손이 따라와 쥔다
        await st.dealerAimSelf(1000);
        await this._hold('dealerSelf');
        await wait(1700); // (GIF) 턱 밑에 대고 한참 그대로
      } else {
        // 오른쪽 어깨에 견착하고 나를 겨눈다
        await st.moveGun('dealerAim', 850);
        await this._hold('dealerAim');
        await wait(1000);
      }
    }

    const countOut = () => {
      if (this.tally) this.tally = { ...this.tally, [e.original]: this.tally[e.original] - 1 };
    };
    const restoreCut = async () => {
      if (!e.sawed) return;
      await st.restoreBarrel();
      await this.goHome(550);
    };

    // 쾅 / 찰칵 — 방아쇠를 당기는 순간 떨림이 멈춘다
    st.nerve = 0;
    const hitMe = live && e.target === 'player';
    const dealerSelfHit = live && e.shooter === 'dealer' && atSelf;
    if (live) {
      if (hitMe) {
        // 내가 맞았다 (참고 GIF 2026-11-13): "빵" 과 함께 화면 전체가 하얗게 한 순간(0.1초) → 검은 화면 + 완전한 무음
        this.fallen = true;
        s.shotCut(0.1);
        // 반동 애니메이션은 끝날 때 총을 '쏘기 전 자리'로 되돌린다 → 다 끝난 뒤에 총을 테이블로 옮겨야 한다 (치명적 오류였음)
        this._firing = st.fire(true);
        const fl = st.fx.flash;
        fl.style.background = '#ffffff';
        fl.style.opacity = '1';
        await wait(100);
        this._blackout();
        fl.style.opacity = '0';
      } else if (dealerSelfHit) {
        // 딜러가 자기를 쐈다 (사용자 GIF): 섬광에 얼굴이 하얗게 → 순식간에 사라지고, 총은 튕겨 올랐다 테이블에 떨어진다
        s.shot();
        st.flash('#fff4d0', 350);
        st.shake(0.03);
        countOut();
        await st.dealerShotSelf(e.shell);
        await wait(400);
      } else {
        s.shot();
        st.fire(true);
        st.flash('#fff4d0', 350);
        // 펑 — 딜러가 어둠 속으로 흩어진다
        st.shake(0.03);
        await st.dealerVanish();
        await wait(500);
      }
    } else {
      s.click();
      await st.fire(false);
      await wait(450);
    }
    if (!this.fallen) s.setMood('normal');

    // 처음 준비 자세로 돌아와 펌프질(탄피 배출) → 몇 틱 쥐고 있다가 내려놓는다 (맞든 안 맞든 같다)
    const tail = async () => {
      if (e.shooter === 'player') {
        if (atSelf) {
          // (사용자 GIF) 찰칵 뒤: 총구가 살짝 오른쪽 위로 들리며 세워졌다가 → 왼쪽 아래 밖으로 휙 →
          // 고개를 숙여 총 든 시선으로, 총은 조금 낮게 들어왔다가 든 자세로 → 펌프 → 내려놓기
          const keys = [
            [this._gk('selfOut1'), 0.6],
            [this._gk('selfOut2'), 0.6],
            [st.gunPose('selfLow'), 1.2],
            [this._gk('heldLow'), 1.0],
            [st.gunPose('held'), 0.9],
          ];
          await Promise.all([st.gunPath(keys, 1150, ease.inOut), wait(380).then(() => st.look('gunHeld', 600, ease.inOut))]);
          st.follow(st.gun, 1);
          await wait(250);
          await st.pump({ eject: e.shell });
          countOut();
          await wait(400);
        } else {
          // (사용자 GIF) 쏜 뒤: 딜러를 보는 시선 그대로 총이 왼쪽 아래로 내려가며 가로로 눕고 → 철컥 펌프
          await st.gunPath([this._gk('afterDealer')], 750, ease.inOut);
          await wait(250);
          await st.pump({ eject: e.shell });
          countOut();
          await wait(400);
        }
        await Promise.all([this._gunToTable(620), wait(60).then(() => st.look('base', 600))]);
        st.follow(null);
        s.thud();
      } else {
        if (atSelf) await st.dealerBackToReady(900);
        else await st.dealerMoveGun(['dealerReady'], 650, st.gripReady());
        await st.pump({ eject: e.shell, by: 'dealer' });
        countOut();
        await wait(400);
        // 2026-11-13 사용자: 딜러는 직접 내려놓지 않는다 — 다 쐈으면 손은 제자리로 돌아가고, 총은 저절로 빠르게 테이블 제자리로
        await st.dealerDropGun();
      }
      await restoreCut();
    };
    if (hitMe && e.shooter === 'player') {
      // 내가 나를 쐈다: 암전된 동안 알아서 탄피를 빼고 총은 테이블에 내려져 있다
      st.follow(null);
      await this._firing; // 반동이 끝나야 (끝나면서 총을 들고 있던 자리로 되돌리므로)
      st.gunToRest();
      st.ejectShell(e.shell, 'player');
      countOut();
      this.afterHit = restoreCut;
    } else if (hitMe) this.afterHit = tail; // 딜러가 아직 나를 겨누고 있다가, 내가 깨어난 뒤 준비 자세 → 펌프 → 내려놓기
    else if (dealerSelfHit) {
      // 총은 이미 테이블에 돌아가 있다. 딜러가 돌아온 뒤(데미지 연출에서) 잘린 총열만 복구
      this.dealerGunAway = restoreCut;
    } else await tail();
  }

  /** 암전: 화면도 소리도 완전히 끊긴다 */
  _blackout() {
    const st = this.stage;
    this.sound.mute(true);
    st.fx.fade.style.opacity = '1';
    this.hud.caption('');
  }

  /** 치명상 → 아무것도 안 보이고 안 들리다가 → 제세동기로 살아난다 */
  async _revive(e, caption) {
    const st = this.stage;
    const s = this.sound;
    st.fx.fade.style.opacity = '1';
    // 완전한 암흑 + 무음 (2026-11-13 사용자: 까만 화면에서는 "위잉" 소리도 나지 않는다)
    await wait(2100);
    st.roll = 0;
    st.zoom = 1;
    s.mute(false); // 효과음만 되살린다 (BGM 은 아직 끊긴 채)
    // 퉁! (GIF 8): 충격과 함께 눈이 번쩍 뜨인다 — 화면이 하얗게 날아간 채 딜러 쪽이 보이고,
    // 내 가슴에 댄 제세동기 패드 두 개가 화면 아래 양쪽에 보인다. 화면이 켜진 뒤에 기계가 "위이잉" 다시 충전된다 → 밝기가 돌아오고 → 패드가 빠진다
    wait(260).then(() => s.defibCharge());
    const sit = st.view('sit');
    st.camPos.copy(sit.pos);
    st.camLook.copy(sit.look);
    st.snapCam();
    st.roll = 0; // 고개는 똑바로
    st.showPaddles();
    st.renderer.toneMappingExposure = 5;
    s.defibShock();
    s.gasp();
    st.fx.fade.style.opacity = '0';
    st.flash('#ffffff', 450, 1);
    st.headKick(0.06);
    st.joltPaddles();
    await st.blur(5, 1);
    // 아드레날린처럼 BGM 이 잠깐 선명하게 들렸다가 원래대로
    s.setMood('adrenaline');
    // (2026-11-14 사용자) 심장 소리는 필요 없음
    if (caption) this.hud.caption(caption, 'live'); // 탄 결과(실탄!)는 글로 띄우지 않는다
    // 하얗게 날아간 채 잠깐 있다가 서서히 원래 밝기로 (GIF: 약 1초)
    await Promise.all([wait(350).then(() => st.exposure(1.1, 1000)), st.blur(0, 1300)]);
    await wait(550); // 패드가 가슴에 닿은 채 잠깐 (GIF: 약 1초 보인다)
    await st.hidePaddles(360);
    const home = st.view(this.home);
    if (st.camPos.distanceTo(home.pos) > 0.01 || st.camLook.distanceTo(home.look) > 0.01) await st.cameraTo(home, 700);
    s.setMood('normal');
  }

  async on_damage(e) {
    const st = this.stage;
    const before = this.hp[e.side];
    this.hp[e.side] = e.hp;
    if (e.side === 'player' && this.fallen) {
      // 쓰러졌다(총/알약) → 목숨이 남았으면 제세동기로 소생, 0 이면 아무 소리도 없이 끝
      this.fallen = false;
      const cap = this.fallenCaption;
      this.fallenCaption = null;
      if (e.hp > 0) await this._revive(e, cap);
      else await wait(2600);
    } else if (e.side === 'player') {
      st.flash('#ff1a1a', 700, 0.7);
      this.sound.bad();
      await st.fade(0.7, 150);
      await wait(400);
      if (e.hp > 0) await st.fade(0, 900);
    }
    if (this.afterHit) {
      // 딜러가 아직 나를 겨누고 있다가, 이제 총을 내린다
      const f = this.afterHit;
      this.afterHit = null;
      await f();
    }
    if (e.hp > 0) {
      await this.peekBoard(() => this.blinkLed(e.side, Math.max(0, before - 1), 4));
      // 목숨이 남아 있으면 딜러가 어둠 속에서 다시 나타난다 (손이 먼저 테이블을 잡고 → 얼굴 → 손 제자리)
      if (e.side === 'dealer' && st.dealerGone()) {
        await st.look('sit', 500);
        this.sound.drone();
        const away = this.dealerGunAway;
        this.dealerGunAway = null;
        // 손이 먼저 테이블을 잡고 → 얼굴 → 손 제자리 (총은 이미 테이블 위)
        await st.dealerReturn(1600, this.sound, { lookUp: !!this.dealerPillDown });
        this.dealerPillDown = false;
        st.gazeAtPlayer();
        if (away) await away();
        await this.goHome(500);
      }
    } else {
      this.drawLed();
      if (this.dealerGunAway) {
        this.dealerGunAway = null;
        st.gun.visible = true;
        st.gunToRest();
      }
    }
  }

  async on_heal(e) {
    const st = this.stage;
    const a = this.active;
    if (a?.item === 'cigarette') await this._smoke(a);
    this._dispose();
    this.hp[e.side] = e.hp;
    if (e.amount > 0) {
      this.sound.heal();
      if (e.side === 'player') st.flash('#5fd38a', 600, 0.35);
      this.hud.caption(`${e.side === 'player' ? '내' : '딜러'} 체력 +${e.amount}`, 'heal');
      await this.peekBoard(() => this.blinkLed(e.side, e.hp - 1, 3));
    } else {
      this.hud.caption('체력이 이미 가득하다', 'system');
      await wait(500);
    }
  }
  async on_healBlocked(e) {
    const a = this.active;
    if (a?.item === 'cigarette') await this._smoke(a);
    this._dispose();
    this.sound.bad();
    this.hud.caption('위기 상태 — 회복되지 않는다', 'live');
    await wait(800);
  }

  async on_roundEnd(e) {
    const st = this.stage;
    st.table.showLabels(false);
    if (e.result === 'win') {
      this.hud.caption(e.phase === 'victory' ? '딜러가 쓰러졌다. 끝났다.' : '딜러가 고개를 떨군다…', 'round');
      this.sound.drone();
      if (!st.dealerGone()) {
        await st.look('sit', 500);
        await st.dealerVanish();
      }
      await wait(600);
      await st.look('base', 600);
      await st.vanishSlots();
    } else {
      this.dead = true;
      this.hud.caption('…', 'live');
      await st.fade(1, 900);
      st.clearSlots();
    }
  }

  // ───────── 아이템: 공통 ─────────
  /** 시야 앞 (내가 들고 보는 위치) */
  _front(f = 0.3, r = 0, u = -0.05) {
    return this.stage.viewPoint(f, r, u);
  }
  _faceMe(m, tilt = 0) {
    m.lookAt(this.stage.camPos);
    if (tilt) m.rotateX(tilt);
  }
  /** 딜러가 쥘 장갑: 칸이 딜러 기준 오른쪽(x<0)이면 오른손 */
  _gloveFor(pos) {
    return pos.x < 0 ? 'r' : 'l';
  }
  /** 아이템마다 딜러가 쥐는 손: 톱 = 오른손(톱 연출은 오른손만), 맥주 = 왼손(오른손은 펌프), 나머지 = 칸에 가까운 손 */
  _dealerHand(item) {
    // (2026-11-14 사용자, GIF) 돋보기는 가져오기·깨기·보기 모두 오른손만 — 왼손은 기다리는 자세 그대로
    return { saw: 'r', beer: 'l', magnifier: 'r' }[item] ?? null;
  }
  /**
   * 딜러가 아이템을 가져와 처음 쥐고 있는 자세 (아이템마다 다르다). _dealerFetch 가 칸에서 곧장 이 자세까지 한 번에 가져오고,
   * 각 아이템 연출은 여기서 바로 이어 시작한다 → "가져와서 멈춤 → 다시 쥐는 자리로 이동" 같은 끊김이 없다.
   * pos/quat/scale = 아이템, off = 장갑 자리(아이템 기준, 세상 방향), grot = 장갑 회전(Euler 배열)
   */
  _dealerHold(item, k) {
    const H = this._dealerHoldBase(item, k);
    // (2026-11-15 사용자) 손이 아이템을 정말 쥐고 있게: 아이템의 쥐는 곳(p)이 주먹 속에, 그 아이템의 긴 축(a)이 주먹을 꿰뚫고(엄지 쪽),
    // 손등은 바깥쪽. 이 쥔 관계로 장갑 자리·회전을 아이템 자세에서 계산한다 (stage.grip 이 그 관계를 계속 지킨다)
    const G = DEALER_GRIP[item] ?? { a: [0, 1, 0], p: [0, 0, 0] };
    const sx = k === 'l' ? 1 : -1;
    const X = V(...G.a).applyQuaternion(H.quat);
    if (k === 'l') X.negate(); // 왼손은 엄지가 -X 쪽
    const back = V(0.84 * sx, 0.26, -0.47);
    if (G.back) back.copy(V(...G.back));
    const Y = back.addScaledVector(X, -back.dot(X)).normalize();
    const Z = new THREE.Vector3().crossVectors(X, Y);
    const gq = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(X, Y, Z));
    const f = G.f ? V(...G.f) : GRIP_FIST.clone();
    const gp = V(...G.p).multiplyScalar(H.scale).applyQuaternion(H.quat).add(H.pos).sub(f.clone().applyQuaternion(gq));
    const e = new THREE.Euler().setFromQuaternion(gq);
    return {
      ...H,
      off: gp.sub(H.pos),
      grot: [e.x, e.y, e.z],
      grip: { p: V(...G.p), q: H.quat.clone().invert().multiply(gq), f, pose: G.pose ?? 'fist' },
    };
  }
  _dealerHoldBase(item, k) {
    const st = this.stage;
    const sx = k === 'l' ? 1 : -1;
    const E = (x, y, z) => new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z));
    const def = { pos: V(0.12 * sx, 0.98, -0.55), quat: new THREE.Quaternion(), scale: 1.4, off: V(0, -0.03, -0.06), grot: [0.35, 0, 0] };
    switch (item) {
      case 'saw':
        // (2026-11-14 사용자) 톱은 접힌 채, 가져올 때부터 이미 거꾸로 쥐고 온다 (날 끝이 아래, 손잡이가 위 — 주먹 속)
        return {
          pos: V(0.15 * sx, 0.93, -0.6),
          quat: new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(V(0, -1, 0), V(1, 0, 0), V(0, 0, 1))),
          scale: 1.4,
          off: V(0, 0.105, -0.015),
          grot: [0.2, 0, 0],
        };
      case 'beer':
        return { pos: V(0.1 * sx, 0.99, -0.58), quat: E(0, Math.PI, 0), scale: 1.3, off: V(0, -0.035, -0.035), grot: [0.2, 0, 0] };
      case 'pill':
        return { pos: V(0.1 * sx, 0.97, -0.55), quat: E(0.5, 0.3 * sx, 0), scale: 1.6, off: V(0.02 * sx, -0.035, -0.02), grot: [0.3, 0, 0] };
      case 'inverter':
        return { pos: V(0.1 * sx, 0.93, -0.55), quat: E(0.5, 0, 0), scale: 1.4, off: V(0.04 * sx, -0.04, -0.05), grot: [0.3, 0, 0] };
      case 'cigarette':
        return { pos: V(0.05 * sx, 0.97, -0.6), quat: new THREE.Quaternion(), scale: 1.5, off: V(0.012 * sx, -0.03, -0.035), grot: [0.3, 0, 0] };
      case 'phone': {
        const pos = st.headPos().add(V(0, -0.2, 0.22));
        const o = new THREE.Object3D();
        o.position.copy(pos);
        o.lookAt(st.headPos());
        return { pos, quat: o.quaternion.clone(), scale: 1.5, off: V(0, -0.06, -0.02), grot: [0.3, 0, 0] };
      }
      case 'magnifier': {
        // (2026-11-13 사용자) 휘두르기 전에 돋보기를 좌우로 한 바퀴 돌리지 않게: 가져올 때부터 휘두를 때와 같은 방향으로 쥔다
        // (_magnifier 의 orient(0.15), 딜러 기준: X = 내 쪽에서 본 왼쪽, Y = 거의 위)
        const X = V(-1, 0, 0);
        const Y = V(0, Math.cos(0.15), Math.sin(0.15));
        const Z = new THREE.Vector3().crossVectors(X, Y);
        // 장갑 = 손잡이 쥔 곳(돋보기 원점에서 Y 로 -0.0585) + 장갑 오프셋 (_magnifier 의 gloveAt 과 같은 관계 → 휘두르기 시작할 때 튀지 않음)
        return { ...def, scale: 1.3, quat: new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(X, Y, Z)), off: Y.clone().multiplyScalar(-0.0585).add(V(0, -0.012, -0.03)) };
      }
      case 'adrenaline': {
        // 심장(얼굴 아래 몸통) 앞: 바늘이 심장을 향하게 이미 돌려 쥐고 온다
        const pos = V(0.11, 1.02, -0.6);
        const o = new THREE.Object3D();
        o.position.copy(pos);
        o.lookAt(DEALER_HEART);
        o.rotateX(Math.PI / 2);
        return { pos, quat: o.quaternion.clone(), scale: 1.4, off: V(0, -0.02, 0.05), grot: [0.2, 0, 0] };
      }
      default:
        return def;
    }
  }
  /**
   * (2026-11-15 사용자) 딜러 오른손이 아이템을 집으러 갈 때의 손 방향: 사용자가 [🛠 조정]으로 맞춘 모양 (돋보기 칸 기준) —
   * 엄지는 위, 손등은 바깥, 손목은 딜러 쪽에 두고 손바닥으로 서 있는 텀블러를 옆에서 잡듯. 다른 칸이면 어깨에서 그 칸을 보는 만큼만 좌우로 돌린다
   */
  _reachQ(k, target) {
    const D = Math.PI / 180;
    const sx = k === 'l' ? -1 : 1;
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(-4.3 * D, -28 * D * sx, 72.9 * D * sx));
    const sh = V(-0.2 * sx, 0, -0.95); // 그 손 어깨
    const ref = V(-0.41 * sx, 0, -0.37); // 사용자가 맞춘 손 자리
    const yaw = (p) => Math.atan2(p.x - sh.x, p.z - sh.z);
    const dy = yaw(target) - yaw(ref);
    return new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), dy).multiply(q);
  }
  /** 아이템 자기 좌표의 크기 상자 (크기 1, 회전 없음) */
  _localBox(mesh) {
    if (mesh.userData._box) return mesh.userData._box;
    const p = mesh.position.clone();
    const q = mesh.quaternion.clone();
    const s = mesh.scale.clone();
    const par = mesh.parent;
    if (par) par.remove(mesh);
    mesh.position.set(0, 0, 0);
    mesh.quaternion.identity();
    mesh.scale.set(1, 1, 1);
    mesh.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(mesh);
    mesh.position.copy(p);
    mesh.quaternion.copy(q);
    mesh.scale.copy(s);
    if (par) par.add(mesh);
    mesh.updateMatrixWorld(true);
    mesh.userData._box = box;
    return box;
  }
  /**
   * 딜러 장갑이 칸에서 아이템을 집어 그 아이템을 쓰는 첫 자세(H)까지 가져온다.
   * (2026-11-15 사용자) 손은 거의 직선으로, 출발은 빠르고 도착할 때 느려지며 뻗는다. 손목은 딜러 쪽, 서 있는 텀블러를 옆에서 잡는 손 모양(reach).
   * 닿는 순간 한 프레임에 주먹을 쥐고 아이템은 이미 손 안에 쥐어져 있다(stage.grip — 그 뒤로 손과 아이템은 쥔 모양 그대로 붙어 다님).
   * 가져올 때 아이템을 손 안에서 돌리지 않는다 (손목이 돌아가는 만큼만 같이 돈다)
   */
  async _dealerFetch(side, slot, mesh, item = mesh.userData.itemId) {
    const st = this.stage;
    const p = slotPos(side, slot);
    // (2026-11-14 사용자 24차) 아이템은 언제나 오른손으로만 집으러 간다 — 왼손은 기다리는 자세 그대로
    const k = 'r';
    const gl = st.dealer.userData.gloves[k];
    st.releaseGlove(k);
    st.gazeAt(p);
    const H = this._dealerHold(item, k);
    const g = H.grip;
    const qReach = this._reachQ(k, p);
    // 이 손 방향으로 쥐었을 때 아이템이 놓이는 모양 → 그 아이템이 칸 위(테이블 바로 위)에 서 있게 손 자리를 정한다
    const itemQ = qReach.clone().multiply(g.q.clone().invert());
    const sc = mesh.scale.x;
    const rel = g.f.clone().applyQuaternion(qReach).sub(g.p.clone().multiplyScalar(sc).applyQuaternion(itemQ));
    const box = this._localBox(mesh);
    let minY = Infinity;
    const cen = V(0, 0, 0);
    for (let i = 0; i < 8; i++) {
      const c = V(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z).multiplyScalar(sc).applyQuaternion(itemQ);
      minY = Math.min(minY, c.y);
      cen.add(c.multiplyScalar(1 / 8));
    }
    const grab = V(p.x - cen.x - rel.x, TABLE_Y + 0.004 - minY - rel.y, p.z - cen.z - rel.z);
    // 뻗기: 거의 직선, 빠르게 출발해 닿을 때쯤 느려짐. 손은 출발하자마자 집는 손 모양으로 펴진다
    st.handPose[k] = 'reach';
    await moveTo(gl, { pos: grab, quat: qReach }, 330 + gl.position.distanceTo(grab) * 230, ease.glove);
    st.handPose[k] = null;
    // 닿는 순간: 주먹을 쥐고, 아이템은 이미 손 안에 쥐어져 있다 (한 프레임에 바뀜)
    mesh.quaternion.copy(itemQ);
    mesh.position.copy(grab).add(rel);
    st.grip(mesh, k, g);
    this.sound.insert();
    st.holdSway(mesh, { glove: k, amp: 0.8 });
    // 톱: 가져온 뒤로는 계속 나를 본다
    wait(200).then(() => (item === 'saw' ? st.gazeAtPlayer() : st.gazeAt(H.pos)));
    // 쥔 채 그대로 몸 앞 쥐는 자세까지 (손이 아이템을 쥔 모양 그대로 따라온다)
    await moveTo(mesh, { pos: H.pos, quat: H.quat, scale: H.scale }, 520, ease.glove);
    st.holdSway(mesh, { glove: k, amp: 1 });
    return k;
  }
  /** 다 쓴 아이템: 그 자리에서 사라지지 않고 시야 밖으로 던져 버린다 (테이블을 뚫지 않게 높이 던짐) */
  _dispose() {
    const a = this.active;
    if (!a) return;
    this._toss(a.side === 'player' ? 1 : -1);
  }
  _toss(dir = -1) {
    const a = this.active;
    this.active = null;
    if (!a) return;
    this.sound.whoosh();
    if (this.stage.followObj === a.mesh) this.stage.follow(null);
    this.stage.toss(a.mesh, this._tossVel(a.side, dir), 12, 1.6);
    if (a.glove) this.stage.glovesRest(500);
  }
  /** 던지는 속도: 나 = 옆·내 쪽으로 테이블 밖까지, 딜러 = 옆·뒤 어둠 속으로 */
  _tossVel(side, dir = 1) {
    return side === 'player' ? V(dir * 1.9, 1.1, 0.55) : V(dir * 0.7, 0.9, -1.3);
  }
  /** 물건 하나를 던져 버린다 (아이템의 일부: 라이터·담배 등) */
  _throw(obj, side, dir = 1, spin = 10) {
    const st = this.stage;
    if (obj.parent !== st.scene) {
      obj.updateMatrixWorld(true);
      const wp = obj.getWorldPosition(new THREE.Vector3());
      const wq = obj.getWorldQuaternion(new THREE.Quaternion());
      const ws = obj.getWorldScale(new THREE.Vector3());
      obj.parent.remove(obj);
      obj.position.copy(wp);
      obj.quaternion.copy(wq);
      obj.scale.copy(ws);
      st.scene.add(obj);
    }
    st.toss(obj, this._tossVel(side, dir), spin, 1.6);
  }

  async on_itemUsed(e) {
    const st = this.stage;
    if (e.stolen && this.active?.stolen) return; // 빼앗은 아이템은 steal 에서 이미 들고 있다
    this.hud.caption(`${e.side === 'player' ? '' : '딜러: '}${itemLabel(e.item)}`, e.side === 'player' ? 'mine' : 'theirs');
    const m = st.takeSlotItem(e.side, e.slot, e.item);
    this.active = { side: e.side, item: e.item, mesh: m };
    if (e.side === 'player') {
      // 아이템이 어디에 있든: 손을 뻗듯 시선이 살짝 그쪽 → 들어 올려 곡선으로 내 앞 가운데로 가져오고,
      // 시선은 기본 시점으로 딱 맞춘다. 모든 아이템 연출은 이 상태(기본 시점 + 앞 가운데)에서 시작한다
      // (2026-11-13 사용자) 시선은 그대로, 아이템만 슉 내 가슴 앞으로 와서 자리 잡고 → 곧바로 그 아이템 연출.
      // 어느 칸에서 오든 가져오는 것만 다르고(칸 8개), 그다음 연출은 아이템마다 늘 같다
      this.sound.whoosh();
      const base = st.view('base');
      const front = this._itemFront(e.item);
      const atBase = st.camPos.distanceTo(base.pos) < 0.02 && st.camLook.distanceTo(base.look) < 0.02;
      // (2026-11-13 사용자, GIF 공통) 아이템은 먼저 내 가슴 쪽 — 화면 아래 안 보이는 곳 — 으로 가져온 다음에 행동을 시작한다.
      // 내 네모 칸 위 보이는 곳에 멈췄다가 다음 행동을 하는 게 아니다
      st.follow(m, 0.6); // 내 손에 든 아이템 쪽으로 시선이 아주 살짝 따라간다
      await Promise.all([st.liftArc(m, this._chest(), 300, { scale: 1, quat: this._frontQuat(e.item, front, base.pos) }), atBase ? null : st.cameraTo(base, 300)]);
      await wait(140);
      // 가슴에서 올라오면서 곧바로 그 아이템의 행동으로 이어진다 (돋보기·수갑은 각자 연출에서 꺼낸다)
      // 톱도 암흑시야에서 바로 세우며 올라온다 (보이는 앞 가운데에 먼저 놓지 않는다)
      if (!['magnifier', 'cuffs', 'saw'].includes(e.item)) await moveTo(m, { pos: front }, 180, ease.out);
    } else {
      // 가져오는 곡선이 그대로 그 아이템 연출로 이어진다 (중간에 멈춰 있지 않는다)
      this.active.glove = await this._dealerFetch('dealer', e.slot, m, e.item);
    }
  }
  /** 내 가슴 앞: 기본 시점에서 화면 아래 밖 (아이템을 먼저 가져오는 곳) */
  _chest() {
    return this.stage.viewPointOf(this.stage.view('base'), 0.22, 0.04, -0.23);
  }
  /** 내가 집은 아이템이 오는 자리: 기본 시점의 앞 가운데 (돋보기는 오른손에 쥔 듯 조금 오른쪽) */
  _itemFront(id) {
    const r = id === 'magnifier' ? 0.05 : 0;
    return this.stage.viewPointOf(this.stage.view('base'), 0.34, r, -0.06);
  }
  /** 내 앞으로 가져왔을 때 쥐고 있는 방향 */
  _frontQuat(id, at, eye) {
    const basis = (X, Y, Z) => new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(X.normalize(), Y.normalize(), Z.normalize()));
    if (id === 'saw') {
      // 오른손 한 손으로 접힌 톱을 쥐고 있다: 손잡이는 오른쪽(손 안), 경첩은 왼쪽 끝 → 날은 왼쪽으로 펼쳐진다. 톱니는 아래
      const fw = at.clone().sub(eye).normalize();
      const right = new THREE.Vector3().crossVectors(fw, UP).normalize();
      const up = new THREE.Vector3().crossVectors(right, fw).normalize();
      const X = right.clone().negate();
      // 가로로 정직하게 들지 않고, 오른손에 쥔 듯 비스듬히 (손잡이 쪽이 아래, 날 끝이 왼쪽 위로)
      return basis(X, up, new THREE.Vector3().crossVectors(X, up)).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(0.3, 0.3, -0.42)));
    }
    const o = new THREE.Object3D();
    o.position.copy(at);
    o.lookAt(eye);
    if (id === 'cuffs') o.rotateX(-1.05); // 수갑은 빳빳하게 세우지 않고 거의 눕혀 든다
    else if (id === 'magnifier') {
      o.rotateX(-0.4);
      o.rotateZ(0.35); // 손잡이가 오른손 쪽
    } else if (id === 'pill') {
      // (2026-11-15 사용자) 약 상자 밑면만 보이지 않게: 윗면(글씨)이 나를 보며 살짝 비스듬히
      o.rotateX(1.0);
      o.rotateY(-0.3);
      o.rotateZ(0.15);
    } else o.rotateX(-0.4);
    return o.quaternion;
  }

  // ───────── 돋보기 / 대포폰 ─────────
  async on_reveal(e) {
    if (e.by === 'magnifier') return this._magnifier(e);
    return this._phone(e);
  }

  async _magnifier(e) {
    const st = this.stage;
    const s = this.sound;
    const a = this.active;
    const m = a.mesh;
    const mine = e.side === 'player';
    const S = 1.3;
    const TIP = 0.076 * S; // 모델 원점 → 렌즈 끝
    const HAND = -0.045 * S; // 모델 원점 → 손잡이 쥔 곳
    // 내려치는 곳: 자기 앞 테두리 (나 = 초기화 때 내 수갑이 놓인 칸 바로 아래, 딜러 = 그 반대편)
    // (2026-11-14 사용자 2차) 나: 깨는 곳·꽂는 곳은 테스트 [🛠 조정] 값 (깨는 곳이 꽂는 곳보다 살짝 왼쪽)
    const R = mine ? st.rimPoint().add(V(TUNE.magBreakX, 0, TUNE.magBreakZ)) : st.rimPoint(true);
    const fz = mine ? -1 : 1; // 그 사람의 "앞" (z 방향)
    const ax = V(mine ? 1 : -1, 0, 0); // 휘두르는 축 = 그 사람의 좌우
    // th: 0 = 렌즈가 위, + = 앞으로 넘어간다. 렌즈 면은 그 사람을 본다(O 자) → 납작한 면으로 내려친다
    const dirAt = (th) => V(0, Math.cos(th), fz * Math.sin(th));
    const orient = (th) => {
      const Y = dirAt(th);
      const X = ax.clone();
      const Z = new THREE.Vector3().crossVectors(X, Y);
      return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(X, Y, Z));
    };
    const originFor = (hand, th) => hand.clone().addScaledVector(dirAt(th), -HAND);
    const handOf = (o, th) => o.clone().addScaledVector(dirAt(th), HAND);
    const glove = a.glove ? st.dealer.userData.gloves[a.glove] : null;
    const gloveAt = (hand) => glove && glove.position.copy(hand).add(V(0, -0.012, -0.03 * fz));

    // 내려치는 순간: 렌즈 끝이 테두리 윗면에
    const TH_HIT = 2.25;
    const TH_WIND = 0.15;
    const oHit = R.clone().addScaledVector(dirAt(TH_HIT), -TIP).add(V(0, 0.003, 0));
    const hHit = handOf(oHit, TH_HIT);
    // (2026-11-15 사용자) 딜러도 나처럼 높이 치켜들었다가 내려친다
    const hWind = R.clone().add(V(0, 0.3, 0.04 * fz));
    const base = st.view(this.home);
    // 내 시선: 눈은 내 자리 그대로(진짜 내 눈), 고개만 살짝 숙여 오른손이 내려치는 앞 테두리 쪽을 본다.
    // 확대·순간 이동 없이 고개를 까딱하는 정도로만 움직인다
    const nod = (amount, lean = V(0, 0, 0), target = R) => {
      const pos = base.pos.clone().add(lean);
      const d0 = base.look.clone().sub(base.pos);
      const d1 = target.clone().sub(pos).setLength(d0.length());
      return { pos, look: pos.clone().add(d0.lerp(d1, amount)) };
    };
    // (2026-11-13 사용자) 오른손을 들면: 시선이 먼저 살짝 정면(앞쪽 위)을 봤다가 → 얼굴이 오른쪽(치켜든 손 쪽)으로 돌며 눈도 살짝 오른쪽으로.
    // 내려치면: 다시 테두리 쪽으로 돌아오며 아주 조금 왼쪽으로
    const frontView = { pos: base.pos.clone(), look: base.look.clone().add(V(0, 0.07, -0.06)) };
    // (GIF 13, 2026-11-13 다시) 고개를 오른쪽 아래 테두리 쪽으로 꽤 돌려(몸도 살짝 오른쪽으로) 내려치는 곳을 본다
    const swingView = nod(0.5, V(0.03, -0.004, -0.008), R.clone().add(V(0.02, 0.05, 0)));
    const hitView = nod(0.56, V(0.026, -0.01, -0.014)); // 내려치는 순간 고개가 살짝 따라 까딱
    if (mine) this.calmTurn = true; // (2026-11-14 사용자) 돋보기로 확인한 턴에는 총을 들어도 떨지 않는다
    if (mine) return this._magnifierMine(e, { m, S, R, base, nod, dirAt, orient });
    void frontView;
    void swingView;
    void hitView;
    st.gazeAt(R);
    st.unholdSway(m); // 휘두르는 큰 동작 동안은 미세 흔들림을 서서히 끈다
    // (2026-11-13 사용자: 내려치기 전 미세한 멈춤 없이) 치켜들기와 내려치기를 한 동작으로:
    // 쥔 손이 곡선을 그리며 올라가 꼭대기에서 멈추지 않고 휙 돌아 테두리로 내리꽂힌다. 처음엔 느긋하게, 내려칠수록 빨라진다
    {
      const gOff = V(0, -0.012, -0.03 * fz);
      const h0 = glove ? glove.position.clone().sub(gOff) : m.position.clone();
      const curve = new THREE.CatmullRomCurve3([h0, hWind, hHit], false, 'centripetal');
      const q0 = m.quaternion.clone();
      const qW = orient(TH_WIND);
      const s0 = m.scale.x;
      const yAx = V(0, 0, 0);
      // 진행 곡선: 속도가 0 이 되는 곳이 없고(멈춤 없음), 끝(내려치는 순간)이 가장 빠르다. p = 0.5 에서 꼭대기
      const P = (u) => 1.3 * u - 2.0 * u * u + 1.7 * u * u * u;
      let swung = false;
      s.whoosh();
      await animate(
        720,
        (_, u) => {
          const p = Math.min(1, P(u));
          const h = curve.getPoint(p);
          if (p < 0.5) m.quaternion.slerpQuaternions(q0, qW, ease.inOut(p / 0.5));
          else {
            if (!swung) {
              swung = true;
              s.whoosh();
            }
            m.quaternion.copy(orient(TH_WIND + (TH_HIT - TH_WIND) * Math.pow((p - 0.5) / 0.5, 1.2)));
          }
          m.scale.setScalar(s0 + (S - s0) * Math.min(1, p * 2));
          yAx.set(0, 1, 0).applyQuaternion(m.quaternion);
          m.position.copy(h).addScaledVector(yAx, -HAND);
          gloveAt(h);
        },
        ease.linear,
      );
    }
    // 쨍그랑 — 렌즈 앞쪽 절반이 떨어져 나간다
    s.glass();
    const piece = m.userData.upper;
    m.updateMatrixWorld();
    const pw = piece.getWorldPosition(new THREE.Vector3());
    const pq = piece.getWorldQuaternion(new THREE.Quaternion());
    m.remove(piece);
    piece.position.copy(pw);
    piece.quaternion.copy(pq);
    piece.scale.setScalar(S);
    st.scene.add(piece);
    m.userData.spikes.visible = true;
    st.particles.push({ mesh: piece, vel: V(0.3 * ax.x, 0.6, -fz * 0.7), spin: 15, gravity: 1, life: 1.6, floorY: -5, baseScale: S });
    st.spawnBits(R.clone().add(V(0, 0.005, 0)), { count: 26 });

    if (!mine) {
      // 딜러 (사용자 GIF 2026-11-13): 깨진 돋보기를 쥔 손을 얼굴 옆 높이 들었다가 → 턱 옆으로 내렸다가 → 렌즈를 (내 기준 왼쪽) 눈 밑에 댄다 →
      // 고개를 내 기준 왼쪽 아래로 살짝 기울여 총을 들여다보며 「흥미롭군…」 → 돋보기를 버린다.
      // (GIF의 얼굴 클로즈업은 영상 편집이라 넣지 않는다 — 시선은 끝까지 그대로)
      const d = st.dealer.userData;
      const hp = st.headPos();
      const eyeL = d.eyes[0].getWorldPosition(new THREE.Vector3());
      const LS = 1.25;
      const lensUp = -0.042 * LS; // 모델 원점 → 렌즈 가운데 (렌즈가 위)
      const at = (lensAt) => lensAt.clone().add(V(0, lensUp, 0));
      // 휘두를 때와 같은 쪽(X = 내 쪽에서 본 왼쪽)을 유지한 채 세운다 → 렌즈를 들어 올릴 때 좌우로 한 바퀴 뒤집히지 않는다
      const E = (z) => new THREE.Quaternion().setFromEuler(new THREE.Euler(0, Math.PI, -z));
      // (2026-11-13 사용자: 딱딱하게 끊지 말 것) 깨진 반동으로 손이 살짝 튀어 오르는 그 흐름 그대로,
      // 얼굴 옆 → 턱 옆 → 눈 밑을 "지나치며" 한 곡선으로 가져간다. 손은 렌즈 아래를 쥔 채 따라간다
      // (17차 사용자) 깬 직후 위로 치켜들었다 빠르게 내리지 않고, 천천히 자기 오른눈(내 기준 왼쪽 눈)으로 가져간다.
      // 가져가는 동안은 나를 보고 있다가 → 눈에 대면 고개·시선·돋보기가 함께 내려가 약실을 본다. 고개를 옆으로 갸웃하지 않는다.
      // 깨진 렌즈 끝이 눈 바로 밑까지 온다
      await wait(60);
      st.gazeAtPlayer();
      const pEye = at(eyeL.clone().add(V(0, -0.035, 0.07)));
      await st.flow(
        [
          {
            obj: m,
            keys: [
              { pos: at(hp.clone().add(V(-0.15, -0.2, 0.15))), quat: E(0.15), scale: LS }, // 턱 옆 아래를 지나
              { pos: pEye, quat: E(0) }, // 눈 밑에 댄다
            ],
            w: [1, 1.2],
          },
          ...(glove ? [{ obj: glove, follow: { obj: m, off: V(0, -0.05, 0) }, rot: [0.2, 0, 0] }] : []),
        ],
        1450,
        ease.inOut,
      );
      st.holdSway(m, { glove: a.glove, amp: 0.7 }); // 눈에 댄 채로도 손은 아주 미세하게 움직인다
      const hz0 = st.headBase.z;
      const drop0 = st.headDrop;
      const lens0 = m.position.clone();
      const glove0 = glove ? glove.position.clone() : null;
      // 고개(+시선)와 렌즈·손이 함께 아래로 — 총(약실)을 들여다본다
      const head = (k) => {
        d.head.position.z = hz0 + 0.02 * k;
        st.headDrop = drop0 - 0.035 * k;
      };
      const lean = (k) => {
        head(k);
        const off = V(0, -0.035 * k, 0.02 * k);
        m.position.copy(lens0).add(off);
        if (glove) glove.position.copy(glove0).add(off);
      };
      st.gazeAt(st.chamberWorld());
      await animate(650, (k) => lean(k), ease.inOut);
      // 들여다보는 동안도 아주 천천히 더 다가간다 (멈춰 있는 사진 같지 않게)
      const lens1 = m.position.clone();
      const glove1 = glove ? glove.position.clone() : null;
      const peer = animate(2600, (k) => {
        const off = V(-0.006 * k, -0.004 * k, 0.01 * k);
        m.position.copy(lens1).add(off);
        if (glove) glove.position.copy(glove1).add(off);
      }, ease.inOut);
      await wait(300);
      await this.say(Math.random() < 0.5 ? '흥미롭군…' : '아주 흥미롭군…', 1400);
      await Promise.all([wait(1200), peer]);
      // 고개를 되돌리는 것과 동시에, 손은 렌즈를 눈에서 떼며 그대로 옆 어둠으로 휙 던진다 (한 동작)
      const flick = m.position.clone().add(V(-0.2, 0.08, -0.12));
      st.unholdSway(m, true);
      await Promise.all([
        animate(420, (k) => head(1 - k), ease.inOut),
        st.flow(
          [
            { obj: m, keys: [{ pos: m.position.clone().add(V(-0.04, -0.02, -0.02)) }, { pos: flick, quat: E(0.9) }], w: [0.8, 1] },
            ...(glove ? [{ obj: glove, follow: { obj: m, off: V(0.02, -0.05, 0.02) }, rot: [-0.3, 0, 0.4] }] : []),
          ],
          300,
          ease.in,
        ),
      ]);
      d.head.position.z = hz0;
      st.headDrop = drop0;
      this.active = null;
      st.toss(m, V(-1.1, 0.6, -0.6), 10, 1.4);
      await st.glovesRest(450);
      st.gazeAtPlayer();
      await wait(300);
      return;
    }

  }
  /**
   * 내 돋보기 (GIF 13 을 0.05초 단위로, 2026-11-13 사용자 설명대로):
   * 가슴(화면 밖)에서 올라오자마자 멈추지 않고 오른쪽 위로 역동적으로 치켜들었다가(화면 밖) → 내 앞 오른쪽 테두리에 내려쳐 깬다(깨진 뒤에도 아주 살짝 더 내려감) →
   * 튕겨 오르며 "손잡이를 축으로" 크게 한 바퀴 가까이 돌려 깨진 쪽을 아래로(조금 느리게) → 위에서 잠깐 → 절도 있게 팍 꽂는다.
   * 시선은 오른쪽 아래 테두리 쪽으로 돌아가 있고, 꽂은 뒤 돌아오며 곧바로 총을 집어 약실 확인
   */
  async _magnifierMine(e, { m, S, R, base, nod, dirAt, orient }) {
    const st = this.stage;
    const s = this.sound;
    const TIP = 0.076 * S;
    const HAND = -0.058 * S; // 손잡이 아래쪽을 쥔다 → 돌릴 때 손잡이가 축
    const originFor = (hand, th) => hand.clone().addScaledVector(dirAt(th), -HAND);
    const TH_HIT = 2.2;
    const hHit = R.clone().addScaledVector(dirAt(TH_HIT), -(TIP - HAND)).add(V(0, 0.004, 0));
    const hFront = st.viewPointOf(base, 0.3, -0.03, -0.075); // 가슴에서 올라와 얼굴 앞 (살짝 왼쪽)
    const hWind = V(R.x + 0.07, base.pos.y - 0.03, R.z + 0.0); // 오른쪽 위로 치켜든 곳 (화면 밖)
    const R2 = st.rimPoint().add(V(TUNE.magStabX, 0, TUNE.magStabZ)); // 꽂는 곳 (테스트 [🛠 조정] 값)
    const TH_STUCK = -Math.PI; // 깨진 쪽이 아래
    const oStuck = R2.clone().add(V(0, 0.05 * S - 0.006, 0));
    const hStuck = oStuck.clone().addScaledVector(dirAt(TH_STUCK), HAND);
    const hUp = hStuck.clone().add(V(0.03, 0.17, 0.03)); // 꽂기 직전 치켜든 곳
    const swingView = nod(0.5, V(0.03, -0.004, -0.008), R.clone().add(V(0.02, 0.05, 0)));
    const hitView = nod(0.57, V(0.028, -0.012, -0.014));
    const upView = nod(0.5, V(0.024, -0.004, -0.008), R2.clone().add(V(0.02, 0.1, 0)));
    const stabView = nod(0.57, V(0.014, -0.014, -0.02), R2);
    const place = (hand, th) => {
      m.quaternion.copy(orient(th));
      m.position.copy(originFor(hand, th));
    };
    // 곡선 위의 손 자리 (2차 베지어)
    const bez = (a, c, b, k) => a.clone().multiplyScalar((1 - k) * (1 - k)).addScaledVector(c, 2 * (1 - k) * k).addScaledVector(b, k * k);
    // 1) 가슴에서 올라와 → 멈추지 않고 오른쪽 위로 휙 치켜든다 (0.38초). 고개는 오른쪽 아래로 돌기 시작
    s.whoosh();
    const h0 = m.position.clone().addScaledVector(dirAt(0.75), HAND);
    m.scale.setScalar(S);
    const ctrl = hFront.clone().add(V(-0.03, 0.05, 0));
    await Promise.all([
      // 올라오는 동안 렌즈 면이 내 눈을 본다(동그랗게 크게 보임) → 끝에서 손목을 뒤로 젖혀 내려칠 준비
      animate(320, (k) => place(bez(h0, ctrl, hWind, k), 0.75 - 0.75 * k * k * k), ease.inOut),
      st.cameraTo(swingView, 340, ease.inOut),
    ]);
    // 2) 곧바로 내려친다 (0.15초)
    s.whoosh();
    await Promise.all([
      animate(150, (k) => {
        const h = hWind.clone().lerp(hHit, k);
        h.y += Math.sin(k * Math.PI) * 0.03;
        place(h, TH_HIT * k);
      }, ease.in),
      st.cameraTo(hitView, 170, ease.in),
    ]);
    // 쨍그랑 — 렌즈 앞쪽 절반이 떨어져 나간다
    s.glass();
    st.headKick(-0.014);
    const piece = m.userData.upper;
    m.updateMatrixWorld();
    const pw = piece.getWorldPosition(new THREE.Vector3());
    const pq = piece.getWorldQuaternion(new THREE.Quaternion());
    m.remove(piece);
    piece.position.copy(pw);
    piece.quaternion.copy(pq);
    piece.scale.setScalar(S);
    st.scene.add(piece);
    m.userData.spikes.visible = true;
    st.particles.push({ mesh: piece, vel: V(0.3, 0.5, 0.8), spin: 15, gravity: 1, life: 1.6, floorY: -5, baseScale: S });
    st.spawnBits(R.clone().add(V(0, 0.005, 0)), { count: 26 });
    // 깨진 뒤에도 손은 아주 살짝 더 내려간다 (0.06초)
    const hLow = hHit.clone().add(V(0, -0.028, 0.006));
    await animate(60, (k) => place(hHit.clone().lerp(hLow, k), TH_HIT + 0.14 * k), ease.out);
    // 3) 튕겨 오르며 손잡이를 축으로 크게 돌린다 (0.44초): 렌즈가 위로 넘어와 내 쪽을 지나 아래로 — 깨진 쪽이 아래를 본다
    s.whoosh();
    // (2026-11-14 사용자) 손가락으로만 돌리듯 작게 말고: 돌아가는 방향으로 손 전체가 큰 원을 그리며 이동하고,
    // 화면 위로 잠깐 살짝 나갈 만큼 높이 올라갔다가 꽂을 자리 위로 내려온다
    const thA = TH_HIT + 0.14;
    const RAD = 0.1;
    const C = hLow.clone().addScaledVector(dirAt(thA), -RAD);
    const circEnd = C.clone().addScaledVector(dirAt(TH_STUCK), RAD);
    await Promise.all([
      animate(560, (k) => {
        const th = thA + (TH_STUCK - thA) * k;
        const b = k * k * (3 - 2 * k);
        const h = C.clone().addScaledVector(dirAt(th), RAD).addScaledVector(hUp.clone().sub(circEnd), b);
        h.y += Math.sin(Math.PI * k) * 0.16;
        // (2026-11-14 사용자) 제자리에서 돌기만 하지 않고 살짝 앞으로 나갔다가 돌아온다
        h.z -= Math.sin(Math.PI * k) * 0.07;
        place(h, th);
      }, (t) => t * t * (1.5 - 0.5 * t)),
      st.cameraTo(upView, 560, ease.inOut),
    ]);
    // 멈칫 없이 곧바로 박는다
    // 4) 절도 있게 팍 (0.11초)
    await Promise.all([animate(110, (k) => place(hUp.clone().lerp(hStuck, k), TH_STUCK), ease.in), st.cameraTo(stabView, 130, ease.in)]);
    m.quaternion.copy(orient(TH_STUCK));
    m.position.copy(oStuck);
    s.glassStab();
    st.headKick(-0.016); // 꽂는 충격에 고개가 아주 살짝 까딱
    st.spawnBits(R2.clone().add(V(0, 0.005, 0)), { count: 10, color: 0x222222, size: 0.004, speed: 0.5, life: 0.5 });
    st.temps.delete(m);
    st.stuck.push(m);
    if (st.followObj === m) st.follow(null);
    this.active = null;
    await this._hold('stab');
    await wait(380);
    await this._peekChamber(e, base);
  }
  /** 약실 확인 (GIF 13): 시선이 돌아오는 동안 총을 집어 → 개머리판은 화면 왼쪽 아래, 총열은 오른쪽 위로 비스듬히 아주 가깝게 →
   *  약실 창이 화면 왼쪽 가운데에 크게. 들여다보는 동안 손과 고개가 아주 미세하게 흔들린다 → 철컥 → 내려놓는다 */
  async _peekChamber(e, base) {
    const st = this.stage;
    const s = this.sound;
    st.follow(st.gun, 1);
    const tilt = this._gk('pickTilt');
    // (2026-11-14 사용자) 약실 확인은 사용자 좌표 pos(0.004, 1.292, 1.065) look(-0.014, 1.195, 0.960) 에서 본 것처럼 —
    // 시점을 옮기지 않고, 총을 그렇게 보일 때까지 내 눈 가까이 가져온다 (그 시점에서 본 총 = 지금 시점에서 볼 총)
    const peek0 = st.gunPose('peek');
    const frameOf = (v) => new THREE.Matrix4().lookAt(v.pos, v.look, UP).setPosition(v.pos);
    const xf = frameOf(base).multiply(frameOf({ pos: V(0.004, 1.292, 1.065), look: V(-0.014, 1.195, 0.96) }).invert());
    const xq = new THREE.Quaternion().setFromRotationMatrix(xf);
    const peek = { pos: peek0.pos.clone().applyMatrix4(xf), quat: xq.multiply(peek0.quat) };
    const mid = { pos: tilt.pos.clone().lerp(peek.pos, 0.5).add(V(0, 0.06, 0)), quat: tilt.quat.clone().slerp(peek.quat, 0.5) };
    s.whoosh();
    await Promise.all([st.cameraTo(base, 750, ease.inOut), wait(200).then(() => st.gunPath([[tilt, 0.6], [mid, 1], [peek, 1.2]], 800, ease.inOut))]);
    // (17차 사용자) 약실이 갑자기 열리지 않게 — 펌프를 당기는 데 맞춰 반쯤 열렸을 때 탄이 보이고, 밀어 닫을 때도 맞춰 가려진다
    let shown = false;
    await st.pump({
      half: true,
      onMove: (dz) => {
        if (!shown && dz > 0.022) {
          shown = true;
          st.chamberShow(e.shell);
        }
      },
    });
    if (!shown) st.chamberShow(e.shell);
    await this._hold('peek');
    await wait(1600);
    await Promise.all([st.pumpClose(), wait(70).then(() => st.chamberShow(null))]);
    await this._gunToTable(700);
    st.follow(null);
    this.sound.thud();
    await this.goHome(450);
  }

  /** 대포폰: 철컥 넓은 V 자로 열림 → 화면에 알 수 없는 패턴이 지지직 → 정보를 알게 됨 → 가로로 들고 양손으로 꺾어 부숨 → 버림 */
  async _phone(e) {
    const st = this.stage;
    const s = this.sound;
    const a = this.active;
    const m = a.mesh;
    const { hinge, top, CLOSED, OPEN, drawScreen } = m.userData;
    const mine = e.side === 'player';
    const SC = mine ? 1.25 : 1.5;
    if (mine) {
      await moveTo(m, { pos: st.viewPoint(0.26, 0, -0.035), scale: SC }, 300);
      m.lookAt(st.camPos);
    } else {
      // 가져오면서 이미 얼굴 앞에 화면이 딜러를 보게 들고 왔다 (_dealerHold) — 빼앗은 경우 등 아직 멀면 한 곡선으로 마저
      const H = this._dealerHold('phone', a.glove ?? 'r');
      if (m.position.distanceTo(H.pos) > 0.01) {
        await st.flow(
          [{ obj: m, keys: [{ pos: H.pos, quat: H.quat, scale: SC }] }, ...(a.glove ? [{ obj: st.dealer.userData.gloves[a.glove], follow: { obj: m, off: H.off } }] : [])],
          350,
        );
      }
      st.gazeAt(H.pos);
    }
    // 철컥 — 넓은 V 자까지만 열린다
    s.phoneOpen();
    await animate(170, (k) => (hinge.rotation.x = CLOSED + (OPEN - CLOSED) * k), ease.out);
    // 화면에 알 수 없는 패턴이 빠르게 지지직
    s.phoneStatic(1.3);
    await animate(1300, () => drawScreen('glitch'), ease.linear);
    if (mine) {
      this.say(`${ORDINAL[e.position]} 탄… ${SHELL[e.shell]}이야.`, 2000);
      await animate(1500, (k, raw) => raw < 0.35 && drawScreen('glitch'), ease.linear);
    } else {
      // 딜러: 화면을 보고 웃는다 (눈 번쩍)
      await st.dealerEyesFlare();
    }
    drawScreen('off');
    // 열린 채로 가로로 돌려 앞으로: 경첩이 가운데, 양쪽 반쪽이 나를 향한 넓은 V 자
    m.updateMatrixWorld();
    const face = m.quaternion.clone();
    let qLand = face.clone()
      .multiply(new THREE.Quaternion().setFromAxisAngle(V(0, 0, 1), Math.PI / 2))
      .multiply(new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), -OPEN / 2));
    if (mine) {
      // (2026-11-15 사용자) 스파게티 면을 양손으로 잡고 양옆으로 뽀개듯: 꺾는 방향은 그대로, 내 쪽에서 보이는 각도만 —
      // 폰을 가로로 눕혀(윗면이 하늘 쪽) 내려다보게 들어서, 양쪽 끝이 아래로 꺾이는 게 화면에서 V 로 보이게
      const { right } = st.frame();
      qLand = new THREE.Quaternion().setFromAxisAngle(right, -1.15).multiply(qLand);
    }
    const hingeLocal = V(0, 0.05, 0.0055).multiplyScalar(SC);
    const center = mine ? st.viewPoint(0.25, 0, -0.06) : st.headPos().add(V(0, -0.2, 0.25));
    const gl = st.dealer.userData.gloves;
    const other = a.glove === 'r' ? 'l' : 'r';
    const otherSx = other === 'l' ? 1 : -1;
    await Promise.all([
      st.flow(
        [
          { obj: m, keys: [{ pos: center.clone().sub(hingeLocal.clone().applyQuaternion(qLand)), quat: qLand }] },
          // 쥔 손은 폰을 따라 돌고, 다른 손은 반대쪽 반을 잡으러 곡선으로 들어온다
          ...(!mine && a.glove ? [{ obj: gl[a.glove], follow: { obj: m, off: V(-0.07 * otherSx, -0.04, -0.02).add(hingeLocal.clone().applyQuaternion(qLand)) } }] : []),
        ],
        400,
      ),
      !mine && a.glove ? st.gloveTo(other, center.clone().add(V(0.07 * otherSx, -0.02, -0.02)), 400) : null,
    ]);
    await wait(100);
    // 양쪽을 잡고 뒤로 꺾는다 — 우지끈, 두 동강
    await animate(180, (k) => (hinge.rotation.x = OPEN + (-0.95 - OPEN) * k), ease.in);
    s.phoneSnap();
    st.shake(0.014);
    m.updateMatrixWorld();
    const hw = hinge.getWorldPosition(new THREE.Vector3());
    st.spawnBits(hw, { count: 10, color: 0x2a2a2a, size: 0.004, speed: 0.5, life: 0.6 });
    const tw = top.getWorldPosition(new THREE.Vector3());
    const tq = top.getWorldQuaternion(new THREE.Quaternion());
    hinge.remove(top);
    top.position.copy(tw);
    top.quaternion.copy(tq);
    top.scale.setScalar(m.scale.x);
    st.scene.add(top);
    await wait(150);
    s.whoosh();
    this.active = null;
    st.remove(m);
    st.scene.add(m);
    if (mine) {
      // 왼쪽 아래로 휙 버린다
      const { right } = st.frame();
      const v = right.clone().multiplyScalar(-1.2).add(V(0, -0.1, 0.2));
      st.toss(m, v, 10, 1.2);
      st.toss(top, v.clone().add(V(0, 0.25, -0.1)), 14, 1.2);
    } else {
      // 딜러의 왼쪽 아래 (내가 보기엔 오른쪽)
      const v = V(1.1, -0.1, -0.2);
      st.toss(m, v, 10, 1.2);
      st.toss(top, v.clone().add(V(0, 0.25, 0.1)), 14, 1.2);
      st.gazeAtPlayer();
      st.glovesRest(450);
    }
    await wait(400);
  }

  // ───────── 족쇄 ─────────
  async on_cuffed(e) {
    const st = this.stage;
    const a = this.active;
    const m = a.mesh;
    this.active = null;
    st.temps.delete(m);
    if (e.side === 'dealer') await this._cuffDealer(m);
    else await this._cuffPlayer(m, a.glove);
    this.hud.caption(e.side === 'dealer' ? '⛓️ 딜러에게 족쇄를 채웠다' : '⛓️ 나에게 족쇄가 채워졌다', 'system');
    await wait(500);
    await this.goHome(700);
  }
  /** 내가 딜러에게 (2026-11-14 사용자, 전부 섞여 부드럽게):
   *  암흑시야(가슴)에 쥔 수갑 → 시점은 그대로, 딜러 손이 오기 시작하는 동시에 내가 수갑을 내 앞 네모 칸 위로 아주 조금 내밂 →
   *  거기서 만나 딜러가 가져가는 동안 시점이 딜러도 보이는 쪽으로 → 딜러 오른손이 테이블 밑으로 사라지고 왼손도 같이 내려감,
   *  딜러 시선도 아래(밑에서 스스로 채우듯) → 딜러가 묶인 걸 보여 주는 시점으로 촥 옮기며 묶인 두 손이 평소 손 높이로 올라오며 찰칵찰칵 */
  async _cuffDealer(m) {
    const st = this.stage;
    const s = this.sound;
    const gl = st.dealer.userData.gloves;
    const cu = m.userData;
    const base = st.view('base');
    const sit = st.view('sit');
    const P = V(-0.02, T + 0.07, TZ + 0.58); // 만나는 곳: 내 앞 네모 칸 위
    const under = P.clone().add(V(0, -0.03, -0.035));
    cu.setOpen(1, 0.5);
    st.gazeAt(P);
    // 1) 딜러 오른손이 길게 뻗어 오고, 동시에 내가 가슴에서 수갑을 조금 내민다 — 시선은 그대로
    s.whoosh();
    await Promise.all([
      st.gloveTo('r', under, 640, [-0.15, 0, Math.PI]),
      wait(180).then(() => st.liftArc(m, P, 460, { scale: 1.6, quat: new THREE.Quaternion().setFromEuler(new THREE.Euler(-1.05, 0, 0.1)) })),
    ]);
    s.insert();
    // 2) 가져간다: 손은 테이블 위를 넘어 딜러 쪽 테이블 밑으로 사라지고, 왼손도 같이 내려간다. 시선은 손을 따라 딜러도 보이는 쪽으로
    st.dealerCuffed = true;
    // (2026-11-14 사용자) 테이블을 뚫지 않게: 테이블 위로 높이 들고 가다가 딜러 쪽 테이블 끝을 거의 넘으면 포물선을 그리며 끝 너머 아래로
    const dUnder = { r: V(-0.05, T - 0.12, -0.72), l: V(0.05, T - 0.12, -0.74) };
    const g0 = gl.r.position.clone();
    const m0 = m.position.clone();
    const off = m0.clone().sub(g0);
    const gL0 = gl.l.position.clone();
    const path = new THREE.CatmullRomCurve3(
      [g0, g0.clone().lerp(dUnder.r, 0.35).setY(T + 0.17), V(-0.05, T + 0.15, -0.5), V(-0.05, T + 0.06, -0.65), dUnder.r],
      false,
      'catmullrom',
      0.5,
    );
    const look0 = st.camLook.clone();
    const pos0 = st.camPos.clone();
    const sitLook = sit.look.clone().add(V(0, -0.06, 0));
    const camLook = look0.clone();
    st.gazeAt(V(0, T - 0.05, -0.66)); // 딜러도 테이블 밑 자기 손을 내려다본다
    await animate(
      1150,
      (k, raw) => {
        gl.r.position.copy(path.getPoint(k));
        m.position.copy(gl.r.position).add(off);
        const kl = Math.min(1, Math.max(0, (k - 0.55) / 0.45));
        gl.l.position.lerpVectors(gL0, dUnder.l, kl * kl * (3 - 2 * kl));
        // 시선: 천천히 움직이는 손을 부드럽게 따라가며(테이블 아래로 꺼지는 손까지 따라 내려가지 않는다) 딜러가 보이는 곳으로
        const hand = gl.r.position.clone();
        hand.y = Math.max(hand.y, T + 0.08);
        const want = look0.clone().lerp(hand, 0.65).lerp(sitLook, Math.min(1, raw * raw * 1.1));
        camLook.lerp(want, 0.12);
        st.camLook.copy(camLook);
        const kc = raw * raw * (3 - 2 * raw);
        st.camPos.lerpVectors(pos0, sit.pos, kc);
      },
      ease.inOut,
    );
    // 테이블 밑에서 스스로 채운다 (보이지 않음)
    cu.setOpen(0, 0);
    cu.setOpen(1, 0);
    m.position.copy(CUFF_POINT).add(V(0, -0.2, 0));
    m.rotation.set(0, 0, 0);
    m.scale.setScalar(1.7);
    await wait(180);
    // 3) 묶인 걸 보여 주는 시점으로 촥 — 그동안 묶인 두 손이 평소 손 높이까지 올라오며 찰칵찰칵
    const rest = st.gloveRestPose();
    const h0 = { r: gl.r.position.clone(), l: gl.l.position.clone() };
    const q0 = { r: gl.r.quaternion.clone(), l: gl.l.quaternion.clone() };
    const qT = { r: new THREE.Quaternion().setFromEuler(rest.r.rot), l: new THREE.Quaternion().setFromEuler(rest.l.rot) };
    const mm0 = m.position.clone();
    // (2026-11-15 사용자) 처음 손이 올라올 때는 소리 없음 — 찰칵찰칵은 올라온 뒤 양옆으로 벌릴 때만
    await Promise.all([
      st.cameraTo(CUFF_VIEW, 480, ease.out),
      animate(560, (k) => {
        for (const kk of ['r', 'l']) {
          gl[kk].position.lerpVectors(h0[kk], rest[kk].pos, k);
          gl[kk].quaternion.slerpQuaternions(q0[kk], qT[kk], k);
        }
        m.position.lerpVectors(mm0, CUFF_POINT, k);
      }, ease.out),
    ]);
    st.glovesRest(120);
    await this._hold('cuff');
    this.cuffMesh.dealer = m;
    st.add(m);
    await wait(200);
    // 양옆으로 손을 벌려 보지만 수갑이 풀리지 않는다 — 짤그랑 두 번
    await this._clink('dealer', 2);
    await wait(500);
    st.gazeAtPlayer();
  }
  /** 딜러가 나에게 (GIF 7, 2026-11-13): 수갑을 쥔 손이 테이블 위로 길게 뻗어 오는 동안 내 고개가 왼쪽 아래로 확 돌아가고,
   *  손은 테이블 내 쪽 왼편(내 왼손 자리)에 수갑을 탁 채워 놓고 곧바로 빠진다. 수갑은 테이블 위에 놓인 채 보인다 */
  async _cuffPlayer(m, gloveKey) {
    const st = this.stage;
    const k = gloveKey ?? 'r';
    const gl = st.dealer.userData.gloves[k];
    const cu = m.userData;
    await st.look('sit', 450);
    const P = st.playerCuffPoint();
    // (2026-11-13 사용자) 내가 직접 왼손에만 끼고 있는 모양: 왼손목에 걸린 고리(고리 축 = 내 팔 방향)를 축으로, 사슬과 나머지 고리는 위로 서 있다
    const q1 = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, Math.PI / 2));
    const SC1 = 1.5;
    const P1 = this._cuffPos(P, Math.PI / 2, SC1);
    st.gazeAt(P);
    const m0 = m.position.clone();
    const mq0 = m.quaternion.clone();
    const s0 = m.scale.x;
    const off = V(0.02, 0.035, -0.06);
    animate(450, (kk) => cu.setOpen(0, 0.7 * kk));
    // 손이 볼록한 곡선으로 넘어오고(0.75초), 고개는 중간부터 왼쪽 아래로 홱 (0.22초)
    await Promise.all([
      animate(
        750,
        (kk) => {
          const p = m0.clone().lerp(P1, kk);
          p.y += Math.sin(kk * Math.PI) * 0.16;
          m.position.copy(p);
          m.quaternion.slerpQuaternions(mq0, q1, Math.min(1, kk * 1.2));
          m.scale.setScalar(s0 + (SC1 - s0) * kk);
          gl.position.copy(p).add(off);
        },
        ease.inOut,
      ),
      wait(430).then(() => st.cameraTo(st.playerCuffView(), 240, ease.inOut)),
    ]);
    await this._hold('cuffMe');
    // 철컥 — 고리가 닫히고, 손은 바로 빠진다
    await animate(80, (kk) => cu.setOpen(0, 0.7 * (1 - kk)));
    st.unholdSway(m, true); // 손을 떠나 테이블에 놓였다
    this.sound.clank();
    st.headKick(-0.01);
    this.cuffMesh.player = m;
    st.add(m);
    st.glovesRest(380);
    st.gazeAtPlayer();
    // 수갑을 내려다본 채 잠깐 (시선이 아주 천천히 흐른다) → 철컥철컥
    const v = st.playerCuffView();
    st.cameraTo({ pos: v.pos.clone().add(V(0.012, 0.004, 0)), look: v.look.clone().add(V(0.03, 0, -0.02)) }, 1300, ease.out);
    await wait(350);
    await this._clink('player', 2);
    await wait(600);
  }

  /** 내 왼손목(P)에 걸린 고리를 축으로 수갑을 ang(라디안, 90도 = 나머지 고리가 똑바로 위) 만큼 세웠을 때의 수갑 자리 */
  _cuffPos(P, ang, sc) {
    return V(P.x + 0.047 * sc * Math.cos(ang), P.y + 0.016 * sc + 0.047 * sc * Math.sin(ang), P.z);
  }

  // ───────── 톱 ─────────
  async on_sawReady(e) {
    const st = this.stage;
    const s = this.sound;
    const a = this.active;
    const m = a.mesh;
    const mine = e.side === 'player';
    const L = m.userData.length ?? 0.12;
    const blade = m.userData.blade;
    const SC = 1.4;
    const basis = (X, Y, Z) => new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(X.clone().normalize(), Y.clone().normalize(), Z.clone().normalize()));
    st.gun.updateMatrixWorld();
    const cutLocal = st.gun.userData.cutLocal.clone(); // 잘리는 자리: 펌프 바로 앞 (떨어져 나가는 조각과 같은 자리)

    if (mine) {
      // (2026-11-13 GIF `내가톱사용연출…가까워짐.gif`, 0.05초 단위로 맞춤)
      //  0.0~0.5초: 암흑시야(가슴 오른쪽 아래)에서 톱이 반시계로 도는 시계침처럼 세워지며 올라오고, 그동안 접힌 날을 빠르게 펼친다
      //  0.3~1.0초: 총을 비스듬히 세워 들고(총구는 앞·살짝 오른쪽 위), 긴장해서 시점이 낮게·가깝게 + 화면이 살짝 기운다
      //  1.0~1.35초: 톱이 계속 반시계로 돌아 총열을 가로질러 내려와 닿는다 (손잡이 오른쪽 아래, 날 끝 왼쪽 위)
      //  사각사각 → 잘리는 순간 저항이 없어져 톱이 툭 내려가고 총열 조각이 떨어진다 → 천천히 줌아웃·기울기 복귀 → 잘린 총구를 보여 준다
      const bv = st.view('base');
      const F = bv.look.clone().sub(bv.pos).normalize();
      const R = new THREE.Vector3().crossVectors(F, UP).normalize();
      const U = new THREE.Vector3().crossVectors(R, F).normalize();
      // 화면 평면에서 각도 th(라디안, 0 = 오른쪽, 90도 = 위)로 날이 향하는 톱. 톱니(-y)는 시계 방향 쪽(세웠을 때 왼쪽)
      const sawQ = (th, lean = 0) => {
        const X = R.clone().multiplyScalar(Math.cos(th)).addScaledVector(U, Math.sin(th)).addScaledVector(F, lean).normalize();
        const Y = R.clone().multiplyScalar(Math.sin(th)).addScaledVector(U, -Math.cos(th));
        Y.addScaledVector(X, -Y.dot(X)).normalize();
        return basis(X, Y, new THREE.Vector3().crossVectors(X, Y));
      };
      const rad = (d) => (d * Math.PI) / 180;

      // 총을 든 자세에서의 잘리는 자리
      const gp = st.gunPose('saw');
      const cut = cutLocal.clone().applyQuaternion(gp.quat).add(gp.pos);
      const mid = (L * SC) / 2;
      const H_OFF = 0.011 * SC + 0.011; // 톱니 줄이 총열 윗면에 닿는 높이
      // (2026-11-14 사용자) 비스듬히 말고 총열을 "잘리는 쪽으로" 직각으로 썬다:
      // 날의 면이 총열 방향과 수직, 톱니는 총의 윗면을 향해 아래로, 손잡이는 화면 오른쪽
      const gB = V(0, 0, -1).applyQuaternion(gp.quat).normalize(); // 총열 방향
      const gY = V(0, 1, 0).applyQuaternion(gp.quat);
      gY.addScaledVector(gB, -gY.dot(gB)).normalize(); // 총 윗면 = 톱 등 쪽
      const gX = new THREE.Vector3().crossVectors(gY, gB).normalize(); // 날이 뻗는 쪽
      if (gX.dot(R) > 0) gX.negate(); // 날 끝은 왼쪽, 손잡이는 오른쪽
      const qCut = basis(gX, gY, new THREE.Vector3().crossVectors(gX, gY));
      const atCut = (o, sink = 0) => cut.clone().addScaledVector(gX, -mid + o).addScaledVector(gY, H_OFF - sink);

      const p0 = m.position.clone();
      const q0 = m.quaternion.clone();
      const s0 = m.scale.x;
      const pUp = st.viewPointOf(bv, 0.42, 0.14, -0.1); // 세워 든 톱의 손잡이 자리 (화면 오른쪽, 손잡이는 화면 아래 밖)
      // 화면 오른쪽 아래 밖을 지나 올라온다 (보이는 곳에서 옆으로 누운 채 지나가지 않게)
      const pIn = pUp.clone().addScaledVector(R, -0.04).addScaledVector(U, -0.17);
      const sway = (t, a = 1) => R.clone().multiplyScalar(Math.sin(t * 7.1) * 0.004 * a).addScaledVector(U, Math.sin(t * 5.3 + 1) * 0.003 * a);
      const roll0 = st.roll || 0;
      const rollTo = (r, ms, e = ease.inOut) => {
        const a0 = st.roll || 0;
        return animate(ms, (k) => (st.roll = a0 + (r - a0) * k), e);
      };

      // 1) 올라오며 반시계로 세우고 날을 빠르게 펼친다 (0.52초)
      s.whoosh();
      let clacked = false;
      st.follow(m, 0.5);
      // (2026-11-14 사용자) 톱을 펼치기 전부터 이미 왼손으로 총을 들고 오고 있다
      const gunLift = st.moveGun('saw', 640);
      // 시점: 총을 드는 동안 낮게·가깝게 다가가며 살짝 오른쪽으로 기운다 (긴장)
      // (2026-11-14 사용자, GIF) 고개만 숙이지 않고 살짝 오른쪽으로도 돌린 채 썬다
      const sv = { pos: bv.pos.clone().addScaledVector(U, -0.035).addScaledVector(F, 0.05).addScaledVector(R, 0.02), look: bv.look.clone().lerp(cut, 0.35).addScaledVector(R, 0.07) };
      // (2026-11-14 사용자) 줌은 여기서 하지 않는다 — 톱질을 시작할 때부터 천천히
      const camIn = wait(450).then(() => Promise.all([st.cameraTo(sv, 800, ease.out), rollTo(roll0 - 0.045, 800, ease.out)]));
      await animate(520, (_, t) => {
        const k = ease.out(t);
        const u = 1 - k;
        m.position.copy(p0).multiplyScalar(u * u).addScaledVector(pIn, 2 * u * k).addScaledVector(pUp, k * k);
        m.scale.setScalar(s0 + (SC - s0) * Math.min(1, t * 2.5));
        const th = rad(25) + (rad(95) - rad(25)) * ease.inOut(t);
        // 처음부터 화면을 마주 본 채(시계침처럼) 돈다 — 가슴에서 쥔 방향은 첫 순간(화면 밖)에만 섞인다
        m.quaternion.slerpQuaternions(q0, sawQ(th, -0.1), Math.min(1, t * 8));
        // 날은 올라오는 도중(0.15~0.45)에 빠르게 펼쳐진다
        const uf = Math.min(1, Math.max(0, (t - 0.35) / 0.3));
        if (uf > 0 && !clacked) {
          clacked = true;
          s.bladeTick(); // (2026-11-14 사용자) 내 톱은 파일 말고 간단한 "틱"
        }
        blade.rotation.z = (m.userData.closedAngle ?? -Math.PI) * (1 - ease.out(uf));
      }, ease.linear);
      // 2) (2026-11-14 사용자) 펼친 뒤 오른쪽으로 과하게 흔들리던 멈춤 없이 — 펼치고 약 0.4초 뒤 곧바로 썰기 시작
      // 3) 계속 반시계로 돌며 총열을 가로질러 내려와 닿는다 (0.35초)
      const pFrom = m.position.clone();
      const pTo = atCut(0);
      const pMid = pFrom.clone().lerp(pTo, 0.5).addScaledVector(U, 0.05).addScaledVector(F, -0.02);
      s.whoosh();
      const qFrom = m.quaternion.clone();
      await animate(250, (_, t) => {
        const k = ease.inOut(t);
        const u = 1 - k;
        m.position.copy(pFrom).multiplyScalar(u * u).addScaledVector(pMid, 2 * u * k).addScaledVector(pTo, k * k);
        m.quaternion.slerpQuaternions(qFrom, qCut, k);
      }, ease.linear);
      await gunLift;
      await this._hold('saw');
      // 4) 쇠 파이프를 써는 소리 — 오른손으로 빠르게 밀고 당긴다. 썰릴수록 총열·탄창 관을 지나 깊이 파고든다
      const N = 8;
      // 톱질을 시작하면서부터 잘릴 때까지 천천히 줌인 (잘린 뒤 갑자기 바뀌는 줌은 없다)
      st.zoomTo(1.3, N * 160 + 200);
      for (let i = 0; i < N; i++) {
        s.sawStroke(0.08, false);
        wait(80).then(() => s.sawStroke(0.08, true));
        const sink = 0.0036 * i;
        await animate(80, (k) => {
          m.position.copy(atCut(0.05 * Math.sin(k * Math.PI), sink));
          m.quaternion.copy(qCut);
          st.roll = roll0 - 0.045 + Math.sin(k * Math.PI) * 0.004;
        }, ease.linear);
        await animate(80, (k) => {
          m.position.copy(atCut(-0.05 * Math.sin(k * Math.PI), sink));
          st.roll = roll0 - 0.045 - Math.sin(k * Math.PI) * 0.004;
        }, ease.linear);
        if (i % 2 === 0) st.spawnBits(cut.clone().addScaledVector(U, 0.012), { count: 4, color: 0xb0b0b0, size: 0.0035, speed: 0.5, life: 0.6 });
      }
      // 5) 잘렸다: 저항이 없어진 톱이 총열을 지나쳐 내려간다 — 돋보기를 내려칠 때처럼 아주 살짝 시계침 돌듯 원을 그리며(날 끝이 아래로),
      //    멈추지 않고 느려지다가 → 살짝 다시 올라올 듯하다가 → 그대로 오른쪽 아래로 내려가며 버려져 사라진다
      // 떨어진 조각이 실제로 닿는 순간에 소리: 테이블이면 툭, 바닥이면 땡그랑
      st.fallBarrelTip((floor) => (floor ? s.metalDrop(0) : s.metalThud()));
      const pc = m.position.clone();
      const qc = m.quaternion.clone();
      const gZ = new THREE.Vector3().crossVectors(gX, gY).normalize();
      const swing = (a) => new THREE.Quaternion().setFromAxisAngle(gZ, -a).multiply(qc);
      await animate(300, (_, t) => {
        // 지나쳐 내려감(감속) → 끝 무렵 아주 살짝 되올라옴
        const down = ease.out(Math.min(1, t / 0.75));
        const up = t > 0.7 ? Math.sin(((t - 0.7) / 0.3) * Math.PI * 0.5) * 0.18 : 0;
        const d = down - up * down;
        m.position.copy(pc).addScaledVector(gY, -0.05 * d).addScaledVector(U, -0.012 * d).addScaledVector(gX, -0.01 * d);
        m.quaternion.copy(swing(0.16 * d));
      }, ease.linear);
      this.active = null;
      if (st.followObj === m) st.follow(null);
      st.toss(m, V(0.3, -0.45, 0.2), 1.6, 0.9);
      // 6) 잘린 총구를 본다 (GIF 6, 2026-11-14 사용자): 멈칫 없이 한 흐름 — 손목을 돌리며 잘린 끝(두 구멍)을 눈 가까이 천천히 가져와
      //    크게 보여 주고(그동안에도 아주 천천히 움직인다) → 들었던 쪽으로 다시 내리며 → 테이블 제자리에 놓는다.
      //    시점·줌·기울기는 그동안 천천히 원래대로
      st.zoomTo(1, 1800);
      st.cameraTo(bv, 1800, ease.inOut);
      rollTo(roll0, 1800);
      const bfw = bv.look.clone().sub(bv.pos).normalize();
      const bright = new THREE.Vector3().crossVectors(bfw, UP).normalize();
      const bup = new THREE.Vector3().crossVectors(bright, bfw).normalize();
      const sdir = bfw.clone().multiplyScalar(-0.86).addScaledVector(bright, 0.12).addScaledVector(bup, 0.48).normalize(); // 잘린 끝이 내 눈을 본다
      const cutEnd = st.viewPointOf(bv, 0.12, 0.006, -0.008);
      const showQ = st.tipPose(cutEnd, sdir, V(0.25, -1, 0)).quat;
      const show = { pos: cutEnd.clone().sub(cutLocal.clone().applyQuaternion(showQ)), quat: showQ };
      // 보여 주는 동안 아주 천천히 흘러가는 자세 (조금 더 기울며 살짝 내려감)
      const tw = (q, ax, a) => q.clone().multiply(new THREE.Quaternion().setFromAxisAngle(ax, a));
      const show2 = { pos: show.pos.clone().addScaledVector(bup, -0.008).addScaledVector(bright, 0.006), quat: tw(showQ, V(0, 0, 1), -0.08) };
      st.follow(st.gun, 0.8);
      const g0p = st.gun.position.clone();
      const g0q = st.gun.quaternion.clone();
      const k1 = { pos: g0p.clone().lerp(show.pos, 0.35).addScaledVector(bup, 0.03).addScaledVector(bright, 0.02), quat: tw(g0q.clone().slerp(showQ, 0.3), V(0, 0, 1), 0.25) };
      const k2 = { pos: g0p.clone().lerp(show.pos, 0.75).addScaledVector(bup, 0.02), quat: tw(g0q.clone().slerp(showQ, 0.75), V(0, 0, 1), 0.1) };
      // 내릴 때는 들었던 쪽(오른쪽 아래)으로 돌아가다가 → 그대로 테이블로
      const down1 = { pos: show2.pos.clone().lerp(g0p, 0.55).addScaledVector(bup, -0.03), quat: showQ.clone().slerp(g0q, 0.55) };
      await st.gunPath([[k1, 1], [k2, 1], [show, 1.1], [show2, 2.2], [down1, 1.0]], 2400 * 0.85, (t) => 0.75 * t + 0.25 * t * t * (3 - 2 * t));
      // (2026-11-14 사용자) 테이블에는 [내려놓기] 를 누를 때처럼 빠르게 툭 — 조심스럽게 놓지 않는다
      {
        const rest = st.gunPose('rest');
        const above = { pos: rest.pos.clone().add(V(0, 0.05, 0.02)), quat: rest.quat };
        await st.gunPath([[above, 1.4], [rest, 0.6]], 400, (t) => 0.6 * t + 0.4 * t * t);
      }
      this.sound.thud();
      st.follow(null);
    } else {
      // 딜러 (2026-11-14 사용자, GIF 7 0.1초 단위 다시):
      // 가져올 때부터 거꾸로 쥔 톱(날 끝 아래) → 쥔 손이 박을 자리(총열 오른쪽) 바로 위로 자연스럽게 옮겨 가는 동안 동시에 날이 철컥 펼쳐진다 →
      // 그대로 곧게 아래로 팍 박는다. 날 면은 총열과 직각(테이블에서 보면 비스듬히), 톱니는 그을 방향(내 왼쪽)을 본다 →
      // 잠깐 → 박힌 채 총열을 가로질러 그어 벤다(총열에 걸리는 순간 살짝 버티다 끊김) → 잘린 조각은 딜러 네모 칸 쪽으로 → 뽑아서 버림.
      // 딜러는 가져온 뒤로 계속 나를 본다
      const d = st.dealer.userData;
      a.glove = 'r';
      st.unholdSway(m); // 큰 동작이라 미세 흔들림은 서서히 끈다
      st.handPose.r = 'fist'; // 흔들림을 꺼도 손은 계속 주먹으로 쥐고 있다
      st.gazeAtPlayer();
      const gr = d.gloves.r;
      const HOFF = V(0, 0.105, -0.015); // _dealerHold('saw').off — 손잡이 가운데를 쥔 주먹
      st.gun.updateMatrixWorld();
      const C = st.gun.localToWorld(cutLocal.clone());
      const gd = V(0, 0, -1).applyQuaternion(st.gun.quaternion).setY(0).normalize(); // 총구 방향(테이블 위)
      const side = new THREE.Vector3().crossVectors(gd, UP).normalize(); // 총구를 볼 때 오른쪽 (= 내 기준 오른쪽)
      const BL = L * SC;
      // 박힌 톱의 방향: 날(+x)은 아래로, 그을 때 손잡이가 앞서도록 날 끝은 살짝 뒤(+side)로 / 톱니(-y)는 그을 방향(-side)
      const stabQ = (lean) => {
        const X = V(0, -1, 0).addScaledVector(side, lean).normalize();
        const Y = side.clone().addScaledVector(X, -side.dot(X)).normalize();
        return basis(X, Y, new THREE.Vector3().crossVectors(X, Y));
      };
      const DEPTH = 0.018; // 날 끝이 테이블 속으로 들어가는 깊이
      const tipAt = (p, lean) => p.clone().addScaledVector(V(0, -1, 0).addScaledVector(side, lean).normalize(), -BL); // 날 끝 p → 경첩 자리
      const SIDE = TUNE.dSawSide;
      const Tip = C.clone().addScaledVector(side, SIDE).setY(T - DEPTH); // 총열 오른쪽 테이블
      const LEAN0 = 0.18;
      const hingeStab = tipAt(Tip, LEAN0);
      const hingeAbove = hingeStab.clone().add(V(0, TUNE.dSawUp, 0)).addScaledVector(side, 0.012);
      const LEN = TUNE.dSawLen;
      // 시점 (2026-11-14 사용자 2차): 박기 전까지는 내 시점이 그대로. 박는 순간 총 위(펌프 뒤)에 낮게 붙는데,
      // 처음부터 긋는 길 전체(박는 곳 ~ 그어 지나가는 곳)가 한 화면에 담기게 — 긋는 동안 옆으로 따라가지 않는다
      const mid = -(LEN - SIDE) / 2 + SIDE / 2; // 긋는 길의 가운데 (side 방향)
      void mid;
      // (2026-11-14 사용자 3차) 박는 순간의 시점 = 사용자가 자유 카메라로 맞춘 좌표 (화면 852x343 가로)
      const camA = { pos: V(-0.14, 1.011, 0.085), look: V(0.037, 0.825, -0.162) };

      // 1) 박을 자리 위로 손을 옮기며 동시에 날을 펼친다 (한 곡선 0.7초). 손은 위로 볼록하게, 끝에서 감속.
      //    (2026-11-14 사용자 2차) 작용·반작용처럼 날 끝이 오른쪽으로 조금 더 갔다가 → 기다리는 동안 슬며시 되돌아와 조준
      const p0 = m.position.clone();
      const q0 = m.quaternion.clone();
      const OVER = 0.022; // 지나치는 거리
      const LEAN_OVER = LEAN0 + 0.16; // 지나칠 때 날 끝이 더 오른쪽으로 기욺
      const above = (o) => hingeAbove.clone().addScaledVector(side, o);
      const pMid = p0.clone().lerp(hingeAbove, 0.5).add(V(0, 0.07, 0.02));
      let clacked = false;
      await animate(700, (k, t) => {
        const u = 1 - k;
        m.position.copy(p0).multiplyScalar(u * u).addScaledVector(pMid, 2 * u * k).addScaledVector(above(OVER), k * k);
        m.scale.setScalar(m.scale.x + (SC - m.scale.x) * Math.min(1, t * 3));
        m.quaternion.slerpQuaternions(q0, stabQ(LEAN_OVER), ease.inOut(t));
        // 날: 0.1~0.55 구간에 손목을 털 듯 펼쳐진다 (끝에서 철컥)
        const uf = Math.min(1, Math.max(0, (t - 0.1) / 0.45));
        if (uf > 0.85 && !clacked) {
          clacked = true;
          s.mechClack();
        }
        blade.rotation.z = (m.userData.closedAngle ?? -Math.PI) * (1 - ease.inOut(uf));
        gr.position.copy(m.position).add(HOFF);
      }, ease.out);
      blade.rotation.z = 0;
      // 기다림(약 0.8초): 처음 0.6초 동안 슬며시 되돌아와 박을 자리를 조준하고, 나머지는 거의 가만히 (미세하게 떨림)
      const W1 = TUNE.dSawWait1;
      await animate(W1, (_, t) => {
        const back = ease.inOut(Math.min(1, t / 0.75));
        const wob = Math.sin(t * Math.PI * 3) * 0.002 * (1 - t);
        m.position.copy(above(OVER * (1 - back) + wob));
        m.quaternion.copy(stabQ(LEAN_OVER + (LEAN0 - LEAN_OVER) * back));
        gr.position.copy(m.position).add(HOFF);
      }, ease.linear);
      // 2) 곧게 아래로 팍 — (2026-11-14 사용자 24차) 거의 순간이동처럼 보였다 → 박는 동작을 0.12초에서 0.3초로 늘리고,
      //    시점도 컷이 아니라 박는 동작과 함께 출발해 사용자 시점(camA)으로 빠르게 이동해 박히는 순간 도착한다
      const w0 = m.position.clone();
      const STAB_MS = 300;
      st.camDirect = true; // 빠른 이동 중에 시선이 늦게 따라가거나 컷으로 바뀌지 않게
      await Promise.all([
        animate(STAB_MS, (k) => {
          m.position.lerpVectors(w0, hingeStab, k);
          gr.position.copy(m.position).add(HOFF);
        }, ease.in),
        st.cameraTo(camA, STAB_MS, ease.inOut),
        st.zoomTo(TUNE.dSawZoom, STAB_MS),
      ]);
      st.camDirect = false;
      s.bladeStab(); // 날이 단단한 나무 테이블에 "턱"
      st.headKick(-0.012);
      st.spawnBits(V(Tip.x, T + 0.004, Tip.z), { count: 7, color: 0x1a4a44, size: 0.0035, speed: 0.4, life: 0.5 });
      await this._hold('dealerSaw');
      // 박힌 채 0.8초 (시점은 그대로, 아주아주 살짝 줌 아웃)
      st.zoomTo(TUNE.dSawZoom - 0.04, TUNE.dSawWait2 + 300);
      await wait(TUNE.dSawWait2);
      // 3) 박힌 채 총열을 가로질러 내 왼쪽으로 한 번에 쌱 긋고 한 번에 멈춘다 (버벅임 없음)
      const hit = SIDE / LEN; // 총열 자리 (진행 비율)
      let cutDone = false;
      await animate(230, (k) => {
        const lean = LEAN0 + 0.1 * k;
        const tip = Tip.clone().addScaledVector(side, -LEN * k);
        m.position.copy(tipAt(tip, lean));
        m.quaternion.copy(stabQ(lean));
        gr.position.copy(m.position).add(HOFF);
        if (!cutDone && k >= hit) {
          cutDone = true;
          s.sawSlash();
          st.slideCutPiece(260);
          s.metalThud(); // 잘린 쇠토막이 테이블에 쿵
          st.spawnBits(C.clone().add(V(0, 0.01, 0)), { count: 8, color: 0x999999, size: 0.004, speed: 0.6, life: 0.6 });
        }
      }, (t) => 1 - (1 - t) * (1 - t) * (1 - t));
      if (!cutDone) {
        s.sawSlash();
        st.slideCutPiece(260);
      }
      await wait(650);
      // 4) 톱을 슥 위로 뽑으면서 그대로 딜러 옆(어둠)으로 버리고, 시선은 제자리로
      const back = Promise.all([this.goHome(420), st.zoomTo(1, 420)]);
      const pu0 = m.position.clone();
      const up1 = pu0.clone().add(V(-0.05, 0.2, -0.08));
      await animate(200, (k) => {
        m.position.lerpVectors(pu0, up1, k);
        gr.position.copy(m.position).add(HOFF);
      }, ease.in);
      this.active = null;
      s.whoosh();
      st.handPose.r = null;
      st.toss(m, V(-1.3, 1.0, -1.2), 10, 1.4);
      await Promise.all([st.glovesRest(450), back]);
      st.gazeAtPlayer();
    }
    this.hud.caption(mine ? '🪚 총열을 잘라냈다 — 다음 실탄 피해 2' : '🪚 딜러가 총열을 잘라냈다', 'system');
    await wait(500);
    await this.goHome(500);
  }

  // ───────── 맥주 (탄 빼내기) ─────────
  async on_eject(e) {
    const st = this.stage;
    const s = this.sound;
    const a = this.active;
    const m = a.mesh;
    const { setTab, hole } = m.userData;
    // 칙 — 따개만 들었다 눕힌다 (마시는 구멍은 그 사람 쪽)
    const openCan = async () => {
      await animate(110, (k) => setTab(1.15 * k), ease.out);
      s.canOpen();
      hole.visible = true;
      await animate(160, (k) => setTab(1.15 * (1 - k) + 0.15 * k), ease.inOut);
    };
    if (e.side === 'player') {
      // (GIF 3, 2026-11-13) 가슴에서 올라온 캔을 얼굴 앞에 세워 들고 칙 → 입으로 가져가며 고개를 천장이 보일 만큼 뒤로 젖혀 꿀꺽꿀꺽(약 1.3초) →
      // 고개가 돌아오고 캔은 화면 아래로 내려 툭 버린다 → 총을 평소처럼 집어 든 자세에서 펌프를 당겨 탄을 뺀다
      const v0 = st.view('base');
      const flat = v0.look.clone().sub(v0.pos).setY(0).normalize();
      const right = new THREE.Vector3().crossVectors(flat, UP);
      const yaw = new THREE.Quaternion().setFromUnitVectors(V(0, 0, 1), flat.clone().negate());
      const hold = st.viewPointOf(v0, 0.27, 0.0, -0.035);
      const tq = new THREE.Quaternion();
      const te = new THREE.Euler();
      // (2026-11-13 사용자) 실제로 캔을 들고 있는 손처럼: 들고 있는 내내 아주 조금씩 흔들리고, 각 동작은 멈췄다 출발하지 않고 이어진다
      st.holdSway(m, { amp: 1.35 });
      // 가슴에서 올라오며 살짝 기울어 있던 캔이 얼굴 앞에서 세워진다
      const qHold = yaw.clone().multiply(tq.setFromEuler(te.set(0.1, 0, -0.07)));
      await moveTo(m, { pos: hold, quat: qHold, scale: 1.15 }, 300, ease.out);
      // 칙 — 손가락으로 따개를 들어 올리는 힘에 캔이 살짝 눌렸다 돌아오고, 그대로 입 쪽으로 조금씩 흘러가기 시작한다
      const pOpen = m.position.clone();
      const qOpen = m.quaternion.clone();
      const press = animate(
        420,
        (k, raw) => {
          const b = Math.sin(Math.min(1, raw / 0.7) * Math.PI);
          m.position.copy(pOpen).add(V(0, -0.005 * b + 0.006 * raw * raw, 0.004 * raw * raw));
          m.quaternion.copy(qOpen).multiply(tq.setFromEuler(te.set(-0.07 * b, 0.02 * b, 0.04 * b - 0.05 * raw)));
        },
        ease.linear,
      );
      await Promise.all([openCan(), press]);
      // 고개를 젖힌 시선: 수평보다 35도쯤 위 (천장이 보인다). 눈은 아주 조금 뒤로
      const upPos = v0.pos.clone().add(V(0, 0.01, 0.03));
      const ang = (35 * Math.PI) / 180;
      const upView = { pos: upPos, look: upPos.clone().addScaledVector(flat, Math.cos(ang)).add(V(0, Math.sin(ang), 0)) };
      // 캔은 입에 댄 채: 윗면(구멍)이 나를 보고, 화면 아래 가운데에 크게
      const fwU = upView.look.clone().sub(upView.pos).normalize();
      const upU = new THREE.Vector3().crossVectors(right, fwU).normalize();
      const axis = fwU.clone().multiplyScalar(-0.8).addScaledVector(upU, 0.6).normalize(); // 캔 윗면이 향하는 쪽
      const drinkQ = new THREE.Quaternion().setFromUnitVectors(UP, axis).multiply(yaw);
      const drinkP = upView.pos.clone().addScaledVector(fwU, 0.2).addScaledVector(upU, -0.085);
      // 입으로: 몸 쪽으로 당기며 들어 올리는 한 곡선 (중간에 멈추지 않는다). 고개는 조금 늦게 따라 젖혀진다
      const lift = m.position.clone().lerp(drinkP, 0.45).add(V(0, 0.015, 0.02));
      const qMid = m.quaternion.clone().slerp(drinkQ, 0.4);
      await Promise.all([
        st.flow([{ obj: m, keys: [{ pos: lift, quat: qMid }, { pos: drinkP, quat: drinkQ }], w: [0.9, 1.1] }], 560, ease.inOut),
        wait(120).then(() => st.cameraTo(upView, 470, ease.inOut)),
      ]);
      // (2026-11-14 사용자 24차) 꿀떡 2번 — 삼킬 때마다 고개(시선)와 캔이 위로 한 번씩 출렁, 마실수록 캔이 조금씩 더 기운다 (한 흐름)
      const GULPS = 2;
      const GULP_MS = 480;
      let gulped = 0;
      const tiltAx = right.clone();
      await animate(
        GULPS * GULP_MS,
        (k, raw) => {
          const ph = raw * GULPS;
          while (gulped < GULPS && ph >= gulped) {
            s.gulp();
            gulped++;
          }
          const bob = Math.pow(Math.sin((ph % 1) * Math.PI), 2);
          m.position.copy(drinkP).addScaledVector(upU, bob * 0.01 + raw * 0.004).addScaledVector(fwU, -bob * 0.004);
          m.quaternion.copy(tq.setFromAxisAngle(tiltAx, 0.16 * raw + 0.05 * bob)).multiply(drinkQ);
          st.camLook.copy(upView.look).add(V(0, 0.022 * bob + 0.012 * raw, 0));
        },
        ease.linear,
      );
      // 고개가 돌아오는 것과 같이 캔은 화면 아래로 내려가고, 내려가는 그 흐름 그대로 툭 놓는다
      const low = st.viewPointOf(v0, 0.26, 0.02, -0.11);
      await Promise.all([
        st.cameraTo(v0, 400, ease.inOut),
        st.flow([{ obj: m, keys: [{ pos: m.position.clone().lerp(low, 0.5).add(V(0, 0.01, 0)), quat: m.quaternion.clone().slerp(yaw, 0.6) }, { pos: low, quat: yaw }] }], 340, ease.in),
      ]);
      this.active = null;
      if (st.followObj === m) st.follow(null);
      s.whoosh();
      st.toss(m, V(0.15, -0.5, 0.5), 5, 1.2);
      await wait(180);
      // 탄 빼기: 총을 집을 때와 똑같이 들어서(기본 시선, 든 자세) 펌프를 당긴다 — 딜러를 쏜 뒤 탄피를 뺄 때와 같은 손 모양
      st.follow(st.gun, 1);
      const gTilt = this._gk('pickTilt');
      const held = st.gunPose('held');
      const gmid = { pos: gTilt.pos.clone().lerp(held.pos, 0.5).add(V(0, 0.05, 0)), quat: gTilt.quat.clone().slerp(held.quat, 0.5) };
      s.whoosh();
      await st.gunPath([[gTilt, 0.7], [gmid, 1], [held, 1.1]], 640, ease.inOut);
      await this._hold('eject');
      await wait(250);
      // 펌프를 끝까지 당기면 탄이 튀어나간다 — 무슨 탄인지는 글로 알려 주지 않는다 (튀어나간 탄 색을 보고 안다)
      await st.pump({ eject: e.shell });
      if (this.tally) this.tally = { ...this.tally, [e.original]: this.tally[e.original] - 1 };
      await wait(650);
      await this._gunToTable(600);
      st.follow(null);
      s.thud();
      await this.goHome(450);
    } else {
      // 딜러: 왼손으로 캔을 들고 칙 → 고개를 들며 마시고 → 고개가 내려오면서 (내 기준) 오른쪽으로 휙 버리고,
      // 그와 동시에 오른손이 바로 펌프로 가서 당긴다 (총은 그대로 테이블 위)
      const d = st.dealer.userData;
      // 맥주는 왼손으로 가져온다 (_dealerHand) — 오른손은 펌프를 당길 손
      // (2026-11-14 사용자 24차) 아이템은 오른손으로만 집는다 → 캔을 든 오른손이 마시고, 버린 뒤 그 손이 곧장 펌프로
      const k = a.glove ?? 'r';
      const pk = 'r';
      const tx = k === 'r' ? -1 : 1; // 캔을 버리는 쪽 (쥔 손 바깥쪽)
      const gk = d.gloves[k];
      const hold = m.position.clone();
      const flip = m.quaternion.clone(); // 구멍이 딜러 쪽
      st.gazeAt(hold);
      // 칙 — 따는 힘에 캔이 살짝 눌렸다 돌아온다 (손도 같이)
      const g0 = gk.position.clone();
      await Promise.all([
        openCan(),
        animate(300, (t) => {
          const b = Math.sin(t * Math.PI) * 0.005;
          m.position.copy(hold).add(V(0, -b, 0));
          gk.position.copy(g0).add(V(0, -b, 0));
        }, ease.linear),
      ]);
      // 입으로 들어 올리며 기울이고, 고개는 같이 젖혀진다 — 하나의 곡선 (중간에 멈추지 않는다)
      const mouth = st.headPos().add(V(0.02, -0.15, 0.25));
      st.gazeOn = false;
      const hq0 = d.head.rotation.x;
      const tilt = new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), -1.75).multiply(flip);
      const drinkAt = mouth.clone().add(V(0, 0.05, -0.02));
      const UPX = -0.5;
      await Promise.all([
        st.flow(
          [
            { obj: m, keys: [{ pos: mouth, quat: flip.clone().slerp(tilt, 0.25) }, { pos: drinkAt, quat: tilt }], w: [1, 1.1] },
            { obj: gk, follow: { obj: m, off: V(0, -0.03, -0.035) } },
          ],
          950,
          ease.inOut,
        ),
        wait(250).then(() => animate(700, (t) => (d.head.rotation.x = hq0 + (UPX - hq0) * t))),
      ]);
      // 꿀꺽꿀꺽꿀꺽 — 삼킬 때마다 캔과 고개가 살짝 끄덕이고, 마실수록 캔이 조금씩 더 기운다 (한 흐름)
      let gulped = 0;
      const tq = new THREE.Quaternion();
      const gd0 = gk.position.clone().sub(m.position);
      await animate(
        2 * 420,
        (_, raw) => {
          const ph = raw * 2;
          while (gulped < 2 && ph >= gulped) {
            s.gulp();
            gulped++;
          }
          const bob = Math.pow(Math.sin((ph % 1) * Math.PI), 2);
          m.position.copy(drinkAt).add(V(0, 0.006 * bob + 0.01 * raw, -0.004 * bob));
          m.quaternion.copy(tq.setFromAxisAngle(V(1, 0, 0), -0.18 * raw - 0.04 * bob)).multiply(tilt);
          gk.position.copy(m.position).add(gd0);
          d.head.rotation.x = UPX - 0.05 * bob - 0.06 * raw;
        },
        ease.linear,
      );
      // 고개가 내려오면서 캔을 내 기준 오른쪽으로 휙 — 동시에 오른손은 펌프로 (내려놓는 동작과 뻗는 동작이 겹친다)
      st.gun.updateMatrixWorld();
      const zdir = V(0, 0, 1).applyQuaternion(st.gun.quaternion);
      const pumpAt = st.gun.localToWorld(V(0, -0.014 * 0.75, -0.22 * 0.75)).add(V(0, 0.045, 0));
      const swing = drinkAt.clone().add(V(0.12 * tx, -0.05, 0.03));
      // (2026-11-15 사용자) 펌프와 총열을 함께 쥐듯: 손을 자기 축으로 Y 35도 더 돌리고, 손 모양은 위에서 덮어 쥠(drape)
      const pumpQ = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.15, 0.4, 0)).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(0, (35 * Math.PI) / 180, 0)));
      const goPump = () => {
        st.releaseGlove(pk);
        st.handPose[pk] = 'drape';
        return st.flow([{ obj: d.gloves[pk], keys: [{ pos: pumpAt.clone().add(V(0, 0.05, -0.02)), quat: pumpQ }, { pos: pumpAt, quat: pumpQ }], w: [1, 0.5] }], 640, ease.glove);
      };
      const hx = d.head.rotation.x;
      await Promise.all([
        animate(260, (t) => (d.head.rotation.x = hx + (0.12 - hx) * t), ease.out),
        st.flow([{ obj: m, keys: [{ pos: swing, quat: flip }] }, { obj: gk, follow: { obj: m } }], 170, ease.in),
      ]);
      this.active = null;
      s.whoosh();
      st.toss(m, V(1.5 * tx, 0.55, -0.35), 11, 1.4);
      const reach = goPump();
      if (k !== pk) st.gloveTo(k, st.gloveRestPose()[k].pos, 520);
      st.gazeOn = true;
      st.gazeAt(st.gun.position);
      await reach;
      animate(250, (t) => (d.head.rotation.x = 0.12 * (1 - t)));
      // 펌프를 끝까지 쭉 당겨(탄이 튀어나감) 잠깐 멈췄다가 민다 — 손은 펌프를 그대로 따라간다.
      // 무슨 탄인지는 글로 알려 주지 않는다 (튀어나간 탄 색으로 안다)
      const gp = pumpAt.clone();
      const gl = d.gloves[pk];
      await st.pump({ eject: e.shell, by: 'dealer', onMove: (dz) => gl.position.copy(gp).addScaledVector(zdir, dz * st.gun.scale.z) });
      if (this.tally) this.tally = { ...this.tally, [e.original]: this.tally[e.original] - 1 };
      st.handPose[pk] = null;
      await st.glovesRest(450);
      st.gazeAtPlayer();
      await wait(500);
    }
  }

  // ───────── 인버터 ─────────
  async on_invert(e) {
    const st = this.stage;
    const s = this.sound;
    const a = this.active;
    const m = a.mesh;
    const { valve, leds } = m.userData;
    const mine = e.side === 'player';
    let pos;
    if (mine) {
      // 휴대폰을 가로 모드로 보듯: 총 위로 가지 않고 내 쪽 가까이에서 위쪽 면이 내게 보이게 든다
      pos = st.viewPoint(0.3, 0.0, -0.1);
      await moveTo(m, { pos, scale: 1.5 }, 450);
      m.lookAt(st.camPos);
      m.rotateX(Math.PI / 2); // 윗면(밸브 쪽)이 내 쪽
      m.rotateZ(0.12);
    } else {
      // 딜러: 한 손(가져온 손)으로 기계를 잡고 다른 손 주먹으로 쾅쾅쾅쾅 내리쳐 부순다
      const holder = a.glove ?? 'l';
      const fist = holder === 'l' ? 'r' : 'l';
      const sx = holder === 'l' ? 1 : -1;
      const hold = m.position.clone();
      pos = hold;
      const gl = st.dealer.userData.gloves;
      st.gazeAt(hold);
      st.holdSway(m, { glove: holder, amp: 0.6 });
      const up = hold.clone().add(V(-0.03 * sx, 0.13, 0)); // 치켜든 주먹
      const hit = hold.clone().add(V(-0.02 * sx, 0.02, 0)); // 내려친 자리
      const qUp = new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.2, 0, 0));
      const qHit = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.4, 0, 0));
      // 주먹이 볼록한 곡선으로 들어와 기계 위에서 치켜든다 (가져오는 동안 이미 출발)
      await st.flow([{ obj: gl[fist], keys: [{ pos: hold.clone().add(V(-0.15 * sx, 0.1, -0.03)), quat: qUp }, { pos: up, quat: qUp }], w: [1, 0.5] }], 460, ease.inOut);
      // 쾅쾅쾅쾅 — 한 흐름: 내려칠 땐 가속, 닿고 아주 잠깐, 다시 올릴 땐 감속 (주기마다 멈추지 않는다)
      const N = 4;
      const CYC = 280;
      let hits = 0;
      const f = gl[fist];
      const h0 = m.position.clone();
      await animate(
        (N - 1) * CYC + CYC * 0.5,
        (_, raw) => {
          const ph = (raw * ((N - 1) * CYC + CYC * 0.5)) / CYC;
          const c = Math.min(N - 1, Math.floor(ph));
          const u = ph - c;
          let pos2;
          let q2;
          if (u < 0.32) {
            const e2 = ease.in(u / 0.32); // 내려친다
            pos2 = up.clone().lerp(hit, e2);
            q2 = qUp.clone().slerp(qHit, e2);
          } else if (u < 0.5 || c === N - 1) {
            pos2 = hit; // 닿은 채 아주 잠깐
            q2 = qHit;
          } else {
            const e2 = ease.out((u - 0.5) / 0.5); // 다시 치켜든다
            pos2 = hit.clone().lerp(up, e2);
            q2 = qHit.clone().slerp(qUp, e2);
          }
          f.position.copy(pos2);
          f.quaternion.copy(q2);
          // 맞는 순간 기계가 손 안에서 툭 눌렸다 돌아온다
          const dip = u >= 0.32 && u < 0.6 ? Math.sin(((u - 0.32) / 0.28) * Math.PI) * 0.01 : 0;
          m.position.copy(h0).add(V(0, -dip, 0));
          while (hits <= c && u >= 0.32) {
            const i = hits++;
            s.thud();
            st.shake(0.012 + i * 0.004);
            st.spawnBits(hold.clone().add(V(0, 0.03, 0)), { count: 4 + i * 3, color: i < 3 ? 0xbbbbbb : 0xff9a3a, size: 0.006, speed: 0.9, life: 0.9, emissive: i === 3 });
            if (i >= 2) s.spark();
            leds.forEach((l, k) => (l.visible = (k + i) % 2 === 0));
          }
        },
        ease.linear,
      );
      // 기계가 부서지며 파편이 튄다 — 주먹은 제자리로, 기계를 쥔 손은 그대로
      st.sparks(hold.clone(), 24);
      st.spawnBits(hold.clone(), { count: 24, color: 0x4a5a3a, size: 0.012, speed: 1.6, life: 1.4 });
      s.zap();
      const rest = st.gloveRestPose()[fist];
      st.flow([{ obj: f, keys: [{ pos: hit.clone().add(V(-0.06 * sx, 0.06, -0.04)) }, { pos: rest.pos, rot: [rest.rot.x, rest.rot.y, rest.rot.z] }], w: [0.4, 1] }], 520, ease.out);
      st.gazeAtPlayer();
      st.gazeAt(hold);
      // 망가진 기계가 손 안에서 비틀린다
      await moveTo(m, { pos: hold.clone().add(V(0.0, 0.02, 0.0)), quat: m.quaternion.clone().multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, 0.4 * sx))) }, 160, ease.out);
    }
    // 위잉 — 밸브가 돌고 불빛이 깜빡인다 (약실의 탄이 뒤집힌다)
    s.whirr();
    await animate(
      mine ? 900 : 500,
      (k, raw) => {
        valve.rotation.y = raw * 18;
        m.position.y = pos.y + Math.sin(raw * 40) * 0.003;
        leds.forEach((l, i) => (l.visible = Math.sin(raw * 30 + i * 2) > 0));
      },
      ease.linear,
    );
    leds.forEach((l) => (l.visible = true));
    this.hud.caption('🔄 약실의 탄이 뒤집혔다', 'system');
    // 왼쪽으로 휙 던져 버린다
    this._toss(-1);
    if (!mine) st.gazeAtPlayer();
    await wait(500);
  }

  // ───────── 알약 ─────────
  async on_pillResult(e) {
    const st = this.stage;
    const a = this.active;
    const mine = a?.side === 'player';
    await this._pill(a, e.success);
    if (a) a.glove = null; // 딜러 손은 _pill 에서 이미 정리했다
    this._dispose();
    if (mine) {
      // (2026-11-14 사용자 2차) 삼키면 → 딜러를 보는 시선으로 → 홱 꺾임(전보다 작게). 이때는 흔들림·내 움직임 모두 멈춤 →
      // 약 2초 그대로 → 성공이면 고개가 천천히 돌아오고 바로 라이프 +2 / 실패면 즉시 검은 화면 → 제세동기
      // (2026-11-14 사용자 3차) 딜러 시선으로 더 빠르게 올라감 → 약 2초 그대로 → 그때 화면이 홱 (방향을 반대로: 왼쪽) → 기다림 → 결과.
      //  성공이면 돌아오는 것도 조금 더 빠르게
      st.follow(null);
      await st.cameraTo(st.view('sit'), 260, ease.out);
      const sway0 = st.idleSway;
      st.idleSway = 0;
      await wait(TUNE.pillPre);
      this.sound.neckCreak();
      await st.rollTo(THREE.MathUtils.degToRad(TUNE.pillTilt), 45);
      await wait(TUNE.pillWait);
      if (e.success) {
        this.hud.caption('💊 몸이 가벼워진다', 'heal');
        await st.rollTo(0, 850);
        st.idleSway = sway0;
      } else {
        // 실패: 꺾인 화면 그대로 즉시 음소거 + 검은 화면 → 제세동기로 깨어남 → 라이프 -1 (damage 에서)
        st.idleSway = sway0;
        this.fallen = true;
        this.fallenCaption = '💊 속이 뒤집혔다…';
        this._blackout();
      }
    } else if (e.success) {
      this.hud.caption('💊 몸이 가벼워진다', 'heal');
    } else {
      // 딜러 (사용자 GIF): 고개를 젖힌 채 삼키고 → 고개가 앞으로 떨어지며 손이 축 → 옆으로 기울며 테이블 아래로 (복귀는 damage 에서)
      this.hud.caption('💊 딜러의 속이 뒤집힌다…', 'live');
      await st.dealerPillFail(this.sound);
      this.dealerPillDown = true; // 돌아올 때 얼굴이 천장을 보다가 정면으로 (dealerReturn lookUp)
    }
    await wait(300);
  }
  /** 성냥갑처럼 속 서랍을 옆으로 밀어 알약을 꺼내 먹는다.
   *  딜러는 오른손으로 꺼내 명치 앞으로 가져와, 동전 튕기듯 위로 높이(약 1.5초) 튕겨 입으로 받는다 */
  async _pill(a, success = true) {
    const st = this.stage;
    const s = this.sound;
    const m = a.mesh;
    const mine = a.side === 'player';
    const { tray, pill, trayOut } = m.userData;
    const d = st.dealer.userData;
    // 딜러: 상자는 가져온 손(B)이 들고 있고, 다른 손(P)이 알약을 꺼낸다
    const B = a.glove ?? 'l';
    const P = B === 'l' ? 'r' : 'l';
    if (!mine) st.gazeAt(m.position);
    // 꺼낼 알약 자리 (서랍을 다 뺐을 때) — 서랍을 미는 동안 다른 손이 미리 다가온다
    const t0 = tray.position.x;
    tray.position.x = trayOut;
    m.updateMatrixWorld(true);
    const pillOut = pill.getWorldPosition(new THREE.Vector3());
    tray.position.x = t0;
    m.updateMatrixWorld(true);
    // 속 서랍을 옆으로 쓱
    s.paper();
    await Promise.all([
      animate(300, (k) => (tray.position.x = trayOut * k), ease.out),
      !mine
        ? st.flow(
            [{ obj: d.gloves[P], keys: [{ pos: pillOut.clone().add(V(0, 0.08, -0.04)), rot: [0.3, 0, 0] }, { pos: pillOut.clone().add(V(B === 'l' ? -0.01 : 0.01, 0.03, -0.02)), rot: [0.5, 0, 0] }], w: [1, 0.5] }],
            460,
            ease.inOut,
          )
        : null,
    ]);
    m.updateMatrixWorld(true);
    const wp = pill.getWorldPosition(new THREE.Vector3());
    const wq = pill.getWorldQuaternion(new THREE.Quaternion());
    const detach = () => {
      pill.parent.remove(pill);
      pill.position.copy(wp);
      pill.quaternion.copy(wq);
      pill.scale.setScalar(m.scale.x);
      st.scene.add(pill);
      st.temps.add(pill);
    };
    if (mine) {
      detach();
      // (2026-11-14 사용자 24차) 알약이 눈앞에서 사라지는 게 아니라, 내 입 자리(화면 아래 가운데 바로 밖)로 곧장 들어가 그대로 지나간다.
      // 시선 기준으로: 눈앞 → 화면 아래 가운데 가장자리(입) → 화면 밖 아래 안쪽(목). 입을 지나는 순간 꿀떡
      const show = st.viewPoint(0.24, 0.005, -0.035);
      const mouth = st.viewPoint(0.11, 0, -0.054);
      const pass = st.viewPoint(0.035, 0, -0.1);
      await moveTo(pill, { pos: wp.clone().add(V(0, 0.04, 0)) }, 200);
      moveTo(m, { pos: m.position.clone().add(V(0, -0.08, 0)), scale: 0.01 }, 400, ease.in);
      await moveTo(pill, { pos: show }, 300, ease.inOut);
      await wait(140);
      const path = new THREE.CatmullRomCurve3([show, show.clone().lerp(mouth, 0.5).add(st.frame().up.multiplyScalar(0.006)), mouth, pass], false, 'catmullrom', 0.5);
      let gulped = false;
      await animate(
        420,
        (k) => {
          pill.position.copy(path.getPoint(k));
          pill.rotation.x += 0.18;
          if (!gulped && k > 0.7) {
            gulped = true;
            s.gulp();
            st.headKick(0.012);
          }
        },
        ease.in,
      );
      st.remove(pill);
      await wait(380);
      return;
    }
    // 딜러: 다른 손(P)으로 알약을 집는다 (서랍을 미는 동안 이미 다가와 있다)
    const gr = d.gloves[P];
    detach();
    s.insert();
    // 상자는 내려놓고(사라지고), 알약 쥔 손은 집자마자 손바닥을 위로 뒤집으며 명치 앞 가운데로 — 한 곡선
    st.unholdSway(m, true);
    st.flow([{ obj: m, keys: [{ pos: m.position.clone().add(V(0.05 * (B === 'l' ? 1 : -1), -0.1, 0)), scale: 0.01 }] }, { obj: d.gloves[B], follow: { obj: m } }], 380, ease.in).then(() => {
      st.remove(m);
      st.gloveTo(B, st.gloveRestPose()[B].pos, 420);
    });
    const chest = V(0.0, 0.95, -0.72);
    const onPalm = V(0.0, 0.026, 0.012);
    const gq1 = new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.15, 0, Math.PI));
    st.gazeAt(chest);
    await st.flow(
      [
        { obj: gr, keys: [{ pos: gr.position.clone().lerp(chest, 0.45).add(V(0, 0.05, 0.02)), quat: gr.quaternion.clone().slerp(gq1, 0.5) }, { pos: chest, quat: gq1 }], w: [0.9, 1] },
        { obj: pill, follow: { obj: gr, off: onPalm } },
      ],
      560,
      ease.inOut,
    );
    // 손바닥 위 알약을 잠깐 내려다본다 (손은 미세하게 흔들린다)
    st.holdSway(gr, { amp: 0.6 });
    st.holdSway(pill, { amp: 0.6 });
    await wait(200);
    st.unholdSway(gr, true);
    st.unholdSway(pill, true);
    // 동전 튕기듯 "틱" — 위로 높이 (1.5초 동안 떠올랐다 입으로)
    s.flick();
    const gp = gr.position.clone();
    animate(140, (k) => {
      gr.position.y = gp.y + Math.sin(k * Math.PI) * 0.025;
      gr.rotation.x = -0.15 - Math.sin(k * Math.PI) * 0.5;
    }, ease.linear).then(() => st.gloveTo(P, st.gloveRestPose()[P].pos, 500));
    // (사용자 GIF) 알약이 머리 위로 솟는 동안 고개를 한껏 뒤로 젖혀 입을 하늘로 벌리고 받는다
    const start = pill.position.clone();
    const hp = st.headPos();
    const mouth = hp.clone().add(V(0, 0.12, 0.12)); // 고개를 젖혔을 때의 입
    const apex = hp.clone().add(V(0, 0.55, 0.12));
    const skyward = hp.clone().add(V(0, 1.0, 0.36));
    await animate(
      1500,
      (k, raw) => {
        // 위로 솟구쳤다(앞 절반) 입으로 떨어진다(뒤 절반)
        const up = raw < 0.5;
        const t = up ? ease.out(raw * 2) : ease.in((raw - 0.5) * 2);
        if (up) pill.position.lerpVectors(start, apex, t);
        else pill.position.lerpVectors(apex, mouth, t);
        pill.rotation.x += 0.35;
        pill.rotation.z += 0.2;
        st.gazeAt(raw < 0.3 ? pill.position.clone().add(V(0, 0.03, 0.25)) : skyward);
      },
      ease.linear,
    );
    st.remove(pill);
    s.gulp();
    if (!success) return; // 실패: 고개를 젖힌 채 그대로 (dealerPillFail 이 이어 받는다)
    await wait(500);
    st.gazeAtPlayer();
  }

  /** 담배: 갑과 라이터는 따로 (갑은 왼손, 라이터는 오른손). 뚜껑을 위로 열어 꽉 찬 10개비 중 하나를 쑥 뽑아 물고,
   *  라이터로 불을 붙여 쭉 빤다. 다 쓴 물건은 시야 밖으로 던진다 */
  async _smoke(a) {
    const st = this.stage;
    const s = this.sound;
    const m = a.mesh;
    const mine = a.side === 'player';
    const { cig, ember, lighter, flame, lidPivot, cigLen } = m.userData;
    const detach = (o) => {
      o.updateMatrixWorld(true);
      const wp = o.getWorldPosition(new THREE.Vector3());
      const wq = o.getWorldQuaternion(new THREE.Quaternion());
      const ws = o.getWorldScale(new THREE.Vector3());
      o.parent.remove(o);
      o.position.copy(wp);
      o.quaternion.copy(wq);
      o.scale.copy(ws);
      st.scene.add(o);
      st.temps.add(o);
      return o;
    };
    const orientX = (dir) => {
      const x = dir.clone().normalize();
      const y = UP.clone().addScaledVector(x, -UP.dot(x)).normalize();
      const z = new THREE.Vector3().crossVectors(x, y);
      return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
    };
    const SC = 1.7;
    const half = (cigLen / 2) * SC;
    const d = st.dealer.userData;
    const head = d.head;
    const gl = d.gloves;
    const tiltHead = (rx, ms) => {
      const q0 = head.quaternion.clone();
      const q1 = new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, 0, 0));
      return animate(ms, (k) => head.quaternion.slerpQuaternions(q0, q1, k));
    };
    detach(lighter);
    let mouth;
    let toward;
    let packAt;
    let lighterAt;
    // 딜러: 갑을 집어 온 손(P)이 갑과 라이터를 같이 쥐고 가슴 앞으로, 다른 손(C)이 담배를 뽑고 불을 붙인다
    const P = a.glove ?? 'l';
    const C = P === 'l' ? 'r' : 'l';
    if (mine) {
      mouth = st.camPos.clone().addScaledVector(st.fwd().setY(0).normalize(), 0.16).add(V(0, -0.11, 0));
      toward = st.camPos.clone().sub(mouth);
      // 갑은 왼손(왼쪽 조금), 라이터는 오른손(오른쪽 아래)
      packAt = st.viewPoint(0.32, -0.05, -0.05);
      lighterAt = st.viewPoint(0.3, 0.12, -0.12);
      const look = new THREE.Object3D();
      look.position.copy(packAt);
      look.lookAt(st.camPos);
      look.rotateX(-0.25);
      await Promise.all([moveTo(m, { pos: packAt, quat: look.quaternion }, 380), moveTo(lighter, { pos: lighterAt, rot: [0.2, 0, -0.3] }, 380)]);
    } else {
      // 딜러: 정면을 똑바로. 갑(+라이터)을 쥔 손은 가져오면서 이미 가슴 앞 (_dealerHold). 고개는 그동안 살짝 숙인다
      st.gazeOn = false;
      const tilt0 = tiltHead(0.12, 360);
      mouth = st.headPos().add(V(0, -0.1, 0.15));
      toward = V(0, 0, 1);
      const sx = P === 'l' ? 1 : -1;
      packAt = m.position.clone();
      lighterAt = packAt.clone().add(V(-0.034 * sx, -0.022, 0.012));
      await Promise.all([moveTo(lighter, { pos: lighterAt, rot: [0, 0, 0.25 * sx], scale: 1.5 }, 300), tilt0]);
    }
    // 1) 뚜껑을 위로 연다 — 꽉 찬 담배 10개비 (딜러는 그동안 다른 손이 벌써 담배 쪽으로 온다)
    s.paper();
    const cy0 = cig.position.y;
    m.updateMatrixWorld(true);
    const cigTop = cig.getWorldPosition(new THREE.Vector3()).add(V(0, 0.06, 0.01));
    await Promise.all([
      animate(260, (k) => (lidPivot.rotation.x = -2.0 * k), ease.out),
      !mine
        ? st.flow([{ obj: gl[C], keys: [{ pos: cigTop.clone().add(V(0, 0.06, -0.04)), rot: [-0.3, 0, 0] }, { pos: cigTop, rot: [-0.6, 0, 0] }], w: [1, 0.5] }], 480, ease.inOut)
        : wait(200),
    ]);
    // 2) 한 개비를 쑥 뽑는다 (딜러는 갑을 안 쥔 손으로)
    const q = orientX(toward);
    const dir = toward.clone().normalize();
    const origin = mouth.clone().addScaledVector(dir, -half);
    const tip = origin.clone().addScaledVector(dir, -half);
    s.paper();
    if (mine) {
      await animate(320, (k) => (cig.position.y = cy0 + 0.05 * k), ease.out);
      detach(cig);
    } else {
      // 딜러: 뽑아 올리는 손이 멈추지 않고 그대로 입으로 가져간다 — 한 곡선 (아래 3) 의 입에 무는 것까지)
      detach(cig);
      const pulled = cig.position.clone().add(V(0, 0.075, 0));
      await st.flow(
        [
          { obj: cig, keys: [{ pos: pulled }, { pos: pulled.clone().lerp(origin, 0.5).add(V(0, 0.03, 0.02)), quat: cig.quaternion.clone().slerp(q, 0.5) }, { pos: origin, quat: q, scale: SC }], w: [0.9, 0.7, 1] },
          { obj: gl[C], follow: { obj: cig, off: V(0.0, -0.035, -0.02) } },
        ],
        860,
        ease.inOut,
      );
    }
    // 갑은 뚜껑을 닫고 — 나는 시야 밖으로 버리고, 딜러는 불을 붙일 때까지 가슴 앞에 쥐고 있다
    animate(200, (k) => (lidPivot.rotation.x = -2.0 * (1 - k))).then(() => {
      if (!mine) return;
      st.temps.delete(m);
      this._throw(m, a.side, -1, 6);
    });
    // 3) 입에 문다 (딜러는 위에서 뽑는 곡선으로 이미 물었다)
    if (mine) {
      await Promise.all([
        moveTo(cig, { pos: origin, quat: q, scale: SC }, 480),
        st.cameraTo({ pos: st.camPos.clone(), look: st.camLook.clone().add(V(0, -0.05, 0)) }, 480),
      ]);
    }
    // 4) 라이터: (딜러는 다른 손으로 집어) 담배 끝 아래로 — 불을 붙일 때는 고개를 조금 더 숙인다
    // (2026-11-14 사용자 24차) 불꽃과 담배 끝이 어긋나 있었다 (불꽃이 라이터 위 6.8cm × 크기 1.7 인데 라이터를 끝 아래 5.5cm 에 둠 → 불꽃이 끝보다 6cm 위).
    // 라이터를 똑바로 세웠을 때 불꽃 윗부분이 담배 끝(불씨)에 닿도록 라이터 자리를 거꾸로 계산한다
    const lPos = tip.clone().add(V(0, -(flame.position.y * SC + 0.006), 0));
    if (!mine) {
      // 입에서 손을 떼며 곡선으로 내려와 가슴 앞 갑 옆의 라이터를 집고 → 그대로 들어 올려 담배 끝으로
      const grabL = lighterAt.clone().add(V(0, 0.03, -0.02));
      const c0 = gl[C].position.clone();
      await st.flow([{ obj: gl[C], keys: [{ pos: c0.lerp(grabL, 0.5).add(V(0, 0.01, 0.04)), rot: [0.2, 0, 0] }, { pos: grabL, rot: [0.4, 0, 0] }], w: [1, 0.6] }], 400, ease.inOut);
      await Promise.all([
        st.flow(
          [
            { obj: lighter, keys: [{ pos: lighter.position.clone().lerp(lPos, 0.5).add(V(0, 0.02, 0.03)) }, { pos: lPos, rot: [0, 0, 0], scale: SC }], w: [0.8, 1] },
            { obj: gl[C], follow: { obj: lighter, off: V(0.0, 0.0, -0.035) }, rot: [0, 0, 0] },
          ],
          460,
          ease.inOut,
        ),
        tiltHead(0.38, 460),
      ]);
    } else await moveTo(lighter, { pos: lPos, rot: [0, 0, 0], scale: SC }, 360);
    s.capPop();
    await wait(120);
    s.spark();
    flame.visible = true;
    await animate(
      850,
      (k, raw) => {
        flame.scale.set(0.8 + Math.random() * 0.5, 0.8 + Math.random() * 0.6, 1);
        if (raw > 0.5) ember.material.emissiveIntensity = (raw - 0.5) * 6;
      },
      ease.linear,
    );
    flame.visible = false;
    ember.material.emissiveIntensity = 3;
    if (mine) {
      // (2026-11-14 사용자 24차) 불을 붙이면 라이터가 먼저 천천히 내려가고 → 곧바로 끝 (쭉 빨고 고개 들어 연기 뿜는 장면은 삭제).
      // 문 담배도 이어서 시야 아래로 빠지고, 바로 체력 오르는 장면으로 (on_heal)
      st.spawnBits(tip, { count: 4, color: 0xcfcfcf, size: 0.004, speed: 0.04, life: 1.2, gravity: -0.03 });
      await moveTo(lighter, { pos: lighter.position.clone().add(V(0, -0.2, 0.03)) }, 750, ease.inOut);
      st.remove(lighter);
      const cDown = cig.position.clone().add(V(0, -0.16, 0.05));
      await Promise.all([moveTo(cig, { pos: cDown }, 320, ease.in), this.goHome(420)]);
      st.remove(cig);
      this.active = null;
      a.glove = null;
      return;
    }
    // 라이터는 시야 밖으로
    st.temps.delete(lighter);
    this._throw(lighter, a.side, 1, 8);
    if (!mine) {
      // 갑도 이제 버리고, 두 손은 제자리로
      st.temps.delete(m);
      this._throw(m, a.side, P === 'l' ? 1 : -1, 6);
      st.glovesRest(450);
    }
    // 5) 쭉 — 길게 빤다 (끝이 빨갛게 타들어 간다). 딜러는 고개를 숙인 그대로
    s.breath();
    await Promise.all([
      animate(900, (k) => (ember.material.emissiveIntensity = 3 + 7 * Math.sin(k * Math.PI)), ease.linear),
      mine ? st.cameraTo({ pos: st.camPos.clone(), look: st.camLook.clone().add(V(0, 0.2, 0)) }, 900) : null,
    ]);
    // 후— 연기
    st.spawnBits(mouth, { count: 22, color: 0xcfcfcf, size: 0.008, speed: 0.22, life: 2.4, gravity: -0.03 });
    await wait(600);
    if (mine) await st.cameraTo(st.view(this.home), 500);
    else {
      await tiltHead(0, 350);
      st.gazeOn = true;
      st.gazeAtPlayer();
    }
    st.temps.delete(cig);
    this._throw(cig, a.side, mine ? -1 : 1, 8);
    this.active = null;
    a.glove = null;
    await wait(150);
  }

  // ───────── 아드레날린 ─────────
  /** 플레이어: 엔진 호출 전에 주사 연출을 먼저 한다 (main 에서 호출) */
  async playerAdrenalineIntro(slot) {
    const st = this.stage;
    const s = this.sound;
    const m = st.takeSlotItem('player', slot, 'adrenaline');
    this.hud.caption(itemLabel('adrenaline'), 'mine');
    // 고개를 숙이고 뚜껑을 연다
    const downView = st.view('down');
    const hold = st.viewPointOf(downView, 0.3, 0, 0.02);
    // 먼저 가슴 쪽 화면 밖으로 가져온 뒤, 고개를 숙이며 꺼낸다
    s.whoosh();
    await st.liftArc(m, this._chest(), 300, { scale: 1 });
    await wait(120);
    // (2026-11-15 사용자) 뚜껑 쪽이 위로 오게 거꾸로 들고, 뚜껑은 위로 열린다
    await Promise.all([st.look('down', 450), moveTo(m, { pos: hold, rot: [Math.PI, 0, 0.08], scale: 1 }, 450)]);
    const cap = m.userData.cap;
    s.capPop();
    await animate(250, (k) => (cap.position.y = -0.03 * k), ease.out);
    m.updateMatrixWorld();
    const cw = cap.getWorldPosition(new THREE.Vector3());
    m.remove(cap);
    cap.position.copy(cw);
    st.scene.add(cap);
    st.particles.push({ mesh: cap, vel: V(0.45, 0.55, 0.1), spin: 10, gravity: 1, life: 1.2, floorY: -5 });
    // (17차 사용자) 뚜껑을 열고 돌려 가며 살펴보지 않는다 — 열자마자 바늘을 심장 쪽으로 돌리며 살짝 당겼다가 푹 (한 흐름)
    const heart = st.viewPointOf(downView, 0.08, -0.04, -0.08);
    const q = new THREE.Quaternion().setFromUnitVectors(V(0, -1, 0), heart.clone().sub(hold).normalize());
    const pull = hold.clone().addScaledVector(heart.clone().sub(hold).normalize(), -0.035);
    await moveTo(m, { quat: q, pos: pull }, 300, ease.inOut);
    // (2026-11-15 사용자) 꽂기 전에 망설이듯 — 바늘을 겨눈 채 살짝 흔들거리며 잠깐 머뭇거린다
    {
      const p0 = m.position.clone();
      const q0 = m.quaternion.clone();
      const tq = new THREE.Quaternion();
      const te = new THREE.Euler();
      await animate(
        2200,
        (_, t) => {
          const sec = t * 2.2;
          const amp = 0.6 + 0.4 * Math.sin(t * Math.PI); // 가운데쯤 가장 크게 망설임
          const back = Math.sin(t * Math.PI) * 0.012; // 조금 물러났다가 다시
          m.position.copy(p0).add(V(Math.sin(sec * 5.1) * 0.0022 * amp, Math.sin(sec * 3.7 + 1) * 0.002 * amp, Math.sin(sec * 4.3 + 2) * 0.0016 * amp));
          m.position.addScaledVector(heart.clone().sub(hold).normalize(), -back);
          te.set(Math.sin(sec * 4.4) * 0.035 * amp, Math.sin(sec * 3.1 + 0.5) * 0.03 * amp, Math.sin(sec * 5.3 + 1.2) * 0.025 * amp);
          m.quaternion.copy(q0).multiply(tq.setFromEuler(te));
        },
        ease.linear,
      );
      m.position.copy(p0);
      m.quaternion.copy(q0);
    }
    await moveTo(m, { pos: heart }, 140, ease.in);
    s.stab();
    st.shake(0.05);
    st.flash('#ff2020', 500, 0.6);
    s.setMood('adrenaline');
    st.vignette('adrenaline');
    await m.userData.plunge(500);
    await wait(150);
    st.toss(m, V(0.9, 0.4, -0.2), 10, 1.0);
    st.temps.delete(m);
    // 몸을 앞으로 기울여 딜러의 아이템을 본다
    await st.look('dealerItems', 650);
  }
  async on_steal(e) {
    const st = this.stage;
    if (e.side === 'player') {
      // 빼앗은 아이템이 내 앞으로 떠 온다
      const m = st.takeSlotItem('dealer', e.slot, e.item);
      this.sound.whoosh();
      st.gazeAt(m.position);
      await st.look('base', 500);
      await moveTo(m, { pos: this._front(0.34, 0.02, -0.06), scale: 1 }, 500);
      this._faceMe(m, -0.4);
      this.active = { side: 'player', item: e.item, mesh: m, stolen: true };
      st.gazeAtPlayer();
    } else {
      // 딜러: 주사를 자기 가슴(심장 쪽 — 얼굴 아래 어둠 속 몸통)에 꽂고, 반대 장갑으로 내 아이템을 채간다
      const a = this.active;
      const syringe = a.mesh;
      const heart = DEALER_HEART;
      // 가져오면서 이미 심장 앞에 바늘이 심장을 향하게 들고 왔다 (_dealerHold) — 멀면 한 곡선으로 마저
      const H = this._dealerHold('adrenaline', a.glove ?? 'r');
      const gS = a.glove ? st.dealer.userData.gloves[a.glove] : null;
      st.gazeAt(H.pos);
      if (syringe.position.distanceTo(H.pos) > 0.01) {
        await st.flow([{ obj: syringe, keys: [{ pos: H.pos, quat: H.quat }] }, ...(gS ? [{ obj: gS, follow: { obj: syringe, off: H.off } }] : [])], 350);
      }
      // 살짝 뒤로 당겼다가(반동) 푹
      const back = H.pos.clone().add(V(0.01, 0.015, 0.04));
      const jab = H.pos.clone().lerp(heart, 0.45);
      await st.flow([{ obj: syringe, keys: [{ pos: back }, { pos: jab }], w: [1, 0.55] }, ...(gS ? [{ obj: gS, follow: { obj: syringe } }] : [])], 300, ease.in);
      this.sound.stab();
      st.shake(0.02);
      await syringe.userData.plunge(400);
      // 딜러가 쓸 때는 BGM 변화·심장 박동·화면 테두리 없이 눈만 번쩍
      await st.dealerEyesFlare();
      // 내 칸의 아이템을 채간다: 빼앗는 손이 정해지면, 주사기를 쥔 손이 그 손이 아닐 때만 그 손을 제자리로 (두 동작이 한 손에서 부딪치지 않게)
      const p = slotPos('player', e.slot);
      const k = this._dealerHand(e.item) ?? this._gloveFor(V(-p.x, 0, 0));
      this.active = null;
      this.sound.whoosh();
      st.toss(syringe, this._tossVel('dealer', 1), 12, 1.6);
      if (a.glove && a.glove !== k) st.gloveTo(a.glove, st.gloveRestPose()[a.glove].pos, 500);
      const m = st.takeSlotItem('player', e.slot, e.item);
      const kk = await this._dealerFetch('player', e.slot, m, e.item);
      this.active = { side: 'dealer', item: e.item, mesh: m, glove: kk, stolen: true };
      this.hud.caption(`딜러가 내 ${itemLabel(e.item)}을(를) 빼앗았다`, 'theirs');
      await wait(150);
    }
  }

  // ───────── 변환기 ─────────
  /** 플레이어: 펜을 집어 들고 내 아이템 쪽을 본다 (main 에서 호출) */
  async playerConverterIntro(slot) {
    const st = this.stage;
    const m = st.takeSlotItem('player', slot, 'converter');
    this.hud.caption(itemLabel('converter'), 'mine');
    this.sound.whoosh();
    await st.liftArc(m, this._chest(), 300, { scale: 1 }); // 먼저 가슴 쪽 화면 밖으로
    await wait(120);
    m.rotation.set(0, 0, 0);
    await moveTo(m, { pos: this._front(0.3, 0.06, -0.08), scale: 1 }, 260, ease.out);
    this.active = { side: 'player', item: 'converter', mesh: m, pre: true };
    await st.look('myItems', 550);
    // 시선이 바뀐 뒤 다시 시야 앞으로
    await moveTo(m, { pos: this._front(0.42, 0.13, -0.16) }, 300);
    this._faceMe(m, -0.6);
  }
  async on_convert(e) {
    const st = this.stage;
    const a = this.active;
    const m = a.mesh;
    const p = slotPos(e.side, e.slot);
    // 펜 끝(발광부)을 대상 아이템에 겨눈다
    // 위쪽 뚜껑(발광부)을 아래로 해서 아이템에 댄다
    // 볼록한 곡선으로 가져가며 펜을 뒤집어, 멈추지 않고 그대로 아이템 위에 댄다 (딜러 손은 펜을 쥔 채 따라간다)
    const dst = p.clone().add(V(0, 0.11, 0));
    const qFlip = new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI, 0, 0));
    await st.flow(
      [
        { obj: m, keys: [{ pos: m.position.clone().lerp(dst, 0.5).add(V(0, 0.07, 0)), quat: m.quaternion.clone().slerp(qFlip, 0.5), scale: (m.scale.x + 1.6) / 2 }, { pos: dst, quat: qFlip, scale: 1.6 }] },
        ...(a.glove ? [{ obj: st.dealer.userData.gloves[a.glove], follow: { obj: m, off: V(0, 0.06, -0.02) } }] : []),
      ],
      480,
      ease.inOut,
    );
    this.sound.zap();
    st.flash('#ffffff', 450, e.side === 'player' ? 0.9 : 0.5);
    m.userData.lensMat.emissiveIntensity = 6;
    const old = st.slots[e.side][e.slot];
    if (old) await moveTo(old, { scale: 0.01 }, 120);
    await st.spawnSlotItem(e.side, e.slot, e.to);
    m.userData.lensMat.emissiveIntensity = 1.5;
    this.hud.caption(`${itemLabel(e.from)} → ${itemLabel(e.to)}`, e.side === 'player' ? 'mine' : 'theirs');
    await wait(300);
    // 고장 — 지지직, 휘익휘익 흔들리다 내던져진다
    this.sound.spark();
    st.sparks(m.position.clone(), 20);
    const base = m.position.clone();
    await animate(700, (k, raw) => {
      m.position.copy(base).add(V(Math.sin(raw * 50) * 0.012, Math.sin(raw * 30) * 0.008, 0));
      m.rotation.z = Math.sin(raw * 40) * 0.5;
    }, ease.linear);
    this.sound.whoosh();
    this._toss(e.side === 'player' ? -1 : 1);
    await wait(400);
    if (e.side === 'player') await this.goHome(500);
  }

  // ───────── 딜러 생각 중 ─────────
  async dealerThink(game) {
    const st = this.stage;
    this.home = 'sit';
    // (2026-11-14 사용자 3차) 예전엔 생각하는 척 총(0.65초) → 자기 아이템(0.5초) → 나 순서로 고개를 돌려서,
    // 행동 직전에 딜러가 엉뚱한 곳을 잠깐 보는 것처럼 보였다 → 고개는 돌리지 않고 나를 본 채 잠깐 뜸만 들인다
    void game;
    await st.look('sit', 500);
    st.gazeAtPlayer();
    await wait(1100);
  }
}
