// Boots the assistant beside the board. The board works without it. It has no actions that need a dialog.
const status=document.querySelector("#assistant-status"), base=new URL("./",import.meta.url).href;
try {
  const {boot}=await import("./runtime/index.js");
  const {engine}=await boot("#agent-app",{originUrl:base,sandboxWorkerUrl:new URL("runtime/sandbox-worker.js",base).href});
  // Key first, then a list of the models it can use.
  const [{mountModelPicker},{API_KEY_PROVIDERS,providerForApiKey}]=await Promise.all([import("./model-picker.js"),import("./runtime/ui.js")]);
  mountModelPicker({providers:API_KEY_PROVIDERS,providerForApiKey});
  const needsKey=!engine.mockLLM&&!engine.publisherFundedLLM&&(!engine.byokKey||engine.byokKey==="demo");
  status.textContent=needsKey?"Add your AI provider key below to start.":"Answers questions about sample events";
  const input=document.querySelector("#ns-input");
  if(input) {input.placeholder="Ask about sample events"; input.setAttribute("aria-label","Message the opportunity assistant");}
  const first=document.querySelector("#ns-msgs .ns-msg.bot");
  if(!needsKey&&first) first.textContent="Hi! Ask me about the sample hackathons, competitions, workshops and meetups on this board.";
  document.querySelector("#ns-devtoggle")?.addEventListener("click",()=>{document.querySelector("#agents-drawer").open=true;});
} catch(error) {
  status.textContent="The assistant could not load. You can still browse events.";
  console.error("Assistant startup failed",error);
}
