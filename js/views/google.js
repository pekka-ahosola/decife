// Decife Public Beta v0.1 — View 2: Search First (Google-style)
// Clean search-engine centerpiece: spacious Home stage + crisp SERP Results state.

import { getIcsUrl, sendSearchFeedback } from "../api.js";
import {
  CATEGORY_LABELS,
  CATEGORY_ORDER,
  CAT_DOT_VAR,
  CAT_SINGULAR,
  ICONS,
  canAddToCalendar,
  el,
  formatCityShort,
  formatDateRange,
  formatLocation,
  formatPrice,
  helsinkiTodayIso,
  initials,
  isOngoingMultiDay,
  pickSummary,
  renderLogoImg,
  safeExternalUrl,
  svgIcon,
} from "../core/format.js";
import { applyThemeAndWallpaper } from "../core/state.js";

const DEFAULT_SUGGESTED_QUERIES = [
  "Free events today",
  "Free events this week",
  "Best deals for you",
  "Tech jobs in Helsinki",
  "Student opportunities",
  "Concerts this week",
  "AI events",
  "Remote jobs",
];

const HOME_PLACEHOLDERS = [
  "Search events, jobs, deals, anything in Helsinki…",
  'Try "free events this week" or "AI meetups"…',
  "Search Otaniemi, tech jobs, student grants, concerts…",
];

const RESULT_TABS = ["ALL", ...CATEGORY_ORDER, "SAVED"];

