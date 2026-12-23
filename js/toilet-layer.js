/* =========================================================
   NTU Campus Atlas — Toilet Layer Module (160+ Restrooms)
   Unified with NTU Campus Atlas editorial UI components
   ========================================================= */
window.ToiletLayer = (() => {
  const CAT_META = AtlasConfig.TOILET_CATS;
  const layerGroup = L.layerGroup();
  let cloudSynced = false;
  let pickedPhotos = { rev: "", newpt: "" };

  async function ensureLoaded() {
    if (AtlasState.toilet.loaded) return;
    const [tRes, fpRes] = await Promise.all([
      fetch("data/toilets.json"),
      fetch("data/floorplans.json")
    ]);
    AtlasState.toilet.data = await tRes.json();
    AtlasState.toilet.floorplans = await fpRes.json();
    AtlasState.toilet.loaded = true;
    if (!cloudSynced) {
      cloudSynced = true;
      syncFromCloud();
    }
  }

  function getFloorGroup(floorStr) {
    const f = String(floorStr || "").trim().toUpperCase();
    if (!f || f === "不確定") return "";
    if (f === "1F" || f === "1" || f === "1樓" || f === "一樓") return "一樓";
    return "一樓以外";
  }

  function getAllFeatures() {
    if (!AtlasState.toilet.data) return [];
    return [...AtlasState.toilet.data.features, ...AtlasState.toilet.userPoints];
  }

  function getStats(fid) {
    const list = AtlasState.toilet.reviews[fid] || [];
    if (!list.length) return { count: 0, avg: 0, clean: 0, vent: 0, equip: 0, tagCounts: {} };
    let sc = 0, sv = 0, se = 0;
    const tagCounts = {};
    list.forEach(r => {
      sc += Number(r.clean || 3);
      sv += Number(r.vent || 3);
      se += Number(r.equip || 3);
      (r.tags || []).forEach(t => { tagCounts[t] = (tagCounts[t] || 0) + 1; });
    });
    const n = list.length;
    return { count: n, clean: sc / n, vent: sv / n, equip: se / n, avg: (sc + sv + se) / (3 * n), tagCounts };
  }

  function getPointCategories(feat, st = null) {
    const p = (feat && feat.properties) || {};
    const base = Array.isArray(p.categories) && p.categories.length ? p.categories.slice() : [p.category || "一般廁所"];
    const set = new Set(base.filter(Boolean));
    const stats = st || getStats(p.feature_id);
    if (stats && stats.tagCounts && stats.tagCounts["有免治馬桶"]) set.add("免治馬桶");
    return Array.from(set).sort((a, b) => ((CAT_META[a]?.priority || 99) - (CAT_META[b]?.priority || 99)));
  }

  function getPrimaryMeta(feat, st = null) {
    const cats = getPointCategories(feat, st);
    const top = cats[0] || "一般廁所";
    return CAT_META[top] || { color: "#475569", radius: 6.4, label: top, priority: 99 };
  }

  function passesFilter(feat) {
    const p = feat.properties;
    const st = getStats(p.feature_id);
    const cats = getPointCategories(feat, st);
    const f = AtlasState.toilet.filter;

    if (f === "24h" && p.is_24h !== "是") return false;
    else if (f === "rated4" && !(st.count > 0 && st.avg >= 4.0)) return false;
    else if (f !== "all" && f !== "24h" && f !== "rated4" && !cats.includes(f)) return false;

    if (AtlasState.query) {
      const q = AtlasState.query.toLowerCase();
      const tagStr = Object.keys(st.tagCounts).join(" ");
      const hay = `${p.name || ""} ${p.building || ""} ${p.description || ""} ${p.campus || ""} ${cats.join(" ")} ${tagStr}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  }

  function render(isDualMode = false) {
    layerGroup.clearLayers();
    if (!AtlasState.toilet.loaded) return;
    if (!MapEngine.map.hasLayer(layerGroup)) layerGroup.addTo(MapEngine.map);

    const visible = getAllFeatures().filter(passesFilter);
    AtlasState.toilet.visible = visible;

    visible.forEach(feat => {
      const [lon, lat] = feat.geometry.coordinates;
      const p = feat.properties;
      const st = getStats(p.feature_id);
      const meta = getPrimaryMeta(feat, st);
      const isHighRated = st.count > 0 && st.avg >= 4.5;

      // Distinct rounded-square badge so toilets never visually clash with food circles!
      const m = new MapEngine.ShapeMarker([lat, lon], {
        pane: "toiletsPane",
        renderer: MapEngine.toiletsCanvas,
        shape: "rounded-sq",
        radius: isDualMode ? Math.max(5.5, meta.radius * 0.92) : meta.radius,
        color: isHighRated ? "#facc15" : "#ffffff",
        weight: isHighRated ? 2.4 : 1.7,
        fillColor: meta.color,
        fillOpacity: isDualMode ? 0.92 : 0.95,
        opacity: 1
      });

      const starStr = st.count ? ` · ★ ${st.avg.toFixed(1)} (${st.count})` : "";
      m.bindTooltip(
        `<b>${AtlasUtil.escapeHtml(p.name || p.building)}</b> · ${AtlasUtil.escapeHtml(meta.label)}${starStr}`,
        { className: "rm-tip", direction: "top", offset: [0, -6] }
      );
      m.on("click", e => {
        L.DomEvent.stopPropagation(e);
        openDetailPanel(p.feature_id);
      });
      m.addTo(layerGroup);
    });
  }

  function hide() {
    if (MapEngine.map.hasLayer(layerGroup)) MapEngine.map.removeLayer(layerGroup);
  }

  function findFloorPlanKey(nameStr) {
    const s = String(nameStr || "");
    for (const [key, cfg] of Object.entries(AtlasState.toilet.floorplans || {})) {
      if ((cfg.exclude || []).some(ex => s.includes(ex))) continue;
      if ((cfg.match || [key]).some(m => s.includes(m))) return key;
    }
    return "";
  }

  function openFloorPlan(bldgKey, floorIdx = 0) {
    const cfg = (AtlasState.toilet.floorplans || {})[bldgKey];
    if (!cfg || !cfg.floors || !cfg.floors.length) return;
    const f = cfg.floors[floorIdx] || cfg.floors[0];
    document.getElementById("fpTitle").textContent = `${bldgKey} — 樓層平面與配置`;
    document.getElementById("fpTabs").innerHTML = cfg.floors.map((fl, i) =>
      `<button class="seg-tab ${i === floorIdx ? "active" : ""}" onclick="ToiletLayer.openFloorPlan('${AtlasUtil.escapeHtml(bldgKey)}', ${i})">${AtlasUtil.escapeHtml(fl.floor)}</button>`
    ).join("");

    const imgBox = document.getElementById("fpImgContainer");
    if (f.img) {
      const credit = cfg.source || "臺大公開資料";
      imgBox.innerHTML = `
        <div class="fp-img-box" onclick="App.openLightbox('${AtlasUtil.escapeHtml(f.img)}','${AtlasUtil.escapeHtml(credit)}')">
          <img src="${AtlasUtil.escapeHtml(f.img)}" loading="lazy" alt="${AtlasUtil.escapeHtml(bldgKey)} ${AtlasUtil.escapeHtml(f.floor)}" />
          <span class="p-photo-cap">來源：${AtlasUtil.escapeHtml(credit)}</span>
        </div>
        <div style="font-size:11px;color:var(--muted);text-align:center;margin-top:5px;">點擊平面圖可全螢幕放大檢視</div>`;
    } else {
      imgBox.innerHTML = `<div style="padding:16px 12px;background:var(--paper);border:1px dashed var(--rule);border-radius:8px;text-align:center;font-size:0.8rem;color:var(--muted);">此樓層尚無平面圖檔，歡迎透過評論上傳電梯旁配置圖補齊！</div>`;
    }
    document.getElementById("fpDesc").textContent = f.desc || "";
    document.getElementById("fpModal").classList.add("open");
  }

  function closeFloorPlan() {
    document.getElementById("fpModal").classList.remove("open");
    document.getElementById("fpImgContainer").innerHTML = "";
  }

  function selectById(fid) {
    const feat = getAllFeatures().find(f => f.properties.feature_id === fid);
    if (!feat) return;
    const [lon, lat] = feat.geometry.coordinates;
    MapEngine.map.flyTo([lat, lon], Math.max(MapEngine.map.getZoom(), 17), { duration: 0.5 });
    openDetailPanel(fid);
  }

  function openDetailPanel(fid, floorFilter = "all") {
    const feat = getAllFeatures().find(f => f.properties.feature_id === fid);
    if (!feat) return;
    const p = feat.properties;
    const [lon, lat] = feat.geometry.coordinates;
    const st = getStats(fid);
    const meta = getPrimaryMeta(feat, st);
    const allReviews = AtlasState.toilet.reviews[fid] || [];
    const reviews = floorFilter === "all" ? allReviews : allReviews.filter(r => getFloorGroup(r.floor) === floorFilter);

    const rev1F = allReviews.filter(r => getFloorGroup(r.floor) === "一樓");
    const revOther = allReviews.filter(r => getFloorGroup(r.floor) === "一樓以外");
    const avgOf = arr => arr.length ? (arr.reduce((s, r) => s + ((+r.clean) + (+r.vent) + (+r.equip)) / 3, 0) / arr.length).toFixed(1) : null;

    const photoCredit = p.photo_source || "臺大公開圖資";
    const heroSrc = p.photo_url ? p.photo_url : (p.photo_file ? `assets/toilet_photos/${p.photo_file}` : "");
    const fpKey = findFloorPlanKey(p.name || p.building || "");
    const navSvg = `<svg class="ui-ico-sm" viewBox="0 0 24 24"><polygon points="3 11 22 2 13 21 11 13 3 11"/></svg>`;
    const linkSvg = `<svg class="ui-ico-sm" viewBox="0 0 24 24"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg>`;
    const mapSvg = `<svg class="ui-ico-sm" viewBox="0 0 24 24"><polygon points="1 6 1 22 8 18 16 22 23 18 23 2 16 6 8 2 1 6"/><line x1="8" y1="2" x2="8" y2="18"/><line x1="16" y1="6" x2="16" y2="22"/></svg>`;

    let distText = "—";
    let walkText = "開啟 GPS 顯示距離";
    if (AtlasState.userLatLng) {
      const dm = Math.round(AtlasUtil.haversineM(AtlasState.userLatLng[0], AtlasState.userLatLng[1], lat, lon));
      distText = AtlasUtil.formatDist(dm);
      walkText = `步行約 ${Math.max(1, Math.round(dm / 75))} 分鐘`;
    }

    const catBadges = getPointCategories(feat, st).map(c => {
      const cm = CAT_META[c] || { color: "#475569", label: c };
      return `<span class="p-pill zone" style="background:${cm.color}">${AtlasUtil.escapeHtml(cm.label || c)}</span>`;
    }).join("");

    const tagPills = Object.entries(st.tagCounts).sort((a, b) => b[1] - a[1])
      .map(([t, c]) => `<span class="p-pill">${AtlasUtil.escapeHtml(t)} ×${c}</span>`).join("");

    const html = `
      ${heroSrc ? `<div class="p-photo" onclick="App.openLightbox('${AtlasUtil.escapeHtml(heroSrc)}','${AtlasUtil.escapeHtml(photoCredit)}')"><img src="${AtlasUtil.escapeHtml(heroSrc)}" alt="${AtlasUtil.escapeHtml(p.name)}" onerror="this.parentElement.style.display='none'" /><span class="p-photo-cap">來源：${AtlasUtil.escapeHtml(photoCredit)}</span></div>` : ""}
      <div class="p-tags">
        ${catBadges}
        ${p.is_24h === "是" ? `<span class="p-pill ok">24H 開放</span>` : ""}
        ${p.campus ? `<span class="p-pill">${AtlasUtil.escapeHtml(p.campus)}</span>` : ""}
        ${tagPills}
      </div>

      ${p.accessible_floors ? `<div class="p-tags"><div class="p-pill acc-box">♿ 無障礙廁所樓層：${AtlasUtil.escapeHtml(p.accessible_floors)}</div></div>` : ""}

      <div class="p-grid">
        <div class="p-card">
          <div class="p-card-lbl">綜合評分</div>
          <div class="p-card-val">${st.count ? `★ ${st.avg.toFixed(1)}` : "尚無評分"}</div>
          <div class="p-card-unit">${st.count ? `整潔 ${st.clean.toFixed(1)} · 通風 ${st.vent.toFixed(1)} · 設備 ${st.equip.toFixed(1)}` : "成為第一位踩點的臺大人"}</div>
        </div>
        <div class="p-card">
          <div class="p-card-lbl">目前距離</div>
          <div class="p-card-val">${distText}</div>
          <div class="p-card-unit">${walkText}</div>
        </div>
      </div>

      ${fpKey ? `<button class="btn fp-btn" onclick="ToiletLayer.openFloorPlan('${AtlasUtil.escapeHtml(fpKey)}', 0)">${mapSvg} 查看館舍樓層平面圖／空間配置</button>` : ""}

      <div class="p-section-header">設施資訊</div>
      <div class="p-section-rows">
        <div class="p-row"><span class="p-row-lbl">位置說明</span><span class="p-row-val">${AtlasUtil.escapeHtml(p.description || "無額外樓層說明")}</span></div>
        <div class="p-row"><span class="p-row-lbl">經緯座標</span><span class="p-row-val">${lat.toFixed(5)}, ${lon.toFixed(5)}</span></div>
        ${(rev1F.length || revOther.length) ? `<div class="p-row"><span class="p-row-lbl">樓層對照</span><span class="p-row-val">${rev1F.length ? `一樓 ★${avgOf(rev1F)} (${rev1F.length})` : ""}${rev1F.length && revOther.length ? " ｜ " : ""}${revOther.length ? `一樓以外 ★${avgOf(revOther)} (${revOther.length})` : ""}</span></div>` : ""}
      </div>

      <div class="p-actions">
        <a class="btn primary" target="_blank" rel="noopener" href="https://www.google.com/maps/dir/?api=1&destination=${lat},${lon}&travelmode=walking">${navSvg} 步行導航</a>
        <button class="btn" onclick="App.copyShareLink('toilet','${fid}')">${linkSvg} 複製連結</button>
      </div>

      <div class="p-section-header">我要評分／回報標籤</div>
      <div class="exp-card">
        <label class="field-lbl">使用樓層</label>
        <select id="tFloor" class="field">
          <option value="1F" selected>1F（一樓）</option><option value="B1">B1</option><option value="B2">B2</option>
          <option value="2F">2F</option><option value="3F">3F</option><option value="4F">4F</option>
          <option value="5F">5F</option><option value="6F以上">6F 以上</option><option value="不確定">不確定</option>
        </select>

        <div class="star-bar" id="tStars" data-val="4">
          ${[1, 2, 3, 4, 5].map(i => `<span class="star ${i <= 4 ? "on" : ""}" data-v="${i}">★</span>`).join("")}
        </div>
        <div class="sub-ratings">
          <div class="sub-box">整潔<br/><select id="tClean" class="field" style="padding:3px;margin:3px 0 0;"><option value="5">5★</option><option value="4" selected>4★</option><option value="3">3★</option><option value="2">2★</option><option value="1">1★</option></select></div>
          <div class="sub-box">通風<br/><select id="tVent" class="field" style="padding:3px;margin:3px 0 0;"><option value="5">5★</option><option value="4" selected>4★</option><option value="3">3★</option><option value="2">2★</option><option value="1">1★</option></select></div>
          <div class="sub-box">設備<br/><select id="tEquip" class="field" style="padding:3px;margin:3px 0 0;"><option value="5">5★</option><option value="4" selected>4★</option><option value="3">3★</option><option value="2">2★</option><option value="1">1★</option></select></div>
        </div>

        <div class="quick-tags" id="tQuickTags">
          ${AtlasConfig.TOILET_QUICK_TAGS.map(t => `<button type="button" class="qtag" data-tag="${t}">${t}</button>`).join("")}
        </div>
        <div style="display:flex;gap:6px;margin-bottom:7px;">
          <input id="tCustomTag" class="field" style="margin-bottom:0;" maxlength="10" placeholder="自訂標籤（限10字）" onkeydown="if(event.key==='Enter'){event.preventDefault();ToiletLayer.addCustomTag();}" />
          <button type="button" class="btn" style="flex:0 0 auto;padding:6px 10px;" onclick="ToiletLayer.addCustomTag()">＋加入</button>
        </div>

        <input id="tAuthor" class="field" placeholder="系級／暱稱（留空顯示：匿名台大人）" maxlength="20" />
        <textarea id="tComment" class="field" rows="2" placeholder="例如：3樓最安靜、衛生紙剛補滿、有免治馬桶…" maxlength="300"></textarea>
        <input id="tPhoto" type="file" accept="image/*" style="font-size:12px;margin-bottom:4px;" />
        <div class="upload-notice">提醒：僅拍攝無人時的入口或洗手台空景，嚴禁拍攝他人或涉及隱私畫面。</div>
        <button class="btn navy" style="width:100%;" onclick="ToiletLayer.submitReview('${fid}')">送出廁所評分</button>
      </div>

      <div class="p-section-header">使用者評論（${allReviews.length}）</div>
      ${allReviews.length ? `
        <div class="seg-tabs">
          <button class="seg-tab ${floorFilter === "all" ? "active" : ""}" onclick="ToiletLayer.openDetailPanel('${fid}','all')">全部 (${allReviews.length})</button>
          <button class="seg-tab ${floorFilter === "一樓" ? "active" : ""}" onclick="ToiletLayer.openDetailPanel('${fid}','一樓')">一樓 (${rev1F.length})</button>
          <button class="seg-tab ${floorFilter === "一樓以外" ? "active" : ""}" onclick="ToiletLayer.openDetailPanel('${fid}','一樓以外')">一樓以外 (${revOther.length})</button>
        </div>
        ${reviews.length ? reviews.slice().reverse().map(r => {
          const dispAuthor = (!r.author || r.author === "匿名臺大人") ? "匿名台大人" : r.author;
          const floorText = (r.floor && r.floor !== "不確定") ? r.floor : getFloorGroup(r.floor);
          return `
            <div class="rev-item">
              <div class="rev-head">
                <strong>${AtlasUtil.escapeHtml(dispAuthor)}${floorText ? `<span class="floor-pill">${AtlasUtil.escapeHtml(floorText)}</span>` : ""}</strong>
                <span>★ ${(((+r.clean) + (+r.vent) + (+r.equip)) / 3).toFixed(1)} · ${AtlasUtil.formatReviewTime(r.time)}</span>
              </div>
              <div style="font-size:0.82rem;line-height:1.45;">${AtlasUtil.escapeHtml(r.comment)}</div>
              ${r.photo_url ? `<img src="${AtlasUtil.escapeHtml(r.photo_url)}" style="width:100%;border-radius:7px;margin-top:7px;max-height:200px;object-fit:cover;cursor:zoom-in;" loading="lazy" onclick="App.openLightbox('${AtlasUtil.escapeHtml(r.photo_url)}','${AtlasUtil.escapeHtml(dispAuthor)}')" />` : ""}
            </div>`;
        }).join("") : `<div style="font-size:0.8rem;color:var(--muted);">此樓層分類尚無評論。</div>`}
      ` : `<div style="font-size:0.8rem;color:var(--muted);padding:4px 2px;">目前還沒有評論，歡迎成為第一位踩點的臺大人！</div>`}
    `;

    App.openPanel(p.name || p.building || "未命名廁所", html, meta.color);

    const starsWrap = document.getElementById("tStars");
    starsWrap.querySelectorAll(".star").forEach(stEl => {
      stEl.onclick = () => {
        const v = Number(stEl.dataset.v);
        starsWrap.dataset.val = v;
        starsWrap.querySelectorAll(".star").forEach(s => s.classList.toggle("on", Number(s.dataset.v) <= v));
        document.getElementById("tClean").value = v;
        document.getElementById("tVent").value = v;
        document.getElementById("tEquip").value = v;
      };
    });
    document.querySelectorAll("#tQuickTags .qtag").forEach(btn => { btn.onclick = () => btn.classList.toggle("on"); });
  }

  function addCustomTag() {
    const input = document.getElementById("tCustomTag");
    if (!input) return;
    const val = input.value.replace(/[|\r\n]/g, "").trim().slice(0, 10);
    if (!val) return;
    const grid = document.getElementById("tQuickTags");
    const existing = Array.from(grid.querySelectorAll(".qtag")).find(el => el.dataset.tag === val);
    if (existing) { existing.classList.add("on"); input.value = ""; return; }
    if (grid.querySelectorAll(".qtag[data-custom='1']").length >= 3) {
      return AtlasUtil.showToast("單則評論最多自訂 3 個標籤");
    }
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "qtag on";
    btn.dataset.tag = val;
    btn.dataset.custom = "1";
    btn.textContent = val;
    btn.onclick = () => btn.classList.toggle("on");
    grid.appendChild(btn);
    input.value = "";
  }

  async function submitReview(fid) {
    const floor = (document.getElementById("tFloor")?.value || "1F").trim();
    const clean = Number(document.getElementById("tClean").value);
    const vent = Number(document.getElementById("tVent").value);
    const equip = Number(document.getElementById("tEquip").value);
    const comment = document.getElementById("tComment").value.trim();
    const author = document.getElementById("tAuthor").value.trim() || "匿名台大人";
    const tags = [...document.querySelectorAll("#tQuickTags .qtag.on")].map(b => b.dataset.tag);
    const file = document.getElementById("tPhoto").files[0];
    const photo_data = file ? await AtlasUtil.compressPhoto(file) : "";

    const now = new Date();
    const timeStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
    const rec = {
      author, floor, clean, vent, equip, tags,
      photo_url: photo_data, photo_source: photo_data ? author : "",
      comment: comment || (tags.length ? tags.join("、") : (photo_data ? "分享實景照片" : `${Math.round((clean + vent + equip) / 3)}★ 評分`)),
      time: timeStr
    };

    if (photo_data) {
      pushToCloud({ action: "addReview", feature_id: fid, review: Object.assign({}, rec, { photo_base64: photo_data, photo_url: "" }) });
      openDetailPanel(fid);
      AtlasUtil.showToast("已送出！含照片的評論將於確認無隱私疑慮後公開");
      return;
    }

    if (!AtlasState.toilet.reviews[fid]) AtlasState.toilet.reviews[fid] = [];
    AtlasState.toilet.reviews[fid].push(rec);
    localStorage.setItem("ntu_ppgis_reviews_v1", JSON.stringify(AtlasState.toilet.reviews));
    pushToCloud({ action: "addReview", feature_id: fid, review: Object.assign({}, rec, { photo_base64: "", photo_url: "" }) });
    App.refreshActiveLayers();
    openDetailPanel(fid);
    AtlasUtil.showToast("感謝貢獻！你的廁所評分已同步到雲端");
  }

  function openAddForm(lat, lon) {
    App.openPanel("參與式新增遺漏廁所", `
      <div class="p-section-rows"><div class="p-row"><span class="p-row-lbl">選定座標</span><span class="p-row-val">${lat}, ${lon}</span></div></div>
      <input id="ntName" class="field" placeholder="館舍與廁所名稱（必填，例如：地理系館 2F）" />
      <select id="ntCat" class="field">
        <option value="性別友善廁所">性別友善廁所</option>
        <option value="無障礙廁所">無障礙廁所</option>
        <option value="一般廁所" selected>一般廁所</option>
        <option value="哺集乳室">哺集乳室</option>
        <option value="師生共編點位">師生共編點位</option>
      </select>
      <select id="ntFloor" class="field">
        <option value="1F" selected>1F（一樓）</option><option value="B1">B1</option><option value="2F">2F</option>
        <option value="3F">3F</option><option value="4F">4F</option><option value="5F">5F</option><option value="6F以上">6F以上</option>
      </select>
      <textarea id="ntDesc" class="field" rows="2" placeholder="位置說明或備註（如：電梯右側、24小時開放）"></textarea>
      <input id="ntAuthor" class="field" placeholder="你的系級／暱稱（選填）" />
      <button class="btn primary" style="width:100%;" onclick="ToiletLayer.saveNewPoint(${lat},${lon})">送出並標記到地圖</button>
    `, "#0d9488");
  }

  function saveNewPoint(lat, lon) {
    const name = document.getElementById("ntName").value.trim();
    if (!name) return AtlasUtil.showToast("請輸入館舍與廁所名稱");
    const category = document.getElementById("ntCat").value;
    const floor = document.getElementById("ntFloor").value || "1F";
    const floorGrp = getFloorGroup(floor) || "一樓";
    const description = document.getElementById("ntDesc").value.trim();
    const author = document.getElementById("ntAuthor").value.trim() || "匿名台大人";
    const fid = "vgi_" + Date.now();
    const newFeat = {
      type: "Feature",
      geometry: { type: "Point", coordinates: [Number(lon.toFixed(6)), Number(lat.toFixed(6))] },
      properties: {
        feature_id: fid, category, campus: "參與式新增", name, floor,
        description: `【${floorGrp}】${description}（由 ${author} 共編新增）`,
        is_24h: description.includes("24小時") || description.includes("24H") ? "是" : "否",
        source: "PPGIS_User", photo_file: "", photo_url: "", photo_source: ""
      }
    };
    AtlasState.toilet.userPoints.push(newFeat);
    localStorage.setItem("ntu_ppgis_newpoints_v1", JSON.stringify(AtlasState.toilet.userPoints));
    pushToCloud({ action: "addPoint", feature: newFeat, photo_base64: "" });
    App.refreshActiveLayers();
    openDetailPanel(fid);
    AtlasUtil.showToast("已新增到地圖！歡迎接著給它第一個評分");
  }

  async function pushToCloud(payload) {
    if (!AtlasConfig.TOILET_API_URL) return;
    try {
      await fetch(AtlasConfig.TOILET_API_URL, {
        method: "POST", mode: "no-cors",
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: JSON.stringify(payload)
      });
    } catch (e) {}
  }

  async function syncFromCloud() {
    if (!AtlasConfig.TOILET_API_URL) return;
    try {
      const res = await fetch(AtlasConfig.TOILET_API_URL + "?action=getAll");
      const data = await res.json();
      if (data.reviews) {
        Object.entries(data.reviews).forEach(([fid, list]) => {
          if (fid === "__SITE_FEEDBACK__") return;
          AtlasState.toilet.reviews[fid] = list;
        });
      }
      if (Array.isArray(data.points)) AtlasState.toilet.userPoints = data.points;
      localStorage.setItem("ntu_ppgis_reviews_v1", JSON.stringify(AtlasState.toilet.reviews));
      localStorage.setItem("ntu_ppgis_newpoints_v1", JSON.stringify(AtlasState.toilet.userPoints));
      AtlasState.toilet.syncStatus = "雲端共編已連線";
      App.refreshActiveLayers();
    } catch (e) {
      AtlasState.toilet.syncStatus = "暫時離線（本機快取）";
    }
  }

  function setFilter(f) {
    AtlasState.toilet.filter = f;
    App.refreshActiveLayers();
  }

  function exportData(fmt) {
    const all = getAllFeatures().map(f => {
      const p = Object.assign({}, f.properties);
      const st = getStats(p.feature_id);
      p.rating_count = st.count;
      p.rating_avg = st.count ? Number(st.avg.toFixed(2)) : null;
      p.crowd_tags = Object.keys(st.tagCounts).join(";");
      return { type: "Feature", geometry: f.geometry, properties: p };
    });
    let blob, filename;
    if (fmt === "geojson") {
      blob = new Blob([JSON.stringify({ type: "FeatureCollection", name: "NTU_Restrooms_PPGIS", features: all }, null, 2)], { type: "application/geo+json;charset=utf-8" });
      filename = "台大廁所_參與式評分資料.geojson";
    } else {
      const cols = ["feature_id", "category", "campus", "name", "lat", "lon", "rating_count", "rating_avg", "crowd_tags"];
      const lines = [cols.join(",")];
      all.forEach(f => {
        const p = f.properties, [lon, lat] = f.geometry.coordinates;
        lines.push([p.feature_id, p.category, p.campus, p.name, lat, lon, p.rating_count, p.rating_avg ?? "", p.crowd_tags].map(v => `"${String(v ?? "").replace(/"/g, '""')}"`).join(","));
      });
      blob = new Blob(["\uFEFF" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" });
      filename = "台大廁所_參與式評分資料.csv";
    }
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    a.click();
  }

  return {
    CAT_META, ensureLoaded, render, hide, getAllFeatures, getStats, getPointCategories, getPrimaryMeta,
    selectById, openDetailPanel, openFloorPlan, closeFloorPlan, addCustomTag, submitReview,
    openAddForm, saveNewPoint, setFilter, exportData
  };
})();
