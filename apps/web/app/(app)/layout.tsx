import Link from "next/link";
import { SignOutButton } from "@/components/sign-out-button";
import { getCurrentUser } from "@/lib/api";

export default async function AppLayout({ children }: LayoutProps<"/">) {
  await getCurrentUser();
  return (
    <>
      <header className="border-b border-line bg-card">
        <nav aria-label="Main" className="mx-auto flex max-w-4xl items-center gap-6 px-4 py-2">
          <Link href="/library" className="font-semibold">
            Library
          </Link>
          <Link href="/account" className="text-quiet hover:text-ink">
            Account
          </Link>
          <SignOutButton />
        </nav>
      </header>
      <main className="mx-auto max-w-4xl px-4 py-8">{children}</main>
    </>
  );
}
