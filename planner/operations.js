import {freeWindows,minutes,clock,validInterval,clashes,addDays,nowPoint,durationOf} from "./scheduling.js";
import {matchEvents} from "./matching.js";
const FIXED_TYPES=["class","exam"];
const movable=x=>x && !x.fixed && !FIXED_TYPES.includes(x.type);
const passed=(slot,now)=>slot.date<now.date||(slot.date===now.date&&minutes(slot.start)<now.minute);
export class Scheduler {
  // `clock` gives the current Date. Tests pass a fixed one.
  constructor(store,clockNow=()=>new Date()) {this.store=store; this.clockNow=clockNow; this.proposals=new Map();}
  now() {return nowPoint(this.clockNow());}
  windows(items,from,to) {
    const p=this.store.read().profile; return freeWindows(items,from,to,p.studyStart,p.studyEnd,this.now());
  }
  free(from=this.now().date,to=from) {return this.windows(this.store.read().items,from,to);}
  // The earliest fitting time on each of the first few days that have one.
  options(duration,from=this.now().date,to=addDays(from,14),limit=3) {
    if(!Number.isInteger(duration)||duration<5||duration>720) return {ok:false,reason:"Duration must be 5–720 minutes."};
    const found=[];
    for(const w of this.windows(this.store.read().items,from,to)) {
      if(w.minutes<duration||found.some(x=>x.date===w.date)) continue;
      found.push({date:w.date,start:w.start,end:clock(minutes(w.start)+duration)});
      if(found.length===limit) break;
    }
    return found.length?{ok:true,options:found}:{ok:false,reason:"No single free study window is long enough in that date range."};
  }
  slot(duration,from=this.now().date,to=addDays(from,7)) {
    const r=this.options(duration,from,to,1); return r.ok?{ok:true,...r.options[0]}:r;
  }
  // Place one unplanned task before its deadline. Split it only when no window is long enough.
  planTask(id,from,to) {
    const s=this.store.read(), item=s.items.find(x=>x.id===id), day=this.now().date;
    if(!movable(item)) return {ok:false,reason:"Choose a flexible task."};
    if(validInterval(item)) return {ok:false,reason:`${item.title} already has a time. Move it instead.`};
    if(s.items.some(x=>x.parent===id)) return {ok:false,reason:`${item.title} is already planned in parts.`};
    if(item.deadline && item.deadline<day) return {ok:false,reason:`The deadline for ${item.title} has passed.`};
    const duration=durationOf(item);
    if(!duration) return {ok:false,reason:`How long will ${item.title} take? Add an estimated length first.`};
    const start=from&&from>day?from:day, last=[to,item.deadline].filter(Boolean).sort()[0]||addDays(start,14);
    const single=this.slot(duration,start,last);
    if(single.ok) {
      const {date,start:a,end}=single;
      const r=this.store.edit(id,{date,start:a,end}); return r.ok?{...r,blocks:[{date,start:a,end}]}:r;
    }
    const picked=[]; let left=duration;
    for(const w of this.windows(s.items,start,last).filter(w=>w.minutes>=30).sort((a,b)=>b.minutes-a.minutes||a.date.localeCompare(b.date)).slice(0,4)) {
      const take=Math.min(left,w.minutes); picked.push({date:w.date,start:w.start,end:clock(minutes(w.start)+take)});
      left-=take; if(!left) break;
    }
    if(left) return {ok:false,reason:`There isn't enough free study time for ${item.title} by ${last}. Free up time or change the deadline.`};
    picked.sort((a,b)=>(a.date+a.start).localeCompare(b.date+b.start));
    const r=this.store.addParts(id,picked); return r.ok?{...r,blocks:picked}:r;
  }
  propose(kind,title,changes) {
    const proposal={id:globalThis.crypto.randomUUID(),kind,title,version:this.store.read().version,changes};
    this.proposals.clear(); this.proposals.set(proposal.id,proposal);
    return {ok:true,proposal};
  }
  preview(moves) {
    const s=this.store.read(), now=this.now();
    if(!Array.isArray(moves)||!moves.length||moves.length>30||new Set(moves.map(m=>m.id)).size!==moves.length)
      return {ok:false,reason:"Choose 1–30 distinct items."};
    const changed=[];
    for(const m of moves) {
      const item=s.items.find(x=>x.id===m.id);
      if(!movable(item)) return {ok:false,reason:"Only flexible items can be moved. Classes, exams and fixed items stay put."};
      if(!validInterval(m)) return {ok:false,reason:"A proposed time is invalid."};
      if(passed(m,now)) return {ok:false,reason:"A proposed time has already passed."};
      if(s.items.some(x=>x.parent===m.id)) return {ok:false,reason:`${item.title} is planned in parts. Move the parts instead.`};
      if(item.deadline && m.date>item.deadline) return {ok:false,reason:`${item.title} would move past its deadline.`};
      changed.push({...item,date:m.date,start:m.start,end:m.end});
    }
    const rest=s.items.filter(x=>!moves.some(m=>m.id===x.id));
    for(const item of changed) {
      if(clashes(item,rest).length) return {ok:false,reason:`${item.title} would clash with another item.`};
      rest.push(item);
    }
    return this.propose("move",changed.length===1?`Move ${changed[0].title}?`:`Move ${changed.length} items?`,
      changed.map(x=>({before:s.items.find(i=>i.id===x.id),after:x})));
  }
  check(id,version) {
    const p=this.proposals.get(id);
    if(!p||p.version!==version||this.store.read().version!==version) return {ok:false,reason:"The schedule changed or the preview expired. Create a new preview."};
    return {ok:true,proposal:p};
  }
  apply(id,version) {
    const check=this.check(id,version); if(!check.ok) return check;
    const n=this.store.read();
    for(const {before,after} of check.proposal.changes) {
      if(!before) n.items.push(after);
      else n.items[n.items.findIndex(x=>x.id===after.id)]=after;
    }
    this.proposals.clear(); const result=this.store.commit(n); this.store.history=[]; return result;
  }
  organize(ids,from,to) {
    const s=this.store.read(), chosen=ids.map(id=>s.items.find(x=>x.id===id));
    if(!ids.length||ids.length>30||chosen.some(x=>!movable(x)))
      return {ok:false,reason:"Choose only flexible items."};
    const occupied=s.items.filter(x=>!ids.includes(x.id)), moves=[];
    for(const item of chosen.slice().sort((a,b)=>(a.deadline||"9999").localeCompare(b.deadline||"9999"))) {
      const duration=durationOf(item);
      if(!duration) return {ok:false,reason:`How long will ${item.title} take? Add an estimated length first.`};
      const end=item.deadline && item.deadline<to?item.deadline:to;
      const w=this.windows(occupied,from,end).find(x=>x.minutes>=duration);
      if(!w) return {ok:false,reason:`No room for ${item.title} ${item.deadline?"before its deadline":"in that date range"}.`};
      const move={id:item.id,date:w.date,start:w.start,end:clock(minutes(w.start)+duration)};
      moves.push(move); occupied.push({...item,...move});
    }
    return this.preview(moves);
  }
  deletePreview(id) {
    const s=this.store.read(), item=s.items.find(x=>x.id===id);
    return item?{ok:true,item,parts:s.items.filter(x=>x.parent===id),version:s.version}:{ok:false,reason:"Item not found."};
  }
  opportunity(event,now=this.clockNow()) {
    const s=this.store.read(), match=matchEvents([event],s,now)[0], point=nowPoint(now);
    if(!match||event.sample!==true) return {ok:false,reason:"Choose a sample event."};
    if(match.expired) return {ok:false,reason:"The sample deadline or event has passed."};
    const title="Sample: "+event.title;
    if(s.items.some(x=>x.title===title&&x.date===event.date)) return {ok:false,reason:"This sample event is already in your plan."};
    const interval={date:event.date,start:event.start,end:event.end};
    if(!validInterval(interval)) return {ok:false,reason:"Invalid event time."};
    const blocking=clashes(interval,s.items);
    if(blocking.some(x=>!movable(x))) return {ok:false,reason:"This event clashes with a fixed item and cannot fit."};
    const occupied=s.items.filter(x=>!blocking.some(b=>b.id===x.id)), changes=[];
    const make=(name,type,slot,fixed=false)=>({id:globalThis.crypto.randomUUID(),title:name.slice(0,120),type,...slot,deadline:"",length:null,fixed,done:false});
    const eventItem=make(title,"event",interval,true); occupied.push(eventItem);
    for(const item of blocking) {
      const duration=durationOf(item), until=item.deadline||addDays(event.date,7);
      const slot=freeWindows(occupied,point.date,until,s.profile.studyStart,s.profile.studyEnd,point).find(w=>w.minutes>=duration);
      if(!slot) return {ok:false,reason:`No room to move ${item.title} before its deadline.`};
      const after={...item,date:slot.date,start:slot.start,end:clock(minutes(slot.start)+duration)};
      changes.push({before:item,after}); occupied.push(after);
    }
    const fit=matchEvents([event],{...s,items:occupied.filter(x=>x!==eventItem)},now)[0];
    if(fit.remainingMinutes) return {ok:false,reason:fit.reasons.join(" ")};
    changes.push({before:null,after:eventItem});
    for(const p of fit.preparation) changes.push({before:null,after:make("Prepare: "+event.title,"study",{date:p.date,start:p.start,end:p.end})});
    return this.propose("opportunity","Add this sample event?",changes);
  }
}
