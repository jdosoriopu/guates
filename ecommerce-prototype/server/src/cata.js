import crypto from "node:crypto";
import { CatalogUnavailable } from "./catalog.js";
import { ENTRIES, MAX_PICKS } from "./cata-wheel.js";
import { wheelWords, wheelNight } from "./cata-wheel-counts.js";
import { STAGES, MOMENTS, ACCEPTS, nextStage, stageIndex } from "./cata-stages.js";
import { mergedRows, momentLayers, surpriseMoments } from "./cata-moments.js";

export const DEFAULT_WORDS = ["chocolate", "panela", "caramelo", "miel", "frutos rojos", "frutas tropicales", "cítricos", "flores", "nueces", "vainilla", "especias", "pan tostado", "hierbas frescas", "vino"];
export const CONTENT_KEYS = ["chiguiro", "nutria", "colibri", "perezoso", "el_elegante"];

// No 0/O or 1/I/L, so a code read aloud or off a screen can't be mistyped.
const CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
const CODE_LENGTH = 6;
const MAX = { sessionName: 80, date: 80, place: 80, coffees: 12, coffeeName: 60, notes: 280, word: 24, guestName: 40, guests: 60, text: 280 };
const SCALES = ["sweetness", "acidity", "body", "liking"];
const WORDS_RANGE = { min: 6, max: 24 };
const COPY_SUFFIX = " (copia)";

export class CataError extends Error {
  constructor(status, code, message) {
    super(message);
    this.name = "CataError";
    this.status = status;
    this.code = code;
  }
}

const invalid = (message) => new CataError(422, "invalid", message);
const notFound = () => new CataError(404, "not_found", "No encontramos esta cata.");
const notDraft = () => new CataError(409, "not_draft", "Esta cata ya empezó y no se puede editar.");
const notStarted = () => new CataError(409, "not_started", "Esta cata todavía no empieza.");
const alreadyFinished = () => new CataError(409, "finished", "Esta cata ya terminó.");
const locked = () => new CataError(409, "locked", "Este café ya se cerró.");
const notOpen = () => new CataError(409, "not_open", "Este café todavía no está abierto.");
const outOfOrder = () => new CataError(409, "out_of_order", "Primero revela el café anterior.");
const unknownStage = () => new CataError(404, "not_found", "No encontramos esa etapa.");
const wrongFormat = () => new CataError(409, "wrong_format", "Esta cata no funciona así.");
const invalidAnswers = () => new CataError(422, "invalid_answers", "Revisa tus respuestas.");
const unknownGuest = () => new CataError(401, "unknown_guest", "Ya no estás en esta cata.");
const hashToken = (token) => crypto.createHash("sha256").update(token).digest("hex");
// A poll that already holds this version is answered with nothing, after the caller is known and before anything is built.
const upToDate = (session, seen) => seen !== undefined && String(session.version) === seen;

export function tastingName(raw) {
  const name = String(raw ?? "")
    .replace(/\s*\d+([.,]\d+)?\s*(g|gr|grs|kg|kl)\.?\s*$/i, "")
    .replace(/\s+/g, " ")
    .trim();
  if (/\p{Ll}/u.test(name)) return name;
  return name.toLowerCase().replace(/(^|\s)(\p{L})/gu, (_, space, letter) => space + letter.toUpperCase());
}

function requiredText(value, max, { empty, tooLong }) {
  const text = typeof value === "string" ? value.trim() : "";
  if (!text) throw invalid(empty);
  if (text.length > max) throw invalid(tooLong);
  return text;
}

function optionalText(value, max, tooLong) {
  if (value == null) return null;
  if (typeof value !== "string") throw invalid(tooLong);
  const text = value.trim();
  if (text.length > max) throw invalid(tooLong);
  return text || null;
}

const sessionName = (value) =>
  requiredText(value, MAX.sessionName, { empty: "Ponle un nombre a la cata.", tooLong: `El nombre de la cata puede tener hasta ${MAX.sessionName} caracteres.` });

function normalizeWords(words) {
  if (!Array.isArray(words)) throw invalid("Agrega la lista de palabras.");
  const seen = new Set();
  const clean = [];
  for (const raw of words) {
    if (typeof raw !== "string") throw invalid("Cada palabra debe ser un texto.");
    const word = raw.trim();
    const key = word.toLocaleLowerCase("es");
    if (!word || seen.has(key)) continue;
    if (word.length > MAX.word) throw invalid(`Cada palabra puede tener hasta ${MAX.word} caracteres.`);
    seen.add(key);
    clean.push(word);
  }
  if (clean.length < WORDS_RANGE.min || clean.length > WORDS_RANGE.max) {
    throw invalid(`La lista necesita entre ${WORDS_RANGE.min} y ${WORDS_RANGE.max} palabras distintas.`);
  }
  return clean;
}

