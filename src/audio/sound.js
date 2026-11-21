// 소리: 효과음은 Web Audio 로 직접 만들거나(합성), 사용자가 고른 음원 파일(public/audio/sfx)을 재생한다.
// - BGM: 사용자가 고른 곡 파일(public/audio/bgm)을 반복 재생. 벽 너머에서 들리는 듯 lowpass 를 거친다.
// - 분위기(mood): normal / tension / adrenaline / silent

import { installSfxVariants, SFX, synthShot } from './sfxVariants.js';

const MOODS = {
  // (2026-11-14 사용자 2차) "완전히 벽 바깥에서 들리는" 먹먹함 — normal 의 freq 는 설정(벽 너머 먹먹함, wallHz)으로 정한다
  normal: { freq: 420, gain: 0.42, tc: 0.5, wall: true }, // (35차 사용자) 효과음이 묻혀서 배경음 기본 크기를 줄임 (0.6 → 0.42)
  tension: { freq: 220, gain: 0.16, tc: 0.4, wall: 0.55 },
  adrenaline: { freq: 14000, gain: 0.95, tc: 0.12 },
  silent: { freq: 140, gain: 0.04, tc: 0.25 },
  // (48차) 입장 전: 화장실 안 = 벽 두 겹 너머로 아주 먹먹하게 / 복도 = 먹먹함 없이 클럽 그대로
  // (87차 사용자) 화장실이 너무 작게 들리다가 문을 열면 갑자기 너무 커져 깜짝 놀람 → 화장실은 덜 먹먹·조금 크게, 복도는 조금 작게,
  // 문을 열 때 약 1.5초에 걸쳐 서서히 커지게 (예전: 화장실 230Hz·0.36 → 복도 14000Hz·0.62 를 0.35초 만에)
  bath: { freq: 420, gain: 0.5, tc: 0.2 },
  hall: { freq: 6000, gain: 0.5, tc: 0.55 },
};

// ───────── BGM 곡 목록 (2026-11-14 사용자가 고른 곡 파일, 계속 반복 재생) ─────────
// 0번 '라운드별 자동' = 라운드가 바뀔 때 그 라운드 곡 중 하나를 고른다. gain = 곡마다 소리 크기 맞춤(dB)
export const TRACKS = [
  { name: '라운드별 자동', auto: true },
  { name: '1라운드', url: '/audio/bgm/round1.mp3', round: 1, gain: 0 },
  { name: '2라운드', url: '/audio/bgm/round2.mp3', round: 2, gain: -1 },
  { name: '2라운드 (2)', url: '/audio/bgm/round2b.mp3', round: 2, gain: 0.8 },
  { name: '3라운드', url: '/audio/bgm/round3.mp3', round: 3, gain: -2.2 },
  { name: '3라운드 (2)', url: '/audio/bgm/round3b.mp3', round: 3, gain: -1.3 },
  { name: '3라운드 (3)', url: '/audio/bgm/round3c.mp3', round: 3, gain: 1.8 },
];

// ───────── 효과음 파일 (2026-11-14 사용자가 고른 공용 효과음, 다듬어서 public/audio/sfx 에) ─────────
const SAMPLES = {
  shot: 'shot',
  // (2026-11-14 사용자 24차) 딜러 톱 긋기·박기는 길이만 자르지 않고 음 높이 그대로 빠르게 압축한 파일 (ffmpeg atempo 2.0 / 1.6)
  sawSlash: 'saw_slash_fast',
  bladeStab: 'blade_stab_fast',
  bladeOpen: 'blade_open',
  glassBreak: 'glass_break',
  glassStab1: 'glass_stab1',
  glassStab2: 'glass_stab2',
  cuffs: 'cuffs',
  canOpen: 'can_open',
  gulp: 'gulp',
};
// 꿀꺽 파일 안의 꿀꺽 한 번씩 [시작, 끝(초), 크기] — 부를 때마다 다음 것을 낸다.
// (2026-11-14) 맨 앞 꿀꺽은 아주 작아서(알약 먹을 때 안 들림) 빼고, 나머지는 크기를 맞춤
// (2026-11-14 사용자 24차) 파일 맨 앞의 "꿀떡" 한 번만 쓴다 — 뒤쪽 3.48초부터는 "캬~" 라서 빼고, 다른 꿀꺽도 쓰지 않는다
const GULPS = [[0.02, 0.32, 2.0]];
// 총소리 방식 (0 = 기본). 효과음 고르기 패널에서 번호를 바꾸면 맞았을 때(shotCut)도 같은 방식
export const SHOT_STYLES = [
  { name: '뭉개고 음 빠르게 떨어뜨림 (짧게)', crush: true, drop: true },
  { name: '파일 그대로', crush: false, drop: false },
  { name: '뭉개기만', crush: true, drop: false },
  { name: '음 떨어뜨리기만 (짧게)', crush: false, drop: true },
];
// 벽 너머 먹먹함 설정 0~100 → 벽이 통과시키는 높이(Hz). 100 = 아주 먹먹(200Hz), 0 = 거의 그대로(3000Hz)
export const WALL_DEFAULT = 55; // (36차 사용자) 일단 55
export const wallHz = (v) => 3000 * (200 / 3000) ** (Math.max(0, Math.min(100, v)) / 100);

/**
 * (87차 사용자) BGM 재생기 — 예전엔 <audio> 태그로 흘려 들었는데, 아이폰은 <audio> 가 울리면 잠금 화면·알림 센터에
 * "샷건 룰렛" 음악 재생기(재생/정지 버튼)를 띄운다. 곡을 통째로 받아 Web Audio 로만 재생하면 재생기가 뜨지 않는다.
 * 쓰는 쪽 코드가 그대로 돌게 <audio> 와 같은 모양(src, play, pause, paused, loop, currentTime, 'ended')만 흉내 낸다.
 * 메모리를 아끼려고 곡은 한 번에 하나만 들고 있고 모노로 합친다 (벽 너머로 먹먹하게 들리는 소리라 차이가 거의 없음).
 */
class BufferBgm {
  constructor(ctx, out) {
    this.ctx = ctx;
    this.out = out;
    this._src = '';
    this.loop = true;
    this.paused = true;
    this.preload = 'auto';
    this._buf = null;
    this._node = null;
    this._off = 0;
    this._t0 = 0;
    this._tok = 0;
    this._ended = [];
  }
  get src() {
    return this._src;
  }
  set src(url) {
    if (url === this._src) return;
    this._stop();
    this._src = url;
    this._buf = null;
    this._off = 0;
    const tok = ++this._tok;
    this._load(url).then((b) => {
      if (tok !== this._tok || !b) return;
      this._buf = b;
      if (!this.paused) this._start();
    });
  }
  async _load(url) {
    try {
      const r = await fetch(url);
      if (!r.ok) return null;
      const data = await r.arrayBuffer();
      const b = await new Promise((res, rej) => this.ctx.decodeAudioData(data, res, rej));
      if (b.numberOfChannels < 2) return b;
      const mono = this.ctx.createBuffer(1, b.length, b.sampleRate);
      const m = mono.getChannelData(0);
      const L = b.getChannelData(0);
      const R = b.getChannelData(1);
      for (let i = 0; i < m.length; i++) m[i] = (L[i] + R[i]) * 0.5;
      return mono;
    } catch {
      return null;
    }
  }
  play() {
    this.paused = false;
    if (this._buf && !this._node) this._start();
    return Promise.resolve();
  }
  pause() {
    if (this._node) this._off = this._pos();
    this._stop();
    this.paused = true;
  }
  get currentTime() {
    return this._node ? this._pos() : this._off;
  }
  set currentTime(v) {
    this._stop();
    this._off = Math.max(0, Number(v) || 0);
    if (!this.paused) this._start();
  }
  addEventListener(type, fn) {
    if (type === 'ended') this._ended.push(fn);
  }
  _pos() {
    const d = this._buf?.duration || 1;
    const p = this._off + (this.ctx.currentTime - this._t0);
    return this.loop ? p % d : Math.min(p, d);
  }
  _start() {
    if (!this._buf || this._node) return;
    const n = this.ctx.createBufferSource();
    n.buffer = this._buf;
    n.loop = this.loop;
    n.connect(this.out);
    const off = this._off % this._buf.duration;
    n.start(0, off);
    this._off = off;
    this._t0 = this.ctx.currentTime;
    this._node = n;
    n.onended = () => {
      if (this._node !== n) return;
      this._node = null;
      this._off = 0;
      this.paused = true;
      for (const f of this._ended) f();
    };
  }
  _stop() {
    const n = this._node;
    this._node = null;
    if (!n) return;
    n.onended = null;
    try {
      n.stop();
    } catch {}
    n.disconnect();
  }
}

export class Sound {
  constructor() {
    this.ctx = null;
    this.onBeat = null;
    this.mood = 'normal';
    this.track = 0;
    this.round = 1;
    this.bgmMuted = false;
    this.samples = {};
    this.gulpI = 0;
    this.wall = WALL_DEFAULT;
    this.bgmVol = 100; // 배경음 크기 (0~150 %, 100 = 기본)
    try {
      this.bgmMuted = localStorage.getItem('bgmMuted') === '1';
      // (87차 사용자) 벽 너머 먹먹함은 일반 플레이어가 못 바꾼다(시작 화면 막대 삭제) — 저장된 값은 개발자 모드가 열린 기기에서만 쓴다
      const w = localStorage.getItem('bgmWall3'); // (36차) 기본값을 55 로 바꾸며 예전에 저장된 값은 버린다
      if (localStorage.getItem('testKey') && w != null && !Number.isNaN(Number(w))) this.wall = Number(w);
      const bv = localStorage.getItem('bgmVol');
      if (bv != null && !Number.isNaN(Number(bv))) this.bgmVol = Number(bv);
    } catch {}
    this.loadSfxPick(); // 효과음 후보 고른 번호 (sfxVariants.js)
  }

