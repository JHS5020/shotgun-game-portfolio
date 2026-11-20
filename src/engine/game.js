// 규칙 엔진: 화면 없이 게임 규칙만 처리한다.
// 모든 행동(shoot, useItem, continueAfterRound)은 그 행동으로 일어난 "이벤트" 배열을 돌려준다.
// 화면(3D 연출)은 이 이벤트를 보고 그림/소리를 만든다.
//
// 아이템은 테이블의 8칸에 놓인다: items[side][slot] = 아이템 id 또는 null.

import { createRng, randInt, shuffle } from './rng.js';
import { ITEM_IDS } from './items.js';

export const ROUND_CONFIG = {
  1: { maxHp: 3, minShells: 2, maxShells: 5, revealCounts: true },
  // (50차) 2라운드 3~7발, 3·7발은 덜 나옴 (shellWeights)
  2: { maxHp: 4, minShells: 3, maxShells: 7, revealCounts: true, shellWeights: { 3: 0.45, 7: 0.45 } },
  // 3라운드: 총 개수는 공개, 실탄/공포탄 개수는 비공개
  3: { maxHp: 6, minShells: 5, maxShells: 8, revealCounts: false },
};
/**
 * (81차 하드모드) 라운드 4개. 체력·탄·아이템·공개 정보가 일반과 다르다.
 *  - 1R 3 / 2R 4 / 3R 6 / 4R 6. 4R 은 회복 없음(담배·알약이 안 나오고 변환기 결과에서도 뺌), 총 개수도 비공개. 실탄/공포탄은 모든 라운드에서 비슷하게(86차).
 *  - 3R 이상에서 지면 게임 오버.
 */
export const HARD_CONFIG = {
  1: { maxHp: 3, minShells: 3, maxShells: 6, revealCounts: true },
  2: { maxHp: 4, minShells: 4, maxShells: 7, revealCounts: true },
  // (86차 사용자) 3·4R 도 실탄/공포탄은 일반처럼 "비슷하게"(shellSplits) — 딜러 AI 도 이것을 안다. 4R 은 총 개수만 모른다.
  3: { maxHp: 6, minShells: 6, maxShells: 8, revealCounts: false },
  4: { maxHp: 6, minShells: 6, maxShells: 8, revealCounts: false, hideTotal: true, noHeal: true },
};

/**
 * 장전할 때마다 양쪽에 주는 아이템 개수. 탄이 적으면 아이템도 적게 준다.
 * 1·2R: 탄 3발 이하 1개 / 4발 이상 2개.  3R: 5~6발 3개 / 7~8발 4개 (3R 최소 3개, 50차).
 * 거기에 10% 확률로 +1, 10% 확률로 -1 (1·2R 최소 1개, 3R 최소 3개). 양쪽에 같은 개수.
 */
export function itemsForLoad(round, total, rng, mode = 'normal') {
  let n;
  if (mode === 'hard') {
    // (81차 하드모드) 1R 2개 / 2R 3개(±1) / 3R 4개(±1, 최소 3) / 4R 4개 고정
    if (round === 1) return 2;
    if (round === 4) return 4;
    n = round === 2 ? 3 : 4;
    const rr = rng();
    if (rr < 0.1) n += 1;
    else if (rr < 0.2) n -= 1;
    return Math.max(round === 3 ? 3 : 1, n);
  }
  // (70차 사용자) 1라운드: 무조건 2개 (늘거나 줄지 않음)
  if (round === 1) return 2;
  // (60차 사용자) 3R: 탄 8발이면 5개(±1 없음), 그 밖은 기본 4개(±1 적용)
  if (round === 3 && total >= 8) return 5;
  if (round === 3) n = 4;
  else n = total >= 6 ? 3 : 2; // (73차 사용자) 2R: 최소 기본 2개 (3발 이하도 2개, 10% 로 -1 일 때만 1개) / (74차) 6~7발이면 3개
  const r = rng();
  if (r < 0.1) n += 1;
  else if (r < 0.2) n -= 1;
  return Math.max(round === 3 ? 3 : 1, n);
}

