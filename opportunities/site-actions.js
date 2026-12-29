import {loadBoardEvents,searchEvents,publicFields,todayKey,CATEGORIES} from "./data.js";
// The page and the bridge register the same three reads. They return only what the public page shows.
export function boardActions(availability="local-only") {
  const base={availability,effect:"read",...(availability==="bridge"?{callerOrigins:["*"]}:{})};
  const about=()=>({today:todayKey(),pageLink:new URL("./",import.meta.url).href,note:"All events are samples. Registration is unavailable."});
  const date=description=>({type:"string",maxLength:10,description});
  return [
    {...base,name:"list_events",description:"List every published sample event, with today's date and the page's link.",
      inputSchema:{type:"object",properties:{},additionalProperties:false},
      execute:async()=>({...about(),events:(await loadBoardEvents()).map(publicFields)})},
    {...base,name:"search_events",description:"Search sample events by words, category, dates or highest cost. Leave out what the visitor did not ask for.",
      inputSchema:{type:"object",properties:{
        query:{type:"string",maxLength:120,description:"Words from a title, course, interest or place. Every word must match."},
        category:{type:"string",enum:CATEGORIES},from:date("First date as YYYY-MM-DD."),to:date("Last date as YYYY-MM-DD."),
        maxCost:{type:"number",minimum:0,description:"Highest cost in USD. Use 0 for free events."}},additionalProperties:false},
      execute:async a=>({...about(),events:searchEvents(await loadBoardEvents(),a).map(publicFields)})},
    {...base,name:"get_event",description:"Read one sample event by its ID from website_list_events or website_search_events.",
      inputSchema:{type:"object",properties:{id:{type:"string",maxLength:80,description:"Event ID."}},required:["id"],additionalProperties:false},
      execute:async a=>{const e=(await loadBoardEvents()).find(x=>x.id===a.id);return e?{ok:true,...about(),event:publicFields(e)}:{ok:false,reason:"Event not found."};}}
  ];
}
export function registerActions(actions) {boardActions().forEach(a=>actions.register(a));}
