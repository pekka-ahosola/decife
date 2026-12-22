// Decife Design Lab Switcher — shown on non-production preview hosts (or ?lab=1)

import { el } from "./format.js";
import { isLabHost } from "./state.js";

const VIEWS = [
  { id: "current", label: "v0.1 Current", desc: "Refined MANIFEST grid & wallpapers" },
  { id: "google", label: "Search First", desc: "Google-style search & suggestions" },
  { id: "mvp", label: "Original MVP", desc: "Classic obsidian & lime prototype" },
  { id: "broadsheet", label: "Broadsheet", desc: "Warm Nordic editorial front page" },
  { id: "radar", label: "Split Radar", desc: "3-pane workspace with live preview" },
  { id: "pulse", label: "Now & Next", desc: "7-day agenda & mood pills" },
  { id: "nayttamo", label: "Näyttämö", desc: "Experimental timeline × potential map" },
];

const SPINOFF_VIEWS = [
  { id: "menoo", label: "Menoo · Events", desc: "Visual events calendar (Day / Week / Month)" },
  { id: "duunio", label: "Duunio · Jobs", desc: "Photo-free job list with Auto-Apply preview" },
  { id: "alehaukka", label: "Alehaukka · Deals", desc: "Deals & regular-price drop finder" },
  { id: "tuore", label: "Tuore · News", desc: "Deduplicated newest-first news wire" },
];

const ALL_VIEWS = [...VIEWS, ...SPINOFF_VIEWS];

export function mountSwitcher(store) {
  const existing = document.getElementById("design-lab-bar");
  if (existing) existing.remove();
  if (!isLabHost()) return;

  let collapsed = false;
  try {
    collapsed = localStorage.getItem("decife_lab_collapsed") === "1";
  } catch {
    // ignore
  }

  const bar = el("aside", {
    id: "design-lab-bar",
    className: `lab-bar${collapsed ? " is-collapsed" : ""}`,
    "aria-label": "UI Prototype Switcher",
  });

  function renderPill(v) {
    return el(
      "button",
      {
        type: "button",
        role: "tab",
        title: v.desc,
        "aria-selected": store.state.view === v.id ? "true" : "false",
        className: `lab-pill${store.state.view === v.id ? " active" : ""}`,
        onclick: () => store.setView(v.id),
      },
      v.label
    );
  }

  function render() {
    bar.innerHTML = "";
    bar.classList.toggle("is-collapsed", collapsed);
    if (collapsed) {
      bar.appendChild(
        el(
          "button",
          {
            type: "button",
            className: "lab-expand-btn",
            title: "Open UI switcher",
            onclick: () => {
              collapsed = false;
              try { localStorage.setItem("decife_lab_collapsed", "0"); } catch {}
              render();
            },
          },
          `UI: ${ALL_VIEWS.find((v) => v.id === store.state.view)?.label || store.state.view} ▾`
        )
      );
      return;
    }

    bar.appendChild(
      el("div", { className: "lab-bar-inner" }, [
        el("span", { className: "lab-badge" }, "Design Lab"),
        el("div", { className: "lab-pills", role: "tablist", "aria-label": "Frontend versions" }, VIEWS.map(renderPill)),
        el("span", { className: "lab-divider", "aria-hidden": "true" }),
        el("span", { className: "lab-badge lab-badge-spinoff" }, "Spin-offs"),
        el("div", { className: "lab-pills", role: "tablist", "aria-label": "Single-vertical spin-offs" }, SPINOFF_VIEWS.map(renderPill)),
        el(
          "button",
          {
            type: "button",
            className: "lab-collapse-btn",
            title: "Collapse switcher",
            "aria-label": "Collapse switcher",
            onclick: () => {
              collapsed = true;
              try { localStorage.setItem("decife_lab_collapsed", "1"); } catch {}
              render();
            },
          },
          "Hide"
        ),
      ])
    );
  }

  render();
  store.subscribe((_s, reason) => {
    if (reason === "view") render();
  });
  document.body.prepend(bar);
}
