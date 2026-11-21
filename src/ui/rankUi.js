// (88차) 랭킹 화면: 닉네임 정하기/바꾸기 · 복구 코드 · 순위표 · 버그 신고 · 승리 화면(기록 올리기).
// 시작 화면의 [👤 닉네임]·[🏆 랭킹]·[🐞 버그 신고] 버튼(data-rk)과 승리 창을 맡는다. 서버 통신은 net/ranking.js.
import { rank, formatCode } from '../net/ranking.js';
import { NICK_ERRORS, nickError } from '../net/nickname.js';

const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
export const fmtTime = (ms) => {
  const t = Math.round(ms / 100) / 10;
  const m = Math.floor(t / 60);
  return `${m}:${(t - m * 60).toFixed(1).padStart(4, '0')}`;
};
const MODE_NAME = { normal: '일반', hard: '하드' };
const MEDAL = ['🥇', '🥈', '🥉'];

const ERR = {
  ...NICK_ERRORS,
  network: '서버에 연결하지 못했어요. 잠시 뒤 다시 시도해 주세요.',
  not_found: '그 복구 코드를 찾지 못했어요. 다시 확인해 주세요.',
  too_many: '너무 자주 보냈어요. 잠시 뒤에 다시 시도해 주세요.',
  bad_length: '5글자 이상 1000글자 이하로 적어 주세요.',
  no_run: '이번 판은 기록 서버에 등록되지 못했어요 (시작할 때 연결이 안 됐어요).',
  too_fast: '기록이 서버 검증을 통과하지 못했어요 (시간).',
  time_mismatch: '기록이 서버 검증을 통과하지 못했어요 (시간).',
  too_few_shots: '기록이 서버 검증을 통과하지 못했어요.',
  bad_value: '기록이 서버 검증을 통과하지 못했어요.',
  overlap: '기록이 서버 검증을 통과하지 못했어요.',
};
function errText(r) {
  if (r?.error === 'cooldown') return `닉네임은 일주일에 한 번만 바꿀 수 있어요. (${Math.ceil((r.seconds || 0) / 86400)}일 뒤 가능)`;
  return ERR[r?.error] || `문제가 생겼어요 (${r?.error ?? '알 수 없음'}).`;
}

export class RankUi {
  /** @param root HUD 루트 · @param opts { toast(text), getBugInfo() } */
  constructor(root, { toast, getBugInfo }) {
    this.root = root;
    this.toast = toast;
    this.getBugInfo = getBugInfo;
    this.mode = 'normal';
    this.sort = 'time';
    this._token = 0;
    this._v = null; // 승리 화면 상태
    root.insertAdjacentHTML('beforeend', '<div class="layer rank-layer hidden"><div class="rk-box"></div></div>');
    this.layer = root.querySelector('.rank-layer');
    this.box = this.layer.querySelector('.rk-box');
    root.addEventListener('click', (ev) => this._click(ev));
    root.addEventListener('keydown', (ev) => {
      if (ev.key === 'Enter' && ev.target.matches?.('input.rk-input')) this.box.querySelector('[data-enter]')?.click();
    });
    rank.onChange(() => this.refreshChip());
    this.refreshChip();
  }

  refreshChip() {
    const el = this.root.querySelector('.nick-chip');
    if (el) el.textContent = rank.nick ? `👤 ${rank.nick}` : '👤 닉네임 정하기';
  }

  // ───────── 공통 ─────────
  _show(html) {
    this.box.innerHTML = html;
    this.layer.classList.remove('hidden');
    this._shownAt = performance.now();
    const inp = this.box.querySelector('input.rk-input, textarea.rk-input');
    if (inp && !matchMedia('(pointer: coarse)').matches) inp.focus();
  }
  _close() {
    if (this._v) return this._victoryView(); // 승리 화면에서 열었으면 그 화면으로 돌아간다
    this.layer.classList.add('hidden');
    this.box.innerHTML = '';
  }
  _msg(text, bad = true) {
    const el = this.box.querySelector('.rk-msg');
    if (el) {
      el.textContent = text;
      el.classList.toggle('bad', bad);
    }
  }
  _busy(on) {
    for (const b of this.box.querySelectorAll('button')) b.disabled = on;
  }
  get _input() {
    return this.box.querySelector('input.rk-input, textarea.rk-input');
  }

