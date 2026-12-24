// Vega, the site assistant: a star with turning rings (the same design as the one on Ryan's desktop) and
// the chat it opens. One file for both sites (studio-site/v2/js and RyanYarali.github.io/assets/js):
// change it in one, copy it to the other. Styles are in vega.css. Each site passes its own words:
//   setup({ hello, about, note, suggest, foot, endpoint, link(text) -> html, fail })
// Any [data-ask] button opens the chat.
const root = document.documentElement;
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

// The star and its rings. Every ring is its own group so CSS can turn it.
export const CORE = `<svg class="vega" width="40" height="40" viewBox="0 0 128 128" aria-hidden="true" focusable="false">
<defs><radialGradient id="vg"><stop offset="0" stop-color="#fff"/><stop offset=".3" stop-color="#bfeaff" stop-opacity=".9"/><stop offset="1" stop-color="#7fd4ff" stop-opacity="0"/></radialGradient></defs>
<circle class="v-disc" cx="64" cy="64" r="63"/>
<g class="v-r v-r1"><circle cx="64" cy="64" r="57" pathLength="72"/></g>
<g class="v-r v-r2"><path d="M64 15a49 49 0 0 1 45.400 67.400"/><path d="M64 113a49 49 0 0 1-44-27.500" stroke="#9d8cff"/></g>
<g class="v-r v-r3"><path d="M97 41a40 40 0 1 1-52-12"/></g>
<circle class="v-glow" cx="64" cy="64" r="34" fill="url(#vg)"/>
<path class="v-star" d="M64 26l5.200 32.800L102 64l-32.800 5.200L64 102l-5.200-32.800L26 64l32.800-5.200z"/>
</svg>`;

// The sky behind the star: a few dozen stars turning slowly around it, faster while Vega thinks.
function sky(canvas) {
  const g = canvas.getContext('2d'); let w = 0, h = 0, raf = 0, last = 0, angle = 0, energy = 0.15, want = 0.15, q = 11;
  const rnd = () => (q = (q * 16807) % 2147483647) / 2147483647;
  const stars = Array.from({ length: 110 }, () => ({ r: 0.12 + rnd() * 1.05, a: rnd() * 6.283, s: 0.5 + rnd() * rnd() * 1.5, t: rnd() * 6.283, v: rnd() < 0.22 }));
  function size() { const d = Math.min(3, devicePixelRatio || 1); w = canvas.clientWidth; h = canvas.clientHeight; canvas.width = w * d; canvas.height = h * d; g.setTransform(d, 0, 0, d, 0, 0); }
  function draw(t) {
    g.clearRect(0, 0, w, h); const R = Math.max(w, h) * 0.62, cx = w / 2, cy = h * 0.42;
    for (const s of stars) {
      const a = s.a + angle * (1.25 - s.r * 0.6), x = cx + Math.cos(a) * s.r * R, y = cy + Math.sin(a) * s.r * R * 0.8;
      g.globalAlpha = (0.35 + 0.35 * Math.sin(t / 900 + s.t)) * (0.7 + energy * 0.5); g.fillStyle = g.strokeStyle = s.v ? '#b9adff' : '#cfeeff';
      if (energy > 0.4) { g.lineWidth = s.s; g.lineCap = 'round'; g.beginPath(); g.ellipse(cx, cy, s.r * R, s.r * R * 0.8, 0, a - energy * 0.13, a); g.stroke(); }
      else { g.beginPath(); g.arc(x, y, s.s, 0, 6.283); g.fill(); }
    }
    g.globalAlpha = 1;
  }
  function loop(t) { const dt = Math.min(0.05, (t - last) / 1000); last = t; energy += (want - energy) * Math.min(1, dt * 3); angle += dt * (0.015 + energy * energy * 0.9); draw(t); raf = requestAnimationFrame(loop); }
  return { start() { size(); if (reduce) return draw(0); cancelAnimationFrame(raf); raf = requestAnimationFrame((t) => { last = t; loop(t); }); }, stop() { cancelAnimationFrame(raf); }, set(v) { want = v; }, size() { size(); draw(last); } };
}

