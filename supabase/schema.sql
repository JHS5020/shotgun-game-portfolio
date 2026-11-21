-- ============================================================
-- 샷건 게임 랭킹 DB (Supabase / PostgreSQL)
-- 사용법: Supabase 대시보드 → SQL Editor → New query → 이 파일 전체를 붙여넣고 [Run]
-- 여러 번 실행해도 안전합니다 (이미 있는 것은 건드리지 않거나 덮어씀).
--
-- 보안 원칙
--  · 테이블은 아무도(공개 키로는) 직접 읽거나 쓰지 못한다 (RLS 켬 + 권한 회수).
--  · 게임은 아래 "함수(RPC)"만 부를 수 있고, 모든 검증·+1·순위 계산은 함수 안에서 서버가 한다.
--  · 기기 비밀값(secret)·복구 코드는 해시(SHA-256)만 저장한다.
-- ============================================================

-- ───────── 테이블 ─────────
create table if not exists public.players (
  id             bigint generated always as identity primary key,
  nickname       text        not null,
  nickname_key   text        not null unique,   -- 소문자로 바꾼 닉네임 (중복 검사용)
  secret_hash    text        not null unique,   -- 이 기기의 비밀값 해시
  recovery_hash  text        not null unique,   -- 복구 코드 해시
  hidden         boolean     not null default false, -- true 면 순위표에서 숨김 (운영자가 직접 바꿈)
  created_at     timestamptz not null default now(),
  nick_changed_at timestamptz,
  last_win_at    timestamptz
);

-- 한 판의 "시작" 기록. 서버 시계로 찍힌 시작 시각이 가짜 기록을 걸러내는 기준이다.
create table if not exists public.runs (
  id          uuid        primary key default gen_random_uuid(),
  device_hash text        not null,
  mode        text        not null check (mode in ('normal', 'hard')),
  started_at  timestamptz not null default now()
);
create index if not exists runs_device_idx on public.runs (device_hash);

create table if not exists public.records (
  player_id          bigint not null references public.players (id) on delete cascade,
  mode               text   not null check (mode in ('normal', 'hard')),
  wins               int    not null default 0,
  total_deaths       int    not null default 0,
  -- 가장 빠른 클리어
  best_time_ms       int,
  best_time_deaths   int,
  best_time_shots    int,
  best_time_self     int,
  best_time_items    int,
  best_time_hp       int,
  best_time_at       timestamptz,
  -- 사망이 가장 적은 클리어 (같으면 더 빠른 쪽)
  min_deaths         int,
  min_deaths_time_ms int,
  min_deaths_at      timestamptz,
  version            text,
  primary key (player_id, mode)
);

create table if not exists public.reports (
  reporter_hash text        not null,
  target_id     bigint      not null references public.players (id) on delete cascade,
  created_at    timestamptz not null default now(),
  primary key (reporter_hash, target_id)
);

create table if not exists public.bug_reports (
  id          bigint generated always as identity primary key,
  created_at  timestamptz not null default now(),
  device_hash text        not null,
  nickname    text,
  message     text        not null,
  info        jsonb
);

create table if not exists public.banned_words (word text primary key);

-- 서버 검증에 쓰는 숫자. 코드를 안 고치고 Table Editor 에서 바로 조정할 수 있다.
create table if not exists public.config (key text primary key, num int not null);
insert into public.config (key, num) values
  ('floor_normal_ms', 60000),   -- 일반 모드 클리어 시간의 절대 하한
  ('floor_hard_ms',   80000),   -- 하드 모드
  ('per_shot_ms',      2500),   -- 총 쏜 횟수 1번당 최소 연출 시간
  ('per_round_ms',     5000),   -- 라운드 1개당 최소 전환 시간
  ('min_shots_normal',    7),   -- 일반 클리어에 필요한 최소 발사 수 (체력 3·4·6 을 톱으로 깎는 경우)
  ('min_shots_hard',     10),   -- 하드 (3·4·6·6)
  ('slack_ms',         3000),   -- 서버가 잰 시간보다 이만큼까지는 더 길게 보고해도 인정(네트워크 지연)
  ('nick_cooldown_days',  7)    -- 닉네임 변경 간격
