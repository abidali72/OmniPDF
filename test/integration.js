// Integration test: spawns the backend as a child process and validates the
// tolerant upload → preview → job → download flow end to end.
const { spawn } = require("child_process");
const fs = require("fs");
const { PDFDocument } = require("pdf-lib");

const PORT = 3210;
const HOST = `http://127.0.0.1:${PORT}`;
const BASE = HOST + "/api/v1";

const server = spawn(process.execPath, ["server/index.js"], {
  cwd: __dirname + "/..",
  env: { ...process.env, PORT: String(PORT) },
  stdio: ["ignore", "pipe", "pipe"],
});
let stdout = "";
let stderr = "";
server.stdout.on("data", (d) => (stdout += d));
server.stderr.on("data", (d) => (stderr += d));

let pass = 0;
let fail = 0;
function check(name, cond, extra) {
  if (cond) { console.log(`[PASS] ${name}${extra ? "  " + extra : ""}`); pass++; }
  else { console.error(`[FAIL] ${name}${extra ? "  " + extra : ""}`); fail++; }
}

async function waitForHealth() {
  for (let i = 0; i < 40; i++) {
    try {
      const r = await fetch(BASE + "/health");
      if (r.ok) return true;
    } catch (_) {}
    await new Promise((r) => setTimeout(r, 250));
  }
  return false;
}

async function upload(name, buffer, contentType) {
  const s = await fetch(BASE + "/uploads", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ fileName: name, contentType }),
  }).then((r) => r.json());
  if (!s.uploadUrl) throw new Error("upload session failed: " + JSON.stringify(s));
  const fd = new FormData();
  fd.append("file", new Blob([buffer], { type: contentType }), name);
  const res = await fetch(HOST + s.uploadUrl, { method: "POST", body: fd });
  if (!res.ok) throw new Error("upload failed " + res.status + ": " + (await res.text()));
  return res.json();
}

async function runJob(tool, files, options = {}) {
  const res = await fetch(BASE + "/jobs", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ tool, files, options }),
  }).then((r) => r.json());
  let job = res;
  for (let i = 0; i < 60; i++) {
    await new Promise((r) => setTimeout(r, 300));
    job = await fetch(BASE + "/jobs/" + res.id).then((r) => r.json());
    if (job.status === "completed" || job.status === "failed") break;
  }
  return job;
}

async function download(job) {
  const dl = await fetch(HOST + job.downloadUrl);
  if (!dl.ok) throw new Error("download failed " + dl.status + " " + (await dl.text()));
  return Buffer.from(await dl.arrayBuffer());
}

(async () => {
  if (!(await waitForHealth())) {
    console.error("server failed to start. stderr:\n" + stderr);
    process.exit(1);
  }

  const sample = fs.readFileSync(__dirname + "/../test-sample.pdf");

  // 1. Tolerant upload: a valid PDF gets uploaded with page count.
  const up = await upload("test-sample.pdf", sample, "application/pdf");
  check("upload page count", up.pages === 3, "pages=" + up.pages);

  // 2. Preview endpoint serves the exact original bytes.
  const pv = await fetch(`${BASE}/uploads/${up.fileKey}/file?token=${up.fileKey}`);
  const pvBuf = Buffer.from(await pv.arrayBuffer());
  check("preview content", pv.status === 200 && pv.headers.get("content-type") === "application/pdf", pv.status + " " + pv.headers.get("content-type"));
  check("preview exact bytes", pvBuf.equals(sample), pvBuf.length + " vs " + sample.length);

  // 3. Preview token is enforced.
  const bad = await fetch(`${BASE}/uploads/${up.fileKey}/file?token=wrong`);
  check("preview token guard", bad.status === 403, "status=" + bad.status);

  // 4. An upload whose PDF header exists but is otherwise garbage must NOT be
  //    rejected at upload time (this fixes the "We could not read this PDF"
  //    failure for browser-viewable files that pdf-lib can't parse). The tool
  //    job should fail gracefully with a clear message instead.
  const garbage = Buffer.concat([Buffer.from("%PDF-1.7\n"), Buffer.alloc(1024, 0x41)]);
  const upBad = await upload("broken.pdf", garbage, "application/pdf");
  check("tolerant upload of unparseable-but-PDF", !!upBad.fileKey, "pages=" + upBad.pages);
  const pvBad = await fetch(`${BASE}/uploads/${upBad.fileKey}/file?token=${upBad.fileKey}`);
  check("broken file still previewable", pvBad.status === 200, "status=" + pvBad.status);

  const badJob = await runJob("compress", [upBad.fileKey]);
  check("broken PDF tool fails gracefully", badJob.status === "failed" && !!badJob.message, `${badJob.status} / ${badJob.errorCode} / ${badJob.message}`);

  // 5. Real job flow (compress) → download a valid PDF.
  const job = await runJob("compress", [up.fileKey]);
  check("compress completed", job.status === "completed", job.status);
  if (job.status === "completed") {
    const buf = await download(job);
    check("compress output is a PDF", buf.subarray(0, 5).toString("latin1") === "%PDF-", buf.length + " bytes");
  }

  // 6. Split with page options → 1 page output.
  const splitJob = await runJob("split", [up.fileKey], { pages: "1-1" });
  check("split completed", splitJob.status === "completed", splitJob.status);
  if (splitJob.status === "completed") {
    const out = await download(splitJob);
    const doc = await PDFDocument.load(out);
    check("split produced 1 page", doc.getPageCount() === 1, "pages=" + doc.getPageCount());
  }

  // 7. Read tool (pdf-to-text) still works.
  const txtJob = await runJob("pdf-to-text", [up.fileKey]);
  check("pdf-to-text completed", txtJob.status === "completed", txtJob.status);
  if (txtJob.status === "completed") {
    const bytes = await download(txtJob);
    check("pdf-to-text non-empty", bytes.length > 0, bytes.length + " bytes");
  }

  console.log(`\nRESULT: ${pass} passed, ${fail} failed`);
  server.kill();
  if (fail) console.error("STDERR:\n" + stderr);
  process.exit(fail ? 1 : 0);
})().catch(async (e) => {
  console.error("TEST ERROR:", e);
  console.error("STDERR:\n" + stderr);
  server.kill();
  process.exit(1);
});