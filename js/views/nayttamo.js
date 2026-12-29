// Decife Mesh Mode — Interactive Spatial Calendar × Potential Canvas (Näyttämö)
// Security: ZERO innerHTML, ZERO inline handlers, XML-escaped fallback SVG data URIs.

import { listItems } from "../api.js?v=17";
import {
  el,
  formatDateRange,
  formatLocation,
  formatPrice,
  helsinkiTodayIso,
  pickSummary,
  renderLogoImg,
  safeExternalUrl,
} from "../core/format.js?v=17";
import { applyThemeAndWallpaper } from "../core/state.js?v=17";

const SVG_NS = "http://www.w3.org/2000/svg";
const PX = 38;
const PY = 54;
const PW = 858;
const PH = 432;
const YEAR_DAYS = 365;
const Y_SPAN = PH - 28;
const INIT_ZOOM = 0.94;
const INIT_CAM_X = -32;
const INIT_CAM_Y = -14;

const dayToWX = (d) => (d / 30) * PW;
const potToWY = (p) => Y_SPAN - (p / 100) * Y_SPAN;
const YEAR_WX = dayToWX(YEAR_DAYS);
const MIN_ZOOM = 30 / (YEAR_DAYS + 26);
const ZOOM_Y_FULL = PH / (Y_SPAN + 56);

function getZoomY(z) {
  if (z >= 1.0) return z;
  const t = Math.max(0, (z - MIN_ZOOM) / (1.0 - MIN_ZOOM));
  return ZOOM_Y_FULL + t * (1.0 - ZOOM_Y_FULL);
}

const CAT_TO_ZONE = {
  EVENT: "events",
  JOB: "jobs",
  OPPORTUNITY: "opportunities",
  DEAL: "deals",
  NEWS: "news",
};

const ZONE_ORDER = ["events", "jobs", "opportunities", "deals", "news", "saved"];

const ZONES = {
  events: {
    label: "Events",
    fill: "#2563EB",
    stroke: "#FFFFFF",
    pillBg: "#2563EB",
    pillFg: "#FFFFFF",
    defDay: 5,
    defPot: 56,
  },
  jobs: {
    label: "Jobs",
    fill: "#059669",
    stroke: "#FFFFFF",
    pillBg: "#059669",
    pillFg: "#FFFFFF",
    defDay: 18,
    defPot: 82,
  },
  opportunities: {
    label: "Opportunities",
    fill: "#D97706",
    stroke: "#FFFFFF",
    pillBg: "#D97706",
    pillFg: "#FFFFFF",
    defDay: 12,
    defPot: 86,
  },
  deals: {
    label: "Deals",
    fill: "#E11D48",
    stroke: "#FFFFFF",
    pillBg: "#E11D48",
    pillFg: "#FFFFFF",
    defDay: 4,
    defPot: 38,
  },
  news: {
    label: "News",
    fill: "#7C3AED",
    stroke: "#FFFFFF",
    pillBg: "#7C3AED",
    pillFg: "#FFFFFF",
    defDay: 9,
    defPot: 54,
  },
  saved: {
    label: "Saved",
    fill: "#0E9F3E",
    stroke: "#FFFFFF",
    pillBg: "#0E9F3E",
    pillFg: "#FFFFFF",
    defDay: 22,
    defPot: 30,
  },
};

const GENERIC_TAGS = new Set([
  "free",
  "remote",
  "helsinki",
  "espoo",
  "vantaa",
  "general",
  "finland",
  "online",
  "english",
  "finnish",
]);

function xmlEsc(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function svgEl(tag, attrs = {}, children = []) {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === null || v === undefined || v === false) continue;
    node.setAttribute(k, String(v));
  }
  for (const c of Array.isArray(children) ? children : [children]) {
    if (!c) continue;
    if (typeof c === "string" || typeof c === "number") {
      node.appendChild(document.createTextNode(String(c)));
    } else {
      node.appendChild(c);
    }
  }
  return node;
}

function makeOrbCluster(className, count) {
  const orbs = [];
  for (let i = 0; i < count; i++) orbs.push(document.createElement("i"));
  return el("span", { className: `nay-orb-cluster ${className}`, "aria-hidden": "true" }, orbs);
}

function makeWebGlobeSvg() {
  return svgEl(
    "svg",
    {
      width: 17,
      height: 17,
      viewBox: "0 0 24 24",
      fill: "none",
      stroke: "currentColor",
      "stroke-width": "1.5",
      "stroke-linecap": "round",
      "stroke-linejoin": "round",
      "aria-hidden": "true",
      style: "display:block;",
    },
    [
      svgEl("circle", { cx: 12, cy: 12, r: 9.5 }),
      svgEl("ellipse", { cx: 12, cy: 12, rx: 4.5, ry: 9.5 }),
      svgEl("line", { x1: 2.5, y1: 12, x2: 21.5, y2: 12 }),
      svgEl("line", { x1: 12, y1: 2.5, x2: 12, y2: 21.5 }),
      svgEl("path", { d: "M4.2 7.5 Q12 9.4 19.8 7.5" }),
      svgEl("path", { d: "M4.2 16.5 Q12 14.6 19.8 16.5" }),
      svgEl("circle", { cx: 12, cy: 12, r: 1.1, fill: "currentColor", stroke: "none" }),
    ]
  );
}

function parseIsoUtc(iso) {
  const parts = String(iso || "").slice(0, 10).split("-").map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return null;
  return Date.UTC(parts[0], parts[1] - 1, parts[2]);
}

function shortTitle(title) {
  const clean = String(title || "Untitled").replace(/\s+/g, " ").trim();
  if (clean.length <= 20) return clean;
  const words = clean.split(" ");
  let out = "";
  for (const w of words) {
    const next = out ? `${out} ${w}` : w;
    if (next.length > 20) break;
    out = next;
    if (out.split(" ").length >= 3) break;
  }
  return out || clean.slice(0, 19) + "…";
}

function makeWallpaperSvg(c1, c2, c3, ringCol) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice"><defs><linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="${xmlEsc(c1)}"/><stop offset="55%" stop-color="${xmlEsc(c2)}"/><stop offset="100%" stop-color="${xmlEsc(c3)}"/></linearGradient><radialGradient id="g1" cx="0.28" cy="0.35" r="0.55"><stop offset="0%" stop-color="${xmlEsc(ringCol)}" stop-opacity="0.26"/><stop offset="100%" stop-color="${xmlEsc(ringCol)}" stop-opacity="0"/></radialGradient></defs><rect width="1600" height="900" fill="url(#bg)"/><rect width="1600" height="900" fill="url(#g1)"/><circle cx="1180" cy="310" r="340" fill="none" stroke="${xmlEsc(ringCol)}" stroke-opacity="0.14" stroke-width="2"/><circle cx="1040" cy="430" r="210" fill="${xmlEsc(ringCol)}" fill-opacity="0.06"/><path d="M0,720 Q420,610 860,690 T1600,630 L1600,900 L0,900 Z" fill="#000000" fill-opacity="0.22"/></svg>`;
  return `url("data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}")`;
}

const HOME_WALLPAPERS = {
  mist: { name: "Nordic Mist", bg: makeWallpaperSvg("#F7F8FA", "#ECFDF5", "#EFF6FF", "#0E9F3E") },
  obsidian: { name: "Obsidian", bg: makeWallpaperSvg("#111316", "#181B20", "#0E1014", "#28C728") },
  cobalt: { name: "Night Cobalt", bg: makeWallpaperSvg("#0F172A", "#1E293B", "#090D16", "#38BDF8") },
  forest: { name: "Deep Pine", bg: makeWallpaperSvg("#0F2418", "#163524", "#0A1710", "#4ADE80") },
  amber: { name: "Soft Sand", bg: makeWallpaperSvg("#FAF8F5", "#F3EFE8", "#ECE7DF", "#D97706") },
};

