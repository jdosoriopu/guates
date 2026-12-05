import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { api } from "./api.js";
import { Link } from "./App.jsx";
import { byMoments, confirmStillValid, nextAction, people } from "./cata-logic.js";
import { CataChip, Confirm } from "./cata-ui.jsx";
import { ApiError as CataApiError } from "../cata/api.js";
import { coffeeLook } from "../cata/coffees.js";
import { Qr, guestUrl } from "../cata/Qr.jsx";
import { RevealCard } from "../cata/RevealCard.jsx";
import { readyCount } from "../cata/room-logic.js";
import { roomLink } from "../cata/routes.js";
import { STAGE_COPY } from "../cata/stages.js";
import { usePolling } from "../cata/usePolling.js";

export { nextAction };

const QR_LABEL = "Código QR para entrar a la cata";
const QR_DONE_LABEL = "Código QR para volver a ver la cata";
const NOBODY = "Nadie ha marcado listo todavía. ¿Mostrar el resultado de todos modos?";
const NOT_REVEALED = "No alcanzó a revelarse, así que no tiene resultado del grupo.";
const NOBODY_STAGE = "Nadie ha marcado listo todavía. ¿Seguir de todos modos?";
const FINISH = "¿Terminar la cata? Los cafés sin revelar se mostrarán sin resultado del grupo.";
const GUARDED = "Espera un momento: la sala está viendo el resultado.";
// The reveal takes the first tap's place, so the actions wait this long before a tap can reach them.
const GUARD_MS = 1500;

const roomUrl = (d) => roomLink(location.origin, d.code, d.roomKey);

// The shared poller only stops on its own ApiError, so a deleted cata (404) ends the feed here too.
const pollCata = (id, v, opts) =>
  api.pollCata(id, v, opts).catch((err) => {
    throw new CataApiError(err.status, "host", err.message);
  });

function finishQuestion(detail) {
  if (!byMoments(detail)) return FINISH;
  // A coffee in recuento is revealed by the finish and keeps its group result.
  const left = detail.coffees.filter((c) => c.state !== "revelado" && c.state !== "recuento").length;
  if (left === 0) return "¿Terminar la cata?";
  return left === 1 ? "¿Terminar la cata? 1 café se queda sin resultado del grupo." : `¿Terminar la cata? ${left} cafés se quedan sin resultado del grupo.`;
}

// A cata by moments is in a stage until the results; only then does it speak of coffees.
const inStage = (detail) => byMoments(detail) && detail.status === "abierta" && detail.stage !== "resultados";

function stageLine(stage) {
  if (stage === null) return "Todavía no empieza la fragancia.";
  const { name, gloss } = STAGE_COPY[stage];
  return gloss ? `${name} · ${gloss}` : name;
}

function currentLine(detail) {
  const total = detail.coffees.length;
  if (detail.status === "terminada") return "La cata terminó.";
  if (inStage(detail)) return stageLine(detail.stage);
  const c = detail.coffees.find((x) => x.position === detail.current);
  if (!c) return byMoments(detail) ? "Listos para mostrar los resultados." : "Todavía no abres ningún café.";
  if (c.state === "recuento") return `Café ${c.position}: la sala está viendo el resultado`;
  return `Café ${c.position} de ${total} · ${[coffeeLook(c.contentKey).name, c.name].filter(Boolean).join(", ")}`;
}

function Room({ detail }) {
  const { Button } = window.Guates;
  const [notice, setNotice] = useState("");
  const url = roomUrl(detail);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setNotice("Copiamos el enlace de la pantalla.");
    } catch {
      setNotice("No pudimos copiar. Mantén presionado el enlace para copiarlo a mano.");
    }
  };
  return (
    <section className="eq-card" aria-labelledby="eq-sala">
      <h2 id="eq-sala" className="eq-h2">
        Pantalla de la sala
      </h2>
      <p className="body-sm eq-muted">
        {detail.status === "terminada"
          ? "La cata terminó: la pantalla muestra el cierre para despedir a todos."
          : "Ábrela en el computador conectado al televisor o al proyector. Muestra el avance y cada café revelado."}
      </p>
      <div className="eq-room">
        <Qr value={url} size={120} label="Código QR de la pantalla de la sala" />
        <div className="eq-actions">
          <Button variant="secondary" href={url} target="_blank" rel="noopener noreferrer">
            Abrir la pantalla
          </Button>
          <Button variant="secondary" type="button" onClick={copy}>
            Copiar enlace
          </Button>
        </div>
      </div>
      <div aria-live="polite">
        {notice && (
          <p role="status" className="eq-notice">
            {notice}
          </p>
        )}
      </div>
    </section>
  );
}

