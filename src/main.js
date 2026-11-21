// 시작점: 엔진(규칙) + 무대(3D) + 소리 + HUD + 감독(연출)을 연결한다.
// 조작은 3D 테이블을 직접 누른다: 아이템 → 설명창 → [사용], 샷건 → 들기 → "딜러"/"나" 칸 누르기.
import './style.css';
import { Game } from './engine/game.js';
import { decideDealerAction, runDealerAction } from './engine/dealerAi.js';
import { decideHardAction } from './engine/hardAi.js';
import { Stage } from './scene/stage.js';
import { SPEED, PAUSE, cancelAll, getEpoch, animNow } from './scene/anim.js';
import { Sound, TRACKS } from './audio/sound.js';
import { SFX } from './audio/sfxVariants.js';
import { Hud } from './ui/hud.js';
import { Director } from './director.js';
import { ITEMS } from './engine/items.js';
import { TuneCtl } from './ui/tuneCtl.js';
import { rank } from './net/ranking.js';
import { RankUi } from './ui/rankUi.js';
import { BUILD } from './net/config.js';

// 휴대폰: 두 손가락 줌·더블탭 확대·당겨서 새로고침을 막는다 (iOS 사파리는 viewport 설정을 무시하므로 직접 막음)
for (const ev of ['gesturestart', 'gesturechange', 'gestureend']) document.addEventListener(ev, (e) => e.preventDefault(), { passive: false });
document.addEventListener('touchmove', (e) => {
  if (e.touches.length > 1) e.preventDefault();
  // (73차 사용자) 아이템 설명창 등 안내 창은 손가락으로 끌어도 움직이지 않게
  else if (e.target.closest?.('.modal-layer')) e.preventDefault();
}, { passive: false });
document.addEventListener('dblclick', (e) => e.preventDefault(), { passive: false });

const stage = new Stage(document.getElementById('scene'));
const sound = new Sound();

let game = null;
// idle: 내 차례에 입력 대기 / gun: 총을 든 상태 / select: 아드레날린·변환기 대상 고르기 / busy: 연출 중
let mode = 'busy';
let selectHandler = null;
let introDone = false;
let testMode = false;
let hardMode = false; // (81차) 하드모드: 화장실 세면대의 알약을 삼키면 켜진다
let skipIntro = false; // (50차) 시작 화면 [입장 연출 건너뛰기] — 화장실·통로 없이 문만 박차고 들어감

// 테스트 모드: 모든 아이템을 써 볼 수 있게 칸을 채운다 (딜러 칸은 아드레날린으로 빼앗아 볼 아이템)
const TEST_PLAYER = ['magnifier', 'saw', 'inverter', 'adrenaline', 'converter', 'phone', 'cuffs', 'beer'];
const TEST_DEALER = ['cigarette', 'pill', 'magnifier', 'saw', 'beer', 'inverter', 'phone', 'cuffs'];

