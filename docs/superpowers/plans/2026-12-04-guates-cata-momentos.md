# Guates cata by moments: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A cata where the host moves the whole room through fragancia, aroma, caliente, tibio, frío and a closing step for every coffee at once, and the coffees are revealed one by one at the end with a result per moment.

**Architecture:** The session gains a `format` (`cafes` for today's flow, `momentos` for the new one) and a `stage`. Wheel picks are saved per guest, coffee and moment in a new table; the scales, liking and text stay in `cata_answers`, filled at the `cierre` stage. At `resultados` each coffee goes through today's `recuento` and `revelado`, with a group picture that is today's picture computed on each guest's picks merged across moments, plus a per-moment layer. The phone, room screen and host view branch on `session.format`; nothing in the `cafes` path changes.

**Tech stack:** Node 22 (`node:sqlite`, `node --test`), Fastify 5, React 18 + Vite, Playwright. No new dependency.

**Spec:** `docs/superpowers/specs/2026-12-04-guates-cata-momentos-design.md`. It builds on the three `2026-12-03-guates-cata-*-design.md` specs in the same folder. Read all four.

All paths below are relative to `ecommerce-prototype/`.

## Global constraints

- Stages, in order: `fragancia`, `aroma`, `caliente`, `tibio`, `frio`, `cierre`, `resultados`. The first five are the moments. No skipping, no going back, no timer.
- Nothing about a coffee's identity leaves the server before `revelado` (or a finished session). Nothing about what the room found leaves the server before that coffee is in `recuento`. `coffeeView()` stays the only place this is decided.
- A cata in the `cafes` format behaves exactly as today. Every existing test keeps passing unchanged, apart from the helper change in task 1.
- Guates design system for everything but the wheel's flavour fills: tokens only, Roboto Slab titles, Roboto text, Caveat Brush short accents, pills, soft corners, flat colour, no shadows, gradients or emoji, visible focus, reduced motion respected, 44 px minimum targets.
- Copy in Colombian Spanish, *tú*, sentence case. Text on a wheel colour uses `fillOf(id)` (black or white ink) and keeps the `cafe-de-origen` border.
- Migrations are appended to `MIGRATIONS` in `server/src/db.js`; earlier entries are not edited.
- `app/generated/` is never edited by hand; run `npm run generate` in `app/`.
- Comments only on complex code. Work on the `cata` branch. Do not deploy during a cata.
- Commit after each task with a sentence-case message in the style of `git log` ("Let the host move a cata through its stages").

## Review focus

1. **A phone asleep through two stage changes.** It wakes two stages later: it must land on the current stage, mark the skipped stages' unsent drafts as missed, and not keep retrying their saves. Test in task 4 (`reconcileMoments`) and task 10.
2. **A save in flight when the host starts the next stage.** The server answers `locked`; the phone must settle that draft from the server's state (counted, partly or missed), not loop or show an error. Test in task 4.
3. **A guest who joins during `cierre` or `resultados`.** Every moment is empty for them: the cierre sheet, the recount, the reveal and the summary must render with no picks. Test in tasks 2 and 7.
4. **A coffee nobody noted, or a room of one or two.** The recount shows "Nadie alcanzó a anotar este café." instead of five empty strips, and never a surprise with fewer than three people. Test in tasks 3 and 8.
5. **Twelve coffees on a small phone.** The tab row scrolls, the current tab stays in view, and the bottom buttons stay reachable without scrolling the page. Test in task 5.

## File structure

| File | Responsibility |
|------|----------------|
| `server/src/cata-stages.js` (new) | The ordered stages, which are moments, and what each stage accepts as a save. Copied to `app/generated/` like the wheel. |
| `server/src/cata-moments.js` (new) | Pure counting for a `momentos` coffee: merged picks per guest, the per-moment layer, each surprise's moment. |
| `server/src/cata.js` | Format on creation, `enterStage`, `savePicks`, `setStageDone`, stage guards on existing actions, state shapes. |
| `server/src/cata-host-routes.js`, `cata-public-routes.js` | The new routes. |
| `server/test/cata-momentos.test.js` (new) | All server tests for the new format. |
| `app/src/cata/stages.js` (new) | Copy per stage (name, gloss, handwritten line, question, done label). |
| `app/src/cata/moment-logic.js` (new) | Draft keys, which screen, what is open, reconcile, tab cups, strip segments. Pure. |
| `app/src/cata/CoffeeTabs.jsx`, `MomentSheet.jsx`, `CierreSheet.jsx` (new) | The phone during the stages. |
| `app/src/cata/MomentStrips.jsx`, `moments.css` (new) | The five strips, at phone and room size; the guest's five cups. |
| `app/src/cata/Guest.jsx`, `guest-logic.js`, `drafts.js`, `api.js`, `Count.jsx`, `RevealCard.jsx`, `GroupPicture.jsx`, `Summary.jsx` | Wiring and the results on the phone. |
| `app/src/cata/Pantalla.jsx`, `room-logic.js`, `RoomCount.jsx` | The room screen. |
| `app/src/equipo/cata-logic.js`, `CataLive.jsx`, `api.js` | The host's live view. |
| `app/tests/cata-momentos.test.js`, `cata-momentos.spec.js` (new) | App unit tests and Playwright for the new format. |

---

### Task 1: Format and stages on the server

**Files:**
- Create: `server/src/cata-stages.js`, `server/test/cata-momentos.test.js`
- Modify: `server/src/db.js` (append to `MIGRATIONS`), `server/src/cata.js`, `server/src/cata-host-routes.js`, `server/test/cata-helpers.js`

**Interfaces:**
- Produces, in `cata-stages.js`:
  - `STAGES = ["fragancia", "aroma", "caliente", "tibio", "frio", "cierre", "resultados"]`
  - `MOMENTS = STAGES.slice(0, 5)`
  - `ACCEPTS = { fragancia: "picks", aroma: "picks", caliente: "picks", tibio: "picks", frio: "picks", cierre: "cierre", resultados: null }`
  - `nextStage(stage: string | null): string | null` (`null` → `"fragancia"`, `"resultados"` → `null`)
  - `stageIndex(stage: string | null): number` (`null` → `-1`)
- Produces, in `cata.js`: `enterStage(id, stage) → detail`; `detail`, `guestState().session` and `roomState().session` gain `format` and `stage`.
- Produces route: `POST /api/equipo/catas/:id/etapas/:stage`.
- Produces test helpers in `cata-helpers.js`: `evening({ coffees, vocabulary, format = "cafes" })` sends `format` on create; `night(opts)` = `opened({ vocabulary: "rueda", format: "momentos", ...opts })` with an added `stage(name)` that posts to the route and returns the response.

- [ ] **Step 1: Append the migrations**

```sql
ALTER TABLE cata_sessions ADD COLUMN format TEXT NOT NULL DEFAULT 'cafes';
ALTER TABLE cata_sessions ADD COLUMN stage TEXT;
```

- [ ] **Step 2: Write the failing tests** in `server/test/cata-momentos.test.js`

```js
test("a new cata runs by moments; a test server can still ask for the old format", async () => {
  // night(): detail.format === "momentos", detail.stage === null, vocabulary "rueda"
  // evening(): detail.format === "cafes"
  // createCata({ db, catalog }) without legacyVocabulary: create({ name: "x", format: "cafes" }).format === "momentos"
  // duplicating a "cafes" cata gives format "momentos"
});
test("stages advance one at a time and a repeated tap does nothing", async () => {
  // stage("aroma") before fragancia → 409, code "out_of_order"
  // stage("fragancia") → 200, stage "fragancia", version bumped once
  // stage("fragancia") again → 200, same version
  // walk all seven in order; stage("fragancia") after "aroma" → 409 "out_of_order"
  // stage("merienda") → 404 "not_found"
});
test("a draft or finished cata has no stages, and an old-format cata refuses them", async () => {
  // draft → 409 "not_started"; finished → 409 "finished"; evening() opened → 409 "wrong_format"
});
test("a cata by moments never opens a single coffee", async () => {
  // POST /catas/:id/cafes/1/abrir on a night() → 409 "wrong_format"
});
test("guest and room state carry the format and the stage", async () => {
  // after stage("fragancia"): guest state session.format "momentos", session.stage "fragancia"; room state the same; current null
});
```

- [ ] **Step 3: Run them.** `cd server && node --disable-warning=ExperimentalWarning --test test/cata-momentos.test.js`. Expected: FAIL (no `night` helper, no route).

- [ ] **Step 4: Implement.**
  - `insertSession` takes `format`. `create`: `vocabulary` as today; `format` is `"cafes"` when the vocabulary is `"lista"`, or when `legacyVocabulary && body?.format === "cafes"`; otherwise `"momentos"`. `duplicate` always passes `"momentos"`.
  - New error `wrongFormat = () => new CataError(409, "wrong_format", "Esta cata no funciona así.")`.
  - `enterStage(id, stage)`: unknown stage → `notFound()`. Inside `tx`, re-read the session: `borrador` → `notStarted()`, `terminada` → `alreadyFinished()`, format `cafes` → `wrongFormat()`, `stage === current` → return, `stage !== nextStage(current)` → `new CataError(409, "out_of_order", "Esa etapa no es la que sigue.")`; otherwise set it and `bump`.
  - `openCoffee` throws `wrongFormat()` for a `momentos` session.
  - Add `format` and `stage` to `detail()` and to `session` in `guestState()` (only for a guest with a token) and `roomState()`.
  - Update the existing `deepEqual` on `body.session` in `server/test/cata-guest.test.js:87` to include `format: "cafes", stage: null`.

- [ ] **Step 5: Run the whole server suite.** `cd server && npm test`. Expected: PASS.

- [ ] **Step 6: Commit.**

---

### Task 2: Saving picks, the cierre and Listo

**Files:**
- Modify: `server/src/db.js`, `server/src/cata.js`, `server/src/cata-public-routes.js`, `server/test/cata-helpers.js`, `server/test/cata-momentos.test.js`

**Interfaces:**
- Consumes: `STAGES`, `MOMENTS`, `ACCEPTS`, `stageIndex` from task 1.
- Produces, in `cata.js`:
  - `savePicks(code, token, stage, position, body: { words: string[] }) → { savedAt }`
  - `setStageDone(code, token, stage, body: { done: boolean }) → { done }`
  - `saveAnswers` (existing) for a `momentos` session: accepted only in `cierre`; stores the scales, liking and text; `words` is stored empty and `done` as 0 whatever is sent.
- Produces routes: `PUT /api/cata/:code/momentos/:stage/:position`, `PUT /api/cata/:code/listo/:stage`. Both use `BODY_LIMIT` and the per-guest `saveLimiter`, as the answers route does.
- Produces state:
  - guest state: each coffee gains `moments: { [moment]: string[] }` (only the moments the guest saved for that coffee; `{}` otherwise); top level gains `done: string[]` (stages the guest marked).
  - room state gains `stageDone: number` (guests who marked the current stage; 0 with no stage).
  - `detail` gains `stageDone: number`; for a `momentos` session `guests[].done` means done with the current stage.
- Produces helpers on `night()`: `picks(token, stage, position, words)`, `listo(token, stage, done = true)`.

- [ ] **Step 1: Append the migration**

```sql
CREATE TABLE cata_moment_answers (
  guest_id INTEGER NOT NULL REFERENCES cata_guests(id) ON DELETE CASCADE,
  coffee_id INTEGER NOT NULL REFERENCES cata_coffees(id) ON DELETE CASCADE,
  moment TEXT NOT NULL,
  words TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (guest_id, coffee_id, moment)
);
CREATE INDEX cata_moment_answers_coffee ON cata_moment_answers(coffee_id);
CREATE TABLE cata_stage_done (
  guest_id INTEGER NOT NULL REFERENCES cata_guests(id) ON DELETE CASCADE,
  stage TEXT NOT NULL,
  PRIMARY KEY (guest_id, stage)
);
```

- [ ] **Step 2: Write the failing tests**

```js
test("picks are saved for the current moment only", async () => {
  // before any stage: picks(t, "fragancia", 1, ["afrutado/bayas/mora"]) → 409 "not_open"
  // in fragancia: → 200 with savedAt; picks for "aroma" → 409 "not_open"
  // after stage("aroma"): picks for "fragancia" → 409 "locked"
  // stage "cierre" or "merienda" in the picks route → 404 "not_found"; position 9 → 404
});
test("picks must be wheel ids, at most 40, and replace what was there", async () => {
  // ["chocolate"] → 422 "invalid_answers"; 41 distinct ids → 422; duplicates collapse
  // saving [] after ["afrutado"] leaves moments.fragancia === []
});
test("the cierre takes the scales, the liking and the text, and nothing before it", async () => {
  // answer(t, 1, { liking: 4 }) in frio → 409 "not_open"; in cierre → 200; in resultados → 409 "locked"
  // words sent at the cierre are not stored: state coffee.answers.words is []
});
test("listo is per guest and stage and moves the version", async () => {
  // listo(t, "aroma") while in fragancia → 409 "not_open"; listo(t, "fragancia") → 200, version +1
  // same call again → 200, version unchanged; listo(t, "fragancia", false) → version +1
  // room stageDone 1 then 0; detail.guests[0].done true then false; after stage("aroma") stageDone is 0
});
test("a guest reads back their own picks and nobody else's", async () => {
  // two guests pick different words; each state's coffees[0].moments has only their own; done lists their own stages
});
test("a late guest starts at the current stage with nothing behind them", async () => {
  // join during "cierre": state.coffees[*].moments is {}, answers null, done []; the cierre save is accepted
});
test("removing a guest removes their picks and their listo", async () => {
  // rows gone from cata_moment_answers and cata_stage_done; stageDone drops
});
test("no word reaches a phone or the room during the stages", async () => {
  // through every stage up to resultados, with picks saved: no coffee in guest state has `group` or `identity`;
  // room state has count null and reveal null; JSON.stringify(room body) contains no wheel id and no coffee name
});
```

- [ ] **Step 3: Run them.** Expected: FAIL.

- [ ] **Step 4: Implement.** One private helper decides every save, so the rule lives in one place:

```js
// kind is "picks", "cierre" or "listo". Throws unless the session is in `stage` and that stage takes this kind.
function saving(session, stage, kind) { /* terminada → alreadyFinished; format cafes → wrongFormat;
  stageIndex(stage) < stageIndex(session.stage) → locked; stage !== session.stage → notOpen;
  kind !== "listo" && ACCEPTS[stage] !== kind → notOpen */ }
```

  `savePicks` validates like the wheel branch of `parseAnswers` (ids in `ENTRIES`, at most `MAX_PICKS` distinct) and upserts. `setStageDone` inserts or deletes the row and bumps only when it changed. `saveAnswers` for a `momentos` session calls `saving(s, "cierre", "cierre")` in place of the coffee-state checks. Raise `BODY_LIMIT`'s comment if 40 ids need it (40 ids of about 40 characters is under 2 kB, so 8 kB stands).

- [ ] **Step 5: Run the whole server suite.** Expected: PASS.

- [ ] **Step 6: Commit.**

---

### Task 3: A coffee's result, by moment and as a whole

**Files:**
- Create: `server/src/cata-moments.js`
- Modify: `server/src/cata.js`, `server/test/cata-momentos.test.js`

**Interfaces:**
- Consumes: `wheelWords` from `cata-wheel-counts.js`, `MOMENTS`.
- Produces, in `cata-moments.js` (pure; `picks` is `[{ guestId, moment, words: string[] }]` for one coffee, `closing` is `answersJson` rows with a `guestId`):
  - `mergedRows(picks, closing) → [{ words, sweetness, acidity, body, liking, text }]`: one row per guest who has any pick or a closing row; `words` is the union of that guest's picks across moments.
  - `momentLayers(picks) → [{ moment, people, families }]`: always five entries in `MOMENTS` order; `people` counts guests with at least one pick in that moment; `families` is `wheelWords(rowsOfThatMoment).families` (each `{ id, count, words: [{ id, count }] }`).
  - `surpriseMoments(picks, surprises: string[]) → { [id]: moment }`: the first moment, in `MOMENTS` order, in which the entry was picked.
- Produces: for a `momentos` coffee in `recuento` or `revelado`, `group` is `{ ...groupPicture(mergedRows, [], "rueda"), moments, surpriseMoments }`. The finale reads the same `group`, so `nightFinale` is unchanged.
- Changes `count(id, position)` for a `momentos` session: needs `stage === "resultados"` (else `notOpen()`), the coffee `pendiente`, and every earlier coffee `revelado` (else `outOfOrder()`). `reveal` for a `momentos` session needs the coffee in `recuento`.

- [ ] **Step 1: Write the failing tests** (unit tests call `cata-moments.js` directly; the rest drive a `night()`)

```js
test("a word picked in three moments counts once for the coffee", () => {
  // guest 1 picks mora in fragancia, caliente and frio; guest 2 picks mora in aroma
  // mergedRows → 2 rows; groupPicture(...).words finds { word: "afrutado/bayas/mora", count: 2 }
});
test("each moment counts a guest once per family and ranks its words", () => {
  // caliente: guest 1 mora + fresa, guest 2 mora, guest 3 miel
  // layer caliente: people 3; families[0] { id: "afrutado", count: 2, words[0] { id: ".../mora", count: 2 } }; families[1] dulce 1
  // tibio with no picks: { moment: "tibio", people: 0, families: [] }; five layers always, in order
});
test("a guest who only answered the cierre still counts as a person", () => {
  // mergedRows with one closing row and no picks → 1 row; picture.people === 1; liking averaged
});
test("a surprise carries the first moment it appeared in", () => {
  // three guests; only guest 3 picks otros/quimico/zorrillo, in tibio and frio
  // group.surprises includes it; group.surpriseMoments[id] === "tibio"
});
test("one mora among frambuesas is not a surprise even across moments", () => {
  // guest 1 mora in fragancia; guests 2 and 3 frambuesa in frio → surprises excludes mora
});
test("results come one coffee at a time, in order, and only at resultados", async () => {
  // recuento of café 1 during "cierre" → 409 "not_open"
  // at resultados: recuento 2 first → 409 "out_of_order"; recuento 1 → 200; revelar 2 → 409 "not_open"
  // revelar 1 → 200; then recuento 2 → 200
});
test("the recount shows the picture without the identity, the reveal adds it", async () => {
  // after recuento 1: guest coffee 1 has group.moments (length 5) and no identity; coffee 2 has neither; room.count.group.moments present
  // after revelar 1: identity present on guest and room
});
test("a coffee nobody noted and a room of two", async () => {
  // nobody: group.people 0, every layer people 0, surprises []
  // two guests with different single picks: surprises []
});
test("finishing before the results keeps every coffee without a group picture", async () => {
  // terminar during "frio": status terminada; guest coffees have identity, no group; own moments still there; finale.favourite []
});
test("the night's favourite comes from the cierre", async () => {
  // two coffees, likings 5 and 3 at cierre, both revealed, terminar → finale.favourite[0].position === 1
});
```

- [ ] **Step 2: Run them.** Expected: FAIL.

- [ ] **Step 3: Implement** `cata-moments.js` and branch `group()` in `cata.js` on the session's format (it needs the session row or its format passed through `group`, `finaleOf`, `detail`, `guestState`, `roomState`). Apply the `count` and `reveal` guards above. `currentPosition` is unchanged: with no coffee `abierto` it is the coffee in `recuento`, else the last `revelado`, else `null`.

- [ ] **Step 4: Run the whole server suite.** Expected: PASS.

- [ ] **Step 5: Commit.**

---

### Task 4: The phone's logic for stages

**Files:**
- Create: `app/src/cata/stages.js`, `app/src/cata/moment-logic.js`, `app/tests/cata-momentos.test.js`
- Modify: `app/scripts/cata-wheel.mjs` (also copy `server/src/cata-stages.js` to `app/generated/cata-stages.js` with the same header), `app/src/cata/drafts.js`, `app/src/cata/api.js`, `app/src/cata/guest-logic.js`

**Interfaces:**
- Consumes: state shapes from tasks 1 to 3.
- Produces, in `stages.js`: `STAGE_COPY`, keyed by stage, each `{ name, gloss, hand, question: (position) => string, note? }`, with exactly the copy of the spec's section 3 table (`fragancia`: "Fragancia", "en seco", "primero, la nariz", "¿A qué huele el café 2?"; `aroma`'s `note` is "La costra es la capa de café que queda flotando."); `cierre: { name: "Cierre", gloss: "" }`; and `listoLabel(stage)`: "Listo con la fragancia", "Listo con el aroma", "Listo con el café caliente", "Listo con el café tibio", "Listo con el café frío", "Listo".
- Produces, in `moment-logic.js`:
  - `draftKey(position, moment = null) → number | string`: `2` for the cierre, `"2:aroma"` for a moment.
  - `listoKey(stage) → "listo:aroma"`.
  - `parseKey(key) → { position, moment } | { listo: stage }`.
  - `stageOfKey(key) → stage` (`"cierre"` for a plain position).
  - `keyOpen(state, key) → boolean`: session `abierta` and `stageOfKey(key) === state.session.stage`.
  - `keyLocked(state, key) → boolean`: session `terminada`, or `stageIndex(stageOfKey(key)) < stageIndex(state.session.stage)`.
  - `momentScreen(state) → "waiting" | "moment" | "cierre" | "results" | "count" | "reveal"`: a current coffee in `recuento` → `count`, `revelado` → `reveal`; else by stage (`null` → `waiting`, `resultados` → `results`).
  - `reconcileMoments(drafts, state, busy = () => false) → key[]`: same contract as `reconcile` (returns the open dirty keys to send; marks locked ones counted, partly or missed), comparing a moment key with `coffee.moments[moment]` (absent → missed), a cierre key with `coffee.answers`, and a listo key is simply marked counted once locked.
  - `tabCups(coffees, drafts, moment | null) → [{ position, picks: string[] }]`: for a moment, that moment's draft picks; for `null` (cierre), the union of the five moments' picks.
  - `stripSegments(layer, { limit = 4, hidden = [] }) → [{ id, count, share, word: string | null }]`: the first `limit` families the app's wheel knows; `share` is `count` over the sum of the shown counts; `word` is the family's first word not in `hidden`.
