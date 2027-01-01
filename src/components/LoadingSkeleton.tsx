export function TopLoadingBar({ active }: { active: boolean }) {
  if (!active) return null;
  return (
    <div className="loading-bar-track" aria-hidden="true">
      <div className="loading-bar-fill" />
    </div>
  );
}

export function TableLoadingSkeleton() {
  return (
    <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_290px] gap-4 items-start" aria-busy="true">
      <div className="space-y-3 min-w-0">
        {/* Session banner skeleton */}
        <div className="theme-panel px-4 py-3 flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2">
            <div className="skeleton-shimmer h-5 w-16 rounded-full" />
            <div className="skeleton-shimmer h-4 w-36 rounded-md" />
          </div>
          <div className="flex items-center gap-2">
            <div className="skeleton-shimmer h-7 w-16 rounded-lg" />
            <div className="skeleton-shimmer h-7 w-16 rounded-lg" />
          </div>
        </div>

        {/* Scoreboard table skeleton */}
        <div className="theme-panel overflow-hidden">
          <div
            className="grid grid-cols-[40px_repeat(4,minmax(0,1fr))] gap-2 px-3 py-3"
            style={{ background: 'var(--surface-footer)', borderBottom: '1px solid var(--border-panel)' }}
          >
            <div className="skeleton-shimmer h-4 w-6 mx-auto rounded" />
            {[0, 1, 2, 3].map((idx) => (
              <div key={idx} className="flex flex-col items-center gap-1.5">
                <div className="skeleton-shimmer h-4 w-16 rounded" />
                <div className="skeleton-shimmer h-3 w-10 rounded-full" />
              </div>
            ))}
          </div>

          <div className="divide-y" style={{ borderColor: 'var(--border-subtle)' }}>
            {[0, 1, 2, 3, 4].map((row) => (
              <div
                key={row}
                className="grid grid-cols-[40px_repeat(4,minmax(0,1fr))] gap-2 px-3 py-3 items-center"
              >
                <div className="skeleton-shimmer h-3.5 w-5 mx-auto rounded" />
                {[0, 1, 2, 3].map((col) => (
                  <div key={col} className="skeleton-shimmer h-5 w-10 mx-auto rounded-md" />
                ))}
              </div>
            ))}
          </div>

          <div
            className="grid grid-cols-[40px_repeat(4,minmax(0,1fr))] gap-2 px-3 py-3.5 items-center"
            style={{ background: 'var(--surface-footer)', borderTop: '2px solid var(--border-accent)' }}
          >
            <div className="skeleton-shimmer h-3.5 w-8 mx-auto rounded" />
            {[0, 1, 2, 3].map((idx) => (
              <div key={idx} className="skeleton-shimmer h-7 w-12 mx-auto rounded-md" />
            ))}
          </div>
        </div>
      </div>

      {/* Rail bench skeleton */}
      <div className="theme-panel p-4 space-y-3 hidden lg:block">
        <div className="flex items-center justify-between">
          <div className="skeleton-shimmer h-4 w-24 rounded" />
          <div className="skeleton-shimmer h-5 w-6 rounded-full" />
        </div>
        <div className="skeleton-shimmer h-20 w-full rounded-xl" />
        <div className="skeleton-shimmer h-20 w-full rounded-xl" />
      </div>
    </div>
  );
}

export function RecordsLoadingSkeleton() {
  return (
    <div className="space-y-5" aria-busy="true">
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-3">
        {[0, 1, 2, 3].map((idx) => (
          <div key={idx} className="theme-panel p-3.5 sm:p-4 space-y-2">
            <div className="skeleton-shimmer h-3 w-16 rounded" />
            <div className="skeleton-shimmer h-7 w-12 rounded-md" />
          </div>
        ))}
      </div>

      <div className="theme-panel p-4 space-y-3">
        <div className="flex flex-wrap gap-2">
          {[0, 1, 2, 3].map((idx) => (
            <div key={idx} className="skeleton-shimmer h-7 w-16 rounded-lg" />
          ))}
        </div>
        <div className="skeleton-shimmer h-9 w-full rounded-xl" />
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {[0, 1, 2, 3].map((idx) => (
          <div key={idx} className="theme-panel p-4 space-y-3">
            <div className="flex gap-1.5">
              <div className="skeleton-shimmer h-4 w-14 rounded-md" />
              <div className="skeleton-shimmer h-4 w-12 rounded-full" />
              <div className="skeleton-shimmer h-4 w-12 rounded-full" />
            </div>
            <div className="skeleton-shimmer h-5 w-2/3 rounded" />
            <div className="skeleton-shimmer h-3.5 w-1/2 rounded" />
            <div className="flex justify-between items-center pt-2" style={{ borderTop: '1px solid var(--border-subtle)' }}>
              <div className="skeleton-shimmer h-3 w-28 rounded" />
              <div className="skeleton-shimmer h-7 w-20 rounded-lg" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function HubTablesSkeleton() {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3" aria-busy="true">
      {[0, 1, 2].map((idx) => (
        <div key={idx} className="theme-panel p-4 space-y-2.5">
          <div className="flex items-center gap-1.5">
            <div className="skeleton-shimmer h-4 w-14 rounded-md" />
            <div className="skeleton-shimmer h-4 w-28 rounded" />
          </div>
          <div className="skeleton-shimmer h-3.5 w-2/3 rounded" />
          <div className="skeleton-shimmer h-3 w-1/2 rounded" />
        </div>
      ))}
    </div>
  );
}
