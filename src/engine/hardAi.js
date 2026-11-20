// (81차 하드모드) 딜러 AI — "스스로 시뮬레이션을 돌려 보고 가장 이길 확률이 높은 행동"을 고른다.
//
// 방식 (몬테카를로 한 수 앞):
//  1. 딜러가 아는 것(보이는 아이템·체력·지나간 탄·돋보기/대포폰으로 본 탄·공개된 개수)과 맞는 "세계"를 무작위로 여러 개 만든다.
//     (딜러는 진짜 탄 순서를 모른다 — 치팅 없음. 모르는 부분만 확률로 채운다.)
//  2. 지금 할 수 있는 모든 행동(아이템 하나씩, 아드레날린은 빼앗을 대상마다, 변환기는 바꿀 대상마다, 자기/상대 쏘기)을
//     같은 세계에서 진짜 규칙 엔진(Game.clone)으로 실행한 뒤, 그 장전이 끝날 때까지 양쪽이 가볍게 계산한 규칙(rolloutPolicy)으로 끝까지 둔다.
//  3. 세계마다 결과(딜러가 이길 확률)를 모아 평균이 가장 높은 행동을 고른다.
// 상대의 아이템(아드레날린·톱·수갑 등)은 테이블에 다 보이므로 시뮬레이션에 그대로 들어간다 — 아드레날린 든 상대에게 담배를 빼앗기느니 미리 써 버리는 판단도 여기서 나온다.
// 변환기는 결과가 무작위라 세계마다 다른 결과가 나오고, 평균으로 "어느 아이템을 바꾸는 게 이득인지" 비교된다.

import { livePrior, totalPrior } from './game.js';
import { createRng, shuffle } from './rng.js';

const ME = 'dealer';
const opp = (s) => (s === 'dealer' ? 'player' : 'dealer');
const flip = (t) => (t === 'live' ? 'blank' : 'live');

// ───────── 남은 탄 구성 추정 ─────────

/**
 * 한 편(side)이 보기에 가능한 "남은 탄의 원래 종류 개수" 후보들 [{L, B, w}] (w = 가능성 무게).
 *  - 개수가 공개된 라운드(1·2R)는 공개된 개수 하나뿐.
 *  - 비공개 라운드는 장전 분포(livePrior/totalPrior) 중 지나간 탄·알려진 탄과 어긋나지 않는 것들.
 * known = [{position, orig}] : 그 편이 알고 있는 탄 (원래 종류)
 */
function hypotheses(game, known) {
  const cfg = game.config;
  const spent = game.spent || { live: 0, blank: 0 };
  const raw = [];
  if (cfg.revealCounts) {
    raw.push({ L: game.tally.live, B: game.tally.blank, w: 1 });
  } else {
    const totals = game.totalHidden ? totalPrior(cfg) : [{ n: spent.live + spent.blank + game.shells.length, w: 1 }];
    for (const t of totals) {
      for (const l of livePrior(cfg, t.n)) {
        const L = l.live - spent.live;
        const B = t.n - l.live - spent.blank;
        if (L < 0 || B < 0 || L + B < 1) continue;
        raw.push({ L, B, w: t.w * l.w });
      }
    }
  }
  const out = [];
  let maxPos = -1;
  let kL = 0;
  let kB = 0;
  for (const k of known) {
    if (k.position > maxPos) maxPos = k.position;
    if (k.orig === 'live') kL++;
    else kB++;
  }
  for (const h of raw) {
    if (h.L + h.B <= maxPos) continue; // 알려진 탄이 있는 자리가 남은 탄 수보다 뒤일 수 없다
    if (kL > h.L || kB > h.B) continue;
    // 알려진 탄이 그 구성에서 나왔을 가능도
    let cL = h.L;
    let cB = h.B;
    let cN = h.L + h.B;
    let lik = 1;
    for (let i = 0; i < kL; i++) {
      lik *= cL / cN;
      cL--;
      cN--;
    }
    for (let i = 0; i < kB; i++) {
      lik *= cB / cN;
      cB--;
      cN--;
    }
    if (lik > 0) out.push({ L: h.L, B: h.B, w: h.w * lik });
  }
  return out;
}

/** side 가 아는 탄 [{position, orig}] (지금 탄이 인버터로 뒤집혔으면 원래 종류로 바꿔서) */
function knownList(game, side) {
  const out = [];
  const kn = game.knowledge[side];
  for (let i = 0; i < game.shells.length; i++) {
    const s = game.shells[i];
    const t = kn.get(s.id);
    if (!t) continue;
    out.push({ position: i, orig: i === 0 && s.flipped ? flip(t) : t });
  }
  return out;
}

