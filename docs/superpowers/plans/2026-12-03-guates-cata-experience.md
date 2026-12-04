# Guates cata experience Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Turn the working cata companion into a Guates experience: a stepped phone sheet in brand colour, a reveal the host plays in two taps on the room screen, a room that sees itself arrive and get ready, and a shared ending.

**Architecture:** The server gains one coffee state, `recuento`, between `abierto` and `revelado`: answers lock and the group picture leaves the server, the identity does not. The server also picks the surprise words and computes the night's finale, so the rule lives in one place. The app renders the new state statically first, then layers hand-written CSS motion on top, driven by a small beat timer that jumps to the final frame under reduced motion or when a screen did not see the change happen.

**Tech Stack:** Node ≥ 22.13, Fastify 5, `node:sqlite`, `node --test`; React 18.3, Vite 6, Playwright 1.56; Guates design system (`bundle.css`, SVG masters). No new dependency.

**Spec:** `docs/superpowers/specs/2026-12-03-guates-cata-experience-design.md`. Read it before any task; this plan argues from it. It builds on `docs/superpowers/specs/2026-12-03-guates-cata-design.md`.

## Global Constraints

- Work on the existing branch `cata`. Paths are relative to `ecommerce-prototype/` unless they start with `docs/` or `guates-design-system/`.
- No new dependency, no animation library, no sound, no confetti.
- `server/src/db.js` `MIGRATIONS` is append-only. `app/generated/` is never edited by hand.
- Coffee states, exactly: `pendiente` | `abierto` | `recuento` | `revelado`. Session states unchanged.
- Blind rule: no response to a guest or to the room may contain a coffee's identity (name, content key, process, Guates's notes, variant id, category key) while its state is `pendiente`, `abierto` or `recuento` and the session is not `terminada`. `coffeeView()` stays the only place that decides it.
- Privacy rule: the room and other guests only ever get aggregates and words. No guest name on the room screen.
- No guest is scored, ranked or told they were right or wrong, in copy or data. Aggregates about coffees (the average liking, the room's favourite coffee, the word of the night) are intended by the spec.
- A tap is never blocked by an animation. Answers save on every change, as today.
- Motion: position, scale, a small tilt, opacity and clipping of flat colour only; at most about 1 s per movement; nothing loops. With `prefers-reduced-motion: reduce`, every state shows its final frame at once, in CSS and in JavaScript timers.
- Design system (`AGENTS.md`): colours only from tokens, text only on approved pairs (`Guates.textPairs`; where a colour named here is not an approved pair, take the nearest approved one), Roboto Slab titles, Roboto text, Caveat Brush only for short handwritten lines, no shadows, gradients or emoji, visible focus, logo only from the SVG master.
- Copy in Colombian Spanish, *tú*, sentence case. Strings in this plan are exact.
- Staged motion (Tasks 5 to 8) merges only after Task 5's brand-book change is in the artifact and the repo.
- Comments only on complex code. Commit after every task, imperative sentence, ending with the `Co-Authored-By` line the session provides.
- Test commands: `cd server && npm test`; `cd app && npm test`; `cd app && npm run test:e2e -- cata.spec.js`.

## Review Focus

1. **The host taps twice fast, or on a slow network.** A repeated first tap is a no-op; a second tap arriving before the first still ends in `revelado` with both timestamps; neither ever touches the next coffee. (Task 1.)
2. **A phone sleeps through the first tap with unsent edits.** At `recuento` its draft is marked missed or partly counted, exactly as it is at `revelado` today, and is never erased. (Task 3.)
3. **A tiny or silent table.** One or two guests: no surprise beat, single-pick words stay in the bars. Nobody answered: "Nadie alcanzó a anotar este café." and no beat crashes or waits forever. (Tasks 2, 3, 7.)
4. **The room screen is reloaded, or its tab was hidden, while a beat plays.** It shows the state's final frame; no half-played frame stays on screen. (Tasks 5, 7.)
5. **A night with nothing to celebrate.** The host finishes before any reveal, or nobody rated liking, or two coffees tie: the finale omits what it lacks, shows ties together and still reaches the thank-you. (Tasks 2, 8.)

---

## File Structure

Server (`server/`):
- Modify `src/db.js`: one appended migration.
- Modify `src/cata.js`: `recuento` transitions, `coffeeView`, `groupPicture` surprises, `nightFinale`, feeds.
- Modify `src/cata-host-routes.js`: one route.
- Tests: `test/cata-guest.test.js`, `test/cata-room.test.js`, `test/cata-host.test.js`.

App (`app/`):
- Modify `src/equipo/cata-logic.js`, `src/equipo/api.js`, `src/equipo/CataLive.jsx`: the two taps.
- Modify `src/cata/guest-logic.js`, `src/cata/room-logic.js`: new screens and pure helpers.
- Create `src/cata/GroupPicture.jsx`: the group's bars, surprises and averages (moved out of `RevealCard.jsx`).
- Create `src/cata/Count.jsx`: the phone after the first tap.
- Create `src/cata/motion.js`: reduced-motion check and the beat timer.
- Create `src/cata/experience.css`: motion variables, steps, beans, room beats.
- Create `src/cata/sheet-steps.js`: step data and pure step logic. Modify `src/cata/Sheet.jsx`, `src/cata/Scale.jsx`.
- Create `src/cata/Beans.jsx`: a decorative row of beans.
- Create `src/cata/RoomCount.jsx`, `src/cata/RoomReveal.jsx`, `src/cata/RoomFinale.jsx`. Modify `src/cata/Pantalla.jsx`, `src/cata/Guest.jsx`, `src/cata/Join.jsx`, `src/cata/Summary.jsx`, `src/cata/RevealCard.jsx`.
- Tests: `tests/cata.test.js`, `tests/equipo.test.js`, `tests/cata.spec.js`, `tests/cata-helpers.js`.

Design system: `guates-design-system/README.md` (after the live artifact).

---

### Task 1: The `recuento` state on the server

**Files:**
- Modify: `server/src/db.js` (append to `MIGRATIONS`), `server/src/cata.js`, `server/src/cata-host-routes.js`
- Test: `server/test/cata-guest.test.js`, `server/test/cata-room.test.js`

**Interfaces:**
- Produces:
  - Migration: `ALTER TABLE cata_coffees ADD COLUMN counted_at TEXT`.
  - `cata.count(id, position) → detail`; route `POST /api/equipo/catas/:id/cafes/:position/recuento`.
  - `coffeeView(c, opts)`: for `recuento`, `{ position, state, answers, group }` and no `identity`.
  - Host `detail()`: `coffees[].group` present for `recuento` and `revelado`.
  - Room feed: `count: { position, group } | null` (set only while the current coffee is `recuento`); `reveal` unchanged.
  - `currentPosition`: the coffee in `abierto` or `recuento`, else the last `revelado`.

- [ ] **Step 1: Write the failing tests** in `server/test/cata-guest.test.js` (use `opened()`, `join`, `answer`, `state` from `cata-helpers.js`):

  - `"the first tap locks answers and shows the group without the identity"`: guest answers coffee 1 with `{ words: ["miel"], liking: 4 }`; `POST /catas/:id/cafes/1/recuento` → 200; guest state has `current === 1`, `coffees[0].state === "recuento"`, `coffees[0].group.people === 1`, `coffees[0].identity === undefined`; the raw body contains none of `"Geisha"`, `"el_elegante"`, the notes text; a further `answer(token, 1, …)` → 409 with `code === "locked"`.
  - `"taps are idempotent and a direct reveal still works"`: `recuento` twice → 200 both, session `version` bumps once; `revelar` on a `recuento` coffee → `revelado`; on a fresh evening, `revelar` on an `abierto` coffee → `revelado` with `counted_at` and `revealed_at` both set (read the row from `e.db`); `recuento` on a `revelado` coffee → 409 `locked`; `recuento` on a `pendiente` coffee → 409 `not_open`.
  - `"the next coffee waits for the second tap"`: after `recuento` on 1, `POST …/cafes/2/abrir` → 409 `out_of_order`; after `revelar` on 1 it is 200.
  - `"finishing during the pause reveals that coffee and nothing else"`: two coffees, `recuento` on 1, `terminar`; coffee 1 is `revelado` with a `group`; coffee 2 is `pendiente` with no `group`.

  In `server/test/cata-room.test.js`:
  - `"during the pause the room gets the group and still no identity"`: after `recuento`, body has `current.state === "recuento"`, `count.position === 1`, `count.group.people === 1`, `reveal === null`; `assertHides(res.body, ["Geisha", "el_elegante", NAME, TEXT])`. After `revelar`, `count === null` and `reveal.identity.name === "Geisha Feria"`.

- [ ] **Step 2: Run** `cd server && npm test`. Expected: the new tests fail (404 on the new route).

- [ ] **Step 3: Implement.**
  - `count(id, position)`: same transaction shape and guards as `reveal()`; `abierto → recuento` with `counted_at = stamp()`; a coffee already `recuento` returns without bumping; `revelado` throws `locked()`; anything else `notOpen()`.
  - `reveal()`: accept `recuento` or `abierto`; from `abierto` set `counted_at` too.
  - `saveAnswers`: `recuento` throws `locked()`. Change `locked()`'s message to `"Este café ya se cerró."` and update any test asserting the old text.
  - `openCoffee`: blocked when any coffee is `abierto` or `recuento`, or an earlier one is not `revelado`.
  - `finish()`: in the same transaction, `UPDATE cata_coffees SET state = 'revelado', revealed_at = ? WHERE session_id = ? AND state = 'recuento'`.
  - `coffeeView`, `detail`, `roomState`, `currentPosition` as in Interfaces.

- [ ] **Step 4: Run** `cd server && npm test`. Expected: all pass.

- [ ] **Step 5: Commit** `Add the recuento step: answers lock and the group shows before the identity`.

---

### Task 2: Surprise words and the night's finale on the server

**Files:**
- Modify: `server/src/cata.js`
- Test: `server/test/cata-guest.test.js`, `server/test/cata-room.test.js`

**Interfaces:**
- Produces:
  - `groupPicture(rows, words)` adds `surprises: string[]`: when `people >= 3`, the first three words with count exactly 1, in the order of `words`; otherwise `[]`. `picture.words` is unchanged (it still lists every chosen word, surprises included).
  - `export function nightFinale(coffees, words) → { favourite, word, surprises }`, where `coffees` is `[{ position, identity, group }]` for revealed coffees:
    - `favourite: [{ position, identity, liking }]`: every coffee whose `group.liking` equals the highest non-null `group.liking`; `[]` if none.
    - `word: { word, count } | null`: the highest sum of counts across coffees; a tie goes to the earlier word in `words`.
    - `surprises: string[]`: every word found in any coffee's `group.surprises`, once, in the order of `words`.
  - Guest state and room feed carry `finale` (that object) when the session is `terminada`; the key is absent otherwise.

- [ ] **Step 1: Write the failing tests** (pure, in `cata-guest.test.js`, beside the existing `groupPicture` test):

```js
const row = (words, liking = null) => ({ words, sweetness: null, acidity: null, body: null, liking, text: "" });

test("surprises are single picks, only with three people, at most three, in list order", () => {
  const five = [row(["miel", "vino"]), row(["miel", "nueces"]), row(["miel", "flores"]), row(["miel", "panela"]), row(["miel"])];
  assert.deepEqual(groupPicture(five, WORDS).surprises, ["panela", "flores", "nueces"]);
  assert.equal(groupPicture(five, WORDS).words.length, 5);
  assert.deepEqual(groupPicture([row(["miel"]), row(["vino"])], WORDS).surprises, []);
  assert.deepEqual(groupPicture([], WORDS).surprises, []);
});

test("the finale names the favourite, the word of the night and the surprises", () => {
  const g = (liking, counts, surprises = []) => ({ people: 3, liking, words: Object.entries(counts).map(([word, count]) => ({ word, count })), surprises });
  const a = { position: 1, identity: { name: "A" }, group: g(4.2, { miel: 3, vino: 1 }, ["vino"]) };
  const b = { position: 2, identity: { name: "B" }, group: g(4.2, { panela: 3, vino: 2 }, ["flores"]) };
  const c = { position: 3, identity: { name: "C" }, group: g(null, {}) };
  const f = nightFinale([a, b, c], WORDS);
  assert.deepEqual(f.favourite.map((x) => x.position), [1, 2]);
  assert.equal(f.favourite[0].liking, 4.2);
  assert.deepEqual(f.word, { word: "panela", count: 3 });
  assert.deepEqual(f.surprises, ["flores", "vino"]);
  assert.deepEqual(nightFinale([], WORDS), { favourite: [], word: null, surprises: [] });
});
```

  (`WORDS` order is `chocolate, panela, miel, flores, nueces, vino`; `miel` and `panela` both total 3, `vino` totals 3 too, and `panela` comes first in the list.)

  Feed tests: `"a finished cata sends its finale to guests and to the room"` (finish after one reveal → `finale.favourite.length === 1` on both bodies; an open cata's bodies have no `finale` key) and `"a cata finished before any reveal has an empty finale"`.

- [ ] **Step 2: Run** `cd server && npm test`. Expected: fail, `nightFinale` is not exported.

- [ ] **Step 3: Implement** `surprises` in `groupPicture`, `nightFinale`, and attach `finale` in `guestState` and `roomState` when `s.status === "terminada"`, built from the coffees whose state is `revelado`.

- [ ] **Step 4: Run** `cd server && npm test`. Expected: all pass.

- [ ] **Step 5: Commit** `Pick the surprise words and the night's finale on the server`.

---

### Task 3: The two taps and the pause, end to end and static

No motion yet: after this task the evening runs with the new step on every screen.

**Files:**
- Modify: `app/src/equipo/cata-logic.js`, `app/src/equipo/api.js`, `app/src/equipo/CataLive.jsx`, `app/src/cata/guest-logic.js`, `app/src/cata/room-logic.js`, `app/src/cata/Guest.jsx`, `app/src/cata/Pantalla.jsx`, `app/src/cata/RevealCard.jsx`, `app/tests/cata-helpers.js`
- Create: `app/src/cata/GroupPicture.jsx`, `app/src/cata/Count.jsx`
- Test: `app/tests/cata.test.js`, `app/tests/equipo.test.js`, `app/tests/cata.spec.js`

**Interfaces:**
- Consumes: Task 1 and 2 feeds (`state: "recuento"`, `coffees[].group`, `group.surprises`, room `count`).
- Produces:
  - `nextAction(detail)`: an `abierto` coffee → `{ kind: "recuento", position, label: "Mostrar lo que encontró la sala" }`; a `recuento` coffee → `{ kind: "revelar", position, label: "Revelar quién era" }`; the rest unchanged.
  - `confirmStillValid`: a pending `{ kind: "recuento" }` is valid while that coffee is `abierto` (it replaces today's `revelar` confirm).
  - `api.countCoffee(id, position)` → `POST …/cafes/:p/recuento`.
  - `guest-logic.js`: `guestScreen` returns `"count"` for a current coffee in `recuento`; `export const coffeeLocked = (coffee) => coffee.state === "recuento" || coffee.state === "revelado"`; `reconcile` uses `coffeeLocked` where it checks `revelado`; `export function onlyYours(own, group) → string[]`: the guest's counted words (same counted-copy rule as `sharedWith`) that are in `group.surprises`.
  - `room-logic.js`: `roomScreen` returns `"count"` when `state.count`; `export function barsFor(group, limit = 6) → { shown, more }`: `group.words` without `group.surprises`, most chosen first, stable; `more` counts the rest.
  - `<GroupPicture group level size />`: today's `Group` from `RevealCard.jsx`, moved. `size="room"` uses `barsFor`; phone shows every word. Below the bars, when `group.surprises.length > 0`: heading text `Solo una persona encontró…` and the words. `RevealCard` imports it.
  - `<Count position group own />` (phone, `forwardRef` to its `h1`): `h1` `Esto encontró la sala`, hint `Si hay pantalla, mírala.`, `<GroupPicture>`, then the existing "Lo que encontraste tú" block (export `Own` from `RevealCard.jsx`), then for each `onlyYours` word a line `Solo tú encontraste {word}.`, then `En un momento sabremos qué café era.`
  - `tests/cata-helpers.js`: `host(page, id).recuento(position)`.

- [ ] **Step 1: Write the failing unit tests.**
  - `tests/equipo.test.js`: `"the host's next step is the count, then the reveal"` (the three `nextAction` shapes above, and `confirmStillValid({ kind: "recuento", position: 1 }, detail)` true for `abierto`, false for `recuento`).
  - `tests/cata.test.js`:
    - `"guestScreen and roomScreen know the pause"`: `"count"` for both.
    - `"a draft that missed the first tap is flagged at the count, not erased"`: a dirty draft, server coffee `{ state: "recuento", answers: null }` → `reconcile` marks it missed and returns no positions to send; with different server answers it is marked partly and `drafts.get(1)` still holds the guest's latest.
    - `"onlyYours lists the guest's counted words that surprised the room"`: own `["miel", "vino"]`, `group.surprises: ["vino"]` → `["vino"]`; a missed draft → `[]`.
    - `"the room's bars leave the surprises out"`: `barsFor({ words: [{word:"miel",count:3},{word:"vino",count:1},{word:"flores",count:1}], surprises: ["vino"] })` → `shown` is `miel, flores`, `more` 0; with eight non-surprise words and `limit` 6 → `more` 2.

- [ ] **Step 2: Run** `cd app && npm test`. Expected: the new tests fail.

- [ ] **Step 3: Implement** the logic, components and wiring. `CataLive`: the "nobody is ready" confirmation moves to the first tap (`confirmLabel` `Sí, mostrarlo`; message `Nadie ha marcado listo todavía. ¿Mostrar el resultado de todos modos?`); the second tap needs no confirmation; `currentLine` reads `Café N: la sala está viendo el resultado` during `recuento`; coffees in `recuento` are listed with their group. `Guest.jsx` renders `<Count>` for `"count"`. `Pantalla.jsx` renders, for `"count"`, a title `Lo que encontró la sala` with kicker `Café N` and `<GroupPicture size="room" level={1}>`.

- [ ] **Step 4: Add the e2e** in `tests/cata.spec.js`: `"two taps: the room's answers first, then who it was"`. Host opens a cata from the dashboard UI; three phones join and pick words so that one word is chosen once; the host clicks `Mostrar lo que encontró la sala`. Assert: phone shows heading `Esto encontró la sala` and `Solo una persona encontró…`; the phone that picked it shows `Solo tú encontraste`; the room page shows `Lo que encontró la sala`; `blindViolations` (existing helper) finds nothing on phone or room. Host clicks `Revelar quién era`; phone and room show `Geisha Feria`.

- [ ] **Step 5: Run** `cd app && npm test && npm run test:e2e -- cata.spec.js`. Expected: all pass; existing specs that call `h.revelar` directly still pass.

- [ ] **Step 6: Commit** `Run the reveal in two taps on the dashboard, the phones and the room screen`.

---

### Task 4: The stepped phone sheet

Static layout and behaviour; slides and pops arrive with Task 6's motion file but the classes are named here.

**Files:**
- Create: `app/src/cata/sheet-steps.js`, `app/src/cata/experience.css`
- Modify: `app/src/cata/Sheet.jsx`, `app/src/cata/Scale.jsx`, `app/src/cata/main.jsx` (import the css)
- Test: `app/tests/cata.test.js`, `app/tests/cata.spec.js`

**Interfaces:**
- Produces:
  - `sheet-steps.js`:
    ```js
    export const STEPS = [
      { key: "words", ground: "sol-de-sabana", ink: "cafe-de-origen", hand: "primero, la nariz", next: "Ahora, un sorbo" },
      { key: "feel", ground: "verde-moriche", ink: "crema-de-papel", hand: "un sorbo, sin afán", next: "Seguir" },
      { key: "liking", ground: "cereza-profunda", ink: "crema-de-papel", hand: "y ahora, la verdad", next: "Listo" },
    ];
    export const DONE = { ground: "cafe-de-origen", ink: "crema-de-papel", accent: "luz-de-manana", hand: "suelta el teléfono y disfruta el café" };
    export const firstStep = (answers) => (answers.done ? "done" : 0);
    ```
  - `<Sheet>` keeps its props (`position, total, words, answers, status, message, onChange`) and its `forwardRef` to the visible heading.
  - `<Scale>` keeps its props and roles; it gains `className="cata-scale--beans"` styling where each radio draws `guates-design-system/assets/Ornaments/grano-tostion.svg` as a CSS mask in `currentColor`, faint off and solid on.

- [ ] **Step 1: Write the failing tests.**
  - Unit: `"a guest who is done comes back to the done screen"`: `firstStep({ ...EMPTY, done: true }) === "done"`, `firstStep(EMPTY) === 0`. `"step colours are approved pairs"`: every `STEPS[i].ink` and `DONE.ink`/`DONE.accent` is in `Guates.textPairs[ground]` (same loading as the existing `"coffee colours are approved pairs"` test); fix the constants if the test says otherwise.
  - e2e `"a guest walks the three steps and can change their answers"`: on an open coffee the phone shows `¿A qué te huele y a qué te sabe?` and not `¿Cómo lo sientes?`; pick a chip; `Ahora, un sorbo` → `¿Cómo lo sientes?`; set `Dulzor` to 4 by keyboard arrows; `Seguir` → `¿Qué tanto te gustó?` and the `Tus palabras (opcional)` field; `Listo` → heading `Listo.` and the hand line; the host detail shows 1 ready; `Cambiar mis respuestas` → step 1 with the chip still pressed; reload → `Listo.` again. Also `Atrás` on step 2 returns to step 1.
  - e2e `"twenty-four long words still leave the action reachable"`: a cata whose list is 24 words of 24 characters, viewport 320×568: the `Ahora, un sorbo` button is in the viewport or reachable by scrolling and is clickable.

- [ ] **Step 2: Run** `cd app && npm test`. Expected: fail, `sheet-steps.js` missing.

- [ ] **Step 3: Implement.**
  - One step visible at a time; each a full-height block in its ground and ink with: `Café {position} de {total}` and a three-part progress mark; the hand line (Caveat Brush); the question as the step's heading (the `ref` follows the current step, and focus moves to it on each step change); content; the action pinned at the bottom; `Atrás` (secondary) on steps 2 and 3.
  - Step content and copy are today's (`Sheet.jsx` question texts, hints, scale labels, `Tus palabras (opcional)`, placeholder `Me recordó a…`), split as the spec's table says.
  - Step 3's action is `Listo`: disabled until `hasContent(answers)`, calls `onChange({ done: true })`, shows the done screen.
  - Done screen: the `cafetera` illustration in `DONE.accent`, heading `Listo.`, the hand line, the line `Puedes cambiar tus respuestas hasta que mostremos el resultado.`, and a secondary button `Cambiar mis respuestas` that returns to step 1 (answers stay; `done` stays true).
  - Initial step is `firstStep(answers)`.
  - The save status line stays visible in small type on every step.
  - Step blocks bleed to the screen edges (override `.cata-main` padding for the sheet); text keeps gutters of at least `--space-4`.
  - Update the existing specs that fill the old single-page sheet: add a helper in `tests/cata-helpers.js`, `fillSheet(page, { words, liking })`, that walks the steps, and use it there.

- [ ] **Step 4: Run** `cd app && npm test && npm run test:e2e -- cata.spec.js`. Expected: all pass.

- [ ] **Step 5: Commit** `Turn the tasting sheet into three steps in brand colour with beans as the scale`.

---

### Task 5: The motion rule, the motion variables and the beat timer

**Files:**
- Live artifact: https://claude.ai/artifact/8REPfDhw3MjLMWvVbhDrdZ (README part), then `guates-design-system/README.md`
- Create: `app/src/cata/motion.js`
- Modify: `app/src/cata/experience.css`
- Test: `app/tests/cata.test.js`

**Interfaces:**
- Produces:
  - `motion.js`:
    - `export const reducedMotion = (win = globalThis.window) => Boolean(win?.matchMedia?.("(prefers-reduced-motion: reduce)").matches)`
    - `export function runBeats({ count, gap, play, reduced, onBeat, setTimer = setTimeout, clearTimer = clearTimeout }) → stop()`: when `play && !reduced`, calls `onBeat(1)` at once and `onBeat(n)` every `gap` ms up to `count`; otherwise calls `onBeat(count)` once, synchronously. `stop()` cancels what is pending.
    - `export function useBeats(count, { play, gap }) → number`: React hook over `runBeats`; returns the beats reached; restarts when `count` or `play` change; stops on unmount.
  - `experience.css` custom properties on `.cata-main`: `--cata-quick: 120ms; --cata-step: 400ms; --cata-stage: 900ms; --cata-ease: cubic-bezier(0.22, 1, 0.36, 1); --cata-pop: cubic-bezier(0.3, 1.5, 0.5, 1);`

- [ ] **Step 1: Draft the brand-book wording and show it to Juan before publishing.** Proposed replacement for the line "Motion is small and quick (colour changes around 120 ms); respect reduced-motion settings.":

  > Motion in controls is small and quick (colour changes around 120 ms). Staged moments, such as a step change, an arrival or a reveal, may take up to about a second per movement, one thing moving at a time, using only position, scale, a small tilt, opacity and clipping of flat colour. Nothing loops. With reduced-motion settings every state appears in its final frame.

  After Juan agrees, change the artifact (`read_artifact`, then `edit_version`), then make the same edit in `guates-design-system/README.md`. Do not edit the README first.

- [ ] **Step 2: Write the failing tests:**

```js
test("beats play in order, and jump to the end when they should not play", () => {
  const timers = [];
  const seen = [];
  const setTimer = (fn, ms) => (timers.push({ fn, ms }), timers.length);
  runBeats({ count: 3, gap: 500, play: true, reduced: false, onBeat: (n) => seen.push(n), setTimer, clearTimer: () => {} });
  assert.deepEqual(seen, [1]);
  timers.shift().fn();
  timers.shift().fn();
  assert.deepEqual(seen, [1, 2, 3]);
  assert.equal(timers.length, 0);

  for (const opts of [{ play: false, reduced: false }, { play: true, reduced: true }]) {
    const jumped = [];
    runBeats({ count: 3, gap: 500, ...opts, onBeat: (n) => jumped.push(n), setTimer: () => assert.fail("no timer"), clearTimer: () => {} });
    assert.deepEqual(jumped, [3]);
  }
});

test("stopping cancels the beats still to come", () => {
  const cleared = [];
  const stop = runBeats({ count: 3, gap: 500, play: true, reduced: false, onBeat: () => {}, setTimer: () => 7, clearTimer: (id) => cleared.push(id) });
  stop();
  assert.deepEqual(cleared, [7]);
});
```

- [ ] **Step 3: Run** `cd app && npm test`. Expected: fail, `motion.js` missing.
- [ ] **Step 4: Implement** `motion.js` and add the variables to `experience.css`.
- [ ] **Step 5: Run** `cd app && npm test`. Expected: pass.
- [ ] **Step 6: Commit** `Allow staged motion in the brand book and add the cata's beat timer`.

---

### Task 6: Motion and brand dress on the phone

**Files:**
- Modify: `app/src/cata/experience.css`, `app/src/cata/Sheet.jsx`, `app/src/cata/Join.jsx`, `app/src/cata/Guest.jsx`, `app/src/cata/Count.jsx`, `app/src/cata/RevealCard.jsx`, `app/src/cata/reveal.css`
- Test: `app/tests/cata.spec.js`

**Interfaces:**
- Consumes: `useBeats`, the `--cata-*` variables, `STEPS`.

- [ ] **Step 1: Write the failing e2e** `"with reduced motion every phone screen is complete at once"` (the suite already emulates reduced motion): right after each of step change, done screen, first tap and second tap, the screen's last element (`Cambiar mis respuestas`; `En un momento sabremos qué café era.`; the reveal's `Lo que encontraste tú`) is visible within 300 ms, and `getAnimations()` on the page returns no running animation longer than 1 ms. And `"join and waiting carry the brand"`: the join and waiting screens each contain one `.cata-illustration` and the logo (`role="img"`, name `Guates`).

- [ ] **Step 2: Run** the spec. Expected: the brand test fails.

- [ ] **Step 3: Implement.**
  - Sheet: steps slide horizontally over `--cata-step` with `--cata-ease` (forward from the right, back from the left); a chip that becomes pressed pops (scale to about 1.08 and back, `--cata-pop`, under 300 ms); a bean that turns on tilts and grows slightly; on the done screen the illustration, `Listo.` and the hand line arrive one after another (`useBeats(3, { play: true, gap: 250 })`).
  - Join and waiting: a `sol-de-sabana` block with the alternativo logo (the loader in `Pantalla.jsx`, moved to a shared `Logo.jsx`), the `granos` illustration, and a hand line: join `¿listo para catar?`, waiting `ya casi, ve oliendo`. No behaviour change.
  - Count: the three parts (picture, own answers, closing line) fade up in turn, `gap` 300 ms.
  - RevealCard (phone size): the band's colour wipes in with a clip from the top over `--cata-stage`, then the illustration scales in, then name and personality.
  - Every entrance uses CSS animations or transitions that the existing reduced-motion block in `cata.css` neutralises; nothing hides content behind a JavaScript timer without `useBeats`.

- [ ] **Step 4: Run** `cd app && npm test && npm run test:e2e -- cata.spec.js`. Expected: all pass.

- [ ] **Step 5: Commit** `Give the phone its motion and dress the join and waiting screens`.

---

### Task 7: The room screen in beats

**Files:**
- Create: `app/src/cata/Beans.jsx`, `app/src/cata/RoomCount.jsx`, `app/src/cata/RoomReveal.jsx`
- Modify: `app/src/cata/room-logic.js`, `app/src/cata/Pantalla.jsx`, `app/src/cata/experience.css`
- Test: `app/tests/cata.test.js`, `app/tests/cata.spec.js`

**Interfaces:**
- Consumes: `useBeats`, `barsFor`, `coffeeLook`, `Illustration`, room feed (`guests`, `current.done`, `count`, `reveal`).
- Produces in `room-logic.js`:
  - `export const roomKeyOf = (state) => `${roomScreen(state)}:${state.count?.position ?? state.reveal?.position ?? state.current?.position ?? ""}``
  - `export const sawTheChange = (previousKey, key) => previousKey != null && previousKey !== key` (the first state a screen ever loads has `previousKey == null`).
  - `export const beansFor = (average) => Math.round(average)`
  - `export function echoedInNotes(word, notes) → boolean`: case- and accent-insensitive substring match (`normalize("NFD")`, strip `\p{M}`, lower case); false for empty notes.
- Produces components:
  - `<Beans total filled />`: `total` bean ornaments, the first `filled` solid, the rest faint; decorative (`aria-hidden`), wraps.
  - `<RoomCount position group play />`, `<RoomReveal position identity group play />`.

- [ ] **Step 1: Write the failing unit tests:**
  - `"a screen only plays what it saw happen"`: `sawTheChange(null, "count:1")` false; `sawTheChange("tasting:1", "count:1")` true; same key false. `roomKeyOf` for a tasting, a count and a reveal state.
  - `"averages round to whole beans"`: `beansFor(3.5) === 4`, `beansFor(2.4) === 2`.
  - `"a room word is echoed in Guates's notes whatever the accents or case"`: `echoedInNotes("jazmin", "Jazmín y durazno en almíbar")` true; `echoedInNotes("miel", "Jazmín y durazno")` false; `echoedInNotes("miel", null)` false.

- [ ] **Step 2: Run** `cd app && npm test`. Expected: fail.

- [ ] **Step 3: Implement.**
  - `Pantalla.jsx` keeps the previous `roomKeyOf` in a ref and passes `play={sawTheChange(prev, key)}` to the count, reveal and (Task 8) finale views.
  - Waiting: under the count line, `<Beans total={guests} filled={guests} />`; a new bean drops in (translate and fade, `--cata-step`) when the number rises.
  - Tasting: `<Beans total={guests} filled={current.done} />` under the `N de M listos` line.
  - `RoomCount`, beats via `useBeats(n, { play, gap: 650 })`: one beat per bar in `barsFor(group).shown` **reversed** (least chosen first; a bar appears and its fill grows over `--cata-stage`; the most chosen bar's fill is `naranja-tostion`), then one beat for the surprise card (`sol-de-sabana` ground, slight tilt, `Solo una persona encontró…` and the words in Caveat Brush; no beat when `group.surprises` is empty), then one beat for the feel block: rows `Dulzor`, `Acidez`, `Cuerpo`, `Gustó`, each `<Beans total={5} filled={beansFor(avg)} />` with the one-decimal number (`decimal()`), rows without an average left out. Title `Lo que encontró la sala`, kicker `Café {position}`. With `group.people === 0`: only `Nadie alcanzó a anotar este café.`
  - `RoomReveal`, `useBeats(4, { play, gap: 700 })`: (1) the coffee's tone floods from the centre with `clip-path: circle()` over `--cata-stage`; (2) the illustration scales in; (3) kicker `Café {position} era…`, name, personality, `variant · process` (today's `detail` line); (4) when `identity.guatesNotes`: `Lo que encuentra Guates` with the notes, and `Y la sala dijo` with `barsFor(group, 4).shown` as pills, a pill highlighted when `echoedInNotes(word, identity.guatesNotes)`. Without notes, beat 4 shows only `Y la sala dijo` and the pills, none highlighted. A neutral coffee floods with its neutral ground.
  - Both fit one 16:9 screen without scrolling; keep the existing spec `"a full reveal fits the room screen without scrolling"` green, extending it to the count state.
  - `RevealCard`'s `size="room"` branch is no longer used by `Pantalla`; remove it only if `CataLive` does not use it (it does not pass `size`).

- [ ] **Step 4: Add the e2e** `"a reloaded room screen shows the finished picture"`: with motion **not** reduced for this test, after the first tap reload the room page: every bar, the surprise card and the feel rows are visible within 500 ms. Same after the second tap for the name and the notes. And extend the two-tap spec: with nobody answering, the first tap shows `Nadie alcanzó a anotar este café.`

- [ ] **Step 5: Run** `cd app && npm test && npm run test:e2e -- cata.spec.js`. Expected: all pass.

- [ ] **Step 6: Commit** `Play the reveal in beats on the room screen and show the room filling up`.

---

### Task 8: The end of the night

**Files:**
- Create: `app/src/cata/RoomFinale.jsx`
- Modify: `app/src/cata/Pantalla.jsx`, `app/src/cata/Summary.jsx`, `app/src/cata/Guest.jsx`, `app/src/cata/experience.css`
- Test: `app/tests/cata.test.js`, `app/tests/cata.spec.js`

**Interfaces:**
- Consumes: `finale` from Task 2 on both feeds; `useBeats`; `coffeeLook`.
- Produces:
  - `room-logic.js`: `export function finaleParts(finale) → string[]`: of `"favourite"`, `"word"`, `"surprises"`, those with data, in that order, always followed by `"thanks"`; `["thanks"]` for a missing finale.
  - `<RoomFinale finale play />`; `<Summary>` gains a `finale` prop.

- [ ] **Step 1: Write the failing tests.**
  - Unit `"the finale skips what the night did not have"`: full finale → four parts; `{ favourite: [], word: null, surprises: [] }` → `["thanks"]`; `undefined` → `["thanks"]`.
  - e2e `"the night ends with what the room did together"`: two coffees revealed with likings that make coffee 1 the favourite; `Terminar la cata`; the room shows `El favorito de la sala` with `Geisha Feria`, `La palabra de la noche`, then `Gracias por catar con Guates`; the phone summary shows `El favorito de la sala` above `Tu cata`'s coffees. And `"a cata finished before any reveal goes straight to the thanks"`.

- [ ] **Step 2: Run.** Expected: fail.

- [ ] **Step 3: Implement.**
  - `RoomFinale`: `useBeats(parts.length, { play, gap: 4000 })`, one part on screen at a time, the last one (`thanks`, today's over screen) stays. `favourite`: heading `El favorito de la sala`; each tied coffee in its tone with its illustration and name, side by side; a neutral coffee uses its neutral look. `word`: heading `La palabra de la noche`, the word in Caveat Brush. `surprises`: heading `Las sorpresas`, the words as tilted `sol-de-sabana` cards. When `play` is false the screen shows `thanks` only.
  - `Summary`: a short header before the coffees with the same parts as plain lines (`El favorito de la sala: {names joined with " y "}`, `La palabra de la noche: {word}`, `Las sorpresas: {words}`), each omitted when empty.

- [ ] **Step 4: Run** `cd server && npm test`, `cd app && npm test && npm run test:e2e -- cata.spec.js`. Expected: all pass.

- [ ] **Step 5: Bring the first design's description of the evening in line**: in `docs/superpowers/specs/2026-12-03-guates-cata-design.md`, add one line under its status pointing to the experience design as the current description of the sheet, the reveal and the ending.

- [ ] **Step 6: Commit** `Close the night on the room screen with what the room did together`.
