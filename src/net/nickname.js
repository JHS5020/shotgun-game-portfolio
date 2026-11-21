// (88차) 닉네임 검사 — 서버(supabase/schema.sql)와 같은 규칙. 서버가 최종 판정이고, 여기는 미리 알려 주려는 용도.
// 규칙: 2~10자 · 한글/영문/숫자/_ · 비속어·사칭 단어 금지 (공백·특수문자·숫자로 돌려 쓴 것도 걸러냄)

// 소문자·공백 없이. supabase/schema.sql 의 banned_words 와 같아야 한다 (tests 가 비교함)
export const BANNED_WORDS = [
  '시발', '씨발', '씨빨', '시빨', '쉬발', 'ㅅㅂ', 'ㅆㅂ', '시팔', '씨팔',
  '병신', 'ㅂㅅ', '븅신', '지랄', 'ㅈㄹ',
  '개새끼', '개새키', '개색기', '개색끼', '좆', '조까', '존나',
  '니미', '느금', '느검', '엠창', '앰창', '애미',
  '창녀', '창년', '보지', '자지', '섹스', '야동', '강간', '씹',
  '염병', '옘병', '개년', '김치녀', '한남충', '맘충', '틀딱', '일베',
  '관리자', '운영자', '운영진', '개발자',
  'fuck', 'shit', 'bitch', 'bastard', 'cunt', 'nigger', 'nigga', 'faggot', 'retard',
  'whore', 'slut', 'pussy', 'porn', 'rapist', 'nazi', 'hitler', 'asshole', 'dickhead', 'admin',
];

const LEET_FROM = '0134578@$!';
const LEET_TO = 'oieastbasi';
const KEEP = /[^가-힣ㄱ-ㅎa-z]/g;

/** 숫자를 비슷한 글자로 바꾼 뒤 한글·영문만 남김 (예: "시1발" → "시i발") */
export function normA(t) {
  let v = String(t).toLowerCase();
  for (let i = 0; i < LEET_FROM.length; i++) v = v.split(LEET_FROM[i]).join(LEET_TO[i]);
  return v.replace(KEEP, '');
}
/** 숫자·특수문자·공백을 지운 뒤 한글·영문만 남김 (예: "시1발" → "시발") */
export function normB(t) {
  return String(t).toLowerCase().replace(KEEP, '');
}
export function isClean(t) {
  const a = normA(t);
  const b = normB(t);
  return !BANNED_WORDS.some((w) => a.includes(w) || b.includes(w));
}

export const NICK_ERRORS = {
  nick_length: '닉네임은 2~10글자로 정해 주세요.',
  nick_chars: '한글·영문·숫자·_ 만 쓸 수 있어요 (공백·특수문자 불가).',
  nick_bad: '쓸 수 없는 말이 들어 있어요. 다른 닉네임을 써 주세요.',
  nick_taken: '이미 누가 쓰고 있는 닉네임이에요.',
  already: '이 기기에는 이미 닉네임이 있어요.',
  cooldown: '닉네임은 일주일에 한 번만 바꿀 수 있어요.',
};

/** 로컬 검사. 통과하면 null, 아니면 오류 코드 */
export function nickError(raw) {
  const t = String(raw ?? '').trim();
  if (t.length < 2 || t.length > 10) return 'nick_length';
  if (!/^[가-힣A-Za-z0-9_]+$/.test(t)) return 'nick_chars';
  if (!isClean(t)) return 'nick_bad';
  return null;
}
