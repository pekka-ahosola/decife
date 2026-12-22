// Spin-Off 1: Menoo — Visual Events Calendar (EVENT only)
// Independent brand shell with "Powered by Decife" footer.

import { getIcsUrl, listItems } from "../api.js?v=11";
import {
  addDaysIso,
  el,
  formatLocation,
  formatPrice,
  helsinkiTodayIso,
  pickSummary,
  renderLogoImg,
  safeExternalUrl,
} from "../core/format.js?v=11";
import { applyThemeAndWallpaper } from "../core/state.js?v=11";

const CITIES = ["", "Helsinki", "Espoo", "Vantaa", "Online"];
const VIBE_PILLS = [
  { id: "curated", label: "Curated" },
  { id: "students", label: "Students", audience: "students" },
  { id: "free-food", label: "Free food & perks", tag: "free-food" },
  { id: "live-music", label: "Live music", tag: "music-culture" },
  { id: "all", label: "All (incl. family/seniors)", include_niche: true },
];

function xmlEsc(s) {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function makeEventFallback(item) {
  const palettes = [
    ["#1F1C2C", "#928DAB"],
    ["#141E30", "#243B55"],
    ["#42275A", "#734B6D"],
    ["#134E5E", "#71B280"],
    ["#4B1D2A", "#9E3B46"],
  ];
  const [c1, c2] = palettes[Math.abs(item.id || 0) % palettes.length];
  const title = xmlEsc(String(item.title || "Event").slice(0, 34));
  const loc = xmlEsc(item.location_city || "Helsinki");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 400"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="${c1}"/><stop offset="100%" stop-color="${c2}"/></linearGradient></defs><rect width="640" height="400" fill="url(#g)"/><text x="36" y="72" font-family="DM Sans,sans-serif" font-size="22" font-weight="700" fill="rgba(255,255,255,0.75)">${loc}</text><text x="36" y="210" font-family="DM Sans,sans-serif" font-size="34" font-weight="700" fill="#FFFFFF">${title}</text></svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

function parsePriceValue(item) {
  if (item.is_free === true) return 0;
  const raw = String(item.price_or_salary || "").trim();
  if (!raw) return 999999;
  const low = raw.toLowerCase();
  if (low.includes("free") || low.includes("maksuton") || low.includes("ilmainen")) return 0;
  const m = raw.replace(/\s+/g, "").match(/(\d+(?:[.,]\d+)?)/);
  if (m) return parseFloat(m[1].replace(",", "."));
  return 999998;
}

function formatPriceLabel(item) {
  if (item.is_free === true) return "Free";
  const p = String(formatPrice(item) || "").replace(/\s+/g, " ").trim();
  if (!p) return "Ticketed";
  if (p.length <= 20) return p;
  const euroMatch = p.match(/^(\d+(?:[.,]\d+)?\s*€)\s*\+/);
  if (euroMatch) return `${euroMatch[1]}+`;
  const leadEuro = p.match(/^(\d+(?:[.,]\d+)?\s*€)\b/);
  if (leadEuro) return `From ${leadEuro[1]}`;
  return `${p.slice(0, 18).trimEnd()}…`;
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

export function mount(rootEl, store, modals) {
  const todayIso = helsinkiTodayIso();
  let destroyed = false;
  let fetchSeq = 0;

  let mode = "week"; // day | week | month
  let anchorIso = todayIso;
  let monthYm = todayIso.slice(0, 7);
  let cityFilter = "";
  let priceFilter = "all"; // all | free | paid
  let vibeFilter = "curated";
  let sortBy = "time"; // time | price_asc | price_desc | location
  let queryText = "";
  let loading = true;
  let errorMsg = "";
  let events = [];

  const mainEl = el("main", { className: "mn-container" });
  const modeBtnsWrap = el("div", { className: "mn-mode-seg", role: "tablist", "aria-label": "Calendar granularity" });
  const searchInp = el("input", {
    type: "search",
    className: "mn-search",
    placeholder: "Search concerts, meetups, venues…",
    "aria-label": "Search events",
  });
  const themeBtn = el("button", {
    type: "button",
    className: "mn-icon-btn",
    onclick: () => {
      const next = store.state.profile.theme === "light" ? "dark" : "light";
      applyThemeAndWallpaper(next, store.state.profile.wallpaper_theme);
      store.saveProfilePrefs({ theme: next });
      renderHeader();
    },
  });
  const authBtn = el("button", {
    type: "button",
    className: "mn-auth-btn",
    onclick: () =>
      store.state.session
        ? modals.openSettingsModal("Personal")
        : modals.openAuthModal("Sign in to bookmark events."),
  });

  const headerEl = el("header", { className: "mn-header" }, [
    el("div", { className: "mn-container mn-header-inner" }, [
      el("div", { className: "mn-brand-wrap" }, [
        el("span", { className: "mn-brand" }, "menoo"),
        el("span", { className: "mn-tagline" }, "Events Calendar · Helsinki · Espoo · Vantaa"),
      ]),
      el("div", { className: "mn-header-controls" }, [modeBtnsWrap, searchInp, themeBtn, authBtn]),
    ]),
  ]);

  const footerEl = el("footer", { className: "spinoff-footer" }, [
    el("span", {}, "Powered by"),
    ...renderLogoImg("menoo-powered-logo", 84, 19),
  ]);

  const shell = el("div", { className: "mn-shell" }, [headerEl, mainEl, footerEl]);
  rootEl.replaceChildren(shell);

  searchInp.addEventListener("input", (e) => {
    queryText = e.target.value;
    renderContent();
  });

  function renderHeader() {
    themeBtn.textContent = store.state.profile.theme === "light" ? "Dark" : "Light";
    authBtn.textContent = store.state.session ? "Account" : "Sign in";
    modeBtnsWrap.replaceChildren(
      ...["day", "week", "month"].map((m) =>
        el(
          "button",
          {
            type: "button",
            role: "tab",
            "aria-selected": mode === m ? "true" : "false",
            className: `mn-mode-btn${mode === m ? " active" : ""}`,
            onclick: () => {
              mode = m;
              if (m === "month") monthYm = anchorIso.slice(0, 7);
              loadRange();
            },
          },
          m[0].toUpperCase() + m.slice(1)
        )
      )
    );
  }

  function currentDateBounds() {
    if (mode === "day") return [anchorIso, anchorIso];
    if (mode === "week") return [anchorIso, addDaysIso(anchorIso, 6)];
    return monthBounds(monthYm);
  }

  async function loadRange() {
    renderHeader();
    const seq = ++fetchSeq;
    loading = true;
    errorMsg = "";
    renderContent();
    const [dateFrom, dateTo] = currentDateBounds();
    const vibe = VIBE_PILLS.find((v) => v.id === vibeFilter) || VIBE_PILLS[0];
    try {
      const res = await listItems(
        {
          category: "EVENT",
          date_from: dateFrom,
          date_to: dateTo,
          collapse_series: false,
          limit: 200,
          sort: "date",
          ...(vibe.audience ? { audience: vibe.audience } : {}),
          ...(vibe.tag ? { tag: vibe.tag } : {}),
          ...(vibe.include_niche ? { include_niche: true } : {}),
        },
        store.token()
      );
      if (destroyed || seq !== fetchSeq) return;
      events = Array.isArray(res.items) ? res.items : [];
    } catch (err) {
      if (destroyed || seq !== fetchSeq) return;
      errorMsg = err.message || "Could not load events.";
      events = [];
    } finally {
      if (!destroyed && seq === fetchSeq) {
        loading = false;
        renderContent();
      }
    }
  }

  function filteredEvents() {
    const q = queryText.trim().toLowerCase();
    const muted = store.state.mutedSources;
    const dismissed = store.state.dismissedIds;
    return events
      .filter((it) => {
        if (dismissed.has(it.id)) return false;
        if (muted.has(it.source_slug) || (it.organization && muted.has(it.organization))) return false;
        if (cityFilter) {
          if (cityFilter === "Online") {
            if (!it.is_remote && (it.location_city || "").toLowerCase() !== "online") return false;
          } else if ((it.location_city || "").toLowerCase() !== cityFilter.toLowerCase()) {
            return false;
          }
        }
        if (priceFilter === "free" && it.is_free !== true) return false;
        if (priceFilter === "paid" && it.is_free === true) return false;
        if (q) {
          const hay = `${it.title || ""} ${it.organization || ""} ${it.location_venue || ""} ${it.location_city || ""} ${it.summary_en || it.summary || ""}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (sortBy === "price_asc") {
          return parsePriceValue(a) - parsePriceValue(b) || (a.event_time || "99:99").localeCompare(b.event_time || "99:99");
        }
        if (sortBy === "price_desc") {
          const pa = parsePriceValue(a) >= 999998 ? -1 : parsePriceValue(a);
          const pb = parsePriceValue(b) >= 999998 ? -1 : parsePriceValue(b);
          return pb - pa || (a.event_time || "99:99").localeCompare(b.event_time || "99:99");
        }
        if (sortBy === "location") {
          const la = `${a.location_city || "zzz"} ${a.location_venue || ""}`.toLowerCase();
          const lb = `${b.location_city || "zzz"} ${b.location_venue || ""}`.toLowerCase();
          return la.localeCompare(lb) || (a.event_time || "99:99").localeCompare(b.event_time || "99:99");
        }
        return (a.event_time || "99:99").localeCompare(b.event_time || "99:99") || (a.title || "").localeCompare(b.title || "");
      });
  }

  function eventsForDay(list, iso) {
    const seen = new Set();
    const out = [];
    for (const it of list) {
      const start = (it.event_date || "").slice(0, 10);
      const end = (it.event_end_date || start).slice(0, 10);
      if (start && start <= iso && iso <= end) {
        const key = `${it.id}`;
        if (!seen.has(key)) {
          seen.add(key);
          out.push(it);
        }
      }
    }
    return out;
  }

  function makeEventImg(item, className) {
    const fallback = makeEventFallback(item);
    const src = safeExternalUrl(item.image_url) || fallback;
    const img = el("img", {
      className,
      src,
      alt: item.title || "Event",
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

  function buildToolbar() {
    const rangeLabel =
      mode === "day"
        ? formatFullDay(anchorIso)
        : mode === "week"
        ? `${formatShortDay(anchorIso)} – ${formatShortDay(addDaysIso(anchorIso, 6))}`
        : new Intl.DateTimeFormat("en-US", { month: "long", year: "numeric", timeZone: "UTC" }).format(
            new Date(`${monthYm}-01T12:00:00Z`)
          );

    const shift = (dir) => {
      if (mode === "day") anchorIso = addDaysIso(anchorIso, dir);
      else if (mode === "week") anchorIso = addDaysIso(anchorIso, dir * 7);
      else monthYm = shiftMonth(monthYm, dir);
      loadRange();
    };

    const citySelect = el(
      "select",
      {
        className: "mn-select",
        "aria-label": "Filter by location",
        onchange: (e) => {
          cityFilter = e.target.value;
          renderContent();
        },
      },
      CITIES.map((c) => el("option", { value: c, selected: cityFilter === c }, c || "All areas"))
    );

    const sortSelect = el(
      "select",
      {
        className: "mn-select",
        "aria-label": "Sort events",
        onchange: (e) => {
          sortBy = e.target.value;
          renderContent();
        },
      },
      [
        el("option", { value: "time", selected: sortBy === "time" }, "Sort: Time"),
        el("option", { value: "price_asc", selected: sortBy === "price_asc" }, "Sort: Price low → high"),
        el("option", { value: "price_desc", selected: sortBy === "price_desc" }, "Sort: Price high → low"),
        el("option", { value: "location", selected: sortBy === "location" }, "Sort: Location A–Z"),
      ]
    );

    const dayPicker =
      mode === "day"
        ? el("input", {
            type: "date",
            className: "mn-select",
            value: anchorIso,
            "aria-label": "Pick day",
            onchange: (e) => {
              if (e.target.value) {
                anchorIso = e.target.value;
                loadRange();
              }
            },
          })
        : null;

    return el("div", { className: "mn-toolbar" }, [
      el("div", { className: "mn-nav-group" }, [
        el("button", { type: "button", className: "mn-pill-btn", "aria-label": "Previous", onclick: () => shift(-1) }, "‹"),
        el("div", { className: "mn-range-title" }, rangeLabel),
        el("button", { type: "button", className: "mn-pill-btn", "aria-label": "Next", onclick: () => shift(1) }, "›"),
        el(
          "button",
          {
            type: "button",
            className: "mn-pill-btn",
            onclick: () => {
              anchorIso = todayIso;
              monthYm = todayIso.slice(0, 7);
              loadRange();
            },
          },
          mode === "day" ? "Today" : mode === "week" ? "This week" : "This month"
        ),
        dayPicker,
      ].filter(Boolean)),
      el("div", { className: "mn-filter-group" }, [
        citySelect,
        ...[
          ["all", "All prices"],
          ["free", "Free"],
          ["paid", "Paid"],
        ].map(([val, lbl]) =>
          el(
            "button",
            {
              type: "button",
              className: `mn-pill-btn${priceFilter === val ? " active" : ""}`,
              onclick: () => {
                priceFilter = val;
                renderContent();
              },
            },
            lbl
          )
        ),
        sortSelect,
      ]),
    ]);
  }

  function buildVibeStrip() {
    return el(
      "div",
      { className: "mn-vibe-strip", role: "group", "aria-label": "Event audience and perks" },
      VIBE_PILLS.map((v) =>
        el(
          "button",
          {
            type: "button",
            className: `mn-pill-btn${vibeFilter === v.id ? " active" : ""}`,
            "aria-pressed": vibeFilter === v.id ? "true" : "false",
            onclick: () => {
              vibeFilter = v.id;
              loadRange();
            },
          },
          v.label
        )
      )
    );
  }

  function renderWeekView(list) {
    const cols = [];
    for (let i = 0; i < 7; i++) {
      const iso = addDaysIso(anchorIso, i);
      const dayItems = eventsForDay(list, iso);
      const isToday = iso === todayIso;
      cols.push(
        el("section", { className: `mn-day-col${isToday ? " is-today" : ""}` }, [
          el(
            "div",
            {
              className: "mn-day-head",
              title: "Open day view",
              onclick: () => {
                mode = "day";
                anchorIso = iso;
                loadRange();
              },
            },
            [
              el("div", {}, [
                el("div", { className: "mn-day-dow" }, isToday ? "Today" : formatDow(iso)),
                el("div", { className: "mn-day-date" }, formatShortDay(iso)),
              ]),
              el("span", { className: "mn-day-count" }, String(dayItems.length)),
            ]
          ),
          el(
            "div",
            { className: "mn-day-cards" },
            dayItems.length
              ? dayItems.slice(0, 14).map((it) => {
                  const isFree = it.is_free === true;
                  const hasFreeFood = Array.isArray(it.tags) && it.tags.includes("free-food");
                  return el(
                    "article",
                    {
                      className: "mn-ev-card",
                      onclick: () => modals.openItemDetail(it),
                    },
                    [
                      el("div", { className: "mn-ev-img-wrap" }, [
                        makeEventImg(it, "mn-ev-img"),
                        el(
                          "span",
                          { className: `mn-price-badge ${isFree ? "is-free" : "is-paid"}` },
                          formatPriceLabel(it)
                        ),
                      ]),
                      el("div", { className: "mn-ev-body" }, [
                        it.event_time ? el("div", { className: "mn-ev-time" }, it.event_time) : null,
                        el("div", { className: "mn-ev-title" }, it.title),
                        el("div", { className: "mn-ev-loc" }, formatLocation(it) || it.organization || "Helsinki"),
                        hasFreeFood ? el("span", { className: "mn-perk-badge" }, "Free food") : null,
                      ].filter(Boolean)),
                    ]
                  );
                })
              : [el("div", { className: "mn-empty", style: "padding:20px 8px;font-size:12px;" }, "No matching events")]
          ),
        ])
      );
    }
    return el("div", { className: "mn-week-grid" }, cols);
  }

  function renderDayView(list) {
    const dayItems = eventsForDay(list, anchorIso);
    if (!dayItems.length) {
      return el("div", { className: "mn-empty" }, `No events match your filters on ${formatFullDay(anchorIso)}.`);
    }
    return el(
      "div",
      { className: "mn-day-list" },
      dayItems.map((it) => {
        const isFree = it.is_free === true;
        const hasFreeFood = Array.isArray(it.tags) && it.tags.includes("free-food");
        const isSaved = store.state.savedIds.has(it.id);
        const ext = safeExternalUrl(it.action_link);
        const sum = pickSummary(it, store.state.profile.preferred_languages);
        return el("article", { className: "mn-day-agenda-card", onclick: () => modals.openItemDetail(it) }, [
          el("div", { className: "mn-agenda-img-wrap" }, [
            makeEventImg(it, "mn-ev-img"),
            el("span", { className: `mn-price-badge ${isFree ? "is-free" : "is-paid"}` }, formatPriceLabel(it)),
          ]),
          el("div", { className: "mn-agenda-body" }, [
            el("div", { className: "mn-ev-time" }, [
              it.event_time || "All day",
              " · ",
              formatLocation(it) || it.organization || "Helsinki",
            ]),
            el("h3", { className: "mn-agenda-title" }, it.title),
            hasFreeFood ? el("span", { className: "mn-perk-badge" }, "Free food") : null,
            sum ? el("p", { className: "mn-agenda-summary" }, sum) : null,
            el(
              "div",
              { className: "mn-agenda-actions" },
              [
                el(
                  "button",
                  {
                    type: "button",
                    className: `mn-action-btn${isSaved ? " primary" : ""}`,
                    onclick: (e) => {
                      e.stopPropagation();
                      store.toggleSave(it);
                    },
                  },
                  isSaved ? "Saved" : "Save"
                ),
                el(
                  "a",
                  {
                    href: getIcsUrl(it.id),
                    download: `menoo-event-${it.id}.ics`,
                    className: "mn-action-btn",
                    onclick: (e) => {
                      e.stopPropagation();
                      store.markCalendarAdd(it);
                    },
                  },
                  ".ics"
                ),
                ext
                  ? el(
                      "a",
                      {
                        href: ext,
                        target: "_blank",
                        rel: "noopener noreferrer",
                        className: "mn-action-btn primary",
                        onclick: (e) => e.stopPropagation(),
                      },
                      "Tickets / Info ↗"
                    )
                  : null,
              ].filter(Boolean)
            ),
          ].filter(Boolean)),
        ]);
      })
    );
  }

  function renderMonthView(list) {
    const [y, m] = monthYm.split("-").map(Number);
    const first = new Date(Date.UTC(y, m - 1, 1));
    const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
    const blanks = (first.getUTCDay() + 6) % 7;
    const total = Math.ceil((blanks + daysInMonth) / 7) * 7;
    const trailing = total - blanks - daysInMonth;

    const cells = [];
    for (let i = 0; i < blanks; i++) cells.push(el("div", { className: "mn-month-cell is-out" }));
    for (let d = 1; d <= daysInMonth; d++) {
      const iso = `${monthYm}-${String(d).padStart(2, "0")}`;
      const dayItems = eventsForDay(list, iso);
      const shown = dayItems.slice(0, 3);
      const rest = dayItems.length - shown.length;
      cells.push(
        el("div", { className: `mn-month-cell${iso === todayIso ? " is-today" : ""}` }, [
          el(
            "div",
            {
              className: "mn-month-num",
              onclick: () => {
                mode = "day";
                anchorIso = iso;
                loadRange();
              },
            },
            [el("span", {}, String(d)), dayItems.length ? el("span", { style: "color:var(--muted-readable);font-size:10px;" }, String(dayItems.length)) : null].filter(Boolean)
          ),
          ...shown.map((it) =>
            el(
              "div",
              { className: "mn-mini-card", onclick: () => modals.openItemDetail(it) },
              [
                makeEventImg(it, "mn-mini-thumb"),
                el("div", { className: "mn-mini-meta" }, [
                  el("div", { className: "mn-mini-title" }, it.title),
                  el("div", { className: "mn-mini-sub" }, [it.event_time, formatPriceLabel(it)].filter(Boolean).join(" · ")),
                ]),
              ]
            )
          ),
          rest > 0
            ? el(
                "button",
                {
                  type: "button",
                  className: "mn-more-btn",
                  onclick: () => {
                    mode = "day";
                    anchorIso = iso;
                    loadRange();
                  },
                },
                `+${rest} more`
              )
            : null,
        ].filter(Boolean))
      );
    }
    for (let i = 0; i < trailing; i++) cells.push(el("div", { className: "mn-month-cell is-out" }));

    return el("div", { className: "mn-month-wrap" }, [
      el("div", { className: "mn-month-grid" }, [
        ...["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => el("div", { className: "mn-month-dow" }, d)),
        ...cells,
      ]),
    ]);
  }

  function renderContent() {
    if (destroyed) return;
    const list = filteredEvents();
    const toolbar = buildToolbar();
    const status = el(
      "div",
      { className: "mn-count-note" },
      loading
        ? "Loading events…"
        : errorMsg
        ? errorMsg
        : `${list.length} events matching in this view`
    );

    const body = loading
      ? el("div", { className: "mn-empty" }, "Loading events calendar…")
      : errorMsg
      ? el("div", { className: "mn-empty" }, errorMsg)
      : mode === "day"
      ? renderDayView(list)
      : mode === "month"
      ? renderMonthView(list)
      : renderWeekView(list);

    mainEl.replaceChildren(toolbar, buildVibeStrip(), status, body);
  }

  const unsub = store.subscribe((_s, reason) => {
    if (destroyed) return;
    if (reason === "auth" || reason === "profile" || reason === "actions") {
      renderHeader();
      renderContent();
    }
  });

  loadRange();

  return function unmount() {
    destroyed = true;
    unsub();
  };
}
