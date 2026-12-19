// Decife Public Beta v0.1 — API Client (docs/API_CONTRACT.md)

import { CONFIG } from "./config.js";

async function apiFetch(path, options = {}) {
  const { token, headers = {}, ...rest } = options;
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
  return resp.json();
}

export function getHealth() {
  return apiFetch("/api/v1/health");
}

export function getCategories() {
  return apiFetch("/api/v1/categories");
}

export function listItems({ category, q, city, free_only, limit = 24, offset = 0 } = {}) {
  const params = new URLSearchParams();
  if (category) params.set("category", category);
  if (q && q.trim()) params.set("q", q.trim());
  if (city) params.set("city", city);
  if (free_only) params.set("free_only", "true");
  params.set("limit", String(limit));
  params.set("offset", String(offset));
  return apiFetch(`/api/v1/items?${params.toString()}`);
}

export function getItem(id) {
  return apiFetch(`/api/v1/items/${encodeURIComponent(id)}`);
}

export function getIcsUrl(id) {
  return `${CONFIG.API_BASE}/api/v1/items/${encodeURIComponent(id)}.ics`;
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

export function putProfile(token, payload) {
  return apiFetch("/api/v1/me/profile", {
    method: "PUT",
    token,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
}

export function getActions(token) {
  return apiFetch("/api/v1/me/actions", { token });
}

export function postItemAction(token, itemId, action) {
  return apiFetch(`/api/v1/items/${encodeURIComponent(itemId)}/actions`, {
    method: "POST",
    token,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action }),
  });
}

export function getMutedSources(token) {
  return apiFetch("/api/v1/me/muted-sources", { token });
}

export function muteSource(token, muted_key) {
  return apiFetch("/api/v1/me/muted-sources", {
    method: "POST",
    token,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ muted_key }),
  });
}

export function unmuteSource(token, muted_key) {
  return apiFetch(`/api/v1/me/muted-sources/${encodeURIComponent(muted_key)}`, {
    method: "DELETE",
    token,
  });
}

export function reportBroken(token, itemId, reason = "") {
  return apiFetch(`/api/v1/items/${encodeURIComponent(itemId)}/report-broken`, {
    method: "POST",
    token,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ reason: reason || null }),
  });
}

export function deleteAccount(token) {
  return apiFetch("/api/v1/me", { method: "DELETE", token });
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

export async function fetchHelsinkiWeather() {
  const cacheKey = "decife_weather_hel";
  try {
    const cached = JSON.parse(sessionStorage.getItem(cacheKey) || "null");
    if (cached && Date.now() - cached.ts < 15 * 60 * 1000) {
      return cached.data;
    }
  } catch {
    // ignore storage errors
  }
  try {
    const resp = await fetch(CONFIG.WEATHER_URL);
    if (!resp.ok) return null;
    const json = await resp.json();
    const cur = json && json.current;
    if (!cur || typeof cur.temperature_2m !== "number") return null;
    const data = {
      temp: Math.round(cur.temperature_2m),
      label: WEATHER_LABELS[cur.weather_code] || "Helsinki",
    };
    try {
      sessionStorage.setItem(cacheKey, JSON.stringify({ ts: Date.now(), data }));
    } catch {
      // ignore storage errors
    }
    return data;
  } catch {
    return null;
  }
}

export function buildGoogleCalendarUrl(item) {
  const title = item.title || "Event";
  const detailsParts = [item.summary || ""];
  if (item.organization) detailsParts.push(`Organizer: ${item.organization}`);
  if (item.action_link) detailsParts.push(`Source: ${item.action_link}`);
  const location = [item.location_venue, item.location_city].filter(Boolean).join(", ");

  const params = new URLSearchParams({
    action: "TEMPLATE",
    text: title,
    details: detailsParts.filter(Boolean).join("\n\n"),
  });
  if (location) params.set("location", location);

  const dateStr = (item.event_date || item.deadline || "").slice(0, 10);
  if (/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    const compact = dateStr.replace(/-/g, "");
    if (item.event_time && /^\d{1,2}:\d{2}/.test(item.event_time)) {
      const [hh, mm] = item.event_time.split(":").map((v) => v.padStart(2, "0"));
      const start = `${compact}T${hh}${mm}00`;
      const endHour = String((parseInt(hh, 10) + 2) % 24).padStart(2, "0");
      const endDate =
        parseInt(hh, 10) + 2 >= 24
          ? new Date(`${dateStr}T12:00:00Z`)
          : null;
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
