# Guates cata: design

Date: 2026-12-03. Status: draft for approval.

The sheet, the reveal and the end of the night are now described in [the cata experience design](2026-12-03-guates-cata-experience-design.md); where the two differ, that one is current.

## Intent

Guates Coffee Roasters is growing and will host *catas de café* (coffee tastings) as special events, so customers enjoy the experience and leave knowing more about Guates and about coffee. This is the phone companion for those events.

The brief, from Jefferson (who hosts): "Algo que sea fácil para principiantes. Que las personas se puedan unir por un QR o algo así a la sesión de cata. Que yo como admin pueda colocar los cafés y ya cada participante hace sus apuntes por café."

The host sets up a session with the coffees on the table. Guests scan a QR, join on their phone with just a name, and note what they find in each coffee by tapping, not by facing a blank page. Tasting is blind: a coffee is only "Café 2" until the host reveals it, and the reveal shows who the coffee is (its animal and personality) next to what the room found. The group reveal is the teaching moment: beginners see there are no wrong answers.

## Goals

1. A guest goes from scanning the QR to their first tasting sheet in under a minute, with nothing to install and no account.
2. The host creates a session, adds its coffees and runs the evening from the phone dashboard they already use for orders.
3. The room moves together: the host opens each coffee, sees how many guests are done, and reveals it.
4. Each reveal shows the coffee's identity and the group picture, on a shared room screen and on every guest's phone beside their own answers.
5. A guest keeps a summary of their evening on their phone.
6. Built so "your favourite, and buy it" (the next project) is a small addition.

## Non-goals (for this project)

- The favourite coffee with a link to buy it, and anything touching the cart. Next project.
- Guest accounts, email or phone capture, marketing follow-up.
- A professional cupping form or scores (SCA style).
- Guests tasting at their own pace, or sessions without a host.
- Selling tickets or managing who is invited.
- Exporting results, or comparing sessions over time.

## Anti-goals (failure even if it works)

- A coffee's identity (name, animal, colour, process, the host's notes) reaching a guest's phone before the host reveals it. The guest API must not send it, in any field, until then.
- One guest's individual answers being visible to other guests or on the projected reveal. The room only ever sees aggregates.
- A beginner facing an empty text box, or a coffee word that is never explained.
- A guest losing what they tapped because the venue's signal dropped.
- A tasting bug or its load taking down the store, checkout or order dashboard.
- Breaking the Guates design system rules in `AGENTS.md` (tokens only, no shadows, gradients or emoji, Colombian Spanish *tú*, sentence case, honest data).

## What exists today

- `ecommerce-prototype/server`: Fastify 5 on Node (`node:sqlite`), one SQLite file with append-only `MIGRATIONS` in `src/db.js`, owner login by cookie (`src/auth.js`, one owner account), dashboard API under `/api/equipo` (`src/equipo-routes.js`), a per-key rate limiter (`src/rate-limit.js`), and the Pulso catalog cache (`src/catalog.js`) that returns categories with `key`, `name`, `content` (which built-in coffee content applies) and `variants` (`id`, `name`, `process`, `weightG`, `price`, `available`). Tests use `node --test`.
- `ecommerce-prototype/app`: React 18 + Vite with two pages, `index.html` (store) and `equipo.html` (dashboard, a small hand-routed app in `src/equipo/`). The server serves `equipo.html` for `/equipo` and `/equipo/*`; any other GET falls to the store's server-rendered page handler. Coffee brand content (name, animal, personality, colour) lives in `generated/logic.js` keyed by category: `chiguiro`, `nutria`, `colibri`, `perezoso`, `el_elegante`. `generated/` is never edited by hand.
- nginx proxies everything to the Node service, so new paths need no nginx change. `deploy/backup.sh` already snapshots the database daily.
- The existing `sessions` table holds login sessions. Tasting tables therefore use a `cata_` prefix.

## Approaches

