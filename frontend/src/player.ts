import { api, esc, icon, me, needsLogin } from './api';
/* style 속성용 이미지 주소: http(s)만, CSS 구문을 깨는 문자는 퍼센트 인코딩 */
const cssUrl = (s: string | null | undefined) => { const v = String(s ?? ''); if (!/^https?:\/\//i.test(v) || /[\u0000-\u001f\u007f]/.test(v)) return 'none'; return `url("${v.replace(/["'()\\\s<>]/g, (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase().padStart(2, '0'))}")`; };
import type { PlayableTrack } from './api';
import { t } from './i18n';
import { applyMarquee, bindDragReorder, openContextMenu } from './interactions';
import { applyTone } from './colors';

const $ = <T extends HTMLElement = HTMLElement>(sel: string) => document.querySelector(sel) as T;

function postNative(message: Record<string, unknown>) {
  const bridge = (window as unknown as { webkit?: { messageHandlers?: { lilac?: { postMessage: (v: unknown) => void } } } }).webkit;
  bridge?.messageHandlers?.lilac?.postMessage(message);
}

let toastTimer: number;
export function toast(msg: string) {
  const el = $('.toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => el.classList.remove('show'), 2400);
}

let audio: HTMLAudioElement;
let queue: PlayableTrack[] = [];
let queueIdx = -1;
let shuffle = false;
let repeat: 'off' | 'all' | 'one' = 'off';
let likeKeys = new Set<string>();
/* 좋아요 키 — 서버(backend/server.mjs 의 norm)와 반드시 같은 규칙이어야 한다.
   예전엔 클라이언트가 공백만 지우고 서버는 구두점까지 지워서 키가 어긋났다.
   그 결과 「好きすぎて滅!」 같은 곡은 하트가 절대 채워지지 않고
   토스트도 항상 "해제됨"으로 떴으며, 다시 누르면 해제가 아니라 재등록됐다. */
const normKey = (v: string) =>
  String(v).toLowerCase().replace(/[\s()[\]『』「」【】・,.'’!?~-]/g, '');
const keyOf = (tr: PlayableTrack) => normKey(tr.title) + '|' + normKey(tr.artist || '');

export const nowPlaying = () => (queueIdx >= 0 ? queue[queueIdx] : null);
export async function loadLikes() {
  const list = await api('/api/likes').catch(() => []);
  likeKeys = new Set(list.map((x: { key: string }) => x.key));
}
export const isLiked = (tr: PlayableTrack) => likeKeys.has(keyOf(tr));

const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
function setPlayIcon(playing: boolean) {
  $('#playIcon').innerHTML = `<use href="#${playing ? 'i-pause' : 'i-play'}"/>`;
  $('#btnPlay').setAttribute('aria-label', playing ? '일시정지' : '재생');
  document.body.classList.toggle('playing', playing);
  const tr = nowPlaying();
  if (tr) postNative({ type: 'nowPlaying', title: tr.title, artist: tr.artist, playing });
}

function renderNow() {
  const tr = nowPlaying();
  if (!tr) return;
  $('#playerTitle').textContent = tr.title;
  $('#playerArtist').textContent = tr.artist;
  applyMarquee($('#playerTitle'));
  const art = tr.artwork || '';
  $('#playerArt').style.backgroundImage = art ? `url(${art})` : '';
  $('#vinyl').style.backgroundImage = art ? `url(${art})` : '';
  $('#npCover').style.backgroundImage = art ? `url(${art})` : '';
  $('#npTitle').textContent = tr.title;
  $('#npArtist').textContent = tr.artist;
  if (art) void applyTone($('#npFull'), art);
  const heart = $('#btnLike');
  heart.classList.toggle('liked', isLiked(tr));
  heart.innerHTML = icon(isLiked(tr) ? 'i-heart-f' : 'i-heart');
  renderQueuePanel();
}

function playCurrent() {
  const tr = nowPlaying();
  if (!tr) return;
  if (!tr.preview) { toast('미리듣기가 없는 곡입니다'); next(); return; }
  audio.src = tr.preview;
  audio.play().catch(() => setPlayIcon(!audio.paused));
  $('#player').classList.add('show');
  $('#player').classList.remove('idle');
  document.body.classList.add('has-player');
  setPlayIcon(!audio.paused);
  renderNow();
  // Preview playback is public; background history writes must not prompt login.
  if (me) void api('/api/history', { method: 'POST', body: JSON.stringify({ track: { title: tr.title, artist: tr.artist, album: tr.album, artwork: tr.artwork, preview: tr.preview } }) }).catch(() => {});
  startLyricsDemo();
}
let queueContext = '';   // 재생을 시작한 출처 (playlist:<id> / likes / chart 등)
export const getQueueContext = () => queueContext;
export function playQueue(list: PlayableTrack[], idx = 0, context = '') {
  queue = list.filter(Boolean); queueIdx = Math.min(idx, queue.length - 1);
  queueContext = context;
  document.dispatchEvent(new CustomEvent('lilac:context', { detail: context }));
  playCurrent();
}
export function enqueue(tr: PlayableTrack) {
  queue.push(tr); toast(`대기열에 추가됨: ${tr.title}`); renderQueuePanel();
  if (queueIdx < 0) { queueIdx = 0; playCurrent(); }
}
function next() {
  if (!queue.length) return;
  if (repeat === 'one') { playCurrent(); return; }
  if (shuffle) queueIdx = Math.floor(Math.random() * queue.length);
  else if (queueIdx < queue.length - 1) queueIdx++;
  else if (repeat === 'all') queueIdx = 0;
  else { setPlayIcon(false); return; }
  playCurrent();
}
function prev() {
  if (!queue.length) return;
  if (audio.currentTime > 3) { audio.currentTime = 0; return; }
  queueIdx = queueIdx > 0 ? queueIdx - 1 : (repeat === 'all' ? queue.length - 1 : 0);
  playCurrent();
}
export const playerActions = {
  toggle: () => { if (!audio?.src) return; if (audio.paused) { audio.play().catch(() => {}); } else { audio.pause(); } },
  next, prev,
  seek: (d: number) => { if (audio?.src) audio.currentTime = Math.max(0, Math.min((audio.duration || 30), audio.currentTime + d)); },
};

/* ---------- 대기열 ---------- */
function renderQueuePanel() {
  const body = $('#queueBody');
  if (!body) return;
  if (!queue.length) { body.innerHTML = `<div class="empty-box sm">${icon('i-queue', 'ic eb')}<p>대기열이 비어 있습니다</p></div>`; return; }
  const row = (tr: PlayableTrack, i: number, now: boolean) => `
    <div class="q-row ${now ? 'now' : ''}" data-i="${i}">
      <span class="q-grip">${icon('i-grip', 'ic s')}</span>
      <div class="q-art" style="background-image:${cssUrl(tr.artwork)}">${now ? '' : `<span class="q-hover-play">${icon('i-play')}</span>`}</div>
      <div class="q-meta"><div class="q-t">${esc(tr.title)}</div><div class="q-a">${esc(tr.artist)}</div></div>
      ${now ? `<span class="np-eq"><i></i><i></i><i></i></span>` : `<button class="q-x" data-x="${i}" title="제거">${icon('i-close')}</button>`}
    </div>`;
  const cur = nowPlaying();
  body.innerHTML = `
    <p class="q-label">${t('queue.nowPlaying')}</p>
    ${cur ? row(cur, queueIdx, true) : ''}
    ${queue.length > 1 ? `<p class="q-label">${t('queue.next')}</p>` : ''}
    ${queue.map((tr, i) => (i === queueIdx ? '' : row(tr, i, false))).join('')}`;

  body.querySelectorAll<HTMLElement>('.q-row:not(.now)').forEach((el) => {
    el.addEventListener('click', (e) => {
      if ((e.target as HTMLElement).closest('.q-x')) return;
      queueIdx = Number(el.dataset.i); playCurrent();
    });
    el.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      const i = Number(el.dataset.i);
      const tr = queue[i];
      openContextMenu(e.clientX, e.clientY, [
        { label: '지금 재생', icon: 'i-play', run: () => { queueIdx = i; playCurrent(); } },
        { label: t('player.addPl'), icon: 'i-plus', run: () => void openPlaylistPicker(tr) },
        { label: '대기열에서 제거', icon: 'i-close', danger: true, run: () => { queue.splice(i, 1); if (i < queueIdx) queueIdx--; renderQueuePanel(); } },
      ]);
    });
  });
  body.querySelectorAll<HTMLButtonElement>('.q-x').forEach((btn) =>
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const i = Number(btn.dataset.x);
      queue.splice(i, 1); if (i < queueIdx) queueIdx--;
      renderQueuePanel();
    }));
  bindDragReorder(body, (from, to) => {
    const [moved] = queue.splice(from, 1);
    queue.splice(to, 0, moved);
    const cur2 = nowPlaying();
    queueIdx = cur2 ? queue.indexOf(cur2) : queueIdx;
    renderQueuePanel();
    toast('대기열 순서를 변경했습니다');
  });
}

/* ---------- 가사 (자체 제작 데모 문구) ---------- */
const DEMO_LINES = [
  { jp: 'ここは Lilac のデモ画面', romaji: 'koko wa lilac no demo gamen', ko: '여기는 라일락 데모 화면' },
  { jp: '歌詞はライセンス契約の後で', romaji: 'kashi wa raisensu keiyaku no ato de', ko: '가사는 라이선스 계약 후에' },
  { jp: '原文・読み・翻訳の三段表示', romaji: 'genbun yomi honyaku no sandan hyouji', ko: '원문·독음·번역 3단 표시' },
  { jp: '推しに届く、一番近い道', romaji: 'oshi ni todoku ichiban chikai michi', ko: '오시에게 닿는 가장 가까운 길' },
];
let lyricTimer: number | undefined;
function startLyricsDemo() {
  const body = $('#lyricsBody');
  body.innerHTML = DEMO_LINES.map((l, i) => `
    <div class="ly-line" data-i="${i}"><div class="jp">${l.jp}</div><div class="romaji">${l.romaji}</div><div class="ko">${l.ko}</div></div>`).join('');
  clearInterval(lyricTimer);
  let idx = 0;
  const tick = () => {
    body.querySelectorAll('.ly-line').forEach((el) => el.classList.remove('now'));
    body.querySelector(`[data-i="${idx % DEMO_LINES.length}"]`)?.classList.add('now');
    idx++;
  };
  tick();
  lyricTimer = window.setInterval(tick, 3200);
}

/* ---------- 플레이리스트 피커 ---------- */
/**
 * 이름 입력 모달
 * prompt() 는 브라우저·환경에 따라 차단되거나(iframe, 자동화, 일부 브라우저 설정)
 * 스타일도 제어할 수 없다. 접근성 있는 인라인 모달로 대체한다.
 */
export function askName(title: string, defaultValue = ''): Promise<string | null> {
  return new Promise((resolve) => {
    document.getElementById('nameModal')?.remove();
    const wrap = document.createElement('div');
    wrap.id = 'nameModal';
    wrap.className = 'modal show name-modal';
    wrap.setAttribute('role', 'dialog');
    wrap.setAttribute('aria-modal', 'true');
    wrap.innerHTML = `
      <div class="modal-card nm-card">
        <h3 class="nm-title"></h3>
        <input class="nm-input" type="text" maxlength="40" />
        <div class="nm-actions">
          <button class="btn-out nm-cancel" type="button">취소</button>
          <button class="btn-pill nm-ok" type="button">확인</button>
        </div>
      </div>`;
    wrap.querySelector('.nm-title')!.textContent = title;
    const input = wrap.querySelector('.nm-input') as HTMLInputElement;
    input.value = defaultValue;
    document.body.appendChild(wrap);

    const done = (v: string | null) => { wrap.remove(); resolve(v); };
    wrap.querySelector('.nm-ok')!.addEventListener('click', () => done(input.value.trim() || null));
    wrap.querySelector('.nm-cancel')!.addEventListener('click', () => done(null));
    wrap.addEventListener('click', (e) => { if (e.target === wrap) done(null); });
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') done(input.value.trim() || null);
      if (e.key === 'Escape') done(null);
    });
    requestAnimationFrame(() => { input.focus(); input.select(); });
  });
}

