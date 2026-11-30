import { describe, expect, it } from "vitest";

import { getMissingProjectCreateFields } from "../../src/lib/form";

describe("新建项目表单必填校验提示（ProjectCreatePage）", () => {
  it("所有必填项齐全时返回空数组", () => {
    expect(
      getMissingProjectCreateFields({
        templateId: "tpl-1",
        name: "比博思特技术服务项目",
        startDate: "2026-11-30",
        clientId: "client-1",
        matterId: "matter-1",
      }),
    ).toEqual([]);
  });

  it("逐项列出缺失字段（含纯空格项目名）", () => {
    expect(
      getMissingProjectCreateFields({
        templateId: null,
        name: "   ",
        startDate: "",
        clientId: "",
        matterId: "",
      }),
    ).toEqual(["项目模板", "项目名称", "开始日期", "客户与所属事项（请从下拉列表中选择）"]);
  });

  it("已选客户但未选事项时给出更精确的事项提示", () => {
    expect(
      getMissingProjectCreateFields({
        templateId: "tpl-1",
        name: "测试项目",
        startDate: "2026-11-30",
        clientId: "client-1",
        matterId: "",
      }),
    ).toEqual(["所属事项（请从下拉列表中选择）"]);
  });
});
