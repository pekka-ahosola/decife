// Decife Public Beta v0.1 — Main App Controller

import {
  deleteAccount,
  fetchHelsinkiWeather,
  getActions,
  getCategories,
  getMutedSources,
  getProfile,
  listItems,
  muteSource,
  postFeed,
  postItemAction,
  putProfile,
  reportBroken,
  unmuteSource,
  verifyTurnstile,
} from "./api.js";
import {
  getSession,
  onAuthChange,
  popPendingAction,
  queuePendingAction,
  renderGoogleGisButton,
  signInWithEmail,
  signInWithGoogleOAuth,
  signOut,
  signUpWithEmail,
} from "./auth.js";
import { CONFIG } from "./config.js";
import {
  flushTabTime,
  initTelemetry,
  markSurveyShown,
  recordCardActionForSurvey,
  recordTabChange,
  shouldShowSurvey,
  track,
} from "./telemetry.js";
import { CATEGORY_LABELS, el, renderCalendarView, renderCard, renderDetailModal } from "./ui.js";

const PAGE_SIZE = 24;
const ALL_CATEGORIES = ["EVENT", "JOB", "OPPORTUNITY", "DEAL", "NEWS"];
const DEFAULT_PROFILE = {
  display_name: "",
  interests: [],
  location_area: "Helsinki",
  age_bracket: null,
  gender: "prefer_not_to_say",
  bio_text: "",
  looking_for_text: "",
  goals_text: "",
  preferred_languages: ["en", "fi"],
  selected_categories: [...ALL_CATEGORIES],
  wants_personal_waitlist: false,
  theme: localStorage.getItem("decife_theme") || "dark",
  wallpaper_theme: localStorage.getItem("decife_wallpaper") || "void",
  onboarding_completed_at: null,
};

const state = {
  tab: "FOR_YOU", // FOR_YOU | EVENT | JOB | OPPORTUNITY | DEAL | NEWS | SAVED
  eventsLayout: "cards", // cards | calendar
  selectedCalendarDay: "",
  q: "",
  city: "",
  freeOnly: false,
  offset: 0,
  total: 0,
  items: [],
  itemsCacheById: new Map(),
  categoryCounts: {},
  session: null,
  profile: { ...DEFAULT_PROFILE },
  savedIds: new Set(),
  dismissedIds: new Set(),
  calendarAddedIds: new Set(),
  mutedSources: new Set(),
  loading: false,
  loadSeq: 0,
  nudgeDismissed: false,
  turnstileWidgetId: null,
  turnstileToken: "",
};

const dom = {
  homeHero: document.getElementById("home-hero"),
  heroTime: document.getElementById("hero-time"),
  heroWeather: document.getElementById("hero-weather"),
  heroGreeting: document.getElementById("hero-greeting"),
  heroSubtitle: document.getElementById("hero-subtitle"),
  btnHeroPersonalize: document.getElementById("btn-hero-personalize"),
  sectionHeading: document.getElementById("section-heading"),
  sectionCaption: document.getElementById("section-caption"),
  filterCity: document.getElementById("filter-city"),
  filterFreeOnly: document.getElementById("filter-free-only"),
  cityFilterGroup: document.getElementById("city-filter-group"),
  freeFilterWrap: document.getElementById("free-filter-wrap"),
  eventsToggle: document.getElementById("events-view-toggle"),
  layoutCardsBtn: document.getElementById("layout-cards"),
  layoutCalendarBtn: document.getElementById("layout-calendar"),
  statusBanner: document.getElementById("status-banner"),
  feedContainer: document.getElementById("feed-container"),
  calendarContainer: document.getElementById("calendar-container"),
  loadMoreWrap: document.getElementById("load-more-wrap"),
  btnLoadMore: document.getElementById("btn-load-more"),
  searchForm: document.getElementById("global-search-form"),
  searchInput: document.getElementById("global-search-input"),
  searchClearBtn: document.getElementById("search-clear-btn"),
  btnSavedView: document.getElementById("btn-saved-view"),
  savedBadge: document.getElementById("saved-count-badge"),
  btnSettingsOpen: document.getElementById("btn-settings-open"),
  btnAuthOpen: document.getElementById("btn-auth-open"),
  brandHomeLink: document.getElementById("brand-home-link"),
  modalBackdrop: document.getElementById("modal-backdrop"),
  modalDialog: document.getElementById("modal-dialog"),
  toastRegion: document.getElementById("toast-region"),
  nudgePill: document.getElementById("nudge-pill"),
  nudgeCta: document.getElementById("nudge-cta"),
  nudgeClose: document.getElementById("nudge-close"),
  surveyCard: document.getElementById("survey-card"),
};

/* ==================== THEME & WALLPAPER ==================== */

function applyThemeAndWallpaper(theme, wallpaper) {
  const safeTheme = theme === "light" ? "light" : "dark";
  const safeWp = ["void", "sea", "land", "custom"].includes(wallpaper) ? wallpaper : "void";
  document.documentElement.setAttribute("data-theme", safeTheme);
  document.documentElement.setAttribute("data-wallpaper", safeWp);
  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) metaTheme.setAttribute("content", safeTheme === "light" ? "#dbdbdb" : "#282727");
  try {
    localStorage.setItem("decife_theme", safeTheme);
    localStorage.setItem("decife_wallpaper", safeWp);
  } catch {
    // ignore storage errors
  }
  state.profile.theme = safeTheme;
  state.profile.wallpaper_theme = safeWp;
}

function applyCustomWallpaper(value) {
  const clean = String(value || "").trim();
  const root = document.documentElement;
  if (clean.startsWith("https://") || clean.startsWith("http://") || clean.startsWith("data:image/")) {
    root.style.setProperty("--custom-wallpaper", `url("${clean.replace(/"/g, "%22")}")`);
    root.style.setProperty("--custom-bg-color", "transparent");
  } else if (/^#[0-9a-fA-F]{3,8}$/.test(clean)) {
    root.style.setProperty("--custom-wallpaper", "none");
    root.style.setProperty("--custom-bg-color", clean);
  }
  try {
    localStorage.setItem("decife_custom_wallpaper", clean);
  } catch {
    // ignore
  }
}

/* ==================== GREETING & WEATHER ==================== */

function updateClockAndGreeting() {
  const now = new Date();
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/Helsinki",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    weekday: "long",
    day: "numeric",
    month: "short",
  }).formatToParts(now);
  const map = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  const hour = parseInt(map.hour || "12", 10);
  const name = state.profile.display_name ? `, ${state.profile.display_name.split(" ")[0]}` : "";
  let greet = "Good day";
  if (hour < 11) greet = "Good morning";
  else if (hour >= 17) greet = "Good evening";
  dom.heroGreeting.textContent = `${greet}${name}.`;
  dom.heroTime.textContent = `${map.weekday} ${map.day} ${map.month} · ${map.hour}:${map.minute} EET`;
}

