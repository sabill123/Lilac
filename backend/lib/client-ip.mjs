/* 요청자 IP 판별.
   Render 는 Cloudflare 뒤에 있고, 화면(Vercel)이 /api 를 Render 로 넘긴다. 그래서 X-Forwarded-For 의 "오른쪽에서 n번째"는
   경로마다 뜻이 달라진다(중간 장비 주소가 잡히면 여러 사람이 한 주소로 묶이거나, 한 사람이 요청마다 다른 주소가 된다).
   - CF-Connecting-IP: Cloudflare 에 직접 붙은 상대. 클라이언트가 보내도 Cloudflare 가 덮어쓴다.
     · 브라우저가 Render 로 바로 오면 = 방문자
     · Vercel 을 거치면 = Vercel 서버 주소 (여러 방문자가 함께 쓴다)
   - Vercel 을 거친 요청은 X-Forwarded-For 에서 그 주소 바로 앞이 방문자다(Vercel 이 클라이언트가 보낸 값을 버리고 새로 쓴다).
   방문자 주소(ip)는 Render 로 직접 보내면 꾸밀 수 있으므로, 꾸밀 수 없는 상대 주소(peer)에도 느슨한 상한을 따로 둔다. */
import { isIP, isIPv6 } from 'node:net';

export function v6Prefix64(ip) {
  const bare = ip.split('%')[0];
  const [head, tail = ''] = bare.split('::');
  const h = head ? head.split(':') : [];
  const t = bare.includes('::') && tail ? tail.split(':') : [];
  const groups = bare.includes('::') ? [...h, ...Array(Math.max(0, 8 - h.length - t.length)).fill('0'), ...t] : h;
  return groups.slice(0, 4).map((g) => (parseInt(g || '0', 16) || 0).toString(16)).join(':') + '::/64';
}
/* IPv6 는 /64 로 묶고(한 사람이 블록 하나를 통째로 가진다), IPv4-mapped 는 IPv4 로 본다 */
export function normIp(raw) {
  const ip = String(raw || 'unknown').trim();
  const mapped = ip.match(/^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/i);
  if (mapped) return mapped[1];
  if (isIPv6(ip.split('%')[0])) return v6Prefix64(ip);
  return ip.slice(0, 64);
}
const one = (v) => String(Array.isArray(v) ? v[0] : v || '').trim();
const valid = (v) => isIP(v.split('%')[0]) !== 0;
/* Vercel 이 넘긴 요청에는 x-vercel-* 헤더가 붙는다(이름은 바뀔 수 있어 하나에 기대지 않는다) */
const viaVercel = (headers) => { for (const k in headers) if (k.startsWith('x-vercel-')) return true; return false; };

/** edge: Cloudflare 가 앞에 있는 배포(Render)에서만 true. 그 밖에서는 헤더를 믿지 않고 fallback 을 쓴다. */
export function resolveClient(headers = {}, fallback = 'unknown', edge = false) {
  const base = normIp(fallback);
  if (!edge) return { ip: base, peer: base, via: 'socket' };
  const peerRaw = one(headers['cf-connecting-ip']);
  if (!valid(peerRaw)) return { ip: base, peer: base, via: 'socket' };
  const peer = normIp(peerRaw);
  if (!viaVercel(headers)) return { ip: peer, peer, via: 'direct' };
  const chain = one(headers['x-forwarded-for']).split(',').map((x) => x.trim()).filter(Boolean);
  let i = -1;
  for (let k = chain.length - 1; k >= 0; k--) if (valid(chain[k]) && normIp(chain[k]) === peer) { i = k; break; }
  if (i > 0 && valid(chain[i - 1])) return { ip: normIp(chain[i - 1]), peer, via: 'vercel' };
  return { ip: peer, peer, via: 'direct' };
}
/** 주소는 남기지 않고 경로 모양만 센다(운영에서 판별이 맞는지 확인용) */
export function createShapeLog() {
  const m = new Map();
  return {
    note(headers, via) {
      const n = one(headers['x-forwarded-for']).split(',').filter((x) => x.trim()).length;
      const k = `${via}/xff${n}${one(headers['cf-connecting-ip']) ? '+cf' : ''}${viaVercel(headers) ? '+vercel' : ''}${one(headers['x-forwarded-host']) ? '+fhost' : ''}`;
      if (m.size < 24 || m.has(k)) m.set(k, (m.get(k) || 0) + 1);
    },
    take() { const out = [...m].sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k}:${v}`).join(' '); m.clear(); return out; },
  };
}
