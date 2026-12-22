import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { Footer } from "@/components/Footer";
import { Header } from "@/components/Header";
import { AuthProvider } from "@/components/AuthProvider";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

const siteUrl = process.env.VERCEL_PROJECT_PRODUCTION_URL
  ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
  : "https://agentx-alpha-ruddy.vercel.app";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: "AgentX — AI Agent Readiness & Compatibility Checker",
  description:
    "AgentX scans any public website and scores how ready it is for AI agents, crawlers, and compatibility checks. A McCann Digital project from The Agent & The Caveman.",
  openGraph: {
    title: "AgentX — AI Agent Readiness & Compatibility Checker",
    description:
      "Scan a public website and see how ready it is for AI agents. McCann Digital · The Agent & The Caveman.",
    images: [{ url: "/brand/hero-banner.png", width: 2204, height: 1000, alt: "McCann Digital — The Agent & The Caveman" }],
  },
  twitter: {
    card: "summary_large_image",
    title: "AgentX — AI Agent Readiness & Compatibility Checker",
    description:
      "Scan a public website and see how ready it is for AI agents. McCann Digital · The Agent & The Caveman.",
    images: ["/brand/hero-banner.png"],
  },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}>
      <body className="min-h-full flex flex-col bg-[#060913]">
        <AuthProvider>
          <Header />
          <div className="flex-1">{children}</div>
          <Footer />
        </AuthProvider>
      </body>
    </html>
  );
}
