// Decife Public Beta v0.1 — Flagship View
// Modern Nordic tech-startup discovery feed: colored logo system, command search,
// Today's Pulse bento highlights, category-adaptive cards, and calendar mode.

import { getIcsUrl, sendSearchFeedback } from "../api.js?v=13";
import {
  CATEGORY_LABELS,
  CATEGORY_ORDER,
  CAT_DOT_VAR,
  CAT_SINGULAR,
  ICONS,
  canAddToCalendar,
  domainFromUrl,
  el,
  formatCityShort,
  formatDateRange,
  formatLocation,
  formatPrice,
  getGreeting,
  helsinkiClockString,
  helsinkiTodayIso,
  initials,
  isOngoingMultiDay,
  pickSummary,
  safeExternalUrl,
  svgIcon,
} from "../core/format.js?v=13";
import { applyThemeAndWallpaper } from "../core/state.js?v=13";

const CITIES = [
  ["", "All areas"],
  ["Helsinki", "Helsinki"],
  ["Espoo", "Espoo"],
  ["Vantaa", "Vantaa"],
  ["Online", "Online"],
];

const SORTS = [
  ["", "Smart order"],
  ["date", "Soonest first"],
  ["newest", "Newest"],
  ["quality", "Highest quality"],
];

const VALID_LOGOS = new Set([
  "01-signal-lime",
  "02-manifest-green",
  "03-nordic-prism",
  "04-quad-signal",
  "05-cobalt-cyan",
  "06-aurora-nordic",
  "07-amber-spark",
  "08-magenta-pulse",
  "09-folded-ribbon",
  "10-monolith-dot",
]);

const NAV_TABS = ["FOR_YOU", ...CATEGORY_ORDER, "SAVED"];
const WALLPAPERS = ["void", "sea", "land"];

const FALLBACK_GRADIENTS = [
  "linear-gradient(135deg, #1b2845 0%, #274060 55%, #3366ff 100%)",
  "linear-gradient(135deg, #132a13 0%, #1e4d2b 55%, #33a34d 100%)",
  "linear-gradient(135deg, #2d1e2f 0%, #5c2751 55%, #ec008c 100%)",
  "linear-gradient(135deg, #2b1d14 0%, #6b3119 55%, #ff6633 100%)",
  "linear-gradient(135deg, #102a43 0%, #19535f 55%, #0ea5b7 100%)",
];

function getActiveLogoEdition() {
  try {
    const q = new URLSearchParams(window.location.search).get("logo");
    if (q && VALID_LOGOS.has(q)) return q;
    const saved = localStorage.getItem("decife_logo_edition");
    if (saved && VALID_LOGOS.has(saved)) return saved;
  } catch {
    // ignore
  }
  return "01-signal-lime";
}

function renderFlagshipLogo(edition) {
  const ed = VALID_LOGOS.has(edition) ? edition : "01-signal-lime";
  return [
    el("img", {
      src: `/assets/logos/${ed}-dark.svg`,
      alt: "Decife",
      className: "fg-brand-logo logo-for-dark",
      width: "108",
      height: "24",
    }),
    el("img", {
      src: `/assets/logos/${ed}-light.svg`,
      alt: "Decife",
      className: "fg-brand-logo logo-for-light",
      width: "108",
      height: "24",
    }),
  ];
}

function parseBadgeDate(isoDate) {
  if (!isoDate || !/^\d{4}-\d{2}-\d{2}/.test(isoDate)) return "";
  try {
    const d = new Date(`${isoDate.slice(0, 10)}T12:00:00Z`);
    return new Intl.DateTimeFormat("en-GB", {
      day: "numeric",
      month: "short",
      timeZone: "UTC",
    })
      .format(d)
      .toUpperCase();
  } catch {
    return isoDate.slice(5, 10);
  }
}

function shiftMonthYm(ym, delta) {
  const [y, m] = ym.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

function formatMonthTitle(ym) {
  const [y, m] = ym.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1, 1));
  return new Intl.DateTimeFormat("en-GB", { month: "long", year: "numeric", timeZone: "UTC" }).format(d);
}

function parseEuroNum(raw) {
  if (!raw) return null;
  const clean = String(raw).replace(/[\s\u00a0]/g, "").replace(",", ".");
  const val = parseFloat(clean);
  return Number.isFinite(val) && val > 0 ? val : null;
}

function fmtEur(val) {
  if (typeof val !== "number" || !Number.isFinite(val)) return "";
  return `€${val % 1 === 0 ? val.toFixed(0) : val.toFixed(2).replace(".", ",")}`;
}

function parseDealMeta(item) {
  const priceStr = String(item.price_or_salary || "").trim();
  const blob = `${priceStr} ${item.title || ""}`;
  let sale = null;
  let was = null;
  let pct = null;
  const wasMatch = priceStr.match(/^\s*([\d\s\u00a0]+(?:[.,]\d{1,2})?)\s*€?\s*\(was\s*([\d\s\u00a0]+(?:[.,]\d{1,2})?)\s*€?\)/i);
  if (wasMatch) {
    sale = parseEuroNum(wasMatch[1]);
    was = parseEuroNum(wasMatch[2]);
  } else if (priceStr && !/free|ilmainen|maksuton/i.test(priceStr)) {
    const m = priceStr.match(/([\d\s\u00a0]+(?:[.,]\d{1,2})?)\s*€/);
    if (m) sale = parseEuroNum(m[1]);
  }
  const pctM = blob.match(/-\s*(\d{1,2})\s*%/);
  if (pctM) {
    const n = parseInt(pctM[1], 10);
    if (n >= 1 && n <= 99) pct = n;
  }
  if (sale !== null && was !== null && was > sale && pct === null) {
    pct = Math.round(((was - sale) / was) * 100);
  }
  const isFree = item.is_free === true || /free\s*-?100%/i.test(priceStr);
  return { sale, was, pct, isFree };
}

function daysUntil(isoDate, todayIso) {
  if (!isoDate || !/^\d{4}-\d{2}-\d{2}/.test(isoDate)) return null;
  const a = new Date(`${todayIso.slice(0, 10)}T12:00:00Z`).getTime();
  const b = new Date(`${isoDate.slice(0, 10)}T12:00:00Z`).getTime();
  return Math.round((b - a) / 86_400_000);
}

