import React, { forwardRef, useId } from "react";
import { BODY, coffeeLook } from "./coffees.js";
import { hasContent } from "./drafts.js";
import { decimal, ownNote, sharedWith } from "./guest-logic.js";
import { Illustration } from "./Illustration.jsx";
import { processLine, processNote } from "./process.js";
import { topWords } from "./top-words.js";
import "./reveal.css";

const SCALES = [
  ["sweetness", "Dulzor"],
  ["acidity", "Acidez"],
  ["body", "Cuerpo"],
];

function Region({ title, level, children }) {
  const id = useId();
  const Heading = `h${level + 1}`;
  return (
    <section className="cata-reveal-part" aria-labelledby={id}>
      <Heading id={id} className="cata-h3">
        {title}
      </Heading>
      {children}
    </section>
  );
}

function Group({ group, level, size }) {
  if (group.people === 0) return <p className="cata-reveal-part">Nadie alcanzó a anotar este café.</p>;
  // The room screen is a presentation: only the most chosen words, so the whole reveal fits without scrolling.
  const { shown, more } = size === "room" ? topWords(group.words) : { shown: group.words, more: 0 };
  return (
    <Region level={level} title={`Lo que encontró el grupo (${group.people} ${group.people === 1 ? "persona" : "personas"})`}>
      {shown.length > 0 && (
        <ul className="cata-bars">
          {shown.map(({ word, count }) => (
            <li key={word}>
              <span className="cata-bar-word">{word}</span>
              <span className="cata-bar" aria-hidden="true">
                <span style={{ width: `${(count / group.people) * 100}%` }} />
              </span>
              <span className="cata-bar-count">{count}</span>
            </li>
          ))}
        </ul>
      )}
      {more > 0 && <p className="cata-bars-more">y {more} {more === 1 ? "palabra más" : "palabras más"}</p>}
      <dl className="cata-averages">
        {SCALES.filter(([k]) => group[k] != null).map(([k, label]) => (
          <div key={k}>
            <dt>{label}</dt>
            <dd>{decimal(group[k])}</dd>
          </div>
        ))}
        {group.liking != null && (
          <div>
            <dt>Qué tanto gustó</dt>
            <dd>{decimal(group.liking)} de 5</dd>
          </div>
        )}
      </dl>
    </Region>
  );
}

function Own({ own, group, level }) {
  if (!own || !(hasContent(own) || own.counted)) {
    return (
      <Region level={level} title="Lo que encontraste tú">
        <p>No alcanzaste a probarlo.</p>
      </Region>
    );
  }
  const shared = sharedWith(own, group);
  const note = ownNote(own);
  return (
    <Region level={level} title="Lo que encontraste tú">
      {own.words.length > 0 && (
        <ul className="cata-own-words">
          {own.words.map((word) => (
            <li key={word} className={shared(word) ? "is-shared" : undefined}>
              {word}
              {shared(word) && <span className="cata-sr"> (también lo encontró el grupo)</span>}
            </li>
          ))}
        </ul>
      )}
      <dl className="cata-averages">
        {SCALES.filter(([k]) => own[k] != null).map(([k, label]) => (
          <div key={k}>
            <dt>{label}</dt>
            <dd>{own[k]}</dd>
          </div>
        ))}
        {own.liking != null && (
          <div>
            <dt>Qué tanto te gustó</dt>
            <dd>{own.liking} de 5</dd>
          </div>
        )}
      </dl>
      {own.text.trim() && <p className="cata-own-text">{own.text}</p>}
      {note && <p className="cata-own-note">{note}</p>}
    </Region>
  );
}

export const RevealCard = forwardRef(function RevealCard({ position, identity, group, own, size = "phone", level = 2, children }, headingRef) {
  const headingId = useId();
  const look = coffeeLook(identity.contentKey);
  const branded = look.name != null;
  const detail = [branded ? identity.name : null, processLine(identity.process)].filter(Boolean).join(" · ");
  // The room screen has no line to spare; every phone shows the explanation at the same moment.
  const explained = size === "room" ? null : processNote(identity.process);
  const Heading = `h${level}`;

  return (
    <article className={`cata-reveal cata-reveal--${size}`} aria-labelledby={headingId}>
      <div className="cata-reveal-band" style={{ background: `var(--${look.tone})`, color: `var(--${look.ink})` }}>
        <Heading id={headingId} ref={headingRef} tabIndex={-1} className="cata-reveal-kicker">
          Café {position} era…
        </Heading>
        <Illustration name={look.art} color={look.artInk} size={size === "room" ? "min(240px, 20vh)" : 140} title={branded ? look.name : identity.name} />
        <p className="cata-reveal-name">{branded ? look.name : identity.name}</p>
        {look.personality && <p className="cata-reveal-personality">{look.personality}</p>}
      </div>
      <div className="cata-reveal-body" style={{ background: `var(--${BODY.ground})`, color: `var(--${BODY.ink})` }}>
        {detail && <p className="cata-reveal-detail">{detail}</p>}
        {explained && <p className="cata-reveal-process">{explained}</p>}
        {group && <Group group={group} level={level} size={size} />}
        {identity.guatesNotes && (
          <Region level={level} title="Lo que encuentra Guates">
            <p className="cata-reveal-notes">{identity.guatesNotes}</p>
          </Region>
        )}
        {own !== undefined && <Own own={own} group={group} level={level} />}
        {children}
      </div>
    </article>
  );
});
