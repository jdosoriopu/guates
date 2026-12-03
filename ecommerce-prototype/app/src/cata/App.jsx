import React from "react";
import { routeFor } from "./routes.js";
import { Guest } from "./Guest.jsx";

export { routeFor };

// Pantalla arrives in Task 7; until then the room view is a placeholder.
export function App() {
  const route = routeFor(window.location.pathname, window.location.search);
  return (
    <main className="cata-main">
      {route.name === "missing" ? (
        <p>Para entrar a una cata, abre el enlace o escanea el código que te compartieron.</p>
      ) : route.name === "guest" ? (
        <Guest code={route.code} />
      ) : (
        <p role="status">Preparando la pantalla de la cata…</p>
      )}
    </main>
  );
}
