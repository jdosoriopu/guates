// Generated from server/src/cata-stages.js by scripts/cata-wheel.mjs. Do not edit.
export const STAGES = ["fragancia", "aroma", "caliente", "frio", "cierre", "resultados"];
export const ACCEPTS = { fragancia: "picks", aroma: "picks", caliente: "picks", frio: "picks", cierre: "cierre", resultados: null };
export const MOMENTS = STAGES.filter((s) => ACCEPTS[s] === "picks");

export const stageIndex = (stage) => (stage === null ? -1 : STAGES.indexOf(stage));
export const nextStage = (stage) => STAGES[stageIndex(stage) + 1] ?? null;
