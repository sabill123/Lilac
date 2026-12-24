/* 외부 사이트 호출 공통 도우미.
 *
 * - 데스크톱 Chrome UA (일부 사이트는 UA에 따라 마크업이 달라진다)
 * - 요청마다 타임아웃 (AbortController)
 * - 인코딩 지정 가능 (Shift_JIS / EUC-KR 페이지는 arrayBuffer → TextDecoder)
 * - 200이지만 본문이 잘린 응답을 한 번 재시도한다 (iTunes 등에서 관측)
 */
import { execFile } from 'node:child_process';
import { lookup as dnsLookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import http from 'node:http';
import https from 'node:https';
import zlib from 'node:zlib';
import { isPublicAddress } from './image-proxy.mjs';

export const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0 Safari/537.36';

/* 봇 차단(Akamai 등)이 Node fetch(HTTP/1.1, 브라우저답지 않은 헤더)만 403으로 막는 사이트가 있다.
   FAMILY CLUB이 그렇다: 같은 주소를 HTTP/2 + 브라우저 헤더로 부르면 200이 온다.
   403을 받으면 시스템 curl로 한 번 더 부른다. 로그인·결제가 필요한 화면은 부르지 않는다(공개 안내 페이지만). */
const CURL_UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36';
const CURL_HEADERS = [
  'Accept: text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
  'Accept-Language: ja,ko;q=0.9,en;q=0.8',
  'sec-ch-ua: "Chromium";v="140", "Google Chrome";v="140", "Not;A=Brand";v="99"',
  'sec-ch-ua-mobile: ?0',
  'sec-ch-ua-platform: "macOS"',
  'Sec-Fetch-Dest: document',
  'Sec-Fetch-Mode: navigate',
  'Sec-Fetch-Site: none',
  'Sec-Fetch-User: ?1',
  'Upgrade-Insecure-Requests: 1',
];
/* ---------- 외부 호출 경계(SSRF 방지) ----------
   검색 결과·외부 페이지·사용자 입력에서 온 주소를 그대로 따라가면 서버 내부망(169.254.169.254, 10.x, localhost)에 닿는다.
   모든 홉(리다이렉트 포함)마다: http/https만, 기본 포트만, 계정 정보 없음, DNS 결과가 공인 주소일 때만,
   그리고 검증한 그 주소로 바로 연결한다(DNS를 다시 묻지 않는다 — 리바인딩 차단). 본문 크기 상한. */
export const MAX_FETCH_BYTES = Number(process.env.LILAC_MAX_FETCH_BYTES) || 5 * 1024 * 1024;
const blocked = (message) => Object.assign(new Error(message), { code: 'OUTBOUND_BLOCKED', blocked: true });
let addressPolicy = isPublicAddress;
let lookupImpl = dnsLookup;
let extraPorts = new Set();
/* 테스트 전용: 127.0.0.1 시험 서버를 허용하거나 DNS를 바꿔 끼운다 */
export function __setOutboundPolicyForTests({ allow = null, lookup = null, ports = [] } = {}) { addressPolicy = allow || isPublicAddress; lookupImpl = lookup || dnsLookup; extraPorts = new Set(ports.map(String)); }

export function checkOutboundUrl(value, { hostCheck = null } = {}) {
  let u;
  try { u = value instanceof URL ? new URL(value.href) : new URL(String(value)); } catch { throw blocked('invalid url'); }
  if (!/^https?:$/.test(u.protocol) || u.username || u.password) throw blocked('scheme/credentials not allowed');
  if (u.port && !((u.protocol === 'https:' && u.port === '443') || (u.protocol === 'http:' && u.port === '80')) && !extraPorts.has(u.port)) throw blocked('port not allowed');
  const host = u.hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (!host || host.endsWith('.') || /(?:^|\.)(?:localhost|local|internal|localdomain|home|lan|test|invalid|onion|arpa)$/.test(host)) throw blocked('host not allowed');
  if (isIP(host) && !addressPolicy(host)) throw blocked('private address');
  if (!isIP(host) && !host.includes('.')) throw blocked('host not allowed');
  if (hostCheck && !hostCheck(host, u)) throw blocked('host not in allowlist');
  return u;
}
async function resolvePinned(u) {
  const host = u.hostname.replace(/^\[|\]$/g, '');
  const list = isIP(host) ? [{ address: host, family: isIP(host) }] : await lookupImpl(host, { all: true, verbatim: true });
  if (!list?.length || list.some((x) => !addressPolicy(x.address) || isIP(x.address) !== x.family)) throw blocked('private dns');
  return list.find((x) => x.family === 4) || list[0];
}
function decoderFor(enc) {
  const e = String(enc || '').toLowerCase().trim();
  if (!e || e === 'identity') return null;
  if (e === 'gzip' || e === 'x-gzip') return zlib.createGunzip();
  if (e === 'deflate') return zlib.createInflate();
  if (e === 'br') return zlib.createBrotliDecompress();
  throw new Error('unsupported content-encoding');
}
function pinnedRequest(u, address, { method, headers, body, signal }) {
  return new Promise((resolve, reject) => {
    const req = (u.protocol === 'https:' ? https : http).request(u, {
      method, agent: false, signal, rejectUnauthorized: true, headers,
      lookup: (_h, opts, done) => done(null, opts?.all ? [address] : address.address, address.family),
    }, resolve);
    req.once('error', reject);
    if (body != null) req.write(body);
    req.end();
  });
}
async function readCapped(res, maxBytes) {
  const len = res.headers['content-length'];
  if (len != null && /^\d+$/.test(String(len)) && Number(len) > maxBytes) { res.destroy(); throw blocked('response too large'); }
  const dec = decoderFor(res.headers['content-encoding']);
  const stream = dec ? res.pipe(dec) : res;
  const chunks = []; let size = 0;
  try {
    for await (const c of stream) { size += c.length; if (size > maxBytes) throw blocked('response too large'); chunks.push(c); }
  } finally { res.destroy(); dec?.destroy(); }
  return Buffer.concat(chunks, size);
}
/* 시험 경계: 오프라인 시험이 globalThis.fetch를 바꿔 끼운 경우에만 그 함수를 쓴다(DNS 없음).
   이때도 홉마다 주소 규칙(스킴·포트·IP·허용 호스트)은 똑같이 검사하고 자동 리다이렉트는 따르지 않는다.
   운영 코드는 globalThis.fetch를 바꾸지 않는다(시험만). */
const NATIVE_FETCH = globalThis.fetch;
async function stubbedRequest(u, { method, headers, body, signal, maxBytes, maxRedirects, hostCheck }) {
  for (let hop = 0; ; hop++) {
    const res = await globalThis.fetch(u.href, { method, headers, body, signal, redirect: 'manual' });
    const loc = res.headers?.get?.('location');
    if ([301, 302, 303, 307, 308].includes(res.status) && loc) {
      if (hop >= maxRedirects) throw new Error('redirect limit');
      u = checkOutboundUrl(new URL(loc, u), { hostCheck });
      continue;
    }
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length > maxBytes) throw blocked('response too large');
    return { status: res.status, url: u.href, buf };
  }
}
/* 검증된 홉으로만 요청한다. 반환: { status, url, buf } */
export async function safeRequest(url, { method = 'GET', headers = {}, body, timeout = 9000, maxBytes = MAX_FETCH_BYTES, maxRedirects = 5, hostCheck = null } = {}) {
  let u = checkOutboundUrl(url, { hostCheck });
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), timeout);
  try {
    if (globalThis.fetch !== NATIVE_FETCH) return await stubbedRequest(u, { method, headers, body, signal: ac.signal, maxBytes, maxRedirects, hostCheck });
    for (let hop = 0; ; hop++) {
      const address = await resolvePinned(u);
      const res = await pinnedRequest(u, address, { method, body, signal: ac.signal, headers: { 'accept-encoding': 'gzip, deflate, br', ...headers } });
      if ([301, 302, 303, 307, 308].includes(res.statusCode)) {
        const loc = res.headers.location; res.destroy();
        if (!loc || hop >= maxRedirects) throw new Error('redirect limit');
        u = checkOutboundUrl(new URL(loc, u), { hostCheck });
        if (res.statusCode === 303 || ((res.statusCode === 301 || res.statusCode === 302) && method === 'POST')) { method = 'GET'; body = undefined; }
        continue;
      }
      return { status: res.statusCode, url: u.href, buf: await readCapped(res, maxBytes) };
    }
  } finally { clearTimeout(timer); }
}

