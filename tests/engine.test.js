import { describe, it, expect } from 'vitest';
import { Game, ROUND_CONFIG, MAX_ITEMS, itemsForLoad } from '../src/engine/game.js';
import { decideDealerAction, runDealerAction, liveProbability } from '../src/engine/dealerAi.js';
import { createRng } from '../src/engine/rng.js';

const slots = (list = []) => {
  const a = Array(MAX_ITEMS).fill(null);
  list.forEach((id, i) => (a[i] = id));
  return a;
};

// 테스트용: 탄과 아이템을 원하는 대로 세팅
function setup(game, { shells, playerItems = [], dealerItems = [] }) {
  game.shells = shells.map((type, i) => ({ id: 1000 + i, type, original: type, flipped: false }));
  game.tally = {
    live: shells.filter((s) => s === 'live').length,
    blank: shells.filter((s) => s === 'blank').length,
  };
  game.knowledge = { player: new Map(), dealer: new Map() };
  game.items = { player: slots(playerItems), dealer: slots(dealerItems) };
  game.turn = 'player';
  game.sawActive = false;
  game.cuff = { player: 0, dealer: 0 };
}

describe('기본 규칙', () => {
  it('라운드 1은 체력 3으로 시작하고 플레이어가 선공, 아이템은 양쪽 같은 개수', () => {
    const g = new Game({ seed: 1 });
    expect(g.round).toBe(1);
    expect(g.hp).toEqual({ player: 3, dealer: 3 });
    expect(g.turn).toBe('player');
    expect(g.items.player).toHaveLength(MAX_ITEMS);
    expect(g.itemCount('player')).toBeGreaterThanOrEqual(1);
    expect(g.itemCount('player')).toBe(g.itemCount('dealer'));
  });

  it('장전된 탄은 설정 범위 안이고 실탄/공포탄 각 1발 이상', () => {
    for (let seed = 0; seed < 300; seed++) {
      const g = new Game({ seed });
      const cfg = ROUND_CONFIG[1];
      const live = g.shells.filter((s) => s.type === 'live').length;
      expect(g.shells.length).toBeGreaterThanOrEqual(cfg.minShells);
      expect(g.shells.length).toBeLessThanOrEqual(cfg.maxShells);
      expect(live).toBeGreaterThanOrEqual(1);
      expect(g.shells.length - live).toBeGreaterThanOrEqual(1);
    }
  });

  it('(50차) 실탄/공포탄은 비슷하게: 차이 최대 3, 한쪽 1발이면 다른 쪽 2발 이하', () => {
    const seen = {};
    for (let seed = 0; seed < 3000; seed++) {
      const g = new Game({ seed });
      g.round = 1 + (seed % 3);
      g.debugReload();
      const n = g.shells.length;
      const live = g.shells.filter((s) => s.type === 'live').length;
      const lo = Math.min(live, n - live);
      const hi = n - lo;
      expect(lo).toBeGreaterThanOrEqual(1);
      expect(hi - lo).toBeLessThanOrEqual(3);
      if (lo === 1) expect(hi).toBeLessThanOrEqual(2);
      (seen[n] = seen[n] || new Set()).add(`${lo}:${hi}`);
    }
    expect([...seen[6]].sort()).toEqual(['2:4', '3:3']);
    expect([...seen[7]].sort()).toEqual(['2:5', '3:4']);
    expect([...seen[8]].sort()).toEqual(['3:5', '4:4']);
    expect([...seen[4]]).toEqual(['2:2']);
    expect([...seen[3]]).toEqual(['1:2']);
  });
  it('(50차) 2라운드는 3~7발', () => {
    const seen = new Set();
    for (let seed = 0; seed < 600; seed++) {
      const g = new Game({ seed });
      g.round = 2;
      g.debugReload();
      seen.add(g.shells.length);
    }
    expect([...seen].sort()).toEqual([3, 4, 5, 6, 7]);
  });

  it('상대에게 실탄: 피해 1, 턴 넘어감', () => {
    const g = new Game({ seed: 1 });
    setup(g, { shells: ['live', 'blank'] });
    g.shoot('player', 'opponent');
    expect(g.hp.dealer).toBe(2);
    expect(g.turn).toBe('dealer');
  });

  it('자신에게 공포탄: 턴 유지', () => {
    const g = new Game({ seed: 1 });
    setup(g, { shells: ['blank', 'live'] });
    g.shoot('player', 'self');
    expect(g.turn).toBe('player');
  });

  it('자신에게 실탄: 피해 1, 턴 넘어감', () => {
    const g = new Game({ seed: 1 });
    setup(g, { shells: ['live', 'blank'] });
    g.shoot('player', 'self');
    expect(g.hp.player).toBe(2);
    expect(g.turn).toBe('dealer');
  });

  it('탄이 다 떨어지면 재장전하고 플레이어 선공, 빈 칸에 아이템 보급', () => {
    const g = new Game({ seed: 1 });
    setup(g, { shells: ['blank'], playerItems: ['cigarette', null, 'pill'] });
    g.turn = 'dealer';
    const ev = g.shoot('dealer', 'opponent');
    const reload = ev.find((e) => e.type === 'reload');
    expect(reload).toBeTruthy();
    expect([1, 3, 4, 5, 6, 7]).toContain(reload.itemsGiven.player[0].slot); // 빈 칸 중 하나
    expect(g.turn).toBe('player');
    expect(g.items.player[0]).toBe('cigarette');
    expect(g.items.player[2]).toBe('pill');
  });

  it('아이템은 8칸이 차면 더 받지 않는다', () => {
    const g = new Game({ seed: 1 });
    setup(g, { shells: ['blank'], playerItems: Array(MAX_ITEMS).fill('cigarette') });
    g.shoot('player', 'opponent');
    expect(g.itemCount('player')).toBe(MAX_ITEMS);
  });

  it('3라운드는 총 개수만 공개, 실탄/공포탄 개수는 비공개', () => {
    const g = new Game({ seed: 1 });
    setup(g, { shells: ['blank'] });
    g.round = 3;
    const ev = g.shoot('player', 'opponent'); // 재장전 발생
    const reload = ev.find((e) => e.type === 'reload');
    expect(reload.total).toBe(g.shells.length);
    expect(reload.live).toBeNull();
    expect(reload.blank).toBeNull();
    expect(g.getPublicTally()).toBeNull();
    expect(g.getPublicShellCount()).toBe(g.shells.length);
  });
});

