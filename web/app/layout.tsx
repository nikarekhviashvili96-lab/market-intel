import type { Metadata, Viewport } from "next";
import { IBM_Plex_Sans, Source_Serif_4 } from "next/font/google";
import { Suspense } from "react";
import AppNav, { NavList } from "./components/AppNav";
import SpeedInsightsTag from "./components/SpeedInsightsTag";
import ThemeToggle from "./components/ThemeToggle";
import { SITE_NAME } from "@/lib/site";
import "./globals.css";

// Self-hosted at build time by next/font: no request to Google from a visitor's browser.
const sans = IBM_Plex_Sans({ subsets: ["latin"], weight: ["400", "500", "600"], variable: "--font-plex-sans" });
const serif = Source_Serif_4({ subsets: ["latin"], weight: ["600"], variable: "--font-source-serif" });

export const metadata: Metadata = {
  title: SITE_NAME,
  description: "Market and economic data with its sources.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
};

// Sets light or dark before the first paint: the visitor's saved choice, else the phone's setting.
const themeScript = `(function(){try{var t=localStorage.getItem("theme");}catch(e){}
if(t!=="light"&&t!=="dark"){t=window.matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light";}
document.documentElement.dataset.theme=t;})();`;

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" suppressHydrationWarning className={`${sans.variable} ${serif.variable} h-full antialiased`}>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className="min-h-full">
        <header className="sticky top-0 z-40 border-b bg-background/90 backdrop-blur supports-[backdrop-filter]:bg-background/75">
          <div className="mx-auto flex w-full max-w-6xl items-center gap-x-4 px-4 sm:gap-x-6 sm:px-6">
            <span className="flex min-h-14 shrink-0 items-center font-serif text-lg font-semibold tracking-tight">
              {SITE_NAME}
            </span>
            <div className="min-w-0 flex-1">
              {/* the current page is known only at request time: the links stream in with it */}
              <Suspense fallback={<NavList path={null} />}>
                <AppNav />
              </Suspense>
            </div>
            <div className="shrink-0">
              <ThemeToggle />
            </div>
          </div>
        </header>
        <div className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 sm:py-8">{children}</div>
        {/* only on Vercel: a local or test build has no /_vercel/speed-insights address to load */}
        {process.env.VERCEL ? <SpeedInsightsTag /> : null}
      </body>
    </html>
  );
}
