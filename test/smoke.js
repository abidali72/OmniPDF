const fs = require("fs");
const os = require("os");
const path = require("path");
const { PDFDocument } = require("pdf-lib");

const HOST = "http://127.0.0.1:3000";
const BASE = HOST + "/api/v1";

async function makePdf(pages) {
  const doc = await PDFDocument.create();
  for (let i = 0; i < pages; i++) doc.addPage([200, 200]);
  return Buffer.from(await doc.save());
}

async function upload(buffer, name) {
  const s = await fetch(`${BASE}/uploads`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ fileName: name, contentType: "application/pdf" }),
  }).then((r) => r.json());
  const fd = new FormData();
  fd.append("file", new Blob([buffer], { type: "application/pdf" }), name);
  const res = await fetch(HOST + s.uploadUrl, { method: "POST", body: fd });
  if (!res.ok) throw new Error("upload failed: " + (await res.text()));
  return res.json();
}

async function runJob(tool, files, options) {
  const res = await fetch(`${BASE}/jobs`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ tool, files, options, requestId: "test-" + tool + "-" + Date.now() }),
  }).then((r) => r.json());
  let job = res;
  for (let i = 0; i < 40; i++) {
    await new Promise((r) => setTimeout(r, 500));
    job = await fetch(`${BASE}/jobs/${res.id}`).then((r) => r.json());
    if (job.status === "completed" || job.status === "failed") break;
  }
  return job;
}

async function downloadAndVerify(job, expectedPages) {
  if (job.status !== "completed") {
    console.log(`  -> status=${job.status} errorCode=${job.errorCode || "-"} message=${job.message || "-"}`);
    return false;
  }
  const dl = await fetch(HOST + job.downloadUrl);
  if (!dl.ok) {
    console.log(`  -> download failed: ${dl.status}`);
    return false;
  }
  const ext = job.resultFileName.split(".").pop();
  const out = path.join(os.tmpdir(), `smoke-${job.id}.${ext}`);
  fs.writeFileSync(out, Buffer.from(await dl.arrayBuffer()));
  if (ext === "pdf") {
    const check = await PDFDocument.load(fs.readFileSync(out));
    const ok = check.getPageCount() === expectedPages;
    console.log(`  -> completed, pages=${check.getPageCount()} (expected ${expectedPages}) ${ok ? "OK" : "MISMATCH"}`);
    return ok;
  }
  console.log(`  -> completed, size=${fs.statSync(out).size} bytes`);
  return true;
}

(async () => {
  const a = await makePdf(2);
  const b = await makePdf(3);
  const ua = await upload(a, "a.pdf");
  const ub = await upload(b, "b.pdf");
  console.log("uploaded a pages=", ua.pages, "b pages=", ub.pages);

  // ---- Core tools ----
  console.log("MERGE:");
  await downloadAndVerify(await runJob("merge", [ua.fileKey, ub.fileKey], {}), 5);

  console.log("ROTATE:");
  await downloadAndVerify(await runJob("rotate", [ua.fileKey], { angle: 90, pages: "all" }), 2);

  console.log("SPLIT (1-1):");
  await downloadAndVerify(await runJob("split", [ua.fileKey], { pages: "1-1" }), 1);

  console.log("COMPRESS:");
  await downloadAndVerify(await runJob("compress", [ub.fileKey], {}), 3);

  // ---- New tools ----
  console.log("DELETE (page 1):");
  await downloadAndVerify(await runJob("delete", [ua.fileKey], { pages: [1] }), 1);

  console.log("EXTRACT (pages 1,3):");
  await downloadAndVerify(await runJob("extract", [ub.fileKey], { pages: [1, 3] }), 2);

  console.log("CROP:");
  await downloadAndVerify(await runJob("crop", [ua.fileKey], { pages: "all", x: 10, y: 10, width: 100, height: 100 }), 2);

  console.log("FLATTEN:");
  await downloadAndVerify(await runJob("flatten", [ua.fileKey], {}), 2);

  console.log("NUMBER:");
  await downloadAndVerify(await runJob("number", [ua.fileKey], { position: "bottom-right", startAt: 1 }), 2);

  console.log("HIGHLIGHT:");
  await downloadAndVerify(await runJob("highlight", [ua.fileKey], { pages: "all", x: 10, y: 10, width: 50, height: 20 }), 2);

  console.log("ANNOTATE:");
  await downloadAndVerify(await runJob("annotate", [ua.fileKey], { pages: "all", x: 10, y: 10, text: "Hello" }), 2);

  console.log("SIGN:");
  await downloadAndVerify(await runJob("sign", [ua.fileKey], { page: 1, x: 10, y: 10, width: 100, height: 30 }), 2);

  console.log("ADD-PAGES:");
  await downloadAndVerify(await runJob("add-pages", [ua.fileKey, ub.fileKey], { insertAt: 1 }), 5);

  // ---- Negative tests ----
  console.log("UNLOCK (no password):");
  const unlockNoPw = await runJob("unlock", [ua.fileKey], {});
  console.log(`  -> status=${unlockNoPw.status} errorCode=${unlockNoPw.errorCode || "-"}`);

  console.log("BAD TOOL:");
  const badTool = await fetch(`${BASE}/jobs`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ tool: "nonexistent", files: [ua.fileKey], options: {} }),
  });
  console.log(`  -> status=${badTool.status} code=${(await badTool.json()).errorCode}`);

  console.log("BAD UPLOAD (non-PDF):");
  const s = await fetch(`${BASE}/uploads`, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" }).then((r) => r.json());
  const fd = new FormData();
  fd.append("file", new Blob([Buffer.from("not a pdf")], { type: "text/plain" }), "bad.txt");
  const bad = await fetch(HOST + s.uploadUrl, { method: "POST", body: fd });
  console.log(`  -> status=${bad.status} code=${(await bad.json()).errorCode}`);

  // ---- Health & metrics ----
  const health = await fetch(`${BASE}/health`).then((r) => r.json());
  console.log("HEALTH:", JSON.stringify(health.jobs), "worker", JSON.stringify(health.worker));
  console.log("METRICS:", JSON.stringify(health.metrics));
})().catch((e) => {
  console.error("TEST ERROR:", e);
  process.exit(1);
});