const hud = new Hud(document.getElementById('hud'), {
  onStart: async (test, skip) => {
    testMode = !!test;
    skipIntro = !!skip;
    hud.showTestPanel(testMode);
    hud.showSfxPanel(testMode, SFX, sound.sfxPick || {});
    if (testMode) tune.open();
    stage.fx.fade.style.opacity = '1'; // (58차) 시작을 누르면 곧바로 검은 화면 + 로딩 표시
    stage.fx.loading.classList.add('on');
    sound.setAllRandom(testMode); // (24차) 테스트 모드: 모든 배경음을 무작위로 돌아가며
    await sound.init();
    startGame();
  },
  onSfxPick: (key, i) => sound.setSfxPick(key, i),
  onSfxPlay: (key) => SFX[key]?.demo(sound),
  onMusic: (n) => {
    sound.setTrack(n);
    try {
      localStorage.setItem('bgmTrack2', String(n));
    } catch {}
  },
  onSpeed: (v) => (SPEED.value = v),
  onBgmToggle: () => {
    sound.setBgmMuted(!sound.bgmMuted);
    return sound.bgmMuted;
  },
  // 테스트: 아드레날린을 쓴 상태 (음악이 선명해지고 화면 테두리) 켜고 끄기
  onAdrenaline: () => {
    const on = sound.mood !== 'adrenaline';
    sound.setMood(on ? 'adrenaline' : 'normal');
    stage.vignette(on ? 'adrenaline' : null);
    return on;
  },
  // 테스트 [⏸ 정지]: 모든 연출 시계를 멈춘다 (멈춘 동안 [🛠 조정] 값을 바꿔 본다)
  onPause: () => {
    PAUSE.on = !PAUSE.on;
    if (PAUSE.on) tune.refreshObjs(); // 지금 손에 든 물건도 목록에
    return PAUSE.on;
  },
  // (51차 사용자) 임시 일시정지 (오른쪽 위 ⏸): 연출 시계 + 화장실·통로 움직임 + 배경음까지 멈춤
  onPauseAny: () => {
    PAUSE.on = !PAUSE.on;
    sound.setPaused?.(PAUSE.on);
    return PAUSE.on;
  },
  onTune: (id, v) => tune.set(id, v),
  onTuneObjs: () => tune.refreshObjs(),
  onTuneObjReset: () => tune.objReset(),
  onTunePoseShow: (on) => tune.showPose(on),
  onTuneCopy: () => tune.copyText(),
  onTuneResetAll: () => tune.resetAll(),
  onTestReset: () => testReset(),
  onTestItem: (side, id) => (side === 'player' ? testPlayerItem(id) : testDealerItem(id)),
  onTestShoot: (side, target, shell) => testShoot(side, target, shell),
  onTestReload: () => testReload(),
  // (2026-11-15 사용자) 딜러 재등장: 어둠 속으로 사라졌다가 테이블 테두리를 잡고 다시 나타나는 장면
  onTestDealerReturn: async () => {
    if (!testReady()) return;
    mode = 'busy';
    await stage.dealerVanish();
    await new Promise((r) => setTimeout(r, 500));
    await stage.dealerReturn(1600, sound, { speed: 1.43 });
    stage.gazeAtPlayer();
    mode = 'idle';
  },
  // (84차 사용자) 테스트: 딜러 가면 씌우기/벗기기, 슬픈 얼굴 보기 (모양 값은 🛠 조정 '딜러 가면')
  onTestMask: () => {
    if (!testMode) return false;
    const d = stage.dealer.userData;
    _testMask = !_testMask;
    d.setHard?.(_testMask);
    _testSad = false;
    return _testMask;
  },
  onTestMaskSad: () => {
    if (!testMode) return false;
    _testSad = !_testSad;
    stage.dealer.userData.setMood(_testSad ? 'threat' : 'smile');
    return _testSad;
  },
  // (53차 사용자) 테스트: 화장실 / 복도 / 게임 방으로 이동. 화장실·복도에서는 자유 카메라로 둘러본다
  onTestGoto: (where) => {
    if (!testMode || mode === 'busy') return;
    stage.testGoto(where, sound);
    hud.setFreeCamOn(where !== 'room');
  },
  // (51차 사용자) 라운드 전환 때 판 네 장 바뀌는 장면을 테스트에서 바로 보기 → 끝나면 아이템 다시 채움
  onTestGridSwap: async () => {
    if (!testReady()) return;
    mode = 'busy';
    await stage.look('base', 500);
    await stage.swapGrids();
    await refillSlots();
    mode = 'idle';
  },
  onRetro: () => (stage.retro = !stage.retro),
  onHold: (name, on) => director.setHold(name, on),
  onHoldRelease: () => director.releaseHold(),
  onFreeCam: (on) => freeCamToggle(on),
  onFreeCamSave: () => freeCamSave(),
  onFreeCamClear: () => freeCamClear(),
  onWall: (v) => sound.setWall(v),
  onBgmVol: (v) => sound.setBgmVol(v),
  onGfx: (mode) => {
    try {
      localStorage.setItem('gfxQ', mode);
    } catch {}
    stage.setGfx(mode === 'auto' ? 'auto' : Number(mode));
  },
  onFreeCamCopy: () => freeCamCopy(),
  // 휴대폰 자유 카메라 조작
  onFreeCamStick: (x, y) => (stage.freeCam.stick = { x, y }),
  onFreeCamVert: (v) => (stage.freeCam.vert = v),
  onFreeCamSlow: () => (stage.freeCam.slowLock = !stage.freeCam.slowLock),
});
// 음악 고르기 (시작 화면 오른쪽 위): 지난번 고른 곡을 기억한다. 기본은 1번
{
  let n = 0;
  try {
    n = Number(localStorage.getItem('bgmTrack2') ?? 0) || 0;
  } catch {}
  sound.setTrack(n);
  hud.setMusicList(TRACKS.map((t) => t.name), sound.track);
}
const director = new Director(stage, sound, hud);

