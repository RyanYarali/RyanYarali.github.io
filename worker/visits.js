// Page views on both of Ryan's sites (this portfolio, and the business site
// ryanyarali.com, whose worker passes its beacons on), counted for the
// Telegram bot. assets/js/hit.js sends one
// beacon per page, a second with the time spent and how far down the visitor
// got when the page is left, and one for each thing worth knowing about (a
// résumé download, a link followed off the site, the contact form started).
// Nothing is stored that could identify someone: vid is a salted hash of IP
// and browser that changes every day.

export const CLIENT_SITES = {
  nooklook: "Nooklook",
  doorlook: "Doorlook",
  vancobab: "Vanco Bab",
  termeh: "Termeh",
  preview: "a client demo",
};

// Hosts of client sites, for visitors whose link lost its ?ref=.
const CLIENT_HOSTS = {
  "nooklook.ca": "nooklook",
  "doorlook.ca": "doorlook",
  "vancobab.ca": "vancobab",
  "termehbc.ca": "termeh",
};

const SEARCH = { google: "Google", bing: "Bing", duckduckgo: "DuckDuckGo", yahoo: "Yahoo", ecosia: "Ecosia", brave: "Brave Search" };
const SOCIAL = {
  "linkedin.com": "LinkedIn",
  "lnkd.in": "LinkedIn",
  "github.com": "GitHub",
  "instagram.com": "Instagram",
  "l.instagram.com": "Instagram",
  "facebook.com": "Facebook",
  "l.facebook.com": "Facebook",
  "lm.facebook.com": "Facebook",
  "m.facebook.com": "Facebook",
  "youtube.com": "YouTube",
  "tiktok.com": "TikTok",
  "web.whatsapp.com": "WhatsApp",
  "t.co": "X",
  "x.com": "X",
  "reddit.com": "Reddit",
  "t.me": "Telegram",
  "web.telegram.org": "Telegram",
};
const AI = {
  "chatgpt.com": "ChatGPT",
  "chat.openai.com": "ChatGPT",
  "perplexity.ai": "Perplexity",
  "claude.ai": "Claude",
  "gemini.google.com": "Gemini",
  "copilot.microsoft.com": "Copilot",
};

const BOT = /bot|crawl|spider|slurp|preview|lighthouse|headless|pagespeed|monitor|curl|wget|python|node-fetch/i;
export const isBot = (ua) => !ua || BOT.test(ua);

// The network a visit came over is only interesting when it is a company or
// a school. Internet providers, phone carriers, clouds, VPNs and relays are
// everyone and no one, so they are left out.
const COMMON_NETWORK =
  /telus|shaw|rogers|\bbell\b|\bbce\b|videotron|cogeco|freedom|eastlink|sasktel|teksavvy|novus|comcast|verizon|at&t|at ?and ?t|t-mobile|charter|spectrum|\bcox\b|centurylink|lumen|frontier|sprint|vodafone|orange|telekom|telecom|telefonica|virgin|\bsky\b|\bbt\b|starlink|spacex|mobile|wireless|cellular|broadband|cable|communication|internet|network|\bisp\b|\bdsl\b|fib(er|re)|hosting|datacenter|data center|cloud|google|amazon|microsoft|apple|akamai|fastly|digitalocean|\bovh\b|hetzner|linode|oracle|\bvpn\b|proxy|m247|datacamp|relay|irancell|\bmci\b|mokhaberat|\btci\b|rightel|shatel|pars online|proton|hostroyale|zscaler/i;
export const company = (org) => (org && !COMMON_NETWORK.test(org) ? String(org) : null);

// Networks that only have servers on them: whatever comes from there is a
// robot, however much its browser name looks like a person's. Not here:
// Cloudflare, Akamai and Fastly (iPhones on Private Relay use them) and VPNs.
const SERVERS = /amazon|\baws\b|microsoft|google(?! fiber)|digitalocean|\bovh\b|hetzner|linode|oracle|alibaba|tencent|huawei cloud|contabo|scaleway|vultr|choopa|leaseweb|facebook|meta platforms|dataprovider|censys|palo alto|threatoff/i;

export const EVENTS = { resume: "résumé download", out: "link out", form: "form started", build: "price builder used" };

// Ryan's own sites, by the address their pages are on.
export const OWN = { "portfolio.ryanyarali.com": "portfolio", "ryanyarali.com": "business" };

const clip = (v, n) => String(v || "").replace(/[\u0000-\u001f\u007f]+/g, " ").trim().slice(0, n);

