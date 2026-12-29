import {freeWindows,minutes,clock,validInterval,clashes,today,addDays} from "./scheduling.js";
import {matchEvents} from "./matching.js";
export class Scheduler {
  constructor(store) {this.store=store; this.proposals=new Map(); }
  free(from=today(),to=from) {
    const s=this.store.read(); return freeWindows(s.items,from,to,s.profile.studyStart,s.profile.studyEnd);
  }
  slot(duration,from=today(),to=addDays(from,7),exclude=[]) {
    if(!Number.isInteger(duration)||duration<5||duration>720) return {ok:false,reason:"Duration must be 5–720 minutes."};
    const s=this.store.read(), windows=freeWindows(s.items.filter(x=>!exclude.includes(x.id)),from,to,s.profile.studyStart,s.profile.studyEnd);
    const w=windows.find(x=>x.minutes>=duration);
    return w?{ok:true,date:w.date,start:w.start,end:clock(minutes(w.start)+duration)}:{ok:false,reason:"No available study window fits in that date range."};
  }
  preview(moves) {
    const s=this.store.read();
    if(!Array.isArray(moves)||!moves.length||moves.length>30||new Set(moves.map(m=>m.id)).size!==moves.length)
      return {ok:false,reason:"Choose 1–30 distinct items."};
    const changed=[];
    for(const m of moves) {
      const item=s.items.find(x=>x.id===m.id);
      if(!item||item.fixed||["class","exam"].includes(item.type)) return {ok:false,reason:"Only flexible items can be moved."};
      if(!validInterval(m)) return {ok:false,reason:"A proposed time is invalid."};
      if(item.deadline && m.date>item.deadline) return {ok:false,reason:`${item.title} would move past its deadline.`};
      changed.push({...item,date:m.date,start:m.start,end:m.end});
    }
    const rest=s.items.filter(x=>!moves.some(m=>m.id===x.id));
    for(const item of changed) {
      if(clashes(item,rest).length) return {ok:false,reason:`${item.title} would clash with another item.`};
      rest.push(item);
    }
    const id=globalThis.crypto.randomUUID();
    const proposal={id,version:s.version,changes:changed.map(x=>({before:s.items.find(i=>i.id===x.id),after:x}))};
    this.proposals.clear(); this.proposals.set(id,proposal);
    return {ok:true,proposal};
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
    if(!ids.length||ids.length>30||chosen.some(x=>!x||x.fixed||["class","exam"].includes(x.type)))
      return {ok:false,reason:"Choose only flexible items."};
    const occupied=s.items.filter(x=>!ids.includes(x.id)), moves=[];
    for(const item of chosen.slice().sort((a,b)=>(a.deadline||"9999").localeCompare(b.deadline||"9999"))) {
      const duration=minutes(item.end)-minutes(item.start);
      if(!Number.isFinite(duration)||duration<5) return {ok:false,reason:`Set a duration for ${item.title} first.`};
      const end=item.deadline && item.deadline<to?item.deadline:to;
      const w=freeWindows(occupied,from,end,s.profile.studyStart,s.profile.studyEnd).find(x=>x.minutes>=duration);
      if(!w) return {ok:false,reason:`No room for ${item.title} before its deadline.`};
      const move={id:item.id,date:w.date,start:w.start,end:clock(minutes(w.start)+duration)};
      moves.push(move); occupied.push({...item,...move});
    }
    return this.preview(moves);
  }
  deletePreview(id) {
    const s=this.store.read(), item=s.items.find(x=>x.id===id);
    return item?{ok:true,item,version:s.version}:{ok:false,reason:"Item not found."};
  }
  opportunity(event,now=new Date()) {
    const s=this.store.read(), match=matchEvents([event],s,now)[0];
    if(!match||event.sample!==true) return {ok:false,reason:"Choose a sample event."};
    const day=now.getFullYear()+"-"+String(now.getMonth()+1).padStart(2,"0")+"-"+String(now.getDate()).padStart(2,"0");
    if(event.registrationDeadline<day||event.date<day||(event.date===day&&minutes(event.start)<=now.getHours()*60+now.getMinutes()))
      return {ok:false,reason:"The sample deadline or event has passed."};
    const interval={date:event.date,start:event.start,end:event.end};
    if(!validInterval(interval)) return {ok:false,reason:"Invalid event time."};
    const blocking=clashes(interval,s.items);
    if(blocking.some(x=>x.fixed||["class","exam"].includes(x.type))) return {ok:false,reason:"This event clashes with a fixed item and cannot fit."};
    const occupied=s.items.filter(x=>!blocking.some(b=>b.id===x.id)), changes=[];
    const make=(title,type,slot,fixed=false)=>({id:globalThis.crypto.randomUUID(),title,type,...slot,deadline:"",fixed,done:false});
    const eventItem=make("Sample: "+event.title,"event",interval,true); occupied.push(eventItem);
    for(const item of blocking) {
      const duration=minutes(item.end)-minutes(item.start);
      const until=item.deadline||addDays(event.date,7);
      const slot=freeWindows(occupied,day,until,s.profile.studyStart,s.profile.studyEnd)
        .find(w=>w.minutes>=duration && (w.date!==day||minutes(w.start)>=now.getHours()*60+now.getMinutes()));
      if(!slot) return {ok:false,reason:`No room to move ${item.title} before its deadline.`};
      const after={...item,date:slot.date,start:slot.start,end:clock(minutes(slot.start)+duration)};
      changes.push({before:item,after}); occupied.push(after);
    }
    const revised={...s,items:occupied};
    const fit=matchEvents([event],revised,now)[0];
    if(fit.remainingMinutes) return {ok:false,reason:fit.reasons.join(" ")};
    changes.push({before:null,after:eventItem});
    for(const p of fit.preparation) changes.push({before:null,after:make("Prepare: "+event.title,"study",{date:p.date,start:p.start,end:p.end})});
    const proposal={id:globalThis.crypto.randomUUID(),version:s.version,changes};
    this.proposals.clear(); this.proposals.set(proposal.id,proposal);
    return {ok:true,proposal};
  }
}
