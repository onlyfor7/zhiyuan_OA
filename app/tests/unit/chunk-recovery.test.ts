import { describe, expect, it } from "vitest";

import { isChunkLoadError } from "../../src/lib/chunk-recovery";
import { getMissingTravelFields } from "../../src/lib/form";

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

describe("getMissingTravelFields 出差申请三页签必填校验", () => {
  it("三页签均填写完整时返回空缺失项", () => {
    expect(
      getMissingTravelFields({
        projectId: "p-1",
        destination: "上海",
        reason: "客户现场联调",
        startOn: "2026-12-05",
        endOn: "2026-12-06",
        segments: [{ startAt: "2026-12-05T09:00", endAt: "2026-12-05T12:00" }],
        borrow: false,
        borrowYuan: "",
      }),
    ).toEqual({ firstTab: null, missing: [] });
  });

  it("行程段缺少起止时间时精确指向行程段页签", () => {
    const r = getMissingTravelFields({
      projectId: "p-1",
      destination: "上海",
      reason: "客户现场联调",
      startOn: "2026-12-05",
      endOn: "2026-12-06",
      segments: [{ startAt: "", endAt: "" }],
      borrow: false,
      borrowYuan: "",
    });
    expect(r.firstTab).toBe("segments");
    expect(r.missing).toEqual([
      "【行程段】第 1 段开始时间（需填完整日期与时分）",
      "【行程段】第 1 段结束时间（需填完整日期与时分）",
    ]);
  });
});
