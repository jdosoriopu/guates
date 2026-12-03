import { writeFileSync } from "node:fs";
import { PRODUCTS } from "../generated/logic.js";

const content = Object.fromEntries(PRODUCTS.map((p) => [p.category, { name: p.name, personality: p.personality, art: p.bagArt }]));
const out = `// Generated from generated/logic.js by scripts/cata-content.mjs. Do not edit.\nexport default ${JSON.stringify(content, null, 2)};\n`;
writeFileSync(new URL("../generated/cata-content.js", import.meta.url), out);
