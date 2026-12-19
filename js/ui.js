// Decife Public Beta v0.1 — XSS-safe DOM builders & views

import { buildGoogleCalendarUrl, getIcsUrl } from "./api.js";

export const CATEGORY_LABELS = {
  FOR_YOU: "For You",
  EVENT: "Events",
  JOB: "Jobs",
  OPPORTUNITY: "Opportunities",
  DEAL: "Deals",
  NEWS: "News",
  SAVED: "Saved",
};

const CAT_SINGULAR = {
  EVENT: "Event",
  JOB: "Job",
  OPPORTUNITY: "Opportunity",
  DEAL: "Deal",
  NEWS: "News",
};

const CAT_DOT_VAR = {
  EVENT: "var(--cat-event)",
  JOB: "var(--cat-job)",
  OPPORTUNITY: "var(--cat-opportunity)",
  DEAL: "var(--cat-deal)",
  NEWS: "var(--cat-news)",
};

export function safeUrl(url) {
  if (!url || typeof url !== "string") return "";
  try {
    const u = new URL(url);
    if (u.protocol === "https:" || u.protocol === "http:") return u.href;
  } catch {
    return "";
  }
  return "";
}

export function el(tag, attrs = {}, children = []) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k === "className") {
      node.className = v;
    } else if (k === "style" && typeof v === "string") {
      node.setAttribute("style", v);
    } else if (k.startsWith("on") && typeof v === "function") {
      node.addEventListener(k.slice(2).toLowerCase(), v);
    } else if (k === "dataset" && typeof v === "object") {
      for (const [dk, dv] of Object.entries(v)) {
        node.dataset[dk] = dv;
      }
    } else if (v === true) {
      node.setAttribute(k, "");
    } else {
      node.setAttribute(k, String(v));
    }
  }
  const list = Array.isArray(children) ? children : [children];
  for (const child of list) {
    if (child === null || child === undefined || child === false) continue;
    if (typeof child === "string" || typeof child === "number") {
      node.appendChild(document.createTextNode(String(child)));
    } else {
      node.appendChild(child);
    }
  }
  return node;
}

function svgIcon(paths, size = 16) {
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("width", String(size));
  svg.setAttribute("height", String(size));
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "1.9");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  svg.setAttribute("aria-hidden", "true");
  for (const spec of paths) {
    const p = document.createElementNS(ns, spec.tag || "path");
    for (const [ak, av] of Object.entries(spec)) {
      if (ak === "tag") continue;
      p.setAttribute(ak, String(av));
    }
    svg.appendChild(p);
  }
  return svg;
}

export function formatShortDate(isoDate, time) {
  if (!isoDate) return "";
  const clean = isoDate.slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(clean)) return isoDate;
  try {
    const d = new Date(`${clean}T12:00:00Z`);
    const label = new Intl.DateTimeFormat("en-GB", {
      weekday: "short",
      day: "numeric",
      month: "short",
      timeZone: "UTC",
    }).format(d);
    return time ? `${label} · ${time}` : label;
  } catch {
    return time ? `${clean} · ${time}` : clean;
  }
}

function initials(text) {
  const words = String(text || "D")
    .replace(/[^a-zA-Z0-9ÅÄÖåäö\s]/g, " ")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (!words.length) return "DE";
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return (words[0][0] + words[1][0]).toUpperCase();
}

