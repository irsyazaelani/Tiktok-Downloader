/**
 * TikTok Downloader Frontend Controller
 * Connects index.html (Aura UI) to Python Flask engine (server.py).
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
    progressFill: document.getElementById("progressFill"),
    progressPct: document.getElementById("progressPct"),
    progressSpeed: document.getElementById("progressSpeed"),
    cancelJobBtn: document.getElementById("cancelJobBtn"),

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

  const MODE_LABELS = {
    video: "No Watermark",
    audio: "Audio MP3",
    slideshow: "Slideshow",
    info: "Creator Info",
  };

  const state = {
    mode: "video",
    currentData: null,
    selectedQuality: null,
    activeJobId: null,
    pollTimer: null,
    history: loadHistory(),
  };

  function toast(msg) {
    if (window.AuraThemeUI && typeof window.AuraThemeUI.toast === "function") {
      window.AuraThemeUI.toast(msg);
    }
  }

  function logActivity(msg) {
    if (window.AuraThemeUI && typeof window.AuraThemeUI.logActivity === "function") {
      window.AuraThemeUI.logActivity(msg);
    }
  }

  function showError(msg) {
    if (!el.errorBanner || !el.errorText) return;
    el.errorText.textContent = msg;
    el.errorBanner.classList.remove("hidden");
  }

  function clearError() {
    if (el.errorBanner) el.errorBanner.classList.add("hidden");
  }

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

  function proxyUrl(rawUrl) {
    if (!rawUrl) return "";
    return `/api/proxy?url=${encodeURIComponent(rawUrl)}`;
  }

  function loadHistory() {
    try {
      return JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
    } catch {
      return [];
    }
  }

  function saveHistory() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state.history.slice(0, 15)));
    } catch {}
  }

  function renderHistory() {
    if (!el.historyList) return;
    el.historyList.innerHTML = "";

    const sorted = [...state.history].sort((a, b) => Number(!!b.pinned) - Number(!!a.pinned));
    sorted.forEach((item) => {
      const row = document.createElement("div");

      const left = document.createElement("div");
      left.style.cssText = "display:flex;align-items:center;gap:12px;min-width:0;flex:1;cursor:pointer;";

      const thumb = document.createElement("img");
      thumb.src = item.cover ? proxyUrl(item.cover) : "";
      thumb.alt = "";
      thumb.onerror = () => { thumb.style.display = "none"; };

      const meta = document.createElement("div");
      meta.style.cssText = "min-width:0;flex:1;";

      const title = document.createElement("div");
      title.style.cssText = "font-weight:500;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;";
      title.textContent = (item.pinned ? "★ " : "") + (item.caption || item.url);

      const sub = document.createElement("div");
      sub.style.cssText = "font-size:12px;color:#5e6773;";
      sub.textContent = `${item.handle || "@tiktok"} • ${item.duration || ""}`;

      meta.appendChild(title);
      meta.appendChild(sub);
      left.appendChild(thumb);
      left.appendChild(meta);
      left.addEventListener("click", () => {
        el.urlInput.value = item.url;
        inspectUrl(item.url);
      });

      const loadBtn = document.createElement("button");
      loadBtn.type = "button";
      loadBtn.textContent = "Load";
      loadBtn.addEventListener("click", () => {
        el.urlInput.value = item.url;
        inspectUrl(item.url);
      });

      row.appendChild(left);
      row.appendChild(loadBtn);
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
        const engines = ["TikWM"];
        if (json.engines && json.engines.ytdlp) engines.push("yt-dlp");
        if (el.engineBadge) el.engineBadge.textContent = `Engine: ${engines.join(" + ")}`;
        return;
      }
    } catch {}
    el.serverDot.className = "status-dot is-offline";
    el.serverStatusText.textContent = "Server offline";
  }

  function pickDefaultQuality(data) {
    const list = data.qualities || [];
    if (!list.length) return null;
    if (state.mode === "audio") {
      return list.find((q) => q.type === "audio") || list[0];
    }
    if (state.mode === "slideshow" || data.is_slideshow) {
      return list.find((q) => q.type === "slideshow") || list[0];
    }
    return list.find((q) => q.id === "hd_nowm") || list.find((q) => q.type === "video") || list[0];
  }

  function renderPreview(data) {
    el.mediaPreviewBox.innerHTML = "";

    if (state.mode === "audio" && data.preview_audio) {
      const wrap = document.createElement("div");
      wrap.style.cssText = "display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;width:100%;height:100%;padding:18px;background:rgba(255,255,255,0.35);";
      if (data.cover) {
        const img = document.createElement("img");
        img.src = proxyUrl(data.cover);
        img.alt = "Audio cover";
        img.style.cssText = "width:150px;height:150px;border-radius:20px;object-fit:cover;box-shadow:0 10px 26px rgba(0,0,0,0.16);";
        wrap.appendChild(img);
      }
      const audio = document.createElement("audio");
      audio.controls = true;
      audio.src = proxyUrl(data.preview_audio);
      wrap.appendChild(audio);
      el.mediaPreviewBox.appendChild(wrap);
      return;
    }

    if (!data.is_slideshow && data.preview_video && state.mode !== "info") {
      const video = document.createElement("video");
      video.controls = true;
      video.playsInline = true;
      video.preload = "metadata";
      if (data.cover) video.poster = proxyUrl(data.cover);
      video.src = proxyUrl(data.preview_video);
      el.mediaPreviewBox.appendChild(video);
      return;
    }

    if (data.cover || (data.images && data.images[0])) {
      const img = document.createElement("img");
      img.src = proxyUrl(data.cover || data.images[0]);
      img.alt = data.caption || "TikTok preview";
      el.mediaPreviewBox.appendChild(img);
    }
  }

  function renderResult(data) {
    state.currentData = data;
    state.selectedQuality = pickDefaultQuality(data);

    el.resultPromptEcho.textContent = data.url;
    el.activeModePill.textContent = data.is_slideshow ? "Slideshow" : (MODE_LABELS[state.mode] || "No Watermark");
    el.stageStatusChip.textContent = `Resolved via ${data.engine}`;

    renderPreview(data);

    el.creatorName.textContent = data.creator?.name || "TikTok Creator";
    el.creatorHandle.textContent = data.creator?.handle || "@creator";
    if (data.creator?.avatar) {
      el.creatorAvatar.src = proxyUrl(data.creator.avatar);
      el.creatorAvatar.style.display = "block";
    } else {
      el.creatorAvatar.style.display = "none";
    }

    el.resultCaption.textContent = data.caption || "No caption";
    el.statViews.textContent = formatCompact(data.stats?.views);
    el.statLikes.textContent = formatCompact(data.stats?.likes);
    el.statDuration.textContent = data.stats?.duration || "--";

    // Quality buttons
    el.qualityGroup.innerHTML = "";
    (data.qualities || []).forEach((q) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "quality-pill" + (state.selectedQuality && state.selectedQuality.id === q.id ? " is-active" : "");
      btn.textContent = q.label;
      btn.addEventListener("click", () => {
        state.selectedQuality = q;
        el.qualityGroup.querySelectorAll("button").forEach((b) => b.classList.remove("is-active"));
        btn.classList.add("is-active");
      });
      el.qualityGroup.appendChild(btn);
    });

    // Slideshow strip
    el.slidesStrip.innerHTML = "";
    if (data.images && data.images.length > 0) {
      data.images.forEach((imgUrl, idx) => {
        const img = document.createElement("img");
        img.src = proxyUrl(imgUrl);
        img.alt = `Slide ${idx + 1}`;
        img.loading = "lazy";
        el.slidesStrip.appendChild(img);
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
    if (!url) {
      showError("Please paste a TikTok link first.");
      el.urlInput.focus();
      return;
    }

    clearError();
    el.loadingPromptEcho.textContent = url;
    el.loadingTitle.textContent = "Fetching TikTok post";
    el.loadingSub.textContent = "Resolving clean HD stream without watermark...";
    el.progressWrap.classList.add("hidden");
    setStage("loading");

    try {
      const res = await fetch("/api/inspect", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url, mode: state.mode }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        throw new Error(json.error || "Could not inspect this TikTok URL.");
      }
      renderResult(json.data);
    } catch (err) {
      setStage("idle");
      showError(err.message || "Failed to connect to Python server.");
    }
  }

  async function startDownload() {
    if (!state.currentData || !state.selectedQuality) return;
    clearError();

    const q = state.selectedQuality;
    el.loadingPromptEcho.textContent = state.currentData.url;
    el.loadingTitle.textContent = `Downloading ${q.label}`;
    el.loadingSub.textContent = "Saving clean file through local Python engine...";
    el.progressWrap.classList.remove("hidden");
    el.progressFill.style.width = "4%";
    el.progressPct.textContent = "0.0%";
    el.progressSpeed.textContent = "Starting...";
    setStage("loading");

    try {
      const res = await fetch("/api/download", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: q.type,
          ext: q.ext,
          media_url: q.url,
          use_ytdlp: Boolean(q.use_ytdlp),
          source_url: state.currentData.url,
          title: state.currentData.caption,
          post_id: state.currentData.id,
          images: state.currentData.images || [],
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        throw new Error(json.error || "Failed to start download.");
      }
      state.activeJobId = json.job_id;
      pollJob(json.job_id);
    } catch (err) {
      setStage("result");
      showError(err.message || "Download failed.");
    }
  }

  function pollJob(jobId) {
    clearInterval(state.pollTimer);
    state.pollTimer = setInterval(async () => {
      try {
        const res = await fetch(`/api/job/${jobId}`);
        const json = await res.json();
        if (!json.ok || !json.job) return;

        const job = json.job;
        const pct = Number(job.pct || 0);
        el.progressFill.style.width = `${pct}%`;
        el.progressPct.textContent = `${pct.toFixed(1)}%`;
        el.progressSpeed.textContent = job.speed || "--";

        if (job.status === "done") {
          clearInterval(state.pollTimer);
          state.activeJobId = null;
          el.savedFileName.textContent = job.filename;
          el.savedFileMeta.textContent = `${job.filesize} • Ready to save`;
          el.saveFileLink.href = job.download_url;
          el.saveFileLink.setAttribute("download", job.filename);
          el.downloadReadyBox.classList.remove("hidden");
          el.stageStatusChip.textContent = "Download Ready";
          setStage("result");
          toast("File ready! Saving to device...");
          logActivity(`Downloaded ${job.filename}`);

          // Trigger browser download automatically
          const a = document.createElement("a");
          a.href = job.download_url;
          a.download = job.filename;
          document.body.appendChild(a);
          a.click();
          a.remove();
        } else if (job.status === "error") {
          clearInterval(state.pollTimer);
          state.activeJobId = null;
          setStage("result");
          showError(job.error || "Download failed.");
        } else if (job.status === "cancelled") {
          clearInterval(state.pollTimer);
          state.activeJobId = null;
          setStage("result");
          toast("Download cancelled");
        }
      } catch {
        clearInterval(state.pollTimer);
        setStage("result");
        showError("Lost connection to Python engine.");
      }
    }, 350);
  }

  async function cancelActiveJob() {
    if (!state.activeJobId) {
      setStage("result");
      return;
    }
    try {
      await fetch(`/api/job/${state.activeJobId}/cancel`, { method: "POST" });
    } catch {}
  }

  async function openDownloadsFolder() {
    try {
      const res = await fetch("/api/open-folder", { method: "POST" });
      const json = await res.json();
      if (json.ok) {
        toast("Opened downloads folder");
      } else {
        toast(json.error || "Could not open folder");
      }
    } catch {
      toast("Server offline");
    }
  }

  // Event listeners
  if (el.modeGrid) {
    el.modeGrid.querySelectorAll(".mode-card").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.mode = btn.dataset.mode || "video";
        el.modeGrid.querySelectorAll(".mode-card").forEach((b) => b.classList.remove("is-active"));
        btn.classList.add("is-active");
        if (el.activeModePill) el.activeModePill.textContent = MODE_LABELS[state.mode] || "No Watermark";
      });
    });
  }

  if (el.pasteBtn) {
    el.pasteBtn.addEventListener("click", async () => {
      try {
        const text = await navigator.clipboard.readText();
        if (text) {
          el.urlInput.value = text.trim();
          toast("Link pasted");
        }
      } catch {
        el.urlInput.focus();
        toast("Press Ctrl+V / Paste in the input box");
      }
    });
  }

  if (el.inspectBtn) {
    el.inspectBtn.addEventListener("click", () => inspectUrl());
  }

  if (el.urlInput) {
    el.urlInput.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        inspectUrl();
      }
    });
  }

  if (el.downloadBtn) el.downloadBtn.addEventListener("click", startDownload);
  if (el.cancelJobBtn) el.cancelJobBtn.addEventListener("click", cancelActiveJob);
  if (el.dismissErrorBtn) el.dismissErrorBtn.addEventListener("click", clearError);

  if (el.resetStageBtn) {
    el.resetStageBtn.addEventListener("click", () => {
      clearInterval(state.pollTimer);
      state.activeJobId = null;
      state.currentData = null;
      clearError();
      el.mediaPreviewBox.innerHTML = "";
      el.downloadReadyBox.classList.add("hidden");
      setStage("idle");
    });
  }

  if (el.pinCurrentBtn) {
    el.pinCurrentBtn.addEventListener("click", () => {
      if (!state.currentData) return;
      addToHistory(state.currentData, true);
      toast("Updated pin");
    });
  }

  if (el.clearHistoryBtn) {
    el.clearHistoryBtn.addEventListener("click", () => {
      state.history = [];
      saveHistory();
      renderHistory();
      toast("History cleared");
    });
  }

  if (el.openFolderBtn) el.openFolderBtn.addEventListener("click", openDownloadsFolder);
  if (el.openSavedFolderBtn) el.openSavedFolderBtn.addEventListener("click", openDownloadsFolder);

  // Init
  renderHistory();
  checkHealth();
  setInterval(checkHealth, 15000);
})();
