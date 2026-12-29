import {addDays,parseDate,minutes,clock} from "./scheduling.js";
const MAX_ROWS=150;
const days=["sun","mon","tue","wed","thu","fri","sat"];
function timeValue(s) {
  const m=s.trim().match(/^(\d{1,2})(?::(\d{2}))?\s*(am|pm)?$/i);
  if(!m) return "";
  let h=Number(m[1]),min=Number(m[2]||0);
  if(m[3]) {if(h<1||h>12) return ""; h=h%12+(m[3].toLowerCase()==="pm"?12:0);}
  if(h>23||min>59) return "";
  return clock(h*60+min);
}
// Extract conservatively. Unrecognized fields stay blank for student review.
export function parseClasses(text,termStart="",termEnd="") {
  const rows=[];
  for(const raw of text.split(/\r?\n/).map(x=>x.trim()).filter(Boolean).slice(0,MAX_ROWS)) {
    const iso=raw.match(/\b\d{4}-\d{2}-\d{2}\b/);
    const dayMatches=[...raw.matchAll(/\b(sun(?:day)?|mon(?:day)?|tue(?:sday)?|wed(?:nesday)?|thu(?:rsday)?|fri(?:day)?|sat(?:urday)?)\b/gi)];
    const withoutDate=iso?raw.replace(iso[0]," "):raw;
    const range=withoutDate.match(/\b(\d{1,2}(?::\d{2})?\s*(?:am|pm)?)\s*[-–—]\s*(\d{1,2}(?::\d{2})?\s*(?:am|pm)?)\b/i);
    const start=range?timeValue(range[1]):"",end=range?timeValue(range[2]):"";
    let title=raw;
    if(iso) title=title.replace(iso[0]," ");
    if(range) title=title.replace(range[0]," ");
    for(const d of dayMatches) title=title.replace(d[0]," ");
    title=title.replace(/^[\s,|:/-]+|[\s,|:/-]+$/g,"").replace(/\s+/g," ");
    if(iso && parseDate(iso[0])) rows.push({title,date:iso[0],start,end,until:""});
    else if(dayMatches.length && parseDate(termStart)) {
      for(const day of new Set(dayMatches.map(m=>days.indexOf(m[0].slice(0,3).toLowerCase())))) {
        const delta=(day-parseDate(termStart).getDay()+7)%7;
        rows.push({title,date:addDays(termStart,delta),start,end,until:termEnd||""});
      }
    } else rows.push({title,date:"",start,end,until:""});
  }
  return rows.slice(0,MAX_ROWS);
}
const vendor=new URL("./vendor/",import.meta.url);
export async function extractSchedule(file,onProgress=()=>{}) {
  if(!file||file.size>15*1024*1024) throw new Error("Choose a file up to 15 MB.");
  const pdf=file.type==="application/pdf"||/\.pdf$/i.test(file.name);
  if(!pdf&&!/^image\/(jpeg|png|webp)$/.test(file.type)) throw new Error("Choose a PDF, JPEG, PNG or WebP image.");
  let worker;
  async function recognize(image) {
    if(!worker) {
      const {default:ocr}=await import(new URL("ocr/tesseract.esm.min.js",vendor));
      worker=await ocr.createWorker("eng",1,{
        workerPath:new URL("ocr/worker.min.js",vendor).href,
        corePath:new URL("ocr/tesseract-core-lstm.wasm.js",vendor).href,
        langPath:new URL("ocr/",vendor).href.replace(/\/$/,""),
        workerBlobURL:false,cacheMethod:"none",
        logger:m=>{if(m.status==="recognizing text") onProgress(`Reading image ${Math.round(m.progress*100)}%`);}
      });
    }
    return (await worker.recognize(image)).data.text;
  }
  try {
    if(!pdf) return await recognize(file);
    const pdfjs=await import(new URL("pdf/pdf.min.mjs",vendor));
    pdfjs.GlobalWorkerOptions.workerSrc=new URL("pdf/pdf.worker.min.mjs",vendor).href;
    const loading=pdfjs.getDocument({data:new Uint8Array(await file.arrayBuffer()),
      standardFontDataUrl:new URL("pdf/standard_fonts/",vendor).href,isEvalSupported:false});
    const doc=await loading.promise;
    try {
      if(doc.numPages>12) throw new Error("Please use a PDF with at most 12 pages.");
      const pages=[];
      for(let i=1;i<=doc.numPages;i++) {
        onProgress(`Reading PDF page ${i} of ${doc.numPages}`);
        const page=await doc.getPage(i), content=await page.getTextContent();
        let text="",lastY=null;
        for(const item of content.items) {
          if(!("str" in item)) continue;
          const y=item.transform?.[5];
          if(lastY!==null && Math.abs(y-lastY)>3 && !text.endsWith("\n")) text+="\n";
          text+=item.str+(item.hasEOL?"\n":" "); lastY=y;
        }
        if(text.trim().length<12) {
          const viewport=page.getViewport({scale:1.7}), canvas=document.createElement("canvas");
          canvas.width=viewport.width; canvas.height=viewport.height;
          await page.render({canvas,canvasContext:canvas.getContext("2d"),viewport}).promise;
          text=await recognize(canvas); canvas.width=canvas.height=0;
        }
        pages.push(text);
      }
      return pages.join("\n");
    } finally {await loading.destroy();}
  } finally {if(worker) await worker.terminate();}
}
