/* 새 댓글 알림 — 브라우저 표준 웹 푸시(RFC 8030·8291·8292). 유료 서비스나 새 패키지를 쓰지 않는다.
 *
 * - 알림 켜기는 로그인한 본인이 자기 브라우저에서만 할 수 있다. 구독 정보는 user/{id}/push 에 두어 탈퇴할 때 폴더째 지워진다.
 * - 내용은 브라우저 공개키로 암호화해서 보낸다. 중계 서버(구글·애플·모질라)는 글 제목을 읽지 못한다.
 * - 보내는 주소는 아래 네 곳뿐이다. 구독 정보로 아무 주소나 부르게 만들 수 없다.
 * - 서명 키는 처음 필요할 때 한 번 만들어 서버 저장소에 둔다. 화면에는 공개키만 준다. */
import { createCipheriv, createECDH, createPrivateKey, generateKeyPairSync, hkdfSync, randomBytes, sign } from 'node:crypto';

const HOSTS = [/^fcm\.googleapis\.com$/, /^updates\.push\.services\.mozilla\.com$/, /^(?:[a-z0-9-]+\.)*push\.apple\.com$/, /^(?:[a-z0-9-]+\.)*notify\.windows\.com$/];
const MAX_DEVICES = 5;
const GAP_MS = 60_000;
const b64 = (b) => Buffer.from(b).toString('base64url');
const raw = (s) => Buffer.from(String(s || ''), 'base64url');

export function validSubscription(x) {
  if (!x || typeof x !== 'object' || typeof x.endpoint !== 'string' || x.endpoint.length > 800) return null;
  let u;
  try { u = new URL(x.endpoint); } catch { return null; }
  if (u.protocol !== 'https:' || u.port || u.username || u.password || !HOSTS.some((h) => h.test(u.hostname))) return null;
  const key = raw(x.keys?.p256dh), auth = raw(x.keys?.auth);
  if (key.length !== 65 || key[0] !== 4 || auth.length !== 16) return null;
  /* 곡선 위의 점인지까지 확인한다 */
  try { const e = createECDH('prime256v1'); e.generateKeys(); e.computeSecret(key); } catch { return null; }
  return { endpoint: u.href, p256dh: b64(key), auth: b64(auth) };
}

/** RFC 8291 aes128gcm. salt·서버 키는 시험에서만 고정한다 */
export function encrypt(text, sub, { salt = randomBytes(16), privateKey = null } = {}) {
  const e = createECDH('prime256v1');
  if (privateKey) e.setPrivateKey(privateKey); else e.generateKeys();
  const mine = e.getPublicKey(), theirs = raw(sub.p256dh);
  const ikm = Buffer.from(hkdfSync('sha256', e.computeSecret(theirs), raw(sub.auth), Buffer.concat([Buffer.from('WebPush: info\0'), theirs, mine]), 32));
  const cek = Buffer.from(hkdfSync('sha256', ikm, salt, Buffer.from('Content-Encoding: aes128gcm\0'), 16));
  const nonce = Buffer.from(hkdfSync('sha256', ikm, salt, Buffer.from('Content-Encoding: nonce\0'), 12));
  const c = createCipheriv('aes-128-gcm', cek, nonce);
  const body = Buffer.concat([c.update(Buffer.from(text)), c.update(Buffer.from([2])), c.final(), c.getAuthTag()]);
  const head = Buffer.alloc(21);
  salt.copy(head, 0); head.writeUInt32BE(4096, 16); head[20] = mine.length;
  return Buffer.concat([head, mine, body]);
}

export function vapidHeader(endpoint, keys, subject, now = Date.now()) {
  const part = (o) => b64(JSON.stringify(o));
  const text = `${part({ typ: 'JWT', alg: 'ES256' })}.${part({ aud: new URL(endpoint).origin, exp: Math.floor(now / 1000) + 12 * 3600, sub: subject })}`;
  const sig = sign('sha256', Buffer.from(text), { key: createPrivateKey({ key: keys.jwk, format: 'jwk' }), dsaEncoding: 'ieee-p1363' });
  return `vapid t=${text}.${b64(sig)}, k=${keys.publicKey}`;
}

