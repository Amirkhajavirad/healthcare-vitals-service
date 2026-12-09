import type { ReactNode } from "react";

export type SkeletonShape = "list" | "hero" | "chart" | "charts" | "table";

function SkeletonShapes({ shape }: { shape: SkeletonShape }) {
  switch (shape) {
    case "list":
      return (
        <>
          <div className="skeleton-cards">
            {Array.from({ length: 6 }, (_, i) => (
              <span key={i} className="skeleton skeleton-card" />
            ))}
          </div>
          <span className="skeleton skeleton-bar" />
          {Array.from({ length: 6 }, (_, i) => (
            <span key={i} className="skeleton skeleton-row" />
          ))}
        </>
      );
    case "hero":
      return <span className="skeleton skeleton-hero" />;
    case "chart":
      return <span className="skeleton skeleton-chart" />;
    case "charts":
      return (
        <>
          <div className="skeleton-cards">
            {Array.from({ length: 5 }, (_, i) => (
              <span key={i} className="skeleton skeleton-card" />
            ))}
          </div>
          <div className="chart-grid">
            <span className="skeleton skeleton-chart" />
            <span className="skeleton skeleton-chart" />
          </div>
        </>
      );
    case "table":
      return (
        <>
          {Array.from({ length: 3 }, (_, i) => (
            <span key={i} className="skeleton skeleton-row" />
          ))}
        </>
      );
  }
}

/**
 * Placeholder shapes while data loads. Screen readers hear "Loading …" (the
 * shapes themselves are hidden from them). The shimmer is switched off under
 * prefers-reduced-motion.
 */
export function LoadingState({ label, shape = "table" }: { label: string; shape?: SkeletonShape }) {
  return (
    <div role="status" className="skeleton-group">
      <span className="visually-hidden">Loading {label}…</span>
      <div className="skeleton-group" aria-hidden="true">
        <SkeletonShapes shape={shape} />
      </div>
    </div>
  );
}

export function ErrorState({ error, onRetry }: { error: Error; onRetry: () => void }) {
  return (
    <div role="alert" className="state state-error">
      <p>{error.message}</p>
      <button type="button" onClick={onRetry}>
        Try again
      </button>
    </div>
  );
}

export function EmptyState({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="state">
      <p>
        <strong>{title}</strong>
      </p>
      {children}
    </div>
  );
}
