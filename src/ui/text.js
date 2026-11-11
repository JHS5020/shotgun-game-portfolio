// 엔진 이벤트 → 화면 로그용 한국어 문장
import { ITEMS } from '../engine/items.js';

const SUBJ = { player: '나', dealer: '딜러' };
const POSS = { player: '내', dealer: '딜러' };
const shellName = (t) => (t === 'live' ? '실탄' : '공포탄');
const itemName = (id) => `${ITEMS[id].icon} ${ITEMS[id].name}`;

const SHOT_TEXT = {
  'player>player': '내가 나 자신을 쐈다',
  'player>dealer': '내가 딜러를 쐈다',
  'dealer>dealer': '딜러가 자기 자신을 쐈다',
  'dealer>player': '딜러가 나를 쐈다',
};

/** @returns {{text: string, tone: string} | null} */
export function describeEvent(e) {
  switch (e.type) {
    case 'roundStart':
      return { text: `━━ ${e.round}라운드 시작 (체력 ${e.maxHp}) ━━`, tone: 'round' };
    case 'reload': {
      const counts = e.live !== null ? `총 ${e.total}발 (실탄 ${e.live} / 공포탄 ${e.blank})` : '탄 개수 비공개';
      const give = (s) => e.itemsGiven[s].map((g) => itemName(g.id)).join(', ') || '없음';
      return {
        text: `🔄 장전: ${counts} · 보급 — 나: ${give('player')} / 딜러: ${give('dealer')}`,
        tone: 'system',
      };
    }
    case 'turn':
      return { text: e.side === 'player' ? '▶ 나의 차례' : '▶ 딜러의 차례', tone: 'turn' };
    case 'shot': {
      const base = SHOT_TEXT[`${e.shooter}>${e.target}`];
      if (e.shell === 'live') {
        return { text: `${base} — 💥 실탄!${e.damage > 1 ? ' (강화 피해 2)' : ''}`, tone: 'live' };
      }
      return { text: `${base} — 찰칵, 공포탄.`, tone: 'blank' };
    }
    case 'damage':
      return { text: `${POSS[e.side]} 체력 -${e.amount} → ${e.hp}`, tone: 'live' };
    case 'extraTurn':
      return {
        text: e.side === 'player' ? '공포탄이니 한 번 더 내 차례!' : '딜러가 한 번 더 한다.',
        tone: 'system',
      };
    case 'skip':
      return { text: `⛓️ ${SUBJ[e.side]}는 족쇄에 묶여 턴을 건너뛴다`, tone: 'system' };
    case 'uncuffed':
      return { text: `${POSS[e.side]} 족쇄가 풀렸다`, tone: 'system' };
    case 'itemUsed':
      return {
        text: `${SUBJ[e.side]}: ${itemName(e.item)} 사용${e.stolen ? ' (빼앗은 아이템)' : ''}`,
        tone: e.side === 'player' ? 'mine' : 'theirs',
      };
    case 'steal':
      return {
        text: `💉 ${SUBJ[e.side]}가 ${POSS[e.from]} ${itemName(e.item)}을(를) 빼앗았다`,
        tone: 'system',
      };
    case 'reveal':
      if (e.side === 'player') {
        return e.by === 'magnifier'
          ? { text: `🔍 현재 탄은… ${shellName(e.shell)}!`, tone: 'secret' }
          : e.position === null
            ? { text: '📜 쪽지가 비어 있다…', tone: 'secret' }
            : { text: `📜 ${e.position + 1}번째 탄은 ${shellName(e.shell)}`, tone: 'secret' };
      }
      return {
        text: e.by === 'magnifier' ? '딜러가 약실을 확인했다…' : '딜러가 쪽지를 읽고 웃는다…',
        tone: 'theirs',
      };
    case 'cuffed':
      return { text: `⛓️ ${SUBJ[e.side]}에게 족쇄가 채워졌다`, tone: 'system' };
    case 'sawReady':
      return { text: '🪚 총열을 잘랐다 (다음 실탄 피해 2)', tone: 'system' };
    case 'convert':
      return { text: `🖊️ ${POSS[e.side]} ${itemName(e.from)} → ${itemName(e.to)}`, tone: e.side === 'player' ? 'mine' : 'theirs' };
    case 'heal':
      return e.amount > 0
        ? { text: `${POSS[e.side]} 체력 +${e.amount} → ${e.hp}`, tone: 'heal' }
        : { text: `${POSS[e.side]} 체력은 이미 가득하다`, tone: 'system' };
    case 'healBlocked':
      return { text: `${SUBJ[e.side]}: 위기 상태라 회복되지 않는다`, tone: 'live' };
    case 'eject':
      return { text: `🍺 탄을 빼냈다 → ${shellName(e.shell)}`, tone: 'system' };
    case 'invert':
      return { text: '🔄 약실의 탄이 뒤집혔다', tone: 'system' };
    case 'pillResult':
      return e.success
        ? { text: '💊 알약이 잘 들었다!', tone: 'heal' }
        : { text: '💊 알약 부작용!', tone: 'live' };
    case 'roundEnd':
      return e.result === 'win'
        ? { text: `🏆 ${e.round}라운드 승리!`, tone: 'round' }
        : { text: '💀 쓰러졌다…', tone: 'round' };
    default:
      return null;
  }
}
