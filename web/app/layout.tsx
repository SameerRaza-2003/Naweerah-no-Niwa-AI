import type { Metadata } from "next";
import { M_PLUS_Rounded_1c } from "next/font/google";
import "./globals.css";

const round = M_PLUS_Rounded_1c({ weight: ["500", "700", "800"], subsets: ["latin"], variable: "--font-round" });

export const metadata: Metadata = {
  title: "Naweerah's farm",
  description: "A catgirl helper that watches over one plant",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <html lang="en" className={round.variable}><body>{children}</body></html>;
}