// ───────── (88차) 랭킹: 한 판의 기록 ─────────
// 개발 서버(npm run dev)·개발자 모드·?give= 로 한 판은 기록하지 않는다 (개발 서버에서 확인하려면 주소 끝에 ?rank=1)
const rankEligible = () => {
  if (testMode) return false;
  const q = new URLSearchParams(location.search);
  if (q.get('give')) return false;
  if (import.meta.env.DEV && !q.has('rank')) return false;
  return true;
};
const recentEvents = []; // 버그 신고에 같이 보낼 최근 게임 상황
const recentErrors = [];
window.addEventListener('error', (e) => {
  recentErrors.push(String(e.message ?? e).slice(0, 200));
  if (recentErrors.length > 5) recentErrors.shift();
});
const rankUi = new RankUi(hud.root, {
  toast: (t) => hud.toast(t),
  getBugInfo: () => ({
    version: BUILD,
    mode: game?.mode ?? null,
    round: game?.round ?? null,
    phase: game?.phase ?? null,
    turn: game?.turn ?? null,
    hp: game ? { ...game.hp } : null,
    runSec: Math.round(rank.run.ms / 1000),
    ua: navigator.userAgent,
    screen: `${innerWidth}x${innerHeight}`,
    dpr: devicePixelRatio,
    standalone: navigator.standalone === true || matchMedia('(display-mode: standalone)').matches,
    recent: recentEvents.slice(),
    errors: recentErrors.slice(),
  }),
});
rank.init();
// 시계: 화면이 숨겨진 시간·일시정지(⏸)는 뺀다. 게임 배속(0.5~2배)만큼 같이 빨라지거나 느려진다 (배속으로 기록을 줄이지 못하게)
{
  let last = performance.now();
  setInterval(() => {
    const now = performance.now();
    const dt = Math.min(now - last, 600);
    last = now;
    if (!document.hidden && !PAUSE.on) rank.run.tick(dt, SPEED.value); // 배속이 빠르면 기록 시간도 같이 빨리 흐른다
  }, 250);
}
/** 처음 내가 조작할 수 있게 된 순간 시계를 켜고 서버에 시작을 알린다 (이어하기면 이미 켜져 있음) */
function ensureRun() {
  const r = rank.run;
  if (!game || !rankEligible() || r.active || r.finished) return;
  r.start(game.mode);
  if (!r.id) rank.runStart(game.mode); // 실패해도 게임은 계속 — 이번 판만 기록 등록 불가
}
const tune = new TuneCtl(stage, hud, director);
let _testMask = false; // (84차) 개발자 모드에서 씌운 딜러 가면
let _testSad = false;
hud.setBgmIcon(sound.bgmMuted);
hud.setWall(sound.wall);
hud.setBgmVol(sound.bgmVol);
// 그래픽 품질 (37차): 기본은 자동 — 느린 컴퓨터(내장 그래픽)에서는 스스로 해상도를 낮춘다
{
  let g = 'auto';
  try {
    g = localStorage.getItem('gfxQ') ?? 'auto';
  } catch {}
  if (!['auto', '0', '1', '2'].includes(g)) g = 'auto';
  stage.onQuality = (q) => hud.setGfxNow(stage.gfxMode, q);
  hud.setGfx(g);
  stage.setGfx(g === 'auto' ? 'auto' : Number(g));
}
// (39차 사용자) 휴대폰에서 잠깐 다른 앱에 갔다 오면 브라우저가 페이지를 새로 불러와 처음 화면이 됐다 →
// (40차 사용자) 차례가 시작될 때마다(내 차례·딜러 차례) 판 상태를 저장해 두고 — 그 차례에 뭘 했든 돌아오면 차례 시작점부터 —, 나간 지 5분 안에 돌아오면 [▶ 하던 판 이어하기] 로 그 자리에서 이어 간다
const SNAP_KEY = 'resumeSnap1';
const SNAP_MS = 5 * 60 * 1000;
function saveSnap() {
  try {
    // (72차) 라운드가 끝난 화면(roundOver)도 저장 — 돌아오면 다음 라운드(또는 그 라운드 다시)로 바로 이어 간다.
    // 마지막 승리·게임 오버면 지운다 (진 판을 되살릴 수 없게)
    if (!game || !['playing', 'roundOver'].includes(game.phase)) return localStorage.removeItem(SNAP_KEY);
    localStorage.setItem(SNAP_KEY, JSON.stringify({ t: Date.now(), test: testMode, game: game.snapshot(), run: rank.run.serialize() }));
  } catch {}
}
function loadSnap() {
  try {
    const s = JSON.parse(localStorage.getItem(SNAP_KEY) || 'null');
    return s && Date.now() - s.t < SNAP_MS ? s : null;
  } catch {
    return null;
  }
}
// 화면을 떠나는 순간부터 5분을 잰다
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'hidden') return;
  try {
    const s = JSON.parse(localStorage.getItem(SNAP_KEY) || 'null');
    if (s) localStorage.setItem(SNAP_KEY, JSON.stringify({ ...s, t: Date.now() }));
  } catch {}
});
async function resumeGame() {
  const s = loadSnap();
  if (!s) return hud.h.onStart(false);
  testMode = !!s.test;
  hud.showTestPanel(testMode);
  hud.showSfxPanel(testMode, SFX, sound.sfxPick || {});
  if (testMode) tune.open();
  sound.setAllRandom(testMode);
  await sound.init();
  director.reset();
  hud.clearLog();
  stage.resetAll();
  stage.dropHall();
  introDone = true;
  game = Game.restore(s.game);
  rank.run.restore(s.run); // (88차) 하던 판의 기록(시간·사망 수 등)도 이어서
  rank.run.eligible = rankEligible();
  applyHard(game.mode === 'hard');
  const left = (t) => game.shells.filter((x) => x.type === t).length;
  director.resetForTest(game, game.config.revealCounts ? { live: left('live'), blank: left('blank') } : { live: null });
  stage.syncSlots(game);
  // (72차) 수갑·잘린 총열도 저장된 그대로 화면에
  for (const side of ['player', 'dealer']) if (game.cuff[side]) director.placeCuffs(side);
  if (game.sawActive) stage.setCut(true);
  const dealerTurn = game.turn === 'dealer' && !testMode;
  if (testMode) game.debugSetTurn('player');
  if (dealerTurn) director.home = 'sit';
  const v = stage.view(dealerTurn ? 'sit' : 'base');
  stage.camPos.copy(v.pos);
  stage.camLook.copy(v.look);
  stage.gazeAtPlayer();
  sound.setRound(game.round);
  await stage.precompile();
  await Promise.all([stage.fade(0, 500), stage.dealerAppear(700)]);
  updateDev();
  if (game.phase === 'roundOver') return continueRound(); // (72차) 라운드가 끝난 화면에서 나갔으면 다음으로 바로
  if (dealerTurn) return runDealer(); // 딜러 차례 시작점에서 이어 간다
  ensureRun();
  mode = 'idle';
}
hud.h.onResume = resumeGame;
// (87차 사용자) 전체화면에서 로비로 — 이어하기 기록은 남긴다(5분 안에 [이어하기])
hud.h.onLobby = async () => {
  await stage.fade(1, 400);
  location.reload();
};
// (87차 사용자) 가로 고정: 켜 두면 휴대폰을 세워 들어도 가로 화면 (기기에 기억)
{
  let on = false;
  try {
    on = localStorage.getItem('forceLand') === '1';
  } catch {}
  stage.setForceLand(on);
  hud.setLandBtn(on);
  hud.h.onForceLand = () => {
    on = !on;
    try {
      localStorage.setItem('forceLand', on ? '1' : '0');
    } catch {}
    stage.setForceLand(on);
    if (on && innerWidth > innerHeight) hud.toast('휴대폰을 세워 들어도 이제 가로 화면으로 보입니다.');
    return on;
  };
}
hud.showStart(!!loadSnap());

