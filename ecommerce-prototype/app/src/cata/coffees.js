import content from "../../generated/cata-content.js";
import { processLine } from "./process.js";

// The reveal's data sections sit on this pair; the coffee's own tone is only for its header band.
export const BODY = { ground: "crema-de-papel", ink: "cafe-de-origen" };

export const NEUTRAL = { name: null, personality: null, art: "granos", tone: "crema-de-papel", ink: "cafe-de-origen", artInk: "cafe-de-origen" };

// ink and artInk are the first entry of Guates.textPairs[tone]; tests/cata.test.js checks them against the design system.
const COLOURS = {
  chiguiro: { tone: "cafe-de-origen", ink: "crema-de-papel", artInk: "crema-de-papel" },
  nutria: { tone: "azul-exploracion", ink: "crema-de-papel", artInk: "crema-de-papel" },
  colibri: { tone: "verde-moriche", ink: "crema-de-papel", artInk: "crema-de-papel" },
  perezoso: { tone: "sol-de-sabana", ink: "verde-moriche", artInk: "verde-moriche" },
  el_elegante: { tone: "cereza-profunda", ink: "crema-de-papel", artInk: "crema-de-papel" },
};

export function coffeeLook(contentKey) {
  const c = Object.hasOwn(content, contentKey ?? "") ? content[contentKey] : null;
  if (!c || !COLOURS[contentKey]) return NEUTRAL;
  return { name: c.name, personality: c.personality, art: c.art, ...COLOURS[contentKey] };
}

// A branded coffee is shown by its Guates name, with the variant it was in the detail line.
export function revealText(identity) {
  const look = coffeeLook(identity.contentKey);
  const branded = look.name != null;
  const detail = [branded ? identity.name : null, processLine(identity.process)].filter(Boolean).join(" · ");
  return { look, name: branded ? look.name : identity.name, detail };
}

// The name on one line, with the variant for a branded coffee: two variants of one brand never read the same.
export function fullName(identity) {
  const { look, name } = revealText(identity);
  return look.name != null ? `${name} · ${identity.name}` : name;
}
