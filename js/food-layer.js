/* =========================================================
   NTU Campus Atlas — Food Layer Module (303+ Restaurants)
   ========================================================= */
window.FoodLayer = (() => {
  const TYPE_COLORS = Object.fromEntries(AtlasConfig.FOOD_TYPES.map(t => [t.id, t.color]));
  const TYPE_SHAPES = Object.fromEntries(AtlasConfig.FOOD_TYPES.map(t => [t.id, t.shape]));
  const layerGroup = L.layerGroup();

  let cloudSynced = false;

  async function ensureLoaded() {
    if (AtlasState.food.loaded) return;
    const res = await fetch("data/food.json");
    AtlasState.food.data = await res.json();
    AtlasState.food.loaded = true;
    if (!cloudSynced) {
      cloudSynced = true;
      syncFromCloud();
    }
  }

  function toMin(hhmm) {
    const [h, m] = String(hhmm || "00:00").split(":").map(Number);
    return h * 60 + (m || 0);
  }

  function getEffectiveClock() {
    const now = new Date();
    const dow = now.getDay();
    if (!AtlasState.food.previewTime) {
      const hh = String(now.getHours()).padStart(2, "0");
      const mm = String(now.getMinutes()).padStart(2, "0");
      return { dow, mins: now.getHours() * 60 + now.getMinutes(), label: `${hh}:${mm}`, isPreview: false };
    }
    return { dow, mins: toMin(AtlasState.food.previewTime), label: AtlasState.food.previewTime, isPreview: true };
  }

  function getOpenStatus(feat) {
    const p = (feat && feat.properties) || {};
    if (p.hours_status === "closed_or_moved") {
      return { open: false, soon: false, closed: true, label: "疑似歇業／待確認" };
    }
    const hrs = p.hours || null;
    if (!hrs) return { open: true, soon: false, unknown: true, label: "依店家現場為準" };
    const clk = getEffectiveClock();
    const prevDow = (clk.dow + 6) % 7;
    let todayRanges = null, prevRanges = null;
    if (hrs.by_day && typeof hrs.by_day === "object") {
      todayRanges = Array.isArray(hrs.by_day[String(clk.dow)]) ? hrs.by_day[String(clk.dow)] : [];
      prevRanges = Array.isArray(hrs.by_day[String(prevDow)]) ? hrs.by_day[String(prevDow)] : [];
    } else if (Array.isArray(hrs.days) && Array.isArray(hrs.ranges)) {
      todayRanges = hrs.days.includes(clk.dow) ? hrs.ranges : [];
      prevRanges = hrs.days.includes(prevDow) ? hrs.ranges : [];
    } else {
      return { open: true, soon: false, unknown: true, label: "依店家現場為準" };
    }
    for (const [sStr, eStr] of todayRanges) {
      const sMin = toMin(sStr), eMin = toMin(eStr);
      if (sMin === 0 && eMin === 1440) return { open: true, soon: false, label: "24 小時營業中" };
      if (clk.mins >= sMin && clk.mins < eMin) {
        const rem = eMin - clk.mins;
        if (rem <= 30) return { open: true, soon: true, label: `即將打烊（剩 ${rem} 分）` };
        return { open: true, soon: false, label: clk.isPreview ? `${clk.label} 營業中` : "營業中" };
      }
    }
    for (const [sStr, eStr] of prevRanges) {
      const eMin = toMin(eStr);
      if (eMin > 1440 && (clk.mins + 1440) < eMin) {
        const rem = eMin - (clk.mins + 1440);
        if (rem <= 30) return { open: true, soon: true, label: `即將打烊（剩 ${rem} 分）` };
        return { open: true, soon: false, label: clk.isPreview ? `${clk.label} 營業中` : "營業中" };
      }
    }
    return { open: false, soon: false, label: clk.isPreview ? `${clk.label} 休息中` : "目前休息中" };
  }

  function getAllFeatures() {
    if (!AtlasState.food.data) return [];
    const base = AtlasState.food.data.features.reduce((acc, feat) => {
      const fid = feat.properties.feature_id;
      const ov = AtlasState.food.overrides[fid];
      if (ov && ov.action === "HIDE") return acc;
      if (ov && ov.action === "EDIT") {
        const p = { ...feat.properties };
        if (ov.name) p.name = ov.name;
        if (ov.zone) p.zone = ov.zone;
        if (ov.price_range) p.price_range = ov.price_range;
        if (ov.signature_dish) p.signature_dish = ov.signature_dish;
        if (ov.peak_tip) p.peak_tip = ov.peak_tip;
        acc.push({ ...feat, properties: p });
      } else {
        acc.push(feat);
      }
      return acc;
    }, []);
    return [...base, ...AtlasState.food.userPoints];
  }

  function getRatingSummary(fid) {
    const list = AtlasState.food.reviews[fid] || [];
    if (!list.length) return { count: 0, avg: 0 };
    const sum = list.reduce((acc, r) => acc + Number(r.overall || ((r.taste + r.cp + r.env) / 3) || 4), 0);
    return { count: list.length, avg: +(sum / list.length).toFixed(1) };
  }

  function isMealFriendly(p) {
    const prim = p.primary_category || "";
    return prim !== "純咖啡廳" && prim !== "手搖・甜品";
  }

  function matchesFilter(feat) {
    const f = AtlasState.food;
    const p = feat.properties;
    if (f.zone !== "ALL" && p.zone !== f.zone) return false;
    if (f.maxWalkMin === 10 && p.within_10min === false) return false;
    if (f.maxWalkMin === 20 && p.within_20min === false) return false;
    if (f.mealOnly && !isMealFriendly(p)) return false;
    if (f.cat !== "ALL") {
      const cats = Array.isArray(p.categories) ? p.categories : [p.primary_category || ""];
      if (!cats.includes(f.cat) && p.primary_category !== f.cat) return false;
    }
    if (f.price !== "ALL" && p.price_tier !== f.price) return false;
    if (f.openOnly && !getOpenStatus(feat).open) return false;
    if (AtlasState.query) {
      const q = AtlasState.query.toLowerCase();
      const hay = `${p.name} ${p.signature_dish || ""} ${p.address || ""} ${p.zone || ""} ${p.primary_category || ""} ${(p.categories || []).join(" ")}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  }

  function render(isDualMode = false) {
    layerGroup.clearLayers();
    if (!AtlasState.food.loaded) return;
    if (!MapEngine.map.hasLayer(layerGroup)) layerGroup.addTo(MapEngine.map);

    const visible = getAllFeatures().filter(matchesFilter);
    AtlasState.food.visible = visible;

    visible.forEach(feat => {
      const [lon, lat] = feat.geometry.coordinates;
      const p = feat.properties;
      const st = getOpenStatus(feat);
      const ptype = p.primary_category || "飯食便當";
      const col = TYPE_COLORS[ptype] || "#1a56c4";
      const shape = TYPE_SHAPES[ptype] || "circle";
      const baseR = shape === "circle" ? (p.zone === "校內" ? 6.6 : 6.0) : 5.8;

      const m = new MapEngine.ShapeMarker([lat, lon], {
        pane: "foodPane",
        renderer: MapEngine.foodCanvas,
        shape,
        radius: isDualMode ? baseR * 0.9 : baseR,
        color: "#ffffff",
        weight: 1.7,
        fillColor: col,
        fillOpacity: st.open ? (isDualMode ? 0.84 : 0.94) : 0.32,
        opacity: st.open ? 1 : 0.55
      });

      const statusShort = st.unknown ? "" : (st.open ? (st.soon ? " · 即將打烊" : " · 營業中") : " · 休息中");
      m.bindTooltip(
        `<b>${AtlasUtil.escapeHtml(p.name)}</b> · ${AtlasUtil.escapeHtml(ptype)} · ${AtlasUtil.escapeHtml(p.price_tier || "$")}${p.walk_min_gis != null ? ` · 步行 ${p.walk_min_gis} 分` : ""}${statusShort}`,
        { className: "rm-tip", direction: "top", offset: [0, -6] }
      );
      m.on("click", e => {
        L.DomEvent.stopPropagation(e);
        handlePointClick(e.latlng, feat);
      });
      m.addTo(layerGroup);
    });
  }

  function hide() {
    if (MapEngine.map.hasLayer(layerGroup)) MapEngine.map.removeLayer(layerGroup);
  }

  function handlePointClick(latlng, clickedFeat) {
    const z = MapEngine.map.getZoom();
    const tolPx = z <= 16 ? 17 : (z === 17 ? 12 : 8);
    const clickPt = MapEngine.map.latLngToContainerPoint(latlng);
    const nearby = AtlasState.food.visible.filter(f => {
      const [lon, lat] = f.geometry.coordinates;
      const pt = MapEngine.map.latLngToContainerPoint([lat, lon]);
      return Math.hypot(pt.x - clickPt.x, pt.y - clickPt.y) <= tolPx;
    });
    if (nearby.length > 1) {
      const rows = nearby.map(f => {
        const p = f.properties;
        return `<div class="sug-item" onclick="FoodLayer.selectById('${p.feature_id}')">
          <div><div class="sug-title">${AtlasUtil.escapeHtml(p.name)}</div><div class="sug-sub">${AtlasUtil.escapeHtml(p.zone)} · ${AtlasUtil.escapeHtml(p.price_range || p.price_tier)} · ${AtlasUtil.escapeHtml(p.signature_dish || "")}</div></div>
          <span class="sug-badge">${p.walk_min_gis != null ? p.walk_min_gis + "分" : "檢視"}</span>
        </div>`;
      }).join("");
      App.openPanel(`此位置共有 ${nearby.length} 間美食`, `<div class="p-section-rows">${rows}</div>`);
    } else {
      openDetailPanel(clickedFeat);
    }
  }

  function selectById(fid) {
    const f = getAllFeatures().find(x => x.properties.feature_id === fid);
    if (!f) return;
    const [lon, lat] = f.geometry.coordinates;
    MapEngine.map.flyTo([lat, lon], Math.max(MapEngine.map.getZoom(), 17), { duration: 0.5 });
    openDetailPanel(f);
  }

  function openDetailPanel(feat) {
    const p = feat.properties;
    const [lon, lat] = feat.geometry.coordinates;
    const zCol = AtlasConfig.ZONE_COLORS[p.zone] || "#1a56c4";
    const ptype = p.primary_category || "飯食便當";
    const col = TYPE_COLORS[ptype] || zCol;
    const cats = Array.isArray(p.categories) ? p.categories : [ptype];
    const roleCls = ptype === "純咖啡廳" ? "role-cafe" : (ptype === "手搖・甜品" ? "role-drink" : "role-meal");
    const roleText = ptype === "純咖啡廳" ? "純咖啡廳（非正餐）" : (ptype === "手搖・甜品" ? "飲品甜品（非正餐）" : (ptype === "早午餐・簡餐" ? "早午餐・可吃正餐" : "正餐餐廳"));
    const rating = getRatingSummary(p.feature_id);
    const revList = AtlasState.food.reviews[p.feature_id] || [];

    const gateNames = {};
    ((AtlasState.food.gates && AtlasState.food.gates.features) || []).forEach(g => {
      gateNames[g.properties.gate_id] = g.properties.name;
    });
    const gateCells = p.all_gate_times ? Object.entries(p.all_gate_times)
      .sort((a, b) => a[1] - b[1])
      .map(([gid, mins]) => `<div class="gate-cell"><span>${gid} ${AtlasUtil.escapeHtml((gateNames[gid] || "").split("（")[0])}</span><strong>${mins} 分</strong></div>`)
      .join("") : "";

    const userPhotoRec = revList.slice().reverse().find(r => r.photo_url);
    const coverSrc = userPhotoRec ? userPhotoRec.photo_url : (p.photo_cat ? `assets/food_photos/${p.photo_cat}.jpg` : "");
    const camSvg = `<svg class="ui-ico-sm" style="margin-right:4px" viewBox="0 0 24 24"><path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/></svg>`;
    const navSvg = `<svg class="ui-ico-sm" viewBox="0 0 24 24"><polygon points="3 11 22 2 13 21 11 13 3 11"/></svg>`;
    const linkSvg = `<svg class="ui-ico-sm" viewBox="0 0 24 24"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg>`;
    const coverCredit = userPhotoRec ? `同學實拍（${userPhotoRec.author || "匿名臺大人"}）` : "餐點參考照";
    const coverBadge = userPhotoRec ? `${camSvg}${AtlasUtil.escapeHtml(coverCredit)}` : `${camSvg}餐點參考照 · 歡迎上傳實拍`;

    const st = getOpenStatus(feat);
    const stCls = st.open ? (st.soon ? "soon" : "ok") : "closed";

    const html = `
      ${coverSrc ? `<div class="p-photo" onclick="App.openLightbox('${AtlasUtil.escapeHtml(coverSrc)}','${AtlasUtil.escapeHtml(coverCredit)}')"><img src="${coverSrc}" alt="${AtlasUtil.escapeHtml(p.name)}" onerror="this.parentElement.style.display='none'" /><span class="p-photo-cap">${coverBadge}</span></div>` : ""}
      <div class="p-tags">
        <span class="p-pill zone" style="background:${zCol}">${AtlasUtil.escapeHtml(p.zone)}</span>
        <span class="p-pill zone" style="background:${col}">${AtlasUtil.escapeHtml(ptype)}</span>
        <span class="p-pill ${roleCls}">${roleText}</span>
        <span class="p-pill ${stCls}">${AtlasUtil.escapeHtml(st.label)}</span>
        <span class="p-pill">${AtlasUtil.escapeHtml(p.price_range || p.price_tier || "$")}</span>
        ${p.gmaps_rating ? `<span class="p-pill gmap">G地圖 ${p.gmaps_rating}★</span>` : ""}
        ${p.within_10min !== false ? `<span class="p-pill ok">10分內可達</span>` : `<span class="p-pill ok">20分內可達</span>`}
        ${cats.filter(c => c !== ptype).map(c => `<span class="p-pill">${AtlasUtil.escapeHtml(c)}</span>`).join("")}
      </div>

      <div class="p-grid">
        <div class="p-card">
          <div class="p-card-lbl">最近校門步行</div>
          <div class="p-card-val">${p.walk_min_gis != null ? p.walk_min_gis + " 分鐘" : "—"}</div>
          <div class="p-card-unit">${AtlasUtil.escapeHtml((p.nearest_gate_name || "待估算").split("（")[0])}</div>
        </div>
        <div class="p-card">
          <div class="p-card-lbl">步行距離 ／ 評分</div>
          <div class="p-card-val">${p.walk_dist_m != null ? p.walk_dist_m + " m" : "—"}</div>
          <div class="p-card-unit">${rating.count ? `★ ${rating.avg}（${rating.count} 則體驗）` : "尚未有同學評分"}</div>
        </div>
      </div>

      <div class="p-section-header">店家資訊</div>
      <div class="p-section-rows">
        <div class="p-row"><span class="p-row-lbl">營業時間</span><span class="p-row-val">${AtlasUtil.escapeHtml(p.hours_text || "依店內現場公告")}${p.hours_status === "closed_or_moved" ? `<span style="font-size:0.68rem;color:#dc2626;font-weight:700;"> · 待複查下架</span>` : (p.hours_exact === false ? `<span style="font-size:0.68rem;color:var(--muted);font-weight:500;"> · 參考</span>` : "")}</span></div>
        <div class="p-row"><span class="p-row-lbl">招牌推薦</span><span class="p-row-val">${AtlasUtil.escapeHtml(p.signature_dish || "歡迎同學補充")}</span></div>
        <div class="p-row"><span class="p-row-lbl">參考地址</span><span class="p-row-val">${AtlasUtil.escapeHtml(p.address || "未提供")}</span></div>
        ${p.peak_tip ? `<div class="p-row"><span class="p-row-lbl">覓食提醒</span><span class="p-row-val">${AtlasUtil.escapeHtml(p.peak_tip)}</span></div>` : ""}
        ${gateCells ? `<details><summary class="p-row" style="cursor:pointer;list-style:none;"><span class="p-row-lbl">各校門時間</span><span class="p-row-val" style="color:var(--blue);">展開 ${(AtlasState.food.gates?.features || []).length} 處校門 ▾</span></summary><div class="gate-grid">${gateCells}</div></details>` : ""}
      </div>

      <div class="p-actions">
        <a class="btn primary" target="_blank" rel="noopener" href="https://www.google.com/maps/dir/?api=1&destination=${lat},${lon}&travelmode=walking">${navSvg} 步行導航</a>
        <button class="btn" onclick="App.copyShareLink('food','${p.feature_id}')">${linkSvg} 複製連結</button>
      </div>

      <div class="p-section-header">歡迎和我們分享你的體驗</div>
      <div class="exp-card">
        <div class="star-bar" id="overallStars" data-val="5">
          ${[1, 2, 3, 4, 5].map(i => `<span class="star on" data-v="${i}">★</span>`).join("")}
        </div>
        <div class="sub-ratings">
          <div class="sub-box">美味度<br/><select id="rTaste" class="field" style="padding:3px;margin:3px 0 0;"><option>5</option><option>4</option><option>3</option><option>2</option><option>1</option></select></div>
          <div class="sub-box">CP值<br/><select id="rCp" class="field" style="padding:3px;margin:3px 0 0;"><option>5</option><option>4</option><option>3</option><option>2</option><option>1</option></select></div>
          <div class="sub-box">環境舒適<br/><select id="rEnv" class="field" style="padding:3px;margin:3px 0 0;"><option>5</option><option>4</option><option>3</option><option>2</option><option>1</option></select></div>
        </div>
        <div class="quick-tags" id="quickTagsWrap">
          ${AtlasConfig.FOOD_QUICK_TAGS.map(t => `<button type="button" class="qtag" data-tag="${t}">${t}</button>`).join("")}
        </div>
        <input id="rAuthor" class="field" placeholder="暱稱（留空預設：匿名臺大人）" maxlength="20" />
        <textarea id="rComment" class="field" rows="2" placeholder="分享必點菜色、排隊狀況或避雷心得…" maxlength="300"></textarea>
        <div style="font-size:11px;color:var(--muted);margin-bottom:4px;display:flex;align-items:center;gap:4px;">${camSvg}<span>上傳餐點或店面實拍（僅拍食物或空景）：</span></div>
        <input id="rPhoto" type="file" accept="image/*" style="font-size:12px;margin-bottom:8px;" />
        <button class="btn navy" style="width:100%;" onclick="FoodLayer.submitReview('${p.feature_id}')">送出體驗分享</button>
      </div>

      <div class="p-section-header">同學留言（${revList.length}）</div>
      ${revList.length ? revList.slice().reverse().map(r => `
        <div class="rev-item">
          <div class="rev-head"><strong>${AtlasUtil.escapeHtml(r.author || "匿名臺大人")} · ★ ${r.overall || 5}</strong><span>${AtlasUtil.formatReviewTime(r.time)}</span></div>
          ${r.tags && r.tags.length ? `<div class="p-tags" style="margin:4px 0;">${r.tags.map(t => `<span class="p-pill">${AtlasUtil.escapeHtml(t)}</span>`).join("")}</div>` : ""}
          <div style="font-size:0.82rem;line-height:1.45;">${AtlasUtil.escapeHtml(r.comment || "（未填寫文字心得）")}</div>
          ${r.photo_url ? `<img src="${r.photo_url}" style="width:100%;border-radius:7px;margin-top:7px;max-height:200px;object-fit:cover;cursor:zoom-in;" loading="lazy" onclick="App.openLightbox('${AtlasUtil.escapeHtml(r.photo_url)}','${AtlasUtil.escapeHtml(r.author || "匿名臺大人")}')" />` : ""}
        </div>
      `).join("") : `<div style="font-size:0.8rem;color:var(--muted);padding:4px 2px;">目前還沒有留言，歡迎成為第一位分享的臺大人！</div>`}
    `;
    App.openPanel(p.name, html, col);

    const starsWrap = document.getElementById("overallStars");
    starsWrap.querySelectorAll(".star").forEach(stEl => {
      stEl.onclick = () => {
        const v = Number(stEl.dataset.v);
        starsWrap.dataset.val = v;
        starsWrap.querySelectorAll(".star").forEach(s => s.classList.toggle("on", Number(s.dataset.v) <= v));
        document.getElementById("rTaste").value = v;
        document.getElementById("rCp").value = v;
        document.getElementById("rEnv").value = v;
      };
    });
    document.querySelectorAll("#quickTagsWrap .qtag").forEach(btn => { btn.onclick = () => btn.classList.toggle("on"); });
  }

  async function submitReview(fid) {
    const overall = Number(document.getElementById("overallStars").dataset.val || 5);
    const taste = Number(document.getElementById("rTaste").value || overall);
    const cp = Number(document.getElementById("rCp").value || overall);
    const env = Number(document.getElementById("rEnv").value || overall);
    const author = document.getElementById("rAuthor").value.trim() || "匿名臺大人";
    const comment = document.getElementById("rComment").value.trim();
    const tags = [...document.querySelectorAll("#quickTagsWrap .qtag.on")].map(b => b.dataset.tag);
    const file = document.getElementById("rPhoto").files[0];
    const photo_base64 = file ? await AtlasUtil.compressPhoto(file) : "";
    const rec = { feature_id: fid, author, overall, taste, cp, env, tags, comment, time: new Date().toISOString(), photo_url: photo_base64, photo_source: author };

    if (!AtlasState.food.reviews[fid]) AtlasState.food.reviews[fid] = [];
    AtlasState.food.reviews[fid].push(rec);
    localStorage.setItem("ntu_food_reviews_v1", JSON.stringify(AtlasState.food.reviews));

    if (AtlasConfig.FOOD_API_URL) {
      try {
        await fetch(AtlasConfig.FOOD_API_URL, {
          method: "POST", mode: "no-cors",
          headers: { "Content-Type": "text/plain;charset=utf-8" },
          body: JSON.stringify({ action: "addReview", ...rec, photo_base64 })
        });
        AtlasUtil.showToast(photo_base64 ? "已送出！含照片分享將於確認後公開" : "感謝分享，已同步至雲端！");
      } catch (e) { AtlasUtil.showToast("已暫存於本機"); }
    }
    const f = getAllFeatures().find(x => x.properties.feature_id === fid);
    if (f) openDetailPanel(f);
  }

  function openAddForm(lat, lon) {
    App.openPanel("推薦私藏臺大美食", `
      <div class="p-section-rows"><div class="p-row"><span class="p-row-lbl">選定位置</span><span class="p-row-val">${lat}, ${lon}</span></div></div>
      <input id="npName" class="field" placeholder="店家名稱（必填）" />
      <select id="npZone" class="field"><option>118巷</option><option>公館</option><option>溫州街</option><option>校內</option></select>
      <select id="npCat" class="field"><option>飯食便當</option><option>拉麵麵食</option><option>異國料理</option><option>早午餐・簡餐</option><option>小吃點心</option><option>純咖啡廳</option><option>手搖・甜品</option></select>
      <select id="npPrice" class="field"><option value="$">$（百元上下）</option><option value="$$">$$（130–280元）</option><option value="$$$">$$$（280元以上）</option></select>
      <input id="npDish" class="field" placeholder="招牌必點推薦" />
      <textarea id="npTip" class="field" rows="2" placeholder="備註或避雷提醒"></textarea>
      <button class="btn primary" style="width:100%;" onclick="FoodLayer.saveNewPoint(${lat},${lon})">送出新店家推薦</button>
    `, "#c2410c");
  }

  async function saveNewPoint(lat, lon) {
    const name = document.getElementById("npName").value.trim();
    if (!name) return AtlasUtil.showToast("請填寫店家名稱");
    const feat = {
      type: "Feature", geometry: { type: "Point", coordinates: [lon, lat] },
      properties: {
        feature_id: `user_${Date.now()}`, name, zone: document.getElementById("npZone").value,
        categories: [document.getElementById("npCat").value, "同學推薦"], primary_category: document.getElementById("npCat").value,
        price_tier: document.getElementById("npPrice").value, price_range: document.getElementById("npPrice").value,
        signature_dish: document.getElementById("npDish").value.trim() || "同學私藏推薦",
        address: "同學推薦地點", peak_tip: document.getElementById("npTip").value.trim(),
        within_10min: true, within_20min: true, lat, lon
      }
    };
    AtlasState.food.userPoints.push(feat);
    localStorage.setItem("ntu_food_points_v1", JSON.stringify(AtlasState.food.userPoints));
    if (AtlasConfig.FOOD_API_URL) {
      try {
        await fetch(AtlasConfig.FOOD_API_URL, {
          method: "POST", mode: "no-cors",
          headers: { "Content-Type": "text/plain;charset=utf-8" },
          body: JSON.stringify({ action: "addPoint", ...feat.properties })
        });
      } catch (e) {}
    }
    App.refreshActiveLayers();
    App.closePanel();
    AtlasUtil.showToast(`已新增「${name}」！`);
  }

  async function syncFromCloud() {
    if (!AtlasConfig.FOOD_API_URL) return;
    try {
      const r = await fetch(AtlasConfig.FOOD_API_URL);
      const data = await r.json();
      if (data && data.ok) {
        if (data.reviews) AtlasState.food.reviews = { ...AtlasState.food.reviews, ...data.reviews };
        if (data.overrides) AtlasState.food.overrides = data.overrides;
        if (Array.isArray(data.points) && data.points.length && AtlasState.food.data) {
          const ids = new Set(AtlasState.food.data.features.map(f => f.properties.feature_id));
          AtlasState.food.userPoints = data.points.filter(p => !ids.has(p.properties.feature_id));
        }
        App.refreshActiveLayers();
      }
    } catch (e) {}
  }

  // Filter setters
  function setZone(z) { AtlasState.food.zone = z; App.refreshActiveLayers(); }
  function setCat(c) {
    AtlasState.food.cat = c;
    if (AtlasState.food.mealOnly && (c === "純咖啡廳" || c === "手搖・甜品")) AtlasState.food.mealOnly = false;
    App.refreshActiveLayers();
  }
  function setPrice(p) { AtlasState.food.price = p; App.refreshActiveLayers(); }
  function toggleOpenOnly() {
    AtlasState.food.openOnly = !AtlasState.food.openOnly;
    App.refreshActiveLayers();
    const clk = getEffectiveClock();
    AtlasUtil.showToast(AtlasState.food.openOnly ? `已篩選 ${clk.label} 營業中店家（共 ${AtlasState.food.visible.length} 家）` : "已顯示全部時段店家");
  }
  function toggleMealOnly() {
    AtlasState.food.mealOnly = !AtlasState.food.mealOnly;
    if (AtlasState.food.mealOnly && (AtlasState.food.cat === "純咖啡廳" || AtlasState.food.cat === "手搖・甜品")) AtlasState.food.cat = "ALL";
    App.refreshActiveLayers();
    AtlasUtil.showToast(AtlasState.food.mealOnly ? `只看正餐／早午餐（${AtlasState.food.visible.length} 家）` : "已顯示全部餐廳與咖啡飲品");
  }
  function setPreviewTime(t) {
    AtlasState.food.previewTime = t;
    if (t !== null && !AtlasState.food.openOnly) AtlasState.food.openOnly = true;
    App.refreshActiveLayers();
    const clk = getEffectiveClock();
    AtlasUtil.showToast(t ? `時段預覽：${t}（${AtlasState.food.visible.length} 家營業中）` : `已切回目前時間 ${clk.label}`);
  }
  function setWalkLimit(mins) {
    AtlasState.food.maxWalkMin = mins;
    document.getElementById("mode10")?.classList.toggle("active", mins === 10);
    document.getElementById("mode20")?.classList.toggle("active", mins === 20);
    const mlbl = document.getElementById("mobileExtraLbl");
    if (mlbl && AtlasState.activeDeck !== "toilet") mlbl.textContent = `${mins} 分內`;
    App.refreshActiveLayers();
    AtlasUtil.showToast(`已切換：顯示步行 ${mins} 分鐘內店家`);
  }
  function resetFilters() {
    Object.assign(AtlasState.food, { zone: "ALL", cat: "ALL", mealOnly: false, price: "ALL", maxWalkMin: 20, openOnly: false, previewTime: null });
    document.getElementById("mode10")?.classList.remove("active");
    document.getElementById("mode20")?.classList.add("active");
    App.refreshActiveLayers();
  }

  function exportData(fmt) {
    const all = getAllFeatures();
    let blob, filename;
    if (fmt === "geojson") {
      blob = new Blob([JSON.stringify({ type: "FeatureCollection", features: all }, null, 2)], { type: "application/geo+json;charset=utf-8" });
      filename = "ntu_food_map.geojson";
    } else {
      const cols = ["feature_id", "name", "zone", "primary_category", "dining_role", "price_tier", "price_range", "signature_dish", "nearest_gate_name", "walk_dist_m", "walk_min_gis", "within_20min", "lat", "lon"];
      const lines = [cols.join(","), ...all.map(f => cols.map(c => `"${String(f.properties[c] ?? "").replace(/"/g, '""')}"`).join(","))];
      blob = new Blob(["\uFEFF" + lines.join("\n")], { type: "text/csv;charset=utf-8" });
      filename = "ntu_food_map_WGS84.csv";
    }
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    a.click();
  }

  return {
    TYPE_COLORS, TYPE_SHAPES,
    ensureLoaded, render, hide, getAllFeatures, getRatingSummary, getEffectiveClock, getOpenStatus,
    selectById, openDetailPanel, submitReview, openAddForm, saveNewPoint,
    setZone, setCat, setPrice, toggleOpenOnly, toggleMealOnly, setPreviewTime, setWalkLimit, resetFilters, exportData
  };
})();
