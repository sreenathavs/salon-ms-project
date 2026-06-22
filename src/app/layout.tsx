import type { Metadata, Viewport } from "next";
import Link from "next/link";
import { Fraunces, Plus_Jakarta_Sans } from "next/font/google";
import "./globals.css";

// Editorial display serif for headings + a warm grotesque for everything else.
const display = Fraunces({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  style: ["normal", "italic"],
  variable: "--font-display",
  display: "swap",
});

const sans = Plus_Jakarta_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800"],
  variable: "--font-sans",
  display: "swap",
});

export const metadata: Metadata = {
  title: "SalonMS — Book your look",
  description: "India-native, Gen Z-first salon booking. UPI, WhatsApp, GST-ready.",
};

// Mobile-first: lock the viewport for a native-app feel.
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  themeColor: "#1A1420",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className={`${display.variable} ${sans.variable}`}>
      <body>
        <header className="app-bar no-print">
          <div className="app-bar__inner">
            <Link href="/" className="brand" aria-label="SalonMS home">
              <span className="brand__dot" aria-hidden="true" />
              <span className="brand__name">
                Salon<span className="brand__accent">MS</span>
              </span>
            </Link>
            <Link href="/book" className="brand__cta">
              Book
            </Link>
          </div>
        </header>
        {children}
      </body>
    </html>
  );
}
