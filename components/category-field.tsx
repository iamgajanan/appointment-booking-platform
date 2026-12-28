"use client";

import { useState } from "react";
import { BUSINESS_TYPES, type BusinessType, getBusinessType } from "@/lib/booking/business-type";

type Props = { value: string; onChange: (category: string) => void; labelClass: string; inputClass: string };

/** Picks the type of business. "Other" lets them say what it is, which customers see. */
export function CategoryField({ value, onChange, labelClass, inputClass }: Props) {
  const [type, setType] = useState<BusinessType | "">(value ? getBusinessType(value) : "");

  return (
    <div className="grid content-start gap-3">
      <label className={labelClass}>Type of business
        <select required value={type} onChange={(event) => { setType(event.target.value as BusinessType); onChange(event.target.value); }} className={inputClass}>
          <option value="" disabled>Choose one</option>
          {BUSINESS_TYPES.map((item) => <option key={item}>{item}</option>)}
        </select>
      </label>
      {type === "Other" && (
        <label className={labelClass}>What kind of business?
          <input maxLength={60} value={value === "Other" ? "" : value} onChange={(event) => onChange(event.target.value || "Other")} placeholder="Yoga studio" className={inputClass} />
        </label>
      )}
    </div>
  );
}
