// 사진·그라데이션 위 글씨의 대비를 화면 픽셀로 잰다: 글씨만 투명하게 만들고(그림자는 남김) 글씨가 놓인 자리의 픽셀과 글씨색을 비교한다.
// p10 = 글씨 자리에서 가장 나쁜 쪽 10% 지점의 대비.
const collect = () => {
  const parse = (c) => { const m = c.match(/rgba?\(([^)]+)\)/); if (!m) return [0, 0, 0, 0]; const p = m[1].split(/[ ,/]+/).filter(Boolean).map(parseFloat); return [p[0], p[1], p[2], p[3] === undefined ? 1 : p[3]]; };
  const cls = (e) => (e && typeof e.className === 'string' ? e.className.trim().split(/\s+/).filter(Boolean) : []);
  const media = [...document.querySelectorAll('img,video,canvas')].map((m) => m.getBoundingClientRect()).filter((m) => m.width > 40 && m.height > 40);
  const out = []; const seen = new Set(); const W = document.documentElement.clientWidth;
  const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); let n;
  while ((n = w.nextNode())) {
    if (n.nodeValue.trim().length < 2) continue; const e = n.parentElement; if (!e || seen.has(e) || ['SCRIPT', 'STYLE', 'NOSCRIPT', 'OPTION'].includes(e.tagName)) continue; seen.add(e);
    let p = e, op = 1, grad = false, solid = false, hidden = false, fixed = false;
    while (p && p.nodeType === 1) { const s = getComputedStyle(p); if (s.display === 'none' || s.visibility === 'hidden') { hidden = true; break; } op *= parseFloat(s.opacity); if (s.position === 'fixed') fixed = true; if (!solid) { if (/gradient|url/.test(s.backgroundImage)) grad = true; if (parse(s.backgroundColor)[3] >= 0.99) solid = true; } p = p.parentElement; }
    if (hidden || op < 0.05 || fixed) continue;
    const r = document.createRange(); r.selectNodeContents(n); const rects = [...r.getClientRects()].filter((q) => q.width > 3 && q.height > 3 && q.left >= 0 && q.right <= W + 1 && q.top + scrollY >= 0); if (!rects.length) continue;
    const q = rects[0]; const on = media.some((m) => q.left < m.right && q.right > m.left && q.top < m.bottom && q.bottom > m.top);
    if (!on && !grad) continue;
    const top = document.elementFromPoint(Math.min(W - 1, q.left + q.width / 2), q.top + q.height / 2);
    const inView = q.top >= 0 && q.bottom <= innerHeight; if (inView && top && !(top === e || e.contains(top) || top.contains(e))) continue;
    const s = getComputedStyle(e); const c = parse(s.color); c[3] *= op;
    out.push({ k: e.tagName.toLowerCase() + cls(e).slice(0, 2).map((x) => '.' + x).join('') + ' <' + (cls(e.parentElement)[0] || ''), t: n.nodeValue.trim().slice(0, 20), c, fs: parseFloat(s.fontSize), fw: parseInt(s.fontWeight, 10) || 400, dis: !!e.closest('[disabled],[aria-disabled=true]'), rects: rects.slice(0, 4).map((x) => [x.left, x.top + scrollY, x.width, x.height]) });
  }
  return out;
};
const measure = async ([src, items]) => {
  const img = new Image(); img.src = src; await img.decode(); const cv = document.createElement('canvas'); cv.width = img.naturalWidth; cv.height = img.naturalHeight; const g = cv.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0);
  const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; const lum = (r, a, b) => 0.2126 * f(r) + 0.7152 * f(a) + 0.0722 * f(b);
  return items.map((it) => { const all = []; for (const [x, y, w, h] of it.rects) { const y0 = Math.max(0, Math.round(y + h * 0.18)), hh = Math.max(1, Math.round(h * 0.64)); if (y0 + hh > cv.height) continue; const d = g.getImageData(Math.max(0, Math.round(x)), y0, Math.max(1, Math.round(w)), hh).data; for (let i = 0; i < d.length; i += 8) { const a = it.c[3]; const bl = lum(d[i], d[i + 1], d[i + 2]); const tl = lum(it.c[0] * a + d[i] * (1 - a), it.c[1] * a + d[i + 1] * (1 - a), it.c[2] * a + d[i + 2] * (1 - a)); all.push((Math.max(bl, tl) + 0.05) / (Math.min(bl, tl) + 0.05)); } }
    if (!all.length) return null; all.sort((a, b) => a - b); const large = it.fs >= 24 || (it.fs >= 18.66 && it.fw >= 700); return { k: it.k, t: it.t, fs: it.fs, dis: it.dis, need: large ? 3 : 4.5, p10: +all[Math.floor(all.length * 0.1)].toFixed(2), mid: +all[all.length >> 1].toFixed(2) }; }).filter(Boolean);
};
// 첫 화면(viewport) 기준. fullPage 를 켜면 문서 전체를 잰다.
module.exports = async function photoTextAudit(page, { fullPage = false } = {}) {
  await page.evaluate(() => window.scrollTo(0, 0)); const items = await page.evaluate(collect); if (!items.length) return [];
  const st = await page.addStyleTag({ content: '*,*::before,*::after,*::placeholder{-webkit-text-fill-color:transparent!important;caret-color:transparent!important}' });
  const buf = await page.screenshot({ fullPage, type: 'png', scale: 'css' }); await st.evaluate((e) => e.remove());
  return page.evaluate(measure, ['data:image/png;base64,' + buf.toString('base64'), items]);
};
