/* 안내글 작성기 — 보이는 그대로 쓰는 편집 화면.
   제목·목록·인용·확인할 점·표·사진 설명을 넣을 수 있고, 쓰는 동안 이 기기에 임시 저장한다.
   저장 형식은 rich.ts 의 글자 표기(fmt 2)다. HTML 을 서버로 보내지 않는다. */
import { api } from '../../api';
import { getLocale } from '../i18n';
import { esc, toast, safeHref } from '../ui';
import { rich, toMarkup } from '../rich';
import type { RichImg } from '../rich';

const L = (ko: string, ja: string) => (getLocale() === 'ja' ? ja : ko);
export const BODY_MAX = 20000;
export const PIC_MAX = 10;
const SEND_MAX = 7.2 * 1024 * 1024;

export interface Pic { data: string; w: number; h: number; url: string }
type Entry = { kind: 'new'; data: string; w: number; h: number; url: string } | { kind: 'old'; src: string; w?: number | null; h?: number | null };
export interface EditPost { no: number; head: string; title: string; body: string; images: RichImg[]; tags?: string[]; series?: string | null; meta?: { region?: string; checked?: string; source?: string } | null; anon?: boolean }
export interface EditorOpts {
  boardId: string; heads: string[]; headLabel: (h: string) => string; alive: () => boolean; uid: string;
  post?: EditPost; prefix?: string; needLink?: boolean; startHead?: string; startTitle?: string; hint?: string; template?: string;
  toPic: (f: File) => Promise<Pic>; onDone: (no: number) => void;
}
interface Draft { at: number; title: string; head: string; body: string; pics: Entry[]; tags: string[]; series: string; region: string; checked: string; source: string; anon: boolean }

const TEMPLATES: { id: string; ko: string; ja: string; body: [string, string] }[] = [
  { id: 'join', ko: '가입 후기', ja: '入会レポ', body: [
    '# 가입한 팬클럽과 코스\n\n- 팬클럽: \n- 코스(연간·월간): \n- 거주 국가: \n- 가입한 날: \n\n# 가입 순서\n\n1. \n2. \n3. \n\n# 결제\n\n- 결제 수단: \n- 실제 결제 금액(통화): \n- 막혔던 부분과 해결 방법: \n\n! 금액과 조건은 가입한 날 기준입니다. 공식 페이지에서 다시 확인하세요.\n\n# 참고한 공식 페이지\n\n',
    '# 入会したファンクラブとコース\n\n- ファンクラブ: \n- コース(年会費・月会費): \n- 居住国: \n- 入会日: \n\n# 入会の流れ\n\n1. \n2. \n3. \n\n# 支払い\n\n- 支払い方法: \n- 実際の決済金額(通貨): \n- つまずいた点と解決方法: \n\n! 金額と条件は入会日時点のものです。公式ページで再確認してください。\n\n# 参考にした公式ページ\n\n'] },
  { id: 'pay', ko: '결제 방법 안내', ja: '支払い方法ガイド', body: [
    '# 어떤 결제였나요\n\n| 항목 | 내용 |\n| 결제 수단 |  |\n| 카드 발급 국가 |  |\n| 결제 통화·금액 |  |\n| 해외 결제 수수료 |  |\n\n# 결제 화면 순서\n\n1. \n2. \n3. \n\n# 실패했을 때\n\n- 오류 문구: \n- 다시 시도한 방법: \n\n! 카드 번호·인증 번호·계정 비밀번호는 글에 적지 마세요.\n\n',
    '# どの決済でしたか\n\n| 項目 | 内容 |\n| 支払い方法 |  |\n| カード発行国 |  |\n| 決済通貨・金額 |  |\n| 海外事務手数料 |  |\n\n# 決済画面の流れ\n\n1. \n2. \n3. \n\n# 失敗したとき\n\n- エラー文言: \n- 再試行した方法: \n\n! カード番号・認証コード・パスワードは書かないでください。\n\n'] },
  { id: 'ask', ko: '질문', ja: '質問', body: [
    '# 상황\n\n- 거주 국가: \n- 가입하려는 팬클럽·코스: \n- 어디까지 진행했는지: \n\n# 막힌 부분\n\n\n\n# 이미 확인한 공식 안내\n\n',
    '# 状況\n\n- 居住国: \n- 入会したいファンクラブ・コース: \n- どこまで進んだか: \n\n# 困っている点\n\n\n\n# 確認済みの公式案内\n\n'] },
];

const TOOLS: [string, string, string, string][] = [
  ['h2', 'H1', '큰 제목', '大見出し'], ['h3', 'H2', '작은 제목', '小見出し'], ['bold', 'B', '굵게', '太字'], ['italic', 'I', '기울임', '斜体'],
  ['strike', 'S', '취소선', '取り消し線'], ['mark', 'A', '형광펜', 'マーカー'], ['quote', '”', '인용', '引用'], ['ul', '•', '목록', 'リスト'],
  ['ol', '1.', '순서 목록', '番号リスト'], ['note', '!', '확인할 점', '注意書き'], ['table', '▦', '표', '表'], ['hr', '—', '구분선', '区切り線'],
  ['link', '↗', '링크', 'リンク'], ['image', '▣', '사진', '画像'], ['undo', '↶', '되돌리기', '元に戻す'], ['redo', '↷', '다시 실행', 'やり直す'],
];

