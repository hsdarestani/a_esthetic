import assert from 'node:assert/strict';
import { mock } from 'node:test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
mock.timers.enable({apis:['Date'], now: new Date('2026-11-23T12:00:00+01:00')});
import { mountNativeWorkspace, germanDate, canonicalDate, displayCopy, internationalPhone } from '../www/mobile/native-workspace.mjs';
assert.equal(displayCopy('Wallet-Verlauf – Test'),'Wallet Verlauf · Test');
assert.equal(germanDate('2026-11-25 · 16:00'),'25.11.2026 · 16:00');
assert.equal(canonicalDate('25.11.2026'),'2026-11-25');
assert.equal(canonicalDate('29.02.2024'),'2024-02-29');
assert.equal(canonicalDate('29.02.2026'),null);
for (const [raw, expected] of [
  ['(030) 23125 000', '+493023125000'], ['+49 (0) 30 23125-000', '+493023125000'],
  ['0049 30 / 23125000', '+493023125000'], ['+44 20 7946 0000', '+442079460000'],
  ['+44 (0)20 7946 0000', '+442079460000'], ['+39 02 12345678', '+390212345678'], ['0049 00 123456', ''],
  ['+49 30 23125000 ext. 3', ''], ['0690abc0000', ''], ['123', ''], ['', ''],
]) assert.equal(internationalPhone(raw),expected,raw);

let current, onAction, closed = false, lastTimelineScreen;
let choose = async()=>({cancelled:true});
let confirm = async()=>({confirmed:false});
let preview = async()=>{};
const uploads=[];
const contactActions=[], calendarCommands=[], copiedContacts=[], contactWrites=[];
let contact={id:23,name:'Demo patient',email:'demo@example.test',phone:'069000000',contact_revision:'initial'};
let externalUnavailable=false, conflict=false, bookingFailure=false, bookingBlocked=false, lastBookingNotice;
let uploadFailures=0, patientRequests=0, loggedOut=0, sessionExpired=false;
const checkpoints=new Map();
const navigation={
  async read(scope){return checkpoints.get(scope);},
  save(scope,state){checkpoints.set(scope,structuredClone(state));}
};
const fixtureDir=process.env.APLUS_NATIVE_QA_FIXTURES;
function capture(name){
  if(!fixtureDir)return;
  mkdirSync(fixtureDir,{recursive:true});
  writeFileSync(join(fixtureDir,name+'.json'),JSON.stringify({screen:current,calendar:lastTimelineScreen}));
}
const preferences={aplus_language:'en'};
globalThis.localStorage={getItem:key=>preferences[key]??null,setItem:(key,value)=>{preferences[key]=value;}};
Object.defineProperty(globalThis,'navigator',{value:{language:'en'}});
globalThis.Capacitor={Plugins:{NativeStaff:{
  async present({screen}){current=screen;},
  async render({screen,bookingNotice}){current=screen;lastBookingNotice=bookingNotice;if(screen.timeline)lastTimelineScreen=screen;},
  async dismiss(){closed=true;},
  async pickPhoto(){return choose();},
  async pickPDF(){return choose();},
  async takePhoto(){return choose();},
  async confirmUpload(options){return confirm(options);},
  async previewPDF(options){return preview(options);},
  async openContact(options){contactActions.push(options);if(externalUnavailable)throw new Error('fixture unavailable');},
  async copyContact(options){copiedContacts.push(options.value);},
  async addListener(name,fn){assert.equal(name,'action');onAction=fn;return{remove(){onAction=null;}};},
}}};
let localBooking=false, omitCurrentPatient=false, multiDayFixture=false;
let lastCalendar, lastFinancialUpdate, officeRevision='v1', sourceEditEnabled=false, accountMode='linked', invoiceRequests=0, invoiceMode='error';
const officeSettings={company_name:'A+ Esthetic Demo',street:'Testweg 1',postal_code:'60313',city:'Frankfurt',
  email:'office@example.test',phone:'0691',tax_number:'',vat_id:'',bank_name:'',iban:'',bic:'',
  invoice_prefix:'RE',next_sequence:1};
