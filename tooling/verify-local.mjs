import {spawn,spawnSync} from "node:child_process";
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
  const p=spawnSync(process.execPath,args,{cwd:root,encoding:"utf8",maxBuffer:15*1024*1024,timeout:180000});
  const result={label,exit:p.status??1,output:(p.stdout||"")+(p.stderr||""),error:p.error?.message};
  reports.push(result); console.log(label, "exit",result.exit); console.log(result.output);
}
try {
  await ready();
  run("Board partner check",[path.join(skill,"check_partner.mjs"),"http://127.0.0.1:8081/shipmunk_opportunities","--origin","http://localhost:8080"]);
  for(const [name,url] of [["planner","http://localhost:8080/"],["opportunities","http://127.0.0.1:8081/"]]) {
    run(name+" conformance",[path.join(upstream,"conformance/check_site.mjs"),url,"--local-site","--scripted-only",...(chrome?["--chrome",chrome]:[])]);
  }
} finally {
  for(const p of servers) p.kill();
  await mkdir(path.join(root,"tooling/reports"),{recursive:true});
  await writeFile(path.join(root,"tooling/reports/local-checks.json"),JSON.stringify(reports,null,2));
}
if(reports.some(r=>r.exit)) process.exitCode=1;
