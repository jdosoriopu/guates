import React, { useEffect, useRef, useState } from "react";
import { api } from "./api.js";
import { coffeeLook } from "../cata/coffees.js";
import { CataChip, Confirm } from "./cata-ui.jsx";

const MAX_COFFEES = 12;
const MAX_WORDS = 24;
const NO_CATALOG = 'No pudimos consultar el catálogo. Puedes agregar cafés como "Otro café".';
const FICHAS = ["chiguiro", "nutria", "colibri", "perezoso", "el_elegante"];

let nextKey = 1;
const row = (c) => ({ key: nextKey++, contentKey: null, ...c, guatesNotes: c.guatesNotes ?? "" });

const WHEEL_LINE = "Los invitados eligen de la rueda de sabores completa. Es la misma en todas las catas.";

const draftFrom = (d) => ({
  vocabulary: d.vocabulary,
  name: d.name,
  date: d.date ?? "",
  place: d.place ?? "",
  words: d.words,
  coffees: d.coffees.map(({ source, categoryKey, contentKey, variantId, name, process, guatesNotes }) =>
    row({ source, categoryKey, contentKey, variantId, name, process, guatesNotes }),
  ),
});

const bodyFrom = (draft) => ({
  name: draft.name.trim(),
  date: draft.date.trim() || null,
  place: draft.place.trim() || null,
  ...(draft.vocabulary === "rueda" ? {} : { words: draft.words }),
  coffees: draft.coffees.map((c) =>
    c.source === "catalogo"
      ? { source: "catalogo", variantId: c.variantId, name: c.name, guatesNotes: c.guatesNotes || null }
      : { source: "otro", name: c.name, contentKey: c.contentKey || null, guatesNotes: c.guatesNotes || null },
  ),
});

function Picker({ options, onPick, onCancel }) {
  const { Button } = window.Guates;
  const catalog = options && options !== "failed" && options.catalogAvailable;
  return (
    <div className="eq-card eq-picker" role="group" aria-label="Elige el café">
      {!options && <p role="status">Consultando el catálogo…</p>}
      {options && !catalog && <p className="body">{NO_CATALOG}</p>}
      <ul className="eq-picker-list">
        {catalog &&
          options.categories.flatMap((cat) =>
            cat.coffees.map((c) => (
              <li key={c.variantId}>
                <button
                  type="button"
                  className="eq-pick"
                  onClick={() =>
                    onPick({ source: "catalogo", variantId: c.variantId, categoryKey: cat.key, contentKey: cat.content, process: c.process, name: c.name })
                  }
                >
                  {cat.name} · {c.name}
                </button>
              </li>
            )),
          )}
        <li>
          <button type="button" className="eq-pick" onClick={() => onPick({ source: "otro", name: "" })}>
            Otro café
          </button>
        </li>
      </ul>
      <Button variant="secondary" type="button" onClick={onCancel}>
        Cancelar
      </Button>
    </div>
  );
}

function CoffeeRow({ coffee, position, count, categoryName, onChange, onMove, onRemove }) {
  const base = `eq-cafe-${coffee.key}`;
  const set = (patch) => onChange({ ...coffee, ...patch });
  const origin =
    coffee.source === "catalogo"
      ? ["Del catálogo", [categoryName, coffee.process && `proceso ${coffee.process.toLowerCase()}`].filter(Boolean).join(" · ")].filter(Boolean).join(": ")
      : null;
  return (
    <fieldset className="eq-rate">
      <legend className="slab-label">Café {position}</legend>
      {origin && <p className="body-sm eq-muted">{origin}</p>}
      <div className="eq-field">
        <label htmlFor={`${base}-nombre`}>Nombre en la cata</label>
        <input id={`${base}-nombre`} maxLength={60} value={coffee.name} onChange={(e) => set({ name: e.target.value })} required />
      </div>
      {coffee.source === "otro" && (
        <div className="eq-field">
          <label htmlFor={`${base}-ficha`}>Ficha</label>
          <select id={`${base}-ficha`} value={coffee.contentKey ?? ""} onChange={(e) => set({ contentKey: e.target.value || null })}>
            <option value="">Sin ficha</option>
            {FICHAS.map((k) => (
              <option key={k} value={k}>
                {coffeeLook(k).name}
              </option>
            ))}
          </select>
        </div>
      )}
      <div className="eq-field">
        <label htmlFor={`${base}-notas`}>Lo que encuentra Guates (opcional)</label>
        <textarea id={`${base}-notas`} rows={2} maxLength={280} value={coffee.guatesNotes} onChange={(e) => set({ guatesNotes: e.target.value })} />
      </div>
      <div className="eq-rate-foot">
        {position > 1 && (
          <button type="button" className="eq-linkbtn" aria-label={`Subir café ${position}`} onClick={() => onMove(-1)}>
            Subir
          </button>
        )}
        {position < count && (
          <button type="button" className="eq-linkbtn" aria-label={`Bajar café ${position}`} onClick={() => onMove(1)}>
            Bajar
          </button>
        )}
        <button type="button" className="eq-linkbtn" aria-label={`Quitar café ${position}`} onClick={onRemove}>
          Quitar
        </button>
      </div>
    </fieldset>
  );
}

