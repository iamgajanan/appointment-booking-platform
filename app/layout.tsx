import type { Metadata } from "next";
import { connection } from "next/server";
import "./globals.css";
export const metadata: Metadata = { title:"Appointly — Appointments that run themselves", description:"Modern appointment booking for every service business." };
export default async function RootLayout({children}: Readonly<{children: React.ReactNode}>){
  // The CSP nonce in proxy.ts is new for every request, so no page can be prerendered.
  await connection();
  return <html lang="en" className="h-full antialiased"><body className="min-h-full flex flex-col">{children}</body></html>}
