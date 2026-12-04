import React from "react";
import { Illustration } from "./Illustration.jsx";
import { Logo } from "./Logo.jsx";
import { useBeats } from "./motion.js";
import { revealText } from "./RevealCard.jsx";
import { finaleParts } from "./room-logic.js";

function Thanks() {
  return (
    <div className="cata-room cata-room--over">
      <Logo />
      <h1 className="cata-room-title">Gracias por catar con Guates</h1>
      <p className="cata-room-hand">Donde empieza otro mapa del café</p>
    </div>
  );
}

function Favourite({ coffees }) {
  return (
    <div className="cata-room cata-room--finale">
      <h1 className="cata-room-title">El favorito de la sala</h1>
      <ul className="cata-room-favourites">
        {coffees.map(({ position, identity }) => {
          const { look, name } = revealText(identity);
          return (
            <li key={position} style={{ background: `var(--${look.tone})`, color: `var(--${look.ink})` }}>
              <Illustration name={look.art} color={look.artInk} size="min(18vw, 32vh)" title={name} />
              <p className="cata-room-name">{name}</p>
              {look.name != null && <p className="cata-room-detail">{identity.name}</p>}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function Word({ word }) {
  return (
    <div className="cata-room cata-room--finale">
      <h1 className="cata-room-title">La palabra de la noche</h1>
      <p className="cata-room-night-word">{word.word}</p>
    </div>
  );
}

function Surprises({ words }) {
  return (
    <div className="cata-room cata-room--finale">
      <h1 className="cata-room-title">Las sorpresas</h1>
      <ul className="cata-room-surprise-cards">
        {words.map((word) => (
          <li key={word}>{word}</li>
        ))}
      </ul>
    </div>
  );
}

// One part at a time: the beat number is the part on screen, and a screen that did not see the end lands on the thanks.
export function RoomFinale({ finale, play }) {
  const parts = finaleParts(finale);
  const reached = useBeats(parts.length, { play, gap: 4000 });
  const part = parts[Math.max(reached, 1) - 1];
  const view = {
    favourite: () => <Favourite coffees={finale.favourite} />,
    word: () => <Word word={finale.word} />,
    surprises: () => <Surprises words={finale.surprises} />,
    thanks: () => <Thanks />,
  }[part];
  return (
    <div key={part} className={play ? "cata-room-part is-in" : undefined}>
      {view()}
    </div>
  );
}
