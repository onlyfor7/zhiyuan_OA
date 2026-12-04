/**
 * 动态分包（lazy import）失效检测与一次性自动刷新守卫：
 * 前端重新构建发版后，浏览器若仍停留于发版前的旧页签，动态 import 旧哈希 chunk 会触发加载失败。
 * 本模块在 15 秒防循环冷却窗内自动 reload 一次，拉取最新 index.html 与分包清单。
 */

const RELOAD_GUARD_KEY = "lexflow-chunk-reload-ts";
const RELOAD_COOLDOWN_MS = 15_000;

const CHUNK_ERROR_PATTERNS = [
  "Failed to fetch dynamically imported module",
  "Importing a module script failed",
  "error loading dynamically imported module",
  "Loading chunk",
  "ChunkLoadError",
];

export function isChunkLoadError(error: unknown): boolean {
  if (!error) return false;
  const name = error instanceof Error ? error.name : "";
  const message =
    error instanceof Error
      ? error.message
      : typeof error === "string"
        ? error
        : "";
  if (name === "ChunkLoadError") return true;
  return CHUNK_ERROR_PATTERNS.some((p) => message.includes(p));
}

export function tryReloadOnceForChunkError(): boolean {
  if (typeof window === "undefined") return false;
  try {
    const now = Date.now();
    const lastRaw = window.sessionStorage.getItem(RELOAD_GUARD_KEY);
    const last = lastRaw ? Number(lastRaw) : 0;
    if (last && now - last < RELOAD_COOLDOWN_MS) {
      return false;
    }
    window.sessionStorage.setItem(RELOAD_GUARD_KEY, String(now));
  } catch {
    // 隐私模式禁用 sessionStorage 时直接允许刷新一次
  }
  window.location.reload();
  return true;
}
