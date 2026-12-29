import {store,scheduler,update} from "./app.js";
import {addDays,clashes,validInterval,labelDate,parseDate,clock,durationOf} from "./scheduling.js";
import {loadPublicEvents,matchEvents,boardBase} from "./matching.js";
const str=(description,maxLength=120)=>({type:"string",description,maxLength});
const integer=(description,minimum=0,maximum)=>({type:"integer",description,minimum,...(maximum?{maximum}:{})});
const obj=(properties,required=[])=>({type:"object",properties,required,additionalProperties:false});
const id=str("Item ID from website_get_schedule.",80);
const date=str("Date as YYYY-MM-DD.",10);
const time=str("24-hour time as HH:MM.",5);
const length=integer("Estimated length in minutes.",5,720);
const move=obj({id,date,start:time,end:time},["id","date","start","end"]);
const long={weekday:"long",month:"long",day:"numeric",year:"numeric"};
const slim=x=>({id:x.id,title:x.title,type:x.type,...(x.date?{date:x.date,weekday:labelDate(x.date,{weekday:"short"}),start:x.start,end:x.end}:{planned:false}),
  ...(durationOf(x)?{minutes:durationOf(x)}:{}),...(x.deadline?{deadline:x.deadline}:{}),fixed:x.fixed,...(x.done?{done:true}:{}),...(x.parent?{partOf:x.parent}:{})});
