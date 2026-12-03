import React, { useEffect, useMemo, useState } from "react";
import { cataApi } from "./api.js";
import { usePolling } from "./usePolling.js";
import { RevealCard } from "./RevealCard.jsx";
import { GroupPicture } from "./GroupPicture.jsx";
import { recolour } from "./Illustration.jsx";
import { Qr, guestUrl } from "./Qr.jsx";
import { peopleInside, readyCount, roomKey, roomScreen } from "./room-logic.js";
import { safeStorage } from "./storage.js";

const QR_LABEL = "Código QR para entrar a la cata";

const OFFLINE = "Sin conexión, seguimos intentando.";

function Logo() {
  const [markup, setMarkup] = useState(null);
  useEffect(() => {
    let live = true;
    // A logo that cannot load (a deploy replaced its chunk, the signal dropped) leaves its space empty.
    import("../../../../guates-design-system/assets/Logos/guates-logo-alternativo.svg?raw").then(
      (m) => live && setMarkup(recolour(m.default)),
      () => {},
    );
    return () => {
      live = false;
    };
  }, []);
  return <span className="cata-room-logo" role="img" aria-label="Guates" dangerouslySetInnerHTML={markup ? { __html: markup } : undefined} />;
}

function Address({ code }) {
  return (
    <>
      <p className="cata-room-address">{guestUrl(code).replace(/^https?:\/\//, "")}</p>
      <p className="cata-room-code-line">
        Código <span className="cata-room-code">{code}</span>
      </p>
    </>
  );
}

export function Pantalla({ code, urlKey }) {
  const key = useMemo(() => roomKey({ storage: safeStorage(() => window.sessionStorage), code, fromUrl: urlKey }), [code, urlKey]);

  // The key opens the feed, so it does not stay in the address bar for anyone to read off the screen.
  useEffect(() => {
    const params = new URLSearchParams(window.location.hash.replace(/^#/, ""));
    if (!params.has("k")) return;
    params.delete("k");
    const rest = params.toString();
    window.history.replaceState(window.history.state, "", window.location.pathname + window.location.search + (rest ? `#${rest}` : ""));
  }, []);

  const { data, error, offline } = usePolling((v, opts) => cataApi.room(code, key, v, opts));

  // The poller only reports the errors that stop it (404 and 401), and none of them can recover.
  if (error) return <h1 className="cata-h1">No encontramos esta cata.</h1>;
  const trouble = offline && (
    <p role="status" className="cata-room-offline">
      {OFFLINE}
    </p>
  );
  if (!data) {
    return (
      <>
        <p role="status">Preparando la pantalla de la cata…</p>
        {trouble}
      </>
    );
  }
  const view = () => {
    const { session, guests, current, reveal, count } = data;

    switch (roomScreen(data)) {
      case "waiting":
        return (
          <div className="cata-room cata-room--waiting">
            <div className="cata-room-intro">
              <Logo />
              <h1 className="cata-room-title">{session.name}</h1>
              <p className="cata-room-lead">Escanea el código con tu teléfono para entrar.</p>
              <Address code={session.code} />
              <p className="cata-room-count">{peopleInside(guests)}</p>
            </div>
            <Qr value={guestUrl(session.code)} size="min(78vh, 42vw)" label={QR_LABEL} />
          </div>
        );
      case "tasting":
        return (
          <div className="cata-room cata-room--tasting">
            <p className="cata-room-session">{session.name}</p>
            <h1 className="cata-room-title">
              Café {current.position} de {session.total}
            </h1>
            <p className="cata-room-lead">Probando…</p>
            <p className="cata-room-count">{readyCount(current.done, guests)}</p>
            <div className="cata-room-corner">
              <Qr value={guestUrl(session.code)} size="min(22vh, 14vw)" label={QR_LABEL} />
              <Address code={session.code} />
            </div>
          </div>
        );
      case "count":
        return (
          <div className="cata-room cata-room--count">
            <p className="cata-room-session">Café {count.position}</p>
            <h1 className="cata-room-title">Lo que encontró la sala</h1>
            <GroupPicture size="room" level={1} group={count.group} />
          </div>
        );
      case "reveal":
        return <RevealCard size="room" level={1} position={reveal.position} identity={reveal.identity} group={reveal.group} />;
      default:
        return (
          <div className="cata-room cata-room--over">
            <Logo />
            <h1 className="cata-room-title">Gracias por catar con Guates</h1>
            <p className="cata-room-hand">Donde empieza otro mapa del café</p>
          </div>
        );
    }
  };

  return (
    <>
      {view()}
      {trouble}
    </>
  );
}