globalThis.fetch=async(url,opts)=>{
  assert.match(opts.headers.Authorization,/^Bearer synthetic-test-token$/);
  const path=new URL(url).pathname;
  let result;
  if(sessionExpired)return {ok:false,status:401};
  if(path.endsWith('/overview/'))result={today:3,upcoming_count:14,patient_count:37,provider_count:2,intake_review_count:1,
    provider_today:[{id:1,name:'Demo clinician',count:3}],upcoming:[{id:44,customer_name:'Synthetic patient',date:'2026-11-23',start:'10:00',staff_name:'Demo clinician',service_name:'Consult',status:'confirmed'}]};
  else if(path.endsWith('/catalog/'))result={
    providers:[{id:1,name:'Dr. Ariane Demo',services:[1]},{id:2,name:'A+ Esthetic (SimplyBook #7)',source_managed:true,services:[2]}],
    services:[{id:1,name:'Consult',active:true},{id:2,name:'Imported',slug:'simplybook-event-7',active:true,source_managed:true}],
  };
  else if(path.endsWith('/calendar/')){
    lastCalendar=new URL(url).searchParams.get('start');
    const diagnostic=new URL(url).searchParams.get('diagnose');
    result={
      calendar_editability_contract:'source-revisions-v2',calendar_actor_role:'admin',
      appointments:[{id:44,customer_id:23,customer_name:'Synced patient',service_name:'Consult',staff_name:'Demo clinician',staff_id:1,service_id:1,
        date:'2026-11-23',start:'10:00',end:'10:30',
        start_at:'2026-11-23T10:00:00+01:00',treatment_end_at:'2026-11-23T10:20:00+01:00',end_at:'2026-11-23T10:30:00+01:00',source_managed:!localBooking,source_editable:sourceEditEnabled,status:'confirmed',revision:'synthetic-revision'}],
      blocks:[
        {id:90,record_id:90,staff_id:1,editable:false,source_editable:false,source_revision_available:false,source_managed:true,source_editability_reason:'source_revision_missing',...(diagnostic==='block:90'?{source_readback_diagnostic:'source_scope_not_supported'}:{}),date:'2026-11-23',start:'12:00',end:'13:00',
          kind:'block',text:'Synced SimplyBook note',start_at:'2026-11-23T12:00:00+01:00',end_at:'2026-11-23T13:00:00+01:00'},
        {id:91,staff_id:1,editable:false,source_managed:false,date:'2026-11-23',start:'13:00',end:'14:00',
          kind:'note',text:'Legacy Book note',start_at:'2026-11-23T13:00:00+01:00',end_at:'2026-11-23T14:00:00+01:00'},
      ],availability:[]
    };
    if(multiDayFixture){
      result.blocks = [{...result.blocks[0],text:'Station',date:'2026-12-14',start:'10:00',end:'17:00',
        start_at:'2026-12-14T10:00:00+01:00',end_at:'2026-12-15T17:00:00+01:00'}];
      result.appointments=[];
    }
  }
  else if(path.endsWith('/patients/'))result={items:omitCurrentPatient?[]:[{id:23,name:'Demo patient',email:'demo@example.test'}],has_more:new URL(url).searchParams.get('page')==='1'};
  else if(path.endsWith('/patient/23/contact/')){
    if(opts.body){
      const body=JSON.parse(opts.body);
      contactWrites.push(body);
      if(conflict)return {ok:false,status:409};
      assert.equal(body.revision,contact.contact_revision);
      const {revision,...changes}=body;
      contact={...contact,...changes,contact_revision:'updated'};
    }
    result={patient:{...contact}};
  }
  else if(path.endsWith('/patient/23/')){patientRequests++;result={patient:{...contact},appointments:[{id:46,public_id:'00000000-0000-4000-8000-000000000046',date:'2026-11-20',start:'11:30',service_name:'Consult',staff_name:'Demo clinician',status:'completed'}],records:[{id:'00000000-0000-4000-8000-000000000099',title:'Synthetic clinical note',date:'2026-11-20',note:'Synthetic record for UI testing',kind:'note',has_file:false}]};}
  else if(path.endsWith('/customers/'))result={items:[{id:25,name:'Demo patient',email:'demo@example.test',book_customer_id:accountMode==='unlinked'?null:23,address:{street:'Testweg 1',postal_code:'60313',city:'Frankfurt'}}]};
  else if(path.endsWith('/patient-account/23/')){if(accountMode==='fallback'||accountMode==='unlinked')return {ok:false,status:404};result={customer_id:accountMode==='null-verified'?null:25};}
  else if(path.endsWith('/customers/25/')){if(accountMode==='missing-detail')return {ok:false,status:404};result={customer:{id:25,name:'Demo patient',coins:240,credit_cents:1500},packages:[{id:1,name:'Synthetic package',remaining_sessions:2,expires_at:'2027-01-01',status:'active'}]};}
  else if(path.endsWith('/records/99/'))return new Response('%PDF-1.7 synthetic');
  else if(path.endsWith('/appointment/')&&opts.body&&bookingBlocked)return {ok:false,status:409,json:async()=>({ok:false,error:'conflict',message:'Die gewählte Zeit ist gesperrt.'})};
  else if(path.endsWith('/appointment/')&&opts.body&&bookingFailure)return {ok:false,status:400,json:async()=>({ok:false,error:'invalid_request',message:'Patient, Behandlung oder Behandler ist nicht verfügbar.'})};
  else if(/\/(appointment|appointment-reminder|block|availability)\/$/.test(path)&&opts.body){calendarCommands.push({path,body:JSON.parse(opts.body)});result={ok:true,id:44};}
  else if(path.endsWith('/record-upload/')){
    uploads.push(JSON.parse(opts.body));
    if(uploadFailures-->0)throw new TypeError('Synthetic connection loss after upload request');
    result={ok:true,id:100};
  }
  else if(path.endsWith('/invoices/25/')){invoiceRequests++;if(invoiceMode==='error')return {ok:false,status:404};result={items:[{id:7,customer_id:25,number:'RE-TEST',status:'issued',service_date:'2026-11-20',total_cents:4200},{id:8,customer_id:99,number:'OTHER-PATIENT',status:'issued',total_cents:9000}]};}
  else if(path.endsWith('/tariff-catalog/'))result={items:[{number:'1',de:'Beratung',en:'Consultation',points:80}],treatments:{},synthetic_reference_available:false};
  else if(path.endsWith('/quote/'))result={subtotal_cents:1072,tax_cents:204,total_cents:1276,items:[{goae_number:'1',description:'Consultation',quantity:'1',factor:'2.30',gross_cents:1276}]};
  else if(path.endsWith('/forms/'))result={items:[{id:17,name:'Synthetic patient',email:'synthetic@example.test',created_at:'2026-11-23T14:00:00Z',status:'review'}]};
  else if(path.endsWith('/forms/17/'))result={submission:{id:17,identity:{first_name:'Synthetic',last_name:'Patient'},answers:{allergies:'None'},created_at:'2026-11-23T14:00:00Z',status:'review',signature_png:''}};
  else if(path.endsWith('/invoice-settings/')){
    if(opts.body){lastFinancialUpdate=JSON.parse(opts.body);officeRevision='v2';result={ok:true,revision:officeRevision};}
    else result={ok:true,revision:officeRevision,ready_for_issue:false,settings:officeSettings};
  }
  else throw Error('Unexpected endpoint '+path);
  return {ok:true,json:async()=>result};
};
const pause=()=>new Promise(r=>setTimeout(r,20));
const click=async(id,values={},extra={})=>{onAction({id,values,...extra});await pause();};
let native=await mountNativeWorkspace({token:'synthetic-test-token',identity:{role:'admin',name:'Demo Admin'},
  origin:'https://example.test',navigation,logout:()=>{loggedOut++;}});