async function loadWeather() {
  const w = await fetchHelsinkiWeather();
  if (w) {
    dom.heroWeather.textContent = `Helsinki ${w.temp}°C · ${w.label}`;
  } else {
    dom.heroWeather.textContent = "Helsinki, Finland";
  }
}

/* ==================== TOAST & MODAL ==================== */

function showToast(message, undoLabel = null, onUndo = null, durationMs = 5000) {
  const t = el("div", { className: "toast" }, [
    el("span", {}, message),
    undoLabel && onUndo
      ? el(
          "button",
          {
            type: "button",
            className: "toast-undo",
            onclick: () => {
              onUndo();
              t.remove();
            },
          },
          undoLabel
        )
      : null,
  ]);
  dom.toastRegion.appendChild(t);
  window.setTimeout(() => {
    if (t.parentNode) t.remove();
  }, durationMs);
}

function showBanner(msg) {
  if (!msg) {
    dom.statusBanner.hidden = true;
    dom.statusBanner.textContent = "";
    return;
  }
  dom.statusBanner.textContent = msg;
  dom.statusBanner.hidden = false;
}

function openModal(contentNode, { wide = false } = {}) {
  dom.modalDialog.className = `modal-dialog${wide ? " wide" : ""}`;
  dom.modalDialog.innerHTML = "";
  dom.modalDialog.appendChild(contentNode);
  dom.modalBackdrop.hidden = false;
  document.body.style.overflow = "hidden";
  dom.modalDialog.focus();
}

function closeModal() {
  if (state.turnstileWidgetId !== null && window.turnstile) {
    try {
      window.turnstile.remove(state.turnstileWidgetId);
    } catch {
      // ignore
    }
    state.turnstileWidgetId = null;
  }
  state.turnstileToken = "";
  dom.modalBackdrop.hidden = true;
  dom.modalDialog.innerHTML = "";
  document.body.style.overflow = "";
}

dom.modalBackdrop.addEventListener("click", (e) => {
  if (e.target === dom.modalBackdrop) closeModal();
});

/* ==================== DATA LOADING ==================== */

function updateAuthButton() {
  if (state.session && state.session.user) {
    const label =
      state.profile.display_name ||
      (state.session.user.user_metadata && state.session.user.user_metadata.full_name) ||
      (state.session.user.email || "Account").split("@")[0];
    const initial = label.slice(0, 1).toUpperCase();
    dom.btnAuthOpen.className = "nav-cta-btn signed-in";
    dom.btnAuthOpen.innerHTML = "";
    dom.btnAuthOpen.appendChild(el("span", { className: "user-avatar-dot" }, initial));
    dom.btnAuthOpen.appendChild(el("span", {}, label.length > 14 ? `${label.slice(0, 13)}…` : label));
    dom.btnHeroPersonalize.textContent = "Edit preferences";
  } else {
    dom.btnAuthOpen.className = "nav-cta-btn";
    dom.btnAuthOpen.textContent = "Sign in";
    dom.btnHeroPersonalize.textContent = "Personalize feed";
  }
  const savedCount = state.savedIds.size;
  dom.savedBadge.hidden = savedCount === 0;
  dom.savedBadge.textContent = String(savedCount);
}

function updateTabIndicators() {
  document.querySelectorAll("[data-tab]").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.tab === state.tab);
  });
  dom.btnSavedView.classList.toggle("active", state.tab === "SAVED");

  for (const cat of ALL_CATEGORIES) {
    const node = document.getElementById(`count-${cat}`);
    if (node) {
      const c = state.categoryCounts[cat];
      node.textContent = typeof c === "number" ? `(${c})` : "";
    }
  }

  const isForYou = state.tab === "FOR_YOU" && !state.q.trim();
  dom.homeHero.hidden = !isForYou;
  dom.eventsToggle.hidden = state.tab !== "EVENT";
  const hideFilters = state.tab === "SAVED" || (state.tab === "FOR_YOU" && !state.q.trim() && Boolean(state.session));
  dom.cityFilterGroup.hidden = hideFilters;
  dom.freeFilterWrap.hidden = hideFilters || state.tab === "JOB" || state.tab === "NEWS";
}

async function refreshCategories() {
  try {
    const list = await getCategories();
    for (const row of list) {
      state.categoryCounts[row.category] = row.count;
    }
    updateTabIndicators();
  } catch {
    // non-fatal
  }
}

async function hydrateUserSession(session) {
  state.session = session;
  if (!session) {
    state.savedIds.clear();
    state.dismissedIds.clear();
    state.calendarAddedIds.clear();
    state.mutedSources.clear();
    state.profile = {
      ...DEFAULT_PROFILE,
      theme: localStorage.getItem("decife_theme") || "dark",
      wallpaper_theme: localStorage.getItem("decife_wallpaper") || "void",
    };
    updateAuthButton();
    updateClockAndGreeting();
    return;
  }

  const token = session.access_token;
  try {
    const [prof, actions, muted] = await Promise.all([
      getProfile(token),
      getActions(token),
      getMutedSources(token),
    ]);
    state.profile = { ...DEFAULT_PROFILE, ...prof };
    state.savedIds = new Set(actions.saved_ids || []);
    state.dismissedIds = new Set(actions.dismissed_ids || []);
    state.calendarAddedIds = new Set(actions.calendar_added_ids || []);
    state.mutedSources = new Set(muted.muted_sources || []);
    applyThemeAndWallpaper(state.profile.theme, state.profile.wallpaper_theme);
  } catch (err) {
    console.warn("Profile hydration error:", err);
  }
  updateAuthButton();
  updateClockAndGreeting();

  // Execute any queued anonymous action seamlessly
  const pending = popPendingAction();
  if (pending) {
    await executePendingAction(pending);
  } else if (!state.profile.onboarding_completed_at) {
    openOnboardingModal();
  }
}

