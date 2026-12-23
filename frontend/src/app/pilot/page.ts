import {guide} from '../membership/guides';
import {picture} from '../membership/desk';
import { esc, ticketNow, toast } from '../ui';
import { sharedServerClock } from '../server-clock';
import { assess, phase } from './rules';
import type { Notice, Round, Answers } from './rules';
import { notices, source, route, l, tr, ext, fmt, version, check, verified, directory } from './common';
import type { Proof } from './common';
import { entry, addEvents, failed } from './agenda';
import type { Kind, Entry } from './calendar';
import { labels } from './calendar';
const words: Record<string, string[]> = {
  blocked: ['신청 불가', '申込不可'],
  conditional: ['조건부 가능', '条件付き'],
  unknown: ['확인 필요', '要確認'],
  closed: ['접수 종료', '受付終了'],
  eligible: ['신청 가능 · 확인 항목 기준', '申込可能・確認項目の範囲'],
  upcoming: ['접수 예정', '受付予定'],
  open: ['접수 기간', '受付期間内'],
  region: ['일본 외 거주자 전용', '日本国外在住者対象'],
  phone: ['일본 번호 필요', '日本の携帯番号が必要'],
  guest: ['동행인 회원 필요', '同行者も会員限定'],
  plan: ['월간 또는 연간 회원 필요', '月会員または年会員が必要'],
  premium: ['연간 premium 회원 필요', '年会員 premium 限定'],
  card: ['신용카드 필요', 'クレジットカードが必要'],
  app: ['앱과 SMS 수신 기기 필요', 'アプリとSMS対応端末が必要'],
  age: ['전원 만 6세 이상', '全員が満6歳以上'],
  count: ['신청 매수 확인', '枚数を確認'],
};
const proofWords: Record<string, string[]> = {
  tokyo: ['접수 공지', '受付案内'],
  tour: ['공연 유의사항', '公演注意事項'],
  input: ['입력 방법', '記入方法'],
  fees: ['회비 FAQ', '会費FAQ'],
  vaentry:['공식 입회 요금','公式入会料金'],
  mga: ['가입 요금', '入会料金'],
  shadow: ['동행인·입장', '同行者・入場'],
  mgtour: ['공연 일정', '日程'],
  melon: ['글로벌 판매 공지', 'グローバル販売案内'],
};
function select(key: string, title: string, choices: Record<string, string>) {
  return `<label>${title}<select required name="${key}"><option value="">${l('선택', '選択')}</option>${Object.entries(
    choices,
  )
    .map(([k, v]) => `<option value="${k}">${v}</option>`)
    .join('')}</select></label>`;
}
function form(n: Notice) {
  const yn = { yes: l('예', 'はい'), no: l('아니요', 'いいえ') };
  return `<form class="pl-form"><h2>${l('내 조건으로 비교', '条件を比較')}</h2><div class="pl-inputs">
  ${select('region', l('거주지', '居住地'), { kr: l('한국', '韓国'), jp: l('일본', '日本'), other: l('그 외', 'その他') })}
  ${select('plan', l('현재 회원 등급', '会員コース'), { none: l('미가입', '未入会'), month: 'VAWS · ' + l('월간', '月会員'), year: 'VAWS premium · ' + l('연간', '年会員') })}
  ${select('count', l('본인 포함 인원', '本人を含む人数'), { '1': '1', '2': '2', '3': '3', '4': '4', '5': '5+' })}
  ${n.rounds.some((r) => r.companion) ? select('guest', l('동행인 전원 회원', '同行者全員が会員'), yn) : ''}
  ${select('phone', l('일본 휴대전화 번호 보유', '日本の携帯番号あり'), yn)}
  ${select('card', l('신용카드 사용 가능', 'クレジットカード利用可'), yn)}
  ${select('app', l('앱 설치·SMS 수신 가능', 'アプリとSMSが利用可能'), yn)}
  ${select('age', l('공연일 전원 만 6세 이상', '公演当日全員満6歳以上'), yn)}
  </div><button class="btn btn-solid">${l('응모 조건 확인', '申込条件を確認')}</button><small>${l('선택값은 전송하거나 저장하지 않습니다.', '選択内容は送信・保存されません。')}</small></form>`;
}
function events(n: Notice, r: Round, show: string): Entry[] {
  const list: Entry[] = [];
  function add(kind: Kind, at?: string) {
    if (!at) return;
    const title = n.name + ' · ' + r.name + ' · ' + fmt(show).slice(0, 10);
    list.push({
      ...entry(title, kind, at, route(n), [n.slug, r.key, show, kind].join(':')),
      version: version(n),
    });
  }
  add('start', r.open);
  add('end', r.end);
  add('result', r.result);
  add('pay', r.payEnd || r.result);
  if (n.deliveryDays) {
    const d = new Date(Date.parse(show) - n.deliveryDays * 86400000);
    d.setUTCHours(9, 0, 0, 0);
    add('ticket', d.toISOString());
  }
  add('show', show);
  return list;
}
export function conversation(n: Notice, r: Round) {
  const board = '#/community/' + encodeURIComponent(n.artist),
    tag = `${n.slug}:${r.key}`;
  return `<div class="pl-tools"><a href="${board}?q=${encodeURIComponent(tag)}">${l('팬 경험·질문', '体験談・質問')}</a>${['review', 'ask', 'fix'].map((kind, i) => `<a href="${board}/write?notice=${tag}&kind=${kind}">${[l('후기 쓰기', '体験を書く'), l('질문하기', '質問する'), l('정보 정정 제보', '訂正を投稿')][i]}</a>`).join('')}</div>`;
}
function card(n: Notice, r: Round, a: Answers | null, now: number | null, ok: boolean, show: string) {
  const when = phase(r, now),
    closed = when === 'closed';
  const test = a ? assess(r, a, now, ok) : null;
  const status = closed ? 'closed' : !ok ? 'unknown' : test?.status || when;
  const details = r.archive
    ? ''
    : `<p>${r.annual ? l('연간 premium 전용', '年会員 premium 限定') : l('월간 VAWS 또는 연간 premium', '月会員 VAWS または年会員 premium')} · ${l('동행인 비회원 가능', '同行者は非会員可')}</p><p>${l('일본 번호 불필요 · 신용카드만 · 회차당 최대', '日本の携帯番号不要・カード決済のみ・各公演最大')} ${r.max}${l('매', '枚')}</p>`;
  const active = ok && when === 'open';
  return `<article class="pl-round"><div class="pl-line"><h3>${esc(r.name)}${!closed && when === 'upcoming' && status !== 'upcoming' ? ' · ' + tr(words.upcoming) : ''}</h3><strong data-verdict="${status}">${tr(words[status])}</strong></div>${test && ok && !closed && test.reasons.length ? `<p class="pl-reason">${test.reasons.map((x) => tr(words[x])).join(' · ')}</p>` : ''}
  <dl><div><dt>${l('접수', '受付')}</dt><dd>${fmt(r.open)} ~ ${fmt(r.end)}</dd></div>${r.result ? `<div><dt>${r.payEnd ? l('당락 발표', '当落発表') : l('당락·결제', '当落・決済')}</dt><dd>${fmt(r.result)}</dd></div>` : ''}${r.payEnd ? `<div><dt>${l('입금 마감', '入金期限')}</dt><dd>${fmt(r.payEnd)}</dd></div>` : ''}</dl>${details}
  ${
    !closed && ok
      ? `<div class="pl-tools"><button class="btn btn-solid" data-save-round="${r.key}">${l('MY에 일정 저장', '予定を保存')}</button>${active ? ext(r.apply, l('해외 접수 원문', '海外受付の原文'), 'btn btn-line') : ''}</div><details><summary>${l('저장될 일정', '保存する予定')}</summary>${events(
          n,
          r,
          show,
        )
          .filter((x) => Date.parse(x.at) > now!)
          .map((x) => `<p>${tr(labels[x.kind])} · ${fmt(x.at)}</p>`)
          .join('')}</details>`
      : ''
  }${conversation(n, r)}</article>`;
}
export async function renderPlan(root: HTMLElement, alive: () => boolean, slug?: string) {
  const n = notices.find((x) => x.slug === slug);
  if (!n) {
    root.innerHTML = directory().replace('<h2>', '<h1>').replace('</h2>', '</h1>');
    return;
  }
  const archived = n.rounds.every((r) => 'archive' in r && r.archive);
  let proof: Proof | null = null,
    a: Answers | null = null,
    show = n.shows[0] || '';
  document.title = n.name + ' · ' + tr(n.city) + ' | Lilac';
  root.innerHTML = `<div class="plan-page" translate="no"><header class="me-marquee" data-band="${esc(n.artist)}">${picture(guide(n.artist)?.photo)}<div><a href="#/concerts">${l('공연·티켓', '公演・チケット')}</a> / ${tr(n.city)}<h1>${esc(n.title)}</h1><p>${esc(n.place)} · ${tr(n.price)}</p>${n.shows.length ? `<p>${l('공연', '公演')} · ${n.shows.map(fmt).join(' / ')}</p>` : ''}<small>KST / JST (UTC+9)</small></div></header>
    <section class="pl-intro"><h2>${archived ? l('지난 선예매 기록', '過去の先行受付') : l('해외 거주자 추첨 선행', '海外在住者向け抽選先行')}</h2><p>${tr(n.fees)}</p>${archived ? '' : `<p>${l('연간 가입 전, 월간 회원도 가능한 다음 접수를 비교하세요.', '年会費を支払う前に、月会員も対象の次回受付と比較してください。')}</p>`}<div class="pl-tools">${ext(n.join, l('공식 회원 안내', '公式会員案内'))}<a href="#/fanclub/${encodeURIComponent(n.artist)}">${l('가입 방법', '入会手順')}</a><a href="#/my">MY →</a></div></section>
    ${archived ? '' : form(n)}<section class="pl-compare"><h2>${esc(n.name)} · ${tr(n.city)} ${l('접수별 조건', '受付ごとの条件')}</h2><p data-proof role="status"></p>
    ${!archived ? `<label>${l('관람할 공연 선택', '希望公演を選択')}<select data-show>${n.shows.map((s) => `<option value="${s}">${fmt(s)}</option>`).join('')}</select></label>` : ''}
    <div data-rows aria-live="polite" tabindex="-1"></div><p role="status" data-saved></p><small>${l('회원 가입은 신청·당첨·입장을 보장하지 않습니다. 다른 접수에는 별도 조건이 적용됩니다.', '入会は申込・当選・入場を保証しません。他の受付には別条件が適用されます。')}</small></section>
    <section class="pl-check"><h2>${l('준비물과 입력 방법', '準備と記入方法')}</h2>${n.notes.map((x) => `<label><input type="checkbox">${tr(x)}</label>`).join('')}<a class="pl-link" href="#/assist?kind=fanclub&artistId=${encodeURIComponent(n.artist)}">${l('번역·입력 예시', '翻訳・記入例')} →</a></section>
    <section><h2>${l('공식 근거', '公式情報')}</h2><a href="/guides/${l('ko', 'ja')}/${n.slug}/">${l('공유용 공지 요약', '共有用の案内')} →</a>${n.proof.map((id) => `<p class="pl-line">${ext(source(id).url, tr(proofWords[id]))}<small>${l('내용 검토', '内容確認')} ${fmt(source(id).checked)}</small></p>`).join('')}<small>${l('팬 후기는 공식 규정과 다를 수 있습니다.', '体験談は公式規定と異なる場合があります。')}</small></section></div>`;
  const formEl = root.querySelector<HTMLFormElement>('form'),
    rows = root.querySelector<HTMLElement>('[data-rows]')!,
    saved = root.querySelector<HTMLElement>('[data-saved]')!;
  const paint = () => {
    if (!alive()) return;
    const now = ticketNow(),
      ok = verified(n, proof, now);
    const msg = root.querySelector<HTMLElement>('[data-proof]')!;
    msg.textContent = !ok
      ? l(
          '최신 원문 또는 서버 시각 확인 필요. 아래는 저장된 공지입니다.',
          '原文または時刻の再確認が必要です。保存済みの案内です。',
        )
      : l(
          '검토한 공지 기준 · 최종 접수 상태는 공식 사이트에서 확인하세요.',
          '確認した告知に基づきます。最終状況は公式サイトで確認してください。',
        );
    rows.innerHTML = n.rounds.map((r) => card(n, r, a, now, ok, show)).join('');
  };
  const clock = sharedServerClock();
  paint();
  formEl?.addEventListener('change', () => {
    a = null;
    paint();
  });
  formEl?.addEventListener('submit', (e) => {
    e.preventDefault();
    const answers: Answers = {};
    new FormData(formEl).forEach((v, k) => {
      answers[k] = String(v);
    });
    a = answers;
    paint();
    rows.focus();
  });
  root.querySelector<HTMLSelectElement>('[data-show]')?.addEventListener('change', (e) => {
    show = (e.target as HTMLSelectElement).value;
    saved.textContent = '';
    paint();
  });
  rows.addEventListener('click', async (e) => {
    const btn = (e.target as Element).closest<HTMLButtonElement>('[data-save-round]');
    const r = n.rounds.find((r) => r.key === btn?.dataset.saveRound);
    if (!btn || !r) return;
    const selected = show;
    btn.disabled = true;
    proof = await check();
    if (!alive() || selected !== show) return;
    const now = ticketNow();
    if (!verified(n, proof, now) || phase(r, now) === 'closed') {
      paint();
      return;
    }
    try {
      await addEvents(events(n, r, selected).filter((x) => Date.parse(x.at) > now!));
      saved.innerHTML = `${esc(r.name)} · ${fmt(selected)} <a class="pl-link" href="#/my">${l('저장됨 · MY에서 보기', '保存済み・予定を見る')} →</a>`;
    } catch {
      toast(failed());
    } finally {
      btn.disabled = false;
    }
  });
  const abort = new AbortController();
  clock.watch(
    n.rounds.flatMap((r) => [Date.parse(r.open), Date.parse(r.end)]),
    () => paint(),
    { signal: abort.signal },
  );
  let known = clock.now() !== null;
  clock.onChange(
    () => {
      const next = clock.now() !== null;
      if (known !== next) {
        known = next;
        paint();
      }
    },
    { signal: abort.signal },
  );
  const timer = setInterval(async () => {
    if (!alive() || !rows.isConnected) {
      clearInterval(timer);
      abort.abort();
      return;
    }
    const prev = !!rows.querySelector('[data-save-round]');
    proof = await check();
    if (verified(n, proof, ticketNow()) !== prev && !archived) paint();
  }, 60000);
  const cleanup = () => {
    clearInterval(timer);
    abort.abort();
  };
  window.addEventListener('hashchange', cleanup, { once: true });
  [proof] = await Promise.all([check(), clock.now() === null ? clock.sync() : null]);
  paint();
}