// Where a visit came from, as "kind:detail": credit, friend, ai, search,
// social, utm, site, internal or direct.
export function sourceOf({ query = "", referrer = "" }, selfHost) {
  const q = new URLSearchParams(query);
  if (q.get("ref")) {
    const ref = clip(q.get("ref"), 40).toLowerCase().replace(/^www\./, "").replace(/[^\w.-]/g, "");
    return "credit:" + (CLIENT_HOSTS[ref] || ref);
  }
  if (q.get("friend")) return "friend:" + clip(q.get("friend").replace(/[-_+]+/g, " "), 60);
  if (q.get("utm_source")) {
    const utm = clip(q.get("utm_source"), 40).toLowerCase();
    if (AI[utm]) return "ai:" + AI[utm];
    if (utm === "ig" || SOCIAL[utm + ".com"]) return "social:" + (SOCIAL[utm + ".com"] || "Instagram");
    return "utm:" + utm;
  }
  let host = "";
  try {
    host = new URL(referrer).hostname.replace(/^www\./, "");
  } catch {
    return "direct";
  }
  if (!host) return "direct";
  if (host === selfHost.replace(/^www\./, "")) return "internal";
  if (OWN[host]) return "own:" + OWN[host];
  if (CLIENT_HOSTS[host]) return "credit:" + CLIENT_HOSTS[host];
  if (AI[host]) return "ai:" + AI[host];
  if (SOCIAL[host]) return "social:" + SOCIAL[host];
  const engine = Object.keys(SEARCH).find((e) => host === e + ".com" || host.startsWith(e + ".") || host.includes("." + e + "."));
  if (engine) return "search:" + SEARCH[engine];
  return "site:" + clip(host, 60);
}

// The source, said in words.
export function sourceLabel(source) {
  const [kind, ...rest] = String(source || "direct").split(":");
  const detail = rest.join(":");
  switch (kind) {
    case "credit":
      return `credit tag on ${CLIENT_SITES[detail] || detail}`;
    case "own":
      return detail === "business" ? "your business site" : "your portfolio";
    case "friend":
      return `friend link from ${detail}`;
    case "ai":
      return `${detail} (AI answer)`;
    case "search":
    case "social":
      return detail;
    case "utm":
      return `campaign: ${detail}`;
    case "site":
      return detail;
    default:
      return "direct / typed in";
  }
}

// The B.C. calendar day, YYYY-MM-DD.
export function bcDay(date) {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", { timeZone: "America/Vancouver", year: "numeric", month: "2-digit", day: "2-digit" })
      .formatToParts(date)
      .map((x) => [x.type, x.value]),
  );
  return `${p.year}-${p.month}-${p.day}`;
}

