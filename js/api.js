// Decife Public Beta v0.1 — API Client (docs/API_CONTRACT.md)

import { CONFIG } from "./config.js";

const CLIENT_CACHE_TTL_MS = 120_000;
const CLIENT_CACHE_MAX = 80;
const _getCache = new Map();

export function clearApiCache() {
  _getCache.clear();
}

function _cacheKey(path, token) {
  const scope = token ? `auth:${String(token).slice(-12)}` : "anon";
  return `${scope}:${path}`;
}

async function apiFetch(path, options = {}) {
  const { token, headers = {}, cacheTtl = 0, ...rest } = options;
  const method = (rest.method || "GET").toUpperCase();
  const useCache = method === "GET" && cacheTtl > 0;
  const key = useCache ? _cacheKey(path, token) : "";

  if (useCache) {
    const hit = _getCache.get(key);
    if (hit && Date.now() - hit.ts < cacheTtl) {
      return hit.data;
    }
    if (hit) _getCache.delete(key);
  }

  const reqHeaders = { Accept: "application/json", ...headers };
  if (token) {
    reqHeaders.Authorization = `Bearer ${token}`;
  }
  const resp = await fetch(`${CONFIG.API_BASE}${path}`, {
    ...rest,
    headers: reqHeaders,
  });
  if (!resp.ok) {
    let detail = `HTTP ${resp.status}`;
    try {
      const data = await resp.json();
      if (data && data.detail) detail = String(data.detail);
    } catch {
      // ignore non-JSON error bodies
    }
    const err = new Error(detail);
    err.status = resp.status;
    throw err;
  }
  if (resp.status === 204) return null;
  const data = await resp.json();

  if (useCache) {
    if (_getCache.size >= CLIENT_CACHE_MAX) {
      const oldest = _getCache.keys().next().value;
      if (oldest !== undefined) _getCache.delete(oldest);
    }
    _getCache.set(key, { ts: Date.now(), data });
  }
  return data;
}

export function getHealth() {
  return apiFetch("/api/v1/health");
}

export function getCategories(token = null) {
  return apiFetch("/api/v1/categories", { token, cacheTtl: CLIENT_CACHE_TTL_MS });
}

export function getSuggestions(token = null) {
  return apiFetch("/api/v1/suggestions", { token, cacheTtl: CLIENT_CACHE_TTL_MS });
}

export function listItems(
  {
    category,
    categories,
    q,
    city,
    district,
    free_only,
    paid_only,
    is_remote,
    lang,
    tag,
    audience,
    include_niche,
    personalized,
    date_from,
    date_to,
    timeframe,
    ids,
    sort,
    collapse_series,
    limit = 24,
    offset = 0,
  } = {},
  token = null
) {
  const params = new URLSearchParams();
  if (category) params.set("category", category);
  if (Array.isArray(categories) && categories.length) {
    params.set("categories", categories.join(","));
  } else if (typeof categories === "string" && categories.trim()) {
    params.set("categories", categories.trim());
  }
  if (q && q.trim()) params.set("q", q.trim());
  if (city) params.set("city", city);
  if (district) params.set("district", district);
  if (free_only) params.set("free_only", "true");
  if (paid_only) params.set("paid_only", "true");
  if (is_remote) params.set("is_remote", "true");
  if (lang) params.set("lang", lang);
  if (tag) params.set("tag", tag);
  if (audience) params.set("audience", audience);
  if (include_niche === true) params.set("include_niche", "true");
  if (personalized === false) params.set("personalized", "false");
  if (date_from) params.set("date_from", date_from);
  if (date_to) params.set("date_to", date_to);
  if (timeframe) params.set("timeframe", timeframe);
  if (Array.isArray(ids) && ids.length) {
    params.set("ids", ids.join(","));
  } else if (typeof ids === "string" && ids.trim()) {
    params.set("ids", ids.trim());
  }
  if (sort) params.set("sort", sort);
  if (collapse_series === false) params.set("collapse_series", "false");
  params.set("limit", String(limit));
  params.set("offset", String(offset));
  return apiFetch(`/api/v1/items?${params.toString()}`, { token, cacheTtl: CLIENT_CACHE_TTL_MS });
}

