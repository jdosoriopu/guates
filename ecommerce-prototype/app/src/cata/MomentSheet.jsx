import React, { forwardRef, useEffect, useRef, useState } from "react";
import { STAGES } from "../../generated/cata-stages.js";
import { CoffeeTabs } from "./CoffeeTabs.jsx";
import { Illustration } from "./Illustration.jsx";
import { draftKey, tabCups } from "./moment-logic.js";
import { DONE } from "./sheet-steps.js";
import { STAGE_COPY, listoLabel } from "./stages.js";
import { WheelStep } from "./WheelStep.jsx";
import "./moments.css";

const STATUS = { saving: "Guardando…", saved: "Guardado" };
const PARTS = STAGES.slice(0, -1);
const MOMENT = { ground: "crema-de-papel", ink: "cafe-de-origen" };
const PANEL = "cata-moment-panel";

// The progress mark, one part per stage up to the cierre, and the stage's name, shared by the moments and the cierre.
export function StageMark({ stage }) {
  const copy = STAGE_COPY[stage];
  const index = PARTS.indexOf(stage);
  return (
    <>
      <span className="cata-moment-parts" aria-hidden="true">
        {PARTS.map((s, i) => (
          <span key={s} className={`cata-moment-part${i <= index ? " is-on" : ""}`} />
        ))}
      </span>
      <div className="cata-moment-title">
        <h1 className="cata-step-count">
          {copy.name}
          {copy.gloss && <span className="cata-moment-gloss"> · {copy.gloss}</span>}
        </h1>
        <span className="cata-moment-of">
          <span className="g-visually-hidden">Etapa </span>
          {index + 1} de {PARTS.length}
        </span>
      </div>
    </>
  );
}

export const MomentSheet = forwardRef(function MomentSheet(
  { stage, coffees, drafts, done, arrived, status, message, onPicks, onDone },
  headingRef,
) {
  const [current, setCurrent] = useState(coffees[0]?.position ?? 1);
  const [notice, setNotice] = useState(arrived ? `Empezamos: ${STAGE_COPY[stage].name.toLowerCase()}.` : "");
  const moved = useRef(false);
  const copy = STAGE_COPY[stage];
  const look = done ? DONE : MOMENT;
  const cups = tabCups(coffees, drafts, stage);
  const picks = drafts.get(draftKey(current, stage)).words;
  const anyPick = cups.some((c) => c.picks.length > 0);
  const at = coffees.findIndex((c) => c.position === current);
  const prev = coffees[at - 1]?.position;
  const next = coffees[at + 1]?.position;

  // Guest.jsx focuses the question when the stage arrives; here it follows the guest's own moves with the buttons.
  // The tabs keep focus on themselves, as a tab list should.
  useEffect(() => {
    if (moved.current) headingRef?.current?.focus();
    moved.current = false;
  }, [current, done, headingRef]);

  const go = (position) => {
    if (position === current) return headingRef?.current?.focus();
    moved.current = true;
    setCurrent(position);
  };
  // A tap, click, Enter or Space chooses the coffee and takes focus to its question; arrow keys only select it.
  const select = (position, { chosen = false } = {}) => (chosen ? go(position) : setCurrent(position));
  const finish = (value) => {
    moved.current = true;
    onDone(value);
  };
  const heading = (text) => (
    <h2 ref={headingRef} tabIndex={-1} className="cata-step-question">
      {text}
    </h2>
  );

  return (
    <section
      className={`cata-step cata-moment${done ? " cata-step--done" : ""}`}
      style={{ "--step-ground": `var(--${look.ground})`, "--step-ink": `var(--${look.ink})` }}
      onPointerDown={() => notice && setNotice("")}
      onKeyDown={() => notice && setNotice("")}
    >
      <header className="cata-moment-top">
        <StageMark stage={stage} />
        <p role="status" className="cata-moment-notice">
          {notice}
        </p>
        {!done && <CoffeeTabs cups={cups} current={current} onSelect={select} label="Cafés" panelId={PANEL} />}
      </header>

      {done ? (
        <div className="cata-step-slide cata-step-done">
          <span className="cata-done-art" aria-hidden="true">
            <Illustration name="cafetera" color={DONE.accent} size={144} />
          </span>
          {heading("Listo.")}
          <p className="cata-hand">{DONE.hand}</p>
          <p>Puedes cambiar tus respuestas hasta que empecemos lo que sigue.</p>
        </div>
      ) : (
        <div id={PANEL} role="tabpanel" aria-labelledby={`cata-tab-${current}`} className="cata-step-slide cata-moment-body">
          <p className="cata-hand">{copy.hand}</p>
          {heading(copy.question(current))}
          {copy.note && <p className="cata-moment-note">{copy.note}</p>}
          <WheelStep key={current} picks={picks} onChange={(words) => onPicks(current, words)} />
        </div>
      )}

      <footer className="cata-step-actions">
        <p className="cata-status" role="status">
          {message ?? STATUS[status] ?? ""}
        </p>
        <div className="cata-step-buttons">
          {done ? (
            <button type="button" className="cata-btn cata-btn--secondary" onClick={() => finish(false)}>
              Cambiar mis respuestas
            </button>
          ) : (
            <>
              {prev !== undefined && (
                <button type="button" className="cata-btn cata-btn--secondary" onClick={() => go(prev)}>
                  <span aria-hidden="true">← </span>Café {prev}
                </button>
              )}
              {next !== undefined ? (
                <button type="button" className="cata-btn cata-btn--primary" onClick={() => go(next)}>
                  Café {next}
                  <span aria-hidden="true"> →</span>
                </button>
              ) : (
                <button type="button" className="cata-btn cata-btn--primary" disabled={!anyPick} onClick={() => finish(true)}>
                  {listoLabel(stage)}
                </button>
              )}
            </>
          )}
        </div>
      </footer>
    </section>
  );
});
