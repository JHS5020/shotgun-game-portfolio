// 딜러 AI: 지금 상황에서 할 행동 "하나"를 고른다.
// 반환값: { kind: 'item', index, targetIndex? } 또는 { kind: 'shoot', target: 'self'|'opponent' }
// 아이템은 쓰면 사라지므로, 반복 호출해도 결국 반드시 'shoot' 에 도달한다.
//
// 딜러도 플레이어와 같은 정보만 쓴다: 공개된 개수 + 자기가 아이템으로 알아낸 것.
// 1·2라운드는 개수가 공개되므로 마지막 1발은 셀 수 있다. 3라운드는 총 개수만 알고 실탄/공포탄 비율은 모른다.

const ME = 'dealer';

/** 딜러가 보기에 현재 탄이 실탄일 확률 */
export function liveProbability(game) {
  const known = game.knownCurrent(ME);
  if (known) return known === 'live' ? 1 : 0;
  if (!game.config.revealCounts) return 0.5;

  let live = game.tally.live;
  let blank = game.tally.blank;
  for (const { position, type } of game.knownShells(ME)) {
    if (position === 0) continue;
    if (type === 'live') live -= 1;
    else blank -= 1;
  }
  const total = live + blank;
  const pOriginalLive = total > 0 ? live / total : 0.5;
  return game.shells[0].flipped ? 1 - pOriginalLive : pOriginalLive;
}

/**
 * (80차) 딜러가 남은 탄 전부의 종류(지금 쏘면 나갈 종류)를 아는가 — 알면 ['blank','live',…] (맨 앞 = 지금 탄), 모르면 null.
 * 아는 것: 돋보기·대포폰으로 본 탄 + 1·2라운드의 공개 개수로 셈 (남은 모르는 탄이 모두 같은 종류일 때)
 */
export function knownSequence(game) {
  const n = game.shells.length;
  if (!n) return null;
  const seq = new Array(n).fill(null);
  for (const { position, type } of game.knownShells(ME)) seq[position] = type;
  if (seq.every(Boolean)) return seq;
  if (!game.config.revealCounts) return null;
  let live = game.tally.live;
  let blank = game.tally.blank;
  seq.forEach((t, i) => {
    if (!t) return;
    // 원래 종류로 센다 (지금 탄이 인버터로 뒤집혔으면 거꾸로)
    const orig = i === 0 && game.shells[0].flipped ? (t === 'live' ? 'blank' : 'live') : t;
    if (orig === 'live') live -= 1;
    else blank -= 1;
  });
  if (live > 0 && blank > 0) return null;
  const fill = live > 0 ? 'live' : 'blank';
  return seq.map((t, i) => t ?? (i === 0 && game.shells[0].flipped ? (fill === 'live' ? 'blank' : 'live') : fill));
}
/**
 * (80차 사용자) 수갑이 쓸모없는가: 남은 탄을 다 알고, 실탄이 없거나 마지막 한 발뿐이면
 * 공포탄은 자기를 쏴서 차례를 지키고 마지막 실탄은 상대에게 쏘면 이 장전이 끝난다 → 상대를 묶어 둘 필요가 없다.
 * (예: 실1·공1 남고 돋보기로 지금 탄을 봄 — 공포탄이면 자기 쏘고 다음 실탄을 상대에게, 실탄이면 바로 상대에게)
 */
function cuffsPointless(game) {
  const seq = knownSequence(game);
  if (!seq) return false;
  // 공포탄은 자기를 쏴서 차례를 지키고, 첫 실탄을 상대에게 쏘면 차례가 넘어간다 — 그 뒤에 실탄이 또 없으면 묶어 둘 이유가 없다
  return seq.filter((t) => t === 'live').length <= 1;
}

// ───────── 쏘기 판단: 기댓값 계산 + 확률적 과감함 ─────────
// 남은 탄 구성(공개된 개수)으로 "내가 자신/상대를 쐈을 때" 남은 판의 결과를 끝까지 계산해서
// 두 행동의 가치를 비교한다. 정답을 모를 때는 더 나은 쪽만 고르지 않고, 차이가 작을수록
// 손해 보는 쪽도 자주 고른다 (실탄 20%라면 약 20%로 상대를 쏘는 식의 도박).
const DEATH = 8; // 죽음의 가치
// 내 차례를 쥐고 있는 가치 (아이템을 쓰고 먼저 쏠 수 있다). 공포탄이 많으면 자신을 쏴서 차례를 지키는 쪽이 이득이 된다.
const TURN = 0.4;
const tb = (turn) => (turn === 'dealer' ? TURN : -TURN);
const other = (s) => (s === 'dealer' ? 'player' : 'dealer');

