import React from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "react-hot-toast";
import App from "./App";
import { AppErrorBoundary } from "./components/ui/AppErrorBoundary";
import { initSentry } from "./lib/sentry";
import { wakeRender } from "./services/renderWake";
import "./index.css";

initSentry();
void wakeRender(import.meta.env.VITE_API_URL ?? "");

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      refetchOnWindowFocus: false
    }
  }
});

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <AppErrorBoundary>
      <QueryClientProvider client={queryClient}>
        <BrowserRouter>
          <App />
        </BrowserRouter>
        <Toaster
          position="top-right"
          toastOptions={{
            style: {
              background: "var(--bg-surface)",
              color: "var(--text-ink)",
              border: "1px solid var(--border-default)",
              boxShadow: "0 4px 12px rgba(15, 23, 42, 0.08)"
            },
            ariaProps: {
              role: "status",
              "aria-live": "polite"
            }
          }}
        />
      </QueryClientProvider>
    </AppErrorBoundary>
  </React.StrictMode>
);