- Changes `drafts.dirty()`: returns each key as stored, as a number when it is all digits and as a string otherwise.
- Changes `guestScreen(state, hasToken)`: for `state.session.format === "momentos"` with a token and status `abierta`, returns `momentScreen(state)`.
- Produces, in `api.js`: `cataApi.savePicks(code, token, stage, position, words, { signal })` (PUT, body `{ words }`), `cataApi.listo(code, token, stage, done, { signal })` (PUT, body `{ done }`).

- [ ] **Step 1: Write the failing tests** in `app/tests/cata-momentos.test.js`

```js
test("draft keys round-trip", () => {
  // parseKey(draftKey(2)) → { position: 2, moment: null }; parseKey(draftKey(2, "aroma")) → { position: 2, moment: "aroma" }
  // parseKey(listoKey("frio")) → { listo: "frio" }; stageOfKey(2) === "cierre"
});
test("drafts report moment keys as strings and coffee keys as numbers", () => {
  // set(2, …) and set("2:aroma", …) → dirty() deepEqual [2, "2:aroma"] in any order
});
test("the screen follows the stage, then the coffee being shown", () => {
  // stage null → "waiting"; "tibio" → "moment"; "cierre" → "cierre"; "resultados" with current null → "results"
  // current coffee recuento → "count"; revelado → "reveal"; status terminada → guestScreen gives "summary"
  // format "cafes" → guestScreen unchanged ("sheet" for an open coffee)
});
test("only the current stage is open, and earlier ones are locked", () => {
  // stage "aroma": keyOpen "1:aroma" true, "1:fragancia" false and locked, "1:caliente" neither, key 1 (cierre) neither
});
test("a phone that slept through two stages marks what it never sent as missed", () => {
  // drafts dirty for "1:fragancia" and "1:aroma"; state at "caliente" with coffee.moments {} →
  // reconcileMoments returns []; both drafts missed, none dirty
});
test("a draft the server already has is counted; an older server copy is kept beside it", () => {
  // "1:fragancia" draft [mora] vs server [mora] → not dirty, no counted; vs server [fresa] → counted.words [fresa]
});
test("a draft whose save is in flight when its stage locks is left alone until it settles", () => {
  // busy("1:fragancia") true → untouched; then false → settled
});
test("the tab cups show the moment's picks, and at the cierre everything picked", () => {
  // tabCups(coffees, drafts, "aroma") vs tabCups(coffees, drafts, null)
});
test("a strip keeps four families, shares add to one, and a surprise is not its word", () => {
  // five families → four segments; shares sum to 1 (±1e-9); hidden [mora] → word is the next one, or null
  // a layer with people 0 → []
});
```

