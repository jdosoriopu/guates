import React, { forwardRef, useId } from "react";
import { BODY, coffeeLook } from "./coffees.js";
import { hasContent } from "./drafts.js";
import { ownNote, sharedWith } from "./guest-logic.js";
import { GroupPicture, Region, SCALES } from "./GroupPicture.jsx";
import { Illustration } from "./Illustration.jsx";
import { processLine, processNote } from "./process.js";
import "./reveal.css";

export function Own({ own, group, level }) {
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

// A branded coffee is shown by its Guates name, with the variant it was in the detail line.
export function revealText(identity) {
  const look = coffeeLook(identity.contentKey);
  const branded = look.name != null;
  const detail = [branded ? identity.name : null, processLine(identity.process)].filter(Boolean).join(" · ");
  return { look, name: branded ? look.name : identity.name, detail };
}

export const RevealCard = forwardRef(function RevealCard({ position, identity, group, own, level = 2, staged = false, kicker = `Café ${position} era…`, children }, headingRef) {
  const headingId = useId();
  const { look, name, detail } = revealText(identity);
  const explained = processNote(identity.process);
  const Heading = `h${level}`;

  return (
    <article className={`cata-reveal${staged ? " cata-reveal--staged" : ""}`} aria-labelledby={headingId}>
      <div className="cata-reveal-band" style={{ background: `var(--${look.tone})`, color: `var(--${look.ink})` }}>
        <Heading id={headingId} ref={headingRef} tabIndex={-1} className="cata-reveal-kicker">
          {kicker}
        </Heading>
        <Illustration name={look.art} color={look.artInk} size={140} title={name} />
        <p className="cata-reveal-name">{name}</p>
        {look.personality && <p className="cata-reveal-personality">{look.personality}</p>}
      </div>
      <div className="cata-reveal-body" style={{ background: `var(--${BODY.ground})`, color: `var(--${BODY.ink})` }}>
        {detail && <p className="cata-reveal-detail">{detail}</p>}
        {explained && <p className="cata-reveal-process">{explained}</p>}
        {group && <GroupPicture group={group} level={level} />}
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
