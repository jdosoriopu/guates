export const CATA_STATUS = { borrador: "Borrador", abierta: "Abierta", terminada: "Terminada" };

export const people = (n) => `${n} ${n === 1 ? "persona" : "personas"}`;
export const coffeesLabel = (n) => `${n} ${n === 1 ? "café" : "cafés"}`;

export function nextAction(detail) {
  if (detail.status !== "abierta") return null;
  const open = detail.coffees.find((c) => c.state === "abierto");
  if (open) return { kind: "recuento", position: open.position, label: "Mostrar lo que encontró la sala" };
  const counting = detail.coffees.find((c) => c.state === "recuento");
  if (counting) return { kind: "revelar", position: counting.position, label: "Revelar quién era" };
  const pending = detail.coffees.find((c) => c.state === "pendiente");
  if (pending) return { kind: "abrir-cafe", position: pending.position, label: `Abrir café ${pending.position}` };
  return { kind: "terminar", label: "Terminar la cata" };
}

// A confirm keeps what it was asked about; a poll that moves the evening past it cancels it instead of retargeting it.
export function confirmStillValid(pending, detail) {
  if (detail.status !== "abierta") return false;
  if (pending.kind === "recuento") return detail.coffees.some((c) => c.position === pending.position && c.state === "abierto");
  if (pending.kind === "quitar") return detail.guests.some((g) => g.id === pending.guestId);
  return pending.kind === "terminar";
}
