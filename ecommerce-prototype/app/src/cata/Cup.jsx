import React from "react";
import { cupText, cupWedges } from "./wheel-logic.js";
import "./wheel.css";

const C = 32;
const R = 28;
// A turn of 0 is the top of the cup; turns run clockwise.
const point = (turn) => {
  const a = turn * 2 * Math.PI - Math.PI / 2;
  return `${C + R * Math.cos(a)} ${C + R * Math.sin(a)}`;
};

export function Cup({ ids, size = 64 }) {
  const wedges = cupWedges(ids);
  return (
    <svg className="cata-cup" width={size} height={size} viewBox="0 0 64 64" role="img" aria-label={cupText(ids)}>
      {wedges.length === 0 && <circle cx={C} cy={C} r={R} fill="var(--crema-de-papel)" />}
      {wedges.length === 1 && <circle cx={C} cy={C} r={R} fill={wedges[0].color} />}
      {wedges.length > 1 &&
        wedges.map((w) => (
          <path
            key={w.id}
            d={`M${C} ${C}L${point(w.from)}A${R} ${R} 0 ${w.to - w.from > 0.5 ? 1 : 0} 1 ${point(w.to)}Z`}
            fill={w.color}
            stroke="var(--cafe-de-origen)"
            strokeWidth="1.5"
            strokeLinejoin="round"
          />
        ))}
      <circle cx={C} cy={C} r={R} fill="none" stroke="var(--cafe-de-origen)" strokeWidth="3" />
    </svg>
  );
}