describe('라운드 진행', () => {
  it('딜러 체력 0 → 라운드 승리 → 다음 라운드 체력 4', () => {
    const g = new Game({ seed: 1 });
    setup(g, { shells: ['live', 'live'] });
    g.hp.dealer = 1;
    g.shoot('player', 'opponent');
    expect(g.phase).toBe('roundOver');
    g.continueAfterRound();
    expect(g.round).toBe(2);
    expect(g.hp).toEqual({ player: 4, dealer: 4 });
    expect(g.itemCount('player')).toBeGreaterThanOrEqual(1);
  });

  it('1라운드에서 지면 같은 라운드 재시작', () => {
    const g = new Game({ seed: 1 });
    setup(g, { shells: ['live', 'live'] });
    g.hp.player = 1;
    g.shoot('player', 'self');
    g.continueAfterRound();
    expect(g.round).toBe(1);
    expect(g.deaths).toBe(1);
  });

  it('3라운드에서 지면 게임 오버, 이기면 최종 승리', () => {
    const g = new Game({ seed: 1 });
    g.round = 3;
    setup(g, { shells: ['live', 'live'] });
    g.hp.player = 1;
    g.shoot('player', 'self');
    expect(g.phase).toBe('gameOver');

    const g2 = new Game({ seed: 1 });
    g2.round = 3;
    setup(g2, { shells: ['live', 'live'] });
    g2.hp.dealer = 1;
    g2.shoot('player', 'opponent');
    expect(g2.phase).toBe('victory');
  });
});

