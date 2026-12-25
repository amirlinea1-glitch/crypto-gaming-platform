import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "SOLGAMES — Provably Fair Solana Gaming",
  description: "Instant provably fair Solana crypto games",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="bg-[#0b0e14] text-slate-100 antialiased">{children}</body>
    </html>
  );
}