/**
 * (50차 사용자 규칙) 실탄/공포탄 나누기 — 최대한 비슷하게.
 *  - 둘 다 최소 1발. 한쪽이 1발이면 다른 쪽은 2발까지 (1:3, 1:4 … 금지).
 *  - 차이는 최대 3발. 차이 0~1 = 자주, 2 = 가끔, 3 = 드물게.
 *  예) 4발 = 2:2 / 5발 = 2:3 / 6발 = 3:3, 가끔 2:4 / 7발 = 3:4, 드물게 2:5 / 8발 = 4:4, 가끔 3:5 (2:6 금지)
 * 돌려주는 값: [{small, big, w}] — small 쪽이 실탄인지 공포탄인지는 반반.
 */
const SPLIT_WEIGHT = { 0: 1, 1: 1, 2: 0.4, 3: 0.15 };
export function shellSplits(total) {
  const out = [];
  for (let small = 1; small * 2 <= total; small++) {
    const big = total - small;
    const diff = big - small;
    if (diff > 3) continue;
    if (small === 1 && big > 2) continue;
    out.push({ small, big, w: SPLIT_WEIGHT[diff] });
  }
  return out;
}
/**
 * (81차 하드모드) 실탄 개수의 사전 분포 — 장전할 때 이 분포로 뽑고, 딜러 AI 도 같은 분포로 남은 탄을 추정한다.
 * 돌려주는 값: [{live, w}] (live = 이번 장전의 실탄 수).
 *  - 'wide'(3R): 차이 최대 4, 한쪽 1발이면 다른 쪽 3발까지.
 *  - 'blankSkew'(4R): 실탄이 전체의 40% 안팎일 확률이 높다 (고정 아님 — 아닐 수도 있다). 둘 다 최소 1발.
 */
export function livePrior(cfg, total) {
  const out = [];
  if (cfg.split === 'blankSkew') {
    const mu = 0.4 * total;
    for (let l = 1; l < total; l++) out.push({ live: l, w: Math.exp(-((l - mu) ** 2) / (2 * 1.5 * 1.5)) + 0.04 });
    return out;
  }
  const W = cfg.split === 'wide' ? { 0: 1, 1: 1, 2: 0.5, 3: 0.3, 4: 0.15 } : SPLIT_WEIGHT;
  const maxDiff = cfg.split === 'wide' ? 4 : 3;
  const oneMax = cfg.split === 'wide' ? 3 : 2;
  for (let small = 1; small * 2 <= total; small++) {
    const big = total - small;
    const diff = big - small;
    if (diff > maxDiff || (small === 1 && big > oneMax)) continue;
    if (big === small) out.push({ live: small, w: W[diff] });
    else {
      out.push({ live: small, w: W[diff] / 2 });
      out.push({ live: big, w: W[diff] / 2 });
    }
  }
  return out;
}
/** 장전할 수 있는 총 개수의 분포 [{n, w}] */
export function totalPrior(cfg) {
  const out = [];
  for (let n = cfg.minShells; n <= cfg.maxShells; n++) out.push({ n, w: (cfg.shellWeights && cfg.shellWeights[n]) || 1 });
  return out;
}
function pickWeighted(rng, list) {
  const sum = list.reduce((a, x) => a + x.w, 0);
  let r = rng() * sum;
  for (const x of list) {
    r -= x.w;
    if (r < 0) return x;
  }
  return list[list.length - 1];
}
/** (66차 사용자) 아이템 보급 가중치 — 적힌 것 말고는 1 */
export const ITEM_WEIGHT = { pill: 0.7 };
export const FINAL_ROUND = 3;
export const MAX_ITEMS = 8;
export const CRISIS_HP = 2;

// (62차 사용자) 변환기는 빼앗을 수 있음 — 빼앗아 즉시 내 아이템 하나를 바꾼다
const NOT_STEALABLE = new Set(['adrenaline']);
export const CONVERT_POOL = ITEM_IDS.filter((id) => id !== 'converter');

