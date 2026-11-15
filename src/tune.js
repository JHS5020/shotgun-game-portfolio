// 테스트 모드 [🛠 조정] 패널로 바꿔 보는 연출 값 (2026-11-14 사용자 요청).
// 연출 코드는 이 값을 "쓸 때마다" 읽으므로, 패널에서 바꾼 뒤 그 동작을 다시 하면 관련 동작이 다 같이 따라 바뀐다.
// 사용자가 맞춘 값을 [📋 값 복사]로 보내 주면, 그 값을 아래 기본값(def)으로 굳힌다.
// 바꾼 값은 이 브라우저에 기억된다 (localStorage 'tune').

/** [키, 묶음, 이름, 기본값, 한 칸, 최소, 최대] — 길이 단위는 m, 각도는 도 */
export const TUNE_DEFS = [
  ['magBreakX', '내 돋보기', '깨는 곳 좌우 (테두리 기준점에서, + 오른쪽)', -0.09, 0.005, -0.3, 0.2],
  ['magBreakZ', '내 돋보기', '깨는 곳 앞뒤 (+ 내 쪽)', 0, 0.002, -0.03, 0.03],
  ['magStabX', '내 돋보기', '꽂는 곳 좌우 (+ 오른쪽)', -0.058, 0.005, -0.3, 0.2],
  ['magStabZ', '내 돋보기', '꽂는 곳 앞뒤 (+ 내 쪽)', 0, 0.002, -0.03, 0.03],
  ['dSawSide', '딜러 톱', '박는 곳: 총열에서 옆으로 떨어진 거리', 0.075, 0.005, 0.02, 0.2],
  ['dSawUp', '딜러 톱', '박기 전 기다리는 높이', 0.13, 0.005, 0.03, 0.3],
  ['dSawLen', '딜러 톱', '긋는 길이', 0.24, 0.01, 0.05, 0.4],
  ['dSawWait1', '딜러 톱', '박기 전 기다림 (ms)', 800, 50, 0, 2000],
  ['dSawWait2', '딜러 톱', '박은 뒤 긋기 전 기다림 (ms)', 800, 50, 0, 2000],
  ['dSawZoom', '딜러 톱', '박을 때 확대 (1 = 그대로)', 1, 0.05, 0.8, 1.6],
  ['dSelfUp', '딜러 자기 겨눔', '총 높이 (+ 위로)', 0.125, 0.005, -0.1, 0.25],
  ['dSelfFwd', '딜러 자기 겨눔', '총 앞뒤 (+ 내 쪽)', 0.05, 0.005, -0.1, 0.1],
  ['dSelfTilt', '딜러 자기 겨눔', '총 세운 각도 (도, + 더 세움)', 5, 1, -30, 30],
  ['pillPre', '내 알약', '딜러 시선으로 올라간 뒤 꺾기 전 기다림 (ms)', 2000, 100, 0, 4000],
  ['pillTilt', '내 알약', '고개 꺾는 각도 (도, - 를 붙이면 반대 방향)', 30, 1, -45, 45],
  ['pillWait', '내 알약', '꺾은 채 기다림 (ms)', 2000, 100, 0, 4000],
  ['tipSpin', '잘린 총열 (나)', '떨어지며 도는 정도', 5, 0.1, 0, 8],
];

export const TUNE = {};
for (const [k, , , def] of TUNE_DEFS) TUNE[k] = def;
try {
  const saved = JSON.parse(localStorage.getItem('tune') || '{}');
  for (const [k, v] of Object.entries(saved)) if (k in TUNE && typeof v === 'number') TUNE[k] = v;
} catch {}

export function setTune(k, v) {
  TUNE[k] = v;
  saveTune();
}
export function resetTune() {
  for (const [k, , , def] of TUNE_DEFS) TUNE[k] = def;
  saveTune();
}
function saveTune() {
  try {
    const diff = {};
    for (const [k, , , def] of TUNE_DEFS) if (TUNE[k] !== def) diff[k] = TUNE[k];
    localStorage.setItem('tune', JSON.stringify(diff));
  } catch {}
}
