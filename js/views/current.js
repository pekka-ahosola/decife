// Decife Public Beta v0.1 — View 1: v0.1 Current (Fixed)
// Refined MANIFEST calm grid, Sea/Land/Void wallpaper glass, and FE-1..6 / DATA-2 / DATA-5 / DATA-13 fixes.

import { getIcsUrl } from "../api.js";
import {
  CATEGORY_LABELS,
  CATEGORY_ORDER,
  CAT_DOT_VAR,
  CAT_SINGULAR,
  ICONS,
  canAddToCalendar,
  el,
  formatDateRange,
  formatLocation,
  formatPrice,
  getGreeting,
  helsinkiClockString,
  helsinkiTodayIso,
  initials,
  isOngoingMultiDay,
  pickSummary,
  renderLogoImg,
  safeExternalUrl,
  svgIcon,
} from "../core/format.js";

const CITIES = [
  ["", "All areas"],
  ["Helsinki", "Helsinki"],
  ["Espoo", "Espoo"],
  ["Vantaa", "Vantaa"],
  ["Online", "Online"],
];

const NAV_TABS = ["FOR_YOU", ...CATEGORY_ORDER];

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

function extractLivePills(state) {
  const s = state.suggestions || {};
  const counts = s.counts || s;
  const pills = [];

  const todayEvents =
    counts.events_today ?? counts.today_events ?? s.events_today ?? s.today_events ?? null;
  const weekDeadlines =
    counts.week_job_deadlines ??
    s.week_job_deadlines ??
    counts.deadlines_this_week ??
    counts.week_deadlines ??
    s.deadlines_this_week ??
    null;
  const activeDeals =
    counts.active_deals ?? counts.deals_active ?? s.active_deals ?? state.categories?.DEAL ?? null;

  if (typeof todayEvents === "number" && todayEvents > 0) {
    pills.push({
      label: `Today: ${todayEvents} ${todayEvents === 1 ? "event" : "events"}`,
      dot: CAT_DOT_VAR.EVENT,
      filters: { tab: "EVENT", timeframe: "today" },
    });
  }
  if (typeof weekDeadlines === "number" && weekDeadlines > 0) {
    const isJobMetric =
      typeof (counts.week_job_deadlines ?? s.week_job_deadlines) === "number";
    pills.push({
      label: `${weekDeadlines} ${isJobMetric ? "job " : ""}${weekDeadlines === 1 ? "deadline" : "deadlines"} this week`,
      dot: isJobMetric ? CAT_DOT_VAR.JOB : CAT_DOT_VAR.OPPORTUNITY,
      filters: { tab: isJobMetric ? "JOB" : "OPPORTUNITY", timeframe: "week" },
    });
  }
  if (typeof activeDeals === "number" && activeDeals > 0) {
    pills.push({
      label: `${activeDeals} active ${activeDeals === 1 ? "deal" : "deals"}`,
      dot: CAT_DOT_VAR.DEAL,
      filters: { tab: "DEAL", timeframe: "" },
    });
  }
  return pills;
}

