const fs = require("fs");
const path = require("path");
const config = require("./config");

function ensureDirs() {
  for (const dir of [config.storageDir, config.dataDir, uploadsDir(), resultsDir()]) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

function uploadsDir() {
  return path.join(config.storageDir, "uploads");
}

function resultsDir() {
  return path.join(config.storageDir, "results");
}

// Source files: keyed by the upload id, stored with a detected extension so
// non-PDF conversion sources (Office, images, HTML) work too.
function uploadPath(key, ext) {
  return path.join(uploadsDir(), `${key}.${ext || "bin"}`);
}

function saveUpload(key, buffer, ext) {
  ensureDirs();
  const dest = uploadPath(key, ext);
  fs.writeFileSync(dest, buffer);
  return dest;
}

function resultPath(key, ext) {
  return path.join(resultsDir(), `${key}.${ext}`);
}

function saveResult(key, buffer, ext) {
  ensureDirs();
  const dest = resultPath(key, ext);
  fs.writeFileSync(dest, buffer);
  return dest;
}

function deleteFile(filePath) {
  try {
    if (filePath && fs.existsSync(filePath)) fs.unlinkSync(filePath);
  } catch (err) {
    // best-effort cleanup; logged by caller
  }
}

module.exports = {
  ensureDirs,
  uploadPath,
  saveUpload,
  resultPath,
  saveResult,
  deleteFile,
};