export const other = (side) => (side === 'player' ? 'dealer' : 'player');
const emptySlots = () => Array(MAX_ITEMS).fill(null);

export class Game {
  constructor({ seed, rng, mode } = {}) {
    this.rng = rng ?? createRng(seed);
    this.mode = mode === 'hard' ? 'hard' : 'normal';
    this.round = 1;
    this.deaths = 0;
    this.nextShellId = 1;
    this.log = [];
    this._events = [];
    this._startRound();
    this._flush();
  }

  get config() {
    return (this.mode === 'hard' ? HARD_CONFIG : ROUND_CONFIG)[this.round];
  }

  /** 마지막 라운드 번호 (일반 3 / 하드 4) */
  get finalRound() {
    return this.mode === 'hard' ? 4 : FINAL_ROUND;
  }

  /** 총 개수가 비공개인지 (하드 4R) */
  get totalHidden() {
    return !!this.config.hideTotal;
  }

  /** 몇 번째 장전인지 (딜러 AI 시뮬레이션이 "장전이 끝났다"를 알아채는 용도) */
  get loadId() {
    return this.loadSeq ?? 0;
  }

  /**
   * 딜러 AI 가 시뮬레이션하려고 판을 복사한다 (무작위는 새로 준다 — 진짜 판의 무작위 자리를 건드리지 않는다).
   * 이벤트 기록은 비어 있는 채로 시작한다.
   */
  clone(rng) {
    const g = Object.create(Game.prototype);
    g.rng = rng;
    g.mode = this.mode;
    g.round = this.round;
    g.deaths = this.deaths;
    g.nextShellId = this.nextShellId;
    g.phase = this.phase;
    g.roundResult = this.roundResult;
    g.maxHp = this.maxHp;
    g.hp = { ...this.hp };
    g.items = { player: this.items.player.slice(), dealer: this.items.dealer.slice() };
    g.cuff = { ...this.cuff };
    g.shells = this.shells.map((x) => ({ ...x }));
    g.tally = { ...this.tally };
    g.knowledge = { player: new Map(this.knowledge.player), dealer: new Map(this.knowledge.dealer) };
    g.sawActive = this.sawActive;
    g.turn = this.turn;
    g.spent = { ...(this.spent || { live: 0, blank: 0 }) };
    g.loadSeq = this.loadSeq ?? 0;
    g.phoneMemo = this.phoneMemo ? { ...this.phoneMemo } : undefined;
    g.log = [];
    g._events = [];
    return g;
  }

  /** 지금 상태를 글(JSON)로 저장할 수 있는 모양으로 (잠깐 나갔다 온 뒤 이어하기용) */
  snapshot() {
    const o = {};
    for (const [k, v] of Object.entries(this)) {
      if (k === 'rng' || k === 'log' || k === '_events') continue;
      o[k] = k === 'knowledge' ? { player: [...v.player], dealer: [...v.dealer] } : v;
    }
    o.rngState = this.rng.getState?.() ?? null; // 무작위 자리도 저장 — 돌아와서 운을 다시 뽑을 수 없다
    return JSON.parse(JSON.stringify(o));
  }
  /** snapshot() 으로 저장한 상태에서 이어 간다. (72차) 수갑·톱 상태도 그대로 — 껐다 켜서 수갑을 푸는 악용을 막는다 */
  static restore(o, opts = {}) {
    const g = new Game(o.rngState != null ? { seed: 1, ...opts, mode: o.mode } : { ...opts, mode: o.mode });
    if (o.rngState != null) g.rng.setState?.(o.rngState);
    for (const [k, v] of Object.entries(o)) {
      if (k === 'rngState') continue;
      g[k] = k === 'knowledge' ? { player: new Map(v.player), dealer: new Map(v.dealer) } : v;
    }
    g.cuff = { player: 0, dealer: 0, ...(o.cuff || {}) };
    g.sawActive = !!o.sawActive;
    g.log = [];
    g._events = [];
    return g;
  }

  // ───────── 조회용 ─────────

  itemCount(side) {
    return this.items[side].filter(Boolean).length;
  }