describe('아이템', () => {
  it('아이템을 써도 다른 아이템의 칸은 그대로', () => {
    const g = new Game({ seed: 1 });
    setup(g, { shells: ['live', 'blank'], playerItems: ['magnifier', 'cigarette', 'pill'] });
    g.useItem('player', 0);
    expect(g.items.player.slice(0, 3)).toEqual([null, 'cigarette', 'pill']);
  });

  it('돋보기: 현재 탄을 나만 안다', () => {
    const g = new Game({ seed: 1 });
    setup(g, { shells: ['live', 'blank'], playerItems: ['magnifier'] });
    g.useItem('player', 0);
    expect(g.knownCurrent('player')).toBe('live');
    expect(g.knownCurrent('dealer')).toBeNull();
  });

  it('족쇄: 딜러 턴 1번 건너뛰고, 풀리기 전엔 재사용 불가', () => {
    const g = new Game({ seed: 1 });
    setup(g, { shells: ['blank', 'blank', 'blank', 'live'], playerItems: ['cuffs', 'cuffs'] });
    g.useItem('player', 0);
    g.shoot('player', 'opponent');
    expect(g.turn).toBe('player');
    expect(g.canUseItem('player', 1).ok).toBe(false);
    g.shoot('player', 'opponent');
    expect(g.turn).toBe('dealer');
  });

  it('톱: 실탄 피해 2, 한 발 후 해제', () => {
    const g = new Game({ seed: 1 });
    setup(g, { shells: ['live', 'live', 'blank'], playerItems: ['saw'] });
    g.useItem('player', 0);
    const ev = g.shoot('player', 'opponent');
    expect(ev[0].sawed).toBe(true);
    expect(g.hp.dealer).toBe(1);
    expect(g.sawActive).toBe(false);
  });

  it('약초 차: 최대 체력 초과 불가 / 3라운드 위기 시 효과 없음', () => {
    const g = new Game({ seed: 1 });
    setup(g, { shells: ['live', 'blank'], playerItems: ['cigarette', 'cigarette'] });
    g.hp.player = 2;
    g.useItem('player', 0);
    expect(g.hp.player).toBe(3);
    g.useItem('player', 1);
    expect(g.hp.player).toBe(3);

    const g3 = new Game({ seed: 1 });
    g3.round = 3;
    g3.maxHp = 6;
    setup(g3, { shells: ['live', 'blank'], playerItems: ['cigarette'] });
    g3.hp.player = 2;
    const ev = g3.useItem('player', 0);
    expect(g3.hp.player).toBe(2);
    expect(ev.some((e) => e.type === 'healBlocked')).toBe(true);
  });

  it('배출 레버: 탄을 버리고 턴 유지', () => {
    const g = new Game({ seed: 1 });
    setup(g, { shells: ['live', 'blank'], playerItems: ['beer'] });
    const ev = g.useItem('player', 0);
    expect(ev.find((e) => e.type === 'eject').shell).toBe('live');
    expect(g.tally).toEqual({ live: 0, blank: 1 });
    expect(g.turn).toBe('player');
  });

  it('인버터: 현재 탄이 바뀐다', () => {
    const g = new Game({ seed: 1 });
    setup(g, { shells: ['blank', 'blank'], playerItems: ['magnifier', 'inverter'] });
    g.useItem('player', 0);
    g.useItem('player', 1);
    expect(g.knownCurrent('player')).toBe('live');
    g.shoot('player', 'opponent');
    expect(g.hp.dealer).toBe(2);
    expect(g.tally).toEqual({ live: 0, blank: 1 });
  });

  it('대포폰: 현재 탄 제외 1발 공개 / 모든 라운드에서 3발 미만이면 불가 / 항상 정보를 준다', () => {
    const g = new Game({ seed: 1 });
    setup(g, { shells: ['live', 'blank', 'live'], playerItems: ['phone'] });
    const r = g.useItem('player', 0).find((e) => e.type === 'reveal');
    expect(r.by).toBe('phone');
    expect(r.position).toBeGreaterThanOrEqual(1);
    expect(r.shell).toBe(g.shells[r.position].type);

    setup(g, { shells: ['live', 'blank'], playerItems: ['phone'] });
    expect(g.canUseItem('player', 0).ok).toBe(false);

    g.round = 3;
    setup(g, { shells: ['live', 'live'], playerItems: ['phone'] });
    expect(g.canUseItem('player', 0).ok).toBe(false);
    setup(g, { shells: ['blank', 'live', 'live'], playerItems: ['phone'] });
    const r3 = g.useItem('player', 0).find((e) => e.type === 'reveal');
    expect(r3.position).toBeGreaterThanOrEqual(1);
    expect(r3.shell).toBe('live');
  });

  it('대포폰: 탄 개수가 그대로면 두 번 써도 같은 정보', () => {
    for (let seed = 1; seed < 30; seed++) {
      const g = new Game({ seed });
      setup(g, { shells: ['live', 'blank', 'live', 'blank', 'live', 'blank'], playerItems: ['phone', 'phone', 'phone'] });
      const a = g.useItem('player', 0).find((e) => e.type === 'reveal');
      const b = g.useItem('player', 1).find((e) => e.type === 'reveal');
      expect(b.position).toBe(a.position);
      expect(b.shell).toBe(a.shell);
      // 한 발 쏘면(개수가 바뀌면) 새로 뽑는다 — 이전 기억은 쓰지 않음
      g.shoot('player', 'self');
      expect(g.phoneMemo.player.count).toBe(6);
    }
  });

  it('아드레날린: 딜러 아이템을 빼앗아 즉시 사용, 아드레날린은 못 뺏음 (바꿀 내 아이템이 없으면 변환기도 못 뺏음)', () => {
    const g = new Game({ seed: 1 });
    setup(g, {
      shells: ['live', 'blank'],
      playerItems: ['adrenaline'],
      dealerItems: ['adrenaline', 'converter', 'magnifier'],
    });
    expect(g.stealableIndices('player')).toEqual([2]);
    expect(g.canUseItem('player', 0, { targetIndex: 1 }).ok).toBe(false);
    g.useItem('player', 0, { targetIndex: 2 });
    expect(g.items.dealer.slice(0, 3)).toEqual(['adrenaline', 'converter', null]);
    expect(g.knownCurrent('player')).toBe('live');
  });

  it('변환기: 내 아이템을 변환기가 아닌 무작위 아이템으로 바꾼다', () => {
    const seen = new Set();
    for (let seed = 0; seed < 200; seed++) {
      const g = new Game({ seed });
      setup(g, { shells: ['live', 'blank'], playerItems: ['converter', 'cigarette'] });
      const ev = g.useItem('player', 0, { targetIndex: 1 });
      const c = ev.find((e) => e.type === 'convert');
      expect(c.from).toBe('cigarette');
      expect(c.to).not.toBe('converter');
      expect(g.items.player[0]).toBeNull();
      expect(g.items.player[1]).toBe(c.to);
      seen.add(c.to);
    }
    expect(seen.has('cigarette')).toBe(true); // 같은 것이 다시 나와도 된다
    expect(seen.size).toBe(9);
  });

  it('변환기: 바꿀 아이템이 없으면 사용 불가, 자기 자신은 못 고름', () => {
    const g = new Game({ seed: 1 });
    setup(g, { shells: ['live', 'blank'], playerItems: ['converter'] });
    expect(g.canUseItem('player', 0).ok).toBe(false);
    setup(g, { shells: ['live', 'blank'], playerItems: ['converter', 'cigarette'] });
    expect(g.canUseItem('player', 0, { targetIndex: 0 }).ok).toBe(false);
  });

  it('수상한 알약: 성공 +2 또는 실패 -1, 체력 1에서 실패하면 패배', () => {
    let sawSuccess = false;
    let sawFail = false;
    for (let seed = 0; seed < 50; seed++) {
      const g = new Game({ seed });
      g.round = 2;
      g.maxHp = 4;
      setup(g, { shells: ['live', 'blank'], playerItems: ['pill'] });
      g.hp.player = 1;
      const ok = g.useItem('player', 0).find((e) => e.type === 'pillResult').success;
      if (ok) {
        sawSuccess = true;
        expect(g.hp.player).toBe(3);
      } else {
        sawFail = true;
        expect(g.roundResult).toBe('lose');
      }
    }
    expect(sawSuccess && sawFail).toBe(true);
  });
});