/** 파괴적 동작 확인 모달 — confirm() 대체 (자동화·스타일 문제 동일) */
export function askConfirm(message: string, okLabel = '삭제'): Promise<boolean> {
  return new Promise((resolve) => {
    document.getElementById('nameModal')?.remove();
    const wrap = document.createElement('div');
    wrap.id = 'nameModal';
    wrap.className = 'modal show name-modal';
    wrap.setAttribute('role', 'alertdialog');
    wrap.setAttribute('aria-modal', 'true');
    wrap.innerHTML = `
      <div class="modal-card nm-card">
        <p class="nm-msg"></p>
        <div class="nm-actions">
          <button class="btn-out nm-cancel" type="button">취소</button>
          <button class="btn-pill nm-ok nm-danger" type="button"></button>
        </div>
      </div>`;
    wrap.querySelector('.nm-msg')!.textContent = message;
    const ok = wrap.querySelector('.nm-ok') as HTMLButtonElement;
    ok.textContent = okLabel;
    document.body.appendChild(wrap);

    const done = (v: boolean) => { wrap.remove(); resolve(v); };
    ok.addEventListener('click', () => done(true));
    wrap.querySelector('.nm-cancel')!.addEventListener('click', () => done(false));
    wrap.addEventListener('click', (e) => { if (e.target === wrap) done(false); });
    wrap.addEventListener('keydown', (e) => { if ((e as KeyboardEvent).key === 'Escape') done(false); });
    requestAnimationFrame(() => ok.focus());
  });
}

