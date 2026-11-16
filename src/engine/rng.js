// 무작위 숫자 생성기. seed를 주면 매번 같은 결과가 나와서 테스트에 쓴다.
export function createRng(seed) {
  if (seed === undefined) return Math.random;
  let a = seed >>> 0;
  const f = function mulberry32() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  // 지금까지 뽑은 자리 (저장해 두었다가 그대로 이어 뽑을 수 있다)
  f.getState = () => a;
  f.setState = (v) => (a = v >>> 0);
  return f;
}

export function randInt(rng, min, max) {
  return min + Math.floor(rng() * (max - min + 1));
}

export function shuffle(rng, arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}
