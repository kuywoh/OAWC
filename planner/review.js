// The confirmation dialog for changes that cannot be undone. The page's own buttons and
// the assistant both use it, so the student always sees the same details.
import {labelDate,validInterval} from "./scheduling.js";
export const DIALOGS={
  delete_item:{title:"Delete this item?",sentence:"This removes it from your planner. You can't undo it.",confirm:"Delete item",decline:"Keep it"},
  apply_rearrangement:{title:"Apply these changes?",sentence:"Nothing changes until you confirm. Classes, exams and fixed items stay put.",confirm:"Apply changes",decline:"Keep current schedule"}
};
export const when=x=>validInterval(x)?`${labelDate(x.date)}, ${x.start} to ${x.end}`:x.deadline?`No time yet, due ${labelDate(x.deadline)}`:"No time yet";
// Words and details for one call, or {refusal} when the planner would refuse it. Changes nothing.
export function reviewContent(action,args,scheduler) {
  const base=DIALOGS[action];
  if(action==="delete_item") {
    const p=scheduler.deletePreview(args.id);
    if(!p.ok) return {refusal:p.reason};
    if(p.version!==args.expectedVersion) return {refusal:"The schedule changed since this preview. Preview the deletion again."};
    return {...base,confirm:p.parts.length?`Delete ${p.parts.length+1} items`:base.confirm,
      rows:[p.item,...p.parts].map(x=>({name:x.title,after:when(x)}))};
  }
  const p=scheduler.check(args.proposalId,args.expectedVersion);
  if(!p.ok) return {refusal:p.reason};
  const {kind,title,changes}=p.proposal, moved=changes.filter(c=>c.before).length;
  return {...base,title,proposal:p.proposal,
    ...(kind==="opportunity"?{sentence:"This adds a sample event and preparation time to your planner only. It does not register you.",confirm:"Add to my planner"}
      :{confirm:moved===1?"Move item":`Move ${moved} items`}),
    rows:changes.map(c=>c.before?{name:c.after.title,before:when(c.before),after:when(c.after)}:{name:c.after.title,after:when(c.after),added:true})};
}
const el=(tag,text,className)=>{const n=document.createElement(tag); if(text!=null) n.textContent=text; if(className) n.className=className; return n;};
export function openReview(content) {
  return new Promise(resolve=>{
    const dialog=el("dialog",null,"assistant-review"); dialog.setAttribute("aria-labelledby","assistant-review-title");
    const heading=el("h2",content.title); heading.id="assistant-review-title";
    // Start on the heading, which Enter cannot activate, so a stray Enter confirms nothing.
    heading.tabIndex=-1; heading.autofocus=true;
    const list=el("ul",null,"review-rows");
    for(const row of content.rows) {
      const li=el("li"); li.append(el("strong",row.name));
      const times=el("span",null,"review-times");
      if(row.before) times.append(el("span",row.before,"was"),el("span"," to ","sr-only"));
      times.append(el("span",(row.added?"Add: ":"")+row.after,row.before||row.added?"now":"")); li.append(times); list.append(li);
    }
    const yes=el("button",content.confirm,"primary"), no=el("button",content.decline,"assistant-decline");
    yes.type=no.type="button";
    yes.addEventListener("click",()=>dialog.close("confirm")); no.addEventListener("click",()=>dialog.close("decline"));
    const actions=el("div",null,"actions"); actions.append(yes,no);
    dialog.append(heading,el("p",content.sentence),list,actions);
    // Escape also closes the dialog, without "confirm".
    dialog.addEventListener("close",()=>{dialog.remove(); resolve(dialog.returnValue==="confirm");},{once:true});
    document.body.append(dialog); dialog.showModal();
  });
}
