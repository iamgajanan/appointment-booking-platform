"use client";

import Link from "next/link";
import { useState } from "react";
import { cardClass, mutedText, primaryButton, secondaryButton } from "@/components/dashboard/ui";

export default function ShareLink({ slug, name }: { slug: string; name: string }) {
  const [message, setMessage] = useState("");
  const path = `/book/${slug}`;

  async function copy() {
    const url = `${window.location.origin}${path}`;
    try {
      await navigator.clipboard.writeText(url);
      setMessage("Link copied.");
    } catch {
      setMessage(`Copy this link: ${url}`);
    }
  }

  function shareOnWhatsApp() {
    const text = `Book an appointment with ${name}: ${window.location.origin}${path}`;
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, "_blank", "noopener");
  }

  return (
    <section aria-labelledby="share" className={cardClass}>
      <h2 id="share" className="text-lg font-semibold">Your booking link</h2>
      <p className={`mt-1 text-sm ${mutedText}`}>Customers use this link to book by themselves.</p>
      <p className="mt-3 break-all rounded-xl bg-[#f3f6f1] px-4 py-3 text-sm">{path}</p>
      <div className="mt-4 grid gap-2">
        <button type="button" onClick={copy} className={primaryButton}>Copy link</button>
        <button type="button" onClick={shareOnWhatsApp} className={secondaryButton}>Share on WhatsApp</button>
        <Link href={path} target="_blank" className={secondaryButton}>Open booking page ↗</Link>
      </div>
      {message && <p role="status" className="mt-3 break-all text-sm text-[#315c39]">{message}</p>}
    </section>
  );
}
