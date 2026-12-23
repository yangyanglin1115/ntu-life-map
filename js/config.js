/* =========================================================
   NTU Campus Atlas — Shared Configuration & Deck Metadata
   ========================================================= */
window.AtlasConfig = {
  FOOD_API_URL: "https://script.google.com/macros/s/AKfycbzaMJol2piVzmIX6TU46vopR_4ioiLWbhMo2AdOPJwHFcv8Ip3HSj0VElP1Vwch3CRDlQ/exec",
  TOILET_API_URL: "https://script.google.com/macros/s/AKfycbzmDTzAYkOBV8GkmLGWXlmk2u6OKZgIkBAGSK6j3kyjDbB4Bn7rCAF0JoSTL7nW7oK1Gg/exec",

  THEMES: [
    { id: "terracotta", name: "暖紙赤陶", sub: "溫暖圖誌紙感", swatches: ["#f1ece3", "#c2410c", "#231914"] },
    { id: "botanical", name: "臺大森綠", sub: "椰林校園草木", swatches: ["#e9f0ea", "#157347", "#12261c"] },
    { id: "ink", name: "製圖墨藍", sub: "經典編輯檔案", swatches: ["#eef1f6", "#1a56c4", "#0e1b2e"] },
    { id: "midnight", name: "深夜宵夜", sub: "深色護眼模式", swatches: ["#0f131a", "#f59e0b", "#1e2532"] }
  ],

  DECK_CARDS: [
    {
      id: "food",
      suit: "♠ 01",
      shortName: "美食地圖",
      title: "臺大美食地圖",
      countLabel: "329 處餐飲",
      desc: "校內與 118 巷、公館、溫州街步行 20 分鐘內真實營業店家與即時時段。",
      chips: ["營業中篩選", "10/20分步行圈", "只看正餐"],
      cardClass: "card-food",
      tagline: "校內與周邊步行 20 分鐘覓食指南",
      iconSvg: `<svg viewBox="0 0 24 24"><path d="M3 2v7c0 1.1.9 2 2 2h4a2 2 0 0 0 2-2V2"/><path d="M7 2v20"/><path d="M21 15V2a5 5 0 0 0-5 5v6c0 1.1.9 2 2 2h3zm0 0v7"/></svg>`
    },
    {
      id: "toilet",
      suit: "♥ 02",
      shortName: "廁所地圖",
      title: "臺大廁所地圖",
      countLabel: "214 處廁所",
      desc: "整合總務處與性平會圖資，收錄性別友善、無障礙、免治馬桶與館舍樓層平面圖。",
      chips: ["性別友善", "無障礙", "樓層平面圖"],
      cardClass: "card-toilet",
      tagline: "校內 214 處廁所・平面圖・師生快評",
      iconSvg: `<svg viewBox="0 0 24 24"><path d="M4 12h16v2a6 6 0 0 1-6 6h-4a6 6 0 0 1-6-6v-2z"/><path d="M6 12V5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v7"/><path d="M9 20l-1 2m7-2l1 2"/></svg>`
    },
    {
      id: "custom",
      suit: "★ 03",
      shortName: "自選套疊",
      title: "自選套疊圖層",
      countLabel: "最多 2 層",
      desc: "自由挑選最多 2 個校園圖層同框套疊瀏覽，自動視覺分層不打架。",
      chips: ["自由組合", "最多套疊 2 層", "自動視覺分層"],
      cardClass: "card-both",
      tagline: "自選套疊（最多 2 層）· 臺大校園生活圖誌",
      iconSvg: `<svg viewBox="0 0 24 24"><polygon points="12 2 2 7 12 12 22 7 12 2"/><polyline points="2 12 12 17 22 12"/><polyline points="2 17 12 22 22 17"/></svg>`
    },
    {
      id: "soon",
      suit: "＋ 04",
      shortName: "敬請期待",
      title: "下一張圖層…",
      countLabel: "盲盒預告",
      desc: "飲水機地圖？插座讀書點？還是下雨天遮雨動線？點這張牌許願下一張校園牌！",
      chips: ["飲水機", "插座讀書點", "遮雨動線"],
      cardClass: "card-soon",
      tagline: "NTU Campus Atlas",
      comingSoon: true,
      iconSvg: `<svg viewBox="0 0 24 24"><rect x="3" y="3" width="18" height="18" rx="4"/><line x1="12" y1="8" x2="12" y2="16"/><line x1="8" y1="12" x2="16" y2="12"/></svg>`
    }
  ],

  MAX_OVERLAY_LAYERS: 2,
  OVERLAY_OPTIONS: [
    { id: "food", name: "臺大美食地圖", sub: "329 處餐飲・圓/菱/方點", color: "#c2410c", ready: true },
    { id: "toilet", name: "臺大廁所地圖", sub: "214 處廁所・圓角方標", color: "#0d9488", ready: true },
    { id: "water", name: "校園飲水機地圖", sub: "即將推出・敬請期待", color: "#0284c7", ready: false },
    { id: "study", name: "插座與讀書點", sub: "即將推出・敬請期待", color: "#7c3aed", ready: false }
  ],

  ZONE_COLORS: { "校內": "#0a6644", "118巷": "#c2410c", "公館": "#1a56c4", "溫州街": "#6d28d9" },

  FOOD_TYPES: [
    { id: "飯食便當", label: "飯食・便當鍋物", color: "#c2410c", shape: "circle", group: "正餐・早午餐" },
    { id: "拉麵麵食", label: "拉麵・麵食水餃", color: "#dc2626", shape: "circle", group: "正餐・早午餐" },
    { id: "異國料理", label: "異國料理・餐酒", color: "#2563eb", shape: "circle", group: "正餐・早午餐" },
    { id: "早午餐・簡餐", label: "早午餐・咖啡簡餐", color: "#059669", shape: "circle", group: "正餐・早午餐" },
    { id: "小吃點心", label: "小吃・快速輕食", color: "#d97706", shape: "circle", group: "正餐・早午餐" },
    { id: "純咖啡廳", label: "純咖啡廳（非正餐）", color: "#6d28d9", shape: "diamond", group: "咖啡・飲品甜點" },
    { id: "手搖・甜品", label: "手搖・豆花冰品", color: "#db2777", shape: "square", group: "咖啡・飲品甜點" }
  ],

  FOOD_CAT_LIST: ["早午餐・簡餐", "飯食便當", "拉麵麵食", "異國料理", "小吃點心", "純咖啡廳", "手搖・甜品", "校內餐車", "高CP值", "必比登推薦", "讀書不限時"],
  FOOD_QUICK_TAGS: ["排隊值得", "吃得飽", "月底救星", "冷氣夠涼", "適合讀書", "有插座", "二訪必吃", "份量偏少"],

  TOILET_CATS: {
    "性別友善廁所": { color: "#7c3aed", radius: 7.4, label: "性別友善廁所", priority: 1 },
    "無障礙廁所":   { color: "#0d9488", radius: 6.8, label: "無障礙廁所",   priority: 2 },
    "免治馬桶":     { color: "#0284c7", radius: 7.0, label: "有免治馬桶",   priority: 3 },
    "哺集乳室":     { color: "#d97706", radius: 7.2, label: "哺集乳室",     priority: 4 },
    "師生共編點位": { color: "#e11d48", radius: 7.6, label: "師生共編點位", priority: 5 },
    "一般廁所":     { color: "#64748b", radius: 5.8, label: "一般廁所",     priority: 6 }
  },

  TOILET_QUICK_TAGS: [
    "有免治馬桶", "有消毒/坐墊紙", "有衛生棉", "有烘手機", "有衛生紙", "衛生紙沒了",
    "有掛鉤/置物架", "有洗手乳", "安靜乾淨", "空間寬敞", "潮濕/異味", "下課易排隊", "需門禁卡"
  ],

  TOILET_DEFAULT_REVIEWS: {
    "map_restroom_103_88": [{ author: "社群彙整", floor: "1F", clean: 5, vent: 5, equip: 4, tags: ["空間寬敞", "安靜乾淨", "有衛生紙"], comment: "總圖 1F 廁所寬敞明亮、清潔頻率高，期中期末考季人較多。", time: "2026-11" }],
    "map_restroom_39_43":  [{ author: "社群彙整", floor: "4F", clean: 5, vent: 5, equip: 5, tags: ["有免治馬桶", "安靜乾淨"], comment: "社科院高樓層與霖澤館周邊硬體新穎、安靜舒適，部分樓層配有免治馬桶。", time: "2026-11" }],
    "map_restroom_32_107": [{ author: "社群彙整", floor: "1F", clean: 5, vent: 5, equip: 5, tags: ["有免治馬桶", "安靜乾淨"], comment: "霖澤館廁所維護佳，空間乾淨無異味。", time: "2026-11" }]
  }
};
