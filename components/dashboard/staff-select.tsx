import { inputClass, labelClass } from "@/components/dashboard/ui";
import type { StaffMember } from "@/lib/booking/staff";

type Props = { staff: StaffMember[]; value: string; onChange: (id: string) => void; label?: string; everyone?: boolean };

export function StaffSelect({ staff, value, onChange, label = "With", everyone = false }: Props) {
  // With one person there is nothing to choose.
  if (staff.length < 2) return null;
  return (
    <label className={labelClass}>
      {label}
      <select value={value} onChange={(event) => onChange(event.target.value)} className={inputClass}>
        {everyone && <option value="">Everyone</option>}
        {staff.map((member) => <option key={member.id} value={member.id}>{member.name}{member.role ? ` · ${member.role}` : ""}</option>)}
      </select>
    </label>
  );
}
