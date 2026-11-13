// 소리: 외부 음원 없이 Web Audio로 직접 만든다.
// - BGM: 벽 너머에서 들리는 듯한 먹먹한 클럽 비트 (lowpass 필터)
// - public/audio/bgm.mp3 파일이 있으면 그 곡을 대신 같은 효과로 재생한다.
// - 분위기(mood): normal / tension / adrenaline / silent

import { installSfxVariants } from './sfxVariants.js';

const MOODS = {
  normal: { freq: 750, gain: 0.55, tc: 0.5 }, // (2026-11-14) 450 은 너무 먹먹해서 곡마다 차이가 안 들렸다
  tension: { freq: 200, gain: 0.22, tc: 0.4 },
  adrenaline: { freq: 14000, gain: 0.95, tc: 0.12 },
  silent: { freq: 140, gain: 0.04, tc: 0.25 },
};


// ───────── BGM 곡 목록: tracks.js ─────────
import { TRACKS } from './tracks.js';
export { TRACKS };

export class Sound {
  constructor() {
    this.ctx = null;
    this.onBeat = null;
    this.mood = 'normal';
    this.heartTimer = null;
    this.track = 0;
    this.loadSfxPick(); // 효과음 후보 고른 번호 (sfxVariants.js)
  }

  async init() {
    if (this.ctx) return;
    const ctx = (this.ctx = new (window.AudioContext || window.webkitAudioContext)());
    if (ctx.state === 'suspended') await ctx.resume();
    // (2026-11-13 사용자) 휴대폰에서 잠깐 백그라운드로 나갔다 오면 소리가 끊긴 채였다 →
    // 돌아오면(화면 다시 보임·포커스·첫 터치) 오디오를 다시 깨운다. iOS 는 'interrupted' 상태가 되기도 한다
    const wake = () => {
      if (document.visibilityState === 'hidden') return;
      if (ctx.state !== 'running') ctx.resume().catch(() => {});
    };
    document.addEventListener('visibilitychange', wake);
    window.addEventListener('pageshow', wake);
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

    this.clubIn = ctx.createGain();
    this.clubFilter = ctx.createBiquadFilter();
    this.clubFilter.type = 'lowpass';
    this.clubFilter.Q.value = 0.8;
    this.clubGain = ctx.createGain();
    this.clubIn.connect(this.clubFilter);
    this.clubFilter.connect(this.clubGain);
    this.clubGain.connect(this.master);

    const len = ctx.sampleRate * 2;
    this.noise = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;

    const custom = await this._loadCustom('/audio/bgm.mp3');
    if (custom) {
      const src = ctx.createBufferSource();
      src.buffer = custom;
      src.loop = true;
      src.connect(this.clubIn);
      src.start();
      this.usingCustom = true;
      this._visualBeat(120);
    } else {
      this._startSequencer();
    }
    this.setMood('normal');
  }

