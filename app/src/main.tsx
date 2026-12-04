import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router";
import { QueryClientProvider } from "@tanstack/react-query";

import "./index.css";
import "./App.css";
import "./shell.css";
import "./governance.css";
import App from "./App.tsx";
import { tryReloadOnceForChunkError } from "./lib/chunk-recovery.ts";
import { queryClient, TRPCProvider, trpcClient } from "./lib/trpc.ts";

// 发版后旧页签动态加载已移除的旧哈希分包时，拦截 vite:preloadError 自动刷新一次拉取最新入口
window.addEventListener("vite:preloadError", (event) => {
  event.preventDefault();
  tryReloadOnceForChunkError();
});

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <TRPCProvider trpcClient={trpcClient} queryClient={queryClient}>
        <BrowserRouter>
          <App />
        </BrowserRouter>
      </TRPCProvider>
    </QueryClientProvider>
  </StrictMode>,
);