export function fetchViaCurl(url, { timeout = 15000, encoding = 'utf-8', maxBytes = MAX_FETCH_BYTES, hostCheck = null, maxRedirects = 5 } = {}) {
  /* curl도 같은 경계: 자동 리다이렉트를 끄고(-L 없음) 홉마다 검증, 검증한 IP로 --resolve 고정, http/https만, 크기 상한 */
  const deadline = Date.now() + timeout;
  const once = (u, address) => new Promise((resolve, reject) => {
    const port = u.port || (u.protocol === 'https:' ? '443' : '80');
    const host = u.hostname.replace(/^\[|\]$/g, '');
    const pin = isIP(host) ? [] : ['--resolve', host + ':' + port + ':' + (address.family === 6 ? '[' + address.address + ']' : address.address)];
    const left = Math.max(1, Math.ceil((deadline - Date.now()) / 1000));
    const args = ['-s', '--max-redirs', '0', '--proto', '=http,https', '--http2', '--compressed', '--max-filesize', String(maxBytes), ...pin,
      '-o', '-', '-w', '\n__LILAC_STATUS__%{http_code} %{redirect_url}', '--max-time', String(left), '-A', CURL_UA, ...CURL_HEADERS.flatMap((h) => ['-H', h]), '--', u.href];
    execFile('curl', args, { maxBuffer: maxBytes + 8192, encoding: 'buffer', timeout: left * 1000 + 3000 }, (err, out) => {
      if (err) return reject(new Error(('curl ' + (err.code || '') + ' ' + err.message).trim()));
      const buf = Buffer.from(out);
      const tail = buf.subarray(Math.max(0, buf.length - 2100)).toString('latin1');
      const m = tail.match(/\n__LILAC_STATUS__(\d{3}) ?([^\n]*)$/);
      resolve({ status: m ? Number(m[1]) : 0, location: m ? m[2].trim() : '', body: buf.subarray(0, m ? buf.length - Buffer.byteLength(m[0], 'latin1') : buf.length) });
    });
  });
  return (async () => {
    let u = checkOutboundUrl(url, { hostCheck });
    for (let hop = 0; ; hop++) {
      const address = await resolvePinned(u);
      const r = await once(u, address);
      if (r.status >= 300 && r.status < 400) {
        if (!r.location || hop >= maxRedirects) throw new Error('redirect limit');
        u = checkOutboundUrl(new URL(r.location, u), { hostCheck });
        continue;
      }
      if (r.status < 200 || r.status >= 300) throw new Error('HTTP ' + (r.status || 'curl'));
      const text = new TextDecoder(encoding).decode(r.body);
      if (!text) throw new Error('empty body');
      return text;
    }
  })();
}

