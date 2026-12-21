// Decife Design Lab — View 3: Original Local MVP (Classic Obsidian & Lime)

import { sendSearchFeedback } from "../api.js";
import {
  CATEGORY_LABELS,
  CAT_SINGULAR,
  ICONS,
  el,
  formatCityShort,
  formatDateRange,
  formatPrice,
  formatShortDate,
  helsinkiTodayIso,
  isOngoingMultiDay,
  pickSummary,
  renderLogoImg,
  safeExternalUrl,
  svgIcon,
} from "../core/format.js";
import { applyThemeAndWallpaper } from "../core/state.js";
import { track } from "../telemetry.js";

const MVP_TABS = [
  ["FOR_YOU", "For You"],
  ["EVENT", "Events"],
  ["JOB", "Jobs"],
  ["OPPORTUNITY", "Opportunities"],
  ["DEAL", "Deals"],
  ["NEWS", "News"],
  ["SAVED", "Saved"],
];

const QUICK_CHIPS = [
  ["freeOnly", "Free only"],
  ["isRemote", "Remote"],
  ["today", "Today"],
  ["week", "This week"],
];

const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

function diffDaysIso(targetIso, refIso) {
  if (!targetIso || !refIso) return null;
  const a = new Date(`${targetIso.slice(0, 10)}T12:00:00Z`);
  const b = new Date(`${refIso.slice(0, 10)}T12:00:00Z`);
  if (Number.isNaN(a.getTime()) || Number.isNaN(b.getTime())) return null;
  return Math.round((a.getTime() - b.getTime()) / 86400000);
}

function formatMvpDate(item, todayIso) {
  if (!item) return { label: "", urgent: false };
  const raw = item.category === "EVENT" ? item.event_date : item.deadline;
  if (raw) {
    const clean = raw.slice(0, 10);
    const delta = diffDaysIso(clean, todayIso);
    const tSuffix = item.category === "EVENT" && item.event_time ? ` · ${item.event_time.slice(0, 5)}` : "";
    const prefix = item.category !== "EVENT" && item.deadline ? "DL " : "";
    if (delta === 0) return { label: `${prefix}Today${tSuffix}`, urgent: true };
    if (delta === 1) return { label: `${prefix}Tomorrow${tSuffix}`, urgent: true };
    if (delta !== null && delta > 1 && delta <= 5) {
      return { label: `${prefix}In ${delta}d${tSuffix}`, urgent: true };
    }
    return { label: formatDateRange(item), urgent: false };
  }
  const range = formatDateRange(item);
  return { label: range, urgent: false };
}

