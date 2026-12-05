export function SkeletonBox({ className = "h-4 w-full" }) {
  return <div className={`rounded-xl skeleton-shimmer ${className}`} />;
}

export function SummaryCardSkeleton() {
  return (
    <div className="glass-card rounded-2xl p-5 space-y-4">
      <div className="flex items-center justify-between">
        <SkeletonBox className="h-4 w-24" />
        <SkeletonBox className="h-10 w-10 rounded-xl" />
      </div>
      <SkeletonBox className="h-8 w-36" />
      <SkeletonBox className="h-3.5 w-28" />
    </div>
  );
}

export function TableSkeleton({ rows = 5 }) {
  return (
    <div className="space-y-3 p-4">
      {Array.from({ length: rows }).map((_, idx) => (
        <div
          key={idx}
          className="flex items-center justify-between gap-4 py-2 border-b border-slate-200/50 dark:border-slate-800/60 last:border-0"
        >
          <SkeletonBox className="h-4 w-16" />
          <SkeletonBox className="h-4 w-40 flex-1" />
          <SkeletonBox className="h-4 w-24 hidden sm:block" />
          <SkeletonBox className="h-4 w-20" />
        </div>
      ))}
    </div>
  );
}
