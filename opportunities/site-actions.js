import {loadBoardEvents,searchEvents,publicFields} from "./data.js";
export function boardActions(availability="local-only") {
  const base={availability,...(availability==="bridge"?{callerOrigins:["*"]}:{})};
  const empty={type:"object",properties:{},additionalProperties:false};
  return [
    {...base,name:"list_events",effect:"read",description:"List all published sample events.",inputSchema:empty,
      execute:async()=>({events:(await loadBoardEvents()).map(publicFields)})},
    {...base,name:"search_events",effect:"read",description:"Search published sample events by text and optional category.",
      inputSchema:{type:"object",properties:{query:{type:"string",maxLength:120},category:{type:"string",maxLength:40}},additionalProperties:false},
      execute:async a=>({events:searchEvents(await loadBoardEvents(),a.query,a.category).map(publicFields)})},
    {...base,name:"get_event",effect:"read",description:"Read a published sample event by ID.",
      inputSchema:{type:"object",properties:{id:{type:"string",maxLength:80}},required:["id"],additionalProperties:false},
      execute:async a=>{const e=(await loadBoardEvents()).find(x=>x.id===a.id);return e?{event:publicFields(e)}:{ok:false,reason:"Event not found."};}}
  ];
}
export function registerActions(actions) {boardActions().forEach(a=>actions.register(a));}
