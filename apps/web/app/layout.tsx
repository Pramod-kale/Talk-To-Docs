import type { Metadata } from "next";
import { cookies } from "next/headers";
import { THEME_COOKIE, themeFrom } from "@/lib/theme";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Talk to Docs", template: "%s · Talk to Docs" },
  description: "Ask questions about your own documents and see where every answer came from.",
};

export default async function RootLayout({ children }: LayoutProps<"/">) {
  const theme = themeFrom((await cookies()).get(THEME_COOKIE)?.value);
  return (
    <html lang="en" data-theme={theme}>
      <body>{children}</body>
    </html>
  );
}
