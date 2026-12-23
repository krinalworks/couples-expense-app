import { BRAND } from "@/lib/brand";
import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import { ToastProvider } from "@/components/ui/overlay";
import { Flash, ServiceWorker } from "@/components/app/install";
import "./globals.css";

// Inter (SIL Open Font License), self-hosted from @fontsource-variable/inter.
const inter = localFont({
  src: "./styles/inter-latin-wght.woff2",
  variable: "--font-inter",
  weight: "100 900",
  display: "swap",
});

// Mukta Bold, Devanagari subset (SIL Open Font License), self-hosted from @fontsource/mukta.
// Used only for the wordmark, so phones without a Devanagari font still draw हम the same way.
const mukta = localFont({
  src: "./styles/mukta-devanagari-700-normal.woff2",
  variable: "--font-wordmark",
  weight: "700",
  display: "swap",
});
// Mukta's Latin subset, so the "-2" after हम matches it.
const muktaLatin = localFont({
  src: "./styles/mukta-latin-700-normal.woff2",
  variable: "--font-wordmark-latin",
  weight: "700",
  display: "swap",
});

export const metadata: Metadata = {
  title: { default: BRAND.name, template: `%s · ${BRAND.name}` },
  description: BRAND.pitch,
  appleWebApp: { capable: true, title: BRAND.name, statusBarStyle: "default" },
  icons: { apple: "/icons/apple-touch-icon.png" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f4f4f7" },
    { media: "(prefers-color-scheme: dark)", color: "#0d0d11" },
  ],
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en-IN" className={`${inter.variable} ${mukta.variable} ${muktaLatin.variable}`} suppressHydrationWarning>
      <body>
        <ToastProvider>{children}<Flash /></ToastProvider>
        <ServiceWorker />
      </body>
    </html>
  );
}
