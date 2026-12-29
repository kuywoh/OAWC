import {store,scheduler,update} from "./app.js";
import {today,addDays,clashes,validInterval} from "./scheduling.js";
import {loadPublicEvents,matchEvents} from "./matching.js";
const str=(description,maxLength=120)=>({type:"string",description,maxLength});
const integer=description=>({type:"integer",description,minimum:0});
const obj=(properties,required=[])=>({type:"object",properties,required,additionalProperties:false});
const id=str("Item ID from the current schedule.",80);
const date=str("Local date in YYYY-MM-DD form.",10);
const time=str("Local time in HH:MM, 24-hour form.",5);
const timing={date,start:time,end:time,deadline:date};
const move=obj({id,date,start:time,end:time},["id","date","start","end"]);
const defs=[
  ["get_schedule","Read items in a date range and unscheduled tasks. Call before editing or deleting; returns current version and IDs.", "read",obj({from:date,to:date}),a=>{
    const s=store.read(), from=a.from||today(),to=a.to||addDays(from,7);
    if(from>to) return {ok:false,reason:"Date range is reversed."};
    return {ok:true,version:s.version,today:today(),items:s.items.filter(x=>!x.date||x.date>=from&&x.date<=to)};
  }],
  ["get_profile","Read course, year, interests and preferred study hours when relevant.", "read",obj({}),()=>store.read().profile],
  ["find_free_time","Find free study windows using the preferred hours. Supply a date range.", "read",obj({from:date,to:date},["from","to"]),a=>({ok:true,windows:scheduler.free(a.from,a.to)})],
  ["check_clashes","Check whether a proposed time overlaps existing items.", "read",obj({date,start:time,end:time},["date","start","end"]),a=>validInterval(a)?({ok:true,items:clashes(a,store.read().items)}):({ok:false,reason:"Enter a valid date and time range."})],
  ["find_slot","Find the earliest free study slot of a duration in minutes within a date range.", "read",obj({duration:integer("Duration in minutes."),from:date,to:date},["duration","from","to"]),a=>scheduler.slot(a.duration,a.from,a.to)],
  ["add_task","Add one task explicitly requested by the student. A task may be unscheduled. If scheduled, provide date, start and end together.", "write",obj({title:str("Task title."),...timing},["title"]),a=>update(store.add({...a,type:"task"}),"Task added. Undo is available in Settings.")],
  ["add_event","Add one requested personal event with a date and start/end. It is flexible unless the student asks for a fixed time.", "write",obj({title:str("Event title."),date,start:time,end:time,fixed:{type:"boolean"}},["title","date","start","end"]),a=>update(store.add({...a,type:"event"}),"Event added. Undo is available in Settings.")],
  ["edit_flexible_item","Edit one flexible item requested by the student. Read its ID first. Fixed items cannot be moved.", "write",obj({id,title:str("New title."),...timing,done:{type:"boolean"}},["id"]),a=>{
    const item=store.read().items.find(x=>x.id===a.id);
    if(!item||item.fixed) return {ok:false,reason:"Only flexible items can be edited."};
    const {id:unused,...patch}=a; return update(store.edit(a.id,patch),"Item updated.");
  }],
  ["preview_rearrangement","Preview one or several flexible moves. Use IDs and exact times from the schedule; returns proposal ID and version. Nothing changes yet.", "read",obj({moves:{type:"array",items:move,minItems:1,maxItems:30}},["moves"]),a=>scheduler.preview(a.moves)],
  ["organize_tasks","Find a proposed arrangement for selected flexible timed items within a date range. Returns a preview only.", "read",obj({ids:{type:"array",items:id,minItems:1,maxItems:30},from:date,to:date},["ids","from","to"]),a=>scheduler.organize(a.ids,a.from,a.to)],
  ["apply_rearrangement","Apply a preview after the student confirms. Use the proposal ID and version from the latest preview.", "irreversible",obj({proposalId:str("Preview proposal ID.",80),expectedVersion:integer("Version from preview.")},["proposalId","expectedVersion"]),a=>update(scheduler.apply(a.proposalId,a.expectedVersion),"Schedule changes applied.")],
  ["preview_delete","Read the item and current version for a deletion preview. Nothing changes.", "read",obj({id},["id"]),a=>scheduler.deletePreview(a.id)],
  ["delete_item","Delete an item only after preview_delete and the browser confirmation. Supply the preview version.", "irreversible",obj({id,expectedVersion:integer("Version from deletion preview.")},["id","expectedVersion"]),a=>update(store.delete(a.id,a.expectedVersion),"Item deleted.")],
  ["undo_change","Undo the last small reversible change when explicitly requested. Confirmed deletions and rearrangements cannot be undone here.", "write",obj({}),()=>update(store.undo(),"Change undone.")],
  ["match_opportunities","Read sample public events and calculate fit and preparation locally. Explain reasons and suggested preparation windows. Never claim registration.", "read",obj({}),async()=>({ok:true,matches:matchEvents(await loadPublicEvents(),store.read())})],
  ["preview_opportunity_plan","Preview adding a sample event and preparation blocks, moving flexible conflicts when possible. Use an event ID from match_opportunities. Apply only with confirmation; this never registers the student.", "read",obj({id:str("Sample event ID.",80)},["id"]),async a=>{
    const event=(await loadPublicEvents()).find(e=>e.id===a.id);
    return event?scheduler.opportunity(event):{ok:false,reason:"Sample event not found."};
  }]
];
export function registerActions(actions) {
  for(const [name,description,effect,inputSchema,execute] of defs)
    actions.register({name,description,effect,inputSchema,execute});
}
export const actionNames=defs.map(d=>d[0]);
