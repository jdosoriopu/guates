# Guates cata, the experience: design

Date: 2026-12-03. Status: draft for approval. Builds on `2026-12-03-guates-cata-design.md` (the cata as built); where the two differ, this one wins.

## Intent

The cata companion works end to end, but it feels like a form with a results page. The only motion is a 120 ms colour change, the brand shows up only on the reveal card, and nothing in the evening feels like a shared game.

Juan described the moment it should serve: everyone has tasted the same coffee and quietly noted it on their phone. Then the shared screen shows the room's answers: half say chocolate, a few say berries, and one person's unexpected "guayaba" starts a debate. The host asks what people noticed, strangers compare impressions and take another sip. Phones are quick, private companions that give everyone a voice and then go down. The highlight is what the room experiences together.

So the game lives on the room screen, and the phone sheet stops being a form and becomes a short guided ritual that looks and sounds like Guates.

## Goals

1. The reveal on the room screen is a staged moment in two host taps: first what the room found, then who the coffee was.
2. The single word only one person found gets its own beat, without naming anyone.
3. The phone sheet is one question per screen, in brand colour and voice, and ends by sending eyes to the room screen.
4. The room sees itself: arriving, getting ready, and a shared ending to the night.
5. Everything stays beginner friendly: nobody is right or wrong, nobody scores, nobody is singled out.

## Non-goals

- Guessing with a right answer (which animal, which process), points, rankings or leaderboards.
- Guests adding their own words to the room. The surprise word comes from the host's list. Juan chose this to start; own words may come later.
- Guest names on the room screen.
- Sound, haptics, confetti or particle effects.
- An animation library or any new dependency.
- Restyling the host's dashboard beyond the one new button and its labels.
- The favourite coffee with a link to buy it (still the next project).
- Motion tokens in `tokens.json`.

## Anti-goals (failure even if it works)

- Anything about a coffee's identity reaching a phone or the room screen before the host's second tap: not its name, animal, colour, process or notes, in any field, and not hinted by the colours of the sheet.
- A guest being identified or embarrassed on the shared screen. The room only ever sees aggregates and words, never who chose them.
- A beginner being told they were wrong.
- Motion that makes a guest wait: a tap is never blocked by an animation, and answers still save on every change.
- Motion that ignores `prefers-reduced-motion`, loops forever, or uses shadows, gradients or emoji.
- A guest losing answers, or the blind rule or privacy rules of the first design weakening.

## What exists today

- Guest page `ecommerce-prototype/app/src/cata/`: `Guest.jsx` picks a screen from `guestScreen()` in `guest-logic.js` (`join`, `not_started`, `waiting`, `sheet`, `reveal`, `summary`, `over`). `Sheet.jsx` is one scrolling page (word chips, three `Scale` rows, liking, free text, *Listo*). `RevealCard.jsx` draws the reveal for phone and room (`size="room"`). `Pantalla.jsx` is the room screen (`waiting`, `tasting`, `reveal`, `over`). Styles in `cata.css` and `reveal.css`, tokens from the design system's `bundle.css`. Drafts are kept locally and saved through `save-queue.js`; screens learn of changes by polling (`usePolling.js`).
- Server `ecommerce-prototype/server/src/cata.js`: a coffee's `state` is `pendiente`, `abierto` or `revelado`. `reveal()` moves `abierto` to `revelado`. `coffeeView()` is the one place the blind rule is enforced: identity and the group picture leave the server only for a revealed coffee (identity also once the session is finished). `groupPicture()` builds counts per word and averages. The room feed returns the guest count, the current coffee's `done` count and, once revealed, `reveal: { position, identity, group }`.
- Host dashboard `app/src/equipo/CataLive.jsx`: one *Revelar* action per open coffee, with a confirmation when nobody has pressed *Listo*.
- The store already hand-writes its motion in CSS (`extensions.css`: `card-grind-up`, `store-toast-in`) with a reduced-motion block. The app has three runtime dependencies.
- The brand book (`guates-design-system/README.md`, "Layout, shape and motion") says: "Motion is small and quick (colour changes around 120 ms); respect reduced-motion settings."
- Tests: `node --test` in `server/test` and `app/tests/*.test.js`; Playwright in `app/tests/cata.spec.js`.