  _click(ev) {
    const el = ev.target.closest('[data-rk]');
    if (!el || el.disabled) return;
    // 창이 열린 직후 손가락이 떼어지며 생기는 클릭이 창 버튼에 눌리지 않게
    if (this.layer.contains(el) && performance.now() - (this._shownAt ?? 0) < 300) return;
    const v = el.dataset.v;
    switch (el.dataset.rk) {
      case 'nick':
        return rank.nick ? this.openMenu() : this.openNick('set');
      case 'board':
        return this.openBoard();
      case 'bug':
        return this.openBug();
      case 'close':
        return this._close();
      case 'mode':
        this.mode = v;
        return this._loadBoard();
      case 'sort':
        this.sort = v;
        return this._loadBoard();
      case 'retry':
        return this._loadBoard();
      case 'report':
        return this._report(Number(el.dataset.id));
      case 'menu-change':
        return this.openNick('change');
      case 'menu-code':
        return this.openSavedCode();
      case 'recover-open':
        return this.openRecover();
      case 'nick-ok':
        return this._nickOk(el.dataset.v);
      case 'recover-ok':
        return this._recoverOk();
      case 'copy-code':
        return this._copyCode(el.dataset.v);
      case 'code-done':
        return this._codeDone();
      case 'bug-ok':
        return this._bugOk();
      case 'v-skip':
        return this._victoryDone();
      case 'v-board':
        return this.openBoard(this._v?.run.mode);
      case 'v-done':
        return this._victoryDone();
    }
  }

