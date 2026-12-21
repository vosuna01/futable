import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { blockPinchZoom } from "./no-zoom";
import "./fonts.css";
import "./styles.css";
import "./brand.css";
import "./club.css";
import "./install.css";
import "./premium.css";
import "./auth.css";
import "./coins.css";
import "./season-countdown.css";
import "./usability.css";
import "./year-recap.css";
// Último: capa de pulido que unifica navegación, pestañas y tipografía.
import "./polish.css";
blockPinchZoom();
createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>,
);
