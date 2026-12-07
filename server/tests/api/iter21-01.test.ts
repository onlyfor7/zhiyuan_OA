import "./env-setup";

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import pg from "pg";

import { closeDb } from "../../src/db/client";
import { TEST_DATABASE_URL } from "../db/helpers";
import { getApp, loginAs, setupDatabase, trpc, trpcError } from "./helpers";

/**
 * 迭代 21 · 工单 01 服务端加固：
 * §1 向导装载/保存路径 200 或如实 4xx（非裸 500）；§2 总览 progressSummary 结构化口径；
 * §3 O-20-5-12 withdraw 链（custom_form 撤回业务回写）+ 存量对受控纠正闭环；
 * §4 forms.create 绑定流 definition_version=2；§5 flow 重名 unique→409。
 */

const uuid = () => crypto.randomUUID();
const YEAR = new Date().getFullYear();

const v2Def = (nodes: unknown[]) => ({
  schemaVersion: 2,
  settings: { allowWithdrawPending: true, dedupeApprover: "once", titleTemplate: null, summaryFieldKeys: [] },
  nodes,
});

const approvalNode = (name: string, approver: Record<string, unknown>) => ({
  type: "approval",
  name,
  approvalType: "manual",
  approver,
  countersign: "any",
  sameAsInitiator: "skip",
  ops: { transfer: true, returnBack: "none", requireCommentOnReject: true, requireCommentOnApprove: false },
});

async function query<T>(sql: string, params: unknown[] = []): Promise<T[]> {
  const client = new pg.Client({ connectionString: TEST_DATABASE_URL });
  await client.connect();
  try {
    const result = await client.query(sql, params);
    return result.rows as T[];
  } finally {
    await client.end();
  }
}