function extractLivePulsePills(state) {
  const s = state.suggestions || {};
  const pills = [];
  if (typeof s.today_events === "number" && s.today_events > 0) {
    pills.push({
      label: `${s.today_events} events today`,
      dot: CAT_DOT_VAR.EVENT,
      filters: { tab: "EVENT", timeframe: "today", tag: "" },
    });
  }
  if (typeof s.week_job_deadlines === "number" && s.week_job_deadlines > 0) {
    pills.push({
      label: `${s.week_job_deadlines} job deadlines this week`,
      dot: CAT_DOT_VAR.JOB,
      filters: { tab: "JOB", timeframe: "week", tag: "" },
    });
  }
  const dealsCount = typeof s.active_deals === "number" ? s.active_deals : state.categories?.DEAL;
  if (typeof dealsCount === "number" && dealsCount > 0) {
    pills.push({
      label: `${dealsCount} active deals`,
      dot: CAT_DOT_VAR.DEAL,
      filters: { tab: "DEAL", timeframe: "", tag: "" },
    });
  }
  return pills;
}

function extractHighlights(state) {
  const th = state.suggestions?.today_highlights;
  if (!th || typeof th !== "object") return [];
  const entries = [
    { item: th.next_event, label: "Next event", color: "var(--cat-event)", fallbackIcon: ICONS.calendar },
    { item: th.nearest_deadline, label: "Nearest deadline", color: "var(--cat-opportunity)", fallbackIcon: ICONS.briefcase },
    { item: th.top_deal, label: "Top deal", color: "var(--cat-deal)", fallbackIcon: ICONS.spark },
  ];
  return entries.filter((e) => e.item && e.item.id);
}

function isBriefingVisible(s) {
  return (
    s.tab === "FOR_YOU" &&
    !s.q &&
    !s.city &&
    !s.district &&
    !s.freeOnly &&
    !s.isRemote &&
    !s.timeframe &&
    !s.tag &&
    !s.lang
  );
}

function safeFaviconUrl(actionLink) {
  const dom = domainFromUrl(actionLink);
  if (!dom || dom.includes("localhost")) return "";
  return `https://www.google.com/s2/favicons?domain=${encodeURIComponent(dom)}&sz=64`;
}

