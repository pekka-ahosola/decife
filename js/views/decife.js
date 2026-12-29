// Decife — Unified Final Public Frontend
// Combines specialized spinoff UX (Events calendar, Deals feed, compact Jobs list,
// Deduplicated News wire, Opportunities, For You overview) into one cohesive platform.
// Security: ZERO innerHTML on scraped content; DOM built via el()/textContent + safeExternalUrl().

import { listItems, sendSearchFeedback } from "../api.js?v=18";
import {
  CATEGORY_LABELS,
  CATEGORY_ORDER,
  CAT_DOT_VAR,
  ICONS,
  addDaysIso,
  domainFromUrl,
  el,
  formatCityShort,
  formatDateRange,
  formatLocation,
  formatPrice,
  formatShortDate,
  helsinkiTodayIso,
  initials,
  pickSummary,
  renderLogoImg,
  safeExternalUrl,
  svgIcon,
} from "../core/format.js?v=18";
import { track } from "../telemetry.js?v=18";

/* ==================== SHARED CONSTANTS ==================== */

const NAV_TABS = ["FOR_YOU", "EVENT", "DEAL", "JOB", "OPPORTUNITY", "NEWS", "SAVED"];

const CITIES = [
  ["", "All areas"],
  ["Helsinki", "Helsinki"],
  ["Espoo", "Espoo"],
  ["Vantaa", "Vantaa"],
  ["Online", "Online"],
];

const EVENT_VIBES = [
  { id: "curated", label: "Curated" },
  { id: "students", label: "Students", audience: "students" },
  { id: "free-food", label: "Free food & perks", tag: "free-food" },
  { id: "live-music", label: "Live music", tag: "music-culture" },
  { id: "all", label: "All events", include_niche: true },
];

const DEAL_CATS = [
  "All",
  "Tech & PC",
  "Audio & TV",
  "Gaming",
  "Food & Drinks",
  "Home & Everyday",
  "Other",
];

const STORE_DOMAIN_MAP = {
  "store.steampowered.com": "Steam",
  "store.epicgames.com": "Epic Games",
  "verkkokauppa.com": "Verkkokauppa.com",
  "gigantti.fi": "Gigantti",
  "jimms.fi": "Jimm's",
  "power.fi": "Power",
  "k-auto.fi": "K-Lataus",
  "offerilla.com": "Offerilla",
  "store.ubisoft.com": "Ubisoft Store",
  "telia.fi": "Telia",
  "elisa.fi": "Elisa",
  "dna.fi": "DNA",
  "amazon.de": "Amazon.de",
  "proshop.fi": "Proshop",
  "multitronic.fi": "Multitronic",
  "datatronic.fi": "Datatronic",
  "tokmanni.fi": "Tokmanni",
  "motonet.fi": "Motonet",
  "prisma.fi": "Prisma",
  "lidl.fi": "Lidl",
  "ikea.com": "IKEA",
  "xxl.fi": "XXL",
  "zalando.fi": "Zalando",
  "gog.com": "GOG",
};

const NEWS_STOPWORDS = new Set([
  "ja", "on", "ei", "että", "kun", "jos", "tai", "mutta", "se", "sen", "myös", "oli", "ovat",
  "the", "and", "for", "with", "that", "from", "are", "was", "has", "have", "will", "not", "but",
  "nyt", "uusi", "saa", "voi", "yli", "alle", "mukaan", "sanoo", "kertoo", "seurasi",
]);

const NEWS_CONCEPT_BRIDGES = [
  [/^(?:venäl|russi)/, "_russia"],
  [/^(?:ohjus|risteilyohj|missi)/, "_missile"],
  [/^(?:tietom|kyber|cyber|breac|hack)/, "_cyber"],
  [/^(?:tulip|palo|fire)/, "_fire"],
  [/^(?:saira|hospi)/, "_hospital"],
  [/^(?:lapin|lapla|ruka|pyhät)/, "_lapland"],
  [/^(?:ilmat|airsp)/, "_airspace"],
  [/^(?:ukrai)/, "_ukraine"],
  [/^(?:sota|war)/, "_war"],
  [/^(?:halli|gover)/, "_gov"],
  [/^(?:talou|econo)/, "_econ"],
  [/^(?:lakko|strik)/, "_strike"],
  [/^(?:loukk|viola)/, "_violation"],
];

const NEWS_EXCLUDED_TOPICS = new Set([
  "free",
  "remote",
  "finnish-news",
  "grants-funding",
  "open-application",
  "direct-ats",
  "discounts",
  "techbbs",
]);

const FALLBACK_GRADIENTS = [
  ["#0f291e", "#1b5e3c"],
  ["#172554", "#1d4ed8"],
  ["#3b1d4a", "#86198f"],
  ["#431407", "#c2410c"],
  ["#134e4a", "#0d9488"],
];

/* ==================== PURE HELPERS ==================== */