describe('라운드 규칙 (사용자 확정 2026-11-11)', () => {
  it('라운드별 탄 수 범위와 체력', () => {
    expect(ROUND_CONFIG[1]).toMatchObject({ maxHp: 3, minShells: 2, maxShells: 5 });
    expect(ROUND_CONFIG[2]).toMatchObject({ maxHp: 4, minShells: 3, maxShells: 7 });
    expect(ROUND_CONFIG[3]).toMatchObject({ maxHp: 6, minShells: 5, maxShells: 8 });
  });
  it('아이템 보급량은 탄 수에 비례 (±1은 10%씩)', () => {
    const mid = () => 0.5; // 보정 없음
    expect(itemsForLoad(2, 2, mid)).toBe(2);
    expect(itemsForLoad(2, 3, mid)).toBe(2);
    expect(itemsForLoad(2, 4, mid)).toBe(2);
    expect(itemsForLoad(2, 7, mid)).toBe(3);
    expect(itemsForLoad(2, 5, mid)).toBe(2);
    expect(itemsForLoad(2, 6, mid)).toBe(3);
    expect(itemsForLoad(3, 5, mid)).toBe(4);
    expect(itemsForLoad(3, 5, () => 0.15)).toBe(3);
    expect(itemsForLoad(3, 7, () => 0.05)).toBe(5);
    expect(itemsForLoad(3, 6, mid)).toBe(4);
    expect(itemsForLoad(3, 8, mid)).toBe(5);
    expect(itemsForLoad(3, 8, () => 0.05)).toBe(5); // 8발은 ±1 없음
    expect(itemsForLoad(3, 8, () => 0.15)).toBe(5);
    expect(itemsForLoad(2, 2, () => 0.15)).toBe(1); // 10% 덜 받기면 1개
  });
  it('보급 아이템은 빈 칸 중 무작위 칸에 놓인다', () => {
    const slotsUsed = new Set();
    for (let seed = 0; seed < 30; seed++) {
      const g = new Game({ seed });
      g.items.player.forEach((id, i) => id && slotsUsed.add(i));
    }
    expect(slotsUsed.size).toBeGreaterThan(3);
  });
});

