# Guates cata Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A phone companion for Guates coffee tastings: the host sets up a session in the *equipo* dashboard, guests join by QR and note each coffee blind by tapping, and the host reveals each coffee with the group picture on a room screen and on every phone.

**Architecture:** Everything lives in the existing store. The Fastify server gets one new module (`cata.js`, all rules and SQL), three thin route files (host, guest, room) and one migration. The Vite app gets a third page, `cata.html`, serving the guest view and the room screen, and the dashboard gets a *Catas* section. Phones and the room screen stay in step by polling a small versioned state every 2 seconds; guest answers are written to localStorage first and then sent.

**Tech Stack:** Node ≥ 22.13, Fastify 5, `node:sqlite`, `node --test`; React 18.3, Vite 6, Playwright 1.56; Guates design system (`bundle.css`, SVG masters); new dependency `qrcode-generator` (app only).

**Spec:** `docs/superpowers/specs/2026-12-03-guates-cata-design.md`. Read it before any task; this plan argues from it.

## Global Constraints

- Work on a branch `cata` off `live-store`. All paths below are relative to `ecommerce-prototype/` unless they start with `docs/`, `deploy/` or `guates-design-system/`.
- No new process, no new secret, no outside service, no nginx change. The QR is drawn by our own code.
- `app/generated/` is never edited by hand. `server/src/db.js` `MIGRATIONS` is append-only.
- Tables are prefixed `cata_` (the existing `sessions` table is login sessions).
- Blind rule: no response to a guest or to the room screen may contain a coffee's `identity` (name, content key, process, Guates's notes, variant id, category key) while that coffee's state is not `revelado` and the session is not `terminada`.
- Privacy rule: guest names and individual answers go only to the host API (names) and to the guest who wrote them (answers). Free text never leaves the guest's own state response.
- Design system (`AGENTS.md`): tokens only, text only on approved pairs, Roboto Slab for titles and coffee names, Roboto for text and numbers, soft corners, pills for chips and buttons, no shadows, gradients or emoji, visible focus, reduced motion respected.
- Copy in Colombian Spanish, *tú*, sentence case. API errors in Spanish as `{ error, code }`.
- The guest page and the room screen link `guates-design-system/components/bundle.css` and must not import `guates-design-system/components/bundle.js` (1 MB) or `app/generated/logic.js`.
- Limits (spec): 60 guests per session; 1 to 12 coffees; 6 to 24 words, each ≤ 24 characters; guest name ≤ 40; free text ≤ 280; session name ≤ 80; date and place ≤ 80 each; tasting name ≤ 60; Guates's notes ≤ 280; scales and liking are integers 1 to 5 or null.
- Comments only on complex code. Commit after every task, messages in the repo's style (imperative sentence), ending with the `Co-Authored-By` line the session provides.
- Status values, exactly: session `borrador` | `abierta` | `terminada`; coffee `pendiente` | `abierto` | `revelado`.

## Review Focus

1. **Every guest shares the venue's one IP address.** Sixty phones behind one NAT must all be able to join and poll; per-IP limits sized for home traffic would lock the room out. (Task 2 test.)
2. **The host taps twice, or taps while the network is slow.** A repeated *Abrir* or *Revelar* for the same coffee must be a no-op, never skip a coffee or reveal the next one. (Task 3 test.)
3. **A phone sleeps through a reveal.** Answers still on the phone when the coffee was revealed must be kept, shown in the guest's summary and marked as not counted; the phone must jump to the current coffee. (Task 6 unit test, Task 9 e2e.)
4. **The host removes a guest, or deletes the session, while phones and the room screen are polling.** Each must show a plain message and stop polling, not loop on errors. (Task 2 and 4 tests, Task 7 e2e.)
5. **The host types a messy word list**: duplicates differing by case or spaces, empty entries, a word a guest's saved answer still references after an edit. Words are trimmed, de-duplicated case-insensitively, and answers only accept words in the session's list. (Task 1 and 3 tests.)

---

## File Structure

Server (`server/`):
- `src/db.js`: one new migration.
- `src/cata.js`: `createCata()`; every rule, validation and query. No HTTP.
- `src/cata-host-routes.js`: host endpoints, registered inside the guarded scope of `equipo-routes.js`.
- `src/cata-public-routes.js`: guest and room endpoints under `/api/cata`.
- `src/app.js`: wire `deps.cata`, register routes, serve `cata.html`, redact `k=` (defence in depth: the room key travels in an `Authorization: Bearer` header, never in an address).
- `src/seo.js`: `Disallow: /cata/`.
- `test/cata-host.test.js`, `test/cata-guest.test.js`, `test/cata-room.test.js`.

App (`app/`):
- `cata.html`, `src/cata/main.jsx`, `src/cata/App.jsx`: page entry and routing between guest and room views.
- `scripts/cata-content.mjs` → `generated/cata-content.js`: name, personality and illustration per content key, generated from `generated/logic.js`.
- `src/cata/coffees.js`: content key → tokens and illustration; `src/cata/Illustration.jsx`: lazy single-colour SVG.
- `src/cata/drafts.js`: local-first answer store (pure). `src/cata/api.js`, `src/cata/usePolling.js`.
- `src/cata/Join.jsx`, `Sheet.jsx`, `Scale.jsx`, `RevealCard.jsx`, `Summary.jsx`, `Guest.jsx`, `Pantalla.jsx`, `Qr.jsx`, `cata.css`.
- `src/equipo/Catas.jsx`, `CataSetup.jsx`, `CataLive.jsx`; `App.jsx` and `api.js` extended.
- `tests/cata.test.js` (unit), `tests/cata.spec.js` (e2e); `playwright.config.js`, `vite.config.js`, `package.json` extended.

---

### Task 1: Draft sessions on the server (schema, rules, host CRUD)

**Files:**
- Modify: `server/src/db.js` (append one migration), `server/src/app.js`, `server/src/equipo-routes.js`, `server/src/index.js`
- Create: `server/src/cata.js`, `server/src/cata-host-routes.js`
- Test: `server/test/cata-host.test.js`

