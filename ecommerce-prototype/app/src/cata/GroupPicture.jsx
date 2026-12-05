import React, { useId } from "react";
import { decimal } from "./guest-logic.js";
import { Flavour } from "./Flavour.jsx";
import { MomentStrips } from "./MomentStrips.jsx";
import { STAGE_COPY } from "./stages.js";
import { entryOf, familyBars, fillOf, knownGroup, labelOf } from "./wheel-logic.js";
import "./group-picture.css";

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

const width = (count, people) => `${(count / people) * 100}%`;

function WordBars({ group }) {
  if (group.words.length === 0) return null;
  return (
    <ul className="cata-bars">
      {group.words.map(({ word, count }) => (
        <li key={word}>
          <span className="cata-bar-word">{word}</span>
          <span className="cata-bar" aria-hidden="true">
            <span style={{ width: width(count, group.people) }} />
          </span>
          <span className="cata-bar-count">{count}</span>
        </li>
      ))}
    </ul>
  );
}

function FamilyBars({ group }) {
  const { shown } = familyBars(group, { limit: 9 });
  if (shown.length === 0) return null;
  return (
    <ul className="cata-bars cata-bars--families">
      {shown.map(({ id, count, words }) => (
        <li key={id}>
          <span className="cata-bar-word">{entryOf(id).name}</span>
          <span className="cata-bar" aria-hidden="true">
            <span style={{ width: width(count, group.people), background: fillOf(id).background }} />
          </span>
          <span className="cata-bar-count">{count}</span>
          {words.length > 0 && <span className="cata-bar-top">{words.map((w) => `${labelOf(w.id)} ${w.count}`).join(", ")}</span>}
        </li>
      ))}
    </ul>
  );
}

export const surpriseText = (id, moment) => (moment ? `${labelOf(id)}, en ${STAGE_COPY[moment].name.toLowerCase()}` : labelOf(id));

export function GroupPicture({ group: raw, level }) {
  const group = knownGroup(raw);
  if (group.people === 0) return <p className="cata-reveal-part">Nadie alcanzó a anotar este café.</p>;
  const Subheading = `h${level + 2}`;
  const wheel = group.vocabulary === "rueda";
  return (
    <Region
      level={level}
      title={`Lo que encontró el grupo (${group.people} ${group.people === 1 ? "persona" : "personas"})`}
    >
      {group.moments ? (
        <MomentStrips moments={group.moments} hidden={group.surprises} />
      ) : wheel ? (
        <FamilyBars group={group} />
      ) : (
        <WordBars group={group} />
      )}
      {group.surprises.length > 0 && (
        <div className="cata-surprises">
          <Subheading className="cata-surprises-title">Solo una persona encontró…</Subheading>
          {wheel ? (
            <ul className="cata-surprises-flavours">
              {group.surprises.map((id) => (
                <Flavour key={id} id={id} as="li">
                  {surpriseText(id, group.surpriseMoments?.[id])}
                </Flavour>
              ))}
            </ul>
          ) : (
            <ul className="cata-surprises-words">
              {group.surprises.map((word) => (
                <li key={word}>{word}</li>
              ))}
            </ul>
          )}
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