  // ───────── 닉네임 ─────────
  /** kind = 'set'(처음 정하기) | 'change'(바꾸기) | 'victory'(승리 화면에서 정하기) */
  openNick(kind) {
    const change = kind === 'change';
    const wait = change && rank.changeAfter && rank.changeAfter > Date.now() ? Math.ceil((rank.changeAfter - Date.now()) / 86400000) : 0;
    this._show(`
      <div class="rk-head"><b>${change ? '닉네임 바꾸기' : '닉네임 정하기'}</b><button class="rk-x" data-rk="close">✕</button></div>
      <p class="rk-note">2~10글자 · 한글/영문/숫자/_ · 랭킹에 이 이름으로 표시돼요.${change ? '<br>기록은 그대로 이어지고 이름만 바뀝니다. 일주일에 한 번만 바꿀 수 있어요.' : ''}</p>
      <input class="rk-input" maxlength="10" placeholder="닉네임" autocomplete="off" autocapitalize="off" spellcheck="false" ${wait ? 'disabled' : ''} />
      <div class="rk-msg ${wait ? 'bad' : ''}">${wait ? `${wait}일 뒤에 다시 바꿀 수 있어요.` : ''}</div>
      <div class="rk-actions"><button class="primary" data-rk="nick-ok" data-v="${change ? 'change' : 'set'}" data-enter ${wait ? 'disabled' : ''}>${change ? '바꾸기' : '정하기'}</button><button data-rk="close">취소</button></div>
      ${change ? '' : '<button class="rk-link" data-rk="recover-open">이미 기록이 있나요? 복구 코드로 되찾기</button>'}`);
  }
  async _nickOk(kind) {
    const v = this._input.value.trim();
    const err = nickError(v);
    if (err) return this._msg(ERR[err]);
    this._busy(true);
    this._msg('확인 중…', false);
    const r = kind === 'change' ? await rank.changeNick(v) : await rank.createPlayer(v);
    this._busy(false);
    if (!r.ok) return this._msg(errText(r));
    if (kind === 'change') {
      this.toast?.(`닉네임을 「${r.nickname}」(으)로 바꿨어요.`);
      return this._close();
    }
    this._showCode(r.code, true);
  }
  /** 복구 코드를 보여 준다 (닉네임을 새로 만든 직후) */
  _showCode(code, fresh) {
    this._show(`
      <div class="rk-head"><b>복구 코드</b>${fresh ? '' : '<button class="rk-x" data-rk="close">✕</button>'}</div>
      <p class="rk-note">${fresh ? `「${esc(rank.nick)}」 닉네임이 만들어졌어요.<br>` : ''}폰을 바꾸거나 사이트 데이터를 지웠을 때 <b>이 코드로 기록을 되찾을 수 있어요.</b><br>지금 적어 두세요 (스크린샷·암호 앱에 저장 추천).</p>
      <div class="rk-code">${esc(formatCode(code))}</div>
      <div class="rk-actions"><button data-rk="copy-code" data-v="${esc(formatCode(code))}">📋 복사</button><button class="primary" data-rk="code-done">${fresh ? '저장했어요' : '닫기'}</button></div>`);
    this._codeFresh = fresh;
  }
  async _copyCode(text) {
    try {
      await navigator.clipboard.writeText(text);
      this._msg('복사했어요.', false);
    } catch {
      this.toast?.('복사할 수 없어요. 코드를 직접 적어 주세요.');
    }
  }
  _codeDone() {
    if (this._codeFresh && this._v) return this._victorySubmit(); // 승리 화면에서 만든 닉네임이면 이어서 기록을 올린다
    this._close();
  }
  openSavedCode() {
    const c = rank.savedCode;
    if (!c) {
      this._show(`<div class="rk-head"><b>복구 코드</b><button class="rk-x" data-rk="close">✕</button></div>
        <p class="rk-note">이 기기에는 복구 코드가 저장돼 있지 않아요.<br>(다른 기기에서 되찾은 경우, 처음 닉네임을 만들 때 받은 코드를 사용하세요.)</p>`);
      return;
    }
    this._showCode(c, false);
  }
  openMenu() {
    this._show(`
      <div class="rk-head"><b>👤 ${esc(rank.nick)}</b><button class="rk-x" data-rk="close">✕</button></div>
      <div class="rk-menu">
        <button data-rk="menu-change">닉네임 바꾸기</button>
        <button data-rk="menu-code">복구 코드 보기</button>
        <button data-rk="recover-open">다른 닉네임 기록 되찾기</button>
      </div>`);
  }
  openRecover() {
    this._show(`
      <div class="rk-head"><b>기록 되찾기</b><button class="rk-x" data-rk="close">✕</button></div>
      <p class="rk-note">닉네임을 만들 때 받은 <b>복구 코드</b> 12글자를 입력하세요.<br>이 기기로 기록이 옮겨집니다 (이전 기기에서는 더 이상 이어지지 않아요).</p>
      <input class="rk-input" maxlength="16" placeholder="XXXX-XXXX-XXXX" autocomplete="off" autocapitalize="characters" spellcheck="false" />
      <div class="rk-msg"></div>
      <div class="rk-actions"><button class="primary" data-rk="recover-ok" data-enter>되찾기</button><button data-rk="close">취소</button></div>`);
  }
  async _recoverOk() {
    const v = this._input.value;
    if (v.replace(/[^A-Za-z0-9]/g, '').length !== 12) return this._msg('코드는 12글자예요 (하이픈은 있어도 없어도 됩니다).');
    this._busy(true);
    this._msg('확인 중…', false);
    const r = await rank.recover(v);
    this._busy(false);
    if (!r.ok) return this._msg(errText(r));
    this.toast?.(`「${r.nickname}」 기록을 되찾았어요.`);
    if (this._v) return this._victorySubmit(); // 승리 화면에서 되찾았으면 이어서 이번 기록을 올린다
    this._close();
  }

