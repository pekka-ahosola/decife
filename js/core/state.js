// Decife Public Beta v0.1 — Shared Reactive Store (used by all 6 Design Lab views)

import {
  clearApiCache,
  fetchWeather,
  getActions,
  getCategories,
  getItem,
  getMutedSources,
  getProfile,
  getSuggestions,
  listItems,
  muteSource,
  postFeed,
  postItemAction,
  putProfile,
  reportBroken,
  unmuteSource,
} from "../api.js?v=13";
import { getSession, onAuthChange, popPendingAction, queuePendingAction } from "../auth.js";
import {
  recordCardActionForSurvey,
  recordTabChange,
  track,
} from "../telemetry.js?v=13";
import { CATEGORY_ORDER, helsinkiTodayIso } from "./format.js?v=13";

export const VIEW_IDS = [
  "flagship",
  "current",
  "google",
  "mvp",
  "broadsheet",
  "radar",
  "pulse",
  "nayttamo",
  "menoo",
  "duunio",
  "alehaukka",
  "tuore",
];
export const DEFAULT_VIEW = "flagship";

export const DEFAULT_PROFILE = {
  display_name: null,
  interests: [],
  location_area: "Helsinki",
  age_bracket: null,
  gender: "prefer_not_to_say",
  bio_text: "",
  looking_for_text: "",
  goals_text: "",
  preferred_languages: ["en", "fi"],
  selected_categories: [...CATEGORY_ORDER],
  wants_personal_waitlist: false,
  theme: "dark",
  wallpaper_theme: "void",
  onboarding_completed_at: null,
};

export function isLabHost() {
  const host = (window.location.hostname || "").toLowerCase();
  if (host !== "decife.com" && host !== "www.decife.com") return true;
  const params = new URLSearchParams(window.location.search);
  return params.get("lab") === "1";
}

export function applyThemeAndWallpaper(theme, wallpaper) {
  const t = theme === "light" ? "light" : "dark";
  const w = ["void", "sea", "land", "custom"].includes(wallpaper) ? wallpaper : "void";
  document.documentElement.setAttribute("data-theme", t);
  document.documentElement.setAttribute("data-wallpaper", w);
  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) metaTheme.setAttribute("content", t === "light" ? "#f4f4f5" : "#1c1d20");
  try {
    localStorage.setItem("decife_theme", t);
    localStorage.setItem("decife_wallpaper", w);
  } catch {
    // ignore storage limits
  }
}