export async function fetchText(url, { timeout = 9000, headers = {}, encoding = 'utf-8', method = 'GET', body, retries = 1, maxBytes = MAX_FETCH_BYTES, hostCheck = null } = {}) {
  let lastErr;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const res = await safeRequest(url, { method, body, timeout, maxBytes, hostCheck, headers: { 'User-Agent': UA, 'Accept-Language': 'ko,ja;q=0.9,en;q=0.8', ...headers } });
      if (res.status === 403 && method === 'GET' && !body) {
        // 봇 차단일 수 있다: 브라우저와 같은 방식(HTTP/2)으로 한 번 더 — 같은 경계 안에서
        try { return await fetchViaCurl(url, { timeout: Math.max(timeout, 12000), encoding, maxBytes, hostCheck }); } catch { /* 원래 오류로 */ }
      }
      if (res.status < 200 || res.status >= 300) throw new Error('HTTP ' + res.status);
      const text = new TextDecoder(encoding).decode(res.buf);
      if (!text) throw new Error('empty body');
      return text;
    } catch (e) {
      lastErr = e;
      if (e?.blocked) throw e; // 막힌 목적지는 다시 시도하지 않는다
      if (attempt < retries) await new Promise((r) => setTimeout(r, 500 + attempt * 900 + Math.random() * 300));
    }
  }
  throw lastErr;
}

export async function fetchJson(url, opts = {}) {
  const txt = await fetchText(url, { ...opts, headers: { Accept: 'application/json', ...(opts.headers || {}) } });
  const t = txt.trim();
  if (!(t.startsWith('{') || t.startsWith('['))) throw new Error('non-JSON response');
  return JSON.parse(t);
}