function shiftMonthYm(ym, delta) {
  const [y, m] = ym.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

export function mount(rootEl, store, modals) {
  let mounted = true;
  let searchTimer = null;
  let lastCalKey = "";

  // Persistent header & filter controls (so typing never loses focus)
  const bgBtns = {};
  for (const [id, label] of [
    ["void", "Void"],
    ["sea", "Sea"],
    ["land", "Land"],
  ]) {
    bgBtns[id] = el(
      "button",
      {
        type: "button",
        className: "mvp-bg-pill",
        onclick: () => {
          applyThemeAndWallpaper(store.state.profile.theme, id);
          store.saveProfilePrefs({ wallpaper_theme: id });
        },
      },
      label
    );
  }

  const themeBtn = el("button", {
    type: "button",
    className: "mvp-btn-secondary",
    title: "Toggle Light / Dark theme",
    onclick: () => {
      const next = store.state.profile.theme === "light" ? "dark" : "light";
      applyThemeAndWallpaper(next, store.state.profile.wallpaper_theme);
      store.saveProfilePrefs({ theme: next });
    },
  });

  const savedBadge = el("span", { className: "mvp-saved-count" }, "0");
  const savedHeaderBtn = el(
    "button",
    {
      type: "button",
      className: "mvp-btn-secondary",
      title: "View Saved items",
      onclick: () => store.setFilters({ tab: "SAVED" }, { push: true }),
    },
    [svgIcon(ICONS.bookmark, 14), el("span", {}, "Saved"), savedBadge]
  );

  const settingsBtn = el(
    "button",
    {
      type: "button",
      className: "mvp-btn-secondary mvp-icon-btn",
      title: "Settings",
      "aria-label": "Settings",
      onclick: () => modals.openSettingsModal(),
    },
    svgIcon(ICONS.settings, 15)
  );

  const ctaBtn = el("button", {
    type: "button",
    className: "mvp-btn-primary",
    onclick: () => {
      if (store.state.session) modals.openOnboardingModal();
      else modals.openAuthModal();
    },
  });

  const tabBtns = new Map();
  const tabCountEls = new Map();
  const tabsRail = el(
    "nav",
    { className: "mvp-tabs-rail", "aria-label": "Categories" },
    MVP_TABS.map(([id, label]) => {
      const countEl = el("span", { className: "mvp-tab-count" }, "");
      const btn = el(
        "button",
        {
          type: "button",
          className: "mvp-tab-btn",
          onclick: () => store.setFilters({ tab: id }, { push: true }),
        },
        [el("span", {}, label), countEl]
      );
      tabBtns.set(id, btn);
      tabCountEls.set(id, countEl);
      return btn;
    })
  );

  const headerEl = el("header", { className: "mvp-header" }, [
    el("div", { className: "mvp-header-top" }, [
      el("div", { className: "mvp-brand-group" }, [
        el(
          "button",
          {
            type: "button",
            className: "mvp-brand-btn",
            title: "Decife — For You",
            onclick: () => {
              store.setFilters({ tab: "FOR_YOU", q: "" }, { push: true });
            },
          },
          renderLogoImg("mvp-brand-logo", 104, 24)
        ),
        el("span", { className: "mvp-tagline" }, "We decipher, you decide."),
      ]),
      el("div", { className: "mvp-header-actions" }, [
        el("div", { className: "mvp-bg-switcher", role: "group", "aria-label": "Background theme" }, [
          bgBtns.void,
          bgBtns.sea,
          bgBtns.land,
        ]),
        themeBtn,
        savedHeaderBtn,
        settingsBtn,
        ctaBtn,
      ]),
    ]),
    tabsRail,
  ]);

  // Filter Bar Card
  const searchInput = el("input", {
    type: "search",
    className: "mvp-search-input",
    placeholder: "Search across ALL items (titles, orgs, locations, tags)...",
    "aria-label": "Search Decife",
    value: store.state.q || "",
  });

  const searchClearBtn = el(
    "button",
    {
      type: "button",
      className: "mvp-search-clear",
      "aria-label": "Clear search",
      hidden: !store.state.q,
      onclick: () => {
        if (searchTimer) clearTimeout(searchTimer);
        searchInput.value = "";
        searchClearBtn.hidden = true;
        store.setFilters({ q: "" });
      },
    },
    "×"
  );

  searchInput.addEventListener("input", () => {
    const val = searchInput.value;
    searchClearBtn.hidden = !val;
    if (searchTimer) clearTimeout(searchTimer);
    searchTimer = window.setTimeout(() => {
      if (!mounted) return;
      store.setFilters({ q: val.trim() });
    }, 300);
  });

  searchInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      if (searchTimer) clearTimeout(searchTimer);
      store.setFilters({ q: searchInput.value.trim() }, { push: true });
    }
  });

  const cardsViewBtn = el(
    "button",
    {
      type: "button",
      className: "mvp-evview-btn",
      onclick: () => store.setFilters({ eventsLayout: "cards" }, { reload: false }),
    },
    "Cards"
  );
  const calViewBtn = el(
    "button",
    {
      type: "button",
      className: "mvp-evview-btn",
      onclick: () => {
        store.setFilters({ eventsLayout: "calendar" }, { reload: false });
        store.loadCalendarMonth(store.state.calendarMonth);
      },
    },
    "Calendar"
  );
  const evViewWrap = el("div", { className: "mvp-evview-wrap", hidden: true }, [cardsViewBtn, calViewBtn]);

  const citySelect = el(
    "select",
    {
      className: "mvp-select",
      "aria-label": "Filter by city",
      onchange: () => store.setFilters({ city: citySelect.value }),
    },
    [
      el("option", { value: "" }, "All Cities"),
      ...["Helsinki", "Espoo", "Otaniemi", "Vantaa", "Online"].map((c) => el("option", { value: c }, c)),
    ]
  );

  const sortSelect = el(
    "select",
    {
      className: "mvp-select",
      "aria-label": "Sort listings",
      onchange: () => store.setFilters({ sort: sortSelect.value }),
    },
    [
      el("option", { value: "" }, "Sort: Smart"),
      el("option", { value: "date" }, "Sort: Soonest"),
      el("option", { value: "newest" }, "Sort: Newest"),
      el("option", { value: "quality" }, "Sort: Quality"),
    ]
  );

  const chipBtns = new Map();
  const quickChipsEl = el(
    "div",
    { className: "mvp-quick-chips" },
    QUICK_CHIPS.map(([key, label]) => {
      const btn = el(
        "button",
        {
          type: "button",
          className: "mvp-chip-btn",
          onclick: () => {
            if (key === "freeOnly") store.setFilters({ freeOnly: !store.state.freeOnly });
            else if (key === "isRemote") store.setFilters({ isRemote: !store.state.isRemote });
            else if (key === "today") store.setFilters({ timeframe: store.state.timeframe === "today" ? "" : "today" });
            else if (key === "week") store.setFilters({ timeframe: store.state.timeframe === "week" ? "" : "week" });
          },
        },
        label
      );
      chipBtns.set(key, btn);
      return btn;
    })
  );

  const resultsCountEl = el("span", {}, "Loading...");
  const resetFiltersBtn = el(
    "button",
    {
      type: "button",
      className: "mvp-reset-link",
      hidden: true,
      onclick: () => {
        searchInput.value = "";
        searchClearBtn.hidden = true;
        store.resetFilters();
      },
    },
    "Reset"
  );

  const filterCard = el("section", { className: "mvp-card mvp-filter-bar", "aria-label": "Search and filters" }, [
    el("div", { className: "mvp-filter-top" }, [
      el("div", { className: "mvp-search-wrap" }, [
        el("span", { className: "mvp-search-icon" }, svgIcon(ICONS.search, 14)),
        searchInput,
        searchClearBtn,
      ]),
      evViewWrap,
      citySelect,
      sortSelect,
    ]),
    el("div", { className: "mvp-filter-bottom" }, [
      quickChipsEl,
      el("div", { className: "mvp-results-meta" }, [resultsCountEl, resetFiltersBtn]),
    ]),
  ]);

  const errorBanner = el("div", { className: "mvp-card", style: "padding: 12px 16px;", hidden: true });
  const contentArea = el("section", { "aria-live": "polite" });

  const mainEl = el("main", { className: "mvp-main" }, [filterCard, errorBanner, contentArea]);
  const shellEl = el("div", { className: "mvp-shell" }, [headerEl, mainEl]);

  rootEl.appendChild(shellEl);

  // Keyboard shortcut `/` to focus search
  function onKeyDown(e) {
    if (e.key === "/" && !e.ctrlKey && !e.metaKey && !e.altKey) {
      const tag = (document.activeElement && document.activeElement.tagName) || "";
      if (tag !== "INPUT" && tag !== "TEXTAREA" && tag !== "SELECT" && !document.body.classList.contains("modal-open")) {
        e.preventDefault();
        searchInput.focus();
      }
    }
  }
  document.addEventListener("keydown", onKeyDown);

  function buildNoImageHead(item, dateInfo) {
    const catLabel = CAT_SINGULAR[item.category] || item.category;
    return el("div", { className: "mvp-noimg-head" }, [
      el("div", { className: "mvp-noimg-left" }, [
        el("span", { className: `mvp-cat-pill mvp-cat-${item.category}` }, catLabel),
        item.match_score != null
          ? el("span", { className: "mvp-pill-accent" }, `Match ${item.match_score}%`)
          : null,
      ]),
      dateInfo.label
        ? el("span", { className: `mvp-date-label${dateInfo.urgent ? " is-urgent" : ""}` }, dateInfo.label)
        : null,
    ]);
  }

  function buildCard(item, todayIso) {
    const isSaved = store.state.savedIds.has(item.id);
    const imgUrl = safeExternalUrl(item.image_url);
    const extUrl = safeExternalUrl(item.action_link);
    const dateInfo = formatMvpDate(item, todayIso);
    const priceText = formatPrice(item);
    const cityText = formatCityShort(item) || (item.is_remote ? "Remote" : "");
    const summaryText = pickSummary(item, store.state.profile.preferred_languages);
    const catLabel = CAT_SINGULAR[item.category] || item.category;

    let mediaNode;
    if (imgUrl) {
      const blurImg = el("img", {
        src: imgUrl,
        alt: "",
        "aria-hidden": "true",
        referrerpolicy: "no-referrer",
        loading: "lazy",
        className: "mvp-poster-blur",
      });
      const fgImg = el("img", {
        src: imgUrl,
        alt: item.title || "Listing image",
        referrerpolicy: "no-referrer",
        loading: "lazy",
        className: "mvp-poster-fg",
      });
      const frame = el("div", { className: "mvp-poster-frame", onclick: () => modals.openItemDetail(item) }, [
        blurImg,
        fgImg,
        el("span", { className: `mvp-poster-badge-left mvp-cat-pill mvp-cat-${item.category}` }, catLabel),
        item.match_score != null
          ? el("span", { className: "mvp-poster-badge-right" }, `Match ${item.match_score}%`)
          : priceText
            ? el("span", { className: "mvp-poster-badge-right" }, priceText)
            : item.language
              ? el("span", { className: "mvp-poster-badge-right" }, item.language.toUpperCase())
              : null,
      ]);
      fgImg.addEventListener("error", () => {
        frame.replaceWith(buildNoImageHead(item, dateInfo));
      });
      blurImg.addEventListener("error", () => blurImg.remove());
      mediaNode = frame;
    } else {
      mediaNode = buildNoImageHead(item, dateInfo);
    }

    const saveBtn = el(
      "button",
      {
        type: "button",
        className: `mvp-save-btn${isSaved ? " is-saved" : ""}`,
        "aria-pressed": isSaved ? "true" : "false",
        onclick: () => store.toggleSave(item),
      },
      [svgIcon(ICONS.bookmark, 13), el("span", {}, isSaved ? "Saved ✓" : "Save")]
    );
    if (isSaved) {
      const svg = saveBtn.querySelector("svg path");
      if (svg) svg.setAttribute("fill", "currentColor");
    }

    const moreBtn = el(
      "button",
      {
        type: "button",
        className: "mvp-more-btn",
        "aria-label": "More options",
        title: "More actions",
        "data-popover-trigger": "1",
        onclick: () => modals.openCardMenu(moreBtn, item),
      },
      svgIcon(ICONS.more, 15)
    );

    const pills = [];
    if (item.is_free === true) {
      pills.push(el("span", { className: "mvp-pill-accent" }, "Free"));
    } else if (priceText) {
      pills.push(el("span", { className: "mvp-pill-accent" }, priceText));
    }
    if (item.is_k18) {
      pills.push(el("span", { className: "mvp-pill-k18" }, "18+"));
    }
    if (item.ai_enriched) {
      pills.push(
        el(
          "span",
          {
            className: "mvp-pill-ai",
            title: "Summary assisted by AI (EU AI Act Art. 50). Click Open for the original source.",
          },
          "AI"
        )
      );
    }
    if (Array.isArray(item.occurrences) && item.occurrences.length > 1) {
      pills.push(el("span", { className: "mvp-pill-muted" }, `${item.occurrences.length} dates`));
    }
    if (cityText) {
      pills.push(el("span", { className: "mvp-pill-muted" }, cityText));
    }

    const orgLabel = item.organization || item.source_attribution || "";
    const showDateInBody = Boolean(imgUrl && dateInfo.label);

    return el("article", { className: "mvp-card mvp-item-card", dataset: { itemId: String(item.id) } }, [
      mediaNode,
      el("div", { className: "mvp-card-body" }, [
        orgLabel || showDateInBody
          ? el("div", { className: "mvp-org-row" }, [
              el("span", { className: "mvp-org-name" }, orgLabel),
              showDateInBody
                ? el("span", { className: `mvp-date-label${dateInfo.urgent ? " is-urgent" : ""}` }, dateInfo.label)
                : null,
            ])
          : null,
        el("h3", { className: "mvp-card-title", onclick: () => modals.openItemDetail(item) }, item.title),
        summaryText ? el("p", { className: "mvp-card-summary" }, summaryText) : null,
        Array.isArray(item.match_reasons) && item.match_reasons.length
          ? el("p", { className: "mvp-why-line" }, `→ ${item.match_reasons.slice(0, 3).join(" · ")}`)
          : null,
        pills.length ? el("div", { className: "mvp-pills-row" }, pills) : null,
        el("div", { className: "mvp-card-footer" }, [
          el("div", { className: "mvp-source-row" }, [
            el("span", { className: "mvp-source-text" }, `via ${item.source_attribution || item.source_slug}`),
            el(
              "button",
              {
                type: "button",
                className: "mvp-inspect-btn",
                onclick: () => modals.openItemDetail(item),
              },
              "Inspect →"
            ),
          ]),
          el("div", { className: "mvp-actions-row" }, [
            el("div", { className: "mvp-actions-left" }, [saveBtn, moreBtn]),
            el("div", { className: "mvp-actions-right" }, [
              extUrl
                ? el(
                    "a",
                    {
                      href: extUrl,
                      target: "_blank",
                      rel: "noopener noreferrer",
                      className: "mvp-open-link",
                      onclick: () => track("click_out", { category: item.category, item_id: item.id }),
                    },
                    ["Open", svgIcon(ICONS.external, 12)]
                  )
                : null,
            ]),
          ]),
        ]),
      ]),
    ]);
  }

  function renderCalendar(todayIso) {
    const ym = store.state.calendarMonth || todayIso.slice(0, 7);
    const [year, month] = ym.split("-").map(Number);
    const monthTitle = `${MONTH_NAMES[month - 1] || ""} ${year}`;
    const firstDay = new Date(Date.UTC(year, month - 1, 1));
    const startDow = (firstDay.getUTCDay() + 6) % 7;
    const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
    const firstIso = `${ym}-01`;
    const lastIso = `${ym}-${String(daysInMonth).padStart(2, "0")}`;

    const calItems = store.filterVisible(store.state.calendarItems || []);
    const ongoing = [];
    const byDate = new Map();

    for (const ev of calItems) {
      if (!ev.event_date) continue;
      const start = ev.event_date.slice(0, 10);
      const end = ev.event_end_date ? ev.event_end_date.slice(0, 10) : start;
      if (isOngoingMultiDay(ev, todayIso) || (end > start && start < firstIso && end >= firstIso)) {
        ongoing.push(ev);
      }
      if (start >= firstIso && start <= lastIso) {
        if (!byDate.has(start)) byDate.set(start, []);
        byDate.get(start).push(ev);
      }
    }

    const cells = [];
    for (let i = 0; i < startDow; i++) {
      cells.push(el("div", { className: "mvp-cal-cell is-pad", "aria-hidden": "true" }));
    }
    for (let day = 1; day <= daysInMonth; day++) {
      const iso = `${ym}-${String(day).padStart(2, "0")}`;
      const dayEvs = (byDate.get(iso) || [])
        .slice()
        .sort((a, b) => (a.event_time || "99:99").localeCompare(b.event_time || "99:99"));
      const isToday = iso === todayIso;
      const isSelected = store.state.selectedCalendarDay === iso;

      cells.push(
        el(
          "div",
          {
            className: `mvp-cal-cell${isToday ? " is-today" : ""}${isSelected ? " is-selected" : ""}`,
          },
          [
            el(
              "button",
              {
                type: "button",
                className: "mvp-cal-cell-head",
                onclick: () => {
                  store.setFilters(
                    { selectedCalendarDay: store.state.selectedCalendarDay === iso ? "" : iso },
                    { reload: false }
                  );
                },
              },
              [
                el("span", { className: "mvp-cal-cell-num" }, String(day)),
                dayEvs.length ? el("span", { className: "mvp-cal-cell-cnt" }, String(dayEvs.length)) : null,
              ]
            ),
            ...dayEvs.slice(0, 4).map((ev) =>
              el(
                "button",
                {
                  type: "button",
                  className: "mvp-cal-ev",
                  title: ev.title,
                  onclick: () => modals.openItemDetail(ev),
                },
                `${ev.event_time ? `${ev.event_time.slice(0, 5)} ` : ""}${ev.title}`
              )
            ),
            dayEvs.length > 4
              ? el(
                  "button",
                  {
                    type: "button",
                    className: "mvp-cal-more",
                    onclick: () => {
                      store.setFilters({ selectedCalendarDay: iso }, { reload: false });
                    },
                  },
                  `+${dayEvs.length - 4} more`
                )
              : null,
          ]
        )
      );
    }

    const selectedIso = store.state.selectedCalendarDay;
    const selectedDayItems = selectedIso
      ? (byDate.get(selectedIso) || [])
          .slice()
          .sort((a, b) => (a.event_time || "99:99").localeCompare(b.event_time || "99:99"))
      : [];

    const calCard = el("div", { className: "mvp-card mvp-calendar-card" }, [
      el("div", { className: "mvp-cal-head" }, [
        el("div", {}, [
          el("h2", { className: "mvp-cal-title" }, monthTitle),
          el("p", { className: "mvp-cal-sub" }, "Click any event pill for details, or click a day number to expand."),
        ]),
        el("div", { className: "mvp-cal-nav" }, [
          el(
            "button",
            {
              type: "button",
              className: "mvp-btn-secondary",
              onclick: () => store.loadCalendarMonth(shiftMonthYm(ym, -1)),
            },
            "← Prev"
          ),
          el(
            "button",
            {
              type: "button",
              className: "mvp-btn-secondary",
              onclick: () => store.loadCalendarMonth(todayIso.slice(0, 7)),
            },
            "Today"
          ),
          el(
            "button",
            {
              type: "button",
              className: "mvp-btn-secondary",
              onclick: () => store.loadCalendarMonth(shiftMonthYm(ym, 1)),
            },
            "Next →"
          ),
        ]),
      ]),
      ongoing.length
        ? el("div", { className: "mvp-ongoing-box" }, [
            el("span", { className: "mvp-ongoing-title" }, `Ongoing (${ongoing.length})`),
            el(
              "div",
              { className: "mvp-ongoing-list" },
              ongoing.slice(0, 12).map((ev) =>
                el(
                  "button",
                  {
                    type: "button",
                    className: "mvp-ongoing-pill",
                    title: `${ev.title} (${formatDateRange(ev)})`,
                    onclick: () => modals.openItemDetail(ev),
                  },
                  ev.title
                )
              )
            ),
          ])
        : null,
      el("div", { className: "mvp-cal-scroll" }, [
        el("div", { className: "mvp-cal-inner" }, [
          el(
            "div",
            { className: "mvp-cal-dow" },
            ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => el("div", {}, d))
          ),
          el("div", { className: "mvp-cal-grid" }, cells),
        ]),
      ]),
      selectedIso
        ? el("div", { className: "mvp-cal-day-list" }, [
            el("div", { style: "display:flex;justify-content:space-between;align-items:center;" }, [
              el("strong", {}, `${formatShortDate(selectedIso)} (${selectedDayItems.length})`),
              el(
                "button",
                {
                  type: "button",
                  className: "mvp-reset-link",
                  onclick: () => store.setFilters({ selectedCalendarDay: "" }, { reload: false }),
                },
                "Close day"
              ),
            ]),
            ...(selectedDayItems.length
              ? selectedDayItems.map((ev) => {
                  const isSaved = store.state.savedIds.has(ev.id);
                  return el("div", { className: "mvp-cal-day-row" }, [
                    el("div", { style: "min-width:0;flex:1;" }, [
                      el(
                        "div",
                        {
                          style: "font-weight:600;font-size:13px;cursor:pointer;",
                          onclick: () => modals.openItemDetail(ev),
                        },
                        `${ev.event_time ? `${ev.event_time.slice(0, 5)} · ` : ""}${ev.title}`
                      ),
                      el(
                        "div",
                        { style: "font-size:12px;color:var(--muted-readable);" },
                        [ev.organization, formatCityShort(ev), formatPrice(ev)].filter(Boolean).join(" · ")
                      ),
                    ]),
                    el("div", { style: "display:flex;gap:6px;flex-shrink:0;" }, [
                      el(
                        "button",
                        {
                          type: "button",
                          className: `mvp-save-btn${isSaved ? " is-saved" : ""}`,
                          onclick: () => store.toggleSave(ev),
                        },
                        isSaved ? "Saved ✓" : "Save"
                      ),
                      el(
                        "button",
                        {
                          type: "button",
                          className: "mvp-more-btn",
                          "data-popover-trigger": "1",
                          "aria-label": "More options",
                          onclick: (e) => modals.openCardMenu(e.currentTarget, ev),
                        },
                        svgIcon(ICONS.more, 14)
                      ),
                    ]),
                  ]);
                })
              : [el("p", { style: "margin:0;font-size:12px;color:var(--muted-readable);" }, "No single-day events on this date.")]),
          ])
        : null,
    ]);

    contentArea.replaceChildren(calCard);
  }

  function syncChrome() {
    const s = store.state;
    const wp = s.profile.wallpaper_theme || "void";
    for (const key of ["void", "sea", "land"]) {
      bgBtns[key].classList.toggle("active", wp === key);
    }

    const isLight = s.profile.theme === "light";
    themeBtn.replaceChildren(svgIcon(isLight ? ICONS.moon : ICONS.sun, 14), el("span", {}, isLight ? "Dark" : "Light"));

    savedBadge.textContent = String(s.savedIds.size);
    savedHeaderBtn.classList.toggle("active", s.tab === "SAVED");

    if (s.session) {
      const name = (s.profile.display_name || "").trim().split(/\s+/)[0];
      ctaBtn.textContent = name ? `Personalize · ${name}` : "Personalize";
    } else {
      ctaBtn.textContent = "Sign in";
    }

    const cats = s.categories || {};
    const allCount = Object.values(cats).reduce((acc, n) => acc + (Number(n) || 0), 0);
    for (const [id] of MVP_TABS) {
      tabBtns.get(id).classList.toggle("active", s.tab === id);
      let cntText = "";
      if (id === "FOR_YOU") cntText = allCount ? String(allCount) : "";
      else if (id === "SAVED") cntText = String(s.savedIds.size);
      else if (typeof cats[id] === "number") cntText = String(cats[id]);
      tabCountEls.get(id).textContent = cntText;
    }

    if (document.activeElement !== searchInput && searchInput.value !== (s.q || "")) {
      searchInput.value = s.q || "";
    }
    searchClearBtn.hidden = !searchInput.value;

    const isEvents = s.tab === "EVENT";
    evViewWrap.hidden = !isEvents;
    cardsViewBtn.classList.toggle("active", s.eventsLayout !== "calendar");
    calViewBtn.classList.toggle("active", s.eventsLayout === "calendar");

    citySelect.value = s.city || "";
    sortSelect.value = s.sort || "";

    chipBtns.get("freeOnly").classList.toggle("active", Boolean(s.freeOnly));
    chipBtns.get("isRemote").classList.toggle("active", Boolean(s.isRemote));
    chipBtns.get("today").classList.toggle("active", s.timeframe === "today");
    chipBtns.get("week").classList.toggle("active", s.timeframe === "week");

    const hasFilters = Boolean(s.q || s.city || s.district || s.freeOnly || s.isRemote || s.timeframe || s.lang || s.sort);
    resetFiltersBtn.hidden = !hasFilters;
  }

  function renderBody() {
    const s = store.state;
    const todayIso = helsinkiTodayIso();

    if (s.error) {
      errorBanner.hidden = false;
      errorBanner.textContent = s.error;
    } else {
      errorBanner.hidden = true;
    }

    if (s.tab === "EVENT" && s.eventsLayout === "calendar") {
      const calKey = `${s.calendarMonth}|${s.city}|${s.freeOnly}|${s.q}`;
      if (calKey !== lastCalKey) {
        lastCalKey = calKey;
        store.loadCalendarMonth(s.calendarMonth);
      }
      const calVisible = store.filterVisible(s.calendarItems || []);
      resultsCountEl.textContent = `${calVisible.length} events in calendar`;
      renderCalendar(todayIso);
      return;
    }

    const visible = store.getVisibleItems();
    if (s.loading && visible.length === 0) {
      resultsCountEl.textContent = "Loading listings...";
      const skels = Array.from({ length: 6 }, () => el("div", { className: "mvp-skeleton" }));
      contentArea.replaceChildren(el("div", { className: "mvp-grid" }, skels));
      return;
    }

    resultsCountEl.textContent = s.q
      ? `Showing ${visible.length} of ${s.total} results`
      : `Showing ${visible.length} of ${s.total || visible.length} items`;

    if (visible.length === 0) {
      const isSignedOutSaved = s.tab === "SAVED" && !s.session;
      const noteInput = el("input", {
        type: "text",
        className: "mvp-feedback-input",
        placeholder: "Suggest a missing source or keyword...",
      });
      const sendFeedbackBtn = el(
        "button",
        {
          type: "button",
          className: "mvp-btn-secondary",
          onclick: async () => {
            sendFeedbackBtn.disabled = true;
            try {
              await sendSearchFeedback(s.q, 0, noteInput.value.trim());
              modals.showToast("Search feedback sent. Thank you!");
              noteInput.value = "";
            } catch {
              modals.showToast("Could not send feedback right now.");
            } finally {
              sendFeedbackBtn.disabled = false;
            }
          },
        },
        "Send"
      );

      const emptyCard = el("div", { className: "mvp-card mvp-empty-card" }, [
        el(
          "h2",
          {},
          isSignedOutSaved
            ? "Sign in to view your saved picks"
            : s.tab === "SAVED"
              ? "No saved items yet"
              : "No matching items here"
        ),
        el(
          "p",
          {},
          isSignedOutSaved
            ? "Bookmark events, jobs, opportunities, and deals across devices."
            : s.tab === "SAVED"
              ? "Tap Save on any listing to keep it here."
              : "Try clearing filters or broadening your search."
        ),
        isSignedOutSaved
          ? el(
              "button",
              {
                type: "button",
                className: "mvp-btn-primary",
                onclick: () => modals.openAuthModal("Sign in to access your saved bookmarks."),
              },
              "Sign in"
            )
          : el(
              "button",
              {
                type: "button",
                className: "mvp-btn-primary",
                onclick: () => {
                  searchInput.value = "";
                  searchClearBtn.hidden = true;
                  if (s.tab === "SAVED") store.setFilters({ tab: "FOR_YOU", q: "" });
                  else store.resetFilters();
                },
              },
              s.tab === "SAVED" ? "Browse For You" : "Reset Filters"
            ),
        s.q
          ? el("div", { className: "mvp-feedback-box" }, [noteInput, sendFeedbackBtn])
          : null,
      ]);
      contentArea.replaceChildren(emptyCard);
      return;
    }

    const grid = el(
      "div",
      { className: "mvp-grid" },
      visible.map((it) => buildCard(it, todayIso))
    );

    const children = [grid];
    const hasMore = s.tab !== "SAVED" && s.items.length < s.total;

    if (hasMore) {
      const remaining = Math.max(0, s.total - s.items.length);
      children.push(
        el("div", { className: "mvp-load-more-wrap" }, [
          el(
            "button",
            {
              type: "button",
              className: "mvp-load-more-btn",
              disabled: s.loading,
              onclick: () => store.loadItems({ reset: false }),
            },
            s.loading ? "Loading..." : `Load more (${remaining} remaining)`
          ),
        ])
      );
    } else if (!s.loading && visible.length > 0) {
      children.push(
        el("div", { className: "mvp-card mvp-caught-up" }, [
          el("div", { className: "mvp-caught-up-badge" }, svgIcon(ICONS.bookmark, 18)),
          el("h3", {}, "You're all caught up."),
          el(
            "p",
            {},
            s.tab === "FOR_YOU"
              ? "That covers your current picks. Switch categories or search anytime to explore the full catalog."
              : `You've reached the end of ${CATEGORY_LABELS[s.tab] || "this section"}.`
          ),
          s.tab === "FOR_YOU"
            ? el(
                "button",
                {
                  type: "button",
                  className: "mvp-btn-secondary",
                  onclick: () => store.setFilters({ tab: "ALL" }, { push: true }),
                },
                "Explore all listings"
              )
            : null,
        ])
      );
    }

    contentArea.replaceChildren(...children);
  }

  function renderAll() {
    if (!mounted) return;
    syncChrome();
    renderBody();
  }

  renderAll();
  const unsub = store.subscribe(() => renderAll());

  return function unmount() {
    mounted = false;
    unsub();
    if (searchTimer) clearTimeout(searchTimer);
    document.removeEventListener("keydown", onKeyDown);
  };
}