- [ ] **Step 2: Run them.** `cd app && npm run generate && node --test tests/cata-momentos.test.js`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run all app unit tests.** `cd app && npm test`. Expected: PASS, including the untouched `tests/cata.test.js`.
- [ ] **Step 5: Commit.**

---

### Task 5: The phone during a moment

**Files:**
- Create: `app/src/cata/CoffeeTabs.jsx`, `app/src/cata/MomentSheet.jsx`, `app/src/cata/moments.css`, `app/tests/cata-momentos.spec.js`
- Modify: `app/src/cata/Guest.jsx`, `app/tests/cata-helpers.js`, `app/playwright.config.js`

**Interfaces:**
- Consumes: everything from task 4; `WheelStep` (`{ picks, onChange }`), `Cup`, the done screen's look from `sheet-steps.js` (`DONE`).
- Produces:
  - `<CoffeeTabs cups={[{ position, picks }]} current onSelect label />`: a `role="tablist"` with one `role="tab"` per coffee ("Café 2", its small `Cup`), arrow keys move and select, the selected tab is scrolled into view.
  - `<MomentSheet ref stage total coffees drafts done status message onPicks(position, words) onDone(done) />`: the stage mark (six parts, `STAGE_COPY[stage].name` and gloss), the tabs, the handwritten line, the question as the focusable heading, the aroma note, `WheelStep` for the selected coffee, and the buttons. The primary button is "Café N →" until the last coffee, where it is `listoLabel(stage)`, disabled until any coffee has a pick in this stage. Focus goes to the question when the coffee changes. With `done`, it shows today's "Listo." screen and "Cambiar mis respuestas" (which calls `onDone(false)`).
  - Playwright helpers in `cata-helpers.js`: `createCata` takes `format = "cafes"` and sends it; `host(page, id).etapa(stage)`.
