/** Read-only local browser check. Same Playwright setup as verify-cover-stage.mjs. */
import {createRequire} from 'node:module';
import {writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const {chromium}=createRequire(import.meta.url)('playwright');
const url=new URL(process.argv[2]||'http://127.0.0.1:5357/');
assert.ok(['localhost','127.0.0.1'].includes(url.hostname));
const browser=await chromium.launch({channel:process.env.CHROME_CHANNEL||'chrome'});
const pages=['','search','search?q=Vaundy','community','community/mrs-green-apple','community/bts','fanclub','fanclub/mrs-green-apple','concerts','news','goods','artists','artist/mrs-green-apple','howto','howto/kr2jp','my','login','signup','chart','assist','goods?q=Vaundy','concerts/festivals'];
const failures=[],small=new Set(),clipped=new Set();let checked=0;
const dir=process.env.CONTROL_AUDIT_DIR;
async function verify(locale){
  const p=await browser.newPage({viewport:{width:1440,height:900},locale,reducedMotion:'reduce'});
  p.setDefaultTimeout(15000);
  p.on('pageerror',e=>failures.push(e.message));
  await p.goto(url.href+'#/',{waitUntil:'domcontentloaded'});
  await p.waitForSelector('#hdr[data-on-cover]');
  await p.fill('#headerQuery','Vaundy');
  await p.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  const colors=await p.evaluate(()=>['.header-search','#headerQuery','.header-search button','.header-search button svg'].map(s=>{const e=getComputedStyle(document.querySelector(s));return [e.color,e.backgroundColor]}));
  assert.notEqual(colors[0][1],colors[1][0]);assert.notEqual(colors[2][1],colors[3][0]);
  await p.click('.header-search button');await p.waitForSelector('#searchQuery');assert.equal(await p.inputValue('#searchQuery'),'Vaundy');
  await p.click('#productMenuToggle');await p.waitForSelector('#productMenu[open]');assert.equal(await p.locator('[data-menu-close]').evaluate(e=>document.activeElement===e),true);
  await p.keyboard.press('Escape');await p.waitForSelector('#productMenu:not([open])',{state:'attached'});
  assert.equal(await p.locator('#productMenuToggle').evaluate(e=>document.activeElement===e),true);
  await p.setViewportSize({width:320,height:700});await p.click('#edBtn');await p.waitForSelector('#edMenu:not([hidden])');
  const ed=await p.locator('#edMenu').boundingBox();assert.ok(ed.x>=0&&ed.x+ed.width<=320);await p.keyboard.press('Escape');
  await p.click('.hdr-login');await p.waitForSelector('.task-auth');await p.click('.m-search');await p.waitForSelector('#searchQuery');
  const routes=[...pages];
  for(const path of routes){
    await p.goto(url.href+'#/'+path,{waitUntil:'domcontentloaded'});await p.waitForSelector('#page.is-ready');
    // Discover real detail URLs, not test-only slugs. Each language edition has its own inventory.
    const child={'community/mrs-green-apple':'community/mrs-green-apple/','concerts':'concert/','goods':'release/'}[path];
    if(child){const route=await p.locator('#page a[href]').evaluateAll((nodes,prefix)=>nodes.map(a=>a.hash.slice(2)).find(s=>s.startsWith(prefix)&&!s.endsWith('/write')),child);if(route)routes.push(route)}
    for(const width of [320,361,375,414,768,1101,1221,1241,1321,1440]){
      await p.setViewportSize({width,height:width<700?812:900});
      const r=await p.evaluate(async()=>{
        await document.fonts.ready;await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
        const doc=document.documentElement,fail=[],undersized=[],clip=[];
        if(doc.scrollWidth>doc.clientWidth+1)fail.push('overflow '+(doc.scrollWidth-doc.clientWidth));
        const heads=document.querySelector('.fb-heads');if(heads&&heads.scrollWidth>heads.clientWidth+1&&heads.children.length<=7)fail.push('board filters cut off');
        const nodes=[...document.querySelectorAll('#hdr .hdr-in :is(a,button):not(dialog *), #mnav a, #page :is(button,.btn,.tl-btn,.v2-btn,.ah-actions a,.pg-b,.chip,.cover-community,.cover-member,.cover-mobile-select select)')];
        for(const el of nodes){const r=el.getBoundingClientRect();if(!r.width||!r.height||getComputedStyle(el).visibility==='hidden')continue;
          const name=el.id||el.className||el.parentNode.className||el.tagName;
          if(el.closest('#hdr')&&(r.x<0||r.right>doc.clientWidth+1||r.bottom>74||r.width<43.9||r.height<43.9))fail.push(['header',name,r.x,r.width,r.height]);
          if((r.height<43.9||r.width<43.9)&&!el.matches('.pcard-title button,.pcard-art,.ht-hit,.shelf-art,.trow-art,.ocard-art,.pg-gap'))undersized.push(`${name} ${Math.round(r.width)}x${Math.round(r.height)}`);
          if(el.scrollWidth>el.clientWidth+2&&!el.matches('select,.pcard-title button,.ht-hit,.cover-tabs button,.shelf-art,.pcard-art,.trow-art,.crow-art,.ocard-art'))clip.push(name+':'+(el.scrollWidth-el.clientWidth));
        }
        return {fail,undersized,clip,lang:doc.lang};
      });
      if(!r.lang.startsWith(locale.slice(0,2)))failures.push([locale,path,'lang',r.lang]);
      if(r.fail.length)failures.push([locale,path,width,r.fail]);
      for(const el of r.undersized)small.add(path+' '+el);for(const el of r.clip)clipped.add(path+' '+el);checked++;
    }
    if(dir)writeFileSync(`${dir}/${locale}-${routes.indexOf(path)}.html`,await p.locator('#app').evaluate(el=>el.outerHTML));
  }
  console.log(locale,'PASS search, menu, Escape, edition & login navigation',routes.length,'routes',routes.slice(pages.length));await p.close();
}
try{await Promise.all(['ko-KR','ja-JP'].map(verify));console.log('screens:',checked,'failures:',failures.length,JSON.stringify(failures.slice(0,18)));console.log('small:',small.size,[...small].slice(0,42));console.log('clip:',clipped.size,[...clipped].slice(0,28));assert.equal(failures.length,0);assert.equal(small.size,0);assert.equal(clipped.size,0);}finally{await browser.close()}
