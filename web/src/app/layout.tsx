import type { Metadata } from "next";
import { IBM_Plex_Mono, Space_Grotesk, VT323 } from "next/font/google";
import "./globals.css";

const spaceGrotesk = Space_Grotesk({
  subsets: ["latin"],
  variable: "--font-sans",
  weight: ["400", "500", "600", "700"],
});

const ibmPlexMono = IBM_Plex_Mono({
  subsets: ["latin"],
  variable: "--font-mono",
  weight: ["400", "500", "600"],
});

const vt323 = VT323({
  subsets: ["latin"],
  variable: "--font-vcr",
  weight: ["400"],
});

export const metadata: Metadata = {
  title: "VHS // DECK-96 — Live Analog Tape & CRT Generator",
  description:
    "Real-time WebGL2 VHS & CRT effect studio, OBS Browser Source clean feed, and Linux/Windows virtual camera toolkit.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${spaceGrotesk.variable} ${ibmPlexMono.variable} ${vt323.variable}`}
    >
      <body className="font-[family-name:var(--font-sans)] antialiased bg-[#0a0b0e] text-[#eceff4]">
        {children}
      </body>
    </html>
  );
}
