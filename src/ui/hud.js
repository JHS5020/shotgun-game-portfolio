// HUD: 3D 화면 위에 겹치는 최소한의 글자/버튼.
// 게임 조작은 3D 테이블을 직접 누른다. 여기에는 자막, 안내, 설명창, 속도/기록 버튼, 개발용 정보만 있다.
import { ITEMS } from '../engine/items.js';
import { describeEvent } from './text.js';

const TEMPLATE = `
  <div class="corner">
    <span class="fps hidden"></span>
    <button class="mini pause-btn hidden" data-act="pause-any" title="(임시) 일시정지 — 모든 연출을 멈춤">⏸</button>
    <button class="mini fs-btn" data-act="fullscreen" title="전체화면 켜기/끄기">⛶</button>
    <button class="mini" data-act="speed">1x</button>
    <button class="mini bgm-btn" data-act="bgm" title="배경음악 끄기/켜기">🎵</button>
  </div>
  <div class="dev-row"><div class="dev"></div><button class="mini fc-toggle fc-quick hidden" data-act="fc-toggle">🎥 자유 카메라 켜기</button></div>
  <div class="test-panel hidden">
    <div class="test-head"><b>🧪 테스트</b><span class="test-head-btns"><button class="mini" data-act="test-fold">접기</button><button class="mini" data-act="test-reset" title="하던 연출을 모두 멈추고, 탄을 새로 가득 장전하고, 아이템·체력을 다시 채운다">초기화</button></span></div>
    <div class="test-label">나 — 누르면 내가 바로 사용</div>
    <div class="test-items" data-side="player"></div>
    <div class="test-acts" title="약실의 탄을 정해 놓고 쏜다">
      <button class="mini" data-act="test-shoot" data-side="player" data-target="opponent" data-shell="blank">딜러 쏘기(공포탄)</button>
      <button class="mini" data-act="test-shoot" data-side="player" data-target="self" data-shell="blank">나 쏘기(공포탄)</button>
    </div>
    <div class="test-acts">
      <button class="mini" data-act="test-shoot" data-side="player" data-target="opponent" data-shell="live">딜러 쏘기(실탄)</button>
      <button class="mini" data-act="test-shoot" data-side="player" data-target="self" data-shell="live">나 쏘기(실탄)</button>
    </div>
    <div class="test-label">딜러 — 누르면 딜러가 사용</div>
    <div class="test-items" data-side="dealer"></div>
    <div class="test-acts" title="약실의 탄을 정해 놓고 딜러가 쏜다">
      <button class="mini" data-act="test-shoot" data-side="dealer" data-target="opponent" data-shell="blank">나 쏘기(공포탄)</button>
      <button class="mini" data-act="test-shoot" data-side="dealer" data-target="self" data-shell="blank">자기 쏘기(공포탄)</button>
    </div>
    <div class="test-acts">
      <button class="mini" data-act="test-shoot" data-side="dealer" data-target="opponent" data-shell="live">나 쏘기(실탄)</button>
      <button class="mini" data-act="test-shoot" data-side="dealer" data-target="self" data-shell="live">자기 쏘기(실탄)</button>
    </div>
    <button class="mini test-wide" data-act="test-dealer-return" title="딜러가 어둠 속으로 사라졌다가 다시 나타나는 장면">👤 딜러 재등장</button>
    <button class="mini test-wide" data-act="test-grid-swap" title="라운드가 바뀔 때 아이템 칸 판 네 장이 바뀌는 장면 (끝나면 아이템 다시 채움)">🔁 판 바꾸기 (라운드 전환)</button>
    <button class="mini test-reload" data-act="test-reload">🔄 다시 장전</button>
    <div class="test-acts" title="입장 장면의 장소로 순간 이동 (화장실·복도에서는 자유 카메라가 켜짐)">
      <button class="mini" data-act="test-goto" data-where="bath">🚻 화장실</button>
      <button class="mini" data-act="test-goto" data-where="hall">🚶 복도</button>
      <button class="mini" data-act="test-goto" data-where="room">🎲 게임 방</button>
    </div>
    <div class="hall-tune" title="(임시) 복도 공간·불빛 맞추기 — 값을 정하면 없앤다">
      <div class="hall-tune-h">🏢 복도 조정 (임시)</div>
      <label>정면 벽 거리 <b data-ht-num="front"></b><input type="range" min="4" max="20" step="0.1" data-ht="front" /></label>
      <label>오른쪽 벽 거리 <b data-ht-num="right"></b><input type="range" min="3" max="16" step="0.1" data-ht="right" /></label>
      <label>화장실 오른쪽 벽 <b data-ht-num="bathR"></b><input type="range" min="0.9" max="3" step="0.05" data-ht="bathR" /></label>
      <label>오른쪽 큰 공간 천장 높이 <b data-ht-num="ceil"></b><input type="range" min="3.8" max="7" step="0.05" data-ht="ceil" /></label>
      <label>푸른 불빛 세기 <b data-ht-num="glow"></b><input type="range" min="0" max="3" step="0.05" data-ht="glow" /></label>
      <label class="fc-check"><input type="checkbox" data-ht-bright /> 💡 복도 환하게 (구조물 확인)</label>
      <button class="mini" data-act="ht-copy">📋 복도 값 복사</button>
    </div>

    <button class="mini test-wide" data-act="adren" title="아드레날린을 쓴 상태(감각이 끌어올려지고 음악이 선명해짐)를 켜고 끔">💉 아드레날린 상태 켜기</button>
    <button class="mini" data-act="retro">🎨 색감</button>
    <label class="wall-pick test-wall"><span>🧱 벽 너머 먹먹함 <b data-wall-num></b></span><input type="range" min="0" max="100" step="1" data-wall /></label>
    <div class="fc-body hidden">
      <div class="fc-help">W/A/S/D 이동 · Space 위 · C 아래<br />마우스 드래그 = 시선 · Shift = 천천히</div>
      <label class="fc-check"><input type="checkbox" data-act="fc-cross" checked /> 십자선</label>
      <div class="fc-now"></div>
      <button class="mini fc-copy" data-act="fc-save">💾 지금 시점 저장</button>
      <button class="mini fc-copy" data-act="fc-copy">📋 저장한 시점 복사</button>
      <button class="mini fc-copy" data-act="fc-clear">🗑 저장한 시점 지우기</button>
      <pre class="fc-saved"></pre>
    </div>
    <div class="test-label">장면 고정 — 체크한 자세에서 멈춤</div>
    <div class="hold-list">
      <label><input type="checkbox" data-act="hold-toggle" data-hold="stab" /> 돋보기 꽂음</label>
      <label><input type="checkbox" data-act="hold-toggle" data-hold="peek" /> 약실 확인</label>
      <label><input type="checkbox" data-act="hold-toggle" data-hold="aimSelf" /> 나를 겨눔</label>
      <label><input type="checkbox" data-act="hold-toggle" data-hold="aimDealer" /> 딜러를 겨눔</label>
      <label><input type="checkbox" data-act="hold-toggle" data-hold="dealerReady" /> 딜러 준비 자세</label>
      <label><input type="checkbox" data-act="hold-toggle" data-hold="dealerSelf" /> 딜러 자기 겨눔</label>
      <label><input type="checkbox" data-act="hold-toggle" data-hold="dealerAim" /> 딜러가 나를 겨눔</label>
      <label><input type="checkbox" data-act="hold-toggle" data-hold="eject" /> 맥주 후 총 든 자세</label>
      <label><input type="checkbox" data-act="hold-toggle" data-hold="saw" /> 톱질 자세</label>
      <label><input type="checkbox" data-act="hold-toggle" data-hold="dealerSaw" /> 딜러 톱 박음</label>
      <label><input type="checkbox" data-act="hold-toggle" data-hold="cuff" /> 딜러 수갑 시점</label>
      <label><input type="checkbox" data-act="hold-toggle" data-hold="cuffMe" /> 내 수갑 시점</label>
    </div>
    <button class="mini" data-act="hold-release">▶ 계속</button>
  </div>
  <div class="right-col hidden">
  <div class="tune-panel">
    <div class="test-head"><b>🛠 조정</b><button class="mini" data-act="tune-fold">접기</button></div>
    <button class="mini tune-pause" data-act="pause">⏸ 정지 (모든 움직임 멈춤)</button>
    <div class="tune-body">
      <div class="sfx-help">정지한 채 값을 바꾸면 바로 보입니다. 숫자 칸을 눌러 직접 쓰거나 −/+ (Shift 를 누르고 누르면 10배).</div>
      <div class="test-label">① 물건 위치·각도 — 화면에만 더해짐 (지금 동작에서 확인용)</div>
      <div class="tune-sel"><select data-tune-obj></select><button class="mini" data-act="tune-objs" title="목록 새로고침 (지금 손에 든 물건 포함)">🔄</button></div>
      <div class="tune-rows" data-sec="obj"></div>
      <div class="tune-info"></div>
      <button class="mini test-wide" data-act="tune-obj-reset">↺ 이 물건 되돌리기</button>
      <div class="test-label">② 딜러 손 모양 (손가락 마디)</div>
      <div class="tune-sel"><select data-tune-pose></select></div>
      <label class="fc-check"><input type="checkbox" data-act="tune-pose-show" /> 두 손을 이 모양으로 보기</label>
      <div class="tune-rows" data-sec="pose"></div>
      <div class="test-label">③ 연출 값 — 그 동작을 다시 하면 같이 바뀜</div>
      <div class="tune-rows" data-sec="param"></div>
      <button class="mini test-wide" data-act="tune-copy">📋 바꾼 값 복사</button>
      <button class="mini test-wide" data-act="tune-reset-all">↺ 전부 처음 값으로</button>
      <pre class="sfx-out tune-out"></pre>
    </div>
  </div>
  <div class="sfx-panel">
    <div class="test-head"><b>🔊 효과음 고르기</b><button class="mini" data-act="sfx-fold">펼치기</button></div>
    <div class="sfx-body hidden">
      <div class="sfx-help">◀ ▶ 로 후보를 바꾸고 ▶ 들어보기. 0번 = 지금 소리. 고른 소리는 게임에서도 그대로 들립니다.</div>
      <div class="sfx-rows"></div>
      <button class="mini sfx-copy" data-act="sfx-copy">📋 고른 번호 복사</button>
      <pre class="sfx-out"></pre>
    </div>
  </div>
  </div>
  <div class="crosshair hidden"></div>
  <div class="fc-pad">
    <div class="fc-tip">왼쪽 원 = 이동 · 화면 끌기 = 둘러보기 · ▲▼ = 위아래 · 🐢 = 천천히</div>
    <div class="fc-stick"><div class="fc-knob"></div></div>
    <div class="fc-ud">
      <button class="fc-hold" data-vert="1">▲</button>
      <button class="fc-hold" data-vert="-1">▼</button>
      <button data-act="fc-slow">🐢</button>
    </div>
  </div>
  <div class="title-card"></div>
  <div class="caption-wrap"><div class="caption"></div></div>
  <div class="say-wrap"><div class="say"></div></div>
  <div class="banner hidden"><span class="banner-text"></span><button class="mini hidden" data-act="banner"></button></div>
  <div class="log-panel hidden">
    <div class="log-head"><b>기록</b><button class="mini" data-act="log">닫기</button></div>
    <ul class="log"></ul>
  </div>
  <div class="layer modal-layer hidden"></div>
  <div class="layer start-layer hidden">
    <div class="music-pick">
      <label>🎵 음악 <select data-music></select></label>
      <label title="느리면 낮추세요. 자동 = 프레임이 느리면 스스로 낮춤">🖥 그래픽 <select data-gfx><option value="auto">자동</option><option value="0">높음</option><option value="1">보통</option><option value="2">낮음</option></select><b class="gfx-now" data-gfx-now></b></label>
      <label class="wall-pick" title="배경음악 크기 (100 = 기본)">🔉 배경음 크기 <input type="range" min="0" max="150" step="5" data-bgmvol /><b class="wall-num" data-bgmvol-num></b></label>
      <label class="wall-pick" title="배경음악이 벽 너머에서 들리는 정도">🧱 벽 너머 먹먹함 <input type="range" min="0" max="100" step="1" data-wall /><b class="wall-num" data-wall-num></b></label>
    </div>
    <div class="start-box">
      <div class="st-kicker">— 4F · 끝방 —</div>
      <h1 class="st-title">SHOTGUN<span>ROULETTE</span></h1>
      <p class="st-story">큰돈이 필요한 사람만 이 문을 두드린다.<br />딜러를 이기면 돈가방을 들고 걸어 나간다.<br /><b>지면, 나가는 길은 없다.</b></p>
      <div class="st-buttons">
        <button class="st-resume hidden" data-act="resume">▶ 하던 판 이어하기</button>
        <div class="st-row">
          <button class="st-start" data-act="start">START</button>
          <label class="st-skip"><input type="checkbox" data-skip-intro /> 입장 연출 건너뛰기</label>
        </div>
      </div>
      <p class="hint">🔊 소리를 켜고 플레이하세요 · 테이블 위 물건과 샷건을 직접 눌러서 조작합니다</p>
      <button class="st-guide" data-act="guide">📖 가이드 · 규칙</button>
    </div>
    <div class="guide hidden">
      <div class="guide-box">
        <button class="guide-x" data-act="guide-close" title="닫기">✕</button>
        <div class="guide-page"></div>
        <div class="guide-nav">
          <button class="guide-arrow" data-act="guide-prev" title="이전">◀</button>
          <span class="guide-num"></span>
          <button class="guide-arrow" data-act="guide-next" title="다음">▶</button>
        </div>
      </div>
    </div>
    <button class="test-btn" data-act="start-test">🧪 테스트 모드</button>
  </div>
`;

