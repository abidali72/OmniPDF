const fs = require("fs");
const crypto = require("crypto");
const { PDFDocument, degrees, StandardFonts, rgb } = require("pdf-lib");
const JSZip = require("jszip");
const config = require("../config");
const store = require("../store");
const storage = require("../storage");
const { recordMetric } = require("../metrics");
const { CONVERT_TOOLS } = require("./convert");

// User-facing error shape. `code` is a stable internal classification.
function ToolError(code, userMessage) {
  const e = new Error(userMessage);
  e.code = code;
  e.userMessage = userMessage;
  return e;
}

function isPdfBuffer(buffer) {
  return buffer.length >= 5 && buffer.toString("latin1", 0, 5) === "%PDF-";
}

// Convert a Node Buffer into a fresh Uint8Array so downstream parsers never
// touch shared ArrayBuffer pooling (keeps memory reads safe and fast).
function bufferToUint8(buffer) {
  return new Uint8Array(buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength));
}

let _unpdfRef = null;
async function getUnpdf() {
  if (!_unpdfRef) _unpdfRef = await import("unpdf");
  return _unpdfRef;
}

// Best-effort PDF page counter.
// 1) pdf-lib is fast but strict — it rejects many real-world PDFs (scans,
//    browser print-to-PDF, some generators) that are still perfectly readable.
// 2) unpdf (pdf.js) is far more tolerant, so we fall back to it before ever
//    labelling a file as corrupt.
// Returns { pages, readableByPdfJs } — both can be null/false for files that no
// parser accepts (genuinely broken or unsupported). Never throws.
async function inspectPdf(buffer) {
  // Fast signature check first.
  if (!isPdfBuffer(buffer)) return { pages: null, readableByPdfJs: false };

  try {
    const doc = await PDFDocument.load(buffer, { ignoreEncryption: true });
    return { pages: doc.getPageCount(), readableByPdfJs: true };
  } catch (err) {
    const msg = String((err && err.message) || "");
    if (/password|encrypt/i.test(msg)) return { pages: null, readableByPdfJs: true };
  }

  try {
    const unpdf = await getUnpdf();
    const doc = await unpdf.getDocumentProxy(bufferToUint8(buffer));
    const n = doc.numPages;
    if (typeof n === "number" && n > 0) return { pages: n, readableByPdfJs: true };
  } catch {
    /* pdf.js rejected the file — genuinely unreadable */
  }
  return { pages: null, readableByPdfJs: false };
}

async function loadPdf(filePath, password) {
  const buf = fs.readFileSync(filePath);
  if (!isPdfBuffer(buf)) {
    throw ToolError("UNSUPPORTED_FILE", "This file type is not supported for this tool.");
  }
  try {
    const opts = { ignoreEncryption: false };
    if (password) opts.password = password;
    const doc = await PDFDocument.load(buf, opts);
    if (doc.getPageCount() === 0) {
      throw ToolError("CORRUPTED_PDF", "We could not read this PDF. Try another file.");
    }
    return doc;
  } catch (err) {
    const msg = String(err.message || "");
    if (/password|encrypt/i.test(msg)) {
      throw ToolError("ENCRYPTED", "This PDF is password protected.");
    }
    // Distinguish a genuinely broken file from one that is readable but uses a
    // structure this editor cannot yet open (pdf.js can still read it).
    const info = await inspectPdf(buf);
    if (info.readableByPdfJs && info.pages) {
      throw ToolError(
        "UNSUPPORTED_FILE",
        "This PDF is readable but its internal structure is not supported for editing yet. Use the read/convert tools instead."
      );
    }
    throw ToolError("CORRUPTED_PDF", "We could not read this PDF. Try another file.");
  }
}

function ok(buffer, ext, fileName, contentType) {
  return { buffer: Buffer.from(buffer), ext, fileName, contentType };
}