export function createPush({ readJson, writeJson, withLock, requireUser, userPath, subject = 'https://lilac-wheat.vercel.app', fetchImpl = fetch, now = Date.now }) {
  let keys = null;
  const loadKeys = () => (keys ? Promise.resolve(keys) : withLock('push:keys', async () => {
    if (keys) return keys;
    const saved = await readJson('social/push-key', null);
    if (saved?.jwk?.d && saved.publicKey) return (keys = saved);
    const jwk = generateKeyPairSync('ec', { namedCurve: 'P-256' }).privateKey.export({ format: 'jwk' });
    keys = { jwk, publicKey: b64(Buffer.concat([Buffer.from([4]), raw(jwk.x), raw(jwk.y)])), at: new Date(now()).toISOString() };
    await writeJson('social/push-key', keys);
    return keys;
  }));
  const key = (uid) => userPath(uid, 'push');
  const load = async (uid) => { const x = await readJson(key(uid), []); return Array.isArray(x) ? x : []; };
  const edit = (uid, fn) => withLock(`push:${uid}`, async () => { const next = fn(await load(uid)); await writeJson(key(uid), next); return next; });
  const last = new Map();

  async function sendOne(uid, sub, text) {
    const k = await loadKeys();
    const r = await fetchImpl(sub.endpoint, {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(8000),
      headers: { TTL: '86400', Urgency: 'normal', 'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream', Authorization: vapidHeader(sub.endpoint, k, subject, now()) },
      body: encrypt(text, sub),
    });
    /* 사용자가 브라우저에서 끈 구독은 바로 지운다 */
    if (r.status === 404 || r.status === 410) { await edit(uid, (l) => l.filter((x) => x.endpoint !== sub.endpoint)); return 'gone'; }
    return r.ok ? 'sent' : 'failed';
  }
  /** 새 댓글을 글쓴이와 그 댓글 묶음에 있던 사람에게 알린다. 댓글 내용과 쓴 사람은 넣지 않는다(잠금 화면에 보이므로) */
  async function reply({ board, no, title, to }) {
    const out = { sent: 0, gone: 0, failed: 0, skipped: 0 };
    for (const uid of new Set(to)) {
      const mark = `${uid}|${board}/${no}`;
      if (now() - (last.get(mark) || 0) < GAP_MS) { out.skipped++; continue; }
      const subs = await load(uid);
      if (!subs.length) continue;
      last.set(mark, now());
      if (last.size > 5000) for (const [k, t] of last) if (now() - t > GAP_MS) last.delete(k);
      for (const s of subs) {
        const ja = s.lang === 'ja';
        const text = JSON.stringify({ t: ja ? '新しいコメントがあります' : '새 댓글이 달렸습니다', b: String(title || '').slice(0, 80), u: `/#/community/${encodeURIComponent(board)}/${no}`, k: `cm:${board}/${no}` });
        const r = await sendOne(uid, s, text).catch(() => 'failed');
        out[r]++;
      }
    }
    return out;
  }
  function register(app) {
    app.get('/api/push', requireUser(async (req, res) => res.set('Cache-Control', 'private,no-store').json({ key: (await loadKeys()).publicKey, devices: (await load(req.user.id)).length })));
    app.post('/api/push', requireUser(async (req, res) => {
      const sub = validSubscription(req.body?.subscription);
      if (!sub) return res.status(400).json({ error: '이 브라우저의 알림 정보를 확인할 수 없습니다', code: 'INVALID_INPUT' });
      const list = await edit(req.user.id, (l) => [{ ...sub, lang: req.body?.lang === 'ja' ? 'ja' : 'ko', at: new Date(now()).toISOString() }, ...l.filter((x) => x.endpoint !== sub.endpoint)].slice(0, MAX_DEVICES));
      res.json({ ok: true, devices: list.length });
    }));
    app.delete('/api/push', requireUser(async (req, res) => {
      const e = String(req.body?.endpoint || '');
      const list = await edit(req.user.id, (l) => l.filter((x) => x.endpoint !== e));
      res.json({ ok: true, devices: list.length });
    }));
  }
  return { register, reply, loadKeys };
}
