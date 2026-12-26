import type { Metadata } from "next";
import { connection } from "next/server";
import { Geist, Geist_Mono, JetBrains_Mono } from "next/font/google";
import "./globals.css";
import "./contrast-fixes.css";
import { cn } from "@/lib/utils";
const jetbrainsMono = JetBrains_Mono({subsets:["latin"],variable:"--font-mono"});
const geistSans = Geist({variable:"--font-geist-sans",subsets:["latin"]});
const geistMono = Geist_Mono({variable:"--font-geist-mono",subsets:["latin"]});
export const metadata: Metadata = { title:"Appointly — Appointments that run themselves", description:"Modern appointment booking for every service business." };
export default async function RootLayout({children}: Readonly<{children: React.ReactNode}>){
  // The CSP nonce in proxy.ts is new for every request, so no page can be prerendered.
  await connection();
  return <html lang="en" className={cn("h-full", "antialiased", geistSans.variable, geistMono.variable, "font-mono", jetbrainsMono.variable)}><body className="min-h-full flex flex-col">{children}</body></html>}