export async function openPlaylistPicker(tr: PlayableTrack) {
  // 목록을 불러오는 단계에서 401 이 나면 빈 모달만 뜬다. 먼저 막는다.
  if (needsLogin('플레이리스트 추가')) return;
  const lists = await api('/api/playlists').catch(() => []);
  const box = $('#plPickerBody');
  box.innerHTML = `
    <button class="pp-new" id="ppNew">${icon('i-plus')}${t('lib.newPlaylist')}</button>
    ${lists.map((p: { id: string; name: string; tracks: unknown[] }) => `
      <button class="pp-row" data-id="${p.id}"><span>${esc(p.name)}</span><span class="pp-n">${p.tracks.length}곡</span></button>`).join('')}`;
  $('#plPicker').classList.add('show');
  const payload = { track: { title: tr.title, artist: tr.artist, album: tr.album, artwork: tr.artwork, preview: tr.preview } };
  box.querySelectorAll<HTMLButtonElement>('.pp-row').forEach((btn) =>
    btn.addEventListener('click', async () => {
      await api(`/api/playlists/${btn.dataset.id}/tracks`, { method: 'POST', body: JSON.stringify(payload) });
      $('#plPicker').classList.remove('show');
      document.dispatchEvent(new CustomEvent('lilac:playlists'));
      toast('플레이리스트에 추가했습니다');
    }));
  $('#ppNew').addEventListener('click', async () => {
    const name = await askName(t('lib.newPlaylist'), 'My Mix');
    if (!name) return;
    const pl = await api('/api/playlists', { method: 'POST', body: JSON.stringify({ name }) });
    await api(`/api/playlists/${pl.id}/tracks`, { method: 'POST', body: JSON.stringify(payload) });
    $('#plPicker').classList.remove('show');
    document.dispatchEvent(new CustomEvent('lilac:playlists'));
    toast(`‘${name}’ 생성 및 추가 완료`);
  });
}