- `Guest.jsx` for a `momentos` session: the save function given to `createSaveQueue` dispatches on `parseKey(key)` (`savePicks`, `listo`, or today's `save` for the cierre); `isOpen` is `keyOpen`; the settle step uses `reconcileMoments`; a second phone adopts `coffee.moments[stage]` and `coffee.answers` for the current stage when it has no draft for them. `MomentSheet` is keyed by stage, so a stage change remounts it on Café 1 with any family sheet closed, and a `role="status"` line says "Empezamos: aroma." (the stage's name, lower case) until the guest's next tap.

- [ ] **Step 1: Point Playwright at the new spec.** In `playwright.config.js` the `cata` project's `testMatch` becomes `["cata.spec.js", "cata-momentos.spec.js"]` and `"cata-momentos.spec.js"` joins the `testIgnore` lists of `desktop` and `mobile`.

- [ ] **Step 2: Write the failing specs**

```js
test("a guest notes every coffee in a moment, switching with the tabs", async ({ page, browser }) => {
  // two coffees, format "momentos"; host abrir + etapa("fragancia")
  // phone shows "Fragancia", "¿A qué huele el café 1?"; pick Afrutado → Mora; tab "Café 2" selected by tap; pick Dulce → Miel
  // tab 1 again: Mora still in "Tu taza"; "Listo con la fragancia" on Café 2 → "Listo."; host detail stageDone 1
  // "Cambiar mis respuestas" → back on the wheel, stageDone 0
});
test("the next moment arrives by itself and the last one is closed", async ({ page, browser }) => {
  // with the Afrutado family sheet open, host etapa("aroma") → dialog gone, "Aroma", "¿A qué huele ahora el café 1?",
  // status "Empezamos: aroma.", the costra note visible, tu taza empty
});
test("the listo button waits for a first pick", async ({ page, browser }) => {
  // on the last coffee with nothing picked anywhere: disabled; after one pick on café 1: enabled
});
test("a moment works from the keyboard alone", async ({ page, browser }) => {
  // arrow keys across the tablist, Enter on a family, a word, Escape, Tab to the listo button
});
test("twelve coffees keep the current tab in view and the buttons on screen", async ({ page, browser }) => {
  // 320×568 viewport, 12 coffees: go to Café 12 with the next button eleven times;
  // tab 12 is in the viewport; the primary button is in the viewport without scrolling the page
});
test("an old-format cata still shows today's sheet", async ({ page, browser }) => {
  // format "cafes", vocabulary "rueda": abrirCafe(1) → "Café 1 de 2", no tablist
});
```

