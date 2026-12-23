// 화면 안에서 실행하는 가시성 점검: 글씨와 바탕의 대비, 글씨 크기, 입력칸 테두리·안내글.
// 사진·그라데이션 위 글씨는 바탕색을 알 수 없으므로 img 표시만 한다.
module.exports = function legibilityAudit() {
  const parse = (c) => { const m = c.match(/rgba?\(([^)]+)\)/); if (!m) return [0, 0, 0, 0]; const p = m[1].split(/[ ,/]+/).filter(Boolean).map(parseFloat); return [p[0], p[1], p[2], p[3] === undefined ? 1 : p[3]]; };
  const over = (f, b) => { const a = f[3]; return [f[0] * a + b[0] * (1 - a), f[1] * a + b[1] * (1 - a), f[2] * a + b[2] * (1 - a), 1]; };
  const lum = (c) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]); };
  const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  const hex = (c) => '#' + c.slice(0, 3).map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');
  const bgOf = (el) => { const layers = []; let img = false; let p = el; while (p && p.nodeType === 1) { const s = getComputedStyle(p); if (s.backgroundImage && s.backgroundImage !== 'none') img = true; const c = parse(s.backgroundColor); if (c[3] > 0) { layers.push(c); if (c[3] >= 0.99) break; } p = p.parentElement; } let base = [255, 255, 255, 1]; for (let i = layers.length - 1; i >= 0; i--) base = over(layers[i], base); return { c: base, img }; };
  const vis = (e) => { const r = e.getBoundingClientRect(); if (r.width < 3 || r.height < 3) return 0; let p = e, op = 1; while (p && p.nodeType === 1) { const s = getComputedStyle(p); if (s.display === 'none' || s.visibility === 'hidden') return 0; op *= parseFloat(s.opacity); p = p.parentElement; } return op < 0.05 ? 0 : op; };
  const media = [...document.querySelectorAll('img,video,canvas')].map((m) => m.getBoundingClientRect()).filter((m) => m.width > 40);
  const out = {};
  const add = (k, v) => { const o = out[k]; if (!o) out[k] = { n: 1, ...v }; else { o.n++; if (v.r < o.r) Object.assign(o, v, { n: o.n }); } };
  const cls = (e) => (e && typeof e.className === 'string' ? e.className.trim().split(/\s+/).filter(Boolean) : []);
  const sig = (e) => e.tagName.toLowerCase() + cls(e).slice(0, 2).map((c) => '.' + c).join('') + ' <' + (cls(e.parentElement)[0] || e.parentElement?.tagName.toLowerCase() || '') + ' <' + (cls(e.parentElement?.parentElement)[0] || '');
  const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); const seen = new Set(); let node;
  while ((node = w.nextNode())) {
    const t = node.nodeValue.trim(); if (t.length < 2) continue;
    const e = node.parentElement; if (!e || seen.has(e) || ['SCRIPT', 'STYLE', 'NOSCRIPT', 'OPTION'].includes(e.tagName)) continue; seen.add(e);
    const op = vis(e); if (!op) continue;
    const s = getComputedStyle(e); const fs = parseFloat(s.fontSize); const fw = parseInt(s.fontWeight, 10) || 400;
    const b = bgOf(e); const r0 = e.getBoundingClientRect();
    const onMedia = media.some((m) => r0.left < m.right && r0.right > m.left && r0.top < m.bottom && r0.bottom > m.top && m.width * m.height > r0.width * r0.height);
    const fg = parse(s.color); fg[3] *= op; const fgc = over(fg, b.c); const r = ratio(fgc, b.c);
    const large = fs >= 24 || (fs >= 18.66 && fw >= 700); const need = large ? 3 : 4.5;
    const flags = []; if (r < need) flags.push('대비'); if (fs < 12) flags.push('작음'); if (!flags.length) continue;
    add(sig(e), { r: +r.toFixed(2), fg: hex(fgc), bg: hex(b.c), fs, fw, img: b.img || onMedia, f: flags.join('+'), t: t.slice(0, 18), dis: e.closest('[disabled],[aria-disabled=true]') ? 1 : 0, op: +op.toFixed(2) });
  }
  for (const e of document.querySelectorAll('input:not([type=hidden]):not([type=checkbox]):not([type=radio]):not([type=range]):not([type=file]),textarea,select')) {
    if (!vis(e)) continue; const s = getComputedStyle(e); const b = bgOf(e.parentElement || e); const own = over(parse(s.backgroundColor), b.c);
    // 테두리가 없으면 바깥 감싸는 상자의 테두리를 본다
    const ring = (st) => { const m = /(rgba?\([^)]+\))[^,]*\binset\b/.exec(st.boxShadow || ''); return m && parse(m[1])[3] > 0 ? over(parse(m[1]), b.c) : null; }; // 안쪽 그림자로 그린 테두리·밑줄
    let bc = parseFloat(s.borderTopWidth) > 0 ? over(parse(s.borderTopColor), b.c) : ring(s); let p = e.parentElement;
    for (let i = 0; i < 2 && !bc && p; i++, p = p.parentElement) { const ps = getComputedStyle(p); if (parseFloat(ps.borderTopWidth) > 0) bc = over(parse(ps.borderTopColor), b.c); else if (ring(ps)) bc = ring(ps); else if (parse(ps.backgroundColor)[3] > 0.5) bc = over(parse(ps.backgroundColor), [255, 255, 255, 1]); }
    const rb = Math.max(bc ? ratio(bc, b.c) : 1, ratio(own, b.c));
    if (rb < 3) add('입력테두리 ' + sig(e), { r: +rb.toFixed(2), fg: bc ? hex(bc) : '-', bg: hex(b.c), fs: 0, fw: 0, img: false, f: '테두리', t: (e.placeholder || e.name || e.id || '').slice(0, 14), dis: e.disabled ? 1 : 0, op: 1 });
    if (e.placeholder) { const ph = getComputedStyle(e, '::placeholder'); const pc = over(parse(ph.color), own); const rp = ratio(pc, own); if (rp < 4.5) add('안내글 ' + sig(e), { r: +rp.toFixed(2), fg: hex(pc), bg: hex(own), fs: parseFloat(s.fontSize), fw: 0, img: false, f: '안내글', t: e.placeholder.slice(0, 14), dis: 0, op: 1 }); }
  }
  return out;
};