/** side 가 보기에 지금 약실의 탄이 실탄일 확률 */
function pCur(game, side) {
  const cur = game.shells[0];
  if (!cur) return 0.5;
  const kn = game.knowledge[side];
  const e = kn.get(cur.id);
  if (e) return e === 'live' ? 1 : 0;
  const known = knownList(game, side).filter((k) => k.position > 0);
  const hyps = hypotheses(game, known);
  let kL = 0;
  for (const k of known) if (k.orig === 'live') kL++;
  const kB = known.length - kL;
  let sw = 0;
  let sp = 0;
  for (const h of hyps) {
    const uL = h.L - kL;
    const uN = h.L + h.B - known.length;
    if (uN < 1 || uL < 0 || h.B - kB < 0) continue;
    sw += h.w;
    sp += (h.w * uL) / uN;
  }
  const pOrig = sw > 0 ? sp / sw : 0.5;
  return cur.flipped ? 1 - pOrig : pOrig;
}

// ───────── 시뮬레이션에서 양쪽이 두는 가벼운 규칙 ─────────

/** side 가 지금 할 행동 하나 (딜러 AI 의 일반 규칙을 비슷하게, 무작위 도박 포함) */
function rolloutPolicy(g, s, rng) {
  const o = opp(s);
  const items = g.items[s];
  const hp = g.hp[s];
  const p = pCur(g, s);
  const n = g.shells.length;
  const dmg = g.sawActive ? 2 : 1;

  const tryItem = (id) => {
    const own = items.indexOf(id);
    if (own >= 0 && g.canUseItem(s, own).ok) return { kind: 'item', index: own };
    const adr = items.indexOf('adrenaline');
    if (adr >= 0) {
      const t = g.items[o].indexOf(id);
      if (t >= 0 && g.canUseItem(s, adr, { targetIndex: t }).ok) return { kind: 'item', index: adr, targetIndex: t };
    }
    return null;
  };

  if (g.sawActive && p > 0) {
    // 총열을 잘랐으면 무조건 상대를 쏜다 (수갑만 먼저 걸 수 있다)
    if (n >= 2) {
      const c = tryItem('cuffs');
      if (c) return c;
    }
    return { kind: 'shoot', target: 'opponent' };
  }
  const crisis = g.isCrisis(s);
  const hurt = !crisis && hp < g.maxHp;

  let a = null;
  if (hurt) a = tryItem('cigarette');
  if (!a && hurt && hp >= 2 && g.maxHp - hp >= 2) a = tryItem('pill');
  if (!a) {
    const conv = items.indexOf('converter');
    if (conv >= 0) {
      const useless = (id) => ((id === 'cigarette' || id === 'pill') && !hurt) || (id === 'magnifier' && (p === 0 || p === 1)) || (id === 'saw' && g.sawActive);
      const t = items.findIndex((id, i) => i !== conv && id && useless(id));
      if (t >= 0 && g.canUseItem(s, conv, { targetIndex: t }).ok) a = { kind: 'item', index: conv, targetIndex: t };
    }
  }
  if (!a && p > 0 && p < 1) a = tryItem('magnifier');
  if (!a && p === 0) a = tryItem('inverter');
  if (!a && p > 0.3 && p < 0.7 && n >= 2) a = tryItem('beer');
  if (!a && n >= 3 && !(g.phoneMemo?.[s] && g.phoneMemo[s].count === n) && rng() < 0.3) a = tryItem('phone');
  if (!a && p >= 0.5 && n >= 2) a = tryItem('cuffs');
  if (!a && g.hp[o] >= 2 && (p >= 0.67 || (p >= 0.4 && rng() < (p - 0.25) * 1.3))) a = tryItem('saw');
  if (a) return a;

  if (p === 0) return { kind: 'shoot', target: 'self' };
  if (p === 1) return { kind: 'shoot', target: 'opponent' };
  let pOpp = p;
  if (dmg >= hp) pOpp += 0.2;
  if (dmg >= g.hp[o]) pOpp += 0.2;
  if (hp < g.hp[o]) pOpp += (0.5 - pOpp) * 0.15;
  pOpp = Math.min(0.95, Math.max(0.05, pOpp));
  return { kind: 'shoot', target: rng() < pOpp ? 'opponent' : 'self' };
}

function apply(g, side, a) {
  if (a.kind === 'item') g.useItem(side, a.index, { targetIndex: a.targetIndex, convertIndex: a.convertIndex });
  else g.shoot(side, a.target);
  g.log.length = 0; // 시뮬레이션이라 기록은 필요 없다
}