describe('딜러 AI', () => {
  it('실탄이 20%뿐이면 대체로 자기를 쏘지만 가끔 상대를 쏜다', () => {
    let self = 0;
    let opp = 0;
    for (let seed = 0; seed < 300; seed++) {
      const g = new Game({ seed: 1 });
      g.round = 2;
      g.maxHp = 4;
      g.hp = { player: 4, dealer: 4 };
      setup(g, { shells: ['blank', 'blank', 'blank', 'blank', 'live'] });
      g.turn = 'dealer';
      const t = decideDealerAction(g, createRng(seed)).target;
      if (t === 'self') self++;
      else opp++;
    }
    expect(self).toBeGreaterThan(opp);
    expect(opp).toBeGreaterThan(10);
  });
  it('실탄 1·공포탄 1이면 자기를 쏘는 쪽이 이득이라 자주 자기를 쏜다', () => {
    let self = 0;
    for (let seed = 0; seed < 200; seed++) {
      const g = new Game({ seed: 1 });
      setup(g, { shells: ['live', 'blank'] });
      g.turn = 'dealer';
      if (decideDealerAction(g, createRng(seed)).target === 'self') self++;
    }
    expect(self).toBeGreaterThan(100);
  });
  it('실탄을 알면 플레이어를 쏜다', () => {
    const g = new Game({ seed: 1 });
    setup(g, { shells: ['live', 'blank'] });
    g.turn = 'dealer';
    g.knowledge.dealer.set(g.shells[0].id, 'live');
    expect(decideDealerAction(g)).toEqual({ kind: 'shoot', target: 'opponent' });
  });

  it('공포탄을 알면 자신을 쏜다', () => {
    const g = new Game({ seed: 1 });
    setup(g, { shells: ['blank', 'live'] });
    g.turn = 'dealer';
    g.knowledge.dealer.set(g.shells[0].id, 'blank');
    expect(decideDealerAction(g)).toEqual({ kind: 'shoot', target: 'self' });
  });

  it('1·2라운드: 마지막 1발은 개수로 안다 / 3라운드: 모른다', () => {
    const g = new Game({ seed: 1 });
    setup(g, { shells: ['blank'] });
    g.turn = 'dealer';
    expect(liveProbability(g)).toBe(0);
    g.round = 3;
    expect(liveProbability(g)).toBe(0.5);
  });

  it('3라운드: 톱을 써도 마지막 탄을 모르므로 공포탄일 수 있다(찍기)', () => {
    const targets = new Set();
    for (let seed = 0; seed < 40; seed++) {
      const g = new Game({ seed: 1 });
      g.round = 3;
      setup(g, { shells: ['blank'] });
      g.turn = 'dealer';
      targets.add(decideDealerAction(g, createRng(seed)).target);
    }
    expect(targets).toEqual(new Set(['opponent', 'self']));
  });
});

