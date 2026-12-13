import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { SerwistProvider } from "@serwist/turbopack/react";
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
  title: "Call Sheet",
  description: "Where to be and when — the call sheet for your film shoot.",
  applicationName: "Call Sheet",
  // `<link rel="manifest">` is injected by app/manifest.ts, and the
  // apple-touch-icon by app/apple-icon.png — both file conventions.
  appleWebApp: {
    capable: true,
    title: "Call Sheet",
    // "default" keeps the iOS status bar legible against the light header.
    statusBarStyle: "default",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  // Matches --background in globals.css and theme_color in app/manifest.ts.
  themeColor: "#f5f5f4",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        <SerwistProvider
          swUrl="/serwist/sw.js"
          // No service worker in dev: a stale precache is a confusing thing to
          // debug against, and `next dev` already serves everything locally.
          disable={process.env.NODE_ENV === "development"}
          // Deliberately off. The AD may be mid-edit when signal returns on
          // location; reloading the page under them is worse than a stale tab.
          reloadOnOnline={false}
        >
          {children}
        </SerwistProvider>
      </body>
    </html>
  );
}
