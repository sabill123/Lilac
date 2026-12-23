/**
 * 일본어 읽기(요미) 자동 생성
 *
 * 왜 필요한가
 *   「花に亡霊」을 "하나니보레이"로 검색하려면 한자의 읽기를 알아야 한다.
 *   별칭을 손으로 적으면 신곡·미등록곡은 영원히 검색되지 않는다.
 *   형태소 분석기로 읽기를 자동 생성하면 어떤 일본어 텍스트든 대응된다.
 *
 * 사전은 이 프로세스에 올리지 않는다(이유는 readings-worker.mjs). 새 제목이 있을 때만 별도 프로세스가 읽고 끝난다.
 */
import { fork } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const WORKER = path.join(path.dirname(fileURLToPath(import.meta.url)), 'readings-worker.mjs');
const READ_RSS_LIMIT = 230 * 1048576;
const hiraToKata = (s) => s.replace(/[ぁ-ん]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 0x60));

/** 일본어 텍스트 → 가타카나 읽기. 읽기를 못 찾은 토큰은 원문을 유지한다(영문·기호 등) */
export function toReading(text, tokenizer) {
  if (!tokenizer || !text) return '';
  try {
    return tokenizer.tokenize(String(text)).map((t) => t.reading || hiraToKata(t.surface_form)).join('');
  } catch { return ''; }
}

/**
 * 하나의 텍스트에서 나올 수 있는 읽기 후보들
 *  - 형태소 분석 읽기
 *  - 원문에 이미 들어있는 가나
 * 곡 제목은 사전과 다른 특수 읽기(晴る=ハル)가 흔해 후보를 여러 개 둔다.
 * 분석기가 없으면 원문에 있는 가나만 돌려준다.
 */
export function readingVariants(text, tokenizer = null) {
  const out = new Set();
  const r = toReading(text, tokenizer);
  if (r) out.add(r);
  const kanaOnly = String(text).replace(/[^ぁ-んァ-ヶー]/g, '');
  if (kanaOnly.length >= 2) out.add(hiraToKata(kanaOnly));
  return [...out];
}

/** 여러 제목을 한 번에 읽는다. 실패하면 null(호출부가 다음 차례에 다시 시도한다) */
export function readTitles(texts, { timeoutMs = 90_000, log = console, rss = () => process.memoryUsage.rss() } = {}) {
  if (!texts.length) return Promise.resolve([]);
  /* 읽는 동안 별도 프로세스가 약 240MB를 쓴다. 서버가 이미 많이 쓰고 있으면 다음 차례로 미룬다(512MB 안에서 둘이 함께 돌아야 한다) */
  if (rss() > READ_RSS_LIMIT) { log.warn('[readings]', `메모리 여유가 없어 새 제목 ${texts.length}건을 다음에 읽습니다`); return Promise.resolve(null); }
  return new Promise((resolve) => {
    let child, done = false;
    const end = (value, note) => {
      if (done) return;
      done = true; clearTimeout(timer);
      if (note) log.warn('[readings]', note);
      try { child?.kill('SIGKILL'); } catch { /* 이미 끝남 */ }
      resolve(value);
    };
    const timer = setTimeout(() => end(null, `읽기 시간 초과(${texts.length}건)`), timeoutMs);
    try {
      /* 부모의 실행 옵션(메모리 상한·미리 불러오기)은 물려주지 않는다 */
      child = fork(WORKER, [], { execArgv: ['--max-old-space-size=96', '--expose-gc'], stdio: ['ignore', 'inherit', 'inherit', 'ipc'] });
    } catch (e) { return end(null, e.message); }
    child.once('error', (e) => end(null, e.message));
    child.once('exit', (code) => end(null, `읽기 프로세스가 끝났습니다(${code})`));
    child.once('message', (m) => {
      if (!Array.isArray(m?.readings) || m.readings.length !== texts.length) return end(null, m?.error || '읽기 결과 오류');
      log.log(`[readings] 새 제목 ${texts.length}건 읽음 (별도 프로세스 최고 ${m.peakMb}MB)`);
      end(m.readings);
    });
    child.send({ texts }, (e) => { if (e) end(null, e.message); });
  });
}
