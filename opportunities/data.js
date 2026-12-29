export async function loadBoardEvents() {
  const r=await fetch(new URL("./events.json",import.meta.url));
  if(!r.ok) throw new Error("Sample events could not be loaded.");
  return r.json();
}
const pad=n=>String(n).padStart(2,"0");
export const todayKey=(d=new Date())=>`${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`;
// Every word of the search must appear. Dates are YYYY-MM-DD, so text comparison orders them.
export function searchEvents(events,{query="",category="",from="",to="",maxCost}={}) {
  const words=query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  return events.filter(e=>{
    const text=[e.title,e.category,e.location,e.requirements,...e.courses,...e.interests].join(" ").toLowerCase();
    return (!category||e.category.toLowerCase()===category.toLowerCase())&&(!from||e.date>=from)&&(!to||e.date<=to)&&
      (maxCost===undefined||e.cost<=maxCost)&&words.every(w=>text.includes(w));
  });
}
export const CATEGORIES=["Hackathon","Competition","Workshop","Meetup"];
export const publicFields=e=>({id:e.id,title:e.title,sample:true,courses:e.courses,interests:e.interests,date:e.date,start:e.start,end:e.end,
  location:e.location,cost:e.cost,currency:e.currency,requirements:e.requirements,registrationDeadline:e.registrationDeadline,
  preparationHours:e.preparationHours,category:e.category});