**Interfaces:**
- Consumes: `openDb`, `deps.catalog.get({ fresh })` → `{ categories: [{ key, name, content, variants: [{ id, name, process }] }] }`, `CatalogUnavailable`, the `guarded` Fastify scope in `equipoRoutes`.
- Produces:
  - Tables `cata_sessions(id INTEGER PK, code TEXT UNIQUE, room_key TEXT, name, date_text, place_text, status, words TEXT /*JSON array*/, version INTEGER, created_at, updated_at)`, `cata_coffees(id PK, session_id → cata_sessions ON DELETE CASCADE, position INTEGER, source TEXT /*'catalogo'|'otro'*/, category_key, content_key, variant_id, name, process, guates_notes, state, opened_at, revealed_at, UNIQUE(session_id, position))`, `cata_guests(id PK, session_id → CASCADE, name, token_hash TEXT UNIQUE, joined_at)`, `cata_answers(guest_id → cata_guests ON DELETE CASCADE, coffee_id → cata_coffees ON DELETE CASCADE, words TEXT, sweetness, acidity, body, liking, text, done INTEGER, updated_at, PRIMARY KEY(guest_id, coffee_id))`.
  - `export class CataError extends Error { status; code }`.
  - `export const DEFAULT_WORDS = ["chocolate","panela","caramelo","miel","frutos rojos","frutas tropicales","cítricos","flores","nueces","vainilla","especias","pan tostado","hierbas frescas","vino"]`.
  - `export const CONTENT_KEYS = ["chiguiro","nutria","colibri","perezoso","el_elegante"]`.
  - `export function tastingName(raw: string): string`.
  - `export function createCata({ db, catalog, now = Date.now, randomBytes = crypto.randomBytes })` returning, in this task: `list()`, `create({ name, date, place })`, `detail(id)`, `update(id, body)`, `duplicate(id)`, `remove(id)`, `options()`.
  - Host session JSON (`detail`): `{ id, name, date, place, status, code, roomKey, words, version, current /* position|null */, coffees: [{ position, source, categoryKey, contentKey, variantId, name, process, guatesNotes, state }], guests: [] }`. List item: `{ id, name, date, status, code, guests, coffees }` (counts).
  - Routes under `/api/equipo/catas`: `GET /`, `POST /` (201), `GET /opciones`, `GET /:id`, `PUT /:id`, `POST /:id/duplicar` (201), `DELETE /:id` (204).
  - `buildApp` uses `deps.cata ?? createCata({ db: deps.db, catalog: deps.catalog, now: deps.now })` and exposes it as `app.deps.cata`.

