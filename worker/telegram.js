// Vega, Ryan's Telegram bot, for both of his sites: the portfolio and the
// business site (ryanyarali.com). It
//   - texts him every message and quote request, with where the sender came
//     from and what they looked at, and tracks each one until won or lost
//   - emails his answer when he replies to a lead
//   - shows the numbers on a dashboard he taps through (dashboard.js)
//   - pings him when something is worth knowing (he picks what in /alerts)
//   - watches his clients' sites every five minutes
//   - sums up every morning at 9, every Monday and every first of the month
//
// It only ever talks to TELEGRAM_CHAT_ID, and only accepts webhook calls
// that carry TELEGRAM_WEBHOOK_SECRET.

import { TOPICS, ADDONS, REFERRAL, money } from "./catalog.js";
import { esc, frame, send, firstName } from "./mail.js";
import { bcDay, journey, minutes, now, pageName, place, sourceLabel, visitorId } from "./visits.js";
import { addDays, change, dashboard, fromWords, numbers, range, spark } from "./dashboard.js";

export async function tg(env, method, payload) {
  if (!env.TELEGRAM_BOT_TOKEN) return null;
  try {
    const res = await fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/${method}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const out = await res.json().catch(() => ({}));
    if (!out.ok) {
      if (!String(out.description || "").includes("not modified")) console.error(`[telegram] ${method}: ${out.description || res.status}`);
      return null;
    }
    return out.result ?? true;
  } catch (e) {
    console.error(`[telegram] ${method} failed`, e);
    return null;
  }
}

const say = (env, text, extra = {}) =>
  tg(env, "sendMessage", { chat_id: env.TELEGRAM_CHAT_ID, text, parse_mode: "HTML", disable_web_page_preview: true, ...extra });

export const ready = (env) => Boolean(env.TELEGRAM_BOT_TOKEN && env.TELEGRAM_CHAT_ID);

async function setting(env, key, fallback) {
  const r = await env.DB.prepare("SELECT value FROM settings WHERE key = ?").bind(key).first();
  return r ? r.value : fallback;
}

const setSetting = (env, key, value) =>
  env.DB.prepare("INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").bind(key, value).run();

// ==================== Leads ====================

const STATUS = {
  new: "🆕 New",
  replied: "✉️ Replied",
  call: "📞 Call booked",
  won: "✅ Won",
  lost: "❌ Not a fit",
};

function buttons(m) {
  const { id, status } = m;
  const b = (text, data) => ({ text, callback_data: data });
  const first = [b(status === "call" ? "📞 Call booked ✓" : "📞 Call booked", `st:${id}:call`)];
  // A phone-only quote request can't be answered by email.
  if (m.email) first.unshift(b("✉️ Reply", `rp:${id}`));
  else first.unshift(b(status === "replied" ? "💬 Answered ✓" : "💬 Answered", `st:${id}:replied`));
  return { inline_keyboard: [first, [b(status === "won" ? "✅ Won ✓" : "✅ Won", `st:${id}:won`), b(status === "lost" ? "❌ Not a fit ✓" : "❌ Not a fit", `st:${id}:lost`)]] };
}

const about = (m) => (m.site === "business" ? [m.biz, m.need && m.need !== "Not sure yet" ? m.need : ""].filter(Boolean).join(", ") || "Quote request" : TOPICS[m.topic]?.label || m.topic);

// What the person who sent a lead gets: the offer on ryanyarali.com/terms.
const THANKS = "20% off their next project, once this client pays the deposit";

// A friend's name, checked against past leads: is it someone who paid?
async function referrer(env, ref) {
  if (!ref) return null;
  const r = await env.DB.prepare(
    `SELECT
       (SELECT COUNT(*) FROM messages WHERE lower(name) = lower(?) AND status = 'won') AS client,
       (SELECT COUNT(*) FROM messages WHERE lower(ref) = lower(?)) AS sent`,
  )
    .bind(ref, ref)
    .first();
  return { client: r.client > 0, sent: r.sent };
}

// The text of a lead's alert. `ctx` is what was known when it came in.
export function leadText(m, ctx) {
  const lines = [
    m.site === "business" ? "📨 <b>New quote request</b> · 🏪 business site" : `📨 <b>New lead · ${esc(about(m))}</b> · 👤 portfolio`,
    `<b>${esc(m.name)}</b> · ${esc(m.email || m.phone)}`,
  ];
  if (m.site === "business") lines.push(`🧾 ${esc(about(m))}`);
  if (m.estimate) {
    const addons = (m.addons || []).map((id) => ADDONS[id].label);
    lines.push(
      `💰 from ${money(m.estimate.total)}${m.estimate.monthly ? ` + ${money(m.estimate.monthly)}/mo` : ""}${m.ref ? ` (after ${REFERRAL.percent}% referral)` : ""}${addons.length ? ` · ${esc(addons.join(", "))}` : ""}`,
    );
  }
  if (m.ref) {
    const r = ctx.referrer;
    const note = r && r.client ? "✓ a past client" : "not a client I know of yet";
    lines.push(`🤝 Referred by <b>${esc(m.ref)}</b> (${note}${r && r.sent > 1 ? `, ${r.sent} referrals so far` : ""}). ${esc(m.ref)} gets ${THANKS}.`);
  }
  if (ctx.journey) {
    const j = ctx.journey;
    lines.push(`🧭 From ${esc(sourceLabel(j.source))} · ${esc(j.where)} · ${j.device}`);
    lines.push(`👀 Viewed ${esc(j.pages.slice(0, 8).join(" → "))}${j.seconds ? ` · ${minutes(j.seconds)} on the site` : ""}`);
    if (j.org) lines.push(`🏢 Network: ${esc(j.org)}`);
    if (j.resume) lines.push("📄 Downloaded your résumé");
  }
  lines.push("", m.message ? `💬 ${esc(m.message.slice(0, 1500))}${m.message.length > 1500 ? "…" : ""}` : "<i>(no message)</i>", "", `Status: ${STATUS[m.status || "new"]}`);
  return lines.join("\n");
}

