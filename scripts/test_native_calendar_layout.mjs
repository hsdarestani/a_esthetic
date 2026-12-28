import assert from 'node:assert/strict';
import {writeFileSync} from 'node:fs';
import {calendarDaySpan, intervalPresentation, calendarInterval} from '../www/mobile/calendar.mjs';
import {buildNativeCalendarTimeline, packCalendarLanes} from '../www/mobile/native-calendar-layout.mjs';

const providers=[
  {id:1,name:'Doctor A',services:[10,11]},
  {id:2,name:'Doctor B',services:[10]},
];
const services=[
  {id:10,name:'Consultation',active:true},
  {id:11,name:'Laser',active:true},
];
const appointment=(id,day,from,to,staff=1,service=10)=>({
  id,staff_id:staff,service_id:service,customer_name:'TEST-'+id,
  service_name:service===10?'Consultation':'Laser',staff_name:staff===1?'Doctor A':'Doctor B',
  date:day,start:from,end:to,
  start_at:day+'T'+from+':00+01:00',end_at:day+'T'+to+':00+01:00',
  status:'confirmed',
});
const calendar={
  appointments:[
    appointment(1,'2026-11-23','10:00','11:00'),
    appointment(2,'2026-11-23','10:30','11:30',2,10),
    appointment(3,'2026-11-23','12:00','12:45',1,11),
    appointment(4,'2026-11-24','10:15','11:00',1,10),
    appointment(5,'2026-11-29','14:00','15:00',1,11),
  ],
  blocks:[
    {id:90,kind:'note',editable:true,text:'TEST NOTE',staff_id:1,
      start_at:'2026-11-23T11:00:00+01:00',end_at:'2026-11-23T11:30:00+01:00'},
    {id:91,kind:'block',editable:false,text:'TEST BREAK',staff_id:2,
      start_at:'2026-11-23T13:00:00+01:00',end_at:'2026-11-23T13:45:00+01:00'},
  ],
  availability:[
    {date:'2026-11-23',staff_id:1,ranges:[{start:'08:00',end:'17:00'}]},
    {date:'2026-11-23',staff_id:2,ranges:[{start:'09:00',end:'18:00'}]},
  ],
};
const model=(mode, provider='all',service='all',date='2026-11-23')=>
  buildNativeCalendarTimeline({date,mode,providers,services,provider,service,calendar});
const day=model('day');
assert.equal(day.mode,'day');
assert.equal(day.weekStart,'2026-11-23');
assert.equal(day.columns.length,1);
assert.equal(day.events.filter(e=>e.kind==='appointment').length,3);
assert.equal(day.events.find(e=>e.id==='appointment:1').lower,600);
assert.equal(day.events.find(e=>e.id==='appointment:1').upper,660);
assert.equal(day.events.find(e=>e.id==='appointment:1').lanes,2);
assert.equal(day.events.find(e=>e.id==='appointment:2').lanes,2);
assert.notEqual(day.events.find(e=>e.id==='appointment:1').lane,
  day.events.find(e=>e.id==='appointment:2').lane);
assert.equal(day.events.find(e=>e.id==='appointment:3').lanes,1);
assert.equal(day.events.find(e=>e.id==='block:90').kind,'note');
assert.equal(day.events.filter(e=>e.kind==='block')[0].id,'block-info:91');
assert.equal(day.bands.length,2);
const week=model('week');
assert.equal(week.columns.length,7);
assert.deepEqual(week.week,['2026-11-23','2026-11-24','2026-11-25','2026-11-26','2026-11-27','2026-11-28','2026-11-29']);
assert.equal(week.events.find(e=>e.id==='appointment:4').column,1);
assert.equal(week.events.find(e=>e.id==='appointment:5').column,6);
const providerView=model('provider');
assert.equal(providerView.columns.length,2);
assert.equal(providerView.events.find(e=>e.id==='appointment:2').column,1);
assert.equal(model('provider','1').columns.length,1);
assert.equal(model('service').columns.length,2);
assert.equal(model('service','all','11').events.filter(e=>e.kind==='appointment').length,1);
assert.equal(model('day','2').events.filter(e=>e.kind==='appointment').length,1);
assert.equal(model('week','all','11').events.filter(e=>e.kind==='appointment').length,2);
assert.equal(packCalendarLanes([
  {id:'A',lower:540,upper:580},
  {id:'B',lower:580,upper:600},
]).every(e=>e.lanes===1),true,'touching appointments are not overlapping');
const midnight = buildNativeCalendarTimeline({
  date:'2026-11-23',mode:'week',providers,services,calendar:{
    appointments:[{...appointment(12,'2026-11-23','23:30','00:30'),
      end_at:'2026-11-24T00:30:00+01:00'}],
  },
});
assert.equal(midnight.events.length,0,'overnight events outside approved 10:00–20:00 are hidden');
const clipped = buildNativeCalendarTimeline({date:'2026-11-23',mode:'day',providers,services,
  calendar:{appointments:[
    appointment(101,'2026-11-23','09:00','10:00'),
    appointment(102,'2026-11-23','09:30','10:30'),
    appointment(103,'2026-11-23','19:30','21:00'),
    appointment(104,'2026-11-23','20:00','21:00'),
  ],blocks:[{id:105,kind:'block',editable:true,text:'All day',staff_id:1,
    start_at:'2026-11-23T00:00:00+01:00',end_at:'2026-11-24T00:00:00+01:00'}],
  availability:[{date:'2026-11-23',staff_id:1,ranges:[{start:'08:00',end:'21:00'}]}]}});
