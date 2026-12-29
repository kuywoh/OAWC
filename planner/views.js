// Builds the pages' HTML from the planner's data. No planning rules and no event handlers here.
import {minutes,clock,labelDate,addDays,weekStart,validInterval,freeWindows,durationOf,durationLabel} from "./scheduling.js";
export const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const day=d=>esc(labelDate(d));
const shown=(items,d)=>items.filter(x=>x.date===d&&validInterval(x)).sort((a,b)=>a.start.localeCompare(b.start));
const hasParts=(x,items)=>items.some(p=>p.parent===x.id);
const kind=x=>x.title.startsWith("Sample: ")?"Sample event":{class:"Class",exam:"Exam",task:"Task",event:"Event",study:"Study"}[x.type];
// Calendar columns with one row per hour. `proposal` draws old times striped and new times dashed.
export function hourGrid(items,days,{profile,now,today,proposal=null,free=false,header=true}) {
  const moves=proposal?.changes||[], drawn=[...items,...moves.map(c=>c.after)].filter(x=>days.includes(x.date)&&validInterval(x));
  const from=Math.floor(Math.min(minutes(profile.studyStart),...drawn.map(x=>minutes(x.start)))/60);
  const to=Math.ceil(Math.max(minutes(profile.studyEnd),...drawn.map(x=>minutes(x.end)))/60);
  const at=(a,b)=>`style="--from:${minutes(a)-from*60};--for:${minutes(b)-minutes(a)}"`;
  const block=(x,state="")=>{
    const short=minutes(x.end)-minutes(x.start)<45, tag=state?"div":"button";
    return `<${tag} class="block ${esc(x.type)} ${state} ${short?"short":""} ${x.done?"done":""}" ${at(x.start,x.end)} ${state?"":`type="button" data-edit="${esc(x.id)}"`}>
      <strong>${esc(x.title)}</strong> <span>${x.start} to ${x.end}${state==="new"?", new time":state==="old"?", old time":""}</span></${tag}>`;
  };
  const column=d=>`<div class="day-column ${d===today?"is-today":""}">
    ${free?freeWindows(items,d,d,profile.studyStart,profile.studyEnd,now).filter(w=>w.minutes>=15).map(w=>`<div class="free-block" ${at(w.start,w.end)}><span>Free, ${durationLabel(w.minutes)}</span></div>`).join(""):""}
    ${shown(items,d).map(x=>block(x,moves.some(c=>c.before?.id===x.id)?"old":"")).join("")}
    ${moves.filter(c=>c.after.date===d).map(c=>block(c.after,"new")).join("")}
    ${d===today&&now.minute>=from*60&&now.minute<=to*60?`<div class="now-line" style="--from:${now.minute-from*60}"><span>${clock(now.minute)}</span></div>`:""}</div>`;
  return `<div class="hour-grid" style="--days:${days.length};--hours:${to-from}">
    ${header?`<div class="grid-corner"></div>${days.map(d=>`<button type="button" class="day-head ${d===today?"is-today":""}" data-day="${d}">${esc(labelDate(d,{weekday:"short",day:"numeric"}))}</button>`).join("")}`:""}
    <div class="hour-labels" aria-hidden="true">${Array.from({length:to-from},(_,i)=>`<span>${clock((from+i)*60)}</span>`).join("")}</div>
    ${days.map(column).join("")}</div>`;
}
function monthGrid(items,anchor,today) {
  const first=weekStart(anchor.slice(0,7)+"-01"), dates=Array.from({length:42},(_,i)=>addDays(first,i));
  return `<div class="month-grid">${dates.slice(0,7).map(d=>`<span class="month-head">${esc(labelDate(d,{weekday:"short"}))}</span>`).join("")}
    ${dates.map(d=>{const list=shown(items,d); return `<div class="calendar-cell ${d===today?"is-today":""} ${d.slice(0,7)===anchor.slice(0,7)?"":"other-month"}">
      <button type="button" class="date-button" data-day="${d}" aria-label="${day(d)}, ${list.length} items">${Number(d.slice(8))}</button>
      ${list.slice(0,3).map(x=>`<button type="button" class="month-item ${esc(x.type)}" data-edit="${esc(x.id)}">${x.start} ${esc(x.title)}</button>`).join("")}
      ${list.length>3?`<button type="button" class="month-more" data-day="${d}">${list.length-3} more</button>`:""}</div>`;}).join("")}</div>`;
}
export function calendarView(s,{view,anchor,today,now,proposal}) {
  const days=view==="day"?[anchor]:Array.from({length:7},(_,i)=>addDays(weekStart(anchor),i));
  const tab=v=>`<button type="button" data-view="${v}" aria-pressed="${v===view}">${v[0].toUpperCase()+v.slice(1)}</button>`;
  return `<div class="heading"><h1>${esc(labelDate(anchor,view==="day"?{weekday:"long",month:"long",day:"numeric"}:{month:"long",year:"numeric"}))}</h1>
    <div class="toolbar"><button type="button" data-nav="-1">Previous</button><button type="button" data-nav="today">Today</button><button type="button" data-nav="1">Next</button>
    <div class="segmented" role="group" aria-label="Calendar view">${["day","week","month"].map(tab).join("")}</div></div></div>
    <div class="calendar-scroll">${view==="month"?monthGrid(s.items,anchor,today):hourGrid(s.items,days,{profile:s.profile,now,today,proposal,header:view==="week"})}</div>
    <form id="jump-form" class="toolbar"><label class="inline">Go to date <input type="date" name="date" required value="${anchor}"></label><button>Go</button></form>`;
}
const deadlineNote=(x,items)=>{
  const n=items.filter(p=>p.parent===x.id).length;
  return [durationOf(x)?`About ${durationLabel(durationOf(x))}`:"No length yet",n?`${n} parts planned`:validInterval(x)?`planned ${labelDate(x.date)}, ${x.start}`:"not planned yet"].join(", ");
};
export function dashboardView(s,{today,now,matches,boardError}) {
  const todays=shown(s.items,today), free=freeWindows(s.items,today,today,s.profile.studyStart,s.profile.studyEnd,now).reduce((n,w)=>n+w.minutes,0);
  const due=s.items.filter(x=>!x.done&&!x.parent&&x.deadline&&x.deadline>=today).sort((a,b)=>a.deadline.localeCompare(b.deadline));
  const good=(matches||[]).filter(m=>m.matched&&!m.expired).slice(0,3), p=s.profile;
  return `<div class="heading"><div><h1>${esc(labelDate(today,{weekday:"long",month:"long",day:"numeric"}))}</h1><p class="subtle">Today at a glance</p></div>
      <a class="button primary" href="#tasks">Add an item</a></div>
    <dl class="stats"><div><dd>${todays.length}</dd><dt>${todays.length===1?"item":"items"} today</dt></div><div><dd>${due.length}</dd><dt>upcoming ${due.length===1?"deadline":"deadlines"}</dt></div>
      <div><dd>${durationLabel(free)}</dd><dt>free study time left today</dt></div></dl>
    <div class="columns"><section><h2>Today's schedule</h2>${todays.length?"":`<p class="subtle">Nothing planned yet. <a href="#import">Import your classes</a> or <a href="#tasks">add an item</a>.</p>`}
      ${hourGrid(s.items,[today],{profile:p,now,today,free:true,header:false})}</section>
    <div><section><h2>Upcoming deadlines</h2><ul class="rows">${due.slice(0,5).map(x=>`<li><div><button type="button" class="link" data-edit="${esc(x.id)}">${esc(x.title)}</button><small>${esc(deadlineNote(x,s.items))}</small></div><span class="subtle">${day(x.deadline)}</span></li>`).join("")||'<li class="subtle">No upcoming deadlines.</li>'}</ul></section>
    <section id="dashboard-opps"><h2>Sample opportunities</h2>
      ${good.length?`<p class="subtle">Matched to your profile</p>`:""}<ul class="rows">${good.map(m=>`<li><div><strong>${esc(m.event.title)}</strong><small>${day(m.event.date)}, ${m.event.start} to ${m.event.end}</small></div><span class="badge ${m.fits?"fits":""}">${m.fits?"Fits":"Doesn't fit yet"}</span></li>`).join("")
        ||`<li class="subtle">${boardError?"The opportunity board can't be reached right now.":!matches?"Loading sample events…":p.course||p.interests?"No sample events match your course or interests.":'<span><a href="#profile">Add your course or interests</a> to see matches.</span>'}</li>`}</ul>
      <p class="subtle">Sample events only. Planning one does not register you. <a href="#opportunities">See all</a></p></section></div></div>`;
}
function table(rows,items) {
  return `<div class="table-scroll"><table><thead><tr><th>Item</th><th>Length</th><th>Planned for</th><th>Due</th><th><span class="sr-only">Actions</span></th></tr></thead><tbody>
    ${rows.map(x=>`<tr class="${x.done?"done":""}"><td><strong>${esc(x.title)}</strong> <span class="badge ${esc(x.type)}">${kind(x)}</span></td><td>${durationLabel(durationOf(x))||"Not set"}</td>
      <td>${validInterval(x)?`${day(x.date)}, ${x.start}`:hasParts(x,items)?"In parts":x.done?"Done":`<button type="button" data-plan="${esc(x.id)}">Find a time</button>`}</td>
      <td>${x.deadline?day(x.deadline):x.fixed?"Fixed time":""}</td><td><button type="button" data-edit="${esc(x.id)}" aria-label="Edit ${esc(x.title)}">Edit</button></td></tr>`).join("")}</tbody></table></div>`;
}
export function itemTable(items) {
  const rows=items.slice().sort((a,b)=>(a.done?1:0)-(b.done?1:0)||(a.date||a.deadline||"9999").localeCompare(b.date||b.deadline||"9999")||a.start.localeCompare(b.start));
  if(!rows.length) return `<p class="subtle">No items yet. Add one above, or <a href="#import">import your classes</a>.</p>`;
  const classes=rows.filter(x=>x.type==="class"), other=rows.filter(x=>x.type!=="class");
  return `${other.length?table(other,items):'<p class="subtle">No tasks or events yet.</p>'}
    ${classes.length?`<details class="class-list"><summary>Classes (${classes.length})</summary>${table(classes,items)}</details>`:""}`;
}
const field=(name,label,type="text",value="",extra="")=>`<label>${label}<input name="${name}" type="${type}" value="${esc(value)}" ${extra}></label>`;
export const LENGTHS=[30,60,120,180];
export function entryForm(x,today) {
  const lock=x?.fixed?"readonly":"", type=x?.type||"task", timed=!!x?.date||type!=="task";
  return `<form id="entry-form" class="panel form-grid" data-type="${type}" data-timed="${timed}" novalidate>
    <h2 class="wide">${x?`Edit ${esc(x.title)}`:"Add an item"}</h2>
    ${field("title","Title","text",x?.title||"",'required maxlength="120"')}
    <label>Type<select name="type" ${x?"disabled":""}>${["task","class","exam","event","study"].map(t=>`<option value="${t}" ${t===type?"selected":""}>${t[0].toUpperCase()+t.slice(1)}</option>`).join("")}</select></label>
    <div class="for-task">${field("minutes","Estimated length (minutes)","number",x?.length??"",'min="5" max="720" step="5" inputmode="numeric"')}
      <div class="chips">${LENGTHS.map(n=>`<button type="button" data-length="${n}">${durationLabel(n)}</button>`).join("")}</div></div>
    <div class="for-task">${field("deadline","Deadline (optional)","date",x?.deadline||"")}</div>
    <fieldset class="wide for-task slots" id="slot-options" hidden></fieldset>
    <div class="wide form-grid times">${field("date","Date","date",x?.date||(x?"":today),lock)}<div class="form-grid">${field("start","Start","time",x?.start||(x?"":"09:00"),lock)}${field("end","End","time",x?.end||(x?"":"10:00"),lock)}</div></div>
    ${x?`${x.fixed?'<p class="wide subtle">This item has a fixed time, so it can\'t be moved.</p>':""}<label class="check wide"><input name="done" type="checkbox" ${x.done?"checked":""}> Done</label>`
      :`<div class="wide form-grid for-class">${field("repeatUntil","Repeat weekly until (optional)","date")}</div><label class="check wide for-event"><input name="fixed" type="checkbox"> This time can't move</label>`}
    <div class="wide actions"><button type="submit" class="primary">${x?"Save changes":"Add item"}</button>
      ${type==="task"&&!x?.fixed?'<button type="button" class="for-task" data-toggle-time></button>':""}
      ${x?`<button type="button" data-cancel-edit>Cancel</button><button type="button" class="danger" data-delete="${esc(x.id)}">Delete</button>`:""}</div></form>`;
}
export function slotButtons(result,picked) {
  if(!result.ok) return `<legend>Free times before the deadline</legend><p class="subtle">${esc(result.reason)} Save it, then use Find a time to split it into parts.</p>`;
  return `<legend>Free times that fit</legend><div class="chips">${result.options.map(o=>{const key=[o.date,o.start,o.end].join("|"); return `<button type="button" data-slot="${key}" aria-pressed="${key===picked}">${day(o.date)}, ${o.start} to ${o.end}</button>`;}).join("")}</div>`;
}
export function profileView(p) {
  return `<h1>Your profile</h1><p class="subtle">Used to match sample events and find study time. It stays in this browser, unless you ask the assistant something that needs it.</p>
    <form id="profile-form" class="panel form-grid">${field("course","Course","text",p.course,'maxlength="100" placeholder="BS Computer Science"')}
    <label>Year level<select name="year"><option value="">Choose year</option>${["1","2","3","4","5+","Graduate","Other"].map(y=>`<option ${p.year===y?"selected":""}>${y}</option>`).join("")}</select></label>
    <div class="wide">${field("interests","Interests, separated by commas","text",p.interests,'maxlength="500" placeholder="coding, design"')}</div>
    ${field("studyStart","Study hours start","time",p.studyStart,"required")}${field("studyEnd","Study hours end","time",p.studyEnd,"required")}
    <div class="wide"><button class="primary">Save profile</button></div></form>`;
}
export function opportunitiesView({matches,boardError,boardLink}) {
  const list=(matches||[]).filter(m=>!m.expired);
  return `<h1>Sample opportunities</h1><p class="subtle">Fictional events from the <a href="${esc(boardLink)}">opportunity board</a>. Matching runs on this device, and planning an event does not register you.</p>
    ${boardError?'<p>The opportunity board can\'t be reached right now. <button type="button" data-refresh-board>Try again</button></p>':!matches?"<p>Loading sample events…</p>":
    `<div class="event-list">${list.map(m=>{const e=m.event; return `<article class="event-row"><div class="date-tile"><span>${esc(labelDate(e.date,{month:"short"}))}</span><strong>${Number(e.date.slice(8))}</strong></div>
      <div class="event-main"><h2>${esc(e.title)}</h2><p>${esc(labelDate(e.date,{weekday:"long"}))}, ${e.start} to ${e.end}, ${esc(e.location)}</p>
      <p>${m.matched?`<span class="badge class">${m.courseMatch?"Matches your course":"Matches your interests"}</span> `:""}<span class="badge ${m.fits?"fits":""}">${m.fits?"Fits your schedule":"Doesn't fit yet"}</span></p>
      ${m.reasons.map(r=>`<p class="subtle">${esc(r)}</p>`).join("")}
      <details><summary>Details and preparation</summary><dl class="facts"><dt>Type</dt><dd>Sample ${esc(e.category.toLowerCase())}</dd><dt>Courses</dt><dd>${esc(e.courses.join(", "))}</dd><dt>Cost</dt><dd>${e.cost?`${esc(e.currency)} ${esc(e.cost)}`:"Free"}</dd>
        <dt>Requirements</dt><dd>${esc(e.requirements)}</dd><dt>Sample deadline</dt><dd>${day(e.registrationDeadline)}</dd><dt>Preparation</dt><dd>${durationLabel(Math.ceil(e.preparationHours*60))}</dd></dl></details></div>
      <button type="button" data-plan-event="${esc(e.id)}" aria-label="Add ${esc(e.title)} to my planner">Add to planner</button></article>`;}).join("")||"<p>No sample events are open.</p>"}</div>`}`;
}
export function settingsView() {
  return `<h1>Settings and privacy</h1><section class="panel"><h2>Where your data goes</h2>
    <p>Your planner is saved in this browser. When you use the assistant, your messages and the schedule details it reads go to the AI provider you choose. With Cloudflare, they and your token pass through this site's relay, which stores nothing.</p>
    <p>The opportunity board gets nothing about you. The assistant shows you each request before it asks the board, and blocks one that contains your course, interests or item titles.</p>
    <p>Use an AI key with a low spending limit. When you test on your own computer, the key is also kept in a cookie that other local pages can read. To remove it, open AI model settings, then Advanced settings, choose Delete setup and close the tab.</p></section>
    <section class="panel"><h2>Undo</h2><p>Takes back your last small change from this session. Confirmed deletions and moves can't be undone.</p><button type="button" data-undo>Undo last change</button></section>`;
}