assert.equal(current.title,'Welcome');
assert.equal(current.hero,'Practice overview');
assert.match(current.rows[0].detail,/23\.11\.2026/);
assert.equal(current.metrics[0].detail,'3');
capture('01-dashboard');
assert.equal(current.tabs.filter(t=>t.selected).length,1);
assert.equal(current.tabs.find(t=>t.selected).id,'home');
assert.deepEqual(current.tabs.map(t=>t.id),['home','calendar','patients','settings']);
assert.ok(!current.shortcuts.some(t=>['intakes','billing-search'].includes(t.id)));
assert.ok(!current.metrics.some(t=>t.id==='intakes'));
await click('calendar');
assert.equal(current.week.length,7);
assert.equal(current.tabs.find(t=>t.selected).id,'calendar');
assert.equal(current.timeline.mode,'day','native calendar must be a real time grid');
assert.equal(current.timeline.columns.length,1);
assert.equal(current.timeline.firstHour,10);
assert.equal(current.timeline.lastHour,20);
assert.equal(current.timeline.providers.length,2);
assert.equal(current.timeline.provider,'1','admin calendar initially filters to Ariane');
assert.equal(current.fields.find(f=>f.id==='provider_filter').value,'1');
assert.ok(current.timeline.events.some(e=>e.id==='block-info:90'));
assert.equal(current.timeline.events.find(e=>e.kind==='buffer').action,'appointment:44');
capture('02-calendar');
const touchCalendar = structuredClone(current);
await click('cal-mode:week');
assert.equal(current.timeline.columns.length,7);
capture('02b-calendar-week');
await click('cal-mode:day');
await click('block-info:90');
const touchBlock = structuredClone(current);
assert.match(current.message,/SimplyBook/);
assert.ok(!current.actions.some(x=>x.id==='save-block-edit'));
await click('block-editability-diagnostic');
assert.equal(current.title,'Editability diagnostic');
assert.ok(current.rows.some(x=>x.label==='API contract'&&x.detail==='source-revisions-v2'));
assert.ok(current.rows.some(x=>x.label==='Source readback'&&x.detail==='source_scope_not_supported'));
assert.ok(current.rows.some(x=>x.label==='source_editable'&&x.detail==='false'));
await click('calendar');
await click('block-info:91');
assert.match(current.message,/Book administration/);
await click('calendar');
await click('new-appointment');
assert.equal(current.presentation,'calendar-sheet');
assert.equal(current.layout,'simplybook-form');
assert.equal(current.formType,'booking');
assert.deepEqual(current.fields.slice(0,3).map(f=>f.id),['service_id','staff_id','customer_id']);
assert.equal(current.fields.find(f=>f.id==='customer_id').value,'');
assert.equal(current.fields.find(f=>f.id==='service_id').value,'');
capture('03-new-appointment');
const touchCreate = structuredClone(current);
assert.ok(!current.fields.find(f=>f.id==='staff_id').options.some(o=>o.value==='2'),'imported provider unavailable for local booking');
assert.ok(!current.fields.find(f=>f.id==='service_id').options.some(o=>o.value==='2'),'imported service unavailable for local booking');
await click('calendar-client-search',{...Object.fromEntries(current.fields.map(f=>[f.id,f.value])),_patient_query:'Demo'});
assert.equal(current.openChoice,'customer_id');
assert.equal(current.choiceQuery,'Demo');
assert.ok(current.fields.find(f=>f.id==='customer_id').options.some(o=>o.label==='Demo patient'));
capture('03b-client-picker');
const bookingFields={customer_id:'23',staff_id:'1',service_id:'1',date:'23.11.2026',start:'10:00'};
const beforeBooking=calendarCommands.length;
await click('save-new',{...bookingFields,service_id:'2'});
assert.match(current.message,/not assigned to this provider/);
assert.equal(calendarCommands.length,beforeBooking);
await click('save-new',{...bookingFields,start:'10:07'});
assert.match(current.message,/15[- ]minute increments/);
assert.equal(calendarCommands.length,beforeBooking);
bookingFailure=true;
await click('save-new',bookingFields);
assert.match(current.message,/Patient, Behandlung oder Behandler ist nicht verfügbar/);
bookingFailure=false;
bookingBlocked=true;
await click('save-new',{...bookingFields,start:'12:00'});
assert.equal(current.bookingWarning,true);
assert.equal(lastBookingNotice.title,'Time blocked');
assert.match(current.message,/selected time is blocked.*not saved/i);
assert.equal(current.fields.find(f=>f.id==='start').value,'12:00');
assert.equal(current.fields.find(f=>f.id==='customer_id').value,'23');
assert.equal(calendarCommands.length,beforeBooking);
bookingBlocked=false;
await click('save-new',bookingFields);
assert.equal(lastBookingNotice,undefined);
assert.notEqual(current.bookingWarning,true);
assert.equal(calendarCommands.at(-1).body.date,'2026-11-23');
assert.equal(calendarCommands.at(-1).body.start,'10:00');
await click('calendar');
await click('new-block');
assert.equal(current.layout,'simplybook-form');
assert.equal(current.formType,'block');
assert.equal(current.fields.find(f=>f.id==='kind').value,'note');
capture('04-block');
assert.ok(!current.fields.find(f=>f.id==='staff_id').options.some(o=>o.value==='2'),'imported provider unavailable for local blocks');
const realFetch=globalThis.fetch, attempts=[];
let failRead=false, failWrite=true, releaseWrite;
globalThis.fetch=async (url,opts)=>{
  if(url.includes('/block/') && opts.body){
    attempts.push(JSON.parse(opts.body));
    if(failWrite)return {ok:false,status:409,json:async()=>({message:'In diesem Zeitraum gibt es bereits einen Termin.'})};
    if(attempts.length===2){
      await new Promise(resolve=>{releaseWrite=resolve;});
      throw new TypeError('response lost');
    }
    failRead=true;
    return {ok:true,json:async()=>({ok:true,id:99,replayed:true})};
  }
  if(failRead && url.includes('/calendar/'))throw new TypeError('calendar offline');
  return realFetch(url,opts);
};
const blockFields={staff_id:'1',kind:'block',date:'16.05.2027',start:'09:30',end:'11:30'};
await click('save-block-new',blockFields);
assert.match(current.message,/bereits einen Termin/);
assert.doesNotMatch(current.message,/409/);
assert.equal(attempts.length,1);
failWrite=false;
const originalKey=current.screenKey;
await click('save-block-new',blockFields,{screenKey:originalKey});
assert.equal(current.busy,true);
await click('save-block-new',blockFields,{screenKey:originalKey});
assert.equal(attempts.length,2);
releaseWrite();
await pause();
assert.equal(attempts.length,3);
assert.deepEqual(attempts[1],attempts[2]);
assert.equal(current.title,'Saved');
assert.ok(!current.actions.some(row=>row.id==='save-block-new'));
globalThis.fetch=realFetch;
await click('calendar');
await click('date:2026-11-23');
await click('calendar');
await click('settings');
await click('services');
await click('service:2');
assert.match(current.message,/SimplyBook/);
assert.ok(!current.actions.some(a=>a.id==='save-service'));
await click('calendar');
await click('availability');
assert.equal(current.layout,'simplybook-form');
assert.equal(current.formType,'availability');
assert.ok(!current.actions.some(a=>a.id==='save-availability'),'provider and date must be loaded before editing');
await click('load-availability',{staff_id:'1',date:'23.11.2026'});
assert.ok(current.actions.some(a=>a.id==='save-availability'));
assert.ok(!current.fields.some(f=>['staff_id','date'].includes(f.id)),'loaded provider/date cannot silently change');
await click('save-availability',{operation:'daily',closed:'no',start_1:'09:00',end_1:'18:00',start_2:'',end_2:''});
assert.equal(calendarCommands.at(-1).body.staff_id,1);
assert.equal(calendarCommands.at(-1).body.date,'2026-11-23');
await click('availability');
capture('06-working-hours');
await click('load-availability',{staff_id:'2',date:'23.11.2026'});
assert.match(current.message,/SimplyBook/);
assert.ok(!current.actions.some(a=>a.id==='save-availability'));
await click('calendar');
await click('appointment:44');
capture('05-appointment-details');
assert.ok(current.rows.some(x=>x.label==='Buffer' && x.detail.includes('10 min')));
assert.ok(current.rows.some(x=>x.label==='Treatment duration' && x.detail==='20 min'));
assert.ok(current.rows.some(x=>x.detail==='demo@example.test'),'appointment shows verified patient email');
assert.ok(current.rows.some(x=>x.label.includes('10:00 · 10:20')));
assert.ok(current.rows.some(x=>x.detail==='10:30'),'appointment shows the reserved end separately');
assert.ok(current.actions.some(x=>x.id==='patient:23'),'appointment has direct patient record action');
await click('appointment-call');assert.equal(contactActions.at(-1).phone,'+4969000000');
await click('appointment-whatsapp');assert.equal(contactActions.at(-1).channel,'whatsapp');
await click('appointment-reminder');assert.ok(current.actions.some(x=>x.id==='confirm-appointment-reminder'));
await click('confirm-appointment-reminder');assert.equal(calendarCommands.at(-1).body.id,44);assert.equal(current.title,'Reminder created');
await click('appointment:44');
assert.match(current.message,/SimplyBook/);
assert.ok(!current.actions.some(x=>x.id==='edit-appointment' || x.id==='cancel-appointment'));
await click('calendar');
const selectedDay=()=>current.week.find(x=>x.selected)?.id;
const originalDay=selectedDay();
const navStart=current;
await click('day-next');
const navNext=current;
assert.notEqual(selectedDay(),originalDay,'calendar body swipe advances one day');
await click('day-prev');
assert.equal(selectedDay(),originalDay,'calendar body swipe reverses one day');
const previous=lastCalendar;
await click('week-next');
assert.notEqual(lastCalendar,previous);
await click('apply-calendar-filter',{calendar_mode:'week',provider_filter:'all',service_filter:'all'});
const navWeek=current;
const previousWeek=lastCalendar;
await click('day-next');
if(fixtureDir)writeFileSync(join(fixtureDir,'02a-calendar-navigation.json'),JSON.stringify({screen:navStart,calendar:navStart,transitions:[navNext,navWeek,current]}));
assert.notEqual(lastCalendar,previousWeek,'calendar body swipe advances a full week in week mode');
await click('cal-mode:provider');
assert.equal(current.timeline.mode,'provider');
await click('cal-mode:service');
assert.equal(current.timeline.mode,'service');
await click('cal-mode:day');
assert.equal(current.timeline.mode,'day');
await click('cal-provider:1');
assert.equal(current.timeline.provider,'1');
await click('cal-provider:all');
assert.equal(current.timeline.provider,'all');
await click('calendar');
assert.equal(current.timeline.provider,'all','explicit All filter survives calendar reopen');
await click('cal-today');
assert.equal(current.timeline.date,selectedDay().slice('date:'.length),'selected week strip ID includes action prefix');
await click('settings');
assert.equal(current.title,'Settings');
assert.ok(current.rows.some(r=>r.id==='booking-notifications'));
let pushRegistrationCount=0;
globalThis.Capacitor.Plugins.PushNotifications={checkPermissions:async()=>({receive:'granted'})};
globalThis.APlusNativePush={register:async()=>{pushRegistrationCount++;return true;}};
await click('booking-notifications');
assert.equal(current.title,'Booking notifications');
assert.ok(current.rows.some(r=>r.detail==='Allowed'));
await click('register-booking-push');
assert.equal(pushRegistrationCount,1);
await click('settings');
delete globalThis.APlusNativePush;
delete globalThis.Capacitor.Plugins.PushNotifications;
await click('language');
assert.equal(current.title,'Language');
await click('save-language',{language:'de'});
assert.equal(preferences.aplus_language,'de');
assert.equal(current.title,'Einstellungen');
assert.ok(current.tabs.some(tab=>tab.label==='Kalender'));
await click('calendar');
assert.equal(current.title,'Kalender');
await click('settings');
await click('language');
await click('save-language',{language:'en'});
assert.equal(current.title,'Settings');
assert.ok(current.tabs.some(tab=>tab.label==='Calendar'));
for(const removed of ['office','intakes','billing-search','invoice-form','billing-settings','submission:17']){
  await click(removed);assert.equal(current.title,'Settings','removed Office action must not navigate');
}
await click('patients');
capture('12-patients');
assert.ok(current.actions.some(x=>x.id==='patient-page-next'));
await click('patient-page-next');
assert.match(current.sectionTitle,/Page 2/);
await click('patient:23');
capture('13-patient-profile');
assert.equal(current.title,'Demo patient');
assert.equal(current.tabs.find(t=>t.selected).id,'patients');
await click('patient-section:records');
capture('14-patient-records');
assert.equal(current.segments.find(x=>x.selected).id,'patient-section:records');
await click('record-detail:00000000-0000-4000-8000-000000000099');
assert.equal(current.title,'Synthetic clinical note');
capture('15-record-detail');
await click('patient-section:account');
assert.equal(current.metrics[0].detail,'240');
capture('16-patient-account');
assert.equal(invoiceRequests,0,'Invoice failure cannot break account tab');
assert.equal(current.segments.find(s=>s.selected).label,'Patient account');
await click('patient-invoices');assert.match(current.message,/temporarily unavailable/);
invoiceMode='success';await click('patient-invoices');assert.equal(current.rows.length,1);assert.match(current.rows[0].label,/RE-TEST/);assert.ok(!current.rows.some(r=>r.label.includes('OTHER-PATIENT')));
await click('patient-section:account');assert.equal(current.metrics[0].detail,'240');
accountMode='null-verified';await click('patient-section:account');assert.equal(current.metrics[0].detail,'240');
accountMode='fallback';await click('patient-section:contact');await click('patient-section:account');assert.equal(current.metrics[0].detail,'240');assert.equal(current.segments.find(s=>s.selected).id,'patient-section:account');
accountMode='unlinked';await click('patient-section:account');assert.equal(current.segments.find(s=>s.selected).id,'patient-section:account');assert.ok(!current.message.includes('404'));assert.ok(current.actions.some(a=>a.id==='patient-link-account'));
await click('patient-link-account');assert.equal(current.title,'Link patient account');assert.equal(current.fields.find(f=>f.id==='customer_id').value,'');assert.equal(current.fields.find(f=>f.id==='confirm').value,'no');
accountMode='missing-detail';await click('patient-section:account');assert.match(current.message,/no longer available/);assert.equal(current.segments.find(s=>s.selected).id,'patient-section:account');
accountMode='linked';await click('patient-section:account');
await click('patient-section:records');
const recordView=current, beforePatientRequests=patientRequests;
for(const id of ['upload-pdf','upload-photo','take-photo','upload-pdf','take-photo']){
  await click(id);
  assert.equal(current,recordView,'native picker cancellation leaves the exact rendered screen in place');
}
choose=async()=>({filename:'synthetic-photo.jpg',base64:'AA=='});
let confirmations=0;
confirm=async options=>{
  assert.match(options.message,/Demo patient/);
  assert.match(options.message,/synthetic-photo.jpg/);
  confirmations++;
  return {confirmed:false};
};
await click('upload-photo',{}, {scroll:287});
assert.equal(confirmations,1);
assert.equal(patientRequests,beforePatientRequests,'discard must not reload the patient record');
assert.equal(current,recordView,'discard must not replace the view or its native scroll state');
assert.equal(uploads.length,0);

