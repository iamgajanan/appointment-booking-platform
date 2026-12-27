import { PageSkeleton, Shimmer } from "@/components/dashboard/skeleton";

export default function Loading() {
  return <PageSkeleton><Shimmer className="mb-4 h-12 w-full" /><Shimmer className="h-[60vh] w-full !rounded-3xl" /></PageSkeleton>;
}
