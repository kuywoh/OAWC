const status=document.querySelector("#assistant-status");
try {
  const {boot}=await import("./runtime/index.js");
  const base=new URL("./",import.meta.url).href;
  const {engine}=await boot("#agent-app",{originUrl:base,sandboxWorkerUrl:new URL("runtime/sandbox-worker.js",base).href});
  status.textContent=engine.byokKey?"Assistant ready.":"Add your own key in AI model settings to start.";
} catch(error) {
  status.textContent="Assistant unavailable. You can still browse events.";
  console.error("Assistant startup failed",error);
}