export function setup(o) {
  const KEY = 'vega-chat', MAX = 500;
  // the star in every button that opens the chat
  document.querySelectorAll('[data-vega]').forEach((e) => { e.innerHTML = CORE; });

  const sheet = document.createElement('dialog');
  sheet.id = 'vega';
  sheet.setAttribute('aria-labelledby', 'vega-title');
  sheet.innerHTML = `<div class="vg-in">
    <canvas class="vg-sky" aria-hidden="true"></canvas>
    <header class="vg-top"><span class="vg-mini">${CORE}</span><h2 id="vega-title">Vega</h2>
      <button type="button" class="vg-new" hidden>Start over</button>
      <button type="button" class="vg-x" aria-label="Close"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg></button></header>
    <div class="vg-log" role="log" aria-live="polite" tabindex="0" aria-label="Conversation with Vega">
      <div class="vg-empty"><div class="vg-core">${CORE}</div><p class="vg-hello">${o.hello}</p><p class="vg-about">${o.about}</p>
        <ul class="vg-sugg" aria-label="Example questions">${o.suggest.map((s) => `<li><button type="button">${s}</button></li>`).join('')}</ul></div>
    </div>
    <form class="vg-form"><label class="vg-vh" for="vega-q">Your question</label>
      <textarea id="vega-q" rows="1" maxlength="${MAX}" placeholder="Ask a question" autocomplete="off" enterkeyhint="send"></textarea>
      <button type="submit" class="vg-send" aria-label="Send" disabled><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 19V5M6 11l6-6 6 6"/></svg></button></form>
    <p class="vg-note">${o.note}</p></div>`;
  document.body.appendChild(sheet);

  const $ = (s) => sheet.querySelector(s), log = $('.vg-log'), empty = $('.vg-empty'), form = $('.vg-form'), input = $('#vega-q'), sendBtn = $('.vg-send'), newBtn = $('.vg-new');
  const stars = sky($('.vg-sky')); let thread = [], busy = false, opener = null;
  try { const t = JSON.parse(sessionStorage.getItem(KEY) || '[]'); if (Array.isArray(t)) thread = t; } catch {}
  const save = () => { try { sessionStorage.setItem(KEY, JSON.stringify(thread.slice(-16))); } catch {} };
  const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const html = (s) => (o.link ? o.link(esc(s)) : esc(s)).replace(/\n+/g, '<br>');

  // thinking: the rings speed up and the sky starts to turn; both ease back afterwards
  function energy(on) { sheet.classList.toggle('think', on); stars.set(on ? 1 : 0.15); if (!reduce) sheet.getAnimations({ subtree: true }).forEach((a) => { if (a.animationName === 'vega-turn') a.updatePlaybackRate(on ? 7 : 1); }); }
  function add(role, text, fresh) {
    const p = document.createElement('p'); p.className = `vg-msg ${role}`; p.dir = 'auto'; p.innerHTML = role === 'assistant' ? html(text) : esc(text);
    if (fresh && role === 'assistant' && !reduce) { // the answer lights up word by word
      let i = 0; const walk = document.createTreeWalker(p, NodeFilter.SHOW_TEXT), nodes = []; while (walk.nextNode()) nodes.push(walk.currentNode);
      nodes.forEach((n) => { const f = document.createDocumentFragment(); n.data.split(/(\s+)/).forEach((w) => { if (!w.trim()) return f.append(w); const s = document.createElement('span'); s.className = 'w'; s.style.animationDelay = Math.min(i++ * 28, 1400) + 'ms'; s.textContent = w; f.append(s); }); n.replaceWith(f); });
      // then it becomes plain text again: iPhones can leave words that were animated one by one looking soft
      setTimeout(() => { p.querySelectorAll('.w').forEach((s) => s.replaceWith(s.textContent)); p.normalize(); }, Math.min(i * 28, 1400) + 600);
    }
    log.appendChild(p); return p;
  }
  function render() { log.querySelectorAll('.vg-msg').forEach((m) => m.remove()); thread.forEach((m) => add(m.role, m.content)); state(); log.scrollTop = thread.length ? log.scrollHeight : 0; }
  function state() { const talking = thread.length > 0; empty.hidden = talking; newBtn.hidden = !talking; sheet.classList.toggle('talking', talking); }

  async function send(q) {
    q = q.trim(); if (!q || busy) return;
    busy = true; thread.push({ role: 'user', content: q }); state();
    const mine = add('user', q); input.value = ''; grow();
    const wait = document.createElement('p'); wait.className = 'vg-msg assistant wait'; wait.innerHTML = '<span class="vg-vh">Vega is thinking</span><i></i><i></i><i></i>'; log.appendChild(wait);
    const toMine = () => log.scrollTo({ top: mine.offsetTop - 26, behavior: reduce ? 'auto' : 'smooth' });
    toMine(); energy(true);
    let reply;
    try { const r = await fetch(o.endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ messages: thread.slice(-8), path: location.pathname }) }); reply = (await r.json()).reply; } catch {}
    const ok = !!reply; reply ||= o.fail;
    wait.remove(); energy(false);
    if (mine.isConnected) { if (ok) { thread.push({ role: 'assistant', content: reply }); save(); } else thread.pop(); add('assistant', reply, true); toMine(); }
    busy = false; grow(); if (matchMedia('(hover: hover)').matches && sheet.open) input.focus();
  }
  $('.vg-sugg').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) send(b.textContent); });
  form.addEventListener('submit', (e) => { e.preventDefault(); send(input.value); });
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); send(input.value); } });
  function grow() { input.style.height = 'auto'; input.style.height = Math.min(132, input.scrollHeight) + 'px'; sendBtn.disabled = !input.value.trim() || busy; }
  input.addEventListener('input', grow);
  newBtn.addEventListener('click', () => { thread = []; save(); render(); input.focus(); });

  // on a phone the keyboard covers the bottom: keep the sheet inside what is visible
  const vv = window.visualViewport;
  function fit() { if (!vv) return; sheet.style.setProperty('--vvh', vv.height + 'px'); sheet.style.setProperty('--vvt', vv.offsetTop + 'px'); }
  vv?.addEventListener('resize', () => { fit(); if (sheet.open) stars.size(); }); vv?.addEventListener('scroll', fit);

  function open(from) {
    if (sheet.open) return; opener = from || document.activeElement; render(); fit(); sheet.showModal(); root.classList.add('ask-open');
    requestAnimationFrame(() => { sheet.classList.add('open'); stars.start(); });
    if (matchMedia('(hover: hover)').matches) input.focus(); else $('.vg-x').focus({ preventScroll: true });
  }
  function close() { sheet.classList.remove('open'); root.classList.remove('ask-open'); setTimeout(() => { if (sheet.classList.contains('open')) return; stars.stop(); if (sheet.open) sheet.close(); opener?.focus?.({ preventScroll: true }); }, reduce ? 0 : 320); }
  $('.vg-x').addEventListener('click', close);
  sheet.addEventListener('cancel', (e) => { e.preventDefault(); close(); });
  sheet.addEventListener('click', (e) => { if (e.target === sheet || e.target.closest('.vg-log a, .vg-note a')) close(); });
  document.addEventListener('click', (e) => { const b = e.target.closest('[data-ask]'); if (!b) return; e.preventDefault(); open(b); });
  return { open, close };
}
