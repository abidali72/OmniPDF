// Checks the served frontend pages for the preview feature after spawning the
// server. Exits 0 if the pages are correct.
const { spawn } = require("child_process");

const server = spawn(process.execPath, ["server/index.js"], {
  cwd: __dirname + "/..",
  env: { ...process.env, PORT: "3000" },
  stdio: ["ignore", "pipe", "pipe"],
});
let stderr = "";
server.stderr.on("data", (d) => (stderr += d));

let pass = 0;
let fail = 0;
function check(name, cond, extra) {
  if (cond) { console.log(`[PASS] ${name}${extra ? " " + extra : ""}`); pass++; }
  else { console.error(`[FAIL] ${name}${extra ? " " + extra : ""}`); fail++; }
}

(async () => {
  let up = false;
  for (let i = 0; i < 40 && !up; i++) {
    try { up = (await fetch("http://127.0.0.1:3000/api/v1/health")).ok; } catch (_) {}
    if (!up) await new Promise((r) => setTimeout(r, 250));
  }
  if (!up) { console.error("server didn't start:\n" + stderr); server.kill(); process.exit(1); }

  const home = await fetch("http://127.0.0.1:3000/");
  const homeText = await home.text();
  check("index.html served", home.status === 200 && homeText.includes("Edit &amp; Read"), "status=" + home.status);

  const toolJs = await fetch("http://127.0.0.1:3000/tool.js");
  const toolJsText = await toolJs.text();
  check("tool.js served + preview code", toolJs.status === 200 && toolJsText.includes("previewPanel") && toolJsText.includes("File upload failed."), "status=" + toolJs.status);

  const scriptJs = await fetch("http://127.0.0.1:3000/script.js");
  check("script.js served", scriptJs.status === 200, "status=" + scriptJs.status);

  const css = await fetch("http://127.0.0.1:3000/styles.css");
  const cssText = await css.text();
  check("styles.css preview css", css.status === 200 && cssText.includes("preview-frame-wrap"), "status=" + css.status);

  const toolPage = await fetch("http://127.0.0.1:3000/tool.html?tool=merge");
  check("tool.html served", toolPage.status === 200, "status=" + toolPage.status);

  console.log(`\nFRONTEND RESULT: ${pass} passed, ${fail} failed`);
  server.kill();
  process.exit(fail ? 1 : 0);
})().catch(async (e) => {
  console.error("ERROR:", e);
  server.kill();
  process.exit(1);
});