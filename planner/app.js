import {PlannerStore,weeklyClasses} from "./state.js";
import {today,addDays,weekStart,parseDate,labelDate,freeWindows} from "./scheduling.js";
import {Scheduler} from "./operations.js";
import {reviewAction} from "./review.js";
import {loadPublicEvents,matchEvents} from "./matching.js";
import {opportunityCards} from "./opportunity-view.js";
export const store=new PlannerStore(typeof window!=="undefined"?window.localStorage:null);
export const scheduler=new Scheduler(store);
const $=s=>document.querySelector(s);
export const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const field=(name,label,type="text",value="",extra="")=>`<label>${label}<input name="${name}" type="${type}" value="${esc(value)}" ${extra}></label>`;
const button=(text,attrs="")=>`<button type="button" ${attrs}>${text}</button>`;
let view="week", anchor=today(), editing=null;
let publicEvents=null, boardError=false;
const pages=["dashboard","calendar","tasks","profile","import","opportunities","assistant","settings"];
function navigate() {
  const current=pages.includes(location.hash.slice(1))?location.hash.slice(1):"dashboard";
  for(const p of pages) $("#"+p).hidden=p!==current;
  document.querySelectorAll(".navigation a").forEach(a=>{
    if(a.hash==="#"+current) a.setAttribute("aria-current","page"); else a.removeAttribute("aria-current");
  });
}
export function notify(result,message="Saved.") {
  const el=$("#notice"); el.textContent=result.ok?(result.persisted===false?"Saved for this session. Browser storage is unavailable.":message):result.reason;
  el.className=result.ok?"notice success":"notice error";
  if(result.ok&&store.history.length) {
    const undo=document.createElement("button"); undo.type="button"; undo.dataset.undo=""; undo.textContent="Undo";
    el.append(" ",undo);
  }
}
export function update(result,message) { notify(result,message); if(result.ok) render(); return result; }
function itemCard(x) {
  return `<article class="item ${esc(x.type)}"><div><strong>${esc(x.title)}</strong>
    <small>${esc(x.type)}${x.fixed?" · fixed":""}${x.start?" · "+esc(x.start)+"–"+esc(x.end):""}${x.deadline?" · due "+esc(x.deadline):""}${x.done?" · done":""}</small></div>
    ${button("Edit",`data-edit="${esc(x.id)}"`)}</article>`;
}
function entryForm() {
  const x=store.read().items.find(i=>i.id===editing);
  return `<form id="entry-form" class="panel form-grid">
    <h2 class="wide">${x?"Edit item":"Add an item"}</h2>
    ${field("title","Title","text",x?.title||"",'required maxlength="120"')}
    <label>Type<select name="type" ${x?"disabled":""}>${["class","exam","task","event","study"].map(t=>`<option value="${t}" ${t===x?.type?"selected":""}>${t}</option>`).join("")}</select></label>
    ${field("date","Date (optional for tasks)","date",x?.date||anchor,x?.fixed?"readonly":"")}
    ${field("start","Start","time",x?.start||"09:00",x?.fixed?"readonly":"")}
    ${field("end","End","time",x?.end||"10:00",x?.fixed?"readonly":"")}
    ${field("deadline","Deadline (optional)","date",x?.deadline||"")}
    <label class="check"><input name="fixed" type="checkbox" ${x?.fixed?"checked":""} ${x?.fixed?"disabled":""}> Fixed time</label>
    ${!x?field("repeatUntil","Repeat class weekly until (optional)","date"):""}
    <div class="wide"><button type="submit">${x?"Save changes":"Add item"}</button>
      ${x?button("Cancel",'data-cancel-edit')+button("Delete",`data-delete="${esc(x.id)}"`): ""}</div></form>`;
}
function renderDashboard(s) {
  const day=today(), todays=s.items.filter(x=>x.date===day).sort((a,b)=>a.start.localeCompare(b.start));
  const upcoming=s.items.filter(x=>!x.done&&x.deadline&&x.deadline>=day).sort((a,b)=>a.deadline.localeCompare(b.deadline)).slice(0,6);
  const free=freeWindows(s.items,day,day,s.profile.studyStart,s.profile.studyEnd);
  $("#dashboard").innerHTML=`<div class="heading"><div><p class="eyebrow">Student dashboard</p><h1>Today at a glance</h1><p>${esc(labelDate(day,{weekday:"long",month:"long",day:"numeric",year:"numeric"}))}</p></div><a class="action" href="#tasks">Manage items</a></div>
    <div class="stats"><div class="panel"><small>Today's items</small><strong>${todays.length}</strong></div>
    <div class="panel"><small>Upcoming deadlines</small><strong>${upcoming.length}</strong></div>
    <div class="panel"><small>Free study time</small><strong>${(free.reduce((n,x)=>n+x.minutes,0)/60).toFixed(1)} h</strong></div></div>
    <div class="columns"><section class="panel"><h2>Today's schedule</h2>${todays.map(itemCard).join("")||"<p>No items today.</p>"}</section>
    <section class="panel"><h2>Upcoming deadlines</h2>${upcoming.map(itemCard).join("")||"<p>No upcoming deadlines.</p>"}</section>
    <section class="panel"><h2>Free time</h2>${free.map(w=>`<p>${w.start}–${w.end}</p>`).join("")||"<p>No free windows today.</p>"}</section>
    <section class="panel" id="dashboard-opps"><h2>Sample opportunities</h2>
      ${publicEvents?matchEvents(publicEvents,s).filter(m=>m.matched).slice(0,3).map(m=>`<p>${esc(m.event.title)} · ${m.fits?"Fits":"Needs review"}</p>`).join("")||"<p>Add interests to see matches.</p>":"<p>Board unavailable or loading.</p>"}
      <a href="#opportunities">View opportunities</a></section></div>`;
}
function renderCalendar(s) {
  let dates=[];
  if(view==="day") dates=[anchor];
  else if(view==="week") dates=Array.from({length:7},(_,i)=>addDays(weekStart(anchor),i));
  else { const first=anchor.slice(0,7)+"-01"; dates=Array.from({length:42},(_,i)=>addDays(weekStart(first),i)); }
  $("#calendar").innerHTML=`<div class="heading"><div><p class="eyebrow">Calendar</p><h1>${esc(labelDate(anchor,{month:"long",year:"numeric",...(view==="day"?{day:"numeric"}:{})}))}</h1></div></div>
    <div class="toolbar">${button("Previous",'data-nav="-1"')}${button("Today",'data-nav="today"')}${button("Next",'data-nav="1"')}
    <div class="segmented">${["day","week","month"].map(v=>button(v[0].toUpperCase()+v.slice(1),`data-view="${v}" aria-pressed="${v===view}"`)).join("")}</div></div>
    <div class="calendar-grid ${view}">${dates.map(d=>`<section class="calendar-cell ${d===today()?"current":""}"><button class="date-button" data-day="${d}">${esc(labelDate(d,{weekday:"short",day:"numeric"}))}</button>
    ${s.items.filter(x=>x.date===d).sort((a,b)=>a.start.localeCompare(b.start)).map(itemCard).join("")||'<small class="empty">Free</small>'}</section>`).join("")}</div>
    <form id="jump-form" class="toolbar"><label>Jump to date <input type="date" name="date" required value="${anchor}"></label><button>Go</button></form>`;
}
function renderProfile(s) {
  const p=s.profile;
  $("#profile").innerHTML=`<h1>Student profile</h1><form id="profile-form" class="panel form-grid">
    ${field("course","Course","text",p.course,'maxlength="100"')}
    <label>Year level<select name="year"><option value="">Choose year</option>${["1","2","3","4","5+","Graduate","Other"].map(y=>`<option ${p.year===y?"selected":""}>${y}</option>`).join("")}</select></label>
    ${field("interests","Interests (comma separated)","text",p.interests,'maxlength="500"')}
    ${field("studyStart","Preferred study start","time",p.studyStart,"required")}
    ${field("studyEnd","Preferred study end","time",p.studyEnd,"required")}
    <div class="wide"><button>Save profile</button></div></form>`;
}
export function render() {
  const s=store.read(); renderDashboard(s); renderCalendar(s); renderProfile(s);
  $("#opportunities").innerHTML=`<h1>Sample opportunities</h1><p>Planning an event does not register you. Matching runs on this device.</p>
    ${publicEvents?opportunityCards(matchEvents(publicEvents,s),esc):boardError?"<p>The board is unavailable. Try again.</p>":"<p>Loading sample events…</p>"}
    ${button("Refresh board","data-refresh-board")}`;
  $("#tasks").innerHTML=`<h1>Tasks and events</h1>${entryForm()}<section class="panel"><h2>All items</h2>
    ${s.items.slice().sort((a,b)=>(a.date||"9999").localeCompare(b.date||"9999")).map(itemCard).join("")||"<p>No items yet.</p>"}</section>`;
  $("#settings").innerHTML=`<h1>Settings and privacy</h1><section class="panel"><h2>Local data</h2><p>Your planner is stored in this browser. Chat messages and relevant tool results go to your chosen model provider when you use the assistant.</p><p>For local testing, use a key with a low spending limit. The supplied runtime can save keys in a local cookie that other sites on this machine may read. Delete the saved setup in AI model settings and close the tab when finished.</p>${button("Undo last change","data-undo")}</section>`;
}
if(typeof document!=="undefined") {
  async function refreshBoard() {
    try {publicEvents=await loadPublicEvents(); boardError=false;} catch {boardError=true; publicEvents=null;}
    render();
  }
  window.addEventListener("hashchange",navigate);
  document.addEventListener("submit",e=>{
    const f=e.target;
    if(!["profile-form","jump-form","entry-form"].includes(f.id)) return;
    const data=Object.fromEntries(new FormData(f)); e.preventDefault();
    if(f.id==="profile-form") update(store.profile(data),"Profile saved.");
    if(f.id==="jump-form" && parseDate(data.date)) {anchor=data.date; render();}
    if(f.id==="entry-form") {
      const old=store.read().items.find(x=>x.id===editing);
      const raw={...data,type:old?.type||data.type,fixed:old?.fixed||data.fixed==="on"};
      if(raw.type==="task" && !raw.start && !raw.end) raw.date="";
      const result=old?store.edit(old.id,raw):store.addMany(raw.type==="class"?weeklyClasses(raw,raw.repeatUntil):[raw]);
      if(result.ok) editing=null;
      update(result,old?"Item updated.":"Item added.");
    }
  });
  document.addEventListener("click",async e=>{
    const b=e.target.closest("button"); if(!b) return;
    if(b.dataset.view) {view=b.dataset.view; render();}
    if(b.dataset.day) {anchor=b.dataset.day; view="day"; render();}
    if(b.dataset.nav) {
      if(b.dataset.nav==="today") anchor=today();
      else if(view==="month") {const d=parseDate(anchor); d.setDate(1); d.setMonth(d.getMonth()+Number(b.dataset.nav)); anchor=`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-01`;}
      else anchor=addDays(anchor,Number(b.dataset.nav)*(view==="week"?7:1));
      render();
    }
    if(b.dataset.edit) {editing=b.dataset.edit; location.hash="tasks"; render(); $("#entry-form input")?.focus();}
    if(b.hasAttribute("data-cancel-edit")) {editing=null; render();}
    if(b.hasAttribute("data-undo")) update(store.undo(),"Change undone.");
    if(b.hasAttribute("data-refresh-board")) await refreshBoard();
    if(b.dataset.planEvent) {
      const event=publicEvents?.find(x=>x.id===b.dataset.planEvent);
      if(!event) return;
      const p=scheduler.opportunity(event);
      if(!p.ok) {notify(p); return;}
      const args={proposalId:p.proposal.id,expectedVersion:p.proposal.version};
      if(await reviewAction("apply_rearrangement",args,scheduler))
        update(scheduler.apply(args.proposalId,args.expectedVersion),"Sample event and preparation added. No registration was made.");
    }
    if(b.dataset.delete) {
      const p=scheduler.deletePreview(b.dataset.delete);
      if(!p.ok) {notify(p); return;}
      if(await reviewAction("delete_item",{id:p.item.id,expectedVersion:p.version},scheduler)) {
        const r=store.delete(p.item.id,p.version); if(r.ok) editing=null; update(r,"Item deleted.");
      }
    }
  });
  render(); navigate(); void refreshBoard();
}
