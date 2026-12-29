import type { Metadata } from "next";
import Link from "next/link";
import { SignUpForm } from "./form";

export const metadata: Metadata = { title: "Create an account" };

export default function SignUpPage() {
  return (
    <>
      <h1 className="page-title mb-1">Create an account</h1>
      <p className="mb-6 text-quiet">Only you can see your documents and the answers taken from them.</p>
      <SignUpForm />
      <p className="mt-6 text-quiet">
        Already have an account?{" "}
        <Link href="/sign-in" className="font-medium text-accent-ink hover:underline">
          Sign in
        </Link>
      </p>
    </>
  );
}