  // ───────── 순위표 ─────────
  openBoard(mode) {
    if (mode) this.mode = mode;
    this._show(`
      <div class="rk-head"><b>🏆 랭킹</b><button class="rk-x" data-rk="close">✕</button></div>
      <div class="rk-tabs" data-group="mode"><button data-rk="mode" data-v="normal">일반</button><button data-rk="mode" data-v="hard">하드</button></div>
      <div class="rk-tabs sm" data-group="sort"><button data-rk="sort" data-v="time">⏱ 빠른 순</button><button data-rk="sort" data-v="deaths">💀 사망 적은 순</button></div>
      <div class="rk-body"><div class="rk-wait">불러오는 중…</div></div>
      <div class="rk-me"></div>`);
    this._loadBoard();
  }
  async _loadBoard() {
    const token = ++this._token;
    for (const g of this.box.querySelectorAll('.rk-tabs')) {
      const cur = g.dataset.group === 'mode' ? this.mode : this.sort;
      for (const b of g.querySelectorAll('button')) b.classList.toggle('on', b.dataset.v === cur);
    }
    const body = this.box.querySelector('.rk-body');
    const me = this.box.querySelector('.rk-me');
    body.innerHTML = '<div class="rk-wait">불러오는 중…</div>';
    me.innerHTML = '';
    const r = await rank.leaderboard(this.mode, this.sort);
    if (token !== this._token || !body.isConnected) return;
    if (!r.ok) {
      body.innerHTML = `<div class="rk-wait">${esc(errText(r))}<br><button class="rk-link" data-rk="retry">다시 시도</button></div>`;
      return;
    }
    const byTime = this.sort === 'time';
    const line = (x, pinned) => {
      const main = byTime ? fmtTime(x.time_ms) : `💀 ${x.min_deaths}`;
      const sub = byTime ? `💀 ${x.deaths}` : fmtTime(x.min_deaths_time_ms);
      const medal = !pinned && x.rank <= 3 ? MEDAL[x.rank - 1] : x.rank;
      return `<div class="rk-row${x.me ? ' me' : ''}"><span class="rk-rank">${medal}</span><span class="rk-nick">${esc(x.nick)}</span><span class="rk-main">${main}</span><span class="rk-sub">${sub}</span>${
        x.me ? '<span></span>' : `<button class="rk-flag" data-rk="report" data-id="${x.id}" title="이 닉네임 신고">⚑</button>`
      }</div>`;
    };
    if (!r.rows.length) body.innerHTML = '<div class="rk-wait">아직 클리어 기록이 없어요.<br>첫 번째 주인공이 되어 보세요.</div>';
    else {
      let html = `<div class="rk-row head"><span>순위</span><span>닉네임</span><span>${byTime ? '시간' : '사망'}</span><span>${byTime ? '사망' : '시간'}</span><span></span></div>` + r.rows.map((x) => line(x)).join('');
      if (r.me && !r.rows.some((x) => x.me)) html += `<div class="rk-gap">⋮</div>${line(r.me, true)}`;
      body.innerHTML = html;
      body.querySelector('.rk-row.me')?.scrollIntoView({ block: 'nearest' });
    }
    if (!rank.nick) me.innerHTML = '<span class="rk-note">닉네임을 정하면 클리어 기록이 랭킹에 등록돼요.</span> <button class="rk-link" data-rk="nick">닉네임 정하기</button>';
    else if (!r.me) me.innerHTML = `<span class="rk-note">${esc(rank.nick)} — 아직 ${MODE_NAME[this.mode]} 클리어 기록이 없어요.</span>`;
    else {
      const m = r.me;
      me.innerHTML = `<b>내 기록</b> ${byTime ? '시간' : '사망'} 순위 ${m.rank}위 · 최단 ${fmtTime(m.time_ms)} · 최소 사망 ${m.min_deaths} · 클리어 ${m.wins}회 · 누적 사망 ${m.total_deaths}`;
    }
  }
  async _report(id) {
    if (!id || !confirm('이 닉네임을 신고할까요? (부적절한 이름인 경우)')) return;
    const r = await rank.report(id);
    this.toast?.(r.ok ? '신고했어요. 확인 후 조치할게요.' : errText(r));
  }

