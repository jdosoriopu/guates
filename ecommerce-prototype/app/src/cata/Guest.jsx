import React, { useCallback, useEffect, useMemo, useReducer, useRef, useState } from "react";
import { cataApi } from "./api.js";
import { createDrafts } from "./drafts.js";
import { guestScreen, reconcile } from "./guest-logic.js";
import { usePolling } from "./usePolling.js";
import { Join } from "./Join.jsx";
import { Sheet } from "./Sheet.jsx";
import { RevealCard } from "./RevealCard.jsx";
import { Summary } from "./Summary.jsx";

const REMOVED = "Ya no estás en esta cata. Si fue un error, vuelve a entrar con tu nombre.";
const SAVE_DELAY_MS = 600;
const RETRY_MS = 3000;

const nameStore = (code) => {
  const key = `guates.cata.${code}.nombre`;
  return {
    get: () => window.localStorage.getItem(key),
    set: (name) => (name ? window.localStorage.setItem(key, name) : window.localStorage.removeItem(key)),
  };
};

export function Guest({ code }) {
  const drafts = useMemo(() => createDrafts({ storage: window.localStorage, code }), [code]);
  const names = useMemo(() => nameStore(code), [code]);
  const [token, setToken] = useState(() => drafts.token());
  const [notice, setNotice] = useState(null);
  const [changed, setChanged] = useState(false);

  const join = async (name) => {
    const res = await cataApi.join(code, name);
    drafts.setToken(res.token);
    names.set(name);
    setNotice(null);
    setChanged(true);
    setToken(res.token);
  };
  const removed = useCallback(() => {
    drafts.setToken(null);
    names.set(null);
    setNotice(REMOVED);
    setChanged(true);
    setToken(null);
  }, [drafts, names]);

  // A new token means a new poller, so the first state read after joining or leaving is never a 204.
  return (
    <GuestSession
      key={token ?? ""}
      code={code}
      token={token}
      drafts={drafts}
      guestName={names.get()}
      notice={notice}
      focusFirst={changed}
      onJoin={join}
      onRemoved={removed}
    />
  );
}

function GuestSession({ code, token, drafts, guestName, notice, focusFirst, onJoin, onRemoved }) {
  const { data, error } = usePolling((v) => cataApi.state(code, token, v));
  const [, redraw] = useReducer((n) => n + 1, 0);
  const [status, setStatus] = useState(null);
  const timers = useRef({ save: null, retry: null });
  const sending = useRef(null);
  const headingRef = useRef(null);

  const send = useCallback(
    async (position) => {
      if (sending.current !== null) {
        sending.current = { ...sending.current, again: position };
        return;
      }
      const answers = drafts.get(position);
      if (answers.missed || !drafts.dirty().includes(position)) return;
      sending.current = { position };
      setStatus("saving");
      let next = "saved";
      try {
        await cataApi.save(code, token, position, answers);
        drafts.markSaved(position, JSON.stringify(answers));
      } catch (err) {
        next = null;
        if (err.code === "locked") {
          drafts.markMissed(position);
          redraw();
        } else if (err.status === 0) {
          next = "offline";
          clearTimeout(timers.current.retry);
          timers.current.retry = setTimeout(() => send(position), RETRY_MS);
        }
      }
      const { again } = sending.current;
      sending.current = null;
      if (again !== undefined) return send(again);
      setStatus(next);
    },
    [code, token, drafts],
  );

  useEffect(() => {
    const t = timers.current;
    return () => {
      clearTimeout(t.save);
      clearTimeout(t.retry);
    };
  }, []);

  useEffect(() => {
    if (error?.status === 401) onRemoved();
  }, [error, onRemoved]);

  useEffect(() => {
    if (!data?.coffees) return;
    // A new phone for the same guest picks up what the server already has for the open coffee.
    for (const c of data.coffees) {
      if (c.state === "abierto" && c.answers && !drafts.all()[c.position]) {
        drafts.set(c.position, c.answers);
        drafts.markSaved(c.position, JSON.stringify(drafts.get(c.position)));
      }
    }
    for (const position of reconcile(drafts, data)) send(position);
    redraw();
  }, [data, drafts, send]);

  const screen = data ? guestScreen(data, Boolean(token)) : null;
  const screenKey = screen && `${screen}:${data.current ?? ""}`;
  const seen = useRef(focusFirst ? null : undefined);
  useEffect(() => {
    if (!screenKey) return;
    if (seen.current !== undefined && seen.current !== screenKey) headingRef.current?.focus();
    seen.current = screenKey;
  }, [screenKey]);

  const change = (position, patch) => {
    drafts.set(position, patch);
    redraw();
    setStatus("saving");
    clearTimeout(timers.current.save);
    timers.current.save = setTimeout(() => send(position), SAVE_DELAY_MS);
  };

  const ownFor = (coffee) => (drafts.all()[coffee.position] ? drafts.get(coffee.position) : coffee.answers);

  if (error?.status === 404) {
    return (
      <h1 ref={headingRef} tabIndex={-1} className="cata-h1">
        No encontramos esta cata.
      </h1>
    );
  }
  if (!data) return <p role="status">Preparando tu cata…</p>;

  const { session } = data;
  const current = data.coffees?.find((c) => c.position === data.current);

  switch (screen) {
    case "join":
      return <Join ref={headingRef} name={session.name} notice={notice} onJoin={onJoin} />;
    case "not_started":
    case "over":
      return (
        <section>
          <h1 ref={headingRef} tabIndex={-1} className="cata-h1">
            {session.name}
          </h1>
          <p>
            {screen === "over"
              ? "Esta cata ya terminó."
              : "Esta cata todavía no empieza. Deja esta página abierta: entras apenas la abramos."}
          </p>
        </section>
      );
    case "waiting":
      return (
        <section>
          <p className="cata-hint">{session.name}</p>
          <h1 ref={headingRef} tabIndex={-1} className="cata-h1">
            {guestName ? `Ya estás dentro, ${guestName}.` : "Ya estás dentro."}
          </h1>
          <p>En un momento abrimos el primer café.</p>
        </section>
      );
    case "sheet":
      return (
        <Sheet
          key={current.position}
          ref={headingRef}
          position={current.position}
          total={session.total}
          words={session.words}
          answers={drafts.get(current.position)}
          status={status}
          onChange={(patch) => change(current.position, patch)}
        />
      );
    case "reveal":
      return (
        <RevealCard ref={headingRef} level={1} position={current.position} identity={current.identity} group={current.group} own={ownFor(current)}>
          <p className="cata-reveal-part">En un momento seguimos con el siguiente café.</p>
        </RevealCard>
      );
    default:
      return <Summary ref={headingRef} name={session.name} coffees={data.coffees} ownFor={ownFor} />;
  }
}
