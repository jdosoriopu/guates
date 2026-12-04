import React, { forwardRef, useId } from "react";
import { BODY, revealText } from "./coffees.js";
import { hasContent } from "./drafts.js";
import { ownNote, sharedWith } from "./guest-logic.js";
import { mostPrecise } from "../../generated/cata-wheel.js";
import { MOMENTS } from "../../generated/cata-stages.js";
import { STAGE_COPY } from "./stages.js";
import { Cup } from "./Cup.jsx";
import { Flavour } from "./Flavour.jsx";
import { labelOf } from "./wheel-logic.js";
import { GroupPicture, Region, SCALES } from "./GroupPicture.jsx";
import { Illustration } from "./Illustration.jsx";
import { processNote } from "./process.js";
import "./shared.css";
import "./reveal.css";

export function OwnMoments({ own, notes = {}, shared = () => false }) {
  return (
    <ul className="cata-own-moments">
      {MOMENTS.map((moment) => {
        const words = own[moment] ?? [];
        return (
          <li key={moment} className="cata-own-moment">
            <span className="cata-own-moment-name">{STAGE_COPY[moment].name}</span>
            <Cup ids={words} size={44} />
            {words.length > 0 && (
              <ul className="cata-own-moment-picks">
                {mostPrecise(words).map((id) => (
                  <Flavour key={id} id={id} as="li" className={shared(id) ? "is-shared" : undefined}>
                    {labelOf(id)}
                    {shared(id) && <span className="cata-sr"> (también lo encontró el grupo)</span>}
                  </Flavour>
                ))}
              </ul>
            )}
            {notes[moment] && <p className="cata-own-note">{notes[moment]}</p>}
          </li>
        );
      })}
    </ul>
  );
}

const byMoment = (moments, fn) => Object.fromEntries(Object.entries(moments).map(([m, picks]) => [m, fn(picks)]));

export function Own({ own, group, vocabulary, level }) {
  const byMoments = Boolean(own?.moments);
  if (!byMoments && (!own || !(hasContent(own) || own.counted))) {
    return (
      <Region level={level} title="Lo que encontraste tú">
        <p>No alcanzaste a probarlo.</p>
      </Region>
    );
  }
  const shared = sharedWith(own, group);
  const note = ownNote(own);
  const wheel = (group?.vocabulary ?? vocabulary) === "rueda";
  const picks = wheel ? mostPrecise(own.words) : [];
  return (
    <Region level={level} title="Lo que encontraste tú">
      {byMoments ? (
        <OwnMoments own={byMoment(own.moments, (p) => p.words)} notes={byMoment(own.moments, ownNote)} shared={shared} />
      ) : wheel ? (
        <div className="cata-own-cup">
          <Cup ids={own.words} size={72} />
          {picks.length > 0 && (
            <ul className="cata-own-flavours">
              {picks.map((id) => (
                <Flavour key={id} id={id} as="li" className={shared(id) ? "is-shared" : undefined}>
                  {labelOf(id)}
                  {shared(id) && <span className="cata-sr"> (también lo encontró el grupo)</span>}
                </Flavour>
              ))}
            </ul>
          )}
        </div>
      ) : (
        own.words.length > 0 && (
          <ul className="cata-own-words">
            {own.words.map((word) => (
              <li key={word} className={shared(word) ? "is-shared" : undefined}>
                {word}
                {shared(word) && <span className="cata-sr"> (también lo encontró el grupo)</span>}
              </li>
            ))}
          </ul>
        )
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

export const RevealCard = forwardRef(function RevealCard({ position, identity, group, vocabulary, own, level = 2, staged = false, kicker = `Café ${position} era…`, children }, headingRef) {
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
        {own !== undefined && <Own own={own} group={group} vocabulary={vocabulary} level={level} />}
        {children}
      </div>
    </article>
  );
});