  async init() {
    if (this.ctx) return;
    // (87차 사용자, 아이폰 확인) '재생(playback)' 종류 소리는 Web Audio 라도 잠금 화면·알림 센터에 음악 재생기가 뜨고 백그라운드에서도 계속 울렸다 →
    // 게임 효과음·배경음은 '주변음(ambient)' 종류로: 재생기가 생기지 않는다 (대신 아이폰 무음 스위치를 켜면 게임 소리도 꺼짐 — 다른 게임들과 같음)
    try {
      if (navigator.audioSession) navigator.audioSession.type = 'ambient';
    } catch {}
    const ctx = (this.ctx = new (window.AudioContext || window.webkitAudioContext)());
    if (ctx.state === 'suspended') await ctx.resume();
    // (2026-11-13 사용자) 휴대폰에서 잠깐 백그라운드로 나갔다 오면 소리가 끊긴 채였다 →
    // 돌아오면(화면 다시 보임·포커스·첫 터치) 오디오를 다시 깨운다. iOS 는 'interrupted' 상태가 되기도 한다
    // (44차 사용자) 휴대폰에서 나갔다 오면 진행은 되는데 소리가 안 났다: 일부 휴대폰 브라우저는 돌아온 뒤 오디오가
    // "켜짐"으로 보이는데도 소리가 안 난다 → 숨겨졌다 돌아온 뒤 첫 깨움(화면 보임·첫 터치) 때 한 번 껐다 켠다
    let hidden = false;
    const wake = (ev) => {
      if (document.visibilityState === 'hidden' || ev?.type === 'pagehide') {
        // (87차 사용자) 홈 화면으로 나가거나 다른 탭으로 가면 소리를 완전히 멈춘다 (배경음이 밖에서 계속 울리던 것). 돌아오면 이어서
        hidden = true;
        this.bgmEl?.pause();
        ctx.suspend().catch(() => {});
        return;
      }
      if (hidden && ev && ev.type !== 'visibilitychange' && ev.type !== 'pageshow' && ev.type !== 'focus') {
        hidden = false;
        ctx.suspend().then(() => ctx.resume()).catch(() => {});
        if (this.bgmEl && this.bgmEl.src) {
          this.bgmEl.pause();
          this.bgmEl.play().catch(() => {});
        }
        return;
      }
      if (ctx.state !== 'running') ctx.resume().catch(() => {});
      if (this.bgmEl && this.bgmEl.paused && this.bgmEl.src) this.bgmEl.play().catch(() => {});
    };
    document.addEventListener('visibilitychange', wake);
    window.addEventListener('pageshow', wake);
    window.addEventListener('pagehide', wake);
    window.addEventListener('focus', wake);
    for (const ev of ['pointerdown', 'touchend', 'keydown']) window.addEventListener(ev, wake, { passive: true });
    ctx.addEventListener?.('statechange', () => {
      if (ctx.state !== 'running' && document.visibilityState === 'visible') setTimeout(wake, 200);
    });

    this.master = ctx.createGain();
    this.master.gain.value = 0.9;
    const comp = ctx.createDynamicsCompressor();
    this.master.connect(comp);
    comp.connect(ctx.destination);

    this.sfx = ctx.createGain();
    this.sfx.connect(this.master);

    // (80차 사용자) 총소리가 방에 울리게: 좁은 콘크리트 지하실 울림(합성 임펄스) — 총소리만 이쪽으로도 보낸다
    this.room = ctx.createConvolver();
    this.room.buffer = this._roomImpulse(ctx);
    this.roomWet = ctx.createGain();
    this.roomWet.gain.value = 0.3; // (81차 사용자) 총소리 방 울림을 조금 낮춤 0.55 → 0.3
    this.room.connect(this.roomWet).connect(this.sfx);

    // BGM: 곡 → (곡 크기 맞춤·바꿀 때 페이드) → 벽(lowpass) → 분위기 크기 → 음소거 버튼 → master
    this.clubIn = ctx.createGain();
    this.clubFilter = ctx.createBiquadFilter();
    this.clubFilter.type = 'lowpass';
    this.clubFilter.Q.value = 0.8;
    this.clubGain = ctx.createGain();
    this.bgmMute = ctx.createGain();
    this.bgmMute.gain.value = this.bgmMuted ? 0 : 1;
    // 벽은 두 겹(같은 높이 lowpass 둘)이라 높은 소리가 더 가파르게 깎인다 — 벽 바깥에서 들리는 느낌
    this.clubFilter2 = ctx.createBiquadFilter();
    this.clubFilter2.type = 'lowpass';
    this.clubFilter2.Q.value = 0.6;
    this.clubIn.connect(this.clubFilter);
    this.clubFilter.connect(this.clubFilter2);
    this.clubFilter2.connect(this.clubGain);
    this.clubGain.connect(this.bgmMute);
    this.bgmMute.connect(this.master);

    const len = ctx.sampleRate * 2;
    this.noise = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;

    // (87차) 곡은 Web Audio 로만 재생 (BufferBgm — 아이폰 잠금 화면 음악 재생기가 뜨지 않게)
    this.bgmFade = ctx.createGain();
    this.bgmFade.connect(this.clubIn);
    this.bgmEl = new BufferBgm(ctx, this.bgmFade);
    // '라운드별 자동': 한 곡이 끝나면 그 라운드 곡 중에서 다시 무작위로 (곡이 하나뿐이면 그 곡을 반복)
    this.bgmEl.addEventListener('ended', () => this._nextAuto());
    this._visualBeat(124);
    this._applyTrack(true);

    // 효과음 파일은 기다리지 않고 받아 둔다 (받기 전에는 예전 합성음)
    for (const [k, f] of Object.entries(SAMPLES)) {
      this._loadBuf(`/audio/sfx/${f}.mp3`).then((b) => b && (this.samples[k] = b));
    }
    this.setMood('normal');
  }

  async _loadBuf(url) {
    try {
      const r = await fetch(url);
      if (!r.ok) return null;
      const type = r.headers.get('content-type') || '';
      if (type.includes('text/html')) return null; // 파일이 없으면 개발 서버가 html 을 준다
      return await this.ctx.decodeAudioData(await r.arrayBuffer());
    } catch {
      return null;
    }
  }

  /** 효과음 파일 재생. 파일이 아직 없으면 false (→ 합성음으로). offset/dur = 파일 안 구간(초), out = 연결할 곳 */
  _sample(key, { gain = 1, offset = 0, dur, rate = 1, at = 0, out, fade = 0.03 } = {}) {
    const b = this.samples[key];
    if (!b || !this.ctx) return false;
    const t = this.ctx.currentTime + at;
    const src = this.ctx.createBufferSource();
    src.buffer = b;
    src.playbackRate.value = rate;
    const g = this.ctx.createGain();
    g.gain.value = gain;
    src.connect(g).connect(out ?? this.sfx);
    if (dur != null) {
      // 구간 끝에서 아주 짧게 줄여 "딱" 소리가 안 나게
      g.gain.setValueAtTime(gain, t + Math.max(0, dur / rate - fade));
      g.gain.linearRampToValueAtTime(0, t + dur / rate);
      src.start(t, offset, dur + 0.01);
    } else src.start(t, offset);
    return true;
  }

  setMood(mood) {
    this.mood = mood;
    if (!this.ctx) return;
    const m = MOODS[mood];
    const t = this.ctx.currentTime;
    const w = wallHz(this.wall);
    const f = m.wall === true ? w : m.wall ? Math.min(m.freq, w * m.wall) : m.freq;
    this.clubFilter.frequency.setTargetAtTime(f, t, m.tc);
    this.clubFilter2.frequency.setTargetAtTime(Math.min(f * 1.15, 20000), t, m.tc);
    this.clubGain.gain.setTargetAtTime(m.gain * (this.bgmVol / 100), t, m.tc);
  }

  /** 벽 너머 먹먹함 (0~100) — 설정 막대 */
  setWall(v) {
    this.wall = Math.max(0, Math.min(100, Number(v) || 0));
    try {
      localStorage.setItem('bgmWall3', String(this.wall));
    } catch {}
    if (this.ctx) this.setMood(this.mood);
  }

  /** 배경음 크기 (0~150 %, 100 = 기본) — 시작 화면 막대 */
  setBgmVol(v) {
    this.bgmVol = Math.max(0, Math.min(150, Number(v) || 0));
    try {
      localStorage.setItem('bgmVol', String(this.bgmVol));
    } catch {}
    if (this.ctx && MOODS[this.mood]) this.setMood(this.mood);
  }

