// 효과음 후보 (2026-11-14 사용자): 테스트 모드 오른쪽 "🔊 효과음 고르기" 패널에서 소리마다 여러 후보를 들어 보고 고른다.
// 0번 = 지금 소리(Sound 클래스에 원래 있는 것), 1번부터 = 여기 후보. 고른 번호는 localStorage 'sfxPick2' 에 기억하고,
// 게임 안에서도 그 후보로 바뀌어 들린다. 사용자가 번호를 알려 주면 그 소리를 기본으로 굳힌다.
// 모든 후보는 음 높이가 미끄러지는 "뾱" 소리를 쓰지 않는다 (잡음 + 높이가 고정된 짧은 음만).

const rnd = (a, b) => a + Math.random() * (b - a);

/**
 * (2026-11-15 사용자) 합성 총소리 — 산탄총 한 발: 아주 짧은 탁(초고음 잡음) + 폭발 몸통(넓은 잡음이 빠르게 어두워짐)
 * + 가슴을 치는 저음(사인, 높이 고정에 가깝게 짧게) + 방 울림 꼬리(어두운 잡음이 길게, 반사 몇 번).
 * style 마다 비율·길이만 다르다. out = 보낼 곳(없으면 효과음 버스)
 */
const SHOT_SYNTH = {
  heavy: { crack: 0.9, body: 1.5, bodyF: 3600, bodyEnd: 160, bodyDec: 0.45, thump: 1.25, thumpF: 68, thumpDec: 0.42, tail: 0.5, tailDec: 1.1, tailF: 700, refl: 3 },
  crack: { crack: 1.6, body: 1.0, bodyF: 7000, bodyEnd: 500, bodyDec: 0.22, thump: 0.6, thumpF: 95, thumpDec: 0.2, tail: 0.3, tailDec: 0.6, tailF: 1500, refl: 2 },
  room: { crack: 0.8, body: 1.3, bodyF: 4200, bodyEnd: 220, bodyDec: 0.35, thump: 1.0, thumpF: 75, thumpDec: 0.35, tail: 0.9, tailDec: 1.7, tailF: 900, refl: 6 },
  muffled: { crack: 0.25, body: 1.5, bodyF: 1300, bodyEnd: 120, bodyDec: 0.5, thump: 1.4, thumpF: 60, thumpDec: 0.5, tail: 0.5, tailDec: 1.2, tailF: 380, refl: 3 },
  boom: { crack: 0.7, body: 1.2, bodyF: 2600, bodyEnd: 90, bodyDec: 0.6, thump: 1.7, thumpF: 52, thumpDec: 0.7, tail: 0.4, tailDec: 1.4, tailF: 500, refl: 2 },
};
export function synthShot(snd, t, style, out) {
  const S = SHOT_SYNTH[style];
  const o = out ?? snd.sfx;
  snd._noiseAt(t, { type: 'highpass', freq: 3500, gain: S.crack, attack: 0.0005, decay: 0.018, out: o });
  snd._noiseAt(t, { type: 'bandpass', freq: 2200, q: 0.8, gain: S.crack * 0.6, attack: 0.0008, decay: 0.05, out: o });
  snd._noiseAt(t + 0.002, { type: 'lowpass', freq: S.bodyF, freqEnd: S.bodyEnd, gain: S.body, attack: 0.002, decay: S.bodyDec, out: o });
  snd._toneTo(o, t + 0.002, { freq: S.thumpF * 1.35, freqEnd: S.thumpF, gain: S.thump, attack: 0.002, decay: S.thumpDec });
  snd._toneTo(o, t + 0.004, { type: 'triangle', freq: S.thumpF * 2.1, freqEnd: S.thumpF * 1.6, gain: S.thump * 0.25, attack: 0.002, decay: S.thumpDec * 0.5 });
  snd._noiseAt(t + 0.03, { type: 'lowpass', freq: S.tailF, gain: S.tail, attack: 0.03, decay: S.tailDec, out: o });
  // 벽에 맞고 돌아오는 짧은 반사들 (점점 작고 어둡게)
  for (let i = 1; i <= S.refl; i++) {
    const d = 0.045 * i + Math.random() * 0.02;
    snd._noiseAt(t + d, { type: 'lowpass', freq: S.bodyF * 0.45 / i, gain: (S.body * 0.28) / i, attack: 0.002, decay: 0.12, out: o });
  }
}
/** 효과음 버스로 보내되 sec 초 뒤 뚝 끊기는 출구 (맞았을 때 암전 직전) */
function cutOut(snd, sec) {
  const t = snd.ctx.currentTime;
  const cut = snd.ctx.createGain();
  cut.gain.setValueAtTime(1, t);
  cut.gain.setValueAtTime(1, t + sec);
  cut.gain.linearRampToValueAtTime(0, t + sec + 0.004);
  cut.connect(snd.sfx);
  return cut;
}

