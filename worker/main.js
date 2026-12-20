// The Worker's entry (wrangler.jsonc "main"): the site (worker/index.js) plus
// one private entrypoint. Kept apart so the tests can import index.js in Node.
import { WorkerEntrypoint } from "cloudflare:workers";
import { alertStudioLead } from "./telegram.js";
export { default } from "./index.js";

// Only workers with a service binding to this entrypoint can call it (the
// business site's quote form, repo studio-site). It is not a web address.
export class Leads extends WorkerEntrypoint {
  async studioLead(q) {
    return alertStudioLead(this.env, q || {});
  }
}
