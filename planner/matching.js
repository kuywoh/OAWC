import {freeWindows,minutes,clock,overlap,validInterval,nowPoint} from "./scheduling.js";
import {BOARD_URL} from "./board-url.js";
import {courseMatches,splitList} from "./courses.js";
export const boardBase=()=>new URL(BOARD_URL);
export async function loadPublicEvents() {
  // This fixed public file request contains no student data or search parameters.
  const response=await fetch(new URL("agent-manifest.json",boardBase()),{credentials:"omit",referrerPolicy:"no-referrer"});
  if(!response.ok) throw new Error("The sample opportunity board is unavailable.");
  const events=(await response.json()).sample_events;
  if(!Array.isArray(events)) throw new Error("Invalid opportunity feed.");
  return events.filter(e=>e.sample===true&&validInterval(e)&&Number.isFinite(e.preparationHours)&&e.preparationHours>=0);
}
export function matchEvents(events,state,now=new Date()) {
  const point=nowPoint(now), day=point.date, p=state.profile, mine=splitList(p.interests);
  return events.map(e=>{
    const course=e.courses.some(x=>courseMatches(p.course,x));
    const interests=mine.filter(c=>e.interests.some(x=>x.toLowerCase()===c));
    const event={date:e.date,start:e.start,end:e.end};
    const conflicts=state.items.filter(x=>validInterval(x)&&overlap(x,event));
    const required=Math.ceil(e.preparationHours*60);
    const windows=(e.date>=day?freeWindows(state.items,day,e.date,p.studyStart,p.studyEnd,point):[])
      .map(w=>({date:w.date,from:minutes(w.start),to:w.date===e.date?Math.min(minutes(w.end),minutes(e.start)):minutes(w.end)}))
      .filter(w=>w.to>w.from);
    let remaining=required; const preparation=[];
    for(const w of windows) {
      let cursor=w.from;
      while(remaining>0&&cursor<w.to) {
        const length=Math.min(remaining,w.to-cursor,120);
        preparation.push({date:w.date,start:clock(cursor),end:clock(cursor+length),minutes:length});
        cursor+=length; remaining-=length;
      }
      if(!remaining) break;
    }
    const expired=e.registrationDeadline<day||e.date<day||(e.date===day&&minutes(e.start)<=point.minute);
    const reasons=[];
    if(expired) reasons.push("The sample registration deadline or event has passed.");
    if(conflicts.length) reasons.push("Event clashes with "+conflicts.map(x=>x.title).join(", ")+".");
    if(remaining) reasons.push(`Preparation needs ${remaining} more free minutes before the event.`);
    const flexible=state.items.filter(x=>!x.fixed&&validInterval(x)&&x.date>=day&&x.date<=e.date)
      .map(x=>({id:x.id,title:x.title,date:x.date,start:x.start,end:x.end}));
    return {event:e,matched:course||interests.length>0,courseMatch:course,interestMatches:interests,expired,
      fits:!reasons.length,reasons,preparation,remainingMinutes:remaining,flexibleCandidates:reasons.length?flexible.slice(0,5):[]};
  }).sort((a,b)=>Number(a.expired)-Number(b.expired)||Number(b.matched)-Number(a.matched)||a.event.date.localeCompare(b.event.date));
}
