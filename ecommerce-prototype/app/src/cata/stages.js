const coffee = (position) => `el café ${position}`;

export const STAGE_COPY = {
  fragancia: { name: "Fragancia", gloss: "en seco", hand: "primero, la nariz", question: (p) => `¿A qué huele ${coffee(p)}?` },
  aroma: {
    name: "Aroma",
    gloss: "con el agua",
    hand: "rompe la costra y acércate",
    question: (p) => `¿A qué huele ahora ${coffee(p)}?`,
    note: "La costra es la capa de café que queda flotando.",
  },
  caliente: { name: "Caliente", gloss: "primer sorbo", hand: "un sorbo, con cuidado", question: (p) => `¿A qué sabe ${coffee(p)}?` },
  tibio: { name: "Tibio", gloss: "", hand: "otro sorbo, sin afán", question: (p) => `¿A qué sabe ahora ${coffee(p)}?` },
  frio: { name: "Frío", gloss: "", hand: "el último sorbo", question: (p) => `Ya frío, ¿a qué sabe ${coffee(p)}?` },
  cierre: { name: "Cierre", gloss: "" },
};

const LISTO = {
  fragancia: "Listo con la fragancia",
  aroma: "Listo con el aroma",
  caliente: "Listo con el café caliente",
  tibio: "Listo con el café tibio",
  frio: "Listo con el café frío",
};

export const listoLabel = (stage) => LISTO[stage] ?? "Listo";
