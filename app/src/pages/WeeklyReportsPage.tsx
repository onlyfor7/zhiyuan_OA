import { useMemo, useState } from "react";
import { Link } from "react-router";
import { ChevronRight, FileText } from "lucide-react";

import { useProjectList } from "../api/project";
import { useReportList } from "../api/report";
import { ListSkeleton } from "../components/feedback";
import { DomainIconBlock } from "../lib/DomainIconBlock";
import { REPORT_STATUS_LABEL } from "../lib/labels";

/** 协同组·周报汇总入口页（纯前端复用既有 project.list + report.list，直达各项目空间周报页签） */
export default function WeeklyReportsPage() {
  const projects = useProjectList({}, 100);
  const [keyword, setKeyword] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const items = useMemo(() => {
    const all = projects.data?.items ?? [];
    const q = keyword.trim().toLowerCase();
    if (!q) return all;
    return all.filter(
      (p) => p.name.toLowerCase().includes(q) || p.code.toLowerCase().includes(q),
    );
  }, [projects.data, keyword]);

  const activeId =
    selectedId && items.some((p) => p.id === selectedId)
      ? selectedId
      : (items[0]?.id ?? "");
  const activeProject = items.find((p) => p.id === activeId) ?? null;
  const reports = useReportList(activeId, !!activeId);

  if (projects.isPending) return <ListSkeleton rows={5} />;
  if (projects.isError) throw projects.error;

  return (
    <div className="screen fin-costing-screen">
      <div className="screen-heading">
        <div>
          <span className="eyebrow">COLLAB · WEEKLY REPORTS</span>
          <h1>周报中心</h1>
          <p>按项目查看历史周报，点击右侧按钮直达项目空间生成、编辑、确认或归档周报。</p>
        </div>
        {activeProject ? (
          <Link to={`/projects/${activeProject.id}/reports`} className="primary-action">
            进入该项目周报管理
            <ChevronRight size={15} />
          </Link>
        ) : null}
      </div>
      <div className="fin-tc">
        <aside className="fin-tc-list">
          <div className="inline-search" style={{ marginBottom: 8 }}>
            <input
              value={keyword}
              placeholder="筛选项目名称或编号"
              aria-label="筛选项目"
              onChange={(e) => setKeyword(e.target.value)}
            />
          </div>
          <span className="section-label">可访问项目（{items.length}）</span>
          <div className="p9a-scroll-list" style={{ marginTop: 6 }}>
            {items.map((p) => (
              <button
                type="button"
                className={`org-tree-label fin-tc-item ${activeId === p.id ? "active" : ""}`}
                key={p.id}
                onClick={() => setSelectedId(p.id)}
              >
                <DomainIconBlock domain="project" size={22} iconSize={13} />
                <span>{p.name}</span>
                <small className="mono" style={{ color: "var(--muted)" }}>
                  {p.code}
                </small>
              </button>
            ))}
            {items.length === 0 ? <p className="list-note">暂无匹配的可访问项目。</p> : null}
          </div>
        </aside>
        <section className="fin-tc-detail">
          {!activeProject ? (
            <div className="empty-state">
              <FileText size={24} />
              <strong>暂无可查看的项目周报</strong>
              <p>加入项目后可在此查看并进入项目空间编写周报。</p>
            </div>
          ) : reports.isPending ? (
            <ListSkeleton rows={4} />
          ) : reports.isError ? (
            <p className="form-error">加载周报列表失败，请稍后重试。</p>
          ) : (
            <>
              <div className="section-heading">
                <div>
                  <span className="section-label">WEEKLY REPORTS · {activeProject.code}</span>
                  <h2>{activeProject.name}</h2>
                </div>
                <Link to={`/projects/${activeProject.id}/reports`} className="secondary-action">
                  去写周报 / 管理草稿
                  <ChevronRight size={14} />
                </Link>
              </div>
              <div className="report-list">
                {reports.data.items.length === 0 ? (
                  <div className="empty-state">
                    <FileText size={24} />
                    <strong>该项目暂无周报</strong>
                    <p>点击右上角「去写周报 / 管理草稿」进入项目空间生成首份周报草稿。</p>
                  </div>
                ) : (
                  reports.data.items.map((r) => (
                    <Link
                      className={`report-row status-${r.status}`}
                      key={r.id}
                      to={`/projects/${activeProject.id}/reports`}
                    >
                      <div>
                        <strong>
                          {r.periodStart} ~ {r.periodEnd}
                        </strong>
                        <small>
                          {r.code} · v{r.versionNo} · {REPORT_STATUS_LABEL[r.status]}
                          {r.status === "archived" ? " · 已登记到档案目录 06" : ""}
                        </small>
                      </div>
                      <span className="text-action">
                        打开周报
                        <ChevronRight size={14} />
                      </span>
                    </Link>
                  ))
                )}
              </div>
            </>
          )}
        </section>
      </div>
    </div>
  );
}
