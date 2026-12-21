// View 6: Now & Next (Pulse) — Time & Mood Agenda

import { listItems, sendSearchFeedback } from "../api.js";
import {
  CATEGORY_LABELS,
  CAT_DOT_VAR,
  CAT_SINGULAR,
  ICONS,
  addDaysIso,
  el,
  formatCityShort,
  formatDateRange,
  formatLocation,
  formatPrice,
  formatShortDate,
  getGreeting,
  helsinkiClockString,
  helsinkiTodayIso,
  isOngoingMultiDay,
  pickSummary,
  renderLogoImg,
  safeExternalUrl,
  svgIcon,
} from "../core/format.js";
import { applyThemeAndWallpaper } from "../core/state.js";

const MOOD_PILLS = [
  {
    id: "everything",
    label: "Everything",
    patch: {
      tab: "FOR_YOU",
      timeframe: "",
      freeOnly: false,
      isRemote: false,
      q: "",
      city: "",
      district: "",
      lang: "",
      sort: "",
    },
  },
  {
    id: "right_now",
    label: "Right now",
    patch: { tab: "FOR_YOU", timeframe: "today", freeOnly: false, q: "" },
  },
  {
    id: "free_fun",
    label: "Free & fun",
    patch: { freeOnly: true, tab: "EVENT", timeframe: "", q: "" },
  },
  {
    id: "career",
    label: "Career moves",
    patch: { tab: "JOB", freeOnly: false, timeframe: "", q: "" },
  },
  {
    id: "save_money",
    label: "Save money",
    patch: { tab: "DEAL", freeOnly: false, timeframe: "", q: "" },
  },
  {
    id: "campus_tech",
    label: "Campus & tech",
    patch: { q: "tech student", tab: "ALL", freeOnly: false, timeframe: "" },
  },
  {
    id: "local_news",
    label: "Local news",
    patch: { tab: "NEWS", freeOnly: false, timeframe: "", q: "" },
  },
];

const CITIES = ["", "Helsinki", "Espoo", "Otaniemi", "Vantaa", "Online"];

