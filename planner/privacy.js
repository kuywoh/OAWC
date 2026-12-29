import {courseNames,splitList} from "./courses.js";
// Find student details in text meant for another site: the course, interests and item titles.
// Common words that are also event types are fine, such as "workshop".
const PUBLIC=new Set(["workshop","hackathon","competition","meetup","event","events","class","exam","study","task","meeting","online"]);
export function privateWords(text,state) {
  const padded=` ${normalizeSpaces(text)} `, p=state.profile;
  const candidates=[["your course",[p.course,...courseNames(p.course)]],["your interests",splitList(p.interests)],
    ["items from your schedule",state.items.filter(x=>!x.title.startsWith("Sample: ")).map(x=>x.title)]];
  return candidates.filter(([,words])=>words.some(w=>{
    const plain=normalizeSpaces(w);
    return plain.length>2&&!PUBLIC.has(plain)&&padded.includes(` ${plain} `);
  })).map(([label])=>label);
}
const normalizeSpaces=s=>String(s||"").toLowerCase().replace(/[^\p{L}\p{N}]+/gu," ").trim();