async function executePendingAction(pending) {
  const token = state.session?.access_token;
  if (!token) return;
  try {
    if (pending.type === "save") {
      const res = await postItemAction(token, pending.itemId, "save");
      syncActionState(res.state);
      showToast("Saved to your bookmarks.");
    } else if (pending.type === "dismiss") {
      const res = await postItemAction(token, pending.itemId, "dismiss");
      syncActionState(res.state);
      showToast("Dismissed.");
    } else if (pending.type === "mute") {
      const res = await muteSource(token, pending.key);
      state.mutedSources = new Set(res.muted_sources || []);
      showToast(`Muted ${pending.label || pending.key}.`);
    } else if (pending.type === "report") {
      await reportBroken(token, pending.itemId, pending.reason || "Broken link");
      showToast("Reported as broken. Thank you.");
    }
    await loadItems({ reset: true });
  } catch (err) {
    showToast(`Could not complete action: ${err.message}`);
  }
}

function syncActionState(actionState) {
  state.savedIds = new Set(actionState.saved_ids || []);
  state.dismissedIds = new Set(actionState.dismissed_ids || []);
  state.calendarAddedIds = new Set(actionState.calendar_added_ids || []);
  updateAuthButton();
}

function renderSkeletons() {
  dom.feedContainer.hidden = false;
  dom.calendarContainer.hidden = true;
  dom.feedContainer.innerHTML = "";
  for (let i = 0; i < 6; i++) {
    dom.feedContainer.appendChild(el("div", { className: "skeleton-card" }));
  }
}

function actionContext() {
  return {
    savedIds: state.savedIds,
    onOpenDetail: (item) => {
      track("card_detail_open", { item_id: item.id, category: item.category });
      openModal(renderDetailModal(item, actionContext(), closeModal), { wide: true });
    },
    onToggleSave: (item) => handleToggleSave(item),
    onDismiss: (item) => handleDismiss(item),
    onCalendarAdd: (item) => handleCalendarAdd(item),
    onClickOut: (item) => track("card_click_out", { item_id: item.id, category: item.category, source: item.source_slug }),
    onMuteSource: (slug, label) => handleMuteSource(slug, label),
    onReportBroken: (item) => handleReportBroken(item),
  };
}

function renderCurrentItems() {
  const ctx = actionContext();
  if (state.tab === "EVENT" && state.eventsLayout === "calendar") {
    dom.feedContainer.hidden = true;
    dom.calendarContainer.hidden = false;
    dom.calendarContainer.innerHTML = "";
    dom.calendarContainer.appendChild(
      renderCalendarView(state.items, ctx, state.selectedCalendarDay, (day) => {
        state.selectedCalendarDay = day;
        renderCurrentItems();
      })
    );
    dom.loadMoreWrap.hidden = state.items.length >= state.total;
    return;
  }

  dom.calendarContainer.hidden = true;
  dom.feedContainer.hidden = false;
  dom.feedContainer.innerHTML = "";

  const visible = state.items.filter(
    (it) => !state.dismissedIds.has(it.id) && !state.mutedSources.has(it.source_slug)
  );

  if (!visible.length) {
    dom.feedContainer.appendChild(
      el("div", { className: "empty-state" }, [
        el("h3", {}, state.tab === "SAVED" ? "No saved items yet" : "You're all caught up"),
        el(
          "p",
          {},
          state.tab === "SAVED"
            ? "Bookmark events, jobs, opportunities, or deals to keep them handy here."
            : state.q
              ? `No listings matched "${state.q}". Try a broader search or clear filters.`
              : "Nothing else matches your current filters right now."
        ),
        state.q || state.city || state.freeOnly
          ? el(
              "button",
              {
                type: "button",
                className: "btn-secondary",
                onclick: () => {
                  state.q = "";
                  state.city = "";
                  state.freeOnly = false;
                  dom.searchInput.value = "";
                  dom.searchClearBtn.hidden = true;
                  dom.filterCity.value = "";
                  dom.filterFreeOnly.checked = false;
                  loadItems({ reset: true });
                },
              },
              "Clear filters"
            )
          : null,
      ])
    );
    dom.loadMoreWrap.hidden = true;
    return;
  }

  const frag = document.createDocumentFragment();
  for (const it of visible) {
    frag.appendChild(renderCard(it, ctx));
  }
  dom.feedContainer.appendChild(frag);
  dom.loadMoreWrap.hidden = state.tab === "SAVED" || state.tab === "FOR_YOU" || state.items.length >= state.total;
}

async function loadItems({ reset = false } = {}) {
  const seq = ++state.loadSeq;
  state.loading = true;
  showBanner("");
  if (reset) {
    state.offset = 0;
    state.items = [];
    renderSkeletons();
  }
  updateTabIndicators();

  try {
    if (state.tab === "SAVED") {
      dom.sectionHeading.textContent = "Saved";
      dom.sectionCaption.textContent = `${state.savedIds.size} bookmarked`;
      if (!state.session) {
        state.items = [];
        state.total = 0;
        openAuthModal("Sign in to view and sync your saved items across devices.");
      } else {
        const missing = [...state.savedIds].filter((id) => !state.itemsCacheById.has(id));
        if (missing.length) {
          const allResp = await listItems({ limit: 100, offset: 0 });
          if (seq !== state.loadSeq) return;
          for (const it of allResp.items) state.itemsCacheById.set(it.id, it);
        }
        state.items = [...state.savedIds].map((id) => state.itemsCacheById.get(id)).filter(Boolean);
        state.total = state.items.length;
      }
    } else if (state.tab === "FOR_YOU" && !state.q.trim() && !state.city && !state.freeOnly) {
      dom.sectionHeading.textContent = "For You";
      if (state.session) {
        const res = await postFeed({ max_recommended: 36 }, state.session.access_token);
        if (seq !== state.loadSeq) return;
        state.items = res.recommended || [];
        state.total = state.items.length;
        dom.sectionCaption.textContent = `${state.items.length} picked · ${res.hidden_count} filtered out for calm`;
      } else {
        const res = await listItems({ limit: 24, offset: 0 });
        if (seq !== state.loadSeq) return;
        state.items = res.items || [];
        state.total = res.total || 0;
        dom.sectionCaption.textContent = `${state.total} active listings across Helsinki, Espoo & Vantaa`;
      }
      for (const it of state.items) state.itemsCacheById.set(it.id, it);
    } else {
      const cat = state.tab === "FOR_YOU" ? undefined : state.tab;
      const heading = state.q.trim()
        ? `Search: "${state.q.trim()}"`
        : CATEGORY_LABELS[state.tab] || "Browse";
      dom.sectionHeading.textContent = heading;
      const limit = state.tab === "EVENT" && state.eventsLayout === "calendar" ? 100 : PAGE_SIZE;
      const res = await listItems({
        category: cat,
        q: state.q,
        city: state.city,
        free_only: state.freeOnly,
        limit,
        offset: state.offset,
      });
      if (seq !== state.loadSeq) return;
      const batch = res.items || [];
      for (const it of batch) state.itemsCacheById.set(it.id, it);
      state.items = reset ? batch : [...state.items, ...batch];
      state.total = res.total || 0;
      state.offset = state.items.length;
      if (cat && !state.q.trim() && !state.city && !state.freeOnly) {
        state.categoryCounts[cat] = state.total;
        updateTabIndicators();
      }
      dom.sectionCaption.textContent = `${state.total} active ${state.total === 1 ? "listing" : "listings"}`;
    }
    renderCurrentItems();
  } catch (err) {
    if (seq !== state.loadSeq) return;
    console.error("API error:", err);
    showBanner(`Could not load listings from api.decife.com (${err.message}).`);
    dom.feedContainer.innerHTML = "";
  } finally {
    if (seq === state.loadSeq) state.loading = false;
  }
}

