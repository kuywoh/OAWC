import test from "node:test";
import assert from "node:assert/strict";
import {PlannerStore,weeklyClasses} from "../state.js";
import {addDays,freeWindows,overlap,weekStart} from "../scheduling.js";
const cls={title:"Calculus",type:"class",date:"2027-01-04",start:"09:00",end:"10:00"};
test("profile and items persist, fixed classes cannot move",()=>{
  const memory=new Map(), storage={getItem:k=>memory.get(k),setItem:(k,v)=>memory.set(k,v)};
  const s=new PlannerStore(storage);
  assert.equal(s.profile({course:"Math",year:"2",interests:"coding",studyStart:"08:00",studyEnd:"18:00"}).ok,true);
  assert.equal(s.add(cls).ok,true);
  const item=s.read().items[0];
  assert.equal(item.fixed,true);
  assert.equal(s.edit(item.id,{start:"10:00",end:"11:00"}).ok,false);
  assert.equal(new PlannerStore(storage).read().items[0].title,"Calculus");
});
test("overlap, adjacent events, free windows and local dates",()=>{
  assert.equal(overlap(cls,{...cls,start:"10:00",end:"11:00"}),false);
  assert.equal(overlap(cls,{...cls,start:"09:30",end:"11:00"}),true);
  assert.deepEqual(freeWindows([cls],cls.date,cls.date,"08:00","11:00").map(x=>x.minutes),[60,60]);
  assert.equal(addDays("2026-12-31",1),"2027-01-01");
  assert.equal(weekStart("2027-01-07"),"2027-01-04");
});
test("batch validation is atomic and undo restores state",()=>{
  const s=new PlannerStore();
  assert.equal(s.addMany([cls,{...cls,title:"Conflict"}]).ok,false);
  assert.equal(s.read().items.length,0);
  assert.equal(s.addMany(weeklyClasses(cls,"2027-01-18")).ok,true);
  assert.equal(s.read().items.length,3);
  assert.equal(s.undo().ok,true);
  assert.equal(s.read().items.length,0);
});
