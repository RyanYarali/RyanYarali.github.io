/**
 * Hero
 * ----
 * The hero entrance and the globe's loading.
 *
 * The inline script in <head> adds `hero-anim` before first paint when motion
 * is allowed. This file only ever acts on that class, and the CSS in
 * motion.css shows everything anyway if it never runs.
 */

(function () {
  "use strict";

  var html = document.documentElement;
  var reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var EASE = "cubic-bezier(0.19, 1, 0.22, 1)";

  // ==================== Hero entrance ====================

  var heroPlayed = false;

  function playHero() {
    if (heroPlayed || !html.classList.contains("hero-anim")) return;
    heroPlayed = true;

    var title = document.querySelector(".hero-title");
    var parts = document.querySelectorAll(".hero .hero-reveal");
    var animations = [];

    if (title) {
      // The name's letters rise out of their masks one after another
      // (flair.js splits them and holds the styles).
      if (window.siteSplit) {
        window.siteSplit(title);
        title.classList.add("rise-ready");
        requestAnimationFrame(function () {
          requestAnimationFrame(function () {
            title.classList.add("is-risen");
          });
        });
      }
      animations.push(title.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 160, fill: "both" }));
    }

    [].forEach.call(parts, function (el, i) {
      animations.push(
        el.animate(
          [
            { opacity: 0, transform: "translateY(16px)" },
            { opacity: 1, transform: "none" },
          ],
          { duration: 800, delay: 260 + i * 90, easing: EASE, fill: "both" },
        ),
      );
    });

    // Once everything has landed, hand the elements back to the stylesheet so
    // nothing is left pinned by a finished animation.
    Promise.all(
      animations.map(function (a) {
        return a.finished;
      }),
    ).then(function () {
      html.classList.remove("hero-anim");
      animations.forEach(function (a) {
        a.cancel();
      });
    });
  }

  // ==================== Globe ====================
  // three.js is about 190 KB compressed. It downloads at once, beside the
  // page, and starts after the first paint; a ring turns round the picture
  // of the globe until the live one takes over. Data Saver keeps the picture.

  function loadGlobe() {
    var host = document.getElementById("hero-globe");
    if (!host) return;
    var conn = navigator.connection;
    if (conn && conn.saveData) return;
    host.classList.add("is-loading");
    var done = function () {
      host.classList.remove("is-loading");
    };
    var code = import("./hero-globe.js?v=20261230");
    code.catch(done); // the picture is a complete backdrop on its own
    requestAnimationFrame(function () {
      setTimeout(function () {
        code
          .then(function (mod) {
            return mod.mount(host, { reduced: reduced });
          })
          .then(done, done);
      }, 60);
    });
  }

  // ==================== Boot ====================

  playHero();

  loadGlobe();
})();
