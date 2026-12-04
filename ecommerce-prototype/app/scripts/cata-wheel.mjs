import { readFileSync, writeFileSync } from "node:fs";

const source = readFileSync(new URL("../../server/src/cata-wheel.js", import.meta.url), "utf8");
const out = `// Generated from server/src/cata-wheel.js by scripts/cata-wheel.mjs. Do not edit.\n${source}`;
writeFileSync(new URL("../generated/cata-wheel.js", import.meta.url), out);