// True for a short while after the reveal button replaces another action, so one double tap never does two things.
function useRevealGuard(revealKey) {
  const [guarded, setGuarded] = useState(false);
  const seen = useRef(revealKey);
  // A layout effect, so no click can land between the button's appearance and its guard.
  useLayoutEffect(() => {
    if (revealKey === seen.current) return undefined;
    seen.current = revealKey;
    setGuarded(revealKey != null);
    if (revealKey == null) return undefined;
    const timer = setTimeout(() => setGuarded(false), GUARD_MS);
    return () => clearTimeout(timer);
  }, [revealKey]);
  return guarded && revealKey != null;
}

export function CataLive({ initial }) {
  const { Button } = window.Guates;
  const id = initial.id;
  const [latest, setLatest] = useState(initial);
  const [asking, setAsking] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const { data, error: gone } = usePolling((v, opts) => pollCata(id, v, opts));
  const detail = data && data.version > latest.version ? data : latest;
  const pending = asking && confirmStillValid(asking, detail) ? asking : null;
  const action = nextAction(detail);
  const guarded = useRevealGuard(action?.kind === "revelar" ? action.position : null);

  useEffect(() => {
    if (asking && !pending) setAsking(null);
  }, [asking, pending]);

  if (gone) return <p role="alert" className="eq-error">{gone.message}</p>;

  const run = async (action) => {
    setBusy(true);
    setError("");
    try {
      const next = await action();
      if (next) setLatest(next);
      setAsking(null);
    } catch (err) {
      if (err.status !== 401) setError(err.message);
    }
    setBusy(false);
  };

  const current = detail.coffees.find((c) => c.position === detail.current);
  const moments = byMoments(detail);
  const primary = () => {
    if (action.kind === "etapa") {
      if (detail.stage === null || detail.stageDone > 0) return run(() => api.enterStage(id, action.stage));
      return setAsking({ kind: "etapa", stage: action.stage });
    }
    if (action.kind === "abrir-cafe") return run(() => api.openCoffee(id, action.position));
    if (action.kind === "revelar") return run(() => api.revealCoffee(id, action.position));
    if (action.kind === "recuento" && (moments || current?.done > 0)) return run(() => api.countCoffee(id, action.position));
    setAsking(action.kind === "recuento" ? { kind: "recuento", position: action.position } : { kind: "terminar" });
  };
  // An ended cata reveals nothing more: every coffee is listed, and only the revealed ones have a group picture.
  // A coffee in the pause is listed too, with the picture the room is seeing.
  const over = detail.status === "terminada";
  const staged = inStage(detail) && detail.stage !== null;
  const tasting = !over && current?.state === "abierto";
  const listed = over ? detail.coffees : detail.coffees.filter((c) => c.state === "revelado" || c.state === "recuento");
  const blocking = pending?.kind === "recuento" || pending?.kind === "terminar" || pending?.kind === "etapa";

  return (
    <>
      <div className="eq-title-row">
        <h1 className="eq-h1">{detail.name}</h1>
        <CataChip status={detail.status} />
      </div>
      <p className="body eq-cata-people">{people(detail.guests.length)}</p>

      <section className="eq-card" aria-labelledby="eq-ahora">
        <h2 id="eq-ahora" className="eq-h2">
          Ahora
        </h2>
        <p className="slab-label">{currentLine(detail)}</p>
        {staged && <p className="data">{readyCount(detail.stageDone, detail.guests.length)}</p>}
        {tasting && <p className="data">{readyCount(current.done, detail.guests.length)}</p>}
        {error && (
          <p role="alert" className="eq-error">
            {error}
          </p>
        )}
        {pending?.kind === "recuento" && (
          <Confirm message={NOBODY} confirmLabel="Sí, mostrarlo" busy={busy} onConfirm={() => run(() => api.countCoffee(id, pending.position))} onCancel={() => setAsking(null)} />
        )}
        {pending?.kind === "etapa" && (
          <Confirm message={NOBODY_STAGE} confirmLabel="Sí, seguir" busy={busy} onConfirm={() => run(() => api.enterStage(id, pending.stage))} onCancel={() => setAsking(null)} />
        )}
        {pending?.kind === "terminar" && (
          <Confirm message={finishQuestion(detail)} confirmLabel="Sí, terminarla" busy={busy} onConfirm={() => run(() => api.finishCata(id))} onCancel={() => setAsking(null)} />
        )}
        {action && !blocking && (
          <div className="eq-actions">
            <Button type="button" disabled={busy || guarded} onClick={primary}>
              {action.label}
            </Button>
            {action.kind !== "terminar" && (
              <Button variant="secondary" type="button" disabled={busy || guarded} onClick={() => setAsking({ kind: "terminar" })}>
                Terminar la cata
              </Button>
            )}
          </div>
        )}
        {action && !blocking && guarded && (
          <p role="status" className="body-sm eq-muted">
            {GUARDED}
          </p>
        )}
      </section>

      <p>
        <Link href={`/equipo/catas/${id}/qr`} className="eq-back">
          Ver código QR
        </Link>
      </p>
      <Room detail={detail} />

      <section className="eq-card" aria-labelledby="eq-invitados">
        <h2 id="eq-invitados" className="eq-h2">
          Invitados
        </h2>
        {detail.guests.length === 0 && <p className="body eq-muted">Todavía no ha entrado nadie.</p>}
        <ul className="eq-guests" aria-label="Invitados">
          {detail.guests.map((g) => (
            <li key={g.id}>
              <span>
                {g.name}
                {(tasting || staged) && g.done && <span className="eq-guest-done"> · listo</span>}
              </span>
              {detail.status === "abierta" && pending?.guestId !== g.id && (
                <button
                  type="button"
                  className="eq-linkbtn"
                  aria-label={`Quitar a ${g.name}`}
                  disabled={busy}
                  onClick={() => setAsking({ kind: "quitar", guestId: g.id, name: g.name })}
                >
                  Quitar
                </button>
              )}
            </li>
          ))}
        </ul>
        {pending?.kind === "quitar" && (
          <Confirm
            message={`¿Quitar a ${pending.name} de la cata? Se borran sus respuestas.`}
            confirmLabel="Sí, quitar"
            busy={busy}
            onConfirm={() =>
              run(async () => {
                await api.removeGuest(id, pending.guestId);
                return api.cata(id);
              })
            }
            onCancel={() => setAsking(null)}
          />
        )}
      </section>

      {listed.length > 0 && (
        <section aria-labelledby="eq-revelados">
          <h2 id="eq-revelados" className="eq-h2">
            {over ? "Cafés de la cata" : "Resultados en la sala"}
          </h2>
          {listed.map((c) => (
            <RevealCard
              key={c.position}
              level={3}
              position={c.position}
              identity={{ name: c.name, contentKey: c.contentKey, process: c.process, guatesNotes: c.guatesNotes }}
              group={c.group}
              kicker={c.state === "recuento" ? `Café ${c.position}, sin revelar todavía` : undefined}
            >
              {over && c.state !== "revelado" && <p className="cata-reveal-part">{NOT_REVEALED}</p>}
            </RevealCard>
          ))}
        </section>
      )}
    </>
  );
}