export async function visitorId(env, request, day) {
  const ip = request.headers.get("CF-Connecting-IP") || "";
  const ua = request.headers.get("User-Agent") || "";
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${env.HASH_SALT || "ryanyarali.com"}|${day}|${ip}|${ua}`));
  return [...new Uint8Array(buf)].slice(0, 10).map((b) => b.toString(16).padStart(2, "0")).join("");
}

// POST /api/hit. Returns what happened, so the caller can raise a live
// alert: { kind: "view", ...visit }, { kind: "time", vid } or
// { kind: "event", vid, event, detail, path }. Null when nothing counted.
export async function recordHit(env, request, url, site = "portfolio") {
  const ua = request.headers.get("User-Agent") || "";
  if (isBot(ua)) return null;
  const raw = await request.text();
  if (raw.length > 2000) return null;
  let body;
  try {
    body = JSON.parse(raw);
  } catch {
    return null;
  }
  const id = clip(body.id, 40);
  if (!/^[\w-]{8,40}$/.test(id)) return null;
  const now = new Date();
  const day = bcDay(now);
  const vid = await visitorId(env, request, day);

  // The second beacon: time on the page and how far down it they got. Only
  // the same visitor can set it.
  if (body.s != null) {
    const seconds = Math.max(0, Math.min(3600, Math.round(Number(body.s) || 0)));
    const depth = body.d == null ? null : Math.max(0, Math.min(100, Math.round(Number(body.d) || 0)));
    await env.DB.prepare("UPDATE visits SET seconds = ?, depth = MAX(COALESCE(depth, 0), COALESCE(?, depth, 0)) WHERE id = ? AND vid = ?")
      .bind(seconds, depth, id, vid)
      .run();
    return { kind: "time", vid };
  }

  // Something the visitor did on a page they are known to be on.
  if (body.e != null) {
    const event = String(body.e);
    if (!EVENTS[event]) return null;
    const page = await env.DB.prepare("SELECT path FROM visits WHERE id = ? AND vid = ?").bind(id, vid).first();
    if (!page) return null;
    const detail = clip(body.d, 80).toLowerCase() || null;
    // One of each per page view is enough (a second click on the same link
    // says nothing new), and it keeps anyone from flooding the table.
    const dup = await env.DB.prepare("SELECT COUNT(*) AS n FROM events WHERE vid = ? AND kind = ? AND path = ? AND COALESCE(detail, '') = COALESCE(?, '')")
      .bind(vid, event, page.path, detail)
      .first();
    if (dup && dup.n) return null;
    await env.DB.prepare("INSERT INTO events (day, vid, kind, detail, path, site) VALUES (?, ?, ?, ?, ?, ?)").bind(day, vid, event, detail, page.path, site).run();
    return { kind: "event", vid, event, detail, path: page.path, site };
  }

  const cf = request.cf || {};
  if (SERVERS.test(cf.asOrganization || "")) return null;
  const visit = {
    id,
    day,
    vid,
    site,
    path: cleanPath(clip(body.path, 200), site),
    source: sourceOf({ query: clip(body.q, 300), referrer: clip(body.r, 300) }, site === "business" ? "ryanyarali.com" : url.hostname),
    country: clip(cf.country, 2) || null,
    city: clip(cf.city, 60) || null,
    device: /Mobi|Android|iPhone|iPad/i.test(ua) ? "phone" : "computer",
    org: company(clip(cf.asOrganization, 80)),
  };
  // A page reached from another page of this site keeps the source the
  // visitor arrived with.
  if (visit.source === "internal") {
    const first = await env.DB.prepare("SELECT source FROM visits WHERE vid = ? AND site = ? AND source != 'internal' ORDER BY created_at LIMIT 1")
      .bind(vid, site)
      .first();
    visit.source = first ? first.source : "direct";
  }
  const seen = await env.DB.prepare("SELECT COUNT(*) AS n FROM visits WHERE vid = ?").bind(vid).first();
  await env.DB.prepare(
    "INSERT OR IGNORE INTO visits (id, day, vid, path, source, country, city, device, org, site) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
  )
    .bind(visit.id, visit.day, visit.vid, visit.path, visit.source, visit.country, visit.city, visit.device, visit.org, visit.site)
    .run();
  return { kind: "view", ...visit, firstToday: !seen || seen.n === 0 };
}

const PAGE_NAMES = {
  "/": "Home",
  "/services.html": "Services (moved)",
  "/projects.html": "Projects",
  "/about.html": "About",
  "/privacy.html": "Privacy",
  "/resume.html": "Résumé",
  "/projects/termeh.html": "Termeh",
  "/projects/nooklook.html": "Nooklook",
  "/projects/doorlook.html": "Doorlook",
  "/projects/vancobab.html": "Vanco Bab",
  "/projects/taskmate.html": "TaskMate",
  "/projects/foodroutes.html": "FoodRoutes",
  "/projects/hackertycoon.html": "Hacker Tycoon",
  "/projects/this-site.html": "How this site is built",
};
const BUSINESS_PAGES = {
  "/": "Home",
  "/services": "Services",
  "/prices": "Prices",
  "/work": "My work",
  "/work/termeh": "Termeh story",
  "/work/vancobab": "Vancobab story",
  "/work/doorlook": "Doorlook story",
  "/work/nooklook": "Nooklook story",
  "/contact": "Get a quote",
  "/privacy": "Privacy",
  "/terms": "Terms",
};
export const pageName = (path, site = "portfolio") => (site === "business" ? BUSINESS_PAGES : PAGE_NAMES)[path] || path;

// The business site answers with and without .html; one name for each page.
function cleanPath(path, site) {
  if (site !== "business") return path === "/index.html" ? "/" : path || "/";
  return path.replace(/\/index\.html$/, "/").replace(/\.html$/, "").replace(/(.)\/$/, "$1") || "/";
}

export const place = (v) => [v.city, v.country].filter(Boolean).join(", ") || "somewhere";

// What one visitor did today: where they came from, the pages, the time.
export async function journey(env, vid) {
  if (!vid) return null;
  const { results } = await env.DB.prepare("SELECT site, path, source, seconds, city, country, device, org FROM visits WHERE vid = ? ORDER BY created_at")
    .bind(vid)
    .all();
  if (!results.length) return null;
  const pages = [];
  const both = new Set(results.map((r) => r.site)).size > 1;
  for (const r of results) {
    const name = (both && r.site === "portfolio" ? "Portfolio: " : "") + pageName(r.path, r.site);
    if (pages[pages.length - 1] !== name) pages.push(name);
  }
  const seconds = results.reduce((n, r) => n + (r.seconds || 0), 0);
  const did = await env.DB.prepare("SELECT kind, detail FROM events WHERE vid = ? ORDER BY id").bind(vid).all();
  return {
    source: results[0].source,
    site: results[0].site,
    both,
    pages,
    distinct: new Set(pages).size,
    seconds,
    where: place(results[0]),
    device: results[0].device,
    org: (results.find((r) => r.org) || {}).org || null,
    resume: did.results.some((e) => e.kind === "resume"),
    out: [...new Set(did.results.filter((e) => e.kind === "out" && e.detail).map((e) => e.detail))],
  };
}

export const minutes = (s) => (s < 60 ? `${s}s` : `${Math.round(s / 60)} min`);

// Visitors seen in the last five minutes, with the page they're on.
export async function now(env) {
  const { results } = await env.DB.prepare(
    `SELECT vid, site, path, source, city, country, device, org FROM visits v
     WHERE created_at > strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-5 minutes') AND site != 'bot'
       AND created_at = (SELECT MAX(created_at) FROM visits WHERE vid = v.vid)
     ORDER BY created_at DESC LIMIT 10`,
  ).all();
  return results;
}