// Parse "1-3,5,7-9" into an array of 0-based page indices (deduped, sorted).
function parsePageRanges(spec, pageCount) {
  if (!spec || typeof spec !== "string") {
    throw ToolError("INVALID_OPTIONS", 'A page selection is required (e.g. "1-3,5").');
  }
  const out = new Set();
  for (const part of spec.split(",")) {
    const seg = part.trim();
    if (!seg) continue;
    if (/^\d+$/.test(seg)) {
      const n = Number(seg);
      if (n < 1 || n > pageCount) throw ToolError("INVALID_OPTIONS", `Page ${n} is out of range (1-${pageCount}).`);
      out.add(n - 1);
    } else {
      const m = seg.match(/^(\d+)-(\d+)$/);
      if (!m) throw ToolError("INVALID_OPTIONS", `Invalid page range: "${seg}".`);
      let [a, b] = [Number(m[1]), Number(m[2])];
      if (a > b) [a, b] = [b, a];
      if (a < 1 || b > pageCount) throw ToolError("INVALID_OPTIONS", `Page range ${seg} is out of range (1-${pageCount}).`);
      for (let i = a; i <= b; i++) out.add(i - 1);
    }
  }
  if (out.size === 0) throw ToolError("INVALID_OPTIONS", "No pages selected.");
  return [...out].sort((x, y) => x - y);
}

function resolvePagesOption(pages, pageCount) {
  if (pages === "all" || pages === undefined || pages === null) {
    return [...Array(pageCount).keys()];
  }
  if (Array.isArray(pages)) {
    return pages.map((n) => {
      const i = Number(n) - 1;
      if (i < 0 || i >= pageCount) throw ToolError("INVALID_OPTIONS", `Page ${n} is out of range (1-${pageCount}).`);
      return i;
    });
  }
  // String page-range spec (e.g. "1,3,5-7") — delegate to the shared parser.
  if (typeof pages === "string" && pages.trim() !== "") {
    return parsePageRanges(pages, pageCount);
  }
  throw ToolError("INVALID_OPTIONS", "Invalid pages option.");
}

// ---- Tools -----------------------------------------------------------------
// Each tool is an object with a `run(paths, options, onProgress)` method.

