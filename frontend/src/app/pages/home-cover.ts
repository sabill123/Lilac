import { getLocale, t } from '../i18n';
import { esc, icon, img, safeImage, safeHref, photoSrc } from '../ui';
import { concertRegistry, whenOf, placeOf, providerName, artistName } from '../cards';
import type { Concert, ArtistLite, Release } from '../cards';

export interface CoverArtist extends ArtistLite { planHref?:string; priority?:boolean; photoLarge?: string | null }
export interface CoverRanking { current?:boolean; basis?:string; chartsRunStartedAt?:string|null }
export interface CoverData { artistRanking?:CoverRanking; edition?:string; coverConcerts?:Concert[]; coverReleases?:Release[]; visiting:Concert[]; abroad:Concert[]; artists:CoverArtist[]; coverArtists?:CoverArtist[]; releases?:Release[]; portraitsPending?:boolean }
export interface CoverMedia { image:string; kind:'album'|'concert'; title:string; sourceUrl:string }
export interface CoverSlide { planHref?:string; key:string; name:string; artistId:string; image:string; photo:true; concert:Concert|null; secondary:CoverMedia; portraitSource:string; portraitCheckedAt:string; release:Release|null }
export const COVER_FRAME_MS=6000;
export const COVER_SLOW_MS=2500, COVER_SKIP_MS=8000;
const L = (ko:string,ja:string) => getLocale()==='ja'?ja:ko;
function ownedCandidates(d:CoverData) {
  const wanted=d.edition==='kr'?'jp':d.edition==='jp'?'kr':null;
  const artists=new Map<string,CoverArtist>();
  const fresh=(a:CoverArtist)=>{const p=a.portrait,age=Date.now()-Date.parse(p?.checkedAt||'');return !!p&&p.artistId===a.id&&p.status==='verified'&&p.method==='official-profile'&&!!safeImage(p.imageUrl)&&!!safeHref(p.sourceUrl,false)&&age>=-60000&&age<86400000;};
  for(const a of [...d.artists,...(d.coverArtists||[])].filter(a=>!wanted||a.origin===wanted)){
    const previous=artists.get(a.id);
    const portrait=previous&&fresh(previous)&&(!fresh(a)||Date.parse(previous.portrait!.checkedAt)>Date.parse(a.portrait!.checkedAt))?previous.portrait:a.portrait;
    artists.set(a.id,{...previous,...a,portrait});
  }
  // Do not promote long-tail artists merely because their pictures are available.
  for(const id of [...artists.keys()].slice(16))artists.delete(id);
  const concerts=[...(d.coverConcerts||[]),...d.abroad,...d.visiting].filter(c=>!c.unconfirmed&&c.artistId&&artists.has(c.artistId));
  const releases=[...(d.coverReleases||[]),...(d.releases||[])].filter(r=>r.artistId&&artists.has(r.artistId)&&safeImage(r.artwork)&&r.artworkKind==='album-cover').sort((a,b)=>String(b.releaseDate||'').localeCompare(String(a.releaseDate||'')));
  const eligible=new Set([...concerts.map(c=>c.artistId!),...releases.map(r=>r.artistId!)]);
  const ids=[...artists.keys()].filter(id=>eligible.has(id));
  return ids.map(id=>{
    const artist=artists.get(id)!, concert=concerts.find(c=>c.artistId===id)||null, release=releases.find(r=>r.artistId===id)||null;
    const poster=concerts.find(c=>c.artistId===id&&['official','event'].includes(c.posterKind||'')&&safeImage(c.poster));
    const source=release?.artworkSource?.sourceUrl||release?.artworkSource?.url||release?.appleUrl||'';
    const secondary:CoverMedia|null=release?{image:safeImage(release.artwork),kind:'album',title:release.title,sourceUrl:safeHref(source,false)}:poster?{image:safeImage(poster.poster),kind:'concert',title:poster.title,sourceUrl:safeHref(poster.url,false)}:null;
    return {artist,concert,release,secondary};
  }).filter(row=>!!row.secondary);
}
export function coverCandidateIds(d:CoverData):string[] { return ownedCandidates(d).slice(0,16).map(row=>row.artist.id); }
/** Each exposed artist has a current official portrait AND their own album/event visual. */
export function coverSlides(d:CoverData):CoverSlide[] {
  const usedImages=new Set<string>();
  return ownedCandidates(d).sort((a,b)=>Number(!!b.artist.priority)-Number(!!a.artist.priority)).flatMap(({artist:a,concert,release,secondary})=>{
    const p=a.portrait, age=Date.now()-Date.parse(p?.checkedAt||'');
    const image=safeImage(p?.imageUrl), source=safeHref(p?.sourceUrl,false);
    if(!p||p.status!=='verified'||p.method!=='official-profile'||p.artistId!==a.id||!image||!source||!Number.isFinite(age)||age< -60000||age>=86400000||!secondary||secondary.image===image||usedImages.has(image)||usedImages.has(secondary.image))return [];
    usedImages.add(image);usedImages.add(secondary.image);
    return [{planHref:a.planHref,key:'artist:'+a.id,name:artistName(a),artistId:a.id,image,photo:true as const,concert,secondary,release,portraitSource:source,portraitCheckedAt:p.checkedAt}];
  }).slice(0,8);
}
export function coverVisual(s: CoverSlide, phase:0|1=0,profile=photoSrc(s.image,1600)): string {
  const c=s.concert;
  const status=c?t('st.'+c.status):'';
  const media=phase?s.secondary:null;
  const title=media?.title||c?.title||'';
  const tour=media?.kind==='album'?title:title === s.name ? '' : title.startsWith(s.name+' ') ? title.slice(s.name.length).trim() : title;
  return `<img class="cover-photo${phase?' is-poster':''}" src="${esc(media?.image||profile)}" alt="${esc(s.name)} · ${esc(media?L(media.kind==='album'?'앨범 커버':'공연 이미지',media.kind==='album'?'アルバムカバー':'公演画像'):L('현재 공식 프로필 사진','現在の公式プロフィール写真'))}" decoding="async" fetchpriority="high" referrerpolicy="no-referrer">
    <div class="cover-shade" aria-hidden="true"></div><div class="cover-copy">
      ${c?`<div class="cover-context"><span>${esc(c.country==='JP'?L('일본 현지','日本公演'):L('한국 공연','韓国公演'))}${status?' · '+esc(status):''}</span></div>`:''}
      <h2 class="cover-name" data-public-name>${esc(s.name)}</h2>${tour?`<p class="cover-tour" data-content-original-work translate="no">${esc(tour)}</p>`:''}
      <div class="me-cover-links"><a class="me-home-entry" href="#/fanclub/${encodeURIComponent(s.artistId)}">${L('가입 방법·회비','入会方法・会費')}${icon('i-go')}</a>${s.planHref||c?`<a class="cover-community" href="${s.planHref?esc(s.planHref):c?'#/concert/'+encodeURIComponent(c.id):'#/fanclub/'+encodeURIComponent(s.artistId)}">${s.planHref?L('응모 조건 확인','申込条件を確認'):c?L('공연 일정','公演日程'):L('가입 조건','入会条件')}${icon('i-go')}</a>`:''}</div>
    </div><p class="cover-image-error" hidden>${L('이미지를 불러오지 못했습니다. 아래에서 아티스트 정보를 확인하세요.','画像を取得できませんでした。下からアーティスト情報を確認できます。')}</p>`;
}
export function coverBelt(s: CoverSlide, ranking?:CoverRanking): string {
  const c=s.concert;
  if(c) concertRegistry.set(c.id,c);
  const official=safeHref(c?.url,false), source=c?providerName(c):'';
  const artist=s.artistId?'#/artist/'+encodeURIComponent(s.artistId):'';
  const membership=s.artistId?'#/fanclub/'+encodeURIComponent(s.artistId):'#/fanclub';
  return `<div class="cover-event">${c?`<p class="cover-event-date">${esc(whenOf(c)||L('일정 확인 필요','日程は要確認'))}</p><p class="cover-event-place">${esc(placeOf(c)||L('장소 확인 필요','会場は要確認'))}</p>`:`<p class="cover-event-date" data-content-original-work translate="no">${esc(s.secondary.title)}</p>`}</div>
    <div class="cover-actions">${c?`<button class="cover-primary" type="button" data-open-concert="${esc(c.id)}">${L('공연 자세히','公演詳細')}${icon('i-chev-r')}</button>`:artist?`<a class="cover-primary" href="${artist}">${L('아티스트 보기','アーティストを見る')}${icon('i-chev-r')}</a>`:''}<a class="cover-member" href="${membership}">${L('팬클럽 가입 안내','入会案内')}${icon('i-chev-r','ic xs')}</a></div>
    <details class="cover-sources"><summary>${L('선정 기준·이미지 출처','選定基準・画像の出典')}</summary><p class="cover-ranking-note">${ranking?.current?L('최근 수집한 현지 차트의 순위와 여러 출처의 동시 노출을 종합한 탐색 순서이며 공식 인기 순위는 아닙니다. 상위 16팀 안에서 검증된 사진과 같은 아티스트의 앨범·공연 이미지가 있는 최대 8팀을 보여줍니다.','直近に取得した現地チャートの順位と複数ソースへの登場を合わせた案内順で、公式人気ランキングではありません。上位16組から、検証済みプロフィールと本人のアルバム・公演画像が揃う最大8組を表示します。'):L('현재 차트의 신선도를 확인하지 못해 저장된 차트 노출 기준으로 보여줍니다. 현재 인기 순위로 단정하지 않습니다.','現在のチャートの鮮度を確認できないため、保存済みのチャート登場順で表示しています。現在の人気順位とは断定しません。')}</p><p class="cover-provenance"><a href="${esc(s.portraitSource)}" target="_blank" rel="noopener noreferrer">${L('프로필 원문','プロフィール原文')}${icon('i-ext','ic xs')}</a>${s.secondary.sourceUrl?`<a href="${esc(s.secondary.sourceUrl)}" target="_blank" rel="noopener noreferrer">${L(s.secondary.kind==='album'?'앨범 원문':'공연 이미지 원문',s.secondary.kind==='album'?'アルバム原文':'公演画像の原文')}${icon('i-ext','ic xs')}</a>`:''}${official?`<a href="${esc(official)}" target="_blank" rel="noopener noreferrer">${esc(source)}${icon('i-ext','ic xs')}</a>`:L('가입·결제는 해당 공식 사이트에서 진행합니다.','入会・決済は各公式サイトで行います。')}${artist&&c?`<a href="${artist}">${L('아티스트 홈','アーティスト')}</a>`:''}</p></details>`;
}
const coverPageHeading=()=>'<h1 class="sr-only">Lilac</h1>';
export function homeCoverHtml(d: CoverData): string {
  const slides=coverSlides(d);
  if(!slides.length) return `<header class="cover-empty">${coverPageHeading()}<div class="cover-empty-state" role="status"><p>${d.portraitsPending?L('공식 프로필과 같은 아티스트의 앨범·공연 이미지를 확인하고 있어요.','公式プロフィールと同じアーティストのアルバム・公演画像を確認しています。'):L('현재 공식 프로필과 앨범·공연 이미지를 함께 확인한 아티스트를 준비하고 있어요.','現在の公式プロフィールとアルバム・公演画像を確認できたアーティストを準備しています。')}</p><a href="#/artists">${L('아티스트 목록 보기','アーティスト一覧を見る')}${icon('i-chev-r')}</a></div></header>`;
  return `<section class="home-cover" aria-roledescription="carousel" aria-label="${L('아티스트 스포트라이트','アーティスト・スポットライト')}">
    ${coverPageHeading()}
    <div class="cover-visual" data-cover-kind="profile" id="coverView" role="tabpanel" aria-labelledby="coverTab0">${coverVisual(slides[0])}</div>
    <div class="cover-navigation">
    <button type="button" class="cover-disc" data-cover-flip aria-controls="coverView" aria-label="${L('앨범 또는 공연 이미지 보기','ジャケット・公演画像を見る')}">
      <span class="disc-plane" aria-hidden="true"><span class="disc-hub"></span></span>
      <span class="disc-caption" aria-hidden="true"></span>
    </button>
    <div class="cover-tabs" role="tablist" aria-label="${L('아티스트 선택','アーティストを選択')}">${slides.map((s,i)=>`<button type="button" role="tab" id="coverTab${i}" aria-controls="coverView" aria-label="${esc(s.name)}" data-cover-to="${i}" aria-selected="${i===0}" tabindex="${i===0?0:-1}" title="${esc(s.name)}"><span class="cover-tab-avatar" aria-hidden="true">${i===0?img(s.image,'','cover-tab-photo',{ratio:'1/1',initial:s.name}):''}</span><span data-public-name>${esc(s.name)}</span></button>`).join('')}</div>
    <label class="cover-mobile-select"><span>${L('아티스트 선택','アーティストを選択')}</span><select data-cover-select data-content-original>${slides.map((s,i)=>`<option value="${i}">${esc(s.name)}</option>`).join('')}</select></label><div class="cover-arrows"><span class="cover-count" aria-hidden="true">1 / ${slides.length}</span><button type="button" data-cover-go="-1" aria-label="${L('이전 아티스트','前のアーティスト')}">${icon('i-chev-l')}</button><button type="button" data-cover-go="1" aria-label="${L('다음 아티스트','次のアーティスト')}">${icon('i-chev-r')}</button><button type="button" data-cover-motion aria-pressed="false" aria-label="${L('자동 넘김 정지','自動再生を停止')}">${icon('i-pause')}</button></div></div>
    <div class="cover-belt">${coverBelt(slides[0],d.artistRanking)}</div>
  </section>`;

}

