import type { Metadata } from "next";
import { M_PLUS_Rounded_1c, Noto_Nastaliq_Urdu } from "next/font/google";
import "./globals.css";

const round = M_PLUS_Rounded_1c({ weight: ["500", "700", "800"], subsets: ["latin"], variable: "--font-round" });
const nastaliq = Noto_Nastaliq_Urdu({ weight: "600", subsets: ["arabic"], variable: "--font-script" });

export const metadata: Metadata = {
  title: "Naweerah no Niwa | AI smart irrigation",
  description: "Naweerah's garden: AI smart irrigation on a small farm north of Androon Lahore, where a catgirl looks after one flower",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <html lang="en" className={`${round.variable} ${nastaliq.variable}`}><body>{children}</body></html>;
}
