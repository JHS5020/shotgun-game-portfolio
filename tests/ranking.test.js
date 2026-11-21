// (88차) 랭킹: 한 판 기록 집계·시간, 닉네임 검사, 복구 코드, 서버 SQL 과 비속어 목록 일치
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import { RunTracker, makeRecoveryCode, formatCode, cleanCode } from '../src/net/ranking.js';
import { BANNED_WORDS, nickError, isClean } from '../src/net/nickname.js';
import { Game } from '../src/engine/game.js';

describe('RunTracker', () => {
  it('조작이 시작되기 전에는 시간·집계가 안 쌓인다', () => {
    const r = new RunTracker();
    r.tick(5000);
    r.tally([{ type: 'shot', shooter: 'player', target: 'dealer' }]);
    expect(r.ms).toBe(0);
    expect(r.shots).toBe(0);
  });

  it('시작 뒤 시간이 쌓이고, 끝나면 멈춘다', () => {
    const r = new RunTracker();
    r.start('normal');
    r.tick(1000);
    r.tick(250);
    r.finish(3);
    r.tick(9999);
    expect(r.ms).toBe(1250);
    expect(r.hp).toBe(3);
  });

  it('쏜 횟수·나를 쏜 횟수·아이템·사망 수를 이벤트에서 센다', () => {
    const r = new RunTracker();
    r.start('hard');
    r.tally([
      { type: 'shot', shooter: 'player', target: 'dealer' },
      { type: 'shot', shooter: 'player', target: 'player' },
      { type: 'shot', shooter: 'dealer', target: 'dealer' }, // 딜러가 자기를 쏜 건 내 "나 쏘기"가 아니다
      { type: 'itemUsed', side: 'player', item: 'saw' },
      { type: 'itemUsed', side: 'dealer', item: 'saw' },
      { type: 'roundEnd', result: 'lose' },
      { type: 'roundEnd', result: 'win' },
    ]);
    expect(r.shots).toBe(3);
    expect(r.selfShots).toBe(1);
    expect(r.items).toBe(1);
    expect(r.deaths).toBe(1);
    expect(r.mode).toBe('hard');
  });

  it('배속을 올리면 기록 시간도 그만큼 빨리 흐른다', () => {
    const r = new RunTracker();
    r.start('normal');
    r.tick(1000, 1);
    r.tick(1000, 2); // 2배속: 실제 1초 = 기록 2초
    r.tick(1000, 1.5);
    r.tick(1000, 0.5);
    expect(r.ms).toBe(1000 + 2000 + 1500 + 500);
  });

  it('저장했다 복원하면(이어하기) 값이 이어진다', () => {
    const a = new RunTracker();
    a.start('normal');
    a.id = 'abc';
    a.tick(4000);
    a.deaths = 2;
    const b = new RunTracker();
    b.restore(JSON.parse(JSON.stringify(a.serialize())));
    expect(b.id).toBe('abc');
    expect(b.ms).toBe(4000);
    expect(b.deaths).toBe(2);
    expect(b.active).toBe(true);
  });

  it('서버로 보낼 값의 모양', () => {
    const r = new RunTracker();
    r.start('normal');
    r.id = 'run-1';
    r.tick(123456.7);
    r.finish(0); // 체력 0 이라도 서버 범위(1~6)에 맞게 최소 1
    const p = r.payload();
    expect(p.p_run).toBe('run-1');
    expect(p.p_time_ms).toBe(123457);
    expect(p.p_hp).toBe(1);
  });

  it('실제 엔진 한 판을 돌려도 집계가 이벤트와 맞는다', () => {
    const g = new Game({ seed: 7, mode: 'normal' });
    const r = new RunTracker();
    r.start('normal');
    let shots = 0;
    for (let i = 0; i < 400 && g.phase === 'playing'; i++) {
      if (g.turn !== 'player') {
        // 딜러 차례는 아무 쪽이나 쏜다 (집계 일치만 확인)
        const ev = g.shoot('dealer', 'opponent');
        shots += ev.filter((e) => e.type === 'shot').length;
        r.tally(ev);
        continue;
      }
      const ev = g.shoot('player', 'opponent');
      shots += ev.filter((e) => e.type === 'shot').length;
      r.tally(ev);
    }
    expect(r.shots).toBe(shots);
  });
});

describe('닉네임 검사', () => {
  it('길이·글자 종류', () => {
    expect(nickError('a')).toBe('nick_length');
    expect(nickError('열한글자열한글자열한글')).toBe('nick_length');
    expect(nickError('a b')).toBe('nick_chars');
    expect(nickError('a.b')).toBe('nick_chars');
    expect(nickError('철수_01')).toBe(null);
    expect(nickError('Dealer')).toBe(null);
  });

  it('비속어는 숫자·기호·띄어쓰기로 돌려 써도 걸러낸다', () => {
    for (const bad of ['시발', '시1발', '씨_발', 'f_u_c_k', 'FUCK', 'sh1t', 'ㅅㅂ', '개새끼야', 'admin', '관리자123']) {
      expect(isClean(bad), bad).toBe(false);
    }
    for (const ok of ['철수', 'grape', 'Shotgun7', '도박왕', '럭키7', 'class']) {
      expect(isClean(ok), ok).toBe(true);
    }
  });

  it('비속어 목록이 서버(schema.sql)와 같다', () => {
    const sql = fs.readFileSync(new URL('../supabase/schema.sql', import.meta.url), 'utf8');
    const block = sql.slice(sql.indexOf('insert into public.banned_words'), sql.indexOf('on conflict (word) do nothing', sql.indexOf('insert into public.banned_words')));
    const inSql = [...block.matchAll(/\('([^']+)'\)/g)].map((m) => m[1]).sort();
    expect(inSql).toEqual([...BANNED_WORDS].sort());
  });
});

describe('복구 코드', () => {
  it('12글자, 헷갈리는 글자(I L O 0 1) 없음, 매번 다름', () => {
    const seen = new Set();
    for (let i = 0; i < 200; i++) {
      const c = makeRecoveryCode();
      expect(c).toMatch(/^[A-HJKMNP-Z2-9]{12}$/);
      seen.add(c);
    }
    expect(seen.size).toBe(200);
  });
  it('표시 형식과 입력 정리', () => {
    expect(formatCode('ABCDEFGHJKMN')).toBe('ABCD-EFGH-JKMN');
    expect(cleanCode('abcd-efgh jkmn')).toBe('ABCDEFGHJKMN');
  });
});
