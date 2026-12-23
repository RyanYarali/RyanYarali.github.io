/**
 * Story
 * -----
 * The home page's scroll choreography:
 *
 *   word fill   the About lede lights up word by word as it is read
 *   tilt card   the portrait leans toward the pointer, with a light glare
 *
 * Everything here is progressive. Without this script, or under reduced
 * motion, the page is an ordinary scrolling document with the same content.
 *
 * Progress is computed from scroll position and each element's place in the
 * flow, never by reading layout on every frame.
 */

(function () {
  "use strict";

  var html = document.documentElement;
  var reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var fine = window.matchMedia("(hover: hover) and (pointer: fine)").matches;
  var main = document.getElementById("main");
  if (!main) return;

  var layout = window.siteLayout || {
    top: function (el) {
      return el.getBoundingClientRect().top + window.scrollY;
    },
  };

  var pages = [].slice.call(main.children).filter(function (el) {
    return el.matches(".hero, .section");
  });

  var clamp = function (v, a, b) {
    return Math.max(a, Math.min(b, v));
  };

  // Offset of an element from the top of an ancestor, through offsetParents.
  function offsetWithin(el, ancestor) {
    var y = 0;
    while (el && el !== ancestor) {
      y += el.offsetTop;
      el = el.offsetParent;
    }
    return y;
  }

  // Everything scroll-driven reads from one measurement pass and one
  // rAF-throttled scroll handler.
  var measurers = [];
  var updaters = [];
  var vh = window.innerHeight;

  function measureAll() {
    vh = window.innerHeight;
    measurers.forEach(function (fn) {
      fn();
    });
    updateAll();
  }

  function updateAll() {
    var y = window.scrollY;
    updaters.forEach(function (fn) {
      fn(y);
    });
  }

  // ==================== Word fill ====================

  function initLede() {
    var lede = document.querySelector(".about-lede");
    var section = lede && lede.closest(".section");
    if (!lede || !section || reduced) return;

    // Wrap each word in a span. The text itself is untouched, so it reads
    // the same to a screen reader and to anything that copies it.
    (function wrap(node) {
      [].slice.call(node.childNodes).forEach(function (n) {
        if (n.nodeType === 1) return wrap(n);
        if (n.nodeType !== 3 || !n.nodeValue.trim()) return;
        var frag = document.createDocumentFragment();
        n.nodeValue.split(/(\s+)/).forEach(function (part) {
          if (!part) return;
          if (/^\s+$/.test(part)) {
            frag.appendChild(document.createTextNode(part));
          } else {
            var w = document.createElement("span");
            w.className = "w";
            w.textContent = part;
            frag.appendChild(w);
          }
        });
        n.parentNode.replaceChild(frag, n);
      });
    })(lede);

    var words = [].slice.call(lede.querySelectorAll(".w"));
    var shown = words.map(function () {
      return -1;
    });
    var n = words.length;
    var start = 0;
    var end = 1;
    lede.classList.add("is-filling");

    measurers.push(function () {
      var top = layout.top(section) + offsetWithin(lede, section);
      start = top - vh * 0.85;
      end = top + lede.offsetHeight - vh * 0.45;
    });

    updaters.push(function (y) {
      var p = clamp((y - start) / (end - start), 0, 1);
      for (var i = 0; i < n; i++) {
        // The floor stays readable (about 4:1 on the section ground); the
        // fill is emphasis, not a gate on reading.
        var o = Math.round((0.5 + 0.5 * clamp(p * (n + 4) - i, 0, 1)) * 100) / 100;
        if (o !== shown[i]) {
          shown[i] = o;
          words[i].style.opacity = o;
        }
      }
    });
  }

  // ==================== Tilt card ====================

  function initTilt() {
    var card = document.querySelector(".about-photo");
    if (!card || !fine || reduced) return;

    var rx = 0;
    var ry = 0;
    var lift = 0;
    var tx = 0;
    var ty = 0;
    var tl = 0;
    var raf = 0;

    function frame() {
      rx += (tx - rx) * 0.12;
      ry += (ty - ry) * 0.12;
      lift += (tl - lift) * 0.12;
      card.style.transform =
        "perspective(900px) rotateX(" + rx.toFixed(2) + "deg) rotateY(" + ry.toFixed(2) + "deg) scale(" +
        (1 + lift * 0.03).toFixed(4) + ")";
      var settled = Math.abs(tx - rx) < 0.01 && Math.abs(ty - ry) < 0.01 && Math.abs(tl - lift) < 0.001;
      raf = settled ? 0 : requestAnimationFrame(frame);
    }

    function wake() {
      if (!raf) raf = requestAnimationFrame(frame);
    }

    card.addEventListener("pointermove", function (e) {
      var r = card.getBoundingClientRect();
      var px = (e.clientX - r.left) / r.width;
      var py = (e.clientY - r.top) / r.height;
      tx = (0.5 - py) * 14;
      ty = (px - 0.5) * 18;
      tl = 1;
      card.style.setProperty("--gx", (px * 100).toFixed(1) + "%");
      card.style.setProperty("--gy", (py * 100).toFixed(1) + "%");
      card.classList.add("is-tilting");
      wake();
    });

    card.addEventListener("pointerleave", function () {
      tx = 0;
      ty = 0;
      tl = 0;
      card.classList.remove("is-tilting");
      wake();
    });
  }

  // ==================== Boot ====================

  initLede();
  initTilt();

  if (!updaters.length) return;

  var ticking = false;
  window.addEventListener(
    "scroll",
    function () {
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(function () {
        ticking = false;
        updateAll();
      });
    },
    { passive: true },
  );

  // Heights change when fonts and images land, when a project row opens, and
  // when the window resizes; re-measure on all of them, once per frame.
  var queued = false;
  function queueMeasure() {
    if (queued) return;
    queued = true;
    requestAnimationFrame(function () {
      queued = false;
      measureAll();
    });
  }
  var ro = new ResizeObserver(queueMeasure);
  pages.forEach(function (p) {
    ro.observe(p);
  });
  // A phone's toolbar sliding in and out changes the height by a little on
  // every scroll; that is not worth re-laying the page. A width change (a
  // rotation) is, and the reader keeps their place in the section they were
  // reading.
  var lastW = window.innerWidth;
  var lastH = window.innerHeight;
  window.addEventListener(
    "resize",
    function () {
      var w = window.innerWidth;
      var h = window.innerHeight;
      if (w === lastW && Math.abs(h - lastH) < 150) return;
      var anchor = null;
      if (w !== lastW) {
        var y = window.scrollY + h * 0.3;
        for (var i = pages.length - 1; i >= 0; i--) {
          var t = layout.top(pages[i]);
          if (t <= y) {
            anchor = { page: pages[i], ratio: (y - t) / Math.max(1, pages[i].offsetHeight) };
            break;
          }
        }
      }
      lastW = w;
      lastH = h;
      requestAnimationFrame(function () {
        measureAll();
        if (anchor) {
          var top = layout.top(anchor.page) + anchor.ratio * anchor.page.offsetHeight - h * 0.3;
          window.scrollTo({ top: Math.max(0, top), behavior: "instant" });
        }
      });
    },
    { passive: true },
  );
  window.addEventListener("load", queueMeasure);
  measureAll();
})();
