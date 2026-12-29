import test from "node:test";
import assert from "node:assert/strict";
import {PlannerStore,weeklyClasses,STORAGE_KEY} from "../state.js";
import {Scheduler} from "../operations.js";
import {courseMatches} from "../courses.js";
import {matchEvents} from "../matching.js";
import {reviewContent} from "../review.js";
import {privateWords} from "../privacy.js";
import {clashes,durationOf,minutes} from "../scheduling.js";
const day="2027-01-19", clock=()=>new Date(2027,0,19,13,20);
const cls={title:"Statistics",type:"class",date:day,start:"14:00",end:"15:30"};
function setup(items=[cls],profile={}) {
  const store=new PlannerStore();
  store.profile({course:"BS Computer Science",year:"2",interests:"design",studyStart:"08:00",studyEnd:"20:00",...profile});
  if(items.length) assert.equal(store.addMany(items).ok,true);
  return {store,scheduler:new Scheduler(store,clock)};
}
const byTitle=(store,title)=>store.read().items.find(x=>x.title===title);
test("degree names match an event's course, and other courses do not",()=>{
  for(const name of ["Computer Science","BS Computer Science","B.S. in Computer Science","BSCS","computer science"]) assert.ok(courseMatches(name,["Computer Science"]),name);
  for(const name of ["BS Nursing","Science",""]) assert.equal(courseMatches(name,["Computer Science"]),false,name);
});
test("free time never starts in the past",()=>{
  const {scheduler}=setup();
  assert.deepEqual(scheduler.free(day,day).map(w=>[w.start,w.end]),[["13:20","14:00"],["15:30","20:00"]]);
  assert.deepEqual(scheduler.free("2027-01-18","2027-01-18"),[]);
  assert.equal(scheduler.slot(60,day,day).start,"15:30");
});
test("a full term of classes can be saved in one go",()=>{
  const {store}=setup([]), term=[];
  for(let d=18;d<=22;d++) for(const [a,b] of [["09:00","10:00"],["11:00","12:00"]]) term.push(...weeklyClasses({title:"C"+d+a,type:"class",date:`2027-01-${d}`,start:a,end:b},"2027-05-14"));
  assert.ok(term.length>160); assert.equal(store.addMany(term).ok,true);
});
test("a task goes in the first window that fits before its deadline",()=>{
  const {store,scheduler}=setup([cls,{title:"Essay",type:"task",length:120,deadline:"2027-01-21"}]);
  const r=scheduler.planTask(byTitle(store,"Essay").id); assert.equal(r.ok,true);
  assert.deepEqual(r.blocks,[{date:day,start:"15:30",end:"17:30"}]);
  assert.equal(store.undo().ok,true); assert.equal(byTitle(store,"Essay").date,"");
});
test("a long task is split into parts that add up, avoid clashes and follow the task",()=>{
  const busy=["2027-01-19","2027-01-20"].map(date=>({title:"Lab "+date,type:"class",date,start:"10:00",end:"17:00"}));
  const {store,scheduler}=setup([...busy,{title:"Thesis",type:"task",length:360,deadline:"2027-01-20"}]);
  const id=byTitle(store,"Thesis").id, r=scheduler.planTask(id);
  assert.equal(r.ok,true); assert.ok(r.blocks.length>1&&r.blocks.length<=4);
  const parts=store.read().items.filter(x=>x.parent===id);
  assert.equal(parts.reduce((n,x)=>n+durationOf(x),0),360);
  for(const p of parts) {assert.equal(clashes(p,store.read().items,[p.id]).length,0); assert.ok(p.date>day||minutes(p.start)>=800);}
  assert.equal(scheduler.planTask(id).ok,false);
  assert.equal(store.edit(id,{done:true}).ok,true); assert.ok(store.read().items.filter(x=>x.parent===id).every(x=>x.done));
  assert.equal(store.delete(id,store.read().version).ok,true); assert.equal(store.read().items.some(x=>x.parent===id),false);
});
test("a task without a length, room or time left is refused with a reason",()=>{
  const {store,scheduler}=setup([{title:"No length",type:"task"},{title:"Late",type:"task",length:60,deadline:"2027-01-18"},{title:"Huge",type:"task",length:720,deadline:day}]);
  assert.match(scheduler.planTask(byTitle(store,"No length").id).reason,/How long/);
  assert.match(scheduler.planTask(byTitle(store,"Late").id).reason,/passed/);
  assert.match(scheduler.planTask(byTitle(store,"Huge").id).reason,/enough free study time/);
});
test("organize places untimed tasks and never touches fixed items or the past",()=>{
  const {store,scheduler}=setup([cls,{title:"Reading",type:"task",length:60},{title:"Exam",type:"exam",date:"2027-01-20",start:"09:00",end:"10:00"}]);
  const p=scheduler.organize([byTitle(store,"Reading").id],day,"2027-01-20");
  assert.equal(p.ok,true); assert.equal(p.proposal.changes[0].after.start,"15:30");
  assert.equal(scheduler.organize([byTitle(store,"Exam").id],day,"2027-01-22").ok,false);
  assert.match(scheduler.preview([{id:byTitle(store,"Reading").id,date:day,start:"09:00",end:"10:00"}]).reason,/passed/);
});
test("a stale or refused change gives a reason and no dialog",()=>{
  const {store,scheduler}=setup([cls,{title:"Reading",type:"task",length:60}]), id=byTitle(store,"Reading").id;
  const v=store.read().version, p=scheduler.organize([id],day,day);
  assert.ok(reviewContent("delete_item",{id,expectedVersion:v},scheduler).title);
  store.add({title:"New",type:"task"});
  assert.ok(reviewContent("delete_item",{id,expectedVersion:v},scheduler).refusal);
  assert.ok(reviewContent("apply_rearrangement",{proposalId:p.proposal.id,expectedVersion:v},scheduler).refusal);
});
test("requests to the board are checked for student details",()=>{
  const {store}=setup([{title:"Ethics essay",type:"task"},{title:"Workshop",type:"task"}]);
  const s=store.read();
  assert.deepEqual(privateWords("List sample workshops from 2027-02-01 to 2027-02-28.",s),[]);
  assert.deepEqual(privateWords("Events for computer science students",s),["your course"]);
  assert.deepEqual(privateWords("Anything on Design?",s),["your interests"]);
  assert.deepEqual(privateWords("Is there one after my ethics essay",s),["items from your schedule"]);
});
test("an event already planned or expired is refused, and expired ones sort last",()=>{
  const e={id:"a",title:"Jam",sample:true,courses:["Computer Science"],interests:[],date:"2027-02-06",start:"10:00",end:"12:00",registrationDeadline:"2027-02-01",preparationHours:2};
  const {store,scheduler}=setup(), p=scheduler.opportunity(e);
  assert.equal(p.ok,true); assert.equal(scheduler.apply(p.proposal.id,p.proposal.version).ok,true);
  assert.match(scheduler.opportunity(e).reason,/already/);
  const m=matchEvents([{...e,id:"old",date:"2027-01-10",registrationDeadline:"2027-01-05"},e],store.read(),clock());
  assert.equal(m[1].event.id,"old"); assert.equal(m[1].expired,true);
});
test("a change saved in another tab is picked up",()=>{
  const memory=new Map(), storage={getItem:k=>memory.get(k)??null,setItem:(k,v)=>memory.set(k,v)};
  const a=new PlannerStore(storage), b=new PlannerStore(storage);
  a.add({title:"From tab A",type:"task"}); b.reload();
  assert.equal(b.read().items[0].title,"From tab A"); assert.ok(memory.get(STORAGE_KEY));
});