let finishPreview;
preview=options=>new Promise(resolve=>{assert.match(options.base64,/^JVBERi/);finishPreview=resolve;});
await click('record:99');
await click('home');
assert.equal(current,recordView);
finishPreview();
await pause();
assert.equal(current,recordView,'closing the PDF must not reload the patient record');

let confirmSelection;
confirm=()=>new Promise(resolve=>{confirmSelection=resolve;});
await click('upload-photo');
await click('upload-photo');
await click('patient:24');
assert.equal(uploads.length,0);
uploadFailures=1;
confirm=async options=>{assert.match(options.message,/Unable to upload/);return {confirmed:true};};
confirmSelection({confirmed:true});
await pause();
assert.equal(uploads.length,2,'retry makes one additional request');
assert.deepEqual(uploads[1],uploads[0],'retry uses the same idempotency key, patient and file');
assert.equal(uploads[0].customer_id,23);
assert.equal(current.segments.find(x=>x.selected).id,'patient-section:records');

await click('note');
assert.equal(current.title,'New note');
assert.equal(current.fields.find(x=>x.id==='note').kind,'multiline');
assert.equal(current.fields.find(x=>x.id==='title').kind,'text');
await click('back');
assert.equal(current.segments.find(x=>x.selected).id,'patient-section:records','one Back closes the editor');
await click('note');
const saved=checkpoints.get('staff');
assert.equal(saved.action,'note');
checkpoints.set('staff',{...saved,values:{title:'Draft',note:'Synthetic unsaved entry'},scroll:217});
await native.destroy();
assert.ok(closed);
native=await mountNativeWorkspace({token:'synthetic-test-token',identity:{role:'admin',name:'Demo Admin'},
  origin:'https://example.test',navigation,logout:()=>{loggedOut++;}});
