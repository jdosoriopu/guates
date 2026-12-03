import React, { useId } from "react";
import { decimal } from "./guest-logic.js";
import { barsFor } from "./room-logic.js";

export const SCALES = [
  ["sweetness", "Dulzor"],
  ["acidity", "Acidez"],
  ["body", "Cuerpo"],
];

export function Region({ title, level, className = "", children }) {
  const id = useId();
  const Heading = `h${level + 1}`;
  return (
    <section className={`cata-reveal-part ${className}`.trim()} aria-labelledby={id}>
      <Heading id={id} className="cata-h3">
        {title}
      </Heading>
      {children}
    </section>
  );
}

export function GroupPicture({ group, level, size = "phone" }) {
  if (group.people === 0) return <p className="cata-reveal-part">Nadie alcanzó a anotar este café.</p>;
  // The room screen is a presentation: only the most chosen words, so the whole picture fits without scrolling.
  const { shown, more } = size === "room" ? barsFor(group) : { shown: group.words, more: 0 };
  const Subheading = `h${level + 2}`;
  return (
    <Region
      level={level}
      className={`cata-group cata-group--${size}`}
      title={`Lo que encontró el grupo (${group.people} ${group.people === 1 ? "persona" : "personas"})`}
    >
      {shown.length > 0 && (
        <ul className="cata-bars">
          {shown.map(({ word, count }) => (
            <li key={word}>
              <span className="cata-bar-word">{word}</span>
              <span className="cata-bar" aria-hidden="true">
                <span style={{ width: `${(count / group.people) * 100}%` }} />
              </span>
              <span className="cata-bar-count">{count}</span>
            </li>
          ))}
        </ul>
      )}
      {more > 0 && <p className="cata-bars-more">y {more} {more === 1 ? "palabra más" : "palabras más"}</p>}
      {group.surprises.length > 0 && (
        <div className="cata-surprises">
          <Subheading className="cata-surprises-title">Solo una persona encontró…</Subheading>
          <ul className="cata-surprises-words">
            {group.surprises.map((word) => (
              <li key={word}>{word}</li>
            ))}
          </ul>
        </div>
      )}
      <dl className="cata-averages">
        {SCALES.filter(([k]) => group[k] != null).map(([k, label]) => (
          <div key={k}>
            <dt>{label}</dt>
            <dd>{decimal(group[k])}</dd>
          </div>
        ))}
        {group.liking != null && (
          <div>
            <dt>Qué tanto gustó</dt>
            <dd>{decimal(group.liking)} de 5</dd>
          </div>
        )}
      </dl>
    </Region>
  );
}