assert.equal(clipped.firstHour,10);
assert.equal(clipped.lastHour,20);
assert.equal(clipped.events.some(e=>e.id==='appointment:101'),false);
assert.equal(clipped.events.find(e=>e.id==='appointment:102').lower,600);
assert.equal(clipped.events.find(e=>e.id==='appointment:102').upper,630);
assert.equal(clipped.events.find(e=>e.id==='appointment:103').upper,1200);
assert.equal(clipped.events.some(e=>e.id==='appointment:104'),false);
assert.deepEqual(clipped.bands.map(b=>[b.lower,b.upper]),[[600,1200]]);
assert.equal(clipped.events.find(e=>e.kind==='block').lower,600);
assert.equal(clipped.events.find(e=>e.kind==='block').upper,1200);
assert.throws(()=>model('bad'),/Invalid calendar view/);
console.log('PASS fixed 10:00–20:00 daily calendar, clipped intervals and day/week/provider/service, real hour geometry, lanes, notes, blocks, availability, midnight, filters');

// Every case is tested against the shared fallback and the native day/week model.
const station={id:300,kind:'block',editable:false,text:'Station',staff_id:1,
  date:'2026-12-14',start:'10:00',end:'17:00',
  start_at:'2026-12-14T10:00:00+01:00',end_at:'2026-12-15T17:00:00+01:00'};
const event=(item,day,mode='day')=>buildNativeCalendarTimeline({date:day,mode,providers,services,
  calendar:{blocks:[item]}}).events.find(e=>e.date===day);
