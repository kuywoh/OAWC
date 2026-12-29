// Refresh the published files of both sites.
//   node tooling/configure.mjs                                  after editing events.json, a manifest or a .hocon
//   node tooling/configure.mjs --board https://board.example/   to point the planner at the board's address
// It copies events.json into the board's manifest, updates the board's address in the planner,
// then runs the skill's build for both sites. It never rewrites anything else.
import {readFile,writeFile} from "node:fs/promises";
import {spawnSync} from "node:child_process";
import {fileURLToPath} from "node:url";
import path from "node:path";
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const at=(...p)=>path.join(root,...p);
const args=process.argv.slice(2), i=args.indexOf("--board"), check=args.includes("--check");
if(i>=0) {
  const url=new URL(args[i+1]);
  const local=["localhost","127.0.0.1","[::1]"].includes(url.hostname);
  if(url.protocol!=="https:"&&!local) throw new Error("Use the board's https address.");
  url.search=url.hash=""; if(!url.pathname.endsWith("/")) url.pathname+="/";
  const file=at("planner/board-url.js"), source=await readFile(file,"utf8"), old=source.match(/BOARD_URL="([^"]+)"/)[1];
  await writeFile(file,source.replace(old,url.href));
  const hocon=at("planner/shipmunk_planner.hocon");
  await writeFile(hocon,(await readFile(hocon,"utf8")).replaceAll(old+"shipmunk_opportunities",url.href+"shipmunk_opportunities"));
  const manifestFile=at("planner/agent-manifest.json"), m=JSON.parse(await readFile(manifestFile,"utf8"));
  m.allowed_peers=[url.origin]; await writeFile(manifestFile,JSON.stringify(m,null,2)+"\n");
  console.log(`The planner now uses the board at ${url.href}`);
}
if(!check) {
  const file=at("opportunities/agent-manifest.json"), m=JSON.parse(await readFile(file,"utf8"));
  m.sample_events=JSON.parse(await readFile(at("opportunities/events.json"),"utf8"));
  await writeFile(file,JSON.stringify(m,null,2)+"\n");
}
for(const [site,name] of [["opportunities","shipmunk_opportunities"],["planner","shipmunk_planner"]]) {
  const r=spawnSync(process.execPath,[at("tooling/upstream/skills/agentify-website/scripts/build_network.mjs"),at(site,name+".hocon"),
    "--manifest",at(site,"agent-manifest.json"),...(check?["--check"]:[])],{stdio:"inherit"});
  if(r.status) process.exitCode=1;
}
