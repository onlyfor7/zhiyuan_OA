import type { ReactNode } from "react";
import { Component, Suspense, lazy } from "react";
import { Navigate } from "react-router";

import { isChunkLoadError, tryReloadOnceForChunkError } from "../lib/chunk-recovery";
import { isAccessDeniedOrGone, isAuthRequired, queryClient } from "../lib/trpc";

const NotFoundPage = lazy(() => import("../pages/NotFoundPage"));

interface BoundaryProps {
  children: ReactNode;
  from: string;
}

interface BoundaryState {
  error: unknown;
}

/**
 * 路由错误边界（iter10-02 抽出为独立组件，逐页签包裹）：
 * ACCESS_DENIED_OR_GONE → 403/404 同形页（不泄露存在性）；
 * AUTH_REQUIRED → 跳登录并保留回跳地址；其余错误 → 可重试的错误态。
 */
export class AccessErrorBoundary extends Component<BoundaryProps, BoundaryState> {
  override state: BoundaryState = { error: null };

  static getDerivedStateFromError(error: unknown): BoundaryState {
    return { error };
  }

  override componentDidCatch(error: unknown) {
    if (isChunkLoadError(error)) {
      tryReloadOnceForChunkError();
    }
  }

  override render() {
    const { error } = this.state;
    if (error !== null && error !== undefined) {
      if (isAccessDeniedOrGone(error)) {
        return (
          <Suspense fallback={null}>
            <NotFoundPage fixedCode="404" variant="gone" />
          </Suspense>
        );
      }
      if (isAuthRequired(error)) {
        return <Navigate to="/login" replace state={{ from: this.props.from }} />;
      }
      if (isChunkLoadError(error)) {
        return (
          <div className="error-state" role="alert">
            <strong>系统已更新至新版本</strong>
            <p>当前标签页加载了旧版前端资源，请刷新页面以加载最新内容。</p>
            <button
              className="primary-action"
              onClick={() => window.location.reload()}
            >
              立即刷新页面
            </button>
          </div>
        );
      }
      return (
        <div className="error-state" role="alert">
          <strong>页面加载失败</strong>
          <p>请求未成功完成，请重试；若持续失败请联系系统管理员。</p>
          <button
            className="secondary-action"
            onClick={() => {
              void queryClient.invalidateQueries();
              this.setState({ error: null });
            }}
          >
            重试
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}
