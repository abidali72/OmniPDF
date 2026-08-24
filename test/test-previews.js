const fs = require("fs");
const path = require("path");
const assert = require("assert");

const HOST = "http://127.0.0.1:3000";
const BASE = HOST + "/api/v1";

async function runTests() {
  console.log("=== STARTING PREVIEW ENDPOINTS VERIFICATION ===");

  const samplePdfPath = path.join(__dirname, "..", "test-sample.pdf");
  if (!fs.existsSync(samplePdfPath)) {
    throw new Error("test-sample.pdf not found in workspace!");
  }
  const samplePdfBuffer = fs.readFileSync(samplePdfPath);

  // 1. Create upload session
  console.log("\n1. Creating upload session...");
  const upSession = await fetch(`${BASE}/uploads`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ fileName: "test-sample.pdf", contentType: "application/pdf" }),
  }).then((r) => r.json());

  assert.ok(upSession.uploadUrl, "Upload session should have an uploadUrl");
  console.log(`[PASS] Upload session created: ID=${upSession.uploadId}`);

  // 2. Upload file bytes
  console.log("\n2. Uploading file bytes...");
  const fd = new FormData();
  fd.append("file", new Blob([samplePdfBuffer], { type: "application/pdf" }), "test-sample.pdf");
  const uploadResp = await fetch(HOST + upSession.uploadUrl, { method: "POST", body: fd });
  assert.strictEqual(uploadResp.status, 201, "Upload response status should be 201");
  const uploadData = await uploadResp.json();
  console.log(`[PASS] Upload complete. fileKey=${uploadData.fileKey}`);

  // 3. Test upload file serving preview route
  console.log("\n3. Testing upload file preview route...");
  const previewUploadUrl = `${BASE}/uploads/${uploadData.fileKey}/file?token=${uploadData.fileKey}`;
  const upFileResp = await fetch(previewUploadUrl);
  assert.strictEqual(upFileResp.status, 200, "Upload file preview status should be 200");
  assert.strictEqual(upFileResp.headers.get("Content-Type"), "application/pdf", "Content-Type should be application/pdf");
  const downloadedBuf = Buffer.from(await upFileResp.arrayBuffer());
  assert.strictEqual(downloadedBuf.length, samplePdfBuffer.length, "Downloaded preview buffer size should match original");
  console.log("[PASS] Upload file preview route works correctly!");

  // 4. Run pdf-to-text job
  console.log("\n4. Running pdf-to-text job...");
  const textJobRes = await fetch(`${BASE}/jobs`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      tool: "pdf-to-text",
      files: [uploadData.fileKey],
      options: {},
      requestId: "test-pdf-to-text-preview-" + Date.now(),
    }),
  }).then((r) => r.json());

  let textJob = textJobRes;
  for (let i = 0; i < 20; i++) {
    await new Promise((r) => setTimeout(r, 500));
    textJob = await fetch(`${BASE}/jobs/${textJobRes.id}`).then((r) => r.json());
    if (textJob.status === "completed" || textJob.status === "failed") break;
  }

  assert.strictEqual(textJob.status, "completed", "Job status should be completed");
  console.log("[PASS] Job completed successfully!");

  // 5. Test job preview route (text)
  console.log("\n5. Testing job preview route for text...");
  const textPreviewUrl = `${HOST}${textJob.downloadUrl.replace("/download", "/preview")}`;
  const textPreviewResp = await fetch(textPreviewUrl);
  assert.strictEqual(textPreviewResp.status, 200, "Preview response status should be 200");
  assert.ok(textPreviewResp.headers.get("Content-Type").startsWith("text/plain"), "Content-Type should start with text/plain");
  const extractedText = await textPreviewResp.text();
  console.log("ACTUAL EXTRACTED TEXT:", JSON.stringify(extractedText));
  assert.ok(extractedText.includes("Online PDF Tools Test Document"), "Extracted text should contain 'Online PDF Tools Test Document'");
  console.log(`[PASS] Extracted text preview content is correct:\n---\n${extractedText.trim()}\n---`);

  // 6. Run pdf-to-jpg job
  console.log("\n6. Running pdf-to-jpg job...");
  const jpgJobRes = await fetch(`${BASE}/jobs`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      tool: "pdf-to-jpg",
      files: [uploadData.fileKey],
      options: {},
      requestId: "test-pdf-to-jpg-preview-" + Date.now(),
    }),
  }).then((r) => r.json());

  let jpgJob = jpgJobRes;
  for (let i = 0; i < 20; i++) {
    await new Promise((r) => setTimeout(r, 500));
    jpgJob = await fetch(`${BASE}/jobs/${jpgJobRes.id}`).then((r) => r.json());
    if (jpgJob.status === "completed" || jpgJob.status === "failed") break;
  }

  assert.strictEqual(jpgJob.status, "completed", "Job status should be completed");
  console.log("[PASS] Job completed successfully!");

  // 7. Test job preview route (images ZIP)
  console.log("\n7. Testing job preview route for JPG ZIP...");
  const jpgPreviewUrl = `${HOST}${jpgJob.downloadUrl.replace("/download", "/preview")}`;
  const jpgPreviewResp = await fetch(jpgPreviewUrl);
  assert.strictEqual(jpgPreviewResp.status, 200, "Preview response status should be 200");
  assert.strictEqual(jpgPreviewResp.headers.get("Content-Type"), "application/zip", "Content-Type should be application/zip");
  const zipBuf = Buffer.from(await jpgPreviewResp.arrayBuffer());
  assert.ok(zipBuf.length > 0, "ZIP buffer should not be empty");
  console.log(`[PASS] ZIP preview served correctly! Size = ${zipBuf.length} bytes`);

  console.log("\n=========================================");
  console.log("ALL PREVIEW ENDPOINT TESTS PASSED SUCCESSFULLY!");
  console.log("=========================================");
}

runTests().catch((err) => {
  console.error("TEST FAILED:", err);
  process.exit(1);
});