export function getItem(id, token = null) {
  return apiFetch(`/api/v1/items/${encodeURIComponent(id)}`, { token, cacheTtl: CLIENT_CACHE_TTL_MS });
}

export function getIcsUrl(id) {
  return `${CONFIG.API_BASE}/api/v1/items/${encodeURIComponent(id)}.ics`;
}

export function sendSearchFeedback(queryText, resultCount = 0, note = "") {
  return apiFetch("/api/v1/search-feedback", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      query_text: String(queryText || "").slice(0, 200),
      result_count: Math.max(0, Number(resultCount) || 0),
      note: note ? String(note).slice(0, 500) : null,
    }),
  });
}

export function postFeed(payload = {}, token = null) {
  return apiFetch("/api/v1/feed", {
    method: "POST",
    token,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
}

export function getProfile(token) {
  return apiFetch("/api/v1/me/profile", { token });
}

export async function putProfile(token, payload) {
  const res = await apiFetch("/api/v1/me/profile", {
    method: "PUT",
    token,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  clearApiCache();
  return res;
}

export function getActions(token) {
  return apiFetch("/api/v1/me/actions", { token });
}

export async function postItemAction(token, itemId, action) {
  const res = await apiFetch(`/api/v1/items/${encodeURIComponent(itemId)}/actions`, {
    method: "POST",
    token,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action }),
  });
  clearApiCache();
  return res;
}

export function getMutedSources(token) {
  return apiFetch("/api/v1/me/muted-sources", { token });
}

export async function muteSource(token, muted_key) {
  const res = await apiFetch("/api/v1/me/muted-sources", {
    method: "POST",
    token,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ muted_key }),
  });
  clearApiCache();
  return res;
}

export async function unmuteSource(token, muted_key) {
  const res = await apiFetch(`/api/v1/me/muted-sources/${encodeURIComponent(muted_key)}`, {
    method: "DELETE",
    token,
  });
  clearApiCache();
  return res;
}

export async function reportBroken(token, itemId, reason = "") {
  const res = await apiFetch(`/api/v1/items/${encodeURIComponent(itemId)}/report-broken`, {
    method: "POST",
    token,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ reason: reason || null }),
  });
  clearApiCache();
  return res;
}

export async function deleteAccount(token) {
  const res = await apiFetch("/api/v1/me", { method: "DELETE", token });
  clearApiCache();
  return res;
}

export function verifyTurnstile(token) {
  return apiFetch("/api/v1/turnstile/verify", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ token }),
  });
}

const WEATHER_LABELS = {
  0: "Clear",
  1: "Mostly clear",
  2: "Partly cloudy",
  3: "Overcast",
  45: "Fog",
  48: "Rime fog",
  51: "Light drizzle",
  53: "Drizzle",
  55: "Heavy drizzle",
  61: "Light rain",
  63: "Rain",
  65: "Heavy rain",
  71: "Light snow",
  73: "Snow",
  75: "Heavy snow",
  77: "Snow grains",
  80: "Rain showers",
  81: "Rain showers",
  85: "Snow showers",
  95: "Thunderstorm",
};

export function resolveWeatherCity(cityOrArea) {
  const raw = String(cityOrArea || "").toLowerCase();
  if (raw.includes("otaniemi") || raw.includes("espoo")) return "Espoo";
  if (raw.includes("vantaa")) return "Vantaa";
  return "Helsinki";
}

