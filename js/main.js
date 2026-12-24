/* =========================================================
   NTU Campus Atlas — Main Application Orchestrator
   Unifies Ribbon, Search, Legend, Panel, Modals, Deck & PWA
   ========================================================= */
window.App = (() => {
  // Apply saved theme immediately
  if (!AtlasConfig.THEMES.some(t => t.id === AtlasState.theme)) AtlasState.theme = "terracotta";
  document.documentElement.setAttribute("data-theme", AtlasState.theme);

  function closeMenus() {
    ["filterMenu", "layerMenu"].forEach(id => document.getElementById(id)?.classList.remove("open"));
    ["filterBtn", "layerBtn"].forEach(id => document.getElementById(id)?.classList.remove("open"));
  }

  function toggleMenu(btnId, menuId) {
    const m = document.getElementById(menuId), b = document.getElementById(btnId);
    if (!m || !b) return;
    const willOpen = !m.classList.contains("open");
    closeMenus();
    if (willOpen) { m.classList.add("open"); b.classList.add("open"); }
  }

  function openPanel(title, html, barColor = "") {
    document.getElementById("panel-name").textContent = title;
    document.getElementById("panel-body").innerHTML = html;
    document.getElementById("panel-bar").style.background = barColor
      ? `linear-gradient(90deg, ${barColor}, var(--navy))`
      : "linear-gradient(90deg, var(--blue) 0%, var(--blue-dark) 100%)";
    document.getElementById("panel").classList.add("open");
    if (window.innerWidth <= 720) document.getElementById("mobile-backdrop").classList.add("open");
    if (window.AtlasMotion) AtlasMotion.enhanceImages(document.getElementById("panel-body"));
  }

  function closePanel() {
    document.getElementById("panel").classList.remove("open");
    document.getElementById("mobile-backdrop").classList.remove("open");
  }

  function openLightbox(src, credit = "") {
    document.getElementById("lightboxImg").src = src;
    const cEl = document.getElementById("lightboxCredit");
    cEl.textContent = credit ? `來源：${credit}` : "";
    cEl.style.display = credit ? "inline-block" : "none";
    document.getElementById("lightbox").classList.add("open");
    if (window.AtlasMotion) AtlasMotion.enhanceImages(document.getElementById("lightbox"));
  }

  function closeLightbox() {
    document.getElementById("lightbox").classList.remove("open");
  }

  function resetView() {
    closeMenus();
    closePanel();
    MapEngine.map.flyTo([25.0175, 121.5382], 15, { duration: 0.6 });
  }

  function setTheme(id) {
    if (!AtlasConfig.THEMES.some(t => t.id === id)) return;
    AtlasState.theme = id;
    document.documentElement.setAttribute("data-theme", id);
    localStorage.setItem("ntu_atlas_theme_v1", id);
    renderLayerMenu();
    const found = AtlasConfig.THEMES.find(t => t.id === id);
    AtlasUtil.showToast(`已切換配色：${found.name}`);
  }

  function getActiveLayerIds() {
    if (AtlasState.activeDeck === "food") return ["food"];
    if (AtlasState.activeDeck === "toilet") return ["toilet"];
    const valid = (AtlasState.customLayers || ["food", "toilet"]).filter(id => id === "food" || id === "toilet");
    return valid.length ? valid.slice(0, AtlasConfig.MAX_OVERLAY_LAYERS || 2) : ["food", "toilet"];
  }

  // Switch active deck card ("food" | "toilet" | "custom")
  async function switchDeck(deckId, fromUserDeal = false) {
    if (deckId === "both") deckId = "custom";
    if (!["food", "toilet", "custom"].includes(deckId)) deckId = "food";
    AtlasState.activeDeck = deckId;
    localStorage.setItem("ntu_atlas_deck_v1", deckId);
    if (fromUserDeal) {
      AtlasState.hasChosenDeck = true;
      localStorage.setItem("ntu_atlas_deck_seen_v1", "1");
    }
    AtlasUtil.updateUrlLayer(deckId);
    closePanel();
    closeMenus();

    const activeIds = getActiveLayerIds();
    const hasFood = activeIds.includes("food");
    const hasToilet = activeIds.includes("toilet");
    const isDual = activeIds.length > 1;

    const cardMeta = AtlasConfig.DECK_CARDS.find(c => c.id === deckId) || AtlasConfig.DECK_CARDS[0];
    document.getElementById("activeDeckName").textContent = deckId === "custom" ? `自選套疊 (${activeIds.length})` : cardMeta.shortName;
    document.getElementById("logoTagline").textContent = cardMeta.tagline;

    const searchInput = document.getElementById("searchInput");
    searchInput.placeholder = isDual
      ? "搜尋餐廳、館舍或廁所…（按 /）"
      : (hasToilet ? "搜尋館舍、性別友善、免治馬桶…（按 /）" : "搜尋店名、料理或路名…（按 /）");

    // Toggle 10/20 walk pill visibility
    const walkToggle = document.getElementById("mode-toggle");
    if (walkToggle) {
      walkToggle.style.display = hasFood ? "flex" : "none";
      if (hasFood && window.AtlasMotion) requestAnimationFrame(() => AtlasMotion.syncWalkThumb(false));
    }
    const mobileExtra = document.getElementById("mobileExtraLbl");
    if (mobileExtra) mobileExtra.textContent = !hasFood ? "跳轉校區" : `${AtlasState.food.maxWalkMin} 分內`;

    // Lazy load required JSON(s)
    if (hasFood) await FoodLayer.ensureLoaded();
    if (hasToilet) await ToiletLayer.ensureLoaded();

    refreshActiveLayers();
    if (fromUserDeal) {
      AtlasUtil.showToast(deckId === "custom" ? `已套疊 ${activeIds.length} 個圖層` : `已切換至：${cardMeta.title}`);
    }
  }

  function refreshActiveLayers() {
    const activeIds = getActiveLayerIds();
    const hasFood = activeIds.includes("food");
    const hasToilet = activeIds.includes("toilet");
    const isDual = activeIds.length > 1;

    if (hasFood) FoodLayer.render(isDual); else FoodLayer.hide();
    if (hasToilet) ToiletLayer.render(isDual); else ToiletLayer.hide();

    renderRibbon();
    renderLegend();
    updateVisibleBadge();
    if (document.getElementById("filterMenu")?.classList.contains("open")) renderFilterMenu();
  }

  function updateVisibleBadge() {
    const activeIds = getActiveLayerIds();
    const count = (activeIds.includes("food") ? AtlasState.food.visible.length : 0)
      + (activeIds.includes("toilet") ? AtlasState.toilet.visible.length : 0);
    const el = document.getElementById("visibleCount");
    if (el) el.textContent = count;
  }

  // Dynamic Filter Ribbon
  function renderRibbon() {
    const wrap = document.getElementById("ribbonScroll");
    if (!wrap) return;
    const activeIds = getActiveLayerIds();
    const hasFood = activeIds.includes("food");
    const hasToilet = activeIds.includes("toilet");
    const isDual = activeIds.length > 1;

    if (hasToilet && !hasFood) {
      const tf = AtlasState.toilet.filter;
      const items = [
        ["all", "全部廁所", ""],
        ["性別友善廁所", "性別友善", "#7c3aed"],
        ["無障礙廁所", "無障礙", "#0d9488"],
        ["免治馬桶", "免治馬桶", "#0284c7"],
        ["哺集乳室", "哺集乳室", "#d97706"],
        ["24h", "24H 開放", "#15803d"],
        ["rated4", "4★ 以上", "#eab308"]
      ];
      wrap.innerHTML = items.map(([key, lbl, col]) => `
        <button type="button" class="rib-chip ${tf === key ? "active" : ""}" onclick="ToiletLayer.setFilter('${key}')">
          ${col ? `<span class="z-sq" style="background:${col}"></span>` : ""}${lbl}
        </button>
      `).join("") + `
        <div class="rib-sep"></div>
        <button type="button" class="rib-chip" onclick="MapEngine.flyCampus('main')">校總區</button>
        <button type="button" class="rib-chip" onclick="MapEngine.flyCampus('shuiyuan')">水源</button>
        <button type="button" class="rib-chip" onclick="MapEngine.flyCampus('downtown')">城中/醫學院</button>
      `;
      return;
    }

    const f = AtlasState.food;
    const openLbl = f.previewTime ? (f.openOnly ? `${f.previewTime} 營業中` : `時段 ${f.previewTime}`) : "營業中";
    const mealLbl = f.mealOnly ? "正餐/早午餐 ✓" : "只看正餐";

    let html = `
      <div class="rib-group">
        ${[["ALL", "全部", ""], ["校內", "校內", "var(--z-campus)"], ["118巷", "118巷", "var(--z-118)"], ["公館", "公館", "var(--z-gongguan)"], ["溫州街", "溫州街", "var(--z-wenzhou)"]].map(([z, lbl, col]) =>
          `<button class="rib-seg ${f.zone === z ? "active" : ""}" onclick="FoodLayer.setZone('${z}')">${col ? `<span class="z-sq" style="background:${col}"></span>` : ""}${lbl}</button>`
        ).join("")}
      </div>
      <div class="rib-sep"></div>
      <button class="tb-btn rib-open-btn ${f.openOnly ? "on-live" : ""}" type="button" onclick="FoodLayer.toggleOpenOnly()">
        <span class="open-dot"></span><span>${openLbl}</span>
      </button>
      <button class="tb-btn rib-open-btn ${f.mealOnly ? "on-live" : ""}" type="button" onclick="FoodLayer.toggleMealOnly()">
        <span>${mealLbl}</span>
      </button>
    `;

    if (isDual) {
      const tf = AtlasState.toilet.filter;
      html += `
        <div class="rib-sep"></div>
        <button class="rib-chip ${tf === "性別友善廁所" ? "active" : ""}" onclick="ToiletLayer.setFilter(AtlasState.toilet.filter==='性別友善廁所'?'all':'性別友善廁所')"><span class="z-sq" style="background:#7c3aed"></span>性別友善廁所</button>
        <button class="rib-chip ${tf === "無障礙廁所" ? "active" : ""}" onclick="ToiletLayer.setFilter(AtlasState.toilet.filter==='無障礙廁所'?'all':'無障礙廁所')"><span class="z-sq" style="background:#0d9488"></span>無障礙廁所</button>
        <button class="rib-chip ${tf === "免治馬桶" ? "active" : ""}" onclick="ToiletLayer.setFilter(AtlasState.toilet.filter==='免治馬桶'?'all':'免治馬桶')"><span class="z-sq" style="background:#0284c7"></span>免治馬桶</button>
      `;
    } else {
      html += `<div class="rib-sep"></div>` + AtlasConfig.FOOD_CAT_LIST.map(c => {
        const ico = FoodLayer.TYPE_COLORS[c]
          ? `<span class="lg-shape ${FoodLayer.TYPE_SHAPES[c]}" style="background:${FoodLayer.TYPE_COLORS[c]}"></span>`
          : "";
        return `<button type="button" class="rib-chip ${f.cat === c ? "active" : ""}" onclick="FoodLayer.setCat(AtlasState.food.cat==='${c}'?'ALL':'${c}')">${ico}${AtlasUtil.escapeHtml(c)}</button>`;
      }).join("");
    }
    wrap.innerHTML = html;
  }

  // Dynamic Legend
  function renderLegend() {
    const el = document.getElementById("legend");
    if (!el) return;
    const activeIds = getActiveLayerIds();
    const hasFood = activeIds.includes("food");
    const hasToilet = activeIds.includes("toilet");
    const isDual = activeIds.length > 1;

    if (hasToilet && !hasFood) {
      const counts = {};
      AtlasState.toilet.visible.forEach(feat => {
        const meta = ToiletLayer.getPrimaryMeta(feat);
        counts[meta.label] = (counts[meta.label] || 0) + 1;
      });
      const rows = Object.entries(ToiletLayer.CAT_META).map(([k, m]) => {
        const isAct = AtlasState.toilet.filter === k;
        return `<div class="lg-row ${isAct ? "active" : ""}" onclick="ToiletLayer.setFilter(AtlasState.toilet.filter==='${k}'?'all':'${k}')">
          <span class="lg-shape rounded-sq" style="background:${m.color}"></span>
          <span class="lg-lbl">${AtlasUtil.escapeHtml(m.label)}</span>
          <span class="lg-cnt">${counts[m.label] || 0}</span>
        </div>`;
      }).join("");
      el.innerHTML = `<div class="lg-head"><span>廁所類型圖例</span><span style="color:var(--blue)">${AtlasState.toilet.visible.length} 處</span></div>${rows}`;
      return;
    }

    if (isDual) {
      el.innerHTML = `
        <div class="lg-head"><span>自選套疊圖例</span><span style="color:var(--blue)">${AtlasState.food.visible.length + AtlasState.toilet.visible.length} 處</span></div>
        <div class="lg-sec">美食點位（圓 / 菱 / 方）</div>
        <div class="lg-row" onclick="App.switchDeck('food',true)"><span class="lg-shape circle" style="background:#c2410c"></span><span class="lg-lbl">餐廳與飲品</span><span class="lg-cnt">${AtlasState.food.visible.length}</span></div>
        <div class="lg-sec">校內廁所（圓角方標）</div>
        <div class="lg-row" onclick="App.switchDeck('toilet',true)"><span class="lg-shape rounded-sq" style="background:#7c3aed"></span><span class="lg-lbl">性別友善 / 無障礙 / 一般</span><span class="lg-cnt">${AtlasState.toilet.visible.length}</span></div>
      `;
      return;
    }

    // Food legend
    const counts = {};
    AtlasState.food.visible.forEach(f => {
      const k = f.properties.primary_category || "飯食便當";
      counts[k] = (counts[k] || 0) + 1;
    });
    const groups = ["正餐・早午餐", "咖啡・飲品甜點"];
    const rowsHtml = groups.map(grp => {
      const items = AtlasConfig.FOOD_TYPES.filter(t => t.group === grp);
      return `<div class="lg-sec">${grp}</div>` + items.map(t => {
        const isAct = AtlasState.food.cat === t.id;
        const isDim = (AtlasState.food.cat !== "ALL" && !isAct) || (AtlasState.food.mealOnly && grp !== "正餐・早午餐");
        return `<div class="lg-row ${isAct ? "active" : ""} ${isDim ? "dim" : ""}" onclick="FoodLayer.setCat(AtlasState.food.cat==='${t.id}'?'ALL':'${t.id}')">
          <span class="lg-shape ${t.shape}" style="background:${t.color}"></span>
          <span class="lg-lbl">${AtlasUtil.escapeHtml(t.label)}</span>
          <span class="lg-cnt">${counts[t.id] || 0}</span>
        </div>`;
      }).join("");
    }).join("");
    el.innerHTML = `<div class="lg-head"><span>餐廳類型圖例</span><span style="color:var(--blue)">${AtlasState.food.visible.length} 家</span></div>${rowsHtml}`;
  }

  // Advanced Filter Menu
  function renderFilterMenu() {
    const activeIds = getActiveLayerIds();
    const scroll = document.getElementById("filterScroll");
    const actions = document.getElementById("filterMenuActions");
    if (!scroll || !actions) return;

    if (activeIds.length === 1 && activeIds[0] === "toilet") {
      document.getElementById("filterMenuHead").textContent = "廁所條件與校區";
      actions.innerHTML = `<button class="lm-action-btn" onclick="ToiletLayer.setFilter('all');App.closeMenus()">重設條件</button>`;
      scroll.innerHTML = `
        <div class="lm-sec">設施分類</div>
        ${[["all", "全部廁所"], ["性別友善廁所", "性別友善廁所"], ["無障礙廁所", "無障礙廁所"], ["免治馬桶", "有免治馬桶"], ["哺集乳室", "哺集乳室"], ["24h", "24H 開放"], ["rated4", "4★ 以上高評價"]].map(([k, lbl]) =>
          `<div class="lm-row ${AtlasState.toilet.filter === k ? "on" : ""}" onclick="ToiletLayer.setFilter('${k}')"><span class="lm-check">✓</span><span class="lm-label">${lbl}</span></div>`
        ).join("")}
      `;
      return;
    }

    document.getElementById("filterMenuHead").textContent = "美食進階條件與時段預覽";
    actions.innerHTML = `
      <button class="lm-action-btn" onclick="FoodLayer.resetFilters()">重設全部</button>
      <button class="lm-action-btn" onclick="FoodLayer.setWalkLimit(10)">10 分內</button>
      <button class="lm-action-btn" onclick="FoodLayer.setWalkLimit(20)">20 分內</button>
    `;
    const f = AtlasState.food;
    const clk = FoodLayer.getEffectiveClock();
    const prices = [["ALL", "不限價位"], ["$", "$（百元上下）"], ["$$", "$$（130–280元）"], ["$$$", "$$$（280元以上）"]];
    const timeSlots = [[null, "現在"], ["08:00", "早八 08:00"], ["12:00", "午餐 12:00"], ["15:30", "下午 15:30"], ["18:30", "晚餐 18:30"], ["23:30", "宵夜 23:30"]];
    scroll.innerHTML = `
      <div class="lm-sec">用餐情境篩選</div>
      <div class="lm-row ${f.mealOnly ? "on" : ""}" onclick="FoodLayer.toggleMealOnly()"><span class="lm-check">✓</span><div><div class="lm-label">只看正餐與早午餐</div><div class="lm-sub">排除純咖啡廳與手搖甜品</div></div></div>
      <div class="lm-sec">營業時段（${clk.isPreview ? "預覽 " + clk.label : "目前 " + clk.label}）</div>
      <div class="lm-row ${f.openOnly ? "on" : ""}" onclick="FoodLayer.toggleOpenOnly()"><span class="lm-check">✓</span><span class="lm-label">僅顯示營業中店家</span></div>
      <div class="time-chip-grid">
        ${timeSlots.map(([v, lbl]) => `<button type="button" class="time-chip ${f.previewTime === v ? "on" : ""}" onclick="FoodLayer.setPreviewTime(${v ? `'${v}'` : "null"})">${lbl}</button>`).join("")}
      </div>
      <div class="lm-sec">價位區間</div>
      ${prices.map(([k, lbl]) => `<div class="lm-row ${f.price === k ? "on" : ""}" onclick="FoodLayer.setPrice('${k}')"><span class="lm-check">✓</span><span class="lm-label">${lbl}</span></div>`).join("")}
    `;
  }

  // Unified Settings / Theme / Layers Menu
  function renderLayerMenu() {
    const el = document.getElementById("layerScroll");
    if (!el) return;
    el.innerHTML = `
      <div class="lm-sec">校園地圖切換</div>
      <div class="lm-row" onclick="App.closeMenus(); DeckUI.open()">
        <span class="lm-label" style="color:var(--blue);">切換地圖或自選套疊</span>
        <span class="sug-badge">${(AtlasConfig.DECK_CARDS.find(c => c.id === AtlasState.activeDeck) || {}).shortName || ""}</span>
      </div>
      <div class="lm-sec">畫面配色主題</div>
      <div class="theme-grid">
        ${AtlasConfig.THEMES.map(t => `<button type="button" class="theme-card ${AtlasState.theme === t.id ? "on" : ""}" onclick="App.setTheme('${t.id}')">
          <div class="theme-swatches">${t.swatches.map(s => `<span style="background:${s}"></span>`).join("")}</div>
          <div><div class="theme-name">${t.name}</div><div class="theme-sub">${t.sub}</div></div>
        </button>`).join("")}
      </div>
      <div class="lm-sec">底圖樣式</div>
      ${MapEngine.BASEMAPS.map((b, i) => `<div class="lm-row ${AtlasState.basemapIdx === i ? "on" : ""}" onclick="MapEngine.setBasemap(${i});App.renderLayerMenu()"><span class="lm-check">✓</span><div><div class="lm-label">${b.name}</div><div class="lm-sub">${b.sub}</div></div></div>`).join("")}
      <div class="lm-sec">共用校園圖層</div>
      <div class="lm-row ${AtlasState.showBuildings ? "on" : ""}" onclick="MapEngine.toggleBuildings();App.renderLayerMenu()"><span class="lm-check">✓</span><div><div class="lm-label">臺大 301 棟建物輪廓與標註</div><div class="lm-sub">放大至街道層級自動顯示館名</div></div></div>
      <div class="lm-row ${AtlasState.showGates ? "on" : ""}" onclick="MapEngine.toggleGates();App.renderLayerMenu()"><span class="lm-check">✓</span><div><div class="lm-label">臺大校門出入口標記</div><div class="lm-sub">顯示 G1–G10 校門位置</div></div></div>
      <div class="lm-sec">資料與回饋</div>
      <div class="lm-row" onclick="App.closeMenus(); App.openExport()"><span class="lm-label">匯出地圖資料（CSV / GeoJSON）</span></div>
      <div class="lm-row" onclick="App.closeMenus(); App.forceRefreshApp()"><span class="lm-label">檢查並更新至最新版</span><span class="lm-sub">重新整理</span></div>
      <div class="lm-row" onclick="App.closeMenus(); App.openAbout()"><span class="lm-label">關於本站、許願新圖層與回饋</span></div>
    `;
  }

  // Unified Nearby List
  function openNearby() {
    const ref = AtlasState.userLatLng || [MapEngine.map.getCenter().lat, MapEngine.map.getCenter().lng];
    const activeIds = getActiveLayerIds();
    const isDual = activeIds.length > 1;
    let items = [];
    if (activeIds.includes("food")) {
      items.push(...AtlasState.food.visible.map(f => ({
        kind: "food", id: f.properties.feature_id, name: f.properties.name,
        sub: `${f.properties.zone} · ${f.properties.price_range || f.properties.price_tier || ""}`,
        d: AtlasUtil.haversineM(ref[0], ref[1], f.geometry.coordinates[1], f.geometry.coordinates[0])
      })));
    }
    if (activeIds.includes("toilet")) {
      items.push(...AtlasState.toilet.visible.map(f => ({
        kind: "toilet", id: f.properties.feature_id, name: f.properties.name || f.properties.building,
        sub: `${ToiletLayer.getPrimaryMeta(f).label}${f.properties.is_24h === "是" ? " · 24H" : ""}`,
        d: AtlasUtil.haversineM(ref[0], ref[1], f.geometry.coordinates[1], f.geometry.coordinates[0])
      })));
    }
    items.sort((a, b) => a.d - b.d);
    const top = items.slice(0, 12);
    const rows = top.map(it => `
      <div class="sug-item" onclick="${it.kind === "food" ? `FoodLayer.selectById('${it.id}')` : `ToiletLayer.selectById('${it.id}')`}">
        <div>
          <div class="sug-title">${isDual ? `<span class="sug-kind ${it.kind}">${it.kind === "food" ? "美食" : "廁所"}</span>` : ""}${AtlasUtil.escapeHtml(it.name)}</div>
          <div class="sug-sub">${AtlasUtil.escapeHtml(it.sub)}</div>
        </div>
        <span class="sug-badge">${AtlasUtil.formatDist(it.d)}</span>
      </div>`).join("");
    const titlePrefix = AtlasState.userLatLng ? "離你最近" : "離畫面中心最近";
    openPanel(`${titlePrefix}的地點`, `<div class="p-section-rows">${rows || '<div class="p-row">目前條件下無符合地點</div>'}</div>`);
  }

  // Unified Ranking Panel
  function openRanking(tab = null) {
    const mode = tab || (AtlasState.activeDeck === "toilet" ? "toilet" : "food");
    const switcher = `
      <div class="seg-tabs">
        <button class="seg-tab ${mode === "food" ? "active" : ""}" onclick="App.openRanking('food')">美食好評榜</button>
        <button class="seg-tab ${mode === "toilet" ? "active" : ""}" onclick="App.openRanking('toilet')">廁所好評榜</button>
        <button class="seg-tab ${mode === "bidet" ? "active" : ""}" onclick="App.openRanking('bidet')">免治馬桶榜</button>
      </div>`;

    if (mode === "food") {
      FoodLayer.ensureLoaded().then(() => {
        const ranked = FoodLayer.getAllFeatures().map(f => ({ f, r: FoodLayer.getRatingSummary(f.properties.feature_id) }))
          .sort((a, b) => (b.r.avg - a.r.avg) || (b.r.count - a.r.count) || ((b.f.properties.gmaps_rating || 0) - (a.f.properties.gmaps_rating || 0))).slice(0, 12);
        const rows = ranked.map(({ f, r }, i) => `
          <div class="sug-item" onclick="FoodLayer.selectById('${f.properties.feature_id}')">
            <div><div class="sug-title">#${i + 1} ${AtlasUtil.escapeHtml(f.properties.name)}</div><div class="sug-sub">${AtlasUtil.escapeHtml(f.properties.zone)} · ${AtlasUtil.escapeHtml(f.properties.signature_dish || "")}</div></div>
            <span class="sug-badge">${r.count ? `★ ${r.avg} (${r.count})` : (f.properties.gmaps_rating ? `G ${f.properties.gmaps_rating}★` : "搶頭香")}</span>
          </div>`).join("");
        openPanel("校園好評排行榜", `${switcher}<div class="p-section-rows">${rows}</div>`, "#c2410c");
      });
    } else {
      ToiletLayer.ensureLoaded().then(() => {
        const enriched = ToiletLayer.getAllFeatures().map(f => ({ f, st: ToiletLayer.getStats(f.properties.feature_id) }));
        const list = mode === "bidet"
          ? enriched.filter(x => x.st.tagCounts["有免治馬桶"] > 0).sort((a, b) => (b.st.tagCounts["有免治馬桶"] - a.st.tagCounts["有免治馬桶"]) || (b.st.avg - a.st.avg)).slice(0, 15)
          : enriched.filter(x => x.st.count > 0).sort((a, b) => (b.st.avg - a.st.avg) || (b.st.count - a.st.count)).slice(0, 12);
        const rows = list.map(({ f, st }, i) => `
          <div class="sug-item" onclick="ToiletLayer.selectById('${f.properties.feature_id}')">
            <div><div class="sug-title">#${i + 1} ${AtlasUtil.escapeHtml(f.properties.name || f.properties.building)}</div><div class="sug-sub">${AtlasUtil.escapeHtml(ToiletLayer.getPrimaryMeta(f, st).label)}</div></div>
            <span class="sug-badge">★ ${st.avg.toFixed(1)} (${st.count})</span>
          </div>`).join("");
        openPanel("校園好評排行榜", `${switcher}<div class="p-section-rows">${rows || '<div class="p-row">尚無評分紀錄，歡迎成為第一位評分的臺大人！</div>'}</div>`, "#0d9488");
      });
    }
  }

  // Unified Add Point Flow
  function startAddPoint(kind = null) {
    closePanel();
    const activeIds = getActiveLayerIds();
    if (!kind && activeIds.length > 1) {
      openPanel("參與式新增點位", `
        <p style="font-size:0.82rem;color:var(--muted);margin-bottom:12px;">請先選擇要新增哪一種校園生活點位：</p>
        <div class="p-actions">
          <button class="btn primary" onclick="App.startAddPoint('food')">＋ 推薦新美食</button>
          <button class="btn navy" onclick="App.startAddPoint('toilet')">＋ 新增遺漏廁所</button>
        </div>
      `);
      return;
    }
    const target = kind || (AtlasState.activeDeck === "toilet" ? "toilet" : "food");
    AtlasState.pickingNewPoint = target;
    document.getElementById("map").classList.add("add-mode");
    AtlasUtil.showToast(`請直接在地圖上點擊要新增「${target === "food" ? "美食店家" : "校內廁所"}」的位置！`, 3500);
  }

  MapEngine.map.on("click", e => {
    document.getElementById("searchDropdown").style.display = "none";
    if (!AtlasState.pickingNewPoint) return;
    const kind = AtlasState.pickingNewPoint;
    AtlasState.pickingNewPoint = null;
    document.getElementById("map").classList.remove("add-mode");
    const lat = +e.latlng.lat.toFixed(5), lon = +e.latlng.lng.toFixed(5);
    if (kind === "food") FoodLayer.openAddForm(lat, lon);
    else ToiletLayer.openAddForm(lat, lon);
  });

  function openQuickModeOrCampus() {
    if (AtlasState.activeDeck === "toilet") {
      openPanel("快速跳轉校區", `
        <div class="p-actions">
          <button class="btn primary" onclick="MapEngine.flyCampus('main');App.closePanel()">校總區</button>
          <button class="btn" onclick="MapEngine.flyCampus('shuiyuan');App.closePanel()">水源校區</button>
          <button class="btn" onclick="MapEngine.flyCampus('downtown');App.closePanel()">城中/醫學院</button>
        </div>
      `);
    } else {
      FoodLayer.setWalkLimit(AtlasState.food.maxWalkMin === 20 ? 10 : 20);
    }
  }

  function openExport() {
    openPanel("匯出校園圖資", `
      <div class="p-section-header">臺大美食地圖（316+ 處）</div>
      <div class="p-actions">
        <button class="btn primary" onclick="FoodLayer.ensureLoaded().then(()=>FoodLayer.exportData('csv'))">美食 CSV</button>
        <button class="btn" onclick="FoodLayer.ensureLoaded().then(()=>FoodLayer.exportData('geojson'))">美食 GeoJSON</button>
      </div>
      <div class="p-section-header">臺大廁所地圖（214+ 處）</div>
      <div class="p-actions">
        <button class="btn navy" onclick="ToiletLayer.ensureLoaded().then(()=>ToiletLayer.exportData('csv'))">廁所 CSV</button>
        <button class="btn" onclick="ToiletLayer.ensureLoaded().then(()=>ToiletLayer.exportData('geojson'))">廁所 GeoJSON</button>
      </div>
    `);
  }

  function openAbout(focusWish = false) {
    openPanel(focusWish ? "許願下一個校園圖層" : "關於臺大校園生活地圖", `
      <div class="p-section-rows">
        <div class="p-row"><span class="p-row-lbl">整合架構</span><span class="p-row-val">單一 Leaflet 空間引擎＋多圖層切換架構（PWA／App 擴充就緒）</span></div>
        <div class="p-row"><span class="p-row-lbl">資料規模</span><span class="p-row-val">316 處校內外餐飲 ＋ 214 處校內廁所 ＋ 301 棟官方建物輪廓</span></div>
        <div class="p-row"><span class="p-row-lbl">雲端共編</span><span class="p-row-val">完整保留美食與廁所各自既有雲端評分資料庫</span></div>
      </div>
      <div class="p-section-header">${focusWish ? "許願下一個校園圖層" : "回報問題或許願新圖層"}</div>
      <div class="exp-card">
        <textarea id="fbText" class="field" rows="3" placeholder="${focusWish ? "最希望接下來新增什麼地圖？（例：飲水機地圖、插座讀書點、下雨遮雨動線…）" : "發現店家歇業、位置偏差或想許願新功能？"}"></textarea>
        <button class="btn navy" style="width:100%;" onclick="App.sendFeedback()">送出許願／回饋</button>
      </div>
    `);
  }

  async function sendFeedback() {
    const txt = document.getElementById("fbText")?.value.trim();
    if (!txt) return AtlasUtil.showToast("請輸入回饋或許願內容");
    try {
      await fetch(AtlasConfig.FOOD_API_URL, {
        method: "POST", mode: "no-cors",
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: JSON.stringify({ action: "addReview", feature_id: "__SITE_FEEDBACK__", author: "臺大生活地圖訪客", overall: 5, comment: txt, time: new Date().toISOString() })
      });
    } catch (e) {}
    closePanel();
    AtlasUtil.showToast("感謝你的回饋與許願！");
  }

  function copyShareLink(layer, fid) {
    const url = `${location.origin}${location.pathname}?layer=${encodeURIComponent(layer)}&id=${encodeURIComponent(fid)}`;
    navigator.clipboard?.writeText(url).then(() => AtlasUtil.showToast("已複製直達連結！")).catch(() => AtlasUtil.showToast(url));
  }

  // Unified Search Binding
  const searchInput = document.getElementById("searchInput");
  const searchClear = document.getElementById("searchClear");
  const searchDropdown = document.getElementById("searchDropdown");

  searchInput.addEventListener("input", () => {
    AtlasState.query = searchInput.value.trim();
    searchClear.style.display = AtlasState.query ? "flex" : "none";
    refreshActiveLayers();
    if (!AtlasState.query) { searchDropdown.style.display = "none"; return; }

    const activeIds = getActiveLayerIds();
    const isDual = activeIds.length > 1;
    const hits = [];
    if (activeIds.includes("food")) {
      AtlasState.food.visible.slice(0, isDual ? 5 : 8).forEach(f => {
        hits.push({
          kind: "food", id: f.properties.feature_id, name: f.properties.name,
          sub: `${f.properties.zone} · ${f.properties.signature_dish || ""}`,
          badge: f.properties.walk_min_gis != null ? `${f.properties.walk_min_gis}分` : ""
        });
      });
    }
    if (activeIds.includes("toilet")) {
      AtlasState.toilet.visible.slice(0, isDual ? 5 : 8).forEach(f => {
        const st = ToiletLayer.getStats(f.properties.feature_id);
        hits.push({
          kind: "toilet", id: f.properties.feature_id, name: f.properties.name || f.properties.building,
          sub: `${f.properties.campus || ""} · ${ToiletLayer.getPrimaryMeta(f, st).label}`,
          badge: st.count ? `★ ${st.avg.toFixed(1)}` : "廁所"
        });
      });
    }

    searchDropdown.innerHTML = hits.length ? hits.map(h => `
      <div class="sug-item" onclick="document.getElementById('searchDropdown').style.display='none';${h.kind === "food" ? `FoodLayer.selectById('${h.id}')` : `ToiletLayer.selectById('${h.id}')`}">
        <div>
          <div class="sug-title">${isDual ? `<span class="sug-kind ${h.kind}">${h.kind === "food" ? "美食" : "廁所"}</span>` : ""}${AtlasUtil.escapeHtml(h.name)}</div>
          <div class="sug-sub">${AtlasUtil.escapeHtml(h.sub)}</div>
        </div>
        <span class="sug-badge">${AtlasUtil.escapeHtml(h.badge)}</span>
      </div>`).join("") : `<div class="sug-item"><span class="sug-sub">找不到符合「${AtlasUtil.escapeHtml(AtlasState.query)}」的地點</span></div>`;
    searchDropdown.style.display = "block";
  });

  searchClear.onclick = () => {
    searchInput.value = "";
    AtlasState.query = "";
    searchClear.style.display = "none";
    searchDropdown.style.display = "none";
    refreshActiveLayers();
  };

  // Topbar & Global Event Bindings
  document.getElementById("filterBtn").onclick = e => { e.stopPropagation(); renderFilterMenu(); toggleMenu("filterBtn", "filterMenu"); };
  document.getElementById("layerBtn").onclick = e => { e.stopPropagation(); renderLayerMenu(); toggleMenu("layerBtn", "layerMenu"); };
  document.getElementById("btnGps").onclick = () => MapEngine.locateUser();
  document.addEventListener("click", e => { if (!e.target.closest(".tb-wrap")) closeMenus(); });

  document.addEventListener("keydown", e => {
    if (DeckUI.isOpen()) return;
    if (e.key === "/" && document.activeElement.tagName !== "INPUT" && document.activeElement.tagName !== "TEXTAREA") {
      e.preventDefault(); searchInput.focus();
    } else if ((e.key === "m" || e.key === "M") && document.activeElement.tagName !== "INPUT" && document.activeElement.tagName !== "TEXTAREA") {
      e.preventDefault(); DeckUI.open();
    } else if (e.key === "Escape") {
      closePanel(); closeMenus(); closeLightbox(); ToiletLayer.closeFloorPlan();
      searchDropdown.style.display = "none";
    }
  });

  // Boot Sequence
  async function init() {
    DeckUI.renderDeck();
    MapEngine.loadBaseCampusData();

    const params = new URLSearchParams(location.search);
    const urlLayer = params.get("layer");
    const urlId = params.get("id");
    const urlQ = params.get("q");

    const startDeck = ["food", "toilet", "custom", "both"].includes(urlLayer) ? (urlLayer === "both" ? "custom" : urlLayer) : AtlasState.activeDeck;
    await switchDeck(startDeck, false);

    if (urlQ) {
      searchInput.value = urlQ;
      searchInput.dispatchEvent(new Event("input"));
    }
    if (urlId) {
      setTimeout(() => {
        if (startDeck === "toilet") ToiletLayer.selectById(urlId);
        else FoodLayer.selectById(urlId);
      }, 280);
    } else if (!AtlasState.hasChosenDeck && !urlLayer) {
      // Option A: First-visit ceremonial Poker-Card Deck deal!
      setTimeout(() => DeckUI.open(startDeck), 260);
    }

    // Refresh live open status every 60s
    setInterval(() => {
      const ids = getActiveLayerIds();
      if (ids.includes("food") && !AtlasState.food.previewTime) {
        FoodLayer.render(ids.length > 1);
      }
    }, 60000);

    // Register PWA Service Worker with iOS standalone auto-update on resume
    if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost" || location.hostname === "127.0.0.1")) {
      let reloading = false;
      navigator.serviceWorker.addEventListener("controllerchange", () => {
        if (reloading) return;
        reloading = true;
        location.reload();
      });
      navigator.serviceWorker.register("sw.js", { updateViaCache: "none" }).then(reg => {
        reg.update().catch(() => {});
        document.addEventListener("visibilitychange", () => {
          if (document.visibilityState === "visible") reg.update().catch(() => {});
        });
      }).catch(() => {});
    }
  }

  async function forceRefreshApp() {
    AtlasUtil.showToast("正在檢查並套用最新版本…");
    try {
      if ("caches" in window) {
        const keys = await caches.keys();
        await Promise.all(keys.map(k => caches.delete(k)));
      }
      if ("serviceWorker" in navigator) {
        const regs = await navigator.serviceWorker.getRegistrations();
        await Promise.all(regs.map(r => r.update()));
      }
    } catch (e) {}
    location.reload();
  }

  init();

  return {
    closeMenus, openPanel, closePanel, openLightbox, closeLightbox,
    resetView, setTheme, switchDeck, refreshActiveLayers, renderLayerMenu,
    openNearby, openRanking, startAddPoint, openQuickModeOrCampus,
    openExport, openAbout, sendFeedback, copyShareLink, forceRefreshApp
  };
})();