// Sends the alert for a new lead. Returns whether Telegram took it.
export async function alertLead(env, m, id) {
  if (!ready(env)) return false;
  const ctx = { journey: await journey(env, m.vid).catch(() => null), referrer: await referrer(env, m.ref).catch(() => null) };
  if (id != null) await env.DB.prepare("UPDATE messages SET context = ? WHERE id = ?").bind(JSON.stringify(ctx), id).run();
  const sent = await say(env, leadText({ ...m, status: "new" }, ctx), id != null ? { reply_markup: buttons({ ...m, id, status: "new" }) } : {});
  if (sent && id != null) await env.DB.prepare("INSERT OR REPLACE INTO tg_links (tg_message_id, message_id) VALUES (?, ?)").bind(sent.message_id, id).run();
  return Boolean(sent);
}

async function loadLead(env, id) {
  const r = await env.DB.prepare("SELECT * FROM messages WHERE id = ?").bind(id).first();
  if (!r) return null;
  return { ...r, addons: JSON.parse(r.addons || "[]"), estimate: r.estimate != null ? { total: r.estimate, monthly: r.monthly || 0 } : null, ctx: JSON.parse(r.context || "{}") };
}

async function showLead(env, id) {
  const m = await loadLead(env, id);
  if (!m) return say(env, "I can't find that lead any more.");
  const sent = await say(env, leadText(m, m.ctx), { reply_markup: buttons(m) });
  if (sent) await env.DB.prepare("INSERT OR REPLACE INTO tg_links (tg_message_id, message_id) VALUES (?, ?)").bind(sent.message_id, m.id).run();
  return sent;
}

const ago = (iso) => {
  const h = (Date.now() - Date.parse(iso)) / 36e5;
  return h < 1 ? "just now" : h < 24 ? `${Math.floor(h)} h ago` : `${Math.floor(h / 24)} d ago`;
};

// A list of leads, with a button to open each.
function leadList(env, title, rows, foot = "") {
  return say(
    env,
    `${title}\n\n` + rows.map((r, i) => `${i + 1}. <b>${esc(r.name)}</b> · ${esc(about(r))}\n    ${STATUS[r.status] || r.status} · ${ago(r.created_at)}`).join("\n") + foot,
    { reply_markup: { inline_keyboard: rows.reduce((k, r, i) => (i % 2 ? k[k.length - 1].push(btn(r, i)) : k.push([btn(r, i)]), k), []) } },
  );
}
const btn = (r, i) => ({ text: `${i + 1}. ${r.name.slice(0, 18)}`, callback_data: `ld:${r.id}` });

// ==================== Live alerts ====================

// What Ryan can switch off in /alerts. Leads always come through.
const ALERTS = {
  visit: "🏷️ Visits from client sites, friends, AI",
  hot: "🔥 Someone reading closely",
  tap: "📞 Taps on phone or email",
  resume: "📎 Résumé downloads",
  vega: "✨ Questions to Vega",
  sites: "🛰 Client site down or back",
};
async function mutedList(env) {
  return (await setting(env, "muted", "")).split(",").filter(Boolean);
}
const wants = async (env, kind) => !(await mutedList(env)).includes(kind);
async function alertsPanel(env) {
  const off = await mutedList(env);
  return {
    text: "🔔 <b>What should I ping you about?</b>\nTap to switch. New leads always come through.",
    reply_markup: { inline_keyboard: Object.entries(ALERTS).map(([k, name]) => [{ text: `${off.includes(k) ? "⬜" : "✅"} ${name}`, callback_data: `al:${k}` }]) },
  };
}
const where = (v) => (v.site === "business" ? "business site" : "portfolio");

// Someone arrived from a credit tag, a friend's link or an AI answer: worth
// a ping, once per visitor a day, unless Ryan turned alerts off.
export async function alertVisit(env, v) {
  if (!ready(env) || !v || !v.firstToday) return;
  const kind = v.source.split(":")[0];
  if (!["credit", "friend", "ai"].includes(kind)) return;
  if (!(await wants(env, "visit"))) return;
  const icon = { credit: "🏷️", friend: "🤝", ai: "🤖" }[kind];
  await say(env, `${icon} Someone in ${esc(place(v))} just came from your ${esc(sourceLabel(v.source))} (${v.device}), on ${esc(pageName(v.path, v.site))}, ${where(v)}.`, {
    disable_notification: kind === "ai",
  });
}

// True the first time it is asked about this visitor and alert, so each
// ping goes out once.
async function once(env, vid, kind) {
  const r = await env.DB.prepare("INSERT OR IGNORE INTO flags (vid, kind) VALUES (?, ?) RETURNING vid").bind(vid, kind).first();
  return Boolean(r);
}

const trail = (j) =>
  `${esc(j.pages.slice(0, 8).join(" → "))}\n🧭 ${esc(sourceLabel(j.source))} · ${j.device}${j.seconds ? ` · ${minutes(j.seconds)} so far` : ""}${j.org ? `\n🏢 Network: ${esc(j.org)}` : ""}`;

// Someone downloaded the résumé: the one thing a hiring manager does.
async function alertResume(env, vid) {
  if (!(await once(env, vid, "resume"))) return;
  const j = await journey(env, vid);
  if (!j) return;
  await say(env, `📄 <b>Résumé downloaded</b> by someone in ${esc(j.where)}\n👀 ${trail(j)}`);
}

