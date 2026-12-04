import React, { useId } from "react";
import { Illustration } from "./Illustration.jsx";
import { beatClass, useBeats } from "./motion.js";
import { revealText } from "./coffees.js";
import { Flavour } from "./Flavour.jsx";
import { barsFor, echoedInNotes } from "./room-logic.js";
import { labelOf, saidWords } from "./wheel-logic.js";
import "./shared.css";

export function RoomReveal({ position, identity, group, play }) {
  const headingId = useId();
  const notesId = useId();
  const saidId = useId();
  // Each beat waits for the one before to finish moving: the flood and the animal take --cata-stage (900 ms).
  const reached = useBeats(4, { play, gap: 900 });
  const beat = (n) => (play ? beatClass(n, reached) : "");
  const { look, name, detail } = revealText(identity);
  const wheel = group?.vocabulary === "rueda";
  const said = !group ? [] : wheel ? saidWords(group, 4).map(({ id }) => ({ id, word: labelOf(id) })) : barsFor(group, 4).shown;
  const notes = identity.guatesNotes;

  return (
    <article
      className="cata-room cata-room--reveal"
      aria-labelledby={headingId}
      style={{ "--room-tone": `var(--${look.tone})`, "--room-ink": `var(--${look.ink})` }}
    >
      <div className={`cata-room-flood ${beat(1)}`} aria-hidden="true" />
      <div className={`cata-room-animal ${beat(2)}`}>
        <Illustration name={look.art} color={look.artInk} size="min(30vw, 54vh)" title={name} />
      </div>
      <div className="cata-room-who">
        <div className={beat(3)}>
          <h1 id={headingId} className="cata-room-session">
            Café {position} era…
          </h1>
          <p className="cata-room-name">{name}</p>
          {look.personality && <p className="cata-room-personality">{look.personality}</p>}
          {detail && <p className="cata-room-detail">{detail}</p>}
        </div>
        <div className={`cata-room-echo ${beat(4)}`}>
          {notes && (
            <section aria-labelledby={notesId}>
              <h2 id={notesId} className="cata-room-echo-title">
                Lo que encuentra Guates
              </h2>
              <p className="cata-room-notes">{notes}</p>
            </section>
          )}
          {said.length > 0 && (
            <section aria-labelledby={saidId}>
              <h2 id={saidId} className="cata-room-echo-title">
                Y la sala dijo
              </h2>
              <ul className={`cata-room-pills${wheel ? " cata-room-pills--flavours" : ""}`}>
                {said.map(({ id, word }) => {
                  const echoed = echoedInNotes(word, notes);
                  const text = (
                    <>
                      {word}
                      {echoed && <span className="cata-sr"> (también en las notas de Guates)</span>}
                    </>
                  );
                  return id ? (
                    <Flavour key={id} id={id} as="li" className={echoed ? "is-echoed" : undefined}>
                      {text}
                    </Flavour>
                  ) : (
                    <li key={word} className={echoed ? "is-echoed" : undefined}>
                      {text}
                    </li>
                  );
                })}
              </ul>
            </section>
          )}
        </div>
      </div>
    </article>
  );
}
