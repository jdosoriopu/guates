import React, { useCallback, useEffect, useMemo, useReducer, useRef, useState } from "react";
import { cataApi } from "./api.js";
import { createDrafts } from "./drafts.js";
import { coffeeOpen, guestScreen, leaveCata, nameStore, reconcile } from "./guest-logic.js";
import { safeStorage } from "./storage.js";
import { createSaveQueue } from "./save-queue.js";
import { draftKey, keyOpen, listoKey, listoWaitsFor, momentOwn, parseKey, reconcileMoments } from "./moment-logic.js";
import { MomentSheet } from "./MomentSheet.jsx";
import { CierreSheet } from "./CierreSheet.jsx";
import { usePolling } from "./usePolling.js";
import { Join, Welcome } from "./Join.jsx";
import { Sheet } from "./Sheet.jsx";
import { RevealCard } from "./RevealCard.jsx";
import { Summary } from "./Summary.jsx";
import { Count } from "./Count.jsx";

const byMoments = (state) => state?.session?.format === "momentos";

const REMOVED = "Ya no estás en esta cata. Si fue un error, vuelve a entrar con tu nombre.";
const OFFLINE = "Sin conexión, seguimos intentando.";

export function Guest({ code }) {
  const storage = useMemo(() => safeStorage(() => window.localStorage), []);
  const drafts = useMemo(() => createDrafts({ storage, code }), [storage, code]);
  const names = useMemo(() => nameStore(storage, code), [storage, code]);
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
    leaveCata({ drafts, names });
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
      persistent={storage.persistent}
      guestName={names.get()}
      notice={notice}
      focusFirst={changed}
      onJoin={join}
      onRemoved={removed}
    />
  );
}