export function mount(rootEl, store, modals) {
  rootEl.replaceChildren();

  let clockTimer = null;

  // Header controls
  const searchInput = el("input", {
    type: "search",
    className: "cur-search-input",
    placeholder: "Search events, jobs, deals, Helsinki…",
    "aria-label": "Search Decife",
    value: store.state.q || "",
  });

  const searchClearBtn = el(
    "button",
    {
      type: "button",
      className: "cur-search-clear",
      "aria-label": "Clear search",
      hidden: !store.state.q,
      onclick: () => {
        searchInput.value = "";
        searchClearBtn.hidden = true;
        searchKbd.hidden = false;
        if (store.state.q) {
          store.setFilters({ q: "" }, { push: true });
        } else {
          searchInput.focus();
        }
      },
    },
    "×"
  );

  const searchKbd = el("kbd", { className: "cur-search-kbd", hidden: Boolean(store.state.q) }, "/");

  searchInput.addEventListener("input", () => {
    const hasVal = Boolean(searchInput.value);
    searchClearBtn.hidden = !hasVal;
    searchKbd.hidden = hasVal;
  });

  const searchForm = el(
    "form",
    {
      className: "cur-search-form",
      role: "search",
      onsubmit: (e) => {
        e.preventDefault();
        const nextQ = searchInput.value.trim();
        store.setFilters({ q: nextQ }, { push: true });
      },
    },
    [
      el("span", { className: "cur-search-icon" }, svgIcon(ICONS.search, 16)),
      searchInput,
      searchClearBtn,
      searchKbd,
    ]
  );

  const savedBadge = el("span", { className: "cur-badge-count", hidden: true }, "0");
  const savedBtn = el(
    "button",
    {
      type: "button",
      className: "cur-icon-btn",
      title: "Saved items",
      "aria-label": "Saved items",
      onclick: () => {
        const nextTab = store.state.tab === "SAVED" ? "FOR_YOU" : "SAVED";
        store.setFilters({ tab: nextTab }, { push: true });
      },
    },
    [svgIcon(ICONS.bookmark, 17), savedBadge]
  );

  const settingsBtn = el(
    "button",
    {
      type: "button",
      className: "cur-icon-btn",
      title: "Settings",
      "aria-label": "Settings",
      onclick: () => modals.openSettingsModal(),
    },
    svgIcon(ICONS.settings, 17)
  );

  const authBtn = el("button", { type: "button", className: "cur-auth-btn" }, "Sign in");

  const headerEl = el("header", { className: "cur-header" }, [
    el("div", { className: "cur-header-inner" }, [
      el(
        "a",
        {
          href: "/",
          className: "cur-brand-link",
          "aria-label": "Decife Home",
          onclick: (e) => {
            e.preventDefault();
            searchInput.value = "";
            searchClearBtn.hidden = true;
            searchKbd.hidden = false;
            store.setFilters(
              {
                tab: "FOR_YOU",
                q: "",
                city: "",
                district: "",
                freeOnly: false,
                isRemote: false,
                timeframe: "",
                lang: "",
                sort: "",
              },
              { push: true }
            );
          },
        },
        renderLogoImg("cur-brand-logo", 108, 24)
      ),
      searchForm,
      el("div", { className: "cur-header-actions" }, [savedBtn, settingsBtn, authBtn]),
    ]),
    el("nav", { className: "cur-tabs-bar", "aria-label": "Categories" }, [
      el("div", { className: "cur-tabs-inner" }),
    ]),
  ]);

  const tabsInner = headerEl.querySelector(".cur-tabs-inner");

  // Hero (FE-6 compact single-line greeting + live count strip + Personalize)
  const heroGreetingLine = el("p", { className: "cur-hero-greeting-line" });
  const heroLiveStrip = el("div", { className: "cur-hero-live-strip" });
  const personalizeBtn = el(
    "button",
    {
      type: "button",
      className: "cur-pill-btn",
      onclick: () => modals.openOnboardingModal(),
    },
    "Personalize"
  );

  const heroSection = el("section", { className: "cur-hero", "aria-label": "Daily summary" }, [
    el("div", { className: "cur-hero-left" }, [heroGreetingLine, heroLiveStrip]),
    personalizeBtn,
  ]);

  // Toolbar
  const sectionHeading = el("h1", { className: "cur-section-heading" }, "For You");
  const sectionCaption = el("p", { className: "cur-section-caption" }, "Today's picks");

  const citySelect = el(
    "select",
    {
      className: "cur-select",
      "aria-label": "Filter by area",
      onchange: () => {
        store.setFilters({ city: citySelect.value }, { push: true });
        if (store.state.tab === "EVENT" && store.state.eventsLayout === "calendar") {
          store.loadCalendarMonth(store.state.calendarMonth);
        }
      },
    },
    CITIES.map(([val, label]) => el("option", { value: val }, label))
  );

  const freeChip = el(
    "button",
    {
      type: "button",
      className: "cur-toggle-chip",
      "aria-pressed": "false",
      onclick: () => {
        store.setFilters({ freeOnly: !store.state.freeOnly }, { push: true });
        if (store.state.tab === "EVENT" && store.state.eventsLayout === "calendar") {
          store.loadCalendarMonth(store.state.calendarMonth);
        }
      },
    },
    "Free only"
  );

  const remoteChip = el(
    "button",
    {
      type: "button",
      className: "cur-toggle-chip",
      "aria-pressed": "false",
      onclick: () => {
        store.setFilters({ isRemote: !store.state.isRemote }, { push: true });
      },
    },
    "Remote"
  );

  const cardsSegBtn = el(
    "button",
    {
      type: "button",
      className: "cur-seg-btn active",
      onclick: () => {
        store.state.eventsLayout = "cards";
        renderToolbar();
        renderFeed();
      },
    },
    "Cards"
  );
  const calSegBtn = el(
    "button",
    {
      type: "button",
      className: "cur-seg-btn",
      onclick: () => {
        store.state.eventsLayout = "calendar";
        renderToolbar();
        renderFeed();
        store.loadCalendarMonth(store.state.calendarMonth);
      },
    },
    "Calendar"
  );
  const layoutControl = el(
    "div",
    { className: "cur-segmented", role: "group", "aria-label": "Events layout", hidden: true },
    [cardsSegBtn, calSegBtn]
  );

  const toolbarEl = el("div", { className: "cur-toolbar" }, [
    el("div", { className: "cur-toolbar-left" }, [sectionHeading, sectionCaption]),
    el("div", { className: "cur-toolbar-right" }, [citySelect, freeChip, remoteChip, layoutControl]),
  ]);

  const activeFilterStrip = el("div", { className: "cur-active-filters", hidden: true });
  const feedArea = el("div", { className: "cur-feed-area" });
  const loadMoreWrap = el("div", { className: "cur-load-more-wrap", hidden: true });

  const mainEl = el("main", { className: "cur-main" }, [
    heroSection,
    toolbarEl,
    activeFilterStrip,
    feedArea,
    loadMoreWrap,
  ]);

  const footerEl = el("footer", { className: "cur-footer" }, [
    el("div", { className: "cur-footer-inner" }, [
      el("span", {}, "Decife Public Beta v0.1 · Calm Helsinki, Espoo & Vantaa discovery"),
      el("div", { className: "cur-footer-links" }, [
        el("a", { href: "/about" }, "About"),
        el("a", { href: "/privacy" }, "Privacy"),
      ]),
    ]),
  ]);

  // Mobile bottom navigation (< 768px)
  const mobileNavBtns = new Map();
  function openMobileMoreSheet() {
    const isSignedIn = Boolean(store.state.session);
    const items = [
      {
        label: "Opportunities",
        dot: CAT_DOT_VAR.OPPORTUNITY,
        count: store.state.categories.OPPORTUNITY,
        action: () => {
          modals.closeModal();
          store.setFilters({ tab: "OPPORTUNITY" }, { push: true });
        },
      },
      {
        label: "News",
        dot: CAT_DOT_VAR.NEWS,
        count: store.state.categories.NEWS,
        action: () => {
          modals.closeModal();
          store.setFilters({ tab: "NEWS" }, { push: true });
        },
      },
      {
        label: "Saved",
        icon: ICONS.bookmark,
        count: isSignedIn ? store.state.savedIds.size : null,
        action: () => {
          modals.closeModal();
          store.setFilters({ tab: "SAVED" }, { push: true });
        },
      },
      {
        label: "Personalize feed",
        action: () => {
          modals.closeModal();
          modals.openOnboardingModal();
        },
      },
      {
        label: "Settings",
        icon: ICONS.settings,
        action: () => {
          modals.closeModal();
          modals.openSettingsModal();
        },
      },
      {
        label: isSignedIn ? `Account (${store.state.profile.display_name || store.state.session.user.email})` : "Sign in",
        action: () => {
          modals.closeModal();
          if (isSignedIn) modals.openSettingsModal("Advanced");
          else modals.openAuthModal();
        },
      },
    ];

    modals.openModal(
      el("div", { className: "cur-mobile-sheet" }, [
        el("div", { className: "modal-header" }, [
          el("h2", { className: "modal-title" }, "More"),
          el(
            "button",
            { type: "button", className: "modal-close", "aria-label": "Close", onclick: () => modals.closeModal() },
            "×"
          ),
        ]),
        el(
          "div",
          { className: "cur-sheet-list" },
          items.map((opt) =>
            el(
              "button",
              {
                type: "button",
                className: "cur-sheet-item",
                onclick: opt.action,
              },
              [
                el("span", { className: "cur-sheet-item-left" }, [
                  opt.dot ? el("span", { className: "tab-dot", style: `--dot:${opt.dot}` }) : null,
                  opt.icon ? svgIcon(opt.icon, 16) : null,
                  el("span", {}, opt.label),
                ]),
                typeof opt.count === "number"
                  ? el("span", { className: "cur-sheet-count" }, String(opt.count))
                  : null,
              ]
            )
          )
        ),
      ])
    );
  }

  const mobileNavSpec = [
    ["FOR_YOU", "Home", ICONS.search],
    ["EVENT", "Events", ICONS.calendar],
    ["JOB", "Jobs", ICONS.briefcase],
    ["DEAL", "Deals", ICONS.bookmark],
    ["MORE", "More", ICONS.more],
  ];

  const mobileNav = el(
    "nav",
    { className: "cur-mobile-nav", "aria-label": "Mobile navigation" },
    mobileNavSpec.map(([key, label, icon]) => {
      const btn = el(
        "button",
        {
          type: "button",
          className: "cur-mobile-nav-btn",
          onclick: () => {
            if (key === "MORE") openMobileMoreSheet();
            else store.setFilters({ tab: key }, { push: true });
          },
        },
        [svgIcon(icon, 18), el("span", {}, label)]
      );
      mobileNavBtns.set(key, btn);
      return btn;
    })
  );

  const shell = el("div", { className: "cur-shell" }, [headerEl, mainEl, footerEl, mobileNav]);
  rootEl.appendChild(shell);

  /* ==================== RENDER HELPERS ==================== */
  function renderHeader() {
    if (document.activeElement !== searchInput && searchInput.value !== (store.state.q || "")) {
      searchInput.value = store.state.q || "";
      searchClearBtn.hidden = !searchInput.value;
      searchKbd.hidden = Boolean(searchInput.value);
    }

    const savedCount = store.state.savedIds.size;
    savedBadge.textContent = String(savedCount);
    savedBadge.hidden = savedCount === 0;
    savedBtn.classList.toggle("active", store.state.tab === "SAVED");

    authBtn.replaceChildren();
    if (store.state.session) {
      const label =
        store.state.profile.display_name ||
        (store.state.session.user?.email ? store.state.session.user.email.split("@")[0] : "Account");
      authBtn.className = "cur-auth-btn signed-in";
      authBtn.appendChild(el("span", { className: "cur-avatar-dot" }, initials(label).slice(0, 1)));
      authBtn.appendChild(el("span", {}, label));
      authBtn.onclick = () => modals.openSettingsModal("Personal");
    } else {
      authBtn.className = "cur-auth-btn";
      authBtn.textContent = "Sign in";
      authBtn.onclick = () => modals.openAuthModal();
    }
  }

  function renderTabs() {
    tabsInner.replaceChildren(
      ...NAV_TABS.map((cat) => {
        const isActive = store.state.tab === cat;
        const count = cat !== "FOR_YOU" ? store.state.categories[cat] : null;
        return el(
          "button",
          {
            type: "button",
            className: `cur-tab-btn${isActive ? " active" : ""}`,
            "aria-pressed": isActive ? "true" : "false",
            onclick: () => {
              store.setFilters({ tab: cat }, { push: true });
              if (cat === "EVENT" && store.state.eventsLayout === "calendar") {
                store.loadCalendarMonth(store.state.calendarMonth);
              }
            },
          },
          [
            cat !== "FOR_YOU" && CAT_DOT_VAR[cat]
              ? el("span", { className: "tab-dot", style: `--dot: ${CAT_DOT_VAR[cat]}` })
              : null,
            el("span", {}, CATEGORY_LABELS[cat] || cat),
            typeof count === "number" ? el("span", { className: "cur-tab-count" }, String(count)) : null,
          ]
        );
      })
    );

    for (const [key, btn] of mobileNavBtns.entries()) {
      const active =
        key === "MORE"
          ? ["OPPORTUNITY", "NEWS", "SAVED"].includes(store.state.tab)
          : store.state.tab === key;
      btn.classList.toggle("active", active);
    }
  }

  function renderHero() {
    const greeting = getGreeting(store.state.profile.display_name || "");
    const clock = helsinkiClockString();
    const w = store.state.weather;
    const weatherSeg = w ? ` · ${w.temp}°C ${w.label} (${w.city})` : "";
    heroGreetingLine.textContent = `${greeting} · ${clock}${weatherSeg}`;

    const pills = extractLivePills(store.state);
    heroLiveStrip.replaceChildren(
      ...pills.map((p) =>
        el(
          "button",
          {
            type: "button",
            className: "cur-live-pill",
            onclick: () => store.setFilters(p.filters, { push: true }),
          },
          [
            el("span", { className: "tab-dot", style: `--dot: ${p.dot}` }),
            el("span", {}, p.label),
          ]
        )
      )
    );
    heroLiveStrip.hidden = pills.length === 0;
  }

  function renderToolbar() {
    const { tab, q, city, freeOnly, isRemote, timeframe, loading, total, session, profile, eventsLayout } =
      store.state;
    const hasFilter = Boolean(q || city || freeOnly || isRemote || timeframe);

    if (tab === "FOR_YOU" && !hasFilter) {
      sectionHeading.textContent = "For You";
      if (loading) {
        sectionCaption.textContent = "Loading picks…";
      } else if (session && profile.onboarding_completed_at) {
        sectionCaption.textContent = "Personalized for your interests";
      } else {
        sectionCaption.textContent = "Today's picks";
      }
    } else if (tab === "SAVED") {
      sectionHeading.textContent = "Saved";
      if (!session) {
        sectionCaption.textContent = "Sign in to access your bookmarks";
      } else if (loading) {
        sectionCaption.textContent = "Loading bookmarks…";
      } else {
        sectionCaption.textContent = `${total} ${total === 1 ? "bookmark" : "bookmarks"}`;
      }
    } else {
      sectionHeading.textContent = q && tab === "FOR_YOU" ? `Results for “${q}”` : CATEGORY_LABELS[tab] || tab;
      if (loading) {
        sectionCaption.textContent = "Updating…";
      } else if (tab === "EVENT" && eventsLayout === "calendar") {
        sectionCaption.textContent = `${formatMonthTitle(store.state.calendarMonth)} · Events calendar`;
      } else {
        sectionCaption.textContent = `${total} ${total === 1 ? "listing" : "listings"}`;
      }
    }

    citySelect.value = city || "";
    freeChip.classList.toggle("active", Boolean(freeOnly));
    freeChip.setAttribute("aria-pressed", freeOnly ? "true" : "false");
    remoteChip.classList.toggle("active", Boolean(isRemote));
    remoteChip.setAttribute("aria-pressed", isRemote ? "true" : "false");

    const showLayout = tab === "EVENT";
    layoutControl.hidden = !showLayout;
    cardsSegBtn.classList.toggle("active", eventsLayout !== "calendar");
    calSegBtn.classList.toggle("active", eventsLayout === "calendar");

    // Active timeframe/q chips
    const chips = [];
    if (q) {
      chips.push(
        el("button", {
          type: "button",
          className: "cur-filter-chip",
          onclick: () => {
            searchInput.value = "";
            searchClearBtn.hidden = true;
            searchKbd.hidden = false;
            store.setFilters({ q: "" }, { push: true });
          },
        }, [`Search: ${q}`, el("span", { "aria-hidden": "true" }, "×")])
      );
    }
    if (timeframe) {
      chips.push(
        el("button", {
          type: "button",
          className: "cur-filter-chip",
          onclick: () => store.setFilters({ timeframe: "" }, { push: true }),
        }, [`Time: ${timeframe}`, el("span", { "aria-hidden": "true" }, "×")])
      );
    }
    if (chips.length) {
      activeFilterStrip.replaceChildren(...chips);
      activeFilterStrip.hidden = false;
    } else {
      activeFilterStrip.replaceChildren();
      activeFilterStrip.hidden = true;
    }
  }

  function createCardMedia(item) {
    const imgUrl = safeExternalUrl(item.image_url);
    const priceText = formatPrice(item);
    const dotColor = CAT_DOT_VAR[item.category] || "var(--text)";
    const isJob = item.category === "JOB";

    // FE-5: Compact job cards when no image_url (40x40 monogram tile beside title/org, no giant banner)
    if (!imgUrl && isJob) {
      return el(
        "div",
        {
          className: "cur-job-head",
          onclick: () => modals.openItemDetail(item),
        },
        [
          el("div", { className: "cur-job-tile" }, initials(item.organization || item.title)),
          el("div", { className: "cur-job-head-info" }, [
            el("span", { className: "cur-job-org" }, item.organization || "Role"),
            el("div", { className: "cur-job-badges" }, [
              el("span", { className: "cur-inline-cat" }, [
                el("span", { className: "tab-dot", style: `--dot: ${dotColor}` }),
                "Job",
              ]),
              priceText ? el("span", { className: "cur-inline-price" }, priceText) : null,
            ]),
          ]),
        ]
      );
    }

    if (!imgUrl) {
      return el(
        "div",
        {
          className: "cur-compact-head",
          onclick: () => modals.openItemDetail(item),
        },
        [
          el("div", { className: "cur-compact-tile" }, initials(item.organization || item.title)),
          el("div", { className: "cur-compact-info" }, [
            el("span", { className: "cur-inline-cat" }, [
              el("span", { className: "tab-dot", style: `--dot: ${dotColor}` }),
              CAT_SINGULAR[item.category] || item.category,
            ]),
            item.organization ? el("span", { className: "cur-compact-org" }, item.organization) : null,
          ]),
          priceText ? el("span", { className: "cur-inline-price" }, priceText) : null,
        ]
      );
    }

    const wrap = el("div", {
      className: "cur-card-media",
      onclick: () => modals.openItemDetail(item),
    });
    const blurImg = el("img", {
      className: "cur-card-media-blur",
      src: imgUrl,
      alt: "",
      loading: "lazy",
      referrerpolicy: "no-referrer",
      "aria-hidden": "true",
    });
    const mainImg = el("img", {
      className: "cur-card-media-img",
      src: imgUrl,
      alt: item.title || "Listing image",
      loading: "lazy",
      referrerpolicy: "no-referrer",
    });

    mainImg.addEventListener("load", () => {
      if (mainImg.naturalWidth && mainImg.naturalHeight && mainImg.naturalHeight / mainImg.naturalWidth > 0.85) {
        wrap.classList.add("is-poster");
      }
    });
    mainImg.addEventListener("error", () => {
      const fallback = createCardMedia({ ...item, image_url: null });
      wrap.replaceWith(fallback);
    });
    blurImg.addEventListener("error", () => blurImg.remove());

    wrap.appendChild(blurImg);
    wrap.appendChild(mainImg);
    wrap.appendChild(
      el("span", { className: "cur-media-badge" }, [
        el("span", { className: "tab-dot", style: `--dot: ${dotColor}` }),
        CAT_SINGULAR[item.category] || item.category,
      ])
    );
    if (priceText) {
      wrap.appendChild(el("span", { className: "cur-media-price" }, priceText));
    }
    return wrap;
  }

  function renderCard(item) {
    const isSaved = store.state.savedIds.has(item.id);
    const hasImage = Boolean(safeExternalUrl(item.image_url));
    const dateText = formatDateRange(item);
    const locText = formatLocation(item);
    const summaryText = pickSummary(item, store.state.profile.preferred_languages);
    const openHref = safeExternalUrl(item.action_link);
    const showCal = canAddToCalendar(item);

    const bookmarkIcon = svgIcon(ICONS.bookmark, 15);
    if (isSaved) bookmarkIcon.setAttribute("fill", "currentColor");

    const chips = [];
    if (item.is_k18) {
      chips.push(el("span", { className: "k18-pill" }, "18+"));
    }
    if (item.series_count > 1) {
      chips.push(el("span", { className: "meta-pill cur-series-pill" }, `${item.series_count} dates`));
    }
    if (item.ai_enriched) {
      chips.push(
        el(
          "span",
          {
            className: "ai-pill",
            title: "Summary and tags assisted by AI (EU AI Act Art. 50)",
          },
          "AI"
        )
      );
    }

    const cardBodyChildren = [];
    if (hasImage && item.organization) {
      cardBodyChildren.push(
        el("div", { className: "cur-card-eyebrow" }, [
          el("span", { className: "cur-eyebrow-org" }, item.organization),
          item.language ? el("span", { className: "cur-eyebrow-lang" }, item.language.toUpperCase()) : null,
        ])
      );
    }

    cardBodyChildren.push(
      el(
        "h2",
        {
          className: "cur-card-title",
          onclick: () => modals.openItemDetail(item),
        },
        item.title
      )
    );

    if (summaryText) {
      cardBodyChildren.push(el("p", { className: "cur-card-summary" }, summaryText));
    }

    if (locText || dateText) {
      cardBodyChildren.push(
        el("div", { className: "cur-card-meta" }, [
          locText ? el("span", { className: "cur-meta-item" }, locText) : null,
          dateText ? el("span", { className: "cur-meta-item cur-meta-date" }, dateText) : null,
        ])
      );
    }

    if (chips.length) {
      cardBodyChildren.push(el("div", { className: "cur-card-chips" }, chips));
    }

    if (Array.isArray(item.match_reasons) && item.match_reasons.length) {
      cardBodyChildren.push(
        el(
          "div",
          { className: "cur-match-reasons" },
          item.match_reasons.slice(0, 2).map((r) => el("span", { className: "cur-reason-pill" }, r))
        )
      );
    }

    const moreBtn = el(
      "button",
      {
        type: "button",
        className: "cur-card-action-btn",
        title: "More actions",
        "aria-label": "More actions",
        dataset: { popoverTrigger: "1" },
        onclick: (e) => {
          e.stopPropagation();
          modals.openCardMenu(moreBtn, item);
        },
      },
      svgIcon(ICONS.more, 15)
    );

    return el("article", { className: "cur-card", dataset: { itemId: String(item.id) } }, [
      createCardMedia(item),
      el("div", { className: "cur-card-body" }, cardBodyChildren),
      el("div", { className: "cur-card-footer" }, [
        el("div", { className: "cur-card-actions-left" }, [
          el(
            "button",
            {
              type: "button",
              className: `cur-card-action-btn${isSaved ? " active" : ""}`,
              title: isSaved ? "Remove bookmark" : "Save bookmark",
              "aria-label": isSaved ? "Remove bookmark" : "Save bookmark",
              onclick: () => store.toggleSave(item),
            },
            bookmarkIcon
          ),
          showCal
            ? el(
                "a",
                {
                  className: "cur-card-action-btn",
                  href: getIcsUrl(item.id),
                  download: `decife-item-${item.id}.ics`,
                  title: "Add to calendar (.ics)",
                  "aria-label": "Add to calendar (.ics)",
                  onclick: () => store.markCalendarAdd(item),
                },
                svgIcon(ICONS.calendar, 15)
              )
            : null,
          el(
            "button",
            {
              type: "button",
              className: "cur-card-action-btn",
              title: "Not interested",
              "aria-label": "Not interested",
              onclick: () => store.dismissItem(item),
            },
            svgIcon(ICONS.eyeOff, 14)
          ),
          moreBtn,
        ]),
        openHref
          ? el(
              "a",
              {
                className: "cur-card-open-link",
                href: openHref,
                target: "_blank",
                rel: "noopener noreferrer",
              },
              ["Open", svgIcon(ICONS.external, 13)]
            )
          : null,
      ]),
    ]);
  }

  function renderCalendar() {
    const ym = store.state.calendarMonth || helsinkiTodayIso().slice(0, 7);
    const todayIso = helsinkiTodayIso();
    const calItems = store.state.calendarItems || [];

    const ongoing = calItems.filter((it) => isOngoingMultiDay(it, todayIso));
    const ongoingIds = new Set(ongoing.map((it) => it.id));

    const byDay = new Map();
    for (const it of calItems) {
      if (!it.event_date) continue;
      const dayKey = it.event_date.slice(0, 10);
      if (ongoingIds.has(it.id) && dayKey < `${ym}-01`) continue;
      if (!byDay.has(dayKey)) byDay.set(dayKey, []);
      byDay.get(dayKey).push(it);
    }

    const [y, m] = ym.split("-").map(Number);
    const firstDay = new Date(Date.UTC(y, m - 1, 1));
    const leadingBlanks = (firstDay.getUTCDay() + 6) % 7; // Mon=0..Sun=6
    const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();

    const controls = el("div", { className: "cur-cal-header" }, [
      el("h2", { className: "cur-cal-month-title" }, formatMonthTitle(ym)),
      el("div", { className: "cur-cal-nav" }, [
        el(
          "button",
          {
            type: "button",
            className: "btn-secondary cur-cal-nav-btn",
            onclick: () => {
              store.state.selectedCalendarDay = "";
              store.loadCalendarMonth(shiftMonthYm(ym, -1));
            },
          },
          "← Prev"
        ),
        el(
          "button",
          {
            type: "button",
            className: "btn-secondary cur-cal-nav-btn",
            onclick: () => {
              store.state.selectedCalendarDay = todayIso;
              store.loadCalendarMonth(todayIso.slice(0, 7));
            },
          },
          "Today"
        ),
        el(
          "button",
          {
            type: "button",
            className: "btn-secondary cur-cal-nav-btn",
            onclick: () => {
              store.state.selectedCalendarDay = "";
              store.loadCalendarMonth(shiftMonthYm(ym, 1));
            },
          },
          "Next →"
        ),
      ]),
    ]);

    const ongoingStrip = ongoing.length
      ? el("div", { className: "cur-cal-panel cur-cal-ongoing" }, [
          el("div", { className: "cur-cal-ongoing-label" }, `Ongoing exhibitions & multi-day (${ongoing.length})`),
          el(
            "div",
            { className: "cur-cal-ongoing-list" },
            ongoing.map((it) =>
              el(
                "button",
                {
                  type: "button",
                  className: "cur-cal-ongoing-pill",
                  onclick: () => modals.openItemDetail(it),
                },
                [
                  el("span", { className: "cur-cal-ongoing-title" }, it.title),
                  el("span", { className: "cur-cal-ongoing-dates" }, formatDateRange(it)),
                ]
              )
            )
          ),
        ])
      : null;

    const weekdays = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
    const cells = [];
    for (let i = 0; i < leadingBlanks; i++) {
      cells.push(el("div", { className: "cur-cal-cell is-empty", "aria-hidden": "true" }));
    }
    for (let d = 1; d <= daysInMonth; d++) {
      const dayIso = `${ym}-${String(d).padStart(2, "0")}`;
      const dayEvents = (byDay.get(dayIso) || [])
        .slice()
        .sort((a, b) => (a.event_time || "99:99").localeCompare(b.event_time || "99:99"));
      const isToday = dayIso === todayIso;
      const isSelected = store.state.selectedCalendarDay === dayIso;

      cells.push(
        el(
          "div",
          {
            className: `cur-cal-cell${isToday ? " is-today" : ""}${isSelected ? " is-selected" : ""}`,
            onclick: () => {
              store.state.selectedCalendarDay = isSelected ? "" : dayIso;
              renderFeed();
            },
          },
          [
            el("div", { className: "cur-cal-cell-top" }, [
              el("span", { className: "cur-cal-day-num" }, String(d)),
              dayEvents.length
                ? el("span", { className: "cur-cal-day-badge" }, String(dayEvents.length))
                : null,
            ]),
            el(
              "div",
              { className: "cur-cal-cell-pills" },
              dayEvents.slice(0, 3).map((ev) =>
                el(
                  "button",
                  {
                    type: "button",
                    className: "cur-cal-event-pill",
                    title: ev.title,
                    onclick: (e) => {
                      e.stopPropagation();
                      modals.openItemDetail(ev);
                    },
                  },
                  [
                    ev.event_time ? el("span", { className: "cur-cal-pill-time" }, ev.event_time) : null,
                    el("span", { className: "cur-cal-pill-title" }, ev.title),
                  ]
                )
              )
            ),
            dayEvents.length > 3
              ? el(
                  "button",
                  {
                    type: "button",
                    className: "cur-cal-more-link",
                    onclick: (e) => {
                      e.stopPropagation();
                      store.state.selectedCalendarDay = dayIso;
                      renderFeed();
                    },
                  },
                  `+${dayEvents.length - 3} more`
                )
              : null,
          ]
        )
      );
    }

    const monthGrid = el("div", { className: "cur-cal-panel cur-cal-grid-wrap" }, [
      el(
        "div",
        { className: "cur-cal-weekdays" },
        weekdays.map((w) => el("div", { className: "cur-cal-weekday" }, w))
      ),
      el("div", { className: "cur-cal-grid" }, cells),
    ]);

    const selDay = store.state.selectedCalendarDay;
    const selList = selDay && byDay.has(selDay)
      ? byDay
          .get(selDay)
          .slice()
          .sort((a, b) => (a.event_time || "99:99").localeCompare(b.event_time || "99:99"))
      : null;

    const selectedDayPanel = selDay
      ? el("div", { className: "cur-cal-panel cur-cal-day-agenda" }, [
          el("div", { className: "cur-cal-agenda-head" }, [
            el("h3", {}, `${selDay} (${selList ? selList.length : 0} events)`),
            el(
              "button",
              {
                type: "button",
                className: "text-action-btn",
                onclick: () => {
                  store.state.selectedCalendarDay = "";
                  renderFeed();
                },
              },
              "Clear day"
            ),
          ]),
          selList && selList.length
            ? el(
                "div",
                { className: "cur-cal-agenda-rows" },
                selList.map((it) =>
                  el("div", { className: "cur-cal-agenda-row" }, [
                    el("span", { className: "cur-cal-agenda-time" }, it.event_time || "All day"),
                    el("div", { className: "cur-cal-agenda-info" }, [
                      el(
                        "button",
                        {
                          type: "button",
                          className: "cur-cal-agenda-title",
                          onclick: () => modals.openItemDetail(it),
                        },
                        it.title
                      ),
                      el(
                        "span",
                        { className: "cur-cal-agenda-meta" },
                        [it.organization, formatLocation(it), formatPrice(it)].filter(Boolean).join(" · ")
                      ),
                    ]),
                  ])
                )
              )
            : el("p", { className: "cur-cal-empty-day" }, "No single-day events starting on this date."),
        ])
      : null;

    return el("div", { className: "cur-calendar-view" }, [controls, ongoingStrip, monthGrid, selectedDayPanel]);
  }

  function renderFeed() {
    const { tab, loading, error, items, total, session, eventsLayout } = store.state;
    const visible = store.getVisibleItems();

    loadMoreWrap.replaceChildren();
    loadMoreWrap.hidden = true;

    // FE-3 & FE-5: Signed-out Saved tab shows calm centered sign-in prompt
    if (tab === "SAVED" && !session) {
      feedArea.replaceChildren(
        el("div", { className: "cur-empty-state cur-card" }, [
          el("div", { className: "cur-empty-icon" }, svgIcon(ICONS.bookmark, 28)),
          el("h2", {}, "Sign in to view Saved items"),
          el(
            "p",
            {},
            "Bookmark events, jobs, opportunities, and deals across devices — without clutter or ads."
          ),
          el(
            "button",
            {
              type: "button",
              className: "btn-primary",
              onclick: () => modals.openAuthModal("Sign in to bookmark items across devices."),
            },
            "Sign in"
          ),
        ])
      );
      return;
    }

    if (tab === "EVENT" && eventsLayout === "calendar") {
      feedArea.replaceChildren(renderCalendar());
      return;
    }

    if (error && !items.length) {
      feedArea.replaceChildren(
        el("div", { className: "cur-empty-state cur-card" }, [
          el("h2", {}, "Could not load listings"),
          el("p", {}, error),
          el(
            "button",
            {
              type: "button",
              className: "btn-secondary",
              onclick: () => store.loadItems({ reset: true }),
            },
            "Try again"
          ),
        ])
      );
      return;
    }

    if (loading && !items.length) {
      feedArea.replaceChildren(
        el(
          "div",
          { className: "cur-feed-grid" },
          Array.from({ length: 6 }, () => el("div", { className: "cur-skeleton-card" }))
        )
      );
      return;
    }

    if (!visible.length) {
      feedArea.replaceChildren(
        el("div", { className: "cur-empty-state cur-card" }, [
          el("h2", {}, tab === "SAVED" ? "No saved items yet" : "No matching listings"),
          el(
            "p",
            {},
            tab === "SAVED"
              ? "Tap the bookmark icon on any event, job, opportunity, or deal to keep it here."
              : "Try clearing some filters or broadening your search."
          ),
          tab !== "SAVED"
            ? el(
                "button",
                {
                  type: "button",
                  className: "btn-secondary",
                  onclick: () => {
                    searchInput.value = "";
                    searchClearBtn.hidden = true;
                    searchKbd.hidden = false;
                    store.resetFilters();
                  },
                },
                "Clear filters"
              )
            : null,
        ])
      );
      return;
    }

    feedArea.replaceChildren(
      el(
        "div",
        { className: "cur-feed-grid" },
        visible.map((it) => renderCard(it))
      )
    );

    // FE-1: Enable Load more on signed-out For You and all non-SAVED tabs when more items exist
    if (items.length < total && tab !== "SAVED") {
      loadMoreWrap.appendChild(
        el(
          "button",
          {
            type: "button",
            className: "btn-secondary cur-load-more-btn",
            disabled: loading,
            onclick: () => store.loadItems({ reset: false }),
          },
          loading ? "Loading…" : `Load more (${items.length} of ${total})`
        )
      );
      loadMoreWrap.hidden = false;
    }
  }

  function renderAll() {
    renderHeader();
    renderTabs();
    renderHero();
    renderToolbar();
    renderFeed();
  }

  function onKeyDown(e) {
    if (e.key !== "/" || e.metaKey || e.ctrlKey || e.altKey) return;
    const tag = (document.activeElement && document.activeElement.tagName) || "";
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || document.activeElement?.isContentEditable) {
      return;
    }
    const modalBackdrop = document.getElementById("modal-backdrop");
    if (modalBackdrop && !modalBackdrop.hidden) return;
    e.preventDefault();
    searchInput.focus();
    searchInput.select();
  }

  document.addEventListener("keydown", onKeyDown);
  clockTimer = window.setInterval(renderHero, 30000);

  const unsubscribe = store.subscribe((_s, reason) => {
    if (reason === "view") return;
    if (reason === "weather" || reason === "meta") {
      renderTabs();
      renderHero();
      return;
    }
    if (reason === "calendar") {
      if (store.state.tab === "EVENT" && store.state.eventsLayout === "calendar") {
        renderToolbar();
        renderFeed();
      }
      return;
    }
    renderAll();
  });

  renderAll();

  return function unmount() {
    unsubscribe();
    document.removeEventListener("keydown", onKeyDown);
    if (clockTimer !== null) {
      window.clearInterval(clockTimer);
      clockTimer = null;
    }
    rootEl.replaceChildren();
  };
}
