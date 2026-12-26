// 새 댓글 알림: 암호화가 표준 예제와 같은지, 허용한 주소로만 보내는지, 받을 사람이 맞는지, 끊긴 구독을 지우는지 본다. 네트워크는 쓰지 않는다.
import assert from 'node:assert/strict';
import { createECDH, createPublicKey, randomBytes, verify } from 'node:crypto';
import { createPush, encrypt, validSubscription, vapidHeader } from '../backend/lib/push.mjs';
let n = 0; const check = (name, ok) => { assert.ok(ok, name); n++; };
const raw = (s) => Buffer.from(s, 'base64url');
// RFC 8291 부록 A
const rfc = { p256dh: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4', auth: 'BTBZMqHH6r4Tts7J_aSIgg' };
check('RFC 8291 예제와 암호문이 같다', encrypt('When I grow up, I want to be a watermelon', rfc, { salt: raw('DGv6ra1nlYgDCS1FRnbzlw'), privateKey: raw('yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw') }).toString('base64url') === 'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN');
const client = () => { const e = createECDH('prime256v1'); e.generateKeys(); return { p256dh: e.getPublicKey().toString('base64url'), auth: randomBytes(16).toString('base64url') }; };
const sub = (endpoint) => ({ endpoint, keys: client() });
for (const u of ['https://fcm.googleapis.com/fcm/send/a', 'https://updates.push.services.mozilla.com/wpush/v2/a', 'https://web.push.apple.com/a', 'https://db5p.notify.windows.com/w/?token=a']) check('허용 ' + u, validSubscription(sub(u)));
for (const u of ['http://fcm.googleapis.com/a', 'https://fcm.googleapis.com.evil.com/a', 'https://127.0.0.1/a', 'https://evilpush.apple.com.co/a', 'https://a@fcm.googleapis.com/a', 'https://fcm.googleapis.com:8443/a', 'https://xnotify.windows.com/a', 'nope']) check('거절 ' + u, !validSubscription(sub(u)));
check('곡선 밖의 키는 받지 않는다', !validSubscription({ endpoint: 'https://fcm.googleapis.com/a', keys: { p256dh: Buffer.concat([Buffer.from([4]), Buffer.alloc(64, 7)]).toString('base64url'), auth: rfc.auth } }));

const store = new Map(), locks = new Map(), sent = [];
let status = 201, time = 1e12;
const deps = {
  readJson: async (k, d) => (store.has(k) ? structuredClone(store.get(k)) : d), writeJson: async (k, v) => void store.set(k, structuredClone(v)),
  withLock: (k, fn) => { const p = (locks.get(k) || Promise.resolve()).then(fn); locks.set(k, p.catch(() => {})); return p; },
  requireUser: (h) => async (req, res) => (req.user ? h(req, res) : res.status(401).json({})), userPath: (u, x) => `user/${u}/${x}`,
  fetchImpl: async (url, o) => { sent.push({ url, ...o }); return { status, ok: status < 300 }; }, now: () => time,
};
const push = createPush(deps), routes = {};
push.register({ get: (p, h) => (routes.get = h), post: (p, h) => (routes.post = h), delete: (p, h) => (routes.del = h) });
const call = async (h, req) => { const r = { code: 200, set() { return r; }, status(c) { r.code = c; return r; }, json(b) { r.body = b; return r; } }; await h(req, r); return r; };
check('로그인하지 않으면 401', (await call(routes.get, {})).code === 401);
const pub = (await call(routes.get, { user: { id: 'a' } })).body.key;
check('공개키만 준다', raw(pub).length === 65 && !JSON.stringify((await call(routes.get, { user: { id: 'a' } })).body).includes(store.get('social/push-key').jwk.d));
check('다시 켜도 키가 같다', (await createPush(deps).loadKeys()).publicKey === pub);
const h = vapidHeader('https://fcm.googleapis.com/x', store.get('social/push-key'), 'https://lilac-wheat.vercel.app', time);
const [, jwt] = h.match(/^vapid t=([^,]+), k=/), [a, b, c] = jwt.split('.');
check('서명이 맞고 받는 곳·만료가 들어 있다', verify('sha256', Buffer.from(`${a}.${b}`), { key: createPublicKey({ key: store.get('social/push-key').jwk, format: 'jwk' }), dsaEncoding: 'ieee-p1363' }, raw(c)) && JSON.parse(raw(b)).aud === 'https://fcm.googleapis.com' && JSON.parse(raw(b)).exp <= time / 1000 + 86400);
check('엉뚱한 구독은 400', (await call(routes.post, { user: { id: 'a' }, body: { subscription: sub('https://example.com/x') } })).code === 400);
for (let i = 0; i < 7; i++) await call(routes.post, { user: { id: 'a' }, body: { lang: i % 2 ? 'ja' : 'ko', subscription: sub('https://fcm.googleapis.com/a' + i) } });
check('기기는 다섯 대까지', store.get('user/a/push').length === 5);
await call(routes.post, { user: { id: 'b' }, body: { subscription: sub('https://web.push.apple.com/b') } });
let r = await push.reply({ board: 'fanclub', no: 3, title: '질문', to: ['a', 'a', 'nobody'] });
check('켠 사람에게만 기기마다 한 번', r.sent === 5 && sent.length === 5 && sent.every((x) => x.url.startsWith('https://fcm') && x.redirect === 'error'));
check('본문은 암호문이라 제목이 보이지 않는다', sent.every((x) => !x.body.includes(Buffer.from('질문'))));
check('같은 글 연속 댓글은 1분에 한 번만', (await push.reply({ board: 'fanclub', no: 3, title: '질문', to: ['a'] })).skipped === 1 && sent.length === 5);
time += 61_000; status = 410;
r = await push.reply({ board: 'fanclub', no: 3, title: '질문', to: ['a'] });
check('끊긴 구독은 지운다', r.gone === 5 && store.get('user/a/push').length === 0 && store.get('user/b/push').length === 1);
await call(routes.del, { user: { id: 'b' }, body: { endpoint: 'https://web.push.apple.com/b' } });
check('끄면 남지 않는다', store.get('user/b/push').length === 0);
console.log(`push OK (${n})`);
