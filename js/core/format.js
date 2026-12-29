// Decife Public Beta v0.1 — Shared XSS-safe DOM builders & formatting helpers

export const CATEGORY_ORDER = ["EVENT", "JOB", "OPPORTUNITY", "DEAL", "NEWS"];

export const CATEGORY_LABELS = {
  FOR_YOU: "For You",
  ALL: "All",
  EVENT: "Events",
  JOB: "Jobs",
  OPPORTUNITY: "Opportunities",
  DEAL: "Deals",
  NEWS: "News",
  SAVED: "Saved",
};

export const CAT_SINGULAR = {
  EVENT: "Event",
  JOB: "Job",
  OPPORTUNITY: "Opportunity",
  DEAL: "Deal",
  NEWS: "News",
};

export const CAT_DOT_VAR = {
  EVENT: "var(--cat-event)",
  JOB: "var(--cat-job)",
  OPPORTUNITY: "var(--cat-opportunity)",
  DEAL: "var(--cat-deal)",
  NEWS: "var(--cat-news)",
};

export function safeUrl(url) {
  if (!url || typeof url !== "string") return "";
  try {
    const u = new URL(url, window.location.origin);
    if (u.protocol === "https:" || u.protocol === "http:") return u.href;
  } catch {
    return "";
  }
  return "";
}

export function safeExternalUrl(url) {
  if (!url || typeof url !== "string") return "";
  try {
    const u = new URL(url);
    if (u.protocol === "https:" || u.protocol === "http:") return u.href;
  } catch {
    return "";
  }
  return "";
}

export function el(tag, attrs = {}, children = []) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k === "className") {
      node.className = v;
    } else if (k === "style" && typeof v === "string") {
      node.setAttribute("style", v);
    } else if (k.startsWith("on") && typeof v === "function") {
      node.addEventListener(k.slice(2).toLowerCase(), v);
    } else if (k === "dataset" && typeof v === "object") {
      for (const [dk, dv] of Object.entries(v)) {
        if (dv !== null && dv !== undefined) node.dataset[dk] = String(dv);
      }
    } else if (v === true) {
      node.setAttribute(k, "");
    } else {
      node.setAttribute(k, String(v));
    }
  }
  const list = Array.isArray(children) ? children : [children];
  for (const child of list) {
    if (child === null || child === undefined || child === false) continue;
    if (typeof child === "string" || typeof child === "number") {
      node.appendChild(document.createTextNode(String(child)));
    } else {
      node.appendChild(child);
    }
  }
  return node;
}

export function svgIcon(paths, size = 16, strokeWidth = 1.9) {
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("width", String(size));
  svg.setAttribute("height", String(size));
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", String(strokeWidth));
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  svg.setAttribute("aria-hidden", "true");
  for (const spec of paths) {
    const p = document.createElementNS(ns, spec.tag || "path");
    for (const [ak, av] of Object.entries(spec)) {
      if (ak === "tag") continue;
      p.setAttribute(ak, String(av));
    }
    svg.appendChild(p);
  }
  return svg;
}