/** 잡음을 떨림(톱니 걸림)으로 잘게 끊어 여러 대역으로 보낸다 — 톱질 계열 공용 */
function scrape(snd, t, dur, { bands = [[2600, 1.6, 0.25]], lfo = 80, depth = 0.45, pipes = [], pipeQ = 38, peak = 1 } = {}) {
  const ctx = snd.ctx;
  const src = ctx.createBufferSource();
  src.buffer = snd.noise;
  const trem = ctx.createGain();
  trem.gain.value = 0.5;
  const o = ctx.createOscillator();
  o.type = 'square';
  o.frequency.value = lfo;
  const lg = ctx.createGain();
  lg.gain.value = depth;
  o.connect(lg).connect(trem.gain);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(peak, t + dur * 0.25);
  g.gain.linearRampToValueAtTime(0.0001, t + dur);
  src.connect(trem).connect(g);
  for (const [f, q, a] of bands) {
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = f;
    bp.Q.value = q;
    const bg = ctx.createGain();
    bg.gain.value = a;
    g.connect(bp).connect(bg).connect(snd.sfx);
  }
  for (const [f, a] of pipes) {
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = f;
    bp.Q.value = pipeQ;
    const bg = ctx.createGain();
    bg.gain.value = a;
    g.connect(bp).connect(bg).connect(snd.sfx);
  }
  src.start(t, Math.random());
  src.stop(t + dur + 0.05);
  o.start(t);
  o.stop(t + dur + 0.05);
}
/** 잘게 부서지는 소리: 아주 짧은 잡음 알갱이 n 개를 len 초 동안 흩뿌린다 */
function grains(snd, t, n, len, { f0 = 2500, f1 = 6000, gain = 0.2, q = 3 } = {}) {
  for (let i = 0; i < n; i++) {
    const at = t + Math.pow(Math.random(), 1.6) * len;
    snd._noiseAt(at, { type: 'bandpass', freq: rnd(f0, f1), q, gain: gain * rnd(0.4, 1), attack: 0.0005, decay: rnd(0.006, 0.02) });
  }
}
/** 쇠막대 고유 배음(1 : 2.76 : 5.4 : 8.93)을 사인으로 한 번 친다 */
function bar(snd, t, F0, g, dec = 1) {
  for (const [m, a, d] of [[1, 0.13, 0.9], [2.76, 0.11, 0.6], [5.4, 0.06, 0.35], [8.93, 0.03, 0.2]]) {
    snd._toneAt(t, { freq: F0 * m, gain: a * g, attack: 0.001, decay: d * dec });
  }
}

/**
 * key = Sound 의 메서드 이름. label = 패널에 보일 이름. demo(snd) = [들어보기] 때 부르는 방법.
 * list = 후보들 [{ name, fn(...원래 인자) }] — fn 의 this 는 Sound
 */
