import React, { forwardRef, useEffect, useRef, useState } from "react";
import { hasContent } from "./drafts.js";
import { Illustration } from "./Illustration.jsx";
import { Scale } from "./Scale.jsx";
import { DONE, STEPS, firstStep } from "./sheet-steps.js";

const SCALES = [
  { key: "sweetness", label: "Dulzor", hint: "Qué tan dulce se siente, sin azúcar.", low: "suave", high: "intenso" },
  { key: "acidity", label: "Acidez", hint: "Ese brillo fresco, como el de una fruta.", low: "suave", high: "intensa" },
  { key: "body", label: "Cuerpo", hint: "Qué tan pesado se siente en la boca: como agua o como leche.", low: "ligero", high: "denso" },
];

const QUESTIONS = { words: "¿A qué te huele y a qué te sabe?", feel: "¿Cómo lo sientes?", liking: "¿Qué tanto te gustó?" };

const STATUS = { saving: "Guardando…", saved: "Guardado" };

export const Sheet = forwardRef(function Sheet({ position, total, words, answers, status, message, onChange }, headingRef) {
  const [step, setStep] = useState(() => firstStep(answers));
  const arrived = useRef(false);

  // Guest.jsx focuses the heading when the screen changes; inside the sheet each step change does it here.
  useEffect(() => {
    if (arrived.current) headingRef?.current?.focus();
    arrived.current = true;
  }, [step, headingRef]);

  const toggle = (word) =>
    onChange({ words: answers.words.includes(word) ? answers.words.filter((w) => w !== word) : [...answers.words, word] });

  const done = step === "done";
  const look = done ? DONE : STEPS[step];
  const heading = (text) => (
    <h2 ref={headingRef} tabIndex={-1} className="cata-step-question">
      {text}
    </h2>
  );

  const content = {
    words: (
      <>
        <p className="cata-step-hint">Toca todo lo que encuentres. No hay respuestas malas.</p>
        <div className="cata-chips">
          {words.map((word) => (
            <button key={word} type="button" className="cata-chip" aria-pressed={answers.words.includes(word)} onClick={() => toggle(word)}>
              {word}
            </button>
          ))}
        </div>
      </>
    ),
    feel: SCALES.map((s) => <Scale key={s.key} {...s} value={answers[s.key]} onChange={(v) => onChange({ [s.key]: v })} />),
    liking: (
      <>
        <Scale label={QUESTIONS.liking} labelHidden low="poco" high="mucho" value={answers.liking} onChange={(v) => onChange({ liking: v })} />
        <label htmlFor="q-text" className="cata-scale-label">
          Tus palabras (opcional)
        </label>
        <textarea
          id="q-text"
          className="cata-textarea"
          rows={3}
          maxLength={280}
          placeholder="Me recordó a…"
          value={answers.text}
          onChange={(e) => onChange({ text: e.target.value })}
        />
      </>
    ),
  };

  return (
    <section className={`cata-step cata-step--${done ? "done" : look.key}`} style={{ "--step-ground": `var(--${look.ground})`, "--step-ink": `var(--${look.ink})` }}>
      <header className="cata-step-top">
        <h1 className="cata-step-count">
          Café {position} de {total}
        </h1>
        <span className="cata-progress" aria-hidden="true">
          {STEPS.map((s, i) => (
            <span key={s.key} className={`cata-progress-part${done || i <= step ? " is-on" : ""}`} />
          ))}
        </span>
      </header>

      {done ? (
        <div key="done" className="cata-step-slide cata-step-done">
          <span className="cata-done-art" aria-hidden="true">
            <Illustration name="cafetera" color={DONE.accent} size={144} />
          </span>
          {heading("Listo.")}
          <p className="cata-hand">{DONE.hand}</p>
          <p>Puedes cambiar tus respuestas hasta que mostremos el resultado.</p>
        </div>
      ) : (
        <div key={look.key} className="cata-step-slide">
          <p className="cata-hand">{look.hand}</p>
          {heading(QUESTIONS[look.key])}
          {content[look.key]}
        </div>
      )}

      <footer className="cata-step-actions">
        <p className="cata-status" role="status">
          {message ?? STATUS[status] ?? ""}
        </p>
        <div className="cata-step-buttons">
          {done ? (
            <button type="button" className="cata-btn cata-btn--secondary" onClick={() => setStep(0)}>
              Cambiar mis respuestas
            </button>
          ) : (
            <>
              {step > 0 && (
                <button type="button" className="cata-btn cata-btn--secondary" onClick={() => setStep(step - 1)}>
                  Atrás
                </button>
              )}
              {step < STEPS.length - 1 ? (
                <button type="button" className="cata-btn cata-btn--primary" onClick={() => setStep(step + 1)}>
                  {look.next}
                </button>
              ) : (
                <button
                  type="button"
                  className="cata-btn cata-btn--primary"
                  disabled={!hasContent(answers)}
                  onClick={() => {
                    onChange({ done: true });
                    setStep("done");
                  }}
                >
                  {look.next}
                </button>
              )}
            </>
          )}
        </div>
      </footer>
    </section>
  );
});
