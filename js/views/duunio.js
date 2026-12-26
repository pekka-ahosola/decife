// Spin-Off 2: Duunio — Auto-Apply Jobs List (JOB only)
// Independent brand shell with "Powered by Decife" footer.

import { listItems } from "../api.js";
import {
  el,
  formatShortDate,
  initials,
  renderLogoImg,
  safeExternalUrl,
} from "../core/format.js";
import { applyThemeAndWallpaper } from "../core/state.js";

const QUEUED_KEY = "decife_duunio_queued";
const PROFILE_KEY = "decife_duunio_profile";

const DEFAULT_AI_PROFILE = {
  headline: "Software & Business Student",
  skills: "Python, SQL, TypeScript, Product Analytics",
  portfolio: "",
  tone: "Concise",
};

function loadJson(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function saveJson(key, val) {
  try {
    localStorage.setItem(key, JSON.stringify(val));
  } catch {}
}

function buildDraftIntro(jobs, profile) {
  const first = jobs[0];
  const roleLine =
    jobs.length === 1
      ? `${first.title}${first.organization ? ` at ${first.organization}` : ""}`
      : `${jobs.length} selected roles (starting with ${first.title})`;
  const skillText = profile.skills || "relevant technical and analytical skills";
  const headlineText = profile.headline || "candidate based in the Helsinki region";
  const portLine = profile.portfolio ? ` Portfolio/CV: ${profile.portfolio}.` : "";

  if (profile.tone === "Technical") {
    return `Applying for ${roleLine}. I am a ${headlineText} focused on shipping practical systems with ${skillText}. Happy to walk through concrete projects and architecture trade-offs.${portLine}`;
  }
  if (profile.tone === "Enthusiastic") {
    return `Really excited to apply for ${roleLine}! As a ${headlineText} bringing ${skillText}, I would love to contribute quickly to your team's roadmap and learn alongside you.${portLine}`;
  }
  return `Hi — I am applying for ${roleLine}. I am a ${headlineText} with hands-on experience in ${skillText}.${portLine} Would be glad to share details or meet briefly.`;
}

export function mount(rootEl, store, modals) {
  let destroyed = false;
  let loading = true;
  let loadingMore = false;
  let errorMsg = "";
  let jobs = [];
  let totalJobs = 0;

  let queryText = "";
  let cityFilter = "";
  let remoteOnly = false;
  let langFilter = "";
  let queuedOnly = false;
  let sortBy = "smart"; // smart | deadline | newest | company | location

  let queuedIds = new Set(loadJson(QUEUED_KEY, []));
  let selectedIds = new Set();
  let aiProfile = { ...DEFAULT_AI_PROFILE, ...loadJson(PROFILE_KEY, {}) };
  let modalJobs = null; // null | array of jobs
  let profileOnlyModal = false;

  const mainEl = el("main", { className: "du-container" });
  const modalHost = el("div", {});

  const searchInp = el("input", {
    type: "search",
    className: "du-search",
    placeholder: "Search role, company, skill…",
    "aria-label": "Search jobs",
  });
  const themeBtn = el("button", {
    type: "button",
    className: "du-btn",
    onclick: () => {
      const next = store.state.profile.theme === "light" ? "dark" : "light";
      applyThemeAndWallpaper(next, store.state.profile.wallpaper_theme);
      store.saveProfilePrefs({ theme: next });
      renderHeader();
    },
  });
  const authBtn = el("button", {
    type: "button",
    className: "du-btn",
    onclick: () =>
      store.state.session
        ? modals.openSettingsModal("Personal")
        : modals.openAuthModal("Sign in to sync saved jobs."),
  });

  const headerEl = el("header", { className: "du-header" }, [
    el("div", { className: "du-container du-header-inner" }, [
      el("div", { className: "du-brand-wrap" }, [
        el("span", { className: "du-brand" }, "duunio"),
        el("span", { className: "du-badge" }, "Calm Job Board · Helsinki & Remote"),
      ]),
      el("div", { className: "du-header-right" }, [
        searchInp,
        el(
          "button",
          {
            type: "button",
            className: "du-btn",
            onclick: () => {
              profileOnlyModal = true;
              modalJobs = [];
              renderModal();
            },
          },
          "Draft profile"
        ),
        themeBtn,
        authBtn,
      ]),
    ]),
  ]);

  const footerEl = el("footer", { className: "spinoff-footer", "aria-label": "Powered by Decife" }, [
    el("span", {}, "Powered by"),
    ...renderLogoImg("duunio-powered-logo", 84, 19),
  ]);

  const shell = el("div", { className: "du-shell" }, [headerEl, mainEl, footerEl, modalHost]);
  rootEl.replaceChildren(shell);

  searchInp.addEventListener("input", (e) => {
    queryText = e.target.value;
    renderList();
  });

  function onKeyDown(e) {
    if (e.key === "Escape" && modalJobs !== null) {
      closeModal();
    }
  }
  document.addEventListener("keydown", onKeyDown);

  function renderHeader() {
    themeBtn.textContent = store.state.profile.theme === "light" ? "Dark" : "Light";
    authBtn.textContent = store.state.session ? "Account" : "Sign in";
  }

  async function loadJobs() {
    loading = true;
    errorMsg = "";
    renderList();
    try {
      const t = store.token();
      const [p1, p2] = await Promise.all([
        listItems({ category: "JOB", limit: 100, offset: 0 }, t),
        listItems({ category: "JOB", limit: 100, offset: 100 }, t).catch(() => ({ items: [] })),
      ]);
      if (destroyed) return;
      const seen = new Set();
      const merged = [];
      for (const it of [...(p1.items || []), ...(p2.items || [])]) {
        if (it && it.id && !seen.has(it.id)) {
          seen.add(it.id);
          merged.push(it);
        }
      }
      jobs = merged;
      totalJobs = typeof p1.total === "number" ? p1.total : merged.length;
    } catch (err) {
      if (destroyed) return;
      errorMsg = err.message || "Could not load job listings.";
      jobs = [];
      totalJobs = 0;
    } finally {
      if (!destroyed) {
        loading = false;
        renderList();
      }
    }
  }

  async function loadMoreJobs() {
    if (loadingMore || jobs.length >= totalJobs) return;
    loadingMore = true;
    renderList();
    try {
      const page = await listItems({ category: "JOB", limit: 100, offset: jobs.length }, store.token());
      if (destroyed) return;
      const seen = new Set(jobs.map((j) => j.id));
      for (const it of page.items || []) {
        if (it && it.id && !seen.has(it.id)) {
          seen.add(it.id);
          jobs.push(it);
        }
      }
      if (typeof page.total === "number") totalJobs = page.total;
      if (!page.items || !page.items.length) totalJobs = jobs.length;
    } catch (err) {
      modals.showToast(err.message || "Could not load more roles.");
    } finally {
      if (!destroyed) {
        loadingMore = false;
        renderList();
      }
    }
  }

  function filteredJobs() {
    const q = queryText.trim().toLowerCase();
    const muted = store.state.mutedSources;
    const dismissed = store.state.dismissedIds;
    return jobs
      .filter((it) => {
        if (dismissed.has(it.id)) return false;
        if (muted.has(it.source_slug) || (it.organization && muted.has(it.organization))) return false;
        if (cityFilter && (it.location_city || "").toLowerCase() !== cityFilter.toLowerCase()) return false;
        if (remoteOnly && !it.is_remote) return false;
        if (langFilter && (it.language || "").toLowerCase() !== langFilter) return false;
        if (queuedOnly && !queuedIds.has(it.id)) return false;
        if (q) {
          const hay = `${it.title || ""} ${it.organization || ""} ${it.location_city || ""} ${(it.tags || []).join(" ")} ${it.summary_en || it.summary || ""}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (sortBy === "deadline") {
          return (a.deadline || "9999-99-99").localeCompare(b.deadline || "9999-99-99");
        }
        if (sortBy === "newest") {
          return (b.id || 0) - (a.id || 0);
        }
        if (sortBy === "company") {
          return (a.organization || "zzz").localeCompare(b.organization || "zzz");
        }
        if (sortBy === "location") {
          return (a.location_city || "zzz").localeCompare(b.location_city || "zzz");
        }
        return 0;
      });
  }

  function queueJobs(listToQueue) {
    for (const j of listToQueue) {
      queuedIds.add(j.id);
      selectedIds.delete(j.id);
    }
    saveJson(QUEUED_KEY, [...queuedIds]);
    modals.showToast(
      listToQueue.length === 1
        ? `Queued "${listToQueue[0].title}" for Auto-Apply.`
        : `Queued ${listToQueue.length} jobs for Auto-Apply.`
    );
    renderList();
  }

  function closeModal() {
    modalJobs = null;
    profileOnlyModal = false;
    modalHost.replaceChildren();
  }

  function renderModal() {
    if (modalJobs === null) {
      modalHost.replaceChildren();
      return;
    }

    const headInp = el("input", { className: "du-input", type: "text", value: aiProfile.headline || "" });
    const skillsInp = el("input", { className: "du-input", type: "text", value: aiProfile.skills || "" });
    const portInp = el("input", { className: "du-input", type: "url", placeholder: "https://github.com/...", value: aiProfile.portfolio || "" });
    const toneSel = el(
      "select",
      { className: "du-input" },
      ["Concise", "Technical", "Enthusiastic"].map((t) => el("option", { value: t, selected: aiProfile.tone === t }, t))
    );
    const draftArea = el("textarea", { className: "du-textarea" });

    const syncDraft = () => {
      if (!profileOnlyModal && modalJobs.length) {
        draftArea.value = buildDraftIntro(modalJobs, {
          headline: headInp.value.trim(),
          skills: skillsInp.value.trim(),
          portfolio: portInp.value.trim(),
          tone: toneSel.value,
        });
      }
    };
    const saveProfileLocal = () => {
      aiProfile = {
        headline: headInp.value.trim(),
        skills: skillsInp.value.trim(),
        portfolio: portInp.value.trim(),
        tone: toneSel.value,
      };
      saveJson(PROFILE_KEY, aiProfile);
    };

    headInp.addEventListener("input", () => { saveProfileLocal(); syncDraft(); });
    skillsInp.addEventListener("input", () => { saveProfileLocal(); syncDraft(); });
    portInp.addEventListener("input", () => { saveProfileLocal(); syncDraft(); });
    toneSel.addEventListener("change", () => { saveProfileLocal(); syncDraft(); });
    syncDraft();

    const singleExt = !profileOnlyModal && modalJobs.length === 1 ? safeExternalUrl(modalJobs[0].action_link) : "";

    const modal = el("div", { className: "du-modal", role: "dialog", "aria-modal": "true" }, [
      el("div", { className: "du-modal-head" }, [
        el("div", {}, [
          el(
            "h3",
            { style: "margin:0;font-family:var(--font-heading);font-size:20px;" },
            profileOnlyModal
              ? "Auto-Apply AI Profile"
              : modalJobs.length === 1
              ? `Auto-Apply: ${modalJobs[0].title}`
              : `Auto-Apply (${modalJobs.length} roles)`
          ),
          !profileOnlyModal && modalJobs.length === 1
            ? el("div", { style: "font-size:13px;color:var(--muted-readable);margin-top:2px;" }, modalJobs[0].organization || "Employer")
            : null,
        ].filter(Boolean)),
        el("button", { type: "button", className: "du-btn", onclick: closeModal }, "×"),
      ]),
      el(
        "div",
        { className: "du-notice" },
        "Workflow preview — automated ATS submission is coming soon; queueing saves this role for auto-apply or lets you apply directly today."
      ),
      el("div", { className: "du-field" }, ["Your role / headline", headInp]),
      el("div", { className: "du-field" }, ["Key skills", skillsInp]),
      el("div", { className: "du-field" }, ["Portfolio / GitHub / LinkedIn URL", portInp]),
      el("div", { className: "du-field" }, ["Draft tone", toneSel]),
      !profileOnlyModal ? el("div", { className: "du-field" }, ["Generated intro preview (editable)", draftArea]) : null,
      el(
        "div",
        { className: "du-modal-actions" },
        [
          singleExt
            ? el(
                "a",
                {
                  href: singleExt,
                  target: "_blank",
                  rel: "noopener noreferrer",
                  className: "du-btn",
                },
                "Open Employer Application ↗"
              )
            : null,
          profileOnlyModal
            ? el(
                "button",
                {
                  type: "button",
                  className: "du-btn primary",
                  onclick: () => {
                    saveProfileLocal();
                    modals.showToast("AI Auto-Apply profile saved.");
                    closeModal();
                  },
                },
                "Save Profile"
              )
            : el(
                "button",
                {
                  type: "button",
                  className: "du-btn primary",
                  onclick: () => {
                    saveProfileLocal();
                    queueJobs(modalJobs);
                    closeModal();
                  },
                },
                modalJobs.length === 1 ? "⚡ Queue Auto-Apply" : `⚡ Queue ${modalJobs.length} Roles`
              ),
        ].filter(Boolean)
      ),
    ].filter(Boolean));

    const backdrop = el("div", { className: "du-backdrop" }, [modal]);
    backdrop.addEventListener("click", (e) => {
      if (e.target === backdrop) closeModal();
    });
    modalHost.replaceChildren(backdrop);
  }

  function renderList() {
    if (destroyed) return;
    const list = filteredJobs();
    const selList = jobs.filter((j) => selectedIds.has(j.id));

    const workflowBar = el("div", { className: "du-workflow-bar" }, [
      el("div", { className: "du-workflow-info" }, [
        el(
          "strong",
          {},
          totalJobs > jobs.length
            ? `Showing ${list.length} of ${totalJobs} open roles (${jobs.length} loaded)`
            : `${list.length} open roles`
        ),
        queuedIds.size ? el("span", { style: "color:var(--muted-readable);" }, `· ${queuedIds.size} saved drafts`) : null,
        selList.length ? el("span", { style: "color:var(--du-accent);font-weight:700;" }, `· ${selList.length} selected`) : null,
      ].filter(Boolean)),
      el(
        "div",
        { className: "du-filter-group" },
        [
          selList.length
            ? el(
                "button",
                {
                  type: "button",
                  className: "du-btn primary",
                  onclick: () => {
                    profileOnlyModal = false;
                    modalJobs = selList;
                    renderModal();
                  },
                },
                `Draft intros (${selList.length})`
              )
            : null,
          queuedIds.size
            ? el(
                "button",
                {
                  type: "button",
                  className: `du-chip${queuedOnly ? " active" : ""}`,
                  onclick: () => {
                    queuedOnly = !queuedOnly;
                    renderList();
                  },
                },
                `Drafts (${queuedIds.size})`
              )
            : null,
        ].filter(Boolean)
      ),
    ]);

    const filters = el("div", { className: "du-filters" }, [
      el("div", { className: "du-filter-group" }, [
        el(
          "select",
          {
            className: "du-select",
            "aria-label": "Filter by city",
            onchange: (e) => {
              cityFilter = e.target.value;
              renderList();
            },
          },
          ["", "Helsinki", "Espoo", "Vantaa"].map((c) =>
            el("option", { value: c, selected: cityFilter === c }, c || "All areas")
          )
        ),
        el(
          "button",
          {
            type: "button",
            className: `du-chip${remoteOnly ? " active" : ""}`,
            onclick: () => {
              remoteOnly = !remoteOnly;
              renderList();
            },
          },
          "Remote only"
        ),
        el(
          "select",
          {
            className: "du-select",
            "aria-label": "Filter by language",
            onchange: (e) => {
              langFilter = e.target.value;
              renderList();
            },
          },
          [
            el("option", { value: "", selected: langFilter === "" }, "All languages"),
            el("option", { value: "en", selected: langFilter === "en" }, "English"),
            el("option", { value: "fi", selected: langFilter === "fi" }, "Finnish"),
            el("option", { value: "sv", selected: langFilter === "sv" }, "Swedish"),
          ]
        ),
      ]),
      el(
        "select",
        {
          className: "du-select",
          "aria-label": "Sort jobs",
          onchange: (e) => {
            sortBy = e.target.value;
            renderList();
          },
        },
        [
          el("option", { value: "smart", selected: sortBy === "smart" }, "Sort: Smart"),
          el("option", { value: "deadline", selected: sortBy === "deadline" }, "Sort: Deadline soonest"),
          el("option", { value: "newest", selected: sortBy === "newest" }, "Sort: Newest"),
          el("option", { value: "company", selected: sortBy === "company" }, "Sort: Company A–Z"),
          el("option", { value: "location", selected: sortBy === "location" }, "Sort: Location A–Z"),
        ]
      ),
    ]);

    const body = loading
      ? el("div", { className: "du-list" }, [el("div", { className: "du-empty" }, "Loading open roles…")])
      : errorMsg
      ? el("div", { className: "du-list" }, [el("div", { className: "du-empty" }, errorMsg)])
      : !list.length
      ? el("div", { className: "du-list" }, [el("div", { className: "du-empty" }, "No jobs match your filters.")])
      : el(
          "div",
          { className: "du-list" },
          list.map((it) => {
            const isQueued = queuedIds.has(it.id);
            const isSaved = store.state.savedIds.has(it.id);
            const ext = safeExternalUrl(it.action_link);
            const chk = el("input", {
              type: "checkbox",
              className: "du-checkbox",
              checked: selectedIds.has(it.id),
              "aria-label": `Select ${it.title}`,
              onchange: () => {
                if (chk.checked) selectedIds.add(it.id);
                else selectedIds.delete(it.id);
                renderList();
              },
            });
            const rowTags = (it.tags || [])
              .filter((t) => !(it.is_remote && String(t).toLowerCase() === "remote"))
              .slice(0, 2);
            return el("div", { className: "du-row" }, [
              chk,
              el("div", { className: "du-mono" }, initials(it.organization || it.title)),
              el("div", { className: "du-main" }, [
                el("button", { type: "button", className: "du-title-btn", onclick: () => modals.openItemDetail(it) }, it.title),
                el("div", { className: "du-meta-line" }, [
                  it.organization ? el("span", { className: "du-org" }, it.organization) : null,
                  it.location_city ? el("span", {}, it.location_city) : null,
                  it.is_remote ? el("span", { className: "du-tag" }, "Remote") : null,
                  it.language ? el("span", { className: "du-tag" }, it.language.toUpperCase()) : null,
                  it.deadline ? el("span", { className: "du-tag warn" }, `DL ${formatShortDate(it.deadline)}`) : null,
                  ...rowTags.map((t) => el("span", { className: "du-tag" }, t.replace(/-/g, " "))),
                ].filter(Boolean)),
              ]),
              el("div", { className: "du-actions" }, [
                ext
                  ? el(
                      "a",
                      {
                        href: ext,
                        target: "_blank",
                        rel: "noopener noreferrer",
                        className: "du-row-btn",
                      },
                      "Apply ↗"
                    )
                  : null,
                el(
                  "button",
                  {
                    type: "button",
                    className: "du-row-btn",
                    onclick: () => store.toggleSave(it),
                  },
                  isSaved ? "Saved" : "Save"
                ),
                el(
                  "button",
                  {
                    type: "button",
                    className: `du-row-btn${isQueued ? " queued" : ""}`,
                    onclick: () => {
                      if (isQueued) {
                        queuedIds.delete(it.id);
                        saveJson(QUEUED_KEY, [...queuedIds]);
                        renderList();
                      } else {
                        profileOnlyModal = false;
                        modalJobs = [it];
                        renderModal();
                      }
                    },
                  },
                  isQueued ? "Draft ✓" : "Draft"
                ),
              ].filter(Boolean)),
            ]);
          })
        );

    const loadMoreWrap =
      !loading && !errorMsg && jobs.length < totalJobs
        ? el("div", { style: "display:flex;justify-content:center;padding:18px 0 8px;" }, [
            el(
              "button",
              {
                type: "button",
                className: "du-btn",
                disabled: loadingMore,
                onclick: loadMoreJobs,
              },
              loadingMore ? "Loading more roles…" : `Load more roles (${totalJobs - jobs.length} remaining)`
            ),
          ])
        : null;

    mainEl.replaceChildren(...[workflowBar, filters, body, loadMoreWrap].filter(Boolean));
  }

  const unsub = store.subscribe((_s, reason) => {
    if (destroyed) return;
    if (reason === "auth" || reason === "profile" || reason === "actions") {
      renderHeader();
      renderList();
    }
  });

  renderHeader();
  loadJobs();

  return function unmount() {
    destroyed = true;
    unsub();
    document.removeEventListener("keydown", onKeyDown);
  };
}
