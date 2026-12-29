import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {searchEvents,publicFields} from "../data.js";
import {boardActions} from "../site-actions.js";
import {checkSchema} from "../runtime/actions.js";
test("search and category filter sample listings",async()=>{
  const e=JSON.parse(await readFile(new URL("../events.json",import.meta.url),"utf8"));
  assert.ok(searchEvents(e,"coding").length);
  assert.ok(searchEvents(e,"","Workshop").every(x=>x.category==="Workshop"));
  assert.equal(publicFields(e[0]).sample,true);
});
test("local and shared board tools are read only",()=>{
  for(const a of boardActions("bridge")) {
    checkSchema(a.inputSchema); assert.equal(a.effect,"read"); assert.equal(a.availability,"bridge");
  }
});
