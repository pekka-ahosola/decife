// Spin-Off 3: Alehaukka — Deals & Price-Drop Finder (DEAL only)
// Independent brand shell with "Powered by Decife" footer.

import { listItems } from "../api.js";
import { el, formatShortDate, renderLogoImg, safeExternalUrl } from "../core/format.js";
import { applyThemeAndWallpaper } from "../core/state.js";

const PRODUCT_CATS = [
  "All",
  "Tech & PC",
  "Audio & TV",
  "Gaming",
  "Food & Drinks",
  "Home & Everyday",
  "Other",
];

function xmlEsc(s) {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function makeDealFallback(item) {
  const title = xmlEsc(String(item.title || "Deal").slice(0, 26));
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300"><rect width="400" height="300" fill="#F3F4F6"/><rect x="130" y="68" width="140" height="100" rx="14" fill="#FFE4E6" stroke="#E11D48" stroke-width="3"/><text x="200" y="130" text-anchor="middle" font-family="DM Sans,sans-serif" font-size="32" font-weight="800" fill="#E11D48">%</text><text x="200" y="218" text-anchor="middle" font-family="DM Sans,sans-serif" font-size="16" font-weight="700" fill="#374151">${title}</text></svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

function parseEuro(numStr) {
  if (!numStr) return null;
  // Strip normal & non-breaking spaces used for thousands separators in Finland
  const clean = String(numStr).replace(/[\s\u00a0]/g, "").replace(",", ".");
  const val = parseFloat(clean);
  return Number.isFinite(val) && val > 0 ? val : null;
}

function formatEur(val) {
  if (typeof val !== "number" || !Number.isFinite(val)) return "";
  const fixed = val % 1 === 0 ? val.toFixed(0) : val.toFixed(2).replace(".", ",");
  return `€${fixed}`;
}

export function parseDealPricing(item) {
  const priceStr = String(item.price_or_salary || "").trim();
  const textBlob = `${priceStr} ${item.title || ""} ${item.summary_en || item.summary || ""}`;

  let salePrice = null;
  let regularPrice = null;
  let discountPct = null;

  // Pattern 1: "229,00 € (was 599,00 €) -62 %" or "1 229,00 € (was 1 351,41 €) -9 %"
  const wasMatch = priceStr.match(/^\s*([\d\s\u00a0]+(?:[.,]\d{1,2})?)\s*€?\s*\(was\s*([\d\s\u00a0]+(?:[.,]\d{1,2})?)\s*€?\)/i);
  if (wasMatch) {
    salePrice = parseEuro(wasMatch[1]);
    regularPrice = parseEuro(wasMatch[2]);
  } else {
    const titleEuro = String(item.title || "").match(/(?<![\d.,])(\d{1,4}(?:[.,]\d{1,2})?)\s*€/);
    if (priceStr) {
      const firstEuro = priceStr.match(/([\d\s\u00a0]+(?:[.,]\d{1,2})?)\s*€?/);
      if (firstEuro) salePrice = parseEuro(firstEuro[1]);
    }
    if (titleEuro) {
      const tVal = parseEuro(titleEuro[1]);
      if (tVal !== null && (salePrice === null || (salePrice > tVal && String(Math.round(salePrice)).endsWith(String(Math.round(tVal)))))) {
        salePrice = tVal;
      }
    }
  }

  // Discount % from price string first, else title/summary
  const pctMatch = priceStr.match(/-\s*(\d{1,2})\s*%/) || textBlob.match(/(?:^|[\s(])-\s*(\d{1,2})\s*%/);
  if (pctMatch) {
    const pct = parseInt(pctMatch[1], 10);
    if (pct >= 1 && pct <= 99) discountPct = pct;
  }

  // Calculate missing piece when possible
  if (salePrice !== null && regularPrice !== null && regularPrice > salePrice) {
    if (discountPct === null) {
      discountPct = Math.round(((regularPrice - salePrice) / regularPrice) * 100);
    }
  } else if (salePrice !== null && discountPct !== null && discountPct < 99 && regularPrice === null) {
    regularPrice = Math.round((salePrice / (1 - discountPct / 100)) * 100) / 100;
  }

  const savingsEur =
    salePrice !== null && regularPrice !== null && regularPrice > salePrice
      ? Math.round((regularPrice - salePrice) * 100) / 100
      : null;

  const hasComparison = regularPrice !== null || discountPct !== null;
  return { salePrice, regularPrice, discountPct, savingsEur, hasComparison };
}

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
  if (/\b(steam|epic\s*games|ps5|ps4|xbox|nintendo|switch|game|peli|dlc|controller|ohjain|gamepad|vr|crimson|spyro|it\s*takes\s*two|ubisoft|ea\s*sports|cyberpunk|rpg|sunset\s*edition|remastered)\b/.test(hay)) return "Gaming";
  if (/\b(airpods|headphone|earbud|kuuloke|jbl|bose|sennheiser|sony\s*(?:wh|wf)|tv|televisio|monitor|näyttö|speaker|kaiutin|oled|qled|hisense|lg\s*45|soundbar|microphone|mikrofoni|dac|amplifier|vahvistin)\b/.test(hay)) return "Audio & TV";
  if (/\b(coffee|kahvi|juhla|cola|pepsi|sprite|fanta|dr\s*pepper|juoma|drink|energy|monster|red\s*bull|candy|makeis|food|ruoka|protein|proteiini|s-market|k-market|k-citymarket|k-supermarket|prisma|lidl|chocolate|suklaa|tölkki|6-pack|karkki)\b/.test(hay)) return "Food & Drinks";
  if (/\b(laptop|kannettava|lenovo|thinkpad|macbook|gpu|rtx|radeon|ssd|nvme|ram|memory|muisti|ddr4|ddr5|g\.skill|kingston|crucial|corsair|seasonic|psu|virtalähde|motherboard|emolevy|asus|msi|gigabyte|asrock|cpu|ryzen|intel|mouse|hiiri|keyboard|näppäimistö|logitech|razer|steelseries|turtle\s*beach|reolink|camera|kamera|router|reititin|wifi|mesh|nas|galaxy|iphone|pixel|oneplus|phone|puhelin|tablet|ipad|watch\d*|älykello|power\s*bank|varavirtalähde|lataus|wallbox|klevv|usb|thunderbolt|dock|software|lifetime|vpn|windows|linux|macos|pc|tulostin|printer)\b/.test(hay)) return "Tech & PC";
  if (/\b(shaver|partakone|remington|philips|braun|lamp|valo|chair|tuoli|desk|pöytä|vacuum|imuri|roborock|dyson|clean|pesu|autopesu|wash|tokmanni|motonet|ikea|home|koti|kitchen|keittiö|airfryer|kahvinkeitin|espresso|mattress|patja|reppu|backpack|vaate|takki|kengät|shoes)\b/.test(hay)) return "Home & Everyday";
  return "Other";
}

export function mount(rootEl, store, modals) {
  let destroyed = false;
  let loading = true;
  let errorMsg = "";
  let deals = [];

  let queryText = "";
  let catFilter = "All";
  let priceCap = null; // null | 10 | 50 | 250 | '250plus'
  let minPrice = "";
  let maxPrice = "";
  let dropFilter = "all"; // all | verified | 15 | 40
  let sortBy = "pct_desc"; // pct_desc | savings_desc | price_asc | price_desc | newest

  const mainEl = el("main", { className: "al-container" });
  const searchInp = el("input", {
    type: "search",
    className: "al-search",
    placeholder: "Search product, brand, or store…",
    "aria-label": "Search deals",
  });
  const themeBtn = el("button", {
    type: "button",
    className: "al-btn",
    onclick: () => {
      const next = store.state.profile.theme === "light" ? "dark" : "light";
      applyThemeAndWallpaper(next, store.state.profile.wallpaper_theme);
      store.saveProfilePrefs({ theme: next });
      renderHeader();
    },
  });
  const authBtn = el("button", {
    type: "button",
    className: "al-btn",
    onclick: () =>
      store.state.session
        ? modals.openSettingsModal("Personal")
        : modals.openAuthModal("Sign in to save deals."),
  });

  const headerEl = el("header", { className: "al-header" }, [
    el("div", { className: "al-container al-header-inner" }, [
      el("div", { className: "al-brand-wrap" }, [
        el("span", { className: "al-brand" }, "alehaukka"),
        el("span", { className: "al-tagline" }, "Verified Deals & Price Drops · Finland"),
      ]),
      el("div", { className: "al-header-right" }, [searchInp, themeBtn, authBtn]),
    ]),
  ]);

  const footerEl = el("footer", { className: "spinoff-footer", "aria-label": "Powered by Decife" }, [
    el("span", {}, "Powered by"),
    ...renderLogoImg("ale-powered-logo", 84, 19),
  ]);

  const shell = el("div", { className: "al-shell" }, [headerEl, mainEl, footerEl]);
  rootEl.replaceChildren(shell);

  searchInp.addEventListener("input", (e) => {
    queryText = e.target.value;
    renderContent();
  });

  function renderHeader() {
    themeBtn.textContent = store.state.profile.theme === "light" ? "Dark" : "Light";
    authBtn.textContent = store.state.session ? "Account" : "Sign in";
  }

  async function loadDeals() {
    loading = true;
    errorMsg = "";
    renderContent();
    try {
      const res = await listItems({ category: "DEAL", limit: 100 }, store.token());
      if (destroyed) return;
      deals = (res.items || []).map((raw) => ({
        raw,
        pricing: parseDealPricing(raw),
        productCat: classifyProduct(raw),
      }));
    } catch (err) {
      if (destroyed) return;
      errorMsg = err.message || "Could not load deals.";
      deals = [];
    } finally {
      if (!destroyed) {
        loading = false;
        renderContent();
      }
    }
  }

  function filteredDeals() {
    const q = queryText.trim().toLowerCase();
    const minP = minPrice !== "" ? parseFloat(minPrice) : null;
    const maxP = maxPrice !== "" ? parseFloat(maxPrice) : null;
    const muted = store.state.mutedSources;
    const dismissed = store.state.dismissedIds;

    return deals
      .filter(({ raw, pricing, productCat }) => {
        if (dismissed.has(raw.id)) return false;
        if (muted.has(raw.source_slug) || (raw.organization && muted.has(raw.organization))) return false;
        if (catFilter !== "All" && productCat !== catFilter) return false;

        if (priceCap === "250plus") {
          if (pricing.salePrice === null || pricing.salePrice < 250) return false;
        } else if (typeof priceCap === "number") {
          if (pricing.salePrice === null || pricing.salePrice > priceCap) return false;
        }

        if (minP !== null && Number.isFinite(minP) && (pricing.salePrice === null || pricing.salePrice < minP)) return false;
        if (maxP !== null && Number.isFinite(maxP) && (pricing.salePrice === null || pricing.salePrice > maxP)) return false;

        if (dropFilter === "verified" && !pricing.hasComparison) return false;
        if (dropFilter === "15" && (pricing.discountPct === null || pricing.discountPct < 15)) return false;
        if (dropFilter === "40" && (pricing.discountPct === null || pricing.discountPct < 40)) return false;

        if (q) {
          const hay = `${raw.title || ""} ${cleanStoreName(raw)} ${raw.organization || ""} ${raw.source_attribution || ""} ${raw.summary_en || raw.summary || ""} ${productCat}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (sortBy === "pct_desc") {
          return (b.pricing.discountPct ?? -1) - (a.pricing.discountPct ?? -1) || (b.pricing.savingsEur ?? -1) - (a.pricing.savingsEur ?? -1);
        }
        if (sortBy === "savings_desc") {
          return (b.pricing.savingsEur ?? -1) - (a.pricing.savingsEur ?? -1) || (b.pricing.discountPct ?? -1) - (a.pricing.discountPct ?? -1);
        }
        if (sortBy === "price_asc") {
          return (a.pricing.salePrice ?? 999999) - (b.pricing.salePrice ?? 999999);
        }
        if (sortBy === "price_desc") {
          return (b.pricing.salePrice ?? -1) - (a.pricing.salePrice ?? -1);
        }
        return (b.raw.id || 0) - (a.raw.id || 0);
      });
  }

  function renderContent() {
    if (destroyed) return;
    const catCounts = { All: deals.length };
    for (const d of deals) {
      catCounts[d.productCat] = (catCounts[d.productCat] || 0) + 1;
    }

    const catStrip = el(
      "div",
      { className: "al-cat-strip" },
      PRODUCT_CATS.map((c) =>
        el(
          "button",
          {
            type: "button",
            className: `al-pill${catFilter === c ? " active" : ""}`,
            onclick: () => {
              catFilter = c;
              renderContent();
            },
          },
          [c, el("span", { style: "opacity:0.78;font-size:11px;" }, String(catCounts[c] || 0))]
        )
      )
    );

    const minInp = el("input", {
      type: "number",
      className: "al-num",
      placeholder: "Min €",
      value: minPrice,
      min: "0",
      "aria-label": "Minimum price",
      onchange: (e) => {
        minPrice = e.target.value;
        priceCap = null;
        renderContent();
      },
    });
    const maxInp = el("input", {
      type: "number",
      className: "al-num",
      placeholder: "Max €",
      value: maxPrice,
      min: "0",
      "aria-label": "Maximum price",
      onchange: (e) => {
        maxPrice = e.target.value;
        priceCap = null;
        renderContent();
      },
    });

    const controlsBar = el("div", { className: "al-controls-bar" }, [
      el("div", { className: "al-group" }, [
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
              className: `al-pill${priceCap === val ? " active" : ""}`,
              style: "height:32px;font-size:12px;",
              onclick: () => {
                priceCap = val;
                minPrice = "";
                maxPrice = "";
                renderContent();
              },
            },
            lbl
          )
        ),
        minInp,
        maxInp,
      ]),
      el("div", { className: "al-group" }, [
        el(
          "select",
          {
            className: "al-select",
            "aria-label": "Filter by discount",
            onchange: (e) => {
              dropFilter = e.target.value;
              renderContent();
            },
          },
          [
            el("option", { value: "all", selected: dropFilter === "all" }, "All deals"),
            el("option", { value: "verified", selected: dropFilter === "verified" }, "Verified price drop"),
            el("option", { value: "15", selected: dropFilter === "15" }, "15%+ off regular"),
            el("option", { value: "40", selected: dropFilter === "40" }, "40%+ off regular"),
          ]
        ),
        el(
          "select",
          {
            className: "al-select",
            "aria-label": "Sort deals",
            onchange: (e) => {
              sortBy = e.target.value;
              renderContent();
            },
          },
          [
            el("option", { value: "pct_desc", selected: sortBy === "pct_desc" }, "Sort: Biggest % off"),
            el("option", { value: "savings_desc", selected: sortBy === "savings_desc" }, "Sort: Biggest € saved"),
            el("option", { value: "price_asc", selected: sortBy === "price_asc" }, "Sort: Lowest price"),
            el("option", { value: "price_desc", selected: sortBy === "price_desc" }, "Sort: Highest price"),
            el("option", { value: "newest", selected: sortBy === "newest" }, "Sort: Newest"),
          ]
        ),
      ]),
    ]);

    const list = filteredDeals();
    const verifiedCount = list.filter((d) => d.pricing.hasComparison).length;
    const status = el(
      "div",
      { className: "al-count-note" },
      loading
        ? "Loading deals…"
        : errorMsg
        ? errorMsg
        : `${list.length} active deals · ${verifiedCount} with regular-price comparison`
    );

    const grid = loading
      ? el("div", { className: "al-empty" }, "Loading deals…")
      : errorMsg
      ? el("div", { className: "al-empty" }, errorMsg)
      : !list.length
      ? el("div", { className: "al-empty" }, "No deals match your filters.")
      : el(
          "div",
          { className: "al-grid" },
          list.map(({ raw, pricing, productCat }) => {
            const fallback = makeDealFallback(raw);
            const img = el("img", {
              className: "al-img",
              src: safeExternalUrl(raw.image_url) || fallback,
              alt: raw.title || "Deal",
              loading: "lazy",
              referrerpolicy: "no-referrer",
            });
            img.addEventListener("error", () => { if (img.src !== fallback) img.src = fallback; }, { once: true });
            const isSaved = store.state.savedIds.has(raw.id);
            const ext = safeExternalUrl(raw.action_link);
            return el("article", { className: "al-card", onclick: () => modals.openItemDetail(raw) }, [
              el("div", { className: "al-img-wrap" }, [
                img,
                pricing.discountPct !== null
                  ? el("span", { className: "al-pct-ribbon" }, `-${pricing.discountPct}%`)
                  : null,
              ].filter(Boolean)),
              el("div", { className: "al-body" }, [
                el("div", { className: "al-cat-tag" }, productCat),
                el("h3", { className: "al-title" }, raw.title),
                el("div", { className: "al-price-block" }, [
                  el(
                    "span",
                    { className: "al-sale-price" },
                    pricing.salePrice !== null ? formatEur(pricing.salePrice) : "Check deal"
                  ),
                  pricing.regularPrice !== null
                    ? el("span", { className: "al-reg-price" }, formatEur(pricing.regularPrice))
                    : null,
                  pricing.savingsEur !== null
                    ? el("span", { className: "al-save-pill" }, `Save ${formatEur(pricing.savingsEur)}`)
                    : null,
                ].filter(Boolean)),
                el(
                  "div",
                  { className: "al-meta" },
                  [
                    cleanStoreName(raw),
                    raw.expires_at ? `Ends ${formatShortDate(raw.expires_at.slice(0, 10))}` : "",
                  ]
                    .filter(Boolean)
                    .join(" · ")
                ),
                el(
                  "div",
                  { className: "al-actions" },
                  [
                    ext
                      ? el(
                          "a",
                          {
                            href: ext,
                            target: "_blank",
                            rel: "noopener noreferrer",
                            className: "al-act-btn grab",
                            onclick: (e) => e.stopPropagation(),
                          },
                          "Grab Deal ↗"
                        )
                      : null,
                    el(
                      "button",
                      {
                        type: "button",
                        className: "al-act-btn",
                        onclick: (e) => {
                          e.stopPropagation();
                          store.toggleSave(raw);
                        },
                      },
                      isSaved ? "Saved" : "Save"
                    ),
                    el(
                      "button",
                      {
                        type: "button",
                        className: "al-act-btn",
                        onclick: (e) => {
                          e.stopPropagation();
                          modals.openItemDetail(raw);
                        },
                      },
                      "Details"
                    ),
                  ].filter(Boolean)
                ),
              ]),
            ]);
          })
        );

    mainEl.replaceChildren(catStrip, controlsBar, status, grid);
  }

  const unsub = store.subscribe((_s, reason) => {
    if (destroyed) return;
    if (reason === "auth" || reason === "profile" || reason === "actions") {
      renderHeader();
      renderContent();
    }
  });

  renderHeader();
  loadDeals();

  return function unmount() {
    destroyed = true;
    unsub();
  };
}
