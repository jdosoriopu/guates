import React, { useEffect, useId, useRef } from "react";
import { CATA_STATUS } from "./cata-logic.js";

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