/* ==================== USER ACTIONS (SOFT LOGIN WALL) ==================== */

async function handleToggleSave(item) {
  if (!state.session) {
    queuePendingAction({ type: "save", itemId: item.id });
    track("auth_prompt", { reason: "save", item_id: item.id });
    openAuthModal("Save signals & personalize Helsinki.");
    return;
  }
  const willSave = !state.savedIds.has(item.id);
  const act = willSave ? "save" : "unsave";
  try {
    const res = await postItemAction(state.session.access_token, item.id, act);
    syncActionState(res.state);
    recordCardActionForSurvey(act);
    renderCurrentItems();
    showToast(
      willSave ? "Saved." : "Removed from Saved.",
      "Undo",
      async () => {
        const rev = await postItemAction(state.session.access_token, item.id, willSave ? "unsave" : "save");
        syncActionState(rev.state);
        renderCurrentItems();
      }
    );
    maybeShowSurvey();
  } catch (err) {
    showToast(`Failed to update bookmark: ${err.message}`);
  }
}

async function handleDismiss(item) {
  if (!state.session) {
    queuePendingAction({ type: "dismiss", itemId: item.id });
    track("auth_prompt", { reason: "dismiss", item_id: item.id });
    openAuthModal("Sign in to dismiss items and tune your feed.");
    return;
  }
  try {
    const res = await postItemAction(state.session.access_token, item.id, "dismiss");
    syncActionState(res.state);
    recordCardActionForSurvey("dismiss");
    renderCurrentItems();
    showToast("Dismissed.", "Undo", async () => {
      const rev = await postItemAction(state.session.access_token, item.id, "restore");
      syncActionState(rev.state);
      renderCurrentItems();
    });
    maybeShowSurvey();
  } catch (err) {
    showToast(`Could not dismiss: ${err.message}`);
  }
}

async function handleCalendarAdd(item) {
  track("card_action", { action: "calendar_add", item_id: item.id });
  if (state.session) {
    try {
      const res = await postItemAction(state.session.access_token, item.id, "calendar_add");
      syncActionState(res.state);
      recordCardActionForSurvey("calendar_add");
    } catch {
      // non-fatal; .ics download still proceeds
    }
  }
}

async function handleMuteSource(slug, label) {
  if (!state.session) {
    queuePendingAction({ type: "mute", key: slug, label });
    track("auth_prompt", { reason: "mute" });
    openAuthModal("Sign in to mute sources from your feed.");
    return;
  }
  try {
    const res = await muteSource(state.session.access_token, slug);
    state.mutedSources = new Set(res.muted_sources || []);
    closeModal();
    renderCurrentItems();
    showToast(`Muted ${label || slug}.`, "Undo", async () => {
      const rev = await unmuteSource(state.session.access_token, slug);
      state.mutedSources = new Set(rev.muted_sources || []);
      renderCurrentItems();
    });
  } catch (err) {
    showToast(`Could not mute source: ${err.message}`);
  }
}

async function handleReportBroken(item) {
  if (!state.session) {
    queuePendingAction({ type: "report", itemId: item.id, reason: "Broken link" });
    track("auth_prompt", { reason: "report_broken" });
    openAuthModal("Sign in to flag broken links.");
    return;
  }
  try {
    await reportBroken(state.session.access_token, item.id, "User reported broken link");
    showToast("Flagged as broken. Thanks for helping keep Decife clean.");
    closeModal();
  } catch (err) {
    showToast(`Could not report: ${err.message}`);
  }
}

/* ==================== AUTH MODAL ==================== */

