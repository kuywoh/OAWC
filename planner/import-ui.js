import {store,update,esc} from "./app.js";
import {extractSchedule,parseClasses} from "./importer.js";
import {weeklyClasses,MAX_BATCH} from "./state.js";
import {today,addDays,validInterval} from "./scheduling.js";
const root=document.querySelector("#import");
root.innerHTML=`<h1>Import classes</h1><p class="subtle">Choose a photo or PDF. English text is extracted on this device. Review every class before saving.</p>
  <form id="extract-form" class="panel form-grid">
    <label class="wide">Photo or PDF<input name="file" type="file" accept="image/jpeg,image/png,image/webp,application/pdf" required></label>
    <label>Term start<input name="termStart" type="date" value="${today()}" required></label>
    <label>Term end<input name="termEnd" type="date" value="${addDays(today(),112)}" required></label>
    <div class="wide"><button type="submit" class="primary">Extract for review</button></div>
  </form><p id="extract-status" role="status" aria-live="polite"></p><div id="import-review"></div>`;
const form=root.querySelector("#extract-form"), status=root.querySelector("#extract-status"), review=root.querySelector("#import-review");
let rows=[], text="", termStart="",termEnd="";
function rowMarkup(r,i) {
  const input=(key,label,type,value)=>`<label>${label}<input data-field="${key}" type="${type}" value="${esc(value)}"></label>`;
  return `<fieldset class="panel import-row" data-row="${i}"><legend>Class ${i+1}</legend><div class="form-grid">
    ${input("title","Class name","text",r.title)}${input("date","First date","date",r.date)}
    ${input("start","Start","time",r.start)}${input("end","End","time",r.end)}
    ${input("until","Repeat weekly until (optional)","date",r.until)}
    <div><button type="button" data-remove-row="${i}">Remove row</button></div></div></fieldset>`;
}
function draw() {
  review.innerHTML=`<h2>Review extracted classes</h2><p>Correct names, dates and times. Weekly repeats end on the selected date.</p>
    <details><summary>Extracted text</summary><label>Text<textarea id="extracted-text" rows="6">${esc(text)}</textarea></label>
      <button type="button" data-parse>Rebuild rows from text</button></details>
    <form id="review-import-form">${rows.map(rowMarkup).join("")}
      <button type="button" data-add-row>Add class row</button> <button type="submit" class="primary">Save reviewed classes</button>
      <button type="button" data-cancel-import>Discard import</button></form>`;
}
function readRows() {
  return [...review.querySelectorAll(".import-row")].map(el=>Object.fromEntries([...el.querySelectorAll("[data-field]")].map(x=>[x.dataset.field,x.value])));
}
form.addEventListener("submit",async e=>{
  e.preventDefault(); const data=new FormData(form);
  termStart=data.get("termStart"); termEnd=data.get("termEnd");
  if(termStart>termEnd) {status.textContent="Term end must follow term start."; return;}
  const submit=form.querySelector("button"); submit.disabled=true; review.replaceChildren();
  try {
    text=await extractSchedule(data.get("file"),m=>status.textContent=m);
    rows=parseClasses(text,termStart,termEnd);
    status.textContent=rows.length?"Extraction complete. Review and correct the rows below.":"No text found. Add class rows manually.";
    draw();
  } catch(error) {
    status.textContent="Could not extract this file. Try a clearer image or enter classes manually. "+error.message;
    rows=[]; text=""; draw();
  } finally {submit.disabled=false;}
});
review.addEventListener("click",e=>{
  const b=e.target.closest("button"); if(!b) return;
  if(b.hasAttribute("data-remove-row")) {rows=readRows(); rows.splice(Number(b.dataset.removeRow),1); draw();}
  if(b.hasAttribute("data-add-row")) {rows=readRows(); rows.push({title:"",date:"",start:"",end:"",until:""}); draw();}
  if(b.hasAttribute("data-parse")) {text=review.querySelector("#extracted-text").value; rows=parseClasses(text,termStart,termEnd); draw();}
  if(b.hasAttribute("data-cancel-import")) {rows=[]; text=""; form.reset(); review.replaceChildren(); status.textContent="Import discarded.";}
});
review.addEventListener("submit",e=>{
  if(e.target.id!=="review-import-form") return;
  e.preventDefault(); rows=readRows();
  if(!rows.length||rows.some(r=>!r.title.trim()||!validInterval(r)||(r.until&&r.until<r.date))) {
    status.textContent="Each row needs a name, valid date and time range. Repeat end must follow the first date."; return;
  }
  const classes=rows.flatMap(r=>weeklyClasses({...r,type:"class",fixed:true},r.until));
  if(classes.length>MAX_BATCH) {status.textContent=`Import at most ${MAX_BATCH} class occurrences at once.`; return;}
  const result=store.addMany(classes);
  if(!result.ok) {status.textContent=result.reason+" No classes were saved."; return;}
  update(result,`${classes.length} class occurrences saved.`);
  rows=[]; text=""; form.reset(); review.replaceChildren(); status.textContent="Reviewed classes saved.";
});