function createMediaBlock(item, onOpenDetail) {
  const imgUrl = safeUrl(item.image_url);
  const priceLabel = item.is_free === true ? "Free" : item.price_or_salary || "";
  const dotColor = CAT_DOT_VAR[item.category] || "var(--text)";

  if (!imgUrl) {
    return el("div", { className: "card-media-fallback", onclick: () => onOpenDetail(item) }, [
      el("div", { className: "card-eyebrow" }, [
        el("span", { className: "cat-inline-tag" }, [
          el("span", { className: "tab-dot", style: `--dot: ${dotColor}` }),
          CAT_SINGULAR[item.category] || item.category,
        ]),
        priceLabel ? el("span", {}, `· ${priceLabel}`) : null,
      ]),
      el("div", { className: "fallback-monogram" }, initials(item.organization || item.title)),
      el("div", { className: "fallback-org" }, item.organization || item.source_attribution || ""),
    ]);
  }

  const wrap = el("div", { className: "card-media", onclick: () => onOpenDetail(item) });
  const blurImg = el("img", {
    className: "card-media-blur",
    src: imgUrl,
    alt: "",
    loading: "lazy",
    referrerpolicy: "no-referrer",
    "aria-hidden": "true",
  });
  const mainImg = el("img", {
    className: "card-media-img",
    src: imgUrl,
    alt: item.title || "Listing image",
    loading: "lazy",
    referrerpolicy: "no-referrer",
  });

  mainImg.addEventListener("load", () => {
    if (mainImg.naturalWidth && mainImg.naturalHeight) {
      const ratio = mainImg.naturalHeight / mainImg.naturalWidth;
      if (ratio > 0.85) {
        wrap.classList.add("is-poster");
      }
    }
  });

  mainImg.addEventListener("error", () => {
    const fallback = createMediaBlock({ ...item, image_url: null }, onOpenDetail);
    wrap.replaceWith(fallback);
  });

  blurImg.addEventListener("error", () => {
    blurImg.remove();
  });

  wrap.appendChild(blurImg);
  wrap.appendChild(mainImg);
  wrap.appendChild(
    el("span", { className: "card-media-badge" }, [
      el("span", { className: "tab-dot", style: `--dot: ${dotColor}` }),
      CAT_SINGULAR[item.category] || item.category,
    ])
  );
  if (priceLabel) {
    wrap.appendChild(el("span", { className: "card-media-price" }, priceLabel));
  }
  return wrap;
}

export function renderCard(item, ctx) {
  const isSaved = ctx.savedIds.has(item.id);
  const hasDate = Boolean(item.event_date || item.deadline);
  const dateText = item.event_date
    ? formatShortDate(item.event_date, item.event_time)
    : item.deadline
      ? `DL ${formatShortDate(item.deadline)}`
      : "";
  const locText = item.is_remote
    ? item.location_city && !/remote/i.test(item.location_city)
      ? `${item.location_city} · Remote`
      : "Remote"
    : item.location_venue && item.location_city
      ? `${item.location_venue}, ${item.location_city}`
      : item.location_city || item.location_venue || "";

  const openHref = safeUrl(item.action_link) || "#";

  const metaItems = [];
  if (dateText) {
    metaItems.push(
      el("span", { className: "meta-item" }, [
        svgIcon([{ tag: "rect", x: 3, y: 4, width: 18, height: 18, rx: 2 }, { d: "M16 2v4M8 2v4M3 10h18" }], 13),
        dateText,
      ])
    );
  }
  if (locText) {
    metaItems.push(
      el("span", { className: "meta-item" }, [
        svgIcon([{ d: "M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z" }, { tag: "circle", cx: 12, cy: 10, r: 3 }], 13),
        locText,
      ])
    );
  }

  const bookmarkIcon = svgIcon([{ d: "M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z" }], 15);
  if (isSaved) bookmarkIcon.setAttribute("fill", "currentColor");

  const sourceText = item.ai_enriched
    ? `AI summary · via ${item.source_attribution}`
    : `via ${item.source_attribution}`;

  const card = el("article", { className: "card", dataset: { itemId: String(item.id) } }, [
    createMediaBlock(item, ctx.onOpenDetail),
    el("div", { className: "card-body" }, [
      el("div", { className: "card-eyebrow" }, [
        item.organization ? el("span", {}, item.organization) : null,
        item.language ? el("span", {}, item.language.toUpperCase()) : null,
      ]),
      el("h3", { className: "card-title", onclick: () => ctx.onOpenDetail(item) }, item.title),
      el("p", { className: "card-summary" }, item.summary),
      metaItems.length ? el("div", { className: "card-meta-list" }, metaItems) : null,
      item.match_reasons && item.match_reasons.length
        ? el(
            "div",
            { className: "match-reasons" },
            item.match_reasons.slice(0, 3).map((r) => el("span", { className: "reason-pill" }, r))
          )
        : null,
    ]),
    el("div", { className: "card-footer" }, [
      el("div", { className: "card-source-row" }, [
        item.ai_enriched
          ? el("span", { className: "ai-badge", title: "EU AI Act Art. 50 disclosure — click Open for original source" }, sourceText)
          : el("span", {}, sourceText),
      ]),
      el("div", { className: "card-actions" }, [
        el("div", { className: "card-actions-left" }, [
          el(
            "button",
            {
              type: "button",
              className: `card-action-btn${isSaved ? " active" : ""}`,
              title: isSaved ? "Remove bookmark" : "Save item",
              "aria-label": isSaved ? "Remove bookmark" : "Save item",
              onclick: () => ctx.onToggleSave(item),
            },
            bookmarkIcon
          ),
          hasDate
            ? el(
                "a",
                {
                  className: "card-action-btn",
                  href: getIcsUrl(item.id),
                  title: "Download .ics calendar invite",
                  "aria-label": "Download calendar invite",
                  onclick: () => ctx.onCalendarAdd(item),
                },
                svgIcon(
                  [
                    { tag: "rect", x: 3, y: 4, width: 18, height: 18, rx: 2 },
                    { d: "M16 2v4M8 2v4M3 10h18M12 14v4M10 16h4" },
                  ],
                  15
                )
              )
            : null,
          el(
            "button",
            {
              type: "button",
              className: "card-action-btn",
              title: "Dismiss item",
              "aria-label": "Dismiss item",
              onclick: () => ctx.onDismiss(item),
            },
            svgIcon([{ d: "M18 6L6 18M6 6l12 12" }], 15)
          ),
          el(
            "button",
            {
              type: "button",
              className: "card-action-btn",
              title: "Details & more actions",
              "aria-label": "More options",
              onclick: () => ctx.onOpenDetail(item),
            },
            svgIcon(
              [
                { tag: "circle", cx: 12, cy: 12, r: 1 },
                { tag: "circle", cx: 19, cy: 12, r: 1 },
                { tag: "circle", cx: 5, cy: 12, r: 1 },
              ],
              15
            )
          ),
        ]),
        el(
          "a",
          {
            className: "card-open-link",
            href: openHref,
            target: "_blank",
            rel: "noopener noreferrer",
            onclick: () => ctx.onClickOut(item),
          },
          [
            "Open",
            svgIcon([{ d: "M7 17L17 7M7 7h10v10" }], 13),
          ]
        ),
      ]),
    ]),
  ]);
  return card;
}