export const SFX = {
  // 총소리: 0 = 보내 준 파일을 뭉개고 음을 빠르게 떨어뜨려 짧게. 1~3 = 파일 다르게, 4~ = 합성 (2026-11-15 사용자: 여러 후보 비교)
  shot: {
    label: '🔫 총소리',
    demo: (s) => s.shot(),
    list: [
      { name: '파일 그대로 (보내 준 mp3)', fn(out) { this._shotFile({ crush: false, drop: false, out }); } },
      { name: '파일 뭉개기만', fn(out) { this._shotFile({ crush: true, drop: false, out }); } },
      { name: '파일 음 떨어뜨리기만 (짧게)', fn(out) { this._shotFile({ crush: false, drop: true, out }); } },
      { name: '합성: 묵직한 산탄총', fn(out) { this._play((t) => synthShot(this, t, 'heavy', out)); } },
      { name: '합성: 날카로운 크랙', fn(out) { this._play((t) => synthShot(this, t, 'crack', out)); } },
      { name: '합성: 지하실 울림 길게', fn(out) { this._play((t) => synthShot(this, t, 'room', out)); } },
      { name: '합성: 벽 너머처럼 먹먹', fn(out) { this._play((t) => synthShot(this, t, 'muffled', out)); } },
      { name: '합성: 쿵 하는 대포 저음', fn(out) { this._play((t) => synthShot(this, t, 'boom', out)); } },
      {
        name: '파일 그대로 + 합성 저음 보강',
        fn(out) {
          this._shotFile({ crush: false, drop: false, out, gain: 0.9 });
          this._play((t) => {
            const o = out ?? this.sfx;
            this._toneTo(o, t + 0.002, { freq: 80, freqEnd: 55, gain: 1.2, attack: 0.002, decay: 0.45 });
          });
        },
      },
    ],
  },
  // 내가 맞았을 때 "빵"이 아주 잠깐 들리고 뚝 끊기는 소리 (0 = 지금: 합성 묵직한 산탄총 짧게 — 2026-11-15 사용자 선택)
  shotCut: {
    label: '💥 맞을 때 잠깐 들리는 총소리',
    demo: (s) => s.shotCut(0.1),
    list: [
      { name: '파일 그대로 짧게 (보내 준 mp3)', fn(sec = 0.16) { this._shotFile({ crush: false, drop: false, out: cutOut(this, sec) }); } },
      { name: '예전: 고른 총소리를 그대로 짧게', fn(sec = 0.16) { this._shotCutOld(sec); } },
      { name: '합성: 날카로운 크랙 짧게', fn(sec = 0.16) { const o = cutOut(this, sec); this._play((t) => synthShot(this, t, 'crack', o)); } },
      { name: '합성: 쿵 저음만 짧게', fn(sec = 0.16) { const o = cutOut(this, sec); this._play((t) => synthShot(this, t, 'boom', o)); } },
      { name: '합성: 묵직하게 조금 더 길게 (0.25초)', fn() { const o = cutOut(this, 0.25); this._play((t) => synthShot(this, t, 'heavy', o)); } },
      { name: '총소리 없이 바로 암전', fn() {} },
    ],
  },
  sawStroke: {
    label: '🪚 내 톱질',
    demo(s) {
      for (let i = 0; i < 4; i++) {
        setTimeout(() => s.sawStroke(0.08, false), i * 160);
        setTimeout(() => s.sawStroke(0.08, true), i * 160 + 80);
      }
    },
    list: [
      {
        name: '거친 줄질 (울림 없음)',
        fn(dur = 0.15, pull = false) {
          this._play((t) => scrape(this, t, dur, { bands: [[pull ? 2900 : 3400, 1.2, 0.5], [6000, 0.8, 0.15]], lfo: pull ? 90 : 105, depth: 0.5 }));
        },
      },
      {
        name: '낮고 무거운 쇠톱',
        fn(dur = 0.15, pull = false) {
          this._play((t) => scrape(this, t, dur, { bands: [[pull ? 1200 : 1500, 2, 0.6], [480, 1.5, 0.35]], lfo: pull ? 52 : 60, depth: 0.5 }));
        },
      },
      {
        name: '끼이익 높은 쇳소리',
        fn(dur = 0.15, pull = false) {
          this._play((t) => {
            scrape(this, t, dur, { bands: [[2600, 1.5, 0.22]], lfo: 85, pipes: [[2300 * (pull ? 1 : 1.03), 2.2], [3650, 1.2]], pipeQ: 90 });
          });
        },
      },
      {
        name: '짧고 건조한 사각',
        fn(dur = 0.15, pull = false) {
          this._play((t) => {
            this._noiseAt(t, { type: 'highpass', freq: pull ? 3500 : 4200, gain: 0.3, attack: 0.004, decay: dur * 0.6 });
            grains(this, t, 6, dur * 0.7, { f0: 3000, f1: 7000, gain: 0.18 });
          });
        },
      },
      {
        name: '쇠파이프 울림 강하게',
        fn(dur = 0.15, pull = false) {
          const F0 = 930 * rnd(0.99, 1.01);
          this._play((t) =>
            scrape(this, t, dur, { bands: [[pull ? 2200 : 2800, 1.6, 0.18]], lfo: pull ? 70 : 88, pipes: [[F0, 1.6], [F0 * 2.76, 1.8], [F0 * 5.4, 1.2], [F0 * 8.93, 0.6]], pipeQ: 60 }),
          );
        },
      },
      {
        name: '쓱싹 (부드러운 톱)',
        fn(dur = 0.15, pull = false) {
          this._play((t) => scrape(this, t, dur, { bands: [[pull ? 1800 : 2300, 0.7, 0.35]], lfo: 40, depth: 0.2 }));
        },
      },
    ],
  },
  sawSlash: {
    label: '🪚 딜러 톱 긋기',
    demo: (s) => s.sawSlash(),
    list: [
      {
        name: '묵직한 썩',
        fn() {
          this._play((t) => {
            this._noiseAt(t, { type: 'lowpass', freq: 1200, gain: 0.6, attack: 0.004, decay: 0.16 });
            this._noiseAt(t + 0.03, { type: 'bandpass', freq: 2000, q: 2, gain: 0.3, attack: 0.002, decay: 0.05 });
          });
        },
      },
      {
        name: '길게 긁는 끼이익',
        fn() {
          this._play((t) => scrape(this, t, 0.3, { bands: [[2600, 1.4, 0.25]], lfo: 95, pipes: [[1870, 1.5], [2930, 1.2], [4410, 0.6]], pipeQ: 70 }));
        },
      },
      {
        name: '짧은 쇳조각 탁',
        fn() {
          this._play((t) => {
            this._noiseAt(t, { type: 'highpass', freq: 3500, gain: 0.45, attack: 0.0005, decay: 0.02 });
            this._noiseAt(t, { type: 'lowpass', freq: 900, gain: 0.5, attack: 0.001, decay: 0.05 });
          });
        },
      },
      {
        name: '쇠 찢기는 쫙',
        fn() {
          this._play((t) => {
            this._noiseAt(t, { type: 'bandpass', freq: 1500, freqEnd: 4500, q: 1.2, gain: 0.45, attack: 0.01, decay: 0.14 });
            grains(this, t + 0.05, 8, 0.1, { f0: 3000, f1: 8000, gain: 0.15 });
          });
        },
      },
      {
        name: '슥 + 낮은 쿵',
        fn() {
          this._play((t) => {
            scrape(this, t, 0.12, { bands: [[2400, 1.2, 0.3]], lfo: 90 });
            this._noiseAt(t + 0.1, { type: 'lowpass', freq: 350, gain: 0.6, attack: 0.002, decay: 0.12 });
          });
        },
      },
    ],
  },
  bladeStab: {
    label: '🪚 딜러 톱 박기',
    demo: (s) => s.bladeStab(),
    list: [
      {
        name: '마체테 "턱" (돋보기 꽂기와 같은 소리)',
        fn() {
          this.glassStab();
        },
      },
      {
        name: '깊게 푹',
        fn() {
          this._play((t) => {
            this._noiseAt(t, { type: 'lowpass', freq: 400, gain: 0.9, attack: 0.002, decay: 0.15 });
            this._noiseAt(t, { type: 'bandpass', freq: 1100, q: 1.5, gain: 0.25, attack: 0.002, decay: 0.05 });
          });
        },
      },
      {
        name: '날카로운 탁',
        fn() {
          this._play((t) => {
            this._noiseAt(t, { type: 'highpass', freq: 2000, gain: 0.45, attack: 0.0005, decay: 0.015 });
            this._noiseAt(t, { type: 'bandpass', freq: 1200, q: 2, gain: 0.45, attack: 0.001, decay: 0.04 });
          });
        },
      },
      {
        name: '나무가 쩍 갈라짐',
        fn() {
          this._play((t) => {
            this._noiseAt(t, { type: 'bandpass', freq: 1800, q: 3, gain: 0.6, attack: 0.0005, decay: 0.02 });
            grains(this, t + 0.01, 7, 0.07, { f0: 900, f1: 2500, gain: 0.2 });
            this._noiseAt(t, { type: 'lowpass', freq: 300, gain: 0.45, attack: 0.002, decay: 0.08 });
          });
        },
      },
    ],
  },
  mechClack: {
    label: '🪚 톱 날 펼침',
    demo: (s) => s.mechClack(),
    list: [
      {
        name: '스프링 착',
        fn() {
          this._play((t) => {
            this._noiseAt(t, { type: 'highpass', freq: 3000, gain: 0.35, attack: 0.0005, decay: 0.015 });
            this._noiseAt(t + 0.02, { type: 'bandpass', freq: 1600, q: 5, gain: 0.4, attack: 0.001, decay: 0.03 });
          });
        },
      },
      {
        name: '무거운 철컥',
        fn() {
          this._play((t) => {
            this._noiseAt(t, { type: 'lowpass', freq: 900, gain: 0.55, attack: 0.001, decay: 0.04 });
            this._noiseAt(t + 0.05, { type: 'bandpass', freq: 1200, q: 3, gain: 0.5, attack: 0.001, decay: 0.05 });
          });
        },
      },
      {
        name: '가벼운 딸깍',
        fn() {
          this._play((t) => this._noiseAt(t, { type: 'bandpass', freq: 4000, q: 3, gain: 0.4, attack: 0.0005, decay: 0.015 }));
        },
      },
      {
        name: '칼날 착 (쇳소리 조금)',
        fn() {
          this._play((t) => {
            this._noiseAt(t, { type: 'bandpass', freq: 2400, q: 2, gain: 0.45, attack: 0.0005, decay: 0.025 });
            for (const f of [3100, 4870, 6350]) this._toneAt(t, { type: 'triangle', freq: f, gain: 0.025, attack: 0.0005, decay: 0.05 });
          });
        },
      },
    ],
  },
  metalDrop: {
    label: '🔩 잘린 총열 떨어짐 (나)',
    demo: (s) => s.metalDrop(0),
    list: [
      {
        name: '둔탁한 쇠토막 쿵-덜컹',
        fn(delay = 0) {
          this._play((t0) => {
            const t = t0 + delay;
            for (const [dt, g] of [[0, 1], [0.18, 0.45], [0.3, 0.2]]) {
              this._noiseAt(t + dt, { type: 'lowpass', freq: 600, gain: 0.7 * g, attack: 0.001, decay: 0.08 });
              this._noiseAt(t + dt, { type: 'bandpass', freq: 900, q: 3, gain: 0.4 * g, attack: 0.001, decay: 0.06 });
            }
          });
        },
      },
      {
        name: '쨍그랑 + 데구루루 구름',
        fn(delay = 0) {
          this._play((t0) => {
            const t = t0 + delay;
            bar(this, t, 1300, 1, 0.6);
            this._noiseAt(t, { type: 'highpass', freq: 3000, gain: 0.3, attack: 0.001, decay: 0.012 });
            for (let i = 0; i < 14; i++) {
              const at = t + 0.12 + i * 0.045 * (1 + i * 0.04);
              this._noiseAt(at, { type: 'bandpass', freq: rnd(2500, 3500), q: 4, gain: 0.12 * (1 - i / 16), attack: 0.0005, decay: 0.012 });
            }
          });
        },
      },
      {
        name: '낮은 파이프 퉁',
        fn(delay = 0) {
          this._play((t0) => {
            const t = t0 + delay;
            bar(this, t, 420, 1.3, 1.6);
            this._noiseAt(t, { type: 'lowpass', freq: 500, gain: 0.3, attack: 0.001, decay: 0.05 });
            bar(this, t + 0.24, 420, 0.4, 0.8);
          });
        },
      },
      {
        name: '짧은 땡 한 번',
        fn(delay = 0) {
          this._play((t0) => {
            const t = t0 + delay;
            bar(this, t, 820, 1, 0.35);
            this._noiseAt(t, { type: 'highpass', freq: 3000, gain: 0.3, attack: 0.001, decay: 0.012 });
          });
        },
      },
      {
        name: '콘크리트에 탁-탁-탁',
        fn(delay = 0) {
          this._play((t0) => {
            const t = t0 + delay;
            for (const [dt, g] of [[0, 1], [0.15, 0.6], [0.26, 0.35], [0.33, 0.2], [0.38, 0.1]]) {
              this._noiseAt(t + dt, { type: 'bandpass', freq: 2200, q: 2, gain: 0.5 * g, attack: 0.0005, decay: 0.025 });
              this._noiseAt(t + dt, { type: 'lowpass', freq: 700, gain: 0.3 * g, attack: 0.001, decay: 0.04 });
            }
          });
        },
      },
    ],
  },
  metalThud: {
    label: '🔩 잘린 조각 테이블에 (딜러)',
    demo: (s) => s.metalThud(),
    list: [
      {
        name: '무겁게 쿵',
        fn() {
          this._play((t) => this._noiseAt(t, { type: 'lowpass', freq: 500, gain: 0.8, attack: 0.001, decay: 0.12 }));
        },
      },
      {
        name: '펠트에 툭 (부드럽게)',
        fn() {
          this._play((t) => this._noiseAt(t, { type: 'lowpass', freq: 300, gain: 0.45, attack: 0.002, decay: 0.06 }));
        },
      },
      {
        name: '쇠 소리 섞인 탁',
        fn() {
          this._play((t) => {
            this._noiseAt(t, { type: 'bandpass', freq: 1800, q: 4, gain: 0.4, attack: 0.0005, decay: 0.03 });
            this._noiseAt(t, { type: 'lowpass', freq: 600, gain: 0.5, attack: 0.001, decay: 0.06 });
          });
        },
      },
    ],
  },
  glass: {
    label: '🔍 돋보기 깨짐',
    demo: (s) => s.glass(),
    list: [
      {
        name: '둔탁한 퍽 + 유리 조금',
        fn() {
          this._play((t) => {
            this._noiseAt(t, { type: 'lowpass', freq: 800, gain: 0.6, attack: 0.001, decay: 0.06 });
            this._noiseAt(t, { type: 'highpass', freq: 4000, gain: 0.35, attack: 0.001, decay: 0.1 });
            grains(this, t + 0.02, 6, 0.15, { f0: 4000, f1: 8000, gain: 0.12 });
          });
        },
      },
      {
        name: '와장창 길게',
        fn() {
          this._play((t) => {
            this._noiseAt(t, { type: 'highpass', freq: 2500, gain: 0.8, attack: 0.001, decay: 0.7 });
            grains(this, t, 30, 0.6, { f0: 3000, f1: 9000, gain: 0.18 });
          });
        },
      },
      {
        name: '얇은 렌즈 쨍',
        fn() {
          this._play((t) => {
            this._noiseAt(t, { type: 'highpass', freq: 5000, gain: 0.5, attack: 0.0005, decay: 0.08 });
            for (const f of [5200, 7300]) this._toneAt(t, { freq: f, gain: 0.05, attack: 0.001, decay: 0.12 });
          });
        },
      },
      {
        name: '바스러지며 깨짐',
        fn() {
          this._play((t) => {
            this._noiseAt(t, { type: 'bandpass', freq: 3000, q: 1, gain: 0.5, attack: 0.001, decay: 0.05 });
            grains(this, t, 22, 0.25, { f0: 2000, f1: 7000, gain: 0.22 });
          });
        },
      },
    ],
  },
  glassStab: {
    label: '🔍 돋보기 테두리에 꽂기',
    demo: (s) => s.glassStab(),
    list: [
      {
        name: '파일: 꽂기 1만',
        fn() {
          this._sample('glassStab1', { gain: 0.9, offset: 0.035 });
        },
      },
      {
        name: '파일: 꽂기 2만',
        fn() {
          this._sample('glassStab2', { gain: 0.9, offset: 0.052 });
        },
      },
      {
        name: '깊은 퍽',
        fn() {
          this._play((t) => {
            this._noiseAt(t, { type: 'lowpass', freq: 500, gain: 0.9, attack: 0.001, decay: 0.1 });
            this._noiseAt(t, { type: 'bandpass', freq: 1500, q: 1.5, gain: 0.2, attack: 0.001, decay: 0.03 });
          });
        },
      },
      {
        name: '날카로운 탁',
        fn() {
          this._play((t) => {
            this._noiseAt(t, { type: 'highpass', freq: 2500, gain: 0.4, attack: 0.0005, decay: 0.015 });
            this._noiseAt(t, { type: 'lowpass', freq: 1200, gain: 0.5, attack: 0.001, decay: 0.04 });
          });
        },
      },
      {
        name: '유리 갈리며 콱',
        fn() {
          this._play((t) => {
            this._noiseAt(t, { type: 'lowpass', freq: 800, gain: 0.7, attack: 0.001, decay: 0.06 });
            grains(this, t, 12, 0.12, { f0: 3500, f1: 8000, gain: 0.15 });
          });
        },
      },
      {
        name: '나무 쪼개지는 딱',
        fn() {
          this._play((t) => {
            this._noiseAt(t, { type: 'bandpass', freq: 1800, q: 3, gain: 0.6, attack: 0.0005, decay: 0.02 });
            this._noiseAt(t, { type: 'lowpass', freq: 300, gain: 0.4, attack: 0.002, decay: 0.08 });
          });
        },
      },
    ],
  },
  clank: {
    label: '⛓️ 수갑 철컥',
    demo(s) {
      s.clank();
      setTimeout(() => s.clank(), 260);
    },
    list: [
      {
        name: '래칫 따르륵',
        fn() {
          this._play((t) => {
            for (let i = 0; i < 5; i++) this._noiseAt(t + i * 0.018, { type: 'bandpass', freq: 3000, q: 4, gain: 0.35 * (1 - i * 0.12), attack: 0.0005, decay: 0.01 });
          });
        },
      },
      {
        name: '무거운 쇠 철컹',
        fn() {
          this._play((t) => {
            this._noiseAt(t, { type: 'lowpass', freq: 1200, gain: 0.6, attack: 0.001, decay: 0.06 });
            this._noiseAt(t, { type: 'bandpass', freq: 900, q: 3, gain: 0.4, attack: 0.001, decay: 0.08 });
            this._noiseAt(t + 0.06, { type: 'bandpass', freq: 1400, q: 3, gain: 0.3, attack: 0.001, decay: 0.05 });
          });
        },
      },
      {
        name: '가벼운 찰칵',
        fn() {
          this._play((t) => {
            this._noiseAt(t, { type: 'highpass', freq: 3500, gain: 0.35, attack: 0.0005, decay: 0.02 });
            this._noiseAt(t + 0.03, { type: 'bandpass', freq: 2200, q: 5, gain: 0.35, attack: 0.0005, decay: 0.02 });
          });
        },
      },
      {
        name: '철컥 + 사슬 짤랑',
        fn() {
          this._play((t) => {
            this._noiseAt(t, { type: 'bandpass', freq: 2600, q: 2.5, gain: 0.4, attack: 0.001, decay: 0.04 });
            for (let i = 0; i < 4; i++) this._toneAt(t + 0.02 + i * rnd(0.02, 0.04), { type: 'triangle', freq: rnd(3000, 6000), gain: 0.03, attack: 0.0005, decay: 0.04 });
          });
        },
      },
    ],
  },
  canOpen: {
    label: '🍺 맥주 따기',
    demo: (s) => s.canOpen(),
    list: [
      {
        name: '강한 치익',
        fn() {
          this._play((t) => {
            this._noiseAt(t, { type: 'bandpass', freq: 2600, q: 2, gain: 0.45, attack: 0.001, decay: 0.03 });
            this._noiseAt(t + 0.02, { type: 'highpass', freq: 3000, gain: 0.45, attack: 0.01, decay: 0.7 });
          });
        },
      },
      {
        name: '짧은 탁 + 쉬',
        fn() {
          this._play((t) => {
            this._noiseAt(t, { type: 'lowpass', freq: 1500, gain: 0.45, attack: 0.001, decay: 0.03 });
            this._noiseAt(t + 0.02, { type: 'highpass', freq: 4000, gain: 0.3, attack: 0.005, decay: 0.18 });
          });
        },
      },
      {
        name: '따개 딸깍 + 칙',
        fn() {
          this._play((t) => {
            this._noiseAt(t, { type: 'bandpass', freq: 1800, q: 4, gain: 0.4, attack: 0.0005, decay: 0.02 });
            this._noiseAt(t + 0.08, { type: 'highpass', freq: 3500, gain: 0.4, attack: 0.003, decay: 0.3 });
          });
        },
      },
    ],
  },
  gulp: {
    label: '🍺 꿀꺽',
    demo: (s) => s.gulp(),
    list: [
      {
        name: '목 넘김 꿀렁',
        fn() {
          this._play((t) => {
            for (const dt of [0, 0.25]) {
              this._noiseAt(t + dt, { type: 'lowpass', freq: 400, gain: 0.5, attack: 0.01, decay: 0.09 });
              this._toneAt(t + dt + 0.02, { freq: 150, gain: 0.15, attack: 0.01, decay: 0.06 });
            }
          });
        },
      },
      {
        name: '깊은 꿀꺽',
        fn() {
          this._play((t) => {
            for (const dt of [0, 0.28]) {
              this._noiseAt(t + dt, { type: 'lowpass', freq: 250, gain: 0.7, attack: 0.008, decay: 0.12 });
              this._toneAt(t + dt, { freq: 95, gain: 0.25, attack: 0.008, decay: 0.1 });
            }
          });
        },
      },
      {
        name: '물 넘어가는 소리',
        fn() {
          this._play((t) => {
            for (const dt of [0, 0.12, 0.26]) this._noiseAt(t + dt, { type: 'bandpass', freq: rnd(600, 800), q: 4, gain: 0.4, attack: 0.005, decay: 0.05 });
          });
        },
      },
    ],
  },
};

