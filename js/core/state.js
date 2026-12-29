// Decife — Shared Reactive Store (Unified Platform + Mesh Mode)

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
} from "../api.js?v=18";
import { getSession, onAuthChange, popPendingAction, queuePendingAction } from "../auth.js?v=18";
import {
  recordCardActionForSurvey,
  recordTabChange,
  track,
} from "../telemetry.js?v=18";
import { CATEGORY_ORDER, helsinkiTodayIso } from "./format.js?v=18";

export const VIEW_IDS = ["decife", "nayttamo"];
export const DEFAULT_VIEW = "decife";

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
  theme: "light",
  wallpaper_theme: "void",
  onboarding_completed_at: null,
};

export function applyThemeAndWallpaper(theme, wallpaper) {
  const t = theme === "dark" ? "dark" : "light";
  const w = ["void", "sea", "land", "custom"].includes(wallpaper) ? wallpaper : "void";
  document.documentElement.setAttribute("data-theme", t);
  document.documentElement.setAttribute("data-wallpaper", w);
  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) metaTheme.setAttribute("content", t === "dark" ? "#111316" : "#f7f8fa");
  try {
    localStorage.setItem("decife_theme_v2", t);
    localStorage.setItem("decife_wallpaper", w);
  } catch {
    // ignore storage limits
  }
}

export function validateCustomWallpaper(rawValue) {
  const val = String(rawValue || "").trim();
  if (!val) return { ok: true, kind: "clear", value: "" };
  if (/^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/.test(val)) {
    return { ok: true, kind: "color", value: val };
  }
  if (val.startsWith("data:image/")) {
    return { ok: true, kind: "image", value: val };
  }
  try {
    const u = new URL(val);
    if (u.protocol === "https:" || u.protocol === "http:") {
      return { ok: true, kind: "image", value: u.href };
    }
  } catch {
    // invalid URL
  }
  return { ok: false, error: "Enter a valid #hex color (e.g. #e8f5e9) or an https:// image URL." };
}

