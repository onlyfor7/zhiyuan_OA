import { useState } from "react";
import { useNavigate, useSearchParams } from "react-router";
import { ArrowRight, X } from "lucide-react";
import { SEGMENT_TYPE } from "@lexflow/shared";

import { useTravelMutations } from "../api/travel";
import { LockedProjectInput, ProjectSelect } from "../components/DecisionCenter";
import {
  newClientKey,
  rootErrorMessage,
  validateTravelBasic,
  validateTravelCost,
  validateTravelSegments,
  type TravelBasicErrors,
  type TravelCostErrors,
  type TravelSegmentsErrors,
} from "../lib/form";
import { SEGMENT_TYPE_LABEL } from "../lib/labels";

interface SegmentDraft {
  key: string;
  seq: number;
  type: (typeof SEGMENT_TYPE)[number];
  startAt: string;
  endAt: string;
  fromPlace: string;
  toPlace: string;
  description: string;
}

function emptySegment(seq: number): SegmentDraft {
  return {
    key: newClientKey(),
    seq,
    type: "transport",
    startAt: "",
    endAt: "",
    fromPlace: "",
    toPlace: "",
    description: "",
  };
}

function fromLocalInput(v: string): string {
  return new Date(v).toISOString();
}

const TABS = [
  ["basic", "基本"],
  ["segments", "行程段"],
  ["cost", "费用与借款"],
] as const;
type TabKey = (typeof TABS)[number][0];

/**
 * 新建出差申请（iter10 §5：超长表单拆 F3 多页签——基本/行程段/费用与借款，页签带校验角标）。
 * 分段行程按时间顺序填写；提交后按审批策略走引擎（借款触发会签）。
 */