describe('시뮬레이션 (무작위 플레이어 vs 딜러 AI)', () => {
  it('500판을 끝까지 돌려도 규칙이 깨지지 않는다', () => {
    const results = { victory: 0, gameOver: 0 };
    for (let seed = 0; seed < 500; seed++) {
      const rng = createRng(seed + 99999);
      const g = new Game({ seed });
      let steps = 0;
      while (g.phase !== 'victory' && g.phase !== 'gameOver') {
        if (++steps > 20000) throw new Error(`seed ${seed}: 게임이 끝나지 않음`);
        if (g.phase === 'roundOver') {
          g.continueAfterRound();
          continue;
        }
        if (g.turn === 'dealer') {
          runDealerAction(g, decideDealerAction(g, rng));
        } else {
          const usable = g.items.player.map((_, i) => i).filter((i) => g.canUseItem('player', i).ok);
          if (usable.length && rng() < 0.3) {
            const i = usable[Math.floor(rng() * usable.length)];
            const opts = {};
            if (g.items.player[i] === 'adrenaline') {
              opts.targetIndex = g.stealableIndices('player', i)[0];
              if (g.items.dealer[opts.targetIndex] === 'converter') opts.convertIndex = g.convertibleIndices('player', i)[0];
            }
            if (g.items.player[i] === 'converter') opts.targetIndex = g.convertibleIndices('player', i)[0];
            g.useItem('player', i, opts);
          } else {
            g.shoot('player', rng() < 0.5 ? 'self' : 'opponent');
          }
        }
        for (const s of ['player', 'dealer']) {
          if (g.hp[s] < 0 || g.hp[s] > g.maxHp) throw new Error(`seed ${seed}: 체력 범위 오류`);
          if (g.items[s].length !== MAX_ITEMS) throw new Error(`seed ${seed}: 칸 수 오류`);
        }
        if (g.phase === 'playing') {
          if (g.shells.length === 0) throw new Error(`seed ${seed}: 탄 없이 진행`);
          if (g.tally.live + g.tally.blank !== g.shells.length) throw new Error(`seed ${seed}: 개수 불일치`);
        }
      }
      results[g.phase]++;
    }
    expect(results.gameOver).toBeGreaterThan(results.victory);
    console.log('무작위 플레이어 결과:', results);
  }, 60000);
});

describe('테스트 모드 도구', () => {
  it('칸을 통째로 정하고 체력을 채운다', () => {
    const g = new Game({ seed: 7 });
    g.debugSetItems('player', ['magnifier', 'saw']);
    expect(g.items.player).toEqual(['magnifier', 'saw', null, null, null, null, null, null]);
    g.debugSetItem('player', 7, 'cigarette');
    expect(g.items.player[7]).toBe('cigarette');
    g.hp.player = 1;
    g.debugFullHp();
    expect(g.hp.player).toBe(g.maxHp);
    expect(g.canUseItem('player', 0).ok).toBe(true);
  });
});

describe('이어하기 (snapshot / restore)', () => {
  it('저장한 상태로 돌아오면 탄·아이템·체력·아는 탄이 그대로이고 계속 진행된다', () => {
    const g = new Game({ seed: 7 });
    g.items.player = slots(['magnifier', 'cuffs']);
    g.useItem('player', 0);
    const snap = JSON.parse(JSON.stringify(g.snapshot()));
    const r = Game.restore(snap, { seed: 9 });
    expect(r.round).toBe(g.round);
    expect(r.hp).toEqual(g.hp);
    expect(r.items).toEqual(g.items);
    expect(r.shells).toEqual(g.shells);
    expect(r.knownCurrent('player')).toBe(g.shells[0].type);
    expect(r.turn).toBe('player');
    expect(r.shoot('player', 'opponent').length).toBeGreaterThan(0);
  });
});

