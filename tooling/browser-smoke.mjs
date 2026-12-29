// Runs both real sites in Chrome: pages, chat, agent link and import.
// The model is scripted here, so this shows the sites work, not how well a live model does.
//   npm install --prefix tooling/browser-test playwright
//   CHROME_PATH=<chrome> node tooling/browser-smoke.mjs [pages] [chat] [models] [cloudflare] [import]
import {spawn} from "node:child_process";
import {fileURLToPath,pathToFileURL} from "node:url";
import path from "node:path";
import assert from "node:assert/strict";
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const {chromium}=await import(pathToFileURL(process.env.PLAYWRIGHT_MODULE||path.join(root,"tooling/browser-test/node_modules/playwright/index.mjs")).href);
const PLANNER="http://localhost:8080/", BOARD="http://127.0.0.1:8081/", NOW=new Date(2027,0,19,13,20);
const servers=[spawn(process.execPath,[path.join(root,"tooling/serve-local.mjs")],{stdio:"ignore"})];
const asked=process.argv.slice(2), results=[];
async function open(browser,url,viewport={width:1440,height:900},setup) {
  const context=await browser.newContext({viewport}); if(setup) await context.addInitScript(setup);
  const page=await context.newPage(); page.setDefaultTimeout(8000);
  page.errors=[]; page.on("pageerror",e=>page.errors.push(e.message));
  await page.clock.install({time:NOW}); await page.goto(url);
  await page.waitForFunction(()=>!/Loading/.test(document.querySelector("#assistant-status").textContent));
  return page;
}
const seed=page=>page.evaluate(async()=>{
  const {store,update}=await import("/app.js");
  store.profile({course:"BS Computer Science",year:"2",interests:"design",studyStart:"08:00",studyEnd:"20:00"});
  update(store.addMany([{title:"Statistics",type:"class",date:"2027-01-19",start:"14:00",end:"15:30"},
    {title:"Lab report",type:"task",date:"2027-01-20",start:"17:00",end:"18:30",deadline:"2027-01-22"},
    {title:"Reading",type:"task",date:"2027-01-20",start:"19:00",end:"20:00"},{title:"Ethics essay",type:"task",length:180,deadline:"2027-01-22"}]));
});
const planner=page=>page.evaluate(async()=>(await import("/app.js")).store.read());
const item=async(page,title)=>(await planner(page)).items.find(x=>x.title===title);