export function openYt(videoId: string) {
  $('#ytFrameWrap').innerHTML =
    `<iframe src="https://www.youtube-nocookie.com/embed/${videoId}?autoplay=1&rel=0" allow="autoplay; encrypted-media; picture-in-picture" allowfullscreen title="YouTube player"></iframe>`;
  $('#ytModal').classList.add('show');
  audio?.pause(); setPlayIcon(false);
}

/* ---------- 초기화 ---------- */
export function initPlayer() {
  audio = $('#audio') as unknown as HTMLAudioElement;
  audio.volume = 0.7;
  setPlayIcon(!audio.paused);
  // 플레이어 바는 항상 표시 (스포티파이 동일) — 빈 상태로 시작
  $('#player').classList.add('show', 'idle');
  document.body.classList.add('has-player');
  $('#playerTitle').textContent = '재생 중이 아님';
  $('#playerArtist').textContent = '곡을 선택해 주세요';
  renderQueuePanel();

  $('#btnPlay').addEventListener('click', () => playerActions.toggle());
  $('#btnPrev').addEventListener('click', prev);
  $('#btnNext').addEventListener('click', next);
  $('#btnShuffle').addEventListener('click', () => { shuffle = !shuffle; $('#btnShuffle').classList.toggle('on', shuffle); toast(shuffle ? '셔플 켜짐' : '셔플 꺼짐'); });
  $('#btnRepeat').addEventListener('click', () => {
    repeat = repeat === 'off' ? 'all' : repeat === 'all' ? 'one' : 'off';
    $('#btnRepeat').classList.toggle('on', repeat !== 'off');
    $('#repeatOne').style.display = repeat === 'one' ? 'block' : 'none';
  });
  const progressBar = $('#progressBar');
  const volBar = $('#volBar');
  const duration = () => Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : 30;
  const syncProgress = () => {
    const d = duration();
    const current = Math.max(0, Math.min(d, audio.currentTime || 0));
    $('#progressFill').style.width = `${(current / d) * 100}%`;
    $('#tCur').textContent = fmt(current);
    $('#tDur').textContent = fmt(d);
    progressBar.setAttribute('aria-valuemax', String(d));
    progressBar.setAttribute('aria-valuenow', String(current));
    progressBar.setAttribute('aria-valuetext', `${fmt(current)} / ${fmt(d)}`);
  };
  const syncVolume = () => {
    const percent = Math.round(audio.volume * 100);
    $('#volFill').style.width = `${audio.volume * 100}%`;
    volBar.setAttribute('aria-valuenow', String(percent));
    volBar.setAttribute('aria-valuetext', `${percent}%`);
  };
  // Keep keyboard handling on the sliders, not document: handled arrows must
  // never also seek via global shortcuts (or skip tracks with Shift+Arrow).
  const bindSlider = (bar: HTMLElement, label: string, max: () => number, value: () => number, step: number, set: (value: number) => void) => {
    bar.setAttribute('role', 'slider');
    bar.setAttribute('tabindex', '0');
    bar.setAttribute('aria-label', label);
    bar.setAttribute('aria-orientation', 'horizontal');
    bar.setAttribute('aria-valuemin', '0');
    bar.setAttribute('aria-valuemax', String(max()));
    bar.addEventListener('keydown', (e) => {
      if (e.altKey || e.ctrlKey || e.metaKey) return;
      let nextValue: number;
      switch (e.key) {
        case 'ArrowRight': case 'ArrowUp': nextValue = value() + step; break;
        case 'ArrowLeft': case 'ArrowDown': nextValue = value() - step; break;
        case 'Home': nextValue = 0; break;
        case 'End': nextValue = max(); break;
        default: return;
      }
      e.preventDefault();
      e.stopPropagation();
      set(Math.max(0, Math.min(max(), nextValue)));
    });
  };
  const seekTo = (value: number) => {
    if (audio.src) audio.currentTime = value;
    syncProgress();
  };
  bindSlider(progressBar, '재생 위치', duration, () => audio.currentTime, 5, seekTo);
  bindSlider(volBar, '볼륨', () => 100, () => audio.volume * 100, 5, (value) => {
    audio.volume = value / 100;
    syncVolume();
  });
  syncProgress();
  syncVolume();
  for (const type of ['timeupdate', 'loadedmetadata', 'durationchange', 'emptied', 'seeked']) audio.addEventListener(type, syncProgress);
  audio.addEventListener('volumechange', syncVolume);

  /* 진행바는 rAF로 그린다.
     timeupdate는 초당 4회 남짓이라 막대가 눈에 띄게 계단처럼 움직인다.
     CSS 트랜지션으로 메우면 실제 재생 위치보다 뒤처지고, 매 프레임
     레이아웃을 다시 계산하게 된다. 프레임마다 직접 그리는 편이 정확하다. */
  let rafId = 0;
  const paintProgress = () => {
    const dur = duration();
    const fill = $('#progressFill') as HTMLElement | null;
    if (fill) fill.style.width = `${Math.min(100, (audio.currentTime / dur) * 100)}%`;
    rafId = requestAnimationFrame(paintProgress);
  };
  const stopPaint = () => { if (rafId) { cancelAnimationFrame(rafId); rafId = 0; } };
  audio.addEventListener('play', () => { if (!rafId) paintProgress(); });
  audio.addEventListener('pause', stopPaint);
  audio.addEventListener('ended', stopPaint);

  audio.addEventListener('ended', next);
  audio.addEventListener('play', () => setPlayIcon(true));
  audio.addEventListener('pause', () => setPlayIcon(false));

  const scrub = (e: MouseEvent) => {
    const r = progressBar.getBoundingClientRect();
    if (r.width > 0) seekTo(Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * duration());
  };
  progressBar.addEventListener('pointerdown', (e) => {
    progressBar.focus();
    scrub(e as MouseEvent);
    const move = (ev: PointerEvent) => scrub(ev as unknown as MouseEvent);
    const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); };
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', up);
  });
  const setVol = (e: MouseEvent) => {
    const r = volBar.getBoundingClientRect();
    if (r.width <= 0) return;
    audio.volume = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
    syncVolume();
  };
  volBar.addEventListener('pointerdown', (e) => {
    volBar.focus();
    setVol(e as MouseEvent);
    const move = (ev: PointerEvent) => setVol(ev as unknown as MouseEvent);
    const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); };
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', up);
  });

  $('#btnLike').addEventListener('click', async () => {
    const tr = nowPlaying();
    if (!tr) return;
    if (needsLogin('좋아요')) return;
    const list = await api('/api/likes', { method: 'POST', body: JSON.stringify({ track: { title: tr.title, artist: tr.artist, album: tr.album, artwork: tr.artwork, preview: tr.preview } }) }).catch(() => null);
    if (!list) return;
    likeKeys = new Set(list.map((x: { key: string }) => x.key));
    renderNow();
    $('#btnLike').classList.add('pulse');
    setTimeout(() => $('#btnLike').classList.remove('pulse'), 500);
    document.dispatchEvent(new CustomEvent('lilac:playlists'));
    toast(isLiked(tr) ? '좋아요에 추가됨' : '좋아요 해제됨');
  });
  $('#btnAddPl').addEventListener('click', () => { const tr = nowPlaying(); if (tr) void openPlaylistPicker(tr); });

  const syncDock = () => document.body.classList.toggle('dock-open', !!document.querySelector('.right-dock.show'));
  $('#btnQueue').addEventListener('click', () => {
    const on = $('#queuePanel').classList.toggle('show');
    $('#lyricsPanel').classList.remove('show');
    $('#btnQueue').classList.toggle('on', on); $('#btnLyrics').classList.remove('on');
    renderQueuePanel(); syncDock();
  });
  $('#queueClose').addEventListener('click', () => { $('#queuePanel').classList.remove('show'); $('#btnQueue').classList.remove('on'); syncDock(); });
  $('#btnLyrics').addEventListener('click', () => {
    const on = $('#lyricsPanel').classList.toggle('show');
    $('#queuePanel').classList.remove('show');
    $('#btnLyrics').classList.toggle('on', on); $('#btnQueue').classList.remove('on');
    syncDock();
  });
  $('#lyricsClose').addEventListener('click', () => { $('#lyricsPanel').classList.remove('show'); $('#btnLyrics').classList.remove('on'); syncDock(); });
  $('#queueSave').addEventListener('click', async () => {
    if (!queue.length) return;
    const name = await askName(t('queue.saveAsPl'), 'Queue Mix');
    if (!name) return;
    const pl = await api('/api/playlists', { method: 'POST', body: JSON.stringify({ name }) });
    for (const tr of queue) await api(`/api/playlists/${pl.id}/tracks`, { method: 'POST', body: JSON.stringify({ track: { title: tr.title, artist: tr.artist, album: tr.album, artwork: tr.artwork, preview: tr.preview } }) });
    document.dispatchEvent(new CustomEvent('lilac:playlists'));
    toast(`‘${name}’ 저장 완료 (${queue.length}곡)`);
  });

  // 전체화면 나우플레잉
  $('#btnExpand').addEventListener('click', () => { if (nowPlaying()) $('#npFull').classList.add('show'); });
  $('#npClose').addEventListener('click', () => $('#npFull').classList.remove('show'));

  $('#ytClose').addEventListener('click', () => { $('#ytModal').classList.remove('show'); $('#ytFrameWrap').innerHTML = ''; });
  $('#ytModal').addEventListener('click', (e) => { if (e.target === $('#ytModal')) { $('#ytModal').classList.remove('show'); $('#ytFrameWrap').innerHTML = ''; } });
  $('#plPicker').addEventListener('click', (e) => { if (e.target === $('#plPicker')) $('#plPicker').classList.remove('show'); });
  $('#plPickerClose').addEventListener('click', () => $('#plPicker').classList.remove('show'));

  // macOS 메뉴바 셸에서 전달하는 공통 명령. 워크 모드의 YouTube 명령은
  // pages.ts가 같은 이벤트를 받아 별도로 처리한다.
  window.addEventListener('lilac:native-command', (event) => {
    const command = String((event as CustomEvent<string>).detail || '');
    const workRoute = location.hash.startsWith('#/work') || location.hash.startsWith('#/focus');
    if (!workRoute && command === 'toggle') playerActions.toggle();
    else if (!workRoute && command === 'pause') audio?.pause();
    else if (!workRoute && command === 'prev') playerActions.prev();
    else if (!workRoute && command === 'next') playerActions.next();
    else if (command.startsWith('duck:') && audio) audio.volume = Math.max(0, Math.min(1, (Number(command.split(':')[1]) || 18) / 100));
    else if (command === 'restore' && audio) audio.volume = 0.7;
  });
}
