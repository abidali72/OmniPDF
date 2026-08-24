const fs = require("fs");
const os = require("os");
const path = require("path");
const { execFile } = require("child_process");
const { PDFDocument, StandardFonts, rgb } = require("pdf-lib");
const JSZip = require("jszip");
const ExcelJS = require("exceljs");
const PptxGenJS = require("pptxgenjs");
const { Document, Packer, Paragraph, TextRun } = require("docx");
const mammoth = require("mammoth");
const { createCanvas, loadImage } = require("@napi-rs/canvas");

// ---- Engine detection (external binaries, optional at runtime) --------------

function which(cmd) {
  try {
    const out = require("child_process")
      .execSync(`where ${cmd}`, { stdio: ["ignore", "pipe", "ignore"] })
      .toString()
      .trim()
      .split(/\r?\n/)[0]
      .trim();
    return out || null;
  } catch {
    return null;
  }
}

const ENGINES = {
  soffice: which("soffice") || which("libreoffice"),
  gs: which("gswin64c") || which("gs") || which("gswin32c"),
  tesseract: which("tesseract"),
};

function run(cmd, args, timeoutMs = 240000) {
  return new Promise((resolve, reject) => {
    const child = execFile(cmd, args, { timeout: timeoutMs, windowsHide: true }, (err, stdout, stderr) => {
      if (err) return reject(Object.assign(err, { stdout, stderr }));
      resolve({ stdout, stderr });
    });
  });
}

function ok(buffer, ext, fileName, contentType) {
  return { buffer: Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer), ext, fileName, contentType };
}

// Modern PDF text extraction
let _unpdf = null;
async function getUnpdf() {
  if (!_unpdf) _unpdf = await import("unpdf");
  return _unpdf;
}

async function parsePdf(filePath) {
  const { extractText } = await getUnpdf();
  const { text } = await extractText(new Uint8Array(fs.readFileSync(filePath)), { mergePages: true });
  return { text: text || "" };
}

// ---- Helpers for generating PDF from text / tables / slides -----------------

async function createPdfFromTextLines(lines, documentTitle = "") {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const fontBold = await doc.embedFont(StandardFonts.HelveticaBold);

  const pageWidth = 612;
  const pageHeight = 792;
  const margin = 50;
  const contentWidth = pageWidth - margin * 2;
  const fontSize = 11;
  const lineHeight = 16;
  const maxY = pageHeight - margin;
  const minY = margin + 20;

  let page = doc.addPage([pageWidth, pageHeight]);
  let y = maxY;

  if (documentTitle) {
    page.drawText(documentTitle, { x: margin, y, size: 18, font: fontBold, color: rgb(0.1, 0.1, 0.1) });
    y -= 26;
    page.drawLine({
      start: { x: margin, y },
      end: { x: pageWidth - margin, y },
      thickness: 1,
      color: rgb(0.8, 0.8, 0.8),
    });
    y -= 18;
  }

  function wrapText(text, maxWidth, f, size) {
    const words = text.split(/\s+/);
    const wrapped = [];
    let currentLine = "";
    for (const word of words) {
      if (!word) continue;
      const testLine = currentLine ? currentLine + " " + word : word;
      const w = f.widthOfTextAtSize(testLine, size);
      if (w > maxWidth && currentLine) {
        wrapped.push(currentLine);
        currentLine = word;
      } else {
        currentLine = testLine;
      }
    }
    if (currentLine) wrapped.push(currentLine);
    return wrapped.length ? wrapped : [""];
  }

  for (const rawLine of lines) {
    const wrappedLines = wrapText(rawLine || " ", contentWidth, font, fontSize);
    for (const line of wrappedLines) {
      if (y < minY) {
        page = doc.addPage([pageWidth, pageHeight]);
        y = maxY;
      }
      if (line.trim()) {
        page.drawText(line, { x: margin, y, size: fontSize, font, color: rgb(0.15, 0.15, 0.15) });
      }
      y -= lineHeight;
    }
    if (!rawLine.trim()) y -= 6; // Extra space after empty lines (paragraphs)
  }

  // Draw footer page numbers
  const totalPages = doc.getPageCount();
  const pages = doc.getPages();
  for (let i = 0; i < totalPages; i++) {
    const p = pages[i];
    const footerText = `Page ${i + 1} of ${totalPages}`;
    const textWidth = font.widthOfTextAtSize(footerText, 9);
    p.drawText(footerText, {
      x: (pageWidth - textWidth) / 2,
      y: 25,
      size: 9,
      font,
      color: rgb(0.5, 0.5, 0.5),
    });
  }

  return await doc.save();
}

