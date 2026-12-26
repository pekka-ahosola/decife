// Decife Design Lab Switcher — shown on non-production preview hosts (or ?lab=1)
// Focuses on 2 core Decife views + 4 vertical spin-offs, with older experiments tucked in More ▾.

import { el } from "./format.js";
import { isLabHost } from "./state.js";

const CORE_VIEWS = [
  { id: "google", label: "Search First", desc: "Clean Google-style search & today highlights" },
  { id: "current", label: "Feed View", desc: "Refined MANIFEST feed grid & wallpapers" },
];

const SPINOFF_VIEWS = [
  { id: "menoo", label: "Menoo · Events", desc: "Visual events calendar (Day / Week / Month)" },
  { id: "duunio", label: "Duunio · Jobs", desc: "Calm photo-free job list" },
  { id: "alehaukka", label: "Alehaukka · Deals", desc: "Verified deals & price-drop finder" },
  { id: "tuore", label: "Tuore · News", desc: "Deduplicated newest-first news wire" },
];

const ARCHIVE_VIEWS = [
  { id: "mvp", label: "Original MVP", desc: "Classic obsidian & lime prototype" },
  { id: "broadsheet", label: "Broadsheet", desc: "Warm Nordic editorial front page" },
  { id: "radar", label: "Split Radar", desc: "3-pane workspace with live preview" },
  { id: "pulse", label: "Now & Next", desc: "7-day agenda & mood pills" },
  { id: "nayttamo", label: "Näyttämö", desc: "Experimental timeline × potential map" },
];

const ALL_VIEWS = [...CORE_VIEWS, ...SPINOFF_VIEWS, ...ARCHIVE_VIEWS];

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

    const isArchiveActive = ARCHIVE_VIEWS.some((v) => v.id === store.state.view);
    const moreSelect = el(
      "select",
      {
        className: `lab-more-select${isArchiveActive ? " active" : ""}`,
        "aria-label": "More experimental views",
        onchange: (e) => {
          const val = e.target.value;
          if (val) store.setView(val);
        },
      },
      [
        el("option", { value: "", selected: !isArchiveActive }, "More ▾"),
        ...ARCHIVE_VIEWS.map((v) =>
          el("option", { value: v.id, selected: store.state.view === v.id }, v.label)
        ),
      ]
    );

    bar.appendChild(
      el("div", { className: "lab-bar-inner" }, [
        el("span", { className: "lab-badge" }, "Decife"),
        el("div", { className: "lab-pills", role: "tablist", "aria-label": "Core Decife views" }, CORE_VIEWS.map(renderPill)),
        el("span", { className: "lab-divider", "aria-hidden": "true" }),
        el("span", { className: "lab-badge lab-badge-spinoff" }, "Spin-offs"),
        el("div", { className: "lab-pills", role: "tablist", "aria-label": "Single-vertical spin-offs" }, SPINOFF_VIEWS.map(renderPill)),
        el("span", { className: "lab-divider", "aria-hidden": "true" }),
        moreSelect,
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
