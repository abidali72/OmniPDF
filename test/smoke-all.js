const fs = require("fs");
const os = require("os");
const path = require("path");
const { PDFDocument, StandardFonts, rgb } = require("pdf-lib");
const { Document, Packer, Paragraph, TextRun } = require("docx");
const ExcelJS = require("exceljs");
const PptxGenJS = require("pptxgenjs");

const HOST = "http://127.0.0.1:3000";
const BASE = HOST + "/api/v1";

const PNG_1x1 = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  "base64"
);

async function makePdf(pages = 2, text = "Sample PDF Page") {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (let i = 0; i < pages; i++) {
    const p = doc.addPage([300, 300]);
    p.drawText(`${text} ${i + 1}`, { x: 30, y: 250, size: 16, font, color: rgb(0, 0, 0) });
  }
  return Buffer.from(await doc.save());
}

async function makeDocx(text = "Hello from Word document") {
  const doc = new Document({
    sections: [{ children: [new Paragraph({ children: [new TextRun(text)] })] }],
  });
  return await Packer.toBuffer(doc);
}

async function makeXlsx() {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Data");
  ws.addRow(["ID", "Name", "Department"]);
  ws.addRow([101, "Alice Smith", "Engineering"]);
  ws.addRow([102, "Bob Jones", "Design"]);
  return await wb.xlsx.writeBuffer();
}

async function makePptx() {
  const pptx = new PptxGenJS();
  const s = pptx.addSlide();
  s.addText("Quarterly Presentation", { x: 1, y: 1, fontSize: 24, bold: true });
  s.addText("Key performance indicators and goals", { x: 1, y: 2, fontSize: 14 });
  return await pptx.write({ outputType: "nodebuffer" });
}

async function upload(buffer, name, contentType = "application/pdf") {
  const s = await fetch(`${BASE}/uploads`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ fileName: name, contentType }),
  }).then((r) => r.json());
  if (!s.uploadUrl) throw new Error("Upload URL creation failed: " + JSON.stringify(s));

  const fd = new FormData();
  fd.append("file", new Blob([buffer], { type: contentType }), name);
  const res = await fetch(HOST + s.uploadUrl, { method: "POST", body: fd });
  if (!res.ok) throw new Error("Upload failed: " + (await res.text()));
  return res.json();
}

async function runJob(tool, files, options = {}) {
  const res = await fetch(`${BASE}/jobs`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ tool, files, options, requestId: `all-${tool}-${Date.now()}` }),
  }).then((r) => r.json());
  if (!res.id) throw new Error("Job creation failed: " + JSON.stringify(res));

  let job = res;
  for (let i = 0; i < 60; i++) {
    await new Promise((r) => setTimeout(r, 400));
    job = await fetch(`${BASE}/jobs/${res.id}`).then((r) => r.json());
    if (job.status === "completed" || job.status === "failed") break;
  }
  return job;
}

async function download(job) {
  const dl = await fetch(HOST + job.downloadUrl);
  if (!dl.ok) throw new Error("Download failed: " + dl.status);
  return Buffer.from(await dl.arrayBuffer());
}

let pass = 0;
let fail = 0;

function check(name, cond, extra) {
  if (cond) {
    console.log(`[PASS] ${name} ${extra || ""}`);
    pass++;
  } else {
    console.error(`[FAIL] ${name} ${extra || ""}`);
    fail++;
  }
}

