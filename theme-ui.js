/**
 * Lightweight Aura UI Sheet, Activity Log & Toast Helper
 * Works seamlessly with index.html without modifying any layout.
 */
(function () {
  const sheet = document.getElementById("themeSheet");
  const backdrop = document.getElementById("themeSheetBackdrop");
  const closeBtn = document.getElementById("themeSheetCloseBtn");
  const kickerEl = document.getElementById("themeSheetKicker");
  const titleEl = document.getElementById("themeSheetTitle");
  const bodyEl = document.getElementById("themeSheetBody");
  const toastEl = document.getElementById("themeToast");
  const notifBtn = document.getElementById("themeNotifBtn");
  const notifDot = document.getElementById("themeNotifDot");
  const menuBtn = document.getElementById("themeMenuBtn");

  const activityLog = [];
  let toastTimer = null;

  function showToast(message) {
    if (!toastEl) return;
    toastEl.textContent = message;
    toastEl.classList.add("is-visible");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toastEl.classList.remove("is-visible");
    }, 2600);
  }

  function openSheet(kicker, title, html) {
    if (!sheet || !backdrop) return;
    if (kickerEl) kickerEl.textContent = kicker || "";
    if (titleEl) titleEl.textContent = title || "";
    if (bodyEl) bodyEl.innerHTML = html || "";
    sheet.classList.add("is-open");
    backdrop.classList.add("is-open");
    sheet.setAttribute("aria-hidden", "false");
    backdrop.setAttribute("aria-hidden", "false");
  }

  function closeSheet() {
    if (!sheet || !backdrop) return;
    sheet.classList.remove("is-open");
    backdrop.classList.remove("is-open");
    sheet.setAttribute("aria-hidden", "true");
    backdrop.setAttribute("aria-hidden", "true");
  }

  function logActivity(text) {
    const time = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    activityLog.unshift({ time, text });
    if (activityLog.length > 25) activityLog.pop();
    if (notifDot) notifDot.hidden = false;
  }

  if (closeBtn) closeBtn.addEventListener("click", closeSheet);
  if (backdrop) backdrop.addEventListener("click", closeSheet);
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") closeSheet();
  });

  if (notifBtn) {
    notifBtn.addEventListener("click", () => {
      if (notifDot) notifDot.hidden = true;
      const itemsHtml = activityLog.length
        ? activityLog
            .map(
              (item) =>
                `<div style="padding:10px 12px;margin-bottom:8px;border-radius:14px;background:rgba(255,255,255,0.65);border:1px solid rgba(255,255,255,0.85);font-size:13px;">
                  <div style="font-weight:500;color:#1f2329;">${escapeHtml(item.text)}</div>
                  <div style="font-size:11px;color:#7b8490;margin-top:2px;">${escapeHtml(item.time)}</div>
                </div>`
            )
            .join("")
        : `<p style="color:#5e6773;font-size:13.5px;">No downloads or inspections yet in this session.</p>`;
      openSheet("Session", "Activity Log", itemsHtml);
    });
  }

  if (menuBtn) {
    menuBtn.addEventListener("click", () => {
      const engineBadge = document.getElementById("engineBadge")?.textContent || "Engine: TikWM + yt-dlp";
      openSheet(
        "Engine Info",
        "TikTok Downloader",
        `<div style="display:flex;flex-direction:column;gap:12px;font-size:13.5px;color:#3d4450;">
          <div style="padding:12px 14px;border-radius:16px;background:rgba(255,255,255,0.65);border:1px solid rgba(255,255,255,0.85);">
            <div style="font-weight:600;color:#1f2329;margin-bottom:4px;">Active Engine</div>
            <div>${escapeHtml(engineBadge)}</div>
          </div>
          <div style="padding:12px 14px;border-radius:16px;background:rgba(255,255,255,0.65);border:1px solid rgba(255,255,255,0.85);">
            <div style="font-weight:600;color:#1f2329;margin-bottom:4px;">Supported Formats</div>
            <div>&bull; HD &amp; Standard MP4 (No Watermark)<br/>&bull; Original Audio MP3<br/>&bull; Photo Carousel Slideshow (ZIP)<br/>&bull; Creator Metrics &amp; Caption</div>
          </div>
        </div>`
      );
    });
  }

  function escapeHtml(str) {
    return String(str || "").replace(/[&<>"']/g, (m) => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    }[m]));
  }

  window.AuraThemeUI = {
    toast: showToast,
    openSheet,
    closeSheet,
    logActivity,
  };
})();