// A tap on the phone number or email address: they may be calling right now.
async function alertTap(env, hit) {
  if (!(await once(env, hit.vid, "tap-" + hit.detail))) return;
  const j = await journey(env, hit.vid);
  if (!j) return;
  await say(env, `${hit.detail === "phone" ? "📞 <b>Someone just tapped your phone number</b>" : "✉️ <b>Someone just tapped your email address</b>"} (${where(hit)})\n📍 ${esc(j.where)}\n👀 ${trail(j)}`);
}

// Someone is reading closely: three different pages, or three minutes.
async function alertHot(env, vid) {
  const j = await journey(env, vid);
  if (!j || (j.distinct < 3 && j.seconds < 180)) return;
  if (!(await once(env, vid, "hot"))) return;
  await say(env, `🔥 <b>Someone in ${esc(j.where)} is taking a good look</b>\n👀 ${trail(j)}`, { disable_notification: true });
}

// Everything /api/hit reports, turned into the pings worth sending.
export async function alertHit(env, hit) {
  if (!ready(env) || !hit) return;
  if (hit.kind === "view") await alertVisit(env, hit);
  if (hit.kind === "event" && hit.event === "resume" && (await wants(env, "resume"))) return alertResume(env, hit.vid);
  if (hit.kind === "event" && hit.event === "out" && ["phone", "email"].includes(hit.detail) && (await wants(env, "tap"))) return alertTap(env, hit);
  if ((hit.kind === "view" || hit.kind === "time") && (await wants(env, "hot"))) return alertHot(env, hit.vid);
}

// The joke link (assets/js/trace.js) ran to its end for a friend. This is
// the "proof" Ryan shows them: their name, town, network and phone are real
// (what a visit alert already says); the haul under it is made up to match
// what the page pretended to take. Nothing of it is stored anywhere.
export function traceText(t) {
  const gb = (Math.max(300, Math.min(9000, Number(t.mb) || 2300)) / 1000).toFixed(2);
  const slug = t.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "target";
  return [
    `🎯 <b>Target captured: ${esc(t.name.toUpperCase())}</b>`,
    `📍 ${esc(t.place || "location hidden")}${t.isp ? ` · ${esc(t.isp)}` : ""}`,
    t.device ? `📱 ${esc([t.device, t.system].filter(Boolean).join(" · "))}` : "",
    "",
    "✅ <b>Received and saved on the server</b>",
    "📷 Front camera · 14 frames",
    "🎙 Microphone · 00:21 recording",
    "🖼 Photo library · 4,812 items",
    "👥 Contacts · 316 people",
    "💬 Chats · last 2,000 messages",
    "🔑 Saved passwords · 23",
    "🔎 Search history · 90 days",
    "",
    `📦 <code>${slug}-${t.day}.zip</code> · ${gb} GB`,
    "Status: stored · ready to share",
  ]
    .filter((line, i, all) => line !== "" || all[i - 1] !== "")
    .join("\n");
}

// Once a day per visitor, so the address can't be used to flood the chat.
export async function alertTrace(env, t) {
  if (!ready(env) || !(await once(env, t.vid, "trace"))) return;
  await say(env, traceText(t));
}

// A question put to Vega on the site (worker/ping.js). This message is the
// only place the words are kept, so Ryan sees what people ask and how it
// answered. A visitor's first question rings; the rest arrive quietly.
export async function alertChat(env, c) {
  if (!ready(env) || !(await wants(env, "vega"))) return;
  await say(
    env,
    `✨ <b>Someone in ${esc(c.where)} asked Vega</b> · ${where(c)}\n“${esc(c.question)}”\n\n→ ${esc(c.answer || "(no answer: Vega was unavailable)")}`,
    { disable_notification: !c.first },
  );
}

// A question to Vega on the business site, passed on by its worker. Counted
// here so it shows on the dashboard; the words are only in this message.
export async function studioChat(env, c) {
  const day = bcDay(new Date());
  const vid = await visitorId(env, asRequest(c), day);
  const before = await env.DB.prepare("SELECT COUNT(*) AS n FROM events WHERE vid = ? AND kind = 'chat' AND site = 'business'").bind(vid).first();
  await env.DB.prepare("INSERT INTO events (day, vid, kind, path, site) VALUES (?, ?, 'chat', ?, 'business')").bind(day, vid, String(c.path || "/").slice(0, 120)).run();
  return alertChat(env, { site: "business", first: before.n === 0, where: place(c), question: String(c.question || "").slice(0, 600), answer: String(c.answer || "").slice(0, 1200) });
}
// The two things a visitor's daily code is made from.
const asRequest = (q) => ({ headers: new Headers({ "CF-Connecting-IP": String(q.ip || ""), "User-Agent": String(q.ua || "").replace(/[^\x20-\x7e]/g, "") }) });

// ==================== Client sites ====================
// Every five minutes: is each client's site answering? Two misses in a row
// count as down (one slow answer is not an outage), and Ryan hears once
// when a site goes down and once when it is back. Each day's checks, misses
// and speed are kept for thirty days.

export const SITES = ["ryanyarali.com", "termehbc.ca", "nooklook.ca", "doorlook.ca", "vancobab.ca"];

async function probe(host) {
  const began = Date.now();
  try {
    const res = await fetch(`https://${host}/`, {
      method: "GET",
      redirect: "follow",
      headers: { "User-Agent": "ryanyarali-uptime/1.0 (+https://portfolio.ryanyarali.com)" },
      signal: AbortSignal.timeout(25000),
    });
    if (res.body) await res.body.cancel().catch(() => {});
    return { problem: res.status < 500 ? null : `HTTP ${res.status}`, ms: Date.now() - began };
  } catch (e) {
    return { problem: e && e.name === "TimeoutError" ? "no answer in 25 seconds" : "couldn't connect", ms: Date.now() - began };
  }
}