  /** 공개된 남은 탄 개수 {live, blank}. 3라운드처럼 비공개면 null. */
  getPublicTally() {
    return this.config.revealCounts ? { ...this.tally } : null;
  }

  /** 남은 탄 총 개수 (모든 라운드 공개) */
  getPublicShellCount() {
    return this.shells.length;
  }

  knownCurrent(side) {
    const cur = this.shells[0];
    return cur ? this.knowledge[side].get(cur.id) ?? null : null;
  }

  knownShells(side) {
    const out = [];
    this.shells.forEach((s, position) => {
      const t = this.knowledge[side].get(s.id);
      if (t) out.push({ position, type: t });
    });
    return out;
  }

  isCrisis(side) {
    // (81차) 하드 4R 은 회복이 아예 없다 — 체력과 상관없이 늘 위기. 그 밖엔 3R 에서 체력 2 이하
    if (this.config.noHeal) return true;
    return this.round === 3 && this.hp[side] <= CRISIS_HP;
  }

  /** 아드레날린으로 빼앗을 수 있는 상대 아이템 칸 */
  stealableIndices(side, adrenalineIndex) {
    const out = [];
    // 빼앗은 변환기로 바꿀 내 아이템이 있어야 변환기를 고를 수 있다 (아드레날린 칸은 비워지므로 뺀다)
    const canConvert = this.convertibleIndices(side, adrenalineIndex ?? this.items[side].indexOf('adrenaline')).length > 0;
    this.items[other(side)].forEach((id, i) => {
      if (!id || NOT_STEALABLE.has(id)) return;
      if (id === 'converter' ? !canConvert : this._itemBlockReason(side, id)) return;
      out.push(i);
    });
    return out;
  }

  /** 변환기로 바꿀 수 있는 내 아이템 칸 */
  convertibleIndices(side, converterIndex) {
    const out = [];
    this.items[side].forEach((id, i) => {
      // (62차 사용자) 같은 아이템(변환기)은 대상이 될 수 없다
      if (id && i !== converterIndex && id !== 'converter') out.push(i);
    });
    return out;
  }

  /** 아이템 사용 가능 여부. { ok: true } 또는 { ok: false, reason } */
  canUseItem(side, index, opts = {}) {
    if (this.phase !== 'playing') return { ok: false, reason: '지금은 아이템을 쓸 수 없어요.' };
    if (this.turn !== side) return { ok: false, reason: '내 차례가 아니에요.' };
    const id = this.items[side][index];
    if (!id) return { ok: false, reason: '빈 칸이에요.' };

    if (id === 'adrenaline' || id === 'converter') {
      const targets = id === 'adrenaline' ? this.stealableIndices(side, index) : this.convertibleIndices(side, index);
      if (targets.length === 0) {
        return {
          ok: false,
          reason: id === 'adrenaline' ? '빼앗을 수 있는 상대 아이템이 없어요.' : '바꿀 내 아이템이 없어요.',
        };
      }
      if (opts.targetIndex !== undefined && !targets.includes(opts.targetIndex)) {
        return { ok: false, reason: '그 아이템은 고를 수 없어요.' };
      }
      return { ok: true };
    }
    const reason = this._itemBlockReason(side, id);
    return reason ? { ok: false, reason } : { ok: true };
  }

  // ───────── 행동 ─────────

  shoot(side, target) {
    this._assertTurn(side);
    if (target !== 'self' && target !== 'opponent') throw new Error('target must be self|opponent');

    const shell = this._takeCurrentShell();
    const victim = target === 'self' ? side : other(side);
    const damage = shell.type === 'live' ? (this.sawActive ? 2 : 1) : 0;
    const sawed = this.sawActive;
    this.sawActive = false;

    this._emit({ type: 'shot', shooter: side, target: victim, shell: shell.type, original: shell.original, damage, sawed });
    if (damage > 0) {
      this.hp[victim] = Math.max(0, this.hp[victim] - damage);
      this._emit({ type: 'damage', side: victim, amount: damage, hp: this.hp[victim] });
      if (this.hp[victim] === 0) {
        this._endRound(victim === 'player' ? 'lose' : 'win');
        return this._flush();
      }
    }

    if (this.shells.length === 0) {
      this._reload();
    } else if (target === 'self' && shell.type === 'blank') {
      this._emit({ type: 'extraTurn', side });
    } else {
      this._passTurn(side);
    }
    return this._flush();
  }

