// Decife — Unified Public Frontend Entrypoint (Standard + Mesh Mode)

import { createModals } from "./core/modals.js?v=17";
import { createStore } from "./core/state.js?v=17";
import { initTelemetry, track } from "./telemetry.js?v=17";

const VIEW_LOADERS = {
  decife: () => import("./views/decife.js?v=17"),
  nayttamo: () => import("./views/nayttamo.js?v=17"),
};

const store = createStore();
const modals = createModals(store);
store.setModalHooks({
  openAuth: modals.openAuthModal,
  openOnboarding: modals.openOnboardingModal,
  showToast: modals.showToast,
  maybeShowSurvey: modals.maybeShowSurvey,
});

const rootEl = document.getElementById("view-root");
const viewSheet = document.getElementById("view-stylesheet");

let currentViewId = null;
let currentUnmount = null;
let mountSeq = 0;

function ensureViewCss(viewId) {
  const href = `/styles/views/${viewId}.css?v=17`;
  if (viewSheet && viewSheet.getAttribute("href") !== href) {
    viewSheet.setAttribute("href", href);
  }
  document.documentElement.setAttribute("data-view", viewId);
}

async function mountView(viewId) {
  const target = viewId === "nayttamo" ? "nayttamo" : "decife";
  if (target === currentViewId) return;
  const seq = ++mountSeq;
  ensureViewCss(target);
  try {
    const mod = await VIEW_LOADERS[target]();
    if (seq !== mountSeq) return;
    if (typeof currentUnmount === "function") {
      try {
        currentUnmount();
      } catch (err) {
        console.error("view unmount error:", err);
      }
    }
    rootEl.innerHTML = "";
    currentViewId = target;
    currentUnmount = mod.mount(rootEl, store, modals) || null;
    track("mode_switch", { mode: target === "nayttamo" ? "mesh" : "standard" });
  } catch (err) {
    console.error("Failed to load view:", target, err);
    rootEl.textContent = "Could not load Decife. Please refresh.";
  }
}

store.subscribe((_s, reason) => {
  if (reason === "view") {
    mountView(store.state.view);
  }
});

window.addEventListener("popstate", async () => {
  if (store.consumeIgnorePopstate()) return;
  const next = store.syncFromUrl();
  if (next.deepLinkItemId) {
    try {
      const it = await store.fetchSingleItem(next.deepLinkItemId);
      modals.openItemDetail(it, { pushUrl: false });
    } catch {
      modals.showToast("Listing not found or expired.");
    }
  } else {
    modals.closeModal({ restoreUrl: false });
  }
});

(async function start() {
  initTelemetry();
  await mountView(store.state.view);
  await store.boot();
  if (store.state.deepLinkItemId) {
    try {
      const it = await store.fetchSingleItem(store.state.deepLinkItemId);
      modals.openItemDetail(it, { pushUrl: false });
    } catch {
      modals.showToast("That listing has expired or wasn't found.");
      store.restoreListUrl();
    }
  }
})();
