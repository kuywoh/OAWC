import {spawn} from "node:child_process";
import {fileURLToPath} from "node:url";
import path from "node:path";
import {writeFile,mkdir} from "node:fs/promises";
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const upstream=path.join(root,"tooling/upstream");
const skill=path.join(upstream,"skills/agentify-website/scripts");
const chrome=process.argv[2];
const servers=[
  spawn(process.execPath,[path.join(skill,"serve_site.mjs"),path.join(root,"planner"),"--host","localhost","--port","8080"],{stdio:"ignore"}),
  spawn(process.execPath,[path.join(skill,"serve_site.mjs"),path.join(root,"opportunities"),"--host","127.0.0.1","--port","8081"],{stdio:"ignore"})
];
const reports=[];
async function ready() {
  for(let i=0;i<40;i++) {
    try {await fetch("http://localhost:8080/");await fetch("http://127.0.0.1:8081/");return;} catch {}
    await new Promise(r=>setTimeout(r,250));
  }
  throw new Error("Local servers did not start.");
}
function run(label,args) {
  return new Promise(resolve=>{
    const p=spawn(process.execPath,args,{cwd:root,timeout:180000}); let output="";
    p.stdout.on("data",d=>output+=d); p.stderr.on("data",d=>output+=d);
    p.on("close",code=>{reports.push({label,exit:code??1,output}); console.log(label,"exit",code??1); console.log(output); resolve();});
  });
}
try {
  await ready();
  const checks=[run("Board partner check",[path.join(skill,"check_partner.mjs"),"http://127.0.0.1:8081/shipmunk_opportunities","--origin","http://localhost:8080"])];
  for(const [name,url] of [["planner","http://localhost:8080/"],["opportunities","http://127.0.0.1:8081/"]]) {
    checks.push(run(name+" conformance",[path.join(upstream,"conformance/check_site.mjs"),url,"--local-site","--scripted-only",...(chrome?["--chrome",chrome]:[])]));
  }
  await Promise.all(checks);
} finally {
  for(const p of servers) p.kill();
  await mkdir(path.join(root,"tooling/reports"),{recursive:true});
  await writeFile(path.join(root,"tooling/reports/local-checks.json"),JSON.stringify(reports,null,2));
}
if(reports.some(r=>r.exit)) process.exitCode=1;
