// SPDX-License-Identifier: Apache-2.0
// Build: single-file ESM + UMD (global ForgeTopo) + .d.ts. No CDN, offline.
import { build } from "esbuild";
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { gzipSync } from "node:zlib";

const banner =
  "/*! ForgeTopo 0.1.0 — Apache-2.0. Bundles Cytoscape.js 3.35.1 (MIT, " +
  "Copyright (c) 2016-2026 The Cytoscape Consortium) — see NOTICE. */";

rmSync("dist", { recursive: true, force: true });
mkdirSync("dist", { recursive: true });

await build({
  entryPoints: ["src/index.ts"],
  bundle: true,
  minify: true,
  format: "esm",
  target: "es2022",
  outfile: "dist/forgetopo.mjs",
  banner: { js: banner },
});

// UMD: esbuild IIFE wrapped in a UMD factory so classic <script> (file://
// demo), CommonJS require(), and AMD all work from one file.
const iife = await build({
  entryPoints: ["src/index.ts"],
  bundle: true,
  minify: true,
  format: "iife",
  globalName: "ForgeTopo",
  target: "es2022",
  write: false,
});
const umd =
  banner + "\n" +
  "(function (root, factory) {\n" +
  "  if (typeof module === 'object' && module.exports) module.exports = factory();\n" +
  "  else if (typeof define === 'function' && define.amd) define(factory);\n" +
  "  else root.ForgeTopo = factory();\n" +
  "})(typeof self !== 'undefined' ? self : this, function () {\n" +
  iife.outputFiles[0].text +
  "\nreturn ForgeTopo;\n});\n";
writeFileSync("dist/forgetopo.umd.js", umd);

execFileSync("npx", ["tsc", "-p", "tsconfig.json"], { stdio: "inherit" });

for (const file of ["dist/forgetopo.mjs", "dist/forgetopo.umd.js"]) {
  const bytes = readFileSync(file);
  const gz = gzipSync(bytes, { level: 9 });
  console.log(
    `${file}: ${(bytes.length / 1024).toFixed(1)} KB min, ` +
    `${(gz.length / 1024).toFixed(1)} KB gzip ` +
    `(gate <=600 KB min / <=180 KB gzip: ` +
    `${bytes.length <= 600 * 1024 && gz.length <= 180 * 1024 ? "PASS" : "FAIL"})`,
  );
}
