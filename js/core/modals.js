// Decife — Shared Modals, Share Dialog, Action Popover, Settings & Toasts

import { buildGoogleCalendarUrl, deleteAccount, getIcsUrl } from "../api.js?v=18";
import {
  renderGoogleGisButton,
  resetPasswordForEmail,
  signInWithEmail,
  signInWithGoogleOAuth,
  signOut,
  signUpWithEmail,
} from "../auth.js?v=18";
import { CONFIG } from "../config.js";
import { markSurveyShown, shouldShowSurvey, track } from "../telemetry.js?v=18";
import {
  CATEGORY_LABELS,
  CATEGORY_ORDER,
  CAT_DOT_VAR,
  CAT_SINGULAR,
  ICONS,
  canAddToCalendar,
  el,
  formatDateRange,
  formatLocation,
  formatPrice,
  pickSummary,
  safeExternalUrl,
  svgIcon,
} from "./format.js?v=18";
import { applyCustomWallpaper, applyThemeAndWallpaper, validateCustomWallpaper } from "./state.js?v=18";

const FOCUSABLE_SEL = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function createModals(store) {
  const backdrop = document.getElementById("modal-backdrop");
  const dialog = document.getElementById("modal-dialog");
  const toastRegion = document.getElementById("toast-region");
  const surveyCard = document.getElementById("survey-card");

  let activePopover = null;
  let turnstileWidgetId = null;
  let turnstileToken = "";
  let lastFocusedEl = null;

  function closePopover() {
    if (activePopover) {
      activePopover.remove();
      activePopover = null;
    }
  }

  document.addEventListener("click", (e) => {
    if (activePopover && !activePopover.contains(e.target) && !e.target.closest("[data-popover-trigger]")) {
      closePopover();
    }
  });

  function showToast(message, actionLabel = "", onAction = null) {
    const toast = el("div", { className: "toast" }, [
      el("span", {}, message),
      actionLabel && onAction
        ? el(
            "button",
            {
              type: "button",
              className: "toast-btn",
              onclick: async () => {
                toast.remove();
                await onAction();
              },
            },
            actionLabel
          )
        : null,
    ]);
    toastRegion.appendChild(toast);
    window.setTimeout(() => toast.remove(), actionLabel ? 5500 : 3200);
  }

  function closeModal({ restoreUrl = true } = {}) {
    if (window.turnstile && turnstileWidgetId !== null) {
      try {
        window.turnstile.remove(turnstileWidgetId);
      } catch {
        // ignore
      }
      turnstileWidgetId = null;
      turnstileToken = "";
    }
    backdrop.hidden = true;
    dialog.innerHTML = "";
    dialog.classList.remove("wide");
    document.body.classList.remove("modal-open");
    if (restoreUrl) store.restoreListUrl();
    if (lastFocusedEl && typeof lastFocusedEl.focus === "function" && document.contains(lastFocusedEl)) {
      try {
        lastFocusedEl.focus();
      } catch {
        // ignore
      }
    }
    lastFocusedEl = null;
  }

  function openModal(node, { wide = false } = {}) {
    closePopover();
    if (backdrop.hidden && document.activeElement && document.activeElement !== document.body) {
      lastFocusedEl = document.activeElement;
    }
    if (window.turnstile && turnstileWidgetId !== null) {
      try {
        window.turnstile.remove(turnstileWidgetId);
      } catch {
        // ignore
      }
      turnstileWidgetId = null;
      turnstileToken = "";
    }
    dialog.innerHTML = "";
    dialog.classList.toggle("wide", wide);
    dialog.appendChild(node);
    backdrop.hidden = false;
    document.body.classList.add("modal-open");
    window.requestAnimationFrame(() => {
      if (!backdrop.hidden) dialog.focus();
    });
  }

  backdrop.addEventListener("click", (e) => {
    if (e.target === backdrop) closeModal();
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      if (activePopover) closePopover();
      else if (!backdrop.hidden) closeModal();
      return;
    }
    if (e.key === "Tab" && !backdrop.hidden) {
      const focusables = [...dialog.querySelectorAll(FOCUSABLE_SEL)].filter((n) => n.offsetParent !== null);
      if (!focusables.length) {
        e.preventDefault();
        dialog.focus();
        return;
      }
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (e.shiftKey) {
        if (document.activeElement === first || !dialog.contains(document.activeElement)) {
          e.preventDefault();
          last.focus();
        }
      } else if (document.activeElement === last || !dialog.contains(document.activeElement)) {
        e.preventDefault();
        first.focus();
      }
    }
  });

  function buildShareUrl(item) {
    return `${window.location.origin}/?item=${item.id}`;
  }

  async function writeClipboard(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      try {
        await navigator.clipboard.writeText(text);
        return true;
      } catch {
        // fallback below
      }
    }
    try {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.setAttribute("readonly", "");
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand("copy");
      ta.remove();
      return ok;
    } catch {
      return false;
    }
  }

  async function copyShareLink(item) {
    const shareUrl = buildShareUrl(item);
    const copied = await writeClipboard(shareUrl);
    showToast(copied ? "Link copied to clipboard." : shareUrl);
    track("share", { channel: "copy", item_id: item.id, category: item.category });
    return copied;
  }

  function openShareModal(item) {
    if (!item) return;
    const shareUrl = buildShareUrl(item);
    const shareTitle = String(item.title || "Decife listing").trim();
    const shareText = `${shareTitle}${item.organization ? ` — ${item.organization}` : ""} on Decife`;
    const encUrl = encodeURIComponent(shareUrl);
    const encText = encodeURIComponent(shareText);
    const encFull = encodeURIComponent(`${shareText}\n${shareUrl}`);

    const urlInp = el("input", {
      type: "text",
      className: "share-url-input",
      value: shareUrl,
      readonly: true,
      "aria-label": "Share link",
      onclick: (e) => e.currentTarget.select(),
    });
    const copyBtn = el(
      "button",
      {
        type: "button",
        className: "btn-primary",
        onclick: async () => {
          const ok = await writeClipboard(shareUrl);
          if (ok) {
            copyBtn.textContent = "Copied!";
            showToast("Share link copied.");
            window.setTimeout(() => {
              copyBtn.textContent = "Copy link";
            }, 1800);
          } else {
            urlInp.select();
            showToast("Press Ctrl+C / Cmd+C to copy.");
          }
          track("share", { channel: "copy", item_id: item.id, category: item.category });
        },
      },
      "Copy link"
    );

    const channels = [
      { label: "WhatsApp", href: `https://wa.me/?text=${encFull}`, ch: "whatsapp" },
      { label: "Telegram", href: `https://t.me/share/url?url=${encUrl}&text=${encText}`, ch: "telegram" },
      { label: "LinkedIn", href: `https://www.linkedin.com/sharing/share-offsite/?url=${encUrl}`, ch: "linkedin" },
      { label: "X / Twitter", href: `https://twitter.com/intent/tweet?text=${encText}&url=${encUrl}`, ch: "x" },
      { label: "Email", href: `mailto:?subject=${encodeURIComponent(shareTitle)}&body=${encFull}`, ch: "email" },
    ];

    const nativeShareBtn =
      typeof navigator.share === "function"
        ? el(
            "button",
            {
              type: "button",
              className: "share-channel-btn",
              onclick: async () => {
                try {
                  await navigator.share({ title: shareTitle, text: shareText, url: shareUrl });
                  track("share", { channel: "native", item_id: item.id, category: item.category });
                } catch {
                  // user cancelled native sheet
                }
              },
            },
            [svgIcon(ICONS.share, 15), "System share"]
          )
        : null;

    const node = el("div", {}, [
      el("div", { className: "modal-header" }, [
        el("h2", { className: "modal-title" }, "Share"),
        el("button", { type: "button", className: "modal-close", "aria-label": "Close", onclick: () => closeModal({ restoreUrl: false }) }, "×"),
      ]),
      el("p", { className: "share-modal-item" }, shareTitle),
      el("div", { className: "share-url-row" }, [urlInp, copyBtn]),
      el("div", { className: "share-grid" }, [
        nativeShareBtn,
        ...channels.map((c) =>
          el(
            "a",
            {
              href: c.href,
              target: c.ch === "email" ? undefined : "_blank",
              rel: c.ch === "email" ? undefined : "noopener noreferrer",
              className: "share-channel-btn",
              onclick: () => track("share", { channel: c.ch, item_id: item.id, category: item.category }),
            },
            c.label
          )
        ),
      ]),
    ]);

    openModal(node);
  }

  function shareItem(item) {
    openShareModal(item);
  }

  /* ==================== ITEM DETAIL MODAL ==================== */
  function openItemDetail(item, { pushUrl = true } = {}) {
    if (!item) return;
    if (pushUrl) store.pushItemUrl(item.id);
    track("item_open", { item_id: item.id, category: item.category, source: item.source_slug });
    const isSaved = store.state.savedIds.has(item.id);
    const extUrl = safeExternalUrl(item.action_link);
    const imgUrl = safeExternalUrl(item.image_url);
    const dotColor = CAT_DOT_VAR[item.category] || "var(--text)";
    const dateText = formatDateRange(item);
    const priceText = formatPrice(item);
    const locText = formatLocation(item);
    const summaryText = pickSummary(item, store.state.profile.preferred_languages);
    const showCalendar = canAddToCalendar(item);
    const isJob = item.category === "JOB";
    const isDeal = item.category === "DEAL";

    const saveBtn = el(
      "button",
      {
        type: "button",
        className: `btn-secondary${isSaved ? " is-saved" : ""}`,
        onclick: async () => {
          await store.toggleSave(item);
          const nowSaved = store.state.savedIds.has(item.id);
          saveBtn.classList.toggle("is-saved", nowSaved);
          saveBtn.textContent = nowSaved ? "Saved" : "Save";
        },
      },
      isSaved ? "Saved" : "Save"
    );

    const occurrencesBlock =
      Array.isArray(item.occurrences) && item.occurrences.length > 1
        ? el("div", { className: "detail-occurrences" }, [
            el("h3", { className: "detail-subhead" }, `Also happening on (${item.occurrences.length} dates)`),
            el(
              "ul",
              { className: "occurrences-list" },
              item.occurrences.slice(0, 8).map((occ) => {
                const occUrl = safeExternalUrl(occ.action_link || item.action_link);
                return el("li", {}, [
                  el("span", {}, `${occ.event_date || ""}${occ.event_time ? ` · ${occ.event_time}` : ""}`),
                  occUrl
                    ? el(
                        "a",
                        { href: occUrl, target: "_blank", rel: "noopener noreferrer" },
                        "Details"
                      )
                    : null,
                ]);
              })
            ),
          ])
        : null;

    const node = el("div", { className: "detail-modal" }, [
      el("div", { className: "modal-header" }, [
        el("div", { className: "detail-badges" }, [
          el("span", { className: "cat-pill" }, [
            el("span", { className: "tab-dot", style: `--dot: ${dotColor}` }),
            CAT_SINGULAR[item.category] || item.category,
          ]),
          item.is_k18 ? el("span", { className: "k18-pill" }, "18+") : null,
          item.ai_enriched
            ? el(
                "span",
                {
                  className: "ai-pill",
                  title: "Summary and tags assisted by AI (EU AI Act Art. 50). Always check the original link.",
                },
                "AI summary"
              )
            : null,
          item.language ? el("span", { className: "meta-pill" }, item.language.toUpperCase()) : null,
        ]),
        el("button", { type: "button", className: "modal-close", "aria-label": "Close", onclick: () => closeModal() }, "×"),
      ]),

      imgUrl && !isJob
        ? el("div", { className: "detail-image-wrap" }, [
            el("img", {
              src: imgUrl,
              alt: item.title || "",
              className: `detail-image${isDeal ? " is-contain" : ""}`,
              referrerpolicy: "no-referrer",
            }),
          ])
        : null,

      el("h2", { className: "detail-title" }, item.title),
      item.organization ? el("p", { className: "detail-org" }, item.organization) : null,

      el("div", { className: "detail-facts" }, [
        dateText ? el("span", { className: "fact-chip" }, dateText) : null,
        locText ? el("span", { className: "fact-chip" }, locText) : null,
        priceText ? el("span", { className: "fact-chip" }, priceText) : null,
      ]),

      summaryText ? el("p", { className: "detail-summary" }, summaryText) : null,
      occurrencesBlock,

      item.tags && item.tags.length
        ? el(
            "div",
            { className: "detail-tags" },
            item.tags.slice(0, 8).map((t) => el("span", { className: "tag-chip" }, t.replace(/-/g, " ")))
          )
        : null,

      el("div", { className: "detail-primary-actions" }, [
        extUrl
          ? el(
              "a",
              {
                href: extUrl,
                target: "_blank",
                rel: "noopener noreferrer",
                className: "btn-primary",
                onclick: () => store.markClickOut(item),
              },
              [isJob ? "View role" : isDeal ? "Grab deal" : "Open original", svgIcon(ICONS.external, 15)]
            )
          : null,
        saveBtn,
        showCalendar
          ? el(
              "a",
              {
                href: getIcsUrl(item.id),
                download: `decife-item-${item.id}.ics`,
                className: "btn-secondary",
                onclick: () => store.markCalendarAdd(item),
              },
              [svgIcon(ICONS.calendar, 15), ".ics"]
            )
          : null,
        showCalendar
          ? el(
              "a",
              {
                href: buildGoogleCalendarUrl(item),
                target: "_blank",
                rel: "noopener noreferrer",
                className: "btn-secondary",
                onclick: () => store.markCalendarAdd(item),
              },
              "Google Calendar"
            )
          : null,
        el(
          "button",
          {
            type: "button",
            className: "btn-secondary",
            onclick: () => openShareModal(item),
          },
          [svgIcon(ICONS.share, 15), "Share"]
        ),
      ]),

      el("div", { className: "detail-footer-meta" }, [
        el(
          "p",
          { className: "detail-attribution" },
          `Source: ${item.source_attribution || item.source_slug}${item.image_attribution ? ` · Photo: ${item.image_attribution}` : ""}`
        ),
        el("div", { className: "detail-secondary-actions" }, [
          el(
            "button",
            {
              type: "button",
              className: "text-action-btn",
              onclick: async () => {
                const ok = await store.dismissItem(item);
                if (ok) closeModal();
              },
            },
            "Not interested"
          ),
          el(
            "button",
            {
              type: "button",
              className: "text-action-btn",
              onclick: async () => {
                const ok = await store.muteItemSource(item.source_slug, item.source_attribution);
                if (ok) closeModal();
              },
            },
            "Mute source"
          ),
          el(
            "button",
            {
              type: "button",
              className: "text-action-btn",
              onclick: async () => {
                const ok = await store.reportItemBroken(item);
                if (ok) closeModal();
              },
            },
            "Report broken"
          ),
        ]),
      ]),
    ]);

    openModal(node, { wide: true });
  }

  /* ==================== ACTION MENU POPOVER (⋯, FE-5) ==================== */
  function openCardMenu(anchorBtn, item) {
    if (activePopover && activePopover.dataset.itemId === String(item.id)) {
      closePopover();
      return;
    }
    closePopover();
    const isSaved = store.state.savedIds.has(item.id);
    const items = [
      {
        label: isSaved ? "Remove bookmark" : "Save bookmark",
        icon: ICONS.bookmark,
        onClick: () => store.toggleSave(item),
      },
      canAddToCalendar(item)
        ? {
            label: "Add to calendar (.ics)",
            icon: ICONS.calendar,
            href: getIcsUrl(item.id),
            download: `decife-item-${item.id}.ics`,
            onClick: () => store.markCalendarAdd(item),
          }
        : null,
      {
        label: "Share",
        icon: ICONS.share,
        onClick: () => openShareModal(item),
      },
      {
        label: "Not interested",
        icon: ICONS.eyeOff,
        onClick: () => store.dismissItem(item),
      },
      {
        label: "Mute this source",
        icon: ICONS.close,
        onClick: () => store.muteItemSource(item.source_slug, item.source_attribution),
      },
      {
        label: "Report broken link",
        icon: ICONS.flag,
        onClick: () => store.reportItemBroken(item),
      },
    ].filter(Boolean);

    const menu = el(
      "div",
      { className: "action-popover", role: "menu", dataset: { itemId: String(item.id) } },
      items.map((opt) => {
        if (opt.href) {
          return el(
            "a",
            {
              className: "popover-item",
              role: "menuitem",
              href: opt.href,
              download: opt.download || undefined,
              onclick: () => {
                opt.onClick();
                closePopover();
              },
            },
            [svgIcon(opt.icon, 14), el("span", {}, opt.label)]
          );
        }
        return el(
          "button",
          {
            type: "button",
            className: "popover-item",
            role: "menuitem",
            onclick: () => {
              closePopover();
              opt.onClick();
            },
          },
          [svgIcon(opt.icon, 14), el("span", {}, opt.label)]
        );
      })
    );

    document.body.appendChild(menu);
    const rect = anchorBtn.getBoundingClientRect();
    const mw = menu.offsetWidth || 210;
    const mh = menu.offsetHeight || 220;
    const left = Math.max(8, Math.min(window.innerWidth - mw - 8, rect.right - mw));
    const top = rect.bottom + mh + 8 > window.innerHeight ? Math.max(8, rect.top - mh - 6) : rect.bottom + 6;
    menu.style.left = `${left}px`;
    menu.style.top = `${top}px`;
    activePopover = menu;
  }

  /* ==================== AUTH MODAL (SEC-2: Turnstile on sign-in AND sign-up!) ==================== */
  function openAuthModal(subtitle = "Sign in to save items, unlock 18+ events, and personalize your feed.") {
    let mode = "signin";
    const msgEl = el("p", { className: "auth-error", hidden: true });
    const okEl = el("p", { className: "auth-success", hidden: true });
    const googleSlot = el("div", { className: "gis-container" });
    const turnstileSlot = el("div", { className: "turnstile-slot" });
    const emailInput = el("input", {
      type: "email",
      className: "input",
      required: true,
      autocomplete: "email",
      placeholder: "you@example.com",
    });
    const passInput = el("input", {
      type: "password",
      className: "input",
      required: true,
      minlength: 6,
      autocomplete: "current-password",
      placeholder: "At least 6 characters",
    });
    const submitBtn = el("button", { type: "submit", className: "btn-primary", style: "width:100%;" }, "Sign in");

    const setErr = (txt) => {
      okEl.hidden = true;
      msgEl.textContent = txt || "";
      msgEl.hidden = !txt;
    };
    const setOk = (txt) => {
      msgEl.hidden = true;
      okEl.textContent = txt || "";
      okEl.hidden = !txt;
    };

    const tabSignIn = el("button", { type: "button", className: "choice-chip selected" }, "Sign in");
    const tabSignUp = el("button", { type: "button", className: "choice-chip" }, "Create account");

    function renderTurnstile() {
      if (!window.turnstile || !CONFIG.TURNSTILE_SITE_KEY) return;
      if (turnstileWidgetId !== null) return;
      try {
        turnstileWidgetId = window.turnstile.render(turnstileSlot, {
          sitekey: CONFIG.TURNSTILE_SITE_KEY,
          theme: document.documentElement.getAttribute("data-theme") === "light" ? "light" : "dark",
          callback: (tok) => {
            turnstileToken = tok;
          },
          "expired-callback": () => {
            turnstileToken = "";
          },
          "error-callback": () => {
            turnstileToken = "";
          },
        });
      } catch {
        // ignore if script blocked
      }
    }

    function resetTurnstile() {
      turnstileToken = "";
      if (window.turnstile && turnstileWidgetId !== null) {
        try {
          window.turnstile.reset(turnstileWidgetId);
        } catch {
          // ignore
        }
      }
    }

    const passField = el("div", { className: "field" }, [el("label", {}, "Password"), passInput]);
    const forgotBtn = el(
      "button",
      {
        type: "button",
        className: "text-action-btn",
        style: "padding:0;font-size:13px;margin-top:-6px;margin-bottom:8px;align-self:flex-start;",
        onclick: () => updateMode(mode === "reset" ? "signin" : "reset"),
      },
      "Forgot password?"
    );

    function updateMode(next) {
      mode = next;
      const isReset = mode === "reset";
      tabSignIn.classList.toggle("selected", mode === "signin");
      tabSignUp.classList.toggle("selected", mode === "signup");
      passField.hidden = isReset;
      passInput.required = !isReset;
      forgotBtn.textContent = isReset ? "← Back to sign in" : "Forgot password?";
      forgotBtn.hidden = mode === "signup";
      submitBtn.textContent =
        isReset ? "Send reset link" : mode === "signin" ? "Sign in" : "Create account";
      passInput.setAttribute("autocomplete", mode === "signin" ? "current-password" : "new-password");
      setErr("");
      setOk("");
      renderTurnstile();
    }

    tabSignIn.addEventListener("click", () => updateMode("signin"));
    tabSignUp.addEventListener("click", () => updateMode("signup"));

    const form = el(
      "form",
      {
        onsubmit: async (e) => {
          e.preventDefault();
          setErr("");
          setOk("");
          const email = emailInput.value.trim();
          const password = passInput.value;
          submitBtn.disabled = true;
          try {
            if (window.turnstile && CONFIG.TURNSTILE_SITE_KEY && !turnstileToken) {
              throw new Error("Please complete the human verification check.");
            }
            if (mode === "reset") {
              if (!email) throw new Error("Enter your email address first.");
              await resetPasswordForEmail(email, turnstileToken);
              track("auth_password_reset");
              resetTurnstile();
              setOk("Password reset link sent. Check your inbox (and spam folder).");
            } else if (mode === "signin") {
              await signInWithEmail(email, password, turnstileToken);
              track("auth_sign_in", { method: "email" });
              closeModal();
              showToast("Signed in.");
            } else {
              const res = await signUpWithEmail(email, password, turnstileToken);
              track("auth_sign_up", { method: "email", immediate_session: Boolean(res.session) });
              if (res.session) {
                closeModal();
                showToast("Welcome to Decife.");
              } else {
                resetTurnstile();
                setOk("Account created. Check your email inbox to confirm your address before signing in.");
              }
            }
          } catch (err) {
            resetTurnstile();
            setErr(err.message || "Authentication failed.");
          } finally {
            submitBtn.disabled = false;
          }
        },
      },
      [
        el("div", { className: "field" }, [el("label", {}, "Email"), emailInput]),
        passField,
        forgotBtn,
        turnstileSlot,
        submitBtn,
        msgEl,
        okEl,
      ]
    );

    const node = el("div", {}, [
      el("div", { className: "modal-header" }, [
        el("h2", { className: "modal-title" }, "Welcome to Decife"),
        el("button", { type: "button", className: "modal-close", "aria-label": "Close", onclick: () => closeModal() }, "×"),
      ]),
      el("p", { className: "field-hint", style: "margin-bottom:16px;font-size:14px;" }, subtitle),
      googleSlot,
      el("div", { className: "auth-divider" }, "or continue with email"),
      el("div", { className: "auth-mode-tabs" }, [tabSignIn, tabSignUp]),
      form,
      el("p", { className: "field-hint", style: "margin-top:16px;" }, [
        "For users aged 13+ (Finland Tietosuojalaki §5). By continuing you agree to our ",
        el("a", { href: "/privacy", style: "text-decoration:underline;" }, "Privacy Policy"),
        ".",
      ]),
    ]);

    openModal(node);
    renderTurnstile();

    const usedGis = renderGoogleGisButton(
      googleSlot,
      () => {
        closeModal();
        showToast("Signed in with Google.");
      },
      (err) => setErr(err.message || "Google sign-in failed.")
    );
    if (!usedGis) {
      googleSlot.appendChild(
        el(
          "button",
          {
            type: "button",
            className: "google-oauth-btn",
            onclick: async () => {
              try {
                await signInWithGoogleOAuth();
              } catch (err) {
                setErr(err.message || "Google sign-in failed.");
              }
            },
          },
          "Continue with Google"
        )
      );
    }
  }

  /* ==================== 3-TAP + OPTIONAL STEP-2 ONBOARDING ==================== */
  function openOnboardingModal() {
    const prof = store.state.profile;
    const selectedCats = new Set(prof.selected_categories || CATEGORY_ORDER);
    const selectedInterests = new Set(prof.interests || []);
    const selectedLangs = new Set(prof.preferred_languages || ["en", "fi"]);
    let studentChoice = selectedInterests.has("student-life") ? "yes" : "no";
    let step = 1;

    const INTEREST_CHIPS = [
      ["ai-tech", "AI & Tech"],
      ["startup-vc", "Startups"],
      ["music-culture", "Music & Culture"],
      ["career-internship", "Internships"],
      ["design-art", "Design & Art"],
      ["sports-outdoors", "Sports & Wellness"],
      ["finance-business", "Finance"],
      ["family-kids", "Family & Kids"],
      ["discounts", "Deals & Discounts"],
      ["free-food", "Free Food & Perks"],
      ["food-drink", "Food & Drink"],
    ];

    const locSelect = el("select", { className: "select-full" }, [
      ...["Helsinki", "Espoo", "Vantaa", "Remote / All"].map((opt) =>
        el("option", { value: opt, selected: (prof.location_area || "Helsinki").includes(opt) }, opt)
      ),
    ]);
    const ageSelect = el("select", { className: "select-full" }, [
      el("option", { value: "" }, "Prefer not to say"),
      ...["13-17", "18-24", "25-34", "35-49", "50-64", "65+"].map((b) =>
        el("option", { value: b, selected: prof.age_bracket === b }, b)
      ),
    ]);
    const genderSelect = el("select", { className: "select-full" }, [
      el("option", { value: "prefer_not_to_say" }, "Prefer not to say"),
      el("option", { value: "female", selected: prof.gender === "female" }, "Female"),
      el("option", { value: "male", selected: prof.gender === "male" }, "Male"),
      el("option", { value: "non_binary", selected: prof.gender === "non_binary" }, "Non-binary"),
      el("option", { value: "other", selected: prof.gender === "other" }, "Other"),
    ]);
    const bioInput = el("textarea", { className: "textarea", placeholder: "Student, builder, parent, curious local…" }, prof.bio_text || "");
    const lookingInput = el("textarea", { className: "textarea", placeholder: "Startup events, summer internships, grants, local deals…" }, prof.looking_for_text || "");
    const goalsInput = el("textarea", { className: "textarea", placeholder: "Ship a side project, land a junior role, meet people…" }, prof.goals_text || "");
    const waitlistChk = el("input", { type: "checkbox", checked: Boolean(prof.wants_personal_waitlist) });

    const body = el("div", {});

    function makeChip(label, isSelected, onToggle) {
      const b = el("button", { type: "button", className: `choice-chip${isSelected ? " selected" : ""}` }, label);
      b.addEventListener("click", () => {
        const next = onToggle();
        b.classList.toggle("selected", next);
      });
      return b;
    }

    async function saveAndClose() {
      const interests = [...selectedInterests];
      if (studentChoice === "yes" && !interests.includes("student-life")) interests.push("student-life");
      if (studentChoice === "no") {
        const idx = interests.indexOf("student-life");
        if (idx >= 0) interests.splice(idx, 1);
      }
      if (!store.state.session) {
        closeModal();
        openAuthModal("Sign in to save your personalized feed settings.");
        return;
      }
      await store.saveProfilePrefs({
        interests,
        location_area: locSelect.value,
        age_bracket: ageSelect.value || null,
        gender: genderSelect.value || "prefer_not_to_say",
        bio_text: bioInput.value.trim(),
        looking_for_text: lookingInput.value.trim(),
        goals_text: goalsInput.value.trim(),
        preferred_languages: selectedLangs.size ? [...selectedLangs] : ["en", "fi"],
        selected_categories: selectedCats.size ? [...selectedCats] : [...CATEGORY_ORDER],
        wants_personal_waitlist: waitlistChk.checked,
        onboarding_completed: true,
      });
      track("onboarding_completed", { step, waitlist: waitlistChk.checked });
      closeModal();
      showToast("Preferences saved.");
      await store.refreshMeta();
      await store.loadItems({ reset: true });
    }

    function render() {
      body.innerHTML = "";
      if (step === 1) {
        const yesBtn = el("button", { type: "button", className: `choice-chip${studentChoice === "yes" ? " selected" : ""}` }, "Yes, student");
        const noBtn = el("button", { type: "button", className: `choice-chip${studentChoice === "no" ? " selected" : ""}` }, "No");
        yesBtn.addEventListener("click", () => {
          studentChoice = "yes";
          yesBtn.classList.add("selected");
          noBtn.classList.remove("selected");
        });
        noBtn.addEventListener("click", () => {
          studentChoice = "no";
          noBtn.classList.add("selected");
          yesBtn.classList.remove("selected");
        });

        body.appendChild(el("p", { className: "field-hint", style: "margin-bottom:16px;" }, "Three quick taps — refine details anytime in Settings."));
        body.appendChild(
          el("div", { className: "field" }, [
            el("label", {}, "1. Pick your interests"),
            el(
              "div",
              { className: "chip-grid" },
              INTEREST_CHIPS.map(([id, label]) =>
                makeChip(label, selectedInterests.has(id), () => {
                  if (selectedInterests.has(id)) selectedInterests.delete(id);
                  else selectedInterests.add(id);
                  return selectedInterests.has(id);
                })
              )
            ),
          ])
        );
        body.appendChild(el("div", { className: "field" }, [el("label", {}, "2. Your main area"), locSelect]));
        body.appendChild(el("div", { className: "field" }, [el("label", {}, "3. Are you a student?"), el("div", { className: "chip-grid" }, [yesBtn, noBtn])]));
        body.appendChild(
          el("div", { className: "modal-actions-row" }, [
            el("button", { type: "button", className: "btn-secondary", onclick: () => { step = 2; render(); } }, "More options"),
            el("button", { type: "button", className: "btn-primary", onclick: saveAndClose }, "Save picks"),
          ])
        );
      } else {
        body.appendChild(
          el("div", { className: "field" }, [
            el("label", {}, "Categories"),
            el(
              "div",
              { className: "chip-grid" },
              CATEGORY_ORDER.map((c) =>
                makeChip(CATEGORY_LABELS[c], selectedCats.has(c), () => {
                  if (selectedCats.has(c)) selectedCats.delete(c);
                  else selectedCats.add(c);
                  return selectedCats.has(c);
                })
              )
            ),
          ])
        );
        body.appendChild(
          el("div", { className: "field" }, [
            el("label", {}, "Languages"),
            el("div", { className: "chip-grid" }, [
              makeChip("English", selectedLangs.has("en"), () => (selectedLangs.has("en") ? (selectedLangs.delete("en"), false) : (selectedLangs.add("en"), true))),
              makeChip("Finnish", selectedLangs.has("fi"), () => (selectedLangs.has("fi") ? (selectedLangs.delete("fi"), false) : (selectedLangs.add("fi"), true))),
              makeChip("Swedish", selectedLangs.has("sv"), () => (selectedLangs.has("sv") ? (selectedLangs.delete("sv"), false) : (selectedLangs.add("sv"), true))),
            ]),
          ])
        );
        body.appendChild(el("div", { className: "field" }, [el("label", {}, "Describe yourself briefly"), bioInput]));
        body.appendChild(el("div", { className: "field" }, [el("label", {}, "What do you want to find?"), lookingInput]));
        body.appendChild(el("div", { className: "field" }, [el("label", {}, "Goals (optional)"), goalsInput]));
        body.appendChild(
          el("div", { className: "two-col-grid" }, [
            el("div", { className: "field" }, [el("label", {}, "Age bracket (13+, unlocks 18+ events)"), ageSelect, el("p", { className: "field-hint" }, "Never used to filter or rank jobs.")]),
            el("div", { className: "field" }, [el("label", {}, "Gender (optional)"), genderSelect, el("p", { className: "field-hint" }, "Never used to filter or rank jobs.")]),
          ])
        );
        body.appendChild(
          el("label", { className: "waitlist-box" }, [
            waitlistChk,
            el("span", {}, "Join the waitlist for personal Gmail & Telegram connectors (coming in v0.2)"),
          ])
        );
        body.appendChild(
          el("div", { className: "modal-actions-row" }, [
            el("button", { type: "button", className: "btn-secondary", onclick: () => { step = 1; render(); } }, "Back"),
            el("button", { type: "button", className: "btn-primary", onclick: saveAndClose }, "Save & continue"),
          ])
        );
      }
    }

    render();
    track("onboarding_started", { signed_in: Boolean(store.state.session) });
    openModal(
      el("div", {}, [
        el("div", { className: "modal-header" }, [
          el("h2", { className: "modal-title" }, "Personalize your feed"),
          el("button", { type: "button", className: "modal-close", "aria-label": "Close", onclick: () => closeModal() }, "×"),
        ]),
        body,
      ]),
      { wide: true }
    );
  }

  /* ==================== 5-TAB SETTINGS MODAL (All settings cleanly housed here) ==================== */
  function openSettingsModal(initialTab = "Appearance") {
    const TAB_ALIASES = {
      Customisations: "Appearance",
      Inputs: "Sources",
      Advanced: "Account",
    };
    const resolvedInit = TAB_ALIASES[initialTab] || initialTab;
    const tabs = ["Appearance", "Personal", "Sources", "Connections", "Account"];
    let current = tabs.includes(resolvedInit) ? resolvedInit : "Appearance";
    const body = el("div", { className: "settings-panel-body", role: "tabpanel" });
    const tabBtns = tabs.map((name) => {
      const b = el(
        "button",
        {
          type: "button",
          role: "tab",
          "aria-selected": name === current ? "true" : "false",
          className: `settings-tab-btn${name === current ? " active" : ""}`,
        },
        name
      );
      b.addEventListener("click", () => {
        current = name;
        tabBtns.forEach((tb, idx) => {
          const active = tabs[idx] === current;
          tb.classList.toggle("active", active);
          tb.setAttribute("aria-selected", active ? "true" : "false");
        });
        renderBody();
      });
      return b;
    });

    function renderBody() {
      body.innerHTML = "";
      const prof = store.state.profile;
      if (current === "Appearance") {
        const meshOn = Boolean(store.state.meshMode);
        const meshSwitch = el(
          "button",
          {
            type: "button",
            role: "switch",
            className: "toggle-switch",
            "aria-checked": meshOn ? "true" : "false",
            "aria-label": "Toggle Mesh mode",
            onclick: () => {
              const next = !store.state.meshMode;
              store.setMeshMode(next);
              closeModal({ restoreUrl: false });
              showToast(next ? "Mesh mode enabled. Turn it off anytime in Settings." : "Returned to standard Decife view.");
            },
          },
          [el("span", { className: "toggle-switch-knob" })]
        );

        body.appendChild(
          el("div", { className: "mesh-setting-card" }, [
            el("div", {}, [
              el("div", { className: "mesh-setting-head" }, [
                el("span", { className: "mesh-setting-title" }, "Mesh mode"),
                el("span", { className: "mesh-badge" }, meshOn ? "Active" : "Spatial"),
              ]),
              el(
                "p",
                { className: "field-hint", style: "margin:0;" },
                "Explore Helsinki events, jobs, deals, and opportunities on an interactive spatial timeline canvas."
              ),
            ]),
            meshSwitch,
          ])
        );

        const modeLight = el("button", { type: "button", className: `choice-chip${prof.theme !== "dark" ? " selected" : ""}` }, "Light");
        const modeDark = el("button", { type: "button", className: `choice-chip${prof.theme === "dark" ? " selected" : ""}` }, "Dark");
        modeLight.addEventListener("click", () => {
          applyThemeAndWallpaper("light", prof.wallpaper_theme);
          store.saveProfilePrefs({ theme: "light" });
          renderBody();
        });
        modeDark.addEventListener("click", () => {
          applyThemeAndWallpaper("dark", prof.wallpaper_theme);
          store.saveProfilePrefs({ theme: "dark" });
          renderBody();
        });

        body.appendChild(
          el("div", { className: "field" }, [
            el("label", {}, "Theme"),
            el("div", { className: "chip-grid" }, [modeLight, modeDark]),
          ])
        );

        const customInput = el("input", {
          type: "text",
          className: "input",
          placeholder: "https://... image URL or #hex color",
          value: (() => {
            try {
              return localStorage.getItem("decife_custom_wallpaper") || "";
            } catch {
              return "";
            }
          })(),
        });

        const customErr = el("p", { className: "auth-error", hidden: true, style: "margin-top:6px;" });
        const applyCustomValue = () => {
          const check = validateCustomWallpaper(customInput.value);
          if (!check.ok) {
            customErr.textContent = check.error;
            customErr.hidden = false;
            showToast(check.error);
            return;
          }
          customErr.hidden = true;
          if (check.kind === "clear") {
            applyCustomWallpaper("");
            applyThemeAndWallpaper(prof.theme, "void");
            store.saveProfilePrefs({ wallpaper_theme: "void" });
            showToast("Custom background cleared.");
            renderBody();
            return;
          }
          applyCustomWallpaper(check.value);
          applyThemeAndWallpaper(prof.theme, "custom");
          store.saveProfilePrefs({ wallpaper_theme: "custom" });
          showToast("Custom background applied.");
          renderBody();
        };
        customInput.addEventListener("keydown", (e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            applyCustomValue();
          }
        });

        body.appendChild(
          el("div", { className: "field" }, [
            el("label", {}, "Background wallpaper"),
            el(
              "div",
              { className: "wallpaper-grid" },
              [
                ["void", "Clean"],
                ["sea", "Sea"],
                ["land", "Land"],
                ["custom", "Custom"],
              ].map(([id, label]) =>
                el(
                  "button",
                  {
                    type: "button",
                    className: `wp-card${prof.wallpaper_theme === id ? " active" : ""}`,
                    onclick: () => {
                      if (id === "custom" && !customInput.value.trim()) {
                        customInput.focus();
                        showToast("Enter a #hex color or https:// image URL below, then click Apply.");
                        return;
                      }
                      if (id === "custom") {
                        applyCustomValue();
                        return;
                      }
                      applyThemeAndWallpaper(prof.theme, id);
                      store.saveProfilePrefs({ wallpaper_theme: id });
                      renderBody();
                    },
                  },
                  [el("div", { className: `wp-swatch ${id}` }, id === "custom" ? "URL / #" : null), el("span", { className: "wp-label" }, label)]
                )
              )
            ),
          ])
        );

        body.appendChild(
          el("div", { className: "field" }, [
            el("label", {}, "Custom background URL or hex color"),
            el("div", { style: "display:flex;gap:8px;" }, [
              customInput,
              el(
                "button",
                {
                  type: "button",
                  className: "btn-secondary",
                  onclick: applyCustomValue,
                },
                "Apply"
              ),
            ]),
            customErr,
          ])
        );
      } else if (current === "Personal") {
        body.appendChild(
          el("p", { className: "field-hint", style: "margin-bottom:14px;" }, "Tune your area, interests, languages, and optional age bracket (to unlock 18+ events). Age and gender are never used to filter or rank jobs.")
        );
        if (store.state.session) {
          const langs = (prof.preferred_languages || ["en", "fi"]).map((l) => l.toUpperCase()).join(", ");
          const ints = (prof.interests || []).length ? `${prof.interests.length} selected` : "None picked yet";
          body.appendChild(
            el("div", { style: "margin-bottom:16px;" }, [
              el("div", { className: "settings-row" }, [el("strong", {}, "Area"), el("span", { className: "field-hint" }, prof.location_area || "Helsinki")]),
              el("div", { className: "settings-row" }, [el("strong", {}, "Interests"), el("span", { className: "field-hint" }, ints)]),
              el("div", { className: "settings-row" }, [el("strong", {}, "Languages"), el("span", { className: "field-hint" }, langs)]),
              el("div", { className: "settings-row" }, [el("strong", {}, "Onboarding"), el("span", { className: "field-hint" }, prof.onboarding_completed_at ? "Completed" : "Not completed")]),
            ])
          );
        }
        body.appendChild(
          el(
            "button",
            {
              type: "button",
              className: "btn-primary",
              onclick: () => {
                closeModal({ restoreUrl: false });
                if (store.state.session) openOnboardingModal();
                else openAuthModal("Sign in to personalize your feed and sync bookmarks.");
              },
            },
            store.state.session ? "Edit profile & preferences" : "Sign in to personalize"
          )
        );
      } else if (current === "Sources") {
        body.appendChild(
          el("p", { className: "field-hint", style: "margin-bottom:14px;" }, "Decife aggregates public Helsinki, Espoo, and Vantaa events, deals, jobs, opportunities, and news from verified local sources.")
        );
        body.appendChild(el("h3", { className: "settings-subhead" }, "Muted sources"));
        const mutedList = [...store.state.mutedSources];
        if (!mutedList.length) {
          body.appendChild(el("p", { className: "field-hint" }, store.state.session ? "No muted sources yet." : "Sign in to mute sources you don't want to see."));
        } else {
          for (const key of mutedList) {
            body.appendChild(
              el("div", { className: "settings-row" }, [
                el("span", {}, key),
                el(
                  "button",
                  {
                    type: "button",
                    className: "btn-secondary",
                    onclick: async () => {
                      await store.unmuteItemSource(key);
                      renderBody();
                    },
                  },
                  "Unmute"
                ),
              ])
            );
          }
        }
      } else if (current === "Connections") {
        body.appendChild(
          el("p", { className: "field-hint", style: "margin-bottom:14px;" }, "Private inbox connectors are planned for v0.2 so the public release stays calm, simple, and focused on open sources.")
        );
        for (const [title, desc] of [
          ["Gmail forwarding", "Spot invites, deadlines, and newsletters from your inbox."],
          ["Telegram channels", "Pull key posts from selected Helsinki and Aalto groups."],
          ["WhatsApp & custom feeds", "Bring your own groups and RSS feeds into one calm list."],
        ]) {
          body.appendChild(
            el("div", { className: "settings-row" }, [
              el("div", {}, [el("strong", {}, title), el("p", { className: "field-hint" }, desc)]),
              el("span", { className: "tag-chip" }, "v0.2"),
            ])
          );
        }
        const wlChk = el("input", {
          type: "checkbox",
          checked: Boolean(prof.wants_personal_waitlist),
          onchange: async () => {
            if (!store.state.session) {
              wlChk.checked = false;
              closeModal({ restoreUrl: false });
              openAuthModal("Sign in to join the v0.2 connectors waitlist.");
              return;
            }
            await store.saveProfilePrefs({ wants_personal_waitlist: wlChk.checked });
            showToast(wlChk.checked ? "Added to the v0.2 waitlist." : "Removed from the v0.2 waitlist.");
          },
        });
        body.appendChild(
          el("label", { className: "waitlist-box", style: "margin-top:16px;" }, [
            wlChk,
            el("span", {}, "Notify me when personal connectors open (v0.2 waitlist)"),
          ])
        );
      } else if (current === "Account") {
        body.appendChild(
          el("div", { className: "settings-row" }, [
            el("div", {}, [
              el("strong", {}, "Account"),
              el("p", { className: "field-hint" }, store.state.session ? store.state.session.user.email : "Browsing signed out"),
            ]),
            store.state.session
              ? el(
                  "button",
                  {
                    type: "button",
                    className: "btn-secondary",
                    onclick: async () => {
                      await signOut();
                      closeModal({ restoreUrl: false });
                      showToast("Signed out.");
                    },
                  },
                  "Sign out"
                )
              : el(
                  "button",
                  {
                    type: "button",
                    className: "btn-secondary",
                    onclick: () => {
                      closeModal({ restoreUrl: false });
                      openAuthModal();
                    },
                  },
                  "Sign in"
                ),
          ])
        );
        if (store.state.session) {
          body.appendChild(
            el("div", { className: "settings-row" }, [
              el("div", {}, [
                el("strong", {}, "Export my data (JSON)"),
                el("p", { className: "field-hint" }, "Download your profile, saved item IDs, and muted sources."),
              ]),
              el(
                "button",
                {
                  type: "button",
                  className: "btn-secondary",
                  onclick: () => {
                    const blob = new Blob(
                      [
                        JSON.stringify(
                          {
                            profile: store.state.profile,
                            saved_ids: [...store.state.savedIds],
                            dismissed_ids: [...store.state.dismissedIds],
                            muted_sources: [...store.state.mutedSources],
                          },
                          null,
                          2
                        ),
                      ],
                      { type: "application/json" }
                    );
                    const url = URL.createObjectURL(blob);
                    const a = document.createElement("a");
                    a.href = url;
                    a.download = "decife-my-data.json";
                    a.click();
                    URL.revokeObjectURL(url);
                  },
                },
                "Export"
              ),
            ])
          );
          body.appendChild(
            el("div", { className: "settings-row" }, [
              el("div", {}, [
                el("strong", {}, "Delete account & all data"),
                el("p", { className: "field-hint" }, "Permanently deletes your profile, bookmarks, muted sources, and login."),
              ]),
              el(
                "button",
                {
                  type: "button",
                  className: "btn-danger",
                  onclick: async () => {
                    if (!window.confirm("Permanently delete your Decife account and all personal data? This cannot be undone.")) return;
                    try {
                      await deleteAccount(store.token());
                      await signOut();
                      closeModal({ restoreUrl: false });
                      showToast("Your account and data have been permanently deleted.");
                    } catch (err) {
                      showToast(`Deletion failed: ${err.message}`);
                    }
                  },
                },
                "Delete"
              ),
            ])
          );
        }
        body.appendChild(
          el("p", { className: "field-hint", style: "margin-top:16px;" }, [
            "Analytics run strictly in cookieless mode (PostHog EU). ",
            el("a", { href: "/privacy", style: "text-decoration:underline;" }, "Privacy Policy"),
            " · ",
            el("a", { href: "/about", style: "text-decoration:underline;" }, "About Us"),
          ])
        );
      }
    }

    renderBody();
    openModal(
      el("div", {}, [
        el("div", { className: "modal-header" }, [
          el("h2", { className: "modal-title" }, "Settings"),
          el("button", { type: "button", className: "modal-close", "aria-label": "Close", onclick: () => closeModal({ restoreUrl: false }) }, "×"),
        ]),
        el("div", { className: "settings-tabs", role: "tablist" }, tabBtns),
        body,
      ]),
      { wide: true }
    );
  }

  /* ==================== SURVEY (usage-gated, 30-day cooldown) ==================== */
  function maybeShowSurvey() {
    if (!shouldShowSurvey() || !surveyCard.hidden) return;
    markSurveyShown();
    let score = 0;
    const noteInput = el("input", { type: "text", className: "input", placeholder: "What source or feature is missing?" });
    const scoreBtns = [1, 2, 3, 4, 5].map((n) => {
      const b = el("button", { type: "button", className: "survey-score-btn" }, String(n));
      b.addEventListener("click", () => {
        score = n;
        scoreBtns.forEach((sb, idx) => sb.classList.toggle("active", idx + 1 === score));
      });
      return b;
    });
    surveyCard.innerHTML = "";
    surveyCard.appendChild(
      el("div", {}, [
        el("div", { style: "display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;" }, [
          el("strong", {}, "Quick check-in"),
          el("button", { type: "button", className: "nudge-close", onclick: () => (surveyCard.hidden = true) }, "×"),
        ]),
        el("p", { className: "field-hint" }, "How useful is Decife so far? (1–5)"),
        el("div", { className: "survey-scale" }, scoreBtns),
        noteInput,
        el(
          "button",
          {
            type: "button",
            className: "btn-primary",
            style: "width:100%;margin-top:10px;height:36px;",
            onclick: () => {
              track("survey_response", { score, feedback: noteInput.value.trim().slice(0, 300) });
              surveyCard.hidden = true;
              showToast("Thank you for the feedback!");
            },
          },
          "Send"
        ),
      ])
    );
    surveyCard.hidden = false;
  }

  return {
    openModal,
    closeModal,
    openItemDetail,
    openCardMenu,
    openAuthModal,
    openOnboardingModal,
    openSettingsModal,
    openShareModal,
    shareItem,
    showToast,
    copyShareLink,
    maybeShowSurvey,
  };
}
