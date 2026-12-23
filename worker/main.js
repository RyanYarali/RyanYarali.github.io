// The Worker's entry (wrangler.jsonc "main"): the site (worker/index.js) plus
// one private entrypoint. Kept apart so the tests can import index.js in Node.
import { WorkerEntrypoint } from "cloudflare:workers";
import { alertStudioLead, studioChat } from "./telegram.js";
export { default } from "./index.js";

// Only workers with a service binding to this entrypoint can call it (the
// business site's quote form, repo studio-site). It is not a web address.
export class Leads extends WorkerEntrypoint {
  // A quote request: saved, and sent to Ryan with what the sender looked at.
  async studioLead(q) {
    return alertStudioLead(this.env, q || {});
  }
  // A question put to Vega there: counted, and shown to Ryan.
  async studioChat(c) {
    return studioChat(this.env, c || {});
  }
}
