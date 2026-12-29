import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {searchEvents,publicFields} from "../data.js";
import {boardActions} from "../site-actions.js";
import {checkSchema} from "../runtime/actions.js";
test("search and category filter sample listings",async()=>{
  const e=JSON.parse(await readFile(new URL("../events.json",import.meta.url),"utf8"));
  assert.ok(searchEvents(e,{query:"coding"}).length);
  assert.ok(searchEvents(e,{category:"Workshop"}).every(x=>x.category==="Workshop"));
  assert.equal(publicFields(e[0]).sample,true);
});
test("local and shared board tools are read only",()=>{
  for(const a of boardActions("bridge")) {
    checkSchema(a.inputSchema); assert.equal(a.effect,"read"); assert.equal(a.availability,"bridge");
  }
});
test("search filters combine, and matching ignores order and case",async()=>{
  const e=JSON.parse(await readFile(new URL("../events.json",import.meta.url),"utf8"));
  assert.equal(searchEvents(e,{}).length,e.length);
  assert.ok(searchEvents(e,{from:"2027-02-01",to:"2027-02-28"}).every(x=>x.date.startsWith("2027-02")));
  assert.ok(searchEvents(e,{maxCost:0}).every(x=>x.cost===0));
  assert.deepEqual(searchEvents(e,{query:"WEEKEND build"}).map(x=>x.title),["Campus Build Weekend"]);
  assert.equal(searchEvents(e,{query:"no such thing"}).length,0);
});
