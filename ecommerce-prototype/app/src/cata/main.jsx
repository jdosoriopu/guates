import React from "react";
import { createRoot } from "react-dom/client";
import "../../../../guates-design-system/components/bundle.css";
import "./cata.css";
import "./shared.css";
import "./experience.css";
import { App } from "./App.jsx";

const FAILED = "No pudimos abrir la cata. Recarga la página para volver a intentarlo.";

class Boundary extends React.Component {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(error) {
    console.error(error);
  }
  render() {
    return this.state.failed ? <p role="alert">{FAILED}</p> : this.props.children;
  }
}

try {
  createRoot(document.getElementById("root")).render(
    <Boundary>
      <App />
    </Boundary>,
  );
} catch (error) {
  console.error(error);
  document.getElementById("root").textContent = FAILED;
}
