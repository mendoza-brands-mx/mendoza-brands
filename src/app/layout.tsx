import type { Metadata, Viewport } from "next";
import type { CSSProperties } from "react";
import { Bricolage_Grotesque, Instrument_Sans, JetBrains_Mono } from "next/font/google";
import "./globals.css";
import { palette, site } from "@/config/site";
import { seo } from "@/content/seo";
import Tracking from "@/components/tracking/Tracking";
import ConsentBanner from "@/components/tracking/ConsentBanner";
import { motionBootScript } from "@/components/motion/boot";
import { withBase } from "@/config/paths";

const display = Bricolage_Grotesque({
  subsets: ["latin"],
  variable: "--nf-display",
  weight: ["600", "700", "800"],
  display: "swap",
});
const body = Instrument_Sans({
  subsets: ["latin"],
  variable: "--nf-body",
  display: "swap",
});
const mono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--nf-mono",
  weight: ["400", "500"],
  display: "swap",
});

export const metadata: Metadata = {
  metadataBase: new URL(site.url),
  title: { default: seo.title, template: `%s · ${site.name}` },
  description: seo.description,
  keywords: [...seo.keywords],
  applicationName: site.name,
  alternates: { canonical: "/" },
  openGraph: {
    type: "website",
    locale: site.locale,
    url: "/",
    siteName: site.name,
    title: seo.title,
    description: seo.description,
  },
  twitter: {
    card: "summary_large_image",
    title: seo.title,
    description: seo.description,
  },
  robots: { index: true, follow: true },
  icons: { icon: withBase("/favicon.png"), apple: withBase("/logo.png") },
};

export const viewport: Viewport = {
  themeColor: palette.ink,
  width: "device-width",
  initialScale: 1,
};

const paletteVars = {
  "--c-ink": palette.ink,
  "--c-electric": palette.electric,
  "--c-glow": palette.glow,
  "--c-white": palette.white,
  "--c-muted": palette.muted,
} as CSSProperties;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="es-MX"
      suppressHydrationWarning
      style={paletteVars}
      className={`${display.variable} ${body.variable} ${mono.variable}`}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: motionBootScript }} />
      </head>
      <body className="min-h-dvh">
        {children}
        <ConsentBanner />
        <Tracking />
      </body>
    </html>
  );
}
