import {loadBoardEvents,searchEvents} from "./data.js";
const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
let events=[];
function render() {
  const found=searchEvents(events,document.querySelector("#search").value,document.querySelector("#category").value);
  document.querySelector("#event-list").innerHTML=found.map(e=>`<article class="panel event-card">
    <p class="eyebrow">Sample opportunity · ${esc(e.category)}</p><h2>${esc(e.title)}</h2>
    <p>${esc(e.date)} · ${esc(e.start)}–${esc(e.end)} · ${esc(e.location)}</p>
    <details><summary>Event details</summary><dl>
      <dt>Courses</dt><dd>${esc(e.courses.join(", "))}</dd><dt>Interests</dt><dd>${esc(e.interests.join(", "))}</dd>
      <dt>Cost</dt><dd>${esc(e.currency)} ${esc(e.cost)}</dd><dt>Requirements</dt><dd>${esc(e.requirements)}</dd>
      <dt>Registration deadline</dt><dd>${esc(e.registrationDeadline)}</dd><dt>Preparation</dt><dd>${esc(e.preparationHours)} hours</dd>
    </dl><p>Sample data only. No registration is available.</p></details></article>`).join("")||"<p>No matching sample events.</p>";
}
function navigate() {
  const page=["events","assistant","about"].includes(location.hash.slice(1))?location.hash.slice(1):"events";
  document.querySelectorAll(".page").forEach(p=>p.hidden=p.id!==page);
  document.querySelectorAll(".navigation a").forEach(a=>a.hash==="#"+page?a.setAttribute("aria-current","page"):a.removeAttribute("aria-current"));
}
document.querySelector("#search").addEventListener("input",render);
document.querySelector("#category").addEventListener("change",render);
window.addEventListener("hashchange",navigate); navigate();
loadBoardEvents().then(e=>{events=e;render();}).catch(()=>{document.querySelector("#event-list").textContent="Could not load sample events.";});
