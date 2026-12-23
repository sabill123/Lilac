/* 내 팀 소식 — 팔로우한 팀에서 지난 방문 뒤 바뀐 것과 곧 닫히는 접수.
 * 비교 기준은 이 기기에 저장한다(계정마다 따로). 이번에 읽지 못했거나 낡은 정보는 비교하지 않고 이전 기준을 그대로 둔다:
 * 못 읽은 것을 「사라졌다」로, 다시 읽힌 것을 「새로 생겼다」로 잘못 알리지 않기 위해서다. */
import { api } from '../../api';
import { state } from '../state';
import { esc, money, ticketNow, ticketTimeReady, icon } from '../ui';
import { fmt, l } from './common';
import { addButton } from './agenda';

export interface ClubRow { artistId: string; artist: string; found?: boolean; name?: string | null; overseas?: string; fees?: { annual?: number | null; monthly?: number | null; joinFee?: number | null; free?: boolean } | null; cache?: { state?: string; lastError?: string | null } | null; open?: { label: string; start?: string | null; end: string | null }[] }
export interface ShowRow { id: string; artistId?: string | null; title: string; startDate?: string | null; unconfirmed?: boolean; trade?: boolean }
interface Snap { fee?: string; ovs?: string; wins?: string[]; shows?: string[] }
export interface Change { id: string; at: string; artistId: string; name: string; kind: 'show' | 'window' | 'fee' | 'ovs'; text: string; route: string }
export interface Book { v: 1; seenAt: string | null; snaps: Record<string, Snap>; log: Change[] }
export const emptyBook = (): Book => ({ v: 1, seenAt: null, snaps: {}, log: [] });

const feeKey = (f?: ClubRow['fees']) => (!f ? '' : f.free ? 'free' : [f.annual ? `y${f.annual}` : '', f.monthly ? `m${f.monthly}` : ''].filter(Boolean).join('|'));
const feeText = (k: string) => k === 'free' ? l('무료', '無料') : k.split('|').map((x) => `${x[0] === 'y' ? l('연회비', '年会費') : l('월회비', '月会費')} ${money(Number(x.slice(1)), 'JPY')}`).join(' · ');
const winKey = (w: { label: string; start?: string | null; end: string | null }) => `${w.label}|${w.start || ''}|${w.end || ''}`;
/* 투어 묶음의 id는 가장 이른 날짜의 것이라 그 날짜가 지나면 바뀐다. 공연명도 같이 기억해 이미 본 투어를 새 공연으로 알리지 않는다 */
const showKeys = (c: ShowRow) => [c.id, `t:${c.title.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')}`];
const enc = encodeURIComponent;

/** 순수 함수: 이전 기준 + 이번에 읽은 값 → 새 기준과 바뀐 점. clubs·shows 가 null 이면 이번에 읽지 못한 것 */
export function compare(book: Book, follows: { artistId: string; name: string }[], clubs: ClubRow[] | null, shows: ShowRow[] | null, at: string): Book {
  const snaps: Record<string, Snap> = {};
  const log: Change[] = [];
  for (const f of follows) {
    const prev = book.snaps[f.artistId] || {};
    const next: Snap = { ...prev };
    const push = (kind: Change['kind'], key: string, text: string, route: string) => log.push({ id: `${f.artistId}:${kind}:${key}`, at, artistId: f.artistId, name: f.name, kind, text, route });
    const club = clubs?.find((c) => c.artistId === f.artistId && c.found);
    const fresh = club && !club.cache?.lastError && club.cache?.state !== 'stale' && club.cache?.state !== 'pending';
    if (club && fresh) {
      const fee = feeKey(club.fees);
      if (fee) { if (prev.fee && prev.fee !== fee) push('fee', fee, `${feeText(prev.fee)} → ${feeText(fee)}`, `#/fanclub/${enc(f.artistId)}`); next.fee = fee; }
      const ovs = club.overseas;
      if (ovs === 'yes' || ovs === 'no') { if (prev.ovs && prev.ovs !== ovs) push('ovs', ovs, ovs === 'yes' ? l('해외 거주자 가입 안내가 생겼습니다', '海外在住者の入会案内が追加されました') : l('일본 거주자만 가입하는 것으로 안내가 바뀌었습니다', '日本在住者のみの案内に変わりました'), `#/fanclub/${enc(f.artistId)}`); next.ovs = ovs; }
      const wins = (club.open || []).map(winKey);
      if (prev.wins) for (const w of club.open || []) if (!prev.wins.includes(winKey(w))) push('window', winKey(w), w.label, `#/fanclub/${enc(f.artistId)}`);
      next.wins = [...new Set([...wins, ...(prev.wins || [])])].slice(0, 80);
    }
    if (shows) {
      const rows = shows.filter((c) => c.artistId === f.artistId && !c.unconfirmed && !c.trade);
      if (prev.shows) for (const c of rows) if (!showKeys(c).some((k) => prev.shows!.includes(k))) push('show', c.id, c.title, `#/concert/${enc(c.id)}`);
      next.shows = [...new Set([...rows.flatMap(showKeys), ...(prev.shows || [])])].slice(0, 300);
    }
    snaps[f.artistId] = next;
  }
  const known = new Set(follows.map((f) => f.artistId));
  const old = book.log.filter((x) => known.has(x.artistId) && Date.parse(at) - Date.parse(x.at) < 30 * 864e5);
  const ids = new Set(old.map((x) => x.id));
  return { v: 1, seenAt: at, snaps, log: [...log.filter((x) => !ids.has(x.id)), ...old].slice(0, 40) };
}