export const ICONS = {
  search: [
    { tag: "circle", cx: 11, cy: 11, r: 8 },
    { tag: "line", x1: 21, y1: 21, x2: 16.65, y2: 16.65 },
  ],
  bookmark: [{ d: "M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z" }],
  calendar: [
    { tag: "rect", x: 3, y: 4, width: 18, height: 18, rx: 2 },
    { tag: "line", x1: 16, y1: 2, x2: 16, y2: 6 },
    { tag: "line", x1: 8, y1: 2, x2: 8, y2: 6 },
    { tag: "line", x1: 3, y1: 10, x2: 21, y2: 10 },
  ],
  external: [
    { d: "M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" },
    { tag: "polyline", points: "15 3 21 3 21 9" },
    { tag: "line", x1: 10, y1: 14, x2: 21, y2: 3 },
  ],
  briefcase: [
    { tag: "rect", x: 2, y: 7, width: 20, height: 14, rx: 2 },
    { d: "M16 7V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v2" },
    { tag: "line", x1: 2, y1: 12, x2: 22, y2: 12 },
  ],
  more: [
    { tag: "circle", cx: 12, cy: 12, r: 1.5 },
    { tag: "circle", cx: 19, cy: 12, r: 1.5 },
    { tag: "circle", cx: 5, cy: 12, r: 1.5 },
  ],
  settings: [
    { tag: "circle", cx: 12, cy: 12, r: 3 },
    {
      d: "M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.01a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51h.01a1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.01a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z",
    },
  ],
  share: [
    { tag: "circle", cx: 18, cy: 5, r: 3 },
    { tag: "circle", cx: 6, cy: 12, r: 3 },
    { tag: "circle", cx: 18, cy: 19, r: 3 },
    { tag: "line", x1: 8.59, y1: 13.51, x2: 15.42, y2: 17.49 },
    { tag: "line", x1: 15.41, y1: 6.51, x2: 8.59, y2: 10.49 },
  ],
  sun: [
    { tag: "circle", cx: 12, cy: 12, r: 5 },
    { tag: "line", x1: 12, y1: 1, x2: 12, y2: 3 },
    { tag: "line", x1: 12, y1: 21, x2: 12, y2: 23 },
    { tag: "line", x1: 4.22, y1: 4.22, x2: 5.64, y2: 5.64 },
    { tag: "line", x1: 18.36, y1: 18.36, x2: 19.78, y2: 19.78 },
    { tag: "line", x1: 1, y1: 12, x2: 3, y2: 12 },
    { tag: "line", x1: 21, y1: 12, x2: 23, y2: 12 },
    { tag: "line", x1: 4.22, y1: 19.78, x2: 5.64, y2: 18.36 },
    { tag: "line", x1: 18.36, y1: 5.64, x2: 19.78, y2: 4.22 },
  ],
  moon: [{ d: "M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" }],
  flag: [
    { d: "M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z" },
    { tag: "line", x1: 4, y1: 22, x2: 4, y2: 15 },
  ],
  close: [
    { tag: "line", x1: 18, y1: 6, x2: 6, y2: 18 },
    { tag: "line", x1: 6, y1: 6, x2: 18, y2: 18 },
  ],
  eyeOff: [
    { d: "M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19" },
    { tag: "line", x1: 1, y1: 1, x2: 23, y2: 23 },
  ],
  spark: [
    { d: "M12 3l1.9 5.8L20 11l-6.1 2.2L12 19l-1.9-5.8L4 11l6.1-2.2L12 3z" },
  ],
  tag: [
    { d: "M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z" },
    { tag: "line", x1: 7, y1: 7, x2: 7.01, y2: 7 },
  ],
  image: [
    { tag: "rect", x: 3, y: 3, width: 18, height: 18, rx: 2 },
    { tag: "circle", cx: 8.5, cy: 8.5, r: 1.5 },
    { tag: "polyline", points: "21 15 16 10 5 21" },
  ],
  home: [
    { d: "M3 10.5L12 3l9 7.5" },
    { d: "M5 9.5V20a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V9.5" },
  ],
  grid: [
    { tag: "rect", x: 3, y: 3, width: 7, height: 7, rx: 1.5 },
    { tag: "rect", x: 14, y: 3, width: 7, height: 7, rx: 1.5 },
    { tag: "rect", x: 3, y: 14, width: 7, height: 7, rx: 1.5 },
    { tag: "rect", x: 14, y: 14, width: 7, height: 7, rx: 1.5 },
  ],
  newspaper: [
    { d: "M4 22h16a2 2 0 0 0 2-2V4a2 2 0 0 0-2-2H8a2 2 0 0 0-2 2v16a2 2 0 0 1-2 2zm0 0a2 2 0 0 1-2-2v-9c0-1.1.9-2 2-2h2" },
    { tag: "line", x1: 10, y1: 7, x2: 18, y2: 7 },
    { tag: "line", x1: 10, y1: 11, x2: 18, y2: 11 },
    { tag: "line", x1: 10, y1: 15, x2: 15, y2: 15 },
  ],
  sliders: [
    { tag: "line", x1: 4, y1: 21, x2: 4, y2: 14 },
    { tag: "line", x1: 4, y1: 10, x2: 4, y2: 3 },
    { tag: "line", x1: 12, y1: 21, x2: 12, y2: 12 },
    { tag: "line", x1: 12, y1: 8, x2: 12, y2: 3 },
    { tag: "line", x1: 20, y1: 21, x2: 20, y2: 16 },
    { tag: "line", x1: 20, y1: 12, x2: 20, y2: 3 },
    { tag: "line", x1: 1, y1: 14, x2: 7, y2: 14 },
    { tag: "line", x1: 9, y1: 8, x2: 15, y2: 8 },
    { tag: "line", x1: 17, y1: 16, x2: 23, y2: 16 },
  ],
  arrowRight: [
    { tag: "line", x1: 5, y1: 12, x2: 19, y2: 12 },
    { tag: "polyline", points: "12 5 19 12 12 19" },
  ],
};

