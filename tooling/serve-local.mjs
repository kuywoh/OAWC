// Starts both sites on this computer, with the Cloudflare relay. Run: npm start
import http from "node:http";
import {spawn} from "node:child_process";
import {once} from "node:events";
import {Readable} from "node:stream";
import {pipeline} from "node:stream/promises";
import {fileURLToPath,pathToFileURL} from "node:url";
import path from "node:path";
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const script=path.join(root,"tooling/upstream/skills/agentify-website/scripts/serve_site.mjs");
const files=[];
async function serve(name,dir,host,port) {
  // The skill's own server sends the files, with the headers other sites need.
  const child=spawn(process.execPath,[script,path.join(root,dir),"--host","127.0.0.1","--port","0"],{stdio:["ignore","pipe","inherit"]}); files.push(child);
  let text=""; while(!/http:\/\/127\.0\.0\.1:(\d+)/.test(text)) {const [chunk]=await once(child.stdout,"data"); text+=chunk;}
  const inner=Number(/http:\/\/127\.0\.0\.1:(\d+)/.exec(text)[1]);
  const {relay}=await import(pathToFileURL(path.join(root,dir,"_worker.js")).href);
  const server=http.createServer(async(req,res)=>{
    try {
      if(!req.url.startsWith("/cf/")) {
        const up=http.request({host:"127.0.0.1",port:inner,path:req.url,method:req.method,headers:req.headers},r=>{res.writeHead(r.statusCode,r.headers); r.pipe(res);});
        up.on("error",()=>{if(!res.headersSent) res.writeHead(502); res.end();}); req.pipe(up); return;
      }
      const stop=new AbortController(); res.on("close",()=>stop.abort());
      const chunks=[]; let size=0; for await(const c of req) {size+=c.length; if(size>4_000_000) {res.writeHead(413).end(); return;} chunks.push(c);}
      const headers=new Headers(); for(const [k,v] of Object.entries(req.headers)) if(typeof v==="string") headers.set(k,v);
      const answer=await relay(new Request(`http://${req.headers.host}${req.url}`,{method:req.method,headers,body:chunks.length?Buffer.concat(chunks):undefined,signal:stop.signal}));
      res.writeHead(answer.status,Object.fromEntries(answer.headers)); if(answer.body) await pipeline(Readable.fromWeb(answer.body),res); else res.end();
    } catch {if(!res.headersSent) res.writeHead(500); res.end();}
  });
  server.listen(port,host);
  try {await once(server,"listening");} catch(e) {throw new Error(e.code==="EADDRINUSE"?`Port ${port} is in use. Close the other server first.`:e.message);}
  console.log(`${name}: http://${host}:${port}/`);
}
const stop=code=>{files.forEach(c=>c.kill()); process.exit(code);};
process.on("SIGINT",()=>stop(0)); process.on("SIGTERM",()=>stop(0));
try {
  await serve("Planner","planner","localhost",8080);
  await serve("Opportunity board","opportunities","127.0.0.1",8081);
  console.log("Open the planner in your browser. Press Ctrl+C here to stop.");
} catch(error) {console.error(error.message); stop(1);}