export async function watch(env) {
  if (!ready(env)) return;
  const before = await setting(env, "watch", "{}");
  const state = JSON.parse(before || "{}");
  const results = await Promise.all(SITES.map(async (host) => [host, await probe(host)]));
  const at = new Date();
  const today = bcDay(at), oldest = addDays(today, -29), tell = await wants(env, "sites");
  for (const [host, { problem, ms }] of results) {
    const st = state[host] || { fails: 0, down: false };
    st.days = Object.fromEntries(Object.entries(st.days || {}).filter(([d]) => d >= oldest));
    const [n, bad, sum] = st.days[today] || [0, 0, 0];
    st.days[today] = [n + 1, bad + (problem ? 1 : 0), sum + (problem ? 0 : ms)];
    if (problem) {
      st.fails += 1;
      st.why = problem;
      if (st.fails === 2 && !st.down) {
        st.down = true;
        st.since = at.toISOString();
        if (tell) await say(env, `🔴 <b>${esc(host)} is down</b> (${esc(problem)}). I'll tell you when it's back.`);
      }
    } else {
      if (st.down) {
        const mins = Math.max(1, Math.round((at - new Date(st.since)) / 60000));
        if (tell) await say(env, `🟢 <b>${esc(host)} is back up</b> after ${mins < 90 ? `${mins} min` : `${Math.round(mins / 60)} h`}.`);
      }
      st.fails = 0;
      st.down = false;
      delete st.since;
      delete st.why;
    }
    state[host] = st;
  }
  const after = JSON.stringify(state);
  if (after !== before) await setSetting(env, "watch", after);
}

// ==================== Commands ====================

const HELP = `✨ <b>Vega</b>, for ryanyarali.com and your portfolio

<b>Numbers</b>
/stats  the dashboard: tap to change the view, the site or the days
/visitors  the latest visitors, page by page
/now  who's on right now
/stats 14 or /stats 2026-12-20  any stretch, any day
Or just write it: <i>pages last week</i>, <i>portfolio sources this month</i>

<b>Clients</b>
/leads  everyone waiting on you
/find name  search every lead
/refs  who sent you people
/sites  are your clients' sites up, and how fast?

<b>Settings</b>
/alerts  what I ping you about
/ignoreme  stop counting your own visits
/forget email  delete someone's data

<b>Reply to any lead</b> and I'll email your answer. You see it before it goes.
Every morning at 9 you get yesterday's numbers, on Mondays the week, on the 1st the month.`;

// The buttons that stay under the message box.
const KEYS = { "📊 Stats": "/stats", "👣 Visitors": "/visitors", "🟢 Live": "/now", "📨 Leads": "/leads", "🛰 Sites": "/sites", "🔔 Alerts": "/alerts" };
const KEYBOARD = { keyboard: [["📊 Stats", "👣 Visitors", "🟢 Live"], ["📨 Leads", "🛰 Sites", "🔔 Alerts"]].map((r) => r.map((text) => ({ text }))), resize_keyboard: true, is_persistent: true };

const board = async (env, code) => { const d = await dashboard(env, code); return say(env, d.text, { reply_markup: d.reply_markup }); };

