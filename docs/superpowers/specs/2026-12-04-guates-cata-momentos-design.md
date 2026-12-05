# Guates cata, by moments: design

## Amendment, 2026-12-05: no tibio

The night has four moments, not five: fragancia, aroma, caliente and frío. With the water there are two sips, hot and cold. Everything this document says about "five moments" or "three sips" reads as four and two; the progress mark on the phone has five parts. Stored tibio data from before the change is folded into frío.

Date: 2026-12-04. Status: approved by Juan. Builds on `2026-12-03-guates-cata-design.md`, `2026-12-03-guates-cata-experience-design.md` and `2026-12-03-guates-cata-flavour-wheel-design.md`; where this document differs from them, this one wins for catas that run by moments.

## Intent

Jefferson, who hosts the catas, tried the companion and said it does not follow how a cata really runs. Today the room tastes one coffee from start to finish, sees its result, and only then moves to the next. In a real cata every coffee is on the table at once and the room goes through the same moments together:

1. **Fragancia:** the ground coffee, dry. Guests note what each coffee smells of.
2. **Aroma:** water goes in, the coffee sits for four minutes, the crust (the layer of coffee floating on top) is broken, and guests note what each coffee smells of now.
3. **Caliente, frío:** guests taste every coffee three times as it cools and note what they find each time.

In his words: "en la cata se prueban todos los cafés al tiempo", "que sea como un wizard que uno pueda pasar de un café a otro", "respetando las fases", "el admin que decida cuando puede iniciar cada fase", "que pueda iniciar la fase de todos los cafés, es grupal". At the end "se revisa cuántos coincidieron, cuántos no, en cada una de las etapas", with "una calificación de qué tanto le gusta ese café, para saber entre los participantes cuál fue el preferido".

So the evening turns ninety degrees: the host moves the room through moments, not through coffees, and the coffees are revealed together at the end.

## Goals

- The host starts each moment for all the coffees with one tap, and decides when the room moves on.
- Within a moment a guest moves between the coffees freely, one tap to switch, with the flavour wheel always at hand.
- At the end, each coffee's result shows what the room found at each of the five moments, then who the coffee was.
- The room still learns which coffee it liked most.
- Still easy for a beginner with a cup in one hand: nothing required, nothing scored, nobody singled out.

## Non-goals

- A countdown for the four minutes. Jefferson keeps his own time (decided with Juan).
- Showing any result between moments. Results come only at the end (decided with Juan).
- Dulzor, acidez and cuerpo at each temperature. They are answered once per coffee (decided with Juan).
- A professional cupping form or scores.
- Going back to a moment that has closed, or guests moving through moments at their own pace.
- A choice of format per cata, or converting catas that already exist.
- Changes to joining, the QR, the set-up of a cata, the wheel itself or its family sheet.

## Anti-goals (failure even if it works)

- Anything about a coffee's identity reaching a phone or the room screen before the host reveals it. All night a coffee is only "Café 2".
- Anything about what the room found reaching a phone or the room screen before the host shows that coffee's result.
- A guest losing what they tapped because the host moved on or the signal dropped.
- A guest who skipped a coffee or a moment being blocked, told off or made visible.
- A cata that already exists breaking, or its guests' summaries changing.
- The phone getting harder to use than today for one coffee: more taps to reach a word, a screen that jumps, a wheel that hides.

## What exists today