export default function TravelNewPage({ onDone }: { onDone?: () => void } = {}) {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const preProjectId = params.get("projectId") ?? "";
  const mutations = useTravelMutations();
  const [projectId, setProjectId] = useState(preProjectId);
  const [reason, setReason] = useState("");
  const [destination, setDestination] = useState("");
  const [startOn, setStartOn] = useState("");
  const [endOn, setEndOn] = useState("");
  const [estimatedYuan, setEstimatedYuan] = useState("");
  const [borrow, setBorrow] = useState(false);
  const [borrowYuan, setBorrowYuan] = useState("");
  const [segments, setSegments] = useState<SegmentDraft[]>([emptySegment(1)]);
  const [tab, setTab] = useState<TabKey>("basic");
  const [error, setError] = useState<string | null>(null);
  const [basicErrors, setBasicErrors] = useState<TravelBasicErrors>({});
  const [segmentErrors, setSegmentErrors] = useState<TravelSegmentsErrors>({ byKey: {} });
  const [costErrors, setCostErrors] = useState<TravelCostErrors>({});

  const clearBasicError = (field: keyof TravelBasicErrors) =>
    setBasicErrors((prev) => (prev[field] ? { ...prev, [field]: undefined } : prev));

  const updateSegment = (key: string, patch: Partial<SegmentDraft>) => {
    setSegments((prev) => prev.map((s) => (s.key === key ? { ...s, ...patch } : s)));
    setSegmentErrors((prev) => {
      const cur = prev.byKey[key];
      if (!cur && !prev.root) return prev;
      const nextRow = { ...cur };
      if ("startAt" in patch) delete nextRow.startAt;
      if ("endAt" in patch) delete nextRow.endAt;
      const nextByKey = { ...prev.byKey };
      if (nextRow.startAt || nextRow.endAt) nextByKey[key] = nextRow;
      else delete nextByKey[key];
      return { byKey: nextByKey };
    });
    if (error) setError(null);
  };

  /** 页签校验角标（v1.9：哪个页签有未过必填显示红点） */
  const basicOk = Object.keys(validateTravelBasic({ projectId, destination, reason, startOn, endOn })).length === 0;
  const segCheck = validateTravelSegments(segments);
  const segmentsOk = !segCheck.root && Object.keys(segCheck.byKey).length === 0;
  const costOk = Object.keys(validateTravelCost({ borrow, borrowYuan })).length === 0;
  const tabOk: Record<TabKey, boolean> = { basic: basicOk, segments: segmentsOk, cost: costOk };

  const handleNextFromBasic = () => {
    const errs = validateTravelBasic({ projectId, destination, reason, startOn, endOn });
    setBasicErrors(errs);
    if (Object.keys(errs).length > 0) return;
    setTab("segments");
  };

  const handleNextFromSegments = () => {
    const errs = validateTravelSegments(segments);
    setSegmentErrors(errs);
    if (errs.root || Object.keys(errs.byKey).length > 0) return;
    setTab("cost");
  };

  return (
    <div className="screen travel-new-screen">
      <div className="screen-heading">
        <div>
          <span className="eyebrow">NEW TRAVEL</span>
          <h1>新建出差申请</h1>
          <p>分段行程按时间顺序填写；提交后按审批策略走引擎（借款触发会签）。</p>
        </div>
        <button className="secondary-action" onClick={() => (onDone ? onDone() : navigate(-1))}>
          <X size={15} />
          取消
        </button>
      </div>
      <div className="p9a-wizard-tabs" role="tablist" aria-label="出差表单页签">
        {TABS.map(([key, label]) => (
          <button
            key={key}
            role="tab"
            aria-selected={tab === key}
            className={tab === key ? "active" : ""}
            onClick={() => setTab(key)}
          >
            {label}
            {!tabOk[key] ? <i className="rep-tab-dot" aria-label={`${label}未填完`} /> : null}
          </button>
        ))}
      </div>
      <section className="create-form">
        {tab === "basic" ? (
          <>
            <div className="owner-line">
              <label className={`form-field ${basicErrors.projectId ? "has-error" : ""}`}>
                <span>所属项目 *</span>
                {preProjectId ? (
                  <LockedProjectInput projectId={projectId} />
                ) : (
                  <ProjectSelect
                    value={projectId}
                    onChange={(v) => {
                      setProjectId(v);
                      clearBasicError("projectId");
                    }}
                  />
                )}
                {basicErrors.projectId ? (
                  <span className="field-inline-error" role="alert">{basicErrors.projectId}</span>
                ) : null}
              </label>
              <label className={`form-field ${basicErrors.destination ? "has-error" : ""}`}>
                <span>目的地 *</span>
                <input
                  value={destination}
                  onChange={(e) => {
                    setDestination(e.target.value);
                    clearBasicError("destination");
                  }}
                />
                {basicErrors.destination ? (
                  <span className="field-inline-error" role="alert">{basicErrors.destination}</span>
                ) : null}
              </label>
            </div>
            <label className={`form-field ${basicErrors.reason ? "has-error" : ""}`}>
              <span>出差事由 *</span>
              <textarea
                rows={2}
                value={reason}
                onChange={(e) => {
                  setReason(e.target.value);
                  clearBasicError("reason");
                }}
              />
              {basicErrors.reason ? (
                <span className="field-inline-error" role="alert">{basicErrors.reason}</span>
              ) : null}
            </label>
            <div className="owner-line">
              <label className={`form-field ${basicErrors.startOn ? "has-error" : ""}`}>
                <span>开始日期 *</span>
                <input
                  type="date"
                  value={startOn}
                  onChange={(e) => {
                    setStartOn(e.target.value);
                    clearBasicError("startOn");
                    clearBasicError("endOn");
                  }}
                />
                {basicErrors.startOn ? (
                  <span className="field-inline-error" role="alert">{basicErrors.startOn}</span>
                ) : null}
              </label>
              <label className={`form-field ${basicErrors.endOn ? "has-error" : ""}`}>
                <span>结束日期 *</span>
                <input
                  type="date"
                  value={endOn}
                  onChange={(e) => {
                    setEndOn(e.target.value);
                    clearBasicError("endOn");
                  }}
                />
                {basicErrors.endOn ? (
                  <span className="field-inline-error" role="alert">{basicErrors.endOn}</span>
                ) : null}
              </label>
            </div>
            <div className="row-ops">
              <button type="button" className="primary-action" onClick={handleNextFromBasic}>
                下一步：行程段
                <ArrowRight size={15} />
              </button>
            </div>
          </>
        ) : null}

        {tab === "segments" ? (
          <>
            <div className="form-field">
              <span>分段行程 *（按时间顺序；段内与段间不得时间倒挂，由服务端校验）</span>
              {segmentErrors.root ? (
                <span className="field-inline-error" role="alert">{segmentErrors.root}</span>
              ) : null}
              {segments.map((s, idx) => {
                const rowErr = segmentErrors.byKey[s.key];
                return (
                  <div className="segment-card" key={s.key}>
                    <div className="segment-card-head">
                      <span className="segment-seq">行程段 #{idx + 1}</span>
                      {segments.length > 1 ? (
                        <button
                          type="button"
                          className="icon-button"
                          aria-label="删除行程段"
                          onClick={() =>
                            setSegments((prev) =>
                              prev
                                .filter((x) => x.key !== s.key)
                                .map((x, i) => ({ ...x, seq: i + 1 })),
                            )
                          }
                        >
                          <X size={15} />
                        </button>
                      ) : null}
                    </div>
                    <div className="segment-grid-3">
                      <label className="form-field">
                        <span>行程类型 *</span>
                        <select
                          value={s.type}
                          aria-label="行程类型"
                          onChange={(e) => updateSegment(s.key, { type: e.target.value as never })}
                        >
                          {SEGMENT_TYPE.map((t) => (
                            <option key={t} value={t}>
                              {SEGMENT_TYPE_LABEL[t]}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="form-field">
                        <span>出发地</span>
                        <input
                          value={s.fromPlace}
                          placeholder="如：北京"
                          aria-label="出发地"
                          onChange={(e) => updateSegment(s.key, { fromPlace: e.target.value })}
                        />
                      </label>
                      <label className="form-field">
                        <span>目的地</span>
                        <input
                          value={s.toPlace}
                          placeholder="如：上海"
                          aria-label="行程目的地"
                          onChange={(e) => updateSegment(s.key, { toPlace: e.target.value })}
                        />
                      </label>
                    </div>
                    <div className="segment-grid-2">
                      <label className={`form-field ${rowErr?.startAt ? "has-error" : ""}`}>
                        <span>开始时间 *</span>
                        <input
                          type="datetime-local"
                          value={s.startAt}
                          aria-label="段开始时间"
                          onChange={(e) => updateSegment(s.key, { startAt: e.target.value })}
                        />
                        {rowErr?.startAt ? (
                          <span className="field-inline-error" role="alert">{rowErr.startAt}</span>
                        ) : null}
                      </label>
                      <label className={`form-field ${rowErr?.endAt ? "has-error" : ""}`}>
                        <span>结束时间 *</span>
                        <input
                          type="datetime-local"
                          value={s.endAt}
                          aria-label="段结束时间"
                          onChange={(e) => updateSegment(s.key, { endAt: e.target.value })}
                        />
                        {rowErr?.endAt ? (
                          <span className="field-inline-error" role="alert">{rowErr.endAt}</span>
                        ) : null}
                      </label>
                    </div>
                    <label className="form-field">
                      <span>行程说明（选填）</span>
                      <input
                        value={s.description}
                        placeholder="如：航班/车次、拜访安排等"
                        aria-label="行程说明"
                        onChange={(e) => updateSegment(s.key, { description: e.target.value })}
                      />
                    </label>
                  </div>
                );
              })}
              <button
                type="button"
                className="secondary-action"
                onClick={() => setSegments((prev) => [...prev, emptySegment(prev.length + 1)])}
              >
                添加行程段
              </button>
            </div>
            <div className="row-ops">
              <button type="button" className="secondary-action" onClick={() => setTab("basic")}>上一步：基本</button>
              <button type="button" className="primary-action" onClick={handleNextFromSegments}>
                下一步：费用与借款
                <ArrowRight size={15} />
              </button>
            </div>
          </>
        ) : null}

        {tab === "cost" ? (
          <>
            <div className="owner-line">
              <label className="form-field">
                <span>预计费用（元，仅提示）</span>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={estimatedYuan}
                  onChange={(e) => setEstimatedYuan(e.target.value)}
                />
              </label>
              <label className="check-field compact" style={{ alignSelf: "end" }}>
                <input
                  type="checkbox"
                  checked={borrow}
                  onChange={(e) => {
                    setBorrow(e.target.checked);
                    if (!e.target.checked) setCostErrors({});
                  }}
                />
                借款出差
              </label>
            </div>
            {borrow ? (
              <label className={`form-field ${costErrors.borrowYuan ? "has-error" : ""}`}>
                <span>借款金额（元）*</span>
                <input
                  type="number"
                  min="0.01"
                  step="0.01"
                  value={borrowYuan}
                  onChange={(e) => {
                    setBorrowYuan(e.target.value);
                    if (costErrors.borrowYuan) setCostErrors({});
                  }}
                />
                {costErrors.borrowYuan ? (
                  <span className="field-inline-error" role="alert">{costErrors.borrowYuan}</span>
                ) : null}
              </label>
            ) : null}
            {error ? (
              <p className="form-error" role="alert">
                {error}
              </p>
            ) : null}
            <div className="row-ops">
              <button type="button" className="secondary-action" onClick={() => setTab("segments")}>上一步：行程段</button>
              <button
                type="button"
                className="primary-action"
                disabled={mutations.create.isPending}
                onClick={() => {
                  const bErr = validateTravelBasic({ projectId, destination, reason, startOn, endOn });
                  if (Object.keys(bErr).length > 0) {
                    setBasicErrors(bErr);
                    setTab("basic");
                    return;
                  }
                  const sErr = validateTravelSegments(segments);
                  if (sErr.root || Object.keys(sErr.byKey).length > 0) {
                    setSegmentErrors(sErr);
                    setTab("segments");
                    return;
                  }
                  const cErr = validateTravelCost({ borrow, borrowYuan });
                  if (Object.keys(cErr).length > 0) {
                    setCostErrors(cErr);
                    return;
                  }
                  setError(null);
                  const estimatedCostCents =
                    estimatedYuan && Number(estimatedYuan) > 0 ? Math.round(Number(estimatedYuan) * 100) : null;
                  const borrowAmountCents =
                    borrow && borrowYuan && Number(borrowYuan) > 0 ? Math.round(Number(borrowYuan) * 100) : null;
                  mutations.create.mutate(
                    {
                      projectId,
                      reason: reason.trim(),
                      destination: destination.trim(),
                      startOn,
                      endOn,
                      estimatedCostCents,
                      borrow,
                      borrowAmountCents,
                      segments: segments.map((s, i) => ({
                        seq: i + 1,
                        type: s.type,
                        startAt: fromLocalInput(s.startAt),
                        endAt: fromLocalInput(s.endAt),
                        fromPlace: s.fromPlace.trim() || undefined,
                        toPlace: s.toPlace.trim() || undefined,
                        description: s.description.trim() || undefined,
                      })),
                    },
                    {
                      onSuccess: (r) => {
                        onDone?.();
                        navigate(`/travel/${r.id}`);
                      },
                      onError: (err) => setError(rootErrorMessage(err)),
                    },
                  );
                }}
              >
                {mutations.create.isPending ? "创建中…" : "创建出差申请"}
                <ArrowRight size={16} />
              </button>
            </div>
          </>
        ) : null}
      </section>
    </div>
  );
}
