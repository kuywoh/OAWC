import {boardActions} from "../site-actions.js";
export function registerActions(actions) {boardActions("bridge").forEach(a=>actions.register(a));}
