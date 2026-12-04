import React, { useRef } from "react";

// Beans added after the row first appeared drop in; the ones already there when the screen loaded just sit.
export function Beans({ total, filled }) {
  const first = useRef(total);
  return (
    <span className="cata-beans" aria-hidden="true">
      {Array.from({ length: total }, (_, i) => (
        <span key={i} className={["cata-beans-one", i < filled && "is-on", i >= first.current && "is-new"].filter(Boolean).join(" ")} />
      ))}
    </span>
  );
}
