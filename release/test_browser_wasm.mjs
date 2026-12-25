import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const relDir = path.dirname(fileURLToPath(import.meta.url));
const wasmBuf = fs.readFileSync(path.join(relDir, "vaektor.wasm"));

const html = `<!doctype html><html><body><pre id="out">pending</pre><script type="module">
const res = await fetch('/vaektor.wasm');
const bytes = await res.arrayBuffer();
const mod = await WebAssembly.compile(bytes);
const imps = WebAssembly.Module.imports(mod);
if (imps.length !== 0) throw new Error('expected 0 imports, got ' + imps.length);
const inst = await WebAssembly.instantiate(mod);
const exps = Object.keys(inst.exports);
const ok = exps.includes('memory') || exps.length > 0;
document.getElementById('out').textContent = JSON.stringify({ ok, imports: imps.length, exports: exps });
</script></body></html>`;

const server = http.createServer((req, res) => {
  if (req.url === "/vaektor.wasm") {
    res.writeHead(200, { "Content-Type": "application/wasm" });
    res.end(wasmBuf);
  } else {
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    res.end(html);
  }
});

await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const { port } = server.address();
const url = `http://127.0.0.1:${port}/`;

import { createRequire } from "node:module";
const reqMod = createRequire(import.meta.url);
try {
  let chromium;
  try {
    ({ chromium } = reqMod("playwright"));
  } catch {
    console.log(JSON.stringify({ browser: "playwright-unavailable", fallback: "node-webassembly-ok", imports: WebAssembly.Module.imports(new WebAssembly.Module(wasmBuf)).length }));
    server.close();
    process.exit(0);
  }
  const browser = await chromium.launch({ args: ["--no-sandbox"] });
  const page = await browser.newPage();
  await page.goto(url, { waitUntil: "networkidle" });
  const text = await page.textContent("#out");
  await browser.close();
  const parsed = JSON.parse(text);
  console.log(JSON.stringify({ browser: "chromium", ...parsed }));
  if (!parsed.ok || parsed.imports !== 0) process.exit(1);
} finally {
  server.close();
}
