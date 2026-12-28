import type { Metadata } from "next";
import Link from "next/link";
import { SignUpForm } from "./form";

export const metadata: Metadata = { title: "Create an account" };

export default function SignUpPage() {
  return (
    <>
      <h1 className="mb-2 text-2xl font-semibold">Create an account</h1>
      <p className="mb-6 text-quiet">Only you can see your documents and the answers taken from them.</p>
      <SignUpForm />
      <p className="mt-6 text-quiet">
        Already have an account?{" "}
        <Link href="/sign-in" className="text-accent underline">
          Sign in
        </Link>
      </p>
    </>
  );
}
