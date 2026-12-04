import React, { useEffect, useRef, useState } from "react";
import { MAX_PICKS, WHEEL, mostPrecise } from "../../generated/cata-wheel.js";
import { Cup } from "./Cup.jsx";
import { FamilySheet } from "./FamilySheet.jsx";
import { Flavour } from "./Flavour.jsx";
import { entryOf, fillOf, labelOf } from "./wheel-logic.js";

const CROSS = (
  <svg className="cata-wheel-cross" viewBox="0 0 16 16" aria-hidden="true">
    <path d="M4 4l8 8M12 4l-8 8" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
  </svg>
);

const tileName = (name, count) => (count === 0 ? name : `${name}, ${count} ${count === 1 ? "elegida" : "elegidas"}`);

export function WheelStep({ picks, onChange }) {
  const [open, setOpen] = useState(null);
  const [said, setSaid] = useState("");
  const tiles = useRef({});
  const trayRef = useRef(null);
  const trayHeading = useRef(null);
  const refocus = useRef(null);
  const shown = mostPrecise(picks);

  const toggle = (id) => {
    if (picks.includes(id)) onChange(picks.filter((p) => p !== id));
    else if (picks.length < MAX_PICKS) onChange([...picks, id]);
  };

  const close = () => {
    const family = open;
    setOpen(null);
    tiles.current[family]?.focus();
  };

  const remove = (id, index) => {
    refocus.current = index;
    setSaid(`${labelOf(id)}, quitada`);
    onChange(picks.filter((p) => p !== id));
  };

  // The removed pill took the focus with it: hand it to the pill now in its place, or to the tray's heading.
  useEffect(() => {
    if (refocus.current == null) return;
    const pills = trayRef.current.querySelectorAll("button");
    (pills[Math.min(refocus.current, pills.length - 1)] ?? trayHeading.current).focus();
    refocus.current = null;
  });

  return (
    <div className="cata-wheel">
      <p className="cata-step-hint">Abre la familia que más se le parezca y toca todo lo que encuentres. No hay respuestas malas.</p>
      <div className="cata-wheel-families">
        {WHEEL.map((f) => {
          const count = shown.filter((id) => entryOf(id).family === f.id).length;
          return (
            <button
              key={f.id}
              ref={(el) => (tiles.current[f.id] = el)}
              type="button"
              className="cata-wheel-family"
              style={fillOf(f.id)}
              aria-label={tileName(f.name, count)}
              onClick={() => setOpen(f.id)}
            >
              <span>{f.name}</span>
              {count > 0 && (
                <span className="cata-wheel-count" aria-hidden="true">
                  {count}
                </span>
              )}
            </button>
          );
        })}
      </div>

      <div className="cata-wheel-tray">
        <Cup ids={picks} />
        <div className="cata-wheel-tray-side">
          <h3 ref={trayHeading} tabIndex={-1} className="cata-wheel-tray-title">
            Tu taza
          </h3>
          <div ref={trayRef} className="cata-wheel-tray-words">
            {shown.length === 0 && <p className="cata-wheel-empty">Todavía vacía. Sin afán.</p>}
            {shown.map((id, i) => (
              <Flavour key={id} id={id} as="button" type="button" className="cata-wheel-pill" aria-label={`Quitar ${labelOf(id)}`} onClick={() => remove(id, i)}>
                {labelOf(id)}
                {CROSS}
              </Flavour>
            ))}
          </div>
        </div>
      </div>
      <p className="g-visually-hidden" role="status">
        {said}
      </p>

      <p className="cata-wheel-credit">Basada en la Rueda de Sabores del Catador de Café, SCA y World Coffee Research.</p>

      {open && <FamilySheet family={WHEEL.find((f) => f.id === open)} picks={picks} onToggle={toggle} onClose={close} />}
    </div>
  );
}