(async () => {
  console.log("=== STARTING FULL END-TO-END TOOL VERIFICATION ===\n");

  const pdfBuf = await makePdf(2, "Hello World from PDF");
  const upPdf1 = await upload(pdfBuf, "doc1.pdf", "application/pdf");
  const upPdf2 = await upload(await makePdf(3, "Second Document"), "doc2.pdf", "application/pdf");
  const upPng = await upload(PNG_1x1, "icon.png", "image/png");

  // 1. merge
  let j = await runJob("merge", [upPdf1.fileKey, upPdf2.fileKey]);
  check("merge", j.status === "completed", j.resultFileName);

  // 2. split
  j = await runJob("split", [upPdf1.fileKey], { pages: "1-1" });
  check("split", j.status === "completed", j.resultFileName);

  // 3. rotate
  j = await runJob("rotate", [upPdf1.fileKey], { angle: 90, pages: "all" });
  check("rotate", j.status === "completed", j.resultFileName);

  // 4. compress
  j = await runJob("compress", [upPdf1.fileKey]);
  check("compress", j.status === "completed", j.resultFileName);

  // 5. delete
  j = await runJob("delete", [upPdf1.fileKey], { pages: [1] });
  check("delete", j.status === "completed", j.resultFileName);

  // 6. extract
  j = await runJob("extract", [upPdf2.fileKey], { pages: [1, 3] });
  check("extract", j.status === "completed", j.resultFileName);

  // 7. crop
  j = await runJob("crop", [upPdf1.fileKey], { pages: "all", x: 10, y: 10, width: 100, height: 100 });
  check("crop", j.status === "completed", j.resultFileName);

  // 8. flatten
  j = await runJob("flatten", [upPdf1.fileKey]);
  check("flatten", j.status === "completed", j.resultFileName);

  // 9. number
  j = await runJob("number", [upPdf1.fileKey], { position: "bottom-right", startAt: 1 });
  check("number", j.status === "completed", j.resultFileName);

  // 10. highlight
  j = await runJob("highlight", [upPdf1.fileKey], { pages: "all", x: 20, y: 20, width: 80, height: 25 });
  check("highlight", j.status === "completed", j.resultFileName);

  // 11. annotate
  j = await runJob("annotate", [upPdf1.fileKey], { pages: "all", x: 20, y: 150, text: "Sample Note" });
  check("annotate", j.status === "completed", j.resultFileName);

  // 12. sign
  j = await runJob("sign", [upPdf1.fileKey], { page: 1, x: 20, y: 50, width: 120, height: 40 });
  check("sign", j.status === "completed", j.resultFileName);

  // 13. add-pages
  j = await runJob("add-pages", [upPdf1.fileKey, upPdf2.fileKey], { insertAt: 1 });
  check("add-pages", j.status === "completed", j.resultFileName);

  // 14. create-fillable
  j = await runJob("create-fillable", [upPdf1.fileKey], {
    fields: [{ name: "username", type: "text", page: 1, x: 30, y: 100, width: 150, height: 25 }],
  });
  check("create-fillable", j.status === "completed", j.resultFileName);

  // 15. fill
  if (j.status === "completed") {
    const fillablePdfBuf = await download(j);
    const upFillable = await upload(fillablePdfBuf, "fillable.pdf", "application/pdf");
    const fillJob = await runJob("fill", [upFillable.fileKey], { fields: { username: "John Doe" } });
    check("fill", fillJob.status === "completed", fillJob.resultFileName);
  }

  // 16. pdf-to-text
  j = await runJob("pdf-to-text", [upPdf1.fileKey]);
  check("pdf-to-text", j.status === "completed", j.resultFileName);

  // 17. pdf-to-word
  j = await runJob("pdf-to-word", [upPdf1.fileKey]);
  check("pdf-to-word", j.status === "completed", j.resultFileName);

  // 18. pdf-to-excel
  j = await runJob("pdf-to-excel", [upPdf1.fileKey]);
  check("pdf-to-excel", j.status === "completed", j.resultFileName);

  // 19. pdf-to-pptx / pdf-to-ppt
  j = await runJob("pdf-to-pptx", [upPdf1.fileKey]);
  check("pdf-to-pptx", j.status === "completed", j.resultFileName);

  // 20. pdf-to-jpg (pure JS!)
  j = await runJob("pdf-to-jpg", [upPdf1.fileKey]);
  check("pdf-to-jpg (pure JS)", j.status === "completed", j.resultFileName);
  if (j.status === "completed") {
    const dlBuf = await download(j);
    check("pdf-to-jpg result size > 0", dlBuf.length > 0, `len=${dlBuf.length}`);
  }

  // 21. pdf-to-png (pure JS!)
  j = await runJob("pdf-to-png", [upPdf1.fileKey]);
  check("pdf-to-png (pure JS)", j.status === "completed", j.resultFileName);
  if (j.status === "completed") {
    const dlBuf = await download(j);
    check("pdf-to-png result size > 0", dlBuf.length > 0, `len=${dlBuf.length}`);
  }

  // 22. ocr
  j = await runJob("ocr", [upPdf1.fileKey]);
  check("ocr", j.status === "completed", j.resultFileName);

  // 23. word-to-pdf
  const docxBuf = await makeDocx("Important proposal for company expansion.");
  const upDocx = await upload(docxBuf, "proposal.docx", "application/vnd.openxmlformats-officedocument.wordprocessingml.document");
  j = await runJob("word-to-pdf", [upDocx.fileKey]);
  check("word-to-pdf (pure JS)", j.status === "completed", j.resultFileName);

  // 24. excel-to-pdf
  const xlsxBuf = await makeXlsx();
  const upXlsx = await upload(xlsxBuf, "data.xlsx", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
  j = await runJob("excel-to-pdf", [upXlsx.fileKey]);
  check("excel-to-pdf (pure JS)", j.status === "completed", j.resultFileName);

  // 25. pptx-to-pdf / ppt-to-pdf
  const pptxBuf = await makePptx();
  const upPptx = await upload(pptxBuf, "presentation.pptx", "application/vnd.openxmlformats-officedocument.presentationml.presentation");
  j = await runJob("pptx-to-pdf", [upPptx.fileKey]);
  check("pptx-to-pdf (pure JS)", j.status === "completed", j.resultFileName);

  // 26. html-to-pdf
  const htmlBuf = Buffer.from("<html><body><h1>Report</h1><p>This is a converted HTML report.</p></body></html>", "utf8");
  const upHtml = await upload(htmlBuf, "page.html", "text/html");
  j = await runJob("html-to-pdf", [upHtml.fileKey]);
  check("html-to-pdf (pure JS)", j.status === "completed", j.resultFileName);

  // 27. image-to-pdf
  j = await runJob("image-to-pdf", [upPng.fileKey]);
  check("image-to-pdf", j.status === "completed", j.resultFileName);

  // 28. jpg-to-pdf
  j = await runJob("jpg-to-pdf", [upPng.fileKey]);
  check("jpg-to-pdf", j.status === "completed", j.resultFileName);

  // 29. png-to-pdf
  j = await runJob("png-to-pdf", [upPng.fileKey]);
  check("png-to-pdf", j.status === "completed", j.resultFileName);

  console.log(`\n========================================`);
  console.log(`TOTAL TOOLS TESTED: ${pass + fail}`);
  console.log(`PASSED: ${pass}`);
  console.log(`FAILED: ${fail}`);
  console.log(`========================================\n`);

  process.exit(fail ? 1 : 0);
})().catch((err) => {
  console.error("FATAL ERROR IN TEST:", err);
  process.exit(1);
});