/** 한 달 안에 열리거나 닫히는 접수. 신선한 정보에서만 */
export function deadlines(follows: { artistId: string; name: string }[], clubs: ClubRow[], now: number) {
  const out: { artistId: string; name: string; label: string; kind: 'start' | 'end'; at: string }[] = [];
  for (const f of follows) {
    const club = clubs.find((c) => c.artistId === f.artistId && c.found);
    if (!club || club.cache?.lastError || club.cache?.state === 'stale') continue;
    for (const w of club.open || []) {
      const s = Date.parse(w.start || ''), e = Date.parse(w.end || '');
      const kind = s > now ? 'start' : 'end', t = kind === 'start' ? s : e;
      if (Number.isFinite(t) && t > now && t - now < 30 * 864e5) out.push({ artistId: f.artistId, name: f.name, label: w.label, kind, at: new Date(t).toISOString() });
    }
  }
  return out.sort((a, b) => a.at.localeCompare(b.at));
}

const key = () => `lilac.digest.v1.${state.me?.id || 'guest'}`;
function readBook(k: string): Book { try { const b = JSON.parse(localStorage.getItem(k) || 'null'); return b?.v === 1 && b.snaps && Array.isArray(b.log) ? b : emptyBook(); } catch { return emptyBook(); } }

const KIND = { show: ['새 공연', '新しい公演'], window: ['새 접수', '新しい受付'], fee: ['회비 변경', '会費変更'], ovs: ['가입 조건 변경', '入会条件変更'] } as const;
/** root 안의 [data-digest] 자리를 채운다. limit 은 홈에서 짧게 보여 줄 때 */
export async function drawDigest(root: HTMLElement, alive: () => boolean, { limit = 0 } = {}) {
  const box = root.querySelector<HTMLElement>('[data-digest]');
  if (!box) return;
  const follows = state.follows.filter((f) => !f.artistId.startsWith('name:'));
  if (!follows.length) { box.hidden = true; return; }
  const k = key();
  const [clubs, shows] = await Promise.all([
    api('/api/live/fanclub-list?edition=all').then((r) => (Array.isArray(r?.items) ? r.items as ClubRow[] : null)).catch(() => null),
    api('/api/live/concerts?edition=all&scope=all&origin=all').then((r) => (r?.items?.length ? r.items as ShowRow[] : null)).catch(() => null),
    ticketTimeReady(),
  ]);
  if (!alive() || !box.isConnected || k !== key()) return;
  box.hidden = false;
  const head = `<div class="sec-head"><h2>${l('내 팀 소식', 'フォロー中のチーム')}</h2>${limit ? `<a class="more" href="#/my">${l('MY에서 보기', 'マイページ')}${icon('i-chev-r', 'ic xs')}</a>` : ''}</div>`;
  if (!clubs && !shows) { box.innerHTML = `${head}<p class="dg-note">${l('소식을 불러오지 못했습니다. 잠시 뒤 새로고침하세요.', '取得できませんでした。しばらくして再読み込みしてください。')}</p>`; return; }
  const before = readBook(k);
  const book = compare(before, follows, clubs, shows, new Date().toISOString());
  try { localStorage.setItem(k, JSON.stringify(book)); } catch { /* 저장하지 못하면 다음에도 처음 보는 것으로 다룬다 */ }
  const now = ticketNow();
  const soon = now === null || !clubs ? [] : deadlines(follows, clubs, now);
  const log = limit ? book.log.slice(0, limit) : book.log;
  const near = limit ? soon.slice(0, limit) : soon;
  const day = (iso: string) => fmt(iso);
  box.innerHTML = head
    + (near.length ? `<h3>${l('곧 열리거나 닫히는 접수', 'まもなく開始・締切の受付')}</h3><ul class="dg-list">${near.map((x) => { const add = addButton(`${x.name} ${x.label}`, x.kind, x.at, `#/fanclub/${enc(x.artistId)}`); return `<li><a href="#/fanclub/${enc(x.artistId)}"><b>${esc(x.name)}</b><span>${esc(x.label)}</span></a><div>${add || `<time>${x.kind === 'start' ? l('접수 시작', '受付開始') : l('접수 마감', '受付締切')} ${esc(day(x.at))}</time>`}</div></li>`; }).join('')}</ul>` : '')
    + (log.length ? `<h3>${l('바뀐 점', '変更点')}</h3><ul class="dg-list">${log.map((x) => `<li><a href="${esc(x.route)}"><b>${esc(x.name)}</b><span>${esc(x.text)}</span></a><div><em>${l(KIND[x.kind][0], KIND[x.kind][1])}</em><time>${esc(day(x.at))} ${l('발견', '確認')}</time></div></li>`).join('')}</ul>` : '')
    + `<p class="dg-note">${before.seenAt ? (log.length ? '' : l('지난 방문 뒤 바뀐 점이 없습니다. ', '前回から変更はありません。')) : l('지금부터 회비·접수·공연이 바뀌면 여기에 표시합니다. ', '会費・受付・公演に変更があればここに表示します。')}${l(`팔로우한 ${follows.length}팀`, `フォロー中 ${follows.length}組`)}${before.seenAt ? ` · ${l('지난 확인', '前回の確認')} ${esc(day(before.seenAt))}` : ''}${!clubs ? ` · ${l('팬클럽 정보는 이번에 확인하지 못했습니다', 'ファンクラブ情報は今回確認できませんでした')}` : !shows ? ` · ${l('공연 정보는 이번에 확인하지 못했습니다', '公演情報は今回確認できませんでした')}` : ''}</p>`;
}