const check=(item,day,lower,upper,before,after,webLower=lower,webUpper=upper)=>{
  const entry=event(item,day);
  assert.ok(entry,day);
  assert.deepEqual([entry.lower,entry.upper,entry.continuesBefore,entry.continuesAfter],[lower,upper,before,after]);
  const fallback=calendarDaySpan(item,day);
  assert.deepEqual([fallback.lower,fallback.upper],[webLower,webUpper]);
  assert.equal(fallback.intervalLabel,entry.intervalLabel);
  assert.equal(event(item,day,'week').intervalLabel,entry.intervalLabel);
  if(before||after)assert.ok(entry.continuationLabel);
};
assert.equal(intervalPresentation(station).intervalLabel,'14.12.2026 10:00 – 15.12.2026 17:00');
check(station,'2026-12-14',600,1200,false,true,600,1440);
check(station,'2026-12-15',600,1020,true,false,0,1020);
assert.equal(event(station,'2026-12-16'),undefined);
assert.equal(event(station,'2026-12-15').id,'block-info:300');
const extended={...station,end_at:'2026-12-17T17:00:00+01:00'};
for(const day of ['2026-12-15','2026-12-16'])check(extended,day,600,1200,true,true,0,1440);
assert.equal(event(extended,'2026-12-16').continuationLabel,'↑ Fortsetzung ↓');
const year={...station,start_at:'2026-12-31T18:00:00+01:00',end_at:'2027-01-01T11:00:00+01:00'};
check(year,'2026-12-31',1080,1200,false,true,1080,1440);
check(year,'2027-01-01',600,660,true,false,0,660);
assert.equal(intervalPresentation(year).intervalLabel,'31.12.2026 18:00 – 01.01.2027 11:00');
const month={...station,start_at:'2026-11-30T19:00:00+01:00',end_at:'2026-12-01T10:30:00+01:00'};
check(month,'2026-11-30',1140,1200,false,true,1140,1440);
check(month,'2026-12-01',600,630,true,false,0,630);
const midnightExact={...station,end_at:'2026-12-15T00:00:00+01:00'};
assert.equal(event(midnightExact,'2026-12-15'),undefined,'exclusive midnight end');
assert.equal(calendarDaySpan(midnightExact,'2026-12-15'),null);
for(const duration of [15,30,45,60,240]){
  const start=600,end=600+duration;
  const time=m=>String(Math.floor(m/60)).padStart(2,'0')+':'+String(m%60).padStart(2,'0');
  const item=appointment(duration,'2026-12-14',time(start),time(end));
  const entry=buildNativeCalendarTimeline({date:item.date,calendar:{appointments:[item]}}).events[0];
  assert.deepEqual([entry.lower,entry.upper,entry.multiDay,entry.continuationLabel],[start,end,false,'']);
  assert.equal(calendarDaySpan(item,item.date).upper-calendarDaySpan(item,item.date).lower,duration);
}
for(const [start_at,end_at,startDate,endDate,expectedStart,expectedEnd] of [
  ['2026-03-28T18:00:00Z','2026-03-29T09:00:00Z','2026-03-28','2026-03-29','19:00','11:00'],
  ['2026-10-24T17:00:00Z','2026-10-25T10:00:00Z','2026-10-24','2026-10-25','19:00','11:00'],
]) {
  const item={...station,start_at,end_at};
  const interval=calendarInterval(item);
  assert.deepEqual(interval.start,{date:startDate,time:expectedStart});
  assert.deepEqual(interval.end,{date:endDate,time:expectedEnd});
  check(item,startDate,1140,1200,false,true,1140,1440);
  check(item,endDate,600,660,true,false,0,660);
}
assert.equal(calendarInterval({start_at:'2026-10-25T00:30:00Z',end_at:'2026-10-25T01:30:00Z'}).start.time,'02:30');
assert.equal(calendarInterval({start_at:'2026-10-25T00:30:00Z',end_at:'2026-10-25T01:30:00Z'}).end.time,'02:30');
assert.equal(intervalPresentation(station,'en').intervalLabel,'14/12/2026 10:00 – 15/12/2026 17:00');
assert.equal(station.end_at,'2026-12-15T17:00:00+01:00','input timestamp is not mutated');
console.log('PASS shared native/web multi-day intervals, 15/30/45/60/240 minute geometry, intermediate days, exclusive midnight, month/year boundaries, Berlin DST, German/English labels and source editability');

const date='2026-12-30';
const clinical={...appointment(44,date,'14:30','15:10'),treatment_end_at:date+'T14:00:00Z',
  reserved_end_at:date+'T15:10:00+01:00'};
const fixture={appointments:[clinical],blocks:[{id:91,staff_id:1,kind:'block',date,start:'15:15',end:'15:30',text:'Pause'},
  {id:92,staff_id:1,kind:'note',date,start:'15:30',end:'16:00',text:'Rückruf'}],
  availability:[{date,staff_id:1,ranges:[{start:'10:00',end:'18:00'}]}]};
for(const mode of ['day','week','provider','service']){
  const timeline=buildNativeCalendarTimeline({date,mode,providers,services,provider:'1',service:'10',calendar:fixture});
  assert.deepEqual(timeline.events.map(e=>[e.kind,e.lower,e.upper,e.lanes]),[
    ['appointment',870,900,1],['buffer',900,910,1],['block',915,930,1],['note',930,960,1]]);
  assert.equal(timeline.appointmentCount,1);
  assert.equal(timeline.events[0].duration,'30 min');
  assert.equal(timeline.events[1].title,'Pufferzeit 10 min');
  assert.equal(timeline.events[1].action,'appointment:44');
  if(mode==='day' && process.env.APLUS_NATIVE_QA_FIXTURES){
    const screen={title:'Kalender',timeline:{...timeline,language:'de'},activeTab:'calendar',tabs:[],actions:[],fields:[],rows:[]};
    writeFileSync(process.env.APLUS_NATIVE_QA_FIXTURES+'/02e-buffer.json',JSON.stringify({screen,calendar:screen,actions:{}}));
  }
}
for(const treatment_end_at of [undefined,'bad',clinical.start_at,clinical.end_at,date+'T16:00:00+01:00']){
  const {events}=buildNativeCalendarTimeline({date,calendar:{appointments:[{...clinical,treatment_end_at}]}});
  assert.deepEqual(events.map(e=>[e.kind,e.lower,e.upper]),[['appointment',870,910]]);
}
console.log('PASS 30 December: 30 minutes treatment, 10 buffer, 5 free, 15 blocked in all views');