- [ ] **Step 1: Write the failing tests** in `server/test/cata-host.test.js`. Build the app as `server/test/equipo.test.js` does (`makeDeps`, a stub `orders` object, `setOwner`, login, `api(method, url, payload)` helper prefixed `/api/equipo`). Tests:
  - `"catas need the owner session"`: `GET /api/equipo/catas` without cookie → 401.
  - `"tastingName drops the bag weight and calms shouting"`:
    ```js
    assert.equal(tastingName("GEISHA FERIA 250 GR"), "Geisha Feria");
    assert.equal(tastingName("Bourbon Rosado Natural 250 gr"), "Bourbon Rosado Natural");
    assert.equal(tastingName("Geisha Honey"), "Geisha Honey");
    assert.equal(tastingName("Caturra Lavado 1 kg"), "Caturra Lavado");
    ```
  - `"a new cata is a draft with the default words, a code and a room key"`: `POST /catas { name: "Cata de diciembre" }` → 201; `status === "borrador"`, `words` deep-equals `DEFAULT_WORDS`, `code` matches `/^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{6}$/`, `roomKey.length >= 32`, `coffees` and `guests` empty, `current === null`. Empty or 81-character name → 422.
  - `"options list each coffee once, without the weight"`: with a fixture where one category has two variants named `"Geisha Honey 250 gr"` and `"Geisha Honey 500 gr"` with the same process, `GET /catas/opciones` returns that coffee once (the first variant's `variantId`, `name: "Geisha Honey"`), shape `{ categories: [{ key, name, content, coffees: [{ variantId, name, process }] }], contentKeys: CONTENT_KEYS, catalogAvailable: true }`. With a Pulso that throws → 200 with `categories: []`, `catalogAvailable: false`.
  - `"saving a draft snapshots catalog coffees and normalizes words"`: `PUT /catas/:id` with `coffees: [{ source: "catalogo", variantId: ELEGANTE, name: "Geisha Feria", guatesNotes: "Jazmín" }, { source: "otro", name: "Lote de prueba", contentKey: "perezoso" }, { source: "otro", name: "Sin ficha", contentKey: null }]` and `words: [" Chocolate ", "chocolate", "", "Panela", "miel", "flores", "nueces", "vino"]` → 200; coffee 1 has `position: 1`, `categoryKey: "el_elegante"`, `contentKey: "el_elegante"`, `process: "Natural"`, `variantId: ELEGANTE`; coffee 2 `contentKey: "perezoso"`, `process: null`, `variantId: null`; `words` equals `["Chocolate","Panela","miel","flores","nueces","vino"]`. Then: unknown `variantId` → 422; `contentKey: "gato"` → 422; 13 coffees → 422; 5 words after normalizing → 422; a 25-character word → 422.
  - `"a saved catalog coffee survives a catalog outage"`: save with a catalog coffee, make Pulso throw and advance the clock past the cache, `PUT` again with the same `variantId` and a new session name → 200 and the snapshot fields are unchanged.
  - `"duplicate copies coffees and words into a new draft; delete removes everything"`: duplicate → 201, new `id`, new `code`, new `roomKey`, `status: "borrador"`, name `"<name> (copia)"`, same coffees and words. `DELETE` → 204, then `GET` → 404, and `SELECT count(*) FROM cata_coffees` is 0 for it.

- [ ] **Step 2: Run to verify they fail.** `cd ecommerce-prototype/server && npm test -- --test-name-pattern="cata|tastingName"` → FAIL (module not found).

- [ ] **Step 3: Append the migration** to `MIGRATIONS` in `src/db.js` with the four tables above and `CREATE INDEX cata_coffees_session ON cata_coffees(session_id)`, `cata_guests_session ON cata_guests(session_id)`.

- [ ] **Step 4: Implement `src/cata.js`.** Decisions the tests do not fix:
  - Code: 6 characters drawn from `ABCDEFGHJKMNPQRSTUVWXYZ23456789` using `randomBytes`, retried on a UNIQUE collision. `roomKey`: `randomBytes(24).toString("base64url")`.
  - `tastingName`: strip a trailing `/\s*\d+([.,]\d+)?\s*(g|gr|grs|kg|kl)\.?\s*$/i`, collapse spaces; if the result has no lowercase letter, title-case each word. (The spec says "sentence case"; this follows the store, which already shows "Geisha Feria".)
  - `options()`: per category, group variants by `tastingName(v.name) + "|" + v.process`, keep the first of each group.
  - `update()` replaces coffees wholesale inside one transaction, positions `1..n` in array order. For `source: "catalogo"` it resolves the variant with `catalog.get({ fresh: true })`; on `CatalogUnavailable` it reuses the stored row with the same `variantId` if there is one, otherwise throws `CataError(503, "catalog_unavailable", "No pudimos consultar el catálogo. Intenta de nuevo o agrega el café como \"Otro café\".")`. `name` is the tasting name the host sent (required, trimmed).
  - Words: trim, drop empties, de-duplicate case-insensitively keeping the first spelling.
  - `update` on a session that is not `borrador` → `CataError(409, "not_draft", "Esta cata ya empezó y no se puede editar.")`.
  - Every mutation runs `UPDATE cata_sessions SET version = version + 1, updated_at = ?`.
  - Unknown id → `CataError(404, "not_found", "No encontramos esta cata.")`.

- [ ] **Step 5: Implement `src/cata-host-routes.js`** as `export function cataHostRoutes(scope, { cata })` and call it from inside the `guarded` scope in `equipo-routes.js`. Map `CataError` to `reply.code(err.status).send({ error: err.message, code: err.code })` in the existing `equipoRoutes` error handler. Wire `deps.cata` in `buildApp` and construct it in `index.js`.

- [ ] **Step 6: Run the tests.** `npm test` in `server/` → all pass, including the existing suites.

- [ ] **Step 7: Commit.** `git commit -m "Add draft tastings to the dashboard API: sessions, coffees and word lists"`

---

### Task 2: Guests join and follow a session (blind state)

**Files:**
- Modify: `server/src/cata.js`, `server/src/cata-host-routes.js`, `server/src/app.js`
- Create: `server/src/cata-public-routes.js`
- Test: `server/test/cata-guest.test.js`

**Interfaces:**
- Consumes: Task 1's `createCata`, `CataError`; `createRateLimiter({ max, now })` from `src/rate-limit.js`.
- Produces:
  - `cata.open(id)` (host: `POST /api/equipo/catas/:id/abrir`), `cata.join(code, name)` → `{ token, guestId }`, `cata.guestState(code, token)`, `cata.removeGuest(id, guestId)` (host: `DELETE /api/equipo/catas/:id/invitados/:guestId` → 204). Host `detail().guests` becomes `[{ id, name, done /* for the current coffee */ }]`.
  - `POST /api/cata/:code/join { name }` → 201 `{ token }`.
  - `GET /api/cata/:code/state` with optional `Authorization: Bearer <token>` and optional `?v=<version>` → 204 when `v` equals the current version, else 200.
  - Guest state JSON:
    ```
    { version, session: { name, status, total, words }, current /* position|null */,
      coffees: [{ position, state, answers /* null until Task 3 */, identity?, group? }] }
    ```
    Without a token: `{ version, session: { name, status } }` only.
  - Error codes: `not_found` 404 "No encontramos esta cata."; `not_started` 409 "Esta cata todavía no empieza."; `finished` 409 "Esta cata ya terminó."; `full` 409 "Esta cata ya está llena."; `invalid_name` 422 "Escribe tu nombre para entrar."; `unknown_guest` 401 "Ya no estás en esta cata."; `rate_limited` 429 "Hay muchas personas entrando a la vez. Intenta de nuevo en un momento."

- [ ] **Step 1: Write the failing tests** in `server/test/cata-guest.test.js`. Add a local helper `evening({ coffees = 2 })` that creates a session through the host API with catalog coffee ELEGANTE first and an `otro` coffee second, and returns `{ app, api, id, code, roomKey, join(name), state(token, v) }`.
  - `"a draft or unknown code cannot be joined"`: join before `abrir` → 409 `not_started`; code `"ZZZZZZ"` → 404 `not_found`; `abrir` with zero coffees → 422.
  - `"joining gives a token and the code is case-insensitive"`: after `abrir`, `POST /api/cata/<code lowercased>/join { name: "  Ana  " }` → 201 with a `token` of ≥ 32 characters; the host detail lists a guest named `"Ana"`; `SELECT token_hash FROM cata_guests` does not equal the token. Empty name or 41 characters → 422.
  - `"state without a token shows only the name and status"`: body keys are exactly `version`, `session`; `session` keys exactly `name`, `status`.
  - `"an unrevealed coffee has no identity"`: guest state has `coffees.length === 2`, every coffee has exactly the keys `position`, `state`, `answers`; and `JSON.stringify(body)` contains none of `"Geisha"`, `"el_elegante"`, `ELEGANTE`, `"Natural"`, the Guates notes text.
  - `"an unchanged version answers 204"`: `state(token, version)` → 204 with empty body; after another guest joins, the same call → 200 with a higher `version`.
  - `"sixty guests from one address can join and the 61st is told it is full"`: 60 joins from the same `remoteAddress` all → 201; the 61st → 409 `full`. Then 200 state requests from that address all → 200 or 204 (none 429).
  - `"a removed guest is told so"`: host deletes the guest → 204; that token's state → 401 `unknown_guest`; another guest's state still 200.
  - `"a deleted session answers 404 to its guests"`: host `DELETE /catas/:id`; guest state → 404 `not_found`.

- [ ] **Step 2: Run to verify they fail.** `npm test` → the new tests FAIL.

- [ ] **Step 3: Implement.**
  - `open(id)`: `borrador` → `abierta`, requires ≥ 1 coffee (`CataError(422, "no_coffees", "Agrega al menos un café antes de abrir la cata.")`); already `abierta` is a no-op.
  - `join`: look the code up uppercased; token `randomBytes(32).toString("base64url")`, store its SHA-256 hex; count check and insert in one transaction.
  - `guestState`: build coffees with a single function `coffeeView(coffee, { reveal })` that adds `identity` and `group` only when `coffee.state === "revelado"`, and `identity` alone when the session is `terminada`. `identity = { name, contentKey, process, guatesNotes }`. This is the one place the blind rule is enforced; Task 4 reuses it.
  - `current`: the position of the coffee in state `abierto`, else the highest `revelado` position, else `null`.
  - Rate limit, in `cata-public-routes.js`: joins `createRateLimiter({ max: 120 })` per IP. No per-IP limit on `state` (one venue address carries every phone); it is a single indexed read.
  - Register with `app.register(cataPublicRoutes, { prefix: "/api/cata" })` and its own error handler mapping `CataError`.

- [ ] **Step 4: Run the tests.** `npm test` → all pass.

- [ ] **Step 5: Commit.** `git commit -m "Let guests join a tasting by code and follow it without seeing the coffees"`

---

### Task 3: Running the evening (open, answer, reveal, finish)

**Files:**
- Modify: `server/src/cata.js`, `server/src/cata-host-routes.js`, `server/src/cata-public-routes.js`
- Test: `server/test/cata-guest.test.js`, `server/test/cata-host.test.js`

**Interfaces:**
- Consumes: Task 2's `guestState`, `coffeeView`, `evening()` helper.
- Produces:
  - Host: `POST /api/equipo/catas/:id/cafes/:position/abrir`, `POST …/cafes/:position/revelar`, `POST /api/equipo/catas/:id/terminar`; each returns the host detail. Host detail coffees gain `done` (count of guests done) and, when `revelado`, `group`.
  - Guest: `PUT /api/cata/:code/answers/:position` (Bearer token) body `{ words: string[], sweetness, acidity, body, liking, text, done }` → 200 `{ savedAt }`.
  - `answers` in guest state: `{ words, sweetness, acidity, body, liking, text, done }` or `null`.
  - `export function groupPicture(rows, words)` → `{ people, words: [{ word, count }], sweetness, acidity, body, liking }` (averages as numbers with one decimal, or `null` when nobody set that scale).
  - Error codes: `locked` 409 "Este café ya se reveló."; `not_open` 409 "Este café todavía no está abierto."; `out_of_order` 409 "Primero revela el café anterior."; `invalid_answers` 422 "Revisa tus respuestas."

- [ ] **Step 1: Write the failing tests.**
  - `"groupPicture counts words and averages to one decimal"`:
    ```js
    const g = groupPicture([
      { words: ["chocolate", "miel"], sweetness: 4, acidity: 2, body: null, liking: 5, text: "" },
      { words: ["chocolate"], sweetness: 3, acidity: null, body: null, liking: 4, text: "" },
      { words: [], sweetness: null, acidity: null, body: null, liking: null, text: "rico" },
      { words: [], sweetness: null, acidity: null, body: null, liking: null, text: "" },
    ], ["chocolate", "panela", "miel"]);
    assert.deepEqual(g, { people: 3, words: [{ word: "chocolate", count: 2 }, { word: "miel", count: 1 }],
      sweetness: 3.5, acidity: 2, body: null, liking: 4.5 });
    ```
  - `"the evening goes in order"`: `revelar` coffee 1 before opening → 409 `not_open`; open 2 before 1 is revealed → 409 `out_of_order`; open 1 → detail `current === 1`, coffee 1 `abierto`; open 1 again → 200 and the coffee states are identical to before; reveal 1 twice → 200 both times, coffee 2 still `pendiente`; open 1 after its reveal → 409 `locked`.
  - `"answers save while the coffee is open and lock at the reveal"`: PUT valid answers with `done: false` → 200; guest state shows them back; the host detail's guest has `done: false`; PUT with `done: true` → host `done: true` and coffee `done === 1`. After `revelar`: PUT → 409 `locked`, stored answers unchanged. PUT for coffee 2 (pending) → 409 `not_open`.
  - `"answers only accept the session's words and 1 to 5"`: a word not in the list → 422; `sweetness: 6`, `liking: 0`, `acidity: 2.5` → 422; 281-character text → 422; everything null/empty with `done: false` → 200.
  - `"the reveal shows identity and the group, never another guest's answers"`: two guests answer; after `revelar`, guest A's state for coffee 1 has `identity` deep-equal `{ name: "Geisha Feria", contentKey: "el_elegante", process: "Natural", guatesNotes: "Jazmín" }`, `group.people === 2`, `answers` equal to A's own; `JSON.stringify` of A's state does not contain B's free text or B's name. Coffee 2 still has no `identity`.
  - `"a late guest sees revealed coffees without answers"`: join after coffee 1 is revealed → coffee 1 has `identity`, `group`, `answers: null`; `current === 1`.
  - `"finishing shows every identity and stops joins"`: `terminar` with coffee 2 never opened → guest state `session.status === "terminada"`, coffee 2 has `identity` and no `group`; a new join → 409 `finished`; state without token → `status: "terminada"`. `terminar` twice → 200.
  - `"an open cata cannot be edited"` (host test): `PUT /catas/:id` on an open session → 409 `not_draft`, so the word list and line-up guests answer against never change.

- [ ] **Step 2: Run to verify they fail.** `npm test` → the new tests FAIL.

- [ ] **Step 3: Implement** `openCoffee(id, position)`, `reveal(id, position)`, `finish(id)`, `saveAnswers(code, token, position, body)`, `groupPicture`. Rules the tests do not fully fix:
  - `openCoffee(p)`: allowed when the session is `abierta`, coffee `p` is `pendiente`, no coffee is `abierto`, and every coffee before `p` is `revelado`. Coffee `p` already `abierto` → no-op.
  - `reveal(p)`: `abierto` → `revelado`; already `revelado` → no-op.
  - `finish`: any state → `terminada`. It reveals nothing (design, host control): a coffee still `abierto` or `pendiente` keeps its state, shows its identity without a group picture, and `saveAnswers` answers 409 `finished` from then on.
  - `saveAnswers` bumps the session version only when the row's `done` changes; `savedAt` is the server time ISO string.
  - `people` counts rows with any word, any scale, liking, or non-empty text.
  - `group` is computed on read from `cata_answers`; no stored aggregate.

- [ ] **Step 4: Run the tests.** `npm test` → all pass.

- [ ] **Step 5: Commit.** `git commit -m "Run a tasting coffee by coffee: answers lock at the reveal and the group picture appears"`

---

### Task 4: The room screen API and the page route

**Files:**
- Modify: `server/src/cata.js`, `server/src/cata-public-routes.js`, `server/src/app.js`, `server/src/seo.js`
- Test: `server/test/cata-room.test.js`, `server/test/seo.test.js`

**Interfaces:**
- Consumes: `coffeeView`, `groupPicture`, `redactUrl` in `app.js`.
- Produces:
  - `GET /api/cata/:code/room?v=<version>` with the header `Authorization: Bearer <roomKey>` (a key sent as `?k=` is not accepted) → 204 or 200:
    ```
    { version, session: { name, status, total, code }, guests /* count */,
      current: { position, state, done } | null,
      reveal: { position, identity, group } | null }
    ```
    `reveal` is set only while `current.state === "revelado"`. Wrong or missing key → 404 `not_found` (same body as an unknown code).
  - `GET /cata` and `GET /cata/*` serve `dist/cata.html` with `x-robots-tag: noindex`.
  - `redactUrl` also hides `k=`.

- [ ] **Step 1: Write the failing tests** in `server/test/cata-room.test.js` (reuse the `evening()` helper; move it to `server/test/cata-helpers.js`).
  - `"the room screen needs its key"`: no `k` → 404; wrong `k` → 404; right `k` → 200.
  - `"the room never learns an unrevealed coffee"`: with coffee 1 open and one guest done: `current` deep-equals `{ position: 1, state: "abierto", done: 1 }`, `reveal === null`, `guests === 1`, and the JSON contains none of `"Geisha"`, `"el_elegante"`, the guest's name, the guest's free text.
  - `"after the reveal the room gets identity and group, no names"`: `reveal.identity.name === "Geisha Feria"`, `reveal.group.people === 1`; JSON does not contain the guest's name or free text. After opening coffee 2: `reveal === null`.
  - `"a deleted session answers 404 to the room"`.
  - `"the key is kept out of the access log"`: `assert.equal(redactUrl("/api/cata/ABC234/room?k=secret&v=3"), "/api/cata/ABC234/room?k=[oculto]&v=3")`; the existing `t=` case still passes.
  - `"the cata page is served for guests and the room, noindex"`: with a temp `distDir` containing `cata.html`, `GET /cata/ABC234` and `GET /cata/ABC234/pantalla` → 200, body is that file, header `x-robots-tag: noindex`. Without the file → 404.
  - In `seo.test.js`, extend the robots test: every group matches `/Disallow: \/cata\//`.

- [ ] **Step 2: Run to verify they fail.** `npm test` → new tests FAIL.

- [ ] **Step 3: Implement.** `cata.roomState(code, key)` compares the key with `timingSafeEqual` on equal-length buffers. In `app.js`, register the `/cata` routes next to the `/equipo` ones (before `setNotFoundHandler`), add `cata\.html` to the static `setHeaders` noindex rule, and change the `redactUrl` pattern to `/([?&][tk]=)[^&#]*/g`. Add `"Disallow: /cata/"` to the rules in `robotsTxt`.

- [ ] **Step 4: Run the tests.** `npm test` → all pass.

- [ ] **Step 5: Commit.** `git commit -m "Serve the tasting page and a room screen feed that opens with its own key"`

---

### Task 5: App groundwork (page entry, coffee content, illustrations, local-first answers)

**Files:**
- Create: `app/cata.html`, `app/scripts/cata-content.mjs`, `app/generated/cata-content.js` (generated, committed), `app/src/cata/main.jsx`, `app/src/cata/App.jsx`, `app/src/cata/coffees.js`, `app/src/cata/Illustration.jsx`, `app/src/cata/drafts.js`, `app/src/cata/api.js`, `app/src/cata/usePolling.js`, `app/src/cata/cata.css`
- Modify: `app/vite.config.js`, `app/package.json`
- Test: `app/tests/cata.test.js`

**Interfaces:**
- Consumes: Task 2 to 4 endpoints.
- Produces:
  - `generated/cata-content.js`: `export default { chiguiro: { name, personality, art }, … }` for the five content keys, where `art` is the product's `bagArt`.
  - `coffees.js`: `export function coffeeLook(contentKey)` → `{ name, personality, art, tone, ink, artInk }` for a known key, or `NEUTRAL = { name: null, personality: null, art: "granos", tone: "crema-de-papel", ink: "cafe-de-origen", artInk: "cafe-de-origen" }` for `null`/unknown. Tones: `chiguiro` → `cafe-de-origen`, `nutria` → `azul-exploracion`, `colibri` → `verde-moriche`, `perezoso` → `sol-de-sabana`, `el_elegante` → `cereza-profunda`; `ink` and `artInk` for each are the first entry of `Guates.textPairs[tone]`.
  - `Illustration.jsx`: `export function Illustration({ name, color /* token */, size = 160, title })`.
  - `drafts.js`: `export function createDrafts({ storage, code })` → `{ token(), setToken(t), clear(), get(position), set(position, patch) /* marks dirty */, markSaved(position, sentJson), markMissed(position), dirty() /* positions */, all() }`; `export const EMPTY = { words: [], sweetness: null, acidity: null, body: null, liking: null, text: "", done: false }`; `export function hasContent(answers): boolean`.
  - `api.js`: `export class ApiError { status; code; message }`; `export const cataApi = { join(code, name), state(code, token, v) /* null on 204 */, save(code, token, position, answers), room(code, key, v) }`.
  - `usePolling(fetcher, { intervalMs = 2000 })` → `{ data, error }`; `fetcher(version)` resolves `null` for "unchanged".
  - `App.jsx`: `export function routeFor(pathname, search)` → `{ name: "guest", code }` | `{ name: "room", code, key }` | `{ name: "missing" }`.

- [ ] **Step 1: Write the failing unit tests** in `app/tests/cata.test.js`:
  - `"routes: guest, room and nothing"`:
    ```js
    assert.deepEqual(routeFor("/cata/abc234", ""), { name: "guest", code: "ABC234" });
    assert.deepEqual(routeFor("/cata/ABC234/pantalla", "#k=KEY"), { name: "room", code: "ABC234", key: "KEY" });
    assert.deepEqual(routeFor("/cata", ""), { name: "missing" });
    ```
  - `"every content key has a look and unknown keys are neutral"`: for each of the five keys `coffeeLook(k).name` equals `content[k].name` and `art` is one of the ten illustration names; `coffeeLook(null)` and `coffeeLook("gato")` deep-equal `NEUTRAL`.
  - `"coffee colours are approved pairs"`: load the design system in Node (`globalThis.window = globalThis; globalThis.React = (await import("react")).default; await import("../../../guates-design-system/components/bundle.js")`) and assert, for every look including `NEUTRAL`, that `window.Guates.textPairs[tone].some((p) => p.ink === ink)`.
  - `"drafts keep answers per coffee and survive a reload"`: with a `Map`-backed fake storage, `set(1, { words: ["miel"] })`; a second `createDrafts` on the same storage and code returns it from `get(1)` merged over `EMPTY`; `dirty()` is `[1]`; a different code sees nothing.
  - `"a save only clears the dirty mark if nothing changed meanwhile"`: `set(1, a)`; take `sent = JSON.stringify(get(1))`; `set(1, b)`; `markSaved(1, sent)` → `dirty()` still `[1]`. `markSaved(1, JSON.stringify(get(1)))` → `dirty()` is `[]`.
  - `"missed answers are kept and flagged"`: `set(1, a)`; `markMissed(1)` → `get(1).missed === true`, `dirty()` is `[]`, the answers are still there.
  - `"hasContent"`: `EMPTY` → false; `{ ...EMPTY, text: "  " }` → false; `{ ...EMPTY, liking: 3 }` → true.

- [ ] **Step 2: Run to verify they fail.** `cd ecommerce-prototype/app && npm test` → FAIL (modules missing).

- [ ] **Step 3: Generate the content.** `scripts/cata-content.mjs` imports `PRODUCTS` from `../generated/logic.js` and writes `generated/cata-content.js` with the header comment `// Generated from generated/logic.js by scripts/cata-content.mjs. Do not edit.` Change `package.json` `"generate"` to `python3 scripts/migrate.py && node scripts/cata-content.mjs`. Run `npm run generate` and commit the output.

- [ ] **Step 4: Implement the modules.**
  - `Illustration.jsx`: a map of lazy raw imports, `import("../../../../guates-design-system/assets/Illustrations/ilustracion-<name>.svg?raw")`, one entry per name so Vite splits each into its own chunk; replace the root `fill="#…"` with `fill="currentColor"`, render via `dangerouslySetInnerHTML` in a `span` with `role="img"`, `aria-label={title}` and `style={{ color: "var(--<token>)" }}`. Reserve the square while loading.
  - `drafts.js`: one localStorage key `guates.cata.<CODE>` holding `{ token, drafts }`; every method reads and writes through `storage` so two tabs do not clobber each other's coffees.
  - `usePolling`: polls while `document.visibilityState === "visible"`, fires at once on `visibilitychange` to visible, and stops permanently when the fetcher rejects with an `ApiError` of status 401 or 404 (exposed as `error`); other failures keep polling at the same interval.
  - `main.jsx`: import `bundle.css` and `cata.css` only; render `App`; on failure write "No pudimos abrir la cata. Recarga la página para volver a intentarlo." `cata.html` mirrors `equipo.html` without the manifest and icons lines, title `Cata · Guates`, placeholder `<p role="status">Abriendo la cata…</p>`.
  - `vite.config.js`: add `cata: cata.html` to `build.rollupOptions.input`; extend the dev rewrite so `GET /cata` and `/cata/<no dot>…` serve `/cata.html`.
  - `App.jsx` renders placeholders for the two views in this task (`Guest` and `Pantalla` arrive in Tasks 6 and 7).

- [ ] **Step 5: Run the tests and the build.** `npm test` → pass. `npm run build` → `dist/cata.html` exists. Then check the guest page stays light: `grep -l "textPairs" dist/assets/cata-*.js` prints nothing (the design system bundle is not in it), and `ls -la dist/assets/cata-*.js` shows the entry chunk under 60 kB.

- [ ] **Step 6: Commit.** `git commit -m "Add the tasting page shell: coffee looks, lazy illustrations and answers kept on the phone"`

---

### Task 6: The guest experience

**Files:**
- Create: `app/src/cata/Guest.jsx`, `Join.jsx`, `Sheet.jsx`, `Scale.jsx`, `RevealCard.jsx`, `Summary.jsx`
- Modify: `app/src/cata/App.jsx`, `app/src/cata/cata.css`, `app/playwright.config.js`
- Test: `app/tests/cata.test.js`, `app/tests/cata.spec.js`

**Interfaces:**
- Consumes: Task 5's `createDrafts`, `cataApi`, `usePolling`, `coffeeLook`, `Illustration`; guest state JSON from Tasks 2 and 3.
- Produces:
  - `RevealCard({ position, identity, group, own /* answers|null|undefined */, size /* "phone"|"room" */ })`: reused by Tasks 7 and 8. `own === undefined` hides the "Lo que encontraste tú" block.
  - `export function guestScreen(state, hasToken)` in `Guest.jsx` → `"join" | "not_started" | "over" | "waiting" | "sheet" | "reveal" | "summary"`.
  - `export function reconcile(drafts, state)` → marks as missed every dirty draft whose coffee is `revelado`; returns the positions still to send.
  - e2e helpers in `app/tests/cata-helpers.js`: `OWNER`, `login(page)`, `createCata(page, { name, coffees })` (through the dashboard API with the page's cookie: returns `{ id, code, roomKey }`), `host(page, id)` → `{ abrir(), abrirCafe(p), revelar(p), terminar() }` (API calls), `joinAs(browser, code, name)` → a new phone-sized page already past the join screen.

- [ ] **Step 1: Write the failing unit tests.**
  - `"guestScreen follows the session"`: no token + `abierta` → `"join"`; no token + `borrador` → `"not_started"`; no token + `terminada` → `"over"`; token + `abierta` + `current: null` → `"waiting"`; token + current coffee `abierto` → `"sheet"`; current `revelado` → `"reveal"`; token + `terminada` → `"summary"`.
  - `"reconcile flags drafts that missed the reveal"`: drafts dirty at positions 1 and 2, state with coffee 1 `revelado` and 2 `abierto` → returns `[2]` and `drafts.get(1).missed === true`.

- [ ] **Step 2: Write the failing e2e test** `"a guest joins, tastes blind and sees the reveal"` in `app/tests/cata.spec.js` (phone viewport, `reducedMotion: "reduce"`):
  1. Create and open a cata named "Cata de prueba" with ELEGANTE ("Geisha Feria", notes "Jazmín y miel") and an `otro` coffee "Lote sorpresa".
  2. Go to `/cata/<code>`: heading "Cata de prueba"; text "Solo usamos tu nombre para esta cata."; fill "Tu nombre" with "Ana"; click "Entrar".
  3. See "Ya estás dentro, Ana." and "En un momento abrimos el primer café."
  4. Host opens coffee 1 → heading "Café 1 de 2" appears; the page does not contain "Geisha" or "El Elegante".
  5. The three explanations are visible: "Qué tan dulce se siente, sin azúcar.", "Ese brillo fresco, como el de una fruta.", "Qué tan pesado se siente en la boca: como agua o como leche."
  6. "Listo" is disabled. Press the chip "chocolate" (`aria-pressed` becomes `true`); in the group "Dulzor" choose 4; in "¿Qué tanto te gustó?" choose 5; type "Me recordó a un postre" in "Tus palabras (opcional)". "Guardado" appears. Reload: everything is still selected.
  7. Click "Listo" → "Listo. Puedes cambiar tus respuestas hasta que revelemos el café."
  8. Host reveals 1 → "Café 1 era…", "El Elegante", "Geisha Feria", "Lo que encontró el grupo (1 persona)", "chocolate" with count 1, "Lo que encuentra Guates", "Jazmín y miel", "Lo que encontraste tú", "Me recordó a un postre".
  9. Host opens 2 → "Café 2 de 2"; nothing selected.
  10. Host finishes (coffee 2 is still open, so finishing reveals it) → heading "Tu cata"; both coffees listed with their names; coffee 2 shows "Nadie alcanzó a anotar este café."
- [ ] And `"a phone that was offline at the reveal keeps its notes"`: after joining and coffee 1 open, `context.setOffline(true)`, press "miel" → "Sin conexión, lo guardamos en tu teléfono"; host reveals 1 and finishes; `setOffline(false)` → summary shows "miel" for coffee 1 with "No alcanzó a entrar en el resultado del grupo", and coffee 2 (never opened) shows "No alcanzó a revelarse".
- [ ] And `"a removed guest is told and can come back"`: host removes Ana → "Ya no estás en esta cata. Si fue un error, vuelve a entrar con tu nombre." and the name field is shown again.

- [ ] **Step 3: Run to verify they fail.** `npm test` and `npm run test:e2e -- --project=cata` → FAIL. First add the Playwright project: `{ name: "cata", testMatch: "cata.spec.js", dependencies: ["equipo"], use: iPhone 13 on chromium }` and add `cata.spec.js` to the `testIgnore` of `desktop` and `mobile` (as an array with `equipo.spec.js`). It runs after `equipo` because `/api/test/owner` resets every login session; use the same `OWNER` credentials as `equipo.spec.js`.

- [ ] **Step 4: Implement.** Decisions:
  - **Sheet layout and copy** exactly as the spec's sketch: question "¿A qué te huele y a qué te sabe?" with "Toca todo lo que encuentres. No hay respuestas malas."; "¿Cómo lo sientes?" with *Dulzor* (suave / intenso), *Acidez* (suave / intensa), *Cuerpo* (ligero / denso) and the three explanations; "¿Qué tanto te gustó?"; "Tus palabras (opcional)" with placeholder "Me recordó a…", `maxLength` 280.
  - Chips are `button`s with `aria-pressed`, pill radius. `Scale` is a `role="radiogroup"` with five `role="radio"` buttons, arrow-key movement, drawn as filled/outlined circles using tokens (no emoji); pressing the selected value again clears it.
  - Before the reveal the page is neutral: `var(--surface)` ground. `RevealCard` takes the coffee's `tone` as ground and `ink` for text, with the illustration in `artInk`; without content key it shows the tasting name on `NEUTRAL` with the `granos` illustration. Group word bars are flat blocks whose width is `count / people`.
  - Reveal title: "Café N era…", then `look.name` in `.slab-product` scale adapted to phone, `look.personality`, then "`identity.name` · proceso `process` en minúscula" (process omitted when null). For a coffee without content key the tasting name is the title. Averages use a comma decimal ("3,8"). "Lo que encontró el grupo (N personas)" / "(1 persona)"; with `people === 0`: "Nadie alcanzó a anotar este café."
  - Saving: each change calls `drafts.set`, then a 600 ms debounced `cataApi.save`. Status line: "Guardando…", "Guardado", "Sin conexión, lo guardamos en tu teléfono". A 409 `locked` reply calls `drafts.markMissed`. On every state update run `reconcile` and send what it returns. When the server state has `answers` for a coffee and there is no local draft (new phone session), seed the draft from it.
  - Late coffee in the summary and in a reveal: "No alcanzaste a probarlo". Unrevealed coffee in the summary: "No alcanzó a revelarse".
  - `usePolling` error 404 → "No encontramos esta cata."; 401 → clear the token and show the removed message above `Join`.
  - Focus moves to the new screen's heading when the screen changes; all transitions are disabled under `prefers-reduced-motion`.

- [ ] **Step 5: Run the tests.** `npm test` and `npm run test:e2e -- --project=cata` → pass.

- [ ] **Step 6: Commit.** `git commit -m "Let guests taste blind on their phone: guided sheet, reveal and summary"`

---

### Task 7: The room screen

**Files:**
- Create: `app/src/cata/Pantalla.jsx`, `app/src/cata/Qr.jsx`
- Modify: `app/src/cata/App.jsx`, `app/src/cata/cata.css`, `app/package.json` (add `qrcode-generator`)
- Test: `app/tests/cata.spec.js`

**Interfaces:**
- Consumes: `cataApi.room`, `usePolling`, `RevealCard` (`size="room"`), room state JSON from Task 4.
- Produces: `Qr({ value, size, label })` rendering an inline SVG with `role="img"` and `aria-label={label}`, modules in `var(--cafe-de-origen)` on `var(--crema-de-papel)` with a 4-module quiet zone; `export const guestUrl = (code) => \`${location.origin}/cata/${code}\``. Reused by Task 8.

- [ ] **Step 1: Write the failing e2e test** `"the room screen follows the evening and never shows a hidden coffee"` (desktop viewport 1280×720 in its own context):
  1. Open `/cata/<code>/pantalla#k=<roomKey>` on an open session: heading "Cata de prueba"; an image labelled "Código QR para entrar a la cata"; the text of the short address `…/cata/<code>`; the code; "0 personas dentro".
  2. Ana joins → "1 persona dentro".
  3. Host opens 1 → "Café 1 de 2", "Probando…", "0 de 1 listos"; the page does not contain "Geisha" or "El Elegante"; the QR is still present.
  4. Ana presses a chip and "Listo" → "1 de 1 listos".
  5. Host reveals → "Café 1 era…", "El Elegante", "Geisha Feria"; the page does not contain "Ana".
  6. Host finishes → "Gracias por catar con Guates" and "Donde empieza otro mapa del café".
- [ ] And `"the room screen without its key shows nothing"`: `/cata/<code>/pantalla#k=mala` (and the right key sent the old way, as `?k=`) → "No encontramos esta cata." and no QR.
- [ ] And `"deleting the cata stops the room screen"`: host deletes the session → "No encontramos esta cata."

- [ ] **Step 2: Run to verify they fail.** `npm run test:e2e -- --project=cata` → new tests FAIL.

- [ ] **Step 3: Implement.** `npm install qrcode-generator` in `app/`. `Qr` uses error-correction level `M` and type number `0` (auto). `Pantalla` is laid out for landscape with type sized in `vw`/`clamp` so it reads across a room; the waiting view shows the QR large, the tasting view keeps it small in a corner; counts read "N personas dentro" / "1 persona dentro" and "N de M listos". The Guates logo comes from the SVG master `guates-design-system/assets/Logos/guates-logo-alternativo.svg` (`?raw`), never retyped. After reading `k` once, remove it from the address bar with `history.replaceState` and keep it in memory and `sessionStorage` so a reload still works.

- [ ] **Step 4: Run the tests.** `npm run test:e2e -- --project=cata` → pass.

- [ ] **Step 5: Commit.** `git commit -m "Add the room screen: QR while people arrive, then each reveal for everyone"`

---

### Task 8: Catas in the dashboard

**Files:**
- Create: `app/src/equipo/Catas.jsx`, `app/src/equipo/CataSetup.jsx`, `app/src/equipo/CataLive.jsx`
- Modify: `app/src/equipo/App.jsx`, `app/src/equipo/api.js`, `app/src/equipo/equipo.css`
- Test: `app/tests/equipo.test.js`, `app/tests/cata.spec.js`

**Interfaces:**
- Consumes: every host endpoint from Tasks 1 to 3; `Qr`, `guestUrl`, `RevealCard` from `src/cata/`.
- Produces:
  - `routeFor` additions: `/equipo/catas` → `{ name: "catas", title: "Catas" }`; `/equipo/catas/:id` → `{ name: "cata", id: Number, title: "Cata" }`; `/equipo/catas/:id/qr` → `{ name: "cata-qr", id, title: "Código QR" }`.
  - `api` additions: `catas()`, `createCata(body)`, `cata(id, v)`, `saveCata(id, body)`, `duplicateCata(id)`, `deleteCata(id)`, `cataOptions()`, `openCata(id)`, `openCoffee(id, p)`, `revealCoffee(id, p)`, `finishCata(id)`, `removeGuest(id, guestId)`.
  - `export function nextAction(detail)` in `CataLive.jsx` → `{ kind: "abrir-cafe" | "revelar" | "terminar", position?, label }`.

- [ ] **Step 1: Write the failing unit tests** in `app/tests/equipo.test.js`:
  - `"routes for catas"`: the three routes above, and `/equipo/catas/12/qr` gives `id: 12`.
  - `"the main button follows the evening"`: with two coffees: both `pendiente` → `{ kind: "abrir-cafe", position: 1, label: "Abrir café 1" }`; 1 `abierto` → `{ kind: "revelar", position: 1, label: "Revelar" }`; 1 `revelado`, 2 `pendiente` → `"Abrir café 2"`; both `revelado` → `{ kind: "terminar", label: "Terminar la cata" }`.

- [ ] **Step 2: Write the failing e2e test** `"the host sets up and runs a cata from the dashboard"` (replaces API shortcuts with the real screens; one host page, one guest page, one room page):
  1. Log in, click "Catas" in the nav → heading "Catas", text "Todavía no hay catas." (or the list); click "Nueva cata"; fill "Nombre de la cata" with "Cata de diciembre"; "Crear".
  2. In the setup: "Agregar café" → choose "El Elegante · Geisha Feria" from the catalog list; the field "Nombre en la cata" holds "Geisha Feria"; fill "Lo que encuentra Guates (opcional)" with "Jazmín y miel". "Agregar café" → "Otro café" → name "Lote sorpresa", "Ficha" = "Perezoso".
  3. The word list shows the 14 default words; remove "vino"; add "mandarina"; "Guardar" → "Guardado".
  4. "Abrir la cata" → confirm → status chip "Abierta"; "Ver código QR" shows an image labelled "Código QR para entrar a la cata" and the code; "Pantalla de la sala" exposes a "Copiar enlace" button whose link contains `/pantalla#k=`.
  5. A guest joins as "Ana"; the host sees "1 persona" and "Ana" in the list within 5 s.
  6. Host clicks "Abrir café 1" → "Café 1 de 2 · El Elegante, Geisha Feria" and "0 de 1 listos". Guest marks a word and "Listo" → host sees "1 de 1 listos".
  7. Host clicks "Revelar" → the host's view shows the reveal ("Lo que encontró el grupo (1 persona)") and the button now reads "Abrir café 2".
  8. Open 2, click "Revelar" with nobody done → confirm dialog "Nadie ha anotado este café todavía. ¿Revelarlo de todos modos?" → accept.
  9. "Terminar la cata" → confirm → chip "Terminada"; both reveals remain visible.
  10. Back in the list: "Duplicar" on the cata → a new row "Cata de diciembre (copia)" with chip "Borrador"; "Eliminar" on it → confirm → row gone.
- [ ] And `"an open cata cannot be edited"`: opening `/equipo/catas/<id>` of an open session shows the live control, with no "Agregar café" button.

- [ ] **Step 3: Run to verify they fail.** `npm test`; `npm run test:e2e -- --project=cata` → FAIL.

- [ ] **Step 4: Implement.**
  - Nav: a third link "Catas" between "Pedidos" and "Ajustes", `aria-current` on the three cata routes.
  - `Catas.jsx`: cards newest first with name, date, status chip ("Borrador", "Abierta", "Terminada"), "N personas", "N cafés"; actions "Duplicar" and "Eliminar" (confirm: "¿Eliminar esta cata? Se borran las respuestas de los invitados.").
  - `CataSetup.jsx` (status `borrador`): fields "Nombre de la cata" (required), "Fecha (opcional)", "Lugar (opcional)"; coffee rows with "Nombre en la cata", "Lo que encuentra Guates (opcional)", move up/down and remove buttons with accessible names ("Subir café 2", "Bajar café 2", "Quitar café 2"); the picker lists `cataOptions()` as "<categoría> · <nombre>" and "Otro café" (with a "Ficha" select: the five names or "Sin ficha"); when `catalogAvailable` is false show "No pudimos consultar el catálogo. Puedes agregar cafés como \"Otro café\"." The word list is editable chips plus an input "Agregar palabra". "Guardar" sends the whole draft; "Abrir la cata" saves first, then confirms "Al abrirla ya no podrás cambiar los cafés ni las palabras.".
  - `CataLive.jsx` (status `abierta` or `terminada`): polls `api.cata(id, v)` with the same `usePolling`; header "<nombre> · N personas"; current line "Café P de N · <ficha>, <nombre en la cata>"; "D de G listos"; one primary button from `nextAction`; guest list with done marks and "Quitar a <nombre>" (confirm); links "Ver código QR" (`/equipo/catas/:id/qr`, full-screen QR, address and code in large type) and "Pantalla de la sala" (link `…/cata/<code>/pantalla#k=<roomKey>` with "Copiar enlace" and a small QR of that link); every revealed coffee rendered with `RevealCard` (`own` undefined). "Terminar la cata" is also available as a secondary action at any time, with confirm "¿Terminar la cata? Los cafés sin revelar se mostrarán sin resultado del grupo.".
  - The dashboard already loads `bundle.js`; `RevealCard` keeps using its own `Illustration` and `coffeeLook`, so one component serves all three places.

- [ ] **Step 5: Run the tests.** `npm test`; `npm run test:e2e -- --project=cata`; then the whole suite `npm run test:e2e` → all pass.

- [ ] **Step 6: Commit.** `git commit -m "Add Catas to the dashboard: set up a tasting, show its QR and run the evening"`

---

### Task 9: The whole evening, end to end, and the docs

**Files:**
- Modify: `app/tests/cata.spec.js`, `deploy/README.md`, `AGENTS.md` (the "Other folders" line for `ecommerce-prototype/`)
- Test: `app/tests/cata.spec.js`

**Interfaces:**
- Consumes: everything above.
- Produces: the spec's required end-to-end test and the deploy note.

- [ ] **Step 1: Write the e2e test** `"one host, two guests, a late guest and the room screen"`:
  1. Host creates and opens a two-coffee cata (API helper). Ana and Beto join on separate contexts; the room page is open.
  2. Record every response body from `/api/cata/` on Ana's page and on the room page (`page.on("response")`).
  3. Host opens 1. Ana picks "chocolate" and "miel", Beto picks "chocolate"; both press "Listo". Room shows "2 de 2 listos".
  4. Before the reveal, assert that no recorded body contains `"identity"`, "Geisha", "el_elegante" or "Jazmín".
  5. Host reveals 1. Ana's and Beto's phones and the room show "chocolate" with 2 and "miel" with 1. Ana's page does not contain Beto's free text; the room page contains neither name.
  6. Carla joins now: she sees the reveal of coffee 1 with "No alcanzaste a probarlo".
  7. Host opens 2: all three phones show "Café 2 de 2"; again no recorded body since step 5 contains "Lote sorpresa" or "perezoso".
  8. Beto's phone goes offline, he picks "panela"; host reveals 2 and finishes; Beto comes back online: his summary shows "panela" with "No alcanzó a entrar en el resultado del grupo", and the group picture for coffee 2 does not list "panela".
  9. Each phone shows "Tu cata"; reload Ana's page: the summary is still there.

- [ ] **Step 2: Run it.** `npm run test:e2e -- --project=cata` → pass. If it fails, the failure is a real defect in an earlier task: fix it there, with a unit or server test that pins it.

- [ ] **Step 3: Check the built guest page.** `npm run build`, then: `grep -rlE "prv_test|prv_prod|STORE_API_KEY" dist/` prints nothing; `ls -la dist/assets | grep -i cata` shows the entry chunk under 60 kB; `grep -c "ilustracion" dist/cata.html` → 0 (illustrations load only at a reveal).

- [ ] **Step 4: Document.** In `deploy/README.md` add a short "Catas" section: the guest address `/cata/<código>`, the room screen link with its key (found in the dashboard, not logged), that data lives in the `cata_*` tables of `store.db` and is covered by the daily backup, that no new variable or nginx change is needed, and that deploying during an event restarts the service for a few seconds (phones recover by polling). In `AGENTS.md`, extend the `ecommerce-prototype/` line to mention the tasting companion (`app/src/cata`, `server/src/cata*.js`).

- [ ] **Step 5: Full verification.** `cd ecommerce-prototype/server && npm test`; `cd ../app && npm test && npm run test:e2e` → all pass.

- [ ] **Step 6: Commit.** `git commit -m "Cover a full tasting end to end and document how it is deployed"`
