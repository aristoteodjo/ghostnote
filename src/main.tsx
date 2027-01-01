import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { lazy, StrictMode, Suspense } from "react";
import { createRoot } from "react-dom/client";
import { ErrorBoundary } from "@/components/shared/error-boundary";
import { Bubble } from "@/modules/bubble/Bubble";
import "@/styles/globals.css";

const Workspace = lazy(() => import("@/modules/shell/Workspace"));
const isBubble = new URLSearchParams(location.search).get("view") === "bubble";

async function start() {
  if (import.meta.env.DEV && !("__TAURI_INTERNALS__" in window)) {
    (await import("@/lib/dev-mock")).installMock();
  }
  const client = new QueryClient({
    defaultOptions: {
      queries: { retry: false, staleTime: Number.POSITIVE_INFINITY },
    },
  });
  const root = document.getElementById("root");
  if (!root) return;
  createRoot(root).render(
    <StrictMode>
      <ErrorBoundary>
        <QueryClientProvider client={client}>
          {isBubble ? (
            <Bubble />
          ) : (
            <Suspense fallback={null}>
              <Workspace />
            </Suspense>
          )}
        </QueryClientProvider>
      </ErrorBoundary>
    </StrictMode>,
  );
}

void start();