1. **Inside the existing store (chosen).** Guest page at `guatescoffeeroasters.co/cata/<código>` as a third Vite page; a *Catas* section in the *equipo* dashboard; new tables and routes in the same Node service and SQLite file. Reuses deploy, backups, login, catalog and design system. Trade-off: store and tasting share one process, so a tasting deploy restarts the store for a few seconds.
2. **A separate small app on the same server.** Own service, database and subdomain. Nothing can disturb the store, but it duplicates login, deploy, backups and the coffee content on a server with about 360 MB of RAM free.
3. **A hosted realtime service (Supabase or Firebase) plus a static page.** Live sync ready-made, but a new vendor and keys, guest data outside Guates's server, and a different stack from the rest.

Juan picked 1. The next project needs the store's catalog and stock anyway, and a tasting's load is tiny.

## Decisions

Items marked *(my call)* were not decided by Guates; they are proposals to check.

### How the evening runs

Decided with Juan: host-led, blind, guided taps, group reveal.

1. **Before the event** the host creates a session (name, optional date and place), adds the coffees in tasting order, and optionally adjusts the word list. The session is a *borrador* (draft).
2. The host taps **Abrir la cata**. From then the session has a QR and guests can join. Coffees can no longer be added, removed or reordered *(my call: keeps "Café 2" meaning one thing all night)*.
3. A guest scans, writes their name and waits on a welcome screen.
4. The host opens **Café 1**. Every guest's phone shows the sheet for "Café 1 de N", with no identity.
5. Guests tap their answers and press **Listo**. They can keep editing until the reveal.
6. The host sees "10 de 12 listos" and taps **Revelar**. Answers for that coffee lock. The host's screen and every guest's phone show the reveal.
7. The host opens the next coffee. After the last reveal the host taps **Terminar la cata**.
8. Each guest's phone shows their summary of the evening.

Only one coffee is open at a time. Coffees go in order; the host cannot skip back to reopen a revealed coffee *(my call)*. A guest who joins late lands on whatever is current; coffees already revealed appear in their summary with the group picture and "No alcanzaste a probarlo".

### The tasting sheet (guest)

```
Café 2 de 4

¿A qué te huele y a qué te sabe?
Toca todo lo que encuentres. No hay respuestas malas.
[chocolate] [panela] [caramelo] [miel] [frutos rojos] [cítricos] …

¿Cómo lo sientes?
Dulzor   suave  ● ● ● ○ ○  intenso
         Qué tan dulce se siente, sin azúcar.
Acidez   suave  ● ● ○ ○ ○  intensa
         Ese brillo fresco, como el de una fruta.
Cuerpo   ligero ● ● ● ● ○  denso
         Qué tan pesado se siente en la boca: como agua o como leche.

¿Qué tanto te gustó?
● ● ● ● ○

Tus palabras (opcional)
[ Me recordó a… ]

[ Listo ]
```

- **Words:** multi-select chips from the session's word list. No limit on how many.
- **Three scales** (*dulzor*, *acidez*, *cuerpo*), each 1 to 5, each with its one-line explanation always visible. These three and only these *(my call: the three a beginner can feel; aftertaste and balance are left out)*.
- **Liking:** 1 to 5, drawn with design-system shapes and tokens, not heart or star emoji.
- **Free text:** optional, up to 280 characters.
- Nothing is required. **Listo** is enabled once anything is filled in *(my call)*. Pressing it tells the host this guest is done; the guest can still edit until the reveal.
- The copy above is a draft in the Guates voice for Jefferson to edit.

### The word list

- Each session carries its own list, copied from a default when the session is created. The host can add, remove and reorder words while the session is a draft. Between 6 and 24 words, each up to 24 characters *(my call)*.
- Default list, a draft for Jefferson to confirm: chocolate, panela, caramelo, miel, frutos rojos, frutas tropicales, cítricos, flores, nueces, vainilla, especias, pan tostado, hierbas frescas, vino.
- Editing the default list itself is not in scope; the host edits per session, and a new session can be made by duplicating an old one (below).