function makeFallbackThumb(node, dayLabel) {
  const seed = (Number(node.id) || 1) * 37;
  const toneA = ["#13221A", "#172554", "#1E293B", "#1F2937"][Math.abs(node.id || 0) % 4];
  const toneB = ["#1E3A2F", "#1E3A8A", "#334155", "#374151"][(Math.abs(node.id || 0) + 1) % 4];
  const lineC = "#94A3B8";
  const z = ZONES[node.cat] || ZONES.events;
  const catLabel = xmlEsc(z.label.toUpperCase());
  const dLabel = xmlEsc(dayLabel);
  let motif = "";
  if (node.cat === "events") {
    motif = `<circle cx="${115 + (seed % 70)}" cy="82" r="46" fill="none" stroke="${lineC}" stroke-opacity="0.34" stroke-width="1.5"/><circle cx="${115 + (seed % 70)}" cy="82" r="24" fill="${z.fill}" fill-opacity="0.34"/><line x1="20" y1="128" x2="260" y2="128" stroke="${lineC}" stroke-opacity="0.28" stroke-width="1"/>`;
  } else if (node.cat === "jobs") {
    motif = `<rect x="34" y="${46 + (seed % 26)}" width="44" height="92" fill="${z.fill}" fill-opacity="0.26"/><rect x="86" y="${28 + (seed % 18)}" width="52" height="110" fill="#94A3B8" fill-opacity="0.22"/><rect x="148" y="${62 + (seed % 22)}" width="48" height="76" fill="#64748B" fill-opacity="0.3"/>`;
  } else if (node.cat === "deals") {
    motif = `<rect x="76" y="34" width="128" height="88" rx="10" fill="#111316" fill-opacity="0.55" stroke="${z.fill}" stroke-opacity="0.55" stroke-width="1.5"/><circle cx="140" cy="78" r="24" fill="none" stroke="#CBD5E1" stroke-opacity="0.5" stroke-width="2"/>`;
  } else if (node.cat === "news") {
    motif = `<rect x="26" y="42" width="112" height="16" rx="2" fill="${z.fill}" fill-opacity="0.32"/><rect x="26" y="68" width="94" height="58" rx="3" fill="#64748B" fill-opacity="0.32"/><line x1="134" y1="74" x2="252" y2="74" stroke="${lineC}" stroke-opacity="0.4" stroke-width="2"/><line x1="134" y1="94" x2="236" y2="94" stroke="${lineC}" stroke-opacity="0.28" stroke-width="1.5"/>`;
  } else {
    motif = `<line x1="28" y1="42" x2="252" y2="42" stroke="${lineC}" stroke-opacity="0.25" stroke-width="1"/><line x1="28" y1="78" x2="252" y2="78" stroke="${lineC}" stroke-opacity="0.25" stroke-width="1"/><rect x="36" y="32" width="18" height="18" rx="3" fill="none" stroke="${z.fill}" stroke-opacity="0.7" stroke-width="1.6"/><rect x="72" y="68" width="122" height="14" rx="3" fill="#94A3B8" fill-opacity="0.35"/>`;
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 280 160"><defs><linearGradient id="t${xmlEsc(node.id)}" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="${toneA}"/><stop offset="100%" stop-color="${toneB}"/></linearGradient></defs><rect width="280" height="160" fill="url(#t${xmlEsc(node.id)})"/>${motif}<text x="16" y="25" font-family="Plus Jakarta Sans,Inter,sans-serif" font-size="11" font-weight="700" fill="#FFFFFF" letter-spacing="0.8">${catLabel}</text><text x="264" y="25" text-anchor="end" font-family="Inter,sans-serif" font-size="11" font-weight="500" fill="#FFFFFF">${dLabel}</text></svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

function makeFallbackPoster(node) {
  const palettes = {
    jobs: ["#064E3B", "#047857", "#34D399", "CAREER"],
    events: ["#1E3A8A", "#1D4ED8", "#60A5FA", "HELSINKI EVENT"],
    deals: ["#881337", "#BE123C", "#FB7185", "ACTIVE DEAL"],
    opportunities: ["#78350F", "#B45309", "#FBBF24", "OPPORTUNITY"],
    news: ["#4C1D95", "#6D28D9", "#C084FC", "NEWS BRIEF"],
    saved: ["#064E3B", "#0E9F3E", "#8CE816", "SAVED PICK"],
  };
  const key = node.isSaved ? "saved" : node.cat;
  const [bg1, bg2, acc, kicker] = palettes[key] || palettes.events;
  const titleText = xmlEsc(node.short || node.title);
  const whereText = xmlEsc(node.where || "Helsinki").slice(0, 42);
  const whenText = xmlEsc(node.when || "Ongoing").slice(0, 32);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 420"><defs><linearGradient id="p${xmlEsc(node.id)}" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="${bg1}"/><stop offset="100%" stop-color="${bg2}"/></linearGradient></defs><rect width="800" height="420" fill="url(#p${xmlEsc(node.id)})"/><path d="M560,60 C660,20 770,95 740,210 C710,320 560,340 490,250 C430,175 460,100 560,60 Z" fill="${acc}" fill-opacity="0.22" stroke="${acc}" stroke-opacity="0.45" stroke-width="2"/><circle cx="110" cy="360" r="145" fill="${acc}" fill-opacity="0.14"/><rect x="44" y="40" rx="14" width="210" height="32" fill="${acc}" fill-opacity="0.24" stroke="${acc}" stroke-width="1.5"/><text x="149" y="61" text-anchor="middle" font-family="Plus Jakarta Sans,Inter,sans-serif" font-size="14" font-weight="700" fill="${acc}" letter-spacing="1.2">${xmlEsc(kicker)}</text><rect x="610" y="40" rx="14" width="146" height="32" fill="rgba(0,0,0,0.42)" stroke="rgba(255,255,255,0.28)" stroke-width="1.5"/><text x="683" y="61" text-anchor="middle" font-family="Inter,sans-serif" font-size="13" font-weight="700" fill="#FFFFFF">Potential ${xmlEsc(node.potential)}/100</text><text x="44" y="198" font-family="Plus Jakarta Sans,Inter,sans-serif" font-size="50" font-weight="700" fill="#FFFFFF">${titleText}</text><text x="44" y="252" font-family="Inter,sans-serif" font-size="23" font-weight="400" fill="#E5E7EB">${whereText}</text><line x1="44" y1="334" x2="756" y2="334" stroke="#FFFFFF" stroke-opacity="0.22" stroke-width="2"/><text x="44" y="376" font-family="Inter,sans-serif" font-size="20" font-weight="600" fill="${acc}">${whenText} · Relevance ${xmlEsc(node.relevance)}%</text></svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

function loadJsonStorage(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function saveJsonStorage(key, val) {
  try {
    localStorage.setItem(key, JSON.stringify(val));
  } catch {
    // ignore storage quota errors
  }
}

function readCustomWallpaper() {
  try {
    const v = localStorage.getItem("decife_nayttamo_wp_custom") || "";
    if (v.startsWith("https://") || v.startsWith("http://") || v.startsWith("data:image/")) return v;
  } catch {
    // ignore
  }
  return "";
}

function isLightOrbText() {
  return false;
}

function buildSuggestionLine(node) {
  if (node.potential >= 85) return `Top Pick · ${node.potential}/100 potential & ${node.relevance}% match`;
  if (node.day >= 0 && node.day <= 3) return `Coming up soon · ${node.when}`;
  if (node.cat === "deals") return `Active deal · ${node.where}`;
  if (node.cat === "opportunities") return `Opportunity · ${node.when}`;
  if (node.cat === "events") return `Helsinki event · ${node.when}`;
  if (node.cat === "news") return `News brief · ${node.where}`;
  return `Suggested · Relevance ${node.relevance}/100`;
}

function copyShareLink(item, modals) {
  if (modals && typeof modals.shareItem === "function") {
    modals.shareItem(item);
    return;
  }
  const shareUrl = `${window.location.origin}/?item=${item.id}`;
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(shareUrl).then(
      () => modals.showToast("Share link copied."),
      () => modals.showToast(shareUrl)
    );
  } else {
    modals.showToast(shareUrl);
  }
}

export function mount(rootEl, store, modals) {
  const todayIso = helsinkiTodayIso();
  const todayUtc = parseIsoUtc(todayIso) || Date.now();
  const todayDateObj = new Date(todayUtc);

  let destroyed = false;
  let rafId = 0;
  let searchTimer = null;
  let fetchSeq = 0;
  let calFetchSeq = 0;

  // Sub-view & UI state
  let activeView = "graph"; // graph | home | explore | todo | calendar | settings
  let tab = "all";
  let sortBy = "relevance";
  let exploreCat = "all";
  let exploreSort = "relevance";
  let exploreSortAsc = false;
  let globalSearch = store.state.q || "";
  let areaFilterText = "";
  let graphFilter = { cat: "all", from: "", to: "", q: "" };
  let selectedItemId = null;
  let hoveredItemId = null;
  let homeWpOpen = false;
  let homeWpId = "mist";
  let homeCustomWp = readCustomWallpaper();
  try {
    homeWpId = localStorage.getItem("decife_nayttamo_wp_id") || "mist";
  } catch {
    // ignore
  }

  // Todo state persisted locally
  let customTodos = loadJsonStorage("decife_nayttamo_todos", []);
  if (!Array.isArray(customTodos)) customTodos = [];
  let todoDoneIds = new Set(loadJsonStorage("decife_nayttamo_done", []));

  // Calendar state anchored to real Helsinki current month
  let calScope = "all";
  let calYear = todayDateObj.getUTCFullYear();
  let calMonth = todayDateObj.getUTCMonth();
  let calDayOffset = null;
  const loadedCalMonths = new Set();

  // Data caches
  const rawById = new Map();
  const calExtraById = new Map();
  const searchResultIds = new Set();
  let hasLiveSearchResults = false;
  let isSearchingRemote = false;
  let isLoadingCatalog = false;
  let nodes = [];
  let constellationEdges = [];
  const thumbCache = new Map();
  const posterCache = new Map();

  // Camera & physics state
  let zoom = INIT_ZOOM;
  let targetZoom = INIT_ZOOM;
  let camX = INIT_CAM_X;
  let targetCamX = INIT_CAM_X;
  let camY = INIT_CAM_Y;
  let targetCamY = INIT_CAM_Y;
  let velX = 0;
  let velY = 0;
  let isPanning = false;
  let wasDragging = false;
  let activePointerId = null;
  let downHit = { nodeId: null, catHub: null };
  let panStart = { x: 0, y: 0, camX: 0, camY: 0, lastX: 0, lastY: 0, lastT: 0 };
  let pointerWorldX = null;
  let pointerWorldY = null;
  let lastLodRendered = 1;
  let latestNodePositions = new Map();
  let latestHubPositions = new Map();
  let lastGraphNodeKey = "";
  const nodeScreenPosCache = new Map();
  let prevOrganizeMode = false;
  let exitOrganizeFrames = 0;
  let homeTransferBusy = false;

  // ==================== DATA NORMALIZATION ====================
  function formatDayOffsetLabel(dayFloat) {
    const dt = new Date(todayUtc + Math.round(dayFloat) * 86400000);
    return new Intl.DateTimeFormat("en-GB", {
      month: "short",
      day: "numeric",
      timeZone: "UTC",
    }).format(dt);
  }

  function offsetToIso(offset) {
    return new Date(todayUtc + offset * 86400000).toISOString().slice(0, 10);
  }

  function isoToOffset(isoStr) {
    const utc = parseIsoUtc(isoStr);
    if (utc === null) return null;
    return Math.round((utc - todayUtc) / 86400000);
  }

  function recomputeNodes() {
    const preferredLangs = store.state.profile.preferred_languages || ["en", "fi"];
    const dismissed = store.state.dismissedIds;
    const muted = store.state.mutedSources;
    const savedIds = store.state.savedIds;

    const allRaw = [];
    for (const raw of rawById.values()) {
      if (!raw || !raw.id) continue;
      if (dismissed.has(raw.id)) continue;
      if (muted.has(raw.source_slug) || (raw.organization && muted.has(raw.organization))) continue;
      allRaw.push(raw);
    }

    const catSeenCount = {};
    const built = allRaw.map((raw, idx) => {
      const cat = CAT_TO_ZONE[raw.category] || "events";
      const z = ZONES[cat];
      catSeenCount[cat] = (catSeenCount[cat] || 0) + 1;
      const catIdx = catSeenCount[cat];

      const rawDateIso =
        raw.event_date ||
        raw.deadline ||
        (raw.category === "DEAL" && raw.expires_at ? raw.expires_at.slice(0, 10) : null);
      const jitter = (((raw.id * 37) % 100) / 100 - 0.5) * 0.7;
      let day;
      let hasExplicitDate = false;
      if (rawDateIso) {
        const diff = isoToOffset(rawDateIso);
        if (diff !== null) {
          day = Math.max(-3, Math.min(360, diff)) + jitter;
          hasExplicitDate = true;
        }
      }
      if (!hasExplicitDate) {
        // Spread undated items cleanly across the opening month
        day = 0.8 + ((raw.id * 7 + catIdx * 5) % 23) + jitter;
      }

      const spread = ((raw.id * 17) % 15) - 7;
      const rankBonus = Math.max(0, 22 - idx * 0.25);
      let potential =
        (typeof raw.match_score === "number" ? raw.match_score : 46 + rankBonus) + spread;
      if (raw.category === "OPPORTUNITY") potential += 14;
      if (raw.prize) potential += 10;
      if (raw.category === "JOB") potential += 6;
      if (raw.is_free === true) potential += 6;
      if (raw.image_url) potential += 4;
      if (hasExplicitDate && day >= 0 && day <= 7) potential += 8;
      potential = Math.max(14, Math.min(96, Math.round(potential)));

      let relevance =
        typeof raw.match_score === "number"
          ? Math.round(raw.match_score)
          : Math.round(62 + rankBonus * 0.9 + ((raw.id * 13) % 17) - 6);
      if (raw.image_url) relevance += 3;
      if (raw.ai_enriched) relevance += 3;
      relevance = Math.max(45, Math.min(98, relevance));

      const isSaved = savedIds.has(raw.id);
      const whenText =
        formatDateRange(raw) ||
        (raw.category === "NEWS" ? "Recent" : raw.category === "DEAL" ? "Active deal" : "Ongoing");
      const whereText = formatLocation(raw) || raw.organization || "Helsinki";
      const priceText = formatPrice(raw);
      const summaryText = pickSummary(raw, preferredLangs);

      return {
        id: raw.id,
        raw,
        cat,
        zoneKey: isSaved ? "saved" : cat,
        isSaved,
        blobColor: z.fill,
        short: shortTitle(raw.title),
        title: raw.title || "Untitled",
        summary: summaryText || "",
        when: whenText,
        where: priceText ? `${whereText} · ${priceText}` : whereText,
        day,
        rawDay: hasExplicitDate ? Math.round(day - jitter) : null,
        hasExplicitDate,
        potential,
        relevance,
        lod: 3,
        url: safeExternalUrl(raw.action_link),
        imageUrl: safeExternalUrl(raw.image_url),
        organization: raw.organization || "",
        tags: Array.isArray(raw.tags) ? raw.tags.map((t) => String(t).toLowerCase()) : [],
      };
    });

    // Assign balanced LOD tiers: ~16-18 flags in LOD 1 (at least 2-3 per category), next ~24 in LOD 2
    const byCat = {};
    for (const n of built) {
      if (!byCat[n.cat]) byCat[n.cat] = [];
      byCat[n.cat].push(n);
    }
    const lod1Ids = new Set();
    for (const ck of Object.keys(byCat)) {
      byCat[ck].sort((a, b) => b.potential - a.potential || a.day - b.day);
      for (const n of byCat[ck].slice(0, 3)) {
        lod1Ids.add(n.id);
      }
    }
    const byPotAll = built.slice().sort((a, b) => b.potential - a.potential || a.day - b.day);
    for (const n of byPotAll) {
      if (lod1Ids.size >= 18) break;
      lod1Ids.add(n.id);
    }
    const lod2Ids = new Set();
    for (const n of byPotAll) {
      if (lod1Ids.has(n.id)) {
        n.lod = 1;
      } else if (lod2Ids.size < 24) {
        n.lod = 2;
        lod2Ids.add(n.id);
      } else {
        n.lod = 3;
      }
    }

    nodes = built;

    // Build dynamic constellation edges (same org or >=2 non-generic shared tags, max 2 edges per item)
    const edgeCount = new Map();
    const edgeSeen = new Set();
    const edges = [];
    for (let i = 0; i < nodes.length; i++) {
      const a = nodes[i];
      if ((edgeCount.get(a.id) || 0) >= 2) continue;
      const aOrg = a.organization.trim().toLowerCase();
      const aTags = a.tags.filter((t) => !GENERIC_TAGS.has(t));
      for (let j = i + 1; j < nodes.length; j++) {
        if ((edgeCount.get(a.id) || 0) >= 2) break;
        const b = nodes[j];
        if ((edgeCount.get(b.id) || 0) >= 2) continue;
        const bOrg = b.organization.trim().toLowerCase();
        const sameOrg = Boolean(aOrg && bOrg && aOrg === bOrg);
        let sharedTags = 0;
        if (!sameOrg && aTags.length && b.tags.length) {
          for (const t of aTags) {
            if (b.tags.includes(t)) {
              sharedTags++;
              if (sharedTags >= 2) break;
            }
          }
        }
        if (sameOrg || sharedTags >= 2) {
          const ek = `${Math.min(a.id, b.id)}-${Math.max(a.id, b.id)}`;
          if (!edgeSeen.has(ek)) {
            edgeSeen.add(ek);
            edges.push([a.id, b.id]);
            edgeCount.set(a.id, (edgeCount.get(a.id) || 0) + 1);
            edgeCount.set(b.id, (edgeCount.get(b.id) || 0) + 1);
          }
        }
      }
    }
    constellationEdges = edges;
    lastGraphNodeKey = "";
  }

  function mergeRawItems(list) {
    if (!Array.isArray(list)) return;
    for (const raw of list) {
      if (raw && raw.id) rawById.set(raw.id, raw);
    }
  }

  // Seed immediately from shared store so first paint is never empty
  mergeRawItems(store.getVisibleItems());
  recomputeNodes();

  async function fetchCatalog() {
    const seq = ++fetchSeq;
    isLoadingCatalog = true;
    try {
      const t = store.token();
      const res = await listItems({ limit: 100 }, t);
      if (destroyed || seq !== fetchSeq) return;
      mergeRawItems(res.items || []);

      if (t && store.state.savedIds.size > 0) {
        const ids = [...store.state.savedIds].slice(0, 100);
        const savedRes = await listItems({ ids, limit: 100, collapse_series: false }, t).catch(() => null);
        if (destroyed || seq !== fetchSeq) return;
        if (savedRes && Array.isArray(savedRes.items)) mergeRawItems(savedRes.items);
      }
      recomputeNodes();
      render();
    } catch {
      // keep seeded store items if remote fails
    } finally {
      if (!destroyed && seq === fetchSeq) isLoadingCatalog = false;
    }
  }

  function scheduleRemoteSearch() {
    if (searchTimer) window.clearTimeout(searchTimer);
    const activeQ = (globalSearch || graphFilter.q || "").trim();
    if (!activeQ) {
      hasLiveSearchResults = false;
      searchResultIds.clear();
      isSearchingRemote = false;
      return;
    }
    searchTimer = window.setTimeout(async () => {
      isSearchingRemote = true;
      try {
        const res = await listItems({ q: activeQ, limit: 80 }, store.token());
        if (destroyed) return;
        if ((globalSearch || graphFilter.q || "").trim() !== activeQ) return;
        mergeRawItems(res.items || []);
        searchResultIds.clear();
        for (const it of res.items || []) {
          if (it && it.id) searchResultIds.add(it.id);
        }
        hasLiveSearchResults = true;
        recomputeNodes();
        if (activeView === "graph") focusGraphOnSearch();
        render();
      } catch {
        hasLiveSearchResults = false;
      } finally {
        isSearchingRemote = false;
      }
    }, 320);
  }

  async function ensureCalendarMonthLoaded(y, m) {
    const ym = `${y}-${String(m + 1).padStart(2, "0")}`;
    if (loadedCalMonths.has(ym)) return;
    loadedCalMonths.add(ym);
    const seq = ++calFetchSeq;
    const lastDay = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
    const dateFrom = `${ym}-01`;
    const dateTo = `${ym}-${String(lastDay).padStart(2, "0")}`;
    try {
      const res = await listItems(
        { date_from: dateFrom, date_to: dateTo, collapse_series: false, limit: 200, sort: "date" },
        store.token()
      );
      if (destroyed || seq !== calFetchSeq) return;
      for (const raw of res.items || []) {
        if (raw && raw.id) {
          calExtraById.set(raw.id, raw);
          rawById.set(raw.id, raw);
        }
      }
      recomputeNodes();
      if (activeView === "calendar") renderCalendarView();
    } catch {
      loadedCalMonths.delete(ym);
    }
  }

  function getCachedThumb(node) {
    if (thumbCache.has(node.id)) return thumbCache.get(node.id);
    const uri = makeFallbackThumb(node, formatDayOffsetLabel(node.day));
    thumbCache.set(node.id, uri);
    return uri;
  }

  function getCachedPoster(node) {
    if (posterCache.has(node.id)) return posterCache.get(node.id);
    const uri = makeFallbackPoster(node);
    posterCache.set(node.id, uri);
    return uri;
  }

  function makeSafeImg(node, className, mode = "poster") {
    const fallback = mode === "thumb" ? getCachedThumb(node) : getCachedPoster(node);
    const img = el("img", {
      className,
      src: node.imageUrl || fallback,
      alt: node.title,
      loading: "lazy",
      referrerpolicy: "no-referrer",
    });
    img.addEventListener(
      "error",
      () => {
        if (img.src !== fallback) img.src = fallback;
      },
      { once: true }
    );
    return img;
  }

  // ==================== FILTER & QUERY HELPERS ====================
  function matchesGlobalSearch(node, q = globalSearch) {
    const needle = String(q || "").trim().toLowerCase();
    if (!needle) return true;
    if (hasLiveSearchResults && q === globalSearch && searchResultIds.has(node.id)) return true;
    const hay = [
      node.title,
      node.short,
      node.summary,
      node.where,
      node.when,
      node.cat,
      node.organization,
      node.tags.join(" "),
    ]
      .filter(Boolean)
      .join(" ")
      .toLowerCase();
    return hay.includes(needle);
  }

  function isGraphBarActive() {
    return (
      graphFilter.cat !== "all" ||
      Boolean(graphFilter.from) ||
      Boolean(graphFilter.to) ||
      Boolean(graphFilter.q.trim())
    );
  }

  function isCategoryOrganizeMode() {
    return (
      tab !== "all" &&
      !graphFilter.from &&
      !graphFilter.to &&
      !graphFilter.q.trim() &&
      !globalSearch.trim()
    );
  }

  function getCategoryNodes(catKey) {
    return (
      catKey === "saved" ? nodes.filter((n) => n.isSaved) : nodes.filter((n) => !n.isSaved && n.cat === catKey)
    )
      .slice()
      .sort((a, b) => b.potential - a.potential || a.day - b.day);
  }

  function computeGraphQuery() {
    const hasBar = isGraphBarActive();
    const hasGlob = globalSearch.trim().length > 0;
    const active = hasBar || hasGlob;
    const directIds = new Set();
    const connectedIds = new Set();
    const connectionEdges = [];
    if (!active) return { active: false, directIds, connectedIds, connectionEdges };

    const fromDay = graphFilter.from ? isoToOffset(graphFilter.from) : null;
    const toDay = graphFilter.to ? isoToOffset(graphFilter.to) : null;
    const gq = graphFilter.q.trim().toLowerCase();

    for (const n of nodes) {
      if (graphFilter.cat !== "all") {
        if (graphFilter.cat === "saved" ? !n.isSaved : n.isSaved || n.cat !== graphFilter.cat) continue;
      }
      if (fromDay !== null && n.day < fromDay - 0.5) continue;
      if (toDay !== null && n.day > toDay + 0.99) continue;
      if (gq) {
        const hay = `${n.title} ${n.summary} ${n.where} ${n.when} ${n.cat} ${n.organization} ${n.tags.join(" ")}`.toLowerCase();
        const remoteMatch = hasLiveSearchResults && !globalSearch.trim() && searchResultIds.has(n.id);
        if (!hay.includes(gq) && !remoteMatch) continue;
      }
      if (hasGlob && !matchesGlobalSearch(n)) continue;
      directIds.add(n.id);
    }

    const nodeMap = new Map(nodes.map((n) => [n.id, n]));
    const edgeSeen = new Set();
    for (const [aId, bId] of constellationEdges) {
      const aHit = directIds.has(aId);
      const bHit = directIds.has(bId);
      if (!aHit && !bHit) continue;
      const otherId = aHit ? bId : aId;
      const matchId = aHit ? aId : bId;
      if (!nodeMap.has(otherId)) continue;
      if (!directIds.has(otherId)) connectedIds.add(otherId);
      const ek = `${Math.min(matchId, otherId)}-${Math.max(matchId, otherId)}`;
      if (!edgeSeen.has(ek)) {
        edgeSeen.add(ek);
        connectionEdges.push([matchId, otherId]);
      }
    }

    return { active: true, directIds, connectedIds, connectionEdges };
  }

  // ==================== CAMERA & PHYSICS ====================
  function currentLod() {
    if (zoom <= 0.52) return 3;
    if (zoom >= 2.25) return 3;
    if (zoom >= 1.45) return 2;
    return 1;
  }

  function w2sX(wx) {
    return PX + (wx - camX) * zoom;
  }

  function w2sY(wy) {
    return PY + (wy - camY) * getZoomY(zoom);
  }

  function clampCamTarget() {
    const z = Math.max(MIN_ZOOM, Math.min(4.5, targetZoom));
    const zy = getZoomY(z);
    const visW = PW / z;
    const visH = PH / zy;
    const minX = -PW * 0.62;
    const maxX = YEAR_WX + PW * 0.08 - visW;
    if (maxX < minX) {
      targetCamX = (minX + maxX) * 0.5;
      velX = 0;
    } else {
      if (targetCamX < minX) {
        targetCamX = minX;
        velX *= -0.25;
      }
      if (targetCamX > maxX) {
        targetCamX = maxX;
        velX *= -0.25;
      }
    }

    const t = z < 1.0 ? Math.max(0, (z - MIN_ZOOM) / (1.0 - MIN_ZOOM)) : 1;
    const yPad = z < 1.0 ? PH * (0.04 + 1.71 * t) : PH * 1.75;
    const minY = -yPad;
    const maxY = Y_SPAN + yPad - visH;
    if (maxY < minY) {
      targetCamY = (minY + maxY) * 0.5;
      velY = 0;
    } else {
      if (targetCamY < minY) {
        targetCamY = minY;
        velY *= -0.25;
      }
      if (targetCamY > maxY) {
        targetCamY = maxY;
        velY *= -0.25;
      }
    }
  }

  function zoomAt(nextTargetZoom, svgX = PX + PW / 2, svgY = PY + PH / 2) {
    const clampedZoom = Math.max(MIN_ZOOM, Math.min(4.5, nextTargetZoom));
    const wx = targetCamX + (svgX - PX) / targetZoom;
    const wy = targetCamY + (svgY - PY) / getZoomY(targetZoom);
    targetZoom = clampedZoom;
    targetCamX = wx - (svgX - PX) / targetZoom;
    targetCamY = wy - (svgY - PY) / getZoomY(targetZoom);
    clampCamTarget();
  }

  function resetCamera() {
    targetZoom = INIT_ZOOM;
    targetCamX = INIT_CAM_X;
    targetCamY = INIT_CAM_Y;
    velX = 0;
    velY = 0;
  }

  function swimToNode(node) {
    if (!node) return;
    const nextZ = Math.max(targetZoom, 1.55);
    targetZoom = nextZ;
    targetCamX = dayToWX(node.day) - (PW / nextZ) * 0.5;
    targetCamY = potToWY(node.potential) - (PH / getZoomY(nextZ)) * 0.5;
    velX = 0;
    velY = 0;
    clampCamTarget();
  }

  function focusOrganizeAxes(catKey) {
    const catList = getCategoryNodes(catKey);
    if (!catList.length) return;
    const days = catList.map((i) => i.day);
    const minD = Math.min(...days);
    const maxD = Math.max(...days);
    const spanD = Math.max(24, maxD - minD + 14);
    const fitZ = Math.max(MIN_ZOOM, Math.min(1.0, 30 / spanD));
    targetZoom = fitZ;
    targetCamX = dayToWX((minD + maxD) * 0.5) - (PW / fitZ) * 0.5;
    targetCamY = Y_SPAN * 0.5 - (PH / getZoomY(fitZ)) * 0.5;
    velX = 0;
    velY = 0;
    clampCamTarget();
  }

  function focusGraphOnSearch() {
    const qRes = computeGraphQuery();
    if (!qRes.active) {
      if (tab === "all") resetCamera();
      else focusOrganizeAxes(tab);
      return;
    }
    const allShowIds = new Set([...qRes.directIds, ...qRes.connectedIds]);
    const matches = nodes.filter((n) => allShowIds.has(n.id));
    if (!matches.length) return;
    if (matches.length === 1) {
      swimToNode(matches[0]);
      return;
    }
    const days = matches.map((m) => m.day);
    const pots = matches.map((m) => m.potential);
    const minD = Math.min(...days);
    const maxD = Math.max(...days);
    const minP = Math.min(...pots);
    const maxP = Math.max(...pots);
    const spanD = Math.max(20, maxD - minD + 8);
    const fitZ = Math.max(MIN_ZOOM, Math.min(1.3, 24 / spanD));
    targetZoom = fitZ;
    targetCamX = dayToWX((minD + maxD) * 0.5) - (PW / fitZ) * 0.5;
    targetCamY = potToWY((minP + maxP) * 0.5) - (PH / getZoomY(fitZ)) * 0.5;
    velX = 0;
    velY = 0;
    clampCamTarget();
  }

  // ==================== BUILD SHELL DOM ====================
  const wrap = el("div", { className: "nay-wrap" });

  // Header
  const topNavEl = el("nav", { className: "nay-top-nav", "aria-label": "Näyttämö views" });
  const globalSearchInput = el("input", {
    className: "nay-global-search-input",
    type: "text",
    value: globalSearch,
    placeholder: "Search all...",
    "aria-label": "Search across Näyttämö",
  });
  const globalSearchCount = el("span", { className: "nay-global-search-count", hidden: true });
  const globalSearchClear = el(
    "button",
    {
      type: "button",
      className: "nay-global-search-clear",
      title: "Clear search",
      "aria-label": "Clear search",
      hidden: true,
      onclick: () => {
        globalSearch = "";
        globalSearchInput.value = "";
        scheduleRemoteSearch();
        if (activeView === "graph") focusGraphOnSearch();
        render();
      },
    },
    "✕"
  );
  const globalSearchWrap = el("div", { className: "nay-global-search-wrap", role: "search" }, [
    el("span", { className: "nay-global-search-icon", "aria-hidden": "true" }, "⌕"),
    globalSearchInput,
    globalSearchCount,
    globalSearchClear,
  ]);
  const headerSettingsBtn = el(
    "button",
    {
      type: "button",
      className: "nay-header-btn",
      title: "Open Decife Settings",
      onclick: () => modals.openSettingsModal("Appearance"),
    },
    "Settings"
  );
  const headerExitMeshBtn = el(
    "button",
    {
      type: "button",
      className: "nay-header-btn",
      title: "Exit Mesh mode and return to standard Decife",
      onclick: () => store.setMeshMode(false),
    },
    "Exit Mesh"
  );
  const headerAuthBtn = el("button", {
    type: "button",
    className: "nay-header-btn",
    onclick: () => {
      if (store.state.session) modals.openSettingsModal("Account");
      else modals.openAuthModal("Sign in to sync saved items across views.");
    },
  });

  const headerEl = el("header", { className: "nay-header" }, [
    topNavEl,
    globalSearchWrap,
    headerExitMeshBtn,
    headerSettingsBtn,
    headerAuthBtn,
  ]);

  globalSearchInput.addEventListener("input", (e) => {
    globalSearch = e.target.value;
    scheduleRemoteSearch();
    if (activeView === "graph") focusGraphOnSearch();
    render();
  });

  // View containers
  const homeViewEl = el("section", { className: "nay-view-home", hidden: true });
  const graphViewEl = el("div", { className: "nay-view-graph" });
  const exploreViewEl = el("section", { className: "nay-view-pane", hidden: true });
  const todoViewEl = el("section", { className: "nay-view-pane", hidden: true });
  const calendarViewEl = el("section", { className: "nay-view-pane", hidden: true });
  const settingsViewEl = el("section", { className: "nay-view-pane", hidden: true });

  // Graph static shell (keeps SVG & floating windows alive across rAF frames)
  const gfCat = el(
    "select",
    { className: "nay-gf-control", "aria-label": "Filter by category" },
    [
      el("option", { value: "all" }, "All Categories"),
      ...ZONE_ORDER.map((zk) => el("option", { value: zk }, ZONES[zk].label)),
    ]
  );
  const gfFrom = el("input", {
    type: "date",
    className: "nay-gf-control nay-gf-date",
    "aria-label": "Start date",
    title: "Window start",
  });
  const gfTo = el("input", {
    type: "date",
    className: "nay-gf-control nay-gf-date",
    "aria-label": "End date",
    title: "Window end",
  });
  const gfQ = el("input", {
    type: "text",
    className: "nay-gf-control nay-gf-q",
    placeholder: "Keyword (e.g. AI, Helsinki)",
    "aria-label": "Graph keyword filter",
  });
  const gfStatus = el("span", { className: "nay-gf-status", hidden: true });
  const gfReset = el(
    "button",
    {
      type: "button",
      className: "nay-gf-reset",
      hidden: true,
      onclick: () => clearGraphFilter(),
    },
    "Reset ✕"
  );
  const graphFilterBar = el("div", { className: "nay-graph-filter-bar", role: "search" }, [
    gfCat,
    gfFrom,
    el("span", { className: "nay-gf-sep" }, "–"),
    gfTo,
    gfQ,
    gfStatus,
    gfReset,
  ]);
  const areaBackPill = el(
    "button",
    {
      type: "button",
      className: "nay-area-back-pill",
      hidden: true,
      onclick: () => setTab("all"),
    },
    "← All Areas (Esc)"
  );
  const chartSvgEl = svgEl("svg", {
    class: "nay-chart-svg",
    viewBox: "0 0 920 520",
    preserveAspectRatio: "xMidYMid meet",
  });
  const floatingWindowsEl = el("div", { className: "nay-floating-windows" });
  const graphListFadeEl = el("div", { className: "nay-graph-list-fade", hidden: true, "aria-hidden": "true" });
  const zoomHintEl = el(
    "div",
    { className: "nay-zoom-hint" },
    "Drag to pan · Scroll to zoom · Click hub to organize · Esc to reset"
  );
  const chartShell = el("section", { className: "nay-chart-shell", "aria-label": "Explorable Timeline Map" }, [
    graphFilterBar,
    areaBackPill,
    chartSvgEl,
    floatingWindowsEl,
    graphListFadeEl,
    zoomHintEl,
  ]);

  const areaDrawerTitle = el("h2", { className: "nay-h2" });
  const areaSearchInput = el("input", {
    className: "nay-search",
    type: "text",
    placeholder: "Filter in this category...",
  });
  const areaSortControls = el("div", { className: "nay-sort-group", role: "group", "aria-label": "Sort list" });
  const areaListEl = el("div", {});
  const areaDrawer = el("section", { className: "nay-area-drawer", hidden: true }, [
    el("div", { className: "nay-area-drawer-head" }, [
      areaDrawerTitle,
      el("button", { type: "button", className: "nay-sort-btn orb-6", onclick: () => setTab("all") }, "← Show All"),
    ]),
    el("div", { className: "nay-list-toolbar" }, [areaSearchInput, areaSortControls]),
    areaListEl,
  ]);

  graphViewEl.replaceChildren(chartShell, areaDrawer);

  const tooltipEl = el("div", { className: "nay-tooltip", hidden: true });
  const dayBackdropEl = el("div", { className: "nay-day-backdrop", hidden: true });
  const dayModalEl = el("div", { className: "nay-day-modal", role: "dialog", "aria-modal": "true" });
  dayBackdropEl.appendChild(dayModalEl);
  dayBackdropEl.addEventListener("click", (e) => {
    if (e.target === dayBackdropEl) closeCalDayModal();
  });

  wrap.replaceChildren(
    headerEl,
    homeViewEl,
    graphViewEl,
    exploreViewEl,
    todoViewEl,
    calendarViewEl,
    settingsViewEl,
    tooltipEl,
    dayBackdropEl
  );
  rootEl.replaceChildren(wrap);

  // Wire graph filter bar listeners
  gfCat.addEventListener("change", (e) => {
    graphFilter = { ...graphFilter, cat: e.target.value };
    tab = graphFilter.cat;
    if (isCategoryOrganizeMode()) focusOrganizeAxes(tab);
    else focusGraphOnSearch();
    render();
  });
  gfFrom.addEventListener("change", (e) => {
    graphFilter = { ...graphFilter, from: e.target.value };
    focusGraphOnSearch();
    render();
  });
  gfTo.addEventListener("change", (e) => {
    graphFilter = { ...graphFilter, to: e.target.value };
    focusGraphOnSearch();
    render();
  });
  gfQ.addEventListener("input", (e) => {
    graphFilter = { ...graphFilter, q: e.target.value };
    scheduleRemoteSearch();
    focusGraphOnSearch();
    render();
  });
  areaSearchInput.addEventListener("input", (e) => {
    areaFilterText = e.target.value;
    renderAreaList();
  });

  // ==================== ACTIONS ====================
  function toggleDustTheme() {
    const next = store.state.profile.theme === "light" ? "dark" : "light";
    applyThemeAndWallpaper(next, store.state.profile.wallpaper_theme);
    store.saveProfilePrefs({ theme: next });
    render();
  }

  function setActiveView(nextView) {
    activeView = nextView;
    hideTip();
    if (nextView === "graph" && globalSearch.trim()) focusGraphOnSearch();
    if (nextView === "calendar") ensureCalendarMonthLoaded(calYear, calMonth);
    window.scrollTo({ top: 0 });
    render();
  }

  function setTab(nextTab) {
    tab = nextTab;
    graphFilter = { ...graphFilter, cat: nextTab };
    gfCat.value = nextTab;
    if (nextTab === "all") {
      areaFilterText = "";
      areaSearchInput.value = "";
      resetCamera();
    } else if (isCategoryOrganizeMode()) {
      focusOrganizeAxes(nextTab);
    } else {
      focusGraphOnSearch();
    }
    if (window.scrollY > 30) window.scrollTo({ top: 0, behavior: "smooth" });
    render();
  }

  function clearGraphFilter() {
    graphFilter = { cat: "all", from: "", to: "", q: "" };
    tab = "all";
    selectedItemId = null;
    gfCat.value = "all";
    gfFrom.value = "";
    gfTo.value = "";
    gfQ.value = "";
    scheduleRemoteSearch();
    resetCamera();
    render();
  }

  function toggleTodoDone(idStr) {
    const key = String(idStr);
    if (todoDoneIds.has(key)) todoDoneIds.delete(key);
    else todoDoneIds.add(key);
    saveJsonStorage("decife_nayttamo_done", [...todoDoneIds]);
    renderHeader();
    if (activeView === "todo") renderTodoView();
    if (calDayOffset !== null) renderCalDayModal();
  }

  function addCustomTodo(title, dayOffset = 0) {
    const clean = String(title || "").trim();
    if (!clean) return;
    const item = {
      id: `custom-${Date.now()}`,
      cat: "personal",
      title: clean,
      when: formatDayOffsetLabel(dayOffset),
      where: "Personal plan",
      day: dayOffset,
      isoDate: offsetToIso(dayOffset),
    };
    customTodos.unshift(item);
    saveJsonStorage("decife_nayttamo_todos", customTodos);
    modals.showToast(`Added "${clean}"`);
    renderHeader();
    if (activeView === "todo") renderTodoView();
    if (calDayOffset !== null) renderCalDayModal();
  }

  function showTip(evt, node) {
    if (isPanning || !node) return;
    tooltipEl.replaceChildren(
      el("strong", {}, node.title),
      document.createElement("br"),
      el("span", {}, `${node.when} · ${node.where}`),
      document.createElement("br"),
      el("span", {}, `Potential ${node.potential}/100 · Relevance ${node.relevance}/100`)
    );
    tooltipEl.hidden = false;
    tooltipEl.style.left = `${Math.min(window.innerWidth - 295, evt.clientX + 14)}px`;
    tooltipEl.style.top = `${Math.max(10, evt.clientY - 14)}px`;
  }

  function hideTip() {
    tooltipEl.hidden = true;
  }

  function getActiveWallpaperCss() {
    if (homeWpId === "custom" && homeCustomWp) {
      return `url("${homeCustomWp.replace(/"/g, "%22")}")`;
    }
    return (HOME_WALLPAPERS[homeWpId] || HOME_WALLPAPERS.mist).bg;
  }

  // ==================== HEADER RENDER ====================
  function renderHeader() {
    headerAuthBtn.textContent = store.state.session ? "Account" : "Sign in";

    const hasSearch = globalSearch.trim().length > 0;
    globalSearchWrap.classList.toggle("has-query", hasSearch);
    const matchingCount = nodes.filter((n) => matchesGlobalSearch(n)).length;
    globalSearchCount.hidden = !hasSearch;
    if (hasSearch) globalSearchCount.textContent = isSearchingRemote ? "…" : `${matchingCount} hit${matchingCount === 1 ? "" : "s"}`;
    globalSearchClear.hidden = !hasSearch;

    const todoPendingCount =
      nodes.filter(
        (n) =>
          !todoDoneIds.has(String(n.id)) &&
          (n.cat === "opportunities" || (n.hasExplicitDate && n.day >= 0 && n.day <= 7) || n.isSaved) &&
          matchesGlobalSearch(n)
      ).length + customTodos.filter((t) => !todoDoneIds.has(String(t.id))).length;

    const navDefs = [
      { id: "home", label: "Home" },
      { id: "graph", label: "Web", icon: makeWebGlobeSvg() },
      { id: "explore", label: "Explore", badge: matchingCount },
      { id: "todo", label: "Task", badge: todoPendingCount },
      { id: "calendar", label: "Calendar" },
      { id: "settings", label: "Settings" },
    ];

    topNavEl.replaceChildren(
      ...navDefs.map((n) =>
        el(
          "button",
          {
            type: "button",
            className: `nay-top-nav-btn${activeView === n.id ? " active" : ""}`,
            dataset: { nav: n.id },
            "aria-label": n.label,
            title: n.label,
            onclick: () => setActiveView(n.id),
          },
          [
            makeOrbCluster("nay-page-orbs", 3),
            n.icon || el("span", {}, n.label),
            typeof n.badge === "number" ? el("span", { className: "nay-nav-badge" }, String(n.badge)) : null,
          ].filter(Boolean)
        )
      )
    );
  }

  // ==================== GRAPH RENDER ====================
  function getVisibleGraphNodes(lod) {
    const orgMode = isCategoryOrganizeMode();
    if (orgMode) {
      const list = [];
      const seen = new Set();
      for (const n of getCategoryNodes(tab)) {
        list.push(n);
        seen.add(n.id);
      }
      for (const n of nodes) {
        if (seen.has(n.id)) continue;
        if (n.lod <= lod) list.push(n);
      }
      return list;
    }
    const qRes = computeGraphQuery();
    const list = [];
    for (const n of nodes) {
      if (qRes.active) {
        if (!qRes.directIds.has(n.id) && !qRes.connectedIds.has(n.id)) continue;
      } else if (n.lod > lod) {
        continue;
      }
      list.push(n);
    }
    return list;
  }

  function syncGraphNodes(lod) {
    const orgMode = isCategoryOrganizeMode();
    const qRes = computeGraphQuery();
    chartShell.classList.toggle("organize-mode", orgMode);
    floatingWindowsEl.classList.toggle("is-organize", orgMode);

    gfStatus.hidden = !qRes.active;
    if (qRes.active) {
      if (orgMode) {
        const z = ZONES[tab] || { label: tab };
        gfStatus.textContent = `${getCategoryNodes(tab).length} in ${z.label}`;
      } else {
        const mC = qRes.directIds.size;
        const cC = qRes.connectedIds.size;
        gfStatus.textContent = cC > 0 ? `${mC} match${mC === 1 ? "" : "es"} · ${cC} linked` : `${mC} match${mC === 1 ? "" : "es"}`;
      }
    }
    gfReset.hidden = !isGraphBarActive();
    if (gfCat.value !== graphFilter.cat) gfCat.value = graphFilter.cat;

    if (tab === "all" && !qRes.active) {
      areaBackPill.hidden = true;
      graphListFadeEl.hidden = true;
    } else {
      const z = ZONES[tab] || { label: "Results" };
      areaBackPill.hidden = tab === "all";
      if (tab !== "all") areaBackPill.textContent = `← All Areas · ${z.label}`;
      graphListFadeEl.hidden = false;
    }

    const visible = getVisibleGraphNodes(lod);
    const hubEntries = [...latestHubPositions.entries()].sort((a, b) => a[0].localeCompare(b[0]));
    const hubKey = hubEntries.map(([zk, h]) => `${zk}:${h.count}`).join(",");
    const filterKey = `${graphFilter.cat}|${graphFilter.from}|${graphFilter.to}|${graphFilter.q}`;
    const key = `${visible.map((i) => `${i.id}:${i.isSaved ? 1 : 0}`).join(",")}|${hubKey}|${tab}|${orgMode ? 1 : 0}|${selectedItemId}|${globalSearch}|${filterKey}`;
    if (key === lastGraphNodeKey) return;
    lastGraphNodeKey = key;

    const children = [];
    for (const n of visible) {
      const zk = n.zoneKey;
      const z = ZONES[zk] || ZONES.events;
      const isSel = selectedItemId === n.id;
      const isOrgItem = orgMode && (tab === "saved" ? n.isSaved : !n.isSaved && n.cat === tab);
      const isBgDim = orgMode && !isOrgItem;
      const isMatch = !orgMode && qRes.active && qRes.directIds.has(n.id);
      const isLinked = !orgMode && qRes.active && !isMatch && qRes.connectedIds.has(n.id);
      const isDimmed = !orgMode && !qRes.active && tab !== "all" && tab !== zk;

      const cls = [
        "nay-sub-node-win",
        isSel ? "is-selected" : "",
        isDimmed ? "is-dimmed" : "",
        isOrgItem ? "is-row-card" : "",
        isBgDim ? "is-bg-dim" : "",
      ]
        .filter(Boolean)
        .join(" ");

      children.push(
        el(
          "div",
          {
            className: cls,
            dataset: { nodeId: String(n.id) },
            style: `--cat-col:${z.fill};${isLinked ? "opacity:0.88;" : ""}`,
          },
          [
            isMatch
              ? el("span", { className: "nay-sub-node-tag match" }, "Match")
              : isLinked
              ? el("span", { className: "nay-sub-node-tag linked" }, "Linked")
              : null,
            makeSafeImg(n, "nay-sub-node-thumb", "thumb"),
            el("div", { className: "nay-sub-node-caption" }, n.short),
          ].filter(Boolean)
        )
      );
    }

    for (const [zk, h] of hubEntries) {
      const z = h.z;
      const isActive = tab === zk;
      const isDimmed = !orgMode && tab !== "all" && tab !== zk;
      children.push(
        el(
          "div",
          {
            className: `nay-sub-cat-hub${isActive ? " is-active" : ""}${isDimmed ? " is-dimmed" : ""}`,
            dataset: { catHub: zk },
            style: `--cat-col:${z.fill};color:${z.pillFg};`,
          },
          [
            makeOrbCluster("nay-cat-orbs", 4),
            el("span", { className: "nay-sub-cat-label" }, [
              z.label,
              el("span", { className: "nay-cat-count" }, String(h.count)),
            ]),
          ]
        )
      );
    }

    floatingWindowsEl.replaceChildren(...children.filter(Boolean));
  }

  function positionGraphNodes() {
    const svgRect = chartSvgEl.getBoundingClientRect();
    const shellRect = chartShell.getBoundingClientRect();
    if (!svgRect.width || !svgRect.height) return;
    const scale = Math.min(svgRect.width / 920, svgRect.height / 520) || 1;
    const offsetX = svgRect.left - shellRect.left + (svgRect.width - 920 * scale) * 0.5;
    const offsetY = svgRect.top - shellRect.top + (svgRect.height - 520 * scale) * 0.5;

    const orgMode = isCategoryOrganizeMode();
    if (prevOrganizeMode && !orgMode) exitOrganizeFrames = 26;
    prevOrganizeMode = orgMode;
    const doSmoothExit = !orgMode && !isPanning && exitOrganizeFrames > 0;
    if (doSmoothExit) exitOrganizeFrames--;
    else if (isPanning) exitOrganizeFrames = 0;

    const t = zoom < 0.85 ? Math.max(0, (zoom - MIN_ZOOM) / (0.85 - MIN_ZOOM)) : 1;
    const cardScale = zoom < 0.85 ? 0.42 + t * 0.58 : Math.min(1.22, 1 + (zoom - 1) * 0.12);

    const orgLayout = new Map();
    let orgHubCoord = null;
    if (orgMode) {
      const catList = getCategoryNodes(tab);
      const filterBottom = graphFilterBar.getBoundingClientRect().bottom - shellRect.top;
      const plotLeft = offsetX + PX * scale;
      const plotRight = offsetX + (PX + PW) * scale;
      const plotTop = offsetY + PY * scale;
      const plotBot = offsetY + (PY + PH) * scale;
      const cardW = window.innerWidth < 768 ? 92 : 108;
      const cardH = window.innerWidth < 768 ? 74 : 86;
      const availW = Math.max(240, plotRight - plotLeft - 24);
      const gapX = availW < 620 ? 12 : 20;
      const maxCols = Math.max(2, Math.floor((availW + gapX) / (cardW + gapX)));
      const showList = catList.slice(0, 24);
      const n = showList.length;
      const cols =
        n <= 3
          ? Math.max(1, n)
          : n === 4
          ? Math.min(4, maxCols)
          : n <= 6
          ? Math.min(3, maxCols)
          : n <= 8
          ? Math.min(4, maxCols)
          : Math.min(6, maxCols);
      const rows = Math.max(1, Math.ceil(n / cols));
      const topFloor = Math.max(plotTop + 34, filterBottom + 46);
      const botCeil = Math.max(topFloor + 100, plotBot - 16);
      const gapY = rows >= 3 ? Math.max(8, Math.min(18, Math.floor((botCeil - topFloor - rows * cardH) / Math.max(1, rows - 1)))) : 20;
      const gridW = cols * cardW + (cols - 1) * gapX;
      const gridH = rows * cardH + (rows - 1) * gapY;
      const startX = plotLeft + (plotRight - plotLeft - gridW) * 0.5 + cardW * 0.5;
      const startY = gridH <= botCeil - topFloor ? topFloor + (botCeil - topFloor - gridH) * 0.45 + cardH * 0.5 : topFloor + cardH * 0.5;

      const byPot = showList.slice().sort((a, b) => b.potential - a.potential || a.day - b.day);
      const organized = [];
      for (let r = 0; r < rows; r++) {
        const slice = byPot.slice(r * cols, (r + 1) * cols);
        slice.sort((a, b) => a.day - b.day || b.potential - a.potential);
        organized.push(...slice);
      }
      organized.forEach((it, idx) => {
        const r = Math.floor(idx / cols);
        const c = idx % cols;
        orgLayout.set(it.id, {
          x: startX + c * (cardW + gapX),
          y: startY + r * (cardH + gapY),
        });
      });
      orgHubCoord = {
        x: (plotLeft + plotRight) * 0.5,
        y: Math.max(filterBottom + 20, Math.min(plotTop + 16, startY - cardH * 0.5 - 22)),
      };
    }

    floatingWindowsEl.querySelectorAll("[data-node-id]").forEach((nodeEl) => {
      const id = Number(nodeEl.getAttribute("data-node-id"));
      const rowTarget = orgMode ? orgLayout.get(id) : null;
      if (rowTarget) {
        const prev = nodeScreenPosCache.get(id) || rowTarget;
        const nx = prev.x + (rowTarget.x - prev.x) * 0.22;
        const ny = prev.y + (rowTarget.y - prev.y) * 0.22;
        nodeScreenPosCache.set(id, { x: nx, y: ny });
        nodeEl.style.display = "";
        nodeEl.style.transform = `translate3d(${nx.toFixed(1)}px, ${ny.toFixed(1)}px, 0) translate(-50%, -50%) scale(1)`;
        return;
      }
      if (orgMode && nodeEl.classList.contains("is-row-card")) {
        nodeEl.style.display = "none";
        return;
      }
      const p = latestNodePositions.get(id);
      if (!p) {
        nodeEl.style.display = "none";
        return;
      }
      nodeEl.style.display = "";
      const tx = offsetX + p.sx * scale;
      const ty = offsetY + p.sy * scale;
      let nx = tx;
      let ny = ty;
      if (doSmoothExit && nodeScreenPosCache.has(id)) {
        const prev = nodeScreenPosCache.get(id);
        nx = prev.x + (tx - prev.x) * 0.24;
        ny = prev.y + (ty - prev.y) * 0.24;
      }
      nodeScreenPosCache.set(id, { x: nx, y: ny });
      const s = orgMode ? Math.min(0.85, cardScale) : cardScale;
      nodeEl.style.transform = `translate3d(${nx.toFixed(1)}px, ${ny.toFixed(1)}px, 0) translate(-50%, -50%) scale(${s.toFixed(3)})`;
    });

    const hubScale = zoom < 0.5 && !orgMode ? 0.82 : 1;
    floatingWindowsEl.querySelectorAll("[data-cat-hub]").forEach((hubEl) => {
      const zk = hubEl.getAttribute("data-cat-hub");
      if (orgMode && zk === tab && orgHubCoord) {
        hubEl.style.display = "";
        hubEl.style.transform = `translate3d(${orgHubCoord.x.toFixed(1)}px, ${orgHubCoord.y.toFixed(1)}px, 0) translate(-50%, -50%) scale(1)`;
        return;
      }
      const h = latestHubPositions.get(zk);
      if (!h) {
        hubEl.style.display = "none";
        return;
      }
      hubEl.style.display = "";
      const px = offsetX + h.sx * scale;
      const py = offsetY + h.sy * scale;
      hubEl.style.transform = `translate3d(${px.toFixed(1)}px, ${py.toFixed(1)}px, 0) translate(-50%, -50%) scale(${hubScale})`;
    });
  }

  function renderChart(lod, timeSec = 0) {
    const isLight = store.state.profile.theme !== "dark";
    const plotBg = isLight ? "#FFFFFF" : "#181B20";
    const dotCol = isLight ? "#CBD5E1" : "#334155";
    const tickCol = isLight ? "#4B5563" : "#A1A9B8";
    const tickLineCol = isLight ? "#D1D5DB" : "#2D3340";
    const peakLineCol = isLight ? "#0E9F3E" : "#4ADE80";
    const plotStroke = isLight ? "rgba(20, 23, 26, 0.14)" : "rgba(255, 255, 255, 0.12)";

    const zoomY = getZoomY(zoom);
    const dayStart = (camX / PW) * 30;
    const dayEnd = ((camX + PW / zoom) / PW) * 30;
    const dayStep = zoom >= 2.4 ? 1 : zoom >= 1.5 ? 2 : zoom >= 0.55 ? 5 : zoom >= 0.22 ? 15 : 30;
    const firstDayTick = Math.ceil(dayStart / dayStep) * dayStep;

    const xCoords = [];
    const axisChildren = [];
    let lastLabelX = -Infinity;
    for (let d = firstDayTick; d <= dayEnd + 0.01; d += dayStep) {
      const sx = w2sX(dayToWX(d));
      if (sx < PX - 2 || sx > PX + PW + 2) continue;
      xCoords.push(sx);
      if (sx - lastLabelX >= 48 && sx >= PX - 2 && sx <= PX + PW + 2) {
        const dt = new Date(todayUtc + Math.round(d) * 86400000);
        const mon = new Intl.DateTimeFormat("en-US", { month: "short", timeZone: "UTC" }).format(dt);
        const isToday = Math.abs(d) < 0.01;
        const anchor = sx < PX + 22 ? "start" : sx > PX + PW - 22 ? "end" : "middle";
        const lbl =
          dayStep >= 30
            ? dt.getUTCMonth() === 11 || dt.getUTCMonth() === 0
              ? `${mon} '${String(dt.getUTCFullYear()).slice(2)}`
              : mon
            : `${mon} ${dt.getUTCDate()}`;
        axisChildren.push(
          svgEl("line", {
            x1: sx.toFixed(1),
            y1: PY + PH,
            x2: sx.toFixed(1),
            y2: PY + PH + 4,
            stroke: isToday ? peakLineCol : tickLineCol,
            "stroke-width": isToday ? 1.5 : 1,
          })
        );
        axisChildren.push(
          svgEl(
            "text",
            {
              x: sx.toFixed(1),
              y: PY + PH + 18,
              "text-anchor": anchor,
              fill: tickCol,
              "font-size": "9.5",
              "font-weight": isToday ? "700" : "500",
              style: "pointer-events:none;",
            },
            lbl
          )
        );
        lastLabelX = sx;
      }
    }

    const potTop = 100 - (camY / Y_SPAN) * 100;
    const potBot = 100 - ((camY + PH / zoomY) / Y_SPAN) * 100;
    const potStep = zoomY >= 2.5 ? 10 : zoomY >= 1.5 ? 15 : 25;
    const firstPotTick = Math.ceil(potBot / potStep) * potStep;
    const yCoords = [];
    let lastLabelY = Infinity;
    for (let p = firstPotTick; p <= potTop + 0.01; p += potStep) {
      const sy = w2sY(potToWY(p));
      if (sy < PY - 2 || sy > PY + PH + 2) continue;
      yCoords.push(sy);
      if (p >= 0 && p <= 100 && sy >= PY + 4 && sy <= PY + PH - 4 && Math.abs(lastLabelY - sy) >= 24) {
        const grade = p === 0 ? 1 : p;
        const isPeak = p === 100;
        axisChildren.push(
          svgEl("line", {
            x1: PX - 4,
            y1: sy.toFixed(1),
            x2: PX,
            y2: sy.toFixed(1),
            stroke: isPeak ? peakLineCol : tickLineCol,
            "stroke-width": isPeak ? 1.5 : 1,
          })
        );
        axisChildren.push(
          svgEl(
            "text",
            {
              x: PX - 7,
              y: (sy + 3.2).toFixed(1),
              "text-anchor": "end",
              fill: tickCol,
              "font-size": "9.5",
              "font-weight": isPeak ? "700" : "500",
              style: "pointer-events:none;",
            },
            String(grade)
          )
        );
        lastLabelY = sy;
      }
    }

    const allX = [PX, ...xCoords, PX + PW];
    const allY = [PY, ...yCoords, PY + PH];
    const dotNodes = [];
    for (const gx of allX) {
      for (const gy of allY) {
        dotNodes.push(
          svgEl("circle", {
            cx: gx.toFixed(1),
            cy: gy.toFixed(1),
            r: 1.4,
            fill: dotCol,
            "fill-opacity": 0.78,
          })
        );
      }
    }

    latestNodePositions = new Map();
    const activeFocusId = hoveredItemId || selectedItemId;
    const visibleItems = getVisibleGraphNodes(lod);

    visibleItems.forEach((it) => {
      let wx = dayToWX(it.day) + Math.sin(timeSec * 0.72 + it.id * 1.37) * (2.6 / Math.sqrt(Math.max(0.25, zoom)));
      let wy = potToWY(it.potential) + Math.cos(timeSec * 0.62 + it.id * 1.91) * (2.2 / Math.sqrt(Math.max(0.25, zoom)));
      if (pointerWorldX !== null && !isPanning) {
        const dx = pointerWorldX - wx;
        const dy = pointerWorldY - wy;
        const dist = Math.hypot(dx, dy);
        const reach = 85 / Math.max(0.25, zoom);
        if (dist > 1 && dist < reach) {
          const pull = (1 - dist / reach) * (4.0 / Math.max(0.25, zoom));
          wx += (dx / dist) * pull;
          wy += (dy / dist) * pull;
        }
      }
      latestNodePositions.set(it.id, { sx: w2sX(wx), sy: w2sY(wy), d: it.day, it });
    });

    const orgMode = isCategoryOrganizeMode();
    const qRes = computeGraphQuery();
    const allInView = [...latestNodePositions.values()].filter((p) => p.sx >= PX - 140 && p.sx <= PX + PW + 140);
    const placedHubs = [];
    latestHubPositions = new Map();
    const linkPaths = [];

    if (orgMode) {
      const selZ = ZONES[tab] || ZONES.events;
      latestHubPositions.set(tab, { zk: tab, z: selZ, sx: PX + PW * 0.5, sy: PY + 40, count: getCategoryNodes(tab).length });
    } else {
      if (qRes.active && qRes.connectionEdges.length) {
        for (const [aId, bId] of qRes.connectionEdges) {
          const a = latestNodePositions.get(aId);
          const b = latestNodePositions.get(bId);
          if (!a || !b) continue;
          const mx = (a.sx + b.sx) * 0.5;
          const my = (a.sy + b.sy) * 0.5 - 16;
          linkPaths.push(
            svgEl("path", {
              d: `M ${a.sx.toFixed(1)},${a.sy.toFixed(1)} Q ${mx.toFixed(1)},${my.toFixed(1)} ${b.sx.toFixed(1)},${b.sy.toFixed(1)}`,
              fill: "none",
              stroke: isLight ? "#141413" : "#FAF8F3",
              "stroke-opacity": 0.78,
              "stroke-width": 1.6,
              "stroke-dasharray": "4 3",
            })
          );
        }
      }

      for (const zk of ZONE_ORDER) {
        const z = ZONES[zk];
        const catNodes = [];
        for (const it of visibleItems) {
          if (it.zoneKey !== zk) continue;
          const p = latestNodePositions.get(it.id);
          if (p) catNodes.push({ id: it.id, sx: p.sx, sy: p.sy });
        }
        if (!catNodes.length) continue;
        const connectNodes =
          zoom < 0.35
            ? catNodes
            : catNodes.filter((n) => n.sx >= PX - 140 && n.sx <= PX + PW + 140 && n.sy >= PY - 110 && n.sy <= PY + PH + 110);
        if (!connectNodes.length) continue;

        const avgX = connectNodes.reduce((s, n) => s + n.sx, 0) / connectNodes.length;
        const avgY = connectNodes.reduce((s, n) => s + n.sy, 0) / connectNodes.length;
        const candOffsets = [
          [0, -110], [110, -96], [-110, -96], [148, -32], [-148, -32],
          [0, 110], [110, 96], [-110, 96], [148, 32], [-148, 32],
          [0, -165], [-40, -155], [40, -155], [0, 165], [185, -80], [-185, -80], [185, 80], [-185, 80],
        ];
        const needCardX = 132;
        const needCardY = 82;
        const needHubX = 128;
        const needHubY = 38;
        let bestHx = avgX;
        let bestHy = avgY - 110;
        let bestScore = -Infinity;

        for (const [ox, oy] of candOffsets) {
          const cx = Math.max(PX + 58, Math.min(PX + PW - 68, avgX + ox));
          const cy = Math.max(PY + 24, Math.min(PY + PH - 26, avgY + oy));
          let minClear = Infinity;
          for (const v of allInView) {
            const c = Math.max(Math.abs(cx - v.sx) - needCardX, Math.abs(cy - v.sy) - needCardY);
            if (c < minClear) minClear = c;
          }
          for (const h of placedHubs) {
            const c = Math.max(Math.abs(cx - h.sx) - needHubX, Math.abs(cy - h.sy) - needHubY);
            if (c < minClear) minClear = c;
          }
          const score = (minClear > 6 ? 10000 : 0) + minClear - 0.14 * Math.hypot(cx - avgX, cy - avgY);
          if (score > bestScore) {
            bestScore = score;
            bestHx = cx;
            bestHy = cy;
          }
        }

        placedHubs.push({ sx: bestHx, sy: bestHy });
        latestHubPositions.set(zk, { zk, z, sx: bestHx, sy: bestHy, count: catNodes.length });
        const isZoneDimmed = !qRes.active && tab !== "all" && tab !== zk;
        for (const n of connectNodes) {
          const isHot = activeFocusId === n.id || tab === zk;
          const mx = (bestHx + n.sx) * 0.5;
          const my = (bestHy + n.sy) * 0.5 - 14;
          linkPaths.push(
            svgEl("path", {
              d: `M ${bestHx.toFixed(1)},${bestHy.toFixed(1)} Q ${mx.toFixed(1)},${my.toFixed(1)} ${n.sx.toFixed(1)},${n.sy.toFixed(1)}`,
              fill: "none",
              stroke: z.fill,
              "stroke-opacity": isZoneDimmed ? 0.16 : isHot ? 0.95 : 0.62,
              "stroke-width": isHot ? 2.0 : zoom < 0.5 ? 1.15 : 1.5,
            })
          );
        }
      }
    }

    const clipPath = svgEl("defs", {}, [
      svgEl("clipPath", { id: "nay-plot-clip" }, [
        svgEl("rect", { x: PX, y: PY, width: PW, height: PH }),
      ]),
    ]);

    chartSvgEl.replaceChildren(
      clipPath,
      svgEl("rect", {
        x: PX,
        y: PY,
        width: PW,
        height: PH,
        rx: 12,
        fill: plotBg,
        stroke: plotStroke,
        "stroke-width": 1,
      }),
      svgEl("g", { "clip-path": "url(#nay-plot-clip)" }, dotNodes),
      ...axisChildren,
      svgEl("g", { "clip-path": "url(#nay-plot-clip)" }, linkPaths)
    );

    syncGraphNodes(lod);
    positionGraphNodes();
  }

  function renderAreaList() {
    const qRes = computeGraphQuery();
    if (tab === "all" && !qRes.active) {
      areaDrawer.hidden = true;
      return;
    }
    areaDrawer.hidden = false;

    const z = ZONES[tab] || { label: "Filtered & Connected Results", stroke: "#FAF8F3" };
    const allCat =
      qRes.active && !isCategoryOrganizeMode()
        ? nodes.filter((n) => qRes.directIds.has(n.id) || qRes.connectedIds.has(n.id))
        : getCategoryNodes(tab);

    areaDrawerTitle.textContent =
      qRes.active && !isCategoryOrganizeMode()
        ? `Web Results (${qRes.directIds.size} match${qRes.directIds.size === 1 ? "" : "es"} + ${qRes.connectedIds.size} linked)`
        : `${z.label} (${allCat.length})`;

    const sortDefs = [
      ["relevance", "Relevance", "orb-1"],
      ["urgency", "Urgency", "orb-2"],
      ["potential", "Potential", "orb-3"],
    ];
    areaSortControls.replaceChildren(
      el("span", { className: "nay-sort-label" }, "Sort:"),
      ...sortDefs.map(([id, lbl, orb]) =>
        el(
          "button",
          {
            type: "button",
            className: `nay-sort-btn ${orb}${sortBy === id ? " active" : ""}`,
            onclick: () => {
              sortBy = id;
              renderAreaList();
            },
          },
          lbl
        )
      )
    );

    const q = areaFilterText.trim().toLowerCase();
    const visible = allCat
      .filter((n) => !q || `${n.title} ${n.summary} ${n.where} ${n.when} ${n.organization}`.toLowerCase().includes(q))
      .sort((a, b) => {
        if (sortBy === "urgency") return a.day - b.day || b.relevance - a.relevance;
        if (sortBy === "potential") return b.potential - a.potential || a.day - b.day;
        return b.relevance - a.relevance || a.day - b.day;
      });

    if (!visible.length) {
      areaListEl.replaceChildren(
        el("div", { className: "nay-empty" }, [
          `Nothing matching in ${z.label}. `,
          el(
            "button",
            {
              type: "button",
              className: "nay-btn-reset",
              style: "text-decoration:underline;",
              onclick: () => setTab("all"),
            },
            "Back to all areas"
          ),
        ])
      );
      return;
    }

    areaListEl.replaceChildren(
      ...visible.map((n) => {
        const itemZ = ZONES[n.zoneKey] || z;
        const isDirect = qRes.active && qRes.directIds.has(n.id);
        const isLinked = qRes.active && !isDirect && qRes.connectedIds.has(n.id);
        const img = makeSafeImg(n, "nay-item-photo", "poster");
        img.addEventListener("click", (e) => {
          e.stopPropagation();
          modals.openItemDetail(n.raw);
        });
        return el(
          "article",
          {
            className: `nay-item${selectedItemId === n.id ? " highlighted" : ""}`,
            onclick: () => {
              selectedItemId = n.id;
              swimToNode(n);
              modals.openItemDetail(n.raw);
            },
          },
          [
            img,
            el("div", { className: "nay-item-body" }, [
              el("div", { className: "nay-meta" }, [
                el("span", { className: "nay-dot", style: `background:${n.blobColor};border-color:${itemZ.stroke};` }),
                el("span", {}, `${itemZ.label} · ${n.when} · ${n.where}`),
                isDirect ? el("span", { className: "nay-pot-badge" }, "Direct Match") : null,
                isLinked ? el("span", { className: "nay-pot-badge" }, "Connected") : null,
                el("span", { className: "nay-pot-badge" }, `Relevance ${n.relevance}/100`),
                el("span", { className: "nay-pot-badge" }, `Potential ${n.potential}/100`),
              ].filter(Boolean)),
              el("h3", { className: "nay-title" }, n.title),
              n.summary ? el("p", { className: "nay-summary" }, n.summary) : null,
              el(
                "div",
                { className: "nay-actions" },
                [
                  el(
                    "button",
                    {
                      type: "button",
                      className: "nay-btn-reset",
                      style: `color:${n.isSaved ? "var(--nay-save-fg)" : "inherit"};`,
                      onclick: (e) => {
                        e.stopPropagation();
                        store.toggleSave(n.raw);
                      },
                    },
                    n.isSaved ? "Saved ✓" : "Save"
                  ),
                  el(
                    "button",
                    {
                      type: "button",
                      className: "nay-btn-reset nay-muted",
                      onclick: (e) => {
                        e.stopPropagation();
                        modals.openItemDetail(n.raw);
                      },
                    },
                    "Details"
                  ),
                  n.url
                    ? el(
                        "a",
                        {
                          href: n.url,
                          target: "_blank",
                          rel: "noopener noreferrer",
                          className: "nay-muted",
                          style: "text-decoration:none;",
                          onclick: (e) => e.stopPropagation(),
                        },
                        "Open ↗"
                      )
                    : null,
                  el(
                    "button",
                    {
                      type: "button",
                      className: "nay-btn-reset nay-muted",
                      onclick: (e) => {
                        e.stopPropagation();
                        store.dismissItem(n.raw);
                      },
                    },
                    "Hide"
                  ),
                ].filter(Boolean)
              ),
            ].filter(Boolean)),
          ]
        );
      })
    );
  }

  // ==================== HOME VIEW ====================
  function renderExploreCardNode(n) {
    const z = ZONES[n.zoneKey] || ZONES.events;
    const heroImg = makeSafeImg(n, "nay-explore-hero", "poster");
    heroImg.addEventListener("click", (e) => {
      e.stopPropagation();
      selectedItemId = n.id;
      modals.openItemDetail(n.raw);
    });
    return el(
      "article",
      {
        className: "nay-explore-card",
        onclick: () => {
          selectedItemId = n.id;
          modals.openItemDetail(n.raw);
        },
      },
      [
        heroImg,
        el("div", { className: "nay-explore-body" }, [
          el("div", { className: "nay-explore-suggest" }, buildSuggestionLine(n)),
          el("div", { className: "nay-meta" }, [
            el("span", { className: "nay-dot", style: `background:${n.blobColor};border-color:${z.stroke};` }),
            el("span", {}, `${z.label} · ${n.when} · ${n.where}`),
            el("span", { className: "nay-pot-badge" }, `Relevance ${n.relevance}/100`),
            el("span", { className: "nay-pot-badge" }, `Potential ${n.potential}/100`),
          ]),
          el("h3", { className: "nay-title" }, n.title),
          n.summary ? el("p", { className: "nay-summary" }, n.summary) : null,
          el(
            "div",
            { className: "nay-explore-actions" },
            [
              el(
                "button",
                {
                  type: "button",
                  className: `nay-exp-btn${n.isSaved ? " saved-on" : " primary"}`,
                  onclick: (e) => {
                    e.stopPropagation();
                    store.toggleSave(n.raw);
                  },
                },
                n.isSaved ? "Saved ✓" : "Save"
              ),
              el(
                "button",
                {
                  type: "button",
                  className: "nay-exp-btn",
                  onclick: (e) => {
                    e.stopPropagation();
                    copyShareLink(n.raw, modals);
                  },
                },
                "Share"
              ),
              el(
                "button",
                {
                  type: "button",
                  className: "nay-exp-btn",
                  onclick: (e) => {
                    e.stopPropagation();
                    modals.openItemDetail(n.raw);
                  },
                },
                "Details"
              ),
              n.url
                ? el(
                    "a",
                    {
                      href: n.url,
                      target: "_blank",
                      rel: "noopener noreferrer",
                      className: "nay-exp-btn ml-auto",
                      onclick: (e) => e.stopPropagation(),
                    },
                    "Open Source ↗"
                  )
                : null,
            ].filter(Boolean)
          ),
        ].filter(Boolean)),
      ]
    );
  }

  function renderHomeView() {
    const allActive = nodes.filter((n) => matchesGlobalSearch(n));
    const peekItems = allActive
      .slice()
      .sort((a, b) => b.relevance - a.relevance || b.potential - a.potential)
      .slice(0, 6);

    const homeInput = el("input", {
      className: "nay-home-search-input",
      type: "text",
      value: globalSearch,
      placeholder: "Search events, jobs, opportunities, deals, news...",
      "aria-label": "Home search",
    });
    const submitHome = () => {
      globalSearch = homeInput.value;
      globalSearchInput.value = globalSearch;
      scheduleRemoteSearch();
      setActiveView("explore");
    };
    homeInput.addEventListener("input", (e) => {
      globalSearch = e.target.value;
      globalSearchInput.value = globalSearch;
    });
    homeInput.addEventListener("keydown", (e) => {
      if (e.key === "Enter") submitHome();
    });

    const catLinks = ZONE_ORDER.map((zk) => {
      const z = ZONES[zk];
      const cnt = zk === "saved" ? nodes.filter((n) => n.isSaved).length : nodes.filter((n) => !n.isSaved && n.cat === zk).length;
      return el(
        "button",
        {
          type: "button",
          className: "nay-home-cat-link",
          style: `--cat-col:${z.fill};color:${z.pillFg};`,
          onclick: () => {
            homeWpOpen = false;
            activeView = "graph";
            window.scrollTo(0, 0);
            setTab(zk);
          },
        },
        [
          makeOrbCluster("nay-cat-orbs", 4),
          el("span", { className: "nay-home-cat-lbl" }, [
            z.label,
            el("span", { className: "nay-cat-count" }, String(cnt)),
          ]),
        ]
      );
    });

    const wpUrlInput = el("input", {
      type: "text",
      className: "nay-settings-input",
      placeholder: "Paste https:// image URL & press Enter",
      value: homeWpId === "custom" && homeCustomWp && !homeCustomWp.startsWith("data:") ? homeCustomWp : "",
    });
    wpUrlInput.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        const clean = wpUrlInput.value.trim();
        if (clean.startsWith("https://") || clean.startsWith("http://")) {
          homeCustomWp = clean;
          homeWpId = "custom";
          try {
            localStorage.setItem("decife_nayttamo_wp_id", "custom");
            localStorage.setItem("decife_nayttamo_wp_custom", clean);
          } catch {}
          renderHomeView();
        } else {
          modals.showToast("Please use an https:// image URL.");
        }
      }
    });

    const wpFileInput = el("input", { type: "file", accept: "image/*", style: "display:none;" });
    wpFileInput.addEventListener("change", () => {
      const file = wpFileInput.files && wpFileInput.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === "string" && reader.result.startsWith("data:image/")) {
          homeCustomWp = reader.result;
          homeWpId = "custom";
          try {
            localStorage.setItem("decife_nayttamo_wp_id", "custom");
            localStorage.setItem("decife_nayttamo_wp_custom", reader.result);
          } catch {}
          modals.showToast("Custom wallpaper saved.");
          renderHomeView();
        }
      };
      reader.readAsDataURL(file);
    });

    const wpMenu = el("div", { className: "nay-home-wp-menu", hidden: !homeWpOpen }, [
      el("div", { style: "font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.06em;" }, "Wallpaper"),
      el(
        "div",
        { className: "nay-home-wp-swatches" },
        Object.entries(HOME_WALLPAPERS).map(([id, wp]) =>
          el("button", {
            type: "button",
            className: `nay-home-wp-swatch${homeWpId === id ? " active" : ""}`,
            style: `background-image:${wp.bg};`,
            title: wp.name,
            "aria-label": `${wp.name} wallpaper`,
            onclick: () => {
              homeWpId = id;
              try {
                localStorage.setItem("decife_nayttamo_wp_id", id);
              } catch {}
              renderHomeView();
            },
          })
        )
      ),
      wpUrlInput,
      el(
        "label",
        {
          style:
            "display:inline-flex;align-items:center;justify-content:center;padding:6px 10px;border:1px solid #000;border-radius:6px;font-size:11px;font-weight:600;cursor:pointer;background:rgba(255,255,255,0.08);",
        },
        ["Upload Image File", wpFileInput]
      ),
    ]);

    const hero = el(
      "section",
      { id: "nay-home-hero", className: "nay-home-hero", style: `background-image:${getActiveWallpaperCss()};` },
      [
        el("div", { className: "nay-home-hero-inner" }, [
          el("h1", { className: "nay-home-logo", "aria-label": "Decife" }, renderLogoImg("nay-home-logo-img", 210, 47)),
          el("div", { className: "nay-home-search-box", role: "search" }, [
            el("span", { style: "font-size:20px;opacity:0.8;", "aria-hidden": "true" }, "⌕"),
            homeInput,
            el("button", { type: "button", className: "nay-home-search-btn", onclick: submitHome }, "Explore →"),
          ]),
          el("div", { className: "nay-home-cat-links", "aria-label": "Category shortcuts" }, catLinks),
        ]),
        el("div", { className: "nay-home-wp-dock" }, [
          wpMenu,
          el(
            "button",
            {
              type: "button",
              className: "nay-home-wp-btn",
              onclick: () => {
                homeWpOpen = !homeWpOpen;
                wpMenu.hidden = !homeWpOpen;
              },
            },
            "Wallpaper"
          ),
        ]),
      ]
    );

    const peek = el("section", { className: "nay-home-explore-peek", "aria-label": "Explore preview" }, [
      el("div", { className: "nay-explore-head" }, [
        el("div", {}, [
          el("div", { className: "nay-kicker" }, "Curated Discovery · Single Stream"),
          el("h2", { className: "nay-h2", style: "margin-top:4px;" }, `Explore Suggestions (${allActive.length})`),
        ]),
      ]),
      el(
        "div",
        { className: "nay-explore-stream" },
        peekItems.length ? peekItems.map(renderExploreCardNode) : [el("p", { className: "nay-muted" }, isLoadingCatalog ? "Loading live listings…" : "No matching listings.")]
      ),
    ]);

    homeViewEl.replaceChildren(hero, peek);
  }

  // ==================== EXPLORE VIEW ====================
  function renderExploreView() {
    const allActive = nodes.filter((n) => matchesGlobalSearch(n));
    const filtered = allActive
      .filter((n) => {
        if (exploreCat === "saved") return n.isSaved;
        if (exploreCat !== "all" && n.cat !== exploreCat) return false;
        return true;
      })
      .sort((a, b) => {
        let cmp = 0;
        if (exploreSort === "potential") {
          cmp = b.potential - a.potential || b.relevance - a.relevance;
          return exploreSortAsc ? -cmp : cmp;
        }
        if (exploreSort === "urgency") {
          cmp = a.day - b.day || b.relevance - a.relevance;
          return exploreSortAsc ? cmp : -cmp;
        }
        if (exploreSort === "az") {
          cmp = String(a.title).localeCompare(String(b.title));
          return exploreSortAsc ? cmp : -cmp;
        }
        cmp = b.relevance - a.relevance || b.potential - a.potential;
        return exploreSortAsc ? -cmp : cmp;
      });

    const catDefs = [
      ["all", "All", allActive.length, "orb-1"],
      ["events", "Events", allActive.filter((n) => n.cat === "events").length, "orb-1"],
      ["jobs", "Jobs", allActive.filter((n) => n.cat === "jobs").length, "orb-2"],
      ["opportunities", "Opportunities", allActive.filter((n) => n.cat === "opportunities").length, "orb-4"],
      ["deals", "Deals", allActive.filter((n) => n.cat === "deals").length, "orb-3"],
      ["news", "News", allActive.filter((n) => n.cat === "news").length, "orb-5"],
      ["saved", "Saved", allActive.filter((n) => n.isSaved).length, "orb-6"],
    ];

    const sortDefs = [
      ["relevance", "Relevance", "orb-1"],
      ["potential", "Potential", "orb-2"],
      ["urgency", "Urgency", "orb-3"],
      ["az", "A–Z", "orb-5"],
    ];

    exploreViewEl.replaceChildren(
      el("div", { className: "nay-explore-head" }, [
        el("div", {}, [
          el(
            "div",
            { className: "nay-kicker" },
            globalSearch.trim() ? `Filtered across Decife · "${globalSearch.trim()}"` : "Curated Discovery · Single Stream"
          ),
          el("h2", { className: "nay-h2", style: "margin-top:4px;" }, `Explore Suggestions (${filtered.length})`),
        ]),
        el("div", { style: "display:flex;flex-direction:column;align-items:flex-end;gap:10px;" }, [
          el(
            "div",
            { className: "nay-sort-group" },
            catDefs.map(([id, lbl, cnt, orb]) =>
              el(
                "button",
                {
                  type: "button",
                  className: `nay-sort-btn ${orb}${exploreCat === id ? " active" : ""}`,
                  onclick: () => {
                    exploreCat = id;
                    renderExploreView();
                  },
                },
                [lbl, el("span", { className: "nay-cat-count" }, String(cnt))]
              )
            )
          ),
          el("div", { className: "nay-sort-group", role: "group", "aria-label": "Sort explore feed" }, [
            el("span", { className: "nay-sort-label" }, "Sort:"),
            ...sortDefs.map(([id, lbl, orb]) =>
              el(
                "button",
                {
                  type: "button",
                  className: `nay-sort-btn ${orb}${exploreSort === id ? " active" : ""}`,
                  onclick: () => {
                    if (exploreSort === id) exploreSortAsc = !exploreSortAsc;
                    else {
                      exploreSort = id;
                      exploreSortAsc = id === "urgency" || id === "az";
                    }
                    renderExploreView();
                  },
                },
                lbl
              )
            ),
            el(
              "button",
              {
                type: "button",
                className: "nay-sort-btn orb-6",
                onclick: () => {
                  exploreSortAsc = !exploreSortAsc;
                  renderExploreView();
                },
              },
              exploreSortAsc ? "↑ Asc" : "↓ Desc"
            ),
          ]),
        ]),
      ]),
      el(
        "div",
        { className: "nay-explore-stream" },
        filtered.length
          ? filtered.map(renderExploreCardNode)
          : [el("div", { className: "nay-empty" }, isLoadingCatalog ? "Loading live listings…" : "No suggestions found.")]
      )
    );
  }

  // ==================== TODO VIEW ====================
  function renderTodoView() {
    const actionable = nodes
      .filter(
        (n) =>
          (n.cat === "opportunities" || (n.hasExplicitDate && n.day >= 0 && n.day <= 7) || n.isSaved) &&
          matchesGlobalSearch(n)
      )
      .sort((a, b) => a.day - b.day || b.relevance - a.relevance);

    const personalFiltered = customTodos.filter((t) => {
      const q = globalSearch.trim().toLowerCase();
      return !q || String(t.title || "").toLowerCase().includes(q);
    });

    const allTodos = [...personalFiltered, ...actionable];
    const doneCount = allTodos.filter((t) => todoDoneIds.has(String(t.id))).length;
    const pct = allTodos.length ? Math.round((doneCount / allTodos.length) * 100) : 0;

    const immediate = allTodos.filter((t) => !todoDoneIds.has(String(t.id)) && (t.cat === "personal" || (t.hasExplicitDate && t.day <= 5)));
    const upcoming = allTodos.filter((t) => !todoDoneIds.has(String(t.id)) && !(t.cat === "personal" || (t.hasExplicitDate && t.day <= 5)));
    const completed = allTodos.filter((t) => todoDoneIds.has(String(t.id)));

    const savedTotal = nodes.filter((n) => n.isSaved).length;
    const weekDeadlines = nodes.filter(
      (n) => (n.cat === "jobs" || n.cat === "opportunities") && n.raw && n.raw.deadline && n.day >= 0 && n.day <= 7
    ).length;

    const input = el("input", {
      className: "nay-todo-input",
      type: "text",
      placeholder: "Add a personal task for today...",
    });
    const doAdd = () => {
      addCustomTodo(input.value, 0);
      input.value = "";
    };
    input.addEventListener("keydown", (e) => {
      if (e.key === "Enter") doAdd();
    });

    const buildRow = (t) => {
      const isDone = todoDoneIds.has(String(t.id));
      const isCustom = t.cat === "personal";
      const z = isCustom ? { fill: "#0E9F3E", label: "Personal", stroke: "#FFFFFF" } : ZONES[t.zoneKey] || ZONES.events;
      return el("div", { className: `nay-todo-row${isDone ? " is-done" : ""}` }, [
        el(
          "button",
          {
            type: "button",
            className: `nay-todo-check${isDone ? " checked" : ""}`,
            "aria-label": isDone ? "Mark undone" : "Mark done",
            onclick: () => toggleTodoDone(t.id),
          },
          isDone ? "✓" : ""
        ),
        el("div", { style: "flex:1;min-width:0;" }, [
          el("div", { className: "nay-meta" }, [
            el("span", { className: "nay-dot", style: `background:${z.fill};border-color:${z.stroke};` }),
            el("span", {}, `${z.label} · ${t.when} · ${t.where}`),
            !isCustom ? el("span", { className: "nay-pot-badge" }, `Potential ${t.potential}/100`) : null,
          ].filter(Boolean)),
          el("div", { className: "nay-todo-title" }, t.title),
          t.summary ? el("div", { className: "nay-summary", style: "margin:2px 0 0;" }, t.summary) : null,
        ].filter(Boolean)),
        !isCustom
          ? el("div", { style: "display:flex;gap:10px;align-items:center;font-size:12px;flex-shrink:0;margin-top:2px;" }, [
              el(
                "button",
                {
                  type: "button",
                  className: "nay-btn-reset",
                  style: `font-weight:700;color:${t.isSaved ? "var(--nay-save-fg)" : "inherit"};`,
                  onclick: () => store.toggleSave(t.raw),
                },
                t.isSaved ? "Saved ✓" : "Save"
              ),
              el(
                "button",
                {
                  type: "button",
                  className: "nay-btn-reset nay-muted",
                  onclick: () => modals.openItemDetail(t.raw),
                },
                "Open →"
              ),
            ])
          : el(
              "button",
              {
                type: "button",
                className: "nay-btn-reset nay-muted",
                style: "font-size:12px;",
                title: "Delete personal task",
                onclick: () => {
                  customTodos = customTodos.filter((c) => c.id !== t.id);
                  saveJsonStorage("decife_nayttamo_todos", customTodos);
                  renderHeader();
                  renderTodoView();
                },
              },
              "✕"
            ),
      ]);
    };

    const todayFormatted = new Intl.DateTimeFormat("en-GB", {
      weekday: "long",
      day: "numeric",
      month: "short",
      timeZone: "UTC",
    }).format(todayDateObj);

    todoViewEl.replaceChildren(
      el("div", { className: "nay-todo-card" }, [
        el("div", { style: "display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px;" }, [
          el("div", {}, [
            el("div", { className: "nay-kicker" }, `${todayFormatted} · Daily Action Sheet`),
            el("h2", { className: "nay-h2", style: "margin-top:4px;" }, "Task"),
          ]),
          el("div", { style: "font-size:13px;font-weight:700;" }, `${doneCount} of ${allTodos.length} done (${pct}%)`),
        ]),
        el("div", { className: "nay-todo-progress-track" }, [
          el("div", { className: "nay-todo-progress-fill", style: `width:${pct}%;` }),
        ]),
        el("div", { className: "nay-todo-add-row" }, [
          input,
          el("button", { type: "button", className: "nay-todo-add-btn", onclick: doAdd }, "+ Add"),
        ]),
        el("div", { className: "nay-todo-stats-grid" }, [
          el("div", { className: "nay-todo-stat-box" }, [
            el("div", { className: "nay-kicker" }, "Saved bookmarks"),
            el("div", { style: "font-size:20px;font-weight:700;margin-top:2px;" }, String(savedTotal)),
            el(
              "div",
              { className: "nay-muted", style: "font-size:12px;" },
              store.state.session ? "Synced with your Decife account" : "Sign in to sync across devices"
            ),
          ]),
          el("div", { className: "nay-todo-stat-box" }, [
            el("div", { className: "nay-kicker" }, "Deadlines this week"),
            el("div", { style: "font-size:20px;font-weight:700;margin-top:2px;" }, String(weekDeadlines)),
            el("div", { className: "nay-muted", style: "font-size:12px;" }, "Jobs & opportunities closing in ≤ 7 days"),
          ]),
        ]),
        el("div", { className: "nay-todo-section-title" }, `Today & Next 5 Days (${immediate.length})`),
        ...(immediate.length ? immediate.map(buildRow) : [el("p", { className: "nay-muted", style: "font-size:13.5px;" }, "All immediate tasks checked off.")]),
        el("div", { className: "nay-todo-section-title" }, `Upcoming Priorities & Saved (${upcoming.length})`),
        ...(upcoming.length ? upcoming.map(buildRow) : [el("p", { className: "nay-muted", style: "font-size:13.5px;" }, "Nothing else queued right now.")]),
        ...(completed.length
          ? [el("div", { className: "nay-todo-section-title" }, `Completed (${completed.length})`), ...completed.map(buildRow)]
          : []),
      ])
    );
  }

  // ==================== CALENDAR VIEW + DAY BRIEFING MODAL ====================
  function openCalDayModal(offset) {
    calDayOffset = offset;
    dayBackdropEl.hidden = false;
    renderCalDayModal();
  }

  function closeCalDayModal() {
    calDayOffset = null;
    dayBackdropEl.hidden = true;
    dayModalEl.replaceChildren();
  }

  function renderCalDayModal() {
    if (calDayOffset === null) return;
    const offset = calDayOffset;
    const isoDate = offsetToIso(offset);
    const dt = new Date(todayUtc + offset * 86400000);
    const fullDate = new Intl.DateTimeFormat("en-GB", {
      weekday: "long",
      day: "numeric",
      month: "short",
      year: "numeric",
      timeZone: "UTC",
    }).format(dt);
    const relLabel =
      offset === 0
        ? "TODAY"
        : offset === 1
        ? "TOMORROW"
        : offset === -1
        ? "YESTERDAY"
        : offset > 0
        ? `IN ${offset} DAYS`
        : `${Math.abs(offset)} DAYS AGO`;

    const exactNodes = nodes
      .filter((n) => n.hasExplicitDate && n.rawDay === offset && matchesGlobalSearch(n))
      .sort((a, b) => b.potential * 0.6 + b.relevance * 0.4 - (a.potential * 0.6 + a.relevance * 0.4));
    const dayPersonal = customTodos.filter((t) => t.isoDate === isoDate || (offset === 0 && !t.isoDate));

    const dateJump = el("input", {
      type: "date",
      value: isoDate,
      className: "nay-gf-control nay-gf-date",
      "aria-label": "Jump to date",
    });
    dateJump.addEventListener("change", () => {
      const next = isoToOffset(dateJump.value);
      if (next !== null) openCalDayModal(next);
    });

    const addInp = el("input", {
      type: "text",
      className: "nay-todo-input",
      placeholder: `Add a reminder for ${fullDate}...`,
    });
    const doAdd = () => {
      addCustomTodo(addInp.value, offset);
      addInp.value = "";
    };
    addInp.addEventListener("keydown", (e) => {
      if (e.key === "Enter") doAdd();
    });

    const scrollBody = el("div", { className: "nay-day-scroll" }, [
      el("div", { style: "display:flex;flex-wrap:wrap;gap:12px;" }, [
        el("span", { className: "nay-pot-badge" }, `On this day: ${exactNodes.length}`),
        el("span", { className: "nay-pot-badge" }, `Personal reminders: ${dayPersonal.length}`),
      ]),
      ...(dayPersonal.length
        ? [
            el("div", { className: "nay-todo-section-title", style: "margin:4px 0 0;" }, "Personal Tasks"),
            ...dayPersonal.map((t) => {
              const isDone = todoDoneIds.has(String(t.id));
              return el("div", { className: "nay-day-card" }, [
                el("div", { style: "display:flex;justify-content:space-between;align-items:center;gap:10px;" }, [
                  el(
                    "span",
                    { style: `font-weight:600;${isDone ? "text-decoration:line-through;opacity:0.6;" : ""}` },
                    t.title
                  ),
                  el(
                    "button",
                    {
                      type: "button",
                      className: `nay-exp-btn${isDone ? " saved-on" : " primary"}`,
                      onclick: () => toggleTodoDone(t.id),
                    },
                    isDone ? "Done ✓" : "Mark Done"
                  ),
                ]),
              ]);
            }),
          ]
        : []),
      el("div", { className: "nay-todo-section-title", style: "margin:6px 0 0;" }, `Scheduled Items (${exactNodes.length})`),
      ...(exactNodes.length
        ? exactNodes.map((n) => {
            const z = ZONES[n.zoneKey] || ZONES.events;
            return el("div", { className: "nay-day-card" }, [
              el("div", { className: "nay-meta", style: "justify-content:space-between;" }, [
                el("span", { style: "display:inline-flex;align-items:center;gap:6px;" }, [
                  el("span", { className: "nay-dot", style: `background:${n.blobColor};border-color:${z.stroke};` }),
                  el("strong", { style: "text-transform:uppercase;" }, z.label),
                  ` · ${n.when} · ${n.where}`,
                ]),
                el("span", { className: "nay-pot-badge" }, `${n.potential}/100`),
              ]),
              el("div", { style: "font-family:var(--font-heading);font-size:18px;font-weight:500;" }, n.title),
              n.summary ? el("div", { style: "font-size:13.5px;opacity:0.9;" }, n.summary) : null,
              el(
                "div",
                { style: "display:flex;flex-wrap:wrap;gap:8px;margin-top:4px;" },
                [
                  el(
                    "button",
                    {
                      type: "button",
                      className: `nay-exp-btn${n.isSaved ? " saved-on" : " primary"}`,
                      onclick: () => store.toggleSave(n.raw),
                    },
                    n.isSaved ? "Saved ✓" : "Save"
                  ),
                  el(
                    "button",
                    {
                      type: "button",
                      className: "nay-exp-btn",
                      onclick: () => {
                        closeCalDayModal();
                        modals.openItemDetail(n.raw);
                      },
                    },
                    "Details"
                  ),
                  n.url
                    ? el(
                        "a",
                        {
                          href: n.url,
                          target: "_blank",
                          rel: "noopener noreferrer",
                          className: "nay-exp-btn ml-auto",
                        },
                        "Open ↗"
                      )
                    : null,
                ].filter(Boolean)
              ),
            ].filter(Boolean));
          })
        : [el("div", { className: "nay-empty", style: "padding:16px;border:1px dashed var(--nay-line);border-radius:12px;" }, `No live listings scheduled directly on ${fullDate}.`)]),
      el("div", { style: "display:flex;gap:8px;padding-top:10px;border-top:1px solid var(--nay-line);" }, [
        addInp,
        el("button", { type: "button", className: "nay-todo-add-btn", onclick: doAdd }, "+ Add"),
      ]),
    ]);

    dayModalEl.replaceChildren(
      el("div", { className: "nay-day-head" }, [
        el("div", {}, [
          el("div", { className: "nay-kicker", style: "color:var(--nay-save-fg);" }, `Day Briefing · ${relLabel}`),
          el("h3", { style: "margin:3px 0 0;font-family:var(--font-heading);font-size:21px;" }, fullDate),
        ]),
        el("div", { style: "display:flex;align-items:center;gap:6px;flex-wrap:wrap;" }, [
          el("button", { type: "button", className: "nay-sort-btn orb-1", onclick: () => openCalDayModal(offset - 1) }, "‹"),
          dateJump,
          el("button", { type: "button", className: "nay-sort-btn orb-2", onclick: () => openCalDayModal(offset + 1) }, "›"),
          el("button", { type: "button", className: "nay-btn-reset nay-muted", style: "font-size:13px;margin-left:6px;", onclick: closeCalDayModal }, "Close ✕"),
        ]),
      ]),
      scrollBody
    );
  }

  function renderCalendarView() {
    const searched = nodes.filter((n) => n.hasExplicitDate && matchesGlobalSearch(n));
    const scoped = searched.filter((n) => {
      if (calScope === "flagship") return n.lod === 1;
      if (calScope === "saved") return n.isSaved;
      return true;
    });

    const monthStart = new Date(Date.UTC(calYear, calMonth, 1));
    const monthName = new Intl.DateTimeFormat("en-US", { month: "long", year: "numeric", timeZone: "UTC" }).format(monthStart);
    const daysInMonth = new Date(Date.UTC(calYear, calMonth + 1, 0)).getUTCDate();
    const leadingBlanks = (monthStart.getUTCDay() + 6) % 7;
    const totalSlots = Math.ceil((leadingBlanks + daysInMonth) / 7) * 7;
    const trailingBlanks = totalSlots - leadingBlanks - daysInMonth;

    const cells = [];
    for (let i = 0; i < leadingBlanks; i++) {
      cells.push(el("div", { className: "nay-cal-cell is-out-month", "aria-hidden": "true" }));
    }

    let monthCount = 0;
    for (let d = 1; d <= daysInMonth; d++) {
      const offset = Math.round((Date.UTC(calYear, calMonth, d) - todayUtc) / 86400000);
      const isToday = offset === 0;
      const dayItems = scoped
        .filter((n) => n.rawDay === offset)
        .sort((a, b) => b.potential - a.potential);
      monthCount += dayItems.length;

      const shown = dayItems.slice(0, 4);
      const overflow = dayItems.length - shown.length;

      cells.push(
        el(
          "div",
          {
            className: `nay-cal-cell${isToday ? " is-today" : ""}`,
            onclick: () => openCalDayModal(offset),
            title: `Open day briefing`,
          },
          [
            el("div", { className: "nay-cal-day-num" }, [
              el("span", {}, String(d)),
              isToday
                ? el("span", { className: "nay-cal-today-pill" }, "TODAY")
                : dayItems.length
                ? el("span", { style: "font-size:9.5px;opacity:0.75;" }, String(dayItems.length))
                : null,
            ].filter(Boolean)),
            ...shown.map((it) => {
              const fg = isLightOrbText(it.zoneKey) ? "#111110" : "#FFFFFF";
              const bg = it.isSaved ? "#0E9F3E" : it.blobColor;
              return el(
                "button",
                {
                  type: "button",
                  className: "nay-cal-chip",
                  style: `background:${bg};color:${fg};`,
                  title: `${it.title} (${it.when})`,
                  onclick: (e) => {
                    e.stopPropagation();
                    openCalDayModal(offset);
                  },
                },
                it.short
              );
            }),
            overflow > 0 ? el("span", { className: "nay-cal-more" }, `+${overflow} more`) : null,
          ].filter(Boolean)
        )
      );
    }

    for (let i = 0; i < trailingBlanks; i++) {
      cells.push(el("div", { className: "nay-cal-cell is-out-month", "aria-hidden": "true" }));
    }

    const shiftMonth = (delta) => {
      const next = new Date(Date.UTC(calYear, calMonth + delta, 1));
      calYear = next.getUTCFullYear();
      calMonth = next.getUTCMonth();
      ensureCalendarMonthLoaded(calYear, calMonth);
      renderCalendarView();
    };

    const jumpInp = el("input", {
      type: "date",
      value: todayIso,
      className: "nay-gf-control nay-gf-date",
      "aria-label": "Jump to date",
    });
    jumpInp.addEventListener("change", () => {
      const off = isoToOffset(jumpInp.value);
      if (off !== null) openCalDayModal(off);
    });

    calendarViewEl.replaceChildren(
      el("div", { className: "nay-cal-header-bar" }, [
        el("div", {}, [
          el("div", { className: "nay-kicker" }, `${monthName} · ${monthCount} scheduled · Click any day`),
          el("div", { className: "nay-cal-nav-row" }, [
            el("button", { type: "button", className: "nay-sort-btn orb-1", "aria-label": "Previous month", onclick: () => shiftMonth(-1) }, "‹"),
            el("h2", { className: "nay-h2", style: "min-width:200px;text-align:center;" }, monthName),
            el("button", { type: "button", className: "nay-sort-btn orb-2", "aria-label": "Next month", onclick: () => shiftMonth(1) }, "›"),
          ]),
        ]),
        el("div", { className: "nay-sort-group" }, [
          jumpInp,
          el("button", { type: "button", className: "nay-sort-btn orb-6", onclick: () => openCalDayModal(0) }, "Today"),
          el("button", { type: "button", className: `nay-sort-btn orb-1${calScope === "all" ? " active" : ""}`, onclick: () => { calScope = "all"; renderCalendarView(); } }, `All (${searched.length})`),
          el("button", { type: "button", className: `nay-sort-btn orb-4${calScope === "flagship" ? " active" : ""}`, onclick: () => { calScope = "flagship"; renderCalendarView(); } }, "Key Picks"),
          el("button", { type: "button", className: `nay-sort-btn orb-6${calScope === "saved" ? " active" : ""}`, onclick: () => { calScope = "saved"; renderCalendarView(); } }, `Saved (${searched.filter((n) => n.isSaved).length})`),
        ]),
      ]),
      el("div", { className: "nay-cal-grid-wrap" }, [
        el("div", { className: "nay-cal-grid" }, [
          ...["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => el("div", { className: "nay-cal-dow" }, d)),
          ...cells,
        ]),
      ])
    );
  }

  // ==================== SETTINGS VIEW ====================
  function renderSettingsView() {
    const isLight = store.state.profile.theme === "light";
    const cats = store.state.categories || {};
    const mutedList = [...store.state.mutedSources];

    settingsViewEl.replaceChildren(
      el("div", { className: "nay-settings-panel" }, [
        el("div", { className: "nay-kicker" }, "Decife · Mesh Mode"),
        el("h2", { className: "nay-h2", style: "margin-top:4px;" }, "Mode, Theme & Account"),
        el("div", { className: "nay-settings-grid" }, [
          el("div", { className: "nay-stat-tile" }, [
            el("div", {}, [
              el("strong", {}, "Mesh mode active"),
              el("div", { className: "nay-muted", style: "font-size:12px;" }, "Interactive spatial timeline canvas"),
            ]),
            el(
              "button",
              { type: "button", className: "nay-exp-btn primary", onclick: () => store.setMeshMode(false) },
              "Turn off Mesh mode"
            ),
          ]),
          el("div", { className: "nay-stat-tile" }, [
            el("div", {}, [
              el("strong", {}, isLight ? "Light mode" : "Dark mode"),
              el("div", { className: "nay-muted", style: "font-size:12px;" }, "Syncs with Decife global theme"),
            ]),
            el(
              "button",
              { type: "button", className: "nay-exp-btn", onclick: toggleDustTheme },
              isLight ? "Switch to Dark" : "Switch to Light"
            ),
          ]),
          el("div", { className: "nay-stat-tile" }, [
            el("div", {}, [
              el("strong", {}, store.state.session ? "Signed in" : "Guest session"),
              el("div", { className: "nay-muted", style: "font-size:12px;" }, store.state.session?.user?.email || "Sign in to sync saved items"),
            ]),
            el(
              "button",
              {
                type: "button",
                className: "nay-exp-btn",
                onclick: () => (store.state.session ? modals.openSettingsModal("Personal") : modals.openAuthModal("Sign in to sync your Decife account.")),
              },
              store.state.session ? "Manage" : "Sign in"
            ),
          ]),
        ]),
        el("div", { style: "display:flex;flex-wrap:wrap;gap:10px;margin-top:14px;" }, [
          el(
            "button",
            {
              type: "button",
              className: "nay-exp-btn",
              onclick: () => (store.state.session ? modals.openOnboardingModal() : modals.openAuthModal("Sign in to personalize your feed.")),
            },
            "Personalize feed"
          ),
          el(
            "button",
            { type: "button", className: "nay-exp-btn", onclick: () => modals.openSettingsModal("Appearance") },
            "Full Decife Settings"
          ),
        ]),
      ]),
      el("div", { className: "nay-settings-panel" }, [
        el("div", { className: "nay-kicker" }, "Live Catalog Overview"),
        el("div", { className: "nay-settings-grid" }, [
          ...["EVENT", "JOB", "OPPORTUNITY", "DEAL", "NEWS"].map((c) =>
            el("div", { className: "nay-stat-tile" }, [
              el("span", {}, c),
              el("strong", {}, String(cats[c] ?? nodes.filter((n) => n.raw.category === c).length)),
            ])
          ),
          el("div", { className: "nay-stat-tile" }, [
            el("span", {}, "Mapped nodes"),
            el("strong", {}, String(nodes.length)),
          ]),
        ]),
      ]),
      el("div", { className: "nay-settings-panel" }, [
        el("div", { className: "nay-kicker" }, "Muted Sources"),
        ...(mutedList.length
          ? mutedList.map((key) =>
              el("div", { className: "nay-settings-row" }, [
                el("span", {}, key),
                el(
                  "button",
                  {
                    type: "button",
                    className: "nay-exp-btn",
                    onclick: async () => {
                      await store.unmuteItemSource(key);
                      recomputeNodes();
                      render();
                    },
                  },
                  "Unmute"
                ),
              ])
            )
          : [el("p", { className: "nay-muted", style: "font-size:13.5px;margin:10px 0 0;" }, store.state.session ? "No muted sources yet." : "Sign in to mute sources from any view.")]),
      ])
    );
  }

  // ==================== MASTER RENDER ====================
  function render() {
    if (destroyed) return;
    renderHeader();

    homeViewEl.hidden = activeView !== "home";
    graphViewEl.hidden = activeView !== "graph";
    exploreViewEl.hidden = activeView !== "explore";
    todoViewEl.hidden = activeView !== "todo";
    calendarViewEl.hidden = activeView !== "calendar";
    settingsViewEl.hidden = activeView !== "settings";

    if (activeView === "home") {
      renderHomeView();
      return;
    }
    if (activeView === "explore") {
      renderExploreView();
      return;
    }
    if (activeView === "todo") {
      renderTodoView();
      return;
    }
    if (activeView === "calendar") {
      renderCalendarView();
      if (calDayOffset !== null) renderCalDayModal();
      return;
    }
    if (activeView === "settings") {
      renderSettingsView();
      return;
    }

    renderChart(currentLod(), performance.now() * 0.001);
    renderAreaList();
  }

  // ==================== POINTER, WHEEL, KEYBOARD & rAF LOOP ====================
  function clientToSvg(clientX, clientY) {
    const rect = chartSvgEl.getBoundingClientRect();
    return {
      x: ((clientX - rect.left) / Math.max(1, rect.width)) * 920,
      y: ((clientY - rect.top) / Math.max(1, rect.height)) * 520,
    };
  }

  function onWheel(e) {
    if (activeView !== "graph") return;
    if (e.target.closest(".nay-graph-filter-bar") || isCategoryOrganizeMode()) return;
    if (Math.abs(e.deltaX) > Math.abs(e.deltaY) || e.shiftKey) {
      e.preventDefault();
      const rawDelta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
      targetCamX += (rawDelta / zoom) * 0.85;
      clampCamTarget();
      return;
    }
    if ((tab !== "all" || isGraphBarActive()) && !e.ctrlKey && !e.metaKey) return;
    e.preventDefault();
    const pt = clientToSvg(e.clientX, e.clientY);
    zoomAt(targetZoom * (e.deltaY < 0 ? 1.16 : 0.86), pt.x, pt.y);
  }

  function onPointerDown(e) {
    if (e.button !== 0 && e.pointerType === "mouse") return;
    if (e.target.closest(".nay-graph-filter-bar, .nay-area-back-pill")) return;
    isPanning = true;
    wasDragging = false;
    activePointerId = e.pointerId;
    velX = 0;
    velY = 0;
    const nodeEl = e.target.closest("[data-node-id]");
    const hubEl = e.target.closest("[data-cat-hub]");
    downHit = {
      nodeId: nodeEl ? Number(nodeEl.getAttribute("data-node-id")) : null,
      catHub: hubEl ? hubEl.getAttribute("data-cat-hub") : null,
    };
    hideTip();
    if (!isCategoryOrganizeMode() && !downHit.catHub && !downHit.nodeId) {
      chartShell.classList.add("panning");
      chartSvgEl.classList.add("panning");
      try {
        chartShell.setPointerCapture(e.pointerId);
      } catch {}
    }
    panStart = {
      x: e.clientX,
      y: e.clientY,
      camX: targetCamX,
      camY: targetCamY,
      lastX: e.clientX,
      lastY: e.clientY,
      lastT: performance.now(),
    };
  }

  function onPointerMove(e) {
    const pt = clientToSvg(e.clientX, e.clientY);
    const curZoomY = getZoomY(zoom);
    pointerWorldX = camX + (pt.x - PX) / zoom;
    pointerWorldY = camY + (pt.y - PY) / curZoomY;

    if (!isPanning || isCategoryOrganizeMode()) {
      const nodeEl = e.target.closest("[data-node-id]");
      const hid = nodeEl ? Number(nodeEl.getAttribute("data-node-id")) : null;
      hoveredItemId = hid;
      if (hid) {
        const node = nodes.find((x) => x.id === hid);
        if (node) showTip(e, node);
      } else {
        hideTip();
      }
      return;
    }

    if (e.pointerId !== activePointerId) return;
    const dxPx = e.clientX - panStart.x;
    const dyPx = e.clientY - panStart.y;
    const dragThresh = downHit.catHub || downHit.nodeId ? 10 : 4;
    if (Math.hypot(dxPx, dyPx) > dragThresh) wasDragging = true;

    const rect = chartSvgEl.getBoundingClientRect();
    const now = performance.now();
    const dt = Math.max(8, now - panStart.lastT);
    const stepX = ((e.clientX - panStart.lastX) / Math.max(1, rect.width)) * 920 / zoom;
    const stepY = ((e.clientY - panStart.lastY) / Math.max(1, rect.height)) * 520 / curZoomY;
    velX = velX * 0.35 + (-(stepX / dt) * 16) * 0.65;
    velY = velY * 0.35 + (-(stepY / dt) * 16) * 0.65;
    panStart.lastX = e.clientX;
    panStart.lastY = e.clientY;
    panStart.lastT = now;

    const dxSvg = (dxPx / Math.max(1, rect.width)) * 920;
    const dySvg = (dyPx / Math.max(1, rect.height)) * 520;
    targetCamX = panStart.camX - dxSvg / zoom;
    targetCamY = panStart.camY - dySvg / curZoomY;
    clampCamTarget();
    camX = targetCamX;
    camY = targetCamY;
  }

  function onPointerUp(e) {
    if (!isPanning || (e && e.pointerId !== activePointerId)) return;
    isPanning = false;
    activePointerId = null;
    chartShell.classList.remove("panning");
    chartSvgEl.classList.remove("panning");
    if (performance.now() - panStart.lastT > 70) {
      velX = 0;
      velY = 0;
    }
    if (!wasDragging) {
      velX = 0;
      velY = 0;
      if (downHit.nodeId) {
        const node = nodes.find((x) => x.id === downHit.nodeId);
        if (node) {
          selectedItemId = node.id;
          modals.openItemDetail(node.raw);
          render();
        }
      } else if (downHit.catHub) {
        selectedItemId = null;
        setTab(tab === downHit.catHub ? "all" : downHit.catHub);
      }
    }
    wasDragging = false;
  }

  function onPointerLeave() {
    hoveredItemId = null;
    pointerWorldX = null;
    pointerWorldY = null;
    hideTip();
  }

  function onDblClick(e) {
    if (e.target.closest(".nay-graph-filter-bar, .nay-area-back-pill, [data-node-id], [data-cat-hub]")) return;
    const pt = clientToSvg(e.clientX, e.clientY);
    zoomAt(targetZoom < 1.8 ? 2.0 : targetZoom < 2.8 ? 3.0 : 1.0, pt.x, pt.y);
  }

  function onKeyDown(e) {
    const tag = document.activeElement?.tagName || "";
    const inInput = tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";
    if (e.key === "Escape") {
      if (!dayBackdropEl.hidden) {
        closeCalDayModal();
        return;
      }
      if (!document.getElementById("modal-backdrop")?.hidden) return;
      if (selectedItemId) {
        selectedItemId = null;
        render();
      } else if (tab !== "all") {
        setTab("all");
      } else if (globalSearch.trim()) {
        globalSearch = "";
        globalSearchInput.value = "";
        scheduleRemoteSearch();
        render();
      }
    } else if (e.key === "/" && !inInput) {
      e.preventDefault();
      globalSearchInput.focus();
    } else if (e.key === "0" && !inInput && activeView === "graph") {
      resetCamera();
    } else if (activeView === "graph" && !inInput && ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.key)) {
      e.preventDefault();
      const step = 110 / zoom;
      if (e.key === "ArrowRight") targetCamX += step;
      if (e.key === "ArrowLeft") targetCamX -= step;
      if (e.key === "ArrowDown") targetCamY += step;
      if (e.key === "ArrowUp") targetCamY -= step;
      clampCamTarget();
    }
  }

  function onScroll() {
    if (activeView !== "home" || homeTransferBusy) return;
    const hero = document.getElementById("nay-home-hero");
    if (!hero) return;
    if (hero.getBoundingClientRect().bottom <= 56) {
      homeTransferBusy = true;
      setActiveView("explore");
      window.setTimeout(() => {
        homeTransferBusy = false;
      }, 150);
    }
  }

  function onResize() {
    if (activeView === "graph") positionGraphNodes();
  }

  function tick(nowMs) {
    if (destroyed) return;
    if (activeView === "graph") {
      if (!isPanning) {
        if (Math.abs(velX) > 0.02 || Math.abs(velY) > 0.02) {
          targetCamX += velX;
          targetCamY += velY;
          velX *= 0.91;
          velY *= 0.91;
          clampCamTarget();
        } else {
          velX = 0;
          velY = 0;
        }
        camX += (targetCamX - camX) * 0.22;
        camY += (targetCamY - camY) * 0.22;
        zoom += (targetZoom - zoom) * 0.22;
        if (Math.abs(targetCamX - camX) < 0.05) camX = targetCamX;
        if (Math.abs(targetCamY - camY) < 0.05) camY = targetCamY;
        if (Math.abs(targetZoom - zoom) < 0.004) zoom = targetZoom;
      }
      const lod = currentLod();
      if (lod !== lastLodRendered) {
        lastLodRendered = lod;
        renderChart(lod, nowMs * 0.001);
      } else {
        renderChart(lod, nowMs * 0.001);
      }
    }
    rafId = window.requestAnimationFrame(tick);
  }

  chartShell.addEventListener("wheel", onWheel, { passive: false });
  chartShell.addEventListener("pointerdown", onPointerDown);
  chartShell.addEventListener("pointermove", onPointerMove);
  chartShell.addEventListener("pointerup", onPointerUp);
  chartShell.addEventListener("pointercancel", onPointerUp);
  chartShell.addEventListener("pointerleave", onPointerLeave);
  chartShell.addEventListener("dblclick", onDblClick);
  document.addEventListener("keydown", onKeyDown);
  window.addEventListener("resize", onResize);
  window.addEventListener("scroll", onScroll, { passive: true });

  const unsub = store.subscribe((_s, reason) => {
    if (destroyed) return;
    if (reason === "items" || reason === "auth" || reason === "actions" || reason === "profile" || reason === "meta") {
      mergeRawItems(store.getVisibleItems());
      recomputeNodes();
      render();
    }
  });

  render();
  fetchCatalog();
  rafId = window.requestAnimationFrame(tick);

  return function unmount() {
    destroyed = true;
    if (rafId) window.cancelAnimationFrame(rafId);
    if (searchTimer) window.clearTimeout(searchTimer);
    unsub();
    document.removeEventListener("keydown", onKeyDown);
    window.removeEventListener("resize", onResize);
    window.removeEventListener("scroll", onScroll);
    chartShell.removeEventListener("wheel", onWheel);
    chartShell.removeEventListener("pointerdown", onPointerDown);
    chartShell.removeEventListener("pointermove", onPointerMove);
    chartShell.removeEventListener("pointerup", onPointerUp);
    chartShell.removeEventListener("pointercancel", onPointerUp);
    chartShell.removeEventListener("pointerleave", onPointerLeave);
    chartShell.removeEventListener("dblclick", onDblClick);
  };
}