  /** 아이템 사용. 아드레날린(상대 칸)과 변환기(내 칸)는 opts.targetIndex 가 필요하다. */
  useItem(side, index, opts = {}) {
    const check = this.canUseItem(side, index, opts);
    if (!check.ok) throw new Error(check.reason);
    const id = this.items[side][index];
    if ((id === 'adrenaline' || id === 'converter') && opts.targetIndex === undefined) {
      throw new Error(`${id} 은(는) 대상 칸(targetIndex)을 골라야 해요.`);
    }

    if (id === 'adrenaline' && this.items[other(side)][opts.targetIndex] === 'converter') {
      const c = opts.convertIndex;
      if (c === undefined || !this.convertibleIndices(side, index).includes(c)) throw new Error('빼앗은 변환기로 바꿀 내 칸(convertIndex)을 골라야 해요.');
    }
    this.items[side][index] = null;
    this._emit({ type: 'itemUsed', side, item: id, slot: index });

    if (id === 'adrenaline') {
      const opp = other(side);
      const t = opts.targetIndex;
      const stolen = this.items[opp][t];
      this.items[opp][t] = null;
      this._emit({ type: 'steal', side, from: opp, item: stolen, slot: t });
      this._emit({ type: 'itemUsed', side, item: stolen, slot: t, stolen: true });
      if (stolen === 'converter') this._convert(side, opts.convertIndex);
      else this._applyItem(side, stolen);
    } else if (id === 'converter') {
      this._convert(side, opts.targetIndex);
    } else {
      this._applyItem(side, id);
    }
    return this._flush();
  }

  _convert(side, t) {
    const from = this.items[side][t];
    // (81차) 회복 없는 라운드(하드 4R)에서는 담배·알약으로 바뀌지 않는다
    const pool = this.config.noHeal ? CONVERT_POOL.filter((x) => x !== 'cigarette' && x !== 'pill') : CONVERT_POOL;
    const to = pool[randInt(this.rng, 0, pool.length - 1)];
    this.items[side][t] = to;
    this._emit({ type: 'convert', side, slot: t, from, to });
  }

  continueAfterRound() {
    if (this.phase !== 'roundOver') throw new Error('라운드가 끝난 상태가 아니에요.');
    if (this.roundResult === 'win') this.round += 1;
    else this.deaths += 1;
    this._startRound();
    return this._flush();
  }

  // ───────── 테스트 모드 전용 ─────────

  /** 한쪽 칸 8개를 통째로 정한다 (테스트 모드에서 모든 아이템을 써 보기 위함) */
  debugSetItems(side, ids) {
    this.items[side] = emptySlots().map((_, i) => ids[i] ?? null);
  }
  debugSetItem(side, slot, id) {
    this.items[side][slot] = id;
  }
  /** 양쪽 체력을 최대로 */
  debugFullHp() {
    this.hp = { player: this.maxHp, dealer: this.maxHp };
  }
  /** 수갑·톱 같은 상태를 모두 풀기 (테스트 패널 [초기화]) */
  debugClearStatus() {
    this.cuff = { player: 0, dealer: 0 };
    this.sawActive = false;
  }
  /** 차례를 강제로 정한다 (테스트 패널에서 딜러 행동을 시킬 때) */
  debugSetTurn(side) {
    this.turn = side;
  }
  /** 테스트 [초기화]: 같은 라운드에서 탄을 새로 가득 장전하고, 아이템 칸을 주어진 목록으로 채우고, 체력을 최대로 (아이템 보급 없음) */
  debugFreshLoad(playerItems, dealerItems) {
    this.phase = 'playing';
    this.roundResult = null;
    this.debugSetItems('player', playerItems);
    this.debugSetItems('dealer', dealerItems);
    this._events = [];
    this._reload();
    // 칸이 가득 차 있으면 보급은 없지만, 빈 칸이 있었다면 목록대로 되돌린다
    this.debugSetItems('player', playerItems);
    this.debugSetItems('dealer', dealerItems);
    this.debugFullHp();
    return this._flush();
  }
  /** 지금 약실의 탄 종류를 정한다 (테스트 패널 [딜러 쏘기(실탄)] 등) */
  debugSetCurrent(type) {
    const cur = this.shells[0];
    if (!cur || cur.type === type) return;
    // 남은 탄 개수는 그대로 두고, 다른 종류의 탄과 자리를 바꿀 수 있으면 바꾼다
    const j = this.shells.findIndex((s, i) => i > 0 && s.type === type);
    if (j > 0) [this.shells[0], this.shells[j]] = [this.shells[j], this.shells[0]];
    else {
      cur.type = type;
      cur.original = type;
      cur.flipped = false;
    }
  }
  /** 지금 바로 다시 장전 */
  debugReload() {
    this._reload();
    return this._flush();
  }

