// Calendar arithmetic uses local calendar dates and minute-of-day values.
export const dateKey = d => `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;
export const today = () => dateKey(new Date());
export function parseDate(s) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s || "")) return null;
  const [y,m,d] = s.split("-").map(Number), result = new Date(y,m-1,d,12);
  return dateKey(result) === s ? result : null;
}
export function addDays(s,n) { const d=parseDate(s); if (!d) return null; d.setDate(d.getDate()+n); return dateKey(d); }
export function minutes(s) {
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(s || "")) return null;
  const [h,m]=s.split(":").map(Number); return h*60+m;
}
export function clock(n) { return `${String(Math.floor(n/60)).padStart(2,"0")}:${String(n%60).padStart(2,"0")}`; }
export function overlap(a,b) { return a.date===b.date && minutes(a.start)<minutes(b.end) && minutes(b.start)<minutes(a.end); }
export function validInterval(x) {
  return !!parseDate(x.date) && minutes(x.start)!==null && minutes(x.end)!==null && minutes(x.start)<minutes(x.end);
}
export function clashes(item,items,exclude=[]) {
  return items.filter(x=>!exclude.includes(x.id) && validInterval(x) && overlap(item,x));
}
// The current moment as a local date and minute, so date maths can skip past time.
export const nowPoint=(d=new Date())=>({date:dateKey(d),minute:d.getHours()*60+d.getMinutes()});
// Free windows between two dates. Pass `now` to leave out time that has already passed.
export function freeWindows(items,from,to,start="08:00",end="21:00",now=null) {
  if (!parseDate(from)||!parseDate(to)||from>to||minutes(start)===null||minutes(end)===null||minutes(start)>=minutes(end)) return [];
  const result=[], limit=minutes(end);
  for(let d=now&&from<now.date?now.date:from,i=0;d<=to && i<366;d=addDays(d,1),i++) {
    let cursor=minutes(start);
    // Round up to the next five minutes, so a suggested start is never in the past.
    if(now && d===now.date) cursor=Math.max(cursor,Math.ceil(now.minute/5)*5);
    if(cursor>=limit) continue;
    const intervals=items.filter(x=>x.date===d && validInterval(x))
      .map(x=>[minutes(x.start),minutes(x.end)]).sort((a,b)=>a[0]-b[0]);
    for(const [s,e] of intervals) {
      if(e<=cursor || s>=limit) continue;
      if(s>cursor) result.push({date:d,start:clock(cursor),end:clock(s),minutes:s-cursor});
      cursor=Math.max(cursor,e); if(cursor>=limit) break;
    }
    if(cursor<limit) result.push({date:d,start:clock(cursor),end:clock(limit),minutes:limit-cursor});
  }
  return result;
}
// How long an item takes: its planned time, else the student's estimate, else null.
export const durationOf=x=>validInterval(x)?minutes(x.end)-minutes(x.start):(Number.isInteger(x.length)?x.length:null);
export const durationLabel=n=>n==null?"":[n>=60?Math.floor(n/60)+" h":"",n%60?n%60+" min":""].filter(Boolean).join(" ")||"0 min";
export function weekStart(s) { const d=parseDate(s); return addDays(s,-((d.getDay()+6)%7)); }
export function labelDate(s,options={weekday:"short",month:"short",day:"numeric"}) {
  return parseDate(s)?.toLocaleDateString(undefined,options) || s;
}