export function applyCustomWallpaper(rawValue) {
  const check = validateCustomWallpaper(rawValue);
  if (!check.ok) return check;
  const root = document.documentElement;
  if (check.kind === "clear") {
    root.style.setProperty("--custom-wallpaper", "none");
    root.style.setProperty("--custom-bg-color", "transparent");
    try {
      localStorage.removeItem("decife_custom_wallpaper");
    } catch {
      // ignore
    }
    return check;
  }
  if (check.kind === "color") {
    root.style.setProperty("--custom-wallpaper", "none");
    root.style.setProperty("--custom-bg-color", check.value);
  } else {
    const safe = check.value.replace(/"/g, "%22");
    root.style.setProperty("--custom-wallpaper", `url("${safe}")`);
    root.style.setProperty("--custom-bg-color", "transparent");
  }
  try {
    localStorage.setItem("decife_custom_wallpaper", check.value);
  } catch {
    // ignore
  }
  return check;
}

function readRouteFromUrl() {
  const url = new URL(window.location.href);
  const sp = url.searchParams;
  const pathMatch = url.pathname.match(/^\/item\/(\d+)\/?$/);
  const itemQuery = sp.get("item");
  const deepLinkItemId = pathMatch
    ? Number(pathMatch[1])
    : itemQuery && /^\d+$/.test(itemQuery)
    ? Number(itemQuery)
    : null;

  const meshParam = sp.get("mesh");
  let meshMode = false;
  try {
    meshMode = meshParam === "1" || (meshParam !== "0" && localStorage.getItem("decife_mesh_mode") === "1");
  } catch {
    meshMode = meshParam === "1";
  }

  const tabRaw = (sp.get("tab") || "").toUpperCase();
  const validTabs = ["FOR_YOU", "ALL", "EVENT", "JOB", "OPPORTUNITY", "DEAL", "NEWS", "SAVED"];
  const tab = validTabs.includes(tabRaw) ? tabRaw : "FOR_YOU";

  return {
    meshMode,
    view: meshMode ? "nayttamo" : "decife",
    tab,
    q: (sp.get("q") || "").trim(),
    city: (sp.get("city") || "").trim(),
    district: (sp.get("district") || "").trim(),
    freeOnly: sp.get("free") === "1" || sp.get("free") === "true",
    paidOnly: sp.get("paid") === "1" || sp.get("paid") === "true",
    isRemote: sp.get("remote") === "1" || sp.get("remote") === "true",
    timeframe: (sp.get("timeframe") || "").trim(),
    tag: (sp.get("tag") || "").trim(),
    audience: (sp.get("audience") || "").trim(),
    includeNiche: sp.get("niche") === "1" || sp.get("niche") === "true",
    lang: (sp.get("lang") || "").trim(),
    sort: (sp.get("sort") || "").trim(),
    eventsLayout: sp.get("layout") === "calendar" ? "calendar" : "cards",
    deepLinkItemId,
  };
}

export function createStore() {
  const init = readRouteFromUrl();
  const listeners = new Set();
  let lastNonItemUrl =
    window.location.pathname.startsWith("/item/") || new URLSearchParams(window.location.search).has("item")
      ? "/"
      : window.location.pathname + window.location.search;
  let pushedItemHistory = false;
  let ignoreNextPopstate = false;
  let loadSeq = 0;

  let savedTheme = "light";
  let savedWallpaper = "void";
  try {
    savedTheme = localStorage.getItem("decife_theme_v2") || "light";
    savedWallpaper = localStorage.getItem("decife_wallpaper") || "void";
  } catch {
    // ignore
  }

  const state = {
    meshMode: init.meshMode,
    view: init.view,
    tab: init.tab,
    q: init.q,
    city: init.city,
    district: init.district,
    freeOnly: init.freeOnly,
    paidOnly: init.paidOnly,
    isRemote: init.isRemote,
    timeframe: init.timeframe,
    tag: init.tag,
    audience: init.audience,
    includeNiche: init.includeNiche,
    lang: init.lang,
    sort: init.sort,
    eventsLayout: init.eventsLayout,
    calendarMonth: helsinkiTodayIso().slice(0, 7),
    selectedCalendarDay: "",
    items: [],
    calendarItems: [],
    savedItems: [],
    total: 0,
    categoryCounts: {},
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
      theme: savedTheme === "dark" ? "dark" : "light",
      wallpaper_theme: savedWallpaper,
    },
    savedIds: new Set(),
    dismissedIds: new Set(),
    calendarAddedIds: new Set(),
    mutedSources: new Set(),
    deepLinkItemId: init.deepLinkItemId,
  };

  let modalHooks = {
    openAuth: () => {},
    openOnboarding: () => {},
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

  function buildListUrl() {
    const params = new URLSearchParams();
    if (state.meshMode) params.set("mesh", "1");
    if (state.tab && state.tab !== "FOR_YOU") params.set("tab", state.tab);
    if (state.q) params.set("q", state.q);
    if (state.city) params.set("city", state.city);
    if (state.district) params.set("district", state.district);
    if (state.freeOnly) params.set("free", "1");
    if (state.paidOnly) params.set("paid", "1");
    if (state.isRemote) params.set("remote", "1");
    if (state.timeframe) params.set("timeframe", state.timeframe);
    if (state.tag) params.set("tag", state.tag);
    if (state.audience) params.set("audience", state.audience);
    if (state.includeNiche) params.set("niche", "1");
    if (state.lang) params.set("lang", state.lang);
    if (state.sort) params.set("sort", state.sort);
    const qs = params.toString();
    return qs ? `/?${qs}` : "/";
  }

  function syncUrl({ replace = true } = {}) {
    if (window.location.pathname.startsWith("/item/") || new URLSearchParams(window.location.search).has("item")) {
      return;
    }
    const next = buildListUrl();
    lastNonItemUrl = next;
    try {
      if (replace) history.replaceState(null, "", next);
      else if (window.location.pathname + window.location.search !== next) {
        history.pushState(null, "", next);
      }
    } catch {
      // ignore history errors
    }
  }

  function pushItemUrl(itemId) {
    const sp = new URLSearchParams(window.location.search);
    if (!window.location.pathname.startsWith("/item/") && !sp.has("item")) {
      lastNonItemUrl = window.location.pathname + window.location.search;
    }
    try {
      history.pushState({ itemId }, "", `/?item=${itemId}`);
      pushedItemHistory = true;
    } catch {
      // ignore
    }
  }

  function restoreListUrl() {
    const sp = new URLSearchParams(window.location.search);
    const onItem = window.location.pathname.startsWith("/item/") || sp.has("item");
    if (!onItem) {
      pushedItemHistory = false;
      return;
    }
    if (pushedItemHistory) {
      pushedItemHistory = false;
      ignoreNextPopstate = true;
      try {
        history.back();
      } catch {
        ignoreNextPopstate = false;
      }
      return;
    }
    try {
      history.replaceState(null, "", lastNonItemUrl || "/");
    } catch {
      // ignore
    }
  }

  function consumeIgnorePopstate() {
    if (ignoreNextPopstate) {
      ignoreNextPopstate = false;
      return true;
    }
    pushedItemHistory = false;
    return false;
  }

  function syncFromUrl() {
    const next = readRouteFromUrl();
    const viewChanged = next.view !== state.view;
    state.meshMode = next.meshMode;
    state.view = next.view;
    state.tab = next.tab;
    state.q = next.q;
    state.city = next.city;
    state.district = next.district;
    state.freeOnly = next.freeOnly;
    state.paidOnly = next.paidOnly;
    state.isRemote = next.isRemote;
    state.timeframe = next.timeframe;
    state.tag = next.tag;
    state.audience = next.audience;
    state.includeNiche = next.includeNiche;
    state.lang = next.lang;
    state.sort = next.sort;
    state.deepLinkItemId = next.deepLinkItemId;
    if (!next.deepLinkItemId) {
      lastNonItemUrl = window.location.pathname + window.location.search;
    }
    if (viewChanged) emit("view");
    emit("route");
    loadItems({ reset: true });
    return next;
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
      let localTheme = "light";
      let localWp = "void";
      try {
        localTheme = localStorage.getItem("decife_theme_v2") || "light";
        localWp = localStorage.getItem("decife_wallpaper") || "void";
      } catch {}
      state.profile = {
        ...DEFAULT_PROFILE,
        theme: localTheme === "dark" ? "dark" : "light",
        wallpaper_theme: localWp,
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
        const localChoice = (() => {
          try {
            return localStorage.getItem("decife_theme_v2");
          } catch {
            return null;
          }
        })();
        const resolvedTheme = localChoice || prof.theme || "light";
        state.profile = { ...DEFAULT_PROFILE, ...prof, theme: resolvedTheme === "dark" ? "dark" : "light" };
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

    // Automatically guide newly signed-in users into 3-tap onboarding once per session
    if (!state.profile.onboarding_completed_at) {
      let alreadyPrompted = false;
      try {
        alreadyPrompted = sessionStorage.getItem("decife_onboard_prompted") === "1";
        if (!alreadyPrompted) sessionStorage.setItem("decife_onboard_prompted", "1");
      } catch {
        // ignore storage errors
      }
      if (!alreadyPrompted) {
        window.setTimeout(() => {
          if (state.session && !state.profile.onboarding_completed_at) {
            modalHooks.openOnboarding();
          }
        }, 350);
      }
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
      state.categoryCounts = {};
      state.error = "";
    }
    state.loading = true;
    emit("loading");

    const t = token();
    const limit = limitOverride || state.limit || 24;

    try {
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

      const hasFilters = Boolean(
        state.q ||
          state.city ||
          state.district ||
          state.freeOnly ||
          state.paidOnly ||
          state.isRemote ||
          state.timeframe ||
          state.tag ||
          state.audience ||
          state.includeNiche ||
          state.lang ||
          state.sort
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

      const queryParams = { limit, offset: state.offset };
      if (CATEGORY_ORDER.includes(state.tab)) queryParams.category = state.tab;
      if (state.q) queryParams.q = state.q;
      if (state.city) queryParams.city = state.city;
      if (state.district) queryParams.district = state.district;
      if (state.freeOnly) queryParams.free_only = true;
      if (state.paidOnly && !state.freeOnly) queryParams.paid_only = true;
      if (state.isRemote) queryParams.is_remote = true;
      if (state.timeframe) queryParams.timeframe = state.timeframe;
      if (state.tag) queryParams.tag = state.tag;
      if (state.audience) queryParams.audience = state.audience;
      if (state.includeNiche) queryParams.include_niche = true;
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
      state.categoryCounts = res.category_counts && typeof res.category_counts === "object" ? res.category_counts : {};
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

  async function toggleSave(item) {
    const t = token();
    if (!t) {
      queuePendingAction({ type: "save", itemId: item.id });
      track("auth_prompt", { reason: "save", item_id: item.id });
      modalHooks.openAuth("Sign in to bookmark items across devices.");
      return false;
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
      return true;
    } catch (err) {
      modalHooks.showToast(`Could not update bookmark: ${err.message}`);
      return false;
    }
  }

  async function dismissItem(item) {
    const t = token();
    if (!t) {
      queuePendingAction({ type: "dismiss", itemId: item.id });
      track("auth_prompt", { reason: "dismiss", item_id: item.id });
      modalHooks.openAuth("Sign in to hide items and tune your feed.");
      return false;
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
      return true;
    } catch (err) {
      modalHooks.showToast(`Could not hide item: ${err.message}`);
      return false;
    }
  }

  async function markCalendarAdd(item) {
    track("card_action", { action: "calendar_add", item_id: item.id, category: item.category });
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

  function markClickOut(item) {
    if (!item || !item.id) return;
    track("click_out", { category: item.category, item_id: item.id, source: item.source_slug });
    const t = token();
    if (t) {
      postItemAction(t, item.id, "click_out").catch(() => {});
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

  function setFilters(patch = {}, { reload = true, push = false, keepQuery = false } = {}) {
    const tabChanged = "tab" in patch && patch.tab !== state.tab;
    const cityChanged = "city" in patch && patch.city !== state.city;

    // Clear tab-specific filters when switching tabs so Event tags/free/search never leak
    if (tabChanged) {
      state.city = "";
      state.district = "";
      state.freeOnly = false;
      state.paidOnly = false;
      state.isRemote = false;
      state.timeframe = "";
      state.tag = "";
      state.audience = "";
      state.includeNiche = false;
      state.lang = "";
      state.sort = "";
      state.selectedCalendarDay = "";
      if (!keepQuery && !("q" in patch)) {
        state.q = "";
      }
      recordTabChange(patch.tab);
    }

    Object.assign(state, patch);
    syncUrl({ replace: !push });
    emit(tabChanged ? "tab" : "filters");
    if (cityChanged) refreshWeather(state.city || state.profile.location_area || "Helsinki");
    if (reload) loadItems({ reset: true });
  }

  function resetFilters() {
    state.q = "";
    state.city = "";
    state.district = "";
    state.freeOnly = false;
    state.paidOnly = false;
    state.isRemote = false;
    state.timeframe = "";
    state.tag = "";
    state.audience = "";
    state.includeNiche = false;
    state.lang = "";
    state.sort = "";
    syncUrl({ replace: false });
    emit("reset");
    loadItems({ reset: true });
  }

  function setMeshMode(enabled) {
    const next = Boolean(enabled);
    if (state.meshMode === next) return;
    state.meshMode = next;
    state.view = next ? "nayttamo" : "decife";
    try {
      localStorage.setItem("decife_mesh_mode", next ? "1" : "0");
    } catch {
      // ignore
    }
    syncUrl({ replace: false });
    emit("view");
  }

  function setView(viewId) {
    setMeshMode(viewId === "nayttamo");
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
    refreshMeta,
    refreshWeather,
    saveProfilePrefs,
    toggleSave,
    dismissItem,
    markCalendarAdd,
    markClickOut,
    muteItemSource,
    unmuteItemSource,
    reportItemBroken,
    fetchSingleItem,
    setFilters,
    resetFilters,
    setMeshMode,
    setView,
    syncUrl,
    syncFromUrl,
    pushItemUrl,
    restoreListUrl,
    consumeIgnorePopstate,
    async boot() {
      applyThemeAndWallpaper(state.profile.theme, state.profile.wallpaper_theme);
      state.session = await getSession();
      await Promise.all([hydrateUser(), refreshWeather(), refreshMeta()]);
      bindAuth();
      await loadItems({ reset: true });
    },
  };
}