export function CataQr({ id }) {
  const [detail, setDetail] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    api.cata(id).then(setDetail, (err) => err.status !== 401 && setError(err.message));
  }, [id]);

  return (
    <>
      <p>
        <Link href={`/equipo/catas/${id}`} className="eq-back">
          Volver a la cata
        </Link>
      </p>
      {error && (
        <p role="alert" className="eq-error">
          {error}
        </p>
      )}
      {!detail && !error && <p role="status">Cargando el código…</p>}
      {detail && (
        <div className="eq-qr-page">
          <h1 className="eq-h1">{detail.name}</h1>
          {detail.status === "borrador" && <p className="body">Abre la cata para que la gente pueda entrar con este código.</p>}
          {detail.status === "terminada" ? (
            <p className="body">La cata terminó. Quien entró puede escanear el código para volver a ver su resumen.</p>
          ) : (
            <p className="body">Escanea el código con tu teléfono para entrar.</p>
          )}
          <Qr value={guestUrl(detail.code)} size="min(608px, calc(100vw - 32px), 70vh)" label={detail.status === "terminada" ? QR_DONE_LABEL : QR_LABEL} />
          <p className="eq-qr-address">{guestUrl(detail.code).replace(/^https?:\/\//, "")}</p>
          <p className="eq-qr-code-line">
            Código <span className="eq-qr-code">{detail.code}</span>
          </p>
        </div>
      )}
    </>
  );
}