export function mountEditor(host: HTMLElement, o: EditorOpts) {
  const key = `lilac.draft.${o.uid}.${o.boardId}${o.post ? `.${o.post.no}` : ''}`;
  const marker = L('사진', '写真');
  const today = new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10);
  host.innerHTML = `<form class="ed" novalidate>
    <div class="ed-draft" hidden><span></span><button type="button" class="btn btn-line" data-draft="use">${L('이어 쓰기', '続きを書く')}</button><button type="button" class="btn btn-ghost" data-draft="drop">${L('지우기', '削除')}</button></div>
    <fieldset class="wr-heads"><legend class="sr-only">${L('말머리', 'カテゴリ')}</legend>${o.heads.map((h, i) => `<label class="chip-radio"><input type="radio" name="head" value="${esc(h)}" ${i === 0 ? 'checked' : ''}><span>${esc(o.headLabel(h))}</span></label>`).join('')}</fieldset>
    <input class="ed-title" name="title" maxlength="80" placeholder="${L('제목', 'タイトル')}" aria-label="${L('제목', 'タイトル')}" autocomplete="off">
    <div class="ed-tools" role="toolbar" aria-label="${L('서식', '書式')}">${TOOLS.map(([c, g, ko, ja]) => `<button type="button" data-cmd="${c}" class="ed-t ed-t-${c}" aria-label="${L(ko, ja)}" title="${L(ko, ja)}"${/^(h2|h3|bold|italic|strike|quote|ul|ol)$/.test(c) ? ' aria-pressed="false"' : ''}><span aria-hidden="true">${g}</span></button>`).join('')}
      <input type="file" accept="image/jpeg,image/png,image/webp,image/gif" multiple class="sr-only" tabindex="-1" aria-hidden="true"></div>
    <div class="ed-link" hidden><input type="url" inputmode="url" placeholder="https://" aria-label="${L('링크 주소', 'リンクURL')}"><button type="button" class="btn btn-solid" data-link-ok>${L('넣기', '挿入')}</button><button type="button" class="btn btn-ghost" data-link-no>${L('닫기', '閉じる')}</button></div>
    <section class="ed-ai" aria-label="${L('AI 도우미', 'AIアシスト')}">
      <div class="ed-ai-tabs" role="tablist">
        <button type="button" role="tab" data-ai="photos" aria-selected="false">${L('사진으로 초안', '写真から下書き')}</button>
        <button type="button" role="tab" data-ai="style" aria-selected="false">${L('내 글·주소 형식 따라 쓰기', '過去記事・URLの形式で書く')}</button>
        <button type="button" role="tab" data-ai="notes" aria-selected="false">${L('메모를 글로', 'メモを記事に')}</button>
        <button type="button" role="tab" data-ai="polish" aria-selected="false">${L('다듬기·번역', '推敲・翻訳')}</button>
      </div>
      <div class="ed-ai-pane" data-pane="photos" hidden>
        <p>${L('가입·결제 화면 사진을 한 번에 올리면 사진 순서대로 단계와 설명 자리를 만들어 둡니다.', '入会・決済画面の写真をまとめて追加すると、順番どおりに手順と説明欄を用意します。')}</p>
        <textarea data-ai-notes="photos" rows="2" maxlength="2000" placeholder="${L('함께 넣을 메모(선택): 팬클럽, 코스, 결제 수단…', '一緒に入れるメモ(任意): ファンクラブ、コース、支払い方法…')}"></textarea>
        <label class="btn btn-solid ed-ai-go">${L('사진 여러 장 고르기', '写真をまとめて選ぶ')}<input type="file" accept="image/jpeg,image/png,image/webp,image/gif" multiple class="sr-only" data-ai-files></label>
      </div>
      <div class="ed-ai-pane" data-pane="style" hidden>
        <p>${L('예전에 쓴 글이나 참고할 글의 구성과 말투를 그대로 따라 새 글을 씁니다. 내용은 아래 메모에서만 가져옵니다.', '過去の記事や参考記事の構成と文体に合わせて新しい記事を書きます。内容は下のメモだけを使います。')}</p>
        <select data-ai-mine aria-label="${L('내 글에서 고르기', '自分の記事から選ぶ')}"><option value="">${L('내 글에서 고르기', '自分の記事から選ぶ')}</option></select>
        <button type="button" class="btn btn-line ed-ai-copy" data-ai-copy disabled>${L('고른 내 글을 통째로 복사해 새 글로', '選んだ記事をそのまま複製して新規作成')}</button>
        <input type="url" inputmode="url" data-ai-url maxlength="500" placeholder="${L('또는 글 주소 (https://…)', 'または記事のURL (https://…)')}" aria-label="${L('글 주소', '記事のURL')}">
        <textarea data-ai-sample rows="3" maxlength="6000" placeholder="${L('또는 글 내용을 복사해 붙여 넣기', 'または記事の本文を貼り付け')}"></textarea>
        <textarea data-ai-notes="style" rows="3" maxlength="4000" placeholder="${L('이번 글에 넣을 내용 메모', '今回の記事に入れる内容のメモ')}"></textarea>
        <button type="button" class="btn btn-solid ed-ai-go" data-ai-run="style">${L('이 형식으로 쓰기', 'この形式で書く')}</button>
      </div>
      <div class="ed-ai-pane" data-pane="notes" hidden>
        <p>${L('생각나는 대로 적은 메모를 요약·순서·결제·주의할 점이 있는 안내글로 정리합니다.', '思いついたままのメモを、要約・手順・支払い・注意点のあるガイド記事に整えます。')}</p>
        <textarea data-ai-notes="notes" rows="4" maxlength="4000" placeholder="${L('예: 연간 코스로 가입, 해외 거주 선택, 카드 결제 한 번 실패 후 다른 카드로 성공…', '例: 年会費コースで入会、海外在住を選択、カード決済が一度失敗し別のカードで成功…')}"></textarea>
        <button type="button" class="btn btn-solid ed-ai-go" data-ai-run="notes">${L('글로 정리하기', '記事にまとめる')}</button>
      </div>
      <div class="ed-ai-pane" data-pane="polish" hidden>
        <p>${L('지금 쓴 본문을 고칩니다. 숫자·이름·주소는 그대로 둡니다.', '現在の本文を整えます。数字・名前・URLはそのままにします。')}</p>
        <div class="ed-ai-row"><button type="button" class="ed-chip" data-ai-run="polish" data-how="fix">${L('맞춤법', '誤字脱字')}</button><button type="button" class="ed-chip" data-ai-run="polish" data-how="short">${L('짧게', '短く')}</button><button type="button" class="ed-chip" data-ai-run="polish" data-how="friendly">${L('친근하게', 'やわらかく')}</button><button type="button" class="ed-chip" data-ai-run="polish" data-how="formal">${L('정중하게', '丁寧に')}</button><button type="button" class="ed-chip" data-ai-run="translate" data-to="ja">${L('일본어로', '日本語に')}</button><button type="button" class="ed-chip" data-ai-run="translate" data-to="ko">${L('한국어로', '韓国語に')}</button><button type="button" class="ed-chip" data-ai-run="titles">${L('제목·태그 추천', 'タイトル・タグ提案')}</button></div>
        <div class="ed-ai-titles" hidden></div>
      </div>
      <p class="ed-ai-msg" aria-live="polite" hidden></p>
    </section>
    ${o.hint ? `<p class="ed-hint">${o.hint}</p>` : ''}
    <div class="ed-body rt pd-body" contenteditable="true" role="textbox" aria-multiline="true" aria-label="${L('본문', '本文')}" data-ph="${esc(L('공식 페이지에서 본 것, 직접 해 본 순서, 실제 결제 금액을 적어 주세요.', '公式ページで確認したこと、実際の手順、決済金額を書いてください。'))}"></div>
    <div class="ed-preview rt pd-body" hidden aria-live="polite"></div>
    <div class="ed-tpl"><span>${L('틀 불러오기', 'テンプレート')}</span>${TEMPLATES.map((t) => `<button type="button" class="ed-chip" data-tpl="${t.id}">${L(t.ko, t.ja)}</button>`).join('')}</div>
    <details class="ed-more"><summary>${L('태그·출처·거주 국가 적기(선택)', 'タグ・出典・居住国を書く(任意)')}</summary><div class="ed-meta">
      <label>${L('태그', 'タグ')}<input name="tags" maxlength="80" placeholder="${L('쉼표로 구분 · 5개까지', 'カンマ区切り・5個まで')}" autocomplete="off"></label>
      <label>${L('시리즈', 'シリーズ')}<input name="series" maxlength="40" placeholder="${L('이어지는 글을 묶는 이름', '連載をまとめる名前')}" autocomplete="off"></label>
      <label>${L('거주 국가', '居住国')}<select name="region"><option value="">${L('적지 않음', '記載しない')}</option><option value="kr">${L('한국', '韓国')}</option><option value="jp">${L('일본', '日本')}</option><option value="etc">${L('그 외', 'その他')}</option></select></label>
      <label>${L('확인한 날', '確認日')}<input type="date" name="checked" max="${today}"></label>
      <label class="ed-wide">${L('공식 출처', '公式の出典')}<input type="url" name="source" inputmode="url" maxlength="500" placeholder="https://"></label>
    </div></details>
    <p class="fb-tip">${L('출처와 확인한 날을 남겨 주세요. 카드·계정 정보, 대리 구매·양도 거래 글은 올릴 수 없습니다.', '出典と確認日を記載してください。カード・アカウント情報、代理購入・譲渡の募集は投稿できません。')}</p>
    <div class="ed-bar"><span class="ed-status" aria-live="polite"></span><span class="ed-count"></span><span class="sp"></span>
      ${o.post ? '' : `<label class="switch"><input type="checkbox" name="anon"><span class="switch-ui" aria-hidden="true"></span>${L('익명', '匿名')}</label>`}
      <button type="button" class="btn btn-line" data-preview aria-pressed="false">${L('미리보기', 'プレビュー')}</button>
      <button class="btn btn-solid" data-send>${o.post ? L('고친 글 저장', '変更を保存') : L('등록', '投稿')}</button>
      <p class="form-err" role="alert"></p></div>
  </form>`;
  const form = host.querySelector<HTMLFormElement>('.ed')!;
  const q = <T extends HTMLElement>(s: string) => form.querySelector<T>(s)!;
  const body = q<HTMLElement>('.ed-body'), preview = q<HTMLElement>('.ed-preview'), err = q<HTMLElement>('.form-err');
  const title = q<HTMLInputElement>('.ed-title'), file = q<HTMLInputElement>('input[type=file]');
  const status = q<HTMLElement>('.ed-status'), count = q<HTMLElement>('.ed-count');
  const field = (n: string) => form.elements.namedItem(n) as HTMLInputElement;
  const pics = new Map<string, Entry>();
  let seq = 0, busy = false, dirty = false, timer = 0, saved: Range | null = null;
  try { document.execCommand('defaultParagraphSeparator', false, 'p'); } catch { /* 지원하지 않는 브라우저는 기본 동작 */ }

  /* ---------- 사진 ---------- */
  const figHtml = (k: string, src: string, cap = '') => `<figure class="rt-fig" contenteditable="false" data-pic="${k}"><img src="${esc(src)}" alt=""><figcaption contenteditable="true" data-ph="${L('사진 설명', '画像の説明')}">${esc(cap)}</figcaption><button type="button" class="rt-fig-rm" data-rm aria-label="${L('사진 빼기', '画像を削除')}">×</button></figure>`;
  const figs = () => Array.from(body.querySelectorAll<HTMLElement>('figure[data-pic]')).filter((f) => pics.has(f.dataset.pic || ''));
  const order = () => { const all = figs(); const old = all.filter((f) => pics.get(f.dataset.pic!)!.kind === 'old'); const fresh = all.filter((f) => pics.get(f.dataset.pic!)!.kind === 'new'); return { all, old, fresh }; };
  const markup = (draft = false) => {
    const { all, old, fresh } = order();
    return toMarkup(body, (f) => (draft ? all.indexOf(f) + 1 : old.includes(f) ? old.indexOf(f) + 1 : fresh.includes(f) ? old.length + fresh.indexOf(f) + 1 : 0), marker);
  };
  const block = () => { let n: Node | null = getSelection()?.anchorNode || null; if (!n || !body.contains(n)) return null; while (n && n.parentNode !== body) n = n.parentNode; return n as HTMLElement | null; };
  const caretIn = (el: HTMLElement, end = false) => { const r = document.createRange(); r.selectNodeContents(el); r.collapse(!end); const s = getSelection()!; s.removeAllRanges(); s.addRange(r); };
  function putAfter(html: string, focus = 'p:last-child') {
    const at = block();
    const t = document.createElement('template');
    t.innerHTML = `${html}<p><br></p>`;
    const nodes = Array.from(t.content.children) as HTMLElement[];
    if (at && at.nodeType === 1 && !at.textContent?.trim() && at.tagName === 'P' && !at.querySelector('img')) at.replaceWith(...nodes);
    else if (at && at.nodeType === 1) at.after(...nodes);
    else body.append(...nodes);
    const target = nodes[0].matches('table') ? nodes[0].querySelector<HTMLElement>('th')! : focus === 'self' ? nodes[0] : nodes[nodes.length - 1];
    caretIn(target, focus === 'self');
    changed();
  }
  async function addFiles(list: File[]) {
    if (busy) return;
    busy = true;
    for (const f of list) {
      if (pics.size >= PIC_MAX) { toast(L(`사진은 ${PIC_MAX}장까지 넣을 수 있습니다`, `画像は${PIC_MAX}枚までです`)); break; }
      try {
        if (!/^image\/(jpeg|png|webp|gif)$/.test(f.type)) throw new Error(L('JPG·PNG·WEBP·GIF 사진만 넣을 수 있습니다', 'JPG・PNG・WEBP・GIFのみ対応しています'));
        const p = await o.toPic(f);
        if (!o.alive()) break;
        const k = `n${++seq}`;
        pics.set(k, { kind: 'new', ...p });
        putAfter(figHtml(k, p.url));
      } catch (x) { toast((x as Error).message); }
    }
    busy = false;
  }

  /* ---------- 서식 ---------- */
  /* 사진처럼 글자를 넣을 수 없는 곳을 누른 뒤에는 커서가 본문 밖에 있다. 그대로 두면 서식 버튼과 입력이 아무 데도 들어가지 않는다 */
  const caretOk = () => { const s = getSelection(); const n = s && s.rangeCount ? s.anchorNode : null; if (!n || !body.contains(n)) return false; const el = n.nodeType === 1 ? (n as HTMLElement) : n.parentElement; return !!el && el.isContentEditable; };
  const lineAfter = (ref: Element | null) => { const next = ref ? ref.nextElementSibling : null; if (ref && next && /^(P|H2|H3|BLOCKQUOTE)$/.test(next.tagName)) return next as HTMLElement; const p = document.createElement('p'); p.innerHTML = '<br>'; if (ref) ref.after(p); else body.append(p); return p; };
  const ensureCaret = () => { if (caretOk()) return; body.focus(); if (saved && body.contains(saved.startContainer)) { const s = getSelection()!; s.removeAllRanges(); s.addRange(saved); if (caretOk()) return; } const last = body.lastElementChild; caretIn(last && /^(P|H2|H3|BLOCKQUOTE|UL|OL)$/.test(last.tagName) ? (last as HTMLElement) : lineAfter(last), true); };
  const exec = (cmd: string, val?: string) => { body.focus(); ensureCaret(); document.execCommand(cmd, false, val); };
  const keep = () => { const s = getSelection(); if (s && s.rangeCount && body.contains(s.anchorNode)) saved = s.getRangeAt(0).cloneRange(); };
  const back = () => { if (!saved) { body.focus(); return; } const s = getSelection()!; s.removeAllRanges(); s.addRange(saved); };
  const inTag = (tag: string) => { let n: Node | null = getSelection()?.anchorNode || null; while (n && n !== body) { if ((n as HTMLElement).tagName === tag) return n as HTMLElement; n = n.parentNode; } return null; };
  function run(cmd: string) {
    if (!preview.hidden) togglePreview();
    switch (cmd) {
      case 'h2': case 'h3': exec('formatBlock', inTag(cmd.toUpperCase()) ? 'p' : cmd); break;
      case 'quote': exec('formatBlock', inTag('BLOCKQUOTE') ? 'p' : 'blockquote'); break;
      case 'bold': exec('bold'); break;
      case 'italic': exec('italic'); break;
      case 'strike': exec('strikeThrough'); break;
      case 'ul': exec('insertUnorderedList'); break;
      case 'ol': exec('insertOrderedList'); break;
      case 'undo': exec('undo'); break;
      case 'redo': exec('redo'); break;
      case 'mark': {
        body.focus();
        const m = inTag('MARK');
        if (m) { m.replaceWith(...Array.from(m.childNodes)); break; }
        const s = String(getSelection() || '');
        if (!s.trim()) { toast(L('강조할 글자를 먼저 선택하세요', '強調する文字を選択してください')); break; }
        exec('insertHTML', `<mark>${esc(s)}</mark>`);
        break;
      }
      case 'note': { body.focus(); const s = String(getSelection() || '').trim(); if (s) document.execCommand('delete'); putAfter(`<aside class="rt-note">${s ? esc(s) : '<br>'}</aside>`, 'self'); break; }
      case 'hr': body.focus(); putAfter('<hr>'); break;
      case 'table': body.focus(); putAfter(`<table><tbody><tr><th>${L('항목', '項目')}</th><th>${L('내용', '内容')}</th></tr><tr><td><br></td><td><br></td></tr><tr><td><br></td><td><br></td></tr></tbody></table>`); break;
      case 'image': keep(); file.click(); break;
      case 'link': { keep(); const row = q<HTMLElement>('.ed-link'); row.hidden = false; const a = inTag('A'); const inp = row.querySelector('input')!; inp.value = a?.getAttribute('href') || ''; inp.focus(); break; }
    }
    changed();
  }
  q('.ed-tools').addEventListener('mousedown', (e) => { if ((e.target as HTMLElement).closest('button')) e.preventDefault(); });
  q('.ed-tools').addEventListener('click', (e) => { const b = (e.target as HTMLElement).closest<HTMLElement>('[data-cmd]'); if (b) run(b.dataset.cmd!); });
  const linkRow = q<HTMLElement>('.ed-link');
  const linkDone = () => {
    const url = safeHref(linkRow.querySelector('input')!.value.trim(), false);
    if (!url) { toast(L('https:// 로 시작하는 주소를 넣어 주세요', 'https:// で始まるURLを入力してください')); return; }
    back();
    if (getSelection()?.isCollapsed) exec('insertHTML', `<a href="${esc(url)}">${esc(url)}</a>&nbsp;`); else exec('createLink', url);
    linkRow.hidden = true; changed();
  };
  linkRow.querySelector('[data-link-ok]')!.addEventListener('click', linkDone);
  linkRow.querySelector('[data-link-no]')!.addEventListener('click', () => { linkRow.hidden = true; back(); });
  linkRow.querySelector('input')!.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); linkDone(); } if (e.key === 'Escape') { linkRow.hidden = true; back(); } });
  file.addEventListener('change', () => { const list = Array.from(file.files || []); file.value = ''; back(); void addFiles(list); });

  body.addEventListener('paste', (e) => {
    const imgs = Array.from(e.clipboardData?.files || []).filter((f) => f.type.startsWith('image/'));
    e.preventDefault();
    if (imgs.length) { void addFiles(imgs); return; }
    const txt = (e.clipboardData?.getData('text/plain') || '').replace(/\r\n?/g, '\n');
    if (txt) document.execCommand('insertText', false, txt);
  });
  body.addEventListener('drop', (e) => { const imgs = Array.from(e.dataTransfer?.files || []).filter((f) => f.type.startsWith('image/')); if (imgs.length) { e.preventDefault(); void addFiles(imgs); } });
  body.addEventListener('click', (e) => {
    const t = e.target as HTMLElement; const rm = t.closest('[data-rm]');
    if (rm) { const f = rm.closest<HTMLElement>('figure')!; pics.delete(f.dataset.pic || ''); f.remove(); changed(); return; }
    /* 사진을 누르면 그 아래 줄에서 이어 쓴다 */
    const fig = t.closest<HTMLElement>('figure[data-pic]');
    if (fig && !t.closest('figcaption')) { body.focus(); caretIn(lineAfter(fig), false); }
  });
  body.addEventListener('keydown', (e) => { if (e.key.length === 1 && !e.metaKey && !e.ctrlKey && !e.isComposing && !caretOk()) ensureCaret(); });
  body.addEventListener('keydown', (e) => {
    const t = e.target as HTMLElement;
    if (e.key === 'Enter' && inTag('FIGCAPTION')) { e.preventDefault(); return; }
    const cell = inTag('TD') || inTag('TH');
    if (e.key === 'Tab' && cell) {
      e.preventDefault();
      const cells = Array.from(cell.closest('table')!.querySelectorAll<HTMLElement>('td,th'));
      let next = cells[cells.indexOf(cell) + (e.shiftKey ? -1 : 1)];
      if (!next && !e.shiftKey) { const tr = cell.parentElement!; const row = tr.cloneNode(true) as HTMLElement; row.querySelectorAll('td,th').forEach((c) => { const d = document.createElement('td'); d.innerHTML = '<br>'; c.replaceWith(d); }); tr.after(row); next = row.querySelector<HTMLElement>('td')!; }
      if (next) caretIn(next);
      return;
    }
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
      const box = inTag('ASIDE') || inTag('BLOCKQUOTE') || inTag('H2') || inTag('H3');
      if (box && !cell && t === body) { e.preventDefault(); const p = document.createElement('p'); p.innerHTML = '<br>'; box.after(p); caretIn(p); changed(); }
    }
  });
  /* 브라우저가 문단 안에 목록·문단을 겹쳐 넣으면 밖으로 꺼낸다(커서가 든 글자는 그대로 옮겨진다) */
  const NEST = 'p > ul, p > ol, p > p, p > h2, p > h3, p > blockquote, p > aside, p > table, p > figure, p > hr';
  function tidy() {
    for (let i = 0; i < 6; i++) {
      const inner = body.querySelector(NEST);
      const outer = inner?.parentElement;
      if (!outer || outer === body) break;
      const kids = Array.from(outer.childNodes).filter((n) => !(n.nodeType === 3 && !n.textContent?.trim()));
      const out: Node[] = [];
      let run: HTMLElement | null = null;
      for (const k of kids) {
        if (k.nodeType === 1 && /^(UL|OL|P|H2|H3|BLOCKQUOTE|ASIDE|TABLE|FIGURE|HR)$/.test((k as HTMLElement).tagName)) { run = null; out.push(k); continue; }
        if (!run) { run = document.createElement('p'); out.push(run); }
        run.append(k);
      }
      outer.replaceWith(...out);
    }
  }
  /* 줄 맨 앞에서 "# " "- " "1. " "> " 를 치면 바로 그 서식이 된다 */
  body.addEventListener('input', (e) => {
    const ev = e as InputEvent;
    tidy();
    if (ev.inputType === 'insertText' && ev.data === ' ') {
      const b = block();
      const m = b && b.tagName === 'P' ? (b.textContent || '').replace(/\u00a0/g, ' ').match(/^(##|#|-|1\.|>|!) $/) : null;
      if (m && b) {
        b.innerHTML = '<br>'; caretIn(b);
        if (m[1] === '!') { const a = document.createElement('aside'); a.className = 'rt-note'; a.innerHTML = '<br>'; b.replaceWith(a); caretIn(a); }
        else ({ '#': () => exec('formatBlock', 'h2'), '##': () => exec('formatBlock', 'h3'), '-': () => exec('insertUnorderedList'), '1.': () => exec('insertOrderedList'), '>': () => exec('formatBlock', 'blockquote') } as Record<string, () => void>)[m[1]]();
      }
    }
    changed();
  });
  const pressed = () => {
    if (!body.contains(getSelection()?.anchorNode || null)) return;
    const on: Record<string, boolean> = { h2: !!inTag('H2'), h3: !!inTag('H3'), quote: !!inTag('BLOCKQUOTE'), ul: !!inTag('UL'), ol: !!inTag('OL') };
    for (const c of ['bold', 'italic', 'strike']) { try { on[c] = document.queryCommandState(c === 'strike' ? 'strikeThrough' : c); } catch { on[c] = false; } }
    form.querySelectorAll<HTMLElement>('.ed-t[aria-pressed]').forEach((b) => b.setAttribute('aria-pressed', String(!!on[b.dataset.cmd!])));
  };
  document.addEventListener('selectionchange', pressed);

  /* ---------- 상태 · 임시 저장 ---------- */
  const tagsOf = () => [...new Set(field('tags').value.split(/[,、，#]/).map((x) => x.trim().replace(/\s+/g, '')).filter(Boolean))].slice(0, 5);
  const snapshot = (): Draft => ({ at: Date.now(), title: title.value, head: String(new FormData(form).get('head') || ''), body: markup(true), pics: order().all.map((f) => pics.get(f.dataset.pic!)!), tags: tagsOf(), series: field('series').value.trim(), region: field('region').value, checked: field('checked').value, source: field('source').value.trim(), anon: !!field('anon')?.checked });
  const hhmm = (t: number) => new Date(t).toLocaleTimeString(getLocale() === 'ja' ? 'ja-JP' : 'ko-KR', { hour: '2-digit', minute: '2-digit' });
  function paint() {
    const empty = !body.textContent?.trim() && !body.querySelector('figure,hr,table');
    body.classList.toggle('is-empty', empty);
    if (!body.firstChild) body.innerHTML = '<p><br></p>';
    const n = markup(true).length;
    count.innerHTML = `${n.toLocaleString()}${L('자', '字')}<span class="ed-max"> / ${BODY_MAX.toLocaleString()}</span> · ${L('사진', '画像')} ${pics.size}/${PIC_MAX}`;
    count.classList.toggle('is-over', n > BODY_MAX);
  }
  function store() {
    /* 화면을 떠난 직후에도 마지막으로 친 글자까지 남긴다 */
    if (!dirty) return;
    const d = snapshot();
    if (!d.title.trim() && !d.body.trim() && !d.pics.length) { try { localStorage.removeItem(key); } catch { /* 저장소 없음 */ } status.textContent = ''; return; }
    try { localStorage.setItem(key, JSON.stringify(d)); status.textContent = L(`임시 저장 ${hhmm(d.at)}`, `下書き保存 ${hhmm(d.at)}`); }
    catch {
      /* 사진이 커서 저장소에 안 들어가면 글만 남긴다 */
      try { localStorage.setItem(key, JSON.stringify({ ...d, body: d.body.replace(/\[(?:사진|写真) ?\d{1,2}\](?:\n\^ .*)?/g, '').trim(), pics: [] })); status.textContent = L(`글만 임시 저장 ${hhmm(d.at)} · 사진은 다시 넣어야 합니다`, `本文のみ下書き保存 ${hhmm(d.at)}・画像は再度追加が必要です`); }
      catch { status.textContent = L('이 기기에는 임시 저장할 수 없습니다', 'この端末では下書き保存できません'); }
    }
  }
  function changed() { dirty = true; paint(); clearTimeout(timer); timer = window.setTimeout(store, 1200); }
  /* 질문·잡담은 제목과 본문만 보이게 하고, 안내글·후기이거나 이미 적은 값이 있으면 펼친다 */
  const more = q<HTMLDetailsElement>('.ed-more');
  const showMore = () => { if (/^(info|review)$/.test(String(new FormData(form).get('head') || '')) || ['tags', 'series', 'region', 'checked', 'source'].some((n) => field(n).value)) more.open = true; };
  form.querySelector('.wr-heads')?.addEventListener('change', showMore);
  function load(d: Partial<Draft>) {
    title.value = d.title || '';
    const h = form.querySelector<HTMLInputElement>(`input[name=head][value="${CSS.escape(d.head || '')}"]`); if (h) h.checked = true;
    pics.clear();
    const list = (d.pics || []).filter((p) => p && (p.kind === 'old' ? !!p.src : /^data:image\//.test(p.data || '')));
    list.forEach((p, i) => pics.set(String(i), p.kind === 'new' ? { ...p, url: p.data } : p));
    body.innerHTML = rich(d.body || '', list.map((p) => ({ src: p.kind === 'old' ? p.src : p.data })), { edit: true }).html || '<p><br></p>';
    body.querySelectorAll<HTMLElement>('figcaption').forEach((c) => { c.dataset.ph = L('사진 설명', '画像の説明'); });
    body.querySelectorAll<HTMLElement>('.rt-table').forEach((w) => w.replaceWith(w.firstElementChild!));
    if (!(body.lastElementChild && body.lastElementChild.tagName === 'P')) body.insertAdjacentHTML('beforeend', '<p><br></p>');
    field('tags').value = (d.tags || []).join(', '); field('series').value = d.series || ''; field('region').value = d.region || ''; field('checked').value = d.checked || ''; field('source').value = d.source || '';
    showMore();
    if (field('anon')) field('anon').checked = !!d.anon;
    paint();
  }
  form.addEventListener('input', (e) => { if (e.target !== body) changed(); });
  form.addEventListener('change', changed);
  const flush = () => { clearTimeout(timer); store(); };
  window.addEventListener('pagehide', flush);
  window.addEventListener('hashchange', flush, { once: true });
  document.addEventListener('visibilitychange', () => { if (document.hidden) flush(); });

  function togglePreview() {
    const btn = q<HTMLElement>('[data-preview]');
    const show = preview.hidden;
    if (show) {
      const d = snapshot();
      const r = rich(d.body, d.pics.map((p) => ({ src: p.kind === 'old' ? p.src : p.data })));
      preview.innerHTML = `<h1 class="pd-title">${esc(d.title || L('제목 없음', '無題'))}</h1>${r.toc.length > 1 ? `<nav class="rt-toc"><b>${L('목차', '目次')}</b><ol>${r.toc.map((t) => `<li class="l${t.level}">${esc(t.text)}</li>`).join('')}</ol></nav>` : ''}${r.html || `<p>${L('본문이 비어 있습니다.', '本文が空です。')}</p>`}`;
    }
    preview.hidden = !show; body.hidden = show; q<HTMLElement>('.ed-tools').classList.toggle('is-off', show);
    btn.setAttribute('aria-pressed', String(show)); btn.textContent = show ? L('계속 쓰기', '編集に戻る') : L('미리보기', 'プレビュー');
  }
  q('[data-preview]').addEventListener('click', togglePreview);

  form.querySelectorAll<HTMLElement>('[data-tpl]').forEach((b) => b.addEventListener('click', () => {
    const t = TEMPLATES.find((x) => x.id === b.dataset.tpl)!;
    if ((body.textContent?.trim() || pics.size) && !confirm(L('지금 쓴 본문을 틀로 바꿀까요?', '現在の本文をテンプレートに置き換えますか？'))) return;
    const d = snapshot();
    load({ ...d, body: t.body[getLocale() === 'ja' ? 1 : 0], pics: [] });
    changed(); body.focus();
  }));

  /* ---------- AI 도우미 ---------- */
  const ai = q<HTMLElement>('.ed-ai'), aiMsg = q<HTMLElement>('.ed-ai-msg');
  let before: Draft | null = null, aiBusy = false, mineLoaded = false;
  const say = (m: string, undo = false) => { aiMsg.hidden = !m; aiMsg.textContent = m; if (undo && before) { const b = document.createElement('button'); b.type = 'button'; b.className = 'ed-ai-undo'; b.textContent = L('적용 전으로 되돌리기', '適用前に戻す'); b.addEventListener('click', () => { if (before) { load(before); before = null; changed(); say(L('되돌렸습니다.', '元に戻しました。')); } }); aiMsg.append(' ', b); } };
  const sourceNote = (src: string) => src === 'ai' ? L('AI가 만든 초안입니다. 금액·날짜·조건은 공식 페이지와 대조한 뒤 올려 주세요.', 'AIが作成した下書きです。金額・日付・条件は公式ページと照合してから投稿してください。') : src === 'device' ? L('이 기기의 AI로 만든 초안입니다. 금액·날짜·조건을 직접 확인해 주세요.', 'この端末のAIで作成した下書きです。金額・日付・条件をご確認ください。') : src === 'local-quota' ? L('오늘 AI 사용 횟수를 모두 써서 글의 틀만 만들었습니다. 빈칸을 채워 주세요.', '本日のAI利用回数を使い切ったため、記事の枠だけ作成しました。空欄を埋めてください。') : L('글의 틀을 만들었습니다. (직접 입력) 자리를 채워 주세요.', '記事の枠を作成しました。(ここに入力) の部分を埋めてください。');
  ai.querySelectorAll<HTMLElement>('[data-ai]').forEach((tab) => tab.addEventListener('click', () => {
    const open = tab.getAttribute('aria-selected') !== 'true';
    ai.querySelectorAll<HTMLElement>('[data-ai]').forEach((x) => x.setAttribute('aria-selected', String(open && x === tab)));
    ai.querySelectorAll<HTMLElement>('[data-pane]').forEach((x) => { x.hidden = !(open && x.dataset.pane === tab.dataset.ai); });
    if (open && tab.dataset.ai === 'style' && !mineLoaded) {
      mineLoaded = true;
      void api('/api/community/mine').then((r) => { const sel = ai.querySelector<HTMLSelectElement>('[data-ai-mine]')!; for (const x of (r.items || []) as { board: string; no: number; title: string }[]) { const op = document.createElement('option'); op.value = `${x.board}/${x.no}`; op.textContent = x.title; sel.append(op); } }).catch(() => { mineLoaded = false; });
    }
  }));
  /* 기기 안의 모델(Chrome 내장)이 있으면 서버 AI가 꺼져 있을 때 대신 쓴다 */
  async function onDevice(task: string, input: string, extra = ''): Promise<string | null> {
    const LM = (globalThis as unknown as { LanguageModel?: { availability?: () => Promise<string>; create: (o?: unknown) => Promise<{ prompt: (s: string) => Promise<string>; destroy?: () => void }> } }).LanguageModel;
    if (!LM) return null;
    try {
      if (LM.availability && (await LM.availability()) !== 'available') return null;
      const s = await LM.create({ initialPrompts: [{ role: 'system', content: `You help a fan write a guide post in ${getLocale() === 'ja' ? 'Japanese' : 'Korean'}. Never invent prices, dates, payment methods or URLs; write ${L('(직접 입력)', '(ここに入力)')} where a fact is missing. Keep names, numbers and URLs unchanged. Use only: "# " heading, "## " sub heading, "- " bullet, "1. " step, "! " caution. Output only the post body.` }] });
      const ask = task === 'notes' ? `Turn these notes into a guide post with summary, steps, payment and caution sections:\n${input}` : task === 'style' ? `Follow the format and tone of this sample, using only the facts in the notes.\nSAMPLE:\n${extra}\nNOTES:\n${input}` : task === 'translate' ? `Translate into ${extra === 'ja' ? 'Japanese' : 'Korean'}, keeping markup, names, prices and URLs:\n${input}` : `Fix spelling and grammar only, keep everything else:\n${input}`;
      const out = (await s.prompt(ask)).replace(/^```[a-z]*\n?|\n?```$/g, '').trim();
      s.destroy?.();
      return out || null;
    } catch { return null; }
  }
  const shrink = (src: string) => new Promise<string>((done) => { const im = new Image(); im.onload = () => { const k = Math.min(1, 640 / Math.max(im.width, im.height)); const c = document.createElement('canvas'); c.width = Math.round(im.width * k); c.height = Math.round(im.height * k); c.getContext('2d')!.drawImage(im, 0, 0, c.width, c.height); done(c.toDataURL('image/jpeg', 0.6)); }; im.onerror = () => done(''); im.src = src; });
  function apply(text: string, src: string, added: Entry[] = []) {
    before = snapshot();
    const has = !!(before.body.trim());
    if (added.length || !has) {
      const off = before.pics.length;
      const shifted = off ? text.replace(/\[(?:사진|写真) ?(\d{1,2})\]/g, (_, n) => `[${marker}${Number(n) + off}]`) : text;
      load({ ...before, body: has ? `${before.body}\n\n---\n\n${shifted}` : shifted, pics: [...before.pics, ...added] });
    } else load({ ...before, body: text });
    changed();
    say(sourceNote(src) + (has && added.length ? L(' 쓰던 글 뒤에 붙였습니다.', ' 既存の本文の後ろに追加しました。') : ''), true);
    body.scrollIntoView({ block: 'start', behavior: 'smooth' });
  }
  async function runAi(task: string, el: HTMLElement, files: File[] = []) {
    if (aiBusy || busy) return;
    const notes = ai.querySelector<HTMLTextAreaElement>(`[data-ai-notes="${task}"]`)?.value.trim() || '';
    const cur = markup(true);
    const req: Record<string, unknown> = { task, lang: getLocale() === 'ja' ? 'ja' : 'ko', notes };
    const added: Entry[] = [];
    if (task === 'style') {
      const pick = ai.querySelector<HTMLSelectElement>('[data-ai-mine]')!.value, url = ai.querySelector<HTMLInputElement>('[data-ai-url]')!.value.trim(), sample = ai.querySelector<HTMLTextAreaElement>('[data-ai-sample]')!.value.trim();
      if (pick) req.post = { board: pick.slice(0, pick.lastIndexOf('/')), no: Number(pick.slice(pick.lastIndexOf('/') + 1)) };
      else if (url) req.url = url;
      else if (sample.length >= 40) req.sample = sample;
      else { say(L('따라 쓸 글을 고르거나 주소·내용을 넣어 주세요.', '参考にする記事を選ぶか、URL・本文を入力してください。')); return; }
    }
    if (task === 'notes' && !notes) { say(L('메모를 먼저 적어 주세요.', '先にメモを入力してください。')); return; }
    if (['polish', 'translate', 'titles'].includes(task)) { if (cur.trim().length < 20) { say(L('본문을 먼저 써 주세요.', '先に本文を書いてください。')); return; } req.body = cur; req.how = el.dataset.how; req.to = el.dataset.to; }
    aiBusy = true; ai.classList.add('is-busy'); say(L('만드는 중입니다…', '作成中です…'));
    try {
      if (task === 'photos') {
        for (const f of files) {
          if (pics.size + added.length >= PIC_MAX) { toast(L(`사진은 ${PIC_MAX}장까지 넣을 수 있습니다`, `画像は${PIC_MAX}枚までです`)); break; }
          if (!/^image\/(jpeg|png|webp|gif)$/.test(f.type)) continue;
          try { const p = await o.toPic(f); added.push({ kind: 'new', ...p }); } catch (x) { toast((x as Error).message); }
        }
        if (!added.length) { say(L('넣을 수 있는 사진이 없습니다.', '追加できる画像がありません。')); return; }
        req.count = added.length;
        req.images = (await Promise.all(added.slice(0, 6).map((p) => shrink((p as Extract<Entry, { kind: 'new' }>).data)))).filter((x) => x && x.length < 250000);
      }
      const r = await api('/api/ai/writer', { method: 'POST', body: JSON.stringify(req) }).catch(async (x) => {
        if ((x as { code?: string }).code === 'AI_OFF' && task !== 'titles') { const d = await onDevice(task, cur, String(req.to || '')); if (d) return { body: d, source: 'device' }; }
        throw x;
      });
      if (!o.alive()) return;
      if (task === 'titles') {
        const box = ai.querySelector<HTMLElement>('.ed-ai-titles')!;
        box.hidden = false;
        box.innerHTML = `${(r.titles || []).map((x: string) => `<button type="button" class="ed-ai-title">${esc(x)}</button>`).join('')}${(r.tags || []).length ? `<button type="button" class="ed-chip" data-ai-tags="${esc((r.tags as string[]).join(', '))}">${L('태그 넣기', 'タグを入れる')}: ${esc((r.tags as string[]).map((x) => '#' + x).join(' '))}</button>` : ''}`;
        box.querySelectorAll<HTMLElement>('.ed-ai-title').forEach((b) => b.addEventListener('click', () => { title.value = b.textContent || ''; changed(); title.focus(); }));
        box.querySelector<HTMLElement>('[data-ai-tags]')?.addEventListener('click', (e) => { field('tags').value = (e.currentTarget as HTMLElement).dataset.aiTags || ''; changed(); });
        say((r.titles || []).length ? (r.source === 'ai' ? L('마음에 드는 제목을 누르면 들어갑니다.', '気に入ったタイトルを押すと入力されます。') : L('본문 첫 문장에서 뽑은 제목입니다.', '本文の冒頭から抜き出したタイトルです。')) : L('추천할 제목을 찾지 못했습니다.', '提案できるタイトルがありませんでした。'));
        return;
      }
      let text = String(r.body || '');
      /* 서버 AI가 꺼져 있어 틀만 왔을 때, 기기 안의 모델이 있으면 그걸로 채운다 */
      let src = String(r.source || 'local');
      if (src === 'local' && (task === 'notes' || task === 'style')) { const d = await onDevice(task, notes, text); if (d) { text = d; src = 'device'; } }
      if (!text.trim()) { say(L('만들지 못했습니다. 다시 시도해 주세요.', '作成できませんでした。もう一度お試しください。')); return; }
      apply(text, src, added);
    } catch (x) { say((x as Error).message || L('만들지 못했습니다.', '作成できませんでした。')); }
    finally { aiBusy = false; ai.classList.remove('is-busy'); }
  }
  /* 서버 AI도 기기 안의 모델도 없으면 다듬기·번역은 숨기고, 틀 만들기만 된다고 알린다 */
  void api('/api/ai/writer').then((r) => {
    if (r.configured || (globalThis as unknown as { LanguageModel?: unknown }).LanguageModel) return;
    ai.querySelectorAll<HTMLElement>('[data-ai-run="polish"], [data-ai-run="translate"]').forEach((b) => { b.hidden = true; });
    ai.dataset.mode = 'local';
    ai.querySelectorAll<HTMLElement>('.ed-ai-pane > p:first-child').forEach((p) => { if (p.parentElement!.dataset.pane !== 'polish') p.append(' ', L('지금은 글의 틀과 빈칸을 만들어 드립니다.', '現在は記事の枠と空欄を作成します。')); else p.textContent = L('본문에서 제목 후보를 뽑아 드립니다.', '本文からタイトル候補を抜き出します。'); });
  }).catch(() => { /* 조회 실패는 기본 화면 유지 */ });
  ai.addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.target as HTMLElement).tagName === 'INPUT') e.preventDefault(); });
  title.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); body.focus(); } });
  /* 내 글 통째로 복사: 본문·사진·태그·출처를 그대로 새 글에 옮긴다(AI를 쓰지 않는다). 사진은 새 글의 사진으로 다시 담는다. */
  const copyBtn = ai.querySelector<HTMLButtonElement>('[data-ai-copy]')!, mineSel = ai.querySelector<HTMLSelectElement>('[data-ai-mine]')!;
  mineSel.addEventListener('change', () => { copyBtn.disabled = !mineSel.value; });
  copyBtn.addEventListener('click', async () => {
    if (aiBusy || busy || !mineSel.value) return;
    const [bd, no] = mineSel.value.split('/');
    aiBusy = true; copyBtn.disabled = true; say(L('글을 불러오는 중입니다.', '記事を読み込んでいます。'));
    try {
      const r = await api(`/api/community/mine/${encodeURIComponent(bd)}/${encodeURIComponent(no)}`) as { title: string; head: string; body: string; tags: string[]; series: string; meta: { region?: string; source?: string }; images: { src: string }[] };
      const copied: Entry[] = []; let lost = 0;
      for (const im of (r.images || []).slice(0, PIC_MAX)) {
        try { const blob = await (await fetch(im.src, { credentials: 'same-origin' })).blob(); const p = await o.toPic(new File([blob], 'copy.jpg', { type: blob.type || 'image/jpeg' })); copied.push({ kind: 'new', ...p }); } catch { lost++; }
      }
      before = snapshot();
      load({ ...before, title: r.title, head: o.heads.includes(r.head) ? r.head : before.head, body: r.body, pics: copied, tags: r.tags || [], series: r.series || '', region: r.meta?.region || '', source: r.meta?.source || '', checked: '' });
      changed();
      say(L('내 글을 그대로 복사했습니다. 제목과 금액·날짜를 이번 내용으로 고친 뒤 올려 주세요. 확인한 날은 비워 두었습니다.', '記事をそのまま複製しました。タイトルと金額・日付を今回の内容に直してから投稿してください。確認日は空にしてあります。') + (lost ? L(` 사진 ${lost}장은 옮기지 못했습니다.`, ` 画像${lost}枚は移せませんでした。`) : ''), true);
      body.scrollIntoView({ block: 'start', behavior: 'smooth' });
    } catch (x) { say((x as Error).message || L('글을 불러오지 못했습니다.', '記事を読み込めませんでした。')); }
    aiBusy = false; copyBtn.disabled = !mineSel.value;
  });
  ai.querySelectorAll<HTMLElement>('[data-ai-run]').forEach((b) => b.addEventListener('click', () => void runAi(b.dataset.aiRun!, b)));
  ai.querySelector<HTMLInputElement>('[data-ai-files]')!.addEventListener('change', (e) => { const inp = e.target as HTMLInputElement; const list = Array.from(inp.files || []); inp.value = ''; if (list.length) void runAi('photos', inp, list); });

  /* ---------- 시작 ---------- */
  if (o.post) load({ title: o.post.title, head: o.post.head, body: o.post.body, pics: o.post.images.map((x) => ({ kind: 'old' as const, src: x.src, w: x.w, h: x.h })), tags: o.post.tags || [], series: o.post.series || '', region: o.post.meta?.region || '', checked: o.post.meta?.checked || '', source: o.post.meta?.source || '' });
  else load({ title: o.startTitle || '', head: o.startHead || o.heads[0], body: o.template ? TEMPLATES.find((t) => t.id === o.template)?.body[getLocale() === 'ja' ? 1 : 0] || '' : '' });
  let draft: Draft | null = null;
  try { draft = JSON.parse(localStorage.getItem(key) || 'null'); } catch { draft = null; }
  if (draft && (draft.title?.trim() || draft.body?.trim() || draft.pics?.length)) {
    const bar = q<HTMLElement>('.ed-draft');
    bar.hidden = false;
    bar.querySelector('span')!.textContent = L(`${new Date(draft.at).toLocaleDateString('ko-KR')} ${hhmm(draft.at)}에 쓰던 글이 있습니다.`, `${new Date(draft.at).toLocaleDateString('ja-JP')} ${hhmm(draft.at)} の下書きがあります。`);
    bar.querySelector('[data-draft=use]')!.addEventListener('click', () => { load(draft!); bar.hidden = true; status.textContent = L('임시 저장한 글을 불러왔습니다', '下書きを読み込みました'); });
    bar.querySelector('[data-draft=drop]')!.addEventListener('click', () => { try { localStorage.removeItem(key); } catch { /* 저장소 없음 */ } bar.hidden = true; });
  }

  /* ---------- 등록 ---------- */
  let sending = false;
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (sending || busy) return;
    err.textContent = '';
    if (!preview.hidden) togglePreview();
    const head = String(new FormData(form).get('head') || '');
    const text = markup();
    const { old, fresh } = order();
    const fail = (m: string, el: HTMLElement) => { err.textContent = m; el.focus(); };
    if (!title.value.trim()) return fail(L('제목을 입력해 주세요.', 'タイトルを入力してください。'), title);
    if (!text.trim() && !old.length && !fresh.length) return fail(L('본문을 입력해 주세요.', '本文を入力してください。'), body);
    if (text.length + (o.prefix?.length || 0) > BODY_MAX) return fail(L('본문이 너무 깁니다. 글을 나누어 시리즈로 올려 주세요.', '本文が長すぎます。分割してシリーズで投稿してください。'), body);
    if (o.needLink && !/https:\/\/[^\s/]+/i.test(text)) return fail(L('변경된 공식 공지 주소를 본문에 추가하세요.', '変更された公式案内のURLを本文に追加してください。'), body);
    const src = field('source').value.trim();
    if (src && !safeHref(src, false)) { more.open = true; return fail(L('공식 출처는 https:// 로 시작하는 주소여야 합니다.', '公式の出典は https:// で始まるURLにしてください。'), field('source')); }
    const images = fresh.map((f) => { const p = pics.get(f.dataset.pic!) as Extract<Entry, { kind: 'new' }>; return { data: p.data, w: p.w, h: p.h }; });
    if (images.reduce((n, x) => n + x.data.length, 0) > SEND_MAX) return fail(L('사진 용량이 큽니다. 사진을 줄이거나 글을 나누어 주세요.', '画像の容量が大きすぎます。枚数を減らすか分割してください。'), body);
    const btn = q<HTMLButtonElement>('[data-send]'), label = btn.textContent;
    sending = true; btn.disabled = true; btn.textContent = L('보내는 중', '送信中');
    const payload = { fmt: 2, head, title: title.value.trim(), body: (o.prefix || '') + text, anon: !!field('anon')?.checked, tags: tagsOf(), series: field('series').value.trim(), meta: { region: field('region').value, checked: field('checked').value, source: src }, images, keep: old.map((f) => (pics.get(f.dataset.pic!) as Extract<Entry, { kind: 'old' }>).src) };
    const res = await api(`/api/community/b/${encodeURIComponent(o.boardId)}${o.post ? `/${o.post.no}` : ''}`, { method: o.post ? 'PUT' : 'POST', body: JSON.stringify(payload) }).catch((x) => { err.textContent = (x as Error).message; err.scrollIntoView({ block: 'nearest' }); return null; });
    sending = false; btn.disabled = false; btn.textContent = label;
    if (!res?.no) return;
    clearTimeout(timer); dirty = false;
    window.removeEventListener('pagehide', flush);
    try { localStorage.removeItem(key); } catch { /* 저장소 없음 */ }
    document.removeEventListener('selectionchange', pressed);
    if (o.alive()) o.onDone(res.no);
  });
  return { destroy: () => { clearTimeout(timer); store(); document.removeEventListener('selectionchange', pressed); } };
}