export function mount(rootEl, store, modals) {
  let selectedDay = "";
  let dayItems = [];
  let dayLoading = false;
  let daySeq = 0;
  let searchDebounce = null;

  const currentTheme = () =>
    document.documentElement.getAttribute("data-theme") === "light" ? "light" : "dark";

  // Persistent inline search input
  const searchInput = el("input", {
    type: "search",
    className: "pls-search-input",
    placeholder: "Search events, jobs, deals…",
    "aria-label": "Search listings",
    value: store.state.q || "",
  });
  const searchClearBtn = el(
    "button",
    {
      type: "button",
      className: "pls-search-clear",
      title: "Clear search",
      "aria-label": "Clear search",
      hidden: !store.state.q,
      onclick: () => {
        clearTimeout(searchDebounce);
        searchInput.value = "";
        searchClearBtn.hidden = true;
        store.setFilters({ q: "" });
        if (selectedDay) fetchDayAgenda(selectedDay);
        searchInput.focus();
      },
    },
    svgIcon(ICONS.close, 14)
  );

  searchInput.addEventListener("input", () => {
    const val = searchInput.value;
    searchClearBtn.hidden = !val;
    clearTimeout(searchDebounce);
    searchDebounce = setTimeout(() => {
      if (store.state.q !== val.trim()) {
        store.setFilters({ q: val.trim() });
        if (selectedDay) fetchDayAgenda(selectedDay);
      }
    }, 300);
  });

  searchInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      clearTimeout(searchDebounce);
      const val = searchInput.value.trim();
      if (store.state.q !== val) {
        store.setFilters({ q: val });
      }
      if (selectedDay) fetchDayAgenda(selectedDay);
    }
  });

  const searchWrap = el("div", { className: "pls-search-wrap" }, [
    el("span", { className: "pls-search-icon" }, svgIcon(ICONS.search, 15)),
    searchInput,
    searchClearBtn,
  ]);

  const headerRight = el("div", { className: "pls-header-right" });
  const headerEl = el("header", { className: "pls-header" }, [
    el("div", { className: "pls-header-inner" }, [
      el(
        "button",
        {
          type: "button",
          className: "pls-brand",
          title: "Reset to Now & Next",
          onclick: () => {
            selectedDay = "";
            store.setFilters({
              tab: "FOR_YOU",
              q: "",
              city: "",
              district: "",
              freeOnly: false,
              isRemote: false,
              timeframe: "",
              lang: "",
              sort: "",
            });
          },
        },
        renderLogoImg("pls-logo", 102, 24)
      ),
      searchWrap,
      headerRight,
    ]),
  ]);

  const introRow = el("div", { className: "pls-intro-row" });
  const dayRibbon = el("div", { className: "pls-day-ribbon", role: "tablist", "aria-label": "7-day agenda" });
  const moodRow = el("div", { className: "pls-mood-row", role: "group", "aria-label": "Mood and intent filters" });
  const agendaWrap = el("div", { className: "pls-agenda" });

  const mainEl = el("main", { className: "pls-main" }, [
    introRow,
    dayRibbon,
    moodRow,
    agendaWrap,
  ]);

  const shell = el("div", { className: "pls-shell" }, [headerEl, mainEl]);
  rootEl.replaceChildren(shell);

  function itemMatchesDay(item, dayIso) {
    if (!item || !dayIso) return false;
    if (item.event_date && item.event_date.slice(0, 10) === dayIso) return true;
    if (isOngoingMultiDay(item, dayIso)) return true;
    if (item.deadline && item.deadline.slice(0, 10) === dayIso) return true;
    if (item.category === "DEAL" && item.expires_at && item.expires_at.slice(0, 10) === dayIso) return true;
    if (Array.isArray(item.occurrences)) {
      return item.occurrences.some((occ) => occ.event_date && occ.event_date.slice(0, 10) === dayIso);
    }
    return false;
  }

  async function fetchDayAgenda(dayIso) {
    if (!dayIso) {
      selectedDay = "";
      dayItems = [];
      dayLoading = false;
      renderAll();
      return;
    }
    const seq = ++daySeq;
    selectedDay = dayIso;
    store.state.selectedCalendarDay = dayIso;
    dayLoading = true;
    renderAll();

    const s = store.state;
    const monthYm = dayIso.slice(0, 7);
    try {
      const [directRes] = await Promise.all([
        listItems(
          {
            date_from: dayIso,
            date_to: dayIso,
            city: s.city || undefined,
            free_only: s.freeOnly || undefined,
            is_remote: s.isRemote || undefined,
            q: s.q || undefined,
            collapse_series: false,
            limit: 100,
            sort: "date",
          },
          store.token()
        ).catch(() => ({ items: [] })),
        store.loadCalendarMonth(monthYm).catch(() => null),
      ]);
      if (seq !== daySeq) return;

      const merged = new Map();
      const addIfMatch = (list) => {
        for (const it of list || []) {
          if (itemMatchesDay(it, dayIso) && !merged.has(it.id)) {
            merged.set(it.id, it);
          }
        }
      };
      addIfMatch(directRes?.items);
      addIfMatch(store.state.calendarItems);
      addIfMatch(store.getVisibleItems());

      dayItems = store
        .filterVisible([...merged.values()])
        .sort((a, b) => (a.event_time || "99:99").localeCompare(b.event_time || "99:99"));
    } finally {
      if (seq === daySeq) {
        dayLoading = false;
        renderAll();
      }
    }
  }

  function getActiveMoodId() {
    const s = store.state;
    if (selectedDay) return "";
    if (s.tab === "EVENT" && s.freeOnly) return "free_fun";
    if (s.tab === "JOB" && !s.q) return "career";
    if (s.tab === "DEAL" && !s.q) return "save_money";
    if (s.tab === "ALL" && s.q === "tech student") return "campus_tech";
    if (s.tab === "NEWS" && !s.q) return "local_news";
    if (s.timeframe === "today" && (s.tab === "FOR_YOU" || s.tab === "ALL") && !s.freeOnly && !s.q) return "right_now";
    if (
      (s.tab === "FOR_YOU" || s.tab === "ALL") &&
      !s.timeframe &&
      !s.freeOnly &&
      !s.isRemote &&
      !s.q &&
      !s.city
    ) {
      return "everything";
    }
    return "";
  }

  function renderHeader() {
    const s = store.state;
    if (document.activeElement !== searchInput) {
      searchInput.value = s.q || "";
      searchClearBtn.hidden = !s.q;
    }

    const w = s.weather;
    const weatherEl = el("div", { className: "pls-weather", "aria-label": "Local weather and time" }, [
      w
        ? el("span", {}, [el("strong", {}, `${w.city} ${w.temp}°C`), ` · ${w.label}`])
        : el("span", {}, helsinkiClockString()),
    ]);

    const theme = currentTheme();
    const isSavedTab = s.tab === "SAVED" && !selectedDay;

    headerRight.replaceChildren(
      weatherEl,
      el(
        "button",
        {
          type: "button",
          className: `pls-hdr-btn${isSavedTab ? " active" : ""}`,
          onclick: () => {
            selectedDay = "";
            store.setFilters({ tab: isSavedTab ? "FOR_YOU" : "SAVED" });
          },
        },
        [
          svgIcon(ICONS.bookmark, 14),
          el("span", {}, "Saved"),
          s.savedIds.size ? el("span", { className: "pls-saved-cnt" }, String(s.savedIds.size)) : null,
        ]
      ),
      el(
        "button",
        {
          type: "button",
          className: "pls-hdr-btn icon-only",
          title: "Settings",
          "aria-label": "Settings",
          onclick: () => modals.openSettingsModal(),
        },
        svgIcon(ICONS.settings, 15)
      ),
      el(
        "button",
        {
          type: "button",
          className: "pls-hdr-btn icon-only",
          title: theme === "dark" ? "Switch to light mode" : "Switch to dark mode",
          "aria-label": theme === "dark" ? "Switch to light mode" : "Switch to dark mode",
          onclick: () => {
            const next = currentTheme() === "dark" ? "light" : "dark";
            applyThemeAndWallpaper(next, store.state.profile.wallpaper_theme);
            store.saveProfilePrefs({ theme: next });
            renderHeader();
          },
        },
        svgIcon(theme === "dark" ? ICONS.sun : ICONS.moon, 15)
      ),
      el(
        "button",
        {
          type: "button",
          className: "pls-hdr-btn",
          onclick: () => (s.session ? modals.openSettingsModal("Personal") : modals.openAuthModal()),
        },
        s.session ? s.profile?.display_name || s.session.user?.email || "Account" : "Sign in"
      )
    );
  }

  function renderIntro() {
    const s = store.state;
    const greeting = getGreeting(s.profile?.display_name || "");
    const clock = helsinkiClockString();

    const citySelect = el(
      "select",
      {
        className: "pls-city-select",
        "aria-label": "Filter by city",
        onchange: (e) => {
          store.setFilters({ city: e.target.value });
          if (selectedDay) fetchDayAgenda(selectedDay);
        },
      },
      CITIES.map((c) =>
        el(
          "option",
          { value: c, selected: (s.city || "") === c },
          c ? c : "All areas"
        )
      )
    );

    introRow.replaceChildren(
      el("div", {}, [
        el("h1", { className: "pls-greeting" }, `${greeting} — Now & Next`),
        el("p", { className: "pls-subtitle" }, `${clock} · Calm agenda across Helsinki, Espoo & Vantaa`),
      ]),
      el("div", { className: "pls-area-controls" }, [
        citySelect,
        selectedDay
          ? el(
              "button",
              {
                type: "button",
                className: "pls-hdr-btn",
                onclick: () => fetchDayAgenda(""),
              },
              "Clear day"
            )
          : null,
      ])
    );
  }

  function renderDayRibbon() {
    const todayIso = helsinkiTodayIso();
    const tomorrowIso = addDaysIso(todayIso, 1);

    const days = [
      { key: "", top: "All", sub: "Full agenda" },
      { key: todayIso, top: "Today", sub: formatShortDate(todayIso) },
      { key: tomorrowIso, top: "Tomorrow", sub: formatShortDate(tomorrowIso) },
    ];

    for (let delta = 2; delta <= 6; delta += 1) {
      const iso = addDaysIso(todayIso, delta);
      const d = new Date(`${iso}T12:00:00Z`);
      const dow = new Intl.DateTimeFormat("en-GB", { weekday: "short", timeZone: "UTC" }).format(d);
      const dayMonth = new Intl.DateTimeFormat("en-GB", {
        day: "numeric",
        month: "short",
        timeZone: "UTC",
      }).format(d);
      days.push({ key: iso, top: dow, sub: dayMonth });
    }

    dayRibbon.replaceChildren(
      ...days.map((d) => {
        const isActive = selectedDay === d.key;
        return el(
          "button",
          {
            type: "button",
            role: "tab",
            "aria-selected": isActive ? "true" : "false",
            className: `pls-day-pill${isActive ? " active" : ""}`,
            onclick: () => {
              if (d.key === "" || selectedDay === d.key) {
                fetchDayAgenda("");
              } else {
                fetchDayAgenda(d.key);
              }
            },
          },
          [
            el("span", { className: "pls-day-top" }, d.top),
            el("span", { className: "pls-day-sub" }, d.sub),
          ]
        );
      })
    );
  }

  function renderMoodPills() {
    const activeMood = getActiveMoodId();
    moodRow.replaceChildren(
      ...MOOD_PILLS.map((m) =>
        el(
          "button",
          {
            type: "button",
            className: `pls-mood-pill${activeMood === m.id ? " active" : ""}`,
            onclick: () => {
              selectedDay = "";
              dayItems = [];
              dayLoading = false;
              store.setFilters(m.patch);
            },
          },
          [
            activeMood === m.id ? el("span", { className: "pls-mood-dot" }) : null,
            el("span", {}, m.label),
          ]
        )
      )
    );
  }

  function buildTimingLabel(item) {
    if (!item) return "";
    const todayIso = helsinkiTodayIso();
    const tomorrowIso = addDaysIso(todayIso, 1);
    if (item.category === "EVENT" && item.event_date) {
      const ev = item.event_date.slice(0, 10);
      if (ev === todayIso || isOngoingMultiDay(item, todayIso)) {
        return item.event_time ? `Today · ${item.event_time}` : "Happening today";
      }
      if (ev === tomorrowIso || isOngoingMultiDay(item, tomorrowIso)) {
        return item.event_time ? `Tomorrow · ${item.event_time}` : "Tomorrow";
      }
    }
    return formatDateRange(item) || CAT_SINGULAR[item.category] || item.category;
  }

  function renderPulseCard(item) {
    const s = store.state;
    const isSaved = s.savedIds.has(item.id);
    const dotColor = CAT_DOT_VAR[item.category] || "var(--pls-warm)";
    const imgUrl = safeExternalUrl(item.image_url);
    const timingLabel = buildTimingLabel(item);
    const locLabel = formatLocation(item) || formatCityShort(item);
    const priceLabel = formatPrice(item);
    const summaryText = pickSummary(item, s.profile.preferred_languages);

    const bmIcon = svgIcon(ICONS.bookmark, 14);
    if (isSaved) bmIcon.setAttribute("fill", "currentColor");

    let thumbWrap = null;
    if (imgUrl) {
      const imgEl = el("img", {
        src: imgUrl,
        alt: item.title || "",
        loading: "lazy",
        referrerpolicy: "no-referrer",
      });
      thumbWrap = el("div", { className: "pls-thumb-wrap", onclick: () => modals.openItemDetail(item) }, [imgEl]);
      imgEl.addEventListener("error", () => thumbWrap.remove());
    }

    const menuBtn = el(
      "button",
      {
        type: "button",
        className: "pls-icon-btn menu-btn",
        title: "More actions",
        "aria-label": "More actions",
        dataset: { popoverTrigger: "true" },
        onclick: (e) => {
          e.stopPropagation();
          modals.openCardMenu(menuBtn, item);
        },
      },
      svgIcon(ICONS.more, 15)
    );

    const saveBtn = el(
      "button",
      {
        type: "button",
        className: `pls-icon-btn${isSaved ? " saved" : ""}`,
        title: isSaved ? "Remove bookmark" : "Save item",
        "aria-label": isSaved ? "Remove bookmark" : "Save item",
        onclick: (e) => {
          e.stopPropagation();
          store.toggleSave(item);
        },
      },
      [bmIcon, isSaved ? "Saved" : "Save"]
    );

    const metaParts = [item.organization, locLabel, priceLabel].filter(Boolean);

    return el(
      "article",
      {
        className: "pls-card",
        style: `--cat-bar: ${dotColor}`,
        dataset: { itemId: String(item.id) },
      },
      [
        el("div", { className: "pls-card-content" }, [
          el("div", { className: "pls-card-top" }, [
            el("span", { className: "pls-time-pill" }, timingLabel),
            el("span", { className: "cat-pill" }, [
              el("span", { className: "tab-dot", style: `--dot: ${dotColor}` }),
              CAT_SINGULAR[item.category] || item.category,
            ]),
            item.is_k18 ? el("span", { className: "k18-pill" }, "18+") : null,
            item.ai_enriched
              ? el(
                  "span",
                  {
                    className: "ai-pill",
                    title: "Summary assisted by AI (EU AI Act Art. 50).",
                  },
                  "AI"
                )
              : null,
          ]),
          el("h3", { className: "pls-card-title", onclick: () => modals.openItemDetail(item) }, item.title || "Untitled"),
          metaParts.length ? el("div", { className: "pls-card-meta" }, metaParts.join(" · ")) : null,
          summaryText ? el("p", { className: "pls-card-summary" }, summaryText) : null,
        ]),
        el("div", { className: "pls-card-side" }, [
          thumbWrap,
          el("div", { className: "pls-card-actions" }, [saveBtn, menuBtn]),
        ]),
      ]
    );
  }

  function groupItemsTemporally(items) {
    const todayIso = helsinkiTodayIso();
    const tomorrowIso = addDaysIso(todayIso, 1);
    const soonIso = addDaysIso(todayIso, 14);

    const groups = [
      { key: "today", title: "Happening Today", items: [] },
      { key: "tomorrow", title: "Tomorrow", items: [] },
      { key: "upcoming", title: "This Week & Upcoming", items: [] },
      { key: "closing", title: "Deadlines & Deals Closing Soon", items: [] },
      { key: "fresh", title: "Fresh Jobs, Opportunities & News", items: [] },
    ];

    const hasOcc = (it, iso) =>
      Array.isArray(it.occurrences) && it.occurrences.some((o) => o.event_date && o.event_date.slice(0, 10) === iso);

    for (const it of items) {
      if (it.category === "EVENT") {
        const ev = it.event_date ? it.event_date.slice(0, 10) : "";
        if (ev === todayIso || isOngoingMultiDay(it, todayIso) || hasOcc(it, todayIso)) {
          groups[0].items.push(it);
        } else if (ev === tomorrowIso || isOngoingMultiDay(it, tomorrowIso) || hasOcc(it, tomorrowIso)) {
          groups[1].items.push(it);
        } else {
          groups[2].items.push(it);
        }
      } else {
        const dl = it.deadline ? it.deadline.slice(0, 10) : "";
        const exp = it.expires_at ? it.expires_at.slice(0, 10) : "";
        if (
          (dl && dl >= todayIso && dl <= soonIso) ||
          (it.category === "DEAL" && exp && exp >= todayIso && exp <= soonIso)
        ) {
          groups[3].items.push(it);
        } else {
          groups[4].items.push(it);
        }
      }
    }

    return groups.filter((g) => g.items.length > 0);
  }

  function renderEmptyAgenda(title, desc) {
    const s = store.state;
    const qInput = el("input", {
      type: "text",
      className: "input",
      placeholder: "What are you looking for?",
      value: s.q || "",
    });
    const noteInput = el("input", {
      type: "text",
      className: "input",
      placeholder: "Optional note (source, neighborhood, topic)",
    });
    const sendBtn = el(
      "button",
      {
        type: "button",
        className: "btn-primary",
        onclick: async () => {
          const qt = (qInput.value || s.q || "").trim();
          if (!qt) {
            modals.showToast("Enter a query or topic first.");
            return;
          }
          sendBtn.disabled = true;
          try {
            await sendSearchFeedback(qt, 0, noteInput.value.trim());
            sendBtn.textContent = "Sent";
            modals.showToast("Search feedback sent.");
          } catch (err) {
            sendBtn.disabled = false;
            modals.showToast(`Could not send: ${err.message}`);
          }
        },
      },
      "Send feedback"
    );

    return el("div", { className: "pls-empty" }, [
      el("h3", {}, title),
      el("p", {}, desc),
      el(
        "button",
        {
          type: "button",
          className: "btn-secondary",
          onclick: () => {
            selectedDay = "";
            store.resetFilters();
          },
        },
        "Back to Everything"
      ),
      el("div", { className: "pls-feedback-box" }, [
        el("strong", {}, "Suggest a missing event or source"),
        qInput,
        noteInput,
        sendBtn,
      ]),
    ]);
  }

  function renderAgenda() {
    const s = store.state;

    // Exact Day Agenda mode
    if (selectedDay) {
      if (dayLoading) {
        agendaWrap.replaceChildren(
          el("div", { className: "pls-skeleton" }),
          el("div", { className: "pls-skeleton" }),
          el("div", { className: "pls-skeleton" })
        );
        return;
      }
      const niceDate = formatShortDate(selectedDay);
      if (!dayItems.length) {
        agendaWrap.replaceChildren(
          renderEmptyAgenda(
            `Nothing scheduled for ${niceDate}`,
            "No matching events or deadlines on this date with your current filters."
          )
        );
        return;
      }
      agendaWrap.replaceChildren(
        el("section", { className: "pls-section" }, [
          el("div", { className: "pls-section-head" }, [
            el("div", { className: "pls-section-title-wrap" }, [
              el("h2", { className: "pls-section-title" }, `Agenda for ${niceDate}`),
              el("span", { className: "pls-count-badge" }, String(dayItems.length)),
            ]),
          ]),
          el("div", { className: "pls-card-list" }, dayItems.map(renderPulseCard)),
        ])
      );
      return;
    }

    const visible = store.getVisibleItems();

    if (s.error && !visible.length) {
      agendaWrap.replaceChildren(
        el("div", { className: "pls-empty" }, [
          el("h3", {}, "Could not load agenda"),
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

    if (s.loading && !visible.length) {
      agendaWrap.replaceChildren(
        el("div", { className: "pls-skeleton" }),
        el("div", { className: "pls-skeleton" }),
        el("div", { className: "pls-skeleton" }),
        el("div", { className: "pls-skeleton" })
      );
      return;
    }

    if (s.tab === "SAVED" && !s.session) {
      agendaWrap.replaceChildren(
        el("div", { className: "pls-empty" }, [
          el("h3", {}, "Sign in to see your Saved agenda"),
          el("p", {}, "Save events, roles, and deals to build your personal list."),
          el(
            "button",
            {
              type: "button",
              className: "btn-primary",
              onclick: () => modals.openAuthModal("Sign in to access Saved listings."),
            },
            "Sign in"
          ),
        ])
      );
      return;
    }

    if (!visible.length) {
      agendaWrap.replaceChildren(
        renderEmptyAgenda(
          "No listings match this view",
          s.q ? `Nothing matched “${s.q}”. Try clearing filters or sending a suggestion.` : "Try another mood pill or clear your active filters."
        )
      );
      return;
    }

    const sections = [];
    if (s.tab === "FOR_YOU" || s.tab === "ALL") {
      const grouped = groupItemsTemporally(visible);
      for (const g of grouped) {
        sections.push(
          el("section", { className: "pls-section" }, [
            el("div", { className: "pls-section-head" }, [
              el("div", { className: "pls-section-title-wrap" }, [
                el("h2", { className: "pls-section-title" }, g.title),
                el("span", { className: "pls-count-badge" }, String(g.items.length)),
              ]),
            ]),
            el("div", { className: "pls-card-list" }, g.items.map(renderPulseCard)),
          ])
        );
      }
    } else {
      const sectionLabel =
        s.tab === "EVENT" && s.freeOnly
          ? "Free & Fun Events"
          : CATEGORY_LABELS[s.tab] || s.tab;
      sections.push(
        el("section", { className: "pls-section" }, [
          el("div", { className: "pls-section-head" }, [
            el("div", { className: "pls-section-title-wrap" }, [
              el("h2", { className: "pls-section-title" }, sectionLabel),
              el("span", { className: "pls-count-badge" }, String(visible.length)),
            ]),
          ]),
          el("div", { className: "pls-card-list" }, visible.map(renderPulseCard)),
        ])
      );
    }

    const loadMoreEl =
      s.items.length < s.total
        ? el("div", { className: "pls-load-more-row" }, [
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
        : null;

    agendaWrap.replaceChildren(...sections, loadMoreEl);
  }

  function renderAll() {
    renderHeader();
    renderIntro();
    renderDayRibbon();
    renderMoodPills();
    renderAgenda();
  }

  const unsubscribe = store.subscribe((_s, reason) => {
    if (reason === "view") return;
    if (reason === "weather") {
      renderHeader();
      return;
    }
    if (reason === "calendar" && selectedDay) {
      // Refresh dayItems when calendar month arrives
      const merged = new Map(dayItems.map((it) => [it.id, it]));
      for (const it of store.state.calendarItems || []) {
        if (itemMatchesDay(it, selectedDay) && !merged.has(it.id)) {
          merged.set(it.id, it);
        }
      }
      dayItems = store
        .filterVisible([...merged.values()])
        .sort((a, b) => (a.event_time || "99:99").localeCompare(b.event_time || "99:99"));
    }
    renderAll();
  });

  renderAll();

  return () => {
    clearTimeout(searchDebounce);
    unsubscribe();
    rootEl.replaceChildren();
  };
}
