import React from "react";
import { revealText } from "./coffees.js";
import { Flavour } from "./Flavour.jsx";
import { Illustration } from "./Illustration.jsx";
import { Logo } from "./Logo.jsx";
import { useBeats } from "./motion.js";
import { nightLines } from "./night.js";
import { finaleParts } from "./room-logic.js";
import { entryOf, knownFinale, labelOf } from "./wheel-logic.js";

// The thank-you is the frame the screen rests on, so it also carries the night's facts as small lines.
function Thanks({ finale }) {
  const lines = nightLines(finale);
  const long = lines.join("").length > 400;
  return (
    <div className="cata-room cata-room--over">
      <Logo />
      <h1 className="cata-room-title">Gracias por catar con Guates</h1>
      <p className="cata-room-hand">Donde empieza otro mapa del café</p>
      {lines.length > 0 && (
        <div className="cata-room-night" data-size={long ? "long" : undefined}>
          {lines.map((line) => (
            <p key={line}>{line}</p>
          ))}
        </div>
      )}
    </div>
  );
}

// Ties share the screen: the more coffees, the smaller each card, so every one of them fits.
const favouriteLayout = (n) => (n === 1 ? { size: "one", cols: 1 } : n <= 3 ? { size: "few", cols: n } : { size: "many", cols: n <= 4 ? 2 : n <= 9 ? 3 : 4 });
const ART = { one: "min(18vw, 32vh)", few: "min(12vw, 22vh)", many: "min(4.5vw, 8vh)" };

function Favourite({ coffees }) {
  const { size, cols } = favouriteLayout(coffees.length);
  return (
    <div className="cata-room cata-room--finale">
      <h1 className="cata-room-title">El favorito de la sala</h1>
      <ul className="cata-room-favourites" data-size={size} style={{ "--cols": cols }}>
        {coffees.map(({ position, identity }) => {
          const { look, name } = revealText(identity);
          return (
            <li key={position} style={{ background: `var(--${look.tone})`, color: `var(--${look.ink})` }}>
              <Illustration name={look.art} color={look.artInk} size={ART[size]} title={name} />
              <div className="cata-room-favourite-text">
                <p className="cata-room-name">{name}</p>
                {look.name != null && <p className="cata-room-detail">{identity.name}</p>}
              </div>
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

function FamilyWord({ family }) {
  return (
    <div className="cata-room cata-room--finale">
      <h1 className="cata-room-title">La palabra de la noche</h1>
      <p className="cata-room-night-family">
        <Flavour id={family.id}>{entryOf(family.id).name}</Flavour>
        {family.word && (
          <>
            {" "}
            <span className="cata-room-night-also">sobre todo</span> <Flavour id={family.word} />
          </>
        )}
      </p>
    </div>
  );
}

// Sized by how much there is to read, not by how many words: 24 words of 24 letters still fit one screen.
const surpriseSize = (words) => {
  const letters = words.reduce((n, w) => n + w.length, 0);
  return letters <= 48 ? "large" : letters <= 150 ? "medium" : "small";
};

function Surprises({ words, wheel }) {
  return (
    <div className="cata-room cata-room--finale">
      <h1 className="cata-room-title">Las sorpresas</h1>
      <ul className="cata-room-surprise-cards" data-size={surpriseSize(wheel ? words.map(labelOf) : words)}>
        {words.map((word) => (wheel ? <Flavour key={word} id={word} as="li" /> : <li key={word}>{word}</li>))}
      </ul>
    </div>
  );
}

// One part at a time: the beat number is the part on screen, and a screen that did not see the end lands on the thanks.
export function RoomFinale({ finale: raw, play }) {
  const finale = knownFinale(raw);
  const parts = finaleParts(finale);
  const reached = useBeats(parts.length, { play, gap: 4000 });
  const part = parts[Math.max(reached, 1) - 1];
  const view = {
    favourite: () => <Favourite coffees={finale.favourite} />,
    word: () => (finale.family ? <FamilyWord family={finale.family} /> : <Word word={finale.word} />),
    surprises: () => <Surprises words={finale.surprises} wheel={"family" in finale} />,
    thanks: () => <Thanks finale={finale} />,
  }[part];
  return (
    <div key={part} className={play ? "cata-room-part is-in" : undefined}>
      {view()}
    </div>
  );
}
