// Decife Design Lab — View 4: Nordic Broadsheet (Editorial Front Page)

import { listItems, sendSearchFeedback } from "../api.js";
import {
  CATEGORY_LABELS,
  CAT_SINGULAR,
  ICONS,
  el,
  formatCityShort,
  formatDateRange,
  formatLocation,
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

const BS_NAV = [
  ["FOR_YOU", "Front Page"],
  ["EVENT", "Events"],
  ["JOB", "Jobs"],
  ["OPPORTUNITY", "Opportunities"],
  ["DEAL", "Deals"],
  ["NEWS", "News"],
  ["SAVED", "Saved"],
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

function helsinkiEditionDate() {
  try {
    return new Intl.DateTimeFormat("en-GB", {
      timeZone: "Europe/Helsinki",
      weekday: "short",
      day: "numeric",
      month: "short",
      year: "numeric",
    }).format(new Date());
  } catch {
    return helsinkiTodayIso();
  }
}

function shiftMonthYm(ym, delta) {
  const [y, m] = ym.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

function mergeUniqueItems(primary, extra) {
  const seen = new Set();
  const out = [];
  for (const it of [...primary, ...extra]) {
    if (!it || seen.has(it.id)) continue;
    seen.add(it.id);
    out.push(it);
  }
  return out;
}

export function mount(rootEl, store, modals) {
  let mounted = true;
  let searchOpen = Boolean(
    store.state.q ||
      store.state.city ||
      store.state.freeOnly ||
      store.state.isRemote ||
      store.state.timeframe ||
      store.state.sort
  );
  let searchTimer = null;
  let lastCalKey = "";
  let extraBuckets = { EVENT: [], JOB: [], OPPORTUNITY: [], DEAL: [], NEWS: [] };
  let extraBucketsAuthKey = null;
  let extraFetchInFlight = false;
  let extraExpanded = false;

  // Masthead persistent controls
  const editionDateLabel = el("span", {}, `Helsinki Edition · ${helsinkiEditionDate()}`);
  const weatherLabel = el("span", {}, "Capital Region");

  const searchToggleBtn = el(
    "button",
    {
      type: "button",
      className: "bs-util-btn",
      "aria-expanded": searchOpen ? "true" : "false",
      onclick: () => {
        searchOpen = !searchOpen;
        syncChrome();
        if (searchOpen) searchInput.focus();
      },
    },
    [svgIcon(ICONS.search, 13), el("span", {}, "Search")]
  );

  const settingsBtn = el(
    "button",
    {
      type: "button",
      className: "bs-util-btn",
      onclick: () => modals.openSettingsModal(),
    },
    [svgIcon(ICONS.settings, 13), el("span", {}, "Settings")]
  );

  const themeBtn = el("button", {
    type: "button",
    className: "bs-util-btn",
    onclick: () => {
      const next = store.state.profile.theme === "light" ? "dark" : "light";
      applyThemeAndWallpaper(next, store.state.profile.wallpaper_theme);
      store.saveProfilePrefs({ theme: next });
    },
  });

  const authBtn = el("button", {
    type: "button",
    className: "bs-util-cta",
    onclick: () => {
      if (store.state.session) modals.openOnboardingModal();
      else modals.openAuthModal();
    },
  });

  const navBtns = new Map();
  const navCounts = new Map();
  const navBar = el(
    "nav",
    { className: "bs-nav-bar", "aria-label": "Broadsheet sections" },
    [
      el(
        "div",
        { className: "bs-container bs-nav-list" },
        BS_NAV.map(([id, label]) => {
          const cnt = el("span", { className: "bs-nav-count" }, "");
          const btn = el(
            "button",
            {
              type: "button",
              className: "bs-nav-btn",
              onclick: () => {
                extraExpanded = false;
                store.setFilters({ tab: id }, { push: true });
              },
            },
            [el("span", {}, label), cnt]
          );
          navBtns.set(id, btn);
          navCounts.set(id, cnt);
          return btn;
        })
      ),
    ]
  );

  // Expandable Search Drawer
  const searchInput = el("input", {
    type: "search",
    className: "bs-search-input",
    placeholder: "Search headlines, organizations, venues, tags…",
    "aria-label": "Search Decife",
    value: store.state.q || "",
  });

  const searchClearBtn = el(
    "button",
    {
      type: "button",
      className: "bs-search-clear",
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

  const citySelect = el(
    "select",
    {
      className: "bs-select",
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
      className: "bs-select",
      "aria-label": "Sort",
      onchange: () => store.setFilters({ sort: sortSelect.value }),
    },
    [
      el("option", { value: "" }, "Sort: Smart"),
      el("option", { value: "date" }, "Sort: Soonest"),
      el("option", { value: "newest" }, "Sort: Newest"),
      el("option", { value: "quality" }, "Sort: Quality"),
    ]
  );

  const chipMap = new Map();
  for (const [k, label] of [
    ["freeOnly", "Free"],
    ["isRemote", "Remote"],
    ["today", "Today"],
    ["week", "This week"],
  ]) {
    chipMap.set(
      k,
      el(
        "button",
        {
          type: "button",
          className: "bs-chip-toggle",
          onclick: () => {
            if (k === "freeOnly") store.setFilters({ freeOnly: !store.state.freeOnly });
            else if (k === "isRemote") store.setFilters({ isRemote: !store.state.isRemote });
            else if (k === "today") store.setFilters({ timeframe: store.state.timeframe === "today" ? "" : "today" });
            else if (k === "week") store.setFilters({ timeframe: store.state.timeframe === "week" ? "" : "week" });
          },
        },
        label
      )
    );
  }

  const resetDrawerBtn = el(
    "button",
    {
      type: "button",
      className: "bs-util-btn",
      hidden: true,
      onclick: () => {
        searchInput.value = "";
        searchClearBtn.hidden = true;
        store.resetFilters();
      },
    },
    "Reset"
  );

  const searchDrawer = el("div", { className: "bs-search-drawer", hidden: !searchOpen }, [
    el("div", { className: "bs-container bs-search-row" }, [
      el("div", { className: "bs-search-input-wrap" }, [searchInput, searchClearBtn]),
      citySelect,
      sortSelect,
      chipMap.get("freeOnly"),
      chipMap.get("isRemote"),
      chipMap.get("today"),
      chipMap.get("week"),
      resetDrawerBtn,
    ]),
  ]);

  const masthead = el("header", { className: "bs-masthead" }, [
    el("div", { className: "bs-utility-strip" }, [
      el("div", { className: "bs-container bs-utility-inner" }, [
        el("div", { className: "bs-utility-left" }, [
          el("span", { className: "bs-edition-tag" }, editionDateLabel),
          el("span", { className: "bs-utility-sep" }, "|"),
          weatherLabel,
        ]),
        el("div", { className: "bs-utility-right" }, [searchToggleBtn, settingsBtn, themeBtn, authBtn]),
      ]),
    ]),
    el("div", { className: "bs-container bs-titleplate" }, [
      el(
        "button",
        {
          type: "button",
          className: "bs-brand-btn",
          title: "Decife — Front Page",
          onclick: () => {
            extraExpanded = false;
            store.setFilters({ tab: "FOR_YOU", q: "" }, { push: true });
          },
        },
        renderLogoImg("bs-masthead-logo", 172, 38)
      ),
      el(
        "p",
        { className: "bs-deck" },
        "Events, Jobs, Opportunities, Deals & News — curated calmly for the capital region"
      ),
    ]),
    navBar,
    searchDrawer,
  ]);

  const errorEl = el("div", { className: "bs-container", style: "padding-top:16px;", hidden: true });
  const mainContent = el("main", { className: "bs-container bs-main", "aria-live": "polite" });
  const shell = el("div", { className: "bs-shell" }, [masthead, errorEl, mainContent]);
  rootEl.appendChild(shell);

  function onKeyDown(e) {
    if (e.key === "/" && !e.ctrlKey && !e.metaKey && !e.altKey) {
      const tag = (document.activeElement && document.activeElement.tagName) || "";
      if (tag !== "INPUT" && tag !== "TEXTAREA" && tag !== "SELECT" && !document.body.classList.contains("modal-open")) {
        e.preventDefault();
        searchOpen = true;
        syncChrome();
        searchInput.focus();
      }
    }
  }
  document.addEventListener("keydown", onKeyDown);

  async function ensureFrontPageBuckets(visible) {
    const authKey = store.token() || "anon";
    if (extraBucketsAuthKey !== authKey) {
      extraBuckets = { EVENT: [], JOB: [], OPPORTUNITY: [], DEAL: [], NEWS: [] };
      extraBucketsAuthKey = authKey;
    }
    if (extraFetchInFlight) return;
    const counts = { EVENT: 0, JOB: 0, OPPORTUNITY: 0, DEAL: 0, NEWS: 0 };
    for (const it of visible) {
      if (counts[it.category] !== undefined) counts[it.category]++;
    }
    const needed = [];
    if (counts.EVENT < 6 && extraBuckets.EVENT.length === 0) needed.push("EVENT");
    if (counts.JOB < 6 && extraBuckets.JOB.length === 0) needed.push("JOB");
    if (counts.OPPORTUNITY < 3 && extraBuckets.OPPORTUNITY.length === 0) needed.push("OPPORTUNITY");
    if (counts.DEAL < 3 && extraBuckets.DEAL.length === 0) needed.push("DEAL");
    if (counts.NEWS < 4 && extraBuckets.NEWS.length === 0) needed.push("NEWS");
    if (!needed.length) return;

    extraFetchInFlight = true;
    try {
      const results = await Promise.all(
        needed.map((cat) =>
          listItems({ category: cat, limit: 9 }, store.token())
            .then((res) => [cat, res.items || []])
            .catch(() => [cat, []])
        )
      );
      if (!mounted) return;
      for (const [cat, items] of results) {
        extraBuckets[cat] = items;
      }
      renderBody();
    } finally {
      extraFetchInFlight = false;
    }
  }

  function makeEntryActions(item, { showOpen = true } = {}) {
    const isSaved = store.state.savedIds.has(item.id);
    const extUrl = safeExternalUrl(item.action_link);

    const saveBtn = el(
      "button",
      {
        type: "button",
        className: `bs-action-btn${isSaved ? " is-saved" : ""}`,
        "aria-pressed": isSaved ? "true" : "false",
        onclick: () => store.toggleSave(item),
      },
      [svgIcon(ICONS.bookmark, 12), el("span", {}, isSaved ? "Saved" : "Save")]
    );
    if (isSaved) {
      const p = saveBtn.querySelector("svg path");
      if (p) p.setAttribute("fill", "currentColor");
    }

    const moreBtn = el(
      "button",
      {
        type: "button",
        className: "bs-action-btn bs-action-icon",
        "aria-label": "More options",
        title: "More actions",
        "data-popover-trigger": "1",
        onclick: () => modals.openCardMenu(moreBtn, item),
      },
      svgIcon(ICONS.more, 13)
    );

    return el("div", { className: "bs-entry-actions" }, [
      saveBtn,
      moreBtn,
      showOpen && extUrl
        ? el(
            "a",
            {
              href: extUrl,
              target: "_blank",
              rel: "noopener noreferrer",
              className: "bs-action-btn",
              onclick: () => track("click_out", { category: item.category, item_id: item.id }),
            },
            ["Open", svgIcon(ICONS.external, 11)]
          )
        : null,
    ]);
  }

  function makeBadges(item) {
    const out = [];
    const price = formatPrice(item);
    if (price) out.push(el("span", { className: "bs-tag-badge" }, price));
    if (item.is_k18) out.push(el("span", { className: "bs-tag-badge bs-tag-k18" }, "18+"));
    if (item.ai_enriched) {
      out.push(
        el(
          "span",
          {
            className: "bs-tag-badge",
            title: "Summary assisted by AI (EU AI Act Art. 50). Click Open for the original source.",
          },
          "AI"
        )
      );
    }
    if (Array.isArray(item.occurrences) && item.occurrences.length > 1) {
      out.push(el("span", { className: "bs-tag-badge" }, `${item.occurrences.length} dates`));
    }
    return out;
  }

  function renderFrontPage(visible) {
    ensureFrontPageBuckets(visible);

    const poolEvents = store.filterVisible(
      mergeUniqueItems(
        visible.filter((it) => it.category === "EVENT"),
        extraBuckets.EVENT
      )
    );
    const poolJobs = store.filterVisible(
      mergeUniqueItems(
        visible.filter((it) => it.category === "JOB"),
        extraBuckets.JOB
      )
    );
    const poolOpps = store.filterVisible(
      mergeUniqueItems(
        visible.filter((it) => it.category === "OPPORTUNITY"),
        extraBuckets.OPPORTUNITY
      )
    );
    const poolDeals = store.filterVisible(
      mergeUniqueItems(
        visible.filter((it) => it.category === "DEAL"),
        extraBuckets.DEAL
      )
    );
    const poolNews = store.filterVisible(
      mergeUniqueItems(
        visible.filter((it) => it.category === "NEWS"),
        extraBuckets.NEWS
      )
    );

    const usedIds = new Set();

    // 1. Lead Story: prefer high-ranking item with image from visible
    const lead =
      visible.find((it) => safeExternalUrl(it.image_url) && it.category !== "JOB") ||
      visible[0] ||
      poolEvents[0] ||
      poolNews[0];

    if (lead) usedIds.add(lead.id);

    const subLeads = visible.filter((it) => !usedIds.has(it.id) && it.category !== "JOB").slice(0, 2);
    for (const s of subLeads) usedIds.add(s.id);

    // 2. Today's Agenda (01..06): upcoming events + items with deadlines
    const agendaCandidates = mergeUniqueItems(
      poolEvents,
      visible.filter((it) => it.event_date || it.deadline)
    )
      .filter((it) => !usedIds.has(it.id) && (it.event_date || it.deadline))
      .sort((a, b) => {
        const da = (a.event_date || a.deadline || "9999").slice(0, 10) + (a.event_time || "99:99");
        const db = (b.event_date || b.deadline || "9999").slice(0, 10) + (b.event_time || "99:99");
        return da.localeCompare(db);
      })
      .slice(0, 6);
    for (const a of agendaCandidates) usedIds.add(a.id);

    const sections = [];

    // Section 1: Asymmetric 2-column broadsheet hero
    if (lead) {
      const leadImg = safeExternalUrl(lead.image_url);
      const leadPhotoWrap = leadImg
        ? el("div", { className: "bs-lead-photo-wrap", onclick: () => modals.openItemDetail(lead) }, [
            el("img", {
              src: leadImg,
              alt: lead.title || "Lead story image",
              className: "bs-lead-photo",
              referrerpolicy: "no-referrer",
              onerror: (e) => {
                const wrap = e.currentTarget.parentElement;
                if (wrap) wrap.remove();
              },
            }),
          ])
        : null;

      const leadSummary = pickSummary(lead, store.state.profile.preferred_languages);
      const leadFacts = [
        lead.organization,
        formatDateRange(lead),
        formatLocation(lead),
        formatPrice(lead),
        lead.source_attribution ? `via ${lead.source_attribution}` : "",
      ].filter(Boolean);

      const leadCol = el("div", { className: "bs-lead-col" }, [
        el("article", { className: "bs-lead-story" }, [
          el("div", { className: "bs-kicker" }, [
            el("span", {}, "Lead Dispatch"),
            el("span", {}, "·"),
            el("span", {}, CAT_SINGULAR[lead.category] || lead.category),
          ]),
          leadPhotoWrap,
          el(
            "h1",
            {
              className: "bs-serif-title bs-lead-headline",
              onclick: () => modals.openItemDetail(lead),
            },
            lead.title
          ),
          leadSummary ? el("p", { className: "bs-lead-summary" }, leadSummary) : null,
          leadFacts.length
            ? el("div", { className: "bs-meta-line" }, [
                ...leadFacts.map((f, i) => (i > 0 ? [el("span", {}, "·"), el("span", {}, f)] : [el("span", {}, f)])).flat(),
                ...makeBadges(lead),
              ])
            : null,
          makeEntryActions(lead),
        ]),
        subLeads.length
          ? el(
              "div",
              { className: "bs-sublead-grid" },
              subLeads.map((sub) => {
                const sum = pickSummary(sub, store.state.profile.preferred_languages);
                return el("article", { className: "bs-sublead-item" }, [
                  el("div", { className: "bs-kicker" }, CAT_SINGULAR[sub.category] || sub.category),
                  el(
                    "h2",
                    {
                      className: "bs-serif-title bs-sublead-title",
                      onclick: () => modals.openItemDetail(sub),
                    },
                    sub.title
                  ),
                  sum ? el("p", { className: "bs-sublead-summary" }, sum) : null,
                  el("div", { className: "bs-meta-line" }, [
                    sub.organization ? el("span", {}, sub.organization) : null,
                    formatDateRange(sub) ? el("span", {}, formatDateRange(sub)) : null,
                  ]),
                  makeEntryActions(sub),
                ]);
              })
            )
          : null,
      ]);

      const agendaCol = el("aside", { className: "bs-agenda-col", "aria-label": "Today's Agenda" }, [
        el("div", { className: "bs-section-rule" }, [
          el("h2", { className: "bs-section-heading" }, "Today's Agenda"),
          el(
            "button",
            {
              type: "button",
              className: "bs-section-link",
              onclick: () => store.setFilters({ tab: "EVENT" }, { push: true }),
            },
            "All Events →"
          ),
        ]),
        agendaCandidates.length
          ? el(
              "div",
              { className: "bs-agenda-list" },
              agendaCandidates.map((ev, idx) => {
                const num = String(idx + 1).padStart(2, "0");
                const meta = [formatDateRange(ev), formatCityShort(ev), formatPrice(ev)].filter(Boolean).join(" · ");
                return el("article", { className: "bs-agenda-row" }, [
                  el("span", { className: "bs-agenda-num" }, num),
                  el("div", { className: "bs-agenda-body" }, [
                    el("div", { className: "bs-kicker" }, CAT_SINGULAR[ev.category] || ev.category),
                    el(
                      "h3",
                      {
                        className: "bs-serif-title bs-agenda-title",
                        onclick: () => modals.openItemDetail(ev),
                      },
                      ev.title
                    ),
                    meta ? el("div", { className: "bs-meta-line" }, meta) : null,
                    makeEntryActions(ev, { showOpen: false }),
                  ]),
                ]);
              })
            )
          : el("p", { className: "bs-meta-line" }, "No upcoming agenda entries right now."),
      ]);

      sections.push(el("section", { className: "bs-hero-grid" }, [leadCol, agendaCol]));
    }

    // Section 2: Full-width Jobs Classifieds (zero images, typographic columns)
    const jobsSlice = poolJobs.slice(0, 9);
    if (jobsSlice.length) {
      sections.push(
        el("section", { "aria-label": "Jobs Classifieds" }, [
          el("div", { className: "bs-section-rule" }, [
            el("h2", { className: "bs-section-heading" }, "Careers & Roles — Classifieds"),
            el(
              "button",
              {
                type: "button",
                className: "bs-section-link",
                onclick: () => store.setFilters({ tab: "JOB" }, { push: true }),
              },
              "All Jobs →"
            ),
          ]),
          el(
            "div",
            { className: "bs-classifieds-grid" },
            jobsSlice.map((job) => {
              const loc = formatLocation(job) || (job.is_remote ? "Remote" : "");
              const dl = job.deadline ? `DL ${formatShortDate(job.deadline)}` : "";
              const pay = formatPrice(job);
              return el("article", { className: "bs-classified-cell" }, [
                job.organization ? el("span", { className: "bs-classified-org" }, job.organization) : null,
                el(
                  "h3",
                  {
                    className: "bs-serif-title bs-classified-title",
                    onclick: () => modals.openItemDetail(job),
                  },
                  job.title
                ),
                el("div", { className: "bs-meta-line" }, [
                  loc ? el("span", {}, loc) : null,
                  pay ? el("span", {}, pay) : null,
                  dl ? el("span", {}, dl) : null,
                ]),
                makeEntryActions(job),
              ]);
            })
          ),
        ])
      );
    }

    // Section 3: Deals & Opportunities Ledger
    const ledgerItems = [];
    const maxLen = Math.max(poolOpps.length, poolDeals.length);
    for (let i = 0; i < maxLen && ledgerItems.length < 6; i++) {
      if (poolOpps[i] && !usedIds.has(poolOpps[i].id)) ledgerItems.push(poolOpps[i]);
      if (ledgerItems.length >= 6) break;
      if (poolDeals[i] && !usedIds.has(poolDeals[i].id)) ledgerItems.push(poolDeals[i]);
    }
    if (ledgerItems.length) {
      sections.push(
        el("section", { "aria-label": "Deals and Opportunities Ledger" }, [
          el("div", { className: "bs-section-rule" }, [
            el("h2", { className: "bs-section-heading" }, "Grants, Competitions & Deals — Ledger"),
            el("div", { style: "display:flex;gap:14px;" }, [
              el(
                "button",
                {
                  type: "button",
                  className: "bs-section-link",
                  onclick: () => store.setFilters({ tab: "OPPORTUNITY" }, { push: true }),
                },
                "Opportunities →"
              ),
              el(
                "button",
                {
                  type: "button",
                  className: "bs-section-link",
                  onclick: () => store.setFilters({ tab: "DEAL" }, { push: true }),
                },
                "Deals →"
              ),
            ]),
          ]),
          el(
            "div",
            { className: "bs-ledger-grid" },
            ledgerItems.map((it) => {
              const sum = pickSummary(it, store.state.profile.preferred_languages);
              const meta = [it.organization, formatPrice(it), formatDateRange(it)].filter(Boolean).join(" · ");
              return el("article", { className: "bs-ledger-cell" }, [
                el("div", { className: "bs-kicker" }, CAT_SINGULAR[it.category] || it.category),
                el(
                  "h3",
                  {
                    className: "bs-serif-title bs-ledger-title",
                    onclick: () => modals.openItemDetail(it),
                  },
                  it.title
                ),
                sum ? el("p", { className: "bs-ledger-summary" }, sum) : null,
                meta ? el("div", { className: "bs-meta-line" }, meta) : null,
                makeEntryActions(it),
              ]);
            })
          ),
        ])
      );
    }

    // Section 4: Latest News Wire
    const newsSlice = poolNews.filter((it) => !usedIds.has(it.id)).slice(0, 6);
    if (newsSlice.length) {
      sections.push(
        el("section", { "aria-label": "Latest News Wire" }, [
          el("div", { className: "bs-section-rule" }, [
            el("h2", { className: "bs-section-heading" }, "Capital Wire — Latest News"),
            el(
              "button",
              {
                type: "button",
                className: "bs-section-link",
                onclick: () => store.setFilters({ tab: "NEWS" }, { push: true }),
              },
              "All News →"
            ),
          ]),
          el(
            "div",
            { className: "bs-wire-list" },
            newsSlice.map((it) => {
              const sum = pickSummary(it, store.state.profile.preferred_languages);
              return el("article", { className: "bs-wire-row" }, [
                el("div", { className: "bs-meta-line" }, [
                  el("span", { className: "bs-kicker" }, it.source_attribution || "Wire"),
                  it.language ? el("span", {}, it.language.toUpperCase()) : null,
                ]),
                el(
                  "h3",
                  {
                    className: "bs-serif-title bs-wire-title",
                    onclick: () => modals.openItemDetail(it),
                  },
                  it.title
                ),
                sum ? el("p", { className: "bs-ledger-summary" }, sum) : null,
                makeEntryActions(it),
              ]);
            })
          ),
        ])
      );
    }

    // Section 5: "More editions" Load more / archive grid below if browsing further
    const shownFrontIds = new Set([
      ...usedIds,
      ...jobsSlice.map((x) => x.id),
      ...ledgerItems.map((x) => x.id),
      ...newsSlice.map((x) => x.id),
    ]);
    const restVisible = visible.filter((it) => !shownFrontIds.has(it.id));
    const canLoadMoreFromServer = store.state.items.length < store.state.total;

    if (extraExpanded && restVisible.length) {
      sections.push(
        el("section", { "aria-label": "More editions" }, [
          el("div", { className: "bs-section-rule" }, [
            el("h2", { className: "bs-section-heading" }, "More from Today's Edition"),
          ]),
          renderEditorialGrid(restVisible),
        ])
      );
    }

    if ((!extraExpanded && restVisible.length > 0) || canLoadMoreFromServer) {
      sections.push(
        el("div", { className: "bs-more-editions" }, [
          el(
            "button",
            {
              type: "button",
              className: "bs-more-btn",
              disabled: store.state.loading,
              onclick: () => {
                if (!extraExpanded && restVisible.length > 0) {
                  extraExpanded = true;
                  renderBody();
                } else {
                  extraExpanded = true;
                  store.loadItems({ reset: false });
                }
              },
            },
            store.state.loading ? "Loading edition…" : "More editions"
          ),
        ])
      );
    }

    mainContent.replaceChildren(...sections);
  }

  function renderEditorialGrid(items) {
    return el(
      "div",
      { className: "bs-editorial-grid" },
      items.map((item) => {
        const imgUrl = safeExternalUrl(item.image_url);
        const sum = pickSummary(item, store.state.profile.preferred_languages);
        const facts = [
          item.organization,
          formatDateRange(item),
          formatLocation(item),
          item.source_attribution ? `via ${item.source_attribution}` : "",
        ].filter(Boolean);

        return el("article", { className: "bs-editorial-card", dataset: { itemId: String(item.id) } }, [
          el("div", { style: "display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;" }, [
            el("span", { className: "bs-kicker" }, CAT_SINGULAR[item.category] || item.category),
            el("div", { style: "display:flex;gap:4px;flex-wrap:wrap;" }, makeBadges(item)),
          ]),
          imgUrl
            ? el("div", { className: "bs-editorial-photo-wrap", onclick: () => modals.openItemDetail(item) }, [
                el("img", {
                  src: imgUrl,
                  alt: item.title || "Editorial photo",
                  className: "bs-editorial-photo",
                  loading: "lazy",
                  referrerpolicy: "no-referrer",
                  onerror: (e) => {
                    const wrap = e.currentTarget.parentElement;
                    if (wrap) wrap.remove();
                  },
                }),
              ])
            : null,
          el(
            "h2",
            {
              className: "bs-serif-title bs-editorial-title",
              onclick: () => modals.openItemDetail(item),
            },
            item.title
          ),
          sum ? el("p", { className: "bs-editorial-summary" }, sum) : null,
          facts.length
            ? el(
                "div",
                { className: "bs-meta-line" },
                facts.map((f, i) => (i > 0 ? [el("span", {}, "·"), el("span", {}, f)] : [el("span", {}, f)])).flat()
              )
            : null,
          makeEntryActions(item),
        ]);
      })
    );
  }

  function renderCalendarSection() {
    const todayIso = helsinkiTodayIso();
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
      cells.push(el("div", { className: "bs-cal-cell is-pad", "aria-hidden": "true" }));
    }
    for (let day = 1; day <= daysInMonth; day++) {
      const iso = `${ym}-${String(day).padStart(2, "0")}`;
      const dayEvs = (byDate.get(iso) || [])
        .slice()
        .sort((a, b) => (a.event_time || "99:99").localeCompare(b.event_time || "99:99"));
      const isToday = iso === todayIso;

      cells.push(
        el("div", { className: `bs-cal-cell${isToday ? " is-today" : ""}` }, [
          el(
            "button",
            {
              type: "button",
              className: "bs-cal-day-btn",
              onclick: () => {
                store.setFilters(
                  { selectedCalendarDay: store.state.selectedCalendarDay === iso ? "" : iso },
                  { reload: false }
                );
              },
            },
            [el("span", {}, String(day)), dayEvs.length ? el("span", { style: "font-weight:400;opacity:0.6;" }, String(dayEvs.length)) : null]
          ),
          ...dayEvs.slice(0, 4).map((ev) =>
            el(
              "button",
              {
                type: "button",
                className: "bs-cal-pill",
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
                  className: "bs-section-link",
                  style: "font-size:11px;text-align:left;",
                  onclick: () => store.setFilters({ selectedCalendarDay: iso }, { reload: false }),
                },
                `+${dayEvs.length - 4} more`
              )
            : null,
        ])
      );
    }

    const selectedIso = store.state.selectedCalendarDay;
    const selectedDayItems = selectedIso
      ? (byDate.get(selectedIso) || [])
          .slice()
          .sort((a, b) => (a.event_time || "99:99").localeCompare(b.event_time || "99:99"))
      : [];

    return el("div", { className: "bs-cal-wrap" }, [
      el("div", { className: "bs-cal-head" }, [
        el("h2", { className: "bs-cal-month" }, monthTitle),
        el("div", { style: "display:flex;gap:6px;" }, [
          el(
            "button",
            {
              type: "button",
              className: "bs-util-btn",
              onclick: () => store.loadCalendarMonth(shiftMonthYm(ym, -1)),
            },
            "← Prev"
          ),
          el(
            "button",
            {
              type: "button",
              className: "bs-util-btn",
              onclick: () => store.loadCalendarMonth(todayIso.slice(0, 7)),
            },
            "Today"
          ),
          el(
            "button",
            {
              type: "button",
              className: "bs-util-btn",
              onclick: () => store.loadCalendarMonth(shiftMonthYm(ym, 1)),
            },
            "Next →"
          ),
        ]),
      ]),
      ongoing.length
        ? el("div", { className: "bs-ongoing-strip" }, [
            el("span", { className: "bs-kicker" }, `Ongoing Exhibitions & Series (${ongoing.length})`),
            el(
              "div",
              { style: "display:flex;flex-wrap:wrap;gap:6px;" },
              ongoing.slice(0, 10).map((ev) =>
                el(
                  "button",
                  {
                    type: "button",
                    className: "bs-action-btn",
                    onclick: () => modals.openItemDetail(ev),
                  },
                  ev.title
                )
              )
            ),
          ])
        : null,
      el("div", { className: "bs-cal-scroll" }, [
        el("div", { className: "bs-cal-table" }, [
          el(
            "div",
            { className: "bs-cal-dow" },
            ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => el("div", {}, d))
          ),
          el("div", { className: "bs-cal-grid" }, cells),
        ]),
      ]),
      selectedIso
        ? el("div", { style: "border-top:1px solid var(--border);padding-top:12px;display:flex;flex-direction:column;gap:8px;" }, [
            el("div", { style: "display:flex;justify-content:space-between;align-items:center;" }, [
              el("strong", {}, `${formatShortDate(selectedIso)} (${selectedDayItems.length})`),
              el(
                "button",
                {
                  type: "button",
                  className: "bs-section-link",
                  onclick: () => store.setFilters({ selectedCalendarDay: "" }, { reload: false }),
                },
                "Close"
              ),
            ]),
            ...(selectedDayItems.length
              ? selectedDayItems.map((ev) =>
                  el("div", { style: "display:flex;justify-content:space-between;align-items:center;gap:12px;padding:6px 0;border-top:1px solid var(--border);" }, [
                    el("div", { style: "min-width:0;flex:1;" }, [
                      el(
                        "div",
                        {
                          className: "bs-serif-title",
                          style: "font-size:16px;",
                          onclick: () => modals.openItemDetail(ev),
                        },
                        `${ev.event_time ? `${ev.event_time.slice(0, 5)} · ` : ""}${ev.title}`
                      ),
                      el(
                        "div",
                        { className: "bs-meta-line" },
                        [ev.organization, formatCityShort(ev), formatPrice(ev)].filter(Boolean).join(" · ")
                      ),
                    ]),
                    makeEntryActions(ev, { showOpen: false }),
                  ])
                )
              : [el("p", { className: "bs-meta-line" }, "No events scheduled on this date.")]),
          ])
        : null,
    ]);
  }

  function renderCategoryOrSearch(visible) {
    const s = store.state;
    const isEvents = s.tab === "EVENT";
    const isCalendar = isEvents && s.eventsLayout === "calendar";
    const hasFilters = Boolean(s.q || s.city || s.freeOnly || s.isRemote || s.timeframe || s.sort);

    let title = CATEGORY_LABELS[s.tab] || "Edition";
    if (s.tab === "FOR_YOU") title = s.q ? `Search: “${s.q}”` : "Filtered Edition";
    else if (s.tab === "JOB") title = "Jobs Classifieds";
    else if (s.tab === "SAVED") title = "Saved Edition";

    const headerBar = el("div", { className: "bs-section-header" }, [
      el("div", {}, [
        el("h1", { className: "bs-page-title" }, title),
        el(
          "p",
          { className: "bs-page-meta" },
          isCalendar
            ? `${store.filterVisible(s.calendarItems || []).length} events in calendar`
            : `${visible.length} of ${s.total || visible.length} dispatches`
        ),
      ]),
      el("div", { style: "display:flex;align-items:center;gap:10px;flex-wrap:wrap;" }, [
        isEvents
          ? el("div", { className: "bs-seg-control", role: "group", "aria-label": "Events layout" }, [
              el(
                "button",
                {
                  type: "button",
                  className: `bs-seg-btn${!isCalendar ? " active" : ""}`,
                  onclick: () => store.setFilters({ eventsLayout: "cards" }, { reload: false }),
                },
                "Cards"
              ),
              el(
                "button",
                {
                  type: "button",
                  className: `bs-seg-btn${isCalendar ? " active" : ""}`,
                  onclick: () => {
                    store.setFilters({ eventsLayout: "calendar" }, { reload: false });
                    store.loadCalendarMonth(s.calendarMonth);
                  },
                },
                "Calendar"
              ),
            ])
          : null,
        hasFilters
          ? el(
              "button",
              {
                type: "button",
                className: "bs-util-btn",
                onclick: () => {
                  searchInput.value = "";
                  searchClearBtn.hidden = true;
                  store.resetFilters();
                },
              },
              "Reset filters"
            )
          : null,
      ]),
    ]);

    if (isCalendar) {
      const calKey = `${s.calendarMonth}|${s.city}|${s.freeOnly}|${s.q}`;
      if (calKey !== lastCalKey) {
        lastCalKey = calKey;
        store.loadCalendarMonth(s.calendarMonth);
      }
      mainContent.replaceChildren(headerBar, renderCalendarSection());
      return;
    }

    if (s.loading && visible.length === 0) {
      const skels = Array.from({ length: 4 }, () => el("div", { className: "bs-skeleton" }));
      mainContent.replaceChildren(headerBar, el("div", { className: "bs-skeleton-grid" }, skels));
      return;
    }

    if (visible.length === 0) {
      const isSignedOutSaved = s.tab === "SAVED" && !s.session;
      const noteInput = el("input", {
        type: "text",
        className: "bs-feedback-input",
        placeholder: "What source, venue, or keyword were you looking for?",
      });
      const submitBtn = el(
        "button",
        {
          type: "submit",
          className: "bs-util-cta",
        },
        "Send note"
      );

      const feedbackForm = s.q
        ? el(
            "form",
            {
              className: "bs-feedback-form",
              onsubmit: async (e) => {
                e.preventDefault();
                submitBtn.disabled = true;
                try {
                  await sendSearchFeedback(s.q, 0, noteInput.value.trim());
                  modals.showToast("Note received by the editors. Thank you!");
                  noteInput.value = "";
                } catch {
                  modals.showToast("Could not send feedback right now.");
                } finally {
                  submitBtn.disabled = false;
                }
              },
            },
            [
              el("strong", { style: "font-size:13px;" }, `Nothing matched “${s.q}”.`),
              el("span", { style: "font-size:12px;color:var(--muted-readable);" }, "Let us know what we should cover next:"),
              el("div", { className: "bs-feedback-row" }, [noteInput, submitBtn]),
            ]
          )
        : null;

      const emptyBox = el("div", { className: "bs-empty-box" }, [
        el(
          "h2",
          {},
          isSignedOutSaved
            ? "Sign in to open your Saved edition"
            : s.tab === "SAVED"
              ? "Your Saved edition is empty"
              : "No dispatches match this filter"
        ),
        el(
          "p",
          {},
          isSignedOutSaved
            ? "Keep bookmarks synced across sessions and devices."
            : s.tab === "SAVED"
              ? "Click Save on any headline or classified to file it here."
              : "Try clearing active filters or returning to the Front Page."
        ),
        isSignedOutSaved
          ? el(
              "button",
              {
                type: "button",
                className: "bs-util-cta",
                onclick: () => modals.openAuthModal("Sign in to view your saved bookmarks."),
              },
              "Sign in"
            )
          : el(
              "button",
              {
                type: "button",
                className: "bs-util-cta",
                onclick: () => {
                  searchInput.value = "";
                  searchClearBtn.hidden = true;
                  if (s.tab === "SAVED") store.setFilters({ tab: "FOR_YOU", q: "" });
                  else store.resetFilters();
                },
              },
              s.tab === "SAVED" ? "Return to Front Page" : "Reset filters"
            ),
        feedbackForm,
      ]);

      mainContent.replaceChildren(headerBar, emptyBox);
      return;
    }

    const listEl =
      s.tab === "JOB"
        ? el(
            "div",
            { className: "bs-classifieds-grid" },
            visible.map((job) => {
              const loc = formatLocation(job) || (job.is_remote ? "Remote" : "");
              const dl = job.deadline ? `DL ${formatShortDate(job.deadline)}` : "";
              const pay = formatPrice(job);
              const sum = pickSummary(job, s.profile.preferred_languages);
              return el("article", { className: "bs-classified-cell", dataset: { itemId: String(job.id) } }, [
                job.organization ? el("span", { className: "bs-classified-org" }, job.organization) : null,
                el(
                  "h2",
                  {
                    className: "bs-serif-title bs-classified-title",
                    onclick: () => modals.openItemDetail(job),
                  },
                  job.title
                ),
                sum ? el("p", { className: "bs-ledger-summary" }, sum) : null,
                el("div", { className: "bs-meta-line" }, [
                  loc ? el("span", {}, loc) : null,
                  pay ? el("span", {}, pay) : null,
                  dl ? el("span", {}, dl) : null,
                  ...makeBadges(job),
                ]),
                makeEntryActions(job),
              ]);
            })
          )
        : renderEditorialGrid(visible);

    const children = [headerBar, listEl];
    if (s.tab !== "SAVED" && s.items.length < s.total) {
      const remaining = Math.max(0, s.total - s.items.length);
      children.push(
        el("div", { className: "bs-more-editions" }, [
          el(
            "button",
            {
              type: "button",
              className: "bs-more-btn",
              disabled: s.loading,
              onclick: () => store.loadItems({ reset: false }),
            },
            s.loading ? "Loading…" : `More editions (${remaining} remaining)`
          ),
        ])
      );
    }

    mainContent.replaceChildren(...children);
  }

  function syncChrome() {
    const s = store.state;
    const cityPrefix = s.city && s.city !== "Online" ? s.city : "Helsinki";
    editionDateLabel.textContent = `${cityPrefix} Edition · ${helsinkiEditionDate()}`;

    if (s.weather && typeof s.weather.temp === "number") {
      weatherLabel.textContent = `${s.weather.city} ${s.weather.temp}°C · ${s.weather.label}`;
    } else {
      weatherLabel.textContent = "Capital Region · Public Beta";
    }

    const isLight = s.profile.theme === "light";
    themeBtn.replaceChildren(svgIcon(isLight ? ICONS.moon : ICONS.sun, 13), el("span", {}, isLight ? "Dark" : "Light"));

    if (s.session) {
      const first = (s.profile.display_name || "").trim().split(/\s+/)[0];
      authBtn.textContent = first ? `Personalize · ${first}` : "Personalize";
    } else {
      authBtn.textContent = "Sign in";
    }

    const hasFilters = Boolean(s.q || s.city || s.freeOnly || s.isRemote || s.timeframe || s.sort);
    const drawerVisible = searchOpen || hasFilters;
    searchDrawer.hidden = !drawerVisible;
    searchToggleBtn.classList.toggle("active", drawerVisible);
    searchToggleBtn.setAttribute("aria-expanded", drawerVisible ? "true" : "false");
    resetDrawerBtn.hidden = !hasFilters;

    if (document.activeElement !== searchInput && searchInput.value !== (s.q || "")) {
      searchInput.value = s.q || "";
    }
    searchClearBtn.hidden = !searchInput.value;

    citySelect.value = s.city || "";
    sortSelect.value = s.sort || "";
    chipMap.get("freeOnly").classList.toggle("active", Boolean(s.freeOnly));
    chipMap.get("isRemote").classList.toggle("active", Boolean(s.isRemote));
    chipMap.get("today").classList.toggle("active", s.timeframe === "today");
    chipMap.get("week").classList.toggle("active", s.timeframe === "week");

    const cats = s.categories || {};
    for (const [id] of BS_NAV) {
      navBtns.get(id).classList.toggle("active", s.tab === id);
      let cntText = "";
      if (id === "SAVED") cntText = s.savedIds.size ? `(${s.savedIds.size})` : "";
      else if (typeof cats[id] === "number") cntText = String(cats[id]);
      navCounts.get(id).textContent = cntText;
    }
  }

  function renderBody() {
    const s = store.state;
    if (s.error) {
      errorEl.hidden = false;
      errorEl.textContent = s.error;
    } else {
      errorEl.hidden = true;
    }

    const visible = store.getVisibleItems();
    const hasFilters = Boolean(s.q || s.city || s.freeOnly || s.isRemote || s.timeframe || s.sort);

    if (s.tab === "FOR_YOU" && !hasFilters) {
      if (s.loading && visible.length === 0) {
        const skels = Array.from({ length: 4 }, () => el("div", { className: "bs-skeleton" }));
        mainContent.replaceChildren(el("div", { className: "bs-skeleton-grid" }, skels));
        return;
      }
      if (visible.length === 0) {
        renderCategoryOrSearch(visible);
        return;
      }
      renderFrontPage(visible);
    } else {
      renderCategoryOrSearch(visible);
    }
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
