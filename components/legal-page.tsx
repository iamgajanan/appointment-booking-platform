import Link from "next/link";
import { LEGAL_LAST_UPDATED } from "@/lib/site";

export function LegalPage({ title, intro, children }: { title: string; intro: string; children: React.ReactNode }) {
  return (
    <main className="site-shell">
      <div className="legal container">
        <Link href="/" className="brand"><span className="brand-mark">✳</span> appointly</Link>
        <h1>{title}</h1>
        <p className="legal-updated">Last updated {LEGAL_LAST_UPDATED}</p>
        <p>{intro}</p>
        {children}
        <p className="legal-links"><Link href="/privacy">Privacy policy</Link> · <Link href="/terms">Terms of use</Link> · <Link href="/">Home</Link></p>
      </div>
    </main>
  );
}
