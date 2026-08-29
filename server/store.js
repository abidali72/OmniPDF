const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const config = require("./config");

const dbFile = path.join(config.dataDir, "db.json");

let state = { jobs: {}, uploads: {} };
// In-memory index for O(1) job lookup by requestId (requestId -> jobId).
const requestIdIndex = new Map();

function rebuildIndexes() {
  requestIdIndex.clear();
  for (const job of Object.values(state.jobs)) {
    if (job.requestId) {
      requestIdIndex.set(job.requestId, job.id);
    }
  }
}

function load() {
  try {
    if (fs.existsSync(dbFile)) {
      const raw = fs.readFileSync(dbFile, "utf8");
      state = JSON.parse(raw);
      if (!state.jobs) state.jobs = {};
      if (!state.uploads) state.uploads = {};
    }
  } catch (err) {
    console.error("[store] failed to load db, starting fresh:", err.message);
    state = { jobs: {}, uploads: {} };
  }
  rebuildIndexes();
}

let writeTimer = null;
function persist() {
  // Debounce disk writes to avoid thrashing on rapid updates.
  if (writeTimer) return;
  writeTimer = setTimeout(() => {
    writeTimer = null;
    try {
      fs.mkdirSync(config.dataDir, { recursive: true });
      fs.writeFileSync(dbFile, JSON.stringify(state));
    } catch (err) {
      console.error("[store] persist failed:", err.message);
    }
  }, 50);
}

// ---- Uploads ---------------------------------------------------------------

function createUpload(meta) {
  const id = crypto.randomUUID();
  state.uploads[id] = {
    id,
    fileName: meta.fileName || null,
    contentType: meta.contentType || null,
    status: "pending",
    createdAt: Date.now(),
    expiresAt: Date.now() + config.uploadUrlTtlMs,
  };
  persist();
  return state.uploads[id];
}

function getUpload(id) {
  return state.uploads[id] || null;
}

function updateUpload(id, patch) {
  if (!state.uploads[id]) return null;
  state.uploads[id] = { ...state.uploads[id], ...patch };
  persist();
  return state.uploads[id];
}

// ---- Jobs ------------------------------------------------------------------

function createJob(job) {
  state.jobs[job.id] = job;
  if (job.requestId) {
    requestIdIndex.set(job.requestId, job.id);
  }
  persist();
  return job;
}

function getJob(id) {
  return state.jobs[id] || null;
}

function updateJob(id, patch) {
  if (!state.jobs[id]) return null;
  const oldJob = state.jobs[id];
  if (patch.requestId !== undefined && patch.requestId !== oldJob.requestId) {
    if (oldJob.requestId) requestIdIndex.delete(oldJob.requestId);
    if (patch.requestId) requestIdIndex.set(patch.requestId, id);
  }
  state.jobs[id] = { ...oldJob, ...patch, updatedAt: Date.now() };
  persist();
  return state.jobs[id];
}

// ⚡ Bolt Optimization: Replace O(N) array iteration over jobs with O(1) Map lookup.
// Under high request volumes or large job counts, O(N) linear scanning of all jobs
// on every POST /api/v1/jobs request causes CPU bottlenecks.
function findByRequestId(requestId) {
  if (!requestId) return null;
  const jobId = requestIdIndex.get(requestId);
  return jobId ? state.jobs[jobId] || null : null;
}

// Expire jobs whose retention window has passed and remove their files.
function expireDue(storage) {
  const now = Date.now();
  let expired = 0;
  let cleaned = 0;
  for (const job of Object.values(state.jobs)) {
    if (job.status === "expired") continue;
    if (job.expiresAt && now > job.expiresAt) {
      if (job.inputFiles) {
        job.inputFiles.forEach((k) => {
          const up = state.uploads[k];
          storage.deleteFile(storage.uploadPath(k, up ? up.ext : "bin"));
          cleaned++;
        });
      }
      if (job.outputFile) {
        storage.deleteFile(storage.resultPath(job.outputFile.key, job.outputFile.ext));
        cleaned++;
      }
      // Keep a tombstone so the id is not reused; mark result gone.
      job.status = "expired";
      job.resultRemoved = true;
      expired++;
      // Bound the size of db.json: drop tombstones that expired a day ago.
      if (job.expiresAt && now - job.expiresAt > 24 * 60 * 60 * 1000) {
        if (job.requestId) requestIdIndex.delete(job.requestId);
        delete state.jobs[job.id];
      }
      persist();
    }
  }
  // Drop stale uploads whose session has expired. Files for "uploaded"
  // sessions are removed from disk only when the upload is no longer
  // referenced by any non-expired job.
  const activeKeys = new Set();
  for (const job of Object.values(state.jobs)) {
    if (job.status !== "expired" && job.inputFiles) {
      job.inputFiles.forEach((k) => activeKeys.add(k));
    }
  }
  for (const up of Object.values(state.uploads)) {
    if (up.expiresAt && now > up.expiresAt) {
      if (up.status === "uploaded" && !activeKeys.has(up.id)) {
        storage.deleteFile(storage.uploadPath(up.id, up.ext || "bin"));
        cleaned++;
      }
      delete state.uploads[up.id];
      cleaned++;
    }
  }
  persist();
  return { expired, cleaned };
}

function counts() {
  const c = { total: 0, created: 0, uploaded: 0, queued: 0, processing: 0, completed: 0, failed: 0, cancelled: 0, expired: 0 };
  for (const j of Object.values(state.jobs)) {
    c.total++;
    c[j.status] = (c[j.status] || 0) + 1;
  }
  return c;
}

module.exports = {
  load,
  createUpload,
  getUpload,
  updateUpload,
  createJob,
  getJob,
  updateJob,
  findByRequestId,
  expireDue,
  counts,
};
