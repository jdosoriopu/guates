import React, { useEffect, useState } from "react";
import { recolour } from "./Illustration.jsx";

export function Logo({ className = "cata-room-logo" }) {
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
  return <span className={className} role="img" aria-label="Guates" dangerouslySetInnerHTML={markup ? { __html: markup } : undefined} />;
}
