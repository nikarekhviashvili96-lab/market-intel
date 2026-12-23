import type { Metadata, Viewport } from "next";
import { Newsreader, Noto_Sans_Georgian, Noto_Serif_Georgian, Red_Hat_Mono, Schibsted_Grotesk } from "next/font/google";
import { Suspense } from "react";
import { HOME_MARK, HomeLink } from "./components/AppNav";
import Menu from "./components/Menu";
import SpeedInsightsTag from "./components/SpeedInsightsTag";
import { BusyWatch, HeaderMark } from "./components/HeaderMark";
import ThemeToggle from "./components/ThemeToggle";
import { SITE_NAME } from "@/lib/site";
import "./globals.css";

// Self-hosted at build time by next/font: no request to Google from a visitor's browser.
// Warm Desk fonts (SPEC-0016 REQ-1612). The Latin faces carry no Georgian glyphs, so the Georgian faces follow each stack.
const schibsted = Schibsted_Grotesk({ subsets: ["latin"], weight: ["400", "500", "600", "700"], variable: "--nf-schibsted" });
const newsreader = Newsreader({ subsets: ["latin"], weight: ["400", "600", "700"], variable: "--nf-newsreader" });
const redHatMono = Red_Hat_Mono({ subsets: ["latin"], weight: ["400", "500", "700"], variable: "--nf-red-hat-mono" });
const notoSansGeorgian = Noto_Sans_Georgian({ subsets: ["georgian"], weight: ["400", "600", "700"], variable: "--nf-noto-sans-georgian" });
const notoSerifGeorgian = Noto_Serif_Georgian({ subsets: ["georgian"], weight: ["400", "600", "700"], variable: "--nf-noto-serif-georgian" });
const FONT_VARIABLES = [schibsted, newsreader, redHatMono, notoSansGeorgian, notoSerifGeorgian].map((f) => f.variable).join(" ");

export const metadata: Metadata = {
  title: SITE_NAME,
  description: "Market and economic data with its sources.",
  // the Signal icon (REQ-1615); app/favicon.ico is picked up by Next, the rest comes from public/brand
  icons: {
    icon: [{ url: "/brand/mark.svg", type: "image/svg+xml" }],
    apple: [{ url: "/brand/apple-touch-icon.png", sizes: "180x180" }],
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  // the page has the whole screen, so the phone says how much of it is its own area (--safe-bottom in globals.css)
  viewportFit: "cover",
};

// Sets light or dark before the first paint: the visitor's saved choice, else the phone's setting.
const themeScript = `(function(){try{var t=localStorage.getItem("theme");}catch(e){}
if(t!=="light"&&t!=="dark"){t=window.matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light";}
document.documentElement.dataset.theme=t;})();`;

// Sets the Overview blocks' open or closed state before the first paint (SPEC-0016 REQ-1632): a closed block is hidden by
// CSS from the attribute on <html>, so nothing jumps when the page loads.
const overviewScript = `(function(){try{var d=document.documentElement;
if(localStorage.getItem("ov-us")==="closed")d.dataset.ovUs="closed";
if(localStorage.getItem("ov-georgia")==="closed")d.dataset.ovGeorgia="closed";}catch(e){}})();`;

// The page frame, shared by the header and the page (design/DESIGN.md section 4): the width and the side padding are
// the tokens --page-max / --page-pad in globals.css (light 1240 px / 48 px, dark 1440 px / 20 px). DESIGN.md gives no
// padding for a narrow screen, so a phone keeps 16 px and a tablet at most 24 px; the design's padding starts at 1024 px.
const PAGE_FRAME = "mx-auto w-full max-w-[var(--page-max)] px-4 sm:px-[min(1.5rem,var(--page-pad))] lg:px-[var(--page-pad)]";

const mark = (
  <>
    {/* runs its thinking animation while the page is loading (HeaderMark.tsx) */}
    <HeaderMark />
    {/* below 768 px the mark stands for the name, so the five section names fit beside it from 640 px */}
    <span className="max-md:sr-only">{SITE_NAME}</span>
  </>
);

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" suppressHydrationWarning className={`${FONT_VARIABLES} h-full antialiased`}>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
        <script dangerouslySetInnerHTML={{ __html: overviewScript }} />
      </head>
      <body className="min-h-full">
        <header className="sticky top-0 z-40 border-b bg-background/90 backdrop-blur supports-[backdrop-filter]:bg-background/75">
          <div className={`${PAGE_FRAME} flex items-center gap-x-2 sm:gap-x-6`}>
            {/* the mark and the name open the home page, Today (SPEC-0016 REQ-1631); which page is open is known
                only at request time, so the link streams in over the same mark */}
            <Suspense fallback={<span className={HOME_MARK}>{mark}</span>}>
              <HomeLink label={`${SITE_NAME} — Today`}>{mark}</HomeLink>
            </Suspense>
            <div className="min-w-0 flex-1">
              {/* the reader's role and the current page are known only at request time: the links stream in with them */}
              <Menu place="header" />
            </div>
            <div className="shrink-0">
              <ThemeToggle />
            </div>
            {/* in-app moves report to the mark; the address is known only at request time */}
            <Suspense fallback={null}>
              <BusyWatch />
            </Suspense>
          </div>
        </header>
        <div className={`${PAGE_FRAME} py-6 sm:py-8`}>{children}</div>
        {/* on a phone: the sections as a bar at the bottom of the screen, and its room after the page's last line. Outside
            the header, whose blur would hold a fixed child inside it (SPEC-0018 REQ-1816) */}
        <Menu place="bar" />
        {/* only on Vercel: a local or test build has no /_vercel/speed-insights address to load */}
        {process.env.VERCEL ? <SpeedInsightsTag /> : null}
      </body>
    </html>
  );
}