assert.equal(current.title,'New note');
assert.equal(current.fields.find(x=>x.id==='note').value,'Synthetic unsaved entry');
assert.equal(current.scroll,217);
await click('back');
assert.equal(current.segments.find(x=>x.selected).id,'patient-section:records','rehydrated Back returns to the patient subsection');
sessionExpired=true;
await click('patients');
assert.equal(loggedOut,1,'confirmed authentication failure closes the workspace');
assert.equal(onAction,null);
sessionExpired=false;
sourceEditEnabled=true;
native=await mountNativeWorkspace({token:'synthetic-test-token',identity:{role:'admin',name:'Demo Admin'},
  origin:'https://example.test',logout:()=>{}});
await click('calendar');
await click('appointment:44');
assert.ok(current.actions.some(action=>action.id==='edit-appointment'),'server-enabled source booking can be rescheduled by admin');
assert.ok(current.actions.some(action=>action.id==='cancel-appointment'),'server-enabled source booking can be cancelled by admin');
const touchAppointment = structuredClone(current);
await click('edit-appointment');
if (fixtureDir) {
  const station = touchCalendar.timeline.events.find(event => event.id === 'block-info:90');
  const appointment = touchCalendar.timeline.events.find(event => event.id === 'appointment:44');
  const clock = minute => `${String(Math.floor(minute / 60)).padStart(2, '0')}:${minute % 60 ? '30' : '00'}`;
  touchCalendar.timeline.events = [
    {...station, title:'Station', start:'10:00', end:'20:00', intervalLabel:'10:00 – 20:00', startLabel:'10:00', endLabel:'20:00', lower:600, upper:1200, lane:0, lanes:2},
    ...Array.from({length:18}, (_, index) => {
      const lower = 600 + index * 30;
      return {...appointment, id:`appointment:${100 + index}`, lane:1, lanes:2,
        lower, upper:lower + 30, start:clock(lower), end:clock(lower + 30), startLabel:clock(lower),endLabel:clock(lower+30),intervalLabel:clock(lower)+' – '+clock(lower+30)};
    }),
  ];
  // This stress fixture is deliberately same-day. Strip display metadata
  // that is redundant with start/end from its repeated screen copies, so
  // its Base64 Android intent stays below the adb shell packet limit.
  for(const item of touchCalendar.timeline.events){
    for(const key of ['continuesBefore','continuesAfter','continuationLabel','startTime','endTime','startLabel','endLabel','multiDay','intervalLabel'])delete item[key];
  }
  const next = structuredClone(touchCalendar);
  next.timeline.date = '2026-11-24';
  next.timeline.columns[0].date = next.timeline.date;
  writeFileSync(join(fixtureDir,'02c-calendar-touch.json'),JSON.stringify({
    screen:touchCalendar, calendar:touchCalendar,
    actions:{
      'block-info:90':touchBlock, 'appointment:*':touchAppointment, 'edit-appointment':current,
      'slot:*':touchCreate, calendar:touchCalendar, 'day-next':next, 'day-prev':touchCalendar,
    },
  }));
}
assert.deepEqual(current.fields.map(field=>field.id),['date','start'],
  'source appointment offers only the two supported editable time fields');