export async function fetchWeather(cityOrArea = "Helsinki") {
  const city = resolveWeatherCity(cityOrArea);
  const coords = CONFIG.WEATHER_CITIES[city] || CONFIG.WEATHER_CITIES.Helsinki;
  const cacheKey = `decife_weather_${city.toLowerCase()}`;
  const now = Date.now();
  try {
    const raw = localStorage.getItem(cacheKey) || sessionStorage.getItem(cacheKey);
    const cached = JSON.parse(raw || "null");
    if (cached) {
      if (cached.backoff && now - cached.ts < 30 * 60 * 1000) {
        return null;
      }
      if (cached.data && now - cached.ts < 60 * 60 * 1000) {
        return cached.data;
      }
    }
  } catch {
    // ignore storage errors
  }
  try {
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${coords.lat}&longitude=${coords.lon}&current=temperature_2m,weather_code&timezone=Europe%2FHelsinki`;
    const resp = await fetch(url);
    if (!resp.ok) {
      try {
        localStorage.setItem(cacheKey, JSON.stringify({ ts: now, backoff: true }));
      } catch {
        // ignore storage errors
      }
      return null;
    }
    const json = await resp.json();
    const cur = json && json.current;
    if (!cur || typeof cur.temperature_2m !== "number") return null;
    const data = {
      city,
      temp: Math.round(cur.temperature_2m),
      label: WEATHER_LABELS[cur.weather_code] || "Current",
    };
    try {
      localStorage.setItem(cacheKey, JSON.stringify({ ts: now, data }));
    } catch {
      // ignore storage errors
    }
    return data;
  } catch {
    try {
      localStorage.setItem(cacheKey, JSON.stringify({ ts: now, backoff: true }));
    } catch {
      // ignore storage errors
    }
    return null;
  }
}

export const fetchHelsinkiWeather = () => fetchWeather("Helsinki");

function _pickUpcomingCalendarDate(item) {
  if (!item || item.category === "NEWS" || item.category === "DEAL") return null;
  let today = "";
  try {
    today = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Europe/Helsinki",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date());
  } catch {
    today = new Date().toISOString().slice(0, 10);
  }
  if (item.category === "EVENT") {
    if (Array.isArray(item.occurrences) && item.occurrences.length) {
      const future = item.occurrences
        .filter((o) => o && o.event_date && String(o.event_date).slice(0, 10) >= today)
        .sort((a, b) => `${a.event_date} ${a.event_time || "99:99"}`.localeCompare(`${b.event_date} ${b.event_time || "99:99"}`));
      if (future.length) return { date: String(future[0].event_date).slice(0, 10), time: future[0].event_time || null };
    }
    const evDate = String(item.event_date || "").slice(0, 10);
    if (/^\d{4}-\d{2}-\d{2}$/.test(evDate) && evDate >= today) {
      return { date: evDate, time: item.event_time || null };
    }
    return null;
  }
  const dl = String(item.deadline || item.event_date || "").slice(0, 10);
  if (/^\d{4}-\d{2}-\d{2}$/.test(dl) && dl >= today) {
    return { date: dl, time: null };
  }
  return null;
}

export function buildGoogleCalendarUrl(item) {
  const isJob = item.category === "JOB";
  const title = isJob ? `Deadline: ${item.title || "Role"}` : item.title || "Event";
  const detailsParts = [item.summary_en || item.summary || ""];
  if (item.organization) detailsParts.push(`Organizer: ${item.organization}`);
  if (item.action_link) detailsParts.push(`Source: ${item.action_link}`);
  const location = [item.location_venue, item.location_city].filter(Boolean).join(", ");

  const params = new URLSearchParams({
    action: "TEMPLATE",
    text: title,
    details: detailsParts.filter(Boolean).join("\n\n"),
  });
  if (location) params.set("location", location);

  const occ = _pickUpcomingCalendarDate(item);
  const dateStr = occ ? occ.date : "";
  const timeStr = occ ? occ.time : null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    const compact = dateStr.replace(/-/g, "");
    if (!isJob && timeStr && /^\d{1,2}:\d{2}/.test(timeStr)) {
      const [hh, mm] = timeStr.split(":").map((v) => v.padStart(2, "0"));
      const start = `${compact}T${hh}${mm}00`;
      const endHour = String((parseInt(hh, 10) + 2) % 24).padStart(2, "0");
      const endDate = parseInt(hh, 10) + 2 >= 24 ? new Date(`${dateStr}T12:00:00Z`) : null;
      let endCompact = compact;
      if (endDate) {
        endDate.setUTCDate(endDate.getUTCDate() + 1);
        endCompact = endDate.toISOString().slice(0, 10).replace(/-/g, "");
      }
      params.set("dates", `${start}/${endCompact}T${endHour}${mm}00`);
      params.set("ctz", "Europe/Helsinki");
    } else {
      const d = new Date(`${dateStr}T12:00:00Z`);
      d.setUTCDate(d.getUTCDate() + 1);
      const next = d.toISOString().slice(0, 10).replace(/-/g, "");
      params.set("dates", `${compact}/${next}`);
    }
  }
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}