  // ───────── BGM ─────────
  /** 곡 고르기 (시작 화면 오른쪽 위). 0 = 라운드별 자동 */
  setTrack(n) {
    this.track = Math.max(0, Math.min(TRACKS.length - 1, n | 0));
    this._autoPick = null;
    this._applyTrack();
  }
  /** 라운드가 바뀜 → '라운드별 자동'이면 그 라운드 곡 중 하나로 */
  setRound(r) {
    if (r === this.round && this._autoPick) return;
    if (this.allRandom && this._autoPick) {
      this.round = r; // 테스트 모드: 라운드가 바뀌어도 듣던 곡은 끊지 않는다
      return;
    }
    this.round = r;
    this._autoPick = null;
    this._applyTrack();
  }
  _roundList() {
    // (2026-11-14 사용자 24차) 테스트 모드: 모든 곡을 무작위로 돌아가며
    if (this.allRandom) return TRACKS.filter((x) => x.url);
    return TRACKS.filter((x) => x.round === Math.min(3, Math.max(1, this.round)));
  }
  _auto() {
    return this.allRandom || !!TRACKS[this.track]?.auto;
  }
  /** 테스트 모드면 고른 곡과 상관없이 모든 곡을 무작위로 이어 듣는다 */
  setAllRandom(on) {
    if (this.allRandom === !!on) return;
    this.allRandom = !!on;
    this._autoPick = null;
    this._applyTrack();
  }
  _curTrack() {
    const tr = TRACKS[this.track] ?? TRACKS[0];
    if (!this._auto()) return tr;
    if (!this._autoPick) {
      const list = this._roundList();
      this._autoPick = list[Math.floor(Math.random() * list.length)] ?? TRACKS[1];
    }
    return this._autoPick;
  }
  /** 자동 모드에서 곡이 끝남 → 같은 라운드 곡 중 방금 곡이 아닌 것을 무작위로 (곡이 하나면 처음부터 다시) */
  _nextAuto() {
    if (!this._auto()) return;
    const list = this._roundList();
    const others = list.filter((x) => x !== this._autoPick);
    if (!others.length) {
      this.bgmEl.currentTime = 0;
      this.bgmEl.play().catch(() => {});
      return;
    }
    this._autoPick = others[Math.floor(Math.random() * others.length)];
    this._applyTrack(true);
  }
  _applyTrack(first = false) {
    if (!this.bgmEl) return;
    const tr = this._curTrack();
    const url = new URL(tr.url, location.href).href;
    if (this.bgmEl.src === url) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const vol = 10 ** ((tr.gain ?? 0) / 20);
    const fade = this.bgmFade.gain;
    fade.cancelScheduledValues(t);
    // 곡 하나만 고르면 그 곡을 계속 반복, 자동이면 끝날 때 다음 곡을 고른다 (_nextAuto)
    this.bgmEl.loop = !(this._auto() && this._roundList().length > 1);
    const swap = () => {
      this.bgmEl.src = url;
      this.bgmEl.play().catch(() => {});
      const n = ctx.currentTime;
      fade.cancelScheduledValues(n);
      fade.setValueAtTime(0, n);
      fade.linearRampToValueAtTime(vol, n + 0.6);
    };
    clearTimeout(this._swapT);
    if (first || !this.bgmEl.src) return swap();
    // 바꿀 땐 0.5초 동안 줄였다가 새 곡
    fade.setValueAtTime(fade.value, t);
    fade.linearRampToValueAtTime(0, t + 0.5);
    this._swapT = setTimeout(swap, 520);
  }
  /** BGM 만 끄고 켜기 (오른쪽 위 작은 버튼). 효과음은 그대로 */
  setBgmMuted(on) {
    this.bgmMuted = !!on;
    try {
      localStorage.setItem('bgmMuted', on ? '1' : '0');
    } catch {}
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.bgmMute.gain.cancelScheduledValues(t);
    this.bgmMute.gain.setTargetAtTime(on ? 0 : 1, t, 0.05);
  }

  _visualBeat(bpm) {
    clearInterval(this._beatTimer);
    this._beatTimer = setInterval(() => this.onBeat?.(), 60000 / bpm);
  }

  _env(gainNode, t, peak, attack, decay) {
    const g = gainNode.gain;
    g.setValueAtTime(0.0001, t);
    g.exponentialRampToValueAtTime(peak, t + attack);
    g.exponentialRampToValueAtTime(0.0001, t + attack + decay);
  }

  // ───────── 효과음 도구 ─────────
  _noiseAt(t, { type = 'lowpass', freq = 1000, freqEnd, q = 0.7, gain = 0.5, attack = 0.005, decay = 0.2, out } = {}) {
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.setValueAtTime(freq, t);
    if (freqEnd) f.frequency.exponentialRampToValueAtTime(freqEnd, t + attack + decay);
    f.Q.value = q;
    const g = ctx.createGain();
    this._env(g, t, gain, attack, decay);
    src.connect(f).connect(g).connect(out ?? this.sfx);
    src.start(t, Math.random());
    src.stop(t + attack + decay + 0.05);
  }
  _toneAt(t, { type = 'sine', freq = 440, freqEnd, gain = 0.3, attack = 0.005, decay = 0.2 } = {}) {
    const ctx = this.ctx;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (freqEnd) o.frequency.exponentialRampToValueAtTime(freqEnd, t + attack + decay);
    const g = ctx.createGain();
    this._env(g, t, gain, attack, decay);
    o.connect(g).connect(this.sfx);
    o.start(t);
    o.stop(t + attack + decay + 0.05);
  }
  _toneTo(out, t, { type = 'sine', freq = 440, freqEnd, gain = 0.3, attack = 0.005, decay = 0.2 } = {}) {
    const o = this.ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (freqEnd) o.frequency.exponentialRampToValueAtTime(freqEnd, t + attack + decay);
    const g = this.ctx.createGain();
    this._env(g, t, gain, attack, decay);
    o.connect(g).connect(out);
    o.start(t);
    o.stop(t + attack + decay + 0.05);
  }
  _now(offset = 0) {
    return this.ctx ? this.ctx.currentTime + offset : null;
  }
  _play(fn) {
    if (this.ctx) fn(this.ctx.currentTime);
  }

