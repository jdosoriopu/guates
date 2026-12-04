import React, { forwardRef } from "react";
import { onlyYours } from "./guest-logic.js";
import { knownGroup, labelOf } from "./wheel-logic.js";
import { GroupPicture } from "./GroupPicture.jsx";
import { Own } from "./RevealCard.jsx";
import { beatClass, useBeats } from "./motion.js";

export const Count = forwardRef(function Count({ group: raw, own }, headingRef) {
  const group = knownGroup(raw);
  const yours = own ? onlyYours(own, group) : [];
  const reached = useBeats(3, { play: true, gap: 300 });
  return (
    <section className="cata-count">
      <h1 ref={headingRef} tabIndex={-1} className="cata-h1">
        Esto encontró la sala
      </h1>
      <p className="cata-hint">Si hay pantalla, mírala.</p>
      <div className={beatClass(1, reached)}>
        <GroupPicture group={group} level={1} />
      </div>
      <div className={beatClass(2, reached)}>
        <Own own={own} group={group} level={1} />
        {yours.map((word) => (
          <p key={word} className="cata-count-only">
            Solo tú encontraste {group.vocabulary === "rueda" ? labelOf(word) : word}.
          </p>
        ))}
      </div>
      <p className={`cata-reveal-part ${beatClass(3, reached)}`}>En un momento sabremos qué café era.</p>
    </section>
  );
});
