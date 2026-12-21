// View 5: Split Radar — Linear / Raycast 3-Pane Workspace

import { buildGoogleCalendarUrl, getIcsUrl, sendSearchFeedback } from "../api.js";
import {
  CATEGORY_LABELS,
  CAT_DOT_VAR,
  CAT_SINGULAR,
  ICONS,
  canAddToCalendar,
  el,
  formatCityShort,
  formatDateRange,
  formatLocation,
  formatPrice,
  pickSummary,
  renderLogoImg,
  safeExternalUrl,
  svgIcon,
} from "../core/format.js";
import { applyThemeAndWallpaper } from "../core/state.js";
import { track } from "../telemetry.js";

const RADAR_TABS = ["FOR_YOU", "EVENT", "JOB", "OPPORTUNITY", "DEAL", "NEWS", "SAVED"];

const TIMEFRAMES = [
  { value: "", label: "Anytime" },
  { value: "today", label: "Today" },
  { value: "week", label: "This week" },
  { value: "weekend", label: "Weekend" },
];

const CITIES = [
  { value: "", label: "All" },
  { value: "Helsinki", label: "Helsinki" },
  { value: "Espoo", label: "Espoo" },
  { value: "Otaniemi", label: "Otaniemi" },
  { value: "Vantaa", label: "Vantaa" },
  { value: "Online", label: "Online" },
];

const SORTS = [
  { value: "", label: "Smart" },
  { value: "date", label: "Soonest" },
  { value: "newest", label: "Newest" },
  { value: "quality", label: "Quality" },
];

