interface SkeletonProps {
  /** any css length. defaults to the full width of the container. */
  width?: string;
  height?: string;
}

export function Skeleton({ width = "100%", height = "1rem" }: SkeletonProps) {
  return <span className="skeleton" style={{ width, height }} aria-hidden="true" />;
}

interface SkeletonLinesProps {
  lines?: number;
  label?: string;
}

/** a block of placeholder lines that tells screen readers something is loading. */
export function SkeletonLines({ lines = 3, label = "Loading" }: SkeletonLinesProps) {
  return (
    <div role="status" aria-live="polite" className="stack">
      <span className="visually_hidden">{label}</span>
      {Array.from({ length: lines }, (_, index) => (
        <Skeleton key={index} width={index === lines - 1 ? "60%" : "100%"} />
      ))}
    </div>
  );
}