const TOOLS = {
  merge: {
    async run(paths, options, onProgress) {
      if (paths.length < 2) {
        throw ToolError("INVALID_OPTIONS", "Merge requires at least two PDF files.");
      }
      const out = await PDFDocument.create();
      for (let i = 0; i < paths.length; i++) {
        const src = await loadPdf(paths[i]);
        const copied = await out.copyPages(src, src.getPageIndices());
        copied.forEach((pg) => out.addPage(pg));
        if (onProgress) onProgress(Math.round((50 * (i + 1)) / paths.length));
      }
      const bytes = await out.save();
      return ok(bytes, "pdf", "merged.pdf", "application/pdf");
    },
  },

  split: {
    async run(paths, options, onProgress) {
      if (paths.length !== 1) throw ToolError("INVALID_OPTIONS", "Split works on a single PDF.");
      const src = await loadPdf(paths[0]);
      const pageCount = src.getPageCount();
      const ranges = parsePageRanges(options.pages, pageCount);
      if (onProgress) onProgress(30);

      // Group contiguous selected indices into separate output documents.
      const groups = [];
      let cur = [];
      for (const idx of ranges) {
        if (cur.length && idx === cur[cur.length - 1] + 1) cur.push(idx);
        else {
          if (cur.length) groups.push(cur);
          cur = [idx];
        }
      }
      if (cur.length) groups.push(cur);

      if (groups.length === 1) {
        const out = await PDFDocument.create();
        const copied = await out.copyPages(src, groups[0]);
        copied.forEach((pg) => out.addPage(pg));
        const bytes = await out.save();
        if (onProgress) onProgress(90);
        return ok(bytes, "pdf", "split.pdf", "application/pdf");
      }

      const zip = new JSZip();
      for (let g = 0; g < groups.length; g++) {
        const out = await PDFDocument.create();
        const copied = await out.copyPages(src, groups[g]);
        copied.forEach((pg) => out.addPage(pg));
        zip.file(`pages-${groups[g][0] + 1}-${groups[g][groups[g].length - 1] + 1}.pdf`, await out.save());
      }
      const zipBytes = await zip.generateAsync({ type: "uint8array" });
      if (onProgress) onProgress(90);
      return ok(zipBytes, "zip", "split-pages.zip", "application/zip");
    },
  },

  rotate: {
    async run(paths, options, onProgress) {
      if (paths.length !== 1) throw ToolError("INVALID_OPTIONS", "Rotate works on a single PDF.");
      const angle = Number(options.angle) || 90;
      if (![90, 180, 270].includes(angle)) {
        throw ToolError("INVALID_OPTIONS", "Rotation angle must be 90, 180, or 270.");
      }
      const src = await loadPdf(paths[0]);
      const pageCount = src.getPageCount();
      const selected = new Set(resolvePagesOption(options.pages, pageCount));
      const out = await PDFDocument.create();
      const copied = await out.copyPages(src, src.getPageIndices());
      copied.forEach((pg, i) => {
        out.addPage(pg);
        if (selected.has(i)) {
          const current = pg.getRotation().angle;
          pg.setRotation(degrees((current + angle) % 360));
        }
      });
      if (onProgress) onProgress(60);
      const bytes = await out.save();
      return ok(bytes, "pdf", "rotated.pdf", "application/pdf");
    },
  },

  compress: {
    async run(paths, options, onProgress) {
      if (paths.length !== 1) throw ToolError("INVALID_OPTIONS", "Compress works on a single PDF.");
      const src = await loadPdf(paths[0]);
      const out = await PDFDocument.create();
      const copied = await out.copyPages(src, src.getPageIndices());
      copied.forEach((pg) => out.addPage(pg));
      // Strip high-level metadata; object streams already reduce size on save.
      out.setTitle("");
      out.setAuthor("");
      out.setSubject("");
      out.setKeywords([]);
      out.setProducer("");
      out.setCreator("");
      if (onProgress) onProgress(60);
      const bytes = await out.save({ useObjectStreams: true });
      return ok(bytes, "pdf", "compressed.pdf", "application/pdf");
    },
  },

  delete: {
    async run(paths, options, onProgress) {
      if (paths.length !== 1) throw ToolError("INVALID_OPTIONS", "Delete pages works on a single PDF.");
      const src = await loadPdf(paths[0]);
      const pageCount = src.getPageCount();
      const toDelete = new Set(resolvePagesOption(options.pages, pageCount));
      const keep = src.getPageIndices().filter((i) => !toDelete.has(i));
      if (keep.length === 0) throw ToolError("INVALID_OPTIONS", "Cannot delete all pages.");
      const out = await PDFDocument.create();
      const copied = await out.copyPages(src, keep);
      copied.forEach((pg) => out.addPage(pg));
      if (onProgress) onProgress(60);
      const bytes = await out.save();
      return ok(bytes, "pdf", "pages-deleted.pdf", "application/pdf");
    },
  },

  extract: {
    async run(paths, options, onProgress) {
      if (paths.length !== 1) throw ToolError("INVALID_OPTIONS", "Extract works on a single PDF.");
      const src = await loadPdf(paths[0]);
      const pageCount = src.getPageCount();
      const selected = resolvePagesOption(options.pages, pageCount);
      if (selected.length === 0) throw ToolError("INVALID_OPTIONS", "No pages selected.");
      const out = await PDFDocument.create();
      const copied = await out.copyPages(src, selected);
      copied.forEach((pg) => out.addPage(pg));
      if (onProgress) onProgress(60);
      const bytes = await out.save();
      return ok(bytes, "pdf", "extracted.pdf", "application/pdf");
    },
  },

  crop: {
    async run(paths, options, onProgress) {
      if (paths.length !== 1) throw ToolError("INVALID_OPTIONS", "Crop works on a single PDF.");
      const src = await loadPdf(paths[0]);
      const pageCount = src.getPageCount();
      const selected = new Set(resolvePagesOption(options.pages, pageCount));
      const { x, y, width, height } = options;
      if (typeof x !== "number" || typeof y !== "number" || typeof width !== "number" || typeof height !== "number") {
        throw ToolError("INVALID_OPTIONS", "Crop requires x, y, width, and height coordinates.");
      }
      const out = await PDFDocument.create();
      const copied = await out.copyPages(src, src.getPageIndices());
      copied.forEach((pg, i) => {
        out.addPage(pg);
        if (selected.has(i)) {
          const { width: pw, height: ph } = pg.getSize();
          if (x < 0 || y < 0 || width <= 0 || height <= 0 || x + width > pw || y + height > ph) {
            throw ToolError("INVALID_OPTIONS", "Crop coordinates are outside the page bounds.");
          }
          pg.setCropBox(x, y, width, height);
        }
      });
      if (onProgress) onProgress(60);
      const bytes = await out.save();
      return ok(bytes, "pdf", "cropped.pdf", "application/pdf");
    },
  },

  flatten: {
    async run(paths, options, onProgress) {
      if (paths.length !== 1) throw ToolError("INVALID_OPTIONS", "Flatten works on a single PDF.");
      const src = await loadPdf(paths[0]);
      const out = await PDFDocument.create();
      const copied = await out.copyPages(src, src.getPageIndices());
      copied.forEach((pg) => out.addPage(pg));
      // pdf-lib doesn't support full annotation flattening; we re-save which
      // effectively drops unsupported interactive elements in many cases.
      if (onProgress) onProgress(60);
      const bytes = await out.save();
      return ok(bytes, "pdf", "flattened.pdf", "application/pdf");
    },
  },

  number: {
    async run(paths, options, onProgress) {
      if (paths.length !== 1) throw ToolError("INVALID_OPTIONS", "Page numbering works on a single PDF.");
      const src = await loadPdf(paths[0]);
      const pageCount = src.getPageCount();
      const startAt = Number(options.startAt) || 1;
      const position = options.position || "bottom-right";
      const fontSize = Number(options.fontSize) || 12;
      const out = await PDFDocument.create();
      const font = await out.embedFont(StandardFonts.Helvetica);
      const copied = await out.copyPages(src, src.getPageIndices());
      copied.forEach((pg, i) => {
        out.addPage(pg);
        const { width, height } = pg.getSize();
        const text = String(startAt + i);
        const textWidth = font.widthOfTextAtSize(text, fontSize);
        let tx, ty;
        switch (position) {
          case "top-left": tx = 20; ty = height - 20; break;
          case "top-right": tx = width - 20 - textWidth; ty = height - 20; break;
          case "bottom-left": tx = 20; ty = 20; break;
          case "bottom-center": tx = (width - textWidth) / 2; ty = 20; break;
          case "top-center": tx = (width - textWidth) / 2; ty = height - 20; break;
          default: tx = width - 20 - textWidth; ty = 20; break; // bottom-right
        }
        pg.drawText(text, { x: tx, y: ty, size: fontSize, font, color: rgb(0, 0, 0) });
      });
      if (onProgress) onProgress(60);
      const bytes = await out.save();
      return ok(bytes, "pdf", "numbered.pdf", "application/pdf");
    },
  },

  highlight: {
    async run(paths, options, onProgress) {
      if (paths.length !== 1) throw ToolError("INVALID_OPTIONS", "Highlight works on a single PDF.");
      const src = await loadPdf(paths[0]);
      const pageCount = src.getPageCount();
      const selected = new Set(resolvePagesOption(options.pages, pageCount));
      const { x, y, width, height } = options;
      if (typeof x !== "number" || typeof y !== "number" || typeof width !== "number" || typeof height !== "number") {
        throw ToolError("INVALID_OPTIONS", "Highlight requires x, y, width, and height coordinates.");
      }
      const color = options.color || "#FFFF00";
      const c = hexToRgb(color);
      const out = await PDFDocument.create();
      const copied = await out.copyPages(src, src.getPageIndices());
      copied.forEach((pg, i) => {
        out.addPage(pg);
        if (selected.has(i)) {
          pg.drawRectangle({ x, y, width, height, color: rgb(c.r, c.g, c.b), opacity: 0.4 });
        }
      });
      if (onProgress) onProgress(60);
      const bytes = await out.save();
      return ok(bytes, "pdf", "highlighted.pdf", "application/pdf");
    },
  },

  annotate: {
    async run(paths, options, onProgress) {
      if (paths.length !== 1) throw ToolError("INVALID_OPTIONS", "Annotate works on a single PDF.");
      const src = await loadPdf(paths[0]);
      const pageCount = src.getPageCount();
      const selected = new Set(resolvePagesOption(options.pages, pageCount));
      const { x, y, text } = options;
      if (typeof x !== "number" || typeof y !== "number" || !text) {
        throw ToolError("INVALID_OPTIONS", "Annotate requires x, y, and text.");
      }
      const fontSize = Number(options.fontSize) || 12;
      const color = options.color || "#000000";
      const c = hexToRgb(color);
      const out = await PDFDocument.create();
      const font = await out.embedFont(StandardFonts.Helvetica);
      const copied = await out.copyPages(src, src.getPageIndices());
      copied.forEach((pg, i) => {
        out.addPage(pg);
        if (selected.has(i)) {
          pg.drawText(text, { x, y, size: fontSize, font, color: rgb(c.r, c.g, c.b) });
        }
      });
      if (onProgress) onProgress(60);
      const bytes = await out.save();
      return ok(bytes, "pdf", "annotated.pdf", "application/pdf");
    },
  },

  unlock: {
    async run(paths, options, onProgress) {
      if (paths.length !== 1) throw ToolError("INVALID_OPTIONS", "Unlock works on a single PDF.");
      const password = options.password;
      if (!password) throw ToolError("PASSWORD_REQUIRED", "Enter the PDF password to continue.");
      const src = await loadPdf(paths[0], password);
      const out = await PDFDocument.create();
      const copied = await out.copyPages(src, src.getPageIndices());
      copied.forEach((pg) => out.addPage(pg));
      if (onProgress) onProgress(60);
      const bytes = await out.save();
      return ok(bytes, "pdf", "unlocked.pdf", "application/pdf");
    },
  },

  sign: {
    async run(paths, options, onProgress) {
      if (paths.length !== 1) throw ToolError("INVALID_OPTIONS", "Sign works on a single PDF.");
      const src = await loadPdf(paths[0]);
      const pageCount = src.getPageCount();
      const pageIndex = Number(options.page) - 1 || 0;
      if (pageIndex < 0 || pageIndex >= pageCount) throw ToolError("INVALID_OPTIONS", `Page ${options.page} is out of range (1-${pageCount}).`);
      const { x, y, width, height } = options;
      if (typeof x !== "number" || typeof y !== "number" || typeof width !== "number" || typeof height !== "number") {
        throw ToolError("INVALID_OPTIONS", "Sign requires x, y, width, and height for the signature area.");
      }
      const out = await PDFDocument.create();
      const font = await out.embedFont(StandardFonts.Helvetica);
      const copied = await out.copyPages(src, src.getPageIndices());
      copied.forEach((pg, i) => {
        out.addPage(pg);
        if (i === pageIndex) {
          // Draw a signature placeholder box (visual e-signature).
          pg.drawRectangle({ x, y, width, height, borderColor: rgb(0, 0, 0), borderWidth: 1 });
          pg.drawText("Signed", { x: x + 5, y: y + height / 2 - 6, size: 12, font, color: rgb(0, 0, 0) });
        }
      });
      if (onProgress) onProgress(60);
      const bytes = await out.save();
      return ok(bytes, "pdf", "signed.pdf", "application/pdf");
    },
  },

  fill: {
    async run(paths, options, onProgress) {
      if (paths.length !== 1) throw ToolError("INVALID_OPTIONS", "Form filling works on a single PDF.");
      const src = await loadPdf(paths[0]);
      const fields = options.fields;
      if (!fields || typeof fields !== "object") {
        throw ToolError("INVALID_OPTIONS", "Form fields are required.");
      }
      const form = src.getForm();
      for (const [name, value] of Object.entries(fields)) {
        const field = form.getField(name);
        if (!field) throw ToolError("INVALID_OPTIONS", `Form field "${name}" not found.`);
        if (field.constructor.name === "PDFTextField") {
          field.setText(String(value));
        } else if (field.constructor.name === "PDFCheckBox") {
          if (value === true || value === "true" || value === "on") field.check();
          else field.uncheck();
        } else if (field.constructor.name === "PDFRadioGroup") {
          field.select(String(value));
        } else if (field.constructor.name === "PDFDropdown") {
          field.select(String(value));
        } else {
          throw ToolError("INVALID_OPTIONS", `Unsupported form field type for "${name}".`);
        }
      }
      if (onProgress) onProgress(60);
      const bytes = await src.save();
      return ok(bytes, "pdf", "filled.pdf", "application/pdf");
    },
  },

  "create-fillable": {
    async run(paths, options, onProgress) {
      if (paths.length !== 1) throw ToolError("INVALID_OPTIONS", "Create fillable works on a single PDF.");
      const src = await loadPdf(paths[0]);
      const pageCount = src.getPageCount();
      const fields = options.fields;
      if (!Array.isArray(fields) || fields.length === 0) {
        throw ToolError("INVALID_OPTIONS", "At least one form field definition is required.");
      }
      const form = src.getForm();
      for (const f of fields) {
        const { name, type, page, x, y, width, height } = f;
        if (!name || !type || typeof page !== "number" || typeof x !== "number" || typeof y !== "number" || typeof width !== "number" || typeof height !== "number") {
          throw ToolError("INVALID_OPTIONS", "Each field requires name, type, page, x, y, width, height.");
        }
        if (page < 1 || page > pageCount) throw ToolError("INVALID_OPTIONS", `Page ${page} is out of range (1-${pageCount}).`);
        const pg = src.getPage(page - 1);
        switch (type) {
          case "text":
            form.createTextField(name).addToPage(pg, { x, y, width, height });
            break;
          case "checkbox":
            form.createCheckBox(name).addToPage(pg, { x, y, width, height });
            break;
          case "radio":
            form.createRadioGroup(name).addToPage(pg, { x, y, width, height });
            break;
          case "dropdown":
            form.createDropdown(name).addToPage(pg, { x, y, width, height });
            break;
          default:
            throw ToolError("INVALID_OPTIONS", `Unsupported field type "${type}".`);
        }
      }
      if (onProgress) onProgress(60);
      const bytes = await src.save();
      return ok(bytes, "pdf", "fillable.pdf", "application/pdf");
    },
  },

  "add-pages": {
    async run(paths, options, onProgress) {
      if (paths.length < 2) throw ToolError("INVALID_OPTIONS", "Add pages requires at least two files (base + pages to insert).");
      const base = await loadPdf(paths[0]);
      const insertAt = Number(options.insertAt) || 1;
      if (insertAt < 1 || insertAt > base.getPageCount() + 1) {
        throw ToolError("INVALID_OPTIONS", `Insert position ${insertAt} is out of range (1-${base.getPageCount() + 1}).`);
      }
      const out = await PDFDocument.create();
      const basePageCount = base.getPageCount();

      // Build the output in the correct order: pages before insertAt,
      // then inserted pages, then the rest of the base document.
      const beforeIndices = [];
      for (let i = 0; i < insertAt - 1 && i < basePageCount; i++) beforeIndices.push(i);
      const afterIndices = [];
      for (let i = insertAt - 1; i < basePageCount; i++) afterIndices.push(i);

      if (beforeIndices.length > 0) {
        const before = await out.copyPages(base, beforeIndices);
        before.forEach((pg) => out.addPage(pg));
      }

      // Insert pages from subsequent files.
      for (let i = 1; i < paths.length; i++) {
        const src = await loadPdf(paths[i]);
        const copied = await out.copyPages(src, src.getPageIndices());
        copied.forEach((pg) => out.addPage(pg));
      }

      if (afterIndices.length > 0) {
        const after = await out.copyPages(base, afterIndices);
        after.forEach((pg) => out.addPage(pg));
      }

      if (onProgress) onProgress(60);
      const bytes = await out.save();
      return ok(bytes, "pdf", "pages-added.pdf", "application/pdf");
    },
  },

  "pdf-to-text": {
    async run(paths, options, onProgress) {
      if (paths.length !== 1) throw ToolError("INVALID_OPTIONS", "PDF to text works on a single PDF.");
      const src = await loadPdf(paths[0]);
      // pdf-lib doesn't extract text; we return a placeholder with a clear message.
      // In production this would use pdf-parse or similar.
      throw ToolError("NOT_IMPLEMENTED", "Text extraction is not available in this prototype. Use a dedicated OCR service.");
    },
  },

  "pdf-to-jpg": {
    async run(paths, options, onProgress) {
      if (paths.length !== 1) throw ToolError("INVALID_OPTIONS", "PDF to JPG works on a single PDF.");
      throw ToolError("NOT_IMPLEMENTED", "PDF rendering to images is not available in this prototype. Use a dedicated renderer.");
    },
  },

  "pdf-to-png": {
    async run(paths, options, onProgress) {
      if (paths.length !== 1) throw ToolError("INVALID_OPTIONS", "PDF to PNG works on a single PDF.");
      throw ToolError("NOT_IMPLEMENTED", "PDF rendering to images is not available in this prototype. Use a dedicated renderer.");
    },
  },
};

