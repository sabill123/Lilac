import type {Concert} from './cards';
import {concertRegistry,providerName} from './cards';
import {esc,fmtDateTime} from './ui';
import {getLocale} from './i18n';
import {parseAbsoluteInstant,ticketSaleState} from './server-clock';
import type {TicketSaleState} from './server-clock';
const L=(ko:string,ja:string)=>getLocale()==='ja'?ja:ko;
export type PlannedTicket={concert:Concert;opensAt:string|null;closesAt:string|null;label:string;key:string};
/** Home shows only the most urgent schedules; the full list lives behind the section header link. */
export const HOME_TICKET_LIMIT=4;
export function plannedTickets(list:Concert[]):PlannedTicket[]{
 const seen=new Set<string>(),out:PlannedTicket[]=[];
 for(const c of list){const windows=c.windows?.length?c.windows.map(w=>({opensAt:w.opensAt,closesAt:w.closesAt,label:w.label||c.saleType||''})):c.openSchedule?.length?c.openSchedule.map(w=>({opensAt:w.at,closesAt:w.endAt||c.closesAt||null,label:w.label||c.saleType||''})):[{opensAt:c.ticketOpenAt||null,closesAt:c.closesAt||null,label:c.saleType||c.ticketOpenLabel||''}];
 for(const w of windows){const key=[c.id,w.opensAt||'',w.closesAt||'',w.label].join('|');if(seen.has(key))continue;seen.add(key);out.push({concert:c,...w,key});}}
 return out;
}
export function homeTicketOrder(list:PlannedTicket[],now:number|null):PlannedTicket[]{
 const at=(x:PlannedTicket)=>{const a=parseAbsoluteInstant(x.opensAt),b=parseAbsoluteInstant(x.closesAt);return now===null?a??b??Infinity:a!==null&&a>now?a:b!==null&&b>now?b:a??Infinity;};
 return [...list].filter(x=>{if(now===null)return true;const end=parseAbsoluteInstant(x.closesAt);return end===null||end>now;}).sort((a,b)=>at(a)-at(b));
}
/* Remaining time. Under a day: HH:MM:SS. Under a week: days + HH:MM:SS. Beyond: whole days only. */
const pad=(x:number)=>String(x).padStart(2,'0');
const left=(ms:number)=>{const n=Math.max(0,Math.ceil(ms/1000)),d=Math.floor(n/86400),h=Math.floor(n%86400/3600),m=Math.floor(n%3600/60),s=n%60,hms=[h,m,s].map(pad).join(':');
 return d>=7?L(`${d}일 남음`,`あと${d}日`):d>0?L(`${d}일 `,`${d}日 `)+hms:hms;};
