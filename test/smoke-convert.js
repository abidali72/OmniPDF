const fs = require("fs");
const os = require("os");
const path = require("path");
const { PDFDocument, StandardFonts } = require("pdf-lib");

const HOST = "http://127.0.0.1:3000";
const BASE = HOST + "/api/v1";

const PNG_1x1 = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  "base64"
);

async function makeTextPdf() {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const p = doc.addPage([300, 300]);
  p.drawText("Hello World from PDF", { x: 40, y: 250, size: 18, font });
  return Buffer.from(await doc.save());
}

async function upload(buffer, name, contentType) {
  const s = await fetch(`${BASE}/uploads`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ fileName: name, contentType }),
  }).then((r) => r.json());
  const fd = new FormData();
  fd.append("file", new Blob([buffer], { type: contentType }), name);
  const res = await fetch(HOST + s.uploadUrl, { method: "POST", body: fd });
  if (!res.ok) throw new Error("upload failed: " + (await res.text()));
  return res.json();
}

async function runJob(tool, files, options) {
  const res = await fetch(`${BASE}/jobs`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ tool, files, options, requestId: "conv-" + tool + "-" + Date.now() }),
  }).then((r) => r.json());
  let job = res;
  for (let i = 0; i < 40; i++) {
    await new Promise((r) => setTimeout(r, 500));
    job = await fetch(`${BASE}/jobs/${res.id}`).then((r) => r.json());
    if (job.status === "completed" || job.status === "failed") break;
  }
  return job;
}

async function download(job) {
  const dl = await fetch(HOST + job.downloadUrl);
  if (!dl.ok) throw new Error("download failed " + dl.status);
  return Buffer.from(await dl.arrayBuffer());
}

let pass = 0;
let fail = 0;
function check(name, cond, extra) {
  if (cond) { console.log(`PASS  ${name} ${extra || ""}`); pass++; }
  else { console.log(`FAIL  ${name} ${extra || ""}`); fail++; }
}

(async () => {
  const pdfBuf = await makeTextPdf();
  const upPdf = await upload(pdfBuf, "doc.pdf", "application/pdf");
  const upPng = await upload(PNG_1x1, "img.png", "image/png");

  // PDF -> Text
  let job = await runJob("pdf-to-text", [upPdf.fileKey], {});
  check("pdf-to-text completed", job.status === "completed", job.status);
  if (job.status === "completed") {
    const buf = await download(job);
    check("pdf-to-text content", buf.toString().includes("Hello World"), JSON.stringify(buf.toString().slice(0, 40)));
  }

  // PDF -> Word
  job = await runJob("pdf-to-word", [upPdf.fileKey], {});
  check("pdf-to-word completed", job.status === "completed", job.status);
  if (job.status === "completed") {
    const buf = await download(job);
    check("pdf-to-word docx magic", buf.slice(0, 2).toString() === "PK", "len=" + buf.length);
  }

  // PDF -> Excel
  job = await runJob("pdf-to-excel", [upPdf.fileKey], {});
  check("pdf-to-excel completed", job.status === "completed", job.status);
  if (job.status === "completed") {
    const buf = await download(job);
    check("pdf-to-excel xlsx magic", buf.slice(0, 2).toString() === "PK", "len=" + buf.length);
  }

  // PDF -> PPTX
  job = await runJob("pdf-to-pptx", [upPdf.fileKey], {});
  check("pdf-to-pptx completed", job.status === "completed", job.status);
  if (job.status === "completed") {
    const buf = await download(job);
    check("pdf-to-pptx pptx magic", buf.slice(0, 2).toString() === "PK", "len=" + buf.length);
  }

  // Image -> PDF
  job = await runJob("image-to-pdf", [upPng.fileKey], {});
  check("image-to-pdf completed", job.status === "completed", job.status);
  if (job.status === "completed") {
    const buf = await download(job);
    check("image-to-pdf is pdf", buf.slice(0, 5).toString() === "%PDF-", "len=" + buf.length);
  }

  // PDF -> JPG (needs Ghostscript, not installed here -> ENGINE_MISSING)
  job = await runJob("pdf-to-jpg", [upPdf.fileKey], {});
  check("pdf-to-jpg ENGINE_MISSING", job.status === "failed" && job.errorCode === "ENGINE_MISSING", `${job.status}/${job.errorCode}`);

  // Word -> PDF (needs LibreOffice, not installed -> ENGINE_MISSING)
  const docxBuf = await download(await runJob("pdf-to-word", [upPdf.fileKey], {}));
  const upDocx = await upload(docxBuf, "doc.docx", "application/vnd.openxmlformats-officedocument.wordprocessingml.document");
  job = await runJob("word-to-pdf", [upDocx.fileKey], {});
  check("word-to-pdf ENGINE_MISSING", job.status === "failed" && job.errorCode === "ENGINE_MISSING", `${job.status}/${job.errorCode}`);

  console.log(`\nRESULT: ${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch((e) => {
  console.error("TEST ERROR:", e);
  process.exit(1);
});