director.onCount = () => updateDev(); // (74차) 탄 막대 공개 순간 왼쪽 위 남은 탄 표시
function updateDev() {
  hud.dev(game ? director.devInfo(game) : null);
}

/** 이벤트 묶음을 하나씩 연출한다 */
async function playBatch(events) {
  mode = 'busy';
  const ep = getEpoch();
  // (72차 사용자) 이어하기는 갑작스러운 초기화를 막는 용도일 뿐 — 질 것 같을 때 껐다 켜서 되돌리지 못하게,
  // 행동의 결과가 정해진 그 순간(연출이 시작되기 전) 바로 저장한다. 판이 끝났으면(게임 오버) 저장이 지워진다
  rank.run.tally(events); // (88차) 기록용 집계 — 저장(이어하기)에 같이 들어가도록 먼저
  for (const e of events) recentEvents.push([e.type, e.side ?? e.shooter ?? '', e.target ?? e.item ?? ''].join(':'));
  if (recentEvents.length > 25) recentEvents.splice(0, recentEvents.length - 25);
  saveSnap();
  for (const e of events) {
    await director.play(e, game);
    if (getEpoch() !== ep) return; // 테스트 [초기화]로 멈췄다
    if (['damage', 'heal', 'reload', 'shot', 'eject', 'reveal', 'roundStart'].includes(e.type)) updateDev();
    if (e.type === 'roundStart') sound.setRound(e.round); // '라운드별 자동' 음악
  }
  if (getEpoch() !== ep) return;
  const turned = events.some((e) => e.type === 'turn'); // 차례가 새로 시작됐다 → 이어하기 저장 시점
  if (sound.mood !== 'normal') sound.setMood('normal');
  stage.vignette(null);
  // (50차) 라운드가 끝난 상태에선 칸을 맞추지 않는다 — 예전엔 사라진 아이템이 [라운드 승리] 때 다시 생겼다가 장전 즈음 없어졌다
  if (game.phase === 'playing') stage.syncSlots(game);
  updateDev();
  if (game.phase !== 'playing') {
    saveSnap(); // 판이 끝났으면 저장한 것을 지운다
    // (88차) 마지막 승리: 시계를 멈추고 승리 화면에서 기록을 서버에 올린다 (닉네임이 없으면 여기서 정한다)
    if (game.phase === 'victory' && rank.run.active && rank.run.eligible) {
      rank.run.finish(game.hp.player);
      rankUi.showVictory(rank.run, toLobby);
      return;
    }
    hud.showRoundOver(game, { onContinue: continueRound, onNewGame: toLobby });
    return;
  }
  if (game.turn === 'dealer') {
    if (testMode) {
      // 테스트 모드: 딜러는 패널 버튼으로만 움직인다 → 바로 내 차례로 돌려놓는다
      game.debugSetTurn('player');
      await director.play({ type: 'turn', side: 'player' }, game);
    } else {
      if (turned) {
        saveSnap(); // 딜러 차례 시작점
        dealerChain = false; // 새 차례의 첫 행동은 평소처럼 뜸을 들인다
      }
      await runDealer();
      return;
    }
  }
  if (turned) saveSnap();
  await director.goHome(500);
  ensureRun(); // (88차) 처음 조작할 수 있게 된 순간부터 시간이 흐른다
  mode = 'idle';
}

