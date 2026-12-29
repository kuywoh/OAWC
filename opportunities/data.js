export async function loadBoardEvents() {
  const r=await fetch(new URL("./events.json",import.meta.url));
  if(!r.ok) throw new Error("Sample events could not be loaded.");
  return r.json();
}
export function searchEvents(events,query="",category="") {
  const q=query.trim().toLowerCase();
  return events.filter(e=>(!category||e.category===category)&&
    (!q||[e.title,e.category,e.location,...e.courses,...e.interests].join(" ").toLowerCase().includes(q)));
}
export const publicFields=e=>({id:e.id,title:e.title,sample:true,courses:e.courses,interests:e.interests,date:e.date,start:e.start,end:e.end,
  location:e.location,cost:e.cost,currency:e.currency,requirements:e.requirements,registrationDeadline:e.registrationDeadline,
  preparationHours:e.preparationHours,category:e.category});
