// Spin-Off 4: Tuore — Deduplicated Real-Time News Wire (NEWS only)
// Independent brand shell with "Powered by Decife" footer.

import { listItems } from "../api.js";
import { el, renderLogoImg, safeExternalUrl } from "../core/format.js";
import { applyThemeAndWallpaper } from "../core/state.js";

const STOPWORDS = new Set([
  "ja", "on", "ei", "että", "kun", "jos", "tai", "mutta", "se", "sen", "myös", "oli", "ovat",
  "the", "and", "for", "with", "that", "from", "are", "was", "has", "have", "will", "not", "but",
  "nyt", "uusi", "saa", "voi", "yli", "alle", "mukaan", "sanoo", "kertoo", "seurasi",
]);

function cleanHeadline(rawTitle) {
  const cleaned = String(rawTitle || "").replace(/\u00ad/g, "").replace(/\s+/g, " ").trim();
  const pipeIdx = cleaned.indexOf(" | ");
  if (pipeIdx > 0 && pipeIdx < 32) {
    return {
      section: cleaned.slice(0, pipeIdx).trim(),
      headline: cleaned.slice(pipeIdx + 3).trim(),
    };
  }
  return { section: "", headline: cleaned };
}

const CONCEPT_BRIDGES = [
  [/^(?:venäl|russi)/, "_russia"],
  [/^(?:ohjus|risteilyohj|missi)/, "_missile"],
  [/^(?:tietom|kyber|cyber|breac|hack)/, "_cyber"],
  [/^(?:tulip|palo|fire)/, "_fire"],
  [/^(?:saira|hospi)/, "_hospital"],
  [/^(?:suurs)/, "_suursuo"],
  [/^(?:pyhäj)/, "_pyhajarvi"],
  [/^(?:lapin|lapla|ruka|pyhät)/, "_lapland"],
  [/^(?:ilmat|airsp)/, "_airspace"],
  [/^(?:ukrai)/, "_ukraine"],
  [/^(?:sota|war)/, "_war"],
  [/^(?:halli|gover)/, "_gov"],
  [/^(?:talou|econo)/, "_econ"],
  [/^(?:lakko|strik)/, "_strike"],
  [/^(?:loukk|viola)/, "_violation"],
];

const EXCLUDED_TOPICS = new Set([
  "free",
  "remote",
  "finnish-news",
  "grants-funding",
  "open-application",
  "direct-ats",
  "discounts",
  "techbbs",
]);

function stemToken(word) {
  for (const [re, key] of CONCEPT_BRIDGES) {
    if (re.test(word)) return key;
  }
  return word.length >= 6 ? word.slice(0, 5) : word;
}

function tokenizeTitle(headline) {
  const words = headline
    .toLowerCase()
    .replace(/[^a-zåäö0-9\s]/g, " ")
    .split(/\s+/)
    .filter((w) => (w.length >= 3 || /^\d+$/.test(w)) && !STOPWORDS.has(w))
    .map(stemToken);
  return new Set(words);
}

function overlapStats(setA, setB) {
  if (!setA.size || !setB.size) return { inter: 0, jaccard: 0, coeff: 0 };
  let inter = 0;
  for (const w of setA) {
    if (setB.has(w)) inter++;
  }
  const union = setA.size + setB.size - inter;
  const minSz = Math.min(setA.size, setB.size);
  return {
    inter,
    jaccard: union ? inter / union : 0,
    coeff: minSz ? inter / minSz : 0,
  };
}

function parsePublishedMs(item) {
  // Backend stores NEWS TTL = 72h from published timestamp into expires_at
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
  if (diffMin < 1) return "just now";
  if (diffMin < 60) return `${diffMin}m ago`;
  const hrs = Math.round(diffMin / 60);
  if (hrs < 48) return `${hrs}h ago`;
  return `${Math.round(hrs / 24)}d ago`;
}

function clusterStories(enriched) {
  const MAX_GAP_MS = 36 * 3600 * 1000;
  const clusters = [];
  for (const entry of enriched) {
    let matched = null;
    for (const c of clusters) {
      if (c.primary.pubMs && entry.pubMs && Math.abs(c.primary.pubMs - entry.pubMs) > MAX_GAP_MS) {
        continue;
      }
      if (c.primary.normTitle && c.primary.normTitle === entry.normTitle) {
        matched = c;
        break;
      }
      const { inter, jaccard: jac, coeff } = overlapStats(c.primary.tokens, entry.tokens);
      if (inter >= 2 && (coeff >= 0.45 || jac >= 0.30)) {
        matched = c;
        break;
      }
    }
    if (matched) matched.related.push(entry);
    else clusters.push({ primary: entry, related: [] });
  }
  return clusters;
}

