import { formatDay } from "@/lib/calendar/dates";

type Props = { title: string; months: { month: string; value: number }[]; /** What one of them is called, and several. */ unit: [string, string] };

/** One measure over six months. Every bar carries its number, so the chart also reads as a table. */
export function MonthBars({ title, months, unit }: Props) {
  const most = Math.max(...months.map((item) => item.value), 1);
  return (
    <figure className="rounded-xl border border-border bg-card p-5 sm:p-6">
      <figcaption className="font-heading text-xl font-semibold">{title}</figcaption>
      <ol className="mt-5 grid grid-cols-6 gap-2">
        {months.map(({ month, value }, index) => {
          const name = formatDay(`${month}-01`, { month: "long", year: "numeric" });
          return (
            <li key={month} title={`${name}: ${value} ${unit[value === 1 ? 0 : 1]}`} className="group grid justify-items-center gap-1.5 text-center">
              <span className="sr-only">{name}: {value} {unit[value === 1 ? 0 : 1]}</span>
              <span aria-hidden className="flex h-36 2xl:h-48 w-full flex-col items-center justify-end border-b border-input">
                <span className="mb-1 text-sm font-semibold tabular-nums">{value}</span>
                <span className="w-full max-w-9 2xl:max-w-14 rounded-t bg-primary transition-colors group-hover:bg-accent-foreground" style={{ height: value ? `${Math.max(3, (value / most) * 78)}%` : 0 }} />
              </span>
              <span aria-hidden className={`text-xs ${index === months.length - 1 ? "font-semibold" : "text-muted-foreground"}`}>{formatDay(`${month}-01`, { month: "short" })}</span>
            </li>
          );
        })}
      </ol>
    </figure>
  );
}
