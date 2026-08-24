const path = require("path");
const express = require("express");
const multer = require("multer");
const cors = require("cors");
const crypto = require("crypto");
const fs = require("fs");
const { detectFileType } = require("./tools/detect");

const config = require("./config");
const store = require("./store");
const storage = require("./storage");
const queue = require("./queue");
const { recordMetric, snapshot } = require("./metrics");
const { inspectPdf } = require("./tools");

const app = express();
app.use(cors());
app.use(express.json());

// Serve the static frontend from a dedicated public directory.
app.use(express.static(config.publicDir));

store.load();
storage.ensureDirs();

// Defensive: a stray async rejection (e.g. inside a PDF parser worker) must
// never crash the whole API process. Log it and keep serving.
process.on("unhandledRejection", (reason) => {
  console.error("[api] unhandled rejection:", reason);
});

// ---- Rate limiting (per IP, per window) -------------------------------------
// Only write operations (POST/DELETE) are rate-limited. Read-only requests —
// job-status polling (GET /jobs/:id), downloads, and health checks — are exempt
// so that normal polling during long-running jobs cannot exhaust the budget
// and break the user workflow.
const rateBuckets = new Map();
function rateLimit(req, res, next) {
  if (req.method === "GET" || req.method === "HEAD" || req.method === "OPTIONS") {
    return next();
  }
  const ip = req.ip || req.socket.remoteAddress || "unknown";
  const now = Date.now();
  const bucket = rateBuckets.get(ip) || { count: 0, resetAt: now + config.rateLimit.windowMs };
  if (now > bucket.resetAt) {
    bucket.count = 0;
    bucket.resetAt = now + config.rateLimit.windowMs;
  }
  bucket.count++;
  rateBuckets.set(ip, bucket);
  if (bucket.count > config.rateLimit.maxRequests) {
    recordMetric("rateLimited");
    return res.status(429).json({ errorCode: "RATE_LIMITED", message: "Too many requests. Please try again shortly." });
  }
  next();
}
app.use("/api/v1", rateLimit);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: config.limits.maxFileSize, files: 1 },
});

function publicJob(job) {
  const base = {
    id: job.id,
    tool: job.tool,
    status: job.status,
    progress: job.progress || 0,
    createdAt: job.createdAt,
    updatedAt: job.updatedAt,
    expiresAt: job.expiresAt,
  };
  if (job.status === "completed" && job.outputFile) {
    base.resultFileName = job.outputFile.fileName;
    base.resultContentType = job.outputFile.contentType;
    base.resultSize = job.outputFile.size;
    base.downloadUrl = `/api/v1/jobs/${job.id}/download?token=${job.downloadToken}`;
  }
  if (job.status === "failed") {
    base.errorCode = job.errorCode;
    base.message = job.message;
  }
  return base;
}

// ---- Uploads ---------------------------------------------------------------

// Create an upload session, return a short-lived signed upload URL.
app.post("/api/v1/uploads", (req, res) => {
  const { fileName, contentType } = req.body || {};
  const up = store.createUpload({ fileName, contentType });
  res.status(201).json({
    uploadId: up.id,
    uploadUrl: `/api/v1/uploads/${up.id}`,
    method: "POST",
    expiresAt: up.expiresAt,
  });
});

// Receive the file bytes for an upload session.
app.post("/api/v1/uploads/:uploadId", upload.single("file"), async (req, res) => {
  const up = store.getUpload(req.params.uploadId);
  if (!up) return res.status(404).json({ error: "Upload session not found." });
  if (up.expiresAt && Date.now() > up.expiresAt) {
    return res.status(410).json({ error: "Upload session expired." });
  }
  if (!req.file) return res.status(400).json({ error: "No file provided." });

  const detected = detectFileType(req.file.buffer, req.file.originalname || "");
  if (!detected) {
    return res.status(415).json({
      errorCode: "UNSUPPORTED_FILE",
      message: "This file type is not supported for this tool.",
    });
  }

  // Page-count the PDF for the client, but never reject an upload because a
  // strict parser (pdf-lib) cannot digest it. Browsers can render many files
  // that pdf-lib rejects, so we fall back to the tolerant pdf.js parser and
  // only gate on real problems (unsupported type or excessive page count).
  let pageCount = null;
  if (detected.kind === "pdf") {
    const info = await inspectPdf(req.file.buffer);
    pageCount = info.pages === null || info.pages === undefined ? null : info.pages;
    if (pageCount !== null && pageCount > config.limits.maxPages) {
      return res.status(413).json({
        errorCode: "TOO_MANY_PAGES",
        message: `This PDF has more pages than this tool currently supports (max ${config.limits.maxPages}).`,
      });
    }
  }

  storage.saveUpload(up.id, req.file.buffer, detected.ext);
  store.updateUpload(up.id, {
    status: "uploaded",
    fileName: up.fileName || req.file.originalname || `document.${detected.ext}`,
    contentType: detected.contentType,
    ext: detected.ext,
    size: req.file.size,
    pages: pageCount,
  });
  recordMetric("uploadsReceived");
  res.status(201).json({
    fileKey: up.id,
    fileName: up.fileName || req.file.originalname || `document.${detected.ext}`,
    size: req.file.size,
    pages: pageCount,
    contentType: detected.contentType,
  });
});

