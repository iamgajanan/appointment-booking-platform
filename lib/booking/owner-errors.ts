type Problem = { error: string; canOverride: boolean };

/** Rules an owner may knowingly break, in the words of the database trigger. */
const TIMING_RULES: [RegExp, string][] = [
  [/scheduled in the future/, "Appointments must be scheduled in the future"],
  [/outside business hours/, "The selected time is outside business hours"],
  [/outside working hours/, "This person does not work at that time"],
  [/cross local calendar days/, "The appointment would run past midnight"],
  [/closed on this date/, "The business is closed on that date"],
  [/time is blocked/, "You blocked this time"],
  [/duration does not match/, "The selected time must match the service duration"],
  [/booking window/, "The selected time is outside the allowed booking window"],
];

/** Explains to the owner why the database refused a booking, and whether they may insist. */
export function describeBookingProblem(message: string, fallback: string): Problem {
  if (/appointments_no_overlapping_active|conflicting key value|overlaps another/.test(message)) return { error: "This time overlaps another appointment", canOverride: false };
  if (/not accepting/.test(message)) return { error: "Online booking is paused for this business", canOverride: false };
  if (/Choose who/.test(message)) return { error: "Choose who the appointment is with", canOverride: false };
  if (/staff member is not available/.test(message)) return { error: "This person is hidden from your team. Choose someone else", canOverride: false };
  if (/service is not available/.test(message)) return { error: "This service is hidden or deleted. Choose another", canOverride: false };
  const rule = TIMING_RULES.find(([pattern]) => pattern.test(message));
  return rule ? { error: rule[1], canOverride: true } : { error: fallback, canOverride: false };
}
