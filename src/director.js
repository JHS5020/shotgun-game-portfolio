// 감독: 엔진 이벤트를 하나씩 받아 3D 연출 + 소리 + 자막으로 바꾼다.
// 플레이어는 손이 없다 — 물건이 시야 앞으로 떠 와서 쓰이고 버려진다.
// 딜러는 큰 얼굴(시선)과 흰 장갑 두 개로만 움직인다.
import * as THREE from 'three';
import { animate, moveTo, wait, ease, SPEED } from './scene/anim.js';
import { TABLE_Y, makeShell, makeItem } from './scene/models.js';
import { slotPos, RIM_TOP, HALF_W, RIM_W, NEAR_Z, TZ } from './scene/table.js';
import { CUFF_POINT, CUFF_VIEW, SAW_VIEW, GRIP_FIST, CUFF_IDLE_GAZE, BOW_GAZE } from './scene/stage.js';
import { ITEMS } from './engine/items.js';
import { TUNE } from './tune.js';
import { LINES, HARD_LINES } from './ui/lines.js';

const T = TABLE_Y;
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const SHELL = { live: '실탄', blank: '공포탄' };
const UP = V(0, 1, 0);
const DEALER_HEART = V(0.06, 0.97, -0.8); // 딜러 심장 (얼굴 아래 어둠 속 몸통)
// (2026-11-15 사용자) 딜러가 아이템을 쥐는 곳: p = 아이템 자기 좌표(크기 1)에서 주먹 속이 오는 곳, a = 주먹을 꿰뚫는 축(엄지 쪽),
// pose = 손 모양, f = 장갑 기준 주먹 속 자리(굵은 물건은 손바닥을 더 띄움)
// (35차 사용자) 내 손목에 걸린 수갑: 아래 고리(손목)는 그대로, 위 고리만 오른쪽으로 기운다 (90도 = 똑바로 위)
const PCUFF_ANG = Math.PI / 2 - 0.5;
const DEALER_GRIP = {
  magnifier: { a: [0, 1, 0], p: [0, -0.042, 0] },
  // (31차 사용자 [🛠 조정]) 톱: 손잡이 가운데가 주먹 속, 손 각도는 박을 자세에서 (56, 24, 23.7)도 (_dealerHold 에서 계산)
  saw: { a: [-1, 0, 0], p: [-0.1, -0.006, 0], pose: 'sawFist', twist: 95, shift: [-0.026, -0.026, 0.04], palm: [-0.036, 0.016] },
  // 굵은 캔: 손바닥이 캔 옆면에 붙고 손가락이 감싼다 (캔 가운데가 손바닥에서 캔 반지름만큼)
  beer: { a: [0, 1, 0], p: [0, 0.035, 0], pose: 'grip', f: [0, -0.058, 0.02] },
  // (30차 사용자) 약 상자: 손바닥이 위 — 네 손가락 위에 상자를 올리고 엄지로 위를 받친다. 칸에서 집어 올 땐 리모컨 쥐듯 주먹(carry)
  pill: { p: [0, 0, 0], pose: 'tray', carry: 'grip', keepItem: true, rot: [15.4, -16.9, -117.9], at: [0.182, 0.928, -0.656] }, // (31차 사용자 값: 왼손 자리·각도)
  // (29차 사용자) 전화기 집듯이: 옆으로 휜 손바닥 위에 판 전체가 얹힌다 — 손바닥은 판 뒷면(딜러 쪽), 손가락은 위·가운데 쪽으로 비스듬히 감쌈.
  // fingers/back = 세상 방향(x 는 손 쪽 부호로 뒤집음): 손가락 방향과 손등 방향을 직접 정한다
  // (29차 2) 전화기 집듯: 손등은 내 기준 바깥(오른손이면 오른쪽), 손가락은 위로, 손바닥에 기계 밑면
  // (31차 사용자) 기계 자리는 30차 그대로(at0/rot0 로 계산), 손만 새 자리·각도
  inverter: { p: [-0.03, 0.006, 0], pose: 'invHold', rot0: [-0.6, 8.1, -74.4], at0: [0.177, 0.901, -0.907], keepItem: true, rot: [6.4, 15.5, -89.4], at: [0.187, 0.904, -0.926] }, // (33차 사용자 값: 손 자리·각도·손 모양 invHold)
  // 담배 갑: (29차) 앞면(띠)은 딜러를 보고, 손바닥은 갑 뒷면(내 쪽) — 나에게는 손등과 갑 뒷면이 보인다
  cigarette: { a: [0, 1, 0], p: [0, 0.03, 0], pose: 'grip', f: [0, -0.034, 0.02], back: [0, 0.2, 1] },
  phone: { a: [0, 1, 0], p: [0, 0.03, 0], pose: 'grip', f: [0, -0.032, 0.02] },
  adrenaline: { a: [0, 1, 0], p: [0, -0.012, 0] }, // (33차 사용자) 위쪽이 아니라 가운데(유리 통)를 쥔다
  // 수갑: 손등이 위, 주먹이 가운데 사슬을 쥔다 (두 고리는 주먹 양옆에 매달림)
  cuffs: { a: [1, 0, 0], p: [0, 0, 0], back: [0, 1, -0.25] },
  converter: { a: [0, 1, 0], p: [0, -0.03, 0] },
};
// (2026-11-15 사용자) 딜러는 아이템을 오른손으로 가져오되, 맥주·인버터·담배는 왼손으로
const DEALER_LEFT = { beer: true, inverter: true, cigarette: true, pill: true }; // (28차) 알약도 왼손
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
    stage._dealerCuffMesh = () => this.cuffMesh.dealer; // (50차) 수갑 찬 채 복귀할 때 stage 가 수갑을 찾는다
    this.sound = sound;
    this.hud = hud;
    stage.sfx = sound; // 펌프 철컥-착은 stage.pump 가 당기고 미는 순간에 맞춰 직접 낸다
    this.reset();
  }

  reset() {
    this.round = 1;
    this.hard = false; // (81차) 하드모드: 대사 거의 없음·왼쪽 위 정보 없음·가면
    this.noHeal = false; // 하드 4R: 전광판 목숨이 모두 지지직 번개 (회복 불가)
    this.hud.sayClear?.();
    this.maxHp = 3;
    this.hp = { player: 3, dealer: 3 };
    this.tally = null;
    this.active = null; // 지금 쓰이는 아이템 {side, item, mesh, glove}
    this.skipNext = new Set(); // 미리 연출한 이벤트 (아드레날린/변환기 앞부분)
    this.cuffMesh = { player: null, dealer: null };
    this.dead = false;
    this.stage.dealer.userData.setMood('smile'); // 새 게임: 실실 웃는 얼굴
    this.stage.dealer.userData.setHard?.(false);
    this.stage.dealer.userData.setLockSmile?.(false);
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
    this.countShown = true;
    this.round = game.round;
    this.maxHp = game.maxHp ?? this.maxHp;
    this.hp = { ...game.hp };
    this.tally = reload && reload.live != null ? { live: reload.live, blank: reload.blank } : null;
    this.shellsLeft = reload?.total ?? game.getPublicShellCount();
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
      tally: this.countShown ? this.tally : null,
      // (80차 사용자) 3라운드: 엔진은 쏘자마자 다음 장전까지 끝내 있어서, 예전엔 탄 막대 공개 전에 새 개수가 미리 보였다 → 연출이 센 개수
      total: this.countShown ? this.shellsLeft ?? null : null,
      hints: game ? game.knownShells('player') : [],
    };
  }

  // ───────── LED 전광판 ─────────
  drawLed(blink = null, on = true, hp = this.hp) {
    // (76차) hp 를 복사해서 넘긴다 — 예전엔 this.hp 그 자체를 넘겨서, 3라운드 잡음 번개가 다시 그릴 때(_last)
    // 아직 보여 주기 전의 새 목숨이 미리 그려졌다 (회복 전 6 → 5 → 6 으로 보이던 것)
    this.stage.table.led.draw({ round: this.round, hp: { ...hp }, maxHp: this.maxHp, blink, on, allNoisy: this.noHeal });
  }
  /** (51차 사용자) 목숨이 바뀔 때: 깜빡이지 않고 시점이 간 뒤 잠깐 있다가 "띵" 한 번에 바뀐다 (여러 칸도 한꺼번에) */
  async ledChange(side, from, to) {
    this.drawLed(null, true, { ...this.hp, [side]: from });
    await wait(700);
    this.sound.ding();
    this.drawLed();
    await wait(700);
  }
  /** (51차 사용자) 라운드 시작: 시점이 전광판에 간 뒤 1초 → "띵" 하고 양쪽 목숨이 한꺼번에 켜짐 → 2초 뒤 시작 */
  async ledFill() {
    await wait(1000);
    this.sound.ding();
    this.drawLed();
    await wait(1500); // + peekBoard 의 0.5초 = 2초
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
    this.noHeal = !!e.noHeal;
    // (81차 하드모드) 4라운드: 맞아도 항상 웃는 얼굴
    if (this.hard) {
      st.dealer.userData.setLockSmile?.(e.round === 4);
      st.dealer.userData.setMood('smile'); // (85차 사용자) 새 라운드는 웃는 가면으로 시작
    }
    this.r1Talked = false;
    this.countShown = false;
    this.hp = { player: e.maxHp, dealer: e.maxHp };
    this.tally = null;
    // (50차 사용자) 라운드 시작: 전광판은 꺼진 채 → 시점이 전광판으로 간 다음에 목숨 불이 하나씩 들어온다
    this.drawLed(null, true, { player: 0, dealer: 0 });
    if (this.dead) {
      // 쓰러졌다가 정신을 차린다
      st.resetAll({ keepDealer: true });
      this.dead = false;
      this.sound.mute(false);
      this.sound.setMood('normal'); // 끊겼던 BGM 을 되살린다
      await st.fade(0, 1400);
    }
    this.home = 'sit';
    // (59차 사용자) 새 라운드: 수갑은 모두 없앤 상태로 → 라이프를 새로 표시 → 딜러가 수갑 없이 등장 → 아이템 받기
    for (const side of ['player', 'dealer']) this._removeCuffs(side);
    this.hud.title(`ROUND ${e.round}`);
    this.hud.caption(`${e.round}라운드 — 체력 ${e.maxHp}`, 'round');
    // (66차 사용자) 다음 라운드: 딜러가 먼저 다 나타난 뒤에 라이프 확인
    if (st.dealerGone()) {
      await st.look('sit', 600);
      this.sound.drone();
      // (86차 사용자) 하드: 다음 라운드는 딜러가 맞아 끝났어도 웃는 가면으로 다시 나온다
      await st.dealerReturn(1800, this.sound, { speed: 1.43, threat: !this.hard });
    }
    st.gazeAtPlayer();
    await this.peekBoard(() => this.ledFill());
    // (68차 사용자) 딜러 한마디 — 라운드 시작 (2라운드는 말 없음)
    const line = (this.hard ? HARD_LINES : LINES).roundStart[e.round];
    if (line) {
      const lines = [].concat(line);
      // (86차 사용자) 하드 4R 설명: 배경음을 잠깐 끄고, 줄마다 충분히 읽을 시간을 준다
      const quiet = this.hard && lines.length > 1;
      if (quiet) {
        this.sound.fadeBgm?.(0, 0.5);
        await wait(700);
      }
      for (const l of lines) {
        await this.say(l, quiet ? 1500 + l.length * 90 : 1700);
        if (quiet) await wait(350);
      }
      if (quiet) this.sound.setMood('normal');
    }
    // (50차 사용자) 라이프 확인 뒤, 아이템을 받기 전에: 지난 라운드 아이템이 남아 있으면 칸 묶음 판째 바뀐다
    const any = ['player', 'dealer'].some((s) => st.slots[s].some(Boolean));
    if (any) {
      await st.look('base', 500);
      // (79차 사용자) 테이블에 남은 것(꽂힌 돋보기·탄피·잘린 조각)은 판을 갈기 전에 아주 빠르게 작아지며 사라짐
      if (st.hasLeftovers()) {
        await st.shrinkLeftovers(240);
        await wait(120);
      }
      await st.swapGrids();
      await wait(250);
    }
  }

  async on_reload(e) {
    const st = this.stage;
    const known = e.live !== null;
    // (69차 사용자) 딜러 말은 1라운드 첫 장전에만 (탄 공개 + 장전 중)
    const talk = this.round === 1 && known && !this.r1Talked && !this.hard;
    if (talk) this.r1Talked = true;
    this.tally = known ? { live: e.live, blank: e.blank } : null;
    const hideTotal = !!e.hideTotal; // (81차 하드 4R) 총 개수도 비공개 — 탄 막대를 뒤집지 않고, 장전 모션도 개수와 상관없이 한 번
    this.shellsLeft = hideTotal ? null : e.total;
    this.countShown = false; // (74차 사용자) 왼쪽 위 남은 탄은 탄 막대로 공개한 뒤부터
    // (79차) 장전 전에 남은 꽂힌 돋보기·잘린 조각도 순식간에 없애지 않고 작아지며 사라짐 (탄피는 아래 탄 확인 때 흐려지며)
    if (st.stuck.length || st.cutPiece) {
      await st.shrinkLeftovers(240, { shells: false });
    }
    for (const side of ['player', 'dealer']) this._removeCuffs(side);
    if (st.gun.userData.tip.visible === false) st.setCut(false);
    // 아이템 보급이 먼저: "딜러"/"나" 칸에서 상자가 올라와 빈 칸에 하나씩
    const gp = e.itemsGiven.player;
    const gd = e.itemsGiven.dealer;
    if (gp.length || gd.length || e.itemsLost?.player?.length || e.itemsLost?.dealer?.length) {
      await st.look('base', 550);
      this.sound.whirr();
      await st.supplyItems(e.itemsGiven, () => this.sound.insert(), e.itemsLost, async (side) => {
        if (side !== 'player') return wait(700);
        if (!this.hard) await this.say('아쉽겠군... 더 이상 가질 수 없는데.');
        else await wait(700);
      });
      await wait(400);
    }
    // 그다음 탄 개수 공개
    // 탄 공개 막대: 1·2R = 빨간탄/파란탄을 섞어서, 3R = 회색 탄을 장전 개수만큼 (종류는 비공개)
    // (보여 주는 순서는 실제 장전 순서와 무관)
    const types = known ? shuffled([...Array(e.live).fill('live'), ...Array(e.blank).fill('blank')]) : Array(e.total).fill('unknown');
    // 탄 확인으로 확대되는 동안 지난 장전의 탄피를 치운다
    // (2026-11-15 사용자 27차) 탄 확인하러 가는 시선을 더 빠르게 (0.85 → 0.6초)
    if (hideTotal) {
      await Promise.all([wait(500), wait(120).then(() => st.clearShells(380))]);
    } else {
      await Promise.all([st.look('strip', 600, ease.inOut), wait(120).then(() => st.clearShells(380))]);
      await st.table.flipStrip(types, {
        onWhirr: () => this.sound.whirr(),
        onClack: () => this.sound.clack(),
        // 1라운드에서만 딜러가 말로 설명한다 (참고 GIF). 그 뒤로는 탄 막대만 보고 판단
        hold: () => ((this.countShown = true), this.onCount?.(), talk ? this.say(LINES.shellCount(e.live, e.blank), 1200).then(() => wait(700)) : wait(known ? 1900 : 1600)),
      });
    }
    // 딜러가 총을 잡고 한 발씩 철컥철컥 장전
    st.gazeAt(st.gun.position);
    await st.look('sit', 600);
    await st.dealerGrabGun();
    await st.dealerMoveGun(['dealerReady'], 650, st.gripReady());
    // (68차 사용자) 1라운드: 장전하면서 「순서는 나도 모르지.」
    if (talk && LINES.loading1) this.say(LINES.loading1, 1400);
    await this._dealerLoad(hideTotal ? 1 : e.total, hideTotal); // (81차) 비공개일 땐 몇 발이든 같은 모션 한 번
    // (2026-11-13 사용자) 장전 뒤 펌프는 당기지 않는다 — 다 넣으면 총은 바로 테이블로 내려가고, 그와 동시에 내 시선도 내 차례 화면으로
    st.gazeAtPlayer();
    await Promise.all([st.dealerDropGun(), this.goHome(650)]);
  }
  /** 딜러가 탄을 장전한다: 탄은 그리지 않고, 오른손으로 총 아래 장전구에 한 발씩 밀어 넣듯 착… 착… (조금 느긋하게) */
  async _dealerLoad(n, slow = false) {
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
        // (2026-11-15 사용자) 탄 넣는 속도 조금 더 빠르게 (200+90 → 160+60ms) → (27차) 20% 더 빠르게 (128+48ms)
        await animate(
          slow ? 520 : 128, // (52차) 51차에 잘못 알아듣고 40% 빠르게 했던 것 되돌림 / (81차) 개수 비공개 땐 한 번을 천천히
          (k) => {
            const a = Math.sin(k * Math.PI);
            tq.setFromAxisAngle(ax, -a * 0.32);
            st.gloveFollow = { l: held.l, r: { p: r0.p.clone().add(V(0, -a * 0.012, a * 0.01)), q: r0.q.clone().multiply(tq), hand: r0.hand } };
          },
          ease.inOut,
        );
        st.gunJolt(0.004);
        if (i < n - 1) await wait(48);
      }
      st.gloveFollow = held;
    } else {
      for (let i = 0; i < n; i++) {
        this.sound.shellLoad();
        await wait(208);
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
        // (2026-11-15 사용자) 0.42초는 너무 느렸다 → 0.26초 (예전 빠르던 것과 그 사이)
        await animate(
          182, // (59차 사용자) 30% 빠르게 (0.26 → 0.182초)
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
        if (i < times - 1) await wait(91);
      } else {
        this.sound.clank();
        // 내 손목의 수갑: 손목에 걸린 고리를 축으로, 위로 선 나머지 부분이 시계 방향으로 20도쯤 넘어갔다 돌아온다 (철컥)
        const P = st.playerCuffPoint();
        await animate(
          150, // (36차 사용자) 20% 느리게
          (k) => {
            if (!m) return;
            const ang = PCUFF_ANG - Math.sin(k * Math.PI) * 0.35;
            m.rotation.set(0, 0, ang);
            m.position.copy(this._cuffPos(P, ang, m.scale.x));
          },
          ease.linear,
        );
        await wait(31);
      }
      st.shake(side === 'dealer' ? 0.004 : 0.012);
    }
  }
  async on_skip(e) {
    const st = this.stage;
    this.hud.caption(e.side === 'player' ? '⛓️ 수갑 때문에 내 차례를 건너뛴다' : '⛓️ 딜러는 수갑에 묶여 움직일 수 없다', 'system');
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
      this.hud.caption('딜러의 수갑가 풀렸다', 'system');
      await wait(250);
      await st.glovesRest(950);
      st.gazeAtPlayer();
      await wait(400);
    } else {
      // 내 차례에 풀릴 때: 철컥 하면서 아래로 떨어지고 끝
      await st.cameraTo(st.playerCuffView(), 600);
      await this._breakCuffs('player');
      this.hud.caption('수갑가 풀렸다', 'system');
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
      // (34차, GIF) 공포탄 뒤: 총구가 오른쪽 위로 들리며 서고 → 선 채 왼쪽으로 쓸려 가며 기울어 → 왼쪽 아래 구석으로 빠진다
      case 'selfOutA':
        return st.gunInView('aimSelf', [0.17, 0.06, -0.05], [-0.5, 0, 0.85], W(0, 0, -1));
      case 'selfOutB':
        return st.gunInView('aimSelf', [0.22, 0.04, -0.005], [-0.08, 0, 1], W(0, 0, -1));
      case 'selfOutC':
        return st.gunInView('aimSelf', [0.22, -0.06, 0.01], [0, -0.2, 1], W(0, 0, -1));
      case 'selfOutD':
        return st.gunInView('aimSelf', [0.2, -0.135, 0.02], [0.05, -0.42, 1], W(0, 0, -1));
      case 'selfOutE':
        return st.gunInView('aimSelf', [0.2, -0.21, -0.06], [0.3, -0.65, 0.7], W(0, 0, -1));
      case 'selfOut2':
        return st.gunInView('aimSelf', [0.22, 0.03, -0.03], W(-0.15, 1, 0), W(0, 0, -1));
      // (28차 사용자) 공포탄 뒤 총을 돌려 내릴 때: 위로 들었다 툭 떨어지는 꺾임 없이, 총구가 왼쪽으로 크게 원을 그리며 넘어가 든 자세로
      case 'selfTurnL1': // 총구가 턱에서 떨어지며 왼쪽으로 기울기 시작
        return st.gunInView('aimSelf', [0.2, -0.05, -0.05], [-0.15, -0.4, 0.9], W(0, 0, -1));
      case 'selfTurnL2': // 화면 왼쪽으로 크게 넘어가며 총구가 왼쪽 앞을 본다
        return st.gunInView('aimSelf', [0.29, -0.19, -0.05], [0.3, -0.8, 0.5], W(0.3, -0.5, -0.8));
      case 'selfTurnL3': // 왼쪽 아래로 내려오며 총구가 앞을 향해 눕는다 (여기서 든 자세로 이어진다)
        return st.gunInView('aimSelf', [0.4, -0.26, -0.16], [0.7, -0.6, 0.25], W(0.2, -1, -0.3));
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
    st.shrinkStuck(); // (86차 사용자) 돋보기로 본 탄이 나가면 꽂힌 돋보기도 사라진다

    if (e.shooter === 'player') {
      // 2026-11-13 사용자: 사진 이어 붙이듯 각 잡고 끊어 움직이지 말고 한 동작으로 부드럽게 (총을 가로로 눕히는 단계 없음).
      // 총은 여러 자세를 곡선으로 "지나치며" 움직이고, 고개는 조금 늦게 출발해 같이 든다
      st.follow(st.gun, 0.5);
      if (atSelf) {
        // (36차 사용자) 겨누는 동안 배경음이 가라앉던 것(tension) 삭제 — 배경음은 그대로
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
        // (34차, GIF 다시) 총이 내려가기 시작하고 0.25초쯤 뒤 고개가 빠르게(0.25초) 딜러 쪽으로 들리고, 총은 화면 밖에 있다가 왼쪽 아래에서 세워져 들어온다 (전체 약 1.3초)
        await Promise.all([st.gunPath(keys, 1400, ease.inOut), wait(240).then(() => st.look('aimSelf', 340, ease.inOut))]);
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
      // 총을 들어 올려 준비 자세: 가슴 앞에 가로로, 옆면이 나를 본다 (29차: 여유 있게)
      await st.dealerMoveGun(['dealerReady'], 720, st.gripReady());
      st.gazeAtPlayer();
      await this._hold('dealerReady');
      await wait(200); // (66차 사용자) 딜러 대기 줄임 450 → 200
      if (atSelf) {
        // (사용자 GIF) 왼손을 떼어 펴고 → 몸을 펴며 총을 세워 총구를 턱 밑에 → 왼손이 따라와 쥔다
        // (28차 사용자) 자기를 겨눌 때 시선을 아주 살짝만 내린다 (나를 보던 눈이 내 가슴께로)
        st.gazeAt(st.view('sit').pos.clone().add(V(0, -0.14, 0)));
        await st.dealerAimSelf(1000);
        await this._hold('dealerSelf');
        await wait(1000); // (GIF) 턱 밑에 대고 그대로 — (66차 사용자) 1.7 → 1.0초
      } else {
        // 오른쪽 어깨에 견착하고 나를 겨눈다
        await st.moveGun('dealerAim', 850);
        await this._hold('dealerAim');
        await wait(650); // (66차 사용자) 1.0 → 0.65초
      }
    }

    const countOut = () => {
      if (this.tally) this.tally = { ...this.tally, [e.original]: this.tally[e.original] - 1 }; this.shellsLeft = Math.max(0, (this.shellsLeft ?? 0) - 1);
    };
    const restoreCut = async () => {
      if (!e.sawed) return;
      await st.restoreBarrel();
      await this.goHome(550);
    };

    // 쾅 / 찰칵 — 방아쇠를 당기는 순간 떨림이 멈춘다
    st.nerve = 0;
    // (80차 사용자) 총을 쏘고 1초쯤 뒤 테이블의 잘린 조각이 (복구의 거꾸로) 군데군데 비어 가며 사라진다
    if (e.sawed) setTimeout(() => st.dissolveCutPiece(700), 1000);
    const hitMe = live && e.target === 'player';
    const dealerSelfHit = live && e.shooter === 'dealer' && atSelf;
    if (live) {
      if (hitMe) {
        // 내가 맞았다 (참고 GIF 2026-11-13): "빵" 과 함께 화면 전체가 하얗게 한 순간(0.1초) → 검은 화면 + 완전한 무음
        this.fallen = true;
        s.shotCut(0.1);
        // 반동 애니메이션은 끝날 때 총을 '쏘기 전 자리'로 되돌린다 → 다 끝난 뒤에 총을 테이블로 옮겨야 한다 (치명적 오류였음)
        this._firing = st.fire(true);
        // (52차 사용자) 화면 전체가 새하얗지 않게: 총구 섬광이 나를 향해 터지며 딜러·주변을 비추고, 그 빛에 따른 그림자가 보인 채 → 암전
        const fl = st.fx.flash;
        fl.style.background = '#fff2d8';
        fl.style.opacity = '0.38';
        await wait(130);
        this._blackout();
        fl.style.opacity = '0';
      } else if (dealerSelfHit) {
        // 딜러가 자기를 쐈다 (사용자 GIF): 섬광에 얼굴이 하얗게 → 순식간에 사라지고, 총은 튕겨 올랐다 테이블에 떨어진다
        s.shot();
        st.flash('#fff4d0', 260, 0.35);
        st.shake(0.03);
        countOut();
        await st.dealerShotSelf(e.shell);
        await wait(400);
      } else {
        s.shot();
        st.fire(true);
        st.flash('#fff4d0', 220, 0.28); // (51차) 화면 전체가 하얘지는 대신 앞으로 뻗는 섬광(fire)이 주인공
        // 펑 — 딜러가 어둠 속으로 흩어진다
        st.shake(0.03);
        await st.dealerVanish(st.dealerCuffed ? this.cuffMesh.dealer : null);
        await wait(500);
      }
    } else {
      s.click();
      await st.fire(false);
      await wait(e.shooter === 'dealer' ? 250 : 450); // (66차 사용자) 딜러는 덜 기다림
    }
    if (!this.fallen) s.setMood('normal');

    // 처음 준비 자세로 돌아와 펌프질(탄피 배출) → 몇 틱 쥐고 있다가 내려놓는다 (맞든 안 맞든 같다)
    const tail = async () => {
      if (e.shooter === 'player') {
        if (atSelf) {
          // (사용자 GIF) 찰칵 뒤: 총구가 살짝 오른쪽 위로 들리며 세워졌다가 → 왼쪽 아래 밖으로 휙 →
          // 고개를 숙여 총 든 시선으로, 총은 조금 낮게 들어왔다가 든 자세로 → 펌프 → 내려놓기
          // (28차 사용자) 위로 들었다 아래로 확 꺾이던 것 → 왼쪽으로 크게 한 바퀴 돌리듯 자연스럽게
          // (29차 사용자) 아직 중간에 걸렸다 순식간에 이동하는 느낌 → 가운데(L3 → heldLow, 가장 긴 구간)가 속도 정점에 몰려 있었음:
          // 구간 시간을 거리에 맞게 다시 나누고, 전체를 1.9초로 늘리고, 가속·감속이 완만한 사인 곡선으로
          // (34차 사용자, GIF `내가스스로나쏘고…펌프당기기` 0.04초 단위):
          //  찰칵 뒤 시선은 딜러를 본 채 그대로 — 총구가 살짝 오른쪽 위로 들리며 총이 곧게 서고(0.1초) → 선 채로 화면 왼쪽으로 쓸려 가며
          //  윗부분이 왼쪽으로 기울어(0.25초) → 왼쪽 아래 구석으로 빠져나간다(0.15초). 그 뒤에야 고개가 내 차례 시점으로 빠르게 숙여지고(0.25초),
          //  총은 이미 왼쪽에서 비스듬히 누운 채 들어와 든 자세로 돌아 올라간다 → 그 자세에서 펌프
          const keys = [
            [this._gk('selfOutA'), 0.05],
            [this._gk('selfOutB'), 0.1],
            [this._gk('selfOutC'), 0.09],
            [this._gk('selfOutD'), 0.09],
            [this._gk('selfOutE'), 0.1],
            [this._gk('heldLow'), 0.3],
            [st.gunPose('held'), 0.22],
          ];
          const soft = (t) => 0.5 * t + 0.5 * (0.5 - 0.5 * Math.cos(Math.PI * t));
          await Promise.all([st.gunPath(keys, 1050, soft), wait(840).then(() => st.look('gunHeld', 320, ease.inOut))]); // (35차) 총 돌리기가 80%쯤 됐을 때 고개가 돌아온다
          st.follow(null); // (50차 사용자) 펌프 때 시선이 따라가던 것 삭제 — 큰 시점(기본·딜러 보기)만 움직인다
          await st.pump({ eject: e.shell });
          countOut();
          await wait(250); // (36차 사용자) 펌프 뒤 총을 내려놓기까지 0.4 → 0.25초
        } else {
          // (사용자 GIF) 쏜 뒤: 딜러를 보는 시선 그대로 총이 왼쪽 아래로 내려가며 가로로 눕고 → 철컥 펌프
          // (2026-11-15 사용자 27차) 총이 좌표에 고정된 듯 가만히 있지 않게: 내리고 펌프질하는 내내 사람 손처럼 느리게 떠돌며 흔들린다(handDrift)
          st.handDrift = 1;
          // (34차 사용자, GIF `내가총들고딜러쏘기`) 딜러를 보는 시선은 그대로 — 총만 왼쪽 아래로 내려 눕히고 탄을 뺀다
          // (28차의 왼쪽으로 고개 돌리기·화면 기울기는 삭제: 탄 배출은 모두 같은 방식 — 시선을 따로 움직이지 않고 든 총에서 펌프)
          // (35차 사용자) 쏜 뒤 화면은 움직이지 않는다 — 총의 흔들림만 (시선이 총을 따라가기·펌프 따라 보기 끔)
          st.follow(null);
          await st.gunPath([this._gk('afterDealer')], 720, ease.inOut);
          await st.pump({ eject: e.shell });
          countOut();
          await wait(250); // (36차 사용자) 펌프 뒤 총을 내려놓기까지 0.4 → 0.25초
        }
        st.handDrift = 0; // 내려놓는 동안 서서히 (테이블에 가까울수록 저절로 0)
        await Promise.all([this._gunToTable(620), wait(60).then(() => st.look('base', 600)), st.roll ? st.rollTo(0, 600) : null]);
        st.follow(null);
        s.thud();
      } else {
        if (atSelf) {
          st.gazeAtPlayer();
          await st.dealerBackToReady(720);
        }
        else await st.dealerMoveGun(['dealerReady'], 650, st.gripReady());
        await st.pump({ eject: e.shell, by: 'dealer' });
        countOut();
        await wait(200); // (52차) 덜 기다림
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
    // (85차 사용자) 하드: 딜러가 나를 맞혀 암전되면, 제세동기가 켜지기 전에 다시 웃는 가면
    if (this.hard) st.dealer.userData.setMood('smile');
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
    // (73차 사용자) 아드레날린 같은 선명함은 라이프 확인이 끝날 때까지 이어진다 (on_damage 에서 끔)
  }

  async on_damage(e) {
    const st = this.stage;
    const before = this.hp[e.side];
    this.hp[e.side] = e.hp;
    // (85차 사용자) 하드: 내가 위기(3R 체력 2 이하, 4R)면 딜러는 맞아도 늘 웃는 가면
    if (this.hard && e.side === 'player') st.dealer.userData.setLockSmile?.(this.noHeal || (this.round === 3 && e.hp <= 2));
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
      await this.peekBoard(() => this.ledChange(e.side, before, e.hp));
      if (e.side === 'player' && this.sound.mood === 'adrenaline') this.sound.setMood('normal'); // (73차) 소생 뒤 라이프 확인까지
      // 목숨이 남아 있으면 딜러가 어둠 속에서 다시 나타난다 (손이 먼저 테이블을 잡고 → 얼굴 → 손 제자리)
      if (e.side === 'dealer' && st.dealerGone()) {
        await st.look('sit', 500);
        this.sound.drone();
        const away = this.dealerGunAway;
        this.dealerGunAway = null;
        // 손이 먼저 테이블을 잡고 → 얼굴 → 손 제자리 (총은 이미 테이블 위)
        await st.dealerReturn(1600, this.sound, { speed: 1.43 }); // (66차 30% 빠르게) (28차 사용자) 알약 실패 뒤에도 평소 복귀 그대로 (천장을 보며 고개가 돌던 것 삭제)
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
      // (59차 사용자) 회복할 때 화면 초록 테두리 효과 삭제
      this.hud.caption(`${e.side === 'player' ? '내' : '딜러'} 체력 +${e.amount}`, 'heal');
      await this.peekBoard(() => this.ledChange(e.side, e.hp - e.amount, e.hp));
    } else {
      // (52차 사용자) 체력이 가득해도 전광판은 보러 간다 — 바뀌는 것 없이 보여 주기만
      await this.peekBoard(() => wait(1100));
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
        await st.dealerVanish(st.dealerCuffed ? this.cuffMesh.dealer : null);
      }
      await wait(600);
      // (70차 사용자) 마지막 승리: 딜러는 다시 나오지 않고, 돈가방을 얹은 판이 내 앞까지 와서 열린다
      if (e.phase === 'victory') await st.victoryMoney(this.sound);
      else await st.look('base', 600);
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
    return DEALER_LEFT[item] ? 'l' : 'r';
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
    if (G.twist) {
      // (33차) 톱: 사용자가 [🛠 조정]으로 맞춘 건 "가져온 직후(쉬는 손 자리)"의 손이다 — 세워 쥔 톱은 그대로 두고
      // 손만 주먹 축(손잡이)을 따라 95도 돌리고 (-0.026, -0.026, 0.04) 옮긴 것. 그 쥔 관계를 집는 순간부터 끝까지 그대로 쓴다.
      // (32차에는 이 값을 박는 자세의 손 각도로 잘못 넣어 톱이 손 안에서 누워 있었다)
      const X = V(...G.a).applyQuaternion(H.quat);
      const back = V(0.84 * sx, 0.26, -0.47);
      const Y = back.addScaledVector(X, -back.dot(X)).normalize();
      const gq0 = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(X, Y, new THREE.Vector3().crossVectors(X, Y)));
      const q0 = H.quat.clone().invert().multiply(gq0); // 예전(31차) 쥔 관계
      const tw = new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), (G.twist * Math.PI) / 180);
      const q = q0.clone().multiply(tw);
      // 사용자가 맞출 때 톱이 있던 칸(테스트 모드 딜러 3번 칸)에서의 손 방향으로 옮긴 양을 손 기준으로 바꾼다
      const qRef = this._reachQ(k, slotPos('dealer', 3));
      const f = GRIP_FIST.clone().sub(V(...G.shift).applyQuaternion(qRef.clone().invert())).applyQuaternion(tw.clone().invert());
      // (35차 사용자) 펼치고 기다릴 때 손잡이가 손가락 마디를 뚫고 있었다 → 손잡이 단면이 손바닥과 감아쥔 손가락 사이(주먹 속)에 오게:
      // 손 각도와 손잡이를 따라 쥔 자리(x)는 사용자 값 그대로, 손바닥 쪽 깊이(y·z)만 가까이서 네 방향으로 찍어 보고 맞춤
      if (G.palm) f.set(f.x, G.palm[0], G.palm[1]);
      const gq = H.quat.clone().multiply(q);
      const gp = V(...G.p).multiplyScalar(H.scale).applyQuaternion(H.quat).add(H.pos).sub(f.clone().applyQuaternion(gq));
      const e = new THREE.Euler().setFromQuaternion(gq);
      // (34차 사용자) 집으러 갈 때는 다른 아이템처럼 똑바로(grip0 = 돌리기 전 쥔 관계) — 가져온 뒤 쓰는 자세로 가는 동안 사용자 값으로 서서히 고쳐 쥔다
      return { ...H, off: gp.sub(H.pos), grot: [e.x, e.y, e.z], grip0: { p: V(...G.p), q: q0, f: GRIP_FIST.clone(), pose: G.pose }, grip: { p: V(...G.p), q, f, pose: G.pose } };
    }
    if (G.rot) {
      // (30·31차 사용자 [🛠 조정]) 장갑 자리(at)·각도(rot, 도)를 직접 — 왼손 기준 값, 오른손은 좌우 대칭.
      // keepItem = 아이템 자리는 그대로 두고 손만 그 자리·각도로 (at0/rot0 가 있으면 아이템 자리는 그 옛 손 값에서 계산)
      const D = Math.PI / 180;
      const eq = (r) => new THREE.Quaternion().setFromEuler(new THREE.Euler(r[0] * D, r[1] * D * sx, r[2] * D * sx));
      const gq = eq(G.rot);
      const gp = V(G.at[0] * sx, G.at[1], G.at[2]);
      let pos = H.pos.clone();
      const f0 = G.f ? V(...G.f) : GRIP_FIST.clone();
      if (G.at0) pos = V(G.at0[0] * sx, G.at0[1], G.at0[2]).add(f0.clone().applyQuaternion(eq(G.rot0))).sub(V(...G.p).multiplyScalar(H.scale).applyQuaternion(H.quat));
      else if (!G.keepItem) pos = gp.clone().add(f0.clone().applyQuaternion(gq)).sub(V(...G.p).multiplyScalar(H.scale).applyQuaternion(H.quat));
      // 쥔 관계: 아이템 기준 손 자리(p)·손 기준 0(f)
      const invQ = H.quat.clone().invert();
      const p = G.keepItem ? gp.clone().sub(pos).applyQuaternion(invQ).divideScalar(H.scale) : V(...G.p);
      const f = G.keepItem ? V(0, 0, 0) : f0;
      const e = new THREE.Euler().setFromQuaternion(gq);
      return { ...H, pos, off: gp.clone().sub(pos), grot: [e.x, e.y, e.z], grip: { p, q: invQ.multiply(gq), f, pose: G.pose ?? 'fist' } };
    }
    if (G.fingers) {
      // (29차) 손가락 방향(Z)·손등 방향(Y)을 세상 기준으로 직접 (x 는 손 쪽에 맞춰 뒤집음)
      const Zf = V(G.fingers[0] * sx, G.fingers[1], G.fingers[2]).normalize();
      const Yb = V(G.back[0] * sx, G.back[1], G.back[2]);
      Yb.addScaledVector(Zf, -Yb.dot(Zf)).normalize();
      const Xh = new THREE.Vector3().crossVectors(Yb, Zf);
      const gq = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(Xh, Yb, Zf));
      const f = V(...G.f);
      const gp = V(...G.p).multiplyScalar(H.scale).applyQuaternion(H.quat).add(H.pos).sub(f.clone().applyQuaternion(gq));
      const e = new THREE.Euler().setFromQuaternion(gq);
      return { ...H, off: gp.sub(H.pos), grot: [e.x, e.y, e.z], grip: { p: V(...G.p), q: H.quat.clone().invert().multiply(gq), f, pose: G.pose ?? 'fist' } };
    }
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
        // (28차 사용자) 딜러 기준으로 든다: 윗면(인쇄)이 딜러 쪽으로 살짝 기울고, 속 서랍은 가운데(다른 손) 쪽으로 나온다
        return { pos: V(0.1 * sx, 0.945, -0.62), quat: E(-0.3, (sx > 0 ? Math.PI : 0) + 0.2 * sx, 0), scale: 1.6, off: V(0.02 * sx, -0.035, -0.02), grot: [0.3, 0, 0] };
      case 'inverter':
        // (28차 사용자) 왼손으로 세워 든다: 밸브 면이 내 쪽(살짝 위), 쥔 끝은 바깥쪽 → 가운데 쪽 옆면을 오른 주먹이 친다
        // (29차 2 사용자) 내 시점에선 옆면(두께)만 보이게: 긴 축은 위, 밸브 면은 가운데(주먹) 쪽, 밑면은 든 손바닥 쪽
        return {
          pos: V(0.085 * sx, 0.975, -0.64),
          // 맞는 면이 (높이 치켜든) 주먹 쪽으로 살짝 들리게 기울임
          quat: new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(V(sx * 0.22, 0.975, 0).normalize(), V(-sx * 0.975, 0.22, 0).normalize(), V(0, 0, sx))),
          scale: 1.4,
          off: V(0.04 * sx, -0.04, -0.05),
          grot: [0.3, 0, 0],
        };
      case 'cigarette':
        // (29차 사용자) 딜러 기준으로 든다: 앞면(띠)이 딜러를 보고, 윗면이 가운데(오른손) 쪽·딜러 쪽으로 비스듬히 눕는다
        return { pos: V(0.07 * sx, 0.925, -0.64), quat: E(-0.3, Math.PI, -0.55 * sx), scale: 1.5, off: V(0.012 * sx, -0.03, -0.035), grot: [0.3, 0, 0] };
      case 'phone': {
        // 접힌 폰을 가슴 앞에 세워 든다 (키패드가 딜러를 봄)
        const pos = V(0.09 * sx, 0.97, -0.64);
        const o = new THREE.Object3D();
        o.position.copy(pos);
        o.lookAt(st.headPos().add(V(0, -0.05, 0)));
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
      case 'adrenaline':
        // (29차 2 사용자) 손에 세워 쥔 채 몸 앞 (쥐어 터뜨린다 — 찌르지 않음)
        return { pos: V(0.13 * sx, 0.97, -0.68), quat: E(0.15, 0, -0.2 * sx), scale: 1.4, off: V(0, -0.02, 0.05), grot: [0.2, 0, 0] };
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
    // (2026-11-14 사용자 24차) 아이템은 오른손으로 집으러 간다 — 왼손은 기다리는 자세 그대로
    // (2026-11-15 사용자) 맥주·인버터·담배만 왼손
    const k = this._dealerHand(item);
    const gl = st.dealer.userData.gloves[k];
    st.releaseGlove(k);
    st.gazeAt(p);
    const H = this._dealerHold(item, k);
    const g = H.grip0 ?? H.grip;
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
    // (2026-11-15 사용자) 가지러 가는 것·가져오는 것 모두 25% 더 느리게
    await moveTo(gl, { pos: grab, quat: qReach }, (330 + gl.position.distanceTo(grab) * 230) * 1.25, ease.glove);
    st.handPose[k] = null;
    // 닿는 순간: 주먹을 쥐고, 아이템은 이미 손 안에 쥐어져 있다 (한 프레임에 바뀜)
    mesh.quaternion.copy(itemQ);
    mesh.position.copy(grab).add(rel);
    const carry = DEALER_GRIP[item]?.carry; // 가져오는 동안만 쓰는 손 모양 (도착하면 그 아이템의 쥔 모양으로)
    st.grip(mesh, k, carry ? { ...g, pose: carry } : g);
    // (2026-11-15 사용자 27차) 집는 순간의 "틱" 소리 없음
    st.holdSway(mesh, { glove: k, amp: 0.8 });
    // 톱: 가져온 뒤로는 계속 나를 본다
    wait(200).then(() => (item === 'saw' ? st.gazeAtPlayer() : st.gazeAt(H.pos)));
    // (2026-11-15 사용자) 쥐자마자 낚아채듯 출발하지 않게, 쥐고 아주 잠깐 뒤에 가져온다
    await wait(120);
    // (33·34차 사용자) 수갑: 몸 앞으로 가져오는 것과 내 손목으로 뻗는 것을 _cuffPlayer 가 멈칫 없는 한 곡선으로 잇는다
    if (item === 'cuffs') return k;
    // 쥔 채 그대로 몸 앞 쥐는 자세까지 (손이 아이템을 쥔 모양 그대로 따라온다). 톱은 칸에 놓인 크기 그대로 (집으면서 커지지 않게)
    const scale = item === 'saw' ? mesh.scale.x : H.scale;
    // (30차 사용자) 가져오는 동안 손이 좌우로 돌지 않는다: 쥔 방향 그대로 딜러의 원래 손 자리(쉬는 자리)까지 온 뒤,
    // 행동을 시작하면서 그 아이템을 쓰는 자세(H)로 부드럽게 (손과 아이템은 쥔 모양 그대로 붙어 있다)
    {
      const rest = st.gloveRestPose()[k];
      const d = rest.pos.clone().sub(gl.position);
      const dst = mesh.position.clone().add(d);
      const mid = mesh.position.clone().lerp(dst, 0.4).add(V(0, 0.05, 0));
      await st.flow([{ obj: mesh, keys: [{ pos: mid }, { pos: dst }], w: [0.6, 1] }], 620, ease.glove);
      // (31차 사용자) 수갑은 가져온 그대로 건다 — 돌리지 않는다
      if (H.grip0) {
        // 쥔 관계를 서서히 바꾼다 (손 자리·회전이 부드럽게 따라온다)
        const gN = st.grips.get(mesh);
        const A = H.grip0;
        const Bg = H.grip;
        if (gN) animate(400, (kk) => {
          gN.p.lerpVectors(A.p, Bg.p, kk);
          gN.f.lerpVectors(A.f, Bg.f, kk);
          gN.q.slerpQuaternions(A.q, Bg.q, kk);
        }, ease.inOut);
      }
      await moveTo(mesh, item === 'cuffs' ? { pos: H.pos, scale } : { pos: H.pos, quat: H.quat, scale }, 400, ease.inOut);
      if (carry) st.grip(mesh, k, g);
      if (H.grip0) st.grip(mesh, k, H.grip);
    }
    st.holdSway(mesh, { glove: k, amp: 1 });
    return k;
  }
  /**
   * (2026-11-15 사용자 27차) 딜러가 쥔 물건을 가볍게 "뿌리듯" 버린다 — 힘주어 던지거나 각지게 꺾지 않는다.
   * 손은 keys(물건 기준 지점들)를 지나는 한 곡선으로 멈춤 없이 움직이고, 도중(rel)에 물건이 그 순간 손의 속도 그대로 손을 떠난다.
   * 손은 그 뒤에도 멈추지 않고 같은 흐름으로 감속하며 제자리(쉬는 자세)로 돌아간다.
   */
  async _fling(mesh, k, keys, ms, { rel = 0.55, spin = 4, lift = 0.2, life = 1.4, gain = 1 } = {}) {
    const st = this.stage;
    const gl = st.dealer.userData.gloves[k];
    const pose0 = st.handPose[k] ?? st.grips.get(mesh)?.pose ?? 'fist';
    st.unholdSway(mesh, true);
    st.release(mesh);
    st.handPose[k] = pose0; // 놓기 전까지는 쥔 손 모양 그대로
    // 손과 물건의 상대 관계 (지금 쥔 모양 그대로)
    const invQ = mesh.quaternion.clone().invert();
    const offP = gl.position.clone().sub(mesh.position).applyQuaternion(invQ);
    const offQ = invQ.clone().multiply(gl.quaternion);
    const P = [mesh.position.clone(), ...keys.map((x) => x.pos.clone())];
    const Q = [mesh.quaternion.clone()];
    for (const x of keys) Q.push(x.quat ? x.quat.clone() : Q[Q.length - 1].clone());
    const n = P.length - 1;
    const curve = new THREE.CatmullRomCurve3(P, false, 'centripetal');
    const sm = (u) => u * u * (3 - 2 * u);
    // 손의 진행: 천천히 출발 → 놓는 즈음 가장 빠름 → 감속 (한 번의 손목 털기)
    const pose = (u) => {
      const s = sm(Math.min(1, Math.max(0, u)));
      const x = s * n;
      const i = Math.min(n - 1, Math.floor(x));
      const q = new THREE.Quaternion().slerpQuaternions(Q[i], Q[i + 1], sm(x - i) * 0.5 + (x - i) * 0.5);
      return [curve.getPoint(s), q];
    };
    const rest = st.gloveRestPose()[k];
    const restQ = new THREE.Quaternion().setFromEuler(rest.rot);
    let flung = false;
    await animate(
      ms,
      (_, u) => {
        const [p, q] = pose(u);
        const gp = offP.clone().applyQuaternion(q).add(p);
        const gq = q.clone().multiply(offQ);
        if (!flung) {
          mesh.position.copy(p);
          mesh.quaternion.copy(q);
          if (u >= rel) {
            flung = true;
            // 그 순간의 손 속도 그대로 놓는다 (파티클은 실제 시간으로 움직이므로 속도 배율을 곱한다)
            const du = 0.02;
            const [p2] = pose(u + du);
            const v = p2.sub(p).divideScalar((du * ms) / 1000).multiplyScalar(SPEED.value * gain).add(V(0, lift, 0));
            st.toss(mesh, v, spin, life);
            st.handPose[k] = 'open'; // 놓으면서 손가락이 풀린다
          }
        }
        if (flung) {
          const w = sm((u - rel) / (1 - rel));
          gp.lerp(rest.pos, w);
          gq.slerp(restQ, w);
        }
        gl.position.copy(gp);
        gl.quaternion.copy(gq);
      },
      ease.linear,
    );
    st.handPose[k] = null;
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
    // (38차) 수갑은 평소 접혀 있다가, 집어 드는 동안 펴진다
    if (e.item === 'cuffs' && m.userData.setFold) animate(e.side === 'player' ? 300 : 520, (k) => m.userData.setFold(1 - k), ease.inOut);
    if (e.side === 'player') {
      // 아이템이 어디에 있든: 손을 뻗듯 시선이 살짝 그쪽 → 들어 올려 곡선으로 내 앞 가운데로 가져오고,
      // 시선은 기본 시점으로 딱 맞춘다. 모든 아이템 연출은 이 상태(기본 시점 + 앞 가운데)에서 시작한다
      // (2026-11-13 사용자) 시선은 그대로, 아이템만 슉 내 가슴 앞으로 와서 자리 잡고 → 곧바로 그 아이템 연출.
      // 어느 칸에서 오든 가져오는 것만 다르고(칸 8개), 그다음 연출은 아이템마다 늘 같다
      await this._playerFetch(m, e.item);
    } else {
      // 가져오는 곡선이 그대로 그 아이템 연출로 이어진다 (중간에 멈춰 있지 않는다)
      this.active.glove = await this._dealerFetch('dealer', e.slot, m, e.item);
    }
  }
  /**
   * 내가 아이템을 가져오는 공통 동작 (내 칸이든 아드레날린으로 빼앗은 딜러 칸이든 같은 코드):
   * 먼저 내 가슴 쪽 암흑시야로 가져온 다음 → 그 아이템의 쥐는 방향으로 올라와 행동 시작
   */
  async _playerFetch(m, id, far = false) {
    const st = this.stage;
    const base = st.view('base');
    const front = this._itemFront(id);
    const atBase = st.camPos.distanceTo(base.pos) < 0.02 && st.camLook.distanceTo(base.look) < 0.02;
    // (2026-11-13 사용자, GIF 공통) 아이템은 먼저 내 가슴 쪽 — 화면 아래 안 보이는 곳 — 으로 가져온 다음에 행동을 시작한다.
    st.follow(m, 0.6); // 내 손에 든 아이템 쪽으로 시선이 아주 살짝 따라간다
    const slow = id === 'pill'; // (34차 사용자) 알약은 가져오는 게 너무 빨랐다
    const ms = (slow ? 520 : 300) + (far ? 200 : 0);
    await Promise.all([st.liftArc(m, this._chest(), ms, { scale: 1, quat: this._frontQuat(id, front, base.pos) }), atBase ? null : st.cameraTo(base, 300)]);
    await wait(slow ? 220 : 140);
    // 가슴에서 올라오면서 곧바로 그 아이템의 행동으로 이어진다 (돋보기·수갑·톱·대포폰은 각자 연출에서 꺼낸다)
    if (!['magnifier', 'cuffs', 'saw', 'phone'].includes(id)) await moveTo(m, { pos: front }, slow ? 420 : 180, slow ? ease.inOut : ease.out);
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
    if (id === 'beer') {
      // (35차 사용자) 맥주는 누워서 오지 않는다 — 똑바로 세운 채(구멍은 내 쪽) 앞으로 가져온다
      const flat = at.clone().sub(eye).setY(0).normalize();
      return new THREE.Quaternion().setFromUnitVectors(V(0, 0, 1), flat.negate());
    }
    const o = new THREE.Object3D();
    o.position.copy(at);
    o.lookAt(eye);
    if (id === 'inverter') {
      // (35차 사용자) 인버터는 꺼낼 때부터 기계 윗면(밸브·회로)이 나를 똑바로 본다
      o.rotateX(Math.PI / 2);
      o.rotateY(0.07);
      return o.quaternion;
    }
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
    if (e.by === 'magnifier') {
      await this.stage.shrinkStuck(); // (86차 사용자) 앞에 꽂아 둔 돋보기와 겹치지 않게
      return this._magnifier(e);
    }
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
    // (29차 2 사용자) 딜러는 조금 더 왼쪽(내 기준)에 내려친다
    const R = mine ? st.rimPoint().add(V(TUNE.magBreakX, 0, TUNE.magBreakZ)) : st.rimPoint(true).add(V(-0.06, 0, 0));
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
    // (2026-11-15 사용자) 손은 돋보기 손잡이를 쥔 채(stage.grip) 따라온다 — 아래는 돋보기만 움직인다.
    //  - 들어 올릴 때부터 자연스럽게: 손목을 뒤로 젖히며(렌즈가 딜러 쪽으로 넘어감) 대각선으로 비스듬히 기울어 올라간다 (일자로 서서 올라가지 않음)
    //  - 손목 자체는 높이 솟구치지 않는다 (높이는 손목을 젖혀 렌즈가 넘어가는 것으로)
    //  - 테두리에 부딪힌 뒤 거기서 멈추지 않고 손이 테이블 끝 너머 아래로 살짝 더 내려간다
    //  - (2026-11-15 사용자 27차, GIF 딜러가돋보기쓰기) 더 크게: 손이 얼굴(이마) 높이까지, 내 기준 오른쪽(얼굴 쪽)으로 치켜들고
    //    렌즈는 오른쪽 위로 대각선 → 거기서 바깥 아래(내 기준 왼쪽 테두리)로 크게 대각선을 그리며 내려친다
    const ROLL_W = 1.05; // (29차 2: 0.8 → 1.05 더 대각선으로) 치켜들 때 대각선 기울기 (렌즈 면 축으로, + = 렌즈가 내 기준 오른쪽 위)
    const ROLL_H = -0.15; // 내려칠 때
    const TH_BACK = -0.72; // 치켜든 꼭대기에서 렌즈가 뒤(딜러 쪽)로 넘어간 각
    const rollQ = (r) => new THREE.Quaternion().setFromAxisAngle(V(0, 0, 1), r);
    const qAt = (th, r) => orient(th).multiply(rollQ(r));
    const lensDir = (q) => V(0, 1, 0).applyQuaternion(q);
    const qHitD = qAt(TH_HIT, ROLL_H);
    const oHitD = R.clone().addScaledVector(lensDir(qHitD), -TIP).add(V(0, 0.003, 0));
    const hHitD = oHitD.clone().addScaledVector(lensDir(qHitD), HAND);
    const hWindD = R.clone().add(V(0.085, 0.35, -0.15)); // 손은 얼굴 왼쪽 가장자리(GIF), 렌즈가 얼굴 쪽으로 기운다
    // 내려치는 길은 바깥(내 기준 왼쪽)으로 살짝 볼록한 큰 대각선
    const hBulge = hWindD.clone().lerp(hHitD, 0.5).add(V(-0.06, 0.03, 0.03));
    {
      const h0 = m.position.clone().addScaledVector(lensDir(m.quaternion), HAND);
      const curve = new THREE.CatmullRomCurve3([h0, h0.clone().lerp(hWindD, 0.55).add(V(0.02, 0.04, 0)), hWindD, hBulge, hHitD], false, 'centripetal');
      const PW = 0.42; // 렌즈가 치켜든 기울기에 다 닿는 진행 (손이 꼭대기에 닿기 조금 전 — 채찍처럼)
      const q0 = m.quaternion.clone();
      const qW = qAt(TH_BACK, ROLL_W);
      const s0 = m.scale.x;
      // 진행: 올라갈 땐 느긋하게, 꼭대기에서 멈추지 않고 내려칠수록 빨라진다 (동작이 커진 만큼 0.76 → 0.9초)
      const P = (u) => 1.3 * u - 2.0 * u * u + 1.7 * u * u * u;
      let swung = false;
      await animate(
        555, // (28차 사용자) 흥미롭군까지 20% 빠르게: 0.9 → 0.72초 / (29차 사용자) 치켜들고 내려치기 1.3배 더 빠르게: 0.72 → 0.555초
        (_, u) => {
          const p = Math.min(1, P(u));
          const h = curve.getPoint(Math.min(1, p));
          if (p < PW) m.quaternion.slerpQuaternions(q0, qW, ease.inOut(p / PW));
          else {
            if (!swung) {
              swung = true;
            }
            const k = Math.pow((p - PW) / (1 - PW), 1.25);
            m.quaternion.copy(qAt(TH_BACK + (TH_HIT - TH_BACK) * k, ROLL_W + (ROLL_H - ROLL_W) * k));
          }
          m.scale.setScalar(s0 + (S - s0) * Math.min(1, p * 2));
          m.position.copy(h).addScaledVector(lensDir(m.quaternion), -HAND);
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
    // 부딪힌 힘 그대로 손이 테이블 끝 너머 아래로 살짝 더 (깨진 렌즈가 테이블을 뚫지 않게 딜러 쪽으로 빠지며) → 반동으로 살짝 올라옴
    {
      const o0 = m.position.clone();
      const q0 = m.quaternion.clone();
      const qF = qAt(TH_HIT + 0.3, ROLL_H);
      // (29차 2 사용자) 깨고 바로 올라온다 — 아래로 더 내려가는 반동은 아주 짧게
      await animate(
        80,
        (k) => {
          const dn = Math.sin(k * Math.PI * 0.5);
          m.position.copy(o0).add(V(0, -0.03 * dn, -0.02 * dn));
          m.quaternion.slerpQuaternions(q0, qF, dn);
        },
        ease.out,
      );
    }

    if (!mine) {
      // 딜러: 깨진 돋보기를 쥔 손이 나를 본 채로 천천히 — 턱 옆을 지나 자기 오른눈(내 기준 왼쪽 눈) 높이까지 들어 올려 눈에 댄다 →
      // 그다음에 시선을 내리며 고개·돋보기가 함께 약실 쪽으로 내려간다. 돋보기는 사람이 쥔 것처럼 대각선으로 (손잡이가 바깥 아래로)
      // (GIF의 얼굴 클로즈업은 영상 편집이라 넣지 않는다 — 시선은 끝까지 그대로)
      const d = st.dealer.userData;
      const hp = st.headPos();
      const eyeL = d.eyes[0].getWorldPosition(new THREE.Vector3());
      const LS = 1.25;
      const lensC = 0.042 * LS; // 모델 원점 → 렌즈 가운데
      // 렌즈 면이 나를 보고, 렌즈 쪽이 위·가운데(얼굴 쪽)로, 손잡이는 바깥 아래로 기운다 (z = 기울기, 클수록 더 눕힘)
      const E = (z) => new THREE.Quaternion().setFromEuler(new THREE.Euler(0, Math.PI, z));
      const atLens = (lens, q) => lens.clone().addScaledVector(lensDir(q), -lensC);
      st.gazeAtPlayer();
      const qJaw = E(0.35);
      const qEye = E(0.62);
      // 렌즈 가운데가 눈 바로 앞 (눈과 같은 높이)
      const lensEye = eyeL.clone().add(V(0.004, 0.004, 0.065));
      await st.flow(
        [
          {
            obj: m,
            keys: [
              { pos: atLens(hp.clone().add(V(-0.16, -0.17, 0.16)), qJaw), quat: qJaw, scale: LS }, // 턱 옆을 지나
              { pos: atLens(lensEye.clone().add(V(-0.01, -0.01, 0.025)), qEye), quat: qEye }, // 눈 앞으로 올라와
              { pos: atLens(lensEye, qEye), quat: qEye }, // 눈에 댄다
            ],
            w: [1.1, 1, 0.45],
          },
        ],
        800, // (28차 사용자) 깬 뒤 눈으로 올리는 것 더 빠르게: 1.65 → 1.0초 / (29차 2) 깨자마자 바로 올라오게: 0.8초, 출발이 빠름
        (t) => 1 - Math.pow(1 - t, 2.4),
      );
      st.holdSway(m, { glove: a.glove, amp: 0.7 }); // 눈에 댄 채로도 손은 아주 미세하게 움직인다
      await wait(200); // 나를 본 채 잠깐
      const hz0 = st.headBase.z;
      const drop0 = st.headDrop;
      const lens0 = m.position.clone();
      // 고개(+시선)와 렌즈·손이 함께 아래로 — 총(약실)을 들여다본다
      const head = (k) => {
        d.head.position.z = hz0 + 0.02 * k;
        st.headDrop = drop0 - 0.035 * k;
      };
      const lean = (k) => {
        head(k);
        m.position.copy(lens0).add(V(0, -0.035 * k, 0.02 * k));
      };
      st.gazeAt(st.chamberWorld());
      await animate(560, (k) => lean(k), ease.inOut);
      // 들여다보는 동안도 아주 천천히 더 다가간다 (멈춰 있는 사진 같지 않게)
      const lens1 = m.position.clone();
      const peer = animate(2600, (k) => m.position.copy(lens1).add(V(-0.006 * k, -0.004 * k, 0.01 * k)), ease.inOut);
      await wait(240);
      if (!this.hard) await this.say(Math.random() < 0.5 ? '흥미롭군…' : '아주 흥미롭군…', 1400);
      else await wait(1400);
      await Promise.all([wait(1200), peer]);
      // 고개를 되돌리는 것과 동시에, 손은 렌즈를 눈에서 떼며 바깥으로 가볍게 뿌리듯 놓는다 (한 동작)
      // (2026-11-15 사용자 27차) 힘주어 휙 던지지 않는다 — 각지게 꺾이거나 중간에 끊기지 않고, 손은 놓은 뒤에도 같은 흐름으로 제자리로
      const p0 = m.position.clone();
      const headBack = animate(650, (k) => head(1 - k), ease.inOut);
      this.active = null;
      await this._fling(
        m,
        a.glove,
        [
          { pos: p0.clone().add(V(-0.025, -0.03, 0.005)), quat: E(0.78) }, // 눈에서 떼며 살짝 아래로
          { pos: p0.clone().add(V(-0.1, -0.035, -0.04)), quat: E(1.0) }, // 바깥으로 흘러가며 손목이 풀린다
          { pos: p0.clone().add(V(-0.19, -0.005, -0.09)), quat: E(1.3) }, // 가볍게 털어 놓는 곳
          { pos: p0.clone().add(V(-0.23, -0.03, -0.11)), quat: E(1.4) }, // 손은 조금 더 지나간다
        ],
        1000,
        { rel: 0.6, spin: 3.5, lift: 0.3, gain: 0.85 },
      );
      await headBack;
      d.head.position.z = hz0;
      st.headDrop = drop0;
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
    const h0 = m.position.clone().addScaledVector(dirAt(0.75), HAND);
    m.scale.setScalar(S);
    const ctrl = hFront.clone().add(V(-0.03, 0.05, 0));
    await Promise.all([
      // 올라오는 동안 렌즈 면이 내 눈을 본다(동그랗게 크게 보임) → 끝에서 손목을 뒤로 젖혀 내려칠 준비
      animate(320, (k) => place(bez(h0, ctrl, hWind, k), 0.75 - 0.75 * k * k * k), ease.inOut),
      st.cameraTo(swingView, 340, ease.inOut),
    ]);
    // 2) 곧바로 내려친다 (0.15초)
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
    await Promise.all([st.cameraTo(base, 750, ease.inOut), wait(200).then(() => st.gunPath([[tilt, 0.6], [mid, 1], [peek, 1.2]], 800, ease.inOut))]);
    // (17차 사용자) 약실이 갑자기 열리지 않게 — 펌프를 당기는 데 맞춰 반쯤 열렸을 때 탄이 보이고, 밀어 닫을 때도 맞춰 가려진다
    // (39차 사용자) 탄은 약실 속에 이미 있고, 펌프를 당기면 덮개가 뒤로 밀리며 열려서 보인다 (닫을 때도 덮개가 덮는다)
    st.chamberShow(e.shell);
    await st.pump({ half: true });
    await this._hold('peek');
    await wait(1600);
    await st.pumpClose();
    st.chamberShow(null);
    await this._gunToTable(700);
    st.follow(null);
    this.sound.thud();
    await this.goHome(450);
  }

  /** 대포폰: 철컥 넓은 V 자로 열림 → 화면에 알 수 없는 패턴이 지지직 → 정보를 알게 됨 → 가로로 들고 양손으로 꺾어 부숨 → 버림 */
  async _phone(e) {
    if (e.side !== 'player') return this._phoneDealer(e);
    const st = this.stage;
    const s = this.sound;
    const a = this.active;
    const m = a.mesh;
    const { hinge, top, hingePart, CLOSED, OPEN, drawScreen } = m.userData;
    const SC = 1.25;
    // 사람 손처럼 불규칙하게 어슬렁거리는 움직임 (여러 사인을 섞음): p = 위치(m), q = 기울기
    const ph = Math.random() * 10;
    const nz = (t, f, p) => Math.sin(t * f + ph + p) * 0.55 + Math.sin(t * f * 2.13 + ph * 1.7 + p) * 0.3 + Math.sin(t * f * 4.7 + p * 2.3) * 0.15;
    const wobble = (t, amp = 1) => ({
      p: V(nz(t, 1.1, 0) * 0.008, nz(t, 0.9, 1.3) * 0.007, nz(t, 0.7, 2.1) * 0.005).multiplyScalar(amp),
      q: new THREE.Quaternion().setFromEuler(new THREE.Euler(nz(t, 0.8, 0.4) * 0.07 * amp, nz(t, 1.0, 2.7) * 0.08 * amp, nz(t, 0.6, 4.1) * 0.06 * amp)),
    });

    // (2026-11-15 사용자) 한 손으로 촥 — 암흑시야(가슴)에서 톱처럼 올라오며 엄지로 펼친다. 화면은 꺼진 채 →
    // 버튼을 한 번 꾹 누르면 폰이 반동으로 살짝 밀리고 화면에 알 수 없는 패턴 → 정보. 그동안 폰은 그 자리에서 불규칙하게 어슬렁거린다
    const base = st.view('base');
    const center0 = st.viewPointOf(base, 0.27, 0.0, -0.045);
    const o = new THREE.Object3D();
    o.position.copy(center0);
    o.lookAt(base.pos);
    // 정직하게 직각으로 보이지 않게 살짝 비스듬히
    o.rotateX(-0.16);
    o.rotateY(0.14);
    o.rotateZ(-0.12);
    const qFace = o.quaternion.clone();
    const F0 = base.look.clone().sub(base.pos).normalize();
    // 가슴에서는 시계침처럼 옆으로 누운 채 → 세우며 올라온다
    const qLow = new THREE.Quaternion().setFromAxisAngle(F0, -1.15).multiply(qFace).multiply(new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), 0.5));
    m.quaternion.copy(qLow);
    m.scale.setScalar(SC);
    hinge.rotation.x = CLOSED;
    drawScreen('off');
    const mid = st.viewPointOf(base, 0.24, 0.07, -0.16);
    await Promise.all([
      st.flow([{ obj: m, keys: [{ pos: mid, quat: qLow.clone().slerp(qFace, 0.55) }, { pos: center0, quat: qFace }], w: [0.8, 1] }], 560, ease.out),
      wait(170).then(() => {
        s.phoneOpen();
        return animate(150, (k) => (hinge.rotation.x = CLOSED + (OPEN - CLOSED) * k), ease.out);
      }),
    ]);
    // 어슬렁거리며: 0.45초 꺼진 화면 → 버튼 꾹(반동) → 화면 지지직 → 정보
    const HOVER = 3130;
    const KEY = 280; // (35차 사용자) 펼치고 버튼 누르기까지 조금 짧게
    const GL0 = KEY + 70;
    const SAY = GL0 + 1300;
    const GL1 = SAY + 520;
    let keyed = false;
    let glitched = false;
    let said = false;
    const { right: R0 } = st.frame();
    await animate(
      HOVER,
      (_, raw) => {
        const ms = raw * HOVER;
        const w = wobble(ms / 1000, 1.7 * Math.min(1, ms / 300)); // (35차) 들고 있을 때 더 흔들린다
        // 버튼을 누른 반동: 화면 쪽이 살짝 뒤로 밀리며 기울었다 돌아온다
        const kr = ms > KEY && ms < KEY + 220 ? Math.sin(((ms - KEY) / 220) * Math.PI) : 0;
        m.position.copy(center0).add(w.p).addScaledVector(F0, 0.006 * kr).add(V(0, -0.003 * kr, 0));
        m.quaternion.copy(qFace).multiply(w.q).multiply(new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), -0.06 * kr));
        if (!keyed && ms >= KEY) {
          keyed = true;
          s.phoneKey();
        }
        if (!glitched && ms >= GL0) {
          glitched = true;
          s.phoneStatic(1.3);
        }
        // (35차 사용자) 흰 바탕에 기하학 무늬가 켜져 있는 내내 왼쪽 위로 흘러간다
        if (glitched) drawScreen('pattern', (ms - GL0) / 1000, this.hard); // (81차) 하드모드: 검은 바탕에 흰 무늬가 오른쪽 아래로
        void GL1;
        if (!said && ms >= SAY) {
          said = true;
          this.say(`${ORDINAL[e.position]} 탄… ${SHELL[e.shell]}이야.`, 2000);
        }
      },
      ease.linear,
    );
    drawScreen('off');
    // 부러뜨리기: 스파게티 면을 양손으로 잡고 뽀개듯 앞으로 눕힌다 (2026-11-15 사용자: 이 각도는 좋음)
    m.updateMatrixWorld();
    const qBreak = new THREE.Quaternion()
      .setFromAxisAngle(R0, -1.15)
      .multiply(qFace)
      .multiply(new THREE.Quaternion().setFromAxisAngle(V(0, 0, 1), Math.PI / 2))
      .multiply(new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), -OPEN / 2));
    const hingeLocal = V(0, 0.05, 0.0055).multiplyScalar(SC);
    const center = st.viewPoint(0.25, 0, -0.06);
    const posFor = (q) => center.clone().sub(hingeLocal.clone().applyQuaternion(q));
    const t0 = HOVER / 1000;
    await animate(
      323, // (35차 사용자) 부러뜨리기 전체 15% 빠르게
      (k) => {
        const w = wobble(t0 + k * 0.38, 1.7 - k * 1.3);
        const q = m.quaternion.clone();
        q.copy(qFace).multiply(w.q).slerp(qBreak, ease.inOut(k));
        m.quaternion.copy(q);
        m.position.copy(center0).add(w.p).lerp(posFor(q), ease.inOut(k));
      },
      ease.linear,
    );
    // 양쪽 반이 함께 꺾인다: 아래 반(폰 전체)은 경첩 축으로 -φ/2, 위 반은 경첩이 φ 만큼 → 둘이 반대로 같은 만큼 움직인다.
    // 힘껏 버틴다 — 조금씩만 꺾이며 손이 부들부들 (점점 세게)
    // (30차 사용자) 아래로 꺾는 건 살짝만 — 두 손을 양옆으로 벌려 뜯는 느낌 (두 반쪽이 길이 방향으로 더 많이 물러난다 → 겹치지 않음)
    const BEND = -1.0 - OPEN; // 끝까지 꺾이는 양 (34차 사용자: 격파하듯 더 꺾는다)
    // (28차 사용자) 두 반쪽이 경첩에서 서로 파고들어 겹치던 것 → 아치처럼 꺾이며 가운데가 벌어진다:
    // 뒤로 꺾일수록 두 반쪽이 경첩에서 각자 길이 방향으로 물러나 가운데에 틈(경첩 원통이 드러남)이 생긴다
    const bottom = m.userData.bottom;
    const PT = 0.011;
    const bendTo = (b, jitter = 0) => {
      const qq = qBreak.clone().multiply(new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), -b / 2 + jitter));
      m.quaternion.copy(qq);
      const r = OPEN + b; // 경첩 각 (음수 = 뒤로 꺾임)
      hinge.rotation.x = r;
      // (34차 사용자) 힘줄 때부터 벌어지면 안 된다 — 부러지기 전까지 두 반쪽은 경첩에 붙어 있다 (두께만큼만 비켜 서로 파고들지 않게)
      const gap = r < 0 ? PT * 1.0 * Math.sin(Math.min(Math.PI / 2, -r)) : 0;
      top.position.y = gap * 0.55;
      bottom.position.y = -gap * 0.45;
      m.position.copy(posFor(qq));
    };
    s.phoneStrain(0.19);
    const RES = 180; // (38차 사용자) 힘주는 구간 0.18초로 확정 // (36차 사용자) 꾸구국 힘주는 부분만 50% 더 빠르게
    await animate(
      RES,
      (_, raw) => {
        const strain = raw * raw;
        const b = BEND * (0.12 + 0.5 * (1 - Math.pow(1 - raw, 2))); // 조금씩 꺾이다 끝에서 거의 버팀 (아치가 보이게 조금 더)
        const sh = (Math.random() - 0.5) * 0.03 * (0.3 + strain);
        bendTo(b + sh, (Math.random() - 0.5) * 0.02 * strain);
        m.position.add(V((Math.random() - 0.5) * 0.002 * (0.3 + strain), (Math.random() - 0.5) * 0.002 * (0.3 + strain), 0));
      },
      ease.linear,
    );
    // 저항이 풀리며 팍 — 확 꺾이고 두 동강
    const b1 = hinge.rotation.x - OPEN;
    await animate(47, (k) => bendTo(b1 + (BEND - b1) * k), ease.in);
    s.phoneSnap();
    st.headKick?.(-0.006);
    m.updateMatrixWorld();
    const hw = hinge.getWorldPosition(new THREE.Vector3());
    st.spawnBits(hw, { count: 14, color: 0x2a2a2a, size: 0.004, speed: 0.6, life: 0.7 });
    const toWorld = (obj) => {
      const wp = obj.getWorldPosition(new THREE.Vector3());
      const wq = obj.getWorldQuaternion(new THREE.Quaternion());
      obj.parent.remove(obj);
      obj.position.copy(wp);
      obj.quaternion.copy(wq);
      obj.scale.setScalar(SC);
      st.scene.add(obj);
      st.temps.add(obj);
      return obj;
    };
    toWorld(top);
    // 가운데 연결 부품(경첩 원통)이 빠져 아래로 떨어진다
    if (hingePart) {
      toWorld(hingePart);
      st.particles.push({ mesh: hingePart, vel: V((Math.random() - 0.5) * 0.2, -0.15, 0.1), spin: 9, gravity: 1, life: 1.4, floorY: -5 });
      s.smallPartDrop(0.55);
    }
    // 두 반쪽이 반동으로 확 벌어진다 (가운데에 틈)
    // (31차 사용자) 두 반쪽이 서로 겹쳐 들어가던 것: 방향을 고정값이 아니라 경첩 → 각 반쪽 가운데 방향으로 (서로 반대로 멀어진다)
    const right = new THREE.Box3().setFromObject(top).getCenter(new THREE.Vector3()).sub(hw).normalize();
    const bp0 = m.position.clone();
    const bq0 = m.quaternion.clone();
    const tp0 = top.position.clone();
    const tq0 = top.quaternion.clone();
    const fwd = st.camLook.clone().sub(st.camPos).normalize();
    await animate(
      170,
      (k) => {
        m.position.copy(bp0).addScaledVector(right, -0.065 * k).addScaledVector(fwd, -0.01 * k);
        m.quaternion.copy(bq0).multiply(new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), 0.25 * k));
        top.position.copy(tp0).addScaledVector(right, 0.065 * k).addScaledVector(fwd, -0.01 * k);
        top.quaternion.copy(tq0).multiply(new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), -0.25 * k));
      },
      ease.out,
    );
    await wait(150);
    this.active = null;
    st.remove(m);
    st.scene.add(m);
    st.temps.add(m);
    // 왼쪽 아래로 휙 버린다 (두 조각 따로)
    const v = right.clone().multiplyScalar(-1.2).add(V(0, -0.1, 0.2));
    st.toss(m, v, 10, 1.2);
    st.toss(top, v.clone().add(V(0, 0.25, -0.1)), 14, 1.2);
    await wait(400);
  }
  /**
   * 딜러 대포폰 (28차 사용자): 오른손으로 가져와 한 손으로 촥 펼치고 → 수갑을 찼을 때처럼 고개를 숙인 채 전화 받듯 귀에 댄다
   * (그동안 왼손은 서랍 손잡이로) → 다 들으면 귀에서 떼며 접는 동시에 왼손이 서랍을 홱 빼고 → 서랍이 열리는 그 순간 손목을 털어
   * 반동을 주며 서랍 속으로 던져 넣는다 → 폰이 들어가면 서랍은 저절로 닫힌다. 중간에 멈칫하는 곳 없이 한 흐름
   */
  async _phoneDealer(e) {
    void e;
    const st = this.stage;
    const s = this.sound;
    const a = this.active;
    const m = a.mesh;
    const { hinge, CLOSED, OPEN, drawScreen } = m.userData;
    const d = st.dealer.userData;
    const gl = d.gloves;
    const k = a.glove ?? 'r';
    const other = k === 'r' ? 'l' : 'r';
    const sx = k === 'r' ? -1 : 1; // 폰을 든 손 쪽 (내 기준 x 부호)
    drawScreen('off');
    st.holdSway(m, { glove: k, amp: 0.7 });
    // 1) 한 손으로 촥 펼친다 (소리는 철컥만)
    st.gazeAt(m.position);
    s.phoneOpen();
    await animate(170, (kk) => (hinge.rotation.x = CLOSED + (OPEN - CLOSED) * kk), ease.out);
    drawScreen('glitch');
    // 2) 수갑을 찼을 때처럼 고개를 숙이고(앞 아래를 봄) 전화 받듯 귀에 댄다 — 화면(키패드) 쪽이 얼굴, 폰 위쪽이 귀, 아래쪽이 입 쪽
    const hp = st.headPos();
    const headW = 0.2 * d.head.scale.x;
    const ear = hp.clone().add(V(sx * headW * 1.06, -0.03, 0.02)); // (29차 2) 폰 윗부분이 머리에 파고들지 않게 조금 더 바깥
    const Yp = V(0, 0.82, -0.57).normalize();
    const Zp = V(-sx, 0, 0);
    const Xp = new THREE.Vector3().crossVectors(Yp, Zp).normalize();
    const qEar = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(Xp, Yp, Zp.clone().normalize()));
    const len = 0.05 * 1.5;
    const earAt = ear.clone().addScaledVector(Yp, -len * 1.35).addScaledVector(Zp, -0.042);
    const drop0 = st.headDrop;
    st.gazeAt(BOW_GAZE);
    const dr = st.drawer;
    const gO = gl[other];
    // (33차 사용자 [🛠 조정]) 귀에 댈 때는 펼쳐 든 손 그대로가 아니라 고쳐 쥔다 (손목이 귀에 붙어 보였다):
    // 폰은 그대로, 손만 사용자 값만큼 돌고 옮겨 간다 — 손 자리·회전은 귀로 가는 동안 서서히, 손 모양(earGrip)만 한 번에 바뀐다
    const gNow = st.grips.get(m);
    const gA = gNow ? { p: gNow.p.clone(), q: gNow.q.clone(), f: gNow.f.clone(), pose: gNow.pose } : null;
    let gB = null;
    if (gA) {
      const D = Math.PI / 180;
      const s2 = -sx; // 사용자 값은 오른손 기준, 왼손이면 좌우 대칭
      const dq = new THREE.Quaternion().setFromEuler(new THREE.Euler(62 * D, -7 * D * s2, -3 * D * s2));
      const dW = V(-0.046 * s2, -0.006, -0.002);
      gB = {
        q: gA.q.clone().multiply(dq),
        f: V(0, 0, 0),
        p: gA.p.clone().add(dW.applyQuaternion(qEar.clone().invert()).sub(gA.f.clone().applyQuaternion(gA.q)).divide(m.scale)),
      };
    }
    const regrip = (kk) => {
      if (!gNow || !gB) return;
      gNow.p.lerpVectors(gA.p, gB.p, kk);
      gNow.f.lerpVectors(gA.f, gB.f, kk);
      gNow.q.slerpQuaternions(gA.q, gB.q, kk);
    };
    animate(720, (kk, raw) => {
      regrip(kk);
      if (gNow && raw > 0.35) gNow.pose = 'earGrip';
    }, ease.inOut);
    await Promise.all([
      st.flow([{ obj: m, keys: [{ pos: m.position.clone().lerp(earAt, 0.5).add(V(sx * 0.04, 0.02, 0.05)), quat: m.quaternion.clone().slerp(qEar, 0.5) }, { pos: earAt, quat: qEar }], w: [1, 0.8] }], 720, ease.inOut),
      animate(520, (kk) => (st.headDrop = drop0 - 0.03 * kk), ease.inOut),
    ]);
    drawScreen('off');
    // 듣는다 (귀에 댄 채 아주 미세하게) — (29차 2 사용자) 듣는 시간 50% 늘림
    // (30차 사용자) 듣는 시간 다시 50% 늘림 + 듣는 동안 말 상자에 가운뎃점이 하나씩 찍힌다
    this.hud.say('•  •  •  •', { hold: 250, step: 125, tick: () => this.sound.typeTick() });
    await wait(1460);
    // 3) (29차 사용자) 전화받는 동안 서랍을 열지 않는다. 귀에서 떼어 (딜러 기준) 오른쪽에서 접으면서 →
    //    그 순간 왼손이 서랍을 홱 빼고, 닫자마자 서랍 쪽으로 대각선으로 던진다 — 진짜 던지듯 살짝 뒤로 감았다가 손목 스냅, 반동으로 손이 더 지나감.
    //    서랍이 거의 다 열리자마자 폰이 골인하고, 서랍은 저절로 닫힌다. 멈칫 없이 빠르게
    st.unholdSway(m, true);
    const OUTP = dr.userData.OUT;
    const landOpen = st._drawerHome.clone().add(V(0, 0, -OUTP)).add(V(-0.01, -0.035 + 0.012, 0.07));
    const qPull = new THREE.Quaternion().setFromEuler(new THREE.Euler(1.25, 0, 0));
    const atKnob = (kp) => kp.clone().add(V(0, 0.012, -0.045));
    // 왼손: 바로 서랍 손잡이로 (테이블 밑, 내 시점에선 거의 안 보임) → 홱 뺌
    st.releaseGlove(other);
    st.handPose[other] = 'grip';
    const knob0 = dr.userData.knob();
    const leftHand = (async () => {
      await wait(300); // 폰을 접는 게 보이는 동안 기다렸다가 — 던지는 순간 서랍을 홱 (열리자마자 골인)
      await st.flow([{ obj: gO, keys: [{ pos: gO.position.clone().lerp(atKnob(knob0), 0.5).add(V(0.02, -0.03, 0.02)), quat: qPull }, { pos: atKnob(knob0), quat: qPull }], w: [1, 0.7] }], 300, ease.inOut);
      s.drawer(0.4);
      await animate(200, (kk) => {
        dr.userData.open = kk;
        dr.position.z = st._drawerHome.z - OUTP * kk;
        gO.position.copy(atKnob(dr.userData.knob()));
      }, ease.out);
    })();
    // 오른손(폰): (29차 2 사용자) 귀에서 떼어 얼굴 옆 조금 앞(내가 잘 보이는 곳)에서 철컥 접는 게 잘 보이게 → 그대로 바깥·뒤로 살짝 감는다 (던지기 전 준비)
    const foldP = earAt.clone().add(V(sx * 0.035, -0.06, 0.07));
    const qFold = qEar.clone().multiply(new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), sx * 0.7)).multiply(new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), 0.25));
    const windP = earAt.clone().add(V(sx * 0.05, 0.0, -0.04));
    const qWind = qEar.clone().multiply(new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), 0.5));
    // 귀에서 떼며 다시 펼쳐 들던 손으로 (손 자리·회전은 서서히)
    if (gNow && gA) gNow.pose = gA.pose;
    animate(300, (kk) => regrip(1 - kk), ease.inOut);
    await Promise.all([
      st.flow([{ obj: m, keys: [{ pos: foldP, quat: qFold }], w: [1] }], 300, ease.inOut),
      wait(140).then(() => {
        s.phoneOpen();
        return animate(110, (kk) => (hinge.rotation.x = OPEN + (CLOSED - OPEN) * kk), ease.in); // (35차 사용자) 접는 건 순식간에 탁
      }),
      animate(300, (kk) => (st.headDrop = drop0 - 0.03 + 0.012 * kk), ease.inOut),
    ]);
    hinge.rotation.x = CLOSED;
    st.gazeAt(V(0.2, T - 0.05, -0.7));
    await st.flow([{ obj: m, keys: [{ pos: windP, quat: qWind }], w: [1] }], 170, ease.inOut);
    hinge.rotation.x = CLOSED;
    // 4) 던진다: 손이 서랍 쪽 대각선(가운데·아래)으로 가속하며 손목을 털고 → 놓는 순간 폰은 그 속도로 날아가 서랍에 쏙 → 손은 반동으로 조금 더 지나갔다가 제자리로
    const gk = gl[k];
    const toward = landOpen.clone().sub(windP);
    const relP = windP.clone().addScaledVector(toward, 0.3).add(V(0, 0.025, 0.02));
    const THROW = 170;
    const qSnap = qWind.clone().multiply(new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), -1.1));
    {
      const p0 = m.position.clone();
      const q0 = m.quaternion.clone();
      await animate(THROW, (kk) => {
        m.position.lerpVectors(p0, relP, kk);
        m.position.y += Math.sin(kk * Math.PI) * 0.012;
        m.quaternion.slerpQuaternions(q0, qSnap, kk);
      }, ease.in);
    }
    st.release(m);
    st.releaseGlove(k);
    // 손: 그 흐름 그대로 대각선 아래로 조금 더 지나가며 손목이 꺾이고 → 튕기듯 감속해 제자리로
    const rk = st.gloveRestPose()[k];
    const thru = gk.position.clone().addScaledVector(toward.clone().normalize(), 0.08).add(V(0, -0.03, 0));
    wait(60).then(() => (st.handPose[k] = 'open'));
    st.flow([{ obj: gk, keys: [{ pos: thru }, { pos: rk.pos, rot: [rk.rot.x, rk.rot.y, rk.rot.z] }], w: [0.3, 1] }], 640, ease.out).then(() => (st.handPose[k] = null));
    // 폰: 놓은 자리에서 서랍 속으로 (낮은 포물선, 손목 스냅에 돌며 들어가 눕는다)
    const FLY = 210;
    const p1 = m.position.clone();
    const q1 = m.quaternion.clone();
    const qLand = new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0.6));
    const qSpin = q1.clone().multiply(new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), -2.4));
    await animate(FLY, (kk) => {
      const L = dr.position.clone().add(V(-0.01, -0.035 + 0.012, 0.07));
      m.position.lerpVectors(p1, L, kk);
      m.position.y += Math.sin(kk * Math.PI) * 0.03;
      m.quaternion.slerpQuaternions(q1, qSpin, Math.min(1, kk * 1.3));
      if (kk > 0.7) m.quaternion.slerp(qLand, (kk - 0.7) / 0.3);
    }, ease.linear);
    await leftHand;
    m.quaternion.copy(qLand);
    s.thunkInDrawer();
    this.active = null;
    st.temps.add(m);
    dr.attach(m); // 서랍과 같이 움직인다
    // 5) 폰이 들어가면 서랍이 저절로 닫힌다 — 왼손은 손잡이를 놓고 제자리로
    const ro = st.gloveRestPose()[other];
    st.handPose[other] = null;
    moveTo(gO, { pos: ro.pos, rot: [ro.rot.x, ro.rot.y, ro.rot.z] }, 520, ease.inOut);
    s.drawer(0.3, true);
    st.gazeAtPlayer();
    await animate(300, (kk) => {
      dr.userData.open = 1 - kk;
      dr.position.z = st._drawerHome.z - OUTP * (1 - kk);
      st.headDrop = drop0 - 0.018 * (1 - kk);
    }, ease.in);
    dr.remove(m);
    st.temps.delete(m);
    st.headDrop = drop0;
    await wait(200);
  }

  // ───────── 수갑 ─────────
  async on_cuffed(e) {
    const st = this.stage;
    const a = this.active;
    const m = a.mesh;
    this.active = null;
    st.temps.delete(m);
    if (e.side === 'dealer') await this._cuffDealer(m);
    else await this._cuffPlayer(m, a.glove);
    this.hud.caption(e.side === 'dealer' ? '⛓️ 딜러에게 수갑를 채웠다' : '⛓️ 나에게 수갑가 채워졌다', 'system');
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
  /** (72차) 이어하기: 연출 없이 수갑이 채워진 마지막 모습 그대로 놓는다 */
  placeCuffs(side) {
    const st = this.stage;
    const m = makeItem('cuffs');
    const cu = m.userData;
    cu.setFold?.(0);
    cu.setOpen?.(0, 0);
    cu.setOpen?.(1, 0);
    if (side === 'dealer') {
      m.position.copy(CUFF_POINT);
      m.rotation.set(0, 0, 0);
      m.scale.setScalar(1.7);
      st.dealerCuffed = true;
      st.glovesRest(0);
    } else {
      m.quaternion.setFromEuler(new THREE.Euler(0, 0, PCUFF_ANG));
      m.scale.setScalar(1.5);
      m.position.copy(this._cuffPos(st.playerCuffPoint(), PCUFF_ANG, 1.5));
    }
    this.cuffMesh[side] = m;
    st.add(m);
  }
  /** 딜러가 나에게 (GIF 7, 2026-11-13): 수갑을 쥔 손이 테이블 위로 길게 뻗어 오는 동안 내 고개가 왼쪽 아래로 확 돌아가고,
   *  손은 테이블 내 쪽 왼편(내 왼손 자리)에 수갑을 탁 채워 놓고 곧바로 빠진다. 수갑은 테이블 위에 놓인 채 보인다 */
  async _cuffPlayer(m, gloveKey) {
    const st = this.stage;
    const k = gloveKey ?? 'r';
    const gl = st.dealer.userData.gloves[k];
    const cu = m.userData;
    // (2026-11-15 사용자) 가져온 뒤 내 손에 채우기까지 머뭇거리지 않게 — 시선은 손이 출발하며 같이 옮긴다
    st.look('sit', 300);
    const P = st.playerCuffPoint();
    // (2026-11-13 사용자) 내가 직접 왼손에만 끼고 있는 모양: 왼손목에 걸린 고리(고리 축 = 내 팔 방향)를 축으로, 사슬과 나머지 고리는 위로 서 있다
    const q1 = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, PCUFF_ANG));
    const SC1 = 1.5;
    const P1 = this._cuffPos(P, PCUFF_ANG, SC1);
    st.gazeAt(P);
    const m0 = m.position.clone();
    const mq0 = m.quaternion.clone();
    const s0 = m.scale.x;
    // (34차 사용자) 예전처럼 일단 딜러 몸 쪽(쉬는 손 자리)으로 가져왔다가 → 내 손목으로 쭉 뻗는다. 다만 딜러 쪽에서 멈칫하지 않는다:
    // 칸 → 몸 앞 → 내 손목을 시간 매듭으로 이은 한 곡선 (몸 앞은 느려질 뿐 멈추지 않고 지나치는 점).
    // 손목 방향은 가져오는 동안 그대로, 뻗어 오는 동안 팔이 뻗는 방향을 따라 서서히 (어느 칸에서 집었든 같은 각도), 마지막에만 고리가 맞춰진다
    const gG = st.grips.get(m);
    const armQ = (p) => (gG ? this._reachQ(k, p).multiply(gG.q.clone().invert()) : mq0);
    const restH = st.gloveRestPose()[k];
    const via = m0.clone().add(restH.pos.clone().sub(gl.position)).add(V(0, 0.02, 0));
    const T1 = 560;
    const T2 = Math.round(380 + via.distanceTo(P1) * 300);
    // (35차 사용자) 가져온 뒤 0.2초쯤 그대로 들고 있다가 뻗는다 (34차에는 멈추지 않고 지나쳐서 거의 직행처럼 보였다)
    const HOLD = 200;
    const T_GO = T1 + HOLD + T2;
    const tanV = V(0, 0, 0);
    const herm = (a, b, ta, tb, u, dt) => {
      const u2 = u * u;
      const u3 = u2 * u;
      return a.clone().multiplyScalar(2 * u3 - 3 * u2 + 1).addScaledVector(ta, (u3 - 2 * u2 + u) * dt).addScaledVector(b, -2 * u3 + 3 * u2).addScaledVector(tb, (u3 - u2) * dt);
    };
    const Z0 = V(0, 0, 0);
    const sm = (x) => { const c = Math.min(1, Math.max(0, x)); return c * c * (3 - 2 * c); };
    wait(T1 + HOLD + T2 * 0.3).then(() => animate(350, (kk) => cu.setOpen(0, 0.7 * kk)));
    await Promise.all([
      animate(
        T_GO,
        (_, raw) => {
          const ms = raw * T_GO;
          if (ms < T1) {
            m.position.copy(herm(m0, via, Z0, tanV, ms / T1, T1));
            m.position.y += Math.sin((ms / T1) * Math.PI) * 0.03;
          } else if (ms < T1 + HOLD) {
            m.position.copy(via);
          } else {
            const u = (ms - T1 - HOLD) / T2;
            m.position.copy(herm(via, P1, tanV, Z0, u, T2));
            m.position.y += Math.sin(u * Math.PI) * 0.05;
            m.quaternion.copy(mq0).slerp(armQ(m.position), sm(u / 0.6));
            m.quaternion.slerp(q1, sm((u - 0.72) / 0.28));
            m.scale.setScalar(s0 + (SC1 - s0) * u);
          }
        },
        ease.linear,
      ),
      wait(T_GO - 250).then(() => st.cameraTo(st.playerCuffView(), 220, ease.inOut)),
    ]);
    await this._hold('cuffMe');
    // 철컥 — 고리가 닫히고, 손은 바로 빠진다
    await animate(80, (kk) => cu.setOpen(0, 0.7 * (1 - kk)));
    st.unholdSway(m, true); // 손을 떠나 테이블에 놓였다
    st.release(m);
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
    const SC = 1.55; // (28차 사용자) 톱을 더 크게 (1.4 → 1.55)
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
      st.handPose.r = 'sawFist'; // 흔들림을 꺼도 손은 계속 주먹으로 쥐고 있다
      st.gazeAtPlayer();
      const gr = d.gloves.r;
      const HOFF = V(0, 0.105, -0.015); // _dealerHold('saw').off — 손잡이 가운데를 쥔 주먹
      st.gun.updateMatrixWorld();
      const C = st.gun.localToWorld(cutLocal.clone());
      const gd = V(0, 0, -1).applyQuaternion(st.gun.quaternion).setY(0).normalize(); // 총구 방향(테이블 위)
      const side = new THREE.Vector3().crossVectors(gd, UP).normalize(); // 총구를 볼 때 오른쪽 (= 내 기준 오른쪽)
      const BL = L * m.scale.x; // (2026-11-15 사용자) 집으면서 커지지 않는다 — 칸에 놓인 크기 그대로
      // 박힌 톱의 방향: 날(+x)은 아래로, 그을 때 손잡이가 앞서도록 날 끝은 살짝 뒤(+side)로 / 톱니(-y)는 그을 방향(-side)
      const stabQ = (lean) => {
        const X = V(0, -1, 0).addScaledVector(side, lean).normalize();
        const Y = side.clone().addScaledVector(X, -side.dot(X)).normalize();
        return basis(X, Y, new THREE.Vector3().crossVectors(X, Y));
      };
      const DEPTH = 0.045; // 날 끝이 테이블 속으로 들어가는 깊이 (2026-11-15 사용자: 더 깊게)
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
      // (28차 사용자) 더 위협적으로 세게·빠르게: 손이 순간 살짝 치켜올라갔다가(0.13초) → 가속하며 내리꽂는다(0.14초).
      //  시점은 치켜드는 순간 출발해 박히는 순간 도착. 박히면 머리가 더 크게 움찔, 나무 조각이 더 튀고, 박힌 날이 부르르 떤다
      const w0 = m.position.clone();
      const WIND_MS = 130;
      const STAB_MS = 140;
      const wind = w0.clone().add(V(0, 0.05, 0)).addScaledVector(side, 0.006);
      st.camDirect = true; // 빠른 이동 중에 시선이 늦게 따라가거나 컷으로 바뀌지 않게
      const camGo = Promise.all([st.cameraTo(camA, WIND_MS + STAB_MS, ease.inOut), st.zoomTo(TUNE.dSawZoom, WIND_MS + STAB_MS)]);
      await animate(WIND_MS, (k) => {
        m.position.lerpVectors(w0, wind, k);
        gr.position.copy(m.position).add(HOFF);
      }, ease.out);
      await animate(STAB_MS, (k) => {
        m.position.lerpVectors(wind, hingeStab, k);
        gr.position.copy(m.position).add(HOFF);
      }, (k) => k * k * k);
      await camGo;
      st.camDirect = false;
      s.bladeStab(); // 날이 단단한 나무 테이블에 "턱"
      s.metalThud();
      st.headKick(-0.022);
      st.spawnBits(V(Tip.x, T + 0.004, Tip.z), { count: 16, color: 0x1a4a44, size: 0.0038, speed: 0.75, life: 0.6 });
      // 박힌 날이 부르르 (날 끝은 테이블 속 그 자리, 손잡이 쪽이 떨린다)
      const VIB = 280;
      await animate(VIB, (k) => {
        const v = Math.sin(k * Math.PI * 9) * (1 - k) * (1 - k);
        const lean = LEAN0 + 0.008 * v; // (31차 사용자) 떨림 거의 없이
        m.position.copy(tipAt(Tip, lean));
        m.quaternion.copy(stabQ(lean));
        gr.position.copy(m.position).add(HOFF);
      }, ease.linear);
      await this._hold('dealerSaw');
      // 박힌 채 잠깐 (시점은 그대로, 아주아주 살짝 줌 아웃)
      st.zoomTo(TUNE.dSawZoom - 0.04, TUNE.dSawWait2 + 300);
      await wait(Math.max(0, TUNE.dSawWait2 - VIB));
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
      // 4) (2026-11-15 사용자 27차) 톱을 위로 "천천히" 뽑는다 — Y 값만 곧게 올리지 않고 사람 손처럼:
      //    박힌 날을 빼느라 처음엔 앞뒤로 살짝 흔들며(나무에 물린 걸 푸는 듯) 조금씩 올라오고, 올라오는 동안 손이 조금씩 흔들리며 딜러 쪽으로 기운다.
      //    날 끝이 테이블에서 빠진 뒤부터 날이 서서히 접힌다(끝에서 틱) → 멈춤 없이 그대로 옆 어둠으로 가볍게 버린다. 시선은 뽑는 도중부터 천천히 제자리로
      const pu0 = m.position.clone();
      const qu0 = m.quaternion.clone();
      const up1 = pu0.clone().add(V(-0.05, 0.22, -0.07));
      const qu1 = new THREE.Quaternion().setFromAxisAngle(V(0.2, 0, 1).normalize(), 0.3).multiply(qu0);
      const closed = m.userData.closedAngle ?? -Math.PI;
      const rockAx = gd.clone(); // 총 방향 축으로 앞뒤로 까딱 (날이 나무에서 풀려나게)
      const sm = (x) => {
        const c = Math.min(1, Math.max(0, x));
        return c * c * (3 - 2 * c);
      };
      const nq = new THREE.Quaternion();
      const PULL_MS = 1150;
      const back = wait(PULL_MS * 0.5).then(() => Promise.all([this.goHome(900), st.zoomTo(1, 900)]));
      let ticked = false;
      await animate(
        PULL_MS,
        (_, u) => {
          const g = sm(u);
          const pi = Math.PI;
          // 처음엔 나무에 물려 거의 안 올라오다가(살짝 버팀) 빠지면서 쑥 — 그다음 천천히
          const lift = sm(u * 1.05) * 0.85 + sm((u - 0.12) / 0.3) * 0.15;
          const free = 1 - sm(u / 0.38); // 박혀 있는 동안만 흔들어 빼는 동작
          m.position.lerpVectors(pu0, up1, lift);
          m.position.x += 0.0045 * Math.sin(u * pi * 3.1 + 0.4) * (1 - 0.5 * u) + 0.002 * Math.sin(u * pi * 7.3 + 1.2);
          m.position.y += 0.003 * Math.sin(u * pi * 4.4 + 0.7) * (1 - u);
          m.position.z += 0.004 * Math.sin(u * pi * 2.5 + 1.9) * (1 - 0.4 * u);
          m.quaternion.slerpQuaternions(qu0, qu1, g);
          nq.setFromAxisAngle(rockAx, 0.075 * Math.sin(u * pi * 5.5) * free + 0.02 * Math.sin(u * pi * 2.2 + 0.8) * (1 - free));
          m.quaternion.premultiply(nq);
          // 날 끝이 테이블에서 빠진 뒤부터 서서히 접힌다
          const f = sm((u - 0.36) / 0.5);
          blade.rotation.z = closed * f;
          if (!ticked && f > 0.97) {
            ticked = true;
            s.bladeTick?.();
          }
        },
        ease.linear,
      );
      blade.rotation.z = closed;
      if (!ticked) s.bladeTick?.();
      this.active = null;
      // 멈추지 않고 그대로 딜러 옆(내 기준 왼쪽 뒤) 어둠으로 가볍게 버린다
      const pe = m.position.clone();
      const qe = m.quaternion.clone();
      const twist = (a) => new THREE.Quaternion().setFromAxisAngle(V(0.3, 0, 1).normalize(), a).multiply(qe);
      await this._fling(
        m,
        'r',
        [
          { pos: pe.clone().add(V(-0.04, 0.035, -0.03)), quat: twist(0.12) },
          { pos: pe.clone().add(V(-0.12, 0.045, -0.09)), quat: twist(0.35) },
          { pos: pe.clone().add(V(-0.2, 0.02, -0.15)), quat: twist(0.6) },
          { pos: pe.clone().add(V(-0.24, -0.02, -0.18)), quat: twist(0.7) },
        ],
        850,
        { rel: 0.55, spin: 5, lift: 0.35, gain: 0.9 },
      );
      await back;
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
    st.shrinkStuck(); // (86차 사용자) 돋보기로 본 탄을 맥주로 빼면 꽂힌 돋보기도 사라진다
    // 칙 — 따개만 들었다 눕힌다 (마시는 구멍은 그 사람 쪽)
    const openCan = async (quiet = false) => {
      await animate(110, (k) => setTab(1.15 * k), ease.out);
      if (!quiet) s.canOpen(); // (2026-11-15 사용자) 딜러는 캔 따는 소리 없음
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
      st.toss(m, V(0.15, -0.5, 0.5), 5, 1.2);
      await wait(180);
      // 탄 빼기: 총을 집을 때와 똑같이 들어서(기본 시선, 든 자세) 펌프를 당긴다 — 딜러를 쏜 뒤 탄피를 뺄 때와 같은 손 모양
      st.follow(null); // (50차 사용자) 맥주 뒤 펌프도 시선이 따라가지 않는다
      const gTilt = this._gk('pickTilt');
      const held = st.gunPose('held');
      const gmid = { pos: gTilt.pos.clone().lerp(held.pos, 0.5).add(V(0, 0.05, 0)), quat: gTilt.quat.clone().slerp(held.quat, 0.5) };
      await st.gunPath([[gTilt, 0.7], [gmid, 1], [held, 1.1]], 640, ease.inOut);
      await this._hold('eject');
      // 펌프를 끝까지 당기면 탄이 튀어나간다 — 무슨 탄인지는 글로 알려 주지 않는다 (튀어나간 탄 색을 보고 안다)
      await st.pump({ eject: e.shell });
      if (this.tally) this.tally = { ...this.tally, [e.original]: this.tally[e.original] - 1 }; this.shellsLeft = Math.max(0, (this.shellsLeft ?? 0) - 1);
      await wait(420);
      await this._gunToTable(600);
      st.follow(null);
      s.thud();
      await this.goHome(450);
    } else {
      // 딜러: 왼손으로 캔을 들고 칙 → 고개를 들며 마시고 → 고개가 내려오면서 (내 기준) 오른쪽으로 휙 버리고,
      // 그와 동시에 오른손이 바로 펌프로 가서 당긴다 (총은 그대로 테이블 위)
      const d = st.dealer.userData;
      // (2026-11-15 사용자) 맥주는 왼손으로 가져와 왼손으로 마시고, 왼손으로 버리며 오른손이 펌프로 출발
      const k = a.glove ?? 'l';
      const pk = 'r';
      const tx = k === 'r' ? -1 : 1; // 캔을 버리는 쪽 (쥔 손 바깥쪽)
      const gk = d.gloves[k];
      const hold = m.position.clone();
      const flip = m.quaternion.clone(); // 구멍이 딜러 쪽
      st.gazeAt(hold);
      // 칙 — 따는 힘에 캔이 살짝 눌렸다 돌아온다 (손도 같이)
      const g0 = gk.position.clone();
      void g0;
      await Promise.all([
        openCan(true),
        animate(300, (t) => {
          const b = Math.sin(t * Math.PI) * 0.005;
          m.position.copy(hold).add(V(0, -b, 0));
        }, ease.linear),
      ]);
      // 입으로 들어 올리며 기울이고, 고개는 같이 젖혀진다 — 하나의 곡선 (중간에 멈추지 않는다)
      // (28차 사용자) 턱이 아니라 입에서 마시게: 예전보다 6cm 위
      const mouth = st.headPos().add(V(0.02, -0.04, 0.25)).add(d.mouthShift?.() ?? V(0, 0, 0)); // (60차 사용자) 입 위치에 맞게 5cm 더 위 / (86차) 하드 = 가면 입
      st.gazeOn = false;
      const hq0 = d.head.rotation.x;
      const tilt = new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), -1.75).multiply(flip);
      const drinkAt = mouth.clone().add(V(0, 0.05, -0.02));
      const UPX = -0.5;
      await Promise.all([
        st.flow(
          [
            { obj: m, keys: [{ pos: mouth, quat: flip.clone().slerp(tilt, 0.25) }, { pos: drinkAt, quat: tilt }], w: [1, 1.1] },
          ],
          950,
          ease.inOut,
        ),
        wait(250).then(() => animate(700, (t) => (d.head.rotation.x = hq0 + (UPX - hq0) * t))),
      ]);
      // (34차 사용자) 딜러는 꿀꺽 소리도, 고개 까딱임도 없다 — 원샷: 캔과 고개를 한 번만 쭈욱 천천히 더 젖혔다가 내려온다
      const tq = new THREE.Quaternion();
      await animate(
        760,
        (kk) => {
          m.position.copy(drinkAt).add(V(0, 0.016 * kk, -0.004 * kk));
          m.quaternion.copy(tq.setFromAxisAngle(V(1, 0, 0), -0.3 * kk)).multiply(tilt);
          d.head.rotation.x = UPX - 0.12 * kk;
        },
        ease.out,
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
      // (28차 사용자) 고개가 내려오며 캔을 아래로 툭 떨어뜨리고, 왼손은 곧바로 기본 자세(기본 손 모양)로 — 동시에 오른손은 펌프로
      const hx = d.head.rotation.x;
      const drop = drinkAt.clone().add(V(0.035 * tx, -0.08, 0.01));
      await Promise.all([
        animate(260, (t) => (d.head.rotation.x = hx + (0.12 - hx) * t), ease.out),
        st.flow([{ obj: m, keys: [{ pos: drop, quat: flip.clone().slerp(tilt, 0.35) }] }], 220, ease.inOut),
      ]);
      this.active = null;
      st.unholdSway(m, true);
      st.toss(m, V(0.08 * tx, -0.35, -0.12), 2.5, 1.4); // 손을 펴면 그대로 아래로 떨어진다
      const reach = goPump();
      if (k !== pk) {
        st.releaseGlove(k);
        st.handPose[k] = 'open';
        const rk = st.gloveRestPose()[k];
        wait(90).then(() => (st.handPose[k] = null));
        moveTo(gk, { pos: rk.pos, rot: [rk.rot.x, rk.rot.y, rk.rot.z] }, 480, ease.inOut);
      }
      st.gazeOn = true;
      st.gazeAt(st.gun.position);
      await reach;
      animate(250, (t) => (d.head.rotation.x = 0.12 * (1 - t)));
      // 펌프를 끝까지 쭉 당겨(탄이 튀어나감) 잠깐 멈췄다가 민다 — 손은 펌프를 그대로 따라간다.
      // 무슨 탄인지는 글로 알려 주지 않는다 (튀어나간 탄 색으로 안다)
      const gp = pumpAt.clone();
      const gl = d.gloves[pk];
      await st.pump({ eject: e.shell, by: 'dealer', onMove: (dz) => gl.position.copy(gp).addScaledVector(zdir, dz * st.gun.scale.z) });
      if (this.tally) this.tally = { ...this.tally, [e.original]: this.tally[e.original] - 1 }; this.shellsLeft = Math.max(0, (this.shellsLeft ?? 0) - 1);
      st.handPose[pk] = null;
      await st.glovesRest(450);
      st.gazeAtPlayer();
      await wait(150); // (52차) 딜러는 곧바로 다음 행동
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
      // (35차 사용자) 암흑시야에서 꺼내면 기계 윗면이 나를 보게 들고 있다(손에 든 듯 흔들림) → 불빛이 삐 삐 삐 삐 →
      // 가운데 밸브 손잡이가 가로에서 세로로 "촥" → 끝. 왼쪽 아래로 사라진다
      const base = st.view('base');
      pos = st.viewPointOf(base, 0.3, 0.0, -0.075);
      const qF = this._frontQuat('inverter', pos, base.pos);
      valve.rotation.y = 0; // 기본 = 세로
      const { setTop } = m.userData;
      st.holdSway(m, { amp: 0.8 });
      await st.flow([{ obj: m, keys: [{ pos, quat: qF, scale: 1.5 }] }], 380, ease.out);
      // (37차 사용자) 쓰는 동안 천천히 얼굴 쪽으로 다가오며 조금 들어 올린다 — 떨림 없이, 두 손으로 기계를 잡고 균형을 잡듯
      // 앞뒤·좌우로 느리고 고르게 기운다. 스위치 양옆의 흰 표시등 네 개가 한꺼번에 삑 삑 삑 삑
      const near = st.viewPointOf(base, 0.22, 0.0, -0.006); // (55차 사용자) 화면 가운데 가까이까지 올라와서 작동
      const tq = new THREE.Quaternion();
      const te = new THREE.Euler();
      let wt = 0; // 균형 잡는 움직임의 시간(초) — 다가올 때와 멀어질 때가 끊기지 않게 이어 쓴다
      // (43차 사용자) 좌우로 더 흔들고, 다가오면서 윗면이 아주 살짝 위로 들린다(lift) → 그 상태에서 촥
      let lift = 0;
      const balance = (amp) => {
        const u = Math.min(1, wt / 0.35) * amp;
        te.set(Math.sin(wt * 5.2) * 0.04 * u - 0.13 * lift, Math.sin(wt * 3.9 + 1.3) * 0.075 * u, Math.sin(wt * 3.9 + 2.9) * 0.085 * u);
        m.quaternion.copy(qF).multiply(tq.setFromEuler(te));
        m.position.x += Math.sin(wt * 3.9 + 2.9) * 0.011 * u;
        m.position.y += Math.sin(wt * 5.2 + 0.6) * 0.0025 * u;
      };
      // (52차 사용자) 다가오는 건 원래 속도 그대로 (빠르게 한 건 멀어지는 것만)
      const APP = 1450; // 다가오는 시간
      const B0 = 380; // 첫 삑
      const PER = 215; // 삑 주기
      let blips = 0;
      await animate(APP, (k, raw) => {
        const ms = raw * APP;
        wt = ms / 1000;
        m.position.lerpVectors(pos, near, k);
        lift = k;
        balance(1);
        const bi = Math.floor((ms - B0) / PER);
        const on = ms >= B0 && bi < 4 && (ms - B0) % PER < 105;
        setTop(on);
        if (on && bi >= blips) {
          blips = bi + 1;
          s.blip(1);
        }
      }, ease.inOut);
      setTop(false);
      // 촥 — 다가옴이 끝나면 멀어지면서, 세로로 서 있던 손잡이가 반시계로 한 번에 돌아 가로에서 멈춘다 (막혀 있던 스프링이 튀듯, 살짝 지나쳤다 제자리)
      s.latch(); // (51차 사용자) "쉬익" 대신 쇠 걸쇠가 걸리는 "철컥"
      animate(170, (k) => {
        const a = k < 0.24 ? (k / 0.24) * 1.13 : 1 + 0.13 * Math.cos(((k - 0.24) / 0.76) * Math.PI * 2.5) * (1 - (k - 0.24) / 0.76);
        valve.rotation.y = (Math.PI / 2) * a;
      }, ease.linear).then(() => (valve.rotation.y = Math.PI / 2));
      // (41차 사용자) 멀어지는 건 천천히가 아니라 한 번에 "촥" — 손이 아주 빠르게 움직여 그 자리에 딱 멈춘다
      const w0 = wt;
      await animate(104, (k, raw) => { // (53차 사용자) 멀어지는 속도 30% 느리게 (80 → 104ms)
        wt = w0 + raw * 0.104;
        m.position.lerpVectors(near, pos, k);
        lift = 1 + 3.2 * k; // (44차 사용자) 멀어지면서 윗면이 천장 쪽으로 더 눕는다 (약 30도)
        balance(1 - raw);
      }, (t) => 1 - Math.pow(1 - t, 3));
      const qEnd = m.quaternion.clone();
      // 멈추는 순간의 아주 작은 반동 (지나치지 않고 제자리에서 툭)
      const back = near.clone().sub(pos).normalize();
      await animate(110, (k) => m.position.copy(pos).addScaledVector(back, -0.0022 * Math.sin(k * Math.PI) * (1 - k)), ease.linear);
      m.position.copy(pos);
      await wait(260);
      // 내가 버리듯: 손목을 살짝 감았다가(오른쪽 위로 조금) 왼쪽 아래로 휙 뿌린다 — 손을 떠난 뒤엔 돌면서 중력으로 떨어진다
      st.unholdSway(m, true);
      this.active = null;
      if (st.followObj === m) st.follow(null);
      const p1 = m.position.clone();
      const wind = p1.clone().add(V(0.022, 0.012, 0.004));
      const rel = p1.clone().add(V(-0.085, -0.03, 0.03));
      const qW = qEnd.clone().multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(0.05, 0.1, -0.12)));
      const qR = qEnd.clone().multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.12, -0.25, 0.4)));
      await animate(170, (k) => {
        m.position.lerpVectors(p1, wind, k);
        m.quaternion.copy(qEnd).slerp(qW, k);
      }, ease.inOut);
      const TH = 150;
      await animate(TH, (k) => {
        m.position.lerpVectors(wind, rel, k);
        m.quaternion.copy(qW).slerp(qR, k);
      }, (t) => t * t);
      // 놓는 순간의 손 속도 그대로 (t² 가속의 끝 속도 = 2 × 거리 / 시간)
      st.toss(m, rel.clone().sub(wind).multiplyScalar(2000 / TH), 6, 1.2);
      await wait(380);
      return;
    } else {
      // 딜러 (30차 사용자): 왼손은 가져온 그대로 — 정면으로 쥔 주먹(손등이 내 기준 오른쪽)에 기계가 세워져 있다. 돌리거나 내밀지 않는다.
      // 오른 주먹: 고개가 (딜러 기준) 오른쪽으로 살짝 돌며 몸을 비틀고 → 주먹은 오른쪽 위로 당겨졌다가 → 몸통을 축으로 살짝 돌며(완전 일자 아님)
      // 가속해 기계 면을 "팍". 주먹의 손등은 거의 내 쪽(세로 주먹). 4번. 맞을수록 기계가 찌그러지고, 다 치면 0.8초쯤 내려다본 뒤 떨어뜨린다.
      const holder = a.glove ?? 'l';
      const fist = holder === 'l' ? 'r' : 'l';
      const sx = holder === 'l' ? 1 : -1; // 기계를 든 쪽 (내 기준 x 부호)
      const hold = m.position.clone();
      pos = hold;
      const gl = st.dealer.userData.gloves;
      const f = gl[fist];
      st.gazeAt(hold);
      st.releaseGlove(fist);
      st.handPose[fist] = 'fist';
      m.updateMatrixWorld(true);
      const KN = GRIP_FIST.clone().add(V(0, 0, 0.032)); // 장갑 원점 → 주먹 앞면(손가락 마디)
      const H = m.localToWorld(V(0.012, 0.0125, 0)).add(V(-sx * 0.003, 0, 0)); // 맞는 곳: 주먹 위로 나온 면의 가운데
      const Rw = H.clone().add(V(-sx * 0.48, 0.105, -0.085)); // (36차 사용자) 더 멀리 당긴다 // 다 당긴 곳: (딜러 기준) 오른쪽·조금 위
      // (80차 사용자: 주먹 궤적이 너무 일정함) 네 번마다 당기는 곳·휘는 길·맞는 곳·속도가 제각각 — 사람이 막 내려치듯
      const rr = (a) => (Math.random() * 2 - 1) * a;
      const hits = [0, 1, 2, 3].map((i) => {
        const Hi = H.clone().add(V(rr(0.005), rr(0.006), rr(0.003)));
        const Rwi = Rw.clone().add(V(-sx * rr(0.07), rr(0.06) + (i === 3 ? 0.05 : 0), rr(0.045)));
        // 치는 길: 몸통을 축으로 돌아 들어온다 (가운데가 내 쪽으로 볼록 — 볼록한 정도·방향이 매번 다름)
        const Cmi = Rwi.clone().lerp(Hi, 0.45 + rr(0.15)).add(V(rr(0.035), 0.012 + rr(0.035), 0.055 + rr(0.035)));
        return {
          H: Hi,
          Rw: Rwi,
          Cm: Cmi,
          ms: Math.round((i === 3 ? 74 : 62) + rr(14)), // 박는 데 걸리는 시간
          pw: 1.8 + Math.random() * 0.9, // 가속하는 모양 (클수록 끝에서 확 빨라짐)
          back: Math.round(245 + rr(55)), // 튕겨 나와 다시 당기는 시간
          stay: Math.round(26 + rr(14)), // 박힌 채 머무는 시간
          rb: V(-sx * (0.05 + Math.random() * 0.05), 0.015 + Math.random() * 0.035, rr(0.02)), // 튕겨 나오는 방향
          twist: rr(0.18), // 주먹 각도도 조금씩
        };
      });
      let cur = hits[0];
      const path = (u, hh = cur) => {
        const a1 = hh.Rw.clone().lerp(hh.Cm, u);
        const b1 = hh.Cm.clone().lerp(hh.H, u);
        return a1.lerp(b1, u);
      };
      // 주먹: 마디가 기계 면으로, 손등은 거의 내 쪽 (세로 주먹 — 엄지가 위). 완전히 90도는 아님
      const qOf = (zx, zy, zz) => {
        const Z = V(sx * zx, zy, zz).normalize();
        const Y = V(0, 0.5, 1);
        Y.addScaledVector(Z, -Y.dot(Z)).normalize();
        const X = new THREE.Vector3().crossVectors(Y, Z);
        return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(X, Y, Z));
      };
      // (31차 사용자 [🛠 조정]) 치는 순간 주먹: 자기 축으로 (0, -2, -30)도 더, 자리 (0.002, -0.006, -0.010)
      const qPunch = qOf(1, -0.2, 0.0).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(0, -0.035 * sx, -0.524 * sx)));
      H.add(V(0.002 * sx, -0.006, -0.01));
      const qWind = qOf(0.85, -0.1, 0.5); // 당겼을 땐 손목이 내 쪽으로 살짝 열림
      const glovePos = (fp, q) => fp.clone().sub(KN.clone().applyQuaternion(q));
      // 찌그러짐: 부품들의 처음 자리·각도를 기억해 두고, 맞을수록 맞은 곳이 움푹 (밑면 쪽으로) 휘고 부품이 틀어진다
      const parts = m.children.map((c) => ({ c, p: c.position.clone(), r: c.rotation.clone(), j: [Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5] }));
      const crumple = (amt) => {
        for (const { c, p, r, j } of parts) {
          const u = Math.max(0, 1 - ((p.x - 0.012) / 0.04) ** 2);
          c.position.set(p.x, p.y - amt * 0.009 * u, p.z + amt * 0.002 * j[2]);
          c.rotation.set(r.x + amt * 0.22 * j[0], r.y + amt * 0.18 * j[1], r.z + amt * (0.28 * ((p.x - 0.012) / 0.04) + 0.18 * j[2]));
        }
      };
      const YAW = 0; // (35차 사용자) 칠 때 고개를 좌우로 돌리지 않는다 — 시선은 인버터에 고정
      const yaw0 = st.headYaw;
      // 1) 몸을 비틀며 주먹을 오른쪽 위로 당긴다
      await Promise.all([
        moveTo(f, { pos: glovePos(hits[0].Rw, qWind), quat: qWind }, 420, ease.inOut),
        animate(420, (kk) => (st.headYaw = yaw0 + (YAW - yaw0) * kk), ease.inOut),
      ]);
      const h0 = m.position.clone();
      const q0m = m.quaternion.clone();
      const shove = (i) => {
        // 맞는 순간 기계가 든 손째 밀렸다가 돌아온다
        const kick = 0.014 + i * 0.003;
        const qK = new THREE.Quaternion().setFromAxisAngle(V(0, 0, 1), -sx * 0.1);
        return animate(200, (kk) => {
          const e = Math.sin(Math.min(1, kk * 1.6) * Math.PI) * (1 - kk * 0.3);
          m.position.copy(h0).add(V(sx * kick * e, -0.004 * e, 0));
          m.quaternion.copy(q0m).slerp(qK.clone().multiply(q0m), e);
        }, ease.linear).then(() => {
          m.position.copy(h0);
          m.quaternion.copy(q0m);
        });
      };
      for (let i = 0; i < 4; i++) {
        const last = i === 3;
        cur = hits[i];
        const qP = qPunch.clone().multiply(new THREE.Quaternion().setFromAxisAngle(V(0, 0, 1), cur.twist));
        // 2) 가속하며 박는다 — 몸(고개)도 같이 돌아 들어온다
        await animate(cur.ms, (kk) => {
          const u = Math.pow(kk, cur.pw);
          f.quaternion.copy(qWind).slerp(qP, Math.min(1, kk * 1.3));
          f.position.copy(glovePos(path(u), f.quaternion));
          st.headYaw = YAW * (1 - u * 1.25);
        }, ease.linear);
        s.crunch(i, last); // (80차 사용자) "뚱" 대신 기계가 부서지는 소리
        crumple((i + 1) / 4);
        const sh = shove(i);
        await wait(last ? 70 : cur.stay); // 3) 박힌 채 아주 잠깐
        if (last) {
          await sh;
          break;
        }
        // 4) 튕겨 나왔다가 다음 번 당기는 곳으로 (멈추지 않고 이어서, 고개도 다시 돌아감) — 다음 주먹의 길로 넘어간다
        const nx = hits[i + 1];
        const rbI = cur.H.clone().add(cur.rb);
        const curH = cur.H;
        await animate(cur.back, (kk) => {
          const b = Math.min(1, kk / 0.3);
          const fp = kk < 0.3 ? curH.clone().lerp(rbI, ease.out(b)) : rbI.clone().lerp(path(0, nx), ease.inOut((kk - 0.3) / 0.7));
          if (kk >= 0.3) fp.z += Math.sin(((kk - 0.3) / 0.7) * Math.PI) * (0.015 + Math.abs(nx.twist) * 0.12);
          f.quaternion.copy(qP).slerp(qWind, ease.inOut(kk));
          f.position.copy(glovePos(fp, f.quaternion));
          st.headYaw = YAW * (-0.25 + 1.25 * ease.inOut(kk));
        }, ease.linear);
      }
      // 주먹은 천천히 기본 손 모양으로 제자리, 고개도 돌아옴 — 딜러는 찌그러진 기계를 0.8초쯤 내려다보고 아래로 툭 떨어뜨린다
      st.handPose[fist] = null;
      const rest = st.gloveRestPose()[fist];
      const back = moveTo(f, { pos: rest.pos, rot: [rest.rot.x, rest.rot.y, rest.rot.z] }, 1000, ease.inOut);
      const yawNow = st.headYaw;
      animate(500, (kk) => (st.headYaw = yawNow + (yaw0 - yawNow) * kk), ease.inOut);
      st.gazeAt(H.clone());
      await wait(800);
      this.active = null;
      st.unholdSway(m, true);
      const p0 = m.position.clone();
      await this._fling(
        m,
        holder,
        [
          { pos: p0.clone().add(V(sx * 0.01, -0.03, -0.01)) },
          { pos: p0.clone().add(V(sx * 0.03, -0.1, -0.03)) },
        ],
        480,
        { rel: 0.3, spin: 1.5, lift: 0, gain: 0.5 },
      );
      await back;
      st.headYaw = yaw0;
      st.gazeAtPlayer();
      await wait(300);
      return;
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
    // 나는 왼쪽으로 휙, 딜러는 쥔 왼손으로 바깥쪽(딜러 왼쪽)으로 던져 버린다
    this._toss(mine ? -1 : a.glove === 'r' ? -1 : 1);
    if (!mine) st.gazeAtPlayer();
    await wait(mine ? 500 : 150);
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
    // 딜러 (28차 사용자): 오른손(P)은 살짝 쥐는 손(pinch)으로, 손등이 위·손가락이 알약 쪽을 향한 채 서랍을 미는 동안 다가온다
    // (예전엔 손을 뒤집어 가져오며 손목이 반대 방향으로 한 바퀴 돌았다 → 손 방향을 크게 바꾸지 않는다)
    const gr = d.gloves[P];
    const sP = P === 'r' ? 1 : -1; // 알약 쪽(가운데) 방향 x 부호
    const basisQ = (Z, upHint = UP) => {
      const Xb = new THREE.Vector3().crossVectors(upHint, Z).normalize();
      const Yb = new THREE.Vector3().crossVectors(Z, Xb).normalize();
      return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(Xb, Yb, Z));
    };
    const qPick = basisQ(V(sP * 0.85, -0.42, 0.32).normalize()); // 손가락이 너무 아래로 꺾이지 않게 (손이 얼굴 앞으로 솟지 않음)
    // (29차 사용자) 알약은 엄지·검지로만 집고 나머지 손가락은 다 접는다('pick') — 알약은 손 모델에서 잰 두 손가락 끝 사이에
    const TIP = mine ? V(0, -0.024, 0.082).multiplyScalar(1.08) : st.pinchOf(P, 'pick');
    const tipOf = (q) => TIP.clone().applyQuaternion(q);
    if (mine) {
      // (30차 사용자) 내 알약: 눈앞에 고정해 놓고 서랍만 미는 게 아니라, 손에 든 것처럼 — 상자가 미세하게 흔들리고 시선도 같이 따라 움직인다.
      // 상자를 살짝 들어 속이 보이게 내 쪽으로 기울인 뒤 천천히 연다
      st.holdSway(m, { amp: 1.5 });
      st.follow(m, 0.7);
      const { right, up } = st.frame();
      const qTilt = new THREE.Quaternion().setFromAxisAngle(right, 0.3).multiply(m.quaternion);
      await st.flow([{ obj: m, keys: [{ pos: m.position.clone().addScaledVector(up, 0.012).addScaledVector(right, -0.012), quat: qTilt }], w: [1] }], 420, ease.inOut);
      await wait(160);
      tray.position.x = trayOut;
      m.updateMatrixWorld(true);
      pillOut.copy(pill.getWorldPosition(new THREE.Vector3()));
      tray.position.x = t0;
    }
    // 속 서랍을 옆으로 쓱
    s.paper();
    if (!mine) {
      st.releaseGlove(P);
      st.handPose[P] = 'pick';
    }
    await Promise.all([
      animate(mine ? 620 : 300, (k) => (tray.position.x = trayOut * k), mine ? ease.inOut : ease.out),
      !mine
        ? st.flow(
            [
              {
                obj: gr,
                keys: [
                  { pos: pillOut.clone().sub(tipOf(qPick)).add(V(-sP * 0.04, 0.03, -0.03)), quat: gr.quaternion.clone().slerp(qPick, 0.6) },
                  { pos: pillOut.clone().sub(tipOf(qPick)).add(V(0, 0.004, 0)), quat: qPick },
                ],
                w: [1, 0.6],
              },
            ],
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
      await wait(260); // 열어 놓고 잠깐 본다
      detach();
      // (2026-11-14 사용자 24차) 알약이 눈앞에서 사라지는 게 아니라, 내 입 자리(화면 아래 가운데 바로 밖)로 곧장 들어가 그대로 지나간다.
      // 시선 기준으로: 눈앞 → 화면 아래 가운데 가장자리(입) → 화면 밖 아래 안쪽(목). 입을 지나는 순간 꿀떡
      // (30차 사용자) 너무 빨리 빼서 바로 먹지 않게: 한 알을 천천히 집어 올리고 → 상자는 내려가고 → 알약을 눈앞에서 잠깐 본 뒤 → 입으로
      const show = st.viewPoint(0.24, 0.005, -0.035);
      const mouth = st.viewPoint(0.11, 0, -0.054);
      const pass = st.viewPoint(0.035, 0, -0.1);
      st.follow(pill, 0.6);
      await moveTo(pill, { pos: wp.clone().add(V(0, 0.035, 0)) }, 420, ease.inOut);
      st.unholdSway(m, true);
      // (34차 사용자) 상자가 테이블 위에서 줄어들며 사라지지 않는다 — 내 몸 쪽 테이블 아래로 내려 떨어뜨린다
      this.active = null;
      st.flow([{ obj: m, keys: [{ pos: m.position.clone().lerp(this._chest(), 0.55).add(V(0, -0.01, 0)) }, { pos: this._chest().add(V(0, -0.06, 0.03)) }] }], 560, ease.in).then(() => st.toss(m, V(0, -0.5, 0.25), 3, 1.0));
      st.holdSway(pill, { amp: 1.2 });
      await moveTo(pill, { pos: show }, 520, ease.inOut);
      await wait(420);
      st.unholdSway(pill, true);
      st.follow(null);
      const path = new THREE.CatmullRomCurve3([show, show.clone().lerp(mouth, 0.5).add(st.frame().up.multiplyScalar(0.006)), mouth, pass], false, 'catmullrom', 0.5);
      let gulped = false;
      await animate(
        520,
        (k) => {
          pill.position.copy(path.getPoint(k)); // (35차 사용자) 돌지 않고 일자로 들어간다
          if (!gulped && k > 0.7) {
            gulped = true; // (34차 사용자) 내가 먹을 때 꿀꺽 소리 없음
            st.headKick(0.012);
          }
        },
        ease.in,
      );
      st.remove(pill);
      await wait(380);
      return;
    }
    // 딜러 (28차 사용자): 오른손이 알약을 살짝 쥐어 집는 순간 → 왼손은 상자를 아래로 툭 버리며 곧바로 기본 자세로 →
    // 오른손은 손목 방향을 크게 바꾸지 않고 명치 앞으로 → 동전 튕기듯 위로 → 던지자마자 두 손 모두 기본 손·기본 자리 →
    // 고개를 젖혀 입으로 받고 → 곧바로 나를 보는 기본 자세 그대로 2초 → 결과 (on_pillResult)
    detach();
    st.unholdSway(m, true);
    {
      const bp = m.position.clone();
      const sB = B === 'l' ? 1 : -1;
      this.active = null; // 상자는 여기서 버린다 (_dispose 가 다시 던지지 않게)
      this._fling(m, B, [{ pos: bp.clone().add(V(sB * 0.03, -0.05, -0.02)) }, { pos: bp.clone().add(V(sB * 0.05, -0.14, -0.05)) }], 520, { rel: 0.45, spin: 3, lift: 0, gain: 0.6 });
    }
    // (29차 2 사용자) 가슴 앞이 아니라 (딜러 기준) 오른쪽으로 조금 가져와서 → 살짝 아래로 반동 → 위로 튕긴다. 손은 끊김 없이 한 흐름.
    const hp = st.headPos();
    const mouth = hp.clone().add(V(0, 0.12, 0.12));
    const apex = V(0, hp.y + 0.55, mouth.z); // 다 올라갔을 땐 가운데 — 그대로 떨어져 입으로
    const skyward = hp.clone().add(V(0, 1.0, 0.36));
    // (30차 사용자) 튕길 때 손이 바깥쪽으로 돌던 것 수정: 집은 손 방향에서 크게 돌리지 않는다 — 엄지가 위, 손등은 바깥·위(동전 튕기는 주먹)
    const qHold = (() => {
      const Z = V(sP * 0.35, 0.1, 0.9).normalize(); // 손가락: 내 쪽·가운데로
      const Y = V(-sP * 0.6, 0.75, 0.05); // 손등: 위·바깥
      Y.addScaledVector(Z, -Y.dot(Z)).normalize();
      const X = new THREE.Vector3().crossVectors(Y, Z);
      return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(X, Y, Z));
    })();
    const sideP = V(-sP * 0.2, 0.935, -0.76); // 딜러 오른쪽 (내 기준 왼쪽), 몸 앞
    const gSide = sideP.clone().sub(tipOf(qHold));
    const gDip = gSide.clone().add(V(0, -0.025, 0.005));
    const gTop = gSide.clone().add(V(sP * 0.01, 0.05, 0.0));
    const restR = st.gloveRestPose()[P];
    const qRest = new THREE.Quaternion().setFromEuler(restR.rot);
    const qFlick = qHold.clone().multiply(new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), -0.4));
    const g0 = gr.position.clone();
    const q0 = gr.quaternion.clone();
    // 시간 매듭 (ms) — 지나가는 점에서 멈추지 않는다
    const pts = [g0, gSide, gDip, gTop, gTop.clone().add(V(0, 0.015, 0.01)), restR.pos.clone()];
    const ts = [0, 430, 600, 700, 800, 1350];
    const n = pts.length - 1;
    const tan = pts.map((p, i) => (i === 0 || i === n ? V(0, 0, 0) : pts[i + 1].clone().sub(pts[i - 1]).divideScalar(ts[i + 1] - ts[i - 1])));
    const at = (ms) => {
      let i = 0;
      while (i < n - 1 && ms > ts[i + 1]) i++;
      const dt = ts[i + 1] - ts[i];
      const u = Math.min(1, Math.max(0, (ms - ts[i]) / dt));
      const u2 = u * u;
      const u3 = u2 * u;
      return pts[i].clone().multiplyScalar(2 * u3 - 3 * u2 + 1)
        .addScaledVector(tan[i], (u3 - 2 * u2 + u) * dt)
        .addScaledVector(pts[i + 1], -2 * u3 + 3 * u2)
        .addScaledVector(tan[i + 1], (u3 - u2) * dt);
    };
    const sm = (x) => { const c = Math.min(1, Math.max(0, x)); return c * c * (3 - 2 * c); };
    const REL = 685; // 알약이 손을 떠나는 순간 (튕겨 올라가는 도중)
    st.gazeAt(sideP);
    let released = false;
    let start = null;
    const FLY = 1400;
    const hand = animate(
      ts[n],
      (_, raw) => {
        const ms = raw * ts[n];
        gr.position.copy(at(ms));
        if (ms < 430) gr.quaternion.slerpQuaternions(q0, qHold, sm(ms / 430));
        else if (ms < 700) gr.quaternion.slerpQuaternions(qHold, qFlick, sm((ms - 600) / 100));
        else gr.quaternion.slerpQuaternions(qFlick, qRest, sm((ms - 760) / 590));
        if (!released) pill.position.copy(gr.position).add(tipOf(gr.quaternion));
        if (!released && ms >= REL) {
          released = true;
          start = pill.position.clone();
          s.flick();
          st.handPose[P] = null; // 튕기자마자 기본 손
        }
      },
      ease.linear,
    );
    // 알약: 튕겨진 뒤 — 올라가는 동안 가운데로 모이며 꼭대기에서 딱 가운데, 거기서 그대로 떨어져 입으로.
    // 그동안 고개를 한껏 젖혀 입을 하늘로 받는다
    await wait(REL);
    if (!released) {
      released = true;
      start = pill.position.clone();
      s.flick();
      st.handPose[P] = null;
    }
    await animate(
      FLY,
      (k, raw) => {
        const up = raw < 0.5;
        if (up) {
          const t = raw * 2;
          const h = ease.out(t); // 올라갈수록 느려짐
          const c = 1 - Math.pow(1 - t, 1.6); // 가로로는 꼭대기에서 가운데에 다 모임
          pill.position.set(start.x + (apex.x - start.x) * c, start.y + (apex.y - start.y) * h, start.z + (apex.z - start.z) * c);
        } else {
          const t = (raw - 0.5) * 2;
          pill.position.lerpVectors(apex, mouth, ease.in(t)); // 그대로 떨어지며 빨라짐
        }
        pill.rotation.x += 0.35;
        pill.rotation.z += 0.2;
        st.gazeAt(raw < 0.25 ? pill.position.clone().add(V(0, 0.03, 0.25)) : skyward);
      },
      ease.linear,
    );
    await hand;
    st.remove(pill); // (35차 사용자) 딜러도 꿀꺽 소리 없음
    // 삼키자마자 나를 보는 기본 대기 자세 → 그대로 2초 → 결과
    st.gazeAtPlayer();
    st.glovesRest(350);
    await wait(2000);
  }

  /** 아이템을 쥔 관계(stage.grip 에 넘길 값)를 아이템 방향 Q 에서 계산한다 (_dealerHold 와 같은 규칙) */
  _gripSpec(Q, k, G) {
    const sx = k === 'l' ? 1 : -1;
    const X = V(...G.a).applyQuaternion(Q);
    if (k === 'l') X.negate();
    const back = G.back ? V(...G.back) : V(0.84 * sx, 0.26, -0.47);
    const Y = back.addScaledVector(X, -back.dot(X)).normalize();
    const Z = new THREE.Vector3().crossVectors(X, Y);
    const gq = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(X, Y, Z));
    return { p: V(...G.p), q: Q.clone().invert().multiply(gq), f: G.f ? V(...G.f) : GRIP_FIST.clone(), pose: G.pose ?? 'fist', gq };
  }
  /** 지금 장갑 자리에서 바로 쥐어지도록 아이템 자리를 정하고 쥔다 (아이템이 손으로 순간이동해 오는 것처럼 보이지 않게, 손은 그대로) */
  _gripAtGlove(mesh, k, Q, G) {
    const st = this.stage;
    const gl = st.dealer.userData.gloves[k];
    const spec = this._gripSpec(Q, k, G);
    // 장갑 = 아이템 자리 + p(아이템 기준) - f(장갑 기준) → 아이템 자리 = 장갑 + f - p
    mesh.quaternion.copy(Q);
    gl.quaternion.copy(spec.gq);
    mesh.position.copy(gl.position).add(spec.f.clone().applyQuaternion(spec.gq)).sub(spec.p.clone().multiply(mesh.scale).applyQuaternion(Q));
    st.grip(mesh, k, spec);
    return spec;
  }
  /**
   * 담배 (2026-11-15 사용자): 테이블에는 담배 갑만 있다. 라이터는 쓸 때 꺼내는 지포 — "팅~" 하고 열고 부싯돌을 굴려 불을 붙인다.
   * 나: 갑을 열어 한 개비 뽑아 물고 갑은 버림 → 지포가 화면 아래(암흑시야)에서 올라오며 팅 열림 → 치익 불 → 담배 끝에 붙임 →
   *     라이터가 천천히 내려가며 철컥 닫힘 → 담배도 빠지며 끝 (곧바로 체력 +1)
   * 딜러: 왼손으로 갑을 가져와 뚜껑을 열고 → 오른손이 한 개비를 꺼내 입에 무는 동시에 왼손은 갑을 테이블 아래로 버리고 지포를 쥐고 올라온다(올라오며 팅) →
   *     오른손은 담배를 입에 둔 채 떠나고 → 왼손 지포로 불 → 라이터를 내리며 곧바로 체력 +1 장면으로. 문 담배는 조금 뒤 연기를 뿜고 버린다
   */
  async _smoke(a) {
    const st = this.stage;
    const s = this.sound;
    const m = a.mesh;
    const mine = a.side === 'player';
    const { cig, ember, lighter, flame, lidPivot, cigLen } = m.userData;
    const zLid = lighter.userData.lid;
    const Z_OPEN = lighter.userData.OPEN;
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
    // 지포: 처음엔 보이지 않는 곳에 (닫힌 채)
    zLid.rotation.z = 0;
    flame.visible = false;
    lighter.scale.setScalar(SC);
    st.scene.add(lighter);
    st.temps.add(lighter);
    // 지포 뚜껑을 엄지로 젖혀 "팅~" (ms 동안)
    const flickOpen = (ms = 150) => {
      s.zippoOpen();
      return animate(ms, (k) => (zLid.rotation.z = Z_OPEN * k), ease.out);
    };
    // 부싯돌 바퀴를 굴려 치익 → 불꽃
    const strike = async () => {
      s.zippoStrike();
      const w0 = lighter.userData.wheel.rotation.y;
      await animate(110, (k) => (lighter.userData.wheel.rotation.y = w0 + k * 4), ease.out);
      s.spark();
      flame.visible = true;
    };
    const flicker = () => flame.scale.set(0.8 + Math.random() * 0.5, 0.8 + Math.random() * 0.6, 1);

    if (mine) {
      const mouth = st.camPos.clone().addScaledVector(st.fwd().setY(0).normalize(), 0.16).add(V(0, -0.11, 0));
      const toward = st.camPos.clone().sub(mouth);
      // 갑은 왼손(왼쪽 조금)
      const packAt = st.viewPoint(0.32, -0.05, -0.05);
      const look = new THREE.Object3D();
      look.position.copy(packAt);
      look.lookAt(st.camPos);
      look.rotateX(-0.25);
      // 지포는 오른쪽 아래 화면 밖(가슴 오른쪽)에서 기다린다
      lighter.position.copy(st.viewPoint(0.2, 0.14, -0.26));
      lighter.rotation.set(0.2, 0, -0.3);
      await moveTo(m, { pos: packAt, quat: look.quaternion }, 380);
      // 1) 뚜껑을 위로 연다 → 한 개비를 쑥 뽑는다
      s.paper();
      const cy0 = cig.position.y;
      await animate(260, (k) => (lidPivot.rotation.x = -2.0 * k), ease.out);
      const q = orientX(toward);
      const dir = toward.clone().normalize();
      const origin = mouth.clone().addScaledVector(dir, -half);
      const tip = origin.clone().addScaledVector(dir, -half);
      s.paper();
      await animate(320, (k) => (cig.position.y = cy0 + 0.05 * k), ease.out);
      detach(cig);
      // 갑은 뚜껑을 닫으며 시야 밖으로 버리고, 담배는 입에 문다
      animate(200, (k) => (lidPivot.rotation.x = -2.0 * (1 - k))).then(() => {
        st.temps.delete(m);
        this._throw(m, a.side, -1, 6);
      });
      await Promise.all([
        moveTo(cig, { pos: origin, quat: q, scale: SC }, 480),
        // (35차 사용자) 담배를 물 때 시선을 더 올린다: 테이블을 내려다보던 고개를 들어 앞(수평보다 24도 아래)을 본다
        (() => {
          const fl = st.fwd().setY(0).normalize();
          const an = (24 * Math.PI) / 180;
          return st.cameraTo({ pos: st.camPos.clone(), look: st.camPos.clone().addScaledVector(fl, Math.cos(an)).add(V(0, -Math.sin(an), 0)) }, 480);
        })(),
      ]);
      // (46차 사용자) 문 담배가 그림처럼 고정돼 보였다 → 입술에 물린 채 입 끝을 축으로 살짝살짝 움찔(몇 mm·1~2도),
      // 불을 붙일 땐 움찔하고, 빨아들일 땐 끝이 살짝 들린다. 지포는 붙이는 동안 움직이는 담배 끝을 그대로 따라간다
      const wob = { on: true, w: 0, pull: 0, twitch: 0 };
      const baseQ = q.clone();
      const arm = origin.clone().sub(mouth);
      const tipArm = tip.clone().sub(mouth);
      const tipNow = tip.clone();
      const wR = new THREE.Vector3().crossVectors(st.fwd().setY(0).normalize(), UP).normalize();
      const qa = new THREE.Quaternion();
      const qb = new THREE.Quaternion();
      const lp = new THREE.Object3D(); // 지포의 "손" 자리 — 실제 지포는 여기에 담배 끝의 흔들림을 더한 곳
      lp.position.copy(lighter.position);
      lp.quaternion.copy(lighter.quaternion);
      const lw = { k: 0 };
      let wt = Math.random() * 10;
      const wobStep = (dt) => {
        wt += dt;
        wob.w = Math.min(1, wob.w + dt / 0.35);
        wob.twitch *= Math.exp(-dt * 6);
        const S = (f, p) => Math.sin(wt * f + p);
        const a = wob.w;
        const pitch = (S(1.3, 0) * 0.6 + S(2.7, 1.2) * 0.4) * 0.024 * a + wob.twitch * S(31, 0.4) * 0.03 - wob.pull * 0.035;
        const yaw = (S(0.9, 2) * 0.6 + S(2.1, 0.5) * 0.4) * 0.02 * a + wob.twitch * S(27, 1.9) * 0.02;
        qa.setFromAxisAngle(UP, yaw).multiply(qb.setFromAxisAngle(wR, pitch));
        const lift = S(1.7, 0.3) * 0.0012 * a;
        cig.quaternion.copy(qa).multiply(baseQ);
        cig.position.copy(mouth).add(arm.clone().applyQuaternion(qa)).add(V(0, lift, 0));
        tipNow.copy(mouth).add(tipArm.clone().applyQuaternion(qa)).add(V(0, lift, 0));
        if (lw.k > 0) {
          lighter.position.copy(lp.position).addScaledVector(tipNow.clone().sub(tip), lw.k);
          lighter.quaternion.copy(lp.quaternion);
        }
      };
      (async () => {
        while (wob.on) {
          let last = 0;
          await animate(120, (k, raw) => {
            if (!wob.on) return;
            wobStep((raw - last) * 0.12);
            last = raw;
          }, ease.linear);
        }
      })();
      // 2) 지포가 오른쪽 아래에서 올라오며 엄지로 팅 — 그대로 담배 끝 아래로. 불꽃 윗부분이 담배 끝(불씨)에 닿게 자리를 거꾸로 계산
      const lPos = tip.clone().add(V(0, -(flame.position.y * SC + 0.006), 0));
      const mid = lighter.position.clone().lerp(lPos, 0.55).add(V(0.03, -0.01, 0.02));
      await Promise.all([
        st.flow([{ obj: lp, keys: [{ pos: mid, rot: [0.1, 0, -0.12] }, { pos: lPos, rot: [0, 0, 0] }], w: [1, 0.8] }], 520, ease.inOut),
        animate(520, (k) => (lw.k = k), ease.inOut),
        wait(170).then(() => flickOpen(150)),
      ]);
      await strike();
      wob.twitch = 1; // 불꽃이 닿는 순간 움찔
      await animate(850, (k, raw) => {
        flicker();
        wob.pull = Math.sin(Math.min(1, raw / 0.9) * Math.PI * 0.5); // 쭉 빨아들이며 끝이 살짝 들림
        if (raw > 0.45) ember.material.emissiveIntensity = (raw - 0.45) * 6;
      }, ease.linear);
      flame.visible = false;
      ember.material.emissiveIntensity = 3;
      // 3) 라이터가 천천히 내려가며 철컥 닫히고 → 문 담배도 빠지며 끝 (곧바로 체력 +1)
      st.spawnBits(tipNow.clone(), { count: 4, color: 0xcfcfcf, size: 0.004, speed: 0.04, life: 1.2, gravity: -0.03 });
      animate(600, (k) => (wob.pull = 1 - k), ease.inOut);
      // (51차 사용자) 내리기 시작하면 기다리지 않고 바로 라이프 확인으로 — 내리는 동작은 뒤에서 이어진다
      (async () => {
        await Promise.all([
          moveTo(lp, { pos: lp.position.clone().add(V(0.02, -0.2, 0.03)) }, 750, ease.inOut),
          animate(750, (k) => (lw.k = 1 - k), ease.inOut),
          wait(250).then(() => {
            s.zippoClose();
            return animate(110, (k) => (zLid.rotation.z = Z_OPEN * (1 - k)), ease.in);
          }),
        ]);
        lw.k = 0;
        st.remove(lighter);
        wob.on = false;
        const cDown = cig.position.clone().add(V(0, -0.16, 0.05));
        await moveTo(cig, { pos: cDown }, 320, ease.in);
        st.remove(cig);
      })();
      await wait(120);
      this.active = null;
      a.glove = null;
      return;
    }

    // ── 딜러
    const P = a.glove ?? 'l'; // 갑을 가져온 손 (왼손)
    const C = P === 'l' ? 'r' : 'l'; // 담배를 꺼내는 손 (오른손)
    const sx = P === 'l' ? 1 : -1;
    st.gazeOn = false;
    const tilt0 = tiltHead(0.12, 360);
    // (29차) 담배는 필터가 입(딜러 쪽), 불붙는 끝이 내 쪽으로 — 살짝 아래로 처지게 문다 (예전엔 거꾸로 얼굴 속으로 들어가 있었다)
    const mouth = st.headPos().add(V(0, -0.1, 0.16)).add(st.dealer.userData.mouthShift?.() ?? V(0, 0, 0)); // (86차) 하드 = 가면 입
    const filterDir = V(0, 0.2, -1).normalize(); // 담배 자기 x(필터 쪽)가 향하는 곳
    const q = orientX(filterDir);
    const origin = mouth.clone().addScaledVector(filterDir, -half);
    const tip = origin.clone().addScaledVector(filterDir, -half);
    // 1) 뚜껑을 연다 — 그동안 오른손이 벌써 갑 위로 온다
    // (29차 사용자) 오른손은 손바닥이 아래를 보는 기본 손이 아니라, 옆으로 세워 엄지·검지로 집는 손('pick')으로
    //  손가락은 갑 위로 비스듬히 나온 필터를 옆에서 가로질러 집는다 (손바닥은 딜러 쪽 아래, 손등은 내 쪽 위)
    s.paper();
    m.updateMatrixWorld(true);
    const U = V(0, 1, 0).applyQuaternion(m.getWorldQuaternion(new THREE.Quaternion())); // 갑이 선 방향 (비스듬히 눕힘)
    const PICK_P = V(cigLen * 0.32, 0, 0); // 집는 곳: 필터 조금 아래 (담배 자기 좌표) — 입에 물었을 때 손이 입술을 가리지 않게
    const pickAt = cig.localToWorld(PICK_P.clone());
    const Zf = V(sx, -0.25, 0.15);
    Zf.addScaledVector(U, -Zf.dot(U)).normalize();
    const Yb = V(0, 0.35, 1);
    Yb.addScaledVector(Zf, -Yb.dot(Zf)).normalize();
    const Xh = new THREE.Vector3().crossVectors(Yb, Zf);
    const qPick = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(Xh, Yb, Zf));
    const PINCH = st.pinchOf(C, 'pick'); // 장갑 기준 엄지·검지 끝이 만나는 곳 (손 모델에서 잼)
    const gPick = pickAt.clone().sub(PINCH.clone().applyQuaternion(qPick));
    st.releaseGlove(C);
    st.handPose[C] = 'pick';
    const eP = new THREE.Euler().setFromQuaternion(qPick);
    await Promise.all([
      animate(260, (k) => (lidPivot.rotation.x = -2.0 * k), ease.out),
      st.flow([{ obj: gl[C], keys: [{ pos: gPick.clone().addScaledVector(U, 0.05).add(V(-0.03 * sx, 0.02, 0)) }, { pos: gPick, rot: [eP.x, eP.y, eP.z] }], w: [1, 0.5] }], 520, ease.inOut),
      tilt0,
    ]);
    // 2) 오른손이 한 개비를 갑이 기운 방향 그대로 쑥 뽑아 → 손목을 돌리며 입으로 (한 곡선, 손은 담배를 집은 채 같이 돈다)
    detach(cig);
    const cigQ1 = cig.quaternion.clone();
    st.grip(cig, C, { p: PICK_P, q: cigQ1.clone().invert().multiply(qPick), f: PINCH, pose: 'pick' });
    const pulled = cig.position.clone().addScaledVector(U, 0.075);
    const toMouth = st.flow(
      [{ obj: cig, keys: [{ pos: pulled }, { pos: pulled.clone().lerp(origin, 0.5).add(V(0, 0.03, 0.03)), quat: cigQ1.clone().slerp(q, 0.55) }, { pos: origin, quat: q, scale: SC }], w: [0.9, 0.7, 1] }],
      900,
      ease.inOut,
    );
    // 왼손: 갑을 쥔 채 테이블 끝 너머 아래(어둠)로 내려가 놓고 → 지포를 쥐고 다시 올라온다
    const below = V(0.2 * sx, T - 0.16, -0.7);
    const g0 = gl[P].position.clone();
    const dropPack = (async () => {
      await st.flow([{ obj: m, keys: [{ pos: m.position.clone().add(V(0.03 * sx, 0.02, -0.03)) }, { pos: below }], w: [0.4, 1] }], 420, ease.in);
      st.release(m);
      st.temps.delete(m);
      st.remove(m);
      // 손 안에 지포 (세워 쥠) — 손은 그 자리 그대로, 지포가 손 안에 있다
      const zq = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.1, 0, 0.1 * sx));
      this._gripAtGlove(lighter, P, zq, { a: [0, 1, 0], p: [0, 0.018, 0], pose: 'grip', f: [0, -0.03, 0.022] });
      await wait(120);
      // 3) 담배 끝 아래로 올라오며 엄지로 팅 — 불꽃 윗부분이 담배 끝에 닿는 자리
      const lPos = tip.clone().add(V(0, -(flame.position.y * SC + 0.006), 0));
      await Promise.all([
        st.flow([{ obj: lighter, keys: [{ pos: g0.clone().lerp(lPos, 0.5).add(V(0.05 * sx, 0, 0.02)) }, { pos: lPos, quat: new THREE.Quaternion() }], w: [1, 0.7] }], 560, ease.inOut),
        wait(260).then(() => flickOpen(150)),
      ]);
    })();
    await toMouth;
    // (28차 사용자) 오른손은 입에 문 담배를 쥔 채 그대로 — 왼손 지포가 와서 불을 붙인다 (담배를 쥔 손이 미세하게 흔들림, 손은 stage.grip 으로 따라옴)
    const cHold = cig.position.clone();
    let holding = true;
    animate(4000, (_, raw) => {
      if (!holding) return;
      const t = raw * 4;
      cig.position.copy(cHold).add(V(Math.sin(t * 2.1) * 0.0012, Math.sin(t * 1.7 + 1) * 0.001, 0));
    }, ease.linear);
    await dropPack;
    // 불을 붙일 때는 고개를 조금 더 숙인다
    tiltHead(0.32, 300);
    await strike();
    await animate(744, (k, raw) => { // (36차 사용자) 불 붙이는 시간 20% 길게
      flicker();
      if (raw > 0.45) ember.material.emissiveIntensity = (raw - 0.45) * 6;
    }, ease.linear);
    flame.visible = false;
    ember.material.emissiveIntensity = 3;
    // 4) 왼손이 라이터를 닫으며 내리고(테이블 아래로 넣음) → 곧바로 체력 +1 장면으로. 담배는 문 채로, 오른손은 그제야 담배를 놓고 제자리로
    holding = false;
    cig.position.copy(cHold);
    st.release(cig);
    st.handPose[C] = null;
    const restC = st.gloveRestPose()[C];
    // (36차 사용자) 오른손이 제자리로 돌아가기 시작하는 그 순간, 같은 방향으로 담배를 그냥 버린다
    {
      const dir = restC.pos.clone().sub(gl[C].position).normalize();
      st.toss(cig, dir.multiplyScalar(0.9).add(V(0, 0.15, 0)), 7, 1.6);
    }
    moveTo(gl[C], { pos: restC.pos, rot: [restC.rot.x, restC.rot.y, restC.rot.z] }, 650);
    s.zippoClose();
    animate(110, (k) => (zLid.rotation.z = Z_OPEN * (1 - k)), ease.in);
    st.flow([{ obj: lighter, keys: [{ pos: lighter.position.clone().add(V(0.03 * sx, -0.08, 0)) }, { pos: below }], w: [1, 1] }], 520, ease.in).then(() => {
      st.release(lighter);
      st.remove(lighter);
      st.glovesRest(450);
    });
    // 문 담배: 고개를 들고, 조금 뒤 연기를 뿜고 버린다 (체력 장면과 함께 흘러간다)
    tiltHead(0, 600).then(() => {
      st.gazeOn = true;
      st.gazeAtPlayer();
    });
    this.active = null;
    a.glove = null;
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
    await st.liftArc(m, this._chest(), 300, { scale: 1 });
    await wait(120);
    // (2026-11-15 사용자) 뚜껑 쪽이 위로 오게 거꾸로 들고, 뚜껑은 위로 열린다
    await Promise.all([st.look('down', 450), moveTo(m, { pos: hold, rot: [Math.PI, 0, 0.08], scale: 1 }, 450)]);
    const cap = m.userData.cap;
    s.capPop();
    await animate(250, (k) => (cap.position.y = -0.03 * k), ease.out);
    m.updateMatrixWorld();
    // (44·46차) 뚜껑이 뽑힌 직후 순간이동하던 원인: 세상 기준 각도·크기를 떼어 낸 "뒤에" 읽어서 주사기의 뒤집힌 각도가 빠졌다 → 떼기 전에 셋 다 읽는다
    const cw = cap.getWorldPosition(new THREE.Vector3());
    const cq0 = cap.getWorldQuaternion(new THREE.Quaternion());
    const cs0 = cap.getWorldScale(new THREE.Vector3());
    m.remove(cap);
    cap.position.copy(cw);
    cap.quaternion.copy(cq0);
    cap.scale.copy(cs0);
    st.scene.add(cap);
    // (43차 사용자) 뚜껑이 테이블을 뚫고 날아갔다 → 손으로 오른쪽 테이블 끝 너머(내 몸 쪽)까지 천천히 가져가 아래로 툭 떨어뜨린다
    {
      const c0 = cap.position.clone();
      const edge = st.table.NEAR_Z ?? 0.885;
      const c1 = V(c0.x + 0.22, Math.max(c0.y - 0.05, T + 0.04), Math.max(c0.z + 0.03, edge + 0.07));
      const cq = cap.quaternion.clone();
      const tqc = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.5, 0, -0.7));
      animate(640, (k) => {
        cap.position.lerpVectors(c0, c1, k);
        cap.position.y += Math.sin(k * Math.PI) * 0.012;
        cap.quaternion.copy(cq).slerp(cq.clone().multiply(tqc), k);
      }, ease.in).then(() => st.particles.push({ mesh: cap, vel: V(0.5, -0.25, 0.12), spin: 3, gravity: 1, life: 1.2, floorY: -5 })); // 손의 속도 그대로 놓는다
    }
    // (28차 사용자) 뚜껑을 뽑은 다음: 빙빙 돌리지 않고 눈앞에서 손목만 살짝 틀어 한 번 훑어보고 →
    // 예전 그 가슴 자리(heart)로 바늘을 겨눈 채 0.7초 망설이다 → 푹
    const { pos: ep, look: el } = downView;
    const F = el.clone().sub(ep).normalize();
    const R = new THREE.Vector3().crossVectors(F, UP).normalize();
    const U = new THREE.Vector3().crossVectors(R, F).normalize();
    const qNeedle = (dir, spin = 0) =>
      new THREE.Quaternion().setFromUnitVectors(V(0, -1, 0), dir.clone().normalize()).multiply(new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), spin));
    const vp = (f, r, u) => ep.clone().addScaledVector(F, f).addScaledVector(R, r).addScaledVector(U, u);
    // 찌르는 곳 = 예전(25차) 그대로의 가슴 자리
    const heart = st.viewPointOf(downView, 0.08, -0.04, -0.08);
    const aimDir = heart.clone().sub(hold).normalize();
    const aimAt = hold.clone().addScaledVector(aimDir, -0.035);
    // (34차 사용자) 씰룩거리지 않는다 — 눈앞에서 천천히 한 번 돌려 보고(약 1.9초, 떨림 없음) → 가슴으로 겨눈 뒤 살짝 당겼다가 팍
    await st.flow(
      [
        {
          obj: m,
          keys: [
            { pos: vp(0.275, 0.015, 0.025), quat: qNeedle(U.clone().multiplyScalar(0.85).addScaledVector(R, 0.18).addScaledVector(F, -0.15), 0.3) },
            { pos: vp(0.27, -0.005, 0.022), quat: qNeedle(U.clone().multiplyScalar(0.85).addScaledVector(R, -0.12).addScaledVector(F, -0.12), 0.9) },
            { pos: aimAt, quat: qNeedle(aimDir, 1.1) }, // 가슴 쪽으로 바늘을 겨눔
          ],
          w: [1, 1.3, 0.9],
        },
      ],
      1900,
      ease.inOut,
    );
    {
      const p0 = m.position.clone();
      await animate(276, (kk) => m.position.copy(p0).addScaledVector(aimDir, -0.022 * kk), ease.out);
    }
    await moveTo(m, { pos: heart }, 116, ease.in); // (36차) 10% 더 // (35차 사용자) 겨눈 뒤 당겼다 찌르기 20% 빠르게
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
  async on_steal(e, game) {
    const st = this.stage;
    if (e.side === 'player') {
      // 빼앗은 아이템이 내 앞으로 떠 온다
      // (52차 사용자) 빼앗은 것도 내 아이템과 똑같이: 암흑시야(가슴)로 먼저 가져온 뒤 그 아이템 연출 (방향도 내 쪽으로 맞음)
      const m = st.takeSlotItem('dealer', e.slot, e.item);
      st.gazeAt(m.position);
      if (e.item === 'cuffs' && m.userData.setFold) animate(300, (k) => m.userData.setFold(1 - k), ease.inOut);
      await this._playerFetch(m, e.item, true);
      // (60차 사용자) 아드레날린 효과(배경음 선명·화면 테두리)는 빼앗아 가져온 뒤에도 잠깐 더 이어지다 꺼진다
      await wait(700);
      this.sound.setMood('normal');
      st.vignette(null);
      this.active = { side: 'player', item: e.item, mesh: m, stolen: true };
      st.gazeAtPlayer();
    } else {
      // 딜러 (29차 2 사용자): 오른손으로 가져온 아드레날린을 바깥쪽으로 살짝 옮겨 → 주먹을 꽉 쥐어 손 안에서 터뜨림 → 곧바로 내 아이템을 고른다
      const a = this.active;
      // (86차 사용자: 4R 에 딜러 아드레날린이 손에서 안 떨어짐) 들고 있는 게 주사기가 아니면(연출 순서가 어긋난 경우) 칸에서 주사기를 꺼내 쓴다
      let syringe = a?.item === 'adrenaline' ? a.mesh : null;
      if (!syringe) {
        const i = st.slots.dealer.findIndex((m, j) => m?.userData.itemId === 'adrenaline' && !game?.items.dealer[j]);
        syringe = i >= 0 ? st.takeSlotItem('dealer', i, 'adrenaline') : null;
      }
      if (!syringe) {
        await this._dealerStealRest(e);
        return;
      }
      // 부서지는 동안 자동 합치기에 묶이지 않게 (조각이 손에 남아 보이지 않게)
      syringe.traverse((o) => (o.userData.noBake = true));
      const k0 = a?.glove ?? 'r';
      const sx0 = k0 === 'l' ? 1 : -1;
      st.gazeAt(syringe.position);
      {
        const out = syringe.position.clone().add(V(sx0 * 0.07, 0.015, -0.02));
        await st.flow([{ obj: syringe, keys: [{ pos: out }] }], 360, ease.inOut);
      }
      // (30차 사용자) 꽉 쥔다 → 손 안에서 유리 통이 "쨍" 하고 날카롭게 깨진다 (불꽃·색 이펙트·사라지는 연출 없음, 작은 유리 소리 하나).
      // 깨진 뒤에도 딜러는 주먹을 쥐고 있다가 → 천천히 손을 펴면 부서진 조각들이 제각각 떨어진다
      st.unholdSway(syringe, true);
      const gS = st.dealer.userData.gloves[k0];
      const s0 = syringe.scale.clone();
      {
        // 힘을 주는 동안 주먹이 부들부들 조여 든다
        const p0 = syringe.position.clone();
        await animate(420, (kk, raw) => {
          const j = Math.sin(raw * 75) * 0.0014 * raw;
          syringe.position.copy(p0).add(V(j, -0.003 * kk + j * 0.5, 0));
          syringe.scale.set(s0.x * (1 - 0.1 * kk), s0.y, s0.z * (1 - 0.1 * kk));
        }, ease.in);
      }
      this.sound.glassCrack();
      this.active = null;
      // (31차 사용자) 펑 사라지지 않는다: 지금 그 주사기 모델이 손 안에서 와장창 부서진다 — 부품마다 틀어지고 어긋난 채 주먹 안에 남아 있다가,
      // 손을 펴면 그 부품들이 하나씩 떨어진다
      const parts = [...syringe.children];
      for (const c of parts) {
        c.position.add(V((Math.random() - 0.5) * 0.006, (Math.random() - 0.5) * 0.008, (Math.random() - 0.5) * 0.006));
        c.rotation.x += (Math.random() - 0.5) * 0.7;
        c.rotation.z += (Math.random() - 0.5) * 0.7;
      }
      // 깨지는 순간 주먹이 툭 조여 든다 (주먹은 계속 쥐고 있다. 딜러가 쓸 때는 BGM 변화·심장 박동·화면 테두리 없이 눈만 번쩍)
      {
        const sp = syringe.position.clone();
        animate(180, (kk) => syringe.position.copy(sp).add(V(0, -0.008 * Math.sin(kk * Math.PI), 0)), ease.out);
      }
      await st.dealerEyesFlare();
      await wait(250);
      // 천천히 손을 편다: 손바닥이 아래로 돌아가며 주먹 → 반쯤 → 편 손, 그 사이 부서진 부품이 하나씩 손에서 떨어진다
      {
        st.release(syringe);
        st.temps.add(syringe);
        const q0 = gS.quaternion.clone();
        const palmDown = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.25, 0, 0));
        // (35차 사용자) 조각은 하나씩이 아니라 손이 열리는 순간 전부 동시에 떨어진다 — 떨어지는 속도만 제각각
        const order = parts.map((c) => ({ c, at: 0.42 }));
        const OPEN_MS = 950;
        const sc = syringe.scale.x;
        await animate(OPEN_MS, (kk, raw) => {
          gS.quaternion.copy(q0).slerp(palmDown, kk * 0.7);
          st.handPose[k0] = raw < 0.3 ? 'fist' : raw < 0.6 ? 'grip' : raw < 0.85 ? 'reach' : 'open';
          for (const it of order) {
            if (it.done || raw < it.at) continue;
            it.done = true;
            const o = it.c;
            o.updateMatrixWorld(true);
            const wp = o.getWorldPosition(new THREE.Vector3());
            const wq = o.getWorldQuaternion(new THREE.Quaternion());
            syringe.remove(o);
            o.position.copy(wp);
            o.quaternion.copy(wq);
            o.scale.multiplyScalar(sc);
            st.scene.add(o);
            st.particles.push({ mesh: o, vel: V((Math.random() - 0.5) * 0.1, -0.02 - Math.random() * 0.5, (Math.random() - 0.5) * 0.08), spin: 2 + Math.random() * 7, gravity: 0.45 + Math.random() * 1.1, life: 1.8, floorY: -5 });
          }
        }, ease.inOut);
        st.temps.delete(syringe);
        st.remove(syringe);
        if (syringe.parent) syringe.parent.remove(syringe);
      }
      st.handPose[k0] = null;
      await this._dealerStealRest(e, k0);
    }
  }
  /** 딜러: 아드레날린을 터뜨린 뒤 내 칸의 아이템을 채간다 */
  async _dealerStealRest(e, k0 = null) {
    const st = this.stage;
    {
      // 내 칸의 아이템을 채간다: 빼앗는 손이 정해지면, 주사기를 쥔 손이 그 손이 아닐 때만 그 손을 제자리로 (두 동작이 한 손에서 부딪치지 않게)
      const p = slotPos('player', e.slot);
      const k = this._dealerHand(e.item) ?? this._gloveFor(V(-p.x, 0, 0));
      if (k0 && k0 !== k) st.gloveTo(k0, st.gloveRestPose()[k0].pos, 500);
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
    await st.liftArc(m, this._chest(), 300, { scale: 1 }); // 먼저 가슴 쪽 화면 밖으로
    this.active = { side: 'player', item: 'converter', mesh: m, pre: true };
    // (86차 사용자) 꺼내서 한 번 보여 주고 또 준비하던 두 단계를 하나로: 시선이 내 칸으로 가는 동안 펜도 곧장 겨눌 자리로 (칸은 처음부터 고를 수 있다)
    const v = st.view('myItems');
    const dst = st.viewPointOf(v, 0.42, 0.13, -0.16);
    const o = new THREE.Object3D();
    o.position.copy(dst);
    o.lookAt(v.pos);
    o.rotateX(-0.6);
    await Promise.all([st.look('myItems', 500), moveTo(m, { pos: dst, quat: o.quaternion, scale: 1 }, 500, ease.inOut)]);
  }
  async on_convert(e) {
    const st = this.stage;
    const a = this.active;
    const m = a.mesh;
    const p = slotPos(e.side, e.slot);
    let swing = null;
    if (e.side === 'player' && a.stolen) {
      // (62차) 아드레날린으로 빼앗은 변환기: 내 칸을 내려다보는 시선으로 → 펜을 시야 앞으로 든 뒤 겨눈다
      await st.look('myItems', 550);
      await moveTo(m, { pos: this._front(0.42, 0.13, -0.16), scale: 1 }, 320, ease.inOut);
      this._faceMe(m, -0.6);
    }
    if (e.side === 'player') {
      // (34차 사용자) 뒤집어 아이템 위까지 가져가지 않는다 — 내 자리에서 마법봉처럼 빛나는 머리(+y)를 그 아이템 쪽으로 겨눈다
      const from = m.position.clone();
      const dir = p.clone().add(V(0, 0.02, 0)).sub(from).normalize();
      const qAim = new THREE.Quaternion().setFromUnitVectors(UP, dir);
      st.holdSway(m, { amp: 0.8 });
      // (35차 사용자) 들고 있는 자리에서만 가리키지 않고 그 아이템 쪽으로 조금 더 내민다 (가는 길의 35%쯤 — 끝까지 가지는 않는다)
      const reach = Math.min(0.24, from.distanceTo(p) * 0.525); // (36차 사용자) 50% 더 내민다
      await st.flow([{ obj: m, keys: [{ pos: from.clone().addScaledVector(dir, -0.02), quat: m.quaternion.clone().slerp(qAim, 0.6) }, { pos: from.clone().addScaledVector(dir, reach), quat: qAim }], w: [0.8, 1] }], 600, ease.inOut);
      st.unholdSway(m, true);
    } else {
      // (34차 사용자) 딜러: 어느 칸이든 같은 동작 — 아드레날린 들듯 세워 쥔 채 살짝 들어 올리고, 하늘을 잠깐 보더니, 쥔 오른손으로 버튼을 꾹 →
      // 바꾸려던 아이템이 그 자리에서 즉시 바뀐다 (펜을 아이템으로 가져가지 않는다)
      // (35차 사용자) 위를 보는 것 삭제. 어느 칸이든: 오른손을 (딜러 기준) 오른쪽에서 왼쪽으로 한 번 샥 휘두르고, 휘두르는 동안 아이템이 바뀐다
      const up0 = m.position.clone();
      const E = (x, y, z) => new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z));
      st.gazeAt(p);
      // 감기: (딜러 기준) 오른쪽 = 내 왼쪽으로 살짝 당겨 올림
      const windP = up0.clone().add(V(-0.1, 0.05, 0.0));
      await st.flow([{ obj: m, keys: [{ pos: windP, quat: E(0.1, 0, 0.55) }], w: [1] }], 300, ease.inOut);
      // 샥: 몸 앞을 가로질러 반대쪽으로 (앞으로 볼록한 호), 끝에서 감속
      const midP = up0.clone().add(V(0.12, 0.06, 0.1));
      const endP = up0.clone().add(V(0.32, 0.0, 0.03));
      swing = st.flow([{ obj: m, keys: [{ pos: midP, quat: E(0.35, 0, -0.15) }, { pos: endP, quat: E(0.15, 0, -0.8) }], w: [1, 1] }], 300, ease.out);
      await wait(90); // 휘두르는 도중에 바뀐다
    }
    this.sound.zap();
    st.flash('#ffffff', 450, e.side === 'player' ? 0.9 : 0.5);
    m.userData.lensMat.emissiveIntensity = 6;
    const old = st.slots[e.side][e.slot];
    if (old) await moveTo(old, { scale: 0.01 }, 120);
    await st.spawnSlotItem(e.side, e.slot, e.to);
    await swing;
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
    this._toss(e.side === 'player' ? -1 : 1);
    if (e.side !== 'player') st.gazeAtPlayer();
    await wait(e.side === 'player' ? 400 : 150);
    if (e.side === 'player') await this.goHome(500);
  }

  // ───────── 딜러 생각 중 ─────────
  async dealerThink(game, quick = false) {
    const st = this.stage;
    this.home = 'sit';
    // (2026-11-14 사용자 3차) 예전엔 생각하는 척 총(0.65초) → 자기 아이템(0.5초) → 나 순서로 고개를 돌려서,
    // 행동 직전에 딜러가 엉뚱한 곳을 잠깐 보는 것처럼 보였다 → 고개는 돌리지 않고 나를 본 채 잠깐 뜸만 들인다
    void game;
    if (quick) {
      // 아이템을 막 쓴 뒤: 시선만 맞추고 곧바로 다음 행동
      st.look('sit', 300);
      st.gazeAtPlayer();
      await wait(60); // (66차 사용자) 바로바로
      return;
    }
    await st.look('sit', 450);
    st.gazeAtPlayer();
    await wait(550); // (66차 사용자) 1.1 → 0.55초
  }
}