/** 시뮬레이션이 끝나지 않은 채 멈췄을 때(장전이 끝남 등) 딜러에게 얼마나 유리한지 0~1 */
function evalState(g) {
  const d = g.hp.dealer - g.hp.player;
  const itemDiff = g.items.dealer.filter(Boolean).length - g.items.player.filter(Boolean).length;
  return 1 / (1 + Math.exp(-(0.7 * d + 0.12 * itemDiff)));
}

/** 이 장전이 끝나거나 라운드가 끝날 때까지 양쪽이 둔다 → 딜러에게 유리한 정도 0~1 */
function rollout(g, rng) {
  const load0 = g.loadId;
  for (let i = 0; i < 90; i++) {
    if (g.phase !== 'playing') return g.roundResult === 'lose' ? 1 : 0; // 엔진의 'lose' = 플레이어가 짐 = 딜러 승
    if (g.loadId !== load0) return evalState(g);
    apply(g, g.turn, rolloutPolicy(g, g.turn, rng));
  }
  return evalState(g);
}

// ───────── 세계 만들기 ─────────

/** 딜러가 아는 것과 어긋나지 않는 판을 하나 만든다 (진짜 판을 복사해서 탄·상대가 아는 것만 바꿈) */
function sampleWorld(game, hyps, known, rng) {
  const g = game.clone(createRng((rng() * 4294967296) >>> 0));
  if (!hyps.length) return g; // 추정이 안 되면 진짜 판 그대로 (거의 없는 경우)
  // 가능성 무게대로 하나 뽑는다
  let sum = 0;
  for (const h of hyps) sum += h.w;
  let r = rng() * sum;
  let h = hyps[hyps.length - 1];
  for (const x of hyps) {
    r -= x.w;
    if (r < 0) {
      h = x;
      break;
    }
  }
  const n = h.L + h.B;
  const origAt = new Array(n).fill(null);
  let kL = 0;
  for (const k of known) {
    origAt[k.position] = k.orig;
    if (k.orig === 'live') kL++;
  }
  const rest = [...Array(h.L - kL).fill('live'), ...Array(h.B - (known.length - kL)).fill('blank')];
  shuffle(rng, rest);
  let ri = 0;
  const wasFlipped = !!game.shells[0]?.flipped;
  const kd = new Map();
  const shells = [];
  for (let i = 0; i < n; i++) {
    const orig = origAt[i] ?? rest[ri++];
    const flipped = i === 0 && wasFlipped;
    const type = flipped ? flip(orig) : orig;
    const id = g.nextShellId++;
    shells.push({ id, type, original: orig, flipped });
    if (origAt[i]) kd.set(id, type);
  }
  // 딜러 대포폰 기억: 개수가 그대로면 같은 탄을 가리킨다
  const memo = game.phoneMemo?.dealer;
  g.phoneMemo = {};
  if (memo && memo.count === n) {
    const pos = game.shells.findIndex((x) => x.id === memo.id);
    if (pos >= 0 && shells[pos]) g.phoneMemo.dealer = { count: n, id: shells[pos].id };
  }
  g.shells = shells;
  g.tally = { live: h.L, blank: h.B };
  g.knowledge = { dealer: kd, player: new Map() };
  // 상대가 아는 것: 지금 탄을 상대도 알면(돋보기를 썼다) 그대로, 다른 자리를 안다면(대포폰) 어느 자리인지는 딜러가 모르니 무작위 자리에
  const cur = game.shells[0];
  if (cur && game.knowledge.player.has(cur.id)) g.knowledge.player.set(shells[0].id, shells[0].type);
  let extra = 0;
  game.shells.forEach((s, i) => {
    if (i > 0 && game.knowledge.player.has(s.id)) extra++;
  });
  if (extra > 0 && n > 1) {
    const slots = shuffle(rng, Array.from({ length: n - 1 }, (_, i) => i + 1));
    for (let i = 0; i < Math.min(extra, slots.length); i++) g.knowledge.player.set(shells[slots[i]].id, shells[slots[i]].type);
  }
  return g;
}

// ───────── 후보 행동 ─────────

