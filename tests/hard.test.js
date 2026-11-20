import { describe, it, expect } from 'vitest';
import { Game, HARD_CONFIG, MAX_ITEMS, itemsForLoad, livePrior } from '../src/engine/game.js';
import { decideHardAction, _test } from '../src/engine/hardAi.js';
import { createRng } from '../src/engine/rng.js';

const slots = (list = []) => {
  const a = Array(MAX_ITEMS).fill(null);
  list.forEach((id, i) => (a[i] = id));
  return a;
};
function setup(game, { shells, playerItems = [], dealerItems = [] }) {
  game.shells = shells.map((type, i) => ({ id: 2000 + i, type, original: type, flipped: false }));
  game.tally = { live: shells.filter((s) => s === 'live').length, blank: shells.filter((s) => s === 'blank').length };
  game.spent = { live: 0, blank: 0 };
  game.knowledge = { player: new Map(), dealer: new Map() };
  game.items = { player: slots(playerItems), dealer: slots(dealerItems) };
  game.turn = 'dealer';
  game.sawActive = false;
  game.cuff = { player: 0, dealer: 0 };
}

describe('하드모드 규칙', () => {
  it('라운드 4개, 라운드별 체력', () => {
    const g = new Game({ seed: 1, mode: 'hard' });
    expect(g.finalRound).toBe(4);
    expect(g.hp).toEqual({ player: 3, dealer: 3 });
    for (const [r, hp] of [[2, 4], [3, 6], [4, 6]]) {
      g.round = r;
      g.debugReload();
      expect(g.config.maxHp).toBe(HARD_CONFIG[r].maxHp);
      expect(hp).toBe(HARD_CONFIG[r].maxHp);
    }
  });

  it('일반 모드는 그대로 3라운드', () => {
    const g = new Game({ seed: 1 });
    expect(g.mode).toBe('normal');
    expect(g.finalRound).toBe(3);
  });

  it('4R: 아이템 4개 고정, 담배·알약 없음, 탄 6~8발, 총 개수 비공개', () => {
    for (let seed = 0; seed < 300; seed++) {
      const g = new Game({ seed, mode: 'hard' });
      g.round = 4;
      g.items = { player: slots(), dealer: slots() };
      const ev = g.debugReload();
      const re = ev.find((e) => e.type === 'reload');
      expect(re.hideTotal).toBe(true);
      expect(g.shells.length).toBeGreaterThanOrEqual(6);
      expect(g.shells.length).toBeLessThanOrEqual(8);
      expect(g.itemCount('player')).toBe(4);
      expect(g.itemCount('dealer')).toBe(4);
      for (const side of ['player', 'dealer']) {
        expect(g.items[side]).not.toContain('cigarette');
        expect(g.items[side]).not.toContain('pill');
      }
      const live = g.shells.filter((s) => s.type === 'live').length;
      expect(live).toBeGreaterThanOrEqual(1);
      expect(g.shells.length - live).toBeGreaterThanOrEqual(1);
    }
  });

  it('(86차) 4R: 실탄/공포탄은 비슷하게 (차이 최대 3, 한쪽으로 기울지 않음)', () => {
    let more = 0;
    let fewer = 0;
    for (let seed = 0; seed < 2000; seed++) {
      const g = new Game({ seed, mode: 'hard' });
      g.round = 4;
      g.debugReload();
      const live = g.shells.filter((s) => s.type === 'live').length;
      const blank = g.shells.length - live;
      expect(Math.abs(blank - live)).toBeLessThanOrEqual(3);
      if (blank > live) more++;
      else if (live > blank) fewer++;
    }
    expect(Math.abs(more - fewer)).toBeLessThan(200);
  });

  it('4R: 회복 불가 (늘 위기), 변환기가 담배·알약으로 바꾸지 않음', () => {
    const g = new Game({ seed: 3, mode: 'hard' });
    g.round = 4;
    g.debugReload();
    expect(g.isCrisis('player')).toBe(true);
    setup(g, { shells: ['live', 'blank', 'blank'], dealerItems: ['converter', 'saw'] });
    for (let i = 0; i < 200; i++) {
      g.items.dealer = slots(['converter', 'saw']);
      g.turn = 'dealer';
      g.useItem('dealer', 0, { targetIndex: 1 });
      expect(['cigarette', 'pill']).not.toContain(g.items.dealer[1]);
    }
  });

  it('3R 이상에서 지면 게임 오버, 하드 4R 이긴 뒤가 승리', () => {
    const g = new Game({ seed: 1, mode: 'hard' });
    g.round = 3;
    g.debugReload();
    g.hp.player = 1;
    setup(g, { shells: ['live', 'blank'] });
    g.turn = 'player';
    g.shoot('player', 'self');
    expect(g.phase).toBe('gameOver');

    const h = new Game({ seed: 1, mode: 'hard' });
    h.round = 3;
    h.debugReload();
    h.hp.dealer = 1;
    setup(h, { shells: ['live', 'blank'] });
    h.turn = 'player';
    h.shoot('player', 'opponent');
    expect(h.phase).toBe('roundOver'); // 3R 승리는 아직 승리가 아니다
    h.continueAfterRound();
    expect(h.round).toBe(4);
    h.hp.dealer = 1;
    setup(h, { shells: ['live', 'blank'] });
    h.turn = 'player';
    h.shoot('player', 'opponent');
    expect(h.phase).toBe('victory');
  });

  it('1·2R 지면 그 라운드부터 다시', () => {
    const g = new Game({ seed: 1, mode: 'hard' });
    g.round = 2;
    g.debugReload();
    g.hp.player = 1;
    setup(g, { shells: ['live', 'blank'] });
    g.turn = 'player';
    g.shoot('player', 'self');
    expect(g.phase).toBe('roundOver');
    g.continueAfterRound();
    expect(g.round).toBe(2);
  });

  it('아이템 개수: 1R 2 / 2R 3(±1) / 3R 4(±1, 최소 3) / 4R 4', () => {
    const rng = createRng(5);
    for (let i = 0; i < 200; i++) {
      expect(itemsForLoad(1, 5, rng, 'hard')).toBe(2);
      expect([2, 3, 4]).toContain(itemsForLoad(2, 6, rng, 'hard'));
      expect([3, 4, 5]).toContain(itemsForLoad(3, 7, rng, 'hard'));
      expect(itemsForLoad(4, 8, rng, 'hard')).toBe(4);
    }
  });

  it('저장하고 이어하기해도 하드모드가 유지된다', () => {
    const g = new Game({ seed: 7, mode: 'hard' });
    const snap = g.snapshot();
    const r = Game.restore(snap, { seed: 9 });
    expect(r.mode).toBe('hard');
    expect(r.finalRound).toBe(4);
  });

  it('livePrior: 3·4R 도 실탄/공포탄이 비슷하게 (6발 = 3:3 자주, 2:4·4:2 가끔, 1:5 없음)', () => {
    for (const r of [3, 4]) {
      const pr = livePrior(HARD_CONFIG[r], 6);
      expect(pr.map((x) => x.live).sort()).toEqual([2, 3, 4]);
      const w = (l) => pr.find((x) => x.live === l).w;
      expect(w(3)).toBeGreaterThan(w(2) + w(4));
    }
  });
});