on conflict (key) do nothing;

-- ───────── 비속어·사칭 단어 (소문자·공백 없이). 코드의 src/net/nickname.js 목록과 같아야 한다 ─────────
insert into public.banned_words (word) values
  ('시발'),('씨발'),('씨빨'),('시빨'),('쉬발'),('ㅅㅂ'),('ㅆㅂ'),('시팔'),('씨팔'),
  ('병신'),('ㅂㅅ'),('븅신'),('지랄'),('ㅈㄹ'),
  ('개새끼'),('개새키'),('개색기'),('개색끼'),('좆'),('조까'),('존나'),
  ('니미'),('느금'),('느검'),('엠창'),('앰창'),('애미'),
  ('창녀'),('창년'),('보지'),('자지'),('섹스'),('야동'),('강간'),('씹'),
  ('염병'),('옘병'),('개년'),('김치녀'),('한남충'),('맘충'),('틀딱'),('일베'),
  ('관리자'),('운영자'),('운영진'),('개발자'),
  ('fuck'),('shit'),('bitch'),('bastard'),('cunt'),('nigger'),('nigga'),('faggot'),('retard'),
  ('whore'),('slut'),('pussy'),('porn'),('rapist'),('nazi'),('hitler'),('asshole'),('dickhead'),('admin')
on conflict (word) do nothing;

-- ───────── 권한: 테이블은 잠근다 ─────────
alter table public.players      enable row level security;
alter table public.runs         enable row level security;
alter table public.records      enable row level security;
alter table public.reports      enable row level security;
alter table public.bug_reports  enable row level security;
alter table public.banned_words enable row level security;
alter table public.config       enable row level security;
revoke all on all tables in schema public from anon, authenticated;

-- ───────── 도우미 함수 (밖에서 못 부름) ─────────
create or replace function public.hash_text(t text) returns text
language sql immutable as $$ select encode(sha256(convert_to(t, 'utf8')), 'hex') $$;

create or replace function public.cfg(k text) returns int
language sql stable security definer set search_path = public as $$ select num from public.config where key = k $$;

-- 비속어 검사용: 특수문자·공백·숫자를 지우거나(b), 숫자를 비슷한 글자로 바꾼(a) 뒤 한글·영문만 남긴다
create or replace function public.nick_norm_a(t text) returns text
language sql immutable as $$
  select regexp_replace(translate(lower(t), '0134578@$!', 'oieastbasi'), '[^가-힣ㄱ-ㅎa-z]', '', 'g')
$$;
create or replace function public.nick_norm_b(t text) returns text
language sql immutable as $$ select regexp_replace(lower(t), '[^가-힣ㄱ-ㅎa-z]', '', 'g') $$;

create or replace function public.nick_clean(t text) returns boolean
language sql stable security definer set search_path = public as $$
  select not exists (
    select 1 from public.banned_words w
    where position(w.word in public.nick_norm_a(t)) > 0 or position(w.word in public.nick_norm_b(t)) > 0
  )
$$;

create or replace function public.nick_error(t text) returns text
language sql stable security definer set search_path = public as $$
  select case
    when t is null or char_length(t) < 2 or char_length(t) > 10 then 'nick_length'
    when t !~ '^[가-힣A-Za-z0-9_]+$' then 'nick_chars'
    when not public.nick_clean(t) then 'nick_bad'
    else null
  end
$$;

create or replace function public.norm_code(c text) returns text
language sql immutable as $$ select upper(regexp_replace(coalesce(c, ''), '[^A-Za-z0-9]', '', 'g')) $$;

create or replace function public.secret_ok(s text) returns boolean
language sql immutable as $$ select s is not null and length(s) between 32 and 128 $$;

-- ───────── 게임이 부르는 함수 (RPC) ─────────