// (51차 사용자) 딜러가 아이템을 하나 쓰고 나면 길게 뜸 들이지 않고 바로 다음 행동
let dealerChain = false;
async function runDealer() {
  mode = 'busy';
  const ep = getEpoch();
  const quick = dealerChain;
  dealerChain = false;
  await director.dealerThink(game, quick);
  if (getEpoch() !== ep) return;
  // (81차) 하드모드 딜러는 스스로 시뮬레이션을 돌려 가장 이길 확률이 높은 행동을 고른다 (일반 모드는 그대로)
  const action = game.mode === 'hard' ? await decideHardAction(game) : decideDealerAction(game);
  if (getEpoch() !== ep) return;
  dealerChain = true; // 아이템이든 자기를 쏴 공포탄이든 — 딜러 차례가 이어지면 곧바로 다음 행동
  await playBatch(runDealerAction(game, action));
}

const myTurn = () => game && game.phase === 'playing' && game.turn === 'player';

// ───────── 3D 화면 터치 ─────────
let down = null;
stage.canvas.addEventListener('pointerdown', (ev) => (down = { x: ev.clientX, y: ev.clientY }));
stage.canvas.addEventListener('pointerup', (ev) => {
  if (!down || Math.hypot(ev.clientX - down.x, ev.clientY - down.y) > 12) return;
  down = null;
  if (hud.modalOpen()) return;
  onTap(stage.pick(ev.clientX, ev.clientY));
});

function onTap(hit) {
  if (!hit || !myTurn()) return;
  if (mode === 'idle') {
    if (hit.type === 'gun') pickGun();
    else if (hit.type === 'item') showItem(hit.side, hit.slot);
  } else if (mode === 'gun') {
    if (hit.type === 'rect') shoot(hit.target);
    else if (hit.type === 'gun') putGunDown();
  } else if (mode === 'select' && hit.type === 'item') {
    selectHandler?.(hit);
  }
}

function showItem(side, slot) {
  const id = game.items[side][slot];
  if (!id) return;
  if (side === 'dealer') {
    hud.showItem(id, { owner: 'dealer' });
    return;
  }
  hud.showItem(id, { owner: 'player', check: game.canUseItem('player', slot), onUse: () => useItem(slot) });
}

async function pickGun() {
  mode = 'busy';
  await director.playerPickGun();
  mode = 'gun';
  hud.banner('누구를 쏠까요? 테이블의 [딜러] 또는 [나] 칸을 누르세요', '내려놓기', putGunDown);
}

