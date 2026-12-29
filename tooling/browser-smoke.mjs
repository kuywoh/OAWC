import {chromium} from "./browser-test/node_modules/playwright/index.mjs";
import {spawn} from "node:child_process";
import {fileURLToPath} from "node:url";
import path from "node:path";
import assert from "node:assert/strict";
import {existsSync} from "node:fs";
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const server=path.join(root,"tooling/upstream/skills/agentify-website/scripts/serve_site.mjs");
const servers=[
  spawn(process.execPath,[server,path.join(root,"planner"),"--host","localhost","--port","8080"],{stdio:"ignore"}),
  spawn(process.execPath,[server,path.join(root,"opportunities"),"--host","127.0.0.1","--port","8081"],{stdio:"ignore"})
];
const pause=ms=>new Promise(r=>setTimeout(r,ms));
let browser;
try {
  for(let i=0;i<40;i++) {
    try {await fetch("http://localhost:8080/");await fetch("http://127.0.0.1:8081/");break;} catch {await pause(250);}
  }
  const cached=path.join(root,"tooling/browser-cache/chromium-1260/chrome-win64/chrome.exe");
  const executable=process.env.CHROME_PATH||(existsSync(cached)?cached:chromium.executablePath());
  browser=await chromium.launch({executablePath:executable,headless:true});
  const page=await browser.newPage({viewport:{width:390,height:844}});
  const errors=[]; page.on("pageerror",e=>errors.push(e.message));
  await page.goto("http://localhost:8080/");
  await page.locator("#dashboard h1").waitFor();
  await page.locator('a[href="#profile"]').click();
  await page.locator('[name="course"]').fill("Computer Science");
  await page.locator('[name="interests"]').fill("coding");
  await page.getByRole("button",{name:"Save profile"}).click();
  await page.locator('.navigation a[href="#tasks"]').click();
  await page.locator('[name="title"]').fill("Calculus");
  await page.locator('[name="type"]').selectOption("class");
  await page.locator('#entry-form [name="date"]').fill("2027-01-04");
  await page.locator('[name="start"]').fill("09:00");
  await page.locator('[name="end"]').fill("10:00");
  await page.getByRole("button",{name:"Add item"}).click();
  await page.locator('a[href="#calendar"]').click();
  await page.getByRole("button",{name:"Month",exact:true}).click();
  assert.equal(await page.locator(".calendar-cell").count(),42);
  await page.locator('.navigation a[href="#opportunities"]').click();
  await page.getByText("Campus Build Weekend",{exact:true}).first().waitFor();
  await page.locator('a[href="#assistant"]').click();
  await page.locator("#assistant-status").filter({hasText:/key|ready/i}).waitFor({timeout:30000});
  await page.locator('a[href="#import"]').click();
  const png=await page.evaluate(()=>{
    const c=document.createElement("canvas");c.width=1100;c.height=150;
    const ctx=c.getContext("2d");ctx.fillStyle="white";ctx.fillRect(0,0,c.width,c.height);
    ctx.fillStyle="black";ctx.font="40px Arial";ctx.fillText("Physics 2027-01-06 11:00-12:00",20,90);
    return c.toDataURL("image/png").split(",")[1];
  });
  await page.locator('[name="file"]').setInputFiles({name:"classes.png",mimeType:"image/png",buffer:Buffer.from(png,"base64")});
  await page.getByRole("button",{name:"Extract for review"}).click();
  await page.locator(".import-row").first().waitFor({timeout:90000});
  assert.ok((await page.locator("#extracted-text").inputValue()).length>5);
  console.log("PASS mobile planner, profile, calendar, board matching, runtime boot and local image OCR");
  const pdfPage=await browser.newPage();
  await pdfPage.setContent("<p>Biology 2027-01-07 13:00-14:00</p>");
  const pdf=await pdfPage.pdf();
  await page.locator('[name="file"]').setInputFiles({name:"classes.pdf",mimeType:"application/pdf",buffer:pdf});
  await page.getByRole("button",{name:"Extract for review"}).click();
  await page.locator(".import-row").first().waitFor({timeout:30000});
  assert.match(await page.locator("#extracted-text").inputValue(),/Biology/);
  await page.locator('.import-row [data-field="title"]').fill("Biology Lab");
  await page.getByRole("button",{name:"Save reviewed classes"}).click();
  await page.getByText("Reviewed classes saved.").waitFor();
  await pdfPage.setContent(`<img src="data:image/png;base64,${png}" style="width:650px">`);
  const scanned=await pdfPage.pdf();
  await page.locator('[name="file"]').setInputFiles({name:"scan.pdf",mimeType:"application/pdf",buffer:scanned});
  await page.getByRole("button",{name:"Extract for review"}).click();
  await page.locator(".import-row").first().waitFor({timeout:90000});
  assert.match(await page.locator("#extracted-text").inputValue(),/Physics/i);
  await page.goto("http://127.0.0.1:8081/");
  await page.getByText("Campus Build Weekend",{exact:true}).waitFor();
  await page.locator("#category").selectOption("Workshop");
  assert.equal(await page.locator(".event-card").count(),2);
  assert.deepEqual(errors,[]);
  console.log("PASS text PDF extraction, reviewed save and board filters");
} finally {
  await browser?.close();
  for(const p of servers) p.kill();
}
