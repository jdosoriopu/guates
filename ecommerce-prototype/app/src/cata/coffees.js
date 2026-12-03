import content from "../../generated/cata-content.js";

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
