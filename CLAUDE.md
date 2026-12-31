# Decife frontend: rules for Claude and other agents

Public v1.0 frontend (`pekka-ahosola/decife`). Zero-build Vanilla HTML/CSS/ES modules talking exclusively to `https://api.decife.com` (never directly to `public_items` via Supabase PostgREST).

## Source of truth
- The MANIFEST Google Doc (`Decife/` in Drive) is the product truth — read-only for agents.
- Backend API contract lives in `pekka-ahosola/decife-backend/docs/API_CONTRACT.md`.

## Layout
- `index.html`, `404.html`, `_redirects`, `manifest.webmanifest`, `assets/` (Option 2 Emerald Citrus SVG logos + icons + wallpapers)
- `styles/tokens.css` (Light Mode default & Dark Mode tokens, Plus Jakarta Sans + Inter typography), `styles/base.css` (shared reset, modals, share dialog, settings, popovers, toasts)
- `styles/views/decife.css` (unified platform layout) & `styles/views/nayttamo.css` (Mesh mode spatial canvas)
- `js/config.js`, `js/auth.js`, `js/api.js`, `js/telemetry.js`, `js/theme-init.js`
- `js/core/{format,state,modals}.js` (shared reactive store, XSS-safe DOM builders, Share dialog, Settings with Mesh mode toggle)
- `js/views/decife.js` (unified tabs: For You, Events with calendar, Deals, compact Jobs list, Opportunities, deduplicated News wire, Saved)
- `js/views/nayttamo.js` (Mesh mode toggled from Settings)
- `js/app.js` (thin unified entrypoint)

## Non-negotiables
- Never commit private preview hostnames or preview-only `noindex`/`robots.txt` files into this PUBLIC repo.
- Never inject scraped data with `innerHTML`; build DOM nodes via `el()` / `textContent` and validate outbound links with `safeUrl()` (`http:` / `https:` only).
- Never modify the `<path d="...">` coordinates of the official Decife SVG logo.
- Keep Turnstile CAPTCHA enabled on both email sign-in and email sign-up (Supabase Auth enforces it server-side).
- Keep EU AI Act Art. 50 disclosure visible on AI-enriched items (`AI` pill + tooltip, full attribution in detail modal).
- Keep PostHog telemetry cookieless (`cookieless_mode: 'always'`, `$process_person_profile: false`).
- Syntax-check every JS module before committing: `for f in js/*.js js/**/*.js; do node --input-type=module --check < "$f"; done`.
- Never push directly to `main`; work on a feature branch and open a PR until launch sign-off.
