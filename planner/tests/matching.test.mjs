import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {matchEvents} from "../matching.js";
import {PlannerStore} from "../state.js";
import {Scheduler} from "../operations.js";
const now=new Date(2027,0,4,8,0);
const event={id:"e",title:"Build Day",sample:true,courses:["Computer Science"],interests:["coding"],
  date:"2027-01-05",start:"10:00",end:"12:00",registrationDeadline:"2027-01-05",preparationHours:2};
test("matches locally and allocates preparation before the event",()=>{
  const store=new PlannerStore();
  store.profile({course:"Computer Science",year:"2",interests:"coding",studyStart:"08:00",studyEnd:"18:00"});
  const m=matchEvents([event],store.read(),now)[0];
  assert.equal(m.matched,true); assert.equal(m.fits,true);
  assert.equal(m.preparation.reduce((n,x)=>n+x.minutes,0),120);
});
test("fixed conflicts refuse a plan; flexible conflicts can be moved in a preview",()=>{
  const store=new PlannerStore(), scheduler=new Scheduler(store,()=>now);
  const item={title:"Class",type:"class",date:event.date,start:"10:00",end:"11:00"};
  store.add(item);
  assert.equal(matchEvents([event],store.read(),now)[0].fits,false);
  assert.equal(scheduler.opportunity(event,now).ok,false);
  const other=new PlannerStore(), s=new Scheduler(other,()=>now);
  other.add({...item,title:"Reading",type:"study"});
  const p=s.opportunity(event,now);
  assert.equal(p.ok,true); assert.equal(other.read().items.length,1);
  assert.equal(s.apply(p.proposal.id,p.proposal.version).ok,true);
  assert.ok(other.read().items.some(x=>x.title==="Sample: Build Day"));
});
test("expired events are refused",()=>{
  const s=new PlannerStore(), scheduler=new Scheduler(s,()=>now);
  assert.equal(scheduler.opportunity(event,new Date(2027,0,6)).ok,false);
});
test("published board data is explicitly sample data",async()=>{
  const events=JSON.parse(await readFile(new URL("../../opportunities/events.json",import.meta.url),"utf8"));
  const manifest=JSON.parse(await readFile(new URL("../../opportunities/agent-manifest.json",import.meta.url),"utf8"));
  assert.deepEqual(manifest.sample_events,events);
  assert.ok(events.length>0);
  for(const e of events) assert.ok(e.sample && e.courses.length && e.requirements && e.registrationDeadline && Number.isFinite(e.preparationHours));
});
