export function reviewAction(action,args,scheduler) {
  let title, lines, confirm;
  if(action==="delete_item") {
    const p=scheduler.deletePreview(args.id);
    if(!p.ok||p.version!==args.expectedVersion) return Promise.resolve(false);
    title="Delete this item?"; confirm="Delete item";
    lines=[`${p.item.title} · ${p.item.date||"Unscheduled"} ${p.item.start||""}`];
  } else if(action==="apply_rearrangement") {
    const p=scheduler.check(args.proposalId,args.expectedVersion);
    if(!p.ok) return Promise.resolve(false);
    title="Apply schedule changes?"; confirm="Apply changes";
    const when=x=>x.date? `${x.date} ${x.start}–${x.end}`:"Unscheduled";
    lines=p.proposal.changes.map(c=>c.before?`${c.before.title}: ${when(c.before)} → ${when(c.after)}`:`Add ${c.after.title}: ${when(c.after)}`);
  } else return Promise.resolve(false);
  return new Promise(resolve=>{
    const dialog=document.querySelector("#review-dialog"); dialog.replaceChildren();
    const h=document.createElement("h2"); h.id="review-title"; h.textContent=title;
    const p=document.createElement("p"); p.textContent="Review these changes before continuing.";
    const list=document.createElement("ul");
    for(const line of lines) {const li=document.createElement("li"); li.textContent=line; list.append(li);}
    const yes=document.createElement("button"), no=document.createElement("button");
    yes.textContent=confirm; no.textContent="Keep current schedule"; no.autofocus=true;
    yes.onclick=()=>dialog.close("yes"); no.onclick=()=>dialog.close("no");
    dialog.append(h,p,list,yes,no);
    dialog.addEventListener("close",()=>resolve(dialog.returnValue==="yes"),{once:true});
    dialog.returnValue=""; dialog.showModal();
  });
}
