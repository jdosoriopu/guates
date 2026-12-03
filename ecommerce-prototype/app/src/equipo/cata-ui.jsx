import React, { useEffect, useId, useRef, useState } from "react";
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

const nameOf = (el) => el.getAttribute("aria-label") || el.textContent.trim();

// Destructive steps ask in place, like "Anular" on an order: the question, then a yes and a no.
// Cancelling hands the focus back to the control that asked. That control is usually unmounted while the question
// shows, so it is found again by its name inside the block that held the question.
export function Confirm({ message, confirmLabel, busy, onConfirm, onCancel }) {
  const { Button } = window.Guates;
  const id = useId();
  const ref = useRef(null);
  // Read while rendering: by the time an effect runs, the control that asked is already out of the page.
  const [asked] = useState(() => document.activeElement);
  const home = useRef(null);
  useEffect(() => {
    home.current = ref.current?.parentElement;
    ref.current?.querySelector("button")?.focus();
  }, []);
  const cancel = () => {
    onCancel();
    if (!asked || asked === document.body) return;
    const name = nameOf(asked);
    setTimeout(() => {
      const back = asked.isConnected ? asked : [...(home.current?.querySelectorAll("button, a") ?? [])].find((el) => nameOf(el) === name);
      back?.focus();
    }, 0);
  };
  return (
    <div
      ref={ref}
      className="eq-confirm"
      role="group"
      aria-labelledby={id}
      onKeyDown={(e) => {
        if (e.key === "Escape") cancel();
      }}
    >
      <p id={id} className="body">
        {message}
      </p>
      <div className="eq-actions">
        <Button type="button" disabled={busy} onClick={onConfirm}>
          {confirmLabel}
        </Button>
        <Button variant="secondary" type="button" onClick={cancel}>
          Cancelar
        </Button>
      </div>
    </div>
  );
}
