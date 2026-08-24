// Shared metrics module.
// Both the API (server/index.js) and the worker (server/tools/index.js)
// need to record job lifecycle events, so the counters live here in a module
// that is imported by both.
const metrics = {
  jobsCreated: 0,
  jobsCompleted: 0,
  jobsFailed: 0,
  jobsExpired: 0,
  jobsCancelled: 0,
  uploadsReceived: 0,
  downloadsServed: 0,
  previewsServed: 0,
  rateLimited: 0,
  byTool: {},
  startedAt: Date.now(),
};

function recordMetric(name, tool) {
  switch (name) {
    case "rateLimited":
      metrics.rateLimited++;
      break;
    case "jobsCreated":
      metrics.jobsCreated++;
      if (tool) metrics.byTool[tool] = (metrics.byTool[tool] || 0) + 1;
      break;
    case "jobsCompleted":
      metrics.jobsCompleted++;
      break;
    case "jobsFailed":
      metrics.jobsFailed++;
      break;
    case "jobsExpired":
      metrics.jobsExpired++;
      break;
    case "jobsCancelled":
      metrics.jobsCancelled++;
      break;
    case "uploadsReceived":
      metrics.uploadsReceived++;
      break;
    case "downloadsServed":
      metrics.downloadsServed++;
      break;
    case "previewsServed":
      metrics.previewsServed++;
      break;
    default:
      break;
  }
}

function snapshot() {
  return {
    jobsCreated: metrics.jobsCreated,
    jobsCompleted: metrics.jobsCompleted,
    jobsFailed: metrics.jobsFailed,
    jobsExpired: metrics.jobsExpired,
    jobsCancelled: metrics.jobsCancelled,
    uploadsReceived: metrics.uploadsReceived,
    downloadsServed: metrics.downloadsServed,
    previewsServed: metrics.previewsServed,
    rateLimited: metrics.rateLimited,
    byTool: { ...metrics.byTool },
    uptimeMs: Date.now() - metrics.startedAt,
  };
}

module.exports = { metrics, recordMetric, snapshot };
