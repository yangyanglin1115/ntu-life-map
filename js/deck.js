/* =========================================================
   NTU Campus Atlas — 60fps Poker-Card Deck Switcher UI
   Supports desktop fan click/hover, mobile swipe, & keyboard
   ========================================================= */
window.DeckUI = (() => {
  const cards = AtlasConfig.DECK_CARDS;
  let focusedIdx = 0;
  let isOpen = false;
  let touchStartX = null;

  function renderDeck() {
    const stage = document.getElementById("deckStage");
    const dots = document.getElementById("deckDots");
    if (!stage || !dots) return;

    stage.innerHTML = cards.map((c, idx) => `
      <article class="map-card ${c.cardClass}" data-idx="${idx}" data-id="${c.id}" role="button" tabindex="0" aria-label="${AtlasUtil.escapeHtml(c.title)}">
        <span class="card-beam" aria-hidden="true"></span>
        <div class="card-corner">
          <span class="card-suit">${c.suit}</span>
          <span class="card-count-pill">${c.countLabel}</span>
        </div>
        <div class="card-center">
          <div class="card-emblem">${c.iconSvg}</div>
          <h2 class="card-name">${AtlasUtil.escapeHtml(c.title)}</h2>
          <p class="card-desc">${AtlasUtil.escapeHtml(c.desc)}</p>
          <div class="card-chips">
            ${c.chips.map(ch => `<span class="card-chip">${AtlasUtil.escapeHtml(ch)}</span>`).join("")}
          </div>
        </div>
        <div class="card-foot">
          <span>${c.comingSoon ? "COMING SOON" : "NTU ATLAS"}</span>
          <span class="card-play-tag">${c.comingSoon ? "點我許願 →" : "進入地圖 →"}</span>
        </div>
      </article>
    `).join("");

    dots.innerHTML = cards.map((c, idx) =>
      `<button type="button" class="deck-dot" data-idx="${idx}" aria-label="${AtlasUtil.escapeHtml(c.title)}"></button>`
    ).join("");

    stage.querySelectorAll(".map-card").forEach(el => {
      const idx = Number(el.dataset.idx);
      el.addEventListener("click", () => {
        if (idx === focusedIdx) {
          dealFocusedCard();
        } else {
          focusCard(idx);
        }
      });
    });

    dots.querySelectorAll(".deck-dot").forEach(btn => {
      btn.addEventListener("click", () => focusCard(Number(btn.dataset.idx)));
    });

    // Touch swipe support (mobile poker hand flick)
    stage.addEventListener("touchstart", e => {
      touchStartX = e.touches[0].clientX;
    }, { passive: true });
    stage.addEventListener("touchend", e => {
      if (touchStartX === null) return;
      const dx = e.changedTouches[0].clientX - touchStartX;
      touchStartX = null;
      if (Math.abs(dx) > 38) {
        if (dx < 0 && focusedIdx < cards.length - 1) focusCard(focusedIdx + 1);
        else if (dx > 0 && focusedIdx > 0) focusCard(focusedIdx - 1);
      }
    }, { passive: true });

    const dealBtn = document.getElementById("deckDealBtn");
    if (dealBtn) dealBtn.onclick = () => dealFocusedCard();

    layoutFan();
  }

  function layoutFan() {
    const stage = document.getElementById("deckStage");
    if (!stage) return;
    const isNarrow = window.innerWidth <= 640;
    const spreadX = isNarrow ? 76 : 138;
    const cardEls = stage.querySelectorAll(".map-card");

    cardEls.forEach((el, idx) => {
      const offset = idx - focusedIdx;
      const absOff = Math.abs(offset);
      const isFocused = offset === 0;

      const tx = offset * spreadX;
      const ty = isFocused ? -18 : (absOff * 16 + 10);
      const rot = offset * (isNarrow ? 7.5 : 8.5);
      const sc = isFocused ? 1.04 : Math.max(0.84, 0.94 - absOff * 0.05);

      el.style.setProperty("--tx", `${tx}px`);
      el.style.setProperty("--ty", `${ty}px`);
      el.style.setProperty("--rot", `${rot}deg`);
      el.style.setProperty("--sc", sc);
      el.style.zIndex = isFocused ? 30 : (20 - absOff);
      el.classList.toggle("active", isFocused);
    });

    document.querySelectorAll("#deckDots .deck-dot").forEach((d, idx) => {
      d.classList.toggle("active", idx === focusedIdx);
    });

    const dealBtn = document.getElementById("deckDealBtn");
    const activeCard = cards[focusedIdx];
    const covBar = document.getElementById("customOverlayBar");
    if (covBar) {
      const showCov = activeCard && activeCard.id === "custom";
      covBar.classList.toggle("open", showCov);
      if (showCov) renderCustomPicker();
    }
    if (dealBtn && activeCard) {
      if (activeCard.comingSoon) {
        dealBtn.textContent = "許願下一張校園地圖";
      } else if (activeCard.id === "custom") {
        const n = (AtlasState.customLayers || []).length;
        dealBtn.textContent = `套疊已選 ${n} 個圖層`;
      } else {
        dealBtn.textContent = `進入${activeCard.shortName}`;
      }
    }
  }

  function renderCustomPicker() {
    const grid = document.getElementById("covGrid");
    const cntEl = document.getElementById("covCount");
    if (!grid) return;
    const selected = AtlasState.customLayers || ["food", "toilet"];
    const maxN = AtlasConfig.MAX_OVERLAY_LAYERS || 2;
    if (cntEl) cntEl.textContent = `已選 ${selected.length} / ${maxN}（最多 ${maxN} 層）`;

    grid.innerHTML = AtlasConfig.OVERLAY_OPTIONS.map(opt => {
      const isOn = selected.includes(opt.id);
      return `
        <button type="button" class="cov-opt ${isOn ? "on" : ""}" ${opt.ready ? `onclick="DeckUI.toggleOverlayLayer('${opt.id}')"` : "disabled"}>
          <span class="cov-chk">✓</span>
          <span class="cov-dot" style="background:${opt.color}"></span>
          <span style="min-width:0;">
            <div class="cov-name">${AtlasUtil.escapeHtml(opt.name)}</div>
            <div class="cov-sub">${AtlasUtil.escapeHtml(opt.sub)}</div>
          </span>
        </button>`;
    }).join("");
  }

  function toggleOverlayLayer(layerId) {
    const maxN = AtlasConfig.MAX_OVERLAY_LAYERS || 2;
    let list = Array.isArray(AtlasState.customLayers) ? AtlasState.customLayers.slice() : ["food", "toilet"];
    if (list.includes(layerId)) {
      if (list.length <= 1) {
        return AtlasUtil.showToast("至少需保留 1 個圖層喔！");
      }
      list = list.filter(id => id !== layerId);
    } else {
      if (list.length >= maxN) {
        return AtlasUtil.showToast(`最多只能同時套疊 ${maxN} 個圖層！請先取消其中 1 層`);
      }
      list.push(layerId);
    }
    AtlasState.customLayers = list;
    localStorage.setItem("ntu_atlas_custom_layers_v1", JSON.stringify(list));
    renderCustomPicker();
    const dealBtn = document.getElementById("deckDealBtn");
    if (dealBtn) dealBtn.textContent = `套疊已選 ${list.length} 個圖層`;
  }

  function focusCard(idx) {
    focusedIdx = Math.max(0, Math.min(cards.length - 1, idx));
    layoutFan();
  }

  function dealFocusedCard() {
    const card = cards[focusedIdx];
    if (!card) return;
    if (card.comingSoon) {
      close();
      App.openAbout(true);
      return;
    }

    const stage = document.getElementById("deckStage");
    const activeEl = stage?.querySelector(`.map-card[data-idx="${focusedIdx}"]`);
    if (activeEl) activeEl.classList.add("dealing");

    // Distortion wave transition matching the dealt card's accent color
    if (window.AtlasMotion) AtlasMotion.triggerWave(card.id);

    // Optional native haptic feedback if running inside Capacitor or supported browser
    try { if (navigator.vibrate) navigator.vibrate(12); } catch (e) {}

    setTimeout(() => {
      if (activeEl) activeEl.classList.remove("dealing");
      close();
      App.switchDeck(card.id, true);
    }, 220);
  }

  function open(initialDeckId = null) {
    const targetId = initialDeckId || AtlasState.activeDeck || "food";
    const found = cards.findIndex(c => c.id === targetId);
    focusedIdx = found >= 0 ? found : 0;
    isOpen = true;
    const isStandalone = window.navigator.standalone === true || window.matchMedia("(display-mode: standalone)").matches;
    const tipEl = document.getElementById("iosA2hsTip");
    const stepsEl = document.getElementById("iosA2hsSteps");
    if (tipEl) tipEl.style.display = isStandalone ? "none" : "inline-flex";
    if (stepsEl) stepsEl.classList.remove("open");
    const overlay = document.getElementById("deck-overlay");
    if (overlay) {
      overlay.classList.add("open");
      layoutFan();
    }
  }

  function toggleIosGuide() {
    const stepsEl = document.getElementById("iosA2hsSteps");
    if (stepsEl) stepsEl.classList.toggle("open");
  }

  function close() {
    isOpen = false;
    const overlay = document.getElementById("deck-overlay");
    if (overlay) overlay.classList.remove("open");
  }

  window.addEventListener("resize", () => { if (isOpen) layoutFan(); });
  document.addEventListener("keydown", e => {
    if (!isOpen) return;
    if (e.key === "ArrowRight") { e.preventDefault(); focusCard(focusedIdx + 1); }
    else if (e.key === "ArrowLeft") { e.preventDefault(); focusCard(focusedIdx - 1); }
    else if (e.key === "Enter") { e.preventDefault(); dealFocusedCard(); }
    else if (e.key === "Escape") { e.preventDefault(); close(); }
  });

  return { renderDeck, open, close, focusCard, toggleIosGuide, toggleOverlayLayer, isOpen: () => isOpen };
})();
