/* 세이자쿠(静寂): 화면 요소를 한꺼번에 말고 차례로 보여 준다.
   #page 에 새로 들어온 구획·카드가 화면에 들어올 때 한 번만 떠오른다.
   움직임 줄이기 설정이면 아무것도 하지 않는다. 홈의 전체 화면 구성은 대상이 아니다. */
const TARGETS = '.pdp-sec, .me-feature, .fct, .fb-list > *, .fb-more-posts, .pd-cmts, .me-price-detail, .ht-card, .rt-toc, .rt-series';
export function startZen() {
  const page = document.getElementById('page');
  if (!page || !('IntersectionObserver' in window) || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const seen = new WeakSet<Element>();
  const io = new IntersectionObserver((entries) => {
    let k = 0;
    for (const e of entries) {
      if (!e.isIntersecting) continue;
      const el = e.target as HTMLElement;
      el.style.transitionDelay = `${Math.min(k++, 5) * 60}ms`;
      el.classList.add('is-in');
      io.unobserve(el);
      window.setTimeout(() => { el.style.transitionDelay = ''; el.classList.remove('zn-reveal', 'is-in'); }, 900);
    }
  }, { rootMargin: '0px 0px -6% 0px', threshold: 0.05 });
  let queued = false;
  const scan = () => {
    queued = false;
    const top = innerHeight;
    page.querySelectorAll<HTMLElement>(TARGETS).forEach((el) => {
      if (seen.has(el)) return;
      seen.add(el);
      /* 이미 화면 위쪽에 보이는 것은 그대로 둔다(늦게 온 데이터로 깜빡이지 않게) */
      const r = el.getBoundingClientRect();
      if (r.top < top * 0.55 || r.height === 0) return;
      el.classList.add('zn-reveal');
      io.observe(el);
    });
  };
  new MutationObserver(() => { if (!queued) { queued = true; requestAnimationFrame(scan); } }).observe(page, { childList: true, subtree: true });
  scan();
}
