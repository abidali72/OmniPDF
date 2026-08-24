// Detect an uploaded file's true type from magic bytes + filename.
// Returns { kind, ext, contentType } or null if unsupported.
const EXT_CONTENT_TYPE = {
  pdf: "application/pdf",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
  bmp: "image/bmp",
  heic: "image/heic",
  heif: "image/heif",
  html: "text/html",
  htm: "text/html",
  txt: "text/plain",
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xls: "application/vnd.ms-excel",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ppt: "application/vnd.ms-powerpoint",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  odt: "application/vnd.oasis.opendocument.text",
  ods: "application/vnd.oasis.opendocument.spreadsheet",
  odp: "application/vnd.oasis.opendocument.presentation",
  rtf: "application/rtf",
  zip: "application/zip",
};

const OFFICE_EXTS = new Set(["doc", "docx", "xls", "xlsx", "ppt", "pptx", "odt", "ods", "odp", "rtf"]);

function head(buf, hex) {
  const bytes = hex.split(" ").map((h) => parseInt(h, 16));
  if (buf.length < bytes.length) return false;
  return bytes.every((b, i) => buf[i] === b);
}

function extFromName(name) {
  const m = /\.([a-z0-9]+)$/i.exec(name || "");
  return m ? m[1].toLowerCase() : null;
}

function detectFileType(buffer, name) {
  const ext = extFromName(name);

  if (head(buffer, "25 50 44 46")) return { kind: "pdf", ext: "pdf", contentType: EXT_CONTENT_TYPE.pdf };
  if (head(buffer, "89 50 4E 47")) return { kind: "image", ext: "png", contentType: EXT_CONTENT_TYPE.png };
  if (head(buffer, "FF D8 FF")) return { kind: "image", ext: "jpg", contentType: EXT_CONTENT_TYPE.jpg };
  if (head(buffer, "47 49 46 38")) return { kind: "image", ext: "gif", contentType: EXT_CONTENT_TYPE.gif };
  if (head(buffer, "42 4D")) return { kind: "image", ext: "bmp", contentType: EXT_CONTENT_TYPE.bmp };
  if (head(buffer, "52 49 46 46") && head(buffer.slice(8), "57 45 42 50")) return { kind: "image", ext: "webp", contentType: EXT_CONTENT_TYPE.webp };
  if (head(buffer, "50 4B 03 04") || head(buffer, "50 4B 05 06") || head(buffer, "50 4B 07 08")) {
    // ZIP container: Office Open XML, ODF, or plain zip.
    const e = OFFICE_EXTS.has(ext) ? ext : "zip";
    return { kind: "office", ext: e, contentType: EXT_CONTENT_TYPE[e] || EXT_CONTENT_TYPE.zip };
  }
  // OLE compound document (legacy doc, xls, ppt)
  if (head(buffer, "D0 CF 11 E0 A1 B1 1A E1")) {
    const e = OFFICE_EXTS.has(ext) ? ext : "doc";
    return { kind: "office", ext: e, contentType: EXT_CONTENT_TYPE[e] || EXT_CONTENT_TYPE.doc };
  }
  // HEIC: ftyp box with heic/mif1 brand somewhere early.
  if ((ext === "heic" || ext === "heif") || /ftyp(heic|mif1|hevx)/.test(buffer.slice(0, 32).toString("latin1"))) {
    return { kind: "heic", ext: "heic", contentType: EXT_CONTENT_TYPE.heic };
  }
  // Text / HTML sniffing.
  if (ext === "html" || ext === "htm") return { kind: "html", ext: "html", contentType: EXT_CONTENT_TYPE.html };
  if (ext === "txt") return { kind: "text", ext: "txt", contentType: EXT_CONTENT_TYPE.txt };
  const text = buffer.slice(0, 512).toString("latin1");
  if (/^\s*<(!doctype|html|head|body)/i.test(text)) return { kind: "html", ext: "html", contentType: EXT_CONTENT_TYPE.html };
  if (/^[\x09\x0A\x0D\x20-\x7E]+$/.test(text.slice(0, 200))) return { kind: "text", ext: "txt", contentType: EXT_CONTENT_TYPE.txt };

  // Fallback by extension if known
  if (ext && EXT_CONTENT_TYPE[ext]) {
    const kind = ext === "pdf" ? "pdf" : (["jpg", "jpeg", "png", "gif", "webp", "bmp", "heic"].includes(ext) ? "image" : "text");
    return { kind, ext, contentType: EXT_CONTENT_TYPE[ext] };
  }

  return null;
}

module.exports = { detectFileType, EXT_CONTENT_TYPE };
