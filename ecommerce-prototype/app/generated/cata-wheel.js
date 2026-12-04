// Generated from server/src/cata-wheel.js by scripts/cata-wheel.mjs. Do not edit.
// The flavour wheel for catas. Pure on purpose: app/scripts/cata-wheel.mjs copies it into the app.
// Names and colours follow the printed wheel (the colours are its own, not Guates tokens).
// Order is the wheel's order of the design: pleasant families first, "Otros" last.

export const MAX_PICKS = 40;

const F = (name, color, groups) => ({ name, color, groups });
const G = (name, color, words = [], note = null) => ({ name, color, words, note });
const W = (name, color, note = null) => ({ name, color, note });

const SOURCE = [
  F("Afrutado", "#ed1c24", [
    G("Bayas", "#ee2e4a", [W("Mora", "#0a0919"), W("Frambuesa", "#e22e86"), W("Arándano", "#6569ab"), W("Fresa", "#ee2b3b")]),
    G("Frutos secos", "#d5444e", [W("Pasas de uva", "#9d2378"), W("Pasas de ciruela", "#84548e")]),
    G("Otras frutas", "#f16548", [
      W("Coco", "#e28d2a"), W("Cereza", "#e61358"), W("Granada", "#ef4b5f"), W("Piña", "#f89c1b"),
      W("Uva", "#9dc435"), W("Manzana", "#6bc070"), W("Durazno", "#f27f51"), W("Pera", "#b1a820"),
    ]),
    G("Cítricos", "#fdb812", [W("Pomelo", "#f05a5d"), W("Naranja", "#f47820"), W("Limón", "#f6d700"), W("Lima", "#8fc154")]),
  ]),
  F("Floral", "#ec008b", [
    G("Té negro", "#ad657c"),
    G("Flores", "#ef5893", [W("Manzanilla", "#fbaf25"), W("Rosa", "#e373a5"), W("Jazmín", "#fffde8")]),
  ]),
  F("Dulce", "#f16521", [
    G("Azúcar morena", "#cd7b90", [W("Melaza", "#230008"), W("Jarabe de arce", "#d75e25"), W("Caramelizado", "#dea028"), W("Miel", "#f47c28")]),
    G("Vainilla", "#f6987c"),
    G("Aroma de vainilla", "#f37f87"),
    G("Aromáticos dulces", "#cb3d6b", [], "olor dulce, sin un sabor preciso"),
  ]),
  F("Nueces y cacao", "#997b79", [
    G("Nueces", "#b6958c", [W("Maní", "#e3b508"), W("Avellana", "#935f22"), W("Almendra", "#d8a89b")]),
    G("Cacao", "#b27022", [W("Chocolate", "#6b281f"), W("Chocolate amargo", "#4a271d")]),
  ]),
  F("Especias", "#b81141", [
    G("Acre", "#724763", [], "picante seco, que raspa la nariz"),
    G("Pimienta", "#dd1932"),
    G("Especias marrones", "#bc404c", [W("Anís", "#c79e1c"), W("Nuez moscada", "#a51919"), W("Canela", "#e5912f"), W("Clavo", "#b4786d")]),
  ]),
  F("Tostado", "#d23828", [
    G("Tabaco de pipa", "#a49562"),
    G("Tabaco", "#ceb37f"),
    G("Quemado", "#b67f4d", [
      W("Acre", "#afa068", "humo áspero, que raspa la garganta"), W("Ceniza", "#93a792"), W("Humo", "#a77e34"), W("Marrón tostado", "#835622"),
    ]),
    G("Cereal", "#e3bc2f", [W("Grano", "#cfa488"), W("Malta", "#e99a65")]),
  ]),
  F("Verde y vegetal", "#017e3b", [
    G("Aceite de oliva", "#9fb028"),
    G("Crudo", "#6b8b38", [], "como grano o verdura sin cocinar"),
    G("Verde", "#0bb151", [
      W("Inmaduro", "#a8c846"), W("Vaina", "#48b349", "como la vaina de la arveja"), W("Fresco", "#00ab6f"),
      W("Verde oscuro", "#005f3d"), W("Vegetal", "#09b26a"), W("Heno", "#9e9e23"), W("Herbáceo", "#7ac258"),
    ]),
    G("Leguminoso", "#6e9e94", [], "como fríjol o arveja cruda"),
  ]),
  F("Ácido y fermentado", "#f4cd00", [
    G("Ácido", "#e0d728", [
      W("Aromáticos ácidos", "#c0bc1d", "olor ácido, como a fruta muy verde"),
      W("Ácido acético", "#9ec48a", "como vinagre"),
      W("Ácido butírico", "#d5c408", "como mantequilla rancia"),
      W("Ácido isovalérico", "#71c059", "como queso curado"),
      W("Ácido cítrico", "#e4d40b", "como limón"),
      W("Ácido málico", "#b4c325", "como manzana verde"),
    ]),
    G("Alcohol y fermentado", "#b0a017", [
      W("Avinado", "#a50770", "recuerda al vino"), W("Whisky", "#b03a53"), W("Fermentado", "#d2a807"),
      W("Sobre maduro", "#7d702a", "fruta que ya se pasó"),
    ]),
  ]),
  F("Otros", "#00a5d0", [
    G("Papel y humedad", "#9bbbca", [
      W("Rancio", "#657d6b"), W("Cartón", "#d9c145"), W("Papel", "#ffffff"), W("Madera", "#715c27"), W("Mohoso", "#a0ab74"),
      W("Polvo", "#caa769"), W("Tierra", "#958648"), W("Animal", "#a4a681"), W("Carne o caldo", "#ca8078"),
      W("Fenólico", "#e77c87", "como esparadrapo o plástico caliente"),
    ]),
    G("Químico", "#62c5db", [
      W("Amargo", "#6fc8be"), W("Salado", "#f5fbfe"), W("Medicinal", "#60a8c3", "como jarabe o botiquín"),
      W("Petróleo", "#00a9bf"), W("Zorrillo", "#5d8295"), W("Goma", "#001732"),
    ]),
  ]),
];

