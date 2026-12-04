import { fullName } from "./coffees.js";
import { knownFinale, labelOf } from "./wheel-logic.js";

const list = (items) => (items.length < 2 ? items.join("") : `${items.slice(0, -1).join(", ")} y ${items.at(-1)}`);

const familyLine = ({ id, word }) => (word ? `${labelOf(id)}, sobre todo ${labelOf(word)}` : labelOf(id));

const wordOf = (finale) => ("family" in finale ? labelOf : (word) => word);

// The night's shared facts as plain lines: the guest's summary opens with them and the room's thank-you rests on them.
export function nightLines(raw) {
  const finale = knownFinale(raw);
  if (!finale) return [];
  return [
    finale.favourite.length > 0 && `El favorito de la sala: ${list(finale.favourite.map((c) => fullName(c.identity)))}`,
    finale.word && `La palabra de la noche: ${finale.word.word}`,
    finale.family && `La palabra de la noche: ${familyLine(finale.family)}`,
    finale.surprises.length > 0 && `Las sorpresas: ${finale.surprises.map(wordOf(finale)).join(", ")}`,
  ].filter(Boolean);
}