async function putGunDown() {
  if (mode !== 'gun') return;
  mode = 'busy';
  hud.hideBanner();
  await director.playerPutGunDown();
  mode = 'idle';
}

async function shoot(target) {
  mode = 'busy';
  hud.hideBanner();
  await playBatch(game.shoot('player', target));
}

/** 내 칸이나 딜러 칸 중 하나를 고를 때까지 기다린다 */
function chooseSlot(side, allowed, text) {
  stage.highlightSlots(side, allowed);
  hud.banner(text);
  mode = 'select';
  return new Promise((resolve) => {
    selectHandler = (hit) => {
      if (hit.side !== side || !allowed.includes(hit.slot)) return;
      selectHandler = null;
      mode = 'busy';
      stage.clearHighlights();
      hud.hideBanner();
      resolve(hit.slot);
    };
  });
}

async function useItem(slot) {
  if (mode !== 'idle' || !myTurn() || !game.canUseItem('player', slot).ok) return;
  mode = 'busy';
  const id = game.items.player[slot];
  if (id === 'adrenaline') {
    await director.playerAdrenalineIntro(slot);
    const targetIndex = await chooseSlot('dealer', game.stealableIndices('player', slot), '💉 빼앗을 딜러의 아이템을 누르세요');
    // (62차 사용자) 변환기를 빼앗으면 곧바로 바꿀 내 아이템을 고른다
    let convertIndex;
    if (game.items.dealer[targetIndex] === 'converter') {
      await stage.look('myItems', 550);
      convertIndex = await chooseSlot('player', game.convertibleIndices('player', slot), '🖊️ 바꿀 내 아이템을 누르세요');
    }
    director.skipNext.add('itemUsedadrenaline');
    await playBatch(game.useItem('player', slot, { targetIndex, convertIndex }));
  } else if (id === 'converter') {
    const intro = director.playerConverterIntro(slot); // (86차 사용자) 연출 중에도 미리 고를 수 있다
    const targetIndex = await chooseSlot('player', game.convertibleIndices('player', slot), '🖊️ 바꿀 내 아이템을 누르세요');
    await intro;
    director.skipNext.add('itemUsedconverter');
    await playBatch(game.useItem('player', slot, { targetIndex }));
  } else {
    await playBatch(game.useItem('player', slot));
  }
}

// ───────── 게임 진행 ─────────
async function continueRound() {
  await playBatch(game.continueAfterRound());
}

/** (75차 사용자) 게임이 다 끝나면(승리·게임 오버) 로비(시작 화면)로 — 화면을 어둡게 한 뒤 페이지를 새로 연다 (모든 상태 초기화) */
async function toLobby() {
  try {
    localStorage.removeItem(SNAP_KEY);
  } catch {}
  await stage.fade(1, 600);
  location.reload();
}
async function newGame() {
  await stage.fade(1, 500);
  stage.resetAll({ keepDealer: true });
  director.reset();
  director.dead = true; // 첫 라운드 시작 때 화면을 다시 밝힌다
  beginGame();
}

async function startGame() {
  director.reset();
  hud.clearLog();
  stage.resetAll();
  if (testMode) {
    // 테스트 모드: 입장 연출 없이 바로 앉는다
    stage.dropHall();
    const sit = stage.view('sit');
    stage.camPos.copy(sit.pos);
    stage.camLook.copy(sit.look);
    stage.gazeAtPlayer();
    await stage.precompile();
    await Promise.all([stage.fade(0, 500), stage.dealerAppear(700)]);
  } else if (!introDone) {
    introDone = true;
    if (skipIntro) stage.dropHall();
    // (81차) 화장실 세면대의 알약을 삼키면 'hard' (깨끗한 화장실·붉은 복도로 다시 시작)
    const how = await stage.intro(sound, { ask: () => hud.pillChoice() });
    hardMode = how === 'hard';
  }
  beginGame();
}

/** (81차) 하드모드 켜고 끄기: 딜러 가면·대사·왼쪽 위 정보 */
function applyHard(on) {
  hardMode = !!on;
  director.hard = hardMode;
  hud.setHard(hardMode && !testMode);
  stage.dealer.userData.setHard?.(hardMode);
  stage.hardFlicker = hardMode;
  stage.dealer.userData.setLockSmile?.(!!(hardMode && game?.isCrisis('player'))); // (85차) 내가 위기면 늘 웃는 가면
}

