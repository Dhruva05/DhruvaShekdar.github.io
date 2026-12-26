import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import "./globals.css";
import { themeInitializationScript } from "@/lib/theme";

const instrumentSans = localFont({
  src: [
    { path: "./fonts/instrument-sans-400.ttf", weight: "400" },
    { path: "./fonts/instrument-sans-500.ttf", weight: "500" },
    { path: "./fonts/instrument-sans-600.ttf", weight: "600" },
    { path: "./fonts/instrument-sans-700.ttf", weight: "700" },
  ],
  variable: "--font-instrument-sans",
  display: "swap",
  preload: false,
});

const ibmPlexMono = localFont({
  src: [
    { path: "./fonts/ibm-plex-mono-400.ttf", weight: "400" },
    { path: "./fonts/ibm-plex-mono-500.ttf", weight: "500" },
  ],
  variable: "--font-ibm-plex-mono",
  display: "swap",
  preload: false,
});

const cinzel = localFont({
  src: [
    {
      path: "./fonts/cinzel-variable.woff2",
      weight: "400 900",
      style: "normal",
    },
  ],
  variable: "--font-cinzel",
  display: "swap",
  preload: true,
});

const cardo = localFont({
  src: [
    {
      path: "./fonts/cardo-400.woff2",
      weight: "400 700",
      style: "normal",
    },
    {
      path: "./fonts/cardo-italic.woff2",
      weight: "400 700",
      style: "italic",
    },
  ],
  variable: "--font-cardo",
  display: "swap",
  preload: true,
});

/**
 * Libre Baskerville carries the fallback editorial voice. Google
 * ships it as a single variable file covering 400-700 (SIL OFL 1.1; the licence
 * travels with the files in `src/app/fonts`).
 */
const libreBaskerville = localFont({
  src: [
    {
      path: "./fonts/libre-baskerville-variable.woff2",
      weight: "400 700",
      style: "normal",
    },
    {
      path: "./fonts/libre-baskerville-italic-variable.woff2",
      weight: "400 700",
      style: "italic",
    },
  ],
  variable: "--font-libre-baskerville",
  display: "swap",
  preload: false,
});

const siteUrl =
  "https://dhruva05.github.io/DhruvaShekdar.github.io";

const structuredData = {
  "@context": "https://schema.org",
  "@type": "ProfilePage",
  mainEntity: {
    "@type": "Person",
    name: "Dhruva Shekdar",
    url: siteUrl,
    email: "mailto:dshekdar@uwaterloo.ca",
    jobTitle: "Machine Learning Engineer",
    affiliation: {
      "@type": "CollegeOrUniversity",
      name: "University of Waterloo",
    },
    knowsAbout: [
      "Machine learning",
      "Robotics",
      "Computer vision",
      "Large language models",
      "Autonomous systems",
    ],
    sameAs: [
      "https://github.com/Dhruva05",
      "https://www.linkedin.com/in/dhruva-shekdar-906573280/",
    ],
  },
};

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: "Dhruva Shekdar | AI Systems, Robotics, and Computer Vision",  description:
    "Dhruva Shekdar builds AI systems for robotics and autonomous vehicles, with experience in offline inference, language-model research, production Android software, and robotic perception.",
  alternates: {
    canonical: "/",
  },
  keywords: [
    "Dhruva Shekdar",
    "machine learning engineer",
    "robotics engineer",
    "computer vision",
    "LLM systems",
    "autonomous systems",
    "software engineer",
  ],
  openGraph: {
    title: "Dhruva Shekdar | AI Systems and Robotics Engineer",
    description:
      "Building AI systems for robotics and autonomous vehicles.",
    url: siteUrl,
    siteName: "Dhruva Shekdar Portfolio",
    locale: "en_US",
    type: "website",
  },
  twitter: {
    card: "summary",
    title: "Dhruva Shekdar | AI Systems and Robotics Engineer",
    description:
      "Building AI systems for robotics and autonomous vehicles.",
  },
  icons: {
    icon: `${siteUrl}/images/favicon.svg`,
  },
};

/**
 * Without this the mobile breakpoints never apply on a real handset, because
 * the browser falls back to a ~980px layout viewport.
 */
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body
        className={`${instrumentSans.variable} ${ibmPlexMono.variable} ${libreBaskerville.variable} ${cinzel.variable} ${cardo.variable}`}
      >
        <script
          dangerouslySetInnerHTML={{ __html: themeInitializationScript }}
        />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify(structuredData).replace(/</g, "\\u003c"),
          }}
        />
        {children}
      </body>
    </html>
  );
}
