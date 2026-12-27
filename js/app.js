// Decife Public Beta v0.1 — Multi-View Shell Entrypoint

import { createModals } from "./core/modals.js?v=13";
import { VIEW_IDS, createStore } from "./core/state.js?v=13";
import { mountSwitcher } from "./core/switcher.js?v=13";
import { initTelemetry, track } from "./telemetry.js?v=13";

const VIEW_LOADERS = {
  flagship: () => import("./views/flagship.js?v=13"),
  current: () => import("./views/current.js?v=13"),
  google: () => import("./views/google.js?v=13"),
  mvp: () => import("./views/mvp.js?v=13"),
  broadsheet: () => import("./views/broadsheet.js?v=13"),
  radar: () => import("./views/radar.js?v=13"),
  pulse: () => import("./views/pulse.js?v=13"),
  nayttamo: () => import("./views/nayttamo.js?v=13"),
  menoo: () => import("./views/menoo.js?v=13"),
  duunio: () => import("./views/duunio.js?v=13"),
  alehaukka: () => import("./views/alehaukka.js?v=13"),
  tuore: () => import("./views/tuore.js?v=13"),
};

const store = createStore();
const modals = createModals(store);
store.setModalHooks({
  openAuth: modals.openAuthModal,
  showToast: modals.showToast,
  maybeShowSurvey: modals.maybeShowSurvey,
});

const rootEl = document.getElementById("view-root");
const viewSheet = document.getElementById("view-stylesheet");

let currentViewId = null;
let currentUnmount = null;
let mountSeq = 0;

function ensureViewCss(viewId) {
  const href = `/styles/views/${viewId}.css?v=13`;
  if (viewSheet && viewSheet.getAttribute("href") !== href) {
    viewSheet.setAttribute("href", href);
  }
  document.documentElement.setAttribute("data-view", viewId);
}

async function mountView(viewId) {
  const target = VIEW_IDS.includes(viewId) ? viewId : "flagship";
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
    track("view_switch", { view: target });
  } catch (err) {
    console.error("Failed to load view:", target, err);
    rootEl.textContent = `Could not load view "${target}".`;
  }
}

store.subscribe((_s, reason) => {
  if (reason === "view") {
    mountView(store.state.view);
  }
});

window.addEventListener("popstate", async () => {
  const match = window.location.pathname.match(/^\/item\/(\d+)\/?$/);
  if (match) {
    try {
      const it = await store.fetchSingleItem(Number(match[1]));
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
  mountSwitcher(store);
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