function beginGame() {
  game = new Game({ seed: (Math.random() * 4294967296) >>> 0, mode: hardMode ? 'hard' : 'normal' });
  rank.run.reset(); // (88차) 새 판의 기록
  rank.run.eligible = rankEligible();
  applyHard(hardMode);
  // 개발용: 주소 끝에 ?give=magnifier,adrenaline 처럼 붙이면 그 아이템을 들고 시작 (npm run dev 에서만)
  const give = new URLSearchParams(location.search).get('give');
  const events = game.log.slice();
  if (testMode) {
    game.debugSetItems('player', TEST_PLAYER);
    game.debugSetItems('dealer', TEST_DEALER);
    const reload = events.find((e) => e.type === 'reload');
    reload.itemsGiven = {
      player: TEST_PLAYER.map((id, slot) => ({ slot, id })),
      dealer: TEST_DEALER.map((id, slot) => ({ slot, id })),
    };
  } else if (import.meta.env.DEV && give) {
    const extra = give.split(',').filter((id) => id in ITEMS);
    for (const id of extra) {
      const i = game.items.player.findIndex((x) => !x);
      if (i < 0) break;
      game.items.player[i] = id;
      const reload = events.find((e) => e.type === 'reload');
      reload.itemsGiven.player.push({ slot: i, id });
    }
  }
  playBatch(events);
}

// ───────── 테스트 모드 ─────────
/** [초기화]: 하던 연출·행동을 그 자리에서 모두 멈추고, 탄을 새로 가득 장전하고, 아이템·체력을 다시 채워 내 차례로 */
function testReset() {
  if (!testMode || !game) return;
  cancelAll(); // 진행 중인 애니메이션/대기를 모두 끊는다 (그 연출 코드는 거기서 멈춘다)
  selectHandler = null;
  hud.closeModal();
  hud.hideBanner();
  // 무대: 물건·효과·시선·딜러 자세를 처음 상태로
  stage.resetAll({ keepDealer: true });
  stage.showDealerNow();
  stage.gazeAtPlayer();
  stage.fx.fade.style.opacity = '0';
  sound.mute(false);
  sound.setMood('normal');
  // 규칙: 같은 라운드에서 새로 장전 + 아이템 가득 + 체력 최대 + 상태 해제
  game.debugClearStatus();
  const events = game.debugFreshLoad(TEST_PLAYER, TEST_DEALER);
  const reload = events.find((e) => e.type === 'reload');
  director.resetForTest(game, reload);
  stage.syncSlots(game);
  hud.caption(
    `🧪 초기화 — ${reload.live != null ? `실탄 ${reload.live}, 공포탄 ${reload.blank}` : `${reload.total}발`} 장전, 아이템·체력 가득`,
    'system',
  );
  updateDev();
  mode = 'idle';
}
const testReady = () => testMode && mode === 'idle' && myTurn() && !hud.modalOpen();
/** side 의 칸에 그 아이템이 없으면 빈 칸(없으면 첫 칸)에 놓고, 칸 번호를 돌려준다 */
async function testEnsureItem(side, id) {
  let slot = game.items[side].indexOf(id);
  if (slot >= 0) return slot;
  slot = game.items[side].findIndex((x) => !x);
  if (slot < 0) slot = 0;
  game.debugSetItem(side, slot, id);
  await refillSlots();
  return slot;
}
/** 내 아이템 버튼: 내가 그 아이템을 바로 쓴다 (칸에 없으면 먼저 놓는다) */
async function testPlayerItem(id) {
  if (!testReady()) return;
  mode = 'busy';
  const slot = await testEnsureItem('player', id);
  const check = game.canUseItem('player', slot);
  mode = 'idle';
  if (!check.ok) {
    hud.caption(`🧪 ${check.reason}`, 'system');
    return;
  }
  await useItem(slot);
}
/** 딜러 아이템 버튼: 딜러가 그 아이템을 쓴다 */
async function testDealerItem(id) {
  if (!testReady()) return;
  mode = 'busy';
  const slot = await testEnsureItem('dealer', id);
  game.debugSetTurn('dealer');
  let targetIndex;
  let convertIndex;
  if (id === 'adrenaline') {
    targetIndex = game.stealableIndices('dealer', slot)[0];
    if (game.items.player[targetIndex] === 'converter') convertIndex = game.convertibleIndices('dealer', slot)[0];
  }
  if (id === 'converter') targetIndex = game.convertibleIndices('dealer', slot)[0];
  const check = game.canUseItem('dealer', slot, { targetIndex });
  if (!check.ok) {
    game.debugSetTurn('player');
    hud.caption(`🧪 딜러: ${check.reason}`, 'system');
    mode = 'idle';
    return;
  }
  director.home = 'sit';
  await stage.look('sit', 500);
  await playBatch(game.useItem('dealer', slot, { targetIndex, convertIndex }));
}
/** 쏘기 버튼 */
async function testShoot(side, target, shell) {
  if (!testReady()) return;
  mode = 'busy';
  // (2026-11-15 사용자) [딜러 쏘기(실탄)] 등: 약실의 탄을 정해 놓고 쏜다
  if (shell) {
    game.debugSetCurrent(shell);
    updateDev();
  }
  if (side === 'player') {
    await director.playerPickGun();
    await playBatch(game.shoot('player', target));
    return;
  }
  game.debugSetTurn('dealer');
  director.home = 'sit';
  await director.dealerThink(game);
  await playBatch(game.shoot('dealer', target));
}
/** 다시 장전 */
async function testReload() {
  if (!testReady()) return;
  await playBatch(game.debugReload());
}
async function refillSlots() {
  const jobs = [];
  for (const side of ['player', 'dealer']) {
    game.items[side].forEach((id, i) => {
      const cur = stage.slots[side][i]?.userData.itemId ?? null;
      if (id !== cur) jobs.push(id ? stage.spawnSlotItem(side, i, id) : Promise.resolve(stage.setSlotItem(side, i, null)));
    });
  }
  if (jobs.length) sound.insert();
  await Promise.all(jobs);
}

