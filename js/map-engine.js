/* =========================================================
   NTU Campus Atlas — Shared Leaflet Map Engine
   Single persistent map instance with strict Z-index panes
   ========================================================= */
window.MapEngine = (() => {
  const MAP_BOUNDS = L.latLngBounds([24.994, 121.495], [25.058, 121.575]);

  // Extended Canvas Marker supporting circle, diamond, square, and rounded-square (toilets)
  const ShapeMarker = L.CircleMarker.extend({
    _updatePath: function () {
      const shape = this.options.shape || "circle";
      if (shape === "circle") {
        this._renderer._updateCircle(this);
        return;
      }
      const rdr = this._renderer;
      if (!rdr._drawing || this._empty()) return;
      const p = this._point;
      const ctx = rdr._ctx;
      const r = Math.max(Math.round(this._radius), 1);
      ctx.beginPath();
      if (shape === "diamond") {
        const d = r * 1.18;
        ctx.moveTo(p.x, p.y - d);
        ctx.lineTo(p.x + d, p.y);
        ctx.lineTo(p.x, p.y + d);
        ctx.lineTo(p.x - d, p.y);
        ctx.closePath();
      } else if (shape === "square") {
        const s = r * 0.92;
        ctx.rect(p.x - s, p.y - s, s * 2, s * 2);
      } else if (shape === "rounded-sq") {
        const s = r * 0.98;
        const cr = Math.max(2, s * 0.38);
        const x = p.x - s, y = p.y - s, w = s * 2, h = s * 2;
        ctx.moveTo(x + cr, y);
        ctx.lineTo(x + w - cr, y);
        ctx.quadraticCurveTo(x + w, y, x + w, y + cr);
        ctx.lineTo(x + w, y + h - cr);
        ctx.quadraticCurveTo(x + w, y + h, x + w - cr, y + h);
        ctx.lineTo(x + cr, y + h);
        ctx.quadraticCurveTo(x, y + h, x, y + h - cr);
        ctx.lineTo(x, y + cr);
        ctx.quadraticCurveTo(x, y, x + cr, y);
        ctx.closePath();
      }
      rdr._fillStroke(ctx, this);
    }
  });

  const map = L.map("map", {
    center: [25.0175, 121.5382],
    zoom: 15,
    minZoom: 13,
    maxZoom: 19,
    maxBounds: MAP_BOUNDS,
    maxBoundsViscosity: 0.85,
    zoomControl: false,
    preferCanvas: true,
    wheelDebounceTime: 40,
    tapTolerance: 15
  });

  // Strict pane z-index hierarchy
  map.createPane("buildingsPane").style.zIndex = 360;
  map.createPane("labelsPane").style.zIndex = 420;
  map.getPane("labelsPane").style.pointerEvents = "none";
  map.createPane("gatesPane").style.zIndex = 455;
  map.createPane("foodPane").style.zIndex = 480;
  map.createPane("toiletsPane").style.zIndex = 495;

  const bldgCanvas = L.canvas({ padding: 0.5, pane: "buildingsPane" });
  const foodCanvas = L.canvas({ padding: 0.5, pane: "foodPane" });
  const toiletsCanvas = L.canvas({ padding: 0.5, pane: "toiletsPane" });

  const baseOpts = { maxZoom: 19, minZoom: 13, updateWhenZooming: false, updateWhenIdle: true, keepBuffer: 4 };
  const BASEMAPS = [
    { name: "國土測繪彩色圖", sub: "清晰街廓與道路", layer: L.tileLayer("https://wmts.nlsc.gov.tw/wmts/EMAP/default/GoogleMapsCompatible/{z}/{y}/{x}", { ...baseOpts, attribution: "© 內政部國土測繪中心" }) },
    { name: "國土測繪灰階圖", sub: "極簡淺灰高對比", layer: L.tileLayer("https://wmts.nlsc.gov.tw/wmts/EMAP01/default/GoogleMapsCompatible/{z}/{y}/{x}", { ...baseOpts, attribution: "© 內政部國土測繪中心" }) },
    { name: "Esri 衛星影像", sub: "真實空拍地形", layer: L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}", { ...baseOpts, attribution: "© Esri" }) }
  ];
  BASEMAPS[0].layer.addTo(map);

  let bldgLayer = null;
  let bldgLabels = [];
  const labelGroup = L.layerGroup().addTo(map);
  const gatesLayer = L.layerGroup().addTo(map);

  async function loadBaseCampusData() {
    try {
      const [bRes, lRes, gRes] = await Promise.all([
        fetch("data/buildings.json"),
        fetch("data/bldg_labels.json"),
        fetch("data/gates.json")
      ]);
      const [bData, lData, gData] = await Promise.all([bRes.json(), lRes.json(), gRes.json()]);
      bldgLabels = lData || [];
      AtlasState.food.gates = gData;

      bldgLayer = L.geoJSON(bData, {
        pane: "buildingsPane",
        renderer: bldgCanvas,
        interactive: false,
        style: { color: "#94a3b8", weight: 0.85, fillColor: "#cbd5e1", fillOpacity: 0.22 }
      });
      renderBuildingLabels();

      (gData.features || []).forEach(f => {
        const [lon, lat] = f.geometry.coordinates;
        const p = f.properties;
        L.marker([lat, lon], {
          pane: "gatesPane",
          icon: L.divIcon({ className: "gate-label", html: p.gate_id, iconSize: [30, 18], iconAnchor: [15, 9] })
        }).bindTooltip(`<b>${AtlasUtil.escapeHtml(p.name)}</b><br/>${AtlasUtil.escapeHtml(p.desc)}`, { className: "rm-tip", direction: "top" }).addTo(gatesLayer);
      });
    } catch (e) {
      console.warn("Base campus data load error:", e);
    }
  }

  function renderBuildingLabels() {
    labelGroup.clearLayers();
    const z = map.getZoom();
    if (bldgLayer) {
      const shouldShow = AtlasState.showBuildings && z >= 15;
      if (shouldShow && !map.hasLayer(bldgLayer)) bldgLayer.addTo(map);
      else if (!shouldShow && map.hasLayer(bldgLayer)) map.removeLayer(bldgLayer);
    }
    if (!AtlasState.showBuildings || z < 17) return;
    const bounds = map.getBounds();
    const placed = [];
    for (const b of bldgLabels) {
      if (!bounds.contains([b.lat, b.lon])) continue;
      const pt = map.latLngToContainerPoint([b.lat, b.lon]);
      if (placed.some(p => Math.abs(p.x - pt.x) < 62 && Math.abs(p.y - pt.y) < 18)) continue;
      placed.push(pt);
      L.marker([b.lat, b.lon], {
        pane: "labelsPane",
        interactive: false,
        icon: L.divIcon({ className: "bldg-label", html: AtlasUtil.escapeHtml(b.n), iconSize: [90, 14], iconAnchor: [45, 7] })
      }).addTo(labelGroup);
    }
  }

  function updateCustomScale() {
    const el = document.getElementById("customScale");
    if (!el) return;
    const center = map.getCenter();
    const p1 = map.latLngToContainerPoint(center);
    const ll2 = map.containerPointToLatLng([p1.x + 100, p1.y]);
    const mPer100px = AtlasUtil.haversineM(center.lat, center.lng, ll2.lat, ll2.lng);
    const nice = [50, 100, 200, 300, 500, 1000, 2000];
    let chosen = nice[0];
    for (const n of nice) { if (n <= mPer100px * 1.15) chosen = n; }
    const px = Math.max(46, Math.round((chosen / mPer100px) * 100));
    const half = chosen >= 1000 ? `${chosen / 2000}` : `${chosen / 2}`;
    const full = chosen >= 1000 ? `${chosen / 1000}` : `${chosen}`;
    const unit = chosen >= 1000 ? "km" : "m";
    el.innerHTML = `
      <div class="csb-labels" style="width:${px}px"><span>0</span><span>${half}</span><span>${full}</span></div>
      <div class="csb-bar-row">
        <div class="csb-bar" style="width:${px}px">
          <div class="csb-seg-dark"></div><div class="csb-seg-light"></div>
          <div class="csb-seg-dark"></div><div class="csb-seg-light"></div>
        </div>
        <span class="csb-unit">${unit}</span>
      </div>`;
  }

  map.on("zoomend moveend", () => { renderBuildingLabels(); updateCustomScale(); });
  map.once("movestart click", () => {
    const h = document.getElementById("hint");
    if (h) h.classList.add("hidden");
  });
  updateCustomScale();

  // GPS + Electronic Compass
  let gpsMarker = null;
  let compassActive = false;
  function startCompass() {
    if (compassActive) return;
    const handler = e => {
      const h = e.webkitCompassHeading ?? (e.alpha != null ? (360 - e.alpha) % 360 : null);
      const beam = document.getElementById("gpsBeam");
      if (h != null && beam) {
        beam.style.display = "block";
        beam.style.transform = `rotate(${Math.round(h)}deg)`;
      }
    };
    if (typeof DeviceOrientationEvent !== "undefined" && typeof DeviceOrientationEvent.requestPermission === "function") {
      DeviceOrientationEvent.requestPermission().then(res => {
        if (res === "granted") { compassActive = true; window.addEventListener("deviceorientation", handler, true); }
      }).catch(() => {});
    } else {
      compassActive = true;
      window.addEventListener("deviceorientationabsolute", handler, true);
      window.addEventListener("deviceorientation", handler, true);
    }
  }

  function locateUser() {
    if (!navigator.geolocation) return AtlasUtil.showToast("此瀏覽器不支援定位功能");
    startCompass();
    const btn = document.getElementById("btnGps");
    const origHtml = btn ? (btn.dataset.origHtml || btn.innerHTML) : "";
    if (btn) {
      if (!btn.dataset.origHtml) btn.dataset.origHtml = origHtml;
      btn.classList.add("locating");
      btn.innerHTML = `<span class="atlas-orb" aria-label="定位中"></span>`;
    }
    const restoreBtn = (tracking) => {
      if (!btn) return;
      btn.classList.remove("locating");
      if (tracking) btn.classList.add("tracking"); else btn.classList.remove("tracking");
      if (btn.dataset.origHtml) btn.innerHTML = btn.dataset.origHtml;
    };
    navigator.geolocation.getCurrentPosition(pos => {
      restoreBtn(true);
      const { latitude: lat, longitude: lon } = pos.coords;
      AtlasState.userLatLng = [lat, lon];
      if (!gpsMarker) {
        gpsMarker = L.marker([lat, lon], {
          zIndexOffset: 700, interactive: false,
          icon: L.divIcon({
            className: "",
            html: `<div class="gps-wrap"><div class="gps-beam" id="gpsBeam"></div><div class="gps-dot"></div></div>`,
            iconSize: [24, 24], iconAnchor: [12, 12]
          })
        }).addTo(map);
      } else {
        gpsMarker.setLatLng([lat, lon]);
      }
      if (MAP_BOUNDS.contains([lat, lon])) {
        map.flyTo([lat, lon], 17, { duration: 0.7 });
        AtlasUtil.showToast("已定位至你的目前位置");
      } else {
        AtlasUtil.showToast("你目前位置超出臺大地圖範圍", 3000);
      }
    }, () => {
      restoreBtn(false);
      AtlasUtil.showToast("無法取得定位，請確認瀏覽器定位權限");
    }, { enableHighAccuracy: true, timeout: 8000 });
  }

  function setBasemap(idx) {
    if (idx === AtlasState.basemapIdx || !BASEMAPS[idx]) return;
    map.removeLayer(BASEMAPS[AtlasState.basemapIdx].layer);
    AtlasState.basemapIdx = idx;
    BASEMAPS[idx].layer.addTo(map);
    AtlasUtil.showToast(`底圖已切換為：${BASEMAPS[idx].name}`);
  }

  function toggleGates() {
    AtlasState.showGates = !AtlasState.showGates;
    if (AtlasState.showGates) map.addLayer(gatesLayer);
    else map.removeLayer(gatesLayer);
  }

  function toggleBuildings() {
    AtlasState.showBuildings = !AtlasState.showBuildings;
    renderBuildingLabels();
  }

  function flyCampus(which) {
    if (which === "main") map.flyTo([25.0175, 121.5382], 16, { duration: 0.65 });
    else if (which === "shuiyuan") map.flyTo([25.0139, 121.5290], 17, { duration: 0.65 });
    else if (which === "downtown") map.flyTo([25.0410, 121.5212], 17, { duration: 0.65 });
  }

  return {
    map, MAP_BOUNDS, ShapeMarker, BASEMAPS,
    foodCanvas, toiletsCanvas, gatesLayer,
    loadBaseCampusData, renderBuildingLabels, locateUser,
    setBasemap, toggleGates, toggleBuildings, flyCampus
  };
})();
