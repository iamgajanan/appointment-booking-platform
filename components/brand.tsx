import { cn } from "@/lib/utils";

/** The logo. Beside it, the name is always written in lower case: "appointly". */
export function BrandMark({ className }: { className?: string }) {
  return <span aria-hidden className={cn("grid size-[30px] shrink-0 place-items-center rounded-[10px] bg-[#c9e7c8] font-[Arial,Helvetica,sans-serif] text-[22px] leading-none font-extrabold text-[#234c32]", className)}>✳</span>;
}

/** The logo with the name, for links to the start page. */
export const brandClass = "flex w-fit items-center gap-2 font-[Arial,Helvetica,sans-serif] text-[22px] font-extrabold tracking-[-1px] text-[#17201d]";