function isHomeState(s) {
  return (
    !s.q &&
    s.tab === "FOR_YOU" &&
    !s.city &&
    !s.district &&
    !s.freeOnly &&
    !s.isRemote &&
    !s.timeframe &&
    !s.lang
  );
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

function normalizeSuggestedQueries(suggestions) {
  const raw = suggestions?.suggested_queries;
  const list = Array.isArray(raw) && raw.length ? raw : DEFAULT_SUGGESTED_QUERIES;
  return list
    .map((entry) => {
      if (typeof entry === "string") return { label: entry, query: entry, count: null };
      if (!entry || typeof entry !== "object") return null;
      const query = entry.query || entry.q || entry.label || "";
      const label = entry.label || entry.title || query;
      if (!query) return null;
      return { label, query, count: typeof entry.count === "number" ? entry.count : null };
    })
    .filter((entry) => entry && !(typeof entry.count === "number" && entry.count <= 0));
}

function normalizeHighlights(suggestions) {
  const th = suggestions?.today_highlights;
  if (!th) return [];
  if (Array.isArray(th)) {
    return th
      .map((entry, idx) => {
        if (!entry) return null;
        const item = entry.item || entry;
        if (!item || !item.id) return null;
        const fallbackLabels = ["Next event", "Nearest deadline", "Top deal"];
        const label = entry.label || entry.kind || fallbackLabels[idx] || "Highlight";
        return { label, item };
      })
      .filter(Boolean)
      .slice(0, 3);
  }
  if (typeof th === "object") {
    const out = [];
    const pairs = [
      [th.next_event || th.event, "Next event"],
      [th.nearest_deadline || th.deadline || th.opportunity, "Nearest deadline"],
      [th.top_deal || th.deal, "Top deal"],
    ];
    for (const [item, label] of pairs) {
      if (item && item.id) out.push({ label, item });
    }
    return out;
  }
  return [];
}

function buildParsedIntentChips(parsedIntent, state) {
  if (!parsedIntent || typeof parsedIntent !== "object") return [];
  const chips = [];

  if (parsedIntent.category && CATEGORY_LABELS[parsedIntent.category]) {
    chips.push({
      key: "category",
      label: CATEGORY_LABELS[parsedIntent.category],
      stripRegex: /\b(events?|tapahtumat?|jobs?|työpaikat|work|opportunities?|grants?|deals?|tarjoukset|news|uutiset)\b/gi,
    });
  }
  if (parsedIntent.city) {
    const c = String(parsedIntent.city);
    chips.push({
      key: "city",
      label: c,
      stripRegex: new RegExp(`\\b(?:in\\s+)?${c.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "gi"),
    });
  }
  if (parsedIntent.district) {
    const d = String(parsedIntent.district);
    chips.push({
      key: "district",
      label: d,
      stripRegex: new RegExp(`\\b${d.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "gi"),
    });
  }
  if (parsedIntent.free_only) {
    chips.push({
      key: "free_only",
      label: "Free",
      stripRegex: /\b(free|ilmainen|ilmaiset|ilmaiseksi|maksuton)\b/gi,
    });
  }
  if (parsedIntent.is_remote) {
    chips.push({
      key: "is_remote",
      label: "Remote",
      stripRegex: /\b(remote|etä|etänä|online)\b/gi,
    });
  }
  if (parsedIntent.timeframe) {
    const tfMap = {
      today: "Today",
      tomorrow: "Tomorrow",
      week: "This week",
      this_week: "This week",
      weekend: "This weekend",
      month: "This month",
    };
    const tf = String(parsedIntent.timeframe).toLowerCase();
    chips.push({
      key: "timeframe",
      label: tfMap[tf] || parsedIntent.timeframe,
      stripRegex: /\b(today|tänään|tomorrow|huomenna|this week|tällä viikolla|this weekend|viikonloppuna|this month)\b/gi,
    });
  }
  if (parsedIntent.lang) {
    chips.push({
      key: "lang",
      label: String(parsedIntent.lang).toUpperCase(),
      stripRegex: null,
    });
  }

  // Deduplicate by label
  const seen = new Set();
  return chips.filter((ch) => {
    const k = `${ch.key}:${ch.label}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

export function mount(rootEl, store, modals) {
  rootEl.replaceChildren();

  let placeholderIdx = 0;
  let placeholderTimer = null;
  let feedbackSubmittedForQuery = null;

  /* ==================== SHARED UTILITY BUTTONS ==================== */
  function makeThemeBtn() {
    const isLight = store.state.profile.theme === "light";
    return el(
      "button",
      {
        type: "button",
        className: "goo-icon-btn",
        title: isLight ? "Switch to dark mode" : "Switch to light mode",
        "aria-label": isLight ? "Switch to dark mode" : "Switch to light mode",
        onclick: () => {
          const next = store.state.profile.theme === "light" ? "dark" : "light";
          applyThemeAndWallpaper(next, store.state.profile.wallpaper_theme);
          store.saveProfilePrefs({ theme: next });
        },
      },
      svgIcon(isLight ? ICONS.moon : ICONS.sun, 17)
    );
  }

  function makeSavedBtn() {
    const cnt = store.state.savedIds.size;
    return el(
      "button",
      {
        type: "button",
        className: `goo-icon-btn${store.state.tab === "SAVED" ? " active" : ""}`,
        title: "Saved items",
        "aria-label": "Saved items",
        onclick: () => {
          const nextTab = store.state.tab === "SAVED" ? "FOR_YOU" : "SAVED";
          store.setFilters({ tab: nextTab }, { push: true });
        },
      },
      [
        svgIcon(ICONS.bookmark, 17),
        cnt > 0 ? el("span", { className: "goo-badge-count" }, String(cnt)) : null,
      ]
    );
  }

  function makeSettingsBtn() {
    return el(
      "button",
      {
        type: "button",
        className: "goo-icon-btn",
        title: "Settings",
        "aria-label": "Settings",
        onclick: () => modals.openSettingsModal(),
      },
      svgIcon(ICONS.settings, 17)
    );
  }

  function makeAuthBtn() {
    if (store.state.session) {
      const label =
        store.state.profile.display_name ||
        (store.state.session.user?.email ? store.state.session.user.email.split("@")[0] : "Account");
      return el(
        "button",
        {
          type: "button",
          className: "goo-auth-btn signed-in",
          onclick: () => modals.openSettingsModal("Personal"),
        },
        [el("span", { className: "goo-avatar-dot" }, initials(label).slice(0, 1)), el("span", {}, label)]
      );
    }
    return el(
      "button",
      {
        type: "button",
        className: "goo-auth-btn",
        onclick: () => modals.openAuthModal(),
      },
      "Sign in"
    );
  }

  /* ==================== HOME STAGE ELEMENTS ==================== */
  const homeUtilitySlot = el("div", { className: "goo-home-utilities" });
  const homeSearchInput = el("input", {
    type: "search",
    className: "goo-home-search-input",
    placeholder: HOME_PLACEHOLDERS[0],
    "aria-label": "Search events, jobs, deals, anything in Helsinki",
    autocomplete: "off",
  });
  const homeClearBtn = el(
    "button",
    {
      type: "button",
      className: "goo-clear-btn",
      "aria-label": "Clear search",
      hidden: true,
      onclick: () => {
        homeSearchInput.value = "";
        homeClearBtn.hidden = true;
        homeKbd.hidden = false;
        homeSearchInput.focus();
      },
    },
    "×"
  );
  const homeKbd = el("kbd", { className: "goo-kbd" }, "/");

  homeSearchInput.addEventListener("input", () => {
    const hasVal = Boolean(homeSearchInput.value);
    homeClearBtn.hidden = !hasVal;
    homeKbd.hidden = hasVal;
  });

  const homeSearchForm = el(
    "form",
    {
      className: "goo-home-search-form",
      role: "search",
      onsubmit: (e) => {
        e.preventDefault();
        const q = homeSearchInput.value.trim();
        if (!q) {
          homeSearchInput.focus();
          return;
        }
        store.setFilters({ q, tab: "ALL" }, { push: true });
      },
    },
    [
      el("span", { className: "goo-search-icon" }, svgIcon(ICONS.search, 19)),
      homeSearchInput,
      homeClearBtn,
      homeKbd,
      el("button", { type: "submit", className: "goo-home-submit-btn", "aria-label": "Search" }, "Search"),
    ]
  );

  const homeSuggestionsGrid = el("div", { className: "goo-suggestions-wrap" });
  const homeCategoriesRow = el("div", { className: "goo-home-categories" });
  const homeHighlightsSection = el("section", { className: "goo-highlights-section", hidden: true });

  const homeStage = el("div", { className: "goo-home-stage" }, [
    el("header", { className: "goo-home-topbar" }, [homeUtilitySlot]),
    el("main", { className: "goo-home-center" }, [
      el("div", { className: "goo-big-logo-wrap" }, renderLogoImg("goo-big-logo", 250, 56)),
      homeSearchForm,
      homeSuggestionsGrid,
      homeCategoriesRow,
      homeHighlightsSection,
    ]),
    el("footer", { className: "goo-home-footer" }, [
      el("span", {}, "Decife · Helsinki, Espoo & Vantaa discovery"),
      el("div", { className: "goo-footer-links" }, [
        el("a", { href: "/about" }, "About"),
        el("a", { href: "/privacy" }, "Privacy"),
      ]),
    ]),
  ]);

  /* ==================== RESULTS STAGE ELEMENTS ==================== */
  const resSearchInput = el("input", {
    type: "search",
    className: "goo-res-search-input",
    placeholder: "Search events, jobs, deals, anything in Helsinki…",
    "aria-label": "Search Decife",
    value: store.state.q || "",
  });
  const resClearBtn = el(
    "button",
    {
      type: "button",
      className: "goo-clear-btn",
      "aria-label": "Clear search",
      hidden: !store.state.q,
      onclick: () => {
        resSearchInput.value = "";
        resClearBtn.hidden = true;
        resKbd.hidden = false;
        if (store.state.q) {
          store.setFilters({ q: "" }, { push: true });
        } else {
          resSearchInput.focus();
        }
      },
    },
    "×"
  );
  const resKbd = el("kbd", { className: "goo-kbd", hidden: Boolean(store.state.q) }, "/");

  resSearchInput.addEventListener("input", () => {
    const hasVal = Boolean(resSearchInput.value);
    resClearBtn.hidden = !hasVal;
    resKbd.hidden = hasVal;
  });

  const resSearchForm = el(
    "form",
    {
      className: "goo-res-search-form",
      role: "search",
      onsubmit: (e) => {
        e.preventDefault();
        const nextQ = resSearchInput.value.trim();
        const nextTab = store.state.tab === "FOR_YOU" ? "ALL" : store.state.tab;
        store.setFilters({ q: nextQ, tab: nextTab }, { push: true });
      },
    },
    [
      el("span", { className: "goo-search-icon" }, svgIcon(ICONS.search, 16)),
      resSearchInput,
      resClearBtn,
      resKbd,
    ]
  );

  const resUtilitySlot = el("div", { className: "goo-res-utilities" });
  const resTabsInner = el("nav", { className: "goo-res-tabs-inner", "aria-label": "Search categories" });

  const resHeader = el("header", { className: "goo-res-header" }, [
    el("div", { className: "goo-res-header-top" }, [
      el(
        "a",
        {
          href: "/",
          className: "goo-small-logo-link",
          "aria-label": "Back to Decife Search Home",
          title: "Back to Search Home",
          onclick: (e) => {
            e.preventDefault();
            homeSearchInput.value = "";
            homeClearBtn.hidden = true;
            homeKbd.hidden = false;
            resSearchInput.value = "";
            resClearBtn.hidden = true;
            resKbd.hidden = false;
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
        renderLogoImg("goo-small-logo", 98, 22)
      ),
      resSearchForm,
      resUtilitySlot,
    ]),
    el("div", { className: "goo-res-tabs-bar" }, [resTabsInner]),
  ]);

  const filterChipsBar = el("div", { className: "goo-filter-bar" });
  const parsedIntentBar = el("div", { className: "goo-intent-bar", hidden: true });
  const searchModeNote = el("p", { className: "goo-mode-note", hidden: true });
  const resultsBody = el("div", { className: "goo-results-body" });
  const loadMoreWrap = el("div", { className: "goo-load-more-wrap", hidden: true });

  const resMain = el("main", { className: "goo-res-main" }, [
    filterChipsBar,
    parsedIntentBar,
    searchModeNote,
    resultsBody,
    loadMoreWrap,
  ]);

  const resultsStage = el("div", { className: "goo-results-stage", hidden: true }, [resHeader, resMain]);

  const shell = el("div", { className: "goo-shell" }, [homeStage, resultsStage]);
  rootEl.appendChild(shell);

  /* ==================== RENDER HOME ==================== */
  function renderHome() {
    homeUtilitySlot.replaceChildren(makeSavedBtn(), makeThemeBtn(), makeSettingsBtn(), makeAuthBtn());

    const chips = normalizeSuggestedQueries(store.state.suggestions);
    homeSuggestionsGrid.replaceChildren(
      el("span", { className: "goo-suggestions-label" }, "Try searching"),
      el(
        "div",
        { className: "goo-suggestions-grid" },
        chips.map((chip) =>
          el(
            "button",
            {
              type: "button",
              className: "goo-suggestion-chip",
              onclick: () => store.setFilters({ q: chip.query, tab: "ALL" }, { push: true }),
            },
            [
              svgIcon(ICONS.search, 13),
              el("span", {}, chip.label),
              typeof chip.count === "number"
                ? el("span", { className: "goo-chip-count" }, String(chip.count))
                : null,
            ]
          )
        )
      )
    );

    homeCategoriesRow.replaceChildren(
      ...CATEGORY_ORDER.map((cat) => {
        const cnt = store.state.categories[cat];
        return el(
          "button",
          {
            type: "button",
            className: "goo-cat-shortcut",
            onclick: () => store.setFilters({ tab: cat }, { push: true }),
          },
          [
            el("span", { className: "tab-dot", style: `--dot: ${CAT_DOT_VAR[cat]}` }),
            el("span", {}, CATEGORY_LABELS[cat]),
            typeof cnt === "number" ? el("span", { className: "goo-cat-shortcut-cnt" }, String(cnt)) : null,
          ]
        );
      })
    );

    const highlights = normalizeHighlights(store.state.suggestions);
    if (highlights.length) {
      homeHighlightsSection.replaceChildren(
        el("h2", { className: "goo-highlights-heading" }, "Today at a glance"),
        el(
          "div",
          { className: "goo-highlights-grid" },
          highlights.map(({ label, item }) => {
            const dotColor = CAT_DOT_VAR[item.category] || "var(--g-accent)";
            const meta = [formatDateRange(item), formatCityShort(item), formatPrice(item)]
              .filter(Boolean)
              .slice(0, 2)
              .join(" · ");
            return el(
              "button",
              {
                type: "button",
                className: "goo-highlight-card",
                onclick: () => modals.openItemDetail(item),
              },
              [
                el("div", { className: "goo-highlight-kicker" }, [
                  el("span", { className: "tab-dot", style: `--dot: ${dotColor}` }),
                  el("span", {}, label),
                ]),
                el("div", { className: "goo-highlight-title" }, item.title),
                meta ? el("div", { className: "goo-highlight-meta" }, meta) : null,
              ]
            );
          })
        )
      );
      homeHighlightsSection.hidden = false;
    } else {
      homeHighlightsSection.replaceChildren();
      homeHighlightsSection.hidden = true;
    }
  }

  /* ==================== RENDER CALENDAR (EVENT TAB) ==================== */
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
    const leadingBlanks = (firstDay.getUTCDay() + 6) % 7;
    const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();

    const header = el("div", { className: "goo-cal-header" }, [
      el("h2", { className: "goo-cal-month" }, formatMonthTitle(ym)),
      el("div", { className: "goo-cal-nav" }, [
        el(
          "button",
          {
            type: "button",
            className: "goo-cal-btn",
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
            className: "goo-cal-btn",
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
            className: "goo-cal-btn",
            onclick: () => {
              store.state.selectedCalendarDay = "";
              store.loadCalendarMonth(shiftMonthYm(ym, 1));
            },
          },
          "Next →"
        ),
      ]),
    ]);

    const ongoingRow = ongoing.length
      ? el("div", { className: "goo-cal-panel goo-cal-ongoing" }, [
          el("div", { className: "goo-cal-ongoing-label" }, `Ongoing (${ongoing.length})`),
          el(
            "div",
            { className: "goo-cal-ongoing-list" },
            ongoing.map((it) =>
              el(
                "button",
                {
                  type: "button",
                  className: "goo-cal-ongoing-pill",
                  onclick: () => modals.openItemDetail(it),
                },
                [el("strong", {}, it.title), el("span", {}, formatDateRange(it))]
              )
            )
          ),
        ])
      : null;

    const weekdays = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
    const cells = [];
    for (let i = 0; i < leadingBlanks; i++) {
      cells.push(el("div", { className: "goo-cal-cell is-empty", "aria-hidden": "true" }));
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
            className: `goo-cal-cell${isToday ? " is-today" : ""}${isSelected ? " is-selected" : ""}`,
            onclick: () => {
              store.state.selectedCalendarDay = isSelected ? "" : dayIso;
              renderResults();
            },
          },
          [
            el("div", { className: "goo-cal-cell-top" }, [
              el("span", { className: "goo-cal-day-num" }, String(d)),
              dayEvents.length ? el("span", { className: "goo-cal-day-cnt" }, String(dayEvents.length)) : null,
            ]),
            el(
              "div",
              { className: "goo-cal-pills" },
              dayEvents.slice(0, 3).map((ev) =>
                el(
                  "button",
                  {
                    type: "button",
                    className: "goo-cal-pill",
                    title: ev.title,
                    onclick: (e) => {
                      e.stopPropagation();
                      modals.openItemDetail(ev);
                    },
                  },
                  [
                    ev.event_time ? el("span", { className: "goo-cal-pill-time" }, ev.event_time) : null,
                    el("span", { className: "goo-cal-pill-text" }, ev.title),
                  ]
                )
              )
            ),
            dayEvents.length > 3
              ? el(
                  "button",
                  {
                    type: "button",
                    className: "goo-cal-more",
                    onclick: (e) => {
                      e.stopPropagation();
                      store.state.selectedCalendarDay = dayIso;
                      renderResults();
                    },
                  },
                  `+${dayEvents.length - 3} more`
                )
              : null,
          ]
        )
      );
    }

    const gridWrap = el("div", { className: "goo-cal-panel" }, [
      el(
        "div",
        { className: "goo-cal-weekdays" },
        weekdays.map((w) => el("div", { className: "goo-cal-weekday" }, w))
      ),
      el("div", { className: "goo-cal-grid" }, cells),
    ]);

    const selDay = store.state.selectedCalendarDay;
    const selList = selDay && byDay.has(selDay)
      ? byDay
          .get(selDay)
          .slice()
          .sort((a, b) => (a.event_time || "99:99").localeCompare(b.event_time || "99:99"))
      : null;

    const agenda = selDay
      ? el("div", { className: "goo-cal-panel goo-cal-agenda" }, [
          el("div", { className: "goo-cal-agenda-head" }, [
            el("strong", {}, `${selDay} (${selList ? selList.length : 0} events)`),
            el(
              "button",
              {
                type: "button",
                className: "text-action-btn",
                onclick: () => {
                  store.state.selectedCalendarDay = "";
                  renderResults();
                },
              },
              "Clear"
            ),
          ]),
          selList && selList.length
            ? el(
                "div",
                { className: "goo-cal-agenda-list" },
                selList.map((it) =>
                  el("div", { className: "goo-cal-agenda-row" }, [
                    el("span", { className: "goo-cal-agenda-time" }, it.event_time || "All day"),
                    el("div", { className: "goo-cal-agenda-main" }, [
                      el(
                        "button",
                        {
                          type: "button",
                          className: "goo-cal-agenda-title",
                          onclick: () => modals.openItemDetail(it),
                        },
                        it.title
                      ),
                      el(
                        "span",
                        { className: "goo-cal-agenda-meta" },
                        [it.organization, formatLocation(it), formatPrice(it)].filter(Boolean).join(" · ")
                      ),
                    ]),
                  ])
                )
              )
            : el("p", { className: "goo-cal-agenda-empty" }, "No single-day events starting on this date."),
        ])
      : null;

    return el("div", { className: "goo-calendar-wrap" }, [header, ongoingRow, gridWrap, agenda]);
  }

  /* ==================== RENDER RESULT ROW (GOOGLE SERP ITEM) ==================== */
  function renderResultItem(item) {
    const isSaved = store.state.savedIds.has(item.id);
    const imgUrl = safeExternalUrl(item.image_url);
    const openHref = safeExternalUrl(item.action_link);
    const dotColor = CAT_DOT_VAR[item.category] || "var(--g-accent)";
    const cityLabel = formatCityShort(item) || (item.is_remote ? "Remote" : "");
    const dateLabel = formatDateRange(item);
    const priceLabel = formatPrice(item);
    const summaryText = pickSummary(item, store.state.profile.preferred_languages);

    const breadcrumbParts = [
      item.organization || CAT_SINGULAR[item.category] || item.category,
      cityLabel,
      dateLabel,
    ].filter(Boolean);

    const factChips = [];
    if (priceLabel) factChips.push(el("span", { className: "goo-fact-chip" }, priceLabel));
    if (item.is_k18) factChips.push(el("span", { className: "k18-pill" }, "18+"));
    if (item.series_count > 1) {
      factChips.push(el("span", { className: "goo-fact-chip" }, `${item.series_count} dates`));
    }
    if (item.ai_enriched) {
      factChips.push(
        el(
          "span",
          {
            className: "ai-pill goo-ai-chip",
            title: "Summary and tags assisted by AI (EU AI Act Art. 50)",
          },
          "AI"
        )
      );
    }

    const bookmarkIcon = svgIcon(ICONS.bookmark, 14);
    if (isSaved) bookmarkIcon.setAttribute("fill", "currentColor");

    const moreBtn = el(
      "button",
      {
        type: "button",
        className: "goo-row-action-btn",
        title: "More actions",
        "aria-label": "More actions",
        dataset: { popoverTrigger: "1" },
        onclick: (e) => {
          e.stopPropagation();
          modals.openCardMenu(moreBtn, item);
        },
      },
      svgIcon(ICONS.more, 14)
    );

    const thumbEl = imgUrl
      ? el("img", {
          className: "goo-result-thumb",
          src: imgUrl,
          alt: item.title || "",
          loading: "lazy",
          referrerpolicy: "no-referrer",
          onclick: () => modals.openItemDetail(item),
        })
      : null;

    if (thumbEl) {
      thumbEl.addEventListener("error", () => thumbEl.remove());
    }

    return el("article", { className: "goo-result", dataset: { itemId: String(item.id) } }, [
      el("div", { className: "goo-result-main" }, [
        el("div", { className: "goo-result-breadcrumb" }, [
          el("span", { className: "tab-dot", style: `--dot: ${dotColor}` }),
          el("span", { className: "goo-breadcrumb-text" }, breadcrumbParts.join(" · ")),
        ]),
        el(
          "h2",
          { className: "goo-result-heading" },
          el(
            "button",
            {
              type: "button",
              className: "goo-result-title-btn",
              onclick: () => modals.openItemDetail(item),
            },
            item.title
          )
        ),
        summaryText ? el("p", { className: "goo-result-snippet" }, summaryText) : null,
        el("div", { className: "goo-result-meta-row" }, [
          ...factChips,
          el(
            "button",
            {
              type: "button",
              className: `goo-row-action-btn${isSaved ? " active" : ""}`,
              title: isSaved ? "Saved" : "Save",
              "aria-label": isSaved ? "Remove bookmark" : "Save bookmark",
              onclick: () => store.toggleSave(item),
            },
            [bookmarkIcon, el("span", {}, isSaved ? "Saved" : "Save")]
          ),
          canAddToCalendar(item)
            ? el(
                "a",
                {
                  className: "goo-row-action-btn",
                  href: getIcsUrl(item.id),
                  download: `decife-item-${item.id}.ics`,
                  title: "Add to calendar (.ics)",
                  onclick: () => store.markCalendarAdd(item),
                },
                [svgIcon(ICONS.calendar, 13), el("span", {}, ".ics")]
              )
            : null,
          openHref
            ? el(
                "a",
                {
                  className: "goo-row-action-btn",
                  href: openHref,
                  target: "_blank",
                  rel: "noopener noreferrer",
                },
                ["Open", svgIcon(ICONS.external, 12)]
              )
            : null,
          moreBtn,
        ]),
      ]),
      thumbEl ? el("div", { className: "goo-result-thumb-wrap" }, thumbEl) : null,
    ]);
  }

  /* ==================== DEMAND FEEDBACK FORM (<= 2 hits) ==================== */
  function renderDemandFeedbackCard(hitCount) {
    const queryKey = `${store.state.q}|${store.state.tab}|${store.state.city}|${hitCount}`;
    const noteInput = el("input", {
      type: "text",
      className: "goo-feedback-input",
      placeholder: "e.g., jazz gigs in Kallio, paid AI internships, student lunch deals…",
      "aria-label": "What were you looking for?",
    });
    const statusText = el("p", { className: "goo-feedback-status", hidden: true });
    const submitBtn = el("button", { type: "submit", className: "goo-feedback-submit" }, "Send feedback");

    if (feedbackSubmittedForQuery === queryKey) {
      statusText.textContent = "Thanks! We logged what you were looking for to guide upcoming sources.";
      statusText.hidden = false;
      submitBtn.disabled = true;
    }

    const form = el(
      "form",
      {
        className: "goo-feedback-form",
        onsubmit: async (e) => {
          e.preventDefault();
          submitBtn.disabled = true;
          try {
            await sendSearchFeedback(store.state.q || store.state.tab || "search", store.state.total, noteInput.value.trim());
            feedbackSubmittedForQuery = queryKey;
            statusText.textContent = "Thanks! We logged what you were looking for to guide upcoming sources.";
            statusText.hidden = false;
            noteInput.value = "";
            modals.showToast("Search feedback sent — thank you!");
          } catch (err) {
            submitBtn.disabled = false;
            statusText.textContent = err.message || "Could not send feedback right now.";
            statusText.hidden = false;
          }
        },
      },
      [noteInput, submitBtn]
    );

    return el("section", { className: "goo-feedback-card", "aria-label": "Missing results feedback" }, [
      el("h3", { className: "goo-feedback-title" }, "What were you looking for?"),
      el(
        "p",
        { className: "goo-feedback-desc" },
        hitCount === 0
          ? "No listings matched right now. Tell us what you expected so we can add the right Helsinki sources."
          : "Only a couple of matches turned up. Let us know what else should be here."
      ),
      form,
      statusText,
    ]);
  }

  /* ==================== RENDER RESULTS STAGE ==================== */
  function renderResults() {
    const s = store.state;
    if (document.activeElement !== resSearchInput && resSearchInput.value !== (s.q || "")) {
      resSearchInput.value = s.q || "";
      resClearBtn.hidden = !resSearchInput.value;
      resKbd.hidden = Boolean(resSearchInput.value);
    }

    resUtilitySlot.replaceChildren(makeSavedBtn(), makeThemeBtn(), makeSettingsBtn(), makeAuthBtn());

    // Category underline tabs
    resTabsInner.replaceChildren(
      ...RESULT_TABS.map((cat) => {
        const isActive = s.tab === cat || (s.tab === "FOR_YOU" && cat === "ALL");
        const count = CATEGORY_ORDER.includes(cat) ? s.categories[cat] : null;
        return el(
          "button",
          {
            type: "button",
            className: `goo-res-tab${isActive ? " active" : ""}`,
            "aria-pressed": isActive ? "true" : "false",
            onclick: () => {
              store.setFilters({ tab: cat }, { push: true });
              if (cat === "EVENT" && s.eventsLayout === "calendar") {
                store.loadCalendarMonth(s.calendarMonth);
              }
            },
          },
          [
            CATEGORY_ORDER.includes(cat)
              ? el("span", { className: "tab-dot", style: `--dot: ${CAT_DOT_VAR[cat]}` })
              : null,
            el("span", {}, CATEGORY_LABELS[cat] || cat),
            typeof count === "number" ? el("span", { className: "goo-res-tab-cnt" }, String(count)) : null,
          ]
        );
      })
    );

    // Filter chips row
    const chipSpecs = [
      {
        label: "Today",
        active: s.timeframe === "today",
        onClick: () => store.setFilters({ timeframe: s.timeframe === "today" ? "" : "today" }, { push: true }),
      },
      {
        label: "This week",
        active: s.timeframe === "week",
        onClick: () => store.setFilters({ timeframe: s.timeframe === "week" ? "" : "week" }, { push: true }),
      },
      {
        label: "Free",
        active: Boolean(s.freeOnly),
        onClick: () => {
          store.setFilters({ freeOnly: !s.freeOnly }, { push: true });
          if (s.tab === "EVENT" && s.eventsLayout === "calendar") store.loadCalendarMonth(s.calendarMonth);
        },
      },
      ...["Helsinki", "Espoo", "Otaniemi", "Vantaa"].map((cityName) => ({
        label: cityName,
        active: s.city === cityName,
        onClick: () => {
          store.setFilters({ city: s.city === cityName ? "" : cityName }, { push: true });
          if (s.tab === "EVENT" && s.eventsLayout === "calendar") store.loadCalendarMonth(s.calendarMonth);
        },
      })),
      {
        label: "Remote",
        active: Boolean(s.isRemote),
        onClick: () => store.setFilters({ isRemote: !s.isRemote }, { push: true }),
      },
      {
        label: "English",
        active: s.lang === "en",
        onClick: () => store.setFilters({ lang: s.lang === "en" ? "" : "en" }, { push: true }),
      },
    ];

    const layoutSwitch =
      s.tab === "EVENT"
        ? el("div", { className: "goo-layout-switch", role: "group", "aria-label": "Events view" }, [
            el(
              "button",
              {
                type: "button",
                className: `goo-layout-btn${s.eventsLayout !== "calendar" ? " active" : ""}`,
                onclick: () => {
                  store.state.eventsLayout = "cards";
                  renderResults();
                },
              },
              "List"
            ),
            el(
              "button",
              {
                type: "button",
                className: `goo-layout-btn${s.eventsLayout === "calendar" ? " active" : ""}`,
                onclick: () => {
                  store.state.eventsLayout = "calendar";
                  renderResults();
                  store.loadCalendarMonth(s.calendarMonth);
                },
              },
              "Calendar"
            ),
          ])
        : null;

    filterChipsBar.replaceChildren(
      ...[
        el(
          "div",
          { className: "goo-filter-chips" },
          chipSpecs.map((c) =>
            el(
              "button",
              {
                type: "button",
                className: `goo-filter-chip${c.active ? " active" : ""}`,
                "aria-pressed": c.active ? "true" : "false",
                onclick: c.onClick,
              },
              c.label
            )
          )
        ),
        layoutSwitch,
      ].filter(Boolean)
    );

    // Parsed intent pills banner
    const intentChips = buildParsedIntentChips(s.parsedIntent, s);
    if (intentChips.length || (s.tab !== "SAVED" && !s.loading)) {
      const approxText = s.loading
        ? "Searching…"
        : `Approx. ${s.total} ${s.total === 1 ? "result" : "results"}`;
      parsedIntentBar.replaceChildren(
        el("span", { className: "goo-approx-count" }, approxText),
        ...intentChips.map((chip) =>
          el(
            "button",
            {
              type: "button",
              className: "goo-intent-chip",
              title: `Remove ${chip.label} filter`,
              onclick: () => {
                const patch = {};
                if (chip.key === "category") patch.tab = "ALL";
                else if (chip.key === "city") patch.city = "";
                else if (chip.key === "district") patch.district = "";
                else if (chip.key === "free_only") patch.freeOnly = false;
                else if (chip.key === "is_remote") patch.isRemote = false;
                else if (chip.key === "timeframe") patch.timeframe = "";
                else if (chip.key === "lang") patch.lang = "";
                if (s.q && chip.stripRegex) {
                  const cleaned = s.q.replace(chip.stripRegex, " ").replace(/\s{2,}/g, " ").trim();
                  if (cleaned !== s.q) {
                    patch.q = cleaned;
                    resSearchInput.value = cleaned;
                    resClearBtn.hidden = !cleaned;
                    resKbd.hidden = Boolean(cleaned);
                  }
                }
                store.setFilters(patch, { push: true });
              },
            },
            [el("span", {}, chip.label), el("span", { className: "goo-intent-x", "aria-hidden": "true" }, "×")]
          )
        )
      );
      parsedIntentBar.hidden = false;
    } else {
      parsedIntentBar.replaceChildren();
      parsedIntentBar.hidden = true;
    }

    const visible = store.getVisibleItems();
    loadMoreWrap.replaceChildren();
    loadMoreWrap.hidden = true;

    // Semantic / fuzzy search mode calm note
    if (
      (s.searchMode === "semantic" || s.searchMode === "fuzzy") &&
      !s.loading &&
      visible.length > 0 &&
      s.tab !== "SAVED"
    ) {
      searchModeNote.textContent = "Showing closest matches for your search";
      searchModeNote.hidden = false;
    } else {
      searchModeNote.hidden = true;
    }

    // Signed-out SAVED tab -> calm centered sign-in prompt
    if (s.tab === "SAVED" && !s.session) {
      resultsBody.replaceChildren(
        el("div", { className: "goo-empty-card" }, [
          el("div", { className: "goo-empty-icon" }, svgIcon(ICONS.bookmark, 26)),
          el("h2", {}, "Sign in to view your saved items"),
          el("p", {}, "Save events, jobs, opportunities, and deals across your devices."),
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

    if (s.tab === "EVENT" && s.eventsLayout === "calendar") {
      resultsBody.replaceChildren(renderCalendar());
      return;
    }

    if (s.error && !s.items.length) {
      resultsBody.replaceChildren(
        el("div", { className: "goo-empty-card" }, [
          el("h2", {}, "Could not load results"),
          el("p", {}, s.error),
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

    if (s.loading && !s.items.length) {
      resultsBody.replaceChildren(
        el(
          "div",
          { className: "goo-results-list" },
          Array.from({ length: 5 }, () => el("div", { className: "goo-skeleton-row" }))
        )
      );
      return;
    }

    if (s.tab === "SAVED" && !visible.length) {
      resultsBody.replaceChildren(
        el("div", { className: "goo-empty-card" }, [
          el("h2", {}, "No saved items yet"),
          el("p", {}, "Use Save on any search result to keep it here for quick reference."),
        ])
      );
      return;
    }

    const listNodes = [];
    if (visible.length === 0) {
      listNodes.push(
        el("div", { className: "goo-no-hits" }, [
          el("p", { className: "goo-no-hits-title" }, s.q ? `No results found for “${s.q}”` : "No matching listings found"),
          el(
            "button",
            {
              type: "button",
              className: "goo-reset-btn",
              onclick: () => {
                resSearchInput.value = "";
                resClearBtn.hidden = true;
                resKbd.hidden = false;
                store.setFilters(
                  { q: "", city: "", district: "", freeOnly: false, isRemote: false, timeframe: "", lang: "", tab: "ALL" },
                  { push: true }
                );
              },
            },
            "Reset filters"
          ),
        ])
      );
    } else {
      listNodes.push(el("div", { className: "goo-results-list" }, visible.map((it) => renderResultItem(it))));
    }

    // Zero-result or low-result (<= 2 hits) demand feedback form
    if (!s.loading && visible.length <= 2) {
      listNodes.push(renderDemandFeedbackCard(visible.length));
    }

    resultsBody.replaceChildren(...listNodes);

    if (s.items.length < s.total && s.tab !== "SAVED") {
      loadMoreWrap.appendChild(
        el(
          "button",
          {
            type: "button",
            className: "goo-load-more-btn",
            disabled: s.loading,
            onclick: () => store.loadItems({ reset: false }),
          },
          s.loading ? "Loading…" : `Load more results (${s.items.length} of ${s.total})`
        )
      );
      loadMoreWrap.hidden = false;
    }
  }

  function render() {
    const home = isHomeState(store.state);
    homeStage.hidden = !home;
    resultsStage.hidden = home;
    if (home) renderHome();
    else renderResults();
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
    const input = isHomeState(store.state) ? homeSearchInput : resSearchInput;
    input.focus();
    input.select();
  }

  document.addEventListener("keydown", onKeyDown);

  placeholderTimer = window.setInterval(() => {
    if (!isHomeState(store.state)) return;
    if (document.activeElement === homeSearchInput || homeSearchInput.value) return;
    placeholderIdx = (placeholderIdx + 1) % HOME_PLACEHOLDERS.length;
    homeSearchInput.placeholder = HOME_PLACEHOLDERS[placeholderIdx];
  }, 4500);

  const unsubscribe = store.subscribe((_s, reason) => {
    if (reason === "view" || reason === "weather") return;
    if (reason === "calendar") {
      if (!isHomeState(store.state) && store.state.tab === "EVENT" && store.state.eventsLayout === "calendar") {
        renderResults();
      }
      return;
    }
    render();
  });

  render();

  return function unmount() {
    unsubscribe();
    document.removeEventListener("keydown", onKeyDown);
    if (placeholderTimer !== null) {
      window.clearInterval(placeholderTimer);
      placeholderTimer = null;
    }
    rootEl.replaceChildren();
  };
}
