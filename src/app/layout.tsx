import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Twetty — смотри, создавай, делись",
  description: "Видеохостинг Twetty. Загружай видео, открывай новые ролики и делись своим творчеством."
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="ru"><body>{children}</body></html>;
}
