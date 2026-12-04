import React from "react";
import { MOMENTS } from "../../generated/cata-stages.js";
import { stripSegments } from "./moment-logic.js";
import { STAGE_COPY } from "./stages.js";
import { entryOf, fillOf, labelOf } from "./wheel-logic.js";
import "./moments.css";

const NOBODY = "nadie anotó";

function stripText(name, segments) {
  if (segments.length === 0) return `${name}: ${NOBODY}`;
  const parts = segments.map((s) => [`${labelOf(s.id)} ${s.count}`, s.word && labelOf(s.word)].filter(Boolean).join(", "));
  return `${name}: ${parts.join("; ")}`;
}

export function MomentStrips({ moments, hidden = [], size = "phone", beat }) {
  const byMoment = new Map(moments.map((layer) => [layer.moment, layer]));
  return (
    <ul className={`cata-strips cata-strips--${size}`} aria-label="Momentos">
      {MOMENTS.map((moment, i) => {
        const { name, gloss } = STAGE_COPY[moment];
        const segments = stripSegments(byMoment.get(moment), { hidden });
        return (
          <li key={moment} className={["cata-strip-row", beat?.(i)].filter(Boolean).join(" ")}>
            <span className="cata-strip-name" aria-hidden="true">
              {name}
              {gloss && <small>{gloss}</small>}
            </span>
            <span className="cata-strip" role="img" aria-label={stripText(name, segments)}>
              {segments.length === 0 && <span className="cata-strip-empty">{NOBODY}</span>}
              {segments.map((s) => (
                <span key={s.id} className="cata-strip-seg" style={{ ...fillOf(s.id), flexGrow: s.share }}>
                  <span className="cata-strip-text">
                    <span className="cata-strip-family">{entryOf(s.id).name} </span>
                    <span className="cata-strip-count">{s.count}</span>
                    {s.word && <span className="cata-strip-word"> {labelOf(s.word)}</span>}
                  </span>
                </span>
              ))}
            </span>
          </li>
        );
      })}
    </ul>
  );
}