## Approaches

1. **Hand-written motion in the app's own CSS, plus a middle step on the server (chosen).** Steps, bean scales, growing bars, colour flood and the closing sequence are CSS transitions and keyframes driven by a little React state, as the store already does. A new coffee state between open and revealed carries the first tap. No new download on a venue's weak signal. Trade-off: sequenced beats take more care to write by hand.
2. **Add an animation library.** Sequencing comes ready-made, but every phone downloads roughly 30 to 50 KB more before the first sheet and the app gains a dependency for motion this simple.
3. **Keep one tap and fake the pause on the room screen.** No server change, but the identity reaches every phone at the first tap, so anyone looking down sees the coffee before the room does. Ruled out: it breaks the blind tasting.

Juan picked 1.

## Decisions

Items marked *(my call)* were not decided by Juan; they are proposals to check.

### 1. The evening, with the new step

Decided with Juan: the reveal takes two taps.

1. Host opens a coffee. Guests fill the sheet. (As today.)
2. **First tap, "Mostrar lo que encontró la sala".** Answers for that coffee lock. The room's picture (word counts, averages, number of people) goes out to the room screen and the phones. The identity does not.
3. The room talks. The host decides when to go on.
4. **Second tap, "Revelar quién era".** The identity goes out. Room screen and phones show who the coffee was.
5. Host opens the next coffee, or finishes the cata.

Server:

- A new coffee state `recuento` between `abierto` and `revelado` *(my call on the name)*. New column `counted_at` on `cata_coffees`, added by a new appended migration.
- New host route `POST /api/equipo/catas/:id/cafes/:position/recuento`: `abierto` to `recuento`, idempotent, same guards and transaction style as `reveal()`.
- `POST …/revelar` accepts a coffee in `recuento` or in `abierto` *(my call: the dashboard always offers the two taps, but a direct reveal stays valid so nothing gets stuck)*. From `abierto` it sets both timestamps.
- `saveAnswers` rejects a coffee in `recuento` with the same `locked` error as a revealed one.
- `coffeeView()`: in `recuento` the view carries `group` but no `identity`. In `revelado` it carries both, as today. This stays the only place the rule lives.
- Room feed: a new field `count: { position, group }` while the current coffee is in `recuento`; `reveal` unchanged for `revelado`. `currentPosition` treats `recuento` like `abierto` (it is the current coffee).
- Opening the next coffee requires earlier coffees to be `revelado`, as today, so a coffee in `recuento` must be revealed before moving on.
- Finishing the cata with a coffee in `recuento` promotes it to `revelado` in the same transaction *(my call: its picture is already public and every identity shows once the session is finished, so it is a revealed coffee in all but name; it enters the finale and its summary card carries no "No alcanzó a revelarse" note)*. Coffees still `abierto` or `pendiente` keep today's rule: finishing reveals nothing for them.

