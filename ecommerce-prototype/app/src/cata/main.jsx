import React from "react";
import { createRoot } from "react-dom/client";
import "../../../../guates-design-system/components/bundle.css";
import "./cata.css";

async function start() {
  const { App } = await import("./App.jsx");
  createRoot(document.getElementById("root")).render(<App />);
}

start().catch((error) => {
  console.error(error);
  document.getElementById("root").textContent = "No pudimos abrir la cata. Recarga la página para volver a intentarlo.";
});