/* HTML 엔티티·태그 정리 */
/* 수집처가 이스케이프한 채로 준 글자(&amp; · &#039; · &#x27; …)를 원래 글자로. 차트·뉴스 제목에 그대로 노출되던 문제 */
const NAMED_ENT = { nbsp: ' ', amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", hellip: '…', middot: '·', ndash: '–', mdash: '—', lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”' };
export function unescapeHtml(s) {
  let out = String(s ?? '');
  for (let i = 0; i < 2 && /&(#\d+|#x[0-9a-f]+|[a-z]+);/i.test(out); i++) {
    out = out.replace(/&(#\d+|#x[0-9a-f]+|[a-z]+);/gi, (m, k) => {
      if (k[0] === '#') { const n = k[1] === 'x' || k[1] === 'X' ? parseInt(k.slice(2), 16) : parseInt(k.slice(1), 10); return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : m; }
      return NAMED_ENT[k.toLowerCase()] ?? m;
    });
  }
  return out;
}

export function clean(s) {
  if (s == null) return '';
  return String(s)
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;|&#x27;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/[\p{Extended_Pictographic}\uFE0F\u200D]/gu, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/* 전각 영숫자·기호 → 반각 (티켓 사이트 제목에 전각이 섞여 있다) */
export function halfwidth(s) {
  return String(s || '')
    .replace(/[\uFF01-\uFF5E]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
    .replace(/\u3000/g, ' ')
    .replace(/\uFF65/g, '・'); // 반각 가운뎃점(ｷﾑ･…) → 전각 — 같은 이름이 두 표기로 갈리지 않게
}

/* 작업을 동시에 n개까지만 */
export async function pool(items, n, fn) {
  const out = new Array(items.length);
  let i = 0;
  const workers = Array.from({ length: Math.min(n, items.length) }, async () => {
    while (i < items.length) {
      const k = i++;
      try { out[k] = await fn(items[k], k); } catch (e) { out[k] = { error: e }; }
    }
  });
  await Promise.all(workers);
  return out;
}

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* 'YY.MM.DD' / 'YYYY.MM.DD' / 'YYYY/M/D' → 'YYYY-MM-DD' */
export function normDate(s) {
  if (!s) return null;
  const m = String(s).match(/(\d{2,4})[./-](\d{1,2})[./-](\d{1,2})/);
  if (!m) return null;
  let y = Number(m[1]);
  if (y < 100) y += 2000;
  const mo = String(Number(m[2])).padStart(2, '0');
  const d = String(Number(m[3])).padStart(2, '0');
  return `${y}-${mo}-${d}`;
}

export function todayKst() {
  return new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
}

/* 제목에 이 이름이 들어 있나 — 로마자 이름은 단어 경계를 지킨다("Viva Espana"의 vivAESPAna가 aespa로 잡히던 문제). 한자·가나·한글은 부분 일치 */
export function nameInTitle(title, name) {
  const t = halfwidth(String(title || '')).toLowerCase();
  const n = halfwidth(String(name || '')).toLowerCase().trim();
  if (n.length < 2) return false;
  if (!/[a-z0-9]/.test(n) || /[\u3040-\u30ff\u4e00-\u9fff\uac00-\ud7a3]/.test(n)) return t.replace(/[\s・·.]/g, '').includes(n.replace(/[\s・·.]/g, ''));
  /* D.O.처럼 점으로 끊은 두 글자 이름은 점이 있을 때만 같은 이름이다(Just DO JAZZ 아님) */
  if (/^[a-z0-9]\.\s?[a-z0-9]\.?$/.test(n)) return new RegExp(`(^|[^a-z0-9])${n[0]}\\.\\s?${n.replace(/[^a-z0-9]/g, '')[1]}([^a-z0-9]|$)`).test(t);
  const pat = n.split(/[\s.·・]+/).filter(Boolean).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('[\\s.·・]*');
  return new RegExp(`(^|[^a-z0-9])${pat}([^a-z0-9]|$)`).test(t);
}

/* ---------- 선형 HTML 처리(ReDoS 방지) ----------
   `<script[\s\S]*?<\/script>` 같은 게으른 정규식은 닫는 태그 없는 여는 태그가 많으면 입력 길이의 제곱으로 느려진다.
   한 번 앞으로만 훑고, 닫는 태그가 더는 없다고 확인한 이름은 기억해 다시 찾지 않는다. */
export const MAX_PARSE_HTML = 2 * 1024 * 1024;
const asciiLower = (s) => s.replace(/[A-Z]+/g, (c) => c.toLowerCase());
/* 길이 상한 + 끝에 '>' 없이 남은 '<' 꼬리 제거(`<[^>]+>`가 꼬리에서 제곱으로 느려지지 않게) */
export function boundHtml(html, max = MAX_PARSE_HTML) {
  let s = String(html ?? '');
  if (s.length > max) s = s.slice(0, max);
  const lastGt = s.lastIndexOf('>'), lastLt = s.lastIndexOf('<');
  if (lastLt > lastGt) s = s.slice(0, s.indexOf('<', lastGt + 1));
  return s;
}
function findClose(low, name, from) {
  for (let at = low.indexOf('</' + name, from); at >= 0; at = low.indexOf('</' + name, at + 1)) {
    const ch = low[at + 2 + name.length];
    if (ch === undefined || ch === '>' || /\s/.test(ch)) return at;
  }
  return -1;
}
const TAG_AT = /^<([a-z][\w:-]*)(?=[\s/>]|$)/;
/* 지정한 요소(여는 태그~닫는 태그)를 지운다. when(name, attrs)로 고를 수 있다. comments: 주석도 지운다 */
export function stripElements(html, { names = null, when = null, comments = false, replacement = ' ' } = {}) {
  const src = String(html ?? ''), low = asciiLower(src), absent = new Set();
  let out = '', i = 0;
  while (i < src.length) {
    const lt = low.indexOf('<', i);
    if (lt < 0) { out += src.slice(i); break; }
    if (comments && low.startsWith('<!--', lt)) {
      const end = low.indexOf('-->', lt + 4);
      out += src.slice(i, lt) + replacement;
      if (end < 0) { i = src.length; break; }
      i = end + 3; continue;
    }
    const m = TAG_AT.exec(low.slice(lt, lt + 80));
    if (!m) { out += src.slice(i, lt + 1); i = lt + 1; continue; }
    const name = m[1], gt = low.indexOf('>', lt);
    if (gt < 0) { out += src.slice(i); break; }
    const attrs = src.slice(lt + 1 + name.length, gt);
    if ((names && !names.has(name)) || absent.has(name) || (when && !when(name, attrs))) { out += src.slice(i, gt + 1); i = gt + 1; continue; }
    const close = findClose(low, name, gt + 1);
    if (close < 0) { absent.add(name); out += src.slice(i, gt + 1); i = gt + 1; continue; }
    const cgt = low.indexOf('>', close);
    out += src.slice(i, lt) + replacement;
    i = cgt < 0 ? src.length : cgt + 1;
  }
  return out;
}
/* 정규식 matchAll 대용: [full, name, attrs, inner] + index. selfIfUnclosed: 닫는 태그가 없으면 여는 태그만 하나의 요소로 */
export function elementsOf(html, names, { voids = new Set(), selfIfUnclosed = false } = {}) {
  const src = String(html ?? ''), low = asciiLower(src), absent = new Set(), out = [];
  let i = 0;
  while (true) {
    const lt = low.indexOf('<', i);
    if (lt < 0) break;
    const m = TAG_AT.exec(low.slice(lt, lt + 80));
    if (!m || !names.has(m[1])) { i = lt + 1; continue; }
    const name = m[1], gt = low.indexOf('>', lt);
    if (gt < 0) break;
    const attrs = src.slice(lt + 1 + name.length, gt);
    const self = () => { const r = [src.slice(lt, gt + 1), src.slice(lt + 1, lt + 1 + name.length), attrs.replace(/\/$/, ''), undefined]; r.index = lt; out.push(r); i = gt + 1; };
    if (voids.has(name)) { self(); continue; }
    const close = absent.has(name) ? -1 : findClose(low, name, gt + 1);
    if (close < 0) { absent.add(name); if (selfIfUnclosed) self(); else i = gt + 1; continue; }
    const cgt = low.indexOf('>', close), end = cgt < 0 ? src.length : cgt + 1;
    const r = [src.slice(lt, end), src.slice(lt + 1, lt + 1 + name.length), attrs, src.slice(gt + 1, close)]; r.index = lt; out.push(r);
    i = end;
  }
  return out;
}
