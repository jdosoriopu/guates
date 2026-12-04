import React, { useEffect, useState } from "react";
import "./shared.css";

// One literal import per name, so Vite gives each illustration its own chunk.
const SOURCES = {
  cafetera: () => import("../../../../guates-design-system/assets/Illustrations/ilustracion-cafetera.svg?raw"),
  chiguiro: () => import("../../../../guates-design-system/assets/Illustrations/ilustracion-chiguiro.svg?raw"),
  colibri: () => import("../../../../guates-design-system/assets/Illustrations/ilustracion-colibri.svg?raw"),
  erizo: () => import("../../../../guates-design-system/assets/Illustrations/ilustracion-erizo.svg?raw"),
  garza: () => import("../../../../guates-design-system/assets/Illustrations/ilustracion-garza.svg?raw"),
  granos: () => import("../../../../guates-design-system/assets/Illustrations/ilustracion-granos.svg?raw"),
  mono: () => import("../../../../guates-design-system/assets/Illustrations/ilustracion-mono.svg?raw"),
  nutria: () => import("../../../../guates-design-system/assets/Illustrations/ilustracion-nutria.svg?raw"),
  pajaro: () => import("../../../../guates-design-system/assets/Illustrations/ilustracion-pajaro.svg?raw"),
  perezoso: () => import("../../../../guates-design-system/assets/Illustrations/ilustracion-perezoso.svg?raw"),
};

export const recolour = (svg) => svg.replace(/(<svg\b[^>]*?\s)fill="#[0-9a-fA-F]{3,8}"/, '$1fill="currentColor"');

export function Illustration({ name, color, size = 160, title }) {
  const [markup, setMarkup] = useState(null);

  useEffect(() => {
    let live = true;
    setMarkup(null);
    // A drawing that cannot load leaves its square empty; the reveal reads the same without it.
    (SOURCES[name] ?? SOURCES.granos)().then(
      (m) => live && setMarkup(recolour(m.default)),
      () => {},
    );
    return () => {
      live = false;
    };
  }, [name]);

  return (
    <span
      className="cata-illustration"
      role="img"
      aria-label={title}
      style={{ width: size, height: size, color: `var(--${color})` }}
      dangerouslySetInnerHTML={markup ? { __html: markup } : undefined}
    />
  );
}
