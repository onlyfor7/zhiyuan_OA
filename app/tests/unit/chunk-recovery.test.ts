import { describe, expect, it } from "vitest";

import { isChunkLoadError } from "../../src/lib/chunk-recovery";
import {
  validateTravelBasic,
  validateTravelCost,
  validateTravelSegments,
} from "../../src/lib/form";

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

describe("出差申请分步字段级校验（点击下一步就地提示）", () => {
  it("基本页签缺项与日期倒挂按字段返回错误", () => {
    expect(
      validateTravelBasic({
        projectId: "",
        destination: " ",
        reason: "",
        startOn: "2026-12-10",
        endOn: "2026-12-08",
      }),
    ).toEqual({
      projectId: "请选择所属项目",
      destination: "请填写目的地",
      reason: "请填写出差事由",
      endOn: "结束日期不能早于开始日期",
    });
    expect(
      validateTravelBasic({
        projectId: "p-1",
        destination: "上海",
        reason: "现场联调",
        startOn: "2026-12-08",
        endOn: "2026-12-10",
      }),
    ).toEqual({});
  });

  it("行程段页签按行程段 key 返回起止时间错误与倒挂错误", () => {
    expect(
      validateTravelSegments([
        { key: "s1", startAt: "", endAt: "" },
        { key: "s2", startAt: "2026-12-08T12:00", endAt: "2026-12-08T09:00" },
      ]),
    ).toEqual({
      byKey: {
        s1: {
          startAt: "请填写完整的开始日期与时间",
          endAt: "请填写完整的结束日期与时间",
        },
        s2: {
          endAt: "结束时间须晚于开始时间",
        },
      },
    });
  });

  it("费用与借款页签在勾选借款且未填有效金额时报错", () => {
    expect(validateTravelCost({ borrow: true, borrowYuan: "" })).toEqual({
      borrowYuan: "勾选借款出差时，须填写大于 0 的借款金额",
    });
    expect(validateTravelCost({ borrow: false, borrowYuan: "" })).toEqual({});
  });
});
