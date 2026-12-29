import type { Metadata } from "next";
import Link from "next/link";
import { SignInForm } from "./form";

export const metadata: Metadata = { title: "Sign in" };

export default function SignInPage() {
  return (
    <>
      <h1 className="page-title mb-5">Sign in</h1>
      <SignInForm />
      <p className="mt-6 text-quiet">
        New here?{" "}
        <Link href="/sign-up" className="font-medium text-accent-ink hover:underline">
          Create an account
        </Link>
      </p>
    </>
  );
}