await native.destroy();
localBooking=true;omitCurrentPatient=true;
native=await mountNativeWorkspace({token:'synthetic-test-token',identity:{role:'admin',name:'Demo Admin'},origin:'https://example.test',logout:()=>{}});
await click('calendar');await click('appointment:44');await click('edit-appointment');
assert.ok(current.fields.find(f=>f.id==='customer_id').options.some(o=>o.value==='23'));
await click('save-edit',{date:'23.11.2026',start:'11:00',staff_id:'1',service_id:'1'});
assert.equal(calendarCommands.at(-1).body.customer_id,23);
await click('appointment:44');
await click('cancel-appointment');
const beforeCancel=calendarCommands.length;
const confirmEvent={id:'confirm-cancel',screenKey:current.screenKey};
onAction(confirmEvent);
onAction(confirmEvent);
await pause();
await click('confirm-cancel');
assert.equal(calendarCommands.length,beforeCancel+1);
assert.equal(calendarCommands.at(-1).body.revision,'synthetic-revision');
assert.equal(calendarCommands.at(-1).body.operation,'cancel');
assert.ok(current.timeline);
await native.destroy();localBooking=false;omitCurrentPatient=false;
native=await mountNativeWorkspace({token:'synthetic-test-token',identity:{role:'doctor',name:'Demo Doctor'},
  origin:'https://example.test',logout:()=>{}});
