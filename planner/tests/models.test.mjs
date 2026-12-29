import test from "node:test";
import assert from "node:assert/strict";
import {chatModels,loadModels,preferred,isGlobalKey,isCloudflareToken} from "../model-picker.js";
import worker,{relay} from "../_worker.js";
const reply=(body,status=200)=>({ok:status<400,status,json:async()=>body});
const groq={name:"Groq",router:"https://api.groq.com/openai/v1",model:"openai/gpt-oss-120b"};
test("lists only chat models and keeps the recommended one selected",async()=>{
  const seen=[], models=await loadModels(groq,"k",async(url,o)=>{seen.push([url,o.headers]); return reply({data:[{id:"whisper-large-v3"},{id:"openai/gpt-oss-120b"},{id:"llama-guard-4"},{id:"old",active:false},{id:"llama-3.3-70b"}]});});
  assert.deepEqual(models,["llama-3.3-70b","openai/gpt-oss-120b"]); assert.equal(preferred(models,["",groq.model]),groq.model);
  assert.deepEqual(seen,[["https://api.groq.com/openai/v1/models",{Authorization:"Bearer k"}]]);
});
test("uses each provider's own rules",async()=>{
  const heads=[]; await loadModels({name:"Anthropic",router:"https://a/v1"},"k",async(u,o)=>{heads.push(o.headers); return reply({data:[{id:"claude-x"}]});});
  assert.equal(heads[0]["x-api-key"],"k"); assert.equal(heads[0].Authorization,undefined);
  const router={name:"OpenRouter",router:"https://o/v1"};
  await assert.rejects(loadModels(router,"bad",async u=>u.endsWith("/key")?reply({},401):reply({data:[{id:"x"}]})),/didn't accept this key/);
  assert.deepEqual(await loadModels(router,"k",async()=>reply({data:[{id:"a",supported_parameters:["tools"]},{id:"b",supported_parameters:[]}]})),["a"]);
  assert.equal(preferred(["models/gemini-a","models/gemini-b"],["gemini-b"]),"models/gemini-b");
});
test("explains a refused key, a busy provider and no connection",async()=>{
  for(const [status,text] of [[401,/didn't accept/],[429,/Wait a minute/],[500,/error 500/]]) await assert.rejects(loadModels(groq,"k",async()=>reply({},status)),text);
  await assert.rejects(loadModels(groq,"k",async()=>{throw new TypeError();}),/Couldn't reach Groq/);
  assert.deepEqual(chatModels([{id:"tts-1"}]),["tts-1"],"never an empty list when the provider has models");
});

const id="a1".repeat(16), base="http://localhost:8080/cf/"+id;
const ask=(path,o={},fetcher=async()=>{throw new Error("must not be called");})=>relay(new Request(base+path,{...o,headers:{authorization:"Bearer cfut_test","sec-fetch-site":"same-origin",...o.headers}}),fetcher);
test("Cloudflare Global API Keys are told apart from tokens",()=>{
  for(const k of ["cfk_abc","0123456789abcdef0123456789abcdef01234"]) assert.ok(isGlobalKey(k)&&!isCloudflareToken(k),k);
  for(const k of ["cfut_abc","cfat_abc"]) assert.ok(isCloudflareToken(k)&&!isGlobalKey(k),k);
  assert.equal(isGlobalKey("gsk_scripted"),false);
});
test("the relay lists models and marks those that can use tools",async()=>{
  let seen; const r=await ask("/models",{},async(url,o)=>{seen=[url,o.headers]; return Response.json({result:[{name:"@cf/a",properties:[{property_id:"function_calling",value:"true"}]},{name:"@cf/b"}]});});
  assert.ok(seen[0].startsWith(`https://api.cloudflare.com/client/v4/accounts/${id}/ai/models/search?`)); assert.deepEqual(seen[1],{authorization:"Bearer cfut_test"});
  assert.deepEqual(chatModels((await r.json()).data,{keep:m=>m.supported_parameters.includes("tools")}),["@cf/a"]);
});
test("the relay passes chat on with a length limit, and streams the answer",async()=>{
  let sent; const r=await ask("/chat/completions",{method:"POST",body:JSON.stringify({model:"@cf/a",messages:[{role:"assistant",content:null}],stream:true}),headers:{cookie:"secret=1"}},
    async(url,o)=>{sent={url,headers:o.headers,body:JSON.parse(o.body)}; return new Response("data: x",{headers:{"content-type":"text/event-stream"}});});
  assert.equal(sent.url,`https://api.cloudflare.com/client/v4/accounts/${id}/ai/v1/chat/completions`); assert.equal(sent.headers.cookie,undefined);
  assert.equal(sent.body.max_tokens,4096); assert.equal(sent.body.messages[0].content,""); assert.equal(await r.text(),"data: x");
});
test("the relay refuses other sites, addresses, methods, models and missing tokens",async()=>{
  const status=async(...a)=>(await ask(...a)).status;
  assert.equal(await status("/models",{headers:{"sec-fetch-site":"cross-site"}}),403); assert.equal(await status("/models",{headers:{origin:"https://evil.example"}}),403);
  assert.equal(await status("/tokens"),404); assert.equal(await status("/../../../user"),404); assert.equal(await status("/models",{method:"POST",body:"{}"}),405);
  assert.equal(await status("/models",{headers:{authorization:""}}),401); assert.equal(await status("/chat/completions",{method:"POST",body:'{"model":"gpt"}'}),400);
  const bad=await ask("/models",{},async()=>Response.json({errors:[{message:"Authentication error"}]},{status:403})); assert.equal(bad.status,403); assert.equal((await bad.json()).error.message,"Authentication error");
  assert.equal(await (await worker.fetch(new Request("http://localhost:8080/app.js"),{ASSETS:{fetch:()=>new Response("file")}})).text(),"file");
});
