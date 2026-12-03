import { lazy, StrictMode, Suspense } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import "./styles.css";

// The advisor workspace is a separate chunk: clients opening their link never download it.
const AdvisorApp = lazy(() => import("./advisor/AdvisorApp"));
const isAdvisor = window.location.pathname.startsWith("/advisor");

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    {isAdvisor ? (
      <Suspense fallback={null}>
        <AdvisorApp />
      </Suspense>
    ) : (
      <App />
    )}
  </StrictMode>,
);