assert.ok(!current.tabs.some(t=>t.id==='office'));
await click('patient:23');
await click('patient-section:contact');
assert.ok(!current.actions.some(row=>row.id==='patient-edit-contact'));
const beforeUnauthorized=contactWrites.length;
await click('patient-edit-contact');await click('patient-save-contact',{phone:'+493023125000'});
assert.equal(contactWrites.length,beforeUnauthorized);
await native.destroy();
delete preferences.aplus_language;
native=await mountNativeWorkspace({token:'synthetic-test-token',identity:{role:'admin',name:'Demo Admin'},origin:'https://example.test',logout:()=>{}});
assert.equal(current.language,'de','German default even on English device');
assert.equal(current.rows[0].badge,'Bestätigt');
capture('01-dashboard');
await click('calendar');
await click('new-appointment');capture('03-new-appointment');
await click('calendar-client-search',{...Object.fromEntries(current.fields.map(f=>[f.id,f.value])),_patient_query:'Demo'});capture('03b-client-picker');
await click('calendar');await click('new-block');capture('04-block');
await click('calendar');await click('availability');capture('06-working-hours');
await click('patients');await click('patient:23');capture('13-patient-profile');
await click('patient-section:contact');capture('16a-patient-contact');
const visibleContactIds=()=>current.actions.map(row=>row.id);
const selectedContact=()=>current.segments.find(segment=>segment.selected).id;
assert.equal(selectedContact(),'patient-section:contact');
assert.ok(current.rows.some(row=>row.id==='patient-contact-call'&&row.detail===contact.phone));
assert.ok(current.rows.some(row=>row.id==='patient-contact-email'&&row.detail===contact.email));
assert.deepEqual(current.actions.map(row=>row.label),['Anrufen','WhatsApp','E-Mail','Telefonnummer kopieren','E-Mail-Adresse kopieren','Kontaktdaten bearbeiten']);
await click('patient-edit-contact');capture('16b-patient-contact-edit-de');
assert.deepEqual(current.fields.map(field=>field.kind),['phone','email']);
await click('patient-save-contact',{phone:'invalid',email:'demo@example.test'});
assert.match(current.message,/gültige internationale/);
assert.equal(contactWrites.length,0);
await click('patient-save-contact',{phone:'0049 30 23125000',email:'updated@example.test'});
assert.deepEqual(contactWrites.at(-1),{phone:'+493023125000',email:'updated@example.test',revision:'initial'});
assert.match(current.message,/gespeichert/);
assert.equal(selectedContact(),'patient-section:contact');
await click('patient-copy-phone');
assert.equal(copiedContacts.at(-1),'+493023125000');
assert.match(current.message,/kopiert/);
await click('patient-copy-email');
assert.equal(copiedContacts.at(-1),'updated@example.test');
const profileBeforeExternal=current;
for(const [id, args] of [
  ['patient-contact-call',{channel:'phone',phone:'+493023125000',direct:true}],
  ['patient-contact-whatsapp',{channel:'whatsapp',phone:'+493023125000',direct:true}],
  ['patient-contact-email',{channel:'email',email:'updated@example.test'}],
]){
  await click(id,{}, {scroll:94});
  assert.deepEqual(contactActions.at(-1),args);
  assert.equal(current,profileBeforeExternal,'return from an external app keeps the same native screen');
  assert.equal(selectedContact(),'patient-section:contact');
}
externalUnavailable=true;
await click('patient-contact-whatsapp');assert.match(current.message,/WhatsApp.*nicht verfügbar/);
await click('patient-contact-email');assert.match(current.message,/App verfügbar/);
externalUnavailable=false;
await click('patient-edit-contact');
conflict=true;
await click('patient-save-contact',{phone:'069 000000',email:'stale@example.test'});
assert.match(current.message,/inzwischen geändert/);
conflict=false;
await click('back');
assert.equal(selectedContact(),'patient-section:contact');
await click('patient-section:account');capture('16-patient-account');
await native.destroy();

