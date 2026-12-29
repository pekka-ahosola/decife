// Decife Public Beta v0.1 — Cookieless PostHog EU Telemetry & Usage-Gated Mini-Survey

import { CONFIG } from "./config.js";

const SESSIONS_KEY = "decife_sessions_count";
const ACTIONS_KEY = "decife_actions_count";
const SURVEY_KEY = "decife_last_survey_at";
const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;

let activeTab = "FOR_YOU";
let tabEnteredAt = Date.now();
let posthogReady = false;

export function initTelemetry() {
  try {
    const s = parseInt(localStorage.getItem(SESSIONS_KEY) || "0", 10) + 1;
    localStorage.setItem(SESSIONS_KEY, String(s));
  } catch {
    // ignore storage errors
  }

  // Lightweight cookieless PostHog EU HTTP capture (no cookies, no localStorage IDs, Traficom compliant).
  posthogReady = Boolean(CONFIG.POSTHOG_KEY && CONFIG.POSTHOG_HOST);
  if (posthogReady) {
    track("page_view", { path: window.location.pathname });
  }

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") {
      flushTabTime();
    } else {
      tabEnteredAt = Date.now();
    }
  });
}

export function track(event, properties = {}) {
  if (!posthogReady) return;
  try {
    const deviceType = window.innerWidth <= 768 ? "mobile" : "desktop";
    const payload = {
      api_key: CONFIG.POSTHOG_KEY,
      event,
      properties: {
        $lib: "decife-web-cookieless",
        $process_person_profile: false,
        cookieless_mode: "always",
        origin: window.location.origin,
        device_type: deviceType,
        ...properties,
      },
      distinct_id: "$posthog_cookieless",
      timestamp: new Date().toISOString(),
    };
    const body = JSON.stringify(payload);
    const url = `${CONFIG.POSTHOG_HOST}/capture/`;
    if (navigator.sendBeacon) {
      navigator.sendBeacon(url, new Blob([body], { type: "application/json" }));
    } else {
      fetch(url, { method: "POST", body, headers: { "Content-Type": "application/json" }, keepalive: true }).catch(() => {});
    }
  } catch {
    // telemetry must never break UX
  }
}

export function flushTabTime() {
  const elapsedSec = Math.round((Date.now() - tabEnteredAt) / 1000);
  if (elapsedSec >= 2 && elapsedSec <= 3600) {
    track("time_spent_on_tab", { tab: activeTab, seconds: elapsedSec });
  }
  tabEnteredAt = Date.now();
}

export function recordTabChange(nextTab) {
  if (nextTab === activeTab) return;
  flushTabTime();
  activeTab = nextTab;
  tabEnteredAt = Date.now();
  track("tab_view", { tab: nextTab });
}

export function recordCardActionForSurvey(action) {
  track("card_action", { action });
  try {
    const n = parseInt(localStorage.getItem(ACTIONS_KEY) || "0", 10) + 1;
    localStorage.setItem(ACTIONS_KEY, String(n));
  } catch {
    // ignore
  }
}

export function shouldShowSurvey() {
  try {
    const last = parseInt(localStorage.getItem(SURVEY_KEY) || "0", 10);
    if (last && Date.now() - last < THIRTY_DAYS_MS) return false;
    const sessions = parseInt(localStorage.getItem(SESSIONS_KEY) || "0", 10);
    const actions = parseInt(localStorage.getItem(ACTIONS_KEY) || "0", 10);
    return sessions >= 2 || actions >= 3;
  } catch {
    return false;
  }
}

export function markSurveyShown() {
  try {
    localStorage.setItem(SURVEY_KEY, String(Date.now()));
  } catch {
    // ignore
  }
}