-- 내 정보
create or replace function public.get_me(p_secret text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare pl public.players;
begin
  if not public.secret_ok(p_secret) then return jsonb_build_object('ok', false, 'error', 'bad_secret'); end if;
  select * into pl from public.players where secret_hash = public.hash_text(p_secret);
  if not found then return jsonb_build_object('ok', true, 'has', false); end if;
  return jsonb_build_object('ok', true, 'has', true, 'id', pl.id, 'nickname', pl.nickname,
    'change_after', pl.nick_changed_at + make_interval(days => public.cfg('nick_cooldown_days')));
end $$;

-- 닉네임 만들기 (+ 복구 코드 등록). 복구 코드는 게임이 만들어 보내고, 서버는 해시만 저장한다.
create or replace function public.create_player(p_secret text, p_nickname text, p_recovery text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare dh text; code text; err text; pl public.players;
begin
  if not public.secret_ok(p_secret) then return jsonb_build_object('ok', false, 'error', 'bad_secret'); end if;
  p_nickname := btrim(p_nickname);
  err := public.nick_error(p_nickname);
  if err is not null then return jsonb_build_object('ok', false, 'error', err); end if;
  code := public.norm_code(p_recovery);
  if length(code) <> 12 then return jsonb_build_object('ok', false, 'error', 'bad_recovery'); end if;
  dh := public.hash_text(p_secret);
  select * into pl from public.players where secret_hash = dh;
  if found then return jsonb_build_object('ok', false, 'error', 'already', 'nickname', pl.nickname); end if;
  begin
    insert into public.players (nickname, nickname_key, secret_hash, recovery_hash)
    values (p_nickname, lower(p_nickname), dh, public.hash_text('r:' || code))
    returning * into pl;
  exception when unique_violation then
    return jsonb_build_object('ok', false, 'error', 'nick_taken');
  end;
  return jsonb_build_object('ok', true, 'id', pl.id, 'nickname', pl.nickname);
end $$;

-- 복구 코드로 계정을 이 기기로 옮긴다
create or replace function public.recover_player(p_secret text, p_recovery text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare dh text; code text; pl public.players;
begin
  if not public.secret_ok(p_secret) then return jsonb_build_object('ok', false, 'error', 'bad_secret'); end if;
  code := public.norm_code(p_recovery);
  if length(code) <> 12 then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  select * into pl from public.players where recovery_hash = public.hash_text('r:' || code);
  if not found then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  dh := public.hash_text(p_secret);
  -- 이 기기가 이미 다른 닉네임에 묶여 있었다면 그쪽 연결만 끊는다 (그 닉네임도 자기 복구 코드로 되찾을 수 있음)
  update public.players set secret_hash = public.hash_text(gen_random_uuid()::text) where secret_hash = dh and id <> pl.id;
  update public.players set secret_hash = dh where id = pl.id;
  return jsonb_build_object('ok', true, 'id', pl.id, 'nickname', pl.nickname);
end $$;

-- 닉네임 바꾸기 (기록은 계정에 붙어 있으므로 이름만 바뀐다)
create or replace function public.change_nickname(p_secret text, p_nickname text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare pl public.players; err text; wait interval;
begin
  if not public.secret_ok(p_secret) then return jsonb_build_object('ok', false, 'error', 'bad_secret'); end if;
  select * into pl from public.players where secret_hash = public.hash_text(p_secret);
  if not found then return jsonb_build_object('ok', false, 'error', 'no_player'); end if;
  p_nickname := btrim(p_nickname);
  err := public.nick_error(p_nickname);
  if err is not null then return jsonb_build_object('ok', false, 'error', err); end if;
  if pl.nick_changed_at is not null then
    wait := pl.nick_changed_at + make_interval(days => public.cfg('nick_cooldown_days')) - now();
    if wait > interval '0' then
      return jsonb_build_object('ok', false, 'error', 'cooldown', 'seconds', ceil(extract(epoch from wait)));
    end if;
  end if;
  begin
    update public.players set nickname = p_nickname, nickname_key = lower(p_nickname), nick_changed_at = now() where id = pl.id;
  exception when unique_violation then
    return jsonb_build_object('ok', false, 'error', 'nick_taken');
  end;
  return jsonb_build_object('ok', true, 'nickname', p_nickname);
end $$;

-- 한 판 시작 (내가 처음 조작할 수 있게 된 순간). 서버 시계로 시작 시각이 찍힌다.
create or replace function public.run_start(p_secret text, p_mode text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare dh text; rid uuid; n int;
begin
  if not public.secret_ok(p_secret) then return jsonb_build_object('ok', false, 'error', 'bad_secret'); end if;
  if p_mode not in ('normal', 'hard') then return jsonb_build_object('ok', false, 'error', 'bad_mode'); end if;
  dh := public.hash_text(p_secret);
  delete from public.runs where device_hash = dh and started_at < now() - interval '2 days';
  select count(*) into n from public.runs where device_hash = dh and started_at > now() - interval '1 hour';
  if n >= 30 then return jsonb_build_object('ok', false, 'error', 'too_many'); end if;
  insert into public.runs (device_hash, mode) values (dh, p_mode) returning id into rid;
  return jsonb_build_object('ok', true, 'run', rid);
end $$;

-- 승리 기록 제출. 서버가 전부 검증하고, 통과하면 서버가 직접 +1 한다 (클라이언트가 총합을 보내지 않음).
create or replace function public.submit_win(
  p_secret text, p_run uuid, p_time_ms int, p_deaths int, p_shots int, p_self int, p_items int, p_hp int, p_version text
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  dh text; pl public.players; rn public.runs; rc public.records;
  rounds int; min_shots int; min_ms int; elapsed_ms bigint;
  new_time boolean := false; new_deaths boolean := false; rk int; ver text;
begin
  if not public.secret_ok(p_secret) then return jsonb_build_object('ok', false, 'error', 'bad_secret'); end if;
  dh := public.hash_text(p_secret);
  select * into pl from public.players where secret_hash = dh;
  if not found then return jsonb_build_object('ok', false, 'error', 'no_player'); end if;
  select * into rn from public.runs where id = p_run and device_hash = dh for update;
  if not found then return jsonb_build_object('ok', false, 'error', 'no_run'); end if;

  -- 값 범위 (말이 안 되는 값은 판 전체를 거부한다)
  if p_time_ms is null or p_deaths is null or p_shots is null or p_self is null or p_items is null or p_hp is null then
    return jsonb_build_object('ok', false, 'error', 'bad_value');
  end if;
  if p_time_ms < 1 or p_time_ms > 86400000 or p_deaths < 0 or p_deaths > 500 or p_shots < 0 or p_shots > 2000
     or p_self < 0 or p_self > p_shots or p_items < 0 or p_items > 2000 or p_hp < 1 or p_hp > 6 then
    return jsonb_build_object('ok', false, 'error', 'bad_value');
  end if;

  rounds := case when rn.mode = 'hard' then 4 else 3 end;
  min_shots := case when rn.mode = 'hard' then public.cfg('min_shots_hard') else public.cfg('min_shots_normal') end;
  if p_shots < min_shots then return jsonb_build_object('ok', false, 'error', 'too_few_shots'); end if;

  -- 이론상 최소 시간: 절대 하한 vs (쏜 횟수 × 한 발 연출 + 라운드 전환)
  min_ms := greatest(
    case when rn.mode = 'hard' then public.cfg('floor_hard_ms') else public.cfg('floor_normal_ms') end,
    p_shots * public.cfg('per_shot_ms') + rounds * public.cfg('per_round_ms')
  );
  if p_time_ms < min_ms then return jsonb_build_object('ok', false, 'error', 'too_fast'); end if;

  -- 서버가 잰 경과 시간보다 길게 보고할 수 없다 (= 보고한 시간만큼은 실제로 기다렸어야 한다)
  elapsed_ms := floor(extract(epoch from (now() - rn.started_at)) * 1000);
  if p_time_ms > elapsed_ms + public.cfg('slack_ms') then return jsonb_build_object('ok', false, 'error', 'time_mismatch'); end if;

  -- 이전 승리 이후에 시작한 판이어야 한다 (여러 판을 동시에 열어 놓고 한꺼번에 제출하는 것 방지)
  if pl.last_win_at is not null and rn.started_at <= pl.last_win_at then
    return jsonb_build_object('ok', false, 'error', 'overlap');
  end if;

  ver := left(coalesce(p_version, ''), 40);
  delete from public.runs where id = rn.id; -- 한 판은 한 번만 인정
  update public.players set last_win_at = now() where id = pl.id;

  select * into rc from public.records where player_id = pl.id and mode = rn.mode;
  if not found then
    insert into public.records (player_id, mode, wins, total_deaths,
        best_time_ms, best_time_deaths, best_time_shots, best_time_self, best_time_items, best_time_hp, best_time_at,
        min_deaths, min_deaths_time_ms, min_deaths_at, version)
    values (pl.id, rn.mode, 1, p_deaths,
        p_time_ms, p_deaths, p_shots, p_self, p_items, p_hp, now(),
        p_deaths, p_time_ms, now(), ver);
    new_time := true; new_deaths := true;
  else
    new_time := p_time_ms < rc.best_time_ms;
    new_deaths := p_deaths < rc.min_deaths or (p_deaths = rc.min_deaths and p_time_ms < rc.min_deaths_time_ms);
    update public.records set
      wins = wins + 1,
      total_deaths = total_deaths + p_deaths,
      best_time_ms     = case when new_time then p_time_ms else best_time_ms end,
      best_time_deaths = case when new_time then p_deaths  else best_time_deaths end,
      best_time_shots  = case when new_time then p_shots   else best_time_shots end,
      best_time_self   = case when new_time then p_self    else best_time_self end,
      best_time_items  = case when new_time then p_items   else best_time_items end,
      best_time_hp     = case when new_time then p_hp      else best_time_hp end,
      best_time_at     = case when new_time then now()     else best_time_at end,
      min_deaths         = case when new_deaths then p_deaths  else min_deaths end,
      min_deaths_time_ms = case when new_deaths then p_time_ms else min_deaths_time_ms end,
      min_deaths_at      = case when new_deaths then now()     else min_deaths_at end,
      version = ver
    where player_id = pl.id and mode = rn.mode
    returning * into rc;
  end if;
  select * into rc from public.records where player_id = pl.id and mode = rn.mode;

  select count(*) + 1 into rk from public.records r join public.players p on p.id = r.player_id
   where r.mode = rn.mode and not p.hidden and r.best_time_ms < rc.best_time_ms;

  return jsonb_build_object('ok', true, 'mode', rn.mode, 'new_best_time', new_time, 'new_min_deaths', new_deaths,
    'rank_time', rk, 'wins', rc.wins, 'best_time_ms', rc.best_time_ms, 'min_deaths', rc.min_deaths);
end $$;

-- 순위표 (+ 내 줄). p_sort = 'time'(빠른 순) | 'deaths'(사망 적은 순)
create or replace function public.get_leaderboard(p_mode text, p_sort text, p_limit int, p_secret text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare my_id bigint; lim int; res jsonb;
begin
  if p_mode not in ('normal', 'hard') then return jsonb_build_object('ok', false, 'error', 'bad_mode'); end if;
  lim := greatest(1, least(coalesce(p_limit, 50), 100));
  if public.secret_ok(p_secret) then
    select id into my_id from public.players where secret_hash = public.hash_text(p_secret);
  end if;
  with ranked as (
    select p.id as pid, p.nickname, r.*,
      row_number() over (
        order by (case when p_sort = 'deaths' then r.min_deaths else r.best_time_ms end),
                 (case when p_sort = 'deaths' then r.min_deaths_time_ms else 0 end),
                 p.id
      ) as rn
    from public.records r join public.players p on p.id = r.player_id
    where r.mode = p_mode and not p.hidden and r.best_time_ms is not null
  ), rows_j as (
    select x.rn, x.pid, jsonb_build_object(
      'rank', x.rn::int, 'id', x.pid, 'nick', x.nickname,
      'time_ms', x.best_time_ms, 'deaths', x.best_time_deaths, 'hp', x.best_time_hp, 'shots', x.best_time_shots,
      'self', x.best_time_self, 'items', x.best_time_items,
      'min_deaths', x.min_deaths, 'min_deaths_time_ms', x.min_deaths_time_ms,
      'wins', x.wins, 'total_deaths', x.total_deaths, 'at', x.best_time_at,
      'me', coalesce(x.pid = my_id, false)) as j
    from ranked x
  )
  select jsonb_build_object(
    'ok', true,
    'total', (select count(*) from rows_j),
    'rows', coalesce((select jsonb_agg(j order by rn) from rows_j where rn <= lim), '[]'::jsonb),
    'me', (select j from rows_j where pid = my_id)
  ) into res;
  return res;
end $$;

-- 닉네임 신고
create or replace function public.report_player(p_secret text, p_target bigint) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if not public.secret_ok(p_secret) then return jsonb_build_object('ok', false, 'error', 'bad_secret'); end if;
  if not exists (select 1 from public.players where id = p_target) then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  insert into public.reports (reporter_hash, target_id) values (public.hash_text(p_secret), p_target) on conflict do nothing;
  return jsonb_build_object('ok', true);
end $$;

-- 버그 신고 (글 + 자동 수집 정보). 한 기기당 1시간에 5건까지
create or replace function public.submit_bug_report(p_secret text, p_message text, p_info jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare dh text; n int; nick text;
begin
  if not public.secret_ok(p_secret) then return jsonb_build_object('ok', false, 'error', 'bad_secret'); end if;
  p_message := btrim(coalesce(p_message, ''));
  if char_length(p_message) < 5 or char_length(p_message) > 1000 then return jsonb_build_object('ok', false, 'error', 'bad_length'); end if;
  if p_info is not null and length(p_info::text) > 6000 then p_info := null; end if;
  dh := public.hash_text(p_secret);
  select count(*) into n from public.bug_reports where device_hash = dh and created_at > now() - interval '1 hour';
  if n >= 5 then return jsonb_build_object('ok', false, 'error', 'too_many'); end if;
  select nickname into nick from public.players where secret_hash = dh;
  insert into public.bug_reports (device_hash, nickname, message, info) values (dh, nick, p_message, p_info);
  return jsonb_build_object('ok', true);
end $$;

-- ───────── 함수 권한: 게임이 부르는 것만 공개 키(anon)에 열어 준다 ─────────
revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on function public.get_me(text)                                          to anon;
grant execute on function public.create_player(text, text, text)                       to anon;
grant execute on function public.recover_player(text, text)                            to anon;
grant execute on function public.change_nickname(text, text)                           to anon;
grant execute on function public.run_start(text, text)                                 to anon;
grant execute on function public.submit_win(text, uuid, int, int, int, int, int, int, text) to anon;
grant execute on function public.get_leaderboard(text, text, int, text)                to anon;
grant execute on function public.report_player(text, bigint)                           to anon;
grant execute on function public.submit_bug_report(text, text, jsonb)                  to anon;

-- ============================================================
-- 운영자용 메모 (SQL Editor 에서 직접 실행. 게임은 못 함)
--   신고 많이 받은 닉네임:  select target_id, count(*) from reports group by 1 order by 2 desc;
--   닉네임 숨기기:          update players set hidden = true where id = 123;
--   버그 신고 보기:         select created_at, nickname, message, info from bug_reports order by id desc;
--   테스트 기록 지우기:     delete from players where nickname like 'zz\_test%';
--   최소 시간 조정:         update config set num = 70000 where key = 'floor_normal_ms';
-- ============================================================