- **Server** (`ecommerce-prototype/server/src/cata.js`): a session is `borrador`, `abierta` or `terminada`. Each coffee has a `state`: `pendiente`, `abierto`, `recuento` (answers locked, the group picture is out, the identity is not) or `revelado`. The host opens one coffee at a time (`openCoffee`), then `count`, then `reveal`; the next coffee needs the previous one revealed. `saveAnswers` takes one row per guest and coffee (`cata_answers`: words, sweetness, acidity, body, liking, text, done) and only while that coffee is `abierto`. `coffeeView()` is the one place the blind rule is enforced. `groupPicture()` and `cata-wheel-counts.js` build the picture of a coffee (families with their counts and top words, the words, the surprises, the averages); `nightFinale()` builds the end of the night (favourite coffee by average liking, the night's family and word, the surprises).
- **Vocabulary:** new catas use the flavour wheel (`vocabulary = 'rueda'`, ids such as `afrutado/bayas/mora`, up to 40 picks). Older ones keep a flat word list.
- **Phone** (`app/src/cata/`): `Guest.jsx` picks a screen with `guestScreen()` (`join`, `waiting`, `sheet`, `count`, `reveal`, `summary`…). `Sheet.jsx` walks one coffee through three steps: the wheel (`WheelStep.jsx`, with `FamilySheet.jsx` and the cup, `Cup.jsx`), the three scales, then liking and free text, and ends on a "Listo" screen. Taps are kept in `drafts.js` per coffee and sent by `save-queue.js`; `reconcile()` marks a draft as counted or missed once its coffee locks.
- **Room screen** (`Pantalla.jsx`, `RoomCount.jsx`, `RoomReveal.jsx`, `RoomFinale.jsx`): waiting with the QR, tasting with "10 de 12 listos" and a row of beans, the recount in beats (family bars, the surprise, how it felt), the identity reveal, the finale.
- **Host** (`app/src/equipo/CataLive.jsx`): one primary button that follows the evening, the guest list with who is done, and the routes in `cata-host-routes.js`.
- Everything stays in step by polling a small versioned state (`poller.js`).

## Approaches

1. **A stage on the session, and one answer per guest, coffee and moment (chosen by Juan).** The session records which moment the evening is in and the host's button moves it forward. A new table holds the wheel picks per guest, coffee and moment. The scales, liking and free text stay in today's answer row, filled in at the closing step. At the results each coffee goes through today's `recuento` and `revelado`. Trade-off: a new table and a second kind of save on the phone.
2. **The five moments packed inside today's answer row.** No new table, but every save rewrites all five moments, so the server must protect the locked ones on each write, "listo" per moment has nowhere to live, and counting means unpacking every row.
3. **Each coffee-in-a-moment as its own "coffee" in today's machine.** Reuses open and lock, but the reveal, the summary and the blind rule all assume one row is one coffee.

## Decisions

Items marked *(my call)* were decided by Claude while writing and are for Juan to correct. The rest Juan decided in conversation.

### 1. The evening

The session gains a **stage**. In order:

| Stage | Host's button to enter it | What guests do |
|-------|---------------------------|----------------|
| (open, no stage yet) | Abrir la cata | join and wait, as today |
| `fragancia` | Empezar fragancia | wheel, every coffee |
| `aroma` | Empezar aroma | wheel, every coffee |
| `caliente` | Empezar caliente | wheel, every coffee |
| `frio` | Empezar frío | wheel, every coffee |
| `cierre` | Empezar el cierre | scales, liking and free text, every coffee |
| `resultados` | Mostrar resultados | wait; the host shows the coffees one by one |
| (finished) | Terminar la cata | summary |

- The first five stages are **the moments**. The stage names in Spanish are *(my call)*.
- **The cierre is a stage of its own that the host starts**, after frío. Juan accepted this as proposed; Jefferson has not seen it. Plan for it as written. The ordered list of stages, and what each one accepts as a save, live in one place on the server so that folding the cierre into frío later is a small change there *(my call)*.
- **Entering a stage locks the one before it** for everyone. The host cannot go back *(my call)*.
- Stages go strictly in order; none can be skipped *(my call)*. A host who wants to skip one starts it and moves on.
- In `resultados` the coffees are shown in order with today's two taps each: **Mostrar lo que encontró la sala** (the coffee goes to `recuento`), then **Revelar quién era** (`revelado`). The next coffee needs the previous one revealed, as today. Before `resultados` every coffee stays `pendiente`; the `abierto` state is not used by a cata that runs by moments *(my call)*.
- **Terminar la cata** is allowed at any point with a confirmation, as today, and keeps today's rule: a coffee whose result was never shown appears in summaries with its identity and no group picture. Because that now loses the whole night's results if tapped early, the confirmation says how many coffees have not been shown *(my call)*.
- Entering the next stage while nobody has pressed *Listo* asks to confirm, as *Revelar* does today.
- There is no timer anywhere. *Empezar aroma* opens the aroma sheet at once.
- **Late arrivals** land on the current stage. Closed moments stay empty for them and they are not counted in those moments.
- Removing a guest removes their answers in every moment.

### 2. What a guest records

- **Per coffee and moment:** wheel picks only, by the same rules as today (any depth, up to 40, a tap toggles one entry).
- **Per coffee, at the cierre:** dulzor, acidez, cuerpo (1 to 5), liking (1 to 5) and the free text (280 characters, private to the guest), exactly as today.
- **Listo is per guest and stage, not per coffee** *(my call)*. It tells the host "I'm done with fragancia". It is enabled once the guest has noted anything for any coffee in that stage. The guest can keep editing until the stage is locked.
- Nothing is required. A coffee or a whole moment left empty is fine.
- The server accepts a save only for the stage the session is in. A save for a closed stage is refused with today's `locked` error; a save for a stage not yet reached, with `not_open`.

### 3. The phone during a moment

Decided with Juan from two mockups: **A, un café a la vez**.

```
▬ ▭ ▭ ▭ ▭ ▭
Fragancia · en seco                    1 de 6
[ (taza) Café 1 ] [ (taza) Café 2 ] [ Café 3 ] [ Café 4 ]
primero, la nariz
¿A qué huele el café 2?
Abre la familia que más se le parezca y toca
todo lo que encuentres.
[ Afrutado 2 ] [ Floral ] [ Dulce 1 ] … (las nueve familias)

(taza)  Tu taza del café 2
        (mora ×) (fresa ×) (miel ×)
[ ← Café 1 ]                      [ Café 3 → ]
```

- **Stage mark:** a six-part progress mark and the stage's name with a short gloss ("en seco") at the top *(my call: six parts, the cierre included)*.
- **Coffee tabs:** one per coffee, each showing that coffee's small cup for this moment (empty until something is picked), so the row shows which coffees are still untouched. One tap switches coffee. The guest can go to any coffee in any order and come back. With more coffees than fit, the row scrolls sideways and keeps the current tab in view *(my call)*.
- **The body is today's wheel step** for the chosen coffee: the nine family tiles, the family sheet, *tu taza* and its pills, unchanged. Its ground stays `crema-de-papel` for every moment, so the colours of the wheel read *(my call)*.
- **Bottom buttons:** previous coffee and next coffee. On the last coffee the primary button is **Listo con la fragancia** (with the stage's name). After it, today's "Listo." screen with "Cambiar mis respuestas", until the host starts the next stage; then the phone moves on by itself, landing on Café 1.
- **A guest who is reading a family sheet when the stage changes** sees the sheet close and the new stage arrive, with a one-line notice naming the new stage *(my call)*.
- **Copy per moment** (draft, in the Guates voice, for Jefferson to edit):

| Stage | Name and gloss | Handwritten line | Question | 
|-------|----------------|------------------|----------|
| fragancia | Fragancia · en seco | primero, la nariz | ¿A qué huele el café 2? |
| aroma | Aroma · con el agua | rompe la costra y acércate | ¿A qué huele ahora el café 2? |
| caliente | Caliente · primer sorbo | un sorbo, con cuidado | ¿A qué sabe el café 2? |
| frío | Frío | el último sorbo | Ya frío, ¿a qué sabe el café 2? |

  "Costra" is explained the first time it appears, on the aroma screen: "la costra es la capa de café que queda flotando".
- **Accessibility:** the tabs are a tab list with arrow keys; focus goes to the question when the coffee or the stage changes; the stage change is announced. Everything in the wheel design's accessibility rules still holds.

### 4. The phone at the cierre

*(My calls.)*

- The same coffee tabs. Each tab's cup shows everything the guest picked for that coffee across the five moments, to help them remember which coffee was which.
- For each coffee, today's two steps in order: "¿Cómo lo sientes?" (the three scales) and "¿Qué tanto te gustó?" (liking and "tus palabras"), with their grounds, lines and bean scales as today. After the second step the button goes to the next coffee; on the last coffee it is **Listo**.

### 5. Saving and bad signal

- Local first, as today: every tap is written to the phone at once and sent after. The save status line stays.
- When a stage locks, what the phone had not managed to send for it is kept on the phone, shown in the guest's own summary, and marked with today's notes ("No alcanzó a entrar en el resultado del grupo" and "Tus últimos cambios no alcanzaron…"), now per coffee and moment.
- A second phone for the same guest picks up what the server has for the current stage, as today.

### 6. How a coffee's result is built

*(My calls, on top of the wheel design's counting rules, which stay as they are.)*

A coffee's picture has two layers:

- **The coffee as a whole.** For each guest, the union of their picks for that coffee across the five moments, each entry once. Today's counting runs on those unions and gives today's fields: families with counts and top words, word counts, surprises. So "Y la sala dijo", the phone's "solo tú", the shared-word marks and the night's family keep working without new rules, and a guest who said "mora" in three moments counts once.
- **Per moment.** For each of the five moments: how many guests noted anything for this coffee in that moment, and the families they found, each with its count (a guest once per family) and its most picked word in that moment, ranked by count, ties in the wheel's order.
- **People** for the coffee is every guest who saved anything for it, in any moment or at the cierre.
- **Surprises** come from the whole-coffee layer, so "solo una persona encontró zorrillo" stays true across the night. Each carries the first moment in which that guest picked it, to show "zorrillo, en frío".
- **Averages** of dulzor, acidez, cuerpo and liking come from the cierre rows, as today.
- The finale is unchanged: the favourite is the revealed coffee with the highest average liking (ties shown together), then the night's family and word, then the surprises. This is Jefferson's "cuál fue el preferido".

### 7. The room screen

- **During a stage:** the stage's name and gloss, "Café 1 a 4" in place of today's "Café 2 de 4", the row of beans filling as guests press *Listo*, and "9 de 12 listos". The small QR stays for late arrivals. Nothing about what anyone found.
- **In `resultados`, before the first coffee is shown:** a holding screen, "Ya vienen los resultados" *(my call)*.
- **The recount of a coffee.** Decided with Juan from two mockups: **A, el viaje del café**.

```
Café 2: lo que encontró la sala                     12 personas
Fragancia   [ Dulce 7 · miel      | Nueces y cacao 5 · chocolate | Floral 3 ]
Aroma       [ Afrutado 6 · fresa  | Dulce 6 · caramelizado | Floral 4 · rosa ]
Caliente    [ Afrutado 8 · mora        | Dulce 5 · miel | Tostado 2 ]
Tibio       [ Afrutado 9 · mora           | Ácido 4 | Dulce 3 ]
Frío        [ Afrutado 7 · naranja  | Ácido y fermentado 6 · avinado | Otros 1 ]
solo una persona encontró: zorrillo, en frío   Dulzor 3,8 · Acidez 3,1 · Cuerpo 2,4
```

  - One row per moment, top to bottom from fragancia to frío. Each row is a strip split into that moment's families, each segment as wide as its share of the row's counts, filled with the family's wheel colour, with the family's name, its count and its most picked word.
  - Up to four families per row; the rest are left out of the strip *(my call)*. A segment too narrow for its text drops the word first, then shortens to the count *(my call)*. A moment in which nobody noted this coffee shows an empty strip with "nadie anotó".
  - A word that is one of the coffee's surprises is not shown as a segment's word, so the surprise beat still has something to reveal (same rule as today's bars).
  - **Beats:** the rows arrive one at a time from fragancia to frío, then the surprise card, then how it felt, as today's three beats *(my call)*. A screen that loads mid-state shows the final frame, and reduced motion shows it at once, as today.
- **The identity reveal and the finale** are today's, fed by the whole-coffee layer.
- Text on a wheel colour follows the wheel design's black-or-white rule, and every fill keeps its dark border.

### 8. The phone at the results and in the summary

- **Recount:** today's cue ("Esto encontró la sala. Si hay pantalla, mírala."), then the five strips stacked for a narrow screen, the surprises and how it felt. Then "Lo que encontraste tú": five small cups in a row, one per moment, each labelled, with that moment's words as coloured pills under it *(my call)*; then the guest's scales, liking and free text.
- **Reveal:** today's card, with the same two blocks.
- **Before a coffee is shown** the guest sees a waiting screen; between coffees, the last one shown, as today.
- **Summary:** each coffee in order with its identity, the five strips and the guest's five cups.

### 9. The host's live view

- One primary button that follows the table in section 1. Above it, the stage in progress and "9 de 12 listos"; the guest list shows who is done with the current stage.
- In `resultados`, today's two buttons per coffee, in order.
- The host's view never needed blinding and still shows which coffee is which.

### 10. Which catas run this way

- Every cata created after this ships, including one duplicated from an older cata *(my call)*. They always use the wheel.
- Catas that already exist, in any status, keep today's one-coffee-at-a-time flow and screens. The builder chooses how a session records its format.

### 11. Server shape

*(Shape, not final. My calls.)*

- New appended migrations: a format and a stage on `cata_sessions`; a table for the moment answers (guest, coffee, moment, picks, updated at); and somewhere to record *Listo* per guest and stage. Existing rows default to today's format.
- `cata_answers` keeps one row per guest and coffee and, for these catas, holds only the cierre fields; its `words` stay empty.
- One host action to enter a stage, named by the stage it enters, so a double tap or a repeated request does nothing; entering anything but the next stage is refused. It runs in a transaction that re-reads the session, in the style of `openCoffee`.
- Guest saves: one for a coffee's picks in a moment, one for a coffee's cierre, one for *Listo* on a stage (or the builder's equivalent), each checked against the session's stage inside the transaction.
- The version counter bumps when the stage changes and when a guest's *Listo* changes, as today.
- **The blind rule stays in `coffeeView()`:** nothing from either layer of a coffee's picture leaves the server until that coffee is in `recuento`, and no identity until `revelado` or the session is finished. The guest state carries the guest's own answers for every stage, and the room feed carries only the stage, the guest count and the *Listo* count until then.

### 12. Tests

- Server: stages only advance in order and are idempotent; a save is accepted only for the current stage; picks validated as wheel ids with the limit; the per-moment layer (counts once per guest per family, top word, ties, an empty moment); the whole-coffee union (a word picked in three moments counts once); surprises with their moment; people counted across moments and cierre; a late joiner; removing a guest; finishing early; no word data and no identity in the guest state or room feed before `recuento`, including during every stage; a cata in the old format still runs end to end.
- App unit: which screen a guest sees for each stage and coffee state; the tab cups; the draft bookkeeping when a stage locks (counted, partly, missed) per coffee and moment; segment widths and the four-family cut.
- Playwright: one host and two guests through the whole night with two coffees, including switching coffees with the tabs, *Listo*, a stage change while a family sheet is open, the recount and the reveal on phone and room screen; a keyboard-only pass of one moment; an old-format cata still shows today's sheet.

## Constraints

- The Guates design system for everything but the wheel's flavour fills: tokens, type, pills, soft corners, flat colour, no shadows, gradients or emoji, visible focus, reduced motion.
- Copy in Colombian Spanish, *tú*, sentence case; a technical word is explained the first time it appears.
- No new dependency, no new process, no outside service. Migrations are appended; earlier ones are not edited.
- Do not deploy during a cata.
- Comments only on complex code. Work continues on the `cata` branch.

## Left to the builder

- Table and column names, route names and payloads, body limits, how *Listo* per stage and the session's format are stored.
- How drafts and the save queue are keyed for moments and the cierre.
- Component and file structure, class names, the sizes of tabs and cups within a 44 px minimum target, how the tab row scrolls.
- The exact layout of the strips at room and phone sizes, how narrow segments shorten, and the timing of the beats within the motion rules of the experience design.
- The wording of confirmations, notices and validation messages.

## Open, for Jefferson

- The copy in section 3 and the stage names.
- Whether the cierre as a step of its own feels right on the night, or should happen inside frío. Not a blocker: build it as its own stage (section 1).
- Whether four families per row is the right amount to read from across the room.

## Reference mockups

Local, not committed: `.superpowers/brainstorm/51533-1796420503/content/momento-entre-cafes.html` (A is the chosen phone layout; the tabs are clickable) and `recuento-por-momentos.html` (A is the chosen recount). Sketches with sample data; this document wins where they differ.
