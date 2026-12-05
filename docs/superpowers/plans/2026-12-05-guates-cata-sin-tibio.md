# Cata sin tibio Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A cata by moments runs fragancia → aroma → caliente → frío → cierre → resultados; the tibio stage no longer exists.

**Architecture:** The stage list lives in one file, `server/src/cata-stages.js`, which the app copies into `app/generated/cata-stages.js`. Removing `tibio` there shortens the night everywhere; the remaining work is the places that hardcode five moments or six parts (a slice, a CSS grid, copy, tests) and a database migration that folds any stored tibio data into frío so no cata is left on a stage that no longer exists.

**Tech Stack:** Fastify 5 + `node:sqlite` (server), React 18 + Vite (app), `node --test`, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-04-guates-cata-momentos-design.md`, as amended by Task 1 of this plan. The request, verbatim: "quitemos en aroma la fase de tibio. Solo caliente y frio".

All paths below are relative to `ecommerce-prototype/` unless they start with `docs/` or `AGENTS.md`.

## Global Constraints

- Stage order, exact: `["fragancia", "aroma", "caliente", "frio", "cierre", "resultados"]`. Moments (stages that take wheel picks): the first four.
- The phone's progress mark has five parts (fragancia, aroma, caliente, frío, cierre) and reads "N de 5".
- Copy for the stages that stay does not change. Colombian Spanish, tú, sentence case.
- Guates design system: tokens only, no shadows, gradients or emoji.
- Old-format catas (`format: "cafes"`) behave exactly as before.
- No stage count is hardcoded: derive from `STAGES` / `MOMENTS` / `ACCEPTS`.
- Never edit `app/generated/*` by hand; regenerate with `node scripts/cata-wheel.mjs` from `app/`.
- Comment only complex code.
- Commits end with `Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>`.

## Review Focus

1. A cata that is on tibio when the new release starts: it continues on frío and the host's next button is "Empezar el cierre" (it must not offer fragancia again). Pinned in Task 1.
2. A guest who saved words in both tibio and frío for the same coffee: frío keeps the union, each word once. Pinned in Task 1.
3. A phone still running the old bundle that sends tibio picks or a tibio Listo: refused with the same status as any unknown stage, never a 500. Pinned in Task 1.
4. The room screen's recount with four strips: fills the screen with no scroll and no clipped strip at 1920×1080 and 1280×720. Pinned in Task 3.
5. A 320 px wide phone showing the four own cups: no horizontal scroll. Pinned in Task 3.

---

### Task 1: Server stages, migration and the spec amendment

**Files:**
- Modify: `server/src/cata-stages.js`
- Modify: `server/src/db.js` (append one migration to `MIGRATIONS`)
- Modify: `server/test/cata-momentos.test.js`
- Modify: `docs/superpowers/specs/2026-12-04-guates-cata-momentos-design.md`, `AGENTS.md:49`

**Interfaces:**
- Produces: `STAGES` (six entries, order above), `MOMENTS` (four entries), `ACCEPTS` (no `tibio` key), `stageIndex`, `nextStage` unchanged in signature. Task 2 consumes these through the generated copy.

- [ ] **Step 1: Amend the spec and AGENTS.md**

Add this section directly under the spec's title, and remove tibio from the stage lists in the spec body and from `AGENTS.md:49` ("fragancia, aroma, caliente, frío and the cierre"):

```markdown
## Amendment, 2026-12-05: no tibio

The night has four moments, not five: fragancia, aroma, caliente and frío. With the water there are two sips, hot and cold. Everything this document says about "five moments" or "three sips" reads as four and two; the progress mark on the phone has five parts. Stored tibio data from before the change is folded into frío.
```

- [ ] **Step 2: Write the failing tests** in `server/test/cata-momentos.test.js`

Update the file's `STAGES` constant to the six-entry order and drop tibio from every scenario (the late guest in the blind test joins at `caliente`, with late picks in `caliente` and `frio`; the surprise test puts zorrillo in `caliente` and `frio` and expects `"caliente"`). Replace `STAGES.slice(0, 5)` with the explicit four moments. Keep one empty-layer assertion on a moment its test leaves without picks. Add:

```js
test("tibio is no longer a stage", async () => {
  const n = await night();
  const [a] = await guests(n, 1);
  for (const stage of ["fragancia", "aroma", "caliente"]) assert.equal((await n.stage(stage)).statusCode, 200);
  assert.equal((await n.stage("tibio")).statusCode, (await n.stage("nada")).statusCode);
  assert.equal((await n.picks(a, "tibio", 1, [MORA])).statusCode, (await n.picks(a, "nada", 1, [MORA])).statusCode);
  assert.equal((await n.stage("frio")).statusCode, 200);
  assert.equal((await n.stage("cierre")).statusCode, 200);
});

test("stored tibio data is folded into frío when the database opens", async () => {
  // Build a file database with openDb, then by direct SQL: one session by moments on stage 'tibio',
  // guest A with tibio [MORA, FRESA] and frio [MORA, MIEL] for coffee 1, guest B with tibio [ZORRILLO] only,
  // and a cata_stage_done row for A on 'tibio'. Set PRAGMA user_version one lower, close, openDb again.
  assert.equal(session.stage, "frio");
  assert.deepEqual([...wordsOf(A, "frio")].sort(), [FRESA, MIEL, MORA].sort());
  assert.deepEqual(wordsOf(B, "frio"), [ZORRILLO]);
  assert.equal(count("SELECT count(*) n FROM cata_moment_answers WHERE moment = 'tibio'"), 0);
  assert.equal(count("SELECT count(*) n FROM cata_stage_done WHERE stage = 'tibio'"), 0);
  // Opening a third time changes nothing.
});
```

- [ ] **Step 3: Run to verify they fail**

Run (from `server/`): `npm test`
Expected: FAIL in the new and edited tests (tibio still accepted; no migration).

- [ ] **Step 4: Implement**

`server/src/cata-stages.js`: remove `tibio` from `STAGES` and `ACCEPTS`; define `MOMENTS` as `STAGES.filter((s) => ACCEPTS[s] === "picks")`.

`server/src/db.js`: append to `MIGRATIONS`:

```sql
INSERT INTO cata_moment_answers (guest_id, coffee_id, moment, words, updated_at)
  SELECT guest_id, coffee_id, 'frio', words, updated_at FROM cata_moment_answers WHERE moment = 'tibio'
  ON CONFLICT (guest_id, coffee_id, moment) DO UPDATE SET words = (
    SELECT json_group_array(value) FROM (
      SELECT value FROM json_each(cata_moment_answers.words) UNION SELECT value FROM json_each(excluded.words)
    )
  );
DELETE FROM cata_moment_answers WHERE moment = 'tibio';
DELETE FROM cata_stage_done WHERE stage = 'tibio';
UPDATE cata_sessions SET stage = 'frio' WHERE stage = 'tibio';
```

- [ ] **Step 5: Run to verify they pass**

Run (from `server/`): `npm test`
Expected: all pass, 0 failures.

- [ ] **Step 6: Commit**

```bash
git add server/src/cata-stages.js server/src/db.js server/test/cata-momentos.test.js ../docs/superpowers/specs/2026-12-04-guates-cata-momentos-design.md ../AGENTS.md
git commit -m "Take tibio out of the night and fold its stored answers into frío"
```

---

### Task 2: App copy, progress mark and layout

**Files:**
- Regenerate: `app/generated/cata-stages.js` (`node scripts/cata-wheel.mjs` from `app/`)
- Modify: `app/src/cata/stages.js` (drop `tibio` from `STAGE_COPY` and `LISTO`)
- Modify: `app/src/equipo/cata-logic.js:12` (drop "Empezar tibio")
- Modify: `app/src/cata/MomentSheet.jsx:12` (`PARTS`)
- Modify: `app/src/cata/moments.css:207-211` (own cups grid and its comment)
- Test: `app/tests/cata-momentos.test.js`, `app/tests/equipo.test.js`

**Interfaces:**
- Consumes: `STAGES`, `MOMENTS` from Task 1 through `app/generated/cata-stages.js`.
- Produces: `StageMark` renders five parts and "N de 5"; `nextAction` goes from caliente to `{ kind: "etapa", stage: "frio", label: "Empezar frío" }`.

- [ ] **Step 1: Regenerate the stage copy** — run `node scripts/cata-wheel.mjs` from `app/`; `git diff app/generated/cata-stages.js` shows only the tibio removals and the `MOMENTS` line.

- [ ] **Step 2: Write the failing tests**

In `app/tests/equipo.test.js` replace the two tibio assertions with:

```js
assert.deepEqual(nextAction(night("caliente")), { kind: "etapa", stage: "frio", label: "Empezar frío" });
```

In `app/tests/cata-momentos.test.js`: remove tibio from every list and fixture (use `frio` where a later moment is needed, `caliente` where an earlier one is), and add:

```js
test("the night has four moments and five parts", () => {
  assert.deepEqual(MOMENTS, ["fragancia", "aroma", "caliente", "frio"]);
  assert.equal("tibio" in STAGE_COPY, false);
  assert.equal(listoLabel("tibio"), "Listo");
});
```

The existing late-guest test's key list becomes `["fragancia", "aroma", "caliente", "frio"]`.

- [ ] **Step 3: Run to verify they fail**

Run (from `app/`): `npm test`
Expected: FAIL on `STAGE_COPY` and `nextAction` assertions.

- [ ] **Step 4: Implement**

- `stages.js` and `cata-logic.js`: delete the tibio entries.
- `MomentSheet.jsx`: `const PARTS = STAGES.slice(0, -1);` and correct the "six-part" comment.
- `moments.css`: the own-cups grid takes its column count from the number of items instead of a fixed 5 (`grid-auto-flow: column; grid-auto-columns: minmax(0, 1fr);`), and the comment stops saying "five".

- [ ] **Step 5: Run to verify they pass**

Run (from `app/`): `npm test`
Expected: all pass, 0 failures. Then `grep -rni tibio app/src app/generated/cata-stages.js server/src` prints nothing.

- [ ] **Step 6: Commit**

```bash
git add app/generated/cata-stages.js app/src app/tests/cata-momentos.test.js app/tests/equipo.test.js
git commit -m "Show a night of four moments on the phone, the room and the dashboard"
```

---

### Task 3: The night end to end in the browser

**Files:**
- Modify: `app/tests/cata-momentos.spec.js`

**Interfaces:**
- Consumes: the running app from Tasks 1 and 2. No product code changes; if a test exposes a defect, fix it in the file that owns it and say so in the report.

- [ ] **Step 1: Update the spec for four moments**

Remove tibio from every stage list, `STAGE_NAMES`, `MOMENT_NAMES` and the dashboard walk (`["Empezar tibio", "Tibio"]` goes). Every `strips(...)` and `ownCups(...)` count of 5 becomes 4. In the recount test the strips read, in order: Fragancia, Aroma, `"Caliente: afrutado 2, mora"`, `"Frío: otros 1"`; rename it "…shows the four moments and my four cups". Where a test needs a moment nobody answered, leave frío or aroma without picks in that test and assert `"<Nombre>: nadie anotó"` on it. Add:

```js
test("the phone counts five parts", async ({ page, browser }) => {
  // open a cata, join as Ana, host starts fragancia then walks to the cierre
  await expect(Ana.getByText("1 de 5", { exact: true })).toBeVisible(); // fragancia
  await expect(Ana.getByText("4 de 5", { exact: true })).toBeVisible(); // frío
  await expect(Ana.getByText("5 de 5", { exact: true })).toBeVisible(); // cierre
  await expect(Ana.getByText(/tibio/i)).toHaveCount(0);
});

test("four strips fill the room screen without scroll", async ({ page, browser }) => {
  // room at the recount of café 1, at 1920×1080 and again at 1280×720
  await expect(strips(room)).toHaveCount(4);
  expect(await room.evaluate(() => document.documentElement.scrollHeight <= innerHeight && document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  // every strip's bounding box lies inside the viewport
});

test("four own cups fit a 320 px phone", async ({ browser }) => {
  // guest at 320×568 on the recount
  await expect(ownCups(Ana)).toHaveCount(4);
  expect(await Ana.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
```

- [ ] **Step 2: Run the moments suite**

Run (from `app/`): `npx playwright test tests/cata-momentos.spec.js`
Expected: all pass.

- [ ] **Step 3: Run everything**

Run: `npm test` in `server/` and `app/`, then `npm run test:e2e` in `app/`.
Expected: unit suites green. In the browser suites, the only failures allowed are the three flaky tests already recorded in `.superpowers/sdd/2026-12-04-guates-cata-momentos/progress.md`; rerun each failing one alone and report it by name.

- [ ] **Step 4: Commit**

```bash
git add app/tests/cata-momentos.spec.js
git commit -m "Walk the night of four moments end to end"
```
