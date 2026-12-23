// The numbers behind the bot's dashboard: one Telegram message with buttons
// that change the view, the site and the period in place. Each view is a
// function that returns text; telegram.js sends and edits the message.
// Visitors are counted per day (their code changes daily, see visits.js),
// so someone who comes back tomorrow counts again.

import { esc } from "./mail.js";
import { bcDay, minutes, pageName, place, sourceLabel } from "./visits.js";

export const SITE_NAMES = { a: "Both sites", b: "Business site", p: "Portfolio" };
const SITE_KEY = { b: "business", p: "portfolio" };
const ICON = { business: "🏪", portfolio: "👤" };
const VIEWS = { ov: "📊 Overview", vi: "👣 Visitors", pg: "📄 Pages", so: "🧭 Sources", pl: "📍 Places", tm: "🕐 Times", go: "🎯 Actions" };
const PERIODS = { t: "Today", y: "Yesterday", 7: "7 d", 30: "30 d", 90: "90 d", 396: "All" };

export function addDays(day, n) {
  const d = new Date(day + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

const nice = (day) => new Intl.DateTimeFormat("en-CA", { timeZone: "UTC", weekday: "short", month: "short", day: "numeric" }).format(new Date(day + "T12:00:00Z"));

// "t", "y", a number of days, or one date. Always comes with the stretch of
// the same length right before it, to compare with.
export function range(code, today = bcDay(new Date())) {
  const make = (from, to, label, days, id = String(code)) => ({ code: id, from, to, label, days, before: { from: addDays(from, -days), to: addDays(to, -days) } });
  if (code === "y") return make(addDays(today, -1), addDays(today, -1), "Yesterday", 1);
  if (/^\d{4}-\d{2}-\d{2}$/.test(code) && !Number.isNaN(Date.parse(code))) return make(code, code, nice(code), 1);
  const n = Math.max(0, Math.min(396, parseInt(code, 10) || 0));
  if (n > 1) return make(addDays(today, -(n - 1)), today, n === 396 ? "All time (13 months)" : `Last ${n} days`, n, String(n));
  return { ...make(today, today, "Today", 1), code: "t" };
}

const query = (env) => ({
  all: async (sql, ...args) => (await env.DB.prepare(sql).bind(...args).all()).results,
  one: (sql, ...args) => env.DB.prepare(sql).bind(...args).first(),
});
// Every query below filters by day and, for one site, by its name.
const where = (site) => `day BETWEEN ? AND ? AND site ${SITE_KEY[site] ? `= '${SITE_KEY[site]}'` : "!= 'bot'"}`;

export async function numbers(env, site, from, to) {
  const { all, one } = query(env);
  const [v, did, leads] = await Promise.all([
    one(
      `SELECT COUNT(*) AS visitors, COALESCE(SUM(n), 0) AS views, COALESCE(SUM(s), 0) AS seconds, COALESCE(SUM(n = 1), 0) AS single, COALESCE(SUM(phone), 0) AS phones, COALESCE(SUM(sites > 1), 0) AS both
       FROM (SELECT vid, COUNT(*) AS n, SUM(COALESCE(seconds, 0)) AS s, MAX(device = 'phone') AS phone, COUNT(DISTINCT site) AS sites FROM visits WHERE ${where(site)} GROUP BY vid)`,
      from, to,
    ),
    all(`SELECT kind, COALESCE(detail, '') AS detail, COUNT(DISTINCT vid) AS n, COUNT(*) AS times FROM events WHERE ${where(site)} GROUP BY kind, detail`, from, to),
    one(`SELECT COUNT(*) AS n FROM messages WHERE ${where(site).replace("day BETWEEN", "date(created_at, '-7 hours') BETWEEN")}`, from, to),
  ]);
  const sum = (kind, key = "n") => did.filter((r) => r.kind === kind).reduce((n, r) => n + r[key], 0);
  const taps = did.filter((r) => r.kind === "out" && (r.detail === "phone" || r.detail === "email")).reduce((n, r) => n + r.n, 0);
  return { ...v, leads: leads.n, resumes: sum("resume"), forms: sum("form"), build: sum("build"), chats: sum("chat", "times"), taps };
}

// ---------- drawing with text ----------

const BLOCKS = " ▏▎▍▌▋▊▉█";
const SPARK = "▁▂▃▄▅▆▇█";
const cut = (s, n) => ([...s].length > n ? [...s].slice(0, n - 1).join("") + "…" : s + " ".repeat(n - [...s].length));

// Rows of label, bar and number, narrow enough not to wrap on an iPhone.
export function bars(rows, { label = 15, width = 8 } = {}) {
  const max = Math.max(1, ...rows.map((r) => r.n));
  const line = (r) => {
    const eighths = Math.max(r.n ? 1 : 0, Math.round((r.n / max) * width * 8));
    const full = Math.floor(eighths / 8);
    return `${cut(r.label, label)} ${cut("█".repeat(full) + (eighths % 8 ? BLOCKS[eighths % 8] : ""), width)} ${r.n}${r.more ? ` ${r.more}` : ""}`;
  };
  return `<pre>${esc(rows.map(line).join("\n"))}</pre>`;
}

export function spark(values) {
  const max = Math.max(1, ...values);
  return values.map((v) => (v ? SPARK[Math.max(0, Math.ceil((v / max) * 8) - 1)] : "·")).join("");
}

const plural = (n, word, many = word + "s") => `${n} ${n === 1 ? word : many}`;
export const change = (a, b) => (b ? (a === b ? " (same)" : ` (${a > b ? "▲" : "▼"} ${Math.abs(Math.round(((a - b) / b) * 100))}%)`) : a ? " (new)" : "");
const clock = (iso) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Vancouver", hour: "numeric", minute: "2-digit" }).format(new Date(iso));
const share = (n, of) => (!n || !of ? "0%" : n / of < 0.01 ? "<1%" : `${Math.round((n / of) * 100)}%`);
const title = (view, site, r) => `${VIEWS[view]} · <b>${esc(r.label)}</b>\n<i>${SITE_NAMES[site]}</i>`;
const EMPTY = "\n\n🌙 No visits counted here.";

// Visitors per day, or per hour when it is one day, or per week over a long
// stretch, so the line always fits the phone.
async function trend(env, site, r) {
  const { all } = query(env);
  if (r.days === 1) {
    const rows = await all(`SELECT CAST(strftime('%H', created_at, '-7 hours') AS INTEGER) AS k, COUNT(DISTINCT vid) AS n FROM visits WHERE ${where(site)} GROUP BY k`, r.from, r.to);
    const by = Object.fromEntries(rows.map((x) => [x.k, x.n]));
    return `<code>${spark(Array.from({ length: 24 }, (_, h) => by[h] || 0))}</code>\nmidnight to midnight`;
  }
  const rows = await all(`SELECT day, COUNT(DISTINCT vid) AS n FROM visits WHERE ${where(site)} GROUP BY day`, r.from, r.to);
  const by = Object.fromEntries(rows.map((x) => [x.day, x.n]));
  let from = r.from;
  if (r.days > 100 && rows.length) from = rows.reduce((a, x) => (x.day < a ? x.day : a), r.to);
  const days = [];
  for (let d = from; d <= r.to; d = addDays(d, 1)) days.push(d);
  const step = days.length > 31 ? 7 : 1;
  const points = [];
  for (let i = days.length; i > 0; i -= step) points.unshift(days.slice(Math.max(0, i - step), i).reduce((n, d) => n + (by[d] || 0), 0));
  const best = rows.reduce((a, x) => (x.n > a.n ? x : a), { n: 0 });
  return `<code>${spark(points)}</code>\n${step > 1 ? "each bar is a week" : `${nice(days[0])} to ${nice(r.to)}`}${best.n ? ` · best ${nice(best.day)} (${best.n})` : ""}`;
}

// Where each visitor of the period first came from.
const firstSource = (site) =>
  `SELECT vid, source, MIN(created_at) AS at, SUM(COALESCE(seconds, 0)) AS s, COUNT(*) AS n FROM visits WHERE ${where(site)} GROUP BY vid`;

// ---------- views ----------

async function overview(env, site, r) {
  const { all } = query(env);
  const [s, p, line, sources, pages] = await Promise.all([
    numbers(env, site, r.from, r.to),
    numbers(env, site, r.before.from, r.before.to),
    trend(env, site, r),
    all(`SELECT source, COUNT(*) AS n FROM (${firstSource(site)}) GROUP BY source ORDER BY n DESC LIMIT 3`, r.from, r.to),
    all(`SELECT site, path, COUNT(*) AS n FROM visits WHERE ${where(site)} GROUP BY site, path ORDER BY n DESC LIMIT 3`, r.from, r.to),
  ]);
  const vs = (a, b) => (r.code === "t" ? "" : change(a, b)); // half a day can't be compared with a whole one
  const lines = [
    title("ov", site, r),
    "",
    `👥 <b>${s.visitors}</b> visitor${s.visitors === 1 ? "" : "s"}${vs(s.visitors, p.visitors)}`,
    `📄 <b>${s.views}</b> page view${s.views === 1 ? "" : "s"}${vs(s.views, p.views)}`,
    `📨 <b>${s.leads}</b> lead${s.leads === 1 ? "" : "s"}${vs(s.leads, p.leads)}`,
  ];
  if (r.code === "t") lines.push(`<i>Yesterday, whole day: ${plural(p.visitors, "visitor")}, ${plural(p.views, "view")}</i>`);
  if (!s.visitors) return lines.join("\n") + (r.code === "t" ? "" : EMPTY);
  if (site === "a") {
    const [b, f] = await Promise.all([numbers(env, "b", r.from, r.to), numbers(env, "p", r.from, r.to)]);
    lines.push("", `🏪 Business ${b.visitors} · 👤 Portfolio ${f.visitors}${s.both ? ` · ${s.both} saw both` : ""}`);
  }
  lines.push(
    "",
    line,
    "",
    `⏱ ${minutes(Math.round(s.seconds / s.visitors))} average · ${(s.views / s.visitors).toFixed(1)} pages each`,
    `📱 ${share(s.phones, s.visitors)} on phones · ${share(s.single, s.visitors)} saw one page only`,
  );
  const did = [
    s.forms && `✍️ ${plural(s.forms, "form")} started`,
    s.taps && `📞 ${plural(s.taps, "tap")} on phone or email`,
    s.build && `🧮 ${s.build} used the price builder`,
    s.resumes && `📎 ${plural(s.resumes, "résumé download")}`,
    s.chats && `✨ ${plural(s.chats, "question")} to Vega`,
  ].filter(Boolean);
  if (did.length) lines.push("", ...did);
  if (sources.length) lines.push("", "<b>Came from</b>", ...sources.map((x) => `${x.n} · ${esc(sourceLabel(x.source))}`));
  if (pages.length) lines.push("", "<b>Most viewed</b>", ...pages.map((x) => `${x.n} · ${site === "a" ? ICON[x.site] + " " : ""}${esc(pageName(x.path, x.site))}`));
  return lines.join("\n");
}

async function pagesView(env, site, r) {
  const { all } = query(env);
  const out = [title("pg", site, r)];
  for (const k of site === "a" ? ["b", "p"] : [site]) {
    const rows = await all(
      `SELECT path, COUNT(*) AS n, ROUND(AVG(seconds)) AS s, ROUND(AVG(depth)) AS d FROM visits WHERE ${where(k)} GROUP BY path ORDER BY n DESC LIMIT ${site === "a" ? 7 : 14}`,
      r.from, r.to,
    );
    if (!rows.length) continue;
    const name = (x) => pageName(x.path, SITE_KEY[k]);
    out.push("", `${ICON[SITE_KEY[k]]} <b>${SITE_NAMES[k]}</b>`, bars(rows.map((x) => ({ label: name(x), n: x.n }))));
    const read = rows.filter((x) => x.s);
    if (read.length) out.push("<b>How they're read</b>", ...read.slice(0, 6).map((x) => `${esc(name(x))}: ${minutes(x.s)}${x.d ? `, ${x.d}% of the way down` : ""}`));
  }
  if (out.length === 1) return out[0] + EMPTY;
  const enter = await all(
    `SELECT site, path, COUNT(*) AS n FROM (SELECT vid, site, path, MIN(created_at) FROM visits WHERE ${where(site)} GROUP BY vid) GROUP BY site, path ORDER BY n DESC LIMIT 4`,
    r.from, r.to,
  );
  out.push("", "<b>First page they land on</b>", ...enter.map((x) => `${x.n} · ${ICON[x.site]} ${esc(pageName(x.path, x.site))}`));
  return out.join("\n");
}

async function sourcesView(env, site, r) {
  const { all } = query(env);
  const rows = await all(
    `SELECT source, COUNT(*) AS n, ROUND(AVG(s)) AS s, SUM(vid IN (SELECT vid FROM messages WHERE vid IS NOT NULL)) AS leads, SUM(vid IN (SELECT vid FROM events WHERE kind = 'form')) AS forms
     FROM (${firstSource(site)}) GROUP BY source ORDER BY n DESC LIMIT 14`,
    r.from, r.to,
  );
  const out = [title("so", site, r)];
  if (!rows.length) return out[0] + EMPTY;
  const kinds = { credit: "Client sites", own: "Your other site", friend: "Friend links", ai: "AI answers", search: "Search", social: "Social", utm: "Campaigns", site: "Other sites", direct: "Direct", internal: "Direct" };
  const by = {};
  for (const x of rows) { const k = kinds[x.source.split(":")[0]] || "Direct"; by[k] = (by[k] || 0) + x.n; }
  out.push("", bars(Object.entries(by).sort((a, b) => b[1] - a[1]).map(([label, n]) => ({ label, n }))), "", "<b>In detail</b> (visitors, time each)");
  out.push(...rows.map((x) => `${x.n} · ${esc(sourceLabel(x.source))} · ${minutes(x.s || 0)}${x.leads ? ` · 📨 ${plural(x.leads, "lead")}` : x.forms ? ` · ✍️ ${plural(x.forms, "form")}` : ""}`));
  return out.join("\n");
}

async function placesView(env, site, r) {
  const { all } = query(env);
  const w = where(site);
  const [cities, countries, nets] = await Promise.all([
    all(`SELECT city, country, COUNT(DISTINCT vid) AS n FROM visits WHERE ${w} GROUP BY city, country ORDER BY n DESC LIMIT 12`, r.from, r.to),
    all(`SELECT country, COUNT(DISTINCT vid) AS n FROM visits WHERE ${w} GROUP BY country ORDER BY n DESC LIMIT 6`, r.from, r.to),
    all(`SELECT org, COUNT(DISTINCT vid) AS n FROM visits WHERE org IS NOT NULL AND ${w} GROUP BY org ORDER BY n DESC LIMIT 8`, r.from, r.to),
  ]);
  const out = [title("pl", site, r)];
  if (!cities.length) return out[0] + EMPTY;
  const names = new Intl.DisplayNames(["en"], { type: "region" });
  const country = (c) => { try { return c ? names.of(c) : "Unknown"; } catch { return c; } };
  out.push("", bars(cities.map((x) => ({ label: x.city || country(x.country), n: x.n }))));
  if (countries.length > 1) out.push("", "<b>Countries</b>", ...countries.map((x) => `${x.n} · ${esc(country(x.country))}`));
  if (nets.length) out.push("", "🏢 <b>Company and school networks</b>", ...nets.map((x) => `${x.n} · ${esc(x.org)}`));
  return out.join("\n");
}

async function timesView(env, site, r) {
  const { all } = query(env);
  const w = where(site);
  const [hours, days] = await Promise.all([
    all(`SELECT CAST(strftime('%H', created_at, '-7 hours') AS INTEGER) / 3 AS k, COUNT(DISTINCT vid) AS n FROM visits WHERE ${w} GROUP BY k`, r.from, r.to),
    all(`SELECT CAST(strftime('%w', day) AS INTEGER) AS k, COUNT(DISTINCT vid) AS n FROM visits WHERE ${w} GROUP BY k`, r.from, r.to),
  ]);
  const out = [title("tm", site, r)];
  if (!hours.length) return out[0] + EMPTY;
  const at = (rows, k) => (rows.find((x) => x.k === k) || { n: 0 }).n;
  const h = ["12 to 3 am", "3 to 6 am", "6 to 9 am", "9 to noon", "noon to 3 pm", "3 to 6 pm", "6 to 9 pm", "9 to midnight"].map((label, k) => ({ label, n: at(hours, k) }));
  out.push("", bars(h), "<i>B.C. time</i>");
  if (r.days > 6) {
    const d = [1, 2, 3, 4, 5, 6, 0].map((k) => ({ label: ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"][k], n: at(days, k) }));
    const best = [...d].sort((a, b) => b.n - a.n)[0], hour = [...h].sort((a, b) => b.n - a.n)[0];
    out.push("", bars(d), "", `Busiest: <b>${best.label}</b>, and <b>${hour.label}</b>`);
  }
  return out.join("\n");
}

// How far visitors get, from arriving to writing, and what else they press.
async function actionsView(env, site, r) {
  const { all, one } = query(env);
  const s = await numbers(env, site, r.from, r.to);
  const out = [title("go", site, r)];
  if (!s.visitors) return out[0] + EMPTY;
  const saw = async (k, test) => (await one(`SELECT COUNT(DISTINCT vid) AS n FROM visits WHERE ${where(k)} AND ${test}`, r.from, r.to)).n;
  for (const k of site === "a" ? ["b", "p"] : [site]) {
    const n = site === "a" ? await numbers(env, k, r.from, r.to) : s;
    if (!n.visitors) continue;
    const steps =
      k === "b"
        ? [["Visited", n.visitors], ["Saw work", await saw(k, "path LIKE '/work%'")], ["Saw prices", await saw(k, "path = '/prices'")], ["Opened contact", await saw(k, "path = '/contact'")], ["Started form", n.forms], ["Sent it", n.leads]]
        : [["Visited", n.visitors], ["Saw a project", await saw(k, "path LIKE '/projects%'")], ["Got the résumé", n.resumes], ["Started form", n.forms], ["Sent it", n.leads]];
    out.push("", `${ICON[SITE_KEY[k]]} <b>${SITE_NAMES[k]}</b>`, bars(steps.map(([label, x]) => ({ label, n: x, more: label === "Visited" ? "" : `(${share(x, n.visitors)})` })), { label: 14, width: 6 }));
  }
  const clicks = await all(`SELECT detail, COUNT(DISTINCT vid) AS n FROM events WHERE kind = 'out' AND ${where(site)} GROUP BY detail ORDER BY n DESC LIMIT 10`, r.from, r.to);
  if (clicks.length) out.push("", "<b>Pressed or left for</b>", ...clicks.map((x) => `${x.n} · ${x.detail === "phone" ? "📞 phone number" : x.detail === "email" ? "✉️ email address" : esc(x.detail || "a link")}`));
  const more = [s.build && `🧮 ${s.build} used the price builder`, s.chats && `✨ ${plural(s.chats, "question")} to Vega`].filter(Boolean);
  if (more.length) out.push("", ...more);
  return out.join("\n");
}

const PER_PAGE = 6;

// The visitors themselves, newest first: where, how, and page by page.
async function visitorsView(env, site, r, skip) {
  const { all } = query(env);
  const list = await all(`SELECT vid, MAX(created_at) AS at FROM visits WHERE ${where(site)} GROUP BY vid ORDER BY at DESC LIMIT ${PER_PAGE + 1} OFFSET ?`, r.from, r.to, skip);
  const out = [title("vi", site, r)];
  if (!list.length) return { text: out[0] + (skip ? "\n\nThat's everyone." : EMPTY), more: false };
  const DID = { resume: "📎 résumé", form: "✍️ started the form", build: "🧮 price builder", chat: "✨ asked Vega" };
  for (const { vid } of list.slice(0, PER_PAGE)) {
    const pages = await all("SELECT site, path, source, seconds, city, country, device, org, created_at FROM visits WHERE vid = ? ORDER BY created_at", vid);
    const did = await all("SELECT DISTINCT kind, detail FROM events WHERE vid = ? ORDER BY id", vid);
    const lead = await all("SELECT name FROM messages WHERE vid = ? LIMIT 1", vid);
    const f = pages[0];
    const trail = [];
    for (const x of pages) { const n = `${ICON[x.site]} ${pageName(x.path, x.site)}`; if (trail.at(-1) !== n) trail.push(n); }
    const short = trail.map((n, i) => (i && n.slice(0, 2) === trail[i - 1].slice(0, 2) ? n.replace(/^\S+ /, "") : n));
    const acts = did.map((e) => (e.kind === "out" ? (e.detail === "phone" ? "📞 phone" : e.detail === "email" ? "✉️ email" : `↗️ ${e.detail}`) : DID[e.kind])).filter(Boolean);
    const secs = pages.reduce((n, x) => n + (x.seconds || 0), 0);
    out.push(
      "",
      `<b>${esc(place(f))}</b> · ${f.device} · ${r.days > 1 ? nice(bcDay(new Date(f.created_at))).replace(/^\S+ /, "") + ", " : ""}${clock(f.created_at)}`,
      `${esc(short.slice(0, 9).join(" → "))}${short.length > 9 ? " …" : ""}${secs ? ` · ${minutes(secs)}` : ""}`,
      `from ${esc(sourceLabel(f.source))}${f.org ? ` · 🏢 ${esc(f.org)}` : ""}`,
    );
    if (acts.length) out.push(esc([...new Set(acts)].join(" · ")));
    if (lead.length) out.push(`📨 <b>Became a lead: ${esc(lead[0].name)}</b>`);
  }
  return { text: out.join("\n"), more: list.length > PER_PAGE };
}

// ---------- the message ----------

const RUN = { ov: overview, pg: pagesView, so: sourcesView, pl: placesView, tm: timesView, go: actionsView };

// `code` is what a button carries: view:site:period[:skip].
export async function dashboard(env, code = "ov:a:t") {
  const [v, s, p, k] = String(code).split(":");
  const view = VIEWS[v] ? v : "ov";
  const site = SITE_NAMES[s] ? s : "a";
  const r = range(p || "t");
  const skip = Math.max(0, parseInt(k, 10) || 0);
  let text, more = false;
  if (view === "vi") ({ text, more } = await visitorsView(env, site, r, skip));
  else text = await RUN[view](env, site, r);

  const b = (label, data, on) => ({ text: on ? `• ${label} •` : label, callback_data: "d:" + data });
  const views = Object.entries(VIEWS).map(([id, name]) => b(name, `${id}:${site}:${r.code}`, id === view));
  const rows = [views.slice(0, 2), views.slice(2, 4), views.slice(4, 7)];
  if (view === "vi" && (skip || more))
    rows.unshift([...(skip ? [b("← Newer", `vi:${site}:${r.code}:${Math.max(0, skip - PER_PAGE)}`)] : []), ...(more ? [b("Older →", `vi:${site}:${r.code}:${skip + PER_PAGE}`)] : [])]);
  rows.push(Object.entries({ a: "Both", b: "🏪 Business", p: "👤 Portfolio" }).map(([id, name]) => b(name, `${view}:${id}:${r.code}`, id === site)));
  const when = ["t", "y", "7", "30", "90", "396"].map((id) => b(PERIODS[id], `${view}:${site}:${id}`, id === r.code));
  rows.push(when.slice(0, 3), when.slice(3));
  return { text: text.length > 4000 ? text.slice(0, text.lastIndexOf("\n", 3950)) + "\n…" : text, reply_markup: { inline_keyboard: rows } };
}

// Plain words to a view: "pages last week", "where from yesterday", "portfolio this month".
export function fromWords(text) {
  const t = text.toLowerCase();
  const has = (re) => re.test(t);
  const view = has(/page/) ? "pg" : has(/source|came from|coming from|referr|google|linkedin|instagram/) ? "so" : has(/place|where|city|cities|countr/) ? "pl" : has(/when|hour|busy|busiest|time/) ? "tm" : has(/click|action|form|funnel|button/) ? "go" : has(/who|visitors|people|journey/) ? "vi" : has(/view|stat|number|traffic|visit|how many|today|yesterday|week|month|day/) ? "ov" : null;
  if (!view) return null;
  const n = /(\d{1,3}) ?d/.exec(t);
  const p = has(/yesterday/) ? "y" : n ? n[1] : has(/week/) ? "7" : has(/month/) ? "30" : has(/year|all time|ever/) ? "396" : has(/today|now/) ? "t" : view === "ov" ? "t" : "7";
  return `${view}:${has(/portfolio/) ? "p" : has(/business|studio|main site/) ? "b" : "a"}:${p}`;
}