Client: every place that treats `revelado` as "locked" (`coffeeOpen`, `reconcile`, the drafts' counted/missed marking) treats `recuento` the same, so the "your last changes did not make it" notes appear at the first tap.

### 2. The phone sheet: paso a paso

Decided with Juan from three mockups: direction A, one question per screen.

Each step fills the phone with one flat brand colour, a small "Café 2 de 4" and a three-part progress mark at the top, a short handwritten line (Caveat Brush), the question in Roboto Slab, and one action pinned at the bottom.

| Step | Ground / ink | Handwritten line | Content | Action |
|------|--------------|------------------|---------|--------|
| 1 | `sol-de-sabana` / `cafe-de-origen` | primero, la nariz | "¿A qué te huele y a qué te sabe?", hint "Toca todo lo que encuentres. No hay respuestas malas.", word chips | Ahora, un sorbo |
| 2 | `verde-moriche` / `crema-de-papel` | un sorbo, sin afán | "¿Cómo lo sientes?", the three scales with their one-line explanations | Seguir |
| 3 | `cereza-profunda` / `crema-de-papel` | y ahora, la verdad | "¿Qué tanto te gustó?" scale, then "Tus palabras (opcional)" text | Listo |
| Done | `cafe-de-origen` / `crema-de-papel`, accents `luz-de-manana` | suelta el teléfono y disfruta el café *(my call: no screen is assumed)* | the cafetera illustration, "Listo." | Cambiar mis respuestas |

- The step colours are the same for every coffee, so they say nothing about the blind coffee.
- **Scales are drawn with the coffee bean ornament** (`assets/Ornaments/grano-tostion.svg`), five beans, faint when off and solid when on. They remain the same radio group as today's `Scale` (roles, arrow keys, tap again to clear, ends named in the labels).
- **Motion:** steps slide horizontally (about 400 ms, ease-out); a chosen chip pops slightly; a chosen bean tilts and grows a little; the done screen's illustration and line arrive one after the other.
- Nothing is required. A guest can move forward and back freely *(my call: a back control on steps 2 and 3)*. *Listo* is enabled once anything is filled in, as today, and marks the guest done. Answers save on every change exactly as today; the save status stays visible in small type.
- "Cambiar mis respuestas" returns to step 1 with answers intact. A reload lands on the done screen if the guest is done, otherwise on step 1 *(my call)*.
- Focus moves to each step's heading on arrival. Every text and control colour comes from an approved pair for its ground (`Guates.textPairs`); where a mockup colour is not an approved pair, the builder takes the nearest approved one.
- Copy is draft in the Guates voice, for Jefferson to edit.

The other phone screens get the same dress, lightly *(my call)*: join and waiting show the logo, one illustration and one handwritten line on a colour block; no new behaviour.

### 3. The phone during the reveal

*(My calls unless marked; Juan asked for phones to go down.)*

- **After the first tap** (decided with Juan): the phone always carries the room's picture, so a cata with no shared screen still works and there is no setting. It shows a short cue, "Esto encontró la sala. Si hay pantalla, mírala."; then the room's bars, surprise words and feel, static or with a brief entrance; then "Lo que encontraste tú" with the guest's own answers and their shared words marked, as today. If the guest chose a word nobody else did, a private line: "Solo tú encontraste guayaba."
- **After the second tap:** today's reveal card (identity, group picture, Guates's notes, own answers), with the colour band and animal arriving with a short entrance.
- **Summary at the end:** as today, with the closing facts from section 5 as a short header.

### 4. The room screen

Decided with Juan from a clickable mockup: the order of the beats, and the two taps.

- **Arriving (waiting):** as today, plus a row of beans, one per guest, each dropping in as the count rises. No names.
- **Tasting:** as today, plus the same row of beans, filling as guests press *Listo*. The "10 de 12 listos" line stays.
- **First tap, played automatically, about 8 to 10 seconds in all:**
  1. "Lo que encontró la sala": bars grow one at a time, the least chosen first and the most chosen last, the top one in `naranja-tostion`. Up to six words.
  2. The surprise: a `sol-de-sabana` card tilts in, "Solo una persona encontró…" and the word in Caveat Brush.
  3. How it felt: sweetness, acidity, body and liking as rows of beans, rounded to the nearest bean, with the one-decimal average beside each *(my call on showing the number too)*.
  Then the screen holds.