const slug = (name) => name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/ /g, "-");

const withNote = (entry, note) => (note ? { ...entry, note } : entry);

export const WHEEL = SOURCE.map((f) => {
  const fid = slug(f.name);
  return {
    id: fid,
    name: f.name,
    color: f.color,
    groups: f.groups.map((g) => {
      const gid = `${fid}/${slug(g.name)}`;
      const words = g.words.map((w) => withNote({ id: `${gid}/${slug(w.name)}`, name: w.name, color: w.color }, w.note));
      return withNote({ id: gid, name: g.name, color: g.color, words }, g.note);
    }),
  };
});

export const ENTRIES = new Map();
for (const f of WHEEL) {
  const add = (e, depth, group) => ENTRIES.set(e.id, { id: e.id, name: e.name, color: e.color, note: e.note ?? null, depth, family: f.id, group, index: ENTRIES.size });
  add(f, "family", null);
  for (const g of f.groups) {
    add(g, "group", g.id);
    for (const w of g.words) add(w, "word", g.id);
  }
}

export const byWheelOrder = (a, b) => ENTRIES.get(a).index - ENTRIES.get(b).index;

// A pick is dropped when another pick lies beneath it: its id plus "/" prefixes the other.
export function mostPrecise(ids) {
  const known = [...new Set(ids)].filter((id) => ENTRIES.has(id));
  return known.filter((id) => !known.some((other) => other.startsWith(`${id}/`))).sort(byWheelOrder);
}

const luminance = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

// Black or white, whichever contrasts more (WCAG ratios against L=0 and L=1).
export function inkOn(hex) {
  const l = luminance(hex);
  return (l + 0.05) / 0.05 >= 1.05 / (l + 0.05) ? "#000000" : "#ffffff";
}