  // ───────── 내부 처리 ─────────

  _itemBlockReason(side, id) {
    const opp = other(side);
    switch (id) {
      case 'cuffs':
        return this.cuff[opp] !== 0 ? '상대가 아직 수갑에서 풀리지 않았어요.' : null;
      case 'saw':
        return this.sawActive ? '이미 총열을 잘랐어요.' : null;
      case 'phone':
        // 모든 라운드 공통: 남은 탄 2발 이상일 때만 (3라운드도 총 개수는 공개라 새어 나가는 정보 없음)
        return this.shells.length < 3 ? '남은 탄이 3발 이상일 때만 쓸 수 있어요.' : null; // (62차 사용자) 3발 이상
      default:
        return null;
    }
  }

  _applyItem(side, id) {
    const opp = other(side);
    const cur = this.shells[0];
    switch (id) {
      case 'magnifier':
        this.knowledge[side].set(cur.id, cur.type);
        this._emit({ type: 'reveal', side, position: 0, shell: cur.type, by: 'magnifier' });
        break;
      case 'cuffs':
        this.cuff[opp] = 1;
        this._emit({ type: 'cuffed', side: opp });
        break;
      case 'saw':
        this.sawActive = true;
        this._emit({ type: 'sawReady', side });
        break;
      case 'cigarette':
        this._heal(side, 1);
        break;
      case 'beer': {
        const shell = this._takeCurrentShell();
        this._emit({ type: 'eject', side, shell: shell.type, original: shell.original });
        if (this.shells.length === 0) this._reload();
        break;
      }
      case 'inverter':
        cur.type = cur.type === 'live' ? 'blank' : 'live';
        cur.flipped = !cur.flipped;
        for (const s of ['player', 'dealer']) {
          if (this.knowledge[s].has(cur.id)) this.knowledge[s].set(cur.id, cur.type);
        }
        this._emit({ type: 'invert', side });
        break;
      case 'phone': {
        // 대포폰: 지금 탄을 뺀 남은 탄 중 무작위 1발의 위치와 종류 (항상 알려 준다)
        // (54차 사용자) 탄 개수가 바뀌기 전(아무도 쏘거나 빼지 않았으면)에 또 쓰면 같은 정보 — 같은 차례에 두 번 써도 의미 없다
        this.phoneMemo ??= {};
        const memo = this.phoneMemo[side];
        let position = memo && memo.count === this.shells.length ? this.shells.findIndex((x) => x.id === memo.id) : -1;
        if (position < 1) position = randInt(this.rng, 1, this.shells.length - 1);
        const shell = this.shells[position];
        this.phoneMemo[side] = { count: this.shells.length, id: shell.id };
        this.knowledge[side].set(shell.id, shell.type);
        this._emit({ type: 'reveal', side, position, shell: shell.type, by: 'phone' });
        break;
      }
      case 'pill':
        if (this.rng() < 0.5) {
          this._emit({ type: 'pillResult', side, success: true });
          this._heal(side, 2);
        } else {
          this._emit({ type: 'pillResult', side, success: false });
          this.hp[side] = Math.max(0, this.hp[side] - 1);
          this._emit({ type: 'damage', side, amount: 1, hp: this.hp[side] });
          if (this.hp[side] === 0) this._endRound(side === 'player' ? 'lose' : 'win');
        }
        break;
      default:
        throw new Error(`알 수 없는 아이템: ${id}`);
    }
  }

