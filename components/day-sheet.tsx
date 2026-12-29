import { personColor } from "@/lib/calendar/colors";
import { cn } from "@/lib/utils";

const PEOPLE = [{ id: "rao", name: "Dr Rao" }, { id: "khan", name: "Dr Khan" }, { id: "iyer", name: "Dr Iyer" }];
const TIMES = ["9:00", "9:30", "10:00", "10:30", "11:00", "11:30", "12:00", "12:30"];
// Row is the half hour it starts in; span is how many it takes.
const BOOKINGS = [
  { person: "rao", row: 1, span: 2, name: "Vikram P.", what: "Root canal" },
  { person: "khan", row: 1, span: 1, name: "Sana M.", what: "Check-up" },
  { person: "khan", row: 3, span: 2, name: "Joseph D.", what: "Cleaning" },
  { person: "iyer", row: 2, span: 2, name: "Neha K.", what: "Braces" },
  { person: "iyer", row: 5, span: 1, name: "Arjun S.", what: "Follow-up" },
];
const CHAT = [
  { from: "them", text: "My tooth hurts. Can I see Dr Rao tomorrow?" },
  { from: "us", text: "Dr Rao is free at 10:30 and 12:00. Which suits you?" },
  { from: "them", text: "10:30 please" },
  { from: "us", text: "Booked. See you at 10:30 with Dr Rao, Meena." },
];

/** The website's picture of the product: a chat on WhatsApp fills a line in the day's sheet. */
export function DaySheet() {
  return (
    <figure className="relative pb-52 sm:pb-28">
      <div className="overflow-hidden rounded-xl border border-border bg-card shadow-[0_30px_60px_-30px_#0a665066]">
        <div className="grid grid-cols-[44px_repeat(3,1fr)] border-b border-border text-sm font-semibold sm:grid-cols-[56px_repeat(3,1fr)]">
          <span />
          {PEOPLE.map((person) => (
            <span key={person.id} className="flex items-center gap-2 border-l border-border px-2.5 py-3"><span className={cn("size-2.5 shrink-0 rounded-full", personColor(PEOPLE, person.id).dot)} /> <span className="truncate">{person.name}</span></span>
          ))}
        </div>
        <div className="relative grid grid-cols-[44px_repeat(3,1fr)] grid-rows-[repeat(8,46px)] sm:grid-cols-[56px_repeat(3,1fr)]">
          {TIMES.map((time, index) => (
            <span key={time} style={{ gridRow: index + 1, gridColumn: "1 / -1" }} className="border-b border-border/70 px-2 pt-1 text-xs text-muted-foreground tabular-nums">{time}</span>
          ))}
          {PEOPLE.map((person, index) => <span key={person.id} style={{ gridRow: "1 / -1", gridColumn: index + 2 }} className="border-l border-border/70" />)}
          {BOOKINGS.map((booking) => (
            <span key={booking.name} style={{ gridRow: `${booking.row} / span ${booking.span}`, gridColumn: PEOPLE.findIndex((person) => person.id === booking.person) + 2 }} className={cn("z-[1] m-0.5 min-w-0 rounded-md border-l-4 px-2 py-1 text-xs leading-4", personColor(PEOPLE, booking.person).entry)}>
              <strong className="block truncate">{booking.name}</strong><span className="block truncate">{booking.what}</span>
            </span>
          ))}
          <span style={{ gridRow: 4, gridColumn: 2 }} className="z-[2] m-0.5 min-w-0 rounded-md border-l-4 border-foreground bg-marigold px-2 py-1 text-xs leading-4 text-foreground">
            <strong className="block truncate">Meena J.</strong><span className="block truncate">Toothache</span>
          </span>
        </div>
      </div>
      <div className="absolute right-3 bottom-8 z-[3] grid w-[270px] gap-1.5 rounded-xl border border-border bg-[#efe9df] p-3 text-[13px] leading-snug shadow-[0_24px_48px_-20px_#13231f73] sm:-right-4 lg:-right-6">
        {CHAT.map((message) => (
          <span key={message.text} className={cn("w-fit max-w-[88%] rounded-lg px-2.5 py-1.5", message.from === "them" ? "bg-white" : "justify-self-end bg-[#d8f7c6]")}>{message.text}</span>
        ))}
      </div>
      <figcaption className="absolute bottom-0 left-0 text-xs text-muted-foreground">Example with sample names</figcaption>
    </figure>
  );
}