- [ ] **Step 3: Run them.** `cd app && npx playwright test --project=cata cata-momentos.spec.js`. Expected: FAIL.
- [ ] **Step 4: Implement.** Styles go in `moments.css` with tokens only; the sheet's ground is `crema-de-papel` with `cafe-de-origen` ink for every moment; the selected tab is `cafe-de-origen` with `crema-de-papel` ink. With reduced motion nothing slides.
- [ ] **Step 5: Run the spec, then `npm test`.** Expected: PASS.
- [ ] **Step 6: Commit.**

---

### Task 6: The cierre and the wait for results on the phone

**Files:**
- Create: `app/src/cata/CierreSheet.jsx`
- Modify: `app/src/cata/Guest.jsx`, `app/src/cata/moments.css`, `app/tests/cata-momentos.spec.js`

**Interfaces:**
- Consumes: `CoffeeTabs`, `tabCups(coffees, drafts, null)`, `Scale`, the `feel` and `liking` entries of `STEPS` in `sheet-steps.js` (grounds, lines), `draftKey(position)`.
- Produces: `<CierreSheet ref total coffees drafts done status message onChange(position, patch) onDone(done) />`. For the selected coffee, the `feel` step then the `liking` step (liking and "Tus palabras (opcional)"), each on its own ground as today. After the second step the button is "Café N →"; on the last coffee it is "Listo", disabled until any coffee has a scale, a liking or text. Tabs can be used at any time; a coffee opens on its `feel` step.
- `Guest.jsx`: screen `cierre` renders `CierreSheet`; screen `results` renders a waiting section with the heading "Ya vienen los resultados" and the line "Suelta el teléfono: ahora los vemos juntos."

