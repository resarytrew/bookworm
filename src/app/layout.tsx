import type { Viewport } from "next";
import type { ReactNode } from "react";
import { LanguageMetadata } from "@/components/Language";
import { OfflineApp } from "@/components/OfflineApp";
import { GpuPanel } from "@/components/GpuPanel";
import "./globals.css";
import "./library.css";

const base = process.env.NEXT_PUBLIC_BOOKWORM_PATH || "";

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  themeColor: "#000000",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <head>
        <meta name="referrer" content="no-referrer" />
        <meta httpEquiv="Content-Security-Policy" content={"img-src 'self' data: blob:; object-src 'none'; base-uri 'self'; " +
          (process.env.NEXT_PUBLIC_BOOKWORM_PRIVATE === "true" ? "connect-src 'self' blob: data:; frame-src 'none';" : "")} />
        <link rel="manifest" href={base + "/manifest.webmanifest"} />
        <link rel="apple-touch-icon" href={base + "/bookworm-192.png"} />
      </head>
      <body className="antialiased"><LanguageMetadata /><OfflineApp />{children}
        {process.env.NEXT_PUBLIC_BOOKWORM_GPU_TEST === "1" && <GpuPanel />}
      </body>
    </html>
  );
}