const coffeeJson = (c) => ({
  position: c.position,
  source: c.source,
  categoryKey: c.category_key,
  contentKey: c.content_key,
  variantId: c.variant_id,
  name: c.name,
  process: c.process,
  guatesNotes: c.guates_notes,
  state: c.state,
});

// The one place the blind rule is enforced: identity leaves the server only for a revealed coffee or a finished session.
// During the recuento the group picture is shown on its own, before anyone learns which coffee it was.
export function coffeeView(c, { finished = false, answers = null, reveal = () => null } = {}) {
  const view = { position: c.position, state: c.state, answers };
  if (c.state === "recuento" || c.state === "revelado") view.group = reveal(c);
  if (c.state !== "revelado" && !finished) return view;
  view.identity = { name: c.name, contentKey: c.content_key, process: c.process, guatesNotes: c.guates_notes };
  return view;
}

const answersJson = (row) =>
  row && {
    words: JSON.parse(row.words ?? "[]"),
    sweetness: row.sweetness,
    acidity: row.acidity,
    body: row.body,
    liking: row.liking,
    text: row.text ?? "",
    done: row.done === 1,
  };

const average = (values) => (values.length ? Math.round((values.reduce((a, b) => a + b, 0) / values.length) * 10) / 10 : null);

export function groupPicture(rows, words, vocabulary = "lista") {
  const answered = rows.filter((r) => r.words.length > 0 || SCALES.some((k) => r[k] != null) || r.text.trim() !== "");
  if (vocabulary === "rueda") {
    const picture = { people: answered.length, vocabulary, ...wheelWords(answered) };
    for (const k of SCALES) picture[k] = average(answered.map((r) => r[k]).filter((v) => v != null));
    return picture;
  }
  const counts = new Map(words.map((w) => [w, 0]));
  for (const r of answered) for (const w of r.words) if (counts.has(w)) counts.set(w, counts.get(w) + 1);
  const picture = {
    people: answered.length,
    // Stable sort keeps the session's word order among ties.
    words: [...counts].filter(([, n]) => n > 0).map(([word, count]) => ({ word, count })).sort((a, b) => b.count - a.count),
  };
  for (const k of SCALES) picture[k] = average(answered.map((r) => r[k]).filter((v) => v != null));
  picture.surprises = answered.length >= 3 ? words.filter((w) => counts.get(w) === 1).slice(0, 3) : [];
  return picture;
}

// The night's closing picture, from the revealed coffees: the best-liked ones (ties all stay), the word with the most
// picks across coffees (ties go to the session's word order) and every surprise word once. A wheel cata names the
// night's family instead of a word.
export function nightFinale(coffees, words, vocabulary = "lista") {
  const likings = coffees.map((c) => c.group.liking).filter((v) => v != null);
  const top = likings.length ? Math.max(...likings) : null;
  const favourite = top == null ? [] : coffees.filter((c) => c.group.liking === top).map((c) => ({ position: c.position, identity: c.identity, liking: top }));
  if (vocabulary === "rueda") {
    const { family, surprises } = wheelNight(coffees);
    return { favourite, word: null, family, surprises };
  }
  const totals = new Map(words.map((w) => [w, 0]));
  for (const c of coffees) for (const { word, count } of c.group.words) if (totals.has(word)) totals.set(word, totals.get(word) + count);
  let word = null;
  for (const [w, count] of totals) if (count > 0 && (!word || count > word.count)) word = { word: w, count };
  const surprised = new Set(coffees.flatMap((c) => c.group.surprises));
  return {
    favourite,
    word,
    surprises: words.filter((w) => surprised.has(w)),
  };
}

function parseAnswers(body, session) {
  const wheel = session.vocabulary === "rueda";
  const allowed = wheel ? ENTRIES : new Set(JSON.parse(session.words));
  const words = body?.words ?? [];
  const text = body?.text ?? "";
  const done = body?.done ?? false;
  if (!Array.isArray(words) || !words.every((w) => allowed.has(w))) throw invalidAnswers();
  if (wheel && new Set(words).size > MAX_PICKS) throw invalidAnswers();
  if (typeof text !== "string" || text.trim().length > MAX.text || typeof done !== "boolean") throw invalidAnswers();
  const scales = {};
  for (const k of SCALES) {
    const v = body?.[k] ?? null;
    if (v !== null && !(Number.isInteger(v) && v >= 1 && v <= 5)) throw invalidAnswers();
    scales[k] = v;
  }
  return { words: [...new Set(words)], ...scales, text: text.trim(), done };
}