function Words({ words, onChange }) {
  const { Button } = window.Guates;
  const [word, setWord] = useState("");
  const [error, setError] = useState("");
  const add = () => {
    const clean = word.trim();
    if (!clean) return;
    if (words.some((w) => w.toLocaleLowerCase("es") === clean.toLocaleLowerCase("es"))) return setError("Esa palabra ya está en la lista.");
    if (words.length >= MAX_WORDS) return setError(`La lista puede tener hasta ${MAX_WORDS} palabras.`);
    onChange([...words, clean]);
    setWord("");
    setError("");
  };
  // A moved word keeps the focus on the control that moved it; at either end that control is gone, so its pair takes it.
  const list = useRef(null);
  const moved = useRef(null);
  useEffect(() => {
    if (!moved.current) return;
    const { word: w, step } = moved.current;
    moved.current = null;
    const item = [...(list.current?.children ?? [])].find((li) => li.dataset.word === w);
    (item?.querySelector(`[data-step="${step}"]`) ?? item?.querySelector("[data-step]"))?.focus();
  });
  const move = (i, step) => {
    const next = [...words];
    [next[i], next[i + step]] = [next[i + step], next[i]];
    moved.current = { word: words[i], step };
    onChange(next);
  };
  return (
    <section className="eq-card" aria-labelledby="eq-palabras">
      <h2 id="eq-palabras" className="eq-h2">
        Palabras
      </h2>
      <p className="eq-hint">Las que cada invitado puede marcar. Entre 6 y 24, cada una de hasta 24 caracteres.</p>
      <p className="eq-hint">Aparecen en este orden en el teléfono de cada invitado.</p>
      <ul ref={list} className="eq-words" aria-label="Palabras">
        {words.map((w, i) => (
          <li key={w} className="eq-word" data-word={w}>
            <span className="eq-word-text">{w}</span>
            {i > 0 && (
              <button type="button" className="eq-word-move" data-step="-1" aria-label={`Subir palabra ${w}`} onClick={() => move(i, -1)}>
                <span aria-hidden="true">‹</span>
              </button>
            )}
            {i < words.length - 1 && (
              <button type="button" className="eq-word-move" data-step="1" aria-label={`Bajar palabra ${w}`} onClick={() => move(i, 1)}>
                <span aria-hidden="true">›</span>
              </button>
            )}
            <button type="button" className="eq-word-remove" aria-label={`Quitar ${w}`} onClick={() => onChange(words.filter((x) => x !== w))}>
              <span aria-hidden="true">×</span>
            </button>
          </li>
        ))}
      </ul>
      <div className="eq-field">
        <label htmlFor="eq-palabra">Agregar palabra</label>
        <div className="eq-inline">
          <input
            id="eq-palabra"
            maxLength={24}
            value={word}
            onChange={(e) => {
              setWord(e.target.value);
              setError("");
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                add();
              }
            }}
          />
          <Button variant="secondary" type="button" onClick={add}>
            Agregar
          </Button>
        </div>
      </div>
      {error && (
        <p role="alert" className="eq-error">
          {error}
        </p>
      )}
    </section>
  );
}