function openAuthModal(subtitle = "Sign in to save items, mute sources, and personalize your feed.") {
  let mode = "signin"; // signin | signup
  const msgEl = el("p", { className: "auth-error", hidden: true });
  const okEl = el("p", { className: "auth-success", hidden: true });
  const googleSlot = el("div", { className: "gis-container" });
  const turnstileSlot = el("div", { className: "turnstile-slot", hidden: true });
  const emailInput = el("input", { type: "email", className: "input", required: true, placeholder: "you@example.com" });
  const passInput = el("input", {
    type: "password",
    className: "input",
    required: true,
    minlength: 6,
    placeholder: "At least 6 characters",
  });
  const submitBtn = el("button", { type: "submit", className: "btn-primary", style: "width:100%;" }, "Sign in");

  const setErr = (txt) => {
    okEl.hidden = true;
    msgEl.textContent = txt || "";
    msgEl.hidden = !txt;
  };
  const setOk = (txt) => {
    msgEl.hidden = true;
    okEl.textContent = txt || "";
    okEl.hidden = !txt;
  };

  const tabSignIn = el("button", { type: "button", className: "choice-chip selected" }, "Sign in");
  const tabSignUp = el("button", { type: "button", className: "choice-chip" }, "Create account");

  function renderTurnstile() {
    if (!window.turnstile || !CONFIG.TURNSTILE_SITE_KEY) return;
    if (state.turnstileWidgetId !== null) return;
    try {
      state.turnstileWidgetId = window.turnstile.render(turnstileSlot, {
        sitekey: CONFIG.TURNSTILE_SITE_KEY,
        theme: document.documentElement.getAttribute("data-theme") === "light" ? "light" : "dark",
        callback: (tok) => {
          state.turnstileToken = tok;
        },
        "expired-callback": () => {
          state.turnstileToken = "";
        },
      });
    } catch {
      // ignore if Turnstile script blocked
    }
  }

  function updateMode(next) {
    mode = next;
    tabSignIn.classList.toggle("selected", mode === "signin");
    tabSignUp.classList.toggle("selected", mode === "signup");
    submitBtn.textContent = mode === "signin" ? "Sign in" : "Create account";
    turnstileSlot.hidden = mode !== "signup";
    setErr("");
    setOk("");
    if (mode === "signup") renderTurnstile();
  }

  tabSignIn.addEventListener("click", () => updateMode("signin"));
  tabSignUp.addEventListener("click", () => updateMode("signup"));

  const form = el(
    "form",
    {
      onsubmit: async (e) => {
        e.preventDefault();
        setErr("");
        setOk("");
        const email = emailInput.value.trim();
        const password = passInput.value;
        submitBtn.disabled = true;
        try {
          if (mode === "signin") {
            await signInWithEmail(email, password);
            closeModal();
            showToast("Signed in.");
          } else {
            if (window.turnstile && CONFIG.TURNSTILE_SITE_KEY) {
              if (!state.turnstileToken) {
                throw new Error("Please complete the human verification check.");
              }
              const check = await verifyTurnstile(state.turnstileToken);
              if (!check.success) {
                throw new Error("Verification failed. Please retry.");
              }
            }
            const res = await signUpWithEmail(email, password);
            if (res.session) {
              closeModal();
              showToast("Welcome to Decife.");
            } else {
              setOk("Account created! Check your email inbox to confirm your address before signing in.");
            }
          }
        } catch (err) {
          setErr(err.message || "Authentication failed.");
        } finally {
          submitBtn.disabled = false;
        }
      },
    },
    [
      el("div", { className: "field" }, [el("label", {}, "Email"), emailInput]),
      el("div", { className: "field" }, [el("label", {}, "Password"), passInput]),
      turnstileSlot,
      submitBtn,
      msgEl,
      okEl,
    ]
  );

  const node = el("div", {}, [
    el("div", { className: "modal-header" }, [
      el("h2", { className: "modal-title" }, "Welcome to Decife"),
      el("button", { type: "button", className: "modal-close", "aria-label": "Close", onclick: closeModal }, "×"),
    ]),
    el("p", { className: "field-hint", style: "margin-bottom:18px;font-size:14px;" }, subtitle),
    googleSlot,
    el("div", { className: "auth-divider" }, "or continue with email"),
    el("div", { className: "auth-mode-tabs" }, [tabSignIn, tabSignUp]),
    form,
    el(
      "p",
      { className: "field-hint", style: "margin-top:16px;" },
      [
        "For users aged 13+ (Finland Tietosuojalaki §5). By continuing you agree to our ",
        el("a", { href: "/privacy", style: "text-decoration:underline;" }, "Privacy Policy"),
        ".",
      ]
    ),
  ]);

  openModal(node);

  // Render Google Sign-In: GIS ID-token button on verified hosts, OAuth redirect button on preview hosts
  const usedGis = renderGoogleGisButton(
    googleSlot,
    () => {
      closeModal();
      showToast("Signed in with Google.");
    },
    (err) => setErr(err.message || "Google sign-in failed.")
  );
  if (!usedGis) {
    googleSlot.appendChild(
      el(
        "button",
        {
          type: "button",
          className: "google-oauth-btn",
          onclick: async () => {
            try {
              await signInWithGoogleOAuth();
            } catch (err) {
              setErr(err.message || "Google sign-in failed.");
            }
          },
        },
        "Continue with Google"
      )
    );
  }
}

/* ==================== 2-STEP SKIPPABLE ONBOARDING ==================== */

function openOnboardingModal() {
  const selectedCats = new Set(state.profile.selected_categories || ALL_CATEGORIES);
  const selectedLangs = new Set(state.profile.preferred_languages || ["en", "fi"]);
  const locSelect = el("select", { className: "select-full" }, [
    ...["Helsinki", "Espoo / Otaniemi", "Vantaa", "Remote / All"].map((opt) =>
      el("option", { value: opt, selected: (state.profile.location_area || "Helsinki") === opt }, opt)
    ),
  ]);
  const ageSelect = el("select", { className: "select-full" }, [
    el("option", { value: "" }, "Prefer not to say"),
    ...["13-17", "18-24", "25-34", "35-49", "50-64", "65+"].map((b) =>
      el("option", { value: b, selected: state.profile.age_bracket === b }, b)
    ),
  ]);
  const genderSelect = el("select", { className: "select-full" }, [
    el("option", { value: "prefer_not_to_say" }, "Prefer not to say"),
    el("option", { value: "female", selected: state.profile.gender === "female" }, "Female"),
    el("option", { value: "male", selected: state.profile.gender === "male" }, "Male"),
    el("option", { value: "non_binary", selected: state.profile.gender === "non_binary" }, "Non-binary"),
    el("option", { value: "other", selected: state.profile.gender === "other" }, "Other"),
  ]);
  const bioInput = el("textarea", { className: "textarea", placeholder: "Student, builder, parent, curious local…" }, state.profile.bio_text || "");
  const lookingInput = el("textarea", { className: "textarea", placeholder: "Startup events, summer internships, grants, local deals…" }, state.profile.looking_for_text || "");
  const goalsInput = el("textarea", { className: "textarea", placeholder: "Ship a side project, land a junior role, meet people…" }, state.profile.goals_text || "");
  const waitlistChk = el("input", { type: "checkbox", checked: Boolean(state.profile.wants_personal_waitlist) });

  const makeToggleChip = (label, set, val) => {
    const b = el("button", { type: "button", className: `choice-chip${set.has(val) ? " selected" : ""}` }, label);
    b.addEventListener("click", () => {
      if (set.has(val)) set.delete(val);
      else set.add(val);
      b.classList.toggle("selected", set.has(val));
    });
    return b;
  };

  const node = el("div", {}, [
    el("div", { className: "modal-header" }, [
      el("h2", { className: "modal-title" }, "Personalize your feed"),
      el("button", { type: "button", className: "modal-close", "aria-label": "Skip", onclick: closeModal }, "×"),
    ]),
    el("p", { className: "field-hint", style: "margin-bottom:16px;" }, "Optional — takes ~20 seconds. Better answers help surface more relevant items."),
    el("div", { className: "field" }, [
      el("label", {}, "Categories you care about"),
      el("div", { className: "chip-grid" }, ALL_CATEGORIES.map((c) => makeToggleChip(CATEGORY_LABELS[c], selectedCats, c))),
    ]),
    el("div", { className: "field" }, [
      el("label", {}, "Languages"),
      el("div", { className: "chip-grid" }, [
        makeToggleChip("English", selectedLangs, "en"),
        makeToggleChip("Finnish", selectedLangs, "fi"),
        makeToggleChip("Swedish", selectedLangs, "sv"),
      ]),
    ]),
    el("div", { className: "field" }, [el("label", {}, "Primary area"), locSelect]),
    el("div", { className: "field" }, [el("label", {}, "Describe yourself briefly"), bioInput]),
    el("div", { className: "field" }, [el("label", {}, "What do you want to use the internet to find?"), lookingInput]),
    el("div", { className: "field" }, [el("label", {}, "What are your goals in life?"), goalsInput]),
    el("div", { style: "display:grid;grid-template-columns:1fr 1fr;gap:12px;" }, [
      el("div", { className: "field" }, [
        el("label", {}, "Age bracket (optional, 13+)"),
        ageSelect,
        el("p", { className: "field-hint" }, "Never used to filter or rank jobs."),
      ]),
      el("div", { className: "field" }, [
        el("label", {}, "Gender (optional)"),
        genderSelect,
        el("p", { className: "field-hint" }, "Never used to filter or rank jobs."),
      ]),
    ]),
    el("label", { className: "toggle-chip", style: "width:100%;justify-content:flex-start;height:auto;padding:10px 14px;border-radius:10px;margin-bottom:16px;" }, [
      waitlistChk,
      el("span", {}, "Join waitlist for v0.2 personal inbox connectors (Gmail, Telegram, WhatsApp)"),
    ]),
    el("div", { className: "modal-actions-row" }, [
      el("button", { type: "button", className: "btn-secondary", onclick: closeModal }, "Skip for now"),
      el(
        "button",
        {
          type: "button",
          className: "btn-primary",
          onclick: async () => {
            const payload = {
              display_name: state.profile.display_name || null,
              interests: state.profile.interests || [],
              location_area: locSelect.value,
              age_bracket: ageSelect.value || null,
              gender: genderSelect.value || "prefer_not_to_say",
              bio_text: bioInput.value.trim(),
              looking_for_text: lookingInput.value.trim(),
              goals_text: goalsInput.value.trim(),
              preferred_languages: selectedLangs.size ? [...selectedLangs] : ["en", "fi"],
              selected_categories: selectedCats.size ? [...selectedCats] : [...ALL_CATEGORIES],
              wants_personal_waitlist: waitlistChk.checked,
              theme: state.profile.theme,
              wallpaper_theme: state.profile.wallpaper_theme,
              onboarding_completed: true,
            };
            if (!state.session) {
              closeModal();
              openAuthModal("Sign in to save your personalized preferences.");
              return;
            }
            try {
              const saved = await putProfile(state.session.access_token, payload);
              state.profile = { ...DEFAULT_PROFILE, ...saved };
              track("onboarding_completed", { waitlist: waitlistChk.checked });
              closeModal();
              showToast("Preferences saved.");
              await loadItems({ reset: true });
            } catch (err) {
              showToast(`Could not save: ${err.message}`);
            }
          },
        },
        "Save & continue"
      ),
    ]),
  ]);

  openModal(node, { wide: true });
}

