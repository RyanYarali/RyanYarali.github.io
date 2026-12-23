/**
 * Main JavaScript - Core Functionality
 * Handles navigation, smooth scrolling, and UI interactions
 */

(function () {
  "use strict";

  // ==================== Current page link ====================
  // The link to the page you are already on (the lit button in the phone
  // dock) scrolls back to the top instead of loading the page again.
  document.addEventListener("click", (e) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey) return;
    const link = e.target.closest && e.target.closest('.tabs a[aria-current="page"]');
    const page = (path) => path.replace(/index\.html$/, "");
    if (!link || link.hash || page(link.pathname) !== page(location.pathname)) return;
    e.preventDefault();
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    window.scrollTo({ top: 0, behavior: calm ? "auto" : "smooth" });
  });

  // Mark document as JS-enabled so CSS can safely apply scroll-reveal states.
  document.documentElement.classList.add("js-ready");

  // ==================== Scroll Reveal ====================
  function show(el) {
    if (el.classList.contains("in-view")) return;
    el.classList.add("in-view");
  }

  function initScrollReveal() {
    document.querySelectorAll(".reveal-group").forEach((group) => {
      Array.from(group.children).forEach((child, index) => {
        child.classList.add("reveal");
        child.style.setProperty("--reveal-index", index);
      });
    });

    const revealElements = document.querySelectorAll(".reveal");

    if (!("IntersectionObserver" in window) || revealElements.length === 0) {
      revealElements.forEach(show);
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            show(entry.target);
            observer.unobserve(entry.target);
          }
        });
      },
      { threshold: 0, rootMargin: "0px 0px -40px 0px" },
    );

    revealElements.forEach((el) => observer.observe(el));

    // Safety net: a very fast scroll (or a jump to an anchor) can carry an
    // element past the viewport between two observer callbacks. Anything the
    // reader has already scrolled to or past is revealed on the next frame,
    // so nothing stays invisible, while content further down still gets its
    // entrance when it arrives.
    let pending = Array.from(revealElements);
    let queued = false;
    function catchUp() {
      queued = false;
      const limit = window.innerHeight;
      pending = pending.filter((el) => {
        if (el.classList.contains("in-view")) return false;
        if (el.getBoundingClientRect().top < limit) {
          show(el);
          observer.unobserve(el);
          return false;
        }
        return true;
      });
      if (!pending.length) window.removeEventListener("scroll", onScrollCatchUp);
    }
    function onScrollCatchUp() {
      if (queued) return;
      queued = true;
      requestAnimationFrame(catchUp);
    }
    window.addEventListener("scroll", onScrollCatchUp, { passive: true });
    window.addEventListener("load", onScrollCatchUp);
  }

  // Run after DOMContentLoaded so content injected by other scripts
  // (e.g. the project list) is present before elements are observed.
  document.addEventListener("DOMContentLoaded", initScrollReveal);

  // ==================== Layout helper ====================
  // On the home page the sections are sticky (story.js stacks them), and the
  // offsetTop of a stuck element reports where it is stuck, not where it sits
  // in the flow. This gives the flow position either way, for the nav, the
  // route and the stacking to share.
  function naturalTop(el) {
    const parent = el.parentElement;
    if (parent && getComputedStyle(el).position === "sticky") {
      let top = parent.getBoundingClientRect().top + window.scrollY;
      for (let n = parent.firstElementChild; n && n !== el; n = n.nextElementSibling) {
        top += n.offsetHeight;
      }
      return top;
    }
    return el.getBoundingClientRect().top + window.scrollY;
  }

  window.siteLayout = { top: naturalTop };

  // ==================== Active Navigation Link ====================
  // Section positions are measured when the layout changes, not on every
  // scroll frame (naturalTop reads computed style).
  const navSections = Array.from(document.querySelectorAll("header[id], section[id]"));
  let navTops = [];
  function measureNav() {
    navTops = navSections.map((s) => naturalTop(s));
  }
  window.addEventListener("load", measureNav);
  window.addEventListener("resize", measureNav, { passive: true });
  if ("ResizeObserver" in window) new ResizeObserver(measureNav).observe(document.body);

  function setActiveNavLink() {
    const sections = navSections;
    const navLinks = document.querySelectorAll('.tabs a[href^="#"]');
    if (navTops.length !== sections.length) measureNav();

    let current = "";

    sections.forEach((section, i) => {
      const sectionTop = navTops[i];
      if (window.pageYOffset + window.innerHeight * 0.4 >= sectionTop) {
        current = section.getAttribute("id");
      }
    });

    navLinks.forEach((link) => {
      const isCurrent = link.getAttribute("href") === `#${current}`;
      link.classList.toggle("active", isCurrent);
      // On the home page every nav link points at this same page, so
      // aria-current marks the section in view rather than sitting on "Home".
      if (isCurrent) link.setAttribute("aria-current", "true");
      else link.removeAttribute("aria-current");
    });
  }

  // ==================== Scroll Handling ====================
  const backToTopBtn = document.getElementById("back-to-top");

  // The button holds the bottom-right corner, which is where the project
  // gallery sets its text, so it steps aside while the gallery is on screen.
  const gallery = document.getElementById("projects");
  let galleryTop = 0;
  let galleryEnd = 0;
  function measureGallery() {
    if (!gallery || !backToTopBtn) return;
    galleryTop = naturalTop(gallery);
    galleryEnd = galleryTop + gallery.offsetHeight;
  }
  window.addEventListener("load", measureGallery);
  window.addEventListener("resize", measureGallery, { passive: true });

  function toggleBackToTop() {
    if (!backToTopBtn) return;
    const y = window.pageYOffset;
    const vh = window.innerHeight;
    if (!galleryEnd) measureGallery();
    const overGallery = galleryEnd > 0 && y + vh > galleryTop + 120 && y + vh * 0.55 < galleryEnd;
    backToTopBtn.classList.toggle("visible", y > 400 && !overGallery);
  }

  // Throttle on animation frames rather than debouncing: the callback reads
  // the scroll position when it runs, so the final position after a fast
  // scroll is always reflected.
  let scrollTicking = false;

  function onScroll() {
    if (scrollTicking) return;
    scrollTicking = true;
    requestAnimationFrame(() => {
      setActiveNavLink();
      toggleBackToTop();
      scrollTicking = false;
    });
  }

  window.addEventListener("scroll", onScroll, { passive: true });
  setActiveNavLink();
  toggleBackToTop();

  // ==================== Image Fallback Handler ====================
  const profileImage = document.querySelector(".about-photo img");

  if (profileImage) {
    profileImage.addEventListener("error", function () {
      const fallback = document.createElement("div");
      fallback.style.cssText = `
        width: 100%;
        height: 100%;
        display: flex;
        align-items: center;
        justify-content: center;
        background: var(--color-surface-2);
        font-family: var(--font-display);
        font-size: 2rem;
        font-weight: 600;
        color: var(--color-text-subtle);
      `;
      fallback.textContent = "RY";
      fallback.setAttribute(
        "aria-label",
        "Ryan Yarali - Profile Photo Placeholder",
      );

      this.parentElement.replaceChild(fallback, this);
    });
  }

  // ==================== Back to Top Button ====================
  if (backToTopBtn) {
    backToTopBtn.addEventListener("click", () => {
      window.scrollTo({
        top: 0,
        behavior: "smooth",
      });
    });
  }
})();