// (66차 사용자) 테스트 모드 비밀번호 (SHA-256 값만 둠). 바꾸려면 새 비밀번호의 SHA-256 값으로 교체
const TEST_HASH = 'a59910ac6bb073fc868cfa351b83464216331062da911566ed9caf2f8aef941c';
async function sha256(text) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

// (66차 사용자) 가이드 — 지금까지의 규칙 (한 쪽이 길면 나눠서 ◀ ▶)
const GUIDE = [
  {
    t: '게임 목표',
    b: `<p>딜러와 샷건 한 자루로 번갈아 쏘는 게임입니다. 상대의 목숨(⚡)을 모두 없애면 그 라운드를 이깁니다.</p>
      <ul><li>라운드는 3개입니다.</li><li>1·2라운드에서 지면 그 라운드를 처음부터 다시 합니다.</li><li>3라운드에서 지면 게임 오버.</li><li>3라운드까지 이기면 돈가방을 들고 나갑니다.</li></ul>`,
  },
  {
    t: '조작',
    b: `<ul><li>테이블 위의 물건을 직접 눌러서 조작합니다.</li>
      <li><b>아이템</b>: 누르면 설명창 → [사용]을 눌러야 씁니다.</li>
      <li><b>샷건</b>: 누르면 총을 듭니다 → 테이블의 <b>"딜러"</b> 칸 또는 <b>"나"</b> 칸을 눌러 쏠 대상을 고릅니다.</li>
      <li>내 차례에는 쏘기 전에 아이템을 여러 개 쓸 수 있습니다.</li></ul>`,
  },
  {
    t: '차례',
    b: `<ul><li>항상 내가 먼저 합니다 (다시 장전한 뒤에도).</li>
      <li><b>딜러를 쏘면</b> 실탄이든 공포탄이든 차례가 딜러에게 넘어갑니다.</li>
      <li><b>나를 쐈는데 공포탄</b>이면 차례가 그대로 내게 남습니다.</li>
      <li><b>나를 쐈는데 실탄</b>이면 목숨을 잃고 차례가 넘어갑니다.</li>
      <li>탄이 다 떨어지면 다시 장전하고 아이템을 받습니다.</li></ul>`,
  },
  {
    t: '라운드별 목숨과 탄',
    b: `<table class="guide-t"><tr><th></th><th>목숨</th><th>탄 개수</th></tr>
      <tr><td>1라운드</td><td>3</td><td>2~5발</td></tr>
      <tr><td>2라운드</td><td>4</td><td>3~7발</td></tr>
      <tr><td>3라운드</td><td>6</td><td>5~8발</td></tr></table>
      <ul><li>1·2라운드: 장전할 때 실탄·공포탄 개수를 알려 줍니다.</li>
      <li>3라운드: <b>총 개수만</b> 알려 줍니다.</li>
      <li>실탄과 공포탄은 개수가 비슷하게 섞입니다.</li>
      <li>3라운드에서 목숨이 2개 이하가 되면 더 이상 회복할 수 없습니다 (깨진 번개).</li></ul>`,
  },
  {
    t: '아이템 받기',
    b: `<ul><li>장전할 때마다 나와 딜러가 같은 개수를 받습니다.</li>
      <li>1·2라운드: 탄 3발 이하 1개 / 4~6발 2개 / 7발 3개.</li>
      <li>3라운드: 4개 (탄 8발이면 5개).</li>
      <li>가끔 하나 더 받거나 하나 덜 받습니다.</li>
      <li>아이템 칸은 8칸. 꽉 차면 더 받지 못합니다.</li>
      <li>1라운드에는 💊 알약과 🖊️ 변환기가 나오지 않습니다.</li>
      <li>라운드가 끝나면 아이템은 모두 사라집니다.</li></ul>`,
  },
  {
    t: '아이템 (1)',
    b: `<ul><li>🔍 <b>돋보기</b> — 지금 약실의 탄이 실탄인지 공포탄인지 봅니다.</li>
      <li>⛓️ <b>수갑</b> — 상대의 다음 차례를 한 번 건너뜁니다. 풀리기 전에는 다시 못 씁니다.</li>
      <li>🪚 <b>톱</b> — 다음 탄이 실탄이면 피해 2. 쏘고 나면 원래대로.</li>
      <li>🚬 <b>담배</b> — 목숨 1 회복 (최대치는 넘지 않음).</li>
      <li>🍺 <b>맥주</b> — 지금 탄을 쏘지 않고 빼냅니다. 차례는 그대로.</li></ul>`,
  },
  {
    t: '아이템 (2)',
    b: `<ul><li>🔄 <b>인버터</b> — 지금 탄을 반대로 바꿉니다 (실탄 ↔ 공포탄).</li>
      <li>📱 <b>대포폰</b> — 지금 탄을 뺀 나머지 중 한 발의 순서와 종류를 알려 줍니다. 남은 탄이 3발 이상일 때만.</li>
      <li>💉 <b>아드레날린</b> — 딜러의 아이템 하나를 빼앗아 바로 씁니다 (아드레날린은 못 빼앗음).</li>
      <li>💊 <b>수상한 알약</b> — 50%로 목숨 +2, 나머지는 목숨 -1.</li>
      <li>🖊️ <b>변환기</b> — 내 다른 아이템 하나를 무작위 아이템으로 바꿉니다.</li></ul>`,
  },
];