async function command(env, text, url) {
  const [cmd, arg] = text.trim().split(/\s+/, 2);
  const today = bcDay(new Date());
  switch (cmd.replace(/@.*$/, "").toLowerCase()) {
    case "/start":
    case "/help":
      await menu(env);
      return say(env, HELP, { reply_markup: KEYBOARD });
    case "/stats":
      return board(env, `ov:a:${arg === "yesterday" ? "y" : arg || "t"}`);
    case "/visitors":
      return board(env, `vi:a:${arg || "7"}`);
    case "/pages":
      return board(env, `pg:a:${arg || "7"}`);
    case "/sources":
      return board(env, `so:a:${arg || "30"}`);
    case "/top":
      return board(env, `pg:a:${arg || "30"}`);
    case "/now": {
      const on = await now(env);
      if (!on.length) return say(env, "🌙 Nobody on either site in the last 5 minutes.", { reply_markup: { inline_keyboard: [[{ text: "👣 Latest visitors", callback_data: "d:vi:a:7" }]] } });
      return say(
        env,
        `🟢 <b>${on.length} on right now</b>\n` +
          on.map((v) => `${v.site === "business" ? "🏪" : "👤"} ${esc(pageName(v.path, v.site))} · ${esc(place(v))} · ${v.device} · ${esc(sourceLabel(v.source))}${v.org ? ` · 🏢 ${esc(v.org)}` : ""}`).join("\n"),
      );
    }
    case "/leads": {
      const { results } = await env.DB.prepare(
        "SELECT id, name, site, biz, need, topic, status, created_at FROM messages WHERE status IN ('new', 'replied', 'call') ORDER BY status = 'new' DESC, id DESC LIMIT 12",
      ).all();
      const all = await env.DB.prepare("SELECT COUNT(*) AS n, COALESCE(SUM(status = 'won'), 0) AS won, COALESCE(SUM(status = 'lost'), 0) AS lost FROM messages").first();
      const foot = `\n\n<i>So far: ${all.n} lead${all.n === 1 ? "" : "s"}, ${all.won} won, ${all.lost} not a fit</i>`;
      if (!results.length) return say(env, "🎉 No open leads." + foot);
      return leadList(env, `📨 <b>${results.length} open</b>`, results, foot);
    }
    case "/find": {
      const q = text.trim().replace(/^\S+\s*/, "").slice(0, 80);
      if (q.length < 2) return say(env, "Usage: /find a name, an email or a few words");
      const like = `%${q.replace(/[%_]/g, " ")}%`;
      const { results } = await env.DB.prepare(
        "SELECT id, name, site, biz, need, topic, status, created_at FROM messages WHERE name LIKE ? OR email LIKE ? OR phone LIKE ? OR biz LIKE ? OR message LIKE ? ORDER BY id DESC LIMIT 10",
      )
        .bind(like, like, like, like, like)
        .all();
      if (!results.length) return say(env, `Nothing found for “${esc(q)}”.`);
      if (results.length === 1) return showLead(env, results[0].id);
      return leadList(env, `🔎 <b>${results.length} leads for “${esc(q)}”</b>`, results);
    }
    case "/sites": {
      const state = JSON.parse((await setting(env, "watch", "{}")) || "{}");
      return say(
        env,
        "🛰 <b>Sites</b>, checked every 5 minutes\n<i>last 30 days: time up, average answer</i>\n\n" +
          SITES.map((host) => {
            const st = state[host];
            if (!st) return `⚪ ${esc(host)} · not checked yet`;
            const days = Object.values(st.days || {});
            const n = days.reduce((a, d) => a + d[0], 0), bad = days.reduce((a, d) => a + d[1], 0), ms = days.reduce((a, d) => a + d[2], 0);
            const up = n ? ` · ${bad ? Math.min(99.99, 100 - (bad / n) * 100).toFixed(2) : "100"}% up` : "";
            const speed = n > bad ? ` · ${(ms / (n - bad) / 1000).toFixed(1)} s` : "";
            return st.down ? `🔴 <b>${esc(host)}</b> · down since ${esc(new Intl.DateTimeFormat("en-CA", { timeZone: "America/Vancouver", dateStyle: "medium", timeStyle: "short" }).format(new Date(st.since)))} (${esc(st.why || "no answer")})` : `🟢 <b>${esc(host)}</b>${up}${speed}`;
          }).join("\n"),
      );
    }
    case "/refs": {
      const { results } = await env.DB.prepare(
        `SELECT ref, COUNT(*) AS leads, SUM(status = 'won') AS won FROM messages WHERE ref IS NOT NULL AND ref != ''
         GROUP BY lower(ref) ORDER BY won DESC, leads DESC LIMIT 15`,
      ).all();
      const clicks = await env.DB.prepare(
        "SELECT source, COUNT(DISTINCT vid) AS n FROM visits WHERE source LIKE 'friend:%' GROUP BY lower(source) ORDER BY n DESC LIMIT 15",
      ).all();
      const lines = ["🤝 <b>Referrals</b>"];
      if (!results.length && !clicks.results.length) lines.push("None yet. Anyone who names a friend on the quote form shows up here.");
      for (const r of results)
        lines.push(`• <b>${esc(r.ref)}</b>: ${r.leads} lead${r.leads === 1 ? "" : "s"}${r.won ? `, ${r.won} won → ${THANKS}` : ""}`);
      if (clicks.results.length)
        lines.push("", "<b>Friend-link visitors</b>", ...clicks.results.map((c) => `• ${esc(c.source.slice(7))}: ${c.n}`));
      return say(env, lines.join("\n"));
    }
    case "/alerts": {
      if (arg === "off" || arg === "on") await setSetting(env, "muted", arg === "off" ? Object.keys(ALERTS).join(",") : "");
      const p = await alertsPanel(env);
      return say(env, p.text, { reply_markup: p.reply_markup });
    }
    case "/forget": {
      const email = text.trim().replace(/^\S+\s*/, "").toLowerCase();
      if (!email.includes("@") && email.replace(/\D/g, "").length < 7) return say(env, "Usage: /forget someone@example.com (or the phone number, as they wrote it)");
      const { results } = await env.DB.prepare("SELECT id FROM messages WHERE email = ? OR phone = ?").bind(email, email).all();
      for (const r of results) {
        await env.DB.prepare("DELETE FROM tg_links WHERE message_id = ?").bind(r.id).run();
        await env.DB.prepare("DELETE FROM drafts WHERE message_id = ?").bind(r.id).run();
      }
      await env.DB.prepare("DELETE FROM messages WHERE email = ? OR phone = ?").bind(email, email).run();
      return say(
        env,
        results.length
          ? `🗑️ Deleted ${results.length} message${results.length === 1 ? "" : "s"} from ${esc(email)}. Delete their emails in your inbox too.`
          : `Nothing stored for ${esc(email)}.`,
      );
    }
    case "/ignoreme":
      return say(env, "Open both on each of your devices, and your own visits stop counting:\nhttps://ryanyarali.com/?notrack=1\nhttps://portfolio.ryanyarali.com/?notrack=1");
    default:
      return say(env, "I don't know that one. /help");
  }
}

// ==================== Replies by email ====================

export function replyMail(m, text) {
  const paras = text
    .split(/\n{2,}/)
    .map((p) => `<p style="margin:0 0 14px">${esc(p).replace(/\n/g, "<br>")}</p>`)
    .join("\n");
  const biz = m.site === "business";
  const site = biz ? "ryanyarali.com" : "portfolio.ryanyarali.com";
  const role = biz ? "Websites for small businesses" : "Full-stack developer";
  return {
    subject: biz ? "Re: your quote request" : `Re: your message on ${site}`,
    html: frame(`${paras}
<p style="margin:22px 0 0">Ryan Yarali<br><span style="color:#66666e;font-size:14px">${role} &middot; Coquitlam, BC &middot; <a href="https://${site}/" style="color:#2450f5">${site}</a></span></p>`, site),
    text: `${text}\n\nRyan Yarali\n${role} · Coquitlam, BC · ${site}`,
  };
}