function parsePicks(body) {
  const words = body?.words;
  if (!Array.isArray(words) || !words.every((w) => ENTRIES.has(w))) throw invalidAnswers();
  const unique = [...new Set(words)];
  if (unique.length > MAX_PICKS) throw invalidAnswers();
  return unique;
}

// kind is "picks", "cierre" or "listo". Throws unless the session is in `stage` and that stage takes this kind.
function saving(session, stage, kind) {
  if (session.status === "terminada") throw alreadyFinished();
  if (session.format === "cafes") throw wrongFormat();
  if (stageIndex(stage) < stageIndex(session.stage)) throw locked();
  if (stage !== session.stage) throw notOpen();
  if (kind !== "listo" && ACCEPTS[stage] !== kind) throw notOpen();
}

const currentPosition = (coffees) =>
  coffees.find((c) => c.state === "abierto" || c.state === "recuento")?.position ?? coffees.filter((c) => c.state === "revelado").at(-1)?.position ?? null;

export function createCata({ db, catalog, now = Date.now, randomBytes = crypto.randomBytes, legacyVocabulary = false }) {
  const stamp = () => new Date(now()).toISOString();

  function tx(fn) {
    db.exec("BEGIN");
    try {
      const result = fn();
      db.exec("COMMIT");
      return result;
    } catch (err) {
      db.exec("ROLLBACK");
      throw err;
    }
  }

  // Rejection sampling keeps every character equally likely (256 is not a multiple of 31).
  function newCode() {
    const limit = 256 - (256 % CODE_ALPHABET.length);
    let code = "";
    while (code.length < CODE_LENGTH) {
      for (const byte of randomBytes(CODE_LENGTH)) {
        if (byte < limit && code.length < CODE_LENGTH) code += CODE_ALPHABET[byte % CODE_ALPHABET.length];
      }
    }
    return code;
  }

  // A wheel session keeps an empty words list; the wheel itself is its vocabulary.
  function insertSession({ name, date, place, vocabulary, format }) {
    const words = vocabulary === "lista" ? DEFAULT_WORDS : [];
    const at = stamp();
    const roomKey = randomBytes(24).toString("base64url");
    for (let attempt = 0; ; attempt++) {
      try {
        const { lastInsertRowid } = db
          .prepare("INSERT INTO cata_sessions (code, room_key, name, date_text, place_text, status, vocabulary, format, words, version, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 'borrador', ?, ?, ?, 1, ?, ?)")
          .run(newCode(), roomKey, name, date, place, vocabulary, format, JSON.stringify(words), at, at);
        return Number(lastInsertRowid);
      } catch (err) {
        const collision = /UNIQUE constraint failed: cata_sessions\.code/.test(err.message);
        if (!collision || attempt >= 9) throw err;
      }
    }
  }

  const sessionRow = (id) => {
    const row = Number.isSafeInteger(Number(id)) ? db.prepare("SELECT * FROM cata_sessions WHERE id = ?").get(Number(id)) : undefined;
    if (!row) throw notFound();
    return row;
  };
  const coffeeRows = (id) => db.prepare("SELECT * FROM cata_coffees WHERE session_id = ? ORDER BY position").all(id);
  const bump = (id) => db.prepare("UPDATE cata_sessions SET version = version + 1, updated_at = ? WHERE id = ?").run(stamp(), id);

  const insertCoffee = (sessionId, position, c) =>
    db
      .prepare("INSERT INTO cata_coffees (session_id, position, source, category_key, content_key, variant_id, name, process, guates_notes, state) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'pendiente')")
      .run(sessionId, position, c.source, c.categoryKey, c.contentKey, c.variantId, c.name, c.process, c.guatesNotes);

  const stageDoneGuests = (s) =>
    new Set(
      db
        .prepare("SELECT d.guest_id FROM cata_stage_done d JOIN cata_guests g ON g.id = d.guest_id WHERE g.session_id = ? AND d.stage = ?")
        .all(s.id, s.stage)
        .map((r) => r.guest_id),
    );

  const answerRows = (coffeeId) => db.prepare("SELECT * FROM cata_answers WHERE coffee_id = ?").all(coffeeId);
  // A cata by moments counts each guest once for the coffee, from their picks across the moments and their cierre.
  function group(c, s) {
    if (s.format !== "momentos") return groupPicture(answerRows(c.id).map(answersJson), JSON.parse(s.words), s.vocabulary);
    const picks = db
      .prepare("SELECT guest_id, moment, words FROM cata_moment_answers WHERE coffee_id = ?")
      .all(c.id)
      .map((r) => ({ guestId: r.guest_id, moment: r.moment, words: JSON.parse(r.words) }));
    const closing = answerRows(c.id).map((r) => ({ ...answersJson(r), guestId: r.guest_id }));
    const picture = groupPicture(mergedRows(picks, closing), [], "rueda");
    return { ...picture, moments: momentLayers(picks), surpriseMoments: surpriseMoments(picks, picture.surprises) };
  }
  const finaleOf = (coffees, s) =>
    nightFinale(coffees.filter((c) => c.state === "revelado").map((c) => coffeeView(c, { reveal: (rc) => group(rc, s) })), JSON.parse(s.words), s.vocabulary);

  function detail(id, seen) {
    const s = sessionRow(id);
    if (upToDate(s, seen)) return null;
    const words = JSON.parse(s.words);
    const rows = coffeeRows(s.id);
    const doneBy = new Map(
      db
        .prepare("SELECT a.coffee_id AS id, count(*) AS n FROM cata_answers a JOIN cata_coffees c ON c.id = a.coffee_id WHERE c.session_id = ? AND a.done = 1 GROUP BY a.coffee_id")
        .all(s.id)
        .map((r) => [r.id, r.n]),
    );
    const coffees = rows.map((c) => {
      const json = { ...coffeeJson(c), done: doneBy.get(c.id) ?? 0 };
      if (c.state === "recuento" || c.state === "revelado") json.group = group(c, s);
      return json;
    });
    const current = currentPosition(coffees);
    const currentId = rows.find((c) => c.position === current)?.id ?? null;
    const stageDone = stageDoneGuests(s);
    const doneGuests =
      s.format === "momentos"
        ? stageDone
        : new Set(db.prepare("SELECT guest_id FROM cata_answers WHERE coffee_id = ? AND done = 1").all(currentId).map((r) => r.guest_id));
    return {
      id: s.id,
      name: s.name,
      date: s.date_text,
      place: s.place_text,
      status: s.status,
      code: s.code,
      roomKey: s.room_key,
      vocabulary: s.vocabulary,
      format: s.format,
      stage: s.stage,
      words,
      version: s.version,
      current,
      coffees,
      stageDone: stageDone.size,
      guests: db
        .prepare("SELECT id, name FROM cata_guests WHERE session_id = ? ORDER BY id")
        .all(s.id)
        .map((g) => ({ id: g.id, name: g.name, done: doneGuests.has(g.id) })),
    };
  }

  function list() {
    return db
      .prepare(
        `SELECT s.id, s.name, s.date_text AS date, s.status, s.code,
          (SELECT count(*) FROM cata_guests g WHERE g.session_id = s.id) AS guests,
          (SELECT count(*) FROM cata_coffees c WHERE c.session_id = s.id) AS coffees
        FROM cata_sessions s ORDER BY s.created_at DESC, s.id DESC`,
      )
      .all()
      .map((r) => ({ ...r }));
  }

  function create(body) {
    const vocabulary = legacyVocabulary && body?.vocabulary === "lista" ? "lista" : "rueda";
    const id = insertSession({
      name: sessionName(body?.name),
      date: optionalText(body?.date, MAX.date, `La fecha puede tener hasta ${MAX.date} caracteres.`),
      place: optionalText(body?.place, MAX.place, `El lugar puede tener hasta ${MAX.place} caracteres.`),
      vocabulary,
      format: vocabulary === "lista" || (legacyVocabulary && body?.format === "cafes") ? "cafes" : "momentos",
    });
    return detail(id);
  }

  // A catalog coffee is snapshotted the first time a session saves it; from then on that session answers from its own
  // snapshot, whatever Pulso says or lacks later. Only a selection the session has never saved is looked up in the catalog.
  async function resolveCoffees(sessionId, coffees) {
    if (!Array.isArray(coffees)) throw invalid("Agrega la lista de cafés.");
    if (coffees.length > MAX.coffees) throw invalid(`Una cata puede tener hasta ${MAX.coffees} cafés.`);

    const stored = new Map(coffeeRows(sessionId).filter((c) => c.variant_id).map((c) => [c.variant_id, c]));
    let variants = null;
    if (coffees.some((c) => c?.source === "catalogo" && !stored.has(c.variantId))) {
      try {
        const { categories } = await catalog.get({ fresh: true });
        variants = new Map(categories.flatMap((cat) => cat.variants.map((v) => [v.id, { cat, v }])));
      } catch (err) {
        if (!(err instanceof CatalogUnavailable)) throw err;
      }
    }

    return coffees.map((c) => {
      const name = requiredText(c?.name, MAX.coffeeName, { empty: "Cada café necesita un nombre.", tooLong: `El nombre de cada café puede tener hasta ${MAX.coffeeName} caracteres.` });
      const guatesNotes = optionalText(c.guatesNotes, MAX.notes, `Las notas de Guates pueden tener hasta ${MAX.notes} caracteres.`);

      if (c.source === "otro") {
        const contentKey = c.contentKey ?? null;
        if (contentKey !== null && !CONTENT_KEYS.includes(contentKey)) throw invalid("Elige una de las fichas disponibles.");
        return { source: "otro", categoryKey: null, contentKey, variantId: null, name, process: null, guatesNotes };
      }
      if (c.source !== "catalogo") throw invalid("Cada café debe ser del catálogo u otro café.");

      const prev = stored.get(c.variantId);
      if (prev) return { source: "catalogo", categoryKey: prev.category_key, contentKey: prev.content_key, variantId: prev.variant_id, name, process: prev.process, guatesNotes };
      if (!variants) throw new CataError(503, "catalog_unavailable", "No pudimos consultar el catálogo. Intenta de nuevo o agrega el café como \"Otro café\".");
      const found = variants.get(c.variantId);
      if (!found) throw invalid("Uno de los cafés ya no está en el catálogo.");
      return { source: "catalogo", categoryKey: found.cat.key, contentKey: found.cat.content, variantId: found.v.id, name, process: found.v.process, guatesNotes };
    });
  }

  async function update(id, body) {
    const s = sessionRow(id);
    if (s.status !== "borrador") throw notDraft();
    const name = sessionName(body?.name);
    const date = optionalText(body?.date, MAX.date, `La fecha puede tener hasta ${MAX.date} caracteres.`);
    const place = optionalText(body?.place, MAX.place, `El lugar puede tener hasta ${MAX.place} caracteres.`);
    const words = s.vocabulary === "rueda" ? JSON.parse(s.words) : normalizeWords(body?.words);
    const coffees = await resolveCoffees(s.id, body?.coffees);

    // The catalog read above can take a whole Pulso call; the session may have been opened or deleted meanwhile.
    tx(() => {
      const { changes } = db
        .prepare("UPDATE cata_sessions SET name = ?, date_text = ?, place_text = ?, words = ? WHERE id = ? AND status = 'borrador'")
        .run(name, date, place, JSON.stringify(words), s.id);
      if (changes === 0) {
        sessionRow(s.id);
        throw notDraft();
      }
      db.prepare("DELETE FROM cata_coffees WHERE session_id = ?").run(s.id);
      coffees.forEach((c, i) => insertCoffee(s.id, i + 1, c));
      bump(s.id);
    });
    return detail(s.id);
  }

  function duplicate(id) {
    const s = sessionRow(id);
    const copyId = tx(() => {
      const newId = insertSession({
        name: s.name.slice(0, MAX.sessionName - COPY_SUFFIX.length) + COPY_SUFFIX,
        date: s.date_text,
        place: s.place_text,
        vocabulary: "rueda",
        format: "momentos",
      });
      for (const c of coffeeRows(s.id)) {
        insertCoffee(newId, c.position, { source: c.source, categoryKey: c.category_key, contentKey: c.content_key, variantId: c.variant_id, name: c.name, process: c.process, guatesNotes: c.guates_notes });
      }
      return newId;
    });
    return detail(copyId);
  }

  function remove(id) {
    const s = sessionRow(id);
    db.prepare("DELETE FROM cata_sessions WHERE id = ?").run(s.id);
  }

  function open(id) {
    const s = sessionRow(id);
    if (s.status === "terminada") throw alreadyFinished();
    if (s.status === "borrador") {
      tx(() => {
        const { n } = db.prepare("SELECT count(*) AS n FROM cata_coffees WHERE session_id = ?").get(s.id);
        if (n === 0) throw new CataError(422, "no_coffees", "Agrega al menos un café antes de abrir la cata.");
        db.prepare("UPDATE cata_sessions SET status = 'abierta' WHERE id = ? AND status = 'borrador'").run(s.id);
        bump(s.id);
      });
    }
    return detail(s.id);
  }

  const sessionByCode = (code) => {
    const row = db.prepare("SELECT * FROM cata_sessions WHERE code = ?").get(String(code ?? "").toUpperCase());
    if (!row) throw notFound();
    return row;
  };

  function join(code, rawName) {
    const name = typeof rawName === "string" ? rawName.trim() : "";
    if (!name || name.length > MAX.guestName) throw new CataError(422, "invalid_name", "Escribe tu nombre para entrar.");
    const token = randomBytes(32).toString("base64url");
    const guestId = tx(() => {
      const s = sessionByCode(code);
      if (s.status === "borrador") throw notStarted();
      if (s.status === "terminada") throw alreadyFinished();
      const { n } = db.prepare("SELECT count(*) AS n FROM cata_guests WHERE session_id = ?").get(s.id);
      if (n >= MAX.guests) throw new CataError(409, "full", "Esta cata ya está llena.");
      const { lastInsertRowid } = db
        .prepare("INSERT INTO cata_guests (session_id, name, token_hash, joined_at) VALUES (?, ?, ?, ?)")
        .run(s.id, name, hashToken(token), stamp());
      bump(s.id);
      return Number(lastInsertRowid);
    });
    return { token, guestId };
  }

  const guestIn = (s, token) => {
    const guest = token && db.prepare("SELECT id FROM cata_guests WHERE session_id = ? AND token_hash = ?").get(s.id, hashToken(token));
    if (!guest) throw unknownGuest();
    return guest;
  };

  // Who is saving, for the route's per-guest write budget.
  const guestId = (code, token) => guestIn(sessionByCode(code), token).id;

  function guestState(code, token, seen) {
    const s = sessionByCode(code);
    const guest = token ? guestIn(s, token) : null;
    if (upToDate(s, seen)) return null;
    if (!guest) return { version: s.version, session: { name: s.name, status: s.status } };

    const coffees = coffeeRows(s.id);
    const words = JSON.parse(s.words);
    const own = new Map(
      db
        .prepare("SELECT a.* FROM cata_answers a JOIN cata_coffees c ON c.id = a.coffee_id WHERE a.guest_id = ? AND c.session_id = ?")
        .all(guest.id, s.id)
        .map((row) => [row.coffee_id, answersJson(row)]),
    );
    const moments = new Map(coffees.map((c) => [c.id, {}]));
    for (const row of db
      .prepare("SELECT m.coffee_id, m.moment, m.words FROM cata_moment_answers m JOIN cata_coffees c ON c.id = m.coffee_id WHERE m.guest_id = ? AND c.session_id = ?")
      .all(guest.id, s.id)) {
      moments.get(row.coffee_id)[row.moment] = JSON.parse(row.words);
    }
    const state = {
      version: s.version,
      session: { name: s.name, status: s.status, total: coffees.length, vocabulary: s.vocabulary, words, format: s.format, stage: s.stage },
      current: currentPosition(coffees),
      coffees: coffees.map((c) => ({
        ...coffeeView(c, { finished: s.status === "terminada", answers: own.get(c.id) ?? null, reveal: (rc) => group(rc, s) }),
        moments: moments.get(c.id),
      })),
      done: db
        .prepare("SELECT stage FROM cata_stage_done WHERE guest_id = ?")
        .all(guest.id)
        .map((r) => r.stage)
        .sort((a, b) => stageIndex(a) - stageIndex(b)),
    };
    if (s.status === "terminada") state.finale = finaleOf(coffees, s);
    return state;
  }

  const keyMatches = (given, expected) => {
    const a = Buffer.from(String(given ?? ""));
    const b = Buffer.from(expected);
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  };

  // A wrong key answers exactly like an unknown code, so the feed never confirms that a code exists.
  function roomState(code, key, seen) {
    const s = sessionByCode(code);
    if (!keyMatches(key, s.room_key)) throw notFound();
    if (upToDate(s, seen)) return null;
    const coffees = coffeeRows(s.id);
    const position = currentPosition(coffees);
    const coffee = coffees.find((c) => c.position === position);
    const view = coffee && coffeeView(coffee, { finished: s.status === "terminada", reveal: (rc) => group(rc, s) });
    const state = {
      version: s.version,
      session: { name: s.name, status: s.status, total: coffees.length, code: s.code, format: s.format, stage: s.stage },
      guests: db.prepare("SELECT count(*) AS n FROM cata_guests WHERE session_id = ?").get(s.id).n,
      stageDone: stageDoneGuests(s).size,
      current: coffee
        ? { position, state: coffee.state, done: db.prepare("SELECT count(*) AS n FROM cata_answers WHERE coffee_id = ? AND done = 1").get(coffee.id).n }
        : null,
      count: coffee?.state === "recuento" ? { position, group: view.group } : null,
      reveal: coffee?.state === "revelado" ? { position, identity: view.identity, group: view.group } : null,
    };
    if (s.status === "terminada") state.finale = finaleOf(coffees, s);
    return state;
  }

  const coffeeAt = (sessionId, position) => {
    const row = Number.isSafeInteger(Number(position))
      ? db.prepare("SELECT * FROM cata_coffees WHERE session_id = ? AND position = ?").get(sessionId, Number(position))
      : undefined;
    if (!row) throw new CataError(404, "not_found", "No encontramos ese café en la cata.");
    return row;
  };

  // Each step re-reads the session and coffees inside its transaction, so a double tap or two racing requests cannot skip a coffee.
  function openCoffee(id, position) {
    const s = sessionRow(id);
    tx(() => {
      const { status, format } = sessionRow(s.id);
      if (status === "borrador") throw notStarted();
      if (status === "terminada") throw alreadyFinished();
      if (format === "momentos") throw wrongFormat();
      const coffee = coffeeAt(s.id, position);
      if (coffee.state === "abierto") return;
      if (coffee.state === "recuento" || coffee.state === "revelado") throw locked();
      const blocked = coffeeRows(s.id).some((c) => c.state === "abierto" || c.state === "recuento" || (c.position < coffee.position && c.state !== "revelado"));
      if (blocked) throw outOfOrder();
      db.prepare("UPDATE cata_coffees SET state = 'abierto', opened_at = ? WHERE id = ?").run(stamp(), coffee.id);
      bump(s.id);
    });
    return detail(s.id);
  }

  function enterStage(id, stage) {
    const s = sessionRow(id);
    if (!STAGES.includes(stage)) throw notFound();
    tx(() => {
      const current = sessionRow(s.id);
      if (current.status === "borrador") throw notStarted();
      if (current.status === "terminada") throw alreadyFinished();
      if (current.format === "cafes") throw wrongFormat();
      if (stage === current.stage) return;
      if (stage !== nextStage(current.stage)) throw new CataError(409, "out_of_order", "Esa etapa no es la que sigue.");
      db.prepare("UPDATE cata_sessions SET stage = ? WHERE id = ?").run(stage, s.id);
      bump(s.id);
    });
    return detail(s.id);
  }

  // First tap: answers lock and the group picture shows, the identity still hidden.
  function count(id, position) {
    const s = sessionRow(id);
    tx(() => {
      const { status, format, stage } = sessionRow(s.id);
      const coffee = coffeeAt(s.id, position);
      if (coffee.state === "recuento") return;
      if (status === "borrador") throw notStarted();
      if (status === "terminada") throw alreadyFinished();
      if (coffee.state === "revelado") throw locked();
      if (format === "momentos") {
        if (stage !== "resultados" || coffee.state !== "pendiente") throw notOpen();
        if (coffeeRows(s.id).some((c) => c.position < coffee.position && c.state !== "revelado")) throw outOfOrder();
      } else if (coffee.state !== "abierto") throw notOpen();
      db.prepare("UPDATE cata_coffees SET state = 'recuento', counted_at = ? WHERE id = ?").run(stamp(), coffee.id);
      bump(s.id);
    });
    return detail(s.id);
  }

  function reveal(id, position) {
    const s = sessionRow(id);
    tx(() => {
      const { status, format } = sessionRow(s.id);
      const coffee = coffeeAt(s.id, position);
      if (coffee.state === "revelado") return;
      if (status === "borrador") throw notStarted();
      if (status === "terminada") throw alreadyFinished();
      const ready = format === "momentos" ? ["recuento"] : ["abierto", "recuento"];
      if (!ready.includes(coffee.state)) throw notOpen();
      const at = stamp();
      db.prepare("UPDATE cata_coffees SET state = 'revelado', counted_at = coalesce(counted_at, ?), revealed_at = ? WHERE id = ?").run(at, at, coffee.id);
      bump(s.id);
    });
    return detail(s.id);
  }

  function finish(id) {
    const s = sessionRow(id);
    tx(() => {
      const { status } = sessionRow(s.id);
      if (status === "terminada") return;
      if (status === "borrador") throw notStarted();
      // Finishing reveals only a coffee whose group the room has already seen; one still open or pending keeps its state
      // and never gets a group picture.
      db.prepare("UPDATE cata_coffees SET state = 'revelado', revealed_at = ? WHERE session_id = ? AND state = 'recuento'").run(stamp(), s.id);
      db.prepare("UPDATE cata_sessions SET status = 'terminada' WHERE id = ?").run(s.id);
      bump(s.id);
    });
    return detail(s.id);
  }

  function saveAnswers(code, token, position, body) {
    const savedAt = stamp();
    tx(() => {
      const s = sessionByCode(code);
      const guest = guestIn(s, token);
      if (s.status === "terminada") throw alreadyFinished();
      const momentos = s.format === "momentos";
      if (momentos) saving(s, "cierre", "cierre");
      const coffee = coffeeAt(s.id, position);
      if (!momentos && (coffee.state === "recuento" || coffee.state === "revelado")) throw locked();
      if (!momentos && coffee.state !== "abierto") throw notOpen();
      // A cata by moments keeps its words in the moments and has Listo per stage, so the cierre row holds neither.
      const a = parseAnswers(momentos ? { ...body, words: [], done: false } : body, s);
      const prev = db.prepare("SELECT done FROM cata_answers WHERE guest_id = ? AND coffee_id = ?").get(guest.id, coffee.id);
      db.prepare(
        `INSERT INTO cata_answers (guest_id, coffee_id, words, sweetness, acidity, body, liking, text, done, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT (guest_id, coffee_id) DO UPDATE SET words = excluded.words, sweetness = excluded.sweetness, acidity = excluded.acidity,
          body = excluded.body, liking = excluded.liking, text = excluded.text, done = excluded.done, updated_at = excluded.updated_at`,
      ).run(guest.id, coffee.id, JSON.stringify(a.words), a.sweetness, a.acidity, a.body, a.liking, a.text, a.done ? 1 : 0, savedAt);
      if ((prev?.done === 1) !== a.done) bump(s.id);
    });
    return { savedAt };
  }

  function savePicks(code, token, stage, position, body) {
    const savedAt = stamp();
    tx(() => {
      const s = sessionByCode(code);
      const guest = guestIn(s, token);
      if (!MOMENTS.includes(stage)) throw unknownStage();
      const coffee = coffeeAt(s.id, position);
      saving(s, stage, "picks");
      const words = parsePicks(body);
      db.prepare(
        `INSERT INTO cata_moment_answers (guest_id, coffee_id, moment, words, updated_at) VALUES (?, ?, ?, ?, ?)
        ON CONFLICT (guest_id, coffee_id, moment) DO UPDATE SET words = excluded.words, updated_at = excluded.updated_at`,
      ).run(guest.id, coffee.id, stage, JSON.stringify(words), savedAt);
    });
    return { savedAt };
  }

  function setStageDone(code, token, stage, body) {
    const done = body?.done;
    tx(() => {
      const s = sessionByCode(code);
      const guest = guestIn(s, token);
      if (!STAGES.includes(stage)) throw unknownStage();
      saving(s, stage, "listo");
      if (typeof done !== "boolean") throw invalidAnswers();
      const { changes } = done
        ? db.prepare("INSERT OR IGNORE INTO cata_stage_done (guest_id, stage) VALUES (?, ?)").run(guest.id, stage)
        : db.prepare("DELETE FROM cata_stage_done WHERE guest_id = ? AND stage = ?").run(guest.id, stage);
      if (changes > 0) bump(s.id);
    });
    return { done };
  }

  function removeGuest(id, guestId) {
    const s = sessionRow(id);
    tx(() => {
      const { changes } = Number.isSafeInteger(Number(guestId))
        ? db.prepare("DELETE FROM cata_guests WHERE id = ? AND session_id = ?").run(Number(guestId), s.id)
        : { changes: 0 };
      if (changes === 0) throw new CataError(404, "not_found", "No encontramos a esa persona en la cata.");
      bump(s.id);
    });
  }

  async function options() {
    let categories;
    try {
      ({ categories } = await catalog.get({ fresh: true }));
    } catch (err) {
      if (!(err instanceof CatalogUnavailable)) throw err;
      return { categories: [], contentKeys: CONTENT_KEYS, catalogAvailable: false };
    }
    return {
      categories: categories.map(({ key, name, content, variants }) => {
        const groups = new Map();
        for (const v of variants) {
          const tasting = tastingName(v.name);
          const group = `${tasting}|${v.process}`;
          if (!groups.has(group)) groups.set(group, { variantId: v.id, name: tasting, process: v.process });
        }
        return { key, name, content, coffees: [...groups.values()] };
      }),
      contentKeys: CONTENT_KEYS,
      catalogAvailable: true,
    };
  }

  return { list, create, detail, update, duplicate, remove, options, open, join, guestState, roomState, removeGuest, openCoffee, enterStage, count, reveal, finish, saveAnswers, savePicks, setStageDone, guestId };
}
