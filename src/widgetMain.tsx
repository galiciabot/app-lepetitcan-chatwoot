import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { PublicBookingWidget } from "./components/PublicBookingWidget";
import "./index.css";

createRoot(document.getElementById("widget-root")!).render(
  <StrictMode>
    <div className="min-h-screen bg-background p-4 md:p-8">
      <div className="max-w-3xl mx-auto bg-white rounded-[2rem] shadow-[0_15px_40px_rgba(117,88,72,0.06)] border border-outline-variant/20 overflow-hidden">
        <PublicBookingWidget />
      </div>
    </div>
  </StrictMode>
);