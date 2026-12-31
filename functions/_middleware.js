// Decife — Cloudflare Pages Edge Middleware
// 1. Canonicalizes www.decife.com -> https://decife.com (301)
// 2. Serves the New Year 2027 countdown page on decife.com until 2027-01-01 00:00:00 Europe/Helsinki
//    (2026-12-31T22:00:00.000Z), then instantaneously serves the live Decife app with zero deploy delay.

const LAUNCH_AT_MS = Date.UTC(2026, 11, 31, 22, 0, 0); // 2027-01-01 00:00:00+02:00 (Helsinki)

const SECURITY_HEADERS = {
  "Strict-Transport-Security": "max-age=31536000; includeSubDomains",
  "X-Frame-Options": "DENY",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=(), payment=()",
  "Content-Security-Policy":
    "default-src 'self'; script-src 'self' https://esm.sh https://accounts.google.com https://challenges.cloudflare.com; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://accounts.google.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' https: data: blob:; connect-src 'self' https://api.decife.com https://pictaqrlvupsoggwgpky.supabase.co https://esm.sh https://eu.i.posthog.com https://api.open-meteo.com https://accounts.google.com https://challenges.cloudflare.com; frame-src https://accounts.google.com https://challenges.cloudflare.com; object-src 'none'; base-uri 'self'; form-action 'self' https://accounts.google.com; frame-ancestors 'none'",
};

function isPassthroughPath(pathname) {
  if (
    pathname.startsWith("/assets/") ||
    pathname.startsWith("/styles/") ||
    pathname.startsWith("/js/") ||
    pathname === "/about" ||
    pathname.startsWith("/about/") ||
    pathname === "/privacy" ||
    pathname.startsWith("/privacy/") ||
    pathname === "/launch.html" ||
    pathname === "/manifest.webmanifest" ||
    pathname === "/robots.txt" ||
    pathname === "/oauth-icon-120.png" ||
    pathname === "/favicon.ico"
  ) {
    return true;
  }
  return false;
}

export async function onRequest(context) {
  const { request, env } = context;
  const url = new URL(request.url);

  // Always allow ACME / SSL domain control validation paths through untouched
  if (url.pathname.startsWith("/.well-known/")) {
    return context.next();
  }

  // Canonicalize www.decife.com -> decife.com so OAuth & Turnstile always match apex origin
  if (url.hostname === "www.decife.com") {
    url.hostname = "decife.com";
    return Response.redirect(url.toString(), 301);
  }

  const now = Date.now();

  // Provide exact server clock on /launch.html requests (for countdown clock sync)
  if (url.pathname === "/launch.html") {
    const res = await context.next();
    const out = new Response(res.body, res);
    out.headers.set("Cache-Control", "no-store, no-cache, must-revalidate");
    out.headers.set("X-Server-Time", String(now));
    for (const [k, v] of Object.entries(SECURITY_HEADERS)) out.headers.set(k, v);
    return out;
  }

  // Gate decife.com (and optional ?countdown=1 preview) until exact Helsinki midnight 2027-01-01 00:00:00
  const isProdHost = url.hostname === "decife.com";
  const forceCountdownPreview = url.searchParams.get("countdown") === "1";

  if ((isProdHost && now < LAUNCH_AT_MS) || forceCountdownPreview) {
    if (!isPassthroughPath(url.pathname)) {
      const assetReq = new Request(new URL("/launch.html", url.origin), {
        method: request.method === "HEAD" ? "HEAD" : "GET",
      });
      const res = await env.ASSETS.fetch(assetReq);
      const out = new Response(res.body, {
        status: 200,
        headers: new Headers(res.headers),
      });
      out.headers.set("Content-Type", "text/html; charset=utf-8");
      out.headers.set("Cache-Control", "no-store, no-cache, must-revalidate");
      out.headers.set("X-Server-Time", String(now));
      out.headers.set("X-Decife-Launch-Gate", "countdown");
      for (const [k, v] of Object.entries(SECURITY_HEADERS)) out.headers.set(k, v);
      return out;
    }
  }

  // After launch (or on preview host), serve the full live Decife app immediately!
  const res = await context.next();
  const ct = res.headers.get("Content-Type") || "";
  if (ct.includes("text/html")) {
    const out = new Response(res.body, res);
    out.headers.set("Cache-Control", "public, max-age=0, must-revalidate");
    return out;
  }
  return res;
}
