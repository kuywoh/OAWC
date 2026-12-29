import {loadBoardEvents,searchEvents,todayKey,CATEGORIES} from "./data.js";
const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const $=s=>document.querySelector(s);
const label=(d,options)=>new Date(d+"T12:00").toLocaleDateString(undefined,options);
let events=null, category="", last="events";
function render() {
  if(!events) return;
  const found=searchEvents(events,{query:$("#search").value,category}), today=todayKey();
  $("#event-count").textContent=`${found.length} sample ${found.length===1?"event":"events"}`;
  $("#event-list").innerHTML=found.map(e=>`<article class="event-row event-card">
    <div class="date-tile"><span>${label(e.date,{month:"short"})}</span><strong>${Number(e.date.slice(8))}</strong></div>
    <div class="event-main"><h2>${esc(e.title)}</h2><p>${label(e.date,{weekday:"long"})}, ${esc(e.start)} to ${esc(e.end)}, ${esc(e.location)}</p>
    <details><summary>Details</summary><dl class="facts"><dt>Courses</dt><dd>${esc(e.courses.join(", "))}</dd><dt>Interests</dt><dd>${esc(e.interests.join(", "))}</dd>
      <dt>Cost</dt><dd>${e.cost?`${esc(e.currency)} ${esc(e.cost)}`:"Free"}</dd><dt>Requirements</dt><dd>${esc(e.requirements)}</dd>
      <dt>Preparation</dt><dd>${esc(e.preparationHours)} ${e.preparationHours===1?"hour":"hours"}</dd><dt>Sample deadline</dt><dd>${label(e.registrationDeadline,{weekday:"short",month:"short",day:"numeric"})}</dd></dl>
      <p class="subtle">Sample event. You can't register here.</p></details></div>
    <span class="badge ${e.registrationDeadline<today?"":"class"}">${e.registrationDeadline<today?"Closed sample":`Sample ${esc(e.category.toLowerCase())}`}</span></article>`).join("")||"<p>No sample events match. Try another word or type.</p>";
}
function navigate() {
  const asked=location.hash.slice(1), chat=asked==="assistant"; if(["events","about"].includes(asked)) last=asked;
  document.body.dataset.page=chat?"assistant":last;
  document.querySelectorAll(".page").forEach(p=>p.hidden=p.id!==last);
  document.querySelectorAll(".navigation a").forEach(a=>a.hash==="#"+(chat?"assistant":last)?a.setAttribute("aria-current","page"):a.removeAttribute("aria-current"));
  $("#main").scrollTop=0;
}
function drawTypes() {
  $("#types").innerHTML=["",...CATEGORIES].map(c=>`<button type="button" data-category="${c}" aria-pressed="${c===category}">${c||"All"}</button>`).join("");
}
$("#types").addEventListener("click",e=>{
  const b=e.target.closest("button"); if(!b) return;
  category=b.dataset.category; drawTypes(); render(); $(`#types [data-category="${category}"]`).focus();
});
$("#search").addEventListener("input",render);
window.addEventListener("hashchange",navigate); navigate(); drawTypes();
loadBoardEvents().then(e=>{events=e;render();}).catch(()=>{$("#event-list").textContent="The sample events could not load. Reload the page to try again.";});
