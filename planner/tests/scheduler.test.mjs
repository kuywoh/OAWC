import test from "node:test";
import assert from "node:assert/strict";
import {PlannerStore} from "../state.js";
import {Scheduler} from "../operations.js";
const date="2027-01-04";
function setup() {
  const store=new PlannerStore();
  store.addMany([
    {title:"Class",type:"class",date,start:"09:00",end:"10:00"},
    {title:"Reading",type:"study",date,start:"10:00",end:"11:00"},
    {title:"Essay",type:"task",date,start:"11:00",end:"12:00",deadline:date}
  ]);
  return {store,scheduler:new Scheduler(store,()=>new Date(2027,0,4,7,0))};
}
test("finds slots and refuses moving fixed classes",()=>{
  const {store,scheduler}=setup();
  assert.equal(scheduler.slot(60,date,date).start,"08:00");
  const item=store.read().items[0];
  assert.equal(scheduler.preview([{id:item.id,date,start:"13:00",end:"14:00"}]).ok,false);
});
test("preview is nonmutating and stale previews cannot apply",()=>{
  const {store,scheduler}=setup(), item=store.read().items[1], version=store.read().version;
  const p=scheduler.preview([{id:item.id,date,start:"13:00",end:"14:00"}]);
  assert.equal(p.ok,true); assert.equal(store.read().version,version);
  store.add({title:"Read",type:"task"});
  assert.equal(scheduler.apply(p.proposal.id,version).ok,false);
});
test("confirmed organization changes multiple items atomically",()=>{
  const {store,scheduler}=setup(), ids=store.read().items.slice(1).map(x=>x.id);
  const p=scheduler.organize(ids,date,date);
  assert.equal(p.ok,true);
  assert.equal(scheduler.apply(p.proposal.id,p.proposal.version).ok,true);
  assert.equal(store.read().items[0].start,"09:00");
  assert.equal(store.undo().ok,false);
});
test("delete requires current version and clears reversible history",()=>{
  const {store,scheduler}=setup(), p=scheduler.deletePreview(store.read().items[1].id);
  assert.equal(store.delete(p.item.id,p.version-1).ok,false);
  assert.equal(store.delete(p.item.id,p.version).ok,true);
  assert.equal(store.undo().ok,false);
});