/** 남은 탄(L 실탄, B 공포탄 | 모르면 n발, 한 발당 실탄 확률 q)에서 딜러 시점 가치 = 체력 차이 기댓값 */
function makeValue(known, q) {
  const memo = new Map();
  const val = (L, B, hD, hP, turn) => {
    const n = known ? L + B : L;
    if (n <= 0) return hD - hP; // 이 장전이 끝남 (새로 장전)
    const key = `${L},${B},${hD},${hP},${turn}`;
    if (memo.has(key)) return memo.get(key);
    const pl = known ? L / (L + B) : q;
    const next = (live) => (known ? (live ? [L - 1, B] : [L, B - 1]) : [L - 1, 0]);
    const outcome = (shooter, target) => {
      let total = 0;
      for (const live of [true, false]) {
        const pr = live ? pl : 1 - pl;
        if (pr <= 0) continue;
        const [nl, nb] = next(live);
        let hd = hD;
        let hp = hP;
        let nextTurn = other(shooter);
        if (live) {
          if (target === 'dealer') hd -= 1;
          else hp -= 1;
        } else if (target === shooter) {
          nextTurn = shooter;
        }
        let v;
        if (hd <= 0) v = -DEATH;
        else if (hp <= 0) v = DEATH;
        else v = (nl + nb > 0 ? tb(nextTurn) : 0) + val(nl, nb, hd, hp, nextTurn);
        total += pr * v;
      }
      return total;
    };
    const a = outcome(turn, turn); // 자기 자신
    const b = outcome(turn, other(turn)); // 상대
    const v = turn === 'dealer' ? Math.max(a, b) : Math.min(a, b);
    memo.set(key, v);
    return v;
  };
  return val;
}

/** 딜러가 지금 탄을 자신/상대에게 쐈을 때의 가치 {self, opp, p} */
export function shotValues(game) {
  const reveal = game.config.revealCounts;
  const p = liveProbability(game);
  const hD = game.hp[ME];
  const hP = game.hp.player;
  const dmg = game.sawActive ? 2 : 1;
  const cur = game.shells[0];
  const known = game.knownCurrent(ME);

  // 지금 탄의 원래 종류 확률과 남은 구성
  let L = reveal ? game.tally.live : game.shells.length;
  let B = reveal ? game.tally.blank : 0;
  let pOrigLive = 0.5;
  if (reveal) {
    if (known) pOrigLive = (cur.flipped ? known === 'blank' : known === 'live') ? 1 : 0;
    else {
      let l = L;
      let b = B;
      for (const k of game.knownShells(ME)) {
        if (k.position === 0) continue;
        if (k.type === 'live') l -= 1;
        else b -= 1;
      }
      pOrigLive = l + b > 0 ? l / (l + b) : 0.5;
    }
  } else if (known) {
    pOrigLive = (cur.flipped ? known === 'blank' : known === 'live') ? 1 : 0;
  }

  const val = makeValue(reveal, 0.5);
  let self = 0;
  let opp = 0;
  for (const origLive of [true, false]) {
    const pr = origLive ? pOrigLive : 1 - pOrigLive;
    if (pr <= 0) continue;
    const eff = cur.flipped ? !origLive : origLive;
    const nl = reveal ? (origLive ? L - 1 : L) : L - 1;
    const nb = reveal ? (origLive ? B : B - 1) : 0;
    const rest = (hd, hp, turn) => {
      if (hd <= 0) return -DEATH;
      if (hp <= 0) return DEATH;
      return (nl + nb > 0 ? tb(turn) : 0) + val(nl, nb, hd, hp, turn);
    };
    if (eff) {
      opp += pr * rest(hD, hP - dmg, 'player');
      self += pr * rest(hD - dmg, hP, 'player');
    } else {
      opp += pr * rest(hD, hP, 'player');
      self += pr * rest(hD, hP, 'dealer'); // 공포탄이면 내 차례 유지
    }
  }
  return { self, opp, p };
}

/**
 * 쏠 대상 결정.
 * - 지금 탄을 알면(돋보기·대포폰·마지막 탄 계산) 무조건 최선.
 * - 모르면 "상대를 쏠 확률 = 실탄일 확률"을 기본으로 도박한다.
 *   (실탄 20%면 약 80%로 자기를, 약 20%로 상대를 쏜다)
 *   거기에 체력 상황(내가 죽을 수 있나 / 상대를 죽일 수 있나)과 남은 판의 기댓값을 조금 보정한다.
 */
