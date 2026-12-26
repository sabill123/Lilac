/* 커뮤니티(갤러리) + 소셜(좋아요·댓글·공유)

   갤러리는 디시인사이드 마이너 갤러리 구조를 따른다.
   · 아티스트마다 갤러리가 자동으로 있다(로스터에 있는 아티스트 = 갤러리). 만들 필요가 없다.
   · 종합 갤러리 3개(free·ticket·fanclub)는 에디션과 무관하게 항상 있다.
   · 글: 번호·말머리·제목·글쓴이·작성일·조회·추천, 개념글 = 추천 BEST_MIN 이상.
   · 글쓴이: 로그인 닉네임(고닉) 또는 익명 'ㅇㅇ'. 익명은 계정·갤러리별로 고정된 짧은 식별 태그를 붙인다
     (디시의 IP 앞자리 역할 — 같은 사람이 같은 갤러리에서 쓴 글을 알아볼 수 있게, 계정은 드러나지 않게).
   · 쓰기·추천·댓글은 로그인 필수(도배·어뷰징 방지). 읽기는 누구나.

   소셜은 공연·앨범·곡에 붙는다. 대상은 (kind, ref)로 식별하고,
   처음 좋아요·댓글·공유가 일어날 때 화면에 보이던 정보를 스냅샷으로 저장한다 → 공유 링크가 그 스냅샷으로 열린다.

   저장: db/community/*.json, db/social/*.json (JSON 파일 DB, 같은 키는 withLock 으로 직렬화) */
import { createHash, randomBytes } from 'node:crypto';
import { readFile, writeFile, mkdir, unlink } from 'node:fs/promises';
import path from 'node:path';

export const GENERAL_BOARDS = ['free', 'ticket', 'fanclub'];
export const HEADS = {
  artist: ['talk', 'info', 'review', 'ask', 'pic', 'trans'],
  general: ['talk', 'info', 'ask', 'review'],
};
export const BEST_MIN = 3;
export const PAGE_SIZE = 30;
const MAX_IMAGES = 10;
const BODY_PLAIN = 8000;
const BODY_RICH = 20000; // 서식 글(fmt 2): 제목·목록·표가 들어가는 안내글
const MAX_IMAGE_BYTES = 1.5 * 1024 * 1024;
/* 계정별 하루 이미지 업로드 총량 — 무료 DB(Neon 0.5GB)를 한 계정이 채우지 못하게 */
const DAILY_IMAGE_BYTES = 20 * 1024 * 1024;
const LIKES_PER_MINUTE = 30;
const VIEW_FLUSH_MS = 30_000;
const REPORTS_PER_DAY = 30;
const POST_GAP_MS = 20_000;
const CMT_GAP_MS = 4_000;
const ACT_MAX = 60; // 계정별로 기억하는 "댓글 단 글" 수
const BOARD_RE = /^[\p{L}\p{N}_][\p{L}\p{N}_-]{0,79}$/u;
const IMG_RE = /^[a-f0-9]{16}\.(jpg|png|webp|gif)$/;
const SOCIAL_KINDS = { concert: 'c', release: 'r', track: 't', fanclub: 'f' };
const SNAP_FIELDS = {
  concert: ['title', 'performer', 'performerKo', 'artistId', 'origin', 'poster', 'url', 'provider', 'providerLabel', 'startDate', 'endDate', 'venue', 'city', 'country', 'direction', 'kind', 'genre', 'status', 'statusText', 'ticketOpenAt', 'ticketOpenLabel', 'closesAt', 'saleType', 'fcOnly', 'fcFirst', 'overseasOk', 'noJpPhone', 'condition', 'isPublic', 'id'],
  release: ['title', 'artist', 'artistId', 'artwork', 'releaseDate', 'type', 'country', 'id'],
  track: ['title', 'artist', 'artistId', 'artwork', 'preview', 'appleUrl', 'album', 'country'],
  fanclub: ['title', 'artist', 'artistId', 'image', 'platform'],
};

/* 제어문자와 방향 전환·폭 없는 문자(사칭·뒤집힌 제목에 쓰인다)를 지운다 */
const INVISIBLE = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\u00ad\u061c\u180e\u200b-\u200f\u202a-\u202e\u2060-\u2064\u2066-\u2069\ufeff]/g;
const clean = (s, max) => String(s ?? '').replace(/\r\n?/g, '\n').replace(INVISIBLE, '').slice(0, max);
const oneLine = (s, max) => clean(s, max * 2).replace(/\s+/g, ' ').trim().slice(0, max);
const nowIso = () => new Date().toISOString();

/* 운영자·공식으로 오인될 닉네임 */
const RESERVED_NICK = ['운영자', '관리자', '운영진', '운영팀', '관리팀', '라일락', 'lilac', 'admin', 'administrator', 'moderator', 'official', 'staff', '공식', '公式', '運営', '管理人', '管理者', 'スタッフ'];
const nickKey = (s) => String(s || '').normalize('NFKC').toLowerCase().replace(/[\s._\-·・]+/g, '');
export function isReservedNick(name) {
  const k = nickKey(name);
  return !!k && RESERVED_NICK.some((r) => k.includes(nickKey(r)));
}

/* 공유 스냅샷이 가리킬 수 있는 외부 주소 — 예매처·공식 음원 주소만 '예매/듣기' 버튼으로 믿는다 */
const TICKET_HOSTS = [
  ['nol', /(^|\.)nol\.yanolja\.com$|(^|\.)interpark\.com$|(^|\.)world\.nol\.com$|(^|\.)nol\.com$/],
  ['melon', /(^|\.)ticket\.melon\.com$|(^|\.)tkglobal\.melon\.com$/],
  ['eplus', /(^|\.)eplus\.jp$/],
  ['pia', /(^|\.)pia\.jp$/],
  ['yes24', /(^|\.)ticket\.yes24\.com$/],
  ['ltike', /(^|\.)l-tike\.com$/],
  ['ticketlink', /(^|\.)ticketlink\.co\.kr$/],
];
const hostOf = (u) => { try { const x = new URL(u); return x.protocol === 'https:' && !x.username && !x.password && !x.port ? x.hostname.toLowerCase() : null; } catch { return null; } };
export function ticketProviderOf(url) {
  const h = hostOf(url);
  if (!h) return null;
  return TICKET_HOSTS.find(([, re]) => re.test(h))?.[0] || null;
}
const APPLE_PAGE = /(^|\.)music\.apple\.com$|(^|\.)itunes\.apple\.com$/;
const APPLE_AUDIO = /(^|\.)mzstatic\.com$|^audio-ssl\.itunes\.apple\.com$/;
function safeSnapUrl(field, v) {
  if (v.startsWith('/api/') && !v.startsWith('//') && !/[\\\s]/.test(v)) return v;
  const h = hostOf(v);
  if (!h) return null;
  if (field === 'appleUrl') return APPLE_PAGE.test(h) ? v : null;
  if (field === 'preview') return APPLE_AUDIO.test(h) ? v : null;
  return v;
}

