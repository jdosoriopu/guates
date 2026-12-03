import React, { Suspense, lazy } from "react";
import { routeFor } from "./routes.js";
import { Guest } from "./Guest.jsx";

export { routeFor };

// Only the room screen needs the QR encoder and the logo, so guests' phones never download them.
const Pantalla = lazy(() => import("./Pantalla.jsx").then((m) => ({ default: m.Pantalla })));

export function App() {
  const route = routeFor(window.location.pathname, window.location.search);
  if (route.name === "room") {
    return (
      <main className="cata-main cata-main--room">
        <Suspense fallback={<p role="status">Preparando la pantalla de la cata…</p>}>
          <Pantalla code={route.code} urlKey={route.key} />
        </Suspense>
      </main>
    );
  }
  return (
    <main className="cata-main">
      {route.name === "missing" ? (
        <p>Para entrar a una cata, abre el enlace o escanea el código que te compartieron.</p>
      ) : (
        <Guest code={route.code} />
      )}
    </main>
  );
}
