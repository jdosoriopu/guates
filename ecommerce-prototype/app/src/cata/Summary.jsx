import React, { forwardRef } from "react";
import { hasContent } from "./drafts.js";
import { RevealCard } from "./RevealCard.jsx";

export const Summary = forwardRef(function Summary({ name, coffees, ownFor }, headingRef) {
  return (
    <section className="cata-summary">
      <h1 ref={headingRef} tabIndex={-1} className="cata-h1">
        Tu cata
      </h1>
      <p className="cata-hint">{name}</p>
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
