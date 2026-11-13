// BGM 곡 목록 (2026-11-14 사용자: "다 똑같은 스타일 — 아예 새로운 스타일로. 신나는 클럽 음악, 광기 어린 멜로디, 방 밖에서는 사람들이 춤추고 있다")
// 곡마다 장르가 다르다: 애시드 테크노 / 일렉트로 하우스(사이드체인 슈퍼소) / 드럼 앤 베이스 / 사이키델릭 트랜스 / 하드스타일.
// 모든 곡은 방 울림을 거쳐 벽(lowpass) 너머로 들린다 — 벽 너머 클럽. 가끔 군중이 환호한다.
// play(s = 마디 안 16분음표 0~15, bar = 마디, t = 시각, step = 16분음표 길이), this = Sound (instruments 는 sound.js)

const N = (m) => 440 * 2 ** ((m - 69) / 12); // 미디 번호 → Hz

export const TRACKS = [
  {
    name: '1. 광란의 애시드',
    bpm: 132,
    steps: 16 * 16,
    play(s, bar, t, step) {
      // 애시드 테크노 (A단조): 쉬지 않는 16분음표 303 줄이 마디가 갈수록 필터가 열리며 미쳐 간다
      const brk = bar === 7 || bar === 15; // 마디 7·15 뒤 절반은 킥이 빠지는 숨 고르기
      if (s % 4 === 0 && !(brk && s >= 8)) this._kickBeat(t);
      if (s % 4 === 2) this._openHat(t, 0.06);
      if (s % 2 === 1) this._hat(t, 0.02);
      if ((s === 4 || s === 12) && bar >= 4) this._clap(t);
      const LINE = [45, 45, 57, 45, 48, 45, 55, 57, 45, 60, 45, 52, 45, 57, 58, 57];
      const ACC = [1, 0, 1, 0, 0, 1, 0, 1, 1, 0, 0, 1, 0, 1, 1, 0];
      const open = 300 + ((bar % 8) / 7) * 1500; // 8마디에 걸쳐 필터가 열린다
      const shift = bar % 4 === 3 ? 3 : 0; // 4마디째는 단3도 위로
      if (!(brk && s >= 8)) this._acid(t, N(LINE[s] + shift), step * 0.9, open, ACC[s]);
      if (s === 0 && bar % 8 === 0) this._crowd(t, 2.2);
      if (bar >= 8 && bar % 2 === 1 && [0, 3, 6].includes(s)) this._lead(t, N(81 + [0, 3, 7][s / 3]), step * 2);
    },
  },
  {
    name: '2. 네온 레이브',
    bpm: 128,
    steps: 16 * 16,
    play(s, bar, t, step) {
      // 일렉트로 하우스 (F단조): 킥마다 숨 쉬듯 눌렸다 올라오는 슈퍼소 화음(사이드체인), 엇박 베이스,
      // 8~15마디는 미친 듯한 16분음표 아르페지오, 7마디째는 스네어가 몰아치며 쌓인다 → 터질 때 군중 환호
      const CH = [[53, 56, 60], [49, 53, 56], [56, 60, 63], [51, 55, 58]]; // Fm Db Ab Eb
      const ch = CH[Math.floor(bar / 2) % 4];
      const build = bar % 8 === 7;
      if (s % 4 === 0 && !(build && s >= 8)) {
        this._kickBeat(t);
        this._duck(t, step * 3);
      }
      if (s % 4 === 2) {
        this._openHat(t, 0.05);
        this._bass(t, N(ch[0] - 24), step * 1.6);
      }
      if (s === 4 || s === 12) this._clap(t);
      if ([2, 6, 10, 14].includes(s) && !build) this._supersaw(t, ch.map(N), step * 1.5, 0.05);
      if (build) this._snare(t, 0.05 + (s / 15) * 0.25, s % 2 === 0 || s >= 8);
      if (bar >= 8 && !build) {
        const arp = [0, 1, 2, 1, 2, 0, 2, 1];
        this._pluck(t, N(ch[arp[s % 8]] + 24 + (s >= 12 ? 12 : 0)), step * 0.9, 0.05);
      }
      if (s === 0 && bar % 8 === 0) this._crowd(t, 2.6);
      if (s === 0 && bar % 4 === 0) this._pad(t, N(ch[0] - 12) / 4, step * 64);
    },
  },
  {
    name: '3. 드럼 앤 베이스',
    bpm: 172,
    steps: 16 * 16,
    play(s, bar, t, step) {
      // 드럼 앤 베이스 (E단조): 쪼개진 브레이크 비트, 으르렁거리는 리스 베이스, 엇박 찌르기
      const BR = { 0: 'k', 4: 's', 6: 'g', 10: 'k', 12: 's', 15: 'g' };
      const hit = BR[s];
      if (hit === 'k') this._kickBeat(t);
      if (hit === 's') this._snare(t, 0.32, true);
      if (hit === 'g') this._snare(t, 0.08, false);
      if (s % 2 === 0) this._hat(t, s % 4 === 2 ? 0.05 : 0.025);
      const ROOT = [40, 40, 43, 38][Math.floor(bar / 2) % 4];
      if (s === 0) this._reese(t, N(ROOT - 12), step * 6);
      if (s === 8 && bar % 2 === 1) this._reese(t, N(ROOT - 9), step * 4);
      if ([3, 11].includes(s) && bar % 2 === 0) this._stab(t, N(ROOT + 24), step * 1.5);
      if (bar >= 8 && s % 4 === 3) this._pluck(t, N(ROOT + 36 + [0, 7, 10, 12][(s >> 2) % 4]), step * 1.2, 0.04);
      if (s === 0 && bar % 8 === 0) this._crowd(t, 2);
    },
  },
  {
    name: '4. 사이키델릭 트랜스',
    bpm: 142,
    steps: 16 * 16,
    play(s, bar, t, step) {
      // 사이키델릭 트랜스 (D 프리지안): 킥-베이스-베이스-베이스로 굴러가는 저음, 꿈틀대는 애시드, 어지러운 높은 아르페지오
      if (s % 4 === 0) this._kickBeat(t);
      if (s % 4 !== 0) this._bass(t, N(38), step * 0.8);
      if (s % 4 === 2) this._openHat(t, 0.045);
      if (s === 8 && bar % 2 === 1) this._clap(t);
      const PH = [62, 63, 66, 67, 69, 70, 72, 74]; // D 프리지안 도미넌트 느낌
      if (bar % 4 >= 2) {
        const i = (s * 5 + bar * 3) % PH.length;
        this._acid(t, N(PH[i]), step * 0.85, 900 + 700 * Math.sin(bar + s / 4), s % 3 === 0 ? 1 : 0);
      }
      if (bar >= 8) this._pluck(t, N(PH[(s * 3) % PH.length] + 12), step * 0.6, 0.035);
      if (s === 0 && bar % 8 === 4) this._crowd(t, 2.4);
    },
  },
  {
    name: '5. 하드스타일 사이렌',
    bpm: 150,
    steps: 16 * 8,
    play(s, bar, t, step) {
      // 하드스타일 (C#단조): 찌그러진 킥, 킥 사이 엇박 베이스, 울부짖는 사이렌 리드, 끝에 군중 환호
      const drop = bar >= 4;
      if (s % 4 === 0) this._hardKick(t);
      if (s % 4 === 2 && drop) this._bass(t, N(37), step * 1.4);
      if (s % 4 === 2) this._openHat(t, 0.05);
      if (s === 4 || s === 12) this._clap(t);
      const MEL = [61, 61, 64, 61, 68, 66, 64, 63];
      if (s % 2 === 0) {
        const m = MEL[(s / 2 + bar * 2) % MEL.length];
        if (drop) this._siren(t, N(m + 12), step * 1.8);
        else if (s % 4 === 0) this._siren(t, N(m + 12), step * 3.6, 0.6);
      }
      if (s === 0 && bar % 4 === 0) this._crowd(t, 3);
    },
  },
  {
    name: '6. 예전 곡 (지하 클럽)',
    bpm: 122,
    steps: 64,
    play(s, bar, t, step) {
      const roots = [55, 55, 43.65, 49]; // A A F G
      if (s % 4 === 0) this._kickBeat(t);
      if (s % 4 === 2) this._hat(t, 0.06);
      else if (s % 2 === 1) this._hat(t, 0.025);
      if (s === 4 || s === 12) this._clap(t);
      if (s % 4 === 2 || s === 7 || s === 15) this._bass(t, roots[bar] * (s === 15 ? 2 : 1), step * 1.7);
      if (s === 0) this._pad(t, roots[bar], step * 16);
    },
  },
];
