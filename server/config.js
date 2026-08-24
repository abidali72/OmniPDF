const path = require("path");

module.exports = {
  port: Number(process.env.PORT) || 3000,
  host: process.env.HOST || "127.0.0.1",

  // Frontend static files.
  publicDir: path.join(__dirname, "..", "public"),

  // Local disk "object storage" (private, server-side only).
  storageDir: path.join(__dirname, "..", "storage"),
  dataDir: path.join(__dirname, "..", "data"),

  // Operational limits (tune after measuring worker capacity).
  limits: {
    maxFilesPerJob: 20,
    maxFileSize: 100 * 1024 * 1024, // 100 MB
    maxCombinedSize: 250 * 1024 * 1024, // 250 MB
    maxPages: 500,
  },

  // Lifecycle timings.
  retentionMs: 60 * 60 * 1000, // guest files kept 1 hour
  uploadUrlTtlMs: 10 * 60 * 1000, // signed upload URL valid 10 minutes
  downloadUrlTtlMs: 10 * 60 * 1000, // signed download URL valid 10 minutes

  cleanupIntervalMs: 60 * 1000,
  workerConcurrency: 2,

  // Rate limiting (per IP, per window) — writes only.
  rateLimit: {
    windowMs: 60 * 1000, // 1 minute
    maxRequests: 300, // 300 write requests per minute per IP
  },

  // Job classes: separate queues so expensive jobs don't block simple ones.
  jobClasses: {
    "fast-pdf": ["merge", "split", "rotate", "delete", "extract", "number", "compress", "image-to-pdf", "jpg-to-pdf", "png-to-pdf", "heic-to-pdf"],
    "pdf-edit": ["crop", "flatten", "highlight", "annotate", "fill", "create-fillable", "sign", "add-pages", "unlock"],
    conversion: ["pdf-to-jpg", "pdf-to-png", "pdf-to-text", "pdf-to-word", "pdf-to-excel", "pdf-to-ppt", "pdf-to-pptx", "word-to-pdf", "excel-to-pdf", "ppt-to-pdf", "pptx-to-pdf", "html-to-pdf"],
    ocr: ["ocr"],
    "large-file": [],
  },

  // Map every tool to its job class.
  toolClass: {
    merge: "fast-pdf",
    split: "fast-pdf",
    rotate: "fast-pdf",
    delete: "fast-pdf",
    extract: "fast-pdf",
    number: "fast-pdf",
    compress: "fast-pdf",
    "image-to-pdf": "fast-pdf",
    "jpg-to-pdf": "fast-pdf",
    "png-to-pdf": "fast-pdf",
    "heic-to-pdf": "fast-pdf",
    crop: "pdf-edit",
    flatten: "pdf-edit",
    highlight: "pdf-edit",
    annotate: "pdf-edit",
    fill: "pdf-edit",
    "create-fillable": "pdf-edit",
    sign: "pdf-edit",
    "add-pages": "pdf-edit",
    unlock: "pdf-edit",
    "pdf-to-jpg": "conversion",
    "pdf-to-png": "conversion",
    "pdf-to-text": "conversion",
    "pdf-to-word": "conversion",
    "pdf-to-excel": "conversion",
    "pdf-to-ppt": "conversion",
    "pdf-to-pptx": "conversion",
    "word-to-pdf": "conversion",
    "excel-to-pdf": "conversion",
    "ppt-to-pdf": "conversion",
    "pptx-to-pdf": "conversion",
    "html-to-pdf": "conversion",
    ocr: "ocr",
  },

  // All tools available in this backend.
  supportedTools: [
    "merge", "split", "rotate", "compress", "delete", "extract",
    "crop", "flatten", "highlight", "annotate", "fill", "create-fillable",
    "sign", "add-pages", "unlock", "number",
    "pdf-to-jpg", "pdf-to-png", "pdf-to-text", "pdf-to-word", "pdf-to-excel",
    "pdf-to-ppt", "pdf-to-pptx", "ocr",
    "word-to-pdf", "excel-to-pdf", "ppt-to-pdf", "pptx-to-pdf", "html-to-pdf",
    "image-to-pdf", "jpg-to-pdf", "png-to-pdf", "heic-to-pdf",
  ],

  // Maximum execution time per tool (ms). Jobs exceeding this are marked failed.
  maxExecutionMs: {
    "fast-pdf": 120 * 1000,
    "pdf-edit": 180 * 1000,
    conversion: 240 * 1000,
    ocr: 600 * 1000,
    "large-file": 600 * 1000,
  },
};