export function applyCustomWallpaper(rawValue) {
  const val = String(rawValue || "").trim();
  const root = document.documentElement;
  if (!val) {
    root.style.setProperty("--custom-wallpaper", "none");
    root.style.setProperty("--custom-bg-color", "transparent");
    try {
      localStorage.removeItem("decife_custom_wallpaper");
    } catch {
      // ignore
    }
    return;
  }
  if (/^#[0-9a-fA-F]{3,8}$/.test(val)) {
    root.style.setProperty("--custom-wallpaper", "none");
    root.style.setProperty("--custom-bg-color", val);
  } else if (val.startsWith("https://") || val.startsWith("http://") || val.startsWith("data:image/")) {
    const safe = val.replace(/"/g, "%22");
    root.style.setProperty("--custom-wallpaper", `url("${safe}")`);
    root.style.setProperty("--custom-bg-color", "transparent");
  } else {
    return;
  }
  try {
    localStorage.setItem("decife_custom_wallpaper", val);
  } catch {
    // ignore
  }
}

function readInitialRoute() {
  const url = new URL(window.location.href);
  const sp = url.searchParams;
  const pathMatch = url.pathname.match(/^\/item\/(\d+)\/?$/);
  let savedView = DEFAULT_VIEW;
  try {
    const stored = localStorage.getItem("decife_view");
    if (stored && VIEW_IDS.includes(stored)) savedView = stored;
  } catch {
    // ignore
  }
  const urlView = sp.get("v");
  const view = urlView && VIEW_IDS.includes(urlView) ? urlView : savedView;
  const tabRaw = (sp.get("tab") || "").toUpperCase();
  const validTabs = ["FOR_YOU", "ALL", "EVENT", "JOB", "OPPORTUNITY", "DEAL", "NEWS", "SAVED"];
  const tab = validTabs.includes(tabRaw) ? tabRaw : "FOR_YOU";
  return {
    view,
    tab,
    q: (sp.get("q") || "").trim(),
    city: (sp.get("city") || "").trim(),
    district: (sp.get("district") || "").trim(),
    freeOnly: sp.get("free") === "1" || sp.get("free") === "true",
    isRemote: sp.get("remote") === "1" || sp.get("remote") === "true",
    timeframe: (sp.get("timeframe") || "").trim(),
    tag: (sp.get("tag") || "").trim(),
    lang: (sp.get("lang") || "").trim(),
    sort: (sp.get("sort") || "").trim(),
    deepLinkItemId: pathMatch ? Number(pathMatch[1]) : null,
  };
}

export function createStore() {
  const init = readInitialRoute();
  const listeners = new Set();
  let lastNonItemUrl = window.location.pathname.startsWith("/item/") ? "/" : window.location.pathname + window.location.search;
  let loadSeq = 0;

  const state = {
    view: init.view,
    tab: init.tab,
    q: init.q,
    city: init.city,
    district: init.district,
    freeOnly: init.freeOnly,
    isRemote: init.isRemote,
    timeframe: init.timeframe,
    tag: init.tag,
    lang: init.lang,
    sort: init.sort,
    eventsLayout: "cards",
    calendarMonth: helsinkiTodayIso().slice(0, 7),
    selectedCalendarDay: "",
    items: [],
    calendarItems: [],
    savedItems: [],
    total: 0,
    limit: 24,
    offset: 0,
    loading: true,
    error: "",
    searchMode: "browse",
    parsedIntent: null,
    categories: {},
    suggestions: null,
    weather: null,
    session: null,
    profile: {
      ...DEFAULT_PROFILE,
      theme: localStorage.getItem("decife_theme") || "dark",
      wallpaper_theme: localStorage.getItem("decife_wallpaper") || "void",
    },
    savedIds: new Set(),
    dismissedIds: new Set(),
    calendarAddedIds: new Set(),
    mutedSources: new Set(),
    deepLinkItemId: init.deepLinkItemId,
  };

  let modalHooks = {
    openAuth: () => {},
    showToast: () => {},
    maybeShowSurvey: () => {},
  };

  function emit(reason = "change") {
    for (const fn of listeners) {
      try {
        fn(state, reason);
      } catch (err) {
        console.error("store listener error:", err);
      }
    }
  }

  function token() {
    return state.session ? state.session.access_token : null;
  }

  function syncUrl({ replace = true } = {}) {
    if (window.location.pathname.startsWith("/item/")) return;
    const params = new URLSearchParams();
    if (state.view && state.view !== DEFAULT_VIEW) params.set("v", state.view);
    if (state.tab && state.tab !== "FOR_YOU") params.set("tab", state.tab);
    if (state.q) params.set("q", state.q);
    if (state.city) params.set("city", state.city);
    if (state.district) params.set("district", state.district);
    if (state.freeOnly) params.set("free", "1");
    if (state.isRemote) params.set("remote", "1");
    if (state.timeframe) params.set("timeframe", state.timeframe);
    if (state.tag) params.set("tag", state.tag);
    if (state.lang) params.set("lang", state.lang);
    if (state.sort) params.set("sort", state.sort);
    const qs = params.toString();
    const next = qs ? `/?${qs}` : "/";
    lastNonItemUrl = next;
    try {
      if (replace) history.replaceState(null, "", next);
      else history.pushState(null, "", next);
    } catch {
      // ignore history errors
    }
  }

  function pushItemUrl(itemId) {
    if (!window.location.pathname.startsWith("/item/")) {
      lastNonItemUrl = window.location.pathname + window.location.search;
    }
    try {
      history.pushState({ itemId }, "", `/item/${itemId}`);
    } catch {
      // ignore
    }
  }

  function restoreListUrl() {
    if (window.location.pathname.startsWith("/item/")) {
      try {
        history.pushState(null, "", lastNonItemUrl || "/");
      } catch {
        // ignore
      }
    }
  }

  async function refreshMeta() {
    const t = token();
    try {
      const [cats, sugg] = await Promise.all([
        getCategories(t).catch(() => null),
        getSuggestions(t).catch(() => null),
      ]);
      if (Array.isArray(cats)) {
        const map = {};
        for (const c of cats) map[c.category] = c.count;
        state.categories = map;
      }
      if (sugg) state.suggestions = sugg;
    } catch {
      // non-fatal
    }
    emit("meta");
  }

  async function refreshWeather(cityOverride) {
    const city = cityOverride || state.city || state.profile.location_area || "Helsinki";
    const w = await fetchWeather(city);
    if (w) {
      state.weather = w;
      emit("weather");
    }
  }

  function syncActionState(actionState) {
    if (!actionState) return;
    state.savedIds = new Set(actionState.saved_ids || []);
    state.dismissedIds = new Set(actionState.dismissed_ids || []);
    state.calendarAddedIds = new Set(actionState.calendar_added_ids || []);
  }

  async function hydrateUser() {
    const t = token();
    if (!t) {
      state.profile = {
        ...DEFAULT_PROFILE,
        theme: localStorage.getItem("decife_theme") || "dark",
        wallpaper_theme: localStorage.getItem("decife_wallpaper") || "void",
      };
      state.savedIds = new Set();
      state.dismissedIds = new Set();
      state.calendarAddedIds = new Set();
      state.mutedSources = new Set();
      state.savedItems = [];
      emit("auth");
      return;
    }
    try {
      const [prof, acts, muted] = await Promise.all([
        getProfile(t).catch(() => null),
        getActions(t).catch(() => null),
        getMutedSources(t).catch(() => null),
      ]);
      if (prof) {
        state.profile = { ...DEFAULT_PROFILE, ...prof };
        applyThemeAndWallpaper(state.profile.theme, state.profile.wallpaper_theme);
      }
      if (acts) syncActionState(acts);
      if (muted) state.mutedSources = new Set(muted.muted_sources || []);
    } catch {
      // ignore hydration errors
    }
    emit("auth");
    await refreshWeather();
    await refreshMeta();

    const pending = popPendingAction();
    if (pending) {
      try {
        if (pending.type === "save") {
          const res = await postItemAction(t, pending.itemId, "save");
          syncActionState(res.state);
          modalHooks.showToast("Saved to your bookmarks.");
        } else if (pending.type === "dismiss") {
          const res = await postItemAction(t, pending.itemId, "dismiss");
          syncActionState(res.state);
          modalHooks.showToast("Hidden from your feed.");
        } else if (pending.type === "mute") {
          const res = await muteSource(t, pending.key);
          state.mutedSources = new Set(res.muted_sources || []);
          modalHooks.showToast(`Muted ${pending.label || pending.key}.`);
        } else if (pending.type === "report") {
          await reportBroken(t, pending.itemId, pending.reason || "Broken link");
          modalHooks.showToast("Reported broken link.");
        }
      } catch {
        // ignore replay errors
      }
      emit("actions");
    }
  }

  async function saveProfilePrefs(partial) {
    state.profile = { ...state.profile, ...partial };
    emit("profile");
    const t = token();
    if (t) {
      try {
        const saved = await putProfile(t, {
          display_name: state.profile.display_name || null,
          interests: state.profile.interests || [],
          location_area: state.profile.location_area || "Helsinki",
          age_bracket: state.profile.age_bracket || null,
          gender: state.profile.gender || "prefer_not_to_say",
          bio_text: state.profile.bio_text || "",
          looking_for_text: state.profile.looking_for_text || "",
          goals_text: state.profile.goals_text || "",
          preferred_languages: state.profile.preferred_languages || ["en", "fi"],
          selected_categories: state.profile.selected_categories || [...CATEGORY_ORDER],
          wants_personal_waitlist: Boolean(state.profile.wants_personal_waitlist),
          theme: state.profile.theme,
          wallpaper_theme: state.profile.wallpaper_theme,
          onboarding_completed: Boolean(state.profile.onboarding_completed_at || partial.onboarding_completed),
        });
        state.profile = { ...DEFAULT_PROFILE, ...saved };
        emit("profile");
      } catch {
        // local state remains applied
      }
    }
  }

  function filterVisible(items) {
    return items.filter(
      (it) =>
        !state.dismissedIds.has(it.id) &&
        !state.mutedSources.has(it.source_slug) &&
        !(it.organization && state.mutedSources.has(it.organization))
    );
  }

  async function loadItems({ reset = false, limitOverride = null } = {}) {
    const seq = ++loadSeq;
    if (reset) {
      state.offset = 0;
      state.items = [];
      state.error = "";
    }
    state.loading = true;
    emit("loading");

    const t = token();
    const limit = limitOverride || state.limit || 24;

    try {
      // SAVED view — fetch exact saved IDs from API (FE-3!)
      if (state.tab === "SAVED") {
        if (!t) {
          if (seq !== loadSeq) return;
          state.items = [];
          state.savedItems = [];
          state.total = 0;
          state.searchMode = "browse";
          state.parsedIntent = null;
          state.loading = false;
          emit("items");
          return;
        }
        const ids = [...state.savedIds];
        if (!ids.length) {
          if (seq !== loadSeq) return;
          state.items = [];
          state.savedItems = [];
          state.total = 0;
          state.loading = false;
          emit("items");
          return;
        }
        const collected = [];
        for (let i = 0; i < ids.length; i += 100) {
          const chunk = ids.slice(i, i + 100);
          const res = await listItems({ ids: chunk, limit: 200, collapse_series: false }, t);
          collected.push(...(res.items || []));
        }
        if (seq !== loadSeq) return;
        const filtered = state.q
          ? collected.filter((it) =>
              `${it.title} ${it.organization || ""} ${it.summary_en || it.summary || ""}`
                .toLowerCase()
                .includes(state.q.toLowerCase())
            )
          : collected;
        state.savedItems = collected;
        state.items = filtered;
        state.total = filtered.length;
        state.searchMode = state.q ? "exact" : "browse";
        state.parsedIntent = null;
        state.loading = false;
        emit("items");
        return;
      }

      // Personalized signed-in For You (when no search/filter active)
      const hasFilters = Boolean(
        state.q || state.city || state.district || state.freeOnly || state.isRemote || state.timeframe || state.tag || state.lang
      );
      if (state.tab === "FOR_YOU" && !hasFilters && t && state.profile.onboarding_completed_at && reset) {
        const feedRes = await postFeed(
          {
            saved_ids: [...state.savedIds].slice(0, 2000),
            dismissed_ids: [...state.dismissedIds].slice(0, 2000),
            muted_sources: [...state.mutedSources].slice(0, 500),
            max_recommended: 36,
          },
          t
        );
        if (seq !== loadSeq) return;
        state.items = filterVisible(feedRes.recommended || []);
        state.total = state.items.length;
        state.offset = state.items.length;
        state.searchMode = "browse";
        state.parsedIntent = null;
        state.loading = false;
        emit("items");
        return;
      }

      const queryParams = {
        limit,
        offset: state.offset,
      };
      if (CATEGORY_ORDER.includes(state.tab)) queryParams.category = state.tab;
      if (state.q) queryParams.q = state.q;
      if (state.city) queryParams.city = state.city;
      if (state.district) queryParams.district = state.district;
      if (state.freeOnly) queryParams.free_only = true;
      if (state.isRemote) queryParams.is_remote = true;
      if (state.timeframe) queryParams.timeframe = state.timeframe;
      if (state.tag) queryParams.tag = state.tag;
      if (state.lang) queryParams.lang = state.lang;
      if (state.sort) queryParams.sort = state.sort;

      const res = await listItems(queryParams, t);
      if (seq !== loadSeq) return;
      const incoming = res.items || [];
      if (reset) state.items = incoming;
      else {
        const seen = new Set(state.items.map((x) => x.id));
        for (const it of incoming) {
          if (!seen.has(it.id)) state.items.push(it);
        }
      }
      state.total = typeof res.total === "number" ? res.total : state.items.length;
      state.offset = state.offset + incoming.length;
      state.searchMode = res.search_mode || "browse";
      state.parsedIntent = res.parsed_intent || null;
    } catch (err) {
      if (seq !== loadSeq) return;
      state.error = err.message || "Could not load listings right now.";
    } finally {
      if (seq === loadSeq) {
        state.loading = false;
        emit("items");
      }
    }
  }

  async function loadCalendarMonth(monthYm) {
    const ym = monthYm || state.calendarMonth;
    state.calendarMonth = ym;
    const [y, m] = ym.split("-").map(Number);
    const first = `${ym}-01`;
    const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
    const last = `${ym}-${String(lastDay).padStart(2, "0")}`;
    try {
      const res = await listItems(
        {
          category: "EVENT",
          date_from: first,
          date_to: last,
          city: state.city || undefined,
          free_only: state.freeOnly || undefined,
          tag: state.tag || undefined,
          q: state.q || undefined,
          collapse_series: false,
          limit: 200,
          sort: "date",
        },
        token()
      );
      state.calendarItems = filterVisible(res.items || []);
      emit("calendar");
    } catch {
      state.calendarItems = [];
      emit("calendar");
    }
  }

  async function toggleSave(item) {
    const t = token();
    if (!t) {
      queuePendingAction({ type: "save", itemId: item.id });
      track("auth_prompt", { reason: "save", item_id: item.id });
      modalHooks.openAuth("Sign in to bookmark items across devices.");
      return;
    }
    const isSaved = state.savedIds.has(item.id);
    const nextAction = isSaved ? "unsave" : "save";
    try {
      const res = await postItemAction(t, item.id, nextAction);
      syncActionState(res.state);
      recordCardActionForSurvey(nextAction);
      emit("actions");
      if (state.tab === "SAVED") await loadItems({ reset: true });
      modalHooks.showToast(isSaved ? "Removed from Saved." : "Saved.", isSaved ? "Undo" : "", async () => {
        const rev = await postItemAction(t, item.id, "save");
        syncActionState(rev.state);
        emit("actions");
      });
      modalHooks.maybeShowSurvey();
    } catch (err) {
      modalHooks.showToast(`Could not update bookmark: ${err.message}`);
    }
  }

  async function dismissItem(item) {
    const t = token();
    if (!t) {
      queuePendingAction({ type: "dismiss", itemId: item.id });
      track("auth_prompt", { reason: "dismiss", item_id: item.id });
      modalHooks.openAuth("Sign in to hide items and tune your feed.");
      return;
    }
    try {
      const res = await postItemAction(t, item.id, "dismiss");
      syncActionState(res.state);
      recordCardActionForSurvey("dismiss");
      emit("actions");
      modalHooks.showToast("Hidden from your feed.", "Undo", async () => {
        const rev = await postItemAction(t, item.id, "restore");
        syncActionState(rev.state);
        emit("actions");
      });
      modalHooks.maybeShowSurvey();
    } catch (err) {
      modalHooks.showToast(`Could not hide item: ${err.message}`);
    }
  }

  async function markCalendarAdd(item) {
    track("card_action", { action: "calendar_add", item_id: item.id });
    const t = token();
    if (t) {
      try {
        const res = await postItemAction(t, item.id, "calendar_add");
        syncActionState(res.state);
        recordCardActionForSurvey("calendar_add");
        emit("actions");
      } catch {
        // non-fatal
      }
    }
  }

  async function muteItemSource(slug, label) {
    const t = token();
    if (!t) {
      queuePendingAction({ type: "mute", key: slug, label });
      track("auth_prompt", { reason: "mute" });
      modalHooks.openAuth("Sign in to mute sources from your feed.");
      return false;
    }
    try {
      const res = await muteSource(t, slug);
      state.mutedSources = new Set(res.muted_sources || []);
      emit("actions");
      modalHooks.showToast(`Muted ${label || slug}.`, "Undo", async () => {
        const rev = await unmuteSource(t, slug);
        state.mutedSources = new Set(rev.muted_sources || []);
        emit("actions");
      });
      return true;
    } catch (err) {
      modalHooks.showToast(`Could not mute source: ${err.message}`);
      return false;
    }
  }

  async function unmuteItemSource(key) {
    const t = token();
    if (!t) return;
    try {
      const res = await unmuteSource(t, key);
      state.mutedSources = new Set(res.muted_sources || []);
      emit("actions");
    } catch (err) {
      modalHooks.showToast(`Could not unmute: ${err.message}`);
    }
  }

  async function reportItemBroken(item) {
    const t = token();
    if (!t) {
      queuePendingAction({ type: "report", itemId: item.id, reason: "Broken link" });
      track("auth_prompt", { reason: "report_broken" });
      modalHooks.openAuth("Sign in to report broken links.");
      return false;
    }
    try {
      await reportBroken(t, item.id, "User reported broken link");
      modalHooks.showToast("Reported as broken. Thanks for helping keep Decife accurate.");
      return true;
    } catch (err) {
      modalHooks.showToast(err.status === 429 ? "Daily report limit reached. Try again tomorrow." : `Could not report: ${err.message}`);
      return false;
    }
  }

  async function fetchSingleItem(itemId) {
    return getItem(itemId, token());
  }

  function setFilters(patch = {}, { reload = true, push = false } = {}) {
    const cityChanged = "city" in patch && patch.city !== state.city;
    Object.assign(state, patch);
    if ("tab" in patch) {
      recordTabChange(state.tab);
      state.selectedCalendarDay = "";
    }
    syncUrl({ replace: !push });
    emit("filters");
    if (cityChanged) refreshWeather(state.city || state.profile.location_area || "Helsinki");
    if (reload) loadItems({ reset: true });
  }

  function resetFilters() {
    state.q = "";
    state.city = "";
    state.district = "";
    state.freeOnly = false;
    state.isRemote = false;
    state.timeframe = "";
    state.tag = "";
    state.lang = "";
    state.sort = "";
    syncUrl({ replace: false });
    emit("filters");
    loadItems({ reset: true });
  }

  function setView(viewId) {
    if (!VIEW_IDS.includes(viewId)) return;
    state.view = viewId;
    try {
      localStorage.setItem("decife_view", viewId);
    } catch {
      // ignore
    }
    syncUrl({ replace: false });
    emit("view");
  }

  function bindAuth() {
    onAuthChange(async (_event, session) => {
      const prevId = state.session?.user?.id || null;
      state.session = session || null;
      const nextId = state.session?.user?.id || null;
      if (prevId !== nextId) {
        clearApiCache();
        await hydrateUser();
        await loadItems({ reset: true });
      }
    });
  }

  return {
    state,
    token,
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    setModalHooks(hooks) {
      modalHooks = { ...modalHooks, ...hooks };
    },
    filterVisible,
    getVisibleItems() {
      return filterVisible(state.items);
    },
    loadItems,
    loadCalendarMonth,
    refreshMeta,
    refreshWeather,
    saveProfilePrefs,
    toggleSave,
    dismissItem,
    markCalendarAdd,
    muteItemSource,
    unmuteItemSource,
    reportItemBroken,
    fetchSingleItem,
    setFilters,
    resetFilters,
    setView,
    syncUrl,
    pushItemUrl,
    restoreListUrl,
    async boot() {
      applyThemeAndWallpaper(state.profile.theme, state.profile.wallpaper_theme);
      state.session = await getSession();
      await Promise.all([hydrateUser(), refreshWeather(), refreshMeta()]);
      bindAuth();
      await loadItems({ reset: true });
    },
  };
}