export function CataSetup({ detail, onOpened }) {
  const { Button } = window.Guates;
  const [saved, setSaved] = useState(detail);
  const [draft, setDraft] = useState(() => draftFrom(detail));
  const [options, setOptions] = useState(null);
  const [picking, setPicking] = useState(false);
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    api.cataOptions().then(setOptions, (err) => err.status !== 401 && setOptions("failed"));
  }, []);

  const edit = (patch) => {
    setDraft((d) => ({ ...d, ...patch }));
    setNotice("");
    setAsking(false);
  };
  const setCoffees = (coffees) => edit({ coffees });
  const categoryName = (c) =>
    (options && options !== "failed" && options.categories.find((cat) => cat.key === c.categoryKey)?.name) || coffeeLook(c.contentKey).name;

  const save = async () => {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const next = await api.saveCata(saved.id, bodyFrom(draft));
      setSaved(next);
      setDraft(draftFrom(next));
      setBusy(false);
      return next;
    } catch (err) {
      if (err.status !== 401) setError(err.message);
      setBusy(false);
      return null;
    }
  };

  const open = async () => {
    setBusy(true);
    setError("");
    try {
      onOpened(await api.openCata(saved.id));
    } catch (err) {
      if (err.status !== 401) setError(err.message);
      setBusy(false);
    }
  };

  const move = (i, step) => {
    const coffees = [...draft.coffees];
    [coffees[i], coffees[i + step]] = [coffees[i + step], coffees[i]];
    setCoffees(coffees);
  };

  return (
    <>
      <div className="eq-title-row">
        <h1 className="eq-h1">{saved.name}</h1>
        <CataChip status={saved.status} />
      </div>

      {/* Locked while a save or the opening is in flight, so the reply never overwrites edits made meanwhile. */}
      <fieldset className="eq-lock" disabled={busy} aria-busy={busy}>
      <section className="eq-card eq-form" aria-labelledby="eq-datos">
        <h2 id="eq-datos" className="eq-h2">
          Datos
        </h2>
        <div className="eq-field">
          <label htmlFor="eq-cata-nombre">Nombre de la cata</label>
          <input id="eq-cata-nombre" maxLength={80} value={draft.name} onChange={(e) => edit({ name: e.target.value })} required />
        </div>
        <div className="eq-field">
          <label htmlFor="eq-cata-fecha">Fecha (opcional)</label>
          <input id="eq-cata-fecha" maxLength={80} value={draft.date} onChange={(e) => edit({ date: e.target.value })} />
        </div>
        <div className="eq-field">
          <label htmlFor="eq-cata-lugar">Lugar (opcional)</label>
          <input id="eq-cata-lugar" maxLength={80} value={draft.place} onChange={(e) => edit({ place: e.target.value })} />
        </div>
      </section>

      <section className="eq-card" aria-labelledby="eq-cafes">
        <h2 id="eq-cafes" className="eq-h2">
          Cafés
        </h2>
        <p className="eq-hint">Se prueban en este orden y a ciegas. De 1 a 12 cafés.</p>
        {draft.coffees.map((c, i) => (
          <CoffeeRow
            key={c.key}
            coffee={c}
            position={i + 1}
            count={draft.coffees.length}
            categoryName={categoryName(c)}
            onChange={(next) => setCoffees(draft.coffees.map((x) => (x.key === c.key ? next : x)))}
            onMove={(step) => move(i, step)}
            onRemove={() => setCoffees(draft.coffees.filter((x) => x.key !== c.key))}
          />
        ))}
        {picking ? (
          <Picker
            options={options}
            onPick={(c) => {
              setCoffees([...draft.coffees, row(c)]);
              setPicking(false);
            }}
            onCancel={() => setPicking(false)}
          />
        ) : (
          <Button variant="secondary" type="button" disabled={draft.coffees.length >= MAX_COFFEES} onClick={() => setPicking(true)}>
            Agregar café
          </Button>
        )}
      </section>

      {draft.vocabulary === "rueda" ? (
        <p className="eq-card body">{WHEEL_LINE}</p>
      ) : (
        <Words words={draft.words} onChange={(words) => edit({ words })} />
      )}
      </fieldset>

      <div aria-live="polite">
        {notice && (
          <p role="status" className="eq-notice">
            {notice}
          </p>
        )}
      </div>
      {error && (
        <p role="alert" className="eq-error">
          {error}
        </p>
      )}
      {asking ? (
        <Confirm
          message={draft.vocabulary === "rueda" ? "Al abrirla ya no podrás cambiar los cafés." : "Al abrirla ya no podrás cambiar los cafés ni las palabras."}
          confirmLabel="Sí, abrirla"
          busy={busy}
          onConfirm={open}
          onCancel={() => setAsking(false)}
        />
      ) : (
        <div className="eq-actions">
          <Button variant="secondary" type="button" disabled={busy} onClick={async () => (await save()) && setNotice("Guardado")}>
            {busy ? "Guardando…" : "Guardar"}
          </Button>
          <Button type="button" disabled={busy} onClick={async () => (await save()) && setAsking(true)}>
            Abrir la cata
          </Button>
        </div>
      )}
    </>
  );
}