function enrichArticle(raw) {
  const { section, headline } = cleanHeadline(raw.title);
  return {
    raw,
    section,
    headline,
    normTitle: headline.toLowerCase().replace(/[^a-zåäö0-9]+/g, " ").trim(),
    tokens: tokenizeTitle(headline),
    outlet: raw.organization || raw.source_attribution || "News",
    pubMs: parsePublishedMs(raw),
  };
}

export function mount(rootEl, store, modals) {
  let destroyed = false;
  let loading = true;
  let loadingMore = false;
  let errorMsg = "";
  let articles = [];
  let totalStories = 0;

  let queryText = "";
  let sourceFilter = "All";
  let langFilter = "";
  let topicFilter = "";
  let dedupOn = true;
  let sortBy = "newest"; // newest | oldest | source | headline
  const expandedIds = new Set();

  const mainEl = el("main", { className: "tu-container" });
  const searchInp = el("input", {
    type: "search",
    className: "tu-search",
    placeholder: "Search headlines or topics…",
    "aria-label": "Search news",
  });
  const themeBtn = el("button", {
    type: "button",
    className: "tu-btn",
    onclick: () => {
      const next = store.state.profile.theme === "light" ? "dark" : "light";
      applyThemeAndWallpaper(next, store.state.profile.wallpaper_theme);
      store.saveProfilePrefs({ theme: next });
      renderHeader();
    },
  });
  const authBtn = el("button", {
    type: "button",
    className: "tu-btn",
    onclick: () =>
      store.state.session
        ? modals.openSettingsModal("Personal")
        : modals.openAuthModal("Sign in to bookmark stories."),
  });

  const headerEl = el("header", { className: "tu-header" }, [
    el("div", { className: "tu-container tu-header-inner" }, [
      el("div", { className: "tu-brand-wrap" }, [
        el("span", { className: "tu-brand" }, "tuore"),
        el("span", { className: "tu-tagline" }, "Deduplicated News Wire"),
      ]),
      el("div", { className: "tu-header-right" }, [searchInp, themeBtn, authBtn]),
    ]),
  ]);

  const footerEl = el("footer", { className: "spinoff-footer", "aria-label": "Powered by Decife" }, [
    el("span", {}, "Powered by"),
    ...renderLogoImg("tuore-powered-logo", 84, 19),
  ]);

  const shell = el("div", { className: "tu-shell" }, [headerEl, mainEl, footerEl]);
  rootEl.replaceChildren(shell);

  searchInp.addEventListener("input", (e) => {
    queryText = e.target.value;
    renderContent();
  });

  function renderHeader() {
    themeBtn.textContent = store.state.profile.theme === "light" ? "Dark" : "Light";
    authBtn.textContent = store.state.session ? "Account" : "Sign in";
  }

  async function loadNews() {
    loading = true;
    errorMsg = "";
    renderContent();
    try {
      const t = store.token();
      const [p1, p2] = await Promise.all([
        listItems({ category: "NEWS", sort: "newest", limit: 100, offset: 0 }, t),
        listItems({ category: "NEWS", sort: "newest", limit: 100, offset: 100 }, t).catch(() => ({ items: [] })),
      ]);
      if (destroyed) return;
      const seen = new Set();
      const enriched = [];
      for (const raw of [...(p1.items || []), ...(p2.items || [])]) {
        if (!raw || !raw.id || seen.has(raw.id)) continue;
        seen.add(raw.id);
        enriched.push(enrichArticle(raw));
      }
      articles = enriched;
      totalStories = typeof p1.total === "number" ? p1.total : enriched.length;
    } catch (err) {
      if (destroyed) return;
      errorMsg = err.message || "Could not load news wire.";
      articles = [];
      totalStories = 0;
    } finally {
      if (!destroyed) {
        loading = false;
        renderContent();
      }
    }
  }

  async function loadMoreNews() {
    if (loadingMore || articles.length >= totalStories) return;
    loadingMore = true;
    renderContent();
    try {
      const page = await listItems({ category: "NEWS", sort: "newest", limit: 100, offset: articles.length }, store.token());
      if (destroyed) return;
      const seen = new Set(articles.map((a) => a.raw.id));
      for (const raw of page.items || []) {
        if (raw && raw.id && !seen.has(raw.id)) {
          seen.add(raw.id);
          articles.push(enrichArticle(raw));
        }
      }
      if (typeof page.total === "number") totalStories = page.total;
      if (!page.items || !page.items.length) totalStories = articles.length;
    } catch (err) {
      modals.showToast(err.message || "Could not load older stories.");
    } finally {
      if (!destroyed) {
        loadingMore = false;
        renderContent();
      }
    }
  }

  function renderContent() {
    if (destroyed) return;
    const muted = store.state.mutedSources;
    const dismissed = store.state.dismissedIds;
    const visibleAll = articles.filter(
      (a) => !dismissed.has(a.raw.id) && !muted.has(a.raw.source_slug) && !muted.has(a.outlet)
    );

    const sources = ["All", ...new Set(visibleAll.map((a) => a.outlet))].sort((a, b) =>
      a === "All" ? -1 : b === "All" ? 1 : a.localeCompare(b)
    );
    const topics = [
      "",
      ...new Set(
        visibleAll.flatMap((a) => (a.raw.tags || []).filter((t) => !EXCLUDED_TOPICS.has(t)))
      ),
    ].sort();

    const q = queryText.trim().toLowerCase();
    const filtered = visibleAll.filter((a) => {
      if (sourceFilter !== "All" && a.outlet !== sourceFilter) return false;
      if (langFilter && (a.raw.language || "").toLowerCase() !== langFilter) return false;
      if (topicFilter && !(a.raw.tags || []).includes(topicFilter)) return false;
      if (q) {
        const hay = `${a.headline} ${a.section} ${a.outlet} ${a.raw.summary_en || a.raw.summary || ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    // Always sort newest-first before deduplicating so latest outlet version leads the cluster
    const newestBase = filtered.slice().sort((a, b) => b.pubMs - a.pubMs || b.raw.id - a.raw.id);
    const clusters = dedupOn ? clusterStories(newestBase) : newestBase.map((entry) => ({ primary: entry, related: [] }));
    const mergedCount = filtered.length - clusters.length;

    clusters.sort((a, b) => {
      if (sortBy === "oldest") return a.primary.pubMs - b.primary.pubMs || a.primary.raw.id - b.primary.raw.id;
      if (sortBy === "source") return a.primary.outlet.localeCompare(b.primary.outlet) || b.primary.pubMs - a.primary.pubMs;
      if (sortBy === "headline") return a.primary.headline.localeCompare(b.primary.headline);
      return b.primary.pubMs - a.primary.pubMs || b.primary.raw.id - a.primary.raw.id;
    });

    const sourceStrip = el(
      "div",
      { className: "tu-source-strip" },
      sources.slice(0, 12).map((src) =>
        el(
          "button",
          {
            type: "button",
            className: `tu-pill${sourceFilter === src ? " active" : ""}`,
            onclick: () => {
              sourceFilter = src;
              renderContent();
            },
          },
          src === "All" ? "All sources" : src
        )
      )
    );

    const dedupChk = el("input", {
      type: "checkbox",
      checked: dedupOn,
      onchange: () => {
        dedupOn = dedupChk.checked;
        renderContent();
      },
    });

    const toolbar = el("div", { className: "tu-toolbar" }, [
      el("div", { className: "tu-group" }, [
        el(
          "select",
          {
            className: "tu-select",
            "aria-label": "Filter by language",
            onchange: (e) => {
              langFilter = e.target.value;
              renderContent();
            },
          },
          [
            el("option", { value: "", selected: langFilter === "" }, "All languages"),
            el("option", { value: "fi", selected: langFilter === "fi" }, "Finnish"),
            el("option", { value: "en", selected: langFilter === "en" }, "English"),
          ]
        ),
        el(
          "select",
          {
            className: "tu-select",
            "aria-label": "Filter by topic",
            onchange: (e) => {
              topicFilter = e.target.value;
              renderContent();
            },
          },
          topics.map((t) =>
            el("option", { value: t, selected: topicFilter === t }, t ? t.replace(/-/g, " ") : "All topics")
          )
        ),
        el("label", { className: "tu-dedup-label" }, [dedupChk, "Deduplicate stories"]),
      ]),
      el(
        "select",
        {
          className: "tu-select",
          "aria-label": "Sort news",
          onchange: (e) => {
            sortBy = e.target.value;
            renderContent();
          },
        },
        [
          el("option", { value: "newest", selected: sortBy === "newest" }, "Sort: Newest first"),
          el("option", { value: "oldest", selected: sortBy === "oldest" }, "Sort: Oldest first"),
          el("option", { value: "source", selected: sortBy === "source" }, "Sort: Source A–Z"),
          el("option", { value: "headline", selected: sortBy === "headline" }, "Sort: Headline A–Z"),
        ]
      ),
    ]);

    const statusBar = el(
      "div",
      { className: "tu-status" },
      loading
        ? "Loading news wire…"
        : errorMsg
        ? errorMsg
        : `${clusters.length} unique stories${dedupOn ? ` · ${mergedCount} duplicates merged` : ""}`
    );

    const wire = loading
      ? el("div", { className: "tu-empty" }, "Loading latest stories…")
      : errorMsg
      ? el("div", { className: "tu-empty" }, errorMsg)
      : !clusters.length
      ? el("div", { className: "tu-empty" }, "No stories match your filters.")
      : el(
          "div",
          { className: "tu-wire" },
          clusters.map(({ primary, related }) => {
            const ext = safeExternalUrl(primary.raw.action_link);
            const isSaved = store.state.savedIds.has(primary.raw.id);
            const isOpen = expandedIds.has(primary.raw.id);
            return el("article", { className: "tu-row" }, [
              el("div", { className: "tu-time-col" }, [
                el("span", { className: "tu-clock" }, formatHelsinkiTime(primary.pubMs)),
                el("span", { className: "tu-rel" }, formatRelativeAge(primary.pubMs)),
              ]),
              el("div", { className: "tu-main" }, [
                el("div", { className: "tu-meta-line" }, [
                  el("span", { className: "tu-outlet" }, primary.outlet),
                  primary.section ? el("span", { className: "tu-section" }, primary.section) : null,
                  el("span", {}, (primary.raw.language || "").toUpperCase()),
                  related.length
                    ? el(
                        "button",
                        {
                          type: "button",
                          className: "tu-related-btn",
                          onclick: () => {
                            if (expandedIds.has(primary.raw.id)) expandedIds.delete(primary.raw.id);
                            else expandedIds.add(primary.raw.id);
                            renderContent();
                          },
                        },
                        (() => {
                          const outlets = [...new Set([primary.outlet, ...related.map((r) => r.outlet)])];
                          const summary = outlets.length <= 3 ? outlets.join(", ") : `${outlets.slice(0, 3).join(", ")} +${outlets.length - 3}`;
                          return isOpen
                            ? `Hide ${related.length + 1} sources`
                            : `${related.length + 1} sources · ${summary}`;
                        })()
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
                        className: "tu-headline",
                      },
                      primary.headline
                    )
                  : el("span", { className: "tu-headline", onclick: () => modals.openItemDetail(primary.raw) }, primary.headline),
                related.length && isOpen
                  ? el(
                      "div",
                      { className: "tu-related-list" },
                      related.map((rel) => {
                        const relExt = safeExternalUrl(rel.raw.action_link);
                        return relExt
                          ? el(
                              "a",
                              {
                                href: relExt,
                                target: "_blank",
                                rel: "noopener noreferrer",
                                className: "tu-related-link",
                              },
                              `${rel.outlet}: ${rel.headline} ↗`
                            )
                          : el("span", {}, `${rel.outlet}: ${rel.headline}`);
                      })
                    )
                  : null,
              ].filter(Boolean)),
              el("div", { className: "tu-row-actions" }, [
                el(
                  "button",
                  {
                    type: "button",
                    className: "tu-mini-btn",
                    onclick: () => modals.openItemDetail(primary.raw),
                  },
                  "Summary"
                ),
                el(
                  "button",
                  {
                    type: "button",
                    className: "tu-mini-btn",
                    onclick: () => store.toggleSave(primary.raw),
                  },
                  isSaved ? "Saved" : "Save"
                ),
              ]),
            ]);
          })
        );

    const loadMoreWrap =
      !loading && !errorMsg && articles.length < totalStories
        ? el("div", { style: "display:flex;justify-content:center;padding:18px 0 8px;" }, [
            el(
              "button",
              {
                type: "button",
                className: "tu-btn",
                disabled: loadingMore,
                onclick: loadMoreNews,
              },
              loadingMore ? "Loading older stories…" : `Load older stories (${totalStories - articles.length} remaining)`
            ),
          ])
        : null;

    mainEl.replaceChildren(...[sourceStrip, toolbar, statusBar, wire, loadMoreWrap].filter(Boolean));
  }

  const unsub = store.subscribe((_s, reason) => {
    if (destroyed) return;
    if (reason === "auth" || reason === "profile" || reason === "actions") {
      renderHeader();
      renderContent();
    }
  });

  renderHeader();
  loadNews();

  return function unmount() {
    destroyed = true;
    unsub();
  };
}
