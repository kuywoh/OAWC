import test from "node:test";
import assert from "node:assert/strict";
import {registerActions,actionNames} from "../site-actions.js";
import {checkSchema} from "../runtime/actions.js";
test("all planner actions register with valid schemas and correct effects",()=>{
  const defs=[]; registerActions({register:d=>{checkSchema(d.inputSchema); defs.push(d);}});
  assert.equal(new Set(actionNames).size,defs.length);
  assert.deepEqual(defs.filter(d=>d.effect==="irreversible").map(d=>d.name),["apply_rearrangement","delete_item"]);
  assert.equal(defs.find(d=>d.name==="get_schedule").execute({}).ok,true);
});