export function mountHomeCover(root:HTMLElement,d:CoverData,signal:AbortSignal):void {
  const host=root.querySelector<HTMLElement>('.home-cover'),slides=coverSlides(d);
  if(!host||!slides.length||signal.aborted)return;
  const visual=host.querySelector<HTMLElement>('.cover-visual')!,belt=host.querySelector<HTMLElement>('.cover-belt')!;
  const tabs=Array.from(host.querySelectorAll<HTMLButtonElement>('[data-cover-to]')),motion=host.querySelector<HTMLButtonElement>('[data-cover-motion]')!;
  const reduce=matchMedia('(prefers-reduced-motion: reduce)');
  let index=0,phase:0|1=0,paused=false,inView=true,timer=0,request=0,down:{x:number;y:number}|null=null,hover=false,ready=false,pending=false,pendingAutomatic=false;
  const flip=host.querySelector<HTMLButtonElement>('[data-cover-flip]');
  let fx: ReturnType<typeof import('../cover-motion').mountCoverMotion> | undefined;
  const loaders=new Map<string,HTMLImageElement>();
  const live=()=>!signal.aborted&&host.isConnected;
  const focusHolds=()=>document.activeElement!==motion&&host.contains(document.activeElement);
  /* 사진 서버가 느릴 때: 자동 넘김은 그 사진을 건너뛰고, 직접 고른 가수는 이름·일정부터 보여 준 뒤 사진을 채운다 */
  let slow=0,skipped:{index:number;phase:0|1}|null=null;
  const nextStep=()=>{const at=skipped||{index,phase};return at.phase===0?{index:at.index,phase:1 as const}:{index:(at.index+1)%slides.length,phase:0 as const};};
  /* 줄인 사진을 못 받은 가수는 공식 원본으로 한 번 되돌린다 */
  const useOriginal=new Set<string>();
  const profileSrc=(s:CoverSlide)=>useOriginal.has(s.image)?s.image:photoSrc(s.image,1600);
  const retryOriginal=(s:CoverSlide,p:0|1)=>{if(p||profileSrc(s)===s.image)return false;useOriginal.add(s.image);return true;};
  const srcFor=(i:number,p:0|1)=>p?slides[i].secondary.image:profileSrc(slides[i]);
  const preload=(src:string)=>{
    let img=loaders.get(src);if(img)return img;
    img=new Image();img.referrerPolicy='no-referrer';img.decoding='async';img.src=src;loaders.set(src,img);return img;
  };
  const reflect=()=>{
    const s=slides[index];
    if(flip){
      const action=phase?L('프로필 사진','プロフィール写真'):s.secondary.kind==='album'?L('앨범 커버','ジャケット'):L('공연 이미지','公演画像');
      flip.setAttribute('aria-label',action+' · '+s.name);
      const label=flip.querySelector('.disc-caption');if(label)label.textContent=action;
      const hub=flip.querySelector('.disc-hub');
      if(hub)hub.innerHTML=`<img src="${esc(phase?photoSrc(s.image,480):s.secondary.image)}" alt="" decoding="async" referrerpolicy="no-referrer">`;
    }
    fx?.slide();
  };
  const restart=()=>{
    clearInterval(timer);timer=0;
    if(paused||reduce.matches||!ready||pending||!live())return;
    const next=nextStep();preload(srcFor(next.index,next.phase));
    timer=window.setInterval(()=>{if(live()&&inView&&!document.hidden&&!hover&&!focusHolds()){clearInterval(timer);timer=0;go(next.index,next.phase,true);}},COVER_FRAME_MS);
  };
  const paintImage=()=>{
    ready=false;clearInterval(timer);timer=0;
    const image=visual.querySelector<HTMLImageElement>('.cover-photo');if(!image)return;
    const loaded=()=>{if(!live()||!visual.contains(image))return;ready=true;restart();};
    const watch=()=>{
    image.addEventListener('load',loaded,{once:true,signal});
    image.addEventListener('error',()=>{if(!live()||!visual.contains(image))return;if(retryOriginal(slides[index],phase)){image.setAttribute('src',slides[index].image);watch();return;}ready=false;clearInterval(timer);image.hidden=true;visual.classList.add('has-image-error');const msg=visual.querySelector<HTMLElement>('.cover-image-error');if(msg)msg.hidden=false;},{once:true,signal});
    if(image.complete){if(image.naturalWidth)loaded();else image.dispatchEvent(new Event('error'));}
    };
    watch();
  };
  const commit=(next:number,nextPhase:0|1)=>{
    if(!live())return;clearTimeout(slow);skipped=null;pending=false;pendingAutomatic=false;index=((next%slides.length)+slides.length)%slides.length;phase=nextPhase;
    visual.classList.remove('has-image-error');visual.setAttribute('aria-busy','false');visual.setAttribute('data-cover-kind',phase?slides[index].secondary.kind:'profile');visual.setAttribute('aria-labelledby','coverTab'+index);
    fx?.beforeSlide();
    visual.innerHTML=coverVisual(slides[index],phase,profileSrc(slides[index]));belt.innerHTML=coverBelt(slides[index],d.artistRanking);host.querySelector('.cover-count')!.textContent=`${index+1} / ${slides.length}`;
    tabs.forEach((b,i)=>{b.setAttribute('aria-selected',String(i===index));b.tabIndex=i===index?0:-1;const thumb=b.querySelector<HTMLElement>('.cover-tab-avatar');if(thumb){if(i===index&&!thumb.firstElementChild)thumb.innerHTML=img(slides[i].image,'','cover-tab-photo',{w:160,ratio:'1/1',initial:slides[i].name});else if(i!==index&&thumb.firstElementChild)thumb.innerHTML=''}});const choice=host.querySelector<HTMLSelectElement>('[data-cover-select]');if(choice)choice.value=String(index);reflect();paintImage();
  };
  const go=(next:number,nextPhase:0|1=0,automatic=false)=>{
    if(!live())return;const target=((next%slides.length)+slides.length)%slides.length,token=++request;
    clearInterval(timer);clearTimeout(slow);timer=0;pending=true;pendingAutomatic=automatic;const image=preload(srcFor(target,nextPhase));
    const apply=()=>{if(!live()||request!==token)return;if(automatic&&(paused||reduce.matches||!inView||document.hidden||hover||focusHolds())){pending=false;visual.setAttribute('aria-busy','false');restart();return;}commit(target,nextPhase);};
    const fail=()=>{if(!live()||request!==token)return;if(retryOriginal(slides[target],nextPhase)){go(target,nextPhase,automatic);return;}pending=false;visual.setAttribute('aria-busy','false');const msg=visual.querySelector<HTMLElement>('.cover-image-error');if(msg){msg.textContent=L('다음 이미지를 불러오지 못했습니다. 다시 넘기거나 원문을 확인하세요.','次の画像を取得できませんでした。もう一度切り替えるか原文をご確認ください。');msg.hidden=false;}};
    if(image.complete){if(image.naturalWidth)apply();else fail();return;}
    // Keep the old image AND its matching labels until the next image is ready.
    visual.setAttribute('aria-busy','true');
    image.addEventListener('load',apply,{once:true,signal});
    image.addEventListener('error',fail,{once:true,signal});
    slow=window.setTimeout(()=>{
      if(!live()||request!==token||!pending)return;
      if(!automatic){commit(target,nextPhase);return;}
      request++;pending=false;pendingAutomatic=false;skipped={index:target,phase:nextPhase};visual.setAttribute('aria-busy','false');restart();
    },automatic?COVER_SKIP_MS:COVER_SLOW_MS);
  };
  const sync=()=>{fx?.motion(paused||reduce.matches);motion.title=L('자동 넘김과 사진·디스크 효과','自動再生と写真・ディスクの動き');motion.disabled=reduce.matches;motion.setAttribute('aria-pressed',String(paused||reduce.matches));motion.setAttribute('aria-label',reduce.matches?L('모션 줄이기 설정 적용 중','モーション軽減設定を適用中'):paused?L('자동 넘김 재개','自動再生を再開'):L('자동 넘김 정지','自動再生を停止'));motion.innerHTML=icon(paused||reduce.matches?'i-play':'i-pause');};
  tabs.forEach((b,i)=>b.addEventListener('click',()=>go(i,0),{signal}));
  host.querySelector<HTMLSelectElement>('[data-cover-select]')?.addEventListener('change',e=>go(Number((e.target as HTMLSelectElement).value),0),{signal});
  host.querySelectorAll<HTMLButtonElement>('[data-cover-go]').forEach(b=>b.addEventListener('click',()=>go(index+Number(b.dataset.coverGo),0),{signal}));
  motion.addEventListener('click',()=>{paused=!paused;if(!paused)hover=false;if(paused&&pending&&pendingAutomatic){request++;pending=false;pendingAutomatic=false;visual.setAttribute('aria-busy','false');}sync();restart();},{signal});
  host.addEventListener('keydown',e=>{if(!['ArrowLeft','ArrowRight','Home','End'].includes(e.key)||(e.target as HTMLElement).matches('input,textarea,select'))return;e.preventDefault();const next=e.key==='Home'?0:e.key==='End'?slides.length-1:index+(e.key==='ArrowRight'?1:-1);go(next,0);tabs[((next%slides.length)+slides.length)%slides.length].focus();},{signal});
  host.addEventListener('pointerenter',e=>{hover=e.pointerType!=='touch'},{signal});host.addEventListener('pointerleave',()=>{hover=false},{signal});
  visual.addEventListener('pointerdown',e=>{if((e.target as Element).closest?.('a,button')){down=null;return;}if(e.pointerType==='touch')down={x:e.clientX,y:e.clientY}},{signal});
  visual.addEventListener('pointerup',e=>{if(!down)return;const dx=e.clientX-down.x,dy=e.clientY-down.y;down=null;if(Math.abs(dx)>48&&Math.abs(dx)>Math.abs(dy)*1.4)go(index+(dx<0?1:-1),0);},{signal});
  visual.addEventListener('pointercancel',()=>{down=null},{signal});reduce.addEventListener('change',()=>{if(reduce.matches&&pending&&pendingAutomatic){request++;pending=false;pendingAutomatic=false;visual.setAttribute('aria-busy','false');}sync();restart();},{signal});
  const observer=new IntersectionObserver(([entry])=>{inView=entry.isIntersecting;});observer.observe(visual);
  signal.addEventListener('abort',()=>{request++;clearInterval(timer);clearTimeout(slow);observer.disconnect();down=null;for(const image of loaders.values()){image.removeAttribute('src');}loaders.clear();},{once:true});
  flip?.addEventListener('click',()=>go(index,phase===0?1:0),{signal});
  reflect();
  if (host.ownerDocument && flip) {
    void import('../cover-motion').then(({mountCoverMotion})=>{
      if(!live())return;
      fx=mountCoverMotion(host,visual,flip,signal,paused||reduce.matches);
    }).catch(()=>{ /* the static carousel, flip and swipe remain available */ });
  }
  paintImage();sync();
}