async function draftReply(env, leadId, text) {
  const m = await loadLead(env, leadId);
  if (!m) return say(env, "I can't find that lead any more.");
  if (!m.email) return say(env, `${esc(m.name)} left a phone number, not an email: ${esc(m.phone)}`);
  const d = await env.DB.prepare("INSERT INTO drafts (message_id, text) VALUES (?, ?) RETURNING id").bind(leadId, text.slice(0, 4000)).first();
  return say(env, `✉️ <b>To ${esc(m.name)}</b> &lt;${esc(m.email)}&gt;\n\n${esc(text.slice(0, 3500))}`, {
    reply_markup: { inline_keyboard: [[{ text: "Send ✉️", callback_data: `sd:${d.id}` }, { text: "Cancel", callback_data: `cx:${d.id}` }]] },
  });
}

async function setStatus(env, id, status, cq) {
  await env.DB.prepare("UPDATE messages SET status = ?, status_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), nudged = 0 WHERE id = ?").bind(status, id).run();
  const m = await loadLead(env, id);
  if (cq && cq.message)
    await tg(env, "editMessageText", {
      chat_id: env.TELEGRAM_CHAT_ID,
      message_id: cq.message.message_id,
      text: leadText(m, m.ctx),
      parse_mode: "HTML",
      disable_web_page_preview: true,
      reply_markup: buttons(m),
    });
  if (status === "won" && m.ref)
    await say(env, `💸 Reminder: <b>${esc(m.ref)}</b> sent you ${esc(m.name)}. ${esc(m.ref)} gets ${THANKS}.`);
}

async function callback(env, cq) {
  const [kind, a, b] = String(cq.data || "").split(":");
  const answer = (text) => tg(env, "answerCallbackQuery", { callback_query_id: cq.id, text });
  if (kind === "d") {
    await answer("");
    const d = await dashboard(env, String(cq.data).slice(2));
    return tg(env, "editMessageText", { chat_id: env.TELEGRAM_CHAT_ID, message_id: cq.message.message_id, text: d.text, parse_mode: "HTML", disable_web_page_preview: true, reply_markup: d.reply_markup });
  }
  if (kind === "ld") {
    await answer("");
    return showLead(env, Number(a));
  }
  if (kind === "al" && ALERTS[a]) {
    const off = await mutedList(env);
    const next = off.includes(a) ? off.filter((k) => k !== a) : [...off, a];
    await setSetting(env, "muted", next.join(","));
    const p = await alertsPanel(env);
    await tg(env, "editMessageText", { chat_id: env.TELEGRAM_CHAT_ID, message_id: cq.message.message_id, text: p.text, parse_mode: "HTML", reply_markup: p.reply_markup });
    return answer(next.includes(a) ? "Off" : "On");
  }
  if (kind === "st" && STATUS[b]) {
    await setStatus(env, Number(a), b, cq);
    return answer(STATUS[b]);
  }
  if (kind === "rp") {
    const m = await loadLead(env, Number(a));
    const prompt = await say(env, `Write your answer to ${esc(m.name)} as a reply to this message. I'll show it to you before it goes.`, {
      reply_markup: { force_reply: true, input_field_placeholder: `Your reply to ${firstName(m.name)}` },
    });
    if (prompt) await env.DB.prepare("INSERT OR REPLACE INTO tg_links (tg_message_id, message_id) VALUES (?, ?)").bind(prompt.message_id, m.id).run();
    return answer("Write your reply");
  }
  if (kind === "sd" || kind === "cx") {
    const d = await env.DB.prepare("SELECT * FROM drafts WHERE id = ?").bind(Number(a)).first();
    if (!d) return answer("Already handled");
    await env.DB.prepare("DELETE FROM drafts WHERE id = ?").bind(d.id).run();
    const edit = (text) =>
      tg(env, "editMessageText", { chat_id: env.TELEGRAM_CHAT_ID, message_id: cq.message.message_id, text, parse_mode: "HTML" });
    if (kind === "cx") {
      await edit("🗑️ Not sent.");
      return answer("Cancelled");
    }
    const m = await loadLead(env, d.message_id);
    const ok = await send(env, { ...replyMail(m, d.text), to: m.email, replyTo: env.MAIL_TO });
    if (!ok) {
      await edit(`⚠️ That didn't send. Email ${esc(m.email)} yourself, or try again.`);
      return answer("Not sent");
    }
    // Every reply restarts the three-day follow-up clock.
    await env.DB.prepare(
      "UPDATE messages SET status = CASE WHEN status = 'new' THEN 'replied' ELSE status END, status_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), nudged = 0 WHERE id = ?",
    )
      .bind(m.id)
      .run();
    await edit(`✉️ Sent to ${esc(m.name)} &lt;${esc(m.email)}&gt;:\n\n${esc(d.text.slice(0, 3500))}`);
    return answer("Sent");
  }
  return answer("");
}

// POST /api/telegram: the webhook.
export async function webhook(env, request, url) {
  if (!env.TELEGRAM_WEBHOOK_SECRET || request.headers.get("X-Telegram-Bot-Api-Secret-Token") !== env.TELEGRAM_WEBHOOK_SECRET)
    return new Response("Forbidden", { status: 403 });
  const update = await request.json().catch(() => ({}));
  const msg = update.message;
  const cq = update.callback_query;
  const chat = String((msg && msg.chat.id) || (cq && cq.message && cq.message.chat.id) || "");

  // Setting up: tell whoever writes their chat id until one is configured.
  if (!env.TELEGRAM_CHAT_ID) {
    if (msg) await tg(env, "sendMessage", { chat_id: chat, text: `Your chat id is ${chat}. Save it as the TELEGRAM_CHAT_ID secret.` });
    return new Response("ok");
  }
  if (chat !== String(env.TELEGRAM_CHAT_ID)) return new Response("ok");

  try {
    if (cq) await callback(env, cq);
    else if (msg && msg.reply_to_message && msg.text) {
      const link = await env.DB.prepare("SELECT message_id FROM tg_links WHERE tg_message_id = ?").bind(msg.reply_to_message.message_id).first();
      if (link) await draftReply(env, link.message_id, msg.text);
      else await say(env, "Reply to a lead's message (or press ✉️ Reply on it) and I'll email your answer.");
    } else if (msg && msg.text && msg.text.startsWith("/")) await command(env, msg.text, url);
    else if (msg && msg.text && KEYS[msg.text]) await command(env, KEYS[msg.text], url);
    else if (msg && msg.text && fromWords(msg.text)) await board(env, fromWords(msg.text));
    else if (msg) await say(env, HELP, { reply_markup: KEYBOARD });
  } catch (e) {
    console.error("[telegram] update failed", e);
    await say(env, "⚠️ Something went wrong there. Try again in a moment.");
  }
  return new Response("ok");
}