  // ───────── 효과음 ─────────
  /** (2026-11-14 사용자) 총소리 파일을 그대로 틀지 않고 뭉개서: 살짝 찌그러뜨리고(포화) 높은 소리를 깎은 뒤,
   *  재생 속도를 아주 빠르게 낮추며(음이 툭 떨어짐) 짧게 끝낸다. 파일이 없으면 false */
  _shotFile({ out, crush = true, drop = true, gain = 1.1 } = {}) {
    const b = this.samples.shot;
    if (!b || !this.ctx) return false;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = b;
    if (drop) {
      src.playbackRate.setValueAtTime(1, t);
      src.playbackRate.exponentialRampToValueAtTime(0.42, t + 0.32);
    }
    let node = src;
    if (crush) {
      const ws = ctx.createWaveShaper();
      const n = 1024;
      const curve = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        const x = (i / (n - 1)) * 2 - 1;
        curve[i] = Math.tanh(x * 3.2) / Math.tanh(3.2);
      }
      ws.curve = curve;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(3400, t);
      lp.frequency.exponentialRampToValueAtTime(900, t + 0.4);
      lp.Q.value = 0.5;
      node.connect(ws).connect(lp);
      node = lp;
    }
    const g = ctx.createGain();
    const end = drop ? 0.55 : 1.0;
    g.gain.setValueAtTime(gain * (crush ? 0.8 : 1), t);
    g.gain.setValueAtTime(gain * (crush ? 0.8 : 1), t + 0.1);
    g.gain.exponentialRampToValueAtTime(0.001, t + end);
    node.connect(g).connect(out ?? this.sfx);
    src.start(t);
    src.stop(t + end + 0.05);
    return true;
  }
  /**
   * (80차) 지하실 울림 임펄스: 가까운 벽·천장·바닥에서 오는 또렷한 초기 반사 몇 개 + 1.7초쯤 이어지는 잔향.
   * 잔향은 시간이 갈수록 높은 소리가 먼저 사라져(콘크리트·천에 먹힘) 어둡게 웅— 하고 남는다. 좌우는 조금씩 다르게.
   */
  _roomImpulse(ctx) {
    const sr = ctx.sampleRate;
    const len = Math.floor(sr * 1.9);
    const buf = ctx.createBuffer(2, len, sr);
    let seed = 7;
    const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296) * 2 - 1;
    const early = [
      [0.011, 0.55], [0.019, 0.42], [0.027, 0.36], [0.034, 0.3], [0.046, 0.24], [0.058, 0.2], [0.071, 0.16], [0.089, 0.12],
    ];
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      let lp = 0;
      for (let i = 0; i < len; i++) {
        const t = i / sr;
        // 뒤로 갈수록 거르는 정도가 커지는 한 단 lowpass (높은 소리가 먼저 사라짐)
        const a = 0.18 + 0.78 * Math.min(1, t / 1.2);
        lp = lp * a + rnd() * (1 - a);
        const env = Math.exp(-t * 3.6) * Math.min(1, t / 0.012);
        d[i] = lp * env * 1.6;
      }
      for (const [tt, g] of early) {
        const i = Math.floor((tt + (ch ? 0.0023 : 0)) * sr);
        for (let k = 0; k < 40; k++) d[i + k] += g * (ch ? -1 : 1) * Math.exp(-k / 9) * (k % 2 ? -0.6 : 1);
      }
    }
    return buf;
  }
  /** 총소리 → 바로 + 방 울림 둘 다 */
  _shotOut() {
    const g = this.ctx.createGain();
    g.connect(this.sfx);
    g.connect(this.room);
    setTimeout(() => g.disconnect(), 4000);
    return g;
  }
  /** 총소리 방식 — 효과음 고르기 패널의 '총소리' 번호 (0 = 뭉개고 음 떨어뜨림) */
  _shotOpts() {
    return SHOT_STYLES[0];
  }
  shot() {
    // (60차 사용자) 총소리는 하나만 — 내가 맞을 때 들리던 그 소리(합성 묵직한 산탄총)를 모든 발사에
    if (this.ctx) return this._play((t) => synthShot(this, t, 'heavy', this._shotOut()));
    if (this._shotFile(this._shotOpts())) return;
    this._play((t) => {
      this._noiseAt(t, { type: 'highpass', freq: 1800, gain: 0.9, attack: 0.001, decay: 0.09 });
      this._noiseAt(t, { type: 'lowpass', freq: 4000, freqEnd: 200, gain: 1.4, attack: 0.002, decay: 0.7 });
      this._toneAt(t, { freq: 90, freqEnd: 30, gain: 1, attack: 0.002, decay: 0.6 });
    });
  }
  click() {
    this._play((t) => {
      this._toneAt(t, { type: 'square', freq: 1700, gain: 0.12, attack: 0.001, decay: 0.03 });
      this._noiseAt(t, { type: 'highpass', freq: 3000, gain: 0.35, attack: 0.001, decay: 0.05 });
    });
  }
  _rackSlide(at, dur, f0, f1, g) {
    this._noiseAt(at, { type: 'bandpass', freq: f0, freqEnd: f1, q: 1.6, gain: g, attack: 0.01, decay: dur });
  }
  _rackClack(at, g, f) {
    this._noiseAt(at, { type: 'bandpass', freq: f, q: 2.2, gain: 0.75 * g, attack: 0.001, decay: 0.045 });
    this._noiseAt(at, { type: 'lowpass', freq: 500, gain: 0.5 * g, attack: 0.001, decay: 0.05 });
    this._toneAt(at, { type: 'square', freq: 210, freqEnd: 120, gain: 0.09 * g, attack: 0.001, decay: 0.045 });
    this._toneAt(at, { type: 'triangle', freq: 1650, gain: 0.03 * g, attack: 0.001, decay: 0.03 });
    // (2026-11-13 사용자) 쇠끼리 부딪는 소리: 서로 안 맞는 높은 쇳소리 여러 개를 아주 짧게 (길게 울리지 않게)
    this._noiseAt(at, { type: 'highpass', freq: 4800, gain: 0.32 * g, attack: 0.0005, decay: 0.03 });
    this._noiseAt(at + 0.004, { type: 'bandpass', freq: 3300, q: 6, gain: 0.35 * g, attack: 0.0005, decay: 0.05 });
    for (const [fr, gg, dd] of [
      [2870, 0.05, 0.06],
      [4130, 0.04, 0.045],
      [5610, 0.03, 0.035],
      [7290, 0.02, 0.025],
    ]) {
      this._toneAt(at, { type: 'triangle', freq: fr, freqEnd: fr * 0.985, gain: gg * g, attack: 0.0005, decay: dd });
    }
  }
  /** 펌프를 끝까지 당김: 쇠가 긁히며 → 끝에 "철컥" 걸림 (stage.pump 의 당기는 시간 0.19초에 맞춤) */
  rackPull() {
    this._play((t) => {
      this._rackSlide(t + 0.02, 0.16, 1900, 900, 0.3);
      this._rackClack(t + 0.18, 1, 1300);
    });
  }
  /** 앞으로 밀어 "착" 잠금 (0.16초) */
  rackPush() {
    this._play((t) => {
      this._rackSlide(t, 0.13, 1000, 2100, 0.28);
      this._rackClack(t + 0.15, 1.15, 1700);
    });
  }
  /** 한 번에 철컥-착 (끝에서 멈추지 않는 옛 소리) */
  rack() {
    this.rackPull();
    setTimeout(() => this.rackPush(), 200);
  }
  insert() {
    this._play((t) => {
      this._noiseAt(t, { type: 'bandpass', freq: 2600, q: 2, gain: 0.35, attack: 0.001, decay: 0.04 });
      this._toneAt(t, { type: 'triangle', freq: 900, gain: 0.1, attack: 0.001, decay: 0.03 });
    });
  }
  glass() {
    // (2026-11-14 사용자) 테이블에 깨질 때 유리 소리를 짧게 — 0.42초에서 끝냄
    if (this._sample('glassBreak', { gain: 0.9, dur: 0.42, fade: 0.16 })) return;
    this._play((t) => {
      this._noiseAt(t, { type: 'highpass', freq: 3500, gain: 0.8, attack: 0.001, decay: 0.35 });
      for (let i = 0; i < 7; i++) {
        this._toneAt(t + Math.random() * 0.15, {
          freq: 2500 + Math.random() * 4000,
          gain: 0.06,
          attack: 0.001,
          decay: 0.3 + Math.random() * 0.3,
        });
      }
    });
  }
  /** (30차) 손 안에서 유리 통이 깨지는 작은 소리 하나 (짧고 날카롭게, 울림 없음) */
  glassCrack() {
    // (31차 사용자) 더 얇은 소리, 뚝 끊기지 않고 아주 빠르게 잦아든다 (파일 조각 대신 합성)
    this._play((t) => {
      this._noiseAt(t, { type: 'highpass', freq: 6500, gain: 0.3, attack: 0.001, decay: 0.09 });
      this._noiseAt(t + 0.02, { type: 'bandpass', freq: 9000, q: 3, gain: 0.12, attack: 0.001, decay: 0.16 });
      for (const [f, d] of [[7200, 0.12], [9400, 0.16], [11800, 0.1]]) this._toneAt(t + Math.random() * 0.02, { freq: f, gain: 0.03, attack: 0.001, decay: d });
    });
  }
  /**
   * (80차 사용자: 딜러가 인버터를 칠 때 "뚱뚱" 말고 부서지는 소리) 얇은 쇠판이 찌그러지고 회로판·플라스틱이 깨지는 소리.
   * 높고 날카로운 금 가는 소리 + 찌그러지는 쇠의 짧은 비음(서로 안 맞는 높이 여러 개) + 잘게 부서진 조각이 뒤따라 달그락. 낮은 "뚱"은 거의 없음.
   * i = 몇 번째(갈수록 더 부서짐), last = 마지막 한 방(제일 크게, 조각이 더 많이 흩어짐)
   */
  crunch(i = 0, last = false) {
    this._play((t) => {
      const k = 0.75 + i * 0.12 + (last ? 0.25 : 0);
      const r = () => 0.85 + Math.random() * 0.3;
      // 맞는 순간: 손이 쇠판에 부딪는 짧고 단단한 "탁"(살짝만 낮게)
      this._noiseAt(t, { type: 'bandpass', freq: 900 * r(), q: 1.2, gain: 0.55 * k, attack: 0.001, decay: 0.035 });
      this._toneAt(t, { freq: 180 * r(), freqEnd: 90, gain: 0.12 * k, attack: 0.001, decay: 0.05 });
      // 금 가는/깨지는 소리: 아주 짧은 높은 잡음 터짐 여러 개가 다닥다닥
      const cracks = 3 + i + (last ? 3 : 0);
      for (let c = 0; c < cracks; c++) {
        const d = c * (0.006 + Math.random() * 0.012);
        this._noiseAt(t + d, { type: 'highpass', freq: 2600 + Math.random() * 3000, gain: (0.5 - c * 0.04) * k, attack: 0.0005, decay: 0.012 + Math.random() * 0.02 });
      }
      // 찌그러지는 얇은 쇠: 서로 안 맞는 높이의 짧은 쇳소리가 꺾이며 내려감
      for (const f of [1270, 1930, 2710, 3480]) {
        const ff = f * r();
        this._toneAt(t + 0.002, { type: 'triangle', freq: ff, freqEnd: ff * 0.82, gain: 0.05 * k, attack: 0.001, decay: 0.05 + Math.random() * 0.05 });
      }
      this._noiseAt(t + 0.004, { type: 'bandpass', freq: 3200, q: 3, gain: 0.25 * k, attack: 0.002, decay: 0.09 });
      // 부서진 조각: 조금 뒤 작은 것들이 달그락 (뒤로 갈수록 많이)
      const bits = 1 + i + (last ? 5 : 0);
      for (let b = 0; b < bits; b++) {
        const d = 0.05 + Math.random() * (last ? 0.32 : 0.14);
        const ff = 2400 + Math.random() * 3500;
        this._noiseAt(t + d, { type: 'bandpass', freq: ff, q: 4, gain: 0.16 + Math.random() * 0.12, attack: 0.0005, decay: 0.015 + Math.random() * 0.02 });
        this._toneAt(t + d, { type: 'square', freq: ff * 0.5, gain: 0.015, attack: 0.0005, decay: 0.012 });
      }
    });
  }
  thud() {
    this._play((t) => {
      this._toneAt(t, { freq: 110, freqEnd: 45, gain: 0.8, attack: 0.002, decay: 0.25 });
      this._noiseAt(t, { type: 'lowpass', freq: 500, gain: 0.5, attack: 0.002, decay: 0.12 });
    });
  }
  heartbeat(vol = 1) {
    this._play((t) => {
      this._toneAt(t, { freq: 62, freqEnd: 38, gain: 0.9 * vol, attack: 0.005, decay: 0.16 });
      this._toneAt(t + 0.22, { freq: 55, freqEnd: 35, gain: 0.55 * vol, attack: 0.005, decay: 0.16 });
    });
  }
  /** 살아난 직후의 작은 두근두근 (sec 초 동안, 점점 잦아든다) */
  heartbeatFor(sec = 4, vol = 0.35) {
    const n = Math.max(1, Math.round(sec / 0.7));
    for (let i = 0; i < n; i++) setTimeout(() => this.heartbeat(vol * (1 - (i / n) * 0.6)), i * 700);
  }
  /** 총에 맞는 순간: "빵!" 이 sec 초(0.1~0.2초) 동안 그대로 들리다가 뚝 끊긴다. 그 뒤로는 모든 소리가 끊긴다 */
  shotCut(sec = 0.16) {
    if (!this.ctx) return;
    // (2026-11-15 사용자) 기본 = 합성 묵직한 산탄총을 짧게
    const t = this.ctx.currentTime;
    const cut = this.ctx.createGain();
    cut.gain.setValueAtTime(1, t);
    cut.gain.setValueAtTime(1, t + sec);
    cut.gain.linearRampToValueAtTime(0, t + sec + 0.004);
    cut.connect(this.sfx);
    this._play((tt) => synthShot(this, tt, 'heavy', cut));
  }
  /** 예전 맞을 때 소리: 고른 총소리를 그대로 짧게 자른다 */
  _shotCutOld(sec = 0.16) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const cut = this.ctx.createGain();
    cut.gain.setValueAtTime(1, t);
    cut.gain.setValueAtTime(1, t + sec);
    cut.gain.linearRampToValueAtTime(0, t + sec + 0.004);
    cut.connect(this.sfx);
    // 총소리 후보를 고른 게 있으면 그 소리를 그대로 짧게 자른다
    const i = this.sfxPick?.shot ?? 0;
    if (i > 0 && SFX.shot.list[i - 1]) return SFX.shot.list[i - 1].fn.call(this, cut);
    if (this._shotFile({ ...SHOT_STYLES[0], out: cut })) return;
    this._noiseAt(t, { type: 'highpass', freq: 1800, gain: 0.9, attack: 0.001, decay: 0.09, out: cut });
    this._noiseAt(t, { type: 'lowpass', freq: 4000, freqEnd: 200, gain: 1.4, attack: 0.002, decay: 0.7, out: cut });
    this._toneTo(cut, t, { freq: 90, freqEnd: 30, gain: 1, attack: 0.002, decay: 0.6 });
  }
  /** 모든 소리(BGM·효과음)를 즉시 끊는다 / 되살린다 (암전) */
  mute(on) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.sfx.gain.cancelScheduledValues(t);
    this.sfx.gain.setValueAtTime(on ? 0 : 1, t);
    if (on) this.silenceBgm(true);
  }
  /** 목이 "삐그덕" 꺾이는 소리 */
  neckCreak() {
    this._play((t) => {
      this._toneAt(t, { type: 'sawtooth', freq: 180, freqEnd: 95, gain: 0.12, attack: 0.005, decay: 0.16 });
      this._noiseAt(t, { type: 'bandpass', freq: 900, freqEnd: 500, q: 8, gain: 0.5, attack: 0.003, decay: 0.15 });
      this._noiseAt(t + 0.03, { type: 'bandpass', freq: 2400, q: 10, gain: 0.25, attack: 0.002, decay: 0.06 });
    });
  }
  /** 캔 따는 소리 "칙—" */
  canOpen() {
    if (this._sample('canOpen', { gain: 0.9 })) return;
    this._play((t) => {
      this._noiseAt(t, { type: 'bandpass', freq: 2600, q: 2, gain: 0.45, attack: 0.001, decay: 0.03 });
      this._noiseAt(t + 0.02, { type: 'highpass', freq: 3500, gain: 0.35, attack: 0.01, decay: 0.35 });
    });
  }
  /** 알약을 엄지로 튕긴다 "틱" */
  flick() {
    this._play((t) => {
      this._noiseAt(t, { type: 'bandpass', freq: 3800, q: 4, gain: 0.35, attack: 0.001, decay: 0.03 });
      this._toneAt(t, { type: 'triangle', freq: 1500, freqEnd: 2400, gain: 0.06, attack: 0.001, decay: 0.05 });
    });
  }
  ring() {
    this._play((t) => this._toneAt(t, { freq: 3700, gain: 0.08, attack: 0.02, decay: 3.2 }));
  }
  heal() {
    // 회복: 띠링 대신 깊게 들이쉬는 숨 + 낮은 웅
    this._play((t) => {
      this._noiseAt(t, { type: 'bandpass', freq: 900, freqEnd: 1500, q: 0.8, gain: 0.18, attack: 0.25, decay: 0.35 });
      this._toneAt(t, { freq: 90, freqEnd: 70, gain: 0.12, attack: 0.1, decay: 0.5 });
    });
  }
  bad() {
    this._play((t) => this._toneAt(t, { type: 'square', freq: 220, freqEnd: 70, gain: 0.12, attack: 0.005, decay: 0.45 }));
  }
  clank() {
    // 수갑 철컥: (2026-11-14) 사용자가 고른 파일. 없으면 합성음
    // (2026-11-14 사용자 24차) 파일 전체(0.6초 드르륵)를 내면 겹쳐 지저분하다 → 진짜 수갑처럼 짧게 "착" 한 번 (톱니 걸리는 첫 딸깍 두세 개만)
    if (this._sample('cuffs', { gain: 1.1, offset: 0.118, dur: 0.065, fade: 0.025 })) return;
    this._play((t) => {
      this._noiseAt(t, { type: 'bandpass', freq: 2600, q: 2.5, gain: 0.45, attack: 0.001, decay: 0.05 });
      this._toneAt(t, { type: 'square', freq: 260, gain: 0.12, attack: 0.001, decay: 0.05 });
      this._noiseAt(t + 0.035, { type: 'bandpass', freq: 1700, q: 3, gain: 0.3, attack: 0.001, decay: 0.04 });
      this._toneAt(t + 0.035, { type: 'square', freq: 640, gain: 0.04, attack: 0.001, decay: 0.04 });
    });
  }
  charge() {
    this._play((t) => {
      this._toneAt(t, { type: 'sawtooth', freq: 70, freqEnd: 260, gain: 0.14, attack: 0.02, decay: 0.6 });
      this._noiseAt(t, { type: 'bandpass', freq: 400, freqEnd: 3000, gain: 0.2, attack: 0.05, decay: 0.55 });
    });
  }
  sweep() {
    this._play((t) => {
      this._toneAt(t, { freq: 300, freqEnd: 1300, gain: 0.15, attack: 0.01, decay: 0.3 });
      this._toneAt(t + 0.3, { freq: 1300, freqEnd: 300, gain: 0.15, attack: 0.01, decay: 0.3 });
    });
  }
  paper() {
    this._play((t) => {
      this._noiseAt(t, { type: 'bandpass', freq: 3500, q: 0.6, gain: 0.3, attack: 0.02, decay: 0.2 });
      this._noiseAt(t + 0.18, { type: 'bandpass', freq: 2800, q: 0.6, gain: 0.25, attack: 0.02, decay: 0.2 });
    });
  }
  gulp() {
    // 꿀꺽: 파일 안의 꿀꺽을 하나씩 돌아가며
    const [a, b, g] = GULPS[this.gulpI++ % GULPS.length];
    if (this._sample('gulp', { gain: g, offset: a, dur: b - a })) return;
    this._play((t) => {
      this._toneAt(t, { freq: 220, freqEnd: 110, gain: 0.35, attack: 0.01, decay: 0.12 });
      this._toneAt(t + 0.25, { freq: 200, freqEnd: 100, gain: 0.3, attack: 0.01, decay: 0.12 });
    });
  }
  /** 깨진 유리를 나무에 콱 박아 넣는 소리: 둔탁한 나무 충격 + 유리가 갈리며 으스러지는 소리 */
  /** 깨진 돋보기를 테두리에 꽂는 소리 (2026-11-14 사용자): 찢어지는 나무가 아니라, 단단하게 가공된 나무에 마체테로 한 번 "턱!" 찍는 둔탁한 소리.
   *  짧은 날카로운 닿음 + 단단한 나무 몸통의 짧은 울림(낮은 두 음이 빠르게 죽음) + 아주 짧은 낮은 쿵 */
  glassStab() {
    // (2026-11-14 사용자) 꽂기 파일 두 개를 한 번에 겹쳐 낸다 — 둘 다 소리가 시작되는 곳부터 (앞 무음 건너뜀: 1번 0.035초, 2번 0.052초)
    // (2차) 뒤에 이어지는 유리 파편 소리는 짧게 끊는다
    const a = this._sample('glassStab1', { gain: 0.8, offset: 0.035, dur: 0.22, fade: 0.1 });
    const b = this._sample('glassStab2', { gain: 0.8, offset: 0.052, dur: 0.26, fade: 0.12 });
    if (a || b) return;
    this._play((t) => {
      this._noiseAt(t, { type: 'bandpass', freq: 2600, q: 1.4, gain: 0.35, attack: 0.0005, decay: 0.012 }); // 날이 닿는 순간
      this._noiseAt(t, { type: 'lowpass', freq: 900, gain: 0.75, attack: 0.001, decay: 0.05 }); // 턱
      this._toneAt(t, { freq: 210, freqEnd: 150, gain: 0.5, attack: 0.001, decay: 0.07 }); // 단단한 나무 몸통
      this._toneAt(t, { freq: 470, freqEnd: 400, gain: 0.22, attack: 0.001, decay: 0.045 });
      this._toneAt(t, { type: 'triangle', freq: 95, freqEnd: 60, gain: 0.35, attack: 0.001, decay: 0.09 }); // 테이블이 받는 낮은 쿵
      this._noiseAt(t + 0.004, { type: 'bandpass', freq: 5200, q: 2, gain: 0.05, attack: 0.002, decay: 0.05 }); // 유리 가루 아주 조금
    });
  }
  /** 짧은 쇠 걸림 소리 (2026-11-14 사용자: 음이 미끄러지는 "뾱" 은 분위기와 안 맞아 없앰 — 음 높이가 변하지 않는 짧은 딸깍만) */
  stab() {
    this._play((t) => {
      this._noiseAt(t, { type: 'bandpass', freq: 2600, q: 2.5, gain: 0.25, attack: 0.001, decay: 0.03 });
    });
  }
  whoosh() {
    this._play((t) =>
      this._noiseAt(t, { type: 'bandpass', freq: 600, freqEnd: 2200, q: 1.2, gain: 0.25, attack: 0.05, decay: 0.2 }),
    );
  }
  lever() {
    this._play((t) => {
      this._noiseAt(t, { type: 'bandpass', freq: 1200, q: 3, gain: 0.5, attack: 0.002, decay: 0.08 });
      this._toneAt(t + 0.05, { type: 'square', freq: 180, gain: 0.12, attack: 0.001, decay: 0.08 });
    });
  }
  reveal() {
    this._play((t) => this._toneAt(t, { type: 'triangle', freq: 880, freqEnd: 440, gain: 0.12, attack: 0.01, decay: 0.6 }));
  }
  footstep() {
    this._play((t) => {
      this._noiseAt(t, { type: 'lowpass', freq: 380, gain: 0.7, attack: 0.003, decay: 0.12 });
      this._toneAt(t, { freq: 90, freqEnd: 50, gain: 0.35, attack: 0.002, decay: 0.09 });
      this._noiseAt(t + 0.02, { type: 'bandpass', freq: 2200, q: 2, gain: 0.08, attack: 0.002, decay: 0.05 });
    });
  }
  doorKick() {
    this._play((t) => {
      this._toneAt(t, { freq: 70, freqEnd: 35, gain: 1.2, attack: 0.002, decay: 0.45 });
      this._noiseAt(t, { type: 'lowpass', freq: 1400, freqEnd: 200, gain: 1.2, attack: 0.002, decay: 0.5 });
      this._noiseAt(t + 0.35, { type: 'lowpass', freq: 900, gain: 0.6, attack: 0.002, decay: 0.3 }); // 벽에 부딪힘
      this._toneAt(t + 0.05, { type: 'sawtooth', freq: 180, freqEnd: 120, gain: 0.06, attack: 0.01, decay: 0.3 }); // 경첩
    });
  }
  creak() {
    this._play((t) => {
      this._toneAt(t, { type: 'sawtooth', freq: 140, freqEnd: 190, gain: 0.05, attack: 0.05, decay: 0.35 });
      this._noiseAt(t, { type: 'bandpass', freq: 600, q: 6, gain: 0.15, attack: 0.05, decay: 0.3 });
    });
  }
  drone() {
    this._play((t) => {
      this._toneAt(t, { type: 'sawtooth', freq: 41, freqEnd: 55, gain: 0.18, attack: 1.2, decay: 2.2 });
      this._toneAt(t, { type: 'sine', freq: 220, freqEnd: 207, gain: 0.05, attack: 1.5, decay: 1.8 });
      this._noiseAt(t, { type: 'bandpass', freq: 300, freqEnd: 3000, q: 1, gain: 0.25, attack: 1.4, decay: 0.4 });
    });
  }
  whirr() {
    this._play((t) => {
      this._toneAt(t, { type: 'sawtooth', freq: 90, freqEnd: 160, gain: 0.08, attack: 0.05, decay: 0.7 });
      this._noiseAt(t, { type: 'bandpass', freq: 1800, q: 4, gain: 0.12, attack: 0.05, decay: 0.7 });
    });
  }
  mechClack() {
    // 딜러 톱 날 펼침 (2026-11-14 사용자가 고른 파일)
    if (this._sample('bladeOpen', { gain: 0.9 })) return;
    this.clack();
  }
  /** 내 톱 날 펼침 (2026-11-14 사용자 2차): 파일 말고 간단하게 "틱" */
  bladeTick() {
    this._play((t) => {
      this._noiseAt(t, { type: 'bandpass', freq: 3600, q: 2.5, gain: 0.45, attack: 0.0005, decay: 0.014 });
      this._toneAt(t, { type: 'triangle', freq: 2100, gain: 0.07, attack: 0.0005, decay: 0.018 });
    });
  }
  /** 짧은 기계 딸깍 (탄 막대가 뒤집힐 때 등) */
  clack() {
    this._play((t) => {
      this._noiseAt(t, { type: 'bandpass', freq: 1400, q: 3, gain: 0.5, attack: 0.001, decay: 0.06 });
      this._toneAt(t, { type: 'square', freq: 260, gain: 0.08, attack: 0.001, decay: 0.05 });
    });
  }
  /** 톱질 한 번 — (2026-11-14 사용자 2차) 다시 "쇠파이프를 자르는" 느낌: 톱니가 쇠를 긁는 거친 잡음이
   *  쇠파이프의 고유 울림(좁은 대역 1 : 2.76 : 5.4 : 8.93)을 때려 운다. 톱니 걸림은 부드러운 떨림(지지직 없이) */
  sawStroke(dur = 0.15, pull = false) {
    this._play((t) => {
      const ctx = this.ctx;
      const src = ctx.createBufferSource();
      src.buffer = this.noise;
      // 톱니가 하나씩 걸리는 떨림 (사인파라 지지직거리지 않음)
      const trem = ctx.createGain();
      trem.gain.value = 0.6;
      const lfo = ctx.createOscillator();
      lfo.type = 'sine';
      lfo.frequency.setValueAtTime(pull ? 62 : 78, t);
      lfo.frequency.linearRampToValueAtTime(pull ? 72 : 66, t + dur);
      const lg = ctx.createGain();
      lg.gain.value = 0.35;
      lfo.connect(lg).connect(trem.gain);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(pull ? 0.85 : 1, t + dur * 0.3);
      g.gain.linearRampToValueAtTime(0.0001, t + dur);
      src.connect(trem).connect(g);
      // ① 쇠를 긁는 거친 사각 (미는 쪽은 조금 높게)
      const scrape = ctx.createBiquadFilter();
      scrape.type = 'bandpass';
      scrape.frequency.setValueAtTime(pull ? 2300 : 2900, t);
      scrape.frequency.linearRampToValueAtTime(pull ? 2700 : 2400, t + dur);
      scrape.Q.value = 1.4;
      const sg = ctx.createGain();
      sg.gain.value = 0.26;
      g.connect(scrape).connect(sg).connect(this.sfx);
      // ② 쇠파이프 울림: 좁은 대역들이 긁힘에 맞아 운다 (손을 떼도 아주 잠깐 이어짐)
      const F0 = 930 * (0.99 + Math.random() * 0.02);
      for (const [mul, a] of [[1, 0.9], [2.76, 1.0], [5.4, 0.65], [8.93, 0.3]]) {
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.value = F0 * mul;
        bp.Q.value = 34;
        const bg = ctx.createGain();
        bg.gain.value = a * 1.35;
        g.connect(bp).connect(bg).connect(this.sfx);
      }
      src.start(t, Math.random());
      src.stop(t + dur + 0.05);
      lfo.start(t);
      lfo.stop(t + dur + 0.05);
    });
  }
  /** 딜러가 톱으로 총열을 한 번에 그어 벨 때: 슥 + 챙 (쇠가 잘리는 날카로운 소리) */
  sawSlash() {
    if (this._sample('sawSlash', { gain: 0.9 })) return;
    this.sawStroke(0.12, false);
    this._play((t) => {
      const t1 = t + 0.05;
      this._noiseAt(t1, { type: 'highpass', freq: 3500, gain: 0.45, attack: 0.001, decay: 0.07 });
      for (const [f, a, d] of [[1870, 0.07, 0.22], [2930, 0.06, 0.18], [4410, 0.04, 0.12], [6100, 0.025, 0.09]]) this._toneAt(t1, { type: 'triangle', freq: f * (0.98 + Math.random() * 0.04), gain: a, attack: 0.001, decay: d });
    });
  }
  /** 잘린 총열(쇠파이프 토막)이 딱딱한 바닥에 떨어지는 소리. delay = 떨어지는 데 걸리는 시간
   *  (2026-11-14 사용자) 더 맑고 깨끗하게 "땡—", 울림은 아주 살짝만. 쇠막대의 고유 배음(1 : 2.76 : 5.4 : 8.93)을 사인파로,
   *  각 배음은 아주 조금 어긋난 쌍으로 겹쳐 미세하게 맥놀이한다. 튈 때마다 작게 한 번씩 더 */
  metalDrop(delay = 0) {
    this._play((t0) => {
      const F0 = 820 * (0.99 + Math.random() * 0.02);
      const PART = [[1, 0.13, 0.9], [2.76, 0.11, 0.6], [5.4, 0.06, 0.35], [8.93, 0.03, 0.2]];
      const hit = (t, g, pitch = 1) => {
        this._noiseAt(t, { type: 'highpass', freq: 3000, gain: 0.35 * g, attack: 0.001, decay: 0.012 }); // 깨끗한 딱
        this._noiseAt(t, { type: 'lowpass', freq: 500, gain: 0.18 * g, attack: 0.001, decay: 0.04 }); // 바닥이 받는 소리
        for (const [mul, a, d] of PART) {
          const f = F0 * mul * pitch;
          this._toneAt(t, { type: 'sine', freq: f, gain: a * g, attack: 0.001, decay: d * (0.5 + g * 0.5) });
          this._toneAt(t, { type: 'sine', freq: f * 1.004, gain: a * g * 0.5, attack: 0.001, decay: d * (0.5 + g * 0.5) });
        }
      };
      const t = t0 + delay;
      hit(t, 1);
      hit(t + 0.21, 0.4);
      hit(t + 0.34, 0.18);
      hit(t + 0.42, 0.08);
    });
  }
  /** 딜러가 톱 날 끝을 테이블에 박는 소리 (2026-11-14): 음 높이가 변하는 소리 없이 잡음만 — 단단한 나무에 날이 "턱" */
  bladeStab() {
    if (this._sample('bladeStab', { gain: 1 })) return;
    this._play((t) => {
      this._noiseAt(t, { type: 'bandpass', freq: 2400, q: 1.5, gain: 0.3, attack: 0.0005, decay: 0.012 });
      this._noiseAt(t, { type: 'lowpass', freq: 700, gain: 0.8, attack: 0.001, decay: 0.06 });
      this._noiseAt(t, { type: 'lowpass', freq: 200, gain: 0.45, attack: 0.002, decay: 0.1 });
    });
  }
  /** 쇠토막이 테이블에 떨어지는 소리 (2026-11-14 사용자가 고름: 무겁게 쿵) */
  metalThud() {
    this._play((t) => this._noiseAt(t, { type: 'lowpass', freq: 500, gain: 0.8, attack: 0.001, decay: 0.12 }));
  }
  spark() {
    this._play((t) => {
      for (let i = 0; i < 6; i++) {
        this._noiseAt(t + Math.random() * 0.4, { type: 'highpass', freq: 3000 + Math.random() * 3000, gain: 0.25, attack: 0.001, decay: 0.03 });
      }
    });
  }
  zap() {
    this._play((t) => {
      this._toneAt(t, { type: 'square', freq: 2400, freqEnd: 200, gain: 0.15, attack: 0.002, decay: 0.35 });
      this._noiseAt(t, { type: 'highpass', freq: 2500, gain: 0.5, attack: 0.002, decay: 0.25 });
    });
  }
  capPop() {
    this._play((t) => {
      this._toneAt(t, { freq: 700, freqEnd: 250, gain: 0.2, attack: 0.001, decay: 0.08 });
      this._noiseAt(t, { type: 'bandpass', freq: 1500, q: 2, gain: 0.25, attack: 0.001, decay: 0.05 });
    });
  }
  beep() {
    // 전광판 기계에서 직접 나는 전자음 (낡은 피에조 스피커: 살짝 찌그러진 짧은 삑)
    this._play((t) => {
      this._toneAt(t, { type: 'square', freq: 1320, gain: 0.05, attack: 0.002, decay: 0.08 });
      this._toneAt(t, { type: 'square', freq: 1980, gain: 0.012, attack: 0.002, decay: 0.05 });
    });
  }
  /** (51차) 임시 일시정지: 배경음과 효과음(오디오 시계)을 멈춘다 */
  setPaused(on) {
    if (!this.ctx) return;
    if (on) {
      this.ctx.suspend?.();
      this.bgmEl?.pause();
    } else {
      this.ctx.resume?.();
      if (this.bgmEl?.src) this.bgmEl.play().catch(() => {});
    }
  }
  /** (70차 사용자) 돈가방 판을 미는 기계 팔 모터 "위이잉" — sec 초 동안 이어지고 끝에서 잦아든다 */
  servo(sec = 2) {
    this._play((t) => {
      const ctx = this.ctx;
      const out = ctx.createGain();
      out.gain.setValueAtTime(0.0001, t);
      out.gain.exponentialRampToValueAtTime(1, t + 0.18);
      out.gain.setValueAtTime(1, t + Math.max(0.2, sec - 0.3));
      out.gain.exponentialRampToValueAtTime(0.0001, t + sec);
      out.connect(this.sfx);
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 1100;
      lp.connect(out);
      for (const [type, mul, g] of [['sawtooth', 1, 0.05], ['square', 2.01, 0.018]]) {
        const o = ctx.createOscillator();
        o.type = type;
        o.frequency.setValueAtTime(62 * mul, t);
        o.frequency.linearRampToValueAtTime(118 * mul, t + 0.45);
        o.frequency.setValueAtTime(118 * mul, t + Math.max(0.5, sec - 0.45));
        o.frequency.linearRampToValueAtTime(70 * mul, t + sec);
        const gg = ctx.createGain();
        gg.gain.value = g;
        o.connect(gg).connect(lp);
        o.start(t);
        o.stop(t + sec + 0.05);
      }
      const n = ctx.createBufferSource();
      n.buffer = this.noise;
      n.loop = true;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 1600;
      bp.Q.value = 3;
      const ng = ctx.createGain();
      ng.gain.value = 0.06;
      n.connect(bp).connect(ng).connect(out);
      n.start(t);
      n.stop(t + sec + 0.05);
    });
  }
  /** (51차 사용자) 인버터 손잡이가 돌아 걸리는 "철컥": 쇠 걸쇠 두 번(척-컥) + 짧은 쇳소리, 울림 없이 바로 끝 */
  latch() {
    this._play((t) => {
      this._noiseAt(t, { type: 'bandpass', freq: 3200, q: 2.2, gain: 0.32, attack: 0.001, decay: 0.022 });
      this._toneAt(t, { type: 'square', freq: 210, gain: 0.07, attack: 0.001, decay: 0.03 });
      this._noiseAt(t + 0.045, { type: 'bandpass', freq: 1900, q: 1.6, gain: 0.42, attack: 0.001, decay: 0.035 });
      this._toneAt(t + 0.045, { type: 'triangle', freq: 140, gain: 0.12, attack: 0.001, decay: 0.05 });
      for (const [f, g] of [[2480, 0.03], [3910, 0.018], [5230, 0.01]]) this._toneAt(t + 0.045, { type: 'sine', freq: f, gain: g, attack: 0.001, decay: 0.05 });
    });
  }
  /** (51차 사용자) 전광판 목숨이 켜지거나 꺼질 때 한 번 "띵" — 전자식 맑은 한 음 (길게 울리지 않고 0.5초 안에 사라짐) */
  ding() {
    this._play((t) => {
      this._toneAt(t, { type: 'sine', freq: 1568, gain: 0.11, attack: 0.002, decay: 0.42 });
      this._toneAt(t, { type: 'sine', freq: 3136, gain: 0.03, attack: 0.002, decay: 0.2 });
      this._toneAt(t, { type: 'triangle', freq: 784, gain: 0.03, attack: 0.002, decay: 0.3 });
      this._toneAt(t, { type: 'square', freq: 1568, gain: 0.008, attack: 0.001, decay: 0.03 });
    });
  }
  /** 인버터 불빛이 깜빡일 때의 짧은 삐 (hi = 조금 높은 음) */
  blip(hi = 0) {
    this._play((t) => {
      this._toneAt(t, { type: 'square', freq: hi ? 2350 : 1960, gain: 0.045, attack: 0.002, decay: 0.07 });
      this._toneAt(t, { type: 'sine', freq: hi ? 4700 : 3920, gain: 0.012, attack: 0.002, decay: 0.04 });
    });
  }
  /** 메시지 상자에 글자가 하나 찍힐 때의 작은 지직 소리 */
  typeTick() {
    this._play((t) => {
      this._noiseAt(t, { type: 'bandpass', freq: 2600 + Math.random() * 1400, q: 4, gain: 0.07, attack: 0.001, decay: 0.025 });
      this._toneAt(t, { type: 'square', freq: 180 + Math.random() * 60, gain: 0.018, attack: 0.001, decay: 0.03 });
    });
  }
  /** 숨소리 (들이쉬고 내쉰다) — 자신을 겨눌 때 */
  breath() {
    this._play((t) => {
      this._noiseAt(t, { type: 'bandpass', freq: 700, q: 0.8, gain: 0.18, attack: 0.45, decay: 0.35 });
      this._noiseAt(t + 0.9, { type: 'bandpass', freq: 450, q: 0.8, gain: 0.14, attack: 0.15, decay: 0.7 });
    });
  }
  /** 장전: 탄 한 발을 밀어 넣는 "철컥" */
  shellLoad() {
    this._play((t) => {
      this._noiseAt(t, { type: 'bandpass', freq: 2200, q: 2, gain: 0.35, attack: 0.001, decay: 0.05 });
      this._noiseAt(t + 0.07, { type: 'bandpass', freq: 1100, q: 3, gain: 0.45, attack: 0.001, decay: 0.06 });
      this._toneAt(t + 0.07, { type: 'square', freq: 240, gain: 0.07, attack: 0.001, decay: 0.05 });
    });
  }

  // ───────── 대포폰 ─────────
  phoneOpen() {
    this._play((t) => {
      this._noiseAt(t, { type: 'bandpass', freq: 3000, q: 3, gain: 0.4, attack: 0.001, decay: 0.03 });
      this._toneAt(t + 0.02, { type: 'square', freq: 520, gain: 0.08, attack: 0.001, decay: 0.04 });
    });
  }
  /** 화면 잡음 "지지직" */
  phoneStatic(sec = 1.2) {
    this._play((t) => {
      for (let i = 0; i < sec * 22; i++) {
        const dt = i / 22 + Math.random() * 0.03;
        this._noiseAt(t + dt, { type: 'bandpass', freq: 1500 + Math.random() * 4000, q: 1.5, gain: 0.12 + Math.random() * 0.12, attack: 0.001, decay: 0.03 });
      }
      this._toneAt(t, { type: 'square', freq: 62, gain: 0.03, attack: 0.02, decay: sec });
    });
  }
  /** 플라스틱이 뚝 부러진다 */
  phoneSnap() {
    this._play((t) => {
      this._noiseAt(t, { type: 'highpass', freq: 2500, gain: 0.7, attack: 0.001, decay: 0.06 });
      this._noiseAt(t + 0.02, { type: 'bandpass', freq: 900, q: 2, gain: 0.5, attack: 0.001, decay: 0.1 });
      this._toneAt(t, { type: 'square', freq: 400, freqEnd: 120, gain: 0.1, attack: 0.001, decay: 0.08 });
    });
  }

  /** 폰 버튼 한 번 꾹 (작은 플라스틱 딸깍) */
  phoneKey() {
    this._play((t) => {
      this._noiseAt(t, { type: 'bandpass', freq: 4200, q: 4, gain: 0.25, attack: 0.001, decay: 0.012 });
      this._toneAt(t + 0.004, { type: 'triangle', freq: 1800, gain: 0.05, attack: 0.001, decay: 0.02 });
    });
  }
  /** 부러지기 전 플라스틱이 버티며 삐걱 (sec 동안 점점 세게) */
  phoneStrain(sec = 0.8) {
    this._play((t) => {
      const n = Math.round(sec * 30);
      for (let i = 0; i < n; i++) {
        const k = i / n;
        this._noiseAt(t + (i / n) * sec + Math.random() * 0.01, { type: 'bandpass', freq: 1400 + k * 1600 + Math.random() * 500, q: 6, gain: 0.03 + 0.12 * k * k, attack: 0.001, decay: 0.018 });
      }
    });
  }
  /** 가운데 연결 부품이 떨어져 테이블 아래 바닥에 툭 */
  smallPartDrop(delay = 0.5) {
    this._play((t) => {
      this._noiseAt(t + delay, { type: 'bandpass', freq: 2600, q: 3, gain: 0.18, attack: 0.001, decay: 0.03 });
      this._toneAt(t + delay, { type: 'triangle', freq: 1300, gain: 0.04, attack: 0.001, decay: 0.05 });
      this._noiseAt(t + delay + 0.09, { type: 'bandpass', freq: 2300, q: 3, gain: 0.07, attack: 0.001, decay: 0.025 });
    });
  }
  /** 테이블 밑 나무 서랍이 드르륵 (sec 동안). 닫힐 땐 끝에 탁 */
  drawer(sec = 0.45, close = false) {
    this._play((t) => {
      const n = Math.round(sec * 38);
      for (let i = 0; i < n; i++) {
        const dt = (i / n) * sec + Math.random() * 0.008;
        this._noiseAt(t + dt, { type: 'bandpass', freq: 380 + Math.random() * 260, q: 2.5, gain: 0.16 + Math.random() * 0.1, attack: 0.001, decay: 0.022 });
      }
      this._noiseAt(t, { type: 'lowpass', freq: 600, gain: 0.12, attack: 0.03, decay: sec });
      if (close) {
        this._noiseAt(t + sec, { type: 'lowpass', freq: 900, gain: 0.5, attack: 0.001, decay: 0.07 });
        this._toneAt(t + sec, { freq: 140, freqEnd: 90, gain: 0.25, attack: 0.001, decay: 0.08 });
      }
    });
  }
  /** 서랍 속에 폰이 떨어짐 (나무 바닥에 툭) */
  thunkInDrawer() {
    this._play((t) => {
      this._noiseAt(t, { type: 'lowpass', freq: 1400, gain: 0.35, attack: 0.001, decay: 0.05 });
      this._toneAt(t, { freq: 210, freqEnd: 150, gain: 0.18, attack: 0.001, decay: 0.06 });
    });
  }

  // ───────── 지포 라이터 ─────────
  /** 뚜껑을 젖혀 여는 "팅~" (쇠 뚜껑이 맑게 울림) */
  zippoOpen() {
    this._play((t) => {
      this._noiseAt(t, { type: 'highpass', freq: 3000, gain: 0.25, attack: 0.001, decay: 0.015 });
      this._toneAt(t + 0.003, { freq: 2840, gain: 0.13, attack: 0.001, decay: 0.38 });
      this._toneAt(t + 0.003, { freq: 4410, gain: 0.05, attack: 0.001, decay: 0.22 });
      this._toneAt(t + 0.003, { freq: 6260, gain: 0.025, attack: 0.001, decay: 0.12 });
    });
  }
  /** 부싯돌 바퀴를 굴려 불을 켬 (치익) */
  zippoStrike() {
    this._play((t) => {
      this._noiseAt(t, { type: 'bandpass', freq: 5200, q: 1.2, gain: 0.3, attack: 0.002, decay: 0.07 });
      this._noiseAt(t + 0.05, { type: 'lowpass', freq: 900, gain: 0.2, attack: 0.02, decay: 0.25 });
    });
  }
  /** 뚜껑을 닫는 "철컥" */
  zippoClose() {
    this._play((t) => {
      this._noiseAt(t, { type: 'bandpass', freq: 2400, q: 2, gain: 0.35, attack: 0.001, decay: 0.03 });
      this._toneAt(t, { freq: 1900, gain: 0.05, attack: 0.001, decay: 0.08 });
    });
  }

  // ───────── 제세동기 (내가 실탄에 맞았을 때) ─────────
  /** 심전도 "삐———" (sec 동안). 멈추는 함수를 돌려준다 */
  flatline(sec = 1.5) {
    if (!this.ctx) return () => {};
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.value = 1000;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.09, t + 0.02);
    g.gain.setValueAtTime(0.09, t + sec);
    g.gain.linearRampToValueAtTime(0, t + sec + 0.05);
    o.connect(g).connect(this.sfx);
    o.start(t);
    o.stop(t + sec + 0.1);
    return () => {
      const n = ctx.currentTime;
      g.gain.cancelScheduledValues(n);
      g.gain.setValueAtTime(0, n);
      try {
        o.stop(n + 0.01);
      } catch {}
    };
  }
  /** BGM 을 완전히 끊는다 (on=false 면 원래 분위기로 되살린다) */
  silenceBgm(on) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    if (on) {
      this.mood = 'cut'; // 다음에 setMood 를 부르면 되살아난다
      this.clubGain.gain.cancelScheduledValues(t);
      this.clubGain.gain.setValueAtTime(0, t);
    } else this.setMood('normal');
  }
  /** (86차) BGM 을 부드럽게 줄인다 (v=0 이면 끔, sec 초 정도에 걸쳐). 되살리기는 setMood */
  fadeBgm(v = 0, sec = 0.5) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.mood = 'cut';
    this.clubGain.gain.cancelScheduledValues(t);
    this.clubGain.gain.setTargetAtTime(v, t, sec / 3);
  }
  /** "위이잉" 충전음 */
  defibCharge() {
    this._play((t) => {
      this._toneAt(t, { type: 'sine', freq: 500, freqEnd: 3400, gain: 0.12, attack: 0.9, decay: 0.15 });
      this._toneAt(t, { type: 'triangle', freq: 250, freqEnd: 1700, gain: 0.05, attack: 0.9, decay: 0.15 });
    });
  }
  /** "퉁!" 전기 충격 */
  defibShock() {
    this._play((t) => {
      this._toneAt(t, { freq: 75, freqEnd: 30, gain: 1.2, attack: 0.002, decay: 0.45 });
      this._noiseAt(t, { type: 'lowpass', freq: 2500, freqEnd: 150, gain: 1.0, attack: 0.001, decay: 0.35 });
      this._noiseAt(t, { type: 'highpass', freq: 4000, gain: 0.4, attack: 0.001, decay: 0.12 });
    });
  }
  /** 숨을 헉 들이마신다 */
  gasp() {
    this._play((t) => {
      this._noiseAt(t, { type: 'bandpass', freq: 900, freqEnd: 2200, q: 1.2, gain: 0.5, attack: 0.08, decay: 0.35 });
      this._toneAt(t, { type: 'sawtooth', freq: 170, freqEnd: 260, gain: 0.03, attack: 0.05, decay: 0.3 });
    });
  }
}

installSfxVariants(Sound);
