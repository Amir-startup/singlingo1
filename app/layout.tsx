import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "LUMINA QUIZ — Живое Квиз-Шоу",
  description:
    "Интерактивное квиз-шоу: школа, космос, философия, психология и мир вокруг нас. Стрик-дни, колесо удачи, лидерборды и маскот Слаймик!",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="ru" className="h-full antialiased dark">
      <body className="min-h-full flex flex-col bg-[#0c0a1d] text-white selection:bg-violet-500/40 selection:text-white overflow-x-hidden">
        {children}
      </body>
    </html>
  );
}