export function chooseShot(game, rng = Math.random) {
  const { self, opp, p } = shotValues(game);
  if (p === 0) return 'self';
  if (p === 1) return 'opponent';
  const dmg = game.sawActive ? 2 : 1;
  let pOpp = p;
  if (dmg >= game.hp[ME]) pOpp += 0.2; // 실탄이면 내가 죽는다 → 몸을 사린다
  if (dmg >= game.hp.player) pOpp += 0.2; // 실탄이면 상대가 죽는다 → 노린다
  pOpp += 0.3 * (opp - self); // 남은 판 계산 보정
  if (game.hp[ME] < game.hp.player) pOpp += (0.5 - pOpp) * 0.15; // 불리하면 더 간절하게(도박)
  pOpp = Math.min(0.95, Math.max(0.05, pOpp));
  return rng() < pOpp ? 'opponent' : 'self';
}

export function decideDealerAction(game, rng = Math.random) {
  const items = game.items[ME];
  const hp = game.hp[ME];
  const reveal = game.config.revealCounts;
  const n = game.getPublicShellCount(); // 총 개수는 모든 라운드 공개
  const atLeast2 = n >= 2;
  const p = liveProbability(game);
  // (74차 사용자) 총열을 잘랐으면 무조건 상대를 쏜다 (자르고 자기를 쏘는 일은 없다) — 수갑만 먼저 걸 수 있음
  if (game.sawActive && p > 0) {
    const c = items.indexOf('cuffs');
    if (c >= 0 && n >= 2 && !cuffsPointless(game) && game.canUseItem(ME, c).ok) return { kind: 'item', index: c };
    return { kind: 'shoot', target: 'opponent' };
  }
  const crisis = game.isCrisis(ME);
  const hurt = !crisis && hp < game.maxHp;

  const tryItem = (id) => {
    const own = items.indexOf(id);
    if (own >= 0 && game.canUseItem(ME, own).ok) return { kind: 'item', index: own };
    const adr = items.indexOf('adrenaline');
    if (adr >= 0) {
      const targetIndex = game.items.player.findIndex(
        (x, ti) => x === id && game.canUseItem(ME, adr, { targetIndex: ti }).ok,
      );
      if (targetIndex >= 0) return { kind: 'item', index: adr, targetIndex };
    }
    return null;
  };

  // 변환기: 지금 쓸모없는 아이템을 바꾼다
  const tryConvert = () => {
    const conv = items.indexOf('converter');
    if (conv < 0) return null;
    const useless = (id) =>
      ((id === 'cigarette' || id === 'pill') && !hurt) ||
      (id === 'magnifier' && (p === 0 || p === 1)) ||
      (id === 'saw' && game.sawActive);
    const targetIndex = items.findIndex((id, i) => i !== conv && id && useless(id));
    if (targetIndex < 0) return null;
    return game.canUseItem(ME, conv, { targetIndex }).ok ? { kind: 'item', index: conv, targetIndex } : null;
  };

  const steps = [
    () => (hurt ? tryItem('cigarette') : null),
    () => (hurt && hp >= 2 && game.maxHp - hp >= 2 ? tryItem('pill') : null),
    () => tryConvert(),
    () => (p > 0 && p < 1 ? tryItem('magnifier') : null),
    () => (p === 0 ? tryItem('inverter') : null),
    () => (p > 0.3 && p < 0.7 && atLeast2 ? tryItem('beer') : null),
    // (60차 사용자) 탄 개수가 그대로면(지난번 대포폰 뒤로 아무도 쏘거나 빼지 않았으면) 대포폰을 또 쓰지 않는다 — 같은 정보뿐
    () => (n >= 3 && !(game.phoneMemo?.dealer && game.phoneMemo.dealer.count === game.shells.length) && rng() < 0.3 ? tryItem('phone') : null),
    () => (p >= 0.5 && atLeast2 && !cuffsPointless(game) ? tryItem('cuffs') : null),
    // (74차 사용자) 톱: 실탄이 거의 확실할 때만이 아니라 도박으로도 — 실탄일 확률이 0.4 이상이면 확률이 높을수록 자주.
    // 상대 목숨이 1이면 어차피 한 발에 끝나니 쓰지 않는다. 자른 뒤에는 위에서 무조건 상대를 쏜다
    () => (game.hp.player >= 2 && (p >= 0.67 || (p >= 0.4 && rng() < (p - 0.25) * 1.3)) ? tryItem('saw') : null),
  ];

  for (const step of steps) {
    const action = step();
    if (action) return action;
  }
  return { kind: 'shoot', target: chooseShot(game, rng) };
}

export function runDealerAction(game, action) {
  if (action.kind === 'item') {
    return game.useItem(ME, action.index, { targetIndex: action.targetIndex, convertIndex: action.convertIndex });
  }
  return game.shoot(ME, action.target);
}
