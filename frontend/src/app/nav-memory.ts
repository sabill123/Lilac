/* 보던 자리 기억 — 목록에서 상세로 갔다가 뒤로 돌아오면 필터·더보기 개수·스크롤 위치를 되살린다.
   · 방문 기록 항목마다 번호를 붙여(history.state.lilacNav) 새 이동인지, 되돌아온 것(뒤로·앞으로·새로고침)인지 구분한다.
   · 화면을 떠나기 직전의 스크롤 위치와 화면이 맡긴 목록 상태를 그 번호에 묶어 둔다.
   · 탭을 닫으면 사라진다(sessionStorage). 저장에 실패해도 화면은 그대로 동작한다. */
interface Entry { y: number; lists: Record<string, Record<string, unknown>> }
const KEY = 'lilac.nav.v1';
const KEEP = 30;

let store: Record<string, Entry> = {};
let seq = 0;
try {
  const raw = JSON.parse(sessionStorage.getItem(KEY) || 'null');
  if (raw && typeof raw === 'object' && raw.store && typeof raw.seq === 'number') { store = raw.store; seq = raw.seq; }
} catch { /* 처음이거나 저장소를 못 쓰는 환경 */ }

let cur = -1;
let returning = false;
let lastY = 0;
let timer: ReturnType<typeof setTimeout> | undefined;

const entry = () => (store[cur] ??= { y: 0, lists: {} });
function persist() {
  clearTimeout(timer);
  timer = setTimeout(() => {
    const keys = Object.keys(store).map(Number).sort((a, b) => b - a);
    keys.slice(KEEP).forEach((k) => { delete store[k]; });
    try { sessionStorage.setItem(KEY, JSON.stringify({ store, seq })); } catch { /* 가득 찼으면 이번 것은 기억하지 않는다 */ }
  }, 120);
}

if (typeof window !== 'undefined') {
  try { history.scrollRestoration = 'manual'; } catch { /* 일부 내장 브라우저 */ }
  window.addEventListener('scroll', () => { lastY = window.scrollY; }, { passive: true });
  window.addEventListener('pagehide', () => { if (cur >= 0) { entry().y = lastY; try { sessionStorage.setItem(KEY, JSON.stringify({ store, seq })); } catch { /* 무시 */ } } });
}

/* 경로를 그리기 직전에 부른다. back 이면 되돌아온 화면이고 y 는 그때 보던 스크롤 위치다. */
export function navEnter(): { back: boolean; y: number } {
  if (cur >= 0) entry().y = lastY;
  const st = history.state as { lilacNav?: unknown } | null;
  const idx = st && typeof st.lilacNav === 'number' ? st.lilacNav : -1;
  if (idx >= 0 && idx === cur) { persist(); return { back: false, y: 0 }; } /* 같은 화면을 다시 그림(언어 변경 등) — 목록 상태는 유지 */
  if (idx >= 0) {
    returning = true; cur = idx;
    persist();
    return { back: true, y: store[cur]?.y || 0 };
  }
  returning = false; cur = ++seq;
  delete store[cur];
  try { history.replaceState({ ...(st || {}), lilacNav: cur }, ''); } catch { /* 기록을 못 고치면 이번 화면은 기억하지 않는다 */ }
  persist();
  return { back: false, y: 0 };
}

/* 그린 뒤 스크롤을 되돌린다. 내용이 늦게 차는 화면을 위해 잠깐 기다리되, 사용자가 손대면 바로 그만둔다. */
export function navRestoreScroll(y: number, alive: () => boolean) {
  if (!(y > 0)) return;
  let stop = false;
  const cancel = () => { stop = true; };
  window.addEventListener('wheel', cancel, { passive: true, once: true });
  window.addEventListener('touchstart', cancel, { passive: true, once: true });
  window.addEventListener('keydown', cancel, { once: true });
  const started = Date.now();
  const tick = () => {
    if (stop || !alive()) return;
    const max = document.documentElement.scrollHeight - window.innerHeight;
    window.scrollTo({ top: Math.min(y, Math.max(0, max)) });
    if (max >= y - 4 || Date.now() - started > 2500) return;
    setTimeout(tick, 120);
  };
  tick();
}

/* 목록 화면이 맡기는 상태. 되돌아온 화면이면 지난 값을 돌려주고, 새로 들어온 화면이면 처음 값으로 시작한다.
   값을 바꾼 뒤 save() 를 부르면 이 방문 기록 항목에 묶여 저장된다. */
export function listMemory<T extends Record<string, unknown>>(name: string, init: T): T & { save(): void } {
  const saved = returning ? store[cur]?.lists?.[name] : null;
  const state = { ...init } as T & { save(): void };
  if (saved && typeof saved === 'object') {
    for (const k of Object.keys(init)) { if (typeof saved[k] === typeof init[k]) (state as Record<string, unknown>)[k] = saved[k]; }
  }
  Object.defineProperty(state, 'save', {
    enumerable: false,
    value: () => { if (cur < 0) return; const out: Record<string, unknown> = {}; for (const k of Object.keys(init)) out[k] = (state as Record<string, unknown>)[k]; entry().lists[name] = out; persist(); },
  });
  return state;
}
