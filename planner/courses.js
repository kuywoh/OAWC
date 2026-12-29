// Match a student's course to an event's course list. Students write the same course in
// many ways, such as "BS Computer Science", "BSCS" or "Bachelor of Science in Computer Science".
const SHORT={
  cs:"computer science",compsci:"computer science",bscs:"computer science",comsci:"computer science",
  it:"information technology",bsit:"information technology",se:"software engineering",bsse:"software engineering",
  is:"information systems",bsis:"information systems",
  business:"business","business administration":"business",bsba:"business",bba:"business",
  econ:"economics",math:"mathematics",maths:"mathematics",stat:"statistics",stats:"statistics",
  bio:"biology",chem:"chemistry",psych:"psychology",arch:"architecture",bsarch:"architecture",
  "graphic design":"design","multimedia arts":"design","fine arts":"design"
};
const DEGREE=/^(bachelor|master|associate|doctor)s?( of| in)( [a-z]+){0,3}? in |^(bachelor|master|associate)s? of (science |arts )?|^(bsc|bs|ba|ab|msc|ms|ma|bfa|phd) (in )?/;
export const splitList=s=>String(s||"").toLowerCase().split(/[,;/\n]/).map(x=>x.trim()).filter(Boolean);
export function normalizeCourse(text) {
  const plain=String(text||"").toLowerCase().replace(/\b([a-z])\.(?=[a-z]\b)/g,"$1").replace(/[.’']/g,"").replace(/[^a-z0-9&+ ]+/g," ").replace(/\s+/g," ").trim();
  const name=plain.replace(DEGREE,"").trim()||plain;
  return SHORT[name]||name;
}
// A course field can hold several names: a list, a short form in brackets, or a major.
export function courseNames(text) {
  const parts=splitList(String(text||"").replace(/[()]/g,",").replace(/\b(major(ing)? in|minor in|with a major in)\b/gi,","));
  return new Set(parts.map(normalizeCourse).filter(Boolean));
}
export const courseMatches=(mine,theirs)=>courseNames(mine).has(normalizeCourse(theirs));
