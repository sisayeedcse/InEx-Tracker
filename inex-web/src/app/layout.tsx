import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { Toaster } from "sonner";
import { PwaManager } from "@/components/pwa/pwa-manager";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  metadataBase: new URL(
    process.env.NEXT_PUBLIC_APP_URL || "https://myincome-tracker.vercel.app"
  ),
  title: {
    default: "InEx Tracker — Personal Finance OS",
    template: "%s · InEx Tracker",
  },
  description:
    "Fast, secure multi-wallet finance workspace with instant natural-language logging, linked transfers, and planned cost estimations.",
  manifest: "/manifest.webmanifest",
  appleWebApp: {
    capable: true,
    title: "InEx Tracker",
    statusBarStyle: "default",
  },
  formatDetection: {
    telephone: false,
  },
};

export const viewport: Viewport = {
  themeColor: "#4f46e5",
  width: "device-width",
  initialScale: 1,
  maximumScale: 5,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full bg-[#f8fafc] text-slate-900 selection:bg-indigo-100 selection:text-indigo-900">
        {children}
        <PwaManager />
        <Toaster
          position="top-right"
          richColors
          closeButton
          toastOptions={{
            className: "font-sans text-sm shadow-lg border border-slate-200",
          }}
        />
      </body>
    </html>
  );
}