async function pages(browser) {
  const page=await open(browser,PLANNER,{width:390,height:844}), nav=h=>page.locator(`.navigation a[href="#${h}"]`).click();
  await nav("profile"); await page.locator('[name="course"]').fill("BS Computer Science"); await page.getByRole("button",{name:"Save profile"}).click();
  await nav("tasks");
  await page.locator('#entry-form [name="type"]').selectOption("class"); await page.locator('[name="title"]').fill("Calculus");
  await page.locator('#entry-form [name="date"]').fill("2027-01-19"); await page.locator('[name="start"]').fill("14:00"); await page.locator('[name="end"]').fill("15:30");
  await page.locator('[name="repeatUntil"]').fill("2027-02-02"); await page.getByRole("button",{name:"Add item"}).click();
  assert.equal((await planner(page)).items.length,3);
  // A task takes a suggested free time, and typing survives a change made elsewhere.
  await page.locator('[name="title"]').fill("Essay"); await page.locator('[data-length="120"]').click(); await page.locator('[name="deadline"]').fill("2027-01-20");
  await page.evaluate(async()=>{const {store,update}=await import("/app.js"); update(store.add({title:"Side note",type:"task",length:30}));});
  assert.equal(await page.locator('[name="title"]').inputValue(),"Essay");
  await page.locator("[data-slot]").first().click(); await page.getByRole("button",{name:"Add at this time"}).click();
  assert.equal((await item(page,"Essay")).start,"15:30");
  await page.getByRole("button",{name:"Find a time"}).click(); assert.ok((await item(page,"Side note")).date);
  await page.getByRole("button",{name:"Edit Side note"}).click(); await page.getByRole("button",{name:"Delete"}).click();
  await page.keyboard.press("Escape"); assert.ok(await item(page,"Side note"),"Escape must not delete");
  await page.getByRole("button",{name:"Delete"}).click(); await page.locator("dialog .primary").click(); await page.waitForTimeout(100); assert.equal(await item(page,"Side note"),undefined);
  // A clash is refused with a reason.
  await page.locator('[name="title"]').fill("Clash"); await page.locator("[data-toggle-time]").click();
  await page.waitForTimeout(100);
  const formTimed=await page.locator("#entry-form").getAttribute("data-timed"); assert.equal(formTimed,"true");
  await page.locator('#entry-form [name="date"]').fill("2027-01-19"); await page.locator('[name="start"]').fill("14:30"); await page.locator('[name="end"]').fill("15:00");
  await page.getByRole("button",{name:"Add item"}).click(); assert.match(await page.locator("#notice").innerText(),/Clashes with Calculus/);
  await nav("calendar"); await page.getByRole("button",{name:"Month",exact:true}).click(); assert.equal(await page.locator(".calendar-cell").count(),42);
  await nav("opportunities"); await page.getByRole("button",{name:"Add Campus Build Weekend to my planner"}).click(); await page.locator("dialog .primary").click();
  await page.waitForTimeout(100); assert.ok(await item(page,"Sample: Campus Build Weekend")); assert.match(await page.locator("#notice").innerText(),/not registered/);
  for(const p of ["dashboard","calendar","tasks","import","opportunities","assistant","profile","settings"]) {
    await nav(p); assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth&&document.documentElement.scrollHeight<=innerHeight),p+" does not fit the phone");
  }
  await page.reload(); assert.ok(await item(page,"Essay"),"items survive a reload"); assert.deepEqual(page.errors,[]);
  const board=await open(browser,BOARD); await board.locator("#search").fill("design");
  const found=await board.locator(".event-card").count(); assert.ok(found>0&&found<12);
  await board.locator("#search").fill(""); await board.locator('[data-category="Workshop"]').click();
  assert.ok((await board.locator(".event-card .badge").allInnerTexts()).every(t=>/workshop|closed/i.test(t))); assert.deepEqual(board.errors,[]);
}

