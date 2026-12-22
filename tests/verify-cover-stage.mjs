// Optional browser suite. Run with Playwright available and the local QA API and Vite running.
// node tests/verify-cover-stage.mjs http://127.0.0.1:5357/
import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
const {chromium}=createRequire(import.meta.url)('playwright');
const url=new URL(process.argv[2]||'http://127.0.0.1:5357/');
assert.ok(['localhost','127.0.0.1'].includes(url.hostname));
url.hash='/';
const browser=await chromium.launch({channel:process.env.CHROME_CHANNEL||'chrome', args:['--enable-unsafe-swiftshader']});
const errors=[];
async function open(locale, fallback=false){
  const p=await browser.newPage({locale,viewport:{width:1440,height:900},hasTouch:true});
  p.setDefaultTimeout(12000);
  p.on('pageerror',err=>errors.push(err.message));
  p.on('console',m=>{if(/THREE.WebGLProgram: Shader Error/.test(m.text()))errors.push(m.text())});
  if(fallback)await p.addInitScript(()=>{
    const get=HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext=function(id,...args){return id==='webgl2'?null:get.call(this,id,...args)};
  });
  await p.goto(url.href,{waitUntil:'domcontentloaded'});
  await p.waitForSelector(`.home-cover[data-disc=${fallback?'static':'three'}]`);
  await p.waitForFunction(()=>document.querySelector('.cover-photo')?.naturalWidth>0);
  return p;
}
const selected=p=>p.locator('[data-cover-select]').inputValue();
const waitIndex=(p,i)=>p.waitForFunction(n=>document.querySelector('[data-cover-select]').value===String(n),i);
const flip=async(p,profile)=>{
  /* 디스크는 계속 그려지는 캔버스라 자동화 도구의 「멈춤」 판정을 통과하지 못할 때가 있다. 사용자가 하듯 가운데를 실제로 누른다 */
  const box=await p.locator('.cover-disc').boundingBox();assert.ok(box&&box.width>=44&&box.height>=44,'디스크 버튼이 보이지 않는다');
  await p.mouse.click(box.x+box.width/2,box.y+box.height/2);
  await p.waitForFunction(b=>(document.querySelector('#coverView').dataset.coverKind==='profile')===b,profile);
};
async function sizes(p){
  await p.locator('[data-cover-motion]').click();
  assert.equal(await p.locator('.cover-disc canvas').count(),0);
  const len=await p.locator('[data-cover-to]').count();
  let checked=0;
  const failures=[];
  for(const [width,height] of [[320,568],[390,844],[430,932],[667,375],[768,1024],[844,390],[1440,900]]){
    console.log(width,height);await p.setViewportSize({width,height});
    for(let i=0;i<len;i++){
      if(width<=760)await p.locator('[data-cover-select]').selectOption(String(i));
      else await p.locator(`[data-cover-to="${i}"]`).click();
      await waitIndex(p,i);
      for(const art of [false,true]){
        if(art)await flip(p,false).catch(async err=>{
          console.error({width,i,art},await p.locator('#coverView').evaluate(e=>[e.dataset.coverKind,e.getAttribute('aria-busy'),e.innerText,document.querySelector('.cover-disc').outerHTML.slice(0,260)]));throw err;
        });
        const problems=await p.evaluate(()=>{
          const rect=s=>document.querySelector(s)?.getBoundingClientRect();
          const issues=[], d=rect('.cover-disc'), v=rect('#coverView'), n=rect('.cover-navigation');
          const doc=document.documentElement;
          if(doc.scrollWidth>doc.clientWidth)issues.push('overflow');
          if(v.top!==0||v.height!==innerHeight||v.width!==doc.clientWidth)issues.push(`stage ${v.top}/${v.height}/${v.width}`);
          if(n.bottom>innerHeight||d.top<rect('#hdr').bottom||d.right>doc.clientWidth+1)issues.push('controls');
          for(const sel of ['.cover-name','.cover-tour','.cover-community','.cover-context']){
            const r=rect(sel);if(!r)continue;
            if(r.top<rect('#hdr').bottom||r.bottom>n.top||(r.bottom>d.top&&r.right>d.left&&r.top<d.bottom))issues.push(sel);
          }
          if(document.querySelector('#coverView').getAnimations({subtree:true}).some(a=>a.playState==='running'))issues.push('animation while paused');
          if(innerWidth<=760&&getComputedStyle(document.querySelector('#mnav')).backgroundColor.includes('255, 255, 255'))issues.push('white navigation');
          return issues;
        });
        if(problems.length)failures.push({width,i,art,problems});checked++;
        if(art)await flip(p,true);
      }
    }
  }
  console.log('layout',await p.locator('html').getAttribute('lang'),len,'artists',checked,'screens, issues:',failures.length,failures.slice(0,8));
  errors.push(...failures);
  await p.locator('[data-cover-motion]').click();await p.waitForSelector('.cover-disc canvas');
}
try{
  const p=await open('ko-KR');
  const disc=p.locator('.disc-plane canvas'),view=p.locator('#coverView');
  assert.equal(await disc.getAttribute('aria-hidden'),'true');
  const pan=()=>view.evaluate(e=>e.style.getPropertyValue('--cx'));
  await p.mouse.move(110,380);await p.waitForFunction(()=>parseFloat(document.querySelector('#coverView').style.getPropertyValue('--cx'))>.6);
  const before=await pan();await p.mouse.move(1100,330);await p.waitForFunction(()=>parseFloat(document.querySelector('#coverView').style.getPropertyValue('--cx'))<-.3);
  assert.notEqual(before,await pan());
  await p.mouse.down();await p.waitForSelector('.cover-wave');await p.mouse.move(520,342,{steps:8});await p.mouse.up();await waitIndex(p,1);
  await flip(p,false);await flip(p,true);
  await p.keyboard.press('End');await waitIndex(p,(await p.locator('[data-cover-to]').count())-1);
  await p.keyboard.press('Home');await waitIndex(p,0);
  await p.keyboard.press('ArrowRight');await waitIndex(p,1);
  console.log('PASS pointer, ripple, drag, disc both ways, End/Home/arrows');
  await p.evaluate(()=>window.scrollTo({top:1200,behavior:'instant'}));await p.waitForSelector('.home-cover[data-idle]');
  assert.equal(await p.locator('#hdr[data-on-cover]').count(),0);
  await p.evaluate(()=>window.scrollTo({top:0,behavior:'instant'}));await p.waitForSelector('.home-cover:not([data-idle])');
  await p.evaluate(()=>{Object.defineProperty(document,'hidden',{value:true,configurable:true});document.dispatchEvent(new Event('visibilitychange'))});
  assert.equal(await p.locator('.home-cover[data-idle]').count(),1);
  await p.evaluate(()=>{delete document.hidden;document.dispatchEvent(new Event('visibilitychange'))});
  await p.waitForSelector('.home-cover:not([data-idle])');
  await p.emulateMedia({reducedMotion:'reduce'});await p.waitForSelector('.home-cover[data-still]');
  assert.equal(await disc.count(),0);assert.ok(await p.locator('[data-cover-motion]').isDisabled());await flip(p,false);await flip(p,true);
  await p.emulateMedia({reducedMotion:'no-preference'});await disc.waitFor();
  await p.setViewportSize({width:390,height:844});
  const session=await p.context().newCDPSession(p);
  const touch=(type,x)=>session.send('Input.dispatchTouchEvent',{type,touchPoints:x?[{x,y:320}]:[]});
  await touch('touchStart',310);for(const x of [260,210,155,90])await touch('touchMove',x);await touch('touchEnd');await waitIndex(p,2);await session.detach();
  console.log('PASS offscreen, simulated visibility, reduced motion, synthetic swipe');
  await sizes(p);
  const prev=await disc.elementHandle();await p.locator('.cover-community').click();await p.waitForSelector('.home-cover',{state:'detached'});
  assert.equal(await p.locator('#hdr[data-on-cover]').count(),0);assert.ok(await prev.evaluate(e=>!e.parentNode));
  await p.close();console.log('PASS route disposal');
  const ja=await open('ja-JP');await sizes(ja);await ja.close();
  const fallback=await open('ko-KR',true);assert.equal(await fallback.locator('.cover-disc canvas').count(),0);
  await flip(fallback,false);await flip(fallback,true);await fallback.locator('[data-cover-go="1"]').click();await waitIndex(fallback,1);console.log('PASS WebGL fallback');
  assert.deepEqual(errors,[]);
}finally{await browser.close()}
