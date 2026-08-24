(function () {
  "use strict";

  const API_BASE = "/api/v1";

  // Tool metadata: name, accepted file types, multiple-file support, options UI
  const TOOLS = {
    merge: { title: "Merge PDF", accept: "application/pdf", multiple: true, maxFiles: 20, optionsHtml: "" },
    split: { title: "Split PDF", accept: "application/pdf", multiple: false, optionsHtml: pageRangeOption() },
    rotate: { title: "Rotate PDF", accept: "application/pdf", multiple: false, optionsHtml: `
      <div class="option-row">
        <label for="opt-angle">Angle</label>
        <select id="opt-angle">
          <option value="90">90&deg; clockwise</option>
          <option value="180">180&deg;</option>
          <option value="270">270&deg; clockwise</option>
        </select>
      </div>` },
    compress: { title: "Compress PDF", accept: "application/pdf", multiple: false, optionsHtml: "" },
    delete: { title: "Delete PDF Pages", accept: "application/pdf", multiple: false, optionsHtml: pageRangeOption("Enter pages to delete") },
    extract: { title: "Extract PDF", accept: "application/pdf", multiple: false, optionsHtml: pageRangeOption("Enter pages to extract") },
    crop: { title: "Crop PDF", accept: "application/pdf", multiple: false, optionsHtml: `
      <div class="option-row"><label for="opt-x">X</label><input id="opt-x" type="number" value="50" min="0"></div>
      <div class="option-row"><label for="opt-y">Y</label><input id="opt-y" type="number" value="50" min="0"></div>
      <div class="option-row"><label for="opt-width">Width</label><input id="opt-width" type="number" value="400" min="1"></div>
      <div class="option-row"><label for="opt-height">Height</label><input id="opt-height" type="number" value="500" min="1"></div>
      <div class="option-row"><label for="opt-pages">Pages</label><input id="opt-pages" type="text" value="all" placeholder="all or 1,3,5-7"></div>` },
    flatten: { title: "Flatten PDF", accept: "application/pdf", multiple: false, optionsHtml: "" },
    highlight: { title: "Highlight PDF", accept: "application/pdf", multiple: false, optionsHtml: `
      <div class="option-row"><label for="opt-x">X</label><input id="opt-x" type="number" value="50" min="0"></div>
      <div class="option-row"><label for="opt-y">Y</label><input id="opt-y" type="number" value="50" min="0"></div>
      <div class="option-row"><label for="opt-width">Width</label><input id="opt-width" type="number" value="300" min="1"></div>
      <div class="option-row"><label for="opt-height">Height</label><input id="opt-height" type="number" value="30" min="1"></div>
      <div class="option-row"><label for="opt-pages">Pages</label><input id="opt-pages" type="text" value="all" placeholder="all or 1,3,5-7"></div>` },
    annotate: { title: "Annotate PDF", accept: "application/pdf", multiple: false, optionsHtml: `
      <div class="option-row"><label for="opt-x">X</label><input id="opt-x" type="number" value="50" min="0"></div>
      <div class="option-row"><label for="opt-y">Y</label><input id="opt-y" type="number" value="700" min="0"></div>
      <div class="option-row"><label for="opt-text">Text</label><input id="opt-text" type="text" value="Note"></div>
      <div class="option-row"><label for="opt-pages">Pages</label><input id="opt-pages" type="text" value="all" placeholder="all or 1,3,5-7"></div>` },
    fill: { title: "Fill PDF Form", accept: "application/pdf", multiple: false, optionsHtml: `
      <div class="option-row"><label for="opt-fields">Fields (JSON)</label><textarea id="opt-fields" rows="4" placeholder='{"fieldName": "value"}'></textarea></div>` },
    "create-fillable": { title: "Create Fillable PDF", accept: "application/pdf", multiple: false, optionsHtml: `
      <div class="option-row"><label for="opt-fields">Field definitions (JSON)</label><textarea id="opt-fields" rows="5" placeholder='[{"name":"q1","type":"text","page":1,"x":50,"y":50,"width":200,"height":25}]'></textarea></div>` },
    sign: { title: "Sign PDF", accept: "application/pdf", multiple: false, optionsHtml: `
      <div class="option-row"><label for="opt-x">X</label><input id="opt-x" type="number" value="50" min="0"></div>
      <div class="option-row"><label for="opt-y">Y</label><input id="opt-y" type="number" value="50" min="0"></div>
      <div class="option-row"><label for="opt-width">Width</label><input id="opt-width" type="number" value="150" min="1"></div>
      <div class="option-row"><label for="opt-height">Height</label><input id="opt-height" type="number" value="50" min="1"></div>
      <div class="option-row"><label for="opt-page">Page</label><input id="opt-page" type="number" value="1" min="1"></div>` },
    "add-pages": { title: "Add Pages to PDF", accept: "application/pdf", multiple: true, maxFiles: 20, optionsHtml: `
      <div class="option-row"><label for="opt-insertAt">Insert at page</label><input id="opt-insertAt" type="number" value="1" min="1"></div>
      <p class="hint">First file is the base; subsequent files are inserted.</p>` },
    unlock: { title: "Unlock PDF", accept: "application/pdf", multiple: false, optionsHtml: `
      <div class="option-row"><label for="opt-password">Password</label><input id="opt-password" type="password"></div>` },
    number: { title: "Number PDF Pages", accept: "application/pdf", multiple: false, optionsHtml: `
      <div class="option-row"><label for="opt-startAt">Start number</label><input id="opt-startAt" type="number" value="1"></div>
      <div class="option-row"><label for="opt-position">Position</label>
        <select id="opt-position">
          <option value="bottom-right">Bottom right</option>
          <option value="bottom-left">Bottom left</option>
          <option value="bottom-center">Bottom center</option>
          <option value="top-right">Top right</option>
          <option value="top-left">Top left</option>
          <option value="top-center">Top center</option>
        </select>
      </div>` },
    "pdf-to-jpg": { title: "PDF to JPG", accept: ".pdf,application/pdf", multiple: false, optionsHtml: "" },
    "pdf-to-png": { title: "PDF to PNG", accept: ".pdf,application/pdf", multiple: false, optionsHtml: "" },
    "pdf-to-text": { title: "PDF to Text", accept: ".pdf,application/pdf", multiple: false, optionsHtml: "" },
    "pdf-to-word": { title: "PDF to Word", accept: ".pdf,application/pdf", multiple: false, optionsHtml: "" },
    "pdf-to-excel": { title: "PDF to Excel", accept: ".pdf,application/pdf", multiple: false, optionsHtml: "" },
    "pdf-to-ppt": { title: "PDF to PPT", accept: ".pdf,application/pdf", multiple: false, optionsHtml: "" },
    "pdf-to-pptx": { title: "PDF to PPTX", accept: ".pdf,application/pdf", multiple: false, optionsHtml: "" },
    ocr: { title: "OCR PDF", accept: ".pdf,application/pdf", multiple: false, optionsHtml: "" },
    "word-to-pdf": { title: "Word to PDF", accept: ".doc,.docx,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document", multiple: false, optionsHtml: "" },
    "excel-to-pdf": { title: "Excel to PDF", accept: ".xls,.xlsx,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", multiple: false, optionsHtml: "" },
    "ppt-to-pdf": { title: "PPT to PDF", accept: ".ppt,.pptx,application/vnd.ms-powerpoint,application/vnd.openxmlformats-officedocument.presentationml.presentation", multiple: false, optionsHtml: "" },
    "pptx-to-pdf": { title: "PPTX to PDF", accept: ".ppt,.pptx,application/vnd.ms-powerpoint,application/vnd.openxmlformats-officedocument.presentationml.presentation", multiple: false, optionsHtml: "" },
    "html-to-pdf": { title: "HTML to PDF", accept: ".html,.htm,.txt,text/html,text/plain", multiple: false, optionsHtml: "" },
    "image-to-pdf": { title: "Image to PDF", accept: "image/*,.jpg,.jpeg,.png,.gif,.webp,.heic", multiple: true, maxFiles: 20, optionsHtml: "" },
    "jpg-to-pdf": { title: "JPG to PDF", accept: "image/jpeg,.jpg,.jpeg", multiple: false, optionsHtml: "" },
    "png-to-pdf": { title: "PNG to PDF", accept: "image/png,.png", multiple: false, optionsHtml: "" },
    "heic-to-pdf": { title: "HEIC to PDF", accept: ".heic,.heif,image/heic,image/heif", multiple: false, optionsHtml: "" }
  };

  function pageRangeOption(label) {
    return `<div class="option-row"><label for="opt-pages">${label || "Pages"}</label><input id="opt-pages" type="text" placeholder="1-3,5,7-9"></div>`;
  }

  const $toolPage = document.getElementById("toolPage");
  const urlParams = new URLSearchParams(window.location.search);
  const toolId = urlParams.get("tool") || "merge";
  const tool = TOOLS[toolId];

  if (!tool) {
    $toolPage.innerHTML = `
      <div class="tool-head">
        <h1>Unknown Tool</h1>
        <p>This tool is not available.</p>
        <a class="choose-btn" href="index.html">Back to all tools</a>
      </div>`;
    return;
  }

  // ---------------------------------------------------------------- Render UI
  $toolPage.innerHTML = `
    <div class="tool-head">
      <h1>${tool.title}</h1>
      <p>Upload ${tool.multiple ? "PDF files" : "a file"} to preview it, configure options, and download the result.</p>
    </div>

    <div class="tool-body">
      <section class="upload-card">
        <div class="drop-zone" id="dropZone">
          <input type="file" id="fileInput" ${tool.multiple ? "multiple" : ""} accept="${tool.accept}" hidden />
          <svg viewBox="0 0 24 24" width="42" height="42" aria-hidden="true"><path d="M12 16V4m0 0 4 4m-4-4-4 4" fill="none" stroke="#3478E5" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/><path d="M4 16v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2" fill="none" stroke="#3478E5" stroke-width="1.8" stroke-linecap="round"/></svg>
          <button class="choose-btn" id="chooseBtn" type="button">Choose ${tool.multiple ? "files" : "a file"}</button>
          <p class="hint">or drop ${tool.multiple ? "files" : "a file"} here</p>
        </div>
        <div class="file-list" id="fileList"></div>
      </section>

      <section class="preview-panel" id="previewPanel" hidden>
        <div class="preview-head">
          <h2>Preview</h2>
          <div class="preview-head-actions">
            <span class="preview-name" id="previewName"></span>
            <button class="preview-toggle" id="previewToggle" type="button" aria-expanded="true">Hide</button>
          </div>
        </div>
        <div class="preview-frame-wrap" id="previewWrap">
          <iframe class="preview-frame" id="previewFrame" title="PDF preview" loading="lazy"></iframe>
        </div>
      </section>

      <section class="options-card" id="optionsCard" hidden>
        <h2>Options</h2>
        ${tool.optionsHtml || `<p class="hint">No options needed — just click the button below.</p>`}
      </section>

      <div class="status-area" id="statusArea" hidden>
        <div class="upload-status">
          <span class="spinner" aria-hidden="true"></span>
          <span id="statusText">Uploading…</span>
        </div>
        <div class="progress-wrap">
          <div class="progress-bar"><span id="progressFill"></span></div>
          <span class="progress-label" id="progressLabel">0%</span>
        </div>
      </div>

      <div class="result" id="result" hidden>
        <div class="result-icon">&#10003;</div>
        <p class="result-title">Ready!</p>
        <a class="download-btn" id="downloadBtn">Download Result</a>
        <button class="reset-btn" id="resetBtn" type="button">Start over</button>
        <div class="result-preview" id="resultPreview" hidden>
          <h3>Result Preview</h3>
          <div class="result-preview-content" id="resultPreviewContent"></div>
        </div>
      </div>

      <p class="error-msg" id="errorMsg" hidden></p>

      <button class="process-btn" id="processBtn" type="button">Process File${tool.multiple ? "s" : ""}</button>
    </div>`;

  // ---------------------------------------------------------------- Elements
  const $fileInput = document.getElementById("fileInput");
  const $chooseBtn = document.getElementById("chooseBtn");
  const $dropZone = document.getElementById("dropZone");
  const $fileList = document.getElementById("fileList");
  const $optionsCard = document.getElementById("optionsCard");
  const $statusArea = document.getElementById("statusArea");
  const $statusText = document.getElementById("statusText");
  const $progressFill = document.getElementById("progressFill");
  const $progressLabel = document.getElementById("progressLabel");
  const $processBtn = document.getElementById("processBtn");
  const $errorMsg = document.getElementById("errorMsg");
  const $result = document.getElementById("result");
  const $downloadBtn = document.getElementById("downloadBtn");
  const $resetBtn = document.getElementById("resetBtn");
  const $previewPanel = document.getElementById("previewPanel");
  const $previewFrame = document.getElementById("previewFrame");
  const $previewName = document.getElementById("previewName");
  const $previewToggle = document.getElementById("previewToggle");
  const $previewWrap = document.getElementById("previewWrap");
  const $resultPreview = document.getElementById("resultPreview");
  const $resultPreviewContent = document.getElementById("resultPreviewContent");

  let selectedFiles = [];
  let fileKeys = [];
  let uploadMeta = []; // { key, name, size, contentType, pages } per uploaded file

  // ---------------------------------------------------------------- Helpers
  function showError(msg) {
    $errorMsg.textContent = msg;
    $errorMsg.hidden = false;
  }
  function clearError() { $errorMsg.hidden = true; }

  function setStatus(text, show) {
    $statusText.textContent = text;
    $statusArea.hidden = !show;
    if (show) {
      $statusArea.querySelector(".upload-status").style.display = "flex";
    }
  }

  function setProgress(pct) {
    $progressFill.style.width = Math.round(pct) + "%";
    $progressLabel.textContent = Math.round(pct) + "%";
  }

  function updateFileList() {
    $fileList.innerHTML = "";
    selectedFiles.forEach((f, i) => {
      const row = document.createElement("div");
      row.className = "file-row";
      row.innerHTML = `
        <span class="file-name">${escapeHtml(f.name)}</span>
        <span class="file-size">${formatSize(f.size)}</span>
        <button class="remove-file" data-i="${i}" type="button" aria-label="Remove ${escapeHtml(f.name)}">&times;</button>`;
      const meta = uploadMeta[i];
      if (meta && canPreview(meta)) {
        const pv = document.createElement("button");
        pv.type = "button";
        pv.className = "preview-file-btn";
        pv.textContent = "Preview";
        pv.setAttribute("aria-label", `Preview ${escapeHtml(f.name)}`);
        pv.addEventListener("click", () => openPreview(meta));
        row.insertBefore(pv, row.querySelector(".remove-file"));
      }
      row.querySelector(".remove-file").addEventListener("click", () => {
        selectedFiles.splice(i, 1);
        fileKeys.splice(i, 1);
        uploadMeta.splice(i, 1);
        updateFileList();
        $optionsCard.hidden = selectedFiles.length === 0;
        if (selectedFiles.length === 0) closePreview();
      });
      $fileList.appendChild(row);
    });
    $optionsCard.hidden = selectedFiles.length === 0;
    $processBtn.disabled = selectedFiles.length === 0;
  }

  function canPreview(m) {
    return !!m && (m.contentType === "application/pdf" || /\.pdf$/i.test(m.name || ""));
  }

  function openPreview(m) {
    if (!m || !canPreview(m)) return;
    $previewFrame.src = API_BASE + "/uploads/" + m.key + "/file?token=" + m.key;
    $previewName.textContent = m.name + (m.pages ? ` · ${m.pages} page${m.pages === 1 ? "" : "s"}` : "");
    $previewPanel.hidden = false;
    $previewWrap.hidden = false;
    $previewToggle.textContent = "Hide";
    $previewToggle.setAttribute("aria-expanded", "true");
  }

  function closePreview() {
    $previewPanel.hidden = true;
    $previewFrame.removeAttribute("src");
    $previewName.textContent = "";
  }

  function escapeHtml(s) {
    // Build the replacement strings via fromCharCode so the auto-formatter
    // cannot mangle HTML entities inside string literals.
    const amp = String.fromCharCode(38) + "amp;";
    const lt = String.fromCharCode(38) + "lt;";
    const gt = String.fromCharCode(38) + "gt;";
    const quot = String.fromCharCode(38) + "quot;";
    const apos = String.fromCharCode(38) + "#39;";
    return String(s).replace(/[&<>"']/g, (c) => {
      switch (c) {
        case String.fromCharCode(38): return amp;
        case String.fromCharCode(60): return lt;
        case String.fromCharCode(62): return gt;
        case String.fromCharCode(34): return quot;
        case String.fromCharCode(39): return apos;
        default: return c;
      }
    });
  }

  function formatSize(bytes) {
    if (bytes < 1024) return bytes + " B";
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + " KB";
    return (bytes / (1024 * 1024)).toFixed(1) + " MB";
  }

  function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }

  function readOptions() {
    const options = {};
    const numeric = ["opt-x", "opt-y", "opt-width", "opt-height", "opt-page", "opt-startAt", "opt-angle", "opt-insertAt"];
    numeric.forEach((id) => {
      const el = document.getElementById(id);
      if (el && el.value) options[id.replace("opt-", "")] = Number(el.value);
    });
    const str = ["opt-pages", "opt-text", "opt-password", "opt-position"];
    str.forEach((id) => {
      const el = document.getElementById(id);
      if (el && el.value.trim()) options[id.replace("opt-", "")] = el.value.trim();
    });
    const sel = document.getElementById("opt-angle");
    if (sel) options.angle = Number(sel.value);
    const pos = document.getElementById("opt-position");
    if (pos) options.position = pos.value;
    const fieldsJson = document.getElementById("opt-fields");
    if (fieldsJson && fieldsJson.value.trim()) {
      try {
        options.fields = JSON.parse(fieldsJson.value);
      } catch (_) {
        throw new Error("Fields must be valid JSON.");
      }
    }
    return options;
  }

  // ---------------------------------------------------------------- Upload
  async function uploadFiles(files) {
    if (!files || !files.length) return;
    selectedFiles = Array.prototype.slice.call(files);
    fileKeys = [];
    uploadMeta = [];
    updateFileList();
    clearError();
    setStatus("Uploading…", true);

    try {
      for (let i = 0; i < selectedFiles.length; i++) {
        const file = selectedFiles[i];
        setStatus(`Uploading ${file.name} (${i + 1}/${selectedFiles.length})…`, true);
        const up = await fetch(API_BASE + "/uploads", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ fileName: file.name, contentType: file.type || "application/octet-stream" }),
        });
        if (!up.ok) throw new Error("Failed to start upload session.");
        const upData = await up.json();

        const fd = new FormData();
        fd.append("file", file, file.name);
        const uploadResp = await fetch(upData.uploadUrl, {
          method: "POST",
          body: fd,
        });
        if (!uploadResp.ok) {
          let msg = "File upload failed.";
          try { msg = (await uploadResp.json()).message || msg; } catch (_) {}
          throw new Error(msg);
        }
        const upBody = await uploadResp.json();
        fileKeys.push(upBody.fileKey);
        uploadMeta.push({
          key: upBody.fileKey,
          name: upBody.fileName || file.name,
          size: upBody.size || file.size,
          contentType: upBody.contentType || file.type,
          pages: upBody.pages != null ? upBody.pages : null,
        });
      }
      uploadMeta.length && updateFileList();
      setStatus("Files uploaded!", true);
      await sleep(700);
      setStatus("", false);
      // Open the in-browser preview automatically for reading before editing.
      const firstPdf = uploadMeta.find(canPreview);
      if (firstPdf) openPreview(firstPdf);
    } catch (err) {
      console.error("[tool] upload failed:", err);
      setStatus("", false);
      showError(err.message || "File upload failed.");
      // Allow retry by re-enabling, but discard partial upload keys.
      fileKeys = [];
      uploadMeta = [];
      closePreview();
      $processBtn.disabled = false;
    }
  }

  // ---------------------------------------------------------------- Process
  async function startProcessing() {
    clearError();
    if (!fileKeys.length) {
      showError("Please choose a file first.");
      return;
    }
    let options = {};
    try {
      options = readOptions();
    } catch (err) {
      showError(err.message);
      return;
    }

    $processBtn.disabled = true;
    setStatus("Starting job…", true);
    setProgress(0);

    try {
      const resp = await fetch(API_BASE + "/jobs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tool: toolId, files: fileKeys, options }),
      });
      if (!resp.ok) {
        let msg = "Failed to create job.";
        try { msg = (await resp.json()).message || msg; } catch (_) {}
        throw new Error(msg);
      }
      const job = await resp.json();
      await pollJob(job.id);
    } catch (err) {
      setStatus("", false);
      showError(err.message || "Processing failed.");
      $processBtn.disabled = false;
    }
  }

  async function pollJob(jobId) {
    setStatus("Processing…", false);
    $statusArea.querySelector(".upload-status").style.display = "none";
    $statusArea.hidden = false;
    setProgress(0);

    while (true) {
      const resp = await fetch(API_BASE + "/jobs/" + jobId);
      if (!resp.ok) throw new Error("Failed to fetch job status.");
      const job = await resp.json();
      setProgress(job.progress || 0);

      if (job.status === "completed") {
        $statusArea.hidden = true;
        $downloadBtn.href = job.downloadUrl;
        $result.hidden = false;
        showResultPreview(job);
        return;
      }
      if (job.status === "failed") {
        $statusArea.hidden = true;
        throw new Error(job.message || "Processing failed. Please try again.");
      }
      await sleep(1000);
    }
  }

  // ---------------------------------------------------------------- Events
  $chooseBtn.addEventListener("click", () => $fileInput.click());
  $fileInput.addEventListener("change", (e) => uploadFiles(e.target.files));
  $dropZone.addEventListener("dragover", (e) => { e.preventDefault(); e.dataTransfer.dropEffect = "copy"; });
  $dropZone.addEventListener("dragenter", (e) => { e.preventDefault(); $dropZone.classList.add("dragging"); });
  $dropZone.addEventListener("dragleave", () => $dropZone.classList.remove("dragging"));
  $dropZone.addEventListener("drop", (e) => {
    e.preventDefault();
    $dropZone.classList.remove("dragging");
    uploadFiles(e.dataTransfer.files);
  });
  $processBtn.addEventListener("click", startProcessing);
  $previewToggle.addEventListener("click", () => {
    const hidden = !$previewWrap.hidden;
    $previewWrap.hidden = hidden;
    $previewToggle.textContent = hidden ? "Show" : "Hide";
    $previewToggle.setAttribute("aria-expanded", String(!hidden));
  });
  $resetBtn.addEventListener("click", () => {
    selectedFiles = [];
    fileKeys = [];
    uploadMeta = [];
    $result.hidden = true;
    $errorMsg.hidden = true;
    $statusArea.hidden = true;
    $fileInput.value = "";
    if ($resultPreview) {
      $resultPreview.hidden = true;
      $resultPreviewContent.innerHTML = "";
    }
    closePreview();
    updateFileList();
  });

  async function showResultPreview(job) {
    if (!$resultPreview || !$resultPreviewContent) return;
    $resultPreview.hidden = true;
    $resultPreviewContent.innerHTML = '<div class="preview-loading-wrap"><span class="spinner inline-spinner"></span> Generating preview...</div>';

    const ext = job.outputFile.ext;
    const previewUrl = `${API_BASE}/jobs/${job.id}/preview?token=${job.downloadToken}`;

    try {
      // 1. Text or OCR files
      if (ext === "txt") {
        $resultPreview.hidden = false;
        const txtResp = await fetch(previewUrl);
        if (!txtResp.ok) throw new Error("Failed to load text preview.");
        const text = await txtResp.text();
        
        $resultPreviewContent.innerHTML = `
          <div class="text-preview-wrap">
            <button class="copy-btn" id="copyTextBtn" type="button">Copy text</button>
            <textarea class="text-preview-box" readonly></textarea>
          </div>`;
        $resultPreviewContent.querySelector(".text-preview-box").value = text;
          
        document.getElementById("copyTextBtn").addEventListener("click", () => {
          navigator.clipboard.writeText(text);
          const btn = document.getElementById("copyTextBtn");
          btn.textContent = "Copied!";
          setTimeout(() => { btn.textContent = "Copy text"; }, 2000);
        });
        return;
      }

      // 2. Single-page image (JPG/PNG)
      if (ext === "jpg" || ext === "png") {
        $resultPreview.hidden = false;
        $resultPreviewContent.innerHTML = `
          <div class="image-preview-wrap">
            <img class="image-preview-img" src="${previewUrl}" alt="Result Page" />
          </div>`;
        return;
      }

      // 3. Multi-page image (ZIP)
      if (ext === "zip" && (job.tool.includes("jpg") || job.tool.includes("png") || job.tool.includes("raster"))) {
        $resultPreview.hidden = false;
        // Dynamically load JSZip if not present
        if (!window.JSZip) {
          $resultPreviewContent.innerHTML = '<div class="preview-loading-wrap"><span class="spinner inline-spinner"></span> Loading zip engine...</div>';
          await new Promise((resolve, reject) => {
            const script = document.createElement("script");
            script.src = "https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js";
            script.onload = resolve;
            script.onerror = () => reject(new Error("Failed to load JSZip."));
            document.head.appendChild(script);
          });
        }

        $resultPreviewContent.innerHTML = '<div class="preview-loading-wrap"><span class="spinner inline-spinner"></span> Extracting images...</div>';
        const zipResp = await fetch(previewUrl);
        if (!zipResp.ok) throw new Error("Failed to load zip archive.");
        const zipData = await zipResp.arrayBuffer();
        
        const zip = await JSZip.loadAsync(zipData);
        const imgFiles = [];
        zip.forEach((relPath, file) => {
          if (/\.(png|jpg|jpeg)$/i.test(relPath)) imgFiles.push(file);
        });
        imgFiles.sort((a, b) => a.name.localeCompare(b.name));

        if (imgFiles.length === 0) {
          $resultPreviewContent.textContent = "No preview images found in archive.";
          return;
        }

        const gallery = document.createElement("div");
        gallery.className = "image-gallery";

        for (const file of imgFiles) {
          const blob = await file.async("blob");
          const objectUrl = URL.createObjectURL(blob);

          const item = document.createElement("div");
          item.className = "gallery-item";
          item.innerHTML = `
            <img class="gallery-img" src="${objectUrl}" alt="${escapeHtml(file.name)}" />
            <span class="gallery-label">${escapeHtml(file.name.replace(/\.[^.]+$/, ""))}</span>`;
          gallery.appendChild(item);
        }

        $resultPreviewContent.innerHTML = "";
        $resultPreviewContent.appendChild(gallery);
        return;
      }

      // 4. Default preview (for PDF/Office results)
      if (ext === "pdf") {
        $resultPreview.hidden = false;
        $resultPreviewContent.innerHTML = `
          <div class="pdf-preview-wrap">
            <iframe class="preview-frame" src="${previewUrl}" title="Result Preview" loading="lazy"></iframe>
          </div>`;
        return;
      }
      
      // Fallback: no preview option
      $resultPreview.hidden = true;

    } catch (err) {
      console.error("[preview] failed to render preview:", err);
      $resultPreviewContent.innerHTML = `<span class="preview-error">Preview is not available. Please download the file directly.</span>`;
    }
  }
})();