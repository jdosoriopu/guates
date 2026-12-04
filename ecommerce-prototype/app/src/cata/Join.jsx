import React, { forwardRef, useState } from "react";
import { Illustration } from "./Illustration.jsx";
import { Logo } from "./Logo.jsx";

// The brand block that opens the join and waiting screens.
export function Welcome({ hand }) {
  return (
    <div className="cata-welcome">
      <Logo className="cata-room-logo cata-welcome-logo" />
      <span className="cata-welcome-art" aria-hidden="true">
        <Illustration name="granos" color="cafe-de-origen" size={96} />
      </span>
      <p className="cata-hand">{hand}</p>
    </div>
  );
}

export const Join = forwardRef(function Join({ name, notice, onJoin }, headingRef) {
  const [value, setValue] = useState("");
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  const submit = async (event) => {
    event.preventDefault();
    if (!value.trim()) return setError("Escribe tu nombre para entrar.");
    setBusy(true);
    setError(null);
    try {
      await onJoin(value.trim());
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  return (
    <section>
      {notice && <p className="cata-notice">{notice}</p>}
      <Welcome hand="¿listo para catar?" />
      <h1 ref={headingRef} tabIndex={-1} className="cata-h1">
        {name}
      </h1>
      <form className="cata-join" onSubmit={submit} noValidate>
        <label htmlFor="join-name" className="cata-scale-label">
          Tu nombre
        </label>
        <input
          id="join-name"
          className="cata-input"
          autoComplete="given-name"
          maxLength={40}
          value={value}
          aria-describedby="join-hint"
          aria-invalid={error ? true : undefined}
          onChange={(e) => setValue(e.target.value)}
        />
        <p id="join-hint" className="cata-hint">
          Solo usamos tu nombre para esta cata.
        </p>
        {error && (
          <p className="cata-error" role="alert">
            {error}
          </p>
        )}
        <button type="submit" className="g-btn g-btn-primary" disabled={busy}>
          Entrar
        </button>
      </form>
    </section>
  );
});