- **Second tap:** the coffee's colour floods the screen from the centre (about 900 ms), the animal lands, then name, personality line and variant · process. After a beat, "Lo que encuentra Guates" (if the host wrote notes) next to "Y la sala dijo": the room's top words as pills, those that also appear in Guates's notes highlighted *(my call: a plain case- and accent-insensitive match of the word inside the notes text; no highlight when there are no notes)*.
- **Surprise rules** *(my call)*: the server picks them, in one place, and sends them as `group.surprises` (a list of words) beside `group.words`. A surprise is a word chosen by exactly one person, when at least three people answered that coffee; the first three such words in the session's word order. Every other word, including single-pick words beyond the third and all single-pick words when fewer than three people answered, stays in the bars. The room screen leaves the surprise words out of the bars and skips the beat when the list is empty. The phone's "Solo tú encontraste…" line shows for a guest's own counted word that is in `group.surprises`.
- **A screen that loads or reloads mid-state** shows that state's final frame without replaying *(my call)*. Beats play only when the screen sees the change happen.
- A coffee with no brand content keeps the neutral look; the flood uses its neutral ground.

### 5. The end of the night

*(My call, accepted by Juan as part of the proposal.)*

When the host finishes the cata, the room screen plays one closing sequence, then rests on the thank-you:

1. "El favorito de la sala": the revealed coffee with the highest average liking, in its colour with its animal. A tie shows the tied coffees together.
2. "La palabra de la noche": the word chosen most across all revealed coffees.
3. "Las sorpresas": every word that was in a coffee's `group.surprises` during the night, each once, in the session's word order, even if it was popular on another coffee.
4. "Gracias por catar con Guates" and the handwritten line, as today.

The server computes these once as a `finale` object, sent on the room feed and the guest state when the session is `terminada`: `{ favourite: [{ position, identity, liking }], word: { word, count } | null, surprises: [word] }`, each part omitted or empty when there is no data (no revealed coffees, nobody answered). The sequence skips empty parts.

### 6. The host's dashboard

- An open coffee offers **Mostrar lo que encontró la sala** (with today's "nobody is ready" confirmation). A coffee in `recuento` offers **Revelar quién era**. Nothing else changes; no new motion here.

### 7. Motion rules

- **The brand book changes first.** In the live Design System artifact, then copied to `guates-design-system/README.md`, the motion line becomes, in substance: controls stay small and quick (around 120 ms); staged moments (a step change, an arrival, a reveal) may run up to about a second per movement, one thing moving at a time, using position, scale, a small tilt, opacity and clipping of flat colour only; nothing loops; with reduced motion every state appears in its final frame. Approving this design approves that substance. The builder drafts the exact wording, shows it to Juan, and publishes it to the artifact as an early step of the plan *(my call)*; server and state work can go ahead meanwhile, and the staged motion merges only after the rule is in the artifact and the repo.
- Durations and easings are CSS custom properties local to the cata styles *(my call)*, not design tokens.
- The existing reduced-motion block in `cata.css` stays the single switch; timed sequences in JavaScript also check it and jump to the final frame.
- Flat colour throughout: no shadows, gradients or emoji. One illustration per area. The logo only from the SVG master.

### 8. Tests

- Server: the `recuento` transitions and guards; answers locked in `recuento`; no identity field anywhere in guest state or room feed for a coffee in `recuento`; `finale` contents, including ties and empty cases.
- App unit: `guestScreen` and locking with the new state; surprise-word selection; the bars-minus-surprises split.
- Playwright: a guest walks the three steps and reaches the done screen; two taps on the dashboard move phone and room screen through both states; with reduced motion emulated, final frames show without waiting.

## Left to the builder

- Component and file structure, class names, exact timings and easings within the rule above.
- How the illustration and ornament SVGs are loaded and coloured (today's `Illustration.jsx` pattern is available).
- How beans wrap for large rooms (up to 60 guests).
- The exact layout of each room-screen beat at different screen sizes, keeping it readable from across a room.
- How the sequence timers are structured and cancelled.

## Reference mockups

Local, not committed: `.superpowers/brainstorm/99549-1796338200/content/hoja-direcciones.html` (direction A is the chosen sheet) and `revelacion-sala.html` (the room beats). They are sketches with sample data, not specifications; this document wins where they differ.
