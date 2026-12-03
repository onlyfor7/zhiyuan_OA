import { describe, expect, it } from "vitest";

import { getMissingExpenseFields, rootErrorMessage } from "../../src/lib/form";

describe("rootErrorMessage 解析 Zod JSON 报错（Bug #7）", () => {
  it("解析单条 Zod JSON 数组错误为人类可读中文提示", () => {
    const raw =
      '[{"origin":"string","code":"too_small","minimum":1,"inclusive":true,"path":["items",0,"description"],"message":"明细说明必填"}]';
    expect(rootErrorMessage(new Error(raw))).toBe("明细说明必填");
  });

  it("解析多条 Zod 错误并去重拼接", () => {
    const raw = JSON.stringify([
      { path: ["items", 0, "description"], message: "明细说明必填" },
      { path: ["items", 1, "description"], message: "明细说明必填" },
      { path: ["reason"], message: "报销事由必填" },
    ]);
    expect(rootErrorMessage(new Error(raw))).toBe("明细说明必填；报销事由必填");
  });

  it("非 JSON 或普通错误文案原样透传", () => {
    expect(rootErrorMessage(new Error("票据号与金额重复"))).toBe("票据号与金额重复");
    expect(rootErrorMessage(new Error("[not valid json"))).toBe("[not valid json");
  });
});

describe("getMissingExpenseFields 费用报销必填校验（Bug #7）", () => {
  it("所有必填项齐全时返回空数组", () => {
    expect(
      getMissingExpenseFields({
        reason: "差旅住宿报销",
        items: [{ projectId: "p-1", date: "2026-11-30", amountCents: 40000, description: "酒店住宿两晚" }],
      }),
    ).toEqual([]);
  });

  it("明细说明为空时精确提示到行号", () => {
    expect(
      getMissingExpenseFields({
        reason: "差旅住宿报销",
        items: [{ projectId: "p-1", date: "2026-11-30", amountCents: 40000, description: "   " }],
      }),
    ).toEqual(["第 1 行明细说明"]);
  });

  it("缺失多项时按行号完整列出", () => {
    expect(
      getMissingExpenseFields({
        reason: "",
        items: [{ projectId: "", date: "", amountCents: 0, description: "" }],
      }),
    ).toEqual(["报销事由", "第 1 行所属项目", "第 1 行费用日期", "第 1 行金额（须大于 0）", "第 1 行明细说明"]);
  });
});