// The command list Telegram shows behind the "/" button. Sent at setup and
// again whenever Ryan asks for /help, so new commands appear without the
// setup link.
async function menu(env) {
  await tg(env, "setMyCommands", {
    commands: [
      { command: "stats", description: "The dashboard: both sites, any days" },
      { command: "visitors", description: "Latest visitors, page by page" },
      { command: "now", description: "Who's on right now" },
      { command: "leads", description: "Everyone waiting on you" },
      { command: "find", description: "Search leads: /find name" },
      { command: "refs", description: "Who sent you people" },
      { command: "sites", description: "Client sites: up, and how fast" },
      { command: "alerts", description: "What I ping you about" },
      { command: "ignoreme", description: "Stop counting your own visits" },
      { command: "forget", description: "Delete someone's data: /forget email" },
      { command: "help", description: "What I can do" },
    ],
  });
  // Telegram limits how often a bot is renamed, so only the first time.
  if ((await setting(env, "named", "")) === "Vega") return;
  const ok = await tg(env, "setMyName", { name: "Vega" });
  await tg(env, "setMyShortDescription", { short_description: "Visitors, leads and client sites for ryanyarali.com." });
  await tg(env, "setMyDescription", { description: "Vega watches Ryan's sites: who visits, who writes, and whether his clients' sites are up. Private." });
  if (ok) await setSetting(env, "named", "Vega");
}

// GET /api/telegram/setup?key=WEBHOOK_SECRET: points Telegram at this Worker
// and sets the command menu. Run once after setting the secrets.
export async function setup(env, url) {
  if (!env.TELEGRAM_WEBHOOK_SECRET || url.searchParams.get("key") !== env.TELEGRAM_WEBHOOK_SECRET)
    return new Response("Forbidden", { status: 403 });
  const hook = await tg(env, "setWebhook", {
    url: `${url.origin}/api/telegram`,
    secret_token: env.TELEGRAM_WEBHOOK_SECRET,
    allowed_updates: ["message", "callback_query"],
  });
  await menu(env);
  if (hook && env.TELEGRAM_CHAT_ID) await say(env, "👋 Vega here, connected.\n\n" + HELP, { reply_markup: KEYBOARD });
  return new Response(hook ? "Webhook set. Check Telegram." : "Telegram refused: check TELEGRAM_BOT_TOKEN.", { status: hook ? 200 : 500 });
}

// ==================== Every morning ====================

// One line of numbers for a site.
const short = (icon, name, n, p) => `${icon} <b>${name}</b>: ${n.visitors} visitor${n.visitors === 1 ? "" : "s"}${change(n.visitors, p.visitors)}, ${n.views} view${n.views === 1 ? "" : "s"}${n.leads ? `, ${n.leads} lead${n.leads === 1 ? "" : "s"}` : ""}`;

async function summary(env, r) {
  const [b, p, b0, p0, a] = await Promise.all([
    numbers(env, "b", r.from, r.to),
    numbers(env, "p", r.from, r.to),
    numbers(env, "b", r.before.from, r.before.to),
    numbers(env, "p", r.before.from, r.before.to),
    numbers(env, "a", r.from, r.to),
  ]);
  const { results: days } = await env.DB.prepare("SELECT day, COUNT(DISTINCT vid) AS n FROM visits WHERE site != 'bot' AND day BETWEEN ? AND ? GROUP BY day").bind(r.days < 7 ? addDays(r.to, -13) : r.from, r.to).all();
  const by = Object.fromEntries(days.map((d) => [d.day, d.n]));
  const line = [];
  for (let d = r.days < 7 ? addDays(r.to, -13) : r.from; d <= r.to; d = addDays(d, 1)) line.push(by[d] || 0);
  const { results: src } = await env.DB.prepare("SELECT source, COUNT(*) AS n FROM (SELECT vid, source, MIN(created_at) FROM visits WHERE site != 'bot' AND day BETWEEN ? AND ? GROUP BY vid) GROUP BY source ORDER BY n DESC LIMIT 1").bind(r.from, r.to).all();
  const { results: pg } = await env.DB.prepare("SELECT site, path, COUNT(*) AS n FROM visits WHERE site != 'bot' AND day BETWEEN ? AND ? GROUP BY site, path ORDER BY n DESC LIMIT 1").bind(r.from, r.to).all();
  const lines = [short("🏪", "Business", b, b0), short("👤", "Portfolio", p, p0), "", `<code>${spark(line)}</code>${r.days < 7 ? " last 14 days" : ""}`];
  if (a.visitors) lines.push("", `🧭 Mostly from ${esc(sourceLabel(src[0].source))} (${src[0].n})`, `📄 Most viewed: ${esc(pageName(pg[0].path, pg[0].site))} (${pg[0].n})`, `⏱ ${minutes(Math.round(a.seconds / a.visitors))} average visit`);
  const did = [a.forms && `✍️ ${a.forms} started a form`, a.taps && `📞 ${a.taps} tapped phone or email`, a.resumes && `📎 ${a.resumes} résumé`, a.chats && `✨ ${a.chats} asked Vega`].filter(Boolean);
  if (did.length) lines.push(did.join(" · "));
  return { text: lines.join("\n"), leads: a.leads };
}
const open = (code) => ({ reply_markup: { inline_keyboard: [[{ text: "📊 Open the dashboard", callback_data: `d:ov:a:${code}` }, { text: "👣 Visitors", callback_data: `d:vi:a:${code}` }]] } });

