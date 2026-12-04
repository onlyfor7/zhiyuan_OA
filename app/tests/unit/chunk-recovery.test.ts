import { describe, expect, it } from "vitest";

import { isChunkLoadError } from "../../src/lib/chunk-recovery";

describe("isChunkLoadError 动态分包失效检测（Bug 12/4-#2）", () => {
  it("识别常见浏览器动态模块加载失败错误", () => {
    expect(
      isChunkLoadError(
        new TypeError(
          "Failed to fetch dynamically imported module: http://182.92.206.62:8080/assets/TravelDetailPage-D2EKhzko.js",
        ),
      ),
    ).toBe(true);
    expect(isChunkLoadError(new Error("Importing a module script failed."))).toBe(true);
    expect(isChunkLoadError(new Error("error loading dynamically imported module"))).toBe(true);
    const chunkErr = new Error("Loading chunk 42 failed");
    chunkErr.name = "ChunkLoadError";
    expect(isChunkLoadError(chunkErr)).toBe(true);
  });

  it("普通业务报错与空值不误判为分包失效", () => {
    expect(isChunkLoadError(new Error("网络请求超时"))).toBe(false);
    expect(isChunkLoadError(null)).toBe(false);
    expect(isChunkLoadError(undefined)).toBe(false);
  });
});
