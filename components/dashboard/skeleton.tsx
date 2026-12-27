import { cardClass } from "@/components/dashboard/ui";

/** A grey shape that stands in for content while it loads. */
export function Shimmer({ className }: { className: string }) {
  return <div aria-hidden className={`shimmer rounded-xl ${className}`} />;
}

export function CardsSkeleton({ cards = 4, columns = "md:grid-cols-2" }: { cards?: number; columns?: string }) {
  return (
    <div className={`grid gap-4 ${columns}`}>
      {Array.from({ length: cards }, (_, index) => (
        <div key={index} className={`${cardClass} grid gap-3`}><Shimmer className="h-5 w-1/2" /><Shimmer className="h-4 w-3/4" /><Shimmer className="h-4 w-1/3" /><Shimmer className="mt-3 h-10 w-2/5 !rounded-full" /></div>
      ))}
    </div>
  );
}

export function PageSkeleton({ children = <CardsSkeleton /> }: { children?: React.ReactNode }) {
  return (
    <div role="status" aria-label="Loading">
      <div className="mb-8 grid gap-3"><Shimmer className="h-9 w-52" /><Shimmer className="h-4 w-72 max-w-full" /></div>
      {children}
    </div>
  );
}

/** For screens outside the business menu: the admin area and the list of businesses. */
export function StandaloneSkeleton() {
  return (
    <div className="min-h-screen bg-[#f7f8f5]">
      <div className="border-b border-[#e2e9df] bg-white"><div className="mx-auto flex max-w-7xl justify-between px-6 py-5 lg:px-10"><Shimmer className="h-8 w-36" /><Shimmer className="h-8 w-24 !rounded-full" /></div></div>
      <main className="mx-auto max-w-7xl px-6 py-10 lg:px-10"><PageSkeleton><CardsSkeleton cards={6} columns="md:grid-cols-2 xl:grid-cols-3" /></PageSkeleton></main>
    </div>
  );
}