function GuestSession({ code, token, drafts, persistent, guestName, notice, focusFirst, onJoin, onRemoved }) {
  const { data, error, offline } = usePolling((v, opts) => cataApi.state(code, token, v, opts));
  const [, redraw] = useReducer((n) => n + 1, 0);
  const [save, setSave] = useState({ status: null, message: null });
  const latest = useRef(null);
  latest.current = data;
  const headingRef = useRef(null);
  const settle = useRef(null);

  const queue = useMemo(
    () =>
      createSaveQueue({
        drafts,
        save: (key, answers, opts) => {
          const { listo, position, moment } = parseKey(key);
          if (listo) return cataApi.listo(code, token, listo, answers.done, opts);
          if (moment) return cataApi.savePicks(code, token, moment, position, answers.words, opts);
          return cataApi.save(code, token, position, answers, opts);
        },
        isOpen: (key) => (byMoments(latest.current) ? keyOpen(latest.current, key) : coffeeOpen(latest.current, key)),
        waitFor: (key) => listoWaitsFor(drafts, key),
        persistent,
        onStatus: setSave,
        onRemoved,
        onSettled: () => settle.current(),
      }),
    [code, token, drafts, persistent, onRemoved],
  );
  useEffect(() => queue.stop, [queue]);

  useEffect(() => {
    if (error?.status === 401) onRemoved();
  }, [error, onRemoved]);

  settle.current = () => {
    const state = latest.current;
    if (!state?.coffees) return;
    const settled = byMoments(state) ? reconcileMoments(drafts, state, queue.busy) : reconcile(drafts, state, queue.busy);
    for (const key of settled) queue.send(key);
    redraw();
  };

  useEffect(() => {
    if (!data?.coffees) return;
    // A new phone for the same guest picks up what the server already has for the open coffee, or for the current stage.
    const { stage, status } = data.session;
    for (const c of data.coffees) {
      if (byMoments(data)) {
        if (status !== "abierta") continue;
        if (stage === "cierre" && c.answers && !drafts.all()[c.position]) drafts.adopt(c.position, c.answers);
        const key = draftKey(c.position, stage);
        if (c.moments?.[stage] && !drafts.all()[key]) drafts.adopt(key, { words: c.moments[stage] });
      } else if (c.state === "abierto" && c.answers && !drafts.all()[c.position]) drafts.adopt(c.position, c.answers);
    }
    settle.current();
  }, [data, drafts]);

  const screen = data ? guestScreen(data, Boolean(token)) : null;
  const stage = data?.session.stage ?? null;
  const screenKey = screen && `${screen}:${data.current ?? ""}:${stage ?? ""}`;
  // The stage this phone first saw; any later one arrived while the guest was here and is announced.
  const firstStage = useRef(undefined);
  if (data && firstStage.current === undefined) firstStage.current = stage;
  const seen = useRef(focusFirst ? null : undefined);
  useEffect(() => {
    if (!screenKey) return;
    if (seen.current !== undefined && seen.current !== screenKey) headingRef.current?.focus();
    seen.current = screenKey;
  }, [screenKey]);

  const change = (key, patch) => {
    drafts.set(key, patch);
    redraw();
    queue.change(key);
  };
  const stageDone = (s) => (drafts.all()[listoKey(s)] ? drafts.get(listoKey(s)).done : (data?.done ?? []).includes(s));

  const ownFor = (coffee) => {
    if (byMoments(data)) return momentOwn(coffee, drafts);
    return drafts.all()[coffee.position] ? drafts.get(coffee.position) : coffee.answers;
  };

  if (error?.status === 404) {
    return (
      <h1 ref={headingRef} tabIndex={-1} className="cata-h1">
        No encontramos esta cata.
      </h1>
    );
  }
  const trouble = offline && (
    <p role="status" className="cata-notice">
      {OFFLINE}
    </p>
  );
  if (!data) {
    return (
      <>
        <p role="status">Preparando tu cata…</p>
        {trouble}
      </>
    );
  }
  const view = () => {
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
            <Welcome hand="ya casi, ve oliendo" />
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
            vocabulary={session.vocabulary}
            words={session.words}
            answers={drafts.get(current.position)}
            status={save.status}
            message={save.message}
            onChange={(patch) => change(current.position, patch)}
          />
        );
      case "moment":
        return (
          <MomentSheet
            key={stage}
            ref={headingRef}
            stage={stage}
            coffees={data.coffees}
            drafts={drafts}
            done={stageDone(stage)}
            arrived={stage !== firstStage.current}
            status={save.status}
            message={save.message}
            onPicks={(position, words) => change(draftKey(position, stage), { words })}
            onDone={(done) => change(listoKey(stage), { done })}
          />
        );
      case "cierre":
        return (
          <CierreSheet
            key={stage}
            ref={headingRef}
            total={session.total}
            coffees={data.coffees}
            drafts={drafts}
            done={stageDone(stage)}
            arrived={stage !== firstStage.current}
            status={save.status}
            message={save.message}
            onChange={(position, patch) => change(draftKey(position), patch)}
            onDone={(done) => change(listoKey(stage), { done })}
          />
        );
      case "results":
        return (
          <section>
            <h1 ref={headingRef} tabIndex={-1} className="cata-h1">
              Ya vienen los resultados
            </h1>
            <p>Suelta el teléfono: ahora los vemos juntos.</p>
          </section>
        );
      case "count":
        return <Count ref={headingRef} group={current.group} own={ownFor(current)} />;
      case "reveal":
        return (
          <RevealCard ref={headingRef} level={1} staged position={current.position} identity={current.identity} group={current.group} own={ownFor(current)}>
            <p className="cata-reveal-part">En un momento seguimos con el siguiente café.</p>
          </RevealCard>
        );
      default:
        return <Summary ref={headingRef} name={session.name} vocabulary={session.vocabulary} coffees={data.coffees} ownFor={ownFor} finale={data.finale} />;
    }
  };

  return (
    <>
      {trouble}
      {view()}
    </>
  );
}
