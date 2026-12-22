/* 서식 글(fmt 2) — 안내글을 위한 가벼운 표기.
   본문은 그대로 글자로 저장한다(HTML 을 저장하지 않는다). 읽을 때 이 파일이 안전한 HTML 로 바꾼다.
     # 큰 제목      ## 작은 제목      > 인용      - 목록      1. 순서 목록
     ! 확인할 점    --- 구분선        | 칸 | 칸 | 표
     **굵게** *기울임* ~~취소선~~ ==형광펜== [글자](https://주소)
     [사진1] 다음 줄의 "^ 설명" 은 사진 설명
   예전 글(fmt 1)은 이 파일을 거치지 않는다. */
import { esc, safeHref } from './ui';

export interface RichImg { src: string; w?: number | null; h?: number | null }
export interface TocItem { id: string; text: string; level: 2 | 3 }

const PIC = /^\[(?:사진|写真|img) ?(\d{1,2})\]$/;
const INLINE = /\[([^\]\n]{1,200})\]\((https?:\/\/[^\s)]+)\)|(https?:\/\/[^\s<>"')]+)|\*\*([^*\n]+)\*\*|~~([^~\n]+)~~|==([^=\n]+)==|\*([^*\n]+)\*/g;

export function inline(s: string, depth = 0): string {
  let out = '', last = 0;
  INLINE.lastIndex = 0;
  const re = new RegExp(INLINE.source, 'g');
  let m: RegExpExecArray | null;
  while ((m = re.exec(s))) {
    out += esc(s.slice(last, m.index));
    last = re.lastIndex;
    const deep = (x: string) => (depth < 3 ? inline(x, depth + 1) : esc(x));
    if (m[1] !== undefined || m[3] !== undefined) {
      const url = safeHref(m[2] || m[3], false);
      out += url ? `<a href="${esc(url)}" target="_blank" rel="nofollow ugc noopener">${esc(m[1] || m[3])}</a>` : esc(m[0]);
    } else if (m[4] !== undefined) out += `<strong>${deep(m[4])}</strong>`;
    else if (m[5] !== undefined) out += `<s>${deep(m[5])}</s>`;
    else if (m[6] !== undefined) out += `<mark>${deep(m[6])}</mark>`;
    else out += `<em>${deep(m[7])}</em>`;
  }
  return out + esc(s.slice(last));
}

const plain = (s: string) => s.replace(/\[([^\]\n]{1,200})\]\(https?:\/\/[^\s)]+\)/g, '$1').replace(/\*\*|~~|==|\*/g, '').trim();