  _heal(side, amount) {
    if (this.isCrisis(side)) {
      this._emit({ type: 'healBlocked', side });
      return;
    }
    const before = this.hp[side];
    this.hp[side] = Math.min(this.maxHp, before + amount);
    this._emit({ type: 'heal', side, amount: this.hp[side] - before, hp: this.hp[side] });
  }

  _takeCurrentShell() {
    const shell = this.shells.shift();
    this.tally[shell.original] -= 1;
    // (81차) 지나간 탄(쏘거나 맥주로 뺀 것)은 누구나 본다 — 딜러 AI 가 남은 탄 구성을 추정할 때 쓴다
    this.spent ??= { live: 0, blank: 0 };
    this.spent[shell.original] += 1;
    this.knowledge.player.delete(shell.id);
    this.knowledge.dealer.delete(shell.id);
    return shell;
  }

  _passTurn(from) {
    const next = other(from);
    if (this.cuff[next] === 1) {
      this.cuff[next] = 2;
      this._emit({ type: 'skip', side: next });
      this.turn = from;
      this._emit({ type: 'turn', side: from });
      return;
    }
    if (this.cuff[next] === 2) {
      this.cuff[next] = 0;
      this._emit({ type: 'uncuffed', side: next });
    }
    this.turn = next;
    this._emit({ type: 'turn', side: next });
  }

  _startRound() {
    const cfg = this.config;
    this.phase = 'playing';
    this.roundResult = null;
    this.maxHp = cfg.maxHp;
    this.hp = { player: cfg.maxHp, dealer: cfg.maxHp };
    this.items = { player: emptySlots(), dealer: emptySlots() };
    this.cuff = { player: 0, dealer: 0 }; // (59차) 새 라운드는 수갑 없이 (풀리는 연출 없이 바로)
    this._emit({ type: 'roundStart', round: this.round, maxHp: cfg.maxHp, noHeal: !!cfg.noHeal, mode: this.mode });
    this._reload();
  }

