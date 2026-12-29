// "Paste a key, load its models, pick one" for the assistant's AI model settings.
// Both sites use the same copy. It adds to the runtime's own settings form and fills in that
// form's fields, so the runtime still saves the setup. Nothing in runtime/ is edited.

// Models that can't hold a chat, by name: speech, images, search indexes and safety filters.
const NOT_CHAT=/embed|whisper|tts|speech|audio|transcri|realtime|live|image|imagen|veo|lyria|dall-e|sora|video|moderation|guard|safety|rerank|robotics|computer-use|aqa|orpheus|deep-research/i;
// Cloudflare refuses calls from web pages, so its calls go through this site's relay (_worker.js).
// Its address holds the account ID, so `router` depends on what the student enters.
const CLOUDFLARE={name:"Cloudflare Workers AI",relay:true,model:"@cf/openai/gpt-oss-120b"};
const ACCOUNT=/^[0-9a-f]{32}$/;
export const relayUrl=(origin,account)=>`${origin}/cf/${account}`;
export const relayAccount=(url,origin)=>url.startsWith(origin+"/cf/")?url.slice(origin.length+4).replace(/\/$/,""):"";
// A Global API Key opens the whole Cloudflare account, so it never belongs here.
export const isGlobalKey=key=>/^cfk_/.test(key)||(/^[0-9a-f]{37,45}$/.test(key)&&/\d/.test(key)&&/[a-f]/.test(key));
export const isCloudflareToken=key=>/^cf[ua]t_/.test(key);
const GLOBAL_KEY="That looks like a Cloudflare Global API Key, which opens your whole account. It wasn't sent or saved. Create a token with only the Workers AI permission instead.";
const bearer=key=>({Authorization:`Bearer ${key}`});
// Only what differs from a standard provider. `check` is an address that refuses a bad key,
// for a provider whose model list is public.
const RULES={
  "OpenAI":{keep:m=>/^(gpt-|o\d|chatgpt)/.test(m.id)&&!/instruct|codex|-pro|search/.test(m.id)},
  "Anthropic":{headers:key=>({"x-api-key":key,"anthropic-version":"2023-06-01","anthropic-dangerous-direct-browser-access":"true"}),query:"?limit=1000"},
  [CLOUDFLARE.name]:{keep:m=>m.supported_parameters?.includes("tools")},
  "OpenRouter":{check:"/key",keep:m=>!m.supported_parameters||m.supported_parameters.includes("tools")}
};
const bare=id=>id.replace(/^models\//,"");
export function chatModels(list,rule={}) {
  const usable=(Array.isArray(list)?list:[]).filter(m=>typeof m?.id==="string"&&m.id&&m.active!==false);
  const chat=usable.filter(m=>!NOT_CHAT.test(m.id)&&(rule.keep?rule.keep(m):true));
  // A provider that renames everything shouldn't leave the list empty.
  return [...new Set((chat.length?chat:usable).map(m=>m.id))].sort((a,b)=>bare(a).localeCompare(bare(b)));
}
export async function loadModels(provider,key,fetcher=fetch) {
  const rule=RULES[provider.name]||{}, base=provider.router.replace(/\/$/,""), headers=(rule.headers||bearer)(key);
  const get=async path=>{
    let r; try {r=await fetcher(base+path,{headers,cache:"no-store",credentials:"omit",referrerPolicy:"no-referrer"});}
    catch {throw new Error(`Couldn't reach ${provider.name}. Check your connection and the key's provider.`);}
    if(provider.relay&&!r.headers.get("x-shipmunk-relay")) throw new Error("This copy of the site runs without its Cloudflare relay. On your computer, start it with npm start.");
    if(provider.relay&&[400,401,403,404].includes(r.status)) throw new Error("Cloudflare didn't accept this token and account ID. Check both, and that the token has the Workers AI permission.");
    if([400,401,403].includes(r.status)) throw new Error(`${provider.name} didn't accept this key. Check that you copied all of it.`);
    if(r.status===429) throw new Error(`${provider.name} is limiting this key right now. Wait a minute and try again.`);
    if(!r.ok) throw new Error(`${provider.name} couldn't list its models (error ${r.status}). Try again later.`);
    return r.json().catch(()=>({}));
  };
  if(rule.check) await get(rule.check);
  const models=chatModels((await get("/models"+(rule.query||""))).data,rule);
  if(!models.length) throw new Error(`${provider.name} lists no chat models for this key.`);
  return models;
}
export const preferred=(models,wanted)=>models.find(id=>wanted.some(w=>w&&bare(w)===bare(id)))||models[0];

export function mountModelPicker({providers:known,providerForApiKey:recognize}) {
  const providers=[...known,CLOUDFLARE], origin=location.origin;
  const providerForApiKey=value=>isCloudflareToken(value)?CLOUDFLARE:recognize(value);
  const $=s=>document.querySelector("#agent-app "+s), body=$(".ns-settings-body"), key=$("#ns-key"); if(!body||!key) return;
  const router=$("#ns-router"), model=$("#ns-model"), name=$("#ns-profile-name"), profile=$("#ns-profile"), apply=$("#ns-apply");
  const box=document.createElement("div"); box.className="model-picker";
  box.innerHTML=`<label>Provider<select id="picker-provider"><option value="">Choose your key's provider</option></select></label>
    <div id="picker-cloudflare" hidden><label>Account ID<input id="picker-account" autocomplete="off" spellcheck="false" placeholder="32 letters and numbers"></label>
      <p>In Cloudflare, open Workers AI and choose Use REST API. It makes a Workers AI token and shows your account ID. Your token passes through this site on its way to Cloudflare and isn't stored there. <a href="https://dash.cloudflare.com/?to=/:account/ai/workers-ai" target="_blank" rel="noopener noreferrer">Open Workers AI</a></p></div>
    <button type="button" id="picker-load">Load models</button>
    <label>Model<select id="picker-model" disabled><option value="">Load models first</option></select></label>
    <p id="picker-status" role="status"></p>`;
  // The key comes first, then provider and models. The help for people without a key goes last.
  const keyLabel=key.closest("label"), actions=$(".ns-start-actions"), help=$(".ns-key-help");
  $("#ns-in-use").after(keyLabel); keyLabel.after(box); box.after(actions); if(help) $(".ns-settings-advanced").before(help);
  const provider=box.querySelector("#picker-provider"), list=box.querySelector("#picker-model"), load=box.querySelector("#picker-load"), status=box.querySelector("#picker-status");
  const account=box.querySelector("#picker-account"), cloudflare=box.querySelector("#picker-cloudflare");
  for(const p of providers) provider.add(new Option(p.name,p.name));
  const say=(text,bad=false)=>{status.textContent=text; status.className=bad?"warn":"";};
  const chosen=()=>providers.find(p=>p.name===provider.value);
  const showAccount=()=>{cloudflare.hidden=!chosen()?.relay;};
  const same=(a,b)=>!!a&&!!b&&a.replace(/\/$/,"")===b.replace(/\/$/,"");
  let run=0;
  const fill=(models,pick)=>{
    list.replaceChildren(...models.map(id=>new Option(bare(id),id))); list.disabled=!models.length;
    if(models.length) list.value=pick; else list.add(new Option("Load models first",""));
  };
  const setModel=id=>{model.value=id; model.dispatchEvent(new Event("input",{bubbles:true}));};
  // Show the setup the runtime's form holds now: at the start, and after a saved setup is chosen.
  const sync=()=>{
    run++; const id=relayAccount(router.value,origin), p=key.value.trim()?(id?CLOUDFLARE:known.find(p=>same(p.router,router.value))):null;
    provider.value=p?.name||""; if(id) account.value=id; showAccount();
    fill(model.value&&p?[model.value]:[],model.value); load.disabled=false; say(p?"Load models to pick another one.":"");
  };
  const useProvider=p=>{router.value=p.router; name.value=p.name; if(profile.value) profile.value=""; router.dispatchEvent(new Event("input",{bubbles:true}));};
  provider.addEventListener("change",()=>{
    run++; fill([]); load.disabled=false; say(""); showAccount(); const p=chosen(); if(!p) return;
    // Cloudflare's address is known only once the account ID is in.
    if(p.relay) {setModel(""); return;}
    useProvider(p); setModel(p.model);
  });
  key.addEventListener("input",()=>{
    // The runtime's own listener ran first and filled in a recognized provider's address.
    run++; load.disabled=false; const p=providerForApiKey(key.value.trim()); if(p) provider.value=p.name;
    showAccount(); fill([]);
    if(isGlobalKey(key.value.trim())) {say(GLOBAL_KEY,true); return;}
    if(p?.relay) {
      // The runtime doesn't know this key, so it opened its own address settings. They aren't needed.
      $(".ns-settings-advanced").open=false; $("#ns-profile-hint").textContent=""; setModel("");
      say("This is a Cloudflare token. Add your account ID, then load its models."); return;
    } say(!key.value.trim()?"":p?`This is ${/^[AEIO]/.test(p.name)?"an":"a"} ${p.name} key. Load its models next.`:"Choose which provider this key is from.");
  });
  const start=async()=>{
    const value=key.value.trim(); let p=chosen();
    if(!value) {say("Paste your API key first.",true); key.focus(); return;}
    if(!p) {say("Choose which provider this key is from.",true); provider.focus(); return;}
    if(isGlobalKey(value)) {say(GLOBAL_KEY,true); return;}
    // Never send one provider's key to another.
    const owner=providerForApiKey(value);
    if(owner&&owner!==p) {say(`This looks like a key from ${owner.name}, not ${p.name}. It wasn't sent.`,true); return;}
    if(p.relay) {
      const id=account.value.trim().toLowerCase();
      if(!ACCOUNT.test(id)) {say("Add your Cloudflare account ID. It has 32 letters and numbers.",true); account.focus(); return;}
      p={...p,router:relayUrl(origin,id)};
    }
    const mine=++run; load.disabled=true; say(`Loading ${p.name} models…`);
    try {
      const models=await loadModels(p,value); if(mine!==run) return;
      const wanted=[same(router.value,p.router)?model.value:"",p.model], pick=preferred(models,wanted);
      useProvider(p); fill(models,pick); setModel(pick); say(`${models.length} models. Pick one, then select Save and start.`); list.focus();
    } catch(error) {if(mine===run) {fill([]); say(error.message,true);}}
    finally {if(mine===run) load.disabled=false;}
  };
  load.addEventListener("click",start);
  for(const box of [key,account]) box.addEventListener("keydown",e=>{if(e.key==="Enter") {e.preventDefault(); void start();}});
  list.addEventListener("change",()=>setModel(list.value));
  account.addEventListener("input",()=>{run++; load.disabled=false; fill([]); router.value=""; say("");});
  profile.addEventListener("change",sync);
  // Before the runtime saves: never a Global API Key, and never a Cloudflare token to another address.
  apply.addEventListener("click",e=>{
    const value=key.value.trim(), cf=chosen()?.relay||isCloudflareToken(value);
    const problem=isGlobalKey(value)?GLOBAL_KEY:value&&cf&&(!relayAccount(router.value,origin)||!model.value)?"Load your Cloudflare models and pick one first.":"";
    if(problem) {e.preventDefault(); e.stopImmediatePropagation(); say(problem,true);}
  },true);
  sync();
  // The runtime names an address it doesn't know by its host, which here would be this site.
  const line=$("#ns-in-use"), host=" "+location.host+" ";
  if(relayAccount(router.value,origin)&&key.value) line.textContent=line.textContent.replace(host," Cloudflare Workers AI, through this site ");
}