export function renderCalendarView(items, ctx, selectedDate, onSelectDate) {
  const dated = items.filter((i) => i.event_date);
  if (!dated.length) {
    return el("div", { className: "empty-state" }, [
      el("h3", {}, "No scheduled events in this view"),
      el("p", {}, "Try clearing filters or switching back to Cards."),
    ]);
  }

  const byDay = new Map();
  for (const it of dated) {
    const key = it.event_date.slice(0, 10);
    if (!byDay.has(key)) byDay.set(key, []);
    byDay.get(key).push(it);
  }
  const days = Array.from(byDay.keys()).sort();

  const strip = el("div", { className: "calendar-strip" }, [
    el(
      "button",
      {
        type: "button",
        className: `cal-day-pill${!selectedDate ? " active" : ""}`,
        onclick: () => onSelectDate(""),
      },
      [
        el("span", { className: "cal-dow" }, "All"),
        el("span", { className: "cal-num" }, String(dated.length)),
        el("span", { className: "cal-cnt" }, "events"),
      ]
    ),
    ...days.slice(0, 18).map((dayKey) => {
      const d = new Date(`${dayKey}T12:00:00Z`);
      const dow = new Intl.DateTimeFormat("en-GB", { weekday: "short", timeZone: "UTC" }).format(d);
      const dayNum = dayKey.slice(8, 10);
      const cnt = byDay.get(dayKey).length;
      return el(
        "button",
        {
          type: "button",
          className: `cal-day-pill${selectedDate === dayKey ? " active" : ""}`,
          onclick: () => onSelectDate(selectedDate === dayKey ? "" : dayKey),
        },
        [
          el("span", { className: "cal-dow" }, dow),
          el("span", { className: "cal-num" }, dayNum),
          el("span", { className: "cal-cnt" }, `${cnt}`),
        ]
      );
    }),
  ]);

  const visibleDays = selectedDate ? [selectedDate].filter((k) => byDay.has(k)) : days;
  const groups = visibleDays.map((dayKey) => {
    const list = byDay
      .get(dayKey)
      .slice()
      .sort((a, b) => (a.event_time || "99:99").localeCompare(b.event_time || "99:99"));
    const niceDay = formatShortDate(dayKey);
    return el("div", { className: "calendar-day-group" }, [
      el("h3", { className: "calendar-group-heading" }, [
        niceDay,
        el("span", {}, `${list.length} ${list.length === 1 ? "event" : "events"}`),
      ]),
      ...list.map((it) => {
        const isSaved = ctx.savedIds.has(it.id);
        return el("div", { className: "calendar-row" }, [
          el("div", { className: "calendar-row-time" }, it.event_time || "All day"),
          el("div", {}, [
            el("h4", { className: "calendar-row-title", onclick: () => ctx.onOpenDetail(it) }, it.title),
            el(
              "div",
              { className: "calendar-row-meta" },
              [it.organization, it.location_venue || it.location_city, it.is_free ? "Free" : it.price_or_salary]
                .filter(Boolean)
                .join(" · ")
            ),
          ]),
          el("div", { className: "calendar-row-actions" }, [
            el(
              "button",
              {
                type: "button",
                className: `card-action-btn${isSaved ? " active" : ""}`,
                onclick: () => ctx.onToggleSave(it),
              },
              isSaved ? "Saved" : "Save"
            ),
            el(
              "a",
              {
                className: "card-open-link",
                href: getIcsUrl(it.id),
                onclick: () => ctx.onCalendarAdd(it),
              },
              ".ics"
            ),
          ]),
        ]);
      }),
    ]);
  });

  return el("div", { style: "display:flex;flex-direction:column;gap:16px;" }, [strip, ...groups]);
}