export function createCommunity({ dbDir, readJson, writeJson, withLock, currentUser, artistBrief, artistsFor, onActivity = () => {}, onReply = () => {}, clock = () => Date.now() }) {
  const imgDir = path.join(dbDir, 'community', 'img');
  let secret = null;
  async function getSecret() {
    if (secret) return secret;
    const s = await readJson('community/secret', null);
    if (s?.v) return (secret = s.v);
    secret = randomBytes(16).toString('hex');
    await writeJson('community/secret', { v: secret });
    return secret;
  }
  const anonTag = async (uid, board) => createHash('sha256').update(`${await getSecret()}|${uid}|${board}`).digest('hex').slice(0, 4);

  /* ---------- 갤러리 판별 ---------- */
  async function boardInfo(id) {
    if (!BOARD_RE.test(id || '')) return null;
    if (GENERAL_BOARDS.includes(id)) return { id, kind: 'general', heads: HEADS.general };
    const a = await artistBrief(id);
    if (!a) return null;
    return { id, kind: 'artist', heads: HEADS.artist, artist: a };
  }

  const safeBoard = (b) => {
    if (typeof b !== 'string' || !BOARD_RE.test(b)) throw fail(400, 'BAD_BOARD', '게시판 주소가 올바르지 않습니다');
    return b;
  };
  const safeNo = (no) => {
    const n = Number(no);
    if (!Number.isSafeInteger(n) || n < 1) throw fail(400, 'BAD_POST', '글 번호가 올바르지 않습니다');
    return n;
  };
  const boardKey = (b) => 'community/b-' + safeBoard(b);
  const cmtKey = (b, no) => 'community/c-' + safeBoard(b) + '-' + safeNo(no);
  const voteKey = (b) => 'community/v-' + safeBoard(b);
  const loadBoard = async (b) => (await readJson(boardKey(b), null)) || { id: b, seq: 0, posts: [] };

  /* ---------- 색인(허브용): 갤러리별 글 수·최근 글·7일 글 시각, 전체 최근 글 300개 ---------- */
  async function touchIndex(fn) {
    return withLock('cm:index', async () => {
      const idx = (await readJson('community/index', null)) || { boards: {}, recent: [] };
      fn(idx);
      const weekAgo = Date.now() - 7 * 864e5;
      for (const v of Object.values(idx.boards)) v.week = (v.week || []).filter((t) => t > weekAgo);
      idx.recent = idx.recent.slice(0, 300);
      await writeJson('community/index', idx);
      return idx;
    });
  }
  /* 피드 카드용: 본문 앞부분(사진 자리 표시 제거)과 사진 두 장까지 */
  const excerptOf = (body, fmt) => {
    let s = String(body || '').replace(/\[(?:사진|写真|img) ?\d{1,2}\]/g, ' ');
    /* 서식 글은 표시 기호를 걷어 내고 본문만 미리 보여 준다 */
    if (fmt === 2) s = s.replace(/^\^ .*$/gm, ' ').replace(/^(?:#{1,2} |> |- |\d{1,2}\. |! |---$)/gm, '').replace(/^\|.*\|$/gm, (m) => m.replace(/\|/g, ' ')).replace(/\[([^\]\n]{1,120})\]\(https?:\/\/[^\s)]+\)/g, '$1').replace(/\*\*|~~|==/g, '');
    return s.replace(/\s+/g, ' ').trim().slice(0, 160);
  };
  /* 태그·시리즈·출처는 글쓴이가 붙이는 보조 정보다. 길이와 개수를 제한하고 한 줄로 만든다. */
  const tagsOf = (list) => [...new Set((Array.isArray(list) ? list : []).map((x) => oneLine(x, 20).replace(/^#+/, '').replace(/[,\s]+/g, '')).filter(Boolean))].slice(0, 5);
  const httpsOf = (u) => { try { const x = new URL(String(u || '').trim()); return x.protocol === 'https:' && !x.username && !x.password ? x.href.slice(0, 500) : null; } catch { return null; } };
  const metaOf = (m) => {
    const o = {};
    if (['kr', 'jp', 'etc'].includes(m?.region)) o.region = m.region;
    if (/^\d{4}-\d{2}-\d{2}$/.test(String(m?.checked || '')) && !Number.isNaN(Date.parse(m.checked))) o.checked = m.checked;
    const src = httpsOf(m?.source); if (src) o.source = src;
    return Object.keys(o).length ? o : null;
  };
  const listItem = (b, p) => ({
    board: b, no: p.no, head: p.head, title: p.title, nick: p.nick, anon: !!p.anon, tag: p.tag || null,
    at: p.at, views: p.views || 0, up: p.up || 0, cmt: p.cmt || 0, img: (p.images || []).length > 0,
    excerpt: excerptOf(p.body, p.fmt), fmt: p.fmt || 1, tags: p.tags || [], series: p.series || null, thumbs: (p.images || []).slice(0, 4).map((x) => ({ src: `/api/community/img/${x.f}`, w: x.w, h: x.h })), imgCount: (p.images || []).length,
  });
  const syncRecent = (idx, b, p) => {
    const i = idx.recent.findIndex((r) => r.board === b && r.no === p.no);
    if (p.del) { if (i >= 0) idx.recent.splice(i, 1); return; }
    const row = listItem(b, p);
    if (i >= 0) idx.recent[i] = row; else idx.recent.unshift(row);
  };

  /* ---------- 공개 형태 ---------- */
  const publicPost = (b, p, uid) => ({
    ...listItem(b, p), body: p.body, images: (p.images || []).map((x) => ({ src: `/api/community/img/${x.f}`, w: x.w, h: x.h })),
    down: p.down || 0, edited: p.edited || null, meta: p.meta || null, mine: !!uid && p.uid === uid,
  });
  const publicCmt = (c, uid) => (c.del
    ? { id: c.id, parent: c.parent || null, del: true, at: c.at }
    : { id: c.id, parent: c.parent || null, body: c.body, nick: c.nick, anon: !!c.anon, tag: c.tag || null, at: c.at, mine: !!uid && c.uid === uid });

  /* ---------- 이미지 ---------- */
  function sniff(buf) {
    if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpg';
    if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return 'png';
    if (buf.slice(0, 4).toString() === 'RIFF' && buf.slice(8, 12).toString() === 'WEBP') return 'webp';
    if (buf.slice(0, 4).toString() === 'GIF8') return 'gif';
    return null;
  }
  const imageSpend = new Map(); // uid → { day, bytes }
  const today = () => new Date().toISOString().slice(0, 10);
  async function saveImages(list, uid) {
    const out = [];
    const items = Array.isArray(list) ? list : [];
    if (items.length > MAX_IMAGES) throw Object.assign(new Error(`이미지는 글 하나에 ${MAX_IMAGES}장까지 올릴 수 있습니다`), { status: 400, code: 'TOO_MANY_IMAGES' });
    const spend = imageSpend.get(uid);
    let used = spend && spend.day === today() ? spend.bytes : 0;
    for (const it of items) {
      const m = String(it?.data || '').match(/^data:image\/(?:jpeg|png|webp|gif);base64,([A-Za-z0-9+/=]+)$/);
      if (!m) throw Object.assign(new Error('이미지 형식이 올바르지 않습니다'), { status: 400, code: 'BAD_IMAGE' });
      const buf = Buffer.from(m[1], 'base64');
      if (buf.length > MAX_IMAGE_BYTES) throw Object.assign(new Error('이미지는 한 장에 1.5MB까지 올릴 수 있습니다'), { status: 400, code: 'IMAGE_TOO_LARGE' });
      if (used + buf.length > DAILY_IMAGE_BYTES) throw Object.assign(new Error('오늘 올릴 수 있는 이미지 용량을 모두 썼습니다'), { status: 429, code: 'IMAGE_QUOTA' });
      used += buf.length;
      const ext = sniff(buf);
      if (!ext) throw Object.assign(new Error('지원하지 않는 이미지입니다'), { status: 400, code: 'BAD_IMAGE' });
      const f = `${createHash('sha1').update(buf).digest('hex').slice(0, 16)}.${ext}`;
      await mkdir(imgDir, { recursive: true });
      await writeFile(path.join(imgDir, f), buf);
      const w = Math.max(1, Math.min(8000, Math.round(Number(it.w) || 0))) || null;
      const h = Math.max(1, Math.min(8000, Math.round(Number(it.h) || 0))) || null;
      out.push({ f, w, h });
    }
    if (uid && out.length) imageSpend.set(uid, { day: today(), bytes: used });
    if (imageSpend.size > 20000) imageSpend.clear();
    return out;
  }
  /* 이미지 파일은 내용 해시로 이름이 정해져 여러 글이 같은 파일을 쓸 수 있다 → 사용처를 세고, 마지막 사용처가 지워질 때만 파일을 지운다 */
  async function trackImages(ref, imgs, add) {
    if (!imgs?.length) return [];
    const freed = [];
    await withLock('cm:img-owners', async () => {
      const own = (await readJson('community/img-owners', null)) || {};
      for (const { f } of imgs) {
        if (!IMG_RE.test(f || '')) continue;
        const set = new Set(Array.isArray(own[f]) ? own[f] : []);
        if (add) set.add(ref); else set.delete(ref);
        if (set.size) own[f] = [...set]; else { delete own[f]; if (!add) freed.push(f); }
      }
      await writeJson('community/img-owners', own);
    });
    return freed;
  }

  /* ---------- 도배 방지 · 조회수 중복 방지 ---------- */
  const lastPost = new Map();
  const lastCmt = new Map();
  const seenViews = new Map();
  const lastLike = new Map();
  const reportCount = new Map(); // uid → { day, n }
  /* 조회수는 모아서 30초마다 한 번 쓴다 — 조회마다 갤러리 파일 전체를 다시 쓰지 않게 */
  const pendingViews = new Map(); // board → Map(no → n)
  let viewTimer = null;
  const pendingOf = (b, no) => pendingViews.get(b)?.get(no) || 0;
  async function flushViews(onlyBoard = null) {
    const boards = onlyBoard ? [onlyBoard] : [...pendingViews.keys()];
    for (const bid of boards) {
      const m = pendingViews.get(bid);
      if (!m || !m.size) { pendingViews.delete(bid); continue; }
      pendingViews.delete(bid);
      const total = new Map();
      await withLock(`cm:${bid}`, async () => {
        const b = await loadBoard(bid);
        let changed = false;
        for (const [no, n] of m) { const p = b.posts.find((x) => x.no === no); if (p && !p.del) { p.views = (p.views || 0) + n; total.set(no, p.views); changed = true; } }
        if (changed) await writeJson(boardKey(bid), b);
      });
      /* 커뮤니티 첫 화면은 색인의 사본을 보여 준다. 여기를 빼먹으면 읽힌 글도 계속 조회 0으로 남는다 */
      if (total.size) await touchIndex((idx) => { for (const x of idx.recent) if (x.board === bid && total.has(x.no)) x.views = total.get(x.no); });
    }
  }
  function queueView(bid, no) {
    const m = pendingViews.get(bid) || new Map();
    m.set(no, (m.get(no) || 0) + 1);
    pendingViews.set(bid, m);
    if (!viewTimer) { viewTimer = setTimeout(() => { viewTimer = null; flushViews().catch(() => {}); }, VIEW_FLUSH_MS); viewTimer.unref?.(); }
  }
  function countView(key) {
    const t = seenViews.get(key);
    if (t && Date.now() - t < 3600e3) return false;
    if (seenViews.size > 20000) seenViews.clear();
    seenViews.set(key, Date.now());
    return true;
  }
  const viewerOf = (req, user) => user ? `u:${user.id}` : `ip:${createHash('sha1').update(String(req.ip || '')).digest('hex').slice(0, 12)}`;

  const fail = (status, code, error) => Object.assign(new Error(error), { status, code });
  async function authorOf(user, board, anon) {
    if (anon) return { uid: user.id, nick: 'ㅇㅇ', anon: true, tag: await anonTag(user.id, board) };
    return { uid: user.id, nick: publicNick(user), anon: false, tag: null };
  }
  function publicNick(user) {
    const n = oneLine(user?.name || 'fan', 20) || 'fan';
    return isReservedNick(n) ? 'fan' : n;
  }

  /* ---------- 갤러리 ---------- */
  async function list(boardId, { page = 1, head = '', mode = 'all', q = '', field = 'all' } = {}) {
    const info = await boardInfo(boardId);
    if (!info) throw fail(404, 'NO_BOARD', '없는 게시판입니다');
    const b = await loadBoard(boardId);
    let rows = b.posts.filter((p) => !p.del && !p.hidden);
    const total = rows.length;
    if (head && info.heads.includes(head)) rows = rows.filter((p) => p.head === head);
    if (mode === 'best') rows = rows.filter((p) => (p.up || 0) >= BEST_MIN);
    const needle = oneLine(q, 40).toLowerCase();
    if (needle) {
      rows = rows.filter((p) => {
        const hay = field === 'title' ? p.title : field === 'body' ? p.body : field === 'author' ? p.nick : `${p.title}\n${p.body}\n${(p.tags || []).join(" ")}`;
        return String(hay || '').toLowerCase().includes(needle);
      });
    }
    rows = rows.slice().sort((a, b2) => b2.no - a.no);
    const withViews = (p) => { const n = pendingOf(boardId, p.no); return n ? { ...p, views: (p.views || 0) + n } : p; };
    const pages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
    const pg = Math.min(pages, Math.max(1, Number(page) || 1));
    return {
      board: { ...info, posts: total, bestMin: BEST_MIN },
      items: rows.slice((pg - 1) * PAGE_SIZE, pg * PAGE_SIZE).map((p) => listItem(boardId, withViews(p))),
      page: pg, pages, count: rows.length,
    };
  }

  async function view(boardId, no, req) {
    const info = await boardInfo(boardId);
    if (!info) throw fail(404, 'NO_BOARD', '없는 게시판입니다');
    const user = await currentUser(req);
    const n = Number(no);
    let post = null, helpfulReviews = 0;
    const counted = countView(`${boardId}:${n}:${viewerOf(req, user)}`);
    {
      const b = await loadBoard(boardId);
      const p = b.posts.find((x) => x.no === n);
      if (p && !p.del && !p.hidden) {
        post = p;
        // Count public, well-received reviews only in this board. Never bridge anonymous posts.
        if(!p.anon && p.uid) helpfulReviews=b.posts.filter(x=>x.uid===p.uid&&!x.anon&&!x.del&&!x.hidden&&x.head==='review'&&x.up>=BEST_MIN).length;
      }
    }
    if (!post) throw fail(404, 'NO_POST', '삭제되었거나 없는 글입니다');
    if (counted) queueView(boardId, n);
    post = { ...post, views: (post.views || 0) + pendingOf(boardId, n) };
    const votes = (await readJson(voteKey(boardId), {}))?.[n] || {};
    /* 같은 사람이 같은 이름으로 묶은 글(시리즈). 익명 글은 글쓴이를 드러내지 않도록 묶지 않는다. */
    let seriesPosts = [];
    if (post.series && !post.anon) {
      const all = (await loadBoard(boardId)).posts || [];
      seriesPosts = all.filter((x) => !x.del && !x.anon && x.uid === post.uid && x.series === post.series).sort((a, b) => a.no - b.no).slice(0, 30).map((x) => ({ no: x.no, title: x.title }));
      if (seriesPosts.length < 2) seriesPosts = [];
    }
    return { board: { ...info, bestMin: BEST_MIN }, post: { ...publicPost(boardId, post, user?.id), seriesPosts, ...(helpfulReviews ? {helpfulReviews} : {}) }, myVote: user ? votes[user.id] || 0 : 0 };
  }

  async function write(boardId, req) {
    const user = await currentUser(req);
    if (!user) throw fail(401, 'UNAUTHENTICATED', '로그인이 필요합니다');
    const info = await boardInfo(boardId);
    if (!info) throw fail(404, 'NO_BOARD', '없는 게시판입니다');
    const { head, title, body, images, anon } = req.body || {};
    const fmt = Number(req.body?.fmt) === 2 ? 2 : 1;
    const t = oneLine(title, fmt === 2 ? 80 : 60);
    if (String(body ?? '').length > (fmt === 2 ? BODY_RICH : BODY_PLAIN)) throw fail(400, 'BODY_TOO_LONG', '본문이 너무 깁니다');
    const txt = clean(body, fmt === 2 ? BODY_RICH : BODY_PLAIN).trim();
    const tags = tagsOf(req.body?.tags), series = oneLine(req.body?.series, 40) || null, meta = metaOf(req.body?.meta);
    if (!t) throw fail(400, 'TITLE_REQUIRED', '제목을 입력해 주세요');
    if (!txt && !(images || []).length) throw fail(400, 'BODY_REQUIRED', '내용을 입력해 주세요');
    const last = lastPost.get(user.id) || 0;
    if (clock() - last < POST_GAP_MS) throw fail(429, 'TOO_FAST', '글은 20초에 한 번 쓸 수 있습니다');
    const imgs = await saveImages(images, user.id);
    const who = await authorOf(user, boardId, !!anon);
    let created = null;
    await withLock(`cm:${boardId}`, async () => {
      const b = await loadBoard(boardId);
      b.seq = (b.seq || 0) + 1;
      created = { no: b.seq, head: info.heads.includes(head) ? head : info.heads[0], title: t, body: txt, images: imgs, ...(fmt === 2 ? { fmt } : {}), ...(tags.length ? { tags } : {}), ...(series ? { series } : {}), ...(meta ? { meta } : {}), ...who, at: nowIso(), views: 0, up: 0, down: 0, cmt: 0 };
      b.posts.push(created);
      await writeJson(boardKey(boardId), b);
    });
    lastPost.set(user.id, clock());
    await trackImages(`${boardId}:${created.no}`, imgs, true);
    await touchIndex((idx) => {
      const s = idx.boards[boardId] || (idx.boards[boardId] = { posts: 0, week: [] });
      s.posts += 1; s.last = created.at; s.week.push(Date.now());
      syncRecent(idx, boardId, created);
    });
    return { no: created.no };
  }

  /* 본인 글 고치기. 남길 사진은 파일 이름으로 받고(다른 글의 사진은 끼워 넣을 수 없다), 새 사진은 뒤에 붙인다. */
  async function edit(boardId, no, req) {
    const user = await currentUser(req);
    if (!user) throw fail(401, 'UNAUTHENTICATED', '로그인이 필요합니다');
    const info = await boardInfo(boardId);
    if (!info) throw fail(404, 'NO_BOARD', '없는 게시판입니다');
    const n = Number(no);
    const { head, title, body, images } = req.body || {};
    const fmt = Number(req.body?.fmt) === 2 ? 2 : 1;
    const t = oneLine(title, fmt === 2 ? 80 : 60);
    if (String(body ?? '').length > (fmt === 2 ? BODY_RICH : BODY_PLAIN)) throw fail(400, 'BODY_TOO_LONG', '본문이 너무 깁니다');
    const txt = clean(body, fmt === 2 ? BODY_RICH : BODY_PLAIN).trim();
    if (!t) throw fail(400, 'TITLE_REQUIRED', '제목을 입력해 주세요');
    const before = (await loadBoard(boardId)).posts.find((x) => x.no === n && !x.del);
    if (!before) throw fail(404, 'NO_POST', '없는 글입니다');
    if (before.uid !== user.id) throw fail(403, 'FORBIDDEN', '본인 글만 고칠 수 있습니다');
    const want = (Array.isArray(req.body?.keep) ? req.body.keep : []).map((x) => String(x).split('/').pop());
    const kept = want.map((f) => (before.images || []).find((x) => x.f === f)).filter(Boolean);
    const fresh = Array.isArray(images) ? images : [];
    if (kept.length + fresh.length > MAX_IMAGES) throw fail(400, 'TOO_MANY_IMAGES', `이미지는 글 하나에 ${MAX_IMAGES}장까지 올릴 수 있습니다`);
    if (!txt && !kept.length && !fresh.length) throw fail(400, 'BODY_REQUIRED', '내용을 입력해 주세요');
    const added = await saveImages(fresh, user.id);
    const tags = tagsOf(req.body?.tags), series = oneLine(req.body?.series, 40) || null, meta = metaOf(req.body?.meta);
    let dropped = [], saved = null;
    await withLock(`cm:${boardId}`, async () => {
      const b = await loadBoard(boardId);
      const p = b.posts.find((x) => x.no === n && !x.del);
      if (!p || p.uid !== user.id) throw fail(404, 'NO_POST', '없는 글입니다');
      const next = [...kept.filter((k) => (p.images || []).some((x) => x.f === k.f)), ...added];
      dropped = (p.images || []).filter((x) => !next.some((y) => y.f === x.f));
      p.title = t; p.body = txt; p.images = next; p.edited = nowIso();
      if (info.heads.includes(head)) p.head = head;
      if (fmt === 2) p.fmt = 2; else delete p.fmt;
      if (tags.length) p.tags = tags; else delete p.tags;
      if (series) p.series = series; else delete p.series;
      if (meta) p.meta = meta; else delete p.meta;
      saved = { ...p };
      await writeJson(boardKey(boardId), b);
    });
    await trackImages(`${boardId}:${n}`, added, true);
    const freed = await trackImages(`${boardId}:${n}`, dropped, false);
    for (const f of freed) await unlink(path.join(imgDir, f)).catch(() => {});
    await touchIndex((idx) => { if (idx.recent.some((r) => r.board === boardId && r.no === n)) syncRecent(idx, boardId, saved); });
    return { no: n };
  }

  /* 내 글 목록(작성기의 "내 글 형식 따라 쓰기"용). 글이 있는 게시판만 최근 순으로 훑는다. */
  async function mine(req) {
    const user = await currentUser(req);
    if (!user) throw fail(401, 'UNAUTHENTICATED', '로그인이 필요합니다');
    const idx = (await readJson('community/index', null)) || { boards: {} };
    const ids = Object.entries(idx.boards).filter(([, v]) => (v.posts || 0) > 0).sort((a, b) => String(b[1].last || '').localeCompare(String(a[1].last || ''))).slice(0, 80).map(([id]) => id);
    const items = [];
    for (const id of ids) {
      for (const p of (await loadBoard(id)).posts) if (!p.del && p.uid === user.id) items.push({ board: id, no: p.no, title: p.title, at: p.at, fmt: p.fmt || 1, chars: String(p.body || '').length });
    }
    return { items: items.sort((a, b) => String(b.at).localeCompare(String(a.at))).slice(0, 30) };
  }
  /* ---------- 내 활동: 내가 쓴 글 · 댓글 단 글 · 다른 사람이 단 새 댓글 수 ----------
     본인에게만 돌려준다. 댓글 단 글의 목록과 "어디까지 읽었는지"는 user/{id}/ 아래 문서 하나에 두어 탈퇴할 때 함께 지워진다. */
  const actKey = (uid) => {
    if (!/^[\w-]{1,64}$/.test(String(uid))) throw fail(400, 'BAD_USER', '계정 정보를 확인할 수 없습니다');
    return `user/${uid}/community`;
  };
  const emptyAct = () => ({ commented: [], seen: {} });
  const loadAct = async (uid) => ({ ...emptyAct(), ...((await readJson(actKey(uid), null)) || {}) });
  async function updateAct(uid, fn) {
    return withLock(`cm:act:${uid}`, async () => {
      const a = await loadAct(uid);
      if (fn(a) === false) return;
      const keep = Object.entries(a.seen).sort((x, y) => String(y[1]).localeCompare(String(x[1]))).slice(0, ACT_MAX * 2);
      await writeJson(actKey(uid), { commented: a.commented.slice(0, ACT_MAX), seen: Object.fromEntries(keep) });
    });
  }
  /* 나에게 온 댓글: 내 글이면 남이 단 댓글 전부, 남의 글이면 내 댓글 묶음에서 내 첫 댓글 뒤에 달린 것 */
  function repliesTo(uid, ownPost, list) {
    const live = list.filter((c) => !c.del);
    if (ownPost) return live.filter((c) => c.uid !== uid);
    const from = new Map();
    for (const c of live) if (c.uid === uid) { const root = c.parent || c.id; if (!from.has(root)) from.set(root, c.at); }
    return live.filter((c) => c.uid !== uid && c.parent && from.has(c.parent) && String(c.at) > String(from.get(c.parent)));
  }
  /* 새 댓글을 알릴 사람: 글쓴이, 그리고 같은 댓글 묶음에 먼저 쓴 사람. 「내 글과 댓글」의 새 댓글 기준(repliesTo)과 같다 */
  function notifyList(by, post, c, list) {
    const ids = [post.uid, ...(c.parent ? list.filter((x) => !x.del && x.id !== c.id && (x.id === c.parent || x.parent === c.parent)).map((x) => x.uid) : [])];
    return [...new Set(ids)].filter((x) => x && x !== by);
  }
  async function markSeen(uid, ref, ownPost, list) {
    const last = repliesTo(uid, ownPost, list).reduce((m, c) => (String(c.at) > m ? String(c.at) : m), '');
    if (!last || String((await loadAct(uid)).seen[ref] || '') >= last) return;
    await updateAct(uid, (a) => { a.seen[ref] = last; });
  }
  async function activity(req) {
    const user = await currentUser(req);
    if (!user) throw fail(401, 'UNAUTHENTICATED', '로그인이 필요합니다');
    const act = await loadAct(user.id);
    const row = async (p, board, own) => {
      const list = p.cmt ? (await readJson(cmtKey(board, p.no), [])) || [] : [];
      const got = repliesTo(user.id, own, list), seen = String(act.seen[`${board}/${p.no}`] || '');
      const info = await boardInfo(board);
      return { board, no: p.no, title: p.title, at: p.at, head: p.head, cmt: p.cmt || 0, anon: own ? !!p.anon : undefined,
        replies: got.length, unread: got.filter((c) => String(c.at) > seen).length, lastReplyAt: got.length ? got[got.length - 1].at : null,
        gallery: info ? { id: info.id, kind: info.kind, ...(info.artist ? { artist: info.artist } : {}) } : null };
    };
    const posts = [];
    for (const x of (await mine(req)).items) {
      const p = (await loadBoard(x.board)).posts.find((y) => y.no === x.no && !y.del);
      if (p) posts.push(await row(p, x.board, true));
    }
    const commented = [];
    for (const x of act.commented) {
      if (commented.length >= 30) break;
      const p = (await loadBoard(x.board)).posts.find((y) => y.no === x.no && !y.del && !y.hidden);
      if (!p || p.uid === user.id) continue;
      if (!((await readJson(cmtKey(x.board, x.no), [])) || []).some((c) => !c.del && c.uid === user.id)) continue;
      commented.push(await row(p, x.board, false));
    }
    const order = (a, b) => Number(b.unread > 0) - Number(a.unread > 0) || String(b.lastReplyAt || b.at).localeCompare(String(a.lastReplyAt || a.at));
    return { posts: posts.sort(order), commented: commented.sort(order), unread: [...posts, ...commented].reduce((n, x) => n + x.unread, 0) };
  }
  /* 공개된 글의 본문만 읽는다(조회수는 올리지 않는다) */
  /* 내 글 하나를 통째로(본문·사진·태그·출처) 돌려준다. 새 글로 복사할 때 쓴다. 쓴 사람 본인만 받을 수 있고 조회수는 올리지 않는다. */
  async function mineOne(boardId, no, req) {
    const user = await currentUser(req);
    if (!user) throw fail(401, 'UNAUTHENTICATED', '로그인이 필요합니다');
    if (!(await boardInfo(boardId))) throw fail(404, 'NO_BOARD', '없는 게시판입니다');
    const p = (await loadBoard(boardId)).posts.find((x) => x.no === Number(no) && !x.del);
    if (!p || p.uid !== user.id) throw fail(404, 'NO_POST', '내 글에서 찾지 못했습니다');
    return { board: boardId, no: p.no, title: p.title, head: p.head || '', body: p.body || '', fmt: p.fmt || 1, tags: p.tags || [], series: p.series || '', meta: p.meta || {}, images: (p.images || []).map((x) => ({ src: `/api/community/img/${x.f}`, w: x.w, h: x.h })) };
  }

  async function peek(boardId, no) {
    if (!(await boardInfo(boardId))) return null;
    const p = (await loadBoard(boardId)).posts.find((x) => x.no === Number(no) && !x.del);
    return p ? { title: p.title, body: p.body } : null;
  }

  async function remove(boardId, no, req) {
    const user = await currentUser(req);
    if (!user) throw fail(401, 'UNAUTHENTICATED', '로그인이 필요합니다');
    const n = Number(no);
    let removed = null;
    await withLock(`cm:${boardId}`, async () => {
      const b = await loadBoard(boardId);
      const p = b.posts.find((x) => x.no === n && !x.del);
      if (!p) throw fail(404, 'NO_POST', '없는 글입니다');
      if (p.uid !== user.id) throw fail(403, 'FORBIDDEN', '본인 글만 삭제할 수 있습니다');
      p.del = true; p.delAt = nowIso();
      removed = { ...p };
      /* 지운 글의 본문·사진은 남기지 않는다(번호·작성자 자리만 남긴다) */
      p.title = ''; p.body = ''; p.images = [];
      await writeJson(boardKey(boardId), b);
    });
    const freed = await trackImages(`${boardId}:${n}`, removed.images || [], false);
    for (const f of freed) await unlink(path.join(imgDir, f)).catch(() => {});
    await touchIndex((idx) => {
      const s = idx.boards[boardId];
      if (s) s.posts = Math.max(0, s.posts - 1);
      syncRecent(idx, boardId, removed);
    });
    return { ok: true };
  }

  async function vote(boardId, no, req) {
    const user = await currentUser(req);
    if (!user) throw fail(401, 'UNAUTHENTICATED', '로그인이 필요합니다');
    const v = Number(req.body?.v) === -1 ? -1 : 1;
    const n = Number(no);
    let out = null;
    let snapshot = null;
    await withLock(`cm:${boardId}`, async () => {
      const b = await loadBoard(boardId);
      const p = b.posts.find((x) => x.no === n && !x.del);
      if (!p) throw fail(404, 'NO_POST', '없는 글입니다');
      const votes = (await readJson(voteKey(boardId), {})) || {};
      const mine = votes[n] || (votes[n] = {});
      /* 디시처럼 한 글에 한 번만. 이미 누른 쪽을 다시 누르면 취소 */
      if (mine[user.id] === v) delete mine[user.id];
      else if (mine[user.id]) throw fail(409, 'ALREADY_VOTED', '이미 반대쪽을 눌렀습니다. 먼저 취소해 주세요');
      else mine[user.id] = v;
      const vals = Object.values(mine);
      p.up = vals.filter((x) => x === 1).length;
      p.down = vals.filter((x) => x === -1).length;
      await writeJson(voteKey(boardId), votes);
      await writeJson(boardKey(boardId), b);
      out = { up: p.up, down: p.down, mine: mine[user.id] || 0, best: p.up >= BEST_MIN };
      snapshot = p;
    });
    await touchIndex((idx) => syncRecent(idx, boardId, snapshot));
    return out;
  }

  async function comments(boardId, no, req) {
    const user = await currentUser(req);
    const b = await loadBoard(boardId);
    const post = b.posts.find((p) => p.no === safeNo(no) && !p.del && !p.hidden);
    if (!post) throw fail(404, 'NO_POST', '없는 글입니다');
    const list = (await readJson(cmtKey(boardId, Number(no)), [])) || [];
    if (user) await markSeen(user.id, `${boardId}/${post.no}`, post.uid === user.id, list).catch(() => {});
    return { items: list.map((c) => publicCmt(c, user?.id)) };
  }

  async function addComment(boardId, no, req) {
    const user = await currentUser(req);
    if (!user) throw fail(401, 'UNAUTHENTICATED', '로그인이 필요합니다');
    const n = Number(no);
    const body = clean(req.body?.body, 400).trim();
    if (!body) throw fail(400, 'BODY_REQUIRED', '댓글을 입력해 주세요');
    const last = lastCmt.get(user.id) || 0;
    if (Date.now() - last < CMT_GAP_MS) throw fail(429, 'TOO_FAST', '댓글을 너무 빨리 쓰고 있습니다');
    const who = await authorOf(user, boardId, !!req.body?.anon);
    let snapshot = null;
    let created = null;
    let thread = [];
    await withLock(`cm:${boardId}`, async () => {
      const b = await loadBoard(boardId);
      const p = b.posts.find((x) => x.no === n && !x.del);
      if (!p) throw fail(404, 'NO_POST', '없는 글입니다');
      const list = (await readJson(cmtKey(boardId, n), [])) || [];
      const parent = req.body?.parent ? String(req.body.parent) : null;
      if (parent && !list.some((c) => c.id === parent && !c.parent)) throw fail(400, 'NO_PARENT', '답글을 달 댓글이 없습니다');
      created = { id: randomBytes(6).toString('hex'), parent, body, ...who, at: nowIso() };
      list.push(created);
      thread = list;
      p.cmt = list.filter((c) => !c.del).length;
      await writeJson(cmtKey(boardId, n), list);
      await writeJson(boardKey(boardId), b);
      snapshot = p;
    });
    lastCmt.set(user.id, Date.now());
    await touchIndex((idx) => syncRecent(idx, boardId, snapshot));
    /* 답글을 확인하러 돌아올 수 있게 남긴다. 실패해도 댓글 등록은 이미 끝났다 */
    const to = notifyList(user.id, snapshot, created, thread);
    if (to.length) { try { onReply({ board: boardId, no: n, title: snapshot.title, to }); } catch { /* 알림 실패는 댓글 등록에 영향이 없다 */ } }
    if (snapshot.uid !== user.id) await updateAct(user.id, (a) => { a.commented = [{ board: boardId, no: n }, ...a.commented.filter((x) => x.board !== boardId || x.no !== n)]; }).catch(() => {});
    return { item: publicCmt(created, user.id), count: snapshot.cmt };
  }

  async function removeComment(boardId, no, id, req) {
    const user = await currentUser(req);
    if (!user) throw fail(401, 'UNAUTHENTICATED', '로그인이 필요합니다');
    const n = Number(no);
    let snapshot = null;
    await withLock(`cm:${boardId}`, async () => {
      const b = await loadBoard(boardId);
      const p = b.posts.find((x) => x.no === n);
      const list = (await readJson(cmtKey(boardId, n), [])) || [];
      const c = list.find((x) => x.id === id && !x.del);
      if (!c) throw fail(404, 'NO_COMMENT', '없는 댓글입니다');
      if (c.uid !== user.id) throw fail(403, 'FORBIDDEN', '본인 댓글만 삭제할 수 있습니다');
      c.del = true;
      if (p) p.cmt = list.filter((x) => !x.del).length;
      await writeJson(cmtKey(boardId, n), list);
      if (p) await writeJson(boardKey(boardId), b);
      snapshot = p;
    });
    if (snapshot) await touchIndex((idx) => syncRecent(idx, boardId, snapshot));
    return { ok: true, count: snapshot?.cmt ?? 0 };
  }

  async function report(boardId, no, req) {
    const user = await currentUser(req);
    if (!user) throw fail(401, 'UNAUTHENTICATED', '로그인이 필요합니다');
    const reason = oneLine(req.body?.reason, 100);
    const n = safeNo(no);
    const b = await loadBoard(safeBoard(boardId));
    if (!b.posts.some((p) => p.no === n && !p.del)) throw fail(404, 'NO_POST', '없는 글입니다');
    const rc = reportCount.get(user.id);
    const cnt = rc && rc.day === new Date().toISOString().slice(0, 10) ? rc.n : 0;
    if (cnt >= REPORTS_PER_DAY) throw fail(429, 'TOO_MANY_REPORTS', '오늘은 더 신고할 수 없습니다');
    reportCount.set(user.id, { day: new Date().toISOString().slice(0, 10), n: cnt + 1 });
    if (reportCount.size > 20000) reportCount.clear();
    await withLock('cm:reports', async () => {
      const list = (await readJson('community/reports', [])) || [];
      if (!list.some((r) => r.board === boardId && r.no === Number(no) && r.uid === user.id)) {
        list.push({ board: boardId, no: Number(no), uid: user.id, reason, at: nowIso() });
        await writeJson('community/reports', list.slice(-5000));
      }
    });
    return { ok: true };
  }

  /* ---------- 허브(종합 커뮤니티) ---------- */
  /* 「test」「테스트」처럼 시험으로 남긴 글은 허브·홈의 새 글과 활동 수에서 뺀다. 글 자체와 게시판 목록은 그대로 둔다 */
  const isTrial = (r) => { const w = (s) => String(s || '').normalize('NFKC').toLowerCase().replace(/[\s.!~\d_-]/g, ''); const T = /^(test|testing|테스트|시험|テスト|asdf|qwer|ㅁㄴㅇㄹ|ㅂㅈㄷㄱ)*$/; return w(r.title) !== '' && T.test(w(r.title)) && T.test(w(r.excerpt)); };

  async function hub({ edition = 'kr' } = {}) {
    const idx = (await readJson('community/index', null)) || { boards: {}, recent: [] };
    const want = edition === 'kr' ? ['jp'] : edition === 'jp' ? ['kr'] : ['jp', 'kr'];
    const briefs = new Map();
    const brief = async (id) => {
      if (GENERAL_BOARDS.includes(id)) return { id, kind: 'general' };
      if (!briefs.has(id)) briefs.set(id, await artistBrief(id));
      const a = briefs.get(id);
      return a ? { id, kind: 'artist', artist: a } : null;
    };
    const inEdition = async (id) => {
      const b = await brief(id);
      return b && (b.kind === 'general' || want.includes(b.artist.origin));
    };
    const weekAgo = Date.now() - 7 * 864e5;
    const recent = [];
    const trial = new Map();
    for (const r of idx.recent) if (isTrial(r)) { const c = trial.get(r.board) || { all: 0, week: 0 }; c.all++; if (Date.parse(r.at) > weekAgo) c.week++; trial.set(r.board, c); }
    /* 시험 글을 뺀 글 수·이번 주 글 수·마지막 글 시각 */
    const tally = (id, s) => { const c = trial.get(id); if (!c) return { posts: s?.posts || 0, week: (s?.week || []).length, last: s?.last || null }; return { posts: Math.max(0, (s?.posts || 0) - c.all), week: Math.max(0, (s?.week || []).length - c.week), last: idx.recent.find((r) => r.board === id && !isTrial(r))?.at || null }; };
    for (const r of idx.recent) if (!isTrial(r) && await inEdition(r.board)) recent.push({ ...r, views: (r.views || 0) + pendingOf(r.board, r.no), gallery: await brief(r.board) });
    const best = recent.filter((r) => r.up >= BEST_MIN && Date.parse(r.at) > weekAgo).sort((a, b) => b.up - a.up || b.cmt - a.cmt).slice(0, 15);
    const ranked = [];
    for (const [id, s] of Object.entries(idx.boards)) {
      const n = tally(id, s);
      if (GENERAL_BOARDS.includes(id) || n.posts <= 0 || !(await inEdition(id))) continue;
      ranked.push({ ...(await brief(id)), ...n });
    }
    ranked.sort((a, b) => b.week - a.week || b.posts - a.posts);
    const general = GENERAL_BOARDS.map((id) => ({ id, kind: 'general', ...tally(id, idx.boards[id]) }));
    return { general, ranked: ranked.slice(0, 20), best, recent: recent.slice(0, 30), bestMin: BEST_MIN };
  }

  async function galleries({ edition = 'kr' } = {}) {
    const idx = (await readJson('community/index', null)) || { boards: {} };
    const list = await artistsFor(edition);
    return {
      items: list.map((a) => ({ id: a.id, artist: a, posts: idx.boards[a.id]?.posts || 0, week: (idx.boards[a.id]?.week || []).length, last: idx.boards[a.id]?.last || null }))
        .sort((a, b) => b.week - a.week || b.posts - a.posts || (b.artist.chartHits || 0) - (a.artist.chartHits || 0)),
    };
  }

  /* ================= 소셜 ================= */
  const socialKey = (kind, ref) => `${SOCIAL_KINDS[kind]}${createHash('sha1').update(`${kind}|${ref}`).digest('hex').slice(0, 15)}`;
  const tKey = (key) => `social/t-${key}`;
  const okKey = (k) => /^[crtf][a-f0-9]{15}$/.test(String(k || ''));
  const normRef = (kind, ref) => {
    const r = String(ref || '').trim().slice(0, 500);
    if (!r) return null;
    if (kind === 'concert') { try { const u = new URL(r); if (!/^https?:$/.test(u.protocol) || u.username || u.password || u.port) return null; } catch { return null; } }
    return kind === 'track' ? r.toLowerCase().replace(/\s+/g, ' ') : r;
  };
  function cleanSnap(kind, snap, ref = '') {
    const out = {};
    for (const f of SNAP_FIELDS[kind] || []) {
      const v = snap?.[f];
      if (v == null) continue;
      if (typeof v === 'boolean' || typeof v === 'number') { out[f] = v; continue; }
      if (typeof v !== 'string') continue;
      const s = oneLine(v, 300);
      if (/^(poster|url|artwork|preview|appleUrl|image)$/.test(f)) { const ok = safeSnapUrl(f, s); if (ok) out[f] = ok; continue; }
      out[f] = s;
    }
    if (kind === 'concert') {
      /* 공연 공유 스냅샷의 예매 링크는 항상 ref 다. 예매처 이름은 ref 의 실제 주소에서 정한다 — 화면이 보낸 이름을 믿지 않는다 */
      delete out.url; delete out.id; delete out.providerLabel;
      const prov = ticketProviderOf(ref);
      if (prov) out.provider = prov; else { delete out.provider; delete out.fcOnly; delete out.fcFirst; delete out.isPublic; delete out.overseasOk; delete out.noJpPhone; }
    }
    if (kind === 'release') delete out.id;
    return out;
  }
  async function ensureTarget(kind, ref, snap) {
    if (!Object.hasOwn(SOCIAL_KINDS, kind)) throw fail(400, 'BAD_KIND', '알 수 없는 대상입니다');
    const r = normRef(kind, ref);
    if (!r) throw fail(400, 'BAD_REF', '대상 식별자가 올바르지 않습니다');
    const key = socialKey(kind, r);
    await withLock(`so:${key}`, async () => {
      const t = await readJson(tKey(key), null);
      const s = cleanSnap(kind, snap, r);
      if (!t) {
        if (!s.title) throw fail(400, 'SNAP_REQUIRED', '대상 정보가 필요합니다');
        await writeJson(tKey(key), { key, kind, ref: r, snap: s, verified: kind !== 'concert' || !!ticketProviderOf(r), at: nowIso(), likes: [], comments: [] });
      } else {
        /* 처음 저장한 값은 덮어쓰지 않는다. 빠진 칸만 채운다 */
        let changed = false;
        for (const [k, v] of Object.entries(s)) if (t.snap[k] == null) { t.snap[k] = v; changed = true; }
        if (changed) await writeJson(tKey(key), t);
      }
    });
    return key;
  }
  async function socialIndex(fn) {
    return withLock('so:index', async () => {
      const idx = (await readJson('social/index', null)) || {};
      fn(idx);
      await writeJson('social/index', idx);
    });
  }
  async function lookup(items, req) {
    const user = await currentUser(req);
    const idx = (await readJson('social/index', null)) || {};
    const out = [];
    for (const it of (Array.isArray(items) ? items : []).slice(0, 120)) {
      const r = Object.hasOwn(SOCIAL_KINDS, it?.kind) ? normRef(it.kind, it.ref) : null;
      if (!r) { out.push(null); continue; }
      const key = socialKey(it.kind, r);
      const s = idx[key];
      let liked = false;
      if (user && s?.likes) liked = ((await readJson(tKey(key), null))?.likes || []).includes(user.id);
      out.push({ key, likes: s?.likes || 0, cmt: s?.cmt || 0, liked });
    }
    return { items: out };
  }
  async function target(key, req) {
    if (!okKey(key)) throw fail(404, 'NO_TARGET', '없는 항목입니다');
    const t = await readJson(tKey(key), null);
    if (!t) throw fail(404, 'NO_TARGET', '없는 항목입니다');
    const user = await currentUser(req);
    const snap = t.kind === 'concert' ? cleanSnap('concert', t.snap, t.ref) : t.snap; // 예전에 저장된 스냅샷도 같은 규칙으로 걸러서 내보낸다
    if (t.kind === 'track') { for (const f of ['appleUrl', 'preview']) if (snap[f] && !safeSnapUrl(f, snap[f])) delete snap[f]; }
    return { key, kind: t.kind, ref: t.ref, snap, verified: t.kind !== 'concert' || !!ticketProviderOf(t.ref), likes: t.likes.length, liked: !!user && t.likes.includes(user.id), cmt: t.comments.filter((c) => !c.del).length };
  }
  async function like(req) {
    const user = await currentUser(req);
    if (!user) throw fail(401, 'UNAUTHENTICATED', '로그인이 필요합니다');
    /* 좋아요는 분당 30번까지(누르고 바로 취소하는 정상 동작은 허용) */
    const win = (lastLike.get(user.id) || []).filter((t) => Date.now() - t < 60_000);
    if (win.length >= LIKES_PER_MINUTE) throw fail(429, 'TOO_FAST', '너무 빨리 누르고 있습니다');
    win.push(Date.now()); lastLike.set(user.id, win);
    if (lastLike.size > 20000) lastLike.clear();
    const { kind, ref, snap } = req.body || {};
    const key = await ensureTarget(kind, ref, snap);
    let out = null;
    let title = '';
    await withLock(`so:${key}`, async () => {
      const t = await readJson(tKey(key), null);
      const i = t.likes.indexOf(user.id);
      if (i >= 0) t.likes.splice(i, 1); else t.likes.push(user.id);
      await writeJson(tKey(key), t);
      out = { key, likes: t.likes.length, liked: i < 0 };
      title = t.snap.title;
    });
    await socialIndex((idx) => { const s = idx[key] || (idx[key] = { kind, cmt: 0 }); s.likes = out.likes; s.title = title; s.at = nowIso(); });
    /* 내 좋아요 목록(마이페이지) */
    await withLock(`user:${user.id}:social`, async () => {
      const k = `user/${user.id}/social-likes`;
      const list = (await readJson(k, [])) || [];
      const j = list.findIndex((x) => x.key === key);
      if (out.liked && j < 0) list.unshift({ key, kind, at: nowIso() });
      if (!out.liked && j >= 0) list.splice(j, 1);
      await writeJson(k, list.slice(0, 500));
    });
    return out;
  }
  async function targetComments(key, req) {
    if (!okKey(key)) return { items: [] };
    const user = await currentUser(req);
    const t = await readJson(tKey(key), null);
    return { items: (t?.comments || []).map((c) => publicCmt(c, user?.id)) };
  }
  async function comment(req) {
    const user = await currentUser(req);
    if (!user) throw fail(401, 'UNAUTHENTICATED', '로그인이 필요합니다');
    const { kind, ref, snap, body: raw, parent: par } = req.body || {};
    const body = clean(raw, 400).trim();
    if (!body) throw fail(400, 'BODY_REQUIRED', '댓글을 입력해 주세요');
    const last = lastCmt.get(user.id) || 0;
    if (Date.now() - last < CMT_GAP_MS) throw fail(429, 'TOO_FAST', '댓글을 너무 빨리 쓰고 있습니다');
    const key = await ensureTarget(kind, ref, snap);
    let created = null;
    let count = 0;
    let title = '';
    await withLock(`so:${key}`, async () => {
      const t = await readJson(tKey(key), null);
      const parent = par ? String(par) : null;
      if (parent && !t.comments.some((c) => c.id === parent && !c.parent)) throw fail(400, 'NO_PARENT', '답글을 달 댓글이 없습니다');
      created = { id: randomBytes(6).toString('hex'), parent, body, uid: user.id, nick: publicNick(user), anon: false, at: nowIso() };
      t.comments.push(created);
      count = t.comments.filter((c) => !c.del).length;
      title = t.snap.title;
      await writeJson(tKey(key), t);
    });
    lastCmt.set(user.id, Date.now());
    await socialIndex((idx) => { const s = idx[key] || (idx[key] = { kind, likes: 0 }); s.cmt = count; s.title = title; s.at = nowIso(); });
    return { key, item: publicCmt(created, user.id), count };
  }
  async function removeTargetComment(key, id, req) {
    const user = await currentUser(req);
    if (!user) throw fail(401, 'UNAUTHENTICATED', '로그인이 필요합니다');
    if (!okKey(key)) throw fail(404, 'NO_TARGET', '없는 항목입니다');
    let count = 0;
    await withLock(`so:${key}`, async () => {
      const t = await readJson(tKey(key), null);
      const c = t?.comments.find((x) => x.id === id && !x.del);
      if (!c) throw fail(404, 'NO_COMMENT', '없는 댓글입니다');
      if (c.uid !== user.id) throw fail(403, 'FORBIDDEN', '본인 댓글만 삭제할 수 있습니다');
      c.del = true;
      count = t.comments.filter((x) => !x.del).length;
      await writeJson(tKey(key), t);
    });
    await socialIndex((idx) => { if (idx[key]) idx[key].cmt = count; });
    return { ok: true, count };
  }
  async function myLikes(req) {
    const user = await currentUser(req);
    if (!user) throw fail(401, 'UNAUTHENTICATED', '로그인이 필요합니다');
    const list = (await readJson(`user/${user.id}/social-likes`, [])) || [];
    const out = [];
    for (const x of list.slice(0, 60)) {
      const t = await readJson(tKey(x.key), null);
      if (t) out.push({ key: x.key, kind: t.kind, ref: t.ref, snap: t.snap, likes: t.likes.length, at: x.at });
    }
    return { items: out };
  }

  /* ---------- 탈퇴: 좋아요·추천에서 계정 id 를 지운다(글·댓글 내용은 탈퇴 안내대로 남는다) ---------- */
  async function purgeUser(uid) {
    if (!uid) return { likes: 0, votes: 0 };
    let likes = 0, votes = 0;
    const sidx = (await readJson('social/index', null)) || {};
    for (const key of Object.keys(sidx)) {
      if (!okKey(key)) continue;
      let count = null;
      await withLock(`so:${key}`, async () => {
        const t = await readJson(tKey(key), null);
        if (!t?.likes?.includes(uid)) return;
        t.likes = t.likes.filter((x) => x !== uid);
        likes++; count = t.likes.length;
        await writeJson(tKey(key), t);
      });
      if (count != null) await socialIndex((idx) => { if (idx[key]) idx[key].likes = count; });
    }
    const cidx = (await readJson('community/index', null)) || { boards: {} };
    for (const bid of new Set([...GENERAL_BOARDS, ...Object.keys(cidx.boards || {})])) {
      if (!BOARD_RE.test(bid)) continue;
      await withLock(`cm:${bid}`, async () => {
        const all = (await readJson(voteKey(bid), null)) || null;
        if (!all) return;
        const b = await loadBoard(bid);
        let changed = false;
        for (const [no, m] of Object.entries(all)) {
          if (!m || !Object.hasOwn(m, uid)) continue;
          delete m[uid]; votes++; changed = true;
          const p = b.posts.find((x) => x.no === Number(no));
          if (p) { const vals = Object.values(m); p.up = vals.filter((x) => x === 1).length; p.down = vals.filter((x) => x === -1).length; }
        }
        if (changed) { await writeJson(voteKey(bid), all); await writeJson(boardKey(bid), b); }
      });
    }
    await writeJson(`user/${uid}/social-likes`, []).catch(() => {});
    return { likes, votes };
  }

  /* ---------- 라우트 ---------- */
  function register(app) {
    const wrap = (fn) => async (req, res) => {
      try {
        if (req.params.board != null) safeBoard(req.params.board);
        if (req.params.no != null) safeNo(req.params.no);
        const run = async () => res.json(await fn(req));
        // Serialize writes per user so concurrent requests cannot bypass the posting gap.
        if (['POST', 'DELETE'].includes(req.method)) {
          const user = await currentUser(req);
          if (!user && req.path !== '/api/social/lookup') throw fail(401, 'UNAUTHENTICATED', '로그인이 필요합니다');
          if (user) return await withLock('community:writer:' + user.id, run);
        }
        await run();
      }
      catch (e) {
        if (!e.status) console.error('[community]', e);
        res.status(e.status || 500).json({ error: e.status ? e.message : '서버 오류', code: e.status ? (e.code || 'INVALID_INPUT') : 'INTERNAL' });
      }
    };
    const ed = (v) => (['kr', 'jp', 'all'].includes(v) ? v : 'kr');
    app.get('/api/community/hub', wrap((req) => hub({ edition: ed(req.query.edition) })));
    app.get('/api/community/mine', wrap((req) => mine(req)));
    app.get('/api/community/activity', wrap((req) => activity(req)));
    app.get('/api/community/mine/:board/:no', wrap((req) => mineOne(req.params.board, req.params.no, req)));
    app.get('/api/community/galleries', wrap((req) => galleries({ edition: ed(req.query.edition) })));
    app.get('/api/community/b/:board', wrap((req) => list(req.params.board, { page: req.query.page, head: String(req.query.head || ''), mode: String(req.query.mode || 'all'), q: String(req.query.q || ''), field: String(req.query.field || 'all') })));
    const tap = (kind, fn) => async (req) => { const r = await fn(req); try { onActivity({ key: `${kind}:${req.params.board}`, board: req.params.board, kind }); } catch { /* 알림 실패는 무시 */ } return r; };
    app.post('/api/community/b/:board', wrap(tap('post', (req) => write(req.params.board, req))));
    app.get('/api/community/b/:board/:no', wrap((req) => view(req.params.board, req.params.no, req)));
    app.put('/api/community/b/:board/:no', wrap((req) => edit(req.params.board, req.params.no, req)));
    app.delete('/api/community/b/:board/:no', wrap((req) => remove(req.params.board, req.params.no, req)));
    app.post('/api/community/b/:board/:no/vote', wrap((req) => vote(req.params.board, req.params.no, req)));
    app.post('/api/community/b/:board/:no/report', wrap((req) => report(req.params.board, req.params.no, req)));
    app.get('/api/community/b/:board/:no/comments', wrap((req) => comments(req.params.board, req.params.no, req)));
    app.post('/api/community/b/:board/:no/comments', wrap(tap('comment', (req) => addComment(req.params.board, req.params.no, req))));
    app.delete('/api/community/b/:board/:no/comments/:id', wrap((req) => removeComment(req.params.board, req.params.no, req.params.id, req)));
    app.get('/api/community/img/:f', async (req, res) => {
      const f = String(req.params.f || '');
      if (!IMG_RE.test(f)) return res.status(404).end();
      try {
        const buf = await readFile(path.join(imgDir, f));
        const ext = f.split('.').pop();
        res.set('Content-Type', ext === 'jpg' ? 'image/jpeg' : `image/${ext}`);
        res.set('Cache-Control', 'public, max-age=31536000, immutable');
        res.set('X-Content-Type-Options', 'nosniff');
        res.send(buf);
      } catch { res.status(404).end(); }
    });

    app.post('/api/social/lookup', wrap((req) => lookup(req.body?.items, req)));
    app.post('/api/social/target', wrap(async (req) => {
      if (!(await currentUser(req))) throw fail(401, 'UNAUTHENTICATED', '로그인이 필요합니다');
      return { key: await ensureTarget(req.body?.kind, req.body?.ref, req.body?.snap) };
    }));
    app.get('/api/social/t/:key', wrap((req) => target(req.params.key, req)));
    app.get('/api/social/t/:key/comments', wrap((req) => targetComments(req.params.key, req)));
    app.delete('/api/social/t/:key/comments/:id', wrap((req) => removeTargetComment(req.params.key, req.params.id, req)));
    app.post('/api/social/like', wrap((req) => like(req)));
    app.post('/api/social/comment', wrap((req) => comment(req)));
    app.get('/api/social/mine', wrap((req) => myLikes(req)));
  }

  return { register, hub, galleries, list, view, write, edit, mine, mineOne, activity, peek, remove, vote, comments, addComment, removeComment, report, lookup, like, comment, target, socialKey, purgeUser, flushViews };
}