/* ==================== 5-TAB SETTINGS MODAL (MANIFEST) ==================== */

function openSettingsModal(initialTab = "Customisations") {
  const tabs = ["Inputs", "Connections", "Personal", "Customisations", "Advanced"];
  let current = tabs.includes(initialTab) ? initialTab : "Customisations";
  const body = el("div", {});
  const tabBtns = tabs.map((name) => {
    const b = el("button", { type: "button", className: `settings-tab-btn${name === current ? " active" : ""}` }, name);
    b.addEventListener("click", () => {
      current = name;
      tabBtns.forEach((tb, idx) => tb.classList.toggle("active", tabs[idx] === current));
      renderBody();
    });
    return b;
  });

  async function saveProfilePrefs(partial) {
    state.profile = { ...state.profile, ...partial };
    if (state.session) {
      try {
        await putProfile(state.session.access_token, {
          display_name: state.profile.display_name || null,
          interests: state.profile.interests || [],
          location_area: state.profile.location_area || "Helsinki",
          age_bracket: state.profile.age_bracket || null,
          gender: state.profile.gender || "prefer_not_to_say",
          bio_text: state.profile.bio_text || "",
          looking_for_text: state.profile.looking_for_text || "",
          goals_text: state.profile.goals_text || "",
          preferred_languages: state.profile.preferred_languages || ["en", "fi"],
          selected_categories: state.profile.selected_categories || [...ALL_CATEGORIES],
          wants_personal_waitlist: Boolean(state.profile.wants_personal_waitlist),
          theme: state.profile.theme,
          wallpaper_theme: state.profile.wallpaper_theme,
          onboarding_completed: Boolean(state.profile.onboarding_completed_at),
        });
      } catch {
        // local state already applied
      }
    }
  }

  function renderBody() {
    body.innerHTML = "";
    if (current === "Inputs") {
      body.appendChild(
        el("p", { className: "field-hint", style: "margin-bottom:14px;" }, "Public Beta v0.1 ingests verified public sources only (Events, Jobs, Opportunities, Deals, News). Custom RSS feeds arrive post-beta.")
      );
      const mutedList = [...state.mutedSources];
      body.appendChild(el("h3", { style: "margin:0 0 8px;font-family:var(--font-heading);font-size:20px;" }, "Muted sources"));
      if (!mutedList.length) {
        body.appendChild(el("p", { className: "field-hint" }, state.session ? "No muted sources." : "Sign in to mute specific sources."));
      } else {
        for (const key of mutedList) {
          body.appendChild(
            el("div", { className: "settings-row" }, [
              el("span", {}, key),
              el(
                "button",
                {
                  type: "button",
                  className: "btn-secondary",
                  onclick: async () => {
                    const res = await unmuteSource(state.session.access_token, key);
                    state.mutedSources = new Set(res.muted_sources || []);
                    renderBody();
                    renderCurrentItems();
                  },
                },
                "Unmute"
              ),
            ])
          );
        }
      }
    } else if (current === "Connections") {
      body.appendChild(
        el("p", { className: "field-hint", style: "margin-bottom:14px;" }, "Personal connectors are out of scope for Public Beta v0.1 so the service stays simple and zero-risk. Join the v0.2 waitlist to get early access:")
      );
      for (const [title, desc] of [
        ["Gmail Forwarding", "Extract event invites, deadlines, and newsletters automatically."],
        ["Telegram Groups", "Filter high-signal posts from selected Helsinki & Aalto channels."],
        ["WhatsApp / Custom MCPs", "Connect personal workflows with full multi-tenant isolation."],
      ]) {
        body.appendChild(
          el("div", { className: "settings-row" }, [
            el("div", {}, [el("strong", {}, title), el("p", { className: "field-hint" }, desc)]),
            el("span", { className: "tag-chip" }, "v0.2"),
          ])
        );
      }
    } else if (current === "Personal") {
      body.appendChild(
        el("p", { className: "field-hint", style: "margin-bottom:16px;" }, "Your profile tunes the For You feed. Age and gender are optional and never used to filter or rank jobs.")
      );
      body.appendChild(
        el(
          "button",
          {
            type: "button",
            className: "btn-primary",
            onclick: () => {
              closeModal();
              if (state.session) openOnboardingModal();
              else openAuthModal("Sign in to edit your personal preferences.");
            },
          },
          state.session ? "Edit profile & preferences" : "Sign in to personalize"
        )
      );
    } else if (current === "Customisations") {
      const modeDark = el("button", { type: "button", className: `choice-chip${state.profile.theme === "dark" ? " selected" : ""}` }, "Dark (#282727)");
      const modeLight = el("button", { type: "button", className: `choice-chip${state.profile.theme === "light" ? " selected" : ""}` }, "Light (#dbdbdb)");
      modeDark.addEventListener("click", () => {
        applyThemeAndWallpaper("dark", state.profile.wallpaper_theme);
        saveProfilePrefs({ theme: "dark" });
        renderBody();
      });
      modeLight.addEventListener("click", () => {
        applyThemeAndWallpaper("light", state.profile.wallpaper_theme);
        saveProfilePrefs({ theme: "light" });
        renderBody();
      });

      const customInput = el("input", {
        type: "text",
        className: "input",
        placeholder: "https://... image URL or #hex color",
        value: localStorage.getItem("decife_custom_wallpaper") || "",
      });

      body.appendChild(
        el("div", { className: "field" }, [
          el("label", {}, "Appearance Mode"),
          el("div", { className: "chip-grid" }, [modeDark, modeLight]),
        ])
      );
      body.appendChild(
        el("div", { className: "field" }, [
          el("label", {}, "Wallpaper Theme"),
          el(
            "div",
            { className: "wallpaper-grid" },
            [
              ["void", "Void"],
              ["sea", "Sea"],
              ["land", "Land"],
              ["custom", "Custom"],
            ].map(([id, label]) =>
              el(
                "button",
                {
                  type: "button",
                  className: `wp-card${state.profile.wallpaper_theme === id ? " active" : ""}`,
                  onclick: () => {
                    applyThemeAndWallpaper(state.profile.theme, id);
                    saveProfilePrefs({ wallpaper_theme: id });
                    renderBody();
                  },
                },
                [
                  el("div", { className: `wp-swatch ${id}` }, id === "custom" ? "URL / #" : null),
                  el("span", { className: "wp-label" }, label),
                ]
              )
            )
          ),
        ])
      );
      body.appendChild(
        el("div", { className: "field" }, [
          el("label", {}, "Custom Wallpaper URL or Hex Color"),
          el("div", { style: "display:flex;gap:8px;" }, [
            customInput,
            el(
              "button",
              {
                type: "button",
                className: "btn-secondary",
                onclick: () => {
                  applyCustomWallpaper(customInput.value);
                  applyThemeAndWallpaper(state.profile.theme, "custom");
                  saveProfilePrefs({ wallpaper_theme: "custom" });
                  showToast("Custom wallpaper applied.");
                  renderBody();
                },
              },
              "Apply"
            ),
          ]),
        ])
      );
    } else if (current === "Advanced") {
      body.appendChild(
        el("div", { className: "settings-row" }, [
          el("div", {}, [
            el("strong", {}, "Account"),
            el("p", { className: "field-hint" }, state.session ? state.session.user.email : "Browsing signed out"),
          ]),
          state.session
            ? el(
                "button",
                {
                  type: "button",
                  className: "btn-secondary",
                  onclick: async () => {
                    await signOut();
                    closeModal();
                    showToast("Signed out.");
                    await loadItems({ reset: true });
                  },
                },
                "Sign out"
              )
            : el(
                "button",
                {
                  type: "button",
                  className: "btn-secondary",
                  onclick: () => {
                    closeModal();
                    openAuthModal();
                  },
                },
                "Sign in"
              ),
        ])
      );
      if (state.session) {
        body.appendChild(
          el("div", { className: "settings-row" }, [
            el("div", {}, [
              el("strong", {}, "Delete account & all data (GDPR Art. 17)"),
              el("p", { className: "field-hint" }, "Permanently erases your profile, saved items, muted sources, and authentication record."),
            ]),
            el(
              "button",
              {
                type: "button",
                className: "btn-danger",
                onclick: async () => {
                  if (!window.confirm("Permanently delete your Decife account and all personal data? This cannot be undone.")) {
                    return;
                  }
                  try {
                    await deleteAccount(state.session.access_token);
                    await signOut();
                    closeModal();
                    showToast("Your account and data have been permanently deleted.");
                    await loadItems({ reset: true });
                  } catch (err) {
                    showToast(`Deletion failed: ${err.message}`);
                  }
                },
              },
              "Delete"
            ),
          ])
        );
      }
      body.appendChild(
        el("p", { className: "field-hint", style: "margin-top:16px;" }, [
          "Analytics run strictly in cookieless mode (PostHog EU Frankfurt). ",
          el("a", { href: "/privacy", style: "text-decoration:underline;" }, "Privacy Policy"),
          " · ",
          el("a", { href: "/about", style: "text-decoration:underline;" }, "About Us"),
        ])
      );
    }
  }

  renderBody();
  openModal(
    el("div", {}, [
      el("div", { className: "modal-header" }, [
        el("h2", { className: "modal-title" }, "Settings"),
        el("button", { type: "button", className: "modal-close", "aria-label": "Close", onclick: closeModal }, "×"),
      ]),
      el("div", { className: "settings-tabs", role: "tablist" }, tabBtns),
      body,
    ]),
    { wide: true }
  );
}

