// Decife Public Beta v0.1 — Supabase Auth + Google GIS/OAuth + Turnstile CAPTCHA + Pending Action Queue

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { CONFIG } from "./config.js";

const PENDING_KEY = "decife_pending_action";

export const supabase = createClient(CONFIG.SUPABASE_URL, CONFIG.SUPABASE_ANON_KEY, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
  },
});

export function canUseGis() {
  return (
    CONFIG.GIS_HOSTS.includes(window.location.hostname) &&
    Boolean(window.google && window.google.accounts && window.google.accounts.id)
  );
}

export async function getSession() {
  const { data } = await supabase.auth.getSession();
  return data ? data.session : null;
}

export function onAuthChange(cb) {
  return supabase.auth.onAuthStateChange((event, session) => {
    cb(event, session);
  });
}

export async function signInWithGoogleOAuth() {
  const { error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: {
      redirectTo: `${window.location.origin}/`,
    },
  });
  if (error) throw error;
}

export function renderGoogleGisButton(containerEl, onSuccess, onError) {
  if (!canUseGis()) return false;
  try {
    window.google.accounts.id.initialize({
      client_id: CONFIG.GOOGLE_OAUTH_CLIENT_ID,
      callback: async (response) => {
        try {
          if (!response || !response.credential) {
            throw new Error("Missing Google credential");
          }
          const { data, error } = await supabase.auth.signInWithIdToken({
            provider: "google",
            token: response.credential,
          });
          if (error) throw error;
          onSuccess(data.session);
        } catch (err) {
          onError(err);
        }
      },
    });
    containerEl.innerHTML = "";
    window.google.accounts.id.renderButton(containerEl, {
      theme: document.documentElement.getAttribute("data-theme") === "light" ? "outline" : "filled_black",
      size: "large",
      shape: "pill",
      text: "continue_with",
      width: Math.min(360, Math.max(240, containerEl.clientWidth || 320)),
    });
    return true;
  } catch {
    return false;
  }
}

export async function signInWithEmail(email, password, captchaToken = "") {
  const options = captchaToken ? { captchaToken } : undefined;
  const { data, error } = await supabase.auth.signInWithPassword({ email, password, options });
  if (error) throw error;
  return data.session;
}

export async function signUpWithEmail(email, password, captchaToken = "") {
  const options = {
    emailRedirectTo: `${window.location.origin}/`,
  };
  if (captchaToken) {
    options.captchaToken = captchaToken;
  }
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options,
  });
  if (error) throw error;
  return data;
}

export async function resetPasswordForEmail(email, captchaToken = "") {
  const options = {
    redirectTo: `${window.location.origin}/`,
  };
  if (captchaToken) {
    options.captchaToken = captchaToken;
  }
  const { error } = await supabase.auth.resetPasswordForEmail(email, options);
  if (error) throw error;
}

export async function signOut() {
  await supabase.auth.signOut();
}

export function queuePendingAction(actionObj) {
  try {
    sessionStorage.setItem(PENDING_KEY, JSON.stringify(actionObj));
  } catch {
    // ignore storage limits
  }
}

export function popPendingAction() {
  try {
    const raw = sessionStorage.getItem(PENDING_KEY);
    if (!raw) return null;
    sessionStorage.removeItem(PENDING_KEY);
    return JSON.parse(raw);
  } catch {
    return null;
  }
}