  async _loadCustom(url) {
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

  setMood(mood) {
    this.mood = mood;
    if (!this.ctx) return;
    const m = MOODS[mood];
    const t = this.ctx.currentTime;
    this.clubFilter.frequency.setTargetAtTime(m.freq, t, m.tc);
    this.clubGain.gain.setTargetAtTime(m.gain, t, m.tc);
    if (mood === 'adrenaline') this._heartLoop(true);
    else this._heartLoop(false);
  }

  _heartLoop(on) {
    clearInterval(this.heartTimer);
    this.heartTimer = null;
    if (on) {
      this.heartbeat();
      this.heartTimer = setInterval(() => this.heartbeat(), 620);
    }
  }

  // ───────── BGM 시퀀서 ─────────
  // (2026-11-14 사용자) 곡 5개 중에서 고른다 (시작 화면 오른쪽 위). 1번(예전 첫 곡)이 기본.
  // 모든 곡은 방 울림(리버브)을 거친 뒤 벽(lowpass)으로 먹먹해진다 — 벽 너머 클럽
  setTrack(n) {
    this.track = Math.max(0, Math.min(TRACKS.length - 1, n | 0));
    if (this.seqTimer) this._runSeq();
  }
  _startSequencer() {
    const ctx = this.ctx;
    // 방 울림: 짧은 잔향을 만든다
    const len = Math.floor(ctx.sampleRate * 1.6);
    const ir = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = ir.getChannelData(ch);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3.2);
    }
    this.room = ctx.createConvolver();
    this.room.buffer = ir;
    const wet = ctx.createGain();
    wet.gain.value = 0.35;
    this.room.connect(wet).connect(this.clubIn);
    this.bus = ctx.createGain(); // 악기 → (바로 + 울림) → 벽
    this.bus.connect(this.clubIn);
    this.bus.connect(this.room);
    this.pump = ctx.createGain(); // 킥마다 눌렸다 올라오는 악기들 (사이드체인)
    this.pump.connect(this.bus);
    // 군중의 웅성거림 (계속)
    const crowd = ctx.createBufferSource();
    crowd.buffer = this.noise;
    crowd.loop = true;
    const cf = ctx.createBiquadFilter();
    cf.type = 'bandpass';
    cf.frequency.value = 420;
    cf.Q.value = 0.6;
    const cg = ctx.createGain();
    cg.gain.value = 0.05;
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.13;
    const lg = ctx.createGain();
    lg.gain.value = 0.02;
    lfo.connect(lg).connect(cg.gain);
    crowd.connect(cf).connect(cg).connect(this.bus);
    crowd.start();
    lfo.start();
    this._runSeq();
  }
  _runSeq() {
    const ctx = this.ctx;
    clearInterval(this.seqTimer);
    const tr = TRACKS[this.track ?? 0];
    const step = 60 / tr.bpm / 4;
    let next = ctx.currentTime + 0.1;
    let i = 0;
    this.seqTimer = setInterval(() => {
      // 백그라운드에서 타이머가 멈췄다 돌아오면 밀린 박자를 한꺼번에 몰아 치지 않고, 지금부터 이어서 친다
      if (next < ctx.currentTime - 0.05) {
        const skip = Math.ceil((ctx.currentTime + 0.05 - next) / step);
        next += skip * step;
        i = (i + skip) % tr.steps;
      }
      while (next < ctx.currentTime + 0.15) {
        tr.play.call(this, i % 16, Math.floor(i / 16), next, step);
        next += step;
        i = (i + 1) % tr.steps;
      }
    }, 30);
  }

  _visualBeat(bpm) {
    setInterval(() => this.onBeat?.(), 60000 / bpm);
  }
  /** 화면의 박자 표시 (킥에 맞춰) */
  _beat(t) {
    const delay = Math.max(0, (t - this.ctx.currentTime) * 1000);
    setTimeout(() => this.onBeat?.(), delay);
  }
  _kickBeat(t) {
    this._kick(t);
    this._beat(t);
  }
  _stab(t, freq, dur) {
    const ctx = this.ctx;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(2200, t);
    f.frequency.exponentialRampToValueAtTime(500, t + dur);
    const g = ctx.createGain();
    this._env(g, t, 0.07, 0.005, dur);
    f.connect(g).connect(this.bus);
    for (const m of [1, 1.19, 1.5]) {
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = freq * m;
      o.detune.value = (Math.random() - 0.5) * 14;
      o.connect(f);
      o.start(t);
      o.stop(t + dur + 0.05);
    }
  }
  _lead(t, freq, dur) {
    const ctx = this.ctx;
    const o = ctx.createOscillator();
    o.type = 'square';
    o.frequency.value = freq;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 1400;
    const g = ctx.createGain();
    this._env(g, t, 0.03, 0.02, dur);
    o.connect(f).connect(g).connect(this.bus);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  // ───────── 클럽 악기 (tracks.js 에서 씀) ─────────
  _openHat(t, vol) {
    this._noiseAt(t, { type: 'highpass', freq: 7000, gain: vol, attack: 0.002, decay: 0.22, out: this.bus });
  }
  /** 스네어: 몸통(낮은 잡음) + 줄 소리(밝은 잡음). body=false 면 가벼운 고스트 노트 */
  _snare(t, g, body = true) {
    this._noiseAt(t, { type: 'bandpass', freq: 2200, q: 0.8, gain: g, attack: 0.001, decay: 0.13, out: this.bus });
    if (body) this._noiseAt(t, { type: 'lowpass', freq: 400, gain: g * 0.9, attack: 0.001, decay: 0.08, out: this.bus });
  }
  /** 애시드(303) 한 음: 톱니파 + 공명 큰 lowpass 가 확 열렸다 닫힘. acc = 강세 */
  _acid(t, freq, dur, cut, acc = 0) {
    const ctx = this.ctx;
    const o = ctx.createOscillator();
    o.type = 'sawtooth';
    o.frequency.value = freq;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.Q.value = acc ? 16 : 11;
    f.frequency.setValueAtTime(cut * (acc ? 4.5 : 2.6), t);
    f.frequency.exponentialRampToValueAtTime(Math.max(120, cut * 0.6), t + dur);
    const g = ctx.createGain();
    this._env(g, t, acc ? 0.13 : 0.08, 0.003, dur);
    o.connect(f).connect(g).connect(this.bus);
    o.start(t);
    o.stop(t + dur + 0.05);
  }
  /** 슈퍼소 화음: 음마다 톱니파 5개를 조금씩 어긋나게 → 넓고 번쩍이는 소리. 사이드체인(pump)을 거친다 */
  _supersaw(t, freqs, dur, gain = 0.05) {
    const ctx = this.ctx;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 3200;
    const g = ctx.createGain();
    this._env(g, t, gain, 0.004, dur);
    f.connect(g).connect(this.pump ?? this.bus);
    for (const fr of freqs) {
      for (const det of [-24, -11, 0, 11, 24]) {
        const o = ctx.createOscillator();
        o.type = 'sawtooth';
        o.frequency.value = fr;
        o.detune.value = det;
        o.connect(f);
        o.start(t);
        o.stop(t + dur + 0.05);
      }
    }
  }
  /** 짧게 튕기는 신스 음 (아르페지오) */
  _pluck(t, freq, dur, gain = 0.05) {
    const ctx = this.ctx;
    const o = ctx.createOscillator();
    o.type = 'square';
    o.frequency.value = freq;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(5000, t);
    f.frequency.exponentialRampToValueAtTime(700, t + dur);
    const g = ctx.createGain();
    this._env(g, t, gain, 0.002, dur);
    o.connect(f).connect(g).connect(this.pump ?? this.bus);
    o.start(t);
    o.stop(t + dur + 0.05);
  }
  /** 리스 베이스: 어긋난 톱니파 둘이 맥놀이하며 으르렁 */
  _reese(t, freq, dur) {
    const ctx = this.ctx;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(380, t);
    f.frequency.linearRampToValueAtTime(700, t + dur * 0.5);
    f.frequency.linearRampToValueAtTime(300, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.28, t + 0.02);
    g.gain.setValueAtTime(0.28, t + dur * 0.8);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    f.connect(g).connect(this.bus);
    for (const det of [-18, 18]) {
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = freq;
      o.detune.value = det;
      o.connect(f);
      o.start(t);
      o.stop(t + dur + 0.05);
    }
  }
  /** 사이렌 리드: 떨리는(비브라토) 날카로운 사각파 — 하드스타일의 울부짖는 멜로디 */
  _siren(t, freq, dur, gain = 1) {
    const ctx = this.ctx;
    const o = ctx.createOscillator();
    o.type = 'square';
    o.frequency.value = freq;
    const v = ctx.createOscillator();
    v.frequency.value = 6.5;
    const vg = ctx.createGain();
    vg.gain.value = freq * 0.012;
    v.connect(vg).connect(o.frequency);
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = freq * 2;
    f.Q.value = 1.2;
    const g = ctx.createGain();
    this._env(g, t, 0.06 * gain, 0.01, dur);
    o.connect(f).connect(g).connect(this.pump ?? this.bus);
    for (const x of [o, v]) {
      x.start(t);
      x.stop(t + dur + 0.05);
    }
  }
  /** 찌그러진 하드스타일 킥 */
  _hardKick(t) {
    const ctx = this.ctx;
    if (!this._shaper) {
      this._shaper = ctx.createWaveShaper();
      const c = new Float32Array(1024);
      for (let i = 0; i < 1024; i++) c[i] = Math.tanh((i / 511.5 - 1) * 6);
      this._shaper.curve = c;
      const sg = ctx.createGain();
      sg.gain.value = 0.5;
      this._shaper.connect(sg).connect(this.bus);
    }
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.frequency.setValueAtTime(220, t);
    o.frequency.exponentialRampToValueAtTime(48, t + 0.09);
    this._env(g, t, 1, 0.003, 0.32);
    o.connect(g).connect(this._shaper);
    o.start(t);
    o.stop(t + 0.36);
    this._beat(t);
  }
  /** 사이드체인: 킥 순간 pump 를 눌렀다가 dur 동안 다시 올린다 */
  _duck(t, dur) {
    if (!this.pump) return;
    const g = this.pump.gain;
    g.cancelScheduledValues(t);
    g.setValueAtTime(0.15, t);
    g.linearRampToValueAtTime(1, t + dur);
  }
  /** 문 너머 군중의 환호: 여러 목소리 대역이 부풀었다 가라앉는다 */
  _crowd(t, dur) {
    for (const [f, q, gg] of [[500, 0.8, 0.12], [900, 1, 0.1], [1600, 1.2, 0.06]]) {
      this._noiseAt(t, { type: 'bandpass', freq: f, q, gain: gg, attack: dur * 0.35, decay: dur * 0.65, out: this.bus });
    }
  }

  _env(gainNode, t, peak, attack, decay) {
    const g = gainNode.gain;
    g.setValueAtTime(0.0001, t);
    g.exponentialRampToValueAtTime(peak, t + attack);
    g.exponentialRampToValueAtTime(0.0001, t + attack + decay);
  }

  _kick(t) {
    const ctx = this.ctx;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.frequency.setValueAtTime(130, t);
    o.frequency.exponentialRampToValueAtTime(38, t + 0.14);
    this._env(g, t, 1.1, 0.004, 0.45);
    o.connect(g).connect(this.bus ?? this.clubIn);
    o.start(t);
    o.stop(t + 0.4);
  }
  _hat(t, vol) {
    this._noiseAt(t, { type: 'highpass', freq: 7500, gain: vol, attack: 0.002, decay: 0.05, out: this.bus ?? this.clubIn });
  }
  _clap(t) {
    this._noiseAt(t, { type: 'bandpass', freq: 1300, q: 0.9, gain: 0.28, attack: 0.003, decay: 0.16, out: this.bus ?? this.clubIn });
  }
  _bass(t, freq, dur) {
    const ctx = this.ctx;
    const o = ctx.createOscillator();
    o.type = 'sawtooth';
    o.frequency.value = freq;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(600, t);
    f.frequency.exponentialRampToValueAtTime(120, t + dur);
    const g = ctx.createGain();
    this._env(g, t, 0.3, 0.008, dur);
    o.connect(f).connect(g).connect(this.bus ?? this.clubIn);
    o.start(t);
    o.stop(t + dur + 0.05);
  }
  _pad(t, root, dur) {
    const ctx = this.ctx;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 900;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.05, t + 0.6);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    f.connect(g).connect(this.bus ?? this.clubIn);
    for (const mult of [4, 4 * 1.2, 4 * 1.5]) {
      for (const det of [-6, 6]) {
        const o = ctx.createOscillator();
        o.type = 'sawtooth';
        o.frequency.value = root * mult;
        o.detune.value = det;
        o.connect(f);
        o.start(t);
        o.stop(t + dur + 0.05);
      }
    }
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
  shot() {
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
    const t = this.ctx.currentTime;
    const cut = this.ctx.createGain();
    cut.gain.setValueAtTime(1, t);
    cut.gain.setValueAtTime(1, t + sec);
    cut.gain.linearRampToValueAtTime(0, t + sec + 0.004);
    cut.connect(this.sfx);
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
    // 수갑 철컥: 기계식 짧은 쇳소리 (울리는 음 없이)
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
    this._play((t) => {
      this._toneAt(t, { freq: 220, freqEnd: 110, gain: 0.35, attack: 0.01, decay: 0.12 });
      this._toneAt(t + 0.25, { freq: 200, freqEnd: 100, gain: 0.3, attack: 0.01, decay: 0.12 });
    });
  }
  /** 깨진 유리를 나무에 콱 박아 넣는 소리: 둔탁한 나무 충격 + 유리가 갈리며 으스러지는 소리 */
  /** 깨진 돋보기를 테두리에 꽂는 소리 (2026-11-14 사용자): 찢어지는 나무가 아니라, 단단하게 가공된 나무에 마체테로 한 번 "턱!" 찍는 둔탁한 소리.
   *  짧은 날카로운 닿음 + 단단한 나무 몸통의 짧은 울림(낮은 두 음이 빠르게 죽음) + 아주 짧은 낮은 쿵 */
  glassStab() {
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
    this._play((t) => {
      this._noiseAt(t, { type: 'bandpass', freq: 1400, q: 3, gain: 0.5, attack: 0.001, decay: 0.06 });
      this._toneAt(t, { type: 'square', freq: 260, gain: 0.08, attack: 0.001, decay: 0.05 });
    });
  }
  /** 톱질 한 번 (2026-11-14 사용자: 사각사각이 아니라 톱이 큰 쇠파이프를 긁으며 써는 소리).
   *  톱니가 쇠를 긁는 거친 잡음이 쇠파이프의 고유 울림(음이 고르지 않은 배음, 날카롭게 좁은 대역)을 때려 "끼잉-" 하고 울리고,
   *  톱니 하나하나가 걸리는 덜컥임이 그 위를 잘게 끊는다. 손을 떼면 파이프가 아주 짧게 남아 운다 */
  sawStroke(dur = 0.15, pull = false) {
    this._play((t) => {
      const ctx = this.ctx;
      const src = ctx.createBufferSource();
      src.buffer = this.noise;
      // 톱니 걸림: 빠른 사각파 떨림
      const trem = ctx.createGain();
      trem.gain.value = 0.5;
      const lfo = ctx.createOscillator();
      lfo.type = 'square';
      lfo.frequency.setValueAtTime(pull ? 70 : 88, t);
      lfo.frequency.linearRampToValueAtTime(pull ? 80 : 74, t + dur);
      const lg = ctx.createGain();
      lg.gain.value = 0.45;
      lfo.connect(lg).connect(trem.gain);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(pull ? 0.8 : 1, t + dur * 0.25);
      g.gain.linearRampToValueAtTime(0.0001, t + dur);
      src.connect(trem).connect(g);
      // ① 쇠를 긁는 거친 소리 (넓은 대역, 미는 쪽은 조금 높게)
      const scrape = ctx.createBiquadFilter();
      scrape.type = 'bandpass';
      scrape.frequency.setValueAtTime(pull ? 2200 : 2800, t);
      scrape.frequency.linearRampToValueAtTime(pull ? 2600 : 2300, t + dur);
      scrape.Q.value = 1.6;
      const sg = ctx.createGain();
      sg.gain.value = 0.22;
      g.connect(scrape).connect(sg).connect(this.sfx);
      // ② 쇠파이프 울림: 좁은 대역들이 잡음에 맞아 운다 (대역이 좁아 손을 떼도 아주 잠깐 이어진다)
      const F0 = 930 * (0.99 + Math.random() * 0.02);
      for (const [mul, a] of [[1, 0.9], [2.76, 1.0], [5.4, 0.7], [8.93, 0.35]]) {
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.value = F0 * mul;
        bp.Q.value = 38;
        const bg = ctx.createGain();
        bg.gain.value = a * 1.4;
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
    this._play((t) => {
      this._noiseAt(t, { type: 'bandpass', freq: 2400, q: 1.5, gain: 0.3, attack: 0.0005, decay: 0.012 });
      this._noiseAt(t, { type: 'lowpass', freq: 700, gain: 0.8, attack: 0.001, decay: 0.06 });
      this._noiseAt(t, { type: 'lowpass', freq: 200, gain: 0.45, attack: 0.002, decay: 0.1 });
    });
  }
  /** 쇠토막이 펠트 위에 툭 떨어져 밀리는 소리 */
  metalThud() {
    this._play((t) => {
      this._noiseAt(t, { type: 'lowpass', freq: 900, gain: 0.5, attack: 0.001, decay: 0.08 });
      this._toneAt(t, { type: 'square', freq: 330, gain: 0.05, attack: 0.001, decay: 0.05 });
      this._noiseAt(t + 0.05, { type: 'bandpass', freq: 700, q: 1, gain: 0.12, attack: 0.02, decay: 0.15 });
    });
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
      this._heartLoop(false);
    } else this.setMood('normal');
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
