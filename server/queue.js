const config = require("./config");
const store = require("./store");
const { processJob } = require("./tools");

// Per-class queues so expensive jobs don't block simple ones.
const queues = {};
for (const cls of Object.keys(config.jobClasses)) {
  queues[cls] = { active: 0, waiting: [] };
}

function classFor(tool) {
  return config.toolClass[tool] || "fast-pdf";
}

function enqueue(job) {
  const cls = classFor(job.tool);
  queues[cls].waiting.push(job.id);
  pump(cls);
}

function pump(cls) {
  const q = queues[cls];
  while (q.active < config.workerConcurrency && q.waiting.length > 0) {
    const id = q.waiting.shift();
    q.active++;
    const job = store.getJob(id);
    if (!job) {
      q.active--;
      continue;
    }
    // Run asynchronously; do not block the pump loop.
    processJob(job)
      .catch((err) => {
        console.error("[worker] unexpected failure for job", id, err);
        store.updateJob(id, {
          status: "failed",
          errorCode: "WORKER_CRASH",
          message: "Processing failed unexpectedly. Please try again.",
          progress: job.progress || 0,
        });
      })
      .finally(() => {
        q.active--;
        pump(cls);
      });
  }
}

function stats() {
  const out = {};
  for (const [cls, q] of Object.entries(queues)) {
    out[cls] = { active: q.active, queued: q.waiting.length };
  }
  return out;
}

module.exports = { enqueue, stats };