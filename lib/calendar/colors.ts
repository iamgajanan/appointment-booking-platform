/** One colour per person, like highlighters in a paper diary. Text passes contrast on its own background. */
const COLORS = [
  { entry: "border-[#2f74c0] bg-[#dfecfa] text-[#173c63]", dot: "bg-[#2f74c0]" },
  { entry: "border-[#e09a0c] bg-[#fff0c9] text-[#5a3d00]", dot: "bg-[#e09a0c]" },
  { entry: "border-[#c2477f] bg-[#fbe3ee] text-[#6d1f43]", dot: "bg-[#c2477f]" },
  { entry: "border-[#6d56c4] bg-[#e9e4fa] text-[#3b2a7e]", dot: "bg-[#6d56c4]" },
  { entry: "border-[#168a8a] bg-[#d6f0ef] text-[#0b4949]", dot: "bg-[#168a8a]" },
  { entry: "border-[#cb5a2b] bg-[#fce5da] text-[#6e2c10]", dot: "bg-[#cb5a2b]" },
];
export const COMPLETED_COLOR = { entry: "border-[#8fa39d] bg-[#e9efed] text-[#3d4e49]", dot: "bg-[#8fa39d]" };

/** The first colour also stands for bookings with nobody named. */
export function personColor(staff: { id: string }[], staffId: string | null) {
  return COLORS[Math.max(0, staff.findIndex((member) => member.id === staffId)) % COLORS.length];
}
