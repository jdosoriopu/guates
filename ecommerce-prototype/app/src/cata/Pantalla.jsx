import React, { useEffect, useMemo, useRef, useState } from "react";
import { cataApi } from "./api.js";
import { usePolling } from "./usePolling.js";
import { Beans } from "./Beans.jsx";
import { Logo } from "./Logo.jsx";
import { Qr, guestUrl } from "./Qr.jsx";
import { RoomCount } from "./RoomCount.jsx";
import { RoomFinale } from "./RoomFinale.jsx";
import { RoomReveal } from "./RoomReveal.jsx";
import { coffeeRange, peopleInside, readyCount, roomKey, roomKeyOf, roomScreen, sawTheChange } from "./room-logic.js";
import { STAGE_COPY } from "./stages.js";
import { safeStorage } from "./storage.js";

const QR_LABEL = "Código QR para entrar a la cata";

const OFFLINE = "Sin conexión, seguimos intentando.";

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

function Corner({ code }) {
  return (
    <div className="cata-room-corner">
      <Qr value={guestUrl(code)} size="min(22vh, 14vw)" label={QR_LABEL} />
      <Address code={code} />
    </div>
  );
}

function useVisible() {
  const [visible, setVisible] = useState(() => document.visibilityState === "visible");
  useEffect(() => {
    const listen = () => setVisible(document.visibilityState === "visible");
    document.addEventListener("visibilitychange", listen);
    return () => document.removeEventListener("visibilitychange", listen);
  }, []);
  return visible;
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

  const { data, missed, error, offline } = usePolling((v, opts) => cataApi.room(code, key, v, opts));
  const visible = useVisible();

  // Remembers the key before the current one, so a view keeps playing through later polls of the same state.
  // A view is settled for good when it arrived with the first answer after the tab was hidden, or when the tab is
  // hidden while it shows: either way nobody saw it play, so it stays on its final frame.
  const keys = useRef({ previous: null, current: null, settled: false });
  const shownKey = data ? roomKeyOf(data) : null;
  if (shownKey !== null && shownKey !== keys.current.current) keys.current = { previous: keys.current.current, current: shownKey, settled: missed };
  if (!visible) keys.current.settled = true;
  const play = !keys.current.settled && sawTheChange(keys.current.previous, keys.current.current);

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
              <Beans total={guests} filled={guests} />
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
            <Beans total={guests} filled={current.done} />
            <Corner code={session.code} />
          </div>
        );
      case "stage": {
        const { name, gloss } = STAGE_COPY[session.stage];
        return (
          <div className="cata-room cata-room--tasting">
            <p className="cata-room-session">{session.name}</p>
            <h1 className="cata-room-title">
              {name}
              {gloss && <span className="cata-room-gloss">{gloss}</span>}
            </h1>
            <p className="cata-room-lead">{coffeeRange(session.total)}</p>
            <p className="cata-room-count">{readyCount(data.stageDone, guests)}</p>
            <Beans total={guests} filled={data.stageDone} />
            <Corner code={session.code} />
          </div>
        );
      }
      case "results":
        return (
          <div className="cata-room cata-room--tasting">
            <p className="cata-room-session">{session.name}</p>
            <h1 className="cata-room-title">Ya vienen los resultados</h1>
          </div>
        );
      case "count":
        return <RoomCount key={count.position} position={count.position} group={count.group} play={play} />;
      case "reveal":
        return <RoomReveal key={reveal.position} position={reveal.position} identity={reveal.identity} group={reveal.group} play={play} />;
      default:
        return <RoomFinale finale={data.finale} play={play} />;
    }
  };

  return (
    <>
      {view()}
      {trouble}
    </>
  );
}
