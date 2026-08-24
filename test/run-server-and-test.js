// Runs a test script against a freshly spawned server on :3000 (default of the
// existing smoke tests), then shuts the server down. Usage:
//   node test/run-server-and-test.js test/smoke-all.js
const { spawn } = require("child_process");

const testFile = process.argv[2] || "test/smoke-all.js";

const server = spawn(process.execPath, ["server/index.js"], {
  cwd: __dirname + "/..",
  env: { ...process.env, PORT: "3000" },
  stdio: ["ignore", "pipe", "pipe"],
});
let stderr = "";
server.stderr.on("data", (d) => (stderr += d));

(async () => {
  let up = false;
  for (let i = 0; i < 40 && !up; i++) {
    try {
      const r = await fetch("http://127.0.0.1:3000/api/v1/health");
      if (r.ok) up = true;
    } catch (_) {}
    if (!up) await new Promise((r) => setTimeout(r, 250));
  }
  if (!up) {
    console.error("server failed to start:\n" + stderr);
    server.kill();
    process.exit(1);
  }
  const child = spawn(process.execPath, [testFile], {
    stdio: "inherit",
    env: { ...process.env, PORT: "3000" },
  });
  child.on("exit", (code) => {
    server.kill();
    process.exitCode = code;
  });
})();