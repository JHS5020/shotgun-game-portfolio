// (88차) 랭킹 서버(Supabase) 주소와 "공개용" 키 — 코드에 들어가도 되는 값이다 (읽기·쓰기는 서버 함수로만 가능하게 잠겨 있음).
// 비밀 키(service_role / secret)는 절대 여기 쓰지 않는다.
export const SUPABASE_URL = 'https://dbwfhnknrovikibwvfta.supabase.co';
export const SUPABASE_KEY = 'sb_publishable_BGAxGbSB6i3plslBCE2_Tw_aFCjVZyF';
// 기록에 같이 보내는 게임 버전 (규칙이 바뀌면 올려서 기록을 구분)
export const BUILD = '88';