export function renderDetailModal(item, ctx, onClose) {
  const isSaved = ctx.savedIds.has(item.id);
  const imgUrl = safeUrl(item.image_url);
  const openHref = safeUrl(item.action_link) || "#";
  const gcalHref = buildGoogleCalendarUrl(item);
  const metaPairs = [
    ["Category", CAT_SINGULAR[item.category] || item.category],
    item.organization ? ["Organizer", item.organization] : null,
    item.event_date ? ["Date", formatShortDate(item.event_date, item.event_time)] : null,
    item.deadline ? ["Deadline", formatShortDate(item.deadline)] : null,
    item.location_venue || item.location_city
      ? ["Location", [item.location_venue, item.location_city].filter(Boolean).join(", ")]
      : null,
    item.is_free === true
      ? ["Cost", "Free"]
      : item.price_or_salary
        ? ["Price / Pay", item.price_or_salary]
        : null,
    ["Source", item.source_attribution],
  ].filter(Boolean);

  return el("div", {}, [
    el("div", { className: "modal-header" }, [
      el("div", {}, [
        item.ai_enriched
          ? el("span", { className: "ai-badge", style: "margin-bottom:10px;" }, `AI summary · Original source`)
          : null,
        el("h2", { className: "modal-title" }, item.title),
      ]),
      el("button", { type: "button", className: "modal-close", "aria-label": "Close", onclick: onClose }, "×"),
    ]),
    imgUrl
      ? el("div", { className: "modal-poster-wrap" }, [
          el("img", { src: imgUrl, alt: item.title, referrerpolicy: "no-referrer" }),
        ])
      : null,
    el("p", { className: "modal-body-text" }, item.summary),
    el(
      "div",
      { className: "modal-meta-grid" },
      metaPairs.map(([label, val]) =>
        el("div", {}, [el("span", { className: "modal-meta-label" }, label), el("strong", {}, val)])
      )
    ),
    item.tags && item.tags.length
      ? el(
          "div",
          { className: "tag-row" },
          item.tags.map((t) => el("span", { className: "tag-chip" }, t))
        )
      : null,
    el("div", { className: "modal-actions-row" }, [
      el("div", { className: "modal-actions-group" }, [
        el(
          "button",
          {
            type: "button",
            className: "btn-secondary",
            onclick: () => ctx.onToggleSave(item),
          },
          isSaved ? "Saved" : "Save"
        ),
        item.event_date || item.deadline
          ? el(
              "a",
              {
                className: "btn-secondary",
                href: gcalHref,
                target: "_blank",
                rel: "noopener noreferrer",
                onclick: () => ctx.onCalendarAdd(item),
              },
              "Google Cal"
            )
          : null,
        item.event_date || item.deadline
          ? el(
              "a",
              {
                className: "btn-secondary",
                href: getIcsUrl(item.id),
                onclick: () => ctx.onCalendarAdd(item),
              },
              ".ics"
            )
          : null,
        el(
          "button",
          {
            type: "button",
            className: "card-action-btn",
            onclick: () => ctx.onMuteSource(item.source_slug, item.source_attribution),
          },
          "Mute source"
        ),
        el(
          "button",
          {
            type: "button",
            className: "card-action-btn",
            onclick: () => ctx.onReportBroken(item),
          },
          "Report broken"
        ),
      ]),
      el(
        "a",
        {
          className: "btn-primary",
          href: openHref,
          target: "_blank",
          rel: "noopener noreferrer",
          onclick: () => ctx.onClickOut(item),
        },
        "Open original"
      ),
    ]),
  ]);
}