export function mount(rootEl, store, modals) {
  let selectedId = null;
  let searchDebounce = null;
  let feedbackSentForQuery = null;

  const isMobileViewport = () => window.matchMedia("(max-width: 959px)").matches;
  const currentTheme = () =>
    document.documentElement.getAttribute("data-theme") === "light" ? "light" : "dark";

  // Persistent search input so typing never drops focus across store renders
  const searchInput = el("input", {
    type: "search",
    className: "rad-search-input",
    placeholder: "Search listings…",
    "aria-label": "Search listings",
    value: store.state.q || "",
  });
  const searchClearBtn = el(
    "button",
    {
      type: "button",
      className: "rad-search-clear",
      title: "Clear search",
      "aria-label": "Clear search",
      hidden: !store.state.q,
      onclick: () => {
        clearTimeout(searchDebounce);
        searchInput.value = "";
        searchClearBtn.hidden = true;
        searchKbd.hidden = false;
        store.setFilters({ q: "" });
        searchInput.focus();
      },
    },
    svgIcon(ICONS.close, 12)
  );
  const searchKbd = el("kbd", { className: "rad-kbd", hidden: Boolean(store.state.q) }, "/");

  searchInput.addEventListener("input", () => {
    const val = searchInput.value;
    searchClearBtn.hidden = !val;
    searchKbd.hidden = Boolean(val);
    clearTimeout(searchDebounce);
    searchDebounce = setTimeout(() => {
      if (store.state.q !== val.trim()) {
        store.setFilters({ q: val.trim() });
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
    } else if (e.key === "Escape") {
      e.preventDefault();
      searchInput.blur();
    }
  });

  const searchBox = el("div", { className: "rad-search-box" }, [
    el("span", { className: "rad-search-icon" }, svgIcon(ICONS.search, 14)),
    searchInput,
    searchClearBtn,
    searchKbd,
  ]);

  // Persistent layout containers
  const railCatsWrap = el("div", { className: "rad-section rad-rail-cats" });
  const railTimeWrap = el("div", { className: "rad-section" });
  const railCityWrap = el("div", { className: "rad-section" });
  const railToggleWrap = el("div", { className: "rad-section" });
  const railFooterWrap = el("div", { className: "rad-rail-footer" });

  const rail = el("aside", { className: "rad-rail", "aria-label": "Workspace filters" }, [
    el("div", { className: "rad-brand-row" }, [
      el("div", { style: "display:flex;align-items:center;gap:6px;" }, renderLogoImg("rad-logo", 88, 20)),
      el("span", { className: "rad-badge" }, "Radar"),
    ]),
    searchBox,
    railCatsWrap,
    railTimeWrap,
    railCityWrap,
    railToggleWrap,
    railFooterWrap,
  ]);

  const feedHeader = el("header", { className: "rad-feed-header" });
  const feedList = el("div", { className: "rad-feed-list", role: "listbox", "aria-label": "Listings" });
  const feedPane = el("section", { className: "rad-feed-pane", "aria-label": "Results feed" }, [
    feedHeader,
    feedList,
  ]);

  const inspectorPane = el("aside", { className: "rad-inspector", "aria-label": "Listing inspector" });

  const shell = el("div", { className: "rad-shell" }, [rail, feedPane, inspectorPane]);
  rootEl.replaceChildren(shell);

  function getCategoryCount(tab) {
    const cats = store.state.categories || {};
    if (tab === "SAVED") return store.state.savedIds.size;
    if (tab === "FOR_YOU") {
      const vals = Object.values(cats).filter((n) => typeof n === "number");
      return vals.length ? vals.reduce((a, b) => a + b, 0) : null;
    }
    return typeof cats[tab] === "number" ? cats[tab] : null;
  }

  function hasActiveFilters() {
    const s = store.state;
    return Boolean(s.q || s.city || s.district || s.freeOnly || s.isRemote || s.timeframe || s.lang || s.sort);
  }

  function getSelectedItem(visible) {
    if (!visible.length) return null;
    const found = visible.find((it) => it.id === selectedId);
    if (found) return found;
    selectedId = visible[0].id;
    return visible[0];
  }

  function selectItem(item, { openOnMobile = false, scrollRow = false } = {}) {
    if (!item) return;
    selectedId = item.id;
    updateRowSelectionVisuals();
    renderInspector(item);
    if (scrollRow) {
      const rowEl = feedList.querySelector(`[data-item-id="${item.id}"]`);
      if (rowEl && typeof rowEl.scrollIntoView === "function") {
        rowEl.scrollIntoView({ block: "nearest" });
      }
    }
    if (openOnMobile && isMobileViewport()) {
      modals.openItemDetail(item);
    }
  }

  function updateRowSelectionVisuals() {
    const rows = feedList.querySelectorAll(".rad-row");
    for (const r of rows) {
      const isSel = Number(r.dataset.itemId) === selectedId;
      r.classList.toggle("selected", isSel);
      r.setAttribute("aria-selected", isSel ? "true" : "false");
    }
  }

  function renderRail() {
    const s = store.state;

    if (document.activeElement !== searchInput) {
      searchInput.value = s.q || "";
      searchClearBtn.hidden = !s.q;
      searchKbd.hidden = Boolean(s.q);
    }

    // Categories
    railCatsWrap.replaceChildren(
      el("div", { className: "rad-section-label" }, "Streams"),
      ...RADAR_TABS.map((tab) => {
        const count = getCategoryCount(tab);
        const dot =
          tab === "FOR_YOU"
            ? el("span", { className: "tab-dot", style: "--dot: var(--rad-accent)" })
            : tab === "SAVED"
              ? svgIcon(ICONS.bookmark, 12)
              : el("span", { className: "tab-dot", style: `--dot: ${CAT_DOT_VAR[tab] || "var(--text)"}` });

        return el(
          "button",
          {
            type: "button",
            className: `rad-nav-btn${s.tab === tab ? " active" : ""}`,
            onclick: () => store.setFilters({ tab }),
          },
          [
            el("span", { className: "rad-nav-left" }, [dot, el("span", {}, CATEGORY_LABELS[tab] || tab)]),
            count !== null ? el("span", { className: "rad-nav-count" }, String(count)) : null,
          ]
        );
      })
    );

    // Timeframe
    railTimeWrap.replaceChildren(
      el("div", { className: "rad-section-label" }, "Timeframe"),
      el(
        "div",
        { className: "rad-chip-group" },
        TIMEFRAMES.map((tf) =>
          el(
            "button",
            {
              type: "button",
              className: `rad-filter-pill${(s.timeframe || "") === tf.value ? " active" : ""}`,
              onclick: () => store.setFilters({ timeframe: tf.value }),
            },
            tf.label
          )
        )
      )
    );

    // City
    railCityWrap.replaceChildren(
      el("div", { className: "rad-section-label" }, "Area"),
      el(
        "div",
        { className: "rad-chip-group" },
        CITIES.map((c) =>
          el(
            "button",
            {
              type: "button",
              className: `rad-filter-pill${(s.city || "") === c.value ? " active" : ""}`,
              onclick: () => store.setFilters({ city: c.value }),
            },
            c.label
          )
        )
      )
    );

    // Toggles
    railToggleWrap.replaceChildren(
      el("div", { className: "rad-section-label" }, "Options"),
      el(
        "button",
        {
          type: "button",
          role: "switch",
          "aria-checked": s.freeOnly ? "true" : "false",
          className: "rad-toggle-row",
          onclick: () => store.setFilters({ freeOnly: !s.freeOnly }),
        },
        [el("span", {}, "Free only"), el("span", { className: "rad-switch", "aria-hidden": "true" })]
      ),
      el(
        "button",
        {
          type: "button",
          role: "switch",
          "aria-checked": s.isRemote ? "true" : "false",
          className: "rad-toggle-row",
          onclick: () => store.setFilters({ isRemote: !s.isRemote }),
        },
        [el("span", {}, "Remote"), el("span", { className: "rad-switch", "aria-hidden": "true" })]
      )
    );

    // Footer controls
    const theme = currentTheme();
    const userLabel = s.session
      ? s.profile?.display_name || s.session.user?.email || "Account"
      : "Sign in";

    railFooterWrap.replaceChildren(
      el("div", { className: "rad-footer-actions" }, [
        el(
          "button",
          {
            type: "button",
            className: "rad-icon-btn",
            title: theme === "dark" ? "Switch to light mode" : "Switch to dark mode",
            "aria-label": theme === "dark" ? "Switch to light mode" : "Switch to dark mode",
            onclick: () => {
              const next = currentTheme() === "dark" ? "light" : "dark";
              applyThemeAndWallpaper(next, store.state.profile.wallpaper_theme);
              store.saveProfilePrefs({ theme: next });
              renderRail();
            },
          },
          svgIcon(theme === "dark" ? ICONS.sun : ICONS.moon, 14)
        ),
        el(
          "button",
          {
            type: "button",
            className: "rad-icon-btn",
            title: "Settings",
            "aria-label": "Settings",
            onclick: () => modals.openSettingsModal(),
          },
          svgIcon(ICONS.settings, 14)
        ),
        el(
          "button",
          {
            type: "button",
            className: "rad-icon-btn rad-auth-btn",
            onclick: () => (s.session ? modals.openSettingsModal("Personal") : modals.openAuthModal()),
          },
          userLabel
        ),
      ])
    );
  }

  function renderFeedHeader(visible) {
    const s = store.state;
    const baseTitle = CATEGORY_LABELS[s.tab] || s.tab;
    const titleText = s.q ? `${baseTitle} · “${s.q}”` : baseTitle;
    const countLabel =
      s.tab === "SAVED" || s.tab === "FOR_YOU"
        ? String(visible.length)
        : s.total > visible.length
          ? `${visible.length} / ${s.total}`
          : String(visible.length);

    const sortSelect = el(
      "select",
      {
        className: "rad-sort-select",
        "aria-label": "Sort results",
        onchange: (e) => store.setFilters({ sort: e.target.value }),
      },
      SORTS.map((opt) =>
        el(
          "option",
          { value: opt.value, selected: (s.sort || "") === opt.value },
          `Sort: ${opt.label}`
        )
      )
    );

    feedHeader.replaceChildren(
      el("div", { className: "rad-feed-title-wrap" }, [
        el("h1", { className: "rad-feed-title" }, titleText),
        el("span", { className: "rad-feed-count" }, countLabel),
      ]),
      el("div", { className: "rad-feed-controls" }, [
        hasActiveFilters()
          ? el(
              "button",
              {
                type: "button",
                className: "rad-reset-btn",
                onclick: () => store.resetFilters(),
              },
              "Reset"
            )
          : null,
        sortSelect,
      ])
    );
  }

  function renderZeroState() {
    const s = store.state;
    if (s.tab === "SAVED" && !s.session) {
      return el("div", { className: "rad-empty" }, [
        el("h3", {}, "Sign in to view Saved"),
        el("p", {}, "Bookmarks sync across devices once you sign in."),
        el(
          "button",
          {
            type: "button",
            className: "btn-primary",
            onclick: () => modals.openAuthModal("Sign in to access your saved listings."),
          },
          "Sign in"
        ),
      ]);
    }

    const qInput = el("input", {
      type: "text",
      className: "rad-feedback-input",
      placeholder: "Search query or topic (e.g. robotics meetups)",
      value: s.q || "",
    });
    const noteInput = el("input", {
      type: "text",
      className: "rad-feedback-input",
      placeholder: "Optional note — what source or city were you hoping for?",
    });
    const statusLine = el("p", { className: "field-hint", hidden: true });
    const submitBtn = el(
      "button",
      {
        type: "button",
        className: "rad-feedback-submit",
        onclick: async () => {
          const queryText = (qInput.value || s.q || "").trim();
          if (!queryText) {
            modals.showToast("Enter what you were looking for first.");
            qInput.focus();
            return;
          }
          submitBtn.disabled = true;
          submitBtn.textContent = "Sending…";
          try {
            await sendSearchFeedback(queryText, 0, noteInput.value.trim());
            feedbackSentForQuery = queryText;
            statusLine.textContent = "Sent! We use missing search logs to add new local sources.";
            statusLine.hidden = false;
            submitBtn.textContent = "Sent";
            modals.showToast("Search feedback sent.");
          } catch (err) {
            submitBtn.disabled = false;
            submitBtn.textContent = "Send feedback";
            modals.showToast(`Could not send feedback: ${err.message}`);
          }
        },
      },
      feedbackSentForQuery && feedbackSentForQuery === s.q ? "Sent" : "Send feedback"
    );

    return el("div", { className: "rad-empty" }, [
      el("h3", {}, "No matching listings"),
      el(
        "p",
        {},
        s.q
          ? `Nothing matched “${s.q}” with your current filters.`
          : "No items match your current filter combination."
      ),
      hasActiveFilters()
        ? el(
            "button",
            {
              type: "button",
              className: "btn-secondary",
              onclick: () => store.resetFilters(),
            },
            "Reset all filters"
          )
        : null,
      el("div", { className: "rad-feedback-box" }, [
        el("strong", {}, "Missing something in Helsinki, Espoo, or Vantaa?"),
        qInput,
        noteInput,
        statusLine,
        submitBtn,
      ]),
    ]);
  }

  function renderFeedList(visible) {
    const s = store.state;
    const prevScroll = feedList.scrollTop;

    if (s.error && !visible.length) {
      feedList.replaceChildren(
        el("div", { className: "rad-empty" }, [
          el("h3", {}, "Could not load listings"),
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
      const skels = Array.from({ length: 10 }, () =>
        el("div", { className: "rad-skeleton-row" }, [
          el("div", { className: "rad-skeleton-bar" }),
          el("div", { className: "rad-skeleton-bar short" }),
        ])
      );
      feedList.replaceChildren(...skels);
      return;
    }

    if (!visible.length) {
      feedList.replaceChildren(renderZeroState());
      return;
    }

    const activeItem = getSelectedItem(visible);
    const activeId = activeItem ? activeItem.id : null;

    const rows = visible.map((item) => {
      const isSelected = item.id === activeId;
      const isSaved = s.savedIds.has(item.id);
      const dotColor = CAT_DOT_VAR[item.category] || "var(--text)";
      const cityShort = formatCityShort(item);
      const dateStr = formatDateRange(item);
      const priceStr = formatPrice(item);
      const rightLabel = dateStr || priceStr;
      const occCount = Array.isArray(item.occurrences) && item.occurrences.length > 1 ? item.occurrences.length : 0;

      const bmSvg = svgIcon(ICONS.bookmark, 14);
      if (isSaved) bmSvg.setAttribute("fill", "currentColor");

      const metaParts = [];
      if (item.organization) metaParts.push(el("span", {}, item.organization));
      if (cityShort) {
        if (metaParts.length) metaParts.push(el("span", { className: "rad-row-sep" }, "·"));
        metaParts.push(el("span", {}, cityShort));
      }
      if (dateStr && priceStr) {
        if (metaParts.length) metaParts.push(el("span", { className: "rad-row-sep" }, "·"));
        metaParts.push(el("span", {}, priceStr));
      }

      const badges = [];
      if (item.ai_enriched) badges.push(el("span", { className: "rad-micro-badge", title: "AI summary (EU AI Act Art. 50)" }, "AI"));
      if (item.is_k18) badges.push(el("span", { className: "rad-micro-badge k18" }, "18+"));
      if (occCount) badges.push(el("span", { className: "rad-micro-badge" }, `${occCount} dates`));

      return el(
        "div",
        {
          className: `rad-row${isSelected ? " selected" : ""}`,
          role: "option",
          tabindex: "0",
          "aria-selected": isSelected ? "true" : "false",
          dataset: { itemId: String(item.id) },
          onclick: () => selectItem(item, { openOnMobile: true }),
          onkeydown: (e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              selectItem(item, { openOnMobile: true });
            }
          },
        },
        [
          el("div", { className: "rad-row-dot-col" }, [
            el("span", { className: "tab-dot", style: `--dot: ${dotColor}` }),
          ]),
          el("div", { className: "rad-row-main" }, [
            el("div", { className: "rad-row-top" }, [
              el("span", { className: "rad-row-title" }, item.title || "Untitled"),
              badges.length ? el("span", { className: "rad-row-badges" }, badges) : null,
            ]),
            metaParts.length ? el("div", { className: "rad-row-meta" }, metaParts) : null,
          ]),
          el("div", { className: "rad-row-right" }, [
            rightLabel ? el("span", { className: "rad-row-date" }, rightLabel) : null,
            el(
              "button",
              {
                type: "button",
                className: `rad-save-icon-btn${isSaved ? " saved" : ""}`,
                title: isSaved ? "Remove bookmark (s)" : "Save item (s)",
                "aria-label": isSaved ? "Remove bookmark" : "Save item",
                onclick: (e) => {
                  e.stopPropagation();
                  store.toggleSave(item);
                },
              },
              bmSvg
            ),
          ]),
        ]
      );
    });

    const loadMoreRow =
      s.items.length < s.total
        ? el("div", { className: "rad-load-more-wrap" }, [
            el(
              "button",
              {
                type: "button",
                className: "rad-load-more-btn",
                disabled: s.loading,
                onclick: () => store.loadItems({ reset: false }),
              },
              s.loading ? "Loading…" : `Load more (${s.total - s.items.length} remaining)`
            ),
          ])
        : null;

    feedList.replaceChildren(...rows, loadMoreRow);
    feedList.scrollTop = prevScroll;
  }

  function renderInspector(item) {
    if (!item) {
      inspectorPane.replaceChildren(
        el("div", { className: "rad-insp-empty" }, [
          el("p", {}, "Select a listing from the feed to inspect details."),
          el("div", { className: "rad-shortcuts-card" }, [
            el("kbd", { className: "rad-kbd" }, "j / k"),
            el("span", {}, "Move selection down / up"),
            el("kbd", { className: "rad-kbd" }, "s"),
            el("span", {}, "Save / unsave selected"),
            el("kbd", { className: "rad-kbd" }, "o"),
            el("span", {}, "Open original link"),
            el("kbd", { className: "rad-kbd" }, "/ or ⌘K"),
            el("span", {}, "Focus search"),
          ]),
        ])
      );
      return;
    }

    const s = store.state;
    const isSaved = s.savedIds.has(item.id);
    const extUrl = safeExternalUrl(item.action_link);
    const imgUrl = safeExternalUrl(item.image_url);
    const dotColor = CAT_DOT_VAR[item.category] || "var(--text)";
    const whenText = formatDateRange(item) || "Flexible / Ongoing";
    const whereText = formatLocation(item) || (item.is_remote ? "Remote" : "—");
    const priceText = formatPrice(item) || "—";
    const sourceText = item.source_attribution || item.source_slug || "—";
    const summaryText = pickSummary(item, s.profile.preferred_languages);
    const showCal = canAddToCalendar(item);
    const isJob = item.category === "JOB";

    let bannerNode = null;
    if (imgUrl) {
      const imgEl = el("img", {
        src: imgUrl,
        alt: item.title || "",
        referrerpolicy: "no-referrer",
      });
      bannerNode = el("div", { className: "rad-insp-banner" }, [imgEl]);
      imgEl.addEventListener("error", () => bannerNode.remove());
    }

    const bmIcon = svgIcon(ICONS.bookmark, 14);
    if (isSaved) bmIcon.setAttribute("fill", "currentColor");

    const occBlock =
      Array.isArray(item.occurrences) && item.occurrences.length > 1
        ? el("div", {}, [
            el("h3", { className: "rad-insp-subhead" }, `Upcoming dates (${item.occurrences.length})`),
            el(
              "ul",
              { className: "rad-occ-list" },
              item.occurrences.slice(0, 8).map((occ) => {
                const occUrl = safeExternalUrl(occ.action_link || item.action_link);
                return el("li", {}, [
                  el("span", {}, `${occ.event_date || ""}${occ.event_time ? ` · ${occ.event_time}` : ""}`),
                  occUrl
                    ? el("a", { href: occUrl, target: "_blank", rel: "noopener noreferrer" }, "Open")
                    : null,
                ]);
              })
            ),
          ])
        : null;

    inspectorPane.replaceChildren(
      ...[
        bannerNode,
        el("div", { className: "rad-insp-badges" }, [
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
                  title: "Summary and tags assisted by AI (EU AI Act Art. 50). Always check the original link.",
                },
                "AI summary"
              )
            : null,
          item.language ? el("span", { className: "meta-pill" }, item.language.toUpperCase()) : null,
        ]),
        el("h2", { className: "rad-insp-title" }, item.title || "Untitled"),
        item.organization ? el("p", { className: "rad-insp-org" }, item.organization) : null,
        el("div", { className: "rad-facts-grid" }, [
          el("div", { className: "rad-fact-cell" }, [
            el("span", { className: "rad-fact-label" }, "When"),
            el("span", { className: "rad-fact-val" }, whenText),
          ]),
          el("div", { className: "rad-fact-cell" }, [
            el("span", { className: "rad-fact-label" }, "Where"),
            el("span", { className: "rad-fact-val" }, whereText),
          ]),
          el("div", { className: "rad-fact-cell" }, [
            el("span", { className: "rad-fact-label" }, item.category === "OPPORTUNITY" && item.prize ? "Prize" : "Price / Pay"),
            el("span", { className: "rad-fact-val" }, priceText),
          ]),
          el("div", { className: "rad-fact-cell" }, [
            el("span", { className: "rad-fact-label" }, "Source"),
            el("span", { className: "rad-fact-val" }, sourceText),
          ]),
        ]),
        summaryText ? el("p", { className: "rad-insp-summary" }, summaryText) : null,
        occBlock,
        item.tags && item.tags.length
          ? el(
              "div",
              { className: "rad-insp-tags" },
              item.tags.slice(0, 10).map((t) => el("span", { className: "tag-chip" }, t.replace(/-/g, " ")))
            )
          : null,
        el("div", { className: "rad-insp-actions" }, [
          extUrl
            ? el(
                "a",
                {
                  href: extUrl,
                  target: "_blank",
                  rel: "noopener noreferrer",
                  className: "btn-primary",
                  onclick: () => track("click_out", { category: item.category, item_id: item.id }),
                },
                [isJob ? "View role" : "Open original", svgIcon(ICONS.external, 14)]
              )
            : null,
          el(
            "button",
            {
              type: "button",
              className: `btn-secondary${isSaved ? " is-saved" : ""}`,
              onclick: () => store.toggleSave(item),
            },
            [bmIcon, isSaved ? "Saved" : "Save"]
          ),
          showCal
            ? el(
                "a",
                {
                  href: getIcsUrl(item.id),
                  download: `decife-item-${item.id}.ics`,
                  className: "btn-secondary",
                  onclick: () => store.markCalendarAdd(item),
                },
                [svgIcon(ICONS.calendar, 14), ".ics"]
              )
            : null,
          showCal
            ? el(
                "a",
                {
                  href: buildGoogleCalendarUrl(item),
                  target: "_blank",
                  rel: "noopener noreferrer",
                  className: "btn-secondary",
                  onclick: () => store.markCalendarAdd(item),
                },
                "Google Calendar"
              )
            : null,
          el(
            "button",
            {
              type: "button",
              className: "btn-secondary",
              onclick: () => modals.copyShareLink(item),
            },
            [svgIcon(ICONS.share, 14), "Share link"]
          ),
        ]),
        el("div", { className: "rad-insp-footer" }, [
          el(
            "p",
            { className: "rad-insp-attr" },
            `${sourceText}${item.image_attribution ? ` · Photo: ${item.image_attribution}` : ""}`
          ),
          el("div", { className: "rad-insp-sec-btns" }, [
            el(
              "button",
              {
                type: "button",
                className: "text-action-btn",
                onclick: () => store.dismissItem(item),
              },
              "Not interested"
            ),
            el(
              "button",
              {
                type: "button",
                className: "text-action-btn",
                onclick: () => store.muteItemSource(item.source_slug, item.source_attribution),
              },
              "Mute source"
            ),
            el(
              "button",
              {
                type: "button",
                className: "text-action-btn",
                onclick: () => store.reportItemBroken(item),
              },
              "Report broken"
            ),
          ]),
        ]),
      ].filter(Boolean)
    );
  }

  function renderAll() {
    const visible = store.getVisibleItems();
    renderRail();
    renderFeedHeader(visible);
    renderFeedList(visible);
    renderInspector(getSelectedItem(visible));
  }

  function onKeyDown(e) {
    const backdrop = document.getElementById("modal-backdrop");
    if (backdrop && !backdrop.hidden) return;

    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
      e.preventDefault();
      searchInput.focus();
      searchInput.select();
      return;
    }

    const activeTag = document.activeElement ? document.activeElement.tagName : "";
    const isTyping =
      activeTag === "INPUT" ||
      activeTag === "TEXTAREA" ||
      activeTag === "SELECT" ||
      document.activeElement?.isContentEditable;
    if (isTyping) return;

    if (e.key === "/" && !e.metaKey && !e.ctrlKey && !e.altKey) {
      e.preventDefault();
      searchInput.focus();
      searchInput.select();
      return;
    }

    const visible = store.getVisibleItems();
    if (!visible.length) return;

    if (e.key === "ArrowDown" || e.key === "j") {
      e.preventDefault();
      const idx = visible.findIndex((it) => it.id === selectedId);
      const next = visible[Math.min(visible.length - 1, idx < 0 ? 0 : idx + 1)];
      selectItem(next, { scrollRow: true });
    } else if (e.key === "ArrowUp" || e.key === "k") {
      e.preventDefault();
      const idx = visible.findIndex((it) => it.id === selectedId);
      const prev = visible[Math.max(0, idx < 0 ? 0 : idx - 1)];
      selectItem(prev, { scrollRow: true });
    } else if (e.key === "s" && !e.metaKey && !e.ctrlKey) {
      const cur = getSelectedItem(visible);
      if (cur) {
        e.preventDefault();
        store.toggleSave(cur);
      }
    } else if (e.key === "o" && !e.metaKey && !e.ctrlKey) {
      const cur = getSelectedItem(visible);
      const url = cur && safeExternalUrl(cur.action_link);
      if (url) {
        e.preventDefault();
        track("click_out", { category: cur.category, item_id: cur.id });
        window.open(url, "_blank", "noopener,noreferrer");
      }
    }
  }

  document.addEventListener("keydown", onKeyDown);

  const unsubscribe = store.subscribe((_s, reason) => {
    if (reason === "view") return;
    if (reason === "weather") return;
    renderAll();
  });

  renderAll();

  return () => {
    clearTimeout(searchDebounce);
    unsubscribe();
    document.removeEventListener("keydown", onKeyDown);
    rootEl.replaceChildren();
  };
}
