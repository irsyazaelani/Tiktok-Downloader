/**
 * TikTok Downloader Frontend Controller — Vercel Direct-Download Edition
 */
(function () {
  const STORAGE_KEY = "aura_tiktok_history_v1";

  const el = {
    serverDot: document.getElementById("serverDot"),
    serverStatusText: document.getElementById("serverStatusText"),
    engineBadge: document.getElementById("engineBadge"),
    openFolderBtn: document.getElementById("openFolderBtn"),
    openSavedFolderBtn: document.getElementById("openSavedFolderBtn"),
    errorBanner: document.getElementById("errorBanner"),
    errorText: document.getElementById("errorText"),
    dismissErrorBtn: document.getElementById("dismissErrorBtn"),
    idleView: document.getElementById("idleView"),
    loadingView: document.getElementById("loadingView"),
    resultView: document.getElementById("resultView"),
    modeGrid: document.getElementById("modeGrid"),
    activeModePill: document.getElementById("activeModePill"),
    stageStatusChip: document.getElementById("stageStatusChip"),
    resetStageBtn: document.getElementById("resetStageBtn"),
    loadingPromptEcho: document.getElementById("loadingPromptEcho"),
    loadingTitle: document.getElementById("loadingTitle"),
    loadingSub: document.getElementById("loadingSub"),
    progressWrap: document.getElementById("progressWrap"),
    resultPromptEcho: document.getElementById("resultPromptEcho"),
    mediaPreviewBox: document.getElementById("mediaPreviewBox"),
    creatorAvatar: document.getElementById("creatorAvatar"),
    creatorName: document.getElementById("creatorName"),
    creatorHandle: document.getElementById("creatorHandle"),
    resultCaption: document.getElementById("resultCaption"),
    statViews: document.getElementById("statViews"),
    statLikes: document.getElementById("statLikes"),
    statDuration: document.getElementById("statDuration"),
    qualityGroup: document.getElementById("qualityGroup"),
    downloadBtn: document.getElementById("downloadBtn"),
    pinCurrentBtn: document.getElementById("pinCurrentBtn"),
    slidesStrip: document.getElementById("slidesStrip"),
    downloadReadyBox: document.getElementById("downloadReadyBox"),
    savedFileName: document.getElementById("savedFileName"),
    savedFileMeta: document.getElementById("savedFileMeta"),
    saveFileLink: document.getElementById("saveFileLink"),
    historyList: document.getElementById("historyList"),
    clearHistoryBtn: document.getElementById("clearHistoryBtn"),
    urlInput: document.getElementById("urlInput"),
    pasteBtn: document.getElementById("pasteBtn"),
    inspectBtn: document.getElementById("inspectBtn"),
  };

  const MODE_LABELS = { video: "No Watermark", audio: "Audio MP3", slideshow: "Slideshow", info: "Creator Info" };
  const state = { mode: "video", currentData: null, selectedQuality: null, history: loadHistory() };

  const toast = (m) => window.AuraThemeUI?.toast?.(m);
  const logActivity = (m) => window.AuraThemeUI?.logActivity?.(m);
  const proxyImg = (u) => (u ? `/api/proxy?url=${encodeURIComponent(u)}` : "");

  function showError(msg) {
    if (!el.errorBanner || !el.errorText) return;
    el.errorText.textContent = msg;
    el.errorBanner.classList.remove("hidden");
  }
  function clearError() { el.errorBanner?.classList.add("hidden"); }

  function setStage(stage) {
    el.idleView.classList.toggle("hidden", stage !== "idle");
    el.loadingView.classList.toggle("hidden", stage !== "loading");
    el.resultView.classList.toggle("hidden", stage !== "result");
  }

  function formatCompact(num) {
    const n = Number(num || 0);
    if (!n) return "--";
    if (n >= 1e6) return (n / 1e6).toFixed(1).replace(/\.0$/, "") + "M";
    if (n >= 1e3) return (n / 1e3).toFixed(1).replace(/\.0$/, "") + "K";
    return String(n);
  }

  function loadHistory() {
    try { return JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]"); } catch { return []; }
  }
  function saveHistory() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state.history.slice(0, 15))); } catch {}
  }

  function renderHistory() {
    if (!el.historyList) return;
    el.historyList.innerHTML = "";
    [...state.history].sort((a, b) => Number(!!b.pinned) - Number(!!a.pinned)).forEach((item) => {
      const row = document.createElement("div");
      const left = document.createElement("div");
      left.style.cssText = "display:flex;align-items:center;gap:12px;min-width:0;flex:1;cursor:pointer;";
      const thumb = document.createElement("img");
      thumb.src = item.cover ? proxyImg(item.cover) : "";
      thumb.alt = "";
      thumb.onerror = () => { thumb.style.display = "none"; };
      const meta = document.createElement("div");
      meta.style.cssText = "min-width:0;flex:1;";
      const title = document.createElement("div");
      title.style.cssText = "font-weight:500;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;";
      title.textContent = (item.pinned ? "★ " : "") + (item.caption || item.url);
      const sub = document.createElement("div");
      sub.style.cssText = "font-size:12px;color:#9aa2b1;";
      sub.textContent = `${item.handle || "@tiktok"} • ${item.duration || ""}`;
      meta.append(title, sub);
      left.append(thumb, meta);
      left.addEventListener("click", () => { el.urlInput.value = item.url; inspectUrl(item.url); });
      const loadBtn = document.createElement("button");
      loadBtn.type = "button";
      loadBtn.textContent = "Load";
      loadBtn.addEventListener("click", () => { el.urlInput.value = item.url; inspectUrl(item.url); });
      row.append(left, loadBtn);
      el.historyList.appendChild(row);
    });
  }

  function addToHistory(data, pinned = false) {
    const existing = state.history.find((h) => h.url === data.url);
    if (existing) {
      if (pinned) existing.pinned = !existing.pinned;
      existing.caption = data.caption;
      existing.cover = data.cover;
    } else {
      state.history.unshift({
        url: data.url,
        caption: data.caption,
        cover: data.cover,
        handle: data.creator?.handle || "@tiktok",
        duration: data.stats?.duration || "",
        pinned: Boolean(pinned),
      });
    }
    saveHistory();
    renderHistory();
    updatePinButton();
  }

  function updatePinButton() {
    if (!el.pinCurrentBtn || !state.currentData) return;
    const found = state.history.find((h) => h.url === state.currentData.url);
    el.pinCurrentBtn.textContent = found && found.pinned ? "Pinned ★" : "Pin";
  }

  async function checkHealth() {
    try {
      const res = await fetch("/api/health");
      const json = await res.json();
      if (json.ok) {
        el.serverDot.className = "status-dot is-online";
        el.serverStatusText.textContent = "Engine ready";
        if (el.engineBadge) el.engineBadge.textContent = "Engine: TikWM (Vercel)";
        return;
      }
    } catch {}
    el.serverDot.className = "status-dot is-offline";
    el.serverStatusText.textContent = "Server offline";
  }

  function pickDefaultQuality(data) {
    const list = data.qualities || [];
    if (!list.length) return null;
    if (state.mode === "audio") return list.find((q) => q.type === "audio") || list[0];
    if (state.mode === "slideshow" || data.is_slideshow) return list.find((q) => q.type === "slideshow") || list[0];
    return list.find((q) => q.id === "hd_nowm") || list.find((q) => q.type === "video") || list[0];
  }

  function renderPreview(data) {
    el.mediaPreviewBox.innerHTML = "";

    if (state.mode === "audio" && data.preview_audio) {
      const wrap = document.createElement("div");
      wrap.style.cssText = "display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;width:100%;height:100%;padding:18px;background:rgba(255,255,255,0.04);";
      if (data.cover) {
        const img = document.createElement("img");
        img.src = proxyImg(data.cover);
        img.style.cssText = "width:150px;height:150px;border-radius:20px;object-fit:cover;box-shadow:0 10px 26px rgba(0,0,0,0.16);";
        wrap.appendChild(img);
      }
      const audio = document.createElement("audio");
      audio.controls = true;
      audio.src = data.preview_audio;
      wrap.appendChild(audio);
      el.mediaPreviewBox.appendChild(wrap);
      return;
    }

    if (!data.is_slideshow && data.preview_video && state.mode !== "info") {
      const video = document.createElement("video");
      video.controls = true;
      video.playsInline = true;
      video.preload = "metadata";
      if (data.cover) video.poster = proxyImg(data.cover);
      video.src = data.preview_video;
      el.mediaPreviewBox.appendChild(video);
      return;
    }

    if (data.cover || data.images?.[0]) {
      const img = document.createElement("img");
      img.src = proxyImg(data.cover || data.images[0]);
      img.alt = data.caption || "TikTok preview";
      el.mediaPreviewBox.appendChild(img);
    }
  }

  function renderResult(data) {
    state.currentData = data;
    state.selectedQuality = pickDefaultQuality(data);

    el.resultPromptEcho.textContent = data.url;
    el.activeModePill.textContent = data.is_slideshow ? "Slideshow" : (MODE_LABELS[state.mode] || "No Watermark");
    el.stageStatusChip.textContent = "Ready to download";
    renderPreview(data);

    el.creatorName.textContent = data.creator?.name || "TikTok Creator";
    el.creatorHandle.textContent = data.creator?.handle || "@creator";
    if (data.creator?.avatar) {
      el.creatorAvatar.src = proxyImg(data.creator.avatar);
      el.creatorAvatar.style.display = "block";
    } else {
      el.creatorAvatar.style.display = "none";
    }

    el.resultCaption.textContent = data.caption || "No caption";
    el.statViews.textContent = formatCompact(data.stats?.views);
    el.statLikes.textContent = formatCompact(data.stats?.likes);
    el.statDuration.textContent = data.stats?.duration || "--";

    el.qualityGroup.innerHTML = "";
    (data.qualities || []).forEach((q) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "quality-pill" + (state.selectedQuality?.id === q.id ? " is-active" : "");
      btn.textContent = q.label;
      btn.addEventListener("click", () => {
        state.selectedQuality = q;
        el.qualityGroup.querySelectorAll("button").forEach((b) => b.classList.remove("is-active"));
        btn.classList.add("is-active");
      });
      el.qualityGroup.appendChild(btn);
    });

    el.slidesStrip.innerHTML = "";
    if (data.images?.length) {
      data.images.forEach((imgUrl, idx) => {
        const a = document.createElement("a");
        a.href = imgUrl;
        a.target = "_blank";
        a.rel = "noopener noreferrer";
        a.download = `tiktok_slide_${idx + 1}.jpg`;
        const img = document.createElement("img");
        img.src = proxyImg(imgUrl);
        img.alt = `Slide ${idx + 1}`;
        img.loading = "lazy";
        a.appendChild(img);
        el.slidesStrip.appendChild(a);
      });
      el.slidesStrip.classList.remove("hidden");
    } else {
      el.slidesStrip.classList.add("hidden");
    }

    el.downloadReadyBox.classList.add("hidden");
    el.downloadBtn.disabled = !(data.qualities && data.qualities.length);
    addToHistory(data, false);
    setStage("result");
    logActivity(`Inspected ${data.creator?.handle || "TikTok post"}`);
  }

  async function inspectUrl(rawUrl) {
    const url = (rawUrl || el.urlInput.value || "").trim();
    if (!url) { showError("Paste link TikTok dulu."); el.urlInput.focus(); return; }
    clearError();
    el.loadingPromptEcho.textContent = url;
    el.loadingTitle.textContent = "Fetching TikTok post";
    el.loadingSub.textContent = "Resolving clean HD stream without watermark...";
    el.progressWrap?.classList.add("hidden");
    setStage("loading");

    try {
      const res = await fetch("/api/inspect", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url, mode: state.mode }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) throw new Error(json.error || "Gagal memproses link TikTok.");
      renderResult(json.data);
    } catch (err) {
      setStage("idle");
      showError(err.message || "Gagal terhubung ke server.");
    }
  }

  function startDownload() {
    if (!state.currentData || !state.selectedQuality) return;
    const q = state.selectedQuality;
    const filename = `tiktok_${state.currentData.id}.${q.ext}`;

    if (q.type === "slideshow" && state.currentData.images?.length) {
      toast(`Membuka ${state.currentData.images.length} slide — klik foto di bawah untuk simpan satu per satu.`);
      el.slidesStrip.scrollIntoView({ behavior: "smooth" });
      return;
    }

    el.savedFileName.textContent = filename;
    el.savedFileMeta.textContent = `${q.label} • Direct CDN`;
    el.saveFileLink.href = q.url;
    el.saveFileLink.target = "_blank";
    el.saveFileLink.rel = "noopener noreferrer";
    el.saveFileLink.setAttribute("download", filename);
    el.downloadReadyBox.classList.remove("hidden");
    el.stageStatusChip.textContent = "Download Ready";

    const a = document.createElement("a");
    a.href = q.url;
    a.target = "_blank";
    a.rel = "noopener noreferrer";
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();

    toast("Mengunduh file...");
    logActivity(`Downloaded ${filename}`);
  }

  el.modeGrid?.querySelectorAll(".mode-card").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.mode = btn.dataset.mode || "video";
      el.modeGrid.querySelectorAll(".mode-card").forEach((b) => b.classList.remove("is-active"));
      btn.classList.add("is-active");
      if (el.activeModePill) el.activeModePill.textContent = MODE_LABELS[state.mode] || "No Watermark";
    });
  });

  el.pasteBtn?.addEventListener("click", async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (text) { el.urlInput.value = text.trim(); toast("Link pasted"); }
    } catch { el.urlInput.focus(); toast("Tekan Ctrl+V di kolom input"); }
  });

  el.inspectBtn?.addEventListener("click", () => inspectUrl());
  el.urlInput?.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); inspectUrl(); } });
  el.downloadBtn?.addEventListener("click", startDownload);
  el.dismissErrorBtn?.addEventListener("click", clearError);

  el.resetStageBtn?.addEventListener("click", () => {
    state.currentData = null;
    clearError();
    el.mediaPreviewBox.innerHTML = "";
    el.downloadReadyBox.classList.add("hidden");
    setStage("idle");
  });

  el.pinCurrentBtn?.addEventListener("click", () => {
    if (!state.currentData) return;
    addToHistory(state.currentData, true);
    toast("Pin diperbarui");
  });

  el.clearHistoryBtn?.addEventListener("click", () => {
    state.history = [];
    saveHistory();
    renderHistory();
    toast("Riwayat dibersihkan");
  });

  const infoCloud = () => toast("Mode Vercel — klik Save to Device untuk menyimpan file.");
  el.openFolderBtn?.addEventListener("click", infoCloud);
  el.openSavedFolderBtn?.addEventListener("click", infoCloud);

  renderHistory();
  checkHealth();
})();
