// Generated from server/src/cata-stages.js by scripts/cata-wheel.mjs. Do not edit.
export const STAGES = ["fragancia", "aroma", "caliente", "tibio", "frio", "cierre", "resultados"];
export const MOMENTS = STAGES.slice(0, 5);
export const ACCEPTS = { fragancia: "picks", aroma: "picks", caliente: "picks", tibio: "picks", frio: "picks", cierre: "cierre", resultados: null };

export const stageIndex = (stage) => (stage === null ? -1 : STAGES.indexOf(stage));
export const nextStage = (stage) => STAGES[stageIndex(stage) + 1] ?? null;