function candidates(game) {
  const out = [];
  const items = game.items[ME];
  const seen = new Set();
  items.forEach((id, idx) => {
    if (!id) return;
    if (id === 'adrenaline') {
      const targets = game.stealableIndices(ME, idx);
      for (const t of targets) {
        const tid = game.items.player[t];
        const key = `adr:${tid}`;
        if (seen.has(key)) continue;
        seen.add(key);
        const a = { kind: 'item', index: idx, targetIndex: t };
        if (tid === 'converter') {
          const conv = game.convertibleIndices(ME, idx);
          // 빼앗은 변환기로 바꿀 내 아이템 — 후보마다 하나씩 (같은 아이템끼리는 하나만)
          const seen2 = new Set();
          for (const c of conv) {
            const cid = items[c];
            if (seen2.has(cid)) continue;
            seen2.add(cid);
            out.push({ ...a, convertIndex: c });
          }
        } else out.push(a);
      }
    } else if (id === 'converter') {
      const seen2 = new Set();
      for (const t of game.convertibleIndices(ME, idx)) {
        const tid = items[t];
        if (seen2.has(tid) || seen.has(`conv:${tid}`)) continue;
        seen2.add(tid);
        out.push({ kind: 'item', index: idx, targetIndex: t });
      }
      for (const t of seen2) seen.add(`conv:${t}`);
    } else {
      if (seen.has(id)) return;
      seen.add(id);
      if (game.canUseItem(ME, idx).ok) out.push({ kind: 'item', index: idx });
    }
  });
  out.push({ kind: 'shoot', target: 'self' });
  out.push({ kind: 'shoot', target: 'opponent' });
  return out;
}

const nowMs = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
const tick = () => new Promise((r) => setTimeout(r, 0));

/**
 * 하드모드 딜러의 다음 행동 하나. { kind:'item', index, targetIndex?, convertIndex? } | { kind:'shoot', target }
 * (시뮬레이션이 길어도 화면이 얼지 않게 조금씩 나눠 돌린다)
 */
export async function decideHardAction(game, { budgetMs = 280, maxWorlds = 160, minWorlds = 32, seed } = {}) {
  const cands = candidates(game);
  const known = knownList(game, ME);
  const hyps = hypotheses(game, known);
  const sum = new Array(cands.length).fill(0);
  const cnt = new Array(cands.length).fill(0);
  const rng = createRng(seed ?? ((Math.random() * 4294967296) >>> 0));
  // (86차 사용자: 하드에서 쏜 뒤 화면이 크게 끊김) 예전엔 세계 8개마다 한 번 쉬어서, 한 번에 수십~수백 ms 동안 화면이 멈췄다.
  // 이제는 계산을 6ms 조각으로 잘라 그 사이마다 화면을 그리게 한다. 생각하는 시간(budgetMs)은 "계산한 시간"만 센다.
  const SLICE = 6;
  const t0 = nowMs();
  let spent = 0;
  let s0 = nowMs();
  const pause = async () => {
    const now = nowMs();
    if (now - s0 < SLICE) return;
    spent += now - s0;
    await tick();
    s0 = nowMs();
  };
  let w = 0;
  for (; w < maxWorlds; w++) {
    const world = sampleWorld(game, hyps, known, rng);
    const simSeed = (rng() * 4294967296) >>> 0;
    for (let j = 0; j < cands.length; j++) {
      await pause();
      const g = world.clone(createRng(simSeed)); // 같은 세계·같은 운으로 후보들을 비교한다
      const a = cands[j];
      if (a.kind === 'item' && !g.canUseItem(ME, a.index, { targetIndex: a.targetIndex }).ok) continue;
      try {
        const load0 = g.loadId;
        apply(g, ME, a);
        let v;
        if (g.phase !== 'playing') v = g.roundResult === 'lose' ? 1 : 0;
        else if (g.loadId !== load0) v = evalState(g);
        else v = rollout(g, createRng(simSeed ^ 0x9e3779b9));
        sum[j] += v;
        cnt[j]++;
      } catch {
        // 그 세계에서는 할 수 없는 행동이었다 (예: 대포폰인데 남은 탄이 적음)
      }
    }
    const used = spent + (nowMs() - s0);
    // 계산 시간이 다 됐거나, (느린 기기) 실제로 너무 오래 걸리면 그만 (최소 세계 수는 채운다)
    if (w + 1 >= minWorlds && (used > budgetMs || nowMs() - t0 > budgetMs * 4)) {
      w++;
      break;
    }
  }
  let best = -1;
  let bestV = -1;
  cands.forEach((a, j) => {
    if (cnt[j] < Math.max(4, w * 0.5)) return; // 대부분의 세계에서 못 하는 행동은 고르지 않는다
    const v = sum[j] / cnt[j];
    if (v > bestV + 1e-9) {
      bestV = v;
      best = j;
    }
  });
  if (best < 0) return { kind: 'shoot', target: 'opponent' };
  return cands[best];
}

export const _test = { hypotheses, pCur, sampleWorld, candidates, rolloutPolicy, rollout, knownList };
