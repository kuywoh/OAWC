// The Cloudflare relay. Cloudflare's API refuses calls made straight from a web page, so this
// passes them on from the site's own address. It runs on Cloudflare Pages, and on your
// computer through tooling/serve-local.mjs. Both sites use the same copy.
//
// It knows two calls only, both to Workers AI: list the models, and chat. The token comes with
// each request, goes only to api.cloudflare.com, and is never stored or logged.
const API="https://api.cloudflare.com/client/v4/accounts/";
const PATH=/^\/cf\/([0-9a-f]{32})\/(models|chat\/completions)$/;
const MAX_BODY=2_000_000;
// Workers AI stops at 256 tokens unless told otherwise, which cuts answers short.
const MAX_TOKENS=4096;
const reply=(status,body)=>new Response(JSON.stringify(body),{status,headers:{"content-type":"application/json","cache-control":"no-store","x-shipmunk-relay":"1"}});
const fail=(status,message)=>reply(status,{error:{message}});
// Cloudflare's {errors:[{message}]} in the shape other providers use.
const explain=async r=>{const b=await r.json().catch(()=>null); return fail(r.status,b?.errors?.[0]?.message||b?.error?.message||`Cloudflare answered with error ${r.status}.`);};
export async function relay(request,fetcher=fetch) {
  const url=new URL(request.url), match=PATH.exec(url.pathname);
  if(!match) return fail(404,"The relay has no such address. Check the account ID.");
  // Only this site's own pages may use it.
  const site=request.headers.get("sec-fetch-site"), origin=request.headers.get("origin");
  if((site&&site!=="same-origin")||(origin&&origin!==url.origin)) return fail(403,"This relay only answers its own site.");
  const token=request.headers.get("authorization")||"";
  if(!/^Bearer \S+$/.test(token)) return fail(401,"A Cloudflare API token is needed.");
  const [,account,call]=match, method=call==="models"?"GET":"POST";
  if(request.method!==method) return fail(405,`Use ${method}.`);
  try {
    if(call==="models") {
      const r=await fetcher(`${API}${account}/ai/models/search?per_page=100&task=${encodeURIComponent("Text Generation")}`,{headers:{authorization:token}});
      if(!r.ok) return explain(r);
      const list=(await r.json()).result||[];
      return reply(200,{data:list.map(m=>({id:m.name,supported_parameters:(m.properties||[]).some(p=>p.property_id==="function_calling"&&String(p.value)==="true")?["tools"]:[]}))});
    }
    const text=await request.text(); if(text.length>MAX_BODY) return fail(413,"That chat is too long.");
    let body; try {body=JSON.parse(text);} catch {return fail(400,"The request isn't valid JSON.");}
    if(!String(body?.model).startsWith("@cf/")&&!String(body?.model).startsWith("@hf/")) return fail(400,"Choose a Workers AI model.");
    body.max_tokens??=MAX_TOKENS;
    // Some Workers AI models refuse an assistant message without text.
    for(const m of Array.isArray(body.messages)?body.messages:[]) m.content??="";
    const r=await fetcher(`${API}${account}/ai/v1/chat/completions`,{method:"POST",headers:{authorization:token,"content-type":"application/json"},body:JSON.stringify(body),signal:request.signal});
    if(!r.ok) return explain(r);
    return new Response(r.body,{status:r.status,headers:{"content-type":r.headers.get("content-type")||"text/event-stream","cache-control":"no-store","x-shipmunk-relay":"1"}});
  } catch {return fail(502,"The relay couldn't reach Cloudflare. Try again.");}
}
export default {
  fetch(request,env) {return new URL(request.url).pathname.startsWith("/cf/")?relay(request):env.ASSETS.fetch(request);}
};
