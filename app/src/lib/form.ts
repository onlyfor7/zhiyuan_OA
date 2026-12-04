import type { FieldPath, FieldValues, UseFormSetError } from "react-hook-form";

import { businessCodeOf, fieldErrorsOf } from "./trpc";

/**
 * 统一客户端 ID 生成入口（19-01：外测 HTTP 非安全上下文兼容——部分浏览器不提供 crypto.randomUUID）。
 * 三级策略：crypto.randomUUID 优先 → getRandomValues 构造 RFC4122 v4 → 进程内计数器+时间戳最后兜底
 * （兜底仅作混合熵源之一，不单独依赖 Math.random）；返回值恒满足 uuid zod 校验格式。
 */

/** getRandomValues 路径：16 字节随机数 + version/variant 位（RFC4122 v4） */
function uuidViaGetRandomValues(): string {
  const bytes = new Uint8Array(16);
  globalThis.crypto.getRandomValues(bytes);
  bytes[6] = (bytes[6] & 0x0f) | 0x40; // version = 4
  bytes[8] = (bytes[8] & 0x3f) | 0x80; // variant = 10xx
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0"));
  return `${hex.slice(0, 4).join("")}-${hex.slice(4, 6).join("")}-${hex.slice(6, 8).join("")}-${hex.slice(8, 10).join("")}-${hex.slice(10, 16).join("")}`;
}

let fallbackCounter = 0;

/** 最后兜底：时间戳（48bit）+ 进程内计数器 + Math.random 混合（不单独依赖其一），保持 v4 形态 */
function uuidFallback(): string {
  fallbackCounter = (fallbackCounter + 1) >>> 0;
  const t = Date.now();
  const r = Math.floor(Math.random() * 0xffffffff) >>> 0;
  const h = (n: number, w: number) => (n >>> 0).toString(16).padStart(w, "0");
  const time48 = ((BigInt(t) << 16n) | BigInt(fallbackCounter & 0xffff)).toString(16).padStart(12, "0");
  const randMix = (r ^ (fallbackCounter * 2654435761)) >>> 0;
  return [
    time48.slice(0, 8),
    time48.slice(8, 12),
    `4${h(randMix & 0xfff, 3)}`,
    `${["8", "9", "a", "b"][randMix >>> 30]}${h((randMix >>> 12) & 0xfff, 3)}`,
    `${h((randMix >>> 4) & 0xffff, 4)}${h((fallbackCounter ^ r) & 0xffffff, 6)}${h((t ^ fallbackCounter) & 0xff, 2)}`,
  ].join("-");
}

/** 客户端 UUID 生成唯一入口（幂等键/行 key/参与人 key 等全部经此） */
export function newClientKey(): string {
  const c: Crypto | undefined = globalThis.crypto;
  if (typeof c?.randomUUID === "function") return c.randomUUID();
  if (typeof c?.getRandomValues === "function") return uuidViaGetRandomValues();
  return uuidFallback();
}

/** 表单挂载/打开时生成的幂等键（arch/02 §8；19-01 起委托 newClientKey 兼容非安全上下文） */
export function newIdempotencyKey(): string {
  return newClientKey();
}

/**
 * 服务端字段错误映射到 react-hook-form（VALIDATION_FAILED 的 fieldErrors）。
 * 返回 true 表示已按字段错误处理。
 */
export function applyServerFieldErrors<T extends FieldValues>(
  error: unknown,
  setError: UseFormSetError<T>,
): boolean {
  const fieldErrors = fieldErrorsOf(error);
  if (!fieldErrors) return false;
  for (const [field, messages] of Object.entries(fieldErrors)) {
    const message = messages[0] ?? "输入无效";
    const path = field as FieldPath<T>;
    try {
      setError(path, { message });
    } catch {
      // 字段不存在于表单时落入根错误
      setError("root" as FieldPath<T>, { message });
    }
  }
  return true;
}

/** 尝试解析 tRPC/Zod 抛出的 JSON 数组错误文案（避免向用户展示原始 JSON 字符串） */
function formatZodJsonMessage(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed.startsWith("[")) return null;
  try {
    const parsed: unknown = JSON.parse(trimmed);
    if (!Array.isArray(parsed) || parsed.length === 0) return null;
    const msgs: string[] = [];
    for (const entry of parsed) {
      if (entry && typeof entry === "object" && "message" in entry) {
        const msg = (entry as { message?: unknown }).message;
        if (typeof msg === "string" && msg.trim() && !msgs.includes(msg.trim())) {
          msgs.push(msg.trim());
        }
      }
    }
    return msgs.length > 0 ? msgs.join("；") : null;
  } catch {
    return null;
  }
}