/* ==================== MOBILE MORE SHEET ==================== */

function openMobileMoreSheet() {
  openModal(
    el("div", {}, [
      el("div", { className: "modal-header" }, [
        el("h2", { className: "modal-title" }, "More"),
        el("button", { type: "button", className: "modal-close", "aria-label": "Close", onclick: closeModal }, "×"),
      ]),
      el("div", { style: "display:flex;flex-direction:column;gap:8px;" }, [
        ...["OPPORTUNITY", "NEWS", "SAVED"].map((t) =>
          el(
            "button",
            {
              type: "button",
              className: "btn-secondary",
              style: "justify-content:flex-start;",
              onclick: () => {
                closeModal();
                switchTab(t);
              },
            },
            CATEGORY_LABELS[t]
          )
        ),
        el(
          "button",
          {
            type: "button",
            className: "btn-secondary",
            style: "justify-content:flex-start;",
            onclick: () => {
              closeModal();
              openSettingsModal("Customisations");
            },
          },
          "Settings & Themes"
        ),
      ]),
    ])
  );
}

/* ==================== MINI SURVEY (30-DAY CAP) ==================== */

function maybeShowSurvey() {
  if (!shouldShowSurvey() || !dom.surveyCard.hidden) return;
  markSurveyShown();
  let score = 0;
  const noteInput = el("input", { type: "text", className: "input", placeholder: "What source or category is missing?" });
  const scoreBtns = [1, 2, 3, 4, 5].map((n) => {
    const b = el("button", { type: "button", className: "survey-score-btn" }, String(n));
    b.addEventListener("click", () => {
      score = n;
      scoreBtns.forEach((sb, idx) => sb.classList.toggle("active", idx + 1 === score));
    });
    return b;
  });
  dom.surveyCard.innerHTML = "";
  dom.surveyCard.appendChild(
    el("div", {}, [
      el("div", { style: "display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;" }, [
        el("strong", {}, "Quick check-in"),
        el("button", { type: "button", className: "nudge-close", onclick: () => (dom.surveyCard.hidden = true) }, "×"),
      ]),
      el("p", { className: "field-hint" }, "How useful is Decife so far? (1–5)"),
      el("div", { className: "survey-scale" }, scoreBtns),
      noteInput,
      el(
        "button",
        {
          type: "button",
          className: "btn-primary",
          style: "width:100%;margin-top:10px;height:36px;",
          onclick: () => {
            track("survey_response", { score, feedback: noteInput.value.trim().slice(0, 300) });
            dom.surveyCard.hidden = true;
            showToast("Thank you for the feedback!");
          },
        },
        "Send"
      ),
    ])
  );
  dom.surveyCard.hidden = false;
}