// ---- Chat. Each script lists the model's replies in order. A reply is text or one tool call.
// A function gets the last tool result, so it can pass on real IDs and versions.
const call=(name,args={})=>({name,args});
async function chatPage(browser) {
  // A stand-in key, so the assistant is ready. Every provider call is answered below.
  const page=await open(browser,PLANNER,undefined,()=>sessionStorage.setItem("nsweb-byok-key","scripted-test-value")); await seed(page);
  assert.match(await page.locator("#ns-msgs").innerText(),/Hi! I can find free time/);
  page.sent=[]; page.script=[]; let n=0;
  await page.route("**/chat/completions",async route=>{
    const body=route.request().postDataJSON(), tool=body.messages.filter(m=>m.role==="tool").at(-1)?.content;
    page.sent.push(body); let last; try {last=JSON.parse(tool);} catch {last=tool;}
    let step=page.script.shift(); if(typeof step==="function") step=step(last,body);
    step??="(script ended)";
    const names=(body.tools||[]).map(t=>t.function.name);
    const name=step.name&&(names.includes(step.name)?step.name:names.find(x=>x.includes(step.name)));
    if(step.name&&!name) page.errors.push(`No tool ${step.name} in ${names}`);
    const delta=step.name?{role:"assistant",tool_calls:[{index:0,id:"c"+(++n),type:"function",function:{name,arguments:JSON.stringify(step.args)}}]}:{role:"assistant",content:step};
    const chunk=(delta,reason)=>`data: ${JSON.stringify({id:"x",object:"chat.completion.chunk",choices:[{index:0,delta,finish_reason:reason}]})}\n\n`;
    await route.fulfill({status:200,headers:{"content-type":"text/event-stream","access-control-allow-origin":"*"},body:chunk(delta,null)+chunk({},step.name?"tool_calls":"stop")+"data: [DONE]\n\n"});
  });
  page.say=async(text,script,during)=>{
    page.script=[...script]; page.sent=[]; const before=await page.locator("#ns-msgs .ns-msg.bot").count();
    await page.locator("#ns-input").fill(text); await page.locator("#ns-send").click();
    if(during) await during().catch(async e=>{e.stack=`"${text}": ${e.message}\nLast sent: ${JSON.stringify(page.sent.slice(-2).map(b=>b.messages.at(-1)))}\nPage: ${page.errors} ${(await page.locator("#ns-msgs").innerText()).slice(-400)}`; throw e;});
    for(let i=0;i<150&&(page.script.length||await page.locator("#ns-send").innerText()!=="Send");i++) await page.waitForTimeout(100);
    assert.equal(page.script.length,0,`"${text}" left ${page.script.length} steps. Last: ${JSON.stringify(page.sent.at(-1)?.messages.at(-1))} Page: ${(await page.locator("#ns-msgs").innerText()).slice(-500)}`);
    return page.sent.flatMap(b=>b.messages.filter(m=>m.role==="tool").map(m=>m.content)).join("\n");
  };
  return page;
}
const val=r=>r?.result??r;
async function chat(browser) {
  const page=await chatPage(browser), dialog=page.locator("dialog.assistant-review");
  const press=async sel=>{await dialog.waitFor(); await dialog.locator(sel).click();};
  const id=async t=>(await item(page,t)).id;
  // Every small action, once each, with its effect checked on the page.
  const reads=[["get_schedule",{}],["get_profile",{}],["find_free_time",{from:"2027-01-19",to:"2027-01-20"}],["check_clashes",{date:"2027-01-19",start:"14:00",end:"15:00"}],
    ["find_slot",{minutes:60,from:"2027-01-19",to:"2027-01-21"}],["match_opportunities",{}]];
  const out=await page.say("Tell me everything",[...reads.map(([n,a])=>call("website_"+n,a)),"Done."]);
  for(const text of ["2027-01-19","BS Computer Science","15:30","Statistics","Campus Build Weekend"]) assert.ok(out.includes(text),"missing "+text);
  let r=await page.say("Add a task",[call("website_add_task",{title:"Outline",minutes:60,deadline:"2027-01-21"}),x=>call("website_plan_task",{id:val(x).id}),"Planned."]);
  assert.ok((await item(page,"Outline")).date);
  await page.say("Undo",[call("website_undo_change"),"Undone."]); assert.equal((await item(page,"Outline")).date,"");
  await page.say("Add lunch",[call("website_add_event",{title:"Lunch",date:"2027-01-21",start:"12:00",end:"13:00"}),"Added."]); assert.ok(await item(page,"Lunch"));
  await page.say("Rename it",[call("website_edit_flexible_item",{id:await id("Lunch"),title:"Team lunch"}),"Renamed."]); assert.ok(await item(page,"Team lunch"));
  r=await page.say("Move my class",[call("website_edit_flexible_item",{id:await id("Statistics"),start:"16:00",end:"17:00"}),"I can't."]);
  assert.match(r,/is fixed/); assert.equal((await item(page,"Statistics")).start,"14:00");
  results.push("chat: all 11 small actions and a refused class move");
  // The second agent's changes ask first. Decline, then accept.
  const ids=[await id("Lab report"),await id("Reading")];
  const move=[call("schedule_changes",{request:"Move Lab report and Reading off Jan 20."}),call("website_get_schedule"),call("website_organize_tasks",{ids,from:"2027-01-21",to:"2027-01-22"}),
    x=>call("website_apply_rearrangement",{proposalId:val(x).proposal.id,expectedVersion:val(x).proposal.version}),"Specialist done.","Front done."];
  r=await page.say("Clear tomorrow",move,()=>press(".assistant-decline")); assert.match(r,/cancelled/i); assert.equal((await item(page,"Reading")).date,"2027-01-20");
  await page.say("Clear tomorrow",move,async()=>{
    await dialog.waitFor(); assert.equal(await dialog.locator("li").count(),2);
    await press(".primary");}); assert.equal((await item(page,"Reading")).date,"2027-01-21");
  const exact=[call("schedule_changes",{request:"Move Reading to Friday 9."}),call("website_preview_rearrangement",{moves:[{id:ids[1],date:"2027-01-22",start:"09:00",end:"10:00"}]}),
    x=>call("website_apply_rearrangement",{proposalId:val(x).proposal.id,expectedVersion:val(x).proposal.version}),"ok","ok"];
  await page.say("Friday at 9",exact,()=>press(".primary")); assert.equal((await item(page,"Reading")).start,"09:00");
  const del=[call("schedule_changes",{request:"Delete Reading"}),call("website_preview_delete",{id:ids[1]}),x=>call("website_delete_item",{id:ids[1],expectedVersion:val(x).version}),"ok","ok"];
  await page.say("Delete reading",del,()=>press(".assistant-decline")); assert.ok(await item(page,"Reading"));
  await page.say("Delete reading",del,()=>press(".primary")); assert.equal(await item(page,"Reading"),undefined);
  r=await page.say("Delete with an old version",[call("schedule_changes",{request:"Delete Lab report"}),call("website_delete_item",{id:ids[0],expectedVersion:1}),"ok","ok"]);
  assert.match(r,/schedule changed/i); assert.doesNotMatch(r,/cancelled/i); assert.ok(await item(page,"Lab report"));
  const event=[call("schedule_changes",{request:"Add campus-build-weekend"}),call("website_preview_opportunity_plan",{id:page.eventId}),
    x=>call("website_apply_rearrangement",{proposalId:val(x).proposal.id,expectedVersion:val(x).proposal.version}),"ok","ok"];
  event[1].args.id=await page.evaluate(async()=>(await (await import("/matching.js")).loadPublicEvents()).find(e=>e.title==="Campus Build Weekend").id);
  await page.say("Plan the build weekend",event,()=>press(".primary")); assert.ok(await item(page,"Sample: Campus Build Weekend"));
  results.push("chat: moves, deletion and event plan through the second agent, declined and confirmed, and a stale one refused");
  // The board's own agent, behind the consent card.
  const card=page.locator("#ns-msgs .ns-consent"), ask="List sample workshops from 2027-02-01 to 2027-02-28.";
  const partner=[call("shipmunk_opportunities",{request:ask})];
  await page.say("What workshops next month?",[...partner,"They did not answer."],async()=>{
    await card.last().waitFor(); assert.match(await card.last().innerText(),/Shipmunk Opportunity Board/); assert.ok((await card.last().innerText()).includes(ask));
    assert.equal(await card.last().locator('[data-d="always"]').count(),0); await card.last().getByRole("button",{name:/decline|not now|don.t|skip/i}).first().click();});
  assert.equal(page.sent.length,2,"a declined request reaches no other agent");
  const sent=page.waitForRequest(r=>r.url().startsWith(BOARD)).catch(()=>null);
  r=await page.say("Ask again",[...partner,call("search_events",{category:"Workshop",from:"2027-02-01",to:"2027-02-28"}),"Board: Student Venture Pitch Lab, Feb 27.","The board lists one."],async()=>{
    await card.last().waitFor(); await card.last().locator('[data-d="allow"],[data-d="once"]').first().click();});
  await sent; assert.match(r,/Student Venture Pitch Lab/);
  const boardCalls=page.sent.filter(b=>JSON.stringify(b.messages[0]).includes("board")&&!JSON.stringify(b.tools||[]).includes("get_profile")); assert.ok(boardCalls.length>=2);
  for(const b of boardCalls) for(const secret of ["BS Computer Science","Ethics essay","Lab report"]) assert.ok(!JSON.stringify(b).includes(secret),"board agent saw "+secret);
  const cards=await card.count();
  r=await page.say("Leak it",[call("shipmunk_opportunities",{request:"Events for a computer science student with an ethics essay"}),"Not sent."]);
  assert.match(r,/Not sent/); assert.equal(await card.count(),cards,"no card for a blocked request"); assert.equal(page.sent.length,2);
  results.push("chat: partner request declined, allowed and answered, and one with private details blocked");
  assert.deepEqual(page.errors,[]);
  page.sent=[]; await page.say("Size",["ok"]);
  const size=page.sent[0].messages[0].content.length+JSON.stringify(page.sent[0].tools).length; results.push(`chat: front agent sends ${size} characters of instructions and tools per call`);
  assert.ok(size<16000,`${size} characters is over 16,000`);
}