### The reveal

When the host reveals a coffee:

```
Café 2 era…
[ illustration, in the coffee's colour ]
Colibrí
Como el colibrí: inquieto, de flor en flor
Bourbon Rosado Natural · proceso natural

Lo que encontró el grupo (12 personas)
frutos rojos   ████████████  9
flores         ████████      6
panela         ████          3
…
Dulzor  3,8     Acidez  3,1     Cuerpo  2,4
Qué tanto gustó  4,2 de 5

Lo que encuentra Guates
"Frutos rojos, flor de jazmín, final dulce."
```

- **Identity:** for a coffee with brand content, its name, illustration, colour family and personality line from the store's content, plus the variant name and process saved when it was added. For a coffee without brand content, its name on a neutral pattern.
- **Group picture:** count per word, sorted most to least, words nobody picked left out; average of each scale and of liking to one decimal; number of people who answered. Computed over every guest who saved at least one answer for that coffee, whether or not they pressed *Listo* *(my call)*. Shown even with one or two answers.
- **"Lo que encuentra Guates":** an optional text the host writes per coffee when setting up the session. Shown only at the reveal and only if written. The store's own per-variant tasting notes are still *por confirmar*, so nothing is invented here.
- **On the guest's phone:** the same reveal, and below it "Lo que encontraste tú" with their own answers, the words they share with the group marked.
- **Free text stays private** to the guest who wrote it: not in the reveal, not shown to the host *(my call: it keeps the projected screen safe and lets beginners write freely; easy to open to the host later if Jefferson wants to read them)*.
- The host's phone shows the same reveal in a compact form. Neither view shows guest names.

### The room screen (*pantalla*)

Decided with Juan: the reveal reaches the room on a separate screen, and the host's phone is only the remote. Mirroring the host's control view would show the next coffee's identity and break the blind.

- A page at `/cata/<código>/pantalla#k=<llave>` opened on a laptop or TV. The key rides in the fragment, which a browser never sends to a server; the page reads it, removes it from the address bar and sends it to the room feed in an `Authorization: Bearer` header. It follows the session by polling, with nothing to press:
  - session open, no coffee yet: the session's name, the QR, the short address and the code, and how many people have joined;
  - coffee open: "Café 2 de 4", "Probando…", "10 de 12 listos", with the QR kept small in a corner for late arrivals;
  - coffee revealed: the reveal above, laid out for landscape and for reading across a room;
  - session finished: a closing screen with the Guates signature line.
- It never shows an unrevealed coffee's identity, a guest's name or an individual answer. Its API follows the same blind rule as the guest API.
- **Opened by its own key, not the owner login**, so the owner account is never left signed in on a venue laptop. The key is a long random value created with the session; the dashboard shows the link (`…/pantalla#k=<llave>`) with a copy button and a small QR to open it on the other device. The key gives read access to that one session's room view and nothing else. It never travels in a request address, so neither the store's log nor nginx can record it; a key sent as `?k=` is not accepted, and the store's access-log redaction still hides `k` (as it hides `?t=` order tokens) in case someone pastes such a link.
- The host's QR view stays in the dashboard for events with no second screen; then guests see each reveal on their own phones.

### Blind tasting

- Before a coffee is revealed, the guest API identifies it only by position ("Café 2") and its state. Identity fields are added to the response only once that coffee's state is *revelado*.
- The guest page's bundle may contain every coffee's brand content (it is public on the store); what must not leak is which coffee sits at which position.
- The host is trusted to keep the bags out of sight. The host's own screens always show which coffee is which.

### Guests

