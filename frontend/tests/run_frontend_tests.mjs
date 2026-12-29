import { build } from "esbuild";
import path from "node:path";
import os from "node:os";
import fs from "node:fs";
import { pathToFileURL } from "node:url";

const outFile = path.join(os.tmpdir(), `filesaathi-fe-test-${Date.now()}.mjs`);
try {
  await build({
    entryPoints: [path.resolve("tests/frontend.test.ts")],
    bundle: true,
    platform: "node",
    format: "esm",
    outfile: outFile,
  });
  const mod = await import(pathToFileURL(outFile).href);
  const res = mod.runAll();
  console.log(`Frontend unit tests passed: ${res.passed}/${res.total}`);
} finally {
  fs.rmSync(outFile, { force: true });
}
