/* =========================================================
   NTU Campus Atlas — Shared State & Utility Functions
   ========================================================= */
window.AtlasState = {
  // Active card: "food" | "toilet" | "custom"
  activeDeck: (localStorage.getItem("ntu_atlas_deck_v1") === "both" ? "custom" : localStorage.getItem("ntu_atlas_deck_v1")) || "food",
  customLayers: JSON.parse(localStorage.getItem("ntu_atlas_custom_layers_v1") || '["food","toilet"]'),
  hasChosenDeck: localStorage.getItem("ntu_atlas_deck_seen_v1") === "1",
  theme: localStorage.getItem("ntu_atlas_theme_v1") || localStorage.getItem("ntu_food_theme_v1") || "terracotta",
  basemapIdx: 0,
  showGates: true,
  showBuildings: true,
  query: "",
  userLatLng: null,
  pickingNewPoint: null, // null | "food" | "toilet"

  // Food state
  food: {
    loaded: false,
    data: null,
    gates: null,
    zone: "ALL",
    cat: "ALL",
    mealOnly: false,
    price: "ALL",
    maxWalkMin: 20,
    openOnly: false,
    previewTime: null,
    reviews: JSON.parse(localStorage.getItem("ntu_food_reviews_v1") || "{}"),
    userPoints: JSON.parse(localStorage.getItem("ntu_food_points_v1") || "[]"),
    overrides: {},
    visible: []
  },

  // Toilet state
  toilet: {
    loaded: false,
    data: null,
    floorplans: null,
    filter: "all", // all | 性別友善廁所 | 無障礙廁所 | 免治馬桶 | 哺集乳室 | 24h | rated4
    reviews: JSON.parse(localStorage.getItem("ntu_ppgis_reviews_v1") || "null") || JSON.parse(JSON.stringify(AtlasConfig.TOILET_DEFAULT_REVIEWS)),
    userPoints: JSON.parse(localStorage.getItem("ntu_ppgis_newpoints_v1") || "[]"),
    visible: [],
    syncStatus: "雲端連線中"
  }
};

window.AtlasUtil = {
  showToast(msg, ms = 2400) {
    const el = document.getElementById("toast");
    if (!el) return;
    el.textContent = msg;
    el.style.display = "block";
    clearTimeout(el._t);
    el._t = setTimeout(() => { el.style.display = "none"; }, ms);
  },

  escapeHtml(s) {
    return String(s || "").replace(/[&<>"']/g, m => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[m]));
  },

  formatReviewTime(raw) {
    const s = String(raw || "").trim();
    if (!s) return "";
    if (/^\d{4}-\d{2}(-\d{2})?$/.test(s)) return s;
    const d = new Date(s);
    if (!isNaN(d.getTime())) {
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    }
    return s.slice(0, 10);
  },

  haversineM(lat1, lon1, lat2, lon2) {
    const R = 6371000, r = Math.PI / 180;
    const dLat = (lat2 - lat1) * r, dLon = (lon2 - lon1) * r;
    const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * r) * Math.cos(lat2 * r) * Math.sin(dLon / 2) ** 2;
    return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  },

  formatDist(m) {
    return m >= 1000 ? `${(m / 1000).toFixed(2)} km` : `${Math.round(m)} m`;
  },

  compressPhoto(file) {
    return new Promise(resolve => {
      if (!file) return resolve("");
      const reader = new FileReader();
      reader.onload = e => {
        const img = new Image();
        img.onload = () => {
          const scale = img.width > 900 ? 900 / img.width : 1;
          const c = document.createElement("canvas");
          c.width = Math.round(img.width * scale);
          c.height = Math.round(img.height * scale);
          c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
          resolve(c.toDataURL("image/jpeg", 0.72));
        };
        img.onerror = () => resolve("");
        img.src = e.target.result;
      };
      reader.readAsDataURL(file);
    });
  },

  updateUrlLayer(layer) {
    try {
      const url = new URL(location.href);
      url.searchParams.set("layer", layer);
      history.replaceState(null, "", url.toString());
    } catch (e) {}
  }
};