export function helsinkiTodayIso() {
  try {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone: "Europe/Helsinki",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date());
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

export function helsinkiClockString() {
  const now = new Date();
  try {
    const dayStr = new Intl.DateTimeFormat("en-GB", {
      timeZone: "Europe/Helsinki",
      weekday: "short",
      day: "numeric",
      month: "short",
    }).format(now);
    const timeStr = new Intl.DateTimeFormat("en-GB", {
      timeZone: "Europe/Helsinki",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).format(now);
    return `${dayStr} · ${timeStr}`;
  } catch {
    return "Helsinki";
  }
}

export function getGreeting(displayName = "") {
  let hour = new Date().getHours();
  try {
    hour = parseInt(
      new Intl.DateTimeFormat("en-GB", {
        timeZone: "Europe/Helsinki",
        hour: "2-digit",
        hour12: false,
      }).format(new Date()),
      10
    );
  } catch {
    // ignore
  }
  let base = "Good evening";
  if (hour >= 5 && hour < 12) base = "Good morning";
  else if (hour >= 12 && hour < 18) base = "Good afternoon";
  const first = String(displayName || "").trim().split(/\s+/)[0];
  return first ? `${base}, ${first}` : base;
}

export function formatShortDate(isoDate, time, { includeYear = false } = {}) {
  if (!isoDate) return "";
  const clean = isoDate.slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(clean)) return isoDate;
  try {
    const d = new Date(`${clean}T12:00:00Z`);
    const curYear = parseInt(helsinkiTodayIso().slice(0, 4), 10);
    const yr = parseInt(clean.slice(0, 4), 10);
    const showYear = includeYear || (Number.isFinite(yr) && yr !== curYear);
    const opts = {
      weekday: "short",
      day: "numeric",
      month: "short",
      timeZone: "UTC",
    };
    if (showYear) opts.year = "numeric";
    const label = new Intl.DateTimeFormat("en-GB", opts).format(d);
    return time ? `${label} · ${time}` : label;
  } catch {
    return time ? `${clean} · ${time}` : clean;
  }
}

export function formatDateRange(item) {
  if (!item) return "";
  const today = helsinkiTodayIso();
  const curYear = parseInt(today.slice(0, 4), 10);
  if (item.category === "EVENT" && item.event_date) {
    const start = item.event_date.slice(0, 10);
    const end = (item.event_end_date || "").slice(0, 10);
    if (end && end > start) {
      const endYear = parseInt(end.slice(0, 4), 10);
      if (Number.isFinite(endYear) && endYear >= curYear + 5) {
        return "Permanent";
      }
      const startYear = parseInt(start.slice(0, 4), 10);
      const diffYears = Number.isFinite(startYear) && Number.isFinite(endYear) && startYear !== endYear;
      return `${formatShortDate(start, null, { includeYear: diffYears })} – ${formatShortDate(end, null, { includeYear: diffYears || endYear !== curYear })}`;
    }
    return formatShortDate(start, item.event_time);
  }
  if (item.deadline) {
    return `Deadline ${formatShortDate(item.deadline)}`;
  }
  return "";
}

export function formatPrice(item) {
  if (!item) return "";
  if (item.category === "NEWS") return "";
  if (item.category === "OPPORTUNITY" && item.prize) {
    return `${item.prize} prize`;
  }
  if (item.is_free === true) {
    return "Free";
  }
  const raw = String(item.price_or_salary || "").trim();
  if (!raw) return "";
  const low = raw.toLowerCase();
  if (low === "check price" || low === "check deal link" || low === "check luma") return "";
  if (low === "paid / check link" || low === "paid / check luma") return "Ticketed";
  if (low === "free / campus" || low === "student / free" || low === "free admission") return "Free";
  if (/^(?:https?:\/\/|www\.)/i.test(raw) || /https?:\/\//i.test(raw)) {
    return item.category === "EVENT" ? "Ticketed" : "";
  }
  return raw;
}

export function formatLocation(item) {
  if (!item || item.category === "NEWS" || item.category === "DEAL") return "";
  const parts = [];
  if (item.location_venue) {
    parts.push(item.location_venue);
  } else if (item.location_district && item.location_city) {
    parts.push(`${item.location_district}, ${item.location_city}`);
  } else if (item.location_city) {
    parts.push(item.location_city);
  }
  if (item.is_remote && !parts.some((p) => p.toLowerCase().includes("remote") || p.toLowerCase().includes("online"))) {
    parts.push("Remote");
  }
  return parts.join(" · ");
}

export function formatCityShort(item) {
  if (!item || item.category === "NEWS" || item.category === "DEAL") return "";
  if (item.location_district && item.location_city && item.location_city !== "Online") {
    return `${item.location_district}, ${item.location_city}`;
  }
  if (item.location_city) return item.location_city;
  return item.is_remote ? "Remote" : "";
}

export function isRedundantSummary(title, summary) {
  const norm = (s) =>
    String(s || "")
      .toLowerCase()
      .replace(/[^a-z0-9äöå]+/g, " ")
      .trim();
  const t = norm(title);
  const s = norm(summary);
  if (!s) return true;
  if (!t) return false;
  if (s === t) return true;
  if (s.startsWith(t) && s.length - t.length < 18) return true;
  if (t.startsWith(s) && t.length - s.length < 18) return true;
  return false;
}

export function pickSummary(item, preferredLanguages = ["en", "fi"]) {
  if (!item) return "";
  const wantsFi =
    Array.isArray(preferredLanguages) &&
    preferredLanguages.length > 0 &&
    preferredLanguages[0] === "fi";
  const chosen = wantsFi && item.summary_fi ? item.summary_fi : item.summary_en || item.summary || item.summary_fi || "";
  if (item.category === "DEAL" && isRedundantSummary(item.title, chosen)) return "";
  return chosen;
}

export function getNextCalendarOccurrence(item) {
  if (!item || item.category === "NEWS" || item.category === "DEAL") return null;
  const today = helsinkiTodayIso();
  if (item.category === "EVENT") {
    if (Array.isArray(item.occurrences) && item.occurrences.length) {
      const future = item.occurrences
        .filter((o) => o && o.event_date && String(o.event_date).slice(0, 10) >= today)
        .sort((a, b) => `${a.event_date} ${a.event_time || "99:99"}`.localeCompare(`${b.event_date} ${b.event_time || "99:99"}`));
      if (future.length) return { date: String(future[0].event_date).slice(0, 10), time: future[0].event_time || null };
    }
    const evDate = String(item.event_date || "").slice(0, 10);
    if (/^\d{4}-\d{2}-\d{2}$/.test(evDate) && evDate >= today) {
      return { date: evDate, time: item.event_time || null };
    }
    return null;
  }
  const dl = String(item.deadline || item.event_date || "").slice(0, 10);
  if (/^\d{4}-\d{2}-\d{2}$/.test(dl) && dl >= today) {
    return { date: dl, time: null };
  }
  return null;
}

export function canAddToCalendar(item) {
  return Boolean(getNextCalendarOccurrence(item));
}

export function initials(text) {
  const words = String(text || "D")
    .replace(/[^a-zA-Z0-9ÅÄÖåäö\s]/g, " ")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (!words.length) return "DE";
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return (words[0][0] + words[1][0]).toUpperCase();
}

export function domainFromUrl(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}

export function addDaysIso(isoDate, delta) {
  const d = new Date(`${isoDate.slice(0, 10)}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + delta);
  return d.toISOString().slice(0, 10);
}

export function isOngoingMultiDay(item, refDateIso) {
  if (!item || item.category !== "EVENT" || !item.event_date || !item.event_end_date) return false;
  const start = item.event_date.slice(0, 10);
  const end = item.event_end_date.slice(0, 10);
  return end > start && start <= refDateIso && end >= refDateIso;
}

export function renderLogoImg(className = "brand-logo", width = 108, height = 24) {
  return [
    el("img", {
      src: "/assets/logo-dark.svg?v=18",
      alt: "Decife",
      className: `${className} logo-for-dark`,
      width: String(width),
      height: String(height),
    }),
    el("img", {
      src: "/assets/logo-light.svg?v=18",
      alt: "Decife",
      className: `${className} logo-for-light`,
      width: String(width),
      height: String(height),
    }),
  ];
}
