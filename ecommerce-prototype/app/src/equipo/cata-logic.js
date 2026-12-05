import { nextStage } from "../../generated/cata-stages.js";

export const CATA_STATUS = { borrador: "Borrador", abierta: "Abierta", terminada: "Terminada" };

export const people = (n) => `${n} ${n === 1 ? "persona" : "personas"}`;
export const coffeesLabel = (n) => `${n} ${n === 1 ? "café" : "cafés"}`;

const STAGE_BUTTON = {
  fragancia: "Empezar fragancia",
  aroma: "Empezar aroma",
  caliente: "Empezar caliente",
  tibio: "Empezar tibio",
  frio: "Empezar frío",
  cierre: "Empezar el cierre",
  resultados: "Mostrar resultados",
};

export const byMoments = (detail) => detail.format === "momentos";

export function nextAction(detail) {
  if (detail.status !== "abierta") return null;
  const moments = byMoments(detail);
  if (moments && detail.stage !== "resultados") {
    const stage = nextStage(detail.stage);
    return { kind: "etapa", stage, label: STAGE_BUTTON[stage] };
  }
  const open = detail.coffees.find((c) => c.state === "abierto");
  if (open) return { kind: "recuento", position: open.position, label: "Mostrar lo que encontró la sala" };
  const counting = detail.coffees.find((c) => c.state === "recuento");
  if (counting) return { kind: "revelar", position: counting.position, label: "Revelar quién era" };
  const pending = detail.coffees.find((c) => c.state === "pendiente");
  if (pending && moments) return { kind: "recuento", position: pending.position, label: "Mostrar lo que encontró la sala" };
  if (pending) return { kind: "abrir-cafe", position: pending.position, label: `Abrir café ${pending.position}` };
  return { kind: "terminar", label: "Terminar la cata" };
}

// A confirm keeps what it was asked about; a poll that moves the evening past it cancels it instead of retargeting it.
export function confirmStillValid(pending, detail) {
  if (detail.status !== "abierta") return false;
  if (pending.kind === "recuento") return detail.coffees.some((c) => c.position === pending.position && c.state === "abierto");
  if (pending.kind === "etapa") return nextStage(detail.stage) === pending.stage;
  if (pending.kind === "quitar") return detail.guests.some((g) => g.id === pending.guestId);
  return pending.kind === "terminar";
}