/** Sound 클래스에 후보 고르기를 붙인다: 고른 번호가 0 이 아니면 원래 메서드 대신 그 후보를 부른다 */
export function installSfxVariants(Sound) {
  for (const [key, v] of Object.entries(SFX)) {
    const orig = Sound.prototype[key];
    Sound.prototype[key] = function (...a) {
      const i = this.sfxPick?.[key] ?? 0;
      if (i > 0 && v.list[i - 1]) return v.list[i - 1].fn.apply(this, a);
      return orig.apply(this, a);
    };
  }
  Sound.prototype.loadSfxPick = function () {
    try {
      this.sfxPick = JSON.parse(localStorage.getItem('sfxPick2') || '{}') || {};
      // (2026-11-14) 돋보기 꽂기 기본이 "두 파일 겹치기"로 바뀌어 예전에 고른 후보 번호는 한 번 지운다
      if (!localStorage.getItem('stabBoth')) {
        delete this.sfxPick.glassStab;
        localStorage.setItem('stabBoth', '1');
        localStorage.setItem('sfxPick2', JSON.stringify(this.sfxPick));
      }
      // (2026-11-15) 맞을 때 총소리 기본이 "합성 묵직 짧게"로 바뀌어 예전 번호는 한 번 지운다
      if (!localStorage.getItem('shotCut25')) {
        delete this.sfxPick.shotCut;
        localStorage.setItem('shotCut25', '1');
        localStorage.setItem('sfxPick2', JSON.stringify(this.sfxPick));
      }
    } catch {
      this.sfxPick = {};
    }
  };
  Sound.prototype.setSfxPick = function (key, i) {
    this.sfxPick = { ...(this.sfxPick || {}), [key]: i };
    try {
      localStorage.setItem('sfxPick2', JSON.stringify(this.sfxPick));
    } catch {}
  };
}