/* Countdown text and tone come from server-clock state only; nothing here claims seats or availability. */
function countdown(s:TicketSaleState):{text:string;tone:'count'|'note'}{
 if(s.reason==='open_time_unknown')return{text:L('마감까지 ','締切まで ')+left(s.msUntilClose||0),tone:'count'};
 if(s.phase==='upcoming')return{text:left(s.msUntilOpen||0),tone:'count'};
 if(s.phase==='open'&&s.msUntilClose!==null)return{text:L('마감까지 ','締切まで ')+left(s.msUntilClose),tone:'count'};
 if(s.reason==='clock_unsynced')return{text:L('서버 동기화 중','サーバー同期中'),tone:'note'};
 if(s.phase==='unknown')return{text:L('정확한 시각 원문 확인','正確な日時は原文で確認'),tone:'note'};
 return{text:L('실제 접수는 원문 확인','受付状況は原文で確認'),tone:'note'};
}
function phaseLabel(st:TicketSaleState):string{
 return st.reason==='open_time_unknown'?L('마감 예정','締切予定'):st.phase==='upcoming'?L('오픈까지','発売まで'):st.phase==='closed'?L('접수 마감 시각 지남','受付締切時刻を経過'):st.phase==='open'?(st.msUntilClose!==null?L('공고상 접수 기간','告知上の受付期間'):L('오픈 후 · 마감 미확인','発売後・締切未確認')):L('시각 확인 필요','日時は要確認');
}
const WD={ko:['일','월','화','수','목','금','토'],ja:['日','月','火','水','木','金','土']};
function dateCell(ms:number|null):string{
 if(ms===null)return '<span class="ht-date is-tba" aria-hidden="true"><b>'+L('미정','未定')+'</b></span>';
 const k=new Date(ms+9*3600e3),ja=getLocale()==='ja',mo=k.getUTCMonth()+1;
 return '<span class="ht-date" aria-hidden="true"><span class="ht-date-m">'+mo+(ja?'月':'월')+'</span><b>'+k.getUTCDate()+'</b><span class="ht-date-w">'+WD[ja?'ja':'ko'][k.getUTCDay()]+'</span></span>';
}
function kindLabel(x:PlannedTicket):string{
 const c=x.concert;if(x.label)return x.label;
 return c.fcOnly||c.fcFirst?L('팬클럽 선행','FC先行'):c.lottery?L('추첨','抽選'):'';
}
function artistLine(c:Concert):string{
 const a=(getLocale()==='ko'?c.performerKo||c.performer:c.performer||c.performerKo)||'';
 return a&&a.trim()!==c.title.trim()?a:'';
}
export function homeTicketHtml(items:PlannedTicket[],now:number|null,uncertaintyMs=0):string {
 const rows=homeTicketOrder(items,now).slice(0,HOME_TICKET_LIMIT);if(!rows.length)return '<p class="home-ticket-empty">'+L('예정된 오픈·마감 일정을 찾지 못했습니다. 전체 티켓에서 확인하세요.','発売・締切予定が見つかりません。チケット一覧をご確認ください。')+'</p>';
 return '<ol class="ht-agenda">'+rows.map(x=>{const c=x.concert;concertRegistry.set(c.id,c);const st=ticketSaleState(x,now,{uncertaintyMs});
  const openMs=parseAbsoluteInstant(x.opensAt),closeMs=parseAbsoluteInstant(x.closesAt);
  // Primary instant: the opening while it is ahead (or while the clock is unsynced), otherwise the close.
  const useOpen=st.phase==='upcoming'||(st.reason==='clock_unsynced'&&openMs!==null),target=useOpen?x.opensAt:x.closesAt||x.opensAt,targetMs=parseAbsoluteInstant(target);
  const which=targetMs===null?'':target===x.opensAt&&openMs!==null?L('오픈','発売'):L('마감','締切');
  const when=targetMs!==null?'<time class="ht-when-main" datetime="'+esc(new Date(targetMs).toISOString())+'"><span class="ht-when-k">'+which+'</span> '+esc(fmtDateTime(target)+' KST')+'</time>':'<span class="ht-when-main is-unknown">'+L('정확한 일시 미확인','正確な日時は未確認')+'</span>';
  const second=useOpen&&targetMs===openMs&&closeMs!==null?'<time class="ht-when-sub" datetime="'+esc(new Date(closeMs).toISOString())+'">'+L('마감 ','締切 ')+esc(fmtDateTime(x.closesAt))+'</time>':'';
  const kind=kindLabel(x),provider=providerName(c),artist=artistLine(c),cd=countdown(st);
  return '<li class="ht-row" data-ticket-key="'+esc(x.key)+'"><button type="button" class="ht-hit" data-open-concert="'+esc(c.id)+'">'+dateCell(targetMs)
   +'<span class="ht-main">'+(artist?'<span class="ht-artist">'+esc(artist)+'</span>':'')+'<b class="ht-title">'+esc(c.title)+'</b>'
   +((kind||provider)?'<span class="ht-meta">'+(kind?'<span class="ht-kind">'+esc(kind)+'</span>':'')+(provider?'<span class="ht-provider">'+esc(provider)+'</span>':'')+'</span>':'')+'</span>'
   +'<span class="ht-foot"><span class="ht-when">'+when+second+'</span><span class="ht-count"><span class="ht-count-label">'+phaseLabel(st)+'</span><strong class="ht-count-value" data-tone="'+cd.tone+'" data-ticket-countdown="'+esc(x.key)+'">'+esc(cd.text)+'</strong></span></span></button></li>';
 }).join('')+'</ol>';
}
export function updateTicketCountdowns(host:HTMLElement,items:PlannedTicket[],now:number|null,uncertaintyMs=0){const byKey=new Map(items.map(x=>[x.key,x]));host.querySelectorAll<HTMLElement>('[data-ticket-countdown]').forEach(el=>{const x=byKey.get(el.dataset.ticketCountdown||'');if(!x)return;const cd=countdown(ticketSaleState(x,now,{uncertaintyMs}));if(el.textContent!==cd.text)el.textContent=cd.text;if(el.dataset.tone!==cd.tone)el.dataset.tone=cd.tone;});}
