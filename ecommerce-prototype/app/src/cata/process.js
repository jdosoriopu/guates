// What "proceso" means, said once where the word first appears: at the reveal. General coffee knowledge only,
// never a claim about this particular coffee.
const NOTES = {
  natural: "En el proceso natural el grano se seca dentro de la fruta entera; suele dar una taza más dulce y frutal.",
  lavado: "En el proceso lavado se le quita la fruta al grano con agua antes de secarlo; suele dar una taza más limpia y fresca.",
  honey: "En el proceso honey el grano se seca con parte de la miel de la fruta, su pulpa pegajosa; suele dar una taza dulce y suave.",
};
const GENERAL = "El proceso es lo que se hace con el grano después de cosecharlo y hasta secarlo; cambia a qué sabe la taza.";

const clean = (process) => String(process ?? "").trim();

export const processLine = (process) => (clean(process) ? `proceso ${clean(process).toLowerCase()}` : null);

export function processNote(process) {
  const key = clean(process).toLowerCase();
  if (!key) return null;
  return Object.hasOwn(NOTES, key) ? NOTES[key] : GENERAL;
}
