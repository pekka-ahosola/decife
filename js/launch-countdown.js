// Decife — New Year 2027 Midnight Countdown (Europe/Helsinki, UTC+2)
// Exact launch target: 2027-01-01 00:00:00+02:00 === 2026-12-31T22:00:00.000Z

(function () {
  const LAUNCH_AT_MS = Date.UTC(2026, 11, 31, 22, 0, 0); // 1798754400000
  const COUNTDOWN_START_MS = Date.UTC(2026, 11, 29, 18, 0, 0);

  const daysEl = document.getElementById("cd-days");
  const hoursEl = document.getElementById("cd-hours");
  const minsEl = document.getElementById("cd-mins");
  const secsEl = document.getElementById("cd-secs");
  const fillEl = document.getElementById("launch-progress-fill");
  const liveStateEl = document.getElementById("launch-live-state");
  const gridEl = document.getElementById("countdown-grid");
  const pillEl = document.getElementById("launch-pill");
  const themeBtn = document.getElementById("launch-theme-toggle");

  let clockOffsetMs = 0;
  let launched = false;

  function pad2(n) {
    return String(Math.max(0, Math.floor(n))).padStart(2, "0");
  }

  function nowMs() {
    return Date.now() + clockOffsetMs;
  }

  // Sync device clock against Cloudflare edge server time for exact-second midnight flip
  async function syncServerClock() {
    try {
      const t0 = Date.now();
      const res = await fetch("/launch.html", { method: "HEAD", cache: "no-store" });
      const t1 = Date.now();
      const serverHeader = res.headers.get("X-Server-Time");
      let serverMs = serverHeader ? Number(serverHeader) : NaN;
      if (!Number.isFinite(serverMs)) {
        const dateHeader = res.headers.get("Date");
        if (dateHeader) serverMs = Date.parse(dateHeader);
      }
      if (Number.isFinite(serverMs)) {
        const rttHalf = Math.round((t1 - t0) / 2);
        clockOffsetMs = serverMs + rttHalf - t1;
      }
    } catch {
      // Fallback to local device clock
    }
  }

  function triggerLaunch() {
    if (launched) return;
    launched = true;
    if (daysEl) daysEl.textContent = "00";
    if (hoursEl) hoursEl.textContent = "00";
    if (minsEl) minsEl.textContent = "00";
    if (secsEl) secsEl.textContent = "00";
    if (fillEl) fillEl.style.width = "100%";
    if (pillEl) {
      const span = pillEl.querySelector("span:last-child");
      if (span) span.textContent = "We are live · Happy New Year 2027!";
    }
    if (liveStateEl) liveStateEl.hidden = false;
    if (gridEl) gridEl.style.opacity = "0.55";

    // Avoid reload loop when previewing ?countdown=1 explicitly before launch
    const params = new URLSearchParams(window.location.search);
    if (params.get("countdown") === "1") return;

    window.setTimeout(() => {
      window.location.replace("/");
    }, 800);
  }

  function tick() {
    const remaining = LAUNCH_AT_MS - nowMs();
    if (remaining <= 0) {
      triggerLaunch();
      return;
    }

    const totalSecs = Math.ceil(remaining / 1000);
    const days = Math.floor(totalSecs / 86400);
    const hours = Math.floor((totalSecs % 86400) / 3600);
    const mins = Math.floor((totalSecs % 3600) / 60);
    const secs = totalSecs % 60;

    if (daysEl) daysEl.textContent = pad2(days);
    if (hoursEl) hoursEl.textContent = pad2(hours);
    if (minsEl) minsEl.textContent = pad2(mins);
    if (secsEl) secsEl.textContent = pad2(secs);

    if (fillEl) {
      const span = Math.max(1, LAUNCH_AT_MS - COUNTDOWN_START_MS);
      const pct = Math.max(2, Math.min(99.5, ((nowMs() - COUNTDOWN_START_MS) / span) * 100));
      fillEl.style.width = `${pct.toFixed(2)}%`;
    }
  }

  if (themeBtn) {
    themeBtn.addEventListener("click", () => {
      const root = document.documentElement;
      const next = root.getAttribute("data-theme") === "dark" ? "light" : "dark";
      root.setAttribute("data-theme", next);
      const meta = document.querySelector('meta[name="theme-color"]');
      if (meta) meta.setAttribute("content", next === "dark" ? "#111316" : "#f7f8fa");
      try {
        localStorage.setItem("decife_theme_v2", next);
      } catch {
        // ignore storage limits
      }
    });
  }

  tick();
  syncServerClock().then(tick);
  window.setInterval(tick, 200);
})();
