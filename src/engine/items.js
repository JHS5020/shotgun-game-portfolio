// 아이템 정의. 효과의 실제 처리는 game.js 의 _applyItem 에 있다.
export const ITEMS = {
  magnifier: {
    name: '돋보기',
    icon: '🔍',
    desc: '약실을 몰래 확인합니다.',
  },
  cuffs: {
    name: '수갑',
    icon: '⛓️',
    desc: '상대의 다음 턴을 1번 건너뜁니다. 수갑이 풀리기 전에는 다시 쓸 수 없습니다.',
  },
  saw: {
    name: '톱',
    icon: '🪚',
    desc: '다음 탄이 실탄이면 피해 2.\n(1회용)',
  },
  cigarette: {
    name: '담배',
    icon: '🚬',
    desc: '체력을 1 회복합니다.',
  },
  beer: {
    name: '맥주',
    icon: '🍺',
    desc: '현재 약실에 장전된 탄을 1회 배출합니다.',
  },
  inverter: {
    name: '인버터',
    icon: '🔄',
    desc: '현재 약실의 탄의 극성을 변경합니다.\n(실탄 ↔ 공포탄)',
  },
  phone: {
    name: '대포폰',
    icon: '📱',
    desc: '알 수 없는 목소리에게 귀한 정보를 듣습니다.\n남은 탄이 3발 이상일 때 사용 가능',
  },
  adrenaline: {
    name: '아드레날린',
    icon: '💉',
    desc: '상대의 아이템 1개를 빼앗아 즉시 사용합니다. 아드레날린은 빼앗을 수 없습니다.',
  },
  pill: {
    name: '수상한 알약',
    icon: '💊',
    desc: '50% 확률로 라이프 +2.\n나머지 확률로는 ....',
  },
  converter: {
    name: '변환기',
    icon: '🖊️',
    desc: '아이템을 무작위 아이템으로 변경.\n같은 아이템 대상으로는 사용 불가능',
  },
};

export const ITEM_IDS = Object.keys(ITEMS);