// Paste a key, load its models, pick one. Provider replies are scripted.
async function models(browser) {
  for(const url of [PLANNER,BOARD]) {
    const page=await open(browser,url), calls=[]; let status=200;
    await page.route(/api\.(groq|openai|mistral)\.com/,r=>{calls.push([r.request().url(),r.request().headers().authorization??r.request().method()]);
      return r.fulfill({status,contentType:"application/json",headers:{"access-control-allow-origin":"*"},body:JSON.stringify({data:[{id:"whisper-large-v3"},{id:"openai/gpt-oss-120b"},{id:"llama-3.3-70b"}]})});});
    const key=page.locator("#ns-key"), load=page.locator("#picker-load"), note=page.locator("#picker-status");
    await load.click(); assert.match(await note.innerText(),/Paste your API key/);
    await key.fill("no-known-prefix"); await load.click(); assert.match(await note.innerText(),/Choose which provider/);
    await key.fill("gsk_scripted_test_value"); assert.equal(await page.locator("#picker-provider").inputValue(),"Groq");
    await page.locator("#picker-provider").selectOption("OpenAI"); await load.click(); assert.match(await note.innerText(),/wasn't sent/); assert.equal(calls.length,0,"a key goes nowhere before Load models, or to the wrong provider");
    await page.locator("#picker-provider").selectOption("Groq"); status=401; await load.click(); await page.getByText(/didn't accept this key/).waitFor();
    status=200; await load.click(); await page.getByText(/2 models/).waitFor();
    assert.deepEqual(await page.locator("#picker-model option").allInnerTexts(),["llama-3.3-70b","openai/gpt-oss-120b"]); assert.equal(await page.locator("#picker-model").inputValue(),"openai/gpt-oss-120b");
    if(process.env.SHOTS&&url===PLANNER) await page.screenshot({path:process.env.SHOTS+"/models.png"});
    await page.locator("#picker-model").selectOption("llama-3.3-70b");
    await Promise.all([page.waitForNavigation(),page.locator("#ns-apply").click()]);
    await page.waitForFunction(()=>document.querySelector("#picker-model")?.value==="llama-3.3-70b");
    assert.match(await page.locator("#ns-in-use").textContent(),/Groq.*llama-3\.3-70b/); assert.equal(await page.locator("#picker-provider").inputValue(),"Groq");
    const keyed=calls.filter(([,a])=>a.startsWith("Bearer")); assert.ok(keyed.length&&keyed.every(([u,a])=>u==="https://api.groq.com/openai/v1/models"&&a==="Bearer gsk_scripted_test_value"),JSON.stringify(calls)); assert.deepEqual(page.errors,[]);
    let sent; await page.route("**/chat/completions",r=>{sent=r.request().postDataJSON().model; return r.fulfill({status:200,headers:{"content-type":"text/event-stream","access-control-allow-origin":"*"},body:'data: {"choices":[{"index":0,"delta":{"content":"Hello"},"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n'});});
    await page.locator("#ns-input").fill("Hi"); await page.locator("#ns-send").click(); await page.getByText("Hello",{exact:true}).waitFor(); assert.equal(sent,"llama-3.3-70b","chat uses the picked model");
  }
  results.push("models: key first, provider recognized, dropdown filled, saved and used by chat, on both sites");
}

// The real relay code answers here, with Cloudflare's side scripted.
async function cloudflare(browser) {
  const {relay}=await import(pathToFileURL(path.join(root,"planner/_worker.js")).href);
  for(const url of [PLANNER,BOARD]) {
    const page=await open(browser,url), asked=[], id="a1".repeat(16); let refuse=true;
    await page.route("**/cf/**",async route=>{
      const q=route.request(), r=await relay(new Request(q.url(),{method:q.method(),headers:await q.allHeaders(),body:q.postData()??undefined}),async(to,o)=>{
        asked.push({to,token:o.headers.authorization,body:o.body&&JSON.parse(o.body)});
        if(refuse) return Response.json({success:false,errors:[{message:"Authentication error"}]},{status:403});
        if(to.includes("/models/search")) return Response.json({result:[{name:"@cf/zeta/tool-model",properties:[{property_id:"function_calling",value:"true"}]},{name:"@cf/openai/gpt-oss-120b",properties:[{property_id:"function_calling",value:"true"}]},{name:"@cf/no/tools"}]});
        return new Response('data: {"choices":[{"index":0,"delta":{"content":"From Workers AI"},"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n',{headers:{"content-type":"text/event-stream"}});
      });
      await route.fulfill({status:r.status,headers:Object.fromEntries(r.headers),body:await r.text()});
    });
    const outside=[]; page.on("request",r=>{if(![new URL(PLANNER).origin,new URL(BOARD).origin].includes(new URL(r.url()).origin)&&/^http/.test(r.url())) outside.push(r.url());});
    const key=page.locator("#ns-key"), load=page.locator("#picker-load"), note=page.locator("#picker-status"), save=page.locator("#ns-apply");
    await key.fill("cfk_scripted_global_key"); assert.match(await note.innerText(),/Global API Key/); await load.click(); await save.click();
    assert.match(await note.innerText(),/wasn't sent or saved/); assert.ok(!(await page.evaluate(()=>JSON.stringify({...localStorage,...sessionStorage})+document.cookie)).includes("cfk_"));
    await key.fill("cfut_scripted_token"); assert.equal(await page.locator("#picker-provider").inputValue(),"Cloudflare Workers AI");
    assert.equal(await page.locator(".ns-settings-advanced").getAttribute("open"),null);
    await save.click(); assert.match(await note.innerText(),/Load your Cloudflare models/); await load.click(); assert.match(await note.innerText(),/32 letters/); assert.equal(asked.length,0);
    await page.locator("#picker-account").fill(id); await load.click(); await page.getByText(/didn't accept this token and account ID/).waitFor();
    refuse=false; await load.click(); await page.getByText(/2 models/).waitFor(); assert.equal(await page.locator("#picker-model").inputValue(),"@cf/openai/gpt-oss-120b");
    if(process.env.SHOTS&&url===PLANNER) {await page.locator("[data-ns-slot=settings]").evaluate(e=>{e.scrollTop=30;}); await page.screenshot({path:process.env.SHOTS+"/cloudflare.png"});}
    await page.locator("#picker-model").selectOption("@cf/zeta/tool-model"); await Promise.all([page.waitForNavigation(),save.click()]);
    await page.waitForFunction(()=>document.querySelector("#picker-model")?.value==="@cf/zeta/tool-model");
    assert.equal(await page.locator("#picker-account").inputValue(),id); assert.match(await page.locator("#ns-in-use").textContent(),/Cloudflare Workers AI, through this site.*tool-model/);
    await page.locator("#ns-input").fill("Hi"); await page.locator("#ns-send").click(); await page.getByText("From Workers AI").waitFor();
    assert.equal(asked.at(-1).body.model,"@cf/zeta/tool-model"); assert.ok(asked.every(a=>a.to.startsWith("https://api.cloudflare.com/client/v4/accounts/"+id+"/ai/")&&a.token==="Bearer cfut_scripted_token"));
    assert.deepEqual(outside,[],"the browser calls no other site"); assert.deepEqual(page.errors,[]);
  }
  results.push("cloudflare: token and account ID load Workers AI models, chat uses the picked one through the relay, and a Global API Key is refused");
}

async function imports(browser) {
  const page=await open(browser,PLANNER), maker=await browser.newPage();
  const lines=["Physics 2027-01-20 11:00-12:00","Biology Mon Wed 1pm-2pm"];
  await page.locator('.navigation a[href="#import"]').click();
  await page.locator('[name="termStart"]').fill("2027-01-18"); await page.locator('[name="termEnd"]').fill("2027-02-05");
  const png=await maker.evaluate(lines=>{const c=document.createElement("canvas"); c.width=1100; c.height=240; const x=c.getContext("2d"); x.fillStyle="white"; x.fillRect(0,0,1100,240); x.fillStyle="black"; x.font="40px Arial"; lines.forEach((l,i)=>x.fillText(l,20,90+i*80)); return c.toDataURL().split(",")[1];},lines);
  await maker.setContent(lines.map(l=>`<p>${l}</p>`).join("")); const pdf=await maker.pdf();
  await maker.setContent(`<img src="data:image/png;base64,${png}" style="width:650px">`); const scan=await maker.pdf();
  const png64=Buffer.from(png,"base64");
  for(const [label,name,mimeType,buffer] of [["photo","classes.png","image/png",png64],["text PDF","classes.pdf","application/pdf",pdf],["scanned PDF","scan.pdf","application/pdf",scan]]) {
    await page.locator('[name="file"]').setInputFiles({name,mimeType,buffer}); await page.getByRole("button",{name:"Extract for review"}).click();
    await page.locator(".import-row").first().waitFor({timeout:90000});
    const rows=await page.locator(".import-row").evaluateAll(list=>list.map(r=>[...r.querySelectorAll("[data-field]")].map(x=>x.value).join("|")));
    assert.deepEqual(rows,["Physics|2027-01-20|11:00|12:00|","Biology|2027-01-18|13:00|14:00|2027-02-05","Biology|2027-01-20|13:00|14:00|2027-02-05"],label);
    results.push(`import: ${label} read into 3 correct rows`);
  }
  assert.equal((await planner(page)).items.length,0,"nothing saves before review");
  await page.locator('.import-row [data-field="title"]').first().fill("Physics Lab"); await page.getByRole("button",{name:"Save reviewed classes"}).click();
  await page.getByText("Reviewed classes saved.").waitFor(); assert.equal((await planner(page)).items.length,7); assert.ok((await item(page,"Physics Lab")).fixed);
  await page.locator('[name="file"]').setInputFiles({name:"broken.pdf",mimeType:"application/pdf",buffer:Buffer.from("not a pdf")}); await page.getByRole("button",{name:"Extract for review"}).click();
  await page.getByText(/Could not extract/).waitFor(); assert.deepEqual(page.errors,[]);
}

let browser, failed=0;
try {
  for(let i=0;i<40;i++) {try {await fetch(PLANNER); await fetch(BOARD); break;} catch {await new Promise(r=>setTimeout(r,250));}}
  browser=await chromium.launch({executablePath:process.env.CHROME_PATH||undefined,headless:true});
  const suites=Object.entries({pages,chat,models,cloudflare,import:imports}).filter(([n])=>!asked.length||asked.includes(n));
  await Promise.all(suites.map(async([name,run])=>{
    try {await run(browser); results.push(`PASS ${name}`);} catch(e) {failed++; results.push(`FAIL ${name}: ${e.stack.split("\n").slice(0,12).join("\n")}`);}
  }));
} finally {await browser?.close(); servers.forEach(s=>s.kill());}
console.log(results.join("\n")); if(failed) process.exitCode=1;
