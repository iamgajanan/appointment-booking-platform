import { BrandMark } from "@/components/brand";
import Link from "next/link";
import "@/app/auth.css";

type Props = { title: string; message: string; reference?: string; children?: React.ReactNode };

export function StatusPage({ title, message, reference, children }: Props) {
  return (
    <main className="auth-shell">
      <div className="auth-card">
        <Link href="/" className="flex w-fit items-center gap-2.5 font-heading text-2xl font-bold tracking-[-0.02em]"><BrandMark /> appointly</Link>
        <div className="auth-heading">
          <h1>{title}</h1>
          <p>{message}</p>
          {reference && <p>Reference: {reference}</p>}
        </div>
        <div className="auth-form">{children}</div>
      </div>
    </main>
  );
}
