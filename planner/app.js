// Connects the pages to the planner: state, navigation and clicks. Pages are built in views.js.
import {PlannerStore,weeklyClasses} from "./state.js";
import {today,addDays,parseDate,durationOf} from "./scheduling.js";
import {Scheduler} from "./operations.js";
import {reviewContent,openReview} from "./review.js";
import {loadPublicEvents,matchEvents,boardBase} from "./matching.js";
import {dashboardView,calendarView,itemTable,entryForm,slotButtons,profileView,opportunitiesView,settingsView,esc} from "./views.js";
export {esc};
const inBrowser=typeof document!=="undefined"&&typeof window!=="undefined";
const browserStorage=()=>{try {return window.localStorage;} catch {return null;}};
export const store=new PlannerStore(inBrowser?browserStorage():null);
export const scheduler=new Scheduler(store);
const $=s=>document.querySelector(s);
const ui={view:"week",anchor:today(),editing:null,slot:"",proposal:null,events:null,boardError:false,last:"dashboard"};
const pages=["dashboard","calendar","tasks","profile","import","opportunities","settings"];
function navigate() {
  const asked=location.hash.slice(1), chat=asked==="assistant", moved=pages.includes(asked)&&asked!==ui.last;
  if(pages.includes(asked)) ui.last=asked;
  // On a small screen the assistant is its own page. On a wide one it is always beside the page.
  document.body.dataset.page=chat?"assistant":ui.last;
  for(const p of pages) $("#"+p).hidden=p!==ui.last;
  document.querySelectorAll(".navigation a").forEach(a=>{
    if(a.hash==="#"+(chat?"assistant":ui.last)) a.setAttribute("aria-current","page"); else a.removeAttribute("aria-current");
  });
  if(moved) {$("#notice").replaceChildren(); $("#notice").className="";}
  $("#main").scrollTop=0;
}
export function notify(result,message="Saved.") {
  if(!inBrowser) return;
  const el=$("#notice"); el.textContent=result.ok?(result.persisted===false?"Saved for now, but this browser won't keep it after you close the page.":message):result.reason;
  el.className=result.ok?"notice success":"notice error";
  if(result.ok&&store.history.length) {
    const undo=document.createElement("button"); undo.type="button"; undo.dataset.undo=""; undo.textContent="Undo"; el.append(" ",undo);
  }
}
export function update(result,message) { notify(result,message); if(result.ok) render(); return result; }
// Show a waiting change on the calendar while the student reviews it.
export function setPreview(proposal) {ui.proposal=proposal; if(inBrowser) render();}
export function render() {
  if(!inBrowser) return;
  const s=store.read(), now=scheduler.now(), matches=ui.events&&matchEvents(ui.events,s,scheduler.clockNow());
  const context={...ui,today:now.date,now,matches,boardLink:boardBase().href};
  $("#dashboard").innerHTML=dashboardView(s,context);
  $("#calendar").innerHTML=calendarView(s,context);
  $("#opportunities").innerHTML=opportunitiesView(context);
  const open=$("#item-list details")?.open;
  $("#item-list").innerHTML=itemTable(s.items); if(open) $("#item-list details")?.setAttribute("open","");
  if(ui.editing&&!s.items.some(x=>x.id===ui.editing)) {ui.editing=null; renderForm();} else renderSlots();
}
// The form is drawn apart from render(), so a change by the assistant never clears what is being typed.
function renderForm() {
  ui.slot=""; $("#entry").innerHTML=entryForm(store.read().items.find(i=>i.id===ui.editing),scheduler.now().date); syncForm();
}
function syncForm() {
  const form=$("#entry-form"), toggle=form.querySelector("[data-toggle-time]"), task=form.elements.type.value==="task";
  form.dataset.type=form.elements.type.value; if(!task) form.dataset.timed="true";
  const timed=form.dataset.timed==="true";
  if(toggle) toggle.textContent=timed?"Save without a time":"Choose my own time";
  form.querySelector("[type=submit]").textContent=ui.editing?"Save changes":task&&!timed?(ui.slot?"Add at this time":"Add without a time"):"Add item";
  renderSlots();
}
function renderSlots() {
  const form=$("#entry-form"), box=$("#slot-options"); if(!form||!box) return;
  const length=Number(form.elements.minutes.value), deadline=form.elements.deadline.value, from=scheduler.now().date;
  const item=ui.editing&&store.read().items.find(x=>x.id===ui.editing);
  const show=form.dataset.type==="task"&&form.dataset.timed==="false"&&length>=5&&!(item&&store.read().items.some(x=>x.parent===item.id));
  box.hidden=!show; if(!show) {ui.slot=""; return;}
  const result=deadline&&deadline<from?{ok:false,reason:"That deadline has passed."}:scheduler.options(length,from,deadline||undefined);
  if(!result.ok||!result.options.some(o=>[o.date,o.start,o.end].join("|")===ui.slot)) ui.slot="";
  box.innerHTML=slotButtons(result,ui.slot);
  form.querySelectorAll("[data-length]").forEach(b=>b.setAttribute("aria-pressed",String(Number(b.dataset.length)===length)));
}
// Read the form into an item. A task without a chosen time is saved with no date.
function readForm(form) {
  const f=form.elements, type=f.type.value, timed=form.dataset.timed==="true", task=type==="task";
  const raw={title:f.title.value,type,deadline:task?f.deadline.value:"",length:task&&f.minutes.value?Number(f.minutes.value):null,date:"",start:"",end:""};
  if(timed) Object.assign(raw,{date:f.date.value,start:f.start.value,end:f.end.value});
  else if(ui.slot) [raw.date,raw.start,raw.end]=ui.slot.split("|");
  if(f.fixed) raw.fixed=f.fixed.checked&&type==="event";
  if(f.done) raw.done=f.done.checked;
  return raw;
}
function saveForm(form) {
  const old=store.read().items.find(x=>x.id===ui.editing), raw=readForm(form);
  let result, message;
  if(old) {
    const {type,...patch}=raw;
    if(old.type!=="task") {delete patch.length; patch.deadline=old.deadline;}
    if(old.fixed) Object.assign(patch,{date:old.date,start:old.start,end:old.end,fixed:true});
    result=store.edit(old.id,patch); message="Item updated.";
  } else {
    const until=form.elements.repeatUntil?.value, items=raw.type==="class"?weeklyClasses(raw,until):[raw];
    result=items.length?store.addMany(items):{ok:false,reason:"The repeat end must be after the first class."};
    message=items.length>1?`${items.length} classes added.`:"Item added.";
  }
  if(result.ok) {ui.editing=null; renderForm();}
  update(result,message); if(!result.ok) $("#notice").scrollIntoView({block:"nearest"});
}
// Ask with the same dialog the assistant uses, then run the change.
async function confirmThen(action,args,run,message) {
  const content=reviewContent(action,args,scheduler);
  if(content.refusal) {notify({ok:false,reason:content.refusal}); return;}
  setPreview(content.proposal||null);
  let yes; try {yes=await openReview(content);} finally {setPreview(null);}
  if(yes) update(run(),message);
}
async function refreshBoard() {
  try {ui.events=await loadPublicEvents(); ui.boardError=false;} catch {ui.boardError=true; ui.events=null;}
  render();
}
async function onClick(e) {
  const b=e.target.closest("button"); if(!b) return;
  const d=b.dataset;
  if(d.view) {ui.view=d.view; render();}
  else if(d.day) {ui.anchor=d.day; ui.view="day"; render();}
  else if(d.nav) {
    if(d.nav==="today") ui.anchor=today();
    else if(ui.view==="month") {const m=parseDate(ui.anchor.slice(0,7)+"-01"); m.setMonth(m.getMonth()+Number(d.nav)); ui.anchor=`${m.getFullYear()}-${String(m.getMonth()+1).padStart(2,"0")}-01`;}
    else ui.anchor=addDays(ui.anchor,Number(d.nav)*(ui.view==="week"?7:1));
    render(); document.querySelector(`#calendar [data-nav="${d.nav}"]`)?.focus();
  }
  else if(d.edit) {ui.editing=d.edit; renderForm(); location.hash="tasks"; navigate(); $("#entry").scrollIntoView({block:"start"}); $("#entry-form input").focus();}
  else if("cancelEdit" in d) {ui.editing=null; renderForm();}
  else if("undo" in d) update(store.undo(),"Change undone.");
  else if("refreshBoard" in d) await refreshBoard();
  else if(d.length&&b.closest("#entry-form")) {$("#entry-form").elements.minutes.value=d.length; syncForm();}
  else if(d.slot) {ui.slot=ui.slot===d.slot?"":d.slot; syncForm();}
  else if("toggleTime" in d) {
    const form=$("#entry-form");
    if(form.dataset.timed==="true"&&form.elements.title.value.trim()) {form.dataset.timed="false"; ui.slot=""; saveForm(form);}
    else {form.dataset.timed=String(form.dataset.timed!=="true"); syncForm();}
  }
  else if(d.plan) {
    const item=store.read().items.find(x=>x.id===d.plan);
    if(item&&!durationOf(item)) {ui.editing=item.id; renderForm(); notify({ok:false,reason:`Add an estimated length for ${item.title} first.`}); $("#entry-form").elements.minutes.focus();}
    else {const r=scheduler.planTask(d.plan); update(r,r.ok&&r.blocks.length>1?`Planned in ${r.blocks.length} parts.`:"Task planned.");}
  }
  else if(d.planEvent) {
    const event=ui.events?.find(x=>x.id===d.planEvent), p=event&&scheduler.opportunity(event); if(!p) return;
    if(!p.ok) {notify(p); $("#notice").scrollIntoView({block:"nearest"}); return;}
    await confirmThen("apply_rearrangement",{proposalId:p.proposal.id,expectedVersion:p.proposal.version},
      ()=>scheduler.apply(p.proposal.id,p.proposal.version),"Sample event and preparation added. You are not registered.");
  }
  else if(d.delete) {
    const p=scheduler.deletePreview(d.delete); if(!p.ok) {notify(p); return;}
    await confirmThen("delete_item",{id:d.delete,expectedVersion:p.version},()=>store.delete(d.delete,p.version),"Item deleted.");
  }
}
function onSubmit(e) {
  const f=e.target; if(!["profile-form","jump-form","entry-form"].includes(f.id)) return;
  e.preventDefault();
  if(f.id==="entry-form") return saveForm(f);
  const data=Object.fromEntries(new FormData(f));
  if(f.id==="profile-form") update(store.profile(data),"Profile saved.");
  else if(parseDate(data.date)) {ui.anchor=data.date; render();}
}
if(inBrowser) {
  if(window.matchMedia("(max-width:700px)").matches) ui.view="day";
  window.addEventListener("hashchange",navigate);
  document.addEventListener("submit",onSubmit); document.addEventListener("click",onClick);
  document.addEventListener("input",e=>{if(e.target.closest("#entry-form")) syncForm();});
  // Another tab saved a change, so show it here too.
  window.addEventListener("storage",()=>{store.reload(); render();});
  // Keep the current time line and free time fresh, but never under an open dialog.
  setInterval(()=>{if(!document.hidden&&!document.querySelector("dialog[open]")&&!document.activeElement?.closest("#dashboard,#calendar,#opportunities,#item-list")) render();},60000);
  $("#profile").innerHTML=profileView(store.read().profile); $("#settings").innerHTML=settingsView();
  renderForm(); render(); navigate(); void refreshBoard();
}
