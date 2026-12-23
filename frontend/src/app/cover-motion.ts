/** Enhancement only. Photo ownership, navigation and readiness stay in home-cover. */
export function mountCoverMotion(host:HTMLElement, view:HTMLElement, flip:HTMLButtonElement, signal:AbortSignal, paused:boolean) {
  const plane=flip.querySelector<HTMLElement>('.disc-plane')!;
  const header=document.querySelector<HTMLElement>('#hdr');
  const tabs=host.querySelector<HTMLElement>('.cover-tabs')!;
  const opts={passive:true,signal};
  let disc:ReturnType<typeof import('./cover-disc').makeDisc>=null;
  let visible=false, loading=false, unavailable=false, frame=0, last=0, until=0;
  let x=0,y=0,tx=0,ty=0,drag=0,dx=0,scroll=0,spin=0,boost=0;
  let down: {x:number;y:number;id:number}|null=null;
  let previous:HTMLImageElement|null=null;
  const clamp=(v:number)=>Math.max(-1,Math.min(1,v));
  const active=()=>!signal.aborted && host.isConnected && !paused && visible && !document.hidden;
  const stop=()=>{cancelAnimationFrame(frame);frame=last=0;};
  const clear=()=>{stop();disc?.dispose();disc=null;delete host.dataset.disc;};
  const fallback=()=>{unavailable=true;clear();host.dataset.disc='static';};
  async function load(){
    if(disc||unavailable||loading||!active()||(navigator as Navigator & {connection?:{saveData?:boolean}}).connection?.saveData)return;
    loading=true;
    try{
      const mod=await import('./cover-disc');
      if(!active())return;
      disc=mod.makeDisc(plane,fallback);
      if(!disc){fallback();return;}
      host.dataset.disc='three';wake(1400);
    }catch{fallback();}finally{loading=false;}
  }
  function draw(now:number){
    frame=0;if(!active())return;
    const dt=last?Math.min(45,now-last):16;last=now;
    const mix=1-Math.exp(-dt/108);
    x+=(tx-x)*mix;y+=(ty-y)*mix;drag+=(dx-drag)*mix;
    spin+=dt*(.00052+boost);boost*=Math.exp(-dt/360);
    const pan=-x*1.55+drag*1.55;
    view.style.setProperty('--cx',pan.toFixed(3)+'%');
    view.style.setProperty('--cy',(-y*1.25+scroll*1.85).toFixed(3)+'%');
    view.style.setProperty('--lens-x',(50+45*x).toFixed(1)+'%');
    view.style.setProperty('--lens-y',(50+45*y).toFixed(1)+'%');
    plane.style.setProperty('--spin',spin.toFixed(3)+'rad');
    plane.style.setProperty('--lean',(-x*7+drag*12).toFixed(2)+'deg');
    try{disc?.draw(x+drag,y,spin);}catch{fallback();}
    if(now<until || Math.abs(tx-x)+Math.abs(ty-y)+Math.abs(dx-drag)>.002)frame=requestAnimationFrame(draw);
    else last=0;
  }
  function wake(ms=800){if(!active())return;until=Math.max(until,performance.now()+ms);if(!frame)frame=requestAnimationFrame(draw);}
  function layout(){
    const rect=view.getBoundingClientRect();
    if(!rect.height)return;
    const floating=rect.top>=-10;
    if(header)header.toggleAttribute('data-on-cover',floating);
    const offset=Math.max(0,Math.min(1,-rect.top/rect.height));
    if(offset!==scroll){scroll=offset;wake(180);}
  }
  function visibility(){
    host.toggleAttribute('data-idle',!active());
    if(!active()){stop();return;}
    layout();void load();wake(1250);
  }
  function motion(off:boolean){
    paused=off;host.toggleAttribute('data-still',off);
    if(off){
      clear();previous=null;tx=ty=x=y=dx=drag=boost=spin=0;
      plane.style.removeProperty('--spin');plane.style.removeProperty('--lean');
      view.querySelectorAll('.cover-wash,.cover-wave').forEach(n=>n.remove());
      view.getAnimations({subtree:true}).forEach(a=>a.cancel());
      for(const k of ['--cx','--cy','--lens-x','--lens-y'])view.style.removeProperty(k);
    }
    if(unavailable)host.dataset.disc='static';
    visibility();
  }
  function point(e:PointerEvent){
    if(!active()||!e.isPrimary)return;
    const rect=view.getBoundingClientRect();
    tx=clamp((e.clientX-rect.left)*2/rect.width-1);ty=clamp((e.clientY-rect.top)*2/rect.height-1);
    if(down?.id===e.pointerId)dx=clamp((e.clientX-down.x)/145);
    wake();
  }
  function contact(e:PointerEvent){
    if(!e.isPrimary||e.button!==0||(e.target as Element).closest('a,button,select'))return;
    down={x:e.clientX,y:e.clientY,id:e.pointerId};
    if(e.pointerType!=='touch')view.setPointerCapture?.(e.pointerId);
    if(!active())return;
    point(e);boost=.004;
    const wave=document.createElement('i'),box=view.getBoundingClientRect();
    wave.className='cover-wave';wave.setAttribute('aria-hidden','true');
    wave.style.left=(e.clientX-box.left)+'px';wave.style.top=(e.clientY-box.top)+'px';
    view.querySelector('.cover-wave')?.remove();view.append(wave);
    wave.addEventListener('animationend',()=>wave.remove(),{once:true});
  }
  function release(e:PointerEvent){
    if(!down||e.pointerId!==down.id)return;
    const diff=e.clientX-down.x;
    // The original carousel owns touch swipes. This adds mouse and pen drags only.
    if(e.type==='pointerup' && e.pointerType!=='touch' && Math.abs(diff)>48 && Math.abs(diff)>Math.abs(e.clientY-down.y)*1.4){
      host.querySelector<HTMLButtonElement>(`[data-cover-go="${diff<0?1:-1}"]`)?.click();
    }
    down=null;dx=0;if(e.pointerType==='touch')tx=ty=0;wake();
  }
  function beforeSlide(){
    const img=view.querySelector<HTMLImageElement>('.cover-photo');
    previous=active()&&img?.naturalWidth?img:null;
  }
  function slide(){
    const img=view.querySelector<HTMLImageElement>('.cover-photo');
    if(img?.classList.contains('is-poster')){
      const backdrop=img.cloneNode(false) as HTMLImageElement;
      backdrop.className='cover-bleed';backdrop.setAttribute('aria-hidden','true');backdrop.alt='';view.prepend(backdrop);
    }
    if(previous && active()){
      const wash=previous;wash.className='cover-wash'+(wash.classList.contains('is-poster')?' from-art':'');
      wash.alt='';wash.setAttribute('aria-hidden','true');view.append(wash);
      wash.addEventListener('animationend',()=>wash.remove(),{once:true});
    }
    previous=null;boost=.006;wake(1800);
    const selected=tabs.querySelector<HTMLElement>('[aria-selected=true]');
    if(selected && tabs.clientWidth>0 && tabs.scrollWidth>tabs.clientWidth){
      const a=selected.getBoundingClientRect(),b=tabs.getBoundingClientRect();
      if(a.left<b.left||a.right>b.right)tabs.scrollBy({left:a.left-b.left-(b.width-a.width)/2,behavior:paused?'instant':'smooth'});
    }

  }
  view.addEventListener('pointerover',e=>{if((e.target as Element).closest('.cover-community')){boost=.003;wake();}},opts);
  host.addEventListener('pointermove',point,opts);
  host.addEventListener('pointerleave',()=>{tx=ty=0;wake();},opts);
  view.addEventListener('pointerdown',contact,opts);
  for(const event of ['pointerup','pointercancel','lostpointercapture'] as const)view.addEventListener(event,release,opts);
  flip.addEventListener('pointerenter',()=>{boost=.006;wake(1400);},opts);
  window.addEventListener('scroll',layout,opts);
  document.addEventListener('visibilitychange',visibility,{signal});
  const io=new IntersectionObserver(entries=>{visible=entries.some(e=>e.isIntersecting);visibility();});io.observe(view);
  const ro=new ResizeObserver(()=>{layout();disc?.size();wake(250);});ro.observe(view);ro.observe(plane);
  signal.addEventListener('abort',()=>{io.disconnect();ro.disconnect();clear();header?.removeAttribute('data-on-cover');},{once:true});
  layout();motion(paused);slide();
  return {motion,beforeSlide,slide};
}
