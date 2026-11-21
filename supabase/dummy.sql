-- ============================================================
-- 더미(가짜) 데이터 — 순위표가 채워진 모습을 미리 보고 싶을 때
-- 사용법: Supabase → SQL Editor → New query → 붙여넣고 Run  (여러 번 실행해도 같은 더미는 중복되지 않음)
-- 지우기: 맨 아래 "더미 지우기" 한 줄만 따로 실행.  진짜 플레이어 기록은 건드리지 않는다.
-- 더미는 secret_hash 가 'dummy_' 로 시작해서 구분한다.
-- (SQL Editor 는 운영자 권한이라 게임의 서버 검증을 거치지 않고 표에 직접 넣을 수 있다)
-- ============================================================

-- 1) 더미 플레이어 25명
insert into public.players (nickname, nickname_key, secret_hash, recovery_hash)
select n, lower(n), 'dummy_' || i, 'dummy_r_' || i
from (
  select i, (array['도박왕','럭키7','딜러킬러','샷건맨','밤의제왕','아드레날린','쫄보','한방','베테랑','초보자',
                   '총잡이','악마의손','천사','검은고양이','행운아','지하의왕','룰렛장인','침착맨','광대','살아남은자',
                   '붉은장갑','맥주러버','톱질왕','돋보기','알약왕'])[i] as n
  from generate_series(1, 25) as i
) t
on conflict do nothing;

-- 2) 일반 모드는 전원, 하드 모드는 절반만 클리어 기록을 만든다
insert into public.records (player_id, mode, wins, total_deaths,
    best_time_ms, best_time_deaths, best_time_shots, best_time_self, best_time_items, best_time_hp, best_time_at,
    min_deaths, min_deaths_time_ms, min_deaths_at, version)
select id, mode, wins, total_deaths,
       tm, dth, shots, selfs, items, hp, at,
       greatest(0, dth - floor(random() * 2)::int), tm + floor(random() * 60000)::int, at, 'dummy'
from (
  select p.id, m.mode,
         1 + floor(random() * 30)::int                                                    as wins,
         floor(random() * 40)::int                                                        as total_deaths,
         (case when m.mode = 'hard' then 100000 else 70000 end + floor(random() * 500000))::int as tm,
         floor(random() * 4)::int                                                         as dth,
         12 + floor(random() * 20)::int                                                   as shots,
         floor(random() * 5)::int                                                         as selfs,
         floor(random() * 15)::int                                                        as items,
         1 + floor(random() * 6)::int                                                     as hp,
         now() - random() * interval '30 days'                                            as at
  from public.players p
  cross join (values ('normal'), ('hard')) as m(mode)
  where p.secret_hash like 'dummy\_%' and (m.mode = 'normal' or p.id % 2 = 0)
) x
on conflict do nothing;

-- ───────── 더미 지우기 (기록도 같이 지워진다) ─────────
-- delete from public.players where secret_hash like 'dummy\_%';
