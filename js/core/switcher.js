// Decife Design Lab Switcher — shown on non-production preview hosts (or ?lab=1)
// Focuses on 2 core Decife views + 4 vertical spin-offs, with older experiments tucked in More ▾.

import { el } from "./format.js?v=13";
import { isLabHost } from "./state.js?v=13";

const CORE_VIEWS = [
  { id: "flagship", label: "Flagship ✦", desc: "Modern Nordic tech startup UI with colored logo system" },
  { id: "google", label: "Search First", desc: "Clean Google-style search & today highlights" },
  { id: "current", label: "Feed View", desc: "Refined MANIFEST feed grid & wallpapers" },
];

const LOGO_EDITIONS = [
  { id: "01-signal-lime", label: "01 Signal Lime" },
  { id: "02-manifest-green", label: "02 Manifest Green" },
  { id: "03-nordic-prism", label: "03 Nordic Prism" },
  { id: "04-quad-signal", label: "04 Quad Signal" },
  { id: "05-cobalt-cyan", label: "05 Cobalt Cyan" },
  { id: "06-aurora-nordic", label: "06 Aurora Nordic" },
  { id: "07-amber-spark", label: "07 Amber Spark" },
  { id: "08-magenta-pulse", label: "08 Magenta Pulse" },
  { id: "09-folded-ribbon", label: "09 Folded Ribbon" },
  { id: "10-monolith-dot", label: "10 Monolith Dot" },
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

function readLogoEdition() {
  try {
    const sp = new URLSearchParams(window.location.search);
    const q = sp.get("logo");
    if (q && LOGO_EDITIONS.some((l) => l.id === q)) return q;
    const saved = localStorage.getItem("decife_logo_edition");
    if (saved && LOGO_EDITIONS.some((l) => l.id === saved)) return saved;
  } catch {
    // ignore
  }
  return "01-signal-lime";
}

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

    const activeLogo = readLogoEdition();
    const logoSelect = el(
      "select",
      {
        className: "lab-more-select",
        "aria-label": "Flagship logo edition",
        title: "Switch colored SVG logo edition",
        onchange: (e) => {
          const edition = e.target.value;
          try {
            localStorage.setItem("decife_logo_edition", edition);
          } catch {
            // ignore
          }
          window.dispatchEvent(new CustomEvent("decife:logo-change", { detail: { edition } }));
        },
      },
      LOGO_EDITIONS.map((l) =>
        el("option", { value: l.id, selected: activeLogo === l.id }, `Logo: ${l.label}`)
      )
    );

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
        logoSelect,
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