const SPEEDS = [1, 1.5, 2, 0.5]; // (2026-11-15 사용자) 0.5배 추가
// 휴대폰 화면: 가로로 눕힌 휴대폰(높이가 낮음) 또는 세로 휴대폰(폭이 좁음). style.css 의 같은 조건과 맞춘다
const PHONE_MQ = '(max-height: 520px), (max-width: 600px)';
// 자유 카메라로 저장할 수 있는 시점 (이름은 stage.view() 의 이름)
export const FREE_VIEWS = [
  ['base', '기본 시점'],
  ['gunHeld', '총 든 시점'],
  ['aimSelf', '나를 겨눔'],
  ['aimDealer', '딜러를 겨눔'],
  ['board', '라이프 확인'],
  ['strip', '탄 확인'],
  ['sit', '딜러 보기'],
  ['myItems', '내 아이템'],
  ['dealerItems', '딜러 아이템'],
  ['gun', '총 집기'],
  ['rim', '돋보기 테두리'],
  ['hold', '총 들고 보기'],
];
const SHELL = { live: '실탄', blank: '공포탄' };

export class Hud {
  /** @param handlers { onStart(test), onSpeed(v), onTestReset(), onTestItem(side, id), onTestShoot(side, target), onTestReload(), onFreeCam(on), onFreeCamSave(name), onFreeCamGo(name), onFreeCamClear(name), onFreeCamCopy() } */
  constructor(root, handlers) {
    this.root = root;
    this.h = handlers;
    root.innerHTML = TEMPLATE;
    this.$ = (sel) => root.querySelector(sel);
    this.speedIdx = 0;
    this.bannerCb = null;
    this.modalButtons = {};
    root.addEventListener('click', (ev) => this._onClick(ev));
    this._wirePad();
    this._wireHallTune();
  }
  /** (55차) 복도 조정 막대: 값은 handlers.hallTune(=HALL_TUNE) 에 바로 쓰고 onHallTune(key) 로 알린다 */
  _wireHallTune() {
    const T = this.h.hallTune;
    const box = this.$('.hall-tune');
    if (!T || !box) return;
    const show = () => {
      for (const r of box.querySelectorAll('[data-ht]')) {
        r.value = T[r.dataset.ht];
        box.querySelector(`[data-ht-num="${r.dataset.ht}"]`).textContent = Number(T[r.dataset.ht]).toFixed(2);
      }
      box.querySelector('[data-ht-bright]').checked = !!T.bright;
    };
    show();
    box.addEventListener('input', (ev) => {
      const r = ev.target.closest('[data-ht]');
      if (r) {
        T[r.dataset.ht] = Number(r.value);
        show();
        this.h.onHallTune?.(r.dataset.ht);
      }
      if (ev.target.matches('[data-ht-bright]')) {
        T.bright = ev.target.checked;
        this.h.onHallTune?.('bright');
      }
    });
    box.addEventListener('keydown', (ev) => ev.stopPropagation());
    this._hallTuneText = () => `복도 값: 정면 벽 ${T.front.toFixed(2)} / 오른쪽 벽 ${T.right.toFixed(2)} / 화장실 오른쪽 벽 ${T.bathR.toFixed(2)} / 천장 ${T.ceil.toFixed(2)} / 불빛 ${T.glow.toFixed(2)}`;
  }
  /** 휴대폰 화면(가로로 눕혀도 높이가 낮음 / 세로로 좁음)인가 — 패널을 접어 두고 하나씩만 펼친다 */
  get phone() {
    return matchMedia(PHONE_MQ).matches;
  }
  /** 패널 접기/펼치기. which = 'test' | 'tune' | 'sfx'. 휴대폰에서는 하나를 펼치면 나머지는 접는다 */
  fold(which, folded) {
    const btn = this.$(`[data-act="${which}-fold"]`);
    if (which === 'test') this.$('.test-panel').classList.toggle('folded', folded);
    else this.$(`.${which}-body`).classList.toggle('hidden', folded);
    if (btn) btn.textContent = folded ? '펼치기' : '접기';
    if (!folded && this.phone) for (const w of ['test', 'tune', 'sfx']) if (w !== which) this.fold(w, true);
  }
  isFolded(which) {
    return which === 'test' ? this.$('.test-panel').classList.contains('folded') : this.$(`.${which}-body`).classList.contains('hidden');
  }
  /** 자유 카메라 터치 조작 (휴대폰): 왼쪽 아래 원 = 이동, ▲▼ = 위아래 (누르고 있는 동안), 🐢 = 천천히 */
  _wirePad() {
    const base = this.$('.fc-stick');
    const knob = this.$('.fc-knob');
    let id = null;
    let cx = 0;
    let cy = 0;
    const move = (e) => {
      if (e.pointerId !== id) return;
      const R = base.clientWidth * 0.38;
      let dx = e.clientX - cx;
      let dy = e.clientY - cy;
      const d = Math.hypot(dx, dy);
      if (d > R) {
        dx *= R / d;
        dy *= R / d;
      }
      knob.style.transform = `translate(${dx}px, ${dy}px)`;
      this.h.onFreeCamStick?.(dx / R, dy / R);
    };
    const end = (e) => {
      if (e.pointerId !== id) return;
      id = null;
      knob.style.transform = '';
      this.h.onFreeCamStick?.(0, 0);
    };
    base.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      id = e.pointerId;
      base.setPointerCapture?.(id);
      const r = base.getBoundingClientRect();
      cx = r.left + r.width / 2;
      cy = r.top + r.height / 2;
      move(e);
    });
    base.addEventListener('pointermove', move);
    base.addEventListener('pointerup', end);
    base.addEventListener('pointercancel', end);
    for (const b of this.root.querySelectorAll('.fc-hold')) {
      const v = Number(b.dataset.vert);
      b.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        b.setPointerCapture?.(e.pointerId);
        b.classList.add('on');
        this.h.onFreeCamVert?.(v);
      });
      const up = () => {
        b.classList.remove('on');
        this.h.onFreeCamVert?.(0);
      };
      b.addEventListener('pointerup', up);
      b.addEventListener('pointercancel', up);
    }
  }
  /** 오른쪽 위 🎵 버튼 모양 (muted = 꺼짐) */
  setBgmIcon(muted) {
    const b = this.$('.bgm-btn');
    b.classList.toggle('off', !!muted);
    b.textContent = muted ? '🔇' : '🎵';
  }
  /** 벽 너머 먹먹함 막대 (시작 화면·테스트 패널 두 곳, 같이 움직임). 바꾸면 onWall(0~100) */
  setWall(v) {
    const all = this.root.querySelectorAll('[data-wall]');
    const nums = this.root.querySelectorAll('[data-wall-num]');
    const show = (x) => nums.forEach((n) => (n.textContent = String(x)));
    show(v);
    for (const el of all) {
      el.value = String(v);
      el.oninput = () => {
        for (const o of all) if (o !== el) o.value = el.value;
        show(el.value);
        this.h.onWall?.(Number(el.value));
      };
    }
  }
  /** 그래픽 품질 고르기 (시작 화면). 바꾸면 onGfx('auto' | '0' | '1' | '2') */
  setGfx(mode) {
    const sel = this.$('[data-gfx]');
    sel.value = String(mode);
    sel.onchange = () => this.h.onGfx?.(sel.value);
  }
  /** 자동일 때 지금 적용된 단계를 옆에 작게 보여 준다 */
  setGfxNow(mode, q) {
    this.$('[data-gfx-now]').textContent = mode === 'auto' ? `(지금: ${['높음', '보통', '낮음'][q]})` : '';
  }
  /** 배경음 크기 막대 (시작 화면). 바꾸면 onBgmVol(0~150) */
  setBgmVol(v) {
    const el = this.$('[data-bgmvol]');
    const num = this.$('[data-bgmvol-num]');
    el.value = String(v);
    num.textContent = String(v);
    el.oninput = () => {
      num.textContent = el.value;
      this.h.onBgmVol?.(Number(el.value));
    };
  }
  /** 시작 화면의 음악 고르기: names = 곡 이름들, cur = 고른 번호. 바꾸면 onMusic(번호) */
  setMusicList(names, cur) {
    const sel = this.$('[data-music]');
    sel.innerHTML = names.map((n, i) => `<option value="${i}">${n}</option>`).join('');
    sel.value = String(cur);
    sel.onchange = () => this.h.onMusic?.(Number(sel.value));
  }

  _onClick(ev) {
    const el = ev.target.closest('[data-act]');
    if (!el || el.disabled) return;
    switch (el.dataset.act) {
      case 'resume':
        this.$('.start-layer').classList.add('hidden');
        this.h.onResume?.();
        break;
      case 'guide':
        this.openGuide(0);
        break;
      case 'guide-close':
        this.$('.guide').classList.add('hidden');
        break;
      case 'guide-prev':
      case 'guide-next':
        this.openGuide(this._guidePage + (el.dataset.act === 'guide-next' ? 1 : -1));
        break;
      case 'fullscreen':
        this.toggleFullscreen();
        break;
      case 'start-test':
        // (66차 사용자) 테스트 모드는 비밀번호를 아는 사람만 (한 번 맞히면 그 기기에서는 다시 묻지 않음)
        this._unlockTest().then((ok) => {
          if (!ok) return;
          this.$('.start-layer').classList.add('hidden');
          this.h.onStart(true, this.$('[data-skip-intro]').checked);
        });
        break;
      case 'start': {
        this.$('.start-layer').classList.add('hidden');
        const skip = this.$('[data-skip-intro]').checked;
        try {
          localStorage.setItem('skipIntro', skip ? '1' : '0');
        } catch {}
        this.h.onStart(false, skip);
        break;
      }
      case 'test-reset':
        this.h.onTestReset?.();
        break;
      case 'test-item':
        this.h.onTestItem?.(el.dataset.side, el.dataset.id);
        break;
      case 'ht-copy': {
        const txt = this._hallTuneText?.() || '';
        navigator.clipboard?.writeText(txt).catch(() => {});
        el.textContent = '📋 복사함';
        setTimeout(() => (el.textContent = '📋 복도 값 복사'), 1200);
        break;
      }
      case 'test-goto':
        this.h.onTestGoto?.(el.dataset.where);
        break;
      case 'test-shoot':
        this.h.onTestShoot?.(el.dataset.side, el.dataset.target, el.dataset.shell);
        break;
      case 'test-reload':
        this.h.onTestReload?.();
        break;
      case 'test-grid-swap':
        this.h.onTestGridSwap?.();
        break;
      case 'test-dealer-return':
        this.h.onTestDealerReturn?.();
        break;
      case 'retro': {
        const on = this.h.onRetro?.();
        el.textContent = on ? '🎨 색감 끄기' : '🎨 색감 켜기';
        break;
      }
      case 'sfx-prev':
      case 'sfx-next': {
        const key = el.dataset.key;
        const n = this.sfxDefs[key].list.length + 1;
        const cur = this.sfxPick[key] ?? 0;
        const i = (cur + (el.dataset.act === 'sfx-next' ? 1 : n - 1)) % n;
        this.sfxPick[key] = i;
        this.h.onSfxPick?.(key, i);
        this._sfxRows();
        this.h.onSfxPlay?.(key);
        break;
      }
      case 'sfx-play':
        this.h.onSfxPlay?.(el.dataset.key);
        break;
      case 'sfx-fold':
      case 'tune-fold':
      case 'test-fold': {
        const w = el.dataset.act.split('-')[0];
        this.fold(w, !this.isFolded(w));
        break;
      }
      case 'fc-slow':
        el.classList.toggle('on', !!this.h.onFreeCamSlow?.());
        break;
      case 'sfx-copy': {
        const txt = this._sfxText();
        this.$('.sfx-out').textContent = txt;
        navigator.clipboard?.writeText(txt).catch(() => {});
        break;
      }
      case 'pause-any': {
        // (51차 사용자) 임시 일시정지: 실제 게임에서도(처음 화장실부터) 멈출 수 있게
        const on = this.h.onPauseAny?.();
        el.textContent = on ? '▶' : '⏸';
        el.classList.toggle('on', !!on);
        let veil = this.root.querySelector('.pause-veil');
        if (!veil) {
          veil = document.createElement('div');
          veil.className = 'pause-veil';
          veil.textContent = '일시정지';
          this.root.appendChild(veil);
        }
        veil.classList.toggle('show', !!on);
        break;
      }
      case 'bgm':
        el.classList.toggle('off', !!this.h.onBgmToggle?.());
        el.textContent = el.classList.contains('off') ? '🔇' : '🎵';
        break;
      case 'adren': {
        const on = this.h.onAdrenaline?.();
        el.textContent = on ? '💉 아드레날린 상태 끄기' : '💉 아드레날린 상태 켜기';
        el.classList.toggle('on', !!on);
        break;
      }
      case 'pause': {
        const on = this.h.onPause?.();
        el.textContent = on ? '▶ 다시 움직이기' : '⏸ 정지 (모든 움직임 멈춤)';
        el.classList.toggle('on', !!on);
        break;
      }
      case 'tune-dec':
      case 'tune-inc': {
        const inp = el.parentElement.querySelector('input');
        const st = Number(inp.step) * (ev.shiftKey ? 10 : 1);
        const v = Math.round((Number(inp.value) + (el.dataset.act === 'tune-inc' ? st : -st)) * 10000) / 10000;
        inp.value = String(v);
        this._syncRange(inp);
        this.h.onTune?.(inp.dataset.tuneId, v);
        break;
      }
      case 'tune-objs':
        this.h.onTuneObjs?.();
        break;
      case 'tune-obj-reset':
        this.h.onTuneObjReset?.();
        break;
      case 'tune-pose-show':
        this.h.onTunePoseShow?.(el.checked);
        break;
      case 'tune-copy': {
        const txt = this.h.onTuneCopy?.() ?? '';
        this.$('.tune-out').textContent = txt;
        navigator.clipboard?.writeText(txt).catch(() => {});
        break;
      }
      case 'tune-reset-all':
        this.h.onTuneResetAll?.();
        break;
      case 'hold-toggle':
        this.h.onHold?.(el.dataset.hold, el.checked);
        break;
      case 'hold-release':
        this.h.onHoldRelease?.();
        break;
      case 'fc-toggle': {
        const on = this.$('.fc-body').classList.contains('hidden');
        this.$('.fc-body').classList.toggle('hidden', !on);
        el.textContent = on ? '🎥 자유 카메라 끄기' : '🎥 자유 카메라 켜기';
        el.classList.toggle('on', on);
        this.$('.test-panel').classList.toggle('fc-on', on);
        this.$('.fc-pad').classList.toggle('on', on);
        this.root.classList.toggle('fc-on', on);
        // 휴대폰: 화면을 넓게 보도록 오른쪽 패널은 접는다
        if (on && this.phone) {
          this.fold('tune', true);
          this.fold('sfx', true);
        }
        this._crosshair();
        // 켜면 자유 카메라 버튼·저장 버튼이 패널 위쪽에 보이게 스크롤
        if (on) {
          const p = this.$('.test-panel');
          requestAnimationFrame(() => (p.scrollTop = this.$('.fc-body').offsetTop - 4));
        }
        el.blur();
        this.h.onFreeCam?.(on);
        break;
      }
      case 'fc-cross':
        this._crosshair();
        break;
      case 'fc-save':
        this.h.onFreeCamSave?.();
        el.blur();
        break;
      case 'fc-clear':
        this.h.onFreeCamClear?.();
        el.blur();
        break;
      case 'fc-copy':
        this.h.onFreeCamCopy?.();
        el.blur();
        break;
      case 'speed':
        this.speedIdx = (this.speedIdx + 1) % SPEEDS.length;
        el.textContent = `${SPEEDS[this.speedIdx]}x`;
        this.h.onSpeed(SPEEDS[this.speedIdx]);
        break;
      case 'log':
        this.$('.log-panel').classList.toggle('hidden');
        break;
      case 'banner':
        this.bannerCb?.();
        break;
      case 'modal': {
        const cb = this.modalButtons[el.dataset.key];
        this.closeModal();
        cb?.();
        break;
      }
    }
  }

  // ───────── (66차) 테스트 모드 잠금 ─────────
  async _unlockTest() {
    try {
      if (localStorage.getItem('testKey') === TEST_HASH) return true;
    } catch {}
    const pw = prompt('테스트 모드 비밀번호');
    if (!pw) return false;
    const h = await sha256(pw.trim());
    if (h !== TEST_HASH) {
      alert('비밀번호가 틀렸습니다.');
      return false;
    }
    try {
      localStorage.setItem('testKey', h);
    } catch {}
    return true;
  }

  // ───────── (66차) 프레임 표시 ─────────
  showFps(on) {
    const el = this.$('.fps');
    el.classList.toggle('hidden', !on);
    if (!on || this._fpsOn) return;
    this._fpsOn = true;
    let n = 0;
    let t0 = performance.now();
    const loop = (t) => {
      n++;
      if (t - t0 >= 500) {
        el.textContent = `${Math.round((n * 1000) / (t - t0))} FPS`;
        n = 0;
        t0 = t;
      }
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }

  // ───────── (66차) 전체화면: 누를 때마다 켜기/끄기, 켜면 가로로 고정 ─────────
  async toggleFullscreen() {
    const d = document;
    const on = !!(d.fullscreenElement || d.webkitFullscreenElement);
    try {
      if (on) {
        try {
          screen.orientation?.unlock?.();
        } catch {}
        await (d.exitFullscreen?.() ?? d.webkitExitFullscreen?.());
        return;
      }
      const el = d.documentElement;
      const req = el.requestFullscreen ?? el.webkitRequestFullscreen;
      if (!req) {
        // 아이폰 사파리는 웹페이지 전체화면을 지원하지 않는다 → 홈 화면에 추가해서 열면 주소창 없이 열림
        this.toast('아이폰은 공유 버튼 → "홈 화면에 추가" 로 열면 주소창 없이 전체화면이 됩니다.');
        return;
      }
      await req.call(el, { navigationUI: 'hide' });
      await screen.orientation?.lock?.('landscape').catch(() => {});
    } catch {
      this.toast('이 브라우저에서는 전체화면을 쓸 수 없습니다.');
    }
  }
  toast(text, ms = 3200) {
    let el = this.$('.toast');
    if (!el) {
      el = document.createElement('div');
      el.className = 'toast';
      this.root.appendChild(el);
    }
    el.textContent = text;
    el.classList.add('show');
    clearTimeout(this._toastT);
    this._toastT = setTimeout(() => el.classList.remove('show'), ms);
  }

  // ───────── (66차) 가이드: 규칙을 쪽으로 나눠 ◀ ▶ 로 넘김 ─────────
  openGuide(i) {
    const n = GUIDE.length;
    this._guidePage = Math.max(0, Math.min(n - 1, i));
    const g = GUIDE[this._guidePage];
    this.$('.guide-page').innerHTML = `<h3>${g.t}</h3>${g.b}`;
    this.$('.guide-num').textContent = `${this._guidePage + 1} / ${n}`;
    this.$('[data-act="guide-prev"]').disabled = this._guidePage === 0;
    this.$('[data-act="guide-next"]').disabled = this._guidePage === n - 1;
    this.$('.guide').classList.remove('hidden');
  }

  showStart(canResume = false) {
    this.$('[data-act="resume"]').classList.toggle('hidden', !canResume);
    try {
      this.$('[data-skip-intro]').checked = localStorage.getItem('skipIntro') === '1';
    } catch {}
    this.$('.start-layer').classList.remove('hidden');
    // (66차 사용자) 처음 사이트에 들어오면 가이드를 한 번 열어 준다
    try {
      if (!localStorage.getItem('guideSeen')) {
        localStorage.setItem('guideSeen', '1');
        this.openGuide(0);
      }
    } catch {}
  }

  /** 테스트 모드 패널: 나/딜러 각각 아이템 10종 버튼(누르면 그쪽이 바로 사용) + 쏘기 + 장전 + 초기화 */
  showTestPanel(on) {
    const p = this.$('.test-panel');
    p.classList.toggle('hidden', !on);
    this.$('.fc-quick').classList.toggle('hidden', !on);
    // (66차 사용자) 일반 게임: 정지 버튼 없음 + 오른쪽 위에 아주 작은 프레임 표시
    this.$('.pause-btn').classList.toggle('hidden', !on);
    this.showFps(!on);
    if (on) {
      for (const el of this.root.querySelectorAll('.test-items')) {
        const side = el.dataset.side;
        el.innerHTML = Object.entries(ITEMS)
          .map(([id, it]) => `<button class="mini" data-act="test-item" data-side="${side}" data-id="${id}" title="${it.name}">${it.icon}</button>`)
          .join('');
      }
    }
  }

  // ───────── 효과음 후보 (테스트 모드 오른쪽) ─────────
  /** defs = SFX (sfxVariants.js), pick = 고른 번호들 */
  showSfxPanel(on, defs, pick) {
    this.$('.right-col').classList.toggle('hidden', !on);
    if (!on) return;
    // 휴대폰은 화면이 좁아서 🛠 조정은 접은 채로 시작 (필요할 때 펼치면 테스트 패널이 접힘)
    if (this.phone) this.fold('tune', true);
    this.sfxDefs = defs;
    this.sfxPick = { ...pick };
    this._sfxRows();
  }
  _sfxRows() {
    this.$('.sfx-rows').innerHTML = Object.entries(this.sfxDefs)
      .map(([key, v]) => {
        const i = this.sfxPick[key] ?? 0;
        const name = i === 0 ? '지금 소리' : v.list[i - 1].name;
        return `<div class="sfx-row"><div class="sfx-label">${v.label}</div>
          <div class="sfx-ctl"><button class="mini" data-act="sfx-prev" data-key="${key}">◀</button>
          <span class="sfx-name" title="${name}">${i}. ${name}</span>
          <button class="mini" data-act="sfx-next" data-key="${key}">▶</button>
          <button class="mini" data-act="sfx-play" data-key="${key}" title="들어보기">🔊</button></div></div>`;
      })
      .join('');
  }
  // ───────── 🛠 조정 패널 ─────────
  /** sec = 'obj' | 'pose' | 'param', rows = [{ id, label, value, step, group? }] */
  tuneRows(sec, rows) {
    const box = this.$(`.tune-rows[data-sec="${sec}"]`);
    let html = '';
    let grp = null;
    for (const r of rows) {
      if (r.group && r.group !== grp) {
        grp = r.group;
        html += `<div class="tune-grp">${grp}</div>`;
      }
      // (2026-11-15 사용자) 숫자·화살표에 더해 슬라이더로도 조정
      const v0 = r.value === '' ? 0 : Number(r.value);
      const mn = r.min ?? v0 - r.step * 60;
      const mx = r.max ?? v0 + r.step * 60;
      html += `<div class="tune-row"><span class="tune-lab" title="${r.label}">${r.label}</span>
        <button class="mini" data-act="tune-dec">−</button><input type="number" data-tune-id="${r.id}" step="${r.step}" value="${r.value}" />
        <button class="mini" data-act="tune-inc">+</button>
        <input type="range" class="tune-range" data-tune-range="${r.id}" min="${mn}" max="${mx}" step="${r.step}" value="${v0}" /></div>`;
    }
    box.innerHTML = html;
    if (!box._wired) {
      box._wired = true;
      box.addEventListener('input', (ev) => {
        const rg = ev.target.closest('input[data-tune-range]');
        if (rg) {
          const num = rg.parentElement.querySelector('input[data-tune-id]');
          num.value = rg.value;
          this.h.onTune?.(num.dataset.tuneId, Number(rg.value));
          return;
        }
        const inp = ev.target.closest('input[data-tune-id]');
        if (inp && inp.value !== '' && !Number.isNaN(Number(inp.value))) {
          this._syncRange(inp);
          this.h.onTune?.(inp.dataset.tuneId, Number(inp.value));
        }
      });
      // 숫자 칸에 쓰는 동안 자유 카메라(W/A/S/D) 등으로 키가 새지 않게
      box.addEventListener('keydown', (ev) => ev.stopPropagation());
    }
  }
  /** 숫자 칸 값에 슬라이더를 맞춘다 (범위를 넘으면 범위를 넓힘) */
  _syncRange(inp) {
    const rg = inp.parentElement.querySelector('input[data-tune-range]');
    if (!rg) return;
    const v = Number(inp.value);
    if (v < Number(rg.min)) rg.min = String(v);
    if (v > Number(rg.max)) rg.max = String(v);
    rg.value = String(v);
  }
  /** 숫자 칸 값만 바꾼다 (다시 그리지 않음) */
  tuneSet(id, v) {
    const inp = this.$(`input[data-tune-id="${id}"]`);
    if (inp && document.activeElement !== inp) {
      inp.value = String(v);
      this._syncRange(inp);
    }
  }
  tuneInfo(text) {
    this.$('.tune-info').textContent = text;
  }
  /** 드롭다운: which = 'obj' | 'pose', items = [[값, 이름]] */
  tuneSelect(which, items, cur, onChange) {
    const sel = this.$(`[data-tune-${which}]`);
    sel.innerHTML = items.map(([v, n]) => `<option value="${v}">${n}</option>`).join('');
    if (cur != null) sel.value = String(cur);
    sel.onchange = () => onChange(sel.value);
  }
  _sfxText() {
    return Object.entries(this.sfxDefs)
      .map(([key, v]) => {
        const i = this.sfxPick[key] ?? 0;
        return `${v.label}: ${i}번 (${i === 0 ? '지금 소리' : v.list[i - 1].name})`;
      })
      .join(String.fromCharCode(10));
  }

  // ───────── 자유 카메라 ─────────
  _crosshair() {
    const on = !this.$('.fc-body').classList.contains('hidden') && this.$('[data-act="fc-cross"]').checked;
    this.$('.crosshair').classList.toggle('hidden', !on);
  }
  /** 지금 자유 카메라 위치 (계속 갱신) */
  freeCamNow(text) {
    this.$('.fc-now').textContent = text;
  }
  /** 저장한 좌표 (복사해서 보내 줄 글) */
  freeCamSaved(text) {
    this.$('.fc-saved').textContent = text;
  }

  // ───────── 자막 / 제목 ─────────
  caption(text, tone = '') {
    // (50차 사용자) 자막은 모두 없앤다 — 테스트 모드의 [장면 고정] 안내만 남김
    if (text && !String(text).startsWith('⏸')) text = '';
    const el = this.$('.caption');
    el.className = `caption ${tone}`;
    el.textContent = text ?? '';
    void el.offsetWidth;
    if (text) el.classList.add('show');
  }
  /**
   * 말 상자 (참고 GIF처럼): 검은 상자 안에 글자가 왼쪽부터 한 글자씩 지지직 나타난다.
   * 막 나온 글자는 흐릿하게 흔들리다 또렷해진다. 딜러의 말·대포폰 정보에만 쓴다.
   * 다 찍히면 hold 동안 남았다가 사라진다. 다 찍힐 때 resolve.
   */
  say(text, { hold = 2200, step = 90, tick = null } = {}) {
    const el = this.$('.say');
    const my = (this._sayId = (this._sayId ?? 0) + 1);
    clearTimeout(this._sayHide);
    el.innerHTML = '';
    el.classList.remove('out');
    el.classList.add('show');
    const chars = [...text];
    return new Promise((resolve) => {
      let i = 0;
      const next = () => {
        if (my !== this._sayId) return resolve();
        if (i >= chars.length) {
          this._sayHide = setTimeout(() => {
            if (my !== this._sayId) return;
            el.classList.add('out');
            setTimeout(() => my === this._sayId && el.classList.remove('show', 'out'), 350);
          }, hold);
          return resolve();
        }
        const ch = chars[i++];
        const sp = document.createElement('span');
        sp.className = ch === ' ' ? 'sp' : 'ch new';
        sp.textContent = ch === ' ' ? ' ' : ch;
        sp.style.setProperty('--jx', `${(Math.random() - 0.5) * 4}px`);
        sp.style.setProperty('--jy', `${(Math.random() - 0.5) * 3}px`);
        sp.style.animationDelay = `${-Math.random() * 2}s`;
        el.appendChild(sp);
        if (ch !== ' ') {
          tick?.();
          setTimeout(() => sp.classList.remove('new'), 160);
        }
        // 띄어쓰기·문장부호 뒤는 조금 쉬고, 한글은 한 글자씩
        const pause = /[.…,!?」]/.test(ch) ? step * 2.2 : ch === ' ' ? step * 0.6 : step;
        setTimeout(next, pause);
      };
      next();
    });
  }
  sayClear() {
    this._sayId = (this._sayId ?? 0) + 1;
    const el = this.$('.say');
    el.classList.remove('show', 'out');
    el.innerHTML = '';
  }
  title(text) {
    const el = this.$('.title-card');
    el.textContent = text;
    el.classList.remove('show');
    void el.offsetWidth;
    el.classList.add('show');
  }

  // ───────── 안내 띠 (예: 누구를 쏠까요?) ─────────
  banner(text, button = null, onButton = null) {
    this.$('.banner-text').textContent = text;
    const b = this.$('[data-act="banner"]');
    b.classList.toggle('hidden', !button);
    b.textContent = button ?? '';
    this.bannerCb = onButton;
    this.$('.banner').classList.remove('hidden');
  }
  hideBanner() {
    this.$('.banner').classList.add('hidden');
    this.bannerCb = null;
  }

  // ───────── 기록 ─────────
  log(e) {
    const d = describeEvent(e);
    if (!d) return;
    const li = document.createElement('li');
    li.className = d.tone;
    li.textContent = d.text;
    const ul = this.$('.log');
    ul.appendChild(li);
    while (ul.children.length > 200) ul.firstChild.remove();
    ul.scrollTop = ul.scrollHeight;
  }
  clearLog() {
    this.$('.log').innerHTML = '';
  }

  // ───────── 개발용 정보 (나중에 지울 예정) ─────────
  dev(info) {
    if (!info) {
      this.$('.dev').innerHTML = '';
      return;
    }
    const bolts = (hp, max) => '⚡'.repeat(hp) + '·'.repeat(Math.max(0, max - hp));
    // 3라운드는 총 개수만 (실탄/공포탄 비율은 비공개)
    const shells = info.tally ? `실 ${info.tally.live} / 공 ${info.tally.blank}` : info.total != null ? `총 ${info.total}발` : '…';
    const hints = info.hints.length ? info.hints.map((h) => `${h.position + 1}번째 ${SHELL[h.type]}`).join(', ') : '-';
    // (66차 사용자) 라운드 / 딜러 / 나 / 남은 탄 / 힌트 — 기능마다 한 줄씩
    this.$('.dev').innerHTML = `
      <div><b>${info.round}라운드</b></div>
      <div>딜러 ${bolts(info.hp.dealer, info.maxHp)}</div>
      <div>나 ${bolts(info.hp.player, info.maxHp)}</div>
      <div>남은 탄: ${shells}</div>
      <div class="hint-line">힌트: ${hints}</div>`;
  }

  // ───────── 설명창 / 결과창 ─────────
  /** 아이템 설명. check = {ok, reason} 이 있으면 [사용] 버튼을 보여준다 */
  showItem(id, { owner, check, onUse }) {
    const it = ITEMS[id];
    const useRow =
      owner === 'player'
        ? `<div class="row">
            <button class="primary" data-act="modal" data-key="use" ${check.ok ? '' : 'disabled'}>사용</button>
            <button data-act="modal" data-key="close">닫기</button>
          </div>
          ${check.ok ? '' : `<p class="reason">${check.reason}</p>`}`
        : `<p class="muted">딜러의 아이템</p><div class="row"><button data-act="modal" data-key="close">닫기</button></div>`;
    this._modal(
      `<div class="big-icon">${it.icon}</div><h3>${it.name}</h3><p style="white-space:pre-line">${it.desc}</p>${useRow}`,
      { use: onUse },
    );
  }
  showRoundOver(game, { onContinue, onNewGame }) {
    let html;
    if (game.phase === 'victory') {
      html = `<div class="big-icon">🏆</div><h2>살아남았다</h2><p>세 판을 모두 버텼다. 문이 열린다.</p>
        <div class="row"><button class="primary" data-act="modal" data-key="new">처음부터 다시</button></div>`;
    } else if (game.phase === 'gameOver') {
      html = `<div class="big-icon">💀</div><h2>게임 오버</h2><p>마지막 판에서 쓰러졌다.</p>
        <div class="row"><button class="primary" data-act="modal" data-key="new">처음부터 다시</button></div>`;
    } else if (game.roundResult === 'win') {
      html = `<div class="big-icon">🏆</div><h2>${game.round}라운드 승리</h2><p>딜러가 고개를 떨군다… 아직 끝이 아니다.</p>
        <div class="row"><button class="primary" data-act="modal" data-key="next">다음 라운드</button></div>`;
    } else {
      html = `<div class="big-icon">💀</div><h2>쓰러졌다</h2><p>정신을 차려 보니 다시 테이블 앞이다. ${game.round}라운드를 다시 한다.</p>
        <div class="row"><button class="primary" data-act="modal" data-key="next">다시 도전</button></div>`;
    }
    this._modal(html, { next: onContinue, new: onNewGame });
  }
  /** (53차) 자유 카메라를 켜거나 끈 상태로 맞춘다 (버튼을 누른 것과 같음) */
  setFreeCamOn(on) {
    const now = !this.$('.fc-body').classList.contains('hidden');
    if (now !== on) this.$('.fc-toggle')?.click();
  }
  _modal(html, buttons) {
    this.modalButtons = buttons;
    const layer = this.$('.modal-layer');
    layer.innerHTML = `<div class="modal fog">${html}</div>`;
    layer.classList.remove('hidden');
  }
  closeModal() {
    this.$('.modal-layer').classList.add('hidden');
    this.$('.modal-layer').innerHTML = '';
  }
  modalOpen() {
    return !this.$('.modal-layer').classList.contains('hidden');
  }
}
