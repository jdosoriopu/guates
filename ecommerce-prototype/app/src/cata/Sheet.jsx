import React, { forwardRef } from "react";
import { hasContent } from "./drafts.js";
import { Scale } from "./Scale.jsx";

const SCALES = [
  { key: "sweetness", label: "Dulzor", hint: "Qué tan dulce se siente, sin azúcar.", low: "suave", high: "intenso" },
  { key: "acidity", label: "Acidez", hint: "Ese brillo fresco, como el de una fruta.", low: "suave", high: "intensa" },
  { key: "body", label: "Cuerpo", hint: "Qué tan pesado se siente en la boca: como agua o como leche.", low: "ligero", high: "denso" },
];

const STATUS = { saving: "Guardando…", saved: "Guardado", offline: "Sin conexión, lo guardamos en tu teléfono" };

export const Sheet = forwardRef(function Sheet({ position, total, words, answers, status, onChange }, headingRef) {
  const toggle = (word) =>
    onChange({ words: answers.words.includes(word) ? answers.words.filter((w) => w !== word) : [...answers.words, word] });

  return (
    <section className="cata-sheet">
      <h1 ref={headingRef} tabIndex={-1} className="cata-h1">
        Café {position} de {total}
      </h1>

      <section className="cata-question" aria-labelledby="q-words">
        <h2 id="q-words" className="cata-h2">
          ¿A qué te huele y a qué te sabe?
        </h2>
        <p className="cata-hint">Toca todo lo que encuentres. No hay respuestas malas.</p>
        <div className="cata-chips">
          {words.map((word) => (
            <button key={word} type="button" className="cata-chip" aria-pressed={answers.words.includes(word)} onClick={() => toggle(word)}>
              {word}
            </button>
          ))}
        </div>
      </section>

      <section className="cata-question" aria-labelledby="q-feel">
        <h2 id="q-feel" className="cata-h2">
          ¿Cómo lo sientes?
        </h2>
        {SCALES.map((s) => (
          <Scale key={s.key} {...s} value={answers[s.key]} onChange={(v) => onChange({ [s.key]: v })} />
        ))}
      </section>

      <section className="cata-question">
        <Scale label="¿Qué tanto te gustó?" value={answers.liking} onChange={(v) => onChange({ liking: v })} />
      </section>

      <section className="cata-question">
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
      </section>

      <p className="cata-status" role="status">
        {STATUS[status] ?? ""}
      </p>
      {answers.done ? (
        <p className="cata-notice">Listo. Puedes cambiar tus respuestas hasta que revelemos el café.</p>
      ) : (
        <button type="button" className="g-btn g-btn-primary cata-done" disabled={!hasContent(answers)} onClick={() => onChange({ done: true })}>
          Listo
        </button>
      )}
    </section>
  );
});
