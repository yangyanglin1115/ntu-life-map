/* =========================================================
   NTU Campus Atlas — Lightweight Native Motion Helpers
   - Distortion Wave transition on deck deal
   - Gooey sliding capsule indicator for #mode-toggle
   - Progressive image blur-to-crisp reveal helper
   ========================================================= */
window.AtlasMotion = (() => {
  const prefersReduced = () =>
    window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const WAVE_PALETTE = {
    food:   { color: "#fb923c", glow: "rgba(251, 146, 60, 0.20)" },
    toilet: { color: "#2dd4bf", glow: "rgba(45, 212, 191, 0.20)" },
    custom: { color: "#fbbf24", glow: "rgba(251, 191, 36, 0.22)" },
    both:   { color: "#fbbf24", glow: "rgba(251, 191, 36, 0.22)" }
  };

  let waveTimer = null;
  function triggerWave(deckId = "food") {
    if (prefersReduced()) return;
    let layer = document.getElementById("deck-wave-layer");
    if (!layer) {
      layer = document.createElement("div");
      layer.id = "deck-wave-layer";
      layer.setAttribute("aria-hidden", "true");
      layer.innerHTML = `<span class="wave-ring r1"></span><span class="wave-ring r2"></span>`;
      document.body.appendChild(layer);
    }
    const pal = WAVE_PALETTE[deckId] || WAVE_PALETTE.food;
    layer.style.setProperty("--wave-color", pal.color);
    layer.style.setProperty("--wave-glow", pal.glow);

    layer.classList.remove("active");
    void layer.offsetWidth; // restart animation cleanly
    layer.classList.add("active");

    clearTimeout(waveTimer);
    waveTimer = setTimeout(() => {
      layer.classList.remove("active");
    }, 760);
  }

  // Gooey sliding capsule for the 10/20 min walk toggle
  let thumbEl = null;
  function syncWalkThumb(animateStretch = false) {
    const toggle = document.getElementById("mode-toggle");
    if (!toggle || toggle.style.display === "none") return;
    const activeBtn = toggle.querySelector(".mode-btn.active");
    if (!activeBtn) return;

    if (!thumbEl) {
      thumbEl = document.createElement("span");
      thumbEl.className = "gooey-pill-thumb";
      thumbEl.setAttribute("aria-hidden", "true");
      toggle.insertBefore(thumbEl, toggle.firstChild);
    }
    const x = activeBtn.offsetLeft - 3;
    const w = activeBtn.offsetWidth;
    if (w <= 0) return;
    thumbEl.style.width = `${w}px`;
    thumbEl.style.setProperty("--pill-x", `${x}px`);
    thumbEl.style.transform = `translate3d(${x}px, 0, 0)`;

    if (animateStretch && !prefersReduced()) {
      thumbEl.classList.remove("stretch");
      void thumbEl.offsetWidth;
      thumbEl.classList.add("stretch");
    }
  }

  // Progressive reveal for newly injected images inside panel / modals
  function enhanceImages(root = document) {
    if (!root || !root.querySelectorAll) return;
    const imgs = root.querySelectorAll(".p-photo img, .fp-img-box img, #lightbox img");
    imgs.forEach(img => {
      if (img.dataset.motionBound) return;
      img.dataset.motionBound = "1";
      const wrap = img.closest(".p-photo, .fp-img-box");

      const markDone = () => {
        img.classList.remove("img-reveal-pending");
        img.classList.add("img-reveal-done");
        if (wrap) wrap.classList.add("img-ready");
      };

      if (img.complete && img.naturalWidth > 0) {
        if (!prefersReduced()) {
          img.classList.add("img-reveal-pending");
          requestAnimationFrame(() => requestAnimationFrame(markDone));
        } else {
          markDone();
        }
      } else {
        img.classList.add("img-reveal-pending");
        img.addEventListener("load", markDone, { once: true });
        img.addEventListener("error", () => {
          if (wrap) wrap.classList.add("img-ready");
        }, { once: true });
      }
    });
  }

  // Re-sync walk pill when active class changes
  function watchWalkToggle() {
    const toggle = document.getElementById("mode-toggle");
    if (!toggle) return;
    const mo = new MutationObserver(() => syncWalkThumb(true));
    toggle.querySelectorAll(".mode-btn").forEach(btn => {
      mo.observe(btn, { attributes: true, attributeFilter: ["class"] });
    });
    requestAnimationFrame(() => syncWalkThumb(false));
    window.addEventListener("resize", () => syncWalkThumb(false));
  }

  document.addEventListener("DOMContentLoaded", () => {
    watchWalkToggle();
    enhanceImages(document);
    const fpWrap = document.getElementById("fpImgContainer");
    if (fpWrap) {
      new MutationObserver(() => enhanceImages(fpWrap)).observe(fpWrap, { childList: true, subtree: true });
    }
  });

  return { triggerWave, syncWalkThumb, enhanceImages };
})();