describe('(51차) 딜러 알약', () => {
  it('딜러는 체력 1칸이면 알약을 쓰지 않는다 (자기 것이든 아드레날린으로 뺏든)', async () => {
    const { decideDealerAction } = await import('../src/engine/dealerAi.js');
    for (let seed = 0; seed < 300; seed++) {
      const g = new Game({ seed });
      g.round = 1 + (seed % 3);
      g.debugReload();
      g.hp.dealer = 1;
      g.debugSetItems('dealer', ['pill', 'adrenaline', 'pill']);
      g.debugSetItems('player', ['pill']);
      g.debugSetTurn('dealer');
      const a = decideDealerAction(g, () => 0.5);
      if (a.kind === 'item') expect(['pill', 'adrenaline']).not.toContain(g.items.dealer[a.index]);
    }
  });
});

describe('59차 규칙', () => {
  it('변환기: 가진 개수 + 받는 개수가 3 미만이면 안 나오고, 이미 있으면 안 나오고, 한 번에 둘 이상 안 나옴', () => {
    for (let seed = 1; seed <= 400; seed++) {
      const g = new Game({ seed });
      for (const side of ['player', 'dealer']) {
        const n = g.itemCount(side);
        const conv = g.items[side].filter((x) => x === 'converter').length;
        if (n < 3) expect(conv).toBe(0);
        expect(conv).toBeLessThanOrEqual(1);
      }
      // 이미 변환기를 가진 채로 다시 받기
      g.debugSetItems('player', ['converter', 'beer', 'saw']);
      g._events = [];
      g._reload();
      g._flush();
      expect(g.items.player.filter((x) => x === 'converter').length).toBe(1);
    }
  });
  it('수갑 중에 탄이 다 떨어져 새로 장전하면 수갑이 풀림', () => {
    const g = new Game({ seed: 3 });
    g.cuff.dealer = 1;
    g._events = [];
    g._reload();
    const ev = g._flush();
    const i = ev.findIndex((e) => e.type === 'uncuffed' && e.side === 'dealer');
    expect(i).toBeGreaterThanOrEqual(0);
    expect(i).toBeLessThan(ev.findIndex((e) => e.type === 'reload'));
    expect(g.cuff.dealer).toBe(0);
  });
});

describe('62차 규칙', () => {
  it('아드레날린으로 변환기를 빼앗으면 내 아이템 하나를 바로 바꾼다 / 변환기는 변환기를 대상으로 못 씀', () => {
    const g = new Game({ seed: 3 });
    setup(g, {
      shells: ['live', 'blank'],
      playerItems: ['adrenaline', 'magnifier', 'converter'],
      dealerItems: ['converter'],
    });
    expect(g.stealableIndices('player', 0)).toEqual([0]);
    expect(g.convertibleIndices('player', 0)).toEqual([1]);
    expect(() => g.useItem('player', 0, { targetIndex: 0 })).toThrow();
    const ev = g.useItem('player', 0, { targetIndex: 0, convertIndex: 1 });
    const c = ev.find((e) => e.type === 'convert');
    expect(c.side).toBe('player');
    expect(c.slot).toBe(1);
    expect(g.items.dealer[0]).toBe(null);
    expect(g.items.player[2]).toBe('converter');
    // 바꿀 아이템이 없으면 변환기는 빼앗을 수 없다
    setup(g, { shells: ['live', 'blank'], playerItems: ['adrenaline', 'converter'], dealerItems: ['converter'] });
    expect(g.stealableIndices('player', 0)).toEqual([]);
  });

  it('대포폰 보급: 탄 3발 이상일 때만, 한 번에 하나까지 (갖고 있어도 나옴)', () => {
    for (let seed = 1; seed < 400; seed++) {
      const g = new Game({ seed });
      g.items.player = Array(8).fill(null);
      g.items.player[0] = 'phone';
      g.shells = [];
      g._reload();
      const r = g._flush().find((e) => e.type === 'reload');
      for (const side of ['player', 'dealer']) {
        const ids = r.itemsGiven[side].map((x) => x.id).concat(r.itemsLost[side]);
        const phones = ids.filter((x) => x === 'phone').length;
        expect(phones).toBeLessThanOrEqual(1);
        if (r.total < 3) expect(phones).toBe(0);
      }
    }
  });
});

