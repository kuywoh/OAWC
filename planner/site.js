import {scheduler} from "./app.js";
import {reviewAction} from "./review.js";
const status=document.querySelector("#assistant-status");
try {
  const {boot}=await import("./runtime/index.js");
  const base=new URL("./",import.meta.url).href;
  const {engine}=await boot("#agent-app",{originUrl:base,sandboxWorkerUrl:new URL("runtime/sandbox-worker.js",base).href});
  const fallback=engine.onActionConfirm;
  engine.onActionConfirm=async items=>{
    if(items.length===1 && items[0].origin===location.origin &&
      ["delete_item","apply_rearrangement"].includes(items[0].action))
      return reviewAction(items[0].action,items[0].arguments,scheduler);
    if(items.some(x=>["delete_item","apply_rearrangement"].includes(x.action))) return false;
    return fallback(items);
  };
  status.textContent=engine.byokKey?"Assistant ready.":"Add your own key in AI model settings to start.";
} catch(error) {
  status.textContent="Assistant unavailable. Manual planning still works.";
  console.error("Assistant startup failed",error);
}