// Serve the original uploaded file so the browser's built-in PDF viewer can
// render a preview before the user runs a tool. The upload id is a random UUID
// that acts as the access token, and files are subject to the same retention
// window as the rest of the app.
app.get("/api/v1/uploads/:uploadId/file", (req, res) => {
  const up = store.getUpload(req.params.uploadId);
  if (!up || up.status !== "uploaded") {
    return res.status(404).json({ error: "File not found." });
  }
  if (up.expiresAt && Date.now() > up.expiresAt) {
    return res.status(410).json({ error: "File expired." });
  }
  if (req.query.token !== up.id) {
    return res.status(403).json({ error: "Invalid token." });
  }
  const filePath = storage.uploadPath(up.id, up.ext || "bin");
  if (!fs.existsSync(filePath)) {
    return res.status(410).json({ error: "File no longer available." });
  }
  recordMetric("previewsServed");
  res.sendFile(filePath, {
    headers: {
      "Content-Type": up.contentType || "application/octet-stream",
      "Content-Disposition": `inline; filename="${encodeURIComponent(up.fileName || "document.pdf")}"`,
      "Cache-Control": "no-store",
    },
  });
});

// ---- Jobs ------------------------------------------------------------------

app.post("/api/v1/jobs", (req, res) => {
  const { tool, files, options, requestId } = req.body || {};
  if (!tool || !config.supportedTools.includes(tool)) {
    return res.status(400).json({ errorCode: "UNSUPPORTED_TOOL", message: "Unknown or unsupported tool." });
  }
  if (!Array.isArray(files) || files.length === 0) {
    return res.status(400).json({ errorCode: "INVALID_OPTIONS", message: "At least one file is required." });
  }
  if (files.length > config.limits.maxFilesPerJob) {
    return res.status(400).json({ errorCode: "TOO_MANY_FILES", message: `Maximum ${config.limits.maxFilesPerJob} files per job.` });
  }

  // Idempotency: same requestId returns the existing job.
  if (requestId) {
    const existing = store.findByRequestId(requestId);
    if (existing) return res.status(200).json(publicJob(existing));
  }

  let combinedSize = 0;
  let totalPages = 0;
  for (const key of files) {
    const up = store.getUpload(key);
    if (!up || up.status !== "uploaded") {
      return res.status(409).json({ errorCode: "FILE_NOT_READY", message: "One or more files are not uploaded yet." });
    }
    combinedSize += up.size || 0;
    totalPages += up.pages || 0;
  }
  if (combinedSize > config.limits.maxCombinedSize) {
    return res.status(413).json({ errorCode: "COMBINED_TOO_LARGE", message: "Combined file size exceeds the limit." });
  }
  if (totalPages > config.limits.maxPages) {
    return res.status(413).json({ errorCode: "TOO_MANY_PAGES", message: `Total pages exceed the limit (${config.limits.maxPages}).` });
  }

  const now = Date.now();
  const job = {
    id: crypto.randomUUID(),
    tool,
    status: "queued",
    progress: 0,
    requestId: requestId || null,
    inputFiles: files,
    options: options || {},
    createdAt: now,
    updatedAt: now,
    expiresAt: now + config.retentionMs,
  };
  store.createJob(job);
  queue.enqueue(job);
  recordMetric("jobsCreated", tool);
  res.status(201).json(publicJob(job));
});