// Real conversion tools (text/Office/HTML/image handling) override the stubs.
Object.assign(TOOLS, CONVERT_TOOLS);

function hexToRgb(hex) {
  const m = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
  if (!m) return { r: 0, g: 0, b: 0 };
  return { r: parseInt(m[1], 16) / 255, g: parseInt(m[2], 16) / 255, b: parseInt(m[3], 16) / 255 };
}

// ---- Job runner ------------------------------------------------------------

async function processJob(job) {
  store.updateJob(job.id, { status: "processing", progress: 5, startedAt: Date.now() });
  const tool = TOOLS[job.tool];
  if (!tool) {
    store.updateJob(job.id, {
      status: "failed",
      errorCode: "UNSUPPORTED_TOOL",
      message: "This tool is not available in the prototype.",
      progress: 100,
    });
    recordMetric("jobsFailed");
    return;
  }
  try {
    const paths = job.inputFiles.map((k) => {
      const up = store.getUpload(k);
      return storage.uploadPath(k, up ? up.ext : "bin");
    });
    const result = await tool.run(paths, job.options || {}, (p) =>
      store.updateJob(job.id, { progress: p })
    );
    storage.saveResult(job.id, result.buffer, result.ext);
    const downloadToken = crypto.randomBytes(16).toString("hex");
    store.updateJob(job.id, {
      status: "completed",
      progress: 100,
      outputFile: {
        key: job.id,
        ext: result.ext,
        fileName: result.fileName,
        size: result.buffer.length,
        contentType: result.contentType,
      },
      downloadToken,
      downloadTokenExpiresAt: Date.now() + config.downloadUrlTtlMs,
      completedAt: Date.now(),
    });
    recordMetric("jobsCompleted");
  } catch (err) {
    console.error("[tools] job", job.id, "failed:", err && err.stack ? err.stack : err);
    store.updateJob(job.id, {
      status: "failed",
      errorCode: err.code || "PROCESSING_FAILED",
      message: err.userMessage || "Processing failed. Please try again.",
      progress: job.progress || 0,
    });
    recordMetric("jobsFailed");
  }
}

module.exports = { TOOLS, processJob, isPdfBuffer, loadPdf, inspectPdf };