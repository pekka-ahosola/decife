# Decife frontend: rules for Claude and other agents

Public Beta v0.1 frontend (`pekka-ahosola/decife`). Zero-build Vanilla HTML/CSS/ES modules talking exclusively to `https://api.decife.com` (never directly to `public_items` via Supabase PostgREST).

## Source of truth
- The MANIFEST Google Doc (`Decife/` in Drive) is the product truth — read-only for agents.
- Backend API contract lives in `pekka-ahosola/decife-backend/docs/API_CONTRACT.md`.

## Layout
- `index.html`, `404.html`, `manifest.webmanifest`, `assets/` (official cropped SVG logo + icons + wallpapers)
- `styles/tokens.css` (shared palette & theme tokens), `styles/base.css` (shared reset, modals, switcher, popovers, toasts)
- `styles/views/<id>.css` (strictly scoped under `html[data-view="<id>"]`)
- `js/config.js`, `js/auth.js`, `js/api.js`, `js/telemetry.js`
- `js/core/{format,state,modals,switcher}.js` (shared reactive store, XSS-safe DOM builders, modals, Design Lab switcher)
- `js/views/{current,google,mvp,broadsheet,radar,pulse}.js` (6 switchable UI layouts sharing one live state & API)
- `js/app.js` (thin entry shell)

## Non-negotiables
- Never commit private preview hostnames or preview-only `noindex`/`robots.txt` files into this PUBLIC repo.
- Never inject scraped data with `innerHTML`; build DOM nodes via `el()` / `textContent` and validate outbound links with `safeUrl()` (`http:` / `https:` only).
- Never modify the `<path d="...">` coordinates of the official Decife SVG logo.
- Keep Turnstile CAPTCHA enabled on both email sign-in and email sign-up (Supabase Auth enforces it server-side).
- Keep EU AI Act Art. 50 disclosure visible on AI-enriched items (`AI` pill + tooltip, full attribution in detail modal).
- Keep PostHog telemetry cookieless (`cookieless_mode: 'always'`, `$process_person_profile: false`).
- Syntax-check every JS module before committing: `for f in js/*.js js/**/*.js; do node --input-type=module --check < "$f"; done`.
- Never push directly to `main`; keep `feat/v0.1-frontend` PR updated until launch sign-off.
