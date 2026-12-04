import { readFileSync, writeFileSync } from "node:fs";

for (const name of ["cata-wheel.js", "cata-stages.js"]) {
  const source = readFileSync(new URL(`../../server/src/${name}`, import.meta.url), "utf8");
  const out = `// Generated from server/src/${name} by scripts/cata-wheel.mjs. Do not edit.\n${source}`;
  writeFileSync(new URL(`../generated/${name}`, import.meta.url), out);
}