describe('하드 딜러 AI', () => {
  it('실탄이 확실하면 상대를 쏘고, 공포탄이 확실하면 자기를 쏜다', async () => {
    const g = new Game({ seed: 1, mode: 'hard' });
    setup(g, { shells: ['live', 'blank', 'blank'] });
    g.knowledge.dealer.set(g.shells[0].id, 'live');
    expect((await decideHardAction(g, { seed: 1, maxWorlds: 40, budgetMs: 500 })).target).toBe('opponent');
    setup(g, { shells: ['blank', 'live', 'live'] });
    g.knowledge.dealer.set(g.shells[0].id, 'blank');
    expect((await decideHardAction(g, { seed: 1, maxWorlds: 40, budgetMs: 500 })).target).toBe('self');
  });

  it('실2 공0 이면 수갑을 써서 두 번 쏜다', async () => {
    const g = new Game({ seed: 1, mode: 'hard' });
    setup(g, { shells: ['live', 'live'], dealerItems: ['cuffs'] });
    g.hp = { player: 3, dealer: 3 };
    const a = await decideHardAction(g, { seed: 2, maxWorlds: 80, budgetMs: 800 });
    expect(a).toEqual({ kind: 'item', index: 0 });
  });

  it('실1 공1 이고 공포탄 위치를 알면 수갑을 쓰지 않는다', async () => {
    const g = new Game({ seed: 1, mode: 'hard' });
    setup(g, { shells: ['blank', 'live'], dealerItems: ['cuffs'] });
    g.knowledge.dealer.set(g.shells[0].id, 'blank');
    const a = await decideHardAction(g, { seed: 2, maxWorlds: 80, budgetMs: 800 });
    expect(a).toEqual({ kind: 'shoot', target: 'self' });
  });

  it('모르는 탄은 속이지 않는다 — 판 위의 진짜 탄 순서가 바뀌어도 같은 선택', async () => {
    const mk = (order) => {
      const g = new Game({ seed: 1, mode: 'hard' });
      setup(g, { shells: order });
      return g;
    };
    const a = await decideHardAction(mk(['live', 'blank', 'blank', 'blank']), { seed: 11, maxWorlds: 60, budgetMs: 800 });
    const b = await decideHardAction(mk(['blank', 'blank', 'blank', 'live']), { seed: 11, maxWorlds: 60, budgetMs: 800 });
    expect(a).toEqual(b);
  });

  it('진짜 판의 무작위 자리를 건드리지 않는다', async () => {
    const g = new Game({ seed: 4, mode: 'hard' });
    const before = g.rng.getState();
    await decideHardAction(g, { seed: 3, maxWorlds: 20, budgetMs: 300 });
    expect(g.rng.getState()).toBe(before);
  });

  it('4R(총 개수 비공개)에서도 끝까지 돈다 (한 판 전체를 딜러 AI 로)', async () => {
    const g = new Game({ seed: 21, mode: 'hard' });
    g.round = 4;
    g.debugReload();
    for (let i = 0; i < 80 && g.phase === 'playing'; i++) {
      const a = g.turn === 'dealer'
        ? await decideHardAction(g, { seed: i, maxWorlds: 24, budgetMs: 150, minWorlds: 8 })
        : _test.rolloutPolicy(g, 'player', createRng(i));
      if (a.kind === 'item') g.useItem(g.turn, a.index, { targetIndex: a.targetIndex, convertIndex: a.convertIndex });
      else g.shoot(g.turn, a.target);
    }
    expect(g.phase).not.toBe('playing');
  });
});
