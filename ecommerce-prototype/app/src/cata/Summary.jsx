import React, { forwardRef } from "react";
import { hasContent } from "./drafts.js";
import { revealText } from "./coffees.js";
import { RevealCard } from "./RevealCard.jsx";

function NightLines({ finale }) {
  if (!finale) return null;
  const lines = [
    finale.favourite.length > 0 && `El favorito de la sala: ${finale.favourite.map((c) => revealText(c.identity).name).join(" y ")}`,
    finale.word && `La palabra de la noche: ${finale.word.word}`,
    finale.surprises.length > 0 && `Las sorpresas: ${finale.surprises.join(", ")}`,
  ].filter(Boolean);
  if (lines.length === 0) return null;
  return (
    <div className="cata-summary-night">
      {lines.map((line) => (
        <p key={line}>{line}</p>
      ))}
    </div>
  );
}

export const Summary = forwardRef(function Summary({ name, coffees, ownFor, finale }, headingRef) {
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
            own={revealed || (own && hasContent(own)) ? own : undefined}
          >
            {!revealed && <p className="cata-reveal-part">No alcanzó a revelarse.</p>}
          </RevealCard>
        );
      })}
    </section>
  );
});