app.get("/api/v1/jobs/:id", (req, res) => {
  const job = store.getJob(req.params.id);
  if (!job) return res.status(404).json({ error: "Job not found." });
  res.json(publicJob(job));
});

app.delete("/api/v1/jobs/:id", (req, res) => {
  const job = store.getJob(req.params.id);
  if (!job) return res.status(404).json({ error: "Job not found." });
  job.inputFiles.forEach((k) => {
    const up = store.getUpload(k);
    storage.deleteFile(storage.uploadPath(k, up ? up.ext : "bin"));
  });
  if (job.outputFile) storage.deleteFile(storage.resultPath(job.outputFile.key, job.outputFile.ext));
  store.updateJob(job.id, {
    status: "cancelled",
    resultRemoved: true,
  });
  recordMetric("jobsCancelled");
  res.json({ id: job.id, status: "cancelled" });
});

// Download a completed result via a short-lived token.
app.get("/api/v1/jobs/:id/download", (req, res) => {
  const job = store.getJob(req.params.id);
  if (!job) return res.status(404).json({ error: "Job not found." });
  if (job.status !== "completed" || !job.outputFile) {
    return res.status(409).json({ errorCode: "NOT_READY", message: "Result is not available." });
  }
  if (req.query.token !== job.downloadToken) {
    return res.status(403).json({ error: "Invalid or missing download token." });
  }
  if (job.downloadTokenExpiresAt && Date.now() > job.downloadTokenExpiresAt) {
    return res.status(410).json({ error: "Download link expired." });
  }
  if (job.expiresAt && Date.now() > job.expiresAt) {
    return res.status(410).json({ error: "Result expired." });
  }
  const filePath = storage.resultPath(job.outputFile.key, job.outputFile.ext);
  if (!fs.existsSync(filePath)) return res.status(410).json({ error: "Result file no longer available." });
  recordMetric("downloadsServed");
  res.download(filePath, job.outputFile.fileName, (err) => {
    if (err) console.error("[download] stream error:", err.message);
  });
});

// Serve completed result inline for previews.
app.get("/api/v1/jobs/:id/preview", (req, res) => {
  const job = store.getJob(req.params.id);
  if (!job) return res.status(404).json({ error: "Job not found." });
  if (job.status !== "completed" || !job.outputFile) {
    return res.status(409).json({ errorCode: "NOT_READY", message: "Result is not available." });
  }
  if (req.query.token !== job.downloadToken) {
    return res.status(403).json({ error: "Invalid or missing preview token." });
  }
  if (job.downloadTokenExpiresAt && Date.now() > job.downloadTokenExpiresAt) {
    return res.status(410).json({ error: "Preview link expired." });
  }
  if (job.expiresAt && Date.now() > job.expiresAt) {
    return res.status(410).json({ error: "Result expired." });
  }
  const filePath = storage.resultPath(job.outputFile.key, job.outputFile.ext);
  if (!fs.existsSync(filePath)) return res.status(410).json({ error: "Result file no longer available." });
  
  res.setHeader("Content-Type", job.outputFile.contentType || "application/octet-stream");
  res.sendFile(filePath);
});


// ---- Health & metrics ------------------------------------------------------

app.get("/api/v1/health", (req, res) => {
  res.json({
    status: "ok",
    uptime: process.uptime(),
    jobs: store.counts(),
    worker: queue.stats(),
    metrics: snapshot(),
  });
});

// Multer / generic error handler.
app.use((err, req, res, next) => {
  if (err && err.code === "LIMIT_FILE_SIZE") {
    return res.status(413).json({ errorCode: "FILE_TOO_LARGE", message: "This file exceeds the current upload limit." });
  }
  console.error("[api] error:", err);
  res.status(500).json({ errorCode: "SERVICE_UNAVAILABLE", message: "Processing is temporarily unavailable. Please try again shortly." });
});

// ---- Cleanup ---------------------------------------------------------------

const cleanup = setInterval(() => {
  const r = store.expireDue(storage);
  if (r.expired > 0 || r.cleaned > 0) {
    console.log(`[cleanup] expired=${r.expired} filesRemoved=${r.cleaned}`);
    for (let i = 0; i < r.expired; i++) recordMetric("jobsExpired");
  }
}, config.cleanupIntervalMs);

cleanup.unref();

app.listen(config.port, config.host, () => {
  console.log(`Online PDF Tools backend listening on http://${config.host}:${config.port}`);
});