const receipt=(r,extra={})=>r.ok?{...r,...extra}:r;
const range=(from,to)=>{
  if(!parseDate(from)||!parseDate(to)||from>to) return "Give a valid date range, first date before last.";
  return addDays(from,92)<to?"Ask for at most three months at a time.":"";
};
const daysAway=a=>({from:a.from||scheduler.now().date,to:a.to||addDays(a.from||scheduler.now().date,7)});
const defs=[
  ["get_schedule","Read today's date, the current time, items in a date range (default: the next 7 days) and tasks with no time yet. Call it again in each turn that needs an item's ID, the version or today's date. Also gives the opportunity board's link.","read",obj({from:date,to:date}),a=>{
    const s=store.read(), now=scheduler.now(), {from,to}=daysAway(a), bad=range(from,to);
    if(bad) return {ok:false,reason:bad};
    return {ok:true,version:s.version,today:now.date,todayLabel:labelDate(now.date,long),currentTime:clock(now.minute),from,to,
      items:s.items.filter(x=>x.date?x.date>=from&&x.date<=to:!x.done).sort((x,y)=>(x.date+x.start).localeCompare(y.date+y.start)).slice(0,200).map(slim),
      opportunityBoardLink:boardBase().href};
  }],
  ["get_profile","Read the student's course, year, interests and preferred study hours. Never pass these to another site.","read",obj({}),()=>({ok:true,...store.read().profile})],
  ["find_free_time","List free study windows in a date range, within the preferred hours. Leaves out time that has passed.","read",obj({from:date,to:date},["from","to"]),a=>{
    const bad=range(a.from,a.to); return bad?{ok:false,reason:bad}:{ok:true,windows:scheduler.free(a.from,a.to)};
  }],
  ["check_clashes","Check whether a proposed time overlaps existing items.","read",obj({date,start:time,end:time},["date","start","end"]),a=>validInterval(a)?({ok:true,items:clashes(a,store.read().items).map(slim)}):({ok:false,reason:"Give a valid date and time range."})],
  ["find_slot","Suggest up to three free times of a given length, on different days.","read",obj({minutes:length,from:date,to:date},["minutes","from","to"]),a=>{
    const bad=range(a.from,a.to); return bad?{ok:false,reason:bad}:scheduler.options(a.minutes,a.from,a.to);
  }],
  ["add_task","Add one task, only when the student asks. Give date, start and end together, or leave all three out. Include minutes when the student says how long it takes. Returns its ID for website_plan_task.","write",obj({title:str("Task title."),minutes:length,deadline:date,date,start:time,end:time},["title"]),({minutes,...a})=>{
    const r=update(store.add({...a,length:minutes,type:"task"}),"Task added."); return receipt(r,{id:r.ids?.[0]});
  }],
  ["plan_task","Put one task that has no time yet into free study time before its deadline, only when the student asks. Splits it into parts when no single window is long enough. Needs an estimated length: ask the student, then save it with website_edit_flexible_item.","write",obj({id,from:date,to:date},["id"]),a=>update(scheduler.planTask(a.id,a.from,a.to),"Task planned.")],
  ["add_event","Add one personal event with a date and times, only when the student asks. It is flexible unless they say the time is fixed.","write",obj({title:str("Event title."),date,start:time,end:time,fixed:{type:"boolean",description:"True when the time can't move."}},["title","date","start","end"]),a=>update(store.add({...a,type:"event"}),"Event added.")],
  ["edit_flexible_item","Change one flexible item, only when the student asks: rename it, set its length, deadline or time, or mark it done. Refuses classes, exams and fixed items.","write",obj({id,title:str("New title."),minutes:length,deadline:date,date,start:time,end:time,done:{type:"boolean"}},["id"]),a=>{
    const item=store.read().items.find(x=>x.id===a.id);
    if(!item) return {ok:false,reason:"Item not found."};
    if(item.fixed) return {ok:false,reason:`${item.title} is fixed, so I can't change it. The student can edit its name on the Tasks page.`};
    const {id:_,minutes,...patch}=a;
    return update(store.edit(a.id,{...patch,...(minutes?{length:minutes}:{})}),"Item updated.");
  }],
  ["undo_change","Undo the last small change, only when the student asks. Confirmed deletions and rearrangements can't be undone.","write",obj({}),()=>update(store.undo(),"Change undone.")],
  ["match_opportunities","Compare the board's public sample events with the student's course, interests and free time. Runs on this device and sends nothing about the student. Use it for what suits or fits the student.","read",obj({}),async()=>({ok:true,boardLink:boardBase().href,events:matchEvents(await loadPublicEvents(),store.read(),scheduler.clockNow()).filter(m=>!m.expired).map(m=>({
    id:m.event.id,title:m.event.title,category:m.event.category,date:m.event.date,start:m.event.start,end:m.event.end,registrationDeadline:m.event.registrationDeadline,
    courseMatch:m.courseMatch,interestMatches:m.interestMatches,fits:m.fits,...(m.reasons.length?{reasons:m.reasons}:{}),preparationMinutes:Math.ceil(m.event.preparationHours*60)}))})],
  ["preview_rearrangement","Preview moving one or more flexible items to exact times. Returns a proposal ID and version. Changes nothing.","read",obj({moves:{type:"array",items:move,minItems:1,maxItems:30}},["moves"]),a=>scheduler.preview(a.moves)],
  ["organize_tasks","Work out new times for the chosen flexible items within a date range, before their deadlines. Returns a preview only. Changes nothing.","read",obj({ids:{type:"array",items:id,minItems:1,maxItems:30},from:date,to:date},["ids","from","to"]),a=>{
    const bad=range(a.from,a.to); return bad?{ok:false,reason:bad}:scheduler.organize(a.ids,a.from,a.to);
  }],
  ["preview_opportunity_plan","Preview adding a sample event with preparation time, moving flexible items out of its way. Needs the event ID. Changes nothing and never registers the student.","read",obj({id:str("Sample event ID.",80)},["id"]),async a=>{
    const event=(await loadPublicEvents()).find(e=>e.id===a.id);
    return event?scheduler.opportunity(event):{ok:false,reason:"Sample event not found."};
  }],
  ["apply_rearrangement","Apply a preview. The browser asks the student to confirm. Create the preview in the same turn, and pass its proposal ID and version.","irreversible",obj({proposalId:str("Proposal ID from the preview.",80),expectedVersion:integer("Version from the preview.")},["proposalId","expectedVersion"]),a=>update(scheduler.apply(a.proposalId,a.expectedVersion),"Schedule updated.")],
  ["preview_delete","Read an item, its parts and the version before deleting. Changes nothing.","read",obj({id},["id"]),a=>scheduler.deletePreview(a.id)],
  ["delete_item","Delete one item and its parts. The browser asks the student to confirm. Call website_preview_delete in the same turn, and pass its version.","irreversible",obj({id,expectedVersion:integer("Version from the deletion preview.")},["id","expectedVersion"]),a=>update(store.delete(a.id,a.expectedVersion),"Item deleted.")]
];
export function registerActions(actions) {
  for(const [name,description,effect,inputSchema,execute] of defs)
    actions.register({name,description,effect,inputSchema,execute});
}
export const actionNames=defs.map(d=>d[0]);
