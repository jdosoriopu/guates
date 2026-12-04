import React, { forwardRef, useEffect, useRef, useState } from "react";
import { CoffeeTabs } from "./CoffeeTabs.jsx";
import { hasContent } from "./drafts.js";
import { Illustration } from "./Illustration.jsx";
import { draftKey, tabCups } from "./moment-logic.js";
import { StageMark } from "./MomentSheet.jsx";
import { FeelFields, LikingFields, QUESTIONS } from "./Sheet.jsx";
import { DONE, STEPS } from "./sheet-steps.js";
import "./moments.css";

const STATUS = { saving: "Guardando…", saved: "Guardado" };
const CIERRE_STEPS = STEPS.filter((s) => s.key === "feel" || s.key === "liking");
const PANEL = "cata-cierre-panel";

export const CierreSheet = forwardRef(function CierreSheet(
  { total, coffees, drafts, done, arrived, status, message, onChange, onDone },
  headingRef,
) {
  const [current, setCurrent] = useState(coffees[0]?.position ?? 1);
  const [step, setStep] = useState(0);
  const [notice, setNotice] = useState(arrived ? "Empezamos: cierre." : "");
  const moved = useRef(false);
  const look = done ? DONE : CIERRE_STEPS[step];
  const answers = drafts.get(draftKey(current));
  const anyAnswer = coffees.some((c) => hasContent(drafts.get(draftKey(c.position))));
  const next = current < total ? current + 1 : null;

  // Guest.jsx focuses the question when the cierre arrives; here it follows the guest's own moves.
  useEffect(() => {
    if (moved.current) headingRef?.current?.focus();
    moved.current = false;
  }, [current, step, done, headingRef]);

  const open = (position, { focus = true } = {}) => {
    if (position === current) return focus && headingRef?.current?.focus();
    moved.current = focus;
    setCurrent(position);
    setStep(0);
  };
  // A tap, click, Enter or Space chooses the coffee and takes focus to its question; arrow keys only select it.
  const select = (position, { chosen = false } = {}) => open(position, { focus: chosen });
  const toStep = (n) => {
    moved.current = true;
    setStep(n);
  };
  const finish = (value) => {
    moved.current = true;
    if (!value) setStep(0);
    onDone(value);
  };
  const heading = (text) => (
    <h2 ref={headingRef} tabIndex={-1} className="cata-step-question">
      {text}
    </h2>
  );
  const change = (patch) => onChange(current, patch);

  return (
    <section
      className={`cata-step cata-moment cata-step--${done ? "done" : look.key}`}
      style={{ "--step-ground": `var(--${look.ground})`, "--step-ink": `var(--${look.ink})` }}
      onPointerDown={() => notice && setNotice("")}
      onKeyDown={() => notice && setNotice("")}
    >
      <header className="cata-moment-top">
        <StageMark stage="cierre" />
        <p role="status" className="cata-moment-notice">
          {notice}
        </p>
        {!done && <CoffeeTabs cups={tabCups(coffees, drafts, null)} current={current} onSelect={select} label="Cafés" panelId={PANEL} />}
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
          <p className="cata-hand">{look.hand}</p>
          {heading(QUESTIONS[look.key])}
          {look.key === "feel" ? <FeelFields answers={answers} onChange={change} /> : <LikingFields answers={answers} onChange={change} />}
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
          ) : step === 0 ? (
            <button type="button" className="cata-btn cata-btn--primary" onClick={() => toStep(1)}>
              {look.next}
            </button>
          ) : (
            <>
              <button type="button" className="cata-btn cata-btn--secondary" onClick={() => toStep(0)}>
                Atrás
              </button>
              {next !== null ? (
                <button type="button" className="cata-btn cata-btn--primary" onClick={() => open(next)}>
                  Café {next}
                  <span aria-hidden="true"> →</span>
                </button>
              ) : (
                <button type="button" className="cata-btn cata-btn--primary" disabled={!anyAnswer} onClick={() => finish(true)}>
                  Listo
                </button>
              )}
            </>
          )}
        </div>
      </footer>
    </section>
  );
});
