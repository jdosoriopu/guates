import { fullName } from "./coffees.js";

const list = (items) => (items.length < 2 ? items.join("") : `${items.slice(0, -1).join(", ")} y ${items.at(-1)}`);

// The night's shared facts as plain lines: the guest's summary opens with them and the room's thank-you rests on them.
export function nightLines(finale) {
  if (!finale) return [];
  return [
    finale.favourite.length > 0 && `El favorito de la sala: ${list(finale.favourite.map((c) => fullName(c.identity)))}`,
    finale.word && `La palabra de la noche: ${finale.word.word}`,
    finale.surprises.length > 0 && `Las sorpresas: ${finale.surprises.join(", ")}`,
  ].filter(Boolean);
}