describe("21-01 服务端加固", () => {
  let app: Awaited<ReturnType<typeof getApp>>;
  let sysadminCookie: string;
  let memberCookie: string;
  let presalesCookie: string;
  let pmCookie: string;
  let presalesId: string;
  let pmId: string;

  beforeAll(async () => {
    await setupDatabase();
    app = await getApp();
    sysadminCookie = (await loginAs(app, "zhaokai@lexflow.demo")).cookie;
    memberCookie = (await loginAs(app, "guanchen@lexflow.demo")).cookie;
    presalesCookie = (await loginAs(app, "hezhiyuan@lexflow.demo")).cookie;
    pmCookie = (await loginAs(app, "wangbaozhuo@lexflow.demo")).cookie;
    const ids = await query<{ id: string; email: string }>(
      `SELECT id, email FROM users WHERE email IN ('hezhiyuan@lexflow.demo','wangbaozhuo@lexflow.demo')`,
    );
    presalesId = ids.find((u) => u.email.startsWith("hezhiyuan"))!.id;
    pmId = ids.find((u) => u.email.startsWith("wangbaozhuo"))!.id;
  });

  afterAll(async () => {
    await closeDb();
  });

  it("§1 向导装载/保存路径：create/updateDraft/getById 200 或如实 4xx（无裸 500）", async () => {
    // 向导首存载荷（空 fields + 默认 visibility）
    const created = await trpc(app, "forms.create", {
      cookie: sysadminCookie,
      input: { name: "21-01 向导探针", description: "", icon: "ClipboardList", groupName: "通用", visibility: { mode: "all", roleKeys: [], userIds: [] }, formSchema: { fields: [] } },
    });
    expect(created.status, JSON.stringify(created.json).slice(0, 200)).toBe(200);
    const form = (created.json as { result: { data: { id: string; flowId: string; rowVersion: number } } }).result.data;
    // 自动保存载荷（表单+流程 updateDraft 链）
    const upd = await trpc(app, "forms.updateDraft", {
      cookie: sysadminCookie,
      input: { id: form.id, rowVersion: form.rowVersion, name: "21-01 向导探针·改", formSchema: { fields: [{ key: "memo", label: "事由", control: "text", required: true }] } },
    });
    expect(upd.status).toBe(200);
    const flUpd = await trpc(app, "flow.updateDraft", {
      cookie: sysadminCookie,
      input: { id: form.flowId, rowVersion: 0, name: "21-01 向导探针·改", definitionJson: v2Def([approvalNode("审", { kind: "user", userId: presalesId })]) },
    });
    expect(flUpd.status).toBe(200);
    const get = await trpc(app, "flow.getById", { cookie: sysadminCookie, method: "GET", input: { id: form.flowId } });
    expect(get.status).toBe(200);
    // 如实 4xx：非法 schema → 400 fieldErrors（非 500）
    const bad = await trpc(app, "forms.updateDraft", {
      cookie: sysadminCookie,
      input: { id: form.id, rowVersion: 1, formSchema: { fields: [{ key: "Bad Key!", label: "x", control: "text", required: false }] } },
    });
    expect(bad.status).toBe(400);
    expect(trpcError(bad).fieldErrors).toBeTruthy();
  });

  it("§2 总览 progressSummary：售前项目（有任务）输出完成度；无任务项目 completionPct=null", async () => {
    const list = await trpc(app, "project.list", { cookie: pmCookie, method: "GET" });
    const projA = (list.json as { result: { data: { items: Array<{ id: string; code: string }> } } }).result.data.items
      .find((p) => p.code === `PRJ-${YEAR}-00001`)!.id;
    const ov = await trpc(app, "project.overview", { cookie: pmCookie, method: "GET", input: { projectId: projA } });
    expect(ov.status).toBe(200);
    const d = (ov.json as { result: { data: { progressSummary: { completionPct: number | null; totalTasks: number; doneTasks: number; basis: string } } } }).result.data;
    expect(d.progressSummary).toBeTruthy();
    expect(d.progressSummary.totalTasks).toBeGreaterThan(0);
    expect(d.progressSummary.completionPct).toBe(Math.round((d.progressSummary.doneTasks / d.progressSummary.totalTasks) * 100));
    expect(d.progressSummary.basis).toContain("服务端统一计算");
  });

  it("§3 withdraw 链：custom_form 撤回 → 请求 withdrawn（handlerFor 修复钉住）；存量对受控纠正闭环", async () => {
    // custom_form 提交 → genericRequest.withdraw → 请求 withdrawn（修复前永挂 pending_approval）
    const f = await trpc(app, "forms.create", { cookie: sysadminCookie, input: { name: "21-01 撤回链", visibility: { mode: "all" } } });
    const fd = (f.json as { result: { data: { id: string; code: string; flowId: string; rowVersion: number } } }).result.data;
    const fl = await trpc(app, "flow.getById", { cookie: sysadminCookie, input: { id: fd.flowId }, method: "GET" });
    await trpc(app, "flow.updateDraft", { cookie: sysadminCookie, input: { id: fd.flowId, rowVersion: (fl.json as { result: { data: { rowVersion: number } } }).result.data.rowVersion, definitionJson: v2Def([approvalNode("审", { kind: "user", userId: presalesId })]) } });
    const pub = await trpc(app, "forms.publish", { cookie: sysadminCookie, input: { id: fd.id, rowVersion: fd.rowVersion } });
    expect(pub.status).toBe(200);
    const r = await trpc(app, "genericRequest.create", { cookie: memberCookie, input: { requestType: fd.code, title: "撤回链", reason: "x", payload: {} } });
    const rid = (r.json as { result: { data: { id: string; rowVersion: number } } }).result.data;
    const s = await trpc(app, "genericRequest.submit", { cookie: memberCookie, input: { id: rid.id, rowVersion: rid.rowVersion, idempotencyKey: uuid() } });
    expect(s.status).toBe(200);
    const detail = await trpc(app, "genericRequest.getById", { cookie: memberCookie, method: "GET", input: { id: rid.id } });
    const rv = (detail.json as { result: { data: { rowVersion: number } } }).result.data.rowVersion;
    const w = await trpc(app, "genericRequest.withdraw", { cookie: memberCookie, input: { id: rid.id, rowVersion: rv } });
    expect(w.status, JSON.stringify(w.json).slice(0, 250)).toBe(200);
    const after = await query<{ status: string }>(`SELECT status FROM generic_requests WHERE id=$1`, [rid.id]);
    expect(after[0].status).toBe("withdrawn"); // 修复钉住：业务单随实例同步 withdrawn

    // 存量对闭环：构造 stuck pair（请求 pending_approval + 实例 withdrawn，模拟 13 条残留）→ correctRecord 闭环
    const r2 = await trpc(app, "genericRequest.create", { cookie: memberCookie, input: { requestType: fd.code, title: "存量对", reason: "x", payload: {} } });
    const rid2 = (r2.json as { result: { data: { id: string; rowVersion: number } } }).result.data;
    const s2 = await trpc(app, "genericRequest.submit", { cookie: memberCookie, input: { id: rid2.id, rowVersion: rid2.rowVersion, idempotencyKey: uuid() } });
    const inst2 = (s2.json as { result: { data: { instance: { id: string } } } }).result.data.instance.id;
    // 测试夹具：直接把实例置 withdrawn（模拟历史缺陷产物；禁裸 SQL 仅约束 dev 闭环，测试夹具不受限）
    await query(`UPDATE approval_instances SET status='withdrawn' WHERE id=$1`, [inst2]);
    const stuck = await query<{ status: string }>(`SELECT status FROM generic_requests WHERE id=$1`, [rid2.id]);
    expect(stuck[0].status).toBe("pending_approval");
    // 业务端点已不可闭环（engine 409）——走受控纠正
    const rv2 = (await query<{ row_version: number }>(`SELECT row_version FROM generic_requests WHERE id=$1`, [rid2.id]))[0].row_version;
    const corrected = await trpc(app, "admin.correctRecord", {
      cookie: sysadminCookie,
      input: { object: "genericRequest", id: rid2.id, rowVersion: rv2, patch: { status: "withdrawn" }, reason: "O-20-5-12 存量业务闭环" },
    });
    expect(corrected.status, JSON.stringify(corrected.json).slice(0, 250)).toBe(200);
    const closed = await query<{ status: string }>(`SELECT status FROM generic_requests WHERE id=$1`, [rid2.id]);
    expect(closed[0].status).toBe("withdrawn");
    const audit = await query<{ n: number }>(`SELECT count(*)::int AS n FROM audit_events WHERE action='admin.correctRecord' AND target_id=$1`, [rid2.id]);
    expect(audit[0].n).toBe(1);
    // 守卫：审批进行中不可纠正闭环
    const r3 = await trpc(app, "genericRequest.create", { cookie: memberCookie, input: { requestType: fd.code, title: "在途", reason: "x", payload: {} } });
    const rid3 = (r3.json as { result: { data: { id: string; rowVersion: number } } }).result.data;
    await trpc(app, "genericRequest.submit", { cookie: memberCookie, input: { id: rid3.id, rowVersion: rid3.rowVersion, idempotencyKey: uuid() } });
    const blocked = await trpc(app, "admin.correctRecord", {
      cookie: sysadminCookie,
      input: { object: "genericRequest", id: rid3.id, rowVersion: 0, patch: { status: "withdrawn" }, reason: "试图闭环在途" },
    });
    expect(blocked.status).toBe(409);
  });

  it("§4 forms.create 绑定流 definition_version=2；§5 重名创建/改名 → 409 非 500", async () => {
    const f = await trpc(app, "forms.create", { cookie: sysadminCookie, input: { name: "21-01 dv 探针", visibility: { mode: "all" } } });
    const fd = (f.json as { result: { data: { flowId: string } } }).result.data;
    const dv = await query<{ definition_version: number }>(`SELECT definition_version FROM flow_definitions WHERE id=$1`, [fd.flowId]);
    expect(dv[0].definition_version).toBe(2);

    // 重名创建：同名 → versionNo 递增（正常）；并发同名撞唯一 → 409（用同名两连发模拟）
    const name = `21-01 重名流-${uuid().slice(0, 8)}`;
    const mk = () =>
      trpc(app, "flow.createDraft", {
        cookie: sysadminCookie,
        input: { name, scope: "global", bizBinding: "generic_request", definitionJson: v2Def([approvalNode("审", { kind: "user", userId: presalesId })]) },
      });
    const [c1, c2] = await Promise.all([mk(), mk()]);
    const statuses = [c1.status, c2.status].sort();
    expect(statuses[0]).toBe(200);
    expect([200, 409]).toContain(statuses[1]); // 并发撞车映射 409 而非 500
    // 改名为既有 (name,version_no) → 409
    const other = await trpc(app, "flow.createDraft", {
      cookie: sysadminCookie,
      input: { name: `${name}-乙`, scope: "global", bizBinding: "generic_request", definitionJson: v2Def([approvalNode("审", { kind: "user", userId: presalesId })]) },
    });
    const otherId = (other.json as { result: { data: { id: string; rowVersion: number } } }).result.data;
    const firstId = ((c1.status === 200 ? c1 : c2).json as { result: { data: { id: string } } }).result.data.id;
    const firstName = (await query<{ name: string }>(`SELECT name FROM flow_definitions WHERE id=$1`, [firstId]))[0].name;
    const rename = await trpc(app, "flow.updateDraft", {
      cookie: sysadminCookie,
      input: { id: otherId.id, rowVersion: otherId.rowVersion, name: firstName },
    });
    expect(rename.status).toBe(409);
    expect(trpcError(rename).businessCode).toBe("STATE_CONFLICT");
  });
});