export function rich(body: string, images: RichImg[] = [], opt: { edit?: boolean } = {}): { html: string; toc: TocItem[] } {
  const lines = String(body || '').replace(/\r\n?/g, '\n').split('\n');
  const toc: TocItem[] = [];
  const used = new Set<number>();
  let html = '', i = 0;
  const fig = (n: number, cap: string) => {
    const im = images[n];
    if (!im || used.has(n)) return '';
    used.add(n);
    const size = im.w && im.h ? ` width="${im.w}" height="${im.h}"` : '';
    if (opt.edit) return `<figure class="rt-fig" contenteditable="false" data-pic="${n}"><img src="${esc(im.src)}" alt=""${size}><figcaption contenteditable="true">${esc(cap)}</figcaption><button type="button" class="rt-fig-rm" data-rm aria-label="remove">×</button></figure>`;
    return `<figure class="pd-img rt-fig"><img src="${esc(im.src)}" alt="${esc(cap)}" loading="lazy" decoding="async"${size}>${cap ? `<figcaption>${esc(cap)}</figcaption>` : ''}</figure>`;
  };
  const take = (re: RegExp) => { const got: string[] = []; while (i < lines.length && re.test(lines[i])) got.push(lines[i++].replace(re, '')); return got; };
  while (i < lines.length) {
    const line = lines[i];
    const t = line.trim();
    if (!t) { i++; continue; }
    const pic = t.match(PIC);
    if (pic) {
      i++;
      let cap = '';
      if (i < lines.length && /^\^ /.test(lines[i])) cap = lines[i++].slice(2).trim();
      html += fig(Number(pic[1]) - 1, cap);
      continue;
    }
    if (/^#{1,2} /.test(line)) {
      const level = line.startsWith('## ') ? 3 : 2;
      const text = line.replace(/^#{1,2} /, '').trim();
      const id = `s-${toc.length + 1}`;
      toc.push({ id, text: plain(text), level });
      html += `<h${level} id="${id}">${inline(text)}</h${level}>`;
      i++; continue;
    }
    if (t === '---') { html += '<hr>'; i++; continue; }
    if (/^> ?/.test(line) && line.startsWith('>')) { html += `<blockquote>${take(/^> ?/).map((x) => inline(x)).join('<br>')}</blockquote>`; continue; }
    if (/^- /.test(line)) { html += `<ul>${take(/^- /).map((x) => `<li>${inline(x)}</li>`).join('')}</ul>`; continue; }
    if (/^\d{1,2}\. /.test(line)) { html += `<ol>${take(/^\d{1,2}\. /).map((x) => `<li>${inline(x)}</li>`).join('')}</ol>`; continue; }
    if (/^! /.test(line)) { html += `<aside class="rt-note">${take(/^! /).map((x) => inline(x)).join('<br>')}</aside>`; continue; }
    if (/^\|.*\|\s*$/.test(line)) {
      const rows: string[][] = [];
      while (i < lines.length && /^\|.*\|\s*$/.test(lines[i])) rows.push(lines[i++].trim().slice(1, -1).split('|').map((c) => c.trim()));
      const cols = Math.min(6, Math.max(...rows.map((r) => r.length)));
      const row = (r: string[], tag: string) => `<tr>${Array.from({ length: cols }, (_, k) => `<${tag}>${inline(r[k] || '')}</${tag}>`).join('')}</tr>`;
      html += `<div class="rt-table"><table><thead>${row(rows[0], 'th')}</thead><tbody>${rows.slice(1, 40).map((r) => row(r, 'td')).join('')}</tbody></table></div>`;
      continue;
    }
    const para: string[] = [];
    while (i < lines.length && lines[i].trim() && !PIC.test(lines[i].trim()) && !/^(?:#{1,2} |- |\d{1,2}\. |! |>|\|.*\|\s*$)/.test(lines[i]) && lines[i].trim() !== '---') para.push(lines[i++]);
    html += `<p>${para.map((x) => inline(x)).join('<br>')}</p>`;
  }
  images.forEach((_, n) => { html += fig(n, ''); });
  return { html, toc };
}

/* 읽는 데 걸리는 시간(분). 한글·일본어는 글자 수로 센다. */
export function readMinutes(body: string, pics = 0) {
  const chars = plain(String(body || '').replace(/\[(?:사진|写真|img) ?\d{1,2}\]/g, '')).replace(/\s+/g, '').length;
  return Math.max(1, Math.round(chars / 500 + pics * 0.2));
}

/* ---------- 편집 화면의 DOM → 표기 ---------- */
const BLOCK = new Set(['P', 'DIV', 'H1', 'H2', 'H3', 'H4', 'BLOCKQUOTE', 'UL', 'OL', 'HR', 'FIGURE', 'ASIDE', 'TABLE', 'LI', 'PRE', 'SECTION', 'ARTICLE']);
const text = (s: string | null) => String(s || '').replace(/\u00a0/g, ' ').replace(/\u200b/g, '');

function inlineOf(node: Node): string {
  if (node.nodeType === 3) return text(node.textContent).replace(/\n/g, ' ');
  if (node.nodeType !== 1) return '';
  const el = node as HTMLElement;
  if (el.tagName === 'BR') return '\n';
  if (el.tagName === 'BUTTON') return '';
  const inner = Array.from(el.childNodes).map(inlineOf).join('');
  if (!inner.trim()) return inner;
  const wrap = (mark: string) => { const m = inner.match(/^(\s*)([\s\S]*?)(\s*)$/)!; return `${m[1]}${mark}${m[2].replace(/\n/g, `${mark}\n${mark}`)}${mark}${m[3]}`; };
  switch (el.tagName) {
    case 'B': case 'STRONG': return wrap('**');
    case 'I': case 'EM': return wrap('*');
    case 'S': case 'STRIKE': case 'DEL': return wrap('~~');
    case 'MARK': return wrap('==');
    case 'A': {
      const href = safeHref(el.getAttribute('href') || '', false);
      const label = inner.replace(/\n/g, ' ').trim();
      if (!href) return inner;
      return label === href || !label ? href : `[${label.replace(/[[\]]/g, '')}](${href})`;
    }
    default: return inner;
  }
}

/* figure 요소 → 사진 번호(1부터). 고칠 때는 남긴 사진이 먼저, 새 사진이 뒤다. */
export function toMarkup(root: HTMLElement, picNo: (fig: HTMLElement) => number, marker: string): string {
  const out: string[] = [];
  const lines = (s: string) => s.split('\n').map((x) => x.trimEnd());
  const walk = (parent: Node) => {
    let buf = '';
    const flush = () => { const s = buf.replace(/^\n+|\n+$/g, ''); if (s.trim()) out.push(lines(s).join('\n')); buf = ''; };
    parent.childNodes.forEach((n) => {
      const el = n.nodeType === 1 ? (n as HTMLElement) : null;
      if (!el || !BLOCK.has(el.tagName)) { buf += inlineOf(n); return; }
      flush();
      switch (el.tagName) {
        case 'H1': case 'H2': { const s = inlineOf(el).replace(/\n/g, ' ').trim(); if (s) out.push(`# ${s}`); break; }
        case 'H3': case 'H4': { const s = inlineOf(el).replace(/\n/g, ' ').trim(); if (s) out.push(`## ${s}`); break; }
        case 'HR': out.push('---'); break;
        case 'BLOCKQUOTE': { const s = lines(blockText(el)).filter((x) => x.trim()); if (s.length) out.push(s.map((x) => `> ${x}`).join('\n')); break; }
        case 'ASIDE': { const s = lines(blockText(el)).filter((x) => x.trim()); if (s.length) out.push(s.map((x) => `! ${x}`).join('\n')); break; }
        case 'UL': case 'OL': {
          const items = Array.from(el.children).filter((c) => c.tagName === 'LI').map((c) => blockText(c as HTMLElement).replace(/\n+/g, ' ').trim()).filter(Boolean);
          if (items.length) out.push(items.map((x, k) => (el.tagName === 'OL' ? `${k + 1}. ${x}` : `- ${x}`)).join('\n'));
          break;
        }
        case 'TABLE': {
          const rows = Array.from(el.querySelectorAll('tr')).map((tr) => Array.from(tr.children).map((c) => inlineOf(c).replace(/[\n|]/g, ' ').trim()));
          const keep = rows.filter((r) => r.some(Boolean));
          if (keep.length) out.push(keep.map((r) => `| ${r.join(' | ')} |`).join('\n'));
          break;
        }
        case 'FIGURE': {
          const n = picNo(el);
          if (n > 0) {
            const cap = text(el.querySelector('figcaption')?.textContent || '').replace(/\n/g, ' ').trim();
            out.push(`[${marker}${n}]${cap ? `\n^ ${cap}` : ''}`);
          }
          break;
        }
        default: walk(el);
      }
    });
    flush();
  };
  walk(root);
  return out.join('\n\n').replace(/\n{3,}/g, '\n\n').trim();
}

function blockText(el: HTMLElement): string {
  let s = '';
  el.childNodes.forEach((n) => {
    const c = n.nodeType === 1 ? (n as HTMLElement) : null;
    if (c && BLOCK.has(c.tagName)) s += `\n${blockText(c)}\n`;
    else s += inlineOf(n);
  });
  return s.replace(/\n{2,}/g, '\n').replace(/^\n|\n$/g, '');
}
