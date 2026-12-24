// Vega's words on this site. The look and the chat are in vega.js (shared with ryanyarali.com); the answers
// come from /api/ping (worker/ping.js), which only knows what this site says about Ryan's work.
import { setup } from "./vega.js?v=20261231";
const up = /\/projects\//.test(location.pathname) ? "../" : "";
const NAMES = { "projects.html": "Projects", "about.html": "About", "privacy.html": "Privacy", "index.html": "Home", "index.html#contact": "Contact" };
setup({
  endpoint: "/api/ping",
  hello: "Hi, I'm Vega",
  about: "Ryan's AI assistant. Ask me about the projects, the skills, or what Ryan is looking for.",
  suggest: ["What is Ryan studying?", "Which project should I look at?", "Is Ryan open to co-op?"],
  note: `I can make mistakes. Ryan sees the questions. <a href="${up}privacy.html">Privacy</a>`,
  fail: "I can't answer right now. Please use the contact form and Ryan will reply.",
  // addresses and pages in an answer become links; nothing else is HTML
  link: (s) => s
    .replace(/(^|[\s(])((?:https:\/\/)?(?:[a-z]+\.)?(?:ryanyarali\.com|termehbc\.ca|vancobab\.ca|doorlook\.ca|nooklook\.ca|github\.com\/RyanYarali)(?:\/[\w./#-]*[\w/#-])?)/g, (m, pre, a) => `${pre}<a href="${a.startsWith("https://") ? a : "https://" + a}">${a.replace("https://", "")}</a>`)
    .replace(/(^|[\s(])\/?((?:projects\/[a-z-]+|projects|about|privacy|index)\.html(?:#[a-z-]+)?)/g, (m, pre, p) => `${pre}<a href="${up}${p}">${NAMES[p] || "the case study"}</a>`),
});
