import React, { useMemo } from "react";
import { qrModules } from "./qr.js";

export const guestUrl = (code) => `${location.origin}/cata/${code}`;

export function Qr({ value, size, label }) {
  const { modules, path } = useMemo(() => {
    const { size: n, dark } = qrModules(value);
    let d = "";
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (dark(r, c)) d += `M${c} ${r}h1v1h-1z`;
    return { modules: n, path: d };
  }, [value]);

  return (
    <svg
      className="cata-qr"
      role="img"
      aria-label={label}
      style={{ width: size, height: size }}
      viewBox={`0 0 ${modules} ${modules}`}
      shapeRendering="crispEdges"
    >
      <rect width={modules} height={modules} fill="var(--crema-de-papel)" />
      <path d={path} fill="var(--cafe-de-origen)" />
    </svg>
  );
}
