"use client";

import { type FormEvent, useState } from "react";
import { Field, FormError } from "@/components/field";
import { authClient } from "@/lib/auth-client";

export function SignInForm() {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError("");
    const { error } = await authClient.signIn.email({
      email: String(form.get("email")),
      password: String(form.get("password")),
    });
    if (!error) {
      // A full page load, so nothing from an earlier session stays in memory.
      window.location.assign("/library");
      return;
    }
    setBusy(false);
    if (error.status === 401) setError("That email and password don't match an account.");
    else if (error.status === 429) setError("Too many attempts. Please try again in 15 minutes.");
    else setError("Could not sign in right now. Please try again.");
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <Field label="Email" name="email" type="email" autoComplete="email" required />
      <Field label="Password" name="password" type="password" autoComplete="current-password" required />
      <FormError message={error} />
      <button className="button-primary w-full" disabled={busy}>
        {busy ? "Signing in…" : "Sign in"}
      </button>
    </form>
  );
}