// ---- PDF -> Text ------------------------------------------------------------

async function pdfToText(filePath) {
  const data = await parsePdf(filePath);
  const text = data.text || "";
  return ok(Buffer.from(text, "utf8"), "txt", "extracted.txt", "text/plain");
}

// ---- PDF -> Word (docx) ----------------------------------------------------

async function pdfToWord(filePath) {
  const data = await parsePdf(filePath);
  const lines = (data.text || "").split(/\r?\n/);
  const children = (lines.length ? lines : [" "]).map(
    (line) => new Paragraph({ children: [new TextRun(line || " ")] })
  );
  const doc = new Document({ sections: [{ children }] });
  const buffer = await Packer.toBuffer(doc);
  return ok(buffer, "docx", "converted.docx", "application/vnd.openxmlformats-officedocument.wordprocessingml.document");
}

// ---- PDF -> Excel (xlsx) ---------------------------------------------------

async function pdfToExcel(filePath) {
  const data = await parsePdf(filePath);
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Sheet1");
  (data.text || "").split(/\r?\n/).forEach((line) => {
    if (line.includes("\t")) {
      ws.addRow(line.split("\t"));
    } else if (line.includes(",")) {
      ws.addRow(line.split(","));
    } else {
      ws.addRow([line]);
    }
  });
  const buffer = await wb.xlsx.writeBuffer();
  return ok(buffer, "xlsx", "converted.xlsx", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
}

// ---- PDF -> PowerPoint (pptx) ----------------------------------------------

async function pdfToPptx(filePath) {
  const data = await parsePdf(filePath);
  const pptx = new PptxGenJS();
  const lines = (data.text || "").split(/\r?\n/).filter(Boolean);
  const perSlide = 14;
  const chunks = lines.length ? chunk(lines, perSlide) : [["Document Content"]];
  chunks.forEach((chunkLines, idx) => {
    const slide = pptx.addSlide();
    slide.addText(`Slide ${idx + 1}`, { x: 0.5, y: 0.4, w: 9, h: 0.8, fontSize: 20, bold: true });
    slide.addText(chunkLines.join("\n"), { x: 0.5, y: 1.4, w: 9, h: 5.2, fontSize: 13 });
  });
  const buffer = await pptx.write({ outputType: "nodebuffer" });
  return ok(buffer, "pptx", "converted.pptx", "application/vnd.openxmlformats-officedocument.presentationml.presentation");
}

function chunk(arr, n) {
  const out = [];
  for (let i = 0; i < arr.length; i += n) out.push(arr.slice(i, i + n));
  return out;
}

// ---- PDF -> Raster images (JPG / PNG) in pure JavaScript -------------------

async function pdfToRaster(filePath, format) {
  const unpdf = await getUnpdf();
  const pdfBytes = fs.readFileSync(filePath);
  const pdfDoc = await unpdf.getDocumentProxy(new Uint8Array(pdfBytes));
  const totalPages = pdfDoc.numPages;

  if (totalPages === 0) {
    throw new Error("PDF has no pages to render.");
  }

  const images = [];
  for (let i = 1; i <= totalPages; i++) {
    const pngBuffer = await unpdf.renderPageAsImage(new Uint8Array(pdfBytes), i, {
      canvasImport: () => import("@napi-rs/canvas"),
    });
    let outBuffer = Buffer.from(pngBuffer);

    if (format === "jpg" || format === "jpeg") {
      const img = await loadImage(outBuffer);
      const canvas = createCanvas(img.width, img.height);
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = "#FFFFFF";
      ctx.fillRect(0, 0, img.width, img.height);
      ctx.drawImage(img, 0, 0);
      outBuffer = canvas.toBuffer("image/jpeg");
    }

    images.push({ page: i, buffer: outBuffer });
  }

  const ext = format === "jpg" || format === "jpeg" ? "jpg" : "png";
  const ct = ext === "jpg" ? "image/jpeg" : "image/png";

  if (images.length === 1) {
    return ok(images[0].buffer, ext, `page-001.${ext}`, ct);
  }

  const zip = new JSZip();
  images.forEach((img) => {
    const pad = String(img.page).padStart(3, "0");
    zip.file(`page-${pad}.${ext}`, img.buffer);
  });
  const zipBytes = await zip.generateAsync({ type: "uint8array" });
  return ok(zipBytes, "zip", `pages.${ext}.zip`, "application/zip");
}

// ---- Image(s) -> PDF --------------------------------------------------------

async function imageToPdf(paths) {
  const out = await PDFDocument.create();
  let heicConvert = null;

  for (let i = 0; i < paths.length; i++) {
    const ext = path.extname(paths[i]).toLowerCase().replace(".", "");
    let bytes = fs.readFileSync(paths[i]);

    if (ext === "heic" || ext === "heif") {
      try {
        if (!heicConvert) heicConvert = require("heic-convert");
        bytes = await heicConvert({ buffer: bytes, format: "JPEG", quality: 0.95 });
        const jpg = await out.embedJpg(bytes);
        const page = out.addPage([jpg.width, jpg.height]);
        page.drawImage(jpg, { x: 0, y: 0, width: jpg.width, height: jpg.height });
        continue;
      } catch (err) {
        console.warn("[imageToPdf] HEIC conversion fallback:", err.message);
      }
    }

    if (["jpg", "jpeg"].includes(ext)) {
      const jpg = await out.embedJpg(bytes);
      const page = out.addPage([jpg.width, jpg.height]);
      page.drawImage(jpg, { x: 0, y: 0, width: jpg.width, height: jpg.height });
    } else if (ext === "png") {
      const png = await out.embedPng(bytes);
      const page = out.addPage([png.width, png.height]);
      page.drawImage(png, { x: 0, y: 0, width: png.width, height: png.height });
    } else {
      // For webp, gif, bmp, or other formats: convert via canvas to PNG then embed
      try {
        const img = await loadImage(bytes);
        const canvas = createCanvas(img.width, img.height);
        const ctx = canvas.getContext("2d");
        ctx.drawImage(img, 0, 0);
        const pngBuf = canvas.toBuffer("image/png");
        const png = await out.embedPng(pngBuf);
        const page = out.addPage([png.width, png.height]);
        page.drawImage(png, { x: 0, y: 0, width: png.width, height: png.height });
      } catch (err) {
        throw new Error(`Unsupported image format "${ext}": ${err.message}`);
      }
    }
  }

  const buffer = await out.save();
  return ok(buffer, "pdf", "images.pdf", "application/pdf");
}

// ---- Word -> PDF ------------------------------------------------------------

async function wordToPdf(filePath) {
  let text = "";
  try {
    const result = await mammoth.extractRawText({ path: filePath });
    text = result.value || "";
  } catch (_) {
    // Fallback: try reading as raw text or zip extraction
    try {
      const buf = fs.readFileSync(filePath);
      const zip = await JSZip.loadAsync(buf);
      if (zip.file("word/document.xml")) {
        const xml = await zip.file("word/document.xml").async("text");
        text = xml.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
      }
    } catch (_) {
      text = fs.readFileSync(filePath, "utf8");
    }
  }

  const lines = text.split(/\r?\n/).map((l) => l.trimEnd());
  const fileName = path.basename(filePath).replace(/\.[^.]+$/, "");
  const pdfBytes = await createPdfFromTextLines(lines, fileName);
  return ok(pdfBytes, "pdf", "converted.pdf", "application/pdf");
}

// ---- Excel -> PDF -----------------------------------------------------------

async function excelToPdf(filePath) {
  const wb = new ExcelJS.Workbook();
  const allLines = [];

  try {
    await wb.xlsx.readFile(filePath);
    wb.eachSheet((ws) => {
      allLines.push(`=== Sheet: ${ws.name} ===`);
      ws.eachRow((row) => {
        const values = [];
        row.eachCell({ includeEmpty: true }, (cell) => {
          values.push(cell.text || String(cell.value || ""));
        });
        allLines.push(values.join("  |  "));
      });
      allLines.push("");
    });
  } catch (_) {
    allLines.push(fs.readFileSync(filePath, "utf8"));
  }

  const fileName = path.basename(filePath).replace(/\.[^.]+$/, "");
  const pdfBytes = await createPdfFromTextLines(allLines, fileName);
  return ok(pdfBytes, "pdf", "converted.pdf", "application/pdf");
}

// ---- PowerPoint -> PDF ------------------------------------------------------

async function pptToPdf(filePath) {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const fontBold = await doc.embedFont(StandardFonts.HelveticaBold);

  const pageWidth = 792; // 11in (landscape)
  const pageHeight = 612; // 8.5in
  const margin = 50;

  try {
    const buf = fs.readFileSync(filePath);
    const zip = await JSZip.loadAsync(buf);
    const slideKeys = Object.keys(zip.files)
      .filter((k) => k.startsWith("ppt/slides/slide") && k.endsWith(".xml"))
      .sort((a, b) => {
        const na = parseInt((a.match(/\d+/) || [0])[0], 10);
        const nb = parseInt((b.match(/\d+/) || [0])[0], 10);
        return na - nb;
      });

    if (slideKeys.length > 0) {
      for (let sIdx = 0; sIdx < slideKeys.length; sIdx++) {
        const xml = await zip.files[slideKeys[sIdx]].async("text");
        const texts = (xml.match(/<a:t[^>]*>([^<]*)<\/a:t>/g) || [])
          .map((m) => m.replace(/<[^>]+>/g, "").trim())
          .filter(Boolean);

        const page = doc.addPage([pageWidth, pageHeight]);

        // Background box
        page.drawRectangle({
          x: margin - 10,
          y: margin - 10,
          width: pageWidth - (margin - 10) * 2,
          height: pageHeight - (margin - 10) * 2,
          borderColor: rgb(0.85, 0.85, 0.85),
          borderWidth: 1,
          color: rgb(0.98, 0.98, 0.99),
        });

        // Slide title
        const title = texts.length > 0 ? texts[0] : `Slide ${sIdx + 1}`;
        page.drawText(title, { x: margin + 15, y: pageHeight - margin - 35, size: 22, font: fontBold, color: rgb(0.1, 0.2, 0.4) });
        page.drawLine({
          start: { x: margin + 15, y: pageHeight - margin - 45 },
          end: { x: pageWidth - margin - 15, y: pageHeight - margin - 45 },
          thickness: 1.5,
          color: rgb(0.2, 0.4, 0.8),
        });

        // Content
        let y = pageHeight - margin - 80;
        const bodyTexts = texts.slice(1);
        for (const t of bodyTexts) {
          if (y < margin + 30) break;
          page.drawText(`•  ${t}`, { x: margin + 25, y, size: 14, font, color: rgb(0.2, 0.2, 0.2) });
          y -= 26;
        }

        // Slide number
        page.drawText(`Slide ${sIdx + 1} of ${slideKeys.length}`, {
          x: pageWidth - margin - 90,
          y: margin + 5,
          size: 10,
          font,
          color: rgb(0.5, 0.5, 0.5),
        });
      }
    } else {
      throw new Error("No slides found in presentation archive.");
    }
  } catch (err) {
    // Fallback: render text as slides
    const rawText = fs.readFileSync(filePath, "utf8");
    const lines = rawText.split(/\r?\n/).filter(Boolean);
    const chunks = lines.length ? chunk(lines, 10) : [["Presentation Content"]];
    chunks.forEach((cLines, sIdx) => {
      const page = doc.addPage([pageWidth, pageHeight]);
      page.drawText(`Slide ${sIdx + 1}`, { x: margin, y: pageHeight - margin - 30, size: 22, font: fontBold, color: rgb(0.1, 0.1, 0.1) });
      let y = pageHeight - margin - 75;
      for (const l of cLines) {
        page.drawText(`• ${l}`, { x: margin + 15, y, size: 13, font, color: rgb(0.2, 0.2, 0.2) });
        y -= 24;
      }
    });
  }

  const pdfBytes = await doc.save();
  return ok(pdfBytes, "pdf", "converted.pdf", "application/pdf");
}

// ---- HTML / TXT -> PDF ------------------------------------------------------

async function htmlToPdf(filePath) {
  let content = fs.readFileSync(filePath, "utf8");
  // Simple HTML clean up: strip script/style, replace br/p with newlines, strip tags
  content = content
    .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, "")
    .replace(/<style\b[^<]*(?:(?!<\/style>)<[^<]*)*<\/style>/gi, "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/p>/gi, "\n\n")
    .replace(/<\/h[1-6]>/gi, "\n\n")
    .replace(/<\/li>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"');

  const lines = content.split(/\r?\n/).map((l) => l.trimEnd());
  const fileName = path.basename(filePath).replace(/\.[^.]+$/, "");
  const pdfBytes = await createPdfFromTextLines(lines, fileName);
  return ok(pdfBytes, "pdf", "converted.pdf", "application/pdf");
}

// ---- OCR (extracts searchable text, with Tesseract support if installed) ----

async function ocrText(filePath) {
  if (ENGINES.gs && ENGINES.tesseract) {
    const outDir = fs.mkdtempSync(path.join(os.tmpdir(), "pdfocr-"));
    try {
      await run(
        ENGINES.gs,
        ["-dNOPAUSE", "-dBATCH", "-sDEVICE", "png16m", "-r150", `-sOutputFile=${path.join(outDir, "page-%03d.png")}`, filePath],
        240000
      );
      const files = fs.readdirSync(outDir).filter((f) => f.toLowerCase().endsWith(".png")).sort();
      const texts = [];
      for (const f of files) {
        const out = path.join(outDir, f.replace(/\.png$/, ""));
        await run(ENGINES.tesseract, [path.join(outDir, f), out], 120000);
        texts.push(fs.readFileSync(out + ".txt", "utf8"));
      }
      return ok(Buffer.from(texts.join("\n\n"), "utf8"), "txt", "ocr.txt", "text/plain");
    } finally {
      fs.rmSync(outDir, { recursive: true, force: true });
    }
  }
  // Pure JavaScript fallback: text extraction
  const data = await parsePdf(filePath);
  return ok(Buffer.from(data.text || "", "utf8"), "txt", "extracted.txt", "text/plain");
}

// ---- Registry ---------------------------------------------------------------

const CONVERT_TOOLS = {
  "pdf-to-text": { run: (p) => pdfToText(p[0]) },
  "pdf-to-word": { run: (p) => pdfToWord(p[0]) },
  "pdf-to-excel": { run: (p) => pdfToExcel(p[0]) },
  "pdf-to-ppt": { run: (p) => pdfToPptx(p[0]) },
  "pdf-to-pptx": { run: (p) => pdfToPptx(p[0]) },
  "pdf-to-jpg": { run: (p) => pdfToRaster(p[0], "jpg") },
  "pdf-to-png": { run: (p) => pdfToRaster(p[0], "png") },
  ocr: { run: (p) => ocrText(p[0]) },

  "word-to-pdf": { run: (p) => wordToPdf(p[0]) },
  "excel-to-pdf": { run: (p) => excelToPdf(p[0]) },
  "ppt-to-pdf": { run: (p) => pptToPdf(p[0]) },
  "pptx-to-pdf": { run: (p) => pptToPdf(p[0]) },
  "html-to-pdf": { run: (p) => htmlToPdf(p[0]) },

  "image-to-pdf": { run: (p) => imageToPdf(p) },
  "jpg-to-pdf": { run: (p) => imageToPdf(p) },
  "png-to-pdf": { run: (p) => imageToPdf(p) },
  "heic-to-pdf": { run: (p) => imageToPdf(p) },
};

module.exports = { CONVERT_TOOLS, ENGINES };
