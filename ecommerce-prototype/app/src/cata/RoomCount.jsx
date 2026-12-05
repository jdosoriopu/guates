import React from "react";
import { Beans } from "./Beans.jsx";
import { Flavour } from "./Flavour.jsx";
import { SCALES, surpriseText } from "./GroupPicture.jsx";
import { MOMENTS } from "../../generated/cata-stages.js";
import { MomentStrips } from "./MomentStrips.jsx";
import { decimal } from "./guest-logic.js";
import { beatClass, useBeats } from "./motion.js";
import { answeredBy, barsFor, beansFor } from "./room-logic.js";
import { entryOf, familyBars, fillOf, knownGroup, labelOf } from "./wheel-logic.js";

const FEEL = [...SCALES, ["liking", "Gustó"]];

const MOMENT_ROWS = MOMENTS.length;

function Feel({ group, feel, className }) {
  return (
    <dl className={`cata-room-feel ${className}`}>
      {feel.map(([k, label]) => (
        <div key={k}>
          <dt>{label}</dt>
          <dd>
            <Beans total={5} filled={beansFor(group[k])} />
            <span className="cata-room-feel-number">{decimal(group[k])}</span>
          </dd>
        </div>
      ))}
    </dl>
  );
}

// A cata by moments: one strip per moment from fragancia to frío, then the surprises with their moment, then how it felt.
function RoomMoments({ position, group, play }) {
  const surprise = group.surprises.length > 0;
  const feel = FEEL.filter(([k]) => group[k] != null);
  const nobody = group.people === 0;
  const count = nobody ? 0 : MOMENT_ROWS + (surprise ? 1 : 0) + (feel.length > 0 ? 1 : 0);
  const reached = useBeats(count, { play, gap: 1100 });
  const beat = (n) => (play ? beatClass(n, reached) : "");

  return (
    <div className="cata-room cata-room--count cata-room--moments">
      <header className="cata-room-moments-head">
        <div>
          <p className="cata-room-session">Café {position}</p>
          <h1 className="cata-room-title">Lo que encontró la sala</h1>
        </div>
        {!nobody && (
          <p className="cata-room-people">
            {group.people} {group.people === 1 ? "persona" : "personas"}
          </p>
        )}
      </header>
      {nobody ? (
        <p className="cata-room-lead">Nadie alcanzó a anotar este café.</p>
      ) : (
        <>
          <MomentStrips moments={group.moments} hidden={group.surprises} size="room" beat={(i) => beat(i + 1)} />
          <div className="cata-room-moments-foot">
            {surprise && (
              <div className={`cata-room-surprise ${beat(MOMENT_ROWS + 1)}`}>
                <h2 className="cata-room-surprise-lead">Solo una persona encontró…</h2>
                <ul className="cata-room-surprise-words cata-room-surprise-words--flavours">
                  {group.surprises.map((id) => (
                    <Flavour key={id} id={id} as="li">
                      {surpriseText(id, group.surpriseMoments?.[id])}
                    </Flavour>
                  ))}
                </ul>
              </div>
            )}
            {feel.length > 0 && <Feel group={group} feel={feel} className={beat(count)} />}
          </div>
        </>
      )}
    </div>
  );
}

export function RoomCount({ position, group: raw, play }) {
  const group = knownGroup(raw);
  const Count = group.moments ? RoomMoments : RoomWords;
  return <Count position={position} group={group} play={play} />;
}

function RoomWords({ position, group, play }) {
  const wheel = group.vocabulary === "rueda";
  const { shown, more } = wheel ? familyBars(group, { limit: 6, words: 2, hideSurprises: true }) : barsFor(group);
  const surprise = group.surprises.length > 0;
  const feel = FEEL.filter(([k]) => group[k] != null);
  const nobody = group.people === 0;
  const count = nobody ? 0 : shown.length + (surprise ? 1 : 0) + (feel.length > 0 ? 1 : 0);
  // A bar fills in --cata-stage (900 ms); the next beat starts after it, so a full count runs about 8 s.
  const reached = useBeats(count, { play, gap: 1100 });
  // A screen that did not see the change happen shows the picture as it stands, with no entrance at all.
  const beat = (n) => (play ? beatClass(n, reached) : "");
  // The bars are listed most chosen first but arrive least chosen first.
  const barBeat = (i) => beat(shown.length - i);

  return (
    <div className="cata-room cata-room--count">
      <div className="cata-room-found">
        <p className="cata-room-session">Café {position}</p>
        <h1 className="cata-room-title">Lo que encontró la sala</h1>
        {nobody && <p className="cata-room-lead">Nadie alcanzó a anotar este café.</p>}
        {!nobody && count === 0 && <p className="cata-room-lead">{answeredBy(group.people)}</p>}
        {shown.length > 0 && !wheel && (
          <ul className="cata-room-bars" aria-label="Palabras de la sala">
            {shown.map(({ word, count: n }, i) => (
              <li key={word} className={`${barBeat(i)}${i === 0 ? " is-top" : ""}`}>
                <span className="cata-room-bar-word">{word}</span>
                <span className="cata-room-bar" aria-hidden="true">
                  <span style={{ width: `${(n / group.people) * 100}%` }} />
                </span>
                <span className="cata-room-bar-count">{n}</span>
              </li>
            ))}
          </ul>
        )}
        {shown.length > 0 && wheel && (
          <ul className="cata-room-bars cata-room-bars--families" aria-label="Familias de la sala">
            {shown.map(({ id, count: n, words }, i) => (
              <li key={id} className={barBeat(i)}>
                <span className="cata-room-bar-word">
                  <span className="cata-room-bar-family">{entryOf(id).name}</span>
                  {words.length > 0 && (
                    <>
                      {" "}
                      <span className="cata-room-bar-top">{words.map((w) => `${labelOf(w.id)} ${w.count}`).join(", ")}</span>
                    </>
                  )}
                </span>
                <span className="cata-room-bar" aria-hidden="true">
                  <span style={{ width: `${(n / group.people) * 100}%`, background: fillOf(id).background }} />
                </span>
                <span className="cata-room-bar-count">{n}</span>
              </li>
            ))}
          </ul>
        )}
        {more > 0 && (
          <p className={`cata-room-more ${beat(shown.length)}`}>
            y {more} {wheel ? (more === 1 ? "familia más" : "familias más") : more === 1 ? "palabra más" : "palabras más"}
          </p>
        )}
      </div>
      {!nobody && (
        <div className="cata-room-side">
          {surprise && (
            <div className={`cata-room-surprise ${beat(shown.length + 1)}`}>
              <h2 className="cata-room-surprise-lead">Solo una persona encontró…</h2>
              <ul className={`cata-room-surprise-words${wheel ? " cata-room-surprise-words--flavours" : ""}`}>
                {group.surprises.map((word) => (wheel ? <Flavour key={word} id={word} as="li" /> : <li key={word}>{word}</li>))}
              </ul>
            </div>
          )}
          {feel.length > 0 && <Feel group={group} feel={feel} className={beat(count)} />}
        </div>
      )}
    </div>
  );
}