/** 页面级/根错误文案：STATE_CONFLICT 保留输入提示刷新；Zod JSON 数组自动转可读中文文案 */
export function rootErrorMessage(error: unknown): string {
  if (businessCodeOf(error) === "STATE_CONFLICT") {
    return "数据已被他人变更（版本冲突），请刷新后重试；已填写内容已保留。";
  }
  if (error instanceof Error && error.message) {
    return formatZodJsonMessage(error.message) ?? error.message;
  }
  return "操作失败，请稍后重试。";
}

/** 平铺日期（YYYY-MM-DD，服务端 date 字段原样返回） */
export function fmtDate(d: string | null | undefined): string {
  return d ? d.slice(0, 10) : "—";
}

export function fmtDateTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleString("zh-CN", {
    timeZone: "Asia/Shanghai",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}

/** 校验新建出差申请三页签必填项，返回缺失字段列表与首个待完善页签 */
export function getMissingTravelFields(fields: {
  projectId: string;
  destination: string;
  reason: string;
  startOn: string;
  endOn: string;
  segments: Array<{ startAt: string; endAt: string }>;
  borrow: boolean;
  borrowYuan: string;
}): { firstTab: "basic" | "segments" | "cost" | null; missing: string[] } {
  const missing: string[] = [];
  let firstTab: "basic" | "segments" | "cost" | null = null;
  const mark = (tab: "basic" | "segments" | "cost", msg: string) => {
    if (!firstTab) firstTab = tab;
    missing.push(msg);
  };

  if (!fields.projectId) mark("basic", "【基本】所属项目");
  if (!fields.destination.trim()) mark("basic", "【基本】目的地");
  if (!fields.reason.trim()) mark("basic", "【基本】出差事由");
  if (!fields.startOn) mark("basic", "【基本】开始日期");
  if (!fields.endOn) mark("basic", "【基本】结束日期");

  if (fields.segments.length === 0) {
    mark("segments", "【行程段】至少一条分段行程");
  } else {
    fields.segments.forEach((s, idx) => {
      const no = `第 ${idx + 1} 段`;
      if (!s.startAt) mark("segments", `【行程段】${no}开始时间（需填完整日期与时分）`);
      if (!s.endAt) mark("segments", `【行程段】${no}结束时间（需填完整日期与时分）`);
    });
  }

  if (fields.borrow && !(fields.borrowYuan && Number(fields.borrowYuan) > 0)) {
    mark("cost", "【费用与借款】借款金额（须大于 0）");
  }

  return { firstTab, missing };
}

/** 校验新建费用报销表单必填项，返回精确到明细行号的缺失项列表 */
export function getMissingExpenseFields(fields: {
  reason: string;
  items: Array<{
    projectId: string;
    date: string;
    amountCents: number | null;
    description: string;
  }>;
}): string[] {
  const missing: string[] = [];
  if (!fields.reason.trim()) missing.push("报销事由");
  if (fields.items.length === 0) {
    missing.push("至少一条费用明细");
    return missing;
  }
  fields.items.forEach((it, idx) => {
    const rowNo = `第 ${idx + 1} 行`;
    if (!it.projectId) missing.push(`${rowNo}所属项目`);
    if (!it.date) missing.push(`${rowNo}费用日期`);
    if (!it.amountCents || it.amountCents <= 0) missing.push(`${rowNo}金额（须大于 0）`);
    if (!it.description.trim()) missing.push(`${rowNo}明细说明`);
  });
  return missing;
}

/** 校验新建项目表单必填项，返回缺失项提示列表 */
export function getMissingProjectCreateFields(fields: {
  templateId: string | null;
  name: string;
  startDate: string;
  clientId: string;
  matterId: string;
}): string[] {
  const missing: string[] = [];
  if (!fields.templateId) missing.push("项目模板");
  if (!fields.name.trim()) missing.push("项目名称");
  if (!fields.startDate) missing.push("开始日期");
  if (!fields.matterId) {
    missing.push(
      fields.clientId ? "所属事项（请从下拉列表中选择）" : "客户与所属事项（请从下拉列表中选择）",
    );
  }
  return missing;
}