- [ ] **Step 1: Write the failing specs**

```js
test("at the cierre each coffee gets its scales, its liking and its words", async ({ page, browser }) => {
  // walk the host to "cierre"; café 1: Dulzor 4, "Seguir", liking 5, text; "Café 2 →"; liking 2; "Listo" → "Listo."
  // guest state: coffees[0].answers { sweetness: 4, liking: 5, text }, coffees[1].answers.liking 2
  // the tab of a coffee with picks in earlier moments shows a cup with wedges
});
test("a guest who arrives at the cierre can still answer", async ({ page, browser }) => {
  // join after etapa("cierre"): the cierre sheet shows, empty cups, a liking saves
});
test("after the cierre the phone waits for the results", async ({ page, browser }) => {
  // etapa("resultados") → "Ya vienen los resultados"; a liking changed offline just before is kept with the "no alcanzó" note in the summary later
});
```

- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run the spec and `npm test`.** Expected: PASS.
- [ ] **Step 5: Commit.**

---

### Task 7: The results on the phone

**Files:**
- Create: `app/src/cata/MomentStrips.jsx`
- Modify: `app/src/cata/moments.css`, `app/src/cata/GroupPicture.jsx`, `app/src/cata/RevealCard.jsx` (`Own`), `app/src/cata/Count.jsx`, `app/src/cata/Summary.jsx`, `app/src/cata/Guest.jsx`, `app/src/cata/wheel-logic.js` (`knownGroup` also filters `moments[].families` and `surpriseMoments`), `app/tests/cata-momentos.test.js`, `app/tests/cata-momentos.spec.js`

