import React, { forwardRef } from "react";
import { hasContent } from "./drafts.js";
import { nightLines } from "./night.js";
import { RevealCard } from "./RevealCard.jsx";

function NightLines({ finale }) {
  const lines = nightLines(finale);
  if (lines.length === 0) return null;
  return (
    <div className="cata-summary-night">
      {lines.map((line) => (
        <p key={line}>{line}</p>
      ))}
    </div>
  );
}

export const Summary = forwardRef(function Summary({ name, vocabulary, coffees, ownFor, finale }, headingRef) {
  return (
    <section className="cata-summary">
      <h1 ref={headingRef} tabIndex={-1} className="cata-h1">
        Tu cata
      </h1>
      <p className="cata-hint">{name}</p>
      <NightLines finale={finale} />
      {coffees.map((c) => {
        const own = ownFor(c);
        const revealed = c.state === "revelado";
        return (
          <RevealCard
            key={c.position}
            position={c.position}
            identity={c.identity}
            group={c.group}
            vocabulary={vocabulary}
            own={revealed || (own && (own.moments || hasContent(own))) ? own : undefined}
          >
            {!revealed && <p className="cata-reveal-part">No alcanzó a revelarse.</p>}
          </RevealCard>
        );
      })}
    </section>
  );
});
