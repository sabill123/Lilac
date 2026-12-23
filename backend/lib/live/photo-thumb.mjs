/* 공식 프로필 사진 줄이기.
   공식 사이트 원본은 가로 9,000~12,000px, 최대 26.5MB(운영 2026-12-23)라 휴대폰에서 홈 이미지로만 35MB를 받았다.
   저장된 공식 사진 주소만 받아 정해 둔 너비의 webp로 줄인다. 서버가 512MB라 크기를 먼저 읽고 메모리가 드는 방식은 쓰지 않는다. */
import { progressiveDcPreview } from './progressive-dc.mjs';
export const THUMB_WIDTHS = [160, 480, 960, 1600];
export const MAX_THUMB_SOURCE = 32 * 1024 * 1024;
const FULL_DECODE_PIXELS = 24e6; // 한 번에 전부 풀어야 하는 형식(점진형 JPEG·webp·avif)은 여기까지
const STREAM_PIXELS = 160e6;     // 줄 단위나 1/8로 풀 수 있는 형식
const fail = (status, message) => Object.assign(new Error(message), { status });
let sharpPromise = null;
const loadSharp = () => (sharpPromise ||= import('sharp').then((m) => { m.default.cache(false); m.default.concurrency(1); return m.default; }).catch((e) => { sharpPromise = null; throw e; }));
export function thumbWidth(value) { const n = Number(value); return THUMB_WIDTHS.includes(n) ? n : null; }

/** 원본 하나로 여러 너비를 만든다. → Map(width → {type, buf}) */
export async function resizePhoto(buf, widths) {
  const sharp = await loadSharp();
  const meta = await sharp(buf, { limitInputPixels: STREAM_PIXELS }).metadata();
  const pixels = (meta.width || 0) * (meta.height || 0);
  if (!pixels || pixels > STREAM_PIXELS) throw fail(413, 'Photo too large');
  let open = () => sharp(buf, { sequentialRead: true, limitInputPixels: STREAM_PIXELS }).rotate();
  const whole = meta.isProgressive || !['jpeg', 'png'].includes(meta.format);
  if (whole && pixels > FULL_DECODE_PIXELS) {
    const small = meta.format === 'jpeg' && (meta.orientation || 1) === 1 ? await progressiveDcPreview(buf) : null;
    if (!small) throw fail(413, 'Photo too large');
    const raw = { width: small.width, height: small.height, channels: small.channels };
    open = () => sharp(small.data, { raw });
  }
  const out = new Map();
  for (const width of widths) out.set(width, { type: 'image/webp', buf: await open().resize({ width, withoutEnlargement: true }).webp({ quality: 78 }).toBuffer() });
  return out;
}

export function createThumbs({ fetcher, resize = resizePhoto, workers = 1, maxQueue = 80, maxItems = 260, maxBytes = 12 * 1024 * 1024 }) {
  const cache = new Map(), inflight = new Map(), queue = [];
  let bytes = 0, active = 0;
  const put = (key, value) => {
    const old = cache.get(key); if (old) { bytes -= old.buf.length; cache.delete(key); }
    cache.set(key, value); bytes += value.buf.length;
    while (cache.size > maxItems || bytes > maxBytes) { const k = cache.keys().next().value; bytes -= cache.get(k).buf.length; cache.delete(k); }
  };
  const pump = () => {
    while (active < workers && queue.length) {
      const job = queue.shift(); active++;
      job.run().then(job.resolve, job.reject).finally(() => { active--; pump(); });
    }
  };
  /* 같은 원본은 한 번만 내려받고, 기다리는 너비를 함께 만든다 */
  const jobs = new Map();
  const start = (url, trusted) => {
    if (queue.length >= maxQueue) throw fail(503, 'Thumbnail queue full');
    const job = { widths: new Set(), sealed: false };
    job.promise = new Promise((resolve, reject) => queue.push({ resolve, reject, run: async () => {
      const src = await fetcher(url, { trusted, maxBytes: MAX_THUMB_SOURCE, timeoutMs: 25000 });
      if (!/^image\/(jpeg|png|webp|avif)$/.test(src.type)) throw fail(415, 'Photo type not supported');
      job.sealed = true; if (jobs.get(url) === job) jobs.delete(url);
      const widths = src.buf.length > 2e6 ? THUMB_WIDTHS : [...job.widths]; // 큰 원본은 다시 받지 않도록 한꺼번에
      let made; try { made = await resize(src.buf, widths); } catch (e) { throw e.status ? e : fail(502, 'Thumbnail failed'); }
      for (const [w, t] of made) put(w + '|' + url, t);
      return made;
    } })).finally(() => { if (jobs.get(url) === job) jobs.delete(url); });
    jobs.set(url, job); return job;
  };
  return {
    stats: () => ({ items: cache.size, bytes, queued: queue.length, active }),
    async get(url, width, trusted) {
      const key = width + '|' + url, hit = cache.get(key);
      if (hit) { cache.delete(key); cache.set(key, hit); return hit; }
      if (inflight.has(key)) return inflight.get(key);
      const job = jobs.get(url) || start(url, trusted);
      job.widths.add(width);
      const pending = job.promise.then((made) => made.get(width)).finally(() => inflight.delete(key));
      inflight.set(key, pending); pump();
      return pending;
    },
  };
}