**Interfaces:**
- Consumes: `stripSegments`, `STAGE_COPY`, `group.moments`, `group.surpriseMoments`, `coffee.moments`, `entryOf`, `labelOf`, `fillOf`, `Cup`.
- Produces:
  - `<MomentStrips moments hidden={[]} size="phone" | "room" beat={(i) => className} />`: a list of five rows; each row is the moment's name and a strip of segments (`flex-grow` = `share`, `fillOf(id)` colours, text "Afrutado 8" and the word's label). A row with no segments shows "nadie anotó". Each row has a text alternative such as "Caliente: afrutado 8, mora; dulce 5, miel".
  - `<OwnMoments own={{ [moment]: string[] }} />`: five small labelled cups in a row and, under each, that moment's picks as `Flavour` pills; a moment with no picks shows an empty cup.
- `GroupPicture` for a group with `moments`: the title and people line as today, `MomentStrips` in place of the family bars, the surprises with their moment ("zorrillo, en frío": the label, a comma, "en" and the stage's name in lower case), then the averages as today.
- `Own` for a `momentos` coffee: `OwnMoments`, then the scales, liking, text and note as today. The guest's own picks come from the drafts when the phone has them, else from `coffee.moments`; a moment draft marked missed or partly shows today's notes under that moment.
- `Summary` and the `count` / `reveal` screens pass the coffee's own moments through.

- [ ] **Step 1: Write the failing tests**

Unit, in `cata-momentos.test.js`:
```js
test("a stale wheel drops unknown families from the strips and unknown surprises from their moments", () => {
  // knownGroup on a group whose moments carry an unknown family id and surpriseMoments an unknown id
});
```
Playwright:
```js
test("the recount on the phone shows the five moments and my five cups", async ({ page, browser }) => {
  // three guests through all stages with known picks; recuento(1):
  // "Esto encontró la sala"; five rows named Fragancia…Frío; the Caliente row's text alternative lists "afrutado 2, mora";
  // "Lo que encontraste tú" has five cups; "Solo tú encontraste zorrillo." for the guest who did; no coffee name on the page
});
test("the reveal and the summary keep the moments", async ({ page, browser }) => {
  // revelar(1) → the card with the identity and the same strips; terminar → summary lists both coffees with strips and cups
});
test("a guest who arrived for the results sees them with empty cups", async ({ page, browser }) => {
  // joined during "resultados": recount renders, five empty cups, no error screen
});
```

- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement.** A segment too narrow for its text hides the word first, then the family name, by CSS (container queries or `min-width` thresholds on the segment); the count always shows.
- [ ] **Step 4: Run the spec and `npm test`.** Expected: PASS.
- [ ] **Step 5: Commit.**

---

### Task 8: The room screen

**Files:**
- Modify: `app/src/cata/room-logic.js`, `app/src/cata/Pantalla.jsx`, `app/src/cata/RoomCount.jsx`, `app/src/cata/moments.css`, `app/tests/cata-momentos.test.js`, `app/tests/cata-momentos.spec.js`

**Interfaces:**
- Consumes: `MomentStrips` (`size="room"`), `state.session.stage`, `state.stageDone`, `STAGE_COPY`.
- Changes `roomScreen(state)`: for `format === "momentos"`: `terminada` → `over`; `count` / `reveal` as today; a stage other than `resultados` → `"stage"`; `resultados` with nothing shown yet → `"results"`; no stage → `waiting`.
- Changes `roomKeyOf(state)` so a stage change is a change of key (`stage:aroma`).
- `Pantalla`:
  - `stage`: the session's name, the stage's name as the title with its gloss, "Café 1 a N" (or "Café 1" with one coffee), `readyCount(stageDone, guests)`, the beans, the corner QR.
  - `results`: the title "Ya vienen los resultados".
- `RoomCount` for a group with `moments`: the five rows arrive one per beat from fragancia to frío (surprise words hidden from the segments), then the surprise card (each word with its moment), then the feel block, with today's gap and the same `play` rule. With `group.people === 0` it shows "Nadie alcanzó a anotar este café." and no rows.

- [ ] **Step 1: Write the failing tests**

Unit:
```js
test("the room follows the stage and then the coffee being shown", () => {
  // stage "tibio" → "stage", key "stage:tibio"; "resultados" → "results"; count → "count"; a cafes state → unchanged
});
```
Playwright:
```js
test("the room screen follows the stages and never shows what anyone found", async ({ page, browser }) => {
  // fragancia: "Fragancia", "Café 1 a 2", "1 de 2 listos" after a listo; page text has none of the picked words
  // resultados: "Ya vienen los resultados"
});
test("the room's recount plays the five moments, then the surprise, then the feel", async ({ page, browser }) => {
  // three guests; recuento(1) seen live: rows appear in order; final frame has five rows, "Solo una persona encontró…" with
  // "zorrillo" and "en frío", the feel block; the surprise word is in no segment; nothing scrolls at 1280×720
});
test("a coffee nobody noted says so on the room screen", async ({ page, browser }) => {});
test("a reloaded room screen shows the finished recount at once", async ({ page, browser }) => {});
```

- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run the spec and `npm test`.** Expected: PASS.
- [ ] **Step 5: Commit.**

---

### Task 9: The host's live view

**Files:**
- Modify: `app/src/equipo/api.js`, `app/src/equipo/cata-logic.js`, `app/src/equipo/CataLive.jsx`, `app/tests/equipo.test.js`, `app/tests/cata-momentos.spec.js`

**Interfaces:**
- Consumes: `detail.format`, `detail.stage`, `detail.stageDone`, `nextStage`, `STAGE_COPY`.
- Produces: `api.enterStage(id, stage)` (POST `/catas/:id/etapas/:stage`).
- Changes `nextAction(detail)` for `format === "momentos"`:
  - before `resultados`: `{ kind: "etapa", stage: nextStage(detail.stage), label }` with labels "Empezar fragancia", "Empezar aroma", "Empezar caliente", "Empezar tibio", "Empezar frío", "Empezar el cierre", "Mostrar resultados";
  - at `resultados`: a coffee in `recuento` → today's `revelar`; else the first `pendiente` coffee → `{ kind: "recuento", position, label: "Mostrar lo que encontró la sala" }`; else `terminar`.
- Changes `confirmStillValid`: a pending `{ kind: "etapa", stage }` is valid while `nextStage(detail.stage) === stage`.
- `CataLive`:
  - "Ahora" line: "Todavía no empieza la fragancia." with no stage; "Fragancia · en seco" (name and gloss) during a stage with `readyCount(detail.stageDone, guests)` under it; at `resultados`, today's lines per coffee, or "Listos para mostrar los resultados." before the first.
  - Entering the next stage with `stageDone === 0` and a stage in progress asks "Nadie ha marcado listo todavía. ¿Seguir de todos modos?" ("Sí, seguir").
  - A `recuento` at `resultados` never asks the "nadie listo" question.
  - The finish confirmation for a `momentos` cata with N coffees not yet `revelado`: "¿Terminar la cata? N cafés se quedan sin resultado del grupo." (singular: "1 café se queda…"); with none left, "¿Terminar la cata?".
  - The guest list shows "· listo" during any stage before `resultados`.

- [ ] **Step 1: Write the failing tests**

Unit:
```js
test("the host's button walks the stages, then the coffees, then ends", () => {
  // stage null → etapa fragancia "Empezar fragancia"; "frio" → "Empezar el cierre"; "cierre" → "Mostrar resultados"
  // resultados, all pendiente → recuento 1; café 1 recuento → revelar 1; all revelado → terminar
  // a cafes detail → today's answers
});
test("a stage confirmation dies if the evening moved on", () => {});
```
Playwright:
```js
test("the host runs a whole night by moments from the dashboard", async ({ page, browser }) => {
  // buttons in order by their labels; "0 de 1 listos" then "1 de 1 listos"; the nobody-ready question on an empty stage;
  // at resultados the two taps per coffee; finishing with one coffee unrevealed asks "1 café se queda sin resultado del grupo."
});
```

- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run `npm test` and the cata Playwright project** (`npx playwright test --project=cata`). Expected: PASS, including every test in `cata.spec.js`.
- [ ] **Step 5: Commit.**

---

### Task 10: The whole night, and what goes wrong on a phone

**Files:**
- Modify: `app/tests/cata-momentos.spec.js`, `server/test/cata-momentos.test.js`, and whatever these tests show to be broken

**Interfaces:**
- Consumes: everything above. Produces no new interface.

- [ ] **Step 1: Write the tests**

Server:
```js
test("one host and three guests through a whole night by moments", async () => {
  // two coffees; guests A and B from the start, C joins at "tibio"; picks at every moment, cierre, listos
  // at every step before recuento(1): no `group`, no `identity`, no wheel id in the room body
  // recuento(1): layers' people are 2,2,2,3,3; revelar(1); recuento(2); revelar(2); terminar
  // finale has favourite, family and surprises; an old-format evening() run end to end in the same file still passes
});
```
Playwright:
```js
test("a phone that slept from fragancia to caliente wakes on caliente and keeps its notes", async ({ page, browser }) => {
  // pick in fragancia, go offline (context.setOffline) before it saves, host moves to aroma then caliente, back online:
  // the phone shows "Caliente"; no error line; later the summary shows the fragancia pick with "No alcanzó a entrar en el resultado del grupo."
});
test("a pick saved as the host moves on is settled, not retried forever", async ({ page, browser }) => {
  // hold the PUT to /momentos/fragancia/1 with page.route, host etapa("aroma"), release with the real 409:
  // no further PUT for fragancia within 5 s; status line is not an error
});
test("the same guest on a second phone picks up the current moment", async ({ page, browser }) => {});
test("with reduced motion every new screen is complete at once", async ({ page, browser }) => {
  // moment sheet, cierre, recount on phone and room: no element left at opacity 0
});
```

- [ ] **Step 2: Run them, fix what fails, and run everything.** `cd server && npm test`; `cd app && npm test && npx playwright test`. Expected: PASS.

- [ ] **Step 3: Update the folder note.** In the repo's `AGENTS.md`, the `ecommerce-prototype/` line: say the tasting companion runs by moments (fragancia, aroma, caliente, tibio, frío, cierre) with the results at the end.

- [ ] **Step 4: Commit.**

---

## Hand-off notes for whoever finishes

List for Juan, as "por confirmar" with Jefferson: the copy per stage (`app/src/cata/stages.js`), whether the cierre should stay its own stage (it is one entry in `cata-stages.js`), and whether four families per strip reads well from across the room (`stripSegments`' `limit`).