// ───────── 자유 카메라 (테스트 모드) ─────────
// 켜면 지금 화면에서 시작해 마음대로 움직인다. 💾 = 지금 각도를 그 시점으로 저장 → 게임에 바로 적용.
// 저장한 시점은 새로고침하면 사라진다 (좌표를 복사해서 보내 주면 코드에 고정).
let fcTimer = null;
const f3 = (n) => n.toFixed(3);
const vec = (v) => `(${f3(v.x)}, ${f3(v.y)}, ${f3(v.z)})`;
const viewText = (v) => `pos${vec(v.pos)} look${vec(v.look)}`;

// (2026-11-14 사용자) 시점 이름별 저장·적용은 없앰 — 지금 보는 시점을 저장해 두고 복사해서 보내 주기만
const fcSaved = [];
function freeCamToggle(on) {
  const fc = stage.freeCam;
  clearInterval(fcTimer);
  if (!on) {
    fc.disable();
    return;
  }
  fc.enable();
  freeCamRefreshSaved();
  fcTimer = setInterval(() => hud.freeCamNow(`지금: ${viewText(fc.currentView())}`), 120);
}
function freeCamSave() {
  fcSaved.push(stage.freeCam.currentView());
  freeCamRefreshSaved();
  hud.caption(`🎥 시점 ${fcSaved.length} 저장`, 'system');
}
function freeCamClear() {
  fcSaved.length = 0;
  freeCamRefreshSaved();
}
function freeCamSavedText() {
  if (!fcSaved.length) return '';
  const head = `[자유 카메라 시점] 화면 ${window.innerWidth}x${window.innerHeight} (${stage.portrait ? '세로' : '가로'})`;
  return [head, ...fcSaved.map((v, i) => `시점 ${i + 1}: ${viewText(v)}`)].join(String.fromCharCode(10));
}
function freeCamRefreshSaved() {
  hud.freeCamSaved(freeCamSavedText());
}
async function freeCamCopy() {
  const text = freeCamSavedText();
  if (!text) {
    hud.caption('🎥 아직 저장한 시점이 없다', 'system');
    return;
  }
  try {
    await navigator.clipboard.writeText(text);
    hud.caption('🎥 좌표를 복사했다 — 채팅에 붙여 넣어 보내 주세요', 'system');
  } catch {
    hud.caption('🎥 자동 복사 실패 — 아래 글자를 드래그해서 복사하세요', 'system');
  }
}

// 개발 확인용 (브라우저 콘솔/자동 테스트에서 상태 보기)
if (import.meta.env.DEV)
  window.__dbg = {
    stage,
    director,
    hud,
    rankUi,
    rank,
    sound,
    cancelAll,
    SPEED,
    PAUSE,
    animNow, // 연출 시계 (ms, 자동 화면 확인용)
    tune: () => tune,
    get game() {
      return game;
    },
    get mode() {
      return mode;
    },
    // 테스트 패널 버튼과 같은 동작 (자동 화면 확인용)
    test: { reset: testReset, playerItem: testPlayerItem, dealerItem: testDealerItem, shoot: testShoot, reload: testReload, dealerReturn: () => hud.h.onTestDealerReturn() },
  };
