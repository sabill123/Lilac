/* Vercel 함수: /schedule/… (vercel.json 라우트). 검색용 일정 페이지·RSS·캘린더를 백엔드의 공개 조회로 만든다. */
import { createScheduleHandler } from '../frontend/schedule-pages.mjs';
const API = 'https://lilac-api-401k.onrender.com/api/live/';
export default createScheduleHandler({
  load: async (kind, edition) => {
    const r = await fetch(`${API}${kind}?edition=${edition}`, { signal: AbortSignal.timeout(35000), redirect: 'error' });
    if (!r.ok) throw new Error(`${kind} ${r.status}`);
    return r.json();
  },
});
