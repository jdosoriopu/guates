import React, { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { MAX_PICKS } from "../../generated/cata-wheel.js";
import { Flavour } from "./Flavour.jsx";
import { fillOf, labelOf } from "./wheel-logic.js";

const FULL = `Ya llevas ${MAX_PICKS}. Quita una para agregar otra.`;

const CHECK = (
  <svg className="cata-wheel-check" viewBox="0 0 16 16" aria-hidden="true">
    <path d="M2.5 8.5l3.5 3.5 7.5-8" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

function Chip({ entry, label = entry.name, picked, full, onTap }) {
  const noteId = useId();
  return (
    <Flavour
      id={entry.id}
      as="button"
      type="button"
      className="cata-wheel-chip"
      aria-pressed={picked}
      aria-disabled={full && !picked ? true : undefined}
      aria-describedby={entry.note ? noteId : undefined}
      onClick={() => onTap(entry.id, picked)}
    >
      {picked && CHECK}
      <span className="cata-wheel-chip-text">
        <span>{label}</span>
        {entry.note && (
          <span id={noteId} className="cata-wheel-note" aria-hidden="true">
            {entry.note}
          </span>
        )}
      </span>
    </Flavour>
  );
}

export function FamilySheet({ family, picks, onToggle, onClose }) {
  const dialogRef = useRef(null);
  const headingRef = useRef(null);
  const [said, setSaid] = useState("");
  const headingId = useId();
  const full = picks.length >= MAX_PICKS;

  // The page under the sheet must not move. A phone ignores overflow: hidden on the page, so the body is pinned in place
  // at its scrolled offset and the scroll is put back on close, instantly even where scrolling is smooth.
  useEffect(() => {
    const { body } = document;
    const before = body.getAttribute("style");
    const y = window.scrollY;
    Object.assign(body.style, { position: "fixed", top: `-${y}px`, left: "0", right: "0" });
    return () => {
      if (before == null) body.removeAttribute("style");
      else body.setAttribute("style", before);
      window.scrollTo({ top: y, behavior: "instant" });
    };
  }, []);

  useEffect(() => headingRef.current?.focus(), []);

  const tap = (id, picked) => {
    if (!picked && full) return setSaid(FULL);
    setSaid(`${labelOf(id)}, ${picked ? "quitada" : "agregada"}`);
    onToggle(id);
  };

  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  // Listens on the whole page so a tap on the sheet's blank space (focus falls to <body>) cannot let Tab or Escape slip out.
  // Escape closes; Tab and Shift+Tab wrap between the first and last buttons.
  useEffect(() => {
    const keyDown = (e) => {
      if (e.key === "Escape") {
        e.preventDefault();
        closeRef.current();
        return;
      }
      if (e.key !== "Tab") return;
      const buttons = dialogRef.current.querySelectorAll("button");
      const first = buttons[0];
      const last = buttons[buttons.length - 1];
      const active = document.activeElement;
      const inside = dialogRef.current.contains(active);
      if (e.shiftKey && (!inside || active === first || active === headingRef.current)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && (!inside || active === last)) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", keyDown);
    return () => document.removeEventListener("keydown", keyDown);
  }, []);

  const chip = (entry, label) => <Chip key={entry.id} entry={entry} label={label} picked={picks.includes(entry.id)} full={full} onTap={tap} />;
  const branches = family.groups.filter((g) => g.words.length > 0);
  const leaves = family.groups.filter((g) => g.words.length === 0);

  return createPortal(
    <div className="cata-wheel-layer">
      <div className="cata-wheel-scrim" onClick={onClose} />
      <div ref={dialogRef} className="cata-wheel-sheet" role="dialog" aria-modal="true" aria-labelledby={headingId}>
        <h2 ref={headingRef} id={headingId} tabIndex={-1} className="cata-wheel-sheet-head" style={fillOf(family.id)}>
          {family.name}
        </h2>
        <div className="cata-wheel-sheet-body">
          <div className="cata-wheel-chips">{chip(family, `${family.name}, en general`)}</div>
          {branches.map((g) => (
            <div key={g.id} className="cata-wheel-group">
              <p className="cata-wheel-group-label">{g.name}</p>
              <div className="cata-wheel-chips">
                {chip(g, `${g.name}, en general`)}
                {g.words.map((w) => chip(w))}
              </div>
            </div>
          ))}
          {leaves.length > 0 && (
            <div className="cata-wheel-group">
              <p className="cata-wheel-group-label">{branches.length ? "Y también" : "Más preciso"}</p>
              <div className="cata-wheel-chips">{leaves.map((g) => chip(g))}</div>
            </div>
          )}
        </div>
        <div className="cata-wheel-sheet-foot">
          {full && <p className="cata-wheel-full">{FULL}</p>}
          <p className="g-visually-hidden" role="status">
            {said}
          </p>
          <button type="button" className="cata-btn cata-btn--primary" onClick={onClose}>
            Listo
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
