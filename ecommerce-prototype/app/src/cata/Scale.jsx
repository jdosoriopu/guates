import React, { useId, useRef } from "react";

const VALUES = [1, 2, 3, 4, 5];

// A radio group drawn as five coffee beans; arrows move the choice, tapping the chosen value again clears it.
// The two ends carry their meaning in their names ("1, suave"), since the printed ends below are only visual.
// labelHidden keeps the name for screen readers when a heading above already says it.
export function Scale({ label, labelHidden = false, hint, low, high, value, onChange }) {
  const labelId = useId();
  const hintId = useId();
  const buttons = useRef([]);

  const move = (event, index) => {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
    if (!step) return;
    event.preventDefault();
    const next = (index + step + VALUES.length) % VALUES.length;
    onChange(VALUES[next]);
    buttons.current[next]?.focus();
  };

  return (
    <div className="cata-scale cata-scale--beans">
      <p id={labelId} className={labelHidden ? "g-visually-hidden" : "cata-scale-label"}>
        {label}
      </p>
      {hint && (
        <p id={hintId} className="cata-step-hint">
          {hint}
        </p>
      )}
      <div role="radiogroup" aria-labelledby={labelId} aria-describedby={hint ? hintId : undefined} className="cata-scale-row">
        {VALUES.map((n, i) => {
          const checked = value === n;
          return (
            <button
              key={n}
              ref={(el) => (buttons.current[i] = el)}
              type="button"
              role="radio"
              aria-checked={checked}
              aria-label={[n, i === 0 ? low : i === VALUES.length - 1 ? high : null].filter(Boolean).join(", ")}
              tabIndex={checked || (value == null && i === 0) ? 0 : -1}
              className={`cata-bean${value != null && n <= value ? " is-on" : ""}`}
              onClick={() => onChange(checked ? null : n)}
              onKeyDown={(e) => move(e, i)}
            />
          );
        })}
      </div>
      {(low || high) && (
        <p className="cata-scale-ends" aria-hidden="true">
          <span>{low}</span>
          <span>{high}</span>
        </p>
      )}
    </div>
  );
}
