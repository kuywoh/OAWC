// Boots the assistant beside the planner. Every page works without it.
import {scheduler,setPreview,store} from "./app.js";
import {DIALOGS,reviewContent,openReview} from "./review.js";
import {privateWords} from "./privacy.js";
export class AssistantMount {
  static GREETING="Hi! I can find free time, add and plan tasks, move things around, and check which sample events fit your schedule. What do you need?";
  static async start() {
    const status=document.querySelector("#assistant-status"), base=new URL("./",import.meta.url).href;
    try {
      const {boot}=await import("./runtime/index.js");
      const {engine}=await boot("#agent-app",{originUrl:base,sandboxWorkerUrl:new URL("runtime/sandbox-worker.js",base).href});
      AssistantMount.engine=engine;
      AssistantMount.defaultReview=engine.onActionConfirm; engine.onActionConfirm=AssistantMount.review;
      AssistantMount.defaultConsent=engine.onConsent; engine.onConsent=AssistantMount.consent;
      // Key first, then a list of the models it can use.
      const [{mountModelPicker},{API_KEY_PROVIDERS,providerForApiKey}]=await Promise.all([import("./model-picker.js"),import("./runtime/ui.js")]);
      mountModelPicker({providers:API_KEY_PROVIDERS,providerForApiKey});
      const needsKey=AssistantMount.needsKey(engine);
      status.textContent=needsKey?"Add your AI provider key below to start.":"Can read and change your schedule";
      const input=document.querySelector("#ns-input");
      input?.setAttribute("aria-label","Message the planner assistant");
      if(input) input.placeholder="Ask about your schedule";
      if(!needsKey) AssistantMount.greet();
      // The developer view lives in the agents drawer, so open the drawer with it.
      document.querySelector("#ns-devtoggle")?.addEventListener("click",()=>{document.querySelector("#agents-drawer").open=true;});
      return engine;
    } catch(error) {
      status.textContent="The assistant could not load. The planner still works without it.";
      console.error("Assistant startup failed",error);
      return null;
    }
  }
  static needsKey(engine) {return !engine.mockLLM&&!engine.publisherFundedLLM&&(!engine.byokKey||engine.byokKey==="demo");}
  static greet() {const first=document.querySelector("#ns-msgs .ns-msg.bot"); if(first) first.textContent=AssistantMount.GREETING;}
  // Confirm irreversible actions with this page's dialog. A partner's action with the same
  // name gets the runtime's own dialog, which names the partner.
  static async review(items) {
    const origin=new URL(document.URL).origin, own=x=>x.origin===origin&&Object.hasOwn(DIALOGS,x.action);
    if(items.length>1&&items.some(own)) throw new Error("Nothing ran. This change needs its own confirmation, so ask for it on its own.");
    let confirmed;
    if(own(items[0])) {
      const content=reviewContent(items[0].action,items[0].arguments,scheduler);
      // No dialog opens for a call the planner would refuse. The agent gets the reason.
      if(content.refusal) throw new Error(content.refusal);
      setPreview(content.proposal||null);
      try {confirmed=await openReview(content);} finally {setPreview(null);}
    } else confirmed=await AssistantMount.defaultReview(items);
    AssistantMount.keepFocusInChat();
    return confirmed;
  }
  // Ask before contacting the board's assistant, and check the request for private details.
  static async consent(info) {
    const found=privateWords(info.requestText,store.read());
    // The runtime reads this error as a failed call: nothing is sent, and no card opens.
    if(found.length) throw new Error(`Not sent. The request to ${info.peerLabel} included private details (${found.join(", ")}). Ask again with only dates and event types.`);
    // The card shows only 140 characters, so a longer request would hide part of what is sent.
    if(info.requestText.length>140) throw new Error("Not sent. Keep the request under 140 characters, so the student can read all of it.");
    const answer=AssistantMount.defaultConsent(info);
    const cards=document.querySelectorAll("#ns-msgs .ns-consent"), card=cards[cards.length-1];
    if(card) {
      // Every request gets its own card, so the student sees each one.
      card.querySelector('[data-d="always"]')?.remove();
      const title=card.querySelector(".ns-consent-title");
      card.setAttribute("role","group"); card.setAttribute("aria-label",title.textContent);
      const active=document.activeElement;
      if(!active||active===document.body||active.closest("#agent-app")) {title.tabIndex=-1; title.focus();}
    }
    const decision=await answer;
    AssistantMount.keepFocusInChat();
    return decision==="allow"?"allow":"decline";
  }
  static keepFocusInChat() {
    if(document.activeElement===document.body||document.activeElement===null) document.querySelector("#ns-input")?.focus();
  }
}
if(typeof window!=="undefined") await AssistantMount.start();
