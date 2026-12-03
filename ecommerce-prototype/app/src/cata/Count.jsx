import React, { forwardRef } from "react";
import { onlyYours } from "./guest-logic.js";
import { GroupPicture } from "./GroupPicture.jsx";
import { Own } from "./RevealCard.jsx";

export const Count = forwardRef(function Count({ position, group, own }, headingRef) {
  const yours = own ? onlyYours(own, group) : [];
  return (
    <section className="cata-count" data-position={position}>
      <h1 ref={headingRef} tabIndex={-1} className="cata-h1">
        Esto encontró la sala
      </h1>
      <p className="cata-hint">Si hay pantalla, mírala.</p>
      <GroupPicture group={group} level={1} />
      <Own own={own} group={group} level={1} />
      {yours.map((word) => (
        <p key={word} className="cata-count-only">
          Solo tú encontraste {word}.
        </p>
      ))}
      <p className="cata-reveal-part">En un momento sabremos qué café era.</p>
    </section>
  );
});
