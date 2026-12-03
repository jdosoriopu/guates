import React from "react";
import { routeFor } from "./routes.js";

export { routeFor };

// Guest arrives in Task 6 and Pantalla in Task 7; until then each view is a placeholder.
export function App() {
  const route = routeFor(window.location.pathname, window.location.search);
  return (
    <main className="cata-main">
      {route.name === "missing" ? (
        <p>Para entrar a una cata, abre el enlace o escanea el código que te compartieron.</p>
      ) : (
        <p role="status">{route.name === "room" ? "Preparando la pantalla de la cata…" : "Preparando tu cata…"}</p>
      )}
    </main>
  );
}
