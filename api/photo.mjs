/* Vercel 함수: /api/live/img?w=…&u=… (vercel.json 라우트). 나머지 /api 는 백엔드로 간다. */
import { createPhotoHandler } from '../backend/lib/live/photo-function.mjs';
const LIST = 'https://lilac-api-401k.onrender.com/api/live/photo-sources';
export default createPhotoHandler({
  loadSources: async () => {
    const r = await fetch(LIST, { signal: AbortSignal.timeout(8000), redirect: 'error' });
    if (!r.ok) throw new Error('photo list ' + r.status);
    return (await r.json()).urls;
  },
});
