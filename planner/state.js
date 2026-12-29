import {today, validInterval, clashes, parseDate, addDays,minutes} from "./scheduling.js";
export const STORAGE_KEY="shipmunk.planner.v1";
const initial=()=>({version:0,profile:{course:"",year:"",interests:"",studyStart:"08:00",studyEnd:"21:00"},items:[]});
const clone=x=>JSON.parse(JSON.stringify(x));
export class PlannerStore {
  constructor(storage=null) {
    this.storage=storage; this.state=initial(); this.history=[];
    try { const saved=JSON.parse(storage?.getItem(STORAGE_KEY)||"null");
      if(saved && Array.isArray(saved.items) && saved.profile && Number.isInteger(saved.version)) this.state=saved;
    } catch { /* Start with a clean planner if storage is unavailable. */ }
  }
  read() { return clone(this.state); }
  commit(next) {
    this.history.push(clone(this.state)); if(this.history.length>30) this.history.shift();
    next.version=this.state.version+1; this.state=next;
    let persisted=true;
    try { this.storage?.setItem(STORAGE_KEY,JSON.stringify(next)); } catch { persisted=false; }
    return {ok:true,version:next.version,persisted};
  }
  profile(p) {
    if(minutes(p.studyStart)===null || minutes(p.studyEnd)===null || p.studyStart>=p.studyEnd) return {ok:false,reason:"Choose a study window with an end after its start."};
    const n=this.read(); n.profile={course:String(p.course||"").trim().slice(0,100),year:String(p.year||"").trim().slice(0,40),
      interests:String(p.interests||"").trim().slice(0,500),studyStart:p.studyStart,studyEnd:p.studyEnd}; return this.commit(n);
  }
  validate(item,items,exclude=[]) {
    if(!String(item.title||"").trim() || String(item.title).length>120) return {ok:false,reason:"Enter a title of up to 120 characters."};
    if(!["class","exam","task","event","study"].includes(item.type)) return {ok:false,reason:"Choose a valid item type."};
    if(item.deadline && !parseDate(item.deadline)) return {ok:false,reason:"Enter a valid deadline."};
    if(item.date || item.start || item.end) {
      if(!validInterval(item)) return {ok:false,reason:"Enter a valid date and a time range ending after it starts."};
      const overlap=clashes(item,items,exclude);
      if(overlap.length) return {ok:false,reason:`Clashes with ${overlap[0].title} (${overlap[0].start}–${overlap[0].end}).`};
    } else if(["class","exam","event","study"].includes(item.type)) return {ok:false,reason:"This item needs a date and time."};
    return {ok:true};
  }
  add(raw) { return this.addMany([raw]); }
  addMany(raws) {
    if(!Array.isArray(raws)||!raws.length||raws.length>150) return {ok:false,reason:"Choose between 1 and 150 items."};
    const n=this.read();
    for(const raw of raws) {
      const item={id:globalThis.crypto?.randomUUID?.()||`item-${Date.now()}-${Math.random()}`,
        title:String(raw.title||"").trim(),type:raw.type,date:raw.date||"",start:raw.start||"",end:raw.end||"",
        deadline:raw.deadline||"",fixed:["class","exam"].includes(raw.type)||!!raw.fixed,done:false};
      const check=this.validate(item,n.items); if(!check.ok) return check;
      n.items.push(item);
    }
    return this.commit(n);
  }
  edit(id,patch) {
    const n=this.read(), item=n.items.find(x=>x.id===id);
    if(!item) return {ok:false,reason:"Item not found."};
    const next={...item,...Object.fromEntries(Object.entries(patch).filter(([k])=>["title","date","start","end","deadline","done","fixed"].includes(k)))};
    if(item.fixed && (next.date!==item.date || next.start!==item.start || next.end!==item.end || !next.fixed))
      return {ok:false,reason:"Fixed items cannot be moved or unlocked."};
    const check=this.validate(next,n.items,[id]); if(!check.ok) return check;
    Object.assign(item,next); return this.commit(n);
  }
  delete(id,version) {
    if(version!==this.state.version) return {ok:false,reason:"The schedule changed. Review the deletion again."};
    const n=this.read(); if(!n.items.some(x=>x.id===id)) return {ok:false,reason:"Item not found."};
    n.items=n.items.filter(x=>x.id!==id); const r=this.commit(n); this.history=[]; return r;
  }
  undo() {
    if(!this.history.length) return {ok:false,reason:"There is no change to undo in this session."};
    const previous=this.history.pop(); previous.version=this.state.version+1; this.state=previous;
    try { this.storage?.setItem(STORAGE_KEY,JSON.stringify(previous)); } catch { /* Storage may be disabled. */ }
    return {ok:true,version:previous.version};
  }
}
export function weeklyClasses(item,until) {
  if(!until) return [item];
  if(!parseDate(item.date)||!parseDate(until)||until<item.date) return [];
  const result=[];
  for(let d=item.date;d<=until && result.length<150;d=addDays(d,7)) result.push({...item,date:d});
  return result;
}