/* ==================== NAVIGATION & EVENTS ==================== */

function switchTab(nextTab) {
  state.tab = nextTab;
  state.selectedCalendarDay = "";
  recordTabChange(nextTab);
  window.scrollTo({ top: 0, behavior: "smooth" });
  loadItems({ reset: true });
}

function wireEvents() {
  document.querySelectorAll("[data-tab]").forEach((btn) => {
    btn.addEventListener("click", () => switchTab(btn.dataset.tab));
  });

  document.getElementById("mob-MORE").addEventListener("click", openMobileMoreSheet);

  dom.brandHomeLink.addEventListener("click", (e) => {
    e.preventDefault();
    state.q = "";
    dom.searchInput.value = "";
    dom.searchClearBtn.hidden = true;
    switchTab("FOR_YOU");
  });

  dom.btnSavedView.addEventListener("click", () => switchTab("SAVED"));
  dom.btnSettingsOpen.addEventListener("click", () => openSettingsModal("Customisations"));
  dom.btnAuthOpen.addEventListener("click", () => {
    if (state.session) openSettingsModal("Advanced");
    else openAuthModal();
  });
  dom.btnHeroPersonalize.addEventListener("click", () => {
    if (state.session) openOnboardingModal();
    else openAuthModal("Personalize Decife to your area & interests.");
  });

  dom.searchForm.addEventListener("submit", (e) => {
    e.preventDefault();
    state.q = dom.searchInput.value.trim();
    dom.searchClearBtn.hidden = !state.q;
    track("search", { length: state.q.length });
    loadItems({ reset: true });
  });

  let searchTimer = null;
  dom.searchInput.addEventListener("input", () => {
    dom.searchClearBtn.hidden = !dom.searchInput.value;
    window.clearTimeout(searchTimer);
    searchTimer = window.setTimeout(() => {
      state.q = dom.searchInput.value.trim();
      loadItems({ reset: true });
    }, 320);
  });

  dom.searchClearBtn.addEventListener("click", () => {
    dom.searchInput.value = "";
    dom.searchClearBtn.hidden = true;
    state.q = "";
    loadItems({ reset: true });
  });

  dom.filterCity.addEventListener("change", () => {
    state.city = dom.filterCity.value;
    loadItems({ reset: true });
  });

  dom.filterFreeOnly.addEventListener("change", () => {
    state.freeOnly = dom.filterFreeOnly.checked;
    loadItems({ reset: true });
  });

  dom.layoutCardsBtn.addEventListener("click", () => {
    state.eventsLayout = "cards";
    dom.layoutCardsBtn.classList.add("active");
    dom.layoutCalendarBtn.classList.remove("active");
    loadItems({ reset: true });
  });

  dom.layoutCalendarBtn.addEventListener("click", () => {
    state.eventsLayout = "calendar";
    dom.layoutCalendarBtn.classList.add("active");
    dom.layoutCardsBtn.classList.remove("active");
    loadItems({ reset: true });
  });

  dom.btnLoadMore.addEventListener("click", () => loadItems({ reset: false }));

  dom.nudgeCta.addEventListener("click", () => {
    dom.nudgePill.hidden = true;
    openAuthModal("Personalize Decife to your area & interests (20 sec).");
  });
  dom.nudgeClose.addEventListener("click", () => {
    state.nudgeDismissed = true;
    dom.nudgePill.hidden = true;
  });

  // Gentle scroll nudge for anonymous visitors
  window.addEventListener(
    "scroll",
    () => {
      if (state.session || state.nudgeDismissed) return;
      if (window.scrollY > 900) dom.nudgePill.hidden = false;
    },
    { passive: true }
  );

  // Keyboard shortcuts
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !dom.modalBackdrop.hidden) {
      closeModal();
    } else if (e.key === "/" && document.activeElement.tagName !== "INPUT" && document.activeElement.tagName !== "TEXTAREA") {
      e.preventDefault();
      dom.searchInput.focus();
    }
  });

  window.addEventListener("beforeunload", flushTabTime);
}

/* ==================== BOOT ==================== */

async function boot() {
  initTelemetry();
  updateClockAndGreeting();
  window.setInterval(updateClockAndGreeting, 30000);
  loadWeather();
  wireEvents();

  onAuthChange(async (event, session) => {
    if (event === "SIGNED_IN" || event === "SIGNED_OUT" || event === "USER_UPDATED") {
      await hydrateUserSession(session);
      await loadItems({ reset: true });
    }
  });

  const initialSession = await getSession();
  await hydrateUserSession(initialSession);
  await Promise.all([refreshCategories(), loadItems({ reset: true })]);
  maybeShowSurvey();
}

boot();