  // ───────── 버그 신고 ─────────
  openBug() {
    this._show(`
      <div class="rk-head"><b>🐞 버그 신고</b><button class="rk-x" data-rk="close">✕</button></div>
      <p class="rk-note">어떤 문제였는지 적어 주세요. 게임 버전·기종·화면 크기·최근 게임 상황이 자동으로 같이 전송돼요.</p>
      <textarea class="rk-input" rows="5" maxlength="1000" placeholder="예) 2라운드에서 돋보기를 쓰는데 화면이 멈췄어요"></textarea>
      <div class="rk-msg"></div>
      <div class="rk-actions"><button class="primary" data-rk="bug-ok">보내기</button><button data-rk="close">취소</button></div>`);
  }
  async _bugOk() {
    const text = this._input.value.trim();
    if (text.length < 5) return this._msg('5글자 이상 적어 주세요.');
    this._busy(true);
    this._msg('보내는 중…', false);
    let info = null;
    try {
      info = this.getBugInfo?.() ?? null;
    } catch {}
    const r = await rank.bug(text, info);
    this._busy(false);
    if (!r.ok) return this._msg(errText(r));
    this.toast?.('신고가 접수됐어요. 고마워요!');
    this._close();
  }

  // ───────── 승리 화면 ─────────
  /** run = RunTracker (finish 된 상태), onDone = [확인] 눌렀을 때 */
  showVictory(run, onDone) {
    this._v = { run: { mode: run.mode, ms: run.ms, deaths: run.deaths, hasRun: !!run.id }, onDone, phase: 'start', result: null };
    if (!this._v.run.hasRun) this._v.phase = 'norun';
    else if (!rank.nick) this._v.phase = 'form';
    else {
      this._victoryView();
      return this._victorySubmit();
    }
    this._victoryView();
  }
  _victoryView() {
    const v = this._v;
    if (!v) return;
    const head = `<div class="big-icon">🏆</div><h2 class="rk-win">승리</h2>
      <div class="rk-sum">${MODE_NAME[v.run.mode]} · <b>${fmtTime(v.run.ms)}</b> · 사망 ${v.run.deaths}회</div>`;
    let tail;
    if (v.phase === 'form') {
      tail = `<p class="rk-note">닉네임을 정하면 이 기록이 랭킹에 올라가요.</p>
        <input class="rk-input" maxlength="10" placeholder="닉네임" autocomplete="off" autocapitalize="off" spellcheck="false" />
        <div class="rk-msg"></div>
        <div class="rk-actions"><button class="primary" data-rk="nick-ok" data-v="victory" data-enter>등록하고 기록 올리기</button><button data-rk="v-skip">건너뛰기</button></div>
        <button class="rk-link" data-rk="recover-open">이미 기록이 있나요? 복구 코드로 되찾기</button>`;
    } else if (v.phase === 'sending') {
      tail = '<div class="rk-msg">기록을 올리는 중…</div>';
    } else if (v.phase === 'norun') {
      tail = `<div class="rk-msg bad">${ERR.no_run}</div><div class="rk-actions"><button class="primary" data-rk="v-done">확인</button></div>`;
    } else {
      const r = v.result;
      let lines = '';
      if (r?.ok) {
        lines = `<div class="rk-result">${MODE_NAME[r.mode]} <b>${r.rank_time}위</b></div>` +
          (r.new_best_time ? '<div class="rk-good">⏱ 최단 기록 갱신!</div>' : `<div class="rk-note">내 최단 기록 ${fmtTime(r.best_time_ms)}</div>`) +
          (r.new_min_deaths ? '<div class="rk-good">💀 최소 사망 기록 갱신!</div>' : '') +
          `<div class="rk-note">클리어 ${r.wins}회</div>`;
      } else if (r?.pending) {
        lines = '<div class="rk-msg">연결이 불안정해요. 기록은 폰에 보관해 두었다가 다음에 접속할 때 자동으로 다시 올릴게요.</div>';
      } else {
        lines = `<div class="rk-msg bad">${esc(errText(r))}</div>`;
      }
      tail = `${lines}<div class="rk-actions"><button data-rk="v-board">순위 보기</button><button class="primary" data-rk="v-done">확인</button></div>`;
    }
    this._show(head + tail);
  }
  async _victorySubmit() {
    const v = this._v;
    if (!v) return;
    v.phase = 'sending';
    this._victoryView();
    v.result = await rank.submitWin();
    v.phase = 'done';
    this._victoryView();
  }
  _victoryDone() {
    const v = this._v;
    this._v = null;
    this.layer.classList.add('hidden');
    this.box.innerHTML = '';
    v?.onDone?.();
  }
}
