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

  // ───────── BGM 시퀀서 (A단조, 122BPM) ─────────
  _startSequencer() {
    const ctx = this.ctx;
    const bpm = 122;
    const step = 60 / bpm / 4;
    let next = ctx.currentTime + 0.1;
    let i = 0;
    this.seqTimer = setInterval(() => {
      while (next < ctx.currentTime + 0.15) {
        this._step(i, next, step);
        next += step;
        i = (i + 1) % 64;
      }
    }, 30);
  }

  _visualBeat(bpm) {
    setInterval(() => this.onBeat?.(), 60000 / bpm);
  }

  _step(i, t, step) {
    const s = i % 16;
    const bar = Math.floor(i / 16);
    const roots = [55, 55, 43.65, 49]; // A A F G
    if (s % 4 === 0) {
      this._kick(t);
      const delay = Math.max(0, (t - this.ctx.currentTime) * 1000);
      setTimeout(() => this.onBeat?.(), delay);
    }
    if (s % 4 === 2) this._hat(t, 0.06);
    else if (s % 2 === 1) this._hat(t, 0.025);
    if (s === 4 || s === 12) this._clap(t);
    if (s % 4 === 2 || s === 7 || s === 15) this._bass(t, roots[bar] * (s === 15 ? 2 : 1), step * 1.7);
    if (s === 0) this._pad(t, roots[bar], step * 16);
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
    o.frequency.setValueAtTime(150, t);
    o.frequency.exponentialRampToValueAtTime(42, t + 0.12);
    this._env(g, t, 1, 0.004, 0.35);
    o.connect(g).connect(this.clubIn);
    o.start(t);
    o.stop(t + 0.4);
  }
  _hat(t, vol) {
    this._noiseAt(t, { type: 'highpass', freq: 7500, gain: vol, attack: 0.002, decay: 0.04, out: this.clubIn });
  }
  _clap(t) {
    this._noiseAt(t, { type: 'bandpass', freq: 1500, q: 1, gain: 0.25, attack: 0.003, decay: 0.12, out: this.clubIn });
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
    this._env(g, t, 0.35, 0.01, dur);
    o.connect(f).connect(g).connect(this.clubIn);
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
    f.connect(g).connect(this.clubIn);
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
    this._play((t) => {
      this._toneAt(t, { freq: 523, freqEnd: 784, gain: 0.14, attack: 0.02, decay: 0.45 });
      this._toneAt(t + 0.1, { freq: 659, freqEnd: 1046, gain: 0.1, attack: 0.02, decay: 0.45 });
    });
  }
  bad() {
    this._play((t) => this._toneAt(t, { type: 'square', freq: 220, freqEnd: 70, gain: 0.12, attack: 0.005, decay: 0.45 }));
  }
  clank() {
    this._play((t) => {
      this._toneAt(t, { type: 'square', freq: 230, gain: 0.15, attack: 0.001, decay: 0.1 });
      this._toneAt(t, { type: 'triangle', freq: 1300, gain: 0.14, attack: 0.001, decay: 0.3 });
      this._noiseAt(t, { type: 'bandpass', freq: 3200, q: 3, gain: 0.4, attack: 0.001, decay: 0.12 });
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
  metalDrop() {
    this._play((t) => {
      this._toneAt(t, { type: 'triangle', freq: 1900, gain: 0.12, attack: 0.001, decay: 0.4 });
      this._toneAt(t + 0.15, { type: 'triangle', freq: 1700, gain: 0.06, attack: 0.001, decay: 0.3 });
      this._noiseAt(t, { type: 'bandpass', freq: 3000, q: 4, gain: 0.25, attack: 0.001, decay: 0.08 });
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
    this._play((t) => this._toneAt(t, { type: 'square', freq: 1320, gain: 0.05, attack: 0.002, decay: 0.08 }));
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