function renderMediaBlock(item, { isDeal = false } = {}) {
  const wrap = el("div", { className: `fg-media${isDeal ? " is-deal-plate" : ""}` });
  const hasImg = Boolean(item.image_url && /^https?:\/\//i.test(item.image_url));

  if (hasImg) {
    if (!isDeal) {
      wrap.appendChild(
        el("img", {
          src: item.image_url,
          alt: "",
          loading: "lazy",
          className: "fg-media-blur",
          "aria-hidden": "true",
          onerror: (e) => { e.currentTarget.style.display = "none"; },
        })
      );
    }
    const imgEl = el("img", {
      src: item.image_url,
      alt: item.title || "Listing image",
      loading: "lazy",
      className: `fg-media-img${item.category === "OPPORTUNITY" ? " is-cover" : ""}`,
      onerror: () => {
        wrap.replaceChildren(makeFallbackArt(item));
      },
    });
    imgEl.addEventListener("load", () => {
      if (!isDeal && imgEl.naturalWidth > 0 && imgEl.naturalHeight > 0) {
        const ratio = imgEl.naturalWidth / imgEl.naturalHeight;
        if (ratio >= 1.15 && ratio <= 2.35) {
          imgEl.classList.add("is-cover");
        }
      }
    });
    wrap.appendChild(imgEl);
    wrap.appendChild(el("div", { className: "fg-media-scrim", "aria-hidden": "true" }));
  } else {
    wrap.appendChild(makeFallbackArt(item));
  }

  // Top-left floating date badge
  const rawDate = item.event_date || item.deadline;
  if (rawDate && item.category !== "DEAL") {
    const lbl = item.deadline && !item.event_date ? `DUE ${parseBadgeDate(rawDate)}` : parseBadgeDate(rawDate);
    if (lbl) wrap.appendChild(el("span", { className: "fg-float-tl" }, lbl));
  }

  // Top-right floating perk/price/K18 badges
  const tr = el("div", { className: "fg-float-tr" });
  if (item.is_k18) tr.appendChild(el("span", { className: "fg-perk-pill is-k18" }, "18+"));

  if (isDeal) {
    const dm = parseDealMeta(item);
    if (dm.isFree) tr.appendChild(el("span", { className: "fg-perk-pill is-free" }, "FREE"));
    else if (dm.pct) tr.appendChild(el("span", { className: "fg-perk-pill is-discount" }, `-${dm.pct}%`));
  } else {
    const tags = item.tags || [];
    if (tags.includes("free-food")) {
      tr.appendChild(el("span", { className: "fg-perk-pill is-food" }, "Free Food"));
    }
    if (item.is_free === true) {
      tr.appendChild(el("span", { className: "fg-perk-pill is-free" }, "Free"));
    } else if (item.category === "EVENT" && item.price_or_salary) {
      const p = formatPrice(item);
      if (p) tr.appendChild(el("span", { className: "fg-perk-pill" }, p));
    } else if (item.category === "OPPORTUNITY" && item.prize) {
      tr.appendChild(el("span", { className: "fg-perk-pill is-food" }, item.prize));
    }
  }
  if (tr.childNodes.length) wrap.appendChild(tr);

  return wrap;
}

function makeFallbackArt(item) {
  const bg = FALLBACK_GRADIENTS[Math.abs(item.id || 0) % FALLBACK_GRADIENTS.length];
  return el(
    "div",
    { className: "fg-media-fallback", style: `background:${bg}` },
    [
      el("span", { className: "fg-media-fallback-org" }, item.organization || CAT_SINGULAR[item.category] || "Decife"),
      el("span", { className: "fg-media-fallback-title" }, item.title || "Listing"),
    ]
  );
}

export function mount(rootEl, store, modals) {
  rootEl.replaceChildren();

  let clockTimer = null;
  let popoverOpen = false;
  let activeLogo = getActiveLogoEdition();

  // Logo container (updates dynamically on decife:logo-change)
  const logoLink = el(
    "a",
    {
      href: "/",
      className: "fg-brand-link",
      title: "Decife Home",
      onclick: (e) => {
        e.preventDefault();
        store.setFilters(
          { tab: "FOR_YOU", q: "", city: "", district: "", freeOnly: false, isRemote: false, timeframe: "", tag: "", lang: "", sort: "" },
          { push: true }
        );
        window.scrollTo({ top: 0, behavior: "smooth" });
      },
    },
    renderFlagshipLogo(activeLogo)
  );

  // Command Search
  const searchInput = el("input", {
    type: "search",
    id: "fg-search-input",
    className: "fg-search-input",
    placeholder: "Search Helsinki events, jobs, deals…",
    "aria-label": "Search Decife",
    autocomplete: "off",
    value: store.state.q || "",
  });

  const searchClearBtn = el(
    "button",
    {
      type: "button",
      className: "fg-search-clear",
      "aria-label": "Clear search",
      hidden: !store.state.q,
      onclick: () => {
        searchInput.value = "";
        searchClearBtn.hidden = true;
        searchKbd.hidden = false;
        if (store.state.q) store.setFilters({ q: "" }, { push: true });
        else searchInput.focus();
      },
    },
    "×"
  );

  const searchKbd = el("kbd", { className: "fg-search-kbd", hidden: Boolean(store.state.q) }, "⌘K");
  const searchPopover = el("div", { className: "fg-search-popover", hidden: true });

  function renderSearchPopover() {
    searchPopover.replaceChildren();
    const rawSugg = store.state.suggestions?.suggested_queries || [];
    const usable = rawSugg.filter((sq) => sq && (typeof sq.count !== "number" || sq.count > 0)).slice(0, 7);

    if (usable.length) {
      searchPopover.appendChild(el("div", { className: "fg-pop-label" }, "Trending in Helsinki"));
      searchPopover.appendChild(
        el(
          "div",
          { className: "fg-pop-chips" },
          usable.map((sq) =>
            el(
              "button",
              {
                type: "button",
                className: "fg-pop-chip",
                onmousedown: (e) => {
                  e.preventDefault();
                  searchInput.value = sq.query || sq.label;
                  searchClearBtn.hidden = false;
                  searchKbd.hidden = true;
                  closePopover();
                  store.setFilters(
                    { q: sq.query || sq.label, tab: sq.category || "FOR_YOU" },
                    { push: true }
                  );
                },
              },
              [
                el("span", {}, sq.label),
                typeof sq.count === "number"
                  ? el("span", { className: "fg-pop-chip-count" }, String(sq.count))
                  : null,
              ]
            )
          )
        )
      );
    }

    searchPopover.appendChild(
      el(
        "div",
        { className: "fg-pop-shortcuts" },
        CATEGORY_ORDER.map((cat) =>
          el(
            "button",
            {
              type: "button",
              className: "fg-pop-jump",
              onmousedown: (e) => {
                e.preventDefault();
                closePopover();
                store.setFilters({ tab: cat, q: "" }, { push: true });
              },
            },
            [
              el("span", { className: "tab-dot", style: `--dot:${CAT_DOT_VAR[cat]}` }),
              el("span", {}, CATEGORY_LABELS[cat]),
            ]
          )
        )
      )
    );
  }

  function openPopover() {
    renderSearchPopover();
    popoverOpen = true;
    searchPopover.hidden = false;
  }

  function closePopover() {
    popoverOpen = false;
    searchPopover.hidden = true;
  }

  searchInput.addEventListener("focus", openPopover);
  searchInput.addEventListener("blur", () => {
    setTimeout(() => {
      if (popoverOpen && document.activeElement !== searchInput) closePopover();
    }, 120);
  });
  searchInput.addEventListener("input", () => {
    const hasVal = Boolean(searchInput.value);
    searchClearBtn.hidden = !hasVal;
    searchKbd.hidden = hasVal;
  });

  const searchWrap = el("div", { className: "fg-search-wrap" }, [
    el(
      "form",
      {
        className: "fg-search-form",
        role: "search",
        onsubmit: (e) => {
          e.preventDefault();
          closePopover();
          store.setFilters({ q: searchInput.value.trim() }, { push: true });
        },
      },
      [
        el("span", { className: "fg-search-icon" }, svgIcon(ICONS.search, 16)),
        searchInput,
        searchClearBtn,
        searchKbd,
      ]
    ),
    searchPopover,
  ]);

  // Header right controls
  const savedBadge = el("span", { className: "fg-count-badge", hidden: true }, "0");
  const savedBtn = el(
    "button",
    {
      type: "button",
      className: "fg-icon-btn",
      title: "Saved bookmarks",
      "aria-label": "Saved bookmarks",
      onclick: () => {
        if (!store.token()) {
          modals.openAuthModal("Sign in to access your saved bookmarks across devices.");
          return;
        }
        store.setFilters({ tab: "SAVED" }, { push: true });
      },
    },
    [svgIcon(ICONS.bookmark, 17), savedBadge]
  );

  const themeIconWrap = el("span", { style: "display:inline-flex" });
  const themeBtn = el(
    "button",
    {
      type: "button",
      className: "fg-icon-btn",
      title: "Switch dark / light mode",
      "aria-label": "Switch theme",
      onclick: () => {
        const next = document.documentElement.getAttribute("data-theme") === "light" ? "dark" : "light";
        applyThemeAndWallpaper(next, store.state.profile.wallpaper_theme || "void");
        store.saveProfilePrefs({ theme: next });
        syncThemeIcon();
      },
    },
    themeIconWrap
  );

  function syncThemeIcon() {
    const isLight = document.documentElement.getAttribute("data-theme") === "light";
    themeIconWrap.replaceChildren(svgIcon(isLight ? ICONS.moon : ICONS.sun, 16));
  }

  const wallLabelEl = el("span", { className: "fg-wall-label" }, "void");
  const wallBtn = el(
    "button",
    {
      type: "button",
      className: "fg-icon-btn",
      title: "Cycle background wallpaper (Void / Sea / Land)",
      "aria-label": "Cycle wallpaper",
      onclick: () => {
        const cur = document.documentElement.getAttribute("data-wallpaper") || "void";
        const idx = WALLPAPERS.indexOf(cur);
        const next = WALLPAPERS[(idx + 1) % WALLPAPERS.length];
        applyThemeAndWallpaper(store.state.profile.theme || "dark", next);
        store.saveProfilePrefs({ wallpaper_theme: next });
        wallLabelEl.textContent = next;
      },
    },
    [svgIcon(ICONS.image, 15), wallLabelEl]
  );

  const settingsBtn = el(
    "button",
    {
      type: "button",
      className: "fg-icon-btn",
      title: "Settings",
      "aria-label": "Settings",
      onclick: () => modals.openSettingsModal(),
    },
    svgIcon(ICONS.settings, 17)
  );

  const authSlot = el("div", { style: "display:inline-flex" });

  function syncHeaderChrome() {
    syncThemeIcon();
    const curWall = document.documentElement.getAttribute("data-wallpaper") || "void";
    wallLabelEl.textContent = curWall;

    const savedCount = store.state.savedIds.size;
    savedBadge.textContent = String(savedCount);
    savedBadge.hidden = savedCount <= 0;
    savedBtn.classList.toggle("is-active", store.state.tab === "SAVED");

    authSlot.replaceChildren();
    if (store.state.session) {
      const name =
        store.state.profile.display_name ||
        store.state.session.user?.email?.split("@")[0] ||
        "Account";
      authSlot.appendChild(
        el(
          "button",
          {
            type: "button",
            className: "fg-user-pill",
            onclick: () => modals.openSettingsModal("personal"),
          },
          [el("span", { className: "fg-user-avatar" }, initials(name)), el("span", {}, name.slice(0, 14))]
        )
      );
    } else {
      authSlot.appendChild(
        el(
          "button",
          {
            type: "button",
            className: "fg-auth-btn",
            onclick: () => modals.openAuthModal("Sign in to personalize your feed and save listings."),
          },
          "Sign in"
        )
      );
    }
  }

  const header = el("header", { className: "fg-header" }, [
    el("div", { className: "fg-header-inner" }, [
      el("div", { className: "fg-brand-group" }, [
        logoLink,
        el("span", { className: "fg-city-micro" }, "Helsinki"),
      ]),
      searchWrap,
      el("div", { className: "fg-header-actions" }, [
        savedBtn,
        wallBtn,
        themeBtn,
        settingsBtn,
        authSlot,
      ]),
    ]),
  ]);

  // Body regions
  const briefingSlot = el("section", { className: "fg-briefing" });
  const tabsRow = el("nav", { className: "fg-tabs", role: "tablist", "aria-label": "Categories" });
  const filterBar = el("div", { className: "fg-filter-bar" });
  const captionRow = el("div", { className: "fg-caption-row" });
  const contentSlot = el("section", { "aria-live": "polite" });
  const loadMoreSlot = el("div", { className: "fg-load-more-wrap" });

  const main = el("main", { className: "fg-main" }, [
    briefingSlot,
    el("div", { className: "fg-nav-stack" }, [tabsRow, filterBar, captionRow]),
    contentSlot,
    loadMoreSlot,
  ]);

  const footer = el("footer", { className: "fg-footer" }, [
    el("span", {}, "Decife · We decipher, you decide. Calm discovery across Helsinki, Espoo & Vantaa."),
    el("div", { className: "fg-footer-links" }, [
      el("a", { href: "/about" }, "About"),
      el("a", { href: "/privacy" }, "Privacy"),
      el("a", { href: "mailto:contact@decife.com" }, "Contact"),
    ]),
  ]);

  const mobileNav = el("nav", { className: "fg-mobile-nav", "aria-label": "Mobile navigation" });

  function renderBriefing() {
    const s = store.state;
    if (!isBriefingVisible(s)) {
      briefingSlot.hidden = true;
      return;
    }
    briefingSlot.hidden = false;
    briefingSlot.replaceChildren();

    const weatherPart = s.weather ? `${s.weather.temp}°C ${s.weather.city} · ${s.weather.label}` : "Helsinki Region";
    const pulsePills = extractLivePulsePills(s);

    briefingSlot.appendChild(
      el("div", { className: "fg-brief-top" }, [
        el("div", { className: "fg-brief-titles" }, [
          el("div", { className: "fg-ambient" }, [
            el("span", {}, helsinkiClockString()),
            el("span", { "aria-hidden": "true" }, "·"),
            el("span", {}, weatherPart),
          ]),
          el("h1", { className: "fg-greeting" }, getGreeting(s.profile.display_name)),
        ]),
        pulsePills.length
          ? el(
              "div",
              { className: "fg-pulse-pills" },
              pulsePills.map((p) =>
                el(
                  "button",
                  {
                    type: "button",
                    className: "fg-pulse-pill",
                    onclick: () => store.setFilters(p.filters, { push: true }),
                  },
                  [el("span", { className: "tab-dot", style: `--dot:${p.dot}` }), el("span", {}, p.label)]
                )
              )
            )
          : null,
      ])
    );

    const highlights = extractHighlights(s);
    if (highlights.length) {
      briefingSlot.appendChild(
        el(
          "div",
          { className: "fg-bento" },
          highlights.map(({ item, label, color, fallbackIcon }) => {
            const thumb = el("div", { className: "fg-bento-thumb" });
            if (item.image_url && /^https?:\/\//i.test(item.image_url)) {
              thumb.appendChild(
                el("img", {
                  src: item.image_url,
                  alt: "",
                  loading: "lazy",
                  onerror: () => thumb.replaceChildren(svgIcon(fallbackIcon, 22)),
                })
              );
            } else {
              thumb.appendChild(svgIcon(fallbackIcon, 22));
            }
            const metaParts = [
              formatDateRange(item) || (item.category === "DEAL" ? formatPrice(item) : ""),
              item.organization || formatCityShort(item),
            ].filter(Boolean);
            return el(
              "button",
              {
                type: "button",
                className: "fg-bento-card",
                onclick: () => modals.openItemDetail(item),
              },
              [
                el("div", { className: "fg-bento-bar", style: `background:${color}` }),
                thumb,
                el("div", { className: "fg-bento-body" }, [
                  el("div", { className: "fg-bento-kicker" }, [
                    el("span", { className: "tab-dot", style: `--dot:${color}` }),
                    el("span", {}, label),
                  ]),
                  el("div", { className: "fg-bento-title" }, item.title || "Highlight"),
                  el("div", { className: "fg-bento-meta" }, metaParts.join(" · ") || "View details"),
                ]),
              ]
            );
          })
        )
      );
    }
  }

  function renderTabs() {
    const s = store.state;
    tabsRow.replaceChildren();
    for (const tabId of NAV_TABS) {
      if (tabId === "SAVED" && !s.session && s.tab !== "SAVED") continue;
      const count =
        tabId === "SAVED"
          ? s.savedIds.size
          : typeof s.categories[tabId] === "number"
          ? s.categories[tabId]
          : null;
      const accent = CAT_DOT_VAR[tabId] || "var(--text)";
      tabsRow.appendChild(
        el(
          "button",
          {
            type: "button",
            role: "tab",
            "aria-selected": s.tab === tabId ? "true" : "false",
            className: `fg-tab${s.tab === tabId ? " is-active" : ""}`,
            style: `--tab-accent:${accent}`,
            onclick: () => store.setFilters({ tab: tabId }, { push: true }),
          },
          [
            CAT_DOT_VAR[tabId]
              ? el("span", { className: "tab-dot", style: `--dot:${CAT_DOT_VAR[tabId]}` })
              : null,
            el("span", {}, CATEGORY_LABELS[tabId] || tabId),
            count !== null && count > 0
              ? el("span", { className: "fg-tab-count" }, String(count))
              : null,
          ]
        )
      );
    }

    // Mobile bottom bar
    mobileNav.replaceChildren();
    const mobTabs = [
      ["FOR_YOU", "Home", ICONS.spark],
      ["EVENT", "Events", ICONS.calendar],
      ["JOB", "Jobs", ICONS.briefcase],
      ["DEAL", "Deals", ICONS.tag],
      ["SAVED", "Saved", ICONS.bookmark],
    ];
    for (const [id, label, icon] of mobTabs) {
      mobileNav.appendChild(
        el(
          "button",
          {
            type: "button",
            className: `fg-mob-tab${s.tab === id ? " is-active" : ""}`,
            onclick: () => {
              if (id === "SAVED" && !store.token()) {
                modals.openAuthModal("Sign in to view your saved bookmarks.");
                return;
              }
              store.setFilters({ tab: id }, { push: true });
              window.scrollTo({ top: 0, behavior: "smooth" });
            },
          },
          [svgIcon(icon, 17), el("span", {}, label)]
        )
      );
    }
  }

  function renderFilterBar() {
    const s = store.state;
    filterBar.replaceChildren();
    const chips = el("div", { className: "fg-filter-chips" });

    const chipBtn = (label, active, onClick) =>
      el(
        "button",
        {
          type: "button",
          className: `fg-chip${active ? " is-active" : ""}`,
          onclick: onClick,
        },
        label
      );

    chips.appendChild(
      chipBtn("Today", s.timeframe === "today", () =>
        store.setFilters({ timeframe: s.timeframe === "today" ? "" : "today" }, { push: true })
      )
    );
    chips.appendChild(
      chipBtn("Weekend", s.timeframe === "weekend", () =>
        store.setFilters({ timeframe: s.timeframe === "weekend" ? "" : "weekend" }, { push: true })
      )
    );
    chips.appendChild(
      chipBtn("Free", s.freeOnly, () =>
        store.setFilters({ freeOnly: !s.freeOnly }, { push: true })
      )
    );
    if (s.tab === "EVENT" || s.tab === "FOR_YOU") {
      chips.appendChild(
        chipBtn("Free Food", s.tag === "free-food", () =>
          store.setFilters({ tag: s.tag === "free-food" ? "" : "free-food" }, { push: true })
        )
      );
    }
    if (s.tab === "JOB" || s.tab === "OPPORTUNITY" || s.tab === "FOR_YOU") {
      chips.appendChild(
        chipBtn("Remote", s.isRemote, () =>
          store.setFilters({ isRemote: !s.isRemote }, { push: true })
        )
      );
    }

    const controls = el("div", { className: "fg-filter-controls" });
    if (s.tab !== "DEAL" && s.tab !== "NEWS") {
      controls.appendChild(
        el(
          "select",
          {
            className: "fg-select",
            "aria-label": "Filter by area",
            onchange: (e) => store.setFilters({ city: e.target.value }, { push: true }),
          },
          CITIES.map(([val, lbl]) => el("option", { value: val, selected: s.city === val }, lbl))
        )
      );
    }

    controls.appendChild(
      el(
        "select",
        {
          className: "fg-select",
          "aria-label": "Sort listings",
          onchange: (e) => store.setFilters({ sort: e.target.value }, { push: true }),
        },
        SORTS.map(([val, lbl]) => el("option", { value: val, selected: s.sort === val }, lbl))
      )
    );

    if (s.tab === "EVENT") {
      controls.appendChild(
        el("div", { className: "fg-layout-toggle", role: "group", "aria-label": "Events view layout" }, [
          el(
            "button",
            {
              type: "button",
              className: `fg-layout-btn${s.eventsLayout !== "calendar" ? " is-active" : ""}`,
              onclick: () => {
                store.state.eventsLayout = "cards";
                renderFilterBar();
                renderContent();
              },
            },
            "Cards"
          ),
          el(
            "button",
            {
              type: "button",
              className: `fg-layout-btn${s.eventsLayout === "calendar" ? " is-active" : ""}`,
              onclick: () => {
                store.state.eventsLayout = "calendar";
                renderFilterBar();
                renderContent();
                store.loadCalendarMonth(store.state.calendarMonth);
              },
            },
            "Calendar"
          ),
        ])
      );
    }

    filterBar.appendChild(chips);
    filterBar.appendChild(controls);

    // Caption & parsed intent
    captionRow.replaceChildren();
    const hasAnyFilter = Boolean(s.q || s.city || s.freeOnly || s.isRemote || s.timeframe || s.tag || s.sort);
    let captionText = "Today's picks across Helsinki, Espoo & Vantaa";
    if (s.tab === "SAVED") captionText = `${s.savedIds.size} saved bookmark${s.savedIds.size === 1 ? "" : "s"}`;
    else if (s.q) captionText = `${s.total} result${s.total === 1 ? "" : "s"} for “${s.q}” (${s.searchMode})`;
    else if (s.tab !== "FOR_YOU") captionText = `${s.total} ${CATEGORY_LABELS[s.tab]?.toLowerCase() || "items"}`;

    const leftMeta = el("div", { className: "fg-intent-row" }, [el("span", {}, captionText)]);
    if (s.q && s.parsedIntent && typeof s.parsedIntent === "object") {
      const pi = s.parsedIntent;
      [pi.category, pi.city, pi.timeframe, pi.free_only ? "Free" : null, pi.is_remote ? "Remote" : null]
        .filter(Boolean)
        .forEach((chip) => leftMeta.appendChild(el("span", { className: "fg-intent-pill" }, String(chip))));
    }
    captionRow.appendChild(leftMeta);

    if (hasAnyFilter) {
      captionRow.appendChild(
        el(
          "button",
          {
            type: "button",
            className: "text-action-btn",
            onclick: () => {
              searchInput.value = "";
              searchClearBtn.hidden = true;
              searchKbd.hidden = false;
              store.resetFilters();
            },
          },
          "Clear filters"
        )
      );
    }
  }

  function buildFooterActions(item) {
    const isSaved = store.state.savedIds.has(item.id);
    const outUrl = safeExternalUrl(item.action_link);
    const actions = el("div", { className: "fg-foot-actions" });

    actions.appendChild(
      el(
        "button",
        {
          type: "button",
          className: `fg-act-btn${isSaved ? " is-saved" : ""}`,
          title: isSaved ? "Remove bookmark" : "Save bookmark",
          "aria-label": isSaved ? "Remove bookmark" : "Save bookmark",
          onclick: (e) => {
            e.stopPropagation();
            store.toggleSave(item);
          },
        },
        svgIcon(ICONS.bookmark, 15)
      )
    );

    if (canAddToCalendar(item)) {
      actions.appendChild(
        el(
          "a",
          {
            href: getIcsUrl(item.id),
            className: "fg-act-btn",
            title: "Add to calendar (.ics)",
            "aria-label": "Add to calendar",
            onclick: (e) => {
              e.stopPropagation();
              store.markCalendarAdd(item);
            },
          },
          svgIcon(ICONS.calendar, 15)
        )
      );
    }

    if (outUrl) {
      actions.appendChild(
        el(
          "a",
          {
            href: outUrl,
            target: "_blank",
            rel: "noopener noreferrer",
            className: "fg-act-btn",
            title: "Open original source",
            "aria-label": "Open original source",
            onclick: (e) => e.stopPropagation(),
          },
          svgIcon(ICONS.external, 15)
        )
      );
    }

    actions.appendChild(
      el(
        "button",
        {
          type: "button",
          className: "fg-act-btn",
          title: "More options",
          "aria-label": "More options",
          onclick: (e) => {
            e.stopPropagation();
            modals.openCardMenu(item, e.currentTarget);
          },
        },
        svgIcon(ICONS.more, 16)
      )
    );

    return actions;
  }

  function renderVisualCard(item) {
    const isDeal = item.category === "DEAL";
    const summary = pickSummary(item, store.state.profile.preferred_languages);
    const loc = formatLocation(item);
    const dm = isDeal ? parseDealMeta(item) : null;

    const footLeft = el("div", { className: "fg-foot-left" }, [
      item.ai_enriched
        ? el(
            "span",
            {
              className: "ai-pill",
              title: "AI-enriched summary · Original source (EU AI Act Art. 50)",
            },
            "AI"
          )
        : null,
      item.series_count > 1
        ? el("span", { className: "fg-series-pill" }, `+${item.series_count - 1} dates`)
        : null,
    ]);

    return el(
      "article",
      {
        className: "fg-card",
        onclick: () => modals.openItemDetail(item),
      },
      [
        renderMediaBlock(item, { isDeal }),
        el("div", { className: "fg-card-body" }, [
          el("div", { className: "fg-card-kicker" }, [
            el("span", { className: "fg-card-kicker-left" }, [
              el("span", { className: "tab-dot", style: `--dot:${CAT_DOT_VAR[item.category] || "var(--text)"}` }),
              el("span", {}, item.organization || CAT_SINGULAR[item.category] || item.category),
            ]),
            item.event_time && item.category === "EVENT"
              ? el("span", { style: "font-variant-numeric:tabular-nums" }, item.event_time)
              : null,
          ]),
          el("h3", { className: "fg-card-title" }, item.title || "Untitled"),
          isDeal && (dm.sale !== null || dm.isFree)
            ? el("div", { className: "fg-price-row" }, [
                el("span", { className: "fg-price-now" }, dm.isFree ? "Free" : fmtEur(dm.sale)),
                dm.was && dm.sale !== null && dm.was > dm.sale
                  ? el("span", { className: "fg-price-was" }, fmtEur(dm.was))
                  : null,
                dm.was && dm.sale !== null && dm.was > dm.sale
                  ? el("span", { className: "fg-price-save" }, `Save ${fmtEur(dm.was - dm.sale)}`)
                  : null,
              ])
            : summary
            ? el("p", { className: "fg-card-summary" }, summary)
            : null,
          loc
            ? el("div", { className: "fg-card-meta-line" }, [el("span", {}, loc)])
            : null,
          el("div", { className: "fg-card-foot" }, [footLeft, buildFooterActions(item)]),
        ]),
      ]
    );
  }

  function renderJobCard(item) {
    const todayIso = helsinkiTodayIso();
    const fav = safeFaviconUrl(item.action_link);
    const logoBox = el("div", { className: "fg-job-logo" });
    if (fav) {
      logoBox.appendChild(
        el("img", {
          src: fav,
          alt: "",
          loading: "lazy",
          onerror: () => logoBox.replaceChildren(initials(item.organization || item.title)),
        })
      );
    } else {
      logoBox.textContent = initials(item.organization || item.title);
    }

    const dLeft = daysUntil(item.deadline, todayIso);
    const dlLabel = item.deadline
      ? dLeft === 0
        ? "Due today"
        : dLeft === 1
        ? "Due tomorrow"
        : `Deadline ${parseBadgeDate(item.deadline)}`
      : "";
    const isUrgent = dLeft !== null && dLeft >= 0 && dLeft <= 7;

    const tagsRow = el("div", { className: "fg-job-tags" });
    if (dlLabel) {
      tagsRow.appendChild(el("span", { className: `fg-mini-tag${isUrgent ? " is-urgent" : ""}` }, dlLabel));
    }
    if (item.is_remote) tagsRow.appendChild(el("span", { className: "fg-mini-tag" }, "Remote"));
    if (item.price_or_salary) tagsRow.appendChild(el("span", { className: "fg-mini-tag" }, item.price_or_salary));
    (item.tags || []).slice(0, 2).forEach((t) => {
      tagsRow.appendChild(el("span", { className: "fg-mini-tag" }, t.replace(/-/g, " ")));
    });

    const locText = [item.organization, formatCityShort(item)].filter(Boolean).join(" · ");

    return el(
      "article",
      {
        className: "fg-job-card",
        onclick: () => modals.openItemDetail(item),
      },
      [
        el("div", { className: "fg-job-head" }, [
          logoBox,
          el("div", { className: "fg-job-titles" }, [
            el("h3", { className: "fg-job-title" }, item.title || "Open Role"),
            el("div", { className: "fg-job-org" }, [el("span", {}, locText || "Helsinki Region")]),
          ]),
        ]),
        tagsRow.childNodes.length ? tagsRow : null,
        el("div", { className: "fg-card-foot", style: "margin-top:0" }, [
          el("div", { className: "fg-foot-left" }, [
            item.ai_enriched
              ? el("span", { className: "ai-pill", title: "AI-enriched summary · Original source" }, "AI")
              : null,
            el("span", { className: "fg-lang-badge" }, (item.language || "en").toUpperCase()),
          ]),
          buildFooterActions(item),
        ]),
      ]
    );
  }

  function renderNewsCard(item) {
    const summary = pickSummary(item, store.state.profile.preferred_languages);
    const hasImg = Boolean(item.image_url && /^https?:\/\//i.test(item.image_url));
    return el(
      "article",
      {
        className: "fg-news-card",
        onclick: () => modals.openItemDetail(item),
      },
      [
        el("div", { className: "fg-news-body" }, [
          el("div", { className: "fg-card-kicker" }, [
            el("span", { className: "fg-card-kicker-left" }, [
              el("span", { className: "tab-dot", style: `--dot:${CAT_DOT_VAR.NEWS}` }),
              el("span", {}, item.organization || item.source_attribution || "News"),
            ]),
            el("span", { className: "fg-lang-badge" }, (item.language || "fi").toUpperCase()),
          ]),
          el("h3", { className: "fg-card-title", style: "font-size:16px" }, item.title || "Article"),
          summary ? el("p", { className: "fg-card-summary" }, summary) : null,
          el("div", { className: "fg-card-foot", style: "padding-top:6px" }, [
            el("div", { className: "fg-foot-left" }, [
              item.ai_enriched
                ? el("span", { className: "ai-pill", title: "AI-enriched summary · Original source" }, "AI")
                : null,
            ]),
            buildFooterActions(item),
          ]),
        ]),
        hasImg
          ? el("img", {
              src: item.image_url,
              alt: "",
              loading: "lazy",
              className: "fg-news-thumb",
              onerror: (e) => { e.currentTarget.style.display = "none"; },
            })
          : null,
      ]
    );
  }

  function renderSkeletons() {
    const wrap = el("div", { className: "fg-grid" });
    for (let i = 0; i < 6; i++) {
      wrap.appendChild(
        el("div", { className: "fg-skel-card" }, [
          el("div", { className: "fg-skel-block", style: "aspect-ratio:16/10;width:100%" }),
          el("div", { style: "padding:14px 16px;display:flex;flex-direction:column;gap:9px" }, [
            el("div", { className: "fg-skel-block", style: "height:12px;width:40%;border-radius:6px" }),
            el("div", { className: "fg-skel-block", style: "height:18px;width:90%;border-radius:6px" }),
            el("div", { className: "fg-skel-block", style: "height:14px;width:72%;border-radius:6px" }),
          ]),
        ])
      );
    }
    return wrap;
  }

  function renderCalendarView() {
    const s = store.state;
    const todayIso = helsinkiTodayIso();
    const items = s.calendarItems || [];
    const wrap = el("div", { style: "display:flex;flex-direction:column;gap:18px" });

    // Ongoing multi-day strip
    const ongoing = items.filter((it) => isOngoingMultiDay(it, todayIso));
    if (ongoing.length) {
      wrap.appendChild(
        el("div", { className: "fg-ongoing-wrap" }, [
          el("h2", { className: "fg-section-title" }, `Ongoing & Multi-Day (${ongoing.length})`),
          el(
            "div",
            { className: "fg-ongoing-strip" },
            ongoing.slice(0, 12).map((it) =>
              el(
                "button",
                {
                  type: "button",
                  className: "fg-ongoing-card",
                  onclick: () => modals.openItemDetail(it),
                },
                [
                  el("span", { style: "font-size:11px;font-weight:700;color:var(--cat-event)" }, formatDateRange(it)),
                  el("span", { style: "font-family:var(--font-heading);font-weight:600;font-size:14.5px;color:var(--text)" }, it.title),
                  el("span", { style: "font-size:12px;color:var(--muted-readable)" }, formatCityShort(it) || it.organization || ""),
                ]
              )
            )
          ),
        ])
      );
    }

    // Group non-ongoing by YYYY-MM-DD
    const byDay = new Map();
    for (const it of items) {
      if (isOngoingMultiDay(it, todayIso)) continue;
      const d = (it.event_date || "").slice(0, 10);
      if (!d) continue;
      if (!byDay.has(d)) byDay.set(d, []);
      byDay.get(d).push(it);
    }

    const ym = s.calendarMonth || todayIso.slice(0, 7);
    const [y, m] = ym.split("-").map(Number);
    const firstDow = (new Date(Date.UTC(y, m - 1, 1)).getUTCDay() + 6) % 7; // Mon=0
    const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
    const selectedDay = s.selectedCalendarDay || (todayIso.startsWith(ym) ? todayIso : `${ym}-01`);

    const calGrid = el("div", { className: "fg-cal-grid" });
    ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].forEach((d) =>
      calGrid.appendChild(el("div", { className: "fg-cal-dow" }, d))
    );
    for (let i = 0; i < firstDow; i++) {
      calGrid.appendChild(el("div", { className: "fg-cal-day is-empty" }));
    }
    for (let day = 1; day <= daysInMonth; day++) {
      const iso = `${ym}-${String(day).padStart(2, "0")}`;
      const cnt = byDay.get(iso)?.length || 0;
      calGrid.appendChild(
        el(
          "button",
          {
            type: "button",
            className: `fg-cal-day${iso === todayIso ? " is-today" : ""}${iso === selectedDay ? " is-selected" : ""}`,
            onclick: () => {
              store.state.selectedCalendarDay = iso;
              renderContent();
            },
          },
          [
            el("span", { className: "fg-cal-day-num" }, String(day)),
            cnt > 0
              ? el("span", { className: "fg-cal-dots" }, [
                  el("span", { className: "fg-cal-dot" }),
                  el("span", {}, String(cnt)),
                ])
              : el("span"),
          ]
        )
      );
    }

    wrap.appendChild(
      el("div", { className: "fg-cal-panel" }, [
        el("div", { className: "fg-cal-head" }, [
          el(
            "button",
            {
              type: "button",
              className: "btn-secondary",
              style: "height:32px;padding:0 12px;font-size:12px",
              onclick: () => store.loadCalendarMonth(shiftMonthYm(ym, -1)),
            },
            "← Prev"
          ),
          el("h2", { className: "fg-cal-month" }, formatMonthTitle(ym)),
          el(
            "button",
            {
              type: "button",
              className: "btn-secondary",
              style: "height:32px;padding:0 12px;font-size:12px",
              onclick: () => store.loadCalendarMonth(shiftMonthYm(ym, 1)),
            },
            "Next →"
          ),
        ]),
        calGrid,
      ])
    );

    const dayEvents = byDay.get(selectedDay) || [];
    wrap.appendChild(
      el("h2", { className: "fg-section-title" }, `${parseBadgeDate(selectedDay)} · ${dayEvents.length} event${dayEvents.length === 1 ? "" : "s"}`)
    );
    if (dayEvents.length) {
      wrap.appendChild(el("div", { className: "fg-grid" }, dayEvents.map(renderVisualCard)));
    } else {
      wrap.appendChild(
        el("div", { className: "fg-empty" }, [
          el("h3", {}, "Quiet day"),
          el("p", {}, "No single-day events scheduled on this date. Pick another highlighted day or check ongoing events above."),
        ])
      );
    }
    return wrap;
  }

  function renderContent() {
    const s = store.state;
    contentSlot.replaceChildren();
    loadMoreSlot.replaceChildren();

    if (s.tab === "EVENT" && s.eventsLayout === "calendar") {
      contentSlot.appendChild(renderCalendarView());
      return;
    }

    if (s.loading && !s.items.length) {
      contentSlot.appendChild(renderSkeletons());
      return;
    }

    if (s.error) {
      contentSlot.appendChild(
        el("div", { className: "fg-empty" }, [
          el("h3", {}, "Could not reach Decife API"),
          el("p", {}, s.error),
          el(
            "button",
            {
              type: "button",
              className: "btn-primary",
              onclick: () => store.loadItems({ reset: true }),
            },
            "Retry"
          ),
        ])
      );
      return;
    }

    const visible = store.getVisibleItems();
    if (!visible.length) {
      const feedbackBtn = s.q
        ? el(
            "button",
            {
              type: "button",
              className: "btn-primary",
              onclick: async (e) => {
                const btn = e.currentTarget;
                btn.disabled = true;
                try {
                  await sendSearchFeedback(s.q, 0, "Logged from Flagship empty state");
                  btn.textContent = "Requested — thank you!";
                } catch {
                  btn.disabled = false;
                  modals.showToast("Could not log request right now.");
                }
              },
            },
            `Request “${s.q.slice(0, 32)}” source`
          )
        : null;

      contentSlot.appendChild(
        el("div", { className: "fg-empty" }, [
          el("h3", {}, s.tab === "SAVED" ? "No saved bookmarks yet" : "Nothing matches those filters"),
          el(
            "p",
            {},
            s.tab === "SAVED"
              ? "Bookmark any event, job, deal, or opportunity to keep it right here."
              : "Try clearing a filter, switching categories, or requesting a new Helsinki source."
          ),
          el("div", { style: "display:flex;flex-wrap:wrap;gap:8px;justify-content:center" }, [
            feedbackBtn,
            el(
              "button",
              {
                type: "button",
                className: "btn-secondary",
                onclick: () => {
                  searchInput.value = "";
                  store.resetFilters();
                },
              },
              "Reset filters"
            ),
          ]),
        ])
      );
      return;
    }

    if (s.tab === "JOB") {
      contentSlot.appendChild(el("div", { className: "fg-jobs-grid" }, visible.map(renderJobCard)));
    } else if (s.tab === "NEWS") {
      contentSlot.appendChild(el("div", { className: "fg-news-grid" }, visible.map(renderNewsCard)));
    } else {
      contentSlot.appendChild(el("div", { className: "fg-grid" }, visible.map(renderVisualCard)));
    }

    // Load more (enabled for signed-out FOR_YOU too — fixes FE-1)
    if (s.tab !== "SAVED" && s.items.length < s.total) {
      const remaining = s.total - s.items.length;
      loadMoreSlot.appendChild(
        el(
          "button",
          {
            type: "button",
            className: "btn-secondary",
            disabled: s.loading,
            onclick: () => store.loadItems({ reset: false }),
          },
          s.loading ? "Loading…" : `Load more (${remaining} left)`
        )
      );
    }
  }

  function renderAll() {
    if (document.activeElement !== searchInput && searchInput.value !== (store.state.q || "")) {
      searchInput.value = store.state.q || "";
      searchClearBtn.hidden = !searchInput.value;
      searchKbd.hidden = Boolean(searchInput.value);
    }
    syncHeaderChrome();
    renderBriefing();
    renderTabs();
    renderFilterBar();
    renderContent();
  }

  function onLogoChange(e) {
    const next = e.detail?.edition;
    if (next && VALID_LOGOS.has(next)) {
      activeLogo = next;
      logoLink.replaceChildren(...renderFlagshipLogo(activeLogo));
    }
  }

  function onKeyDown(e) {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
      e.preventDefault();
      searchInput.focus();
      searchInput.select();
    } else if (e.key === "/" && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName || "")) {
      e.preventDefault();
      searchInput.focus();
    } else if (e.key === "Escape" && popoverOpen) {
      closePopover();
      searchInput.blur();
    }
  }

  window.addEventListener("decife:logo-change", onLogoChange);
  window.addEventListener("keydown", onKeyDown);

  const shell = el("div", { className: "fg-shell" }, [header, main, footer, mobileNav]);
  rootEl.appendChild(shell);

  renderAll();
  const unsub = store.subscribe(() => renderAll());
  clockTimer = setInterval(() => {
    if (isBriefingVisible(store.state)) renderBriefing();
  }, 60_000);

  return () => {
    unsub();
    window.removeEventListener("decife:logo-change", onLogoChange);
    window.removeEventListener("keydown", onKeyDown);
    if (clockTimer) clearInterval(clockTimer);
  };
}
