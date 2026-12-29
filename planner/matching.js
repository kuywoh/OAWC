import {today,addDays,freeWindows,minutes,clock,overlap,validInterval} from "./scheduling.js";
// Set this to the board's HTTPS folder when deploying to separate hosts.
export const PUBLIC_BOARD_URL="";
export const boardBase=()=>{
  if(PUBLIC_BOARD_URL) return new URL(PUBLIC_BOARD_URL);
  if(["localhost","127.0.0.1"].includes(location.hostname)&&location.port==="8080")
    return new URL("http://127.0.0.1:8081/");
  return new URL("../opportunities/",import.meta.url);
};
export async function loadPublicEvents() {
  // This fixed public file request contains no student data or search parameters.
  const response=await fetch(new URL("agent-manifest.json",boardBase()),{credentials:"omit",referrerPolicy:"no-referrer"});
  if(!response.ok) throw new Error("The sample opportunity board is unavailable.");
  const events=(await response.json()).sample_events;
  if(!Array.isArray(events)) throw new Error("Invalid opportunity feed.");
  return events.filter(e=>e.sample===true&&validInterval(e)&&Number.isFinite(e.preparationHours)&&e.preparationHours>=0);
}
const words=s=>String(s||"").toLowerCase().split(",").map(x=>x.trim()).filter(Boolean);
export function matchEvents(events,state,now=new Date()) {
  const day=todayFrom(now), current=now.getHours()*60+now.getMinutes(), p=state.profile;
  return events.map(e=>{
    const course=words(p.course).some(c=>e.courses.some(x=>x.toLowerCase()===c));
    const interests=words(p.interests).filter(c=>e.interests.some(x=>x.toLowerCase()===c));
    const event={date:e.date,start:e.start,end:e.end};
    const conflicts=state.items.filter(x=>validInterval(x)&&overlap(x,event));
    const required=Math.ceil(e.preparationHours*60);
    let windows=e.date>=day?freeWindows(state.items,day,e.date,p.studyStart,p.studyEnd):[];
    windows=windows.map(w=>{
      let start=minutes(w.start),end=minutes(w.end);
      if(w.date===day) start=Math.max(start,current);
      if(w.date===e.date) end=Math.min(end,minutes(e.start));
      return {...w,startMinute:start,endMinute:end};
    }).filter(w=>w.endMinute>w.startMinute);
    let remaining=required; const preparation=[];
    for(const w of windows) {
      let cursor=w.startMinute;
      while(remaining>0&&cursor<w.endMinute) {
        const length=Math.min(remaining,w.endMinute-cursor,120);
        preparation.push({date:w.date,start:clock(cursor),end:clock(cursor+length),minutes:length});
        cursor+=length; remaining-=length;
      }
      if(!remaining) break;
    }
    const expired=e.registrationDeadline<day||e.date<day||(e.date===day&&minutes(e.start)<=current);
    const reasons=[];
    if(expired) reasons.push("The sample registration deadline or event has passed.");
    if(conflicts.length) reasons.push("Event clashes with "+conflicts.map(x=>x.title).join(", ")+".");
    if(remaining) reasons.push(`Preparation needs ${remaining} more free minutes before the event.`);
    const flexible=state.items.filter(x=>!x.fixed&&validInterval(x)&&x.date>=day&&x.date<=e.date)
      .map(x=>({id:x.id,title:x.title,date:x.date,start:x.start,end:x.end}));
    return {event:e,matched:course||interests.length>0,courseMatch:course,interestMatches:interests,
      fits:!reasons.length,reasons,preparation,remainingMinutes:remaining,flexibleCandidates:reasons.length?flexible:[]};
  }).sort((a,b)=>Number(b.matched)-Number(a.matched)||a.event.date.localeCompare(b.event.date));
}
function todayFrom(d) {return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;}