  _reload() {
    const cfg = this.config;
    const rng = this.rng;
    const totals = [];
    for (let n = cfg.minShells; n <= cfg.maxShells; n++) totals.push({ n, w: (cfg.shellWeights && cfg.shellWeights[n]) || 1 });
    const total = pickWeighted(rng, totals).n;
    let live;
    if (this.mode === 'hard' && (cfg.split === 'wide' || cfg.split === 'blankSkew')) {
      // (81차 하드모드) 3R 넓게 / 4R 공포탄 쪽으로 기운 분포
      live = pickWeighted(rng, livePrior(cfg, total)).live;
    } else {
      // (50차) 실탄/공포탄은 최대한 비슷하게 (shellSplits)
      const sp = pickWeighted(rng, shellSplits(total));
      const smallIsLive = rng() < 0.5;
      live = smallIsLive ? sp.small : sp.big;
    }
    const blank = total - live;
    this.spent = { live: 0, blank: 0 };
    this.loadSeq = (this.loadSeq ?? 0) + 1;

    const types = [...Array(live).fill('live'), ...Array(blank).fill('blank')];
    this.shells = shuffle(rng, types).map((type) => ({
      id: this.nextShellId++,
      type,
      original: type,
      flipped: false,
    }));
    this.tally = { live, blank };
    this.knowledge = { player: new Map(), dealer: new Map() };
    this.sawActive = false;
    // (59차 사용자) 수갑 중에 탄이 다 떨어지면(쏘기든 맥주든) 새로 장전하기 전에 수갑이 풀린다
    for (const side of ['player', 'dealer']) if (this.cuff[side] !== 0) this._emit({ type: 'uncuffed', side });
    this.cuff = { player: 0, dealer: 0 };
    this.turn = 'player';

    const given = { player: [], dealer: [] };
    const lost = { player: [], dealer: [] }; // (51차) 칸이 꽉 차서 못 받은 아이템 (상자에서 보여 주기만 하고 도로 들어감)
    const count = itemsForLoad(this.round, total, rng, this.mode);
    for (const side of ['player', 'dealer']) {
      // (59차 사용자) 변환기 조건 — 이미 갖고 있으면 안 나옴 / 한 번에 두 개 이상 안 나옴 /
      // 지금 가진 개수 + 이번에 받는 개수(±1 적용 뒤)가 3개 이상일 때만 나옴
      let convOk = this.items[side].filter(Boolean).length + count >= 3 && !this.items[side].includes('converter');
      // (62차 사용자) 대포폰 조건 — 이번에 공개되는 탄이 3발 이상일 때만 나옴 / 이미 갖고 있어도 나올 수 있음 / 한 번에 두 개 이상 안 나옴
      // (74차 사용자) 딜러 쪽은 3발일 때도 안 나옴 (4발 이상)
      let phoneOk = total >= (side === 'dealer' ? 4 : 3);
      // (66차 사용자) 1라운드에는 알약·변환기가 나오지 않음
      if (this.round === 1) convOk = false;
      const pick = () => {
        // (81차) 하드 4R(회복 없음)에는 담배·알약이 나오지 않는다
        const pool = ITEM_IDS.filter(
          (x) => (x !== 'converter' || convOk) && (x !== 'phone' || phoneOk) && (x !== 'pill' || (this.round !== 1 && !cfg.noHeal)) && (x !== 'cigarette' || !cfg.noHeal),
        );
        // (66차 사용자) 알약은 다른 아이템보다 30% 덜 나옴 (가중치 0.7)
        const id = pickWeighted(rng, pool.map((x) => ({ x, w: ITEM_WEIGHT[x] ?? 1 }))).x;
        if (id === 'converter') convOk = false;
        if (id === 'phone') phoneOk = false;
        return id;
      };
      for (let k = 0; k < count; k++) {
        // 빈 칸 중 무작위 한 칸에 놓는다 (칸이 다 차면 더 주지 않는다)
        const empties = [];
        for (let i = 0; i < MAX_ITEMS; i++) if (!this.items[side][i]) empties.push(i);
        if (empties.length === 0) {
          for (let r = k; r < count; r++) lost[side].push(pick());
          break;
        }
        const slot = empties[randInt(rng, 0, empties.length - 1)];
        const id = pick();
        this.items[side][slot] = id;
        given[side].push({ slot, id });
      }
    }

    this._emit({
      type: 'reload',
      total, // 총 개수는 (하드 4R 을 빼고) 모든 라운드 공개
      hideTotal: !!cfg.hideTotal,
      live: cfg.revealCounts ? live : null,
      blank: cfg.revealCounts ? blank : null,
      itemsGiven: given,
      itemsLost: lost,
    });
    this._emit({ type: 'turn', side: 'player' });
  }

  _endRound(result) {
    this.roundResult = result;
    if (result === 'win' && this.round === this.finalRound) this.phase = 'victory';
    else if (result === 'lose' && this.round >= 3) this.phase = 'gameOver'; // 일반 3R / 하드 3R·4R 에서 지면 게임 오버
    else this.phase = 'roundOver';
    this._emit({ type: 'roundEnd', round: this.round, result, phase: this.phase });
  }

  _assertTurn(side) {
    if (this.phase !== 'playing') throw new Error('지금은 행동할 수 없어요.');
    if (this.turn !== side) throw new Error('내 차례가 아니에요.');
  }

  _emit(event) {
    this._events.push(event);
    this.log.push(event);
  }

  _flush() {
    const out = this._events;
    this._events = [];
    return out;
  }
}
