// (88차) 랭킹 — 서버(Supabase) 연결, 이 기기의 비밀값(기기 ID), 한 판의 기록(RunTracker).
// 원칙: 게임은 "이번 판 결과"만 보내고, 검증·+1·순위 계산은 모두 서버 함수가 한다 (supabase/schema.sql).
import { SUPABASE_URL, SUPABASE_KEY, BUILD } from './config.js';
import { nickError } from './nickname.js';

const LS_SECRET = 'rk_secret1';
const LS_NICK = 'rk_nick1';
const LS_CODE = 'rk_code1';
const LS_PENDING = 'rk_pending1';

const lsGet = (k) => {
  try {
    return localStorage.getItem(k);
  } catch {
    return null;
  }
};
const lsSet = (k, v) => {
  try {
    localStorage.setItem(k, v);
  } catch {}
};
const lsDel = (k) => {
  try {
    localStorage.removeItem(k);
  } catch {}
};

function randBytes(n) {
  const a = new Uint8Array(n);
  crypto.getRandomValues(a);
  return a;
}
const randHex = (n) => [...randBytes(n)].map((b) => b.toString(16).padStart(2, '0')).join('');

// 복구 코드: 헷갈리는 글자(I·L·O·0·1) 뺀 31글자 중 12개 (약 59비트). 화면에는 XXXX-XXXX-XXXX
const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export function makeRecoveryCode() {
  let out = '';
  while (out.length < 12) {
    for (const b of randBytes(24)) {
      if (b < 248 && out.length < 12) out += CODE_ALPHABET[b % 31]; // 248 = 31×8 (치우침 없이 고르기)
    }
  }
  return out;
}
export const formatCode = (c) => String(c).replace(/(.{4})(?=.)/g, '$1-');
export const cleanCode = (c) => String(c ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');

// ───────── 이 기기의 비밀값: localStorage + IndexedDB 두 곳에 (한쪽이 지워져도 다른 쪽에서 되살림) ─────────
function idbOpen() {
  return new Promise((res, rej) => {
    const r = indexedDB.open('shotgun-rk', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('kv');
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
async function idbGet(k) {
  const db = await idbOpen();
  return new Promise((res, rej) => {
    const q = db.transaction('kv').objectStore('kv').get(k);
    q.onsuccess = () => res(q.result);
    q.onerror = () => rej(q.error);
  });
}
async function idbPut(k, v) {
  const db = await idbOpen();
  return new Promise((res, rej) => {
    const tx = db.transaction('kv', 'readwrite');
    tx.objectStore('kv').put(v, k);
    tx.oncomplete = () => res();
    tx.onerror = () => rej(tx.error);
  });
}

// ───────── 서버 부르기 ─────────
async function rpc(name, args, timeoutMs = 9000) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${name}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', apikey: SUPABASE_KEY },
      body: JSON.stringify(args),
      signal: ctl.signal,
    });
    if (!res.ok) return { ok: false, error: `http_${res.status}` };
    return await res.json();
  } catch {
    return { ok: false, error: 'network' };
  } finally {
    clearTimeout(t);
  }
}

// ───────── 한 판의 기록 ─────────
// 시계는 "딜러를 마주하고 장전까지 끝난 뒤 처음 내가 조작할 수 있을 때"부터 흐른다. 화면이 숨겨진 시간·일시정지는 뺀다.
export class RunTracker {
  constructor() {
    this.reset();
  }
  reset() {
    this.active = false; // 시계가 흐르는 중 (조작이 시작된 뒤)
    this.finished = false;
    this.eligible = true; // 개발자 모드 등은 false → 기록 안 보냄
    this.id = null; // 서버가 준 판 번호 (없으면 이번 판은 등록 불가)
    this.mode = 'normal';
    this.ms = 0;
    this.deaths = 0;
    this.shots = 0;
    this.selfShots = 0;
    this.items = 0;
    this.hp = 0;
  }
  start(mode) {
    this.active = true;
    this.finished = false;
    this.mode = mode === 'hard' ? 'hard' : 'normal';
  }
  tick(dtMs) {
    if (this.active && !this.finished && dtMs > 0) this.ms += dtMs;
  }
  /** 엔진 이벤트에서 센다 (행동 결과가 정해진 순간 = 연출 시작 전에 호출) */
  tally(events) {
    if (!this.active || this.finished) return;
    for (const e of events) {
      if (e.type === 'shot') {
        this.shots++;
        if (e.shooter === 'player' && e.target === 'player') this.selfShots++;
      } else if (e.type === 'itemUsed' && e.side === 'player') this.items++;
      else if (e.type === 'roundEnd' && e.result === 'lose') this.deaths++;
    }
  }
  finish(finalHp) {
    this.finished = true;
    this.active = false;
    this.hp = finalHp;
  }
  serialize() {
    const { active, id, mode, ms, deaths, shots, selfShots, items } = this;
    return { active, id, mode, ms, deaths, shots, selfShots, items };
  }
  restore(o) {
    this.reset();
    if (o && typeof o === 'object') Object.assign(this, o, { finished: false });
  }
  /** 서버로 보낼 값 */
  payload() {
    return {
      p_run: this.id,
      p_time_ms: Math.round(this.ms),
      p_deaths: this.deaths,
      p_shots: this.shots,
      p_self: this.selfShots,
      p_items: this.items,
      p_hp: Math.max(1, this.hp),
      p_version: BUILD,
    };
  }
}

// ───────── 랭킹 (닉네임·기록 보내기·순위표) ─────────
const listeners = new Set();
export const rank = {
  secret: null,
  nick: null,
  id: null,
  changeAfter: null, // 닉네임을 다시 바꿀 수 있는 시각
  ready: null,
  run: new RunTracker(),

  /** 비밀값 준비 + 서버에서 내 정보 확인 + 못 보낸 기록 재전송 */
  init() {
    if (this.ready) return this.ready;
    this.ready = (async () => {
      let s = lsGet(LS_SECRET);
      if (!s || s.length < 32) {
        try {
          s = await idbGet('secret');
        } catch {}
      }
      if (!s || s.length < 32) s = randHex(32);
      this.secret = s;
      lsSet(LS_SECRET, s);
      idbPut('secret', s).catch(() => {});
      this.nick = lsGet(LS_NICK) || null;
      this._emit();
      this.refreshMe().then(() => this.flushPending());
    })();
    return this.ready;
  },
  onChange(fn) {
    listeners.add(fn);
  },
  _emit() {
    for (const fn of listeners) fn(this.nick);
  },
  async refreshMe() {
    const r = await rpc('get_me', { p_secret: this.secret });
    if (!r.ok) return false; // 연결 실패면 저장해 둔 닉네임을 그대로 둔다
    if (r.has) this._setMe(r);
    else {
      this.nick = null;
      this.id = null;
      lsDel(LS_NICK);
      this._emit();
    }
    return true;
  },
  _setMe(r) {
    this.nick = r.nickname;
    this.id = r.id ?? this.id;
    this.changeAfter = r.change_after ? new Date(r.change_after).getTime() : null;
    lsSet(LS_NICK, r.nickname);
    this._emit();
  },
  get savedCode() {
    return lsGet(LS_CODE);
  },

  async createPlayer(nickname) {
    await this.init();
    const err = nickError(nickname);
    if (err) return { ok: false, error: err };
    const code = makeRecoveryCode();
    const r = await rpc('create_player', { p_secret: this.secret, p_nickname: nickname.trim(), p_recovery: code });
    if (!r.ok) return r;
    lsSet(LS_CODE, code);
    this._setMe({ nickname: r.nickname, id: r.id });
    try {
      navigator.storage?.persist?.(); // 브라우저에 "이 사이트 데이터는 지우지 말아 달라" 요청
    } catch {}
    return { ok: true, nickname: r.nickname, code };
  },
  async recover(code) {
    await this.init();
    const r = await rpc('recover_player', { p_secret: this.secret, p_recovery: cleanCode(code) });
    if (r.ok) {
      lsSet(LS_CODE, cleanCode(code));
      this._setMe({ nickname: r.nickname, id: r.id });
      this.flushPending();
    }
    return r;
  },
  async changeNick(nickname) {
    await this.init();
    const err = nickError(nickname);
    if (err) return { ok: false, error: err };
    const r = await rpc('change_nickname', { p_secret: this.secret, p_nickname: nickname.trim() });
    if (r.ok) await this.refreshMe();
    return r;
  },

  /** 한 판 시작을 서버에 알린다 (실패해도 게임은 계속 — 이번 판만 등록 불가) */
  async runStart(mode) {
    await this.init();
    const r = await rpc('run_start', { p_secret: this.secret, p_mode: mode });
    this.run.id = r.ok ? r.run : null;
    return r.ok;
  },
  /** 승리 기록 보내기. 연결이 안 되면 폰에 보관했다가 나중에 다시 보낸다 */
  async submitWin() {
    await this.init();
    const body = { p_secret: this.secret, ...this.run.payload() };
    if (!this.run.id) return { ok: false, error: 'no_run' };
    const r = await rpc('submit_win', body, 12000);
    if (!r.ok && (r.error === 'network' || String(r.error).startsWith('http_5'))) {
      lsSet(LS_PENDING, JSON.stringify(this.run.payload())); // 비밀값은 같이 저장하지 않는다
      return { ...r, pending: true };
    }
    return r;
  },
  async flushPending() {
    const raw = lsGet(LS_PENDING);
    if (!raw || !this.nick) return;
    try {
      const body = { ...JSON.parse(raw), p_secret: this.secret };
      const r = await rpc('submit_win', body, 12000);
      if (r.ok || !(r.error === 'network' || String(r.error).startsWith('http_5'))) lsDel(LS_PENDING);
    } catch {
      lsDel(LS_PENDING);
    }
  },

  async leaderboard(mode, sort) {
    await this.init();
    return rpc('get_leaderboard', { p_mode: mode, p_sort: sort, p_limit: 50, p_secret: this.secret });
  },
  async report(targetId) {
    await this.init();
    return rpc('report_player', { p_secret: this.secret, p_target: targetId });
  },
  async bug(message, info) {
    await this.init();
    return rpc('submit_bug_report', { p_secret: this.secret, p_message: message, p_info: info });
  },
};
