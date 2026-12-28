// A+ Esthetic native admin calendar model. Pure transformation only; never writes Book.
import {shiftDay, startWeek, minutes, calendarDaySpan, appointmentParts} from './calendar.mjs';

// Previously approved fixed admin calendar window; identical every weekday.
export const VISIBLE_START_HOUR = 10;
export const VISIBLE_END_HOUR = 20;
const WINDOW_START = VISIBLE_START_HOUR * 60;
const WINDOW_END = VISIBLE_END_HOUR * 60;
const clamp = (value, low, high) => Math.min(high,Math.max(low,value));
const visibleSpan = span => {
  if (!span) return null;
  const lower=clamp(span.lower,WINDOW_START,WINDOW_END);
  const upper=clamp(span.upper,WINDOW_START,WINDOW_END);
  return upper>lower ? {lower,upper} : null;
};
const matching = (item, mode, col, provider, service) =>
  (provider === 'all' || String(item.staff_id)===provider) &&
  (service === 'all' || String(item.service_id)===service || item.kind) &&
  (mode==='week' ? true
    : mode==='provider' ? String(item.staff_id)===String(col.ref)
    : mode==='service' ? String(item.service_id)===String(col.ref)
    : true);

// Pack overlapping bookings into equal-width lanes for visual fidelity.
// Connected components share a lane count; independent events use full width.
export function packCalendarLanes(items) {
  const ordered=[...items].sort((a,b)=>a.lower-b.lower || b.upper-a.upper || String(a.id).localeCompare(String(b.id)));
  let group=[], ends=[], result=[];
  function flush(){
    for(const entry of group) result.push({...entry,lanes:ends.length});
    group=[];ends=[];
  }
  for(const item of ordered){
    if(group.length && item.lower>=Math.max(...ends))flush();
    let lane=ends.findIndex(t=>t<=item.lower);
    if(lane===-1)lane=ends.length;
    ends[lane]=item.upper;
    group.push({...item,lane});
  }
  flush();
  return result;
}

export function buildNativeCalendarTimeline({date,mode='day',providers=[],services=[],
  provider='all',service='all',calendar={},language='de'}) {
  if(!/^\d{4}-\d{2}-\d{2}$/.test(date))throw new Error('Invalid calendar day');
  if(!['day','week','provider','service'].includes(mode))throw new Error('Invalid calendar view');
  const weekStart=startWeek(date);
  const week=Array.from({length:7},(_,i)=>shiftDay(weekStart,i));
  const columns= mode==='week'
    ?week.map(day=>({id:day,date:day,title:day,ref:''}))
    :mode==='provider'
      ?providers.filter(p=>provider==='all'||String(p.id)===provider)
        .map(p=>({id:'staff:'+p.id,date,title:p.name,ref:String(p.id)}))
      :mode==='service'
        ?services.filter(s=>s.active && (service==='all'||String(s.id)===service))
          .map(s=>({id:'service:'+s.id,date,title:serviceDisplayName(s.name),ref:String(s.id)}))
        :[{id:date,date,title:date,ref:''}];
  const events=[];
  const bands=[];
  const bookings=Array.isArray(calendar.appointments)?calendar.appointments:[];
  const blocks=Array.isArray(calendar.blocks)?calendar.blocks:[];
  const availability=Array.isArray(calendar.availability)?calendar.availability:[];
  for(const [index,col] of columns.entries()){
    const colEvents=[];
    for(const item of bookings){
      if(!matching(item,mode,col,provider,service) || item.status==='cancelled')continue;
      for(const part of appointmentParts(item)){
        const span=calendarDaySpan(part,col.date,WINDOW_START,WINDOW_END,language);
        if(!span)continue;
        const buffer=part.type==='buffer';
        const duration=part.duration ? part.duration+' min' : '';
        const title=buffer ? (language==='en'?'Buffer ':'Pufferzeit ')+duration : String(item.customer_name||'');
        colEvents.push({
          id:part.type+':'+item.id,kind:part.type,date:col.date,column:index,...span,
          ...(buffer ? {action:'appointment:'+item.id} : {}),
          title,detail:buffer?'':serviceDisplayName(item.service_name),
          duration,meta:String(item.staff_name||''),start:span.startTime,
          end:span.endTime,status:String(item.status||''),
        });
      }
    }
    for(const item of blocks){
      const span=calendarDaySpan(item,col.date,WINDOW_START,WINDOW_END,language);
      if(!span || (provider!=='all' && String(item.staff_id)!==provider) ||
        (mode==='provider' && String(item.staff_id)!==col.ref) ||
        (mode==='service' && item.service_id && String(item.service_id)!==col.ref))continue;
      colEvents.push({
        id:(item.editable?'block:':'block-info:')+item.id,kind:item.kind==='note'?'note':'block',
        date:col.date,column:index,...span,
        title:String(item.text||'').split('\u2063')[0].trim(),
        detail:item.kind==='note'?'Notiz':'Gesperrt',
        start:span.startTime,end:span.endTime,
      });
    }
    events.push(...packCalendarLanes(colEvents));
    for(const slot of availability){
      if(slot.date!==col.date || (provider!=='all'&&String(slot.staff_id)!==provider) ||
        (mode==='provider'&&String(slot.staff_id)!==col.ref)) continue;
      if(mode==='service'){
        const svc=services.find(s=>String(s.id)===col.ref);
        if(!svc || !providers.some(p=>p.id===slot.staff_id && (p.services||[]).includes(svc.id)))continue;
      }
      for(const range of slot.ranges||[]){
        const lower=minutes(range.start), upper=minutes(range.end);
        if(Number.isFinite(lower)&&Number.isFinite(upper)&&upper>lower){
          const visible=visibleSpan({lower,upper});
          if(visible)bands.push({column:index,...visible});
        }
      }
    }
  }
  return {
    mode,date,weekStart,week,
    columns,events,bands,appointmentCount:events.filter(x=>x.kind==='appointment').length,
    // The same fixed 10:00–20:00 window for every date; server hours and
    // actual booking availability remain authoritative for create/update.
    firstHour:VISIBLE_START_HOUR,lastHour:VISIBLE_END_HOUR,provider,service,
    providers:providers.map(p=>({id:String(p.id),label:p.name})),
    services:services.filter(s=>s.active).map(s=>({id:String(s.id),label:serviceDisplayName(s.name)})),
  };
}
const serviceDisplayName = name => String(name??'').replace(/\s+[\-–—]\s+/g,' · ').replace(/[\-‐‑–—]/g,' ');