- **Joining:** `guatescoffeeroasters.co/cata/<código>`. The code is 6 characters from an alphabet without look-alikes (no 0/O, 1/I/L), generated by the server, unique. The join screen asks for a name (required, up to 40 characters) with the line "Solo usamos tu nombre para esta cata." No email, phone or privacy checkbox *(my call; por confirmar with Guates's habeas data policy, since a first name alone is collected)*.
- **Identity:** on joining, the server returns a random token kept in the phone's localStorage (only its hash is stored, as login sessions are). Reloading or reopening the link on the same phone continues as the same guest. Another phone or a cleared browser is a new guest. Two guests may share a name.
- **Joining is possible** from *abierta* until *terminada*. A code for a draft or unknown session shows "Esta cata todavía no empieza" / "No encontramos esta cata". A finished session shows the summary to guests who took part, and "Esta cata ya terminó" to anyone else.
- **Limits:** at most 60 guests per session *(my call)*, joins rate-limited per IP with the existing limiter, all text fields capped.
- **Names are seen only by the host**, in the session's guest list and the "listos" count. The host can remove a guest (for a joke name or a duplicate); their answers go with them.

### Staying in step, and bad signal

- **Polling, not a held connection** (decided with Juan). The guest page asks for the session state every 2 seconds while the page is visible, pauses when hidden and asks immediately on return. The host's live view does the same. The state response is small and carries a version number so an unchanged state is cheap to answer and ignore. Builder may tune the interval.
- **Local first.** Every tap is written to the phone's localStorage at once, then sent (debounced). A failed send is retried quietly; the sheet shows a small "Guardando…" / "Guardado" / "Sin conexión, lo guardamos en tu teléfono" line.
- **After the reveal the server refuses new answers for that coffee.** If a guest's answers had not reached the server by then, the phone keeps them, shows them in the guest's own summary, and says they did not make it into the group picture.
- The server is the single authority on the session's state and on time; phones never decide what is open.

### The host side (dashboard)

A third item, **Catas**, in the *equipo* navigation, behind the existing owner login. Decided with Juan: Jefferson hosts with the store's one owner account; there are no separate host users, links or PINs.

- **List** (`/equipo/catas`): sessions newest first with name, date, status chip (*borrador*, *abierta*, *terminada*) and guest count. **Nueva cata**. A session can be duplicated (same coffees and words, new code, draft) and deleted (asks to confirm; removes its guests and answers).
- **Set up** (draft): name (required), date and place (optional, free text), coffees, word list.
  - **Adding a coffee:** pick a variant from the live Pulso catalog (grouped by category), or **Otro café**: a typed name, with an optional choice of which brand content it uses (Chigüiro, Nutria, Colibrí, Perezoso, El Elegante or none). This covers coffees not on sale yet. If the catalog is unavailable, only *Otro café* is offered.
  - Pulso variants are bag presentations ("Bourbon Rosado Natural 250 gr", "GEISHA FERIA 250 GR"), and a tasting pours a coffee, not a bag. So each coffee has a **Nombre en la cata** the host can edit, prefilled from the Pulso name with the weight removed and in sentence case. That name, not the raw Pulso string, is what the reveal shows. When a coffee is sold in several sizes the picker lists it once *(my call)*; the saved variant id is only a pointer back to the store, and the next project chooses the size at the buy step.
  - The coffee's category key, content key, variant id, tasting name and process are **saved on the session at that moment**, so later Pulso changes do not rewrite a past tasting, and the next project can link the variant to the store.
  - Each coffee has the optional "Lo que encuentra Guates" text. Coffees can be reordered and removed. 1 to 12 coffees per session *(my call)*; the same coffee may appear twice.
- **QR** (once open): a full-screen view with the QR, the short address and the code in large type, to show on the phone, project or print. The QR is generated by our own code (a small library, builder's choice); the address is never sent to an outside QR service.
- **Live control** (open session):

  ```
  Cata de diciembre · 12 personas
  Café 2 de 4 · Colibrí, Bourbon Rosado Natural
  10 de 12 listos
  [ Revelar ]
  ```

  One primary button that follows the evening: *Abrir café 1* → *Revelar* → *Abrir café 2* → … → *Terminar la cata*. Also: the guest list (name, done or not for the current coffee, remove), the QR, the room screen link, and the reveal of any revealed coffee. *Revelar* with zero answers asks to confirm. *Terminar* asks to confirm and is allowed at any point; unrevealed coffees then show their identity in summaries without a group picture.
- **Finished session:** every coffee's reveal view stays available to the host.

### The guest's summary

After the host ends the session, and at the same address afterwards on the same phone: the session's name, then each coffee in order with its identity, the guest's own answers (including their free text) and the group picture. Available as long as the session exists; sessions are kept until the host deletes them *(my call)*. No favourite and no buy link yet.

### Shaped for the next project

- Coffees keep their Pulso variant id and category key, so "comprar" can point at `/cafes/<slug>` with the variant preselected.
- Liking is stored per guest and coffee, so "tu favorito" is a query, not new data.
- No guest contact data is collected now; if the next project wants to send something to guests, it will need its own consent step.

### Data (shape, not final schema)

- `cata_sessions`: id, code, room screen key, name, date and place text, status, word list, version counter, timestamps.
- `cata_coffees`: session, position, source (catalog or other), category key, content key, variant id, variant name, process, typed name, Guates's notes, state (*pendiente*, *abierto*, *revelado*), opened and revealed timestamps.
- `cata_guests`: session, name, token hash, joined timestamp.
- `cata_answers`: guest, coffee, words, sweetness, acidity, body, liking, free text, done flag, updated timestamp. One row per guest and coffee.

Added as a new entry at the end of `MIGRATIONS`; earlier entries are not edited.

### Routes (shape)

- Guest, public, under `/api/cata/:code`: join; read state (with the guest token); save answers for the open coffee. Rate-limited per IP. Errors in Spanish, like the rest of the API.
- Room screen, public with the session's key: read the room state.
- Host, under `/api/equipo/catas`, behind `requireOwner`: list, create, read, update (draft only), duplicate, delete, open session, open next coffee, reveal, finish, remove guest, and live state.
- Page: the server serves the new `cata.html` for `/cata/*` with `noindex`, registered before the store's catch-all page handler; `robots.txt` disallows `/cata`; the Vite dev server gets the same rewrite the dashboard has.

### Look and voice

- Guates design system: tokens only, Roboto Slab for coffee names and titles, Roboto for text and numbers, Caveat Brush for a short accent at most, soft corners, pills for chips and buttons, flat colour, visible focus, reduced motion respected.
- Before the reveal the sheet is neutral (crema surface, no coffee colour). At the reveal the screen takes the coffee's colour family and its single-colour illustration: the colour arriving is the unveiling. Text only on approved pairs (`Guates.inkFor`).
- Copy in Colombian Spanish, *tú*, sentence case. Each technical word (*dulzor*, *acidez*, *cuerpo*, *proceso*) is explained where it first appears.
- Guests arrive on mobile data at a venue: the guest page should load fast on a mid-range phone and must not pull the whole store bundle. The design system's SVG bundle is about 1 MB, so load only the illustrations a reveal needs.

## Constraints

- `generated/` is not edited by hand; read coffee content from it.
- Server tests with `node --test` in the existing style; the guest and host flows get at least one end-to-end test with one host and two guests, including a late joiner and a blind-leak check (the guest and room screen state responses before a reveal contain no identity field).
- No new secrets and no outside services. No nginx change expected.
- The server has about 360 MB of RAM free and shares the machine with other apps; no new process.
- Comments only on complex code. Work happens on a branch off `live-store`.

## Left to the builder

Exact schema and column types, route names and payloads, the state version mechanism, polling interval and backoff, the QR library, how the guest page gets only the content and illustrations it needs, file layout under `src/cata/` and in the dashboard, validation messages, the neutral pattern for coffees without content, the shape drawn for the 1 to 5 scales, test structure.

## Open items to confirm with Guates

- Jefferson: the default word list and the sheet's copy.
- Jefferson: whether he wants to read guests' free-text notes (private to the guest in this design).
- Guates: whether collecting a first name needs a line in the privacy policy.
