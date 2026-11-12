// 소리: 외부 음원 없이 Web Audio로 직접 만든다.
// - BGM: 벽 너머에서 들리는 듯한 먹먹한 클럽 비트 (lowpass 필터)
// - public/audio/bgm.mp3 파일이 있으면 그 곡을 대신 같은 효과로 재생한다.
// - 분위기(mood): normal / tension / adrenaline / silent

const MOODS = {
  normal: { freq: 450, gain: 0.55, tc: 0.5 },
  tension: { freq: 200, gain: 0.22, tc: 0.4 },
  adrenaline: { freq: 14000, gain: 0.95, tc: 0.12 },
  silent: { freq: 140, gain: 0.04, tc: 0.25 },
};

export class Sound {
  constructor() {
    this.ctx = null;
    this.onBeat = null;
    this.mood = 'normal';
    this.heartTimer = null;
  }

  async init() {
    if (this.ctx) return;
    const ctx = (this.ctx = new (window.AudioContext || window.webkitAudioContext)());
    if (ctx.state === 'suspended') await ctx.resume();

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

  // ───────── BGM 시퀀서 (2026-11-13 새 곡: D단조, 124BPM, 16마디 한 바퀴) ─────────
  // 벽 너머 클럽: 둥둥 울리는 킥과 굴러가는 베이스, 멀리서 울리는 코드, 군중의 웅성거림.
  // 모두 방 울림(리버브)을 거친 뒤 벽(lowpass)으로 먹먹해진다. 12~13마디는 킥이 빠지는 쉬어 가는 구간
  _startSequencer() {
    const ctx = this.ctx;
    const bpm = 124;
    const step = 60 / bpm / 4;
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

    let next = ctx.currentTime + 0.1;
    let i = 0;
    this.seqTimer = setInterval(() => {
      while (next < ctx.currentTime + 0.15) {
        this._step(i, next, step);
        next += step;
        i = (i + 1) % 256;
      }
    }, 30);
  }

  _visualBeat(bpm) {
    setInterval(() => this.onBeat?.(), 60000 / bpm);
  }

  _step(i, t, step) {
    const s = i % 16;
    const bar = Math.floor(i / 16); // 0~15
    const ROOTS = [36.71, 36.71, 29.14, 27.5]; // D D Bb A (아주 낮게)
    const root = ROOTS[Math.floor(bar / 2) % 4];
    const breakBar = bar === 12 || bar === 13;
    if (s % 4 === 0 && !breakBar) {
      this._kick(t);
      const delay = Math.max(0, (t - this.ctx.currentTime) * 1000);
      setTimeout(() => this.onBeat?.(), delay);
    }
    if (s % 4 === 2) this._hat(t, breakBar ? 0.03 : 0.07);
    else if (!breakBar && s % 2 === 1) this._hat(t, 0.02);
    if ((s === 4 || s === 12) && !breakBar) this._clap(t);
    // 굴러가는 베이스: 킥 사이를 채운다
    if (!breakBar && s % 4 !== 0) this._bass(t, root * 2 * (s % 4 === 3 && s > 8 ? 1.5 : 1), step * 0.9);
    // 멀리서 울리는 코드 찌르기 (2마디마다 리듬을 바꾼다)
    const stabAt = bar % 2 === 0 ? [6, 14] : [3, 10];
    if (stabAt.includes(s)) this._stab(t, root * 8, step * 2.5);
    if (s === 0 && bar % 2 === 0) this._pad(t, root * 2, step * 32);
    // 가끔 높은 신스 몇 음 (먼 곳의 멜로디)
    if (bar % 4 === 3 && (s === 0 || s === 6 || s === 12)) this._lead(t, root * 16 * [1, 1.2, 1.5][s / 6], step * 4);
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
  rack() {
    this._play((t) => {
      for (const dt of [0, 0.2]) {
        this._noiseAt(t + dt, { type: 'bandpass', freq: 900, q: 2, gain: 0.7, attack: 0.002, decay: 0.07 });
        this._toneAt(t + dt, { type: 'square', freq: 320, gain: 0.1, attack: 0.001, decay: 0.04 });
      }
    });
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
  stab() {
    this._play((t) => {
      this._noiseAt(t, { type: 'highpass', freq: 2000, gain: 0.4, attack: 0.001, decay: 0.05 });
      this._toneAt(t, { freq: 1400, freqEnd: 300, gain: 0.18, attack: 0.001, decay: 0.12 });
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
  sawStroke() {
    this._play((t) => {
      this._noiseAt(t, { type: 'bandpass', freq: 2600, freqEnd: 1600, q: 3, gain: 0.45, attack: 0.02, decay: 0.16 });
      this._noiseAt(t, { type: 'highpass', freq: 5000, gain: 0.12, attack: 0.02, decay: 0.12 });
    });
  }
  /** 잘린 총열(쇠토막)이 떨어지는 소리 (2026-11-13: 띠링 같은 울림 없이 둔탁한 쇳소리). delay = 떨어지는 데 걸리는 시간 */
  metalDrop(delay = 0) {
    this._play((t0) => {
      const hit = (t, g) => {
        this._noiseAt(t, { type: 'lowpass', freq: 1800, freqEnd: 400, gain: 0.55 * g, attack: 0.001, decay: 0.09 });
        this._noiseAt(t, { type: 'bandpass', freq: 2400, q: 2.5, gain: 0.25 * g, attack: 0.001, decay: 0.05 });
        // 쇠 파이프의 짧은 울림 (배음이 고르지 않고 금방 죽는다)
        for (const [f, a] of [[410, 0.1], [1130, 0.06], [2290, 0.035]]) this._toneAt(t, { type: 'square', freq: f * (0.97 + Math.random() * 0.06), gain: a * g, attack: 0.001, decay: 0.07 });
        this._toneAt(t, { freq: 120, freqEnd: 60, gain: 0.25 * g, attack: 0.001, decay: 0.08 });
      };
      const t = t0 + delay;
      hit(t, 1);
      hit(t + 0.16, 0.45); // 한 번 튀고
      for (let i = 0; i < 4; i++) this._noiseAt(t + 0.27 + i * 0.045 + Math.random() * 0.02, { type: 'bandpass', freq: 1500 + Math.random() * 900, q: 2, gain: 0.12 * (1 - i * 0.2), attack: 0.001, decay: 0.03 }); // 데구루루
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
    // 전광판 깜빡임: 삐 소리 대신 낡은 전기 장치의 지직
    this._play((t) => {
      this._noiseAt(t, { type: 'bandpass', freq: 1200, q: 3, gain: 0.12, attack: 0.001, decay: 0.05 });
      this._toneAt(t, { type: 'square', freq: 110, gain: 0.04, attack: 0.001, decay: 0.06 });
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