function xmlEsc(s) {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function makeEventFallback(item) {
  const [c1, c2] = FALLBACK_GRADIENTS[Math.abs(item.id || 0) % FALLBACK_GRADIENTS.length];
  const title = xmlEsc(String(item.title || "Event").slice(0, 34));
  const loc = xmlEsc(item.location_city || "Helsinki");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 400"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="${c1}"/><stop offset="100%" stop-color="${c2}"/></linearGradient></defs><rect width="640" height="400" fill="url(#g)"/><text x="36" y="72" font-family="Plus Jakarta Sans,Inter,sans-serif" font-size="22" font-weight="700" fill="rgba(255,255,255,0.75)">${loc}</text><text x="36" y="210" font-family="Plus Jakarta Sans,Inter,sans-serif" font-size="32" font-weight="700" fill="#FFFFFF">${title}</text></svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

function makeDealFallback(item) {
  const title = xmlEsc(String(item.title || "Deal").slice(0, 26));
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300"><rect width="400" height="300" fill="#F4F6F8"/><rect x="134" y="66" width="132" height="96" rx="16" fill="#DCFCE7" stroke="#0E9F3E" stroke-width="3"/><text x="200" y="128" text-anchor="middle" font-family="Plus Jakarta Sans,sans-serif" font-size="34" font-weight="800" fill="#0E9F3E">%</text><text x="200" y="216" text-anchor="middle" font-family="Inter,sans-serif" font-size="15" font-weight="600" fill="#374151">${title}</text></svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

function safeFaviconUrl(actionLink) {
  const dom = domainFromUrl(actionLink);
  if (!dom || dom.includes("localhost")) return "";
  return `https://www.google.com/s2/favicons?domain=${encodeURIComponent(dom)}&sz=64`;
}

function fmtNum(n) {
  const val = Number(n);
  if (!Number.isFinite(val)) return "";
  return Number.isInteger(val) ? String(val) : val.toFixed(2).replace(/\.00$/, "");
}

function parseEuro(numStr) {
  if (!numStr) return null;
  const clean = String(numStr).replace(/[\s\u00a0]/g, "").replace(",", ".");
  const val = parseFloat(clean);
  return Number.isFinite(val) && val > 0 ? val : null;
}

function formatEur(val) {
  if (typeof val !== "number" || !Number.isFinite(val)) return "";
  return `€${val % 1 === 0 ? val.toFixed(0) : val.toFixed(2).replace(".", ",")}`;
}

function daysBetweenIso(startIso, endIso) {
  const a = Date.parse(`${String(startIso || "").slice(0, 10)}T12:00:00Z`);
  const b = Date.parse(`${String(endIso || "").slice(0, 10)}T12:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return 0;
  return Math.round((b - a) / 86400000);
}

function daysUntil(isoDate, todayIso) {
  if (!isoDate || !/^\d{4}-\d{2}-\d{2}/.test(isoDate)) return null;
  return daysBetweenIso(todayIso, isoDate);
}

/* ---- Event Helpers (from Menoo) ---- */

function isMultiDayOngoing(item) {
  if (!item || !item.event_date || !item.event_end_date) return false;
  return daysBetweenIso(item.event_date, item.event_end_date) >= 2;
}

function parseEventPriceValue(item) {
  if (item.is_free === true) return 0;
  const raw = String(item.price_or_salary || "").trim();
  if (!raw) return null;
  const low = raw.toLowerCase();
  if (low.includes("free") || low.includes("maksuton") || low.includes("ilmainen")) return 0;
  const withoutPct = raw.replace(/-?\d+(?:[.,]\d+)?\s*%/g, " ");
  const euroMatch = withoutPct.match(/(?:€\s*(\d+(?:[.,]\d+)?)|(\d+(?:[.,]\d+)?)\s*(?:€|eur)\b)/i);
  if (euroMatch) {
    const val = parseFloat((euroMatch[1] || euroMatch[2]).replace(",", "."));
    return Number.isFinite(val) ? val : null;
  }
  const plainMatch = withoutPct.replace(/\s+/g, "").match(/^(\d+(?:[.,]\d+)?)$/);
  if (plainMatch) {
    const val = parseFloat(plainMatch[1].replace(",", "."));
    return Number.isFinite(val) ? val : null;
  }
  return null;
}

function compareNullableNum(aVal, bVal, desc = false) {
  if (aVal === null && bVal === null) return 0;
  if (aVal === null) return 1;
  if (bVal === null) return -1;
  return desc ? bVal - aVal : aVal - bVal;
}

function cardA11y(onActivate) {
  return {
    tabindex: "0",
    role: "button",
    onkeydown: (e) => {
      if (e.repeat || (e.key !== "Enter" && e.key !== " ")) return;
      if (e.target && e.target !== e.currentTarget && e.target.closest("a, button, input, select, textarea")) {
        return;
      }
      e.preventDefault();
      e.stopPropagation();
      onActivate();
    },
  };
}

function formatEventPriceLabel(item) {
  if (item.is_free === true) return "Free";
  const raw = String(formatPrice(item) || item.price_or_salary || "").replace(/\s+/g, " ").trim();
  if (!raw) return "Ticketed";
  const low = raw.toLowerCase();
  if (/^(free|maksuton|ilmainen|vapaa\s*pääsy)\b/.test(low)) return "Free";
  if (/^(ticketed|paid)\b/.test(low)) return "Ticketed";

  const rangeM = raw.match(/^(?:€\s*)?(\d+(?:[.,]\d{1,2})?)\s*(?:€\s*)?[-–]\s*(?:€\s*)?(\d+(?:[.,]\d{1,2})?)\s*(?:€|eur)?$/i);
  if (rangeM) {
    const lo = parseFloat(rangeM[1].replace(",", "."));
    const hi = parseFloat(rangeM[2].replace(",", "."));
    if (Number.isFinite(lo) && Number.isFinite(hi)) {
      if (lo === 0 && hi === 0) return "Free";
      if (lo === 0) return `Free–€${fmtNum(hi)}`;
      if (lo === hi) return `€${fmtNum(lo)}`;
      return `€${fmtNum(Math.min(lo, hi))}–${fmtNum(Math.max(lo, hi))}`;
    }
  }
  const slashM = raw.match(/^(\d+(?:[.,]\d{1,2})?)(?:\s*\/\s*(\d+(?:[.,]\d{1,2})?))+\s*(?:€|eur)/i);
  if (slashM) {
    const nums = raw
      .split(/\s*\(/)[0]
      .replace(/[€a-zA-Z\s]/g, "")
      .split("/")
      .map((s) => parseFloat(s.replace(",", ".")))
      .filter((n) => Number.isFinite(n) && n >= 0);
    if (nums.length >= 2) {
      const minP = Math.min(...nums);
      const maxP = Math.max(...nums);
      return minP === 0 ? `Free–€${fmtNum(maxP)}` : `€${fmtNum(minP)}–${fmtNum(maxP)}`;
    }
  }
  const leadEuro = raw.match(/^(?:€\s*)?(\d+(?:[.,]\d{1,2})?)\s*(?:€|eur)(\s*\+)?$/i);
  if (leadEuro) {
    const val = parseFloat(leadEuro[1].replace(",", "."));
    if (val === 0 && !leadEuro[2]) return "Free";
    return leadEuro[2] ? `From €${fmtNum(val)}` : `€${fmtNum(val)}`;
  }
  const fromM = raw.match(/^(?:from|alk\.?|alkaen)\s*(?:€\s*)?(\d+(?:[.,]\d{1,2})?)\s*(?:€|eur)?/i);
  if (fromM) return `From €${fmtNum(parseFloat(fromM[1].replace(",", ".")))}`;
  const startsEuro = raw.match(/^(?:€\s*(\d+(?:[.,]\d{1,2})?)|(\d+(?:[.,]\d{1,2})?)\s*(?:€|eur))/i);
  if (startsEuro) {
    const val = parseFloat((startsEuro[1] || startsEuro[2]).replace(",", "."));
    if (Number.isFinite(val)) return val === 0 ? "Free" : `€${fmtNum(val)}`;
  }
  return "Ticketed";
}

function normalizeEventKey(title) {
  return String(title || "")
    .toLowerCase()
    .replace(/\u00ad/g, "")
    .replace(/\b(?:kävelykierros|walking\s+tour|opastus|guided\s+tour|tour|kierros|in\s+english|in\s+finnish|suomeksi|englanniksi|auf\s+deutsch|ruotsiksi|på\s+svenska)\b/g, " ")
    .replace(/[^a-zåäö0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function dedupeSameDayEvents(items) {
  const kept = [];
  const keptKeys = [];
  for (const it of items) {
    const norm = normalizeEventKey(it.title);
    const words = new Set(norm.split(" ").filter((w) => w.length >= 3 || /^\d+$/.test(w)));
    const org = String(it.organization || "").toLowerCase().trim();
    const venue = String(it.location_venue || "").toLowerCase().trim();
    let dupOf = -1;
    for (let i = 0; i < kept.length; i++) {
      const k = keptKeys[i];
      const sameHost = (org && k.org && org === k.org) || (venue && k.venue && venue === k.venue);
      if (norm && norm === k.norm && (sameHost || it.event_time === kept[i].event_time)) {
        dupOf = i;
        break;
      }
      if (sameHost && words.size >= 2 && k.words.size >= 2) {
        let inter = 0;
        for (const w of words) if (k.words.has(w)) inter++;
        const coeff = inter / Math.min(words.size, k.words.size);
        if (inter >= 2 && coeff >= 0.75) {
          dupOf = i;
          break;
        }
      }
    }
    if (dupOf !== -1) {
      const existing = kept[dupOf];
      const langs = new Set(
        [existing._langs || existing.language, it.language]
          .flatMap((x) => (Array.isArray(x) ? x : [x]))
          .filter(Boolean)
          .map((x) => String(x).toUpperCase())
      );
      existing._langs = [...langs];
      continue;
    }
    kept.push({ ...it, _langs: it.language ? [String(it.language).toUpperCase()] : [] });
    keptKeys.push({ norm, words, org, venue });
  }
  return kept;
}

function formatDow(iso) {
  const d = new Date(`${iso}T12:00:00Z`);
  return new Intl.DateTimeFormat("en-GB", { weekday: "short", timeZone: "UTC" }).format(d);
}

function formatShortDay(iso) {
  const d = new Date(`${iso}T12:00:00Z`);
  return new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" }).format(d);
}

function formatFullDay(iso) {
  const d = new Date(`${iso}T12:00:00Z`);
  return new Intl.DateTimeFormat("en-GB", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(d);
}

function monthBounds(ym) {
  const [y, m] = ym.split("-").map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return [`${ym}-01`, `${ym}-${String(last).padStart(2, "0")}`];
}

function shiftMonth(ym, delta) {
  const [y, m] = ym.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

/* ---- Deal Helpers (from Alehaukka) ---- */

function parseDealPricing(item) {
  const priceStr = String(item.price_or_salary || "").trim();
  const titleStr = String(item.title || "");
  const textBlob = `${priceStr} ${titleStr} ${item.summary_en || item.summary || ""}`;
  let salePrice = null;
  let regularPrice = null;
  let discountPct = null;

  // Strip percentage expressions so "-20%" or "50% off" can never be mistaken for euro prices.
  const priceNoPct = priceStr.replace(/[-−–]?\s*\d{1,3}(?:[.,]\d+)?\s*%/g, " ").trim();

  // Match explicit "€X (was €Y)" or "X € (was Y €)" in either symbol position.
  const wasMatch = priceNoPct.match(
    /(?:€\s*([\d\s\u00a0]+(?:[.,]\d{1,2})?)|([\d\s\u00a0]+(?:[.,]\d{1,2})?)\s*(?:€|eur))\s*\(\s*(?:was|norm\.?|ovh|regular)\s*(?:€\s*([\d\s\u00a0]+(?:[.,]\d{1,2})?)|([\d\s\u00a0]+(?:[.,]\d{1,2})?)\s*(?:€|eur))\s*\)/i
  );
  if (wasMatch) {
    salePrice = parseEuro(wasMatch[1] || wasMatch[2]);
    regularPrice = parseEuro(wasMatch[3] || wasMatch[4]);
  } else {
    const firstEuro = priceNoPct.match(/(?:€\s*([\d\s\u00a0]+(?:[.,]\d{1,2})?)|([\d\s\u00a0]+(?:[.,]\d{1,2})?)\s*(?:€|eur)\b)/i);
    if (firstEuro) {
      salePrice = parseEuro(firstEuro[1] || firstEuro[2]);
    }
    const titleNoPct = titleStr.replace(/[-−–]?\s*\d{1,3}(?:[.,]\d+)?\s*%/g, " ");
    const titleEuro = titleNoPct.match(/(?:€\s*(\d{1,4}(?:[.,]\d{1,2})?)|(?<![\d.,])(\d{1,4}(?:[.,]\d{1,2})?)\s*(?:€|eur)\b)/i);
    if (titleEuro) {
      const tVal = parseEuro(titleEuro[1] || titleEuro[2]);
      if (tVal !== null && (salePrice === null || (salePrice > tVal && String(Math.round(salePrice)).endsWith(String(Math.round(tVal)))))) {
        salePrice = tVal;
      }
    }
  }

  const pctMatch =
    priceStr.match(/[-−–]\s*(\d{1,2})\s*%/) ||
    textBlob.match(/(?:^|[\s(])[-−–]\s*(\d{1,2})\s*%/);
  if (pctMatch) {
    const pct = parseInt(pctMatch[1], 10);
    if (pct >= 1 && pct <= 99) discountPct = pct;
  }

  // Only derive discountPct when the source explicitly provides BOTH salePrice and regularPrice.
  // Never synthesize/fabricate regularPrice from a percentage!
  if (salePrice !== null && regularPrice !== null && regularPrice > salePrice) {
    if (discountPct === null) {
      discountPct = Math.round(((regularPrice - salePrice) / regularPrice) * 100);
    }
  } else if (regularPrice !== null && salePrice !== null && regularPrice <= salePrice) {
    regularPrice = null;
  }

  const savingsEur =
    salePrice !== null && regularPrice !== null && regularPrice > salePrice
      ? Math.round((regularPrice - salePrice) * 100) / 100
      : null;

  const isFree = item.is_free === true || /free\s*[-−–]?100%/i.test(priceStr);
  const hasComparison = Boolean(regularPrice !== null && salePrice !== null && regularPrice > salePrice);
  return { salePrice, regularPrice, discountPct, savingsEur, isFree, hasComparison };
}

function cleanStoreName(item) {
  const org = String(item.organization || "").trim();
  const link = String(item.action_link || "").trim();
  let host = "";
  try {
    host = new URL(link).hostname.replace(/^www\./, "").toLowerCase();
  } catch {
    host = "";
  }
  if (host && STORE_DOMAIN_MAP[host]) return STORE_DOMAIN_MAP[host];
  for (const [dom, label] of Object.entries(STORE_DOMAIN_MAP)) {
    if (host && host.endsWith("." + dom)) return label;
  }
  if (org && !/^(online retailer|techbbs deal|hinta\.fi|hinta)$/i.test(org)) {
    const low = org.toLowerCase().replace(/^www\./, "");
    if (STORE_DOMAIN_MAP[low]) return STORE_DOMAIN_MAP[low];
    return org;
  }
  if (host && !host.includes("hinta.fi") && !host.includes("io-tech.fi")) {
    const base = host.split(".")[0];
    return base.charAt(0).toUpperCase() + base.slice(1);
  }
  return item.source_attribution || "Store";
}

function classifyProduct(item) {
  const hay = `${item.title || ""} ${item.summary_en || item.summary || ""} ${(item.tags || []).join(" ")}`.toLowerCase();
  if (/\b(yume|toy|lelu|lego|plush|pehmolelu|figure|figuuri|board\s*game|lautapeli)\b/.test(hay)) return "Home & Everyday";
  if (/\b(steam|epic\s*games|ps5|ps4|xbox|nintendo|switch|game|peli|dlc|controller|ohjain|gamepad|vr|ubisoft|ea\s*sports|cyberpunk|rpg|remastered)\b/.test(hay)) return "Gaming";
  if (/\b(airpods|headphone|earbud|kuuloke|jbl|bose|sennheiser|sony\s*(?:wh|wf)|tv|televisio|monitor|näyttö|speaker|kaiutin|oled|qled|hisense|soundbar|microphone|mikrofoni|dac|amplifier)\b/.test(hay)) return "Audio & TV";
  if (/\b(coffee|kahvi|juhla|cola|pepsi|sprite|fanta|juoma|drink|energy|monster|red\s*bull|candy|makeis|food|ruoka|protein|proteiini|s-market|k-market|k-citymarket|prisma|lidl|chocolate|suklaa|6-pack|karkki)\b/.test(hay)) return "Food & Drinks";
  if (/\b(laptop|kannettava|lenovo|thinkpad|macbook|gpu|rtx|radeon|ssd|nvme|ram|memory|muisti|ddr4|ddr5|kingston|crucial|corsair|psu|motherboard|asus|msi|gigabyte|cpu|ryzen|intel|mouse|hiiri|keyboard|näppäimistö|logitech|razer|camera|kamera|router|reititin|wifi|mesh|nas|galaxy|iphone|pixel|oneplus|phone|puhelin|tablet|ipad|watch\d*|älykello|power\s*bank|usb|thunderbolt|dock|software|vpn|windows|linux|macos|pc|printer)\b/.test(hay)) return "Tech & PC";
  if (/\b(shaver|partakone|remington|philips|braun|lamp|valo|chair|tuoli|desk|pöytä|vacuum|imuri|roborock|dyson|clean|pesu|tokmanni|motonet|ikea|home|koti|kitchen|keittiö|airfryer|kahvinkeitin|espresso|mattress|patja|reppu|backpack|vaate|takki|kengät|shoes)\b/.test(hay)) return "Home & Everyday";
  return "Other";
}

/* ---- News Helpers (from Tuore) ---- */

function cleanHeadline(rawTitle) {
  const cleaned = String(rawTitle || "").replace(/\u00ad/g, "").replace(/\s+/g, " ").trim();
  const pipeIdx = cleaned.indexOf(" | ");
  if (pipeIdx > 0 && pipeIdx < 32) {
    return { section: cleaned.slice(0, pipeIdx).trim(), headline: cleaned.slice(pipeIdx + 3).trim() };
  }
  return { section: "", headline: cleaned };
}

function stemNewsWord(word) {
  for (const [re, key] of NEWS_CONCEPT_BRIDGES) {
    if (re.test(word)) return key;
  }
  return word.length >= 6 ? word.slice(0, 5) : word;
}

function tokenizeHeadline(headline) {
  const words = headline
    .toLowerCase()
    .replace(/[^a-zåäö0-9\s]/g, " ")
    .split(/\s+/)
    .filter((w) => (w.length >= 3 || /^\d+$/.test(w)) && !NEWS_STOPWORDS.has(w))
    .map(stemNewsWord);
  return new Set(words);
}

function newsOverlap(setA, setB) {
  if (!setA.size || !setB.size) return { inter: 0, jaccard: 0, coeff: 0 };
  let inter = 0;
  for (const w of setA) if (setB.has(w)) inter++;
  const union = setA.size + setB.size - inter;
  const minSz = Math.min(setA.size, setB.size);
  return { inter, jaccard: union ? inter / union : 0, coeff: minSz ? inter / minSz : 0 };
}

function parseNewsPublishedMs(item) {
  if (item.expires_at) {
    const exp = Date.parse(item.expires_at);
    if (Number.isFinite(exp)) return exp - 72 * 3600 * 1000;
  }
  return 0;
}

function formatHelsinkiTime(ms) {
  if (!ms) return "—";
  try {
    return new Intl.DateTimeFormat("en-GB", {
      timeZone: "Europe/Helsinki",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).format(new Date(ms));
  } catch {
    return "";
  }
}

function formatRelativeAge(ms) {
  if (!ms) return "";
  const diffMin = Math.round((Date.now() - ms) / 60000);
  if (diffMin < 1) return "now";
  if (diffMin < 60) return `${diffMin}m`;
  const hrs = Math.round(diffMin / 60);
  if (hrs < 48) return `${hrs}h`;
  return `${Math.round(hrs / 24)}d`;
}

function enrichArticle(raw) {
  const { section, headline } = cleanHeadline(raw.title);
  return {
    raw,
    section,
    headline,
    normTitle: headline.toLowerCase().replace(/[^a-zåäö0-9]+/g, " ").trim(),
    tokens: tokenizeHeadline(headline),
    outlet: raw.organization || raw.source_attribution || "News",
    pubMs: parseNewsPublishedMs(raw),
  };
}

function clusterStories(enriched) {
  const MAX_GAP_MS = 36 * 3600 * 1000;
  const clusters = [];
  for (const entry of enriched) {
    let matched = null;
    for (const c of clusters) {
      if (c.primary.pubMs && entry.pubMs && Math.abs(c.primary.pubMs - entry.pubMs) > MAX_GAP_MS) continue;
      if (c.primary.normTitle && c.primary.normTitle === entry.normTitle) {
        matched = c;
        break;
      }
      const { inter, jaccard, coeff } = newsOverlap(c.primary.tokens, entry.tokens);
      if (inter >= 2 && (coeff >= 0.45 || jaccard >= 0.3)) {
        matched = c;
        break;
      }
    }
    if (matched) matched.related.push(entry);
    else clusters.push({ primary: entry, related: [] });
  }
  return clusters;
}

/* ==================== MAIN UNIFIED VIEW ==================== */

export function mount(rootEl, store, modals) {
  const todayIso = helsinkiTodayIso();
  let destroyed = false;
  let searchDebounce = null;

  // ---- Per-Tab Specialized State ----
  // Events (Menoo-powered) — filters live in store.state so buttons never drift out of sync!
  const ev = {
    view: store.state.eventsLayout === "calendar" ? "week" : "cards", // cards | week | month | day
    anchorIso: todayIso,
    monthYm: todayIso.slice(0, 7),
    ongoingExpanded: false,
    calLoading: false,
    calError: "",
    calItems: [],
    calSeq: 0,
    calKey: "",
  };

  function getActiveEventVibeId() {
    const s = store.state;
    if (s.audience === "students") return "students";
    if (s.tag === "free-food") return "free-food";
    if (s.tag === "music-culture") return "live-music";
    if (s.includeNiche) return "all";
    return "curated";
  }

  function getActiveEventPrice() {
    if (store.state.freeOnly) return "free";
    if (store.state.paidOnly) return "paid";
    return "all";
  }

  // Deals (Alehaukka-powered)
  const dl = {
    cat: "All",
    priceCap: null, // null | 10 | 50 | 250 | '250plus'
    minPrice: "",
    maxPrice: "",
    drop: "all", // all | verified | 15 | 40
    sort: "pct_desc", // pct_desc | savings_desc | price_asc | price_desc | newest
    loading: false,
    error: "",
    loaded: false,
    loadedQuery: null,
    items: [],
    seq: 0,
  };

  // Jobs (Duunio-powered) — city, isRemote, lang, timeframe, sort all live in store.state (server-side filtered!)
  const jb = {
    loading: false,
    loadingMore: false,
    error: "",
    loaded: false,
    loadedKey: "",
    items: [],
    total: 0,
    seq: 0,
  };

  // News (Tuore-powered)
  const nw = {
    source: "All",
    lang: "",
    topic: "",
    dedup: true,
    sort: "newest", // newest | oldest | source | headline
    expandedIds: new Set(),
    loading: false,
    loadingMore: false,
    error: "",
    loaded: false,
    loadedQuery: null,
    items: [],
    total: 0,
    seq: 0,
  };

  // Saved tab local category filter
  let savedCatFilter = "ALL";
  let onboardBannerDismissed = false;

  function resetLocalTabFilters() {
    dl.cat = "All";
    dl.priceCap = null;
    dl.minPrice = "";
    dl.maxPrice = "";
    dl.drop = "all";
    dl.sort = "pct_desc";
    nw.source = "All";
    nw.lang = "";
    nw.topic = "";
    nw.dedup = true;
    nw.sort = "newest";
    savedCatFilter = "ALL";
  }

  /* ==================== PERSISTENT SHELL ==================== */

  const searchInput = el("input", {
    type: "search",
    className: "dc-search-input",
    placeholder: "Search events, deals, jobs, news across Helsinki…",
    "aria-label": "Search Decife",
    value: store.state.q || "",
  });

  const searchClearBtn = el(
    "button",
    {
      type: "button",
      className: "dc-search-clear",
      "aria-label": "Clear search",
      hidden: !store.state.q,
      onclick: () => {
        searchInput.value = "";
        heroSearchInput.value = "";
        commitSearch("");
        searchInput.focus();
      },
    },
    "×"
  );

  const searchKbd = el("span", { className: "dc-search-kbd", "aria-hidden": "true" }, "/");

  const searchForm = el(
    "form",
    {
      className: "dc-search-form",
      role: "search",
      onsubmit: (e) => {
        e.preventDefault();
        window.clearTimeout(searchDebounce);
        commitSearch(searchInput.value);
      },
    },
    [
      el("span", { className: "dc-search-icon", "aria-hidden": "true" }, svgIcon(ICONS.search, 16)),
      searchInput,
      searchClearBtn,
      searchKbd,
    ]
  );

  let mobileSearchOpen = false;
  const mobileSearchBtn = el(
    "button",
    {
      type: "button",
      className: "dc-icon-btn dc-mobile-search-btn",
      title: "Search",
      "aria-label": "Search",
      onclick: () => {
        mobileSearchOpen = !mobileSearchOpen;
        headerEl.classList.toggle("is-mobile-search-open", mobileSearchOpen);
        if (mobileSearchOpen) {
          window.requestAnimationFrame(() => searchInput.focus());
        }
      },
    },
    svgIcon(ICONS.search, 18)
  );

  const authBtn = el("button", {
    type: "button",
    className: "dc-header-auth",
    onclick: () => {
      if (store.state.session) modals.openSettingsModal("Account");
      else modals.openAuthModal();
    },
  });

  const settingsBtn = el(
    "button",
    {
      type: "button",
      className: "dc-icon-btn",
      title: "Settings",
      "aria-label": "Open Settings",
      onclick: () => modals.openSettingsModal("Appearance"),
    },
    svgIcon(ICONS.settings, 18)
  );

  function goToTab(tId) {
    closeMobileMore();
    mobileSearchOpen = false;
    headerEl.classList.remove("is-mobile-search-open");
    if (store.state.tab === tId && !store.state.q) {
      window.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }
    const needsStoreLoad =
      tId === "FOR_YOU" ||
      tId === "OPPORTUNITY" ||
      tId === "SAVED" ||
      (tId === "EVENT" && ev.view === "cards");
    searchInput.value = "";
    heroSearchInput.value = "";
    resetLocalTabFilters();
    store.setFilters({ tab: tId }, { reload: needsStoreLoad, push: true, keepQuery: false });
    ensureActiveTabData(false);
    updateSearchChrome();
    syncHeroDock();
    window.scrollTo({ top: 0, behavior: "instant" });
  }

  const brandBtn = el(
    "button",
    {
      type: "button",
      className: "dc-brand-btn",
      "aria-label": "Decife Home",
      onclick: () => {
        closeMobileMore();
        mobileSearchOpen = false;
        headerEl.classList.remove("is-mobile-search-open");
        searchInput.value = "";
        heroSearchInput.value = "";
        resetLocalTabFilters();
        store.setFilters(
          {
            tab: "FOR_YOU",
            q: "",
            city: "",
            district: "",
            freeOnly: false,
            paidOnly: false,
            isRemote: false,
            timeframe: "",
            tag: "",
            audience: "",
            includeNiche: false,
            lang: "",
            sort: "",
          },
          { reload: true, push: true }
        );
        window.scrollTo({ top: 0, behavior: "smooth" });
      },
    },
    renderLogoImg("dc-brand-logo", 108, 24)
  );

  const navStripEl = el("nav", { className: "dc-nav-strip", "aria-label": "Categories" });

  const headerEl = el("header", { className: "dc-header" }, [
    el("div", { className: "dc-container dc-header-row" }, [
      brandBtn,
      searchForm,
      el("div", { className: "dc-header-actions" }, [mobileSearchBtn, authBtn, settingsBtn]),
    ]),
    el("div", { className: "dc-container dc-nav-row" }, [navStripEl]),
  ]);

  /* ---- Google-Style For You Hero (docking smoothly into header on scroll) ---- */
  const heroSearchInput = el("input", {
    type: "search",
    className: "dc-hero-search-input",
    placeholder: "Search Helsinki events, deals, jobs, opportunities…",
    "aria-label": "Search Decife",
    value: store.state.q || "",
  });

  const heroSearchClear = el(
    "button",
    {
      type: "button",
      className: "dc-hero-search-clear",
      "aria-label": "Clear search",
      hidden: !store.state.q,
      onclick: () => {
        heroSearchInput.value = "";
        searchInput.value = "";
        commitSearch("");
        heroSearchInput.focus();
      },
    },
    "×"
  );

  const heroSearchForm = el(
    "form",
    {
      className: "dc-hero-search-form",
      role: "search",
      onsubmit: (e) => {
        e.preventDefault();
        window.clearTimeout(searchDebounce);
        commitSearch(heroSearchInput.value, { fromHero: true });
      },
    },
    [
      el("span", { className: "dc-hero-search-icon", "aria-hidden": "true" }, svgIcon(ICONS.search, 19)),
      heroSearchInput,
      heroSearchClear,
      el(
        "button",
        {
          type: "submit",
          className: "dc-hero-search-submit",
          "aria-label": "Search",
        },
        svgIcon(ICONS.arrowRight, 17, 2.2)
      ),
    ]
  );

  const heroCtaSlot = el("div", { className: "dc-hero-cta-slot" });

  const heroSectionEl = el("section", { className: "dc-google-hero", "aria-label": "Search Decife" }, [
    el("div", { className: "dc-google-hero-inner" }, [
      el("div", { className: "dc-hero-logo-wrap" }, renderLogoImg("dc-hero-logo", 196, 44)),
      heroSearchForm,
      heroCtaSlot,
    ]),
  ]);

  const mainEl = el("main", { className: "dc-main dc-container", id: "dc-main" });

  const footerEl = el("footer", { className: "dc-footer" }, [
    el("div", { className: "dc-container dc-footer-inner" }, [
      el("div", { className: "dc-footer-brand" }, [
        ...renderLogoImg("dc-footer-logo", 86, 19),
        el("span", { className: "dc-footer-tagline" }, "We decipher, you decide."),
      ]),
      el("div", { className: "dc-footer-links" }, [
        el("a", { href: "/about" }, "About"),
        el("a", { href: "/privacy" }, "Privacy"),
        el(
          "button",
          {
            type: "button",
            className: "dc-footer-link-btn",
            onclick: () => modals.openSettingsModal("Appearance"),
          },
          "Settings"
        ),
      ]),
    ]),
  ]);

  /* ---- Instagram-Style Mobile Bottom Tab Bar & More Sheet ---- */
  const bottomNavEl = el("nav", { className: "dc-bottom-nav", "aria-label": "Mobile navigation" });
  const moreSheetBody = el("div", { className: "dc-more-sheet-body" });
  const moreSheetBackdrop = el(
    "div",
    {
      className: "dc-more-sheet-backdrop",
      hidden: true,
      onclick: (e) => {
        if (e.target === moreSheetBackdrop) closeMobileMore();
      },
    },
    [
      el("div", { className: "dc-more-sheet", role: "dialog", "aria-modal": "true", "aria-label": "More sections" }, [
        el("div", { className: "dc-sheet-handle", "aria-hidden": "true" }),
        moreSheetBody,
      ]),
    ]
  );

  function closeMobileMore() {
    moreSheetBackdrop.hidden = true;
    document.body.classList.remove("dc-sheet-open");
  }

  function openMobileMore() {
    const s = store.state;
    const cats = s.categories || {};
    const savedCount = s.savedIds.size;
    const makeSheetRow = (iconPaths, label, count, active, onClick) =>
      el(
        "button",
        {
          type: "button",
          className: `dc-sheet-row${active ? " active" : ""}`,
          onclick: onClick,
        },
        [
          el("span", { className: "dc-sheet-row-left" }, [
            svgIcon(iconPaths, 19),
            el("span", {}, label),
          ]),
          typeof count === "number" && count > 0
            ? el("span", { className: "dc-tab-count" }, String(count))
            : el("span", { className: "dc-sheet-chev", "aria-hidden": "true" }, "›"),
        ]
      );

    moreSheetBody.replaceChildren(
      el("div", { className: "dc-sheet-header" }, [
        el("strong", {}, "Explore more"),
        el("button", { type: "button", className: "modal-close", "aria-label": "Close", onclick: closeMobileMore }, "×"),
      ]),
      el("div", { className: "dc-sheet-list" }, [
        makeSheetRow(ICONS.spark, "Opportunities", cats.OPPORTUNITY, s.tab === "OPPORTUNITY", () => goToTab("OPPORTUNITY")),
        makeSheetRow(ICONS.newspaper, "News", cats.NEWS, s.tab === "NEWS", () => goToTab("NEWS")),
        makeSheetRow(ICONS.bookmark, "Saved", savedCount, s.tab === "SAVED", () => goToTab("SAVED")),
      ]),
      el("div", { className: "dc-sheet-divider" }),
      el("div", { className: "dc-sheet-list" }, [
        makeSheetRow(ICONS.settings, "Settings & Mesh mode", null, false, () => {
          closeMobileMore();
          modals.openSettingsModal("Appearance");
        }),
        makeSheetRow(ICONS.spark, s.session ? "Personalize feed" : "Sign in to personalize", null, false, () => {
          closeMobileMore();
          if (s.session) modals.openOnboardingModal();
          else modals.openAuthModal("Sign in to personalize your Helsinki feed and sync bookmarks.");
        }),
      ]),
      el("div", { className: "dc-sheet-footer" }, [
        el("a", { href: "/about" }, "About"),
        el("span", { "aria-hidden": "true" }, "·"),
        el("a", { href: "/privacy" }, "Privacy"),
      ])
    );

    moreSheetBackdrop.hidden = false;
    document.body.classList.add("dc-sheet-open");
  }

  const shellEl = el("div", { className: "dc-shell" }, [
    headerEl,
    heroSectionEl,
    mainEl,
    footerEl,
    bottomNavEl,
    moreSheetBackdrop,
  ]);
  rootEl.replaceChildren(shellEl);

  /* ==================== SCROLL-DRIVEN HERO -> HEADER ANIMATION ==================== */

  let scrollRaf = 0;

  function applyScrollProgress() {
    scrollRaf = 0;
    const showHero = store.state.tab === "FOR_YOU" && !store.state.q;
    if (!showHero) {
      heroSectionEl.hidden = true;
      shellEl.classList.remove("has-hero");
      shellEl.classList.add("is-docked");
      shellEl.style.setProperty("--hero-p", "1");
      return;
    }
    heroSectionEl.hidden = false;
    shellEl.classList.add("has-hero");
    const dist = window.innerWidth <= 768 ? 115 : 155;
    const p = Math.max(0, Math.min(1, window.scrollY / dist));
    shellEl.style.setProperty("--hero-p", p.toFixed(3));
    shellEl.classList.toggle("is-docked", p >= 0.72);
  }

  function syncHeroDock() {
    applyScrollProgress();
  }

  function onWindowScroll() {
    if (scrollRaf) return;
    scrollRaf = window.requestAnimationFrame(applyScrollProgress);
  }
  window.addEventListener("scroll", onWindowScroll, { passive: true });
  window.addEventListener("resize", onWindowScroll, { passive: true });

  /* ==================== SEARCH & KEYBOARD ==================== */

  function updateSearchChrome() {
    const val = searchInput.value.trim();
    searchClearBtn.hidden = !val;
    heroSearchClear.hidden = !heroSearchInput.value.trim();
    searchKbd.hidden = Boolean(val);
    const tab = store.state.tab;
    const placeholders = {
      FOR_YOU: "Search Helsinki events, deals, jobs, opportunities…",
      EVENT: "Search concerts, meetups, venues, free food…",
      DEAL: "Search product, brand, or store…",
      JOB: "Search role, company, tech stack, remote…",
      OPPORTUNITY: "Search grants, hackathons, fellowships…",
      NEWS: "Search headlines, outlets, topics…",
      SAVED: "Search your saved bookmarks…",
    };
    searchInput.placeholder = placeholders[tab] || placeholders.FOR_YOU;
    heroSearchInput.placeholder = placeholders.FOR_YOU;
  }

  function commitSearch(rawValue, { fromHero = false } = {}) {
    const q = String(rawValue || "").trim();
    const tab = store.state.tab;
    if (searchInput.value !== rawValue) searchInput.value = rawValue;
    if (heroSearchInput.value !== rawValue) heroSearchInput.value = rawValue;
    if (q) track("search", { query: q.slice(0, 80), tab });
    store.setFilters({ q }, { reload: tab === "FOR_YOU" || tab === "OPPORTUNITY" || tab === "SAVED" || (tab === "EVENT" && ev.view === "cards") });
    ensureActiveTabData(true);
    updateSearchChrome();
    syncHeroDock();
    if (fromHero && q) {
      mobileSearchOpen = true;
      headerEl.classList.add("is-mobile-search-open");
      window.requestAnimationFrame(() => {
        searchInput.focus();
        const len = searchInput.value.length;
        try {
          searchInput.setSelectionRange(len, len);
        } catch {}
      });
    }
  }

  searchInput.addEventListener("input", () => {
    heroSearchInput.value = searchInput.value;
    updateSearchChrome();
    window.clearTimeout(searchDebounce);
    searchDebounce = window.setTimeout(() => {
      if (destroyed) return;
      commitSearch(searchInput.value);
    }, 320);
  });

  heroSearchInput.addEventListener("input", () => {
    searchInput.value = heroSearchInput.value;
    updateSearchChrome();
    window.clearTimeout(searchDebounce);
    searchDebounce = window.setTimeout(() => {
      if (destroyed) return;
      commitSearch(heroSearchInput.value, { fromHero: true });
    }, 320);
  });

  function onKeyDown(e) {
    if (e.key === "/" && !e.metaKey && !e.ctrlKey && !e.altKey) {
      const tag = (document.activeElement?.tagName || "").toLowerCase();
      if (tag !== "input" && tag !== "textarea" && tag !== "select") {
        e.preventDefault();
        const targetInput = !heroSectionEl.hidden && window.scrollY < 80 ? heroSearchInput : searchInput;
        targetInput.focus();
        targetInput.select();
      }
    } else if (e.key === "Escape") {
      if (!moreSheetBackdrop.hidden) {
        closeMobileMore();
      } else if (document.activeElement === searchInput || document.activeElement === heroSearchInput) {
        if (searchInput.value || heroSearchInput.value) {
          searchInput.value = "";
          heroSearchInput.value = "";
          commitSearch("");
        } else {
          document.activeElement.blur();
        }
      }
    }
  }
  document.addEventListener("keydown", onKeyDown);

  /* ==================== SPECIALIZED TAB DATA LOADERS ==================== */

  async function loadEventsCalendar(force = false) {
    let dateFrom = ev.anchorIso;
    let dateTo = ev.anchorIso;
    if (ev.view === "week") dateTo = addDaysIso(ev.anchorIso, 6);
    else if (ev.view === "month") [dateFrom, dateTo] = monthBounds(ev.monthYm);

    const s = store.state;
    const key = [
      dateFrom,
      dateTo,
      s.audience,
      s.tag,
      s.includeNiche ? "1" : "0",
      s.freeOnly ? "1" : "0",
      s.paidOnly ? "1" : "0",
      s.city,
      s.q,
      store.token() ? "a" : "g",
    ].join("|");
    if (!force && ev.calKey === key && ev.calItems.length) {
      renderMain();
      return;
    }

    const seq = ++ev.calSeq;
    ev.calKey = key;
    ev.calLoading = true;
    ev.calError = "";
    renderMain();

    try {
      const baseParams = {
        category: "EVENT",
        date_from: dateFrom,
        date_to: dateTo,
        collapse_series: false,
        limit: 200,
        sort: "date",
      };
      if (s.city) baseParams.city = s.city;
      if (s.q) baseParams.q = s.q;
      if (s.audience) baseParams.audience = s.audience;
      if (s.tag) baseParams.tag = s.tag;
      if (s.includeNiche) baseParams.include_niche = true;
      if (s.freeOnly) baseParams.free_only = true;
      if (s.paidOnly && !s.freeOnly) baseParams.paid_only = true;

      const t = store.token();
      const collected = [];
      const seen = new Set();
      let offset = 0;
      let total = Infinity;
      while (collected.length < total && offset < 1200) {
        const res = await listItems({ ...baseParams, offset }, t);
        if (destroyed || seq !== ev.calSeq) return;
        const page = res.items || [];
        if (typeof res.total === "number") total = res.total;
        else total = collected.length + page.length;
        for (const it of page) {
          if (it && it.id && !seen.has(it.id)) {
            seen.add(it.id);
            collected.push(it);
          }
        }
        if (page.length < 200) break;
        offset += page.length;
      }
      ev.calItems = collected;
    } catch (err) {
      if (destroyed || seq !== ev.calSeq) return;
      ev.calError = err.message || "Could not load calendar events.";
      ev.calItems = [];
    } finally {
      if (!destroyed && seq === ev.calSeq) {
        ev.calLoading = false;
        renderMain();
      }
    }
  }

  async function loadDealsData(force = false) {
    const q = store.state.q || "";
    if (!force && dl.loaded && dl.loadedQuery === q) {
      renderMain();
      return;
    }
    const seq = ++dl.seq;
    dl.loading = true;
    dl.error = "";
    dl.loadedQuery = q;
    renderMain();
    try {
      const t = store.token();
      const [p1, p2] = await Promise.all([
        listItems({ category: "DEAL", q: q || undefined, limit: 100, offset: 0 }, t),
        !q ? listItems({ category: "DEAL", limit: 100, offset: 100 }, t).catch(() => ({ items: [] })) : Promise.resolve({ items: [] }),
      ]);
      if (destroyed || seq !== dl.seq) return;
      const seen = new Set();
      const merged = [];
      for (const raw of [...(p1.items || []), ...(p2.items || [])]) {
        if (!raw || !raw.id || seen.has(raw.id)) continue;
        seen.add(raw.id);
        merged.push({ raw, pricing: parseDealPricing(raw), productCat: classifyProduct(raw) });
      }
      dl.items = merged;
      dl.loaded = true;
    } catch (err) {
      if (destroyed || seq !== dl.seq) return;
      dl.error = err.message || "Could not load deals.";
      dl.items = [];
    } finally {
      if (!destroyed && seq === dl.seq) {
        dl.loading = false;
        renderMain();
      }
    }
  }

  function buildJobQueryParams(offset = 0, limit = 100) {
    const s = store.state;
    const params = { category: "JOB", limit, offset };
    if (s.q) params.q = s.q;
    if (s.city) params.city = s.city;
    if (s.isRemote) params.is_remote = true;
    if (s.lang) params.lang = s.lang;
    if (s.timeframe) params.timeframe = s.timeframe;
    if (s.sort) params.sort = s.sort;
    return params;
  }

  function getJobsKey() {
    const s = store.state;
    return [s.q, s.city, s.isRemote ? "1" : "0", s.lang, s.timeframe, s.sort, store.token() ? "a" : "g"].join("|");
  }

  async function loadJobsData(force = false) {
    const key = getJobsKey();
    if (!force && jb.loaded && jb.loadedKey === key) {
      renderMain();
      return;
    }
    const seq = ++jb.seq;
    jb.loading = true;
    jb.error = "";
    jb.loadedKey = key;
    renderMain();
    try {
      const t = store.token();
      const p1 = await listItems(buildJobQueryParams(0, 100), t);
      if (destroyed || seq !== jb.seq) return;
      const seen = new Set();
      const merged = [];
      for (const it of p1.items || []) {
        if (!it || !it.id || seen.has(it.id)) continue;
        seen.add(it.id);
        merged.push(it);
      }
      jb.items = merged;
      jb.total = typeof p1.total === "number" ? p1.total : merged.length;
      jb.loaded = true;
    } catch (err) {
      if (destroyed || seq !== jb.seq) return;
      jb.error = err.message || "Could not load jobs.";
      jb.items = [];
      jb.total = 0;
    } finally {
      if (!destroyed && seq === jb.seq) {
        jb.loading = false;
        renderMain();
      }
    }
  }

  async function loadMoreJobs() {
    if (jb.loadingMore || jb.items.length >= jb.total) return;
    const seq = jb.seq;
    jb.loadingMore = true;
    renderMain();
    try {
      const page = await listItems(buildJobQueryParams(jb.items.length, 100), store.token());
      if (destroyed || seq !== jb.seq) return;
      const seen = new Set(jb.items.map((j) => j.id));
      for (const it of page.items || []) {
        if (it && it.id && !seen.has(it.id)) {
          seen.add(it.id);
          jb.items.push(it);
        }
      }
      if (typeof page.total === "number") jb.total = page.total;
      if (!page.items || !page.items.length) jb.total = jb.items.length;
    } catch (err) {
      modals.showToast(err.message || "Could not load more roles.");
    } finally {
      if (!destroyed && seq === jb.seq) {
        jb.loadingMore = false;
        renderMain();
      }
    }
  }

  async function loadNewsData(force = false) {
    const q = store.state.q || "";
    if (!force && nw.loaded && nw.loadedQuery === q) {
      renderMain();
      return;
    }
    const seq = ++nw.seq;
    nw.loading = true;
    nw.error = "";
    nw.loadedQuery = q;
    renderMain();
    try {
      const t = store.token();
      const [p1, p2] = await Promise.all([
        listItems({ category: "NEWS", q: q || undefined, sort: "newest", limit: 100, offset: 0 }, t),
        !q ? listItems({ category: "NEWS", sort: "newest", limit: 100, offset: 100 }, t).catch(() => ({ items: [] })) : Promise.resolve({ items: [] }),
      ]);
      if (destroyed || seq !== nw.seq) return;
      const seen = new Set();
      const enriched = [];
      for (const raw of [...(p1.items || []), ...(p2.items || [])]) {
        if (!raw || !raw.id || seen.has(raw.id)) continue;
        seen.add(raw.id);
        enriched.push(enrichArticle(raw));
      }
      nw.items = enriched;
      nw.total = typeof p1.total === "number" ? p1.total : enriched.length;
      nw.loaded = true;
    } catch (err) {
      if (destroyed || seq !== nw.seq) return;
      nw.error = err.message || "Could not load news.";
      nw.items = [];
      nw.total = 0;
    } finally {
      if (!destroyed && seq === nw.seq) {
        nw.loading = false;
        renderMain();
      }
    }
  }

  async function loadMoreNews() {
    if (nw.loadingMore || nw.items.length >= nw.total) return;
    nw.loadingMore = true;
    renderMain();
    try {
      const page = await listItems(
        { category: "NEWS", q: store.state.q || undefined, sort: "newest", limit: 100, offset: nw.items.length },
        store.token()
      );
      if (destroyed) return;
      const seen = new Set(nw.items.map((a) => a.raw.id));
      for (const raw of page.items || []) {
        if (raw && raw.id && !seen.has(raw.id)) {
          seen.add(raw.id);
          nw.items.push(enrichArticle(raw));
        }
      }
      if (typeof page.total === "number") nw.total = page.total;
      if (!page.items || !page.items.length) nw.total = nw.items.length;
    } catch (err) {
      modals.showToast(err.message || "Could not load older stories.");
    } finally {
      if (!destroyed) {
        nw.loadingMore = false;
        renderMain();
      }
    }
  }

  function ensureActiveTabData(force = false) {
    const tab = store.state.tab;
    if (tab === "EVENT" && ev.view !== "cards") {
      loadEventsCalendar(force);
    } else if (tab === "DEAL") {
      loadDealsData(force);
    } else if (tab === "JOB") {
      loadJobsData(force);
    } else if (tab === "NEWS") {
      loadNewsData(force);
    }
  }

  /* ==================== HEADER & NAV RENDER ==================== */

  function renderHeader() {
    const sess = store.state.session;
    const name = store.state.profile.display_name || sess?.user?.email || "";
    authBtn.replaceChildren();
    if (sess) {
      authBtn.classList.add("is-signed-in");
      authBtn.appendChild(el("span", { className: "dc-avatar-dot" }, initials(name)));
      authBtn.appendChild(el("span", { className: "dc-auth-label" }, "Account"));
    } else {
      authBtn.classList.remove("is-signed-in");
      authBtn.textContent = "Sign in";
    }

    // Subtle one-line sign-in / personalize invitation under the Google-style hero search bar
    heroCtaSlot.replaceChildren();
    if (!sess) {
      heroCtaSlot.appendChild(
        el(
          "button",
          {
            type: "button",
            className: "dc-hero-cta-pill",
            onclick: () => modals.openAuthModal("Sign in to personalize your Helsinki feed and save favorites."),
          },
          [
            el("span", { className: "dc-hero-cta-dot", "aria-hidden": "true" }),
            el("span", {}, "Sign in to personalize your feed →"),
          ]
        )
      );
    } else if (!store.state.profile.onboarding_completed_at && !onboardBannerDismissed) {
      heroCtaSlot.appendChild(
        el(
          "button",
          {
            type: "button",
            className: "dc-hero-cta-pill",
            onclick: () => modals.openOnboardingModal(),
          },
          [
            el("span", { className: "dc-hero-cta-dot", "aria-hidden": "true" }),
            el("span", {}, "Finish setting up your feed (3 quick taps) →"),
          ]
        )
      );
    }

    const cats = store.state.categories || {};
    const savedCount = store.state.savedIds.size;

    navStripEl.replaceChildren(
      ...NAV_TABS.map((tId) => {
        const active = store.state.tab === tId;
        const count = tId === "SAVED" ? savedCount : CATEGORY_ORDER.includes(tId) ? cats[tId] : null;
        const dotColor = CAT_DOT_VAR[tId];
        return el(
          "button",
          {
            type: "button",
            className: `dc-tab-btn${active ? " active" : ""}`,
            "aria-current": active ? "page" : undefined,
            onclick: () => goToTab(tId),
          },
          [
            dotColor ? el("span", { className: "tab-dot", style: `--dot:${dotColor}` }) : null,
            el("span", {}, CATEGORY_LABELS[tId] || tId),
            typeof count === "number" && count > 0
              ? el("span", { className: "dc-tab-count" }, String(count))
              : null,
          ].filter(Boolean)
        );
      })
    );

    // Instagram-style 5-tab mobile bottom navigation bar
    const moreTabs = ["OPPORTUNITY", "NEWS", "SAVED"];
    const moreActive = moreTabs.includes(store.state.tab);
    const mobileTabs = [
      { id: "FOR_YOU", label: "Home", icon: ICONS.home },
      { id: "EVENT", label: "Events", icon: ICONS.calendar },
      { id: "DEAL", label: "Deals", icon: ICONS.tag },
      { id: "JOB", label: "Jobs", icon: ICONS.briefcase },
      { id: "MORE", label: "More", icon: ICONS.grid },
    ];

    bottomNavEl.replaceChildren(
      ...mobileTabs.map((mt) => {
        const isMore = mt.id === "MORE";
        const active = isMore ? moreActive : store.state.tab === mt.id;
        return el(
          "button",
          {
            type: "button",
            className: `dc-bnav-btn${active ? " active" : ""}`,
            "aria-current": !isMore && active ? "page" : undefined,
            "aria-label": mt.label,
            onclick: () => {
              track("bottom_nav_tap", { target: mt.id });
              if (isMore) openMobileMore();
              else goToTab(mt.id);
            },
          },
          [
            el("span", { className: "dc-bnav-icon" }, [
              svgIcon(mt.icon, 21, active ? 2.2 : 1.8),
              isMore && moreActive ? el("span", { className: "dc-bnav-dot" }) : null,
            ].filter(Boolean)),
            el("span", { className: "dc-bnav-label" }, mt.label),
          ]
        );
      })
    );

    updateSearchChrome();
    syncHeroDock();
  }

  /* ==================== SHARED CARD HELPERS ==================== */

  function makeImageEl(src, fallback, alt, className) {
    const img = el("img", {
      className,
      src: safeExternalUrl(src) || fallback,
      alt: alt || "",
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

  function makeCompanyBadge(item) {
    const wrap = el("div", { className: "dc-co-badge", "aria-hidden": "true" });
    const label = item.organization || item.source_attribution || item.title || "D";
    const fav = safeFaviconUrl(item.action_link);
    if (fav) {
      const img = el("img", {
        src: fav,
        alt: "",
        className: "dc-co-favicon",
        loading: "lazy",
        referrerpolicy: "no-referrer",
      });
      img.addEventListener(
        "error",
        () => {
          wrap.replaceChildren(el("span", { className: "dc-co-initials" }, initials(label)));
        },
        { once: true }
      );
      wrap.appendChild(img);
    } else {
      wrap.appendChild(el("span", { className: "dc-co-initials" }, initials(label)));
    }
    return wrap;
  }

  function makeActionButtons(item, { primaryLabel = "Open" } = {}) {
    const isSaved = store.state.savedIds.has(item.id);
    const ext = safeExternalUrl(item.action_link);
    return el("div", { className: "dc-card-actions" }, [
      ext
        ? el(
            "a",
            {
              href: ext,
              target: "_blank",
              rel: "noopener noreferrer",
              className: "dc-act-primary",
              onclick: (e) => {
                e.stopPropagation();
                store.markClickOut(item);
              },
            },
            [primaryLabel, svgIcon(ICONS.external, 13)]
          )
        : null,
      el("div", { className: "dc-act-icons" }, [
        el(
          "button",
          {
            type: "button",
            className: `dc-mini-icon-btn${isSaved ? " is-saved" : ""}`,
            title: isSaved ? "Remove bookmark" : "Save",
            "aria-label": isSaved ? "Remove bookmark" : "Save",
            onclick: (e) => {
              e.stopPropagation();
              store.toggleSave(item);
            },
          },
          svgIcon(ICONS.bookmark, 15)
        ),
        el(
          "button",
          {
            type: "button",
            className: "dc-mini-icon-btn",
            title: "Share",
            "aria-label": "Share",
            onclick: (e) => {
              e.stopPropagation();
              modals.shareItem(item);
            },
          },
          svgIcon(ICONS.share, 15)
        ),
        el(
          "button",
          {
            type: "button",
            className: "dc-mini-icon-btn",
            dataset: { popoverTrigger: "1" },
            title: "More actions",
            "aria-label": "More actions",
            onclick: (e) => {
              e.stopPropagation();
              modals.openCardMenu(e.currentTarget, item);
            },
          },
          svgIcon(ICONS.more, 15)
        ),
      ].filter(Boolean)),
    ].filter(Boolean));
  }

  function joinUniqueMeta(...parts) {
    const out = [];
    for (const raw of parts) {
      const s = String(raw || "").trim();
      if (!s) continue;
      const low = s.toLowerCase();
      if (out.some((p) => p.toLowerCase().includes(low) || low.includes(p.toLowerCase()))) continue;
      out.push(s);
    }
    return out.join(" · ");
  }

  function buildCrossSearchBanner() {
    const q = store.state.q;
    if (!q || store.state.tab === "FOR_YOU") return null;
    return el("div", { className: "dc-search-scope-bar" }, [
      el("span", {}, `Showing ${CATEGORY_LABELS[store.state.tab]} matching “${q}”`),
      el("div", { className: "dc-scope-actions" }, [
        el(
          "button",
          {
            type: "button",
            className: "dc-scope-link",
            onclick: () => {
              store.setFilters({ tab: "FOR_YOU" }, { reload: true, push: true, keepQuery: true });
            },
          },
          `Search all of Decife for “${q}” →`
        ),
        el(
          "button",
          {
            type: "button",
            className: "dc-scope-clear",
            onclick: () => {
              searchInput.value = "";
              heroSearchInput.value = "";
              commitSearch("");
            },
          },
          "Clear"
        ),
      ]),
    ]);
  }

  function buildZeroResultCard(query, subtitle) {
    let sent = false;
    const reqBtn = el(
      "button",
      {
        type: "button",
        className: "btn-secondary",
        onclick: async () => {
          if (sent) return;
          sent = true;
          reqBtn.disabled = true;
          try {
            await sendSearchFeedback(query, 0);
            reqBtn.textContent = "Requested — thanks!";
            modals.showToast("We logged your topic request.");
          } catch {
            reqBtn.textContent = "Request sent";
          }
        },
      },
      `Request “${query.slice(0, 32)}” sources`
    );

    return el("div", { className: "dc-empty-state" }, [
      el("h3", {}, "No matching listings found"),
      el("p", {}, subtitle || "Try broadening your search or switching filters."),
      el("div", { className: "dc-empty-actions" }, [
        query ? reqBtn : null,
        el(
          "button",
          {
            type: "button",
            className: "btn-primary",
            onclick: () => {
              searchInput.value = "";
              heroSearchInput.value = "";
              resetLocalTabFilters();
              store.resetFilters();
              ensureActiveTabData(true);
            },
          },
          "Reset filters"
        ),
      ].filter(Boolean)),
    ]);
  }

  /* ==================== CARD RENDERERS (ADAPTIVE) ==================== */

  function renderEventCard(item) {
    const isFree = item.is_free === true;
    const priceLabel = formatEventPriceLabel(item);
    const hasFreeFood = Array.isArray(item.tags) && item.tags.includes("free-food");
    const dateStr = formatDateRange(item);
    const locStr = formatLocation(item) || formatCityShort(item);
    const metaLine = joinUniqueMeta(locStr, item.organization);
    const summary = pickSummary(item, store.state.profile.preferred_languages);

    return el("article", { className: "dc-card dc-event-card", ...cardA11y(() => modals.openItemDetail(item)), onclick: () => modals.openItemDetail(item) }, [
      el("div", { className: "dc-card-media" }, [
        makeImageEl(item.image_url, makeEventFallback(item), item.title, "dc-card-img"),
        el("div", { className: "dc-media-badges-top" }, [
          el("span", { className: `dc-badge-price ${isFree ? "is-free" : ""}` }, priceLabel),
          hasFreeFood ? el("span", { className: "dc-badge-perk" }, "Free food") : null,
          item.is_k18 ? el("span", { className: "k18-pill" }, "18+") : null,
        ].filter(Boolean)),
      ]),
      el("div", { className: "dc-card-body" }, [
        el("div", { className: "dc-card-eyebrow" }, [
          el("span", { className: "dc-date-accent" }, dateStr || "Upcoming"),
          item.ai_enriched
            ? el("span", { className: "ai-pill", title: "Summary assisted by AI (EU AI Act Art. 50)" }, "AI")
            : null,
        ].filter(Boolean)),
        el("h3", { className: "dc-card-title" }, item.title),
        metaLine ? el("div", { className: "dc-card-meta" }, metaLine) : null,
        summary ? el("p", { className: "dc-card-summary" }, summary) : null,
        makeActionButtons(item, { primaryLabel: "Event" }),
      ].filter(Boolean)),
    ]);
  }

  function renderDealCard(raw, pricingOpt = null, productCatOpt = null) {
    const pricing = pricingOpt || parseDealPricing(raw);
    const productCat = productCatOpt || classifyProduct(raw);
    const storeName = cleanStoreName(raw);
    const endsStr = raw.deadline ? `Ends ${formatShortDate(raw.deadline.slice(0, 10))}` : "";

    return el("article", { className: "dc-deal-card", ...cardA11y(() => modals.openItemDetail(raw)), onclick: () => modals.openItemDetail(raw) }, [
      el("div", { className: "dc-deal-plate" }, [
        makeImageEl(raw.image_url, makeDealFallback(raw), raw.title, "dc-deal-img"),
        pricing.discountPct !== null
          ? el("span", { className: "dc-discount-ribbon" }, `-${pricing.discountPct}%`)
          : pricing.isFree
          ? el("span", { className: "dc-discount-ribbon is-free" }, "FREE")
          : null,
      ].filter(Boolean)),
      el("div", { className: "dc-deal-body" }, [
        el("div", { className: "dc-deal-kicker-row" }, [
          el("span", { className: "dc-deal-cat" }, productCat),
          raw.ai_enriched
            ? el("span", { className: "ai-pill", title: "Summary assisted by AI (EU AI Act Art. 50)" }, "AI")
            : null,
        ].filter(Boolean)),
        el("h3", { className: "dc-deal-title" }, raw.title),
        el("div", { className: "dc-price-row" }, [
          el(
            "span",
            { className: "dc-sale-price" },
            pricing.isFree ? "Free" : pricing.salePrice !== null ? formatEur(pricing.salePrice) : "Check deal"
          ),
          pricing.regularPrice !== null ? el("span", { className: "dc-reg-price" }, formatEur(pricing.regularPrice)) : null,
          pricing.savingsEur !== null ? el("span", { className: "dc-save-pill" }, `Save ${formatEur(pricing.savingsEur)}`) : null,
        ].filter(Boolean)),
        el("div", { className: "dc-deal-meta" }, [storeName, endsStr].filter(Boolean).join(" · ")),
        makeActionButtons(raw, { primaryLabel: "Grab deal" }),
      ]),
    ]);
  }

  function renderJobRow(item) {
    const ext = safeExternalUrl(item.action_link);
    const isSaved = store.state.savedIds.has(item.id);
    const dLeft = item.deadline ? daysUntil(item.deadline, todayIso) : null;
    const isUrgent = dLeft !== null && dLeft >= 0 && dLeft <= 5;
    const city = formatCityShort(item);
    const salary = formatPrice(item);

    return el("article", { className: "dc-job-row", ...cardA11y(() => modals.openItemDetail(item)), onclick: () => modals.openItemDetail(item) }, [
      makeCompanyBadge(item),
      el("div", { className: "dc-job-main" }, [
        el("div", { className: "dc-job-title-line" }, [
          el("h3", { className: "dc-job-title" }, item.title),
          item.ai_enriched
            ? el("span", { className: "ai-pill", title: "Summary assisted by AI (EU AI Act Art. 50)" }, "AI")
            : null,
        ].filter(Boolean)),
        el("div", { className: "dc-job-sub" }, [
          item.organization ? el("span", { className: "dc-job-org" }, item.organization) : null,
          city ? el("span", { className: "dc-job-pill" }, city) : null,
          item.is_remote ? el("span", { className: "dc-job-pill is-remote" }, "Remote") : null,
          item.language ? el("span", { className: "dc-job-pill" }, item.language.toUpperCase()) : null,
          salary ? el("span", { className: "dc-job-pill is-salary" }, salary) : null,
          item.deadline
            ? el(
                "span",
                { className: `dc-job-pill${isUrgent ? " is-urgent" : ""}` },
                dLeft === 0 ? "Closes today" : dLeft === 1 ? "Closes tomorrow" : `DL ${formatShortDate(item.deadline)}`
              )
            : null,
        ].filter(Boolean)),
      ]),
      el("div", { className: "dc-job-actions" }, [
        ext
          ? el(
              "a",
              {
                href: ext,
                target: "_blank",
                rel: "noopener noreferrer",
                className: "dc-act-primary",
                onclick: (e) => {
                  e.stopPropagation();
                  store.markClickOut(item);
                },
              },
              ["View role", svgIcon(ICONS.external, 13)]
            )
          : null,
        el(
          "button",
          {
            type: "button",
            className: `dc-mini-icon-btn${isSaved ? " is-saved" : ""}`,
            title: isSaved ? "Remove bookmark" : "Save job",
            "aria-label": isSaved ? "Remove bookmark" : "Save job",
            onclick: (e) => {
              e.stopPropagation();
              store.toggleSave(item);
            },
          },
          svgIcon(ICONS.bookmark, 15)
        ),
        el(
          "button",
          {
            type: "button",
            className: "dc-mini-icon-btn",
            title: "Share job",
            "aria-label": "Share job",
            onclick: (e) => {
              e.stopPropagation();
              modals.shareItem(item);
            },
          },
          svgIcon(ICONS.share, 15)
        ),
      ].filter(Boolean)),
    ]);
  }

  function renderOpportunityCard(item) {
    const dLeft = item.deadline ? daysUntil(item.deadline, todayIso) : null;
    const isUrgent = dLeft !== null && dLeft >= 0 && dLeft <= 7;
    const summary = pickSummary(item, store.state.profile.preferred_languages);
    const loc = formatLocation(item) || formatCityShort(item);
    const metaLine = joinUniqueMeta(item.organization, loc);

    return el("article", { className: "dc-card dc-opp-card", ...cardA11y(() => modals.openItemDetail(item)), onclick: () => modals.openItemDetail(item) }, [
      el("div", { className: "dc-card-body" }, [
        el("div", { className: "dc-opp-top" }, [
          el("span", { className: "cat-pill" }, [
            el("span", { className: "tab-dot", style: "--dot:var(--cat-opportunity)" }),
            "Opportunity",
          ]),
          item.prize ? el("span", { className: "dc-prize-pill" }, `${item.prize} prize`) : null,
          item.deadline
            ? el(
                "span",
                { className: `dc-deadline-pill${isUrgent ? " is-urgent" : ""}` },
                dLeft === 0 ? "Deadline today" : `Deadline ${formatShortDate(item.deadline)}`
              )
            : null,
          item.ai_enriched
            ? el("span", { className: "ai-pill", title: "Summary assisted by AI (EU AI Act Art. 50)" }, "AI")
            : null,
        ].filter(Boolean)),
        el("h3", { className: "dc-card-title" }, item.title),
        metaLine ? el("div", { className: "dc-card-meta" }, metaLine) : null,
        summary ? el("p", { className: "dc-card-summary" }, summary) : null,
        makeActionButtons(item, { primaryLabel: "Explore" }),
      ].filter(Boolean)),
    ]);
  }

  function renderMixedCard(item) {
    if (item.category === "DEAL") return renderDealCard(item);
    if (item.category === "EVENT") return renderEventCard(item);
    if (item.category === "OPPORTUNITY") return renderOpportunityCard(item);
    if (item.category === "JOB") {
      const salary = formatPrice(item);
      const city = formatCityShort(item);
      const dLeft = item.deadline ? daysUntil(item.deadline, todayIso) : null;
      const summary = pickSummary(item, store.state.profile.preferred_languages);
      return el("article", { className: "dc-card dc-compact-job-card", ...cardA11y(() => modals.openItemDetail(item)), onclick: () => modals.openItemDetail(item) }, [
        el("div", { className: "dc-card-body" }, [
          el("div", { className: "dc-compact-job-head" }, [
            makeCompanyBadge(item),
            el("div", { className: "dc-compact-job-meta" }, [
              el("div", { className: "dc-card-eyebrow" }, [
                el("span", { className: "tab-dot", style: "--dot:var(--cat-job)" }),
                el("span", {}, item.organization || "Open role"),
              ]),
              el("h3", { className: "dc-card-title" }, item.title),
            ]),
          ]),
          el("div", { className: "dc-job-sub", style: "margin-top:8px;" }, [
            city ? el("span", { className: "dc-job-pill" }, city) : null,
            item.is_remote ? el("span", { className: "dc-job-pill is-remote" }, "Remote") : null,
            item.language ? el("span", { className: "dc-job-pill" }, item.language.toUpperCase()) : null,
            salary ? el("span", { className: "dc-job-pill is-salary" }, salary) : null,
            item.deadline
              ? el("span", { className: `dc-job-pill${dLeft !== null && dLeft <= 5 ? " is-urgent" : ""}` }, `DL ${formatShortDate(item.deadline)}`)
              : null,
          ].filter(Boolean)),
          summary ? el("p", { className: "dc-card-summary" }, summary) : null,
          makeActionButtons(item, { primaryLabel: "View role" }),
        ].filter(Boolean)),
      ]);
    }
    // NEWS compact card in For You / Saved
    const { section, headline } = cleanHeadline(item.title);
    const summary = pickSummary(item, store.state.profile.preferred_languages);
    const pubMs = parseNewsPublishedMs(item);
    return el("article", { className: "dc-card dc-news-mini-card", ...cardA11y(() => modals.openItemDetail(item)), onclick: () => modals.openItemDetail(item) }, [
      el("div", { className: "dc-card-body" }, [
        el("div", { className: "dc-card-eyebrow" }, [
          el("span", { className: "tab-dot", style: "--dot:var(--cat-news)" }),
          el("span", {}, item.organization || item.source_attribution || "News"),
          section ? el("span", { className: "dc-tag-mini" }, section) : null,
          pubMs ? el("span", { className: "dc-muted-time" }, formatRelativeAge(pubMs)) : null,
          item.ai_enriched
            ? el("span", { className: "ai-pill", title: "Summary assisted by AI (EU AI Act Art. 50)" }, "AI")
            : null,
        ].filter(Boolean)),
        el("h3", { className: "dc-card-title" }, headline),
        summary ? el("p", { className: "dc-card-summary" }, summary) : null,
        makeActionButtons(item, { primaryLabel: "Read" }),
      ].filter(Boolean)),
    ]);
  }

  /* ==================== TAB 1: FOR YOU (Clean Google-Style Feed) ==================== */

  function renderForYouTab() {
    const s = store.state;
    const nodes = [];

    // Global Search results header
    if (s.q) {
      const visible = store.getVisibleItems();
      const apiCounts = s.categoryCounts && Object.keys(s.categoryCounts).length ? s.categoryCounts : null;
      const catCounts = apiCounts || {};
      if (!apiCounts) {
        for (const it of visible) catCounts[it.category] = (catCounts[it.category] || 0) + 1;
      }
      nodes.push(
        el("div", { className: "dc-search-results-bar" }, [
          el("div", { className: "dc-search-summary" }, [
            el("strong", {}, s.loading ? `Searching for “${s.q}”…` : `${s.total} results for “${s.q}”`),
            s.searchMode && s.searchMode !== "browse" ? el("span", { className: "dc-mode-pill" }, s.searchMode) : null,
          ].filter(Boolean)),
          el("div", { className: "dc-scope-pills" }, [
            ...CATEGORY_ORDER.filter((c) => catCounts[c] > 0).map((c) =>
              el(
                "button",
                {
                  type: "button",
                  className: "dc-filter-pill",
                  onclick: () => {
                    const needsStoreLoad = c === "OPPORTUNITY" || (c === "EVENT" && ev.view === "cards");
                    store.setFilters({ tab: c }, { reload: needsStoreLoad, push: true, keepQuery: true });
                    ensureActiveTabData(true);
                  },
                },
                [
                  el("span", { className: "tab-dot", style: `--dot:${CAT_DOT_VAR[c]}` }),
                  `${CATEGORY_LABELS[c]} (${catCounts[c]})`,
                ]
              )
            ),
          ]),
        ])
      );
    }

    // Filter toolbar
    nodes.push(
      el("div", { className: "dc-toolbar" }, [
        el("div", { className: "dc-toolbar-group" }, [
          el(
            "select",
            {
              className: "dc-select",
              "aria-label": "Filter by area",
              onchange: (e) => store.setFilters({ city: e.target.value }),
            },
            CITIES.map(([v, l]) => el("option", { value: v, selected: s.city === v }, l))
          ),
          el(
            "button",
            {
              type: "button",
              className: `dc-filter-pill${s.freeOnly ? " active" : ""}`,
              onclick: () => store.setFilters({ freeOnly: !s.freeOnly }),
            },
            "Free only"
          ),
          el(
            "button",
            {
              type: "button",
              className: `dc-filter-pill${s.isRemote ? " active" : ""}`,
              onclick: () => store.setFilters({ isRemote: !s.isRemote }),
            },
            "Remote"
          ),
          s.city || s.freeOnly || s.isRemote || s.q || s.tag
            ? el(
                "button",
                {
                  type: "button",
                  className: "dc-clear-link",
                  onclick: () => {
                    searchInput.value = "";
                    heroSearchInput.value = "";
                    store.resetFilters();
                  },
                },
                "Clear all"
              )
            : null,
        ].filter(Boolean)),
        el(
          "select",
          {
            className: "dc-select",
            "aria-label": "Sort feed",
            onchange: (e) => store.setFilters({ sort: e.target.value }),
          },
          [
            ["", "Sort: Smart"],
            ["date", "Sort: Soonest"],
            ["newest", "Sort: Newest"],
            ["quality", "Sort: Highest quality"],
          ].map(([v, l]) => el("option", { value: v, selected: s.sort === v }, l))
        ),
      ])
    );

    const visible = store.getVisibleItems();
    if (s.loading && !visible.length) {
      nodes.push(el("div", { className: "dc-skeleton-grid" }, Array.from({ length: 6 }, () => el("div", { className: "dc-skeleton-card" }))));
    } else if (s.error) {
      nodes.push(el("div", { className: "dc-empty-state" }, [el("h3", {}, "Couldn't load feed"), el("p", {}, s.error)]));
    } else if (!visible.length) {
      nodes.push(buildZeroResultCard(s.q));
    } else {
      nodes.push(el("div", { className: "dc-card-grid" }, visible.map((it) => renderMixedCard(it))));
      if (s.items.length < s.total) {
        nodes.push(
          el("div", { className: "dc-load-more-wrap" }, [
            el(
              "button",
              {
                type: "button",
                className: "btn-secondary",
                disabled: s.loading,
                onclick: () => store.loadItems({ reset: false }),
              },
              s.loading ? "Loading…" : `Load more (${s.total - s.items.length} remaining)`
            ),
          ])
        );
      }
    }

    mainEl.replaceChildren(...nodes);
  }

  /* ==================== TAB 2: EVENTS (Menoo Calendar + Cards) ==================== */

  function filterCalendarEvents(rawList) {
    const visible = store.filterVisible(rawList);
    const activePrice = getActiveEventPrice();
    const sortMode = store.state.sort || "date";
    return visible
      .filter((it) => {
        if (activePrice === "free" && it.is_free !== true) return false;
        if (activePrice === "paid" && it.is_free === true) return false;
        return true;
      })
      .sort((a, b) => {
        if (sortMode === "price_asc") return compareNullableNum(parseEventPriceValue(a), parseEventPriceValue(b), false);
        if (sortMode === "price_desc") return compareNullableNum(parseEventPriceValue(a), parseEventPriceValue(b), true);
        if (sortMode === "location") return (a.location_venue || a.location_city || "zzz").localeCompare(b.location_venue || b.location_city || "zzz");
        const da = `${a.event_date || "9999"} ${a.event_time || "99:99"}`;
        const db = `${b.event_date || "9999"} ${b.event_time || "99:99"}`;
        return da.localeCompare(db);
      });
  }

  function eventsForDay(list, iso) {
    const seen = new Set();
    const out = [];
    for (const it of list) {
      const start = (it.event_date || "").slice(0, 10);
      const end = (it.event_end_date || start).slice(0, 10);
      if (!start) continue;
      // Overnight events ending the next day belong only on their start date.
      const spanDays = daysBetweenIso(start, end);
      const matches = spanDays <= 1 ? start === iso : start <= iso && iso <= end;
      if (matches && !seen.has(it.id)) {
        seen.add(it.id);
        out.push(it);
      }
    }
    return dedupeSameDayEvents(out);
  }

  function renderEventsTab() {
    const s = store.state;
    const activePrice = getActiveEventPrice();
    const activeVibe = getActiveEventVibeId();
    const nodes = [];
    const crossBanner = buildCrossSearchBanner();
    if (crossBanner) nodes.push(crossBanner);

    // Segmented format switcher: Cards | Week | Month | Day
    const viewSeg = el(
      "div",
      { className: "dc-seg-control", role: "tablist", "aria-label": "Events display format" },
      [
        ["cards", "Cards"],
        ["week", "Week"],
        ["month", "Month"],
        ["day", "Day"],
      ].map(([id, lbl]) =>
        el(
          "button",
          {
            type: "button",
            role: "tab",
            "aria-selected": ev.view === id ? "true" : "false",
            className: `dc-seg-btn${ev.view === id ? " active" : ""}`,
            onclick: () => {
              ev.view = id;
              store.state.eventsLayout = id === "cards" ? "cards" : "calendar";
              if (id === "cards") {
                store.loadItems({ reset: true });
              } else {
                loadEventsCalendar(false);
              }
              renderMain();
            },
          },
          lbl
        )
      )
    );

    const citySel = el(
      "select",
      {
        className: "dc-select",
        "aria-label": "Filter events by area",
        onchange: (e) => {
          store.setFilters({ city: e.target.value }, { reload: ev.view === "cards" });
          if (ev.view !== "cards") loadEventsCalendar(true);
        },
      },
      CITIES.map(([v, l]) => el("option", { value: v, selected: s.city === v }, l))
    );

    const priceGroup = el(
      "div",
      { className: "dc-pill-group" },
      [
        ["all", "All prices"],
        ["free", "Free"],
        ["paid", "Paid"],
      ].map(([val, lbl]) =>
        el(
          "button",
          {
            type: "button",
            className: `dc-filter-pill${activePrice === val ? " active" : ""}`,
            onclick: () => {
              store.setFilters(
                { freeOnly: val === "free", paidOnly: val === "paid" },
                { reload: ev.view === "cards" }
              );
              if (ev.view !== "cards") loadEventsCalendar(true);
            },
          },
          lbl
        )
      )
    );

    const sortSel = el(
      "select",
      {
        className: "dc-select",
        "aria-label": "Sort events",
        onchange: (e) => {
          store.setFilters({ sort: e.target.value }, { reload: ev.view === "cards" });
          if (ev.view !== "cards") renderMain();
        },
      },
      [
        el("option", { value: "", selected: !s.sort }, "Sort: Smart"),
        el("option", { value: "date", selected: s.sort === "date" }, "Sort: Soonest"),
        el("option", { value: "price_asc", selected: s.sort === "price_asc" }, "Sort: Price low → high"),
        el("option", { value: "price_desc", selected: s.sort === "price_desc" }, "Sort: Price high → low"),
        el("option", { value: "location", selected: s.sort === "location" }, "Sort: Location A–Z"),
      ]
    );

    nodes.push(
      el("div", { className: "dc-toolbar" }, [
        el("div", { className: "dc-toolbar-group" }, [viewSeg, citySel, priceGroup]),
        sortSel,
      ])
    );

    // Vibe pills strip (synced to store.state so Students, Live music, Free food, All events work identically in Cards & Calendar)
    nodes.push(
      el(
        "div",
        { className: "dc-vibe-strip", role: "group", "aria-label": "Event filters" },
        EVENT_VIBES.map((v) =>
          el(
            "button",
            {
              type: "button",
              className: `dc-filter-pill${activeVibe === v.id ? " active" : ""}`,
              onclick: () => {
                store.setFilters(
                  {
                    audience: v.audience || "",
                    tag: v.tag || "",
                    includeNiche: Boolean(v.include_niche),
                  },
                  { reload: ev.view === "cards" }
                );
                if (ev.view !== "cards") loadEventsCalendar(true);
              },
            },
            v.label
          )
        )
      )
    );

    // ---- CARDS VIEW ----
    if (ev.view === "cards") {
      const visible = store.getVisibleItems();

      if (s.loading && !visible.length) {
        nodes.push(el("div", { className: "dc-skeleton-grid" }, Array.from({ length: 6 }, () => el("div", { className: "dc-skeleton-card" }))));
      } else if (s.error) {
        nodes.push(el("div", { className: "dc-empty-state" }, [el("h3", {}, "Couldn't load events"), el("p", {}, s.error)]));
      } else if (!visible.length) {
        nodes.push(buildZeroResultCard(s.q, "No events match your filters. Try switching to Calendar view or clearing filters."));
      } else {
        nodes.push(el("div", { className: "dc-card-grid" }, visible.map((it) => renderEventCard(it))));
        if (s.items.length < s.total) {
          nodes.push(
            el("div", { className: "dc-load-more-wrap" }, [
              el(
                "button",
                {
                  type: "button",
                  className: "btn-secondary",
                  disabled: s.loading,
                  onclick: () => store.loadItems({ reset: false }),
                },
                s.loading ? "Loading…" : `Load more events (${s.total - s.items.length} remaining)`
              ),
            ])
          );
        }
      }
      mainEl.replaceChildren(...nodes);
      return;
    }

    // ---- CALENDAR VIEWS (Week / Month / Day — Menoo) ----
    const shiftRange = (dir) => {
      if (ev.view === "day") ev.anchorIso = addDaysIso(ev.anchorIso, dir);
      else if (ev.view === "week") ev.anchorIso = addDaysIso(ev.anchorIso, dir * 7);
      else ev.monthYm = shiftMonth(ev.monthYm, dir);
      loadEventsCalendar(false);
    };

    const rangeLabel =
      ev.view === "day"
        ? formatFullDay(ev.anchorIso)
        : ev.view === "week"
        ? `${formatShortDay(ev.anchorIso)} – ${formatShortDay(addDaysIso(ev.anchorIso, 6))}`
        : new Intl.DateTimeFormat("en-GB", { month: "long", year: "numeric", timeZone: "UTC" }).format(
            new Date(`${ev.monthYm}-01T12:00:00Z`)
          );

    nodes.push(
      el("div", { className: "dc-cal-nav-bar" }, [
        el("div", { className: "dc-cal-nav-left" }, [
          el("button", { type: "button", className: "dc-cal-step-btn", "aria-label": "Previous", onclick: () => shiftRange(-1) }, "‹"),
          el("h2", { className: "dc-cal-range-title" }, rangeLabel),
          el("button", { type: "button", className: "dc-cal-step-btn", "aria-label": "Next", onclick: () => shiftRange(1) }, "›"),
          el(
            "button",
            {
              type: "button",
              className: "dc-filter-pill",
              onclick: () => {
                ev.anchorIso = todayIso;
                ev.monthYm = todayIso.slice(0, 7);
                loadEventsCalendar(false);
              },
            },
            ev.view === "day" ? "Today" : ev.view === "week" ? "This week" : "This month"
          ),
        ]),
        ev.view === "day"
          ? el("input", {
              type: "date",
              className: "dc-select",
              value: ev.anchorIso,
              "aria-label": "Pick a date",
              onchange: (e) => {
                if (e.target.value) {
                  ev.anchorIso = e.target.value;
                  loadEventsCalendar(false);
                }
              },
            })
          : null,
      ].filter(Boolean))
    );

    if (ev.calLoading) {
      nodes.push(el("div", { className: "dc-empty-state" }, [el("p", {}, "Loading calendar events…")]));
      mainEl.replaceChildren(...nodes);
      return;
    }
    if (ev.calError) {
      nodes.push(el("div", { className: "dc-empty-state" }, [el("h3", {}, "Calendar error"), el("p", {}, ev.calError)]));
      mainEl.replaceChildren(...nodes);
      return;
    }

    const filtered = filterCalendarEvents(ev.calItems);
    const singleDayList = filtered.filter((it) => !isMultiDayOngoing(it));
    const ongoingList = dedupeSameDayEvents(filtered.filter((it) => isMultiDayOngoing(it)));

    // Collapsible Ongoing & Exhibitions strip (shows ALL items without truncating at 20)
    if (ongoingList.length) {
      const toggleBtn = el(
        "button",
        {
          type: "button",
          className: `dc-ongoing-toggle${ev.ongoingExpanded ? " active" : ""}`,
          "aria-expanded": ev.ongoingExpanded ? "true" : "false",
          onclick: () => {
            ev.ongoingExpanded = !ev.ongoingExpanded;
            renderMain();
          },
        },
        [
          el("span", {}, `Ongoing & Exhibitions (${ongoingList.length})`),
          el("span", { className: "dc-ongoing-chevron" }, ev.ongoingExpanded ? "Hide ▴" : "Show ▾"),
        ]
      );
      const ongoingWrap = el("section", { className: "dc-ongoing-bar" }, [toggleBtn]);
      if (ev.ongoingExpanded) {
        ongoingWrap.appendChild(
          el(
            "div",
            { className: "dc-ongoing-row" },
            ongoingList.map((it) => {
              const rangeStr = formatDateRange(it);
              const subDate = rangeStr === "Permanent" ? "Permanent" : it.event_end_date ? `Until ${formatShortDate(it.event_end_date.slice(0, 10))}` : "";
              return el(
                "article",
                { className: "dc-ongoing-card", ...cardA11y(() => modals.openItemDetail(it)), onclick: () => modals.openItemDetail(it) },
                [
                  makeImageEl(it.image_url, makeEventFallback(it), it.title, "dc-ongoing-thumb"),
                  el("div", { className: "dc-ongoing-meta" }, [
                    el("div", { className: "dc-ongoing-title" }, it.title),
                    el("div", { className: "dc-ongoing-sub" }, [subDate, formatCityShort(it)].filter(Boolean).join(" · ")),
                    el("span", { className: `dc-badge-price ${it.is_free === true ? "is-free" : ""}` }, formatEventPriceLabel(it)),
                  ]),
                ]
              );
            })
          )
        );
      }
      nodes.push(ongoingWrap);
    }

    if (ev.view === "week") {
      const cols = [];
      for (let i = 0; i < 7; i++) {
        const iso = addDaysIso(ev.anchorIso, i);
        const dayItems = eventsForDay(singleDayList, iso);
        const isToday = iso === todayIso;
        cols.push(
          el("section", { className: `dc-cal-day-col${isToday ? " is-today" : ""}` }, [
            el(
              "button",
              {
                type: "button",
                className: "dc-cal-day-head",
                title: "Open full day view",
                onclick: () => {
                  ev.view = "day";
                  ev.anchorIso = iso;
                  loadEventsCalendar(false);
                },
              },
              [
                el("div", {}, [
                  el("div", { className: "dc-cal-dow" }, isToday ? "Today" : formatDow(iso)),
                  el("div", { className: "dc-cal-date" }, formatShortDay(iso)),
                ]),
                el("span", { className: "dc-cal-count" }, String(dayItems.length)),
              ]
            ),
            el(
              "div",
              { className: "dc-cal-day-cards" },
              dayItems.length
                ? dayItems.map((it) => {
                    const isFree = it.is_free === true;
                    const hasFreeFood = Array.isArray(it.tags) && it.tags.includes("free-food");
                    const bilingual = Array.isArray(it._langs) && it._langs.length > 1 ? it._langs.join("/") : "";
                    return el("article", { className: "dc-cal-ev-card", ...cardA11y(() => modals.openItemDetail(it)), onclick: () => modals.openItemDetail(it) }, [
                      el("div", { className: "dc-cal-ev-media" }, [
                        makeImageEl(it.image_url, makeEventFallback(it), it.title, "dc-cal-ev-img"),
                        el("span", { className: `dc-badge-price ${isFree ? "is-free" : ""}` }, formatEventPriceLabel(it)),
                      ]),
                      el("div", { className: "dc-cal-ev-body" }, [
                        it.event_time || bilingual
                          ? el("div", { className: "dc-cal-ev-time" }, [it.event_time, bilingual].filter(Boolean).join(" · "))
                          : null,
                        el("div", { className: "dc-cal-ev-title" }, it.title),
                        el("div", { className: "dc-cal-ev-loc" }, formatLocation(it) || it.organization || "Helsinki"),
                        hasFreeFood ? el("span", { className: "dc-badge-perk" }, "Free food") : null,
                      ].filter(Boolean)),
                    ]);
                  })
                : [el("div", { className: "dc-cal-empty-day" }, "No events")]
            ),
          ])
        );
      }
      nodes.push(el("div", { className: "dc-cal-week-grid" }, cols));
    } else if (ev.view === "month") {
      const [y, m] = ev.monthYm.split("-").map(Number);
      const firstDate = new Date(Date.UTC(y, m - 1, 1));
      const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
      const startOffset = (firstDate.getUTCDay() + 6) % 7; // Mon=0
      const cells = [];
      for (let i = 0; i < startOffset; i++) {
        cells.push(el("div", { className: "dc-month-cell is-pad" }));
      }
      for (let d = 1; d <= daysInMonth; d++) {
        const iso = `${ev.monthYm}-${String(d).padStart(2, "0")}`;
        const dayItems = eventsForDay(singleDayList, iso);
        const isToday = iso === todayIso;
        const openDay = () => {
          ev.view = "day";
          ev.anchorIso = iso;
          loadEventsCalendar(false);
        };
        cells.push(
          el(
            "div",
            {
              className: `dc-month-cell${isToday ? " is-today" : ""}`,
              ...cardA11y(openDay),
              onclick: openDay,
            },
            [
              el("div", { className: "dc-month-day-num" }, [
                el("span", {}, String(d)),
                dayItems.length ? el("span", { className: "dc-month-day-count" }, String(dayItems.length)) : null,
              ].filter(Boolean)),
              el(
                "div",
                { className: "dc-month-pills" },
                [
                  ...dayItems.slice(0, 3).map((it) =>
                    el(
                      "button",
                      {
                        type: "button",
                        className: `dc-month-ev-pill${it.is_free === true ? " is-free" : ""}`,
                        onclick: (e) => {
                          e.stopPropagation();
                          modals.openItemDetail(it);
                        },
                      },
                      `${it.event_time ? `${it.event_time} ` : ""}${it.title}`
                    )
                  ),
                  dayItems.length > 3 ? el("span", { className: "dc-month-more" }, `+${dayItems.length - 3} more`) : null,
                ].filter(Boolean)
              ),
            ]
          )
        );
      }
      nodes.push(
        el("div", { className: "dc-month-grid-wrap" }, [
          el("div", { className: "dc-month-grid" }, [
            ...["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => el("div", { className: "dc-month-dow" }, d)),
            ...cells,
          ]),
        ])
      );
    } else {
      // Day view
      const dayItems = eventsForDay(singleDayList, ev.anchorIso);
      if (!dayItems.length) {
        nodes.push(el("div", { className: "dc-empty-state" }, [el("h3", {}, "No events scheduled for this day"), el("p", {}, "Try browsing the Week or Month calendar or adjusting your filters.")]));
      } else {
        nodes.push(el("div", { className: "dc-card-grid" }, dayItems.map((it) => renderEventCard(it))));
      }
    }

    mainEl.replaceChildren(...nodes);
  }

  /* ==================== TAB 3: DEALS (Alehaukka Scrollable Feed) ==================== */

  function getFilteredDeals() {
    const minP = dl.minPrice !== "" ? parseFloat(dl.minPrice) : null;
    const maxP = dl.maxPrice !== "" ? parseFloat(dl.maxPrice) : null;
    const muted = store.state.mutedSources;
    const dismissed = store.state.dismissedIds;

    return dl.items
      .filter(({ raw, pricing, productCat }) => {
        if (dismissed.has(raw.id)) return false;
        if (muted.has(raw.source_slug) || (raw.organization && muted.has(raw.organization))) return false;
        if (dl.cat !== "All" && productCat !== dl.cat) return false;
        if (dl.priceCap === "250plus") {
          if (pricing.salePrice === null || pricing.salePrice < 250) return false;
        } else if (typeof dl.priceCap === "number") {
          if (pricing.salePrice === null || pricing.salePrice > dl.priceCap) return false;
        }
        if (minP !== null && Number.isFinite(minP) && (pricing.salePrice === null || pricing.salePrice < minP)) return false;
        if (maxP !== null && Number.isFinite(maxP) && (pricing.salePrice === null || pricing.salePrice > maxP)) return false;
        if (dl.drop === "verified" && !pricing.hasComparison) return false;
        if (dl.drop === "15" && (pricing.discountPct === null || pricing.discountPct < 15)) return false;
        if (dl.drop === "40" && (pricing.discountPct === null || pricing.discountPct < 40)) return false;
        return true;
      })
      .sort((a, b) => {
        if (dl.sort === "pct_desc") {
          return (b.pricing.discountPct ?? -1) - (a.pricing.discountPct ?? -1) || (b.pricing.savingsEur ?? -1) - (a.pricing.savingsEur ?? -1);
        }
        if (dl.sort === "savings_desc") {
          return (b.pricing.savingsEur ?? -1) - (a.pricing.savingsEur ?? -1) || (b.pricing.discountPct ?? -1) - (a.pricing.discountPct ?? -1);
        }
        if (dl.sort === "price_asc") return compareNullableNum(a.pricing.salePrice, b.pricing.salePrice, false);
        if (dl.sort === "price_desc") return compareNullableNum(a.pricing.salePrice, b.pricing.salePrice, true);
        return (b.raw.id || 0) - (a.raw.id || 0);
      });
  }

  function renderDealsTab() {
    const nodes = [];
    const crossBanner = buildCrossSearchBanner();
    if (crossBanner) nodes.push(crossBanner);

    const catCounts = { All: dl.items.length };
    for (const d of dl.items) catCounts[d.productCat] = (catCounts[d.productCat] || 0) + 1;

    nodes.push(
      el(
        "div",
        { className: "dc-vibe-strip", role: "group", "aria-label": "Deal categories" },
        DEAL_CATS.map((c) =>
          el(
            "button",
            {
              type: "button",
              className: `dc-filter-pill${dl.cat === c ? " active" : ""}`,
              onclick: () => {
                dl.cat = c;
                renderMain();
              },
            },
            [c, el("span", { className: "dc-pill-count" }, String(catCounts[c] || 0))]
          )
        )
      )
    );

    const minInp = el("input", {
      type: "number",
      className: "dc-num-input",
      placeholder: "Min €",
      value: dl.minPrice,
      min: "0",
      "aria-label": "Minimum price",
      onchange: (e) => {
        dl.minPrice = e.target.value;
        dl.priceCap = null;
        renderMain();
      },
    });
    const maxInp = el("input", {
      type: "number",
      className: "dc-num-input",
      placeholder: "Max €",
      value: dl.maxPrice,
      min: "0",
      "aria-label": "Maximum price",
      onchange: (e) => {
        dl.maxPrice = e.target.value;
        dl.priceCap = null;
        renderMain();
      },
    });

    nodes.push(
      el("div", { className: "dc-toolbar" }, [
        el("div", { className: "dc-toolbar-group" }, [
          ...[
            [null, "Any price"],
            [10, "< €10"],
            [50, "< €50"],
            [250, "< €250"],
            ["250plus", "€250+"],
          ].map(([val, lbl]) =>
            el(
              "button",
              {
                type: "button",
                className: `dc-filter-pill${dl.priceCap === val ? " active" : ""}`,
                onclick: () => {
                  dl.priceCap = val;
                  dl.minPrice = "";
                  dl.maxPrice = "";
                  renderMain();
                },
              },
              lbl
            )
          ),
          minInp,
          maxInp,
        ]),
        el("div", { className: "dc-toolbar-group" }, [
          el(
            "select",
            {
              className: "dc-select",
              "aria-label": "Filter by discount",
              onchange: (e) => {
                dl.drop = e.target.value;
                renderMain();
              },
            },
            [
              el("option", { value: "all", selected: dl.drop === "all" }, "All deals"),
              el("option", { value: "verified", selected: dl.drop === "verified" }, "Verified price drop"),
              el("option", { value: "15", selected: dl.drop === "15" }, "15%+ off"),
              el("option", { value: "40", selected: dl.drop === "40" }, "40%+ off"),
            ]
          ),
          el(
            "select",
            {
              className: "dc-select",
              "aria-label": "Sort deals",
              onchange: (e) => {
                dl.sort = e.target.value;
                renderMain();
              },
            },
            [
              el("option", { value: "pct_desc", selected: dl.sort === "pct_desc" }, "Sort: Biggest % off"),
              el("option", { value: "savings_desc", selected: dl.sort === "savings_desc" }, "Sort: Biggest € saved"),
              el("option", { value: "price_asc", selected: dl.sort === "price_asc" }, "Sort: Lowest price"),
              el("option", { value: "price_desc", selected: dl.sort === "price_desc" }, "Sort: Highest price"),
              el("option", { value: "newest", selected: dl.sort === "newest" }, "Sort: Newest"),
            ]
          ),
        ]),
      ])
    );

    const list = getFilteredDeals();
    if (!dl.loading && !dl.error) {
      nodes.push(el("div", { className: "dc-status-line" }, `${list.length} active deals`));
    }

    if (dl.loading) {
      nodes.push(el("div", { className: "dc-skeleton-grid" }, Array.from({ length: 8 }, () => el("div", { className: "dc-skeleton-card" }))));
    } else if (dl.error) {
      nodes.push(el("div", { className: "dc-empty-state" }, [el("h3", {}, "Couldn't load deals"), el("p", {}, dl.error)]));
    } else if (!list.length) {
      nodes.push(buildZeroResultCard(store.state.q, "No deals match these price or category filters."));
    } else {
      nodes.push(
        el(
          "div",
          { className: "dc-deals-grid" },
          list.map(({ raw, pricing, productCat }) => renderDealCard(raw, pricing, productCat))
        )
      );
    }

    mainEl.replaceChildren(...nodes);
  }

  /* ==================== TAB 4: JOBS (Duunio Compact List — Server-Filtered Across All Roles) ==================== */

  function getFilteredJobs() {
    const muted = store.state.mutedSources;
    const dismissed = store.state.dismissedIds;
    return jb.items.filter((it) => {
      if (dismissed.has(it.id)) return false;
      if (muted.has(it.source_slug) || (it.organization && muted.has(it.organization))) return false;
      return true;
    });
  }

  function renderJobsTab() {
    const s = store.state;
    const nodes = [];
    const crossBanner = buildCrossSearchBanner();
    if (crossBanner) nodes.push(crossBanner);

    nodes.push(
      el("div", { className: "dc-toolbar" }, [
        el("div", { className: "dc-toolbar-group" }, [
          el(
            "select",
            {
              className: "dc-select",
              "aria-label": "Filter jobs by area",
              onchange: (e) => {
                store.setFilters({ city: e.target.value }, { reload: false });
                loadJobsData(true);
              },
            },
            ["", "Helsinki", "Espoo", "Vantaa", "Online"].map((c) => el("option", { value: c, selected: s.city === c }, c || "All areas"))
          ),
          el(
            "button",
            {
              type: "button",
              className: `dc-filter-pill${s.isRemote ? " active" : ""}`,
              onclick: () => {
                store.setFilters({ isRemote: !s.isRemote }, { reload: false });
                loadJobsData(true);
              },
            },
            "Remote only"
          ),
          el(
            "select",
            {
              className: "dc-select",
              "aria-label": "Filter jobs by language",
              onchange: (e) => {
                store.setFilters({ lang: e.target.value }, { reload: false });
                loadJobsData(true);
              },
            },
            [
              el("option", { value: "", selected: s.lang === "" }, "All languages"),
              el("option", { value: "en", selected: s.lang === "en" }, "English"),
              el("option", { value: "fi", selected: s.lang === "fi" }, "Finnish"),
              el("option", { value: "sv", selected: s.lang === "sv" }, "Swedish"),
            ]
          ),
          s.timeframe === "week"
            ? el(
                "button",
                {
                  type: "button",
                  className: "dc-filter-pill active",
                  title: "Clear deadline filter",
                  onclick: () => {
                    store.setFilters({ timeframe: "" }, { reload: false });
                    loadJobsData(true);
                  },
                },
                "Deadlines this week ×"
              )
            : null,
        ].filter(Boolean)),
        el(
          "select",
          {
            className: "dc-select",
            "aria-label": "Sort jobs",
            onchange: (e) => {
              store.setFilters({ sort: e.target.value }, { reload: false });
              loadJobsData(true);
            },
          },
          [
            el("option", { value: "", selected: !s.sort }, "Sort: Smart"),
            el("option", { value: "deadline", selected: s.sort === "deadline" }, "Sort: Deadline soonest"),
            el("option", { value: "newest", selected: s.sort === "newest" }, "Sort: Newest"),
            el("option", { value: "company", selected: s.sort === "company" }, "Sort: Company A–Z"),
            el("option", { value: "location", selected: s.sort === "location" }, "Sort: Location A–Z"),
          ]
        ),
      ])
    );

    const list = getFilteredJobs();
    if (!jb.loading && !jb.error) {
      nodes.push(
        el(
          "div",
          { className: "dc-status-line" },
          jb.total > list.length
            ? `Showing ${list.length} of ${jb.total} open roles`
            : `${jb.total || list.length} open roles`
        )
      );
    }

    if (jb.loading) {
      nodes.push(
        el(
          "div",
          { className: "dc-job-list" },
          Array.from({ length: 8 }, () => el("div", { className: "dc-skeleton-row" }))
        )
      );
    } else if (jb.error) {
      nodes.push(el("div", { className: "dc-empty-state" }, [el("h3", {}, "Couldn't load jobs"), el("p", {}, jb.error)]));
    } else if (!list.length) {
      nodes.push(buildZeroResultCard(store.state.q, "No open roles match these filters."));
    } else {
      nodes.push(el("div", { className: "dc-job-list" }, list.map((j) => renderJobRow(j))));
      if (jb.items.length < jb.total) {
        nodes.push(
          el("div", { className: "dc-load-more-wrap" }, [
            el(
              "button",
              {
                type: "button",
                className: "btn-secondary",
                disabled: jb.loadingMore,
                onclick: loadMoreJobs,
              },
              jb.loadingMore ? "Loading more roles…" : `Load more roles (${jb.total - jb.items.length} remaining)`
            ),
          ])
        );
      }
    }

    mainEl.replaceChildren(...nodes);
  }

  /* ==================== TAB 5: OPPORTUNITIES ==================== */

  function renderOpportunitiesTab() {
    const s = store.state;
    const nodes = [];
    const crossBanner = buildCrossSearchBanner();
    if (crossBanner) nodes.push(crossBanner);

    nodes.push(
      el("div", { className: "dc-toolbar" }, [
        el("div", { className: "dc-toolbar-group" }, [
          el(
            "select",
            {
              className: "dc-select",
              "aria-label": "Filter opportunities by area",
              onchange: (e) => store.setFilters({ city: e.target.value }),
            },
            CITIES.map(([v, l]) => el("option", { value: v, selected: s.city === v }, l))
          ),
          el(
            "button",
            {
              type: "button",
              className: `dc-filter-pill${s.isRemote ? " active" : ""}`,
              onclick: () => store.setFilters({ isRemote: !s.isRemote }),
            },
            "Remote"
          ),
          el(
            "button",
            {
              type: "button",
              className: `dc-filter-pill${s.freeOnly ? " active" : ""}`,
              onclick: () => store.setFilters({ freeOnly: !s.freeOnly }),
            },
            "Free entry"
          ),
        ]),
        el(
          "select",
          {
            className: "dc-select",
            "aria-label": "Sort opportunities",
            onchange: (e) => store.setFilters({ sort: e.target.value }),
          },
          [
            ["", "Sort: Smart"],
            ["date", "Sort: Deadline soonest"],
            ["newest", "Sort: Newest"],
          ].map(([v, l]) => el("option", { value: v, selected: s.sort === v }, l))
        ),
      ])
    );

    const visible = store.getVisibleItems();
    if (s.loading && !visible.length) {
      nodes.push(el("div", { className: "dc-skeleton-grid" }, Array.from({ length: 6 }, () => el("div", { className: "dc-skeleton-card" }))));
    } else if (s.error) {
      nodes.push(el("div", { className: "dc-empty-state" }, [el("h3", {}, "Couldn't load opportunities"), el("p", {}, s.error)]));
    } else if (!visible.length) {
      nodes.push(buildZeroResultCard(s.q, "No opportunities match your filters."));
    } else {
      nodes.push(el("div", { className: "dc-card-grid" }, visible.map((it) => renderOpportunityCard(it))));
      if (s.items.length < s.total) {
        nodes.push(
          el("div", { className: "dc-load-more-wrap" }, [
            el(
              "button",
              {
                type: "button",
                className: "btn-secondary",
                disabled: s.loading,
                onclick: () => store.loadItems({ reset: false }),
              },
              s.loading ? "Loading…" : `Load more (${s.total - s.items.length} remaining)`
            ),
          ])
        );
      }
    }

    mainEl.replaceChildren(...nodes);
  }

  /* ==================== TAB 6: NEWS (Tuore Deduplicated Wire) ==================== */

  function renderNewsTab() {
    const nodes = [];
    const crossBanner = buildCrossSearchBanner();
    if (crossBanner) nodes.push(crossBanner);

    const muted = store.state.mutedSources;
    const dismissed = store.state.dismissedIds;
    const visibleAll = nw.items.filter(
      (a) => !dismissed.has(a.raw.id) && !muted.has(a.raw.source_slug) && !muted.has(a.outlet)
    );

    const sources = ["All", ...new Set(visibleAll.map((a) => a.outlet))].sort((a, b) =>
      a === "All" ? -1 : b === "All" ? 1 : a.localeCompare(b)
    );
    const topics = [
      "",
      ...new Set(visibleAll.flatMap((a) => (a.raw.tags || []).filter((t) => !NEWS_EXCLUDED_TOPICS.has(t)))),
    ].sort();

    const filtered = visibleAll.filter((a) => {
      if (nw.source !== "All" && a.outlet !== nw.source) return false;
      if (nw.lang && (a.raw.language || "").toLowerCase() !== nw.lang) return false;
      if (nw.topic && !(a.raw.tags || []).includes(nw.topic)) return false;
      return true;
    });

    const newestBase = filtered.slice().sort((a, b) => b.pubMs - a.pubMs || b.raw.id - a.raw.id);
    const clusters = nw.dedup ? clusterStories(newestBase) : newestBase.map((entry) => ({ primary: entry, related: [] }));
    const mergedCount = filtered.length - clusters.length;

    clusters.sort((a, b) => {
      if (nw.sort === "oldest") return a.primary.pubMs - b.primary.pubMs || a.primary.raw.id - b.primary.raw.id;
      if (nw.sort === "source") return a.primary.outlet.localeCompare(b.primary.outlet) || b.primary.pubMs - a.primary.pubMs;
      if (nw.sort === "headline") return a.primary.headline.localeCompare(b.primary.headline);
      return b.primary.pubMs - a.primary.pubMs || b.primary.raw.id - a.primary.raw.id;
    });

    if (sources.length > 1) {
      nodes.push(
        el(
          "div",
          { className: "dc-vibe-strip" },
          sources.slice(0, 12).map((src) =>
            el(
              "button",
              {
                type: "button",
                className: `dc-filter-pill${nw.source === src ? " active" : ""}`,
                onclick: () => {
                  nw.source = src;
                  renderMain();
                },
              },
              src === "All" ? "All sources" : src
            )
          )
        )
      );
    }

    const dedupChk = el("input", {
      type: "checkbox",
      checked: nw.dedup,
      onchange: () => {
        nw.dedup = dedupChk.checked;
        renderMain();
      },
    });

    nodes.push(
      el("div", { className: "dc-toolbar" }, [
        el("div", { className: "dc-toolbar-group" }, [
          el(
            "select",
            {
              className: "dc-select",
              "aria-label": "Filter news by language",
              onchange: (e) => {
                nw.lang = e.target.value;
                renderMain();
              },
            },
            [
              el("option", { value: "", selected: nw.lang === "" }, "All languages"),
              el("option", { value: "fi", selected: nw.lang === "fi" }, "Finnish"),
              el("option", { value: "en", selected: nw.lang === "en" }, "English"),
            ]
          ),
          topics.length > 1
            ? el(
                "select",
                {
                  className: "dc-select",
                  "aria-label": "Filter news by topic",
                  onchange: (e) => {
                    nw.topic = e.target.value;
                    renderMain();
                  },
                },
                topics.map((t) => el("option", { value: t, selected: nw.topic === t }, t ? t.replace(/-/g, " ") : "All topics"))
              )
            : null,
          el("label", { className: "dc-check-label" }, [dedupChk, "Deduplicate stories"]),
        ].filter(Boolean)),
        el(
          "select",
          {
            className: "dc-select",
            "aria-label": "Sort news",
            onchange: (e) => {
              nw.sort = e.target.value;
              renderMain();
            },
          },
          [
            el("option", { value: "newest", selected: nw.sort === "newest" }, "Sort: Newest first"),
            el("option", { value: "oldest", selected: nw.sort === "oldest" }, "Sort: Oldest first"),
            el("option", { value: "source", selected: nw.sort === "source" }, "Sort: Source A–Z"),
            el("option", { value: "headline", selected: nw.sort === "headline" }, "Sort: Headline A–Z"),
          ]
        ),
      ])
    );

    if (!nw.loading && !nw.error) {
      nodes.push(
        el(
          "div",
          { className: "dc-status-line" },
          `${clusters.length} stories${nw.dedup && mergedCount > 0 ? ` · ${mergedCount} grouped` : ""}`
        )
      );
    }

    if (nw.loading) {
      nodes.push(
        el(
          "div",
          { className: "dc-news-wire" },
          Array.from({ length: 8 }, () => el("div", { className: "dc-skeleton-row" }))
        )
      );
    } else if (nw.error) {
      nodes.push(el("div", { className: "dc-empty-state" }, [el("h3", {}, "Couldn't load news"), el("p", {}, nw.error)]));
    } else if (!clusters.length) {
      nodes.push(buildZeroResultCard(store.state.q, "No news stories match these filters."));
    } else {
      nodes.push(
        el(
          "div",
          { className: "dc-news-wire" },
          clusters.map(({ primary, related }) => {
            const ext = safeExternalUrl(primary.raw.action_link);
            const isSaved = store.state.savedIds.has(primary.raw.id);
            const isOpen = nw.expandedIds.has(primary.raw.id);
            const outlets = [...new Set([primary.outlet, ...related.map((r) => r.outlet)])];
            const outletSummary = outlets.length <= 3 ? outlets.join(", ") : `${outlets.slice(0, 3).join(", ")} +${outlets.length - 3}`;

            return el("article", { className: "dc-news-row" }, [
              el("div", { className: "dc-news-time" }, [
                el("span", { className: "dc-news-clock" }, formatHelsinkiTime(primary.pubMs)),
                el("span", { className: "dc-news-age" }, formatRelativeAge(primary.pubMs)),
              ]),
              el("div", { className: "dc-news-main" }, [
                el("div", { className: "dc-news-meta" }, [
                  el("span", { className: "dc-news-outlet" }, primary.outlet),
                  primary.section ? el("span", { className: "dc-tag-mini" }, primary.section) : null,
                  primary.raw.language ? el("span", { className: "dc-news-lang" }, primary.raw.language.toUpperCase()) : null,
                  primary.raw.ai_enriched
                    ? el("span", { className: "ai-pill", title: "Summary assisted by AI (EU AI Act Art. 50)" }, "AI")
                    : null,
                  related.length
                    ? el(
                        "button",
                        {
                          type: "button",
                          className: "dc-cluster-btn",
                          onclick: () => {
                            if (nw.expandedIds.has(primary.raw.id)) nw.expandedIds.delete(primary.raw.id);
                            else nw.expandedIds.add(primary.raw.id);
                            renderMain();
                          },
                        },
                        isOpen ? `Hide ${related.length + 1} sources` : `${related.length + 1} sources · ${outletSummary}`
                      )
                    : null,
                ].filter(Boolean)),
                ext
                  ? el(
                      "a",
                      {
                        href: ext,
                        target: "_blank",
                        rel: "noopener noreferrer",
                        className: "dc-news-headline",
                        onclick: () => store.markClickOut(primary.raw),
                      },
                      primary.headline
                    )
                  : el("button", { type: "button", className: "dc-news-headline", onclick: () => modals.openItemDetail(primary.raw) }, primary.headline),
                related.length && isOpen
                  ? el(
                      "div",
                      { className: "dc-related-list" },
                      related.map((rel) => {
                        const relExt = safeExternalUrl(rel.raw.action_link);
                        return relExt
                          ? el("a", { href: relExt, target: "_blank", rel: "noopener noreferrer", className: "dc-related-link" }, `${rel.outlet}: ${rel.headline} ↗`)
                          : el("span", { className: "dc-related-link" }, `${rel.outlet}: ${rel.headline}`);
                      })
                    )
                  : null,
              ].filter(Boolean)),
              el("div", { className: "dc-news-actions" }, [
                el("button", { type: "button", className: "dc-text-pill-btn", onclick: () => modals.openItemDetail(primary.raw) }, "Summary"),
                el(
                  "button",
                  {
                    type: "button",
                    className: `dc-mini-icon-btn${isSaved ? " is-saved" : ""}`,
                    title: isSaved ? "Remove bookmark" : "Save story",
                    "aria-label": isSaved ? "Remove bookmark" : "Save story",
                    onclick: () => store.toggleSave(primary.raw),
                  },
                  svgIcon(ICONS.bookmark, 15)
                ),
                el(
                  "button",
                  {
                    type: "button",
                    className: "dc-mini-icon-btn",
                    title: "Share story",
                    "aria-label": "Share story",
                    onclick: () => modals.shareItem(primary.raw),
                  },
                  svgIcon(ICONS.share, 15)
                ),
              ]),
            ]);
          })
        )
      );

      if (nw.items.length < nw.total) {
        nodes.push(
          el("div", { className: "dc-load-more-wrap" }, [
            el(
              "button",
              {
                type: "button",
                className: "btn-secondary",
                disabled: nw.loadingMore,
                onclick: loadMoreNews,
              },
              nw.loadingMore ? "Loading older stories…" : `Load older stories (${nw.total - nw.items.length} remaining)`
            ),
          ])
        );
      }
    }

    mainEl.replaceChildren(...nodes);
  }

  /* ==================== TAB 7: SAVED ==================== */

  function renderSavedTab() {
    const s = store.state;
    const nodes = [];

    if (!s.session) {
      nodes.push(
        el("div", { className: "dc-empty-state" }, [
          el("h3", {}, "Sign in to view your saved items"),
          el("p", {}, "Bookmark events, deals, jobs, opportunities, and news across devices."),
          el("div", { className: "dc-empty-actions" }, [
            el("button", { type: "button", className: "btn-primary", onclick: () => modals.openAuthModal("Sign in to sync your saved bookmarks.") }, "Sign in"),
          ]),
        ])
      );
      mainEl.replaceChildren(...nodes);
      return;
    }

    const allSaved = s.items || [];
    nodes.push(
      el(
        "div",
        { className: "dc-vibe-strip" },
        ["ALL", ...CATEGORY_ORDER].map((c) => {
          const count = c === "ALL" ? allSaved.length : allSaved.filter((it) => it.category === c).length;
          return el(
            "button",
            {
              type: "button",
              className: `dc-filter-pill${savedCatFilter === c ? " active" : ""}`,
              onclick: () => {
                savedCatFilter = c;
                renderMain();
              },
            },
            [c === "ALL" ? "All saved" : CATEGORY_LABELS[c], el("span", { className: "dc-pill-count" }, String(count))]
          );
        })
      )
    );

    const shown = savedCatFilter === "ALL" ? allSaved : allSaved.filter((it) => it.category === savedCatFilter);
    if (s.loading) {
      nodes.push(el("div", { className: "dc-skeleton-grid" }, Array.from({ length: 4 }, () => el("div", { className: "dc-skeleton-card" }))));
    } else if (!shown.length) {
      nodes.push(
        el("div", { className: "dc-empty-state" }, [
          el("h3", {}, allSaved.length ? "Nothing saved in this category" : "No saved items yet"),
          el("p", {}, "Click the bookmark icon on any event, deal, job, opportunity, or story to save it here."),
        ])
      );
    } else {
      nodes.push(el("div", { className: "dc-card-grid" }, shown.map((it) => renderMixedCard(it))));
    }

    mainEl.replaceChildren(...nodes);
  }

  /* ==================== DISPATCH RENDER ==================== */

  function renderMain() {
    if (destroyed) return;
    const tab = store.state.tab;
    if (tab === "EVENT") renderEventsTab();
    else if (tab === "DEAL") renderDealsTab();
    else if (tab === "JOB") renderJobsTab();
    else if (tab === "OPPORTUNITY") renderOpportunitiesTab();
    else if (tab === "NEWS") renderNewsTab();
    else if (tab === "SAVED") renderSavedTab();
    else renderForYouTab();
  }

  const unsub = store.subscribe((_s, reason) => {
    if (destroyed) return;
    const qVal = store.state.q || "";
    if (searchInput.value !== qVal && document.activeElement !== searchInput) {
      searchInput.value = qVal;
    }
    if (heroSearchInput.value !== qVal && document.activeElement !== heroSearchInput) {
      heroSearchInput.value = qVal;
    }
    if (reason === "reset" || reason === "tab") {
      resetLocalTabFilters();
    }
    if (reason === "auth") {
      dl.loaded = false;
      jb.loaded = false;
      nw.loaded = false;
      ev.calKey = "";
      ensureActiveTabData(true);
    } else if (reason === "route") {
      ensureActiveTabData(false);
    }
    renderHeader();
    renderMain();
  });

  renderHeader();
  ensureActiveTabData(false);
  renderMain();

  return function unmount() {
    destroyed = true;
    window.clearTimeout(searchDebounce);
    if (scrollRaf) window.cancelAnimationFrame(scrollRaf);
    window.removeEventListener("scroll", onWindowScroll);
    window.removeEventListener("resize", onWindowScroll);
    document.removeEventListener("keydown", onKeyDown);
    document.body.classList.remove("dc-sheet-open");
    unsub();
  };
}