preferences.aplus_language='en';
native=await mountNativeWorkspace({token:'synthetic-test-token',identity:{role:'admin',name:'Demo Admin'},
  origin:'https://example.test',navigation,initialPatient:23,logout:()=>{}});
await click('patient-section:contact');capture('16c-patient-contact-en');
assert.deepEqual(current.actions.map(row=>row.label),['Call','WhatsApp','Email','Copy phone number','Copy email','Edit contact details']);
const beforeStaleTap=contactActions.length;
contact={...contact,email:'new-recipient@example.test'};
await click('patient-contact-email');
assert.equal(contactActions.length,beforeStaleTap,'a stale link must never launch a different recipient');
assert.match(current.message,/Select the action again/);
await click('patient-contact-email',{}, {scroll:94});
assert.deepEqual(contactActions.at(-1),{channel:'email',email:'new-recipient@example.test'});
assert.equal(checkpoints.get('staff').patientSection,'contact');
assert.equal(checkpoints.get('staff').patientId,23);
assert.equal(checkpoints.get('staff').scroll,94);
await native.destroy();
native=await mountNativeWorkspace({token:'synthetic-test-token',identity:{role:'admin',name:'Demo Admin'},
  origin:'https://example.test',navigation,logout:()=>{}});
assert.equal(current.title,'Demo patient');
assert.equal(selectedContact(),'patient-section:contact');
assert.equal(current.scroll,94);
await click('calendar');
await click('appointment:44');
assert.ok(current.rows.some(row=>row.detail==='new-recipient@example.test'));
await click('patient:23');
await click('patient-section:contact');
await click('patient-edit-contact');
await click('patient-save-contact',{phone:'',email:''});
assert.deepEqual(visibleContactIds(),['patient-edit-contact']);
await click('back');
assert.ok(current.rows.some(row=>row.detail==='Not provided'));
assert.ok(!current.actions.some(row=>row.id==='appointment-call'));
contact={...contact,phone:'invalid',email:'simplybook-client-789@invalid.local'};
await click('patient:23');await click('patient-section:contact');
assert.deepEqual(visibleContactIds(),['patient-copy-phone','patient-edit-contact']);
assert.match(current.message,/invalid format/);
assert.ok(!current.rows.some(row=>row.detail.includes('@invalid.local')));
await native.destroy();
console.log('PASS: native workspace regressions and synthetic contact actions, localization, permissions, save, and route restoration');

// German Station details are generated by the real controller, not handwritten
// screen data. The fixture is read-only and uses no production API or patient.
multiDayFixture=true;
preferences.aplus_language='de';
native=await mountNativeWorkspace({token:'synthetic-test-token',identity:{role:'admin',name:'Demo Admin'},origin:'https://example.test',logout:()=>{}});
await click('calendar');await click('date:2026-12-14');
const stationStart=structuredClone(current);
assert.equal(current.timeline.events[0].intervalLabel,'14.12.2026 10:00 – 15.12.2026 17:00');
assert.equal(current.timeline.events[0].continuationLabel,'Weiter ↓');
await click('day-next');
const stationEnd=structuredClone(current);
assert.equal(current.timeline.events[0].continuationLabel,'↑ Fortsetzung');
assert.equal(current.timeline.events[0].upper,1020);
await click('block-info:90');
const stationDetails=structuredClone(current);
assert.equal(current.subtitle,'14.12.2026 10:00 – 15.12.2026 17:00');
assert.ok(!current.actions.some(x=>x.id==='save-block-edit'));
await click('calendar');await click('cal-mode:week');
const stationWeek=structuredClone(current);
assert.equal(current.timeline.events.length,2);
const actionCount=calendarCommands.length;
await click('block-info:90');
assert.equal(calendarCommands.length,actionCount,'opening a continuation never writes Book');
if(fixtureDir){
  writeFileSync(join(fixtureDir,'02d-calendar-interval.json'),JSON.stringify({
    screen:stationStart,calendar:stationStart,actions:{'day-next':stationEnd,'day-prev':stationStart,
      'block-info:90':stationDetails,calendar:stationStart,'cal-mode:week':stationWeek}
  }));
}
await native.destroy();
console.log('PASS German multi-day controller detail and read-only continuation selection');