// 9:00 B.C. time (16:00 UTC, as B.C. stays on UTC-7): yesterday in numbers,
// and any lead that has waited more than a day.
export async function morning(env) {
  await tidy(env);
  if (!ready(env)) return;
  const yesterday = addDays(bcDay(new Date()), -1);
  const s = await summary(env, range("y"));
  const { results } = await env.DB.prepare(
    "SELECT name, topic, site, biz, need FROM messages WHERE status = 'new' AND created_at < strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-1 day') ORDER BY id LIMIT 5",
  ).all();
  let text = "☀️ <b>Good morning.</b> Yesterday:\n\n" + s.text;
  if (results.length) text += `\n\n⏰ <b>Waiting on you</b>\n` + results.map((r) => `• ${esc(r.name)} · ${esc(about(r))}`).join("\n") + "\n/leads to answer them";
  // Leads Ryan answered that have had three quiet days: one nudge each.
  const quiet = await env.DB.prepare(
    `SELECT id, name, topic, site, biz, need FROM messages
     WHERE status = 'replied' AND nudged = 0
       AND COALESCE(status_at, created_at) < strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-3 days')
     ORDER BY id LIMIT 5`,
  ).all();
  if (quiet.results.length) {
    text += `\n\n🔔 <b>Worth a follow-up</b> (you replied, then three quiet days)\n` + quiet.results.map((r) => `• ${esc(r.name)} · ${esc(about(r))}`).join("\n");
    for (const r of quiet.results) await env.DB.prepare("UPDATE messages SET nudged = 1 WHERE id = ?").bind(r.id).run();
  }
  const down = Object.entries(JSON.parse((await setting(env, "watch", "{}")) || "{}")).filter(([, st]) => st.down).map(([host]) => host);
  if (down.length) text += `\n\n🔴 Still down: ${esc(down.join(", "))}`;
  await say(env, text, { disable_notification: !results.length && !s.leads && !quiet.results.length, ...open("y") });
  if (new Date(yesterday + "T12:00:00Z").getUTCDay() === 0) await weekly(env, yesterday);
  if (yesterday.slice(0, 7) !== bcDay(new Date()).slice(0, 7)) await monthly(env, yesterday);
}

// Mondays: the week that just ended (Monday to Sunday) against the one
// before it. On the first: the month against the month before.
export async function weekly(env, sunday) {
  const s = await summary(env, { from: addDays(sunday, -6), to: sunday, days: 7, before: { from: addDays(sunday, -13), to: addDays(sunday, -7) } });
  await say(env, `🗓️ <b>Your week</b>\n\n${s.text}`, { disable_notification: true, ...open("7") });
}

export async function monthly(env, last) {
  const from = last.slice(0, 8) + "01", end = addDays(from, -1);
  const s = await summary(env, { from, to: last, days: Number(last.slice(8)), before: { from: end.slice(0, 8) + "01", to: end } });
  const name = new Intl.DateTimeFormat("en-CA", { timeZone: "UTC", month: "long" }).format(new Date(last + "T12:00:00Z"));
  await say(env, `📅 <b>${name}, the whole month</b>\n\n${s.text}`, { disable_notification: true, ...open("30") });
}

// What the privacy page promises: messages go after two years (clients'
// stay, for business records), visit counts after thirteen months, unsent
// drafts after a week.
export async function tidy(env) {
  const run = (sql) => env.DB.prepare(sql).run().catch((e) => console.error("[tidy]", sql, e));
  await run("DELETE FROM visits WHERE created_at < strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-396 days')");
  await run("DELETE FROM events WHERE created_at < strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-396 days')");
  await run("DELETE FROM flags WHERE created_at < strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-2 days')");
  await run("DELETE FROM drafts WHERE created_at < strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-7 days')");
  await run("DELETE FROM messages WHERE status != 'won' AND created_at < strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-2 years')");
  await run("DELETE FROM tg_links WHERE message_id NOT IN (SELECT id FROM messages)");
}

// ==================== Leads from the business site ====================
// ryanyarali.com's quote form (repo studio-site) calls this through a
// service binding (the Leads entrypoint in worker/main.js), so its requests
// become leads here without that site holding the bot token.
export async function alertStudioLead(env, q) {
  const clean = (v, n) => String(v || "").trim().slice(0, n);
  // The form puts the friend's name on the message's first line.
  const [, ref = "", rest] = /^Referred by: ([^\n]{1,100})\s*([\s\S]*)$/.exec(q.msg || "") || [, "", q.msg];
  const m = {
    site: "business", topic: "other", addons: [], name: clean(q.name, 100), email: clean(q.email, 200),
    phone: q.email ? "" : clean(q.reach, 200), biz: clean(q.biz, 80), need: clean(q.need, 80), message: clean(rest, 4000), ref: clean(ref, 100),
    vid: q.ip || q.ua ? await visitorId(env, asRequest(q), bcDay(new Date())) : null,
  };
  let id = null;
  try {
    const row = await env.DB.prepare(
      "INSERT INTO messages (site, topic, name, email, phone, biz, need, message, ref, ip_hash, vid) VALUES ('business', ?, ?, ?, ?, ?, ?, ?, ?, '', ?) RETURNING id",
    ).bind(m.topic, m.name, m.email, m.phone || null, m.biz, m.need, m.message, m.ref || null, m.vid).first();
    id = row && row.id;
  } catch (e) {
    console.error("[db] studio lead not saved", e); // still tell Ryan
  }
  return alertLead(env, m, id);
}
