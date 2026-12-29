import test from "node:test";
import assert from "node:assert/strict";
import {parseClasses,extractSchedule} from "../importer.js";
import {weeklyClasses} from "../state.js";
test("parses dated classes and leaves uncertain dates for review",()=>{
  const rows=parseClasses("Calculus 2027-01-04 09:00-10:30\nArt 2pm-3pm");
  assert.deepEqual(rows[0],{title:"Calculus",date:"2027-01-04",start:"09:00",end:"10:30",until:""});
  assert.equal(rows[1].date,""); assert.equal(rows[1].start,"14:00");
});
test("weekly day names expand from the chosen term start",()=>{
  const rows=parseClasses("Physics Mon Wed 9am-10am","2027-01-04","2027-01-18");
  assert.equal(rows.length,2); assert.equal(rows[0].date,"2027-01-04"); assert.equal(rows[1].date,"2027-01-06");
  assert.equal(weeklyClasses({...rows[0],type:"class"},rows[0].until).length,3);
});
test("invalid files are refused before extraction",async()=>{
  await assert.rejects(()=>extractSchedule({name:"notes.txt",type:"text/plain",size:10}),/Choose a PDF/);
  await assert.rejects(()=>extractSchedule({name:"big.pdf",type:"application/pdf",size:16*1024*1024}),/15 MB/);
});