describe('66차 규칙', () => {
  it('1라운드 보급에는 알약·변환기가 없다', () => {
    for (let seed = 1; seed < 400; seed++) {
      const g = new Game({ seed });
      g.round = 1;
      g.items.player = Array(8).fill(null);
      g.items.player[0] = 'beer';
      g.items.player[1] = 'saw';
      g._reload();
      const r = g._flush().find((e) => e.type === 'reload');
      for (const side of ['player', 'dealer']) {
        const ids = r.itemsGiven[side].map((x) => x.id).concat(r.itemsLost[side]);
        expect(ids).not.toContain('pill');
        expect(ids).not.toContain('converter');
      }
    }
  });
});

describe('70차 규칙', () => {
  it('1라운드 아이템은 탄 개수와 상관없이 무조건 2개', () => {
    for (let i = 0; i < 200; i++) {
      const v = (i * 0.618034) % 1;
      for (const total of [2, 3, 4, 5]) expect(itemsForLoad(1, total, () => v)).toBe(2);
    }
  });
});

describe('74차 규칙', () => {
  it('2라운드 6발은 기본 3개', () => {
    expect(itemsForLoad(2, 6, () => 0.5)).toBe(3);
  });
  it('딜러는 톱을 도박으로도 쓰고, 자른 뒤에는 절대 자기를 쏘지 않는다', () => {
    let sawUsed = 0;
    for (let seed = 0; seed < 300; seed++) {
      const g = new Game({ seed });
      g.debugSetItems('dealer', ['saw']);
      g.debugSetItems('player', []);
      g.turn = 'dealer';
      g.hp.player = 3;
      let r = seed;
      const rng = () => ((r = (r * 9301 + 49297) % 233280) / 233280);
      const p = liveProbability(g);
      const a = decideDealerAction(g, rng);
      if (a.kind === 'item') {
        sawUsed++;
        expect(p).toBeGreaterThanOrEqual(0.4);
        runDealerAction(g, a);
        const b = decideDealerAction(g, rng);
        expect(b).toEqual({ kind: 'shoot', target: 'opponent' });
      }
    }
    expect(sawUsed).toBeGreaterThan(0);
  });
  it('3발 장전이면 딜러 쪽에는 대포폰이 안 나온다', () => {
    for (let seed = 0; seed < 400; seed++) {
      const g = new Game({ seed });
      g.round = 2; // 2라운드 = 3~7발
      for (let k = 0; k < 6; k++) {
        g.items = { player: Array(MAX_ITEMS).fill(null), dealer: Array(MAX_ITEMS).fill(null) };
        g._reload();
        if (g.shells.length === 3) expect(g.items.dealer).not.toContain('phone');
      }
    }
  });
});

describe('80차 규칙', () => {
  const setup = (types) => {
    const g = new Game({ seed: 1 });
    g.shells = types.map((t, i) => ({ id: 900 + i, type: t, original: t, flipped: false }));
    g.tally = { live: types.filter((t) => t === 'live').length, blank: types.filter((t) => t === 'blank').length };
    g.debugSetItems('dealer', ['cuffs']);
    g.debugSetItems('player', []);
    g.turn = 'dealer';
    g.hp.player = 3;
    g.hp.dealer = 3;
    g.knowledge.dealer.set(900, types[0]); // 돋보기로 지금 탄을 봄
    return g;
  };
  it('실1·공1 남고 지금 탄을 알면 수갑을 쓰지 않는다 (공포탄이면 자기를, 실탄이면 상대를)', () => {
    expect(decideDealerAction(setup(['blank', 'live']))).toEqual({ kind: 'shoot', target: 'self' });
    expect(decideDealerAction(setup(['live', 'blank']))).toEqual({ kind: 'shoot', target: 'opponent' });
  });
  it('실탄 뒤에 탄이 더 남으면(실·실·공) 수갑은 여전히 쓸 수 있다', () => {
    const g = setup(['live', 'live', 'blank']);
    g.knowledge.dealer.set(901, 'live');
    expect(decideDealerAction(g, () => 0.9)).toEqual({ kind: 'item', index: 0 });
  });
});
