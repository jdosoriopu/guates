import React, { useCallback, useEffect, useId, useRef, useState } from "react";
import { api } from "./api.js";
import { Link, navigate } from "./App.jsx";
import { CATA_STATUS, coffeesLabel, people } from "./cata-logic.js";
import { CataSetup } from "./CataSetup.jsx";
import { CataLive } from "./CataLive.jsx";

const CHIP_BG = { abierta: "verde-moriche", terminada: "cafe-de-origen" };

export function CataChip({ status }) {
  const bg = CHIP_BG[status];
  const style = bg ? { background: `var(--${bg})`, color: `var(--${window.Guates.inkFor(bg)})` } : undefined;
  return (
    <span className={`eq-chip${bg ? "" : " eq-chip--muted"}`} style={style}>
      {CATA_STATUS[status] ?? status}
    </span>
  );
}

// Destructive steps ask in place, like "Anular" on an order: the question, then a yes and a no.
export function Confirm({ message, confirmLabel, busy, onConfirm, onCancel }) {
  const { Button } = window.Guates;
  const id = useId();
  const ref = useRef(null);
  useEffect(() => {
    ref.current?.querySelector("button")?.focus();
  }, []);
  return (
    <div
      ref={ref}
      className="eq-confirm"
      role="group"
      aria-labelledby={id}
      onKeyDown={(e) => {
        if (e.key === "Escape") onCancel();
      }}
    >
      <p id={id} className="body">
        {message}
      </p>
      <div className="eq-actions">
        <Button type="button" disabled={busy} onClick={onConfirm}>
          {confirmLabel}
        </Button>
        <Button variant="secondary" type="button" onClick={onCancel}>
          Cancelar
        </Button>
      </div>
    </div>
  );
}

function NewCata() {
  const { Button } = window.Guates;
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  if (!open) return <Button onClick={() => setOpen(true)}>Nueva cata</Button>;

  const create = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const created = await api.createCata({ name: name.trim() });
      navigate(`/equipo/catas/${created.id}`);
    } catch (err) {
      if (err.status !== 401) setError(err.message);
      setBusy(false);
    }
  };

  return (
    <form className="eq-card eq-form" onSubmit={create}>
      <div className="eq-field">
        <label htmlFor="eq-cata-nueva">Nombre de la cata</label>
        <input id="eq-cata-nueva" autoFocus maxLength={80} value={name} onChange={(e) => setName(e.target.value)} required />
      </div>
      {error && (
        <p role="alert" className="eq-error">
          {error}
        </p>
      )}
      <div className="eq-actions">
        <Button type="submit" disabled={busy || !name.trim()}>
          Crear
        </Button>
        <Button variant="secondary" type="button" onClick={() => setOpen(false)}>
          Cancelar
        </Button>
      </div>
    </form>
  );
}

export function Catas() {
  const { Button } = window.Guates;
  const [catas, setCatas] = useState(null);
  const [error, setError] = useState("");
  const [asking, setAsking] = useState(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setCatas(await api.catas());
      setError("");
    } catch (err) {
      if (err.status !== 401) setError(err.message);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const run = async (action) => {
    setBusy(true);
    setError("");
    try {
      await action();
      setAsking(null);
      await load();
    } catch (err) {
      if (err.status !== 401) setError(err.message);
    }
    setBusy(false);
  };

  return (
    <>
      <h1 className="eq-h1">Catas</h1>
      <NewCata />
      {error && (
        <p role="alert" className="eq-error">
          {error}
        </p>
      )}
      {!catas && !error && <p role="status">Cargando las catas…</p>}
      {catas?.length === 0 && <p className="body eq-muted">Todavía no hay catas.</p>}
      <ul className="eq-list">
        {catas?.map((c) => (
          <li key={c.id} className="eq-card eq-cata">
            <span className="eq-order-top">
              <Link href={`/equipo/catas/${c.id}`} className="eq-cata-name">
                {c.name}
              </Link>
              <CataChip status={c.status} />
            </span>
            {c.date && <span className="body-sm">{c.date}</span>}
            <span className="data">
              {people(c.guests)} · {coffeesLabel(c.coffees)}
            </span>
            {asking === c.id ? (
              <Confirm
                message="¿Eliminar esta cata? Se borran las respuestas de los invitados."
                confirmLabel="Sí, eliminarla"
                busy={busy}
                onConfirm={() => run(() => api.deleteCata(c.id))}
                onCancel={() => setAsking(null)}
              />
            ) : (
              <span className="eq-actions">
                <Button variant="secondary" type="button" disabled={busy} onClick={() => run(() => api.duplicateCata(c.id))}>
                  Duplicar
                </Button>
                <Button variant="secondary" type="button" disabled={busy} onClick={() => setAsking(c.id)}>
                  Eliminar
                </Button>
              </span>
            )}
          </li>
        ))}
      </ul>
    </>
  );
}

export function CataPage({ id }) {
  const [detail, setDetail] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    api.cata(id).then(setDetail, (err) => err.status !== 401 && setError(err.message));
  }, [id]);

  const back = (
    <p>
      <Link href="/equipo/catas" className="eq-back">
        Volver a catas
      </Link>
    </p>
  );
  if (!detail) {
    return (
      <>
        {back}
        {error ? (
          <p role="alert" className="eq-error">
            {error}
          </p>
        ) : (
          <p role="status">Cargando la cata…</p>
        )}
      </>
    );
  }
  return (
    <>
      {back}
      {detail.status === "borrador" ? <CataSetup detail={detail} onOpened={setDetail} /> : <CataLive initial={detail} />}
    </>
  );
}
