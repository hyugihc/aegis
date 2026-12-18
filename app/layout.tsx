import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import { PortfolioProvider } from "@/context/portfolio-context";
import { AppLayout } from "@/components/aegis/app-layout";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Aegis Portfolio",
  description: "Personal investment portfolio manager",
};

const themeInitScript = `
try {
  var t = localStorage.getItem("aegis:theme");
  var root = document.documentElement;
  root.classList.remove("dark", "light", "theme-dark", "theme-light", "theme-ember", "theme-dawn");
  if (t === "light") {
    root.classList.add("light", "theme-light");
    root.setAttribute("data-theme", "light");
  } else if (t === "dark" || t === "ember" || t === "dawn") {
    root.classList.add("dark", "theme-" + t);
    root.setAttribute("data-theme", t);
  } else {
    root.classList.add("dark", "theme-ember");
    root.setAttribute("data-theme", "ember");
  }
} catch (e) {}
`;

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning data-theme="ember" className={`${geistSans.variable} ${geistMono.variable} h-full antialiased dark theme-ember`}>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
      </head>
      <body className="min-h-full flex flex-col bg-[var(--background)] text-[var(--foreground)]">
        <PortfolioProvider>
          <AppLayout>{children}</AppLayout>
        </PortfolioProvider>
      </body>
    </html>
  );
}
